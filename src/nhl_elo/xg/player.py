"""Player xG: individual, on-ice and goalie numbers per game, and season totals.

Inputs per game: the scored shots (rolling_xg output with xg / xg_flurry), the shift chart
(api.nhle.com/stats/rest/en/shiftcharts) and the box score (positions, names, total TOI).

Skaters
    ixG        individual xG: raw xG of the player's own unblocked attempts (every shot he took counts)
    G − ixG    finishing above expected
    on-ice     flurry-adjusted xG for / against while he was on the ice, all situations and 5v5
               (5v5 = the shot's own strength state, as in the team tables). Needs a shift chart.
    rel        his on-ice 5v5 xGF% minus the team's 5v5 xGF% with him off the ice
Goalies
    xGA        raw xG of unblocked shots on him (empty-net shots excluded)
    GSAx       xGA − GA (positive = saved more than expected)

A player is on the ice for an event at time t if his shift has start < t ≤ end (a goal at the end of a shift
counts for the players coming off; players starting a shift at the faceoff that follows don't).
"""

from __future__ import annotations

import gzip
import json
import re
from html.parser import HTMLParser
from pathlib import Path

import numpy as np
import pandas as pd

from ..config import CACHE_DIR
from .io import write_json_gz

SHIFTS_DIR = CACHE_DIR / "shifts"
BOX_DIR = CACHE_DIR / "box"
SHIFT_URL = "https://api.nhle.com/stats/rest/en/shiftcharts?cayenneExp=gameId={gid}"
BOX_URL = "https://api-web.nhle.com/v1/gamecenter/{gid}/boxscore"
# The NHL's own time-on-ice reports (home = TH, visitor = TV). The shift chart API was empty for two weeks of the
# 2026-27 season (Oct 22-28, Nov 12-19) while these pages were complete, so they are the fallback.
HTML_SHIFT_URL = "https://www.nhl.com/scores/htmlreports/{season}/T{side}{short}.HTM"


# ---------------------------------------------------------------- fetch / load

def _cached(path: Path, url: str, client=None, keep=None) -> dict:
    """The cached response at `path`, else download it; cache it only if `keep(data)` (default: always).

    The write is atomic, and a response that isn't kept is never written, so nothing is ever deleted here:
    a concurrent run that did get a full response keeps its file. A cached file that fails `keep` is refetched."""
    if path.exists():
        with gzip.open(path, "rt", encoding="utf-8") as f:
            data = json.load(f)
        if keep is None or keep(data):
            return data
        # cached by an older version that kept empty responses: ask again, and overwrite only if now kept
    from ..api import Client

    data = (client or Client())._download(url)
    if keep is None or keep(data):
        write_json_gz(data, path)
    return data


def load_box(gid: int, client=None) -> dict:
    return _cached(BOX_DIR / f"{gid}.json.gz", BOX_URL.format(gid=gid), client)


def _shift_rows(data: dict) -> list[dict]:
    return [r for r in data.get("data", []) if r.get("typeCode") == 517 and r.get("startTime") and r.get("endTime")]


