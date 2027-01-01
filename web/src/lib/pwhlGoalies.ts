// PWHL goalies with the NHL goalie table's columns. xGA is scaled by season so the average goalie's GSAx is 0, as on the NHL side.
import { ageOn } from "./age.ts";
import { z } from "./confidence.ts";
import type { HistoryRow } from "../data";
import type { Pwhl, PwhlEntry } from "./pwhl.ts";
import { rate, talentOf } from "./pwhlRate.ts";

export interface PwhlGoalie {
  id: number; name: string; former: string | null; first: number; team: string; teams: string; age: number | null;
  gp: number; ga: number; sv_pct: number | null; gsax: number; xga: number; xsv_pct: number | null; faced: number; gsax_per100: number | null;
  /** every season, pulled toward average: goals saved per 100 expected, the NHL side's talent */
  talent: number | null; talent_se: number | null;
}
export function goalieRows(d: Pwhl, year: number | null): PwhlGoalie[] {
  const talent = new Map(rate(d, "goalies", null).map((r) => [r.id, r]));
  return d.goalies.flatMap((p) => {
    const lines = Object.entries(p.net ?? {}).filter(([y]) => year == null || Number(y) === year).map(([, l]) => l);
    if (!lines.length) return [];
    const sum = (i: 0 | 2 | 3 | 4) => lines.reduce((t, l) => t + l[i], 0);
    const faced = sum(2), ga = sum(3), xga = sum(4), now = year == null || year === d.current_season, teams = [...new Set(lines.flatMap((l) => l[5].split("/")))], t = talent.get(p.id);
    return [{ id: p.id, name: p.name, former: p.former, first: p.first, team: now ? p.team : teams[teams.length - 1], teams: teams.join("/"), age: ageOn(p.born, now ? d.through : `${year}-02-01`),
      gp: sum(0), ga, faced, xga, gsax: xga - ga, sv_pct: faced ? 1 - ga / faced : null, xsv_pct: faced ? 1 - xga / faced : null,
      gsax_per100: xga > 0 ? (100 * (xga - ga)) / xga : null, talent: t?.rating ?? null, talent_se: t?.se ?? null }];
  });
}
export const gsaxMargin = (r: { xga: number }) => z() * Math.sqrt(r.xga);

/** Her talent after every game, in the NHL history file's shape. */
export const talentHistory = (p: PwhlEntry) => (p.track ?? []).map(([date, year, ga, xga]) => {
  const t = talentOf(ga, xga);
  return { player_id: p.id, date, season: (year - 1) * 10000 + year, gk_q: 1 - t.rating / 100, gk_q_sd: t.se / 100 } as HistoryRow;
});
/** Her talent at the end of a season, every season up to then pooled. */
export function talentAt(p: PwhlEntry, year: number) {
  const last = (p.track ?? []).filter((t) => t[1] <= year).pop();
  return last ? talentOf(last[2], last[3]) : null;
}
