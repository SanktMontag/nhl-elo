"""Head coaches: who was behind the bench for every game, and what the team's ELO did meanwhile (`nhl coaches`).

data/coaches.csv holds one row per played game since 2009-10 (the first season the NHL's game page names coaches),
from the web API's `gamecenter/<id>/right-rail`. From it and the model's per-game files this writes two tables:

  output/v2/coach_stints.csv    one row per coach per team: games, record, 5v5 xG, ELO won or lost in games, and the usual
                                swing: where the middle 50 / 68 / 80 / 90 / 95% of stretches of the same length landed, for any
                                team under any coach (the levels a reader can pick, web/src/lib/confidence.ts)
  output/v2/coach_seasons.csv   the same stints split by season

ELO won or lost is the sum of the game-by-game changes, so the off-season pull to 1500 and the 2025-26 reset don't count. It
includes the roster, the goalies and luck: a description of the team, not a rating of the coach.
"""

from __future__ import annotations

import re
import unicodedata

import numpy as np
import pandas as pd

from .api import WEB, ApiError, Client
from .config import DATA_DIR, GAME_XG_CSV, OUTPUT_DIR
from .fetch import load_games

COACHES_CSV = DATA_DIR / "coaches.csv"
FIRST_SEASON = 20092010
LEVELS = (50, 68, 80, 90, 95)
FILL_IN = 8          # a run this short between two runs of the same coach is a fill-in (illness, suspension): the coach's games
RECHECK_DAYS = 14    # every game is asked for again for this long: right after a firing the page can still name the old coach
COLUMNS = ["game_id", "away", "home"]


def slug(name: str) -> str:
    """"Martin St. Louis" -> "martin-st-louis": the coach page's address."""
    plain = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", plain.lower()).strip("-")


def parse(payload: dict) -> tuple[str, str]:
    """(away, home) head coach names from a right-rail response; "" where the page has none."""
    info = payload.get("gameInfo") or {}
    name = lambda side: ((info.get(side) or {}).get("headCoach") or {}).get("default") or ""   # noqa: E731
    return name("awayTeam").strip(), name("homeTeam").strip()


def load() -> pd.DataFrame:
    if not COACHES_CSV.exists():
        return pd.DataFrame(columns=COLUMNS)
    return pd.read_csv(COACHES_CSV, keep_default_na=False)


def update(client: Client | None = None, games: pd.DataFrame | None = None, limit: int | None = None) -> dict:
    """Add the head coaches of played games that aren't in data/coaches.csv yet, and check the last two weeks' names again.

    The page names the coach of that night, not today's, so a second look corrects a late edit (2026-12-29: Toronto's page
    still said Hiller, fired two days before, and later Gallant). A blank never replaces a name. The file is rewritten once,
    at the end."""
    client = client or Client()
    games = load_games() if games is None else games
    played = games[(games["season"] >= FIRST_SEASON) & games["home_score"].notna()]
    have = load()
    names = {int(g): (a, h) for g, a, h in have[COLUMNS].itertuples(index=False)}
    date = pd.to_datetime(played["date"])
    recent = set(played.loc[date >= date.max() - pd.Timedelta(days=RECHECK_DAYS), "game_id"])
    ids = sorted((int(g) for g in played["game_id"]), reverse=True)
    todo = ([g for g in ids if g not in names] + [g for g in ids if g in names and g in recent])[:limit]   # missing ones first
    rows, added, changed, failed = [], 0, 0, 0
    for asked, g in enumerate(todo, 1):
        try:
            now = parse(client._download(WEB + f"gamecenter/{g}/right-rail"))
        except ApiError as e:
            failed += 1
            print(f"coaches: {e}")
            if failed >= 5 and failed == asked:   # the endpoint is down: stop asking, tomorrow's run catches up
                break
            continue
        old = names.get(g)
        if old is None:
            added += 1
        else:
            now = tuple(n or o for n, o in zip(now, old))
            if now == old:
                continue
            changed += 1
            print(f"coaches: game {g} was {old}, now {now}")
        rows.append((g, *now))
    if rows:
        new = pd.DataFrame(rows, columns=COLUMNS)
        out = pd.concat([have[~have["game_id"].isin(new["game_id"])], new]).sort_values("game_id")
        out.to_csv(COACHES_CSV, index=False, lineterminator="\n")
    return {"asked": len(todo), "added": added, "changed": changed, "failed": failed}


def smooth(names: list[str]) -> list[str]:
    """One team's coach game by game: blanks take the name before (or after) them, and fill-ins go to the regular coach."""
    s = pd.Series(names, dtype="object").replace("", None).ffill().bfill().fillna("")
    while True:
        run = (s != s.shift()).cumsum()
        runs = s.groupby(run).agg(["first", "size"])
        hit = next((i for i in runs.index[1:-1] if runs.at[i, "size"] <= FILL_IN and runs.at[i - 1, "first"] == runs.at[i + 1, "first"]), None)
        if hit is None:
            return s.tolist()
        s[run == hit] = runs.at[hit - 1, "first"]


