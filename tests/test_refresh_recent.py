"""refresh_recent: re-downloads play-by-play and box scores for recent final games only; a failure keeps the cache."""
import gzip
import json

import pandas as pd

from nhl_elo.xg import pipeline, player


def _read(p):
    with gzip.open(p, "rt") as f:
        return json.load(f)


def test_refresh_recent(tmp_path, monkeypatch):
    games = pd.DataFrame({"game_id": [1, 2, 3, 4, 5], "season": [20262027] * 4 + [20252026], "game_type": [2] * 5,
                          "date": ["2026-12-09", "2026-12-01", "2026-12-10", "2026-12-10", "2026-12-10"], "state": ["final"] * 5})
    monkeypatch.setattr(pipeline, "final_games", lambda first=None: games)
    monkeypatch.setattr(pipeline, "pbp_path", lambda gid, season: tmp_path / "pbp" / f"{gid}.json.gz")
    monkeypatch.setattr(player, "BOX_DIR", tmp_path / "box")
    (tmp_path / "pbp").mkdir(); (tmp_path / "box").mkdir()
    for gid in (1, 2, 3, 4, 5):   # old cached copies
        for d in ("pbp", "box"):
            with gzip.open(tmp_path / d / f"{gid}.json.gz", "wt") as f:
                json.dump({"old": gid}, f)

    class Fake:
        def _download(self, url):
            if "/3/" in url:
                raise RuntimeError("boom")
            if "play-by-play" in url:
                return {"plays": [{"new": url}], "gameState": "OFF"}
            if "/4/" in url:   # box score error object: nothing for game 4 is replaced
                return {"message": "error"}
            return {"homeTeam": {}, "awayTeam": {}, "playerByGameStats": {}, "new": url}

    monkeypatch.setattr("nhl_elo.api.Client", Fake)
    res = pipeline.refresh_recent(days=7, workers=1, today="2026-12-11")
    assert res["games"] == 3 and res["refreshed"] == 1 and len(res["failed"]) == 2
    assert "plays" in _read(tmp_path / "pbp" / "1.json.gz") and "new" in _read(tmp_path / "box" / "1.json.gz")
    assert _read(tmp_path / "pbp" / "4.json.gz") == {"old": 4} and _read(tmp_path / "box" / "4.json.gz") == {"old": 4}   # bad box: pair kept
    assert _read(tmp_path / "pbp" / "5.json.gz") == {"old": 5}      # an earlier season: untouched
    assert _read(tmp_path / "pbp" / "2.json.gz") == {"old": 2}      # older than 7 days: untouched
    assert _read(tmp_path / "pbp" / "3.json.gz") == {"old": 3}      # download failed: cached copy kept
