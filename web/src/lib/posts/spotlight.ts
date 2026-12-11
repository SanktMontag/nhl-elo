// "Game spotlight" post: the night's biggest game where the winner was outchanced. Headline, the two scores side by
// side (goals and expected goals, away left and home right), how the chances added up shot by shot, then the same shots
// played again and the winner's season. The winner's goals sit in a filled dark box, as on the Overview's small game cards;
// the side that won the chances is dark too (an outlined box, its line on the chart). One game is never blue or red.

import { CLEAR_WORDS, type NightGame, type RecordVsPlay } from "../overview.ts";
import { fullCaption, type Post } from "./cards.ts";
import type { CaptionParts, Format } from "./platforms.ts";
import { replayShare, type GameShot } from "./teamGame.ts";
import { BODY, C, HEAD, chipWidth, coded, day, footer, header, pct, svg, text, width } from "./svg.ts";

const SITE = "greyareahockey.com";
const rect = (x: number, y: number, w: number, h: number, fill: string, rx = 0, extra = "") =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" ${extra}/>`;
const line = (x1: number, y1: number, x2: number, y2: number, stroke: string, w = 1, extra = "") =>
  `<line x1="${x1}" x2="${x2}" y1="${y1}" y2="${y2}" stroke="${stroke}" stroke-width="${w}" ${extra}/>`;
/** Replay shares as whole percentages that add to 100 (or <1% / >99%). */
const odds = (p: number) => (p > 0 && p < 0.005 ? "<1%" : p > 0.995 && p < 1 ? ">99%" : `${Math.round(p * 100)}%`);

interface Side { code: string; goals: number; xg: number }

/** Cumulative xG through the game for both sides, goals circled and named; the side that won the chances dark. */
function chart(sides: Side[], edge: string, shots: GameShot[], x: number, y: number, w: number, h: number, o: { name: number; end: number; axis: number }) {
  const sum = (c: string) => shots.filter((s) => s.team === c).reduce((v, s) => v + s.xg, 0);
  const end = Math.max(3600, ...shots.map((s) => s.t + 1));
  const top = Math.max(2, Math.ceil(Math.max(...sides.map((s) => sum(s.code))) + 0.02));
  const X = (t: number) => x + (t / end) * w, Y = (v: number) => y + h - (v / top) * h;
  let out = "";
  for (let v = 0; v <= top; v += top > 6 ? 2 : 1) out += line(x, Y(v), x + w, Y(v), C.line) + text(x - 10, Y(v) + 5, String(v), { size: o.axis, fill: C.grey, anchor: "end" });
  ["1st", "2nd", "3rd", "OT"].forEach((n, i) => {
    const a = i * 1200, b = Math.min(end, a + 1200);
    if (a >= end) return;
    if (i) out += line(X(a), y, X(a), y + h, C.zone, 1, 'stroke-dasharray="3 5"');
    out += text(X((a + b) / 2), y + h + o.axis * 1.6, n, { size: o.axis, fill: C.grey, anchor: "middle" });
  });

  const marks: { x: number; y: number; name: string; colour: string }[] = [];
  for (const s of [...sides].sort((a) => (a.code === edge ? 1 : -1))) {   // dark drawn last, on top
    const colour = s.code === edge ? C.ink : C.mid;
    let v = 0, d = `M${X(0)},${Y(0)}`;
    for (const q of shots.filter((q) => q.team === s.code)) {
      d += `H${X(q.t)}`;
      v += q.xg;
      d += `V${Y(v)}`;
      if (q.goal) marks.push({ x: X(q.t), y: Y(v), name: q.name, colour });
    }
    d += `H${X(end)}`;
    if (s.code === edge) out += `<path d="${d}V${Y(0)}Z" fill="${C.ink}" opacity="0.07"/>`;
    out += `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${o.name / 4}"/>`;
    out += text(x + w + 12, Y(v) + o.end * 0.32, `${s.code} ${s.xg.toFixed(1)}`, { size: o.end, family: HEAD, weight: 700, fill: s.code === edge ? C.ink : C.grey });
  }

  const r = o.name * 0.55;
  // names above their goal, moved up (or, near the top, below) until clear of the other names and every circle
  const taken = marks.map((m) => ({ x: m.x, y: m.y + o.name * 0.3, w: r * 2 + 4 }));
  const offsets = [...Array.from({ length: 18 }, (_, i) => -(o.name + 2 + i * 6)), ...Array.from({ length: 18 }, (_, i) => o.name * 1.7 + i * 6)];
  let leaders = "", names = "";
  marks.sort((a, b) => a.x - b.x).forEach((m) => {
    if (!m.name) return;
    const nw = width(m.name, o.name, BODY, 600) + 10;
    const nx = Math.min(x + w - nw / 2, Math.max(x + nw / 2, m.x));
    const free = (ny: number) => ny > y + o.name * 0.5 && ny < y + h - 4
      && !taken.some((t) => Math.abs(t.x - nx) < (t.w + nw) / 2 && Math.abs(t.y - ny) < o.name * 1.15);
    const dy = offsets.find((d) => free(m.y + d)) ?? offsets[0];
    const ny = m.y + dy;
    taken.push({ x: nx, y: ny, w: nw });
    if (Math.abs(dy) > o.name * 2) leaders += line(m.x, dy < 0 ? ny + 5 : ny - o.name, m.x, dy < 0 ? m.y - r - 1 : m.y + r + 1, C.mid);
    names += `<text x="${nx}" y="${ny}" font-family="${BODY}" font-weight="600" font-size="${o.name}" text-anchor="middle" fill="${C.ink}" stroke="${C.ice}" stroke-width="5" paint-order="stroke">${m.name.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text>`;
  });
  // leaders under the circles and names
  const circles = marks.map((m) => `<circle cx="${m.x}" cy="${m.y}" r="${r}" fill="${C.white}" stroke="${m.colour}" stroke-width="${o.name / 4.5}"/>`).join("");
  return out + leaders + circles + names;
}

