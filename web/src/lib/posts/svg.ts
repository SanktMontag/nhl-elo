// Small SVG helpers for the post cards: brand colours, the mark, header and footer, text that fits its width.
// Text width is estimated (no layout engine): long strings are shrunk with fit() or wrapped with wrap()/para().

import { PWHL_COLOURS } from "../pwhlColours.ts";
import { needsDarkText, TEAM_COLOURS } from "../teamColours.ts";

// Which league the cards are drawn for: team colours, the header's label and the footer's disclaimer. NHL unless set.
let pwhl = false;
export const setPwhlCards = (on: boolean) => { pwhl = on; };
export const pwhlCards = () => pwhl;
const colours = () => (pwhl ? PWHL_COLOURS : TEAM_COLOURS);

export const C = {
  ice: "#F5F8FB", ink: "#13202F", text2: "#3B4752", grey: "#5F6B76", greyMark: "#6B7782", line: "#DCE2E8",
  zone: "#C9D0D7", mid: "#8A949E", blue: "#1D5FD1", red: "#C8252C", white: "#FFFFFF",
};
export const HEAD = "Barlow Semi Condensed";
export const BODY = "Barlow";

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Rough text width in px: average advance per character for the two families, by weight. */
export function width(s: string, size: number, family = BODY, weight = 400): number {
  const per = family === HEAD ? (weight >= 700 ? 0.5 : 0.47) : weight >= 600 ? 0.54 : 0.5;
  let w = 0;
  for (const ch of s) w += /[ .,:;'!|·]/.test(ch) ? 0.28 : /[MWmw—–]/.test(ch) ? 0.8 : /[0-9]/.test(ch) ? 0.55 : 1;
  return w * size * per;
}

/** The largest size up to `size` at which `s` fits in `max` px. */
export const fit = (s: string, max: number, size: number, family = BODY, weight = 400) =>
  Math.max(10, Math.min(size, Math.floor(size * (max / Math.max(width(s, size, family, weight), 1)))));

export function text(x: number, y: number, s: string, o: { size: number; family?: string; weight?: number; fill?: string; anchor?: "start" | "middle" | "end"; max?: number } ) {
  const family = o.family ?? BODY, weight = o.weight ?? 400;
  const size = o.max ? fit(s, o.max, o.size, family, weight) : o.size;
  return `<text x="${x}" y="${y}" font-family="${family}" font-weight="${weight}" font-size="${size}" fill="${o.fill ?? C.ink}" text-anchor="${o.anchor ?? "start"}">${esc(s)}</text>`;
}

/** Several runs on one line (e.g. a bold word inside a sentence), as tspans so the renderer does the spacing. */
export function runs(x: number, y: number, parts: { s: string; weight?: number; fill?: string; family?: string }[], size: number) {
  const spans = parts.filter((p) => p.s).map((p) =>
    `<tspan font-family="${p.family ?? BODY}" font-weight="${p.weight ?? 400}" fill="${p.fill ?? C.ink}">${esc(p.s)}</tspan>`).join("");
  return `<text x="${x}" y="${y}" font-size="${size}" xml:space="preserve">${spans}</text>`;
}

export function mark(x: number, y: number, w = 40) {
  const k = w / 64;
  return `<g transform="translate(${x},${y}) scale(${k})">
    <rect x="1" y="1" width="62" height="38" rx="9" fill="${C.white}" stroke="${C.ink}" stroke-width="2"/>
    <rect x="19" y="2" width="26" height="36" fill="${C.zone}"/>
    <rect x="14" y="2" width="5" height="36" fill="${C.blue}"/><rect x="45" y="2" width="5" height="36" fill="${C.blue}"/>
    <rect x="31.25" y="2" width="1.5" height="36" fill="${C.red}"/></g>`;
}

/** The header with a date in place of the kicker, big enough to read in a feed (the daily recap). */
export function dateHeader(W: number, pad: number, date: string, size: number) {
  const big = text(W - pad, pad + 13 + size * 0.36, date, { size, family: HEAD, weight: 700, anchor: "end" });
  return mark(pad, pad, 40)
    + `<text x="${pad + 50}" y="${pad + 21}" font-family="${HEAD}" font-weight="600" font-size="24" fill="${C.ink}">Grey <tspan fill="${C.greyMark}">Area</tspan></text>`
    + big + (pwhl ? text(pad + 156, pad + 21, "· PWHL", { size: 24, family: HEAD, weight: 600 }) : "");
}

/** Mark + wordmark on the left, a kicker on the right. */
export function header(W: number, pad: number, kicker: string) {
  return mark(pad, pad, 40)
    + `<text x="${pad + 50}" y="${pad + 21}" font-family="${HEAD}" font-weight="600" font-size="24" fill="${C.ink}">Grey <tspan fill="${C.greyMark}">Area</tspan></text>`
    + text(W - pad, pad + 19, pwhl ? `PWHL · ${kicker}` : kicker, { size: 16, fill: C.grey, anchor: "end" });
}

/** Greedy word wrap on the estimated width (with a margin for estimate error). */
export function wrap(s: string, size: number, max: number, family = BODY, weight = 400): string[] {
  const out: string[] = [];
  let cur = "";
  for (const w of s.split(" ")) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && width(next, size, family, weight) * 1.08 > max) { out.push(cur); cur = w; } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}

