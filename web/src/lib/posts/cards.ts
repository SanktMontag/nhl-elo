// The four post cards as SVG, plus their captions and alt text. Numbers come from web/src/lib (the same code the
// site uses), so a post never says something the site doesn't.

import { C, HEAD, BODY, chipWidth, coded, day, esc, fit, footer, header, para, pct, runs, svg, text, wrap } from "./svg.ts";
import { DESERVED_GAP, VERDICT_WORDS, isUpset, type Mover, type NightGame, type RecordVsPlay } from "../overview.ts";
import type { CaptionParts, Format } from "./platforms.ts";

export type { Format };
export interface Post {
  kind: string; title: string; due: boolean; why: string; svg: string; size: [number, number]; format: Format;
  /** Caption pieces; platforms.ts fits them to each platform. `caption` is all of them, one per line. */
  parts: CaptionParts; caption: string; alt: string;
}
export const fullCaption = (p: CaptionParts) => [...p.lines.filter(Boolean), p.link ?? ""].filter(Boolean).join("\n");

const SITE = "greyareahockey.com";
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const winnerLine = (g: NightGame) => {
  const homeWon = g.homeGoals > g.awayGoals;
  return homeWon ? `${g.home} ${g.homeGoals}–${g.awayGoals} vs ${g.away}` : `${g.away} ${g.awayGoals}–${g.homeGoals} at ${g.home}`;
};


/** "[MIN] 2 – 3 [CHI] OT" in fixed columns (so the chips and digits line up). The home chip is solid, the winning score boxed. */
function scoreLine(x: number, y: number, fs: number, g: NightGame) {
  const homeWon = g.homeGoals > g.awayGoals;
  const codeW = chipWidth(fs), digit = 0.62 * fs, gap = 0.3 * fs, pad = Math.round(fs * 0.4);
  const ag = x + pad + codeW + digit, dash = ag + 0.5 * fs, hg = dash + 0.5 * fs, hc = hg + digit + gap;
  const score = (cx: number, n: number, won: boolean) => {
    const two = n > 9, w = fs * (two ? 0.8 : 0.7);   // two digits are set a little smaller so they keep clear of the dash
    if (two) cx += (cx < dash ? -1 : 1) * 0.06 * fs;
    return (won ? `<rect x="${cx - w / 2}" y="${y - 0.83 * fs}" width="${w}" height="${1.02 * fs}" rx="${fs * 0.14}" fill="${C.ink}"/>` : "")
      + text(cx, y, String(n), { size: two ? fs * 0.86 : fs, family: HEAD, weight: won ? 700 : 500, fill: won ? C.white : C.grey, anchor: "middle" });
  };
  return coded(x, y, g.away, { size: fs })
    + score(ag - 0.24 * fs, g.awayGoals, !homeWon)
    + text(dash, y, "–", { size: fs, family: HEAD, fill: C.mid, anchor: "middle" })
    + score(hg + 0.24 * fs, g.homeGoals, homeWon)
    + coded(hc, y, g.home, { size: fs, home: true })
    + (g.extra ? text(hc + codeW + pad, y, g.extra, { size: fs, family: HEAD, fill: C.grey }) : "");
}

// ------------------------------------------------------------------------------------------------ daily recap

