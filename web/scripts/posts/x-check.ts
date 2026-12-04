// Signs in to X and says which account it would post as. Posts nothing.   node web/scripts/posts/x-check.ts

import { appendFileSync } from "node:fs";
import { accessToken, whoami, xConfig } from "./x.ts";

const config = xConfig();
if (!config) throw new Error("X is not set up: add X_CLIENT_ID, X_CLIENT_SECRET, X_REFRESH_TOKEN and CF_KV_TOKEN to the social environment.");
const line = `X sign-in works: would post as @${await whoami(await accessToken(config))}. Nothing was posted.`;
console.log(line);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`);
