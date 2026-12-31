// Skater leaderboard logic: metric definitions, filters, percentiles, leaders and CSV.
//
// Plain TypeScript with no React or browser imports, so the same definitions, uncertainty rules and wording can be
// reused outside the site (e.g. a script that writes nightly "top performers" posts). Keep it that way: anything that
// renders goes in the page, anything that decides what a number is, means, or whether it's clear of average goes here.

import { posLabel } from "./position.ts";
import type { Num, RatingRow, SkaterRow } from "../data";

import { getLevel, strength, z } from "./confidence.ts";   // .ts extension so Node can run this module directly
import { PELO_HELP, skaterPelo } from "./pelo.ts";
/** Power-play / penalty-kill ratings with fewer minutes than this this season aren't rated. */
export const MIN_SPECIAL_TEAMS_MIN = 10;

// "F": a PWHL forward whose exact position the feed leaves out
export const FORWARDS = new Set(["C", "L", "R", "F"]);
export type PosGroup = "F" | "D";
export const posGroup = (pos: string): PosGroup => (FORWARDS.has(pos) ? "F" : "D");

/**
 * A skater's season line plus his current ratings (ratings only for the current season) and the league's 5v5 xG
 * per 60 that season (the average his on-ice rates are compared with).
 */
export type Skater = SkaterRow & { rating: RatingRow | null; lg_xg60?: number | null };

export function mergeRatings(skaters: SkaterRow[], ratings: RatingRow[], leagueXg60?: number | null): Skater[] {
  const byId = new Map(ratings.map((r) => [r.player_id, r]));
  return skaters.map((s) => ({ ...s, rating: byId.get(s.player_id) ?? null, lg_xg60: leagueXg60 ?? null }));
}

/** Teams he played for this season ("SEA/NSH" → ["SEA", "NSH"]). */
export const teamsOf = (r: SkaterRow): string[] => String(r.teams ?? r.team ?? "").split("/").filter(Boolean);

// ---------------------------------------------------------------------------------------------------------------
// Metrics

export type View = "overview" | "shooting" | "onice" | "impact";
export const VIEWS: { value: View; label: string; blurb: string }[] = [
  { value: "overview", label: "Overview", blurb: "The basics: scoring, ice time and pELO, plus his raw and adjusted 5v5 numbers." },
  { value: "shooting", label: "Shooting", blurb: "His own shots and goals, all situations." },
  { value: "onice", label: "On-ice 5v5", blurb: "What happened with him on the ice at 5-on-5. Raw: not adjusted for linemates or opponents." },
  { value: "impact", label: "Impact", blurb: "Adjusted: his own effect after accounting for teammates, opponents, home ice, score and zone starts." },
];
/** Each view's columns (metric keys), after player, age, team, position and GP. */
export const VIEW_KEYS: Record<View, string[]> = {
  overview: ["g", "a", "pts", "toi_gp", "pelo", "xgf_pct", "ev_net"],
  shooting: ["g", "ixg", "g_minus_ixg", "ixg_per60", "iff", "isog"],
  onice: ["toi_5v5", "xgf60", "xga60", "xgf_pct", "rel_xgf", "gf_ga"],
  impact: ["ev_net", "ev_off", "ev_def", "pp", "pk", "fin"],
};
/** The view a URL asks for; links saved under the old tab names still work. */
export function viewFrom(param: string | null): View {
  const v = param === "individual" ? "shooting" : param === "ratings" ? "impact" : param;
  return VIEWS.find((x) => x.value === v)?.value ?? "overview";
}

export type Format = "int" | "dec1" | "dec2" | "pct" | "pts" | "mmss" | "mult";

export interface Metric {
  key: string;
  label: string;            // column header
  name: string;             // in a sentence: "5v5 rating", "goals above expected"
  def: string;              // plain definition, shown on screen
  get: (r: Skater) => Num;
  format: Format;
  signed?: boolean;         // always show + / −
  /** Which direction is better; null = neither (ice time). Metrics with a direction get percentiles. */
  better: "higher" | "lower" | null;
  /** Average to compare with (0 for ratings and differences, 1 for multipliers, the league rate for on-ice rates). */
  avg?: number | ((r: Skater) => number | null | undefined);
  /**
   * Half-width of the range at the chosen confidence level (90% by default). Coloured only when |value − avg| > margin. Infinity = no estimate of the
   * uncertainty (grey). Undefined = never coloured (raw rates with no adjustment).
   */
  margin?: (r: Skater) => number;
  /** Not enough of a sample to report at all (shown as "too few minutes", left out of percentiles). */
  tooFew?: (r: Skater) => boolean;
  currentOnly?: boolean;    // ratings exist only for the current season
}

