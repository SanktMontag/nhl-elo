import numpy as np
import pandas as pd

from nhl_elo.xg import player as P


def goal(period_type="REG", **details):
    return {"typeDescKey": "goal", "periodDescriptor": {"periodType": period_type}, "details": details}


def test_assist_split_counts_and_skips_shootout():
    s = P.assist_split({"plays": [goal(assist1PlayerId=1, assist2PlayerId=2), goal(assist1PlayerId=2),
                                  goal("SO", assist1PlayerId=1)]}).set_index("player_id")
    assert s.loc[1].tolist() == [1, 0] and s.loc[2].tolist() == [1, 1]


def test_game_without_assists_still_merges():
    rows = pd.DataFrame({"player_id": np.array([1, 2], dtype="int64")})
    out = rows.merge(P.assist_split({"plays": [goal()]}), on="player_id", how="left")
    assert len(out) == 2 and out["a1"].isna().all()
