"""Refits the weights and ranges in src/nhl_elo/xg/parts.py. Run from the repo root: python research/team_parts/fit.py

At several points of every past season: what a team had done so far (and last season) against what it did in the rest of the
season. Prints A and B per input, then tests with each season left out: correlation of the four parts' sum with later goal
difference (beside goal difference so far), and how often the later result lands in the 90% range.
"""

from pathlib import Path

import numpy as np
import pandas as pd
from scipy.optimize import least_squares

from nhl_elo.xg.parts import SD

ROOT = Path(__file__).resolve().parents[2]
CUTS = [5, 10, 15, 20, 25, 30, 36, 42, 50, 58, 66]
MIN_LATER = 12
# part: ([(so far, last season, sign), ...], what it should predict)
MODELS = {"off": ([("xf5", "p_xf5"), ("fin5", "p_fin5")], "gf5"), "dfn": ([("xa5", "p_xa5")], "xa5"),
          "stf": ([("xf_st", "p_xf_st")], "xf_st"), "sta": ([("xa_st", "p_xa_st")], "xa_st"), "gk": ([("saved", "talent")], "saved")}


def games() -> pd.DataFrame:
    g = pd.read_csv(ROOT / "output/xg/game_xg.csv")
    g = g[g["game_type"] == 2].merge(pd.read_csv(ROOT / "data/games.csv", usecols=["game_id", "date"], low_memory=False), on="game_id")
    g = g.sort_values(["season", "team", "date", "game_id"])
    s = g.groupby("season")
    k, k5 = s["gf"].transform("sum") / s["fxgf"].transform("sum"), s["gf_5v5"].transform("sum") / s["fxgf_5v5"].transform("sum")
    g["xf5"], g["xa5"] = g["fxgf_5v5"] * k5, g["fxga_5v5"] * k5
    g["fin5"], g["gf5"] = g["gf_5v5"] - g["xf5"], g["gf_5v5"]
    g["xf_st"], g["xa_st"], g["saved"] = g["fxgf"] * k - g["xf5"], g["fxga"] * k - g["xa5"], g["fxga"] * k - g["ga"]
    g["gd"], g["st"] = g["gf"] - g["ga"], g["xf_st"] - g["xa_st"]
    g["n"] = g.groupby(["season", "team"]).cumcount() + 1
    g["N"] = g.groupby(["season", "team"])["n"].transform("max")
    return g


COLS = ["xf5", "xa5", "fin5", "xf_st", "xa_st", "saved", "gd", "gf5", "st"]


def centred(g: pd.DataFrame) -> pd.DataFrame:
    a = g.groupby(["season", "team"])[COLS].mean()
    return a - a.groupby("season").transform("mean")


def talent() -> pd.Series:
    """Goalies' talent going into each season, weighted by the games they then played for the team."""
    h = pd.read_csv(ROOT / "output/players/goalie_history.csv")
    ids = pd.read_csv(ROOT / "data/teams.csv").drop_duplicates("tricode", keep="last").set_index("tricode")["team_id"]
    before = h[["season", "player_id", "talent"]].drop_duplicates(["season", "player_id"]).assign(season=lambda d: d["season"] + 10001)
    x = h.drop(columns="talent").merge(before, on=["season", "player_id"], how="left").assign(team=lambda d: d["team"].map(ids))
    x["w"] = x["talent"].fillna(0) * x["gp"]
    s = x.groupby(["season", "team"])[["w", "gp"]].sum()
    t = s["w"] / s["gp"]
    return (t - t.groupby("season").transform("mean")).rename("talent")


def dataset(g: pd.DataFrame) -> pd.DataFrame:
    last = centred(g).reset_index().assign(season=lambda d: d["season"] + 10001).set_index(["season", "team"]).add_prefix("p_")
    past = g[(g["season"] < g["season"].max()) & (g["season"] > g["season"].min())]
    rows = []
    for n in CUTS:
        h = past[past["N"] >= n + MIN_LATER]
        later = (h.groupby(["season", "team"])["N"].first() - n).rename("m")
        rows.append(centred(h[h["n"] <= n]).join(last).join(centred(h[h["n"] > n]).add_prefix("r_")).join(later).assign(n=n))
    return pd.concat(rows).join(talent()).fillna(0).reset_index()


def predict(d, inputs, th):
    return sum((d["n"] * d[c] + th[2 * i] * d[p]) / (d["n"] + np.exp(th[2 * i + 1])) for i, (c, p) in enumerate(inputs))


def fit(d, part, var):
    inputs, target = MODELS[part]
    w = np.sqrt(d["m"] / (d["m"] + var[target] / 0.03))   # a short rest-of-season says less
    return least_squares(lambda th: w * (d[f"r_{target}"] - predict(d, inputs, th)), [10, 4] * len(inputs)).x


if __name__ == "__main__":
    g = games()
    var = g.groupby(["season", "team"])[COLS].var().mean()
    D = dataset(g)
    for part in MODELS:
        th = fit(D, part, var)
        print(part, [(c, f"A {th[2 * i]:.2f}", f"B {np.exp(th[2 * i + 1]):.1f}") for i, (c, _) in enumerate(MODELS[part][0])])
    O = D.copy()
    for part in MODELS:
        for s in D["season"].unique():
            out = D["season"] == s
            O.loc[out, part] = predict(D[out], MODELS[part][0], fit(D[~out], part, var))
    O["total"] = O["off"] - O["dfn"] + O["stf"] - O["sta"] + O["gk"]
    O["sp"] = O["stf"] - O["sta"]
    for n, d in O.groupby("n"):
        print(f"after {n:2d} games: r with later goal difference {d['total'].corr(d['r_gd']):.3f}, goal difference so far {d['gd'].corr(d['r_gd']):.3f}")
    for part, target, key in (("off", "gf5", "offense"), ("dfn", "xa5", "defense"), ("sp", "st", "special"), ("gk", "saved", "goaltending")):
        err, noise = O[f"r_{target}"] - O[part], var[target] / O["m"]
        mid = O["n"].between(15, 50)
        sd = max((err[mid] ** 2).mean() - noise[mid].mean(), 0) ** 0.5
        print(f"{key}: SD {sd:.3f}; inside the 90% range with parts.py's SD {(err.abs() < 1.645 * (SD[key] ** 2 + noise) ** 0.5).mean():.3f}")
