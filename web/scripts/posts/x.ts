// Posting to X (v2 API) with OAuth 1.0a user keys, Node only. Each post is one image upload, its alt text and one
// create. X charges per call, and a post containing a link costs over ten times a plain one, so links are refused.
// Keys come from the environment: X_API_KEY, X_API_SECRET (the app), X_ACCESS_TOKEN, X_ACCESS_SECRET (the account;
// generate them after giving the app "Read and write" permission).

import { createHmac, randomBytes } from "node:crypto";

export interface XKeys { key: string; secret: string; token: string; tokenSecret: string }
export const xKeys = (env = process.env): XKeys | null => {
  const k = { key: env.X_API_KEY ?? "", secret: env.X_API_SECRET ?? "", token: env.X_ACCESS_TOKEN ?? "", tokenSecret: env.X_ACCESS_SECRET ?? "" };
  const set = Object.values(k).filter(Boolean).length;
  if (set && set < 4) throw new Error("X: set all four of X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_SECRET (or none).");
  return set ? k : null;
};

const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** OAuth 1.0a HMAC-SHA1 signature. Only the OAuth and query parameters are signed: JSON and multipart bodies aren't. */
export function signature(method: string, url: string, oauth: Record<string, string>, secret: string, tokenSecret: string) {
  const u = new URL(url);
  const params = [...Object.entries(oauth), ...u.searchParams.entries()]
    .map(([k, v]) => [enc(k), enc(v)])
    .sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : 1) : a[0] < b[0] ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`).join("&");
  const base = [method.toUpperCase(), enc(`${u.protocol}//${u.host}${u.pathname}`), enc(params)].join("&");
  return createHmac("sha1", `${enc(secret)}&${enc(tokenSecret)}`).update(base).digest("base64");
}

export function authHeader(method: string, url: string, k: XKeys) {
  const oauth: Record<string, string> = {
    oauth_consumer_key: k.key, oauth_nonce: randomBytes(16).toString("hex"), oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: String(Math.floor(Date.now() / 1000)), oauth_token: k.token, oauth_version: "1.0",
  };
  oauth.oauth_signature = signature(method, url, oauth, k.secret, k.tokenSecret);
  return `OAuth ${Object.entries(oauth).map(([key, v]) => `${enc(key)}="${enc(v)}"`).join(", ")}`;
}

export const hasLink = (text: string) => /https?:\/\/|\b[a-z0-9-]+\.(com|org|net|io|hockey|dev|ca|co)\b/i.test(text);

const base = () => process.env.X_API_BASE ?? "https://api.x.com";

async function call<T>(k: XKeys, path: string, body: FormData | object): Promise<T> {
  const url = `${base()}${path}`, form = body instanceof FormData;
  const r = await fetch(url, {
    method: "POST",
    headers: { Authorization: authHeader("POST", url, k), ...(form ? {} : { "Content-Type": "application/json" }) },
    body: form ? body : JSON.stringify(body),
  });
  const out = await r.text();
  if (!r.ok) throw new Error(`X ${path}: HTTP ${r.status} ${out.slice(0, 400)}`);
  return (out ? JSON.parse(out) : {}) as T;
}

/** Uploads the image and posts it. Returns the post's URL. */
export async function postToX(k: XKeys, text: string, png: Buffer, alt: string): Promise<string> {
  if (hasLink(text)) throw new Error(`X: caption contains a link, not posting:\n${text}`);
  const form = new FormData();
  form.set("media", new Blob([new Uint8Array(png)], { type: "image/png" }), "card.png");
  form.set("media_category", "tweet_image");
  const media = await call<{ data: { id: string } }>(k, "/2/media/upload", form);
  // alt text is worth having but not worth losing the post over
  await call(k, "/2/media/metadata", { id: media.data.id, metadata: { alt_text: { text: alt.slice(0, 1000) } } })
    .catch((e: Error) => console.log(`::warning::X alt text not added: ${e.message}`));
  const post = await call<{ data: { id: string } }>(k, "/2/tweets", { text, media: { media_ids: [media.data.id] } });
  return `https://x.com/i/status/${post.data.id}`;
}
