// "Player comparison" for two goalies, in the league-shape style of the skater card (shapeRow.ts draws the rows). The two
// things people mix up, one row each: talent (every season since 2021-22, pulled toward average) and this season's results
// (luck included). Under them, both seasons adding up on one chart. Same numbers and rules as goalieCard.ts.
//
// The season chart runs along expected goals faced, not games: luck's usual range depends only on that, so one grey band is
// right for both goalies however much each has played.

import { z } from "../confidence.ts";
import { fullCaption, type Post } from "./cards.ts";
import type { GoalieCardData } from "./goalieCard.ts";
import type { CaptionParts } from "./platforms.ts";
import { rect, sgn } from "./playerCard.ts";
import { hue, kde, nameLine, ORANGE, shapeKey, shapeRow, type RowScale, type RowSide } from "./shapeRow.ts";
import { band, C, footer, HEAD, header, signed, svg as svgOf, text, wrap } from "./svg.ts";

const SITE = "greyareahockey.com";
/** Under this many games the season gets no verdict (as on the goalie card). */
export const MIN_GAMES = 5;
/** Fewer goalies than this and there's no shape worth drawing. */
export const MIN_POOL = 30;
const plain = (v: number) => v.toFixed(1), tick = (v: number) => signed(v, 0);
export const TALENT: RowScale = { d0: -15, d1: 18, ticks: [-10, -5, 0, 5, 10, 15], bw: 1.1, fmt: (v) => signed(v), plain, tick };
export const RESULTS: RowScale = { d0: -80, d1: 90, ticks: [-60, -30, 0, 30, 60], bw: 6, fmt: (v) => signed(v), plain, tick };

type Call = "a" | "b" | "even";
interface Gap { diff: number; margin: number; better: Call }
const gapOf = (a: RowSide, b: RowSide): Gap => {
  const diff = a.e - b.e, margin = Math.hypot(a.m, b.m);
  return { diff, margin, better: Math.abs(diff) <= margin ? "even" : diff > 0 ? "a" : "b" };
};

export interface GoalieComparison {
  a: GoalieCardData; b: GoalieCardData; na: string; nb: string;
  talent: { a: RowSide; b: RowSide; gap: Gap };
  /** Goals saved per 100 expected, this season only. No call if either has played too few games. */
  season: { a: RowSide; b: RowSide; gap: Gap; few: boolean };
}

/** Both sides from their own card data (at the same confidence level); null if either has no talent rating or hasn't faced a shot. */
export function compareGoalies(a: GoalieCardData, b: GoalieCardData): GoalieComparison | null {
  if (a.id === b.id || a.talent == null || b.talent == null || a.talentM == null || b.talentM == null || !(a.xga > 0) || !(b.xga > 0)) return null;
  let na = a.last, nb = b.last;
  if (na === nb) [na, nb] = a.first[0] !== b.first[0] ? [`${a.first[0]}. ${na}`, `${b.first[0]}. ${nb}`] : [a.name, b.name];
  const t = (d: GoalieCardData, name: string): RowSide => ({ name, e: d.talent!, m: d.talentM!, v: d.talentV });
  const s = (d: GoalieCardData, name: string): RowSide => ({ name, e: (d.gsax / d.xga) * 100, m: (d.gsaxM / d.xga) * 100, v: d.seasonV });
  const ta = t(a, na), tb = t(b, nb), sa = s(a, na), sb = s(b, nb), few = a.gp < MIN_GAMES || b.gp < MIN_GAMES;
  const g = gapOf(sa, sb);
  return { a, b, na, nb, talent: { a: ta, b: tb, gap: gapOf(ta, tb) }, season: { a: sa, b: sb, gap: few ? { ...g, better: "even" } : g, few } };
}

export function goalieCompareHeadline(c: GoalieComparison): string {
  const nm = (w: Call) => (w === "a" ? c.na : c.nb), t = c.talent.gap.better, s = c.season.gap.better;
  if (t !== "even") {
    const lead = `${nm(t)} is clearly the better goalie`;
    return c.season.few ? `${lead}. It's too early to compare their seasons.` : s === t ? `${lead}, and this season backs it up.`
      : s === "even" ? `${lead}. This season alone can't separate them.` : `${lead}, but ${nm(s)} has had the better season.`;
  }
  if (c.season.few) return `${c.na} or ${c.nb}: too close to call, and too early to compare their seasons.`;
  return s === "even" ? `${c.na} or ${c.nb}: too close to call, on talent and on this season.`
    : `${nm(s)} has had the better season. Who's the better goalie is too close to call.`;
}

