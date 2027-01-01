"""PWHL preview data: team ELO, expected goals, shooter and goalie ratings -> output/pwhl/site.json.

    python -m nhl_elo.pwhl --raw <checkout of sportsdataverse/fastRhockey-pwhl-raw>/pwhl/json/final

The source is a copy of an undocumented feed, so it can change or contain errors. output/pwhl/ is git-ignored:
the deploy workflow rebuilds it each time, so only the schedule (data/pwhl/) is committed.
"""
from __future__ import annotations

import argparse
import collections as co
import csv
import glob
import json
import math
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score

# HockeyTech season id -> ending year; regular seasons only where noted
YEAR = {1: 2024, 3: 2024, 5: 2025, 6: 2025, 8: 2026, 9: 2026, 11: 2027}
REGULAR = {1, 5, 8, 11}
SHOT_TYPES = ["Backhand", "Slap", "Snap", "Tip", "Wrist"]
MIN_TEAM_GAMES = 4  # fewest games for a team's xG share: in 2024-26 four games predicted the rest of a season about as well as six
NO_END = 45  # seconds given to a shift the feed never closed (a typical shift is 44)
BLOCKS_FROM = 2025  # first season with every blocked shot recorded (25 of the 72 games in 2023-24 have none)
# earlier names, so a search still finds the player (player id -> former surname)
FORMER = {21: "Heise"}
# team names as the league's calendar writes them -> codes in the game data
CALENDAR = {"Boston Fleet": "BOS", "Minnesota Frost": "MIN", "Montréal Victoire": "MTL", "New York Sirens": "NY",
            "Ottawa Charge": "OTT", "Toronto Sceptres": "TOR", "Seattle Torrent": "SEA", "Vancouver Goldeneyes": "VAN",
            "PWHL Detroit": "DET", "PWHL Hamilton": "HAM", "PWHL San Jose": "SJ", "PWHL Las Vegas": "VGS"}
# 2026-27: two conferences of six, the top four of each make the playoffs
CONFERENCES = {"East": ["BOS", "HAM", "MTL", "NY", "OTT", "TOR"], "West": ["DET", "MIN", "SEA", "SJ", "VAN", "VGS"]}


def load(raw: str) -> list[dict]:
    games = [json.load(open(f, encoding="utf-8")) for f in glob.glob(f"{raw}/*.json")]
    games = [g for g in games if str(g["game_info"][0]["final"]) in ("1", "True")]
    unknown = {g["game_info"][0]["game_season_id"] for g in games} - set(YEAR)
    if unknown:
        raise SystemExit(f"new season id(s) {sorted(unknown)}: add them to YEAR before building")
    return sorted(games, key=lambda g: (g["game_info"][0]["game_date_iso"], g["game_info"][0]["game_id"]))


def elo(games: list[dict], k=6, home=30, revert=0.33, ot_win=0.75):
    """NHL-like settings, fixed in advance. Returns ratings and (year, p, home_won) per game."""
    ratings, year, out = {}, None, []
    for d in games:
        g = d["game_info"][0]
        y = YEAR[g["game_season_id"]]
        if y != year:
            ratings = {t: 1500 + (r - 1500) * (1 - revert) for t, r in ratings.items()}
            year = y
        h, a = g["home_team_id"], g["away_team_id"]
        diff = ratings.get(h, 1500) - ratings.get(a, 1500) + home
        p = 1 / (1 + 10 ** (-diff / 400))
        won = int(g["home_score"] > g["away_score"])
        ot = bool(g["has_shootout"]) or any(int(s["period_id"]) > 3 for s in d["scoring_summary"])
        actual, mult = (ot_win if won else 1 - ot_win) if ot else won, 1.0
        if not ot:
            wd = diff if won else -diff
            mult = math.log(abs(g["home_score"] - g["away_score"]) + 1) * 2.2 / (wd * 0.001 + 2.2)
        delta = k * mult * (actual - p)
        ratings[h] = ratings.get(h, 1500) + delta
        ratings[a] = ratings.get(a, 1500) - delta
        out.append((y, p, won))
    return ratings, out


def shift_end(x: dict) -> float:
    """When a shift ended, on the countdown clock. Under 1% have no end time; read as "to the end of the period" they
    left up to eight skaters a side on the ice, so they get a typical length instead."""
    return x["end_s"] if x["end_s"] is not None else max(0, x["start_s"] - NO_END)


def clock(e: dict) -> tuple[int, int] | None:
    """An event's period and its second in the game (every period counted as 1,200 s); None for a shootout."""
    raw = str(e["period_of_game"])
    period = 3 + int(raw[2:] or 1) if raw.startswith("OT") else int(raw) if raw.isdigit() else None
    if period is None:
        return None
    m, s = map(int, e["time_of_period"].split(":"))
    return period, (period - 1) * 1200 + m * 60 + s


