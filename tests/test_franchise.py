import pandas as pd
import pytest

pytest.importorskip("lightgbm")

from nhl_elo.xg import franchise as F  # noqa: E402

LOG = [{"gameId": 1, "teamAbbrev": "AAA", "goals": 1, "assists": 0, "toi": "10:30"},
       {"gameId": 2, "teamAbbrev": "AAA", "goals": 0, "assists": 2, "toi": "09:30"},
       {"gameId": 3, "teamAbbrev": "BBB", "goals": 2, "assists": 1, "toi": "20:00"}]


def test_a_split_season_is_counted_team_by_team():
    out = F.split_season(LOG, {1: 0.4, 3: 0.9})
    assert out["AAA"] == [2, 1, 2, 20.0, 0.4]
    assert out["BBB"] == [1, 2, 1, 20.0, 0.9]


def test_traded_seasons_leaves_out_one_team_seasons():
    hist = pd.DataFrame({"season": [20202021, 20202021], "player_id": [7, 8], "team": ["AAA/BBB", "AAA"],
                         "gp": [3, 50], "g": [3, 9], "a": [3, 9]})
    shots = pd.DataFrame({"shooter": [7, 7, 8], "game_id": [1, 3, 1], "xg": [0.4, 0.9, 0.2]})
    out = F.traded_seasons(hist, shots, lambda url: {"gameLog": LOG}, workers=1)
    assert out[["player_id", "team", "gp", "ixg"]].values.tolist() == [[7, "AAA", 2, 0.4], [7, "BBB", 1, 0.9]]


def test_prior_variance_is_the_variance_at_zero_minutes():
    var = lambda m: 1 / (1 / 0.0125 + 0.05 * m)  # noqa: E731
    assert F.prior_variance([(m, var(m) ** 0.5) for m in (200, 600, 1000, 1400)]) == pytest.approx(0.0125)


def test_total_adds_ratings_by_hours_and_its_range_sits_between_the_two_extremes():
    s = [(20222023, 0.2, 0.09, 0.0125, 10.0), (20232024, 0.1, 0.09, 0.0125, 20.0)]
    value, var, link = F.total(s, 20232024)
    assert value == pytest.approx(4.0)
    independent, shared = (0.9 ** 2 + 1.8 ** 2), (0.9 + 1.8) ** 2
    assert independent < var < shared
    assert link > 0
    assert F.total(s, 20242025)[2] == 0.0                       # no rating last season: nothing carries over


def test_a_skipped_season_breaks_the_carry_over():
    s = [(20212022, 0.2, 0.09, 0.0125, 10.0), (20232024, 0.1, 0.09, 0.0125, 20.0)]
    assert F.total(s, 20232024)[1] == pytest.approx(0.9 ** 2 + 1.8 ** 2)


def test_time_with_another_team_carries_error_but_adds_nothing():
    s = [(20222023, 0.2, 0.09, 0.0125, 10.0), (20232024, 0.5, 0.09, 0.0125, 0.0)]
    value, var, link = F.total(s, 20232024)
    assert value == pytest.approx(2.0) and var == pytest.approx(0.81) and link > 0


def test_a_missing_game_log_comes_from_our_own_files(monkeypatch):
    own = pd.DataFrame({"game_id": [2024020836], "date": ["2025-02-02"], "player_id": [7], "team": ["PHI"],
                        "toi": [8.133], "g": [1.0], "a": [2]})
    monkeypatch.setattr(F, "_own_games", lambda season: own)
    empty = lambda url: {"seasonId": 20242025, "gameTypeId": 2, "playerStatsSeasons": []}  # noqa: E731
    assert F.season_log(empty, 7, 20242025) == [{"gameId": 2024020836, "gameDate": "2025-02-02", "teamAbbrev": "PHI",
                                                 "goals": 1, "assists": 2, "points": 3, "toi": "8:08"}]
    assert F.season_log(empty, 8, 20242025) == []
    assert F.season_log(lambda url: {"gameLog": LOG}, 7, 20242025) == LOG


def test_a_traded_season_without_any_log_keeps_its_earlier_split(monkeypatch):
    monkeypatch.setattr(F, "_own_games", lambda season: pd.DataFrame({"player_id": []}))
    hist = pd.DataFrame({"season": [20202021], "player_id": [7], "team": ["AAA/BBB"], "gp": [3], "g": [3], "a": [3]})
    shots = pd.DataFrame({"shooter": [], "game_id": [], "xg": []})
    old = pd.DataFrame([[20202021, 7, "AAA", 2, 1, 2, 20.0, 0.4], [20202021, 7, "BBB", 1, 2, 1, 20.0, 0.9]], columns=F.SPLIT_COLS)
    out = F.traded_seasons(hist, shots, lambda url: {}, workers=1, previous=old)
    assert out.reset_index(drop=True).equals(old)
