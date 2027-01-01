// PWHL cards that have no NHL twin. The recap and game spotlight reuse the NHL cards (see pwhlPosts.ts).
import type { Pwhl, PwhlPlayer } from "../pwhl.ts";
import { creators, inNet, matchup, record, type Upcoming } from "../pwhlTeams.ts";
import { creation, minToiFor, skaterRows } from "../pwhlSkaters.ts";
import { favouriteWord } from "./preview.ts";
import { call } from "../pwhlRate.ts";
import { z } from "../confidence.ts";
import { fullCaption, type Post } from "./cards.ts";
import { C, HEAD, band, coded, day, footer, header, para, pct, signed, stripe, svg, text, bandKey } from "./svg.ts";

/** A ratings card is worth posting once enough players have a real sample this season (shots, and how many players). */
const READY = { skaters: [40, 12], goalies: [100, 6] };
export const ratingsReady = (kind: "skaters" | "goalies", rows: PwhlPlayer[]) =>
  rows.filter((r) => r.shots >= READY[kind][0]).length >= READY[kind][1];

/** "Real or grey?" for shooters or goalies, this season: the top ratings, each with its margin, coloured only when clear. */
export function ratingsCard(asOf: string, kind: "skaters" | "goalies", rows: PwhlPlayer[], level: number): Post {
  const W = 1080, H = 1350, pad = 56, goalie = kind === "goalies";
  const pool = rows.filter((r) => (ratingsReady(kind, rows) ? r.shots >= READY[kind][0] : r.shots > 0)).sort((a, b) => b.rating - a.rating);
  const top = pool.slice(0, goalie ? 12 : 15);
  const avg = goalie ? 0 : 1, tell = (r: PwhlPlayer) => call(r.rating - avg, r.se);
  const clear = pool.filter((r) => tell(r) !== "even").length;
  const headline = `${clear} of ${pool.length} ${goalie ? "goalies" : "shooters"} ${clear === 1 ? "is" : "are"} clear of average.`;
  const sub = para(pad, 214, `${goalie ? "Goals saved per 100 expected goals" : "Finishing: goals per expected goal, every season since 2023-24"}${goalie ? ", this season" : ""}. The rest are in the grey area: we can't tell yet.`,
    { size: 23, max: W - 2 * pad, fill: C.text2, lines: 2 });
  const span = goalie ? 10 : 0.4, bx = 560, bw = 340;
  const X = (v: number) => bx + bw / 2 + (Math.max(-span, Math.min(span, v)) / span) * (bw / 2);
  const rh = (H - pad - 90 - (sub.end + 86)) / top.length;
  const body = top.map((r, i) => {
    const y = sub.end + 86 + i * rh, cy = y + rh / 2, v = tell(r), at = r.rating - avg, m = z() * r.se;
    const col = v === "good" ? C.blue : v === "bad" ? C.red : C.greyMark;
    return coded(pad, cy + 9, r.team, { size: 26, home: true })
      + text(pad + 76, cy + 9, r.name, { size: 27, weight: 600, max: bx - pad - 96 })
      + `<rect x="${X(-m)}" y="${cy - 14}" width="${X(m) - X(-m)}" height="28" rx="5" fill="${C.zone}" opacity="0.55"/>`
      + `<rect x="${Math.min(X(0), X(at))}" y="${cy - 7}" width="${Math.abs(X(at) - X(0))}" height="14" rx="4" fill="${col}"/>`
      + `<line x1="${X(0)}" x2="${X(0)}" y1="${cy - 17}" y2="${cy + 17}" stroke="${C.mid}" stroke-width="2"/>`
      + text(W - pad, cy + 10, goalie ? signed(r.rating) : `${r.rating.toFixed(2)}×`, { size: 30, family: HEAD, weight: 700, fill: v === "even" ? C.grey : col, anchor: "end" })
      + `<line x1="${pad}" x2="${W - pad}" y1="${y + rh}" y2="${y + rh}" stroke="${C.line}"/>`;
  }).join("");
  const card = header(W, pad, `Real or grey? · through ${day(asOf)}`)
    + text(pad, 166, headline, { size: 52, family: HEAD, weight: 700, max: W - 2 * pad }) + sub.svg + bandKey(pad, sub.end + 52, 20, "too close to average to call") + body
    + footer(W, H, pad, `${goalie ? "Shots on goal only, so not comparable with NHL talent. " : "Shots on goal only, so not comparable with the NHL. "}Grey band: the ${level}% margin around average. Ratings pulled toward average until there's evidence. Not affiliated with the NHL.`, true);
  const parts = { lines: [`PWHL, real or grey? ${headline}`, `Early days: a short history and unstable data.`], must: 2, link: `greyareahockey.com/pwhl/${kind}`,
    team: pool.find((r) => tell(r) === "good")?.team };   // tag the best of the clear ones, if any
  return { kind: `pwhl-${kind}`, title: `PWHL ${kind}`, due: false, why: "On demand", svg: svg(W, H, card), size: [W, H], format: "portrait", parts, caption: fullCaption(parts),
    alt: `The top ${top.length} PWHL ${goalie ? "goalies" : "shooters"} by rating, each with its margin. ${headline}` };
}

