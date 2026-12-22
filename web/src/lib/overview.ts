// The Overview page's headlines: last night's games, tonight's slate, records that disagree with the underlying
// play ("Real or grey?"), playoff-odds movers and the bubble. Plain TypeScript, no React, so the nightly social
// posts can be written from the same numbers the site shows.

import { z } from "./confidence.ts";
import { shareVerdict, xgShare, type EloPrediction, type EloTeam, type SimTeam, type TeamXgGame, type XgShare } from "./teams.ts";

/** elo_games.csv: one row per game, both teams. Outcome is REG, OT or SO. */
export interface EloGame {
  game_id: number; Date: string; "Game Type": string; Away: string; Home: string;
  "Away Score": number; "Home Score": number; Outcome: string; "Home Win %": number;
}

/** elo_simulation_history.csv: a season simulation snapshot per team per date. Odds are 0–1. */
export interface SimSnapshot { Abbrev: string; Team: string; Conference: string; Division: string; ELO: number; "Proj PTS": number; Playoffs: number; Date: string }

// ---------------------------------------------------------------- last night

/** A side "carried the play" when it wins at least this share of replays of the night's chances; otherwise it was
 *  close. At 75% the other side still wins 1 replay in 4, so "carried" is never claimed on less. */
export const CLEAR_SHARE = 0.75;
/** CLEAR_SHARE in words, for rules and keys. */
export const CLEAR_WORDS = "3 in 4";

export type GameVerdict = "earned" | "stole" | "coin flip";
/** An upset: the winner's pre-game chance, as shown (rounded to a whole percent), was under 50%. */
export const isUpset = (winnerChance: number) => Math.round(winnerChance * 100) < 50;

/** Card and tag words. The type keeps its old internal names; only these words are shown. */
export const VERDICT_WORDS: Record<GameVerdict, string> = { earned: "Carried play", stole: "Against the play", "coin flip": "Close" };

const pois = (k: number, m: number) => { let p = Math.exp(-m); for (let i = 1; i <= k; i++) p *= m / i; return p; };
/**
 * The share of replays side A wins (ties split) when each side's goals are Poisson with its xG. Used where only the
 * two totals are known; with the shot list, replayShare in posts/teamGame.ts plays each shot.
 */
export function replayShareXg(a: number, b: number): number {
  let w = 0;
  for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) w += pois(i, a) * pois(j, b) * (i > j ? 1 : i === j ? 0.5 : 0);
  return w;
}

/** The verdict from the winner's share of replays. */
export const verdictFromShare = (winnerShare: number): GameVerdict =>
  winnerShare >= CLEAR_SHARE - 1e-9 ? "earned" : winnerShare <= 1 - CLEAR_SHARE + 1e-9 ? "stole" : "coin flip";

/**
 * Did the winner carry the play? From the winner's replay share when the export has it (team_xg's `replay`: every
 * shot played again, the same number the game card shows), else from the two all-situations xG totals rounded to one
 * decimal as shown (PWHL, older files).
 */
export const gameVerdict = (winnerXg: number, loserXg: number, winnerReplay?: number | null): GameVerdict =>
  verdictFromShare(winnerReplay != null && !Number.isNaN(winnerReplay) ? winnerReplay
    : replayShareXg(Math.round(winnerXg * 10) / 10, Math.round(loserXg * 10) / 10));

/** All-situations xG per team per game, keyed "game_id:TEAM". */
export const xgByGame = (xg: TeamXgGame[]) => new Map<string, number>(xg.map((r) => [`${r.game_id}:${r.team}`, r.xgf]));
/** Each side's replay share per game, keyed "game_id:TEAM" (absent in files before Dec 11, 2026). */
export const replayByGame = (xg: TeamXgGame[]) => new Map<string, number>(xg.filter((r) => r.replay != null).map((r) => [`${r.game_id}:${r.team}`, r.replay!]));

