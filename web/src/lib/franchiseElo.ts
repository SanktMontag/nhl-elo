// Game-by-game ELO history of one franchise (file `elo_franchise_<id>.csv`, written by scripts/copy-data.mjs):
// one row per game since 2005-06 with the rating before and after it. Pure helpers for the Franchise history chart:
// seasons, playoff series, season tags, and the all-time high and low.

export interface FGame {
  date: string; game_id: number; po: number; opp: string; side: "H" | "A"; gf: number; ga: number; res: string; pre: number; post: number;
}

export interface Series { round: number; opp: string; w: number; l: number; done: boolean }

export interface FSeason {
  key: number;            // 20222023, as in elo_history.csv
  label: string;          // "2022-23"
  first: number; last: number;   // indexes into the franchise's games
  series: Series[];
  tag: string;            // "C" won the Cup, "F" lost the Final, "3" / "2" / "1" lost in that round, "Q" lost the qualifier, "" none
  hi: number; lo: number; // indexes of the season's highest and lowest rating after a game (first time reached)
}

export const seasonKey = (gameId: number) => { const y = Math.floor(gameId / 1e6); return y * 10000 + y + 1; };
export const seasonName = (key: number) => `${Math.floor(key / 10000)}-${String(key % 10000).slice(2)}`;
/** Playoff round from the game id (2022030411 → 4); 0 is the 2020 qualifying round. */
const roundOf = (gameId: number) => Math.floor(gameId / 100) % 100;

export const roundName = (r: number) => (r === 0 ? "the qualifying round" : r === 4 ? "the Cup Final" : `round ${r}`);

const RES: Record<string, string> = { W: "win", OTW: "overtime win", SOW: "shootout win", L: "loss", OTL: "overtime loss", SOL: "shootout loss" };
/** "4–1 win at Arizona Coyotes" */
export const gamePhrase = (g: FGame) => `${g.gf}–${g.ga} ${RES[g.res] ?? g.res} ${g.side === "A" ? "at" : "vs"} ${g.opp}`;
/** "a 4–1 win at …" / "an 8–1 win at …" */
export const gamePhraseA = (g: FGame) => `${/^(8|11|18)\D/.test(`${g.gf}–`) ? "an" : "a"} ${gamePhrase(g)}`;

const isWin = (res: string) => res === "W" || res === "OTW" || res === "SOW";

export function buildSeasons(games: FGame[]): FSeason[] {
  const out: FSeason[] = [];
  games.forEach((g, i) => {
    const key = seasonKey(g.game_id);
    let s = out[out.length - 1];
    if (!s || s.key !== key) {
      s = { key, label: seasonName(key), first: i, last: i, series: [], tag: "", hi: i, lo: i };
      out.push(s);
    }
    s.last = i;
    if (g.post > games[s.hi].post) s.hi = i;
    if (g.post < games[s.lo].post) s.lo = i;
    if (g.po) {
      const round = roundOf(g.game_id);
      let se = s.series.find((x) => x.round === round && x.opp === g.opp);
      if (!se) { se = { round, opp: g.opp, w: 0, l: 0, done: false }; s.series.push(se); }
      if (isWin(g.res)) se.w++; else se.l++;
    }
  });
  for (const s of out) {
    s.series.sort((a, b) => a.round - b.round);
    for (const se of s.series) se.done = Math.max(se.w, se.l) >= (se.round === 0 ? 3 : 4);
    const last = s.series[s.series.length - 1];
    if (last?.done) s.tag = last.round === 4 ? (last.w > last.l ? "C" : "F") : last.w > last.l ? "" : last.round === 0 ? "Q" : String(last.round);
  }
  return out;
}

/** "won round 1 vs Boston Bruins 4–3, lost round 2 to Toronto Maple Leafs 1–4" */
export function playoffText(s: FSeason): string {
  const parts = s.series.map((x) => {
    if (!x.done) return `playing ${roundName(x.round)} vs ${x.opp} (${x.w}–${x.l})`;
    return x.w > x.l ? `won ${roundName(x.round)} vs ${x.opp} ${x.w}–${x.l}` : `lost ${roundName(x.round)} to ${x.opp} ${x.w}–${x.l}`;
  });
  const text = parts.join(", ");
  const champ = s.tag === "C" ? "Cup champions. " : "";
  return champ + text.charAt(0).toUpperCase() + text.slice(1);
}

/** The game after which the rating was highest (or lowest): the first such game, and how many games tie it. */
export function extreme(games: FGame[], kind: "hi" | "lo"): { i: number; ties: number } {
  let best = 0;
  games.forEach((g, i) => { if (kind === "hi" ? g.post > games[best].post : g.post < games[best].post) best = i; });
  return { i: best, ties: games.filter((g) => g.post === games[best].post).length };
}

/** Index of the game closest in time to `t` (ms), games sorted by date. */
export function nearestGame(times: number[], t: number): number {
  let lo = 0, hi = times.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (times[m] <= t) lo = m; else hi = m; }
  return Math.abs(times[lo] - t) <= Math.abs(times[hi] - t) ? lo : hi;
}

/** First index whose time is >= t (times sorted ascending). */
export function lowerBound(times: number[], t: number): number {
  let lo = 0, hi = times.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (times[m] < t) lo = m + 1; else hi = m; }
  return lo;
}
