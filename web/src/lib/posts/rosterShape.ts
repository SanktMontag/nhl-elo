// "Roster shape" post: one team's expected lineup for a game as a distribution. A violin of the lineup's 5v5 Impact (xG per 60 a
// skater adds vs an average skater), weighted by ice time, against the whole league's; where the typical 1st-4th line forwards
// and 1st-3rd pair defencemen sit; and the biggest, weakest and missing pieces. It answers "is this lineup a few stars, mostly
// average, or mostly below?" without a table of tiny season numbers. Plain TypeScript: data in, SVG out.
//
// Colour follows the site's rule: a player is blue or red only where the evidence leans that way (z beyond 1, solid beyond 1.64),
// and the bar in the table is coloured only where it clears the grey band (±1.645 standard errors, "an average skater").

import type { Lines } from "./lines.ts";
import { fullCaption, type Post } from "./cards.ts";
import type { CaptionParts } from "./platforms.ts";
import { C, HEAD, band, chipWidth, coded, footer, header, signed, svg, text } from "./svg.ts";

const SITE = "greyareahockey.com";
const lastName = (n: string) => n.split(" ").slice(1).join(" ") || n;

export interface ShapePlayer {
  id: number; name: string; pos: string;
  /** 5v5 Impact, xG per 60 vs an average skater, and its standard error. */
  v: number; se: number;
  /** Season 5v5 minutes and games played (their ratio is his typical 5v5 minutes per game). */
  minutes: number; gp: number;
}
export interface ShapeOut { player: ShapePlayer; status: "injured" | "out" | "off roster" | "scratch" | "day-to-day" }
export interface LineTiers { F: number[]; D: number[] }

export interface RosterShapeInput {
  code: string; nickname: string;
  /** e.g. "Seattle at Pittsburgh · Fri Dec 18, 7:00 ET" */
  when: string;
  /** Date the season figures run to, "Dec 17". */
  through: string;
  /** Date the expected lineup was made, "Dec 18". */
  madeOn: string;
  /** Rated skaters expected to dress. */
  players: ShapePlayer[];
  /** Expected to dress but with no rating yet (last names), and day-to-day players counted in. */
  unrated: string[]; dayToDay: string[];
  /** Rated players who are out, as the preview sees it. */
  out: ShapeOut[];
  /** Lines and pairs, and where they came from. */
  lines: Lines; linesFrom: "published" | "morning" | "shifts" | "none";
  /** Every rated skater in the league with enough ice time (the grey outline). */
  league: ShapePlayer[];
  /** Typical Impact of a league 1st-4th line forward and 1st-3rd pair defenceman; null leaves the marker rows out. */
  tiers: LineTiers | null;
  /** Dashed lines mark ±1.645 of these (a typical standard error). */
  noise: number;
  /** For the caption link and tags. */
  linkCode: string;
}

const W = 1080, H = 1350, PAD = 56, INNER = W - 2 * PAD;
const LO = -0.5, HI = 0.6, BW = 0.05;   // axis range and the smoothing width of the violin (xG per 60)
const XS = Array.from({ length: Math.round((HI - LO) * 100) + 1 }, (_, i) => LO + i * 0.01);
const HS = 78 / 4.4;   // the same height scale on every card, so a lopsided league-wide shape can't be hidden by rescaling

const typical = (p: ShapePlayer) => p.minutes / Math.max(p.gp, 1);
const perGame = (p: ShapePlayer) => (p.v * typical(p)) / 60;
const z = (p: ShapePlayer) => p.v / p.se;

/** Weighted kernel density of Impact over XS. */
function density(ps: ShapePlayer[], w: (p: ShapePlayer) => number): number[] {
  const total = ps.reduce((a, p) => a + w(p), 0);
  return XS.map((x) => ps.reduce((a, p) => a + (w(p) / total) * Math.exp(-0.5 * ((x - p.v) / BW) ** 2) / (BW * Math.sqrt(2 * Math.PI)), 0));
}

interface Role { r: string; grp: string }
/** Role (C, W, F = forward whose position is unclear, D) and group ("line 2", "pair 1") of each player. */
function roles(lines: Lines, players: ShapePlayer[]): Map<number, Role> {
  const m = new Map<number, Role>();
  lines.lines.forEach((l, i) => l.ids.forEach((id) => m.set(id, { grp: `line ${i + 1}`, r: id === l.c ? "C" : l.c != null ? "W" : "F" })));
  lines.pairs.forEach((p, i) => p.ids.forEach((id) => m.set(id, { grp: `pair ${i + 1}`, r: "D" })));
  for (const p of players) if (!m.has(p.id)) m.set(p.id, { grp: p.pos === "D" ? "pair ?" : "line ?", r: p.pos === "D" ? "D" : "F" });
  return m;
}

