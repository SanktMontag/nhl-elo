---
title: "ELO basics: one number per team"
summary: Where ELO came from, why it works for hockey, how we use it, and what our tests say it can and can't do.
date: 2026-12-08
draft: true
---

Every team on this site has one number. 1500 is average. Before a game, the two numbers give each side a win chance. After it, points move from one team to the other. That is most of ELO.

## Where it came from

Arpad Elo was a physics professor and chess master. The US Chess Federation adopted his rating system in 1960, and the international federation, FIDE, followed in 1970. The idea has since spread to football, baseball, basketball, video games and more.

For hockey, the best-known public version is the one [Neil Paine built at FiveThirtyEight](https://neilpaine.substack.com/p/how-my-nhl-elo-ratings-and-forecast).

## Where ours came from

This project started with my own [KHL ELO ratings](https://khlelo.streamlit.app) ([how that model works](https://khlelo.streamlit.app/about)). The first NHL version here was that KHL model adapted: home ice added, overtime and shootout wins scored lower, and ratings pulled toward average each summer.

[YOUR NOTE: why you built the KHL model, and what you learned from it.]

## How it works

**1. Before the game,** the rating gap becomes a win chance. We give the home team 30 extra points. Two equal teams: the home side wins about 54% of the time.

![Win chance by rating gap, at home and on neutral ice](/blog/elo-basics/curve.svg)

**2. After the game,** the winner takes points from the loser. Beat a team you were supposed to beat and you take a little. Pull an upset and you take a lot.

**K** sets how fast ratings move. Too slow and the ratings miss real change. Too fast and every hot week looks like a new team.

## Why it works

- **It adjusts for opponents.** A win over a strong team counts for more than a win over a weak one.
- **It corrects itself.** A team rated too low keeps beating expectations, and climbs until it stops.
- **It forgets gradually.** Recent games move the number; older ones fade without a hard cut-off.
- **It is honest about hockey.** It gives a chance, not a call. Most NHL games are close to a coin flip with a lean.

## What we added

The basic recipe only knows who won. Ours also uses:

- **Margin.** Bigger wins move ratings more, damped when a heavy favourite runs up the score.
- **Overtime.** An overtime or shootout win counts as 0.75 of a win.
- **Shot quality.** 60% of each update follows expected goals (how good each side's chances were) and 40% the result.
- **Lineups.** Since 2025-26, who is dressed shifts the win chance for that night.
- **Summer.** Each rating moves a third of the way back to 1500.

The exact formulas and a worked game are on [How the model works](/model#elo).

## How we tested it

We replay history one game at a time. Each prediction uses only games that came before it. The score is **log loss**: it rewards honest percentages and punishes confident misses. Lower is better. A coin flip scores 0.693.

Over 16,399 games, 2010-11 to 2022-23:

| Model | Log loss | Winners picked |
|---|---|---|
| Home ice only | 0.6899 | 54.0% |
| Plain win/loss ELO | 0.6745 | 57.7% |
| + margin and overtime | 0.6730 | 57.7% |
| + shot quality | 0.6713 | 58.3% |

![Gain from each step over home ice only](/blog/elo-basics/layers.svg)

Most of the value is in plain ELO. Each addition helps a little. That is normal for hockey, where luck covers up a lot.

### Do the percentages hold up?

When the model made a team a 60 to 65% favourite, that team won 62.6% of the time.

![Predicted and actual win rates for favourites](/blog/elo-basics/calibration.svg)

### Are the settings fragile?

We reran the results-only model with different settings (same games):

| K (speed) | 2 | 4 | **6** | 8 | 12 | 20 | 30 |
|---|---|---|---|---|---|---|---|
| Log loss | .6770 | .6737 | **.6730** | .6733 | .6754 | .6818 | .6911 |

| Home ice points | 0 | 15 | **30** | 50 | 70 |
|---|---|---|---|---|---|
| Log loss | .6764 | .6738 | **.6730** | .6747 | .6796 |

Close to the chosen value, little changes. Far from it, the model gets clearly worse. At K = 30 it does about as badly as ignoring the teams altogether.

## What it can't do

- **Pick most upsets.** Getting 58 or 59 games in 100 right is close to what the sport allows with this kind of information.
- **Know about tonight.** The team rating on its own can't see an injury or a backup goalie. The lineup step helps explain games after the fact, but for forecasts made before the game its gain has been small.
- **Claim a fancy xG model is why.** In our tests, plain shot-attempt counts predicted games about as well as our expected-goals model. Shot data helps; the sophistication of it, not much.

The settings were chosen using many of the same seasons they are scored on, which flatters the numbers somewhat. As one check, on 10,515 games from 2018-19 to 2025-26 (without lineups), adding shot quality still helped: 0.6696 to 0.6672.

[YOUR NOTE: what you want readers to take away.]

Live scores are on [Model accuracy](/accuracy).
