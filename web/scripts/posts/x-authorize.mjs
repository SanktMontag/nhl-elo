// Run once on your own computer to get the X refresh token for the "social" environment (the developer console's
// token generator doesn't offer media.write). Needs Node 18 or newer, nothing else:   node x-authorize.mjs
//
// First add this redirect URL to the X app (User authentication settings > Callback URI):  http://127.0.0.1:8765/callback
// The token is shown only in your terminal. Don't paste it anywhere but the X_REFRESH_TOKEN secret.

import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";

const REDIRECT = "http://127.0.0.1:8765/callback";
const SCOPES = "tweet.read tweet.write users.read media.write offline.access";
const api = process.env.X_API_BASE ?? "https://api.x.com";

let hide = false;
const output = new Writable({ write(chunk, _, done) { if (!hide) process.stdout.write(chunk); done(); } });
const rl = createInterface({ input: process.stdin, output, terminal: !!process.stdin.isTTY });
const lines = rl[Symbol.asyncIterator]();
async function ask(question, secret = false) {
  process.stdout.write(question);
  hide = secret;
  const { value } = await lines.next();
  hide = false;
  if (secret) process.stdout.write("\n");
  return (value ?? "").trim();
}

const clientId = process.env.X_CLIENT_ID || (await ask("X Client ID: "));
const clientSecret = process.env.X_CLIENT_SECRET || (await ask("X Client Secret (typing stays hidden): ", true));
rl.close();
if (!clientId || !clientSecret) { console.error("Both are needed."); process.exit(1); }

const verifier = randomBytes(32).toString("base64url"), state = randomBytes(16).toString("hex");
const query = new URLSearchParams({
  response_type: "code", client_id: clientId, redirect_uri: REDIRECT, scope: SCOPES, state,
  code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
}).toString().replace(/\+/g, "%20");

const server = createServer(async (req, res) => {
  const url = new URL(req.url, REDIRECT);
  if (url.pathname !== "/callback" || url.searchParams.get("state") !== state) { res.writeHead(404); res.end(); return; }
  const finish = (message, code) => {
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", Connection: "close" });
    res.end(`${message}\nYou can close this tab and go back to the terminal.`);
    server.close();
    process.exitCode = code;
  };
  const code = url.searchParams.get("code");
  if (!code) { console.error(`X didn't approve: ${url.searchParams.get("error")}`); return finish("Not approved.", 1); }
  const r = await fetch(`${api}/2/oauth2/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: REDIRECT, code_verifier: verifier }),
  });
  const text = await r.text();
  if (!r.ok) { console.error(`X refused: HTTP ${r.status} ${text}\nCheck the Client ID and Secret, then run this again.`); return finish("Sign-in failed.", 1); }
  const t = JSON.parse(text);
  console.log(`\nGranted: ${t.scope}\n\nX_REFRESH_TOKEN (copy into the GitHub "social" environment secret):\n\n${t.refresh_token}\n`);
  finish("Done.", 0);
});
server.listen(8765, "127.0.0.1", () => {
  console.log(`\nOpen this link in a browser signed in to @greyareahockey, then press Authorize:\n\nhttps://x.com/i/oauth2/authorize?${query}\n\nWaiting...`);
});
