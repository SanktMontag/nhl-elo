"""`nhl xg lineups`: rebuild the lineup-strength files the lineup-aware ELO reads.

    1. play-by-play for every final game from FIRST_SHOT_SEASON − 5 (training windows) on      (data/cache/pbp)
    2. shot xG per season from FIRST_SHOT_SEASON, each from its own rolling model        (data/cache/xg/shots_xg_<s>.parquet)
    3. shift charts for regular-season games from FIRST_STINT_SEASON                      (data/cache/shifts)
    4. 5v5 and 5-on-4 stints per season                                                    (data/cache/xg/stints_<ev|pp>_<s>.pkl)
    5. lineups, usage, rating snapshots, strengths     -> output/xg/lineup_strength.csv, team_lineup_strength.csv

Finished seasons are cached at steps 2 and 4; each cache records which games' play-by-play / shift charts (and which
shot model, model.MODEL_VERSION) it was built from and is rebuilt when that changes (a download that failed or a chart posted late), so a recovered
game is never left out. The current season is redone each run. All writes are atomic (xg/io.py).
A first run downloads about 10,000 play-by-play files and 3,000+ shift charts (≈ 40 min at 3 workers).
"""

from __future__ import annotations

import hashlib
import json
import pickle
import threading
import time
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor

import pandas as pd

from ..config import CACHE_DIR, OUTPUT_DIR, SEASONS_CSV, TEAMS_CSV
from ..fetch import load_games
from . import lineup as LU
from . import model as M
from . import parts as P
from . import rapm as R
from .build import game_totals, parse_all
from .io import write_csv, write_json, write_parquet, write_pickle
from .pbp import fetch_pbp, final_games, load_pbp, pbp_path
from .player import SHIFTS_DIR, load_shifts, refresh_shifts
from .players import add_handedness, fetch_players
from .rink import adjust

FIRST_SHOT_SEASON = 20212022     # finishing and goalie ratings start here
FIRST_STINT_SEASON = 20242025    # RAPM chain start (needs no prior); lineups use RAPM from the next season
FIRST_LINEUP_SEASON = 20222023   # first season with strength rows (goalie + finishing only until RAPM exists)
XG_CACHE = CACHE_DIR / "xg"
XG_OUT = OUTPUT_DIR / "xg"
STATE_PATH = XG_CACHE / "lineup_state.pkl"   # snapshots + lineups from the last `nhl xg lineups`, read by the export


