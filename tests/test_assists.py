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


def test_penalty_shot_goal_counts_but_stays_out_of_g_minus_ixg():
    pbp = {"plays": [goal(scoringPlayerId=1), goal(scoringPlayerId=1), goal("SO", scoringPlayerId=1),
                     goal(scoringPlayerId=9)]}
    # the shot model saw one of player 1's two goals (the other was a penalty shot); 9 is a goalie
    rows = pd.DataFrame({"player_id": [1, 2, 9], "pos": ["C", "D", "G"], "g": [1.0, 0.0, np.nan], "ixg": [0.4, 0.1, np.nan]})
    out = P.add_official_goals(rows, pbp).set_index("player_id")
    assert out["g"].tolist()[:2] == [2, 0] and out["g_no_xg"].tolist()[:2] == [1, 0]
    assert out.loc[9, "g"] == 1 and np.isnan(out.loc[9, "g_no_xg"])     # goalies' goals count too
    for c in ("toi", "oi_xgf_5v5", "oi_xga_5v5", "team_xgf_5v5", "team_xga_5v5", "toi_5v5"):
        out[c] = 1.0
    assert abs(P.add_rates(out).loc[1, "g_minus_ixg"] - 0.6) < 1e-9


def test_penalty_shots_faced():
    ps = {"typeDescKey": "goal", "situationCode": "1010", "periodDescriptor": {"periodType": "REG"}, "details": {"goalieInNetId": 9}}
    pbp = {"plays": [ps, {**ps, "typeDescKey": "shot-on-goal", "situationCode": "0101"}, {**ps, "typeDescKey": "missed-shot"},
                     {**ps, "situationCode": "1551"}, {**ps, "periodDescriptor": {"periodType": "SO"}}]}
    out = P.add_penalty_shots_faced(pd.DataFrame({"player_id": [1, 9, 8], "pos": ["C", "G", "G"]}), pbp).set_index("player_id")
    assert out.loc[9, ["ps_faced", "ps_ga"]].tolist() == [2, 1] and out.loc[8, ["ps_faced", "ps_ga"]].tolist() == [0, 0]
    assert np.isnan(out.loc[1, "ps_faced"])
