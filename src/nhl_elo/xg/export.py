"""`nhl xg export`: player numbers for the website, written to output/players/.

Runs after `nhl xg lineups`, from what that step cached: the scored shots per season, the shift charts and the
rating snapshots (data/cache/xg/lineup_state.pkl). It downloads only box scores (names, positions, TOI) for
games it hasn't seen.

    skaters_<season>.csv    regular-season totals per skater: TOI, individual (iFF, iSOG, G, ixG; g_no_xg = his
                            penalty-shot goals, which have no xG and stay out of g_minus_ixg), on-ice xG and
                            goals (all situations and 5v5), relative 5v5 xGF%, per-60 rates; gp_shifts = games with
                            a shift chart (on-ice numbers cover only those)
    goalies_<season>.csv    regular-season totals per goalie: shots on goal and unblocked shots faced, GA, xGA, GSAx, save %
                            (ps_faced / ps_ga: penalty shots, which have no xG; only the save % counts them; g: goals he scored;
                            xga_scale: what the season's xGA was multiplied by so the average goalie's GSAx is 0)
    ratings.csv             current adjusted ratings per skater dressed and goalie who played this season, with
                            standard errors and the minutes behind them: 5v5 offence/defence (RAPM), PP and PK,
                            finishing, goaltending
    ratings_history.csv     the same ratings at every 14-day snapshot since 2022-23 (5v5/PP/PK from 2025-26),
                            each fitted only on games before its date, with their standard errors
    games_<season>_<TEAM>.csv  one row per player per game for that team (a traded player's games are in each
                            team's file): TOI, individual shots and xG, on-ice 5v5 xG and goals, team 5v5 xG; goalies
                            also high-danger shots and goals (xG 0.15+) and gk_dist, the chance of 0, 1, 2 ... goals
    context_<season>.csv    what explains each skater's raw 5v5 on-ice net xG/60 this season: his own rating,
                            teammates, opponents, zone starts, score/home, luck; quality of teammates and
                            competition; offensive-zone start share (per team, plus "ALL" for traded players)
    linemates_<season>.csv  each skater's top 3 forward and top 3 defence 5v5 linemates per team: minutes and on-ice xG together and apart
    team_xg_<season>.csv    one row per team per game this season: goals and flurry-adjusted xG for and against, all
                            situations and 5v5 (from output/xg/game_xg.csv; the team pages join dates from the ELO files)
    special_teams_<season>.csv  one row per team per game this season: power-play and penalty-kill minutes (from
                            the power-play side's ice time / 5; the kill gets the same clock), xG and goals on each,
                            and short-handed shots
    special_teams_players_<season>.csv  one row per player per game with a power-play goal, assist or unblocked shot:
                            his power-play goals, assists, shots on goal and ixG (same power-play rule as above)
    ../games/<season>/<game_id>.csv  every unblocked shot of each final regular-season game this season: period,
                            time, team, shooter, goalie, result, shot type, location (shooting team attacks +x),
                            strength, xG and flurry-adjusted xG (for the game pages: xG flow and shot map)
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
from ..fetch import load_games
from .pbp import final_games, load_pbp, pbp_path
from .pipeline import (FIRST_STINT_SEASON, STATE_PATH, XG_CACHE, _fingerprint, _fresh, _marked, _mark, _seasons, _shift_inputs)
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


def _with_pbp(rows: pd.DataFrame, gid: int, season: int) -> pd.DataFrame:
    """Add a1 / a2 and the official goals (penalty shots included) from the cached play-by-play; without it the
    assists are left empty and the goals are those on the scored shots."""
    try:
        pbp = load_pbp(gid, season)
    except FileNotFoundError:
        return rows.assign(a1=np.nan, a2=np.nan, g_no_xg=0.0, ps_faced=0.0, ps_ga=0.0)
    out = P.add_penalty_shots_faced(P.add_official_goals(rows, pbp), pbp).merge(P.assist_split(pbp), on="player_id", how="left")
    return out.fillna({"a1": 0, "a2": 0})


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
    fp = (_fingerprint(ids) + "|shifts:" + _shift_inputs(ids)
          + "|shots:" + str(_marked(shots_path)) + "|pbp:" + _fingerprint(i for i in ids if pbp_path(i, season).exists())
          + "|cols:g")   # a column added to the rows rebuilds finished seasons
    if season < current and _fresh(path, fp):
        return pd.read_parquet(path)
    shots = pd.read_parquet(shots_path)
    by_game = dict(tuple(shots.groupby("game_id")))
    empty = shots.iloc[0:0]
    rows = [_with_pbp(P.game_players(gid, by_game.get(gid, empty), shifts=_shifts_or_empty(gid)), gid, season)
            for gid in ids]
    out = pd.concat(rows, ignore_index=True)
    out["season"] = season
    write_parquet(out, path)
    _mark(path, fp)
    return out


def centre_goalies(pg: pd.DataFrame) -> tuple[pd.DataFrame, float]:
    """Goalies' xGA scaled so the season's goals allowed equal its expected goals, and gsax from it: the average goalie
    is then 0. The shot model is trained on earlier seasons, so a season can run a few percent high or low.
    -> (rows, the multiplier). Ratings (talent, lineup strength) use the unscaled xG and don't change."""
    pg = pg.copy()
    xga, ga = pg["xga_faced"].sum(), pg["ga"].sum()
    k = round(float(ga / xga), 4) if xga > 0 and ga > 0 else 1.0
    pg["xga_faced"] *= k
    pg["gsax"] = pg["xga_faced"] - pg["ga"]
    return pg, k


