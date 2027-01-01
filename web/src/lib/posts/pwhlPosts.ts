// The day's PWHL cards. The recap and game spotlight are the NHL cards with PWHL colours and wording.
import { getLevel, zFor } from "../confidence.ts";
import { hers, pwhlBreakdown, pwhlTeamGame, type Nights } from "../pwhlNights.ts";
import { breakdownCard } from "./breakdown.ts";
import { teamGameCard } from "./teamGame.ts";
import { gameVerdict, movers as moversOf, type NightGame } from "../overview.ts";
import type { Pwhl, PwhlDetail, PwhlGame } from "../pwhl.ts";
import { rate } from "../pwhlRate.ts";
import { fullCaption, movers, recap, type Post } from "./cards.ts";
import { creationCard, pwhlPreviewCard, ratingsCard, ratingsReady } from "./pwhlCards.ts";
import { spotlight } from "./spotlight.ts";
import { setPwhlCards } from "./svg.ts";
import { record, upcomingId, type Upcoming } from "../pwhlTeams.ts";
import { gameReel, type Reel } from "./reel.ts";
import { previewReel } from "./previewReel.ts";
import { moversReel } from "./moversReel.ts";
import type { CaptionParts, Format } from "./platforms.ts";

const night = (d: Pwhl, g: PwhlGame): NightGame => {
  const name = (c: string) => d.teams.find((t) => t.code === c)?.name ?? c;
  const homeWon = g.home_goals > g.away_goals;
  return {
    id: g.id, away: g.away, home: g.home, awayName: name(g.away), homeName: name(g.home), awayGoals: g.away_goals, homeGoals: g.home_goals,
    awayXg: g.away_xg, homeXg: g.home_xg, extra: g.extra ?? "", winner: homeWon ? g.home : g.away, loser: homeWon ? g.away : g.home,
    winnerChance: homeWon ? g.home_chance : 1 - g.home_chance, verdict: homeWon ? gameVerdict(g.home_xg, g.away_xg) : gameVerdict(g.away_xg, g.home_xg),
  } as NightGame;
};

/** An NHL card's words, for women. */
const women = (p: Post): Post => ({ ...p, svg: hers(p.svg), alt: hers(p.alt), parts: { ...p.parts, lines: p.parts.lines.map(hers) } });

/** Marks a card as PWHL: its own file name and title, the PWHL pages and tags in the caption, and when it is due. */
function dress(p: Post, due: boolean, why: string): Post {
  const [first, ...rest] = p.parts.lines.filter(Boolean);
  const parts = {
    ...p.parts, league: "pwhl" as const,
    lines: [first.startsWith("PWHL") ? first : `PWHL: ${first}`, ...rest],
    link: p.parts.link?.replace(/greyareahockey\.com(\/pwhl)?/, "greyareahockey.com/pwhl"),
  };
  const kind = p.kind.startsWith("pwhl") ? p.kind : `pwhl-${p.kind}`;
  const title = p.title.startsWith("PWHL") ? p.title : `PWHL ${/^[A-Z]{2}/.test(p.title) ? p.title : p.title.toLowerCase()}`;   // a title that opens with a team code keeps it
  return { ...p, kind, title, due, why, parts, caption: fullCaption(parts) };
}

/** The winner's or loser's side of one game. */
const gameCard = (d: Pwhl, n: Nights, x: PwhlDetail, g: PwhlGame, team: string, format: Format) =>
  women(teamGameCard(pwhlTeamGame(d, x, g, team), getLevel(), pwhlBreakdown(d, n, g, team, zFor(getLevel()), getLevel()), format));
const nightCard = (d: Pwhl, n: Nights, g: PwhlGame, team: string) => women(breakdownCard(pwhlBreakdown(d, n, g, team, zFor(getLevel()), getLevel())));

