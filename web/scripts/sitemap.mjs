// Writes dist/sitemap.xml after `vite build`: the main pages, every team and every player with games this season.
// Search engines find the rest through links. Usage: node scripts/sitemap.mjs [outDir]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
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
const url = (p, date) => `  <url><loc>${SITE}${p}</loc>${date ? `<lastmod>${date}</lastmod>` : ""}</url>`;
// The PWHL pages, only when that side is part of this build (its data file is there).
let women = [], womenDay = "";
if (existsSync(join(DATA, "pwhl.json"))) {
  const d = JSON.parse(readFileSync(join(DATA, "pwhl.json"), "utf8"));
  womenDay = d.through;
  const main = ["", "/skaters", "/goalies", "/teams", "/outlook", "/games", "/compare", "/accuracy", "/about", "/model", "/credits"];
  const season = d.current_season;
  const active = [...d.skaters, ...d.goalies].filter((p) => p.box?.[season]).map((p) => p.id);
  women = [...main, ...d.teams.map((t) => `/teams/${t.code}`), ...[...new Set(active)].map((id) => `/player/${id}`)].map((p) => `/pwhl${p}`);
}
// Published blog posts only.
const posts = JSON.parse(readFileSync(join(DATA, "blog.json"), "utf8")).filter((p) => !p.draft);
const blog = posts.length ? [url("/blog"), ...posts.map((p) => url(`/blog/${p.slug}`, p.date))] : [];
const urls = [...[...pages, ...teams, ...players].map((p) => url(p, day)), ...women.map((p) => url(p, womenDay)), ...blog].join("\n");
writeFileSync(join(OUT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
console.log(`sitemap: ${pages.length + teams.length + players.length + women.length} pages (${women.length} PWHL)`);
