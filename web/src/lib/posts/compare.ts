// "Player comparison" post: two skaters, the post version of /compare. The ratings where one is clearly better come first
// as large cards, the ones too close to call follow as compact rows; each has one bar pointing to the better player,
// over a grey band for the margin of the gap. Uses the same metrics, gap rules and wording as the Compare page
// (lib/skaters.ts), so the card never disagrees with the site.

import { posLabel } from "../position.ts";
import type { PlayerInfo } from "../../data.ts";
import { strength, z } from "../confidence.ts";
import { skaterPelo } from "../pelo.ts";
import { formatValue, gap, metric, percentiles, posGroup, verdictOf, type Skater, type Verdict } from "../skaters.ts";
import { fullCaption, type Post } from "./cards.ts";
import type { CaptionParts } from "./platforms.ts";
import { band, C, footer, HEAD, header, para, svg as svgOf, text, width } from "./svg.ts";

const SITE = "greyareahockey.com";
export const COMPARE_KEYS = ["pelo", "ev_net", "ev_off", "ev_def", "pp", "pk", "fin"];
const lc = (s: string) => (s === "pELO" || s.includes("Impact") ? s : s.toLowerCase());
const NAMES: Record<string, string> = { pelo: "pELO", ev_net: "5v5 Impact", ev_off: "Off Impact", ev_def: "Def Impact", pp: "PP Impact", pk: "PK Impact", fin: "Finishing" };