# ---------------------------------------------------------------- season tables

SKATER_COLS = ["player_id", "name", "pos", "team", "teams", "gp", "gp_shifts", "toi", "toi_5v5",
               "iff", "isog", "g", "g_no_xg", "a", "a1", "a2", "ixg", "g_minus_ixg", "ixg_per60", "g_5v5", "ixg_5v5",
               "oi_xgf", "oi_xga", "oi_gf", "oi_ga", "oi_xgf_5v5", "oi_xga_5v5", "oi_gf_5v5", "oi_ga_5v5",
               "oi_xgf_pct_5v5", "rel_xgf_pct_5v5", "oi_xgf_per60_5v5", "oi_xga_per60_5v5", "oi_xg_pm_per60_5v5",
               "oi_xgf_per60_5v5_se", "oi_xga_per60_5v5_se", "oi_xgf_pct_5v5_se", "rel_xgf_pct_5v5_se"]
GAME_COLS = ["game_id", "date", "player_id", "name", "pos", "team", "opp", "has_shifts", "toi", "toi_5v5", "toi_pp", "toi_pk",
             "iff", "isog", "g", "g_no_xg", "a", "ixg", "g_5v5", "ixg_5v5", "oi_xgf_5v5", "oi_xga_5v5", "oi_gf_5v5", "oi_ga_5v5",
             "team_xgf_5v5", "team_xga_5v5", "sa_unblocked", "sog_faced", "ga", "xga_faced", "gsax", "hd_sa", "hd_ga", "gk_dist", "ps_faced", "ps_ga"]
MIN_GAMES_FOR_SE = 10   # fewer 5v5 games with a shift chart than this: no game-to-game margin (the site shows grey)
GOALIE_COLS = ["player_id", "name", "pos", "team", "teams", "gp", "toi", "sa_unblocked", "sog_faced", "ga", "xga_faced", "gsax",
               "gsax_per100", "sv_pct", "xsv_pct", "ps_faced", "ps_ga",
               "xga_scale", "g"]


def onice_se(pg: pd.DataFrame, min_games: int = MIN_GAMES_FOR_SE) -> pd.DataFrame:
    """Standard errors of each skater's 5v5 on-ice rates from game-to-game variation.

    Each season rate is a ratio of sums over his games (e.g. xGF/60 = 60·ΣxGF / ΣTOI), so its variance is estimated
    with the ratio (cluster-by-game) estimator: Var ≈ n/(n−1) · Σ eᵢ², with eᵢ each game's linearized contribution.
    Unlike a shot-luck margin, this includes everything that moves game to game: linemates, usage, opponents, score.
    Only games with a shift chart and 5v5 ice time count; fewer than `min_games` such games gives NaN.
    """
    d = pg.loc[(pg["pos"] != "G") & pg["has_shifts"].astype(bool) & (pg["toi_5v5"] > 0)].copy()
    cols = ["oi_xgf_per60_5v5_se", "oi_xga_per60_5v5_se", "oi_xgf_pct_5v5_se", "rel_xgf_pct_5v5_se"]
    if d.empty:
        return pd.DataFrame(columns=["player_id", *cols])
    d["tot"] = d["oi_xgf_5v5"] + d["oi_xga_5v5"]
    d["off_f"] = d["team_xgf_5v5"] - d["oi_xgf_5v5"]
    d["off_a"] = d["team_xga_5v5"] - d["oi_xga_5v5"]
    d["off_tot"] = d["off_f"] + d["off_a"]
    out = []
    for pid, x in d.groupby("player_id"):
        n = len(x)
        if n < min_games:
            out.append((pid, *[np.nan] * 4))
            continue
        k = n / (n - 1)
        T, F, A = x["toi_5v5"].to_numpy(float), x["oi_xgf_5v5"].to_numpy(float), x["oi_xga_5v5"].to_numpy(float)
        tot, of, ot = x["tot"].to_numpy(float), x["off_f"].to_numpy(float), x["off_tot"].to_numpy(float)
        st, stot, sot = T.sum(), tot.sum(), ot.sum()
        se_f = 60 * np.sqrt(k * np.sum(((F - F.sum() / st * T) / st) ** 2))
        se_a = 60 * np.sqrt(k * np.sum(((A - A.sum() / st * T) / st) ** 2))
        p_on = F.sum() / stot if stot > 0 else np.nan
        e_on = (F - p_on * tot) / stot if stot > 0 else np.full(n, np.nan)
        se_pct = np.sqrt(k * np.sum(e_on ** 2))
        p_off = of.sum() / sot if sot > 0 else np.nan
        e_off = (of - p_off * ot) / sot if sot > 0 else np.full(n, np.nan)
        se_rel = np.sqrt(k * np.sum((e_on - e_off) ** 2))
        out.append((pid, se_f, se_a, se_pct, se_rel))
    return pd.DataFrame(out, columns=["player_id", *cols])


