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
