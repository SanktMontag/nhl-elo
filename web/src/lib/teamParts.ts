// What's behind a team's rating, on the Teams page: offence, defence, special teams and goaltending (output/xg/team_parts.csv,
// written by src/nhl_elo/xg/parts.py, goals per game against an average team), plus "everything else": the rest of the ELO.
// So the five always add up to the team's ELO. Also the page's unit: goals over a season, or ELO points. Display only.
// Plain TypeScript, no React.

import { ELO_PER_GOAL } from "./pelo.ts";
import { z } from "./confidence.ts";

export type Unit = "goals" | "elo";
export type PartKey = "offense" | "defense" | "special" | "goaltending" | "rest";
export const PARTS: { key: PartKey; name: string; short: string }[] = [
  { key: "offense", name: "Offence", short: "Off" }, { key: "defense", name: "Defence", short: "Def" },
  { key: "special", name: "Special teams", short: "Spec" }, { key: "goaltending", name: "Goaltending", short: "Goalie" },
  { key: "rest", name: "Everything else", short: "Else" },
];

/** team_parts.csv: one row per team with a game this season. */
export interface TeamPartsRow {
  team: string; season: number; games: number; offense: number; defense: number; special: number; goaltending: number;
  offense_sd: number; defense_sd: number; special_sd: number; goaltending_sd: number;
  /** Games in this season's schedule. */
  season_games: number;
}
export interface PartValue { v: number; /** Null for "everything else": it has no range, so never a colour. */ sd: number | null }
export interface TeamPartsView { code: string; name: string; elo: number; parts: Record<PartKey, PartValue> }

/** Each team's five parts, in goals per game. Null until every team has a row and a usual lineup, so all are on one footing. */
export function teamParts(teams: { code: string; name: string; elo: number; lineup: number | null }[], rows: TeamPartsRow[]): TeamPartsView[] | null {
  const by = new Map(rows.map((r) => [r.team, r]));
  if (!teams.length || teams.some((t) => t.lineup == null || !Number.isFinite(by.get(t.code)?.offense))) return null;
  return teams.map((t) => {
    const r = by.get(t.code)!;
    const four = r.offense + r.defense + r.special + r.goaltending;
    return {
      code: t.code, name: t.name, elo: t.elo, parts: {
        offense: { v: r.offense, sd: r.offense_sd }, defense: { v: r.defense, sd: r.defense_sd },
        special: { v: r.special, sd: r.special_sd }, goaltending: { v: r.goaltending, sd: r.goaltending_sd },
        rest: { v: (t.elo - 1500) / ELO_PER_GOAL - four, sd: null },
      },
    };
  });
}

export type Call = "good" | "bad" | "even";
/** Clear of average at the reader's confidence level? */
export const call = (p: PartValue): Call => (p.sd == null || Math.abs(p.v) <= z() * p.sd ? "even" : p.v > 0 ? "good" : "bad");

export const signed = (v: number): string => { const n = Math.abs(v).toFixed(0); return n === "0" ? "0" : (v > 0 ? "+" : "−") + n; };
/** Goals per game as goals over a season or as ELO points. */
export const inUnit = (perGame: number, unit: Unit, seasonGames: number): number => perGame * (unit === "elo" ? ELO_PER_GOAL : seasonGames);
/** A difference in ELO points (base, lineup, season change) in the chosen unit. */
export const eloIn = (points: number, unit: Unit, seasonGames: number): number => (unit === "elo" ? points : (points / ELO_PER_GOAL) * seasonGames);
/** A team's rating as shown: 1583, or +50 goals. */
export const rating = (elo: number, unit: Unit, seasonGames: number): string => (unit === "elo" ? String(elo) : signed(eloIn(elo - 1500, unit, seasonGames)));

const list = (names: string[]) => (names.length <= 2 ? names.join(" and ") : `${names[0]}, ${names[1]} and ${names.length - 2} more`);
/** One line on who stands out: the part with the clearest leader, then any part where nobody is clear of average. */
export function partsHeadline(teams: TeamPartsView[]): string {
  const rated = PARTS.filter((p) => p.key !== "rest");
  const clear = rated.map((p) => ({ p, good: teams.filter((t) => call(t.parts[p.key]) === "good").sort((a, b) => b.parts[p.key].v - a.parts[p.key].v),
    any: teams.some((t) => call(t.parts[p.key]) !== "even") }));
  const best = clear.filter((c) => c.good.length).sort((a, b) => b.good[0].parts[b.p.key].v - a.good[0].parts[a.p.key].v)[0];
  const none = clear.filter((c) => !c.any).map((c) => c.p.name.toLowerCase());
  if (none.length === rated.length) return "No team is clear of average in any part yet.";
  const lead = best ? `${list(best.good.map((t) => t.code))} ${best.good.length === 1 ? "stands" : "stand"} out on ${best.p.name.toLowerCase()}.` : "";
  const quiet = none.length ? `Nobody is clear of average in ${list(none)}.` : "";
  return [lead, quiet].filter(Boolean).join(" ") || "No team is clearly above average in any part.";
}

const KEY = "nhl-elo:team-unit";
export function savedUnit(): Unit {
  try { return globalThis.localStorage?.getItem(KEY) === "elo" ? "elo" : "goals"; } catch { return "goals"; }
}
export function saveUnit(u: Unit) {
  try { globalThis.localStorage?.setItem(KEY, u); } catch { /* private mode: keep it for this visit only */ }
}
