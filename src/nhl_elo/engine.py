"""Replay every season since first_season as one rating chain and write the output tables.

Ratings are keyed by franchise (after continuations), so relocations and renames keep their rating.
Between seasons every rating is pulled toward the mean (method `season.offseason_regression`);
expansion franchises start at mean + new_team_offset.
"""

from __future__ import annotations

import hashlib
import inspect
import json
import shutil
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

import numpy as np
import pandas as pd

from .config import GAME_LINEUP_CSV, GAME_XG_CSV, DATA_DIR, GAMES_CSV, OUTPUT_DIR, load_settings, season_label
from .fetch import load_divisions, load_games, load_teams
from .methods import Game, Method, get_method

RESULT_CODE = {("REG", True): "W", ("REG", False): "L", ("OT", True): "OTW", ("OT", False): "OTL",
               ("SO", True): "SOW", ("SO", False): "SOL"}
GAME_TYPE = {2: "REG", 3: "PO"}


@dataclass
class ChainResult:
    team_games: pd.DataFrame       # empty in light mode
    games: pd.DataFrame            # empty in light mode
    season_start: dict[int, dict[int, float]]
    season_end: dict[int, dict[int, float]]
    final: dict[int, float]
    scored: pd.DataFrame           # one row per played game: season, game_type, e, s, home_win


XG_COLS = ("xgf", "fxgf", "xgf_5v5", "fxgf_5v5")


def load_game_xg(path: Path = GAME_XG_CSV) -> dict[int, dict[str, float]]:
    """game_id -> {"home_fxgf": .., "away_fxgf": .., ...} from output/xg/game_xg.csv (`nhl xg build`).

    Empty if the file is missing; methods then fall back to the result alone."""
    if not path.exists():
        return {}
    x = pd.read_csv(path, usecols=["game_id", "is_home", *XG_COLS])
    h = x.loc[x["is_home"]].set_index("game_id")[list(XG_COLS)].add_prefix("home_")
    a = x.loc[~x["is_home"]].set_index("game_id")[list(XG_COLS)].add_prefix("away_")
    both = h.join(a, how="inner")
    return {int(k): v for k, v in zip(both.index, both.to_dict("records"))}


_XG_CACHE: dict[int, dict[str, float]] | None = None
_LINEUP_CACHE: dict[int, float] | None = None


def load_game_lineup(path: Path = GAME_LINEUP_CSV) -> dict[int, float]:
    """game_id -> lineup strength difference, home minus away, in goals per game (output/xg/lineup_strength.csv)."""
    if not path.exists():
        return {}
    x = pd.read_csv(path, usecols=["game_id", "d_total"])
    return dict(zip(x["game_id"].astype(int), x["d_total"].astype(float)))


def _game_lineup() -> dict[int, float]:
    global _LINEUP_CACHE
    if _LINEUP_CACHE is None:
        _LINEUP_CACHE = load_game_lineup()
    return _LINEUP_CACHE


def _game_xg() -> dict[int, dict[str, float]]:
    global _XG_CACHE
    if _XG_CACHE is None:
        _XG_CACHE = load_game_xg()
    return _XG_CACHE


def load_game_prev_lineup(path: Path | None = None) -> dict[int, float]:
    """game_id -> home minus away lineup strength using each team's *previous* game's lineup and goalie: what could be
    known before puck drop (no injury news). A team with no earlier game counts as average (0)."""
    path = path or GAME_LINEUP_CSV.with_name("team_lineup_strength.csv")
    if not path.exists():
        return {}
    t = pd.read_csv(path, usecols=["game_id", "team", "side", "date", "total"]).sort_values(["team", "date", "game_id"])
    t["prev"] = t.groupby("team")["total"].shift(1).fillna(0.0)
    w = t.pivot(index="game_id", columns="side", values="prev").dropna()
    return {int(k): float(v) for k, v in (w["h"] - w["a"]).items()}


