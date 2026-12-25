/** "Where players like him ended up": the players most like him at his age, then and a few years later. Everything comes
 *  from career.json. Tested on past players (rated 2011-12 to 2020-21, ages 19 to 25): the middle match's later offence and defence
 *  missed by less than the middle of everyone that age, and on the whole by less than assuming his rating stays put. */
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