export interface NightGame {
  id: number; date: string; away: string; home: string; awayName: string; homeName: string;
  awayGoals: number; homeGoals: number; extra: "" | "OT" | "SO";
  awayXg: number | null; homeXg: number | null;
  winner: string; loser: string;
  /** The winner's chance before the game (0–1). */
  winnerChance: number;
  verdict: GameVerdict | null;
}

/**
 * The games on the latest date played. A single game is never coloured (one game is mostly luck); the verdict
 * replays the two sides' all-situations xG: the winner wins CLEAR_SHARE of replays or more = carried the play,
 * the loser does = won against the play.
 */
/** One played game as a NightGame: score, xG, the winner's pre-game chance and the verdict. */
export function nightGame(g: EloGame, xg: TeamXgGame[], code: Map<string, string>): NightGame {
  return toNight(g, xgByGame(xg), replayByGame(xg), code);
}

function toNight(g: EloGame, byGame: Map<string, number>, rep: Map<string, number>, code: Map<string, string>): NightGame {
  const date = g.Date;
  {
    const away = code.get(g.Away) ?? g.Away, home = code.get(g.Home) ?? g.Home;
    const ax = byGame.get(`${g.game_id}:${away}`) ?? null, hx = byGame.get(`${g.game_id}:${home}`) ?? null;
    const homeWon = g["Home Score"] > g["Away Score"];
    const pHome = g["Home Win %"] / 100;
    const verdict = ax != null && hx != null ? gameVerdict(homeWon ? hx : ax, homeWon ? ax : hx, rep.get(`${g.game_id}:${homeWon ? home : away}`)) : null;
    const extra = g.Outcome === "OT" ? "OT" : g.Outcome === "SO" ? "SO" : "";
    return {
      id: g.game_id, date, away, home, awayName: g.Away, homeName: g.Home,
      awayGoals: g["Away Score"], homeGoals: g["Home Score"], extra, awayXg: ax, homeXg: hx,
      winner: homeWon ? home : away, loser: homeWon ? away : home, winnerChance: homeWon ? pHome : 1 - pHome, verdict,
    };
  }
}

export function lastNight(games: EloGame[], xg: TeamXgGame[], code: Map<string, string>): { date: string | null; games: NightGame[] } {
  const played = games.filter((g) => g["Away Score"] != null && g["Home Score"] != null);
  if (!played.length) return { date: null, games: [] };
  const date = played.reduce((d, g) => (g.Date > d ? g.Date : d), "");
  const byGame = xgByGame(xg), rep = replayByGame(xg);
  const out = played.filter((g) => g.Date === date).map((g) => toNight(g, byGame, rep, code));
  return { date, games: out.sort((a, b) => a.id - b.id) };
}

/**
 * The latest date with results on which no game is still unfinished (`unplayed`: the predictions file, which lists
 * games not yet final). A run partway through a day's games therefore still points at the night before.
 */
export function lastFullNight(games: EloGame[], unplayed: { Date: string }[]): string | null {
  const open = new Set(unplayed.map((p) => p.Date));
  return games.reduce<string | null>((d, g) =>
    g["Away Score"] != null && !open.has(g.Date) && (d == null || g.Date > d) ? g.Date : d, null);
}

/**
 * The published data as it stood after `date`: later games, their xG rows and later odds snapshots dropped, and their
 * results taken back out of the team records. (Team ELO in `teams` is left as published.)
 */
