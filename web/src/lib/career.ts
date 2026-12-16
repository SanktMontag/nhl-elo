/** The player page's "for his age and experience" numbers: career.json (`nhl xg history`) plus this season. */
import { ageOn } from "./age.ts";

/** The career-game marks, spaced further apart as careers get long (same rule as xg/history.py). */
export const isCheckpoint = (n: number) => n > 0 && n % (n <= 100 ? 10 : n <= 300 ? 25 : 50) === 0;
const MIN_POOL = 30;   // fewer players than this is not a comparison group

export interface CareerFile {
  typical: { games: number; age: number; n: number };   // the median career at the position
  through: number;                                    // last finished season in the comparison groups
  min_gp: number;
  age: Record<string, [number, number, number][]>;    // age -> [player_id, points/60, ixG/60]
  min_5v5: number;
  impact: Record<string, [number, number][]>;         // age -> [player_id, 5v5 Impact], forwards with min_5v5 minutes
  games: Record<string, [number, number, number, number][]>;   // games -> [player_id, age then, points/60, ixG/60]
  players: Record<string, {
    s: [number, number, number, number, number][];    // season, age, GP, points/60, ixG/60
    cp?: Record<string, [number, number, number]>;    // games -> age, points/60, ixG/60 (debut 2010-11 or later)
    t?: [number, number, number, number];             // career at `through`: games, seconds, points, ixG
    i?: [number, number, number, number, number][];   // season, age, 5v5 Impact, its standard error, 5v5 minutes
  }>;
}

/** This season so far. `x` is ixG already scaled so league ixG equals league goals. */
export interface Now {
  season: number; gp: number; pts: number; minutes: number; x: number;
  games: { date: string; minutes: number; pts: number; x: number }[];
  impact: { v: number; se: number; minutes: number } | null;   // the site's 5v5 Impact this season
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

export interface Comparison { title: string; who: string; p60: number; x60: number; pPct: number; xPct: number }

function compare(title: string, who: (n: number) => string, pool: [number, number][], p60: number, x60: number): Comparison | null {
  if (pool.length < MIN_POOL) return null;
  return { title, who: who(pool.length), p60, x60, pPct: percentile(pool.map((r) => r[0]), p60), xPct: percentile(pool.map((r) => r[1]), x60) };
}

export const FORWARDS = { one: "forward", many: "forwards" };
export const DEFENCEMEN = { one: "defenceman", many: "defencemen" };

/** The rows of the card: his latest full-enough season by age, then his career so far by games and by games and age. */
export function comparisons(file: CareerFile, id: number, birth: string, now: Now | null, word = FORWARDS): Comparison[] {
  const out: (Comparison | null)[] = [];
  const s = seasonsOf(file, id, birth, now).filter((x) => x.gp >= file.min_gp).at(-1);
  if (s) {
    const pool = (file.age[s.age] ?? []).filter((r) => r[0] !== id).map((r) => [r[1], r[2]] as [number, number]);
    out.push(compare(`Age ${s.age} season`, (n) => `${n} ${word.one} seasons at age ${s.age}`, pool, s.p60, s.x60));
  }
  // the furthest mark that still has a comparison group: very few players last 1,000 games
  const m = marksOf(file, id, birth, now).filter((x) => x.n >= 20 && (file.games[x.n]?.length ?? 0) > MIN_POOL).at(-1);
  if (m) {
    const all = (file.games[m.n] ?? []).filter((r) => r[0] !== id);
    const pairs = (rows: typeof all) => rows.map((r) => [r[2], r[3]] as [number, number]);
    out.push(compare(`First ${m.n} games`, (n) => `${n} ${word.many} with ${m.n}+ games`, pairs(all), m.p60, m.x60));
    out.push(compare(`First ${m.n} games, same age`, (n) => `${n} who got there within a year of his age`,
      pairs(all.filter((r) => Math.abs(r[1] - m.age) <= 1)), m.p60, m.x60));
  }
  return out.filter((x): x is Comparison => x !== null);
}

export interface Impact { season: number; age: number; v: number; se: number; pct: number; pool: number }

/** His 5v5 Impact seasons, oldest first: rebuilt ones from the file, then the site's own figure for this season. */
export function impactsOf(file: CareerFile, id: number, birth: string, now: Now | null): Impact[] {
  const rows: [number, number, number, number][] = (file.players[id]?.i ?? []).filter((r) => r[0] > 20102011).map((r) => [r[0], r[1], r[2], r[3]]);
  if (now?.impact && now.season > file.through && now.impact.minutes >= file.min_5v5) {
    rows.push([now.season, seasonAge(birth, now.season), now.impact.v, now.impact.se]);
  }
  return rows.flatMap(([season, age, v, se]) => {
    const pool = (file.impact[age] ?? []).filter((r) => r[0] !== id).map((r) => r[1]);
    return pool.length < MIN_POOL ? [] : [{ season, age, v, se, pct: percentile(pool, v), pool: pool.length }];
  });
}

/** The Impact row: only his most recent rated season, never an older one when too few players are his age. */
export function latestImpact(file: CareerFile, id: number, birth: string, now: Now | null): Impact | null {
  const current = now?.impact && now.season > file.through && now.impact.minutes >= file.min_5v5 ? now.season : null;
  const season = current ?? file.players[id]?.i?.at(-1)?.[0];
  return impactsOf(file, id, birth, now).find((s) => s.season === season) ?? null;
}

export interface Point { x: number; mine: number; low: number; mid: number; high: number }

/** The chart: his line against the middle half at his position, by career games or by age. */
export function curve(file: CareerFile, id: number, birth: string, now: Now | null, by: "games" | "age" | "impact"): Point[] {
  const point = (x: number, mine: number, pool: number[]): Point | null =>
    pool.length < MIN_POOL ? null : { x, mine, low: quantile(pool, 0.25), mid: quantile(pool, 0.5), high: quantile(pool, 0.75) };
  if (by === "impact") {
    return impactsOf(file, id, birth, now).map((s) => point(s.age, s.v, (file.impact[s.age] ?? []).map((r) => r[1])))
      .filter((p): p is Point => p !== null);
  }
  const pts = by === "games"
    ? marksOf(file, id, birth, now).map((m) => point(m.n, m.p60, (file.games[m.n] ?? []).map((r) => r[2])))
    : seasonsOf(file, id, birth, now).filter((s) => s.gp >= file.min_gp).map((s) => point(s.age, s.p60, (file.age[s.age] ?? []).map((r) => r[1])));
  return pts.filter((p): p is Point => p !== null);
}
