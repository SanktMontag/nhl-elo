// "Player comparison" post: two skaters, the post version of /compare. Each rating shows both players' own bar against
// an average skater (worse left, better right, like every bar here), and a dark "CLEARLY BETTER" tag (or "likely" / "leans", with the confidence level) by the name of the
// one who is clearly ahead of the other. Uses the same metrics, gap rules and wording as the Compare page
// (lib/skaters.ts), so the card never disagrees with the site.

import { posLabel } from "../position.ts";
import type { PlayerInfo } from "../../data.ts";
import { strength, z } from "../confidence.ts";
import { skaterPelo } from "../pelo.ts";
import { avgOf, formatValue, gap, metric, percentiles, posGroup, verdictOf, type Metric, type Skater, type Verdict } from "../skaters.ts";
import { fullCaption, type Post } from "./cards.ts";
import type { CaptionParts } from "./platforms.ts";
import { band, BODY, C, footer, HEAD, header, para, svg as svgOf, text, width, bandKey } from "./svg.ts";

const SITE = "greyareahockey.com";
export const COMPARE_KEYS = ["pelo", "ev_net", "ev_off", "ev_def", "pp", "pk", "fin"];
const lc = (s: string) => (s === "pELO" || s.includes("Impact") ? s : s.toLowerCase());
const NAMES: Record<string, string> = { pelo: "pELO", ev_net: "5v5 Impact", ev_off: "Off Impact", ev_def: "Def Impact", pp: "PP Impact", pk: "PK Impact", fin: "Finishing" };

export interface Side { id: number; name: string; last: string; team: string; pos: string; age: number | null; gp: number; toiGp: string; pelo: number | null; peloRange: number | null }
/** One player's bar: his value against average (positive = better) and its margin (Infinity = none to show). */
export interface Bar { d: number; margin: number }
export interface Row {
  key: string; label: string; a: string; b: string; pa: number | null; pb: number | null; va: Verdict; vb: Verdict; barA: Bar | null; barB: Bar | null;
  better: "a" | "b" | null; lean: "a" | "b" | null; judged: boolean; gapText: string;
  /** The gap in units of its own margin, negative when A is better; null when it can't be judged. */
  u: number | null;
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
function barOf(m: Metric, r: Skater): Bar | null {
  const v = m.get(r), avg = avgOf(m, r);
  if (v == null || Number.isNaN(v) || avg == null || m.tooFew?.(r)) return null;
  return { d: (v - avg) * (m.better === "lower" ? -1 : 1), margin: m.margin?.(r) ?? Infinity };
}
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
  const sa = side(A), sb = side(B);
  // a shared last name (the Hughes brothers) gets an initial; shared initials, the full name; the same name, the team, then the position
  if (sa.last === sb.last) {
    const labels = [(s: Side) => `${s.name[0]}. ${lastName(s.name)}`, (s: Side) => s.name, (s: Side) => `${s.name} (${s.team})`, (s: Side) => `${s.name} (${posLabel(s.pos)})`];
    const label = labels.find((f) => f(sa) !== f(sb)) ?? labels[labels.length - 1];
    [sa.last, sb.last] = [label(sa), label(sb)];
  }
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
      va: verdictOf(m, A), vb: verdictOf(m, B), barA: barOf(m, A), barB: barOf(m, B),
      better: g?.better === "a" || g?.better === "b" ? g.better : null, lean: g?.lean ?? null, judged, gapText: g?.text ?? "",
      u: judged && Number.isFinite(g!.margin) ? Math.max(-3, Math.min(3, -(m.better === "lower" ? -g!.diff : g!.diff) / g!.margin || 0)) : null,
    };
  });
  return { a: sa, b: sb, rows, level: o.level, minToi: o.minToi, samePos: posGroup(A.pos) === posGroup(B.pos), season: o.season, through: o.through, tally };
}

