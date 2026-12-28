// "Players like him" as a full-screen video: the players most like one skater at his age, a dot each, moving from where
// they were then to where they were two to five years later; offence first, then defence. Same matches, calls, colours and
// words as the card (outlookCard.ts) and the Player page (lib/outlook.ts).

import { DEFENCEMEN, FORWARDS } from "../career.ts";
import { z } from "../confidence.ts";
import { dotRow, middle, SPAN, standouts, trend, type End } from "../outlook.ts";
import { posLabel } from "../position.ts";
import { posGroup } from "../skaters.ts";
import { LEAN, colour, surname, type OutlookCardData } from "./outlookCard.ts";
import { L, SAFE, during, ease, group, headline, line, mix, rect, shell, type Reel } from "./reelKit.ts";
import { BODY, C, HEAD, chipWidth, coded, esc, para, signed, text, width } from "./svg.ts";

const COVER = 2.4, ACT = 6.6, END = 4.4;
const STEP = 27;
const X = (v: number) => L + ((Math.min(SPAN, Math.max(-SPAN, v)) + SPAN) / (2 * SPAN)) * (SAFE - L);

export function outlookReel(d: OutlookCardData): Reel {
  const { o, names } = d, last = surname(d.name), first = d.name === last ? "" : d.name.slice(0, d.name.length - last.length).trim();
  const many = (posGroup(d.pos) === "D" ? DEFENCEMEN : FORWARDS).many, total = o.shown.length + o.gone.length, code = d.team.split("/").pop() ?? d.team;
  const later = `${o.from} to ${o.to}`;
  const acts = ([["off", "Offence"], ["def", "Defence"]] as [End, string][]).map(([end, title], i) => {
    const s = standouts(o, end), tagged = new Map([...s.best, ...s.worst].map((m) => [m.id, surname(names.get(m.id) ?? "")]));
    const size = { x: X, r: STEP * 0.46, step: STEP, char: 14.5, line: 32, left: L, right: SAFE };
    const then = dotRow(o.shown.map((m) => ({ id: m.id, est: m.then[end] })), tagged, size, false), after = dotRow(o.shown.map((m) => ({ id: m.id, est: m.later![end] })), tagged, size, true);
    return { end, title, a: COVER + i * ACT, then: new Map(then.dots.map((p) => [p.id, p])), after, own: o.me[end], half: z() * o.me[end].se, mid: middle(o, end), way: trend(o, end) };
  });

  // his bar, the dots and their words sit together in the middle of the screen, however tall the tallest column is
  const tall = Math.max(...acts.flatMap((q) => [q.after.height, ...[...q.then.values()].map((p) => -p.y + STEP)]));
  const BAR = Math.max(620, 590 + (1500 - 590 - (tall + 360)) / 2), FLOOR = BAR + 90 + tall;

  const act = (t: number, q: (typeof acts)[number]) => {
    const move = q.a + 2.9, k = (i: number) => ease(t, move + (i % 10) * 0.05, 1.1), told = move + 1.7, clear = Math.abs(q.own.v) > q.half, tone = clear ? (q.own.v > 0 ? C.blue : C.red) : C.greyMark;
    const own = ease(t, q.a + 0.4, 0.6), end = X(0) + (X(q.own.v) - X(0)) * own;
    let out = text(L, BAR - 42, `${last} now`, { size: 42, family: HEAD, weight: 700 }) + text(SAFE, BAR - 42, signed(q.own.v, 2), { size: 46, family: HEAD, weight: 700, fill: clear ? tone : C.ink, anchor: "end" })
      + rect(X(-q.half), BAR - 22, X(q.half) - X(-q.half), 44, C.zone, 5, 'opacity="0.55"') + rect(Math.min(X(0), end), BAR - 10, Math.max(3, Math.abs(end - X(0))), 20, tone, 4) + line(X(0), BAR - 30, X(0), BAR + 30, C.mid, 3)
      + line(X(0), BAR + 40, X(0), FLOOR, C.zone, 3, 'stroke-dasharray="4 8"') + line(L, FLOOR, SAFE, FLOOR, C.mid, 3)
      + text(L, FLOOR + 40, "worse", { size: 28, fill: C.grey }) + text(X(0), FLOOR + 40, "average skater", { size: 28, fill: C.grey, anchor: "middle" }) + text(SAFE, FLOOR + 40, "better", { size: 28, fill: C.grey, anchor: "end" });
    q.after.dots.forEach((p, i) => {
      const from = q.then.get(p.id)!, m = k(i), drop = ease(t, q.a + 1 + i * 0.03, 0.35), x = mix(from.x, p.x, m), y = FLOOR + mix(from.y, p.y, m) - (1 - drop) * 60;
      const dot = (fill: string) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(STEP * 0.46).toFixed(1)}" fill="${fill}"${p.named && m >= 1 ? ` stroke="${C.ink}" stroke-width="3.5"` : ""}/>`;
      out += group(drop, dot(colour(from.est)) + group(m, dot(colour(p.est))));
    });
    out += group(ease(t, told - 0.3, 0.4), q.after.labels.map((l) => (l.dotTop - l.y > 18 ? line(l.dotX, FLOOR + l.y + 7, l.dotX, FLOOR + l.dotTop - 3, C.mid) : "")
      + `<text x="${l.cx.toFixed(1)}" y="${(FLOOR + l.y).toFixed(1)}" font-family="${BODY}" font-weight="600" font-size="27" text-anchor="middle" fill="${C.ink}" stroke="${C.ice}" stroke-width="7" paint-order="stroke">${esc(l.text)}</text>`).join(""));
    // when: his age then, and the years after
    out += group(during(t, q.a + 0.9, move + 0.5), text(L, FLOOR + 116, `At ${o.age}`, { size: 60, family: HEAD, weight: 700 }) + text(SAFE, FLOOR + 114, `middle player ${signed(q.mid.then, 2)}`, { size: 34, fill: C.text2, anchor: "end" }))
      + group(during(t, move + 0.5), text(L, FLOOR + 116, `At ${later}`, { size: 60, family: HEAD, weight: 700 }) + text(SAFE, FLOOR + 114, `middle player ${signed(q.mid.later, 2)}`, { size: 34, fill: C.text2, anchor: "end" }));
    return group(during(t, q.a + 0.2, told - 0.4), headline(`${q.title}: the ${o.shown.length} most like him.`, `Each dot is one player, at ${last}'s age and then later.`))
      + group(during(t, told - 0.4), headline(`${q.title} ${q.way}.`, "Named: the two best and two lowest later on.")) + out;
  };
  // colour key, on two rows
  const key = (y: number) => {
    let x = L;
    return ([[C.red, "clearly worse"], [LEAN.bad, "leans"], [C.greyMark, "can't tell"], [LEAN.good, "leans"], [C.blue, "clearly better"]] as const).map(([fill, word]) => {
      const s = `<circle cx="${x + 11}" cy="${y - 9}" r="11" fill="${fill}"/>` + text(x + 30, y, word, { size: 26, fill: C.text2 });
      x += 30 + width(word, 26) + 22;
      return s;
    }).join("");
  };
  const finish = COVER + 2 * ACT, seconds = finish + END;
  const ask = `What became of the ${total} ${many} most like him at ${o.age}?`;
  const frame = (t: number) => shell(`${d.season} through ${d.through}`,
    group(1 - ease(t, COVER, 0.3), (first ? text(L, 560, first, { size: 76, family: HEAD, weight: 600, fill: C.grey }) : "")
      + text(L, 720, last, { size: Math.min(170, 170 * 952 / Math.max(952, width(last, 170, HEAD, 700))), family: HEAD, weight: 700 })
      + coded(L, 812, code, { size: 56, home: true }) + text(L + chipWidth(56) + 24, 808, `${posLabel(d.pos)}${d.age != null ? ` · ${d.age}` : ""} · ${d.gp} GP`, { size: 40, fill: C.text2 })
      + para(L, 980, ask, { size: 64, lh: 74, family: HEAD, weight: 700, max: SAFE - L, lines: 3 }).svg)
    + acts.map((q) => (t > q.a && t < q.a + ACT + 0.1 ? group(during(t, q.a + 0.2, q.a + ACT), act(t, q) + key(FLOOR + 190)) : "")).join("")
    + (t > finish ? group(during(t, finish), headline("A guide, not a forecast.", `The middle player of the ${o.shown.length}, at ${o.age} and at ${later}.`)
      + acts.map((q, i) => {
        const y = 700 + i * 330;
        return group(ease(t, finish + 0.3 + i * 0.5, 0.4), text(L, y, q.title, { size: 56, family: HEAD, weight: 700 }) + text(L, y + 50, q.way, { size: 38, fill: C.text2 })
          + text(L, y + 170, signed(q.mid.then, 2), { size: 110, family: HEAD, weight: 700, fill: C.grey }) + text(L + 330, y + 158, "to", { size: 54, family: HEAD, weight: 600, fill: C.grey })
          + text(L + 430, y + 170, signed(q.mid.later, 2), { size: 110, family: HEAD, weight: 700 }));
      }).join("")
      + group(ease(t, finish + 1.4, 0.4), text(L, 1370, "5v5 Impact: expected goals per 60 against an average skater.", { size: 32, fill: C.text2, max: SAFE - L })
        + (o.gone.length ? text(L, 1416, `${o.gone.length} of the ${total} played too little later to show.`, { size: 32, fill: C.text2 }) : ""))) : ""));
  const alt = `Video, no sound: the ${total} ${many} most like ${d.name} at ${o.age}, one dot each, moving from their rating at that age to their rating at ${later}. `
    + acts.map((q) => { const s = standouts(o, q.end), who = (m: { id: number }[]) => m.map((x) => names.get(x.id)).join(" and ");
      return `${q.title} ${q.way}: the middle player went from ${signed(q.mid.then, 2)} to ${signed(q.mid.later, 2)}. Best later: ${who(s.best)}. Lowest: ${who(s.worst)}.`; }).join(" ") + " A guide, not a forecast.";
  return { seconds, frame, alt };
}
