// PWHL ratings maths, with no browser imports so the card script can use it too.
import { z } from "./confidence.ts";
import type { Pwhl, PwhlPlayer } from "./pwhl.ts";

export type Verdict = "good" | "even" | "bad";
/** Blue or red only when the range at the reader's confidence level excludes average (0). */
export const call = (v: number, se: number): Verdict => (Math.abs(v) <= z() * se ? "even" : v > 0 ? "good" : "bad");
/** Ratings over one season, or all of them: goals above (goalies: saved above) expected per 100 shots, pulled toward average. */
export function rate(d: Pwhl, kind: "skaters" | "goalies", year: number | null): PwhlPlayer[] {
  const { mean, spread } = d.prior[kind], sign = kind === "goalies" ? -1 : 1;
  return d[kind].flatMap(({ by, box: _box, log: _log, ...p }) => {
    const sums = year == null ? Object.values(by) : by[year] ? [by[year]] : [];
    const [shots, goals, xg, v] = sums.reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3]], [0, 0, 0, 0]);
    if (!shots) return [];
    const variance = v / shots ** 2, own = spread / (spread + variance);
    return [{ ...p, shots, goals, xg, own, rating: 100 * own * ((sign * (goals - xg)) / shots - mean),
      se: 100 * Math.sqrt((spread * variance) / (spread + variance)) }];
  });
}

