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
