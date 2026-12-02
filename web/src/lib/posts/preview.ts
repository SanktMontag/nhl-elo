// "Game preview" post: one upcoming game, both teams side by side: the model's win chance, each team's season
// (ELO, record, 5v5 xG share with its range), lineup changes inferred from who dressed lately, and each team's
// biggest lineup pieces by pELO. Plain TypeScript: data comes in as arrays from the published files, a card comes out as SVG.
//
// The NHL publishes no injury feed we can read. Out/scratched is inferred: a regular who
// has sat out the team's last 2+ games and is still on the team. The reason (injury, scratch, rest) is unknown; the
// card says so. "New in the lineup" is a player with a handful of NHL games who dressed in the team's last 3.

import type { GameRow, GoalieRow, RatingRow, SkaterRow } from "../../data.ts";
import { zFor, type Level } from "../confidence.ts";
import { goaliePelo, skaterPelo } from "../pelo.ts";
import type { RecordVsPlay } from "../overview.ts";
import { fullCaption, type Post } from "./cards.ts";
import type { CaptionParts } from "./platforms.ts";
import { C, HEAD, band, coded, stripe, day, footer, header, para, pct, signed, svg, text, wrap } from "./svg.ts";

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
export interface Piece { name: string; pos: string; pelo: number; se: number | null; lowest?: boolean }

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
export interface GoalieProj { game_id: number; team: string; player_id: number; name: string; p: number; basis: "model" | "share" }

export interface PreviewTeam {
  /** Projected starters, most likely first (only those above 10%), or [] when there is no projection. */
  likely: { name: string; p: number }[];
  effect: LineupEffect;
  code: string; name: string; elo: number; record: string; chance: number; play: RecordVsPlay | null;
  missing: Absence[]; fresh: Newcomer[]; pieces: Piece[]; goalie: { name: string; gp: number; gsax: number } | null;
}
export interface GamePreview {
  id: number; date: string; start: string | null; away: PreviewTeam; home: PreviewTeam;
  /** Home win chance if the lineup effects are added on the log-odds scale, as the model itself does (a rough estimate). */
  adjHome: number;
  replacement: Replacement;
}

/**
 * How much the expected lineup differs from what the model assumes. The model's pre-game chance already uses each team's last
 * lineup minus the players ESPN lists as injured (and weights goalies by start probability), so only what it can't see counts:
 *   effect = Σ pELO × (1 if in tonight's lineup − 1 if in the model's lineup)   (skaters only)
 * Tonight's lineup = who dressed in the last game, minus those out (ESPN list plus game-sheet/roster inference), plus call-ups
 * (a rated call-up counts at his own rating; one with no rating yet counts at replacement level). Range from the pELO
 * ranges of the players who changed (null if one has none).
 */