/** Margin from a game-to-game standard error on the season line; none (blank) = too few games = grey. */
const gameMargin = (se: (r: Skater) => Num | undefined) => (r: Skater) => {
  const s = se(r);
  return s == null || Number.isNaN(s) ? Infinity : z() * s;
};
const ONICE_NOTE = "These are on-ice results, not his own talent: linemates, usage and opponents are baked in. Blue or red only when the gap from average is bigger than his game-to-game swings usually produce (at the chosen confidence level); grey under 10 games with a shift chart.";

const ratingMargin = (se: (r: RatingRow) => Num) => (r: Skater) => {
  const s = r.rating ? se(r.rating) : null;
  return s == null ? Infinity : z() * s;   // no SE = last season's estimate carried over
};

/** "12 goals on 10.2 expected": only goals on shots with an ixG, so it matches G − ixG; penalty-shot goals are named apart. */
export function goalsOnExpected(r: SkaterRow): string {
  const ps = r.g_no_xg ?? 0, g = r.g - ps;
  return `${g} ${g === 1 ? "goal" : "goals"} on ${r.ixg.toFixed(1)} expected${ps ? ` (plus ${ps} on ${ps === 1 ? "a penalty shot" : "penalty shots"})` : ""}`;
}

export const METRICS: Metric[] = [
  // --- Scoring and shooting
  { key: "toi_gp", label: "TOI/GP", name: "ice time per game", format: "mmss", better: null,
    get: (r) => (r.gp ? r.toi / r.gp : null),
    def: "Average ice time per game, all situations." },
  { key: "g", label: "G", name: "goals", format: "int", better: "higher",
    get: (r) => r.g, def: "Goals, all situations, penalty shots included (shootout not)." },
  { key: "a", label: "A", name: "assists", format: "int", better: "higher",
    get: (r) => r.a ?? null, def: "Assists, all situations (primary and secondary)." },
  { key: "pts", label: "PTS", name: "points", format: "int", better: "higher",
    get: (r) => (r.a == null ? null : r.g + r.a), def: "Points: goals plus assists." },
  { key: "ixg", label: "ixG", name: "individual expected goals", format: "dec1", better: "higher",
    get: (r) => r.ixg,
    def: "Individual expected goals: how many goals an average shooter would score from this player's own unblocked shots, given where and how each was taken." },
  { key: "g_minus_ixg", label: "G − ixG", name: "goals above expected", format: "dec1", signed: true,
    better: "higher", avg: 0, get: (r) => r.g_minus_ixg, margin: (r) => z() * Math.sqrt(Math.max(r.ixg, 0)),
    def: "Goals minus ixG, leaving out penalty-shot goals, which have no ixG: positive means he scored more than his chances suggest. Blue or red only when the gap is bigger than luck alone usually produces (at 90% confidence: ±1.645 × √ixG); grey otherwise. Most players are grey — a season of shots is a small sample." },
  { key: "ixg_per60", label: "ixG/60", name: "ixG per 60", format: "dec2", better: "higher",
    get: (r) => r.ixg_per60,
    def: "ixG per 60 minutes on ice, all situations: how many scoring chances he generates for himself." },
  { key: "iff", label: "Unblocked att.", name: "unblocked shot attempts", format: "int", better: "higher",
    get: (r) => r.iff, def: "His unblocked shot attempts (shots on goal plus misses), all situations. Also called individual Fenwick." },
  { key: "isog", label: "Shots", name: "shots on goal", format: "int", better: "higher",
    get: (r) => r.isog, def: "His shots on goal, all situations." },

  // --- On-ice 5v5 (only games with an NHL shift chart)
  { key: "toi_5v5", label: "5v5 TOI", name: "5v5 minutes", format: "int", better: null,
    get: (r) => r.toi_5v5, def: "Total 5-on-5 minutes in games with an NHL shift chart." },
  { key: "xgf60", label: "xGF/60", name: "5v5 xGF per 60", format: "dec2", better: "higher",
    get: (r) => r.oi_xgf_per60_5v5, avg: (r) => r.lg_xg60, margin: gameMargin((r) => r.oi_xgf_per60_5v5_se),
    def: `Expected goals for his team per 60 minutes of 5v5 with him on the ice, compared with the league average. ${ONICE_NOTE}` },
  { key: "xga60", label: "xGA/60", name: "5v5 xGA per 60", format: "dec2", better: "lower",
    get: (r) => r.oi_xga_per60_5v5, avg: (r) => r.lg_xg60, margin: gameMargin((r) => r.oi_xga_per60_5v5_se),
    def: `Expected goals against his team per 60 minutes of 5v5 with him on the ice. Lower is better (blue = fewer than the league average); its percentile counts lower as better. ${ONICE_NOTE}` },
  { key: "xgf_pct", label: "5v5 xGF%", name: "5v5 xGF%", format: "pct", better: "higher",
    get: (r) => r.oi_xgf_pct_5v5, avg: 0.5, margin: gameMargin((r) => r.oi_xgf_pct_5v5_se),
    def: `With him on the ice at 5v5, his team's share of the expected goals (for ÷ (for + against)). 50% is an equal split. ${ONICE_NOTE}` },
  { key: "rel_xgf", label: "Rel xGF%", name: "5v5 relative xGF%", format: "pts", signed: true, better: "higher",
    get: (r) => r.rel_xgf_pct_5v5, avg: 0, margin: gameMargin((r) => r.rel_xgf_pct_5v5_se),
    def: `His 5v5 xGF% minus his team's 5v5 xGF% with him on the bench, in percentage points. ${ONICE_NOTE}` },
  { key: "gf_ga", label: "GF − GA", name: "5v5 goal difference", format: "int", signed: true, better: "higher", avg: 0,
    get: (r) => (r.oi_gf_5v5 == null || r.oi_ga_5v5 == null ? null : r.oi_gf_5v5 - r.oi_ga_5v5),
    margin: (r) => z() * Math.sqrt((r.oi_gf_5v5 ?? 0) + (r.oi_ga_5v5 ?? 0)),
    def: "Goals for minus goals against with him on the ice at 5v5. Blue or red only when the difference is bigger than two equal sides usually produce by luck (at 90% confidence: ±1.645 × √(GF + GA)); grey otherwise." },

  // --- pELO and Impact (current season)
  { key: "pelo", label: "pELO", name: "pELO", format: "int", signed: true, better: "higher", avg: 0,
    currentOnly: true, get: (r) => skaterPelo(r, r.rating)?.pelo ?? null,
    margin: (r) => { const p = skaterPelo(r, r.rating); return p?.se == null ? Infinity : z() * p.se; },
    def: PELO_HELP },
  { key: "ev_net", label: "5v5 Impact", name: "5v5 Impact", format: "dec2", signed: true, better: "higher", avg: 0,
    currentOnly: true, get: (r) => r.rating?.ev_net ?? null, margin: ratingMargin((x) => x.ev_net_se),
    def: "Adjusted net expected goals per 60 minutes of 5v5 versus an average skater: offence plus defence (RAPM). +0.30 ≈ his team gains 0.3 expected goals per hour of 5v5 with him instead of an average player." },
  { key: "ev_off", label: "Off Impact", name: "5v5 offensive Impact", format: "dec2", signed: true, better: "higher", avg: 0,
    currentOnly: true, get: (r) => r.rating?.ev_off ?? null, margin: ratingMargin((x) => x.ev_off_se),
    def: "Expected goals his team creates per 60 minutes of 5v5 with him on the ice, above an average skater, after the same adjustments." },
  { key: "ev_def", label: "Def Impact", name: "5v5 defensive Impact", format: "dec2", signed: true, better: "higher", avg: 0,
    currentOnly: true, get: (r) => r.rating?.ev_def ?? null, margin: ratingMargin((x) => x.ev_def_se),
    def: "Expected goals his team prevents per 60 minutes of 5v5 with him on the ice, compared with an average skater. Positive = fewer chances against." },
  { key: "pp", label: "PP Impact", name: "power-play Impact", format: "dec2", signed: true, better: "higher", avg: 0,
    currentOnly: true, get: (r) => r.rating?.pp ?? null, margin: ratingMargin((x) => x.pp_se),
    tooFew: (r) => (r.rating?.pp_toi ?? 0) < MIN_SPECIAL_TEAMS_MIN,
    def: `Expected goals his team creates per 60 minutes of 5-on-4 power play with him on the ice, above an average power-play skater. Under ${MIN_SPECIAL_TEAMS_MIN} PP minutes this season: too few minutes to rate.` },
  { key: "pk", label: "PK Impact", name: "penalty-kill Impact", format: "dec2", signed: true, better: "higher", avg: 0,
    currentOnly: true, get: (r) => r.rating?.pk ?? null, margin: ratingMargin((x) => x.pk_se),
    tooFew: (r) => (r.rating?.pk_toi ?? 0) < MIN_SPECIAL_TEAMS_MIN,
    def: `Expected goals his team prevents per 60 minutes of 4-on-5 penalty kill with him on the ice, compared with an average penalty killer. Positive = fewer chances against. Under ${MIN_SPECIAL_TEAMS_MIN} PK minutes this season: too few minutes to rate.` },
  { key: "fin", label: "Finishing", name: "finishing", format: "mult", better: "higher", avg: 1,
    currentOnly: true, get: (r) => r.rating?.fin ?? null, margin: ratingMargin((x) => x.fin_sd),
    def: "Goals per expected goal on his own shots since 2021-22, pulled toward average (1.00×) until he has taken enough shots for his record to count. 1.20× = 20% more goals than an average shooter from the same chances." },
];