/** The winner was outchanced: how the chances added up. */
const spotCard = (d: Pwhl, g: PwhlGame, x: PwhlDetail) => {
  const shots = x.shots.map((s) => ({ team: s.team, t: s.t, goal: !!s.goal, xg: s.xg, name: s.name.split(" ").slice(1).join(" ") })).sort((a, b) => a.t - b.t);
  return spotlight(g.date, night(d, g), null, shots, "portrait");
};
/** The week's playoff movers, from our own record of the simulations. */
const oddsRows = (d: Pwhl) => (d.odds_history ?? []).flatMap((h) => Object.entries(h.odds).map(([c, p]) => ({
  Abbrev: c, Team: d.teams.find((t) => t.code === c)?.name ?? c, Conference: "", Division: "", ELO: 0, "Proj PTS": 0, Playoffs: p, Date: h.date })));

// The full-screen videos: the NHL films in PWHL colours and words. A frame is drawn on its own, so each one sets the league.
const asPwhl = <T,>(f: () => T): T => { setPwhlCards(true); try { return f(); } finally { setPwhlCards(false); } };
const film = (make: () => Reel | null): Reel | null => {
  const r = asPwhl(make);
  return r && { ...r, alt: hers(r.alt), frame: (t) => asPwhl(() => hers(r.frame(t))) };
};
export interface PwhlFilm { reel: Reel; title: string; file: string; parts: CaptionParts }
/** One game's films: the picked team's side, and the neutral spotlight when the winner was outchanced. */
export function pwhlGameFilms(d: Pwhl, n: Nights, x: PwhlDetail, g: PwhlGame, team: string, parts: CaptionParts): PwhlFilm[] {
  const t = pwhlTeamGame(d, x, g, team), name = (c: string) => d.teams.find((q) => q.code === c)?.name ?? c, names = { team: name(team), opp: name(t.opp) };
  const own = film(() => gameReel(t, "team", names, pwhlBreakdown(d, n, g, team, zFor(getLevel()), getLevel()))), spot = film(() => gameReel(t, "spotlight", names));
  return [...(own ? [{ reel: own, title: `PWHL ${team} game`, file: `greyarea-pwhl-${team}-${g.id}`, parts }] : []),
    ...(spot ? [{ reel: spot, title: "PWHL game spotlight", file: `greyarea-pwhl-spotlight-${g.id}`, parts: asPwhl(() => dress(spotCard(d, g, x), false, "").parts) }] : [])];
}
export function pwhlPreviewFilm(d: Pwhl, g: Upcoming, parts: CaptionParts): PwhlFilm | null {
  const side = (c: string) => ({ code: c, name: d.teams.find((t) => t.code === c)!.name, elo: d.teams.find((t) => t.code === c)!.elo, record: record(d, c), total: null, absences: [], likely: [] });
  const reel = film(() => previewReel({ date: g.date, start: null, adjHome: g.home_chance, away: side(g.away), home: side(g.home), plain: true }));
  return reel && { reel, title: `PWHL ${g.away} at ${g.home} preview`, file: `greyarea-pwhl-preview-${upcomingId(g)}`, parts };
}
export function pwhlMoversFilm(d: Pwhl, parts: CaptionParts): PwhlFilm | null {
  const rows = oddsRows(d), reel = d.odds && film(() => moversReel(rows, moversOf(rows, 7, 5), d.odds!.sims));
  return reel && { reel, title: "PWHL weekly playoff movers", file: `greyarea-pwhl-movers-${d.through}`, parts };
}

/** One card made by hand on /posts: any team's side of any game this season, or a game to come. Never due. */
export type PwhlPick = { kind: "game"; g: PwhlGame; team: string; x: PwhlDetail; n: Nights; format: Format } | { kind: "breakdown"; g: PwhlGame; team: string; n: Nights } | { kind: "preview"; g: Upcoming };
export function pwhlCard(d: Pwhl, o: PwhlPick): Post {
  setPwhlCards(true);
  try {
    return dress(o.kind === "game" ? gameCard(d, o.n, o.x, o.g, o.team, o.format) : o.kind === "breakdown" ? nightCard(d, o.n, o.g, o.team) : pwhlPreviewCard(d, o.g, getLevel()), false, "On demand");
  } finally {
    setPwhlCards(false);
  }
}

