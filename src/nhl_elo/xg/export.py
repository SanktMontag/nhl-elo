"""`nhl xg export`: player numbers for the website, written to output/players/.

Runs after `nhl xg lineups`, from what that step cached: the scored shots per season, the shift charts and the
rating snapshots (data/cache/xg/lineup_state.pkl). It downloads only box scores (names, positions, TOI) for
games it hasn't seen.

    skaters_<season>.csv    regular-season totals per skater: TOI, individual (iFF, iSOG, G, ixG), on-ice xG and
                            goals (all situations and 5v5), relative 5v5 xGF%, per-60 rates; gp_shifts = games with
                            a shift chart (on-ice numbers cover only those)
    goalies_<season>.csv    regular-season totals per goalie: unblocked shots faced, GA, xGA, GSAx
    ratings.csv             current adjusted ratings per skater dressed and goalie who played this season, with
                            standard errors and the minutes behind them: 5v5 offence/defence (RAPM), PP and PK,
                            finishing, goaltending
    ratings_history.csv     the same ratings at every 14-day snapshot since 2022-23 (5v5/PP/PK from 2025-26),
                            each fitted only on games before its date
    meta.json               as-of date, last game, seasons, row counts

Sign convention: higher is better (ev_def / pk = fewer xG allowed per 60; fin > 1 = scores more than the shots' xG;
gk_saved_per100 = (1 − q) × 100), except gk_q itself (goals allowed per expected goal: lower is better).
Season tables start in 2024-25, the first season with shift charts in the cache.
"""

from __future__ import annotations

import pickle
import threading
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import pandas as pd

from ..config import OUTPUT_DIR
from . import player as P
from .io import write_csv, write_json, write_parquet
from .pbp import final_games
from .pipeline import (FIRST_STINT_SEASON, STATE_PATH, XG_CACHE, _fingerprint, _fresh, _marked, _mark, _seasons)
from .players import fetch_players, load_players

OUT = OUTPUT_DIR / "players"
FIRST_TABLE_SEASON = FIRST_STINT_SEASON


# ---------------------------------------------------------------- per-game rows (cached per finished season)

def fetch_boxes(game_ids, workers: int = 3) -> int:
    from ..api import Client

    todo = [int(g) for g in game_ids if not (P.BOX_DIR / f"{int(g)}.json.gz").exists()]
    local = threading.local()

    def one(gid):
        if not hasattr(local, "c"):
            local.c = Client()
        try:
            P.load_box(gid, local.c)
            return 1
        except Exception:     # a missing box score leaves the game out this run; the next run asks again
            return 0

    with ThreadPoolExecutor(workers) as ex:
        return sum(ex.map(one, todo))


def _shifts_or_empty(gid: int) -> pd.DataFrame:
    """The cached shift chart, or an empty frame: missing charts are already retried by `nhl xg lineups`."""
    if (P.SHIFTS_DIR / f"{gid}.json.gz").exists():
        return P.load_shifts(gid)
    return pd.DataFrame(columns=["player_id", "team", "period", "start", "end"])


def season_game_rows(season: int, current: int, workers: int = 3) -> pd.DataFrame:
    """game_players rows for every final regular-season game of `season` that has a box score."""
    path = XG_CACHE / f"players_{season}.parquet"
    g = final_games(season)
    g = g[(g["season"] == season) & (g["game_type"] == 2)]
    fetch_boxes(g["game_id"], workers)
    ids = [int(x) for x in g["game_id"] if (P.BOX_DIR / f"{int(x)}.json.gz").exists()]
    missing = len(g) - len(ids)
    if missing:
        # Season totals without these games would be understated: fail, so the nightly keeps yesterday's files.
        raise RuntimeError(f"{season}: no box score for {missing} final games (download failed); not exporting")
    shots_path = XG_CACHE / f"shots_xg_{season}.parquet"
    fp = (_fingerprint(ids) + "|shifts:" + _fingerprint(i for i in ids if (P.SHIFTS_DIR / f"{i}.json.gz").exists())
          + "|shots:" + str(_marked(shots_path)))
    if season < current and _fresh(path, fp):
        return pd.read_parquet(path)
    shots = pd.read_parquet(shots_path)
    by_game = dict(tuple(shots.groupby("game_id")))
    empty = shots.iloc[0:0]
    rows = [P.game_players(gid, by_game.get(gid, empty), shifts=_shifts_or_empty(gid)) for gid in ids]
    out = pd.concat(rows, ignore_index=True)
    out["season"] = season
    write_parquet(out, path)
    _mark(path, fp)
    return out


