// Full-screen video (9:16, for Reels) of one game: the score, every chance as it happened with the goals named, who had the
// better chances, then the same shots played again. Two versions of the same film:
//   spotlight  a winner who was outchanced, told neutrally (the side that won the chances is dark, as on the spotlight card)
//   team       one team's side of any game (that team is dark, as on the team game card), ending on who was outside his usual
// Plain TypeScript: a frame is a function of time and comes out as an SVG string; video.ts turns the frames into an MP4 in
// the browser. The first frame is a readable title (apps show it as the preview), and nothing sits under Instagram's own
// buttons: the top 230 px, the bottom 320 px and, in the lower half, the right 140 px stay clear.

import { nickname } from "./matter.ts";
import type { Breakdown } from "./breakdown.ts";
import { GOALIE_EXT, GOALIE_MAX, GOALIE_TICKS } from "./breakdown.ts";
import { outsideRow, playerRow, playerRows, replayWords, rowKey, type BarRow, type RowSize, type TeamGame } from "./teamGame.ts";
import { BODY, C, HEAD, chipWidth, coded, day, esc, mark, svg, text, width } from "./svg.ts";

export const REEL_W = 1080, REEL_H = 1920, REEL_FPS = 30;
export interface Reel { seconds: number; frame: (t: number) => string; alt: string }
export type ReelKind = "spotlight" | "team";

