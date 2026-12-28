// "Team shape by role" post: both expected lineups for one game, role by role, against an average NHL team. The away team is
// above the line and the home team below, as on the game page (components/MatchupShape.tsx); both draw from lib/roleShape.ts.
//
// Colour is the site's rule at the cards' 90% level: solid blue or red when a player's range clears an average skater, faded
// when it only leans. The role average is a tick, never a verdict. A post can't be tapped, so only players who are coloured
// or out are named. Describes the lineups, not the game. Plain TypeScript: data in, SVG out.

import { POST_LEVEL, zFor } from "../confidence.ts";
import { density, place, versusAverage, XS, type League, type Lineup, type RolePlayer, type RoleTemplate } from "../roleShape.ts";
import { fullCaption, type Post } from "./cards.ts";
import { nickname } from "./matter.ts";
import type { CaptionParts } from "./platforms.ts";
import { C, HEAD, chipWidth, coded, footer, header, signed, svg, text } from "./svg.ts";

const SITE = "greyareahockey.com";
const W = 1080, H = 1350, PAD = 56, X0 = 330, X1 = W - PAD, MOST = 18;
const Z = zFor(POST_LEVEL);
const X = (v: number) => X0 + (place(v) / 100) * (X1 - X0);
const lastName = (n: string) => n.trim().split(/\s+/).slice(1).join(" ") || n;
const n1 = (v: number) => v.toFixed(1);
const line = (x1: number, y1: number, x2: number, y2: number, stroke: string, w: number, dash = "") =>
  `<line x1="${n1(x1)}" y1="${n1(y1)}" x2="${n1(x2)}" y2="${n1(y2)}" stroke="${stroke}" stroke-width="${w}"${dash && ` stroke-dasharray="${dash}"`}/>`;
const circle = (x: number, y: number, r: number, fill: string, o: { opacity?: number; stroke?: string; sw?: number; dash?: string } = {}) =>
  `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}" fill="${fill}" fill-opacity="${o.opacity ?? 1}" stroke="${o.stroke ?? C.ice}" stroke-width="${o.sw ?? 2}"${o.dash ? ` stroke-dasharray="${o.dash}"` : ""}/>`;

function colour(p: RolePlayer) {
  const s = p.v / p.se;
  return Math.abs(s) > 1 ? { fill: s > 0 ? C.blue : C.red, opacity: Math.abs(s) > Z ? 1 : 0.5, named: true } : { fill: C.greyMark, opacity: 0.8, named: false };
}

/** Lineup spots: filled, extra (+) or fewer (dashed) than the average team's. */
function spots(x: number, y: number, n: number, typical: number, r = 5.5, step = 14.5) {
  return Array.from({ length: Math.max(n, typical) }, (_, i) => {
    const cx = x + r + i * step;
    if (i >= n) return circle(cx, y, r, C.white, { stroke: C.mid, sw: 1.5, dash: "3 2.5" });
    return circle(cx, y, r, C.ink, { stroke: C.ink, sw: 1 }) + (i >= typical ? line(cx - 3, y, cx + 3, y, C.white, 1.8) + line(cx, y - 3, cx, y + 3, C.white, 1.8) : "");
  }).join("");
}

/** Centres for names of the given half-widths as close to their dots as possible without overlapping or leaving the plot. */
export function spread(items: { x: number; half: number }[], lo: number, hi: number, gap = 8): number[] {
  const order = items.map((_, i) => i).sort((a, b) => items[a].x - items[b].x);
  let groups = order.map((i) => ({ ids: [i], w: items[i].half * 2, c: items[i].x }));
  const fix = (g: { w: number; c: number }) => { g.c = Math.min(hi - g.w / 2, Math.max(lo + g.w / 2, g.c)); };
  groups.forEach(fix);
  for (let k = 1; k < groups.length;) {
    const a = groups[k - 1], b = groups[k];
    if (a.c + a.w / 2 + gap <= b.c - b.w / 2) { k++; continue; }
    const ids = [...a.ids, ...b.ids], g = { ids, w: a.w + b.w + gap, c: ids.reduce((s, i) => s + items[i].x, 0) / ids.length };
    fix(g);
    groups = [...groups.slice(0, k - 1), g, ...groups.slice(k + 1)];
    k = Math.max(1, k - 1);
  }
  const out = new Array<number>(items.length);
  for (const g of groups) { let x = g.c - g.w / 2; for (const i of g.ids) { out[i] = x + items[i].half; x += items[i].half * 2 + gap; } }
  return out;
}