def shorthanded(d: dict) -> np.ndarray:
    """Skaters each side is short, second by second: [away, home] x seconds, from the penalties called and the goals that end them.

    A goal against ends the minor nearest its end; under the PWHL's jailbreak rule a short-handed goal ends one too. A third
    penalty waits for the first to finish. Checked against the official power-play and short-handed marks on 1,498 goals of
    2023-26: 1,497 agree. Counting skaters from the shifts instead found only 84% of the power-play goals."""
    home = d["game_info"][0]["home_team_id"]
    events = []
    for e in d["pbp"]:
        at = clock(e) if e["event"] in ("penalty", "goal") else None
        if at is None:
            continue
        if e["event"] == "penalty":
            if str(e["power_play"]) == "1" and 0 < float(e["penalty_length"] or 0) < 10:   # not coincidental, not a misconduct
                events.append((at[1], 1, int(int(e["team_id"]) == home), float(e["penalty_length"])))
        else:
            events.append((at[1], 0, int(int(e["player_team_id"] or e["team_id"]) == home), 0.0))
    box: list[list[list]] = [[], []]   # per side: [start, end, is a minor]
    serving = lambda side, t: [p for p in box[side] if p[0] < t <= p[1]]
    for t, is_penalty, side, minutes in sorted(events, key=lambda x: x[:2]):
        if is_penalty:
            ends = sorted(p[1] for p in box[side] if p[1] > t)
            start = t if len(ends) < 2 else ends[-2]
            box[side].append([start, start + int(minutes * 60), minutes == 2])
            continue
        us, them = len(serving(side, t)), len(serving(1 - side, t))
        freed = 1 - side if them > us else side if us > them else None
        minors = [p for p in serving(freed, t) if p[2]] if freed is not None else []
        if minors:
            min(minors, key=lambda p: p[1])[1] = t
    out = np.zeros((2, 14400), int)
    for side in (0, 1):
        for start, end, _ in box[side]:
            out[side, start:end] += 1
    return np.minimum(out, 2)


def shots(games: list[dict]):
    """Shots on goal (empty net left out). The feed's `shot` rows include goals; `goal` rows repeat them."""
    rows = []
    for d in games:
        g = d["game_info"][0]
        sid = g["game_season_id"]
        short = shorthanded(d)
        empty = {(e["period_of_game"], e["time_of_period"], e["player_id"]) for e in d["pbp"]
                 if e["event"] == "goal" and str(e["empty_net"]) == "1"}
        prev = None
        for e in d["pbp"]:
            if e["event"] != "shot":
                continue
            t = clock(e)
            if t is None:
                continue
            period = t[0]
            t = t[1]
            tm = int(e["player_team_id"] or e["team_id"])
            rebound = prev is not None and prev[:2] == (period, tm) and t - prev[2] <= 3
            prev = (period, tm, t)
            if (e["period_of_game"], e["time_of_period"], e["player_id"]) in empty:
                continue
            man = int(short[1 - int(tm == g["home_team_id"])][max(0, t - 1)]) - int(short[int(tm == g["home_team_id"])][max(0, t - 1)])
            # rink spot, turned so every shot attacks the goal at x = +89
            x, y = float(e["x_coord"]), float(e["y_coord"])
            side = 1 if abs(math.hypot(89 - x, y) - float(e["shot_distance"])) < abs(math.hypot(89 + x, y) - float(e["shot_distance"])) else -1
            rows.append({
                "t": t, "x": round(side * x, 1), "y": round(side * y, 1),
                "game": g["game_id"], "sid": sid, "year": YEAR[sid], "team": tm, "goal": int(bool(e["goal"])),
                "shooter": int(e["player_id"]), "goalie": int(e["goalie_id"]), "dist": float(e["shot_distance"]),
                "angle": abs(float(e["shot_angle"])), "type": e["event_type"], "rebound": int(rebound),
                "man": man,
            })
    return rows


def features(rows):
    return np.array([[r["dist"] / 10, math.log(r["dist"] + 1), r["angle"] / 45, r["rebound"], r["man"]]
                     + [int(r["type"] == t) for t in SHOT_TYPES] for r in rows])


def fit(rows):
    return LogisticRegression(C=1, max_iter=5000).fit(features(rows), [r["goal"] for r in rows])


def score(rows) -> dict:
    """Walk-forward test, then give every shot an xG from a model fit on the other seasons."""
    years = sorted({r["year"] for r in rows})
    pred, base, actual = [], [], []
    for y in years[1:]:
        train, test = [r for r in rows if r["year"] < y], [r for r in rows if r["year"] == y]
        pred += list(fit(train).predict_proba(features(test))[:, 1])
        base += [np.mean([r["goal"] for r in train])] * len(test)
        actual += [r["goal"] for r in test]
    p, b, a = np.array(pred), np.array(base), np.array(actual)
    ll = lambda q: float(-(a * np.log(q) + (1 - a) * np.log(1 - q)).mean())
    for y in years:
        test = [r for r in rows if r["year"] == y]
        for r, q in zip(test, fit([r for r in rows if r["year"] != y]).predict_proba(features(test))[:, 1]):
            r["xg"] = float(q)
    return {"shots": len(a), "log_loss": ll(p), "base_log_loss": ll(b), "auc": float(roc_auc_score(a, p))}


def spot(position: str) -> str:
    """The feed's position as the NHL side writes it: C, L, R or D ("F" when the feed only says forward)."""
    return "D" if position.endswith("D") else {"LW": "L", "RW": "R"}.get(position, position)


def players(games, rows, key, goalie):
    """Everyone with a shot, and every skater who has played, split by season; the site pools the chosen seasons and
    rates them, pulled toward average."""
    info = {}
    for d in games:  # date order: the latest name, team and position win
        g = d["game_info"][0]
        year = YEAR[g["game_season_id"]]
        for r in d["game_rosters"]:
            pid = int(r["player_id"])
            p = info.setdefault(pid, {"id": pid, "first": year, "pos": None})
            p["name"] = f'{r["first_name"]} {r["last_name"]}'
            p["team"] = r["team_abbr"]
            p["pos"] = "G" if r["position"] == "G" else "D" if r["position"].endswith("D") else "F"
            at = spot(r["position"])
            if at != "F" or "spot" not in p:   # keep the last exact position over a bare "forward"
                p["spot"] = at
            p["born"] = r.get("birth_date") or p.get("born")
    sums = co.defaultdict(lambda: [0, 0, 0.0, 0.0])  # shots, goals, xg, variance
    for r in rows:
        t = sums[r[key], r["year"]]
        t[0] += 1
        t[1] += r["goal"]
        t[2] += r["xg"]
        t[3] += r["xg"] * (1 - r["xg"])
    # each season's xG is scaled to its goals, so a season the model misjudged doesn't pass for good or bad shooting or goaltending
    scale = {}
    for y in {r["year"] for r in rows}:
        mine = [r for r in rows if r["year"] == y]
        scale[y] = sum(r["goal"] for r in mine) / sum(r["xg"] for r in mine)
    out = {}
    for (pid, year), (n, goals, xg, var) in sums.items():
        xg *= scale[year]
        p = info.get(pid)
        if p is None or (p["pos"] == "G") != goalie:
            continue
        row = out.setdefault(pid, {**p, "former": FORMER.get(pid), "by": {}})
        row["by"][year] = [n, goals, round(xg, 3), round(var, 3)]
    if not goalie:   # no shots yet still counts: leaving them out would flatter everyone else's rank
        for pid in {int(r["player_id"]) for d in games for r in d["skaters"] if float(r["time_on_ice"] or 0) > 0}:
            if pid in info and info[pid]["pos"] != "G":
                out.setdefault(pid, {**info[pid], "former": FORMER.get(pid), "by": {}})
    return list(out.values())


