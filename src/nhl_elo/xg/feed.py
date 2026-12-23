"""Do the NHL feed's numbers still mean what they did? `nhl xg feed`, run at the end of the nightly.

The API canary checks that the fields are there. This checks their values: the last RECENT_GAMES regular-season games
against what is normal (config/feed_normal.toml), so a change in how the league records games is seen within weeks, not
years. Two such changes went unnoticed at first: shot times in 2023-24 (below) and giveaways, which doubled in 2024-25.

A number outside its tolerance fails the run after the results are committed. Then either the feed is broken, or the
league records something differently: check what the xG model does with it, then set the new normal in the file.

The shot clock. When a goalie freezes a shot, the whistle follows at once. The average time from the shot to that whistle
was 0.74 seconds in 2019-20 to 2021-22 and about 2.1 from 2023-24 on: the feed began stamping shots at release, about 1.4
seconds earlier, but kept goals on the old clock (shots.GOAL_CLOCK_LAG corrects for it). No goal is used in the measure,
so it can't leak results into the xG model. Its normal comes from GOAL_CLOCK_LAG, not from the file.
"""

from __future__ import annotations

import tomllib
from collections import Counter

from ..config import CONFIG_DIR
from .pbp import final_games, load_pbp, pbp_path
from .shots import _seconds, clock_lag, parse_game

NORMAL = CONFIG_DIR / "feed_normal.toml"
RECENT_GAMES = 60     # about four nights to two weeks
BASE_GAP = 0.74       # seconds from shot to whistle before 2022-23
GAP_TOLERANCE = 0.3   # about 5 times how much it wobbles between 60-game stretches
MAX_GAP = 12          # longer: something else happened in between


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


def measure(games: list[dict]) -> dict[str, float]:
    """The checked numbers over some games' play-by-play. Shot numbers leave out shots into an empty net."""
    ev, types, gaps = Counter(), Counter(), []
    n = goals = no_type = goals_no_type = attempts = no_xy = 0
    dist = goal_dist = 0.0
    for pbp in games:
        for p in pbp.get("plays", []):
            ev[p["typeDescKey"]] += 1
            if p["typeDescKey"] in ("goal", "shot-on-goal", "missed-shot", "blocked-shot"):
                attempts += 1
                no_xy += (p.get("details") or {}).get("xCoord") is None
        gaps += freeze_gaps(pbp)
        for s in parse_game(pbp):
            if not s["unblocked"] or s["state"] == "EN":
                continue
            n += 1
            dist += s["dist"]
            types[s["shot_type"]] += 1
            if s["goal"]:
                goals += 1
                goal_dist += s["dist"]
                goals_no_type += s["shot_type"] == "unknown"
            else:
                no_type += s["shot_type"] == "unknown"
    per = lambda k, d: k / d if d else float("nan")
    g = len(games)
    return {
        "hits": per(ev["hit"], g), "giveaways": per(ev["giveaway"], g), "takeaways": per(ev["takeaway"], g),
        "blocked_shots": per(ev["blocked-shot"], g), "shots_on_goal": per(ev["shot-on-goal"] + ev["goal"], g),
        "missed_shots": per(ev["missed-shot"], g), "faceoffs": per(ev["faceoff"], g), "goals": per(goals, g),
        "shot_distance": per(dist, n), "goal_distance": per(goal_dist, goals),
        "snap_share": per(types["snap"], n), "slap_share": per(types["slap"], n), "backhand_share": per(types["backhand"], n),
        "tip_share": per(types["tip-in"] + types["deflected"], n),
        "goals_without_type": per(goals_no_type, goals), "others_without_type": per(no_type, n - goals),
        "attempts_without_location": per(no_xy, attempts), "shot_to_whistle": per(sum(gaps), len(gaps)),
    }


def normals(season: int) -> dict[str, tuple[float, float]]:
    """name -> (normal value, tolerance)."""
    with open(NORMAL, "rb") as f:
        out = {k: (float(v["normal"]), float(v["tolerance"])) for k, v in tomllib.load(f).items()}
    return out | {"shot_to_whistle": (BASE_GAP + clock_lag(season), GAP_TOLERANCE)}


def compare(seen: dict[str, float], normal: dict[str, tuple[float, float]]) -> list[str]:
    """One line per number outside its tolerance. A number that can't be computed counts as outside."""
    out = []
    for k, (want, tol) in normal.items():
        x = seen.get(k, float("nan"))
        if not abs(x - want) <= tol:
            fix = "shots.GOAL_CLOCK_LAG" if k == "shot_to_whistle" else f"config/{NORMAL.name}"
            out.append(f"{k}: {x:.3f}, normally {want:.3f} (within {tol:g}). Check what xG does with it, then {fix}")
    return out


def check_recent(log=print) -> list[str]:
    """Measure the season's last RECENT_GAMES regular-season games. -> what is off."""
    g = final_games()
    season = int(g["season"].max())
    ids = g.loc[(g["season"] == season) & (g["game_type"] == 2), "game_id"].astype(int)
    ids = [i for i in ids if pbp_path(i, season).exists()][-RECENT_GAMES:]
    if len(ids) < RECENT_GAMES:
        log(f"feed check: only {len(ids)} games this season, {RECENT_GAMES} needed; not checked")
        return []
    seen, normal = measure([load_pbp(i, season) for i in ids]), normals(season)
    for k, (want, tol) in normal.items():
        log(f"  {k:26s} {seen[k]:8.3f}   normally {want:8.3f} ± {tol:g}")
    return compare(seen, normal)
