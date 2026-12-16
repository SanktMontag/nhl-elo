import pytest

pytest.importorskip("lightgbm")

from nhl_elo.xg.history import checkpoints, season_age  # noqa: E402


def test_season_age_is_taken_on_sept_15():
    assert season_age("2006-01-14", 20262027) == 20
    assert season_age("2006-09-15", 20262027) == 20
    assert season_age("2006-09-16", 20262027) == 19


def test_checkpoints_every_ten_games():
    rows = [("2026-10-01", 600, 1, 0.5)] * 25
    cp = checkpoints(rows, "2006-10-01")
    assert sorted(cp) == [10, 20]
    assert cp[10] == [20.0, 6.0, 3.0]
