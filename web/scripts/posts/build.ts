// Builds the day's social post cards from the published data: PNG images + captions + alt text, and a manifest
// (posts.json) that the site's /posts page shows for approval. Runs after `vite build` (it writes into dist/posts/),
// so nothing is committed. Usage: node scripts/posts/build.ts [outDir]
//
// Schedule (the day the post goes out is the morning after the last game in the data):
//   daily recap      every day after games
//   game spotlight   when a winner was outchanced by DESERVED_GAP+ xG (the biggest such game)
//   playoff movers   Mondays          real or grey?   Wednesdays
//   PWHL (when its data file is there): recap and spotlight the morning after games, shooters Tue, goalies Fri; playoff
//     movers Mondays; previews, chance creation and the post-game cards are on trial (never due)
//   team shape by role   a regular card: built for the day's featured game, posted by hand when wanted (never due)
//   above their usual, games that matter, territory   built daily, never due (on trial; look at them on /posts)
// Every card is built every day; `due` says whether it's scheduled for that day. Each is drawn portrait (X, Bluesky,
// Threads, Instagram) and, where it has one, landscape (Discord), with a caption fitted to each platform.
// Cards stop at the last night on which every game is final, so a run partway through a day's games rebuilds the
// morning's cards instead of part of the new day.
// After a day or more without games (Christmas, the All-Star break) the cards about the last night are out of date, so
// none of them is due; the pregame preview is still built for today's games and is the only card to approve.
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
import { unpack, type PwhlNights } from "../../src/lib/pwhlNights.ts";
import type { Pwhl, PwhlDetail } from "../../src/lib/pwhl.ts";
import { spotlight } from "../../src/lib/posts/spotlight.ts";
import { previewPost } from "./previewData.ts";
import { matchupShapePost } from "./rosterShapeData.ts";
import { territoryPost } from "./territoryData.ts";
import type { GameShot, ShotRow } from "../../src/lib/posts/teamGame.ts";
import { aboveCard } from "../../src/lib/posts/above.ts";
import { matterCard, type LeverageRow } from "../../src/lib/posts/matter.ts";
import { zFor } from "../../src/lib/confidence.ts";
import type { GameRow, PlayerInfo, RatingRow } from "../../src/data.ts";
import { EXPLAINER_POSTS, INTRO_POST } from "../../src/lib/posts/explainerPosts.ts";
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
// The day this build is for: the morning after the last night, or today (Pacific) when there were no games in between.
// If a game in between is still without a result the data is behind, so nothing moves on to today.
const iso = (d: Date) => d.toISOString().slice(0, 10);
const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });   // YYYY-MM-DD
const behind = unplayed.some((u) => u.Date > asOf && u.Date < today);
const afterBreak = !process.env.POSTS_THROUGH && night.date != null && today > iso(postDay) && !behind;
const sendDay = afterBreak ? today : iso(postDay);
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

