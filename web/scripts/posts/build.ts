// Builds the day's social post cards from the published data: PNG images + captions + alt text, and a manifest
// (posts.json) that the site's /posts page shows for approval. Runs after `vite build` (it writes into dist/posts/),
// so nothing is committed. Usage: node scripts/posts/build.ts [outDir]
//
// Schedule (the day the post goes out is the morning after the last game in the data):
//   daily recap      every day after games
//   game spotlight   when a winner was outchanced by DESERVED_GAP+ xG (the biggest such game)
//   playoff movers   Mondays          real or grey?   Wednesdays
//   PWHL (when its data file is there): recap and spotlight the morning after games, shooters Tue, goalies Fri
//   above their usual, games that matter   built daily, never due (on trial; look at them on /posts)
// Every card is built every day; `due` says whether it's scheduled for that day. Each is drawn portrait (X, Bluesky,
// Threads, Instagram) and, where it has one, landscape (Discord), with a caption fitted to each platform.
// Cards stop at the last night on which every game is final, so a run partway through a day's games rebuilds the
// morning's cards instead of part of the new day.
// POSTS_THROUGH=YYYY-MM-DD builds them as of an earlier night (for previews and tests).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import Papa from "papaparse";
import resvg from "@resvg/resvg-js";
import { codeByName, type EloTeam, type SimTeam, type TeamXgGame } from "../../src/lib/teams.ts";
import { asOfNight, lastFullNight, lastNight, movers as moversOf, realOrGrey as rogOf, type EloGame, type SimSnapshot } from "../../src/lib/overview.ts";
import { getLevel } from "../../src/lib/confidence.ts";
import { movers, realOrGrey, recap, type Format, type Post } from "../../src/lib/posts/cards.ts";
import { pwhlPosts } from "../../src/lib/posts/pwhlPosts.ts";
import type { Pwhl, PwhlDetail } from "../../src/lib/pwhl.ts";
import { spotlight } from "../../src/lib/posts/spotlight.ts";
import type { GameShot, ShotRow } from "../../src/lib/posts/teamGame.ts";
import { aboveCard } from "../../src/lib/posts/above.ts";
import { matterCard, type LeverageRow } from "../../src/lib/posts/matter.ts";
import { zFor } from "../../src/lib/confidence.ts";
import type { GameRow, PlayerInfo, RatingRow } from "../../src/data.ts";
import { allCaptions, captionLength, platformInfo, type Platform } from "../../src/lib/posts/platforms.ts";

const { Resvg } = resvg as unknown as { Resvg: typeof import("@resvg/resvg-js").Resvg };
const here = new URL(".", import.meta.url).pathname;
const DATA = join(here, "../../public/data");
const OUT = process.argv[2] ?? join(here, "../../dist/posts");
const FONTS = ["Barlow-Regular", "Barlow-Medium", "Barlow-SemiBold", "Barlow-Bold", "BarlowSemiCondensed-SemiBold", "BarlowSemiCondensed-Bold"]
  .map((f) => join(here, "../../public/fonts", `${f}.ttf`));

const csv = <T>(f: string): T[] =>
  Papa.parse<T>(readFileSync(join(DATA, f), "utf8"), { header: true, dynamicTyping: true, skipEmptyLines: true }).data;

const meta = JSON.parse(readFileSync(join(DATA, "meta.json"), "utf8")) as { current_season: number; last_game: string };
const published = csv<EloTeam>("elo_ratings.csv");
const code = codeByName(published);
const allGames = csv<EloGame>("elo_games.csv");
// predictions.csv lists the games not yet final; it isn't published once the season is over
const unplayed = existsSync(join(DATA, "elo_predictions.csv")) ? csv<{ Date: string }>("elo_predictions.csv") : [];
const full = process.env.POSTS_THROUGH ?? lastFullNight(allGames, unplayed);
const asOf = full ?? meta.last_game;
// No night finished yet and the only one is still being played (opening day): build no cards.
const midOpener = full == null && unplayed.some((u) => u.Date === meta.last_game);
const { teams, games, xg, history } = asOfNight(asOf, published, allGames,
  csv<TeamXgGame>(`team_xg_${meta.current_season}.csv`), csv<SimSnapshot>("elo_simulation_history.csv"));
const night = lastNight(games, xg, code);
const rog = rogOf(teams, xg);
const mv = moversOf(history, 7, 5);
void csv<SimTeam>;

/** One game's unblocked shots with shooters' surnames; empty when the shot file isn't published yet. */
function gameShots(id: number): GameShot[] {
  const f = `games/${meta.current_season}/${id}.csv`;
  if (!existsSync(join(DATA, f))) return [];
  const players = existsSync(join(DATA, "player_info.csv")) ? csv<PlayerInfo>("player_info.csv") : [];   // names are optional
  const names = new Map(players.map((p) => [p.player_id, (p.name ?? "").split(" ").slice(1).join(" ")]));
  return csv<ShotRow>(f).filter((q) => q.xg_flurry != null)
    .map((q) => ({ team: q.team, t: q.t, goal: q.result === "G", xg: q.xg_flurry, name: q.shooter == null ? "" : names.get(q.shooter) ?? "" }))
    .sort((a, b) => a.t - b.t);
}

