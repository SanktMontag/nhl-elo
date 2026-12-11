"""Penalty columns: net vs an average F / D with the same ice time, and a shrunk forecast in goals per 82 games."""
import numpy as np
import pandas as pd

from nhl_elo.xg import export


def test_penalty_columns():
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
    assert np.isclose(out.loc[1, "pen_fc_goals82_se"], np.sqrt(18 / 20 / 40) * (10 / 30 * 82) * 0.18)
