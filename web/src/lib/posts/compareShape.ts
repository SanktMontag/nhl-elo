// "Player comparison, league shape": the optional second version of the comparison post. For 5v5 offence, defence and
// net Impact it draws the whole league's spread of that rating as a soft shape, marks where each player sits on it
// (a dot with a dotted line down to his own 90% range), and shows the gap between them with its own range.
// Same numbers, margins and gap rule as the plain comparison card (lib/skaters.ts), so the two never disagree.
//
// Colour: blue / red / grey keep their one meaning (better / worse / unclear against average) and appear only in each
// player's number. Who is who is carried by ink and burnt orange. THE ORANGE IS FOR THIS CARD ONLY: it never means good
// or bad, and it does not belong in the shared palette (svg.ts C), so it is defined here and nowhere else.

import { callVerb } from "../confidence.ts";
import { gap, metric, posGroup, qualifies, verdictOf, type Skater, type Verdict } from "../skaters.ts";
import { fullCaption, type Post } from "./cards.ts";
import type { CaptionParts } from "./platforms.ts";
import type { Comparison } from "./compare.ts";
import { C, esc, footer, header, band, HEAD, BODY, para, svg as svgOf, text, wrap } from "./svg.ts";

/** Identity colour for the second player on this card. Not a verdict colour; not part of the shared palette. */
export const ORANGE = "#B4530A";

const SITE = "greyareahockey.com";
const ROWS = [
  { key: "ev_off", label: "OFF IMPACT", word: "offence" },
  { key: "ev_def", label: "DEF IMPACT", word: "defence" },
  { key: "ev_net", label: "5V5 IMPACT", word: "overall" },
] as const;

// One fixed scale for every row, so a rating means the same distance on the page wherever it appears.
const D0 = -0.55, D1 = 0.6, TICKS = [-0.4, -0.2, 0, 0.2, 0.4, 0.6];
const BW = 0.03, STEPS = 110, SHAPE_H = 76;
const f2 = (v: number) => (Math.abs(v) < 0.005 ? "0.00" : `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`);
const hue = (v: Verdict) => (v === "good" ? C.blue : v === "bad" ? C.red : C.greyMark);

function kde(vals: number[]): number[] {
  const k = 1 / (vals.length * BW * Math.sqrt(2 * Math.PI));
  return Array.from({ length: STEPS + 1 }, (_, i) => {
    const x = D0 + ((D1 - D0) * i) / STEPS;
    let s = 0;
    for (const v of vals) s += Math.exp(-0.5 * ((x - v) / BW) ** 2);
    return s * k;
  });
}
const density = (vals: number[], x: number) => {
  let s = 0;
  for (const v of vals) s += Math.exp(-0.5 * ((x - v) / BW) ** 2);
  return s / (vals.length * BW * Math.sqrt(2 * Math.PI));
};
const quantile = (sorted: number[], q: number) => {
  const p = (sorted.length - 1) * q, i = Math.floor(p);
  return sorted[i] + (sorted[Math.min(i + 1, sorted.length - 1)] - sorted[i]) * (p - i);
};

/** The headline, from which of offence / defence / net are clearly separated. */
function headlineOf(c: Comparison, g: Record<string, "a" | "b" | "even" | null>): string {
  const { a, b } = c, s = callVerb(c.level as 90), nm = (w: "a" | "b") => (w === "a" ? a.last : b.last);
  const off = g.ev_off === "a" || g.ev_off === "b" ? g.ev_off : null, def = g.ev_def === "a" || g.ev_def === "b" ? g.ev_def : null;
  const net = g.ev_net === "a" || g.ev_net === "b" ? g.ev_net : null;
  if (net) return `${nm(net)} ${s} better overall${off && off === net ? ", led by offence" : def && def === net ? ", led by defence" : ""}.`;
  if (off && def && off !== def) return `${nm(off)} has the offence, ${nm(def)} the defence.`;
  if (off || def) {
    const w = (off ?? def)!, what = off ? "offence" : "defence";
    return `${nm(w)} ${s} better on ${what}.`;
  }
  return `${a.last} and ${b.last}: nothing clear on offence, defence or overall.`;
}