/** A wrapped paragraph. Returns the SVG and the baseline of its last line. */
export function para(x: number, y: number, s: string, o: { size: number; lh?: number; max: number; family?: string; weight?: number; fill?: string; lines?: number }) {
  const lh = o.lh ?? Math.round(o.size * 1.35);
  let ls = wrap(s, o.size, o.max, o.family, o.weight);
  if (o.lines && ls.length > o.lines) ls = [...ls.slice(0, o.lines - 1), ls.slice(o.lines - 1).join(" ")];
  const svgs = ls.map((l, i) => text(x, y + i * lh, l, { size: o.size, family: o.family, weight: o.weight, fill: o.fill, max: o.max }));
  return { svg: svgs.join(""), end: y + (ls.length - 1) * lh };
}

/** Rule, note and site name. In a narrow card a long note wraps onto two lines (the rule moves up to make room). */
export function footer(W: number, H: number, pad: number, note: string, twoLines = false) {
  if (pwhl) note = note.replace("Not affiliated with the NHL.", "Unofficial, not affiliated with the PWHL. Data can contain errors.");
  const room = W - 2 * pad - 190;
  const ls = twoLines ? wrap(note, 13, room) : [note];
  const two = ls.length > 1;
  const rule = H - pad - (two ? 40 : 22);
  return `<line x1="${pad}" x2="${W - pad}" y1="${rule}" y2="${rule}" stroke="${C.line}" stroke-width="1"/>`
    + (two ? text(pad, H - pad - 18, ls[0], { size: 13, fill: C.grey, max: room }) + text(pad, H - pad, ls.slice(1).join(" "), { size: 13, fill: C.grey, max: room })
      : text(pad, H - pad, note, { size: 13, fill: C.grey, max: room }))
    + text(W - pad, H - pad, "greyareahockey.com", { size: 13, fill: C.grey, anchor: "end" });
}

export const svg = (W: number, H: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${C.ice}"/>${body}</svg>`;

export const signed = (v: number, d = 1) => {
  const s = Math.abs(v).toFixed(d);
  return Number(s) === 0 ? s : `${v > 0 ? "+" : "−"}${s}`;
};
export const pct = (v: number, d = 0) => `${(v * 100).toFixed(d)}%`;
export const day = (iso: string, long = false) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US",
  { weekday: long ? "long" : "short", month: "short", day: "numeric", timeZone: "UTC" });

/** The team colour stripe (as on the site): identity only, beside a team code. `y` is the stripe's top. Returns its width. */
export function stripe(x: number, y: number, h: number, code: string, width?: number): { svg: string; w: number } {
  const c = colours()[code];
  if (!c) return { svg: "", w: 0 };
  const w = width ?? Math.max(6, Math.round(h * 0.36)), half = w / 2;
  return {
    w,
    svg: `<rect x="${x}" y="${y}" width="${half}" height="${h}" fill="${c[0]}"/><rect x="${x + half}" y="${y}" width="${half}" height="${h}" fill="${c[1]}"/>`
      + `<rect x="${x - 0.5}" y="${y - 0.5}" width="${w + 1}" height="${h + 1}" rx="1.5" fill="none" stroke="${C.ink}" stroke-opacity="0.18"/>`,
  };
}

/** A thin two-colour band across the card (team-specific cards), like the band on a team page. */
export function band(x: number, y: number, w: number, code: string, h = 6) {
  const c = colours()[code];
  if (!c) return "";
  return `<rect x="${x}" y="${y}" width="${w / 2}" height="${h}" fill="${c[0]}"/><rect x="${x + w / 2}" y="${y}" width="${w / 2}" height="${h}" fill="${c[1]}"/>`;
}

