# Archetypes, team types and team effects (research branch)

Overnight exploratory work, 2026-12-18. Nothing here is wired into the pipeline, tests or site.
Full write-up: project doc `claude/archetypes-and-team-types.md`.

## Outputs (`output/`)
- `player_archetypes.csv`: regular player-seasons (5v5 minutes 400+, or 150+ in partial 2026-27), 2016-17 to 2026-27 (2020-21 excluded), with archetype and key rates.
- `team_types.csv`: team-seasons with team type, forward shape, composition and results.
- `team_system_effect.csv`: team-season effect on skaters' on-ice CF%, xGD/60, attempts against/60 (player fixed effects, shrunk).
- Four charts (PNG).

## Scripts (`scripts/`, run in this order; they expect a working dir with `raw/`, `feat/`, `xg/`)
fetch2.py (rate-limited NHL download) -> xg_run.py (project xG) -> extract.py / run_extract.py (per player-game counts from play-by-play and shifts) -> players.py, feats.py (rink adjustment, rates, talent score) -> arch.py, stage2.py (player archetypes) -> teams.py, stage3-6.py, outcomes.py (team features, types, outcomes) -> sysfx.py (team effects) -> goalie.py (goalie of each shot) -> charts.py. edge_fetch.py (NHL EDGE tracking pull) is unfinished.

## Caveats
Associations, not causes; 2026-27 partial; pre-2021 xG weaker; talent score is points-based; scripts use absolute paths from the research session and need tidying before any reuse.

## Data coverage warning
The NHL stats-API shift chart is empty for 235 of 558 regular-season games in 2026-27 (42%) and 57 of 1,312 in 2024-25. The repo falls back to NHL.com HTML reports, which were unreachable in the research workspace. 2026-27 player minutes, roles, on-ice rates and team effects therefore use 50-65% of each team's games and are noisier than they look. Rerun from the repo environment (with the HTML fallback) before using 2026-27 values publicly. Team results/xGD from `game_xg`, the frozen predictions and seasons before 2024-25 are unaffected.