/** The one-line takeaway. "Clearly / likely / leans" follows the reader's confidence level. */
export function headline(c: Comparison): string {
  const { a, b, tally: t } = c, s = strength(c.level as 90).toLowerCase();
  if (t.n === 0) return `${a.last} vs ${b.last}: not enough minutes to compare yet.`;
  if (t.a === 0 && t.b === 0) {
    if (t.la === t.lb) return `${a.last} vs ${b.last}: too close to call.`;
    return `${t.la > t.lb ? a.last : b.last} probably edges it, but it's too close to call.`;
  }
  if (t.a === t.b) return `${a.last} and ${b.last} split it: ${t.a} rating${t.a === 1 ? "" : "s"} each.`;
  const [w, l, cw, cl] = t.a > t.b ? [a, b, t.a, t.b] : [b, a, t.b, t.a];
  return `${w.last} is ${s} better on ${cw} of ${t.n} ratings${cl ? `, ${l.last} on ${cl}` : ""}.`;
}

const rect = (x: number, y: number, w: number, h: number, fill: string, rx: number, extra = "") =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" ${extra}/>`;
const rule = (x1: number, y1: number, x2: number, y2: number, stroke: string) =>
  `<line x1="${x1}" x2="${x2}" y1="${y1}" y2="${y2}" stroke="${stroke}" stroke-width="2"/>`;

/** Half-width of each rating's scale, as on the player page's tiles; widened if either player's range runs past it. */
const SPAN: Record<string, number> = { pelo: 15, ev_net: 0.5, ev_off: 0.4, ev_def: 0.4, pp: 1, pk: 1, fin: 0.3 };
const extent = (r: Row) => Math.max(SPAN[r.key] ?? 1, ...[r.barA, r.barB].map((x) => (x ? Math.abs(x.d) + (Number.isFinite(x.margin) ? x.margin : 0) : 0)));
const hue = (v: Verdict) => (v === "good" ? C.blue : v === "bad" ? C.red : C.greyMark);

/** The site's player bar: grey margin around average, a bar from average to his value, a line at average. */
function ownBar(cx: number, cy: number, half: number, ext: number, x: Bar, v: Verdict) {
  const X = (u: number) => cx + Math.max(-1, Math.min(1, u / ext)) * half;
  const band = Number.isFinite(x.margin) ? rect(X(-x.margin), cy - 13, X(x.margin) - X(-x.margin), 26, C.zone, 4, 'opacity="0.6"') : "";
  const end = X(x.d);
  return band + rect(Math.min(cx, end), cy - 5, Math.max(2, Math.abs(end - cx)), 10, hue(v), 3) + rect(cx - 1.25, cy - 17, 2.5, 34, C.mid, 0);
}

