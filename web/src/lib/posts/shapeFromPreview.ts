// The team shape post for an upcoming game, from the preview's own data (Make a post and the daily build).
import type { RatingRow, SkaterRow } from "../../data";
import type { RoleRow } from "../roleMix.ts";
import { leagueFrom, lineupOf } from "../roleShape.ts";
import type { Post } from "./cards.ts";
import { matchupShapeCard } from "./matchupShape.ts";
import type { GamePreview } from "./preview.ts";

/** null when a team has no rated players yet. `games` = league games played; `names` covers players without a rating. */
export function shapePost(o: { game: GamePreview; roles: RoleRow[]; ratings: RatingRow[]; skaters: SkaterRow[]; season: number; games: number; names?: Map<number, string> }): Post | null {
  const league = leagueFrom(o.roles, o.ratings, o.skaters, o.season, o.games);
  const names = new Map([...(o.names ?? []), ...o.skaters.map((s) => [s.player_id, s.name] as const)]);
  const when = new Date(`${o.game.date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).replace(",", "");
  return matchupShapeCard({ away: lineupOf(o.game.away, league, names), home: lineupOf(o.game.home, league, names), league, when });
}
