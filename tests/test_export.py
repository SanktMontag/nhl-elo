"""Player export (nhl_elo.xg.export): season tables and rating snapshots, on small synthetic inputs."""

import numpy as np
import pandas as pd

from nhl_elo.xg import export as E


def _game_rows():
    # player 1 traded from AAA to BBB; player 9 is a goalie; player 5 dressed but didn't play
    rows = []
    for gid, date, team, has_shifts in ((1, "2025-10-10", "AAA", True), (2, "2025-10-20", "BBB", False)):
        rows.append(dict(player_id=1, name="A. One", pos="C", team_abbrev=team, game_id=gid, date=date,
                         has_shifts=has_shifts, toi=18.0, toi_5v5=14.0 if has_shifts else np.nan, iff=4, isog=3,
                         g=1, ixg=0.5, g_5v5=1, ixg_5v5=0.4,
                         oi_xgf=1.0 if has_shifts else np.nan, oi_xga=0.5 if has_shifts else np.nan,
                         oi_gf=1 if has_shifts else np.nan, oi_ga=0 if has_shifts else np.nan,
                         oi_xgf_5v5=0.8 if has_shifts else np.nan, oi_xga_5v5=0.4 if has_shifts else np.nan,
                         oi_gf_5v5=1 if has_shifts else np.nan, oi_ga_5v5=0 if has_shifts else np.nan,
                         team_xgf_5v5=2.0, team_xga_5v5=2.0, sa_unblocked=np.nan, sog_faced=np.nan, ga=np.nan, xga_faced=np.nan,
                         gsax=np.nan))
    rows.append(dict(rows[0], player_id=5, name="E. Five", pos="D", toi=0.0))
    rows.append(dict(player_id=9, name="G. Nine", pos="G", team_abbrev="AAA", game_id=1, date="2025-10-10",
                     has_shifts=True, toi=60.0, toi_5v5=np.nan, iff=np.nan, isog=np.nan, g=np.nan, ixg=np.nan,
                     g_5v5=np.nan, ixg_5v5=np.nan, oi_xgf=np.nan, oi_xga=np.nan, oi_gf=np.nan, oi_ga=np.nan,
                     oi_xgf_5v5=np.nan, oi_xga_5v5=np.nan, oi_gf_5v5=np.nan, oi_ga_5v5=np.nan,
                     team_xgf_5v5=2.0, team_xga_5v5=2.0, sa_unblocked=40, sog_faced=30, ga=2, xga_faced=3.0, gsax=1.0))
    return pd.DataFrame(rows)


def test_season_tables_combine_teams_and_split_goalies():
    meta = pd.DataFrame({"player_id": [1], "name": ["Alpha One"]})
    sk, gk = E.season_tables(_game_rows(), meta)
    assert list(sk["player_id"]) == [1]                       # player 5 never played
    p = sk.iloc[0]
    assert p["name"] == "Alpha One" and p["team"] == "BBB" and p["teams"] == "AAA/BBB"
    assert p["gp"] == 2 and p["gp_shifts"] == 1 and p["ixg"] == 1.0 and p["g"] == 2
    assert p["oi_xgf_5v5"] == 0.8                               # on-ice numbers from the shift game only
    assert np.isclose(p["oi_xgf_pct_5v5"], 0.8 / 1.2)
    g = gk.iloc[0]
    assert g["player_id"] == 9 and g["name"] == "G. Nine"     # no full name: box-score name kept
    assert np.isclose(g["gsax_per100"], 100 / 3) and np.isclose(g["sv_pct"], 1 - 2 / 30)
    assert list(sk.columns) == E.SKATER_COLS and list(gk.columns) == E.GOALIE_COLS


