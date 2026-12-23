import pytest
"""xG pipeline: shot parsing, rink adjustment, flurry adjustment."""

import math

import numpy as np
import pandas as pd
import pytest

from nhl_elo.xg import model as M
from nhl_elo.xg.rink import adjust, snap_shares
from nhl_elo.xg.shots import _strength, parse_game

HOME, AWAY = 10, 20


def _play(eid, typ, per, clock, details, code="1551", side=None):
    p = {"eventId": eid, "sortOrder": eid, "typeDescKey": typ, "timeInPeriod": clock, "situationCode": code,
         "periodDescriptor": {"number": per, "periodType": "REG" if per <= 3 else "OT"}, "details": details}
    if side:
        p["homeTeamDefendingSide"] = side
    return p


def _game(plays):
    roster = [{"playerId": 1, "teamId": HOME, "positionCode": "C"}, {"playerId": 2, "teamId": AWAY, "positionCode": "D"},
              {"playerId": 9, "teamId": AWAY, "positionCode": "G"}, {"playerId": 8, "teamId": HOME, "positionCode": "G"}]
    return {"id": 2023020001, "season": 20232024, "gameType": 2, "homeTeam": {"id": HOME}, "awayTeam": {"id": AWAY},
            "rosterSpots": roster, "plays": plays}


def test_orientation_from_defending_side_and_rebound():
    plays = [
        _play(1, "period-start", 1, "00:00", {}, side="left"),
        # home defends left, so home attacks +x: a home shot at x=79 is 10 ft out
        _play(2, "shot-on-goal", 1, "05:00", {"xCoord": 79, "yCoord": 0, "shootingPlayerId": 1, "shotType": "wrist",
                                              "eventOwnerTeamId": HOME}, side="left"),
        _play(3, "goal", 1, "05:02", {"xCoord": 85, "yCoord": 4, "scoringPlayerId": 1, "shotType": "tip-in",
                                      "eventOwnerTeamId": HOME}, side="left"),
        # away attacks -x in period 1: x=-69 is 20 ft out
        _play(4, "missed-shot", 1, "07:00", {"xCoord": -69, "yCoord": 0, "shootingPlayerId": 2, "shotType": "slap",
                                             "eventOwnerTeamId": AWAY}, side="left"),
    ]
    rows = parse_game(_game(plays))
    assert [r["event"] for r in rows] == ["shot-on-goal", "goal", "missed-shot"]
    assert rows[0]["dist"] == pytest.approx(10)
    assert rows[2]["dist"] == pytest.approx(20)
    assert rows[1]["rebound"] and not rows[0]["rebound"]
    assert rows[1]["flurry_id"] == rows[0]["flurry_id"]
    assert rows[1]["score_diff"] == 0 and rows[2]["score_diff"] == -1   # score before the shot


def test_orientation_inferred_without_defending_side():
    plays = [_play(i, "shot-on-goal", 1, f"0{i}:00", {"xCoord": -60 - i, "yCoord": 0, "shootingPlayerId": 1,
                                                      "eventOwnerTeamId": HOME}) for i in range(1, 4)]
    rows = parse_game(_game(plays))
    assert all(r["x"] > 0 for r in rows)


def test_strength_states():
    assert _strength("1551", True, 1, 2)[0] == "EV"
    assert _strength("1451", True, 1, 2)[0] == "PP"     # home 5 skaters vs away 4
    assert _strength("1451", False, 1, 2)[0] == "SH"
    assert _strength("0651", True, 3, 2)[0] == "EN"     # away goalie pulled, home shooting
    assert _strength("0651", False, 3, 2)[0] == "PP"    # away extra attacker vs a goalie
    assert _strength("1331", True, 4, 2)[0] == "PP"     # 3-on-3 regular-season OT
    assert _strength("1010", True, 5, 2) is None        # shootout / penalty shot


