"""Fixes from the Sourcery review of PR #1: lineup cutoff, cache freshness, game_xg merge, atomic writes,
shift-chart caching, one-argument season_start overrides."""

import pandas as pd
import pytest

from nhl_elo.engine import _season_start_fn
from nhl_elo.methods import get_method
from nhl_elo.simulate import lineup_cutoff
from nhl_elo.xg import io, pipeline as P
from nhl_elo.xg import player as PL


def test_lineup_cutoff_before_any_final_game_is_season_start():
    g = pd.DataFrame({"season": [20252026, 20262027, 20262027],
                      "state": ["final", "scheduled", "scheduled"],
                      "date": pd.to_datetime(["2026-04-10", "2026-10-07", "2026-10-08"])})
    assert lineup_cutoff(g, 20262027) == pd.Timestamp("2026-10-07")


def test_lineup_cutoff_after_final_games():
    g = pd.DataFrame({"season": [20262027] * 3, "state": ["final", "final", "scheduled"],
                      "date": pd.to_datetime(["2026-10-07", "2026-10-09", "2026-10-11"])})
    assert lineup_cutoff(g, 20262027) == pd.Timestamp("2026-10-10")


def test_cache_is_stale_when_inputs_change(tmp_path):
    path = tmp_path / "shots.parquet"
    io.write_parquet(pd.DataFrame({"a": [1]}), path)
    assert not P._fresh(path, P._fingerprint([1, 2]))      # no record of inputs -> rebuild
    P._mark(path, P._fingerprint([1, 2]))
    assert P._fresh(path, P._fingerprint([2, 1]))
    assert not P._fresh(path, P._fingerprint([1, 2, 3]))   # a recovered game -> rebuild


def test_update_game_xg_keeps_games_missing_from_new_shots(tmp_path, monkeypatch):
    monkeypatch.setattr(P, "XG_OUT", tmp_path)
    old = pd.DataFrame({"game_id": [1, 2, 3, 3], "season": [2024, 2025, 2025, 2025], "team": [1, 1, 1, 2],
                        "xg": [0.1, 0.2, 0.3, 0.4]})
    io.write_csv(old, tmp_path / "game_xg.csv")
    new = pd.DataFrame({"game_id": [2], "season": [2025], "team": [1], "xg": [0.9]})
    monkeypatch.setattr(P, "game_totals", lambda u, s: new)
    P.update_game_xg(2025, None, None)
    out = pd.read_csv(tmp_path / "game_xg.csv")
    assert list(out["game_id"]) == [1, 2, 3, 3]               # game 3's play-by-play failed: its rows stay
    assert out.loc[out["game_id"] == 2, "xg"].item() == 0.9


def test_atomic_write_leaves_old_file_on_error(tmp_path):
    path = tmp_path / "x.csv"
    io.write_csv(pd.DataFrame({"a": [1]}), path)
    with pytest.raises(RuntimeError):
        with io.atomic_path(path) as tmp:
            tmp.write_text("half")
            raise RuntimeError
    assert pd.read_csv(path)["a"].tolist() == [1]
    assert [p.name for p in tmp_path.iterdir()] == ["x.csv"]


class _Client:
    def __init__(self, data):
        self.data = data

    def _download(self, url):
        return self.data


def test_empty_shift_chart_is_not_cached_and_full_one_is_kept(tmp_path, monkeypatch):
    monkeypatch.setattr(PL, "SHIFTS_DIR", tmp_path)
    assert PL.load_shifts(1, _Client({"data": []})).empty
    assert not (tmp_path / "1.json.gz").exists()
    full = {"data": [{"typeCode": 517, "startTime": "00:00", "endTime": "00:45", "playerId": 7, "teamId": 1,
                      "period": 1}]}
    assert len(PL.load_shifts(1, _Client(full))) == 1
    # a later empty response can't remove the cached chart: it's read from the cache
    assert len(PL.load_shifts(1, _Client({"data": []}))) == 1


def test_one_argument_season_start_override_still_works():
    base = get_method("v1")

    class Old(type(base)):
        def season_start(self, rating):
            return rating + 1

    m = Old.__new__(Old)
    m.__dict__.update(base.__dict__)
    assert _season_start_fn(m)(1500.0, 20252026) == 1501.0
    assert _season_start_fn(base)(1500.0, 20252026) == base.season_start(1500.0, 20252026)


def test_update_game_xg_keeps_complete_rows_over_one_sided_new(tmp_path, monkeypatch):
    monkeypatch.setattr(P, "XG_OUT", tmp_path)
    old = pd.DataFrame({"game_id": [5, 5], "season": [2025, 2025], "team": [1, 2], "xg": [1.0, 2.0]})
    io.write_csv(old, tmp_path / "game_xg.csv")
    monkeypatch.setattr(P, "game_totals",
                        lambda u, s: pd.DataFrame({"game_id": [5], "season": [2025], "team": [1], "xg": [9.0]}))
    P.update_game_xg(2025, None, None)
    out = pd.read_csv(tmp_path / "game_xg.csv")
    assert out["xg"].tolist() == [1.0, 2.0]                   # one-sided totals don't replace a complete game


def test_cached_empty_shift_chart_is_refetched(tmp_path, monkeypatch):
    monkeypatch.setattr(PL, "SHIFTS_DIR", tmp_path)
    io.write_json_gz({"data": []}, tmp_path / "4.json.gz")    # left by an older version
    full = {"data": [{"typeCode": 517, "startTime": "00:00", "endTime": "00:45", "playerId": 7, "teamId": 1,
                      "period": 1}]}
    assert len(PL.load_shifts(4, _Client(full))) == 1
    assert len(PL.load_shifts(4, _Client({"data": []}))) == 1  # now cached


def test_marker_records_parsed_games_so_parse_failures_stay_stale(tmp_path):
    path = tmp_path / "s.parquet"
    io.write_parquet(pd.DataFrame({"a": [1]}), path)
    P._mark(path, P._fingerprint([1, 2]))                     # game 3's file exists but didn't parse
    assert not P._fresh(path, P._fingerprint([1, 2, 3]))
    assert P._marked(path) == P._fingerprint([1, 2])
