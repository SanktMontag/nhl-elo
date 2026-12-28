"""What's behind a team's rating: offence, defence, special teams and goaltending, in goals per game against an average team.

Display only (the site's Teams page): ratings, win chances and simulations never read it. Each part starts from what the team
has done this season and last, pulled toward average as far as past seasons say it should be:

    part = (games × this season + A × last season) / (games + B)

A and B were fitted on 2010-11 to 2025-26 at 11 points of the season (5 to 66 games in), against what the team did in the games
AFTER that point; `SD` is how far a team's true level lands from the estimate, with game-to-game luck taken out. Refit with
research/team_parts/fit.py.

Expected goals are flurry-adjusted and scaled each season so that league goals equal league xG; empty-net goals are left out.
"""

from __future__ import annotations

import pandas as pd

# input: (A, B). A = weight of last season's average, in games. B = games of evidence at which it is pulled halfway.
WEIGHTS = {
    "xf5": (23.5, 39.6),    # 5v5 xG for
    "fin5": (43.2, 203.2),  # 5v5 goals above xG: mostly luck, so it counts for little
    "xa5": (23.2, 36.3),    # 5v5 xG against
    "xf_st": (45.9, 73.8),  # xG for outside 5v5 (mostly the power play)
    "xa_st": (37.1, 81.3),  # xG against outside 5v5 (mostly the penalty kill)
}
GOALIE = (4.37, 145.4)      # goals saved above xG per game; A multiplies the goalies' talent coming into the season
SD = {"offense": 0.123, "defense": 0.112, "special": 0.101, "goaltending": 0.133}  # goals per game
PARTS = list(SD)
COLUMNS = ["team", "season", "games", *PARTS, *(f"{p}_sd" for p in PARTS), "season_games"]


def team_averages(gx: pd.DataFrame) -> pd.DataFrame:
    """Per season and team (id): games, and each input per game against that season's league average. gx: game_xg.csv rows."""
    g = gx[gx["game_type"] == 2]
    tot = g.groupby("season")[["gf", "fxgf", "gf_5v5", "fxgf_5v5"]].transform("sum")
    k, k5 = tot["gf"] / tot["fxgf"], tot["gf_5v5"] / tot["fxgf_5v5"]
    xf5, xa5 = g["fxgf_5v5"] * k5, g["fxga_5v5"] * k5
    d = pd.DataFrame({"season": g["season"], "team": g["team"], "xf5": xf5, "xa5": xa5, "fin5": g["gf_5v5"] - xf5,
                      "xf_st": g["fxgf"] * k - xf5, "xa_st": g["fxga"] * k - xa5, "saved": g["fxga"] * k - g["ga"]})
    by = d.groupby(["season", "team"])
    avg = by.mean()
    avg = avg - avg.groupby("season").transform("mean")
    avg["games"] = by.size()
    return avg


def incoming_talent(starts: pd.DataFrame, talent: pd.Series) -> pd.Series:
    """Each team's goalies' talent before the season (goals saved per 100 xG), weighted by starts, against the league average.
    starts: team, goalie (one row per game started); talent: by goalie id, from last season. Newcomers count as average."""
    t = starts["goalie"].map(talent).fillna(0.0).groupby(starts["team"]).mean()
    return t - t.mean()


def team_parts(gx: pd.DataFrame, starts: pd.DataFrame, talent: pd.Series, season: int, season_games: float) -> pd.DataFrame:
    """One row per team with a game this season; no rows before the first game. `team` is the NHL team id."""
    avg = team_averages(gx[gx["season"].isin([season, season - 10001])])
    if not len(avg) or season not in avg.index.get_level_values("season"):
        return pd.DataFrame(columns=COLUMNS)
    now = avg.loc[season]
    old = avg.loc[season - 10001] if season - 10001 in avg.index.get_level_values("season") else now.iloc[:0]
    old = old.reindex(now.index).fillna(0.0)   # a team with no last season counts as average
    n = now["games"]
    est = {c: (n * now[c] + a * old[c]) / (n + b) for c, (a, b) in WEIGHTS.items()}
    goalies = incoming_talent(starts, talent).reindex(now.index).fillna(0.0)
    out = pd.DataFrame({
        "season": season, "games": n,
        "offense": est["xf5"] + est["fin5"], "defense": -est["xa5"], "special": est["xf_st"] - est["xa_st"],
        "goaltending": (n * now["saved"] + GOALIE[0] * goalies) / (n + GOALIE[1]),
    })
    out[PARTS] = out[PARTS] - out[PARTS].mean()   # 0 = the average team
    for p, sd in SD.items():
        out[f"{p}_sd"] = sd
    out["season_games"] = season_games
    return out.reset_index()[COLUMNS]
