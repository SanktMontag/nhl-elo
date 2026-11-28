"""Goaltending talent: goals allowed per expected goal faced, shrunk toward average.

    GA_s ~ Poisson(q × xGA_s)        per goalie and season (unblocked shots on him; empty net excluded)
    q    ~ Gamma(k, k)                mean 1 = an average goalie; q < 1 saves more than expected

    q = (k + Σ a_s × GA_s) / (k + Σ a_s × xGA_s),   a_s = decay^(seasons ago)       (finishing.estimate)

Talent, per 100 expected goals faced: (1 − q) × 100. For a season, expected goals saved above average at
this workload = (1 − q) × xGA. Raw GSAx (xGA − GA) is what actually happened, luck included.

Shooter-adjusted xGA: each shot's xG × its shooter's finishing multiplier (finishing.py, estimated from
seasons before the one being rated, so a goalie's own games don't feed it). A goalie who faces the
league's best finishers then isn't blamed for them.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from .finishing import estimate

K = 500.0
DECAY = 1.0


def goalie_seasons(u: pd.DataFrame, shooter_f: dict[int, pd.Series] | None = None) -> pd.DataFrame:
    """Per goalie and season: unblocked shots faced, GA, xGA and (with shooter_f) shooter-adjusted xGA.

    Columns are named as finishing.estimate expects: g = goals allowed, ixg = xG faced (adjusted if given).
    shooter_f: season -> finishing multiplier per shooter to apply to that season's shots."""
    s = u.loc[(u["state"] != "EN") & u["goalie"].notna()].copy()
    s["xg_adj"] = s["xg"]
    if shooter_f:
        for season, f in shooter_f.items():
            m = s["season"] == season
            adj = s.loc[m, "xg"] * s.loc[m, "shooter"].map(f).fillna(1.0)
            # keep the season's total xG: good finishers shoot more, so unscaled it would run ~1-3% high
            s.loc[m, "xg_adj"] = adj * s.loc[m, "xg"].sum() / adj.sum()
    out = (s.groupby(["goalie", "season"], observed=True)
            .agg(shots=("goal", "size"), g=("goal", "sum"), xga_raw=("xg", "sum"), ixg=("xg_adj", "sum"))
            .reset_index().rename(columns={"goalie": "player_id"}))
    out["player_id"] = out["player_id"].astype(int)
    return out


def shooter_multipliers(shooters: pd.DataFrame, seasons: list[int]) -> dict[int, pd.Series]:
    """For each season, shooters' finishing multipliers from the seasons before it only."""
    out = {}
    for s in seasons:
        prev = [x for x in shooters["season"].unique() if x < s]
        if prev:
            out[s] = estimate(shooters, max(prev)).set_index("player_id")["f"]
    return out


# ---------------------------------------------------------------- goalie + team

def goalie_team_seasons(u: pd.DataFrame) -> pd.DataFrame:
    """GA and xGA per goalie, team (franchise faced by the shooters' opponent = the goalie's team) and season."""
    s = u.loc[(u["state"] != "EN") & u["goalie"].notna()]
    out = (s.groupby(["goalie", "opp", "season"], observed=True)
            .agg(shots=("goal", "size"), g=("goal", "sum"), ixg=("xg", "sum")).reset_index()
            .rename(columns={"goalie": "player_id", "opp": "team"}))
    out["player_id"] = out["player_id"].astype(int)
    return out


def fit_joint(gts: pd.DataFrame, through: int, lam_g: float, lam_t: float, decay: float = 1.0) -> dict:
    """Poisson ridge: GA ~ Poisson(xGA × exp(γ_goalie + τ_team)), seasons <= through weighted
    decay^(seasons ago), penalties ½·λ_g·γ² + ½·λ_t·τ². Newton's method. γ, τ on the log scale
    (exp(γ) ≈ goals allowed per expected goal vs average)."""
    d = gts.loc[gts["season"] <= through]
    w = decay ** (through // 10000 - d["season"] // 10000).to_numpy()
    goalies = np.sort(d["player_id"].unique())
    teams = np.sort(d["team"].unique())
    G, T = len(goalies), len(teams)
    gi = np.searchsorted(goalies, d["player_id"].to_numpy())
    ti = G + np.searchsorted(teams, d["team"].to_numpy())
    y, x = d["g"].to_numpy(float), d["ixg"].to_numpy(float)
    beta = np.zeros(G + T)
    pen = np.r_[np.full(G, float(lam_g)), np.full(T, float(lam_t))]
    for _ in range(50):
        mu = x * np.exp(beta[gi] + beta[ti])
        r, h = w * (mu - y), w * mu
        grad = pen * beta
        np.add.at(grad, gi, r)
        np.add.at(grad, ti, r)
        H = np.diag(pen)
        for a_, b_ in ((gi, gi), (ti, ti), (gi, ti), (ti, gi)):
            np.add.at(H, (a_, b_), h)
        step = np.linalg.solve(H, grad)
        beta -= step
        if np.abs(step).max() < 1e-9:
            break
    cov = np.linalg.inv(H)
    return {"gamma": pd.Series(beta[:G], goalies), "tau": pd.Series(beta[G:], teams),
            "se_gamma": pd.Series(np.sqrt(np.diag(cov)[:G]), goalies)}
