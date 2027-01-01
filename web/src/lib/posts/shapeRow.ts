// One row of a league-shape comparison: the league's spread of a number as a soft shape, where each of the two players
// sits on it (a dot with a dotted line down to his own 90% range), and the gap between them with its own range.
// Shared by the skater card (compareShape.ts) and the goalie card (goalieCompare.ts), so the two read the same way.
//
// Who is who is carried by ink and burnt orange. THE ORANGE IS FOR THE COMPARISON CARDS ONLY: it never means good or bad,
// and it does not belong in the shared palette (svg.ts C). Blue / red / grey appear only in each player's number.

import type { Verdict } from "../skaters.ts";
import { BODY, C, esc, fit, HEAD, para, text } from "./svg.ts";

/** Identity colour for the second player. Not a verdict colour; not part of the shared palette. */
export const ORANGE = "#B4530A";
const W = 1080, pad = 56, cw = W - 2 * pad, LEFT = 104, BASE = 88, STEPS = 110, SHAPE_H = 76;
const Y1 = BASE + 26, Y2 = BASE + 46, Y3 = BASE + 72;

/** A row's axis: its ends, numbered ticks, the shape's smoothing width, and how to write a signed and a plain number. */
export interface RowScale { d0: number; d1: number; ticks: number[]; bw: number; fmt: (v: number) => string; plain: (v: number) => string; tick?: (v: number) => string }
export interface RowSide { name: string; e: number; m: number; v: Verdict }
export interface ShapeRow {
  label: string; a: RowSide; b: RowSide;
  /** a − b, its margin, and who is clearly ahead. */
  gap: { diff: number; margin: number; better: "a" | "b" | "even" | null };
  /** The league's values (sorted), their kde() and the height that fills the row. No shape is drawn without them. */
  vals: number[]; dens: number[]; top: number;
  /** The dark tag beside a clear gap, and the words when there isn't one. */
  tag?: string; none?: string;
}

export const hue = (v: Verdict) => (v === "good" ? C.blue : v === "bad" ? C.red : C.greyMark);

export const density = (vals: number[], x: number, bw: number) => {
  let s = 0;
  for (const v of vals) s += Math.exp(-0.5 * ((x - v) / bw) ** 2);
  return s / (vals.length * bw * Math.sqrt(2 * Math.PI));
};
export function kde(vals: number[], o: RowScale): number[] {
  const k = 1 / (vals.length * o.bw * Math.sqrt(2 * Math.PI));
  return Array.from({ length: STEPS + 1 }, (_, i) => {
    const x = o.d0 + ((o.d1 - o.d0) * i) / STEPS;
    let s = 0;
    for (const v of vals) s += Math.exp(-0.5 * ((x - v) / o.bw) ** 2);
    return s * k;
  });
}
export const quantile = (sorted: number[], q: number) => {
  const p = (sorted.length - 1) * q, i = Math.floor(p);
  return sorted[i] + (sorted[Math.min(i + 1, sorted.length - 1)] - sorted[i]) * (p - i);
};

/** One line with each player's name in his own colour (ink / orange), the rest in the base colour. */
export function nameLine(x: number, y: number, line: string, size: number, a: string, b: string): string {
  const spans = line.split(new RegExp(`(${[a, b].map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`)).filter(Boolean)
    .map((s) => `<tspan fill="${s === b ? ORANGE : C.ink}">${esc(s)}</tspan>`).join("");
  return `<text x="${x}" y="${y}" font-family="${HEAD}" font-weight="700" font-size="${size}" xml:space="preserve">${spans}</text>`;
}

const arrow = (x: number, y: number, dir: 1 | -1) =>   // a small arrow drawn as lines, so it needs no glyph from the font
  `<path d="M${x},${y} h${14 * dir} M${x + 14 * dir},${y} l${-5 * dir},-4 M${x + 14 * dir},${y} l${-5 * dir},4" fill="none" stroke="${C.grey}" stroke-width="1.6" stroke-linecap="round"/>`;

