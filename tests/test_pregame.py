"""Forecasts value lineups with the ratings just built, through the same code as played games."""

import pickle
import re

import pandas as pd
import pytest

from nhl_elo import pregame as PG
from nhl_elo.config import ROOT, load_method_config
from nhl_elo.lineup_backtest import Strength
from nhl_elo.xg import lineup as LU

S = pd.Series


def _snapshot():
    return {"use": pd.DataFrame({"ev5": [15.0, 10.0], "pp": [2.0, 0.0], "pk": [0.0, 1.0]}, index=[1, 2]),
            "ev": S({1: 0.4, 2: -0.2}), "pp": S({1: 1.0}), "pk": S({2: 0.5}), "fin": S({1: 1.1}), "ixg_pg": S({1: 0.3, 2: 0.1}),
            "q": S({8: 0.95, 9: 1.04})}


def _games():
    day = lambda n: pd.Timestamp("2026-10-01") + pd.Timedelta(days=n)
    rows = [{"game_id": 2026020000 + n, "season": 20262027, "game_type": 2, "date": day(2 * n), "home": "SEA", "away": "VAN",
             "state": "final" if n < 6 else "future"} for n in range(7)]
    return pd.DataFrame(rows)


def _state(games):
    f = games[games["state"] == "final"]
    L = pd.DataFrame({"game_id": f["game_id"], "season": f["season"], "date": f["date"], "home": 55, "away": 23,
                      "home_sk": [(1, 2)] * len(f), "away_sk": [(3, 4)] * len(f), "home_g": [8, 9, 8, 9, 8, 8], "away_g": [7, 6, 7, 7, 6, 7]})
    return {"lineups": L, "latest": _snapshot(), "xga_pg": 3.0}


def test_forecast_uses_the_same_lineup_value_as_a_played_game(monkeypatch):
    monkeypatch.setattr(PG, "DATA_DIR", PG.DATA_DIR / "none")       # no roster file
    monkeypatch.setattr(PG, "load_players", lambda: _players({6: "F", 7: "G", 8: "H", 9: "I"}))
    games, rows = _games(), []
    out = PG.upcoming_strengths(games, "2026-10-12", notes=pd.DataFrame(), state=_state(games), goalie_rows=rows)
    p = {r["player_id"]: r["p"] for r in rows if r["team"] == "SEA"}
    played = {g: LU.team_strength(_snapshot(), (1, 2), g, 3.0)["total"] for g in (8, 9)}
    assert set(p) == {8, 9} and sum(p.values()) == pytest.approx(1, abs=0.002)
    assert out[(2026020006, "SEA")] == pytest.approx(sum(p[g] * played[g] for g in p), abs=0.002)


def _players(names):
    return pd.DataFrame({"player_id": list(names), "name": list(names.values())})


def test_goalies_missing_from_the_player_file_are_looked_up(monkeypatch):
    asked = []
    monkeypatch.setattr(PG, "load_players", lambda: _players({8: "Known Goalie", 9: None}))    # 9: an earlier lookup failed
    monkeypatch.setattr(PG, "fetch_players", lambda ids: asked.append(ids) or _players({8: "Known Goalie", 9: "Nine", 10: "Ten"}))
    assert PG.goalie_names([8, 9, 10, 10]) == {8: "Known Goalie", 9: "Nine", 10: "Ten"}
    assert asked == [[9, 10]]
    PG.goalie_names([8])
    assert len(asked) == 1                                                                   # nothing new: no request


def test_forecasts_survive_a_failed_name_lookup(monkeypatch):
    def down(ids):
        raise OSError("no network")
    monkeypatch.setattr(PG, "DATA_DIR", PG.DATA_DIR / "none")
    monkeypatch.setattr(PG, "load_players", lambda: _players({8: "Known Goalie"}))
    monkeypatch.setattr(PG, "fetch_players", down)
    games, rows = _games(), []
    out = PG.upcoming_strengths(games, "2026-10-12", notes=pd.DataFrame(), state=_state(games), goalie_rows=rows)
    assert (2026020006, "SEA") in out
    assert {r["player_id"]: r["name"] for r in rows if r["team"] == "SEA"} == {8: "Known Goalie", 9: ""}


def test_state_older_than_the_results_is_refused(tmp_path):
    games = _games()
    path = tmp_path / "state.pkl"
    with pytest.raises(FileNotFoundError):
        PG.load_state(games, path)
    state = _state(games)
    path.write_bytes(pickle.dumps(state))
    assert PG.load_state(games, path)["xga_pg"] == 3.0
    path.write_bytes(pickle.dumps(state | {"lineups": state["lineups"].iloc[:-1]}))    # last night missing
    with pytest.raises(ValueError, match="1 final games missing"):
        PG.load_state(games, path)


def test_backtest_strength_matches_team_strength():
    """The backtests read published files, but must value a lineup exactly as the site does."""
    d = pd.Timestamp("2026-10-10")
    log = lambda pid, ev, pp, pk, ixg: {"date": d - pd.Timedelta(days=2), "player_id": pid, "pos": "C", "toi_5v5": ev, "toi_pp": pp, "toi_pk": pk, "ixg": ixg}
    logs = pd.DataFrame([log(1, 15.0, 2.0, 0.0, 0.3), log(2, 10.0, 0.0, 1.0, 0.1)])
    s = _snapshot()
    snap = pd.DataFrame({"ev_net": s["ev"], "pp": s["pp"], "pk": s["pk"], "fin": s["fin"], "gk_q": s["q"]})
    st = Strength(logs, {d: snap}, 3.0)
    for skaters in ((1, 2), (1, 2, 99)):                                               # 99: never seen
        assert st.total(skaters, 8, d) == pytest.approx(LU.team_strength(s, skaters, 8, 3.0)["total"])


def test_site_uses_the_models_lineup_weight():
    ts = (ROOT / "web/src/lib/pelo.ts").read_text(encoding="utf-8")
    assert float(re.search(r"LINEUP_WEIGHT = ([\d.]+)", ts).group(1)) == load_method_config("v2")["lineup"]["weight"]
