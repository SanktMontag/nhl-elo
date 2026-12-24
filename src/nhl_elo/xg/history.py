"""`nhl xg history`: earlier seasons and the age / games-played comparison groups for the player pages.

Runs once a year, after the next season has started (.github/workflows/career-history.yml, not the nightly job). Writes to output/players/:

    career_history.csv  one row per skater per season, 2010-11 to the season before the site's season tables:
                        games, goals, assists, minutes, ixG (raw), 5v5 xGF% and Rel xGF%, all as in
                        skaters_<season>.csv
    goalie_history.csv  one row per goalie per season, 2010-11 on: games, shots on goal faced, GA, xGA and talent at
                        season's end (see goalie_history)
    traded_seasons.csv, franchise_skaters.csv   totals with each franchise (see franchise.py)
    career.json         forwards; career_d.json is the same for defencemen. `age`: points and ixG per 60 of every season (20+ games) by age on
                        Sept 15. `games`: the same through each player's first N career games (every 10 games to
                        100, every 25 to 300, then every 50), for debuts from 2010-11. `players`: each player's
                        own earlier seasons, checkpoints and career totals.
                        ixG here is scaled so league ixG equals league goals in every season.
                        `impact`: 5v5 Impact (combined, offence, defence) of every season (200+ minutes) by age, from a rating chain
                        run from 2010-11 (the first season has no prior, so it is left out).
                        `projection`: what the next season usually looks like (see `projection` below).
                        `typical`: the median career at the position (games, age in the last season), from
                        players of 10+ games who debuted 2000-01 or later and at least 12 seasons ago.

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
from . import franchise as FR
from . import goalies as GL
from . import player as P
from . import rapm as R
from .export import FIRST_TABLE_SEASON, OUT
from .io import write_csv, write_json
from .pbp import fetch_pbp, final_games
from .pipeline import _seasons, fetch_shifts, scored_shots, season_stints
from .players import fetch_players

FIRST_SEASON = 20102011
MIN_GP = 20                      # a season needs this many games to join an age group
MIN_5V5 = 200                    # and this many 5v5 minutes to join an Impact group
STATS = "https://api.nhle.com/stats/rest/en/skater/"
CACHE = CACHE_DIR / "career"
GROUPS = {"career.json": ("C", "L", "R"), "career_d.json": ("D",)}
SPAN_FROM = 20002001             # typical careers: debuts from here ...
SPAN_SEASONS = 12                # ... that have had this many seasons to run
SPAN_MIN_GP = 10                 # ... leaving out short call-ups
TALENT_SEASONS = 5               # seasons pooled for a goalie's talent in an earlier season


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


def _paged(client, report: str, season: int) -> list[dict]:
    """Every skater's regular-season row of one season from stats/rest `skater/<report>`.

    The NHL tightened this API in Dec 2026: a season filter must be a range, the clauses and the query parameters
    must come in the order below (`CANONICAL_ORDER` / `PARAM` errors otherwise), sort entries carry a direction, and
    a single player's game log can no longer be asked for here (see career_games). tests/test_api_contract.py and
    the API canary workflow watch for the next change.
    """
    sort = '[{"property":"playerId","direction":"ASC"}]'
    expr = f"gameTypeId=2 and seasonId<={season} and seasonId>={season}"
    out, start = [], 0
    while True:
        url = (f"{STATS}{report}?isAggregate=false&isGame=false&sort={quote(sort)}&start={start}&limit=100"
               f"&cayenneExp={quote(expr)}")
        r = client._download(url)
        out += r["data"]
        start += 100
        if start >= r["total"]:
            return out


def _toi_seconds(toi: str | None) -> int:
    """'23:21' (or '1:02:03') -> seconds; missing -> 0."""
    if not toi:
        return 0
    secs = 0
    for part in toi.split(":"):
        secs = secs * 60 + int(part)
    return secs


def on_ice(game_shots: pd.DataFrame, shifts: pd.DataFrame) -> list[tuple]:
    """(player id, on-ice 5v5 xGF, xGA, his team's xGF, xGA) for everyone in one game's shift chart, counted as
    player.game_players does: flurry-adjusted xG of unblocked shots, a shot counting for those on at its second."""
    five = game_shots[(game_shots["state"] == "EV") & (game_shots["own_sk"] == 5) & (game_shots["opp_sk"] == 5)]
    t, x, team = five["t"].to_numpy(), five["xg_flurry"].fillna(0).to_numpy(float), five["team"].to_numpy()
    on = (shifts["start"].to_numpy()[:, None] < t[None, :]) & (t[None, :] <= shifts["end"].to_numpy()[:, None])
    who, sides = shifts["player_id"].to_numpy(), shifts["team"].to_numpy()
    out = []
    for pid in pd.unique(who):
        mine = who == pid
        here, own = on[mine].any(axis=0), team == sides[mine][0]
        out.append((int(pid), float(x[here & own].sum()), float(x[here & ~own].sum()),
                    float(x[own].sum()), float(x[~own].sum())))
    return out


def season_on_ice(season: int, shots: pd.DataFrame) -> dict[int, tuple[float, float]]:
    """player id -> (5v5 xGF%, Rel xGF%) for one season, from the games that have a shift chart."""
    by_game = dict(tuple(shots[shots["season"] == season].groupby("game_id")))
    rows = []
    for gid, s in by_game.items():
        if (P.SHIFTS_DIR / f"{int(gid)}.json.gz").exists():
            shifts = P.load_shifts(int(gid))
            if not shifts.empty:
                rows += on_ice(s, shifts)
    d = pd.DataFrame(rows, columns=["player_id", "f", "a", "tf", "ta"]).groupby("player_id").sum()
    share = d["f"] / (d["f"] + d["a"])
    off = (d["tf"] - d["f"]) / (d["tf"] - d["f"] + d["ta"] - d["a"])
    return {int(p): (round(float(v), 4), round(float(v - o), 4)) for p, v, o in zip(d.index, share, off) if pd.notna(v)}


def goalie_history(shots: pd.DataFrame, games: pd.DataFrame, window: int = TALENT_SEASONS) -> pd.DataFrame:
    """One row per goalie per season from the shots alone (regular season): games, shots on goal faced, GA, xGA
    (as in goalies_<season>.csv) and talent at the end of that season, pooled over the last `window` seasons as the
    site's talent pools the seasons since 2021-22. talent = goals saved per 100 xG vs average."""
    teams = pd.concat([games[["game_id", "away_team_id", "away"]].set_axis(["game_id", "opp", "team"], axis=1),
                       games[["game_id", "home_team_id", "home"]].set_axis(["game_id", "opp", "team"], axis=1)])
    u = shots.loc[(shots["state"] != "EN") & shots["goalie"].notna()].merge(teams, on=["game_id", "opp"], how="left",
                                                                           suffixes=("_id", ""))
    u = u.sort_values(["season", "game_id"])
    out = (u.groupby(["season", "goalie"])
            .agg(team=("team", lambda x: "/".join(dict.fromkeys(x.dropna()))), gp=("game_id", "nunique"),
                 sog=("event", lambda e: int(e.isin(["shot-on-goal", "goal"]).sum())),
                 ga=("goal", "sum"), xga=("xg", "sum"))
            .reset_index().rename(columns={"goalie": "player_id"}))
    out["player_id"] = out["player_id"].astype(int)
    seasons = GL.goalie_seasons(shots)
    talent = []
    for s in sorted(out["season"].unique()):
        recent = seasons[seasons["season"] > s - window * 10001]
        q = GL.estimate(recent, s, GL.K, GL.DECAY).set_index("player_id")
        ids = out.loc[out["season"] == s, "player_id"]
        talent.append(pd.DataFrame({"season": s, "player_id": ids, "talent": ((1 - q["f"].reindex(ids)) * 100).round(2).to_numpy(),
                                    "talent_se": (q["f_sd"].reindex(ids) * 100).round(2).to_numpy()}))
    out = out.merge(pd.concat(talent), on=["season", "player_id"])
    # each season scaled so goals allowed equal expected goals, as in goalies_<season>.csv (export.centre_goalies)
    by = out.groupby("season")
    out["xga"] = (out["xga"] * by["ga"].transform("sum") / by["xga"].transform("sum")).round(3)
    return out.sort_values(["season", "player_id"]).reset_index(drop=True)


def typical_career(rows: list[tuple], positions: tuple, last: int) -> dict:
    """rows: (season, player_id, pos, gp, birth, debut season) -> the median career of players at `positions`
    (the position he played most): total games and age in the latest season."""
    careers: dict[int, dict] = {}
    for season, pid, pos, gp, birth, debut in rows:
        if not birth or not debut or debut < SPAN_FROM or debut > last - SPAN_SEASONS * 10001:
            continue
        c = careers.setdefault(pid, {"gp": 0, "pos": {}, "age": 0})
        c["gp"] += gp
        c["pos"][pos] = c["pos"].get(pos, 0) + gp
        c["age"] = max(c["age"], season_age(birth, season))
    done = [c for c in careers.values() if c["gp"] >= SPAN_MIN_GP and max(c["pos"], key=c["pos"].get) in positions]
    return {"games": round(float(pd.Series([c["gp"] for c in done]).median())),
            "age": round(float(pd.Series([c["age"] for c in done]).median())), "n": len(done)} if done else {}


def projection(players: dict) -> dict:
    """What the season after a season usually looks like, per metric, fitted on every pair of back-to-back seasons
    (MIN_GP+ games each) of one position group. Expected = his last three seasons (weighted 5/4/3 by share of 82
    games), mixed with `k` seasons of the `mean`, plus `curve[age]` (age in the latest season). The range is
    expected + q * sqrt(expected), q from `range[level]`. Tested walk-forward: see
    claude/age-curve-prediction-test.md."""
    out = {}
    for col, name in ((3, "p60"), (4, "x60")):
        rows = []
        for v in players.values():
            h = {r[0] // 10000: (r[1], r[col], r[2] / 82) for r in v["s"] if r[2] >= MIN_GP}
            for y in h:
                if y + 1 not in h:
                    continue
                past = [(h[y - i][1], h[y - i][2] * w) for i, w in enumerate((5, 4, 3)) if y - i in h]
                den = sum(w for _, w in past)
                rows.append((min(max(h[y][0], 19), 37), sum(x * w for x, w in past) / den, den, h[y + 1][1], h[y + 1][2]))
        if not rows:
            return {}
        d = pd.DataFrame(rows, columns=["age", "wavg", "den", "y", "wt"])
        mean = float((d["y"] * d["wt"]).sum() / d["wt"].sum())
        k = min((0.25, 0.5, 1, 2, 3, 5, 8, 12),
                key=lambda k: (d["y"] - (d["wavg"] * d["den"] + mean * k) / (d["den"] + k)).abs().mean())
        base = (d["wavg"] * d["den"] + mean * k) / (d["den"] + k)
        curve = (d["y"] - base).groupby(d["age"]).mean().rolling(3, center=True, min_periods=1).mean()
        expected = base + d["age"].map(curve)
        floor = float(expected.quantile(0.05))
        rel = (d["y"] - expected) / expected.clip(lower=floor) ** 0.5
        out[name] = {"mean": round(mean, 4), "k": k, "floor": round(floor, 4),
                     "curve": {int(a): round(float(v), 4) for a, v in curve.items()},
                     "range": {str(level): [round(float(rel.quantile(0.5 - level / 200)), 3),
                                            round(float(rel.quantile(0.5 + level / 200)), 3)]
                               for level in (50, 68, 80, 90, 95)}}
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
    write_csv(goalie_history(shots, games), OUT / "goalie_history.csv")
    totals = shots.groupby("season")[["goal", "xg"]].sum()
    scale = (totals["goal"] / totals["xg"]).to_dict()
    onice_shots = shots                            # every shot, for on-ice shares
    shots = shots.dropna(subset=["shooter"]).astype({"shooter": "int64"})
    season_x = shots.groupby(["season", "shooter"])["xg"].sum().to_dict()
    shots["x_scaled"] = shots["xg"] * shots["season"].map(scale)
    game_x = shots.groupby(["shooter", "game_id"])["x_scaled"].sum().to_dict()

    client = Client()
    span = []                                     # every career since 2000-01, for the typical length
    for s in _seasons(SPAN_FROM, last):
        if s == 20042005:
            continue
        bios = {r["playerId"]: r for r in _paged(client, "bios", s)}
        span += [(s, r["playerId"], r["positionCode"], r["gamesPlayed"], bios.get(r["playerId"], {}).get("birthDate"),
                  bios.get(r["playerId"], {}).get("firstSeasonForGameType")) for r in _paged(client, "summary", s)]

    history, born = [], {}
    groups = {name: {"debut": {}, "age": {}, "players": {}} for name in GROUPS}
    for s in seasons:
        bios = {r["playerId"]: r for r in _paged(client, "bios", s)}
        toi = {r["playerId"]: r["timeOnIce"] for r in _paged(client, "timeonice", s)}
        for r in _paged(client, "summary", s):
            pid, secs = r["playerId"], toi.get(r["playerId"])
            bio = bios.get(pid, {})
            if not secs:
                continue
            raw = float(season_x.get((s, pid), 0.0))
            if s < FIRST_TABLE_SEASON:
                history.append((s, pid, (r.get("teamAbbrevs") or "").replace(",", "/"), r["positionCode"],
                                r["gamesPlayed"], r["goals"], r["assists"], round(secs / 60, 1), round(raw, 3)))
            group = next((g for name, g in groups.items() if r["positionCode"] in GROUPS[name]), None)
            if group is None or not bio.get("birthDate"):
                continue
            born[pid] = bio["birthDate"]
            group["debut"][pid] = bio.get("firstSeasonForGameType") or 0
            p60, x60 = round(r["points"] * 3600 / secs, 3), round(raw * scale[s] * 3600 / secs, 3)
            group["players"].setdefault(pid, {"s": []})["s"].append(
                [s, season_age(born[pid], s), r["gamesPlayed"], p60, x60])
            if r["gamesPlayed"] >= MIN_GP:
                group["age"].setdefault(season_age(born[pid], s), []).append([pid, p60, x60])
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
            web = "https://api-web.nhle.com/v1/player/"
            # seasonTotals lists every NHL regular season (the game-log's own season list is empty for retired players)
            totals = local.c._download(f"{web}{pid}/landing")["seasonTotals"]
            seasons = {x["season"] for x in totals
                       if x["gameTypeId"] == 2 and x["leagueAbbrev"] == "NHL" and x["season"] <= last}
            rows = []
            for season in sorted(seasons):
                for g in FR.season_log(local.c._download, pid, season):
                    rows.append((g["gameDate"], g["gameId"], _toi_seconds(g.get("toi")), g["points"]))
            rows.sort()
            with gzip.open(path, "wt") as f:
                json.dump(rows, f)
        return pid, [(day, s, p, float(game_x.get((pid, gid), 0.0))) for day, gid, s, p in rows]

    todo = sorted({p for g in groups.values() for p, d in g["debut"].items() if d >= FIRST_SEASON})
    with ThreadPoolExecutor(workers) as ex:
        games_of = dict(ex.map(career_games, todo))

    OUT.mkdir(parents=True, exist_ok=True)
    cols = ["season", "player_id", "team", "pos", "gp", "g", "a", "toi", "ixg"]
    table = pd.DataFrame(history, columns=cols)
    onice = {s: season_on_ice(s, onice_shots) for s in table["season"].unique()}
    for k, col in enumerate(("oi_xgf_pct_5v5", "rel_xgf_pct_5v5")):
        table[col] = [onice[s].get(p, (None, None))[k] for s, p in zip(table["season"], table["player_id"])]
    write_csv(table.sort_values(["season", "player_id"]), OUT / "career_history.csv")
    print(f"career_history.csv: {len(history)} rows")

    def download(url: str) -> dict:
        if not hasattr(local, "c"):
            local.c = Client()
        return local.c._download(url)

    split = OUT / "traded_seasons.csv"
    write_csv(FR.traded_seasons(table, shots, download, workers, pd.read_csv(split) if split.exists() else None), split)
    fetch_players(table["player_id"].unique())    # names of those who never took a shot

    for name, group in groups.items():
        players = group["players"]
        impact_groups: dict[int, list] = {}
        cols_i = ["net_xg60", "net_se", "off_xgf60", "off_se", "def_xga60", "def_se", "toi_5v5"]
        for s, r in impact.items():
            for pid, *vals in r[cols_i].itertuples():
                pid, mins = int(pid), vals[-1]
                if pid not in players or mins < MIN_5V5:
                    continue
                age = season_age(born[pid], s)
                net, se, off, off_se, dfn, def_se = (round(float(v), 3) for v in vals[:-1])
                players[pid].setdefault("i", []).append([s, age, net, se, round(float(mins)), off, off_se, dfn, def_se])
                if s > seasons[0]:
                    impact_groups.setdefault(age, []).append([pid, net, off, dfn])

        pools: dict[int, list] = {}
        for pid, debut in group["debut"].items():
            if debut < FIRST_SEASON:
                continue
            rows = games_of[pid]
            cp = checkpoints(rows, born[pid])
            for n, v in cp.items():
                pools.setdefault(n, []).append([pid, *v])
            me = players[pid]
            me["cp"] = cp
            me["t"] = [len(rows), round(sum(r[1] for r in rows)), sum(r[2] for r in rows),   # this season's
                       round(sum(r[3] for r in rows), 3)]                                    # games add to these

        write_json({"through": last, "min_gp": MIN_GP, "min_5v5": MIN_5V5,
                    "typical": typical_career(span, GROUPS[name], last), "age": group["age"],
                    "impact": impact_groups, "projection": projection(players), "games": pools, "players": players}, OUT / name)
        print(f"{name}: {len(players)} players, typical career {typical_career(span, GROUPS[name], last)}")
    FR.build()