/** The whole row, its heading at `ty`; about 270 px tall. */
export function shapeRow(r: ShapeRow, o: RowScale, ty: number): string {
  const clear = r.gap.better === "a" || r.gap.better === "b", SC = SHAPE_H / r.top;
  const X = (v: number) => LEFT + ((Math.min(Math.max(v, o.d0), o.d1) - o.d0) / (o.d1 - o.d0)) * (cw - LEFT);
  let body = "";
  const lo = (e: number, mg: number) => e - mg, hi = (e: number, mg: number) => e + mg;
  const who2 = r.gap.better === "a" ? r.a.name : r.b.name;
  // heading, each player's number, and the verdict on the right
  body += `<text x="${pad}" y="${ty + 24}" font-family="${BODY}" font-weight="600" font-size="26" letter-spacing="1.6" fill="${C.ink}">${r.label}</text>`;
  const val = [{ n: r.a.name, e: r.a.e, v: r.a.v, col: C.ink }, { n: r.b.name, e: r.b.e, v: r.b.v, col: ORANGE }];
  body += `<text x="${pad}" y="${ty + 56}" font-family="${BODY}" font-size="21" xml:space="preserve">`
    + `<tspan font-weight="700" fill="${val[0].col}">${esc(val[0].n)}</tspan> <tspan font-weight="700" fill="${hue(val[0].v)}">${o.fmt(val[0].e)}</tspan><tspan fill="${C.grey}">  ·  </tspan>`
    + `<tspan font-weight="700" fill="${val[1].col}">${esc(val[1].n)}</tspan> <tspan font-weight="700" fill="${hue(val[1].v)}">${o.fmt(val[1].e)}</tspan></text>`;
  const dlo = r.gap.diff - r.gap.margin, dhi = r.gap.diff + r.gap.margin;
  const sub = clear ? `Gap 90% range ${o.plain(Math.abs(r.gap.diff) - r.gap.margin)} to ${o.plain(Math.abs(r.gap.diff) + r.gap.margin)}` : `Gap ${o.fmt(r.gap.diff)}, range ${o.fmt(dlo)} to ${o.fmt(dhi)}`;
  if (clear) {
    const head = `${who2} by ${o.plain(Math.abs(r.gap.diff))}`;
    body += text(W - pad, ty + 28, head, { size: 38, family: HEAD, weight: 700, anchor: "end", max: 420 });
    const tw = Math.min(420, head.length * 18.5), chipW = 156;
    body += `<rect x="${W - pad - tw - chipW - 14}" y="${ty + 4}" width="${chipW}" height="28" rx="4" fill="${C.ink}"/>`
      + `<text x="${W - pad - tw - chipW / 2 - 14}" y="${ty + 24}" text-anchor="middle" font-family="${BODY}" font-weight="600" font-size="15" letter-spacing="1.2" fill="${C.white}">${r.tag ?? "CLEARLY BETTER"}</text>`;
  } else body += text(W - pad, ty + 28, r.none ?? "Nothing clear between them", { size: 38, family: HEAD, weight: 700, anchor: "end", fill: C.grey, max: 440 });
  body += text(W - pad, ty + 54, sub, { size: 20, fill: C.grey, anchor: "end" });

  // the chart
  const cy0 = ty + 70, d = r.dens, vals = r.vals;
  let g = `<g transform="translate(${pad},${cy0})">`;
  for (const t of o.ticks.filter((v) => v)) g += `<line x1="${X(t) - pad}" y1="6" x2="${X(t) - pad}" y2="${Y3 + 22}" stroke="${C.line}"/>`;
  const gx = (v: number) => X(v) - pad;   // the group is translated by the page margin
  g += `<line x1="${gx(0)}" y1="4" x2="${gx(0)}" y2="${Y3 + 24}" stroke="${C.mid}" stroke-width="1.5" stroke-dasharray="5 4"/>`;
  const pts = d.map((y, i) => [gx(o.d0 + ((o.d1 - o.d0) * i) / STEPS), BASE - y * SC] as const);
  const q25 = quantile(vals, 0.25), q75 = quantile(vals, 0.75), q90 = quantile(vals, 0.9);
  const xs = pts.map((_, i) => o.d0 + ((o.d1 - o.d0) * i) / STEPS);
  g += `<path d="M${pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" L")} L${gx(o.d1)},${BASE} L${gx(o.d0)},${BASE}Z" fill="${C.line}"/>`;
  const inner = pts.filter((_, i) => xs[i] >= q25 && xs[i] <= q75);
  g += `<path d="M${gx(q25).toFixed(1)},${BASE} L${inner.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" L")} L${gx(q75).toFixed(1)},${BASE}Z" fill="${C.zone}"/>`;
  g += `<line x1="${gx(q90).toFixed(1)}" y1="${BASE}" x2="${gx(q90).toFixed(1)}" y2="${BASE - 20}" stroke="${C.mid}" stroke-width="1.5"/>`;
  const P = [{ e: r.a.e, mg: r.a.m, y: Y1, col: C.ink, name: r.a.name }, { e: r.b.e, mg: r.b.m, y: Y2, col: ORANGE, name: r.b.name }];
  for (const p of P) {
    const yc = BASE - density(vals, p.e, o.bw) * SC;
    g += `<line x1="${gx(p.e)}" y1="${yc}" x2="${gx(p.e)}" y2="${p.y}" stroke="${p.col}" stroke-width="2" stroke-dasharray="2 4" stroke-linecap="round"/>`
      + `<circle cx="${gx(p.e)}" cy="${yc}" r="6.5" fill="${p.col}" stroke="${C.ice}" stroke-width="2"/>`;
  }
  // names beside the dots: the lower estimate's name to its left, the higher's to its right
  const ordered = [...P].sort((x, y) => x.e - y.e);
  ordered.forEach((p, i) => {
    const yc = BASE - density(vals, p.e, o.bw) * SC;
    g += `<text x="${gx(p.e) + (i === 0 ? -10 : 10)}" y="${Math.max(yc - 8, 16)}" text-anchor="${i === 0 ? "end" : "start"}" font-family="${BODY}" font-weight="700" font-size="20" fill="${p.col}">${esc(p.name)}</text>`;
  });
  for (const t of o.ticks) g += `<text x="${gx(t)}" y="${BASE + 17}" text-anchor="${t === o.d1 ? "end" : "middle"}" font-family="${BODY}" font-size="15" fill="${C.grey}" stroke="${C.ice}" stroke-width="4" paint-order="stroke">${t === 0 ? "0" : (o.tick ?? o.fmt)(t)}</text>`;
  for (const p of P) {
    g += `<rect x="${gx(lo(p.e, p.mg))}" y="${p.y}" width="${gx(hi(p.e, p.mg)) - gx(lo(p.e, p.mg))}" height="14" rx="2" fill="${p.col}" fill-opacity="0.22" stroke="${p.col}" stroke-width="1.5"/>`
      + `<line x1="${gx(p.e)}" y1="${p.y - 2}" x2="${gx(p.e)}" y2="${p.y + 16}" stroke="${p.col}" stroke-width="3"/>`;
  }
  const gcol = clear ? C.ink : C.mid, [g0, g1] = [gx(0), gx(r.gap.diff)].sort((x, y) => x - y);
  g += `<rect x="${gx(dlo)}" y="${Y3}" width="${gx(dhi) - gx(dlo)}" height="18" rx="3" fill="${C.line}"/>`
    + `<rect x="${g0}" y="${Y3 + 4}" width="${g1 - g0}" height="10" fill="${gcol}"/>`
    + `<line x1="${gx(r.gap.diff)}" y1="${Y3 - 2}" x2="${gx(r.gap.diff)}" y2="${Y3 + 20}" stroke="${C.ink}" stroke-width="2.5"/>`;
  g += `<text x="0" y="${Y1 + 13}" font-family="${BODY}" font-weight="700" font-size="${fit(r.a.name, 98, 18, BODY, 700)}" fill="${C.ink}">${esc(r.a.name)}</text>`
    + `<text x="0" y="${Y2 + 13}" font-family="${BODY}" font-weight="700" font-size="${fit(r.b.name, 98, 18, BODY, 700)}" fill="${ORANGE}">${esc(r.b.name)}</text>`
    + `<text x="0" y="${Y3 + 15}" font-family="${BODY}" font-weight="700" font-size="18" fill="${C.ink}">Gap</text>`;
  // which side of the gap favours whom (a = left of zero is the second player: a − b > 0 means the first is ahead)
  const dy = Y3 + 38;
  g += `${arrow(gx(0) - 8 - 0, dy - 5, -1)}<text x="${gx(0) - 8 - 20}" y="${dy}" text-anchor="end" font-family="${BODY}" font-size="16" fill="${C.grey}">${esc(r.b.name)} ahead</text>`
    + `<text x="${gx(0) + 8 + 20}" y="${dy}" font-family="${BODY}" font-size="16" fill="${C.grey}">${esc(r.a.name)} ahead</text>${arrow(gx(0) + 8, dy - 5, 1)}`;
  return body + g + "</g>";
}

