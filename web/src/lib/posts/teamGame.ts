// "Team game" post: one game from one team's side, made on demand on the /posts page (any team, any game this
// season). Plain TypeScript: the data comes in as arrays from the published files, the card comes out as SVG.

import type { GameRow } from "../../data.ts";
import { VERDICT_WORDS, gameVerdict, verdictFromShare, type EloGame, type RecordVsPlay, type SimSnapshot } from "../overview.ts";
import { UNIT_EXT, UNIT_MAX, UNIT_TICKS, unitBar, type StpRow } from "../specialTeams.ts";
import type { EloTeam, TeamXgGame } from "../teams.ts";
import { fullCaption, underdogTag, type Post } from "./cards.ts";
import type { CaptionParts, Format } from "./platforms.ts";
import { GOALIE_EXT, GOALIE_MAX, GOALIE_TICKS, highDanger, often, SKATER_EXT, SKATER_MAX, SKATER_TICKS, type Breakdown } from "./breakdown.ts";
import { BODY, C, HEAD, band, chipWidth, coded, day, footer, header, keyPic, pct, runs, signed, svg, text, width } from "./svg.ts";

const SITE = "greyareahockey.com";
const last = (name: string) => name.split(" ").slice(1).join(" ") || name;
const shortName = (name: string) => (name.includes(" ") ? `${name[0]}. ${last(name)}` : name);
const mmss = (min: number) => `${Math.floor(min)}:${String(Math.round((min % 1) * 60) % 60).padStart(2, "0")}`;

/** One row of the published shot file `games/<season>/<game_id>.csv` (unblocked attempts; no shootout). */
export interface ShotRow { t: number; team: string; shooter: number | null; result: "G" | "S" | "M"; xg_flurry: number; state?: string }
export interface GameShot { team: string; t: number; goal: boolean; xg: number; name: string; pp?: boolean }

/**
 * Chance `team` would win if the same unblocked shots were taken again, each scoring with its own xG; ties split
 * evenly. Shots are treated as independent and score effects are ignored.
 */
export function replayShare(shots: GameShot[], team: string): number {
  const goals = (list: GameShot[]) => list.reduce((d, q) => {
    const n: number[] = new Array(d.length + 1).fill(0);
    d.forEach((p, k) => { n[k] += p * (1 - q.xg); n[k + 1] += p * q.xg; });
    return n;
  }, [1]);
  const us = goals(shots.filter((s) => s.team === team)), them = goals(shots.filter((s) => s.team !== team));
  let w = 0;
  us.forEach((p, i) => them.forEach((q, j) => { w += p * q * (i > j ? 1 : i === j ? 0.5 : 0); }));
  return w;
}

export interface TeamGame {
  id: number; date: string; team: string; teamName: string; opp: string; home: boolean;
  gf: number; ga: number; extra: "" | "OT" | "SO"; won: boolean; chance: number;
  xgf: number | null; xga: number | null; xgf5: number | null; xga5: number | null;
  verdict: "earned" | "stole" | "coin flip" | null;    // from the winner's side, as on the Games page
  scorers: string[];
  shots: GameShot[];                                   // empty when the shot file isn't published yet
  /** What the season share is called: "5v5 xG share" unless set (PWHL: all situations). */
  shareWord?: string;
  record: string; play: RecordVsPlay | null; playoffs: number | null; playoffsBefore: number | null; playoffsSince: string | null;
  /** Dates of the two snapshots when they aren't the ones right around this game (another game falls in between). */
  playoffsDates: { before: string; after: string } | null;
  /** Post-game card, drawn minutes after the final from data that can still move a little: see `preliminary`. */
  prelim?: boolean;
  /** Preliminary card whose verdict was held back because a small data edit could change it. */
  verdictHeld?: boolean;
}

/**
 * The largest xG move a single feed edit has made to one team's total in the timing recheck (Dec 10-16: mean 0.05,
 * max 0.18; edits are one shot a game, none were goals). The guard below assumes one edit of this size, either way.
 */
export const EDIT_XG = 0.18;

/**
 * Would one late feed edit change the verdict? Replays the game with one extra shot of EDIT_XG for either side, and
 * with each non-goal shot of up to EDIT_XG taken away in turn (goals are never edited), and asks whether the verdict
 * words stay the same. No shot list means no check, so no verdict.
 */
export function verdictStable(d: TeamGame): boolean {
  if (!d.verdict || !d.shots.length) return false;
  const winner = d.won ? d.team : d.opp;
  const word = (shots: GameShot[]) => verdictFromShare(replayShare(shots, winner));
  const base = word(d.shots);
  if (base !== d.verdict) return false;                  // the shot list and the stored share disagree: don't trust either
  const extra = (c: string): GameShot => ({ team: c, t: 0, goal: false, xg: EDIT_XG, name: "" });
  if ([d.team, d.opp].some((c) => word([...d.shots, extra(c)]) !== base)) return false;
  return d.shots.every((q, i) => q.goal || q.xg > EDIT_XG || word(d.shots.filter((_, k) => k !== i)) === base);
}

/** The card as it can be drawn right after the game: marked preliminary, verdict kept only if the guard passes. */
export function preliminary(d: TeamGame): TeamGame {
  const stable = verdictStable(d);
  return { ...d, prelim: true, verdict: stable ? d.verdict : null, verdictHeld: !stable };
}

