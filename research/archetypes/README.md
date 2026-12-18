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

## Data coverage (fixed)
The NHL stats-API shift chart was empty for 235 of 558 regular-season games in 2026-27 and 57 of 1,312 in 2024-25. `scripts/fetch_html_shifts.py` fills them from the NHL HTML time-on-ice reports (the repo's own fallback; needs www.nhl.com), and all outputs here were rebuilt from the complete 11,972 games.

## Known weakness
The six team types are not stable: re-running after small data changes relabelled 26% of 2016-26 team-seasons (ARI .49). Player archetypes are stable (93-94% label agreement). Prefer the continuous team columns (talent, gap, scoring/two-way/checking shares) over `team_type`.
