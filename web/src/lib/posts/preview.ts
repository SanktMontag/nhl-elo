// "Game preview" post: one upcoming game, both teams side by side: the model's win chance, each team's season
// (ELO, record, 5v5 xG share with its range), lineup changes inferred from who dressed lately, and each team's
// biggest lineup pieces by pELO. Plain TypeScript: data comes in as arrays from the published files, a card comes out as SVG.
//
// The NHL publishes no injury feed we can read. Out/scratched is inferred: a regular who
// has sat out the team's last 2+ games and is still on the team. The reason (injury, scratch, rest) is unknown; the
// card says so. "New in the lineup" is a player with a handful of NHL games who dressed in the team's last 3.

import type { GameRow, GoalieRow, RatingRow, SkaterRow } from "../../data.ts";
import { zFor, type Level } from "../confidence.ts";
import { ELO_PER_GOAL, goaliePelo, skaterPelo } from "../pelo.ts";
import { USUAL_GAMES } from "../teamElo.ts";
import type { RecordVsPlay } from "../overview.ts";
import { MIN_TEAM_GAMES, type TeamXgGame } from "../teams.ts";
import { fullCaption, type Post } from "./cards.ts";
import type { CaptionParts } from "./platforms.ts";
import { C, HEAD, band, stripe, day, footer, header, para, pct, signed, svg, text } from "./svg.ts";

const SITE = "greyareahockey.com";
export const lastName = (n: string) => n.split(" ").slice(1).join(" ") || n;

/** How we know: "scratch" = on the game sheet's healthy-scratch list; "injured" = a note says so; "out" = a regular who isn't playing
 *  and isn't listed as a scratch (the game sheet lists healthy scratches only, so that means injured, on IR or not with the team). */
export type OutStatus = "scratch" | "injured" | "day-to-day" | "out" | "off roster";
export interface Absence { id: number; name: string; pos: string; missed: number; dressed: number; toiPerGame: number; status: OutStatus; note?: string }
export interface Newcomer { id: number; name: string; pos: string; gp: number; games: number; note?: string }
/** A hand-kept note (data/lineup_notes.csv): the team's own announcement, until a transactions feed exists. */
export interface LineupNote { team: string; player_id: number; name: string; pos: string; status: "injured" | "day-to-day" | "recalled" | "sent down"; note?: string; as_of?: string }
/** Live look at the NHL roster and the last game sheet, fetched when the card is made. */
export interface LiveLineups { roster: Map<string, { id: number; name: string; pos: string }[]>; scratches: Map<string, Set<number>> }
export interface Piece { id: number; name: string; pos: string; pelo: number; se: number | null; lowest?: boolean }

/**
 * Lineup changes from one team's player-game rows (only games a player dressed in exist, TOI > 0).
 * `current` maps player → latest team, so traded-away players aren't reported as missing.
 */
export function lineupChanges(rows: GameRow[], team: string, current: Map<number, string>, gpTotal: Map<number, number>,
  live?: { rosterIds: Set<number>; scratched: Set<number> } | null) {
  const gameDate = new Map<number, string>();
  for (const r of rows) if (r.team === team) gameDate.set(r.game_id, r.date);
  const games = [...gameDate.entries()].sort((a, b) => a[1].localeCompare(b[1]) || a[0] - b[0]).map(([id]) => id);
  const n = games.length;
  const by = new Map<number, GameRow[]>();
  for (const r of rows) if (r.team === team) (by.get(r.player_id) ?? by.set(r.player_id, []).get(r.player_id)!).push(r);
  const missing: Absence[] = [], fresh: Newcomer[] = [];
  const lastThree = new Set(games.slice(-3));
  for (const [id, rs] of by) {
    const dressed = new Set(rs.map((r) => r.game_id));
    let streak = 0;
    for (let i = n - 1; i >= 0 && !dressed.has(games[i]); i--) streak++;
    const before = dressed.size;
    const name = rs[rs.length - 1].name, pos = rs[rs.length - 1].pos;
    const toiPerGame = rs.reduce((s, r) => s + (r.toi ?? 0), 0) / Math.max(1, rs.length);
    // Goalies are left out: a backup sits for stretches by design, so a missed-games streak says nothing about injury.
    // Injured goalies still show via ESPN notes, and who starts comes from the start model.
    if (pos !== "G" && streak >= 2 && before >= 8 &&before / Math.max(1, n - streak) >= 0.6 && (current.get(id) ?? team) === team) {
      const status: OutStatus = live?.scratched.has(id) ? "scratch" : live && !live.rosterIds.has(id) ? "off roster" : "out";
      // without a game sheet we can't tell the two apart
      missing.push({ id, name, pos, missed: streak, dressed: before, toiPerGame, status: live ? status : "out" });
    }
    const gp = gpTotal.get(id) ?? before;
    if (gp <= 6 && [...dressed].some((g) => lastThree.has(g)) && (current.get(id) ?? team) === team) {
      fresh.push({ id, name, pos, gp, games: before });
    }
  }
  missing.sort((a, b) => b.toiPerGame - a.toiPerGame);
  fresh.sort((a, b) => b.games - a.games);
  return { missing, fresh, teamGames: n };
}

