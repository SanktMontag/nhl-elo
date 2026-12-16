"""`nhl xg history`: earlier seasons and the age / games-played comparison groups for the player pages.

Run once a summer, after a season ends (it is not part of the nightly job). Writes to output/players/:

    career_history.csv  one row per skater per season, 2010-11 to the season before the site's season tables:
                        games, goals, assists, minutes and ixG (raw, as in skaters_<season>.csv)
    career.json         forwards only. `age`: points and ixG per 60 of every forward season (20+ games) by age on
                        Sept 15. `games`: the same through each forward's first N career games (every 10 games to
                        100, every 25 to 300, then every 50), for debuts from 2010-11. `players`: each forward's
                        own earlier seasons, checkpoints and career totals.
                        ixG here is scaled so league ixG equals league goals in every season.
                        `impact`: 5v5 Impact of every forward season (200+ minutes) by age, from a rating chain
                        run from 2010-11 (the first season has no prior, so it is left out).

Totals come from the NHL stats API (all situations, regular season); ixG from our own shot models.
"""

from __future__ import annotations

import datetime as dt
import gzip
import json
import threading
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote

import pandas as pd

from ..config import CACHE_DIR
from . import rapm as R
from .export import FIRST_TABLE_SEASON, OUT
from .io import write_csv, write_json
from .pbp import fetch_pbp, final_games
from .pipeline import _seasons, fetch_shifts, scored_shots, season_stints

FIRST_SEASON = 20102011
MIN_GP = 20                      # a season needs this many games to join an age group
MIN_5V5 = 200                    # and this many 5v5 minutes to join an Impact group
STATS = "https://api.nhle.com/stats/rest/en/skater/"
CACHE = CACHE_DIR / "career"


def age_on(birth: str, day: str) -> float:
    return (dt.date.fromisoformat(day[:10]) - dt.date.fromisoformat(birth)).days / 365.25


def season_age(birth: str, season: int) -> int:
    """Age in whole years on Sept 15 of the season's start year."""
    b = dt.date.fromisoformat(birth)
    return season // 10000 - b.year - ((9, 15) < (b.month, b.day))


def is_checkpoint(n: int) -> bool:
    """The career-game marks, spaced further apart as careers get long (same rule in web/src/lib/career.ts)."""
    return n > 0 and n % (10 if n <= 100 else 25 if n <= 300 else 50) == 0


def checkpoints(rows: list[tuple], birth: str) -> dict[int, list[float]]:
    """rows: (date, seconds, points, ixg) per game in order -> {games: [age, points/60, ixg/60]}."""
    out, secs, pts, x = {}, 0.0, 0.0, 0.0
    for n, (day, s, p, ixg) in enumerate(rows, 1):
        secs, pts, x = secs + s, pts + p, x + ixg
        if is_checkpoint(n) and secs:
            out[n] = [round(age_on(birth, day), 2), round(pts * 3600 / secs, 3), round(x * 3600 / secs, 3)]
    return out


def impact_ratings(seasons: list[int], shots: pd.DataFrame, current: int, workers: int = 4) -> dict[int, pd.DataFrame]:
    """season -> end-of-season 5v5 ratings, each season's fit starting from the one before (rapm.fit_chain)."""
    reg = final_games(seasons[0])
    reg = reg[(reg["game_type"] == 2) & reg["season"].isin(seasons)]
    print(f"  shift charts: {fetch_shifts(reg, workers)} games without one", flush=True)
    out, prior = {}, None
    for s in seasons:
        rows, _ = season_stints(s, current, shots)
        fit = R.fit_ridge(rows, R.LAMBDA_FIRST if prior is None else R.LAMBDA_PRIOR, prior=prior)
        prior = R.as_prior(fit, R.PRIOR_SHRINK)
        out[s] = R.ratings(fit).set_index("player_id")
        print(f"  ratings {s}", flush=True)
    return out


def _paged(client, report: str, expr: str, per_game: bool = False) -> list[dict]:
    sort = '[{"property":"gameDate"},{"property":"gameId"}]' if per_game else '[{"property":"playerId"}]'
    out, start = [], 0
    while True:
        url = f"{STATS}{report}?limit=100&start={start}&sort={quote(sort)}&cayenneExp={quote(expr)}"
        if per_game:
            url += "&isGame=true&isAggregate=false"
        r = client._download(url)
        out += r["data"]
        start += 100
        if start >= r["total"]:
            return out