def box(games, current):
    """Box-score totals by season (games, goals, assists, minutes) and this season's game log, per player."""
    totals, log = co.defaultdict(lambda: co.defaultdict(lambda: [0, 0, 0, 0.0])), co.defaultdict(list)
    for d in games:
        g = d["game_info"][0]
        year = YEAR[g["game_season_id"]]
        for r in d["skaters"] + d["goalies"]:
            mins = float(r["time_on_ice"] or 0)
            if mins <= 0:
                continue
            pid = int(r["player_id"])
            t = totals[pid][year]
            for i, v in enumerate((1, r["goals"] or 0, r["assists"] or 0, mins)):
                t[i] += v
            if year == current:
                log[pid].append([g["game_id"], r["goals"] or 0, r["assists"] or 0, round(mins, 1)])
    return totals, log


def regular(games, rows):
    """Skaters' regular seasons, the way the NHL side counts them: per player and season, games, goals, assists, minutes,
    shots on goal, goals on shots with an xG (so no empty nets or penalty shots), xG, the teams she played for, and shots of hers
    that were blocked (None before BLOCKS_FROM)."""
    xg = co.defaultdict(lambda: [0, 0.0])
    for r in rows:
        xg[r["shooter"], r["game"]][0] += r["goal"]
        xg[r["shooter"], r["game"]][1] += r["xg"]
    out = co.defaultdict(dict)
    for d in games:
        g = d["game_info"][0]
        if g["game_season_id"] not in REGULAR:
            continue
        codes = {g["home_team_id"]: g["home_team_abbr"], g["away_team_id"]: g["away_team_abbr"]}
        blocked = co.Counter(int(e["player_id"]) for e in d.get("pbp", ()) if e["event"] == "blocked_shot" and e.get("player_id"))
        for r in d["skaters"]:
            mins = float(r["time_on_ice"] or 0)
            if mins <= 0:
                continue
            pid = int(r["player_id"])
            t = out[pid].setdefault(YEAR[g["game_season_id"]], [0, 0, 0, 0.0, 0, 0, 0.0, [], 0])
            t[8] += blocked[pid]
            goals, x = xg[pid, g["game_id"]]
            for i, v in enumerate((1, r["goals"] or 0, r["assists"] or 0, mins, r["shots"] or 0, goals, x)):
                t[i] += v
            code = codes[r["team_id"]]
            if code not in t[7]:
                t[7].append(code)
    return {pid: {y: [*t[:3], round(t[3], 1), *t[4:6], round(t[6], 3), "/".join(t[7]), t[8] if y >= BLOCKS_FROM else None]
                  for y, t in by.items()} for pid, by in out.items()}


def goalie_track(games, rows) -> dict:
    """Each goalie's running totals after every game she faced a shot in, playoffs included: [date, season, goals allowed, xGA].
    xGA is scaled to each season's goals, as in `players`, so the last line is what her talent is worked out from."""
    day = {d["game_info"][0]["game_id"]: d["game_info"][0]["game_date_iso"][:10] for d in games}
    scale, sums = co.defaultdict(lambda: [0, 0.0]), co.defaultdict(lambda: [0, 0.0])
    for r in rows:
        scale[r["year"]][0] += r["goal"]
        scale[r["year"]][1] += r["xg"]
        sums[r["goalie"], day[r["game"]], r["year"]][0] += r["goal"]
        sums[r["goalie"], day[r["game"]], r["year"]][1] += r["xg"]
    out = co.defaultdict(list)
    for (pid, date, year), (ga, xg) in sorted(sums.items(), key=lambda x: x[0][1]):
        last = out[pid][-1] if out[pid] else [None, None, 0, 0.0]
        out[pid].append([date, year, last[2] + ga, last[3] + xg * scale[year][0] / scale[year][1]])
    return {pid: [[d, y, g, round(x, 2)] for d, y, g, x in v] for pid, v in out.items()}