const clamp = (x: number) => Math.max(0, Math.min(1, x));
/** 0 to 1, starting at `a` and lasting `d` seconds, eased. */
const ease = (t: number, a: number, d = 0.5) => { const x = clamp((t - a) / d); return x * x * (3 - 2 * x); };
const rect = (x: number, y: number, w: number, h: number, fill: string, rx = 0, extra = "") =>
  (w <= 0 ? "" : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" ${extra}/>`);
const line = (x1: number, y1: number, x2: number, y2: number, stroke: string, w = 2, extra = "") =>
  `<line x1="${x1}" x2="${x2}" y1="${y1}" y2="${y2}" stroke="${stroke}" stroke-width="${w}" ${extra}/>`;
const group = (opacity: number, body: string) => (opacity <= 0.002 ? "" : `<g opacity="${opacity.toFixed(3)}">${body}</g>`);

/** What to call a team in a sentence: its place, or its nickname where two teams share the place. */
export function callIt(full: string): { start: string; mid: string; wins: string } {
  const nick = nickname(full), place = full.slice(0, full.length - nick.length).trim() || full;
  return place === "New York" ? { start: `The ${nick}`, mid: `the ${nick}`, wins: "win" } : { start: place, mid: place, wins: "wins" };
}

/** "15%" as "15 times in 100". */
const times = (p: string) => (p === "<1%" ? "less than 1 time in 100" : p === ">99%" ? "more than 99 times in 100" : p === "1%" ? "1 time in 100" : `${p.slice(0, -1)} times in 100`);

const L = 64, R = 1016, SAFE = 936;                       // SAFE: right edge in the lower half, left of Instagram's buttons
const COVER = 1.7, MOVE = 0.6, RUN = 4.4;                 // seconds: title, slide up, the game itself (without the goal pauses)
const CX = 112, CY = 850, CW = 672, CH = 440;             // the chart

/** The film, or null when the game's shots aren't published (there would be nothing to play). */
export function gameReel(d: TeamGame, kind: ReelKind, names: { team: string; opp: string }, notable?: Breakdown | null): Reel | null {
  const replayed = replayWords(d);
  if (!replayed || d.xgf == null || d.xga == null) return null;
  if (kind === "spotlight" && d.verdict !== "stole") return null;
  const spot = kind === "spotlight";
  const away = d.home ? d.opp : d.team, home = d.home ? d.team : d.opp;
  const winner = d.won ? d.team : d.opp, loser = d.won ? d.opp : d.team;
  const say = { [d.team]: callIt(names.team), [d.opp]: callIt(names.opp) };
  const final: Record<string, number> = { [d.team]: d.gf, [d.opp]: d.ga }, xg: Record<string, number> = { [d.team]: d.xgf, [d.opp]: d.xga };
  const dark = spot ? loser : d.team, light = dark === away ? home : away;
  const chances = d.verdict === "earned" ? winner : d.verdict === "stole" ? loser : null;   // who won the chances; null when it was close
  const how = d.extra === "OT" ? " in overtime" : d.extra === "SO" ? " in a shootout" : "";

  // --- the clock: the game runs evenly and stops for a beat at each goal
  const end = Math.max(3600, ...d.shots.map((s) => s.t + 1)), goals = d.shots.filter((s) => s.goal);
  const pause = goals.length ? Math.min(0.26, 2.2 / goals.length) : 0;
  const start = COVER + MOVE, stop = start + RUN + pause * goals.length, verdict = stop + 0.3, replay = verdict + 2.1;
  const people = spot ? null : playerRows(notable, d.prelim);
  // the players' scene only runs when someone landed outside his range
  const oddGoalie = !!people && people.goalies.some((x) => x.call === "above" || x.call === "below");
  const hasPeople = !!people && (people.skaters.length > 0 || oddGoalie);
  const cast = hasPeople ? replay + 3 : Infinity;           // when the players' scene starts
  const seconds = hasPeople ? cast + 5 : replay + 3.6;
  const clock = (t: number) => {
    let left = t - start, at = 0;
    if (left <= 0) return 0;
    for (const q of goals) {
      const need = ((q.t - at) / end) * RUN;
      if (left < need) return at + (left / RUN) * end;
      left -= need; at = q.t;
      if (left < pause) return at;
      left -= pause;
    }
    return Math.min(end, at + (left / RUN) * end);
  };
  const when = goals.map((q, i) => start + (q.t / end) * RUN + pause * i);

  // --- the chart, with the goals' names placed once so they never jump
  const sum = (c: string, t = Infinity) => d.shots.reduce((v, s) => (s.team === c && s.t <= t ? v + s.xg : v), 0);
  const top = Math.max(2, Math.ceil(Math.max(sum(away), sum(home)) + 0.02));
  const X = (t: number) => CX + (t / end) * CW, Y = (v: number) => CY + CH - (v / top) * CH;
  const N = 27, r = 12;
  const marks = goals.map((q, i) => ({ q, at: when[i], x: X(q.t), y: Y(sum(q.team, q.t)), nx: 0, ny: 0, dy: 0 }));
  const taken = marks.map((m) => ({ x: m.x, y: m.y + 8, w: 2 * r + 6 }));
  const curve: { x: number; a: number; b: number }[] = [];
  for (const c of [away, home]) for (let t = 0; t < end; t += 20) curve.push({ x: X(t), a: Y(sum(c, t + 20)), b: Y(sum(c, t)) });
  const offsets = [...Array.from({ length: 24 }, (_, i) => -(N + i * 6)), ...Array.from({ length: 12 }, (_, i) => N * 1.6 + i * 6)];
  for (const m of marks) {
    if (!m.q.name) continue;
    const nw = width(m.q.name, N, BODY, 600) + 12;
    m.nx = Math.min(CX + CW - nw / 2, Math.max(CX + nw / 2 + 4, m.x));
    const free = (y: number) => y > CY + 16 && y < CY + CH - 6 && !taken.some((k) => Math.abs(k.x - m.nx) < (k.w + nw) / 2 && Math.abs(k.y - y) < N * 1.1);
    const clear = (y: number) => !curve.some((k) => Math.abs(k.x - m.nx) < nw / 2 && k.a - 6 < y + 4 && k.b + 6 > y - N * 0.8);
    m.dy = offsets.find((o) => free(m.y + o) && clear(m.y + o)) ?? offsets.find((o) => free(m.y + o)) ?? offsets[0];
    m.ny = m.y + m.dy;
    taken.push({ x: m.nx, y: m.ny, w: nw });
  }
  const step = top > 6 ? 2 : 1;
  let grid = "";
  for (let v = 0; v <= top; v += step) grid += line(CX, Y(v), CX + CW, Y(v), C.line) + text(CX - 16, Y(v) + 9, String(v), { size: 26, fill: C.grey, anchor: "end" });
  ["1st", "2nd", "3rd", "OT"].forEach((n, i) => {
    const a = i * 1200, b = Math.min(end, a + 1200);
    if (a >= end) return;
    if (i) grid += line(X(a), CY, X(a), CY + CH, C.zone, 2, 'stroke-dasharray="4 7"');
    grid += text(i === 3 ? Math.max(X((a + b) / 2), X(a) + 18) : X((a + b) / 2), CY + CH + 38, n, { size: 26, fill: C.grey, anchor: "middle" });
  });
  const chart = (t: number, gt: number) => {
    let out = grid;
    for (const c of [light, dark]) {
      let v = 0, p = `M${X(0)},${Y(0)}`;
      for (const q of d.shots) if (q.team === c && q.t <= gt) { v += q.xg; p += `H${X(q.t).toFixed(1)}V${Y(v).toFixed(1)}`; }
      p += `H${X(gt).toFixed(1)}`;
      if (c === dark && c === chances) out += group(ease(t, verdict, 0.4), `<path d="${p}V${Y(0)}Z" fill="${C.ink}" opacity="0.08"/>`);
      out += `<path d="${p}" fill="none" stroke="${c === dark ? C.ink : C.mid}" stroke-width="7" stroke-linejoin="round"/>`;
    }
    // the two running totals, kept apart when the lines are close
    const ends = [dark, light].map((c) => ({ c, v: gt >= end ? xg[c] : sum(c, gt), y: Y(sum(c, gt)) })).sort((a, b) => a.y - b.y || xg[b.c] - xg[a.c]);
    const short = 36 - (ends[1].y - ends[0].y);
    if (short > 0) { ends[0].y -= short / 2; ends[1].y += short / 2; }
    const under = Math.max(0, ends[1].y - (CY + CH - 6));
    ends.forEach((e) => { e.y -= under; });
    out += group(ease(t, start, 0.3), ends.map((e) => text(X(gt) + 28, e.y + 11, `${e.c} ${e.v.toFixed(1)}`, { size: 34, family: HEAD, weight: 700, fill: e.c === dark ? C.ink : C.grey })).join(""));
    let dots = "", labels = "";
    for (const m of marks) {
      if (m.q.t > gt || t < m.at) continue;
      const k = ease(t, m.at, 0.25);
      if (m.q.name && Math.abs(m.dy) > N * 2) dots += line(m.x, m.dy < 0 ? m.ny + 7 : m.ny - N, m.x, m.dy < 0 ? m.y - r : m.y + r, C.mid);
      dots += `<circle cx="${m.x}" cy="${m.y}" r="${(r * (1 + 1.2 * (1 - k))).toFixed(1)}" fill="${C.white}" stroke="${m.q.team === dark ? C.ink : C.mid}" stroke-width="6"/>`;
      if (m.q.name) labels += group(k, `<text x="${m.nx}" y="${m.ny}" font-family="${BODY}" font-weight="600" font-size="${N}" text-anchor="middle" fill="${C.ink}" stroke="${C.ice}" stroke-width="8" paint-order="stroke">${esc(m.q.name)}</text>`);
    }
    return out + dots + labels;
  };

  // --- the scoreboard: the final on the title, then counting up with the game
  const board = (t: number, gt: number) => {
    const live = t >= COVER + MOVE * 0.5, done = live ? ease(t, stop, 0.35) : 1, xa = ease(t, COVER + MOVE * 0.4, 0.4), told = ease(t, verdict, 0.4), mid = 540;
    let out = "";
    [away, home].forEach((c, i) => {
      const x = mid + (i ? 190 : -190), won = c === winner;
      const seen = marks.filter((m) => m.q.team === c && m.q.t <= gt && t >= m.at);
      // a shootout's deciding goal isn't a shot: it arrives with the final score
      const n = !live || t >= stop ? final[c] : seen.length;
      const at = t >= stop && final[c] > seen.length ? stop : seen.length ? seen[seen.length - 1].at : -9;
      const bump = live && t >= at ? 1 + 0.22 * (1 - ease(t, at, 0.35)) : 1;
      out += coded(i ? R - chipWidth(68) : L, 96, c, { size: 68, home: i === 1 })
        + text(i ? R : L, 142, i ? "Home" : "Away", { size: 28, fill: C.grey, anchor: i ? "end" : "start" })
        + (won ? group(done, rect(x - 88, 0, 176, 148, C.ink, 20)) : "")
        + `<g transform="translate(${x},74) scale(${bump.toFixed(3)})">${text(0, 52, String(n), { size: 150, family: HEAD, weight: 700, anchor: "middle", fill: done > 0.5 ? (won ? C.white : C.mid) : C.ink })}</g>`;
      const v = gt >= end ? xg[c] : sum(c, gt);
      out += group(xa, (c === chances ? group(told, rect(x - 92, 176, 184, 96, "none", 14, `stroke="${C.ink}" stroke-width="6"`)) : "")
        + text(x, 252, v.toFixed(1), { size: 82, family: HEAD, weight: 700, anchor: "middle", fill: chances && c !== chances && told > 0.5 ? C.grey : C.ink }));
    });
    return out + text(mid, 84, "GOALS", { size: 27, weight: 600, fill: C.grey, anchor: "middle" })
      + (d.extra ? group(done, text(mid, 116, d.extra === "OT" ? "overtime" : "shootout", { size: 25, fill: C.grey, anchor: "middle" })) : "")
      + group(xa, text(mid, 218, "EXPECTED", { size: 27, weight: 600, fill: C.grey, anchor: "middle" }) + text(mid, 249, "GOALS", { size: 27, weight: 600, fill: C.grey, anchor: "middle" }));
  };

  // --- same shots, played again
  const lead = replayed.away, whole = { away: `${away} wins ${replayed.awayText}`, home: `${home} wins ${replayed.homeText}` };
  const again = (t: number) => {
    const y = 1396, w = SAFE - L, sh = 0.5 + (lead - 0.5) * ease(t, replay + 0.3, 1), isAway = dark === away;
    return text(L, y, "Same shots, played again", { size: 34, family: HEAD, weight: 700 })
      + rect(L, y + 26, w, 54, C.zone, 8) + (isAway ? rect(L, y + 26, Math.max(8, w * sh), 54, C.ink, 8) : rect(L + Math.min(w * sh, w - 8), y + 26, Math.max(8, w * (1 - sh)), 54, C.ink, 8))
      + line(L + w / 2, y + 18, L + w / 2, y + 88, C.mid, 3)
      + group(ease(t, replay + 1, 0.4), text(L, y + 134, whole.away, { size: 38, family: HEAD, weight: 700, fill: isAway ? C.ink : C.grey })
        + text(SAFE, y + 134, whole.home, { size: 38, family: HEAD, weight: 700, fill: isAway ? C.grey : C.ink, anchor: "end" }));
  };

  // --- who was outside his usual, and the goalies, as on the team game card: the bars grow one after the other
  const S: RowSize = { h: 98, name: 38, sub: 25, value: 44, nameW: 372, valueW: 108, bar: 46, pill: 20 }, G: RowSize = { ...S, h: 124 };
  const players = (t: number) => {
    const p = people!, w = SAFE - L;
    let y = 850, i = 0, out = "";
    const grow = (row: BarRow, draw: (x: BarRow) => string) => {
      const a = cast + 0.4 + i++ * 0.35, k = ease(t, a, 0.7), last = k >= 1;
      return group(ease(t, a - 0.2, 0.3), draw({ ...row, v: row.v * k, call: last ? row.call : "usual", value: k > 0.6 ? row.value : "" }));
    };
    if (p.skaters.length) {
      out += rowKey(L, y, 24, false);
      y += 26;
      for (const row of p.skaters) { out += grow(row, (x) => outsideRow(x, L, y + S.h / 2, w, S)); y += S.h; }
      y += 40;
      out += text(L, y, p.base, { size: 26, fill: C.text2, max: w });
      y += 68;
    } else y += 6;
    if (p.goalies.length) {
      out += text(L, y, "In net", { size: 34, family: HEAD, weight: 700 }) + text(SAFE, y, "goals saved above expected", { size: 25, fill: C.grey, anchor: "end" });
      y += 14;
      for (const row of p.goalies.slice(0, 2)) { out += grow(row, (x) => playerRow(x, L, y + G.h / 2, w, GOALIE_EXT, GOALIE_MAX, GOALIE_TICKS, G)); y += G.h; }
    }
    return out;
  };

  // --- the words
  const two = (a: string, b: string, o: { size?: number; quiet?: boolean } = {}) => {
    const z = o.size ?? 66;
    return text(L, 372, a, { size: z, family: HEAD, weight: 700, max: R - L })
      + text(L, 372 + z * 1.12, b, o.quiet ? { size: 40, fill: C.text2, max: R - L } : { size: z, family: HEAD, weight: 700, max: R - L });
  };
  const cover: [string, string] = spot ? [`${say[winner].start} won${how}.`, "Were they the better team?"]
    : [`${say[d.team].start} ${d.won ? "beat" : "lost to"} ${say[d.opp].mid}.`, "Who had the better chances?"];
  const ruling: [string, string] = d.verdict === "stole" ? [`${say[winner].start} won the game.`, `${say[loser].start} won the chances.`]
    : d.verdict === "earned" ? [`${say[winner].start} won the game,`, "and won the chances."]
    : d.verdict ? ["Neither team clearly", "won the chances."]
    : ["Too close to call", "on the chances yet."];      // preliminary, verdict held back
  const about = spot ? winner : d.team, aboutText = about === away ? replayed.awayText : replayed.homeText;
  const redo: [string, string] = ["Play those shots again and", `${say[about].mid} ${say[about].wins} ${d.prelim ? "about " : ""}${times(aboutText)}.`];
  const unusual: [string, string] = people?.skaters.length ? ["Who had an unusual night?", `${say[d.team].start}, each against his own usual range.`]
    : ["An unusual night in net.", `${say[d.team].start}, each against his own usual range.`];
  const kicker = `${spot ? "Game spotlight" : `${d.team} game`} · ${day(d.date)}${d.prelim ? " · preliminary" : ""}`;

  const frame = (t: number) => {
    const gt = clock(t), during = (a: number, z: number) => ease(t, a, 0.3) * (z === Infinity ? 1 : 1 - ease(t, z - 0.25, 0.25));
    const leave = 1 - ease(t, cast - 0.3, 0.3);
    return svg(REEL_W, REEL_H, mark(L, 236, 60)
      + `<text x="${L + 74}" y="267" font-family="${HEAD}" font-weight="600" font-size="36" fill="${C.ink}">Grey <tspan fill="${C.greyMark}">Area</tspan></text>`
      + text(R, 264, kicker, { size: 28, fill: C.grey, anchor: "end" })
      + group(1 - ease(t, COVER, 0.3), text(L, 430, cover[0], { size: 96, family: HEAD, weight: 700, max: R - L }) + text(L, 540, cover[1], { size: 80, family: HEAD, weight: 700, fill: C.grey, max: R - L }))
      + group(during(COVER + 0.3, verdict), two("Here's every chance,", "as it happened."))
      + group(during(verdict, replay), two(...ruling))
      + group(during(replay, cast), two(...redo))
      + (t >= cast ? group(ease(t, cast, 0.3), two(...unusual, { quiet: true })) : "")
      + `<g transform="translate(0,${(880 - 380 * ease(t, COVER, MOVE)).toFixed(1)})">${board(t, gt)}</g>`
      + (t < cast ? group(ease(t, COVER + 0.3, 0.4) * leave, chart(t, gt)) + group(ease(t, replay, 0.4) * leave, again(t)) : players(t))
      + text(L, 1590, "greyareahockey.com · Not affiliated with the NHL.", { size: 24, fill: C.grey }));
  };

  const units = (people?.units ?? []).map((u) => `${u.kind === "pp" ? "power play" : "penalty kill"} ${u.call === "above" ? "better" : "worse"} than usual`);
  const out = (units.length ? ` The ${d.team} ${units.join(", ")}.` : "") + (people?.shown.length ? ` Then the ${d.team} skaters furthest outside their usual range: ${people.shown.map((l) => `${l.name} ${l.net > 0 ? "+" : "−"}${Math.abs(l.net).toFixed(d.prelim ? 1 : 2)}`).join(", ")}.` : "")
    + (oddGoalie ? ` In net: ${notable!.goalies.map((x) => `${x.name}, ${x.ga} allowed on ${x.xga.toFixed(1)} expected`).join("; ")}.` : "");
  const alt = `Video, no sound: ${away} ${final[away]}, ${home} ${final[home]}${how}. The expected goals add up shot by shot to ${away} ${xg[away].toFixed(1)}, ${home} ${xg[home].toFixed(1)}, with each goal marked. `
    + `${ruling.join(" ")} Replaying the same shots, ${away} wins ${replayed.awayText} and ${home} ${replayed.homeText}.${hasPeople ? out : ""}`;
  return { seconds, frame, alt };
}
