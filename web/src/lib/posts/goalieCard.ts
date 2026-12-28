// "Player card" for a goalie: pELO as the hero number (as on a skater's card), then the two things people mix up, side by
// side: talent (every season since 2021-22, pulled toward average) and this season's results (luck included). Under
// them, how the season added up against what luck alone gives, and every game. Same numbers and rules as the goalie's page.

import type { GameRow, GoalieRow, PlayerInfo, RatingRow } from "../../data.ts";
import { z } from "../confidence.ts";
import { goaliePelo } from "../pelo.ts";
import type { Verdict } from "../skaters.ts";
import { fullCaption, type Post } from "./cards.ts";
import type { CaptionParts } from "./platforms.ts";
import { ageOn, col, gameStrip, key, playerTop, rect, sgn, type GameLine } from "./playerCard.ts";
import { bandKey, C, footer, HEAD, para, signed, svg as svgOf, text } from "./svg.ts";

const SITE = "greyareahockey.com";
/** One fixed scale for every goalie's game bars, in goals (as on the goalie page). */
export const GOALIE_EXT = 4.4, GOALIE_MAX = 4;
/** Under this many games the season gets no verdict: a night or two is never one. */
const MIN_GAMES = 5;

const n = (v: number | null | undefined) => (v == null || Number.isNaN(v) ? 0 : v);
const verdict = (v: number | null, m: number | null): Verdict => (v == null || m == null || !Number.isFinite(m) ? "none" : v > m ? "good" : v < -m ? "bad" : "even");

/** Every game as goals saved above expected, against what luck alone gives on that night's shots. */
export function goalieLines(games: GameRow[]): GameLine[] {
  return [...games].sort((a, b) => a.date.localeCompare(b.date) || a.game_id - b.game_id).map((g) => {
    const net = n(g.gsax), band = z() * Math.sqrt(Math.max(n(g.xga_faced), 0));
    return { id: g.game_id, date: g.date, opp: g.opp, team: g.team, net, lo: -band, hi: band, call: net > band ? "above" : net < -band ? "below" : "usual" };
  });
}
export function goalieLogSummary(log: GameLine[]): string {
  const up = log.filter((l) => l.call === "above").length, down = log.filter((l) => l.call === "below").length;
  return `${log.length} game${log.length === 1 ? "" : "s"}: ${up} better than luck usually allows, ${down} worse, ${log.length - up - down} within it.`;
}

export interface GoalieCardData {
  id: number; name: string; first: string; last: string; team: string; age: number | null; gp: number; level: number; season: string; through: string;
  pelo: number | null; peloRange: number | null; peloVerdict: Verdict;
  /** Goals saved per 100 expected, since 2021-22, and its margin. */
  talent: number | null; talentM: number | null; talentV: Verdict;
  gsax: number; gsaxM: number; seasonV: Verdict;
  ga: number; xga: number; sog: number; sv: number | null; xsv: number | null;
  log: GameLine[]; run: { v: number; band: number }[];
}

export function goalieCardData(o: { row: GoalieRow; rating: RatingRow | undefined; info: PlayerInfo | undefined; games: GameRow[]; asOf: string; season: string; through: string; level: number }): GoalieCardData {
  const { row: g, rating: r } = o, words = g.name.split(" "), p = goaliePelo(g, r);
  const talent = r?.gk_saved_per100 ?? null, talentM = r?.gk_q_sd == null ? null : z() * r.gk_q_sd * 100;
  const gsaxM = z() * Math.sqrt(Math.max(g.xga_faced, 0)), peloRange = p?.se == null ? null : z() * p.se;
  const log = goalieLines(o.games);
  const xg = new Map(o.games.map((x) => [x.game_id, n(x.xga_faced)]));
  let v = 0, x = 0;
  const run = log.map((l) => { v += l.net; x += xg.get(l.id) ?? 0; return { v, band: z() * Math.sqrt(x) }; });
  return {
    id: g.player_id, name: g.name, first: words.length > 1 ? words[0] : "", last: words.slice(1).join(" ") || g.name, team: g.team,
    age: ageOn(o.info?.birth_date, o.asOf), gp: g.gp, level: o.level, season: o.season, through: o.through,
    pelo: p?.pelo ?? null, peloRange, peloVerdict: verdict(p?.pelo ?? null, peloRange),
    talent, talentM, talentV: verdict(talent, talentM),
    gsax: g.gsax, gsaxM, seasonV: g.gp < MIN_GAMES ? "none" : verdict(g.gsax, gsaxM),
    ga: g.ga, xga: g.xga_faced, sog: g.sog_faced, sv: g.sv_pct, xsv: g.xsv_pct, log, run,
  };
}