def test_flurry_caps_at_one_goal():
    u = pd.DataFrame({"game_id": [1, 1, 1], "flurry_id": [5, 5, 5], "t": [1, 2, 3], "event_id": [1, 2, 3],
                      "xg": [0.5, 0.5, 0.5]})
    f = M.flurry_adjust(u)
    assert list(f.round(3)) == [0.5, 0.25, 0.125]
    assert f.sum() == pytest.approx(1 - 0.5 ** 3)


def test_rink_adjust_removes_a_shift():
    rng = np.random.default_rng(0)
    rows = []
    for rink in range(1, 11):
        bias = 5.0 if rink == 1 else 0.0          # rink 1 records road shots 5 ft too far out
        d = rng.uniform(5, 60, 2000) + bias
        rows.append(pd.DataFrame({"season": 20232024, "team": 99, "opp": rink, "is_home": False, "unblocked": True,
                                  "state": "EV", "dist": d, "x": 89 - d, "y": 0.0}))
    s = adjust(pd.concat(rows, ignore_index=True))
    m = s.groupby("opp")["dist_adj"].mean()
    raw = s.groupby("opp")["dist"].mean()
    assert raw[1] - raw[2:].mean() == pytest.approx(5, abs=0.6)
    assert abs(m[1] - m[2:].mean()) < 1.0
    assert np.allclose(89 - s["x_adj"], s["dist_adj"])   # straight-on shots keep their angle


def _labelled(season, rink, snaps, wrists, is_home=False):
    n = snaps + wrists
    return pd.DataFrame({"season": season, "team": rink if is_home else 99, "opp": 99 if is_home else rink, "is_home": is_home,
                         "unblocked": True, "state": "EV", "shot_type": ["snap"] * snaps + ["wrist"] * wrists,
                         "dist": 30.0, "x": 59.0, "y": 0.0})


def test_snap_shares_use_visitors_and_last_season():
    s = pd.concat([_labelled(20252026, 1, 900, 100), _labelled(20252026, 2, 100, 900),
                   _labelled(20262027, 1, 0, 100), _labelled(20262027, 2, 50, 50), _labelled(20262027, 1, 500, 0, is_home=True)], ignore_index=True)
    sh = snap_shares(s)
    assert sh[(20252026, 1)] == pytest.approx((900 + 300 * 0.5) / 1300)            # no season before: the league's share
    assert sh[(20262027, 1)] == pytest.approx(300 * sh[(20252026, 1)] / 400)       # the home team's own shots don't count
    out = adjust(s)
    assert out.loc[(out["season"] == 20262027) & (out["rink"] == 1), "rink_snap"].unique() == pytest.approx([sh[(20262027, 1)]])


def test_snap_residual_reads_the_label_against_the_rink():
    s = pd.DataFrame({"shot_type": ["snap", "wrist", "slap", None, "snap"], "rink_snap": [0.9, 0.9, 0.9, 0.9, np.nan]})
    assert M.snap_residual(s).tolist() == pytest.approx([0.1, -0.9, 0, 0, 0])
    assert M.snap_residual(s.drop(columns="rink_snap")).tolist() == [0] * 5


def test_new_shot_model_rebuilds_finished_seasons(tmp_path, monkeypatch):
    from nhl_elo.xg import pipeline as PL

    path = tmp_path / "s.parquet"
    path.write_bytes(b"")
    PL._mark(path, PL._fingerprint([1, 2]))                    # as written before the model had a version
    assert not PL._fresh(path, PL._shot_inputs([1, 2]))
    PL._mark(path, PL._shot_inputs([1, 2]))
    assert PL._fresh(path, PL._shot_inputs([2, 1]))
    monkeypatch.setattr(M, "MODEL_VERSION", "next")
    assert not PL._fresh(path, PL._shot_inputs([1, 2]))


def test_train_window_is_earlier_seasons():
    seasons = [20092010, 20102011, 20112012, 20122013, 20132014, 20142015, 20152016]
    assert M.train_window(seasons, 20152016) == seasons[1:6]
    assert M.train_window(seasons, 20102011) == [20092010]
    assert M.train_window(seasons, 20092010) == seasons[1:6]   # first season: trained on later ones


