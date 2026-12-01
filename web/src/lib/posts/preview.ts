// "Game preview" post: one upcoming game, both teams side by side: the model's win chance, each team's season
// (ELO, record, 5v5 xG share with its range), lineup changes inferred from who dressed lately, and each team's
// biggest lineup pieces by pELO. Plain TypeScript: data comes in as arrays from the published files, a card comes out as SVG.
//
// The NHL publishes no injury feed we can read. Out/scratched is inferred: a regular who
// has sat out the team's last 2+ games and is still on the team. The reason (injury, scratch, rest) is unknown; the
// card says so. "New in the lineup" is a player with a handful of NHL games who dressed in the team's last 3.

import type { GameRow, GoalieRow, RatingRow, SkaterRow } from "../../data.ts";
import { zFor, type Level } from "../confidence.ts";
import { skaterPelo } from "../pelo.ts";
import type { RecordVsPlay } from "../overview.ts";
import { fullCaption, type Post } from "./cards.ts";
import type { CaptionParts } from "./platforms.ts";
import { C, HEAD, band, coded, day, footer, header, para, pct, runs, signed, svg, text, wrap } from "./svg.ts";

const SITE = "greyareahockey.com";
const lastName = (n: string) => n.split(" ").slice(1).join(" ") || n;

/** How we know: "scratch" = on the game sheet's healthy-scratch list; "injured" = a note says so; "out" = a regular who isn't playing
 *  and isn't listed as a scratch (the game sheet lists healthy scratches only, so that means injured, on IR or not with the team). */
