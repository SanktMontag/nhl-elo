from nhl_elo.pwhl import CONFERENCES, odds, read_ics, read_schedule


def test_calendar_dates_are_eastern():
    ics = "BEGIN:VEVENT\nDTSTART:20261209T000000Z\nSUMMARY:PWHL Hamilton @ Toronto Sceptres\nEND:VEVENT\n"
    assert read_ics(ics) == [{"date": "2026-12-08", "away": "HAM", "home": "TOR"}]


def test_committed_schedule():
    games = read_schedule("data/pwhl/schedule.csv")
    teams = {t for members in CONFERENCES.values() for t in members}
    assert len(games) == 180
    assert all(sum(t in (g["home"], g["away"]) for g in games) == 30 for t in teams)


def test_four_of_six_make_it_in_each_conference():
    game = {"home": "BOS", "away": "MIN"}
    rows = odds([game], [], {}, sims=500)["rows"]
    for conf, members in CONFERENCES.items():
        mine = [r["playoffs"] for r in rows if r["conference"] == conf]
        assert len(mine) == len(members) and abs(sum(mine) - 4) < 0.01
