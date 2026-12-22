// Preliminary post-game card for one team's game, from the published data (public/data; run `npm run data` first).
// Usage: node scripts/posts/postgame.ts <TEAM> [gameId] [outDir]   (no gameId: the team's latest final)
// Writes postgame-<TEAM>-<id>-portrait|landscape.png/.svg and a .txt with the captions, and prints whether the
// verdict guard held the verdict back.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import Papa from "papaparse";
import resvg from "@resvg/resvg-js";
import type { GameRow, PlayerInfo, RatingRow } from "../../src/data.ts";
import { getLevel, zFor } from "../../src/lib/confidence.ts";
import { realOrGrey, type EloGame, type SimSnapshot } from "../../src/lib/overview.ts";
import { breakdown } from "../../src/lib/posts/breakdown.ts";
import { allCaptions } from "../../src/lib/posts/platforms.ts";
import { preliminary, teamGame, teamGameCard, teamGames, type ShotRow } from "../../src/lib/posts/teamGame.ts";
import type { StpRow, StRow } from "../../src/lib/specialTeams.ts";
import type { EloTeam, TeamXgGame } from "../../src/lib/teams.ts";

const { Resvg } = resvg as unknown as { Resvg: typeof import("@resvg/resvg-js").Resvg };
const here = new URL(".", import.meta.url).pathname;
const DATA = join(here, "../../public/data");
const FONTS = ["Barlow-Regular", "Barlow-Medium", "Barlow-SemiBold", "Barlow-Bold", "BarlowSemiCondensed-SemiBold", "BarlowSemiCondensed-Bold"]
  .map((f) => join(here, "../../public/fonts", `${f}.ttf`));
const csv = <T>(f: string): T[] =>
  Papa.parse<T>(readFileSync(join(DATA, f), "utf8"), { header: true, dynamicTyping: true, skipEmptyLines: true }).data;

const [code, idArg, outArg] = [process.argv[2]?.toUpperCase(), process.argv[3], process.argv[4]];
if (!code) throw new Error("usage: node scripts/posts/postgame.ts <TEAM> [gameId] [outDir]");
const OUT = outArg ?? join(here, "../../dist/posts");
const meta = JSON.parse(readFileSync(join(DATA, "meta.json"), "utf8")) as { current_season: number };
const teams = csv<EloTeam>("elo_ratings.csv"), games = csv<EloGame>("elo_games.csv");
const xg = csv<TeamXgGame>(`team_xg_${meta.current_season}.csv`), history = csv<SimSnapshot>("elo_simulation_history.csv");
const team = teams.find((t) => t.Abbrev === code);
if (!team) throw new Error(`no team ${code}`);
const gameId = idArg ? Number(idArg) : teamGames(games, team.Team)[0]?.game_id;
if (gameId == null) throw new Error(`no finished game for ${code}`);

const rows = csv<GameRow>(`games_${meta.current_season}_${code}.csv`);
const shotFile = `games/${meta.current_season}/${gameId}.csv`;
const shots = existsSync(join(DATA, shotFile)) ? csv<ShotRow>(shotFile) : [];
// optional: without them the card leaves special teams out
const opt = <T>(f: string): T[] => (existsSync(join(DATA, f)) ? csv<T>(f) : []);
const st = opt<StRow>(`special_teams_${meta.current_season}.csv`), stp = opt<StpRow>(`special_teams_players_${meta.current_season}.csv`);
const names = new Map((existsSync(join(DATA, "player_info.csv")) ? csv<PlayerInfo>("player_info.csv") : []).map((p) => [p.player_id, p.name ?? ""]));
const d = teamGame({ gameId, code, teams, games, xg, rows, play: realOrGrey(teams, xg).teams, history, shots, names, stp });
if (!d) throw new Error(`game ${gameId} not found for ${code}`);
const card = preliminary(d);
const b = breakdown({ gameId: d.id, team: d.team, opp: d.opp, home: d.home, date: d.date, gf: d.gf, ga: d.ga, extra: d.extra,
  rows, ratings: csv<RatingRow>("ratings.csv").filter((r) => r.season === meta.current_season), z: zFor(getLevel()), level: getLevel(), st, stp });

mkdirSync(OUT, { recursive: true });
let captions = "";
for (const format of ["portrait", "landscape"] as const) {
  const post = teamGameCard(card, getLevel(), b, format);
  const base = join(OUT, `${post.kind}-${format}`);
  writeFileSync(`${base}.svg`, post.svg);
  writeFileSync(`${base}.png`, new Resvg(post.svg, { font: { fontFiles: FONTS, loadSystemFonts: false, defaultFontFamily: "Barlow" }, fitTo: { mode: "original" } }).render().asPng());
  if (format === "portrait") captions = JSON.stringify(allCaptions(post.parts), null, 2) + `\n\nALT: ${post.alt}\n`;
  console.log(`→ ${base}.png`);
}
writeFileSync(join(OUT, `postgame-${code}-${gameId}.txt`), captions);
console.log(`${code} ${d.gf}-${d.ga} vs ${d.opp}: settled verdict ${d.verdict ?? "none"}; ${card.verdictHeld ? "HELD (guard failed)" : "kept (guard passed)"}`);