/** One sentence: what we can say about him, then what this season adds. */
export function goalieHeadline(d: GoalieCardData): string {
  const t = d.talentV, s = d.seasonV, who = d.last;
  if (t === "none") return `${who} has no talent rating yet.`;
  const few = d.gp < MIN_GAMES;
  if (t === "even") {
    if (few) return `${who} can't be told from average yet, and ${d.gp} game${d.gp === 1 ? "" : "s"} this season won't settle it.`;
    if (s === "good") return `${who}'s season is better than luck usually gives. His talent is still too close to call.`;
    if (s === "bad") return `${who}'s season is worse than luck usually explains. His talent is still too close to call.`;
    return `${who} can't be told from average yet, and this season is within normal luck.`;
  }
  const lead = `${who} is clearly ${t === "good" ? "above" : "below"} average`;
  if (few) return `${lead}. This season is only ${d.gp} game${d.gp === 1 ? "" : "s"} so far.`;
  if (s === "even") return `${lead} since 2021-22. This season alone is within normal luck.`;
  return s === t ? `${lead} since 2021-22, and this season backs it up.`
    : `${lead} since 2021-22, but this season is ${s === "good" ? "better than luck usually gives" : "worse than luck usually explains"}.`;
}

const pc = (v: number | null) => (v == null ? "–" : `${(v * 100).toFixed(1)}%`);
export const range = (v: number, m: number) => `${signed(v - m)} to ${signed(v + m)}`;

/** A number as the site's player bar, scaled by its own margin so the grey "can't tell" band is the same width on each. */
function row(o: { label: string; note: string; v: number | null; m: number | null; verdict: Verdict }, x: number, y: number, w: number): string {
  const out = o.verdict === "good" || o.verdict === "bad", bx = x + 330, bw = w - 330 - 190, mid = bx + bw / 2;
  const X = (u: number) => mid + Math.max(-1, Math.min(1, u / 2.6)) * (bw / 2);
  const u = o.v == null || !o.m ? null : o.v / o.m;
  return text(x, y, o.label, { size: 30, family: HEAD, weight: 700, max: 320 }) + text(x, y + 25, o.note, { size: 18, fill: C.grey, max: 318 })
    + rect(mid - 0.75, y - 26, 1.5, 52, C.mid)
    + (u == null ? "" : rect(X(-1), y - 18, X(1) - X(-1), 36, C.zone, 4, `opacity="0.6"`) + rect(Math.min(mid, X(u)), y - 7, Math.max(2, Math.abs(X(u) - mid)), 14, col(o.verdict), 3))
    + text(x + w, y + 4, o.v == null ? "–" : signed(o.v), { size: 44, family: HEAD, weight: 700, anchor: "end", fill: out ? col(o.verdict) : C.ink })
    + (o.v == null || o.m == null ? "" : text(x + w, y + 28, range(o.v, o.m), { size: 18, fill: C.grey, anchor: "end" }));
}

/** Running total of goals saved above expected, inside the band luck alone usually stays in. One column per game, as below it. */
export function runChart(d: GoalieCardData, x: number, y: number, w: number, h: number): string {
  const x0 = x + 40, step = Math.min(48, (w - 40) / d.run.length), pts = [{ v: 0, band: 0 }, ...d.run];
  const ext = Math.max(6, ...pts.map((p) => Math.max(Math.abs(p.v), p.band))) * 1.08, tick = [2, 5, 10, 20].find((s) => ext / s < 2.6) ?? 20;
  const X = (i: number) => x0 + i * step, Y = (v: number) => y + h / 2 - (v / ext) * (h / 2);
  let out = "";
  for (let v = -Math.floor(ext / tick) * tick; v <= ext; v += tick) out += rect(x0, Y(v) - 0.5, w - 40, 1, v ? C.line : C.mid) + text(x0 - 8, Y(v) + 6, signed(v, 0), { size: 16, fill: C.grey, anchor: "end" });
  const edge = (s: 1 | -1) => pts.map((p, i) => `${X(i).toFixed(1)},${Y(s * p.band).toFixed(1)}`);
  const last = pts[pts.length - 1], lx = X(pts.length - 1), room = lx + 90 < x + w;
  return out + `<path d="M${edge(1).join("L")}L${edge(-1).reverse().join("L")}Z" fill="${C.zone}" opacity="0.55"/>`
    + `<path d="M${pts.map((p, i) => `${X(i).toFixed(1)},${Y(p.v).toFixed(1)}`).join("L")}" fill="none" stroke="${C.ink}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>`
    + `<circle cx="${lx}" cy="${Y(last.v)}" r="8" fill="${col(d.seasonV)}" stroke="${C.ice}" stroke-width="2"/>`
    + (room ? text(lx + 16, Y(last.v) + 8, signed(last.v), { size: 24, family: HEAD, weight: 700, fill: d.seasonV === "good" || d.seasonV === "bad" ? col(d.seasonV) : C.ink }) : "");
}