export function asOfNight(date: string, teams: EloTeam[], games: EloGame[], xg: TeamXgGame[], history: SimSnapshot[]) {
  const later = games.filter((g) => g.Date > date && g["Away Score"] != null);
  const records = new Map(teams.map((t) => [t.Team, { ...t }]));
  for (const g of later) {
    if (g["Game Type"] !== "REG") continue;   // records count the regular season only
    const homeWon = g["Home Score"] > g["Away Score"];
    const w = records.get(homeWon ? g.Home : g.Away), l = records.get(homeWon ? g.Away : g.Home);
    if (w) { w.GP -= 1; w.W -= 1; w.PTS -= 2; }
    if (l) {
      l.GP -= 1;
      if (g.Outcome === "REG") l.L -= 1;
      else { l.OTL -= 1; l.PTS -= 1; }
    }
  }
  const dropped = new Set(later.map((g) => g.game_id));
  return {
    teams: [...records.values()],
    games: games.filter((g) => g.Date <= date),
    xg: xg.filter((r) => !dropped.has(r.game_id)),
    history: history.filter((h) => String(h.Date) <= date),
  };
}

/** The next date with scheduled games, and those games. */
export function nextSlate(preds: EloPrediction[], code: Map<string, string>) {
  if (!preds.length) return { date: null as string | null, games: [] as { id: number; away: string; home: string; awayChance: number; homeChance: number }[] };
  const date = preds.reduce((d, p) => (d === "" || p.Date < d ? p.Date : d), "");
  return {
    date,
    games: preds.filter((p) => p.Date === date).map((p) => ({
      id: p.game_id, away: code.get(p.Away) ?? p.Away, home: code.get(p.Home) ?? p.Home,
      awayChance: p["Away Win %"] / 100, homeChance: p["Home Win %"] / 100, awayElo: p["Away ELO"], homeElo: p["Home ELO"],
    })),
  };
}

// ---------------------------------------------------------------- real or grey

export interface RecordVsPlay {
  code: string; name: string; gp: number; record: string; pts: number;
  /** Points percentage, and its rank in the league (1 = best). */
  ptsPct: number; ptsRank: number;
  xg: XgShare;
  /** Range of the 5v5 xG share at the reader's confidence level (null under 10 games). */
  lo: number | null; hi: number | null;
  verdict: "good" | "bad" | "even";
  /** Record above the league's average points percentage? */
  recordAbove: boolean;
}

export interface RealOrGrey {
  teams: RecordVsPlay[];
  leaguePtsPct: number;
  /** Underlying play better than the record says (xG share over 50%, points % below average), strongest first. */
  better: RecordVsPlay[];
  /** Record better than the underlying play (points % above average, xG share under 50%), strongest first. */
  flattered: RecordVsPlay[];
  /** Teams whose 5v5 xG share can't yet be told apart from 50%. */
  grey: number;
}

/**
 * Record vs underlying play. The record is points percentage against the league average (above or below); the play
 * is the 5v5 xG share with its game-to-game range. A team is listed when the two point opposite ways; its colour
 * (and "clearly") comes only from the xG share's range at the reader's confidence level.
 */
export function realOrGrey(teams: EloTeam[], xg: TeamXgGame[]): RealOrGrey {
  const byTeam = new Map<string, TeamXgGame[]>();
  for (const r of xg) (byTeam.get(r.team) ?? byTeam.set(r.team, []).get(r.team)!).push(r);
  const totPts = teams.reduce((s, t) => s + t.PTS, 0), totGp = teams.reduce((s, t) => s + t.GP, 0);
  const lg = totGp ? totPts / (2 * totGp) : 0.5;
  const rows = teams.filter((t) => t.GP > 0).map((t) => {
    const x = xgShare(byTeam.get(t.Abbrev) ?? []);
    const m = x.se != null ? z() * x.se : null;
    return {
      code: t.Abbrev, name: t.Team, gp: t.GP, record: `${t.W}–${t.L}–${t.OTL}`, pts: t.PTS,
      ptsPct: t.PTS / (2 * t.GP), ptsRank: 0, xg: x,
      lo: x.share != null && m != null ? x.share - m : null, hi: x.share != null && m != null ? x.share + m : null,
      verdict: shareVerdict(x), recordAbove: t.PTS / (2 * t.GP) > lg,
    };
  });
  [...rows].sort((a, b) => b.ptsPct - a.ptsPct).forEach((r, i) => { r.ptsRank = i + 1; });
  const strength = (r: RecordVsPlay) => (r.xg.share == null ? 0 : (r.xg.share - 0.5) / (r.xg.se ?? Infinity));
  const better = rows.filter((r) => !r.recordAbove && (r.xg.share ?? 0.5) > 0.5).sort((a, b) => strength(b) - strength(a));
  const flattered = rows.filter((r) => r.recordAbove && (r.xg.share ?? 0.5) < 0.5).sort((a, b) => strength(a) - strength(b));
  return { teams: rows, leaguePtsPct: lg, better, flattered, grey: rows.filter((r) => r.verdict === "even").length };
}