/** Who creates the most: ixG/60 against the average for her position, the 12 furthest above it. */
export function creationCard(d: Pwhl, level: number): Post | null {
  const W = 1080, H = 1350, pad = 56, min = minToiFor(d, d.current_season), made = creation(d);
  const pool = skaterRows(d, d.current_season).filter((r) => r.toi >= min).flatMap((r) => { const c = made.get(r.player_id); return c && Number.isFinite(c.m) ? [{ name: r.name, team: r.team, c, gap: c.v - c.avg }] : []; })
    .sort((a, b) => b.gap - a.gap);
  if (pool.length < 12) return null;
  const top = pool.slice(0, 12), clear = pool.filter((r) => r.gap > r.c.m).length;
  const headline = clear ? `${clear} of ${pool.length} skaters clearly ${clear === 1 ? "creates" : "create"} more.` : "Nobody clearly creates more yet.";
  const sub = para(pad, 214, `Expected goals from her own shots per 60 minutes (ixG/60), against an average forward or defender. ${min}+ minutes.`, { size: 23, max: W - 2 * pad, fill: C.text2, lines: 2 });
  const span = Math.max(...top.map((r) => r.gap)) * 1.05, bx = 560, bw = 300, X = (v: number) => bx + (Math.max(0, Math.min(span, v)) / span) * bw;
  const rh = (H - pad - 90 - (sub.end + 86)) / top.length;
  const body = top.map((r, i) => {
    const y = sub.end + 86 + i * rh, cy = y + rh / 2, sure = r.gap > r.c.m, col = sure ? C.blue : C.greyMark;
    return coded(pad, cy + 9, r.team, { size: 26, home: true }) + text(pad + 76, cy + 9, r.name, { size: 27, weight: 600, max: bx - pad - 96 })
      + `<rect x="${bx}" y="${cy - 14}" width="${X(r.c.m) - bx}" height="28" rx="5" fill="${C.zone}" opacity="0.55"/>`
      + `<rect x="${bx}" y="${cy - 7}" width="${X(r.gap) - bx}" height="14" rx="4" fill="${col}"/>`
      + `<line x1="${bx}" x2="${bx}" y1="${cy - 17}" y2="${cy + 17}" stroke="${C.mid}" stroke-width="2"/>`
      + text(W - pad, cy + 10, r.c.v.toFixed(2), { size: 30, family: HEAD, weight: 700, fill: sure ? col : C.grey, anchor: "end" })
      + `<line x1="${pad}" x2="${W - pad}" y1="${y + rh}" y2="${y + rh}" stroke="${C.line}"/>`;
  }).join("");
  const card = header(W, pad, `Chance creation · through ${day(d.through)}`) + text(pad, 166, headline, { size: 52, family: HEAD, weight: 700, max: W - 2 * pad }) + sub.svg
    + bandKey(pad, sub.end + 52, 20, "too close to average to call") + body
    + footer(W, H, pad, `Bar: how far above average for her position. Grey band: the ${level}% margin. Shots on goal only. Not affiliated with the NHL.`, true);
  const parts = { lines: [`PWHL chance creation: ${headline}`, `Top of the list: ${top.slice(0, 3).map((r) => `${r.name} (${r.team}) ${r.c.v.toFixed(2)}`).join(", ")} ixG per 60.`], must: 2, link: "greyareahockey.com/pwhl/skaters", team: top.find((r) => r.gap > r.c.m)?.team };
  return { kind: "pwhl-creation", title: "PWHL chance creation", due: false, why: "On trial", svg: svg(W, H, card), size: [W, H], format: "portrait", parts, caption: fullCaption(parts),
    alt: `The 12 PWHL skaters furthest above average for their position in expected goals per 60 minutes, each with its margin. ${headline}` };
}