function side(l: Lineup, t: RoleTemplate, y: number, up: boolean) {
  const cy = y + (up ? -9.5 : 9.5), names: { x: number; half: number; s: string; out: boolean }[] = [];
  let b = "";
  const add = (p: RolePlayer, out: boolean) => { const s = lastName(p.name); names.push({ x: X(p.v), half: s.length * 3.9, s, out }); };
  for (const [ps, out] of [[l.out, true], [l.players, false]] as const) for (const p of ps.filter((q) => q.role === t.role)) {
    const r = 4.5 + 5.5 * Math.sqrt(Math.min(p.w, MOST) / MOST), c = colour(p);
    b += out ? circle(X(p.v), cy, r - 1, C.white, { stroke: C.greyMark, sw: 2.5 }) : circle(X(p.v), cy, r, C.ice, { sw: 0 }) + circle(X(p.v), cy, r, c.fill, { opacity: c.opacity });
    if (out || c.named) add(p, out);
  }
  const at = spread(names, X0 - 20, X1);
  // a halo in the card's colour keeps a name readable over the role's shape
  const label = names.map((n, i) => {
    const o = { size: 15, weight: n.out ? 400 : 600, fill: n.out ? C.grey : C.ink, anchor: "middle" as const }, ty = y + (up ? -22 : 31);
    const t1 = text(Math.round(at[i]), ty, n.s, o);
    return t1.replace("<text ", `<text stroke="${C.ice}" stroke-width="3" stroke-linejoin="round" `) + t1;
  });
  return b + label.join("");
}

export interface MatchupShapeInput { away: Lineup; home: Lineup; league: League; /** "Tue Dec 22" */ when: string }