export type OutStatus = "scratch" | "injured" | "day-to-day" | "out" | "off roster";
export interface Absence { id: number; name: string; pos: string; missed: number; dressed: number; toiPerGame: number; status: OutStatus; note?: string }
export interface Newcomer { id: number; name: string; pos: string; gp: number; games: number; note?: string }
/** A hand-kept note (data/lineup_notes.csv): the team's own announcement, until a transactions feed exists. */
export interface LineupNote { team: string; player_id: number; name: string; pos: string; status: "injured" | "day-to-day" | "recalled" | "sent down"; note?: string; as_of?: string }
/** Live look at the NHL roster and the last game sheet, fetched when the card is made. */
export interface LiveLineups { roster: Map<string, { id: number; name: string; pos: string }[]>; scratches: Map<string, Set<number>> }
export interface Piece { name: string; pos: string; pelo: number; se: number | null }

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
    if (streak >= 2 && before >= 8 && before / Math.max(1, n - streak) >= 0.6 && (current.get(id) ?? team) === team) {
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

export interface PreviewTeam {
  code: string; name: string; elo: number; record: string; chance: number; play: RecordVsPlay | null;
  missing: Absence[]; fresh: Newcomer[]; pieces: Piece[]; goalie: { name: string; gp: number; gsax: number } | null;
}
export interface GamePreview { id: number; date: string; start: string | null; away: PreviewTeam; home: PreviewTeam }

export function gamePreview(o: {
  live?: LiveLineups | null; notes?: LineupNote[];
  gameId: number; start?: string | null;
  pred: { Date: string; Away: string; Home: string; "Away Win %": number; "Home Win %": number; game_id: number }[];
  teams: { Team: string; Abbrev: string; ELO: number; W: number; L: number; OTL: number }[];
  play: RecordVsPlay[]; skaters: SkaterRow[]; goalies: GoalieRow[]; ratings: RatingRow[]; logs: Map<string, GameRow[]>;
}): GamePreview | null {
  const p = o.pred.find((x) => x.game_id === o.gameId);
  if (!p) return null;
  const rating = new Map(o.ratings.map((r) => [r.player_id, r]));
  const current = new Map<number, string>([...o.skaters, ...o.goalies].map((s) => [s.player_id, s.team]));
  const gpTotal = new Map<number, number>([...o.skaters, ...o.goalies].map((s) => [s.player_id, s.gp]));
  const side = (teamName: string, chance: number): PreviewTeam | null => {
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
    for (const n of mine.filter((x) => x.status === "recalled")) if (!ch.fresh.some((f) => f.id === n.player_id)) ch.fresh.unshift({ id: n.player_id, name: n.name, pos: n.pos, gp: gpTotal.get(n.player_id) ?? 0, games: 0, note: n.note });
    const out = new Set(ch.missing.filter((m) => m.status !== "day-to-day").map((m) => m.id));
    // who dressed in the team's most recent game (the best guide to tonight) and isn't on the missing list
    const games = [...new Set(rows.map((r) => r.game_id))].sort((a, b) => a - b);
    const lastGame = new Set(rows.filter((r) => r.game_id === games[games.length - 1]).map((r) => r.player_id));
    const pieces: Piece[] = o.skaters.filter((s) => s.team === t.Abbrev && lastGame.has(s.player_id) && !out.has(s.player_id))
      .map((s) => ({ s, pe: skaterPelo(s, rating.get(s.player_id)) })).filter((x) => x.pe)
      .sort((a, b) => b.pe!.pelo - a.pe!.pelo).slice(0, 2)
      .map((x) => ({ name: x.s.name, pos: x.s.pos, pelo: x.pe!.pelo, se: x.pe!.se }));
    const gk = rows.filter((r) => r.pos === "G").sort((a, b) => b.date.localeCompare(a.date) || b.game_id - a.game_id)[0];
    const gs = gk ? o.goalies.find((g) => g.player_id === gk.player_id) : null;
    return {
      code: t.Abbrev, name: t.Team, elo: t.ELO, record: `${t.W}–${t.L}–${t.OTL}`, chance,
      play: o.play.find((x) => x.code === t.Abbrev) ?? null,
      missing: [...ch.missing].sort((a, b) => RANK[a.status] - RANK[b.status] || b.toiPerGame - a.toiPerGame).slice(0, 6), fresh: ch.fresh.slice(0, 3), pieces,
      goalie: gs ? { name: gs.name, gp: gs.gp, gsax: gs.gsax } : null,
    };
  };
  const away = side(p.Away, p["Away Win %"] / 100), home = side(p.Home, p["Home Win %"] / 100);
  return away && home ? { id: p.game_id, date: p.Date, start: o.start ?? null, away, home } : null;
}

/** "close to a coin flip" under 55%, "a slight favourite" to 60%, then "a clear favourite" by words only (no colour). */
export function favouriteWord(c: number): string {
  const f = Math.max(c, 1 - c);
  return f < 0.55 ? "close to a coin flip" : f < 0.6 ? "a slight favourite" : f < 0.7 ? "a moderate favourite" : "a strong favourite";
}

const STATUS: Record<OutStatus, string> = { scratch: "healthy scratch", injured: "injured", "day-to-day": "day-to-day", out: "likely injured", "off roster": "off the NHL roster" };
const RANK: Record<OutStatus, number> = { injured: 0, "day-to-day": 1, out: 1, "off roster": 2, scratch: 3 };
const missingText = (m: Absence) => `${m.name} (${m.pos}): ${STATUS[m.status]}${m.missed >= 2 ? `, ${m.missed} straight` : ""}`;
const when = (start: string | null) =>
  start ? new Date(start).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" }) + " PT" : "";

export function gamePreviewCard(g: GamePreview, level: number): Post {
  const W = 1080, H = 1350, pad = 56, full = W - 2 * pad;
  const fav = g.home.chance >= g.away.chance ? g.home : g.away, dog = fav === g.home ? g.away : g.home;
  const word = favouriteWord(fav.chance);
  const headline = Math.abs(fav.chance - 0.5) < 0.05
    ? `${g.away.code} at ${g.home.code} looks like a coin flip.`
    : `${fav.code} is ${word} over ${dog.code}.`;
  const sub = `Pre-game chance to win: ${fav.code} ${pct(fav.chance)}, ${dog.code} ${pct(dog.chance)}. Lineups aren't confirmed yet.`;
  const kicker = `${g.away.code} at ${g.home.code} · ${day(g.date)}${g.start ? " · " + when(g.start) : ""}`;

  const h = para(pad, 166, headline, { size: 54, lh: 62, family: HEAD, weight: 700, max: full, lines: 2 });
  const sb = para(pad, h.end + 44, sub, { size: 23, max: full, fill: C.text2, lines: 2 });
  let body = header(W, pad, kicker) + band(pad, pad + 40, full, g.home.code) + h.svg + sb.svg;

  // win-chance bar: away on the left, home on the right (grey tones: a win chance is not a "clear" claim)
  let y = sb.end + 46;
  const bh = 34, aw = Math.round(full * g.away.chance);
  body += `<rect x="${pad}" y="${y}" width="${aw}" height="${bh}" rx="6" fill="${g.away.chance >= g.home.chance ? C.greyMark : C.zone}"/>`
    + `<rect x="${pad + aw + 3}" y="${y}" width="${full - aw - 3}" height="${bh}" rx="6" fill="${g.home.chance > g.away.chance ? C.greyMark : C.zone}"/>`
    + text(pad + 14, y + 25, `${g.away.code} ${pct(g.away.chance)}`, { size: 22, family: HEAD, weight: 700, fill: g.away.chance >= g.home.chance ? C.white : C.ink })
    + text(W - pad - 14, y + 25, `${pct(g.home.chance)} ${g.home.code}`, { size: 22, family: HEAD, weight: 700, fill: g.home.chance > g.away.chance ? C.white : C.ink, anchor: "end" });
  y += bh + 60;

  // two columns; each section is as tall as the taller of the two so the rows line up
  const colW = (full - 48) / 2, cx = [pad, pad + colW + 48];
  const cols = [g.away, g.home];
  const LAB = 17, BIG = 23, LH = 29;
  const lines = (items: string[]) => items.flatMap((it) => wrap(it, BIG, colW).slice(0, 2));
  const list = (x: number, ly: number, label: string, items: string[]) => {
    const ls = lines(items);
    return { svg: text(x, ly, label, { size: LAB, weight: 600, fill: C.grey }) + ls.map((l, k) => text(x, ly + 36 + k * LH, l, { size: BIG, fill: C.text2 })).join(""), h: 36 + ls.length * LH };
  };
  const missItems = (t: PreviewTeam) => (t.missing.length ? t.missing.map(missingText) : ["Nobody who regularly dresses"]);
  const newItems = (t: PreviewTeam) => (t.fresh.length ? t.fresh.map((m) => `${m.name} (${m.pos}): ${m.gp} game${m.gp === 1 ? "" : "s"} with ${t.code} this season`) : ["Nobody new on the roster"]);
  const hMiss = Math.max(...cols.map((t) => list(0, 0, "", missItems(t)).h)), hNew = Math.max(...cols.map((t) => list(0, 0, "", newItems(t)).h));
  const GAP = 30;
  let out = "";
  cols.forEach((t, i) => {
    const x = cx[i];
    let cy = y;
    out += coded(x, cy, t.code, { size: 46, weight: 700, fill: C.ink })
      + text(x + colW, cy, i === 0 ? "AWAY" : "HOME", { size: LAB, weight: 600, fill: C.grey, anchor: "end" });
    cy += 52;
    out += text(x, cy, `ELO ${t.elo}  ·  ${t.record}`, { size: 28, family: HEAD, weight: 600 });
    cy += 56;
    if (t.play?.xg.share != null) {
      const v = t.play.verdict, col = v === "good" ? C.blue : v === "bad" ? C.red : C.grey;
      const words = v === "good" ? "clearly above 50%" : v === "bad" ? "clearly below 50%" : "still in the grey area";
      out += text(x, cy, "5V5 XG SHARE", { size: LAB, weight: 600, fill: C.grey })
        + runs(x, cy + 36, [{ s: pct(t.play.xg.share, 1), weight: 700, fill: col, family: HEAD }, { s: `  ${words}`, fill: C.text2 }], BIG + 2);
    }
    cy += 36 + GAP + 30;
    out += list(x, cy, "OUT OR SCRATCHED", missItems(t)).svg;
    cy += hMiss + GAP;
    out += list(x, cy, "CALLED UP", newItems(t)).svg;
    cy += hNew + GAP;
    out += text(x, cy, "BIGGEST PIECES (PELO)", { size: LAB, weight: 600, fill: C.grey });
    cy += 42;
    for (const p of t.pieces) {
      const lo = p.se == null ? null : p.pelo - zFor(level as Level) * p.se, hi = p.se == null ? null : p.pelo + zFor(level as Level) * p.se;
      const col = lo != null && lo > 0 ? C.blue : hi != null && hi < 0 ? C.red : C.ink;
      out += text(x, cy, `${p.name.split(" ")[0][0]}. ${lastName(p.name)}`, { size: 27, family: HEAD, weight: 700, max: colW - 160 })
        + text(x + colW, cy, `${signed(p.pelo)}${p.se != null ? ` ±${(zFor(level as Level) * p.se).toFixed(1)}` : ""}`, { size: 27, family: HEAD, weight: 700, fill: col, anchor: "end" });
      cy += 42;
    }
    cy += GAP - 10;
    if (t.goalie) {
      out += text(x, cy, "LAST IN NET", { size: LAB, weight: 600, fill: C.grey })
        + text(x, cy + 36, t.goalie.name, { size: BIG, weight: 500, max: colW })
        + text(x, cy + 36 + LH, `${signed(t.goalie.gsax)} goals saved above expected, ${t.goalie.gp} games`, { size: 21, fill: C.text2, max: colW });
    }
  });
  body += out;
  body += `<line x1="${W / 2}" x2="${W / 2}" y1="${y - 36}" y2="${H - pad - 80}" stroke="${C.line}"/>`;
  body += footer(W, H, pad, `Out = a regular not playing who isn't on the game sheet's healthy-scratch list (injured, IR or not with the team); injuries named by the team are marked. pELO = ELO points a player adds per game, range at ${level}%. Coloured only when it's clear. Not affiliated with the NHL.`, true);

  const parts: CaptionParts = {
    lines: [
      headline,
      `Pre-game chance to win: ${g.away.code} ${pct(g.away.chance)}, ${g.home.code} ${pct(g.home.chance)}.`,
      ...[g.away, g.home].map((t) => t.missing.filter((m) => m.status !== "scratch").length ? `${t.code} without: ${t.missing.filter((m) => m.status !== "scratch").map((m) => `${lastName(m.name)}${m.status === "injured" ? " (injured)" : m.status === "day-to-day" ? " (day-to-day)" : ""}`).join(", ")}.` : ""),
      ...[g.away, g.home].map((t) => t.fresh.length ? `${t.code} called up: ${t.fresh.map((m) => lastName(m.name)).join(", ")}.` : ""),
      ...[g.away, g.home].map((t) => t.play?.xg.share != null ? `${t.code} 5v5 xG share ${pct(t.play.xg.share, 1)}.` : ""),
    ],
    must: 2, link: `${SITE}/teams/${g.home.code}`,
  };
  const alt = `${headline} Win chances for ${g.away.code} and ${g.home.code}, each team's ELO, record and 5v5 expected-goals share, regulars missing from recent lineups, new faces, and their biggest lineup pieces by pELO.`;
  return { kind: `game-preview-${g.id}`, title: `${g.away.code} at ${g.home.code} preview`, due: false, why: "On demand", svg: svg(W, H, body), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}