const colourOf = (v: number) => (v > 1 ? C.blue : v < -1 ? C.red : C.greyMark);
const opacityOf = (v: number) => (Math.abs(v) > 1.64 ? 1 : Math.abs(v) > 1 ? 0.5 : 0.85);

export function rosterShapeCard(o: RosterShapeInput): Post {
  const ps = o.players;
  const X = (v: number) => PAD + ((v - LO) / (HI - LO)) * INNER;
  const role = o.linesFrom === "none" ? new Map<number, Role>() : roles(o.lines, ps);   // "none": the site, which has no shift charts
  const total = ps.reduce((a, p) => a + typical(p), 0);
  const xg = ps.reduce((a, p) => a + perGame(p), 0);
  const up = ps.filter((p) => z(p) > 1).reduce((a, p) => a + typical(p), 0) / total;
  const dn = ps.filter((p) => z(p) < -1).reduce((a, p) => a + typical(p), 0) / total;

  let b = header(W, PAD, "Roster shape") + band(PAD, 118, INNER, o.code, 8);
  const cw = chipWidth(52);
  b += coded(PAD, 196, o.code, { size: 52, home: true });
  b += text(PAD + cw + 22, 196, `${o.nickname} expected lineup`, { family: HEAD, weight: 700, size: 60, max: INNER - cw - 22 });
  b += text(PAD, 242, o.when, { size: 28, fill: C.grey });
  b += text(PAD, 288, `5v5 Impact: xG per 60 a skater adds vs an average skater, adjusted for linemates, opponents and usage. Season to ${o.through}.`, { size: 22, max: INNER - 8, fill: C.text2 });
  const tiles: [string, string, string][] = [
    [signed(xg, 2), "xG per game vs average lineup (5v5)", xg >= 0 ? C.blue : C.red],
    [`${Math.round(up * 100)}%`, "of ice time on players who lean above", C.blue],
    [`${Math.round(dn * 100)}%`, "of ice time on players who lean below", C.red],
  ];
  const tw = INNER / 3;
  tiles.forEach((t, i) => { const x = PAD + i * tw; b += text(x, 356, t[0], { family: HEAD, weight: 700, size: 60, fill: t[2] }) + text(x, 388, t[1], { size: 20, fill: C.grey, max: tw - 20 }); });

  // the violin
  const cy = 530;
  b += text(PAD, 440, `The ${ps.length} rated skaters expected to dress, weighted by 5v5 ice time`, { family: HEAD, weight: 600, size: 28, max: 740 });
  const pts = (k: number[], s: number) => XS.map((x, i) => `${X(x).toFixed(1)} ${(cy + s * k[i] * HS).toFixed(1)}`);
  const mine = density(ps, typical), lg = density(o.league, (p) => p.minutes), path = (a: string[]) => "M" + a.join("L");
  b += `<path d="${path(pts(lg, -1))}" fill="none" stroke="${C.mid}" stroke-width="2"/><path d="${path(pts(lg, 1))}" fill="none" stroke="${C.mid}" stroke-width="2"/>`;
  b += `<path d="${path(pts(mine, -1))}L${pts(mine, 1).reverse().join("L")}Z" fill="${C.blue}" fill-opacity="0.22" stroke="${C.blue}" stroke-width="3" stroke-linejoin="round"/>`;
  b += `<line x1="${X(0)}" x2="${X(0)}" y1="${cy - 84}" y2="${cy + 100}" stroke="${C.grey}" stroke-width="2" stroke-dasharray="8 6"/>`;
  const band95 = 1.645 * o.noise;
  for (const v of [-band95, band95]) b += `<line x1="${X(v)}" x2="${X(v)}" y1="${cy - 84}" y2="${cy + 100}" stroke="${C.grey}" stroke-width="1.5" stroke-dasharray="3 5"/>`;
  b += text(X(-band95) - 6, cy - 36, "below avg skater", { size: 16, fill: C.grey, anchor: "end" }) + text(X(band95) + 6, cy - 60, "above avg skater", { size: 16, fill: C.grey });
  for (const v of [-0.4, -0.2, 0, 0.2, 0.4]) b += text(X(v), cy + 138, v === 0 ? "0 = average skater" : (v < 0 ? "−" : "+") + Math.abs(v).toFixed(1), { size: 20, fill: C.grey, anchor: "middle" });

  // typical 1st-4th liner / 1st-3rd pair
  if (o.tiers) {
    const y0 = cy + 176;
    const marker = (x: number, y: number, n: number, diamond = false) =>
      (diamond
        ? `<polygon points="${x.toFixed(1)},${y - 12.5} ${(x + 12.5).toFixed(1)},${y} ${x.toFixed(1)},${y + 12.5} ${(x - 12.5).toFixed(1)},${y}" fill="${C.white}" stroke="${C.ink}" stroke-opacity="0.55" stroke-width="1.5"/>`
        : `<circle cx="${x.toFixed(1)}" cy="${y}" r="8.5" fill="${C.white}" stroke="${C.ink}" stroke-opacity="0.55" stroke-width="1.5"/>`)
      + text(x, y + 4.5, String(n), { family: HEAD, weight: 700, size: 12, anchor: "middle" });
    b += `<line x1="${PAD}" x2="${W - PAD}" y1="${y0 - 16}" y2="${y0 - 16}" stroke="${C.line}"/>`;
    b += text(PAD, y0 + 6, "League typical forward, by line (1 = top)", { size: 19, fill: C.text2 }) + text(PAD, y0 + 58, "League typical defenceman, by pair (1 = top)", { size: 19, fill: C.text2 });
    o.tiers.F.forEach((v, i) => { b += marker(X(v), y0 + 1 + (i === 2 ? 16 : 0), i + 1); });   // line 3 drops a little so it doesn't sit on line 4
    o.tiers.D.forEach((v, i) => { b += marker(X(v), y0 + 52, i + 1, true); });
  }

  const lo = ps.reduce((a, p) => (p.v < a.v ? p : a)), hi = ps.reduce((a, p) => (p.v > a.v ? p : a));
  const label = (p: ShapePlayer, anchor: "start" | "end") => {
    b += `<line x1="${X(p.v)}" x2="${X(p.v)}" y1="${cy + 10}" y2="${cy + 94}" stroke="${C.ink}" stroke-opacity="0.35"/>`
      + text(X(p.v) + (anchor === "start" ? -4 : 4), cy + 112, lastName(p.name), { size: 20, weight: 600, anchor });
  };
  label(lo, "start"); label(hi, "end");
  for (const p of ps) {
    const x = X(p.v).toFixed(1), d = p.pos === "D", y = cy + (d ? 11 : -11);
    const f = `fill="${colourOf(z(p))}" fill-opacity="${opacityOf(z(p))}" stroke="${C.ice}" stroke-width="2"`;
    b += d ? `<polygon points="${x},${y - 10} ${+x + 10},${y} ${x},${y + 10} ${+x - 10},${y}" ${f}/>` : `<circle cx="${x}" cy="${y}" r="8" ${f}/>`;
  }
  b += `<circle cx="${PAD + 8}" cy="${cy - 70}" r="7" fill="${C.greyMark}" stroke="${C.ice}" stroke-width="2"/>` + text(PAD + 22, cy - 64, "forward", { size: 18, fill: C.text2 })
    + `<polygon points="${PAD + 108},${cy - 80} ${PAD + 118},${cy - 70} ${PAD + 108},${cy - 60} ${PAD + 98},${cy - 70}" fill="${C.greyMark}" stroke="${C.ice}" stroke-width="2"/>` + text(PAD + 126, cy - 64, "defenceman", { size: 18, fill: C.text2 });
  b += text(W - PAD, 440, "grey outline: all NHL skaters", { size: 19, fill: C.grey, anchor: "end" });

  // who is in and out
  const ranked = [...ps].sort((a, c) => perGame(c) - perGame(a));
  const outs = o.out.filter((x) => x.status !== "day-to-day").sort((a, c) => perGame(c.player) - perGame(a.player)).slice(0, 3);
  const sections: { title: string; rows: { p: ShapePlayer; tag?: string }[]; isOut: boolean }[] = [
    { title: "Biggest pieces in", rows: ranked.slice(0, 3).map((p) => ({ p })), isOut: false },
    { title: "Weakest pieces in", rows: ranked.slice(-3).sort((a, c) => perGame(a) - perGame(c)).map((p) => ({ p })), isOut: false },
    { title: "Out, highest rated first", rows: outs.map((x) => ({ p: x.player, tag: x.status === "injured" ? "injured" : "out" })), isOut: true },
  ];
  let y = 808;
  const bx0 = 470, bw = 400, BX = (v: number) => bx0 + ((v - LO) / (HI - LO)) * bw;
  b += text(PAD, y, "Who is in and out", { family: HEAD, weight: 600, size: 28 });
  b += text(W - PAD, y, "xG per game", { size: 19, fill: C.grey, anchor: "end" });
  b += text(bx0 + bw / 2, y, "grey band: range of an average skater", { size: 17, fill: C.grey, anchor: "middle" });
  y += 12;
  for (const sec of sections) {
    if (!sec.rows.length) continue;
    y += 27;
    b += text(PAD, y, sec.title.toUpperCase(), { family: HEAD, weight: 600, size: 17, fill: C.grey });
    for (const { p, tag } of sec.rows) {
      y += 36;
      const half = 1.645 * p.se, m = sec.isOut ? 0.45 : 1, clear = Math.abs(p.v) > half;
      const r = role.get(p.id);
      b += text(PAD, y, p.name, { size: 25, weight: 500, max: 250, fill: sec.isOut ? C.grey : C.ink })
        + text(PAD + 262, y, sec.isOut ? `${p.pos} · ${tag}` : (r ? `${r.r} · ${r.grp}` : p.pos), { size: 18, fill: C.grey });
      b += `<rect x="${BX(-half)}" y="${y - 20}" width="${BX(half) - BX(-half)}" height="22" rx="4" fill="${C.zone}" opacity="${0.55 * m}"/><line x1="${BX(0)}" x2="${BX(0)}" y1="${y - 24}" y2="${y + 4}" stroke="${C.mid}" stroke-width="1.5"/>`;
      b += `<rect x="${Math.min(BX(0), BX(p.v))}" y="${y - 15}" width="${Math.abs(BX(p.v) - BX(0))}" height="12" rx="3" fill="${clear ? (p.v > 0 ? C.blue : C.red) : C.greyMark}" opacity="${m}"/>`;
      b += text(W - PAD, y, sec.isOut ? `(${signed(perGame(p), 2)})` : signed(perGame(p), 2),
        { family: HEAD, weight: 700, size: 28, anchor: "end", fill: sec.isOut ? C.grey : clear ? (p.v > 0 ? C.blue : C.red) : C.ink });
    }
  }
  const linesNote = o.linesFrom === "none"
    ? "Lines and pairs are on the post version."
    : o.linesFrom === "morning"
    ? "Lines and pairs: morning skate reports for this game."
    : o.linesFrom === "published"
    ? "Lines and pairs: the team's published lineup."
    : "Lines and pairs: as used in the last game (shared ice time, first shifts); C = clear faceoff taker over recent games, F = unclear.";
  const note = `Expected lineup (last game minus those out, plus call-ups), ${o.madeOn}, not confirmed.`
    + (o.dayToDay.length ? ` Day-to-day, counted in: ${o.dayToDay.join(", ")}.` : "")
    + (o.unrated.length ? ` No rating yet: ${o.unrated.join(", ")}.` : "")
    + ` ${linesNote} Not affiliated with the NHL.`;
  b += footer(W, H, PAD, note, true);

  const lean = (n: number) => `${Math.round(n * 100)}%`;
  const parts: CaptionParts = {
    lines: [
      `${o.nickname} expected lineup, ${o.when}: ${signed(xg, 2)} xG per game at 5v5 vs an average lineup, adding up each skater's Impact.`,
      `${lean(up)} of 5v5 ice time goes to players who lean above an average skater, ${lean(dn)} to players who lean below.`,
      `Expected lineup, not confirmed.`,
    ],
    must: 2, link: `${SITE}/teams/${o.linkCode}`, team: o.code,
  };
  const alt = `${o.nickname} expected lineup as a distribution: ${ps.length} rated skaters by 5v5 Impact against the league's shape, ${signed(xg, 2)} expected goals per game vs an average lineup, `
    + `the typical first- to fourth-line forward and first- to third-pair defenceman for comparison, and the biggest, weakest and missing players.`;
  return { kind: `roster-shape-${o.code}`, title: `${o.nickname} roster shape`, due: false, why: "On trial", svg: svg(W, H, b), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}