export function matchupShapeCard(o: MatchupShapeInput): Post | null {
  const { away, home, league } = o, a = versusAverage(away.players, league), h = versusAverage(home.players, league);
  if (!a || !h) return null;
  const an = nickname(away.name), hn = nickname(home.name);
  let b = header(W, PAD, "Team shape by role");
  b += coded(PAD, 166, away.code, { size: 52 }) + coded(W - PAD - chipWidth(52), 166, home.code, { size: 52, home: true });
  b += text(W / 2, 162, `${an} at ${hn}`, { family: HEAD, weight: 700, size: 46, anchor: "middle", max: 640 });
  b += text(W / 2, 196, `${o.when} · expected lineups`, { size: 22, fill: C.grey, anchor: "middle" });
  b += text(W / 2, 240, "5v5 xG per game vs an average team", { size: 22, weight: 500, fill: C.text2, anchor: "middle" });
  for (const [t, x, anchor] of [[a, PAD, "start"], [h, W - PAD, "end"]] as const) {
    const m = Z * t.se;
    b += text(x, 244, signed(t.v, 2), { family: HEAD, weight: 700, size: 62, anchor, fill: Math.abs(t.v) > m ? (t.v > 0 ? C.blue : C.red) : C.ink });
    b += text(x, 272, `${signed(t.v - m, 2)} to ${signed(t.v + m, 2)}`, { size: 19, fill: C.grey, anchor });
  }

  // both shapes on one axis over the average team's
  const cy = 364, half = (k: number[], s: number) => `M${X0} ${cy}L${XS.map((x, i) => `${n1(X(x))} ${n1(cy + s * k[i] * 16.5)}`).join("L")}L${X1} ${cy}`;
  for (const [l, s] of [[away, -1], [home, 1]] as const) b += `<path d="${half(density(l.players), s)}Z" fill="${C.ink}" fill-opacity="0.16" stroke="${C.ink}" stroke-width="2.5" stroke-linejoin="round"/>`;
  for (const s of [-1, 1]) b += `<path d="${half(league.shape, s)}" fill="none" stroke="${C.greyMark}" stroke-width="2.5" stroke-dasharray="7 5"/>`;
  b += text(PAD, cy - 18, an, { family: HEAD, weight: 700, size: 26, max: 250 }) + text(PAD, cy + 36, hn, { family: HEAD, weight: 700, size: 26, max: 250 });
  b += line(PAD, cy + 1, PAD + 26, cy + 1, C.greyMark, 2.5, "7 5") + text(PAD + 34, cy + 7, "average team", { size: 18, fill: C.text2 });
  b += `<path d="M${X0 + 12} 433v14l-12 -7z M${X1 - 12} 433v14l12 -7z" fill="${C.grey}"/>`   // the card font has no arrow glyphs
    + text(X0 + 18, 446, "worse", { size: 18, fill: C.grey }) + text(X1 - 18, 446, "better", { size: 18, fill: C.grey, anchor: "end" });

  let y = 430;
  league.roles.forEach((t, i) => {
    const first = i === 0 || league.roles[i - 1].group !== t.group;
    y += first && i > 0 ? 78 : 67;
    if (first) b += line(PAD, y - 38, W - PAD, y - 38, C.line, 1.5);
    b += text(PAD, y - 10, t.role, { family: HEAD, weight: 600, size: 23, max: 255 });
    [away, home].forEach((l, k) => { const sy = y + 6 + k * 17; b += text(PAD, sy + 5, l.code, { size: 14, weight: 600, fill: C.grey }) + spots(PAD + 34, sy, l.players.filter((p) => p.role === t.role).length, t.seats); });
    const top = Math.max(...t.ridge, 1e-9), edge = (s: number) => XS.map((x, j) => `${n1(X(x))} ${n1(y + s * (t.ridge[j] / top) * 20)}`);
    b += `<path d="M${[...edge(-1), ...edge(1).reverse()].join("L")}Z" fill="${C.zone}" fill-opacity="0.5"/>` + line(X0, y, X1, y, C.zone, 1.5)
      + line(X(0), y - 23, X(0), y + 23, C.greyMark, 1.5, "3 4") + line(X(t.avg), y - 23, X(t.avg), y + 23, C.ink, 3);
    b += side(away, t, y, true) + side(home, t, y, false);
  });

  // picture key
  const ky = 1244;
  let x = PAD;
  const key = (w: number, pic: (x: number) => string, label: string) => { b += pic(x) + text(x + w + 6, ky, label, { size: 17, fill: C.text2 }); x += w + 6 + label.length * 7.9 + 12; };
  const dot = (fill: string, opacity = 1) => (q: number) => circle(q + 8, ky - 6, 8, fill, { opacity });
  key(26, (q) => `<rect x="${q}" y="${ky - 14}" width="26" height="16" rx="8" fill="${C.zone}" opacity="0.6"/>`, "all NHL");
  key(5, (q) => line(q + 2, ky - 17, q + 2, ky + 4, C.ink, 3), "role average");
  key(5, (q) => line(q + 2, ky - 17, q + 2, ky + 4, C.greyMark, 2, "3 3"), "average skater");
  key(17, dot(C.blue), "better"); key(17, dot(C.red), "worse"); key(17, dot(C.red, 0.5), "leans"); key(17, dot(C.greyMark, 0.8), "can't tell");
  key(17, (q) => circle(q + 8, ky - 6, 7, C.white, { stroke: C.greyMark, sw: 2.5 }), "out");
  key(12, (q) => spots(q, ky - 6, 1, 0), "extra"); key(12, (q) => spots(q, ky - 6, 0, 1), "one fewer");

  const list = (f: (l: Lineup) => string[]) => [away, home].flatMap((l) => f(l).map(lastName)).join(", ");
  const dtd = list((l) => l.dayToDay), none = list((l) => l.noRole);
  b += footer(W, H, PAD, `Lineups not confirmed.${dtd && ` Day-to-day, counted in: ${dtd}.`}${none && ` No role yet, not counted: ${none}.`} Roles are best-fit labels. Not affiliated with the NHL.`, true);

  const gap = a.v - h.v, clear = Math.abs(gap) > Z * Math.hypot(a.se, h.se);
  const parts: CaptionParts = {
    lines: [
      `${an} at ${hn}, by role. 5v5 xG per game vs an average team: ${an} ${signed(a.v, 2)}, ${hn} ${signed(h.v, 2)}.`,
      clear ? `The ${gap > 0 ? an : hn} have the clearly stronger 5v5 lineup.` : "The gap between them is too small to call.",
      "Expected lineups, not confirmed.",
    ],
    must: 3, link: `${SITE}/games`, team: home.code, teams: [away.code, home.code],
  };
  const named = (l: Lineup) => l.players.filter((p) => Math.abs(p.v) > Z * p.se).map((p) => `${lastName(p.name)} ${p.v > 0 ? "clearly better" : "clearly worse"}`).join(", ") || "nobody clearly better or worse";
  const alt = `${an} and ${hn} expected lineups by role against an average NHL team at 5v5. ${an} ${signed(a.v, 2)} and ${hn} ${signed(h.v, 2)} expected goals per game. `
    + `Against an average skater, ${an}: ${named(away)}. ${hn}: ${named(home)}.`;
  return { kind: "matchup-shape", title: `${an} at ${hn}: team shape by role`, due: false, why: "Every featured game", svg: svg(W, H, b), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}
