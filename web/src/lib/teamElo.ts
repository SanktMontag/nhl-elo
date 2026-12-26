// The team ELO the site shows: the model's team rating (the "base") plus what the team's usual lineup adds.
//
// Since 2025-26 the base holds only what the players' ratings don't explain, so on its own it isn't how strong the team is.
// The usual lineup is who dressed in the last 30 games this season, all valued at today's ratings (output/xg/usual_lineup.csv,
// goals per game), against the league's average so 1500 stays average. Display only: win chances use each game's own lineup.
// Plain TypeScript, no React (the post cards and page descriptions reuse it).

import { ELO_PER_GOAL } from "./pelo.ts";

/** The window behind usual_lineup.csv (src/nhl_elo/xg/lineup.py USUAL_GAMES). */
export const USUAL_GAMES = 30;

/** usual_lineup.csv: one row per team with a game this season. */
export interface UsualLineup { team: string; season: number; games: number; skaters: number; gk: number; total: number }

/** What withUsual adds to a row. `lineup` is null when there is no usual lineup yet, and then ELO is the base alone. */
export interface FullElo {
  ELO: number; base: number;
  /** ELO points the usual lineup adds, against the league's average usual lineup. */
  lineup: number | null;
  /** The same lineup against an average one, in ELO points: the scale of a game's own lineup figure (predictions.csv). */
  usualRaw: number | null;
}

/**
 * Rows with an ELO (elo_ratings.csv, elo_simulation.csv) with the usual lineup added, ranked again where they carry a Rank.
 * Until every team in `rows` has played this season the base is kept for all of them, so teams are always on one footing.
 */
export function withUsual<T extends { Abbrev: string; ELO: number }>(rows: T[], usual: UsualLineup[]): (T & FullElo)[] {
  const by = new Map(usual.map((u) => [u.team, u.total * ELO_PER_GOAL]));
  if (!rows.length || !rows.every((r) => Number.isFinite(by.get(r.Abbrev)))) return rows.map((r) => ({ ...r, base: r.ELO, lineup: null, usualRaw: null }));
  const mean = rows.reduce((s, r) => s + by.get(r.Abbrev)!, 0) / rows.length;
  const out = rows.map((r) => {
    const raw = by.get(r.Abbrev)!, lineup = Math.round(raw - mean);
    return { ...r, ELO: r.ELO + lineup, base: r.ELO, lineup, usualRaw: raw };
  });
  if (!("Rank" in rows[0])) return out;
  return out.sort((a, b) => b.ELO - a.ELO || b.base - a.base).map((r, i) => ({ ...r, Rank: i + 1 }));
}

/** What the number means, for tooltips and column guides. */
export const ELO_HELP =
  "How strong a team is with its usual lineup. 1500 is average; a 100-point edge makes a team about a 64% favourite on neutral ice. " +
  "It has two parts: the team base, which moves after every game, and what the usual lineup (who dressed in the last 30 games) adds, " +
  "from our player ratings.";