def game_log(pg: pd.DataFrame, meta: pd.DataFrame | None = None) -> pd.DataFrame:
    """One row per player per game he played (TOI > 0), latest name/position, for the per-team game files."""
    g = pg.loc[pg["toi"] > 0].copy()
    # game_players rows carry the numeric team id as "team": drop it so the tricode can take the name
    g = g.drop(columns=["team", "opp"], errors="ignore").rename(columns={"team_abbrev": "team", "opp_abbrev": "opp"})
    if "opp" not in g:
        g["opp"] = ""
    last = g.sort_values(["date", "game_id"]).groupby("player_id")[["name", "pos"]].last()
    g["name"], g["pos"] = g["player_id"].map(last["name"]), g["player_id"].map(last["pos"])
    if meta is not None and len(meta):
        full = meta.drop_duplicates("player_id").set_index("player_id")["name"]
        g["name"] = g["player_id"].map(full).where(lambda x: x.notna() & (x != ""), g["name"])
    on = ["toi_5v5", "toi_pp", "toi_pk", "oi_xgf_5v5", "oi_xga_5v5", "oi_gf_5v5", "oi_ga_5v5", "team_xgf_5v5", "team_xga_5v5"]
    g = g.reindex(columns=list(dict.fromkeys([*g.columns, *on])))   # seasons cached before toi_pp/toi_pk existed
    g.loc[~g["has_shifts"].astype(bool), on] = np.nan
    g["has_shifts"] = g["has_shifts"].astype(bool).astype(int)
    return g.reindex(columns=GAME_COLS).sort_values(["date", "game_id", "team", "player_id"]).reset_index(drop=True)


def season_tables(pg: pd.DataFrame, meta: pd.DataFrame | None = None, xga_scale: float = 1.0) -> tuple[pd.DataFrame, pd.DataFrame]:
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
    # the usual save percentage: saves over shots on goal (a miss isn't his save); "expected" holds those shots fixed
    gk["sv_pct"] = 1 - (gk["ga"] + gk["ps_ga"]) / (gk["sog_faced"] + gk["ps_faced"])   # penalty shots count here
    gk["xsv_pct"] = 1 - gk["xga_faced"] / gk["sog_faced"]
    sk = sk.merge(onice_se(pg), on="player_id", how="left")
    sk = sk[SKATER_COLS].sort_values("ixg", ascending=False)
    gk["xga_scale"] = xga_scale
    gk = gk[GOALIE_COLS].sort_values("gsax", ascending=False)
    return sk.reset_index(drop=True), gk.reset_index(drop=True)


# ---------------------------------------------------------------- penalties drawn and taken

PEN_VALUE = 0.18        # goals per net penalty: league power-play goals minus short-handed goals, per opportunity
PEN_SHRINK_HOURS = 20   # forecast pulled toward average as if 20 more hours at average (claude/penalty-value-test.md)
PEN_SEASONS = 3         # the forecast uses this season and up to two before it
PEN_COLS = ["pen_drawn", "pen_taken", "pen_net_rel", "pen_net_rel_se", "pen_fc_goals", "pen_fc_goals_se", "pen_fc_games"]


