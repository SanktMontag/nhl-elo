// "Games that matter" post: the coming week's games with the most playoff odds riding on them. The pipeline writes
// elo_leverage.csv (each side's playoff odds now, after a win and after a loss; see upcoming_leverage in
// simulate.py). The biggest game gets most of the card; two more follow. All lines share one 0–100% scale.
// Built every day for /posts but never scheduled: we are watching it before deciding whether to post it.

import { fullCaption, type Post } from "./cards.ts";
import type { CaptionParts } from "./platforms.ts";
import { C, coded, day, footer, HEAD, header, pct, svg, text } from "./svg.ts";

const SITE = "greyareahockey.com";

export interface LeverageRow {
  game_id: number; date: string; away: string; away_now: number; away_win: number; away_lose: number;
  home: string; home_now: number; home_win: number; home_lose: number;
}
interface SideOdds { code: string; now: number; win: number; lose: number }
interface BigGame { date: string; away: SideOdds; home: SideOdds; total: number }

const LONG_NICKNAMES = ["Maple Leafs", "Red Wings", "Blue Jackets", "Golden Knights", "Sea Lions"];
export const nickname = (full: string) => LONG_NICKNAMES.find((n) => full.endsWith(n)) ?? full.split(" ").pop()!;
/** The swing as the card prints it: the difference of the two rounded figures, so the three numbers agree. */
const swing = (t: SideOdds) => Math.round(t.win * 100) - Math.round(t.lose * 100);
const shortDay = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** Games after `after` (the last night already played), biggest first: the two sides' win-minus-lose gaps added. */
export function biggestGames(rows: LeverageRow[], after: string): BigGame[] {
  return rows.filter((r) => String(r.date) > after).map((r) => {
    const away = { code: r.away, now: r.away_now, win: r.away_win, lose: r.away_lose };
    const home = { code: r.home, now: r.home_now, win: r.home_win, lose: r.home_lose };
    return { date: String(r.date), away, home, total: away.win - away.lose + home.win - home.lose };
  }).sort((a, b) => b.total - a.total || a.date.localeCompare(b.date));
}

const dot = (cx: number, cy: number, r: number, won: boolean) => won
  ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${C.ink}"/>`
  : `<circle cx="${cx}" cy="${cy}" r="${r - 1}" fill="${C.white}" stroke="${C.ink}" stroke-width="3"/>`;

/** One side's movement line: lose (hollow), now (tick), win (solid) on 0–100%. */
function track(x0: number, x1: number, cy: number, t: SideOdds, r: number, w: number) {
  const X = (v: number) => x0 + v * (x1 - x0);
  return `<line x1="${x0}" x2="${x1}" y1="${cy}" y2="${cy}" stroke="${C.line}" stroke-width="2"/>`
    + `<line x1="${X(0.5)}" x2="${X(0.5)}" y1="${cy - 22}" y2="${cy + 22}" stroke="${C.line}" stroke-width="2"/>`
    + `<line x1="${X(t.lose)}" x2="${X(t.win)}" y1="${cy}" y2="${cy}" stroke="${C.greyMark}" stroke-width="${w}"/>`
    + `<line x1="${X(t.now)}" x2="${X(t.now)}" y1="${cy - r - 8}" y2="${cy + r + 8}" stroke="${C.mid}" stroke-width="5"/>`
    + dot(X(t.lose), cy, r, false) + dot(X(t.win), cy, r + 1, true);
}

const scale = (x0: number, x1: number, y: number) =>
  [0, 0.5, 1].map((v) => text(x0 + v * (x1 - x0), y, pct(v), { size: 16, fill: C.grey, anchor: "middle" })).join("");