/** Snapshots are nightly but some nights are missing: true when no other game of the team falls between them. */
function snapsTight(games: EloGame[], team: string, g: EloGame, before: string, after: string) {
  return !games.some((x) => x.game_id !== g.game_id && (x.Away === team || x.Home === team) && x["Away Score"] != null
    && ((x.Date > before && x.Date <= g.Date) || (x.Date >= g.Date && x.Date <= after)));
}

/** The team's games this season, latest first (for the picker). */
export function teamGames(games: EloGame[], teamName: string) {
  return games.filter((g) => (g.Away === teamName || g.Home === teamName) && g["Away Score"] != null)
    .sort((a, b) => b.Date.localeCompare(a.Date) || b.game_id - a.game_id);
}

export function teamGame(o: {
  gameId: number; code: string; teams: EloTeam[]; games: EloGame[]; xg: TeamXgGame[]; rows: GameRow[];
  play: RecordVsPlay[]; history: SimSnapshot[]; shots?: ShotRow[]; names?: Map<number, string>; stp?: StpRow[];
}): TeamGame | null {
  const t = o.teams.find((x) => x.Abbrev === o.code);
  const g = o.games.find((x) => x.game_id === o.gameId);
  if (!t || !g) return null;
  const codeOf = new Map(o.teams.map((x) => [x.Team, x.Abbrev]));
  const home = g.Home === t.Team;
  const opp = codeOf.get(home ? g.Away : g.Home) ?? (home ? g.Away : g.Home);
  const gf = home ? g["Home Score"] : g["Away Score"], ga = home ? g["Away Score"] : g["Home Score"];
  const won = gf > ga;
  const mine = o.xg.find((r) => r.game_id === g.game_id && r.team === o.code);
  const xgf = mine?.xgf ?? null, xga = mine?.xga ?? null;
  const rep = mine?.replay ?? null;
  const verdict = xgf != null && xga != null ? gameVerdict(won ? xgf : xga, won ? xga : xgf, rep == null ? null : won ? rep : 1 - rep) : null;
  const rows = o.rows.filter((r) => r.game_id === g.game_id && r.team === o.code);
  const scorers = rows.filter((r) => (r.g ?? 0) > 0).flatMap((r) => Array(r.g ?? 0).fill(last(r.name)) as string[]);
  const nameOf = new Map(o.rows.filter((r) => r.game_id === g.game_id).map((r) => [r.player_id, r.name]));
  // The shot file's "PP" includes 3-on-3 overtime and pulled-goalie goals; the player file has the real power-play count
  // per scorer. Those other goals come late, so his first ones in that state are the power-play goals.
  const ppLeft = new Map((o.stp ?? []).filter((r) => r.game_id === g.game_id).map((r) => [r.player_id, r.pp_g]));
  const isPp = (q: ShotRow) => {
    const n = q.result === "G" && q.state === "PP" && q.shooter != null ? ppLeft.get(q.shooter) ?? 0 : 0;
    if (n > 0) ppLeft.set(q.shooter!, n - 1);
    return n > 0;
  };
  const shots: GameShot[] = (o.shots ?? []).filter((q) => q.xg_flurry != null).sort((x, y) => x.t - y.t).map((q) => ({
    pp: isPp(q), team: q.team, t: q.t, goal: q.result === "G", xg: q.xg_flurry,
    name: q.shooter == null ? "" : last(o.names?.get(q.shooter) ?? nameOf.get(q.shooter) ?? ""),
  }));
  // playoff odds just after this game (first snapshot through its date) and just before it (last snapshot before)
  const snaps = o.history.filter((h) => h.Abbrev === o.code).sort((a, b) => a.Date.localeCompare(b.Date));
  const after = snaps.find((h) => h.Date >= g.Date) ?? null;
  const before = [...snaps].reverse().find((h) => h.Date < g.Date) ?? null;
  return {
    id: g.game_id, date: g.Date, team: o.code, teamName: t.Team, opp, home, gf, ga,
    extra: g.Outcome === "OT" ? "OT" : g.Outcome === "SO" ? "SO" : "", won,
    chance: home ? g["Home Win %"] / 100 : 1 - g["Home Win %"] / 100,
    xgf, xga, xgf5: mine?.xgf_5v5 ?? null, xga5: mine?.xga_5v5 ?? null, verdict,
    scorers, shots,
    record: `${t.W}–${t.L}–${t.OTL}`, play: o.play.find((p) => p.code === o.code) ?? null,
    playoffs: after?.Playoffs ?? null, playoffsBefore: before?.Playoffs ?? null, playoffsSince: before?.Date ?? null,
    playoffsDates: after && before && !(snapsTight(o.games, t.Team, g, before.Date, after.Date)) ? { before: before.Date, after: after.Date } : null,
  };
}

/** The verdict from the team's side, in a sentence. */
function shotsLine(d: TeamGame): string {
  const f = (d.xgf ?? 0).toFixed(1), a = (d.xga ?? 0).toFixed(1);
  if (d.xgf == null || d.xga == null || !d.verdict) return "";
  if (d.verdict === "coin flip") return `Close on the play: ${f}–${a} on expected goals`;
  if (d.won) return d.verdict === "earned" ? `Carried the play: ${f}–${a} on expected goals` : `Won against the play: ${f}–${a}`;
  return d.verdict === "earned" ? `${d.opp} carried the play: ${f}–${a} on expected goals` : `Carried the play ${f}–${a} and still lost`;
}