def penalties_in(pbp: dict) -> list[tuple[int, int]]:
    """(player id, 0 = drew it / 1 = took it) for each minor or major in one game's play-by-play. The API gives
    details.typeCode as "MIN" / "MAJ" / "MIS" / "BEN" / "PS"; fighting majors are left out (offsetting pairs)."""
    out = []
    for p in pbp.get("plays", []):
        d = p.get("details", {})
        if p.get("typeDescKey") != "penalty" or d.get("typeCode") not in ("MIN", "MAJ") or d.get("descKey") == "fighting":
            continue
        out += [(int(d[k]), i) for i, k in enumerate(("drawnByPlayerId", "committedByPlayerId")) if d.get(k)]
    return out


def season_length(season: int) -> int:
    """Regular-season games per team in `season`'s schedule, played or not: 84 from 2026-27, 82 before."""
    g = load_games()
    g = g[(g["season"] == season) & (g["game_type"] == 2)]
    return round(2 * len(g) / g["home_team_id"].nunique())


def season_penalties(season: int) -> pd.DataFrame:
    """Minor and major penalties drawn and taken per player in `season`'s regular season, from the cached play-by-play
    (misconducts, bench minors, fighting majors and penalty shots left out)."""
    g = final_games(season)
    g = g[(g["season"] == season) & (g["game_type"] == 2)]
    n: dict[int, list[int]] = {}
    missing = 0
    for gid in g["game_id"].astype(int):
        try:
            pbp = load_pbp(gid, season)
        except FileNotFoundError:
            missing += 1
            continue
        for pid, i in penalties_in(pbp):
            n.setdefault(pid, [0, 0])[i] += 1
    if missing > 0.02 * max(len(g), 1):   # counts would be too low: better no column than a wrong one
        raise FileNotFoundError(f"{missing} of {len(g)} play-by-play files missing")
    return pd.DataFrame([(k, *v) for k, v in n.items()], columns=["player_id", "pen_drawn", "pen_taken"])


def penalty_columns(tables: dict[int, pd.DataFrame], pens: dict[int, pd.DataFrame], season: int, games: int) -> pd.DataFrame:
    """For each skater of `season`: penalties drawn and taken, the net against an average forward or defenceman with his
    ice time (and its Poisson standard error), and a forecast in goals over that season's schedule (`games`) at his ice time from this season and
    up to two before it, pulled toward average (PEN_SHRINK_HOURS), with its standard error."""
    def rel(s: int) -> pd.DataFrame:
        t = tables[s][["player_id", "pos", "toi", "gp"]].merge(pens[s], on="player_id", how="left").fillna({"pen_drawn": 0, "pen_taken": 0})
        t["grp"] = np.where(t["pos"] == "D", "D", "F")
        t["hours"] = t["toi"] / 60
        rate = t.groupby("grp").apply(lambda x: (x["pen_drawn"] - x["pen_taken"]).sum() / x["hours"].sum(), include_groups=False)
        t["net_rel"] = t["pen_drawn"] - t["pen_taken"] - t["grp"].map(rate) * t["hours"]
        # penalties an average F / D would be in on (drawn + taken) for his minutes: a floor for the counting noise, so
        # a player with none recorded still gets a range
        both = t.groupby("grp").apply(lambda x: (x["pen_drawn"] + x["pen_taken"]).sum() / x["hours"].sum(), include_groups=False)
        t["exp_events"] = t["grp"].map(both) * t["hours"]
        return t
    now = rel(season)
    window = [season - i * 10001 for i in range(PEN_SEASONS)]
    allp = pd.concat([rel(s) for s in window if s in tables], ignore_index=True)
    agg = allp.groupby("player_id").agg(net=("net_rel", "sum"), hours=("hours", "sum"), events=("pen_drawn", "sum"),
                                        taken=("pen_taken", "sum"), exp=("exp_events", "sum"))
    fc_rate = agg["net"] / (agg["hours"] + PEN_SHRINK_HOURS)                       # net penalties per hour vs average
    # posterior spread, not just counting noise: the talent prior adds its own (prior variance = event rate / k hours);
    # his event rate pulled toward his position's the same way, so none recorded doesn't read as certain
    ev_rate = (agg["events"] + agg["taken"] + agg["exp"] / agg["hours"].clip(lower=1e-9) * PEN_SHRINK_HOURS) / (agg["hours"] + PEN_SHRINK_HOURS)
    fc_se = np.sqrt(ev_rate / (agg["hours"] + PEN_SHRINK_HOURS))
    if any(s not in tables for s in window if s >= FIRST_TABLE_SEASON):   # a season in the window failed: no forecast from part of it
        fc_rate = fc_rate * np.nan
    hours = now.set_index("player_id").eval("hours / gp") * games   # his ice time over a full season
    out = now[["player_id", "pen_drawn", "pen_taken", "net_rel"]].rename(columns={"net_rel": "pen_net_rel"})
    out["pen_net_rel_se"] = np.sqrt(np.maximum(now["pen_drawn"] + now["pen_taken"], now["exp_events"]))
    out["pen_fc_goals"] = out["player_id"].map(fc_rate * hours * PEN_VALUE)
    out["pen_fc_goals_se"] = out["player_id"].map(fc_se * hours * PEN_VALUE)
    out["pen_fc_games"] = games
    return out