export function recap(date: string, games: NightGame[], format: Format = "landscape"): Post {
  const tall = format === "portrait";
  const W = tall ? 1080 : 1200, H = tall ? 1350 : 675, pad = tall ? 56 : 48;
  const n = games.length;
  const earned = games.filter((g) => g.verdict === "earned").length;
  const stole = games.filter((g) => g.verdict === "stole").length;
  const coin = games.filter((g) => g.verdict === "coin flip").length;
  const upsets = games.filter((g) => isUpset(g.winnerChance)).sort((a, b) => a.winnerChance - b.winnerChance);
  const headline = n === 1 ? (earned ? "The winner earned it." : stole ? "The winner stole one." : "A coin flip.")
    : `${earned} of ${n} winners earned it.`;
  const upsetText = upsets.length === 0 ? "Every favourite won."
    : `${upsets.length === 1 ? "The only upset by the odds" : `${upsets.length} upsets by the odds`}: ${upsets.slice(0, 2)
      .map((g) => `${g.winner} (${pct(g.winnerChance)} to win going in) won ${winnerLine(g).replace(/^[A-Z]{3} /, "")}`).join("; ")}${upsets.length > 2 ? "; and more" : ""}.`;
  const sub = `${stole ? `${stole} stole one` : "None stole one"}, ${coin === 1 ? "1 was a coin flip" : `${coin || "none"} were coin flips`}. ${upsetText}`;

  // portrait: the sub-line wraps and the games run in one tall column; landscape: two columns on a busy night
  let top: number, intro: string;
  if (tall) {
    const p = para(pad, 214, sub, { size: 23, max: W - 2 * pad, fill: C.text2, lines: 3 });
    intro = text(pad, 166, headline, { size: 56, family: HEAD, weight: 700, max: W - 2 * pad }) + p.svg;
    top = p.end + 36;
  } else {
    const p = para(pad, 170, sub, { size: 18, lh: 23, max: W - 2 * pad, fill: C.text2, lines: 2 });
    intro = text(pad, 138, headline, { size: 44, family: HEAD, weight: 700, max: W - 2 * pad }) + p.svg;
    top = p.end + 22;
  }
  const bottom = H - pad - (tall ? 52 : 34);
  const one = tall || n <= 7;
  const perCol = one ? n : Math.ceil(n / 2);
  // A light night (a third of game nights have 1–3 games): each game gets a panel with its expected-goals bars.
  const roomEach = (bottom - top - (tall ? 270 : 0)) / Math.max(n, 1);
  const rich = roomEach >= (tall ? 190 : 170);
  const rowH = rich ? Math.min(tall ? (n === 1 ? 340 : 250) : 200, roomEach) : Math.min(tall ? 128 : one ? 68 : 56, (bottom - top) / Math.max(perCol, 1));
  const twoLine = !rich && tall && rowH >= 100;         // a lighter night in portrait: a second line per game
  const colW = one ? W - 2 * pad : (W - 2 * pad - 48) / 2;
  const fs = twoLine ? 40 : Math.min(tall ? 32 : one ? 30 : 24, Math.floor(rowH * 0.5));
  const xgX = tall ? 360 : one ? 330 : Math.min(250, colW * 0.47);
  let rows = "";
  const richRow = (g: NightGame, y0: number) => {
    const x = pad, w = W - 2 * pad, homeWon = g.homeGoals > g.awayGoals;
    const sc = tall && n === 1 ? 1.5 : 1;                  // a one-game night in portrait: everything bigger
    const sy = y0 + (tall ? 50 : 44) * sc, big = (tall ? 48 : 40) * sc;
    const v = g.verdict ? VERDICT_WORDS[g.verdict] + (isUpset(g.winnerChance) ? " · upset" : "") : "";
    let out = scoreLine(x, sy, big, g)
      + text(x + w, sy, v, { size: (tall ? 30 : 26) * sc, family: HEAD, weight: g.verdict === "coin flip" ? 500 : 700, fill: g.verdict === "coin flip" ? C.grey : C.ink, anchor: "end" });
    const bx = x + (tall ? 70 : 64) * sc, bw = w - (tall ? 70 : 64) * sc - 64 * sc, bh = (tall ? 18 : 16) * sc, gap = (tall ? 32 : 28) * sc;
    const by = sy + (tall ? 30 : 24) * sc;
    const cols = xgBarColours(g.awayXg, g.homeXg), gmax = Math.max(g.awayXg ?? 0, g.homeXg ?? 0, 0.1);
    ([[g.away, g.awayXg, !homeWon], [g.home, g.homeXg, homeWon]] as const).forEach(([code, xg], j) => {
      const yy = by + j * gap;
      out += coded(x, yy + bh - 2, code, { size: (tall ? 20 : 18) * sc, home: code === g.home })
        + `<rect x="${bx}" y="${yy}" width="${bw}" height="${bh}" rx="4" fill="${C.line}"/>`
        + (xg != null ? `<rect x="${bx}" y="${yy}" width="${Math.max(3, (xg / gmax) * bw)}" height="${bh}" rx="4" fill="${cols[j]}"/>` : "")
        + text(x + w, yy + bh - 2, xg == null ? "–" : xg.toFixed(1), { size: (tall ? 20 : 18) * sc, family: HEAD, weight: 600, anchor: "end" });
    });
    out += text(x, by + 2 * gap + (tall ? 22 : 18) * sc, `Expected goals, all situations · ${g.winner} had a ${pct(g.winnerChance)} chance to win going in`, { size: (tall ? 18 : 15) * (sc > 1 ? 1.2 : 1), fill: C.grey, max: w });
    return out;
  };
  if (rich) games.forEach((g, i) => {
    rows += richRow(g, top + i * rowH)
      + (i < n - 1 ? `<line x1="${pad}" x2="${W - pad}" y1="${top + (i + 1) * rowH - 8}" y2="${top + (i + 1) * rowH - 8}" stroke="${C.line}"/>` : "");
  });
  else games.forEach((g, i) => {
    const col = one ? 0 : Math.floor(i / perCol), r = one ? i : i % perCol;
    const x = pad + col * (colW + 48), y = top + r * rowH + (twoLine ? rowH * 0.46 : rowH * 0.62);
    rows += scoreLine(x, y, fs, g);
    const xgs = g.awayXg != null && g.homeXg != null ? `xG ${g.awayXg.toFixed(1)}–${g.homeXg.toFixed(1)}` : "";
    if (twoLine) rows += text(x, y + 38, [xgs, `${g.winner} had a ${pct(g.winnerChance)} chance to win going in`].filter(Boolean).join("  ·  "), { size: 22, fill: C.grey, max: colW });
    else if (xgs) rows += text(x + xgX, y, xgs, { size: Math.min(tall ? 22 : one ? 20 : 16, fs - 4), fill: C.grey });
    const v = g.verdict ? VERDICT_WORDS[g.verdict] + (isUpset(g.winnerChance) ? " · upset" : "") : "";
    rows += text(x + colW, y, v, { size: twoLine ? 28 : Math.min(tall ? 24 : one ? 22 : 18, fs - 3), weight: g.verdict === "coin flip" ? 400 : 600, fill: g.verdict === "coin flip" ? C.grey : C.ink, anchor: "end" });
    rows += `<line x1="${x}" x2="${x + colW}" y1="${top + (r + 1) * rowH}" y2="${top + (r + 1) * rowH}" stroke="${C.line}"/>`;
  });
  // portrait with room to spare: say what the three words mean
  const used = top + (rich ? n : perCol) * rowH;
  if (tall && bottom - used >= (rich ? 290 : 250)) {
    const ky = used + 56;
    const key: [string, string][] = [
      ["Earned it", `the winner had ${DESERVED_GAP}+ more expected goals`],
      ["Stole one", `the winner had ${DESERVED_GAP}+ fewer expected goals`],
      ["Coin flip", `the two sides were within ${DESERVED_GAP} expected goals`],
      ...(rich ? [["Blue bar", `the side that won the chances by ${DESERVED_GAP}+`] as [string, string]] : []),
    ];
    rows += `<rect x="${pad}" y="${ky}" width="${W - 2 * pad}" height="${190 + (rich ? 38 : 0)}" rx="10" fill="${C.white}" stroke="${C.line}"/>`
      + text(pad + 28, ky + 44, "HOW TO READ IT", { size: 15, weight: 600, fill: C.grey })
      + key.map(([k, v], i) => runs(pad + 28, ky + 90 + i * 38, [{ s: `${k}: `, weight: 700, family: HEAD }, { s: v, fill: C.text2 }], 24)).join("");
  }
  const body = header(W, pad, `Last night · ${day(date)}`) + intro + rows
    + footer(W, H, pad, rich ? `Blue bar: won the chances by ${DESERVED_GAP}+ xG. Solid chip: home. One game is mostly luck. Not affiliated with the NHL.` : `Earned it / stole one: winner ahead / behind by ${DESERVED_GAP}+ xG. Solid chip: home. One game is mostly luck, so no result is coloured blue or red. Not affiliated with the NHL.`, tall);

  const parts: CaptionParts = {
    lines: [
      `${day(date, true)}: ${plural(n, "game")}.`,
      n === 1 ? headline : `${earned === 1 ? "1 winner" : `${earned} winners`} earned it on expected goals, ${stole || "none"} stole one, ${coin || "none"} ${coin === 1 ? "was a coin flip" : "were coin flips"}.`,
      upsetText,
    ],
    must: 2, link: `${SITE}/games`,
    team: upsets[0]?.winner,                       // the biggest upset; no upset, no team tag
  };
  const alt = `Table of last night's ${n === 1 ? "score" : `${n} scores`} with each side's expected goals and whether the winner earned it, stole one or won a coin flip.`;
  return { kind: "recap", title: "Daily recap", due: n > 0, why: "Every morning after games", svg: svg(W, H, body), size: [W, H], format, parts, caption: fullCaption(parts), alt };
}

