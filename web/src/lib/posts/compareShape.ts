// "Player comparison, league shape": the optional second version of the comparison post. For 5v5 offence, defence and
// net Impact it draws the whole league's spread of that rating as a soft shape, marks where each player sits on it
// (a dot with a dotted line down to his own 90% range), and shows the gap between them with its own range.
// Same numbers, margins and gap rule as the plain comparison card (lib/skaters.ts), so the two never disagree.
//
// Colour: blue / red / grey keep their one meaning (better / worse / unclear against average) and appear only in each
// player's number. Who is who is carried by ink and burnt orange. THE ORANGE IS FOR THE COMPARISON CARDS ONLY: it never means good
// or bad, and it does not belong in the shared palette (svg.ts C), so it is defined with the rows (shapeRow.ts).

import { callVerb } from "../confidence.ts";
import { gap, metric, posGroup, qualifies, verdictOf, type Skater } from "../skaters.ts";
import { fullCaption, type Post } from "./cards.ts";
import type { CaptionParts } from "./platforms.ts";
import type { Comparison } from "./compare.ts";
import { kde, nameLine, shapeKey, shapeRow, type RowScale } from "./shapeRow.ts";
import { C, footer, header, band, HEAD, svg as svgOf, text, wrap } from "./svg.ts";

const SITE = "greyareahockey.com";
const ROWS = [
  { key: "ev_off", label: "OFF IMPACT", word: "offence" },
  { key: "ev_def", label: "DEF IMPACT", word: "defence" },
  { key: "ev_net", label: "5V5 IMPACT", word: "overall" },
] as const;

// One fixed scale for every row, so a rating means the same distance on the page wherever it appears.
const f2 = (v: number) => (Math.abs(v) < 0.005 ? "0.00" : `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`);
const SCALE: RowScale = { d0: -0.55, d1: 0.6, ticks: [-0.4, -0.2, 0, 0.2, 0.4, 0.6], bw: 0.03, fmt: f2, plain: (v) => v.toFixed(2) };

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

export function compareShapeCard(o: { c: Comparison; league: Skater[]; minToi: number }): Post | null {
  const { c, league, minToi } = o;
  if (!c.samePos) return null;   // the shape is one position group's spread: forwards with forwards, defensemen with defensemen
  const A = league.find((r) => r.player_id === c.a.id), B = league.find((r) => r.player_id === c.b.id);
  if (!A || !B) return null;
  const group = posGroup(A.pos), pool = league.filter((r) => posGroup(r.pos) === group && qualifies(r, minToi));
  const W = 1080, H = 1350, pad = 56, cw = W - 2 * pad;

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
  const dens = R.map((r) => kde(r.vals, SCALE)), TOP = Math.max(...dens.flat());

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
    body += shapeRow({ label: r.label, a: { name: c.a.last, e: r.a, m: r.ma, v: r.va }, b: { name: c.b.last, e: r.b, m: r.mb, v: r.vb }, gap: r.g, vals: r.vals, dens: dens[k], top: TOP }, SCALE, rowTop + k * pitch);
  });

  // caption under the three rows, then the picture key
  const capY = rowTop + 3 * pitch + 12;
  body += text(W / 2, capY, `xG per 60 above an average ${group === "F" ? "forward" : "defenseman"} (numbers under each shape) · worse on the left, better on the right`, { size: 20, fill: C.grey, anchor: "middle", max: cw });
  body += shapeKey(pad, capY + 22, cw, `All ${n} ${who}`);
  body += footer(W, H, pad, "Impact is adjusted for linemates and opponents. Gap range treats the two errors as independent. Not affiliated with the NHL.", true);

  const parts: CaptionParts = {
    lines: [headline, ...R.map((r) => r.g.better === "a" || r.g.better === "b" ? `${r.g.better === "a" ? c.a.last : c.b.last} ahead on ${r.word} (${f2(r.g.better === "a" ? r.a : r.b)} vs ${f2(r.g.better === "a" ? r.b : r.a)}).` : "").filter(Boolean)],
    must: 1, link: `${SITE}/compare?a=${c.a.id}&b=${c.b.id}`, teams: [c.a.team, c.b.team].map((t) => t.split("/").pop()!),
  };
  const alt = `${headline} For each of offence, defence and overall 5v5 Impact, the league's spread of ${n} ${who} is drawn as a shape, with ${c.a.last} and ${c.b.last} marked on it, each with a 90% range, and the gap between them with its own range. ${R.map((r) => `${r.word}: ${c.a.last} ${f2(r.a)}, ${c.b.last} ${f2(r.b)}, ${r.g.better === "a" || r.g.better === "b" ? `${r.g.better === "a" ? c.a.last : c.b.last} clearly ahead` : "nothing clear between them"}.`).join(" ")}`;
  return { kind: `compare-shape-${c.a.id}-${c.b.id}`, title: `${c.a.last} vs ${c.b.last} (league shape)`, due: false, why: "On demand", svg: svgOf(W, H, body), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}

