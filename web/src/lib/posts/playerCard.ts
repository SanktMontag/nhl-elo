// "Player card" post: one skater's season in one picture, the single-player version of the comparison card. One takeaway
// (how many ratings are clearly above or below average), pELO as the hero number, then each rating as a percentile bar.
// Same metrics, verdict rules and wording as the Player page (lib/skaters.ts), so the card never disagrees with the site.

import { posLabel } from "../position.ts";
import type { GameRow, PlayerInfo } from "../../data.ts";
import { strength, z } from "../confidence.ts";
import { skaterPelo } from "../pelo.ts";
import { formatValue, metric, ordinal, percentiles, posGroup, verdictOf, type Skater, type Verdict } from "../skaters.ts";
import { fullCaption, type Post } from "./cards.ts";
import { COMPARE_KEYS } from "./compare.ts";
import type { CaptionParts } from "./platforms.ts";
import { band, C, day, footer, HEAD, header, para, svg as svgOf, text } from "./svg.ts";

const SITE = "greyareahockey.com";
const NAMES: Record<string, string> = { pelo: "pELO", ev_net: "5v5 Impact", ev_off: "Off Impact", ev_def: "Def Impact", pp: "PP Impact", pk: "PK Impact", fin: "Finishing" };

export interface PlayerRow { key: string; label: string; value: string; pct: number | null; verdict: Verdict }
export type FormMetric = "share" | "ixg";
export const FORM_WINDOW = 10;
export interface FormSeries { metric: FormMetric; pts: { date: string; v: number }[]; season: number | null; games: number }
export interface PlayerCardData {
  form: FormSeries | null;
  id: number; name: string; first: string; last: string; team: string; pos: string; age: number | null; gp: number; toiGp: string;
  pelo: number | null; peloRange: number | null; peloVerdict: Verdict; rows: PlayerRow[]; level: number; minToi: number;
  season: string; through: string; good: number; bad: number; n: number;
}

const num = (v: number | null | undefined) => (v == null || Number.isNaN(v) ? 0 : v);
/** Rolling 10-game form, same maths as the Form chart on the Player page: on-ice 5v5 xG share, or his own xG per 60. */
export function formSeries(games: GameRow[], metric: FormMetric): FormSeries | null {
  const g = [...games].filter((x) => x.toi > 0).sort((a, b) => a.date.localeCompare(b.date) || a.game_id - b.game_id);
  if (g.length < FORM_WINDOW) return null;
  const val = (rows: GameRow[]) => {
    if (metric === "share") {
      const sh = rows.filter((r) => r.has_shifts);
      const f = sh.reduce((s, r) => s + num(r.oi_xgf_5v5), 0), a = sh.reduce((s, r) => s + num(r.oi_xga_5v5), 0);
      return f + a > 0 ? f / (f + a) : null;
    }
    const t = rows.reduce((s, r) => s + num(r.toi), 0);
    return t > 0 ? (60 * rows.reduce((s, r) => s + num(r.ixg), 0)) / t : null;
  };
  const pts = g.slice(FORM_WINDOW - 1).map((x, i) => ({ date: x.date, v: val(g.slice(i, i + FORM_WINDOW)) })).filter((p): p is { date: string; v: number } => p.v != null);
  return pts.length < 2 ? null : { metric, pts, season: val(g), games: g.length };
}

const mmss = (min: number) => `${Math.floor(min)}:${String(Math.round((min % 1) * 60)).padStart(2, "0")}`;
const ageOn = (birth: string | null | undefined, on: string) => {
  if (!birth) return null;
  const b = new Date(birth), d = new Date(on);
  let a = d.getFullYear() - b.getFullYear();
  if (d < new Date(d.getFullYear(), b.getMonth(), b.getDate())) a -= 1;
  return a;
};

export function playerCardData(o: { league: Skater[]; id: number; minToi: number; info: Map<number, PlayerInfo>; asOf: string; season: string; through: string; level: number; games?: GameRow[]; formMetric?: FormMetric }): PlayerCardData | null {
  const P = o.league.find((r) => r.player_id === o.id);
  if (!P) return null;
  const pct = percentiles(o.league, o.minToi, undefined, new Set([P.player_id]));
  const sp = skaterPelo(P, P.rating);
  let good = 0, bad = 0, n = 0;
  const rows: PlayerRow[] = COMPARE_KEYS.map((k) => {
    const m = metric(k)!, verdict = verdictOf(m, P);
    if (verdict !== "none") { n += 1; if (verdict === "good") good += 1; else if (verdict === "bad") bad += 1; }
    return { key: k, label: NAMES[k] ?? m.label, value: m.tooFew?.(P) ? "too few min" : formatValue(m, m.get(P)), pct: m.tooFew?.(P) ? null : pct.get(P.player_id)?.[k] ?? null, verdict };
  });
  return {
    id: P.player_id, name: P.name, first: P.name.split(" ").slice(1).length ? P.name.split(" ")[0] : "", last: P.name.split(" ").slice(1).join(" ") || P.name, team: String(P.teams), pos: P.pos,
    age: ageOn(o.info.get(P.player_id)?.birth_date, o.asOf), gp: P.gp, toiGp: mmss(P.toi / P.gp),
    pelo: sp?.pelo ?? null, peloRange: sp?.se == null ? null : z() * sp.se, peloVerdict: rows[0].verdict, rows,
    level: o.level, minToi: o.minToi, season: o.season, through: o.through, good, bad, n,
    form: o.games ? formSeries(o.games, o.formMetric ?? "share") : null,
  };
}

