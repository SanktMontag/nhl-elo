// "Players like him" post: the players most like one skater at his age, then and a few years later, for 5v5 offence and
// defence. The same matches, calls and dot layout as "Where players like him ended up" on the Player page
// (lib/outlook.ts); his own rating is the site's bar on the same axis as the dots.

import { DEFENCEMEN, FORWARDS } from "../career.ts";
import { z } from "../confidence.ts";
import { call, dotRow, middle, SPAN, standouts, trend, type End, type Est, type Match, type Outlook } from "../outlook.ts";
import { posLabel } from "../position.ts";
import { posGroup } from "../skaters.ts";
import { fullCaption, type Post } from "./cards.ts";
import type { CaptionParts } from "./platforms.ts";
import { band, bandKey, BODY, C, chipWidth, coded, footer, HEAD, header, signed, svg as svgOf, text, width } from "./svg.ts";

const SITE = "greyareahockey.com";
export const LEAN = { good: "#89ACE6", bad: "#DF8F94" };   // half-strength blue and red on the card's background, as on the site
const W = 1080, H = 1350, PAD = 56, FULL = W - 2 * PAD;
const X = (v: number) => PAD + (Math.min(SPAN, Math.max(-SPAN, v)) + SPAN) / (2 * SPAN) * FULL;
const ENDS: [End, string][] = [["off", "Offence"], ["def", "Defence"]];
const LABEL_W = 300;   // room the row headings need on the left