// ---------------------------------------------------------------- the race

export interface Mover { code: string; name: string; before: number; after: number; change: number; eloChange: number }

/**
 * Change in playoff odds between the latest simulation snapshot and the one closest to a week earlier
 * (the earlier one when two are equally close).
 */
export function movers(history: SimSnapshot[], days = 7, n = 3): { since: string | null; asOf: string | null; up: Mover[]; down: Mover[] } {
  const dates = [...new Set(history.map((h) => h.Date))].sort();
  if (dates.length < 2) return { since: null, asOf: dates[0] ?? null, up: [], down: [] };
  const asOf = dates[dates.length - 1];
  const target = new Date(`${asOf}T12:00:00Z`).getTime() - days * 86400e3;
  const dist = (d: string) => Math.abs(new Date(`${d}T12:00:00Z`).getTime() - target);
  const since = dates.slice(0, -1).reduce((best, d) => (dist(d) < dist(best) ? d : best));
  const then = new Map(history.filter((h) => h.Date === since).map((h) => [h.Abbrev, h]));
  const all = history.filter((h) => h.Date === asOf && then.has(h.Abbrev)).map((h): Mover => {
    const b = then.get(h.Abbrev)!;
    return { code: h.Abbrev, name: h.Team, before: b.Playoffs, after: h.Playoffs, change: h.Playoffs - b.Playoffs, eloChange: h.ELO - b.ELO };
  });
  return {
    since, asOf,
    up: all.filter((m) => m.change > 0).sort((a, b) => b.change - a.change).slice(0, n),
    down: all.filter((m) => m.change < 0).sort((a, b) => a.change - b.change).slice(0, n),
  };
}

/** Teams with a playoff chance between lo and hi, by conference, likeliest first. */
export function bubble(sim: (SimTeam & { Conference?: string })[], lo = 0.25, hi = 0.75) {
  const out = new Map<string, SimTeam[]>();
  for (const t of sim.filter((s) => s.Playoffs >= lo && s.Playoffs <= hi).sort((a, b) => b.Playoffs - a.Playoffs)) {
    const c = t.Conference ?? "";
    (out.get(c) ?? out.set(c, []).get(c)!).push(t);
  }
  return out;
}

// ---------------------------------------------------------------- model scorecard

/** elo_accuracy.csv: one row per season. pick_pct is the share of games the favourite won. */
export interface SeasonAccuracy { season: number; Season: string; games: number; pick_pct: number; logloss: number; brier: number; pre_pick_pct?: number | null; pre_logloss?: number | null }
/** The score to lead with: in lineup seasons (2025-26 on), the one from each team's previous lineup, because who dresses
 *  isn't known until close to the game. Earlier seasons don't use lineups. */
export const pregame = (r: Pick<SeasonAccuracy, "pick_pct" | "logloss" | "pre_pick_pct" | "pre_logloss">) =>
  ({ pick: r.pre_pick_pct ?? r.pick_pct, logloss: r.pre_logloss ?? r.logloss });
/** elo_calibration.csv: games binned by the favourite's chance, with how often the favourite won. */
export interface CalibrationBin { bin: string; n: number; predicted: number; actual: number }