// ------------------------------------------------------------------------------------------------ game spotlight

/**
 * Neutral single-game xG bars (recap panels, spotlight): the same rule as the team game card, seen from neither side.
 * The side that won the chances by DESERVED_GAP+ (rounded figures) gets the blue bar, the other a light one;
 * a coin flip stays grey for both. Bars are scaled to this game's higher figure.
 */
export function xgBarColours(a: number | null, b: number | null): [string, string] {
  if (a == null || b == null) return [C.greyMark, C.greyMark];
  const edge = Math.round(a * 10) / 10 - Math.round(b * 10) / 10;
  return edge >= DESERVED_GAP - 1e-9 ? [C.blue, C.zone] : edge <= -DESERVED_GAP + 1e-9 ? [C.zone, C.blue] : [C.greyMark, C.greyMark];
}

export function spotlight(date: string, g: NightGame, _nightMax: number, play: RecordVsPlay | null, format: Format = "landscape"): Post {
  const tall = format === "portrait";
  const W = tall ? 1080 : 1200, H = tall ? 1350 : 675, pad = tall ? 60 : 48;
  const homeWon = g.homeGoals > g.awayGoals;
  const wxg = (homeWon ? g.homeXg : g.awayXg) ?? 0, lxg = (homeWon ? g.awayXg : g.homeXg) ?? 0;
  const where = homeWon ? `against ${g.loser}` : `at ${g.loser}`;
  // away on the left, home on the right, as in every two-sided block
  const scoreText = `${g.away} ${g.awayGoals}–${g.homeGoals} ${g.home}${g.extra ? ` (${g.extra})` : ""}`;
  const story = `${g.winner} won ${where}${g.extra ? ` in ${g.extra === "OT" ? "overtime" : "a shootout"}` : ""} while creating less: ${wxg.toFixed(1)} expected goals to ${lxg.toFixed(1)}.`;
  const note = `Blue bar: won the chances by ${DESERVED_GAP}+ expected goals. ${g.winner} had a ${pct(g.winnerChance)} chance to win going in.`;
  const [wCol, lCol] = xgBarColours(wxg, lxg), gmax = Math.max(wxg, lxg, 0.1);

  // vertical rhythm: portrait spreads the same blocks down a taller card with bigger type
  const L = tall
    ? { kicker: 250, score: 410, scoreSize: 150, story: 484, storySize: 30, xgTitle: 626, bar1: 662, barGap: 66, barH: 40, label: 34, note: 818, noteSize: 20, box: 900, boxH: 180, tieSize: 28, shareSize: 66 }
    : { kicker: 132, score: 232, scoreSize: 104, story: 280, storySize: 22, xgTitle: 340, bar1: 358, barGap: 40, barH: 24, label: 26, note: 450, noteSize: 16, box: 474, boxH: 100, tieSize: 20, shareSize: 46 };
  const barX = pad + (tall ? 110 : 90), barW = W - 2 * pad - (tall ? 110 : 90) - (tall ? 90 : 80);
  const bar = (y: number, code: string, v: number, fill: string) =>
    coded(pad, y + L.barH * 0.85, code, { size: L.label, home: code === g.home })
    + `<rect x="${barX}" y="${y}" width="${barW}" height="${L.barH}" rx="6" fill="${C.line}"/>`
    + `<rect x="${barX}" y="${y}" width="${Math.max(4, (v / gmax) * barW)}" height="${L.barH}" rx="6" fill="${fill}"/>`
    + text(W - pad, y + L.barH * 0.85, v.toFixed(1), { size: L.label, family: HEAD, weight: 600, anchor: "end" });
  let tie = "";
  let tieCaption = "";
  if (play && play.xg.share != null) {
    const s = pct(play.xg.share, 1), col = play.verdict === "good" ? C.blue : play.verdict === "bad" ? C.red : C.grey;
    const line = play.verdict === "bad" ? `Not a one-off. ${g.winner}'s season 5v5 xG share is clearly below 50%, despite a ${play.record} record.`
      : play.verdict === "good" ? `Usually they earn it: ${g.winner}'s season 5v5 xG share is clearly above 50%.`
      : `${g.winner}'s season 5v5 xG share is still in the grey area: not yet clearly better or worse than average.`;
    tieCaption = line.replace("Not a one-off. ", "Not a one-off: ").replace(" is clearly", ` is ${s}, clearly`).replace(" is still", ` (${s}) is still`);
    const range = play.lo != null && play.hi != null ? `range ${pct(play.lo, 1)}–${pct(play.hi, 1)}` : "";
    const tx = pad + (tall ? 240 : 210);
    const lh = Math.round(L.tieSize * 1.35), max = W - pad - 30 - tx;
    const n = Math.min(wrap(line, L.tieSize, max).length, tall ? 3 : 2);   // centre the lines in the box
    const p = para(tx, L.box + L.boxH / 2 - ((n - 1) * lh) / 2 + L.tieSize * 0.35, line, { size: L.tieSize, lh, max, fill: C.text2, lines: tall ? 3 : 2 });
    tie = `<rect x="${pad}" y="${L.box}" width="${W - 2 * pad}" height="${L.boxH}" rx="10" fill="${C.white}" stroke="${C.line}"/>`
      + text(pad + 26, L.box + (tall ? 40 : 24), "SEASON · 5v5 xG SHARE", { size: tall ? 15 : 12, weight: 600, fill: C.grey })
      + text(pad + 26, L.box + L.boxH / 2 + L.shareSize * 0.35 + (tall ? 6 : 4), s, { size: L.shareSize, family: HEAD, weight: 700, fill: col })
      + (range ? text(pad + 26, L.box + L.boxH - (tall ? 22 : 12), range, { size: tall ? 15 : 12, fill: C.grey }) : "")
      + p.svg;
  }
  const body = header(W, pad, `Game spotlight · ${day(date)}`)
    + text(pad, L.kicker, `${g.winner} STOLE ONE`, { size: tall ? 24 : 18, weight: 600, fill: C.grey })
    + text(pad, L.score, scoreText.replace(/ \((OT|SO)\)$/, ""), { size: L.scoreSize, family: HEAD, weight: 700, max: W - 2 * pad })
    + para(pad, L.story, story, { size: L.storySize, max: W - 2 * pad, fill: C.text2, lines: 2 }).svg
    + text(pad, L.xgTitle, "Expected goals, all situations", { size: tall ? 28 : 21, family: HEAD, weight: 600 })
    + bar(L.bar1, g.away, homeWon ? lxg : wxg, homeWon ? lCol : wCol) + bar(L.bar1 + L.barGap, g.home, homeWon ? wxg : lxg, homeWon ? wCol : lCol)
    + para(pad, L.note, note, { size: L.noteSize, max: W - 2 * pad, fill: C.grey, lines: 2 }).svg
    + tie
    + footer(W, H, pad, "One game is mostly luck; the season number has a range. Not affiliated with the NHL.", tall);
  const parts: CaptionParts = {
    lines: [`${g.winner} stole one: ${scoreText}.`, `${g.loser} had ${lxg.toFixed(1)} expected goals to ${g.winner}'s ${wxg.toFixed(1)}.`, tieCaption],
    must: 2, link: `${SITE}/game/${g.id}`,
    team: g.winner, teams: [g.loser],
  };
  const alt = `Final score ${scoreText} with an expected-goals bar for each team${play ? ` and ${g.winner}'s season 5v5 expected-goal share` : ""}.`;
  return { kind: "spotlight", title: "Game spotlight", due: true, why: `A winner was outchanced by ${DESERVED_GAP}+ xG`, svg: svg(W, H, body), size: [W, H], format, parts, caption: fullCaption(parts), alt };
}

