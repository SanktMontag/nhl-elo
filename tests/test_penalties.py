"""Penalty columns: net vs an average F / D with the same ice time, and a shrunk forecast in goals per 82 games."""
import numpy as np
import pandas as pd

from nhl_elo.xg import export


def test_penalty_columns(monkeypatch):
    monkeypatch.setattr(export, "FIRST_TABLE_SEASON", 20252026)   # the window starts here: no missing season
    s0, s1 = 20252026, 20262027
    t = lambda: pd.DataFrame({"player_id": [1, 2, 3, 4], "pos": ["C", "L", "D", "D"], "toi": [600.0, 600.0, 600.0, 600.0], "gp": [30, 30, 30, 30]})
    tables = {s0: t(), s1: t()}
    pens = {s0: pd.DataFrame({"player_id": [1, 2, 3], "pen_drawn": [6, 2, 3], "pen_taken": [2, 2, 3]}),
            s1: pd.DataFrame({"player_id": [1, 2], "pen_drawn": [8, 2], "pen_taken": [2, 4]})}
    out = export.penalty_columns(tables, pens, s1).set_index("player_id")
    # forwards this season: net (8-2) + (2-4) = 4 over 20 hours = 0.2 per hour; player 1: 6 - 0.2 * 10 = 4
    assert np.isclose(out.loc[1, "pen_net_rel"], 4.0) and np.isclose(out.loc[2, "pen_net_rel"], -4.0)
    assert out.loc[4, "pen_drawn"] == 0 and np.isclose(out.loc[4, "pen_net_rel"], 0.0)   # no penalties: average D
    assert np.isclose(out.loc[1, "pen_net_rel_se"], np.sqrt(10))
    # forecast: (2 + 4) relative over 20 hours, shrunk by 20 -> 6 / 40 per hour; 82 games at 20 min = 27.33 h; × 0.18
    assert np.isclose(out.loc[1, "pen_fc_goals82"], 6 / 40 * (10 / 30 * 82) * 0.18)
    assert out.loc[1, "pen_fc_goals82"] > 0 > out.loc[2, "pen_fc_goals82"]
    assert out.loc[1, "pen_fc_goals82_se"] > 0
    # a season in the window failed: this season's numbers stay, the forecast is left out
    part = export.penalty_columns({s1: tables[s1]}, {s1: pens[s1]}, s1)
    assert part["pen_fc_goals82"].isna().all() and part["pen_net_rel"].notna().all()


def test_penalties_in():
    # shapes as in api-web.nhle.com gamecenter play-by-play (2026-27)
    pen = lambda code, desc, c, d=None: {"typeDescKey": "penalty", "details": {"typeCode": code, "descKey": desc, "duration": 2,
                                          "committedByPlayerId": c, **({"drawnByPlayerId": d} if d else {})}}
    pbp = {"plays": [pen("MIN", "tripping", 1, 2), pen("MAJ", "fighting", 3, 4), pen("MIS", "misconduct", 5),
                     pen("MAJ", "boarding", 6, 7), pen("BEN", "too-many-men-on-the-ice", 8), {"typeDescKey": "goal", "details": {}}]}
    assert sorted(export.penalties_in(pbp)) == [(1, 1), (2, 0), (6, 1), (7, 0)]


def test_no_penalties_still_has_a_range():
    s = 20262027
    tables = {s: pd.DataFrame({"player_id": [1, 2], "pos": ["C", "C"], "toi": [600.0, 600.0], "gp": [30, 30]})}
    pens = {s: pd.DataFrame({"player_id": [1], "pen_drawn": [6], "pen_taken": [2]})}
    out = export.penalty_columns(tables, pens, s).set_index("player_id")
    assert out.loc[2, "pen_net_rel_se"] > 0 and out.loc[2, "pen_fc_goals82_se"] > 0
