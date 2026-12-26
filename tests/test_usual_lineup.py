"""The usual lineup shown in the site's team ELO: last 30 games' lineups, all at today's ratings."""

import pandas as pd
import pytest

from nhl_elo.xg import lineup as LU

S = pd.Series


def _snap(ev1=0.4):
    return {"use": pd.DataFrame({"ev5": [15.0, 10.0], "pp": [2.0, 0.0], "pk": [0.0, 1.0]}, index=[1, 2]),
            "ev": S({1: ev1, 2: -0.2}), "pp": S({1: 1.0}), "pk": S({2: 0.5}), "fin": S({1: 1.1}), "ixg_pg": S({1: 0.3, 2: 0.1}),
            "q": S({8: 0.95, 9: 1.04})}


def _lineups(n, season=20262027, start=0):
    return pd.DataFrame([{"game_id": season * 100 + i, "season": season, "date": pd.Timestamp("2026-10-01") + pd.Timedelta(days=start + 2 * i),
                          "home": 55, "away": 23, "home_sk": (1, 2), "away_sk": (2,), "home_g": 9 if i < 2 else 8, "away_g": 9} for i in range(n)])


def test_averages_the_window_at_one_set_of_ratings():
    s = _snap()
    u = LU.usual_strengths(_lineups(5), s, 3.0, 20262027, games=4).set_index("team")
    v = {g: LU.team_strength(s, (1, 2), g, 3.0)["total"] for g in (8, 9)}
    assert u.at[55, "games"] == 4
    assert u.at[55, "total"] == pytest.approx((v[9] + 3 * v[8]) / 4)          # game 1 is outside the window
    better = LU.usual_strengths(_lineups(5), _snap(0.8), 3.0, 20262027, games=4).set_index("team")
    assert better.at[55, "total"] > u.at[55, "total"]                         # every game follows today's rating


def test_only_this_season_and_empty_before_it_starts():
    old = _lineups(3, 20252026, start=-300)
    assert LU.usual_strengths(old, _snap(), 3.0, 20262027).empty
    u = LU.usual_strengths(pd.concat([old, _lineups(2)]), _snap(), 3.0, 20262027)
    assert set(u["games"]) == {2}
    assert list(LU.usual_strengths(old.iloc[:0], {}, 3.0, 20262027).columns) == ["team", "season", "games", "skaters", "gk", "total"]
