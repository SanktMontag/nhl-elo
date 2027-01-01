// "Team goalies": everyone who has played in net for one team this season, usually three. One row each, under the league's
// spread of talent (every season since 2021-22, pulled toward average) and of results (this team, this season, luck
// included); then every team game in order, each in the lane of the goalie who played it, so who got the net and how it
// went read together. Same numbers, margins and rules as goalieCard.ts and goalieCompare.ts.
//
// Three names can't be told apart by ink and orange, so each goalie is named on his own row and the bars carry the
// verdict colour instead, as on a single player's card.

import type { GameRow, GoalieRow, PlayerInfo, RatingRow } from "../../data.ts";
import { z } from "../confidence.ts";
import type { Verdict } from "../skaters.ts";
import { fullCaption, type Post } from "./cards.ts";
import { GOALIE_EXT, GOALIE_MAX, goalieLines } from "./goalieCard.ts";
import { MIN_GAMES, MIN_POOL, RESULTS, TALENT } from "./goalieCompare.ts";
import type { CaptionParts } from "./platforms.ts";
import { ageOn, key, rect, type GameLine } from "./playerCard.ts";
import { density, hue, kde, quantile, type RowScale } from "./shapeRow.ts";
import { band, C, chipWidth, coded, day, footer, HEAD, header, para, signed, svg as svgOf, text, wrap } from "./svg.ts";

const SITE = "greyareahockey.com";
/** Rows that fit; a fifth goalie (a game or two) is counted in words instead. */
const MAX = 4;
const n = (v: number | null | undefined) => (v == null || Number.isNaN(v) ? 0 : v);
const verdict = (v: number, m: number): Verdict => (v > m ? "good" : v < -m ? "bad" : "even");

export interface Num { v: number; m: number; verdict: Verdict }
export interface TeamGoalie {
  id: number; name: string; last: string; age: number | null; gp: number; ga: number; xga: number; gsax: number; sv: number | null; xsv: number | null;
  talent: Num | null; results: Num | null; log: GameLine[];
}
export interface TeamGoalies {
  code: string; team: string; season: string; through: string; level: number; goalies: TeamGoalie[];
  /** Every team game so far, in order. */
  games: { id: number; date: string }[];
  /** Goalies beyond the ones drawn, and goalies on the roster who haven't played for the team yet. */
  more: number; waiting: string[];
}

/** `rows` = the team's player-game rows this season. Null before anyone has faced a shot. */
export function teamGoalies(o: {
  code: string; team: string; rows: GameRow[]; goalies: GoalieRow[]; ratings: RatingRow[]; season: number; info: Map<number, PlayerInfo>;
  roster?: { team: string; player_id: number; name: string; pos: string }[]; asOf: string; label: string; through: string; level: number;
}): TeamGoalies | null {
  const mine = o.rows.filter((r) => r.team === o.code), by = new Map<number, GameRow[]>();
  const games = [...new Map(mine.map((r) => [r.game_id, { id: r.game_id, date: r.date }])).values()].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  for (const r of mine) if (r.pos === "G" && (r.toi ?? 0) > 0) by.set(r.player_id, [...(by.get(r.player_id) ?? []), r]);
  const all = [...by].map(([id, gs]): TeamGoalie => {
    const sum = (f: (g: GameRow) => number | null | undefined) => gs.reduce((s, g) => s + n(f(g)), 0);
    const ga = sum((g) => g.ga), xga = sum((g) => g.xga_faced), sog = sum((g) => g.sog_faced), gsax = sum((g) => g.gsax);
    const ps = sum((g) => g.ps_faced), psGa = sum((g) => g.ps_ga);   // save % counts penalty shots, as on the goalie's page; the xG numbers don't
    const name = o.goalies.find((g) => g.player_id === id)?.name ?? gs[0].name, r = o.ratings.find((x) => x.player_id === id && x.season === o.season);
    const t = r?.gk_saved_per100, tm = r?.gk_q_sd == null ? null : z() * r.gk_q_sd * 100;
    const v = (gsax / xga) * 100, m = (z() * Math.sqrt(xga) / xga) * 100;
    return {
      id, name, last: name.split(" ").slice(1).join(" ") || name, age: ageOn(o.info.get(id)?.birth_date, o.asOf), gp: gs.length, ga, xga, gsax,
      sv: sog + ps ? 1 - (ga + psGa) / (sog + ps) : null, xsv: sog ? 1 - xga / sog : null,
      talent: t == null || tm == null ? null : { v: t, m: tm, verdict: verdict(t, tm) },
      results: xga > 0 ? { v, m, verdict: gs.length < MIN_GAMES ? "none" : verdict(v, m) } : null, log: goalieLines(gs),
    };
  }).sort((a, b) => b.gp - a.gp || b.xga - a.xga);
  if (!all.length) return null;
  // a shared last name gets an initial, or the full name where initials match too (decided from the original names)
  const labels = all.map((g) => {
    const same = all.filter((h) => h !== g && h.last === g.last);
    return !same.length ? g.last : same.some((h) => h.name[0] === g.name[0]) ? g.name : `${g.name[0]}. ${g.last}`;
  });
  all.forEach((g, i) => { g.last = labels[i]; });
  return { code: o.code, team: o.team, season: o.label, through: o.through, level: o.level, goalies: all.slice(0, MAX), games, more: Math.max(0, all.length - MAX),
    waiting: (o.roster ?? []).filter((p) => p.team === o.code && p.pos === "G" && !by.has(p.player_id)).map((p) => p.name) };
}

