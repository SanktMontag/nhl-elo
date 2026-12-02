// Writes dist/sitemap.xml after `vite build`: the main pages, every team and every player with games this season.
// Search engines find the rest through links. Usage: node scripts/sitemap.mjs [outDir]
import { readFileSync, writeFileSync } from "node:fs";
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
const pages = ["/", "/skaters", "/goalies", "/teams", "/outlook", "/games", "/compare", "/accuracy", "/about", "/model", "/compare-models", "/credits"];
const teams = col("elo_ratings.csv", "Abbrev").map((c) => `/teams/${c}`);
const players = [...new Set([...col(`skaters_${meta.current_season}.csv`, "player_id"), ...col(`goalies_${meta.current_season}.csv`, "player_id")])]
  .map((id) => `/player/${id}`);
const day = String(meta.last_game ?? "").slice(0, 10);
const urls = [...pages, ...teams, ...players]
  .map((p) => `  <url><loc>${SITE}${p}</loc>${day ? `<lastmod>${day}</lastmod>` : ""}</url>`).join("\n");
writeFileSync(join(OUT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
console.log(`sitemap: ${pages.length + teams.length + players.length} pages`);