export interface Side { id: number; name: string; last: string; team: string; pos: string; age: number | null; gp: number; toiGp: string; pelo: number | null; peloRange: number | null }
export interface Row {
  key: string; label: string; a: string; b: string; pa: number | null; pb: number | null; va: Verdict; vb: Verdict;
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
      u: judged && Number.isFinite(g!.margin) ? Math.max(-3, Math.min(3, -(m.better === "lower" ? -g!.diff : g!.diff) / g!.margin || 0)) : null,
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

const rect = (x: number, y: number, w: number, h: number, fill: string, rx: number, extra = "") =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" ${extra}/>`;
const rule = (x1: number, y1: number, x2: number, y2: number, stroke: string) =>
  `<line x1="${x1}" x2="${x2}" y1="${y1}" y2="${y2}" stroke="${stroke}" stroke-width="2"/>`;

/** One gap bar: grey band = the margin, the bar points to the better player and is blue once it clears the band. */
function gapBar(cx: number, cy: number, half: number, bh: number, r: Row) {
  const k = half / 3;
  let out = rect(cx - k, cy - bh, 2 * k, 2 * bh, C.zone, 5, 'opacity="0.55"');
  if (r.u != null) {
    const len = Math.max(2, Math.abs(r.u) * k);
    out += rect(r.u < 0 ? cx - len : cx, cy - bh / 2, len, bh, r.better ? C.blue : C.greyMark, 3);
  }
  return out + rule(cx, cy - bh - 6, cx, cy + bh + 6, C.mid);
}

export function compareCard(c: Comparison): Post {
  const W = 1080, H = 1350, pad = 56, full = W - 2 * pad;
  const head = headline(c), t = c.tally;
  const word = strength(c.level as 90);
  let body = header(W, pad, `${c.a.last} vs ${c.b.last} · ${c.season} through ${c.through}`)
    + band(pad, pad + 40, full / 2 - 3, c.a.team.split("/")[0]) + band(pad + full / 2 + 3, pad + 40, full / 2 - 3, c.b.team.split("/")[0]);
  const h = para(pad, 166, head, { size: 46, lh: 54, family: HEAD, weight: 700, max: full, lines: 2 });
  body += h.svg;
  const top = h.end + 70;
  for (const { s, x, anchor } of [{ s: c.a, x: pad, anchor: "start" as const }, { s: c.b, x: W - pad, anchor: "end" as const }]) {
    body += text(x, top, s.last, { size: 58, family: HEAD, weight: 700, anchor, max: full / 2 - 20 })
      + text(x, top + 36, `${s.team} · ${posLabel(s.pos)}${s.age != null ? ` · age ${s.age}` : ""} · ${s.gp} GP · ${s.toiGp} a game`, { size: 19, fill: C.grey, anchor, max: full / 2 - 16 });
  }
  body += text(W / 2, top + 80, "Impact is adjusted for linemates and opponents", { size: 18, fill: C.grey, anchor: "middle" })
    + text(W / 2, top + 106, `the bar points to the better player · past the grey band = ${word.toLowerCase()} better`, { size: 18, fill: C.grey, anchor: "middle" });

  const clear = c.rows.filter((r) => r.better).sort((x, y) => Math.abs(y.u ?? 3) - Math.abs(x.u ?? 3));
  // with nothing clear, pELO's bar moves up into the summary panel, so it isn't listed twice
  const lead = clear.length ? null : c.rows[0];
  const rest = c.rows.filter((r) => !r.better && r !== lead).sort((x, y) => Number(y.judged) - Number(x.judged));
  const skipped = rest.filter((r) => !r.judged).length;
  const bottom = H - pad - 46;   // above the footer
  let y = top + 154;

  /** The winner's value sits in a blue pill. `edge` is the outer side of the pill. */
  const value = (edge: number, cy: number, s: string, left: boolean, win: boolean, size: number) => {
    const w = Math.max(width(s, size, HEAD, 700) + 40, size * 3.3), x = left ? edge : edge - w;
    return (win ? rect(x, cy - size * 0.78, w, size * 1.56, C.blue, 10) : "")
      + text(x + w / 2, cy + size * 0.35, s, { size, family: HEAD, weight: 700, fill: win ? C.white : C.grey, anchor: "middle", max: w - 12 });
  };

  if (clear.length) {
    body += text(pad, y, `${word.toUpperCase()} BETTER · ${clear.length}`, { size: 20, weight: 700, fill: C.blue });
    y += 18;
    const restH = rest.length ? 42 + rest.length * Math.min(64, 300 / rest.length) : 0;
    const ch = Math.min(158, Math.floor((bottom - y - restH) / clear.length) - 14), k = ch / 158;
    for (const r of clear) {
      body += rect(pad, y, full, ch, C.white, 16, `stroke="${C.blue}" stroke-opacity="0.35" stroke-width="2"`)
        + text(W / 2, y + Math.max(30, 46 * k), r.label, { size: Math.max(22, 32 * k), family: HEAD, weight: 700, anchor: "middle" })
        + value(pad + 22, y + ch / 2, r.a, true, r.better === "a", Math.max(30, 56 * k))
        + value(W - pad - 22, y + ch / 2, r.b, false, r.better === "b", Math.max(30, 56 * k))
        + gapBar(W / 2, y + ch * 0.66, 255, Math.max(14, 26 * k), r);
      y += ch + 14;
    }
    y += 24;
  } else {
    // nothing clear: the one-number summary with its range, so "too close to call" still shows how close
    body += rect(pad, y - 20, full, 250, C.white, 16, `stroke="${C.zone}" stroke-width="2"`)
      + text(W / 2, y + 22, t.n ? "NOTHING CLEAR YET" : "NOTHING TO COMPARE YET", { size: 20, weight: 700, fill: C.grey, anchor: "middle" })
      + text(W / 2, y + 66, "pELO", { size: 34, family: HEAD, weight: 700, anchor: "middle" })
      + text(W / 2, y + 98, "ELO points per game", { size: 19, fill: C.grey, anchor: "middle" })
      + (lead?.judged ? gapBar(W / 2, y + 156, 180, 18, lead) : "");
    for (const { s, x, anchor } of [{ s: c.a, x: pad + 44, anchor: "start" as const }, { s: c.b, x: W - pad - 44, anchor: "end" as const }]) {
      const v = s.pelo == null ? "–" : `${Math.round(s.pelo) < 0 ? "−" : "+"}${Math.abs(Math.round(s.pelo))}`;
      body += text(x, y + 150, v, { size: 130, family: HEAD, weight: 700, fill: C.grey, anchor })
        + text(x, y + 196, s.peloRange == null ? "" : `±${s.peloRange.toFixed(0)} ELO`, { size: 24, fill: C.grey, anchor });
    }
    y += 270;
  }

  if (rest.length) {
    const even = rest.length - skipped;
    body += text(pad, y, `${lead ? "ALSO " : ""}TOO CLOSE TO CALL · ${even}${skipped ? ` · NOT COMPARED · ${skipped}` : ""}`, { size: 20, weight: 700, fill: C.grey });
    y += 14;
    const rh = Math.min(clear.length ? 64 : 84, Math.floor((bottom - y) / rest.length));
    for (const r of rest) {
      const mid = y + rh / 2;
      body += rule(pad, y, W - pad, y, C.line)
        + text(pad, mid + 9, r.a, { size: r.a === "too few min" ? 20 : 28, family: HEAD, weight: 700, fill: C.grey })
        + text(pad + 150, mid + 8, r.label, { size: 22, weight: 600, fill: C.text2 })
        + (r.judged ? gapBar(W / 2 + 80, mid, 255, 12, r) : text(W / 2 + 80, mid + 7, r.a === "too few min" || r.b === "too few min" ? "not enough minutes" : "not compared", { size: 18, fill: C.grey, anchor: "middle" }))
        + text(W - pad, mid + 9, r.b, { size: r.b === "too few min" ? 20 : 28, family: HEAD, weight: 700, fill: C.grey, anchor: "end" });
      y += rh;
    }
  }
  body += footer(W, H, pad, `Bar length: the gap between the two, measured against its own margin (${c.level}%). Impact: per 60 minutes against an average skater; pELO: ELO points per game. Not affiliated with the NHL.`, true);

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
  const compared = c.rows.filter((r) => r.judged), not = c.rows.filter((r) => !r.judged);
  const alt = `${head}${compared.length ? ` Bars pointing to the better player of ${c.a.last} and ${c.b.last}: ${names(compared)}. Gaps bigger than the margin are listed first, in blue.` : ""}${not.length ? ` Not compared: ${names(not)}.` : ""}`;
  return { kind: `compare-${c.a.id}-${c.b.id}`, title: `${c.a.last} vs ${c.b.last}`, due: false, why: "On demand", svg: svgOf(W, H, body), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}