// ------------------------------------------------------------------------------------------------ weekly movers

const SIMS = 10_000;
/** Is a change in playoff chance bigger than what re-running 10,000 simulations alone would give (90%)? */
export const clearMove = (m: Mover) =>
  Math.abs(m.change) > 1.645 * Math.sqrt((m.before * (1 - m.before) + m.after * (1 - m.after)) / SIMS);

export function movers(since: string, asOf: string, up: Mover[], down: Mover[], due: boolean, format: Format = "landscape"): Post {
  const tall = format === "portrait";
  const W = tall ? 1080 : 1200, H = tall ? 1350 : 675, pad = tall ? 56 : 48;
  const all = [...up, ...down].sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  const lead = all[0];
  const pts = (m: Mover) => Math.abs(Math.round(m.change * 100));
  const headline = lead ? `${lead.name} ${lead.change > 0 ? "jumped" : "fell"} ${pts(lead)} points in a week.` : "A quiet week in the playoff race.";
  const subText = "Biggest changes in playoff chances, from 10,000 simulated seasons rerun every night.";
  // landscape: Up and Down side by side; portrait: Up above Down, full width
  const colW = tall ? W - 2 * pad : (W - 2 * pad - 56) / 2;
  const rowH = tall ? 74 : 56;
  let intro: string, y0s: [number, number], xs: [number, number];
  if (tall) {
    const h = para(pad, 166, headline, { size: 56, lh: 64, family: HEAD, weight: 700, max: W - 2 * pad, lines: 2 });
    const sb = para(pad, h.end + 48, subText, { size: 23, max: W - 2 * pad, fill: C.text2, lines: 2 });
    intro = h.svg + sb.svg;
    const first = sb.end + 80;
    y0s = [first, first + 10 + Math.max(up.length, 1) * rowH + 70];
    xs = [pad, pad];
  } else {
    intro = text(pad, 140, headline, { size: 44, family: HEAD, weight: 700, max: W - 2 * pad })
      + text(pad, 174, subText, { size: 19, fill: C.text2 });
    y0s = [230, 230];
    xs = [pad, pad + colW + 56];
  }
  const fs = tall ? { title: 26, code: 26, range: 21, change: 26, r1: 8, r2: 9 } : { title: 20, code: 20, range: 17, change: 19, r1: 6, r2: 7 };
  let cols = "";
  ([["Up", up], ["Down", down]] as const).forEach(([title, rows], c) => {
    const x = xs[c], y0 = y0s[c];
    cols += text(x, y0, title, { size: fs.title, family: HEAD, weight: 600 })
      + `<line x1="${x}" x2="${x + colW}" y1="${y0 + 10}" y2="${y0 + 10}" stroke="${C.ink}" stroke-width="2"/>`;
    rows.forEach((m, i) => {
      const y = y0 + 10 + i * rowH, cy = y + rowH / 2 + 2;
      // Blue up / red down, but only when the move is bigger than the simulations' own noise at 90%
      const col = clearMove(m) ? (m.change > 0 ? C.blue : C.red) : C.mid;
      const ink = col === C.mid ? C.ink : col;
      const tx = x + (tall ? 84 : 66), tw = colW - (tall ? 84 : 66) - (tall ? 220 : 170);
      const X = (p: number) => tx + p * tw;
      cols += coded(x, cy + fs.code * 0.35, m.code, { size: fs.code })
        + `<line x1="${tx}" x2="${tx + tw}" y1="${cy}" y2="${cy}" stroke="${C.line}" stroke-width="2"/>`
        + `<line x1="${X(0.5)}" x2="${X(0.5)}" y1="${cy - 7}" y2="${cy + 7}" stroke="${C.mid}"/>`
        + `<line x1="${X(m.before)}" x2="${X(m.after)}" y1="${cy}" y2="${cy}" stroke="${col}" stroke-width="${tall ? 6 : 4}" stroke-linecap="round"/>`
        + `<circle cx="${X(m.before)}" cy="${cy}" r="${fs.r1}" fill="${C.ice}" stroke="${C.mid}" stroke-width="2"/>`
        + `<circle cx="${X(m.after)}" cy="${cy}" r="${fs.r2}" fill="${ink}" stroke="${C.ice}" stroke-width="2"/>`
        + text(x + colW - (tall ? 80 : 62), cy + fs.range * 0.35, `${pct(m.before)} to ${pct(m.after)}`, { size: fs.range, fill: C.text2, anchor: "end" })
        + text(x + colW, cy + fs.change * 0.35, `${m.change > 0 ? "+" : "−"}${pts(m)}`, { size: fs.change, family: HEAD, weight: 700, fill: ink, anchor: "end" })
        + `<line x1="${x}" x2="${x + colW}" y1="${y + rowH}" y2="${y + rowH}" stroke="${C.line}"/>`;
    });
  });
  const body = header(W, pad, `The playoff race · ${day(since)} – ${day(asOf)}`) + intro + cols
    + footer(W, H, pad, `Hollow dot: ${day(since)}. Solid dot: ${day(asOf)}. Scale 0–100%, line at 50%. Changes in percentage points; blue / red when bigger than the simulations' own noise (90%). Not affiliated with the NHL.`, tall);
  const parts: CaptionParts = {
    lines: [`Biggest playoff-odds moves this week, from 10,000 simulated seasons:`, ...all.slice(0, 6).map((m) => `${m.code} ${pct(m.before)} to ${pct(m.after)}`)],
    must: 2, link: `${SITE}/outlook`,
    team: (up[0] ?? down[0])?.code,
  };
  const alt = `${up.length + down.length} teams, each with its playoff chance a week ago and now.`;
  return { kind: "movers", title: "Weekly playoff movers", due, why: "Mondays", svg: svg(W, H, body), size: [W, H], format, parts, caption: fullCaption(parts), alt };
}

