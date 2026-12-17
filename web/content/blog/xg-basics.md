---
title: "Expected goals: how a shot becomes a probability"
summary: Where the data comes from, what it looks like before and after we clean it, how the model is built, and how we check it.
date: 2026-12-17
draft: true
---

A shot from the blue line and a shot from the top of the crease both count as one shot. They are not the same chance. **Expected goals (xG)** gives each shot a number between 0 and 1: how often a shot like that goes in. Add the numbers up for a game and you have a second score, one that says how good each side's chances were.

[YOUR NOTE: how you first ran into expected goals, and what made you want to build your own.]

## Where the data comes from

The NHL publishes a play-by-play feed for every game. It is a list of everything that happened, in order. For each event the feed gives:

- the type (goal, shot on goal, missed shot, blocked shot, face-off, hit, giveaway, takeaway, penalty and more);
- the period and the game clock;
- the position on the ice, as x and y in feet from the centre of the rink;
- details such as the shooter, the goalie in net, and the shot type (wrist, slap, backhand, tip and so on);
- a four-digit code for how many skaters each team has and whether each goalie is in.

We read this feed for every finished game since 2009-10, the first season with shot locations: 22,313 games. The public feed has no passes, so it can't tell us who set up a shot. That limits what a model built on it can see.

## What the raw data looks like

Here are the first events that matter in a game this season, Columbus at Pittsburgh, after our first cleaning step (one row per shot):

| Time | Team | Result | Shot type | x | y | Situation | xG |
|---|---|---|---|---|---|---|---|
| P1 0:13 | PIT | Goal | wrist | 69 | 14 | 5v5 | 0.020 |
| P1 0:33 | CBJ | Missed | backhand | 22 | 34 | 5v5 | 0.001 |
| P1 1:42 | PIT | On goal | slap | 64 | 13 | 5v5 | 0.231 |
| P1 1:46 | PIT | On goal | wrist | 30 | 4 | 5v5 | 0.004 |
| P1 2:14 | PIT | On goal | wrist | 51 | 8 | 5v5 | 0.081 |
| P1 3:25 | PIT | Missed | tip-in | 72 | -4 | Power play | 0.121 |

The x and y columns are the spot the shot was taken from. The net is at x = 89, y = 0. Look at the last column. The goal at 0:13 was rated at just 2%: shots like it almost never go in, and this one did. The slap shot at 1:42 was rated at 23% and didn't. Over many shots, the ratings and the results even out.

## From feed to shot table

![The steps from feed to chance](/blog/xg-basics/pipeline.svg)

**1. One row per shot attempt.** We keep goals, shots on goal and misses. Blocked shots are recorded where the block happened, not where the shot was taken, so they are left out. Shootouts and penalty shots are left out too: they are a different situation.

**2. Everyone shoots at the same net.** Teams switch ends each period, so we turn the rink around until every shot is aimed at the net on the right. Then a shot at x = 80 means the same thing for everyone.

**3. Fix the rink.** Each arena's scorekeeper records where shots were taken, and some record them a little closer or farther than others. Madison Square Garden has recorded shots about 2.4 feet too close, Minnesota about 2.5 feet too far. Visiting teams shoot at all 32 rinks, so we compare each rink's road shots against road shots everywhere else and nudge the distance to match. Only locations are used, never results.

**4. Add the context.** The feed has no passes, so we build clues from the event before the shot: was it a rebound, how many seconds since the last event, did it come off a takeaway, was it a rush from the other end, what's the score, how many skaters on each side.

## What the shots look like

Here are 1,800 unblocked five-on-five attempts this season. The rings are goals.

![Shot locations this season](/blog/xg-basics/shot-map.svg)

Most shots come from the middle of the ice and from a long way out. The goals bunch up close to the net. The next picture asks a different question: out of the attempts from each spot, how many scored?

![Share of attempts that scored, by spot](/blog/xg-basics/goal-heat.svg)

The darkest squares sit right in front of the net, and the shade fades quickly moving out. The next chart shows the same thing by distance.

![Goal chance by distance](/blog/xg-basics/distance.svg)

