// Team ELO, odds and xG: types for the model's files (copied in as elo_*.csv) and the team xG summary with its
// margin. Plain TypeScript, no React, so a script (e.g. nightly posts on team results) can reuse it.

import { z } from "./confidence.ts";

/** elo_ratings.csv: one row per team, current ELO (the base) and record. The site shows it through loadTeamElo. */
export interface EloTeam {
  Rank: number; franchise: number; Team: string; Abbrev: string; Conference: string; Division: string;
  ELO: number; GP: number; W: number; L: number; OTL: number; PTS: number; GF: number; GA: number;
  "Start ELO": number; "Peak ELO": number; "Season +/-": number;
  /** Added by withUsual (lib/teamElo.ts): ELO above is then base + lineup, while Start / Peak / Season +/- stay the base's. */
  base?: number; lineup?: number | null; usualRaw?: number | null;
}

/** elo_team_games.csv: one row per team per game, with the ELO before and after. */
export interface EloTeamGame {
  Date: string; "Game Type": string; Team: string; ELO: number; Opponent: string; "Opp ELO": number; Side: string;
  "Win %": number; GF: number; GA: number; Result: string; "+/- ELO": number; "ELO Post Game": number; game_id: number;
  "+/- Result": number | null; "+/- xG": number | null;   // the two parts of "+/- ELO" (empty: rated without xG)
}

/** elo_simulation.csv: season simulation (10,000 runs) per team. Odds are 0–1. */
export interface SimTeam {
  Abbrev: string; Team: string; ELO: number; base?: number; lineup?: number | null; PTS: number; "Proj PTS": number; "PTS p10": number; "PTS p90": number;
  Playoffs: number; "Div Title": number; Presidents: number; "Round 2": number; "Conf Final": number;
  "Cup Final": number; "Stanley Cup": number; "R1 Opp": string; "R1 Opp %": number;
}

/** elo_predictions.csv: upcoming games with each side's win chance (percent). */
export interface EloPrediction {
  Date: string; "Game Type": string; Away: string; Home: string; "Away ELO": number; "Home ELO": number;
  "Away Win %": number; "Home Win %": number; game_id: number;
}

/** team_xg_<season>.csv: goals and flurry-adjusted xG per team per game. */
export interface TeamXgGame {
  game_id: number; team: string; opp: string; home: number; gf: number; ga: number; xgf: number; xga: number;
  gf_5v5: number; ga_5v5: number; xgf_5v5: number; xga_5v5: number;
  replay?: number | null;   // this side's share of replays of the game's shots
}

export interface XgShare { share: number | null; se: number | null; games: number; xgf: number; xga: number }

/** Fewer games than this: no game-to-game margin for a team's xG share (grey). */
export const MIN_TEAM_GAMES = 10;

/**
 * A team's share of the expected goals over its games, Σ xGF / Σ (xGF + xGA), with a standard error from
 * game-to-game variation (ratio estimator, as for players' on-ice rates).
 */
export function xgShare(rows: TeamXgGame[], fiveOnFive = true): XgShare {
  const f = rows.map((r) => (fiveOnFive ? r.xgf_5v5 : r.xgf) ?? 0);
  const a = rows.map((r) => (fiveOnFive ? r.xga_5v5 : r.xga) ?? 0);
  const n = rows.length;
  const F = f.reduce((s, x) => s + x, 0), A = a.reduce((s, x) => s + x, 0), T = F + A;
  if (!n || T <= 0) return { share: null, se: null, games: n, xgf: F, xga: A };
  const p = F / T;
  if (n < MIN_TEAM_GAMES) return { share: p, se: null, games: n, xgf: F, xga: A };
  const e = f.map((x, i) => (x - p * (x + a[i])) / T);
  const se = Math.sqrt((n / (n - 1)) * e.reduce((s, x) => s + x * x, 0));
  return { share: p, se, games: n, xgf: F, xga: A };
}

/** good / bad / even against 50%, at the reader's confidence level. */
export function shareVerdict(x: XgShare): "good" | "bad" | "even" {
  if (x.share == null || x.se == null) return "even";
  const d = x.share - 0.5;
  if (Math.abs(d) <= z() * x.se || Math.abs(d) < 0.0005) return "even";
  return d > 0 ? "good" : "bad";
}

/** Team name → tricode, from the ratings file (the ELO files use full names). */
export const codeByName = (teams: EloTeam[]) => new Map(teams.map((t) => [t.Team, t.Abbrev]));

const RESULT: Record<string, string> = { W: "W", L: "L", OTW: "W (OT)", OTL: "L (OT)", SOW: "W (SO)", SOL: "L (SO)" };
/** "OTW" → "W (OT)" etc. for tables. */
export const resultWord = (r: string) => RESULT[String(r).toUpperCase()] ?? r;
export const isWin = (r: string) => String(r).toUpperCase().endsWith("W");
