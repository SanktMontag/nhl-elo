// Writes one HTML file per shareable page after `vite build`: a copy of dist/index.html with that page's own title,
// description and link-preview tags. Link previews (X, Bluesky, Reddit, iMessage…) and search engines read these
// without running the app; the app then loads as usual. Cloudflare Pages serves dist/player/123.html at /player/123,
// and any path without a file still falls back to index.html.
// Pages: the main pages, every section of How the model works, every team, every head coach since 2009-10, every player with games in any season we have player tables for (described by his
// latest season), and every game of this season (played or not). PWHL pages keep the generic tags for now. Usage: node scripts/pages.ts [outDir]

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import Papa from "papaparse";
import { goaliePelo, skaterPelo } from "../src/lib/pelo.ts";
import { withUsual, type UsualLineup } from "../src/lib/teamElo.ts";
import { MODEL_SECTIONS } from "../src/lib/modelSections.ts";
import { seasonKey } from "../src/lib/franchiseElo.ts";
import { recordText, tenureLong, type CoachStint } from "../src/lib/coaches.ts";
import { EXPLAINER_POSTS, explainerImage } from "../src/lib/posts/explainerPosts.ts";
import type { GoalieRow, RatingRow, SkaterRow } from "../src/data.ts";

const here = new URL(".", import.meta.url).pathname;
const DATA = join(here, "../public/data"), OUT = process.argv[2] ?? join(here, "../dist");
const SITE = "https://greyareahockey.com";
const Z90 = 1.645;

const csv = <T,>(file: string): T[] =>
  Papa.parse<T>(readFileSync(join(DATA, file), "utf8"), { header: true, dynamicTyping: true, skipEmptyLines: true }).data;
