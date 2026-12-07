// PWHL cards that have no NHL twin. The recap and game spotlight reuse the NHL cards (see pwhlPosts.ts).
import type { PwhlPlayer } from "../pwhl.ts";
import { call } from "../pwhlRate.ts";
import { z } from "../confidence.ts";
import { fullCaption, type Post } from "./cards.ts";
import { C, HEAD, coded, day, footer, header, para, signed, svg, text, bandKey } from "./svg.ts";

/** A ratings card is worth posting once enough players have a real sample this season (shots, and how many players). */
const READY = { skaters: [40, 12], goalies: [100, 6] };
export const ratingsReady = (kind: "skaters" | "goalies", rows: PwhlPlayer[]) =>
  rows.filter((r) => r.shots >= READY[kind][0]).length >= READY[kind][1];

/** "Real or grey?" for shooters or goalies, this season: the top ratings, each with its margin, coloured only when clear. */
export function ratingsCard(asOf: string, kind: "skaters" | "goalies", rows: PwhlPlayer[], level: number): Post {
  const W = 1080, H = 1350, pad = 56, goalie = kind === "goalies";
  const pool = rows.filter((r) => !ratingsReady(kind, rows) || r.shots >= READY[kind][0]).sort((a, b) => b.rating - a.rating);
  const top = pool.slice(0, goalie ? 12 : 15);
  const clear = pool.filter((r) => call(r.rating, r.se) !== "even").length;
  const headline = `${clear} of ${pool.length} ${goalie ? "goalies" : "shooters"} ${clear === 1 ? "is" : "are"} clear of average.`;
  const sub = para(pad, 214, `${goalie ? "Goals saved" : "Goals scored"} above expected per 100 shots on goal, this season. The rest are in the grey area: we can't tell yet.`,
    { size: 23, max: W - 2 * pad, fill: C.text2, lines: 2 });
  const span = goalie ? 2.5 : 5, bx = 560, bw = 340;
  const X = (v: number) => bx + bw / 2 + (Math.max(-span, Math.min(span, v)) / span) * (bw / 2);
  const rh = (H - pad - 90 - (sub.end + 86)) / top.length;
  const body = top.map((r, i) => {
    const y = sub.end + 86 + i * rh, cy = y + rh / 2, v = call(r.rating, r.se), m = z() * r.se;
    const col = v === "good" ? C.blue : v === "bad" ? C.red : C.greyMark;
    return coded(pad, cy + 9, r.team, { size: 26, home: true })
      + text(pad + 76, cy + 9, r.name, { size: 27, weight: 600, max: bx - pad - 96 })
      + `<rect x="${X(-m)}" y="${cy - 14}" width="${X(m) - X(-m)}" height="28" rx="5" fill="${C.zone}" opacity="0.55"/>`
      + `<rect x="${Math.min(X(0), X(r.rating))}" y="${cy - 7}" width="${Math.abs(X(r.rating) - X(0))}" height="14" rx="4" fill="${col}"/>`
      + `<line x1="${X(0)}" x2="${X(0)}" y1="${cy - 17}" y2="${cy + 17}" stroke="${C.mid}" stroke-width="2"/>`
      + text(W - pad, cy + 10, signed(r.rating), { size: 30, family: HEAD, weight: 700, fill: v === "even" ? C.grey : col, anchor: "end" })
      + `<line x1="${pad}" x2="${W - pad}" y1="${y + rh}" y2="${y + rh}" stroke="${C.line}"/>`;
  }).join("");
  const card = header(W, pad, `Real or grey? · through ${day(asOf)}`)
    + text(pad, 166, headline, { size: 52, family: HEAD, weight: 700, max: W - 2 * pad }) + sub.svg + bandKey(pad, sub.end + 52, 20, "too close to average to call") + body
    + footer(W, H, pad, `Grey band: the ${level}% margin around average. Ratings pulled toward average until there's evidence. Not affiliated with the NHL.`, true);
  const parts = { lines: [`PWHL, real or grey? ${headline}`, `Early days: a short history and unstable data.`], must: 2, link: `greyareahockey.com/pwhl/${kind}`,
    team: pool.find((r) => call(r.rating, r.se) === "good")?.team };   // tag the best of the clear ones, if any
  return { kind: `pwhl-${kind}`, title: `PWHL ${kind}`, due: false, why: "On demand", svg: svg(W, H, card), size: [W, H], format: "portrait", parts, caption: fullCaption(parts),
    alt: `The top ${top.length} PWHL ${goalie ? "goalies" : "shooters"} by rating, each with its margin. ${headline}` };
}