# ---------------------------------------------------------------- season tables

SKATER_COLS = ["player_id", "name", "pos", "team", "teams", "gp", "gp_shifts", "toi", "toi_5v5",
               "iff", "isog", "g", "ixg", "g_minus_ixg", "ixg_per60", "g_5v5", "ixg_5v5",
               "oi_xgf", "oi_xga", "oi_gf", "oi_ga", "oi_xgf_5v5", "oi_xga_5v5", "oi_gf_5v5", "oi_ga_5v5",
               "oi_xgf_pct_5v5", "rel_xgf_pct_5v5", "oi_xgf_per60_5v5", "oi_xga_per60_5v5", "oi_xg_pm_per60_5v5"]
GOALIE_COLS = ["player_id", "name", "pos", "team", "teams", "gp", "toi", "sa_unblocked", "ga", "xga_faced", "gsax",
               "gsax_per100", "sv_pct_unblocked", "xsv_pct_unblocked"]


def season_tables(pg: pd.DataFrame, meta: pd.DataFrame | None = None) -> tuple[pd.DataFrame, pd.DataFrame]:
    """One row per skater / goalie for the season (a traded player's teams are combined, `team` = latest)."""
    pg = pg.loc[pg["toi"] > 0].sort_values(["date", "game_id"]).copy()
    by = pg.groupby("player_id")
    teams = by["team_abbrev"].agg(lambda x: "/".join(dict.fromkeys(x)))
    last = by[["team_abbrev", "name", "pos"]].last()
    pg["team_abbrev"] = pg["player_id"].map(teams)
    pg["name"] = pg["player_id"].map(last["name"])
    pg["pos"] = pg["player_id"].map(last["pos"])
    d = P.season_players(pg).rename(columns={"team_abbrev": "teams"})
    d["team"] = d["player_id"].map(last["team_abbrev"])
    if meta is not None and len(meta):
        full = meta.drop_duplicates("player_id").set_index("player_id")["name"]
        d["name"] = d["player_id"].map(full).where(lambda x: x.notna() & (x != ""), d["name"])
    is_g = d["pos"] == "G"
    sk, gk = d.loc[~is_g].copy(), d.loc[is_g].copy()
    gk["gsax_per100"] = 100 * gk["gsax"] / gk["xga_faced"]
    gk["sv_pct_unblocked"] = 1 - gk["ga"] / gk["sa_unblocked"]
    gk["xsv_pct_unblocked"] = 1 - gk["xga_faced"] / gk["sa_unblocked"]
    sk = sk[SKATER_COLS].sort_values("ixg", ascending=False)
    gk = gk[GOALIE_COLS].sort_values("gsax", ascending=False)
    return sk.reset_index(drop=True), gk.reset_index(drop=True)


# ---------------------------------------------------------------- ratings

RATING_COLS = ["player_id", "season", "as_of", "pos_group",
               "ev_off", "ev_off_se", "ev_def", "ev_def_se", "ev_net", "ev_net_se", "ev_toi", "ev_source",
               "pp", "pp_se", "pp_toi", "pk", "pk_se", "pk_toi",
               "fin", "fin_sd", "fin_shots", "fin_ixg",
               "gk_q", "gk_q_sd", "gk_saved_per100", "gk_xga", "gk_ga"]
HISTORY_COLS = ["date", "season", "player_id", "ev_off", "ev_def", "ev_net", "pp", "pk", "fin", "gk_q"]