def test_five_on_five_seconds():
    import pandas as pd
    from nhl_elo.xg.player import _five_on_five_seconds

    rows = [(i, 1, 1, 0, 60) for i in range(5)] + [(99, 1, 1, 0, 60)]           # team 1: 5 skaters + goalie
    rows += [(10 + i, 2, 1, 0, 60) for i in range(5)] + [(98, 2, 1, 0, 30)]     # team 2: goalie pulled at 30 s
    sh = pd.DataFrame(rows, columns=["player_id", "team", "period", "start", "end"])
    five = _five_on_five_seconds(sh, {98, 99}, (1, 2), 60)
    assert five[1:31].all() and not five[31:61].any() and not five[0]


def _toy_pbp(home=1, away=2):
    roster = [{"playerId": p, "teamId": home, "positionCode": "C"} for p in range(1, 6)]
    roster += [{"playerId": p, "teamId": away, "positionCode": "C"} for p in range(11, 16)]
    roster += [{"playerId": 100, "teamId": home, "positionCode": "G"}, {"playerId": 200, "teamId": away, "positionCode": "G"}]
    plays = [{"typeDescKey": "faceoff", "timeInPeriod": "00:30", "periodDescriptor": {"number": 1},
              "details": {"zoneCode": "O", "eventOwnerTeamId": away}},
             {"typeDescKey": "goal", "timeInPeriod": "00:50", "periodDescriptor": {"number": 1},
              "details": {"eventOwnerTeamId": home}}]
    return {"id": 1, "season": 20262027, "homeTeam": {"id": home}, "awayTeam": {"id": away}, "rosterSpots": roster, "plays": plays}


def test_game_stints_splits_on_faceoff_goal_and_change():
    import pandas as pd
    from nhl_elo.xg.rapm import design_rows, game_stints

    sh = [(p, 1, 1, 0, 60) for p in (1, 2, 3, 4, 100)] + [(5, 1, 1, 0, 40), (6, 1, 1, 40, 60)]
    sh += [(p, 2, 1, 0, 60) for p in (11, 12, 13, 14, 15, 200)]
    shifts = pd.DataFrame(sh, columns=["player_id", "team", "period", "start", "end"])
    shots = pd.DataFrame({"t": [20, 50], "team": [1, 2], "xg_flurry": [0.1, 0.3], "goal": [0, 0]})
    st = game_stints(_toy_pbp(), shifts, shots)
    assert list(zip(st.a, st.b)) == [(0, 30), (30, 40), (40, 50), (50, 60)]
    assert st.home_zone.tolist()[1] == "D"            # away won an offensive-zone draw: home D-zone start
    assert st.home_lead.tolist() == [0, 0, 0, 1]       # goal at 0:50 counts from the next stint
    assert 6 in st.home_sk.iloc[2] and 5 not in st.home_sk.iloc[2]
    assert st.xg_h.sum() == 0.1 and st.xg_a.iloc[2] == 0.3
    d = design_rows(st)
    assert len(d) == 8 and d.loc[(d.home == 0) & (d.oz_start == 1)].shape[0] == 1


def test_ridge_recovers_effects_and_prior():
    import numpy as np
    import pandas as pd
    from nhl_elo.xg.rapm import fit_ridge, ratings

    rng = np.random.default_rng(0)
    players = list(range(40))
    true = {p: (0.5 if p == 0 else 0.0, 0.0) for p in players}
    rows = []
    for _ in range(4000):
        pl = rng.choice(players, 10, replace=False)
        o, d = tuple(sorted(pl[:5])), tuple(sorted(pl[5:]))
        y = 2.0 + sum(true[p][0] for p in o) + rng.normal(0, 0.3)
        rows.append({"off": o, "def": d, "y": y, "w": 60.0, "home": 0.0, "trail2": 0.0, "trail1": 0.0, "lead1": 0.0,
                     "lead2": 0.0, "oz_start": 0.0, "dz_start": 0.0})
    rows = pd.DataFrame(rows)
    r = ratings(fit_ridge(rows, 1.0)).set_index("player_id")
    assert abs(r.loc[0, "off_xgf60"] - 0.5) < 0.05 and r.drop(0)["off_xgf60"].abs().max() < 0.05
    pulled = ratings(fit_ridge(rows, 1e9, prior={1: (1.0, 0.0)})).set_index("player_id")
    assert abs(pulled.loc[1, "off_xgf60"] - 1.0) < 1e-3          # huge λ: stays at its prior