def typical_lineup(n: int = 10, before=None) -> dict[int, float]:
    """team_id -> mean lineup strength over its last n games (output/xg/team_lineup_strength.csv),
    counting only games before `before` (a date) if given — so a backtest sees no later lineups."""
    path = GAME_LINEUP_CSV.with_name("team_lineup_strength.csv")
    if not path.exists():
        return {}
    t = pd.read_csv(path, usecols=["team", "date", "game_id", "total"], parse_dates=["date"]).sort_values(["date", "game_id"])
    if before is not None:
        t = t[t["date"] < pd.Timestamp(before)]
    return t.groupby("team")["total"].apply(lambda x: x.tail(n).mean()).to_dict()


PREGAME_NEAR_DAYS = 14   # horizon test: the last known lineup beat the last-10 mean at 1, 3, 7 and 14 days, with no fade
PREGAME_FAR_WEIGHT = 0.5  # beyond that (untested) and for season-long simulation: half last lineup, half 30-game mean


def pregame_lineup(weight: float = 1.0, before=None) -> dict[int, float]:
    """team_id -> lineup strength for games not yet played: weight * (last game's lineup) + (1 - weight) * (mean of the
    last 30 games), from output/xg/team_lineup_strength.csv. weight 1.0 is the last known lineup (used for the next
    PREGAME_NEAR_DAYS days); the research is in claude/injury-backtest-results.md. Scoring of played games is unchanged (hindsight)."""
    path = GAME_LINEUP_CSV.with_name("team_lineup_strength.csv")
    if not path.exists():
        return {}
    t = pd.read_csv(path, usecols=["team", "date", "game_id", "total"], parse_dates=["date"]).sort_values(["date", "game_id"])
    if before is not None:
        t = t[t["date"] < pd.Timestamp(before)]
    last = t.groupby("team")["total"].last()
    slow = t.groupby("team")["total"].apply(lambda x: x.tail(30).mean())
    return (weight * last + (1 - weight) * slow).to_dict()


def _season_start_fn(method: Method):
    """method.season_start as f(rating, season). Methods written before season_start took a season
    (`season_start(self, rating)`) still work: they are called without it."""
    try:
        params = inspect.signature(method.season_start).parameters.values()
    except (TypeError, ValueError):
        return method.season_start
    positional = [p for p in params if p.kind in (p.POSITIONAL_ONLY, p.POSITIONAL_OR_KEYWORD)]
    if len(positional) >= 2 or any(p.kind == p.VAR_POSITIONAL for p in params):
        return method.season_start
    return lambda rating, season: method.season_start(rating)


def win_pct(p: float) -> float:
    """A win chance in percent for the output files. Four decimals, because the site rounds it to a whole number:
    rounding here first made some pairs read 37% and 64% (36.55 → 36.5, 63.45 → 63.5)."""
    return round(p * 100, 4)


def delta_parts(delta: float, xg_delta: float | None) -> tuple[float | None, float | None]:
    """A rating change split into (result, xG) at one decimal. The result part is taken from the rounded figures,
    so the two always add up to the change shown. (None, None) when the game was rated without xG."""
    if xg_delta is None:
        return None, None
    xg = round(xg_delta, 1)
    return round(round(delta, 1) - xg, 1), xg