def _col(frame, col, ids) -> np.ndarray:
    if frame is None or col not in frame:
        return np.full(len(ids), np.nan)
    return frame[col].reindex(ids).to_numpy(dtype=float)


def _ser(s: dict, key: str, ids) -> np.ndarray:
    v = s.get(key)
    return np.full(len(ids), np.nan) if v is None else v.reindex(ids).to_numpy(dtype=float)


def dressed(lineups: pd.DataFrame, season: int, before=None) -> tuple[list[int], list[int]]:
    """Skaters dressed and goalies who started in `season` (games before `before` only, if given)."""
    L = lineups[lineups["season"] == season]
    if before is not None:
        L = L[L["date"] < before]
    sk = sorted({p for t in pd.concat([L["home_sk"], L["away_sk"]]) for p in t})
    g = sorted({int(x) for x in pd.concat([L["home_g"], L["away_g"]]).dropna()})
    return sk, g


def snapshot_ratings(s: dict, skaters: list[int], goalies: list[int]) -> pd.DataFrame:
    """Ratings of one snapshot for the given players (skaters get skater columns, goalies goalie columns)."""
    ids = list(skaters) + [g for g in goalies if g not in set(skaters)]
    n_sk = len(skaters)
    r = pd.DataFrame({"player_id": ids})
    r["pos_group"] = ["S"] * n_sk + ["G"] * (len(ids) - n_sk)
    ev = s.get("ev_r")
    r["ev_off"], r["ev_def"] = _col(ev, "off_xgf60", ids), _col(ev, "def_xga60", ids)
    r["ev_off_se"], r["ev_def_se"], r["ev_net_se"] = (_col(ev, c, ids) for c in ("off_se", "def_se", "net_se"))
    r["ev_toi"] = _col(ev, "toi_5v5", ids)
    r["ev_source"] = np.where(~np.isnan(r["ev_off"]), "season", "")
    # players without 5v5 minutes this season (or snapshots before any): the previous season's estimate × shrink
    po, pd_ = _ser(s, "ev_off_prior", ids), _ser(s, "ev_def_prior", ids)
    use_prior = np.isnan(r["ev_off"].to_numpy()) & ~np.isnan(po)
    r.loc[use_prior, "ev_off"], r.loc[use_prior, "ev_def"] = po[use_prior], pd_[use_prior]
    r.loc[use_prior, "ev_source"] = "prior"
    r["ev_net"] = r["ev_off"] + r["ev_def"]
    pp = s.get("pp_r")
    r["pp"], r["pk"] = _col(pp, "off_xgf60", ids), _col(pp, "def_xga60", ids)
    r["pp_se"], r["pk_se"] = _col(pp, "off_se", ids), _col(pp, "def_se", ids)
    r["pp_toi"], r["pk_toi"] = _col(pp, "toi_5v5", ids), _col(pp, "toi_def", ids)
    for k in ("pp", "pk"):
        pr = _ser(s, f"{k}_prior", ids)
        miss = np.isnan(r[k].to_numpy()) & ~np.isnan(pr)
        r.loc[miss, k] = pr[miss]
    fin = s.get("fin_r")
    r["fin"], r["fin_sd"] = _col(fin, "f", ids), _col(fin, "f_sd", ids)
    r["fin_shots"], r["fin_ixg"] = _col(fin, "shots_total", ids), _col(fin, "ixg_total", ids)
    q = s.get("q_r")
    r["gk_q"], r["gk_q_sd"] = _col(q, "f", ids), _col(q, "f_sd", ids)
    r["gk_xga"], r["gk_ga"] = _col(q, "ixg_total", ids), _col(q, "g_total", ids)
    r["gk_saved_per100"] = (1 - r["gk_q"]) * 100
    sk_cols = ["ev_off", "ev_off_se", "ev_def", "ev_def_se", "ev_net", "ev_net_se", "ev_toi", "pp", "pp_se",
               "pp_toi", "pk", "pk_se", "pk_toi", "fin", "fin_sd", "fin_shots", "fin_ixg"]
    g_cols = ["gk_q", "gk_q_sd", "gk_saved_per100", "gk_xga", "gk_ga"]
    is_g = r["pos_group"] == "G"
    r.loc[is_g, sk_cols] = np.nan
    r.loc[is_g, "ev_source"] = ""
    r.loc[~is_g, g_cols] = np.nan
    return r


