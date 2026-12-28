"""What's behind the team ratings (Teams page): offence, defence, special teams, goaltending, in goals per game."""

import numpy as np
import pandas as pd
import pytest

from nhl_elo.xg import parts as P

NOW, LAST = 20262027, 20252026
NO_TALENT = pd.Series(dtype=float)


def _games(season, n, edge=0.0, game_type=2):
    """n games between teams 1 and 2 (3 and 4 play level); team 1 makes `edge` more 5v5 xG than team 2."""
    rows = []
    for i in range(n):
        for a, b, e in ((1, 2, edge), (2, 1, -edge), (3, 4, 0.0), (4, 3, 0.0)):
            f5, a5 = 2 + e / 2, 2 - e / 2
            rows.append({"game_id": season * 100 + i, "season": season, "game_type": game_type, "team": a, "opp": b, "gf": f5 + 1, "ga": a5 + 1,
                         "fxgf": f5 + 1, "fxga": a5 + 1, "gf_5v5": f5, "ga_5v5": a5, "fxgf_5v5": f5, "fxga_5v5": a5})
    return pd.DataFrame(rows)


def _parts(gx, starts=None, talent=NO_TALENT):
    starts = pd.DataFrame({"team": [1, 2, 3, 4], "goalie": [11, 12, 13, 14]}) if starts is None else starts
    return P.team_parts(gx, starts, talent, NOW, 84).set_index("team")


def test_formula_and_signs():
    out = _parts(pd.concat([_games(LAST, 82, 0.4), _games(NOW, 20, 1.0)]))
    a, b = P.WEIGHTS["xf5"]
    assert out.at[1, "offense"] == pytest.approx((20 * 0.5 + a * 0.2) / (20 + b))
    a, b = P.WEIGHTS["xa5"]
    assert out.at[1, "defense"] == pytest.approx((20 * 0.5 + a * 0.2) / (20 + b))   # allowing less is a plus
    assert out.at[2, "offense"] == pytest.approx(-out.at[1, "offense"])
    assert np.allclose(out[["special", "goaltending"]], 0)
    assert set(out["games"]) == {20} and set(out["season_games"]) == {84}


def test_more_games_count_for_more_and_playoffs_do_not_count():
    early, late = (_parts(_games(NOW, n, 1.0)).at[1, "offense"] for n in (5, 60))
    assert 0 < early < late < 0.5
    gx = _games(NOW, 20, 1.0)
    assert _parts(pd.concat([gx, _games(NOW, 7, -3.0, game_type=3)])).at[1, "offense"] == pytest.approx(_parts(gx).at[1, "offense"])


def test_goalies_bring_their_record_with_them():
    starts = pd.DataFrame({"team": [1, 1, 2, 3, 4], "goalie": [11, 99, 12, 13, 14]})   # 99 is new: counts as average
    out = _parts(_games(NOW, 10), starts, pd.Series({11: 8.0}))
    assert out.at[1, "goaltending"] == pytest.approx(P.GOALIE[0] * 3.0 / (10 + P.GOALIE[1]))   # 4 on average, 1 for the league
    assert out["goaltending"].sum() == pytest.approx(0)


def test_no_last_season_is_average_and_nothing_before_the_first_game():
    assert _parts(_games(NOW, 20)).loc[3, P.PARTS].abs().max() == pytest.approx(0)
    empty = P.team_parts(_games(LAST, 82), pd.DataFrame({"team": [], "goalie": []}), NO_TALENT, NOW, 84)
    assert empty.empty and list(empty.columns) == P.COLUMNS