def test_powerplay_stints_and_rows():
    import pandas as pd
    from nhl_elo.xg.rapm import PP, design_rows, game_stints

    sh = [(p, 1, 1, 0, 60) for p in (1, 2, 3, 4, 5, 100)]
    sh += [(p, 2, 1, 0, 60) for p in (11, 12, 13, 14, 200)] + [(15, 2, 1, 0, 20)]      # away loses a skater at 0:20
    shifts = pd.DataFrame(sh, columns=["player_id", "team", "period", "start", "end"])
    shots = pd.DataFrame({"t": [10, 40], "team": [1, 1], "xg_flurry": [0.05, 0.2], "goal": [0, 0]})
    pbp = _toy_pbp(); pbp["plays"] = []
    assert game_stints(pbp, shifts, shots).pipe(lambda s: list(zip(s.a, s.b))) == [(0, 20)]   # 5v5 only
    st = game_stints(pbp, shifts, shots, PP)
    assert list(zip(st.a, st.b, st.home_n, st.away_n)) == [(20, 60, 5, 4)]
    d = design_rows(st, powerplay=True)
    assert len(d) == 1 and d.home.iloc[0] == 1.0 and len(d["def"].iloc[0]) == 4 and abs(d.xg.iloc[0] - 0.2) < 1e-12


def test_finishing_shrinkage_and_decay():
    import pandas as pd
    from nhl_elo.xg.finishing import estimate, poisson_deviance

    ss = pd.DataFrame({"player_id": [1, 1, 2], "season": [20242025, 20252026, 20252026],
                       "shots": [100, 100, 10], "g": [20, 20, 3], "ixg": [10.0, 10.0, 1.0]})
    e = estimate(ss, 20252026, k=50, decay=0.5).set_index("player_id")
    assert e.loc[1, "f"] == pytest.approx((50 + 20 + 10) / (50 + 10 + 5))     # last season full, one before half
    assert e.loc[2, "f"] == pytest.approx(53 / 51)                             # tiny sample stays near 1
    assert poisson_deviance(pd.Series([2.0]).to_numpy(), pd.Series([2.0]).to_numpy()) == pytest.approx(0)


def test_goalie_seasons_and_joint_fit():
    import numpy as np
    import pandas as pd
    from nhl_elo.xg.goalies import fit_joint, goalie_seasons, goalie_team_seasons

    u = pd.DataFrame({"state": ["EV", "EV", "EN", "PP"], "goalie": [30.0, 30.0, np.nan, 31.0], "season": [20262027] * 4,
                      "goal": [1, 0, 1, 0], "xg": [0.3, 0.1, 0.9, 0.2], "shooter": [1, 2, 3, 1], "opp": [5, 5, 5, 6]})
    gs = goalie_seasons(u).set_index("player_id")
    assert gs.loc[30, "g"] == 1 and gs.loc[30, "ixg"] == pytest.approx(0.4) and 31 in gs.index   # EN shot dropped
    adj = goalie_seasons(u, {20262027: pd.Series({1: 2.0})})
    assert adj["ixg"].sum() == pytest.approx(gs["ixg"].sum())        # adjustment keeps the season total
    # joint fit: goalie 1 allows 1.5× expected on two teams, goalie 2 average on team A
    gts = pd.DataFrame({"player_id": [1, 1, 2], "team": [10, 11, 10], "season": [20252026] * 3,
                        "g": [150.0, 150.0, 100.0], "ixg": [100.0, 100.0, 100.0], "shots": [1000] * 3})
    f = fit_joint(gts, 20252026, lam_g=1.0, lam_t=1e6)
    assert np.exp(f["gamma"][1]) == pytest.approx(1.5, rel=0.02) and abs(f["gamma"][2]) < 0.02
    assert gt_cols_ok(goalie_team_seasons(u))