def ratings_table(state: dict, goalies_played=()) -> pd.DataFrame:
    """goalies_played: goalies with ice time this season (relievers never start, so the lineups miss them)."""
    s, current = state["latest"], state["current"]
    sk, g = dressed(state["lineups"], current)
    g = sorted(set(g) | {int(x) for x in goalies_played})
    r = snapshot_ratings(s, sk, g)
    r.insert(1, "season", current)
    r.insert(2, "as_of", s["date"].date().isoformat())
    return r[RATING_COLS]


def ratings_history(state: dict) -> pd.DataFrame:
    snaps = dict(state["snapshots"])
    if state.get("latest") is not None:
        snaps[state["latest"]["date"]] = state["latest"]
    out = []
    for d in sorted(snaps):
        s = snaps[d]
        sk, g = dressed(state["lineups"], s["season"], before=d)
        if not sk and not g:
            continue
        r = snapshot_ratings(s, sk, g)
        r["date"], r["season"] = d.date().isoformat(), s["season"]
        out.append(r[HISTORY_COLS])
    return pd.concat(out, ignore_index=True) if out else pd.DataFrame(columns=HISTORY_COLS)


# ---------------------------------------------------------------- main

def _round(d: pd.DataFrame, n: int = 4) -> pd.DataFrame:
    num = d.select_dtypes("number").columns
    d = d.copy()
    d[num] = d[num].round(n)
    return d


def export_players(workers: int = 3, log=print) -> dict:
    if not STATE_PATH.exists():
        raise SystemExit("No rating state yet: run `nhl xg lineups` first.")
    with open(STATE_PATH, "rb") as f:
        state = pickle.load(f)
    current = state["current"]
    if state.get("latest") is None:
        raise SystemExit("No games played yet this season: nothing to export.")
    L = state["lineups"]

    ids = {p for t in pd.concat([L["home_sk"], L["away_sk"]]) for p in t} | \
          {int(x) for x in pd.concat([L["home_g"], L["away_g"]]).dropna()}
    meta = fetch_players(ids, workers=workers)
    out = {"seasons": {}}
    gk = pd.DataFrame(columns=GOALIE_COLS)
    for season in _seasons(FIRST_TABLE_SEASON, current):
        pg = season_game_rows(season, current, workers)
        sk, gk = season_tables(pg, meta)
        write_csv(_round(sk), OUT / f"skaters_{season}.csv")
        write_csv(_round(gk), OUT / f"goalies_{season}.csv")
        out["seasons"][str(season)] = {"games": int(pg["game_id"].nunique()),
                                       "games_with_shifts": int(pg.groupby("game_id")["has_shifts"].first().sum()),
                                       "skaters": len(sk), "goalies": len(gk)}
        log(f"{season}: {len(sk)} skaters, {len(gk)} goalies from {out['seasons'][str(season)]['games']} games")
    r = ratings_table(state, goalies_played=gk["player_id"])   # gk: the current season's goalie table
    write_csv(_round(r), OUT / "ratings.csv")
    h = ratings_history(state)
    write_csv(_round(h), OUT / "ratings_history.csv")
    last_game = L.loc[L["season"] == current, "date"].max()
    out.update({"as_of": state["latest"]["date"].date().isoformat(),
                "last_game": last_game.date().isoformat(), "current_season": current,
                "ratings": len(r), "history_rows": len(h), "snapshots": int(h["date"].nunique())})
    write_json(out, OUT / "meta.json")
    log(f"ratings for {len(r)} players as of {out['as_of']}; {len(h):,} history rows -> {OUT}")
    return out
