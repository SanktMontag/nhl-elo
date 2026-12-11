"""special_teams: PP / PK minutes from skaters' ice time; xG and goals by real power play from the shot table."""
import pandas as pd

from nhl_elo.xg import export


def _shots():
    # AAA: two 5v4 shots (one goal), a 3v3 OT goal and a 6v5 goalie-pulled shot (neither is a power play), an EV goal;
    # BBB: a 5v4 miss and a short-handed goal
    return pd.DataFrame({
        "game_id": [1] * 7,
        "team": ["AAA", "AAA", "AAA", "AAA", "BBB", "BBB", "AAA"],
        "state": ["PP", "PP", "PP", "PP", "PP", "SH", "EV"],
        "own_sk": [5, 5, 3, 6, 5, 4, 5], "opp_sk": [4, 4, 3, 5, 4, 5, 5],
        "own_net_empty": [False, False, False, True, False, False, False],
        "result": ["G", "S", "G", "S", "M", "G", "G"], "xg_flurry": [0.3, 0.1, 0.25, 0.15, 0.2, 0.05, 0.4]})


def test_special_teams():
    log = pd.DataFrame({"game_id": [1] * 4, "date": ["2026-10-08"] * 4, "team": ["AAA", "AAA", "BBB", "AAA"], "pos": ["C", "D", "C", "G"],
                        "toi_pp": [5.0, 5.0, 2.0, 60.0], "toi_pk": [4.0, 0.0, 8.0, 60.0]})
    st = export.special_teams(20262027, log, _shots()).set_index("team")
    a = st.loc["AAA"]
    assert a.pp_min == 2.0 and a.pk_min == 1.0               # goalie rows don't count; PP / 5, PK / 4
    assert round(a.pp_xg, 3) == 0.4 and a.pp_g == 1            # 3v3 OT and goalie-pulled shots left out
    assert round(a.pk_xga, 3) == 0.2 and a.pk_ga == 0          # opponent's PP shots
    assert round(a.pp_sh_xga, 3) == 0.05 and a.pp_sh_ga == 1   # short-handed shot against while on the PP
    assert st.loc["BBB", "pk_sh_g"] == 1 and st.loc["BBB", "date"] == "2026-10-08"


def test_missing_minutes_left_out():
    log = pd.DataFrame({"game_id": [1, 1], "date": ["2026-10-08"] * 2, "team": ["AAA", "BBB"], "pos": ["C", "C"],
                        "toi_pp": [None, 2.0], "toi_pk": [None, 3.0]})
    st = export.special_teams(20262027, log, _shots())
    assert list(st["team"]) == ["BBB"]                         # no shift chart: no row, not zero minutes


def test_replay_share():
    import numpy as np
    assert abs(export.replay_share(np.array([0.5]), np.array([0.5])) - 0.5) < 1e-12        # symmetric: half
    # one 0.5 shot vs nothing: wins half the replays, ties the other half (split) -> 0.75
    assert abs(export.replay_share(np.array([0.5]), np.array([])) - 0.75) < 1e-12
    a, b = np.array([0.3, 0.1, 0.05, 0.6]), np.array([0.2, 0.2])
    assert abs(export.replay_share(a, b) + export.replay_share(b, a) - 1) < 1e-12
