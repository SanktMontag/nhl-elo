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

// Numbers for the small graphics on closed rows (src/components/Minis.tsx) that would otherwise need a big file or many:
// fold_minis_teams.json by team code, fold_minis_players.json by player id. The page's own files cover the rest.
{
  const read = (f) => {
    if (!existsSync(join(out, f))) return [];
    const [head, ...lines] = readFileSync(join(out, f), "utf8").trim().split("\n");
    const h = head.split(",");
    return lines.map((l) => { const c = l.split(","); return Object.fromEntries(h.map((k, i) => [k, c[i]])); });
  };
  const push = (o, k, v) => (o[k] ??= []).push(v);
  const franchises = read("elo_ratings.csv").map((t) => [t.Abbrev, t.franchise]);
  // shots by place, 9 columns (blue line to end boards) by 5 rows, each 0 to 9 against the busiest cell (square root, so the slot doesn't hide the rest)
  const grid = {}, NX = 9, NY = 5;
  const shot = (k, x, y) => { (grid[k] ??= new Array(NX * NY).fill(0))[Math.min(NX - 1, Math.floor((Math.max(25, x) - 25) / 8.4)) * NY + Math.min(NY - 1, Math.max(0, Math.floor((y + 42.5) / 17)))]++; };
  const digits = (g) => { const top = Math.max(...g); return g.map((n) => Math.round(9 * Math.sqrt(n / top))).join(""); };
  const shots = join(out, "games", String(current));
  for (const f of existsSync(shots) ? readdirSync(shots) : []) {
    const rows = read(join("games", String(current), f));
    const teams = [...new Set(rows.map((r) => r.team))];
    for (const r of rows) {
      if (!r.goalie) continue;   // empty nets out, as on the maps
      const x = Number(r.x), y = Number(r.y);
      shot(`${r.team}+`, x, y); shot(`g${r.goalie}`, x, y);
      const other = teams.find((t) => t !== r.team);
      if (other) shot(`${other}-`, x, y);
    }
  }
  const calls = {}, years = {}, points = {};
  for (const r of read("elo_checkpoints.csv")) if (r.checkpoint === "Opening night" && r.made_playoffs !== "") push(calls, r.franchise, Number(Number(r.picked) === Number(r.made_playoffs)));
  for (const r of read("elo_history.csv")) push(years, r.franchise, [Number(r.season), Number(r["End ELO"])]);
  for (const r of read("franchise_skaters.csv")) (points[r.franchise] ??= {})[r.player_id] = Number(r.g) + Number(r.a);
  const teams = {};
  for (const [code, fr] of franchises) {
    const p = (points[fr] ??= {});
    for (const g of read(`games_${current}_${code}.csv`)) if (g.team === code && g.pos !== "G") p[g.player_id] = (p[g.player_id] ?? 0) + Number(g.g) + Number(g.a);
    teams[code] = {
      shotsFor: grid[`${code}+`] && digits(grid[`${code}+`]), shotsAgainst: grid[`${code}-`] && digits(grid[`${code}-`]),
      calls: calls[fr] ?? [], elo: (years[fr] ?? []).sort((a, b) => a[0] - b[0]).map((x) => x[1]),
      points: Object.values(p).sort((a, b) => b - a).slice(0, 5),
    };
  }
  writeFileSync(join(out, "fold_minis_teams.json"), JSON.stringify(teams));

  const players = {}, on = new Set(read("ratings.csv").map((r) => r.player_id));
  const of = (id) => (players[id] ??= {});
  const seasons = {};   // id -> season -> points, or a goalie's goals saved above expected
  const add = (id, s, v) => { if (on.has(id)) (seasons[id] ??= {})[s] = Math.round(v); };
  for (const r of read("career_history.csv")) add(r.player_id, r.season, Number(r.g) + Number(r.a));
  for (const r of read("goalie_history.csv")) add(r.player_id, r.season, Number(r.xga) - Number(r.ga));
  for (const f of readdirSync(out)) {
    const m = f.match(/^(skaters|goalies)_(\d{8})\.csv$/);
    if (m) for (const r of read(f)) add(r.player_id, m[2], m[1] === "skaters" ? Number(r.g) + Number(r.a) : Number(r.gsax));
  }
  for (const [id, s] of Object.entries(seasons)) of(id).seasons = Object.keys(s).sort().map((k) => s[k]);
  // his rating, one point a month (the last snapshot in it): 5v5 Impact, or a goalie's talent; in hundredths
  const month = {};
  for (const r of read("ratings_history.csv")) {
    const v = r.gk_q !== "" && r.gk_q != null ? 1 - Number(r.gk_q) : r.ev_net;   // gk_q: goals allowed per expected goal
    if (v !== "" && v != null && on.has(r.player_id)) (month[r.player_id] ??= {})[r.date.slice(0, 7)] = Math.round(Number(v) * 100);
  }
  for (const [id, m] of Object.entries(month)) of(id).rating = Object.keys(m).sort().map((k) => m[k]);
  // last 10 games: a skater's expected goals, in hundredths; every game's goals saved above expected for a goalie, in tenths
  const ice = {};
  for (const f of readdirSync(out).filter((x) => x.startsWith(`games_${current}_`))) {
    for (const g of read(f)) if (Number(g.toi) > 0) push(ice, g.player_id, [Number(g.game_id), g.pos === "G" ? Math.round((Number(g.xga_faced) - Number(g.ga)) * 10) : Math.round(Number(g.ixg) * 100), g.pos === "G"]);
  }
  for (const [id, g] of Object.entries(ice)) { g.sort((a, b) => a[0] - b[0]); of(id).games = (g[0][2] ? g : g.slice(-10)).map((x) => x[1]); }
  for (const [k, g] of Object.entries(grid)) if (/^g\d/.test(k)) of(k.slice(1)).shots = digits(g);
  writeFileSync(join(out, "fold_minis_players.json"), JSON.stringify(players));
  console.log(`fold_minis: ${Object.keys(teams).length} teams, ${Object.keys(players).length} players`);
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
  const nights = join(root, "output", "pwhl", "nights.json");   // player-games and special teams
  if (existsSync(nights)) cpSync(nights, join(out, "pwhl_nights.json"));
  const games = join(root, "output", "pwhl", "games");
  if (existsSync(games)) cpSync(games, join(out, "pwhl_games"), { recursive: true });
}