/** "Carried play" / "EDM against the play" / "Close", plus " · upset" — the Games page verdict, from the winner's side. */
function verdictTag(d: TeamGame): string {
  if (!d.verdict) return "";
  const winner = d.won ? d.team : d.opp;
  const upset = underdogTag(d.won ? d.chance : 1 - d.chance);   // " · underdog" 35-49%, " · upset" under 35%
  const word = d.verdict === "coin flip" ? VERDICT_WORDS["coin flip"] : d.won ? VERDICT_WORDS[d.verdict] : `${winner} ${d.verdict === "earned" ? "carried the play" : "won against the play"}`;
  return word + upset;
}

const extraWord = (e: string) => (e === "OT" ? " in overtime" : e === "SO" ? " in a shootout" : "");

const rect = (x: number, y: number, w: number, h: number, fill: string, rx = 0, extra = "") =>
  `<rect x="${x}" y="${y}" width="${Math.max(0, w)}" height="${h}" rx="${rx}" fill="${fill}" ${extra}/>`;
const odd = (p: number) => (p > 0 && p < 0.005 ? "<1%" : p > 0.995 && p < 1 ? ">99%" : pct(p));

/** The away team, then the home team: every two-sided block on the card reads in this order (left to right). */
const sides = (d: TeamGame): [string, string] => (d.home ? [d.opp, d.team] : [d.team, d.opp]);

/** Both sides' replay shares as shown: whole percentages that add to 100 (or <1% / >99%). */
export function replayWords(d: TeamGame): { away: number; awayText: string; homeText: string; team: string } | null {
  if (!d.shots.length) return null;
  const [A] = sides(d), away = replayShare(d.shots, A);
  const shown = away > 0.995 && away < 1 ? 0.999 : away > 0 && away < 0.005 ? 0.001 : d.prelim ? Math.round(away * 20) / 20 : Math.round(away * 100) / 100;   // preliminary: nearest 5%
  const awayText = odd(shown), homeText = odd(1 - shown);
  return { away, awayText, homeText, team: A === d.team ? awayText : homeText };
}

/** Score line, away on the left and home on the right; the loser's number is greyed. Verdict pill underneath. */
function hero(d: TeamGame, x: number, y: number, w: number, o: { chip: number; num: number; pill: number }) {
  const [A, H] = sides(d), mid = x + w / 2;
  const score = (c: string) => (c === d.team ? d.gf : d.ga);
  const base = y + o.num * 0.77;
  const num = (nx: number, c: string, anchor: "end" | "start") => text(nx, base, String(score(c)),
    { size: o.num, family: HEAD, weight: 700, anchor, fill: score(c) === Math.max(d.gf, d.ga) ? C.ink : C.mid });
  const chipY = base - o.num * 0.36 + o.chip * 0.32;
  const gap = o.num * 0.34, dash = o.num * 0.29;
  // centred between the two sides, so the pill names who it is about
  const v = verdictTag(d).replace(/^Close/, "Close on the play").replace(VERDICT_WORDS.earned, `${d.team} carried the play`).replace(VERDICT_WORDS.stole, `${d.team} won against the play`);
  const vw = width(v, o.pill, BODY, 700) * 1.1 + o.pill * 1.5, ph = o.pill * 1.7, py = base + o.num * 0.2;
  const sub = py + ph / 2 + o.pill * 0.35;
  const extra = d.extra ? ` · ${d.extra}` : "";
  return coded(x, chipY, A, { size: o.chip, home: false }) + coded(x + w - chipWidth(o.chip), chipY, H, { size: o.chip, home: true })
    + num(mid - gap, A, "end") + num(mid + gap, H, "start")
    + rect(mid - dash / 2, base - o.num * 0.36, dash, Math.max(5, o.num * 0.07), C.mid)
    + (v ? rect(mid - vw / 2, py, vw, ph, C.white, ph / 2, `stroke="${C.mid}"`) + text(mid, sub, v, { size: o.pill, weight: 700, anchor: "middle" }) : "")
    + text(x, sub, `Away${extra}`, { size: o.pill * 0.8, fill: C.grey })
    + text(x + w, sub, "Home", { size: o.pill * 0.8, fill: C.grey, anchor: "end" });
}

/** "Same shots, played again": away share from the left, home share from the right; the card's team in ink. */
function replayBar(d: TeamGame, x: number, y: number, w: number, o: { head: number; value: number; bar: number }) {
  const r = replayWords(d)!, [A, H] = sides(d);
  const side = o.value * 4.1, bx = x + side, bw = w - 2 * side, by = y + o.head * 0.7;
  const split = bw * r.away, usAway = A === d.team;
  const ty = by + o.bar / 2 + o.value * 0.35;
  return text(x, y, "Same shots, played again", { size: o.head, family: HEAD, weight: 600 })
    + text(x + w, y, "share of replays each side wins", { size: o.head * 0.68, fill: C.grey, anchor: "end" })
    + rect(bx, by, bw, o.bar, C.zone, 6)
    + (usAway ? rect(bx, by, Math.max(6, split), o.bar, C.ink, 6) : rect(bx + Math.min(split, bw - 6), by, Math.max(6, bw - split), o.bar, C.ink, 6))
    + rect(bx + bw / 2 - 1, by - 6, 2, o.bar + 12, C.mid)
    + text(x, ty, `${A} ${r.awayText}`, { size: o.value, family: HEAD, weight: 700, fill: usAway ? C.ink : C.grey, max: side - 8 })
    + text(x + w, ty, `${r.homeText} ${H}`, { size: o.value, family: HEAD, weight: 700, fill: usAway ? C.grey : C.ink, anchor: "end", max: side - 8 });
}

