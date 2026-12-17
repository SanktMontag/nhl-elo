// Who is listed on a leaderboard: minimums that grow with the season, with a floor for the first weeks and a cap so
// they stop growing. The Skaters table's ice-time default is defaultMinToi (lib/skaters.ts), on the same idea.

const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);

/** `leagueGames` is meta.json's games for the season; 32 clubs, two in each game. */
export function leaderMinimums(leagueGames: number) {
  const teamGames = (leagueGames * 2) / 32;
  return {
    /** 5v5 minutes for pELO and Impact lists: 5 a team game, in tens. */
    ev: clamp(Math.floor((5 * teamGames) / 10) * 10, 50, 400),
    /** Games for a team's top goalie: one in three. */
    goalieGp: clamp(Math.floor(teamGames / 3), 3, 27),
    /** Expected goals on his own shots before a skater can run hot or cold, in halves. */
    ixg: clamp(Math.floor(0.13 * teamGames * 2) / 2, 1.5, 10),
  };
}
