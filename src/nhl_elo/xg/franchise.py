"""Every skater's totals with each franchise since 2010-11, for "Franchise leaders" on the team pages.

`build` writes output/players/franchise_skaters.csv from files already in output/players/, finished seasons only (the
site adds the running season from the nightly files). It runs at the end of `nhl xg history`, once a year.

    franchise, player_id, name, pos, first, last (seasons), gp, g, a, ixg
    off, net            5v5 Impact totals: each season's rating x his 5v5 hours with the franchise (xG above an
                        average skater); from 2011-12, seasons of 200+ 5v5 minutes. Blank without one.
    off_var, net_var    variance of those totals
    off_link, net_link  covariance of the total with the error of his `through` rating, so that the site can add
                        this season, whose rating starts from it (0 without such a rating)
    through             last season counted

A season split between teams is counted team by team: from the per-game files where they exist (2024-25 on), before
that from traded_seasons.csv (`traded_seasons`: game logs, and our own ixG of his shots in those games).
"""

from __future__ import annotations

import json
from collections import defaultdict

import numpy as np
import pandas as pd

from ..config import DATA_DIR
from . import rapm as R
from .export import FIRST_TABLE_SEASON, OUT
from .io import write_csv

FIRST_IMPACT = 20112012          # 2010-11 starts the rating chain without a prior; left out, as on the player pages
SPLIT_COLS = ["season", "player_id", "team", "gp", "g", "a", "toi", "ixg"]


def split_season(log: list[dict], game_x: dict[int, float]) -> dict[str, list[float]]:
    """One player's game log of a season -> team: [games, goals, assists, minutes, ixG]. game_x: his ixG by game."""
    out: dict[str, list[float]] = {}
    for g in log:
        m, s = (g.get("toi") or "0:00").split(":")[-2:]
        t = out.setdefault(g["teamAbbrev"], [0, 0, 0, 0.0, 0.0])
        t[0] += 1
        t[1] += g["goals"]
        t[2] += g["assists"]
        t[3] += int(m) + int(s) / 60
        t[4] += game_x.get(int(g["gameId"]), 0.0)
    return out


def traded_seasons(history: pd.DataFrame, shots: pd.DataFrame, download, workers: int = 3) -> pd.DataFrame:
    """The rows of `history` (career_history.csv) with more than one team, one row per team. `shots` has shooter,
    game_id, xg; `download` fetches a URL as JSON and must be safe to call from several threads."""
    from concurrent.futures import ThreadPoolExecutor

    todo = history[history["team"].str.contains("/", na=False)]
    game_x: dict[int, dict[int, float]] = defaultdict(dict)
    mine = shots[shots["shooter"].isin(set(todo["player_id"]))]
    for (pid, gid), x in mine.groupby(["shooter", "game_id"])["xg"].sum().items():
        game_x[int(pid)][int(gid)] = float(x)

    def one(r) -> list[tuple]:
        log = download(f"https://api-web.nhle.com/v1/player/{r.player_id}/game-log/{r.season}/2")["gameLog"]
        teams = split_season(log, game_x[int(r.player_id)])
        got = [sum(v[k] for v in teams.values()) for k in range(3)]
        if got != [r.gp, r.g, r.a]:
            print(f"  {r.player_id} {r.season}: game log {got}, season total {[r.gp, r.g, r.a]}", flush=True)
        return [(r.season, r.player_id, t, *v[:3], round(v[3], 1), round(v[4], 3)) for t, v in teams.items()]

    with ThreadPoolExecutor(workers) as ex:
        rows = [x for part in ex.map(one, todo.itertuples(index=False)) for x in part]
    return pd.DataFrame(rows, columns=SPLIT_COLS).sort_values(["season", "player_id", "team"])


def prior_variance(ratings: list[tuple[float, float]]) -> float:
    """Variance of a rating before its first minute, from (5v5 minutes, standard error) of a season's skaters:
    1/se² grows about in line with minutes, and its value at zero minutes is 1/prior variance."""
    m, se = np.array(ratings, float).T
    slope, at_zero = np.polyfit(m, 1 / se ** 2, 1)
    return float(1 / at_zero) if at_zero > 0 else float((se ** 2).max())


