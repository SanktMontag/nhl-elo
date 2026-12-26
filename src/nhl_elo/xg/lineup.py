"""Lineup strength per game, from player ratings fitted before the game (an honest input for the ELO).

For each team and game, in goals per game relative to an average lineup:

    5v5        Σ dressed skaters  5v5 net xG/60 (RAPM)   × expected 5v5 minutes / 60
    PP / PK    Σ dressed skaters  PP xGF/60, PK xGA/60   × expected 5-on-4 / 4-on-5 minutes / 60
    finishing  Σ dressed skaters  (f − 1)                 × expected ixG per game
    goalie     (1 − q of the starting goalie) × league xGA per team-game

Expected minutes are the player's per-game averages over the previous 365 days (games with shift charts),
scaled so the lineup's total matches a typical game (5 × 48.5 5v5 minutes, 5 × 2.15 PP, 4 × 2.15 PK);
skaters with no history get the league median 5v5 share and no special-teams time.

Ratings are refitted every SNAPSHOT_DAYS from games before the snapshot date only; a game uses the latest
snapshot on or before its date. Within a season RAPM fits are chained to the full previous season's fit,
and a player with no games yet this season keeps his prior (previous-season estimate × shrink).

The starting goalie is the one in net for the first non-empty-net shot his team faced; dressed skaters are
the play-by-play rosterSpots, so the inputs are known at puck drop (not days ahead).
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from . import finishing as FN
from . import goalies as GL
from . import rapm as R

SNAPSHOT_DAYS = 14
EV_MIN, PP_MIN = 48.5, 2.15       # 5v5 and 5-on-4 minutes per team-game (2024-25 on)
WINDOW_DAYS = 365
USUAL_GAMES = 30                 # a team's usual lineup: who dressed in its last 30 games this season


# ---------------------------------------------------------------- inputs

def game_lineups(games: pd.DataFrame, pbp_loader, shots: pd.DataFrame) -> pd.DataFrame:
    """Dressed skaters and starting goalie per game. games: game_id, season (+ date); shots: scored shots."""
    rows = []
    for gid, season in zip(games["game_id"].astype(int), games["season"].astype(int)):
        d = pbp_loader(gid, season)
        h, a = d["homeTeam"]["id"], d["awayTeam"]["id"]
        sk: dict[int, list[int]] = {h: [], a: []}
        for r in d.get("rosterSpots", []):
            if r.get("positionCode") != "G":
                sk.setdefault(r["teamId"], []).append(r["playerId"])
        rows.append((gid, h, a, tuple(sorted(sk.get(h, []))), tuple(sorted(sk.get(a, [])))))
    L = pd.DataFrame(rows, columns=["game_id", "home", "away", "home_sk", "away_sk"])
    first = (shots.loc[shots["goalie"].notna()].sort_values(["game_id", "t"])
                  .groupby(["game_id", "opp"])["goalie"].first().astype(int))
    L["home_g"] = [first.get((g, t)) for g, t in zip(L["game_id"], L["home"])]
    L["away_g"] = [first.get((g, t)) for g, t in zip(L["game_id"], L["away"])]
    return L.merge(games[["game_id", "season", "date"]], on="game_id")


def usage(ev_rows: pd.DataFrame, pp_rows: pd.DataFrame, dates: pd.Series) -> pd.DataFrame:
    """Minutes per player and game: 5v5 (ev5), 5-on-4 (pp), 4-on-5 (pk), from the regression rows."""
    def mins(rows, side):
        return rows[["game_id", side, "w"]].explode(side).groupby(["game_id", side])["w"].sum() / 60
    u = pd.concat([mins(ev_rows, "off").rename("ev5"), mins(pp_rows, "off").rename("pp"),
                   mins(pp_rows, "def").rename("pk")], axis=1).fillna(0)
    u.index.names = ["game_id", "player_id"]
    u = u.reset_index()
    u["player_id"] = u["player_id"].astype(int)
    u["date"] = u["game_id"].map(dates)
    return u


# ---------------------------------------------------------------- snapshots

def _prior_only(fit: dict, shrink: float) -> tuple[pd.Series, pd.Series]:
    r = R.ratings(fit).set_index("player_id")
    return r["off_xgf60"] * shrink, r["def_xga60"] * shrink


def prior_fits(ev_rows: pd.DataFrame, pp_rows: pd.DataFrame, rapm_seasons: list[int]) -> dict:
    """season -> (5v5 fit, PP fit) of the full previous season, chained from the first of rapm_seasons."""
    prior_fit = {}
    e_prev = p_prev = None
    for s in rapm_seasons:
        er, pr = ev_rows[ev_rows["season"] == s], pp_rows[pp_rows["season"] == s]
        if e_prev is not None:
            prior_fit[s] = (e_prev, p_prev)
        e_prev = R.fit_ridge(er, R.LAMBDA_FIRST if e_prev is None else R.LAMBDA_PRIOR,
                             prior=None if e_prev is None else R.as_prior(e_prev, R.PRIOR_SHRINK))
        p_prev = R.fit_ridge(pr, R.LAMBDA_PP, prior=None if p_prev is None else R.as_prior(p_prev, R.PRIOR_SHRINK_PP))
    return prior_fit


def snapshots(seasons: list[int], lineups: pd.DataFrame, shots: pd.DataFrame, ev_rows: pd.DataFrame,
              pp_rows: pd.DataFrame, use: pd.DataFrame, rapm_seasons: list[int],
              priors: dict | None = None) -> dict:
    """Rating snapshots every SNAPSHOT_DAYS for `seasons`, each from games before its date only.

    rapm_seasons: seasons with stints, in order; the first is the chain's start (needs no prior), so RAPM
    snapshots exist from the second one on. shots, ev_rows, pp_rows and use need a `date` column.
    priors: prior_fits(...) if already computed."""
    prior_fit = priors if priors is not None else prior_fits(ev_rows, pp_rows, rapm_seasons)
    out = {}
    for season in seasons:
        sd = lineups.loc[lineups["season"] == season, "date"]
        for d in pd.date_range(sd.min(), sd.max() + pd.Timedelta(days=1), freq=f"{SNAPSHOT_DAYS}D"):
            out[d] = snapshot(d, season, lineups, shots, ev_rows, pp_rows, use, prior_fit.get(season))
    return out


def snapshot(d, season, lineups, shots, ev_rows, pp_rows, use, prior) -> dict:
    s = {"date": d, "season": season}
    before = shots[shots["date"] < d]
    ss = FN.shooter_seasons(before)
    s["fin_r"] = FN.estimate(ss, season if (ss["season"] == season).any() else season - 10001).set_index("player_id")
    s["fin"] = s["fin_r"]["f"]
    gs = GL.goalie_seasons(before)
    s["q_r"] = GL.estimate(gs, season if (gs["season"] == season).any() else season - 10001, GL.K, GL.DECAY) \
        .set_index("player_id")
    s["q"] = s["q_r"]["f"]
    lo = d - pd.Timedelta(days=WINDOW_DAYS)
    recent = before[(before["date"] >= lo) & (before["state"] != "EN")]
    ixg = recent.groupby("shooter")["xg"].sum()
    ixg.index = ixg.index.astype(int)
    lr = lineups[(lineups["date"] < d) & (lineups["date"] >= lo)]
    gp = pd.Series([p for t in pd.concat([lr["home_sk"], lr["away_sk"]]) for p in t], dtype="int64").value_counts()
    s["ixg_pg"] = (ixg / gp.reindex(ixg.index)).dropna() if len(gp) else ixg * 0
    if prior is not None:
        e_p, p_p = prior
        o, df = _prior_only(e_p, R.PRIOR_SHRINK)
        s["ev_prior"] = o + df
        s["pp_prior"], s["pk_prior"] = _prior_only(p_p, R.PRIOR_SHRINK_PP)
        er = ev_rows[(ev_rows["season"] == season) & (ev_rows["date"] < d)]
        pr = pp_rows[(pp_rows["season"] == season) & (pp_rows["date"] < d)]
        # the full ratings tables (with standard errors and TOI) are kept for the player export
        s["ev_off_prior"], s["ev_def_prior"] = o, df
        if len(er):
            s["ev_r"] = R.ratings(R.fit_ridge(er, R.LAMBDA_PRIOR, prior=R.as_prior(e_p, R.PRIOR_SHRINK))) \
                .set_index("player_id")
            s["ev"] = s["ev_r"]["net_xg60"]
        else:
            s["ev"] = s["ev_prior"]
        if len(pr):
            r = R.ratings(R.fit_ridge(pr, R.LAMBDA_PP, prior=R.as_prior(p_p, R.PRIOR_SHRINK_PP))).set_index("player_id")
            s["pp_r"] = r
            s["pp"], s["pk"] = r["off_xgf60"], r["def_xga60"]
        else:
            s["pp"], s["pk"] = s["pp_prior"], s["pk_prior"]
    ru = use[(use["date"] < d) & (use["date"] >= lo)]
    s["use"] = ru.groupby("player_id")[["ev5", "pp", "pk"]].mean()
    return s


# ---------------------------------------------------------------- strength

def _get(s: dict, key: str, p: int) -> float:
    v = s.get(key)
    x = v.get(p, np.nan) if v is not None else np.nan
    if np.isnan(x) and s.get(key + "_prior") is not None:
        x = s[key + "_prior"].get(p, np.nan)
    return 0.0 if np.isnan(x) else float(x)


def skater_parts(s: dict, skaters) -> dict[int, dict[str, float]]:
    """Each dressed skater's goals per game (ev, pp, pk, fin) in this lineup, by the ratings of snapshot `s`.

    The one place a lineup is valued: played games (team_strength), tonight's forecasts (pregame.py) and the backtests
    (lineup_backtest.Strength) all come through here."""
    us = s["use"]
    ev_m = np.array([us["ev5"].get(p, np.nan) for p in skaters], dtype=float)
    ev_m = np.where(np.isnan(ev_m), np.nanmedian(us["ev5"]) if len(us) else 13.5, ev_m)
    pp_m = np.nan_to_num(np.array([us["pp"].get(p, 0.0) for p in skaters], dtype=float))
    pk_m = np.nan_to_num(np.array([us["pk"].get(p, 0.0) for p in skaters], dtype=float))
    if ev_m.sum() > 0:
        ev_m *= 5 * EV_MIN / ev_m.sum()
    if pp_m.sum() > 0:
        pp_m *= 5 * PP_MIN / pp_m.sum()
    if pk_m.sum() > 0:
        pk_m *= 4 * PP_MIN / pk_m.sum()
    rapm = "ev" in s
    return {p: {"ev": _get(s, "ev", p) * e / 60 if rapm else 0.0, "pp": _get(s, "pp", p) * m / 60 if rapm else 0.0,
                "pk": _get(s, "pk", p) * k / 60 if rapm else 0.0,
                "fin": (s["fin"].get(p, 1.0) - 1) * s["ixg_pg"].get(p, 0.0)}
            for p, e, m, k in zip(skaters, ev_m, pp_m, pk_m)}


def goalie_strength(s: dict, goalie, xga_pg: float) -> float:
    """Goals per game the goalie saves against an average one; an unknown goalie counts as average."""
    return (1 - s["q"].get(goalie, 1.0)) * xga_pg


def team_strength(s: dict, skaters, goalie, xga_pg: float) -> dict[str, float]:
    parts = skater_parts(s, skaters).values()
    out = {k: sum(v[k] for v in parts) for k in ("ev", "pp", "pk", "fin")}
    out["gk"] = goalie_strength(s, goalie, xga_pg)
    out["skaters"] = out["ev"] + out["pp"] + out["pk"] + out["fin"]
    out["total"] = out["skaters"] + out["gk"]
    return out


def usual_strengths(lineups: pd.DataFrame, s: dict, xga_pg: float, season: int, games: int = USUAL_GAMES) -> pd.DataFrame:
    """Each team's usual lineup in goals per game: the lineups (skaters and starting goalie) of its last `games` games this
    season, all valued with the one snapshot `s`, then averaged. So it moves with who plays and with today's ratings, never
    with what a player was rated in October. A team with no game this season has no row."""
    L = lineups[lineups["season"] == season].sort_values(["date", "game_id"])
    sides = pd.concat([L[["date", "game_id", side, f"{side}_sk", f"{side}_g"]].set_axis(["date", "game_id", "team", "sk", "g"], axis=1)
                       for side in ("home", "away")]).sort_values(["date", "game_id"])
    rows = []
    for team, g in sides.groupby("team"):
        v = pd.DataFrame([team_strength(s, r.sk, r.g, xga_pg) for r in g.tail(games).itertuples(index=False)])
        rows.append({"team": team, "season": season, "games": len(v), **v[["skaters", "gk", "total"]].mean().to_dict()})
    return pd.DataFrame(rows, columns=["team", "season", "games", "skaters", "gk", "total"])


def game_strengths(lineups: pd.DataFrame, snaps: dict, xga_pg: float, typical_games: int = 10) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Per team-game strengths (with the team's typical strength over its previous games) and per game
    home-minus-away differences (d_*), for every game on or after the first snapshot."""
    dates = sorted(snaps)
    L = lineups[lineups["date"] >= dates[0]].sort_values(["date", "game_id"])
    idx = np.searchsorted(np.array(dates, dtype="datetime64[ns]"), L["date"].to_numpy(dtype="datetime64[ns]"), side="right") - 1
    rows = []
    for (r, i) in zip(L.itertuples(index=False), idx):
        s = snaps[dates[i]]
        for side, team, sk, g in (("h", r.home, r.home_sk, r.home_g), ("a", r.away, r.away_sk, r.away_g)):
            rows.append({"game_id": r.game_id, "side": side, "team": team, "date": r.date, "season": r.season,
                         **team_strength(s, sk, g, xga_pg)})
    T = pd.DataFrame(rows).sort_values(["team", "date", "game_id"])
    for c in ("skaters", "gk", "total"):
        T[f"typ_{c}"] = T.groupby("team")[c].transform(lambda x: x.shift(1).rolling(typical_games, min_periods=3).mean())
        T[f"dev_{c}"] = T[c] - T[f"typ_{c}"]
    h, a = T[T["side"] == "h"].set_index("game_id"), T[T["side"] == "a"].set_index("game_id")
    G = pd.DataFrame(index=h.index)
    for c in ("ev", "pp", "pk", "fin", "gk", "skaters", "total", "dev_skaters", "dev_gk", "dev_total"):
        G["d_" + c] = h[c] - a.loc[h.index, c]
    return T, G.reset_index()
