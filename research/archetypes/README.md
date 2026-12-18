# Archetypes, team types and team effects (research)

Overnight exploratory work, 2026-12-18. Nothing here is wired into the pipeline, tests or site.
Full write-up: project doc `claude/archetypes-and-team-types.md`.

## Outputs (`output/`)
- `player_archetypes.csv`: regular player-seasons (5v5 minutes 400+, or 150+ in partial 2026-27), 2016-17 to 2026-27 (2020-21 excluded), with archetype and key rates.
- `team_types.csv`: team-seasons with team type, forward shape, composition and results.
- `team_system_effect.csv`: team-season effect on skaters' on-ice CF%, xGD/60, attempts against/60 (player fixed effects, shrunk).
- `team_type_fixed_centres.csv`: centres of the six team types, fit on 2016-17 to 2021-22; `team_types.csv` column `type_fixed` applies them to every season (use this, not `team_type`).
- `frozen_predictions_2026-27.csv`: pre-season-style predictions frozen 2026-12-17; score with `scripts/score_frozen.py` after more games are played.
- `prior_benchmark.csv`: leave-one-season-out R2 of the season-start ELO vs ELO + last-season CF% + role shares (`scripts/benchmark_prior.py`; needs `elo_start.csv` from `engine.replay`).

## Scripts (`scripts/`, run in this order; they expect a working dir with `raw/`, `feat/`, `xg/`)
fetch2.py (rate-limited NHL download) -> xg_run.py (project xG) -> extract.py / run_extract.py (per player-game counts from play-by-play and shifts) -> players.py, feats.py (rink adjustment, rates, talent score) -> arch.py, stage2.py (player archetypes) -> teams.py, stage3-6.py, outcomes.py (team features, types, outcomes) -> sysfx.py (team effects) -> goalie.py (goalie of each shot).

## Caveats
Associations, not causes; 2026-27 partial; pre-2021 xG weaker; talent score is points-based; scripts use absolute paths from the research session and need tidying before any reuse.

## Data coverage (fixed)
The NHL stats-API shift chart was empty for 235 of 558 regular-season games in 2026-27 and 57 of 1,312 in 2024-25. `scripts/fetch_html_shifts.py` fills them from the NHL HTML time-on-ice reports (the repo's own fallback; needs www.nhl.com), and all outputs here were rebuilt from the complete 11,972 games.

## Known weakness
The six team types are not stable: re-running after small data changes relabelled 26% of 2016-26 team-seasons (ARI .49). Player archetypes are stable (93-94% label agreement). Prefer the continuous team columns (talent, gap, scoring/two-way/checking shares) over `team_type`.

## Weekly refresh (one command)
`python research/archetypes/scripts/refresh_roles.py` rebuilds `data/player_roles.csv` and `data/team_zone_time.csv` for the site (add `--write`; without it, it is a dry run that reports what would change). It fetches new games, fills empty shift charts from the NHL HTML reports, checks that every final game has a shift chart (stops if not), re-projects xG for the season, rebuilds player features and roles, re-pulls EDGE zone time for the season's regulars and writes the two files, then prints how many players changed role. Role centres are fit on seasons before 2026-27 only, so a refresh moves only current-season labels. Takes about 4 minutes. It still needs the research workspace layout (older scripts hard-code `/home/claude/...` paths); moving it into the repo's own job is the next step. Season-specific constants live in `stage2.py` and must be updated for 2027-28 (the script stops if asked for another season).

## NHL EDGE zone time
`output/team_edge_zone_time.csv`: 5v5 offensive/neutral/defensive-zone share per team-season, 2023-24 on, minutes-weighted from NHL EDGE skater zone time (`scripts/edge_fetch.py`, needs a pairs CSV of season, player_id). Use approved 2026-12-18 for non-commercial publication of aggregated rates (no raw feed text); revisit if the site ever takes money.

## Kept off main (still on branch `research/archetypes-team-effects`)
Rush-shot proxy, RAPM team-term comparison, charts.
