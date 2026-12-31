"""Head coaches per game, coach stints and the usual swing (nhl_elo/coaches.py)."""

import pandas as pd
import pytest

from nhl_elo import coaches as C
from nhl_elo.api import ApiError


def _payload(away, home):
    side = lambda n: {"headCoach": {"default": n}} if n else {}   # noqa: E731
    return {"gameInfo": {"awayTeam": side(away), "homeTeam": side(home)}}


def test_slug_and_parse():
    assert C.slug("Martin St. Louis") == "martin-st-louis"
    assert C.slug("André Tourigny") == "andre-tourigny"
    assert C.slug("Rod Brind'Amour") == "rod-brind-amour"
    assert C.parse(_payload("A", "B ")) == ("A", "B")
    assert C.parse({}) == ("", "")
    assert C.parse(_payload("A", None)) == ("A", "")


def test_smooth_folds_fill_ins_and_fills_blanks():
    assert C.smooth(["A"] * 5 + ["Sub"] * 3 + ["A"] * 5) == ["A"] * 13
    assert C.smooth(["A"] * 5 + ["Interim"] * 3 + ["B"] * 5) == ["A"] * 5 + ["Interim"] * 3 + ["B"] * 5   # a real interim stays
    assert C.smooth(["A"] * 5 + ["B"] * 9 + ["A"] * 5) == ["A"] * 5 + ["B"] * 9 + ["A"] * 5               # too long for a fill-in
    assert C.smooth(["A"] * 5 + ["New"] * 2) == ["A"] * 5 + ["New"] * 2                                   # just hired
    assert C.smooth(["", "A", "", "B"]) == ["A", "A", "A", "B"]


def _games(n, franchise=1, coach=lambda i: "A", gain=lambda i: 1.0, season=20262027):
    return pd.DataFrame([{"Date": f"2026-{10 + i // 28:02d}-{1 + i % 28:02d}", "Game Type": "PO" if i == n - 1 else "REG", "Result": "W" if i % 2 else "OTL",
                          "+/- ELO": gain(i), "game_id": 2026020000 + i, "franchise": franchise, "season": season, "coach": coach(i),
                          "stint": 1 if coach(i) == coach(0) else 2, "xgf_5v5": 3.0, "xga_5v5": 1.0} for i in range(n)])


def test_tables():
    t = pd.concat([_games(20, 1, lambda i: "A" if i < 12 else "B", lambda i: 1.0 if i < 12 else -2.0), _games(20, 2, lambda i: "C")])
    stints, seasons = C.tables(t)
    a, b = stints[stints["coach"] == "A"].iloc[0], stints[stints["coach"] == "B"].iloc[0]
    assert (a.gp, a.gain, a.current) == (12, 12, 0)
    assert (b.gp, b.gain, b.current) == (8, -16, 1)
    assert (b.w, b.l, b.otl) == (3, 0, 4)          # the playoff game counts in GP and ELO, not in the record
    assert a.xg_pct == pytest.approx(0.75)
    for lv in C.LEVELS:
        assert a[f"lo{lv}"] <= a[f"hi{lv}"]
    assert a.lo95 <= a.lo50 and a.hi50 <= a.hi95
    assert seasons["gain"].sum() == stints["gain"].sum()


def test_a_team_that_has_not_played_yet_keeps_its_coach():
    t = pd.concat([_games(20, 1), _games(20, 2, season=20252026), _games(20, 3, season=20242025)])
    stints, _ = C.tables(t)
    assert stints.set_index("franchise")["current"].to_dict() == {1: 1, 2: 1, 3: 0}


class _Client:
    def __init__(self, names):
        self.names, self.asked = names, []

    def _download(self, url):
        g = int(url.split("/")[-2])
        self.asked.append(g)
        if self.names.get(g) is None:
            raise ApiError("HTTP 500")
        return _payload(*self.names[g])


def _schedule():
    return pd.DataFrame({"game_id": [1, 2, 3, 4], "season": [20252026, 20262027, 20262027, 20262027],
                         "date": ["2025-11-01", "2026-12-01", "2026-12-02", "2026-12-20"], "home_score": [1, 2, 3, None]})


def test_update_adds_missing_games_and_checks_recent_ones_again(tmp_path, monkeypatch):
    monkeypatch.setattr(C, "COACHES_CSV", tmp_path / "coaches.csv")
    c = _Client({1: ("", ""), 2: ("A", ""), 3: None})
    assert C.update(c, _schedule()) == {"asked": 3, "added": 2, "changed": 0, "failed": 1}   # game 4 isn't played
    c = _Client({2: ("A", "B"), 3: ("C", "D")})
    assert C.update(c, _schedule()) == {"asked": 2, "added": 1, "changed": 1, "failed": 0}
    assert c.asked == [3, 2]                                                   # the missing one first; not the old blank
    assert C.load().values.tolist() == [[1, "", ""], [2, "A", "B"], [3, "C", "D"]]


def test_update_corrects_a_fired_coach_but_never_blanks_a_name(tmp_path, monkeypatch):
    monkeypatch.setattr(C, "COACHES_CSV", tmp_path / "coaches.csv")
    C.update(_Client({1: ("Old", "X"), 2: ("Old", "Y"), 3: ("Old", "Z")}), _schedule())
    c = _Client({1: ("New", "X"), 2: ("", "Y"), 3: ("New", "")})
    assert C.update(c, _schedule())["changed"] == 1
    assert c.asked == [3, 2]                                                   # game 1 is over two weeks old: settled
    assert C.load().values.tolist() == [[1, "Old", "X"], [2, "Old", "Y"], [3, "New", "Z"]]


def test_committed_tables_are_consistent():
    s = pd.read_csv(C.OUTPUT_DIR / "v2" / "coach_stints.csv")
    assert s["current"].sum() == 32
    assert not s.duplicated(["franchise", "stint"]).any()
    lam = s[s["slug"] == "lane-lambert"].iloc[0]
    assert (lam.w, lam.l, lam.otl) == (61, 46, 20)   # his published record with the Islanders
