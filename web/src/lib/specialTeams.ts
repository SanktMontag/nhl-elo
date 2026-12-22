// Special teams for one game: each team's power play and penalty kill against its own usual for that much time, with a
// band for luck. Same method as a skater's usual range (lib/posts/breakdown.ts): typical = the team's rate in its other
// games this season × tonight's minutes; width = z × spread × √(minutes / 60), the spread blended with the league's as
// if it were ST_PRIOR_GAMES more games. Backtest on 2026-27 to Dec 21 (each game from earlier ones, after a
// team's first 10; both sides on one clock): 7.6% of 834 power plays and 9.6% of 836 kills fell outside the 90% band.

/** special_teams_<season>.csv: one row per team per game. */
export interface StRow {
  game_id: number; date: string; team: string; pp_min: number; pp_xg: number; pp_g: number; pp_sh_xga: number; pp_sh_ga: number;
  pk_min: number; pk_xga: number; pk_ga: number; pk_sh_xg: number; pk_sh_g: number;
}

/** special_teams_players_<season>.csv: a player's own work on the power play, one row per game with any. */
export interface StpRow { game_id: number; team: string; player_id: number; pp_g: number; pp_a: number; pp_sog: number; pp_ixg: number }

/** One skater's special-teams night. `points` is false until the nightly has published the player file: minutes are
 *  known, but power-play points can't be told apart from the rest. */
export interface StSkater { id: number; name: string; ppMin: number; pkMin: number; g: number; a: number; sog: number; ixg: number }

/** A team's skaters with their special-teams minutes and power-play work in one game. */
export function stSkaters(rows: { game_id: number; team: string; player_id: number; name: string; pos: string; toi_pp?: number | null; toi_pk?: number | null }[],
  stp: StpRow[], gameId: number, team: string): StSkater[] {
  const mine = new Map(stp.filter((r) => r.game_id === gameId && r.team === team).map((r) => [r.player_id, r]));
  return rows.filter((r) => r.game_id === gameId && r.team === team && r.pos !== "G").map((r) => {
    const p = mine.get(r.player_id);
    return { id: r.player_id, name: r.name, ppMin: r.toi_pp ?? 0, pkMin: r.toi_pk ?? 0, g: p?.pp_g ?? 0, a: p?.pp_a ?? 0, sog: p?.pp_sog ?? 0, ixg: p?.pp_ixg ?? 0 };
  });
}

/** The skaters a card lists as most involved: up to four from the power play (points, then goals, ixG and time), then
 *  the two with the most time on the kill who aren't already there. Minutes and points, not a rating. */
export function mostInvolved(sk: StSkater[]): StSkater[] {
  const pp = sk.filter((q) => q.ppMin > 0 || q.g + q.a > 0)
    .sort((x, y) => (y.g + y.a) - (x.g + x.a) || y.g - x.g || y.ixg - x.ixg || y.ppMin - x.ppMin).slice(0, 4);
  return [...pp, ...sk.filter((q) => q.pkMin > 0 && !pp.includes(q)).sort((x, y) => y.pkMin - x.pkMin).slice(0, 2)];
}

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
/** A small count as a word, to open a sentence. */
export const word = (n: number) => WORDS[n] ?? String(n);

/** Who to list for a power play: the first unit (half or more of the team's power-play time), then anyone else with a
 *  power-play point. Most time first. */
export const ppUnit = (sk: StSkater[], teamMin: number) =>
  sk.filter((q) => q.ppMin > 0 || q.g + q.a > 0).sort((a, b) => b.ppMin - a.ppMin)
    .map((q) => ({ ...q, first: q.ppMin >= teamMin / 2 })).filter((q) => q.first || q.g + q.a > 0)
    .sort((a, b) => Number(b.first) - Number(a.first) || b.ppMin - a.ppMin);

/** Drawing scale for a power play or kill: xG made to the right of 0, allowed to the left, 0 to 3 each way. The one
 *  game past 3 this season ends in an arrow. Right of the tick is good for both. */
export const UNIT_EXT = 3.2, UNIT_MAX = 3, UNIT_TICKS = [-3, -2, -1, 0, 1, 2, 3];
/** A unit's numbers as drawn: the kill is mirrored, so fewer chances allowed than usual sits right of its tick. */
export function unitBar(l: StLine): { v: number; lo: number; hi: number; tick: number } {
  const s = l.kind === "pp" ? 1 : -1, a = s * Math.max(0, l.lo ?? 0), b = s * (l.hi ?? 0);
  return { v: s * l.xg, lo: Math.min(a, b), hi: Math.max(a, b), tick: s * (l.typical ?? 0) };
}

