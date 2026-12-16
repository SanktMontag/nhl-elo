/** The player page's "for his age and experience" numbers: career.json (`nhl xg history`) plus this season. */
import { ageOn } from "./age.ts";

/** The career-game marks, spaced further apart as careers get long (same rule as xg/history.py). */
export const isCheckpoint = (n: number) => n > 0 && n % (n <= 100 ? 10 : n <= 300 ? 25 : 50) === 0;
const MIN_POOL = 30;   // fewer players than this is not a comparison group

export interface Projection {
  mean: number; k: number; floor: number;
  curve: Record<string, number>;                 // age in his latest season -> usual change from his recent average
  range: Record<string, [number, number]>;       // level -> range ends, times sqrt(expected)
}

export interface CareerFile {
  typical: { games: number; age: number; n: number };   // the median career at the position
  projection: Record<Metric, Projection>;           // what the next season usually looks like
  through: number;                                    // last finished season in the comparison groups
  min_gp: number;
  age: Record<string, [number, number, number][]>;    // age -> [player_id, points/60, ixG/60]
  min_5v5: number;
  impact: Record<string, [number, number, number, number][]>;   // age -> [player_id, 5v5 Impact, offence, defence], min_5v5 minutes
  games: Record<string, [number, number, number, number][]>;   // games -> [player_id, age then, points/60, ixG/60]
  players: Record<string, {
    s: [number, number, number, number, number][];    // season, age, GP, points/60, ixG/60
    cp?: Record<string, [number, number, number]>;    // games -> age, points/60, ixG/60 (debut 2010-11 or later)
    t?: [number, number, number, number];             // career at `through`: games, seconds, points, ixG
    i?: [number, number, number, number, number, number, number, number, number][];   // season, age, Impact, se, 5v5 minutes, off, se, def, se
  }>;
}

export type ImpactKind = "net" | "off" | "def";
export type Metric = "p60" | "x60";
export type By = "age" | "games";

/** This season so far. `x` is ixG already scaled so league ixG equals league goals. */
export interface Now {
  season: number; gp: number; pts: number; minutes: number; x: number;
  games: { date: string; minutes: number; pts: number; x: number }[];
  impact: (Record<ImpactKind, { v: number; se: number }> & { minutes: number }) | null;   // the site's 5v5 Impact this season
}

export interface Seasonal { season: number; age: number; gp: number; p60: number; x60: number; current: boolean }
export interface Mark { n: number; age: number; p60: number; x60: number }

/** Age in whole years on Sept 15 of the season's start year, as the comparison groups count it. */
export const seasonAge = (birth: string, season: number) => ageOn(birth, `${Math.floor(season / 10000)}-09-15`)!;
const exactAge = (birth: string, day: string) => (Date.parse(day) - Date.parse(birth)) / (365.25 * 864e5);

/** His seasons, oldest first, this one included. */
export function seasonsOf(file: CareerFile, id: number, birth: string, now: Now | null): Seasonal[] {
  const out: Seasonal[] = (file.players[id]?.s ?? []).map(([season, age, gp, p60, x60]) => ({ season, age, gp, p60, x60, current: false }));
  if (now && now.season > file.through && now.minutes > 0) {
    out.push({ season: now.season, age: seasonAge(birth, now.season), gp: now.gp, p60: now.pts * 60 / now.minutes, x60: now.x * 60 / now.minutes, current: true });
  }
  return out;
}

/** His rate through each 10 games of his career. Empty for debuts before 2010-11, whose early games we don't have. */
export function marksOf(file: CareerFile, id: number, birth: string, now: Now | null): Mark[] {
  const me = file.players[id];
  if (me && !me.cp) return [];
  const out: Mark[] = Object.entries(me?.cp ?? {}).map(([n, [age, p60, x60]]) => ({ n: Number(n), age, p60, x60 }));
  const before = me ? me.t : [0, 0, 0, 0] as const;   // not in the file: a first season
  if (before && now && now.season > file.through) {
    let [n, secs, pts, x] = before;
    for (const g of [...now.games].sort((a, b) => a.date.localeCompare(b.date))) {
      n += 1; secs += g.minutes * 60; pts += g.pts; x += g.x;
      if (isCheckpoint(n) && secs > 0) out.push({ n, age: exactAge(birth, g.date), p60: pts * 3600 / secs, x60: x * 3600 / secs });
    }
  }
  return out.sort((a, b) => a.n - b.n);
}

/** Share of `pool` below `v` (ties count half), 0-100. */
export function percentile(pool: number[], v: number): number {
  let below = 0;
  for (const p of pool) below += p < v ? 1 : p === v ? 0.5 : 0;
  return Math.round(100 * below / pool.length);
}

export function quantile(pool: number[], q: number): number {
  const a = [...pool].sort((x, y) => x - y), k = (a.length - 1) * q, i = Math.floor(k);
  return a[i] + (a[Math.min(i + 1, a.length - 1)] - a[i]) * (k - i);
}

export const FORWARDS = { one: "forward", many: "forwards" };
export const DEFENCEMEN = { one: "defenceman", many: "defencemen" };