Attempts within five feet of the net scored about 28% of the time. From 30 feet it was about 7%, and from 50 feet or more about 2%. The drop is steepest near the net: the chance falls by more than half between the first five feet and the next five.

## Building the model

This is the part that turns "where" into a number. We train a model on past shots: each shot is a row of clues (the ones above, plus distance, angle, shot type, which side the shooter is on) and a yes or no for whether it was a goal. The model learns which clues go with goals.

A few choices matter:

- **One model per situation.** Five-on-five, power play, penalty kill and empty net behave differently, so each gets its own.
- **Gradient boosted trees.** A kind of model that handles messy clues well: it can learn that a rebound from 10 feet is a much better chance than a first shot from 10 feet.
- **Always out of sample.** Each season's xG comes from a model trained on the five seasons before it, so the model never saw the games it is scoring.
- **Recent seasons count more.** The NHL keeps changing how it records things. Follow-up shots that look like rebounds doubled from 2019-20, tracking cameras arrived in 2023-24, and "snap" took over from "wrist" in 2024-25. We weight newer seasons more heavily so the model follows the league's current habits.
- **No names.** The model doesn't know who the shooter or the goalie is. A shot's xG is the chance an average shooter scores against an average goalie from that spot. Talent comes in later, as a separate layer.

We also adjust for **flurries**. If a team fires four shots in a scramble, the later ones aren't independent chances: only one puck can go in. Each extra shot in a quick sequence is worth a bit less, so a flurry adds up to at most one goal.

## Does it work?

**Do the percentages hold up?** We sort every shot this season by the chance the model gave it and compare with what really happened.

![Predicted and actual goal rates by group](/blog/xg-basics/calibration.svg)

Shots the model gave under 2% scored 0.9% of the time. Shots it gave 12-20% scored 15.2%. The very best chances (20% and up) scored a bit more than the model said, 34.6%. Across the season, the model has 3,242 expected goals against 3,357 real ones.

**Over the long run.** Across the 1.79 million shots from 2010-11 to now, the model's total is within 1% of the goals scored. We score it two ways:

- **Log loss**, the same score from our [ELO post](/blog/elo-basics): lower is better. A simple model using distance, angle, shot type, rebound, rush and situation scores 0.2173. Ours scores 0.2089.
- **AUC**: the chance that a randomly chosen goal had a higher xG than a randomly chosen miss. 0.5 is a coin flip and 1.0 is perfect. The simple model gets 0.761, ours 0.787.

**Does it tell us more than goals?** We take every team's first half of a season and ask how well each stat lines up with that team's goal share in the second half (higher is better). At five-on-five:

| First-half measure | How well it lines up with later goal share |
|---|---|
| Goal share | 0.41 |
| Shot share | 0.42 |
| Expected-goal share | 0.45 |

A team's goals tell you less about its future goals than its chances do. That's the idea behind this whole approach.

## One game, shot by shot

Here is Columbus against Pittsburgh. The lines add up each side's expected goals over the game. The rings are goals.

![Running expected goals for one game](/blog/xg-basics/game.svg)

Columbus scored five times on 2.7 expected goals. Pittsburgh scored three on 4.3. Pittsburgh's line jumps early in the third period: a power-play scramble of three shots in four seconds. The line here is the plain sum. The flurry adjustment we use on the site trims a scramble like that, because only one of those shots can score.

Columbus won. Did they play better? One game can't say. Goals in a single game are mostly luck, and 2.7 to 4.3 isn't a large gap. But if this repeated every night, you would expect the team with the chances to win more often. That's what the model is for.

## What it can't do

- **See the shooter.** It doesn't know a sniper from a plumber. A star who beats his xG every year looks like luck to this model. We measure that separately.
- **See screens or the goalie's position.** A shot through traffic and one with a clear view look the same if they come from the same spot. Passing is missing too, and a pass across the middle is known to make a shot more dangerous.
- **Be exact.** The feed itself changes: in our checks, counts for a game moved by about a shot a game up to several days after the game. A single game's xG moves a little with them.
- **Predict one game.** xG helps us see which teams are better than their record. It doesn't tell you who wins tonight.

The long version, with every setting, is on [How the model works](/model#xg). The graphics above come from `scripts/blog_xg_basics.py` using the same shot files the site publishes.
