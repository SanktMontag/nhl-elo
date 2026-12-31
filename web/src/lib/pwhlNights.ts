// PWHL player-games in the NHL's GameRow shape (output/pwhl/nights.json), and the two NHL post-game cards built from them.
// No browser imports: the card script uses it too.
import type { GameRow, RatingRow } from "../data.ts";
import type { Pwhl, PwhlDetail, PwhlGame } from "./pwhl.ts";
import { rate, shareCall } from "./pwhlRate.ts";
import { gameVerdict, type RecordVsPlay } from "./overview.ts";
import { breakdown, type Breakdown, type Tuning } from "./posts/breakdown.ts";
import type { TeamGame } from "./posts/teamGame.ts";
import type { StpRow, StRow } from "./specialTeams.ts";

export interface PwhlNights { cols: string[]; rows: (string | number | null)[][]; st: StRow[]; stp: StpRow[] }
export interface Nights { rows: GameRow[]; st: StRow[]; stp: StpRow[] }
export const unpack = (n: PwhlNights): Nights => ({ st: n.st, stp: n.stp, rows: n.rows.map((r) => ({
  has_shifts: 1, ...Object.fromEntries(n.cols.map((c, i) => [c, r[i]])) } as unknown as GameRow)).map((r) => (r.pos === "G" ? { ...r, gsax: (r.xga_faced ?? 0) - (r.ga ?? 0) } : r)) });

/**
 * A PWHL skater's usual range. spread2: the league's pooled variance in 2023-26 (0.65, 0.59, 0.76). widen: shifts put the wrong
 * skater on the ice about one time in ten, which would flip about 3 in 10 coloured calls at the NHL's width; at 1.35 times
 * the width about 1 in 8 would flip (1 in 6 in the rinks with the roughest shifts), and about 4% of nights are coloured.
 */
export const PWHL_TUNING: Tuning = { spread2: 0.675, widen: 1.35, outside: 0.04 };

/** Goalie talent as the breakdown reads it. */
const ratings = (d: Pwhl) => rate(d, "goalies", null).map((r) => ({ player_id: r.id, gk_saved_per100: r.rating }) as RatingRow);
export function pwhlBreakdown(d: Pwhl, n: Nights, g: PwhlGame, team: string, z: number, level: number): Breakdown {
  const home = g.home === team;
  return breakdown({ gameId: g.id, team, opp: home ? g.away : g.home, home, date: g.date, gf: home ? g.home_goals : g.away_goals, ga: home ? g.away_goals : g.home_goals,
    extra: g.extra ?? "", rows: n.rows, ratings: ratings(d), z, level, st: n.st, stp: n.stp, tuning: PWHL_TUNING });
}

export function pwhlTeamGame(d: Pwhl, x: PwhlDetail, g: PwhlGame, team: string): TeamGame {
  const home = g.home === team, t = d.teams.find((q) => q.code === team)!, won = home === g.home_goals > g.away_goals;
  const last = (s: string) => s.split(" ").slice(1).join(" ") || s;
  const xgf = home ? g.home_xg : g.away_xg, xga = home ? g.away_xg : g.home_xg;
  // the record counts games through a night, not the day it was made: the feed can be a day behind
  const odds = (d.odds_history ?? []).filter((h) => h.odds[team] != null), before = [...odds].reverse().find((h) => h.through < g.date), after = odds.find((h) => h.through >= g.date);
  const share = t.share != null && d.xg_season === d.current_season ? t.share : null;
  return {
    id: g.id, date: g.date, team, teamName: t.name, opp: home ? g.away : g.home, home, gf: home ? g.home_goals : g.away_goals, ga: home ? g.away_goals : g.home_goals,
    extra: g.extra ?? "", won, chance: home ? g.home_chance : 1 - g.home_chance, xgf, xga, xgf5: null, xga5: null,
    verdict: gameVerdict(won ? xgf : xga, won ? xga : xgf), scorers: x.goals.filter((s) => s.team === team).map((s) => last(s.name)),
    shots: x.shots.map((s) => ({ team: s.team, t: s.t, goal: !!s.goal, xg: s.xg, name: last(s.name), pp: !!s.goal && s.st === "PP" })).sort((a, b) => a.t - b.t),
    record: (t.seasons[d.current_season]?.record ?? []).join("–"), shareWord: "xG share",
    play: share == null ? null : { code: team, verdict: shareCall(share, t.se!, t.gp), xg: { share } } as unknown as RecordVsPlay,
    playoffs: after?.odds[team] ?? null, playoffsBefore: after ? before?.odds[team] ?? null : null, playoffsSince: before?.date ?? null, playoffsDates: null,
  };
}

/** The NHL cards' and panels' words for a man, for a woman. */
export const hers = (s: string) => s.replace(/\bhis\b/g, "her").replace(/\bhim\b/g, "her").replace(/\bhe\b/g, "she").replace(/\bHis\b/g, "Her");
