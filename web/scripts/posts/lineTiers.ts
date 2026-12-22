// How good is a typical 1st-4th line forward and 1st-3rd pair defenceman? For every team's last three games, take the lines and
// pairs from the shift chart, give each player the line he played on, and average 5v5 Impact by line weighted by typical 5v5 minutes.
// Writes data/line_tiers.json (the typical Impact by line and pair). No card reads it since the team shape post went by role; kept for later use.
// Usage: node scripts/posts/lineTiers.ts   (needs public/data: run `npm run data` first)

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { linesFromSheet } from "../../src/lib/posts/lines.ts";
import type { GameRow, RatingRow, SkaterRow } from "../../src/data.ts";
import { csv } from "./previewData.ts";
import { sheetFor } from "./rosterShapeData.ts";

const here = new URL(".", import.meta.url).pathname;
const GAMES_PER_TEAM = 3, MIN_GP = 10;
const meta = JSON.parse((await import("node:fs")).readFileSync(join(here, "../../public/data/meta.json"), "utf8")) as { current_season: number; as_of: string };
const skaters = csv<SkaterRow>(`skaters_${meta.current_season}.csv`);
const rating = new Map(csv<RatingRow>("ratings.csv").filter((r) => r.season === meta.current_season).map((r) => [r.player_id, r]));
const teams = [...new Set(skaters.map((s) => s.team))].filter((t) => t && t.length === 3);

const sums: Record<string, number> = {}, weights: Record<string, number> = {};
for (const t of teams) {
  const rows = csv<GameRow>(`games_${meta.current_season}_${t}.csv`);
  const games = [...new Map(rows.map((r) => [r.game_id, r.date])).entries()].sort((a, b) => b[1].localeCompare(a[1]) || b[0] - a[0]).slice(0, GAMES_PER_TEAM);
  for (const [id] of games) {
    try {
      const lines = linesFromSheet(await sheetFor(id, t), new Map());
      const tier = new Map<number, string>();
      lines.lines.forEach((l, i) => l.ids.forEach((p) => tier.set(p, `F${i + 1}`)));
      lines.pairs.forEach((l, i) => l.ids.forEach((p) => tier.set(p, `D${i + 1}`)));
      for (const s of skaters) {
        const k = tier.get(s.player_id), r = rating.get(s.player_id);
        if (s.team !== t || !k || !r || s.gp < MIN_GP) continue;
        const w = s.toi_5v5 / s.gp;
        sums[k] = (sums[k] ?? 0) + r.ev_net * w; weights[k] = (weights[k] ?? 0) + w;
      }
    } catch (e) { console.warn(`${t} ${id}: ${(e as Error).message}`); }
  }
}
const mean = (k: string) => Math.round((sums[k] / weights[k]) * 1000) / 1000;
const out = { as_of: meta.as_of, games_per_team: GAMES_PER_TEAM, F: [1, 2, 3, 4].map((i) => mean(`F${i}`)), D: [1, 2, 3].map((i) => mean(`D${i}`)) };
writeFileSync(join(here, "../../../data/line_tiers.json"), JSON.stringify(out) + "\n");
console.log(out);