def _snapshot():
    idx = pd.Index([1, 2], name="player_id")
    ev_r = pd.DataFrame({"off_xgf60": [0.2, -0.1], "def_xga60": [0.1, 0.0], "off_se": [0.05, 0.08],
                         "def_se": [0.05, 0.08], "net_se": [0.07, 0.1], "toi_5v5": [300.0, 50.0]}, index=idx)
    return {
        "date": pd.Timestamp("2026-11-29"), "season": 20262027, "ev_r": ev_r,
        "ev_off_prior": pd.Series({1: 0.15, 3: 0.3}), "ev_def_prior": pd.Series({1: 0.05, 3: -0.1}),
        "pp_r": pd.DataFrame({"off_xgf60": [1.0], "def_xga60": [-0.5], "off_se": [0.3], "def_se": [0.4],
                              "toi_5v5": [40.0], "toi_def": [10.0]}, index=pd.Index([1], name="player_id")),
        "pp_prior": pd.Series({3: 0.7}), "pk_prior": pd.Series({3: 0.2}),
        "fin_r": pd.DataFrame({"f": [1.1, 0.95], "f_sd": [0.1, 0.12], "shots_total": [100, 40],
                               "ixg_total": [10.0, 3.0]}, index=pd.Index([1, 3], name="player_id")),
        "q_r": pd.DataFrame({"f": [0.97], "f_sd": [0.02], "ixg_total": [200.0], "g_total": [194]},
                            index=pd.Index([9], name="player_id")),
    }


def test_snapshot_ratings_use_season_fit_then_prior():
    r = E.snapshot_ratings(_snapshot(), skaters=[1, 2, 3], goalies=[9]).set_index("player_id")
    assert r.loc[1, "ev_source"] == "season" and np.isclose(r.loc[1, "ev_net"], 0.3)
    assert r.loc[3, "ev_source"] == "prior" and np.isclose(r.loc[3, "ev_net"], 0.2) and np.isnan(r.loc[3, "ev_net_se"])
    assert np.isclose(r.loc[1, "pp"], 1.0) and np.isclose(r.loc[3, "pp"], 0.7) and np.isnan(r.loc[2, "pp"])
    assert np.isclose(r.loc[1, "fin"], 1.1) and np.isnan(r.loc[2, "fin"])
    assert r.loc[9, "pos_group"] == "G" and np.isclose(r.loc[9, "gk_saved_per100"], 3.0)
    assert np.isnan(r.loc[9, "ev_net"]) and np.isnan(r.loc[1, "gk_q"])


def test_dressed_and_history():
    L = pd.DataFrame({"game_id": [1, 2], "season": [20262027] * 2,
                      "date": pd.to_datetime(["2026-10-10", "2026-11-30"]),
                      "home_sk": [(1, 2), (1, 3)], "away_sk": [(4,), (4,)], "home_g": [9, 9], "away_g": [8.0, np.nan]})
    assert E.dressed(L, 20262027) == ([1, 2, 3, 4], [8, 9])
    assert E.dressed(L, 20262027, before=pd.Timestamp("2026-11-29")) == ([1, 2, 4], [8, 9])
    s = _snapshot()
    h = E.ratings_history({"snapshots": {s["date"]: s}, "latest": None, "lineups": L})
    assert list(h.columns) == E.HISTORY_COLS and set(h["player_id"]) == {1, 2, 4, 8, 9}
    assert (h["date"] == "2026-11-29").all()


def _many_games(n, xgf, xga, toi=15.0, team_f=2.5, team_a=2.5):
    return pd.DataFrame([dict(player_id=1, name="A. One", pos="C", team_abbrev="AAA", opp_abbrev="BBB", game_id=i,
                              date=f"2025-10-{i + 1:02d}", has_shifts=True, toi=18.0, toi_5v5=toi,
                              oi_xgf_5v5=xgf[i], oi_xga_5v5=xga[i], oi_gf_5v5=0, oi_ga_5v5=0,
                              team_xgf_5v5=team_f, team_xga_5v5=team_a) for i in range(n)])


def test_onice_se_zero_when_every_game_is_the_same_and_nan_when_few_games():
    same = E.onice_se(_many_games(12, [0.6] * 12, [0.4] * 12)).iloc[0]
    assert np.isclose(same["oi_xgf_per60_5v5_se"], 0) and np.isclose(same["oi_xgf_pct_5v5_se"], 0)
    few = E.onice_se(_many_games(5, [0.6] * 5, [0.4] * 5)).iloc[0]
    assert np.isnan(few["oi_xgf_per60_5v5_se"])


