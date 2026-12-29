// Totals with one franchise: finished seasons from franchise_skaters_<id>.csv (src/nhl_elo/xg/franchise.py) plus the
// seasons after them, counted from the team's per-game file and the current ratings, so the table moves every night.
import type { RatingRow } from "../data";
import { posGroup } from "./skaters";

type Num = number | null;
export interface FranchiseRow {
  player_id: number; name: string; pos: string; first: number; last: number; gp: number; g: number; a: number; ixg: number;
  off: Num; off_var: Num; off_link: Num; def: Num; def_var: Num; def_link: Num; net: Num; net_var: Num; net_link: Num; through: number;
}
export interface GameLine { player_id: number; name: string; pos: string; team: string; toi: Num; toi_5v5: Num; g: Num; a: Num; ixg: Num }
export interface Leader {
  player_id: number; name: string; pos: string; first: number; last: number; here: boolean;
  gp: number; g: number; a: number; pts: number; ppg: number; ixg: number; fin: number;
  off: Num; off_se: Num; def: Num; def_se: Num; net: Num; net_se: Num;
}

/** Share of last season's rating a new one starts from (rapm.PRIOR_SHRINK). */
const SHRINK = 0.75;

/** `later`: the team's game lines per season after `through`. `here`: ids on the team now. */
export function franchiseLeaders(rows: FranchiseRow[], later: [number, GameLine[]][], ratings: RatingRow[], here: Set<number>): Leader[] {
  const sum = new Map<number, FranchiseRow>(rows.map((r) => [r.player_id, { ...r }]));
  const rated = new Map(ratings.map((r) => [r.player_id, r]));
  // before his first minute a rating's variance is that of its prior: the widest on the list
  const widest = (k: "ev_off_se" | "ev_def_se" | "ev_net_se") => Math.max(...ratings.map((r) => r[k] ?? 0)) ** 2;
  const prior = { off: widest("ev_off_se"), def: widest("ev_def_se"), net: widest("ev_net_se") };

  for (const [season, lines] of later) {
    const five = new Map<number, number>();
    for (const l of lines) {
      if (l.pos === "G" || !(Number(l.toi) > 0)) continue;
      const r = sum.get(l.player_id) ?? { player_id: l.player_id, name: l.name, pos: l.pos, first: season, last: season, gp: 0, g: 0, a: 0, ixg: 0,
        off: null, off_var: null, off_link: null, def: null, def_var: null, def_link: null, net: null, net_var: null, net_link: null, through: 0 };
      r.last = season; r.gp += 1; r.g += l.g ?? 0; r.a += l.a ?? 0; r.ixg += l.ixg ?? 0;
      sum.set(l.player_id, r);
      five.set(l.player_id, (five.get(l.player_id) ?? 0) + (l.toi_5v5 ?? 0) / 60);
    }
    for (const [id, hours] of five) {
      const r = sum.get(id)!, now = rated.get(id);
      if (!now || Number(now.season) !== season || !hours) continue;
      const add = (k: "off" | "def" | "net", v: Num, se: Num) => {
        if (v == null || se == null) return;
        const carry = SHRINK * Math.min(se ** 2 / prior[k], 1) * (r[`${k}_link`] ?? 0);
        r[`${k}_var`] = (r[`${k}_var`] ?? 0) + 2 * hours * carry + (hours * se) ** 2;
        r[k] = (r[k] ?? 0) + v * hours;
      };
      add("off", now.ev_off, now.ev_off_se); add("def", now.ev_def, now.ev_def_se); add("net", now.ev_net, now.ev_net_se);
    }
  }
  return [...sum.values()].map((r) => ({
    player_id: r.player_id, name: r.name, pos: r.pos, first: r.first, last: r.last, here: here.has(r.player_id),
    gp: r.gp, g: r.g, a: r.a, pts: r.g + r.a, ppg: (r.g + r.a) / r.gp, ixg: r.ixg, fin: r.g - r.ixg,
    off: r.off, off_se: r.off_var == null ? null : Math.sqrt(r.off_var),
    def: r.def, def_se: r.def_var == null ? null : Math.sqrt(r.def_var), net: r.net, net_se: r.net_var == null ? null : Math.sqrt(r.net_var),
  }));
}

export type LeaderKey = "name" | "gp" | "g" | "a" | "pts" | "ppg" | "ixg" | "fin" | "off" | "def" | "net";

const surname = (n: string) => n.split(" ").slice(1).join(" ") || n;

/** Sorted by one column; players without a value go last whichever way it runs, and ties go to more points. */
export function sortLeaders(rows: Leader[], key: LeaderKey, dir: "asc" | "desc"): Leader[] {
  const d = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (key === "name") return d * surname(a.name).localeCompare(surname(b.name));
    const x = a[key], y = b[key];
    if (x == null || y == null) return Number(x == null) - Number(y == null);
    return d * (x - y) || b.pts - a.pts || a.gp - b.gp;
  });
}

export const pickLeaders = (rows: Leader[], pos: "all" | "F" | "D", minGp: number) =>
  rows.filter((r) => r.gp >= minGp && (pos === "all" || posGroup(r.pos) === pos));
