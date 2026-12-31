// PWHL team numbers for previews: per-game averages with ranges, who has been in net, who creates most. No browser imports.
import type { Pwhl, PwhlGame } from "./pwhl.ts";
import { teamMargin } from "./pwhlRate.ts";
import { creation, type Creation } from "./pwhlSkaters.ts";

export type Upcoming = Pwhl["schedule"][number];
/** Address of a game that hasn't been played: the feed gives future games no number. */
export const upcomingId = (g: { date: string; away: string; home: string }) => `${g.date}-${g.away}-${g.home}`;
/** The scheduled game, or the finished one once it has been played, behind such an address. */
export function findUpcoming(d: Pwhl, id: string): { next?: Upcoming; played?: PwhlGame } {
  const m = /^(\d{4}-\d{2}-\d{2})-([A-Z]+)-([A-Z]+)$/.exec(id.toUpperCase());
  if (!m) return {};
  const same = (g: { date: string; away: string; home: string }) => g.date === m[1] && g.away === m[2] && g.home === m[3];
  return { next: d.schedule.find(same), played: d.games.find(same) };
}

export interface MatchupRow { label: string; v: number | null; m: number | null; league: number; better: "higher" | "lower" }
const ROWS = [
  { label: "xG for", key: "xgf", better: "higher" }, { label: "xG against", key: "xga", better: "lower" },
  { label: "Goals for", key: "gf", better: "higher" }, { label: "Goals against", key: "ga", better: "lower" },
] as const;
const lines = (games: PwhlGame[], code?: string) => games.filter((g) => g.regular).flatMap((g) => [
  { team: g.home, xgf: g.home_xg, xga: g.away_xg, gf: g.home_goals, ga: g.away_goals },
  { team: g.away, xgf: g.away_xg, xga: g.home_xg, gf: g.away_goals, ga: g.home_goals },
]).filter((l) => !code || l.team === code);

/** This season's per-game averages, all situations, each with its range (from `min_games` games, as for xG share). */
export function matchup(d: Pwhl, code: string): MatchupRow[] {
  const mine = lines(d.games, code), all = lines(d.games), n = mine.length;
  return ROWS.map(({ label, key, better }) => {
    const mean = (xs: typeof mine) => xs.reduce((t, x) => t + x[key], 0) / (xs.length || 1), v = mean(mine);
    const se = n >= d.min_games ? Math.sqrt(mine.reduce((t, x) => t + (x[key] - v) ** 2, 0) / (n - 1) / n) : null;
    return { label, better, league: mean(all), v: n ? v : null, m: se == null ? null : teamMargin(se, n) };
  });
}

/** Who played the most minutes in net in each of the team's last few games, newest first. */
export function inNet(d: Pwhl, code: string, n = 3): { game: PwhlGame; id: number; name: string; faced: number }[] {
  return d.games.filter((g) => g.home === code || g.away === code).slice(0, n).flatMap((game) => {
    const who = d.goalies.filter((p) => p.team === code).flatMap((p) => p.log.filter((l) => l[0] === game.id).map((l) => ({ p, l }))).sort((a, b) => b.l[3] - a.l[3])[0];
    return who ? [{ game, id: who.p.id, name: who.p.name, faced: who.l[4] }] : [];
  });
}

/** The team's skaters furthest above average for their position by ixG/60, among those who played its last game. */
export function creators(d: Pwhl, code: string, n = 3): { id: number; name: string; c: Creation }[] {
  const made = creation(d), last = d.games.find((g) => g.home === code || g.away === code)?.id;
  return d.skaters.filter((p) => p.team === code && p.log.some((l) => l[0] === last)).flatMap((p) => { const c = made.get(p.id); return c && Number.isFinite(c.m) ? [{ id: p.id, name: p.name, c }] : []; })
    .sort((a, b) => b.c.v - b.c.avg - (a.c.v - a.c.avg)).slice(0, n);
}

/** "4-1-0-2": regulation wins, overtime wins, overtime losses, regulation losses. */
export const record = (d: Pwhl, code: string) => (d.teams.find((t) => t.code === code)?.seasons[d.current_season]?.record ?? [0, 0, 0, 0]).join("-");
