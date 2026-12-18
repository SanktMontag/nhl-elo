---
title: "What does a hockey roster look like? Eleven roles from the data"
summary: Forwards and defencemen sorted into roles by how they are used, how stable those roles are, and what we tested and found nothing in.
date: 2026-12-18
draft: true
---

"Top-six winger" and "shutdown defenceman" are labels everyone uses and nobody defines. We wanted to know whether the data draws the same lines on its own. So we gave a computer a description of how each regular skater is used and let it group players who look alike, without telling it what the groups should be.

[YOUR NOTE: the roster question that made you want to look at this, or a line or pair you could never quite describe.]

## What we gave it

For every skater with enough ice time (400 five-on-five minutes in a season, 150 so far in 2026-27), we measured how he is used and what he does:

- ice time, line slot, and how many minutes a game on the power play and the penalty kill;
- how often shifts start in the offensive zone;
- faceoffs taken, hits, blocked shots, giveaways, takeaways, penalties taken and drawn;
- shot volume per 60 minutes, how close to the net the shots come from, points per 60.

Each measure is compared with other skaters the same season, so a quiet year for scoring across the league doesn't move anyone. Forwards and defencemen are grouped separately. Then a standard grouping method (k-means) sorts players into the number of groups we ask for. We tried several and settled on six for forwards and five for defence, where the groups stopped splitting into near copies of each other. The names are ours, picked from what each group does most.

## The six forward roles

| Role | Forwards, 2025-26 | 5v5 min/game | Power play min/game | Penalty kill min/game | What stands out |
|---|---|---|---|---|---|
| Star scorer | 77 | 13.9 | 2.9 | 0.3 | Most shots (15.9 attempts per 60) and points (2.2 per 60) |
| Slot scorer | 67 | 13.3 | 2.4 | 0.3 | About half his shots come from the slot |
| Two-way forward | 75 | 13.2 | 1.9 | 1.7 | Both special teams, most faceoffs (30.6 per 60) |
| Perimeter depth forward | 200 | 10.6 | 0.8 | 0.2 | Middle and lower lines, modest everything |
| Defensive checker | 106 | 10.2 | 0.2 | 1.4 | Penalty kill and defensive-zone starts |
| 4th-line grinder | 90 | 9.8 | 0.2 | 0.4 | Most hits (15.1 per 60) and penalties taken |

## The five defence roles

| Role | Defencemen, 2025-26 | 5v5 min/game | Power play min/game | Penalty kill min/game | What stands out |
|---|---|---|---|---|---|
| Offensive star D | 37 | 17.5 | 2.5 | 1.3 | Most shots and points among defencemen |
| Two-way workhorse | 53 | 17.6 | 0.9 | 2.1 | Most ice time, heavy penalty kill |
| Shutdown D | 85 | 15.3 | 0.1 | 1.8 | Penalty kill and tough defensive-zone work, few shots |
| Puck-moving 2nd pair | 110 | 13.7 | 0.5 | 0.4 | Starts in the offensive zone, moderate scoring |
| Physical stay-at-home | 40 | 13.5 | 0.1 | 1.1 | Most hits (7.4 per 60) and penalties taken |

Nobody told the method that a power-play specialist is a thing, or that a fourth-liner who hits a lot is a thing. It found them, which suggests the labels in the broadcast booth are tracking something real in how players are used.

## What the roles are not

A role says how a player is used. It does not say how good he is. There are strong and weak players in every group, and a star scorer on a bad team is still a star scorer.

The edges are soft. The groups blend into each other, so a player near a border could fit a neighbouring role. About two in three players land in the same role the next season, so about one in three change. Most of that is real: players get new linemates, new coaches and new minutes. When we changed which measures go into the grouping, 93 to 94 percent of players stayed in the same role, so the groups are not an accident of the exact recipe.

That is why we show the label on a player's page as a "best fit" with a note on how it is decided, and not as a fact about him.

## What we tested and found nothing in

We tested whether the make-up of a roster tells you anything beyond how good its players are. Does a team of two stars and weak depth do better or worse than one with the same total talent spread evenly? We checked it with points and with expected goals, and in both the shape added nothing beyond the total. So we don't claim that a roster built a certain way wins more. Team pages show how a roster is built, and say no more than that.

We also tried grouping whole teams into types from their role mix. The types are loose: refit on 80 percent of the data, about 29 percent of teams change type. We keep them as a label for ourselves and don't use them to explain anything.

## Where you can see it

Each skater's page shows his best-fit role. Each team page has a "Roster make-up and territory" section: the share of the team's five-on-five minutes by role, who is in each role, and where the team spends its time on the ice (the zone-time numbers come from NHL EDGE tracking). A team with a lot of minutes in one role isn't better or worse for it. It is just built that way.

[YOUR NOTE: what you want readers to do with this, and one team's make-up you find interesting.]
