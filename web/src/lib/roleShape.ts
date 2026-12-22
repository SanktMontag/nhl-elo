// Team shape by role: a team's skaters as a distribution of 5v5 Impact, role by role, against an average NHL team.
// Pure functions, so the page, the game preview and the post card can share them and never disagree.
//
// The average team is built from the league's regulars (player_roles.csv): each role's share of 5v5 ice time and its
// ice-time-weighted Impact. Colour elsewhere stays "vs an average skater" (0), as on the rest of the site; the role average is
// only a tick. Descriptive: the mix of roles has not been shown to win games.

import type { RatingRow, SkaterRow } from "../data";
import { D_ROLES, F_ROLES, type RoleRow } from "./roleMix.ts";

export interface RolePlayer {
  id: number; name: string; team: string; role: string; group: "F" | "D"; gp: number;
  /** 5v5 Impact (xG per 60 vs an average skater), its standard error, and what he is weighted by (5v5 minutes). */
  v: number; se: number; w: number;
}
export interface RoleTemplate { role: string; group: "F" | "D"; avg: number; share: number; seats: number; ridge: number[] }
export interface League { roles: RoleTemplate[]; shape: number[]; players: RolePlayer[]; minutes: number }

/** Impact axis: where it starts and ends, and the points a shape is drawn at. */
export const LO = -0.5, HI = 0.6;
export const XS = Array.from({ length: 111 }, (_, i) => LO + i * 0.01);
const BW = 0.05;   // smoothing width, as on the roster shape card
/** An Impact's place on the axis, 0 to 100. */
export const place = (v: number) => ((Math.min(HI, Math.max(LO, v)) - LO) / (HI - LO)) * 100;

const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0);
export const mean = (ps: RolePlayer[]) => sum(ps, (p) => p.v * p.w) / sum(ps, (p) => p.w);

/** Ice-time-weighted smooth outline of a group's Impact, at XS. */
export function density(ps: RolePlayer[]): number[] {
  const total = sum(ps, (p) => p.w);
  if (!(total > 0)) return XS.map(() => 0);
  return XS.map((x) => sum(ps, (p) => (p.w / total) * Math.exp(-0.5 * ((x - p.v) / BW) ** 2)) / (BW * Math.sqrt(2 * Math.PI)));
}

/** Shares turned into whole lineup seats that add up to n (largest remainder). */
export function seats(shares: number[], n: number): number[] {
  const raw = shares.map((s) => s * n), out = raw.map(Math.floor);
  const order = raw.map((r, i) => ({ i, rest: r - out[i] })).sort((a, b) => b.rest - a.rest);
  for (let k = 0, left = n - sum(out, (x) => x); k < left; k++) out[order[k].i]++;
  return out;
}

/** Every regular with a role and a rating this season. */
export function rolePlayers(roles: RoleRow[], ratings: RatingRow[], skaters: SkaterRow[], season: number): RolePlayer[] {
  const rated = new Map(ratings.filter((r) => r.season === season).map((r) => [r.player_id, r]));
  const sk = new Map(skaters.map((s) => [s.player_id, s]));
  return roles.filter((r) => Number(r.season) === season).flatMap((r) => {
    const id = Number(r.player_id), t = rated.get(id), s = sk.get(id);
    if (!t || !s || t.ev_net == null || t.ev_net_se == null || !t.ev_toi) return [];
    return [{ id, name: s.name, team: s.team, role: r.role, group: r.group, gp: s.gp, v: t.ev_net, se: t.ev_net_se, w: t.ev_toi }];
  });
}

/** The average team. `minutes` is a team's 5v5 minutes per game. */
export function buildLeague(players: RolePlayer[], minutes: number): League {
  const roles = ([["F", F_ROLES, 12], ["D", D_ROLES, 6]] as const).flatMap(([group, names, n]) => {
    const g = players.filter((p) => p.group === group), all = sum(g, (p) => p.w);
    const rows = names.map((role) => g.filter((p) => p.role === role));
    const shares = rows.map((r) => (all > 0 ? sum(r, (p) => p.w) / all : 0)), s = seats(shares, n);
    return names.map((role, i): RoleTemplate => ({ role, group, avg: rows[i].length ? mean(rows[i]) : 0, share: shares[i], seats: s[i], ridge: density(rows[i]) }));
  });
  return { roles, shape: density(players), players, minutes };
}

