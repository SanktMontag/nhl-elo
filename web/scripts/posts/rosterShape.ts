// Roster-shape cards for both teams of one upcoming game. Usage: node scripts/posts/rosterShape.ts <gameId> [outDir]
// Reads public/data (run `npm run data` first) and the NHL's live rosters and game sheets; writes roster-shape-<TEAM>-portrait.png/.svg and a caption .txt.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import resvg from "@resvg/resvg-js";
import { rosterShapePosts } from "./rosterShapeData.ts";

const { Resvg } = resvg as unknown as { Resvg: typeof import("@resvg/resvg-js").Resvg };
const here = new URL(".", import.meta.url).pathname;
const gameId = Number(process.argv[2]);
const OUT = process.argv[3] ?? join(here, "../../dist/posts");
const FONTS = ["Barlow-Regular", "Barlow-Medium", "Barlow-SemiBold", "Barlow-Bold", "BarlowSemiCondensed-SemiBold", "BarlowSemiCondensed-Bold"]
  .map((f) => join(here, "../../public/fonts", `${f}.ttf`));

const posts = await rosterShapePosts(gameId, process.env.START_UTC ?? null);
if (!posts) throw new Error(`game ${gameId} isn't in the upcoming predictions`);
mkdirSync(OUT, { recursive: true });
for (const post of posts) {
  const base = join(OUT, `${post.kind}-portrait`);
  writeFileSync(`${base}.svg`, post.svg);
  writeFileSync(`${base}.png`, new Resvg(post.svg, { font: { fontFiles: FONTS, loadSystemFonts: false, defaultFontFamily: "Barlow" }, fitTo: { mode: "original" } }).render().asPng());
  writeFileSync(`${base}.txt`, `${post.caption}\n\nALT: ${post.alt}\n`);
  console.log(post.caption, "\n→", base);
}
