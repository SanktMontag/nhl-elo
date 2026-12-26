// Post cards that explain one stat or idea each: a definition with its picture, drawn by research/explainers/render.py --cards.
// They don't depend on last night's games, so they are never "due" and stay out of posts.json: only /posts lists them, to post by hand.
// The numbers in the captions match the cards and run through Dec 22, 2026; update both together. No URLs in the lines: `link` adds
// one where the platform takes it (not on X).

import { EXPLAINERS, type ExplainerKey } from "../explainers.ts";
import type { CaptionParts } from "./platforms.ts";

/** `about` is the video's alt text where it differs from the card's. */
export interface ExplainerPost { key: ExplainerKey | "intro"; about?: string; title: string; parts: CaptionParts; alt: string }

const SITE = "greyareahockey.com/model";
const post = (key: ExplainerKey, section: string, title: string, lines: string[], alt: string, teams?: string[]): ExplainerPost =>
  ({ key, title, alt: `${title} ${alt}`, parts: { lines, must: 2, link: `${SITE}/${section}`, teams } });

/** In a sensible order to post them: each builds on the ones before. */
export const EXPLAINER_POSTS: ExplainerPost[] = [
  post("xg", "xg", "What is xG?",
    ["What is xG? How often a shot like that goes in.", "From the point: 2 in 100. From the faceoff circle: 7. Right in front: 15.", "Add up every shot and you see who had the better chances, not just who scored."],
    "Three grids of 100 dots, goals in dark: 2 from the point (0.02 xG), 7 from the faceoff circle (0.07), 15 from right in front (0.15)."),
  post("call", "xg", "Who was better?",
    ["The Jets beat the Flyers 4–3 on Dec 8. Who was better?", "Replay the same shots and the Flyers win 9 times in 10.", "If one side wins 3 replays in 4, we say so. Most games are just close."],
    "100 replayed scores of Flyers at Jets, Dec 8, most of them Flyers wins. Over all replays: Flyers 89%, Jets 11%.", ["PHI", "WPG"]),
  post("elo", "elo", "What is ELO?",
    ["The Jets won 4–3, and their base rating went down. Why?", "Winning was worth +0.8. Being outchanced 4.9 to 2.1 cost 1.8.", "ELO is that base plus the team's usual lineup: how strong a team normally is. 1500 is average."],
    "Bars for the change in the Jets' base rating on Dec 8: plus 0.8 for winning, minus 1.8 for being outchanced 4.9 to 2.1, minus 1.0 in all.", ["WPG", "PHI"]),
  post("pelo", "pelo", "What is player ELO?",
    ["Same team, same skaters, different goalie. How much does that change the odds?", "Ottawa in Montréal, Dec 6: 48% with the backup. 55% if Linus Ullmark had started.", "Player ELO puts every player in the same points as team ELO, so we can add up any lineup."],
    "Ottawa in Montréal, Dec 6. With Linus Ullmark, plus 24: tonight's lineup plus 59, 55% to win. With Samuel Ersson, minus 24, who did start: lineup plus 10, 48% to win. The base is 1525 both times.", ["OTT", "MTL"]),
  post("breakdown", "usual", "A big night. For him?",
    ["Matvei Michkov was +1.5 expected goals on Dec 8. Is that a lot for him?", "Yes: his ordinary nights run from about −0.8 to +0.7.", "Everyone gets measured against his own usual night."],
    "Dots for Michkov's other games sit mostly between minus 0.8 and plus 0.7, his usual range. The Dec 8 bar reaches plus 1.5, in blue.", ["PHI"]),
  post("xgf", "players", "What is xGF%?",
    ["What is xGF%? Your team's share of the chances at 5-on-5.", "3.0 expected goals for and 2.0 against is 60%.", "50% means both teams had as much. This season's teams run from 39% to 60%."],
    "3.0 for, divided by 3.0 plus 2.0, equals 60%. A bar shows the same share, past a 50% mark."),
  post("rel", "players", "What is Rel xGF%?",
    ["Two defencemen, both at 51% of the chances. Same season? Not quite.", "Without Josi, Nashville drops to 46%. Without Andersson, Vegas rises to 55%.", "That gap is Rel xGF%. It still includes linemates."],
    "Roman Josi: 51% on the ice, 46% on the bench, plus 5 points. Rasmus Andersson: 51% on the ice, 55% on the bench, minus 5 points. Part of a gap like this can still be luck.", ["NSH", "VGK"]),
  post("impact", "players", "What is Impact?",
    ["His team wins the chances when he's on. Is it him, or his linemates?", "Impact takes out linemates, opponents, shift starts, score and home ice. What's left is his.", "Each one comes with a range: blue or red when it's clear, grey when we can't tell."],
    "A bar for the chances with a player on the ice is split into his Impact and grey pieces for linemates, opponents and shift starts, and score and home ice. Example sizes."),
  post("finishing", "finishing", "What is Finishing?",
    ["30 goals on 20 expected. Great shooter, or a hot year?", "Mostly a hot year: the hottest fifth of shooters scored 1.47× expected, then 1.12× the next season.", "So Finishing starts everyone at average and moves as the evidence builds."],
    "Two bars of goals per expected goal: 1.47 in the hot year, 1.12 the next year. 1.00 is an average finisher. Seasons 2015-16 to 2025-26."),
  post("gsax", "goalie-talent", "What is GSAx?",
    ["Joel Hofer, two nights: 28 shots, 3 goals, same save percentage.", "One was worth 3.3 expected goals, the other 2.0. So one night was +0.3 and the other −1.0.", "GSAx is goals saved above expected: it counts how hard the shots were."],
    "Shot maps for Nov 27 at Dallas (3.3 expected, 3 allowed, GSAx plus 0.3) and Dec 2 against Pittsburgh (2.0 expected, 3 allowed, GSAx minus 1.0).", ["STL"]),
  post("talent", "goalie-talent", "What is Talent?",
    ["A goalie allows 145 goals on 165 expected. How much of that is skill?", "Our estimate: +3 goals saved per 100, not +12. Most of what separates goalies in one season is luck.", "Keep doing it for years and the rating follows."],
    "500 expected goals of average goaltending are added to one season of 165 expected and 145 allowed. This season's plus 12 becomes an estimate of plus 3.0."),
  post("roles", "roles", "What are player roles?",
    ["Every forward has a job. We sort them into six.", "Scorers, two-way forwards, depth, checkers, grinders: grouped by how they're used and what they do.", "It says how he plays, not how good he is."],
    "The six forward roles with an example each: high-volume scorer (Filip Forsberg), slot scorer (Jake Guentzel), two-way forward (Ryan O'Reilly), perimeter depth forward (Emil Heineman), defensive checker (Phillip Danault), 4th-line grinder (Tanner Jeannot)."),
  post("shape", "roles", "What is team shape?",
    ["Minnesota and New Jersey rate about the same at 5-on-5. They get there differently.", "Minnesota leans on depth. New Jersey has more stars.", "It's how a team is built, not a prediction."],
    "Each team's skaters lined up by 5-on-5 Impact. Minnesota, plus 0.23 a game, is packed together, led by Quinn Hughes. New Jersey, plus 0.27, spreads wider, led by Jack Hughes.", ["MIN", "NJD"]),
  post("odds", "sim", "Will Buffalo make it?",
    ["Will Buffalo make the playoffs? We played out the rest of the season 10,000 times.", "They made it in 68% of them. That still misses 1 time in 3.", "Every game is a weighted coin flip, from both teams' ratings and lineups. Through Dec 22."],
    "100 dots, 68 of them dark: Buffalo makes the playoffs in 68% of 10,000 simulated seasons, through Dec 22.", ["BUF"]),
];