/** The pairs whose gap is bigger than both margins together, better goalie first, widest gap first. */
type Pair = [TeamGoalie, TeamGoalie];
function clear(gs: TeamGoalie[], f: (g: TeamGoalie) => Num | null): Pair[] {
  const out: { p: Pair; u: number }[] = [];
  for (const a of gs) for (const b of gs) {
    const x = f(a), y = f(b);
    if (a !== b && x && y && x.v - y.v > Math.hypot(x.m, y.m)) out.push({ p: [a, b], u: (x.v - y.v) / Math.hypot(x.m, y.m) });
  }
  return out.sort((a, b) => b.u - a.u).map((x) => x.p);
}
const talentPairs = (d: TeamGoalies) => clear(d.goalies, (g) => g.talent);
const resultPairs = (d: TeamGoalies) => clear(d.goalies.filter((g) => g.gp >= MIN_GAMES), (g) => g.results);
const WORDS = ["", "one", "two", "three", "four"];
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

export function teamGoaliesHeadline(d: TeamGoalies): string {
  const k = d.goalies.length, t = talentPairs(d), s = resultPairs(d);
  if (k === 1) return `${d.goalies[0].last} has played every game.`;
  // ahead of every one of the others, or only of some
  const top = (ps: Pair[]) => d.goalies.find((g) => ps.filter((p) => p[0] === g).length === k - 1);
  const of = k === 2 ? "the better of the two" : `the best of ${d.more ? "these" : "the"} ${WORDS[k]}`;
  const bt = top(t), bs = top(s);
  const season = bs ? `${bs.last} has had the ${k === 2 ? "better" : "best"} season.` : s.length ? `${s[0][0].last} has outplayed ${s[0][1].last} this season.` : "";
  if (bt) return bs === bt ? `${bt.last} is clearly ${of}, and this season backs it up.` : `${bt.last} is clearly ${of}. ${s[0]?.[0] === bt ? `He has outplayed ${s[0][1].last} this season.` : season || "This season alone can't separate them."}`;
  if (t.length) return `${t[0][0].last} is clearly better than ${t[0][1].last}. ${season || "This season alone can't separate them."}`;
  return season ? `${season} Who's ${of} is too close to call.` : `${list(d.goalies.map((g) => g.last))}: too close to call, on talent and on this season.`;
}

