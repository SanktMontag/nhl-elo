"""upcoming_leverage: what each side's playoff odds are after a win or a loss in a coming game."""

from nhl_elo import simulate as S


def _run():
    sim = S.Simulator()
    season = 20252026
    st = sim.state(season, as_of="2026-01-05")          # a finished season, seen from mid-way
    table = S.simulate(st, sim.method, sim.rates, sims=2000, seed=1, playoffs=sim.settings.playoffs).table
    lev = S.upcoming_leverage(st, sim.method, sim.rates, table, sims=4000, seed=1, playoffs=sim.settings.playoffs)
    return st, table, lev


def test_week_of_games_with_published_now():
    st, table, lev = _run()
    assert list(lev.columns) == S.LEVERAGE_COLUMNS
    week = st.remaining[st.remaining["date"] < "2026-01-12"]
    assert list(lev["game_id"]) == list(week["game_id"])
    published = table.set_index("Abbrev")["Playoffs"]
    for side in ("away", "home"):
        assert (abs(lev[f"{side}_now"] - lev[side].map(published)) < 1e-4).all()
        assert lev[[f"{side}_win", f"{side}_lose"]].stack().between(0, 1).all()
        # winning can't hurt on average (a little simulation noise is allowed for teams near 0% or 100%)
        assert (lev[f"{side}_win"] - lev[f"{side}_lose"]).min() > -0.03
        assert (lev[f"{side}_win"] - lev[f"{side}_lose"]).mean() > 0.01