// Pregame preview: one featured game for the day, approved with the morning's cards but released at 4:30pm ET by
// social-pregame.yml (never posted by the approval run). Only games starting at 6pm ET or later qualify, so the
// release is at least 90 minutes ahead; a game of a target team comes first (the team whose turn it is when several play: SEA, TOR, PIT in rotation by date), then the biggest swing in playoff odds.
const TARGET_TEAMS = ["SEA", "TOR", "PIT"];
let pregameStart: string | null = null;   // the featured game's start (ET), so the release can refuse to post once it is near
if (night.date && !midOpener) {
  try {
    const day = sendDay;
    const file = join(here, "../../../data/games.csv");
    const todays = existsSync(file) ? Papa.parse<{ game_id: number; date: string; start_et: string; away: string; home: string; state: string }>(
      readFileSync(file, "utf8"), { header: true, dynamicTyping: true, skipEmptyLines: true }).data.filter((g) => g.date === day && g.state === "scheduled" && String(g.start_et).slice(11, 16) >= "18:00") : [];
    const swing = new Map((existsSync(join(DATA, "elo_leverage.csv")) ? csv<{ game_id: number; away_win: number; away_lose: number; home_win: number; home_lose: number }>("elo_leverage.csv") : [])
      .map((l) => [l.game_id, (l.away_win - l.away_lose) + (l.home_win - l.home_lose)] as const));
    const mine = todays.filter((g) => TARGET_TEAMS.includes(g.away) || TARGET_TEAMS.includes(g.home)).sort((a, b) => String(a.start_et).localeCompare(String(b.start_et)));
    // when several target teams play, the day's turn goes round SEA, TOR, PIT (by date, so it needs no saved state)
    const turn = Math.floor(Date.parse(`${day}T12:00:00Z`) / 86400e3) % TARGET_TEAMS.length;
    const ordered = TARGET_TEAMS.map((_, k) => TARGET_TEAMS[(turn + k) % TARGET_TEAMS.length]);
    const theirs = ordered.map((c) => mine.find((g) => g.away === c || g.home === c)).find(Boolean);
    const pick = theirs ?? [...todays].sort((a, b) => (swing.get(b.game_id) ?? 0) - (swing.get(a.game_id) ?? 0))[0];
    if (pick) {
      pregameStart = String(pick.start_et);
      const made = await previewPost(pick.game_id);
      if (made) posts.push([{ ...made.post, kind: "pregame", due: true,
        why: `Featured game (${mine[0] ? "a target team plays" : "biggest swing in playoff odds"}). Approving it queues it for 4:30pm ET; it is not posted with the other cards.` }]);
      // Team shape by role, both teams of the featured game: a regular card (user, 2026-12-27), to post by hand when wanted
      try {
        const card = await matchupShapePost(pick.game_id);
        if (card) posts.push([{ ...card, why: "Featured game. Post it by hand if you want it." }]);
      } catch (e) {
        console.warn(`::warning::Team shape skipped: ${(e as Error).message}`);
      }
      // Territory (EDGE zone time) for the featured game's two teams: on trial, built for /posts only, never due
      try {
        for (const c of [pick.away, pick.home]) { const t = territoryPost(c); if (t) posts.push([{ ...t, why: "On trial: zone time against the league. Not posted; look at it on /posts." }]); }
      } catch (e) {
        console.warn(`::warning::Territory skipped: ${(e as Error).message}`);
      }
    }
  } catch (e) {
    console.warn(`::warning::Pregame preview skipped: ${(e as Error).message}`);
  }
}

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
    for (const p of pwhlPosts(json<Pwhl>("pwhl.json"), postDay.toISOString().slice(0, 10), detail,
      existsSync(join(DATA, "pwhl_nights.json")) ? unpack(json<PwhlNights>("pwhl_nights.json")) : null)) posts.push([p]);
  } catch (e) {
    console.warn(`::warning::PWHL cards skipped: ${(e as Error).message}`);
  }
}

// The explainer cards aren't part of the day's posts (only /posts lists them), but their captions have to fit too.
for (const e of [INTRO_POST, ...EXPLAINER_POSTS]) for (const [k, c] of Object.entries(allCaptions(e.parts))) {
  if (captionLength(c, k as Platform) > platformInfo(k as Platform).limit) throw new Error(`explainer ${e.key}: ${k} caption is over the limit`);
}

if (afterBreak) {
  for (const set of posts) for (const p of set) {
    if (p.due && p.kind !== "pregame") { p.due = false; p.why = `Was due ${iso(postDay)}. No games since, so it is not posted.`; }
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
  built: new Date().toISOString(), through: asOf, post_day: sendDay,
  items: (midOpener ? [] : posts).map((set) => {
    const p = set[0];
    const images = Object.fromEntries(set.map((v) => [v.format, render(v)]));
    const captions = allCaptions(p.parts);
    for (const [k, c] of Object.entries(captions)) {
      const pl = k as Platform;
      if (captionLength(c, pl) > platformInfo(pl).limit) throw new Error(`${p.kind}: ${pl} caption is over the limit`);
    }
    return { kind: p.kind, title: p.title, due: p.due, why: p.why, images, captions, parts: p.parts, alt: p.alt, ...(p.kind === "pregame" ? { start_et: pregameStart } : {}) };
  }),
};
writeFileSync(join(OUT, "posts.json"), JSON.stringify(manifest, null, 2));
console.log(`posts: ${manifest.items.map((i) => `${i.kind}${i.due ? " (due)" : ""}`).join(", ")} → ${OUT}`);
