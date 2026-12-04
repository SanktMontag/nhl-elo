// "Player comparison" post: two skaters side by side, the post version of /compare. One big takeaway (how many ratings
// are clearly better for each, the rest too close to call), then the ratings as mirrored percentile bars. Uses the
// same metrics, gap rules and wording as the Compare page (lib/skaters.ts), so the card never disagrees with the site.

import { posLabel } from "../position.ts";
import type { PlayerInfo } from "../../data.ts";
import { strength, z } from "../confidence.ts";
import { skaterPelo } from "../pelo.ts";
import { formatValue, gap, metric, ordinal, percentiles, posGroup, verdictOf, type Skater, type Verdict } from "../skaters.ts";
import { fullCaption, type Post } from "./cards.ts";
import type { CaptionParts } from "./platforms.ts";
import { band, C, footer, HEAD, header, para, svg as svgOf, text } from "./svg.ts";

const SITE = "greyareahockey.com";
export const COMPARE_KEYS = ["pelo", "ev_net", "ev_off", "ev_def", "pp", "pk", "fin"];
const lc = (s: string) => (s === "pELO" || s.includes("Impact") ? s : s.toLowerCase());
const NAMES: Record<string, string> = { pelo: "pELO", ev_net: "5v5 Impact", ev_off: "Off Impact", ev_def: "Def Impact", pp: "PP Impact", pk: "PK Impact", fin: "Finishing" };

export interface Side { id: number; name: string; last: string; team: string; pos: string; age: number | null; gp: number; toiGp: string; pelo: number | null; peloRange: number | null }
export interface Row {
  key: string; label: string; a: string; b: string; pa: number | null; pb: number | null; va: Verdict; vb: Verdict;
  better: "a" | "b" | null; lean: "a" | "b" | null; judged: boolean; gapText: string;
}
export interface Comparison {
  a: Side; b: Side; rows: Row[]; level: number; minToi: number; samePos: boolean; season: string; through: string;
  tally: { a: number; b: number; la: number; lb: number; even: number; n: number };
}

const lastName = (n: string) => n.split(" ").slice(1).join(" ") || n;
const age = (birth: string | null | undefined, on: string) => {
  if (!birth) return null;
  const b = new Date(birth), d = new Date(on);
  let a = d.getFullYear() - b.getFullYear();
  if (d < new Date(d.getFullYear(), b.getMonth(), b.getDate())) a -= 1;
  return a;
};
const mmss = (min: number) => `${Math.floor(min)}:${String(Math.round((min % 1) * 60)).padStart(2, "0")}`;

export function comparePlayers(o: { league: Skater[]; a: number; b: number; minToi: number; info: Map<number, PlayerInfo>; asOf: string; season: string; through: string; level: number }): Comparison | null {
  const A = o.league.find((r) => r.player_id === o.a), B = o.league.find((r) => r.player_id === o.b);
  if (!A || !B) return null;
  const pct = percentiles(o.league, o.minToi, undefined, new Set([A.player_id, B.player_id]));
  const side = (r: Skater): Side => ({
    id: r.player_id, name: r.name, last: lastName(r.name), team: String(r.teams), pos: r.pos, age: age(o.info.get(r.player_id)?.birth_date, o.asOf),
    gp: r.gp, toiGp: mmss(r.toi / r.gp), pelo: skaterPelo(r, r.rating)?.pelo ?? null,
    peloRange: skaterPelo(r, r.rating)?.se == null ? null : z() * skaterPelo(r, r.rating)!.se!,
  });
  const tally = { a: 0, b: 0, la: 0, lb: 0, even: 0, n: 0 };
  const rows: Row[] = COMPARE_KEYS.map((k) => {
    const m = metric(k)!, g = gap(m, A, B);
    const show = (r: Skater) => (m.tooFew?.(r) ? "too few min" : formatValue(m, m.get(r)));
    const judged = !!g && g.better !== null;
    if (judged) {
      tally.n += 1;
      if (g!.better === "a") tally.a += 1; else if (g!.better === "b") tally.b += 1; else tally.even += 1;
      if (g!.lean === "a") tally.la += 1; if (g!.lean === "b") tally.lb += 1;
    }
    return {
      key: k, label: NAMES[k] ?? m.label, a: show(A), b: show(B),
      pa: m.tooFew?.(A) ? null : pct.get(A.player_id)?.[k] ?? null, pb: m.tooFew?.(B) ? null : pct.get(B.player_id)?.[k] ?? null,
      va: verdictOf(m, A), vb: verdictOf(m, B),
      better: g?.better === "a" || g?.better === "b" ? g.better : null, lean: g?.lean ?? null, judged, gapText: g?.text ?? "",
    };
  });
  return { a: side(A), b: side(B), rows, level: o.level, minToi: o.minToi, samePos: posGroup(A.pos) === posGroup(B.pos), season: o.season, through: o.through, tally };
}