/** Without a shot file: just the two totals as bars. */
function totals(sides: Side[], edge: string, x: number, y: number, w: number, size: number) {
  const max = Math.max(0.1, ...sides.map((s) => s.xg)), bx = x + size * 3, bw = w - size * 6;
  return sides.map((s, i) => {
    const cy = y + i * size * 2.4;
    return coded(x, cy + size * 0.35, s.code, { size, home: i === 1 }) + rect(bx, cy - size / 2, bw, size, C.line, 5)
      + rect(bx, cy - size / 2, Math.max(3, (s.xg / max) * bw), size, s.code === edge ? C.ink : C.mid, 5)
      + text(x + w, cy + size * 0.35, s.xg.toFixed(1), { size, family: HEAD, weight: 700, anchor: "end" });
  }).join("") + text(x, y + size * 4.6, "Shot-by-shot data for this game isn't published yet.", { size: size * 0.6, fill: C.grey });
}

const tile = (x: number, y: number, w: number, h: number, title: string, size: number) =>
  rect(x, y, w, h, C.white, 12, `stroke="${C.line}"`) + text(x + size, y + size * 1.7, title, { size, family: HEAD, weight: 700 });

/** The same shots played again: away share from the left, home share from the right. Dark is the side that won the
 *  chances, as on the chart; the score box alone marks who won the game. */
function replayTile(sides: Side[], edge: string, away: number, x: number, y: number, w: number, h: number, o: { title: number; value: number; note: number; bar: number }) {
  const [A, H] = sides, ix = x + o.title, iw = w - 2 * o.title, vy = y + o.title * 1.7 + o.value * 1.15, by = vy + o.bar * 0.7;
  const shown = away > 0.005 && away < 0.995 ? Math.round(away * 100) / 100 : away, split = iw * away;
  const ink = (c: string) => (c === edge ? C.ink : C.grey);
  return tile(x, y, w, h, "Same shots, played again", o.title)
    + text(ix, vy, odds(shown), { size: o.value, family: HEAD, weight: 700, fill: ink(A.code) })
    + text(ix + iw, vy, odds(1 - shown), { size: o.value, family: HEAD, weight: 700, fill: ink(H.code), anchor: "end" })
    + rect(ix, by, iw, o.bar, C.zone, 5)
    + (edge === A.code ? rect(ix, by, Math.max(4, split), o.bar, C.ink, 5) : rect(ix + Math.min(split, iw - 4), by, Math.max(4, iw - split), o.bar, C.ink, 5))
    + rect(ix + iw / 2 - 1, by - 6, 2, o.bar + 12, C.mid)
    + text(ix, y + h - o.note * 0.9, `${A.code} wins`, { size: o.note, fill: C.grey })
    + text(ix + iw, y + h - o.note * 0.9, `${H.code} wins`, { size: o.note, fill: C.grey, anchor: "end" });
}

const seasonWords = (p: RecordVsPlay) =>
  (p.verdict === "good" ? "Clearly above 50%" : p.verdict === "bad" ? "Clearly below 50%" : "Still in the grey area");