const postDay = night.date ? new Date(Date.parse(`${night.date}T12:00:00Z`) + 86400e3) : new Date();
const weekday = postDay.getUTCDay();   // 1 = Monday, 3 = Wednesday
// Each post in both shapes where it has two: portrait for X / Bluesky / Threads / Instagram, landscape for Discord.
const both = (make: (f: Format) => Post): Post[] => [make("portrait"), make("landscape")];
const posts: Post[][] = [];
if (night.date && night.games.length) {
  posts.push(both((f) => recap(night.date!, night.games, f)));
  const stolen = night.games.filter((g) => g.verdict === "stole")
    .sort((a, b) => {
      const gap = (g: typeof a) => Math.abs((g.homeXg ?? 0) - (g.awayXg ?? 0));
      return gap(b) - gap(a);
    })[0];
  if (stolen) {
    const shots = gameShots(stolen.id);
    posts.push(both((f) => spotlight(night.date!, stolen, rog.teams.find((t) => t.code === stolen.winner) ?? null, shots, f)));
  }
}
if (mv.since && mv.asOf) posts.push(both((f) => movers(mv.since!, mv.asOf!, mv.up, mv.down, weekday === 1, f)));
posts.push([realOrGrey(asOf, rog.teams, rog.grey, getLevel(), weekday === 3)]);   // portrait only: 32 rows

// "Above their usual": on trial. Built every day for /posts, never due, so nothing posts it.
if (night.date && night.games.length) {
  const rows = new Map(night.games.flatMap((g) => [g.away, g.home]).map((c) => {
    const f = `games_${meta.current_season}_${c}.csv`;
    return [c, existsSync(join(DATA, f)) ? csv<GameRow>(f) : []] as const;
  }));
  const card = aboveCard(night.date, night.games, rows, csv<RatingRow>("ratings.csv"), zFor(getLevel()), getLevel());
  if (card) posts.push([card]);
}

// "Games that matter": on trial too. The pipeline writes the odds; games already played are left out.
if (existsSync(join(DATA, "elo_leverage.csv"))) {
  const card = matterCard(csv<LeverageRow>("elo_leverage.csv"), asOf, new Map(teams.map((t) => [code.get(t.Team) ?? t.Team, t.Team])));
  if (card) posts.push([card]);
}

// PWHL cards. A problem there must never stop the NHL cards, so it is reported and skipped.
if (existsSync(join(DATA, "pwhl.json"))) {
  try {
    const json = <T>(f: string) => JSON.parse(readFileSync(join(DATA, f), "utf8")) as T;
    const detail = (id: number) => (existsSync(join(DATA, "pwhl_games", `${id}.json`)) ? json<PwhlDetail>(`pwhl_games/${id}.json`) : null);
    for (const p of pwhlPosts(json<Pwhl>("pwhl.json"), postDay.toISOString().slice(0, 10), detail)) posts.push([p]);
  } catch (e) {
    console.warn(`::warning::PWHL cards skipped: ${(e as Error).message}`);
  }
}

mkdirSync(OUT, { recursive: true });
const render = (p: Post) => {
  const file = `${p.kind}-${p.format}.png`;
  writeFileSync(join(OUT, file), new Resvg(p.svg, { font: { fontFiles: FONTS, loadSystemFonts: false, defaultFontFamily: "Barlow" }, fitTo: { mode: "original" } }).render().asPng());
  writeFileSync(join(OUT, `${p.kind}-${p.format}.svg`), p.svg);
  return { file, width: p.size[0], height: p.size[1] };
};
const manifest = {
  built: new Date().toISOString(), through: asOf, post_day: postDay.toISOString().slice(0, 10),
  items: (midOpener ? [] : posts).map((set) => {
    const p = set[0];
    const images = Object.fromEntries(set.map((v) => [v.format, render(v)]));
    const captions = allCaptions(p.parts);
    for (const [k, c] of Object.entries(captions)) {
      const pl = k as Platform;
      if (captionLength(c, pl) > platformInfo(pl).limit) throw new Error(`${p.kind}: ${pl} caption is over the limit`);
    }
    return { kind: p.kind, title: p.title, due: p.due, why: p.why, images, captions, parts: p.parts, alt: p.alt };
  }),
};
writeFileSync(join(OUT, "posts.json"), JSON.stringify(manifest, null, 2));
console.log(`posts: ${manifest.items.map((i) => `${i.kind}${i.due ? " (due)" : ""}`).join(", ")} → ${OUT}`);
