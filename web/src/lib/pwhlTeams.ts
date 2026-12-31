// PWHL team numbers for previews: per-game averages with ranges, who has been in net, who creates most. No browser imports.
import type { Pwhl, PwhlGame, PwhlTeam } from "./pwhl.ts";
import { shareCall, teamMargin } from "./pwhlRate.ts";
import type { RealOrGrey } from "./overview.ts";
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

/** ELO change over the past week of games. */
export function eloWeek(t: PwhlTeam, through: string): number | null {
  const from = new Date(Date.parse(through) - 7 * 86400e3).toISOString().slice(0, 10), before = [...t.history].reverse().find(([day]) => day <= from);
  return Math.round(t.elo - (before ? before[1] : 1500));
}

/** Records against chances, as on the NHL side. Null until this season's xG shares are in. Points: 3 for a regulation win, 2 in
 *  overtime or a shootout, 1 for losing there. */
export function pwhlRealOrGrey(d: Pwhl): RealOrGrey | null {
  if (d.xg_season !== d.current_season) return null;
  const rows = d.teams.filter((t) => t.share != null && t.se != null).map((t) => {
    const [w, otw, otl] = t.seasons[d.current_season].record, pts = 3 * w + 2 * otw + otl, m = teamMargin(t.se!, t.gp);
    return { code: t.code, name: t.name, gp: t.gp, record: record(d, t.code), pts, ptsPct: pts / (3 * t.gp), ptsRank: 0,
      xg: { share: t.share, se: t.se, games: t.gp, xgf: t.xgf!, xga: t.xga! }, lo: t.share! - m, hi: t.share! + m, verdict: shareCall(t.share!, t.se!, t.gp), recordAbove: false };
  });
  if (!rows.length) return null;
  const lg = rows.reduce((s, r) => s + r.pts, 0) / (3 * rows.reduce((s, r) => s + r.gp, 0));
  rows.forEach((r) => { r.recordAbove = r.ptsPct > lg; });
  [...rows].sort((a, b) => b.ptsPct - a.ptsPct).forEach((r, i) => { r.ptsRank = i + 1; });
  const gap = (r: (typeof rows)[number]) => (r.xg.share! - 0.5) / r.xg.se!;
  return { teams: rows, leaguePtsPct: lg, grey: rows.filter((r) => r.verdict === "even").length,
    better: rows.filter((r) => !r.recordAbove && r.xg.share! > 0.5).sort((a, b) => gap(b) - gap(a)), flattered: rows.filter((r) => r.recordAbove && r.xg.share! < 0.5).sort((a, b) => gap(a) - gap(b)) };
}