export function playerHeadline(d: PlayerCardData): string {
  const s = strength(d.level as 90).toLowerCase();
  if (d.n === 0) return `${d.last}: not enough minutes to rate yet.`;
  if (d.good === 0 && d.bad === 0) return `${d.last} is about average on every rating we can judge.`;
  if (d.bad === 0) return `${d.last} is ${s} above average on ${d.good} of ${d.n} ratings.`;
  if (d.good === 0) return `${d.last} is ${s} below average on ${d.bad} of ${d.n} ratings.`;
  return `${d.last} is ${s} above average on ${d.good} ratings and below on ${d.bad}.`;
}

const lc = (s: string) => (s === "pELO" || s.includes("Impact") ? s : s.toLowerCase());
const col = (v: Verdict) => (v === "good" ? C.blue : v === "bad" ? C.red : C.greyMark);
const sgn = (v: number | null) => (v == null ? "–" : `${v < 0 ? "−" : "+"}${Math.abs(Math.round(v))}`);

function formChart(f: FormSeries, x0: number, y0: number, w: number, h: number): string {
  const share = f.metric === "share", fmt = (v: number) => (share ? `${(v * 100).toFixed(0)}%` : v.toFixed(2));
  const L = x0 + 56, R = x0 + w - 70, T = y0 + 44, B = y0 + h - 26;
  const vs = f.pts.map((p) => p.v).concat(f.season ?? [], share ? [0.5] : []);
  const lo = Math.min(...vs), hi = Math.max(...vs), pd = (hi - lo) * 0.12 || 0.05, a = lo - pd, b = hi + pd;
  const X = (i: number) => L + (i / (f.pts.length - 1)) * (R - L), Y = (v: number) => T + (1 - (v - a) / (b - a)) * (B - T);
  let o = text(x0, y0 + 22, `Form · rolling ${FORM_WINDOW} games · ${share ? "on-ice 5v5 xG share" : "his xG per 60"}`, { size: 24, family: HEAD, weight: 700, fill: C.ink });
  for (const v of [a + (b - a) * 0.1, (a + b) / 2, b - (b - a) * 0.1]) {
    o += `<line x1="${L}" x2="${R}" y1="${Y(v)}" y2="${Y(v)}" stroke="${C.zone}" stroke-width="2"/>` + text(L - 10, Y(v) + 6, fmt(v), { size: 17, fill: C.grey, anchor: "end" });
  }
  if (share) o += `<line x1="${L}" x2="${R}" y1="${Y(0.5)}" y2="${Y(0.5)}" stroke="${C.greyMark}" stroke-width="2"/>` + text(R + 8, Y(0.5) + 6, "even", { size: 17, fill: C.grey });
  if (f.season != null) o += `<line x1="${L}" x2="${R}" y1="${Y(f.season)}" y2="${Y(f.season)}" stroke="${C.ink}" stroke-width="2" stroke-dasharray="6 6" opacity="0.45"/>`
    + text(R + 8, Y(f.season) + (share && Math.abs(Y(f.season) - Y(0.5)) < 22 ? 24 : 6), "season", { size: 17, fill: C.grey });
  const last = f.pts[f.pts.length - 1];
  o += `<path d="${f.pts.map((p, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(p.v).toFixed(1)}`).join("")}" fill="none" stroke="${C.ink}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>`
    + `<circle cx="${X(f.pts.length - 1)}" cy="${Y(last.v)}" r="8" fill="${C.ink}"/>`
    + text(X(f.pts.length - 1) - 14, Y(last.v) - 16, fmt(last.v), { size: 24, family: HEAD, weight: 700, fill: C.ink, anchor: "end" })
    + text(L, B + 24, day(f.pts[0].date), { size: 17, fill: C.grey }) + text(R, B + 24, day(last.date), { size: 17, fill: C.grey, anchor: "end" });
  return o;
}

export function playerCard(d: PlayerCardData): Post {
  const W = 1080, H = 1350, pad = 56, full = W - 2 * pad;
  const head = playerHeadline(d);
  const h = para(pad, 160, head, { size: 46, lh: 54, family: HEAD, weight: 700, max: full, lines: 2 });
  let body = header(W, pad, `${d.name} · ${d.season} through ${d.through}`) + band(pad, pad + 40, 200, d.team.split("/")[0]) + h.svg;

  const top = h.end + 52;
  body += (d.first ? text(pad, top + 4, d.first, { size: 32, family: HEAD, weight: 600, fill: C.grey }) : "")
    + text(pad, top + 78, d.last, { size: 84, family: HEAD, weight: 700, max: full - 330 })
    + text(pad, top + 116, `${d.team} · ${posLabel(d.pos)}${d.age != null ? ` · age ${d.age}` : ""}`, { size: 25, fill: C.grey })
    + text(pad, top + 148, `${d.gp} GP · ${d.toiGp} a game`, { size: 22, fill: C.grey });
  // hero: pELO, the one-number summary, with its range; coloured only when the range clears average
  body += text(W - pad, top + 100, sgn(d.pelo), { size: 150, family: HEAD, weight: 700, fill: col(d.peloVerdict), anchor: "end" })
    + text(W - pad, top + 138, d.peloRange == null ? "pELO" : `pELO · ±${d.peloRange.toFixed(0)} ELO per game`, { size: 22, fill: C.grey, anchor: "end" });

  // ratings as percentile bars: longer = better rank; the tick marks the 50th percentile
  let y = top + 200;
  const chartH = d.form ? 300 : 0, rowH = Math.min(112, Math.floor((H - pad - 70 - chartH - y) / d.rows.length)), labelW = 250, valW = 190, bx = pad + labelW, bw = full - labelW - valW;
  for (const r of d.rows) {
    const mid = y + rowH / 2;
    body += text(pad, mid + 8, r.label, { size: 28, family: HEAD, weight: 600, fill: C.ink, max: labelW - 14 })
      + `<rect x="${bx}" y="${mid - 13}" width="${bw}" height="26" rx="6" fill="${C.zone}" opacity="0.6"/>`;
    if (r.pct != null) body += `<rect x="${bx}" y="${mid - 13}" width="${Math.max(8, (r.pct / 100) * bw)}" height="26" rx="6" fill="${col(r.verdict)}"/>`;
    body += `<rect x="${bx + bw / 2 - 1.5}" y="${mid - 20}" width="3" height="40" fill="${C.ink}" opacity="0.55"/>`
      + text(W - pad, mid + 2, r.value, { size: r.value === "too few min" ? 20 : 32, family: HEAD, weight: 700, fill: r.pct == null ? C.grey : col(r.verdict), anchor: "end" })
      + (r.pct != null ? text(W - pad, mid + 28, `${ordinal(r.pct)} percentile`, { size: 16, fill: C.grey, anchor: "end" }) : "");
    y += rowH;
  }
  if (d.form) body += formChart(d.form, pad, y + 14, full, chartH - 30);
  const group = posGroup(d.pos) === "D" ? "defencemen" : "forwards";
  body += footer(W, H, pad, d.form
    ? `Bars = rank among ${group} with ${d.minToi}+ min, tick = 50th percentile; blue / red = clearly above / below average at ${d.level}%. Form: previous ${FORM_WINDOW} games, dashed = season.`
    : `Bar length = rank among ${group} with ${d.minToi}+ minutes; the tick is the 50th percentile. Blue / red = clearly above / below average at ${d.level}%, grey = can't tell.`);

  const strong = d.rows.filter((r) => r.verdict === "good").slice(0, 3).map((r) => `Clearly above average on ${lc(r.label)} (${r.value}).`);
  const weak = d.rows.filter((r) => r.verdict === "bad").slice(0, 2).map((r) => `Below average on ${lc(r.label)} (${r.value}).`);
  const parts: CaptionParts = {
    lines: [head, `pELO ${d.rows[0].value}${d.peloRange == null ? "" : ` (±${d.peloRange.toFixed(0)})`}, ${d.gp} GP.`, ...strong, ...weak, `${d.n - d.good - d.bad} of ${d.n} ratings are too close to call.`],
    must: 2, link: `${SITE}/player/${d.id}`, team: d.team.split("/").pop(),
  };
  const alt = `${head} Percentile bars for ${d.rows.map((r) => lc(r.label)).join(", ")}, coloured where the rating clearly differs from average.`;
  return { kind: `player-${d.id}`, title: d.name, due: false, why: "On demand", svg: svgOf(W, H, body), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}