/** Tonight's expected lineup against what the model already assumes (last game's lineup minus ESPN-listed injuries; goalies are handled by the model), in ELO points. */
export interface LineupEffect { elo: number; se: number | null; moves: { name: string; d: number }[] }

/** The bottom of the roster, by position: mean pELO (ELO points per game) of the league's depth players, and the spread among them. */
export type Replacement = Record<"F" | "D" | "G", { pelo: number; sd: number; n: number }>;

/**
 * Replacement level from this season's data: the mean pELO of the bottom decile (lowest 10% by pELO) of forwards, of
 * defencemen (each with 10+ games) and of goalies (4+ games). That's what a call-up is expected to add; the spread
 * among those players is how much any one of them varies around it.
 */
export function replacementLevel(skaters: SkaterRow[], goalies: GoalieRow[], rating: Map<number, RatingRow>): Replacement {
  const decile = (xs: number[]) => {
    const v = [...xs].sort((a, b) => a - b).slice(0, Math.max(2, Math.ceil(xs.length / 10)));
    const n = v.length, m = n ? v.reduce((a, b) => a + b, 0) / n : 0;
    return { pelo: m, sd: n > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1)) : 0, n };
  };
  const skater = (group: "F" | "D") => decile(skaters.filter((s) => s.gp >= 10 && (s.pos === "D" ? "D" : "F") === group)
    .map((s) => skaterPelo(s, rating.get(s.player_id))?.pelo).filter((v): v is number => v != null));
  const g = decile(goalies.filter((x) => x.gp >= 4).map((x) => goaliePelo(x, rating.get(x.player_id))?.pelo).filter((v): v is number => v != null));
  return { F: skater("F"), D: skater("D"), G: g };
}

/** A projected starter for one team-game, from the start model (data/goalie_projection.csv). */
export interface GoalieProj { game_id: number; team: string; player_id: number; name: string; p: number; basis: "model" | "chain" }

/** One matchup row: a team's per-game average, with its game-to-game standard error (null under 10 games). */
export interface MatchupStat { label: string; value: number; se: number | null; league: number; higherIsBetter: boolean }
/** A player who is out, with his pELO (null when he has no rating). */
export interface MissingValue { id: number; name: string; pos: string; status: OutStatus; pelo: number | null; se: number | null }

const MATCHUP: { label: string; key: "xgf_5v5" | "xga_5v5" | "gf" | "ga"; higherIsBetter: boolean }[] = [
  { label: "5V5 XG FOR PER GAME", key: "xgf_5v5", higherIsBetter: true },
  { label: "5V5 XG AGAINST PER GAME", key: "xga_5v5", higherIsBetter: false },
  { label: "GOALS FOR PER GAME", key: "gf", higherIsBetter: true },
  { label: "GOALS AGAINST PER GAME", key: "ga", higherIsBetter: false },
];

