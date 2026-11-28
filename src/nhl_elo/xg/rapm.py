"""Adjusted 5v5 player xG ratings: regularized adjusted plus-minus (RAPM) on expected goals.

Raw on-ice numbers credit a player with everything that happens while he is on the ice, so they also
measure his linemates, the opponents he faces, where his shifts start and the score. RAPM separates them.

1. STINTS. A stint is a stretch of 5v5 play (5 skaters + a goalie each side, from the shift charts) with
   no change of personnel, score or faceoff. Each stint gives two rows, one per team on offense:

       y = flurry-adjusted xG per 60 by the offense,   weight = stint seconds

2. MODEL.   y = μ + Σ off_i (offense skaters) + Σ def_j (defense skaters) + context
   context: offense at home; offense score state (trailing 2+, trailing 1, leading 1, leading 2+; tied = 0);
   offense zone start of the stint (offensive / defensive-zone faceoff; neutral or on the fly = 0).
   def_j > 0 means the defender ALLOWS more; ratings below flip it so that higher is better everywhere.

3. RIDGE WITH A PRIOR. Minimize Σ w (y − Xβ)² + λ Σ_players (β − β₀)², context unpenalized.
   β₀ is the player's estimate from the season before (0 for a player new to the data), so each season
   starts from what we knew and the new games move it ("daisy-chained" priors, as Evolving-Hockey do).

Ratings are xG per 60 minutes of 5v5 relative to an average skater: off_xgf60 (+ = creates more),
def_xga60 (+ = allows less), net = both. × 5v5 TOI / 60 gives xG above average.
"""

from __future__ import annotations

import numpy as np
import pandas as pd
import scipy.sparse as sp

CONTEXT = ["home", "trail2", "trail1", "lead1", "lead2", "oz_start", "dz_start"]


# ---------------------------------------------------------------- stints

EV = frozenset({(5, 5)})
PP = frozenset({(5, 4), (4, 5)})


