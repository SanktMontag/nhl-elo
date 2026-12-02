"""Horizon test (research script): how far ahead does 'the lineup we know today' beat a longer-run typical lineup?

For a game h days ahead, the information at the cutoff is each team's lineup in its last game dated <= game date - h.
Variants (team strength = that game's dressed-lineup total from lineup_variants_backtest.csv, valued at its own date):
  C_h   the last known lineup;   B_h  last-10-game mean;   M_h  last-30-game mean (slow typical);   mixes = lam*C_h + (1-lam)*M_h
Same ratings/ELO chain as lineup_backtest. Run:  python -m nhl_elo.horizon_backtest   (needs lineup_backtest output first)
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from .config import OUTPUT_DIR, load_settings
from .engine import load_games
from .lineup_backtest import chain_scores, load_logs, report, team_games
from .methods import get_method

HORIZONS = (1, 3, 7, 14)
LAMS = (0.0, 0.25, 0.5, 0.75, 1.0)


def main():
    settings = load_settings()
    method = get_method("v2")
    games = load_games()
    games = games[games["season"] >= settings.first_season]
    T = team_games(load_logs(), games)
    V = pd.read_csv(OUTPUT_DIR / "xg" / "lineup_variants_backtest.csv")[["game_id", "team", "A"]]
    T = T.merge(V, on=["game_id", "team"]).sort_values(["team", "date", "game_id"]).reset_index(drop=True)
    res = {}
    for h in HORIZONS:
        per = {}
        for team, g in T.groupby("team", sort=False):
            g = g.reset_index(drop=True)
            dates = g["date"].to_numpy()
            tot = g["A"].to_numpy()
            for i in range(len(g)):
                if g.at[i, "season"] < method.lineup_from:
                    continue
                k = np.searchsorted(dates, dates[i] - np.timedelta64(h, "D"), side="right")   # games dated <= d - h
                if k < 10:
                    continue
                c, b, m = tot[k - 1], tot[max(0, k - 10):k].mean(), tot[max(0, k - 30):k].mean()
                per[(g.at[i, "game_id"], team)] = (c, b, m, bool(g.at[i, "home_side"]))
        dv = {n: {} for n in ["C", "B", "M"] + [f"mix{int(l*100)}" for l in LAMS[1:-1]]}
        for (gid, team), (c, b, m, home) in per.items():
            s = 1 if home else -1
            vals = {"C": c, "B": b, "M": m}
            for l in LAMS[1:-1]:
                vals[f"mix{int(l*100)}"] = l * c + (1 - l) * m
            for n, v in vals.items():
                dv[n][gid] = dv[n].get(gid, 0.0) + s * v
        both = {gid for gid, _ in per if sum(1 for (g2, _) in per if g2 == gid) >= 0}
        counts = pd.Series([gid for gid, _ in per]).value_counts()
        ok = set(counts[counts == 2].index)
        dv = {n: {g: v for g, v in d.items() if g in ok} for n, d in dv.items()}
        S = chain_scores(games, method, dv, method.lineup_from).dropna(subset=list(dv))
        print(f"\n== horizon {h} day(s): {len(S)} games (change vs B_h) ==")
        print(report(S, list(dv), base="B").drop(columns=["pick%"]).to_string(index=False))


if __name__ == "__main__":
    main()