export function lineupEffect(rows: GameRow[], out: Set<number>, espnOut: Set<number>, fresh: { id: number; pos: string; gp: number }[], lastGame: Set<number>,
  pelo: Map<number, { pelo: number; se: number | null; name: string }>, repl: Replacement): LineupEffect {
  const goalies = new Set(rows.filter((r) => r.pos === "G").map((r) => r.player_id));
  const skaters = [...lastGame].filter((id) => !goalies.has(id));
  const model = new Set(skaters.filter((id) => !espnOut.has(id)));
  const tonight = new Set(skaters.filter((id) => !out.has(id)));
  let elo = 0, variance = 0, seOk = true;
  const moves: { name: string; d: number }[] = [];
  // a call-up with a rating counts at his own pELO (tested: valuing everyone below it didn't help); one with no pELO yet is
  // valued at replacement level, the bottom-decile mean for his position (tested: slightly better than counting him as average)
  for (const f of fresh) {
    if (f.pos === "G") continue;   // goalies come from the model's start probabilities
    const pe = pelo.get(f.id), r = repl[f.pos === "D" ? "D" : "F"];
    const v = pe ? pe.pelo : r.pelo;
    elo += v;
    if (pe) { if (pe.se == null) seOk = false; else variance += pe.se ** 2; }
    else variance += r.sd ** 2;
    moves.push({ name: pe ? pe.name : "call-up (no rating yet, replacement level)", d: v });
    model.delete(f.id); tonight.delete(f.id);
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
  pred: { Date: string; Away: string; Home: string; "Away Win %": number; "Home Win %": number; game_id: number }[];
  teams: { Team: string; Abbrev: string; ELO: number; W: number; L: number; OTL: number }[];
  play: RecordVsPlay[]; skaters: SkaterRow[]; goalies: GoalieRow[]; ratings: RatingRow[]; logs: Map<string, GameRow[]>;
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
    const espnOut = new Set(mine.filter((x) => x.status === "injured").map((x) => x.player_id));   // what the model already removes
    // who dressed in the team's most recent game (the best guide to tonight) and isn't on the missing list
    const games = [...new Set(rows.map((r) => r.game_id))].sort((a, b) => a - b);
    const lastGame = new Set(rows.filter((r) => r.game_id === games[games.length - 1]).map((r) => r.player_id));
    const ranked = o.skaters.filter((s) => s.team === t.Abbrev && lastGame.has(s.player_id) && !out.has(s.player_id))
      .map((s) => ({ s, pe: skaterPelo(s, rating.get(s.player_id)) })).filter((x) => x.pe)
      .sort((a, b) => b.pe!.pelo - a.pe!.pelo);
    const piece = (x: (typeof ranked)[number], lowest = false): Piece => ({ name: x.s.name, pos: x.s.pos, pelo: x.pe!.pelo, se: x.pe!.se, lowest });
    const pieces: Piece[] = [...ranked.slice(0, 1).map((x) => piece(x)), ...(ranked.length > 1 ? [piece(ranked[ranked.length - 1], true)] : [])];
    const gk = rows.filter((r) => r.pos === "G").sort((a, b) => b.date.localeCompare(a.date) || b.game_id - a.game_id)[0];
    const gs = gk ? o.goalies.find((g) => g.player_id === gk.player_id) : null;
    const likely = (o.goalieProj ?? []).filter((x) => x.game_id === o.gameId && x.team === t.Abbrev && x.p >= 0.1)
      .sort((a, b) => b.p - a.p).slice(0, 2).map((x) => ({ name: x.name, p: x.p }));
    return {
      likely, code: t.Abbrev, name: t.Team, elo: t.ELO, record: `${t.W}–${t.L}–${t.OTL}`, chance,
      play: o.play.find((x) => x.code === t.Abbrev) ?? null,
      missing: [...ch.missing].sort((a, b) => RANK[a.status] - RANK[b.status] || b.toiPerGame - a.toiPerGame).slice(0, 6), fresh: ch.fresh.slice(0, 3), pieces,
      goalie: gs ? { name: gs.name, gp: gs.gp, gsax: gs.gsax } : null,
      effect: lineupEffect(rows, out, espnOut, ch.fresh.map((f) => ({ id: f.id, pos: f.pos, gp: f.gp })), lastGame, peloOf, repl),
    };
  };
  const away = side(p.Away, p["Away Win %"] / 100), home = side(p.Home, p["Home Win %"] / 100);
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
const when = (start: string | null) =>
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
  const top = h.end + 34, aw = Math.round((full - 6) * ac), bh = 92;
  const sides = [{ t: g.away, c: ac, x: pad, anchor: "start" as const }, { t: g.home, c: hc, x: W - pad, anchor: "end" as const }];
  const SW = 16, SG = 18; // a tall team stripe on each outer edge, the label and percentage tucked inside it
  for (const s of sides) {
    const st = stripe(s.anchor === "start" ? s.x : s.x - SW, top - 8, 192, s.t.code, SW);
    const tx = s.anchor === "start" ? s.x + SW + SG : s.x - SW - SG;
    body += st.svg
      + text(tx, top + 24, `${s.t.code} · ${s === sides[0] ? "AWAY" : "HOME"}`, { size: 24, weight: 600, fill: C.grey, anchor: s.anchor })
      + text(tx, top + 170, pct(s.c), { size: 170, family: HEAD, weight: 700, fill: s.c >= 0.5 ? C.ink : C.grey, anchor: s.anchor });
  }
  const by = top + 204;
  body += `<rect x="${pad}" y="${by}" width="${aw}" height="${bh}" rx="10" fill="${ac >= hc ? C.ink : C.zone}"/>`
    + `<rect x="${pad + aw + 6}" y="${by}" width="${full - aw - 6}" height="${bh}" rx="10" fill="${hc > ac ? C.ink : C.zone}"/>`;
  const s2 = para(pad, by + bh + 46, `Projected lineups (a rough estimate). Before lineup news the model had ${g.away.code} ${pct(g.away.chance)}, ${g.home.code} ${pct(g.home.chance)}.`, { size: 22, max: full, fill: C.text2, lines: 2 });
  body += s2.svg;
  const y = s2.end + 70;

  // two quieter columns: last names only, short lists
  const colW = (full - 48) / 2, cx = [pad, pad + colW + 48];
  const LAB = 19, BIG = 28, LH = 35;
  const names = (xs: { name: string }[], max: number) => {
    const n = xs.slice(0, max).map((m) => lastName(m.name)).join(", ");
    return n + (xs.length > max ? ` +${xs.length - max} more` : "");
  };
  const block = (x: number, ly: number, label: string, txt: string) => {
    const ls = wrap(txt, BIG, colW).slice(0, 2);
    return { svg: text(x, ly, label, { size: LAB, weight: 600, fill: C.grey }) + ls.map((l, k) => text(x, ly + 38 + k * LH, l, { size: BIG, fill: C.ink })).join(""), h: 38 + ls.length * LH };
  };
  const hurt = (t: PreviewTeam) => t.missing.filter((m) => m.status !== "scratch");
  const scr = (t: PreviewTeam) => t.missing.filter((m) => m.status === "scratch");
  const outTxt = (t: PreviewTeam) => (hurt(t).length ? names(hurt(t), 5) : "Nobody regular");
  const hOut = Math.max(...[g.away, g.home].map((t) => block(0, 0, "", outTxt(t)).h));
  let out = "";
  [g.away, g.home].forEach((t, i) => {
    const x = cx[i];
    let cy = y;
    out += coded(x, cy, t.code, { size: 44, weight: 700, fill: C.ink })
      + text(x + colW, cy, `ELO ${t.elo} · ${t.record}`, { size: 24, family: HEAD, weight: 600, anchor: "end" });
    cy += 60;
    const e = t.effect, rng = e.se == null ? null : zFor(level as Level) * e.se;
    const ecol = rng != null && Math.abs(e.elo) > rng ? (e.elo > 0 ? C.blue : C.red) : C.ink;
    out += text(x, cy, "LINEUP VS MODEL", { size: LAB, weight: 600, fill: C.grey })
      + text(x + colW, cy + 4, `${signed(e.elo)}${rng != null ? ` ±${rng.toFixed(1)}` : ""} ELO`, { size: 34, family: HEAD, weight: 700, fill: ecol, anchor: "end" });
    cy += 54;
    if (t.play?.xg.share != null) {
      const v = t.play.verdict, col = v === "good" ? C.blue : v === "bad" ? C.red : C.grey;
      const words = v === "good" ? "clearly above 50%" : v === "bad" ? "clearly below 50%" : "grey area";
      out += text(x, cy, "5V5 XG SHARE", { size: LAB, weight: 600, fill: C.grey })
        + text(x + colW, cy + 4, `${pct(t.play.xg.share, 1)} · ${words}`, { size: 26, family: HEAD, weight: 700, fill: col, anchor: "end" });
    }
    cy += 66;
    const o = block(x, cy, "OUT", outTxt(t));
    out += o.svg;
    cy += hOut + 22;
    const sc = scr(t);
    if (sc.length) out += text(x, cy, `Healthy scratch: ${names(sc, 2)}`, { size: 23, fill: C.text2, max: colW });
    cy += 50;
    out += block(x, cy, "CALLED UP", t.fresh.length ? names(t.fresh, 3) : "Nobody").svg;
    cy += 38 + LH + 30;
    out += text(x, cy, "BEST AND WORST PELO", { size: LAB, weight: 600, fill: C.grey });
    cy += 44;
    for (const p of t.pieces) {
      const lo = p.se == null ? null : p.pelo - zFor(level as Level) * p.se, hi = p.se == null ? null : p.pelo + zFor(level as Level) * p.se;
      const col = lo != null && lo > 0 ? C.blue : hi != null && hi < 0 ? C.red : C.ink;
      out += text(x, cy, lastName(p.name), { size: 30, family: HEAD, weight: 700, max: colW - 190 })
        + text(x + colW, cy, `${signed(p.pelo)}${p.se != null ? ` ±${(zFor(level as Level) * p.se).toFixed(1)}` : ""}`, { size: 30, family: HEAD, weight: 700, fill: col, anchor: "end" });
      cy += 44;
    }
    if (t.likely.length) out += text(x, cy + 10, `Likely in net: ${t.likely.map((l) => `${lastName(l.name)} ${Math.round(l.p * 100)}%`).join(", ")}`, { size: 23, fill: C.text2, max: colW });
    else if (t.goalie) out += text(x, cy + 10, `In net last game: ${lastName(t.goalie.name)}`, { size: 23, fill: C.text2, max: colW });
  });
  body += out;
  body += `<line x1="${W / 2}" x2="${W / 2}" y1="${y - 36}" y2="${H - pad - 76}" stroke="${C.line}"/>`;
  const R = g.replacement;
  body += footer(W, H, pad, `Out: a regular not on the game sheet's scratch list (injured, IR or away). Lineup effect: tonight's expected lineup vs the lineup the model already assumes (last game minus ESPN-listed injuries); call-ups with no rating yet count at replacement level, the bottom-decile mean (F ${signed(R.F.pelo)}, D ${signed(R.D.pelo)}, G ${signed(R.G.pelo)}). pELO = ELO per game. Ranges at ${level}%. Not affiliated with the NHL.`, true);

  const parts: CaptionParts = {
    lines: [
      headline,
      `Chance to win with projected lineups (rough estimate): ${g.away.code} ${pct(ac)}, ${g.home.code} ${pct(hc)}.`,
      `The model's pre-game chance, before lineup news: ${g.away.code} ${pct(g.away.chance)}, ${g.home.code} ${pct(g.home.chance)}.`,
      ...[g.away, g.home].map((t) => t.missing.filter((m) => m.status !== "scratch").length ? `${t.code} without: ${t.missing.filter((m) => m.status !== "scratch").map((m) => `${lastName(m.name)}${m.status === "injured" ? " (injured)" : m.status === "day-to-day" ? " (day-to-day)" : ""}`).join(", ")}.` : ""),
      ...[g.away, g.home].map((t) => t.fresh.length ? `${t.code} called up: ${t.fresh.map((m) => lastName(m.name)).join(", ")}.` : ""),
      ...[g.away, g.home].map((t) => t.play?.xg.share != null ? `${t.code} 5v5 xG share ${pct(t.play.xg.share, 1)}.` : ""),
    ],
    must: 2, link: `${SITE}/teams/${g.home.code}`,
  };
  const alt = `${headline} Win chances for ${g.away.code} and ${g.home.code}, each team's ELO, record and 5v5 expected-goals share, regulars missing from recent lineups, new faces, and their biggest lineup pieces by pELO.`;
  return { kind: `game-preview-${g.id}`, title: `${g.away.code} at ${g.home.code} preview`, due: false, why: "On demand", svg: svg(W, H, body), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}
