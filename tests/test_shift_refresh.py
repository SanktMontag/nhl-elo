"""refresh_shifts: a stored shift chart that doesn't match the box score is asked for again, and only improved."""
import gzip
import json

import pandas as pd
import pytest

from nhl_elo.xg import pipeline, player
from nhl_elo.xg.io import write_json_gz

BOX = {"homeTeam": {"id": 1}, "awayTeam": {"id": 2}, "playerByGameStats": {
    "homeTeam": {"forwards": [{"playerId": 10, "toi": "10:00"}], "defense": [], "goalies": []},
    "awayTeam": {"forwards": [{"playerId": 20, "toi": "10:00"}], "defense": [], "goalies": []}}}


def _chart(home, away):
    return {"data": [{"typeCode": 517, "playerId": p, "teamId": t, "period": 1, "startTime": "00:00", "endTime": e}
                     for p, t, e in ((10, 1, home), (20, 2, away))]}


class _Client:
    def __init__(self, answer):
        self.answer, self.asked = answer, 0

    def _download(self, url, **kw):
        self.asked += 1
        if isinstance(self.answer, Exception):
            raise self.answer
        return self.answer


@pytest.fixture
def stored(tmp_path, monkeypatch):
    for name in ("SHIFTS_DIR", "BOX_DIR"):
        monkeypatch.setattr(player, name, tmp_path / name)
        (tmp_path / name).mkdir()
    monkeypatch.setattr(pipeline, "SHIFTS_DIR", player.SHIFTS_DIR)
    monkeypatch.setattr(player, "html_shift_rows", lambda gid, client=None: [])
    write_json_gz(BOX, player.BOX_DIR / "7.json.gz")

    def put(chart):
        write_json_gz(chart, player.SHIFTS_DIR / "7.json.gz")
    put.read = lambda: json.load(gzip.open(player.SHIFTS_DIR / "7.json.gz", "rt"))
    return put


def test_gap():
    assert player.chart_gap(_chart("10:00", "10:00")["data"], BOX) == 0
    assert player.chart_gap(_chart("10:00", "05:00")["data"], BOX) == pytest.approx(0.25)
    assert player.chart_gap([], BOX) == 1
    assert player.chart_gap([], {}) == float("inf")


def test_complete_chart_is_not_asked_for_again(stored):
    stored(_chart("10:00", "10:00"))
    c = _Client(_chart("01:00", "01:00"))
    assert player.refresh_shifts(7, c) == "ok" and c.asked == 0


def test_short_chart_is_replaced_and_changes_the_fingerprint(stored):
    stored(_chart("04:00", "04:00"))
    before = pipeline._shift_inputs([7])
    full = _chart("10:00", "10:00")
    full["data"].append({"typeCode": 505, "note": "goal"})
    assert player.refresh_shifts(7, _Client(full)) == "fixed"
    assert stored.read() == full and pipeline._shift_inputs([7]) != before


def test_worse_empty_or_failed_answers_keep_the_stored_chart(stored):
    old = _chart("08:00", "08:00")
    stored(old)
    for answer in (_chart("02:00", "02:00"), {"data": []}, {"message": "error"}, RuntimeError("down")):
        assert player.refresh_shifts(7, _Client(answer)) == "short"
        assert stored.read() == old


def test_html_report_is_used_when_the_api_stays_short(stored, monkeypatch):
    stored(_chart("04:00", "04:00"))
    monkeypatch.setattr(player, "html_shift_rows", lambda gid, client=None: _chart("10:00", "10:00")["data"])
    assert player.refresh_shifts(7, _Client(_chart("04:00", "04:00"))) == "fixed"
    assert stored.read()["source"] == "html"


def test_check_shifts_groups_games(stored, monkeypatch):
    stored(_chart("10:00", "10:00"))
    monkeypatch.setattr("nhl_elo.api.Client", lambda: _Client({"data": []}))
    out = pipeline.check_shifts(pd.DataFrame({"game_id": [7, 8]}), workers=1)
    assert out == {"ok": [7], "fixed": [], "short": [], "unknown": [8]}
