"""Goalie start prediction test (research script). Run: python -m nhl_elo.goalie_backtest

For each team-game, predict which goalie starts from information known before the game:
baselines (last starter, season share, last-10 share) vs a conditional-logit-style model with rest and back-to-back features.
Train on earlier seasons, test on later ones. Downstream: does weighting goalie strength by start probability help win prediction?
"""
from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

from .config import OUTPUT_DIR, load_settings
from .engine import load_games
from .lineup_backtest import Strength, load_logs, load_snapshots, team_games


def candidates(logs, T):
    gl = logs[logs["pos"] == "G"][["game_id", "team", "player_id", "toi"]]
    rows = []
    for team, g in T.groupby("team", sort=False):
        g = g.reset_index(drop=True)
        starters = list(g["goalie"])
        dates = list(g["date"])
        seasons = list(g["season"])
        for i in range(1, len(g)):
            prior = starters[max(0, i - 40):i]
            cands = [c for c in dict.fromkeys(prior[-20:]) if pd.notna(c)]
            if starters[i] not in cands and pd.notna(starters[i]):
                pass  # actual starter unseen: row still scored below as a miss
            b2b = int((dates[i] - dates[i - 1]).days <= 1)
            s_idx = [j for j in range(i) if seasons[j] == seasons[i]]
            for c in cands:
                last = int(starters[i - 1] == c)
                prev2 = int(i >= 2 and starters[i - 2] == c)
                in10 = starters[max(0, i - 10):i]
                n_s = len(s_idx)
                share_s = (sum(starters[j] == c for j in s_idx) / n_s) if n_s else np.nan
                share_10 = sum(x == c for x in in10) / max(1, len(in10))
                lastj = max([j for j in range(i) if starters[j] == c], default=None)
                rest = min((dates[i] - dates[lastj]).days, 10) if lastj is not None else 10
                rows.append(dict(game_id=g.at[i, "game_id"], team=team, season=seasons[i], cand=c, y=int(starters[i] == c),
                                 last=last, prev2=prev2, share_s=0.5 if np.isnan(share_s) else share_s, share_10=share_10,
                                 rest=rest, b2b=b2b, b2b_last=b2b * last, b2b_share=b2b * share_10, date=dates[i]))
    return pd.DataFrame(rows)


def norm(df, col):
    p = df[col].clip(lower=1e-6)
    return p / p.groupby(df["game_id"].astype(str) + df["team"]).transform("sum")


def metrics(df, col):
    df = df.copy()
    df["key"] = df["game_id"].astype(str) + df["team"]
    df["p"] = norm(df, col) if col != "p" else df["p"]
    top = df.loc[df.groupby("key")["p"].idxmax()]
    games = df.groupby("key")["y"].max()
    hit = games[games == 1].index
    ll = -np.log(df[(df["y"] == 1)].set_index("key")["p"].clip(1e-4)).mean()
    b2b = top[top["b2b"] == 1]
    return dict(games=len(games), covered=len(hit) / len(games), top1=top["y"].mean(), logloss=ll, b2b_games=len(b2b), b2b_top1=b2b["y"].mean())


def main():
    settings = load_settings()
    logs = load_logs()
    games = load_games()
    T = team_games(logs, games[games["season"] >= settings.first_season])
    C = candidates(logs, T)
    feats = ["last", "prev2", "share_s", "share_10", "rest", "b2b", "b2b_last", "b2b_share"]
    C["fit"] = 0.0
    for test_season in (20252026, 20262027):
        tr, te = C[C["season"] < test_season].copy(), C[C["season"] == test_season].copy()
        if tr.empty:
            continue
        m = LogisticRegression(C=1.0, max_iter=2000).fit(tr[feats], tr["y"])
        te["model"] = m.predict_proba(te[feats])[:, 1]
        te["last_s"] = te["last"] * 0.8 + 0.1
        te["share_s2"] = te["share_s"] + 0.02
        te["share_102"] = te["share_10"] + 0.02
        print(f"\n== test {test_season}: {te['game_id'].nunique()} games, trained on {len(tr)} candidate rows ==")
        res = {n: metrics(te, c) for n, c in [("last starter", "last_s"), ("season share", "share_s2"), ("last-10 share", "share_102"), ("model", "model")]}
        print(pd.DataFrame(res).T.round(3).to_string())
        print("coefficients:", dict(zip(feats, m.coef_[0].round(2))))
        te.to_csv(OUTPUT_DIR / "xg" / f"goalie_start_test_{test_season}.csv", index=False)


if __name__ == "__main__":
    main()


def downstream():
    """Win-prediction log loss with the goalie term = last goalie vs probability-weighted vs actual (skaters = last lineup, variant C)."""
    from .lineup_backtest import chain_scores, report
    from .methods import get_method
    settings = load_settings()
    method = get_method("v2")
    logs, games = load_logs(), load_games()
    games = games[games["season"] >= settings.first_season]
    xga = float(pd.read_csv(OUTPUT_DIR / "xg" / "game_xg.csv")["fxga"].mean())
    st = Strength(logs, load_snapshots(), xga)
    T = team_games(logs, games)
    P = pd.concat([pd.read_csv(OUTPUT_DIR / "xg" / f"goalie_start_test_{s}.csv") for s in (20252026, 20262027)])
    P["date"] = pd.to_datetime(P["date"])
    P["p"] = norm(P, "model")
    dv = {"last": {}, "prob": {}, "actual": {}}
    side = {}
    for team, g in T.groupby("team", sort=False):
        g = g.reset_index(drop=True)
        for i in range(1, len(g)):
            r = g.loc[i]
            if r["season"] < method.lineup_from:
                continue
            sk = st.total(g.at[i - 1, "skaters"], None, r["date"])
            pr = P[(P["game_id"] == r["game_id"]) & (P["team"] == team)]
            gp = sum(row.p * st.goalie(row.cand, r["date"]) for row in pr.itertuples()) if len(pr) else st.goalie(g.at[i - 1, "goalie"], r["date"])
            side[(r["game_id"], team)] = (sk + st.goalie(g.at[i - 1, "goalie"], r["date"]), sk + gp, sk + st.goalie(r["goalie"], r["date"]), bool(r["home_side"]))
    for (gid, team), (a, b, c, h) in side.items():
        for name, v in zip(("last", "prob", "actual"), (a, b, c)):
            dv[name].setdefault(gid, 0.0)
            dv[name][gid] += v if h else -v
    dv = {k: {g: v for g, v in d.items() if (g, T[T["game_id"] == g]["team"].iloc[0]) in side} for k, d in dv.items()}
    S = chain_scores(games, method, dv, method.lineup_from).dropna(subset=["last", "prob", "actual"])
    print("\n== downstream: skaters = last lineup, goalie term varies (vs 'last') ==")
    print(report(S, ["last", "prob", "actual"], base="last").to_string(index=False))


if __name__ == "__main__":
    downstream()
