// Finished videos made outside the site (the dark 3D ones), kept here with their captions so /posts can share them by hand.
// To add one: put <key>.mp4 (1080 x 1920, H.264, sound optional) and <key>.jpg (its first frame) in web/public/reels/ and add
// an entry below. Keep every word in the film between y 300 and 1600: Instagram's grid and feed clip the rest.
// Never scheduled or auto-posted, and not in posts.json.

import type { CaptionParts } from "./platforms.ts";

export interface ReelPost {
  key: string;
  /** The heading it sits under on /posts. */
  group: string;
  title: string; seconds: number; parts: CaptionParts; alt: string;
  /** Suggested time to post, in words. */
  when?: string;
  /** When it stops making sense to post (ISO time): after this it moves to the "past" list. */
  until?: string;
  /** Something to check first. */
  check?: string;
}

const PUCK_DROP = "2026-12-31T23:00:00Z";
/** In posting order. The Winter Classic numbers run through Dec 29, 2026. */
export const REEL_POSTS: ReelPost[] = [
  { key: "kraken-canucks-dec-30", group: "Game recaps", title: "Vancouver 3, Seattle 1", seconds: 30.2, when: "Tonight or Thu, Dec 31 morning", until: "2027-01-01T08:00:00Z",
    parts: { must: 3, team: "SEA", teams: ["VAN"], lines: ["Vancouver 3, Seattle 1. Drew O'Connor scored 8 seconds in, on a shot that goes in about 2 times in 100.", "The Kraken had 3.0 expected goals to 1.5, empty nets aside. Leevi Meriläinen stopped 28 of 29, and 18 more missed the net.", "They trailed for 59:52."] },
    alt: "Every shot of Vancouver 3, Seattle 1 as towers on a rink, taller when more likely to score: goals red, saves blue, misses white. O'Connor scored 8 seconds in from 34 feet, a 2 in 100 shot. Seattle had 3.0 expected goals and scored once; Meriläinen stopped 28 of 29 and 18 more missed the net, worth 1.1 expected goals. Seattle wins 76 of 100 replays, just over our line for a clear call, but trailed for 59:52." },
  { key: "utah-beat-colorado-twice", group: "Winter Classic", title: "Utah beat Colorado twice", seconds: 27.5, when: "Wed, Dec 30, 4:00 PM PT", until: PUCK_DROP,
    parts: { must: 3, team: "COL", teams: ["UTA"], lines: ["Utah has already beaten Colorado twice this season. Nathan MacKinnon missed both.", "One win was earned, one was too close to call. The Avs still won 10 of 15 without him.", "He's back for the Winter Classic."] },
    alt: "Every shot from Utah's two wins over Colorado as towers on a rink, taller when more likely to score. Nov 18: Utah 4, Colorado 1, expected goals 3.5 to 1.8. Dec 14: Utah 3, Colorado 2 in overtime, 2.0 to 1.9. Colorado won 10 of 15 without Nathan MacKinnon and 13 of 23 with him." },
  { key: "who-to-watch", group: "Winter Classic", title: "Who to watch", seconds: 29.5, when: "Wed, Dec 30, 7:00 PM PT", until: PUCK_DROP,
    parts: { must: 5, team: "COL", teams: ["UTA"], lines: ["Who to watch in the Winter Classic:", "Nathan MacKinnon, 36 points in 23 games.", "Logan Cooley, 17 goals on 11 expected.", "Devon Toews, a defenceman with 12 goals.", "And Barrett Hayton, Utah's top 5-on-5 rating."] },
    alt: "Four players' shots this season as towers on a rink, goals in red: Nathan MacKinnon, Logan Cooley, Devon Toews and Barrett Hayton. Then the ten players clearly above average at 5-on-5. Colorado: Toews, MacKinnon, Makar, Nelson, Malinski, Lehkonen. Utah: Hayton, Yamamoto, Schmidt, Weegar." },
  { key: "what-changes-outdoors", group: "Winter Classic", title: "What changes outdoors", seconds: 27, when: "Thu, Dec 31, 6:30 AM PT", until: PUCK_DROP,
    parts: { must: 3, team: "UTA", teams: ["COL"], lines: ["What changes when the NHL goes outside?", "About five extra shots a game, and the same number of goals.", "31 of 43 outdoor games since 2010 had more shots than those two teams' usual."] },
    alt: "One puck per outdoor game since 2010, stacked by how many shots it had against those teams' usual: 31 of 43 had more. 90 unblocked shots a game outdoors, 85 usually. 5.8 goals a game both ways. Home teams have 23 wins and 22 losses outdoors." },
  { key: "who-owns-the-house", group: "Winter Classic", title: "Who owns the house", seconds: 27.5, when: "Thu, Dec 31, 10:00 AM PT", until: PUCK_DROP,
    parts: { must: 3, team: "COL", teams: ["UTA"], lines: ["Only Carolina gets more shots from the house than Colorado and Utah.", "Nobody allows fewer than Colorado.", "Watch the front of the net at the Winter Classic."] },
    alt: "Every Colorado and Utah shot this season, with those from the house, the area in front of the net, in gold. Shots from the house per game: Colorado 20.2, Utah 19.4, league average 17.7. Allowed: Colorado 15.2, the fewest, and Utah 16.3." },
  { key: "who-wins", group: "Winter Classic", title: "Who wins the Winter Classic?", seconds: 26, when: "Thu, Dec 31, 1:30 PM PT", until: PUCK_DROP, check: "Compare with the game's preview on the site first: a goalie or lineup change moves these odds.",
    parts: { must: 4, team: "COL", teams: ["UTA"], lines: ["Who wins the Winter Classic? Colorado 55%, Utah 45%.", "Colorado is the stronger team, Utah gets home ice.", "That's a slight favourite, not a safe one.", "A rough estimate from projected lineups."] },
    alt: "100 pucks, one per game, gold for a Colorado win and blue for Utah. They start 50-50. Team ELO makes it 58 to 42 for Colorado, home ice 54 to 46, expected lineups 55 to 45." },
  // Any-day videos from the first 3D batch, numbers through Dec 28, 2026 (dated on screen).
  { key: "what-the-data-cant-see", group: "Any day", title: "What the data can't see", seconds: 27.8,
    parts: { must: 3, lines: ["Public shot data tells you who, when, where and what type.", "It doesn't tell you about the pass, the screen, the zone entry or where the goalie was.", "Two very different plays can get the same xG."] },
    alt: "One real saved shot on a rink, then what was not recorded about it, in purple question marks: the pass, the screen, the zone entry and where the goalie was. Then two made-up plays that would get the same record and the same expected goals." },
  { key: "the-house", group: "Any day", title: "Protect the house", seconds: 27.8,
    parts: { must: 2, team: "CAR", teams: ["COL"], lines: ["Why coaches say protect the house: 44% of attacking-zone shots come from there, and 72% of the goals.", "Carolina gets in most. Colorado gives up least.", "Where does your team need to be better?"] },
    alt: "The house, the area from the goalposts to the faceoff dots to the top of the circles, on a rink that rises with the chance of scoring. 12 in 100 shots from inside go in. Shots from the house per game, through Dec 28: Carolina takes the most, 22.5; Colorado allows the fewest, 15.3; the average is 17.7." },
  { key: "overtime-boomerang", group: "Any day", title: "The overtime boomerang", seconds: 29.1,
    parts: { must: 3, team: "PIT", teams: ["LAK"], lines: ["In overtime, a chance at one end can end the game at the other.", "Through Dec 28, 12 of 95 OT winners came within 15 seconds of a shot the other way.", "That's 1 in 8. In regulation it's 1 in 20."] },
    alt: "Overtime winners drawn on a rink as lines from a shot at one end to the goal at the other. Through Dec 28, 12 of 95 overtime winners came within 15 seconds of a shot the other way, 1 in 8, against 1 in 20 regulation goals. Paths are drawn, not tracked." },
  { key: "six-shots-four-seconds", group: "Any day", title: "Six shots in four seconds", seconds: 23.6,
    parts: { must: 3, team: "MIN", teams: ["EDM"], lines: ["Six Wild shots in four seconds. No goal.", "Add up the chances and you get about one goal, but you can only score once, so the real chance was about 2 in 3.", "That's why we count a flurry as one chance."] },
    alt: "Minnesota's six shots in four seconds at Edmonton on Oct 20, all stopped, as blocks stacked by how likely each was to score. They add up to about one goal, but only one can count, so the chance of a goal was about 2 in 3." },
  { key: "hopeless-shots", group: "Any day", title: "The most hopeless shots", seconds: 27.3,
    parts: { must: 2, team: "CAR", teams: ["DAL"], lines: ["Through Dec 28, 1,230 shots had a 1-in-500 chance or worse, with a goalie in the net.", "Two went in, about what our model would expect."] },
    alt: "1,230 shots with a 1 in 500 chance or worse fly up a rink one after another. Two go in, by Walker on Nov 21 and Esa Lindell on Dec 12. Our model expected 1.8." },
  { key: "same-shot-different-building", group: "Any day", title: "Same shot, different building", seconds: 21.5, check: "Already on Instagram, cropped to a square. Delete that one before reposting.",
    parts: { must: 3, team: "MTL", teams: ["SJS"], lines: ["Snap shot or wrist shot? Depends who's keeping score.", "Visitors' shots are called a snap 96% of the time in Montréal and 7% in San Jose.", "So we adjust for the building."] },
    alt: "Visitors' wrist and snap shots in all 32 buildings, gold when the scorer called them a snap shot: 96% in Montréal, 7% in San Jose. Auston Matthews on the road: 10 of 10 called snap in Montréal, Washington and Dallas, 1 of 14 in San Jose, Chicago, Pittsburgh and Seattle." },
];

export const reelVideo = (key: string) => ({ src: `/reels/${key}.mp4`, poster: `/reels/${key}.jpg`, width: 1080, height: 1920 });
export const isPast = (r: ReelPost, now = Date.now()) => !!r.until && Date.parse(r.until) < now;
