/** The short explainer videos on How the model works, in public/explainers/ as <file>-light.mp4 / -dark.mp4 with a .jpg preview.
 *  They are silent. `about` says what the video shows, for people who can't watch it. Their numbers run through Dec 22, 2026. */
export interface Explainer { file: string; title: string; hint: string; seconds: number; about: string }

export const EXPLAINERS = {
  xg: { file: "xg", title: "What is xG?", hint: "Why a shot in front beats a shot from the point", seconds: 32,
    about: "Shots from the point go in about 2 times in 100, from the faceoff circle 7, from right in front 15. Added up over a game, the Flyers had 5.0 expected goals to the Jets' 2.0 on Dec 8, and lost 4–3." },
  call: { file: "calling-a-game", title: "Calling a game", hint: "The Jets won. Did the better team win?", seconds: 35,
    about: "The Dec 8 Flyers at Jets game is replayed thousands of times with the same shots. The Flyers win 90% of replays, so the Jets' 4–3 win is called against the play. A side needs 3 replays in 4 to be called better; otherwise the game is Close." },
  impact: { file: "impact", title: "What is Impact?", hint: "Him, or the company he keeps?", seconds: 35,
    about: "A player's shifts with different teammates and opponents are compared, and linemates, opponents, shift starts, score and home ice are taken out. Adam Fox's range is all above average, so it is blue. Damon Severson's includes average, so it is grey." },
  xgf: { file: "xgf-pct", title: "What is xGF%?", hint: "Your share of the chances", seconds: 35,
    about: "Expected goals for, divided by expected goals for plus against, at 5-on-5. 3.0 for and 2.0 against is 60%. Teams this season run from 40% (Vancouver) to 60% (Carolina)." },
  rel: { file: "rel-xgf-pct", title: "What is Rel xGF%?", hint: "Same 51%, two different seasons", seconds: 35,
    about: "Zach Werenski and Rasmus Andersson are both at 51% on the ice. Without Werenski, Columbus is at 44%, so he is +6 points. Without Andersson, Vegas is at 55%, so he is −4. It still includes linemates, which Impact adjusts for." },
  finishing: { file: "finishing", title: "What is Finishing?", hint: "30 goals on 20 expected: skill or a hot year?", seconds: 35,
    about: "Hot shooting years mostly fade: the hottest fifth scored 1.47 goals per expected goal, then 1.12 the next year. So every shooter starts with 50 average expected goals, and 30 goals on 20 expected becomes 1.14×. Leon Draisaitl's longer record gives 1.33×." },
  talent: { file: "talent", title: "What is Talent?", hint: "How much of a great season was skill?", seconds: 34,
    about: "A goalie who allows 145 goals on 165 expected had a great season, but most of what separates goalies in one season is luck. With 500 average expected goals added, his rating is +3.0. Igor Shesterkin's longer record gives +10.9." },
  gsax: { file: "gsax", title: "What is GSAx?", hint: "Same save percentage, different night", seconds: 36,
    about: "Joel Hofer allowed 3 goals on 28 shots twice. One night was worth 3.4 expected goals (+0.4), the other 2.1 (−0.9). His season is +18.8, clearly above average, while his Talent of +4.4 is still unclear." },
  roles: { file: "player-roles", title: "What are player roles?", hint: "How he plays, not how good he is", seconds: 39,
    about: "Forwards are placed on a map where similar players sit close together, which gives six forward roles; defencemen get five. A role is not a rating: high-volume scorers and defensive checkers overlap a lot in Impact." },
  shape: { file: "team-shape", title: "What is team shape?", hint: "Same total, different build", seconds: 31,
    about: "A team's skaters lined up by Impact make a shape. Minnesota and New Jersey both rate about a quarter of a goal per game better than an average team, but Minnesota is packed together and New Jersey has more stars. It is a description, not a prediction." },
  breakdown: { file: "player-breakdown", title: "The player breakdown", hint: "A big night. Big for him?", seconds: 35,
    about: "Matvei Michkov's other games set his usual range. On Dec 8 he was +1.5 expected goals, past that range, so his bar is blue. Doing the same for every Flyer makes the card." },
  elo: { file: "elo", title: "What is ELO?", hint: "They won, and their rating went down", seconds: 35,
    about: "Ratings, home ice and lineups made Flyers at Jets on Dec 8 a coin flip. The Jets gained 0.8 for winning 4–3 and lost 1.7 for being outchanced 5.0 to 2.0, so their rating fell 0.9." },
  pelo: { file: "player-elo", title: "What is player ELO?", hint: "Change the goalie, change the odds", seconds: 45,
    about: "Leon Draisaitl's 5-on-5, special teams and finishing add up to 11.7 goals above average in 39 games. That is 0.30 a game, or +42 points on the team ELO scale. Everyone playing adds up to tonight's lineup, which sits on top of the team's rating. On Dec 6 in Montréal, Ottawa's win chance was 48% with its backup in net; with Linus Ullmark it would have been 55%. The team rating doesn't move for who is missing." },
  odds: { file: "season-odds", title: "Where season odds come from", hint: "Will Buffalo make it?", seconds: 35,
    about: "Buffalo has 43 points after 37 games. The rest of the season is played 10,000 times: 8 in 10 runs end with 88 to 106 points, and they make the playoffs in 6,593 of them, so the site shows 66%." },
} satisfies Record<string, Explainer>;
export type ExplainerKey = keyof typeof EXPLAINERS;
