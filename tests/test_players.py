from nhl_elo.xg.players import nhl_gp


def test_nhl_gp_sums_nhl_regular_season_only():
    d = {"seasonTotals": [
        {"season": 20232024, "gameTypeId": 2, "leagueAbbrev": "WHL", "gamesPlayed": 60},
        {"season": 20252026, "gameTypeId": 2, "leagueAbbrev": "NHL", "gamesPlayed": 40},
        {"season": 20252026, "gameTypeId": 2, "leagueAbbrev": "NHL", "gamesPlayed": 26},   # traded: two teams
        {"season": 20252026, "gameTypeId": 3, "leagueAbbrev": "NHL", "gamesPlayed": 5},    # playoffs
        {"season": 20262027, "gameTypeId": 2, "leagueAbbrev": "NHL", "gamesPlayed": 24}]}
    assert nhl_gp(d) == "20252026:66;20262027:24"
    assert nhl_gp({}) == ""


def test_box_players_reads_assists():
    from nhl_elo.xg.player import box_players
    p = {"playerId": 1, "name": {"default": "A"}, "position": "C", "toi": "10:30", "assists": 2}
    side = {"forwards": [p], "defense": [], "goalies": []}
    box = {"awayTeam": {"id": 1}, "homeTeam": {"id": 2}, "playerByGameStats": {"awayTeam": side}}
    assert box_players(box)["a"].tolist() == [2]


def test_goals_dist_is_the_chance_of_each_goal_count():
    import pytest

    from nhl_elo.xg.player import goals_dist

    p = [float(v) for v in goals_dist([0.5, 0.5]).split(";")]
    assert p == [0.25, 0.5, 0.25]
    assert goals_dist([]) == "1.00000"
    # each shot keeps its own chance (not the average one)
    assert [float(v) for v in goals_dist([0.2, 0.6]).split(";")] == [0.32, 0.56, 0.12]
    long = [float(v) for v in goals_dist([0.08] * 40).split(";")]
    assert len(long) < 41 and sum(long) == pytest.approx(1, abs=2e-4)
    assert sum(i * v for i, v in enumerate(long)) == pytest.approx(3.2, abs=0.01)
