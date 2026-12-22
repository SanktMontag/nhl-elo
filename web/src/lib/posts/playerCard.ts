// "Player card" post: one skater's season in one picture. pELO as the hero number, one takeaway (how many ratings are
// clearly above or below average), each rating as the site's player bar (grey band = too close to average to call),
// then every game against his usual range that night (or, if asked, the rolling 10-game form chart).
// Same metrics, verdict rules and wording as the Player page (lib/skaters.ts), so the card never disagrees with the site.

import { posLabel } from "../position.ts";
import type { GameRow, PlayerInfo } from "../../data.ts";
import { callVerb, z } from "../confidence.ts";
import { skaterPelo } from "../pelo.ts";
import { avgOf, formatValue, metric, ordinal, percentiles, settledRank, posGroup, verdictOf, type Skater, type Verdict } from "../skaters.ts";
import { fullCaption, type Post } from "./cards.ts";
import { COMPARE_KEYS } from "./compare.ts";
import type { CaptionParts } from "./platforms.ts";
import { SKATER_EXT, SKATER_MAX, usualRange } from "./breakdown.ts";
import { signed as signed2, type Deployment } from "../context.ts";
import { band, chipWidth, coded, C, day, footer, HEAD, header, signed, svg as svgOf, text, bandKey } from "./svg.ts";

const SITE = "greyareahockey.com";
const NAMES: Record<string, string> = { pelo: "pELO", ev_net: "5v5 Impact", ev_off: "Offence Impact", ev_def: "Defence Impact", pp: "Power-play Impact", pk: "Penalty-kill Impact", fin: "Finishing" };

