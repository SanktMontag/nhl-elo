// Award watch: who the model would pick for each trophy, and how sure it is. Every candidate's value is goals above an
// average player this season with a standard error (the same numbers as pELO), so a candidate's "chance of being the
// best" is the share of simulated seasons, with each value drawn from its own range, in which he comes out on top.
// It is the model's on-ice view, not a prediction of the vote. Plain TypeScript, no React.

import type { GoalieRow, PlayerInfo, RatingRow, SkaterRow } from "../data.ts";
import { goaliePelo, skaterPelo } from "./pelo.ts";
import { isRookie } from "./rookie.ts";
import { FORWARDS } from "./skaters.ts";

export type AwardKey = "hart" | "norris" | "selke" | "vezina" | "calder";

export interface Award { key: AwardKey; trophy: string; who: string; measure: string; blurb: string }
export const AWARDS: Award[] = [
  { key: "hart", trophy: "Hart", who: "Most valuable player", measure: "goals above an average player",
    blurb: "Every skater and goalie, ranked by goals above an average player this season: 5v5, power play, penalty kill and finishing for skaters, goals saved for goalies (the same number as pELO, in goals instead of per game)." },
  { key: "norris", trophy: "Norris", who: "Best defenceman", measure: "goals above an average player",
    blurb: "Defencemen only, on the same goals-above-average number: 5v5 offence and defence, special teams and finishing." },
  { key: "selke", trophy: "Selke", who: "Best defensive forward", measure: "goals prevented",
    blurb: "Forwards only, on defence alone: the chances against his team prevents at 5v5 (his 5v5 defence rating times his 5v5 minutes) plus on the penalty kill. Offence doesn't count." },
  { key: "vezina", trophy: "Vezina", who: "Best goalie", measure: "goals saved above an average goalie",
    blurb: "Goalies only: goals saved above what an average goalie would allow on the same shots, using the model's talent rating, which pulls small samples toward average." },
  { key: "calder", trophy: "Calder", who: "Best rookie", measure: "goals above an average player",
    blurb: "Rookies by the NHL's own rule (the R tag), skaters and goalies, on the same goals-above-average number as the Hart." },
];

export interface Candidate {
  id: number; name: string; team: string; pos: string; gp: number; toi: number;
  value: number; se: number; rookie: boolean;
  /** Share of simulations in which he is the best, 0–1. */
  chance: number;
}
export interface AwardBoard { award: Award; rows: Candidate[]; field: number; /** players whose chance is at least `REAL_SHOT` */ contenders: number }

/** A candidate with at least this chance of being the best counts as having a real shot. */
export const REAL_SHOT = 0.05;
const DRAWS = 20000;

/** Small seeded generator so a page reload gives the same percentages. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Share of draws in which each candidate is the top value, each drawn from Normal(value, se). */
export function chances(c: { value: number; se: number }[], seed = 1): number[] {
  const r = rng(seed), wins = new Array<number>(c.length).fill(0);
  if (!c.length) return wins;
  for (let d = 0; d < DRAWS; d++) {
    let best = -Infinity, at = 0;
    for (let i = 0; i < c.length; i++) {
      const u = r(), v = r();
      const g = Math.sqrt(-2 * Math.log(u || 1e-12)) * Math.cos(2 * Math.PI * v);
      const x = c[i].value + c[i].se * g;
      if (x > best) { best = x; at = i; }
    }
    wins[at] += 1;
  }
  return wins.map((w) => w / DRAWS);
}

export interface AwardInput {
  skaters: SkaterRow[]; goalies: GoalieRow[]; ratings: RatingRow[]; info: Map<number, PlayerInfo>; season: number | string;
  /** Minimum ice time (all situations, minutes) for skaters; goalies need 5 games' worth of minutes. */
  minToi: number;
}

type Raw = { id: number; name: string; team: string; pos: string; gp: number; toi: number; value: number; se: number; rookie: boolean };

function pool(o: AwardInput) {
  const rate = new Map(o.ratings.map((r) => [r.player_id, r]));
  const skaters = o.skaters.filter((s) => s.toi >= o.minToi).map((s) => ({ s, r: rate.get(s.player_id), p: skaterPelo(s, rate.get(s.player_id)) }));
  const goalies = o.goalies.filter((g) => g.toi >= 300).map((g) => ({ g, p: goaliePelo(g, rate.get(g.player_id)) }));
  return { rate, skaters, goalies };
}

const skaterRaw = (s: SkaterRow, value: number, se: number, rookie: boolean): Raw => ({ id: s.player_id, name: s.name, team: s.team, pos: s.pos, gp: s.gp, toi: s.toi, value, se, rookie });
const goalieRaw = (g: GoalieRow, value: number, se: number, rookie: boolean): Raw => ({ id: g.player_id, name: g.name, team: g.team, pos: "G", gp: g.gp, toi: g.toi, value, se, rookie });

function board(award: Award, raws: Raw[], top = 10): AwardBoard {
  // only the 40 with the highest mean + 2 SE can plausibly finish first; the rest are left out of the simulation
  const kept = [...raws].sort((a, b) => b.value + 2 * b.se - (a.value + 2 * a.se)).slice(0, 40);
  const ch = chances(kept, 7);
  const rows = kept.map((k, i) => ({ ...k, chance: ch[i] })).sort((a, b) => b.chance - a.chance || b.value - a.value);
  return { award, rows: rows.slice(0, top), field: raws.length, contenders: rows.filter((r) => r.chance >= REAL_SHOT).length };
}

export function awardBoards(o: AwardInput): AwardBoard[] {
  const { skaters, goalies } = pool(o);
  const A = (k: AwardKey) => AWARDS.find((a) => a.key === k)!;
  const isRook = (id: number) => { const i = o.info.get(id); return isRookie(i?.birth_date, i?.nhl_gp, o.season) === true; };
  const sk = skaters.filter((x) => x.p && x.p.goalsSe != null).map((x) => skaterRaw(x.s, x.p!.goals, x.p!.goalsSe!, isRook(x.s.player_id)));
  const gk = goalies.filter((x) => x.p && x.p.goalsSe != null).map((x) => goalieRaw(x.g, x.p!.goals, x.p!.goalsSe!, isRook(x.g.player_id)));
  const selke: Raw[] = [];
  for (const { s, r } of skaters) {
    if (!FORWARDS.has(s.pos) || !r || r.ev_def == null || r.ev_def_se == null || r.ev_toi == null) continue;
    const pk = r.pk != null && r.pk_se != null && (r.pk_toi ?? 0) > 0;
    const v = (r.ev_def * r.ev_toi) / 60 + (pk ? (r.pk! * r.pk_toi!) / 60 : 0);
    const se = Math.sqrt(((r.ev_def_se * r.ev_toi) / 60) ** 2 + (pk ? ((r.pk_se! * r.pk_toi!) / 60) ** 2 : 0));
    selke.push(skaterRaw(s, v, se, isRook(s.player_id)));
  }
  const vezina = gk;
  return [
    board(A("hart"), [...sk, ...gk]),
    board(A("norris"), sk.filter((r) => r.pos === "D")),
    board(A("selke"), selke),
    board(A("vezina"), vezina),
    board(A("calder"), [...sk, ...gk].filter((r) => r.rookie)),
  ];
}