# ---------------------------------------------------------------- team xG per game

TEAM_XG_COLS = ["game_id", "team", "opp", "home", "gf", "ga", "xgf", "xga", "gf_5v5", "ga_5v5", "xgf_5v5", "xga_5v5", "replay"]


def replay_share(us: np.ndarray, them: np.ndarray) -> float:
    """The share of replays `us` wins when every shot scores at its xG (ties split): the "same shots, played again"
    number on the game card, computed the same way as replayShare in web/src/lib/posts/teamGame.ts."""
    def dist(x: np.ndarray) -> np.ndarray:
        d = np.array([1.0])
        for q in x:
            d = np.append(d * (1 - q), 0) + np.append(0, d * q)
        return d
    a, b = dist(us), dist(them)
    cb = np.concatenate([[0.0], np.cumsum(b)])            # cb[i] = P(them < i)
    bi = np.append(b, np.zeros(max(0, len(a) - len(b))))
    return float(sum(p * (cb[min(i, len(b))] + 0.5 * bi[i]) for i, p in enumerate(a)))


def replay_shares(season: int) -> pd.DataFrame:
    """game_id, team, replay: each side's share of replays from the game's unblocked shots (flurry xG), the same
    shots as the published game files."""
    s = _st_shots(season)
    rows = []
    for gid, g in s.groupby("game_id"):
        teams = g["team"].dropna().unique()
        if len(teams) != 2:
            continue
        a, b = (g.loc[g["team"] == t, "xg_flurry"].fillna(0).to_numpy() for t in teams)
        r = replay_share(a, b)
        rows += [(int(gid), teams[0], r), (int(gid), teams[1], 1 - r)]
    return pd.DataFrame(rows, columns=["game_id", "team", "replay"])


def official_team_goals(tx: pd.DataFrame, games: pd.DataFrame) -> pd.DataFrame:
    """gf / ga from the final score, penalty-shot goals included; the goal the NHL adds for a shootout win is taken off."""
    g = games.loc[games["state"] == "final"].set_index("game_id")
    so = g["outcome"] == "SO"
    hs = (g["home_score"] - (so & (g["home_score"] > g["away_score"]))).astype(float)
    as_ = (g["away_score"] - (so & (g["away_score"] > g["home_score"]))).astype(float)
    out, home = tx.copy(), tx["home"] == 1
    h, a = out["game_id"].map(hs), out["game_id"].map(as_)
    out["gf"] = h.where(home, a).fillna(out["gf"]).astype(int)
    out["ga"] = a.where(home, h).fillna(out["ga"]).astype(int)
    return out


def team_xg(season: int, game_xg: pd.DataFrame | None = None, teams: pd.DataFrame | None = None) -> pd.DataFrame:
    """Team-game goals and flurry-adjusted xG (all situations and 5v5) for `season`'s regular season, by tricode."""
    from ..config import DATA_DIR
    from .build import XG_OUT

    g = game_xg if game_xg is not None else pd.read_csv(XG_OUT / "game_xg.csv")
    t = teams if teams is not None else pd.read_csv(DATA_DIR / "teams.csv")
    code = dict(zip(t["team_id"], t["tricode"]))
    g = g.loc[(g["season"] == season) & (g["game_type"] == 2)]
    out = pd.DataFrame({
        "game_id": g["game_id"], "team": g["team"].map(code), "opp": g["opp"].map(code),
        "home": g["is_home"].astype(bool).astype(int), "gf": g["gf"], "ga": g["ga"], "xgf": g["fxgf"], "xga": g["fxga"],
        "gf_5v5": g["gf_5v5"], "ga_5v5": g["ga_5v5"], "xgf_5v5": g["fxgf_5v5"], "xga_5v5": g["fxga_5v5"], "replay": np.nan,
    })
    return out[TEAM_XG_COLS].sort_values(["game_id", "team"]).reset_index(drop=True)


# ---------------------------------------------------------------- game shots

GAMES_OUT = OUTPUT_DIR / "games"
SHOT_COLS = ["period", "t", "team", "shooter", "goalie", "result", "shot_type", "x", "y", "state", "xg", "xg_flurry"]
RESULT = {"goal": "G", "shot-on-goal": "S", "missed-shot": "M"}