def _seasons(first: int, last: int) -> list[int]:
    return [s for s in range(first, last + 1, 10001) if s // 10000 + 1 == s % 10000]


def _fingerprint(game_ids) -> str:
    ids = sorted(int(g) for g in game_ids)
    return f"{len(ids)}:" + hashlib.sha1(",".join(map(str, ids)).encode()).hexdigest()[:16]


def _sidecar(path: Path) -> Path:
    return path.with_name(path.name + ".inputs.json")


def _marked(path: Path) -> str | None:
    """The input fingerprint recorded for the cache at `path`, or None."""
    try:
        return json.loads(_sidecar(path).read_text()).get("inputs")
    except (OSError, ValueError):
        return None


def _fresh(path: Path, fp: str) -> bool:
    """True if the cache at `path` exists and was built from exactly the inputs `fp` describes."""
    return path.exists() and _marked(path) == fp


def _mark(path, fp: str) -> None:
    write_json({"inputs": fp}, _sidecar(path))


def _shot_inputs(game_ids) -> str:
    """What a season's scored shots were built from: the games and the version of the shot model."""
    return f"{_fingerprint(game_ids)}|model:{M.MODEL_VERSION}"


def _last_season(season: int) -> pd.DataFrame | None:
    """The season before's scored shots, for tip_level (seasons are scored in order). None before FIRST_SHOT_SEASON.

    Its games are part of this season's inputs too (training window), so when it is rebuilt, this one is as well."""
    if season - 10001 < FIRST_SHOT_SEASON:
        return None
    return pd.read_parquet(XG_CACHE / f"shots_xg_{season - 10001}.parquet",
                           columns=["season", "state", "shot_type", "goal", "xg_model"])


def scored_shots(season: int, current: int, workers: int = 4) -> pd.DataFrame:
    path = XG_CACHE / f"shots_xg_{season}.parquet"
    games = final_games(season - 5 * 10001)
    games = games[games["season"] <= season]
    fp = _shot_inputs(g.game_id for g in games.itertuples() if pbp_path(g.game_id, g.season).exists())
    if season < current and _fresh(path, fp):
        return pd.read_parquet(path)
    previous = _marked(path)
    shots = parse_all(games, workers)
    fetch_players(shots["shooter"].dropna().unique())
    shots = adjust(add_handedness(shots))
    u = M.rolling_xg(shots, seasons_to_score=[season], with_baseline=False)
    u = u.loc[u["season"] == season].copy()
    u = M.tip_level(u, games.set_index("game_id")["date"], _last_season(season))
    u["xg_flurry"] = M.flurry_adjust(u, "xg")
    write_parquet(u, path)
    # Record the games that actually parsed, not the files present: a file that failed to parse leaves the
    # cache stale, so the next run tries again rather than keeping the gap.
    _mark(path, _shot_inputs(shots["game_id"].unique()))
    # The current season always refreshes its game_xg.csv rows; a finished season only when it was rebuilt
    # because its inputs changed (a recovered game), not on a first build, so its existing rows stay as they are.
    if season == current or (previous is not None and previous != fp):
        update_game_xg(season, u, shots.loc[shots["season"] == season])
    return u


def update_game_xg(season: int, u: pd.DataFrame, all_shots: pd.DataFrame) -> int:
    """Replace `season`'s rows of output/xg/game_xg.csv (the ELO's xG input) with fresh team totals.

    A game's existing rows are replaced only when the fresh totals cover at least as many of its teams; otherwise
    (play-by-play missing or incomplete this run) they are kept rather than lost — load_game_xg needs both sides."""
    path = XG_OUT / "game_xg.csv"
    new = game_totals(u, all_shots).round(4)
    old = pd.read_csv(path) if path.exists() else pd.DataFrame(columns=new.columns)
    cols = old.columns if len(old.columns) else new.columns
    # a game's rows are replaced only if the fresh totals cover at least as many teams as the stored ones
    n_new = new.groupby("game_id")["team"].nunique()
    n_old = old.loc[old["season"] == season].groupby("game_id")["team"].nunique().reindex(n_new.index, fill_value=0)
    new = new.loc[new["game_id"].isin(n_new.index[n_new >= n_old])]
    keep = old.loc[(old["season"] != season) | ~old["game_id"].isin(new["game_id"])]
    # stable sort by game only, so rows of other seasons keep their order and the diff stays small
    out = pd.concat([keep, new[cols]], ignore_index=True).sort_values("game_id", kind="stable")
    write_csv(out, path)
    return len(new)


def fetch_shifts(games: pd.DataFrame, workers: int = 3) -> int:
    from ..api import Client

    todo = [int(g) for g in games["game_id"] if not (SHIFTS_DIR / f"{int(g)}.json.gz").exists()]
    local = threading.local()

    def one(gid):
        if not hasattr(local, "c"):
            local.c = Client()
        return len(load_shifts(gid, local.c))

    with ThreadPoolExecutor(workers) as ex:
        return sum(n == 0 for n in ex.map(one, todo))


def check_shifts(games: pd.DataFrame, workers: int = 3) -> dict[str, list[int]]:
    """player.refresh_shifts for every game: charts that don't match the box score are asked for again. -> ids by result."""
    from ..api import Client

    ids, local = [int(g) for g in games["game_id"]], threading.local()

    def one(gid):
        if not hasattr(local, "c"):
            local.c = Client()
        return refresh_shifts(gid, local.c)

    out: dict[str, list[int]] = {"ok": [], "fixed": [], "short": [], "unknown": []}
    with ThreadPoolExecutor(workers) as ex:
        for gid, res in zip(ids, ex.map(one, ids)):
            out[res].append(gid)
    return out


def _shift_inputs(game_ids) -> str:
    """Fingerprint of the cached shift charts: which games have one, and each file's size, so a chart that is replaced
    by a fuller one rebuilds what was built from it."""
    files = ((int(g), SHIFTS_DIR / f"{int(g)}.json.gz") for g in sorted(game_ids))
    have = [f"{g}:{p.stat().st_size}" for g, p in files if p.exists()]
    return f"{len(have)}:" + hashlib.sha1(",".join(have).encode()).hexdigest()[:16]


def season_stints(season: int, current: int, shots: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    path = XG_CACHE / f"stints_{season}.pkl"
    g = final_games(season)
    g = g[g["season"] == season]
    # stint rows carry shot xG, so the season's scored-shot generation is part of the inputs
    fp = _fingerprint(x.game_id for x in g.itertuples()
                      if (SHIFTS_DIR / f"{int(x.game_id)}.json.gz").exists() and pbp_path(x.game_id, x.season).exists()) \
        + "|charts:" + _shift_inputs(g["game_id"]) + "|shots:" + str(_marked(XG_CACHE / f"shots_xg_{season}.parquet"))
    if season < current and _fresh(path, fp):
        with open(path, "rb") as f:
            return pickle.load(f)
    ev = R.season_stints(season, shots, strengths=R.EV)
    pp = R.season_stints(season, shots, strengths=R.PP)
    out = (R.design_rows(ev), R.design_rows(pp, powerplay=True))
    write_pickle(out, path)
    _mark(path, fp)
    return out


RECENT_REFRESH_DAYS = 7   # NHL scoring changes (who scored, assists) usually come within a day or two of the game


def _pbp_ok(d: dict) -> bool:
    """A complete play-by-play for a finished game (an error object or a game not yet final is not)."""
    return isinstance(d, dict) and isinstance(d.get("plays"), list) and bool(d["plays"]) and d.get("gameState") in ("FINAL", "OFF")


def _box_ok(d: dict) -> bool:
    """A box score with both teams' player stats."""
    return isinstance(d, dict) and "homeTeam" in d and "awayTeam" in d and isinstance(d.get("playerByGameStats"), dict)


def refresh_recent(days: int = RECENT_REFRESH_DAYS, workers: int = 3, today: str | None = None) -> dict:
    """Download play-by-play and box scores again for this season's games final in the last `days` days, replacing the
    cached copies, so official scoring changes reach the current season (rebuilt every run from these files).

    Both files of a game are replaced together, and only when both responses look complete; otherwise the cached
    pair is kept and the next run asks again. Finished seasons are never touched. Nightly runs don't overlap
    (the workflow's concurrency group), so an older response can't land after a newer one."""
    from ..api import WEB, Client
    from . import player
    from .io import write_json_gz

    g = final_games(FIRST_SHOT_SEASON)
    g = g[g["season"] == g["season"].max()]
    end = pd.Timestamp(today) if today else pd.Timestamp.now(tz="America/Los_Angeles").tz_localize(None).normalize()
    recent = g[pd.to_datetime(g["date"]) >= end - pd.Timedelta(days=days)]
    local, failed = threading.local(), []

    def one(gid: int, season: int) -> int:
        if not hasattr(local, "c"):
            local.c = Client()
        try:
            pbp = local.c._download(WEB + f"gamecenter/{gid}/play-by-play")
            box = local.c._download(player.BOX_URL.format(gid=gid))
        except Exception as e:   # keep the cached pair; the next run asks again
            failed.append((gid, str(e)[:80]))
            return 0
        if not (_pbp_ok(pbp) and _box_ok(box)):
            failed.append((gid, "incomplete response"))
            return 0
        write_json_gz(pbp, pbp_path(gid, season))
        write_json_gz(box, player.BOX_DIR / f"{gid}.json.gz")
        return 1

    with ThreadPoolExecutor(workers) as ex:
        done = sum(ex.map(lambda r: one(int(r.game_id), int(r.season)), recent.itertuples()))
    return {"games": len(recent), "refreshed": done, "failed": failed}


def build_lineups(workers: int = 3, log=print) -> dict:
    t0 = time.time()
    lap = lambda msg: log(f"{msg}  ({time.time() - t0:.0f}s)")
    games = load_games()
    current = int(games["season"].max())
    res = fetch_pbp(final_games(FIRST_SHOT_SEASON - 5 * 10001), workers=workers)
    lap(f"play-by-play: {res['downloaded']} new, {len(res['failed'])} failed")
    rr = refresh_recent(workers=workers)
    lap(f"scoring changes: refreshed {rr['refreshed']} of {rr['games']} games from the last {RECENT_REFRESH_DAYS} days"
        + (f"; {len(rr['failed'])} kept their cached copy" if rr["failed"] else ""))

    seasons = _seasons(FIRST_SHOT_SEASON, current)
    shots = pd.concat([scored_shots(s, current) for s in seasons], ignore_index=True)
    lap(f"shot xG {seasons[0]}..{seasons[-1]}: {len(shots):,} unblocked shots")
    dates = games.set_index("game_id")["date"]
    shots["date"] = shots["game_id"].map(dates)

    reg = final_games(FIRST_SHOT_SEASON)
    reg = reg[reg["game_type"] == 2]
    charted = reg[reg["season"] >= FIRST_STINT_SEASON]
    empty = fetch_shifts(charted, workers)
    chk = check_shifts(charted, workers)
    lap(f"shift charts: {empty} games still without one; {len(chk['fixed'])} incomplete ones replaced, "
        f"{len(chk['short'])} still incomplete" + (f" {chk['short'][:10]}" if chk["short"] else ""))

    stint_seasons = _seasons(FIRST_STINT_SEASON, current)
    ev, pp = zip(*(season_stints(s, current, shots) for s in stint_seasons))
    ev, pp = pd.concat(ev, ignore_index=True), pd.concat(pp, ignore_index=True)
    ev["date"], pp["date"] = ev["game_id"].map(dates), pp["game_id"].map(dates)
    lap(f"stints: {len(ev):,} 5v5 rows, {len(pp):,} 5-on-4 rows")

    # lineups for playoff games too (ratings and usage still come from regular-season stints)
    L = LU.game_lineups(final_games(FIRST_SHOT_SEASON), load_pbp, shots)
    use = LU.usage(ev, pp, dates)
    priors = LU.prior_fits(ev, pp, stint_seasons)
    snaps = LU.snapshots(_seasons(FIRST_LINEUP_SEASON, current), L, shots, ev, pp, use, stint_seasons, priors=priors)
    first = min(snaps)
    in_era = shots["game_id"].isin(L.loc[L["date"] >= first, "game_id"])
    xga = shots.loc[in_era & (shots["state"] != "EN") & shots["goalie"].notna(), "xg"].sum() / \
        (2 * L.loc[L["date"] >= first, "game_id"].nunique())
    T, G = LU.game_strengths(L, snaps, xga)
    write_csv(G.round(5), XG_OUT / "lineup_strength.csv")
    write_csv(T[["game_id", "team", "side", "date", "season", "ev", "pp", "pk", "fin", "gk", "total", "typ_total"]]
              .round(5), XG_OUT / "team_lineup_strength.csv")
    lap(f"lineup strength: {len(G):,} games, {len(snaps)} snapshots, league xGA/team-game {xga:.3f}")

    # Ratings as of the day after the last final game (every game so far counts), for `nhl xg export`.
    last = L.loc[L["season"] == current, "date"].max()
    if pd.notna(last):
        now = last + pd.Timedelta(days=1)
        latest = LU.snapshot(now, current, L, shots, ev, pp, use, priors.get(current))
    else:
        latest = None
    # Each team's usual lineup at today's ratings: the site adds it to the team rating (web/src/lib/teamElo.ts).
    # Written even when empty (before the first game of a season), so last season's never lingers.
    U = LU.usual_strengths(L if latest is not None else L.iloc[:0], latest or {}, xga, current)
    U["team"] = U["team"].map(pd.read_csv(TEAMS_CSV).set_index("team_id")["tricode"])
    write_csv(U.round(5), XG_OUT / "usual_lineup.csv")
    write_csv(_team_parts(L, current).round(5), XG_OUT / "team_parts.csv")
    write_pickle({"snapshots": snaps, "latest": latest, "lineups": L, "current": current,
                  "stint_seasons": stint_seasons, "xga_pg": xga}, STATE_PATH)
    lap("saved player-rating state for `nhl xg export`")
    return {"games": len(G), "snapshots": len(snaps)}


def _team_parts(lineups: pd.DataFrame, current: int) -> pd.DataFrame:
    """The Teams page's offence, defence, special teams and goaltending (parts.py). Display only, so a failure here gives an
    empty file (the page leaves the section out) and never stops the ratings."""
    try:
        L = lineups[lineups["season"] == current].merge(final_games(current)[["game_id", "game_type"]], on="game_id")
        L = L[L["game_type"] == 2]
        starts = pd.concat([L[[side, f"{side}_g"]].set_axis(["team", "goalie"], axis=1) for side in ("home", "away")])
        hist = pd.read_csv(OUTPUT_DIR / "players" / "goalie_history.csv")
        talent = hist[hist["season"] == current - 10001].drop_duplicates("player_id").set_index("player_id")["talent"]
        teams = pd.read_csv(TEAMS_CSV).set_index("team_id")["tricode"]
        sched = pd.read_csv(SEASONS_CSV).set_index("season")["regular_games"]
        gx = pd.read_csv(XG_OUT / "game_xg.csv")
        n_teams = gx.loc[gx["season"] == current, "team"].nunique()
        out = P.team_parts(gx, starts, talent, current, round(2 * sched[current] / max(n_teams, 1)))
        out["team"] = out["team"].map(teams)
        return out
    except Exception as e:  # noqa: BLE001
        print(f"::warning::Team parts were not built this run: {e!r}")
        return pd.DataFrame(columns=P.COLUMNS)
