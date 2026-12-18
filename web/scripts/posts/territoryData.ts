// Builds the "territory" card for one team from data/team_zone_time.csv (the EDGE zone-time table, refreshed by
// research/archetypes/scripts/refresh_roles.py). Shared by the one-off script (territory.ts) and the daily build (build.ts, on trial).

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import Papa from "papaparse";
import { territoryCard, type TerritorySeason } from "../../src/lib/posts/territory.ts";
import { nickname } from "../../src/lib/posts/matter.ts";
import type { Post } from "../../src/lib/posts/cards.ts";

const here = new URL(".", import.meta.url).pathname;
const DATA = join(here, "../../public/data");
const SEASONS_SHOWN = 4;
const label = (s: number, current: number) => `${String(s).slice(0, 4)}-${String(s).slice(6)}${s === current ? " so far" : ""}`;
const niceDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export function territoryPost(code: string): Post | null {
  const file = join(DATA, "team_zone_time.csv");
  if (!existsSync(file)) return null;
  const rows = Papa.parse<{ season: number; tri: string; oz: number; nz: number; dz: number; cf: number }>(readFileSync(file, "utf8"), { header: true, dynamicTyping: true, skipEmptyLines: true }).data;
  const meta = JSON.parse(readFileSync(join(DATA, "meta.json"), "utf8")) as { current_season: number; last_game: string };
  const teams = existsSync(join(DATA, "teams.csv")) ? Papa.parse<{ tricode: string; name?: string; full_name?: string }>(readFileSync(join(DATA, "teams.csv"), "utf8"), { header: true, skipEmptyLines: true }).data : [];
  const full = teams.find((t) => t.tricode === code);
  const name = nickname(full?.full_name ?? full?.name ?? code);
  const seasons: TerritorySeason[] = [];
  for (const s of [...new Set(rows.map((r) => r.season))].sort((a, b) => b - a).slice(0, SEASONS_SHOWN)) {
    const all = rows.filter((r) => r.season === s), me = all.find((r) => r.tri === code);
    if (!me) continue;
    seasons.push({ label: label(s, meta.current_season), oz: me.oz, dz: me.dz, cf: me.cf, n: all.length,
      ozRank: 1 + all.filter((r) => r.oz > me.oz).length, dzRank: 1 + all.filter((r) => r.dz < me.dz).length, league: all.map((r) => ({ oz: r.oz, dz: r.dz })) });
  }
  if (!seasons.length) return null;
  return territoryCard({ code, nickname: name, through: niceDate(meta.last_game), seasons, linkCode: code });
}