export const metric = (key: string): Metric | undefined => METRICS.find((m) => m.key === key);
export const DEFAULT_SORT: Record<View, string> = { overview: "pts", shooting: "ixg", onice: "xgf_pct", impact: "ev_net" };

// ---------------------------------------------------------------------------------------------------------------
// Formatting and verdicts (plain strings, usable anywhere)

const MINUS = "−";
function signedText(x: number, digits: number, suffix = ""): string {
  const s = Math.abs(x).toFixed(digits);
  if (Number(s) === 0) return s + suffix;
  return (x > 0 ? "+" : MINUS) + s + suffix;
}

export function formatValue(m: Metric, v: Num): string {
  if (v == null || Number.isNaN(v)) return "–";
  switch (m.format) {
    case "int": return m.signed ? signedText(v, 0) : v.toFixed(0);
    case "dec1": return m.signed ? signedText(v, 1) : v.toFixed(1);
    case "dec2": return m.signed ? signedText(v, 2) : v.toFixed(2);
    case "pct": return `${(v * 100).toFixed(1)}%`;
    case "pts": return signedText(v * 100, 1);
    case "mult": return `${v.toFixed(2)}×`;
    case "mmss": {
      const s = Math.round(v * 60);
      return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    }
  }
}

/** The average a metric is compared with for this player (null = unknown, e.g. an older file without the league rate). */
export function avgOf(m: Metric, r: Skater): number | null {
  const a = typeof m.avg === "function" ? m.avg(r) : m.avg ?? 0;
  return a == null || Number.isNaN(a) ? null : a;
}