export function compareCard(c: Comparison): Post {
  const W = 1080, H = 1350, pad = 56, full = W - 2 * pad;
  const head = headline(c), t = c.tally;
  const word = strength(c.level as 90);   // Clearly / Likely / Leans, with the reader's confidence level, as in the headline
  let body = header(W, pad, `${c.a.last} vs ${c.b.last} · ${c.season} through ${c.through}`)
    + band(pad, pad + 40, full / 2 - 3, c.a.team.split("/")[0]) + band(pad + full / 2 + 3, pad + 40, full / 2 - 3, c.b.team.split("/")[0]);
  const h = para(pad, 166, head, { size: 46, lh: 54, family: HEAD, weight: 700, max: full, lines: 2 });
  body += h.svg;
  const top = h.end + 82;
  for (const { s, x, anchor } of [{ s: c.a, x: pad, anchor: "start" as const }, { s: c.b, x: W - pad, anchor: "end" as const }]) {
    body += text(x, top, s.last, { size: 54, family: HEAD, weight: 700, anchor, max: full / 2 - 20 })
      + text(x, top + 34, `${s.team} · ${posLabel(s.pos)}${s.age != null ? ` · age ${s.age}` : ""} · ${s.gp} GP · ${s.toiGp} a game`, { size: 19, fill: C.grey, anchor, max: full / 2 - 16 });
  }
  body += text(W / 2, top + 68, "Each player against an average skater · Impact is adjusted for linemates and opponents", { size: 18, fill: C.grey, anchor: "middle" })
    + text(W / 2, top + 92, `“${word} better” = the gap between the two is bigger than its margin (${c.level}%)`, { size: 18, fill: C.grey, anchor: "middle" });

  // clear gaps first (widest first), then the rest in their usual order, the ones that can't be compared last
  const rank = (r: Row) => (r.better ? 0 : r.judged ? 1 : 2);
  const rows = [...c.rows].sort((x, y) => rank(x) - rank(y) || (x.better ? Math.abs(y.u ?? 3) - Math.abs(x.u ?? 3) : 0));
  body += bandKey(pad, top + 128, 18, "too close to average to call");
  let y = top + 142;
  const rh = Math.floor((H - pad - 50 - y) / rows.length);
  for (const r of rows) {
    const ext = extent(r);
    body += rule(pad, y, W - pad, y, C.line) + text(pad, y + 32, r.label, { size: 27, family: HEAD, weight: 700 });
    const players = [
      { s: c.a, value: r.a, bar: r.barA, v: r.va, win: r.better === "a" },
      { s: c.b, value: r.b, bar: r.barB, v: r.vb, win: r.better === "b" },
    ];
    players.forEach((p, i) => {
      const cy = y + 62 + i * Math.min(34, rh - 70), weight = p.win ? 700 : 400;
      const ink = p.v === "good" || p.v === "bad" ? hue(p.v) : C.grey;
      body += text(pad, cy + 7, p.s.last, { size: 20, weight, fill: p.win ? C.ink : C.text2, max: 150 });
      if (p.win) {
        const x = pad + Math.min(150, width(p.s.last, 20, BODY, weight)) + 14;
        body += rect(x, cy - 12, 148, 24, C.ink, 5) + text(x + 74, cy + 5, `${word.toUpperCase()} BETTER`, { size: 14, weight: 700, fill: C.white, anchor: "middle", max: 136 });
      }
      body += p.bar ? ownBar(620, cy, 250, ext, p.bar, p.v)
        : text(620, cy + 6, p.value === "too few min" ? "not enough minutes" : "no rating", { size: 17, fill: C.grey, anchor: "middle" });
      body += text(W - pad, cy + 9, p.bar ? p.value : "–", { size: 28, family: HEAD, weight: 700, fill: ink, anchor: "end" });
    });
    y += rh;
  }
  body += footer(W, H, pad, `Bar: worse left, better right of average (centre line); grey band = ${c.level}% margin. Blue / red: ${word.toLowerCase()} better or worse than average. Impact: per 60 min; pELO: ELO points per game. Not affiliated with the NHL.`, true);

  const best = c.rows.filter((r) => r.better).slice(0, 3).map((r) => `${r.better === "a" ? c.a.last : c.b.last} ahead on ${lc(r.label)} (${r.better === "a" ? r.a : r.b} vs ${r.better === "a" ? r.b : r.a}).`);
  const parts: CaptionParts = {
    lines: [
      head,
      `pELO: ${c.a.last} ${c.rows[0].a}, ${c.b.last} ${c.rows[0].b}.`,
      ...best,
      `${t.even} of ${t.n} ratings are too close to call.`,
    ],
    must: 2, link: `${SITE}/compare?a=${c.a.id}&b=${c.b.id}`,
    teams: [c.a.team, c.b.team].map((t) => t.split("/").pop()!),
  };
  const names = (rows: Row[]) => rows.map((r) => lc(r.label)).join(", ");
  const not = c.rows.filter((r) => !r.judged);
  const ahead = (side: "a" | "b", last: string) => {
    const w = c.rows.filter((r) => r.better === side);
    return w.length ? ` ${last} is ${strength(c.level as 90).toLowerCase()} better on ${names(w)}.` : "";
  };
  const alt = `${head} Bars show ${c.a.last} and ${c.b.last} against an average skater on each rating.${ahead("a", c.a.last)}${ahead("b", c.b.last)}${not.length ? ` Not compared: ${names(not)}.` : ""}`;
  return { kind: `compare-${c.a.id}-${c.b.id}`, title: `${c.a.last} vs ${c.b.last}`, due: false, why: "On demand", svg: svgOf(W, H, body), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}