export interface PlayerRow {
  key: string; label: string; value: string; pct: number | null; pctLo?: number | null; pctHi?: number | null; verdict: Verdict;
  /** Distance from average in margins (1 = the edge of the "can't tell" band); null when there is no margin. */
  units: number | null; tooFew: boolean;
}
/** One game: 5v5 on-ice xG for − against, with his usual range at that night's minutes (as on the game page). */
export interface GameLine { id: number; date: string; opp: string; team: string; net: number; lo: number | null; hi: number | null; call: "above" | "below" | "usual" | "few games" }
export type FormMetric = "share" | "ixg";
export const FORM_WINDOW = 10;
export interface FormSeries { metric: FormMetric; pts: { date: string; v: number }[]; season: number | null; games: number }
export interface PlayerCardData {
  form: FormSeries | null; log: GameLine[];
  /** Set when the card shows the Player page's deployment breakdown in place of the games. */
  deployment: Deployment | null;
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

/** Every game with a shift chart, each judged against his other games for the same team. */
export function gameLines(games: GameRow[], z: number): GameLine[] {
  const g = games.filter((x) => x.has_shifts && (x.toi_5v5 ?? 0) > 0).sort((a, b) => a.date.localeCompare(b.date) || a.game_id - b.game_id);
  return g.map((x) => {
    const net = num(x.oi_xgf_5v5) - num(x.oi_xga_5v5);
    const u = usualRange(x.toi_5v5 ?? 0, net, g.filter((o) => o.team === x.team && o.game_id !== x.game_id), z);
    return { id: x.game_id, date: x.date, opp: x.opp, team: x.team, net, lo: u.lo, hi: u.hi, call: u.call };
  });
}

const mmss = (min: number) => `${Math.floor(min)}:${String(Math.round((min % 1) * 60)).padStart(2, "0")}`;
export const ageOn = (birth: string | null | undefined, on: string) => {
  if (!birth) return null;
  const b = new Date(birth), d = new Date(on);
  let a = d.getFullYear() - b.getFullYear();
  if (d < new Date(d.getFullYear(), b.getMonth(), b.getDate())) a -= 1;
  return a;
};

export function playerCardData(o: { league: Skater[]; id: number; minToi: number; info: Map<number, PlayerInfo>; asOf: string; season: string; through: string; level: number; games?: GameRow[]; withForm?: boolean; formMetric?: FormMetric; deployment?: Deployment | null }): PlayerCardData | null {
  const P = o.league.find((r) => r.player_id === o.id);
  if (!P) return null;
  const pct = percentiles(o.league, o.minToi, undefined, new Set([P.player_id]));
  const sp = skaterPelo(P, P.rating);
  let good = 0, bad = 0, n = 0;
  const rows: PlayerRow[] = COMPARE_KEYS.map((k) => {
    const m = metric(k)!, verdict = verdictOf(m, P);
    if (verdict !== "none") { n += 1; if (verdict === "good") good += 1; else if (verdict === "bad") bad += 1; }
    const few = !!m.tooFew?.(P), v = m.get(P), margin = m.margin?.(P), avg = avgOf(m, P);
    const units = few || v == null || margin == null || !Number.isFinite(margin) || !margin || avg == null ? null : (v - avg) / margin;
    return { key: k, label: NAMES[k] ?? m.label, value: few ? "–" : formatValue(m, v), pct: few ? null : pct.get(P.player_id)?.[k] ?? null,
      pctLo: few ? null : pct.get(P.player_id)?.[`${k}_lo`] ?? null, pctHi: few ? null : pct.get(P.player_id)?.[`${k}_hi`] ?? null, verdict, units, tooFew: few };
  });
  return {
    id: P.player_id, name: P.name, first: P.name.split(" ").slice(1).length ? P.name.split(" ")[0] : "", last: P.name.split(" ").slice(1).join(" ") || P.name, team: String(P.teams), pos: P.pos,
    age: ageOn(o.info.get(P.player_id)?.birth_date, o.asOf), gp: P.gp, toiGp: mmss(P.toi / P.gp),
    pelo: sp?.pelo ?? null, peloRange: sp?.se == null ? null : z() * sp.se, peloVerdict: rows[0].verdict, rows,
    level: o.level, minToi: o.minToi, season: o.season, through: o.through, good, bad, n,
    form: o.games && o.withForm ? formSeries(o.games, o.formMetric ?? "share") : null,
    log: o.games ? gameLines(o.games, z()) : [],
    deployment: o.deployment ?? null,
  };
}

export function playerHeadline(d: PlayerCardData): string {
  const s = callVerb(d.level as 90);
  if (d.n === 0) return `${d.last}: not enough minutes to rate yet.`;
  if (d.good === 0 && d.bad === 0) return `${d.last} is about average on every rating we can judge.`;
  if (d.bad === 0) return `${d.last} ${s} above average on ${d.good} of ${d.n} ratings.`;
  if (d.good === 0) return `${d.last} ${s} below average on ${d.bad} of ${d.n} ratings.`;
  return `${d.last} ${s} above average on ${d.good} ratings and below on ${d.bad}.`;
}

const lc = (s: string) => (s === "pELO" ? s : s === "Finishing" ? "finishing" : s.replace(/^(Offence|Defence|Power|Penalty)/, (w) => w.toLowerCase()));
export const col = (v: Verdict) => (v === "good" ? C.blue : v === "bad" ? C.red : C.greyMark);
export const sgn = (v: number | null) => (v == null ? "–" : Math.round(v) === 0 ? "0" : `${v < 0 ? "−" : "+"}${Math.abs(Math.round(v))}`);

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

export const rect = (x: number, y: number, w: number, h: number, fill: string, rx = 0, extra = "") =>
  `<rect x="${x}" y="${y}" width="${Math.max(0, w)}" height="${h}" rx="${rx}" fill="${fill}" ${extra}/>`;

/**
 * One rating as the site's player bar. Every row is scaled by its own margin, so the grey "can't tell" band is the
 * same width on each and a bar reaching past it is blue or red.
 */
function ratingRow(r: PlayerRow, x: number, y: number, w: number, h: number) {
  const cy = y + h / 2, out = r.verdict === "good" || r.verdict === "bad";
  const bx = x + 320, bw = w - 320 - 130, mid = bx + bw / 2, X = (u: number) => mid + Math.max(-1, Math.min(1, u / 3)) * (bw / 2);
  const note = r.tooFew ? "too few minutes to rate" : [r.pct == null ? "" : `${ordinal(r.pct)} percentile${r.pctLo == null || r.pctHi == null ? "" : settledRank(r.pctLo, r.pctHi) ? ` (range ${ordinal(r.pctLo)}–${ordinal(r.pctHi)})` : " · rank not settled"}`, r.units == null ? "no margin yet" : ""].filter(Boolean).join(" · ");
  return text(x, cy - 1, r.label, { size: 26, family: HEAD, weight: out ? 700 : 600, max: 300 })
    + text(x, cy + 20, note, { size: 16, fill: C.grey })
    + rect(mid - 0.5, cy - 20, 1, 40, C.zone)
    + (r.units == null ? "" : rect(X(-1), cy - 14, X(1) - X(-1), 28, C.zone, 4, `opacity="0.6"`)
      + rect(Math.min(mid, X(r.units)), cy - 5, Math.max(2, Math.abs(X(r.units) - mid)), 10, col(r.verdict), 3))
    + text(x + w, cy + 10, r.value, { size: 30, family: HEAD, weight: 700, anchor: "end", fill: out ? col(r.verdict) : C.ink });
}

/** "29 games: 2 above his usual, 2 below. Chance alone would put about 3 outside." */
export function logSummary(log: GameLine[], level: number): string {
  const rated = log.filter((l) => l.call !== "few games");
  if (!rated.length) return `${log.length} game${log.length === 1 ? "" : "s"}: too few yet to know his usual range.`;
  const above = rated.filter((l) => l.call === "above").length, below = rated.filter((l) => l.call === "below").length;
  const chance = Math.round(rated.length * (1 - level / 100));
  return `${rated.length} games: ${above} above his usual, ${below} below. Chance alone would put about ${chance} outside.`;
}

/** A picture key: his usual range with a bar inside it, one reaching above it and one below. */
export function key(x: number, y: number, words = ["a usual night for him", "unusually good", "unusually bad"]) {
  const item = (ix: number, len: number, colour: string, label: string) => rect(ix, y - 11, 40, 22, C.zone, 3, `opacity="0.75"`)
    + `<line x1="${ix}" x2="${ix + 40}" y1="${y}" y2="${y}" stroke="${C.mid}"/>`
    + rect(ix + 15, Math.min(y, y - len), 10, Math.abs(len), colour, 2)
    + text(ix + 52, y + 7, label, { size: 21, fill: C.ink });
  return item(x, 7, C.greyMark, words[0]) + item(x + 340, 18, C.blue, words[1]) + item(x + 640, -18, C.red, words[2]);
}

/** Every game as an upright version of the same bar: grey = usual range that night, bar = what happened. */
export function gameStrip(log: GameLine[], x: number, y: number, w: number, h: number, ext = SKATER_EXT, max = SKATER_MAX): string {
  // the same scale for every player (as on the game page and the other cards); bars stop at ±max and end in an arrow past it
  const clipV = (v: number) => Math.max(-max, Math.min(max, v));
  const x0 = x + 40, step = Math.min(48, (w - 40) / log.length), mid = y + h / 2, Y = (v: number) => mid - (clipV(v) / ext) * (h / 2);
  let out = "";
  for (let v = -Math.floor(ext); v <= Math.floor(ext); v += 1) {
    out += `<line x1="${x0}" x2="${x + w}" y1="${Y(v)}" y2="${Y(v)}" stroke="${v ? C.line : C.mid}"/>` + text(x0 - 8, Y(v) + 6, signed(v, 0), { size: 16, fill: C.grey, anchor: "end" });
  }
  log.forEach((l, i) => {
    const bx = x0 + i * step + step * 0.12, bw = step * 0.76;
    if (l.lo != null && l.hi != null) out += rect(bx, Y(l.hi), bw, Y(l.lo) - Y(l.hi), C.zone, Math.min(3, bw / 3), `opacity="0.55"`);
    const col = l.call === "above" ? C.blue : l.call === "below" ? C.red : C.greyMark;
    out += rect(bx + bw * 0.25, Math.min(Y(0), Y(l.net)), bw * 0.5, Math.max(2, Math.abs(Y(l.net) - Y(0))), col, Math.min(2, bw / 5));
    if (Math.abs(l.net) > max) out += `<path d="M${bx + bw * 0.15} ${Y(l.net)} l${bw * 0.35} ${l.net > 0 ? -9 : 9} l${bw * 0.35} ${l.net > 0 ? 9 : -9} z" fill="${col}"/>`;
  });
  // a traded player's usual range is per team, so mark where the team changes
  log.forEach((l, i) => {
    if (!i || l.team === log[i - 1].team) return;
    const cx = x0 + i * step;
    out += `<line x1="${cx}" x2="${cx}" y1="${y - 4}" y2="${y + h}" stroke="${C.ink}" stroke-width="1.5" stroke-dasharray="4 5"/>`
      + text(cx - 8, y + h + 4, log[i - 1].team, { size: 16, weight: 600, fill: C.grey, anchor: "end" })
      + text(cx + 8, y + h + 4, l.team, { size: 16, weight: 600, fill: C.grey });
  });
  const end = x0 + log.length * step;
  out += text(x0, y + h + 24, day(log[0].date), { size: 16, fill: C.grey });
  if (end - x0 > 220) out += text(end, y + h + 24, day(log[log.length - 1].date), { size: 16, fill: C.grey, anchor: "end" });
  return out;
}

/** The Player page's deployment bars: grey from a centre line (no verdict colour), tick = typical for his position. */
function deploymentChart(dp: Deployment, x: number, y: number, w: number): string {
  const bx = x + 250, bw = w - 250 - 100, mid = bx + bw / 2, X = (v: number) => mid + Math.max(-1, Math.min(1, v / dp.scale)) * (bw / 2);
  const row = (label: string, v: number, typ: number | null, cy: number, bold = false) =>
    text(x, cy + 7, label, { size: 22, weight: bold ? 700 : 500, max: 235 })
    + rect(mid - 0.5, cy - 14, 1, 28, C.mid)
    + rect(Math.min(mid, X(v)), cy - 8, Math.max(2, Math.abs(X(v) - mid)), 16, C.greyMark, 4)
    + (typ == null ? "" : rect(X(typ) - 1.5, cy - 14, 3, 28, C.ink, 1))
    + text(x + w, cy + 8, signed2(v), { size: 24, family: HEAD, weight: 700, anchor: "end", fill: C.ink });
  let out = "", cy = y;
  for (const p of dp.parts) { out += row(p.label, p.v, p.typ, cy); cy += 38; }
  return out + `<line x1="${x}" x2="${x + w}" y1="${cy - 16}" y2="${cy - 16}" stroke="${C.line}"/>` + row("Raw on-ice net", dp.raw, dp.rawTyp, cy + 6, true);
}

/** The top of a player card, skater or goalie: name, team line and the pELO hero with its range. */
export function playerTop(d: Pick<PlayerCardData, "name" | "first" | "last" | "team" | "age" | "gp" | "pelo" | "peloRange" | "peloVerdict" | "level" | "season" | "through">, pos: string, use: string): string {
  const W = 1080, pad = 56, full = W - 2 * pad, code = d.team.split("/").pop() ?? d.team;
  return header(W, pad, `${d.name} · ${d.season} through ${d.through}`) + band(pad, pad + 40, full, code)
    + (d.first ? text(pad, 148, d.first, { size: 34, family: HEAD, weight: 600, fill: C.grey }) : "")
    + text(pad, 222, d.last, { size: 84, family: HEAD, weight: 700, max: full - 330 })
    + coded(pad, 272, code, { size: 34, home: true })
    + text(pad + chipWidth(34) + 16, 270, `${d.team.includes("/") ? `${d.team} · ` : ""}${pos}${d.age != null ? ` · age ${d.age}` : ""} · ${d.gp} GP · ${use}`, { size: 24, fill: C.text2, max: 560 })
    // hero: pELO, the one-number summary, with its range; coloured only when the range clears average
    // the range gets real weight next to the number, so the estimate doesn't read as more exact than it is
    + text(W - pad, d.peloRange == null ? 226 : 196, sgn(d.pelo), { size: d.peloRange == null ? 136 : 104, family: HEAD, weight: 700, fill: col(d.peloVerdict), anchor: "end" })
    + (d.peloRange == null || d.pelo == null ? text(W - pad, 270, "pELO", { size: 24, fill: C.grey, anchor: "end" })
      : text(W - pad, 240, `${sgn(d.pelo - d.peloRange)} to ${sgn(d.pelo + d.peloRange)}`, { size: 36, family: HEAD, weight: 700, fill: C.ink, anchor: "end" })
        + text(W - pad, 270, `pELO · ${d.level}% range`, { size: 22, fill: C.grey, anchor: "end" }));
}

export function playerCard(d: PlayerCardData): Post {
  const W = 1080, H = 1350, pad = 56, full = W - 2 * pad;
  const head = playerHeadline(d);
  let body = playerTop(d, posLabel(d.pos), `${d.toiGp} a game`)
    + text(pad, 330, head, { size: 34, family: HEAD, weight: 700, max: full })
    + text(pad, 386, "Ratings", { size: 28, family: HEAD, weight: 600 })
    + text(W - pad, 358, "Impact is adjusted for linemates and opponents · right is better", { size: 18, fill: C.grey, anchor: "end" })
    + bandKey(W - pad, 392, 17, "too close to average to call", { anchor: "end" });
  let y = 398;
  for (const r of d.rows) { body += ratingRow(r, pad, y, full, 62); y += 62; }

  if (d.deployment) {
    body += text(pad, y + 48, "Deployment", { size: 28, family: HEAD, weight: 600 })
      + text(W - pad, y + 36, `what made up his raw 5v5 xG ± per 60 · ${Math.round(d.deployment.minutes)} min`, { size: 18, fill: C.grey, anchor: "end" })
      + text(W - pad, y + 60, "right added to it · tick = typical for his position", { size: 18, fill: C.grey, anchor: "end" })
      + deploymentChart(d.deployment, pad, y + 100, full);
  } else if (d.form) body += formChart(d.form, pad, y + 24, full, 340);
  else if (d.log.length) {
    body += text(pad, y + 48, "Game by game", { size: 28, family: HEAD, weight: 600 })
      + text(W - pad, y + 48, "raw 5v5 on-ice xG ± · each bar is one game", { size: 18, fill: C.grey, anchor: "end" })
      + key(pad, y + 82)
      + gameStrip(d.log, pad, y + 112, full, 230)
      + text(pad, y + 398, logSummary(d.log, d.level), { size: 21, fill: C.text2, max: full });
  }
  const group = posGroup(d.pos) === "D" ? "defencemen" : "forwards";
  body += footer(W, H, pad, `Ratings: a bar past the grey band is clearly above / below average (${d.level}%); percentiles among ${group} with ${d.minToi}+ min. ${d.deployment
    ? `Deployment ticks: ${group} with 100+ 5v5 min.` : d.form
    ? `Form: previous ${FORM_WINDOW} games, dashed = season.` : "Game by game compares him with himself, not the league."}`, true);

  const strong = d.rows.filter((r) => r.verdict === "good").slice(0, 3).map((r) => `Clearly above average on ${lc(r.label)} (${r.value}).`);
  const weak = d.rows.filter((r) => r.verdict === "bad").slice(0, 2).map((r) => `Below average on ${lc(r.label)} (${r.value}).`);
  const parts: CaptionParts = {
    lines: [head, `pELO ${d.rows[0].value}${d.peloRange == null || d.pelo == null ? "" : ` (${d.level}% range ${sgn(d.pelo - d.peloRange)} to ${sgn(d.pelo + d.peloRange)})`}, ${d.gp} GP.`, ...strong, ...weak, `${d.n - d.good - d.bad} of ${d.n} ratings are too close to call.`],
    must: 2, link: `${SITE}/player/${d.id}`, team: d.team.split("/").pop(),
  };
  const pe = d.pelo == null ? "" : d.peloRange == null ? `pELO ${sgn(d.pelo)}. `
    : `pELO ${sgn(d.pelo)}, ${d.level}% range ${sgn(d.pelo - d.peloRange)} to ${sgn(d.pelo + d.peloRange)}. `;
  const alt = `${head} ${pe}Bars for ${d.rows.map((r) => lc(r.label)).join(", ")} against average, coloured where the rating clearly differs. Impact is adjusted for linemates and opponents.`
    + (d.deployment ? ` A deployment breakdown of his raw 5v5 number: ${d.deployment.parts.map((p) => `${p.label.toLowerCase()} ${signed2(p.v)}`).join(", ")}; net ${signed2(d.deployment.raw)} per 60.` : d.form ? ` A rolling ${FORM_WINDOW}-game form chart.` : d.log.length ? ` A bar for each game against his usual range. ${logSummary(d.log, d.level)}` : "");
  return { kind: `player-${d.id}`, title: d.name, due: false, why: "On demand", svg: svgOf(W, H, body), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}