/** The winner's season 5v5 share as the site's bar: grey margin around 50%, bar from 50% to the share. */
function seasonTile(p: RecordVsPlay, x: number, y: number, w: number, h: number, o: { title: number; value: number; note: number; bar: number }) {
  const s = p.xg.share!, half = p.lo != null && p.hi != null ? (p.hi - p.lo) / 2 : 0;
  const ix = x + o.title, iw = w - 2 * o.title, vy = y + o.title * 1.7 + o.value * 1.15, by = vy + o.bar * 0.65;
  const reach = Math.max(0.08, Math.abs(s - 0.5) + 0.01, half + 0.01);
  const X = (v: number) => ix + iw / 2 + ((v - 0.5) / reach) * (iw / 2);
  const col = p.verdict === "good" ? C.blue : p.verdict === "bad" ? C.red : C.greyMark;
  return tile(x, y, w, h, `${p.code} this season`, o.title)
    + text(ix, vy, pct(s, 1), { size: o.value, family: HEAD, weight: 700, fill: p.verdict === "even" ? C.ink : col })
    + text(ix + iw, vy - 4, "5v5 xG share", { size: o.note, fill: C.grey, anchor: "end" })
    + (half ? rect(X(0.5 - half), by, X(0.5 + half) - X(0.5 - half), o.bar * 1.15, C.zone, 5, 'opacity="0.55"') : "")
    + rect(Math.min(X(s), X(0.5)), by + o.bar * 0.32, Math.abs(X(s) - X(0.5)), o.bar * 0.52, col, 3)
    + rect(X(0.5) - 1, by - 5, 2, o.bar * 1.15 + 10, C.mid)
    + text(ix, y + h - o.note * 0.9, seasonWords(p), { size: o.note, fill: C.grey });
}

