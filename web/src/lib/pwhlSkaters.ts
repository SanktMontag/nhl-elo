// PWHL skaters in the shape of the NHL skater table, so both leagues share one set of columns, percentiles, sorting and CSV.
// What the PWHL data can't give (pELO, Impact, on-ice, missed shots) stays blank and is never listed.
import type { SkaterRow } from "../data";
import { ageOn } from "./age.ts";
import type { Pwhl, PwhlEntry } from "./pwhl.ts";
import { rate, teamMargin } from "./pwhlRate.ts";
import { z } from "./confidence.ts";
import { defaultMinToi, METRICS, posGroup, type Metric, type Skater } from "./skaters.ts";

export type PwhlSkater = Skater & { age: number | null; finish: number | null; finish_se: number | null };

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
    const row: Partial<SkaterRow> = {
      player_id: p.id, name: p.name, pos: spotOf(p), team: now ? p.team : played[played.length - 1], teams: played.join("/"),
      gp: sum(0), gp_shifts: 0, g, a: sum(2), toi, isog: sum(4), ixg, g_no_xg: g - onShots, g_minus_ixg: onShots - ixg,
      ixg_per60: toi ? (ixg / toi) * 60 : null,
    };
    return [{ ...row, rating: null, age: ageOn(p.born, now ? d.through : `${year}-02-01`), finish: f?.rating ?? null, finish_se: f?.se ?? null } as PwhlSkater];
  });
}

const DEFS: Record<string, string> = {
  g: "Goals, all situations, empty net included.",
  a: "Assists, all situations.",
  pts: "Points: goals plus assists.",
  toi_gp: "Average ice time per game, all situations.",
  isog: "Her shots on goal, all situations.",
  ixg: "Individual expected goals: how many goals an average shooter would score from her own shots on goal, given where and how each was taken. The PWHL feed has no missed shots, so don't compare it with an NHL ixG. Empty-net shots left out.",
  ixg_per60: "ixG per 60 minutes on ice, all situations: how many scoring chances she generates for herself. The steadiest PWHL skater number we have: it repeats from season to season far better than finishing does.",
  g_minus_ixg: "Goals minus ixG, leaving out goals with no ixG (empty net, penalty shot): positive means she scored more than her chances suggest. Blue or red only when the gap is bigger than luck alone usually produces; grey otherwise. Most players are grey.",
};
const FINISH: Metric = {
  key: "finish", label: "Finishing", name: "finishing", format: "dec1", signed: true, better: "higher", avg: 0,
  get: (r) => (r as PwhlSkater).finish, margin: (r) => { const se = (r as PwhlSkater).finish_se; return se == null ? Infinity : z() * se; },
  def: "Goals above expected per 100 shots on goal, against the average rated shooter, playoffs included. Pulled toward average until there's enough evidence. It has barely repeated between seasons, so treat it as a record, not a forecast.",
};
/** The NHL metrics the PWHL data supports, with their PWHL definitions, plus finishing. */
export const PWHL_METRICS: Metric[] = [...METRICS.filter((m) => m.key in DEFS).map((m) => ({ ...m, def: DEFS[m.key] })), FINISH];
export const pwhlMetric = (key: string) => PWHL_METRICS.find((m) => m.key === key);

export type PwhlView = "overview" | "shooting";
export const PWHL_VIEWS: { value: PwhlView; label: string; blurb: string; keys: string[] }[] = [
  { value: "overview", label: "Overview", blurb: "The basics: scoring, ice time and the chances she creates.", keys: ["g", "a", "pts", "toi_gp", "ixg_per60"] },
  { value: "shooting", label: "Shooting", blurb: "Her own shots and goals, all situations.", keys: ["g", "ixg", "g_minus_ixg", "ixg_per60", "isog", "finish"] },
];

/** The NHL default (about 8 minutes per team game so far), for this league's number of teams. */
export function minToiFor(d: Pwhl, year: number | null): number {
  const gp = d.teams.map((t) => (year == null ? Object.values(t.seasons).reduce((n, s) => n + s.gp, 0) : t.seasons[year]?.gp ?? 0)).filter(Boolean);
  return gp.length ? defaultMinToi((gp.reduce((a, b) => a + b, 0) / gp.length) * 16) : 0;   // 16: that function counts 32-team league games
}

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
