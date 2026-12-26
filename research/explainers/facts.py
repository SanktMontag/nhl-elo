"""The numbers the films show, read from the files the nightly job publishes, so a redraw picks up fresh ones.

Films also say things in words ("clearly above average"). check() stops the redraw when the numbers no longer back the words up:
change the example player or the wording, don't remove the check.
"""
import csv, datetime as dt, json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT, BUILD = ROOT / "output", Path(__file__).resolve().parent / "build"
rows = lambda p: list(csv.DictReader(open(p, encoding="utf-8")))
GAMES = rows(sorted((OUT / "v2").glob("2*/games.csv"))[-1])
SEASON = sorted((OUT / "v2").glob("2*"))[-1].name
V2, PLAYERS, SHOTS = OUT / "v2" / SEASON, OUT / "players", OUT / "games" / SEASON
_d = max(dt.date.fromisoformat(g["Date"]) for g in GAMES if g["Home Score"])
DAY = f"{_d:%B} {_d.day}"                      # numbers run through this day
Z = 1.645                                      # 90% ranges, as on the post cards
SKATERS = {r["name"]: r for r in rows(PLAYERS / f"skaters_{SEASON}.csv")}
GOALIES = {r["name"]: r for r in rows(PLAYERS / f"goalies_{SEASON}.csv")}
RATINGS = {r["player_id"]: r for r in rows(PLAYERS / "ratings.csv") if r["season"] == SEASON}
TEAM = {r["Abbrev"]: r["Team"] for r in rows(V2 / "simulation.csv")}


def rating(name):
    return RATINGS[(SKATERS.get(name) or GOALIES[name])["player_id"]]


def check(ok, what):
    if not ok:
        raise SystemExit(f"The numbers no longer match the words: {what}. Pick another example or reword the film.")


def colour(v, half, avg=0):
    return "blue" if v - half > avg else "red" if v + half < avg else "grey"


def example_game():
    """The game most films use: Flyers at Jets, Dec 8 2026 (Jets won 4-3). xG, the replay share, ratings and the Jets' rating change."""
    g = next(g for g in GAMES if g["game_id"] == "2026020492")
    x = {r["team"]: r for r in rows(PLAYERS / f"team_xg_{SEASON}.csv") if r["game_id"] == "2026020492"}
    f = lambda v: f"{float(v):.1f}"
    d = dict(phi=f(x["PHI"]["xgf"]), wpg=f(x["WPG"]["xgf"]), share=float(x["PHI"]["replay"]), phi_elo=g["Away ELO Prior"], wpg_elo=g["Home ELO Prior"],
             wpg_win=float(g["Home Win %"]), result=float(g["Home Result Delta"]), chances=float(g["Home xG Delta"]), change=float(g["Home Delta"]))
    check(d["share"] >= .75 and round(d["share"] * 10) == 9 and d["change"] < 0 and abs(d["wpg_win"] - 50) < 3,
          "Flyers at Jets: a coin flip the Jets won, the Flyers take 9 replays in 10, and the Jets' rating fell")
    return d


def team_elo():
    """What the site shows (web/src/lib/teamElo.ts): code -> (ELO, base, usual lineup), and the league's average usual lineup in ELO points."""
    per = .8 / (2.302585092994046 / 400)
    u = {r["team"]: float(r["total"]) * per for r in rows(OUT / "xg" / "usual_lineup.csv")}
    base = {r["Abbrev"]: round(float(r["ELO"])) for r in rows(V2 / "simulation.csv")}
    check(all(k in u for k in base), "every team has a usual lineup (the site shows the base alone until then)")
    mean = sum(u[k] for k in base) / len(base)
    up = {k: int((u[k] - mean + .5) // 1) for k in base}
    return {k: (base[k] + up[k], base[k], up[k]) for k in base}, mean