// ------------------------------------------------------------------------------------------------ weekly real or grey

export function realOrGrey(asOf: string, teams: RecordVsPlay[], grey: number, level: number, due: boolean): Post {
  const W = 1080, H = 1350, pad = 56;
  const rows = [...teams].filter((t) => t.xg.share != null).sort((a, b) => b.xg.share! - a.xg.share!);
  const bx = pad + 70, bw = W - 2 * pad - 70 - 14 - 76 - 14 - 104;
  const lo = 0.38, hi = 0.62;
  const X = (v: number) => bx + ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * bw;
  const flagged = rows.filter((r) => r.verdict !== "even" && r.recordAbove !== (r.xg.share! > 0.5));
  const groups = [
    { v: "good", label: "Clearly better", col: C.blue },
    { v: "even", label: "Grey area: can't tell yet", col: C.grey },
    { v: "bad", label: "Clearly worse", col: C.red },
  ].map((g) => ({ ...g, rows: rows.filter((r) => r.verdict === g.v) })).filter((g) => g.rows.length);
  const rh = 26.4;
  let y = 238;
  let body = header(W, pad, `Weekly · through ${day(asOf)}`)
    + text(pad, 150, "Real or grey?", { size: 52, family: HEAD, weight: 700 })
    + runs(pad, 188, [{ s: "Every team's share of 5v5 expected goals. ", fill: C.text2 }, { s: `${grey} of ${rows.length}`, weight: 700 }, { s: " are still in the grey area.", fill: C.text2 }], 19)
    + [0.4, 0.5, 0.6].map((v) => text(X(v), y - 10, pct(v), { size: 13, fill: v === 0.5 ? C.ink : C.grey, weight: v === 0.5 ? 600 : 400, anchor: "middle" })).join("")
    + text(W - pad - 104 - 14, y - 10, "xG share", { size: 13, fill: C.grey, anchor: "end" })
    + text(W - pad, y - 10, "Record", { size: 13, fill: C.grey, anchor: "end" });
  for (const g of groups) {
    body += text(pad, y + 28, `${g.label.toUpperCase()} · ${g.rows.length}`, { size: 18, weight: 700, fill: g.col });
    y += 38;
    const start = y;
    for (const [i, r] of g.rows.entries()) {
      const cy = start + i * rh + rh / 2, s = r.xg.share!;
      const half = r.lo != null ? (r.hi! - r.lo) / 2 : 0;
      const col = r.verdict === "good" ? C.blue : r.verdict === "bad" ? C.red : C.greyMark;
      body += coded(pad, cy + 6, r.code, { size: 18 })
        + (half ? `<rect x="${X(0.5 - half)}" y="${cy - 11}" width="${X(0.5 + half) - X(0.5 - half)}" height="22" rx="4" fill="${C.zone}" opacity="0.55"/>` : "")
        + `<rect x="${Math.min(X(s), X(0.5))}" y="${cy - 5}" width="${Math.abs(X(s) - X(0.5))}" height="10" rx="3" fill="${col}"/>`
        + text(W - pad - 104 - 14, cy + 6, pct(s, 1), { size: 18, family: HEAD, weight: 700, fill: r.verdict === "even" ? C.grey : col, anchor: "end" })
        + text(W - pad, cy + 5, r.record + (flagged.includes(r) ? " *" : ""), { size: 15, fill: C.text2, anchor: "end" });
    }
    y += g.rows.length * rh;
    body += `<line x1="${X(0.5)}" x2="${X(0.5)}" y1="${start}" y2="${y}" stroke="${C.mid}" stroke-width="2"/>`;
    y += 6;
  }
  const note = flagged.length
    ? `* Record and play point opposite ways: ${flagged.map((r) => `${r.code} clearly ${r.xg.share! > 0.5 ? "better" : "worse"} than its record`).join(", ")}.`
    : "No team's record clearly disagrees with its 5v5 play this week.";
  body += text(pad, H - pad - 52, note, { size: 16, fill: C.text2, max: W - 2 * pad })
    + footer(W, H, pad, `Grey band: the ${level}% margin around even. A bar past it is clearly better or worse. Not affiliated with the NHL.`, true);
  const parts: CaptionParts = {
    lines: [
      `Real or grey? 5v5 expected-goal share for all ${rows.length} teams: clearly better, grey area or clearly worse (${level}% margin).`,
      `${grey} teams are still in the grey area: not yet clearly better or worse than average.`,
      ...flagged.slice(0, 3).map((r) => `${r.code} (${r.record}) is clearly ${r.xg.share! > 0.5 ? "better" : "worse"} than its record.`),
    ],
    must: 2, link: `${SITE}/teams`,
  };
  const alt = `All ${rows.length} teams ranked by 5v5 expected-goal share in three groups: clearly better than even (blue), too close to call (grey) and clearly worse (red). Each bar runs from 50% to the team's share, over a grey band for the margin around even.`;
  return { kind: "real-or-grey", title: "Weekly Real or grey?", due, why: "Wednesdays", svg: svg(W, H, body), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}

export { esc, fit, BODY };
