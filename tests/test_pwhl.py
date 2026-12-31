from nhl_elo.pwhl import CONFERENCES, odds, read_ics, read_schedule, regular, shift_end, spot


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


def test_a_shift_with_no_end_is_not_the_rest_of_the_period():
    assert shift_end({"start_s": 900, "end_s": None}) == 855
    assert shift_end({"start_s": 30, "end_s": None}) == 0
    assert shift_end({"start_s": 900, "end_s": 0}) == 0


def test_positions_match_the_nhl_side():
    assert [spot(p) for p in ("LW", "RW", "C", "LD", "RD", "D", "F")] == ["L", "R", "C", "D", "D", "D", "F"]


def test_regular_season_lines_leave_out_playoffs_and_empty_net_goals():
    def game(gid, sid, team):
        return {"game_info": [{"game_id": gid, "game_season_id": sid, "home_team_id": 1, "away_team_id": 2,
                               "home_team_abbr": "BOS", "away_team_abbr": "MIN"}],
                "skaters": [{"player_id": "7", "team_id": team, "time_on_ice": 15.5, "goals": 2, "assists": 1, "shots": 4}]}
    rows = [{"shooter": 7, "game": 1, "goal": 1, "xg": 0.25}, {"shooter": 7, "game": 1, "goal": 0, "xg": 0.1}]
    lines = regular([game(1, 8, 1), game(2, 8, 2), game(3, 9, 2)], rows)
    assert lines == {7: {2026: [2, 4, 2, 31.0, 8, 1, 0.35, "BOS/MIN"]}}