class _Cells(HTMLParser):
    """Every <tr> of an NHL time-on-ice report as a list of (css class, text) cells."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.rows: list[list[tuple[str, str]]] = []
        self._row: list[tuple[str, str]] | None = None
        self._cell: list[str] | None = None
        self._cls = ""

    def handle_starttag(self, tag, attrs):
        if tag == "tr":
            self._row = []
        elif tag == "td" and self._row is not None:
            self._cell, self._cls = [], dict(attrs).get("class") or ""

    def handle_data(self, data):
        if self._cell is not None:
            self._cell.append(data)

    def handle_endtag(self, tag):
        if tag == "td" and self._cell is not None and self._row is not None:
            self._row.append((self._cls, " ".join("".join(self._cell).split())))
            self._cell = None
        elif tag == "tr" and self._row is not None:
            self.rows.append(self._row)
            self._row = None


_PLAYER = re.compile(r"^(\d+)\s+\S.*,")
_ELAPSED = re.compile(r"^(\d+:\d\d)\s*/")


def parse_shift_report(html: str, team_id: int, sweaters: dict[int, int]) -> list[dict]:
    """Shift rows (the shape of the API's typeCode 517 rows) from one team's time-on-ice report.

    `sweaters` maps sweater number to player id for that team (from the box score). Times are elapsed in the period,
    "m:ss", like the API's startTime / endTime. A player heading is a cell like "6 LARSSON, ADAM"; his shifts follow
    as rows of shift #, period, "start / remaining", "end / remaining", duration, event."""
    parser = _Cells()
    parser.feed(html)
    out, pid = [], None
    for row in parser.rows:
        texts = [t for _, t in row]
        head = next((t for c, t in row if "playerHeading" in c), None)
        if head is None and len(texts) == 1 and _PLAYER.match(texts[0]):
            head = texts[0]
        if head is not None and _PLAYER.match(head):
            pid = sweaters.get(int(_PLAYER.match(head).group(1)))
            continue
        if pid is None or len(texts) < 5 or not texts[0].isdigit():
            continue
        per = {"OT": 4}.get(texts[1], texts[1])
        a, b = _ELAPSED.match(texts[2]), _ELAPSED.match(texts[3])
        if not (str(per).isdigit() and a and b):
            continue      # shootout, summary and total rows
        out.append({"typeCode": 517, "playerId": pid, "teamId": team_id, "period": int(per),
                    "startTime": a.group(1), "endTime": b.group(1)})
    return out


def html_shift_rows(gid: int, client=None) -> list[dict]:
    """Shift rows for both teams from the NHL's HTML reports, or [] unless both reports parse into a full game."""
    from ..api import Client

    c = client or Client()
    box = load_box(gid, c)
    season, short = str(gid)[:4], str(gid)[4:]
    if len(short) != 6:
        return []
    rows: list[dict] = []
    for side, key in (("H", "homeTeam"), ("V", "awayTeam")):
        sw = {}
        for grp in ("forwards", "defense", "goalies"):
            for q in box.get("playerByGameStats", {}).get("homeTeam" if side == "H" else "awayTeam", {}).get(grp, []):
                if q.get("sweaterNumber") is not None:
                    sw[int(q["sweaterNumber"])] = q["playerId"]
        try:
            html = c._download(HTML_SHIFT_URL.format(season=f"{season}{int(season) + 1}", side=side, short=short), tries=3, text=True)
        except Exception:  # noqa: BLE001 - any failure just means no fallback this run
            return []
        got = parse_shift_report(html, box[key]["id"], sw)
        if len({r["playerId"] for r in got}) < 15:     # a skater lineup is 18 + 2 goalies; fewer means a partial page
            return []
        rows += got
    return rows


def load_shifts(gid: int, client=None) -> pd.DataFrame:
    """Shifts as (player_id, team, period, start, end) in game seconds; empty if the NHL has no chart."""
    p = SHIFTS_DIR / f"{gid}.json.gz"
    data = _cached(p, SHIFT_URL.format(gid=gid), client, keep=lambda d: bool(_shift_rows(d)))
    rows = _shift_rows(data)
    if not rows:   # the chart API is empty for some games: try the NHL's HTML reports, and cache what they give
        rows = _shift_rows({"data": html_shift_rows(gid, client)})
        if rows:
            write_json_gz({"data": rows, "source": "html"}, p)
    if not rows:   # often posted late: not cached, so the next run asks again
        return pd.DataFrame(columns=["player_id", "team", "period", "start", "end"])

    def sec(per, mmss):
        m, s = mmss.split(":")
        return (per - 1) * 1200 + int(m) * 60 + int(s)

    return pd.DataFrame({
        "player_id": [r["playerId"] for r in rows], "team": [r["teamId"] for r in rows],
        "period": [r["period"] for r in rows],
        "start": [sec(r["period"], r["startTime"]) for r in rows],
        "end": [sec(r["period"], r["endTime"]) for r in rows],
    })


CHART_TOLERANCE = 0.005   # a finished chart matches the box score's ice time almost to the second


def chart_gap(rows: list[dict], box: dict) -> float:
    """How far a shift chart's ice time is from the box score's: the players' absolute differences added up, as a share
    of all ice time. 0 = the same, 1 = an empty chart. inf when the box score has no ice time to compare with."""
    toi = {}
    for side in ("awayTeam", "homeTeam"):
        for grp in ("forwards", "defense", "goalies"):
            for p in box.get("playerByGameStats", {}).get(side, {}).get(grp, []):
                toi[p["playerId"]] = _toi(p.get("toi"))
    total = sum(toi.values())
    if not total:
        return float("inf")
    mine: dict[int, float] = {}
    for r in rows:
        mine[r["playerId"]] = mine.get(r["playerId"], 0.0) + _toi(r["endTime"]) - _toi(r["startTime"])
    return sum(abs(mine.get(p, 0.0) - toi.get(p, 0.0)) for p in mine.keys() | toi.keys()) / total


def refresh_shifts(gid: int, client=None) -> str:
    """Check the cached shift chart against the box score, and ask the NHL again if they disagree.

    Right after a game the chart can be only part of the game. The chart API is asked first, then the HTML reports; the
    cached chart is replaced only by one that is closer to the box score, so a worse or failed answer changes nothing.
    -> "ok" (already complete), "fixed", "short" (still incomplete; the next run asks again) or "unknown" (no chart, or no
    box score to check against)."""
    p = SHIFTS_DIR / f"{gid}.json.gz"
    if not p.exists():
        return "unknown"
    with gzip.open(p, "rt", encoding="utf-8") as f:
        have = _shift_rows(json.load(f))
    try:
        box = load_box(gid, client)
    except Exception:  # noqa: BLE001 - nothing to check against this run
        return "unknown"
    best = chart_gap(have, box)
    if best == float("inf"):
        return "unknown"
    if best <= CHART_TOLERANCE:
        return "ok"
    from ..api import Client

    c = client or Client()

    def api():
        data = c._download(SHIFT_URL.format(gid=gid))
        return data, _shift_rows(data)

    def html():
        rows = _shift_rows({"data": html_shift_rows(gid, c)})
        return {"data": rows, "source": "html"}, rows

    for ask in (api, html):
        try:
            data, rows = ask()
        except Exception:  # noqa: BLE001 - keep what we have; the next run asks again
            continue
        gap = chart_gap(rows, box)
        if rows and gap < best:
            write_json_gz(data, p)
            best = gap
        if best <= CHART_TOLERANCE:
            return "fixed"
    return "short"


def _toi(mmss: str | None) -> float:
    if not mmss:
        return 0.0
    m, s = mmss.split(":")
    return int(m) + int(s) / 60


def box_players(box: dict) -> pd.DataFrame:
    rows = []
    for side in ("awayTeam", "homeTeam"):
        team = box[side]["id"]
        for grp in ("forwards", "defense", "goalies"):
            for p in box.get("playerByGameStats", {}).get(side, {}).get(grp, []):
                rows.append({"player_id": p["playerId"], "team": team, "name": p["name"]["default"],
                             "pos": p["position"], "toi": _toi(p.get("toi")),
                             "a": p.get("assists", 0)})
    return pd.DataFrame(rows)


def assist_split(pbp: dict) -> pd.DataFrame:
    """Primary (a1) and secondary (a2) assists per player from one game's play-by-play."""
    n: dict[int, list[int]] = {}
    for p in pbp.get("plays", []):
        if p.get("typeDescKey") != "goal" or p.get("periodDescriptor", {}).get("periodType") == "SO":
            continue
        for i, key in enumerate(("assist1PlayerId", "assist2PlayerId")):
            pid = p.get("details", {}).get(key)
            if pid:
                n.setdefault(int(pid), [0, 0])[i] += 1
    out = pd.DataFrame([(k, *v) for k, v in n.items()], columns=["player_id", "a1", "a2"])
    return out.astype("int64")   # also when empty, so the merge keys match


def official_goals(pbp: dict) -> dict[int, int]:
    """Goals per scorer from one game's play-by-play, penalty shots included, shootout left out."""
    n: dict[int, int] = {}
    for p in pbp.get("plays", []):
        if p.get("typeDescKey") != "goal" or p.get("periodDescriptor", {}).get("periodType") == "SO":
            continue
        pid = p.get("details", {}).get("scoringPlayerId")
        if pid:
            n[int(pid)] = n.get(int(pid), 0) + 1
    return n


def add_official_goals(rows: pd.DataFrame, pbp: dict) -> pd.DataFrame:
    """Skaters' g becomes the official count. The shot model leaves penalty shots out, so g from game_players misses
    those goals; g_no_xg keeps how many have no expected goals, so G - ixG can leave them out. Goalies get their goals too."""
    out = rows.copy()
    sk, n = out["pos"] != "G", out["player_id"].map(official_goals(pbp)).fillna(0).astype(float)
    on_shots = out.loc[sk, "g"].fillna(0)
    out["g_no_xg"] = np.nan
    out["g"] = n
    out.loc[sk, "g_no_xg"] = (out.loc[sk, "g"] - on_shots).clip(lower=0)
    return out


PENALTY_SHOT_CODES = {"0101", "1010"}   # situationCode: one skater against the goalie


def add_penalty_shots_faced(rows: pd.DataFrame, pbp: dict) -> pd.DataFrame:
    """Goalies' penalty shots on goal (ps_faced) and goals on them (ps_ga), shootout left out. The shot model has no xG
    for these, so ga, sog_faced and gsax leave them out; the save percentage and goals allowed count them."""
    n: dict[int, list[int]] = {}
    for p in pbp.get("plays", []):
        if (p.get("typeDescKey") not in ("goal", "shot-on-goal") or p.get("situationCode") not in PENALTY_SHOT_CODES
                or p.get("periodDescriptor", {}).get("periodType") == "SO"):
            continue
        gk = p.get("details", {}).get("goalieInNetId")
        if gk:
            c = n.setdefault(int(gk), [0, 0])
            c[0] += 1
            c[1] += p["typeDescKey"] == "goal"
    out = rows.copy()
    is_g = out["pos"] == "G"
    for i, c in enumerate(("ps_faced", "ps_ga")):
        out[c] = np.nan
        out.loc[is_g, c] = out.loc[is_g, "player_id"].map({k: v[i] for k, v in n.items()}).fillna(0).astype(float)
    return out


# ---------------------------------------------------------------- one game

def _on_ice_counts(shifts: pd.DataFrame, goalies: set[int], teams: tuple[int, int], end_t: int):
    """Per team, skaters and goalies on the ice in each game second t (index t, counting seconds (t−1, t])."""
    n = end_t + 1
    sk = {t: np.zeros(n, int) for t in teams}
    gk = {t: np.zeros(n, int) for t in teams}
    for r in shifts.itertuples(index=False):
        if r.team not in sk or r.end <= r.start:
            continue
        arr = gk[r.team] if r.player_id in goalies else sk[r.team]
        arr[r.start + 1: r.end + 1] += 1
    return sk, gk


def _five_on_five_seconds(shifts: pd.DataFrame, goalies: set[int], teams: tuple[int, int], end_t: int) -> np.ndarray:
    """Boolean per game second t (index t, counting seconds (t−1, t]): both teams 5 skaters + a goalie."""
    sk, gk = _on_ice_counts(shifts, goalies, teams, end_t)
    a, b = teams
    return (sk[a] == 5) & (sk[b] == 5) & (gk[a] >= 1) & (gk[b] >= 1)


def _special_teams_seconds(shifts: pd.DataFrame, goalies: set[int], teams: tuple[int, int], end_t: int) -> dict:
    """Per team, boolean per second: on the power play (more skaters than the opponent, both goalies in) and on the
    penalty kill (fewer). Pulled-goalie extra attackers don't count as a power play."""
    sk, gk = _on_ice_counts(shifts, goalies, teams, end_t)
    a, b = teams
    both = (gk[a] >= 1) & (gk[b] >= 1) & (sk[a] >= 3) & (sk[b] >= 3)
    return {a: {"pp": both & (sk[a] > sk[b]), "pk": both & (sk[a] < sk[b])},
            b: {"pp": both & (sk[b] > sk[a]), "pk": both & (sk[b] < sk[a])}}


HIGH_DANGER_XG = 0.15    # a shot this likely to score (or more) counts as high-danger on the goalie rows


def goals_dist(xg) -> str:
    """Chance an average goalie allows 0, 1, 2, ... goals on these shots (each shot its own xG; Poisson binomial),
    as ";"-joined probabilities, cut once less than 0.01% is left. The site reads its luck range off this."""
    d = np.array([1.0])
    for p in np.asarray(xg, dtype=float):
        d = np.convolve(d, [1 - p, p])
    n = min(len(d), int(np.searchsorted(d.cumsum(), 0.9999)) + 1)
    return ";".join(f"{v:.5f}" for v in d[:n])


def game_players(gid: int, u: pd.DataFrame, client=None, shifts: pd.DataFrame | None = None) -> pd.DataFrame:
    """One row per player in game `gid` (both teams). u: scored unblocked shots of this game.
    shifts: the game's shift chart if already loaded (an empty frame = none); by default it is loaded/downloaded."""
    box = load_box(gid, client)
    pl = box_players(box)
    shifts = load_shifts(gid, client) if shifts is None else shifts
    has_shifts = not shifts.empty
    home, away = box["homeTeam"]["id"], box["awayTeam"]["id"]
    goalies = set(pl.loc[pl["pos"] == "G", "player_id"])

    s = u.loc[u["game_id"] == gid].copy()
    s["ev5"] = (s["state"] == "EV") & (s["own_sk"] == 5) & (s["opp_sk"] == 5)
    team_name = {home: box["homeTeam"]["abbrev"], away: box["awayTeam"]["abbrev"]}

    out = pl.copy()
    out["game_id"] = gid
    out["date"] = box.get("gameDate")
    out["team_abbrev"] = out["team"].map(team_name)
    out["opp_abbrev"] = out["team"].map({home: team_name[away], away: team_name[home]})
    out["has_shifts"] = has_shifts

    # individual
    ind = s.groupby("shooter").agg(iff=("goal", "size"), g=("goal", "sum"), ixg=("xg", "sum"),
                                   isog=("event", lambda e: int(e.isin(["shot-on-goal", "goal"]).sum())))
    ind5 = s.loc[s["ev5"]].groupby("shooter").agg(g_5v5=("goal", "sum"), ixg_5v5=("xg", "sum"))
    out = out.merge(ind, left_on="player_id", right_index=True, how="left")
    out = out.merge(ind5, left_on="player_id", right_index=True, how="left")

    # goalie
    faced = s.loc[s["goalie"].notna()]
    gk = faced.groupby("goalie").agg(sa_unblocked=("goal", "size"), ga=("goal", "sum"), xga_faced=("xg", "sum"),
                                     sog_faced=("event", lambda e: int(e.isin(["shot-on-goal", "goal"]).sum())))
    out = out.merge(gk, left_on="player_id", right_index=True, how="left")
    night = pd.DataFrame.from_dict(
        {pid: {"hd_sa": int((x["xg"] >= HIGH_DANGER_XG).sum()), "hd_ga": int(x.loc[x["xg"] >= HIGH_DANGER_XG, "goal"].sum()),
               "gk_dist": goals_dist(x["xg"])} for pid, x in faced.groupby("goalie")},
        orient="index", columns=["hd_sa", "hd_ga", "gk_dist"])
    out = out.merge(night, left_on="player_id", right_index=True, how="left")

    # on-ice
    on_cols = ["oi_xgf", "oi_xga", "oi_gf", "oi_ga", "oi_xgf_5v5", "oi_xga_5v5", "oi_gf_5v5", "oi_ga_5v5", "toi_5v5",
               "toi_pp", "toi_pk"]
    if has_shifts:
        end_t = int(max(shifts["end"].max(), s["t"].max() if len(s) else 0))
        five = _five_on_five_seconds(shifts, goalies, (home, away), end_t)
        special = _special_teams_seconds(shifts, goalies, (home, away), end_t)
        acc = {pid: dict.fromkeys(on_cols, 0.0) for pid in out["player_id"]}
        for r in shifts.itertuples(index=False):
            if r.player_id in acc and r.end > r.start:
                acc[r.player_id]["toi_5v5"] += five[r.start + 1: r.end + 1].sum() / 60
                if r.team in special:
                    acc[r.player_id]["toi_pp"] += special[r.team]["pp"][r.start + 1: r.end + 1].sum() / 60
                    acc[r.player_id]["toi_pk"] += special[r.team]["pk"][r.start + 1: r.end + 1].sum() / 60
        sh = shifts[~shifts["player_id"].isin(goalies)]
        st, en, sp, stm = sh["start"].to_numpy(), sh["end"].to_numpy(), sh["player_id"].to_numpy(), sh["team"].to_numpy()
        for shot in s.itertuples(index=False):
            on = (st < shot.t) & (shot.t <= en)
            for pid, tm in set(zip(sp[on], stm[on])):
                a = acc.get(pid)
                if a is None:
                    continue
                f = "f" if tm == shot.team else "a"
                a[f"oi_xg{f}"] += shot.xg_flurry
                a[f"oi_g{f}"] += shot.goal
                if shot.ev5:
                    a[f"oi_xg{f}_5v5"] += shot.xg_flurry
                    a[f"oi_g{f}_5v5"] += shot.goal
        out = out.merge(pd.DataFrame.from_dict(acc, orient="index"), left_on="player_id", right_index=True, how="left")
    else:
        for c in on_cols:
            out[c] = np.nan

    fill0 = ["iff", "g", "ixg", "isog", "g_5v5", "ixg_5v5"]
    out[fill0] = out[fill0].fillna(0)
    is_g = out["pos"] == "G"
    out.loc[is_g, fill0] = np.nan
    out.loc[is_g & out["gk_dist"].isna(), "gk_dist"] = "1"    # no shots faced: zero goals for certain
    for c in ("sa_unblocked", "sog_faced", "ga", "xga_faced", "hd_sa", "hd_ga"):
        out.loc[is_g, c] = out.loc[is_g, c].fillna(0)
        out.loc[~is_g, c] = np.nan
    out["gsax"] = out["xga_faced"] - out["ga"]
    out.loc[is_g, [c for c in on_cols if not c.startswith("toi_")]] = np.nan
    out.loc[is_g, ["toi_pp", "toi_pk"]] = np.nan

    # team 5v5 totals for the relative numbers (computed at season level)
    t5 = s.loc[s["ev5"]].groupby("team")["xg_flurry"].sum()
    out["team_xgf_5v5"] = out["team"].map(t5).fillna(0)
    out["team_xga_5v5"] = out["team"].map({home: t5.get(away, 0.0), away: t5.get(home, 0.0)})
    return out


# ---------------------------------------------------------------- season

SUM = ["toi", "toi_5v5", "iff", "isog", "a", "a1", "a2", "g", "g_no_xg", "ixg", "g_5v5", "ixg_5v5", "oi_xgf", "oi_xga", "oi_gf", "oi_ga",
       "oi_xgf_5v5", "oi_xga_5v5", "oi_gf_5v5", "oi_ga_5v5", "team_xgf_5v5", "team_xga_5v5",
       "sa_unblocked", "sog_faced", "ga", "xga_faced", "gsax", "ps_faced", "ps_ga"]


def season_players(pg: pd.DataFrame) -> pd.DataFrame:
    """Season totals per player and team from game_players rows. On-ice numbers use shift games only."""
    pg = pg.loc[pg["toi"] > 0].copy()          # dressed but didn't play (backup goalies, scratches)
    if "a" not in pg:        # rows built before assists were read from the box score
        pg["a"] = np.nan
    if "g_no_xg" not in pg:  # rows without play-by-play goals
        pg["g_no_xg"] = 0.0
    for c in ("ps_faced", "ps_ga"):
        if c not in pg:
            pg[c] = 0.0
    for c in ("a1", "a2"):   # rows without play-by-play assists
        if c not in pg:
            pg[c] = np.nan
    on = [c for c in SUM if c.startswith("oi_") or c in ("toi_5v5", "team_xgf_5v5", "team_xga_5v5")]
    pg.loc[~pg["has_shifts"], on] = np.nan
    pg["toi_shift_games"] = pg["toi"].where(pg["has_shifts"])
    keys = ["player_id", "name", "pos", "team_abbrev"]
    agg = pg.groupby(keys, dropna=False).agg(
        gp=("game_id", "nunique"), gp_shifts=("has_shifts", "sum"), toi_shift_games=("toi_shift_games", "sum"),
        **{c: (c, lambda x: x.sum(min_count=1)) for c in SUM if c not in ("a1", "a2")},
        # a game without the split leaves the season split blank rather than short
        **{c: (c, lambda x: x.sum(skipna=False)) for c in ("a1", "a2")}).reset_index()
    return add_rates(agg)


def add_rates(d: pd.DataFrame) -> pd.DataFrame:
    d = d.copy()
    # penalty-shot goals have no ixG to compare with
    d["g_minus_ixg"] = d["g"] - (d["g_no_xg"].fillna(0) if "g_no_xg" in d else 0) - d["ixg"]
    d["ixg_per60"] = 60 * d["ixg"] / d["toi"]
    d["oi_xgf_pct_5v5"] = d["oi_xgf_5v5"] / (d["oi_xgf_5v5"] + d["oi_xga_5v5"])
    off_f = d["team_xgf_5v5"] - d["oi_xgf_5v5"]
    off_a = d["team_xga_5v5"] - d["oi_xga_5v5"]
    d["off_xgf_pct_5v5"] = off_f / (off_f + off_a)
    d["rel_xgf_pct_5v5"] = d["oi_xgf_pct_5v5"] - d["off_xgf_pct_5v5"]
    d["oi_xgf_per60_5v5"] = 60 * d["oi_xgf_5v5"] / d["toi_5v5"]
    d["oi_xga_per60_5v5"] = 60 * d["oi_xga_5v5"] / d["toi_5v5"]
    d["oi_xg_pm_per60_5v5"] = d["oi_xgf_per60_5v5"] - d["oi_xga_per60_5v5"]
    return d