export function matchupStats(rows: TeamXgGame[], team: string): MatchupStat[] {
  const mine = rows.filter((r) => r.team === team), n = mine.length;
  if (!n) return [];
  const mean = (xs: TeamXgGame[], k: (typeof MATCHUP)[number]["key"]) => xs.reduce((a, r) => a + r[k], 0) / xs.length;
  return MATCHUP.map(({ label, key, higherIsBetter }) => {
    const m = mean(mine, key);
    const se = n >= MIN_TEAM_GAMES ? Math.sqrt(mine.reduce((a, r) => a + (r[key] - m) ** 2, 0) / (n - 1) / n) : null;
    return { label, value: m, se, league: mean(rows, key), higherIsBetter };
  });
}

export interface PreviewTeam {
  /** What tonight's lineup (skaters and goalie) adds on top of `elo`: the model's own lineup figure plus the preview's call-up /
   *  absence effect. `elo` already counts the usual lineup, so this is tonight's against the usual one (`vsUsual`); when there
   *  is no usual lineup yet it is against an average one. null until the predictions file carries lineup figures. */
  total: { elo: number; se: number | null; vsUsual: boolean } | null;
  matchup: MatchupStat[];
  /** Everyone out (healthy scratches aside), highest pELO first. */
  absences: MissingValue[];
  /** The skaters expected to dress (last game's, minus those out, plus call-ups; day-to-day counted in). */
  skaterIds: number[];
  /** Projected starters, most likely first (only those above 10%), or [] when there is no projection. */
  likely: { id: number; name: string; p: number }[];
  effect: LineupEffect;
  code: string; name: string; elo: number; record: string; chance: number; play: RecordVsPlay | null;
  missing: Absence[]; fresh: Newcomer[]; pieces: Piece[]; goalie: { id: number; name: string; gp: number; gsax: number } | null;
}
export interface GamePreview {
  id: number; date: string; start: string | null; away: PreviewTeam; home: PreviewTeam;
  /** Home win chance if the lineup effects are added on the log-odds scale, as the model itself does (a rough estimate). */
  adjHome: number;
  replacement: Replacement;
}

/**
 * How much the expected lineup differs from what the model assumes. The model's pre-game chance already uses each team's last
 * lineup minus the players ESPN lists as injured or who have left the NHL roster (`modelOut`) (and weights goalies by start probability), so only what it can't see counts:
 *   effect = Σ pELO × (1 if in tonight's lineup − 1 if in the model's lineup)   (skaters only)
 * Tonight's lineup = who dressed in the last game, minus those out (ESPN list plus game-sheet/roster inference), plus call-ups
 * who weren't in that game (one who was is already in the model's lineup)
 * (a rated call-up counts at his own rating; one with no rating yet counts at replacement level). Range from the pELO
 * ranges of the players who changed (null if one has none).
 */
export function lineupEffect(rows: GameRow[], out: Set<number>, modelOut: Set<number>, fresh: { id: number; pos: string; gp: number }[], lastGame: Set<number>,
  pelo: Map<number, { pelo: number; se: number | null; name: string }>, repl: Replacement): LineupEffect {
  const goalies = new Set(rows.filter((r) => r.pos === "G").map((r) => r.player_id));
  const skaters = [...lastGame].filter((id) => !goalies.has(id));
  const model = new Set(skaters.filter((id) => !modelOut.has(id)));
  const tonight = new Set(skaters.filter((id) => !out.has(id)));
  let elo = 0, variance = 0, seOk = true;
  const moves: { name: string; d: number }[] = [];
  // a call-up with a rating counts at his own pELO (tested: valuing everyone below it didn't help); one with no pELO yet is
  // valued at replacement level, the bottom-decile mean for his position (tested: slightly better than counting him as average)
  for (const f of fresh) {
    if (f.pos === "G") continue;   // goalies come from the model's start probabilities
    if (lastGame.has(f.id)) continue;   // already in the model's lineup
    const pe = pelo.get(f.id), r = repl[f.pos === "D" ? "D" : "F"];
    const v = pe ? pe.pelo : r.pelo;
    elo += v;
    if (pe) { if (pe.se == null) seOk = false; else variance += pe.se ** 2; }
    else variance += r.sd ** 2;
    moves.push({ name: pe ? pe.name : "call-up (no rating yet, replacement level)", d: v });
  }
  for (const id of new Set([...model, ...tonight])) {
    const w = (tonight.has(id) ? 1 : 0) - (model.has(id) ? 1 : 0), pe = pelo.get(id);
    if (!pe || w === 0) continue;
    elo += w * pe.pelo;
    if (pe.se == null) seOk = false; else variance += (w * pe.se) ** 2;
    moves.push({ name: pe.name, d: w * pe.pelo });
  }
  moves.sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
  return { elo, se: seOk ? Math.sqrt(variance) : null, moves: moves.slice(0, 3) };
}

