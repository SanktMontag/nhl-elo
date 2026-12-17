import pandas as pd
import pytest

pytest.importorskip("lightgbm")

from nhl_elo.xg import history  # noqa: E402
from nhl_elo.xg.history import checkpoints, is_checkpoint, on_ice, projection, season_age, typical_career  # noqa: E402


def test_season_age_is_taken_on_sept_15():
    assert season_age("2006-01-14", 20262027) == 20
    assert season_age("2006-09-15", 20262027) == 20
    assert season_age("2006-09-16", 20262027) == 19


def test_checkpoints_spread_out_over_a_long_career():
    marks = [n for n in range(1, 451) if is_checkpoint(n)]
    assert marks[:10] == list(range(10, 101, 10))
    assert marks[10:13] == [125, 150, 175]
    assert marks[-4:] == [300, 350, 400, 450]


def test_checkpoints_every_ten_games():
    rows = [("2026-10-01", 600, 1, 0.5)] * 25
    cp = checkpoints(rows, "2006-10-01")
    assert sorted(cp) == [10, 20]
    assert cp[10] == [20.0, 6.0, 3.0]


def test_typical_career_counts_finished_cohorts_by_main_position():
    rows = [(20002001, 1, "C", 40, "1980-01-01", 20002001), (20052006, 1, "C", 60, "1980-01-01", 20002001),
            (20102011, 2, "D", 300, "1985-01-01", 20102011), (20102011, 3, "L", 5, "1985-01-01", 20102011),
            (20222023, 4, "C", 80, "2000-01-01", 20222023)]   # too recent to have run its course
    assert typical_career(rows, ("C", "L", "R"), 20232024) == {"games": 100, "age": 25, "n": 1}
    assert typical_career(rows, ("D",), 20232024)["games"] == 300


def test_on_ice_counts_a_shot_for_those_on_at_its_second():
    shots = pd.DataFrame({"state": ["EV", "EV", "PP"], "own_sk": [5, 5, 5], "opp_sk": [5, 5, 4],
                          "t": [10, 40, 50], "team": [1, 2, 1], "xg_flurry": [0.2, 0.3, 0.9]})
    shifts = pd.DataFrame({"player_id": [7, 8, 7], "team": [1, 2, 1], "start": [0, 30, 45], "end": [10, 60, 60]})
    rows = {r[0]: r[1:] for r in on_ice(shots, shifts)}
    assert rows[7] == pytest.approx((0.2, 0.0, 0.2, 0.3))   # on for the shot at 10, not at 40; power play left out
    assert rows[8] == pytest.approx((0.3, 0.0, 0.3, 0.2))


def test_projection_fits_a_range_that_widens_with_the_level():
    players = {p: {"s": [[y * 10000 + y + 1, 22 + y - 2015, 82, 1.0 + (p % 5) * 0.2 + (y + p) % 3 * 0.1, 0.5 + (p % 4) * 0.1]
                         for y in range(2015, 2020)]} for p in range(40)}
    m = projection(players)["p60"]
    assert m["range"]["95"][0] <= m["range"]["50"][0] < 0 < m["range"]["50"][1] <= m["range"]["95"][1]
    assert set(m["curve"]) == {22, 23, 24, 25}   # ages with a following season


def test_goalie_history_counts_the_shots_each_goalie_faced():
    games = pd.DataFrame({"game_id": [1], "away_team_id": [10], "away": ["AAA"], "home_team_id": [20], "home": ["BBB"]})
    shots = pd.DataFrame({"game_id": [1, 1, 1], "season": [20232024] * 3, "goalie": [7.0, 7.0, 8.0], "opp": [20, 20, 10],
                          "state": ["EV", "EN", "EV"], "goal": [1, 1, 0], "xg": [0.2, 0.9, 0.1], "shooter": [1.0, 1.0, 2.0], "event": ["goal", "goal", "missed-shot"]})
    out = history.goalie_history(shots, games).set_index("player_id")
    assert out.loc[7, ["team", "gp", "sog", "ga"]].tolist() == ["BBB", 1, 1, 1]      # the empty-net shot isn't his
    assert out.loc[8, "team"] == "AAA" and out.loc[8, "sog"] == 0        # a miss isn't a shot on goal
    assert out.loc[7, "talent"] < 0 < out.loc[8, "talent"]