/** The width of a team chip drawn by coded() at this type size. */
export const chipWidth = (size: number) => size * 2.05;

/** A team's code on its chip, as on the site: solid for the home team, light with a colour edge otherwise. `y` is the baseline. */
export function coded(x: number, y: number, code: string, o: { size: number; home?: boolean }) {
  const c = colours()[code], z = o.size;
  const w = chipWidth(z), h = z * 1.02, top = y - z * 0.83;
  const label = (cx: number, fill: string) => text(cx, y - z * 0.03, code, { family: HEAD, weight: 700, size: z * 0.9, fill, anchor: "middle" });
  if (!c) return label(x + w / 2, C.ink);
  const under = `<rect x="${x}" y="${top + h - z * 0.11}" width="${w}" height="${z * 0.11}" fill="${c[1]}"/>`;
  const frame = `<rect x="${x}" y="${top}" width="${w}" height="${h}" fill="none" stroke="${C.ink}" stroke-opacity="0.18"/>`;
  if (o.home) return `<rect x="${x}" y="${top}" width="${w}" height="${h}" fill="${c[0]}"/>` + under + frame + label(x + w / 2, needsDarkText(c[0]) ? "#111111" : C.white);
  const edge = z * 0.24;
  return `<rect x="${x}" y="${top}" width="${w}" height="${h}" fill="${C.white}"/><rect x="${x}" y="${top}" width="${edge}" height="${h}" fill="${c[0]}"/>`
    + under + frame + label(x + (w + edge) / 2, C.ink);
}

/**
 * The picture key for the grey band, the same on every card that draws one: the band as it appears in a chart
 * (centre line, or the tick for a player's typical night), then what falling inside it means. `y` is the baseline.
 */
/** A key picture, as on the player card: a band (left edge at x) with a bar inside it (0), past its right end (1, blue) or
 *  past its left end (-1, red), or with a tick ("tick"). s scales it. The bar starts at a zero line 22·s in. */
export function keyPic(x: number, cy: number, kind: 0 | 1 | -1 | "tick", s = 1): string {
  const bw0 = 60 * s, bh = 20 * s, z0 = x + 22 * s;
  const out = `<rect x="${x}" y="${cy - bh / 2}" width="${bw0}" height="${bh}" rx="4" fill="${C.zone}" opacity="0.55"/>`;
  if (kind === "tick") return out + `<line x1="${x + 38 * s}" x2="${x + 38 * s}" y1="${cy - bh / 2 - 1}" y2="${cy + bh / 2 + 1}" stroke="${C.ink}" stroke-width="2.5"/>`;
  const end = kind === 0 ? x + 44 * s : kind === 1 ? x + 72 * s : x - 12 * s, fill = kind === 0 ? C.greyMark : kind === 1 ? C.blue : C.red;
  return out + `<line x1="${z0}" x2="${z0}" y1="${cy - bh / 2 - 3}" y2="${cy + bh / 2 + 3}" stroke="${C.mid}" stroke-width="1.5"/>`
    + `<rect x="${Math.min(z0, end)}" y="${cy - 6 * s}" width="${Math.abs(end - z0)}" height="${12 * s}" rx="3" fill="${fill}"/>`;
}

export function bandKey(x: number, y: number, size: number, means: string, o: { mark?: "centre" | "typical"; anchor?: "start" | "end"; max?: number } = {}) {
  const typical = o.mark === "typical", sw = size * 2.8, gap = size * 0.6;
  const room = (o.max ?? Infinity) - sw - gap;
  const z = Math.min(size, fit(`Grey band: ${means}`, room, size));
  const label = width(`Grey band: ${means}`, z);
  const left = o.anchor === "end" ? x - sw - gap - label * 1.02 : x;
  const lx = left + sw * (typical ? 0.62 : 0.5);
  return `<rect x="${left}" y="${y - size * 1.02}" width="${sw}" height="${size * 1.36}" rx="4" fill="${C.zone}" opacity="0.55"/>`
    + `<line x1="${lx}" x2="${lx}" y1="${y - size * 1.02}" y2="${y + size * 0.34}" stroke="${typical ? C.ink : C.mid}" stroke-width="2"/>`
    + runs(left + sw + gap, y, [{ s: "Grey band: ", weight: 700 }, { s: means, fill: C.text2 }], z);
}