export function gamePreview(o: {
  live?: LiveLineups | null; notes?: LineupNote[]; goalieProj?: GoalieProj[];
  gameId: number; start?: string | null;
  pred: { Date: string; Away: string; Home: string; "Away Win %": number; "Home Win %": number; game_id: number; "Away Lineup"?: number | null; "Home Lineup"?: number | null }[];
  teams: { Team: string; Abbrev: string; ELO: number; usualRaw?: number | null; W: number; L: number; OTL: number }[];
  play: RecordVsPlay[]; teamGames: TeamXgGame[]; skaters: SkaterRow[]; goalies: GoalieRow[]; ratings: RatingRow[]; logs: Map<string, GameRow[]>;
}): GamePreview | null {
  const p = o.pred.find((x) => x.game_id === o.gameId);
  if (!p) return null;
  const rating = new Map(o.ratings.map((r) => [r.player_id, r]));
  const current = new Map<number, string>([...o.skaters, ...o.goalies].map((s) => [s.player_id, s.team]));
  const gpTotal = new Map<number, number>([...o.skaters, ...o.goalies].map((s) => [s.player_id, s.gp]));
  const peloOf = new Map<number, { pelo: number; se: number | null; name: string }>();
  for (const s of o.skaters) { const x = skaterPelo(s, rating.get(s.player_id)); if (x) peloOf.set(s.player_id, { pelo: x.pelo, se: x.se, name: s.name }); }
  for (const g of o.goalies) { const x = goaliePelo(g, rating.get(g.player_id)); if (x) peloOf.set(g.player_id, { pelo: x.pelo, se: x.se, name: g.name }); }
  const repl = replacementLevel(o.skaters, o.goalies, rating);
  const side = (teamName: string, chance: number, lineup: number | null | undefined): PreviewTeam | null => {
    const t = o.teams.find((x) => x.Team === teamName);
    if (!t) return null;
    const rows = o.logs.get(t.Abbrev) ?? [];
    const lv = o.live ? { rosterIds: new Set((o.live.roster.get(t.Abbrev) ?? []).map((r) => r.id)), scratched: o.live.scratches.get(t.Abbrev) ?? new Set<number>() } : null;
    const ch = lineupChanges(rows, t.Abbrev, current, gpTotal, lv);
    // notes: an announced injury wins over the inference (and adds players who only just went down); a recall adds a newcomer
    const mine = (o.notes ?? []).filter((n) => n.team === t.Abbrev);
    for (const n of mine.filter((x) => x.status === "injured" || x.status === "day-to-day")) {
      const i = ch.missing.findIndex((m) => m.id === n.player_id);
      if (i >= 0) ch.missing[i] = { ...ch.missing[i], status: n.status as OutStatus, note: n.note };
      else ch.missing.unshift({ id: n.player_id, name: n.name, pos: n.pos, missed: 0, dressed: 0, toiPerGame: 99, status: n.status as OutStatus, note: n.note });
    }
    // a note that a player was activated or recalled beats the "regular who hasn't played" guess (that guess can't see an injured reserve return)
    for (const n of mine.filter((x) => x.status === "recalled")) { const i = ch.missing.findIndex((m) => m.id === n.player_id && m.status === "out"); if (i >= 0) ch.missing.splice(i, 1); }
    for (const n of mine.filter((x) => x.status === "recalled")) if (!ch.fresh.some((f) => f.id === n.player_id)) ch.fresh.unshift({ id: n.player_id, name: n.name, pos: n.pos, gp: gpTotal.get(n.player_id) ?? 0, games: 0, note: n.note });
    // who dressed in the team's most recent game (the best guide to tonight) and isn't on the missing list
    const games = [...new Set(rows.map((r) => r.game_id))].sort((a, b) => a - b);
    const lastGame = new Set(rows.filter((r) => r.game_id === games[games.length - 1]).map((r) => r.player_id));
    // sent down, waived or traded since that game (only when we have the team's roster)
    const gone = (id: number) => !!lv && lv.rosterIds.size > 0 && !lv.rosterIds.has(id);
    const left = [...lastGame].filter(gone);
    const out = new Set([...ch.missing.filter((m) => m.status !== "day-to-day").map((m) => m.id), ...left]);
    const modelOut = new Set([...mine.filter((x) => x.status === "injured").map((x) => x.player_id), ...left]);   // what the model already removes
    // a newcomer is expected tonight if he dressed last game, or was just added and wasn't a healthy scratch in it.
    // Goalie rows only exist for the one who played, so goalies need only still be on the roster.
    const recalled = new Set(mine.filter((x) => x.status === "recalled").map((x) => x.player_id));
    const fresh = ch.fresh.filter((f) => !gone(f.id) && (f.pos === "G" || lastGame.has(f.id) || (recalled.has(f.id) && !lv?.scratched.has(f.id))));
    const ranked = o.skaters.filter((s) => s.team === t.Abbrev && lastGame.has(s.player_id) && !out.has(s.player_id))
      .map((s) => ({ s, pe: skaterPelo(s, rating.get(s.player_id)) })).filter((x) => x.pe)
      .sort((a, b) => b.pe!.pelo - a.pe!.pelo);
    const piece = (x: (typeof ranked)[number], lowest = false): Piece => ({ id: x.s.player_id, name: x.s.name, pos: x.s.pos, pelo: x.pe!.pelo, se: x.pe!.se, lowest });
    const pieces: Piece[] = [...ranked.slice(0, 1).map((x) => piece(x)), ...(ranked.length > 1 ? [piece(ranked[ranked.length - 1], true)] : [])];
    const gk = rows.filter((r) => r.pos === "G").sort((a, b) => b.date.localeCompare(a.date) || b.game_id - a.game_id)[0];
    const gs = gk ? o.goalies.find((g) => g.player_id === gk.player_id) : null;
    const likely = (o.goalieProj ?? []).filter((x) => x.game_id === o.gameId && x.team === t.Abbrev && x.p >= 0.1)
      .sort((a, b) => b.p - a.p).slice(0, 2).map((x) => ({ id: x.player_id, name: x.name, p: x.p }));
    const absences: MissingValue[] = ch.missing.filter((m) => m.status !== "scratch")
      .map((m) => ({ id: m.id, name: m.name, pos: m.pos, status: m.status, pelo: peloOf.get(m.id)?.pelo ?? null, se: peloOf.get(m.id)?.se ?? null }))
      .sort((a, b) => (b.pelo ?? -Infinity) - (a.pelo ?? -Infinity));
    const effect = lineupEffect(rows, out, modelOut, fresh.map((f) => ({ id: f.id, pos: f.pos, gp: f.gp })), lastGame, peloOf, repl);
    // range for the total: the pELO ranges of tonight's skaters, plus the likely goalies' weighted by their start chances.
    // Against the usual lineup only the difference counts: a player who always dresses is in both, so his range cancels.
    const goalieIds = new Set(rows.filter((r) => r.pos === "G").map((r) => r.player_id));
    const dressing = new Set([...lastGame, ...fresh.map((f) => f.id)].filter((id) => !out.has(id) && !goalieIds.has(id)));
    const weight = new Map<number, number>([...dressing].map((id) => [id, 1]));
    for (const x of (o.goalieProj ?? []).filter((x) => x.game_id === o.gameId && x.team === t.Abbrev)) weight.set(x.player_id, x.p);
    const vsUsual = t.usualRaw != null;
    if (vsUsual) {
      const window = new Set(games.slice(-USUAL_GAMES));
      for (const r of rows) if (window.has(r.game_id)) weight.set(r.player_id, (weight.get(r.player_id) ?? 0) - 1 / window.size);
    }
    let variance = 0;
    for (const [id, w] of weight) variance += (w * (peloOf.get(id)?.se ?? 0)) ** 2;
    const total = typeof lineup === "number"
      ? { elo: lineup * ELO_PER_GOAL + effect.elo - (t.usualRaw ?? 0), se: variance > 0 ? Math.sqrt(variance) : null, vsUsual } : null;
    return {
      total, matchup: matchupStats(o.teamGames, t.Abbrev), absences, skaterIds: [...dressing],
      likely, code: t.Abbrev, name: t.Team, elo: t.ELO, record: `${t.W}–${t.L}–${t.OTL}`, chance,
      play: o.play.find((x) => x.code === t.Abbrev) ?? null,
      missing: [...ch.missing].sort((a, b) => RANK[a.status] - RANK[b.status] || b.toiPerGame - a.toiPerGame).slice(0, 6), fresh: fresh.slice(0, 3), pieces,
      goalie: gs ? { id: gs.player_id, name: gs.name, gp: gs.gp, gsax: gs.gsax } : null,
      effect,
    };
  };
  const away = side(p.Away, p["Away Win %"] / 100, p["Away Lineup"]), home = side(p.Home, p["Home Win %"] / 100, p["Home Lineup"]);
  if (!away || !home) return null;
  const logit = Math.log(home.chance / (1 - home.chance)) + ((home.effect.elo - away.effect.elo) * Math.LN10) / 400;
  return { id: p.game_id, date: p.Date, start: o.start ?? null, away, home, adjHome: 1 / (1 + Math.exp(-logit)), replacement: repl };
}

