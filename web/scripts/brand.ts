// Brand graphics: the share image (public/og.png, committed) and, with a folder argument, the social profile pictures
// and banners to upload by hand. Run: cd web && node scripts/brand.ts [outDir]
import { mkdirSync, writeFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import { BODY, C, HEAD, mark } from "../src/lib/posts/svg.ts";

const fonts = ["Barlow-Regular", "Barlow-Medium", "Barlow-SemiBold", "BarlowSemiCondensed-SemiBold", "BarlowSemiCondensed-Bold"]
  .map((f) => `public/fonts/${f}.ttf`);
const TAG = "Hockey numbers, honestly.";
const LINE = "Ratings come with ranges, and get colour only when it's clear.";
const SITE = "greyareahockey.com";

const t = (x: number, y: number, s: string, size: number, fill: string, o: { weight?: number; family?: string; anchor?: string } = {}) =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" font-family="${o.family ?? BODY}" font-weight="${o.weight ?? 400}" text-anchor="${o.anchor ?? "middle"}">${s.replace(/'/g, "&#39;")}</text>`;

function png(name: string, w: number, h: number, body: string, dir: string, scale = 1) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
  const r = new Resvg(svg, { fitTo: { mode: "width", value: w * scale }, font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: BODY } });
  writeFileSync(`${dir}/${name}.png`, r.render().asPng());
}

/** The "Real or grey" picture without data: band around average, one bar inside it (grey) and one past it each way. */
function bars(cx: number, y: number, w: number, gap: number) {
  const one = (i: number, v: number, fill: string) => {
    const x = cx - (3 * w + 2 * gap) / 2 + i * (w + gap), mid = x + w / 2, end = mid + (v * w) / 2;
    return `<rect x="${x + w * 0.2}" y="${y}" width="${w * 0.6}" height="18" rx="4" fill="${C.zone}" opacity="0.6"/>
      <rect x="${Math.min(mid, end)}" y="${y + 4.5}" width="${Math.abs(end - mid)}" height="9" rx="4" fill="${fill}"/>
      <rect x="${mid - 1.25}" y="${y - 3}" width="2.5" height="24" fill="${C.mid}"/>`;
  };
  return one(0, 0.84, C.blue) + one(1, 0.32, C.greyMark) + one(2, -0.84, C.red);
}

/** Mark + wordmark centred on cx, `size` = the wordmark's font size. */
function lockup(cx: number, baseline: number, size: number) {
  const mw = size * 1.24, gap = size * 0.3, ww = size * 3.83;   // Barlow Semi Condensed Bold "Grey Area" ≈ 3.83 em
  const x = cx - (mw + gap + ww) / 2;
  return mark(x, baseline - size * 0.67, mw)
    + `<text x="${x + mw + gap}" y="${baseline}" font-family="${HEAD}" font-weight="700" font-size="${size}" fill="${C.ink}">Grey <tspan fill="${C.greyMark}">Area</tspan></text>`;
}

const bg = (w: number, h: number) => `<rect width="${w}" height="${h}" fill="${C.ice}"/>`;

png("og", 1200, 630, bg(1200, 630) + lockup(600, 250, 150) + t(600, 355, TAG, 46, C.text2, { weight: 500 })
  + t(600, 420, LINE, 32, C.grey) + bars(600, 470, 200, 20) + t(600, 575, SITE, 28, C.grey, { weight: 600 }), "public");

const out = process.argv[2];
if (out) {
  mkdirSync(out, { recursive: true });
  // 3:1 headers (X, Bluesky). The profile picture covers the lower left and phones crop the edges: keep it centred and high.
  png("header-x-bluesky-1500x500", 1500, 500, bg(1500, 500) + lockup(750, 190, 118) + t(750, 275, LINE, 38, C.text2, { weight: 500 })
    + bars(750, 322, 190, 20) + t(750, 405, SITE, 27, C.grey, { weight: 600 }), out);
  // Reddit profile banner: much wider than tall.
  png("banner-reddit-1920x384", 1920, 384, bg(1920, 384) + lockup(960, 160, 112) + t(960, 240, LINE, 38, C.text2, { weight: 500 })
    + bars(960, 285, 190, 20), out);
  // Profile picture: the favicon's design, square (the sites crop it to a circle).
  png("avatar-1024", 40, 40, `<rect width="40" height="40" fill="#13202F"/><rect x="14" width="12" height="40" fill="#C9D0D7"/>
    <rect x="9" width="5" height="40" fill="#5B8DEF"/><rect x="26" width="5" height="40" fill="#5B8DEF"/><rect x="19.4" width="1.2" height="40" fill="#E5484D"/>`, out, 25.6);
}