/** What the site is: for a pinned post. Its counts run through Dec 22, 2026. */
export const INTRO_POST: ExplainerPost = {
  key: "intro", title: "Pinned post: what we do",
  parts: { must: 3, link: "greyareahockey.com", lines: ["Hockey numbers, honestly.", "Team ELO, player ratings, expected goals and playoff odds, updated nightly.",
    "Blue or red when it's clear. Grey when it isn't."] },
  alt: "618 dots, one per NHL skater with 200+ minutes at 5-on-5: 56 blue, clearly above average; 25 red, clearly below; 537 grey, can't tell yet.",
  about: "What Grey Area does, in 30 seconds. Of 618 skaters, 56 are clearly above average, 25 clearly below, and 537 can't be told apart from average yet. Every player rating shows its range. The Jets beat the Flyers 4–3 on Dec 8, but the Flyers win 89% of replays, so the win is called against the play. A goalie change moves Ottawa's win chance from 55% to 48%. Updated nightly, free, not a betting site.",
};

const fileOf = (key: ExplainerPost["key"]) => (key === "intro" ? "intro" : EXPLAINERS[key].file);
/** The video's description, for its alt text. */
export const videoAlt = (e: ExplainerPost) => e.about ?? (e.key === "intro" ? e.alt : `${EXPLAINERS[e.key].title} ${EXPLAINERS[e.key].about}`);
export const explainerImage = (key: ExplainerPost["key"], format: "portrait" | "landscape") => ({
  src: `/explainers/cards/${fileOf(key)}-${format}.png`,
  ...(format === "portrait" ? { width: 1080, height: 1350 } : { width: 1200, height: 630 }),
});
/** The video that goes with a card: full-screen 9:16 for Instagram, 4:5 for the feeds. */
export const explainerVideo = (key: ExplainerPost["key"], tall: boolean) => ({
  src: tall ? `/explainers/reels/${fileOf(key)}.mp4` : `/explainers/${fileOf(key)}-light.mp4`, poster: `/explainers/${fileOf(key)}-light.jpg`,
  ...(tall ? { width: 1080, height: 1920 } : { width: 720, height: 900 }),
});
