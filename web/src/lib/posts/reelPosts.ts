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
];

export const reelVideo = (key: string) => ({ src: `/reels/${key}.mp4`, poster: `/reels/${key}.jpg`, width: 1080, height: 1920 });
export const isPast = (r: ReelPost, now = Date.now()) => !!r.until && Date.parse(r.until) < now;