/** "close to a coin flip" under 55%, "a slight favourite" to 60%, then "a clear favourite" by words only (no colour). */
export function favouriteWord(c: number): string {
  const f = Math.max(c, 1 - c);
  return f < 0.55 ? "close to a coin flip" : f < 0.6 ? "a slight favourite" : f < 0.7 ? "a moderate favourite" : "a strong favourite";
}

const RANK: Record<OutStatus, number> = { injured: 0, "day-to-day": 1, out: 1, "off roster": 2, scratch: 3 };
export const when = (start: string | null) =>
  start ? new Date(start).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" }) + " PT" : "";

export function gamePreviewCard(g: GamePreview, level: number): Post {
  const W = 1080, H = 1350, pad = 56, full = W - 2 * pad;
  // the headline and bar use the projected lineups; the model's own pre-game figure (last lineup minus ESPN-listed injuries) sits underneath
  const hc = g.adjHome, ac = 1 - g.adjHome;
  const fav = hc >= ac ? g.home : g.away, dog = fav === g.home ? g.away : g.home;
  const favChance = hc >= ac ? hc : ac;
  const word = favouriteWord(favChance);
  const headline = Math.abs(favChance - 0.5) < 0.05
    ? `${g.away.code} at ${g.home.code} looks like a coin flip.`
    : `${fav.code} is ${word} over ${dog.code}.`;
  const kicker = `${g.away.code} at ${g.home.code} · ${day(g.date)}${g.start ? " · " + when(g.start) : ""}`;

  const h = para(pad, 160, headline, { size: 46, lh: 54, family: HEAD, weight: 700, max: full, lines: 2 });
  let body = header(W, pad, kicker) + band(pad, pad + 40, full / 2 - 3, g.away.code) + band(pad + full / 2 + 3, pad + 40, full / 2 - 3, g.home.code) + h.svg;

  // the main takeaway: huge win chances over a thick bar (grey tones: a win chance is not a "clear" claim)
  const top = h.end + 34, aw = Math.round((full - 6) * ac), bh = 44;
  const sides = [{ t: g.away, c: ac, x: pad, anchor: "start" as const }, { t: g.home, c: hc, x: W - pad, anchor: "end" as const }];
  const SW = 16, SG = 18; // a tall team stripe on each outer edge, the label and percentage tucked inside it
  for (const s of sides) {
    const st = stripe(s.anchor === "start" ? s.x : s.x - SW, top - 8, 192, s.t.code, SW);
    const tx = s.anchor === "start" ? s.x + SW + SG : s.x - SW - SG;
    body += st.svg
      + text(tx, top + 24, `${s.t.code} · ${s === sides[0] ? "AWAY" : "HOME"} · ${s.t.record}`, { size: 24, weight: 600, fill: C.grey, anchor: s.anchor })
      + text(tx, top + 170, pct(s.c), { size: 170, family: HEAD, weight: 700, fill: s.c >= 0.5 ? C.ink : C.grey, anchor: s.anchor });
  }
  const by = top + 204;
  body += `<rect x="${pad}" y="${by}" width="${aw}" height="${bh}" rx="10" fill="${ac >= hc ? C.ink : C.zone}"/>`
    + `<rect x="${pad + aw + 6}" y="${by}" width="${full - aw - 6}" height="${bh}" rx="10" fill="${hc > ac ? C.ink : C.zone}"/>`;
  const mid = W / 2, colW = (full - 48) / 2, z = zFor(level as Level);
  body += text(mid, by + bh + 38, `Projected lineups (a rough estimate). Before lineup news: ${g.away.code} ${pct(g.away.chance)}, ${g.home.code} ${pct(g.home.chance)}.`, { size: 22, fill: C.text2, anchor: "middle", max: full });
  const label = (cy: number, t: string) => text(mid, cy, t, { size: 20, weight: 600, fill: C.grey, anchor: "middle" });
  const small = (cy: number, t: string) => text(mid, cy, t, { size: 18, fill: C.grey, anchor: "middle" });
  const rule = (cy: number) => `<line x1="${pad}" x2="${W - pad}" y1="${cy}" y2="${cy}" stroke="${C.line}"/>`;
  const both = [g.away, g.home].map((t, i) => ({ t, i, x: i ? W - pad : pad, anchor: (i ? "end" : "start") as "end" | "start" }));

  // team ELO, as large as anything but the win chances
  body += label(550, "TEAM ELO") + small(578, "league average 1500");
  if (g.away.total && g.home.total) body += small(606, g.home.total.vsUsual ? "tonight's lineup vs its usual one" : "lineup vs an average one");
  for (const s of both) body += text(s.x, 572, String(s.t.elo), { size: 76, family: HEAD, weight: 700, anchor: s.anchor })
    ;
  for (const s of both) {
    const t = s.t.total;
    if (!t) continue;
    const r = t.se == null ? null : z * t.se;
    const col = r != null && Math.abs(t.elo) > r ? (t.elo > 0 ? C.blue : C.red) : C.ink;
    body += text(s.x, 608, `Lineup ${signed(t.elo, 0)}${r != null ? ` ±${r.toFixed(0)}` : ""}`, { size: 30, family: HEAD, weight: 700, fill: col, anchor: s.anchor });
  }
  body += rule(626);

  // matchup: per-game averages against the league, coloured only when the range excludes the league average
  g.away.matchup.forEach((row, k) => {
    const cy = 672 + k * 74;
    body += label(cy, row.label) + small(cy + 27, `league ${row.league.toFixed(2)}`);
    for (const s of both) {
      const m = s.t.matchup[k];
      if (!m) continue;
      const r = m.se == null ? null : z * m.se, d = (m.value - m.league) * (m.higherIsBetter ? 1 : -1);
      const col = r != null && Math.abs(d) > r ? (d > 0 ? C.blue : C.red) : C.ink;
      body += text(s.x, cy + 22, m.value.toFixed(2), { size: 50, family: HEAD, weight: 700, fill: col, anchor: s.anchor });
      if (r != null) body += text(s.i ? s.x - 128 : s.x + 128, cy + 20, `±${r.toFixed(2)}`, { size: 22, fill: C.grey, anchor: s.anchor });
    }
  });
  body += rule(944);

  // who's out, by value: three a side
  body += text(mid, 980, "OUT · HIGHEST pELO FIRST", { size: 20, weight: 600, fill: C.grey, anchor: "middle" });
  for (const s of both) {
    const x = s.i ? pad + colW + 48 : pad, list = s.t.absences;
    if (!list.length) body += text(x, 1022, "Nobody regular", { size: 30, fill: C.text2 });
    list.slice(0, 3).forEach((a, k) => {
      const cy = 1022 + k * 42, r = a.se == null ? null : z * a.se;
      const col = a.pelo == null ? C.grey : r != null && Math.abs(a.pelo) > r ? (a.pelo > 0 ? C.blue : C.red) : C.ink;
      body += text(x, cy, lastName(a.name), { size: 31, family: HEAD, weight: 700, max: colW - 190 })
        + text(x + colW, cy, a.pelo == null ? "no rating" : `${signed(a.pelo)}${r != null ? ` ±${r.toFixed(1)}` : ""}`, { size: 31, family: HEAD, weight: 700, fill: col, anchor: "end" });
    });
    if (list.length > 3) body += text(x, 1138, `+${list.length - 3} more out`, { size: 20, fill: C.grey });
  }
  body += rule(1158);

  body += label(1192, "LIKELY IN NET");
  for (const s of both) {
    const t = s.t;
    const txt = t.likely.length ? t.likely.map((l) => `${lastName(l.name)} ${Math.round(l.p * 100)}%`).join(" · ")
      : t.goalie ? `Last game: ${lastName(t.goalie.name)}` : "";
    body += text(s.x, 1230, txt, { size: 28, family: HEAD, weight: 700, anchor: s.anchor, max: colW - 40 });
  }
  body += footer(W, H, pad, g.home.total?.vsUsual
    ? `Team ELO counts the usual lineup (last 30 games); Lineup: what tonight's players and goalie change. The win chance uses both + home ice. Blue or red: clearly better or worse than usual (lineup) or average (${level}% range). Not affiliated with the NHL.`
    : `Lineup: ELO points tonight's players and goalie add; the win chance uses ELO + lineup + home ice. pELO: one player's. Blue or red: clearly better or worse than average (${level}% range). Not affiliated with the NHL.`, true);

  const both2 = [g.away, g.home];
  const bestOut = (t: PreviewTeam) => t.absences.find((x) => x.pelo != null);
  const parts: CaptionParts = {
    lines: [
      headline,
      `Win chance with projected lineups (rough estimate): ${g.away.code} ${pct(ac)}, ${g.home.code} ${pct(hc)}.`,
      g.away.total && g.home.total ? `${g.home.total.vsUsual ? "Team ELO, and tonight's lineup vs usual" : "Team ELO + lineup"}: ${both2.map((t) => `${t.code} ${t.elo} ${signed(t.total!.elo, 0)}`).join(", ")}.` : `Team ELO: ${both2.map((t) => `${t.code} ${t.elo}`).join(", ")}.`,
      both2.every((t) => bestOut(t)) ? `Highest-rated out: ${both2.map((t) => `${lastName(bestOut(t)!.name)} (${t.code})`).join(", ")}.` : both2.map((t) => bestOut(t) ? `Highest-rated out: ${lastName(bestOut(t)!.name)} (${t.code}).` : "").join(""),
      both2.every((t) => t.matchup.length) ? `5v5 xG for/against per game: ${both2.map((t) => `${t.code} ${t.matchup[0].value.toFixed(2)}/${t.matchup[1].value.toFixed(2)}`).join(", ")}.` : "",
      both2.every((t) => t.likely.length) ? `Likely in net: ${both2.map((t) => `${lastName(t.likely[0].name)} ${Math.round(t.likely[0].p * 100)}%`).join(", ")}.` : "",
    ],
    must: 2, link: `${SITE}/teams/${g.home.code}`,
    teams: [g.away.code, g.home.code],
  };
  const alt = `${headline} Win chances for ${g.away.code} and ${g.home.code}, each team's record, ELO and lineup adjustment, 5v5 expected goals and goals per game for and against, the highest-rated players out, and the likely starting goalies.`;
  return { kind: `game-preview-${g.id}`, title: `${g.away.code} at ${g.home.code} preview`, due: false, why: "On demand", svg: svg(W, H, body), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}
