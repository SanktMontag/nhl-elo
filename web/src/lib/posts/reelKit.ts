// What every full-screen video (9:16, for Reels) shares: its size, the easing, and the frame around the content.
// A video is a function of time that returns an SVG string; video.ts turns the frames into an MP4 in the browser.
// The first frame is a readable title (apps show it as the preview). Nothing sits under Instagram's own buttons:
// the top 230 px, the bottom 320 px and, in the lower half, the right 140 px stay clear.

import { C, HEAD, mark, pwhlCards, svg, text, wrap } from "./svg.ts";

export const REEL_W = 1080, REEL_H = 1920, REEL_FPS = 30;
export interface Reel { seconds: number; frame: (t: number) => string; alt: string }

export const L = 64, R = 1016, SAFE = 936;                // SAFE: right edge in the lower half, left of Instagram's buttons

const clamp = (x: number) => Math.max(0, Math.min(1, x));
/** 0 to 1, starting at `a` and lasting `d` seconds, eased. */
export const ease = (t: number, a: number, d = 0.5) => { const x = clamp((t - a) / d); return x * x * (3 - 2 * x); };
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Fades in at `a` and out just before `z`. */
export const during = (t: number, a: number, z = Infinity) => ease(t, a, 0.3) * (z === Infinity ? 1 : 1 - ease(t, z - 0.25, 0.25));

export const rect = (x: number, y: number, w: number, h: number, fill: string, rx = 0, extra = "") =>
  (w <= 0 || h <= 0 ? "" : `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx}" fill="${fill}" ${extra}/>`);
export const line = (x1: number, y1: number, x2: number, y2: number, stroke: string, w = 2, extra = "") =>
  `<line x1="${x1}" x2="${x2}" y1="${y1}" y2="${y2}" stroke="${stroke}" stroke-width="${w}" ${extra}/>`;
export const group = (opacity: number, body: string, move = "") => (opacity <= 0.002 ? "" : `<g opacity="${opacity.toFixed(3)}"${move ? ` transform="${move}"` : ""}>${body}</g>`);
/** Shows only the part of `body` left of `x` (a chart drawing itself). */
export const reveal = (id: string, x: number, y: number, w: number, h: number, body: string) =>
  (w <= 0 ? "" : `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${w.toFixed(1)}" height="${h}"/></clipPath><g clip-path="url(#${id})">${body}</g>`);

/** Words on at most two lines of even length ("\n" forces the break), shrunk if they would need three. */
function evenLines(s: string, size: number): { z: number; lines: string[] } {
  if (s.includes("\n")) return { z: size, lines: s.split("\n") };
  let z = size, lines = wrap(s, z, R - L, HEAD, 700);
  while (lines.length > 2 && z > 40) { z -= 2; lines = wrap(s, z, R - L, HEAD, 700); }
  // no single word left alone: narrow the first line as far as it still takes two
  if (lines.length === 2) for (let m = R - L - 20; m > (R - L) / 2; m -= 20) { const l = wrap(s, z, m, HEAD, 700); if (l.length > 2) break; lines = l; }
  return { z, lines };
}

/** The scene's sentence, on one or two lines from y = 372. */
export function headline(s: string, sub = "", size = 66): string {
  const { z, lines } = evenLines(s, size);
  return lines.map((l, i) => text(L, 372 + i * z * 1.12, l, { size: z, family: HEAD, weight: 700, max: R - L })).join("")
    + (sub ? text(L, 372 + (lines.length - 1) * z * 1.12 + 58, sub, { size: 34, fill: C.text2, max: R - L }) : "");
}

/** The header and footer every video keeps on screen, around its content. */
export const shell = (kicker: string, body: string) => svg(REEL_W, REEL_H, mark(L, 236, 60)
  + `<text x="${L + 74}" y="267" font-family="${HEAD}" font-weight="600" font-size="36" fill="${C.ink}">Grey <tspan fill="${C.greyMark}">Area</tspan></text>`
  + text(R, 264, pwhlCards() ? `PWHL · ${kicker}` : kicker, { size: 28, fill: C.grey, anchor: "end", max: 640 })
  + body + text(L, 1590, `greyareahockey.com · ${pwhlCards() ? "Unofficial, not affiliated with the PWHL" : "Not affiliated with the NHL"}.`, { size: 24, fill: C.grey }));
