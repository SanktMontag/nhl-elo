// The weekly playoff movers as a full-screen video: ten teams start on last week's playoff chance, the week plays day by
// day, the moves that beat the simulations' own noise take their colour, and the teams sort into up and down.
// Same teams, numbers and colour rule as the card (cards.ts, movers).

import type { Mover, SimSnapshot } from "../overview.ts";
import { clearMove as clears, MOVER_TRACK } from "./cards.ts";
import { chance } from "./race.ts";
import { callIt } from "./reel.ts";
import { L, R, SAFE, during, ease, group, headline, mix, rect, shell, type Reel } from "./reelKit.ts";
import { C, HEAD, chipWidth, coded, day, text } from "./svg.ts";

const COVER = 2.2, RUN = 5, TOP = 620, BOTTOM = 1500, HEADS = 56;

export function moversReel(history: SimSnapshot[], mv: { since: string | null; asOf: string | null; up: Mover[]; down: Mover[] }, sims = 10_000): Reel | null {
  const clearMove = (m: Mover) => clears(m, sims), runs = `From ${sims.toLocaleString("en-US")} simulated seasons each day.`;
  const { since, asOf, up, down } = mv, all = [...up, ...down];
  if (!since || !asOf || !all.length) return null;
  const dates = [...new Set(history.map((h) => String(h.Date)))].filter((d) => d >= since && d <= asOf).sort(), n = dates.length - 1;
  const at = new Map(history.map((h) => [`${h.Abbrev}|${h.Date}`, h.Playoffs]));
  const path = new Map(all.map((m) => { let last = m.before; return [m.code, dates.map((d) => (last = at.get(`${m.code}|${d}`) ?? last))]; }));
  const start = COVER + 1.3, stop = start + RUN, colour = stop + 0.2, sort = colour + 1.7, end = sort + 5.4;

  // first in order of last week's chance, then in two groups by size of move
  const opening = [...all].sort((a, b) => b.before - a.before), small = (BOTTOM - TOP) / all.length;
  const groups = [{ label: "UP", rows: up, col: C.blue }, { label: "DOWN", rows: down, col: C.red }].filter((g) => g.rows.length);
  const big = Math.min(100, (BOTTOM - TOP - HEADS * groups.length) / all.length), place = new Map<string, number>(), heads: { label: string; y: number; col: string }[] = [];
  let y = TOP;
  for (const g of groups) {
    heads.push({ label: g.label, y: y + 34, col: g.rows.every(clearMove) ? g.col : C.grey }); y += HEADS;
    for (const m of g.rows) { place.set(m.code, y + big / 2); y += big; }
  }
  const z = Math.min(46, big * 0.6), tx = L + chipWidth(z) + 26, tw = SAFE - 250 - tx, X = (v: number) => tx + v * tw;
  const pts = (m: Mover) => `${m.change > 0 ? "+" : "−"}${Math.abs(Math.round(m.change * 100))}`;
  const lead = [...all].sort((a, b) => Math.abs(b.change) - Math.abs(a.change))[0], who = callIt(lead.name).start;

  const rows = (t: number) => {
    const u = Math.max(0, Math.min(1, (t - start) / RUN)) * n, i = Math.min(n, Math.floor(u)), f = u - i, s = ease(t, sort, 0.9);
    return opening.map((m, k) => {
      const v = path.get(m.code)!, now = u >= n ? m.after : mix(v[i], v[Math.min(n, i + 1)], f), cy = mix(TOP + (k + 0.5) * small, place.get(m.code)!, s);
      const clear = clearMove(m), tone = clear ? (m.change > 0 ? C.blue : C.red) : C.greyMark, on = ease(t, colour + k * 0.05, 0.35), h = 30;
      const lo = Math.min(m.before, now), hi = Math.max(m.before, now), moved = (fill: string) => rect(X(lo), cy - h / 2, X(hi) - X(lo), h, fill, 3);
      return group(ease(t, COVER + 0.3 + k * 0.05, 0.3), coded(L, cy + z * 0.34, m.code, { size: z })
        + rect(tx, cy - h / 2, tw, h, MOVER_TRACK, 5) + rect(tx, cy - h / 2, Math.max(2, X(lo) - tx), h, C.mid, 5, 'opacity="0.55"') + moved(C.greyMark) + group(on, moved(tone))
        + rect(X(m.before) - 2.5, cy - h / 2 - 8, 5, h + 16, C.ink)
        + text(SAFE, cy + 16, chance(now).replace("over ", ">").replace("under ", "<"), { size: 44, family: HEAD, weight: 700, anchor: "end" })
        + group(on, text(SAFE - 130, cy + 15, pts(m), { size: 40, family: HEAD, weight: 700, fill: clear ? tone : C.grey, anchor: "end" })));
    }).join("") + group(ease(t, sort + 0.5, 0.4), heads.map((g) => text(L, g.y, g.label, { size: 32, weight: 700, fill: g.col })).join(""));
  };
  const today = (t: number) => dates[Math.min(n, Math.floor(Math.max(0, Math.min(1, (t - start) / RUN)) * n + 1e-6))];
  const short = (d: string) => day(d).replace(/^\w+, /, "");
  const col = 4, cz = 74, gap = (R - L - col * chipWidth(cz)) / (col - 1);
  const frame = (t: number) => shell(`Weekly · ${short(since)} to ${short(asOf)}`,
    group(1 - ease(t, COVER, 0.3), text(L, 520, "This week in", { size: 120, family: HEAD, weight: 700, max: R - L }) + text(L, 650, "the playoff race", { size: 120, family: HEAD, weight: 700, max: R - L })
      + text(L, 780, "Whose odds moved most?", { size: 76, family: HEAD, weight: 700, fill: C.grey, max: R - L })
      + opening.map((m, k) => coded(L + (k % col) * (chipWidth(cz) + gap), 960 + Math.floor(k / col) * 130, m.code, { size: cz })).join(""))
    + group(during(t, COVER + 0.2, stop + 0.1), headline("Chance to make the playoffs.", "The black line is where each team was a week ago."))
    + group(ease(t, COVER + 0.3, 0.3) * (1 - ease(t, sort, 0.3)), text(SAFE, 582, day(today(t)), { size: 56, family: HEAD, weight: 700, anchor: "end" }))
    + group(during(t, stop + 0.1, sort + 0.2), headline(all.some(clearMove) ? "Blue and red are real moves." : "All small enough to be chance.", all.some(clearMove) ? "Bigger than re-running the simulations could give." : "No bigger than re-running the simulations could give."))
    + group(during(t, sort + 0.2), headline(`${who} went from\n${chance(lead.before)} to ${chance(lead.after)}.`, "The biggest move of the week."))
    + (t > COVER ? rows(t) : "")
    + group(ease(t, sort + 0.8, 0.4), text(L, 1544, runs, { size: 28, fill: C.text2 })));
  const list = (x: Mover[]) => x.map((m) => `${m.code} ${chance(m.before)} to ${chance(m.after)}`).join(", ");
  const alt = `Video, no sound: playoff chances moving day by day from ${short(since)} to ${short(asOf)}.${up.length ? ` Up: ${list(up)}.` : ""}${down.length ? ` Down: ${list(down)}.` : ""} ${runs}`;
  return { seconds: end, frame, alt };
}
