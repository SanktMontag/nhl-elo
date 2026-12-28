// Loads the CSV/JSON files the nightly pipeline publishes (copied to /data at build time).
import Papa from "papaparse";
import { useEffect, useState } from "react";
import { withUsual, type UsualLineup } from "./lib/teamElo";
import type { EloTeam, SimTeam } from "./lib/teams";

export type Num = number | null;

export interface Meta {
  as_of: string;
  last_game: string;
  current_season: number;
  ratings: number;
  seasons: Record<string, {
    games: number; games_with_shifts: number; skaters: number; goalies: number; game_rows?: number;
    league_avg?: { xgf60_5v5: number | null };
  }>;
}

export interface SkaterRow {
  player_id: number; name: string; pos: string; team: string; teams: string;
  gp: number; gp_shifts: number; toi: number; toi_5v5: Num; a?: Num; a1?: Num; a2?: Num;
  iff: number; isog: number; g: number; ixg: number; g_no_xg?: Num;   // g_no_xg: penalty-shot goals, in g but with no ixG (absent in files before Dec 22, 2026)
  g_minus_ixg: number; ixg_per60: Num;
  g_5v5: number; ixg_5v5: number;
  oi_xgf: Num; oi_xga: Num; oi_gf: Num; oi_ga: Num;
  oi_xgf_5v5: Num; oi_xga_5v5: Num; oi_gf_5v5: Num; oi_ga_5v5: Num;
  oi_xgf_pct_5v5: Num; rel_xgf_pct_5v5: Num; oi_xgf_per60_5v5: Num; oi_xga_per60_5v5: Num; oi_xg_pm_per60_5v5: Num;
  // standard errors from game-to-game variation (blank under 10 shift-chart games; absent in files before Nov 30, 2026)
  oi_xgf_per60_5v5_se?: Num; oi_xga_per60_5v5_se?: Num; oi_xgf_pct_5v5_se?: Num; rel_xgf_pct_5v5_se?: Num;
  // penalties (minors and majors, no fights): drawn, taken, net vs an average F / D with his ice time and its standard error,
  // and a forecast in goals over a season of `pen_fc_games` games, from this season and up to two before (absent in files before
  // Dec 11, 2026; files before Dec 29, 2026 have the ...82 columns, over 82 games)
  pen_drawn?: Num; pen_taken?: Num; pen_net_rel?: Num; pen_net_rel_se?: Num; pen_fc_goals?: Num; pen_fc_goals_se?: Num; pen_fc_games?: Num; pen_fc_goals82?: Num; pen_fc_goals82_se?: Num;
}

/** One player in one game (games_<season>_<TEAM>.csv). */
export interface GameRow {
  game_id: number; date: string; player_id: number; name: string; pos: string; team: string; opp: string;
  has_shifts: number; toi: number; toi_5v5: Num; toi_pp?: Num; toi_pk?: Num; iff: Num; isog: Num; g: Num; a?: Num; ixg: Num; g_5v5: Num; ixg_5v5: Num;
  oi_xgf_5v5: Num; oi_xga_5v5: Num; oi_gf_5v5: Num; oi_ga_5v5: Num; team_xgf_5v5: Num; team_xga_5v5: Num;
  sa_unblocked: Num; sog_faced: Num; ga: Num; xga_faced: Num; gsax: Num;
  /** Goalies: high-danger shots and goals, and ";"-joined chances of 0, 1, 2 ... goals (absent in older exports). */
  hd_sa?: Num; hd_ga?: Num; gk_dist?: string | number | null; ps_faced?: Num; ps_ga?: Num;
}

/** One rating snapshot (ratings_history.csv). */
export interface HistoryRow {
  date: string; season: number; player_id: number;
  ev_off: Num; ev_off_se?: Num; ev_def: Num; ev_def_se?: Num; ev_net: Num; ev_net_se?: Num;
  pp: Num; pp_se?: Num; pk: Num; pk_se?: Num; fin: Num; fin_sd?: Num; gk_q: Num; gk_q_sd?: Num;
}

export interface GoalieRow {
  player_id: number; name: string; pos: string; team: string; teams: string; gp: number; toi: number;
  sa_unblocked: number; sog_faced: number; ga: number; xga_faced: number; gsax: number; gsax_per100: Num;
  sv_pct: Num; xsv_pct: Num;
  /** Penalty shots on goal and goals on them: no xG, so not in ga / sog_faced / gsax (absent in files before Dec 22, 2026). */
  ps_faced?: Num; ps_ga?: Num;
  /** xga_faced is scaled by this so the average goalie's GSAx is 0 (absent = unscaled). */
  xga_scale?: Num;
  /** Goals he scored (absent in files before Dec 23, 2026). */
  g?: Num;
}

