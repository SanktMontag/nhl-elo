/** Age in whole years on a date (both YYYY-MM-DD). */
export function ageOn(birth: string | null | undefined, on: string): number | null {
  if (!birth) return null;
  const [by, bm, bd] = birth.split("-").map(Number), [y, m, d] = on.split("-").map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

/** The date a season's ages are taken on: today's data for the current season, Feb 1 for a finished one. */
export const ageDate = (season: string | number, current: number, asOf: string) =>
  String(season) === String(current) ? asOf : `${String(season).slice(4)}-02-01`;