def game_stints(pbp: dict, shifts: pd.DataFrame, shots: pd.DataFrame, strengths=EV) -> pd.DataFrame:
    """Stints of one game at the given (home skaters, away skaters) strengths, both goalies in.
    shots: scored unblocked shots of the game (t, team, xg_flurry, goal)."""
    if shifts.empty:
        return pd.DataFrame()
    home, away = pbp["homeTeam"]["id"], pbp["awayTeam"]["id"]
    pos = {r["playerId"]: r.get("positionCode") for r in pbp.get("rosterSpots", [])}
    goalies = {p for p, c in pos.items() if c == "G"}
    plays = pbp.get("plays", [])

    def t_of(p):
        m, s = p.get("timeInPeriod", "00:00").split(":")
        return (p["periodDescriptor"]["number"] - 1) * 1200 + int(m) * 60 + int(s)

    goals = sorted((t_of(p), (p.get("details") or {}).get("eventOwnerTeamId")) for p in plays
                   if p["typeDescKey"] == "goal" and p["periodDescriptor"].get("periodType") != "SO")
    faceoffs = {}
    for p in plays:
        if p["typeDescKey"] == "faceoff":
            d = p.get("details") or {}
            z, owner = d.get("zoneCode"), d.get("eventOwnerTeamId")
            if z in ("O", "D") and owner in (home, away):
                faceoffs[t_of(p)] = z if owner == home else ("D" if z == "O" else "O")   # home's view
            else:
                faceoffs.setdefault(t_of(p), "N")

    sh = shifts[(shifts["end"] > shifts["start"]) & shifts["team"].isin([home, away])]
    bounds = np.unique(np.concatenate([sh["start"], sh["end"], [g[0] for g in goals], list(faceoffs)]).astype(int))
    starts = {}
    ends = {}
    for r in sh.itertuples(index=False):
        starts.setdefault(r.start, []).append((r.player_id, r.team))
        ends.setdefault(r.end, []).append((r.player_id, r.team))

    on = {home: set(), away: set()}
    gi, hs, as_ = 0, 0, 0
    rows = []
    for k in range(len(bounds) - 1):
        a, b = int(bounds[k]), int(bounds[k + 1])
        for pid, tm in ends.get(a, ()):
            on[tm].discard(pid)
        for pid, tm in starts.get(a, ()):
            on[tm].add(pid)
        while gi < len(goals) and goals[gi][0] <= a:
            if goals[gi][1] == home:
                hs += 1
            elif goals[gi][1] == away:
                as_ += 1
            gi += 1
        hsk = sorted(p for p in on[home] if p not in goalies)
        ask = sorted(p for p in on[away] if p not in goalies)
        hg = any(p in goalies for p in on[home])
        ag = any(p in goalies for p in on[away])
        if (len(hsk), len(ask)) in strengths and hg and ag:
            rows.append((a, b, tuple(hsk), tuple(ask), len(hsk), len(ask), hs - as_, faceoffs.get(a)))
    if not rows:
        return pd.DataFrame()
    st = pd.DataFrame(rows, columns=["a", "b", "home_sk", "away_sk", "home_n", "away_n", "home_lead", "home_zone"])
    st["dur"] = st["b"] - st["a"]

    # shots at time t belong to the stint with a < t <= b
    for side, tm in (("h", home), ("a", away)):
        st[f"xg_{side}"] = 0.0
        st[f"g_{side}"] = 0
    if len(shots):
        idx = np.searchsorted(st["b"].to_numpy(), shots["t"].to_numpy(), side="left")
        ok = idx < len(st)
        ok[ok] &= st["a"].to_numpy()[idx[ok]] < shots["t"].to_numpy()[ok]
        s = shots.loc[ok].assign(stint=idx[ok])
        for side, tm in (("h", home), ("a", away)):
            m = s[s["team"] == tm].groupby("stint").agg(xg=("xg_flurry", "sum"), g=("goal", "sum"))
            st.loc[m.index, f"xg_{side}"] = m["xg"].to_numpy()
            st.loc[m.index, f"g_{side}"] = m["g"].to_numpy()
    st.insert(0, "game_id", pbp["id"])
    st.insert(1, "season", pbp["season"])
    st["home"], st["away"] = home, away
    return st


def design_rows(st: pd.DataFrame, powerplay: bool = False) -> pd.DataFrame:
    """Regression rows. Even strength: two per stint (home on offense, away on offense).
    powerplay=True: one per stint, the team with the extra skater on offense (PP offense vs PK defense)."""
    out = []
    for side in ("h", "a"):
        is_home = side == "h"
        if powerplay:
            st_all, st = st, st[(st["home_n"] > st["away_n"]) == is_home]
        lead = st["home_lead"] if is_home else -st["home_lead"]
        zone = st["home_zone"] if is_home else st["home_zone"].map({"O": "D", "D": "O", "N": "N"})
        out.append(pd.DataFrame({
            "game_id": st["game_id"].to_numpy(), "season": st["season"].to_numpy(),
            "off": (st["home_sk"] if is_home else st["away_sk"]).to_numpy(),
            "def": (st["away_sk"] if is_home else st["home_sk"]).to_numpy(),
            "off_team": (st["home"] if is_home else st["away"]).to_numpy(),
            "def_team": (st["away"] if is_home else st["home"]).to_numpy(),
            "home": float(is_home),
            "trail2": (lead <= -2).astype(float).to_numpy(), "trail1": (lead == -1).astype(float).to_numpy(),
            "lead1": (lead == 1).astype(float).to_numpy(), "lead2": (lead >= 2).astype(float).to_numpy(),
            "oz_start": (zone == "O").astype(float).to_numpy(), "dz_start": (zone == "D").astype(float).to_numpy(),
            "xg": (st[f"xg_{side}"]).to_numpy(), "g": st[f"g_{side}"].to_numpy(), "w": st["dur"].to_numpy().astype(float),
        }))
        if powerplay:
            st = st_all
    d = pd.concat(out, ignore_index=True)
    d["y"] = d["xg"] * 3600 / d["w"]
    return d


