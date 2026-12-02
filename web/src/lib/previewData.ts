import { loadCsv, type GameRow, type Meta, type GoalieRow, type RatingRow, type SkaterRow } from "../data";
import type { GoalieProj, LineupNote, LiveLineups } from "./posts/preview";

type Roster = { team: string; player_id: number; name: string; pos: string };
const none = <T,>() => [] as T[];

export interface PreviewInputs {
  skaters: SkaterRow[]; goalies: GoalieRow[]; ratings: RatingRow[]; notes: LineupNote[]; live: LiveLineups | null; goalieProj: GoalieProj[];
  logs: Map<string, GameRow[]>;
}

/** Everything gamePreview() needs for the given teams (their game logs), loaded from the site's data files. */
export async function loadPreviewInputs(season: Meta["current_season"], codes: string[]): Promise<PreviewInputs> {
  const [skaters, goalies, ratings, notes, roster, scratch, goalieProj, ...logs] = await Promise.all([
    loadCsv<SkaterRow>(`skaters_${season}.csv`), loadCsv<GoalieRow>(`goalies_${season}.csv`), loadCsv<RatingRow>("ratings.csv"),
    loadCsv<LineupNote>("lineup_notes.csv").catch(none<LineupNote>),
    loadCsv<Roster>("roster_snapshot.csv").catch(none<Roster>),
    loadCsv<{ team: string; player_id: number }>("lineup_scratches.csv").catch(none<{ team: string; player_id: number }>),
    loadCsv<GoalieProj>("goalie_projection.csv").catch(none<GoalieProj>),
    ...codes.map((c) => loadCsv<GameRow>(`games_${season}_${c}.csv`).catch(none<GameRow>)),
  ]);
  const live: LiveLineups | null = roster.length ? { roster: new Map(), scratches: new Map() } : null;
  if (live) {
    for (const r of roster) (live.roster.get(r.team) ?? live.roster.set(r.team, []).get(r.team)!).push({ id: r.player_id, name: r.name, pos: r.pos });
    for (const r of scratch) (live.scratches.get(r.team) ?? live.scratches.set(r.team, new Set()).get(r.team)!).add(r.player_id);
  }
  return { skaters, goalies, ratings: ratings.filter((r) => r.season === season), notes, live, goalieProj, logs: new Map(codes.map((c, i) => [c, logs[i]])) };
}