/** Cumulative xG over the game, goals circled and named. Falls back to two total bars without a shot file. */
function race(d: TeamGame, x: number, y: number, w: number, h: number, o: { line: number; label: number; end: number; axis: number }) {
  if (!d.shots.length) {
    const [A, H] = sides(d), of = (c: string) => (c === d.team ? d.xgf : d.xga);
    const max = Math.max(d.xgf ?? 0, d.xga ?? 0, 0.1), bx = x + 90, bw = w - 180;
    return [A, H].map((c, i) => {
      const v = of(c), cy = y + 40 + i * 56;
      return coded(x, cy + 9, c, { size: 28, home: c === H }) + rect(bx, cy - 14, bw, 28, C.line, 5)
        + (v != null ? rect(bx, cy - 14, Math.max(3, (v / max) * bw), 28, c === d.team ? C.ink : C.zone, 5) : "")
        + text(x + w, cy + 10, v == null ? "–" : v.toFixed(1), { size: 30, family: HEAD, weight: 700, anchor: "end" });
    }).join("") + text(x, y + 160, "Shot-by-shot data for this game isn't published yet.", { size: o.axis, fill: C.grey });
  }
  const x0 = x + o.axis * 2.3, x1 = x + w - o.end * 4.4, y1 = y + h - o.axis * 1.9, y0 = y + 10;
  const end = Math.max(3600, ...d.shots.map((s) => s.t + 1));
  const lines = [d.opp, d.team].map((c) => {
    let v = 0;
    const pts = d.shots.filter((s) => s.team === c).map((s) => { v += s.xg; return { s, v }; });
    return { c, pts, total: v, us: c === d.team };
  });
  const max = Math.max(2, ...lines.map((l) => l.total)) * 1.18;
  const X = (t: number) => x0 + (t / end) * (x1 - x0), Y = (v: number) => y1 - (v / max) * (y1 - y0);
  let out = "";
  for (let v = 0; v <= max; v += max > 6 ? 2 : 1) out += `<line x1="${x0}" x2="${x1}" y1="${Y(v)}" y2="${Y(v)}" stroke="${C.line}"/>`
    + text(x0 - 10, Y(v) + o.axis * 0.35, String(v), { size: o.axis, fill: C.grey, anchor: "end" });
  ["1st", "2nd", "3rd", "OT"].forEach((n, i) => {
    const a = i * 1200, b = Math.min(end, a + 1200);
    if (a >= end) return;
    if (i) out += `<line x1="${X(a)}" x2="${X(a)}" y1="${y0}" y2="${y1}" stroke="${C.zone}" stroke-dasharray="4 6"/>`;
    // a short overtime has no room for its label next to "3rd"
    if (X(b) - X(a) > o.axis * 1.4) out += text((X(a) + X(b)) / 2, y1 + o.axis * 1.45, n, { size: o.axis, fill: C.grey, anchor: "middle" });
  });
  for (const l of lines) {
    let path = `M${X(0)} ${Y(0)}`;
    for (const q of l.pts) path += ` H${X(q.s.t)} V${Y(q.v)}`;
    out += `<path d="${path} H${X(end)}" fill="none" stroke="${l.us ? C.ink : C.mid}" stroke-width="${o.line}" stroke-linejoin="round"/>`;
  }
  // goal circles, then names nudged upwards until they stop colliding
  const dots = lines.flatMap((l) => l.pts.filter((q) => q.s.goal).map((q) => ({ cx: X(q.s.t), cy: Y(q.v), us: l.us, name: q.s.name + (q.s.pp && q.s.name ? " (PP)" : ""), t: q.s.t })))
    .sort((a, b) => a.t - b.t);
  const rad = o.line * 1.8, placed: { x: number; y: number; w: number }[] = [];
  let leads = "", marks = "", names = "";
  for (const g of dots) {
    marks += `<circle cx="${g.cx}" cy="${g.cy}" r="${rad}" fill="${C.white}" stroke="${g.us ? C.ink : C.mid}" stroke-width="${o.line}"/>`;
    const lw = width(g.name, o.label, BODY, 600) * 1.08, lx = Math.max(x0 + lw / 2, Math.min(x1 - lw / 2, g.cx));
    let ly = g.cy - o.label;
    const hit = () => placed.some((p) => Math.abs(p.x - lx) < (p.w + lw) / 2 + 10 && Math.abs(p.y - ly) < o.label * 1.8)
      || dots.some((q) => Math.abs(q.cx - lx) < lw / 2 + rad && Math.abs(q.cy - (ly - o.label * 0.35)) < o.label * 0.85);
    // above the goal first; when that collides, below it if there is room; else nudge upwards
    if (hit()) {
      const above = ly;
      for (const k of [1.7, 2.6]) { ly = g.cy + o.label * k; if (!hit() && ly < y1 - 2) break; ly = above; }
    }
    while (hit() && ly > y0 + o.label * 0.7) ly -= 4;
    placed.push({ x: lx, y: ly, w: lw });
    if (g.cy - ly > o.label * 1.4) leads += `<line x1="${g.cx}" x2="${g.cx}" y1="${g.cy - rad - 2}" y2="${ly + 5}" stroke="${C.zone}"/>`;
    names += text(lx, ly, g.name, { size: o.label, weight: 600, anchor: "middle", fill: g.us ? C.ink : C.grey })
      .replace("<text ", `<text paint-order="stroke" stroke="${C.ice}" stroke-width="5" stroke-linejoin="round" `);
  }
  const ends = lines.map((l) => ({ ...l, y: Y(l.total) })).sort((a, b) => a.y - b.y);
  if (ends[1].y - ends[0].y < o.end * 1.15) ends[1].y = ends[0].y + o.end * 1.15;
  return out + leads + marks + names + ends.map((e) => text(x1 + 12, e.y + o.end * 0.34, `${e.c} ${e.total.toFixed(1)}`,
    { size: o.end, family: HEAD, weight: 700, fill: e.us ? C.ink : C.grey })).join("");
}