export function goalieCard(d: GoalieCardData): Post {
  const W = 1080, H = 1350, pad = 56, full = W - 2 * pad, head = goalieHeadline(d);
  const h1 = para(pad, 334, head, { size: 34, lh: 40, family: HEAD, weight: 700, max: full, lines: 2 });
  let b = playerTop(d, "Goalie", `${(d.sog / Math.max(d.gp, 1)).toFixed(1)} shots a game`) + h1.svg;
  b += text(pad, 432, "Talent and results", { size: 28, family: HEAD, weight: 600 })
    + bandKey(W - pad, 430, 17, "too close to average to call", { anchor: "end" });
  b += row({ label: "Talent, since 2021-22", note: "goals saved per 100 expected", v: d.talent, m: d.talentM, verdict: d.talentV }, pad, 490, full)
    + row({ label: "Results, this season", note: d.gp < MIN_GAMES ? "too few games to judge" : "goals saved, luck included", v: d.gsax, m: d.gsaxM, verdict: d.seasonV }, pad, 572, full);
  const tiles: [string, string][] = [[pc(d.sv), "save percentage"], [pc(d.xsv), "expected on those shots"], [String(d.ga), "goals allowed"], [d.xga.toFixed(1), "expected goals against"]];
  b += rect(pad, 622, full, 1, C.line);
  tiles.forEach(([v, l], i) => { const x = pad + (i * full) / 4; b += text(x, 676, v, { size: 46, family: HEAD, weight: 700 }) + text(x, 702, l, { size: 18, fill: C.grey, max: full / 4 - 12 }); });
  b += rect(pad, 724, full, 1, C.line);
  if (d.log.length) {
    b += text(pad, 768, "How the season added up", { size: 28, family: HEAD, weight: 600 })
      + text(W - pad, 768, "goals saved above expected · grey = where luck alone usually keeps him", { size: 18, fill: C.grey, anchor: "end" })
      + runChart(d, pad, 786, full, 150)
      + text(pad, 980, "Game by game", { size: 28, family: HEAD, weight: 600 })
      + text(W - pad, 980, "goals saved above expected · each bar is one game", { size: 18, fill: C.grey, anchor: "end" })
      + key(pad, 1010, ["within normal luck", "better than luck", "worse than luck"])
      + gameStrip(d.log, pad, 1032, full, 145, GOALIE_EXT, GOALIE_MAX)
      + text(pad, 1234, goalieLogSummary(d.log), { size: 21, fill: C.text2, max: full });
  }
  b += footer(W, H, pad, `${d.level}% ranges. Talent pools every season since 2021-22 and is pulled toward average, so it can disagree with this season. pELO = talent × shots faced. Not affiliated with the NHL.`, true);

  const parts: CaptionParts = {
    lines: [head,
      `This season: ${d.ga} goals on ${d.xga.toFixed(1)} expected (${signed(d.gsax)} saved), ${d.gp} GP.`,
      ...(d.talent == null ? [] : [`Talent since 2021-22: ${signed(d.talent)} goals saved per 100 expected${d.talentM == null ? "" : ` (${d.level}% range ${range(d.talent, d.talentM)})`}.`]),
      `Save % ${pc(d.sv)}, ${pc(d.xsv)} expected on those shots.`,
      ...(d.pelo == null ? [] : [`pELO ${sgn(d.pelo)}.`])],
    must: 2, link: `${SITE}/player/${d.id}`, team: d.team,
  };
  const alt = `${head} ${d.pelo == null ? "" : `pELO ${sgn(d.pelo)}${d.peloRange == null ? "" : `, ${d.level}% range ${sgn(d.pelo - d.peloRange)} to ${sgn(d.pelo + d.peloRange)}`}. `}`
    + `${d.talent == null ? "" : `Talent ${signed(d.talent)} goals saved per 100 expected since 2021-22. `}This season ${d.ga} goals on ${d.xga.toFixed(1)} expected, ${signed(d.gsax)} saved; save percentage ${pc(d.sv)}, ${pc(d.xsv)} expected.`
    + (d.log.length ? ` A line of the running total against what luck alone gives, and a bar for each game. ${goalieLogSummary(d.log)}` : "");
  return { kind: `player-${d.id}`, title: d.name, due: false, why: "On demand", svg: svgOf(W, H, b), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}