def regular_goalies(games, rows):
    """Goalies' regular seasons: per player and season, games, minutes, shots faced, goals allowed, xGA, and teams. Empty nets are
    left out. As on the NHL side, each season's xGA is scaled so the average goalie's goals saved above expected is 0."""
    faced = co.defaultdict(lambda: [0, 0, 0.0])
    goals, xg = co.Counter(), co.defaultdict(float)
    for r in rows:
        if r["sid"] not in REGULAR:
            continue
        for i, v in enumerate((1, r["goal"], r["xg"])):
            faced[r["goalie"], r["game"]][i] += v
        goals[r["year"]] += r["goal"]
        xg[r["year"]] += r["xg"]
    out = co.defaultdict(dict)
    for d in games:
        g = d["game_info"][0]
        if g["game_season_id"] not in REGULAR:
            continue
        year = YEAR[g["game_season_id"]]
        codes = {g["home_team_id"]: g["home_team_abbr"], g["away_team_id"]: g["away_team_abbr"]}
        for r in d["goalies"]:
            mins = float(r["time_on_ice"] or 0)
            if mins <= 0:
                continue
            t = out[int(r["player_id"])].setdefault(year, [0, 0.0, 0, 0, 0.0, []])
            for i, v in enumerate((1, mins, *faced[int(r["player_id"]), g["game_id"]])):
                t[i] += v
            if codes[r["team_id"]] not in t[5]:
                t[5].append(codes[r["team_id"]])
    return {pid: {y: [t[0], round(t[1], 1), t[2], t[3], round(t[4] * goals[y] / xg[y], 3) if xg[y] else 0.0, "/".join(t[5])]
                  for y, t in by.items()} for pid, by in out.items()}


def read_odds(path) -> list[dict]:
    """The dated record of playoff odds (data/pwhl/playoff_odds.csv, one entry a day), as {date, last night counted, odds by team}."""
    if not path or not Path(path).exists():
        return []
    days: dict[str, dict] = {}
    for r in csv.DictReader(Path(path).read_text(encoding="utf-8").splitlines()):
        day = days.setdefault(r["made"], {"through": r["through"], "odds": {}})
        day["odds"][r["team"]] = float(r["playoffs"])
    return [{"date": d, **o} for d, o in sorted(days.items())]


def goal_odds(xgs: list[float]) -> str:
    """Chances of 0, 1, 2 ... goals from these shots, ";"-joined as in the NHL export."""
    p = np.array([1.0])
    for x in xgs:
        p = np.append(p * (1 - x), 0) + np.insert(p * x, 0, 0)
    keep = max(1, int((p > 5e-5).nonzero()[0].max()) + 1)
    return ";".join(f"{v:.4f}" for v in p[:keep])


ROW_COLS = ["game_id", "date", "player_id", "name", "pos", "team", "opp", "toi", "toi_5v5", "toi_pp", "toi_pk", "isog", "g", "a", "ixg",
            "oi_xgf_5v5", "oi_xga_5v5", "ga", "xga_faced", "gk_dist"]


def on_ice(d):
    """Who is on the ice, second by second, from the shifts: (length in seconds, {(side, player): on}, 5v5, skaters each side is short).
    Sides are 0 away, 1 home. 5v5: nobody serving a penalty and both goalies in, overtime left out."""
    roster = {int(r["player_id"]): r for r in d["game_rosters"]}
    extra = [clock(e)[1] for e in d["pbp"] if e["event"] == "goal" and clock(e) and clock(e)[0] > 3]
    past = any(int(x["period"]) > 3 for x in d["shifts"])
    end = max(extra) if extra else 3900 if past else 3600
    short = shorthanded(d)[:, :end]
    on, net = {}, np.zeros((2, end), bool)
    for x in d["shifts"]:
        pid, period, side = int(x["player_id"]), int(x["period"]), int(x["home"])
        if pid not in roster:
            continue
        length, base = 300 if period > 3 else 1200, (period - 1) * 1200
        goalie = roster[pid]["position"] == "G"
        stop = x["end_s"] or 0 if goalie else shift_end(x)   # an unclosed goalie shift runs to the end of the period
        a, b = max(0, base + length - int(x["start_s"])), max(0, base + length - int(stop))
        if goalie:
            net[side, a:b] = True
        else:
            on.setdefault((side, pid), np.zeros(end, bool))[a:b] = True
    even = (short[0] == 0) & (short[1] == 0) & net[0] & net[1]
    even[3600:] = False
    return end, on, even, short


def regular_onice(games, rows):
    """Skaters' 5v5 on-ice results by regular season, with the NHL side's game-to-game errors: games with 5v5 time, 5v5 minutes, xG for,
    xG against, goals for, goals against, share of the xG, that share minus the team's without her, then the standard errors of
    xG for and against per 60 and of the two shares (None under 10 games). Goals use the official on-ice lists; xG uses the shifts,
    which match about 9 in 10 of the skaters on those lists. Also each season's 5v5 xG per team per 60. The key "all" pools the seasons."""
    import pandas as pd
    from .xg.export import onice_se
    by_game = co.defaultdict(list)
    for r in rows:
        by_game[r["game"]].append(r)
    lines, league = co.defaultdict(list), co.defaultdict(lambda: [0.0, 0.0])
    for d in games:
        g = d["game_info"][0]
        if g["game_season_id"] not in REGULAR:
            continue
        year, home = YEAR[g["game_season_id"]], g["home_team_id"]
        end, on, even, _ = on_ice(d)
        ice, team = co.defaultdict(lambda: [0.0, 0.0, 0, 0]), [0.0, 0.0]
        for r in by_game[g["game_id"]]:
            t, side = max(0, r["t"] - 1), int(r["team"] == home)
            if t < end and even[t]:
                team[side] += r["xg"]
                for (s, pid), v in on.items():
                    if v[t]:
                        ice[s, pid][0 if s == side else 1] += r["xg"]
        for e in d["pbp"]:
            at = clock(e) if e["event"] == "goal" else None
            if at is None or max(0, at[1] - 1) >= end or not even[max(0, at[1] - 1)]:
                continue
            side = int(int(e["player_team_id"] or e["team_id"]) == home)
            for sign, s, i in (("plus", side, 2), ("minus", 1 - side, 3)):
                for n in ("one", "two", "three", "four", "five", "six"):
                    if e.get(f"{sign}_player_{n}_id"):
                        ice[s, int(e[f"{sign}_player_{n}_id"])][i] += 1
        league[year][0] += sum(team)
        league[year][1] += 2 * even.sum() / 60
        for (s, pid), v in on.items():
            mins = (v & even).sum() / 60
            if mins > 0:
                xgf, xga, gf, ga = ice[s, pid]
                lines[year].append((pid, "S", 1, mins, xgf, xga, team[s], team[1 - s], gf, ga))
    out = co.defaultdict(dict)
    cols = ["player_id", "pos", "has_shifts", "toi_5v5", "oi_xgf_5v5", "oi_xga_5v5", "team_xgf_5v5", "team_xga_5v5", "gf", "ga"]
    num = lambda x, n: None if x is None or not np.isfinite(x) else round(float(x), n)
    for v, x in ((lines, [r for y in lines.values() for r in y]), (league, [sum(t) for t in zip(*league.values())])):
        v["all"] = x
    for year, v in lines.items():
        pg = pd.DataFrame(v, columns=cols)
        se = onice_se(pg).set_index("player_id")
        for pid, x in pg.groupby("player_id"):
            t = x[cols[3:]].sum()
            f, a = t["oi_xgf_5v5"], t["oi_xga_5v5"]
            of, oa = t["team_xgf_5v5"] - f, t["team_xga_5v5"] - a
            share = f / (f + a) if f + a > 0 else None
            rel = share - of / (of + oa) if share is not None and of + oa > 0 else None
            out[int(pid)][year] = [len(x), round(float(t["toi_5v5"]), 1), num(f, 2), num(a, 2), int(t["gf"]), int(t["ga"]), num(share, 4), num(rel, 4),
                                   *(num(e, 4) for e in se.loc[pid])]
    return dict(out), {y: round(60 * x / m, 3) for y, (x, m) in league.items() if m}


