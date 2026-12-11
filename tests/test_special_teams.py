"""special_teams: PP / PK minutes from skaters' ice time, xG and goals by state from the game shot files."""
import pandas as pd

from nhl_elo.xg import export


def test_special_teams(tmp_path, monkeypatch):
    monkeypatch.setattr(export, "GAMES_OUT", tmp_path)
    (tmp_path / "20262027").mkdir()
    pd.DataFrame({"team": ["AAA", "AAA", "BBB", "BBB", "AAA"], "state": ["PP", "PP", "PP", "SH", "EV"],
                  "result": ["G", "S", "M", "G", "G"], "xg_flurry": [0.3, 0.1, 0.2, 0.05, 0.4]}).to_csv(tmp_path / "20262027" / "1.csv", index=False)
    log = pd.DataFrame({"game_id": [1] * 4, "team": ["AAA", "AAA", "BBB", "AAA"], "pos": ["C", "D", "C", "G"],
                        "toi_pp": [5.0, 5.0, 2.0, 60.0], "toi_pk": [4.0, 0.0, 8.0, 60.0]})
    st = export.special_teams(20262027, log).set_index("team")
    a = st.loc["AAA"]
    assert a.pp_min == 2.0 and a.pk_min == 1.0           # goalie rows don't count; PP / 5, PK / 4
    assert round(a.pp_xg, 3) == 0.4 and a.pp_g == 1        # own PP shots
    assert round(a.pk_xga, 3) == 0.2 and a.pk_ga == 0      # opponent's PP shots
    assert round(a.pp_sh_xga, 3) == 0.05 and a.pp_sh_ga == 1   # short-handed shot against while on the PP
