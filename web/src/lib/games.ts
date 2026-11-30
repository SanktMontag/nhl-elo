// Per-game player rows (games_<season>_<TEAM>.csv): splits by team and recent form. Plain TypeScript, no React,
// so a script (e.g. "last night" posts) can use the same sums as the site.

import type { GameRow } from "../data";

export interface Split {
  team: string;
  first: string; last: string;           // dates
  gp: number; toi: number;               // minutes, all situations
  g: number; ixg: number; isog: number;
  shiftGames: number; toi5: number;      // games with a shift chart and their 5v5 minutes
  xgf: number; xga: number; gf: number; ga: number;   // on-ice 5v5, shift-chart games only
  xgf60: number | null; xga60: number | null; xgfPct: number | null;
  /** His team's 5v5 xG share in the same games with him on the bench, and his on-ice share minus it. */
  offPct: number | null; relPct: number | null;
}

/** Sums a set of games (one player) into a line, on-ice numbers from shift-chart games only. */
export function sumGames(rows: GameRow[], team = ""): Split {
  const n = (v: number | null | undefined) => (v == null || Number.isNaN(v) ? 0 : v);
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const sh = sorted.filter((r) => r.has_shifts && n(r.toi_5v5) > 0);
  const toi5 = sh.reduce((s, r) => s + n(r.toi_5v5), 0);
  const xgf = sh.reduce((s, r) => s + n(r.oi_xgf_5v5), 0);
  const xga = sh.reduce((s, r) => s + n(r.oi_xga_5v5), 0);
  const offF = sh.reduce((s, r) => s + n(r.team_xgf_5v5) - n(r.oi_xgf_5v5), 0);
  const offA = sh.reduce((s, r) => s + n(r.team_xga_5v5) - n(r.oi_xga_5v5), 0);
  const xgfPct = xgf + xga > 0 ? xgf / (xgf + xga) : null;
  const offPct = offF + offA > 0 ? offF / (offF + offA) : null;
  return {
    team, first: sorted[0]?.date ?? "", last: sorted[sorted.length - 1]?.date ?? "",
    gp: sorted.length, toi: sorted.reduce((s, r) => s + n(r.toi), 0),
    g: sorted.reduce((s, r) => s + n(r.g), 0), ixg: sorted.reduce((s, r) => s + n(r.ixg), 0),
    isog: sorted.reduce((s, r) => s + n(r.isog), 0),
    shiftGames: sh.length, toi5, xgf, xga,
    gf: sh.reduce((s, r) => s + n(r.oi_gf_5v5), 0), ga: sh.reduce((s, r) => s + n(r.oi_ga_5v5), 0),
    xgf60: toi5 > 0 ? (60 * xgf) / toi5 : null, xga60: toi5 > 0 ? (60 * xga) / toi5 : null,
    xgfPct, offPct, relPct: xgfPct != null && offPct != null ? xgfPct - offPct : null,
  };
}

/** One line per team he played for, in the order he played for them (the before / after of a trade). */
export function splitByTeam(rows: GameRow[]): Split[] {
  const order: string[] = [];
  const by = new Map<string, GameRow[]>();
  for (const r of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
    if (!by.has(r.team)) { by.set(r.team, []); order.push(r.team); }
    by.get(r.team)!.push(r);
  }
  return order.map((t) => sumGames(by.get(t)!, t));
}

/** His most recent `n` games, newest first. */
export const lastGames = (rows: GameRow[], n = 10): GameRow[] =>
  [...rows].sort((a, b) => b.date.localeCompare(a.date) || b.game_id - a.game_id).slice(0, n);

/** The team files a player's games are in: one per team listed in his season line ("SEA/NSH"). */
export const gameFiles = (season: string | number, teams: string) =>
  String(teams).split("/").filter(Boolean).map((t) => `games_${season}_${t}.csv`);