def replay(games: pd.DataFrame, method: Method, light: bool = False,
           names: dict[int, str] | None = None, xg: dict[int, dict[str, float]] | None = None) -> ChainResult:
    """Apply `method` to every final game in date order, season by season.

    games: GAME_COLS rows (see fetch.py), any order; non-final rows only register teams for their season.
    names: team_id -> display name (light=False only).
    scored.e_pre: in lineup seasons, the home chance using each team's previous lineup instead of the dressed one.
    xg: game_id -> per-game xG (load_game_xg). Loaded automatically when the method uses xG; passed to
        method.update as ctx["xg"] (None for games without xG, e.g. before 2009-10).
    """
    names = names or {}
    if xg is None and getattr(method, "uses_xg", False):
        xg = _game_xg()
    xg = xg or {}
    lineup = _game_lineup() if getattr(method, "uses_lineup", False) else {}
    prev_lineup = load_game_prev_lineup() if lineup else {}
    games = games.sort_values(["date", "start_et", "game_id"], kind="stable")
    ratings: dict[int, float] = {}
    season_start: dict[int, dict[int, float]] = {}
    season_end: dict[int, dict[int, float]] = {}
    tg_rows, game_rows = [], []
    sc_season, sc_type, sc_e, sc_s, sc_win, sc_gid, sc_pre = [], [], [], [], [], [], []

    start = _season_start_fn(method)
    for season, sg in games.groupby("season", sort=True):
        for f in ratings:
            ratings[f] = start(ratings[f], season)
        in_season = set(sg["away_franchise"]) | set(sg["home_franchise"])
        for f in sorted(in_season - set(ratings)):
            ratings[f] = method.new_team_rating()
        season_start[season] = {f: ratings[f] for f in in_season}

        played = sg.loc[sg["state"] == "final"]
        cols = zip(played["away_franchise"], played["home_franchise"], played["away_score"],
                   played["home_score"], played["outcome"], played["game_type"], played["neutral"],
                   played["game_id"], played["date"], played["away_team_id"], played["home_team_id"])
        for af, hf, asc, hsc, oc, gt, neu, gid, d, at, ht in cols:
            g = Game(int(asc), int(hsc), oc, gt == 3, bool(neu))
            ra, rh = ratings[af], ratings[hf]
            ctx = None
            if xg or lineup:
                ctx = {"xg": xg.get(int(gid)), "lineup": lineup.get(int(gid)), "season": int(season)}
            u = method.update(ra, rh, g, ctx)
            # the same ratings, predicting with the previous game's lineups (lineup seasons only)
            pre = np.nan
            if int(gid) in prev_lineup and method.in_lineup_era(ctx):   # no previous-lineup data: not scored
                pre = method.expected_with_lineup(method.home_expected(ra, rh, g.neutral),
                                                  {"lineup": prev_lineup[int(gid)], "season": int(season)})
            sc_pre.append(pre)
            ratings[af] = ra + u.away_delta
            ratings[hf] = rh + u.home_delta
            sc_season.append(season)
            sc_type.append(gt)
            sc_e.append(u.home_expected)
            sc_s.append(u.home_score)
            sc_win.append(1.0 if hsc > asc else 0.0 if hsc < asc else 0.5)
            sc_gid.append(int(gid))
            if light:
                continue
            ds = d.strftime("%Y-%m-%d")
            home_parts = delta_parts(u.home_delta, u.home_xg_delta)
            game_rows.append({
                "game_id": gid, "Date": ds, "Game Type": GAME_TYPE.get(gt, gt),
                "Away": names.get(at, at), "Home": names.get(ht, ht),
                "Away Score": asc, "Home Score": hsc, "Outcome": oc, "Neutral": bool(neu),
                "Away ELO Prior": round(ra), "Home ELO Prior": round(rh),
                "Home Win %": win_pct(u.home_expected),
                "Home Delta": round(u.home_delta, 1),
                "Home Result Delta": home_parts[0], "Home xG Delta": home_parts[1],
                "Away ELO Post": round(ratings[af]), "Home ELO Post": round(ratings[hf]),
                "away_franchise": af, "home_franchise": hf,
            })
            away_parts = delta_parts(u.away_delta, None if u.home_xg_delta is None else -u.home_xg_delta)
            for side, fr, of, tid, oid, r, ro, gf, ga, e, delta, parts in (
                ("Home", hf, af, ht, at, rh, ra, hsc, asc, u.home_expected, u.home_delta, home_parts),
                ("Away", af, hf, at, ht, ra, rh, asc, hsc, 1 - u.home_expected, u.away_delta, away_parts),
            ):
                tg_rows.append({
                    "Date": ds, "Game Type": GAME_TYPE.get(gt, gt), "Team": names.get(tid, tid),
                    "ELO": round(r), "Opponent": names.get(oid, oid), "Opp ELO": round(ro),
                    "Side": side, "Win %": win_pct(e), "GF": gf, "GA": ga,
                    "Result": "T" if gf == ga else RESULT_CODE[(oc, gf > ga)],
                    "+/- ELO": round(delta, 1), "ELO Post Game": round(r + delta),
                    "+/- Result": parts[0], "+/- xG": parts[1],
                    "game_id": gid, "franchise": fr, "opp_franchise": of,
                })
        season_end[season] = {f: ratings[f] for f in in_season}

    scored = pd.DataFrame({"season": sc_season, "game_type": sc_type, "e": sc_e, "s": sc_s, "home_win": sc_win,
                           "game_id": sc_gid, "e_pre": sc_pre})
    return ChainResult(pd.DataFrame(tg_rows), pd.DataFrame(game_rows), season_start, season_end,
                       dict(ratings), scored)