def gt_cols_ok(df):
    return {"player_id", "team", "season", "g", "ixg"} <= set(df.columns)


def test_team_strength_components():
    import pandas as pd
    from nhl_elo.xg.lineup import EV_MIN, PP_MIN, team_strength

    sk = list(range(1, 19))
    use = pd.DataFrame({"ev5": [13.5] * 18, "pp": [1.0] * 5 + [0.0] * 13, "pk": [0.0] * 14 + [1.0] * 4}, index=sk)
    s = {"use": use, "ev": pd.Series({1: 0.6}), "pp": pd.Series({1: 1.2}), "pk": pd.Series({15: 0.5}),
         "fin": pd.Series({1: 1.2}), "ixg_pg": pd.Series({1: 0.5}), "q": pd.Series({99: 0.9})}
    t = team_strength(s, sk, 99, xga_pg=3.0)
    assert t["ev"] == pytest.approx(0.6 * (5 * EV_MIN / 18) / 60)      # 18 equal shares of 5 × 48.5 min
    assert t["pp"] == pytest.approx(1.2 * PP_MIN / 60)                   # 5 PP skaters share 5 × 2.15 min
    assert t["pk"] == pytest.approx(0.5 * PP_MIN / 60)
    assert t["fin"] == pytest.approx(0.1) and t["gk"] == pytest.approx(0.3)
    assert t["total"] == pytest.approx(t["ev"] + t["pp"] + t["pk"] + t["fin"] + t["gk"])
    s["ev_prior"] = pd.Series({2: 0.3})                                   # no current rating: prior is used
    assert team_strength(s, sk, 99, 3.0)["ev"] > t["ev"]


def test_pipeline_seasons_and_game_xg_merge(tmp_path, monkeypatch):
    import pandas as pd
    from nhl_elo.xg import pipeline as PL

    assert PL._seasons(20212022, 20242025) == [20212022, 20222023, 20232024, 20242025]
    monkeypatch.setattr(PL, "XG_OUT", tmp_path)
    cols = ["game_id", "season", "game_type", "team", "opp", "is_home", "cf", "xgf"]
    pd.DataFrame([[1, 20252026, 2, 10, 11, True, 50, 2.0], [2, 20262027, 2, 10, 11, True, 40, 9.9]], columns=cols) \
        .to_csv(tmp_path / "game_xg.csv", index=False)
    new = pd.DataFrame([[2, 20262027, 2, 10, 11, True, 41, 2.5], [3, 20262027, 2, 11, 10, False, 30, 1.5]], columns=cols)
    monkeypatch.setattr(PL, "game_totals", lambda u, s: new)
    PL.update_game_xg(20262027, None, None)
    out = pd.read_csv(tmp_path / "game_xg.csv")
    assert out["game_id"].tolist() == [1, 2, 3] and out.loc[out.game_id == 2, "xgf"].item() == 2.5


def test_simulation_uses_lineup():
    import numpy as np
    from nhl_elo.methods import get_method
    from nhl_elo.simulate import Rates, _play

    m = get_method("v2")
    rates = Rates(p_extra=0.0, p_so=0.0, p_extra_po=0.0, margins=np.array([1]), margin_p=np.array([1.0]),
                  **{k: 0 for k in Rates.__dataclass_fields__ if k not in ("p_extra", "p_so", "p_extra_po", "margins", "margin_p")})
    R = np.full((20000, 2), 1500.0)
    hw0, *_ = _play(R.copy(), m, np.arange(20000), 0, 1, False, False, np.random.default_rng(0), rates, False)
    hw1, *_ = _play(R.copy(), m, np.arange(20000), 0, 1, False, False, np.random.default_rng(0), rates, False,
                    lineup=np.array([0.0, 0.5]))
    assert hw1.mean() > hw0.mean() + 0.05            # home lineup +0.5 goals/game: clearly more home wins