/** Smallest step the display shows, in the metric's own units. */
const shownStep = (m: Metric) =>
  ({ int: 1, dec1: 0.1, dec2: 0.01, pct: 0.001, pts: 0.001, mult: 0.01, mmss: 1 / 60 })[m.format];

export type Verdict ="good" | "bad" | "even" | "none";

/**
 * good / bad = the range at the chosen confidence level excludes average (blue / red); even = within the margin (grey);
 * none = not a "versus average" number, never coloured.
 */
export function verdictOf(m: Metric, r: Skater): Verdict {
  const v = m.get(r);
  if (v == null || Number.isNaN(v)) return "none";
  if (m.tooFew?.(r)) return "even";
  if (!m.margin) return "none";
  const avg = avgOf(m, r);
  if (avg == null) return "none";
  const d = v - avg;
  if (Math.abs(d) < shownStep(m) / 2) return "even";   // rounds to zero on screen: grey, like Signed
  if (Math.abs(d) <= m.margin(r)) return "even";
  const better = m.better === "lower" ? d < 0 : d > 0;
  return better ? "good" : "bad";
}

/** "Clearly better than average" at 90%+, "Likely …" at 80%, "Leans …" below: the words follow the confidence level. */
export function verdictText(v: Verdict): string {
  const s = strength();
  return v === "good" ? `${s} better than average` : v === "bad" ? `${s} worse than average`
    : v === "even" ? `Within the margin of uncertainty (${getLevel()}%)` : "";
}

