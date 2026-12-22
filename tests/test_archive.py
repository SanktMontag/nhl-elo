import pandas as pd

from nhl_elo import archive as A


def test_archive_appends_without_duplicates(tmp_path, monkeypatch):
    monkeypatch.setattr(A, "ARCHIVE", tmp_path / "archive")
    pred = tmp_path / "predictions.csv"
    pd.DataFrame({"Date": ["2026-12-02", "2026-12-04", "2026-12-20"], "Away": ["a", "b", "c"], "Home": ["x", "y", "z"],
                  "Home Win %": [50.0, 60.0, 70.0], "game_id": [1, 2, 3]}).to_csv(pred, index=False)
    assert A.archive_predictions("2026-12-02", src=pred) == 2          # the game 18 days out is skipped
    assert A.archive_predictions("2026-12-02", src=pred) == 0          # same night again: nothing new
    assert A.archive_predictions("2026-12-03", src=pred) == 1          # next night: game 2 again, game 1 is past
    got = pd.read_csv(tmp_path / "archive" / "pregame_predictions.csv")
    assert list(got["captured"]) == ["2026-12-02", "2026-12-02", "2026-12-03"] and "game_id" in got.columns
    notes = pd.DataFrame([("SEA", 1, "A", "C", "injured", "ir", "2026-12-02")], columns=["team", "player_id", "name", "pos", "status", "note", "as_of"])
    assert A.archive_notes("2026-12-02", notes) == 1 and A.archive_notes("2026-12-02", notes) == 0
    sc = pd.DataFrame([("SEA", 9, 5, "X")], columns=["team", "game_id", "player_id", "name"])
    assert A.archive_scratches("2026-12-02", sc) == 1 and A.archive_scratches("2026-12-03", sc) == 0   # a scratch is archived once


def test_pregame_lineup_weights(tmp_path, monkeypatch):
    import pandas as pd
    from nhl_elo import engine
    t = pd.DataFrame({"team": [1] * 31, "date": pd.date_range("2026-10-01", periods=31), "game_id": range(31),
                      "total": [0.0] * 30 + [3.0]})
    f = tmp_path / "game_lineup_strength.csv"
    t.to_csv(tmp_path / "team_lineup_strength.csv", index=False)
    monkeypatch.setattr(engine, "GAME_LINEUP_CSV", f)
    assert engine.pregame_lineup(1.0)[1] == 3.0
    assert abs(engine.pregame_lineup(0.5)[1] - 0.5 * 3.0 - 0.5 * (3.0 / 30)) < 1e-9


def test_pregame_helpers():
    import pandas as pd
    from sklearn.linear_model import LogisticRegression
    from nhl_elo import pregame
    n = pd.DataFrame({"player_id": [1, 2, 3], "status": ["injured", "added", "Out"]})
    assert pregame.injured_ids(n) == {1, 3}
    assert pregame.injured_ids(pd.DataFrame()) == set()
    X = pd.DataFrame([[1, 0, .6, .6, 2, 0, 0, 0], [0, 0, .4, .4, 5, 0, 0, 0]] * 5, columns=pregame.FEATS)
    m = LogisticRegression().fit(X, [1, 0] * 5)
    c = X.iloc[:2].assign(game_id=1, team="A")
    p = pregame.start_probs(c, m)
    assert abs(p["p"].sum() - 1) < 1e-9 and p["p"].iloc[0] > p["p"].iloc[1]


def test_adjust_candidates_drops_injured_and_adds_roster_goalie():
    import pandas as pd
    from nhl_elo import pregame
    base = dict(game_id=1, team="SEA", y=0, last=0, prev2=0, share_s=.5, share_10=.5, rest=2, b2b=0, b2b_last=0, b2b_share=0)
    cn = pd.DataFrame([{**base, "cand": 10}, {**base, "cand": 11}])
    roster = pd.DataFrame({"team": ["SEA", "SEA"], "player_id": [11, 12], "pos": ["G", "G"]})
    r = pregame.adjust_candidates(cn, {10}, roster)
    assert sorted(r["cand"].astype(int)) == [11, 12] and r.loc[r["cand"] == 12, "share_10"].iloc[0] == 0
    assert len(pregame.adjust_candidates(cn, {10, 11}, None)) == 2   # nobody left -> keep originals


def test_sent_down_players_are_removed():
    from nhl_elo import pregame

    roster = pd.DataFrame([("SEA", 1, "A", "C"), ("SEA", 3, "G3", "G")], columns=["team", "player_id", "name", "pos"])
    on = pregame.rosters(roster)
    assert pregame.available((1, 2, 4), "SEA", {4}, on) == (1,)       # 2 left the roster, 4 is injured
    assert pregame.available((1, 2), "ANA", set(), on) == (1, 2)      # no roster for the team: keep everyone
    cn = pd.DataFrame([{"game_id": 1, "team": "SEA", "cand": c, "y": 0, **{f: 0 for f in pregame.FEATS}} for c in (2, 3)])
    assert list(pregame.adjust_candidates(cn, set(), roster)["cand"].astype(int)) == [3]


def test_pregame_record_uses_the_last_day_saved_up_to_the_game(tmp_path):
    f = tmp_path / "p.csv"
    pd.DataFrame({"captured": ["2026-12-01", "2026-12-02", "2026-12-04", "2026-12-02"], "game_id": [1, 1, 1, 2],
                  "Home Win %": [40.0, 60.0, 99.0, 50.0]}).to_csv(f, index=False)
    g = pd.DataFrame({"game_id": [1, 2], "date": pd.to_datetime(["2026-12-03", "2026-12-05"]), "state": ["final", "scheduled"],
                      "away": "A", "home": "H", "away_score": [1, None], "home_score": [3, None]})
    r = A.pregame_record(g, f)
    assert r["game_id"].tolist() == [1] and r["home_chance"].tolist() == [0.6] and r["home_won"].tolist() == [1]
