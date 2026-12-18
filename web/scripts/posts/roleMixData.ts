// Builds the "roster make-up" card for one team from public/data/player_roles.csv (refreshed by research/archetypes/scripts/refresh_roles.py).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import Papa from "papaparse";
import { roleMixCard, type RoleLine } from "../../src/lib/posts/roleMix.ts";
import { roleMix, F_ROLES, D_ROLES, type RoleRow } from "../../src/lib/roleMix.ts";
import { nickname } from "../../src/lib/posts/matter.ts";
import type { Post } from "../../src/lib/posts/cards.ts";

const here = new URL(".", import.meta.url).pathname;
const DATA = join(here, "../../public/data");
const read = <T>(f: string) => Papa.parse<T>(readFileSync(join(DATA, f), "utf8"), { header: true, dynamicTyping: true, skipEmptyLines: true }).data;
const niceDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export function roleMixPost(code: string): Post | null {
  if (!existsSync(join(DATA, "player_roles.csv"))) return null;
  const rows = read<RoleRow>("player_roles.csv");
  const meta = JSON.parse(readFileSync(join(DATA, "meta.json"), "utf8")) as { current_season: number; last_game: string };
  const season = meta.current_season;
  const mine = rows.filter((r) => r.team_tri === code && Number(r.season) === season);
  if (!mine.length) return null;
  const info = existsSync(join(DATA, "player_info.csv")) ? read<{ player_id: number; name?: string }>("player_info.csv") : [];
  const last = new Map(info.map((p) => [p.player_id, (p.name ?? "").split(" ").slice(1).join(" ")]));
  const teams = [...new Set(rows.filter((r) => Number(r.season) === season).map((r) => r.team_tri))];
  const lines = (g: "F" | "D", names: string[]): RoleLine[] => {
    const m = roleMix(rows, code, season, g);
    const lg = teams.map((t) => roleMix(rows, t, season, g)).filter((x) => x.total > 0);
    return names.map((role, i) => ({
      role, share: m.shares[i].share, league: lg.reduce((a, x) => a + x.shares[i].share, 0) / lg.length,
      names: m.shares[i].ids.map((id) => last.get(id) || String(id)).slice(0, 5),
    }));
  };
  const tn = existsSync(join(here, "../../../data/teams.csv"))
    ? Papa.parse<{ tricode: string; name: string }>(readFileSync(join(here, "../../../data/teams.csv"), "utf8"), { header: true, skipEmptyLines: true }).data.find((t) => t.tricode === code)?.name
    : undefined;
  return roleMixCard({ code, nickname: nickname(tn ?? code), season: `${String(season).slice(0, 4)}-${String(season).slice(6)}`, through: niceDate(meta.last_game),
    linkCode: code, F: lines("F", F_ROLES), D: lines("D", D_ROLES), players: mine.length });
}
