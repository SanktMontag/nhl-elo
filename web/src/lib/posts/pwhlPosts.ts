// The day's PWHL cards. The recap and game spotlight are the NHL cards with PWHL colours and wording.
import { getLevel } from "../confidence.ts";
import { DESERVED_GAP, type NightGame } from "../overview.ts";
import type { Pwhl, PwhlDetail, PwhlGame } from "../pwhl.ts";
import { rate } from "../pwhlRate.ts";
import { fullCaption, recap, type Post } from "./cards.ts";
import { ratingsCard, ratingsReady } from "./pwhlCards.ts";
import { spotlight } from "./spotlight.ts";
import { setPwhlCards } from "./svg.ts";

const night = (d: Pwhl, g: PwhlGame): NightGame => {
  const name = (c: string) => d.teams.find((t) => t.code === c)?.name ?? c;
  const homeWon = g.home_goals > g.away_goals;
  const edge = homeWon ? g.home_xg - g.away_xg : g.away_xg - g.home_xg;
  return {
    id: g.id, away: g.away, home: g.home, awayName: name(g.away), homeName: name(g.home), awayGoals: g.away_goals, homeGoals: g.home_goals,
    awayXg: g.away_xg, homeXg: g.home_xg, extra: g.extra ?? "", winner: homeWon ? g.home : g.away, loser: homeWon ? g.away : g.home,
    winnerChance: homeWon ? g.home_chance : 1 - g.home_chance, verdict: edge >= DESERVED_GAP ? "earned" : edge <= -DESERVED_GAP ? "stole" : "coin flip",
  } as NightGame;
};

/** Marks a card as PWHL: its own file name and title, the PWHL pages and tags in the caption, and when it is due. */
function dress(p: Post, due: boolean, why: string): Post {
  const [first, ...rest] = p.parts.lines.filter(Boolean);
  const parts = {
    ...p.parts, league: "pwhl" as const,
    lines: [first.startsWith("PWHL") ? first : `PWHL: ${first}`, ...rest],
    link: p.parts.link?.replace(/greyareahockey\.com(\/pwhl)?/, "greyareahockey.com/pwhl"),
  };
  const kind = p.kind.startsWith("pwhl") ? p.kind : `pwhl-${p.kind}`;
  const title = p.title.startsWith("PWHL") ? p.title : `PWHL ${p.title.toLowerCase()}`;
  return { ...p, kind, title, due, why, parts, caption: fullCaption(parts) };
}

/**
 * `postDay` is the day the cards would go out. Recap and spotlight are due only the morning after PWHL games, so stale
 * data never posts them; the shooter card is due on Tuesdays and the goalie card on Fridays,
 * once enough players have a real sample this season.
 */
export function pwhlPosts(d: Pwhl, postDay: string, detail: (id: number) => PwhlDetail | null): Post[] {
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
      const shots = x.shots.map((s) => ({ team: s.team, t: s.t, goal: !!s.goal, xg: s.xg, name: s.name.split(" ").slice(1).join(" ") })).sort((a, b) => a.t - b.t);
      posts.push(dress(spotlight(d.through, stolen, null, shots, "portrait"), fresh, "A PWHL winner was outchanced"));
    }
    for (const [kind, weekdayDue, why] of [["skaters", 2, "Tuesdays"], ["goalies", 5, "Fridays"]] as const) {
      const rows = rate(d, kind, d.current_season);
      if (!rows.length) continue;
      const ready = ratingsReady(kind, rows);
      posts.push(dress(ratingsCard(d.through, kind, rows, getLevel()), inSeason && ready && weekday === weekdayDue, ready ? why : "Waits for enough shots this season"));
    }
    return posts;
  } finally {
    setPwhlCards(false);
  }
}
