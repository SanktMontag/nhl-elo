// Posting to X (v2 API) with OAuth 2.0 user tokens, Node only. Each post is one image upload, its alt text and one
// create. X charges per call, and a post containing a link costs over ten times a plain one, so links are refused.
//
// Environment: X_CLIENT_ID, X_CLIENT_SECRET (the app), X_REFRESH_TOKEN (the account, from x-authorize.mjs, scopes
// tweet.read tweet.write users.read media.write offline.access), CF_KV_TOKEN (Workers KV Storage: Edit) and
// CLOUDFLARE_ACCOUNT_ID.
//
// A refresh token works once: each use returns the next one. The next one is kept in a private Cloudflare KV
// namespace (never in the repo or the logs). X_REFRESH_TOKEN only starts the chain; pasting a new value there
// starts a new one.

import { createHash } from "node:crypto";

export interface XConfig { clientId: string; clientSecret: string; seed: string; cfToken: string; cfAccount: string }

const NAMES = { clientId: "X_CLIENT_ID", clientSecret: "X_CLIENT_SECRET", seed: "X_REFRESH_TOKEN", cfToken: "CF_KV_TOKEN", cfAccount: "CLOUDFLARE_ACCOUNT_ID" } as const;
export const SCOPES = ["tweet.read", "tweet.write", "users.read", "media.write", "offline.access"];

/** null when X isn't set up at all; an error when it is only partly set up. */
export function xConfig(env = process.env): XConfig | null {
  if (!env.X_CLIENT_ID && !env.X_CLIENT_SECRET && !env.X_REFRESH_TOKEN) return null;
  const c = Object.fromEntries(Object.entries(NAMES).map(([k, n]) => [k, (env[n] ?? "").trim()])) as unknown as XConfig;
  const missing = Object.entries(NAMES).filter(([k]) => !c[k as keyof XConfig]).map(([, n]) => n);
  if (missing.length) throw new Error(`X: missing ${missing.join(", ")}.`);
  return c;
}

export const hasLink = (text: string) => /https?:\/\/|\b[a-z0-9-]+\.(com|org|net|io|hockey|dev|ca|co)\b/i.test(text);

const base = () => process.env.X_API_BASE ?? "https://api.x.com";
const cfBase = () => process.env.CF_API_BASE ?? "https://api.cloudflare.com/client/v4";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------------------------------------------ token store

const NAMESPACE = "grey-area-social", KEY = "x-refresh";

async function cf(c: XConfig, path: string, init: RequestInit = {}) {
  const r = await fetch(`${cfBase()}/accounts/${c.cfAccount}/storage/kv/namespaces${path}`, {
    ...init, headers: { Authorization: `Bearer ${c.cfToken}`, ...init.headers },
  });
  if (!r.ok && !(r.status === 404 && !init.method)) throw new Error(`Cloudflare KV: HTTP ${r.status} ${(await r.text()).slice(0, 300)}`);
  return r;
}

async function namespace(c: XConfig): Promise<string> {
  const list = (await (await cf(c, "?per_page=100")).json()) as { result: { id: string; title: string }[] };
  const found = list.result.find((n) => n.title === NAMESPACE);
  if (found) return found.id;
  const made = await cf(c, "", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: NAMESPACE }) });
  return ((await made.json()) as { result: { id: string } }).result.id;
}

const put = (c: XConfig, ns: string, key: string, value: string) => cf(c, `/${ns}/values/${key}`, { method: "PUT", body: value });

async function save(c: XConfig, ns: string, value: string) {
  for (let i = 1; ; i++) {
    try { await put(c, ns, KEY, value); return; }
    catch (e) {
      if (i === 4) throw new Error(`X: could not save the new refresh token, so the old one is spent. Run x-authorize.mjs again and update X_REFRESH_TOKEN. (${(e as Error).message})`);
      await wait(i * Number(process.env.X_RETRY_MS ?? 1500));
    }
  }
}

/** Trades the current refresh token for an access token (good for two hours) and saves the next refresh token. */
export async function accessToken(c: XConfig): Promise<string> {
  const ns = await namespace(c);
  const seedHash = createHash("sha256").update(c.seed).digest("hex");
  const got = await cf(c, `/${ns}/values/${KEY}`);
  const stored = got.status === 404 ? null : (JSON.parse(await got.text()) as { refresh: string; seedHash: string });
  const refresh = stored?.seedHash === seedHash ? stored.refresh : c.seed;
  await put(c, ns, "x-write-check", new Date().toISOString());   // never spend the token if we can't save the next one

  const r = await fetch(`${base()}/2/oauth2/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${c.clientId}:${c.clientSecret}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh }),
  });
  const out = await r.text();
  if (!r.ok) throw new Error(`X sign-in: HTTP ${r.status} ${out.slice(0, 300)}\nCheck X_CLIENT_ID and X_CLIENT_SECRET; if they're right, run x-authorize.mjs again and update X_REFRESH_TOKEN.`);
  const t = JSON.parse(out) as { access_token: string; refresh_token?: string; scope?: string };
  if (!t.refresh_token) throw new Error("X sign-in returned no refresh token: run x-authorize.mjs again and update X_REFRESH_TOKEN.");
  if (process.env.GITHUB_ACTIONS) console.log(`::add-mask::${t.access_token}\n::add-mask::${t.refresh_token}`);
  await save(c, ns, JSON.stringify({ refresh: t.refresh_token, seedHash }));
  const have = (t.scope ?? "").split(" ");
  const missing = SCOPES.filter((s) => s !== "offline.access" && !have.includes(s));
  if (t.scope && missing.length) throw new Error(`X: the token lacks ${missing.join(", ")}: run x-authorize.mjs again (it asks for ${SCOPES.join(" ")}).`);
  return t.access_token;
}

// ---------------------------------------------------------------------------------------------------------- posting

async function call<T>(token: string, path: string, body?: FormData | object): Promise<T> {
  const form = body instanceof FormData;
  const r = await fetch(`${base()}${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, ...(!body || form ? {} : { "Content-Type": "application/json" }) },
    body: !body ? undefined : form ? body : JSON.stringify(body),
  });
  const out = await r.text();
  if (!r.ok) throw new Error(`X ${path}: HTTP ${r.status} ${out.slice(0, 400)}`);
  return (out ? JSON.parse(out) : {}) as T;
}

/** The handle the token posts as (a read, no post). */
export const whoami = async (token: string) => (await call<{ data: { username: string } }>(token, "/2/users/me")).data.username;

/** Uploads the image and posts it. Returns the post's URL. */
export async function postToX(token: string, text: string, png: Buffer, alt: string): Promise<string> {
  if (hasLink(text)) throw new Error(`X: caption contains a link, not posting:\n${text}`);
  const form = new FormData();
  form.set("media", new Blob([new Uint8Array(png)], { type: "image/png" }), "card.png");
  form.set("media_category", "tweet_image");
  const media = await call<{ data: { id: string } }>(token, "/2/media/upload", form);
  // alt text is worth having but not worth losing the post over
  await call(token, "/2/media/metadata", { id: media.data.id, metadata: { alt_text: { text: alt.slice(0, 1000) } } })
    .catch((e: Error) => console.log(`::warning::X alt text not added: ${e.message}`));
  const post = await call<{ data: { id: string } }>(token, "/2/tweets", { text, media: { media_ids: [media.data.id] } });
  return `https://x.com/i/status/${post.data.id}`;
}
