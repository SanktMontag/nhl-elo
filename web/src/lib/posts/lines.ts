// Who played with whom: a team's forward lines and defence pairs from one game's shift chart, plus the centre of each
// line from recent faceoffs. Plain TypeScript with no network: scripts/posts/rosterShapeData.ts fetches the NHL's
// shift chart and play-by-play and hands them over as a GameSheet.
//
// Method (tested against the Kraken's and Penguins' own published lineups, Dec 17 2026):
//  - groups: the split of forwards into threes and defencemen into twos that maximises shared 5v5 ice time (exact search);
//  - order: the coach's order is who takes the ice first each period (the opening line goes at 0:00), ranked per period and
//    averaged. Ice-time order is NOT used: penalty kills and a trailing score move minutes around (a Kraken line with the
//    more PK time out-played the first line);
//  - centre: the player who takes most of a line's faceoffs over the last games, recent games counting more, and only if he
//    clearly dominates. Otherwise null (shown as "F"): faceoffs can't tell a winger who takes draws from a centre.

export const GAME_SECONDS = 3600;   // regulation only

export interface GameSheet {
  /** Seconds on the ice in regulation, by player (1 = on). */
  on: Map<number, Uint8Array>;
  /** 1 where the team was at 5v5 with both goalies in. */
  even: Uint8Array;
  /** Start of each player's first shift in each period (seconds into the period). */
  first: Map<number, Record<number, number>>;
  /** Listed position (C, L, R, D) by player. */
  pos: Map<number, string>;
}
export interface Line { ids: number[]; c: number | null }
export interface Lines { lines: Line[]; pairs: { ids: number[] }[] }

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Every split of `ids` into groups of `size` (the leftovers form a short last group), best by total shared ice time. */
export function bestSplit(ids: number[], size: number, shared: (a: number, b: number) => number): number[][] {
  const memo = new Map<string, number>();
  const overlap = (a: number, b: number) => {
    const k = a < b ? `${a}|${b}` : `${b}|${a}`;
    let v = memo.get(k);
    if (v === undefined) { v = shared(a, b); memo.set(k, v); }
    return v;
  };
  const score = (g: number[]) => { let s = 0; for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) s += overlap(g[i], g[j]); return s; };
  const choose = (arr: number[], k: number, from = 0, cur: number[] = []): number[][] =>
    k === 0 ? [cur] : arr.slice(from).flatMap((x, i) => choose(arr, k - 1, from + i + 1, [...cur, x]));
  let top = { s: -1, parts: [] as number[][] };
  const walk = (rest: number[], parts: number[][], s: number) => {
    if (rest.length < size) {
      if (s > top.s) top = { s, parts: [...parts, ...(rest.length ? [rest] : [])] };
      return;
    }
    const [first, ...others] = rest;
    for (const mates of choose(others, size - 1)) {
      const g = [first, ...mates];
      walk(others.filter((x) => !mates.includes(x)), [...parts, g], s + score(g));
    }
  };
  walk(ids, [], 0);
  return top.parts;
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const v = [...xs].sort((a, b) => a - b), m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

/** Groups in the coach's order: rank each group by how soon it first takes the ice in each period, average the ranks
 *  (a period a group never played doesn't count), ties by 5v5 minutes. */
export function orderGroups(groups: number[][], sheet: GameSheet, minutes: Map<number, number>): number[][] {
  const ranks: number[][] = groups.map(() => []);
  for (const p of [1, 2, 3]) {
    groups.map((g, i) => [median(g.map((id) => sheet.first.get(id)?.[p]).filter((x): x is number => x != null)), i] as const)
      .filter((x): x is readonly [number, number] => x[0] != null)
      .sort((a, b) => a[0] - b[0])
      .forEach(([, i], r) => ranks[i].push(r));
  }
  const mean = (g: number[]) => sum(g.map((id) => minutes.get(id) ?? 0)) / g.length;
  return groups
    .map((g, i) => ({ g, k: ranks[i].length ? sum(ranks[i]) / ranks[i].length : 9, m: -mean(g) }))
    .sort((a, b) => a.k - b.k || a.m - b.m)
    .map((x) => x.g);
}

/** Recency-weighted faceoffs: sum over the last games of draws × DECAY^(games back), newest first. */
export const FO_DECAY = 0.5;
export function weightedFaceoffs(perGame: Map<number, number>[]): Map<number, number> {
  const out = new Map<number, number>();
  perGame.forEach((g, i) => { for (const [id, n] of g) out.set(id, (out.get(id) ?? 0) + n * FO_DECAY ** i); });
  return out;
}

/** The centre: most of the line's weighted draws, at least MIN_FO of them and MIN_SHARE of the line's; otherwise null. */
export const MIN_FO = 4, MIN_SHARE = 0.6;
export function pickCentre(ids: number[], fo: Map<number, number>): number | null {
  const w = ids.map((id) => [id, fo.get(id) ?? 0] as const).sort((a, b) => b[1] - a[1]);
  const total = sum(w.map((x) => x[1]));
  return w[0][1] >= MIN_FO && w[0][1] / total >= MIN_SHARE ? w[0][0] : null;
}

/** The lines and pairs a team used in one game. */
export function linesFromSheet(sheet: GameSheet, fo: Map<number, number>): Lines {
  const minutes = new Map<number, number>();
  for (const [id, a] of sheet.on) { let n = 0; for (let t = 0; t < GAME_SECONDS; t++) if (a[t] && sheet.even[t]) n++; minutes.set(id, n); }
  const shared = (a: number, b: number) => {
    const x = sheet.on.get(a)!, y = sheet.on.get(b)!;
    let n = 0;
    for (let t = 0; t < GAME_SECONDS; t++) if (x[t] && y[t] && sheet.even[t]) n++;
    return n;
  };
  const byMin = (a: number, b: number) => (minutes.get(b) ?? 0) - (minutes.get(a) ?? 0);
  const ids = [...sheet.on.keys()];
  const F = ids.filter((id) => ["C", "L", "R"].includes(sheet.pos.get(id) ?? "")).sort(byMin);
  const D = ids.filter((id) => sheet.pos.get(id) === "D").sort(byMin);
  return {
    lines: orderGroups(bestSplit(F, 3, shared), sheet, minutes).map((ids) => ({ ids, c: pickCentre(ids, fo) })),
    pairs: orderGroups(bestSplit(D, 2, shared), sheet, minutes).map((ids) => ({ ids })),
  };
}
