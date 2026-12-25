/** "Where players like him ended up": the players most like him at his age, then and a few years later. Everything comes
 *  from career.json. Tested on past players (rated 2011-12 to 2020-21, ages 19 to 25): the middle match's later offence and defence
 *  missed by less than the middle of everyone that age, and on the whole by less than assuming his rating stays put. */
import { z } from "./confidence.ts";
import { seasonsOf, seasonAge, quantile, type CareerFile, type Now } from "./career.ts";

export const AGES = [19, 25] as const;         // younger: too few to match with; older: more leave the league than develop
export const MATCHES = 30;
export const LATER = [2, 5] as const;          // years after the age he is matched at
const MIN_POOL = 60, MIN_SHOWN = 12;
const MIN_LATER = 1000;                        // 5v5 minutes across the later seasons
const RECENT = 3;                              // seasons behind his scoring and ice time
const WEIGHTS = [1, 1, 1, 1, 2];               // points/60, ixG/60, 5v5 minutes a game, offence, defence

export interface Est { v: number; se: number }
export interface Match { id: number; then: { off: Est; def: Est }; later: { off: Est; def: Est } | null }
export interface Outlook { age: number; season: number; me: { off: Est; def: Est }; shown: Match[]; gone: number[]; from: number; to: number }

interface Rated { season: number; age: number; minutes: number; off: Est; def: Est }

function rated(file: CareerFile, id: number, birth: string | null, now: Now | null): Rated[] {
  const rows = (file.players[id]?.i ?? []).filter((r) => r[0] > 20102011)
    .map((r): Rated => ({ season: r[0], age: r[1], minutes: r[4], off: { v: r[5], se: r[6] }, def: { v: r[7], se: r[8] } }));
  if (birth && now?.impact && now.season > file.through && now.impact.minutes >= file.min_5v5) {
    rows.push({ season: now.season, age: seasonAge(birth, now.season), minutes: now.impact.minutes, off: now.impact.off, def: now.impact.def });
  }
  return rows;
}

/** What a player is matched on, over his seasons up to `at` (his rated season). */
function features(seasons: { season: number; age: number; gp: number; p60: number; x60: number }[], ratings: Rated[], at: Rated): number[] | null {
  const recent = seasons.filter((s) => s.age > at.age - RECENT && s.age <= at.age);
  const gp = new Map(recent.map((s) => [s.season, s.gp]));
  const games = recent.reduce((t, s) => t + s.gp, 0);
  const iced = ratings.filter((r) => gp.has(r.season)), icedGames = iced.reduce((t, r) => t + gp.get(r.season)!, 0);
  if (!games || !icedGames) return null;
  return [
    recent.reduce((t, s) => t + s.gp * s.p60, 0) / games, recent.reduce((t, s) => t + s.gp * s.x60, 0) / games,
    iced.reduce((t, r) => t + r.minutes, 0) / icedGames, at.off.v, at.def.v,
  ];
}

/** Average rating over the later seasons, weighted by minutes. The margin is a single season's: the seasons share a
 *  starting point, so they don't count as separate evidence. */
function later(ratings: Rated[], age: number): Match["later"] {
  const rows = ratings.filter((r) => r.age >= age + LATER[0] && r.age <= age + LATER[1]);
  const minutes = rows.reduce((t, r) => t + r.minutes, 0);
  if (minutes < MIN_LATER) return null;
  const mean = (get: (r: Rated) => number) => rows.reduce((t, r) => t + r.minutes * get(r), 0) / minutes;
  return { off: { v: mean((r) => r.off.v), se: mean((r) => r.off.se) }, def: { v: mean((r) => r.def.v), se: mean((r) => r.def.se) } };
}

export function outlook(file: CareerFile, id: number, birth: string, now: Now | null): Outlook | null {
  const mine = rated(file, id, birth, now), at = mine.at(-1);
  // his latest rating has to be from this season or the last one
  if (!at || (now && Math.floor(now.season / 10000) - Math.floor(at.season / 10000) > 1) || at.age < AGES[0] || at.age > AGES[1]) return null;
  const me = features(seasonsOf(file, id, birth, now), mine, at);
  if (!me) return null;

  const pool: { id: number; x: number[]; at: Rated; ratings: Rated[] }[] = [];
  for (const key of Object.keys(file.players)) {
    const other = Number(key);
    if (other === id) continue;
    const ratings = rated(file, other, null, null), then = ratings.find((r) => r.age === at.age);
    // only players whose later seasons have all been played
    if (!then || Math.floor(then.season / 10000) + LATER[1] > Math.floor(file.through / 10000)) continue;
    const x = features(seasonsOf(file, other, "", null), ratings, then);
    if (x) pool.push({ id: other, x, at: then, ratings });
  }
  if (pool.length < MIN_POOL) return null;

  const sd = me.map((_, k) => {
    const m = pool.reduce((t, p) => t + p.x[k], 0) / pool.length;
    return Math.sqrt(pool.reduce((t, p) => t + (p.x[k] - m) ** 2, 0) / pool.length) || 1;
  });
  const gap = (x: number[]) => x.reduce((t, v, k) => t + WEIGHTS[k] * ((v - me[k]) / sd[k]) ** 2, 0);
  const closest = pool.map((p) => ({ p, d: gap(p.x) })).sort((a, b) => a.d - b.d).slice(0, MATCHES)
    .map(({ p }): Match => ({ id: p.id, then: { off: p.at.off, def: p.at.def }, later: later(p.ratings, at.age) }));
  const shown = closest.filter((m) => m.later);
  return shown.length < MIN_SHOWN ? null : {
    age: at.age, season: at.season, me: { off: at.off, def: at.def }, shown, gone: closest.filter((m) => !m.later).map((m) => m.id),
    from: at.age + LATER[0], to: at.age + LATER[1],
  };
}

