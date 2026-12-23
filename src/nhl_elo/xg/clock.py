"""Has the feed's shot clock moved? `nhl xg clock`, run at the end of the nightly.

When a goalie freezes a shot, the whistle follows at once. The average time from the shot to that whistle was 0.74
seconds in 2019-20 to 2021-22 and about 2.1 from 2023-24 on: the feed began stamping shots at release, about 1.4 seconds
earlier, but kept goals on the old clock (shots.GOAL_CLOCK_LAG corrects for it). No goal is used here, so the measure
can't leak results into the xG model.

If the feed changes again, the average moves away from what shots.py assumes and the check fails: xG would then be
reading goals off the clock again.
"""

from __future__ import annotations

from .pbp import final_games, load_pbp, pbp_path
from .shots import _seconds, clock_lag

BASE_GAP = 0.74      # seconds from shot to whistle before the change
MAX_GAP = 12         # longer: something else happened in between
RECENT_GAMES = 60    # about 800 freezes: standard error about 0.03 seconds
TOLERANCE = 0.3
MIN_FREEZES = 200


def freeze_gaps(pbp: dict) -> list[int]:
    """Seconds from each saved shot to the whistle right after it for the goalie holding the puck."""
    plays = sorted(pbp.get("plays", []), key=lambda p: p.get("sortOrder", 0))
    at = lambda p: _seconds(p["periodDescriptor"]["number"], p["timeInPeriod"])
    out = []
    for a, b in zip(plays, plays[1:]):
        if a["typeDescKey"] == "shot-on-goal" and b["typeDescKey"] == "stoppage" \
                and ((b.get("details") or {}).get("reason") or "").startswith("goalie"):
            gap = at(b) - at(a)
            if 0 <= gap <= MAX_GAP:
                out.append(gap)
    return out


def check(gaps: list[int], season: int) -> tuple[bool, str]:
    """-> (is the clock where shots.py assumes?, one line saying so). Too few freezes to tell counts as fine."""
    if len(gaps) < MIN_FREEZES:
        return True, f"shot clock: only {len(gaps)} goalie freezes so far, not checked"
    mean, want = sum(gaps) / len(gaps), BASE_GAP + clock_lag(season)
    ok = abs(mean - want) <= TOLERANCE
    line = f"shot clock: {mean:.2f} s from shot to whistle over {len(gaps)} goalie freezes, {want:.2f} assumed"
    return ok, line if ok else line + ". The feed's timing has moved: measure it again and update shots.GOAL_CLOCK_LAG"


def check_recent(games: int = RECENT_GAMES) -> tuple[bool, str]:
    g = final_games()
    season = int(g["season"].max())
    g = g[g["season"] == season].tail(games)
    return check([x for i in g["game_id"].astype(int) if pbp_path(i, season).exists() for x in freeze_gaps(load_pbp(i, season))], season)
