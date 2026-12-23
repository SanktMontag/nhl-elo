"""The goal clock: goals are timed later than other shots since 2023-24 (shots.goal_clock)."""

import pytest
from test_xg import HOME, _game, _play

from nhl_elo.xg.shots import clock_lag, goal_clock, parse_game


def _shot(eid, typ, clock, x=79):
    who = "scoringPlayerId" if typ == "goal" else "shootingPlayerId"
    return _play(eid, typ, 1, clock, {"xCoord": x, "yCoord": 0, who: 1, "shotType": "wrist", "eventOwnerTeamId": HOME}, side="left")


def _parse(plays, season=20252026):
    return parse_game(_game(plays) | {"season": season})


def test_lag_by_season():
    assert clock_lag(20212022) == 0
    assert clock_lag(20252026) == pytest.approx(1.36)
    assert clock_lag(20302031) == clock_lag(20262027)      # a new season starts from the latest known


def test_goal_moves_by_whole_seconds_that_average_the_lag():
    moved = [100 - goal_clock(100, 0, 20252026, 2025020001 + i, 7) for i in range(4000)]
    assert set(moved) == {1, 2}
    assert sum(moved) / len(moved) == pytest.approx(1.36, abs=0.03)
    assert goal_clock(100, 0, 20252026, 1, 7) == goal_clock(100, 0, 20252026, 1, 7)
    assert goal_clock(100, 0, 20202021, 1, 7) == 100


def test_goal_never_passes_the_event_ahead_of_it():
    assert goal_clock(100, 100, 20252026, 1, 7) == 100
    rows = _parse([_shot(1, "shot-on-goal", "05:00"), _shot(2, "goal", "05:00")])
    assert rows[1]["prev_seconds"] == 0


def test_rebound_window_reaches_goals_stamped_late():
    """A goal 4 seconds after a save on the feed's clock is a rebound (3 seconds) on the shots' own clock."""
    save, goal = _parse([_shot(1, "shot-on-goal", "05:00"), _shot(2, "goal", "05:04")])
    assert goal["rebound"] and goal["prev_seconds"] in (2, 3) and goal["flurry_id"] == save["flurry_id"]
    assert goal["t"] == 304                                      # the official time is kept
    _, old = _parse([_shot(1, "shot-on-goal", "05:00"), _shot(2, "goal", "05:04")], season=20202021)
    assert not old["rebound"] and old["prev_seconds"] == 4


def test_only_goals_move():
    rows = _parse([_shot(1, "shot-on-goal", "05:00"), _shot(2, "shot-on-goal", "05:04")])
    assert rows[1]["prev_seconds"] == 4 and not rows[1]["rebound"]