/** One line with each player's name in his own colour (ink / orange), the rest in the base colour. */
function nameLine(x: number, y: number, line: string, size: number, a: string, b: string): string {
  const spans = line.split(new RegExp(`(${[a, b].map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`)).filter(Boolean)
    .map((s) => `<tspan fill="${s === b ? ORANGE : C.ink}">${esc(s)}</tspan>`).join("");
  return `<text x="${x}" y="${y}" font-family="${HEAD}" font-weight="700" font-size="${size}" xml:space="preserve">${spans}</text>`;
}

const arrow = (x: number, y: number, dir: 1 | -1) =>   // a small arrow drawn as lines, so it needs no glyph from the font
  `<path d="M${x},${y} h${14 * dir} M${x + 14 * dir},${y} l${-5 * dir},-4 M${x + 14 * dir},${y} l${-5 * dir},4" fill="none" stroke="${C.grey}" stroke-width="1.6" stroke-linecap="round"/>`;

export function compareShapeCard(o: { c: Comparison; league: Skater[]; minToi: number }): Post | null {
  const { c, league, minToi } = o;
  if (!c.samePos) return null;   // the shape is one position group's spread: forwards with forwards, defensemen with defensemen
  const A = league.find((r) => r.player_id === c.a.id), B = league.find((r) => r.player_id === c.b.id);
  if (!A || !B) return null;
  const group = posGroup(A.pos), pool = league.filter((r) => posGroup(r.pos) === group && qualifies(r, minToi));
  const W = 1080, H = 1350, pad = 56, cw = W - 2 * pad, LEFT = 104, BASE = 88;
  const X = (v: number) => LEFT + ((Math.min(Math.max(v, D0), D1) - D0) / (D1 - D0)) * (cw - LEFT);
  const Y1 = BASE + 26, Y2 = BASE + 46, Y3 = BASE + 72;

  // each row's league values, estimates, ranges and gap, from the same metric definitions the site uses
  const rows = ROWS.map((r) => {
    const m = metric(r.key)!;
    const vals = pool.map((p) => m.get(p)).filter((v): v is number => v != null && Number.isFinite(v));
    const a = m.get(A), b = m.get(B), ma = m.margin?.(A), mb = m.margin?.(B), g = gap(m, A, B);
    if (vals.length < 30 || a == null || b == null || ma == null || mb == null || !Number.isFinite(ma) || !Number.isFinite(mb) || !g) return null;
    return { ...r, m, vals: vals.sort((x, y) => x - y), a, b, ma, mb, g, va: verdictOf(m, A), vb: verdictOf(m, B) };
  });
  if (rows.some((r) => !r)) return null;
  const R = rows as NonNullable<(typeof rows)[number]>[];
  const dens = R.map((r) => kde(r.vals)), SC = SHAPE_H / Math.max(...dens.flat());

  const headline = headlineOf(c, Object.fromEntries(R.map((r) => [r.key, r.g.better])));
  const n = pool.length, who = group === "F" ? "forwards" : "defensemen";
  let body = header(W, pad, `${c.a.last} vs ${c.b.last} · ${c.season} through ${c.through}`)
    + band(pad, pad + 40, cw / 2 - 3, c.a.team.split("/")[0]) + band(pad + cw / 2 + 3, pad + 40, cw / 2 - 3, c.b.team.split("/")[0]);
  const lines = wrap(headline, 54, cw, HEAD, 700).slice(0, 2);
  lines.forEach((l, i) => { body += nameLine(pad, 166 + i * 58, l, 54, c.a.last, c.b.last); });
  const subY = 166 + (lines.length - 1) * 58 + 40;
  const tie = !R[2].g.better || R[2].g.better === "even" ? (R.slice(0, 2).some((r) => r.g.better === "a" || r.g.better === "b") ? " Overall, nothing separates them." : "") : "";
  body += text(pad, subY, `5v5 Impact against ${n} ${who} with ${minToi}+ minutes.${tie}`, { size: 22, fill: C.grey, max: cw });

  const rowTop = subY + 30, pitch = 290;
  R.forEach((r, k) => {
    const ty = rowTop + k * pitch, clear = r.g.better === "a" || r.g.better === "b";
    const lo = (e: number, mg: number) => e - mg, hi = (e: number, mg: number) => e + mg;
    const who2 = r.g.better === "a" ? c.a.last : c.b.last;
    // heading, each player's number, and the verdict on the right
    body += `<text x="${pad}" y="${ty + 24}" font-family="${BODY}" font-weight="600" font-size="26" letter-spacing="1.6" fill="${C.ink}">${r.label}</text>`;
    const val = [{ n: c.a.last, e: r.a, v: r.va, col: C.ink }, { n: c.b.last, e: r.b, v: r.vb, col: ORANGE }];
    body += `<text x="${pad}" y="${ty + 56}" font-family="${BODY}" font-size="21" xml:space="preserve">`
      + `<tspan font-weight="700" fill="${val[0].col}">${esc(val[0].n)}</tspan> <tspan font-weight="700" fill="${hue(val[0].v)}">${f2(val[0].e)}</tspan><tspan fill="${C.grey}">  ·  </tspan>`
      + `<tspan font-weight="700" fill="${val[1].col}">${esc(val[1].n)}</tspan> <tspan font-weight="700" fill="${hue(val[1].v)}">${f2(val[1].e)}</tspan></text>`;
    const dlo = r.g.diff - r.g.margin, dhi = r.g.diff + r.g.margin;
    const sub = clear ? `Gap 90% range ${(Math.abs(r.g.diff) - r.g.margin).toFixed(2)} to ${(Math.abs(r.g.diff) + r.g.margin).toFixed(2)}` : `Gap ${f2(r.g.diff)}, range ${f2(dlo)} to ${f2(dhi)}`;
    if (clear) {
      const head = `${who2} by ${Math.abs(r.g.diff).toFixed(2)}`;
      body += text(W - pad, ty + 28, head, { size: 38, family: HEAD, weight: 700, anchor: "end", max: 420 });
      const tw = Math.min(420, head.length * 18.5), chipW = 156;
      body += `<rect x="${W - pad - tw - chipW - 14}" y="${ty + 4}" width="${chipW}" height="28" rx="4" fill="${C.ink}"/>`
        + `<text x="${W - pad - tw - chipW / 2 - 14}" y="${ty + 24}" text-anchor="middle" font-family="${BODY}" font-weight="600" font-size="15" letter-spacing="1.2" fill="${C.white}">CLEARLY BETTER</text>`;
    } else body += text(W - pad, ty + 28, "Nothing clear between them", { size: 38, family: HEAD, weight: 700, anchor: "end", fill: C.grey, max: 440 });
    body += text(W - pad, ty + 54, sub, { size: 20, fill: C.grey, anchor: "end" });

    // the chart
    const cy0 = ty + 70, d = dens[k], vals = r.vals;
    let g = `<g transform="translate(${pad},${cy0})">`;
    for (const t of [-0.4, -0.2, 0.2, 0.4, 0.6]) g += `<line x1="${X(t) - pad}" y1="6" x2="${X(t) - pad}" y2="${Y3 + 22}" stroke="${C.line}"/>`;
    const gx = (v: number) => X(v) - pad;   // the group is translated by the page margin
    g += `<line x1="${gx(0)}" y1="4" x2="${gx(0)}" y2="${Y3 + 24}" stroke="${C.mid}" stroke-width="1.5" stroke-dasharray="5 4"/>`;
    const pts = d.map((y, i) => [gx(D0 + ((D1 - D0) * i) / STEPS), BASE - y * SC] as const);
    const q25 = quantile(vals, 0.25), q75 = quantile(vals, 0.75), q90 = quantile(vals, 0.9);
    const xs = pts.map((_, i) => D0 + ((D1 - D0) * i) / STEPS);
    g += `<path d="M${pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" L")} L${gx(D1)},${BASE} L${gx(D0)},${BASE}Z" fill="${C.line}"/>`;
    const inner = pts.filter((_, i) => xs[i] >= q25 && xs[i] <= q75);
    g += `<path d="M${gx(q25).toFixed(1)},${BASE} L${inner.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" L")} L${gx(q75).toFixed(1)},${BASE}Z" fill="${C.zone}"/>`;
    g += `<line x1="${gx(q90).toFixed(1)}" y1="${BASE}" x2="${gx(q90).toFixed(1)}" y2="${BASE - 20}" stroke="${C.mid}" stroke-width="1.5"/>`;
    const P = [{ e: r.a, mg: r.ma, y: Y1, col: C.ink, name: c.a.last }, { e: r.b, mg: r.mb, y: Y2, col: ORANGE, name: c.b.last }];
    for (const p of P) {
      const yc = BASE - density(vals, p.e) * SC;
      g += `<line x1="${gx(p.e)}" y1="${yc}" x2="${gx(p.e)}" y2="${p.y}" stroke="${p.col}" stroke-width="2" stroke-dasharray="2 4" stroke-linecap="round"/>`
        + `<circle cx="${gx(p.e)}" cy="${yc}" r="6.5" fill="${p.col}" stroke="${C.ice}" stroke-width="2"/>`;
    }
    // names beside the dots: the lower estimate's name to its left, the higher's to its right
    const ordered = [...P].sort((x, y) => x.e - y.e);
    ordered.forEach((p, i) => {
      const yc = BASE - density(vals, p.e) * SC;
      g += `<text x="${gx(p.e) + (i === 0 ? -10 : 10)}" y="${Math.max(yc - 8, 16)}" text-anchor="${i === 0 ? "end" : "start"}" font-family="${BODY}" font-weight="700" font-size="20" fill="${p.col}">${esc(p.name)}</text>`;
    });
    for (const t of TICKS) g += `<text x="${gx(t)}" y="${BASE + 17}" text-anchor="${t === 0.6 ? "end" : "middle"}" font-family="${BODY}" font-size="15" fill="${C.grey}" stroke="${C.ice}" stroke-width="4" paint-order="stroke">${t === 0 ? "0" : f2(t)}</text>`;
    for (const p of P) {
      g += `<rect x="${gx(lo(p.e, p.mg))}" y="${p.y}" width="${gx(hi(p.e, p.mg)) - gx(lo(p.e, p.mg))}" height="14" rx="2" fill="${p.col}" fill-opacity="0.22" stroke="${p.col}" stroke-width="1.5"/>`
        + `<line x1="${gx(p.e)}" y1="${p.y - 2}" x2="${gx(p.e)}" y2="${p.y + 16}" stroke="${p.col}" stroke-width="3"/>`;
    }
    const gcol = clear ? C.ink : C.mid, [g0, g1] = [gx(0), gx(r.g.diff)].sort((x, y) => x - y);
    g += `<rect x="${gx(dlo)}" y="${Y3}" width="${gx(dhi) - gx(dlo)}" height="18" rx="3" fill="${C.line}"/>`
      + `<rect x="${g0}" y="${Y3 + 4}" width="${g1 - g0}" height="10" fill="${gcol}"/>`
      + `<line x1="${gx(r.g.diff)}" y1="${Y3 - 2}" x2="${gx(r.g.diff)}" y2="${Y3 + 20}" stroke="${C.ink}" stroke-width="2.5"/>`;
    g += `<text x="0" y="${Y1 + 13}" font-family="${BODY}" font-weight="700" font-size="18" fill="${C.ink}">${esc(c.a.last)}</text>`
      + `<text x="0" y="${Y2 + 13}" font-family="${BODY}" font-weight="700" font-size="18" fill="${ORANGE}">${esc(c.b.last)}</text>`
      + `<text x="0" y="${Y3 + 15}" font-family="${BODY}" font-weight="700" font-size="18" fill="${C.ink}">Gap</text>`;
    // which side of the gap favours whom (a = left of zero is the second player: a − b > 0 means the first is ahead)
    const dy = Y3 + 38;
    g += `${arrow(gx(0) - 8 - 0, dy - 5, -1)}<text x="${gx(0) - 8 - 20}" y="${dy}" text-anchor="end" font-family="${BODY}" font-size="16" fill="${C.grey}">${esc(c.b.last)} ahead</text>`
      + `<text x="${gx(0) + 8 + 20}" y="${dy}" font-family="${BODY}" font-size="16" fill="${C.grey}">${esc(c.a.last)} ahead</text>${arrow(gx(0) + 8, dy - 5, 1)}`;
    body += g + "</g>";
  });

  // caption under the three rows, then the picture key
  const capY = rowTop + 3 * pitch + 12;
  body += text(W / 2, capY, `xG per 60 above an average ${group === "F" ? "forward" : "defenseman"} (numbers under each shape) · worse on the left, better on the right`, { size: 20, fill: C.grey, anchor: "middle", max: cw });
  const kw = cw / 5, ky = capY + 22;
  const bar = (x: number, w: number, y: number, col: string) => `<rect x="${x}" y="${y}" width="${w}" height="8" rx="1.5" fill="${col}" fill-opacity="0.25" stroke="${col}" stroke-width="1.3"/>`;
  const pics = [
    `<path d="M2,30 C14,30 18,6 32,6 C46,6 50,30 62,30Z" fill="${C.line}"/><path d="M22,30 C26,12 28,6 32,6 C36,6 38,12 42,30Z" fill="${C.zone}"/>`,
    `<path d="M2,30 C14,30 18,6 32,6 C46,6 50,30 62,30Z" fill="${C.line}"/><line x1="22" y1="17" x2="22" y2="33" stroke="${ORANGE}" stroke-width="2" stroke-dasharray="2 3"/><circle cx="22" cy="17" r="4.5" fill="${ORANGE}"/><line x1="44" y1="19" x2="44" y2="33" stroke="${C.ink}" stroke-width="2" stroke-dasharray="2 3"/><circle cx="44" cy="19" r="4.5" fill="${C.ink}"/>`,
    `<rect x="6" y="6" width="44" height="10" rx="2" fill="${C.ink}" fill-opacity="0.22" stroke="${C.ink}" stroke-width="1.5"/><line x1="30" y1="3" x2="30" y2="19" stroke="${C.ink}" stroke-width="3"/><rect x="14" y="22" width="44" height="10" rx="2" fill="${ORANGE}" fill-opacity="0.22" stroke="${ORANGE}" stroke-width="1.5"/><line x1="40" y1="19" x2="40" y2="35" stroke="${ORANGE}" stroke-width="3"/>`,
    `<rect x="4" y="3" width="56" height="12" rx="2" fill="${C.line}"/><rect x="26" y="6" width="26" height="6" fill="${C.ink}"/><line x1="26" y1="0" x2="26" y2="18" stroke="${C.mid}" stroke-width="1.5" stroke-dasharray="3 2"/><rect x="4" y="20" width="56" height="12" rx="2" fill="${C.line}"/><rect x="26" y="23" width="6" height="6" fill="${C.mid}"/>`,
    `<line x1="32" y1="0" x2="32" y2="34" stroke="${C.mid}" stroke-width="1.5" stroke-dasharray="3 2"/>${bar(38, 22, 3, C.blue)}${bar(20, 26, 13, C.greyMark)}${bar(4, 22, 23, C.red)}`,
  ];
  const labels = [`All ${n} ${who}`, "Where each sits", "90% range, tick = estimate", "Gap: dark if clear", "Number blue or red if clear of 0"];
  pics.forEach((p, i) => {
    const x = pad + i * kw;
    body += `<g transform="translate(${x},${ky}) scale(0.78)">${p}</g>`
      + para(x + 56, ky + 12, labels[i], { size: 15, lh: 18, max: kw - 62, fill: C.ink, lines: 2 }).svg;
  });
  body += footer(W, H, pad, "Impact is adjusted for linemates and opponents. Gap range treats the two errors as independent. Not affiliated with the NHL.", true);

  const parts: CaptionParts = {
    lines: [headline, ...R.map((r) => r.g.better === "a" || r.g.better === "b" ? `${r.g.better === "a" ? c.a.last : c.b.last} ahead on ${r.word} (${f2(r.g.better === "a" ? r.a : r.b)} vs ${f2(r.g.better === "a" ? r.b : r.a)}).` : "").filter(Boolean)],
    must: 1, link: `${SITE}/compare?a=${c.a.id}&b=${c.b.id}`, teams: [c.a.team, c.b.team].map((t) => t.split("/").pop()!),
  };
  const alt = `${headline} For each of offence, defence and overall 5v5 Impact, the league's spread of ${n} ${who} is drawn as a shape, with ${c.a.last} and ${c.b.last} marked on it, each with a 90% range, and the gap between them with its own range. ${R.map((r) => `${r.word}: ${c.a.last} ${f2(r.a)}, ${c.b.last} ${f2(r.b)}, ${r.g.better === "a" || r.g.better === "b" ? `${r.g.better === "a" ? c.a.last : c.b.last} clearly ahead` : "nothing clear between them"}.`).join(" ")}`;
  return { kind: `compare-shape-${c.a.id}-${c.b.id}`, title: `${c.a.last} vs ${c.b.last} (league shape)`, due: false, why: "On demand", svg: svgOf(W, H, body), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}

