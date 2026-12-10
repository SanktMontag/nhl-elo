// "Playoff race" video: one division's playoff chances, drawn day by day from opening night, with one team in ink and
// the others grey. Plain TypeScript: frames come out as SVG strings; video.ts turns them into an MP4 in the browser.
// Data: elo_simulation_history.csv (one row per team per day, 10,000 simulations each).

import type { CaptionParts } from "./platforms.ts";
import { C, HEAD, band, chipWidth, coded, day, footer, header, svg, text } from "./svg.ts";

export interface RaceRow { Abbrev: string; Team: string; Division: string; Playoffs: number; Date: string }
export interface Race { code: string; team: string; division: string; dates: string[]; lines: { code: string; v: (number | null)[] }[] }

export const RACE_W = 1080, RACE_H = 1350, RACE_FPS = 24;
const STEPS = 2, HOLD = 2 * RACE_FPS;   // frames per day; frames on the last day (2 s)
const P = 56, L = 130, R = 840, T = 290, B = 1150;   // plot box (room on the right for the labels)

/** One division's lines, or null when the team or its history isn't there. */
export function raceData(history: RaceRow[], code: string): Race | null {
  const me = history.find((r) => r.Abbrev === code);
  if (!me) return null;
  const rows = history.filter((r) => r.Division === me.Division);
  const dates = [...new Set(rows.map((r) => String(r.Date)))].filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)).sort();   // not a "preseason" row
  if (dates.length < 2) return null;
  const at = new Map(rows.map((r) => [`${r.Abbrev}|${r.Date}`, r.Playoffs]));
  const codes = [...new Set(rows.map((r) => r.Abbrev))];
  return { code, team: me.Team, division: me.Division, dates, lines: codes.map((c) => ({ code: c, v: dates.map((d) => at.get(`${c}|${d}`) ?? null) })) };
}

/** Playoff chance in words the site uses: never 0% or 100% from a simulation. */
export const chance = (p: number) => (p >= 0.995 ? "over 99%" : p < 0.005 ? "under 1%" : `${Math.round(p * 100)}%`);

/** The frame positions (in days, fractional while a line is moving), first to last. */
export function raceFrames(d: Race): number[] {
  const f: number[] = [];
  for (let i = 0; i < d.dates.length - 1; i++) for (let k = 0; k < STEPS; k++) f.push(i + k / STEPS);
  for (let k = 0; k < HOLD; k++) f.push(d.dates.length - 1);
  return f;
}

export function raceFrame(d: Race, upto: number): string {
  const n = d.dates.length - 1, x = (i: number) => L + (i / n) * (R - L), y = (p: number) => B - p * (B - T);
  let body = header(RACE_W, P, `${d.division} Division · playoff chances`) + band(P, P + 40, RACE_W - 2 * P, d.code)
    + coded(P, 160, d.code, { size: 46, home: true })
    + text(P + chipWidth(46) + 20, 159, `The ${d.division} playoff race`, { size: 44, family: HEAD, weight: 700, max: RACE_W - 2 * P - chipWidth(46) - 20 })
    + text(P, 210, "Chance to make the playoffs, from 10,000 simulations of the season each day", { size: 24, fill: C.text2, max: RACE_W - 2 * P })
    + text(R, 262, day(d.dates[Math.floor(upto)]), { size: 40, family: HEAD, weight: 700, anchor: "end" });
  for (const p of [0, 0.25, 0.5, 0.75, 1]) {
    body += `<line x1="${L}" x2="${R}" y1="${y(p)}" y2="${y(p)}" stroke="${C.line}" stroke-width="2"/>`
      + text(L - 14, y(p) + 9, `${p * 100}%`, { size: 26, fill: C.grey, anchor: "end" });
  }
  const i0 = Math.floor(upto), f = upto - i0;
  const labels: { s: string; y: number; me: boolean }[] = [];
  for (const line of [...d.lines.filter((l) => l.code !== d.code), ...d.lines.filter((l) => l.code === d.code)]) {
    const pts: string[] = [];
    for (let i = 0; i <= i0; i++) if (line.v[i] != null) pts.push(`${x(i).toFixed(1)},${y(line.v[i]!).toFixed(1)}`);
    let lx = x(i0), lv = line.v[i0];
    if (lv == null) continue;
    const next = line.v[i0 + 1];
    if (f > 0 && next != null) { lv += f * (next - lv); lx = x(i0 + f); pts.push(`${lx.toFixed(1)},${y(lv).toFixed(1)}`); }
    const me = line.code === d.code;
    body += `<polyline points="${pts.join(" ")}" fill="none" stroke="${me ? C.ink : C.zone}" stroke-width="${me ? 7 : 4}" stroke-linejoin="round" stroke-linecap="round"/>`
      + `<circle cx="${lx.toFixed(1)}" cy="${y(lv).toFixed(1)}" r="${me ? 9 : 6}" fill="${me ? C.ink : C.mid}"/>`;
    labels.push({ s: `${line.code} ${chance(lv)}`, y: y(lv), me });
  }
  // stack labels top to bottom so none overlap, then pull the stack back up if it ran off the plot
  labels.sort((a, b) => a.y - b.y);
  for (let i = 1; i < labels.length; i++) labels[i].y = Math.max(labels[i].y, labels[i - 1].y + 32);
  const over = labels.length ? labels[labels.length - 1].y - (B + 10) : 0;
  if (over > 0) for (const l of labels) l.y -= over;
  const lx = x(upto) + 18;
  for (const l of labels) body += text(lx, l.y + 9, l.s, { size: l.me ? 30 : 26, family: HEAD, weight: l.me ? 700 : 600, fill: l.me ? C.ink : C.grey });
  body += footer(RACE_W, RACE_H, P, "Playoff chance: share of 10,000 simulated seasons in which the team makes the playoffs. Not affiliated with the NHL.");
  return svg(RACE_W, RACE_H, body);
}

const md = (iso: string) => day(iso).replace(/^\w+, /, "");   // "Dec 9"

export function raceCaption(d: Race): { parts: CaptionParts; alt: string } {
  const last = d.dates.length - 1, v = d.lines.find((l) => l.code === d.code)!.v;
  const first = v.find((x) => x != null) ?? 0, now = v[last] ?? 0;
  const lines = [`The ${d.division} playoff race since opening night.`,
    `${d.team}: ${chance(first)} on ${md(d.dates[0])}, ${chance(now)} on ${md(d.dates[last])}.`];
  const order = [...d.lines].filter((l) => l.v[last] != null).sort((a, b) => b.v[last]! - a.v[last]!);
  const alt = `Animated line chart of each ${d.division} Division team's chance to make the playoffs, day by day from ${md(d.dates[0])} to ${md(d.dates[last])}, `
    + `with the ${d.team} highlighted. As of ${md(d.dates[last])}: ${order.map((l) => `${l.code} ${chance(l.v[last]!)}`).join(", ")}.`;
  return { parts: { lines, must: 2, link: `greyareahockey.com/teams/${d.code}`, team: d.code }, alt };
}