export const ST_PRIOR_GAMES = 20;
/** Games with less than this much time on the power play (or kill) don't count towards a usual rate or spread. */
export const ST_MIN_MINUTES = 0.5;

export type StCall = "above" | "below" | "usual" | "none";
export interface StLine {
  kind: "pp" | "pk"; minutes: number; xg: number; goals: number;
  typical: number | null; lo: number | null; hi: number | null;   // in xG for (PP) or against (PK)
  call: StCall;   // from the team's side: "above" = better than its usual (more chances on the PP, fewer allowed on the PK)
}

const pick = (r: StRow, kind: "pp" | "pk") => (kind === "pp" ? { m: r.pp_min, x: r.pp_xg, g: r.pp_g } : { m: r.pk_min, x: r.pk_xga, g: r.pk_ga });

/** The league's pooled spread of (xG − rate × minutes) / √(minutes / 60). */
function leagueSpread2(rows: StRow[], kind: "pp" | "pk"): { rate: number; v: number } {
  const ok = rows.map((r) => pick(r, kind)).filter((p) => p.m >= ST_MIN_MINUTES);
  const rate = ok.reduce((s, p) => s + p.x, 0) / Math.max(1e-9, ok.reduce((s, p) => s + p.m, 0));
  const v = ok.reduce((s, p) => s + (p.x - rate * p.m) ** 2 / (p.m / 60), 0) / Math.max(1, ok.length);
  return { rate, v };
}

/** One team's power play or kill in one game, against its games before it this season (later games would use
 *  results that weren't known yet). */
export function stLine(all: StRow[], gameId: number, team: string, kind: "pp" | "pk", z: number): StLine | null {
  const me = all.find((r) => r.game_id === gameId && r.team === team);
  if (!me) return null;
  const rows = all.filter((r) => r.date < me.date || r === me);
  const now = pick(me, kind);
  const base = { kind, minutes: now.m, xg: now.x, goals: now.g };
  if (now.m < ST_MIN_MINUTES) return { ...base, typical: null, lo: null, hi: null, call: "none" };
  const other = rows.filter((r) => r.team === team && r.game_id !== gameId).map((r) => pick(r, kind)).filter((p) => p.m >= ST_MIN_MINUTES);
  const lg = leagueSpread2(rows, kind);
  // too few games of its own: the league's rate stands in, with the league's spread
  const rate = other.length >= 5 ? other.reduce((s, p) => s + p.x, 0) / other.reduce((s, p) => s + p.m, 0) : lg.rate;
  const own = other.length >= 5 ? other.reduce((s, p) => s + (p.x - rate * p.m) ** 2 / (p.m / 60), 0) : 0;
  const n = other.length >= 5 ? other.length : 0;
  const sd = Math.sqrt((own + ST_PRIOR_GAMES * lg.v) / (n + ST_PRIOR_GAMES));
  const typical = rate * now.m, half = z * sd * Math.sqrt(now.m / 60);
  const lo = typical - half, hi = typical + half;
  const more = now.x > hi, fewer = now.x < lo;
  const call: StCall = kind === "pp" ? (more ? "above" : fewer ? "below" : "usual") : (fewer ? "above" : more ? "below" : "usual");
  return { ...base, typical, lo, hi, call };
}

/** Goals and xG by situation for one team. Power play and short-handed come from the special-teams row (real
 *  power plays only); empty net from the shot file; everything else (5v5, 4v4, 3-on-3 overtime, 6-on-5 with a
 *  goalie pulled) is even strength. Without a row, PP and SH fall back to the shot file's states. */
export function ledger(shots: { team: string; state: string; result: string; xg_flurry: number }[], team: string, row?: StRow | null) {
  const mine = shots.filter((x) => x.team === team);
  const sum = (s: typeof mine) => ({ g: s.filter((x) => x.result === "G").length, xg: s.reduce((t, x) => t + x.xg_flurry, 0), n: s.length });
  const EN = sum(mine.filter((x) => x.state === "EN"));
  if (!row) return { EV: sum(mine.filter((x) => x.state === "EV")), PP: sum(mine.filter((x) => x.state === "PP")), SH: sum(mine.filter((x) => x.state === "SH")), EN };
  const all = sum(mine.filter((x) => x.state !== "EN"));
  const PP = { g: row.pp_g, xg: row.pp_xg, n: row.pp_xg > 0 || row.pp_g > 0 ? 1 : 0 };
  const SH = { g: row.pk_sh_g, xg: row.pk_sh_xg, n: row.pk_sh_xg > 0 || row.pk_sh_g > 0 ? 1 : 0 };
  return { EV: { g: all.g - PP.g - SH.g, xg: Math.max(0, all.xg - PP.xg - SH.xg), n: all.n }, PP, SH, EN };
}