export const colour = (e: Est) => { const c = call(e); return c.side === "even" ? C.greyMark : c.lean ? LEAN[c.side] : c.side === "good" ? C.blue : C.red; };
const line = (x1: number, y1: number, x2: number, y2: number, stroke: string, w = 2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${w}"/>`;
export const surname = (n: string) => n.trim().split(/\s+/).slice(1).join(" ") || n;

export interface OutlookCardData { o: Outlook; id: number; name: string; team: string; pos: string; age: number | null; gp: number; season: string; through: string; names: Map<number, string> }

function row(o: Outlook, end: End, names: Map<number, string>, step: number, late: boolean) {
  const s = standouts(o, end), tagged = new Map([...s.best, ...s.worst].map((m) => [m.id, surname(names.get(m.id) ?? "")]));
  const est = (m: Match) => late ? m.later![end] : m.then[end];
  const r = dotRow(o.shown.map((m) => ({ id: m.id, est: est(m) })), tagged, { x: X, r: step * 0.46, step, char: 11, line: 22, left: PAD, right: W - PAD }, late);
  // the heading sits at the top left: taller only if dots or names reach into that corner
  const corner = Math.max(0, ...r.dots.filter((d) => d.x < PAD + LABEL_W).map((d) => step / 2 - d.y), ...r.labels.filter((l) => l.cx - l.half < PAD + LABEL_W).map((l) => 20 - l.y));
  return { ...r, height: Math.max(r.height, corner + 30) + 6 };
}

export function outlookCard(d: OutlookCardData): Post {
  const { o, names } = d, last = surname(d.name), first = d.name === last ? "" : d.name.slice(0, d.name.length - last.length).trim();
  const many = (posGroup(d.pos) === "D" ? DEFENCEMEN : FORWARDS).many, total = o.shown.length + o.gone.length;
  const code = d.team.split("/").pop() ?? d.team, later = `${o.from} to ${o.to}`;
  const [a, b] = [trend(o, "off"), trend(o, "def")];
  const head = a === b ? `Players like him: offence and defence ${a}` : `Players like him: offence ${a}, defence ${b}`;

  // the largest dots that let both charts fit
  const top = 440, room = 1240 - top, FIXED = 34 + 58 + 28 + 26;   // heading, his bar, gap between the rows, axis words
  let step = 21, rows = ENDS.map(([e]) => [row(o, e, names, step, false), row(o, e, names, step, true)]);
  const tall = () => rows.reduce((t, [p, q]) => t + p.height + q.height + FIXED, 0);
  while (tall() + 18 > room && step > 9) { step -= 0.5; rows = ENDS.map(([e]) => [row(o, e, names, step, false), row(o, e, names, step, true)]); }
  const gap = Math.min(34, Math.max(0, room - tall()));

  let body = header(W, PAD, `${d.season} through ${d.through}`) + band(PAD, PAD + 40, FULL, code)
    + (first ? text(PAD, 148, first, { size: 34, family: HEAD, weight: 600, fill: C.grey }) : "")
    + text(PAD, 222, last, { size: 84, family: HEAD, weight: 700, max: FULL })
    + coded(PAD, 272, code, { size: 34, home: true })
    + text(PAD + chipWidth(34) + 16, 270, `${posLabel(d.pos)}${d.age != null ? ` · age ${d.age}` : ""} · ${d.gp} GP this season`, { size: 24, fill: C.text2, max: 700 })
    + text(PAD, 326, head, { size: 36, family: HEAD, weight: 700, max: FULL })
    + text(PAD, 360, `The ${total} ${many} most like ${last} at ${o.age}, and where they were at ${later}. One dot is one player.`, { size: 22, fill: C.text2, max: FULL });
  // colour key, then the grey band
  let kx = PAD;
  for (const [fill, word] of [[C.red, "clearly worse"], [LEAN.bad, "leans worse"], [C.greyMark, "can't tell"], [LEAN.good, "leans better"], [C.blue, "clearly better"]] as const) {
    body += `<circle cx="${kx + 8}" cy="394" r="8" fill="${fill}"/>` + text(kx + 22, 400, word, { size: 18, fill: C.text2 });
    kx += 22 + width(word, 18) + 16;
  }
  body += bandKey(W - PAD, 400, 17, "too close to call", { anchor: "end" });

  let y = top;
  ENDS.forEach(([end, title], i) => {
    const own = o.me[end], half = z() * own.se, clear = Math.abs(own.v) > half, m = middle(o, end), [then, after] = rows[i];
    const tone = clear ? (own.v > 0 ? C.blue : C.red) : C.greyMark;
    const barY = y + 58, y1 = barY + 34 + then.height, y2 = y1 + 28 + after.height;
    body += text(PAD, y + 24, title, { size: 30, family: HEAD, weight: 700 })
      + text(W - PAD, y + 24, `middle match ${signed(m.then, 2)} at ${o.age}, ${signed(m.later, 2)} at ${later}`, { size: 20, fill: C.text2, anchor: "end" })
      + line(X(0), barY - 12, X(0), y1, C.zone) + line(X(0), y1 + 6, X(0), y2, C.zone)
      + `<rect x="${X(-half)}" y="${barY - 11}" width="${X(half) - X(-half)}" height="22" rx="4" fill="${C.zone}" opacity="0.55"/>`
      + `<rect x="${Math.min(X(0), X(own.v))}" y="${barY - 6}" width="${Math.abs(X(own.v) - X(0))}" height="12" rx="3" fill="${tone}"/>`
      + line(X(0), barY - 11, X(0), barY + 11, C.mid, 3)
      + text(PAD, barY + 7, `${last} now`, { size: 21, weight: 700, max: 230 }) + text(W - PAD, barY + 8, signed(own.v, 2), { size: 26, family: HEAD, weight: 700, fill: clear ? tone : C.ink, anchor: "end" });
    for (const [r, floor, words] of [[then, y1, `His matches at ${o.age}`], [after, y2, `The same players at ${later}`]] as const) {
      body += text(PAD, floor - r.height + 22, words, { size: 21, weight: 700 }) + line(PAD, floor, W - PAD, floor, C.mid)
        + r.dots.map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${(floor + p.y).toFixed(1)}" r="${(step * 0.46).toFixed(1)}" fill="${colour(p.est)}"${p.named ? ` stroke="${C.ink}" stroke-width="2.5"` : ""}/>`).join("")
        + r.labels.map((l) => (l.dotTop - l.y > 14 ? line(l.dotX, floor + l.y + 5, l.dotX, floor + l.dotTop - 2, C.mid, 1.5) : "")
          + `<text x="${l.cx.toFixed(1)}" y="${(floor + l.y).toFixed(1)}" font-family="${BODY}" font-weight="600" font-size="20" text-anchor="middle" fill="${C.ink}" stroke="${C.ice}" stroke-width="4" paint-order="stroke">${l.text.replace(/&/g, "&amp;")}</text>`).join("");
    }
    body += text(PAD, y2 + 22, "worse", { size: 18, fill: C.grey }) + text(X(0), y2 + 22, "average skater", { size: 18, fill: C.grey, anchor: "middle" }) + text(W - PAD, y2 + 22, "better", { size: 18, fill: C.grey, anchor: "end" });
    y = y2 + 26 + gap;
  });
  const missing = o.gone.length ? ` ${o.gone.length} of the ${total} played too little later to draw.` : "";
  body += footer(W, H, PAD, `A guide, not a forecast. 5v5 Impact, matched on points, ixG, ice time, offence and defence. Named: two best and two lowest later.${missing} Not affiliated with the NHL.`, true);

  const list = (ms: Match[]) => ms.map((x) => names.get(x.id)).join(" and ");
  const ends = ENDS.map(([end, title]) => ({ title, s: standouts(o, end), m: middle(o, end) }));
  const parts: CaptionParts = {
    lines: [`What happened to the ${total} ${many} most like ${d.name} at ${o.age}? By ${later}, offence ${a} and defence ${b}.`,
      ...ends.map((e) => `Best on ${e.title.toLowerCase()} later: ${list(e.s.best)}. Lowest: ${list(e.s.worst)}.`), "A guide, not a forecast."],
    must: 1, link: `${SITE}/player/${d.id}`, team: code,
  };
  const alt = `${d.name}: ${head[0].toLowerCase()}${head.slice(1)}. ` + ends.map((e, i) => `${e.title}: ${last} is at ${signed(o.me[ENDS[i][0]].v, 2)} now; the middle match went from ${signed(e.m.then, 2)} at ${o.age} to ${signed(e.m.later, 2)} at ${later}. Best later: ${list(e.s.best)}. Lowest later: ${list(e.s.worst)}.`).join(" ")
    + ` Each of ${o.shown.length} similar players is a dot, coloured where his rating clearly differs from average or leans that way.${missing}`;
  return { kind: `outlook-${d.id}`, title: `${d.name}: players like him`, due: false, why: "On demand", svg: svgOf(W, H, body), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}
