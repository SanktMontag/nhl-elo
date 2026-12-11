"""refresh_recent: re-downloads play-by-play and box scores for recent final games only; a failure keeps the cache."""
import gzip
import json

import pandas as pd

from nhl_elo.xg import pipeline, player


def _read(p):
    with gzip.open(p, "rt") as f:
        return json.load(f)


def test_refresh_recent(tmp_path, monkeypatch):
    games = pd.DataFrame({"game_id": [1, 2, 3], "season": [20262027] * 3, "date": ["2026-12-09", "2026-12-01", "2026-12-10"],
                          "state": ["final"] * 3, "game_type": [2] * 3})
    monkeypatch.setattr(pipeline, "final_games", lambda first=None: games)
    monkeypatch.setattr(pipeline, "pbp_path", lambda gid, season: tmp_path / "pbp" / f"{gid}.json.gz")
    monkeypatch.setattr(player, "BOX_DIR", tmp_path / "box")
    (tmp_path / "pbp").mkdir(); (tmp_path / "box").mkdir()
    for gid in (1, 2, 3):   # old cached copies
        for d in ("pbp", "box"):
            with gzip.open(tmp_path / d / f"{gid}.json.gz", "wt") as f:
                json.dump({"old": gid}, f)

    class Fake:
        def _download(self, url):
            if "/3/" in url:
                raise RuntimeError("boom")
            return {"new": url}

    monkeypatch.setattr("nhl_elo.api.Client", Fake)
    res = pipeline.refresh_recent(days=7, workers=1, today="2026-12-11")
    assert res["games"] == 2 and res["files"] == 2 and len(res["failed"]) == 2
    assert "new" in _read(tmp_path / "pbp" / "1.json.gz") and "new" in _read(tmp_path / "box" / "1.json.gz")
    assert _read(tmp_path / "pbp" / "2.json.gz") == {"old": 2}      # older than 7 days: untouched
    assert _read(tmp_path / "pbp" / "3.json.gz") == {"old": 3}      # download failed: cached copy kept
