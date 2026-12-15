// Posts the day's due cards (dist/posts/posts.json + PNGs) to social platforms. Run by .github/workflows/social-post.yml
// after a human approves the job (GitHub environment "social" with a required reviewer).
//
// Usage: node scripts/posts/publish.ts <postsDir> [--platforms bluesky,x] [--dry-run] [--only recap,movers | --skip recap,movers]
// Secrets come from the environment: BSKY_HANDLE (e.g. greyareahockey.com), BSKY_APP_PASSWORD (an app password,
// never the account password), optional BSKY_SERVICE (default https://bsky.social); for X see x.ts.
// In GitHub Actions it writes posted=true to the step output only when a platform really posted.
// No dependencies: Node's fetch only.

import { readFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { accessToken, hasLink, postToX, xConfig } from "./x.ts";

interface Img { file: string; width: number; height: number }
interface Item { kind: string; title: string; due: boolean; why: string; images: { portrait?: Img; landscape?: Img }; captions: Record<string, string>; alt: string }
interface Manifest { built: string; through: string; post_day: string; items: Item[] }

const args = process.argv.slice(2);
const dir = args.find((a) => !a.startsWith("--")) ?? "dist/posts";
const dry = args.includes("--dry-run");
const pIdx = args.indexOf("--platforms");
const platforms = (pIdx >= 0 ? args[pIdx + 1] : "bluesky").split(",").map((s) => s.trim()).filter(Boolean);
const summary = (s: string) => { if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, s + "\n"); };

const manifest = JSON.parse(readFileSync(join(dir, "posts.json"), "utf8")) as Manifest;
const list = (flag: string) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1].split(",").map((s) => s.trim()).filter(Boolean) : null; };
const only = list("--only"), skip = list("--skip");
const due = manifest.items.filter((i) => i.due && (!only || only.includes(i.kind)) && !(skip && skip.includes(i.kind)));
/** When a card went out, in UTC and Pacific, for the run summary (timing tests). */
const stamp = () => { const d = new Date(); return `${d.toISOString().slice(11, 16)} UTC, ${d.toLocaleTimeString("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit" })} PT`; };

// ---------------------------------------------------------------------------------------------------------- Bluesky

const BSKY = process.env.BSKY_SERVICE ?? "https://bsky.social";
async function xrpc<T>(method: string, body: unknown, token?: string, contentType = "application/json"): Promise<T> {
  const r = await fetch(`${BSKY}/xrpc/${method}`, {
    method: "POST",
    headers: { "Content-Type": contentType, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: contentType === "application/json" ? JSON.stringify(body) : (body as BodyInit),
  });
  if (!r.ok) throw new Error(`Bluesky ${method}: HTTP ${r.status} ${await r.text()}`);
  return (await r.json()) as T;
}

/** Link facets for bare "greyareahockey.com/…" links in the text (Bluesky counts byte offsets in UTF-8). */
function linkFacets(text: string) {
  const out: unknown[] = [];
  for (const m of text.matchAll(/(https?:\/\/)?greyareahockey\.com(\/[^\s)]*)?/g)) {
    const start = Buffer.byteLength(text.slice(0, m.index!), "utf8");
    const end = start + Buffer.byteLength(m[0], "utf8");
    out.push({ index: { byteStart: start, byteEnd: end }, features: [{ $type: "app.bsky.richtext.facet#link", uri: m[0].startsWith("http") ? m[0] : `https://${m[0]}` }] });
  }
  return out;
}

