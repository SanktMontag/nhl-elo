// "Player breakdown" post: every player in one team's game against his own usual range — HockeyStatCards' game card
// asks how good each player was; this asks whether the night was really unusual for him or just noise.
//
// Skaters: 5v5 on-ice expected goals for minus against in this game. His usual range comes from his other games this
// season (leave-one-out): typical = his own rate × this game's 5v5 minutes, and the spread scales with √minutes (random
// chances pile up like a Poisson count): range = typical ± z × sd × √(minutes / 60). sd is the spread of
// (net − typical) / √(minutes / 60) over his other games, blended with the league's (see spread()). Goalies: goals saved above expected, with the band an average
// goalie stays inside by luck on those same shots (goalieRange()), their high-danger shots and goals, and a tick at what his talent rating expects. Plain TypeScript.

import type { GameRow, RatingRow } from "../../data.ts";
import { fullCaption, type Post } from "./cards.ts";
import type { CaptionParts } from "./platforms.ts";
import { band, C, day, footer, HEAD, header, runs, signed, svg, text, width } from "./svg.ts";

const SITE = "greyareahockey.com";
const MIN_GAMES = 5;          // other games with 3+ 5v5 minutes needed for a usual range
const FORWARD = new Set(["C", "L", "R"]);

// How much a skater swings around his typical night, per √hour of 5v5. A few weeks of games measure that badly (a
// range could double after a trade on luck alone), so the league's spread counts as SPREAD_PRIOR_GAMES extra games
// next to his own. Only the width is blended; the typical night stays his. LEAGUE_SPREAD2 is the league's pooled
// variance (0.88, 0.88 and 0.91 in 2026-27, 2024-25 and 2025-26). Tested on 97,000 player games, predicting each from
// the ones before it: 10.7% fell outside the 90% range, against 12.7% with his own spread alone.
export const SPREAD_PRIOR_GAMES = 40;
const LEAGUE_SPREAD2 = 0.89;

/** His blended variance, from each game's (net − typical) / √hours. */
const spread = (scaled: number[]) =>
  (scaled.reduce((s, v) => s + v * v, 0) + SPREAD_PRIOR_GAMES * LEAGUE_SPREAD2) / (scaled.length - 1 + SPREAD_PRIOR_GAMES);
const short = (name: string) => {
  const [first, ...rest] = name.split(" ");
  return rest.length ? `${first[0]}. ${rest.join(" ")}` : name;
};
const mmss = (min: number) => `${Math.floor(min)}:${String(Math.round((min % 1) * 60)).padStart(2, "0")}`;

export interface SkaterLine {
  id: number; name: string; pos: string; toi5: number; net: number; g: number; ixg: number;
  typical: number | null; lo: number | null; hi: number | null; games: number;
  call: "above" | "below" | "usual" | "few games";
}
export interface GoalieLine {
  name: string; ga: number; xga: number; gsax: number; lo: number; hi: number; expected: number | null; call: "above" | "below" | "usual";
  hdSa: number | null; hdGa: number | null;
  /** Chance an average goalie does at least this well on these shots (ties count half): smaller = a better night. */
  chance: number;
}
export interface Breakdown {
  id: number; date: string; team: string; opp: string; home: boolean; gf: number; ga: number; extra: string;
  forwards: SkaterLine[]; defence: SkaterLine[]; goalies: GoalieLine[]; level: number;
}

/**
 * One game against a skater's usual range, from his other games (those with 3+ 5v5 minutes and a shift chart):
 * typical = his rate × this game's 5v5 minutes, range = typical ± z × sd × √(minutes / 60), sd from spread().
 */
