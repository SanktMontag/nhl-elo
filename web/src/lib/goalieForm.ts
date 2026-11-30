// Goalie "form": rolling N-game goals saved above expected, and how often luck alone produces runs like his.
//
// Tested 2026-11-30 (see How the model works): a goalie's last 5–20 games don't predict his next game beyond his
// talent, so a hot or cold run is shown against what an average goalie facing the same shots would produce by
// chance. Plain TypeScript, no React (the posts reuse it).

export interface FormGame { date: string; ga: number; xga: number }

export interface RollingPoint { end: number; start: number; gsax: number; xga: number }

/** GSAx over each window of n consecutive games (windows ending at game n−1 onward). */
export function rolling(games: FormGame[], n = 10): RollingPoint[] {
  const out: RollingPoint[] = [];
  let ga = 0, xga = 0;
  games.forEach((g, i) => {
    ga += g.ga; xga += g.xga;
    if (i >= n) { ga -= games[i - n].ga; xga -= games[i - n].xga; }
    if (i >= n - 1) out.push({ end: i, start: i - n + 1, gsax: xga - ga, xga });
  });
  return out;
}

/** Small seeded generator (mulberry32), so the same games always give the same percentage. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function poisson(lambda: number, r: () => number): number {
  const L = Math.exp(-lambda);
  let k = 0, p = 1;
  do { k++; p *= r(); } while (p > L);
  return k - 1;
}

export interface RunLuck {
  best: RollingPoint; worst: RollingPoint;
  /** Share of simulated average goalies (same shots, same games) whose best run is at least as good as his best,
   *  and whose worst run is at least as bad as his worst, anywhere in the season. */
  pBest: number; pWorst: number;
}

/**
 * How unusual his best and worst n-game runs are for an average goalie facing exactly the same expected goals game by
 * game. Comparing his *best* run with the *best* run of each simulated season accounts for picking the best stretch
 * out of many, which a single window's margin wouldn't.
 */
export function runLuck(games: FormGame[], n = 10, sims = 4000): RunLuck | null {
  const roll = rolling(games, n);
  if (!roll.length) return null;
  const best = roll.reduce((a, b) => (b.gsax > a.gsax ? b : a));
  const worst = roll.reduce((a, b) => (b.gsax < a.gsax ? b : a));
  const r = rng(games.length * 7919 + Math.round(best.gsax * 1000));
  let atLeastBest = 0, atLeastWorst = 0;
  const sim = games.map((g) => ({ ...g }));
  for (let s = 0; s < sims; s++) {
    for (const g of sim) g.ga = poisson(g.xga, r);
    const rr = rolling(sim, n);
    let hi = -Infinity, lo = Infinity;
    for (const p of rr) { if (p.gsax > hi) hi = p.gsax; if (p.gsax < lo) lo = p.gsax; }
    if (hi >= best.gsax - 1e-9) atLeastBest++;
    if (lo <= worst.gsax + 1e-9) atLeastWorst++;
  }
  return { best, worst, pBest: atLeastBest / sims, pWorst: atLeastWorst / sims };
}

/** "about 1 in 3", "about 1 in 20", "under 1 in 100" */
export function oneIn(p: number): string {
  if (p < 0.01) return "under 1 in 100";
  if (p >= 0.5) return `about ${Math.round(p * 100)}% of the time`;
  return `about 1 in ${Math.round(1 / p)}`;
}

export interface LeagueRuns {
  /** Median (over simulations) of the league's best and worst last-n GSAx if every goalie were average. */
  typicalBest: number; typicalWorst: number;
  /** Share of simulated weeks whose league-best run is at least `best` / league-worst at most `worst`. */
  pBest: number; pWorst: number;
}

/**
 * The league-wide check for "who's hottest right now": with dozens of goalies, someone always has a hot last-n games.
 * Each goalie's current window is redrawn as an average goalie facing the same expected goals; the best and worst
 * across the league are compared with the real ones.
 */
export function leagueRuns(windows: { xga: number }[], best: number, worst: number, sims = 3000): LeagueRuns | null {
  if (!windows.length) return null;
  const r = rng(windows.length * 104729 + Math.round(best * 1000));
  const hi: number[] = [], lo: number[] = [];
  let atLeastBest = 0, atMostWorst = 0;
  for (let s = 0; s < sims; s++) {
    let mx = -Infinity, mn = Infinity;
    for (const w of windows) { const g = w.xga - poisson(w.xga, r); if (g > mx) mx = g; if (g < mn) mn = g; }
    hi.push(mx); lo.push(mn);
    if (mx >= best - 1e-9) atLeastBest++;
    if (mn <= worst + 1e-9) atMostWorst++;
  }
  const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
  return { typicalBest: med(hi), typicalWorst: med(lo), pBest: atLeastBest / sims, pWorst: atMostWorst / sims };
}
