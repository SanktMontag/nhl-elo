// Game preview card for one upcoming game, from the published data. Usage: node scripts/posts/preview.ts <gameId> [outDir]
// Reads public/data (run `npm run build` first); writes game-preview-<id>-portrait.png/.svg and a caption .txt.

import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import Papa from "papaparse";
import resvg from "@resvg/resvg-js";
import type { GameRow, GoalieRow, RatingRow, SkaterRow } from "../../src/data.ts";
import { realOrGrey, type EloGame } from "../../src/lib/overview.ts";
import { codeByName, type EloTeam, type TeamXgGame } from "../../src/lib/teams.ts";
import { getLevel } from "../../src/lib/confidence.ts";
import { gamePreview, gamePreviewCard, type GoalieProj, type LiveLineups, type LineupNote } from "../../src/lib/posts/preview.ts";

const { Resvg } = resvg as unknown as { Resvg: typeof import("@resvg/resvg-js").Resvg };
const here = new URL(".", import.meta.url).pathname;
const DATA = join(here, "../../public/data");
const gameId = Number(process.argv[2]);
const OUT = process.argv[3] ?? join(here, "../../dist/posts");
const FONTS = ["Barlow-Regular", "Barlow-Medium", "Barlow-SemiBold", "Barlow-Bold", "BarlowSemiCondensed-SemiBold", "BarlowSemiCondensed-Bold"]
  .map((f) => join(here, "../../public/fonts", `${f}.ttf`));
const csv = <T>(f: string): T[] =>
  Papa.parse<T>(readFileSync(join(DATA, f), "utf8"), { header: true, dynamicTyping: true, skipEmptyLines: true }).data;

const meta = JSON.parse(readFileSync(join(DATA, "meta.json"), "utf8")) as { current_season: number };
const teams = csv<EloTeam & { W: number; L: number; OTL: number }>("elo_ratings.csv");
const xg = csv<TeamXgGame>(`team_xg_${meta.current_season}.csv`);
const play = realOrGrey(teams, xg).teams;
const logs = new Map<string, GameRow[]>();
for (const t of teams) {
  const f = `games_${meta.current_season}_${t.Abbrev}.csv`;
  if (existsSync(join(DATA, f))) logs.set(t.Abbrev, csv<GameRow>(f));
}
const start = process.env.START_UTC ?? null;

// Live look at the NHL's rosters and the last game sheets (healthy scratches), plus the hand-kept notes (data/lineup_notes.csv)
const API = "https://api-web.nhle.com/v1";
const get = async (path: string) => (await (await fetch(`${API}/${path}`)).json()) as any;   // eslint-disable-line @typescript-eslint/no-explicit-any
const live: LiveLineups = { roster: new Map(), scratches: new Map() };
const pred = csv<{ game_id: number; Away: string; Home: string }>("elo_predictions.csv").find((p) => p.game_id === gameId);
for (const name of [pred?.Away, pred?.Home]) {
  const t = teams.find((x) => x.Team === name);
  if (!t) continue;
  try {
    const r = await get(`roster/${t.Abbrev}/current`);
    live.roster.set(t.Abbrev, [...r.forwards, ...r.defensemen, ...r.goalies].map((x: any) => ({ id: x.id, name: `${x.firstName.default} ${x.lastName.default}`, pos: x.positionCode })));
    const rows = logs.get(t.Abbrev) ?? [];
    const last = rows.reduce((m, r) => (r.date > m.date || (r.date === m.date && r.game_id > m.game_id) ? r : m), rows[0]);
    const info = (await get(`gamecenter/${last.game_id}/right-rail`)).gameInfo, bx = await get(`gamecenter/${last.game_id}/boxscore`);
    live.scratches.set(t.Abbrev, new Set((info[bx.homeTeam.abbrev === t.Abbrev ? "homeTeam" : "awayTeam"].scratches ?? []).map((x: any) => x.id)));
  } catch (e) { console.warn(`live lineups unavailable for ${t.Abbrev}: ${e}`); }
}
const notesFile = join(here, "../../../data/lineup_notes.csv");
const notes = existsSync(notesFile) ? Papa.parse<LineupNote>(readFileSync(notesFile, "utf8"), { header: true, dynamicTyping: true, skipEmptyLines: true }).data : [];
const gpFile = join(here, "../../../data/goalie_projection.csv");
const goalieProj = existsSync(gpFile) ? Papa.parse<GoalieProj>(readFileSync(gpFile, "utf8"), { header: true, dynamicTyping: true, skipEmptyLines: true }).data : [];
const g = gamePreview({
  gameId, start, live, notes, goalieProj,
  pred: csv(`elo_predictions.csv`), teams: teams as never, play, teamGames: xg,
  skaters: csv<SkaterRow>(`skaters_${meta.current_season}.csv`), goalies: csv<GoalieRow>(`goalies_${meta.current_season}.csv`),
  ratings: csv<RatingRow>("ratings.csv").filter((r) => r.season === meta.current_season), logs,
});
void codeByName; void ({} as EloGame);
if (!g) throw new Error(`game ${gameId} isn't in the upcoming predictions`);
const post = gamePreviewCard(g, getLevel());
mkdirSync(OUT, { recursive: true });
const base = join(OUT, `${post.kind}-portrait`);
writeFileSync(`${base}.svg`, post.svg);
writeFileSync(`${base}.png`, new Resvg(post.svg, { font: { fontFiles: FONTS, loadSystemFonts: false, defaultFontFamily: "Barlow" }, fitTo: { mode: "original" } }).render().asPng());
writeFileSync(`${base}.txt`, `${post.caption}\n\nALT: ${post.alt}\n`);
console.log(JSON.stringify({ away: g.away.effect, home: g.home.effect, adjHome: g.adjHome, replacement: g.replacement }, null, 1));
console.log(post.caption, "\n→", base);