export interface BarRow { name: string; sub: string; sub2?: string | null; v: number; lo: number | null; hi: number | null; tick: number | null; call: string; value: string;
  /** The tag's word when it isn't the call itself, and a row on the special-teams scale. */
  word?: string; unit?: boolean }
export interface RowSize { h: number; name: number; sub: number; value: number; nameW: number; valueW: number; bar: number; pill: number }

/** The site's player bar (as on a game page): grey usual range, a bar from zero to tonight, a tick at his typical night.
 *  Fixed scales (the same on every card): bars stop at the outer tick (max) and end in an arrow past it. */
export function playerRow(r: BarRow, x: number, cy: number, w: number, ext: number, max: number, ticks: number[], o: RowSize) {
  const out = r.call === "above" || r.call === "below";
  const col = r.call === "above" ? C.blue : r.call === "below" ? C.red : C.greyMark;
  const bx = x + o.nameW, bw = w - o.nameW - o.valueW, mid = bx + bw / 2;
  const X = (v: number) => mid + (Math.max(-max, Math.min(max, v)) / ext) * (bw / 2);
  const past = Math.abs(r.v) > max, xe = X(r.v), dir = r.v > 0 ? 1 : -1, ah = o.bar * 0.3;
  const pillW = o.pill * 5.1, pillH = o.pill * 1.7;
  const nameMax = o.nameW - (out ? pillW + 8 : 0) - 8;
  const nameSize = Math.min(o.name, Math.floor(o.name * (nameMax / (width(r.name, o.name, HEAD, 700) * 1.14))));
  const pillX = x + Math.min(nameMax, width(r.name, nameSize, HEAD, 700) * 1.12) + 15;
  // three lines (name, sub, sub2) are spaced by the type size; two keep their place in the row
  const ny = r.sub2 ? cy - o.sub * 0.55 : cy - o.h * 0.04;
  const sy = r.sub2 ? ny + o.sub * 1.25 : cy + o.h * 0.34;
  return text(x, ny, r.name, { size: nameSize, family: HEAD, weight: out ? 700 : 600 })
    + (out ? rect(pillX, ny - nameSize * 0.36 - pillH / 2, pillW, pillH, col, pillH / 2)
      + text(pillX + pillW / 2, ny - nameSize * 0.36 + o.pill * 0.36, r.word ?? r.call.toUpperCase(), { size: o.pill, weight: 700, fill: C.white, anchor: "middle" }) : "")
    + text(x, sy, r.sub, { size: o.sub, fill: C.grey, max: o.nameW - 8 })
    + (r.sub2 ? text(x, sy + o.sub * 1.2, r.sub2, { size: o.sub, fill: C.grey, max: o.nameW - 8 }) : "")
    + ticks.filter((t) => t % 1 === 0).map((t) => rect(mid + (t / ext) * (bw / 2) - 0.5, cy - o.h * 0.42, 1, o.h * 0.84, t === 0 ? C.mid : C.zone, 0, t === 0 ? "" : `opacity="0.7"`)).join("")
    + (r.lo != null && r.hi != null ? rect(X(r.lo), cy - o.bar / 2, Math.max(2, X(r.hi) - X(r.lo)), o.bar, C.zone, 4, `opacity="0.6"`) : "")
    + rect(Math.min(mid, xe), cy - o.bar * 0.19, Math.max(2, Math.abs(xe - mid)), o.bar * 0.38, col, 3)
    + (past ? `<path d="M${xe + dir * 2} ${cy - ah} l${dir * ah * 1.1} ${ah} l${-dir * ah * 1.1} ${ah} z" fill="${col}"/>` : "")
    + (r.tick != null ? rect(X(r.tick) - 1.25, cy - o.bar * 0.45, 2.5, o.bar * 0.9, C.ink) : "")
    + text(x + w, cy + o.value * 0.34, r.value, { size: o.value, family: HEAD, weight: out ? 700 : 600, fill: out ? col : C.ink, anchor: "end" });
}

