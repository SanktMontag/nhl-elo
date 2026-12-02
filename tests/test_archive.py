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
