// Writes dist/sitemap.xml after `vite build`: the main pages, every team, every head coach since 2009-10, every player with games in a season we have tables for, and every
// game of this season, played or upcoming (the pages scripts/pages.ts gives their own titles).
// Search engines find the rest through links. Usage: node scripts/sitemap.mjs [outDir]
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const here = new URL(".", import.meta.url).pathname;
const DATA = join(here, "../public/data"), OUT = process.argv[2] ?? join(here, "../dist");
const SITE = "https://greyareahockey.com";
const meta = JSON.parse(readFileSync(join(DATA, "meta.json"), "utf8"));
const col = (file, name) => {
  const [head, ...lines] = readFileSync(join(DATA, file), "utf8").trim().split("\n");
  const i = head.split(",").indexOf(name);
  return lines.map((l) => l.split(",")[i]).filter(Boolean);
};
const pages = ["/", "/skaters", "/goalies", "/teams", "/coaches", "/outlook", "/games", "/compare", "/accuracy", "/about", "/model", "/compare-models", "/credits"];
const teams = col("elo_ratings.csv", "Abbrev").map((c) => `/teams/${c}`);
const coaches = existsSync(join(DATA, "coach_stints.csv")) ? [...new Set(col("coach_stints.csv", "slug"))].map((s) => `/coach/${s}`) : [];
const tables = readdirSync(DATA).filter((f) => /^(skaters|goalies)_\d{8}\.csv$/.test(f));
const players = [...new Set(tables.flatMap((f) => col(f, "player_id")))]
  .map((id) => `/player/${id}`);
const year = String(meta.current_season).slice(0, 4);
const games = [...new Set([...col("elo_games.csv", "game_id"), ...col("elo_predictions.csv", "game_id")])]
  .filter((id) => id.startsWith(year)).map((id) => `/game/${id}`);
const day = String(meta.last_game ?? "").slice(0, 10);
const url = (p, date) => `  <url><loc>${SITE}${p}</loc>${date ? `<lastmod>${date}</lastmod>` : ""}</url>`;
// The PWHL pages, only when that side is part of this build (its data file is there).
let women = [], womenDay = "";
if (existsSync(join(DATA, "pwhl.json"))) {
  const d = JSON.parse(readFileSync(join(DATA, "pwhl.json"), "utf8"));
  womenDay = d.through;
  const main = ["", "/skaters", "/goalies", "/teams", "/outlook", "/games", "/compare", "/accuracy", "/about", "/model", "/credits"];
  const season = d.current_season;
  const active = [...d.skaters, ...d.goalies].filter((p) => p.box?.[season]).map((p) => p.id);
  women = [...main, ...d.teams.map((t) => `/teams/${t.code}`), ...[...new Set(active)].map((id) => `/player/${id}`),
    ...d.games.map((g) => `/game/${g.id}`), ...(d.schedule ?? []).slice(0, 12).map((g) => `/game/${g.date}-${g.away}-${g.home}`)].map((p) => `/pwhl${p}`);
}
const urls = [...[...pages, ...teams, ...coaches, ...players, ...games].map((p) => url(p, day)), ...women.map((p) => url(p, womenDay))].join("\n");
writeFileSync(join(OUT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
console.log(`sitemap: ${pages.length + teams.length + coaches.length + players.length + games.length + women.length} pages (${women.length} PWHL)`);