/**
 * `postDay` is the day the cards would go out. Recap and spotlight are due only the morning after PWHL games, so stale
 * data never posts them; the shooter card is due on Tuesdays and the goalie card on Fridays,
 * once enough players have a real sample this season.
 */
export function pwhlPosts(d: Pwhl, postDay: string, detail: (id: number) => PwhlDetail | null, nights: Nights | null = null): Post[] {
  const age = (Date.parse(postDay) - Date.parse(d.through)) / 86400e3;
  const fresh = age === 1, inSeason = age >= 0 && age <= 14;
  const weekday = new Date(`${postDay}T12:00:00Z`).getUTCDay();
  const games = d.games.filter((g) => g.date === d.through).map((g) => night(d, g));
  setPwhlCards(true);
  try {
    const posts: Post[] = [];
    if (games.length) posts.push(dress(recap(d.through, games, "portrait"), fresh, "The morning after PWHL games"));
    const stolen = games.filter((g) => g.verdict === "stole")
      .sort((a, b) => Math.abs((b.homeXg ?? 0) - (b.awayXg ?? 0)) - Math.abs((a.homeXg ?? 0) - (a.awayXg ?? 0)))[0];
    const x = stolen && detail(stolen.id);
    if (stolen && x) {
      posts.push(dress(spotCard(d, d.games.find((g) => g.id === stolen.id)!, x), fresh, "A PWHL winner was outchanced"));
    }
    for (const [kind, weekdayDue, why] of [["skaters", 2, "Tuesdays"], ["goalies", 5, "Fridays"]] as const) {
      const rows = rate(d, kind, d.current_season);
      if (!rows.length) continue;
      const ready = ratingsReady(kind, rows);
      posts.push(dress(ratingsCard(d.through, kind, rows, getLevel()), inSeason && ready && weekday === weekdayDue, ready ? why : "Waits for enough shots this season"));
    }
    // On trial since Dec 31, 2026 (playoff movers were turned on the same day): built every day for /posts, never due, so nothing posts them.
    const trial = (p: Post) => posts.push(dress(p, false, "On trial. Not posted; look at it on /posts."));
    const next = d.schedule.find((g) => g.date >= postDay)?.date;
    for (const g of d.schedule.filter((x) => x.date === next)) trial(pwhlPreviewCard(d, g, getLevel()));
    const mv = moversOf(oddsRows(d), 7, 5);
    if (mv.since && mv.asOf && d.odds) posts.push(dress(movers(mv.since, mv.asOf, mv.up, mv.down, false, "portrait", d.odds.sims), inSeason && weekday === 1, "Mondays"));
    // Post-game, the NHL's two cards: the winner's team game card and each side's player breakdown
    // The team game card goes through the morning approval (user, Dec 31, 2026): one a night, for the game with the biggest gap in
    // chances that the spotlight card hasn't already told. The rest, and every breakdown, stay on trial.
    const gap = (g: PwhlGame) => Math.abs(g.home_xg - g.away_xg);
    const pick = d.games.filter((g) => g.date === d.through && !(x && g.id === stolen?.id)).sort((a, b) => gap(b) - gap(a))[0];
    if (nights) for (const g of d.games.filter((x) => x.date === d.through)) {
      const x = detail(g.id);
      const winner = g.home_goals > g.away_goals ? g.home : g.away;
      if (x) {
        const card = gameCard(d, nights, x, g, winner, "portrait");
        if (g === pick) posts.push(dress(card, fresh, "The morning after PWHL games: the biggest gap in chances"));
        else posts.push(dress(card, false, g.id === stolen?.id ? "The spotlight card covers this game" : "Another game from the night. Post it by hand if you want it."));
      }
      for (const c of [g.away, g.home]) trial(nightCard(d, nights, g, c));
    }
    const made = creationCard(d, getLevel());
    if (made) trial(made);
    return posts;
  } finally {
    setPwhlCards(false);
  }
}
