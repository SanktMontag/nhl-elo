// The four post cards as SVG, plus their captions and alt text. Numbers come from web/src/lib (the same code the
// site uses), so a post never says something the site doesn't.

import { C, HEAD, BODY, day, esc, fit, footer, header, pct, runs, signed, svg, text, width } from "./svg.ts";
import { DESERVED_GAP, VERDICT_WORDS, type Mover, type NightGame, type RecordVsPlay } from "../../src/lib/overview.ts";

export interface Post { kind: string; title: string; due: boolean; why: string; svg: string; caption: string; alt: string; size: [number, number] }

const SITE = "greyareahockey.com";
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const score = (g: NightGame) => `${g.away} ${g.awayGoals}–${g.homeGoals} ${g.home}${g.extra ? ` (${g.extra})` : ""}`;
const winnerLine = (g: NightGame) => {
  const homeWon = g.homeGoals > g.awayGoals;
  return homeWon ? `${g.home} ${g.homeGoals}–${g.awayGoals} vs ${g.away}` : `${g.away} ${g.awayGoals}–${g.homeGoals} at ${g.home}`;
};

// ------------------------------------------------------------------------------------------------ daily recap

export function recap(date: string, games: NightGame[]): Post {
  const W = 1200, H = 675, pad = 48;
  const n = games.length;
  const earned = games.filter((g) => g.verdict === "earned").length;
  const stole = games.filter((g) => g.verdict === "stole").length;
  const coin = games.filter((g) => g.verdict === "coin flip").length;
  const upsets = games.filter((g) => g.winnerChance < 0.5).sort((a, b) => a.winnerChance - b.winnerChance);
  const headline = n === 1 ? (earned ? "The winner earned it." : stole ? "The winner stole one." : "A coin flip.")
    : `${earned} of ${n} winners earned it.`;
  const upsetText = upsets.length === 0 ? "Every favourite won."
    : `${upsets.length === 1 ? "The only upset by the odds" : `${upsets.length} upsets by the odds`}: ${upsets.slice(0, 2)
      .map((g) => `${g.winner} (${pct(g.winnerChance)}) won ${winnerLine(g).replace(/^[A-Z]{3} /, "")}`).join("; ")}${upsets.length > 2 ? "; and more" : ""}.`;
  const sub = `${plural(stole, "stole one", "stole one")}, ${coin === 1 ? "1 was a coin flip" : `${coin} were coin flips`}. ${upsetText}`
    .replace(/^0 stole one, /, "None stole one, ");

  const top = 200, bottom = H - pad - 34;
  const one = n <= 7;                                   // a light night: one wide column with bigger rows
  const perCol = one ? n : Math.ceil(n / 2);
  const rowH = Math.min(one ? 68 : 56, (bottom - top) / Math.max(perCol, 1));
  const colW = one ? W - 2 * pad : (W - 2 * pad - 48) / 2;
  const fs = Math.min(one ? 30 : 24, Math.floor(rowH * 0.5));
  let rows = "";
  games.forEach((g, i) => {
    const col = one ? 0 : Math.floor(i / perCol), r = one ? i : i % perCol;
    const x = pad + col * (colW + 48), y = top + r * rowH + rowH * 0.62;
    const homeWon = g.homeGoals > g.awayGoals;
    const st = (win: boolean) => ({ weight: win ? 700 : 500, fill: win ? C.ink : C.grey, family: HEAD });
    rows += runs(x, y, [
      { s: `${g.away} ${g.awayGoals}`, ...st(!homeWon) }, { s: " – ", fill: C.mid, family: HEAD },
      { s: `${g.homeGoals} ${g.home}`, ...st(homeWon) }, { s: g.extra ? ` ${g.extra}` : "", fill: C.grey, family: HEAD },
    ], fs);
    if (g.awayXg != null && g.homeXg != null) rows += text(x + (one ? 330 : Math.min(250, colW * 0.47)), y, `xG ${g.awayXg.toFixed(1)}–${g.homeXg.toFixed(1)}`, { size: Math.min(one ? 20 : 16, fs - 4), fill: C.grey });
    const v = g.verdict ? VERDICT_WORDS[g.verdict] + (g.winnerChance < 0.5 ? " · upset" : "") : "";
    rows += text(x + colW, y, v, { size: Math.min(one ? 22 : 18, fs - 3), weight: g.verdict === "coin flip" ? 400 : 600, fill: g.verdict === "coin flip" ? C.grey : C.ink, anchor: "end" });
    rows += `<line x1="${x}" x2="${x + colW}" y1="${top + (r + 1) * rowH}" y2="${top + (r + 1) * rowH}" stroke="${C.line}"/>`;
  });
  const body = header(W, pad, `Last night · ${day(date)}`)
    + text(pad, 140, headline, { size: 44, family: HEAD, weight: 700, max: W - 2 * pad })
    + text(pad, 174, sub, { size: 19, fill: C.text2, max: W - 2 * pad })
    + rows
    + footer(W, H, pad, `Earned it / stole one: winner ahead / behind by ${DESERVED_GAP}+ xG. One game is mostly luck, so nothing is coloured. Not affiliated with the NHL.`);

  const caption = [
    `${day(date, true)}: ${plural(n, "game")}.`,
    n === 1 ? headline : `${earned === 1 ? "1 winner" : `${earned} winners`} earned it on expected goals, ${stole || "none"} stole one, ${coin || "none"} ${coin === 1 ? "was a coin flip" : "were coin flips"}.`,
    upsetText,
    `Every game, with xG: ${SITE}/games`,
  ].join("\n");
  const alt = `Table of last night's ${n} scores with each side's expected goals and whether the winner earned it, stole one or won a coin flip.`;
  return { kind: "recap", title: "Daily recap", due: n > 0, why: "Every morning after games", svg: svg(W, H, body), caption, alt, size: [W, H] };
}