def night_rows(games, rows, year) -> dict:
    """One regular season's player-games and special-teams games, in the NHL export's shapes, so the site and the cards can use the
    NHL code. 5v5: nobody serving a penalty and both goalies in. Who is on the ice comes from the shifts, which match about 89% of
    the skaters officially listed at goals, so on-ice numbers are rougher than the NHL's."""
    by_game = co.defaultdict(list)
    for r in rows:
        by_game[r["game"]].append(r)
    out, special, work = [], [], []
    for d in games:
        g = d["game_info"][0]
        if YEAR[g["game_season_id"]] != year or g["game_season_id"] not in REGULAR:
            continue
        gid, day, mine = g["game_id"], g["game_date_iso"][:10], by_game[g["game_id"]]
        code = [g["away_team_abbr"], g["home_team_abbr"]]
        side_of = {g["away_team_id"]: 0, g["home_team_id"]: 1}
        roster = {int(r["player_id"]): r for r in d["game_rosters"]}
        end, on, even, short = on_ice(d)
        up = [short[1 - i] > short[i] for i in (0, 1)]   # up[i]: side i has more skaters
        ice = co.defaultdict(lambda: [0.0, 0.0])
        for r in mine:
            t = max(0, r["t"] - 1)
            if t < end and even[t]:
                for (side, pid), v in on.items():
                    if v[t]:
                        ice[pid][0 if code[side] == code[side_of[r["team"]]] else 1] += r["xg"]
        for r in d["skaters"]:
            mins, pid = float(r["time_on_ice"] or 0), int(r["player_id"])
            if mins <= 0:
                continue
            side = side_of[r["team_id"]]
            v = on.get((side, pid), np.zeros(end, bool))
            own = [q for q in mine if q["shooter"] == pid]
            out.append([gid, day, pid, f'{r["first_name"]} {r["last_name"]}', spot(r["position"]), code[side], code[1 - side], round(mins, 1),
                        round((v & even).sum() / 60, 2), round((v & up[side]).sum() / 60, 2), round((v & up[1 - side]).sum() / 60, 2),
                        r["shots"] or 0, r["goals"] or 0, r["assists"] or 0, round(sum(q["xg"] for q in own), 3),
                        round(ice[pid][0], 3), round(ice[pid][1], 3), None, None, None])
        for r in d["goalies"]:
            mins, pid = float(r["time_on_ice"] or 0), int(r["player_id"])
            if mins <= 0:
                continue
            side, faced = side_of[r["team_id"]], [q for q in mine if q["goalie"] == pid]
            out.append([gid, day, pid, f'{r["first_name"]} {r["last_name"]}', "G", code[side], code[1 - side], round(mins, 1), None, None, None, 0,
                        r["goals"] or 0, r["assists"] or 0, 0, None, None, sum(q["goal"] for q in faced), round(sum(q["xg"] for q in faced), 3),
                        goal_odds([q["xg"] for q in faced])])
        for i in (0, 1):
            def tally(side, sign):
                got = [q for q in mine if side_of[q["team"]] == side and np.sign(q["man"]) == sign]
                return round(sum(q["xg"] for q in got), 3), sum(q["goal"] for q in got)
            (px, pg), (sx, sg), (kx, kg), (hx, hg) = tally(i, 1), tally(1 - i, -1), tally(1 - i, 1), tally(i, -1)
            special.append({"game_id": gid, "date": day, "team": code[i], "pp_min": round(up[i].sum() / 60, 2), "pp_xg": px, "pp_g": pg,
                            "pp_sh_xga": sx, "pp_sh_ga": sg, "pk_min": round(up[1 - i].sum() / 60, 2), "pk_xga": kx, "pk_ga": kg,
                            "pk_sh_xg": hx, "pk_sh_g": hg})
        who = co.defaultdict(lambda: [0, 0, 0, 0.0])   # power play: goals, assists, shots, ixG
        for q in mine:
            if q["man"] > 0:
                w = who[q["team"], q["shooter"]]
                w[2] += 1
                w[3] += q["xg"]
        for s in d["scoring_summary"]:
            if s["is_power_play"]:
                who[s["team_id"], int(s["scorer_id"])][0] += 1
                for k in (1, 2):
                    if s.get(f"assist_{k}_id"):
                        who[s["team_id"], int(s[f"assist_{k}_id"])][1] += 1
        work += [{"game_id": gid, "team": code[side_of[t]], "player_id": pid, "pp_g": w[0], "pp_a": w[1], "pp_sog": w[2], "pp_ixg": round(w[3], 3)}
                 for (t, pid), w in who.items()]
    return {"cols": ROW_COLS, "rows": out, "st": special, "stp": work}


