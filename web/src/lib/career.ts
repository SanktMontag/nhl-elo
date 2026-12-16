/** The player page's "for his age and experience" numbers: career.json (`nhl xg history`) plus this season. */
import { ageOn } from "./age.ts";

export const CHECKPOINTS = [10, 20, 30, 40, 50, 60, 70, 80, 90];
const MIN_POOL = 30;   // fewer players than this is not a comparison group
/** Past this many career games, "his first 90" is old news: only the age comparison is shown. */
export const EARLY_CAREER = 200;

export interface CareerFile {
  through: number;                                    // last finished season in the comparison groups
  min_gp: number;
  age: Record<string, [number, number, number][]>;    // age -> [player_id, points/60, ixG/60]
  games: Record<string, [number, number, number, number][]>;   // games -> [player_id, age then, points/60, ixG/60]
  players: Record<string, {
    s: [number, number, number, number, number][];    // season, age, GP, points/60, ixG/60
    cp?: Record<string, [number, number, number]>;    // games -> age, points/60, ixG/60 (debut 2010-11 or later)
    t?: [number, number, number, number];             // under 90 games at `through`: games, seconds, points, ixG
  }>;
}

/** This season so far. `x` is ixG already scaled so league ixG equals league goals. */
export interface Now {
  season: number; gp: number; pts: number; minutes: number; x: number;
  games: { date: string; minutes: number; pts: number; x: number }[];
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
      if (CHECKPOINTS.includes(n) && secs > 0) out.push({ n, age: exactAge(birth, g.date), p60: pts * 3600 / secs, x60: x * 3600 / secs });
    }
  }
  return out.sort((a, b) => a.n - b.n);
}

/** NHL regular-season games since 2010-11, this season included. */
export const careerGames = (file: CareerFile, id: number, now: Now | null) =>
  (file.players[id]?.s ?? []).reduce((n, s) => n + s[2], 0) + (now && now.season > file.through ? now.gp : 0);

/** His games marks while he's still early in his career, otherwise none. */
const earlyMarks = (file: CareerFile, id: number, birth: string, now: Now | null) =>
  careerGames(file, id, now) > EARLY_CAREER ? [] : marksOf(file, id, birth, now);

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

/** The rows of the card: his latest full-enough season by age, then his career so far by games and by games and age. */
export function comparisons(file: CareerFile, id: number, birth: string, now: Now | null): Comparison[] {
  const out: (Comparison | null)[] = [];
  const s = seasonsOf(file, id, birth, now).filter((x) => x.gp >= file.min_gp).at(-1);
  if (s) {
    const pool = (file.age[s.age] ?? []).filter((r) => r[0] !== id).map((r) => [r[1], r[2]] as [number, number]);
    out.push(compare(`Age ${s.age} season`, (n) => `${n} forward seasons at age ${s.age}`, pool, s.p60, s.x60));
  }
  const m = earlyMarks(file, id, birth, now).filter((x) => x.n >= 20).at(-1);
  if (m) {
    const all = (file.games[m.n] ?? []).filter((r) => r[0] !== id);
    const pairs = (rows: typeof all) => rows.map((r) => [r[2], r[3]] as [number, number]);
    out.push(compare(`First ${m.n} games`, (n) => `${n} forwards with ${m.n}+ games`, pairs(all), m.p60, m.x60));
    out.push(compare(`First ${m.n} games, same age`, (n) => `${n} who got there within a year of his age`,
      pairs(all.filter((r) => Math.abs(r[1] - m.age) <= 1)), m.p60, m.x60));
  }
  return out.filter((x): x is Comparison => x !== null);
}

export interface Point { x: number; mine: number; low: number; mid: number; high: number }

/** The chart: his line against the middle half of forwards, by career games or by age. */
export function curve(file: CareerFile, id: number, birth: string, now: Now | null, by: "games" | "age"): Point[] {
  const point = (x: number, mine: number, pool: number[]): Point | null =>
    pool.length < MIN_POOL ? null : { x, mine, low: quantile(pool, 0.25), mid: quantile(pool, 0.5), high: quantile(pool, 0.75) };
  const pts = by === "games"
    ? earlyMarks(file, id, birth, now).map((m) => point(m.n, m.p60, (file.games[m.n] ?? []).map((r) => r[2])))
    : seasonsOf(file, id, birth, now).filter((s) => s.gp >= file.min_gp).map((s) => point(s.age, s.p60, (file.age[s.age] ?? []).map((r) => r[1])));
  return pts.filter((p): p is Point => p !== null);
}
