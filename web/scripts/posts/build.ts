// Builds the day's social post cards from the published data: PNG images + captions + alt text, and a manifest
// (posts.json) that the site's /posts page shows for approval. Runs after `vite build` (it writes into dist/posts/),
// so nothing is committed. Usage: node scripts/posts/build.ts [outDir]
//
// Schedule (the day the post goes out is the morning after the last game in the data):
//   daily recap      every day after games
//   game spotlight   when a winner was outchanced by DESERVED_GAP+ xG (the biggest such game)
//   playoff movers   Mondays          real or grey?   Wednesdays
// Every card is built every day; `due` says whether it's scheduled for that day.
// POSTS_THROUGH=YYYY-MM-DD builds the recap and spotlight as of an earlier night (for previews and tests).

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import Papa from "papaparse";
import resvg from "@resvg/resvg-js";
import { codeByName, type EloTeam, type SimTeam, type TeamXgGame } from "../../src/lib/teams.ts";
import { lastNight, movers as moversOf, realOrGrey as rogOf, type EloGame, type SimSnapshot } from "../../src/lib/overview.ts";
import { getLevel } from "../../src/lib/confidence.ts";
import { movers, realOrGrey, recap, spotlight, type Post } from "../../src/lib/posts/cards.ts";

const { Resvg } = resvg as unknown as { Resvg: typeof import("@resvg/resvg-js").Resvg };
const here = new URL(".", import.meta.url).pathname;
const DATA = join(here, "../../public/data");
const OUT = process.argv[2] ?? join(here, "../../dist/posts");
const FONTS = ["Barlow-Regular", "Barlow-Medium", "Barlow-SemiBold", "Barlow-Bold", "BarlowSemiCondensed-SemiBold", "BarlowSemiCondensed-Bold"]
  .map((f) => join(here, "../../public/fonts", `${f}.ttf`));

const csv = <T>(f: string): T[] =>
  Papa.parse<T>(readFileSync(join(DATA, f), "utf8"), { header: true, dynamicTyping: true, skipEmptyLines: true }).data;

const meta = JSON.parse(readFileSync(join(DATA, "meta.json"), "utf8")) as { current_season: number; last_game: string };
const teams = csv<EloTeam>("elo_ratings.csv");
const code = codeByName(teams);
const xg = csv<TeamXgGame>(`team_xg_${meta.current_season}.csv`);
const through = process.env.POSTS_THROUGH;
const night = lastNight(csv<EloGame>("elo_games.csv").filter((g) => !through || g.Date <= through), xg, code);
const rog = rogOf(teams, xg);
const mv = moversOf(csv<SimSnapshot>("elo_simulation_history.csv"), 7, 5);
void csv<SimTeam>;

const postDay = night.date ? new Date(Date.parse(`${night.date}T12:00:00Z`) + 86400e3) : new Date();
const weekday = postDay.getUTCDay();   // 1 = Monday, 3 = Wednesday
const posts: Post[] = [];
if (night.date && night.games.length) {
  posts.push(recap(night.date, night.games));
  const stolen = night.games.filter((g) => g.verdict === "stole")
    .sort((a, b) => {
      const gap = (g: typeof a) => Math.abs((g.homeXg ?? 0) - (g.awayXg ?? 0));
      return gap(b) - gap(a);
    })[0];
  if (stolen) {
    const nightMax = Math.max(...night.games.flatMap((g) => [g.homeXg ?? 0, g.awayXg ?? 0]));
    posts.push(spotlight(night.date, stolen, nightMax, rog.teams.find((t) => t.code === stolen.winner) ?? null));
  }
}
if (mv.since && mv.asOf) posts.push(movers(mv.since, mv.asOf, mv.up, mv.down, weekday === 1));
posts.push(realOrGrey(meta.last_game, rog.teams, rog.grey, getLevel(), weekday === 3));

mkdirSync(OUT, { recursive: true });
const manifest = {
  built: new Date().toISOString(), through: meta.last_game, post_day: postDay.toISOString().slice(0, 10),
  items: posts.map((p) => {
    const png = new Resvg(p.svg, { font: { fontFiles: FONTS, loadSystemFonts: false, defaultFontFamily: "Barlow" }, fitTo: { mode: "original" } })
      .render().asPng();
    const file = `${p.kind}.png`;
    writeFileSync(join(OUT, file), png);
    writeFileSync(join(OUT, `${p.kind}.svg`), p.svg);
    return { kind: p.kind, title: p.title, due: p.due, why: p.why, image: file, width: p.size[0], height: p.size[1], caption: p.caption, alt: p.alt };
  }),
};
writeFileSync(join(OUT, "posts.json"), JSON.stringify(manifest, null, 2));
console.log(`posts: ${manifest.items.map((i) => `${i.kind}${i.due ? " (due)" : ""}`).join(", ")} → ${OUT}`);
