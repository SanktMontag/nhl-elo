// "Roster make-up" post: how one team's regular skaters split into the seven-role vocabulary of the archetype research,
// as a share of the team's 5v5 minutes by role, against the league average. Describes how a roster is built, not whether
// that wins. Neutral grey only (blue/red are reserved for clearly better/worse elsewhere). Pure: data in, SVG out.

import { fullCaption, type Post } from "./cards.ts";
import type { CaptionParts } from "./platforms.ts";
import { C, HEAD, band, chipWidth, coded, footer, header, pct, svg, text } from "./svg.ts";

const SITE = "greyareahockey.com";
export interface RoleLine { role: string; share: number; league: number; names: string[] }
export interface RoleMixInput {
  code: string; nickname: string; season: string; through: string; linkCode: string;
  F: RoleLine[]; D: RoleLine[]; players: number;
}
const W = 1080, H = 1350, PAD = 56, INNER = W - 2 * PAD;

export function roleMixCard(o: RoleMixInput): Post {
  let b = header(W, PAD, "Roster make-up") + band(PAD, 118, INNER, o.code, 8);
  const cw = chipWidth(52);
  b += coded(PAD, 196, o.code, { size: 52, home: true });
  b += text(PAD + cw + 22, 196, `${o.nickname} roster make-up`, { family: HEAD, weight: 700, size: 60, max: INNER - cw - 22 });
  b += text(PAD, 242, `Share of 5v5 ice time by best-fit role, ${o.season}, through ${o.through}. ${o.players} regular skaters.`, { size: 26, fill: C.grey, max: INNER });

  const all = [...o.F, ...o.D], top = Math.max(0.01, ...all.map((r) => Math.max(r.share, r.league)));
  const x0 = PAD + 330, x1 = W - PAD - 110, X = (v: number) => x0 + (v / top) * (x1 - x0);
  let y = 300;
  const group = (title: string, rows: RoleLine[]) => {
    b += text(PAD, y, title, { family: HEAD, weight: 600, size: 30 });
    b += text(W - PAD, y, "bar: this team · tick: league average", { size: 18, fill: C.grey, anchor: "end" });
    y += 22;
    for (const r of rows) {
      y += 30;
      b += text(PAD, y + 8, r.role, { size: 25, weight: 500, max: 300 });
      b += `<rect x="${x0}" y="${y - 12}" width="${(x1 - x0).toFixed(1)}" height="26" rx="4" fill="${C.zone}" opacity="0.25"/>`
        + `<rect x="${x0}" y="${y - 10}" width="${Math.max(2, X(r.share) - x0).toFixed(1)}" height="22" rx="4" fill="${C.greyMark}"/>`
        + `<line x1="${X(r.league).toFixed(1)}" x2="${X(r.league).toFixed(1)}" y1="${y - 14}" y2="${y + 13}" stroke="${C.ink}" stroke-width="2.5"/>`;
      b += text(W - PAD, y + 9, pct(r.share, 0), { family: HEAD, weight: 700, size: 30, anchor: "end" });
      y += 24;
      b += text(x0, y + 4, r.names.length ? r.names.join(", ") : "none among regulars", { size: 18, fill: C.grey, max: INNER - 330 });
      y += 14;
    }
    y += 34;
  };
  group("Forwards", o.F);
  group("Defence", o.D);

  const note = `Roles are best-fit labels from a statistical grouping of how skaters are used, not ratings; about one in three change next season. Regular skaters only. Describes how a roster is built, not whether that wins. Not affiliated with the NHL.`;
  b += footer(W, H, PAD, note, true);

  const big = (rows: RoleLine[]) => [...rows].sort((a, c) => (c.share - c.league) - (a.share - a.league))[0];
  const f = big(o.F), d = big(o.D);
  const parts: CaptionParts = {
    lines: [
      `${o.nickname} roster make-up, ${o.season} through ${o.through}: ${pct(f.share, 0)} of forward 5v5 time goes to ${f.role.toLowerCase()}s (league average ${pct(f.league, 0)}), ${pct(d.share, 0)} of defence time to ${d.role.toLowerCase()}s (${pct(d.league, 0)}).`,
      `Roles are best-fit labels from a statistical grouping, not ratings.`,
    ],
    must: 1, link: `${SITE}/teams/${o.linkCode}`, team: o.code,
  };
  const alt = `${o.nickname} 5v5 ice time by best-fit role for forwards and defence, as bars against the league average, with the players in each role named.`;
  return { kind: `role-mix-${o.code}`, title: `${o.nickname} roster make-up`, due: false, why: "On trial", svg: svg(W, H, b), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}