// ------------------------------------------------------------------------------------------------ game spotlight

export function spotlight(date: string, g: NightGame, nightMax: number, play: RecordVsPlay | null): Post {
  const W = 1080, H = 1080, pad = 60;
  const homeWon = g.homeGoals > g.awayGoals;
  const big = winnerLine(g).replace(" vs ", "–").replace(" at ", "–");
  const [wGoals, lGoals] = homeWon ? [g.homeGoals, g.awayGoals] : [g.awayGoals, g.homeGoals];
  const wxg = (homeWon ? g.homeXg : g.awayXg) ?? 0, lxg = (homeWon ? g.awayXg : g.homeXg) ?? 0;
  const where = homeWon ? `against ${g.loser}` : `at ${g.loser}`;
  const scoreText = `${g.winner} ${wGoals}–${lGoals} ${g.loser}${g.extra ? ` (${g.extra})` : ""}`;
  const barX = pad + 90, barW = W - 2 * pad - 90 - 80;
  const bar = (y: number, code: string, v: number, bold: boolean) =>
    text(pad, y + 19, code, { size: 26, family: HEAD, weight: bold ? 700 : 500, fill: bold ? C.ink : C.grey })
    + `<rect x="${barX}" y="${y}" width="${barW}" height="22" rx="6" fill="${C.line}"/>`
    + `<rect x="${barX}" y="${y}" width="${Math.max(4, (v / nightMax) * barW)}" height="22" rx="6" fill="${C.greyMark}"/>`
    + text(W - pad, y + 19, v.toFixed(1), { size: 26, family: HEAD, weight: 600, anchor: "end" });
  let tie = "";
  let tieCaption = "";
  if (play && play.xg.share != null) {
    const s = pct(play.xg.share, 1), col = play.verdict === "good" ? C.blue : play.verdict === "bad" ? C.red : C.grey;
    const line = play.verdict === "bad" ? `Not a one-off. ${g.winner}'s season 5v5 xG share is clearly below even, despite a ${play.record} record.`
      : play.verdict === "good" ? `Usually they earn it: ${g.winner}'s season 5v5 xG share is clearly above even.`
      : `${g.winner}'s season 5v5 xG share can't be told apart from even yet: still in the grey.`;
    tieCaption = line.replace("Not a one-off. ", "Not a one-off: ").replace(" is clearly", ` is ${s}, clearly`).replace(" can't", ` (${s}) can't`);
    const y = 680;
    const words = line.split(" ");
    let l1 = "", l2 = "";
    const room = W - 2 * pad - 210 - 40;                  // text column inside the box, with margin for estimate error
    for (const w of words) (width(l1 + " " + w, 22) * 1.12 < room && !l2 ? (l1 = l1 ? `${l1} ${w}` : w) : (l2 = l2 ? `${l2} ${w}` : w));
    tie = `<rect x="${pad}" y="${y}" width="${W - 2 * pad}" height="120" rx="10" fill="${C.white}" stroke="${C.line}"/>`
      + text(pad + 26, y + 76, s, { size: 50, family: HEAD, weight: 700, fill: col })
      + text(pad + 210, y + 52, l1, { size: 22, fill: C.text2 }) + text(pad + 210, y + 84, l2, { size: 22, fill: C.text2 });
  }
  const body = header(W, pad, `Game spotlight · ${day(date)}`)
    + text(pad, 190, "STOLE ONE", { size: 20, weight: 600, fill: C.grey })
    + text(pad, 320, scoreText.replace(/ \((OT|SO)\)$/, ""), { size: 132, family: HEAD, weight: 700, max: W - 2 * pad })
    + text(pad, 380, `${g.winner} won ${where}${g.extra ? ` in ${g.extra === "OT" ? "overtime" : "a shootout"}` : ""} while creating less: ${wxg.toFixed(1)} expected goals to ${lxg.toFixed(1)}.`, { size: 24, fill: C.text2, max: W - 2 * pad })
    + text(pad, 470, "Expected goals, all situations", { size: 22, family: HEAD, weight: 600 })
    + bar(500, g.winner, wxg, true) + bar(546, g.loser, lxg, false)
    + text(pad, 610, `Bars to the same scale (0–${nightMax.toFixed(1)}, the night's highest). ${g.winner} had a ${pct(g.winnerChance)} chance before the game.`, { size: 17, fill: C.grey, max: W - 2 * pad })
    + tie
    + footer(W, H, pad, "One game is mostly luck; the season number has a range. Not affiliated with the NHL.");
  void big;
  const caption = [
    `Stole one: ${scoreText}.`,
    `${g.loser} had ${lxg.toFixed(1)} expected goals to ${g.winner}'s ${wxg.toFixed(1)}.`,
    tieCaption,
  ].filter(Boolean).join("\n");
  const alt = `Final score ${scoreText} with an expected-goals bar for each team${play ? ` and ${g.winner}'s season 5v5 expected-goal share` : ""}.`;
  return { kind: "spotlight", title: "Game spotlight", due: true, why: `A winner was outchanced by ${DESERVED_GAP}+ xG`, svg: svg(W, H, body), caption, alt, size: [W, H] };
}

