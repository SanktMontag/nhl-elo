"""Side-to-side inputs and the tip level correction (xg/model.py)."""

import numpy as np
import pandas as pd
import pytest
from test_xg import AWAY, HOME, _game, _play

from nhl_elo.xg import model as M
from nhl_elo.xg.shots import parse_game


def _shots(side, flip=1):
    d = lambda x, y, **k: {"xCoord": x * flip, "yCoord": y * flip, "eventOwnerTeamId": HOME, **k}
    return parse_game(_game([
        _play(1, "shot-on-goal", 1, "05:00", d(69, -20, shootingPlayerId=1, shotType="wrist"), side=side),
        _play(2, "shot-on-goal", 1, "05:02", d(69, 20, shootingPlayerId=1, shotType="wrist"), side=side),
        _play(3, "stoppage", 1, "05:03", {}, side=side),
        _play(4, "shot-on-goal", 1, "05:30", d(69, 20, shootingPlayerId=1, shotType="wrist"), side=side)]))


@pytest.mark.parametrize("side,flip", [("left", 1), ("right", -1)])
def test_cross_ice_move(side, flip):
    s = pd.DataFrame(_shots(side, flip)).assign(x_adj=lambda d: d.x, y_adj=lambda d: d.y)
    X = M.side_to_side(s)
    assert X.loc[1, ["prev_y_side", "side_change", "prev_x", "net_sweep", "side_speed"]].tolist() == pytest.approx([-20, 40, 69, 90, 20])
    assert X.loc[[0, 2]].isna().all().all()          # nothing before it, or an event without a spot


def _tips(season, game, n, goals, xg, kind="tip-in", state="EV"):
    return pd.DataFrame({"season": season, "game_id": game, "state": state, "shot_type": kind,
                         "goal": [1] * goals + [0] * (n - goals), "xg": xg})


def test_tip_level_uses_only_earlier_days_and_last_season():
    dates = {1: "2025-03-01", 2: "2025-10-10", 3: "2025-10-12"}
    u = pd.concat([_tips(20242025, 1, 1000, 80, 0.1), _tips(20252026, 2, 100, 5, 0.1), _tips(20252026, 3, 100, 90, 0.1),
                   _tips(20252026, 3, 10, 0, 0.1, "wrist"), _tips(20252026, 3, 10, 0, 0.1, state="SH")], ignore_index=True)
    out = M.tip_level(u, dates)
    odds = lambda g, x: (lambda o: o / (1 + o))(1 / 9 * (g + 20) / (x + 20))
    tip = M.is_tip(u)
    got = out[tip].groupby("game_id")["xg"].first()
    assert got[1] == pytest.approx(0.1)                       # nothing earlier: no shift
    assert got[2] == pytest.approx(odds(80, 100))
    assert got[3] == pytest.approx(odds(85, 110))             # its own 90 goals don't count
    assert (out.loc[~tip, "xg"] == 0.1).all() and (out["xg_model"] == 0.1).all()
    now = u[u["season"] == 20252026]                          # one season at a time gives the same answer
    alone = M.tip_level(now, dates, out[out["season"] == 20242025])
    assert np.allclose(alone["xg"], out.loc[now.index, "xg"])


def test_side_inputs_only_reach_the_states_they_were_tested_in(monkeypatch):
    seen = {}
    monkeypatch.setattr(M, "fit_gbm", lambda X, y, *a, **k: (seen.setdefault(state(X), set(X.columns)), None, 100))
    monkeypatch.setattr(M, "predict_gbm", lambda m, X: np.full(len(X), 0.1))
    state = lambda X: {1.0: "EV", 2.0: "PP", 3.0: "SH", 4.0: "EN"}[X["own_sk"].iloc[0]]
    rows = []
    for season in (20242025, 20252026):
        for k, st in enumerate(M.STATES[:2] + ("SH", "EN"), 1):
            rows.append(pd.DataFrame({"season": season, "state": st, "own_sk": float(k), "goal": 0, "unblocked": True}, index=range(400)))
    s = pd.concat(rows, ignore_index=True)
    X = pd.DataFrame({"own_sk": s["own_sk"], **{c: 0.0 for c in M.SIDE}})
    monkeypatch.setattr(M, "features", lambda u: X.loc[u.index])
    M.rolling_xg(s, seasons_to_score=[20252026], with_baseline=False)
    assert {k: set(M.SIDE) <= v for k, v in seen.items()} == {"EV": True, "PP": True, "SH": False, "EN": False}
