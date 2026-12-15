// Game preview card for one upcoming game, from the published data. Usage: node scripts/posts/preview.ts <gameId> [outDir]
// Reads public/data (run `npm run build` first); writes game-preview-<id>-portrait.png/.svg and a caption .txt.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import resvg from "@resvg/resvg-js";
import { previewPost } from "./previewData.ts";

const { Resvg } = resvg as unknown as { Resvg: typeof import("@resvg/resvg-js").Resvg };
const here = new URL(".", import.meta.url).pathname;
const gameId = Number(process.argv[2]);
const OUT = process.argv[3] ?? join(here, "../../dist/posts");
const FONTS = ["Barlow-Regular", "Barlow-Medium", "Barlow-SemiBold", "Barlow-Bold", "BarlowSemiCondensed-SemiBold", "BarlowSemiCondensed-Bold"]
  .map((f) => join(here, "../../public/fonts", `${f}.ttf`));

const made = await previewPost(gameId, process.env.START_UTC ?? null);
if (!made) throw new Error(`game ${gameId} isn't in the upcoming predictions`);
const { post, detail } = made;
mkdirSync(OUT, { recursive: true });
const base = join(OUT, `${post.kind}-portrait`);
writeFileSync(`${base}.svg`, post.svg);
writeFileSync(`${base}.png`, new Resvg(post.svg, { font: { fontFiles: FONTS, loadSystemFonts: false, defaultFontFamily: "Barlow" }, fitTo: { mode: "original" } }).render().asPng());
writeFileSync(`${base}.txt`, `${post.caption}\n\nALT: ${post.alt}\n`);
console.log(JSON.stringify(detail, null, 1));
console.log(post.caption, "\n→", base);