const meta = JSON.parse(readFileSync(join(DATA, "meta.json"), "utf8"));
const season: number = meta.current_season;
const seasonLabel = `${String(season).slice(0, 4)}-${String(season).slice(6)}`;

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const day = (iso: string) => { const [, m, d] = String(iso).slice(0, 10).split("-").map(Number); return `${MONTHS[m - 1]} ${d}`; };
export const pct = (p: number) => (p >= 0.995 ? "over 99%" : p < 0.005 ? "under 1%" : `${Math.round(p * 100)}%`);
const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);   // blank CSV cells parse as ""
const signed = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}`;
const pos = (p: string) => (p === "L" ? "LW" : p === "R" ? "RW" : p);
const last = (name: string) => name.split(" ").slice(-1)[0];

/** A page's own link-preview picture (1200 × 630, in public/), in place of the site's og.png. */
export interface OgImage { src: string; alt: string }

/** index.html with one page's title, description, canonical URL and Open Graph / X tags. */
export function page(html: string, path: string, title: string, description: string, image?: OgImage): string {
  const full = `${title} · Grey Area`, url = `${SITE}${path}`;
  const set = (re: RegExp, value: string) => {
    if (!re.test(html)) throw new Error(`pages: tag not found in index.html: ${re}`);
    html = html.replace(re, (_m, a: string, b: string) => `${a}${esc(value)}${b}`);
  };
  set(/(<title>)[^<]*(<\/title>)/, full);
  set(/(<meta name="description" content=")[^"]*(")/, description);
  set(/(<link rel="canonical" href=")[^"]*(")/, url);
  set(/(<meta property="og:title" content=")[^"]*(")/, full);
  set(/(<meta property="og:description" content=")[^"]*(")/, description);
  set(/(<meta property="og:url" content=")[^"]*(")/, url);
  if (image) {
    set(/(<meta property="og:image" content=")[^"]*(")/, `${SITE}${image.src}`);
    set(/(<meta property="og:image:alt" content=")[^"]*(")/, image.alt);
  }
  return html;
}

function main() {
  const html = readFileSync(join(OUT, "index.html"), "utf8");
  const pages: [string, string, string][] = [];   // path, title, description
  const images: Record<string, OgImage> = {
    "/about": { src: "/og-about.png", alt: "A Grey Area game card with numbered notes: the verdict, the replay bar and the chances chart." },
  };

  const fixed: Record<string, [string, string]> = {
    "/skaters": ["Skaters", `Every NHL skater in ${seasonLabel}: goals, expected goals, on-ice 5v5 results and player ratings (pELO), each with its range.`],
    "/goalies": ["Goalies", `Every NHL goalie in ${seasonLabel}: saves above expected, save percentage against shot quality, and ratings with their ranges.`],
    "/teams": ["Teams", `All 32 NHL teams by ELO rating, with records, 5v5 expected goals and whether results match the chances created.`],
    "/coaches": ["Coaches", "Every NHL head coach now, and everyone since 2009-10: his record, and what his teams' ELO and expected goals did."],
    "/outlook": ["Season outlook", `Playoff, division and Stanley Cup chances for every NHL team, from 10,000 simulations of the rest of ${seasonLabel}.`],
    "/games": ["Games", `NHL games with win chances before puck drop, and afterwards expected goals: did the better team win?`],
    "/compare": ["Compare players", `Compare two NHL players side by side: ratings, expected goals and usage, with ranges.`],
    "/accuracy": ["Model accuracy", `How well Grey Area's NHL win chances have predicted results, scored game by game against other public models.`],
    "/about": ["How we show numbers", `Hockey numbers, honestly: the six rules behind every page, and how to read our game, player and breakdown cards.`],
    "/model": ["The model", `How Grey Area works: expected goals, player ratings, team ELO, lineups and season simulations.`],
    "/compare-models": ["Compare models", `Grey Area's NHL predictions next to other public models.`],
    "/credits": ["Credits", `Data sources, contact and credits for Grey Area.`],
  };
  for (const [p, [t, d]] of Object.entries(fixed)) pages.push([p, t, d]);
  for (const s of MODEL_SECTIONS) pages.push([`/model/${s.id}`, s.title, s.description]);
  // a section's link preview shows its explainer card; where a section has several, the one named here
  const lead: Record<string, string> = { xg: "xg", players: "impact", "goalie-talent": "talent", roles: "roles" };
  for (const e of EXPLAINER_POSTS) {
    const section = e.parts.link!.split("/").pop()!;
    if ((lead[section] ?? e.key) === e.key) images[`/model/${section}`] = { src: explainerImage(e.key, "landscape").src, alt: e.alt };
  }

  // teams
  type Team = { Rank: number; Team: string; Abbrev: string; ELO: number; W: number; L: number; OTL: number };
  const teams = withUsual(csv<Team>("elo_ratings.csv"), existsSync(join(DATA, "usual_lineup.csv")) ? csv<UsualLineup>("usual_lineup.csv") : []);
  const sim = new Map(csv<{ Abbrev: string; Playoffs: number; "Stanley Cup": number }>("elo_simulation.csv").map((s) => [s.Abbrev, s]));
  const nameOf = new Map(teams.map((t) => [t.Team, t]));
  for (const t of teams) {
    const s = sim.get(t.Abbrev);
    const odds = s ? ` Playoff chance ${pct(s.Playoffs)}, Stanley Cup ${pct(s["Stanley Cup"])}.` : "";
    pages.push([`/teams/${t.Abbrev}`, t.Team,
      `${t.Team}, ${seasonLabel}: ${t.W}–${t.L}–${t.OTL}, ELO ${t.ELO} (${ord(t.Rank)} in the NHL).${odds} Player ratings, expected goals and lineup, updated nightly.`]);
  }

  // head coaches since 2009-10, described by the latest job
  if (existsSync(join(DATA, "coach_stints.csv"))) {
    const nameThen = new Map(csv<{ franchise: number; season: number; Team: string }>("elo_history.csv").map((h) => [`${h.franchise}-${h.season}`, h.Team]));   // Atlanta stays Atlanta
    for (const c of csv<CoachStint>("coach_stints.csv").sort((a, b) => (a.start < b.start ? 1 : -1))) {
      pages.push([`/coach/${c.slug}`, c.coach,
        `${c.coach}, ${nameThen.get(`${c.franchise}-${seasonKey(c.last_game)}`)} head coach ${tenureLong(c)}: ${recordText(c)}. What the team's ELO and expected goals did under him, against the usual swing.`]);
    }
  }

  // players with games this season
  const ratings = new Map(csv<RatingRow>("ratings.csv").filter((r) => r.season === season).map((r) => [r.player_id, r]));
  const range = (p: { pelo: number; se: number | null } | null) =>
    p ? ` pELO ${signed(p.pelo)} ELO points per game${p.se != null ? ` (90% range ±${(Z90 * p.se).toFixed(1)})` : ""}.` : "";
  // newest season first, so a player is described by his latest season; pELO only for this season (ratings.csv)
  const seasons = readdirSync(DATA).map((f) => /^skaters_(\d{8})\.csv$/.exec(f)?.[1]).filter((x): x is string => !!x).map(Number).sort((a, b) => b - a);
  const label = (sn: number) => `${String(sn).slice(0, 4)}-${String(sn).slice(6)}`;
  for (const sn of seasons) {
    const now = sn === season, lab = label(sn);
    for (const s of csv<SkaterRow>(`skaters_${sn}.csv`)) {
      if (!s.gp) continue;
      const xgf = !now && num(s.oi_xgf_pct_5v5) ? ` 5v5 expected-goals share ${(s.oi_xgf_pct_5v5 * 100).toFixed(1)}%.` : "";
      pages.push([`/player/${s.player_id}`, s.name,
        `${s.name}, ${s.team} ${pos(s.pos)}: ${s.g} G, ${s.a} A in ${s.gp} games in ${lab}.${now ? range(skaterPelo(s, ratings.get(s.player_id))) : xgf} Expected goals, on-ice results and deployment.`]);
    }
    for (const g of csv<GoalieRow>(`goalies_${sn}.csv`)) {
      if (!g.gp) continue;
      const gsax = !num(g.gsax) ? "" : ` ${signed(g.gsax)} goals saved above expected.`;
      pages.push([`/player/${g.player_id}`, g.name,
        `${g.name}, ${g.team} G: ${g.gp} games in ${lab}.${gsax}${now ? range(goaliePelo(g, ratings.get(g.player_id))) : ""} Shot maps and save results against shot quality.`]);
    }
  }

  // games this season: played, then upcoming
  const code = (n: string) => nameOf.get(n)?.Abbrev ?? n;
  type Game = { game_id: number; Date: string; Away: string; Home: string; "Away Score": number; "Home Score": number; Outcome: string; "Home Win %": number; "Home Delta": number };
  const played = csv<Game>("elo_games.csv").filter((g) => Math.floor(g.game_id / 1e6) === Number(String(season).slice(0, 4)));
  const done = new Set<number>();
  for (const g of played) {
    done.add(g.game_id);
    const ot = g.Outcome && g.Outcome !== "REG" ? ` (${g.Outcome})` : "";
    const hp = g["Home Win %"] / 100, A = code(g.Away), H = code(g.Home);
    pages.push([`/game/${g.game_id}`, `${A} ${g["Away Score"]}–${g["Home Score"]} ${H}, ${day(g.Date)}`,
      `${g.Away} ${g["Away Score"]}, ${g.Home} ${g["Home Score"]}${ot}, ${day(g.Date)}. Before the game: ${last(g.Home)} ${pct(hp)} to win. Expected goals and shot map: did the better team win?`]);
  }
  type Pred = { game_id: number; Date: string; Away: string; Home: string; "Away Win %": number; "Home Win %": number };
  for (const p of csv<Pred>("elo_predictions.csv")) {
    if (done.has(p.game_id)) continue;
    const A = code(p.Away), H = code(p.Home);
    pages.push([`/game/${p.game_id}`, `${A} at ${H}, ${day(p.Date)}`,
      `${p.Away} at ${p.Home}, ${day(p.Date)}. Win chances: ${last(p.Away)} ${pct(p["Away Win %"] / 100)}, ${last(p.Home)} ${pct(p["Home Win %"] / 100)}. Who's out, likely goalies and recent form.`]);
  }

  const seen = new Set<string>();
  for (const [path, title, desc] of pages) {
    if (seen.has(path)) continue;   // the first (latest) entry wins
    seen.add(path);
    const file = join(OUT, `${path.slice(1)}.html`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, page(html, path, title, desc, images[path]));
  }
  console.log(`pages: ${seen.size} pages with their own titles and link previews`);
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop()!)) main();
