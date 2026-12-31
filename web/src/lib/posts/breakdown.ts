// "Player breakdown" post: every player in one team's game against his own usual range — HockeyStatCards' game card
// asks how good each player was; this asks whether the night was really unusual for him or just noise.
//
// Skaters: 5v5 on-ice expected goals for minus against in this game. His usual range comes from his other games this
// season (leave-one-out): typical = his own rate × this game's 5v5 minutes, and the spread scales with √minutes (random
// chances pile up like a Poisson count): range = typical ± z × sd × √(minutes / 60). sd is the spread of
// (net − typical) / √(minutes / 60) over his other games, blended with the league's (see spread()). Goalies: goals saved above expected, with the band an average
// goalie stays inside by luck on those same shots (goalieRange()), their high-danger shots and goals, and a tick at what his talent rating expects. Plain TypeScript.

import type { GameRow, RatingRow } from "../../data.ts";
import { mostInvolved, stLine, stSkaters, UNIT_EXT, UNIT_MAX, UNIT_TICKS, unitBar, word, type StLine, type StpRow, type StRow, type StSkater } from "../specialTeams.ts";
import { fullCaption, type Post } from "./cards.ts";
import type { CaptionParts } from "./platforms.ts";
import { band, C, day, footer, HEAD, header, keyPic, runs, signed, svg, text, width } from "./svg.ts";

const SITE = "greyareahockey.com";
const MIN_GAMES = 5;          // other games with 3+ 5v5 minutes needed for a usual range
const FORWARD = new Set(["C", "L", "R", "F"]);   // F: a PWHL forward whose exact position the feed leaves out

// How much a skater swings around his typical night, per √hour of 5v5. A few weeks of games measure that badly (a
// range could double after a trade on luck alone), so the league's spread counts as SPREAD_PRIOR_GAMES extra games
// next to his own. Only the width is blended; the typical night stays his. LEAGUE_SPREAD2 is the league's pooled
// variance (0.88, 0.88 and 0.91 in 2026-27, 2024-25 and 2025-26). Tested on 97,000 player games, predicting each from
// the ones before it: 10.7% fell outside the 90% range, against 12.7% with his own spread alone.
export const SPREAD_PRIOR_GAMES = 40;
const LEAGUE_SPREAD2 = 0.89;

/** Another league's settings: its pooled variance, how much wider to draw the usual range because who was on the ice is less
 *  certain there, and the share of ordinary nights that then land outside at 90%. */
export interface Tuning { spread2: number; widen: number; outside: number }

/** His blended variance, from each game's (net − typical) / √hours. */
const spread = (scaled: number[], league = LEAGUE_SPREAD2) =>
  (scaled.reduce((s, v) => s + v * v, 0) + SPREAD_PRIOR_GAMES * league) / (scaled.length - 1 + SPREAD_PRIOR_GAMES);
