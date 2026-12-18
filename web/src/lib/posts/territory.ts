// "Territory" post: one team's 5v5 zone time (NHL EDGE tracking) for the last few seasons against the whole league. Two panels,
// offensive-zone and defensive-zone share of 5v5 time with the team's skaters on the ice, each season a row: every team as a small
// grey dot, this team as a dark marker with its value and league rank. Describes where a team plays, not why or whether it wins.
// Plain TypeScript: data in, SVG out. Neutral colours only: blue and red keep meaning "clearly better / worse" elsewhere.

import { fullCaption, type Post } from "./cards.ts";
import type { CaptionParts } from "./platforms.ts";
import { C, HEAD, band, chipWidth, coded, footer, header, pct, svg, text } from "./svg.ts";

const SITE = "greyareahockey.com";

export interface TerritorySeason {
  /** "2026-27 so far", "2025-26" */
  label: string;
  oz: number; dz: number; cf: number;
  /** 1 = most offensive-zone time / least defensive-zone time */
  ozRank: number; dzRank: number; n: number;
  /** Every team's offensive- and defensive-zone share that season (the grey dots). */
  league: { oz: number; dz: number }[];
}
export interface TerritoryInput {
  code: string; nickname: string;
  /** Date the current season's figures run to, "Dec 17". */
  through: string;
  /** Newest first. */
  seasons: TerritorySeason[];
  linkCode: string;
}

const W = 1080, H = 1350, PAD = 56, INNER = W - 2 * PAD;
const OZ_AXIS: [number, number] = [0.36, 0.48], DZ_AXIS: [number, number] = [0.33, 0.46];   // the same on every card
const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

export function territoryCard(o: TerritoryInput): Post {
  const now = o.seasons[0];
  let b = header(W, PAD, "Territory") + band(PAD, 118, INNER, o.code, 8);
  const cw = chipWidth(52);
  b += coded(PAD, 196, o.code, { size: 52, home: true });
  b += text(PAD + cw + 22, 196, `${o.nickname} territory`, { family: HEAD, weight: 700, size: 60, max: INNER - cw - 22 });
  b += text(PAD, 242, `5v5 share of time the puck is in each zone. ${now.label}, through ${o.through}.`, { size: 26, fill: C.grey, max: INNER });

  const tiles: [string, string, string][] = [
    [`${pct(now.oz, 1)}`, `offensive zone · ranked ${now.ozRank} of ${now.n}`, C.ink],
    [`${pct(now.dz, 1)}`, `defensive zone · ranked ${now.dzRank} of ${now.n}`, C.ink],
    [`${pct(now.cf, 1)}`, "of 5v5 shot attempts", C.ink],
  ];
  const tw = INNER / 3;
  tiles.forEach((t, i) => { const x = PAD + i * tw; b += text(x, 330, t[0], { family: HEAD, weight: 700, size: 64, fill: t[2] }) + text(x, 364, t[1], { size: 20, fill: C.grey, max: tw - 16 }); });

  const panel = (y0: number, title: string, sub: string, pick: "oz" | "dz", axis: [number, number]) => {
    const x0 = PAD + 150, x1 = W - PAD - 190, X = (v: number) => x0 + ((v - axis[0]) / (axis[1] - axis[0])) * (x1 - x0);
    let s = text(PAD, y0, title, { family: HEAD, weight: 600, size: 30 }) + text(W - PAD, y0, sub, { size: 19, fill: C.grey, anchor: "end" });
    const avg = o.seasons.reduce((a, r) => a + r.league.reduce((q, t) => q + t[pick], 0) / r.league.length, 0) / o.seasons.length;
    const top = y0 + 30, rowH = 62, bottom = top + rowH * o.seasons.length;
    s += `<line x1="${X(avg)}" x2="${X(avg)}" y1="${top - 8}" y2="${bottom - 14}" stroke="${C.grey}" stroke-width="1.5" stroke-dasharray="4 5"/>`
      + text(X(avg), top - 12, "league average", { size: 16, fill: C.grey, anchor: "middle" });
    o.seasons.forEach((r, i) => {
      const cy = top + 26 + i * rowH, v = r[pick], rank = pick === "oz" ? r.ozRank : r.dzRank;
      s += text(PAD, cy + 6, r.label.replace(" so far", "*"), { size: 22, fill: C.text2 });
      s += `<line x1="${x0}" x2="${x1}" y1="${cy}" y2="${cy}" stroke="${C.line}" stroke-width="2"/>`;
      for (const t of r.league) s += `<circle cx="${X(t[pick]).toFixed(1)}" cy="${cy}" r="5" fill="${C.mid}" fill-opacity="0.45"/>`;
      s += `<circle cx="${X(v).toFixed(1)}" cy="${cy}" r="12" fill="${C.ink}" stroke="${C.ice}" stroke-width="3"/>`;
      s += text(W - PAD, cy + 8, `${pct(v, 1)}`, { family: HEAD, weight: 700, size: 30, anchor: "end" }) + text(W - PAD - 92, cy + 7, `${ord(rank)}`, { size: 20, fill: C.grey, anchor: "end" });
    });
    for (const v of [axis[0] + 0.02, (axis[0] + axis[1]) / 2, axis[1] - 0.02]) s += text(X(v), bottom + 8, pct(v, 0), { size: 17, fill: C.grey, anchor: "middle" });
    return s;
  };
  b += panel(440, "Offensive zone", "more time on the attack to the right", "oz", OZ_AXIS);
  b += panel(850, "Defensive zone", "less time defending to the left", "dz", DZ_AXIS);

  const note = `5v5 zone time with the team's skaters on the ice, NHL EDGE tracking, weighted by minutes. Dots: all ${now.n} teams. Rank 1 = most offensive-zone time, least defensive-zone time. * season in progress. Describes where a team plays, not why. Not affiliated with the NHL.`;
  b += footer(W, H, PAD, note, true);

  const parts: CaptionParts = {
    lines: [
      `${o.nickname} territory, ${now.label.replace(" so far", "")} through ${o.through}: ${pct(now.oz, 1)} of 5v5 time in the offensive zone (${ord(now.ozRank)} of ${now.n}), ${pct(now.dz, 1)} in the defensive zone (rank ${now.dzRank}, where 1 is least).`,
      `Zone time tracks shot-attempt share (${pct(now.cf, 1)} for them).`,
      `NHL EDGE tracking, 5v5.`,
    ],
    must: 1, link: `${SITE}/teams/${o.linkCode}`, team: o.code,
  };
  const alt = `${o.nickname} zone time at 5v5 for ${o.seasons.length} seasons against the league: ${pct(now.oz, 1)} offensive zone (${ord(now.ozRank)} of ${now.n}) and ${pct(now.dz, 1)} defensive zone (rank ${now.dzRank}, where 1 is least) this season, with every team shown as a dot.`;
  return { kind: `territory-${o.code}`, title: `${o.nickname} territory`, due: false, why: "On trial", svg: svg(W, H, b), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}
