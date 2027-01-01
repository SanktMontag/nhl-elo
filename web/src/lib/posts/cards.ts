// The recap, movers and Real or grey cards as SVG (the spotlight is in spotlight.ts), plus their captions and alt text. Numbers come from web/src/lib (the same code the
// site uses), so a post never says something the site doesn't.

import { dateHeader, C, HEAD, BODY, chipWidth, coded, day, esc, fit, footer, header, para, pct, runs, svg, text, bandKey } from "./svg.ts";
import { CLEAR_WORDS, VERDICT_WORDS, isUpset, type Mover, type NightGame, type RecordVsPlay } from "../overview.ts";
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

/** A winner under 50% going in is an underdog; under 35% it is an upset. Wording only: the card says which. */
const bigUpset = (winnerChance: number) => Math.round(winnerChance * 100) < 35;
export const underdogTag = (winnerChance: number) => (isUpset(winnerChance) ? (bigUpset(winnerChance) ? " · upset" : " · underdog") : "");

export function recap(date: string, games: NightGame[], format: Format = "landscape"): Post {
  const tall = format === "portrait";
  const W = tall ? 1080 : 1200, H = tall ? 1350 : 675, pad = tall ? 56 : 48;
  const n = games.length;
  const earned = games.filter((g) => g.verdict === "earned").length;
  const stole = games.filter((g) => g.verdict === "stole").length;
  const coin = games.filter((g) => g.verdict === "coin flip").length;
  const upsets = games.filter((g) => isUpset(g.winnerChance)).sort((a, b) => a.winnerChance - b.winnerChance);   // underdog wins, biggest first
  const wordFor = upsets.length && bigUpset(upsets[0].winnerChance) ? "upset by the odds" : "underdog win";
  const headline = n === 1 ? (earned ? "The winner carried the play." : stole ? "The winner won against the play." : "Close on the play.")
    : `${earned} of ${n} winners carried the play.`;
  const upsetText = upsets.length === 0 ? "Every favourite won."
    : `${upsets.length === 1 ? `The only ${wordFor}` : `${upsets.length} underdog wins${bigUpset(upsets[0].winnerChance) ? ", the biggest an upset by the odds" : ""}`}: ${upsets.slice(0, 2)
      .map((g) => `${g.winner} (${pct(g.winnerChance)} to win going in) won ${winnerLine(g).replace(/^[A-Z]{2,3} /, "")}`).join("; ")}${upsets.length > 2 ? "; and more" : ""}.`;
  const sub = `${stole ? `${stole} won against it` : "None won against it"}, ${coin === 1 ? "1 was close" : `${coin || "none"} were close`}. ${upsetText}`;

  // portrait: the sub-line wraps and the games run in one tall column; landscape: two columns on a busy night
  let top: number, intro: string;
  if (tall) {
    const p = para(pad, 214, sub, { size: 23, max: (W - 2 * pad) * 0.95, fill: C.text2, lines: 3 });
    intro = text(pad, 166, headline, { size: 56, family: HEAD, weight: 700, max: W - 2 * pad }) + p.svg;
    top = p.end + 36;
  } else {
    const p = para(pad, 170, sub, { size: 18, lh: 23, max: (W - 2 * pad) * 0.95, fill: C.text2, lines: 2 });
    intro = text(pad, 138, headline, { size: 44, family: HEAD, weight: 700, max: W - 2 * pad }) + p.svg;
    top = p.end + 22;
  }
  const bottom = H - pad - (tall ? 52 : 34);
  const one = tall || n <= 7;
  const perCol = one ? n : Math.ceil(n / 2);
  // A light night (a third of game nights have 1–3 games): each game gets a panel with its expected-goals bars.
  const roomEach = (bottom - top - (tall ? 195 : 0)) / Math.max(n, 1);
  const rich = roomEach >= (tall ? 190 : 170);
  const rowH = rich ? Math.min(tall ? (n === 1 ? 340 : 250) : 200, roomEach) : Math.min(tall ? 128 : one ? 68 : 56, (bottom - top) / Math.max(perCol, 1));
  const twoLine = !rich && tall && rowH >= 100;         // a lighter night in portrait: a second line per game
  const colW = one ? W - 2 * pad : (W - 2 * pad - 48) / 2;
  const fs = twoLine ? 40 : Math.min(tall ? 32 : one ? 30 : 24, Math.floor(rowH * 0.5));
  const xgX = tall ? 360 : one ? 330 : Math.min(250, colW * 0.47);
  let rows = "";
  const richRow = (g: NightGame, y0: number) => {
    const x = pad, w = W - 2 * pad;
    const sc = tall && n === 1 ? 1.5 : 1;                  // a one-game night in portrait: everything bigger
    const sy = y0 + (tall ? 50 : 44) * sc, big = (tall ? 48 : 40) * sc;
    const v = g.verdict ? VERDICT_WORDS[g.verdict] + underdogTag(g.winnerChance) : "";
    let out = scoreLine(x, sy, big, g)
      + text(x + w, sy, v, { size: (tall ? 30 : 26) * sc, family: HEAD, weight: g.verdict === "coin flip" ? 500 : 700, fill: g.verdict === "coin flip" ? C.grey : C.ink, anchor: "end" });
    // each side's bar is its expected goals (dark for the side that carried the play); the tick is the goals scored
    const bx = x + (tall ? 70 : 64) * sc, bw = w - (tall ? 70 : 64) * sc - 150 * sc, bh = (tall ? 18 : 16) * sc, gap = (tall ? 32 : 28) * sc;
    const by = sy + (tall ? 30 : 24) * sc;
    const cols = verdictBarColours(g), gmax = Math.max(g.awayXg ?? 0, g.homeXg ?? 0, g.awayGoals, g.homeGoals, 1);
    ([[g.away, g.awayXg, g.awayGoals], [g.home, g.homeXg, g.homeGoals]] as const).forEach(([code, xg, goals], j) => {
      const yy = by + j * gap, sx = (v: number) => (v / gmax) * bw;
      out += coded(x, yy + bh - 2, code, { size: (tall ? 20 : 18) * sc, home: code === g.home })
        + `<rect x="${bx}" y="${yy}" width="${bw}" height="${bh}" rx="4" fill="${C.line}"/>`
        + (xg != null ? `<rect x="${bx}" y="${yy}" width="${Math.max(3, sx(xg))}" height="${bh}" rx="4" fill="${cols[j]}"/>` : "")
        + `<rect x="${bx + sx(goals) - 2}" y="${yy - 6 * sc}" width="4" height="${bh + 12 * sc}" fill="${C.ink}"/>`
        + text(x + w - 80 * sc, yy + bh - 2, String(goals), { size: (tall ? 26 : 22) * sc, family: HEAD, weight: 700, anchor: "end" })
        + text(x + w, yy + bh - 2, xg == null ? "–" : xg.toFixed(1), { size: (tall ? 21 : 18) * sc, fill: C.text2, anchor: "end" });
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
    const v = g.verdict ? VERDICT_WORDS[g.verdict] + underdogTag(g.winnerChance) : "";
    rows += text(x + colW, y, v, { size: twoLine ? 28 : Math.min(tall ? 24 : one ? 22 : 18, fs - 3), weight: g.verdict === "coin flip" ? 400 : 600, fill: g.verdict === "coin flip" ? C.grey : C.ink, anchor: "end" });
    rows += `<line x1="${x}" x2="${x + colW}" y1="${top + (r + 1) * rowH}" y2="${top + (r + 1) * rowH}" stroke="${C.line}"/>`;
  });
  // portrait with room to spare: show how to read it (a light night's bars), or say what the three words mean
  const used = top + (rich ? n : perCol) * rowH;
  if (tall && rich && bottom - used >= 140) {
    const ky = used + 24, x0 = pad + 28;
    rows += `<rect x="${pad}" y="${ky}" width="${W - 2 * pad}" height="140" rx="10" fill="${C.white}" stroke="${C.line}"/>`
      + `<rect x="${x0}" y="${ky + 62}" width="300" height="20" rx="4" fill="${C.line}"/>`
      + `<rect x="${x0}" y="${ky + 62}" width="190" height="20" rx="4" fill="${C.ink}"/>`
      + `<rect x="${x0 + 248}" y="${ky + 56}" width="4" height="32" fill="${C.ink}"/>`
      + text(x0 + 190, ky + 112, "expected goals", { size: 18, fill: C.text2, anchor: "middle" })
      + `<line x1="${x0 + 190}" x2="${x0 + 190}" y1="${ky + 86}" y2="${ky + 96}" stroke="${C.mid}" stroke-width="1.5"/>`
      + text(x0 + 250, ky + 44, "goals", { size: 18, fill: C.text2, anchor: "middle" })
      + `<line x1="${x0 + 250}" x2="${x0 + 250}" y1="${ky + 48}" y2="${ky + 54}" stroke="${C.mid}" stroke-width="1.5"/>`
      + text(x0 + 470, ky + 50, "goals", { size: 17, fill: C.grey, anchor: "end" }) + text(x0 + 560, ky + 50, "xG", { size: 17, fill: C.grey, anchor: "end" })
      + text(x0 + 470, ky + 86, "4", { size: 26, family: HEAD, weight: 700, anchor: "end" }) + text(x0 + 560, ky + 86, "3.3", { size: 21, fill: C.text2, anchor: "end" })
      + ([[C.ink, "carried the play"], [C.greyMark, "close"], [C.zone, "the other side"]] as const).map(([c, l], i) =>
        `<rect x="${x0 + 640}" y="${ky + 40 + i * 30}" width="46" height="16" rx="4" fill="${c}"/>` + text(x0 + 702, ky + 54 + i * 30, l, { size: 19, fill: C.text2 })).join("");
  } else if (tall && !rich && bottom - used >= 250) {
    const ky = used + 56;
    const key: [string, string][] = [
      ["Carried play", `replaying the same chances, the winner wins ${CLEAR_WORDS} or more`],
      ["Against the play", `replaying them, the loser wins ${CLEAR_WORDS} or more`],
      ["Close", `neither side wins ${CLEAR_WORDS} replays`],
    ];
    rows += `<rect x="${pad}" y="${ky}" width="${W - 2 * pad}" height="190" rx="10" fill="${C.white}" stroke="${C.line}"/>`
      + text(pad + 28, ky + 44, "HOW TO READ IT", { size: 15, weight: 600, fill: C.grey })
      + key.map(([k, v], i) => runs(pad + 28, ky + 90 + i * 38, [{ s: `${k}: `, weight: 700, family: HEAD }, { s: v, fill: C.text2 }], 24)).join("");
  }
  const body = dateHeader(W, pad, day(date, true), tall ? 44 : 38) + intro + rows
    + footer(W, H, pad, rich ? `Bar: expected goals, dark for the side that carried the play (wins ${CLEAR_WORDS} replays or more of the same chances). Tick: goals scored. Solid chip: home. One game is mostly luck, so no result is coloured blue or red. Not affiliated with the NHL.` : `Carried play / against the play: the winner / loser wins ${CLEAR_WORDS} replays or more of the same chances. Solid chip: home. One game is mostly luck, so no result is coloured blue or red. Not affiliated with the NHL.`, tall);

  const parts: CaptionParts = {
    lines: [
      `${day(date, true)}: ${plural(n, "game")}.`,
      n === 1 ? headline : `${earned === 1 ? "1 winner" : `${earned} winners`} carried the play on expected goals, ${stole || "none"} won against it, ${coin || "none"} ${coin === 1 ? "was close" : "were close"}.`,
      upsetText,
    ],
    must: 2, link: `${SITE}/games`,
    team: upsets[0]?.winner,                       // the biggest upset; no upset, no team tag
  };
  const alt = `Table of the ${n === 1 ? "score" : `${n} scores`} from ${day(date, true)}, with each side's expected goals and whether the winner carried the play, won against it, or it was close.`;
  return { kind: "recap", title: "Daily recap", due: n > 0, why: "Every morning after games", svg: svg(W, H, body), size: [W, H], format, parts, caption: fullCaption(parts), alt };
}

// ------------------------------------------------------------------------------------------------ game spotlight

/** Neutral single-game xG bars (recap panels), seen from neither side. One game is never blue or red: the side that
 *  carried the play gets the dark bar, the other a light one; close is mid grey for both. From the game's verdict, so
 *  the dark bar always matches the word beside it. */
function verdictBarColours(g: NightGame): [string, string] {
  if (!g.verdict || g.verdict === "coin flip") return [C.greyMark, C.greyMark];
  const carrier = g.verdict === "earned" ? g.winner : g.loser;
  return carrier === g.away ? [C.ink, C.zone] : [C.zone, C.ink];
}

// ------------------------------------------------------------------------------------------------ weekly movers

const SIMS = 10_000;
export const MOVER_TRACK = "#E7ECF0", MOVER_BASE = "#A3ACB5";   // portrait bars: the empty track, and the part up to last week or now
/** The change that re-running the simulations alone could give (90%), as a share. */
const marginAt = (m: Mover, sims: number) => 1.645 * Math.sqrt((m.before * (1 - m.before) + m.after * (1 - m.after)) / sims);
/** Is a change in playoff chance bigger than the simulations' own noise? */
export const clearMove = (m: Mover, sims = SIMS) => Math.abs(m.change) > marginAt(m, sims);

export function movers(since: string, asOf: string, up: Mover[], down: Mover[], due: boolean, format: Format = "landscape", sims = SIMS): Post {
  const runsText = sims.toLocaleString("en-US"), simMargin = (m: Mover) => marginAt(m, sims), clearMove = (m: Mover) => Math.abs(m.change) > simMargin(m);
  const tall = format === "portrait";
  const W = tall ? 1080 : 1200, H = tall ? 1350 : 675, pad = tall ? 56 : 48;
  const all = [...up, ...down].sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  const lead = all[0];
  const pts = (m: Mover) => Math.abs(Math.round(m.change * 100));
  const headline = lead ? `${lead.code} playoff odds ${lead.change > 0 ? "jumped" : "fell"} ${pts(lead)} points.` : "A quiet week in the playoff race.";
  const subText = `The biggest changes this week, from ${runsText} simulated seasons.`;
  // the same layout as Real or grey: team chip, a bar from a centre line over the grey margin, then the figures
  const z = tall ? { head: 52, hy: 150, sub: 19, sy: 188, key: 22, ky: 236, axis: 288, label: 18, labelH: 40, code: 28, change: 30, odds: 21, bar: 18, band: 36 }
    : { head: 40, hy: 132, sub: 17, sy: 162, key: 16, ky: 192, axis: 222, label: 15, labelH: 23, code: 18, change: 20, odds: 15, bar: 10, band: 22 };
  const groups = [{ label: "Up", rows: up, col: C.blue }, { label: "Down", rows: down, col: C.red }].filter((g) => g.rows.length);
  const n = up.length + down.length;
  const bottom = H - pad - (tall ? 56 : 30);
  const rh = Math.min(tall ? 86 : 36, (bottom - z.axis - groups.length * z.labelH) / Math.max(n, 1));
  const oddsW = tall ? 190 : 150, changeW = tall ? 90 : 70;
  const bx = pad + (tall ? 90 : 70), bw = W - pad - oddsW - changeW - 24 - bx, mid = bx + bw / 2;
  const scale = Math.max(0.1, ...all.map((m) => Math.abs(m.change)));
  const X = (v: number) => mid + (v / scale) * (bw / 2);
  const cx = W - pad - oddsW;
  let body = header(W, pad, `Weekly · ${day(since)} – ${day(asOf)}`)
    + text(pad, z.hy, headline, { size: z.head, family: HEAD, weight: 700, max: W - 2 * pad })
    + text(pad, z.sy, subText, { size: z.sub, fill: C.text2 });
  if (n && !tall) body += bandKey(pad, z.ky, z.key, "a change this small could just be chance in the simulations", { max: W - 2 * pad });
  // portrait: bars on a 0 to 100% scale; a picture key shows last week's tick and where it is now
  if (n && tall) body += `<rect x="${pad}" y="${z.ky - 14}" width="270" height="20" rx="4" fill="${MOVER_TRACK}"/><rect x="${pad}" y="${z.ky - 14}" width="110" height="20" rx="4" fill="${MOVER_BASE}"/>`
    + `<rect x="${pad + 110}" y="${z.ky - 14}" width="80" height="20" rx="3" fill="${C.blue}"/><rect x="${pad + 108}" y="${z.ky - 20}" width="4" height="32" fill="${C.ink}"/>`
    + text(pad + 110, z.ky + 24, "last week", { size: 16, fill: C.text2, anchor: "middle" }) + text(pad + 190, z.ky + 24, "now", { size: 16, fill: C.text2, anchor: "middle" })
    + `<line x1="${pad + 110}" x2="${pad + 110}" y1="${z.ky + 12}" y2="${z.ky + 14}" stroke="${C.mid}"/>`
    + runs(pad + 320, z.ky - 2, [{ s: "Playoff odds, 0 to 100%. ", weight: 700 }, { s: "Blue or red when the change beats the simulations' own noise.", fill: C.text2 }], 17);
  if (tall) {
    const cz = 44, chipW = chipWidth(cz), tx = pad + chipW + 24, tw = W - pad - 250 - tx, topY = z.ky + 44;
    const rhM = Math.min(100, (bottom - topY - groups.length * 44) / Math.max(n, 1));
    if (n) body += text(W - pad - 140, topY - 8, "Change", { size: 14, fill: C.grey, anchor: "end" }) + text(W - pad, topY - 8, "Now", { size: 14, fill: C.grey, anchor: "end" });
    let yy = topY;
    for (const g of groups) {
      body += text(pad, yy + 30, g.label.toUpperCase(), { size: 24, weight: 700, fill: g.rows.every(clearMove) ? g.col : C.grey });
      yy += 44;
      for (const m of g.rows) {
        const cy = yy + rhM / 2, clear = clearMove(m), col = clear ? g.col : C.greyMark, bh = 28;
        const px = (v: number) => tx + v * tw, lo = Math.min(m.before, m.after), hi = Math.max(m.before, m.after);
        body += coded(pad, cy + cz * 0.34, m.code, { size: cz })
          + `<rect x="${tx}" y="${cy - bh / 2}" width="${tw}" height="${bh}" rx="5" fill="${MOVER_TRACK}"/>`
          + `<rect x="${tx}" y="${cy - bh / 2}" width="${Math.max(2, px(lo) - tx)}" height="${bh}" rx="5" fill="${MOVER_BASE}"/>`
          + `<rect x="${px(lo)}" y="${cy - bh / 2}" width="${Math.max(3, px(hi) - px(lo))}" height="${bh}" rx="3" fill="${col}"/>`
          + `<rect x="${px(m.before) - 2}" y="${cy - bh / 2 - 6}" width="4" height="${bh + 12}" fill="${C.ink}"/>`
          + text(W - pad - 140, cy + z.change * 0.34, `${m.change > 0 ? "+" : "−"}${pts(m)}`, { size: z.change, family: HEAD, weight: 700, fill: clear ? col : C.grey, anchor: "end" })
          + text(W - pad, cy + 14, pct(m.after), { size: 34, family: HEAD, weight: 700, anchor: "end" });
        yy += rhM;
      }
    }
  } else {
  if (n) body += [-scale, 0, scale].map((v) => text(X(v), z.axis - 4, v === 0 ? "No change" : `${v > 0 ? "+" : "−"}${Math.round(Math.abs(v) * 100)}`,
    { size: 13, fill: v === 0 ? C.ink : C.grey, weight: v === 0 ? 600 : 400, anchor: "middle" })).join("")
    + text(cx, z.axis - 4, "Points", { size: 13, fill: C.grey, anchor: "end" })
    + text(W - pad, z.axis - 4, "Playoff odds", { size: 13, fill: C.grey, anchor: "end" });
  let y = z.axis;
  for (const g of groups) {
    body += text(pad, y + z.labelH - 8, g.label.toUpperCase(), { size: z.label, weight: 700, fill: g.rows.every(clearMove) ? g.col : C.grey });
    y += z.labelH;
    const start = y;
    for (const m of g.rows) {
      const cy = y + rh / 2, clear = clearMove(m), col = clear ? g.col : C.greyMark, half = Math.max(2, X(simMargin(m)) - mid);
      body += coded(pad, cy + z.code * 0.34, m.code, { size: z.code })
        + `<rect x="${mid - half}" y="${cy - z.band / 2}" width="${2 * half}" height="${z.band}" rx="4" fill="${C.zone}" opacity="0.55"/>`
        + `<rect x="${Math.min(mid, X(m.change))}" y="${cy - z.bar / 2}" width="${Math.abs(X(m.change) - mid)}" height="${z.bar}" rx="3" fill="${col}"/>`
        + text(cx, cy + z.change * 0.34, `${m.change > 0 ? "+" : "−"}${pts(m)}`, { size: z.change, family: HEAD, weight: 700, fill: clear ? col : C.grey, anchor: "end" })
        + text(W - pad, cy + z.odds * 0.34, `${pct(m.before)} to ${pct(m.after)}`, { size: z.odds, fill: C.text2, anchor: "end" });
      y += rh;
    }
    body += `<line x1="${mid}" x2="${mid}" y1="${start}" y2="${y}" stroke="${C.mid}" stroke-width="2"/>`;
  }
  }
  body += footer(W, H, pad, tall ? `Blue or red: the change is bigger than re-running the simulations alone could give (90%). Not affiliated with the NHL.` : `Blue or red: the bar goes past the grey band, what re-running the simulations alone could change (90%). Not affiliated with the NHL.`, tall);
  const parts: CaptionParts = {
    lines: [`Biggest playoff-odds moves this week, from ${runsText} simulated seasons:`, ...all.slice(0, 6).map((m) => `${m.code} ${pct(m.before)} to ${pct(m.after)}`)],
    must: 2, link: `${SITE}/outlook`,
    team: (up[0] ?? down[0])?.code,
  };
  const alt = `${n} teams in two groups, up and down. Each has a bar from no change showing how far its playoff chance moved in a week, with the chance before and after.`;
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
  const rh = 25.6;
  let y = 264;
  let body = header(W, pad, `Weekly · through ${day(asOf)}`)
    + text(pad, 150, "Real or grey?", { size: 52, family: HEAD, weight: 700 })
    + runs(pad, 188, [{ s: "Every team's share of 5v5 expected goals. ", fill: C.text2 }, { s: `${grey} of ${rows.length}`, weight: 700 }, { s: " are still in the grey area.", fill: C.text2 }], 19)
    + bandKey(pad, 222, 18, "too close to 50% to call")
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
    + footer(W, H, pad, `Grey band: the ${level}% margin around 50%. A bar past it is clearly better or worse. Not affiliated with the NHL.`, true);
  const parts: CaptionParts = {
    lines: [
      `Real or grey? 5v5 expected-goal share for all ${rows.length} teams: clearly better, grey area or clearly worse (${level}% margin).`,
      `${grey} teams are still in the grey area: not yet clearly better or worse than average.`,
      ...flagged.slice(0, 3).map((r) => `${r.code} (${r.record}) is clearly ${r.xg.share! > 0.5 ? "better" : "worse"} than its record.`),
    ],
    must: 2, link: `${SITE}/teams`,
  };
  const alt = `All ${rows.length} teams ranked by 5v5 expected-goal share in three groups: clearly better than average (blue), too close to call (grey) and clearly worse (red). Each bar runs from 50% to the team's share, over a grey band for the margin around 50%.`;
  return { kind: "real-or-grey", title: "Weekly Real or grey?", due, why: "Wednesdays", svg: svg(W, H, body), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}

export { esc, fit, BODY };