/** The picture key under the rows. */
export function shapeKey(x0: number, ky: number, full: number, all: string): string {
  let body = "";
  const kw = full / 5;
  const bar = (x: number, w: number, y: number, col: string) => `<rect x="${x}" y="${y}" width="${w}" height="8" rx="1.5" fill="${col}" fill-opacity="0.25" stroke="${col}" stroke-width="1.3"/>`;
  const pics = [
    `<path d="M2,30 C14,30 18,6 32,6 C46,6 50,30 62,30Z" fill="${C.line}"/><path d="M22,30 C26,12 28,6 32,6 C36,6 38,12 42,30Z" fill="${C.zone}"/>`,
    `<path d="M2,30 C14,30 18,6 32,6 C46,6 50,30 62,30Z" fill="${C.line}"/><line x1="22" y1="17" x2="22" y2="33" stroke="${ORANGE}" stroke-width="2" stroke-dasharray="2 3"/><circle cx="22" cy="17" r="4.5" fill="${ORANGE}"/><line x1="44" y1="19" x2="44" y2="33" stroke="${C.ink}" stroke-width="2" stroke-dasharray="2 3"/><circle cx="44" cy="19" r="4.5" fill="${C.ink}"/>`,
    `<rect x="6" y="6" width="44" height="10" rx="2" fill="${C.ink}" fill-opacity="0.22" stroke="${C.ink}" stroke-width="1.5"/><line x1="30" y1="3" x2="30" y2="19" stroke="${C.ink}" stroke-width="3"/><rect x="14" y="22" width="44" height="10" rx="2" fill="${ORANGE}" fill-opacity="0.22" stroke="${ORANGE}" stroke-width="1.5"/><line x1="40" y1="19" x2="40" y2="35" stroke="${ORANGE}" stroke-width="3"/>`,
    `<rect x="4" y="3" width="56" height="12" rx="2" fill="${C.line}"/><rect x="26" y="6" width="26" height="6" fill="${C.ink}"/><line x1="26" y1="0" x2="26" y2="18" stroke="${C.mid}" stroke-width="1.5" stroke-dasharray="3 2"/><rect x="4" y="20" width="56" height="12" rx="2" fill="${C.line}"/><rect x="26" y="23" width="6" height="6" fill="${C.mid}"/>`,
    `<line x1="32" y1="0" x2="32" y2="34" stroke="${C.mid}" stroke-width="1.5" stroke-dasharray="3 2"/>${bar(38, 22, 3, C.blue)}${bar(20, 26, 13, C.greyMark)}${bar(4, 22, 23, C.red)}`,
  ];
  const labels = [all, "Where each sits", "90% range, tick = estimate", "Gap: dark if clear", "Number blue or red if clear of 0"];
  pics.forEach((p, i) => {
    const x = x0 + i * kw;
    body += `<g transform="translate(${x},${ky}) scale(0.78)">${p}</g>`
      + para(x + 56, ky + 12, labels[i], { size: 15, lh: 18, max: kw - 62, fill: C.ink, lines: 2 }).svg;
  });
  return body;
}