/** Tag facets, so hashtags are clickable and searchable on Bluesky (plain "#text" is neither). */
function tagFacets(text: string) {
  const out: unknown[] = [];
  for (const m of text.matchAll(/(?<=^|\s)#([A-Za-z][A-Za-z0-9_]*)/g)) {
    const start = Buffer.byteLength(text.slice(0, m.index!), "utf8");
    out.push({ index: { byteStart: start, byteEnd: start + Buffer.byteLength(m[0], "utf8") }, features: [{ $type: "app.bsky.richtext.facet#tag", tag: m[1] }] });
  }
  return out;
}

async function postBluesky(items: Item[]) {
  const handle = process.env.BSKY_HANDLE, password = process.env.BSKY_APP_PASSWORD;
  if (!dry && (!handle || !password)) throw new Error("BSKY_HANDLE and BSKY_APP_PASSWORD must be set (environment secrets).");
  const session = dry ? null : await xrpc<{ accessJwt: string; did: string }>("com.atproto.server.createSession", { identifier: handle, password });
  for (const it of items) {
    const img = it.images.portrait ?? it.images.landscape!;
    const bytes = readFileSync(join(dir, img.file));
    const text = it.captions.bluesky;
    if (bytes.length > 976_000) throw new Error(`${it.kind}: ${img.file} is ${bytes.length} bytes, over Bluesky's ~1 MB image limit`);
    if (dry || !session) { console.log(`[dry run] Bluesky: ${it.title} (${img.file}, ${bytes.length} bytes)\n${text}\n`); continue; }
    const { blob } = await xrpc<{ blob: unknown }>("com.atproto.repo.uploadBlob", bytes, session.accessJwt, "image/png");
    const res = await xrpc<{ uri: string }>("com.atproto.repo.createRecord", {
      repo: session.did, collection: "app.bsky.feed.post",
      record: {
        $type: "app.bsky.feed.post", text, createdAt: new Date().toISOString(), langs: ["en"], facets: [...linkFacets(text), ...tagFacets(text)],
        embed: { $type: "app.bsky.embed.images", images: [{ alt: it.alt, image: blob, aspectRatio: { width: img.width, height: img.height } }] },
      },
    }, session.accessJwt);
    const rkey = res.uri.split("/").pop();
    const url = `https://bsky.app/profile/${handle}/post/${rkey}`;
    console.log(`Bluesky: posted ${it.title}: ${url}`);
    summary(`- Bluesky: [${it.title}](${url}), ${stamp()}`);
  }
}

// ---------------------------------------------------------------------------------------------------------------- X

/** Every card is tried even if one fails. A re-run skips cards X already has (it refuses identical text). */
async function postX(items: Item[]): Promise<boolean> {
  const config = dry ? null : xConfig();
  if (!dry && !config) { console.log("::notice::X is not set up in the social environment: nothing posted to X."); return false; }
  const token = config ? await accessToken(config) : "";
  const failed: string[] = [];
  for (const it of items) {
    const img = it.images.portrait ?? it.images.landscape!;
    const bytes = readFileSync(join(dir, img.file));
    const text = it.captions.x;
    if (dry) {
      if (hasLink(text)) throw new Error(`${it.kind}: the X caption contains a link`);
      console.log(`[dry run] X: ${it.title} (${img.file}, ${bytes.length} bytes)\n${text}\n`); continue;
    }
    try {
      const url = await postToX(token, text, bytes, it.alt);
      console.log(`X: posted ${it.title}: ${url}`);
      summary(`- X: [${it.title}](${url}), ${stamp()}`);
    } catch (e) {
      const msg = (e as Error).message;
      if (/duplicate content/i.test(msg)) console.log(`X: ${it.title} is already posted.`);
      else { console.error(msg); failed.push(it.title); }
    }
  }
  if (failed.length) throw new Error(`X: could not post ${failed.join(", ")}`);
  return !dry;
}

// ---------------------------------------------------------------------------------------------------------- main

if (!due.length) { console.log(`Nothing due for ${manifest.post_day}.`); process.exit(0); }
summary(`### ${dry ? "Due to post" : "Posted"} for ${manifest.post_day} (games through ${manifest.through})`);
// Before approval (the dry run): list every card going out, with the text each platform will get.
if (dry) {
  summary(`**${due.length} card${due.length === 1 ? "" : "s"}:** ${due.map((i) => i.title).join(", ")}`);
  for (const it of due) {
    summary(`\n#### ${it.title}`);
    for (const p of platforms) summary(`\n${p === "x" ? "X" : "Bluesky"}:\n\n\`\`\`text\n${it.captions[p]}\n\`\`\``);
  }
}
for (const p of platforms) {
  let posted = false;
  if (p === "bluesky") { await postBluesky(due); posted = !dry; }
  else if (p === "x") posted = await postX(due);
  else throw new Error(`Unknown platform "${p}" (supported: bluesky, x)`);
  if (posted && process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, "posted=true\n");
}