export type End = "off" | "def";
/** The middle match, then and later. */
export const middle = (o: Outlook, end: End) => ({ then: quantile(o.shown.map((m) => m.then[end].v), 0.5), later: quantile(o.shown.map((m) => m.later![end].v), 0.5) });

/** The two best and two worst later on, and who rose and fell the most from then to later. */
export function standouts(o: Outlook, end: End) {
  const by = [...o.shown].sort((a, b) => b.later![end].v - a.later![end].v);
  const moved = [...o.shown].sort((a, b) => (b.later![end].v - b.then[end].v) - (a.later![end].v - a.then[end].v));
  return { best: by.slice(0, 2), worst: by.slice(-2).reverse(), rose: moved[0], fell: moved[moved.length - 1] };
}

const MOVED = 0.03, MOST = 0.6;   // "usually": the middle match moved this much, and this share of them went that way
export function trend(o: Outlook, end: End): "usually improved" | "usually slipped" | "mostly held steady" {
  const m = middle(o, end), d = m.later - m.then;
  const rose = o.shown.filter((p) => p.later![end].v > p.then[end].v).length / o.shown.length;
  return d > MOVED && rose >= MOST ? "usually improved" : d < -MOVED && rose <= 1 - MOST ? "usually slipped" : "mostly held steady";
}

/** Same call as the role dots: better or worse when his range clears average, `lean` when it only leans, else even. */
export function call({ v, se }: Est): { side: "good" | "bad" | "even"; lean: boolean } {
  const s = Math.abs(v / se), clear = s > z(), lean = !clear && s > 1;
  return { side: clear || lean ? (v > 0 ? "good" : "bad") : "even", lean };
}

// ---- drawing: one row of dots, for the player page and the post card
export const SPAN = 0.4;                      // the axis runs from -SPAN to +SPAN xG per 60; further out sits at the edge
const BIN = 0.025;                            // one column of dots per BIN
const bin = (v: number) => Math.min(SPAN / BIN - 1, Math.max(-SPAN / BIN, Math.floor(v / BIN)));

export interface RowSize { x: (v: number) => number; r: number; step: number; char: number; line: number; left: number; right: number }
export interface RowDot { id: number; x: number; y: number; est: Est; named: boolean }
export interface RowLabel { text: string; cx: number; y: number; half: number; dotX: number; dotTop: number }

/** Dots a player each, stacked in columns with the named ones on top. With `label`, each name sits over its own column,
 *  lifted clear of taller columns beside it and of names already placed; two in one column share a label.
 *  y is measured up from the row's axis (negative); `size.char` is a letter's rough width, `size.line` a label's height. */
export function dotRow(rows: { id: number; est: Est }[], names: Map<number, string>, size: RowSize, label: boolean) {
  const { r, step } = size, columns = new Map<number, { id: number; est: Est }[]>();
  for (const p of rows) columns.set(bin(p.est.v), [...(columns.get(bin(p.est.v)) ?? []), p]);
  const at = (b: number) => size.x((b + 0.5) * BIN), top = (n: number) => -2 - n * step;
  const dots: RowDot[] = [], tags: { x: number; top: number; text: string; v: number }[] = [];
  for (const [b, col] of columns) {
    col.sort((a, c) => Number(names.has(a.id)) - Number(names.has(c.id)) || a.est.v - c.est.v).forEach((p, i) => {
      const x = at(b), y = -2 - r - i * step, name = names.get(p.id);
      dots.push({ id: p.id, x, y, est: p.est, named: name !== undefined });
      if (name === undefined || !label) return;
      const same = tags.find((t) => t.x === x);
      if (same) Object.assign(same, { top: y - r, text: `${same.text}, ${name}` });
      else tags.push({ x, top: y - r, text: name, v: p.est.v });
    });
  }
  const labels: RowLabel[] = [];
  for (const t of tags.sort((a, b) => Math.abs(b.v) - Math.abs(a.v))) {
    const half = t.text.length * size.char / 2 + 3, cx = Math.min(size.right - half, Math.max(size.left + half, t.x));
    let y = t.top - 0.4 * size.line;
    for (const [b, col] of columns) if (at(b) + r > cx - half && at(b) - r < cx + half) y = Math.min(y, top(col.length) - 0.3 * size.line);
    while (labels.some((p) => p.cx - p.half < cx + half && p.cx + p.half > cx - half && Math.abs(p.y - y) < size.line)) y -= 2;
    labels.push({ text: t.text, cx, y, half, dotX: t.x, dotTop: t.top });
  }
  const height = -Math.min(0, ...[...columns.values()].map((c) => top(c.length)), ...labels.map((l) => l.y - 0.8 * size.line));
  return { dots, labels, height };
}