def game_shots(shots: pd.DataFrame, code: dict[int, str]) -> dict[int, pd.DataFrame]:
    """Per game: its unblocked shots in time order, compact (team as tricode, result G/S/M, coordinates rounded)."""
    s = shots.loc[shots["event"].isin(list(RESULT))].copy()
    s["team"] = s["team"].map(code)
    s["result"] = s["event"].map(RESULT)
    s["x"], s["y"] = s["x"].round(0), s["y"].round(0)
    s["xg"], s["xg_flurry"] = s["xg"].round(4), s["xg_flurry"].round(4)
    out = {}
    for gid, g in s.sort_values(["game_id", "t", "period"], kind="stable").groupby("game_id"):
        g = g.reindex(columns=SHOT_COLS)
        g["shooter"] = g["shooter"].astype("Int64")
        g["goalie"] = g["goalie"].astype("Int64")
        out[int(gid)] = g.reset_index(drop=True)
    return out


def write_game_shots(current: int, log=print) -> int:
    """Writes output/games/<season>/<game_id>.csv for every regular-season game with scored shots; only new or
    changed games are rewritten (the files are committed, so unchanged games must stay byte-identical)."""
    from ..config import DATA_DIR

    shots = pd.read_parquet(XG_CACHE / f"shots_xg_{current}.parquet")
    shots = shots.loc[(shots["season"] == current) & (shots["game_type"] == 2)]
    t = pd.read_csv(DATA_DIR / "teams.csv")
    d = GAMES_OUT / str(current)
    d.mkdir(parents=True, exist_ok=True)
    n = 0
    for gid, g in game_shots(shots, dict(zip(t["team_id"], t["tricode"]))).items():
        path = d / f"{gid}.csv"
        text = g.to_csv(index=False)
        if not path.exists() or path.read_text() != text:
            path.write_text(text)
            n += 1
    log(f"game shots: {n} game files written or updated in {d}")
    return n


# ---------------------------------------------------------------- special teams

ST_COLS = ["game_id", "date", "team", "pp_min", "pp_xg", "pp_g", "pp_sh_xga", "pp_sh_ga", "pk_min", "pk_xga", "pk_ga", "pk_sh_xg", "pk_sh_g"]


def _st_shots(season: int) -> pd.DataFrame:
    """The season's unblocked regular-season shots with team tricodes, from the xG cache (as write_game_shots)."""
    from ..config import DATA_DIR

    s = pd.read_parquet(XG_CACHE / f"shots_xg_{season}.parquet")
    s = s.loc[(s["season"] == season) & (s["game_type"] == 2) & s["event"].isin(list(RESULT))].copy()
    t = pd.read_csv(DATA_DIR / "teams.csv")
    s["team"] = s["team"].map(dict(zip(t["team_id"], t["tricode"])))
    s["result"] = s["event"].map(RESULT)
    return s


def _power_play(s: pd.DataFrame) -> pd.Series:
    """Shots on a real power play: more skaters than the other side with its own goalie in, so 3-on-3 overtime and
    6-on-5 with a goalie pulled don't count (neither is in the PP / PK minutes)."""
    return (s["state"] == "PP") & (s["own_sk"] > s["opp_sk"]) & ~s["own_net_empty"].astype(bool)


def special_teams(season: int, log_rows: pd.DataFrame, shots: pd.DataFrame | None = None) -> pd.DataFrame:
    """Per team per game: power-play minutes, xG and goals for (and short-handed shots against while on it), and
    penalty-kill minutes, xG and goals against (and short-handed shots for). Power-play minutes are the skaters' ice
    time / 5, and the kill's are the other side's power-play minutes, so both sides of a matchup share one clock (the
    kill's own ice time / 4 runs short whenever it is two men down; it is used only if the other side has no row).
    A game without ice time is left out rather than shown as zero. Shots come from the xG cache, power play as in
    _power_play(). Flurry-adjusted xG, as in the game page totals."""
    s = _st_shots(season) if shots is None else shots
    sk = log_rows.loc[log_rows["pos"] != "G"]
    mins = sk.groupby(["game_id", "date", "team"])[["toi_pp", "toi_pk"]].sum(min_count=1).dropna()
    pp_min: dict[int, dict[str, float]] = {}
    for (gid, _, team), v in mins["toi_pp"].items():
        pp_min.setdefault(int(gid), {})[team] = v / 5
    pp_state = _power_play(s)
    sh_state = s["state"] == "SH"
    by_game = {int(g): x for g, x in s.assign(pp=pp_state, sh=sh_state).groupby("game_id")}
    rows = []
    for (gid, date, team), m in mins.iterrows():
        g = by_game.get(int(gid))
        if g is None:
            continue
        mine, theirs = g["team"] == team, g["team"] != team
        pp, pk = g[mine & g["pp"]], g[theirs & g["pp"]]
        shf, sha = g[mine & g["sh"]], g[theirs & g["sh"]]
        rows.append({"game_id": int(gid), "date": date, "team": team, "pp_min": m["toi_pp"] / 5, "pp_xg": pp["xg_flurry"].sum(),
                     "pp_g": int((pp["result"] == "G").sum()), "pp_sh_xga": sha["xg_flurry"].sum(), "pp_sh_ga": int((sha["result"] == "G").sum()),
                     "pk_min": next((v for t, v in pp_min[int(gid)].items() if t != team), m["toi_pk"] / 4), "pk_xga": pk["xg_flurry"].sum(), "pk_ga": int((pk["result"] == "G").sum()),
                     "pk_sh_xg": shf["xg_flurry"].sum(), "pk_sh_g": int((shf["result"] == "G").sum())})
    return pd.DataFrame(rows, columns=ST_COLS).sort_values(["date", "game_id", "team"]).reset_index(drop=True)


