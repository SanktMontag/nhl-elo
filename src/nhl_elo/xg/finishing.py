"""Shooting (finishing) talent: how many more goals a player scores than his shots' xG says.

    goals_s ~ Poisson(f × ixG_s)          per shooter and season s (empty-net shots left out)
    f       ~ Gamma(k, k)                  mean 1: an average finisher; variance 1/k

so the estimate after the seasons up to now is the posterior mean

    f = (k + Σ a_s × G_s) / (k + Σ a_s × ixG_s),      a_s = decay^(seasons ago)

k is how many expected goals of shots it takes before the player's own record counts as much as the
league average. The xG model already knows shot location, type, rebounds, rushes and the shooter's position,
so f is what is left: release, deception, picking corners — and luck, which k discounts.

Finishing goals above expected for a season = (f − 1) × that season's ixG.
"""

from __future__ import annotations

import math

import numpy as np
import pandas as pd

# Tuned 2026-11-28 on next-season goals (Poisson deviance), targets 2022-23 to 2025-26; see the README.
K = 50.0
DECAY = 0.8


def shooter_seasons(u: pd.DataFrame) -> pd.DataFrame:
    """Per shooter and season: unblocked attempts, goals and ixG (raw xG), empty-net shots excluded."""
    s = u.loc[(u["state"] != "EN") & u["shooter"].notna()]
    return (s.groupby(["shooter", "season"], observed=True)
             .agg(shots=("goal", "size"), g=("goal", "sum"), ixg=("xg", "sum"))
             .reset_index().rename(columns={"shooter": "player_id"}))


def estimate(ss: pd.DataFrame, through: int, k: float = K, decay: float = DECAY) -> pd.DataFrame:
    """Finishing multiplier per player from seasons <= through."""
    d = ss.loc[ss["season"] <= through].copy()
    d["age"] = through // 10000 - d["season"] // 10000
    d["a"] = decay ** d["age"]
    agg = d.assign(ag=d["a"] * d["g"], ax=d["a"] * d["ixg"]).groupby("player_id")[["ag", "ax", "g", "ixg", "shots"]].sum()
    agg["f"] = (k + agg["ag"]) / (k + agg["ax"])
    # posterior sd of f: Gamma(k + Σag, k + Σax)
    agg["f_sd"] = np.sqrt(k + agg["ag"]) / (k + agg["ax"])
    return agg.rename(columns={"g": "g_total", "ixg": "ixg_total", "shots": "shots_total"}).reset_index()


def poisson_deviance(g: np.ndarray, mu: np.ndarray) -> float:
    mu = np.maximum(mu, 1e-9)
    term = np.where(g > 0, g * np.log(np.maximum(g, 1e-12) / mu), 0.0)
    return float(2 * np.sum(term - (g - mu)))


def next_season_test(ss: pd.DataFrame, target: int, k: float, decay: float) -> tuple[float, float, int]:
    """Deviance of target-season goals predicted as f × ixG (f from earlier seasons) vs ixG alone."""
    prev = max(s for s in ss["season"].unique() if s < target)
    f = estimate(ss, prev, k, decay).set_index("player_id")["f"]
    t = ss.loc[ss["season"] == target]
    mu = t["ixg"].to_numpy() * t["player_id"].map(f).fillna(1.0).to_numpy()
    return poisson_deviance(t["g"].to_numpy(), mu), poisson_deviance(t["g"].to_numpy(), t["ixg"].to_numpy()), len(t)


def nb_loglik(g: np.ndarray, x: np.ndarray, k: float) -> float:
    """Marginal log-likelihood of one season per player under the Gamma-Poisson model (for reference)."""
    lg = np.vectorize(math.lgamma)
    return float(np.sum(lg(g + k) - lg(k) - lg(g + 1) + k * np.log(k / (k + x)) + g * np.log(x / (k + x))))
