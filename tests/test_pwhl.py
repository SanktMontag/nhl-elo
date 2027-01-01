from nhl_elo.pwhl import CONFERENCES, odds, players, read_ics, read_odds, read_schedule, regular, regular_goalies, goal_odds, goalie_track, shift_end, shorthanded, spot, regular_onice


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
    assert lines == {7: {2026: [2, 4, 2, 31.0, 8, 1, 0.35, "BOS/MIN", 0]}}


def test_goalie_lines_are_scaled_so_the_average_goalie_is_zero():
    def game(gid, sid):
        return {"game_info": [{"game_id": gid, "game_season_id": sid, "home_team_id": 1, "away_team_id": 2,
                               "home_team_abbr": "BOS", "away_team_abbr": "MIN"}],
                "goalies": [{"player_id": "5", "team_id": 1, "time_on_ice": 60.0}, {"player_id": "6", "team_id": 2, "time_on_ice": 60.0},
                            {"player_id": "8", "team_id": 2, "time_on_ice": 0}]}
    shot = lambda gid, sid, goalie, goal, xg: {"game": gid, "sid": sid, "year": 2026, "goalie": goalie, "goal": goal, "xg": xg}
    rows = [shot(1, 8, 5, 1, 0.2), shot(1, 8, 5, 0, 0.2), shot(1, 8, 6, 1, 0.4), shot(2, 9, 5, 1, 0.9)]   # the last is a playoff game
    lines = regular_goalies([game(1, 8), game(2, 9)], rows)
    assert set(lines) == {5, 6}
    assert lines[5][2026] == [1, 60.0, 2, 1, 1.0, "BOS"]
    assert abs(sum(t[2026][4] - t[2026][3] for t in lines.values())) < 0.01


def test_odds_record_by_day(tmp_path):
    f = tmp_path / "odds.csv"
    f.write_text("made,through,team,playoffs,mean_points\n2026-12-08,2026-12-07,BOS,0.7,45\n2026-12-07,2026-12-06,BOS,0.6,44\n")
    assert read_odds(f) == [{"date": "2026-12-07", "through": "2026-12-06", "odds": {"BOS": 0.6}}, {"date": "2026-12-08", "through": "2026-12-07", "odds": {"BOS": 0.7}}]
    assert read_odds(tmp_path / "none.csv") == []


def test_goalie_xg_is_scaled_to_each_seasons_goals():
    game = {"game_info": [{"game_season_id": 8}], "skaters": [],
            "game_rosters": [{"player_id": "5", "first_name": "A", "last_name": "B", "team_abbr": "BOS", "position": "G"}]}
    rows = [{"goalie": 5, "year": 2026, "goal": g, "xg": 0.25} for g in (1, 0, 0, 1)]   # 2 goals on 1.0 xG
    assert players([game], rows, "goalie", True)[0]["by"][2026][:3] == [4, 2, 2.0]


def penalty(team, time, minutes="2.00", pp="1", period="1"):
    return {"event": "penalty", "team_id": team, "period_of_game": period, "time_of_period": time, "power_play": pp, "penalty_length": minutes}


def goal(team, time, period="1"):
    return {"event": "goal", "team_id": team, "player_team_id": team, "period_of_game": period, "time_of_period": time}


def short(*events):   # 1 = home, 2 = away; returns (away short, home short) at a second
    s = shorthanded({"game_info": [{"home_team_id": 1}], "pbp": list(events)})
    return lambda t: (int(s[0, t]), int(s[1, t]))


def test_a_minor_ends_on_time_or_on_a_power_play_goal():
    at = short(penalty(1, "5:00"))
    assert [at(t) for t in (299, 300, 419, 420)] == [(0, 0), (0, 1), (0, 1), (0, 0)]
    at = short(penalty(1, "5:00"), goal(2, "6:00"))
    assert at(359) == (0, 1) and at(360) == (0, 0)


def test_jailbreak_a_short_handed_goal_ends_the_minor():
    assert short(penalty(1, "5:00"), goal(1, "6:00"))(361) == (0, 0)


def test_a_major_survives_goals_and_coincidental_penalties_do_not_count():
    assert short(penalty(1, "5:00", "5.00"), goal(2, "6:00"))(500) == (0, 1)
    assert short(penalty(1, "5:00", pp="0"), penalty(2, "5:00", pp="0"))(310) == (0, 0)


