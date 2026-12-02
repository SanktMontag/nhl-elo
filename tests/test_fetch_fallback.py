from nhl_elo.api import schedule_to_stats_row
from nhl_elo.fetch import normalize_games
import pandas as pd
from nhl_elo.config import load_settings


def test_schedule_row_shapes():
    g = {"id": 2026020416, "season": 20262027, "gameType": 2, "gameDate": "2026-11-28", "startTimeUTC": "2026-11-28T23:00:00Z",
         "easternUTCOffset": "-05:00", "gameState": "OFF", "gameScheduleState": "OK",
         "awayTeam": {"id": 14, "score": 2}, "homeTeam": {"id": 13, "score": 1}, "periodDescriptor": {"number": 3}}
    r = schedule_to_stats_row(g)
    assert r["easternStartTime"] == "2026-11-28T18:00:00" and r["gameStateId"] == 7 and r["visitingScore"] == 2
    teams = pd.DataFrame({"team_id": [13, 14], "tricode": ["FLA", "TBL"], "rating_franchise": [26, 14]})
    df, w = normalize_games([r], teams, load_settings())
    assert df.iloc[0]["state"] == "final" and df.iloc[0]["outcome"] == "REG" and df.iloc[0]["away"] == "TBL"
    fut = schedule_to_stats_row({**g, "gameState": "FUT", "awayTeam": {"id": 14}, "homeTeam": {"id": 13}, "periodDescriptor": None})
    assert fut["gameStateId"] == 1