STP_COLS = ["game_id", "team", "player_id", "pp_g", "pp_a", "pp_sog", "pp_ixg"]


def special_teams_players(season: int, shots: pd.DataFrame | None = None, load=load_pbp) -> pd.DataFrame:
    """Per player per game, his own work on the power play: goals, assists, shots on goal and ixG (each shot's own xG,
    as ixG elsewhere). Shots and goals as in special_teams(), so a team's players add up to its pp_g; assists come from
    the same goals in the play-by-play. Only players with one of these get a row. A missing play-by-play file raises:
    assists would silently be too low."""
    s = _st_shots(season) if shots is None else shots
    s = s.loc[_power_play(s) & s["shooter"].notna()]
    rows = [(int(x.game_id), x.team, int(x.shooter), int(x.result == "G"), 0, int(x.result in ("G", "S")), float(x.xg))
            for x in s.itertuples(index=False)]
    for gid, g in s.loc[s["result"] == "G"].groupby("game_id"):
        team_of = dict(zip(g["event_id"].astype(int), g["team"]))
        for p in load(int(gid), season).get("plays", []):
            team = team_of.get(p.get("eventId")) if p.get("typeDescKey") == "goal" else None
            if team is None:
                continue
            rows += [(int(gid), team, int(d), 0, 1, 0, 0.0)
                     for d in (p.get("details", {}).get(k) for k in ("assist1PlayerId", "assist2PlayerId")) if d]
    out = pd.DataFrame(rows, columns=STP_COLS)
    return out.groupby(["game_id", "team", "player_id"], as_index=False).sum().sort_values(STP_COLS[:3]).reset_index(drop=True)


# ---------------------------------------------------------------- deployment context

def player_context_tables(state: dict, current: int) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Decomposition of raw 5v5 on-ice numbers and linemates, from the season's cached stints (see context.py)."""
    from ..config import DATA_DIR
    from . import context as C

    with open(XG_CACHE / f"stints_{current}.pkl", "rb") as f:
        ev, _pp = pickle.load(f)
    rows = ev[ev["season"] == current]
    fit = C.season_fit(rows, state["latest"])
    t = pd.read_csv(DATA_DIR / "teams.csv")
    code = dict(zip(t["team_id"], t["tricode"]))
    players = pd.read_csv(DATA_DIR / "players.csv")
    pos = dict(zip(players["player_id"], players["position"]))
    rec = C._records(rows, fit, pos)
    return C.player_context(rows, fit, code, rec, pos), C.linemates(rec, code, top=3, top_d=3, pos=pos)


# ---------------------------------------------------------------- ratings

RATING_COLS = ["player_id", "season", "as_of", "pos_group",
               "ev_off", "ev_off_se", "ev_def", "ev_def_se", "ev_net", "ev_net_se", "ev_toi", "ev_source",
               "pp", "pp_se", "pp_toi", "pk", "pk_se", "pk_toi",
               "fin", "fin_sd", "fin_shots", "fin_ixg",
               "gk_q", "gk_q_sd", "gk_saved_per100", "gk_xga", "gk_ga"]
