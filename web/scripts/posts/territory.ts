// Territory card for one team. Usage: node scripts/posts/territory.ts <TEAM> [outDir]   (run `npm run data` first)
// Writes territory-<TEAM>-portrait.png/.svg and a caption .txt.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import resvg from "@resvg/resvg-js";
import { territoryPost } from "./territoryData.ts";

const { Resvg } = resvg as unknown as { Resvg: typeof import("@resvg/resvg-js").Resvg };
const here = new URL(".", import.meta.url).pathname;
const code = (process.argv[2] ?? "").toUpperCase();
const OUT = process.argv[3] ?? join(here, "../../dist/posts");
const FONTS = ["Barlow-Regular", "Barlow-Medium", "Barlow-SemiBold", "Barlow-Bold", "BarlowSemiCondensed-SemiBold", "BarlowSemiCondensed-Bold"]
  .map((f) => join(here, "../../public/fonts", `${f}.ttf`));

const post = territoryPost(code);
if (!post) throw new Error(`no zone-time data for ${code}`);
mkdirSync(OUT, { recursive: true });
const base = join(OUT, `${post.kind}-portrait`);
writeFileSync(`${base}.svg`, post.svg);
writeFileSync(`${base}.png`, new Resvg(post.svg, { font: { fontFiles: FONTS, loadSystemFonts: false, defaultFontFamily: "Barlow" }, fitTo: { mode: "original" } }).render().asPng());
writeFileSync(`${base}.txt`, `${post.caption}\n\nALT: ${post.alt}\n`);
console.log(post.caption, "\n→", base);