export function matterCard(rows: LeverageRow[], after: string, names: Map<string, string>): Post | null {
  const games = biggestGames(rows, after);
  if (!games.length) return null;
  const [top, ...rest] = games;
  const name = (c: string) => nickname(names.get(c) ?? c);
  const first = games.reduce((a, g) => (g.date < a ? g.date : a), top.date);
  const last = games.reduce((a, g) => (g.date > a ? g.date : a), top.date);
  const W = 1080, H = 1350, pad = 56, inner = W - 2 * pad;
  let s = header(W, pad, first === last ? shortDay(first) : `${shortDay(first)} – ${shortDay(last)}`)
    + text(pad, 166, "Games that matter this week", { size: 58, family: HEAD, weight: 700, max: inner })
    + text(pad, 208, "Where one result moves the playoff odds most.", { size: 23, fill: C.text2, max: inner });

  const hy = 240, hh = 600;
  s += `<rect x="${pad}" y="${hy}" width="${inner}" height="${hh}" rx="16" fill="${C.white}" stroke="${C.ink}" stroke-width="3"/>`
    + `<path d="M${pad} ${hy + 66} v-50 a16 16 0 0 1 16 -16 h${inner - 32} a16 16 0 0 1 16 16 v50 z" fill="${C.ink}"/>`
    + text(pad + 32, hy + 44, "BIGGEST GAME OF THE WEEK", { size: 28, family: HEAD, weight: 700, fill: C.white })
    + text(W - pad - 32, hy + 43, `${day(top.date)} · ${top.away.code} at ${top.home.code}`, { size: 24, fill: C.white, anchor: "end" });
  [top.away, top.home].forEach((t, j) => {
    const y = hy + 66 + j * 267, x0 = pad + 250, x1 = W - pad - 250, cy = y + 138;
    if (j) s += `<line x1="${pad + 32}" x2="${W - pad - 32}" y1="${y}" y2="${y}" stroke="${C.line}" stroke-width="2"/>`;
    s += coded(pad + 32, y + 64, t.code, { size: 42, home: j === 1 })
      + text(pad + 136, y + 64, name(t.code), { size: 40, family: HEAD, weight: 700, max: 520 })
      + text(W - pad - 32, y + 62, `today ${pct(t.now)}`, { size: 26, fill: C.grey, anchor: "end" })
      + text(pad + 32, y + 158, pct(t.lose), { size: 92, family: HEAD, weight: 600, fill: C.grey, max: 200 })
      + text(pad + 36, y + 188, "if they lose", { size: 21, fill: C.grey })
      + text(W - pad - 32, y + 158, pct(t.win), { size: 92, family: HEAD, weight: 700, anchor: "end", max: 200 })
      + text(W - pad - 36, y + 188, "if they win", { size: 21, weight: 600, anchor: "end" })
      + track(x0, x1, cy, t, 16, 10)
      + scale(x0, x1, cy - 34)
      + text((x0 + x1) / 2, cy + 56, `playoff odds swing: ${swing(t)} point${swing(t) === 1 ? "" : "s"}`, { size: 23, weight: 600, fill: C.text2, anchor: "middle" });
  });

  const sx0 = 360, sx1 = 830;
  if (rest.length) s += text(pad, 886, "ALSO BIG", { size: 20, weight: 700, fill: C.grey })
    + text(pad + 196, 886, "LOSE", { size: 18, weight: 700, fill: C.grey, anchor: "end" })
    + text(W - pad - 24, 886, "WIN", { size: 18, weight: 700, fill: C.ink, anchor: "end" })
    + scale(sx0, sx1, 886);
  rest.slice(0, 2).forEach((g, i) => {
    const y = 902 + i * 172;
    s += `<rect x="${pad}" y="${y}" width="${inner}" height="160" rx="12" fill="${C.white}" stroke="${C.line}"/>`
      + text(pad + 24, y + 34, `${day(g.date)} · ${g.away.code} at ${g.home.code}`, { size: 21, weight: 600, fill: C.grey });
    [g.away, g.home].forEach((t, j) => {
      const cy = y + 76 + j * 54;
      s += coded(pad + 24, cy + 11, t.code, { size: 30, home: j === 1 })
        + text(pad + 196, cy + 12, pct(t.lose), { size: 34, family: HEAD, weight: 600, fill: C.grey, anchor: "end" })
        + track(sx0, sx1, cy, t, 11, 8)
        + text(W - pad - 24, cy + 12, pct(t.win), { size: 36, family: HEAD, weight: 700, anchor: "end" });
    });
  });
  s += footer(W, H, pad, "From simulating the rest of the season. A loss includes overtime losses. Odds change with every game played. Solid chip: home. Not affiliated with the NHL.", true);

  const line = (t: SideOdds) => `${name(t.code)} ${pct(t.lose)} with a loss, ${pct(t.win)} with a win`;
  const lead = swing(top.away) >= swing(top.home) ? top.away : top.home;
  const parts: CaptionParts = {
    must: 2, link: `${SITE}/outlook`, team: lead.code, teams: [lead.code === top.away.code ? top.home.code : top.away.code],
    lines: [
      `Biggest game of the week: ${top.away.code} at ${top.home.code}, ${day(top.date, true)}.`,
      `Playoff odds: ${line(top.away)}; ${line(top.home)}.`,
      rest.length ? `Also big: ${rest.slice(0, 2).map((g) => `${g.away.code} at ${g.home.code} (${day(g.date)})`).join(", ")}.` : "",
    ],
  };
  const alt = `Playoff odds riding on the coming week's biggest games. ${top.away.code} at ${top.home.code}: ${line(top.away)}; ${line(top.home)}.`
    + rest.slice(0, 2).map((g) => ` ${g.away.code} at ${g.home.code}: ${line(g.away)}; ${line(g.home)}.`).join("");
  return { kind: "matter", title: "Games that matter", due: false, why: "Watching: not scheduled", svg: svg(W, H, s), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}
