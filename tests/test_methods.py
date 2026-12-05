import pytest

from nhl_elo.config import deep_merge, load_method_config
from nhl_elo.engine import delta_parts, win_pct
from nhl_elo.methods import Game, get_method
from nhl_elo.methods.v1 import V1


@pytest.fixture
def v1():
    return get_method("v1")


@pytest.fixture(params=["v1", "v2"])
def method(request):
    return get_method(request.param)


def test_zero_sum(method):
    for g in (Game(1, 4), Game(3, 2, "OT"), Game(2, 3, "SO"), Game(5, 0, playoff=True), Game(2, 1, neutral=True)):
        u = method.update(1580, 1420, g)
        assert u.home_delta + u.away_delta == pytest.approx(0)


def test_home_ice(v1):
    assert v1.home_expected(1500, 1500) > 0.5
    assert v1.home_expected(1500, 1500, neutral=True) == pytest.approx(0.5)
    # equal teams at a neutral site: a mirrored result is a mirrored change
    a = v1.update(1500, 1500, Game(1, 3, neutral=True)).home_delta
    b = v1.update(1500, 1500, Game(3, 1, neutral=True)).home_delta
    assert a == pytest.approx(-b)


def test_ot_so_scores():
    m = V1(deep_merge(load_method_config("v1"), {"result.ot_win": 0.6, "result.so_win": 0.55}))
    assert m.home_result(Game(1, 2)) == 1.0
    assert m.home_result(Game(1, 2, "OT")) == pytest.approx(0.6)
    assert m.home_result(Game(2, 1, "OT")) == pytest.approx(0.4)
    assert m.home_result(Game(3, 4, "SO")) == pytest.approx(0.55)
    assert m.home_result(Game(2, 2, "T")) == 0.5


def test_shootout_is_one_goal_game(v1):
    # the NHL adds a goal for the shootout winner; a 5-2 "shootout" score must still count as one goal
    assert v1.goal_diff(Game(2, 5, "SO")) == 1
    assert v1.goal_diff(Game(2, 5, "REG")) == 3


def test_gd_monotone_and_capped(v1):
    vals = [v1.gd_steps(g) for g in range(0, 30)]
    assert all(b >= a for a, b in zip(vals, vals[1:]))
    assert vals[1] == v1.gd_one and vals[2] == v1.gd_two
    assert max(vals) == v1.gd_cap


def test_underdog_gains_more(v1):
    fav = v1.update(1450, 1600, Game(2, 3)).home_delta
    dog = v1.update(1600, 1450, Game(2, 3)).home_delta
    assert 0 < fav < dog


def test_ot_win_gains_less_than_regulation(v1):
    assert v1.update(1500, 1500, Game(2, 3, "OT")).home_delta < v1.update(1500, 1500, Game(2, 3)).home_delta


def test_playoff_k():
    m = V1(deep_merge(load_method_config("v1"), {"playoff_k": 2.0}))
    assert m.update(1500, 1500, Game(1, 2, playoff=True)).home_delta == \
        pytest.approx(2 * m.update(1500, 1500, Game(1, 2)).home_delta)


def test_season_regression(v1):
    r = v1.season_start(1700)
    assert r == pytest.approx(1700 - v1.offseason_regression * 200)
    assert v1.season_start(1500) == 1500


def test_deep_merge_dotted_and_nested():
    base = {"k": 1, "gd": {"cap": 3, "step": 0.1}}
    out = deep_merge(base, {"gd.cap": 2, "k": 5})
    assert out == {"k": 5, "gd": {"cap": 2, "step": 0.1}}
    assert base["gd"]["cap"] == 3  # not mutated


# --- v2: xG blend ---

def _xg(h, a, src="fxgf"):
    return {"xg": {f"home_{src}": h, f"away_{src}": a}}


def test_xg_blend_moves_rating_toward_shots():
    m = get_method("v2")
    g = Game(3, 2)                                   # home lost
    no_xg = m.update(1500, 1500, g).home_delta
    dominated = m.update(1500, 1500, g, _xg(4.0, 1.5)).home_delta
    outshot = m.update(1500, 1500, g, _xg(1.0, 4.0)).home_delta
    assert outshot < no_xg < 0                       # missing xG: result only
    assert dominated > no_xg                         # out-chanced the winner: loses less, or gains
    u = m.update(1580, 1420, g, _xg(4.0, 1.5))
    assert u.home_delta + u.away_delta == pytest.approx(0)


def test_xg_weight_zero_ignores_xg():
    m = get_method("v2", {"xg.weight": 0.0})
    g = Game(1, 4)
    assert not m.uses_xg and m.result_weight == 1.0
    assert m.update(1500, 1500, g, _xg(0.5, 5.0)).home_delta == pytest.approx(m.update(1500, 1500, g).home_delta)