# ---------------------------------------------------------------- fit

def player_index(rows: pd.DataFrame) -> list[int]:
    return sorted(set(np.array(rows["off"].tolist()).ravel().tolist())
                  | set(np.array(rows["def"].tolist()).ravel().tolist()))


def build_x(rows: pd.DataFrame, players: list[int]) -> sp.csr_matrix:
    """Columns: intercept, CONTEXT, off_<player> (P), def_<player> (P)."""
    pl = np.asarray(players)
    k0 = 1 + len(CONTEXT)
    P = len(players)
    n = len(rows)
    rr, cc, vals = [], [], []
    for j, side in enumerate(("off", "def")):
        m = np.array(rows[side].tolist(), dtype=np.int64).reshape(n, -1)       # n × 5
        pos = np.searchsorted(pl, m).clip(max=P - 1)
        known = pl[pos] == m
        r = np.broadcast_to(np.arange(n)[:, None], m.shape)
        rr.append(r[known]); cc.append(k0 + j * P + pos[known]); vals.append(np.ones(known.sum()))
    ctx = np.column_stack([np.ones(n), rows[CONTEXT].to_numpy()])
    nz = np.nonzero(ctx)
    rr.append(nz[0]); cc.append(nz[1]); vals.append(ctx[nz])
    return sp.csr_matrix((np.concatenate(vals), (np.concatenate(rr), np.concatenate(cc))), shape=(n, k0 + 2 * P))


def fit_ridge(rows: pd.DataFrame, lam: float, players: list[int] | None = None,
              prior: dict[int, tuple[float, float]] | None = None) -> dict:
    """Weighted ridge toward prior. prior: player -> (off, def) on the model's scale (def + = allows more)."""
    players = players or player_index(rows)
    X = build_x(rows, players)
    w = rows["w"].to_numpy()
    y = rows["y"].to_numpy()
    k0 = 1 + len(CONTEXT)
    P = len(players)
    b0 = np.zeros(k0 + 2 * P)
    if prior:
        for i, p in enumerate(players):
            if p in prior:
                b0[k0 + i], b0[k0 + P + i] = prior[p]
    XtW = X.T.multiply(w).tocsr()
    A = (XtW @ X).toarray()
    pen = np.r_[np.full(k0, 1e-6), np.full(2 * P, lam)]
    A[np.diag_indices_from(A)] += pen
    rhs = XtW @ y + pen * b0
    Ainv = np.linalg.inv(A)
    beta = Ainv @ rhs
    toi = np.asarray(X[:, k0:k0 + P].T @ w).ravel() / 60     # minutes on offense (5v5: = on ice)
    toi_def = np.asarray(X[:, k0 + P:].T @ w).ravel() / 60
    # Bayesian ridge: y ~ N(Xβ, σ²/w) with prior β ~ N(β₀, σ²/λ) gives cov(β) = σ² A⁻¹
    resid = y - X @ beta
    sigma2 = float(np.sum(w * resid ** 2) / len(y))
    io, idf = k0 + np.arange(P), k0 + P + np.arange(P)
    se_net = np.sqrt(sigma2 * (Ainv[io, io] + Ainv[idf, idf] + 2 * Ainv[io, idf]))
    return {"beta": beta, "players": players, "k0": k0, "toi": toi, "toi_def": toi_def, "lam": lam,
            "se_net": se_net, "se_off": np.sqrt(sigma2 * Ainv[io, io]), "se_def": np.sqrt(sigma2 * Ainv[idf, idf])}


def predict(fit: dict, rows: pd.DataFrame) -> np.ndarray:
    """Predictions for rows; players not in the fit count as average (0)."""
    X = build_x(rows, fit["players"])
    return X @ fit["beta"]


