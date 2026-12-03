// "Player card" post: one skater's season in one picture, the single-player version of the comparison card. One takeaway
// (how many ratings are clearly above or below average), pELO as the hero number, then each rating as a percentile bar.
// Same metrics, verdict rules and wording as the Player page (lib/skaters.ts), so the card never disagrees with the site.

import type { PlayerInfo } from "../../data.ts";
import { strength, z } from "../confidence.ts";
import { skaterPelo } from "../pelo.ts";
import { formatValue, metric, ordinal, percentiles, posGroup, verdictOf, type Skater, type Verdict } from "../skaters.ts";
import { fullCaption, type Post } from "./cards.ts";
import { COMPARE_KEYS } from "./compare.ts";
import type { CaptionParts } from "./platforms.ts";
import { band, C, footer, HEAD, header, para, svg as svgOf, text } from "./svg.ts";

const SITE = "greyareahockey.com";
const NAMES: Record<string, string> = { pelo: "pELO", ev_net: "5v5 net", ev_off: "5v5 offence", ev_def: "5v5 defence", pp: "Power play", pk: "Penalty kill", fin: "Finishing" };

export interface PlayerRow { key: string; label: string; value: string; pct: number | null; verdict: Verdict }
export interface PlayerCardData {
  id: number; name: string; last: string; team: string; pos: string; age: number | null; gp: number; toiGp: string;
  pelo: number | null; peloRange: number | null; peloVerdict: Verdict; rows: PlayerRow[]; level: number; minToi: number;
  season: string; through: string; good: number; bad: number; n: number;
}

const mmss = (min: number) => `${Math.floor(min)}:${String(Math.round((min % 1) * 60)).padStart(2, "0")}`;
const ageOn = (birth: string | null | undefined, on: string) => {
  if (!birth) return null;
  const b = new Date(birth), d = new Date(on);
  let a = d.getFullYear() - b.getFullYear();
  if (d < new Date(d.getFullYear(), b.getMonth(), b.getDate())) a -= 1;
  return a;
};

export function playerCardData(o: { league: Skater[]; id: number; minToi: number; info: Map<number, PlayerInfo>; asOf: string; season: string; through: string; level: number }): PlayerCardData | null {
  const P = o.league.find((r) => r.player_id === o.id);
  if (!P) return null;
  const pct = percentiles(o.league, o.minToi, undefined, new Set([P.player_id]));
  const sp = skaterPelo(P, P.rating);
  let good = 0, bad = 0, n = 0;
  const rows: PlayerRow[] = COMPARE_KEYS.map((k) => {
    const m = metric(k)!, verdict = verdictOf(m, P);
    if (verdict !== "none") { n += 1; if (verdict === "good") good += 1; else if (verdict === "bad") bad += 1; }
    return { key: k, label: NAMES[k] ?? m.label, value: m.tooFew?.(P) ? "too few min" : formatValue(m, m.get(P)), pct: m.tooFew?.(P) ? null : pct.get(P.player_id)?.[k] ?? null, verdict };
  });
  return {
    id: P.player_id, name: P.name, last: P.name.split(" ").slice(1).join(" ") || P.name, team: String(P.teams), pos: P.pos,
    age: ageOn(o.info.get(P.player_id)?.birth_date, o.asOf), gp: P.gp, toiGp: mmss(P.toi / P.gp),
    pelo: sp?.pelo ?? null, peloRange: sp?.se == null ? null : z() * sp.se, peloVerdict: rows[0].verdict, rows,
    level: o.level, minToi: o.minToi, season: o.season, through: o.through, good, bad, n,
  };
}

export function playerHeadline(d: PlayerCardData): string {
  const s = strength(d.level as 90).toLowerCase();
  if (d.n === 0) return `${d.last}: not enough minutes to rate yet.`;
  if (d.good === 0 && d.bad === 0) return `${d.last} is about average on every rating we can judge.`;
  if (d.bad === 0) return `${d.last} is ${s} above average on ${d.good} of ${d.n} ratings.`;
  if (d.good === 0) return `${d.last} is ${s} below average on ${d.bad} of ${d.n} ratings.`;
  return `${d.last} is ${s} above average on ${d.good} ratings and below on ${d.bad}.`;
}