/** The skaters furthest outside their usual range, and every goalie the team used, as bar rows with their scales. */
export function playerRows(b: Breakdown | null | undefined, prelim = false) {
  const dp = prelim ? 1 : 2;   // preliminary cards show xG to one decimal at most
  const all = b ? [...b.forwards, ...b.defence] : [];
  const outside = all.filter((l) => l.call === "above" || l.call === "below")
    .sort((a, c) => Math.abs(c.net - c.typical!) - Math.abs(a.net - a.typical!));
  // the power play and kill join only when they land outside their own range, ahead of the skaters; three rows in all
  const units = (b?.units ? [b.units.pp, b.units.pk] : []).filter((l) => l.call === "above" || l.call === "below");
  const unitRows: BarRow[] = units.map((l) => {
    const pp = l.kind === "pp", u = unitBar(l);
    return { name: pp ? "Power play" : "Penalty kill", sub: `${l.goals} ${pp ? (l.goals === 1 ? "goal" : "goals") : "against"} · xG ${pp ? "made" : "allowed"}, usual ${l.typical!.toFixed(dp)}`,
      v: u.v, lo: u.lo, hi: u.hi, tick: u.tick, call: l.call, value: l.xg.toFixed(dp), word: l.call === "above" ? "BETTER" : "WORSE", unit: true };
  });
  const shown = outside.slice(0, 3 - units.length);
  const skaters: BarRow[] = shown.map((l) => ({ name: shortName(l.name), sub: `${mmss(l.toi5)} 5v5 · ${l.g} G, ${l.ixg.toFixed(dp)} ixG`,
    v: l.net, lo: l.lo, hi: l.hi, tick: l.typical, call: l.call, value: signed(l.net, dp) }));
  const goalies: BarRow[] = (b?.goalies ?? []).map((g) => ({ name: shortName(g.name), sub: `${g.ga} GA on ${g.xga.toFixed(1)} xGA`,
    v: g.gsax, lo: g.lo, hi: g.hi, sub2: highDanger(g), tick: g.expected, call: g.call, value: signed(g.gsax, 1) }));
  const none = !all.length ? "Player ranges unavailable." : all.every((l) => l.call === "few games") ? "Too few games yet to know each skater's usual range."
    : "No skater was outside his usual 5v5 range.";
  // the base rate: how many would land outside on chance alone, so a few names aren't read as a story
  const rated = all.filter((l) => l.call !== "few games"), level = b?.level ?? 90;
  const chance = Math.round(rated.length * (b?.tuning?.outside ?? 1 - level / 100));
  const about = chance ? `about ${chance}` : "fewer than 1";
  const who = units.length === 2 ? "Power play and kill" : units.length ? (units[0].kind === "pp" ? "The power play" : "The penalty kill") : "";
  const base = !rated.length ? "" : who ? `${who}, and ${outside.length} of ${rated.length} skaters · chance alone puts ${about} skaters there`
    : `${outside.length} of ${rated.length} outside their usual · chance alone puts ${about} there`;
  return { skaters: [...unitRows, ...skaters], units, goalies, outside, shown, none, level, base, about, rated: rated.length,
    count: outside.length <= shown.length ? "" : units.length ? `${units.length + shown.length} of ${units.length + outside.length} shown` : `furthest ${shown.length} of ${outside.length}` };
}

/** A row on its own scale: a power play or kill runs 0 to 3 xG each way, a skater ±1.5. */
export const outsideRow = (r: BarRow, x: number, cy: number, w: number, o: RowSize) =>
  (r.unit ? playerRow(r, x, cy, w, UNIT_EXT, UNIT_MAX, UNIT_TICKS, o) : playerRow(r, x, cy, w, SKATER_EXT, SKATER_MAX, SKATER_TICKS, o));

/** One line of key pictures: a usual night / unusually good / unusually bad (and, with room, the tick). */
export function rowKey(x: number, y: number, size: number, withTick: boolean) {
  const s = size / 17, items: [0 | 1 | -1 | "tick", string][] = [[0, "usual night"], [1, "unusually good"], [-1, "unusually bad"], ...(withTick ? [["tick", "tick: usual night"]] as [["tick", string]] : [])];
  let at = x, out = "";
  for (const [k, label] of items) {
    out += keyPic(at + (k === -1 ? 12 * s : 0), y - size * 0.32, k, s) + text(at + 84 * s, y, label, { size, fill: C.text2 });
    at += 84 * s + width(label, size) + 22 * s;
  }
  return out;
}

/** Where the season stands, as two sentences: record and 5v5 xG share, then playoff odds and the pre-game chance. */
function seasonParts(d: TeamGame) {
  const v = d.play?.verdict, col = v === "good" ? C.blue : v === "bad" ? C.red : C.grey;
  const share = d.play?.xg.share ?? null;
  const words = v === "good" ? "clearly above 50%" : v === "bad" ? "clearly below 50%" : "still grey";
  const move = d.playoffs != null && d.playoffsBefore != null ? Math.round(d.playoffs * 100) - Math.round(d.playoffsBefore * 100) : null;   // from the shown (rounded) figures
  // When the nightly snapshots either side of this game are missing, the nearest ones span other games too: say their dates.
  const pd = d.playoffsDates;
  const odds = d.playoffs == null ? "" : `Playoff chance ${odd(d.playoffs)}${pd ? ` on ${day(pd.after)}` : ""}`
    + (move == null ? "" : move === 0 ? ", unchanged" : `, ${move > 0 ? "up" : "down"} ${Math.abs(move)} from ${odd(d.playoffsBefore!)}${pd ? ` on ${day(pd.before)}` : ""}`);
  return { col, share, words, odds, going: `${odd(d.chance)} to win going in` };
}