# ---------------------------------------------------------------- scoring

def score(scored: pd.DataFrame) -> dict:
    """Prediction quality of E_home as a home-win probability (lower is better except pick_pct)."""
    d = scored.loc[scored["home_win"] != 0.5]
    e, w = d["e"].to_numpy(), d["home_win"].to_numpy()
    if not len(d):
        return {"games": 0}
    p = np.clip(np.where(w == 1, e, 1 - e), 1e-9, 1)
    return {
        "games": int(len(d)),
        "logloss": float(-np.mean(np.log(p))),
        "brier": float(np.mean((w - e) ** 2)),
        "pick_pct": float(np.mean((e > 0.5) == (w == 1))),
        "home_win_pred": float(np.mean(e)),
        "home_win_actual": float(np.mean(w)),
    }


def previous_lineup_score(scored: pd.DataFrame) -> dict:
    """pre_logloss / pre_brier / pre_pick_pct: score() of e_pre. Empty for seasons without lineups."""
    d = scored.dropna(subset=["e_pre"])
    if d.empty:
        return {}
    s = score(d.assign(e=d["e_pre"]))
    return {f"pre_{k}": s[k] for k in ("logloss", "brier", "pick_pct")}


def calibration(scored: pd.DataFrame) -> pd.DataFrame:
    """Favourite's predicted win probability vs how often favourites actually won."""
    d = scored.loc[scored["home_win"] != 0.5]
    e, w = d["e"].to_numpy(), d["home_win"].to_numpy()
    flip = e < 0.5
    df = pd.DataFrame({"e": np.where(flip, 1 - e, e), "w": np.where(flip, 1 - w, w)})
    df["bin"] = pd.cut(df["e"], [0.5, 0.55, 0.6, 0.65, 0.7, 0.8, 1.0], include_lowest=True)
    return df.groupby("bin", observed=True).agg(n=("w", "size"), predicted=("e", "mean"), actual=("w", "mean")).round(3)


# ---------------------------------------------------------------- full run

@dataclass
class RunResult:
    method: Method
    out_dir: Path
    current_season: int
    ratings: pd.DataFrame
    accuracy: pd.DataFrame
    meta: dict


