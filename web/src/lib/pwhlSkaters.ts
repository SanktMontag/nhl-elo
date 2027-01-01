// PWHL skaters in the shape of the NHL skater table, so both leagues share one set of columns, percentiles, sorting and CSV.
// What the PWHL data can't give (pELO, Impact, missed shots) stays blank and is never listed.
import type { SkaterRow } from "../data";
import { ageOn } from "./age.ts";
import type { Pwhl, PwhlEntry } from "./pwhl.ts";
import { rate, teamMargin } from "./pwhlRate.ts";
import { z } from "./confidence.ts";
import { defaultMinToi, METRICS, posGroup, type Metric, type Skater } from "./skaters.ts";

export type PwhlSkater = Skater & { age: number | null; finish: number | null; finish_se: number | null; /** shot attempts: on goal plus blocked */ att: number | null; att60: number | null };

const spotOf = (p: PwhlEntry) => p.spot ?? (p.pos === "D" ? "D" : "F");

/** Regular-season lines for one season (or all of them together). */
export function skaterRows(d: Pwhl, year: number | null): PwhlSkater[] {
  const finishing = new Map(rate(d, "skaters", year).map((r) => [r.id, r]));
  return d.skaters.flatMap((p) => {
    const lines = Object.entries(p.reg ?? {}).filter(([y]) => year == null || Number(y) === year).sort(([a], [b]) => Number(a) - Number(b)).map(([, l]) => l);
    if (!lines.length) return [];
    const sum = (i: 0 | 1 | 2 | 3 | 4 | 5 | 6) => lines.reduce((t, l) => t + l[i], 0);
    const played = [...new Set(lines.flatMap((l) => l[7].split("/")))];
    const now = year == null || year === d.current_season;
    const g = sum(1), toi = sum(3), onShots = sum(5), ixg = sum(6), f = finishing.get(p.id);
    // attempts need the blocked shots, which aren't complete before 2024-25
    const full = lines.filter((l) => l[8] != null), attempts = full.length ? full.reduce((t, l) => t + l[4] + l[8]!, 0) : null, mins = full.reduce((t, l) => t + l[3], 0);
    const key = year == null ? "all" : String(year), i = p.ice?.[key], per60 = (x: number | null) => (i && i[1] && x != null ? (60 * x) / i[1] : null);
    const row: Partial<SkaterRow> = {
      player_id: p.id, name: p.name, pos: spotOf(p), team: now ? p.team : played[played.length - 1], teams: played.join("/"),
      gp: sum(0), gp_shifts: 0, g, a: sum(2), toi, isog: sum(4), ixg, g_no_xg: g - onShots, g_minus_ixg: onShots - ixg,
      ixg_per60: toi ? (ixg / toi) * 60 : null,
      ...(i && { gp_shifts: i[0], toi_5v5: i[1], oi_xgf_5v5: i[2], oi_xga_5v5: i[3], oi_gf_5v5: i[4], oi_ga_5v5: i[5], oi_xgf_pct_5v5: i[6], rel_xgf_pct_5v5: i[7],
        oi_xgf_per60_5v5: per60(i[2]), oi_xga_per60_5v5: per60(i[3]), oi_xgf_per60_5v5_se: i[8], oi_xga_per60_5v5_se: i[9], oi_xgf_pct_5v5_se: i[10], rel_xgf_pct_5v5_se: i[11] }),
    } as Partial<SkaterRow>;
    return [{ ...row, rating: null, lg_xg60: d.league_5v5?.[key] ?? null, att: attempts, att60: attempts != null && mins ? (60 * attempts) / mins : null, age: ageOn(p.born, now ? d.through : `${year}-02-01`), finish: f?.rating ?? null, finish_se: f?.se ?? null } as PwhlSkater];
  });
}