export function teamGameCard(d: TeamGame, level: number, notable?: Breakdown | null, format: Format = "landscape"): Post {
  const prelim = !!d.prelim;
  const tall = format === "portrait";
  const W = tall ? 1080 : 1200, H = tall ? 1350 : 675, pad = tall ? 56 : 48;
  const full = W - 2 * pad;
  const [A, Hm] = sides(d);
  const headline = `${d.team} ${d.won ? "beat" : "lost to"} ${d.opp} ${d.gf}–${d.ga}${extraWord(d.extra)}.`;
  const p = playerRows(notable, prelim);
  const season = seasonParts(d);
  const replay = replayWords(d);
  const title = (x: number, y: number, w: number, s: string, size: number, note = "") =>
    text(x, y, s, { size, family: HEAD, weight: 600 }) + (note ? text(x + w, y, note, { size: size * 0.68, fill: C.grey, anchor: "end" }) : "");
  const outsideTitle = `Outside their usual for ${d.team}`;
  const share = season.share == null ? [] : [{ s: ` · season ${d.shareWord ?? "5v5 xG share"} ` }, { s: pct(season.share, 1), weight: 700, fill: season.col }, { s: ` (${season.words})`, fill: C.text2 }];

  let body = header(W, pad, `${d.team} game · ${day(d.date)}${prelim ? " · preliminary" : ""}`) + band(pad, pad + 40, full, d.team);
  /** Goalie rows are taller when they carry the high-danger line. */
  const goalieRow = (R: RowSize): RowSize => (p.goalies.some((r) => r.sub2) ? { ...R, h: Math.round(R.sub * 4.3) } : R);
  if (tall) {
    const R: RowSize = { h: 52, name: 25, sub: 16, value: 25, nameW: 340, valueW: 90, bar: 30, pill: 12 };
    // built from the bottom up; the chart takes whatever height is left
    const G = goalieRow(R), panelY = 1146, gTop = 1134 - p.goalies.length * G.h;
    const gHead = p.goalies.length ? gTop - 14 : panelY + 12;
    const sTop = gHead - 48 - Math.max(1, p.skaters.length) * R.h + (p.skaters.length ? 0 : 12);
    const baseH = p.base ? 34 : 0;                       // the base-rate line under the title
    const sHead = sTop - (p.skaters.length ? 96 : 14) - baseH;   // room for the title, the base rate, the key line, then the rows
    body += hero(d, pad, 128, full, { chip: 70, num: 124, pill: 24 })
      + (replay ? replayBar(d, pad, 350, full, { head: 28, value: 36, bar: 30 }) : "")
      + title(pad, replay ? 462 : 372, full, "How the chances added up", 28, d.shots.length ? "expected goals · circles are goals" : "expected goals")
      + race(d, pad, replay ? 476 : 420, full, sHead - 42 - (replay ? 476 : 420), { line: 5, label: 20, end: 30, axis: 18 })
      + title(pad, sHead, full, outsideTitle, 28, [p.units.length ? "right of the tick is good · units 0 to 3 xG, skaters ±1.5" : "5v5 on-ice xG ± · same scale on every card", p.count].filter(Boolean).join(" · "))
      + (p.base ? text(pad, sHead + 34, p.base, { size: 20, fill: C.text2, max: full }) : "")
      + (p.skaters.length ? rowKey(pad, sTop - 38, 17, true) : "")
      + (p.skaters.length ? p.skaters.map((r, i) => outsideRow(r, pad, sTop + R.h / 2 + i * R.h, full, R)).join("")
        : text(pad, sTop + 22, p.none, { size: 22, fill: C.text2 }))
      + (p.goalies.length ? title(pad, gHead, full, "In net", 28, "goals saved above expected · a different scale (goals) · band = luck alone")
        + p.goalies.map((r, i) => playerRow(r, pad, gTop + G.h / 2 + i * G.h, full, GOALIE_EXT, GOALIE_MAX, GOALIE_TICKS, G)).join("") : "")
      + rect(pad, panelY, full, 92, C.white, 12, `stroke="${C.line}"`)
      + runs(pad + 24, panelY + 38, [{ s: `${d.team} ${d.record}` }, ...share], 24)
      + text(pad + 24, panelY + 73, [season.odds, season.going].filter(Boolean).join(" · "), { size: 22, fill: C.text2, max: full - 48 });
  } else {
    const lw = 600, rx = 688, rw = W - pad - rx;
    const R: RowSize = { h: 46, name: 20, sub: 13, value: 20, nameW: 214, valueW: 62, bar: 26, pill: 10 };
    const sTop = p.skaters.length ? 150 : 128, gHead = sTop + Math.max(1, p.skaters.length) * R.h + 34, gTop = gHead + 10;
    const G = goalieRow(R), panelY = p.goalies.length ? gTop + p.goalies.length * G.h + 14 : gHead;
    const panelLines = [season.odds, season.going].filter(Boolean);
    body += hero(d, pad, 98, lw, { chip: 44, num: 76, pill: 17 })
      + (replay ? replayBar(d, pad, 238, lw, { head: 20, value: 25, bar: 20 }) : "")
      + title(pad, replay ? 308 : 250, lw, "How the chances added up", 20, d.shots.length ? "expected goals · circles are goals" : "expected goals")
      + race(d, pad, replay ? 316 : 276, lw, 594 - (replay ? 316 : 276), { line: 3.5, label: 14, end: 20, axis: 13 })
      + title(rx, 116, rw, outsideTitle, 20, p.rated ? `${p.outside.length} of ${p.rated}${p.units.length ? " skaters" : ""} · chance: ${p.about}` : "5v5 on-ice xG ±")
      + (p.skaters.length ? rowKey(rx, 140, 13, false) : "")
      + (p.skaters.length ? p.skaters.map((r, i) => outsideRow(r, rx, sTop + R.h / 2 + i * R.h, rw, R)).join("")
        : text(rx, sTop + 20, p.none, { size: 16, fill: C.text2, max: rw }))
      + (p.goalies.length ? title(rx, gHead, rw, "In net", 20, "saved above expected · in goals")
        + p.goalies.map((r, i) => playerRow(r, rx, gTop + G.h / 2 + i * G.h, rw, GOALIE_EXT, GOALIE_MAX, GOALIE_TICKS, G)).join("") : "")
      + rect(rx, panelY, rw, 592 - panelY, C.white, 10, `stroke="${C.line}"`)
      + runs(rx + 16, panelY + 28, [{ s: `${d.team} ${d.record}`, weight: 700 }], 18)
      + (season.share == null ? "" : runs(rx + 16, panelY + 54, [{ s: `Season ${d.shareWord ?? "5v5 xG share"} ` }, { s: pct(season.share, 1), weight: 700, fill: season.col }, { s: ` (${season.words})`, fill: C.text2 }], 16))
      + panelLines.map((s, i) => text(rx + 16, panelY + 80 + i * 24, s, { size: 16, fill: C.text2, max: rw - 32 })).join("");
  }
  const note = tall
    ? `${prelim ? "Preliminary: numbers may shift slightly. " : ""}${d.shots.length ? "Replays: each shot scores at its xG. " : ""}Skaters: band = ${notable?.tuning ? "at least " : ""}${often(level)} of his ordinary nights${notable?.tuning ? " (wide: the feed's shifts are rough)" : ""}, tick = his usual. Goalies: band = an average goalie's luck, tick = talent. Same scales on every card. Not affiliated with the NHL.`
    : `${prelim ? "Preliminary: numbers may move slightly. " : ""}${d.shots.length ? "Replays: each shot scores at its xG. " : ""}Skaters: band ${often(level)} ordinary nights, tick his usual. Goalies: band luck, tick talent. Not affiliated with the NHL.`;
  body += footer(W, H, pad, note, tall);

  const lastName = (name: string) => last(name);
  const goals = d.scorers.length ? [...new Set(d.scorers)].map((n) => `${n}${d.scorers.filter((x) => x === n).length > 1 ? ` (${d.scorers.filter((x) => x === n).length})` : ""}`).join(", ") : "None";
  const than = (l: { call: string }) => (l.call === "above" ? "better" : "worse"), [u1, u2] = p.units;
  const unitsLine = !u1 ? "" : u2 ? (u1.call === u2.call ? `Power play and penalty kill both ${than(u1)} than usual.` : `Power play ${than(u1)} than usual, penalty kill ${than(u2)}.`)
    : `${u1.kind === "pp" ? "Power play" : "Penalty kill"} ${than(u1)} than usual: ${u1.goals} ${u1.kind === "pp" ? (u1.goals === 1 ? "goal" : "goals") : "against"} on ${u1.xg.toFixed(1)} expected.`;
  const list = (call: string) => p.outside.filter((l) => l.call === call).slice(0, 3).map((l) => `${lastName(l.name)} ${signed(l.net, 2)}`).join(", ");
  const parts: CaptionParts = {
    lines: [
      headline,
      prelim ? "Preliminary: drawn right after the game; the numbers can still shift a little." : "",
      prelim && d.verdictHeld ? "Too close to call on the play yet." : "",
      shotsLine(d) ? `${shotsLine(d)}.${/upset/.test(verdictTag(d)) ? ` An upset: ${d.won ? d.team : d.opp} had a ${pct(d.won ? d.chance : 1 - d.chance)} chance to win going in.` : ""}` : "",
      replay ? `Play the same shots again and ${d.team} wins ${replay.team} of the time.` : "",
      unitsLine,   // one line, so a length limit can't keep the good unit and drop the bad one
      list("above") ? `Above their usual: ${list("above")}.` : "",
      list("below") ? `Below their usual: ${list("below")}.` : "",
      p.rated && p.outside.length ? `${p.outside.length} of ${p.rated} skaters were outside their usual; chance alone puts ${p.about} there.` : "",
      ...(notable?.goalies ?? []).map((g) => `${lastName(g.name)}: ${g.ga} goal${g.ga === 1 ? "" : "s"} on ${g.xga.toFixed(1)} expected (${signed(g.gsax)}).`),
      d.scorers.length ? `Goals: ${goals}.` : "",
      season.share != null ? `Season: ${d.record}, ${d.shareWord ?? "5v5 xG share"} ${pct(season.share, 1)}.` : "",
    ],
    must: 1, link: `${SITE}/game/${d.id}`, team: d.team,
  };
  const alt = `${headline} Away team ${A} on the left, home team ${Hm} on the right.`
    + (replay ? ` Replaying the same shots, ${A} wins ${replay.awayText} and ${Hm} ${replay.homeText}.` : "")
    + (d.xgf != null && d.xga != null ? ` Expected goals: ${A} ${(d.home ? d.xga : d.xgf).toFixed(1)}, ${Hm} ${(d.home ? d.xgf : d.xga).toFixed(1)}${d.shots.length ? ", charted through the game with goals marked" : ""}.` : "")
    + ` Bars for ${d.team} ${p.units.length ? "special-teams units and " : ""}players outside their usual range and for the goalie${p.goalies.length > 1 ? "s" : ""}, and the season so far.`;
  return { kind: `${prelim ? "postgame" : "team-game"}-${d.team}-${d.id}`, title: `${d.team} ${prelim ? "post-game" : "game"}`, due: false, why: prelim ? "Post-game, preliminary" : "On demand", svg: svg(W, H, body), size: [W, H], format, parts, caption: fullCaption(parts), alt };
}