HISTORY_COLS = ["date", "season", "player_id", "ev_off", "ev_off_se", "ev_def", "ev_def_se", "ev_net", "ev_net_se",
                "pp", "pp_se", "pk", "pk_se", "fin", "fin_sd", "gk_q", "gk_q_sd"]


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
    tables, pens = {}, {}
    for season in _seasons(FIRST_TABLE_SEASON, current):
        pg, scale = centre_goalies(season_game_rows(season, current, workers))
        sk, gk = season_tables(pg, meta, scale)
        try:     # optional: a failure leaves the penalty columns out rather than stopping the export
            if season >= current - (PEN_SEASONS - 1) * 10001:   # only the seasons the current forecast reads
                tables[season], pens[season] = sk, season_penalties(season)
                sk = sk.merge(penalty_columns(tables, pens, season, season_length(season)), on="player_id", how="left")
        except Exception as e:  # noqa: BLE001
            log(f"warning: {season}: skipped the penalty columns ({type(e).__name__}: {e})")
        write_csv(_round(sk), OUT / f"skaters_{season}.csv")
        write_csv(_round(gk), OUT / f"goalies_{season}.csv")
        gl = _round(game_log(pg, meta), 3)
        if season == current:
            current_log = gl
        for team, rows in gl.groupby("team"):
            write_csv(rows, OUT / f"games_{season}_{team}.csv")
        five = pg.loc[(pg["pos"] != "G") & pg["has_shifts"].astype(bool) & (pg["toi_5v5"] > 0)]
        avg = {"xgf60_5v5": float(60 * five["oi_xgf_5v5"].sum() / five["toi_5v5"].sum()) if len(five) else None}
        out["seasons"][str(season)] = {"games": int(pg["game_id"].nunique()),
                                       "games_with_shifts": int(pg.groupby("game_id")["has_shifts"].first().sum()),
                                       "skaters": len(sk), "goalies": len(gk), "game_rows": len(gl),
                                       "league_avg": avg}
        log(f"{season}: {len(sk)} skaters, {len(gk)} goalies from {out['seasons'][str(season)]['games']} games")
    r = ratings_table(state, goalies_played=gk["player_id"])   # gk: the current season's goalie table
    write_csv(_round(r), OUT / "ratings.csv")
    tx = official_team_goals(team_xg(current), load_games())
    try:     # optional: without it the site falls back to replaying the two xG totals
        tx = tx.drop(columns="replay").merge(replay_shares(current), on=["game_id", "team"], how="left")[TEAM_XG_COLS]
    except Exception as e:  # noqa: BLE001
        log(f"warning: team xG without replay shares ({type(e).__name__}: {e})")
    write_csv(_round(tx, 3), OUT / f"team_xg_{current}.csv")
    try:     # optional, like the context tables below
        write_game_shots(current, log)
    except Exception as e:  # noqa: BLE001
        log(f"warning: skipped the game shot files ({type(e).__name__}: {e})")
    st_path = OUT / f"special_teams_{current}.csv"
    try:     # optional: reads the xG cache directly, so it doesn't depend on the game shot files above
        st = special_teams(current, current_log)
        write_csv(_round(st, 3), st_path)
        log(f"special teams: {len(st)} team-games")
    except Exception as e:  # noqa: BLE001
        st_path.unlink(missing_ok=True)   # no stale table: the page then says the numbers aren't in yet
        log(f"warning: skipped the special-teams table ({type(e).__name__}: {e})")
    stp_path = OUT / f"special_teams_players_{current}.csv"
    try:     # optional too: without it the site shows points without telling power-play ones apart
        write_csv(_round(special_teams_players(current), 3), stp_path)
    except Exception as e:  # noqa: BLE001
        stp_path.unlink(missing_ok=True)
        log(f"warning: skipped the special-teams player table ({type(e).__name__}: {e})")
    try:     # optional: a failure here must not stop the rest of the player export
        ctx, lm = player_context_tables(state, current)
        write_csv(_round(ctx, 4), OUT / f"context_{current}.csv")
        write_csv(_round(lm, 3), OUT / f"linemates_{current}.csv")
        log(f"context for {ctx['player_id'].nunique()} skaters, {len(lm)} linemate rows")
    except Exception as e:  # noqa: BLE001
        log(f"warning: skipped the deployment-context tables ({type(e).__name__}: {e})")
    h = ratings_history(state)
    write_csv(_round(h, 3), OUT / "ratings_history.csv")
    last_game = L.loc[L["season"] == current, "date"].max()
    out.update({"as_of": state["latest"]["date"].date().isoformat(),
                "last_game": last_game.date().isoformat(), "current_season": current,
                "ratings": len(r), "history_rows": len(h), "snapshots": int(h["date"].nunique())})
    write_json(out, OUT / "meta.json")
    log(f"ratings for {len(r)} players as of {out['as_of']}; {len(h):,} history rows -> {OUT}")
    return out