const ONICE_NOTE = "These are on-ice results, not her own talent: linemates, usage and opponents are baked in. PWHL shift records miss about 1 in 10 of the skaters on the ice, so her range is drawn 1.35 times as wide as the NHL's. Grey under 10 games.";
const DEFS: Record<string, string> = {
  g: "Goals, all situations, empty net included.",
  a: "Assists, all situations.",
  pts: "Points: goals plus assists.",
  toi_gp: "Average ice time per game, all situations.",
  isog: "Her shots on goal, all situations.",
  ixg: "Individual expected goals: how many goals an average shooter would score from her own shots on goal, given where and how each was taken. The PWHL feed has no missed shots, so don't compare it with an NHL ixG. Empty-net shots left out.",
  ixg_per60: "ixG per 60 minutes on ice, all situations: how many scoring chances she generates for herself. It repeats from season to season far better than finishing does; only how often she shoots (Attempts/60) is steadier.",
  g_minus_ixg: "Goals minus ixG, leaving out goals with no ixG (empty net, penalty shot): positive means she scored more than her chances suggest. Blue or red only when the gap is bigger than luck alone usually produces; grey otherwise. Most players are grey.",
  toi_5v5: "Total 5-on-5 minutes: nobody in the box, both goalies in.",
  xgf60: `Expected goals for her team per 60 minutes of 5v5 with her on the ice, compared with the league average. Shots on goal only. ${ONICE_NOTE}`,
  xga60: `Expected goals against her team per 60 minutes of 5v5 with her on the ice. Lower is better (blue = fewer than the league average); its percentile counts lower as better. ${ONICE_NOTE}`,
  xgf_pct: `With her on the ice at 5v5, her team's share of the expected goals (for ÷ (for + against)). 50% is an equal split. ${ONICE_NOTE}`,
  rel_xgf: `Her 5v5 xGF% minus her team's 5v5 xGF% with her on the bench, in percentage points. It barely repeats from one season to the next (correlation 0.28, then 0.13), so read it as what happened, not what she'll do. ${ONICE_NOTE}`,
  gf_ga: "Goals for her team minus goals against at 5v5 with her on the ice, from the official plus and minus lists. Mostly luck over a season: blue or red only when the gap is bigger than chance usually gives.",
};
export const FINISH_DEF = "Goals per expected goal on her own shots since 2023-24, playoffs included, older seasons counting less. Pulled toward average (1.00×) until she has taken enough shots for her record to count. 1.20× = 20% more goals than an average shooter from the same chances. Same method as the NHL side, with one difference: the PWHL feed has no missed shots, so a shooter isn't marked down for missing the net. Don't compare it with an NHL number. It has barely repeated between seasons, so treat it as a record, not a forecast.";
const ATTEMPTS: Metric[] = [
  { key: "att", label: "Attempts", name: "shot attempts", format: "int", better: "higher", get: (r) => (r as PwhlSkater).att,
    def: "Her shots on goal plus her shots that were blocked, all situations. Missed shots aren't recorded, so this is lower than an NHL attempt count. Blank for 2023-24, when blocked shots weren't recorded in every game." },
  { key: "att60", label: "Attempts/60", name: "shot attempts per 60", format: "dec1", better: "higher", get: (r) => (r as PwhlSkater).att60,
    def: "Her shot attempts (on goal plus blocked) per 60 minutes on ice, all situations. How often she shoots, not how good the chances are. The steadiest PWHL skater number we have from season to season. Missed shots aren't recorded." },
];
const FINISH: Metric = {
  key: "finish", label: "Finishing", name: "finishing", format: "mult", better: "higher", avg: 1,
  get: (r) => (r as PwhlSkater).finish, margin: (r) => { const se = (r as PwhlSkater).finish_se; return se == null ? Infinity : z() * se; },
  def: FINISH_DEF,
};
/** On-ice numbers that rest on the rough shift records, and how much wider their ranges are (as on the game breakdowns). */
const WIDER = ["xgf60", "xga60", "xgf_pct", "rel_xgf"], SHIFT_WIDEN = 1.35;
/** The NHL metrics the PWHL data supports, with their PWHL definitions, plus finishing. */
export const PWHL_METRICS: Metric[] = [...METRICS.filter((m) => m.key in DEFS).map((m) => ({ ...m, def: DEFS[m.key], ...(WIDER.includes(m.key) && { margin: (r: Skater) => SHIFT_WIDEN * m.margin!(r) }) })), ...ATTEMPTS, FINISH];
export const pwhlMetric = (key: string) => PWHL_METRICS.find((m) => m.key === key);