def build_history(workers: int = 3) -> None:
    from ..api import Client

    games = final_games(20052006)
    fetch_pbp(games, workers=workers)
    current = int(games["season"].max())
    last = current - 10001                        # comparison groups hold finished seasons only
    seasons = _seasons(FIRST_SEASON, last)

    shots = []
    for s in seasons:
        u = scored_shots(s, current)
        u = u.loc[(u["game_type"] == 2) & u["xg"].notna()]
        shots.append(u)
        print(f"  shots {s}", flush=True)
    shots = pd.concat(shots, ignore_index=True)
    CACHE.mkdir(parents=True, exist_ok=True)
    impact = impact_ratings(seasons, shots, current, workers)
    totals = shots.groupby("season")[["goal", "xg"]].sum()
    scale = (totals["goal"] / totals["xg"]).to_dict()
    shots = shots.dropna(subset=["shooter"]).astype({"shooter": "int64"})
    season_x = shots.groupby(["season", "shooter"])["xg"].sum().to_dict()
    shots["x_scaled"] = shots["xg"] * shots["season"].map(scale)
    game_x = shots.groupby(["shooter", "game_id"])["x_scaled"].sum().to_dict()

    client = Client()
    history, born, debut, age_groups, players = [], {}, {}, {}, {}
    for s in seasons:
        expr = f"seasonId={s} and gameTypeId=2"
        bios = {r["playerId"]: r for r in _paged(client, "bios", expr)}
        toi = {r["playerId"]: r["timeOnIce"] for r in _paged(client, "timeonice", expr)}
        for r in _paged(client, "summary", expr):
            pid, secs = r["playerId"], toi.get(r["playerId"])
            bio = bios.get(pid, {})
            if not secs:
                continue
            raw = float(season_x.get((s, pid), 0.0))
            if s < FIRST_TABLE_SEASON:
                history.append((s, pid, (r.get("teamAbbrevs") or "").replace(",", "/"), r["positionCode"],
                                r["gamesPlayed"], r["goals"], r["assists"], round(secs / 60, 1), round(raw, 3)))
            if r["positionCode"] not in ("C", "L", "R") or not bio.get("birthDate"):
                continue
            born[pid], debut[pid] = bio["birthDate"], bio.get("firstSeasonForGameType") or 0
            p60, x60 = round(r["points"] * 3600 / secs, 3), round(raw * scale[s] * 3600 / secs, 3)
            players.setdefault(pid, {"s": []})["s"].append([s, season_age(born[pid], s), r["gamesPlayed"], p60, x60])
            if r["gamesPlayed"] >= MIN_GP:
                g = age_groups.setdefault(season_age(born[pid], s), [])
                g.append([pid, p60, x60])
        print(f"  totals {s}", flush=True)

    local = threading.local()
    CACHE.mkdir(parents=True, exist_ok=True)

    def career_games(pid: int) -> tuple[int, list[tuple]]:
        path = CACHE / f"{pid}_{last}_all.json.gz"
        if path.exists():
            with gzip.open(path, "rt") as f:
                rows = json.load(f)
        else:
            if not hasattr(local, "c"):
                local.c = Client()
            expr = f"playerId={pid} and gameTypeId=2 and seasonId<={last}"
            secs = _paged(local.c, "timeonice", expr, per_game=True)
            pts = {r["gameId"]: r["points"] for r in _paged(local.c, "summary", expr, per_game=True)}
            rows = [(r["gameDate"], r["gameId"], r["timeOnIce"], pts[r["gameId"]]) for r in secs if r["gameId"] in pts]
            with gzip.open(path, "wt") as f:
                json.dump(rows, f)
        return pid, [(day, s, p, float(game_x.get((pid, gid), 0.0))) for day, gid, s, p in rows]

    impact_groups: dict[int, list] = {}
    for s, r in impact.items():
        for pid, v, se, mins in zip(r.index, r["net_xg60"], r["net_se"], r["toi_5v5"]):
            pid = int(pid)
            if pid not in born or mins < MIN_5V5:     # born: forwards only
                continue
            age = season_age(born[pid], s)
            players[pid].setdefault("i", []).append([s, age, round(float(v), 3), round(float(se), 3), round(float(mins))])
            if s > seasons[0]:
                impact_groups.setdefault(age, []).append([pid, round(float(v), 3)])

    pools: dict[int, list] = {}
    todo = [p for p, d in debut.items() if d >= FIRST_SEASON]
    with ThreadPoolExecutor(workers) as ex:
        for pid, rows in ex.map(career_games, todo):
            cp = checkpoints(rows, born[pid])
            for n, v in cp.items():
                pools.setdefault(n, []).append([pid, *v])
            me = players[pid]
            me["cp"] = cp
            me["t"] = [len(rows), round(sum(r[1] for r in rows)), sum(r[2] for r in rows),   # this season's
                       round(sum(r[3] for r in rows), 3)]                                    # games add to these

    OUT.mkdir(parents=True, exist_ok=True)
    cols = ["season", "player_id", "team", "pos", "gp", "g", "a", "toi", "ixg"]
    write_csv(pd.DataFrame(history, columns=cols).sort_values(["season", "player_id"]), OUT / "career_history.csv")
    write_json({"through": last, "min_gp": MIN_GP, "min_5v5": MIN_5V5, "age": age_groups, "impact": impact_groups,
                "games": pools, "players": players},
               OUT / "career.json")
    print(f"career_history.csv: {len(history)} rows; career.json: {len(players)} forwards")
