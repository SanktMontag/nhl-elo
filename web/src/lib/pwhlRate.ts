// PWHL ratings maths, with no browser imports so the card script can use it too.
import { getLevel, z } from "./confidence.ts";
import type { Pwhl, PwhlPlayer } from "./pwhl.ts";

export type Verdict = "good" | "even" | "bad";
/** Blue or red only when the range at the reader's confidence level excludes average (0). */
export const call = (v: number, se: number): Verdict => (Math.abs(v) <= z() * se ? "even" : v > 0 ? "good" : "bad");
/** Chance that Student's t with df degrees of freedom lands within ±t (exact series for whole df). */
function within(t: number, df: number): number {
  const a = Math.atan(t / Math.sqrt(df)), c = Math.cos(a) ** 2, odd = df % 2 === 1;
  let term = odd ? Math.cos(a) : 1, sum = df === 1 ? 0 : term;
  for (let k = odd ? 3 : 2; k <= df - 2; k += 2) { term *= (c * (k - 1)) / k; sum += term; }
  return odd ? (2 / Math.PI) * (a + Math.sin(a) * sum) : Math.sin(a) * sum;
}
/** Half-width of a team's xG share range at the reader's level. The spread comes from only a few games, so the range uses
 * Student's t: a plain normal range held about 81% of the time at four games when it claimed 90%. */
export function teamMargin(se: number, gp: number): number {
  let lo = 0, hi = 700;
  for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (within(mid, gp - 1) < getLevel() / 100) lo = mid; else hi = mid; }
  return hi * se;
}
/** Blue or red only when a team's xG share range excludes 50%. */
export const shareCall = (share: number, se: number, gp: number): Verdict =>
  (Math.abs(share - 0.5) <= teamMargin(se, gp) ? "even" : share > 0.5 ? "good" : "bad");
/** How hard goalie talent is pulled toward average, in expected goals: the NHL side's setting (src/nhl_elo/xg/goalies.py). PWHL
 * results alone fit anything from about 60 to 1,000 nearly as well (Dec 31, 2026), so there is no case yet for a setting of our own. */
const GOALIE_PULL = 500;
/** One note, used wherever PWHL talent is explained. */
export const MISSES_NOTE = "PWHL expected goals count shots on goal only, because the feed has no misses; the NHL's count misses too. So don't compare the two leagues' numbers.";
/** Finishing on the NHL side's settings (src/nhl_elo/xg/finishing.py): 50 expected goals of average shooting, and each older season
 * counting 0.8 as much. On PWHL results that pull also fit the next season's goals best of 15 to 200 (235 player-seasons, Dec 31, 2026). */
const FINISH_PULL = 50, DECAY = 0.8;
/** Goalie talent and its standard error from goals allowed and expected: 100 × (1 − q), q = (pull + GA) ÷ (pull + xGA). */
export const talentOf = (ga: number, xga: number) => ({ rating: 100 * (1 - (GOALIE_PULL + ga) / (GOALIE_PULL + xga)), se: (100 * Math.sqrt(GOALIE_PULL + ga)) / (GOALIE_PULL + xga) });
/**
 * Ratings pulled toward average. Shooters: the NHL's finishing, goals per expected goal over every season up to `year` (null = now);
 * shots, goals and xg are `year`'s alone, or everything. Goalies, over one season or all of them: the
 * NHL's talent, goals saved per 100 expected goals: 100 × (1 − q), q = (pull + goals allowed) ÷ (pull + xGA).
 */
export function rate(d: Pwhl, kind: "skaters" | "goalies", year: number | null): PwhlPlayer[] {
  return d[kind].flatMap(({ by, box: _box, log: _log, reg: _reg, net: _net, ice: _ice, track: _track, ...p }) => {
    const sums = year == null ? Object.values(by) : by[year] ? [by[year]] : [];
    const [shots, goals, xg] = sums.reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], [0, 0, 0]);
    if (kind === "goalies" && !shots) return [];
    if (kind === "goalies") {
      return [{ ...p, shots, goals, xg, own: xg / (GOALIE_PULL + xg), ...talentOf(goals, xg) }];
    }
    const now = year ?? d.current_season, past = Object.entries(by).filter(([y]) => Number(y) <= now).map(([y, s]) => [DECAY ** (now - Number(y)), s] as const);
    const G = past.reduce((t, [w, s]) => t + w * s[1], 0), X = past.reduce((t, [w, s]) => t + w * s[2], 0);
    return [{ ...p, shots, goals, xg, own: X / (FINISH_PULL + X), rating: (FINISH_PULL + G) / (FINISH_PULL + X), se: Math.sqrt(FINISH_PULL + G) / (FINISH_PULL + X) }];
  });
}