// ---------------------------------------------------------------------------------------------------------------
// Filters

export interface Filters {
  pos?: "all" | PosGroup;
  team?: string | null;     // tricode: anyone who played for the team this season
  minToi?: number;          // minutes, all situations
  q?: string;               // player name search
}

/** Who counts toward percentiles: same position group, over the minimum ice time. Team and search don't change it. */
export const qualifies = (r: Skater, minToi = 0) => (r.toi ?? 0) >= minToi;

export function filterSkaters(rows: Skater[], f: Filters): Skater[] {
  const q = f.q?.trim().toLowerCase();
  return rows.filter((r) =>
    (!f.pos || f.pos === "all" || posGroup(r.pos) === f.pos) &&
    (!f.team || r.team === f.team) &&   // a traded player is listed under his current team only
    qualifies(r, f.minToi) &&
    (!q || r.name?.toLowerCase().includes(q)));
}

/** Minimum-ice-time choices, in minutes. */
export const TOI_STEPS = [0, 50, 100, 200, 300, 500, 750, 1000];

/**
 * Default minimum: about 8 minutes per team game so far, rounded down to a step — keeps the depth players who
 * dressed a few times out of the percentiles without hiding regulars. ~200 min at 27 team games, 500 for a full season.
 */
export function defaultMinToi(leagueGames: number): number {
  const teamGames = (leagueGames * 2) / 32;
  const target = 8 * teamGames;
  return [...TOI_STEPS].reverse().find((s) => s <= target) ?? 0;
}

// ---------------------------------------------------------------------------------------------------------------
// Sorting, percentiles, leaders

export function sortSkaters(rows: Skater[], key: string, dir: "asc" | "desc"): Skater[] {
  const m = metric(key);
  const get: (r: Skater) => string | number | null =
    m ? m.get : (r) => (r as unknown as Record<string, string | number | null>)[key] ?? null;
  const s = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = get(a), y = get(b);
    if (x == null) return y == null ? 0 : 1;   // missing values always last
    if (y == null) return -1;
    return (x < y ? -1 : x > y ? 1 : 0) * s;
  });
}

/** player_id → metric key → percentile (0–100, higher = better). For metrics with a margin, `<key>_lo` / `<key>_hi`
 *  give the range: where the low and high ends of his own range would rank among the others' values. */
export type Percentiles = Map<number, Record<string, number>>;

/**
 * Percentile of each player within his position group (F / D) among skaters over `minToi`, for every metric with a
 * direction (plus anyone in `include`). Ties share the midpoint. Players with too few minutes for a metric get no percentile for it.
 */
export function percentiles(rows: Skater[], minToi: number, metrics: Metric[] = METRICS, include?: Set<number>): Percentiles {
  const out: Percentiles = new Map();
  // `include`: players ranked against the pool even though they're under the minimum (e.g. the player on his own card)
  const pool = rows.filter((r) => qualifies(r, minToi) || include?.has(r.player_id));
  for (const group of ["F", "D"] as const) {
    const g = pool.filter((r) => posGroup(r.pos) === group);
    for (const m of metrics) {
      if (!m.better) continue;
      const vals: { id: number; v: number }[] = [];
      for (const r of g) {
        const v = m.get(r);
        if (v != null && !Number.isNaN(v) && !m.tooFew?.(r)) vals.push({ id: r.player_id, v: m.better === "lower" ? -v : v });
      }
      const n = vals.length;
      if (!n) continue;
      const sorted = vals.map((x) => x.v).sort((a, b) => a - b);
      const byId = new Map(g.map((r) => [r.player_id, r]));
      // the share of the others below x (ties split), for the range ends: he isn't compared with himself
      const rankOf = (x: number, own: number) => {
        let below = lowerBound(sorted, x), ties = upperBound(sorted, x) - below;
        if (own < x) below -= 1; else if (own === x) ties -= 1;
        return n === 1 ? 50 : ((below + ties / 2) / (n - 1)) * 100;
      };
      for (const { id, v } of vals) {
        const below = lowerBound(sorted, v), upTo = upperBound(sorted, v);
        const p = n === 1 ? 50 : ((below + (upTo - below - 1) / 2) / (n - 1)) * 100;
        const rec = out.get(id) ?? {};
        rec[m.key] = Math.round(p);
        const mg = m.margin?.(byId.get(id)!);
        if (mg != null && Number.isFinite(mg) && mg > 0) {
          // never "0th", and the range always holds his own rank (the best player is "100th", so his range reaches it)
          rec[`${m.key}_lo`] = Math.min(rec[m.key], Math.max(1, Math.round(rankOf(v - mg, v))));
          rec[`${m.key}_hi`] = Math.max(rec[m.key], Math.min(99, Math.round(rankOf(v + mg, v))));
        }
        out.set(id, rec);
      }
    }
  }
  return out;
}