def ratings(fit: dict) -> pd.DataFrame:
    k0, P, b = fit["k0"], len(fit["players"]), fit["beta"]
    off, dfn = b[k0:k0 + P], b[k0 + P:]
    r = pd.DataFrame({"player_id": fit["players"], "toi_5v5": fit["toi"], "toi_def": fit.get("toi_def"),
                      "off_xgf60": off, "def_xga60": -dfn})
    r["net_xg60"] = r["off_xgf60"] + r["def_xga60"]
    if "se_net" in fit:
        r["net_se"] = fit["se_net"]
        r["off_se"], r["def_se"] = fit["se_off"], fit["se_def"]
    r["net_xg"] = r["net_xg60"] * r["toi_5v5"] / 60
    return r


def context_effects(fit: dict) -> dict[str, float]:
    return dict(zip(["intercept", *CONTEXT], fit["beta"][:fit["k0"]].round(4)))


def as_prior(fit: dict, shrink: float = 1.0) -> dict[int, tuple[float, float]]:
    k0, P, b = fit["k0"], len(fit["players"]), fit["beta"]
    return {p: (shrink * b[k0 + i], shrink * b[k0 + P + i]) for i, p in enumerate(fit["players"])}


def wmse(rows: pd.DataFrame, pred: np.ndarray) -> float:
    w = rows["w"].to_numpy()
    return float(np.sum(w * (rows["y"].to_numpy() - pred) ** 2) / w.sum())


# ---------------------------------------------------------------- pipeline

# Tuned 2026-11-28 by 5-fold game CV on 2024-25 / 2025-26 regular-season stints (weighted MSE of xG/60):
#   first season, no prior: λ 10k 123.419 · 20k 123.383 · 30k 123.373 · 50k 123.374 · 100k 123.400
#   with prior (2025-26):   λ 40k: shrink 0 127.653 · 0.5 127.635 · 0.75 127.633 · 1.0 127.636
#                           λ 80k: shrink 0 127.665 · 0.5 127.632 · 0.75 127.628 · 1.0 127.632;  λ 120k 0.75: 127.634
LAMBDA_FIRST = 30_000
LAMBDA_PRIOR = 80_000
PRIOR_SHRINK = 0.75
# 5v4 power play (PP offense vs PK defense), same CV:
#   first season: λ 3k 160.139 · 10k 159.656 · 15k 159.623 · 20k 159.629 · 30k 159.670 · 100k 159.929
#   with prior:   λ 15k: shrink 0 195.895 · 0.5 195.796 · 0.75 195.773 · 1.0 195.769 · 1.25 195.783
#                 λ 8k 1.0: 195.884;  λ 30k 1.0: 195.818;  λ 60k 1.0: 195.953
LAMBDA_PP = 15_000
PRIOR_SHRINK_PP = 1.0


def season_stints(season: int, shots_u: pd.DataFrame, game_type: int = 2, strengths=EV) -> pd.DataFrame:
    """Stints for every final game of a season that has a shift chart (cached by player.load_shifts)."""
    from .pbp import final_games, load_pbp
    from .player import SHIFTS_DIR, load_shifts

    g = final_games(season)
    g = g[(g["season"] == season) & (g["game_type"] == game_type)]
    by_game = {k: v for k, v in shots_u[shots_u["season"] == season].groupby("game_id")}
    empty = pd.DataFrame(columns=["t", "team", "xg_flurry", "goal"])
    out = []
    for gid in g["game_id"].astype(int):
        if not (SHIFTS_DIR / f"{gid}.json.gz").exists():
            continue
        st = game_stints(load_pbp(gid, season), load_shifts(gid), by_game.get(gid, empty), strengths)
        if len(st):
            out.append(st)
    return pd.concat(out, ignore_index=True) if out else pd.DataFrame()


def fit_chain(rows: pd.DataFrame, seasons: list[int], lam_first: float = LAMBDA_FIRST,
              lam_prior: float = LAMBDA_PRIOR, shrink: float = PRIOR_SHRINK) -> dict[int, dict]:
    """One fit per season, each with the previous season's estimates (× shrink) as its prior."""
    fits, prior = {}, None
    for s in seasons:
        r = rows[rows["season"] == s]
        fits[s] = fit_ridge(r, lam_first if prior is None else lam_prior, prior=prior)
        prior = as_prior(fits[s], shrink)
    return fits