/** A lineup's 5v5 xG per game against the average team, with its standard error (players' errors taken as independent). */
export function versusAverage(team: RolePlayer[], league: League): { v: number; se: number } | null {
  let v = 0, varSum = 0;
  for (const [group, on] of [["F", 3], ["D", 2]] as const) {   // three forwards and two defencemen on the ice
    const mine = team.filter((p) => p.group === group), w = sum(mine, (p) => p.w), k = (league.minutes / 60) * on;
    if (!(w > 0)) return null;
    v += k * (mean(mine) - sum(league.roles.filter((r) => r.group === group), (r) => r.share * r.avg));
    varSum += k * k * sum(mine, (p) => ((p.w / w) * p.se) ** 2);
  }
  return { v, se: Math.sqrt(varSum) };
}

/** Rows for names under their dots so neighbours don't overlap, judged at a phone's track width (px). */
export function nameRows(items: { x: number; text: string }[], track = 180): number[] {
  const ends: number[] = [], out = new Array<number>(items.length).fill(0);
  for (const i of items.map((_, k) => k).sort((a, b) => items[a].x - items[b].x)) {
    const half = items[i].text.length * 3.4, c = (items[i].x / 100) * track;
    let row = ends.findIndex((e) => c - half > e + 4);
    if (row < 0) row = ends.push(0) - 1;
    ends[row] = c + half; out[i] = row;
  }
  return out;
}

/** SVG path of an outline mirrored about y = mid, in a 100-wide box. */
export const mirrored = (k: number[], mid: number, scale: number) =>
  `M${[...XS.map((x, i) => `${place(x).toFixed(1)} ${(mid - k[i] * scale).toFixed(1)}`), ...XS.map((x, i) => `${place(x).toFixed(1)} ${(mid + k[i] * scale).toFixed(1)}`).reverse()].join("L")}Z`;
/** SVG path of an outline standing on y = base, `h` high at its peak. */
export const standing = (k: number[], base: number, h: number) => {
  const top = Math.max(...k, 1e-9);
  return `M0 ${base}L${XS.map((x, i) => `${place(x).toFixed(1)} ${(base - (k[i] / top) * h).toFixed(1)}`).join("L")}L100 ${base}Z`;
};

/** SVG path of an outline on one side of y = mid (sign -1 above, 1 below), in a 100-wide box: two teams share one axis. */
export const halved = (k: number[], mid: number, scale: number, sign: -1 | 1) =>
  `M0 ${mid}L${XS.map((x, i) => `${place(x).toFixed(1)} ${(mid + sign * k[i] * scale).toFixed(1)}`).join("L")}L100 ${mid}Z`;

/** A team's expected lineup for one game, by role. Players are weighted by their usual 5v5 minutes per game. */
export interface Lineup { code: string; name: string; players: RolePlayer[]; out: RolePlayer[]; noRole: string[]; dayToDay: string[] }
interface LineupSource { code: string; name: string; skaterIds: number[]; absences: { id: number; name: string; status: string }[] }

/** Splits a preview team's skaters into those with a role, and the names of those without one yet. `names` covers players
 *  who have no rating. */
export function lineupOf(t: LineupSource, league: League, names: Map<number, string>): Lineup {
  const by = new Map(league.players.map((p) => [p.id, { ...p, w: p.w / Math.max(p.gp, 1) }]));
  const have = (ids: number[]) => ids.map((id) => by.get(id)).filter((p): p is RolePlayer => !!p);
  return {
    code: t.code, name: t.name, players: have(t.skaterIds),
    out: have(t.absences.filter((a) => a.status !== "day-to-day").map((a) => a.id)),
    noRole: t.skaterIds.filter((id) => !by.has(id) && names.has(id)).map((id) => names.get(id)!),
    dayToDay: t.absences.filter((a) => a.status === "day-to-day").map((a) => a.name),
  };
}

/** The average team from the site's files: `games` = league games played this season. */
export function leagueFrom(roles: RoleRow[], ratings: RatingRow[], skaters: SkaterRow[], season: number, games: number): League {
  return buildLeague(rolePlayers(roles, ratings, skaters, season), sum(skaters, (s) => s.toi_5v5 ?? 0) / 5 / Math.max(games * 2, 1));
}