def team_games(method: str = "v2") -> pd.DataFrame:
    """Every team's played games since 2009-10 with the coach, the ELO change and the 5v5 xG, in order."""
    files = sorted((OUTPUT_DIR / method).glob("[0-9]*/team_games.csv"))
    keep = ["Date", "Game Type", "Side", "Result", "+/- ELO", "game_id", "franchise"]
    t = pd.concat([pd.read_csv(f, usecols=keep).assign(season=int(f.parent.name)) for f in files if int(f.parent.name) >= FIRST_SEASON])
    t["home"] = (t["Side"] == "Home").astype(int)
    c = load()
    names = pd.concat([c[["game_id", side]].rename(columns={side: "coach"}).assign(home=h) for side, h in (("away", 0), ("home", 1))])
    t = t.merge(names, on=["game_id", "home"], how="left")
    xg = pd.read_csv(GAME_XG_CSV, usecols=["game_id", "is_home", "xgf_5v5", "xga_5v5"]).rename(columns={"is_home": "home"})
    xg["home"] = xg["home"].astype(int)
    t = t.merge(xg, on=["game_id", "home"], how="left").sort_values(["franchise", "Date", "game_id"], ignore_index=True)
    t["coach"] = t["coach"].fillna("")
    t["coach"] = [n for _, g in t.groupby("franchise", sort=True) for n in smooth(g["coach"].tolist())]
    t["stint"] = t.groupby("franchise")["coach"].transform(lambda s: (s != s.shift()).cumsum())
    return t


def usual_swing(t: pd.DataFrame, n: int) -> dict[int, tuple[int, int]]:
    """{level: (low, high)}: the middle `level`% of ELO won or lost over every run of n games in a row, all teams."""
    runs = []
    for _, g in t.groupby("franchise"):
        total = np.r_[0, g["+/- ELO"].cumsum().to_numpy()]
        if len(total) > n:
            runs.append(total[n:] - total[:-n])
    v = np.concatenate(runs)
    return {lv: tuple(int(round(x)) for x in np.quantile(v, [(100 - lv) / 200, (100 + lv) / 200])) for lv in LEVELS}


def _summary(t: pd.DataFrame, by: list[str]) -> pd.DataFrame:
    reg = t["Game Type"] != "PO"
    t = t.assign(w=reg & t["Result"].isin(["W", "OTW", "SOW"]), l=reg & (t["Result"] == "L"), otl=reg & t["Result"].isin(["OTL", "SOL"]))
    s = t.groupby(by, sort=True).agg(
        coach=("coach", "first"), start=("Date", "min"), end=("Date", "max"), first_game=("game_id", "first"), last_game=("game_id", "last"),
        gp=("game_id", "size"), w=("w", "sum"), l=("l", "sum"), otl=("otl", "sum"), gain=("+/- ELO", "sum"),
        xgf=("xgf_5v5", "sum"), xga=("xga_5v5", "sum")).reset_index()
    s["xg_pct"] = (s["xgf"] / (s["xgf"] + s["xga"])).round(4)
    s["gain"] = s["gain"].round().astype(int)
    s.insert(s.columns.get_loc("coach") + 1, "slug", s["coach"].map(slug))
    return s.drop(columns=["xgf", "xga"])


def tables(t: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    """(stints, seasons) from team_games()."""
    t = t[t["coach"] != ""]
    stints = _summary(t, ["franchise", "stint"])
    # still behind the bench: the team's latest stint (one season's grace: on opening night most teams haven't played yet).
    # A summer change shows once the new coach has a game.
    last = t.groupby("franchise").agg(stint=("stint", "max"), season=("season", "max"))
    active = sorted(t["season"].unique())[-2:]
    now = {(f, r.stint) for f, r in last.iterrows() if r.season in active}
    stints["current"] = [int((f, s) in now) for f, s in zip(stints["franchise"], stints["stint"])]
    # names start in 2009-10, so whoever was already there may have begun earlier
    stints["from_start"] = ((stints["stint"] == 1) & (stints["start"] < "2010-01-01")).astype(int)
    swing = {n: usual_swing(t, n) for n in stints["gp"].unique()}
    for lv in LEVELS:
        stints[f"lo{lv}"] = [swing[n][lv][0] for n in stints["gp"]]
        stints[f"hi{lv}"] = [swing[n][lv][1] for n in stints["gp"]]
    return stints, _summary(t, ["franchise", "stint", "season"])


def build(method: str = "v2") -> dict:
    stints, seasons = tables(team_games(method))
    out = OUTPUT_DIR / method
    stints.to_csv(out / "coach_stints.csv", index=False, lineterminator="\n")
    seasons.to_csv(out / "coach_seasons.csv", index=False, lineterminator="\n")
    return {"stints": len(stints), "coaches": stints["slug"].nunique()}