def test_onice_se_matches_ratio_estimator_and_shrinks_with_games():
    rng = np.random.default_rng(0)
    xgf, xga = rng.gamma(2, 0.3, 80), rng.gamma(2, 0.3, 80)
    se = E.onice_se(_many_games(80, xgf, xga)).iloc[0]
    T = 15.0 * 80
    e = (xgf - xgf.sum() / T * 15.0) / T
    assert np.isclose(se["oi_xgf_per60_5v5_se"], 60 * np.sqrt(80 / 79 * np.sum(e ** 2)))
    # rough check against the spread of per-game rates: SE ≈ sd(rate) / √n when TOI is equal
    assert np.isclose(se["oi_xgf_per60_5v5_se"], np.std(60 * xgf / 15.0, ddof=1) / np.sqrt(80), rtol=1e-6)
    se20 = E.onice_se(_many_games(20, xgf[:20], xga[:20])).iloc[0]
    assert se20["oi_xgf_per60_5v5_se"] > se["oi_xgf_per60_5v5_se"]
    assert se["rel_xgf_pct_5v5_se"] > 0


def test_game_log_rows_and_columns():
    rows = _game_rows()
    rows["team"] = 10                                        # game_players rows also carry the numeric team id
    g = E.game_log(rows, pd.DataFrame({"player_id": [1], "name": ["Alpha One"]}))
    assert list(g.columns) == E.GAME_COLS
    assert set(g["player_id"]) == {1, 9}                      # player 5 didn't play
    p = g[g["player_id"] == 1]
    assert list(p["team"]) == ["AAA", "BBB"] and (p["name"] == "Alpha One").all()
    assert np.isnan(p.iloc[1]["oi_xgf_5v5"]) and p.iloc[1]["has_shifts"] == 0   # no shift chart: no on-ice numbers


def test_season_tables_include_onice_se_columns():
    sk, _ = E.season_tables(_game_rows())
    assert {"oi_xgf_per60_5v5_se", "rel_xgf_pct_5v5_se"} <= set(sk.columns)
    assert np.isnan(sk.iloc[0]["oi_xgf_per60_5v5_se"])        # one shift game: too few for a margin


def test_team_xg_maps_tricodes_and_uses_flurry_xg():
    g = pd.DataFrame({"game_id": [7, 7, 8], "season": [20262027, 20262027, 20252026], "game_type": [2, 2, 2],
                      "team": [1, 2, 1], "opp": [2, 1, 2], "is_home": [True, False, True],
                      "gf": [3, 2, 1], "ga": [2, 3, 0], "xgf": [2.5, 2.0, 1.0], "fxgf": [2.4, 1.9, 1.0],
                      "xga": [2.0, 2.5, 0.5], "fxga": [1.9, 2.4, 0.5], "gf_5v5": [2, 1, 1], "ga_5v5": [1, 2, 0],
                      "fxgf_5v5": [1.5, 1.2, 0.7], "fxga_5v5": [1.2, 1.5, 0.3]})
    t = pd.DataFrame({"team_id": [1, 2], "tricode": ["AAA", "BBB"]})
    d = E.team_xg(20262027, g, t)
    assert list(d.columns) == E.TEAM_XG_COLS and len(d) == 2
    a = d[d["team"] == "AAA"].iloc[0]
    assert a["opp"] == "BBB" and a["home"] == 1 and a["xgf"] == 2.4 and a["xga_5v5"] == 1.2


def _shots():
    return pd.DataFrame({
        "game_id": [5, 5, 5, 6], "season": [20262027] * 4, "game_type": [2] * 4, "period": [1, 1, 2, 1],
        "t": [30, 95, 1300, 10], "team": [1, 2, 1, 2], "shooter": [11, 21, 12, 22], "goalie": [29, 19, 29, np.nan],
        "event": ["shot-on-goal", "goal", "blocked-shot", "missed-shot"], "shot_type": ["wrist", "snap", "slap", "wrist"],
        "x": [70.4, 80.6, 50.0, 60.2], "y": [-5.4, 2.2, 10.0, 0.0], "state": ["EV", "PP", "EV", "EN"],
        "xg": [0.051234, 0.2, 0.01, 0.03], "xg_flurry": [0.05, 0.2, 0.01, 0.03]})