// ------------------------------------------------------------------------------------------------ weekly movers

export function movers(since: string, asOf: string, up: Mover[], down: Mover[], due: boolean): Post {
  const W = 1200, H = 675, pad = 48;
  const all = [...up, ...down].sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  const lead = all[0];
  const pts = (m: Mover) => Math.abs(Math.round(m.change * 100));
  const headline = lead ? `${lead.name} ${lead.change > 0 ? "jumped" : "fell"} ${pts(lead)} points in a week.` : "A quiet week in the playoff race.";
  const colW = (W - 2 * pad - 56) / 2;
  let cols = "";
  ([["Up", up], ["Down", down]] as const).forEach(([title, rows], c) => {
    const x = pad + c * (colW + 56), y0 = 230;
    cols += text(x, y0, title, { size: 20, family: HEAD, weight: 600 })
      + `<line x1="${x}" x2="${x + colW}" y1="${y0 + 10}" y2="${y0 + 10}" stroke="${C.ink}" stroke-width="2"/>`;
    rows.forEach((m, i) => {
      const y = y0 + 10 + i * 56, cy = y + 30;
      const tx = x + 66, tw = colW - 66 - 170;
      const X = (p: number) => tx + p * tw;
      cols += text(x, cy + 7, m.code, { size: 20, family: HEAD, weight: 600 })
        + `<line x1="${tx}" x2="${tx + tw}" y1="${cy}" y2="${cy}" stroke="${C.line}" stroke-width="2"/>`
        + `<line x1="${X(0.5)}" x2="${X(0.5)}" y1="${cy - 7}" y2="${cy + 7}" stroke="${C.mid}"/>`
        + `<line x1="${X(m.before)}" x2="${X(m.after)}" y1="${cy}" y2="${cy}" stroke="${C.mid}" stroke-width="4"/>`
        + `<circle cx="${X(m.before)}" cy="${cy}" r="6" fill="${C.ice}" stroke="${C.mid}" stroke-width="2"/>`
        + `<circle cx="${X(m.after)}" cy="${cy}" r="7" fill="${C.ink}" stroke="${C.ice}" stroke-width="2"/>`
        + text(x + colW - 62, cy + 6, `${pct(m.before)} to ${pct(m.after)}`, { size: 17, fill: C.text2, anchor: "end" })
        + text(x + colW, cy + 7, `${m.change > 0 ? "+" : "−"}${pts(m)}`, { size: 19, family: HEAD, weight: 700, anchor: "end" })
        + `<line x1="${x}" x2="${x + colW}" y1="${y + 56}" y2="${y + 56}" stroke="${C.line}"/>`;
    });
  });
  const body = header(W, pad, `The playoff race · ${day(since)} – ${day(asOf)}`)
    + text(pad, 140, headline, { size: 44, family: HEAD, weight: 700, max: W - 2 * pad })
    + text(pad, 174, "Biggest changes in playoff chances, from 10,000 simulated seasons rerun every night.", { size: 19, fill: C.text2 })
    + cols
    + footer(W, H, pad, `Hollow dot: ${day(since)}. Solid dot: ${day(asOf)}. Scale 0–100%, line at 50%. Changes in percentage points. Not affiliated with the NHL.`);
  const caption = [
    `Biggest playoff-odds moves this week, from 10,000 simulated seasons:`,
    ...all.slice(0, 4).map((m) => `${m.code} ${pct(m.before)} → ${pct(m.after)}`),
    `Full outlook: ${SITE}/outlook`,
  ].join("\n");
  const alt = `${up.length + down.length} teams, each with its playoff chance a week ago and now.`;
  return { kind: "movers", title: "Weekly playoff movers", due, why: "Mondays", svg: svg(W, H, body), caption, alt, size: [W, H] };
}