/** Both running totals of goals saved above expected, along expected goals faced, in the band luck alone usually stays in. */
function runs(c: GoalieComparison, x: number, y: number, w: number, h: number): string {
  const side = [{ d: c.a, name: c.na, col: C.ink }, { d: c.b, name: c.nb, col: ORANGE }].filter((s) => s.d.run.length).map((s) => {
    // each game's band is z·√(xG so far), so the xG faced so far comes straight back out of it
    const pts = [{ v: 0, q: 0 }, ...s.d.run.map((p) => ({ v: p.v, q: (p.band / z()) ** 2 }))];
    return { ...s, pts, last: pts[pts.length - 1] };
  });
  if (!side.length) return "";
  const x0 = x + 40, right = 168, q1 = Math.max(...side.map((s) => s.last.q)), lim = (q: number) => z() * Math.sqrt(q);
  const ext = Math.max(6, lim(q1), ...side.flatMap((s) => s.pts.map((p) => Math.abs(p.v)))) * 1.06, tick = [2, 5, 10, 20].find((s) => ext / s < 2.6) ?? 20;
  const X = (q: number) => x0 + (q / q1) * (w - 40 - right), Y = (v: number) => y + h / 2 - (v / ext) * (h / 2);
  let out = "";
  const grid = Array.from({ length: 41 }, (_, i) => (q1 * i) / 40), edge = (s: 1 | -1) => grid.map((q) => `${X(q).toFixed(1)},${Y(s * lim(q)).toFixed(1)}`);
  out += `<path d="M${edge(1).join("L")}L${edge(-1).reverse().join("L")}Z" fill="${C.zone}" opacity="0.55"/>`;
  for (let v = -Math.floor(ext / tick) * tick; v <= ext; v += tick) out += rect(x0, Y(v) - 0.5, w - 40 - right, 1, v ? C.line : C.mid) + text(x0 - 8, Y(v) + 6, signed(v, 0), { size: 16, fill: C.grey, anchor: "end" });
  const step = [5, 10, 20, 50].find((s) => q1 / s <= 6) ?? 50;
  for (let q = step; q <= q1; q += step) out += text(X(q), y + h + 18, String(q), { size: 15, fill: C.grey, anchor: "middle" });
  for (const s of side) out += `<path d="M${s.pts.map((p) => `${X(p.q).toFixed(1)},${Y(p.v).toFixed(1)}`).join("L")}" fill="none" stroke="${s.col}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>`
    + `<circle cx="${X(s.last.q)}" cy="${Y(s.last.v)}" r="7" fill="${s.col}" stroke="${C.ice}" stroke-width="2"/>`;
  // names in the right margin, level with where each line ends, kept apart
  const lab = side.map((s) => ({ ...s, ly: Y(s.last.v) })).sort((p, q) => p.ly - q.ly);
  if (lab.length === 2 && lab[1].ly - lab[0].ly < 46) { const m = (lab[0].ly + lab[1].ly) / 2; lab[0].ly = m - 23; lab[1].ly = m + 23; }
  const off = lab.length ? Math.min(0, y + h - 14 - lab[lab.length - 1].ly) || Math.max(0, y + 8 - lab[0].ly) : 0;
  for (const s of lab) out += text(x + w - right + 18, s.ly + off + 2, s.name, { size: 20, weight: 700, fill: s.col, max: right - 20 })
    + text(x + w - right + 18, s.ly + off + 22, `${signed(s.d.gsax)} GSAx`, { size: 17, fill: C.grey });
  return out;
}

const pc = (v: number | null) => (v == null ? "–" : `${(v * 100).toFixed(1)}%`);

