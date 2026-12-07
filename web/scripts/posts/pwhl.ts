// PWHL cards, drawn locally for review: node scripts/posts/pwhl.ts <outDir>. Deliberately not part of the nightly
// build or publish step, so nothing goes out while permission to use the data is unsettled. Run `npm run data` first.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import resvg from "@resvg/resvg-js";
import { getLevel } from "../../src/lib/confidence.ts";
import { DESERVED_GAP, type NightGame } from "../../src/lib/overview.ts";
import { fullCaption, recap, type Post } from "../../src/lib/posts/cards.ts";
import { ratingsCard } from "../../src/lib/posts/pwhlCards.ts";
import { spotlight } from "../../src/lib/posts/spotlight.ts";
import { setPwhlCards } from "../../src/lib/posts/svg.ts";
import type { Pwhl, PwhlDetail } from "../../src/lib/pwhl.ts";
import { rate } from "../../src/lib/pwhlRate.ts";

const { Resvg } = resvg as unknown as { Resvg: typeof import("@resvg/resvg-js").Resvg };
const here = new URL(".", import.meta.url).pathname;
const DATA = join(here, "../../public/data");
const OUT = process.argv[2];
if (!OUT) throw new Error("give an output folder");
const FONTS = ["Barlow-Regular", "Barlow-Medium", "Barlow-SemiBold", "Barlow-Bold", "BarlowSemiCondensed-SemiBold", "BarlowSemiCondensed-Bold"]
  .map((f) => join(here, "../../public/fonts", `${f}.ttf`));
const d = JSON.parse(readFileSync(join(DATA, "pwhl.json"), "utf8")) as Pwhl;
setPwhlCards(true);

const name = (c: string) => d.teams.find((t) => t.code === c)?.name ?? c;
const night: NightGame[] = d.games.filter((g) => g.date === d.through).map((g) => {
  const homeWon = g.home_goals > g.away_goals;
  const edge = homeWon ? g.home_xg - g.away_xg : g.away_xg - g.home_xg;
  return {
    id: g.id, away: g.away, home: g.home, awayName: name(g.away), homeName: name(g.home), awayGoals: g.away_goals, homeGoals: g.home_goals,
    awayXg: g.away_xg, homeXg: g.home_xg, extra: g.extra ?? "", winner: homeWon ? g.home : g.away, loser: homeWon ? g.away : g.home,
    winnerChance: homeWon ? g.home_chance : 1 - g.home_chance, verdict: edge >= DESERVED_GAP ? "earned" : edge <= -DESERVED_GAP ? "stole" : "coin flip",
  } as NightGame;
});

const posts: Post[] = [];
if (night.length) posts.push(recap(d.through, night, "portrait"));
// spotlight: the latest game in which the winner was outchanced
const stolen = d.games.find((g) => (g.home_goals > g.away_goals ? 1 : -1) * (g.home_xg - g.away_xg) <= -DESERVED_GAP);
if (stolen) {
  const x = JSON.parse(readFileSync(join(DATA, "pwhl_games", `${stolen.id}.json`), "utf8")) as PwhlDetail;
  const homeWon = stolen.home_goals > stolen.away_goals;
  const g = { id: stolen.id, away: stolen.away, home: stolen.home, awayGoals: stolen.away_goals, homeGoals: stolen.home_goals, awayXg: stolen.away_xg,
    homeXg: stolen.home_xg, extra: stolen.extra ?? "", winner: homeWon ? stolen.home : stolen.away, loser: homeWon ? stolen.away : stolen.home,
    winnerChance: homeWon ? stolen.home_chance : 1 - stolen.home_chance } as NightGame;
  const shots = x.shots.map((s) => ({ team: s.team, t: s.t, goal: !!s.goal, xg: s.xg, name: s.name.split(" ").slice(1).join(" ") })).sort((a, b) => a.t - b.t);
  posts.push(spotlight(stolen.date, g, null, shots, "portrait"));
}
posts.push(ratingsCard(d.through, "skaters", rate(d, "skaters", null), getLevel()));
posts.push(ratingsCard(d.through, "goalies", rate(d, "goalies", null), getLevel()));

mkdirSync(OUT, { recursive: true });
for (const p of posts) {
  // links point at the PWHL pages; no team tags, which are NHL hashtags
  const link = p.parts.link?.replace(/greyareahockey\.com(\/pwhl)?/, "greyareahockey.com/pwhl");
  const caption = fullCaption({ ...p.parts, link });
  const base = join(OUT, p.kind.startsWith("pwhl") ? p.kind : `pwhl-${p.kind}`);
  writeFileSync(`${base}.png`, new Resvg(p.svg, { font: { fontFiles: FONTS, loadSystemFonts: false, defaultFontFamily: "Barlow" }, fitTo: { mode: "original" } }).render().asPng());
  writeFileSync(`${base}.txt`, `${caption}\n\nALT: ${p.alt}\n`);
  console.log(base);
}
