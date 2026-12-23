"""The nightly check that the NHL feed's numbers still look normal (xg/feed.py)."""

import pytest
from test_xg import HOME, _game, _play

from nhl_elo.xg import feed as F
from nhl_elo.xg.shots import clock_lag


def _shot(eid, typ, clock, **extra):
    who = "scoringPlayerId" if typ == "goal" else "shootingPlayerId"
    return _play(eid, typ, 1, clock, {"xCoord": 79, "yCoord": 0, who: 1, "shotType": "wrist", "eventOwnerTeamId": HOME} | extra, side="left")


def _pbp():
    return _game([_shot(1, "shot-on-goal", "05:00"), _play(2, "stoppage", 1, "05:02", {"reason": "goalie-stopped-after-sog"}),
                  _shot(3, "shot-on-goal", "06:00", shotType="snap"), _play(4, "stoppage", 1, "06:09", {"reason": "icing"}),
                  _shot(5, "goal", "07:00", shotType=None), _play(6, "hit", 1, "08:00", {"eventOwnerTeamId": HOME})])


def test_freeze_gaps_use_only_frozen_saves():
    assert F.freeze_gaps(_pbp()) == [2]


def test_measure():
    m = F.measure([_pbp(), _pbp()])
    assert m["hits"] == 1 and m["shots_on_goal"] == 3 and m["goals"] == 1
    assert m["snap_share"] == pytest.approx(1 / 3) and m["shot_distance"] == pytest.approx(10)
    assert m["goals_without_type"] == 1 and m["others_without_type"] == 0
    assert m["shot_to_whistle"] == 2


def test_every_normal_is_measured():
    assert set(F.normals(20262027)) == set(F.measure([_pbp()]))


def test_changes_are_flagged_and_normal_games_are_not():
    normal = F.normals(20262027)
    usual = {k: want for k, (want, _) in normal.items()}
    assert F.compare(usual, normal) == []
    assert "GOAL_CLOCK_LAG" in F.compare(usual | {"shot_to_whistle": F.BASE_GAP}, normal)[0]     # the clock before 2023-24
    assert len(F.compare(usual | {"giveaways": 17.3, "takeaways": 14.8}, normal)) == 2              # the counts before 2024-25
    assert len(F.compare(usual | {"hits": float("nan")}, normal)) == 1
    assert normal["shot_to_whistle"][0] == pytest.approx(F.BASE_GAP + clock_lag(20262027))