function lowerBound(a: number[], v: number) { let lo = 0, hi = a.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid] < v) lo = mid + 1; else hi = mid; } return lo; }
function upperBound(a: number[], v: number) { let lo = 0, hi = a.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid] <= v) lo = mid + 1; else hi = mid; } return lo; }

/** A percentile range this narrow (in percentile points) counts as a settled rank: drawn as a box, named on cards. */
export const SETTLED_RANK = 30;
export const settledRank = (lo: number | null | undefined, hi: number | null | undefined) => lo != null && hi != null && hi - lo < SETTLED_RANK;

/** "1st", "2nd", "87th". */
export function ordinal(n: number): string {
  const t = n % 100;
  const s = t >= 11 && t <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th";
  return `${n}${s}`;
}

export interface Leader { skater: Skater; value: number; text: string; verdict: Verdict; percentile: number | null }

/**
 * The top `n` skaters on one metric, best first, among those passing the filters. Players with too few minutes for
 * the metric are skipped. Meant for leader boxes and generated summaries ("top 5v5 forwards on SEA").
 */
export function leaders(rows: Skater[], key: string, f: Filters & { n?: number; clearOnly?: boolean } = {}): Leader[] {
  const m = metric(key);
  if (!m || !m.better) return [];
  const pct = percentiles(rows, f.minToi ?? 0, [m]);
  const out: Leader[] = [];
  for (const r of sortSkaters(filterSkaters(rows, f), key, m.better === "lower" ? "asc" : "desc")) {
    const value = m.get(r);
    if (value == null || m.tooFew?.(r)) continue;
    const verdict = verdictOf(m, r);
    if (f.clearOnly && verdict !== "good") continue;
    out.push({ skater: r, value, text: formatValue(m, value), verdict, percentile: pct.get(r.player_id)?.[key] ?? null });
    if (out.length >= (f.n ?? 5)) break;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// CSV

const csvCell = (v: string | number | null | undefined) => {
  if (v == null) return "";
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/**
 * CSV of a view: identity columns, then each metric's raw value (full precision), its percentile and, for coloured
 * metrics, its verdict. Raw values rather than display strings so a spreadsheet can sort and sum them.
 */
export function toCsv(rows: Skater[], metrics: Metric[], pct: Percentiles): string {
  const head = ["player_id", "name", "team", "teams", "pos", "gp", "toi"];
  for (const m of metrics) {
    head.push(m.key);
    if (m.better) head.push(`${m.key}_pctl`);
    if (m.margin) head.push(`${m.key}_verdict`);
  }
  const lines = [head.join(",")];
  for (const r of rows) {
    const cells: (string | number | null)[] = [r.player_id, r.name, r.team, r.teams, posLabel(r.pos), r.gp, r.toi];
    for (const m of metrics) {
      const tooFew = m.tooFew?.(r);
      cells.push(tooFew ? null : m.get(r));
      if (m.better) cells.push(pct.get(r.player_id)?.[m.key] ?? null);
      if (m.margin) {
        const v = verdictOf(m, r);
        cells.push(tooFew ? "too few minutes" : v === "good" ? "better" : v === "bad" ? "worse" : v === "even" ? "within margin" : null);
      }
    }
    lines.push(cells.map(csvCell).join(","));
  }
  return lines.join("\n") + "\n";
}

// ---------------------------------------------------------------------------------------------------------------
// Comparing two players

export interface Gap {
  diff: number;             // a − b, in the metric's units
  margin: number;           // half-width of the range of the difference at the chosen confidence level
  text: string;             // the difference, formatted like the metric
  /** "a" / "b" = that player is clearly better; "even" = can't tell them apart; null = no margin to judge by. */
  better: "a" | "b" | "even" | null;
  /**
   * Weaker evidence inside the margin: "a" / "b" when the gap is at least one standard error (z ≥ 1, about an 84%
   * chance that player is truly better) but short of the margin at the chosen level. Null otherwise (always null at
   * 68% or below, where the margin itself is about one SE). Used only for the light "probably better" shading.
   */
  lean: "a" | "b" | null;
  z: number | null;         // |gap| / standard error of the gap
}

/**
 * The gap between two players on one metric and whether it's bigger than the uncertainty in both numbers:
 * margin = √(margin_a² + margin_b²), treating the two estimates as independent (roughly true for players who rarely
 * shared the ice; for linemates the ratings are negatively correlated and the true margin is wider).
 */
export function gap(m: Metric, a: Skater, b: Skater): Gap | null {
  const x = m.get(a), y = m.get(b);
  if (x == null || y == null || Number.isNaN(x) || Number.isNaN(y) || m.tooFew?.(a) || m.tooFew?.(b)) return null;
  const diff = x - y;
  const signedFmt: Metric = { ...m, signed: true, format: m.format === "mult" ? "dec2" : m.format === "pct" ? "pts" : m.format };
  const text = formatValue(signedFmt, diff);
  if (!m.margin) return { diff, margin: NaN, text, better: null, lean: null, z: null };
  const ma = m.margin(a), mb = m.margin(b);
  if (!Number.isFinite(ma) || !Number.isFinite(mb)) return { diff, margin: Infinity, text, better: "even", lean: null, z: null };
  const margin = Math.sqrt(ma * ma + mb * mb);
  const zScore = margin > 0 ? (Math.abs(diff) / margin) * z() : Infinity;
  const side = (m.better === "lower" ? diff < 0 : diff > 0) ? "a" : "b";
  if (Math.abs(diff) <= margin) return { diff, margin, text, better: "even", lean: zScore >= 1 ? side : null, z: zScore };
  return { diff, margin, text, better: side, lean: null, z: zScore };
}

// ---------------------------------------------------------------------------------------------------------------
// Games-played context for minutes thresholds: minutes are the fairer cut-off, games the intuitive one.

/** Median all-situations minutes per game among skaters with 10+ games (all, or one position group). */
export function typicalToiPerGame(rows: { pos: string; gp: number; toi: number }[], group?: "F" | "D"): number {
  const xs = rows.filter((r) => r.gp >= 10 && (!group || posGroup(r.pos) === group)).map((r) => r.toi / r.gp).sort((a, b) => a - b);
  return xs.length ? xs[Math.floor(xs.length / 2)] : group === "D" ? 19 : 16;
}

/** Median 5v5 minutes per game (games with a shift chart) among skaters with 10+ such games (all, or one position group). */
export function typicalEvPerGame(rows: { pos: string; gp_shifts: number; toi_5v5: number | null }[], group?: "F" | "D"): number {
  const xs = rows.filter((r) => r.gp_shifts >= 10 && r.toi_5v5 != null && (!group || posGroup(r.pos) === group)).map((r) => (r.toi_5v5 as number) / r.gp_shifts).sort((a, b) => a - b);
  return xs.length ? xs[Math.floor(xs.length / 2)] : group === "D" ? 15 : 12;
}

/** "forward" / "defenceman" / "skater" for "about 13 games for a regular forward". */
export const regularWord = (group?: "F" | "D") => (group === "D" ? "defenceman" : group === "F" ? "forward" : "skater");

/** "about 13 games" for a minutes threshold at a typical ice time per game. */
export function gamesWord(minutes: number, perGame: number): string {
  const g = Math.max(1, Math.round(minutes / perGame));
  return `about ${g} game${g === 1 ? "" : "s"}`;
}