def test_xg_result_forms():
    from nhl_elo.methods.v2 import poisson_win

    share = get_method("v2", {"xg.form": "share", "xg.exponent": 1.0})
    assert share.xg_result(3.0, 1.0) == pytest.approx(0.75)
    assert share.xg_result(0.0, 0.0) is None
    assert poisson_win(2.5, 2.5) == pytest.approx(0.5)
    assert 0.5 < poisson_win(3.0, 2.0) < 1
    with pytest.raises(ValueError):
        get_method("v2", {"xg.form": "nope"})


def test_load_game_xg(tmp_path):
    from nhl_elo.engine import load_game_xg

    p = tmp_path / "game_xg.csv"
    p.write_text("game_id,is_home,xgf,fxgf,xgf_5v5,fxgf_5v5\n1,True,3.0,2.8,2.0,1.9\n1,False,1.0,1.0,0.8,0.8\n")
    x = load_game_xg(p)
    assert x[1]["home_fxgf"] == 2.8 and x[1]["away_xgf"] == 1.0
    assert load_game_xg(tmp_path / "missing.csv") == {}


# --- v2: lineup-aware expectation ---

def test_lineup_shifts_expectation_only_in_lineup_era():
    m = get_method("v2")
    g = Game(2, 3)
    ctx_on = {"xg": None, "lineup": 0.5, "season": m.lineup_from}
    ctx_off = {"xg": None, "lineup": 0.5, "season": m.lineup_from - 10001}
    e0 = m.update(1500, 1500, g).home_expected
    e_on = m.update(1500, 1500, g, ctx_on).home_expected
    assert m.update(1500, 1500, g, ctx_off).home_expected == pytest.approx(e0)
    import math
    assert math.log(e_on / (1 - e_on)) - math.log(e0 / (1 - e0)) == pytest.approx(m.lineup_weight * 0.5)
    # a stronger lineup that wins as expected moves the team rating less
    assert m.update(1500, 1500, g, ctx_on).home_delta < m.update(1500, 1500, g).home_delta


def test_lineup_era_reset_and_k():
    m = get_method("v2", {"lineup.start_regression": 1.0, "season.offseason_regression": 0.0})
    assert m.season_start(1600, m.lineup_from) == pytest.approx(m.mean)
    assert m.season_start(1600, m.lineup_from + 10001) == pytest.approx(1600)
    off = get_method("v2", {"lineup.weight": 0.0})
    assert not off.uses_lineup and off.season_start(1600, off.lineup_from) == off.season_start(1600)


def test_old_v2_dev_name_still_works():
    # v2 was developed as "v2-dev"; old links and scripts keep working.
    assert get_method("v2-dev").name == "v2"


def test_delta_splits_into_result_and_xg():
    m = get_method("v2")
    ctx = {"xg": {"home_fxgf": 1.8, "away_fxgf": 3.1}, "season": 20262027}
    u = m.update(1500, 1500, Game(3, 4), ctx)   # home won 4-3 but was outchanced
    assert u.home_xg_delta < 0 < u.home_delta - u.home_xg_delta
    # exact size: K x w x (X - E), with K the lineup-era K
    x = m.xg_result(1.8, 3.1)
    assert u.home_xg_delta == pytest.approx(m.lineup_k * m.xg_weight * (x - u.home_expected))
    assert m.update(1500, 1500, Game(3, 4)).home_xg_delta is None
    result, xg = delta_parts(u.home_delta, u.home_xg_delta)
    assert round(result + xg, 1) == round(u.home_delta, 1)
    assert delta_parts(u.home_delta, None) == (None, None)


def test_win_pct_rounds_only_once():
    home, away = win_pct(0.365499282), win_pct(1 - 0.365499282)
    assert round(home) + round(away) == 100 and round(home) == 37


def test_previous_lineup_uses_each_teams_earlier_game(tmp_path):
    from nhl_elo.engine import load_game_prev_lineup
    p = tmp_path / "team_lineup_strength.csv"
    p.write_text("game_id,team,side,date,total\n1,10,h,2025-10-01,0.5\n1,20,a,2025-10-01,0.1\n"
                 "2,20,h,2025-10-03,0.9\n2,10,a,2025-10-03,0.2\n")
    d = load_game_prev_lineup(p)
    assert d[1] == pytest.approx(0.0)           # no earlier game: both count as average
    assert d[2] == pytest.approx(0.1 - 0.5)     # home (team 20) and away (team 10) as they dressed in game 1


def test_previous_lineup_score_only_for_lineup_seasons():
    import pandas as pd
    from nhl_elo.engine import previous_lineup_score
    d = pd.DataFrame({"e": [0.6] * 4, "e_pre": [float("nan")] * 4, "home_win": [1.0, 0.0, 1.0, 1.0]})
    assert previous_lineup_score(d) == {}
    s = previous_lineup_score(d.assign(e_pre=[0.7, 0.4, 0.3, float("nan")]))   # third pick wrong, fourth not scored
    assert s["pre_pick_pct"] == pytest.approx(2 / 3)