def test_game_shots_compact_and_unblocked_only():
    out = E.game_shots(_shots(), {1: "AAA", 2: "BBB"})
    assert set(out) == {5, 6}
    g = out[5]
    assert list(g.columns) == E.SHOT_COLS and len(g) == 2            # the blocked shot is dropped
    assert list(g["result"]) == ["S", "G"] and list(g["team"]) == ["AAA", "BBB"]
    assert g["x"].iloc[0] == 70 and g["xg"].iloc[0] == 0.0512
    assert pd.isna(out[6]["goalie"].iloc[0])                            # empty net: no goalie


def test_write_game_shots_only_rewrites_changed_games(tmp_path, monkeypatch):
    s = _shots()
    s.to_parquet(tmp_path / "shots_xg_20262027.parquet")
    monkeypatch.setattr(E, "XG_CACHE", tmp_path)
    monkeypatch.setattr(E, "GAMES_OUT", tmp_path / "games")
    assert E.write_game_shots(20262027, log=lambda *_: None) == 2
    assert E.write_game_shots(20262027, log=lambda *_: None) == 0       # nothing changed
    text = (tmp_path / "games" / "20262027" / "5.csv").read_text()
    assert text.splitlines()[0] == ",".join(E.SHOT_COLS)


def test_special_teams_seconds_power_play_and_kill():
    from nhl_elo.xg import player as P
    rows = []
    for p in range(1, 6):                       # home: 5 skaters all 300 s
        rows.append(dict(player_id=p, team=1, period=1, start=0, end=300))
    for p in range(11, 16):                     # away: 5 skaters, but one sits 60–180 (a minor)
        rows.append(dict(player_id=p, team=2, period=1, start=0, end=300 if p != 15 else 60))
    rows.append(dict(player_id=15, team=2, period=1, start=180, end=300))
    rows += [dict(player_id=30, team=1, period=1, start=0, end=300), dict(player_id=40, team=2, period=1, start=0, end=300)]
    sec = P._special_teams_seconds(pd.DataFrame(rows), {30, 40}, (1, 2), 300)
    assert sec[1]["pp"].sum() == 120 and sec[2]["pk"].sum() == 120
    assert sec[1]["pk"].sum() == 0 and sec[2]["pp"].sum() == 0
    five = P._five_on_five_seconds(pd.DataFrame(rows), {30, 40}, (1, 2), 300)
    assert five.sum() == 180


def test_centre_goalies_makes_the_average_goalie_zero():
    pg = pd.DataFrame({"pos": ["G", "G", "C"], "ga": [3.0, 1.0, np.nan], "xga_faced": [2.5, 2.5, np.nan], "gsax": [-0.5, 1.5, np.nan]})
    out, k = E.centre_goalies(pg)
    assert k == 0.8 and np.isclose(out["gsax"].sum(), 0) and np.isclose(out["xga_faced"].iloc[0], 2.0)
    assert np.isnan(out["gsax"].iloc[2]) and pg["xga_faced"].iloc[0] == 2.5      # the input is left alone


def test_official_team_goals_drop_the_shootout_goal():
    games = pd.DataFrame({"game_id": [1, 2], "state": "final", "outcome": ["SO", "REG"], "home_score": [4, 2], "away_score": [3, 5]})
    tx = pd.DataFrame({"game_id": [1, 1, 2, 2], "home": [1, 0, 1, 0], "gf": [2, 3, 2, 4], "ga": [3, 2, 4, 2]})
    out = E.official_team_goals(tx, games)
    assert out["gf"].tolist() == [3, 3, 2, 5] and out["ga"].tolist() == [3, 3, 5, 2]
