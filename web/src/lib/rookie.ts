// NHL rookie status (the Calder Trophy rules), from a player's birth date and his NHL regular-season games per
// season (data/players.csv `nhl_gp`, "season:gp;season:gp"). A player is a rookie in a season when, going into it:
//   1. he has not turned 26 by September 15 of the season's first year,
//   2. he has played no more than 25 NHL games in any single earlier season, and
//   3. he has played fewer than 6 NHL games in each of any two earlier seasons.
// Plain TypeScript, no React.

/** "20252026:66;20262027:24" → season start year → games. */
export function parseNhlGp(s: string | null | undefined): Map<number, number> | null {
  if (s == null || s === "") return null;
  const m = new Map<number, number>();
  for (const part of String(s).split(";")) {
    const [season, gp] = part.split(":");
    const y = Math.floor(Number(season) / 10000);
    if (y) m.set(y, (m.get(y) ?? 0) + Number(gp));
  }
  return m;
}

/** True / false by the NHL rules; null when we don't have his career games (not yet fetched). `season` is e.g. 20262027 or "20262027". */
export function isRookie(birthDate: string | null | undefined, nhlGp: string | null | undefined, season: number | string): boolean | null {
  const gp = parseNhlGp(nhlGp);
  if (!gp || !birthDate) return null;
  const start = Math.floor(Number(season) / 10000);
  if (birthDate <= `${start - 26}-09-15`) return false;                      // 26 or older by Sept 15
  const before = [...gp.entries()].filter(([y]) => y < start).map(([, g]) => g);
  if (before.some((g) => g > 25)) return false;
  return before.filter((g) => g >= 6).length < 2;
}

export const ROOKIE_HELP =
  "An R beside a name marks an NHL rookie by the league's own rules (the Calder Trophy's): not 26 by September 15 of the season's first year, " +
  "no more than 25 NHL games in any earlier season, and under 6 games in each of any two earlier seasons. Only NHL regular-season games count " +
  "(not the AHL, juniors or Europe). The Rookies switch keeps only those players.";