/** `league` = this season's goalies with enough games: their talent ratings and results, for the two shapes. */
export function goalieCompareCard(o: { c: GoalieComparison; league: { talent: number | null; gsax: number; xga: number }[]; minGp: number }): Post {
  const { c, league, minGp } = o, W = 1080, H = 1350, pad = 56, cw = W - 2 * pad, head = goalieCompareHeadline(c), n = league.length;
  let b = header(W, pad, `${c.na} vs ${c.nb} · ${c.a.season} through ${c.a.through}`)
    + band(pad, pad + 40, cw / 2 - 3, c.a.team.split("/").pop()!) + band(pad + cw / 2 + 3, pad + 40, cw / 2 - 3, c.b.team.split("/").pop()!);
  const lines = wrap(head, 46, cw, HEAD, 700).slice(0, 2);
  lines.forEach((l, i) => { b += nameLine(pad, 158 + i * 50, l, 46, c.na, c.nb); });
  const y0 = 158 + (lines.length - 1) * 50;
  [{ d: c.a, x: pad, anchor: "start" as const }, { d: c.b, x: W - pad, anchor: "end" as const }].forEach(({ d, x, anchor }, i) => {
    b += text(x, y0 + 40, d.name, { size: 24, weight: 700, fill: i ? ORANGE : C.ink, anchor, max: cw / 2 - 16 })
      + text(x, y0 + 66, `${d.team}${d.age != null ? ` · age ${d.age}` : ""} · ${d.gp} GP · ${(d.sog / Math.max(d.gp, 1)).toFixed(1)} shots a game`, { size: 19, fill: C.grey, anchor, max: cw / 2 - 16 });
  });

  const top = y0 + 92, pitch = 276;
  const row = (label: string, p: { a: RowSide; b: RowSide; gap: Gap }, all: (number | null)[], s: RowScale, y: number, words: { tag?: string; none?: string }) => {
    const got = all.filter((v): v is number => v != null && Number.isFinite(v)).sort((u, v) => u - v), vals = got.length >= MIN_POOL ? got : [];
    // without a league shape the dots sit on the baseline
    const dens = vals.length ? kde(vals, s) : Array.from({ length: 111 }, () => 0);
    return shapeRow({ label, ...p, ...words, vals: vals.length ? vals : [0], dens, top: vals.length ? Math.max(...dens) : 1e9 }, s, y);
  };
  b += row("TALENT, SINCE 2021-22", c.talent, league.map((g) => g.talent), TALENT, top, {})
    + row("RESULTS, THIS SEASON", c.season, league.map((g) => (g.gsax / g.xga) * 100), RESULTS, top + pitch, { tag: "CLEAR GAP", none: c.season.few ? "Too few games to judge" : undefined });

  const capY = top + 2 * pitch + 18;
  b += text(W / 2, capY, "goals saved per 100 expected (numbers under each shape) · worse on the left, better on the right", { size: 19, fill: C.grey, anchor: "middle", max: cw });

  const cy = capY + 42, ch = 138;
  b += text(pad, cy, "How each season added up", { size: 26, family: HEAD, weight: 600 })
    + text(W - pad, cy, "goals saved above expected (GSAx) · grey = where luck alone usually keeps a goalie", { size: 17, fill: C.grey, anchor: "end" })
    + runs(c, pad, cy + 16, cw, ch) + text(pad + 40, cy + ch + 34, "xG faced", { size: 15, fill: C.grey });

  const ty = cy + ch + 62, cols = [360, 480, 650, 800, W - pad];
  b += rect(pad, ty - 14, cw, 1, C.line);
  ["GSAx", "save %", "expected save %", "goals allowed", "expected goals against"].forEach((l, i) => { b += text(cols[i], ty + 8, l, { size: 16, fill: C.grey, anchor: "end" }); });
  [{ d: c.a, name: c.na, col: C.ink }, { d: c.b, name: c.nb, col: ORANGE }].forEach((s, i) => {
    const y = ty + 36 + i * 29;
    b += text(pad, y, s.name, { size: 21, weight: 700, fill: s.col, max: 240 });
    [signed(s.d.gsax), pc(s.d.sv), pc(s.d.xsv), String(s.d.ga), s.d.xga.toFixed(1)].forEach((v, k) => { b += text(cols[k], y, v, { size: 25, family: HEAD, weight: 700, anchor: "end", fill: !k && (s.d.seasonV === "good" || s.d.seasonV === "bad") ? hue(s.d.seasonV) : C.ink }); });
  });
  b += shapeKey(pad, ty + 82, cw, `All ${n} goalies with ${minGp}+ games`)
    + footer(W, H, pad, `${c.a.level}% ranges. Each row has its own scale. Talent pools every season since 2021-22 and is pulled toward average; results are this season only, luck included. Not affiliated with the NHL.`, true);

  const t = c.talent, s = c.season, ppg = (d: GoalieCardData) => (d.pelo == null ? null : sgn(d.pelo));
  const parts: CaptionParts = {
    lines: [head,
      `This season: ${c.na} ${signed(c.a.gsax)} goals saved above expected (GSAx) in ${c.a.gp} GP, ${c.nb} ${signed(c.b.gsax)} in ${c.b.gp}.`,
      `Talent since 2021-22, goals saved per 100 expected: ${signed(t.a.e)} vs ${signed(t.b.e)}.`,
      `Save %: ${pc(c.a.sv)} vs ${pc(c.b.sv)}.`,
      ...(ppg(c.a) && ppg(c.b) ? [`pELO: ${ppg(c.a)} vs ${ppg(c.b)}.`] : [])],
    must: 2, link: `${SITE}/goalies`, teams: [c.a.team, c.b.team].map((x) => x.split("/").pop()!),
  };
  const call = (g: Gap, few = false) => (few ? "too few games to judge" : g.better === "even" ? "nothing clear between them" : `${g.better === "a" ? c.na : c.nb} clearly ahead`);
  const alt = `${head} Goals saved per 100 expected, each with a ${c.a.level}% range on the league's spread of ${n} goalies. Talent since 2021-22: ${c.na} ${signed(t.a.e)}, ${c.nb} ${signed(t.b.e)}, ${call(t.gap)}. `
    + `This season: ${c.na} ${signed(s.a.e)}, ${c.nb} ${signed(s.b.e)}, ${call(s.gap, s.few)}. A chart of both running totals of goals saved above expected (${signed(c.a.gsax)} and ${signed(c.b.gsax)}) against luck's usual range. Save percentage ${pc(c.a.sv)} and ${pc(c.b.sv)}.`;
  return { kind: `compare-goalies-${c.a.id}-${c.b.id}`, title: `${c.na} vs ${c.nb}`, due: false, why: "On demand", svg: svgOf(W, H, b), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}