const lc = (s: string) => (s === "pELO" ? s : s.toLowerCase());
const col = (v: Verdict) => (v === "good" ? C.blue : v === "bad" ? C.red : C.greyMark);
const sgn = (v: number | null) => (v == null ? "–" : `${v < 0 ? "−" : "+"}${Math.abs(Math.round(v))}`);

export function playerCard(d: PlayerCardData): Post {
  const W = 1080, H = 1350, pad = 56, full = W - 2 * pad;
  const head = playerHeadline(d);
  const h = para(pad, 160, head, { size: 46, lh: 54, family: HEAD, weight: 700, max: full, lines: 2 });
  let body = header(W, pad, `${d.name} · ${d.season} through ${d.through}`) + band(pad, pad + 40, 200, d.team.split("/")[0]) + h.svg;

  const top = h.end + 52;
  body += text(pad, top + 52, d.last, { size: 84, family: HEAD, weight: 700, max: full - 330 })
    + text(pad, top + 92, `${d.team} · ${d.pos}${d.age != null ? ` · age ${d.age}` : ""}`, { size: 25, fill: C.grey })
    + text(pad, top + 124, `${d.gp} GP · ${d.toiGp} a game`, { size: 22, fill: C.grey });
  // hero: pELO, the one-number summary, with its range; coloured only when the range clears average
  body += text(W - pad, top + 100, sgn(d.pelo), { size: 150, family: HEAD, weight: 700, fill: col(d.peloVerdict), anchor: "end" })
    + text(W - pad, top + 138, d.peloRange == null ? "pELO" : `pELO · ±${d.peloRange.toFixed(0)} ELO per game`, { size: 22, fill: C.grey, anchor: "end" });

  // ratings as percentile bars: longer = better rank; the tick marks the 50th percentile
  let y = top + 176;
  const rowH = Math.min(112, Math.floor((H - pad - 70 - y) / d.rows.length)), labelW = 250, valW = 190, bx = pad + labelW, bw = full - labelW - valW;
  for (const r of d.rows) {
    const mid = y + rowH / 2;
    body += text(pad, mid + 8, r.label, { size: 28, family: HEAD, weight: 600, fill: C.ink, max: labelW - 14 })
      + `<rect x="${bx}" y="${mid - 13}" width="${bw}" height="26" rx="6" fill="${C.zone}" opacity="0.6"/>`;
    if (r.pct != null) body += `<rect x="${bx}" y="${mid - 13}" width="${Math.max(8, (r.pct / 100) * bw)}" height="26" rx="6" fill="${col(r.verdict)}"/>`;
    body += `<rect x="${bx + bw / 2 - 1.5}" y="${mid - 20}" width="3" height="40" fill="${C.ink}" opacity="0.55"/>`
      + text(W - pad, mid + 2, r.value, { size: r.value === "too few min" ? 20 : 32, family: HEAD, weight: 700, fill: r.pct == null ? C.grey : col(r.verdict), anchor: "end" })
      + (r.pct != null ? text(W - pad, mid + 28, `${ordinal(r.pct)} percentile`, { size: 16, fill: C.grey, anchor: "end" }) : "");
    y += rowH;
  }
  const group = posGroup(d.pos) === "D" ? "defencemen" : "forwards";
  body += footer(W, H, pad, `Bar length = rank among ${group} with ${d.minToi}+ minutes; the tick is the 50th percentile. Blue / red = clearly above / below average at ${d.level}%, grey = can't tell.`);

  const strong = d.rows.filter((r) => r.verdict === "good").slice(0, 3).map((r) => `Clearly above average on ${lc(r.label)} (${r.value}).`);
  const weak = d.rows.filter((r) => r.verdict === "bad").slice(0, 2).map((r) => `Below average on ${lc(r.label)} (${r.value}).`);
  const parts: CaptionParts = {
    lines: [head, `pELO ${d.rows[0].value}${d.peloRange == null ? "" : ` (±${d.peloRange.toFixed(0)})`}, ${d.gp} GP.`, ...strong, ...weak, `${d.n - d.good - d.bad} of ${d.n} ratings are too close to call.`],
    must: 2, link: `${SITE}/player/${d.id}`,
  };
  const alt = `${head} Percentile bars for ${d.rows.map((r) => r.label.toLowerCase()).join(", ")}, coloured where the rating clearly differs from average.`;
  return { kind: `player-${d.id}`, title: d.name, due: false, why: "On demand", svg: svgOf(W, H, body), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}
