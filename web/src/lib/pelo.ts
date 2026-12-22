// pELO (player ELO): a player's share of his team's ELO rating, in ELO points per game.
//
// Team ratings are centred at 1500. Since 2025-26 the team model adds each game's lineup strength (goals per game
// against an average lineup) to the win chance on the log-odds scale with weight LINEUP_WEIGHT. One goal per game of
// lineup strength is therefore worth LINEUP_WEIGHT ÷ (ln 10 ÷ 400) ≈ 139 ELO points, and a player's pELO is his part
// of that lineup term:
//
//   goals above average this season = 5v5 Impact × 5v5 min/60 + PP Impact × PP min/60 + PK Impact × PK min/60
//                                      + (finishing − 1) × his ixG                                   (skaters)
//                                    = goals saved per 100 xG (talent) ÷ 100 × xG faced              (goalies)
//   pELO = goals above average per game × ELO_PER_GOAL
//
// An otherwise average team with him in place of an average player would rate about 1500 + his pELO. Its standard
// error combines the parts' standard errors as if independent. Plain TypeScript, no React (the posts reuse it).

import type { RatingRow } from "../data.ts";

/** config/methods/v2.toml [lineup] weight: log-odds per goal per game of lineup edge. */
export const LINEUP_WEIGHT = 0.8;
/** ELO points per goal per game (≈ 139). */
export const ELO_PER_GOAL = LINEUP_WEIGHT / (Math.LN10 / 400);

export interface Pelo {
  /** ELO points per game, and its standard error (null when a part has no SE: last season's estimate carried over). */
  pelo: number; se: number | null;
  /** Goals above average this season, and its standard error. */
  goals: number; goalsSe: number | null;
  /** Games that goals are divided by to give the per-game figure (skaters: a blend when some games lack a shift chart). */
  games: number;
  /** Goals this season from each part. */
  parts: { ev: number; pp: number; pk: number; fin: number; gk: number };
}

type SkaterSeason = { gp: number; gp_shifts?: number | null; ixg?: number | null };
type GoalieSeason = { gp: number; xga_faced?: number | null; xga_scale?: number | null };

const sq = (x: number) => x * x;

export function skaterPelo(s: SkaterSeason, r: RatingRow | null | undefined): Pelo | null {
  if (!r || !s.gp) return null;
  const shiftGames = s.gp_shifts || s.gp;
  const part = (v: number | null, minutes: number | null) => (v ?? 0) * (minutes ?? 0) / 60;
  const ev = part(r.ev_net, r.ev_toi), pp = part(r.pp, r.pp_toi), pk = part(r.pk, r.pk_toi);
  const fin = ((r.fin ?? 1) - 1) * (s.ixg ?? 0);
  // per-game variances: on-ice parts over games with a shift chart, finishing over all games
  const v = (se: number | null, minutes: number | null, value: number | null) =>
    value == null || !minutes ? 0 : se == null ? NaN : sq((se * minutes) / 60 / shiftGames);
  const varPg = v(r.ev_net_se, r.ev_toi, r.ev_net) + v(r.pp_se, r.pp_toi, r.pp) + v(r.pk_se, r.pk_toi, r.pk)
    + (r.fin == null ? 0 : r.fin_sd == null ? NaN : sq((r.fin_sd * (s.ixg ?? 0)) / s.gp));
  const perGame = (ev + pp + pk) / shiftGames + fin / s.gp;
  const sePg = Number.isNaN(varPg) ? null : Math.sqrt(varPg);
  return {
    pelo: perGame * ELO_PER_GOAL, se: sePg == null ? null : sePg * ELO_PER_GOAL,
    goals: ev + pp + pk + fin, goalsSe: sePg == null ? null : sePg * s.gp,
    // on-ice parts divide by games with a shift chart, finishing by all games: show the divisor that makes the sum exact
    games: perGame ? (ev + pp + pk + fin) / perGame : s.gp,
    parts: { ev, pp, pk, fin, gk: 0 },
  };
}

export function goaliePelo(g: GoalieSeason, r: RatingRow | null | undefined): Pelo | null {
  if (!r || !g.gp || r.gk_saved_per100 == null) return null;
  const xga = (g.xga_faced ?? 0) / (g.xga_scale || 1);   // the ratings and the lineup term use the unscaled xG
  const goals = (r.gk_saved_per100 / 100) * xga;
  const goalsSe = r.gk_q_sd == null ? null : r.gk_q_sd * xga;
  return {
    pelo: (goals / g.gp) * ELO_PER_GOAL, se: goalsSe == null ? null : (goalsSe / g.gp) * ELO_PER_GOAL,
    goals, goalsSe, games: g.gp, parts: { ev: 0, pp: 0, pk: 0, fin: 0, gk: goals },
  };
}

export const PELO_HELP =
  "pELO (player ELO) is a player's share of his team's ELO rating, in ELO points per game. Team ratings are centred at " +
  "1500, so an otherwise average team with him in place of an average player would rate about 1500 + his pELO. It adds " +
  "up his 5v5, power-play and penalty-kill Impact times his ice time, plus his finishing (goalies: goals saved above " +
  "average), and converts goals to ELO points with the team model's own lineup weight: 1 goal per game ≈ 139 points. " +
  "Blue or red only when its range at the chosen confidence level excludes 0.";

/** What a goalie's talent number is, and why it can disagree with this season's GSAx. */
export const TALENT_HELP =
  "Talent is our estimate of his true goaltending skill: goals saved per 100 expected goals faced, compared with an " +
  "average goalie. It pools every season since 2021-22 and is pulled toward average until there's enough evidence, " +
  "because a single season of saves is mostly luck. GSAx is different: it's what actually happened, this season only, " +
  "luck included. So a goalie can have a positive GSAx this season and a negative talent (or the reverse) when his " +
  "earlier seasons point the other way. +5 = about 5 fewer goals than an average goalie on 100 expected goals of shots.";
