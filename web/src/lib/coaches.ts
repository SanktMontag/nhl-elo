// Coaches: what a team's ELO did under each head coach (coach_stints.csv, written by `nhl coaches`), and how to word it.
// The grey band is where stretches of the same length usually land, for any team under any coach, at the reader's confidence
// level. The wording is about the team, never the coach, and it is never blue or red: the ELO includes the roster, the goalies
// and luck, and one coach can't be told apart from those. Plain TypeScript, no React.

import { getLevel, type Level } from "./confidence.ts";

export interface CoachStint {
  franchise: number; stint: number; coach: string; slug: string; start: string; end: string; first_game: number; last_game: number;
  gp: number; w: number; l: number; otl: number;   // gp counts playoff games; the record is the regular season's
  gain: number;        // ELO won or lost in games (the off-season pull to 1500 isn't in it)
  xg_pct: number;      // share of the 5v5 expected goals
  current: number;     // 1 = the team's coach now
  from_start: number;  // 1 = he was already there when the names start, in 2009-10
  lo50: number; hi50: number; lo68: number; hi68: number; lo80: number; hi80: number; lo90: number; hi90: number; lo95: number; hi95: number;
}

/** coach_seasons.csv: one stint's games in one season. */
export type CoachSeason = Pick<CoachStint, "franchise" | "stint" | "coach" | "slug" | "gp" | "w" | "l" | "otl" | "gain" | "xg_pct"> & { season: number };

/** The usual swing over as many games as he coached, at a confidence level. */
export const swing = (s: CoachStint, l: Level = getLevel()): [number, number] => [s[`lo${l}`], s[`hi${l}`]];

/** 1 = the ELO rose more than it usually does over that many games, -1 = fell more, 0 = inside the usual swing. */
export function moved(s: CoachStint, l: Level = getLevel()): 1 | 0 | -1 {
  const [lo, hi] = swing(s, l);
  return s.gain > hi ? 1 : s.gain < lo ? -1 : 0;
}

/** "clearly rose" / "likely fell" / "leans up": the words follow the confidence level, as everywhere on the site. */
export function movedVerb(dir: 1 | -1, l: Level = getLevel()): string {
  if (l >= 80) return `${l >= 90 ? "clearly" : "likely"} ${dir > 0 ? "rose" : "fell"}`;
  return dir > 0 ? "leans up" : "leans down";
}

/** "Lane Lambert" → "Lambert", "Martin St. Louis" → "St. Louis". */
export const surname = (name: string): string => (name.includes("/") ? name.split("/").map(surname).join("/") : name.split(" ").slice(1).join(" ") || name);

const and = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** "The ELO clearly rose under Bednar and clearly fell under Sacco." */
export function headline(stints: CoachStint[], l: Level = getLevel()): string {
  const up = stints.filter((s) => moved(s, l) > 0).map((s) => surname(s.coach)), down = stints.filter((s) => moved(s, l) < 0).map((s) => surname(s.coach));
  if (!up.length && !down.length) return `The ELO stayed inside the usual swing under ${stints.length === 1 ? "him" : "all of them"}.`;
  return `The ELO ${[up.length ? `${movedVerb(1, l)} under ${and(up)}` : "", down.length ? `${movedVerb(-1, l)} under ${and(down)}` : ""].filter(Boolean).join("; it ")}.`;
}

/** For a coach's page: "The ELO clearly rose with the Colorado Avalanche.", or that it stayed inside the usual swing. */
export function careerHeadline(stints: CoachStint[], team: (s: CoachStint) => string, l: Level = getLevel()): string {
  const by = (dir: 1 | -1) => [...new Set(stints.filter((s) => moved(s, l) === dir).map((s) => `the ${team(s)}`))];
  const up = by(1), down = by(-1);
  if (!up.length && !down.length) {
    return stints.length === 1 ? "The team's ELO stayed inside the usual swing under him."
      : `ELO stayed inside the usual swing at ${stints.length === 2 ? "both stops" : `all ${stints.length} stops`}.`;
  }
  return `The ELO ${[up.length ? `${movedVerb(1, l)} with ${and(up)}` : "", down.length ? `${movedVerb(-1, l)} with ${and(down)}` : ""].filter(Boolean).join("; it ")}.`;
}

/** "+24", "−20", "0" */
export const signedInt = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : "0");
export const recordText = (s: { w: number; l: number; otl: number }) => `${s.w}–${s.l}–${s.otl}`;

const month = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
/** "Oct 2022 to Jan 2024", "Apr 2026 to now", "until Nov 2010" (already there when the names start) */
export const tenure = (s: CoachStint) => (s.from_start ? (s.current ? "now" : `until ${month(s.end)}`) : `${month(s.start)} to ${s.current ? "now" : month(s.end)}`);
/** "since October 2025", "October 2022 to January 2024" */
export const tenureLong = (s: CoachStint) => {
  const long = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  if (s.current) return s.from_start ? "since before 2009-10" : `since ${long(s.start)}`;
  return s.from_start ? `until ${long(s.end)}` : `${long(s.start)} to ${long(s.end)}`;
};