export function usualRange(toi5: number, net: number, otherGames: GameRow[], z: number):
  { typical: number | null; lo: number | null; hi: number | null; call: SkaterLine["call"]; games: number } {
  const others = otherGames.filter((x) => (x.toi_5v5 ?? 0) >= 3 && x.has_shifts);
  if (others.length < MIN_GAMES) return { typical: null, lo: null, hi: null, call: "few games", games: others.length };
  const t = others.reduce((s, x) => s + (x.toi_5v5 ?? 0), 0);
  const rate = others.reduce((s, x) => s + (x.oi_xgf_5v5 ?? 0) - (x.oi_xga_5v5 ?? 0), 0) / t;   // per minute
  const scaled = others.map((x) => ((x.oi_xgf_5v5 ?? 0) - (x.oi_xga_5v5 ?? 0) - rate * (x.toi_5v5 ?? 0)) / Math.sqrt((x.toi_5v5 ?? 0) / 60));
  const typical = rate * toi5, m = z * Math.sqrt(spread(scaled) * (toi5 / 60)), lo = typical - m, hi = typical + m;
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
  rows: GameRow[]; ratings: RatingRow[]; z: number; level: number;
}): Breakdown {
  const season = o.rows.filter((r) => r.team === o.team);
  const game = season.filter((r) => r.game_id === o.gameId);
  const lines: SkaterLine[] = game.filter((r) => r.pos !== "G" && (r.toi_5v5 ?? 0) > 0).map((r) => {
    const toi5 = r.toi_5v5 ?? 0, net = (r.oi_xgf_5v5 ?? 0) - (r.oi_xga_5v5 ?? 0);
    const others = season.filter((x) => x.player_id === r.player_id && x.game_id !== o.gameId);
    const { typical, lo, hi, call, games } = usualRange(toi5, net, others, o.z);
    return { id: r.player_id, name: r.name, pos: r.pos, toi5, net, g: r.g ?? 0, ixg: r.ixg ?? 0, typical, lo, hi, games, call };
  });
  const byNet = (a: SkaterLine, b: SkaterLine) => b.net - a.net;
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
    goalies, level: o.level,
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

export function breakdownCard(b: Breakdown): Post {
  const W = 1080, pad = 56;
  const skaters = [...b.forwards, ...b.defence];
  const groups = [["Forwards", b.forwards], ["Defence", b.defence]] as const;
  const top = 324, groupH = 30, gRowH = 46, panelH = b.goalies.length ? 96 + b.goalies.length * gRowH : 0;
  // rows shrink (down to 32) so a full lineup and two goalies fit the 4:5 post; past that the card grows
  const rowH = Math.max(30, Math.min(40, Math.floor((1350 - top - 2 * groupH - 22 - panelH - 90) / Math.max(1, skaters.length))));
  const H = Math.max(1350, top + 2 * groupH + skaters.length * rowH + 22 + panelH + 90);
  const nameX = pad, tagX = 226, toiX = 344, bx = 372, bw = 400, cx = bx + bw / 2, valX = 868, usX = 950, callX = W - pad;
  const X = (v: number) => cx + (v / SKATER_EXT) * (bw / 2), GX = (v: number) => cx + (v / GOALIE_EXT) * (bw / 2);
  const hue = (call: string) => (call === "above" ? C.blue : call === "below" ? C.red : null);
  /** A small filled tag (text too, so the call never rests on colour alone). */
  const tag = (x: number, cy: number, call: "above" | "below") => {
    const fill = hue(call)!, label = call === "above" ? "ABOVE" : "BELOW";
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
  const pic = (x: number, cy: number, kind: 0 | 1 | -1 | "tick", s = 1) => {
    const bw0 = 60 * s, bh = 20 * s, z0 = x + 22 * s;
    let out = `<rect x="${x}" y="${cy - bh / 2}" width="${bw0}" height="${bh}" rx="4" fill="${C.zone}" opacity="0.55"/>`;
    if (kind === "tick") return out + `<line x1="${x + 38 * s}" x2="${x + 38 * s}" y1="${cy - bh / 2 - 1}" y2="${cy + bh / 2 + 1}" stroke="${C.ink}" stroke-width="2.5"/>`;
    const end = kind === 0 ? x + 44 * s : kind === 1 ? x + 72 * s : x - 12 * s, fill = kind === 0 ? C.greyMark : kind === 1 ? C.blue : C.red;
    return out + `<line x1="${z0}" x2="${z0}" y1="${cy - bh / 2 - 3}" y2="${cy + bh / 2 + 3}" stroke="${C.mid}" stroke-width="1.5"/>`
      + `<rect x="${Math.min(z0, end)}" y="${cy - 6 * s}" width="${Math.abs(end - z0)}" height="${12 * s}" rx="3" fill="${fill}"/>`;
  };
  /** The key: pictures for the three kinds of night, then one line for the band and tick. Everything starts at kx. */
  const key = () => {
    const y1 = 218, y2 = 258, kx = pad + 12, tx = kx + 84;
    return pic(kx, y1, 0) + text(tx, y1 + 6, "a usual night for him", { size: 17, fill: C.ink })
      + pic(kx + 330, y1, 1) + text(tx + 330, y1 + 6, "unusually good", { size: 17, fill: C.ink })
      + pic(kx + 600, y1, -1) + text(tx + 600, y1 + 6, "unusually bad", { size: 17, fill: C.ink })
      + pic(kx, y2 - 5, "tick")
      + runs(tx, y2, [{ s: "Grey band: ", weight: 700 }, { s: `${often(b.level)} of his ordinary nights land here, at this ice time. `, fill: C.text2 },
        { s: "Tick: ", weight: 700 }, { s: "his usual night; ", fill: C.text2 }, { s: "a good player's sits right of 0.", weight: 700 }], 16);
  };
  const result = `${b.team} ${b.gf > b.ga ? "beat" : "lost to"} ${b.opp} ${b.gf}–${b.ga}${b.extra ? ` (${b.extra})` : ""}`;
  const outside = skaters.filter((l) => l.call === "above" || l.call === "below");
  const rated = skaters.filter((l) => l.call !== "few games");

  let body = header(W, pad, `${b.team} ${b.home ? "vs" : "at"} ${b.opp} · ${day(b.date)}`)
    + band(pad, pad + 40, W - 2 * pad, b.team)
    + text(pad, 140, `${result}: ${BREAKDOWN_ASK}`, { size: 40, family: HEAD, weight: 700, max: W - 2 * pad })
    + text(pad, 176, `${outside.length} of ${rated.length} skaters had a night unlike their usual at 5-on-5. The rest played to their usual level.`, { size: 19, fill: C.text2, max: W - 2 * pad })
    + key()
    + text(pad, top - 30, "SKATERS · 5v5 ON-ICE xG FOR − AGAINST · SAME SCALE ON EVERY CARD", { size: 13, weight: 700, fill: C.ink })
    + text(toiX, top - 8, "5v5 TOI", { size: 13, fill: C.grey, anchor: "end" })
    + text(valX, top - 8, "Tonight", { size: 13, fill: C.grey, anchor: "end" })
    + text(usX, top - 8, "Usual", { size: 13, fill: C.grey, anchor: "end" })
    + text(callX, top - 8, "G / ixG", { size: 13, fill: C.grey, anchor: "end" })
    + axis(X, SKATER_TICKS, top + 8, groups.filter(([, ls]) => ls.length).length * groupH + skaters.length * rowH - 8);
  let y = top;
  const rowLine = (l: SkaterLine) => {
    const cy = y + rowH / 2;
    const strong = l.call === "above" || l.call === "below";
    const col = hue(l.call);
    const s = text(nameX, cy + 6, short(l.name), { size: 18, family: HEAD, weight: strong ? 700 : 600, fill: strong ? C.ink : C.text2, max: tagX - nameX - 8 })
      + (strong ? tag(tagX, cy, l.call as "above" | "below") : l.call === "few games" ? text(tagX, cy + 5, "few games", { size: 12, fill: C.grey }) : "")
      + text(toiX, cy + 6, mmss(l.toi5), { size: 15, fill: C.grey, anchor: "end" })
      + (l.lo != null ? zone(X, SKATER_MAX, l.lo, l.hi!, cy) : "")
      + bar(X, SKATER_MAX, l.net, cy, col ?? C.greyMark)
      + (l.typical != null ? tick(X(clip(l.typical, SKATER_MAX)), cy) : "")
      + text(valX, cy + 6, signed(l.net, 2), { size: 17, family: HEAD, weight: strong ? 700 : 600, fill: col ?? C.text2, anchor: "end" })
      + (l.typical != null ? text(usX, cy + 6, signed(l.typical, 2), { size: 15, fill: C.grey, anchor: "end" }) : "")
      + text(callX, cy + 6, `${l.g} / ${l.ixg.toFixed(2)}`, { size: 15, fill: l.g > 0 ? C.ink : C.grey, weight: l.g > 0 ? 600 : 400, anchor: "end" });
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
      + [[0, `an average goalie's luck on these shots (${often(b.level)})`], [1, "saved more than luck"], [-1, "allowed more than luck"], ["tick", "his talent"]]
        .reduce((acc: { s: string; x: number }, [k, label]) => {
          const lx = acc.x + 60;
          return { s: acc.s + pic(acc.x, y + 50, k as 0 | 1 | -1 | "tick", 0.7) + text(lx, y + 55, label as string, { size: 13, fill: C.text2 }), x: lx + width(label as string, 13) + 40 };
        }, { s: "", x: pad + 8 }).s
      + axis(GX, GOALIE_TICKS, y + 90, b.goalies.length * gRowH, "goals");
    let yy = y + 90;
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
  body += footer(W, H, pad, "Coloured only outside his usual range. Same scales on every card; an arrow means past the edge. On-ice numbers include linemates. Not affiliated with the NHL.");

  const best = [...skaters].filter((l) => l.call === "above").sort((a, c) => c.net - a.net);
  const worst = [...skaters].filter((l) => l.call === "below").sort((a, c) => a.net - c.net);
  const g0 = b.goalies[0];
  const parts: CaptionParts = { must: 2, link: `${SITE}/game/${b.id}`, team: b.team, lines: [
    `${result}: ${BREAKDOWN_ASK}`,
    `${outside.length} of ${rated.length} skaters had a 5v5 night unlike their usual; the rest played to their usual level.`,
    best.length ? `Above usual: ${best.map((l) => `${short(l.name)} ${signed(l.net, 2)}`).join(", ")}.` : "",
    worst.length ? `Below usual: ${worst.map((l) => `${short(l.name)} ${signed(l.net, 2)}`).join(", ")}.` : "",
    g0 ? `In net: ${short(g0.name)} ${signed(g0.gsax)} saved above expected (${g0.call === "usual" ? "inside" : "outside"} luck’s usual range).` : "",
  ] };
  const alt = `Bar chart of each ${b.team} player's 5v5 on-ice expected-goal difference in the game, each against a grey band for his usual range and a tick for his usual night, on a fixed scale; ${outside.length} players fall outside their range. Goalies on a separate scale: goals saved above expected against an average goalie's luck range.`;
  return { kind: `breakdown-${b.team}-${b.id}`, title: `${b.team} player breakdown`, due: false, why: "On demand", svg: svg(W, H, body), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}