def game_detail(d, mine):
    """One game's page: goals, shots with their xG and rink spot, and each player's line."""
    g = d["game_info"][0]
    codes = {g["home_team_id"]: g["home_team_abbr"], g["away_team_id"]: g["away_team_abbr"]}
    names = {int(r["player_id"]): f'{r["first_name"]} {r["last_name"]}' for r in d["game_rosters"]}
    shots_by, faced = co.defaultdict(lambda: [0, 0.0]), co.defaultdict(lambda: [0, 0, 0.0])
    for r in mine:
        shots_by[r["shooter"]][0] += 1
        shots_by[r["shooter"]][1] += r["xg"]
        f = faced[r["goalie"]]
        f[0] += 1
        f[1] += r["goal"]
        f[2] += r["xg"]
    return {
        "id": g["game_id"], "venue": g["game_venue"],
        "goals": [{"period": s["period"], "time": s["time"], "team": s["team_abbr"], "scorer": int(s["scorer_id"]),
                   "name": f'{s["scorer_first"]} {s["scorer_last"]}',
                   "assists": [f'{s[f"assist_{i}_first"]} {s[f"assist_{i}_last"]}' for i in (1, 2) if s.get(f"assist_{i}_id")],
                   "tag": "PP" if s["is_power_play"] else "SH" if s["is_short_handed"] else "EN" if s["is_empty_net"] else None}
                  for s in d["scoring_summary"]],
        "shots": [{"team": codes[r["team"]], "t": r["t"], "xg": round(r["xg"], 3), "goal": r["goal"], "x": r["x"], "y": r["y"],
                   "name": names.get(r["shooter"], ""), "id": r["shooter"], "goalie": r["goalie"],
                   "st": "PP" if r["man"] > 0 else "SH" if r["man"] < 0 else "EV"} for r in mine],
        "skaters": [{"id": int(r["player_id"]), "name": names[int(r["player_id"])], "team": codes[r["team_id"]],
                     "min": r["time_on_ice"], "g": r["goals"] or 0, "a": r["assists"] or 0,
                     "shots": shots_by[int(r["player_id"])][0], "xg": round(shots_by[int(r["player_id"])][1], 2)}
                    for r in d["skaters"] if (r["time_on_ice"] or 0) > 0],
        "goalies": [{"id": int(r["player_id"]), "name": names[int(r["player_id"])], "team": codes[r["team_id"]],
                     "faced": faced[int(r["player_id"])][0], "ga": faced[int(r["player_id"])][1],
                     "xg": round(faced[int(r["player_id"])][2], 2)}
                    for r in d["goalies"] if (r["time_on_ice"] or 0) > 0],
    }


def read_ics(text: str) -> list[dict]:
    """Games from a calendar export: summaries are "Away @ Home", times UTC. Dates are given in Eastern time."""
    out = []
    for event in text.split("BEGIN:VEVENT")[1:]:
        f = dict(line.split(":", 1) for line in event.splitlines() if ":" in line)
        away, home = f["SUMMARY"].strip().split(" @ ")
        unknown = {away, home} - set(CALENDAR)
        if unknown:
            raise SystemExit(f"calendar has unknown team(s) {sorted(unknown)}: add them to CALENDAR")
        start = datetime.strptime(f["DTSTART"].strip(), "%Y%m%dT%H%M%SZ").replace(tzinfo=timezone.utc)
        out.append({"date": start.astimezone(ZoneInfo("America/New_York")).date().isoformat(),
                    "away": CALENDAR[away], "home": CALENDAR[home]})
    return sorted(out, key=lambda g: g["date"])


def read_schedule(path) -> list[dict]:
    """The season schedule: the committed date,away,home CSV, or a calendar export (.ics) to rebuild it from."""
    text = Path(path).read_text(encoding="utf-8")
    if str(path).endswith(".ics"):
        return read_ics(text)
    return list(csv.DictReader(text.splitlines()))


def upcoming(path, through, elo_by_code, home=30):
    """Games still to play from an optional hand-supplied calendar (the data source has no future games)."""
    if not path or not Path(path).exists():
        return []
    out = []
    for g in read_schedule(path):
        if g["date"] <= through:
            continue
        p = 1 / (1 + 10 ** (-(elo_by_code.get(g["home"], 1500) - elo_by_code.get(g["away"], 1500) + home) / 400))
        out.append({**g, "home_chance": round(p, 4)})
    return out


