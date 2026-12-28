// The playoff race as a full-screen video: every team's chance on opening night, the season day by day, then how far the
// picked team has moved. Same data as race.ts (the 4:5 version).

import { chance, raceCaption, type Race } from "./race.ts";
import { callIt } from "./reel.ts";
import { L, SAFE, during, ease, group, headline, line, shell, type Reel } from "./reelKit.ts";
import { C, HEAD, chipWidth, coded, day, text } from "./svg.ts";

const COVER = 2.2, RUN = 8, HOLD = 3.4;
const X0 = 150, X1 = 690, T = 640, B = 1460;

export function raceReel(d: Race): Reel {
  const n = d.dates.length - 1, start = COVER + 0.3, stop = start + RUN;
  const x = (i: number) => X0 + (i / n) * (X1 - X0), y = (p: number) => B - p * (B - T);
  const at = (v: (number | null)[], u: number) => {
    const i = Math.floor(u), a = v[i], b = v[i + 1];
    return a == null ? null : b == null || u === i ? a : a + (u - i) * (b - a);
  };
  const v = d.lines.find((l) => l.code === d.code)!.v, first = v.findIndex((p) => p != null), was = v[first] ?? 0, now = v[n] ?? 0;
  const who = callIt(d.team).start, md = (iso: string) => day(iso).replace(/^\w+, /, "");
  const opening = d.lines.map((l) => ({ code: l.code, p: l.v[0] })).filter((l): l is { code: string; p: number } => l.p != null).sort((a, b) => b.p - a.p);

  // the title: opening night's chances, highest first
  const list = opening.map((l, i) => {
    const cy = 700 + i * 92, me = l.code === d.code, bx = L + chipWidth(50) + 36, w = SAFE - bx - 190;
    return coded(L, cy + 18, l.code, { size: 50, home: true })
      + `<rect x="${bx}" y="${cy - 14}" width="${w}" height="28" rx="6" fill="${C.line}"/><rect x="${bx}" y="${cy - 14}" width="${Math.max(6, w * l.p)}" height="28" rx="6" fill="${me ? C.ink : C.mid}"/>`
      + text(SAFE, cy + 16, chance(l.p), { size: 44, family: HEAD, weight: 700, fill: me ? C.ink : C.grey, anchor: "end" });
  }).join("");

  const grid = [0, 0.25, 0.5, 0.75, 1].map((p) => line(X0, y(p), X1, y(p), C.line) + text(X0 - 14, y(p) + 10, `${p * 100}%`, { size: 28, fill: C.grey, anchor: "end" })).join("")
    + text(X0, B + 44, md(d.dates[0]), { size: 28, fill: C.grey }) + text(X1, B + 44, md(d.dates[n]), { size: 28, fill: C.grey, anchor: "end" });
  const chart = (u: number) => {
    let out = grid;
    const labels: { s: string; y: number; me: boolean }[] = [];
    for (const l of [...d.lines.filter((q) => q.code !== d.code), ...d.lines.filter((q) => q.code === d.code)]) {
      const me = l.code === d.code, p = at(l.v, u);
      if (p == null) continue;
      const pts: string[] = [];
      for (let i = 0; i <= Math.floor(u); i++) if (l.v[i] != null) pts.push(`${x(i).toFixed(1)},${y(l.v[i]!).toFixed(1)}`);
      pts.push(`${x(u).toFixed(1)},${y(p).toFixed(1)}`);
      out += `<polyline points="${pts.join(" ")}" fill="none" stroke="${me ? C.ink : C.zone}" stroke-width="${me ? 9 : 5}" stroke-linejoin="round" stroke-linecap="round"/>`
        + `<circle cx="${x(u).toFixed(1)}" cy="${y(p).toFixed(1)}" r="${me ? 12 : 7}" fill="${me ? C.ink : C.mid}"/>`;
      labels.push({ s: `${l.code} ${chance(p)}`, y: y(p), me });
    }
    labels.sort((a, b) => a.y - b.y);
    for (let i = 1; i < labels.length; i++) labels[i].y = Math.max(labels[i].y, labels[i - 1].y + 44);
    // pull a stack that ran off the bottom back up, without pushing the ones above it
    let floor = B + 12;
    for (let i = labels.length - 1; i >= 0 && labels[i].y > floor; i--) { labels[i].y = floor; floor -= 44; }
    return out + labels.map((l) => text(x(u) + 24, l.y + 12, l.s, { size: l.me ? 40 : 34, family: HEAD, weight: l.me ? 700 : 600, fill: l.me ? C.ink : C.grey, max: 230 })).join("");
  };
  const diff = Math.round((now - was) * 100);
  const last = Math.abs(diff) < 1 ? `${who} started at ${chance(was)},\nand that's where they are.` : `${who} started at ${chance(was)}.\nNow it's ${chance(now)}.`;

  const frame = (t: number) => {
    const u = Math.max(0, Math.min(1, (t - start) / RUN)) * n;
    return shell(`${d.division} Division · through ${md(d.dates[n])}`,
      group(1 - ease(t, COVER, 0.3), text(L, 420, `The ${d.division} playoff race`, { size: 92, family: HEAD, weight: 700, max: 952 })
        + text(L, 500, "Who makes it?", { size: 68, family: HEAD, weight: 700, fill: C.grey })
        + text(L, 610, `Chance to make the playoffs on ${md(d.dates[0])}`, { size: 34, fill: C.text2 }) + list)
      + group(during(t, COVER + 0.2, stop + 0.2), headline("Chance to make the playoffs, day by day.")
        + text(SAFE, 600, day(d.dates[Math.floor(u)]), { size: 60, family: HEAD, weight: 700, anchor: "end" }))
      + group(during(t, stop + 0.2), headline(last) + text(L, 590, "From 10,000 simulations of the season each day.", { size: 30, fill: C.text2 }))
      + group(ease(t, COVER + 0.2, 0.3), chart(u)));
  };
  return { seconds: stop + HOLD, frame, alt: raceCaption(d).alt.replace("Animated line chart of", "Video, no sound: a line chart of") };
}