def run(method_name: str | None = None, write: bool = True) -> RunResult:
    """Recompute every season with method_name (default: settings.default_method) into output/<method>/."""
    settings = load_settings()
    method = get_method(method_name or settings.default_method)
    games = load_games()
    games = games.loc[games["season"] >= settings.first_season]
    teams = load_teams()
    divisions = load_divisions()
    names = dict(zip(teams["team_id"], teams["name"]))
    abbrev = dict(zip(teams["team_id"], teams["tricode"]))
    fr_name = dict(zip(teams["rating_franchise"], teams["franchise_name"]))

    rr = replay(games, method, names=names)
    seasons = sorted(games["season"].unique())
    current = int(seasons[-1])

    out = OUTPUT_DIR / method.name
    tables: dict[int, dict[str, pd.DataFrame]] = {}
    history, accuracy = [], []
    for season in seasons:
        season = int(season)
        sg = games.loc[games["season"] == season]
        div = divisions.loc[divisions["season"] == season].set_index("franchise")
        # latest team id per franchise this season (for its name that season)
        side = pd.concat([sg[["date", "away_franchise", "away_team_id"]].set_axis(["date", "f", "t"], axis=1),
                          sg[["date", "home_franchise", "home_team_id"]].set_axis(["date", "f", "t"], axis=1)])
        team_of = side.sort_values("date").drop_duplicates("f", keep="last").set_index("f")["t"].to_dict()
        tg = rr.team_games.loc[rr.team_games["game_id"].isin(set(sg["game_id"]))] if len(rr.team_games) \
            else pd.DataFrame(columns=["franchise", "Game Type", "Result", "GF", "GA", "ELO Post Game"])

        rows = []
        for f, end in rr.season_end[season].items():
            mine = tg.loc[tg["franchise"] == f]
            reg, po = mine.loc[mine["Game Type"] == "REG"], mine.loc[mine["Game Type"] == "PO"]
            res = reg["Result"]
            start = rr.season_start[season][f]
            peak = mine["ELO Post Game"].max() if len(mine) else round(start)
            rows.append({
                "franchise": f, "Team": names.get(team_of[f], fr_name.get(f)), "Abbrev": abbrev.get(team_of[f], ""),
                "Conference": div["conference"].get(f, "") if len(div) else "",
                "Division": div["division"].get(f, "") if len(div) else "",
                "ELO": round(end), "GP": len(reg),
                "W": int(res.isin(["W", "OTW", "SOW"]).sum()), "L": int((res == "L").sum()),
                "OTL": int(res.isin(["OTL", "SOL"]).sum()),
                "PTS": int(2 * res.isin(["W", "OTW", "SOW"]).sum() + res.isin(["OTL", "SOL"]).sum()),
                "GF": int(reg["GF"].sum()), "GA": int(reg["GA"].sum()),
                "PO W": int((po["GF"] > po["GA"]).sum()), "PO L": int((po["GF"] < po["GA"]).sum()),
                "Start ELO": round(start), "Peak ELO": int(peak), "Season +/-": round(end - start),
            })
        ratings = pd.DataFrame(rows).sort_values(["ELO", "Team"], ascending=[False, True], kind="stable").reset_index(drop=True)
        ratings.insert(0, "Rank", ratings.index + 1)
        for r in ratings.to_dict("records"):
            history.append({"season": season, "Season": season_label(season), "franchise": r["franchise"],
                            "Franchise": fr_name.get(r["franchise"], r["Team"]), "Team": r["Team"],
                            "Rank": r["Rank"], "Start ELO": r["Start ELO"], "End ELO": r["ELO"],
                            "Peak ELO": r["Peak ELO"], "GP": r["GP"], "W": r["W"], "L": r["L"],
                            "OTL": r["OTL"], "PTS": r["PTS"], "PO W": r["PO W"], "PO L": r["PO L"]})

        mine_scored = rr.scored.loc[rr.scored["season"] == season]
        sc = score(mine_scored)
        if sc["games"]:
            accuracy.append({"season": season, "Season": season_label(season), **sc, **previous_lineup_score(mine_scored)})

        preds = pd.DataFrame()
        if season == current:
            up = sg.loc[sg["state"] != "final"]
            uses = getattr(method, "uses_lineup", False)
            near = pregame_lineup(1.0) if uses else {}
            far = pregame_lineup(PREGAME_FAR_WEIGHT) if uses else {}
            try:
                from .pregame import upcoming_strengths
                grows: list = []
                pg = upcoming_strengths(games, sg.loc[sg["state"] == "final", "date"].max() + pd.Timedelta(days=1), PREGAME_NEAR_DAYS, goalie_rows=grows) if uses else {}
                if grows:   # projected starters for the site's previews (committed under data/ with the other lineup files)
                    pd.DataFrame(grows).to_csv(DATA_DIR / "goalie_projection.csv", index=False)
            except Exception as ex:   # never block the nightly: fall back to the last-lineup path
                print(f"pregame lineup model skipped ({type(ex).__name__}: {ex})")
                pg = {}
            today = sg.loc[sg["state"] == "final", "date"].max() + pd.Timedelta(days=1) if (sg["state"] == "final").any() else up["date"].min()
            prow = []
            for g in up.itertuples(index=False):
                ra, rh = rr.final[g.away_franchise], rr.final[g.home_franchise]
                e = method.home_expected(ra, rh, bool(g.neutral))
                typical = near if (g.date - today).days <= PREGAME_NEAR_DAYS else far
                th = ta = None
                if typical:   # the lineup isn't known yet: assume the last known one (fading to typical beyond 14 days)
                    th, ta = typical.get(g.home_team_id), typical.get(g.away_team_id)
                    if (g.game_id, g.home) in pg and (g.game_id, g.away) in pg:   # injury-adjusted lineup + goalie probabilities
                        th, ta = pg[(g.game_id, g.home)], pg[(g.game_id, g.away)]
                    if th is not None and ta is not None:
                        e = method.expected_with_lineup(e, {"lineup": th - ta, "season": season})
                prow.append({"Date": g.date.strftime("%Y-%m-%d"), "Game Type": GAME_TYPE.get(g.game_type),
                             "Away": names[g.away_team_id], "Home": names[g.home_team_id],
                             "Away ELO": round(ra), "Home ELO": round(rh),
                             "Away Win %": win_pct(1 - e), "Home Win %": win_pct(e),
                             "game_id": g.game_id,
                             # each side's assumed lineup strength (goals/game vs an average lineup), as used in the chance
                             "Away Lineup": None if ta is None else round(ta, 4), "Home Lineup": None if th is None else round(th, 4)})
            preds = pd.DataFrame(prow, columns=["Date", "Game Type", "Away", "Home", "Away ELO", "Home ELO",
                                                "Away Win %", "Home Win %", "game_id", "Away Lineup", "Home Lineup"])
        tables[season] = {"ratings": ratings, "team_games": tg.reset_index(drop=True),
                          "games": rr.games.loc[rr.games["game_id"].isin(set(sg["game_id"]))],
                          "predictions": preds}

    accuracy_df = pd.DataFrame(accuracy)
    scored_from = rr.scored.loc[rr.scored["season"] >= settings.score_from]
    played = games.loc[games["state"] == "final"]
    cur_played = played.loc[played["season"] == current]
    meta = {
        "method": method.name, "method_description": method.description, "params": method.cfg,
        "params_hash": method.params_hash(), "first_season": settings.first_season,
        "current_season": current, "current_season_label": season_label(current),
        "seasons": [int(s) for s in seasons],
        "games_played": int(len(played)), "games_played_current": int(len(cur_played)),
        "games_upcoming": int(((games["state"] != "final") & (games["season"] == current)).sum()),
        "last_game": cur_played["date"].max().strftime("%Y-%m-%d") if len(cur_played) else None,
        "score": score(scored_from), "score_from": settings.score_from,
        "games_sha256": _sha(GAMES_CSV), "generated_at": datetime.now().isoformat(timespec="seconds"),
    }

    if write:
        # Overwrite in place rather than clearing the folder: the simulation files in each season folder
        # (simulation*.csv, written by `nhl simulate`) keep a history that can't be rebuilt from here.
        for season, t in tables.items():
            d = out / str(season)
            d.mkdir(parents=True, exist_ok=True)
            for name, df in t.items():
                if name == "predictions" and df.empty:
                    (d / "predictions.csv").unlink(missing_ok=True)
                    continue
                df.to_csv(d / f"{name}.csv", index=False)
        for d in out.iterdir():
            if d.is_dir() and d.name.isdigit() and int(d.name) not in tables:
                shutil.rmtree(d)  # a season no longer in the data (e.g. first_season moved)
        pd.DataFrame(history).to_csv(out / "history.csv", index=False)
        accuracy_df.round(4).to_csv(out / "accuracy.csv", index=False)
        # lineup seasons: the chances given by the previous game's lineups, as on the accuracy page
        calibration(scored_from.assign(e=scored_from["e_pre"].fillna(scored_from["e"]))).reset_index().assign(bin=lambda x: x["bin"].astype(str)) \
            .to_csv(out / "calibration.csv", index=False)
        (out / "run_meta.json").write_text(json.dumps(meta, indent=2, default=str))

    return RunResult(method, out, current, tables[current]["ratings"], accuracy_df, meta)


def _sha(path: Path) -> str | None:
    return hashlib.sha256(path.read_bytes()).hexdigest()[:16] if path.exists() else None