export interface Point {
  x: number;                        // age, or career games
  mine: number; low: number; mid: number; high: number;
  pct: number; pool: number;        // where he sits among the others at x, and how many they are
  season?: number; se?: number;     // Impact only
}

function point(x: number, mine: number, pool: number[]): Point | null {
  return pool.length < MIN_POOL ? null
    : { x, mine, low: quantile(pool, 0.25), mid: quantile(pool, 0.5), high: quantile(pool, 0.75), pct: percentile(pool, mine), pool: pool.length };
}

const present = (p: Point | null): p is Point => p !== null;

/** Points or ixG per 60 against players at the same position (himself left out), by age or by career games. */
export function curve(file: CareerFile, id: number, birth: string, now: Now | null, by: By, metric: Metric): Point[] {
  const k = metric === "p60" ? 0 : 1;
  if (by === "games") {
    return marksOf(file, id, birth, now)
      .map((m) => point(m.n, m[metric], (file.games[m.n] ?? []).filter((r) => r[0] !== id).map((r) => r[2 + k]))).filter(present);
  }
  return seasonsOf(file, id, birth, now).filter((s) => s.gp >= file.min_gp)
    .map((s) => point(s.age, s[metric], (file.age[s.age] ?? []).filter((r) => r[0] !== id).map((r) => r[1 + k]))).filter(present);
}

/** A figure and range for the season after his latest one (xg/history.py `projection`). Only for someone who has
 *  played this season: otherwise "next season" may already be over, or he may have stopped. */
export interface Next { age: number; expected: number; low: number; high: number }

export function nextSeason(file: CareerFile, id: number, birth: string, now: Now | null, metric: Metric, level: number): Next | null {
  const model = file.projection?.[metric];
  if (!model || !now || now.season <= file.through) return null;
  const seasons = new Map(seasonsOf(file, id, birth, now).filter((s) => s.gp >= file.min_gp).map((s) => [Math.floor(s.season / 10000), s]));
  const year = Math.floor(now.season / 10000);
  const last = seasons.get(year) ?? seasons.get(year - 1);   // early in a season, go from the one before
  if (!last) return null;
  const from = Math.floor(last.season / 10000);
  let sum = 0, weight = 0;
  [5, 4, 3].forEach((w, i) => {
    const s = seasons.get(from - i);
    if (s) { sum += s[metric] * w * s.gp / 82; weight += w * s.gp / 82; }
  });
  if (!weight) return null;
  const age = Math.min(Math.max(last.age, 19), 37);
  const expected = (sum + model.mean * model.k) / (weight + model.k) + (model.curve[age] ?? 0);
  const spread = Math.sqrt(Math.max(expected, model.floor)), [lo, hi] = model.range[level];
  return { age: last.age + 1, expected, low: Math.max(expected + lo * spread, 0), high: expected + hi * spread };
}

/** The middle half at one age, for carrying the grey band on to next season. */
export function bandAt(file: CareerFile, id: number, age: number, metric: Metric): Point | null {
  const k = metric === "p60" ? 1 : 2;
  return point(age, 0, (file.age[age] ?? []).filter((r) => r[0] !== id).map((r) => r[k]));
}

/** At his latest career-games mark: the same percentile among only those who got there within a year of his age. */
export function nearAge(file: CareerFile, id: number, birth: string, now: Now | null, n: number, metric: Metric): { pct: number; pool: number } | null {
  const m = marksOf(file, id, birth, now).find((x) => x.n === n);
  if (!m) return null;
  const pool = (file.games[n] ?? []).filter((r) => r[0] !== id && Math.abs(r[1] - m.age) <= 1).map((r) => r[metric === "p60" ? 2 : 3]);
  return pool.length < MIN_POOL ? null : { pct: percentile(pool, m[metric]), pool: pool.length };
}

/** His rated seasons, oldest first: rebuilt ones from the file, then the site's own figure for this season. */
function ratedSeasons(file: CareerFile, id: number, birth: string, now: Now | null, kind: ImpactKind) {
  const at = { net: [2, 3], off: [5, 6], def: [7, 8] }[kind];
  const rows = (file.players[id]?.i ?? []).filter((r) => r[0] > 20102011)
    .map((r) => ({ season: r[0], age: r[1], v: r[at[0]], se: r[at[1]] }));
  if (now?.impact && now.season > file.through && now.impact.minutes >= file.min_5v5) {
    rows.push({ season: now.season, age: seasonAge(birth, now.season), ...now.impact[kind] });
  }
  return rows;
}

/** 5v5 Impact (both ends, offence or defence) by age. `stale`: his latest rated season has too few to compare with. */
export function impactCurve(file: CareerFile, id: number, birth: string, now: Now | null, kind: ImpactKind): { pts: Point[]; stale: boolean } {
  const k = { net: 1, off: 2, def: 3 }[kind];
  const rows = ratedSeasons(file, id, birth, now, kind);
  const pts = rows.map((s): Point | null => {
    const p = point(s.age, s.v, (file.impact[s.age] ?? []).filter((r) => r[0] !== id).map((r) => r[k]));
    return p && { ...p, season: s.season, se: s.se };
  }).filter(present);
  return { pts, stale: pts.length > 0 && pts[pts.length - 1].season !== rows[rows.length - 1].season };
}
