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
for (const f of ["ratings.csv", "team_games.csv", "games.csv", "predictions.csv", "simulation.csv", "simulation_meta.json", "simulation_history.csv", "simulation_points.csv", "leverage.csv"]) {
  if (existsSync(join(elo, f))) { cpSync(join(elo, f), join(out, `elo_${f}`)); nElo++; }
}
// Model-level files (all seasons): accuracy, calibration, franchise history, past-season checkpoints.
for (const f of ["accuracy.csv", "calibration.csv", "history.csv", "checkpoints.csv", "pregame_record.csv"]) {
  const src = join(root, "output", "v2", f);
  if (existsSync(src)) { cpSync(src, join(out, `elo_${f}`)); nElo++; }
}
// Every head coach's time with each team since 2009-10 (Franchise history on the team pages, and the coach pages; the pages do without it if missing)
for (const f of ["coach_stints.csv", "coach_seasons.csv"]) {
  if (existsSync(join(root, "output", "v2", f))) { cpSync(join(root, "output", "v2", f), join(out, f)); nElo++; }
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
// Each team's usual lineup in goals per game, added to the team rating by src/lib/teamElo.ts (absent before its first nightly)
if (existsSync(join(root, "output", "xg", "usual_lineup.csv"))) cpSync(join(root, "output", "xg", "usual_lineup.csv"), join(out, "usual_lineup.csv"));
// What's behind each team's rating (src/nhl_elo/xg/parts.py), for the Teams page; without it the page stays in ELO points
if (existsSync(join(root, "output", "xg", "team_parts.csv"))) cpSync(join(root, "output", "xg", "team_parts.csv"), join(out, "team_parts.csv"));
for (const f of ["player_roles.csv", "team_zone_time.csv", "line_tiers.json"]) {
  if (existsSync(join(root, "data", f))) cpSync(join(root, "data", f), join(out, f));
}
cpSync(join(root, "data", "divisions.csv"), join(out, "divisions.csv"));
// Lineup status for the game previews (written by `nhl lineup`): injuries/call-ups, rosters, healthy scratches
for (const f of ["lineup_notes.csv", "roster_snapshot.csv", "lineup_scratches.csv", "goalie_projection.csv"]) {
  if (existsSync(join(root, "data", f))) cpSync(join(root, "data", f), join(out, f));
}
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

// Per-game history of every franchise (Franchise history chart on the team pages): one small file per franchise,
// `elo_franchise_<id>.csv`, a row per game since 2005-06 with the ELO before and after it. Built from the model's
// per-season team_games.csv (two rows per game, one per team), so it follows relocations and renames by franchise id.
{
  const v2 = join(root, "output", "v2");
  const by = new Map();
  const seasons = readdirSync(v2).filter((d) => /^\d{8}$/.test(d)).sort();
  for (const s of seasons) {
    const f = join(v2, s, "team_games.csv");
    if (!existsSync(f)) continue;
    const [head, ...lines] = readFileSync(f, "utf8").trim().split("\n");
    const h = head.split(",");
    const at = (k) => h.indexOf(k);
    const col = ["Date", "Game Type", "Opponent", "Side", "GF", "GA", "Result", "ELO", "ELO Post Game", "game_id", "franchise"].map(at);
    if (col.some((i) => i < 0)) continue;
    for (const l of lines) {
      const c = l.split(",");
      const [date, type, opp, side, gf, ga, res, pre, post, id, fr] = col.map((i) => c[i]);
      if (!by.has(fr)) by.set(fr, []);
      by.get(fr).push([date, id, type === "PO" ? 1 : 0, opp, side === "Home" ? "H" : "A", gf, ga, res, pre, post]);
    }
  }
  for (const [fr, rows] of by) {
    rows.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : Number(a[1]) - Number(b[1])));
    writeFileSync(join(out, `elo_franchise_${fr}.csv`), ["date,game_id,po,opp,side,gf,ga,res,pre,post", ...rows.map((r) => r.join(","))].join("\n") + "\n");
  }
  console.log(`elo_franchise_<id>.csv: ${by.size} franchises, ${[...by.values()].reduce((n, r) => n + r.length, 0)} team games`);
}

// Franchise leaders on the team pages: one small file per franchise, `franchise_skaters_<id>.csv`.
{
  const src = join(out, "franchise_skaters.csv");
  if (existsSync(src)) {
    const [head, ...lines] = readFileSync(src, "utf8").trim().split("\n");
    const by = new Map();
    for (const l of lines) {
      const fr = l.slice(0, l.indexOf(","));
      if (!by.has(fr)) by.set(fr, []);
      by.get(fr).push(l);
    }
    for (const [fr, rows] of by) writeFileSync(join(out, `franchise_skaters_${fr}.csv`), [head, ...rows].join("\n") + "\n");
    rmSync(src);
    console.log(`franchise_skaters_<id>.csv: ${by.size} franchises, ${lines.length} skaters`);
  }
}

// PWHL (built by `python -m nhl_elo.pwhl`, git-ignored). Without the file the site shows no league switch.
{
  const src = join(root, "output", "pwhl", "site.json");
  if (existsSync(src)) { cpSync(src, join(out, "pwhl.json")); console.log("copied PWHL data"); }
  const games = join(root, "output", "pwhl", "games");
  if (existsSync(games)) cpSync(games, join(out, "pwhl_games"), { recursive: true });
}
