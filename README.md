# NHL ELO

ELO ratings for every NHL franchise, one continuous chain from 2005-06 (the first season with
shootouts and no ties) to today. Built on the same design as `../khl-elo`, but the games come straight
from the NHL's public API, so there are no exports to import and no team names to resolve.

**Contents**
1. [One-time setup](#1-one-time-setup)
2. [Updating](#2-updating)
3. [How the ratings work](#3-how-the-ratings-work)
4. [Once a season: check and tune the model](#4-once-a-season-check-and-tune-the-model)
5. [v2: expected goals and lineups (the site's model)](#5-v2-expected-goals-and-lineups-the-sites-model)
6. [The NHL API](#6-the-nhl-api)
7. [Command reference](#7-command-reference)
8. [Project layout](#8-project-layout)
9. [Expected goals (xG)](#9-expected-goals-xg)
10. [The website](#10-the-website)

---

## 1. One-time setup

```powershell
cd C:\Users\Daniel\Desktop\ELO-main_2\nhl-elo
py -3.14 -m venv .venv
.venv\Scripts\pip install -e .[dev]
.venv\Scripts\python -m pytest          # all tests should pass
```

Every session after that: `.venv\Scripts\Activate.ps1`, and `nhl` is available (`nhl -h`).

**Publishing:** as with the KHL site, Streamlit Community Cloud can run this from a GitHub repo, with
`streamlit.py` as the main file. The site only reads `output/`, so changes appear once you commit and push.

## 2. Updating

### Automatic (nightly)
A GitHub Action (`.github/workflows/nightly.yml`) runs `nhl update --method v1`, then the v2 step (`nhl xg lineups`,
`nhl run`/`nhl simulate --method v2`, see [section 9](#lineup-aware-elo-v2-from-2025-26)) every day at 09:53 and 11:23 UTC (1:53am and 3:23am Pacific in
winter, an hour later in summer), with a backup run at 14:53 UTC (6:53am / 7:53am) because GitHub sometimes skips
scheduled runs. A fourth run at 22:37 UTC (2:37pm / 3:37pm) picks up the day's recalls, IR moves and send-downs
(NHL rosters, ESPN injuries) and re-runs the upcoming predictions before most games start; it usually commits and
redeploys the site the same afternoon, but doesn't start social posts (those come from the morning runs). It commits the new results to `main`, and Streamlit Cloud then redeploys the site.
Nights with no new games make no commit. To run it immediately, use **Actions → Nightly update → Run
workflow** on GitHub, or run `gh workflow run nightly.yml`. GitHub emails you if a run fails.

Because the Action pushes to `main`, run **`git pull` before working locally**.

### Manual
```powershell
git pull
nhl update                       # download new results, recompute and simulate v2 (the default), print the top 10
nhl update --method v1           # the same for v1
streamlit run app\streamlit_app.py
git add -A; git commit -m "Update ratings through <date>"; git push
```

`nhl update` also re-simulates the rest of the season (see [Season simulation](#season-simulation)) and adds a
row per team to the odds history. It only re-downloads the current season (about four API requests). Finished seasons are cached
in `data/cache/` and never fetched again unless you run `nhl fetch --refresh-all`.

A new season needs no setup: once the NHL schedule for it is out, `nhl update` picks it up, applies the
off-season regression and starts predicting its games.

## 3. How the ratings work

The site shows **v2** (`config/settings.toml: default_method`). v2 is v1 plus expected goals and lineup strength
([section 5](#5-v2-expected-goals-and-lineups-the-sites-model)); this section describes v1, the base both share. v1 is
still computed every night and can be picked in the site's sidebar for comparison.

v1's settings are in `config/methods/v1.toml`, with the evidence for each value.

- **Expected score (home team):** `E = 1 / (1 + 10^((R_away − R_home − 30) / 400))`. The 30-point home-ice
  bonus is about a 54% win chance between equal teams. Neutral-site games (the 2020 bubble playoffs) get
  no bonus.
- **Update:** `ΔHome = K × G × (S − E)` with K = 6. The away team gets −ΔHome, so the average stays 1500.
  - `S` is 1 for a regulation win, 0.75 for an overtime or shootout win, and the loser gets 1 − S.
  - `G` is the goal-difference multiplier: 1× for one goal, 1.25× for two, 1.75× for three, then +0.125×
    per goal, capped at 3.25×. A shootout counts as one goal, because the NHL's final score gives the
    shootout winner an extra goal.
- **Between seasons:** every rating is pulled 33% of the way back to 1500.
- **Franchises:** ratings belong to the NHL franchise id, so Atlanta → Winnipeg carries over on its own.
  The NHL treats Utah as a new franchise. `config/settings.toml` has a `[[continuation]]` that carries
  Arizona's rating into Utah anyway.
- **Expansion teams** (Vegas, Seattle) start at 1500.
- **Win %** on the site is `E`. OT and shootout wins count as wins.

**Accuracy** (26,211 games since 2006-07, each predicted from earlier games only): picks 57.6% of winners,
log-loss 0.6737 vs 0.6898 for always picking the home team. It is well calibrated: when the favourite
is given 62%, favourites win 62%. See the site's **What is ELO?** page or `output/v1/calibration.csv`.

### Season simulation

`nhl simulate` plays out the rest of the season 10,000 times (about 1.5 seconds) and writes playoff,
division, Presidents' Trophy, round-by-round and Stanley Cup odds, plus projected points, to
`output/v1/<season>/simulation*.csv`. The site shows them on the **Season Outlook** page.

- **Games:** each remaining game uses the same home win chance `E` as the Upcoming Games page. The OT/shootout
  rate (22.5%) and regulation goal margins are measured from games since 2015-16 (`[simulation]` in
  `config/settings.toml`).
- **Ratings** update within each run ("hot"). `--cold` keeps them fixed; the backtest found hot slightly better.
- **Standings tiebreakers:** points, regulation wins, regulation + OT wins, wins, goal differential. Head-to-head
  is left out.
- **Playoffs:** top 3 per division + 2 wild cards per conference. The wild cards are the next 2 best teams in
  the conference, from either division; the division winner with more points plays wild card 2, the other
  plays wild card 1. Series are best-of-7 with 2-2-1-1-1 home ice. Once real series exist, the real
  bracket and series scores are used.
- **Path to the playoffs:** the odds of each seed (1st, 2nd or 3rd in the division, wild card 1 or 2; they
  add up to the playoff chance) and the most likely first-round opponent. Shown under **Path to the
  playoffs** on the Season Outlook page.

```powershell
nhl simulate                         # current season (run automatically by nhl update)
nhl simulate --backfill              # also rebuild weekly snapshots so far, for the odds-over-time chart
nhl simulate --backtest --date 01-01 # check the odds on past seasons, using only games before that date
```

### Past predictions (checkpoints)

`nhl simulate --checkpoints` re-simulates every past season (2013-14 on, skipping 2019-20 and 2020-21) at
five points: opening night, US Thanksgiving, Christmas, the All-Star break (the Olympic or 4 Nations break
in seasons that had one) and the trade deadline. Each simulation uses only the games played before that
day. The results go to `output/v1/checkpoints.csv` and the site's **Past Predictions** page, next to what
happened and next to "the teams in a playoff spot that day make it".

`nhl update` keeps it current: finished seasons are reused, the current season gains each checkpoint as it
passes, and its results fill in when the Cup is awarded. Trade deadline dates are in `[trade_deadline]` in
`config/settings.toml`; **add each new season's date** once it's announced. After changing the model,
the file is rebuilt automatically (or force it with `--force`).

Average playoff teams called right, out of 16 (11 seasons):

| | Opening night | Thanksgiving | Christmas | All-Star break | Trade deadline |
|---|---|---|---|---|---|
| Simulation | 10.5 | 12.8 | 13.0 | 13.8 | 14.6 |
| Standings that day | – | 12.4 | 12.5 | 14.0 | 14.4 |

**Accuracy:** from January 1 across 11 past seasons (2013-14 on, skipping 2019-20 and 2020-21), playoff odds
score a Brier score of 0.120, against 0.250 with no model. From March 1 the score is 0.067. The calibration
bins match the actual rates within sampling noise. Simulated from the last day of the 2024-25 regular
season, the 16 qualifiers and all 8 first-round matchups matched the real ones.

## 4. Once a season: check and tune the model

```powershell
nhl backtest --seasons                                       # overall, by season, and calibration
nhl backtest --grid k=4,6,8 home_ice=20,30,40                 # try parameter combinations
nhl backtest --grid result.ot_win=0.5,0.75,1 season.offseason_regression=0.25,0.33,0.4
```

Grid keys are any setting in the method file; use a dot for nested tables (`gd.cap`, `result.so_win`).
Results are sorted by log-loss (lower is better). The target is always "did the home team win", so
settings that change `S` can be compared fairly. `--from 20152016` scores recent seasons only.

To change a setting: edit `config/methods/<method>.toml`, note the evidence there, then `nhl run --method <method>`,
commit and push. `nhl backtest` scores v2 unless you pass `--method`.

## 5. v2: expected goals and lineups (the site's model)

v2 (`config/methods/v2.toml`, `src/nhl_elo/methods/v2.py`) became the site's model on 2026-11-28. It was developed as
the sandbox `v2-dev`; that name still works on the command line and in old `?model=v2-dev` links. New experiments should
get their own method (e.g. `v3-dev`) so the site's model only changes on purpose.

v2 adds expected goals (section 9) to the rating update:

    Δhome = K × [ (1 − w) × G × (S − E)  +  w × (X − E) ],   X = xh^a / (xh^a + xa^a)

with flurry-adjusted xG for (xh) and against (xa), w = 0.6, a = 4.5, K = 12, and the log goal-difference
multiplier with autocorrelation correction. Games without xG (before 2009-10) use the result alone, and so do
simulated games (`nhl simulate` scales K by 1 − w for them). It reads `output/xg/game_xg.csv`. From 2025-26 it also
puts each game's lineup strength into the expectation ([Lineup-aware ELO](#lineup-aware-elo-v2-from-2025-26)).

Scored on the same 20,994 games (2010-11 on, the first season with a full prior season of xG), before lineups were added:

| | log-loss | brier | picks |
|---|---|---|---|
| v1 | 0.67286 | 0.2401 | 57.6% |
| v2 | **0.67094** | **0.2392** | **58.1%** |

It beats v1 in 16 of 17 seasons. Tuned on 2010-11 to 2017-18 only and scored on 2018-19 on, it still wins
(0.66749 vs 0.66963). Using xG alone and ignoring the result (w = 1) already matches v1 (0.67273). The
optimum is flat; see the comments in `v2.toml` for each setting. With lineups, on the 2026-27 test games so far:
log-loss 0.6601 vs v1's 0.6738, picks 59.9% vs 56.8%. Compare on matching seasons:

```powershell
nhl run --method v2                     # writes output/v2/
nhl backtest --method v1 v2 --from 20102011
nhl backtest --method v2 --from 20102011 --grid xg.weight=0.4,0.6 xg.form=share,poisson
```

## 6. The NHL API

The API has no official documentation. The community reference is
<https://github.com/Zmalski/NHL-API-Reference>. This project uses:

| Data | Endpoint |
|---|---|
| Every game of a season, one call | `api.nhle.com/stats/rest/en/game?limit=-1&cayenneExp=season=20242025` |
| Team ids and franchise links | `api.nhle.com/stats/rest/en/team`, `.../franchise?include=teams` |
| Season dates and rule flags | `api-web.nhle.com/v1/standings-season` |
| Divisions (end-of-season standings) | `api-web.nhle.com/v1/standings/{YYYY-MM-DD}` or `/standings/now` |

Things to know:
- **Game types:** 1 preseason, 2 regular season, 3 playoffs, 19/20 4 Nations / All-Star. Only 2 and 3 are used.
- **Finished games** have `gameStateId` 7 (6 for preseason). Unplayed "if necessary" playoff games stay in
  the data as scheduled and are ignored.
- **OT and SO** aren't labelled in the stats API. In the regular season, `period` 4 is OT and 5 is a shootout.
  In the playoffs, period 5 is just double overtime.
- **`/now` endpoints redirect** (HTTP 307) to a dated URL.
- **Other useful endpoints** (`api-web.nhle.com/v1/`): `schedule/{date}` (a week, with
  `gameOutcome.lastPeriodType` and `neutralSite`), `score/{date}`, `club-schedule-season/{TEAM}/{season}`,
  `gamecenter/{id}/boxscore`, `playoff-bracket/{year}`, `season`.
- There is no documented rate limit. The client waits 0.5 s between requests and caches everything.

## 7. Command reference

| Command | Purpose |
|---|---|
| `nhl update [--method v1\|v2] [--no-sim]` | Fetch the latest games, recompute and simulate (default v2) |
| `nhl simulate [--sims N] [--seed S] [--cold] [--backfill]` | Season odds for the current season |
| `nhl simulate --backtest [--date MM-DD] [--cold]` | Score the simulation on past seasons |
| `nhl simulate --checkpoints [--force]` | Past predictions at Thanksgiving, Christmas, the All-Star break, ... |
| `nhl fetch [--refresh-all] [--offline] [--run]` | Download from the API into `data/` |
| `nhl run [--method v2\|v1] [--top N]` | Recompute all seasons into `output/<method>/` |
| `nhl backtest [--method ...] [--grid NAME=V1,V2 ...] [--from S] [--to S] [--seasons]` | Score and tune the model |

## 8. Project layout

```
config/
  settings.toml           first season, game types, franchise continuations, neutral-site rules
  methods/*.toml          settings for v1 and v2 (the site's model)
data/
  games.csv               every game since 2005-06, played and upcoming (built by `nhl fetch`)
  teams.csv               NHL team id -> franchise -> franchise the rating is kept under
  divisions.csv           conference/division per franchise per season
  seasons.csv             season dates and game counts
  cache/                  raw API responses (not committed)
output/<method>/
  <season>/               ratings, team_games, games, predictions (current season only) .csv
                          simulation.csv (odds), simulation_points.csv (points distribution),
                          simulation_history.csv (odds by date), simulation_meta.json
  history.csv             each franchise's start/end/peak ELO and record per season
  accuracy.csv            prediction scores per season
  calibration.csv         predicted vs actual favourite win rate
  checkpoints.csv         past seasons' predictions at each checkpoint, with what happened
  run_meta.json           settings, counts and overall score of the last run
src/nhl_elo/              api.py, fetch.py, engine.py, backtest.py, simulate.py, checkpoints.py,
                          methods/, cli.py
src/nhl_elo/xg/           pbp.py, shots.py, players.py, rink.py, model.py, build.py, evaluate.py
data/players.csv          shooter handedness and position (for the off-wing feature)
output/xg/                game_xg.csv (team xG per game), shot_scores.csv, rink_bias.csv, predictive_*.csv
output/players/           player tables and ratings for the website (`nhl xg export`, see section 9)
app/                      Streamlit site (streamlit_app.py + pages/), being replaced by web/
web/                      the new website: React + Mantine, built to static files (section 10)
tests/                    pytest suite
```

## 9. Expected goals (xG)

A talent-free shot model: the chance that an average shooter scores against an average goalie from a
given situation. Shooter and goalie talent go in a separate layer later (that's the player-rating input).

```powershell
.venv\Scripts\pip install -e .[xg]   # lightgbm, scikit-learn, pyarrow
nhl xg fetch      # play-by-play for every final game since 2009-10 (first run ~1 hour, then only new games)
nhl xg build      # shots -> rink adjustment -> rolling models -> output/xg/ (~10 minutes)
nhl xg evaluate   # how well xG predicts future goals, vs goals, shots and shot attempts
```

The nightly Action keeps the current season's xG up to date through `nhl xg lineups` (see
[Lineup-aware ELO](#lineup-aware-elo-v2-from-2025-26)); a full `nhl xg build` is run by hand. The play-by-play cache
(~270 MB) isn't committed; the Action keeps it between runs with `actions/cache`.

**Data.** `gamecenter/{id}/play-by-play`, 22,313 games. Shot coordinates start in 2009-10. Unblocked
attempts only (blocked shots are recorded where the block happened). Shootouts and penalty shots are left out.

**Model.**
- One LightGBM model per strength state: EV (5v5, 4v4), PP (incl. extra attacker and 3-on-3 OT), SH, EN.
- Rolling: each season is predicted by a model trained on the 5 seasons before it, so every value is out of
  sample. 2009-10 has no earlier data and uses the 5 seasons after it.
- Features: distance and angle (rink-adjusted), x/|y|, shot type, off-wing, previous event (type, team,
  seconds, distance, zone, spot and sideways movement from it), rebound + angle change, rush, off a turnover, score state, period, skaters.
- **Rink bias**: each rink's road-team shot distances are quantile-matched to road-team shots everywhere else
  (Schuckers & Curro). MSG records shots ~2.4 ft too close, Minnesota ~2.5 ft too far. The spread has shrunk
  from ~1.9 ft to ~0.7 ft since tracking arrived in 2023-24 (`rink_bias.csv`).
- **Flurry adjustment**: shot n in a quick sequence is worth xG × Π(1 − earlier xG), so a flurry is worth at
  most one goal. Team ratings should use `fxgf`/`fxga`.

**Recording changes the model has to live with.** Rebound-like follow-ups doubled from 2019-20 on and score
about half as often as they used to; "snap" took over from "wrist" in 2024-25; bat/poke/between-legs appear
in 2022-23; a missing shot type appears almost only on goals in recent seasons (a leak if used). Fixes: merged
shot-type groups, recent seasons weighted 0.7^age, and the season as a feature so a new season is treated like
the latest one. That cut the rebound over-prediction from 1.25-1.5× to 1.0-1.3× and season totals are within
±4% except 2019-20 (+10%, the first season after the change). An in-season recalibration was tried and
didn't help (log-loss 0.20872 vs 0.20879), so it isn't used.

**Snap shots.** Snap shots score more often than wrist shots from the same range, but scorekeepers use the label
very differently (2026-27: Montreal calls 95% of visitors' wrist and snap shots "snap", San Jose 7%). A separate snap
type would hand extra xG to shooters in snap-happy rinks, so the two stay merged and `snap_resid` says how telling the
label is at that rink (`rink.snap_shares`: visitors' shots, last season's share counting as 300 shots). On 2021-22 to
2026-27 (655,000 shots) it lowers log-loss by 0.0006 (95% CI 0.0005 to 0.0007), lower in all six seasons; snap goals per xG in
2024-25 on go from 1.16 to 1.01 at even strength and 1.24 to 1.05 on the power play. ELO log-loss is unchanged. A change
to the shot model must also change `model.MODEL_VERSION`, which makes the next run score finished seasons again.

**Goal clock.** From 2023-24 the feed stamps saves, misses and blocks about 1.4 seconds earlier than before, but not goals
(the time from a saved shot to the whistle when the goalie freezes it went from 0.74 to about 2.1 seconds). A longer gap
since the previous event then partly meant "it went in", and the model learned it: goals got too much xG. The gaps behind
`prev_seconds`, rebound, rush, turnover and flurries now count a goal from that much earlier (`shots.GOAL_CLOCK_LAG`).

**Side to side.** `model.side_to_side` adds five inputs to the EV and PP models from the previous recorded event's spot: its y toward the shot's side,
the sideways change, its x, the angle swept around the net and the sideways speed. Passes aren't in the feed, so a clean
cross-ice pass with no event before it is still invisible. On 2021-22 to 2026-27 (635,000 even-strength and power-play shots) it
lowers log-loss by 0.0009 (95% CI 0.0008 to 0.0010), lower in all six seasons, and by 0.0005 with every timing input left out.

**Tip level.** Scorers call more shots tips every year (9.7% of shots in 2021-22, 12.5% in 2026-27) and the extra ones are less
dangerous, so tips scored 0.88 goals per xG from 2022-23 on. `model.tip_level` shifts tips (EV and PP) on the log-odds scale by
log((goals + 20) / (xG + 20)) over last season's tips and this season's before that date, which brings it to 0.97. The model's own
value stays in the shot cache as `xg_model`. Displayed GSAx is centred on the season's average goalie, so it barely moves.

**Feed check.** `nhl xg feed`, last in the nightly, compares the last 60 games with `config/feed_normal.toml`: events per game,
shot types, distances, missing values and the shot clock above. Anything outside its tolerance fails the run after the
results are committed. Tolerances are 5 times the usual wobble between 60-game stretches (2016-17 on). Run over past
seasons, that flags the 2023-24 clock and the 2024-25 giveaway change in every stretch, with no false alarm inside a season since 2020-21 (slow drift from one
season to the next can still trip it).
When it fails, check what the model does with that number, then set the new normal.

**Accuracy** (2010-11 to now, 1.79M shots): log-loss 0.2089, AUC 0.787, total xG 1.01× goals.
Logistic baseline (distance, angle, type, rebound, rush, state): 0.2173, AUC 0.761.

**Does it tell us more than goals?** Each team's share in the first half of a season vs its goal share in the
second half (524 team-seasons):

| | GF% | SF% | CF% | FF% | xGF% | flurry xGF% |
|---|---|---|---|---|---|---|
| All situations | 0.523 | 0.484 | 0.472 | 0.490 | 0.543 | **0.546** |
| 5v5 | 0.414 | 0.416 | 0.412 | 0.417 | 0.450 | **0.454** |

Leaving score state out made no difference per shot but was worse here (0.534), so it stays in.


### Coaches (`nhl coaches`)

`data/coaches.csv` names the head coach of each side in every game since 2009-10 (NHL web API, `gamecenter/<id>/right-rail`).
The nightly run adds the new games, then rebuilds `output/v2/coach_stints.csv` (one row per coach per team: record, 5v5 xG share,
ELO won or lost in games, and the usual swing over that many games at each confidence level) and `coach_seasons.csv` (the same by
season). It describes the team, not the coach: roster, goalies and luck are all in it. Code: `src/nhl_elo/coaches.py`.

### Adjusted player ratings (RAPM)

`src/nhl_elo/xg/rapm.py` rates skaters by their 5v5 xG impact after removing teammates, opponents, zone
starts, score and home ice. Each 5v5 stint (same 10 skaters, score and faceoff) is one observation per team on
offense; xG/60 is regressed on offense and defense terms for every skater plus context, by weighted ridge
(weight = stint length). Each season is shrunk toward 75% of the previous season's estimates (λ 30,000 for the
first season, 80,000 after; 5-fold CV by game). Shift charts come from `api.nhle.com/stats/rest/en/shiftcharts`
(cached in `data/cache/shifts/`; about 5% of games since 2024-25 have none).
Right after a game the NHL's chart can cover only part of it, so every run compares each stored chart's ice time with the
box score and asks again (chart API, then HTML reports) for any more than 0.5% off, keeping the closer one.

Out-of-sample checks (gain in stint-level weighted MSE over a model with context only):

| | 2025-26 H1 → H2 | 2026-27 to Nov 7 → after |
|---|---|---|
| teams + context | +0.053 | −0.057 |
| raw on-ice + context | +0.122 | −0.249 |
| RAPM, no prior | +0.177 | +0.096 |
| **RAPM, prior** | **+0.208** | **+0.187** |

Predicting 2025-26 from 2024-25 alone: RAPM +0.153 vs raw on-ice +0.136 (+0.147 vs +0.135 for stints with a
team-changer). Raw numbers correlate better year to year for players who stay put (they carry team effects), but
predict new games worse.

**Power play and penalty kill.** The same model on 5-on-4 stints only: one row per stint with the team that has
the extra skater on offense, so it estimates PP offense and PK defense (`game_stints(..., strengths=PP)`,
`design_rows(..., powerplay=True)`; λ 15,000, full previous-season prior). Gain over context-only: 2025-26
H1 → H2 +0.92 (raw PP/PK on-ice −1.19), early 2026-27 +0.70 (raw −1.84), 2024-25 → 2025-26 +0.97 (raw +0.87).

**Finishing** (`src/nhl_elo/xg/finishing.py`). Goals ~ Poisson(f × ixG), f ~ Gamma(k, k): f = (k + Σ aG) / (k + Σ a·ixG)
with a = 0.8^(seasons ago), empty-net shots excluded, k = 50 (needs shot xG from 2021-22, i.e. play-by-play from
2016-17). Next-season goal deviance gain over ixG alone, 2022-23 … 2026-27: +35.9, +48.7, +45.7, +32.8, +21.1.
Unshrunk career G/ixG is far worse than ixG alone (−2,573 over four seasons).

**Total value** = 5v5 net xG/60 × 5v5 TOI + PP xGF/60 × PP TOI + PK xGA/60 × PK TOI + (f − 1) × ixG, in goals above an
average skater.

**Goaltending** (`src/nhl_elo/xg/goalies.py`). GA ~ Poisson(q × xGA), q ~ Gamma(k, k), unblocked non-empty-net shots,
2021-22 on: q = (500 + ΣGA) / (500 + ΣxGA), seasons weighted equally (k 300/500/800, decay 0.6/0.8/1.0 tested on
next-season goals allowed, 2022-23 … 2025-26; best k 500, decay 1.0: gain +29.9; 2026-27 held out +4.1). Talent varies
±3 goals per 100 xGA between goalies; one season's GSAx/100 xGA varies ±17. Year-to-year r of GSAx/xGA: 0.15.

- Output: talent = `gk_saved_per100` = (1 − q) × 100, goals saved per 100 xGA vs average. Its standard error is
  `gk_q_sd` × 100, with `gk_q_sd` = √(500 + ΣGA) / (500 + ΣxGA), the posterior SD.
- Input: all strengths, regular season and playoffs; penalty shots and shootouts are dropped in `shots.py`. xGA is the raw
  shot xG, not flurry-adjusted and not scaled to the season's goals. (The published `xga_faced` and `gsax` are scaled, by
  `xga_scale`, so they don't sum to `gk_xga`.)
- Weight on his own record = xGA / (500 + xGA): about 25% after one starter season (165 xGA), 50% at 500, 67% at 1,000. A
  goalie with no shots faced is q = 1.
- Example (ratings of 2026-12-23): Shesterkin, GA 795, xGA 953.65: q = 1295 / 1453.65 = 0.8909, talent +10.9, SE 2.5, 90%
  range +6.8 to +15.0. Unshrunk he is +16.6.
- "Average" is the xG model's, q = 1. Ratings are not re-centred, so seasons in which the model runs high or low shift them:
  the 84 goalies rated on 2026-12-23 together allowed 0.971 goals per xGA.
- Uses: the starter's lineup term (1 − q) × league xGA per team-game (`lineup.goalie_strength`) and pELO, (1 − q) × his own
  unscaled xGA per game × 139 (`web/src/lib/pelo.ts`). Refitted every run for the site and upcoming games; past games use
  the 14-day snapshots.
- `goalie_history.csv` (`history.goalie_history`) uses the same formula over the last five seasons, regular season only, so
  its `talent` differs from `ratings.csv`.
- Goalies who change teams: past GSAx predicts nothing (gain −0.5, 95% CI −7 to +7, vs +34.5 [10, 60] for goalies who
  stay). A joint goalie + team Poisson ridge (`fit_joint`) does not help (+30.05 vs +29.88): team terms don't carry over
  to a new goalie either. A later check (2026-12-18, even strength) found GSAx/100 repeating about as well after a move
  (r 0.23, n = 58) as without one (0.25, n = 174), so this is unsettled.
- Shooter-adjusted xGA (each shot × its shooter's prior-season finishing, normalized per season): no gain (+29.46 vs +29.89).


### Lineup-aware ELO (v2, from 2025-26)

`src/nhl_elo/xg/lineup.py` (the only place a lineup is valued: played games, forecasts and backtests all use it) turns the player ratings into a strength for each team's lineup in each game, in goals per
game vs an average lineup: the dressed skaters' 5v5, PP and PK RAPM × their expected ice time, their finishing × expected
ixG, and the starting goalie's talent × league xGA per game. Every input is fitted only on games before the game, in
snapshots every 14 days (`snapshots`, `game_strengths`); the results are in `output/xg/lineup_strength.csv` (per game,
home − away) and `output/xg/team_lineup_strength.csv` (per team-game). `output/xg/usual_lineup.csv` holds
each team's usual lineup: who dressed in its last 30 games this season, all valued at the latest ratings. The site's team ELO
is the v2 team rating plus that, against the league average (`web/src/lib/teamElo.ts`); predictions don't use it.

v2 adds the lineup to its expectation, `E' = 1 / (1 + exp(−(logit E + 0.8 × L)))`, and uses E' in the update, so
from 2025-26 (when every team restarts at 1500, `lineup.start_regression = 1`) the team rating learns only what the
players don't explain, with K 6. Upcoming games use each team's typical lineup (mean of its last 10).

| | 2010-11 on | 2025-26 (tuning) | 2026-27 to Nov 27 (test) | picks 2026-27 |
|---|---|---|---|---|
| v1 | 0.67293 | 0.68916 | 0.67376 | 56.8% |
| v2 without lineup | 0.67101 | 0.68459 | 0.67004 | 56.8% |
| **v2 lineup-aware** | **0.67030** | **0.67680** | **0.66011** | **59.9%** |

2026-27 test, lineup-aware minus without: −0.0099 (95% CI −0.0171 to −0.0028, paired bootstrap of 414 games).
Playoff games get lineups too (ratings still from regular-season stints); on the 82 games of the 2025-26 playoffs the
lineup-aware version was slightly worse (0.672 vs 0.666) — a small sample, but worth watching.
A plain logistic on the lineup difference alone also beats the ELO (leave-one-month-out over 2025-26 and 2026-27,
1,723 games: 0.6738 vs 0.6820); fitted freely together, the ELO term gets almost no weight. The starting goalie alone
adds little: over 2022-23 to 2026-27 (5,600 games), ELO + goalie −0.0005 (CI −0.0016 to +0.0006).

`nhl simulate --method v2` is lineup-aware too: each simulated game shifts E by the two teams' typical lineup gap
(last 10 games before the simulation date) and uses K 6 for the hot rating updates. Simulating the rest of 2025-26 and
scoring it against what happened (Brier, lower is better):

| from | playoffs: v1 | v2 no lineup | **lineup-aware** | division: v1 | no lineup | **lineup-aware** |
|---|---|---|---|---|---|---|
| Nov 28 | 0.193 | 0.183 | **0.159** | 0.073 | 0.061 | **0.059** |
| Jan 1 | 0.179 | 0.166 | **0.146** | 0.062 | 0.052 | **0.044** |
| Mar 1 | 0.117 | 0.100 | **0.098** | 0.054 | 0.054 | 0.058 |

(One season, so treat it as a sanity check; Cup log-loss was worse with lineups, 2.21 vs 2.06 from Nov 28, which with
one Cup winner is mostly noise.)

**Rebuilding: `nhl xg lineups`** (needs `pip install -e .[xg]`). Downloads any missing play-by-play (from 2016-17, for
the shot models' training windows) and shift charts (from 2024-25), scores shot xG per season from 2021-22, builds
stints, refits the snapshots and rewrites `lineup_strength.csv` and `team_lineup_strength.csv`. It also refreshes the
current season's rows of `game_xg.csv`, so the xG blend keeps up without a full `nhl xg build` (this fast rebuild trains
only on the last five seasons; against the full build it differs by 0.009 xG per team-game on average, r 0.9996, and the
backtest is unchanged). Finished seasons are cached in `data/cache/xg/`; a normal run takes about 3 minutes, a first run
about 40 minutes of downloads. The nightly workflow runs it, then `nhl run`/`nhl simulate --method v2`, in a step that
can fail or time out without blocking the v1 update (the site then shows the previous night's v2).

### Player export for the website (`nhl xg export`)

Runs after `nhl xg lineups` (the nightly workflow does both) and writes `output/players/` from what that step cached.
It downloads only box scores it hasn't seen (`data/cache/box/`, ~3,000 on a first run); if one can't be downloaded
the export fails and yesterday's files stay. Higher is better in every rating column except `gk_q` (rank goalies by
`gk_saved_per100`). All rates are per 60 minutes of the stated situation; xG on-ice numbers are flurry-adjusted.

| File | One row per | Columns |
|---|---|---|
| `skaters_<season>.csv` (from 2024-25) | skater, regular season | `team` (latest), `teams` (all, in order), `gp`, `gp_shifts` (games with a shift chart: on-ice and 5v5 TOI cover only these), `toi`, `toi_5v5`, `iff`, `isog`, `g`, `ixg`, `g_minus_ixg`, `ixg_per60`, `g_5v5`, `ixg_5v5`, on-ice `oi_xgf/xga/gf/ga` (all and `_5v5`), `oi_xgf_pct_5v5`, `rel_xgf_pct_5v5`, `oi_xgf/xga/xg_pm_per60_5v5`; standard errors `oi_xgf_per60_5v5_se`, `oi_xga_per60_5v5_se`, `oi_xgf_pct_5v5_se`, `rel_xgf_pct_5v5_se` from game-to-game variation (ratio estimator over his shift-chart games; blank under 10 games) |
| `goalies_<season>.csv` | goalie, regular season | `gp`, `toi`, `sa_unblocked`, `sog_faced`, `ga`, `xga_faced`, `gsax` (= xGA − GA), `gsax_per100`, `sv_pct` (saves / shots on goal), `xsv_pct` (1 − xGA / shots on goal) |
| `ratings.csv` | skater dressed / goalie who played this season | as of the day after the last game: `ev_off`, `ev_def`, `ev_net` (5v5 RAPM, xG/60 vs average) with `_se` and `ev_toi`; `ev_source` = `season` (fitted on this season's games, chained to last season) or `prior` (no 5v5 minutes yet: last season's estimate × 0.75); `pp`, `pk` (5-on-4 / 4-on-5 xG/60) with `_se`, `_toi`; `fin` (finishing multiplier, 1 = average) with `fin_sd`, `fin_shots`, `fin_ixg`; goalies: `gk_q` (goals allowed per expected goal, shrunk), `gk_q_sd`, `gk_saved_per100` = (1 − q) × 100, `gk_xga`, `gk_ga` |
| `ratings_history.csv` | player × 14-day snapshot | `date`, `season`, `ev_off`, `ev_def`, `ev_net`, `pp`, `pk`, `fin`, `gk_q` and their standard errors (`_se`, `fin_sd`, `gk_q_sd`), each fitted on games before `date` only (5v5/PP/PK from 2025-26, finishing and goalies from 2022-23) |
| `games_<season>_<TEAM>.csv` (from 2024-25) | player × game, one file per team | `game_id`, `date`, `team`, `opp`, `has_shifts`, `toi`, `toi_5v5`, `toi_pp`, `toi_pk` (power play / penalty kill: his team has more / fewer skaters, both goalies in; from the shift chart; blank in seasons cached before 2026-11-30), `iff`, `isog`, `g`, `ixg`, `g_5v5`, `ixg_5v5`, on-ice 5v5 `oi_xgf/xga/gf/ga_5v5`, team 5v5 `team_xgf/xga_5v5`, goalie `sa_unblocked`, `ga`, `xga_faced`, `gsax`; a traded player's games are in each team's file |
| `context_<season>.csv` (current season) | skater × team (+ `ALL` if traded) | what explains his raw 5v5 on-ice net xG/60: `raw_net60` = `own` (his rating) + `teammates` + `opponents` + `zone` + `score_home` + `luck` (exact, from the 5v5 rating model's terms over his stints); `qot`/`qoc` (average net rating of teammates / opponents, time-weighted), `oz_pct` (offensive share of his O/D zone starts), `xgf60`, `xga60`, `toi_5v5` (`src/nhl_elo/xg/context.py`) |
| `linemates_<season>.csv` (current season) | skater × team × linemate | top 3 5v5 linemates (10+ min): `toi_with`, `xgf_with`, `xga_with`, and the same without that linemate |
| `team_xg_<season>.csv` (current season) | team × game | `game_id`, `team`, `opp`, `home`, `gf`, `ga`, flurry-adjusted `xgf`, `xga`, and the same at 5v5 (from `output/xg/game_xg.csv`) |
| `../games/<season>/<game_id>.csv` (current season, `output/games/`) | unblocked shot | `period`, `t` (seconds into the game), `team`, `shooter`, `goalie` (blank = empty net), `result` (G/S/M), `shot_type`, `x`, `y` (feet; the shooting team attacks the +x net), `state` (EV/PP/SH/EN), `xg`, `xg_flurry`. Only new or changed games are rewritten. |
| `meta.json` | — | `as_of`, `last_game`, `current_season`, per-season game counts (with shift charts), row counts and `league_avg.xgf60_5v5` |

Names come from `data/players.csv` (NHL player landing pages), which the export extends to every dressed player.

## 10. The website

The new site lives in `web/` (React, TypeScript, Mantine, built with Vite) and is served as static files from
Cloudflare Pages at https://greyareahockey.com (the project's pages.dev address redirects there; grayareahockey.com too). It has no server: at build time `web/scripts/copy-data.mjs` copies
`output/players/*` and `data/players.csv` into `web/public/data/` (plus the site model's current-season team files from `output/v2/<season>/` as `elo_*.csv`: ratings, team games, games, predictions, simulation), and the pages read those files in the browser.
The Streamlit site keeps running until the team pages move over.

**Usual range** (game pages, player and team cards, 10-game form, "above their usual"). One function in
`web/src/lib/posts/breakdown.ts`: typical = his own rate × the night's 5v5 minutes; the width is his spread per √hour
blended with the league's, which counts as 40 extra games (`SPREAD_PRIOR_GAMES`). Described on the site at `/model#usual`.

**Social posts (drafts).** `npm run build` ends with `npm run posts` (`web/scripts/posts/build.ts`), which draws the
day's post cards from the published data with the same `web/src/lib` code the site uses, and writes PNG + SVG images and
`posts.json` (captions, alt text, whether each is due today) into `web/dist/posts/`. Nothing is committed: the images
are rebuilt with every deploy. Review them at `/posts` (not in the menu, `noindex`, disallowed in robots.txt): download
each image and copy its caption and alt text. Schedule: daily recap after any night with games, game spotlight when a
winner was outchanced by 0.75+ xG, playoff movers on Mondays, Real or grey? on Wednesdays (the post day is the morning
after the last game). The card code is in `web/src/lib/posts/` (shared with the site). Fonts are Barlow TTFs (SIL Open Font
License) in `web/public/fonts/`; images are rendered with resvg (`@resvg/resvg-js` in the build, `@resvg/resvg-wasm` in the
browser). `/posts` also has **Make a post**: pick any team and any of its games this season for a one-team game card
(score, xG battle, who drove it, goalie, season context), drawn in the browser and downloadable as PNG.
Team game, spotlight, game preview, playoff movers, Real or grey?, player card, players like him and the playoff race also come as a 9:16 video for Reels (`web/src/lib/posts/*Reel.ts` draw the frames on `reelKit.ts`, `video.ts` encodes them in the browser; made by hand, never auto-posted). Cards stop at the last night on which every game is final, so a run partway through a day's games rebuilds the
morning's cards rather than part of the new day. `POSTS_THROUGH=YYYY-MM-DD npm run posts` previews them as of an earlier night.
**Posting with approval** (`.github/workflows/social-post.yml`, `web/scripts/posts/publish.ts`). After each
nightly-triggered deploy, the "Social posts" workflow takes that deploy's post cards (an artifact named `posts`), lists
what's due today and waits: its `post` job uses the GitHub environment `social`, which has a required reviewer, so
GitHub emails (and GitHub Mobile notifies) the reviewer. Review the cards at https://greyareahockey.com/posts, then
**Approve and deploy** to post or **Reject** to skip the day. It posts each due card once per day (a cache key per
post day), never cards from another day, and only to the platforms set up (Bluesky and X: environment secrets
`BSKY_HANDLE` and `BSKY_APP_PASSWORD`, an app password; `X_CLIENT_ID`, `X_CLIENT_SECRET`, `X_REFRESH_TOKEN`
and `CF_KV_TOKEN`). X uses OAuth 2.0: get the refresh token by running
`node web/scripts/posts/x-authorize.mjs` once on your own computer (the console's generator lacks `media.write`). It works once, so each run saves the next one in a private Cloudflare KV namespace
(`CF_KV_TOKEN`: Workers KV Storage, Edit). To test without posting, run Actions > X sign-in check. Each platform is marked posted separately, so a failure on one is retried alone with "Re-run failed jobs". `node web/scripts/posts/publish.ts <dir> --dry-run` prints
what would be posted.

**Formats by platform** (`web/src/lib/posts/platforms.ts`): X, Bluesky, Threads and Instagram get 4:5 portrait images
(1080 × 1350, the tallest single image their feeds show uncropped); Discord gets 16:9 landscape (1200 × 675). The recap,
spotlight, movers and team-game cards are drawn in both shapes (`{kind}-portrait.png`, `{kind}-landscape.png`); Real or
grey? and the player breakdown are portrait only. Captions are built from parts (lines in priority order plus a link) and
fitted per platform: X 280 by X's own count (no link: X charges far more for a post with one), Bluesky 300, Threads 500, Instagram points to the link in bio,
Discord uses markdown with the link in `< >`. The build fails if any caption is over its limit. The platform picker at
the top of `/posts` switches every card's image and caption and shows the character count.

**Branding.** The public name is **Grey Area** ("hockey numbers, honestly"), spelled *grey*. The mark is the
neutral zone: two blue lines with the grey zone between and a thin red centre line. The colours and fonts are placeholders
until a designer refines them, and all live in two places: `web/src/theme.ts` (Mantine colours, fonts) and the top of
`web/src/app.css` (ink, zone grey, blue = clearly better, red = clearly worse, chart series). Light mode is ice
(`#f5f8fb`); dark mode is graphite, not navy. No "NHL" in the name, no team logos, and the menu footer carries a
non-affiliation line on every page. Domain: greyareahockey.com (grayareahockey.com redirects). Social: @greyareahockey on X, Instagram, Threads and Reddit; @greyareahockey.com on Bluesky (a `_atproto` TXT record in Cloudflare DNS). Contact: hello@greyareahockey.com (Cloudflare Email Routing). `/posts` is behind Cloudflare Access (Zero Trust app on `greyareahockey.com/posts*`, one allowed email). `web/scripts/sitemap.mjs` writes `dist/sitemap.xml` at build, and `web/scripts/pages.ts` writes one HTML file per team, player, game and main page (`dist/player/123.html`, served at `/player/123`) with its own title, description and link-preview tags; the preview image is `web/public/og.png` everywhere for now.

```powershell
cd web
npm install            # once
npm run dev            # http://localhost:5173, with the data currently in output/players
npm run build          # what the deploy runs: copy data, type-check, build into web/dist
```

`.github/workflows/deploy-site.yml` builds and uploads it with Wrangler (secrets `CLOUDFLARE_API_TOKEN`,
`CLOUDFLARE_ACCOUNT_ID`): to production after each successful nightly run and on pushes to `main` that touch `web/`,
and to a preview at `https://pr-<number>.nhl-elo.pages.dev` for each PR (the link is posted on the PR). URLs like
`/player/8478402` work because Pages serves `index.html` for any path that isn't a file.

**Skaters leaderboard** (`/skaters`): four column views, shared with the team pages' skater table: **Overview** (the
default: G, A, PTS, TOI/GP, pELO, 5v5 xGF%, 5v5 Impact), **Shooting**, **On-ice 5v5** (raw) and **Impact** (adjusted,
current season: 5v5, offence, defence, PP, PK, finishing); filters for season, position, team (anyone who played for it
this season), minimum all-situations ice time (default about 8 minutes per team game so far) and name; percentiles
within forwards / defencemen over the ice-time minimum; CSV download of the filtered view. Everything is in the URL,
e.g. `/skaters?view=impact&pos=D&team=SEA&pctl=1`.

On the site, the adjusted (RAPM) per-60 ratings are called **Impact** (5v5 Impact, Off Impact, Def Impact, PP Impact,
PK Impact); data files keep the `ev_net`, `ev_off`, `ev_def`, `pp`, `pk` columns.

The rules behind it live in `web/src/lib/skaters.ts`, kept free of React and browser code: metric definitions and
plain-language wording, the 90% colouring rule (`verdictOf`), filters, `percentiles`, `leaders` and `toCsv`. Use it
for anything else that summarizes players (e.g. generated posts on top performers) so the numbers and wording match
the site. Node 22.18+ runs it directly: `import { mergeRatings, leaders } from "./web/src/lib/skaters.ts"`.

The site's **The model & credits** page (`web/src/pages/Model.tsx`) compares this model with FiveThirtyEight's NHL
Elo, MoneyPuck, Evolving-Hockey and HockeyStats.com, credits the work it builds on (Elo, FiveThirtyEight's
margin-of-victory multiplier, MoneyPuck's flurry adjustment, Schuckers & Curro's rink correction, Macdonald's and
Evolving-Hockey's RAPM), and states that the xG model, player ratings, v2 and the site were built with AI assistance
(Claude) from the original ELO model. Keep it current when the method changes.

## Earlier seasons and age comparisons

`nhl xg history` writes `output/players/career_history.csv` and `career.json` (forwards) and `career_d.json` (defencemen), with 5v5 Impact (combined, offence, defence) back to 2011-12,
the next-season scoring ranges
and on-ice 5v5 xG shares back to 2010-11 (the player pages' "By season" rows before
2024-25 and "For his age and experience"). A season only counts once the next one has final games, so the
"Yearly career history" workflow runs it on October 20 and opens a pull request; the nightly job doesn't run it.

It also writes `franchise_skaters.csv`, every skater's totals with each franchise since 2010-11 (moves and renames
followed), for "Franchise leaders" on the team pages, and `traded_seasons.csv`, which splits the 2010-11 to 2023-24 seasons
shared between teams (NHL game logs, our own ixG of the shots). The site adds the seasons after `through` from
`games_<season>_<team>.csv` and `ratings.csv`. How the Impact ranges are added up: `src/nhl_elo/xg/franchise.py`.