def odds(schedule, results, elo_by_code, home=30, sims=20000, spread=50, extra_rate=0.27, seed=1,
         conferences=CONFERENCES):
    """Playoff chances: play out the remaining games. Each run first nudges every team's strength (sd `spread` ELO
    points, the best fit on the 2023-26 seasons, though only just). `results`: this season's regular-season games."""
    if not schedule:
        return None
    codes = [c for conf in conferences.values() for c in conf]
    ix = {c: i for i, c in enumerate(codes)}
    rng = np.random.default_rng(seed)
    points, reg_wins, played = np.zeros((sims, len(codes))), np.zeros((sims, len(codes))), np.zeros(len(codes), int)

    def add(h, a, home_won, ot):
        for team, won in ((h, home_won), (a, ~home_won)):
            points[:, team] += np.where(won, np.where(ot, 2, 3), np.where(ot, 1, 0))
            reg_wins[:, team] += won & ~ot

    for g in results:
        h, a = ix[g["home"]], ix[g["away"]]
        add(h, a, np.full(sims, g["home_goals"] > g["away_goals"]), np.full(sims, g["extra"] is not None))
        played[[h, a]] += 1
    now = points[0].copy()
    strength = np.array([elo_by_code.get(c, 1500) for c in codes]) + spread * rng.standard_normal((sims, len(codes)))
    for g in schedule:
        h, a = ix[g["home"]], ix[g["away"]]
        p = 1 / (1 + 10 ** (-(strength[:, h] - strength[:, a] + home) / 400))
        add(h, a, rng.random(sims) < p, rng.random(sims) < extra_rate)
    # points, then regulation wins, then a coin flip
    order = points * 1000 + reg_wins + rng.random(points.shape) / 2
    rows, cut = [], {}
    for conf, members in conferences.items():
        cols = [ix[c] for c in members]
        ranked = -np.sort(-points[:, cols], axis=1)
        cut[conf] = round(float((ranked[:, 3] + ranked[:, 4]).mean() / 2), 1)   # between the last team in and the first out
        rank = (-order[:, cols]).argsort(axis=1).argsort(axis=1)
        for j, c in enumerate(members):
            lo, hi = np.percentile(points[:, ix[c]], [10, 90])
            rows.append({"code": c, "conference": conf, "playoffs": round(float((rank[:, j] < 4).mean()), 3),
                         "gp": int(played[ix[c]]), "points": int(now[ix[c]]), "mean": round(float(points[:, ix[c]].mean()), 1),
                         "low": int(lo), "high": int(hi),
                         "dist": [[int(p), round(float(n) / sims, 4)] for p, n in zip(*np.unique(points[:, ix[c]], return_counts=True))]})
    return {"sims": sims, "rows": rows, "cut": cut}


