import pandas as pd
from nhl_elo import lineup_status as L


def test_parse_and_match_injuries():
    data = {"injuries": [{"displayName": "Seattle Kraken", "injuries": [
        {"status": "Injured Reserve", "shortComment": "Oct 25: out about 10 weeks (lower body), per the team",
         "athlete": {"displayName": "Jared McCann", "position": {"abbreviation": "LW"}, "team": {"abbreviation": "SEA"}}},
        {"status": "Day-To-Day", "shortComment": "day-to-day",
         "athlete": {"displayName": "Kyle Müller", "position": {"abbreviation": "C"}, "team": {"abbreviation": "SJ"}}}]}]}
    inj = L.parse_espn(data)
    assert [i["status"] for i in inj] == ["injured", "day-to-day"] and inj[1]["team"] == "SJS"
    roster = pd.DataFrame([("SEA", 1, "Jared McCann", "L"), ("SJS", 2, "Kyle Muller", "C")], columns=["team", "player_id", "name", "pos"])
    assert [i["player_id"] for i in L.match_ids(inj, roster)] == [1, 2]


def test_roster_diff_and_notes():
    old = pd.DataFrame([("SEA", 1, "A", "C"), ("SEA", 2, "B", "D")], columns=["team", "player_id", "name", "pos"])
    new = pd.DataFrame([("SEA", 1, "A", "C"), ("SEA", 3, "C", "G")], columns=["team", "player_id", "name", "pos"])
    d = L.diff_rosters(old, new, "2026-12-01")
    assert sorted(zip(d["player_id"], d["event"])) == [(2, "left"), (3, "added")]
    prev = pd.DataFrame([("SEA", 9, "Old Recall", "R", "recalled", "x", "2026-11-29"), ("SEA", 7, "Stale", "R", "recalled", "x", "2026-11-01")], columns=L.NOTE_COLS)
    inj = [{"team": "SEA", "player_id": 1, "name": "A", "pos": "C", "status": "injured", "note": "ir"}]
    n = L.build_notes(inj, d, prev, "2026-12-01", True)
    assert sorted(zip(n["player_id"], n["status"])) == [(1, "injured"), (3, "recalled"), (9, "recalled")]   # stale recall dropped
    # ESPN down: last night's injuries stay
    prev2 = pd.DataFrame([("SEA", 1, "A", "C", "injured", "ir", "2026-11-30")], columns=L.NOTE_COLS)
    assert (L.build_notes([], d.iloc[0:0], prev2, "2026-12-01", False)["status"] == "injured").all()
