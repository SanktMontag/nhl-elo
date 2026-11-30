// Copies the pipeline's published files into public/data so the static site can fetch them.
// Run before `vite` / `vite build` (npm run dev / build do it). Source of truth: ../output/players, ../data/players.csv.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const out = join(root, "web", "public", "data");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const players = join(root, "output", "players");
const files = readdirSync(players).filter((f) => f.endsWith(".csv") || f.endsWith(".json"));
for (const f of files) cpSync(join(players, f), join(out, f));
// Team ELO files of the site's model (v2) for the current season, prefixed elo_ (ratings, games, odds, predictions).
const current = JSON.parse(readFileSync(join(players, "meta.json"), "utf8")).current_season;
const elo = join(root, "output", "v2", String(current));
let nElo = 0;
for (const f of ["ratings.csv", "team_games.csv", "games.csv", "predictions.csv", "simulation.csv", "simulation_meta.json", "simulation_history.csv", "simulation_points.csv"]) {
  if (existsSync(join(elo, f))) { cpSync(join(elo, f), join(out, `elo_${f}`)); nElo++; }
}
// Model-level files (all seasons): accuracy, calibration, franchise history, past-season checkpoints.
for (const f of ["accuracy.csv", "calibration.csv", "history.csv", "checkpoints.csv"]) {
  const src = join(root, "output", "v2", f);
  if (existsSync(src)) { cpSync(src, join(out, `elo_${f}`)); nElo++; }
}
// Per-game shot files for the game pages (current season): output/games/<season>/<game_id>.csv -> data/games/<season>/
const shotsDir = join(root, "output", "games", String(current));
let nShots = 0;
if (existsSync(shotsDir)) {
  cpSync(shotsDir, join(out, "games", String(current)), { recursive: true });
  nShots = readdirSync(shotsDir).length;
}
cpSync(join(root, "data", "players.csv"), join(out, "player_info.csv"));
cpSync(join(root, "data", "teams.csv"), join(out, "teams.csv"));
cpSync(join(root, "data", "divisions.csv"), join(out, "divisions.csv"));
console.log(`copied ${files.length + nElo + 3} data files and ${nShots} game shot files to web/public/data`);

// Ratings a couple of weeks back, for the Overview's pELO risers and fallers: of the current season's rating snapshots
// (every 14 days, plus the latest), the latest one at least 14 days before the newest. Small, so the Overview doesn't
// need the whole ratings_history.csv (several MB).
{
  const src = join(out, "ratings_history.csv");
  if (existsSync(src)) {
    const [head, ...lines] = readFileSync(src, "utf8").trim().split("\n");
    const cur = lines.filter((l) => l.split(",")[1] === String(current));
    const dates = [...new Set(cur.map((l) => l.slice(0, 10)))].sort();
    const newest = dates.at(-1);
    const then = newest && dates.filter((d) => Date.parse(newest) - Date.parse(d) >= 14 * 864e5).at(-1);
    if (then) {
      writeFileSync(join(out, "ratings_then.csv"), [head, ...cur.filter((l) => l.startsWith(then))].join("\n") + "\n");
      console.log(`ratings_then.csv: snapshot of ${then} (newest ${newest})`);
    }
  }
}

// Goalie game logs for the current season (Overview's "Hot goalie, or just luck?"): the goalie rows of every team's
// per-game file, a few columns, so the Overview doesn't load 32 team files.
{
  const pre = `games_${current}_`;
  const rows = [];
  for (const f of readdirSync(out).filter((x) => x.startsWith(pre) && x.endsWith(".csv"))) {
    const [head, ...lines] = readFileSync(join(out, f), "utf8").trim().split("\n");
    const h = head.split(",");
    const at = (k) => h.indexOf(k);
    for (const l of lines) {
      const c = l.split(",");
      if (c[at("pos")] !== "G" || !(Number(c[at("toi")]) > 0)) continue;
      rows.push([c[at("game_id")], c[at("date")], c[at("player_id")], `"${c[at("name")].replace(/"/g, "")}"`, c[at("team")], c[at("ga")], c[at("xga_faced")]].join(","));
    }
  }
  writeFileSync(join(out, "goalie_games.csv"), ["game_id,date,player_id,name,team,ga,xga_faced", ...rows].join("\n") + "\n");
  console.log(`goalie_games.csv: ${rows.length} goalie games`);
}