def build(raw: str, schedule: str | None = None, odds_record: str | None = None) -> dict:
    games = load(raw)
    elo_now, preds = elo(games)
    # home win chance going in, and how each game ended, by game id
    going_in = {d["game_info"][0]["game_id"]: p for d, (_, p, _) in zip(games, preds)}
    extra = {d["game_info"][0]["game_id"]:
             "SO" if d["game_info"][0]["has_shootout"] else
             "OT" if any(int(s["period_id"]) > 3 for s in d["scoring_summary"]) else None for d in games}
    rows = shots(games)
    xg_test = score(rows)
    info = [d["game_info"][0] for d in games]
    current = max(YEAR[g["game_season_id"]] for g in info)
    # Show the current season's team xG share once the typical team has MIN_TEAM_GAMES (the site widens early ranges),
    # and say plainly it is last season's until then.
    played = co.Counter()
    for g in info:
        if YEAR[g["game_season_id"]] == current and g["game_season_id"] in REGULAR:
            played[g["home_team_id"]] += 1
            played[g["away_team_id"]] += 1
    prior_year = any(YEAR[g["game_season_id"]] == current - 1 and g["game_season_id"] in REGULAR for g in info)
    xg_year = current if (not prior_year or (played and np.median(list(played.values())) >= MIN_TEAM_GAMES)) else current - 1
    xg_by = co.defaultdict(float)
    for r in rows:
        xg_by[r["game"], r["team"]] += r["xg"]
    names_t, codes_t = {}, {}
    for g in info:
        for side in ("home", "away"):
            names_t[g[f"{side}_team_id"]] = g[f"{side}_team"]
            codes_t[g[f"{side}_team_id"]] = g[f"{side}_team_abbr"]
    split = co.defaultdict(list)
    for g in info:
        if YEAR[g["game_season_id"]] == xg_year and g["game_season_id"] in REGULAR:
            h, a = g["home_team_id"], g["away_team_id"]
            for t, o_ in ((h, a), (a, h)):
                split[t].append((xg_by[g["game_id"], t], xg_by[g["game_id"], o_]))
    # ELO after each game, and each regular season's record and xG share
    history, running = co.defaultdict(list), {}
    for i, d in enumerate(games):
        g = d["game_info"][0]
        after, _ = elo(games[: i + 1])
        for t in (g["home_team_id"], g["away_team_id"]):
            history[t].append([g["game_date_iso"][:10], round(after[t])])
    by_season = co.defaultdict(lambda: co.defaultdict(list))
    for g in info:
        if g["game_season_id"] not in REGULAR:
            continue
        h, a = g["home_team_id"], g["away_team_id"]
        for t, o_, gf, ga in ((h, a, g["home_score"], g["away_score"]), (a, h, g["away_score"], g["home_score"])):
            by_season[t][YEAR[g["game_season_id"]]].append((xg_by[g["game_id"], t], xg_by[g["game_id"], o_], gf, ga, extra[g["game_id"]]))

    def line(v):
        f, a = np.array([x[0] for x in v]), np.array([x[1] for x in v])
        s = f.sum() / (f + a).sum()
        se = (f - s * (f + a)).std(ddof=1) * len(f) ** 0.5 / (f + a).sum() if len(f) >= MIN_TEAM_GAMES else None  # too few games for a fair range: no colour
        rec = [sum(1 for x in v if (x[2] > x[3]) == won and bool(x[4]) == ot) for won, ot in ((True, False), (True, True), (False, True), (False, False))]
        return {"gp": len(v), "record": rec, "gf": sum(x[2] for x in v), "ga": sum(x[3] for x in v),
                "share": round(float(s), 4), "se": None if se is None else round(float(se), 4),
                "xgf": round(float(f.mean()), 2), "xga": round(float(a.mean()), 2)}

    # where each team began this season: last season's rating pulled a third of the way back
    before, _ = elo([d for d in games if YEAR[d["game_info"][0]["game_season_id"]] < current])
    opening = {t: 1500 + (r - 1500) * (1 - 0.33) for t, r in before.items()}
    teams = []
    for t, name in names_t.items():
        row = {"code": codes_t[t], "name": name, "elo": round(elo_now.get(t, 1500)), "gp": 0,
               "share": None, "se": None, "xgf": None, "xga": None}
        if len(split.get(t, ())) >= MIN_TEAM_GAMES:
            f, a = np.array([x[0] for x in split[t]]), np.array([x[1] for x in split[t]])
            s = f.sum() / (f + a).sum()
            row.update(gp=len(f), share=round(float(s), 4), xgf=round(float(f.mean()), 2), xga=round(float(a.mean()), 2),
                       se=round(float((f - s * (f + a)).std(ddof=1) * len(f) ** 0.5 / (f + a).sum()), 4))
        row["history"] = history[t]
        row["start"] = round(opening.get(t, 1500))
        row["seasons"] = {y: line(v) for y, v in by_season[t].items()}
        teams.append(row)
    # forecast test: after the first season, against the home-win rate known at the time
    first = min(y for y, _, _ in preds)
    ll = lambda p, w: -math.log(p if w else 1 - p)
    model, home_only = [], []
    for y, p, w in preds:
        if y == first:
            continue
        past = [x for yy, _, x in preds if yy < y]
        model.append(ll(p, w))
        home_only.append(ll((sum(past) + 1) / (len(past) + 2), w))
    totals, log = box(games, current)
    skaters, goalies = players(games, rows, "shooter", False), players(games, rows, "goalie", True)
    shot_log = co.defaultdict(lambda: [0, 0.0])
    for r in rows:
        if r["year"] == current:
            for pid in (r["shooter"], r["goalie"]):
                shot_log[pid, r["game"]][0] += 1
                shot_log[pid, r["game"]][1] += r["xg"]
    seasons = regular(games, rows)
    ice, league_5v5 = regular_onice(games, rows)
    for p in skaters:
        p["reg"] = seasons.get(p["id"], {})
        p["ice"] = ice.get(p["id"], {})
    nets = regular_goalies(games, rows)
    track = goalie_track(games, rows)
    for p in goalies:
        p["net"] = nets.get(p["id"], {})
        p["track"] = track.get(p["id"], [])
    for p in skaters + goalies:
        p["box"] = {y: [t[0], t[1], t[2], round(t[3])] for y, t in totals[p["id"]].items()}
        p["log"] = [x + [shot_log[p["id"], x[0]][0], round(shot_log[p["id"], x[0]][1], 2)] for x in log[p["id"]]]
    through = max(g["game_date_iso"] for g in info)[:10]
    details = {}
    for d in games:
        g = d["game_info"][0]
        if YEAR[g["game_season_id"]] == current:
            details[g["game_id"]] = game_detail(d, [r for r in rows if r["game"] == g["game_id"]])
    strength = {t["code"]: t["elo"] for t in teams}
    coming = upcoming(schedule, through, strength)
    results = [{"home": g["home_team_abbr"], "away": g["away_team_abbr"], "home_goals": g["home_score"],
                "away_goals": g["away_score"], "extra": extra[g["game_id"]]}
               for g in info if YEAR[g["game_season_id"]] == current and g["game_season_id"] in REGULAR]
    return {
        "details": details,
        "nights": night_rows(games, rows, current),
        "schedule": coming,
        "odds": odds(coming, results, strength) if current == 2027 else None,
        "odds_history": read_odds(odds_record),
        "through": max(g["game_date_iso"] for g in info)[:10], "current_season": current, "xg_season": xg_year, "min_games": MIN_TEAM_GAMES,
        "teams": sorted(teams, key=lambda t: -t["elo"]),
        "games": [{"id": g["game_id"], "date": g["game_date_iso"][:10], "home": g["home_team_abbr"], "away": g["away_team_abbr"],
                   "home_chance": round(going_in[g["game_id"]], 4), "extra": extra[g["game_id"]],
                   "regular": g["game_season_id"] in REGULAR,
                   "home_goals": g["home_score"], "away_goals": g["away_score"],
                   "home_xg": round(xg_by[g["game_id"], g["home_team_id"]], 2),
                   "away_xg": round(xg_by[g["game_id"], g["away_team_id"]], 2)}
                  for g in reversed(info) if YEAR[g["game_season_id"]] == current],
        "skaters": skaters,
        "goalies": goalies,
        "league_5v5": league_5v5,
        "xg_test": xg_test,
        "elo_test": {"games": len(model), "elo": float(np.mean(model)), "home_only": float(np.mean(home_only)),
                     "coin": math.log(2)},
    }


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--raw", required=True)
    ap.add_argument("--out", default="output/pwhl/site.json")
    ap.add_argument("--schedule", default="data/pwhl/schedule.csv", help="date,away,home CSV or calendar export (.ics)")
    ap.add_argument("--odds-record", default="data/pwhl/playoff_odds.csv", help="the dated record pwhl_log keeps")
    args = ap.parse_args()
    data = build(args.raw, args.schedule, args.odds_record)
    out = Path(args.out)
    (out.parent / "games").mkdir(parents=True, exist_ok=True)
    (out.parent / "nights.json").write_text(json.dumps(data.pop("nights"), ensure_ascii=False), encoding="utf-8")
    for gid, detail in data.pop("details").items():
        (out.parent / "games" / f"{gid}.json").write_text(json.dumps(detail, ensure_ascii=False), encoding="utf-8")
    out.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    print(f"{out}: through {data['through']}, {len(data['skaters'])} skaters, {len(data['goalies'])} goalies; "
          f"xG {data['xg_test']['log_loss']:.4f}, ELO {data['elo_test']['elo']:.4f}")


if __name__ == "__main__":
    main()
