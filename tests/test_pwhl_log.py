import csv

from nhl_elo.pwhl_log import log


def test_records_upcoming_games_once_a_day(tmp_path):
    game = {"away": "BOS", "home": "MIN", "home_chance": 0.55}
    site = {"through": "2026-12-06", "schedule": [{**game, "date": d} for d in ("2026-12-06", "2026-12-09", "2026-12-30")],
            "odds": {"rows": [{"code": "MIN", "playoffs": 0.82, "mean": 49.0}]}}
    assert log(site, "2026-12-07", tmp_path) == (1, 1)   # past and far-off games left out
    assert log(site, "2026-12-07", tmp_path) == (0, 0)   # a backup run adds nothing
    assert log(site, "2026-12-08", tmp_path) == (1, 1)
    rows = list(csv.DictReader((tmp_path / "predictions.csv").read_text().splitlines()))
    assert [r["made"] for r in rows] == ["2026-12-07", "2026-12-08"]