export interface RatingRow {
  player_id: number; season: number; as_of: string; pos_group: "S" | "G";
  ev_off: Num; ev_off_se: Num; ev_def: Num; ev_def_se: Num; ev_net: Num; ev_net_se: Num; ev_toi: Num;
  ev_source: string | null;
  pp: Num; pp_se: Num; pp_toi: Num; pk: Num; pk_se: Num; pk_toi: Num;
  fin: Num; fin_sd: Num; fin_shots: Num; fin_ixg: Num;
  gk_q: Num; gk_q_sd: Num; gk_saved_per100: Num; gk_xga: Num; gk_ga: Num;
}

export interface PlayerInfo {
  player_id: number; name: string | null; position: string | null; shoots: string | null; birth_date: string | null;
  /** NHL regular-season games per season, "20252026:66;20262027:24" (for rookie status). */
  nhl_gp?: string | null;
}

const cache = new Map<string, Promise<unknown>>();

/** Cache a load, but forget it if it fails, so a later visit tries again. */
function remember(file: string, load: Promise<unknown>) {
  cache.set(file, load);
  load.catch(() => cache.delete(file));
}

declare const __BUILD_ID__: string | undefined;
/** Added to every data URL: the files change every night, and without it a browser (or edge) may keep serving yesterday's CSV. */
const VERSION = typeof __BUILD_ID__ === "string" ? `?v=${__BUILD_ID__}` : "";

function fetchText(file: string): Promise<string> {
  return fetch(`/data/${file}${VERSION}`).then((r) => {
    if (!r.ok) throw new Error(`Couldn't load ${file} (HTTP ${r.status}).`);
    return r.text();
  }).then((t) => {
    // Pages answers a missing file with the site's index.html (status 200): treat that as missing
    if (t.trimStart().startsWith("<")) throw new Error(`${file} isn't published yet.`);
    return t;
  });
}

export function loadCsv<T>(file: string): Promise<T[]> {
  if (!cache.has(file)) {
    remember(file, fetchText(file).then((text) => {
      const res = Papa.parse<T>(text, { header: true, dynamicTyping: true, skipEmptyLines: true });
      return res.data;
    }));
  }
  return cache.get(file) as Promise<T[]>;
}

export function loadJson<T>(file: string): Promise<T> {
  if (!cache.has(file)) remember(file, fetchText(file).then((t) => JSON.parse(t) as T));
  return cache.get(file) as Promise<T>;
}

const loadUsual = () => loadCsv<UsualLineup>("usual_lineup.csv").catch(() => [] as UsualLineup[]);
/** elo_ratings.csv as the site shows it: ELO = the team's base + its usual lineup, ranked by that (lib/teamElo.ts). */
export const loadTeamElo = async () => withUsual(await loadCsv<EloTeam>("elo_ratings.csv"), await loadUsual());
/** elo_simulation.csv with the same ELO as loadTeamElo. */
export const loadSim = async <T extends SimTeam = SimTeam>() => withUsual(await loadCsv<T>("elo_simulation.csv"), await loadUsual()) as T[];

export interface Loaded<T> { data: T | null; error: string | null }

/** Loads with `load` whenever `key` changes; returns { data, error } (both null while loading). */
export function useLoad<T>(key: string, load: () => Promise<T>): Loaded<T> {
  const [state, setState] = useState<Loaded<T> & { key: string }>({ key: "", data: null, error: null });
  useEffect(() => {
    let live = true;
    load().then(
      (data) => live && setState({ key, data, error: null }),
      (e: Error) => live && setState({ key, data: null, error: e.message }),
    );
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state.key === key ? state : { data: null, error: null };
}

export const useMeta = () => useLoad("meta", () => loadJson<Meta>("meta.json"));

export function seasonLabel(s: number | string): string {
  const n = Number(s);
  return `${Math.floor(n / 10000)}-${String(n % 100).padStart(2, "0")}`;
}

export const FORWARD = new Set(["C", "L", "R"]);

export interface TeamInfo { team_id: number; tricode: string; name: string }
export interface DivisionRow { season: number; tricode: string; conference: string; division: string }

/** Current-season teams with names and divisions, keyed by tricode. */
export async function loadTeams(season: number): Promise<Map<string, { code: string; name: string; division: string; conference: string }>> {
  const [teams, divs] = await Promise.all([loadCsv<TeamInfo>("teams.csv"), loadCsv<DivisionRow>("divisions.csv")]);
  const names = new Map(teams.map((t) => [t.tricode, t.name]));
  const out = new Map<string, { code: string; name: string; division: string; conference: string }>();
  for (const d of divs.filter((x) => x.season === season)) {
    out.set(d.tricode, { code: d.tricode, name: names.get(d.tricode) ?? d.tricode, division: d.division, conference: d.conference });
  }
  return out;
}

/** goalie_history.csv: one goalie's season from 2010-11 on, with his talent at the end of it. */
export type GoalieSeasonRow = { season: number; player_id: number; team: string; gp: number; sog: number; ga: number; xga: number; talent: number; talent_se: number };