/** The NHL game preview card's layout, with what the PWHL data has: no lineups, so who was in net last game and who creates the most. */
export function pwhlPreviewCard(d: Pwhl, g: Upcoming, level: number): Post {
  const W = 1080, H = 1350, pad = 56, full = W - 2 * pad, hc = g.home_chance, ac = 1 - hc, mid = W / 2, colW = (full - 48) / 2;
  const fav = hc >= ac ? g.home : g.away, dog = fav === g.home ? g.away : g.home, favP = Math.max(ac, hc);
  const headline = Math.abs(favP - 0.5) < 0.05 ? `${g.away} at ${g.home} looks like a coin flip.` : `${fav} is ${favouriteWord(favP)} over ${dog}.`;
  const h = para(pad, 160, headline, { size: 46, lh: 54, family: HEAD, weight: 700, max: full, lines: 2 }), top = h.end + 34, aw = Math.round((full - 6) * ac), bh = 44, by = top + 204;
  const sides = [g.away, g.home].map((code, i) => ({ code, i, p: i ? hc : ac, x: i ? W - pad : pad, anchor: (i ? "end" : "start") as "end" | "start", rows: matchup(d, code), net: inNet(d, code, 1)[0], best: creators(d, code, 2) }));
  const label = (y: number, t: string) => text(mid, y, t, { size: 20, weight: 600, fill: C.grey, anchor: "middle" });
  const rule = (y: number) => `<line x1="${pad}" x2="${W - pad}" y1="${y}" y2="${y}" stroke="${C.line}"/>`;
  let body = header(W, pad, `${g.away} at ${g.home} · ${day(g.date)}`) + band(pad, pad + 40, full / 2 - 3, g.away) + band(pad + full / 2 + 3, pad + 40, full / 2 - 3, g.home) + h.svg;
  for (const s of sides) {
    const tx = s.i ? s.x - 34 : s.x + 34;
    body += stripe(s.i ? s.x - 16 : s.x, top - 8, 192, s.code, 16).svg
      + text(tx, top + 24, `${s.code} · ${s.i ? "HOME" : "AWAY"} · ${record(d, s.code)}`, { size: 24, weight: 600, fill: C.grey, anchor: s.anchor })
      + text(tx, top + 170, pct(s.p), { size: 170, family: HEAD, weight: 700, fill: s.p >= 0.5 ? C.ink : C.grey, anchor: s.anchor });
  }
  body += `<rect x="${pad}" y="${by}" width="${aw}" height="${bh}" rx="10" fill="${ac >= hc ? C.ink : C.zone}"/><rect x="${pad + aw + 6}" y="${by}" width="${full - aw - 6}" height="${bh}" rx="10" fill="${hc > ac ? C.ink : C.zone}"/>`
    + text(mid, by + bh + 38, "From ELO and home ice only: no lineup news for the PWHL.", { size: 22, fill: C.text2, anchor: "middle", max: full });
  const y0 = by + bh + 100;
  body += label(y0, "TEAM ELO") + text(mid, y0 + 28, "1500 = where every team started", { size: 18, fill: C.grey, anchor: "middle" });
  for (const s of sides) body += text(s.x, y0 + 26, String(d.teams.find((t) => t.code === s.code)?.elo ?? "–"), { size: 76, family: HEAD, weight: 700, anchor: s.anchor });
  body += rule(y0 + 60);
  sides[0].rows.forEach((row, k) => {
    const cy = y0 + 112 + k * 84;
    body += label(cy, `${row.label.toUpperCase()} PER GAME`) + text(mid, cy + 27, `league ${row.league.toFixed(1)}`, { size: 18, fill: C.grey, anchor: "middle" });
    for (const s of sides) {
      const r = s.rows[k];
      if (r.v == null) continue;
      const gap = (r.v - r.league) * (r.better === "higher" ? 1 : -1), sure = r.m != null && Math.abs(gap) > r.m;
      body += text(s.x, cy + 22, r.v.toFixed(1), { size: 50, family: HEAD, weight: 700, fill: sure ? (gap > 0 ? C.blue : C.red) : C.ink, anchor: s.anchor });
      if (r.m != null) body += text(s.i ? s.x - 96 : s.x + 96, cy + 20, `±${r.m.toFixed(1)}`, { size: 22, fill: C.grey, anchor: s.anchor });
    }
  });
  const y1 = y0 + 112 + 4 * 84;
  body += rule(y1 - 28) + label(y1 + 8, "IN NET LAST GAME");
  for (const s of sides) if (s.net) body += text(s.x, y1 + 46, s.net.name, { size: 30, family: HEAD, weight: 700, anchor: s.anchor, max: colW });
  body += rule(y1 + 72) + label(y1 + 108, "MOST CHANCES FOR THEIR POSITION · ixG/60");
  for (const s of sides) s.best.forEach((b, k) => { body += text(s.x, y1 + 148 + k * 40, `${b.name} ${b.c.v.toFixed(2)}`, { size: 28, family: HEAD, weight: 700, fill: b.c.v - b.c.avg > b.c.m ? C.blue : C.ink, anchor: s.anchor, max: colW }); });
  body += footer(W, H, pad, `All situations. Blue or red: clearly better or worse than average (${level}% range). Not affiliated with the NHL.`, true);
  const parts = { lines: [`PWHL: ${headline}`, `Win chance from ELO and home ice: ${g.away} ${pct(ac)}, ${g.home} ${pct(hc)}.`,
    `xG for/against per game: ${sides.map((s) => `${s.code} ${s.rows[0].v?.toFixed(1) ?? "–"}/${s.rows[1].v?.toFixed(1) ?? "–"}`).join(", ")}.`], must: 2, link: "greyareahockey.com/pwhl/games", teams: [g.away, g.home] };
  return { kind: `pwhl-preview-${g.away}-${g.home}`, title: `PWHL ${g.away} at ${g.home} preview`, due: false, why: "On trial", svg: svg(W, H, body), size: [W, H], format: "portrait", parts, caption: fullCaption(parts),
    alt: `${headline} Win chances for ${g.away} and ${g.home}, each team's record and ELO, expected goals and goals per game for and against, last game's goalies and the skaters who create the most chances.` };
}
