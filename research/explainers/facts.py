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
