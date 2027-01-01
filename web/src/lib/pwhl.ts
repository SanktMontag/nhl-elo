import { loadJson, useLoad } from "../data";
import { unpack, type Nights, type PwhlNights } from "./pwhlNights";

export interface PwhlSeason { gp: number; record: [number, number, number, number]; gf: number; ga: number; share: number; se: number | null; xgf: number; xga: number }
export interface PwhlTeam {
  code: string; name: string; elo: number; gp: number; share: number | null; se: number | null; xgf: number | null; xga: number | null;
  /** ELO at the start of this season */ start?: number; history: [string, number][]; seasons: Record<string, PwhlSeason>;
}
/** shots, goals, xG, variance of goals */
type Sums = [number, number, number, number];
export interface PwhlEntry { id: number; name: string; former: string | null; team: string; pos: "F" | "D" | "G"; first: number; by: Record<string, Sums>;
  /** games, goals, assists, minutes by season */
  box: Record<string, [number, number, number, number]>;
  /** exact position (C, L, R, D, or F if the feed only says forward) and birth date */
  spot?: string; born?: string | null;
  /** skaters, regular season only: games, goals, assists, minutes, shots on goal, goals on shots with an xG, xG, teams ("OTT/TOR") */
  reg?: Record<string, [number, number, number, number, number, number, number, string, (number | null)?]>;   // last: her shots that were blocked (null for 2023-24)
  /** skaters, regular season 5v5 on the ice, by season and "all": games, minutes, xGF, xGA, GF, GA, xG share, share minus the team's without her,
   * then standard errors of xGF/60, xGA/60, share and relative share (null under 10 games) */
  ice?: Record<string, [number, number, number | null, number | null, number, number, number | null, number | null, number | null, number | null, number | null, number | null]>;
  /** goalies, regular season only: games, minutes, shots faced, goals allowed, xGA (scaled so the average goalie saves 0), teams */
  net?: Record<string, [number, number, number, number, number, string]>;
  /** goalies: after every game, playoffs included: date, season, goals allowed so far, xGA so far (scaled by season) */ track?: [string, number, number, number][];
  /** this season: game id, goals, assists, minutes, shots (goalies: faced), xG */
  log: [number, number, number, number, number, number][];
}
export interface PwhlPlayer extends Omit<PwhlEntry, "by" | "box" | "log" | "reg" | "net" | "ice" | "track"> { shots: number; goals: number; xg: number; own: number; rating: number; se: number }
export interface PwhlGame {
  id: number; date: string; home: string; away: string; home_goals: number; away_goals: number; home_xg: number; away_xg: number;
  home_chance: number; extra: "OT" | "SO" | null; regular: boolean;
}
export interface Pwhl {
  through: string; current_season: number; xg_season: number; min_games: number;
  teams: PwhlTeam[]; games: PwhlGame[]; schedule: { date: string; home: string; away: string; home_chance: number }[]; skaters: PwhlEntry[]; goalies: PwhlEntry[];
  odds: { sims: number; rows: { code: string; conference: string; playoffs: number; gp: number; points: number; mean: number; low: number; high: number; /** final points and the share of seasons ending on them */ dist?: [number, number][] }[]; /** usual last playoff spot, in points, by conference */ cut?: Record<string, number> } | null;
  /** playoff odds as published each day (absent in files before Jan 2027) */
  odds_history?: { date: string; /** last night counted */ through: string; odds: Record<string, number> }[];
  /** a team's 5v5 xG per 60 by season and "all": the average on-ice rates are compared with */ league_5v5?: Record<string, number>;
  xg_test: { shots: number; log_loss: number; base_log_loss: number; auc: number };
  elo_test: { games: number; elo: number; home_only: number; coin: number };
}

export interface PwhlDetail {
  id: number; venue: string;
  goals: { period: string; time: string; team: string; scorer: number; name: string; assists: string[]; tag: string | null }[];
  shots: { team: string; t: number; xg: number; goal: number; x: number; y: number; name: string; id: number; goalie: number; /** the shooting side's strength */ st?: "EV" | "PP" | "SH" }[];
  skaters: { id: number; name: string; team: string; min: number; g: number; a: number; shots: number; xg: number }[];
  goalies: { id: number; name: string; team: string; faced: number; ga: number; xg: number }[];
}
export const usePwhlGame = (id: string | null) => useLoad<PwhlDetail | null>(`pwhl-game-${id}`, () => (id ? loadJson<PwhlDetail>(`pwhl_games/${id}.json`) : Promise.resolve(null)));

/** Player-games and special teams, this season. Null before the first build that has them. */
export const usePwhlNights = () => useLoad<Nights | null>("pwhl-nights", () => loadJson<PwhlNights>("pwhl_nights.json").then(unpack).catch(() => null));
export const usePwhl = () => useLoad("pwhl", () => loadJson<Pwhl>("pwhl.json"));
export const season = (end: number) => `${end - 1}-${String(end).slice(2)}`;
export { call, rate, shareCall, teamMargin, type Verdict } from "./pwhlRate";
import { shareCall, type Verdict } from "./pwhlRate";
export const teamCall = (t: PwhlTeam): Verdict => (t.share == null ? "even" : shareCall(t.share, t.se!, t.gp));

// "Follow your team" for the PWHL: its own slot, since several codes are also NHL codes
const KEY = "greyarea:pwhl-team";
const listeners = new Set<() => void>();
export function getPwhlTeam(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}
export function setPwhlTeam(code: string | null) {
  try {
    if (code) localStorage.setItem(KEY, code);
    else localStorage.removeItem(KEY);
  } catch { /* private mode */ }
  listeners.forEach((f) => f());
}
export function subscribePwhlTeam(f: () => void) {
  listeners.add(f);
  return () => { listeners.delete(f); };
}