def test_two_men_down_and_the_third_penalty_waits():
    at = short(penalty(1, "5:00"), penalty(1, "5:30"), penalty(1, "5:40"))
    assert at(345) == (0, 2) and at(425) == (0, 2) and at(455) == (0, 1) and at(540) == (0, 0)
    at = short(penalty(1, "5:00"), penalty(1, "5:30"), goal(2, "5:45"))   # the older minor ends
    assert at(346) == (0, 1) and at(449) == (0, 1) and at(450) == (0, 0)


def test_goal_odds():
    assert goal_odds([]) == "1.0000"
    assert goal_odds([0.5, 0.5]) == "0.2500;0.5000;0.2500"


def test_odds_carry_the_final_points_and_the_cut():
    o = odds([{"home": "BOS", "away": "MIN"}], [], {}, sims=500)
    bos = next(r for r in o["rows"] if r["code"] == "BOS")
    assert abs(sum(share for _, share in bos["dist"]) - 1) < 0.01 and {p for p, _ in bos["dist"]} <= {0, 1, 2, 3}
    assert set(o["cut"]) == set(CONFERENCES)


def _ice_game(gid, blocked=1):
    """Two a side for 20 minutes; home player 11 is on for the first half only. One shot each way, one official goal."""
    who = [(11, 1, "LW"), (12, 1, "RD"), (21, 0, "LW"), (22, 0, "RD"), (19, 1, "G"), (29, 0, "G")]
    return {"game_info": [{"game_id": gid, "game_season_id": 8, "home_team_id": 1, "away_team_id": 2, "home_team_abbr": "BOS", "away_team_abbr": "MIN"}],
            "game_rosters": [{"player_id": p, "position": pos} for p, _, pos in who],
            "shifts": [{"player_id": p, "period": 1, "home": h, "start_s": 1200, "end_s": 600 if p == 11 else 0} for p, h, _ in who],
            "pbp": [{"event": "goal", "period_of_game": "1", "time_of_period": "5:00", "team_id": 1, "player_team_id": 1, "player_id": 11,
                     "plus_player_one_id": 11, "minus_player_one_id": 21}] + [{"event": "blocked_shot", "player_id": 11}] * blocked,
            "skaters": [{"player_id": 11, "team_id": 1, "time_on_ice": 10, "goals": 1, "assists": 0, "shots": 1}]}


def test_on_ice_splits_with_and_without_her():
    games = [_ice_game(i) for i in range(10)]
    rows = [r for i in range(10) for r in ({"game": i, "team": 1, "t": 300, "xg": 0.3}, {"game": i, "team": 2, "t": 400, "xg": 0.1}, {"game": i, "team": 2, "t": 900, "xg": 0.2})]
    ice, league = regular_onice(games, rows)
    gp, mins, xgf, xga, gf, ga, share, rel = ice[11][2026][:8]
    assert (gp, mins, gf, ga) == (10, 100.0, 10, 0) and abs(xgf - 3) < 1e-6 and abs(xga - 1) < 1e-6
    assert share == 0.75 and rel == 0.75          # off the ice her team had none of the chances
    assert ice[12][2026][7] is None               # never off the ice: nothing to compare with
    assert ice[21][2026][5] == 10 and ice[11]["all"][:2] == [10, 100.0]
    assert league[2026] == 0.9 and regular_onice(games[:9], rows)[0][11][2026][11] is None   # under 10 games: no range


def test_blocked_shots_count_as_attempts_from_2024_25():
    line = regular([_ice_game(1, blocked=2)], [])[11][2026]
    assert line[4] == 1 and line[8] == 2


def test_goalie_track_runs_up_to_the_talent_totals():
    games = [{"game_info": [{"game_id": i, "game_date_iso": f"2026-01-0{i}T19:00"}]} for i in (1, 2)]
    rows = [{"goalie": 5, "game": g, "year": 2026, "goal": a, "xg": x} for g, a, x in ((2, 1, 0.5), (1, 0, 0.25), (1, 1, 0.25))]
    assert goalie_track(games, rows) == {5: [["2026-01-01", 2026, 1, 1.0], ["2026-01-02", 2026, 2, 2.0]]}   # 2 goals on 1.0 xG: doubled