/** The league's shape over one column, with each goalie's dot dropping to his own range and estimate on his row. */
function column(d: TeamGoalies, f: (g: TeamGoalie) => Num | null, all: (number | null)[], s: RowScale, x: number, w: number, base: number, rowY: (i: number) => number): string {
  const X = (v: number) => x + ((Math.min(Math.max(v, s.d0), s.d1) - s.d0) / (s.d1 - s.d0)) * w, H = 66, end = rowY(d.goalies.length - 1) + 20;
  const vals = all.filter((v): v is number => v != null && Number.isFinite(v)).sort((a, b) => a - b), shape = vals.length >= MIN_POOL;
  const dens = shape ? kde(vals, s) : [], top = Math.max(...dens, 1e-9), at = (v: number) => (shape ? base - (density(vals, v, s.bw) / top) * H : base);
  let out = "";
  for (const t of s.ticks) out += `<line x1="${X(t)}" x2="${X(t)}" y1="${base - H}" y2="${end}" stroke="${t ? C.line : C.mid}" ${t ? "" : 'stroke-width="1.5" stroke-dasharray="5 4"'}/>`;
  if (shape) {
    const pts = dens.map((v, i) => ({ v: s.d0 + ((s.d1 - s.d0) * i) / (dens.length - 1), y: base - (v / top) * H })), path = (ps: typeof pts) => ps.map((p) => `${X(p.v).toFixed(1)},${p.y.toFixed(1)}`).join("L");
    const q1 = quantile(vals, 0.25), q3 = quantile(vals, 0.75);
    out += `<path d="M${path(pts)}L${X(s.d1)},${base}L${X(s.d0)},${base}Z" fill="${C.line}"/>`
      + `<path d="M${X(q1).toFixed(1)},${base}L${path([{ v: q1, y: at(q1) }, ...pts.filter((p) => p.v > q1 && p.v < q3), { v: q3, y: at(q3) }])}L${X(q3).toFixed(1)},${base}Z" fill="${C.zone}"/>`;
  }
  for (const t of s.ticks) out += `<text x="${X(t)}" y="${base + 17}" text-anchor="middle" font-family="Barlow" font-size="15" fill="${C.grey}" stroke="${C.ice}" stroke-width="4" paint-order="stroke">${t ? (s.tick ?? s.fmt)(t) : "0"}</text>`;
  const got = d.goalies.flatMap((g, i) => { const v = f(g); return v ? [{ v, y: rowY(i) }] : []; });
  for (const { v, y } of got) out += `<line x1="${X(v.v)}" x2="${X(v.v)}" y1="${at(v.v)}" y2="${y - 13}" stroke="${hue(v.verdict)}" stroke-width="2" stroke-dasharray="2 4" stroke-linecap="round"/>`;
  for (const { v, y } of got) out += `<circle cx="${X(v.v)}" cy="${at(v.v)}" r="6.5" fill="${hue(v.verdict)}" stroke="${C.ice}" stroke-width="2"/>`
    + rect(X(v.v - v.m), y - 9, X(v.v + v.m) - X(v.v - v.m), 18, C.ice, 3)
    + rect(X(v.v - v.m), y - 9, X(v.v + v.m) - X(v.v - v.m), 18, hue(v.verdict), 3, `fill-opacity="0.22" stroke="${hue(v.verdict)}" stroke-width="1.5"`)
    + rect(X(v.v) - 2, y - 12, 4, 24, hue(v.verdict));
  return out;
}

const pc = (v: number | null) => (v == null ? "–" : `${(v * 100).toFixed(1)}%`);
const plural = (k: number, w: string) => `${k} ${w}${k === 1 ? "" : "s"}`;