export type PwhlView = "overview" | "shooting" | "onice";
export const PWHL_VIEWS: { value: PwhlView; label: string; blurb: string; keys: string[] }[] = [
  { value: "overview", label: "Overview", blurb: "The basics: scoring, ice time and the chances she creates.", keys: ["g", "a", "pts", "toi_gp", "ixg_per60"] },
  { value: "shooting", label: "Shooting", blurb: "Her own shots and goals, all situations.", keys: ["g", "ixg", "g_minus_ixg", "ixg_per60", "isog", "att60", "finish"] },
  { value: "onice", label: "On-ice 5v5", blurb: "What happened with her on the ice at 5-on-5. Raw: not adjusted for linemates or opponents, and the shift records are rough.", keys: ["toi_5v5", "xgf60", "xga60", "xgf_pct", "rel_xgf", "gf_ga"] },
];

/** The NHL default (about 8 minutes per team game so far), for this league's number of teams. */
export function minToiFor(d: Pwhl, year: number | null): number {
  const gp = d.teams.map((t) => (year == null ? Object.values(t.seasons).reduce((n, s) => n + s.gp, 0) : t.seasons[year]?.gp ?? 0)).filter(Boolean);
  return gp.length ? defaultMinToi((gp.reduce((a, b) => a + b, 0) / gp.length) * 16) : 0;   // 16: that function counts 32-team league games
}

/** The player page's groups of bars. */
export const PWHL_BARS = [
  { title: "Shooting", keys: ["g", "ixg", "ixg_per60", "g_minus_ixg", "isog", "att60", "finish"] },
  { title: "On-ice 5v5", keys: ["xgf60", "xga60", "xgf_pct", "rel_xgf", "gf_ga"] },
];

export interface Creation { v: number; avg: number; m: number; gp: number; group: "F" | "D" }
/** Games before ixG/60 gets a range. */
export const MIN_CREATION_GAMES = 4;
/**
 * This season's ixG per 60 with a range from her game-to-game swings (Student's t, as few games are in), against the average for
 * her position group. The swings are never taken as smaller than an average player's in her group: a few harmless shots have tiny
 * swings, and without that floor 1 in 5 "clearly below average" calls were wrong. Tested on 2023-26: from 4 to 15 games in, the
 * 90% range held the rest of the season 92 to 99% of the time.
 */
export function creation(d: Pwhl): Map<number, Creation> {
  const regular = new Set(d.games.filter((g) => g.regular).map((g) => g.id));
  const lines = d.skaters.map((p) => ({ id: p.id, group: posGroup(spotOf(p)), games: p.log.filter((l) => regular.has(l[0]) && l[3] > 0).map((l) => ({ min: l[3], xg: l[5] })) }))
    .filter((p) => p.games.length);
  const avg = Object.fromEntries((["F", "D"] as const).map((g) => {
    const all = lines.filter((p) => p.group === g).flatMap((p) => p.games);
    return [g, (60 * all.reduce((t, x) => t + x.xg, 0)) / (all.reduce((t, x) => t + x.min, 0) || 1)];
  }));
  // each player's rate and the variance of her total; then the group's variance per minute, which sets the floor
  const sums = lines.map(({ id, group, games }) => {
    const n = games.length, min = games.reduce((t, x) => t + x.min, 0), r = games.reduce((t, x) => t + x.xg, 0) / min;
    return { id, group, n, min, r, variance: n < 2 ? null : (n / (n - 1)) * games.reduce((t, x) => t + (x.xg - r * x.min) ** 2, 0) };
  });
  const perMin = Object.fromEntries((["F", "D"] as const).map((g) => {
    const known = sums.filter((s) => s.group === g && s.variance != null);
    return [g, known.reduce((t, s) => t + s.variance!, 0) / (known.reduce((t, s) => t + s.min, 0) || 1)];
  }));
  return new Map(sums.map(({ id, group, n, min, r, variance }) => {
    const se = n < MIN_CREATION_GAMES ? null : (60 * Math.sqrt(Math.max(variance!, perMin[group] * min))) / min;
    return [id, { v: 60 * r, avg: avg[group], m: se ? teamMargin(se, n) : Infinity, gp: n, group }];
  }));
}

/** The PWHL's stat definitions with ixG/60's range for this season, which the NHL's doesn't have. */
export function pwhlMetricFor(d: Pwhl): (key: string) => Metric | undefined {
  const made = creation(d);
  return (k) => (k === "ixg_per60" ? { ...pwhlMetric(k)!, avg: (r) => made.get(r.player_id)?.avg, margin: (r) => made.get(r.player_id)?.m ?? Infinity } : pwhlMetric(k));
}