// ------------------------------------------------------------------------------------------------ weekly real or grey

export function realOrGrey(asOf: string, teams: RecordVsPlay[], grey: number, level: number, due: boolean): Post {
  const W = 1080, H = 1350, pad = 56;
  const rows = [...teams].filter((t) => t.xg.share != null).sort((a, b) => b.xg.share! - a.xg.share!);
  const lo = Math.min(0.36, ...rows.map((r) => r.lo ?? r.xg.share!)) - 0.005, hi = Math.max(0.64, ...rows.map((r) => r.hi ?? r.xg.share!)) + 0.005;
  const bx = pad + 70, bw = W - 2 * pad - 70 - 14 - 76 - 14 - 104;
  const X = (v: number) => bx + ((v - lo) / (hi - lo)) * bw;
  const col = (v: string) => (v === "good" ? C.blue : v === "bad" ? C.red : C.mid);
  const tcol = (v: string) => (v === "good" ? C.blue : v === "bad" ? C.red : C.grey);
  const flagged = rows.filter((r) => r.verdict !== "even" && r.recordAbove !== (r.xg.share! > 0.5));
  const top = 262, rh = Math.min(29, (H - top - 150) / rows.length);
  let body = header(W, pad, `Weekly · through ${day(asOf)}`)
    + text(pad, 150, "Real or grey?", { size: 52, family: HEAD, weight: 700 })
    + runs(pad, 188, [{ s: "Every team's share of 5v5 expected goals, with its " + level + "% range. ", fill: C.text2 }], 19)
    + runs(pad, 214, [{ s: `${grey} of ${rows.length}`, weight: 700 }, { s: " still can't be told apart from even.", fill: C.text2 }], 19)
    + [0.4, 0.5, 0.6].map((v) => text(X(v), top - 10, pct(v), { size: 13, fill: v === 0.5 ? C.ink : C.grey, weight: v === 0.5 ? 600 : 400, anchor: "middle" })).join("")
    + text(W - pad - 104 - 14, top - 10, "xG share", { size: 13, fill: C.grey, anchor: "end" })
    + text(W - pad, top - 10, "Record", { size: 13, fill: C.grey, anchor: "end" })
    + `<line x1="${X(0.5)}" x2="${X(0.5)}" y1="${top - 2}" y2="${top + rows.length * rh}" stroke="${C.mid}"/>`;
  rows.forEach((r, i) => {
    const cy = top + i * rh + rh / 2, s = r.xg.share!;
    body += text(pad, cy + 6, r.code, { size: 18, family: HEAD, weight: 600 })
      + `<line x1="${bx}" x2="${bx + bw}" y1="${cy}" y2="${cy}" stroke="${C.line}"/>`
      + (r.lo != null ? `<rect x="${X(r.lo)}" y="${cy - 4.5}" width="${X(r.hi!) - X(r.lo)}" height="9" rx="4.5" fill="${col(r.verdict)}" opacity="0.3"/>` : "")
      + `<circle cx="${X(s)}" cy="${cy}" r="5.5" fill="${col(r.verdict)}" stroke="${C.ice}" stroke-width="2"/>`
      + text(W - pad - 104 - 14, cy + 6, pct(s, 1), { size: 18, family: HEAD, weight: 600, fill: tcol(r.verdict), anchor: "end" })
      + text(W - pad, cy + 5, r.record + (flagged.includes(r) ? " *" : ""), { size: 15, fill: C.text2, anchor: "end" });
  });
  const note = flagged.length
    ? `* Record and play point opposite ways: ${flagged.map((r) => `${r.code} clearly ${r.xg.share! > 0.5 ? "better" : "worse"} than its record`).join(", ")}.`
    : "No team's record clearly disagrees with its 5v5 play this week.";
  body += `<line x1="${pad}" x2="${W - pad}" y1="${H - pad - 56}" y2="${H - pad - 56}" stroke="${C.line}"/>`
    + text(pad, H - pad - 30, note, { size: 15, fill: C.text2, max: W - 2 * pad })
    + text(pad, H - pad, `Blue or red only when the range clears 50%. Not affiliated with the NHL. · ${SITE}`, { size: 14, fill: C.grey });
  const caption = [
    `Real or grey? 5v5 expected-goal share for all ${rows.length} teams, with ${level}% ranges.`,
    `${grey} teams still can't be told apart from even.`,
    ...flagged.slice(0, 3).map((r) => `${r.code} (${r.record}) is clearly ${r.xg.share! > 0.5 ? "better" : "worse"} than its record.`),
  ].join("\n");
  const alt = `All ${rows.length} teams ranked by 5v5 expected-goal share, each with a range bar; blue above even, red below, grey when the range includes 50%.`;
  return { kind: "real-or-grey", title: "Weekly Real or grey?", due, why: "Wednesdays", svg: svg(W, H, body), caption, alt, size: [W, H] };
}

export { esc, fit, BODY };
