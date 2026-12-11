// Special teams for one game: each team's power play and penalty kill against its own usual for that much time, with a
// band for luck. Same method as a skater's usual range (lib/posts/breakdown.ts): typical = the team's rate in its other
// games this season × tonight's minutes; width = z × spread × √(minutes / 60), the spread blended with the league's as
// if it were ST_PRIOR_GAMES more games. Backtest on 2026-27 (each game from earlier ones, flurry xG, 833 team-games):
// 9.1% of power plays and 10.3% of kills fell outside the 90% band.

/** special_teams_<season>.csv: one row per team per game. */
export interface StRow {
  game_id: number; team: string; pp_min: number; pp_xg: number; pp_g: number; pp_sh_xga: number; pp_sh_ga: number;
  pk_min: number; pk_xga: number; pk_ga: number; pk_sh_xg: number; pk_sh_g: number;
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

/** One team's power play or kill in one game, against its other games this season. */
export function stLine(rows: StRow[], gameId: number, team: string, kind: "pp" | "pk", z: number): StLine | null {
  const me = rows.find((r) => r.game_id === gameId && r.team === team);
  if (!me) return null;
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

/** Goals and xG by situation for one team, from a game's shot file (state: EV / PP / SH / EN, from the shooter's side). */
export function ledger(shots: { team: string; state: string; result: string; xg_flurry: number }[], team: string) {
  const by = (st: string) => {
    const s = shots.filter((x) => x.team === team && x.state === st);
    return { g: s.filter((x) => x.result === "G").length, xg: s.reduce((t, x) => t + x.xg_flurry, 0), n: s.length };
  };
  return { EV: by("EV"), PP: by("PP"), SH: by("SH"), EN: by("EN") };
}