def total(seasons: list[tuple[int, float, float, float, float]], through: int) -> tuple[float, float, float]:
    """(season, rating, se, prior variance, hours) in order -> total, its variance, its link to the `through` rating.

    Each rating starts from PRIOR_SHRINK x the one before, so part of the last season's error carries over: a share
    (posterior / prior variance) of the prior stays in the new rating. Treating seasons as independent would make the
    range too narrow; treating their errors as the same, too wide."""
    value = var = link = 0.0
    before = None
    for s, x, se, prior, hours in seasons:
        carry = R.PRIOR_SHRINK * min(se ** 2 / prior, 1) * link if before == s - 10001 else 0.0
        value += x * hours
        var += 2 * hours * carry + (hours * se) ** 2
        link = carry + hours * se ** 2
        before = s
    return value, var, link if before == through else 0.0


def _stints(last: int) -> pd.DataFrame:
    """One row per skater, season and team, finished seasons: gp, g, a, ixg and `share` of his 5v5 time that season."""
    hist = pd.read_csv(OUT / "career_history.csv")
    split = pd.read_csv(OUT / "traded_seasons.csv")
    split["share"] = split["toi"] / split.groupby(["season", "player_id"])["toi"].transform("sum")
    done = pd.MultiIndex.from_frame(split[["season", "player_id"]])
    one = hist[~pd.MultiIndex.from_frame(hist[["season", "player_id"]]).isin(done)].assign(share=1.0)
    left = one[one["team"].str.contains("/", na=False)]
    if len(left):
        raise ValueError(f"traded_seasons.csv lacks {len(left)} split seasons, e.g. {left.iloc[0].to_dict()}")
    cols = ["season", "player_id", "team", "gp", "g", "a", "ixg", "share"]
    parts = [one[cols], split[cols]]
    for s in range(FIRST_TABLE_SEASON, last + 1, 10001):
        g = pd.concat([pd.read_csv(f, usecols=["player_id", "pos", "team", "toi", "toi_5v5", "g", "a", "ixg"])
                       for f in sorted(OUT.glob(f"games_{s}_*.csv"))])
        g = g[(g["pos"] != "G") & (g["toi"] > 0)]
        t = g.groupby(["player_id", "team"], as_index=False).agg(gp=("toi", "size"), g=("g", "sum"), a=("a", "sum"),
                                                                 ixg=("ixg", "sum"), five=("toi_5v5", "sum"))
        t["share"] = (t["five"] / t.groupby("player_id")["five"].transform("sum")).fillna(0)
        parts.append(t.assign(season=s)[cols])
    return pd.concat(parts, ignore_index=True)


def build() -> pd.DataFrame:
    impact, through = {}, 0
    for name in ("career.json", "career_d.json"):
        d = json.loads((OUT / name).read_text())
        through = d["through"]
        for pid, v in d["players"].items():
            for r in v.get("i", []):
                if r[0] >= FIRST_IMPACT:
                    impact[int(pid), r[0]] = {"min": r[4], "net": (r[2], r[3]), "off": (r[5], r[6])}
    prior = {(s, k): prior_variance([(v["min"], v[k][1]) for (_, y), v in impact.items() if y == s])
             for s in {y for _, y in impact} for k in ("net", "off")}

    st = _stints(through)
    teams = pd.read_csv(DATA_DIR / "teams.csv").drop_duplicates("tricode").set_index("tricode")["rating_franchise"]
    st["franchise"] = st["team"].map(teams)
    if st["franchise"].isna().any():
        raise ValueError(f"unknown teams {sorted(st.loc[st['franchise'].isna(), 'team'].unique())}")
    info = pd.read_csv(DATA_DIR / "players.csv").set_index("player_id")
    rated = defaultdict(list)
    for pid, s in sorted(impact):
        rated[pid].append(s)

    rows = []
    for (fr, pid), g in st.groupby(["franchise", "player_id"]):
        hours = {s: x * impact[pid, s]["min"] / 60 for s, x in g.groupby("season")["share"].sum().items() if (pid, s) in impact}
        vals = []
        for k in ("off", "net"):
            chain = [(s, *impact[pid, s][k], prior[s, k], hours.get(s, 0.0)) for s in rated.get(pid, [])]
            vals += [round(v, 4) for v in total(chain, through)] if hours else [None] * 3
        rows.append((int(fr), pid, info["name"].get(pid), info["position"].get(pid), g["season"].min(), g["season"].max(),
                     int(g["gp"].sum()), int(g["g"].sum()), int(g["a"].sum()), round(g["ixg"].sum(), 2), *vals, through))
    out = pd.DataFrame(rows, columns=["franchise", "player_id", "name", "pos", "first", "last", "gp", "g", "a", "ixg",
                                      "off", "off_var", "off_link", "net", "net_var", "net_link", "through"])
    write_csv(out, OUT / "franchise_skaters.csv")
    print(f"franchise_skaters.csv: {len(out)} rows through {through}")
    return out