const short = (name: string) => {
  const [first, ...rest] = name.split(" ");
  return rest.length ? `${first[0]}. ${rest.join(" ")}` : name;
};
const mmss = (min: number) => { const s = Math.round(min * 60); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

export interface SkaterLine {
  id: number; name: string; pos: string; toi5: number; net: number; g: number; ixg: number;
  a: number; ppMin: number; pkMin: number; ppG: number; ppA: number;   // assists; special-teams minutes; power-play points (0 without the player file)
  typical: number | null; lo: number | null; hi: number | null; games: number;
  call: "above" | "below" | "usual" | "few games";
}
/** No range because the night was short, not for want of games (PWHL only). */
export const tooShort = (l: SkaterLine) => l.call === "few games" && l.games >= MIN_GAMES;
export interface GoalieLine {
  name: string; ga: number; xga: number; gsax: number; lo: number; hi: number; expected: number | null; call: "above" | "below" | "usual";
  hdSa: number | null; hdGa: number | null;
  /** Chance an average goalie does at least this well on these shots (ties count half): smaller = a better night. */
  chance: number;
}
export interface Breakdown {
  id: number; date: string; team: string; opp: string; home: boolean; gf: number; ga: number; extra: string;
  forwards: SkaterLine[]; defence: SkaterLine[]; goalies: GoalieLine[]; level: number;
  /** Special teams: the power play and kill against their usual, and the skaters most involved. Null without the data or on a night with neither. */
  units: { pp: StLine; pk: StLine } | null; involved: StSkater[];
  /** Set when the skaters' ranges use another league's settings (PWHL). */
  tuning?: Tuning;
  /** Whether power-play points are known for this game (the player file is published). */
  ppKnown: boolean;
}

/**
 * One game against a skater's usual range, from his other games (those with 3+ 5v5 minutes and a shift chart):
 * typical = his rate × this game's 5v5 minutes, range = typical ± z × sd × √(minutes / 60), sd from spread().
 */
export function usualRange(toi5: number, net: number, otherGames: GameRow[], z: number, tuning?: Tuning):
  { typical: number | null; lo: number | null; hi: number | null; call: SkaterLine["call"]; games: number } {
  const others = otherGames.filter((x) => (x.toi_5v5 ?? 0) >= 3 && x.has_shifts);
  // with rough shifts, one misplaced change can make or break a night this short (tested from 3 minutes up)
  if (tuning && toi5 < 3) return { typical: null, lo: null, hi: null, call: "few games", games: others.length };
  if (others.length < MIN_GAMES) return { typical: null, lo: null, hi: null, call: "few games", games: others.length };
  const t = others.reduce((s, x) => s + (x.toi_5v5 ?? 0), 0);
  const rate = others.reduce((s, x) => s + (x.oi_xgf_5v5 ?? 0) - (x.oi_xga_5v5 ?? 0), 0) / t;   // per minute
  const scaled = others.map((x) => ((x.oi_xgf_5v5 ?? 0) - (x.oi_xga_5v5 ?? 0) - rate * (x.toi_5v5 ?? 0)) / Math.sqrt((x.toi_5v5 ?? 0) / 60));
  const typical = rate * toi5, m = z * (tuning?.widen ?? 1) * Math.sqrt(spread(scaled, tuning?.spread2) * (toi5 / 60)), lo = typical - m, hi = typical + m;
  return { typical, lo, hi, call: net > hi ? "above" : net < lo ? "below" : "usual", games: others.length };
}

/**
 * A stretch of games against the same skater's earlier games: typical = his earlier rate × the stretch's 5v5 minutes.
 * The range allows for noise in the stretch and in that earlier rate. Needs 5+ games in the stretch and 10+ before it.
 */
export function usualStretch(stretch: GameRow[], earlierGames: GameRow[], z: number):
  { net: number; typical: number | null; lo: number | null; hi: number | null; call: SkaterLine["call"] } {
  const netOf = (x: GameRow) => (x.oi_xgf_5v5 ?? 0) - (x.oi_xga_5v5 ?? 0);
  const toi = stretch.reduce((s, x) => s + (x.toi_5v5 ?? 0), 0), net = stretch.reduce((s, x) => s + netOf(x), 0);
  const earlier = earlierGames.filter((x) => (x.toi_5v5 ?? 0) >= 3 && x.has_shifts);
  if (earlier.length < 10 || stretch.length < MIN_GAMES) return { net, typical: null, lo: null, hi: null, call: "few games" };
  const t = earlier.reduce((s, x) => s + (x.toi_5v5 ?? 0), 0), rate = earlier.reduce((s, x) => s + netOf(x), 0) / t;
  const scaled = earlier.map((x) => (netOf(x) - rate * (x.toi_5v5 ?? 0)) / Math.sqrt((x.toi_5v5 ?? 0) / 60));
  const v = spread(scaled);
  const typical = rate * toi, m = z * Math.sqrt(v * (toi / 60) + (v * (toi / 60) ** 2) / (t / 60));
  const lo = typical - m, hi = typical + m;
  return { net, typical, lo, hi, call: net > hi ? "above" : net < lo ? "below" : "usual" };
}

/**
 * An average goalie's luck range for one night, in goals saved above expected. From the chance of allowing 0, 1, 2 ...
 * goals on these shots: a goal count is inside the range unless it, or something more extreme, happens less than
 * (100 − level) / 2 percent of the time. Edges sit half a goal past the last count inside. Not symmetric: goals are
 * whole numbers with a long tail. Older exports without the distribution fall back to ± z × √xGA.
 */
export function goalieRange(dist: string | number | null | undefined, xga: number, ga: number, z: number, level: number) {
  const gsax = xga - ga;
  const p = dist == null || dist === "" ? [] : String(dist).split(";").map(Number);
  if (!p.length || p.some((v) => !Number.isFinite(v))) {
    const m = z * Math.sqrt(Math.max(xga, 0));
    const chance = 1 / (1 + Math.exp((1.7 * gsax) / Math.sqrt(Math.max(xga, 0.5))));   // logistic stand-in for the normal
    return { lo: -m, hi: m, chance, call: gsax > m ? "above" as const : gsax < -m ? "below" as const : "usual" as const };
  }
  const alpha = (1 - level / 100) / 2;
  let fewest = 0, below = p[0];                           // below = P(goals <= fewest)
  while (below <= alpha && fewest < p.length - 1) below += p[++fewest];
  let most = 0, under = 0;                                // 1 − under = P(goals >= most)
  while (most < p.length - 1 && 1 - (under + p[most]) > alpha) under += p[most++];
  const chance = p.slice(0, ga).reduce((s, v) => s + v, 0) + (p[ga] ?? 0) / 2;
  return {
    chance, lo: xga - (most + 0.5), hi: xga - Math.max(fewest - 0.5, 0),
    call: ga < fewest ? "above" as const : ga > most ? "below" as const : "usual" as const,
  };
}

/** "High-danger: 2 of 3 scored", or null when the export doesn't carry it. */
export const highDanger = (g: GoalieLine): string | null =>
  g.hdSa == null || g.hdGa == null ? null : g.hdSa === 0 ? "No high-danger shots" : `High-danger: ${g.hdGa} of ${g.hdSa} scored`;

export function breakdown(o: {
  gameId: number; team: string; opp: string; home: boolean; date: string; gf: number; ga: number; extra: string;
  rows: GameRow[]; ratings: RatingRow[]; z: number; level: number; st?: StRow[]; stp?: StpRow[]; tuning?: Tuning;
}): Breakdown {
  const pp = new Map((o.stp ?? []).filter((r) => r.game_id === o.gameId && r.team === o.team).map((r) => [r.player_id, r]));
  const season = o.rows.filter((r) => r.team === o.team);
  const game = season.filter((r) => r.game_id === o.gameId);
  const lines: SkaterLine[] = game.filter((r) => r.pos !== "G" && (r.toi_5v5 ?? 0) > 0).map((r) => {
    const toi5 = r.toi_5v5 ?? 0, net = (r.oi_xgf_5v5 ?? 0) - (r.oi_xga_5v5 ?? 0);
    const others = season.filter((x) => x.player_id === r.player_id && x.game_id !== o.gameId);
    const { typical, lo, hi, call, games } = usualRange(toi5, net, others, o.z, o.tuning);
    return { id: r.player_id, name: r.name, pos: r.pos, toi5, net, g: r.g ?? 0, ixg: r.ixg ?? 0, a: r.a ?? 0, ppMin: r.toi_pp ?? 0, pkMin: r.toi_pk ?? 0,
      ppG: pp.get(r.player_id)?.pp_g ?? 0, ppA: pp.get(r.player_id)?.pp_a ?? 0, typical, lo, hi, games, call };
  });
  const byNet = (a: SkaterLine, b: SkaterLine) => b.net - a.net;
  const uPP = stLine(o.st ?? [], o.gameId, o.team, "pp", o.z), uPK = stLine(o.st ?? [], o.gameId, o.team, "pk", o.z);
  const talent = new Map(o.ratings.map((r) => [r.player_id, r.gk_saved_per100]));
  const goalies: GoalieLine[] = game.filter((r) => r.pos === "G" && (r.toi ?? 0) > 0).map((r) => {
    const xga = r.xga_faced ?? 0, gsax = r.gsax ?? 0, ga = r.ga ?? 0;
    const t = talent.get(r.player_id);
    return { name: r.name, ga, xga, gsax, ...goalieRange(r.gk_dist, xga, ga, o.z, o.level),
      expected: t == null ? null : (t / 100) * xga, hdSa: r.hd_sa ?? null, hdGa: r.hd_ga ?? null };
  });
  return {
    id: o.gameId, date: o.date, team: o.team, opp: o.opp, home: o.home, gf: o.gf, ga: o.ga, extra: o.extra,
    forwards: lines.filter((l) => FORWARD.has(l.pos)).sort(byNet), defence: lines.filter((l) => l.pos === "D").sort(byNet),
    goalies, level: o.level, tuning: o.tuning, units: uPP && uPK && uPP.minutes + uPK.minutes > 0 ? { pp: uPP, pk: uPK } : null,
    involved: mostInvolved(stSkaters(game, o.stp ?? [], o.gameId, o.team)), ppKnown: (o.stp ?? []).some((r) => r.game_id === o.gameId),
  };
}

/** Fixed scales, the same on every card, so bars can be compared between games and teams. A night past the edge ends
 *  in an arrow. Skaters in xG (on-ice for − against); goalies in goals saved above expected, in their own panel. */
export const SKATER_EXT = 1.6, GOALIE_EXT = 3.5;   // drawn width; bars stop at the outer tick (MAX) and get an arrow past it
export const SKATER_MAX = 1.5, GOALIE_MAX = 3;
export const SKATER_TICKS = [-1.5, -1, -0.5, 0, 0.5, 1, 1.5], GOALIE_TICKS = [-3, -2, -1, 0, 1, 2, 3];
/** The card's question, in the headline and the caption. */
export const BREAKDOWN_ASK = "anyone out of the ordinary?";
/** How often an ordinary night lands inside the band, in words: "9 in 10" (90), "4 in 5" (80), "19 in 20" (95), "about 2 in 3" (68),
 *  "half" (50); any other level as a percentage. */
export const often = (level: number) => (level === 90 ? "9 in 10" : level === 95 ? "19 in 20" : level === 80 ? "4 in 5" : level === 68 ? "about 2 in 3" : level === 50 ? "half" : `${level}%`);

const usualOf = (l: StLine) => (l.typical == null ? "" : ` (usual ${l.typical.toFixed(1)})`);

/** The box under the goalies: the power play and kill against their usual on the left (made to the right of 0, allowed
 *  to the left, so right of the tick is good), and the skaters most involved with their minutes on the right. */
function specialTeamsBox(b: Breakdown, units: { pp: StLine; pk: StLine }, y: number, h: number,
  o: { pad: number; W: number; tag: (x: number, cy: number, call: "above" | "below", word?: string) => string; tick: (x: number, cy: number) => string }): string {
  const { pad, W } = o, lw = 440, U = (v: number) => pad + lw / 2 + (Math.max(-UNIT_MAX, Math.min(UNIT_MAX, v)) / UNIT_EXT) * (lw / 2);
  let s = `<rect x="${pad - 12}" y="${y}" width="${W - 2 * pad + 24}" height="${h}" rx="8" fill="none" stroke="${C.line}" stroke-width="2"/>`
    + text(pad, y + 24, "SPECIAL TEAMS · xG MADE OR ALLOWED", { size: 13, weight: 700 })
    + text(pad + lw, y + 24, "right of the tick is good", { size: 13, fill: C.text2, anchor: "end" })
    + UNIT_TICKS.map((t) => text(U(t), y + 48, String(Math.abs(t)), { size: 13, fill: C.grey, anchor: "middle" })).join("");
  [units.pp, units.pk].forEach((l, i) => {
    const cy = y + 74 + i * 72, pp = l.kind === "pp", name = pp ? "Power play" : "Penalty kill", out = l.call === "above" || l.call === "below";
    s += UNIT_TICKS.map((t) => `<line x1="${U(t)}" x2="${U(t)}" y1="${cy - 15}" y2="${cy + 15}" stroke="${t ? C.line : C.mid}" stroke-width="1.5"/>`).join("");
    if (l.call !== "none") {
      const u = unitBar(l), col = l.call === "above" ? C.blue : l.call === "below" ? C.red : C.greyMark, a = U(Math.min(0, u.v)), e = U(Math.max(0, u.v)), dir = pp ? 1 : -1;
      s += `<rect x="${U(u.lo)}" y="${cy - 11}" width="${Math.max(2, U(u.hi) - U(u.lo))}" height="22" rx="4" fill="${C.zone}" opacity="0.55"/>`
        + `<rect x="${a}" y="${cy - 5}" width="${Math.max(2, e - a)}" height="10" rx="3" fill="${col}"/>`
        + (Math.abs(u.v) > UNIT_MAX ? `<path d="M${U(u.v) + dir * 2} ${cy - 8} l${dir * 8} 8 l${-dir * 8} 8 z" fill="${col}"/>` : "") + o.tick(U(u.tick), cy);
    }
    s += text(pad, cy + 34, name, { size: 17, family: HEAD, weight: 700 }) + (out ? o.tag(pad + 100, cy + 28, l.call as "above" | "below", l.call === "above" ? "BETTER" : "WORSE") : "")
      + text(pad + lw, cy + 34, l.minutes <= 0 ? "none tonight" : `${l.goals} ${pp ? (l.goals === 1 ? "goal" : "goals") : "against"} on ${l.xg.toFixed(2)}${l.typical == null ? ", too little time to judge" : `, usual ${l.typical.toFixed(2)}`}`, { size: 15, fill: C.text2, anchor: "end" });
  });
  // minutes: 13 px each, enough for all but the longest nights, whose bars stop at the edge (the time is printed)
  const mx = pad + 500, zx = mx + 285, px = 13, bar = (min: number, max: number) => Math.min(max, min * px);
  s += text(mx, y + 24, "MOST INVOLVED · MINUTES", { size: 13, weight: 700 });
  s += text(zx - 8, y + 48, "Kill", { size: 13, fill: C.grey, anchor: "end" }) + text(zx + 8, y + 48, "Power play", { size: 13, fill: C.grey })
    + `<line x1="${zx}" x2="${zx}" y1="${y + 54}" y2="${y + 58 + b.involved.length * 24}" stroke="${C.mid}" stroke-width="1.5"/>`;
  b.involved.forEach((q, i) => {
    const cy = y + 67 + i * 24, a = bar(q.ppMin, 136), k = bar(q.pkMin, 118);
    s += text(mx, cy + 6, short(q.name), { size: 17, family: HEAD, weight: 600, max: zx - k - 52 - mx })
      + (a > 0 ? `<rect x="${zx}" y="${cy - 7}" width="${a}" height="14" rx="3" fill="${C.greyMark}"/>` + text(zx + a + 8, cy + 5, mmss(q.ppMin), { size: 13, fill: C.grey }) : "")
      + (k > 0 ? `<rect x="${zx - k}" y="${cy - 7}" width="${k}" height="14" rx="3" fill="${C.zone}"/>` + text(zx - k - 8, cy + 5, mmss(q.pkMin), { size: 13, fill: C.grey, anchor: "end" }) : "");
  });
  return s;
}

export function breakdownCard(b: Breakdown): Post {
  const W = 1080, pad = 56;
  const skaters = [...b.forwards, ...b.defence];
  const groups = [["Forwards", b.forwards], ["Defence", b.defence]] as const;
  // with two goalies the panel's small key gives way, so the special-teams box still fits
  const keyH = b.units && b.goalies.length > 1 ? 34 : 0, stH = b.units ? 226 : 0;
  const top = 324, groupH = 30, gRowH = 46, panelH = b.goalies.length ? 96 - keyH + b.goalies.length * gRowH : 0;
  // rows shrink (down to 26) so a full lineup, two goalies and the special-teams box fit the 4:5 post; past that the card grows
  const rowH = Math.max(26, Math.min(40, Math.floor((1350 - top - 2 * groupH - 22 - panelH - stH - 90) / Math.max(1, skaters.length))));
  const H = Math.max(1350, top + 2 * groupH + skaters.length * rowH + 22 + panelH + stH + 90);
  const nameX = pad, tagX = 226, toiX = 344, bx = 372, bw = 400, cx = bx + bw / 2, valX = 856, usX = 924, callX = W - pad, ptX = 954;
  const X = (v: number) => cx + (v / SKATER_EXT) * (bw / 2), GX = (v: number) => cx + (v / GOALIE_EXT) * (bw / 2);
  const hue = (call: string) => (call === "above" ? C.blue : call === "below" ? C.red : null);
  /** A small filled tag (text too, so the call never rests on colour alone). */
  const tag = (x: number, cy: number, call: "above" | "below", word?: string) => {
    const fill = hue(call)!, label = word ?? (call === "above" ? "ABOVE" : "BELOW");
    return `<rect x="${x}" y="${cy - 10}" width="58" height="20" rx="10" fill="${fill}"/>`
      + text(x + 29, cy + 4, label, { size: 11, weight: 700, fill: C.white, anchor: "middle" });
  };
  /** Gridlines with their numbers above, over the rows below. */
  const axis = (S: (v: number) => number, ticks: number[], y: number, h: number, unit = "") => ticks.map((t) =>
    `<line x1="${S(t)}" x2="${S(t)}" y1="${y}" y2="${y + h}" stroke="${t === 0 ? C.mid : C.line}" stroke-width="${t === 0 ? 1.5 : 1}"/>`
    + text(S(t), y - 8, t === 0 ? "0" : `${t > 0 ? "+" : "−"}${Math.abs(t)}`, { size: 13, fill: C.grey, anchor: "middle" })).join("")
    + (unit ? text(S(ticks[ticks.length - 1]) + 16, y - 8, unit, { size: 13, fill: C.grey }) : "");
  const clip = (v: number, e: number) => Math.max(-e, Math.min(e, v));
  const zone = (S: (v: number) => number, e: number, lo: number, hi: number, cy: number) =>
    `<rect x="${S(clip(lo, e))}" y="${cy - 10}" width="${Math.max(2, S(clip(hi, e)) - S(clip(lo, e)))}" height="20" rx="4" fill="${C.zone}" opacity="0.55"/>`;
  const bar = (S: (v: number) => number, e: number, v: number, cy: number, fill: string) => {
    const c = clip(v, e), x0 = S(0), x1 = S(c);
    return `<rect x="${Math.min(x0, x1)}" y="${cy - 6}" width="${Math.max(2, Math.abs(x1 - x0))}" height="12" rx="3" fill="${fill}"/>`
      + (c !== v ? `<path d="M${x1 + (v > 0 ? 2 : -2)} ${cy - 9} l${v > 0 ? 9 : -9} 9 l${v > 0 ? -9 : 9} 9 z" fill="${fill}"/>` : "");
  };
  const tick = (x: number, cy: number) => `<line x1="${x}" x2="${x}" y1="${cy - 11}" y2="${cy + 11}" stroke="${C.ink}" stroke-width="2.5"/>`;
  /** A key picture, as on the player card: a band (left edge at x) with a bar inside it, past its right end or past its
   *  left end, and optionally a tick. s scales it down for the goalie panel. */
  const pic = keyPic;
  /** The key: pictures for the three kinds of night, then one line for the band and tick. Everything starts at kx. */
  const key = () => {
    const y1 = 218, y2 = 258, kx = pad + 12, tx = kx + 84;
    return pic(kx, y1, 0) + text(tx, y1 + 6, "a usual night for him", { size: 17, fill: C.ink })
      + pic(kx + 330, y1, 1) + text(tx + 330, y1 + 6, "unusually good", { size: 17, fill: C.ink })
      + pic(kx + 600, y1, -1) + text(tx + 600, y1 + 6, "unusually bad", { size: 17, fill: C.ink })
      + pic(kx, y2 - 5, "tick")
      + runs(tx, y2, [{ s: "Grey band: ", weight: 700 }, { s: `${b.tuning ? "at least " : ""}${often(b.level)} of his ordinary nights land here, at this ice time. `, fill: C.text2 },
        { s: "Tick: ", weight: 700 }, { s: "his usual night; ", fill: C.text2 }, { s: "a good player's sits right of 0.", weight: 700 }], 16);
  };
  const result = `${b.team} ${b.gf > b.ga ? "beat" : "lost to"} ${b.opp} ${b.gf}–${b.ga}${b.extra ? ` (${b.extra})` : ""}`;
  const outside = skaters.filter((l) => l.call === "above" || l.call === "below");
  const rated = skaters.filter((l) => l.call !== "few games");

  // goals in the night's story: the shootout winner isn't one
  const gf = b.gf - (b.extra === "SO" && b.gf > b.ga ? 1 : 0), ppG = b.units?.pp.goals ?? 0;
  const story = !ppG ? "The rest played to their usual level." : gf === 1 ? "The only goal came on the power play."
    : ppG === gf ? `All ${word(gf).toLowerCase()} goals came on the power play.` : `${word(ppG)} of the ${word(gf).toLowerCase()} goals came on the power play.`;
  /** A point as a dot: filled = goal, open = assist; ink = on the power play, grey = any other time. */
  const dot = (x: number, y: number, goal: boolean, pp: boolean, r = 6) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${goal ? (pp ? C.ink : C.mid) : C.ice}" stroke="${pp ? C.ink : C.mid}" stroke-width="2"/>`;
  /** His points in one row: goals first (power play, other), then assists the same way. */
  const dots = (l: SkaterLine, cy: number) => {
    const all: [boolean, boolean][] = [[l.ppG, true, true], [Math.max(0, l.g - l.ppG), true, false], [l.ppA, false, true], [Math.max(0, l.a - l.ppA), false, false]]
      .flatMap(([n, goal, pp]) => Array.from({ length: n as number }, () => [goal, pp] as [boolean, boolean]));
    const step = Math.min(17, 62 / Math.max(1, all.length - 1));
    return all.map(([goal, pp], i) => dot(ptX + i * step, cy, goal, pp)).join("");
  };
  /** The dots' key, right-aligned on the skaters' heading line. Before power-play points are known it has two entries. */
  const dotKey = (y: number) => (b.ppKnown ? [["PP goal", true, true], ["other goal", true, false], ["PP assist", false, true], ["other assist", false, false]] : [["goal", true, false], ["assist", false, false]] as const)
    .reduceRight((acc: { s: string; x: number }, [label, goal, pp]) => {
      const x = acc.x - width(label as string, 13) * 1.06;
      return { s: text(x, y, label as string, { size: 13, fill: C.text2 }) + dot(x - 12, y - 5, goal as boolean, pp as boolean, 5.5) + acc.s, x: x - 36 };
    }, { s: "", x: callX }).s;

  let body = header(W, pad, `${b.team} ${b.home ? "vs" : "at"} ${b.opp} · ${day(b.date)}`)
    + band(pad, pad + 40, W - 2 * pad, b.team)
    + text(pad, 140, `${result}: ${BREAKDOWN_ASK}`, { size: 40, family: HEAD, weight: 700, max: W - 2 * pad })
    + text(pad, 176, `${outside.length} of ${rated.length} skaters had a night unlike their usual at 5-on-5. ${story}`, { size: 19, fill: C.text2, max: W - 2 * pad })
    + key()
    + text(pad, top - 30, "SKATERS · 5v5 ON-ICE xG FOR − AGAINST · SAME SCALE ON EVERY CARD", { size: 13, weight: 700, fill: C.ink })
    + dotKey(top - 30)
    + text(toiX, top - 8, "5v5 TOI", { size: 13, fill: C.grey, anchor: "end" })
    + text(valX, top - 8, "Tonight", { size: 13, fill: C.grey, anchor: "end" })
    + text(usX, top - 8, "Usual", { size: 13, fill: C.grey, anchor: "end" })
    + text(ptX - 7, top - 8, "Points", { size: 13, fill: C.grey })
    + axis(X, SKATER_TICKS, top + 8, groups.filter(([, ls]) => ls.length).length * groupH + skaters.length * rowH - 8);
  let y = top;
  const rowLine = (l: SkaterLine) => {
    const cy = y + rowH / 2;
    const strong = l.call === "above" || l.call === "below";
    const col = hue(l.call);
    const s = text(nameX, cy + 6, short(l.name), { size: 18, family: HEAD, weight: strong ? 700 : 600, fill: strong ? C.ink : C.text2, max: tagX - nameX - 8 })
      + (strong ? tag(tagX, cy, l.call as "above" | "below") : l.call === "few games" ? text(tagX, cy + 5, tooShort(l) ? "short night" : "few games", { size: 12, fill: C.grey }) : "")
      + text(toiX, cy + 6, mmss(l.toi5), { size: 15, fill: C.grey, anchor: "end" })
      + (l.lo != null ? zone(X, SKATER_MAX, l.lo, l.hi!, cy) : "")
      + bar(X, SKATER_MAX, l.net, cy, col ?? C.greyMark)
      + (l.typical != null ? tick(X(clip(l.typical, SKATER_MAX)), cy) : "")
      + text(valX, cy + 6, signed(l.net, 2), { size: 17, family: HEAD, weight: strong ? 700 : 600, fill: col ?? C.text2, anchor: "end" })
      + (l.typical != null ? text(usX, cy + 6, signed(l.typical, 2), { size: 15, fill: C.grey, anchor: "end" }) : "")
      + dots(l, cy);
    y += rowH;
    return s;
  };
  for (const [title, ls] of groups) {
    if (!ls.length) continue;
    body += text(pad, y + 24, title.toUpperCase(), { size: 13, weight: 600, fill: C.grey });
    y += groupH;
    for (const l of ls) body += rowLine(l);
  }
  if (b.goalies.length) {   // own boxed panel and own scale: goals, not xG
    y += 22;
    body += `<rect x="${pad - 12}" y="${y}" width="${W - 2 * pad + 24}" height="${panelH}" rx="8" fill="none" stroke="${C.line}" stroke-width="2"/>`
      + text(pad, y + 26, "IN NET · GOALS SAVED ABOVE EXPECTED · A DIFFERENT SCALE (GOALS, NOT xG)", { size: 13, weight: 700, fill: C.ink, max: W - 2 * pad })
      // small key: luck alone / more saved than luck explains / more allowed, and the talent tick
      + (keyH ? [] : [[0, `an average goalie's luck on these shots (${often(b.level)})`], [1, "saved more than luck"], [-1, "allowed more than luck"], ["tick", "his talent"]])
        .reduce((acc: { s: string; x: number }, [k, label]) => {
          const lx = acc.x + 60;
          return { s: acc.s + pic(acc.x, y + 50, k as 0 | 1 | -1 | "tick", 0.7) + text(lx, y + 55, label as string, { size: 13, fill: C.text2 }), x: lx + width(label as string, 13) + 40 };
        }, { s: "", x: pad + 8 }).s
      + axis(GX, GOALIE_TICKS, y + 90 - keyH, b.goalies.length * gRowH, "goals");
    let yy = y + 90 - keyH;
    for (const g of b.goalies) {
      const cy = yy + gRowH / 2, hd = highDanger(g), strong = g.call !== "usual", col = hue(g.call);
      body += text(nameX, cy + 5, short(g.name), { size: 18, family: HEAD, weight: strong ? 700 : 600, fill: strong ? C.ink : C.text2, max: tagX - nameX - 8 })
        + (hd ? text(nameX, cy + 21, hd, { size: 12, fill: C.grey, max: toiX - nameX }) : "")
        + (strong ? tag(tagX, cy, g.call as "above" | "below") : "")
        + text(toiX, cy + 5, `${g.ga} GA`, { size: 15, fill: C.grey, anchor: "end" })
        + zone(GX, GOALIE_MAX, g.lo, g.hi, cy)
        + bar(GX, GOALIE_MAX, g.gsax, cy, col ?? C.greyMark)
        + (g.expected != null ? tick(GX(clip(g.expected, GOALIE_MAX)), cy) : "")
        + text(valX, cy + 6, signed(g.gsax, 1), { size: 17, family: HEAD, weight: strong ? 700 : 600, fill: col ?? C.text2, anchor: "end" })
        + text(callX, cy + 6, `on ${g.xga.toFixed(1)} xGA`, { size: 15, fill: C.grey, anchor: "end" });
      yy += gRowH;
    }
  }
  if (b.units) body += specialTeamsBox(b, b.units, y + panelH + (b.goalies.length ? 14 : 22), stH - 14, { pad, W, tag, tick });
  body += footer(W, H, pad, `Coloured only outside the usual range. Same scales on every card; an arrow means past the edge. ${b.tuning ? "On-ice numbers include linemates, and about 1 in 10 players on the ice is misplaced by the feed's shifts, so ranges are drawn wide." : "On-ice numbers include linemates."} Not affiliated with the NHL.`, !!b.tuning);

  const best = [...skaters].filter((l) => l.call === "above").sort((a, c) => c.net - a.net);
  const worst = [...skaters].filter((l) => l.call === "below").sort((a, c) => a.net - c.net);
  const g0 = b.goalies[0];
  const parts: CaptionParts = { must: 2, link: `${SITE}/game/${b.id}`, team: b.team, lines: [
    `${result}: ${BREAKDOWN_ASK}`,
    `${outside.length} of ${rated.length} skaters had a 5v5 night unlike their usual; the rest played to their usual level.`,
    best.length ? `Above usual: ${best.map((l) => `${short(l.name)} ${signed(l.net, 2)}`).join(", ")}.` : "",
    worst.length ? `Below usual: ${worst.map((l) => `${short(l.name)} ${signed(l.net, 2)}`).join(", ")}.` : "",
    // one line, so a length limit can't keep one unit and drop the other
    b.units ? `${[b.units.pp, b.units.pk].filter((l) => l.minutes > 0).map((l) => (l.kind === "pp" ? `Power play: ${l.goals} ${l.goals === 1 ? "goal" : "goals"} on ${l.xg.toFixed(1)} expected${usualOf(l)}` : `Penalty kill: ${l.goals} against on ${l.xg.toFixed(1)}${usualOf(l)}`)).join(". ")}.` : "",
    g0 ? `In net: ${short(g0.name)} ${signed(g0.gsax)} saved above expected (${g0.call === "usual" ? "inside" : "outside"} luck’s usual range).` : "",
  ] };
  const alt = `Bar chart of each ${b.team} player's 5v5 on-ice expected-goal difference in the game, each against a grey band for his usual range and a tick for his usual night, on a fixed scale; ${outside.length} players fall outside their range. Goalies on a separate scale: goals saved above expected against an average goalie's luck range.${b.units ? " Dots mark each skater's goals and assists. Below, the power play and penalty kill against their usual, and the skaters most involved with their minutes." : ""}`;
  return { kind: `breakdown-${b.team}-${b.id}`, title: `${b.team} player breakdown`, due: false, why: "On demand", svg: svg(W, H, body), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}