/** The one-line takeaway. "Clearly / likely / leans" follows the reader's confidence level. */
export function headline(c: Comparison): string {
  const { a, b, tally: t } = c, s = strength(c.level as 90).toLowerCase();
  if (t.n === 0) return `${a.last} vs ${b.last}: not enough minutes to compare yet.`;
  if (t.a === 0 && t.b === 0) {
    if (t.la === t.lb) return `${a.last} vs ${b.last}: too close to call.`;
    return `${t.la > t.lb ? a.last : b.last} probably edges it, but it's too close to call.`;
  }
  if (t.a === t.b) return `${a.last} and ${b.last} split it: ${t.a} ratings each.`;
  const [w, l, cw, cl] = t.a > t.b ? [a, b, t.a, t.b] : [b, a, t.b, t.a];
  return `${w.last} is ${s} better on ${cw} of ${t.n} ratings${cl ? `, ${l.last} on ${cl}` : ""}.`;
}

const col = (v: Verdict) => (v === "good" ? C.blue : v === "bad" ? C.red : C.greyMark);

export function compareCard(c: Comparison): Post {
  const W = 1080, H = 1350, pad = 56, full = W - 2 * pad;
  const head = headline(c);
  const kicker = `${c.a.last} vs ${c.b.last} · ${c.season} through ${c.through}`;
  const h = para(pad, 160, head, { size: 46, lh: 54, family: HEAD, weight: 700, max: full, lines: 2 });
  let body = header(W, pad, kicker) + band(pad, pad + 40, full / 2 - 3, c.a.team.split("/")[0]) + band(pad + full / 2 + 3, pad + 40, full / 2 - 3, c.b.team.split("/")[0]) + h.svg;

  // players: last name big, then team · position · age and ice time
  const top = h.end + 38;
  const sides = [{ s: c.a, x: pad, anchor: "start" as const }, { s: c.b, x: W - pad, anchor: "end" as const }];
  for (const { s, x, anchor } of sides) {
    body += text(x, top + 28, s.last, { size: 56, family: HEAD, weight: 700, anchor, max: full / 2 - 20 })
      + text(x, top + 62, `${s.team} · ${posLabel(s.pos)}${s.age != null ? ` · age ${s.age}` : ""}`, { size: 23, fill: C.grey, anchor })
      + text(x, top + 90, `${s.gp} GP · ${s.toiGp} a game`, { size: 21, fill: C.grey, anchor });
  }
  // the takeaway: huge counts of ratings that are clearly better over a three-part bar; when nothing is clear, pELO
  // (the one-number summary) with its range, so "too close to call" still shows how close
  const t = c.tally, ny = top + 250, clear = t.a + t.b > 0;
  const sgn = (v: number | null) => (v == null ? "–" : `${v < 0 ? "−" : "+"}${Math.abs(Math.round(v))}`);
  let y: number;
  if (clear) {
    body += text(pad, ny, String(t.a), { size: 170, family: HEAD, weight: 700, fill: t.a >= t.b ? C.ink : C.grey })
      + text(W - pad, ny, String(t.b), { size: 170, family: HEAD, weight: 700, fill: t.b >= t.a ? C.ink : C.grey, anchor: "end" })
      + text(W / 2, ny - 70, "ratings clearly better", { size: 24, fill: C.grey, anchor: "middle" })
      + text(W / 2, ny - 38, `out of ${t.n} compared`, { size: 24, fill: C.grey, anchor: "middle" });
    const by = ny + 26, bh = 44, inner = full - 12;
    const wA = t.n ? (inner * t.a) / t.n : 0, wB = t.n ? (inner * t.b) / t.n : 0, wM = inner - wA - wB;
    body += `<rect x="${pad}" y="${by}" width="${wA}" height="${bh}" rx="8" fill="${C.ink}"/>`
      + `<rect x="${pad + wA + 6}" y="${by}" width="${wM}" height="${bh}" rx="8" fill="${C.zone}"/>`
      + `<rect x="${pad + wA + wM + 12}" y="${by}" width="${wB}" height="${bh}" rx="8" fill="${C.ink}"/>`
      + text(W / 2, by + bh + 34, `${t.even} too close to call${c.level > 68 && (t.la || t.lb) ? ` (${t.la + t.lb} lean one way)` : ""}`, { size: 22, fill: C.text2, anchor: "middle" });
    y = by + bh + 78;
  } else {
    const pr = c.rows[0];
    for (const { s, x, anchor, v } of [{ s: c.a, x: pad, anchor: "start" as const, v: pr.va }, { s: c.b, x: W - pad, anchor: "end" as const, v: pr.vb }]) {
      body += text(x, ny, sgn(s.pelo), { size: 170, family: HEAD, weight: 700, fill: col(v), anchor })
        + text(x, ny + 38, s.peloRange == null ? "" : `±${s.peloRange.toFixed(0)} ELO`, { size: 26, fill: C.grey, anchor });
    }
    body += text(W / 2, ny - 70, "pELO", { size: 30, family: HEAD, weight: 700, fill: C.ink, anchor: "middle" })
      + text(W / 2, ny - 38, "ELO points per game", { size: 22, fill: C.grey, anchor: "middle" })
      + text(W / 2, ny + 38, `${t.n} ratings compared, none clearly different`, { size: 22, fill: C.text2, anchor: "middle" });
    y = ny + 100;
  }

  // ratings as mirrored percentile bars: his rank, longer = better; the shaded half is the better of the two
  const rowH = Math.min(80, Math.floor((H - pad - 70 - y) / c.rows.length)), gapW = 210, SW = (full - gapW) / 2, cxL = pad + SW, cxR = W - pad - SW, barMax = SW - 150;
  for (const r of c.rows) {
    const mid = y + rowH / 2;
    body += text(W / 2, mid + 7, r.label, { size: 22, family: HEAD, weight: 600, fill: C.ink, anchor: "middle", max: gapW - 16 });
    for (const [who, side] of [["a", "L"], ["b", "R"]] as const) {
      const val = who === "a" ? r.a : r.b, p = who === "a" ? r.pa : r.pb, v = who === "a" ? r.va : r.vb;
      const win = r.better === who ? 0.9 : r.lean === who && c.level > 68 ? 0.4 : 0;
      const x0 = side === "L" ? pad : cxR, outer = side === "L" ? pad + 14 : W - pad - 14, inner0 = side === "L" ? cxL - 14 : cxR + 14, dir = side === "L" ? -1 : 1;
      if (win) body += `<rect x="${x0}" y="${y + 2}" width="${SW}" height="${rowH - 4}" rx="10" fill="${C.zone}" opacity="${win === 0.9 ? 0.75 : 0.35}"/>`;
      const strong = win === 0.9;
      body += text(outer, mid + 2, val, { size: val === "too few min" ? 20 : 30, family: HEAD, weight: strong ? 700 : 600, fill: p == null ? C.grey : col(v), anchor: side === "L" ? "start" : "end" })
        + (p != null ? text(outer, mid + 26, `${ordinal(p)} percentile`, { size: 15, fill: C.grey, anchor: side === "L" ? "start" : "end" }) : "");
      if (p != null) {
        const len = Math.max(6, (p / 100) * barMax);
        body += `<rect x="${dir < 0 ? inner0 - len : inner0}" y="${mid - 9}" width="${len}" height="18" rx="4" fill="${col(v)}"/>`;
      }
    }
    y += rowH;
  }
  // centre tick at the 50th percentile on each side would clutter; the footer explains the bars instead
  const group = c.samePos ? (posGroup(c.a.pos) === "D" ? "defencemen" : "forwards") : "his own position group";
  body += footer(W, H, pad, `Bar length = rank among ${group} with ${c.minToi}+ minutes; blue / red = clearly above / below average at ${c.level}%, grey = can't tell. Shaded half = clearly (dark) or probably (light) the better of the two. Impact: per 60 min vs an average skater; pELO = ELO per game. Not affiliated with the NHL.`, true);

  const best = c.rows.filter((r) => r.better).slice(0, 3).map((r) => `${r.better === "a" ? c.a.last : c.b.last} ahead on ${lc(r.label)} (${r.better === "a" ? r.a : r.b} vs ${r.better === "a" ? r.b : r.a}).`);
  const parts: CaptionParts = {
    lines: [
      head,
      `pELO: ${c.a.last} ${c.rows[0].a}, ${c.b.last} ${c.rows[0].b}.`,
      ...best,
      c.samePos ? "" : "Each is ranked within his own position group.",
      `${t.even} of ${t.n} ratings are too close to call.`,
    ],
    must: 2, link: `${SITE}/compare?a=${c.a.id}&b=${c.b.id}`,
    teams: [c.a.team, c.b.team].map((t) => t.split("/").pop()!),
  };
  const alt = `${head} Mirrored percentile bars for ${c.rows.map((r) => lc(r.label)).join(", ")}, with the better player of each pair shaded where the gap beats the margin.`;
  return { kind: `compare-${c.a.id}-${c.b.id}`, title: `${c.a.last} vs ${c.b.last}`, due: false, why: "On demand", svg: svgOf(W, H, body), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}