/**
 * How the model is doing: share of games the favourite won this season (with a binomial range at the reader's
 * confidence level), the long-run rate over finished seasons, and the calibration bin with the most games.
 */
export function scorecard(acc: SeasonAccuracy[], cal: CalibrationBin[], season: number) {
  const cur = acc.find((a) => a.season === season) ?? null;
  const done = acc.filter((a) => a.season !== season);
  const g = done.reduce((s, a) => s + a.games, 0);
  const longRun = g ? done.reduce((s, a) => s + pregame(a).pick * a.games, 0) / g : null;
  const margin = cur && cur.games ? z() * Math.sqrt((pregame(cur).pick * (1 - pregame(cur).pick)) / cur.games) : null;
  // the calibration bin nearest a typical favourite (60–65%) that has plenty of games
  const typical = cal.filter((c) => c.n >= 1000).sort((a, b) => Math.abs(a.predicted - 0.62) - Math.abs(b.predicted - 0.62))[0] ?? null;
  const worst = cal.filter((c) => c.n >= 1000).reduce((m, c) => Math.max(m, Math.abs(c.actual - c.predicted)), 0);
  return { cur, longRun, seasons: done.length, games: g, margin, typical, worst };
}

// ---------------------------------------------------------------- your team

/** elo_team_games.csv rows (one per team per game). */
export interface TeamGameRow { Date: string; Team: string; Opponent: string; Side: string; "Win %": number; GF: number; GA: number; Result: string; "+/- ELO": number }

export function teamSnapshot(
  code: string, teams: { Abbrev: string; Team: string; ELO: number; Rank: number; W: number; L: number; OTL: number; PTS: number; GP: number }[],
  teamGames: TeamGameRow[], preds: EloPrediction[], rog: RealOrGrey, sim: SimTeam[], history: SimSnapshot[],
) {
  const t = teams.find((x) => x.Abbrev === code);
  if (!t) return null;
  const codeOf = new Map(teams.map((x) => [x.Team, x.Abbrev]));
  const games = teamGames.filter((g) => g.Team === t.Team).sort((a, b) => a.Date.localeCompare(b.Date));
  const last = games[games.length - 1] ?? null;
  const next = preds.filter((p) => p.Away === t.Team || p.Home === t.Team).sort((a, b) => a.Date.localeCompare(b.Date))[0] ?? null;
  const s = sim.find((x) => x.Abbrev === code) ?? null;
  const mv = movers(history, 7, 99);
  const move = [...mv.up, ...mv.down].find((m) => m.code === code) ?? null;
  return {
    code, name: t.Team, elo: t.ELO, rank: t.Rank, record: `${t.W}–${t.L}–${t.OTL}`, pts: t.PTS, gp: t.GP,
    last: last && {
      date: last.Date, opp: codeOf.get(last.Opponent) ?? last.Opponent, home: last.Side === "Home",
      gf: last.GF, ga: last.GA, result: last.Result, chance: last["Win %"] / 100, elo: last["+/- ELO"],
    },
    next: next && {
      id: next.game_id, date: next.Date, home: next.Home === t.Team, opp: codeOf.get(next.Home === t.Team ? next.Away : next.Home) ?? "",
      chance: (next.Home === t.Team ? next["Home Win %"] : next["Away Win %"]) / 100,
    },
    playoffs: s?.Playoffs ?? null, projPts: s?.["Proj PTS"] ?? null,
    move: move && { since: mv.since!, change: move.change },
    play: rog.teams.find((r) => r.code === code) ?? null,
  };
}

/** "W 4–1", "L 2–3 OT" from one team's side. */
export function resultWordFor(g: EloGame, home: boolean): string {
  const gf = home ? g["Home Score"] : g["Away Score"], ga = home ? g["Away Score"] : g["Home Score"];
  return `${gf > ga ? "W" : "L"} ${gf}–${ga}${g.Outcome === "OT" || g.Outcome === "SO" ? ` ${g.Outcome}` : ""}`;
}