/** `league` = this season's goalies with enough games: their talent ratings and results, for the two shapes. */
export function teamGoaliesCard(o: { d: TeamGoalies; league: { talent: number | null; gsax: number; xga: number }[]; minGp: number }): Post {
  const { d, league, minGp } = o, W = 1080, H = 1350, pad = 56, cw = W - 2 * pad, head = teamGoaliesHeadline(d), k = d.goalies.length;
  let b = header(W, pad, `${d.team} goalies · ${d.season} through ${d.through}`) + band(pad, pad + 40, cw, d.code)
    + para(pad, 158, head, { size: 46, lh: 50, family: HEAD, weight: 700, max: cw, lines: 2 }).svg;
  const y0 = 158 + (Math.min(2, wrap(head, 46, cw, HEAD, 700).length) - 1) * 50 + 46;
  const extra = [d.more ? `${plural(d.more, "other goalie")} not shown` : "", d.waiting.length ? `on the roster, no games yet: ${list(d.waiting)}` : ""].filter(Boolean);
  b += coded(pad, y0, d.code, { size: 28, home: true })
    + text(pad + chipWidth(28) + 14, y0 - 2, [`${WORDS[k][0].toUpperCase()}${WORDS[k].slice(1)} goalie${k === 1 ? "" : "s"} in ${plural(d.games.length, "game")}`, ...extra].join(" · "), { size: 21, fill: C.text2, max: cw - chipWidth(28) - 14 });

  // talent and results: one row a goalie, each column under the league's shape
  const colW = 300, xT = pad + 180, xR = xT + colW + 104, top = y0 + 50, base = top + 92, room = k > 3 ? 196 : 174, rh = room / k, rowY = (i: number) => base + 26 + rh * (i + 0.5);
  b += text(xT, top, "Talent, since 2021-22", { size: 24, family: HEAD, weight: 700 }) + text(xR, top, "Results, this season", { size: 24, family: HEAD, weight: 700 })
    + column(d, (g) => g.talent, league.map((g) => g.talent), TALENT, xT, colW, base, rowY)
    + column(d, (g) => g.results, league.map((g) => (g.gsax / g.xga) * 100), RESULTS, xR, colW, base, rowY);
  d.goalies.forEach((g, i) => {
    const y = rowY(i), val = (v: Num | null, x: number) => text(x, y + 9, v ? signed(v.v) : "–", { size: 27, family: HEAD, weight: 700, anchor: "end", fill: v && (v.verdict === "good" || v.verdict === "bad") ? hue(v.verdict) : C.grey });
    b += text(pad, y + 1, g.last, { size: 25, family: HEAD, weight: 700, max: 168 }) + text(pad, y + 20, `${g.gp} GP${g.age != null ? ` · age ${g.age}` : ""}`, { size: 16, fill: C.grey })
      + val(g.talent, xT + colW + 72) + val(g.results, W - pad);
  });
  const t = talentPairs(d), s = resultPairs(d), nPairs = (k * (k - 1)) / 2, 
    say = (ps: Pair[]) => list([...new Set(ps.map((x) => x[0]))].map((g) => `${g.last} over ${list(ps.filter((x) => x[0] === g).map((x) => x[1].last))}`));
  const few = d.goalies.filter((g) => g.gp < MIN_GAMES).map((g) => g.last);
  const gaps = k < 2 ? "" : !t.length && !s.length ? `No clear gap between any ${k === 2 ? "of the two" : "two of them"} on either.`
    : `Clear gaps: ${[t.length ? `talent, ${say(t)}` : "", s.length ? `results, ${say(s)}` : ""].filter(Boolean).join("; ")}.${t.length + s.length < 2 * nPairs ? " The rest are too close to call." : ""}`;
  const cy = base + 26 + room + 30;
  b += text(W / 2, cy, "goals saved per 100 expected · box = 90% range, line = estimate · worse on the left, better on the right".replace("90", String(d.level)), { size: 18, fill: C.grey, anchor: "middle", max: cw })
    + text(pad, cy + 34, `${gaps}${few.length ? ` Too few games to judge ${list(few)}'s season.` : ""}`, { size: 21, weight: 600, max: cw });

  // every team game, in the lane of whoever played it
  const gy = cy + 84, x0 = pad + 180, gw = W - pad - x0, step = Math.min(30, gw / Math.max(d.games.length, 1)), at = new Map(d.games.map((g, i) => [g.id, i]));
  const ly = gy + 24, lh = (H - pad - 40 - 104 - 28 * k - 8 - ly) / k;
  b += text(pad, gy, "Who got the net, and how it went", { size: 26, family: HEAD, weight: 600 })
    + text(W - pad, gy, "each column is a team game · bar = goals saved above expected (GSAx)", { size: 17, fill: C.grey, anchor: "end" });
  d.goalies.forEach((g, i) => {
    const y = ly + i * lh, mid = y + lh / 2, half = lh / 2 - 5, Y = (v: number) => mid - (Math.max(-GOALIE_MAX, Math.min(GOALIE_MAX, v)) / GOALIE_EXT) * half;
    if (i) b += rect(pad, y - 0.5, cw, 1, C.line);
    b += text(pad, mid - 2, g.last, { size: 22, family: HEAD, weight: 700, max: 168 }) + text(pad, mid + 19, `${signed(g.gsax)} GSAx`, { size: 17, fill: C.grey, max: 168 })
      + rect(x0, mid - 0.5, step * d.games.length, 1, C.mid);
    for (const l of g.log) {
      const x = x0 + (at.get(l.id) ?? 0) * step, c = l.call === "above" ? C.blue : l.call === "below" ? C.red : C.greyMark, bx = x + step * 0.3, bw = step * 0.4;
      b += rect(x + step * 0.08, Y(l.hi ?? 0), step * 0.84, Y(l.lo ?? 0) - Y(l.hi ?? 0), C.zone, 3, 'opacity="0.55"') + rect(bx, Math.min(mid, Y(l.net)), bw, Math.max(2, Math.abs(Y(l.net) - mid)), c, 2);
      if (Math.abs(l.net) > GOALIE_MAX) { const u = l.net > 0 ? -1 : 1; b += `<path d="M${bx - 2},${Y(l.net)} l${bw / 2 + 2},${7 * u} l${bw / 2 + 2},${-7 * u}z" fill="${c}"/>`; }
    }
  });
  const end = ly + k * lh;
  if (d.games.length) b += text(x0, end + 14, day(d.games[0].date), { size: 15, fill: C.grey }) + text(x0 + step * d.games.length, end + 14, day(d.games[d.games.length - 1].date), { size: 15, fill: C.grey, anchor: "end" });
  b += `<g transform="translate(${pad},${end + 36}) scale(0.8)">${key(0, 0, ["within normal luck", "better than luck", "worse than luck"])}</g>`;

  const ty = end + 74, cols = [360, 480, 650, 800, W - pad];
  b += rect(pad, ty - 14, cw, 1, C.line);
  ["GSAx", "save %", "expected save %", "goals allowed", "expected goals against"].forEach((l, i) => { b += text(cols[i], ty + 6, l, { size: 16, fill: C.grey, anchor: "end" }); });
  d.goalies.forEach((g, i) => {
    const y = ty + 34 + i * 28;
    b += text(pad, y, g.last, { size: 21, weight: 700, max: 240 });
    [signed(g.gsax), pc(g.sv), pc(g.xsv), String(g.ga), g.xga.toFixed(1)].forEach((v, j) => { b += text(cols[j], y, v, { size: 24, family: HEAD, weight: 700, anchor: "end", fill: !j && (g.results?.verdict === "good" || g.results?.verdict === "bad") ? hue(g.results.verdict) : C.ink }); });
  });
  b += footer(W, H, pad, `Shapes: the ${league.length} goalies with ${minGp}+ games. Talent pools every season since 2021-22 and is pulled toward average; results are for this team, luck included. Blue or red only if clear of 0. Not affiliated with the NHL.`, true);

  const parts: CaptionParts = {
    lines: [head,
      `This season, goals saved above expected (GSAx): ${d.goalies.map((g) => `${g.last} ${signed(g.gsax)} (${g.gp} GP)`).join(", ")}.`,
      `Save %: ${d.goalies.map((g) => `${g.last} ${pc(g.sv)}`).join(", ")}.`],
    must: 2, link: `${SITE}/teams/${d.code}`, team: d.code,
  };
  const alt = `${head} ${d.team} goalies, each with a ${d.level}% range on the league's spread, in goals saved per 100 expected. `
    + d.goalies.map((g) => `${g.last}, ${plural(g.gp, "game")}: talent ${g.talent ? signed(g.talent.v) : "not rated"}, results ${g.results ? signed(g.results.v) : "none"}, save percentage ${pc(g.sv)}.`).join(" ")
    + ` ${gaps} Below, every team game in the lane of the goalie who played it, with goals saved above expected against normal luck.`;
  return { kind: `goalies-${d.code}`, title: `${d.team} goalies`, due: false, why: "On demand", svg: svgOf(W, H, b), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}