export function spotlight(date: string, g: NightGame, play: RecordVsPlay | null, shots: GameShot[], format: Format = "landscape"): Post {
  const tall = format === "portrait";
  const W = tall ? 1080 : 1200, H = tall ? 1350 : 675, pad = tall ? 56 : 48;
  const sides: Side[] = [{ code: g.away, goals: g.awayGoals, xg: g.awayXg ?? 0 }, { code: g.home, goals: g.homeGoals, xg: g.homeXg ?? 0 }];
  const [A, Hm] = sides;
  const edge = g.loser;   // the card only runs when the winner was outchanced
  const winXg = (g.winner === A.code ? A : Hm).xg, loseXg = (g.loser === A.code ? A : Hm).xg;
  const headline = `${g.winner} won the game. ${g.loser} won the chances.`;
  const away = shots.length ? replayShare(shots, A.code) : null;
  const season = play && play.xg.share != null ? play : null;
  const extra = g.extra === "OT" ? "in overtime" : g.extra === "SO" ? "in a shootout" : "";

  /** The two scoreboard rows across [x, x+w]: goals (winner's box filled) over expected goals (chance winner's outlined). */
  const board = (x: number, y: number, w: number, o: { chip: number; num: number; xg: number; label: number; gap: number; stack?: boolean }) => {
    const mid = x + w / 2, cols = [mid - o.gap, mid + o.gap];
    const bw = o.num * 1.17, bh = o.num * 0.98, base = y + o.num * 0.83;
    const xgY = y + bh + o.num * 0.17, xgH = o.xg * 1.2, xgBase = xgY + o.xg * 0.95;
    let out = coded(x, y + bh / 2 + o.chip * 0.32, A.code, { size: o.chip })
      + coded(x + w - chipWidth(o.chip), y + bh / 2 + o.chip * 0.32, Hm.code, { size: o.chip, home: true })
      + text(x, y + bh / 2 + o.chip * 1.25, "Away", { size: o.label * 0.83, fill: C.grey })
      + text(x + w, y + bh / 2 + o.chip * 1.25, "Home", { size: o.label * 0.83, fill: C.grey, anchor: "end" })
      + text(mid, y + bh / 2 + o.label * 0.35, "GOALS", { size: o.label, weight: 600, fill: C.grey, anchor: "middle" })
      + (g.extra ? text(mid, y + bh / 2 + o.label * 1.5, extra, { size: o.label * 0.8, fill: C.grey, anchor: "middle" }) : "")
      + (o.stack ? ["EXPECTED", "GOALS"] : ["EXPECTED GOALS"]).map((t, i, all) =>
        text(mid, xgBase - o.xg * 0.2 + (i - (all.length - 1) / 2) * o.label * 1.2, t, { size: o.label, weight: 600, fill: C.grey, anchor: "middle" })).join("");
    sides.forEach((s, i) => {
      const cx = cols[i], won = s.code === g.winner, chances = s.code === edge;
      out += (won ? rect(cx - bw / 2, y, bw, bh, C.ink, o.num * 0.14) : "")
        + text(cx, base, String(s.goals), { size: o.num, family: HEAD, weight: 700, anchor: "middle", fill: won ? C.white : C.mid })
        + (chances ? rect(cx - o.xg * 1.28, xgY, o.xg * 2.56, xgH, "none", o.xg * 0.17, `stroke="${C.ink}" stroke-width="${o.xg * 0.07}"`) : "")
        + text(cx, xgBase, s.xg.toFixed(1), { size: o.xg, family: HEAD, weight: 700, anchor: "middle", fill: chances ? C.ink : C.grey });
    });
    return out;
  };

  let body = header(W, pad, `Game spotlight · ${day(date)}`);
  if (tall) {
    const tw = (W - 2 * pad - 24) / 2, ty = 1010, th = 224, to = { title: 25, value: 62, note: 19, bar: 30 };
    body += text(pad, 160, headline, { size: 50, family: HEAD, weight: 700, max: W - 2 * pad })
      + board(pad, 192, W - 2 * pad, { chip: 56, num: 130, xg: 70, label: 24, gap: 200 })
      + text(pad, 494, "How the chances added up", { size: 30, family: HEAD, weight: 700 })
      + text(W - pad, 494, shots.length ? "expected goals · circles are goals" : "expected goals", { size: 19, fill: C.grey, anchor: "end" })
      + (shots.length ? chart(sides, edge, shots, pad + 40, 524, W - 2 * pad - 170, 424, { name: 18, end: 25, axis: 15 })
        : totals(sides, edge, pad, 600, W - 2 * pad, 40));
    const both = away != null && season;
    if (away != null) body += replayTile(sides, edge, away, pad, ty, both ? tw : W - 2 * pad, th, to);
    if (season) body += seasonTile(season, both ? pad + tw + 24 : pad, ty, both ? tw : W - 2 * pad, th, to);
  } else {
    const lw = 430, cx = pad + lw + 44, to = { title: 18, value: 34, note: 13, bar: 18 };
    const tw = (lw - 12) / 2;
    body += text(pad, 134, headline, { size: 36, family: HEAD, weight: 700, max: W - 2 * pad })
      + board(pad, 170, lw, { chip: 30, num: 84, xg: 42, label: 14, gap: 100, stack: true })
      + text(cx, 186, "How the chances added up", { size: 22, family: HEAD, weight: 700 })
      + text(W - pad, 186, shots.length ? "expected goals · circles are goals" : "expected goals", { size: 13, fill: C.grey, anchor: "end" })
      + (shots.length ? chart(sides, edge, shots, cx + 24, 210, W - pad - cx - 24 - 100, 358, { name: 14, end: 19, axis: 12 })
        : totals(sides, edge, cx, 280, W - pad - cx, 28));
    const small = { ...to, title: 16 };
    const both = away != null && season;
    if (away != null) body += replayTile(sides, edge, away, pad, 438, both ? tw : lw, 148, small);
    if (season) body += seasonTile(season, both ? pad + tw + 12 : pad, 438, both ? tw : lw, 148, small);
  }
  body += footer(W, H, pad, `Outlined and dark: carried the play (wins ${CLEAR_WORDS} replays of the same chances, all situations).${shots.length ? " Replays: same shots, ties split." : ""} Not affiliated with the NHL.`, tall);

  const scoreText = `${A.code} ${A.goals}–${Hm.goals} ${Hm.code}${g.extra ? ` (${g.extra})` : ""}`;
  const winShare = away == null ? null : g.winner === A.code ? away : 1 - away;
  const seasonLine = season ? `${g.winner}'s season 5v5 xG share: ${pct(season.xg.share!, 1)}, ${seasonWords(season).toLowerCase()}.` : "";
  const parts: CaptionParts = {
    lines: [
      `${headline} ${scoreText}.`,
      `Expected goals: ${g.loser} ${loseXg.toFixed(1)}, ${g.winner} ${winXg.toFixed(1)}. ${g.winner} had a ${pct(g.winnerChance)} chance to win going in.`,
      winShare == null ? "" : `Play the same shots again and ${g.winner} wins ${odds(winShare)} of the time.`,
      seasonLine,
    ],
    must: 2, link: `${SITE}/game/${g.id}`,
    team: g.winner, teams: [g.loser],
  };
  const alt = `${headline} Final score ${scoreText}; expected goals ${A.code} ${A.xg.toFixed(1)}, ${Hm.code} ${Hm.xg.toFixed(1)}.`
    + (shots.length ? " A chart shows the chances adding up shot by shot, with goals marked." : "")
    + (winShare == null ? "" : ` Replaying the same shots, ${g.winner} wins ${odds(winShare)}.`)
    + (seasonLine ? ` ${seasonLine}` : "");
  return { kind: "spotlight", title: "Game spotlight", due: true, why: "A winner won against the play", svg: svg(W, H, body), size: [W, H], format, parts, caption: fullCaption(parts), alt };
}
