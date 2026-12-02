"""Who is injured, and who was just added to a roster: data/lineup_notes.csv for the site's game previews.

The NHL publishes no injury feed, so two outside sources are combined:
  * ESPN's injuries feed (site.api.espn.com/apis/site/v2/sports/hockey/nhl/injuries). Unofficial and unsupported: it
    can change or vanish, so a failure keeps last night's injury rows instead of stopping anything.
  * The NHL's own rosters (api-web.nhle.com/v1/roster/<team>/current), snapshotted each night. A player who appears
    on a roster that wasn't there yesterday is "recalled" (or signed or traded: the roster can't say which); one who
    disappears is logged as having left.
Files (all in data/): roster_snapshot.csv (latest rosters), lineup_log.csv (every add/leave, with the date),
lineup_scratches.csv (healthy scratches from each team's last game sheet: the NHL lists only those, so a regular who sits
and isn't listed is hurt or away) and lineup_notes.csv (what the previews read: injuries plus adds from the last week).
"""

from __future__ import annotations

import csv
import re
import unicodedata
from datetime import date, timedelta

import pandas as pd

from .api import ApiError, Client
from .config import DATA_DIR, TEAMS_CSV

ESPN = "https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/injuries"
ROSTER = "https://api-web.nhle.com/v1/roster/{}/current"
SNAPSHOT = DATA_DIR / "roster_snapshot.csv"
LOG = DATA_DIR / "lineup_log.csv"
NOTES = DATA_DIR / "lineup_notes.csv"
SCRATCHES = DATA_DIR / "lineup_scratches.csv"   # healthy scratches on each team's last game sheet
NOTE_COLS = ["team", "player_id", "name", "pos", "status", "note", "as_of"]
RECENT_DAYS = 7
ESPN_TEAM = {"UTAH": "UTA", "SJ": "SJS", "TB": "TBL", "NJ": "NJD", "LA": "LAK", "WAS": "WSH"}   # ESPN's tricodes that differ


def norm(name: str) -> str:
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z ]", "", s).strip()


def parse_espn(data: dict) -> list[dict]:
    """One row per injured player: team (tricode), name, position, status ("injured" or "day-to-day"), note."""
    out = []
    for team in data.get("injuries", []):
        for inj in team.get("injuries", []):
            a = inj.get("athlete", {})
            code = (a.get("team", {}) or {}).get("abbreviation") or ""
            status_text = str(inj.get("status", ""))
            note = str(inj.get("longComment") or inj.get("shortComment") or "").strip()
            low = status_text.lower()
            out.append({
                "team": ESPN_TEAM.get(code, code), "name": a.get("displayName", ""),
                "pos": (a.get("position", {}) or {}).get("abbreviation", ""),
                "status": "day-to-day" if "day" in low else "injured",
                "note": (status_text.lower() + ("; " + note if note and note.lower() != low else ""))[:120].replace(",", ";"),
            })
    return [r for r in out if r["name"] and r["team"]]


def match_ids(injuries: list[dict], roster: pd.DataFrame) -> list[dict]:
    """Attach NHL player ids by team + name (falling back to name alone); the rest are dropped."""
    by_team = {(r.team, norm(r.name)): r.player_id for r in roster.itertuples()}
    by_name: dict[str, list[int]] = {}
    for r in roster.itertuples():
        by_name.setdefault(norm(r.name), []).append(r.player_id)
    rows = []
    for inj in injuries:
        pid = by_team.get((inj["team"], norm(inj["name"])))
        if pid is None and len(by_name.get(norm(inj["name"]), [])) == 1:
            pid = by_name[norm(inj["name"])][0]
        if pid is not None:
            rows.append({**inj, "player_id": int(pid)})
    return rows


def diff_rosters(old: pd.DataFrame, new: pd.DataFrame, today: str) -> pd.DataFrame:
    """Players on `new` rosters not on `old` ("added") and the other way round ("left"); one row each."""
    a = set(zip(old["team"], old["player_id"])) if len(old) else set()
    b = set(zip(new["team"], new["player_id"]))
    names = pd.concat([old, new]).drop_duplicates(["team", "player_id"]).set_index(["team", "player_id"])
    rows = [{"date": today, "team": t, "player_id": p, "name": names.loc[(t, p), "name"], "pos": names.loc[(t, p), "pos"], "event": ev}
            for ev, keys in (("added", b - a), ("left", a - b)) for t, p in sorted(keys)]
    return pd.DataFrame(rows, columns=["date", "team", "player_id", "name", "pos", "event"])


def build_notes(injuries: list[dict], log: pd.DataFrame, previous: pd.DataFrame, today: str, injuries_ok: bool) -> pd.DataFrame:
    """Current injuries (last night's rows if ESPN failed) + roster adds from the last week + still-fresh earlier recalls."""
    since = (date.fromisoformat(today) - timedelta(days=RECENT_DAYS)).isoformat()
    rows = []
    if injuries_ok:
        rows += [{"team": i["team"], "player_id": i["player_id"], "name": i["name"], "pos": i["pos"], "status": i["status"],
                  "note": i["note"], "as_of": today} for i in injuries]
    elif len(previous):
        rows += previous[previous["status"].isin(["injured", "day-to-day"])].to_dict("records")
    adds = log[(log["event"] == "added") & (log["date"] >= since)]
    rows += [{"team": r.team, "player_id": r.player_id, "name": r.name, "pos": r.pos, "status": "recalled",
              "note": "added to the roster", "as_of": r.date} for r in adds.itertuples()]
    if len(previous):   # hand-entered or earlier recalls that the log doesn't cover yet
        keep = previous[(previous["status"] == "recalled") & (previous["as_of"].astype(str) >= since)]
        have = {(r["team"], int(r["player_id"])) for r in rows if r["status"] == "recalled"}
        gone = {(r.team, int(r.player_id)) for r in log[(log["event"] == "left") & (log["date"] >= since)].itertuples()}
        rows += [r for r in keep.to_dict("records") if (r["team"], int(r["player_id"])) not in have | gone]
    df = pd.DataFrame(rows, columns=NOTE_COLS).drop_duplicates(["team", "player_id", "status"])
    # an injured player is not also "recalled"
    hurt = set(zip(df.loc[df["status"] != "recalled", "team"], df.loc[df["status"] != "recalled", "player_id"]))
    df = df[~((df["status"] == "recalled") & df.apply(lambda r: (r["team"], r["player_id"]) in hurt, axis=1))]
    return df.sort_values(["team", "status", "name"]).reset_index(drop=True)


def last_game_scratches(client: Client, games: pd.DataFrame) -> pd.DataFrame:
    """Healthy scratches from each team's most recent final game of the latest season (one fetch pair per game)."""
    g = games[(games["state"] == "final") & (games["season"] == games["season"].max())].sort_values(["date", "game_id"])
    last: dict[str, int] = {}
    for r in g.itertuples():
        last[r.away] = r.game_id
        last[r.home] = r.game_id
    rows = []
    for gid in sorted(set(last.values())):
        teams_in = {t for t, i in last.items() if i == gid}
        try:
            info = client._download(f"https://api-web.nhle.com/v1/gamecenter/{gid}/right-rail")["gameInfo"]
            box = client._download(f"https://api-web.nhle.com/v1/gamecenter/{gid}/boxscore")
        except (ApiError, KeyError):
            continue
        for side in ("awayTeam", "homeTeam"):
            code = box[side]["abbrev"]
            if code not in teams_in:
                continue
            for x in info.get(side, {}).get("scratches", []):
                rows.append({"team": code, "game_id": gid, "player_id": x["id"], "name": f"{x['firstName']['default']} {x['lastName']['default']}"})
    return pd.DataFrame(rows, columns=["team", "game_id", "player_id", "name"])


def _read(path, cols):
    return pd.read_csv(path) if path.exists() else pd.DataFrame(columns=cols)


def update(today: str | None = None, client: Client | None = None) -> dict:
    today = today or date.today().isoformat()
    c = client or Client()
    codes = pd.read_csv(TEAMS_CSV)["tricode"].dropna().unique().tolist()
    rows = []
    for t in codes:
        try:
            r = c._download(ROSTER.format(t))
        except ApiError:
            continue   # the team's players stay as in the last snapshot below
        rows += [{"team": t, "player_id": x["id"], "name": f"{x['firstName']['default']} {x['lastName']['default']}", "pos": x["positionCode"]}
                 for k in ("forwards", "defensemen", "goalies") for x in r.get(k, [])]
    new = pd.DataFrame(rows, columns=["team", "player_id", "name", "pos"])
    old = _read(SNAPSHOT, ["team", "player_id", "name", "pos"])
    got = set(new["team"])
    if len(old):   # a team whose roster call failed keeps last night's players, so nothing looks added or left
        new = pd.concat([new, old[~old["team"].isin(got)]], ignore_index=True)
    diff = diff_rosters(old, new, today) if len(old) else diff_rosters(new.iloc[0:0], new.iloc[0:0], today)
    log = pd.concat([_read(LOG, ["date", "team", "player_id", "name", "pos", "event"]), diff], ignore_index=True)
    injuries_ok = True
    try:
        injuries = match_ids(parse_espn(c._download(ESPN)), new)
    except (ApiError, ValueError) as e:
        print(f"ESPN injuries unavailable ({e}); keeping last night's injury notes")
        injuries, injuries_ok = [], False
    notes = build_notes(injuries, log, _read(NOTES, NOTE_COLS), today, injuries_ok)
    try:
        sc = last_game_scratches(c, pd.read_csv(DATA_DIR / "games.csv", dtype={"season": int}))
        if len(sc):
            sc.to_csv(SCRATCHES, index=False)
    except (ApiError, OSError) as e:
        print(f"game-sheet scratches unavailable ({e}); keeping the last file")
    new.to_csv(SNAPSHOT, index=False)
    log.to_csv(LOG, index=False)
    notes.to_csv(NOTES, index=False, quoting=csv.QUOTE_MINIMAL)
    archived = {}
    try:   # an append-only record of what was knowable before games (see archive.py); never blocks the night
        from .archive import archive_all
        archived = archive_all(today, notes, _read(SCRATCHES, ["team", "game_id", "player_id", "name"]))
    except Exception as e:   # noqa: BLE001
        print(f"archive skipped ({e})")
    return {"archived": archived, "teams": len(got), "added": int((diff["event"] == "added").sum()), "left": int((diff["event"] == "left").sum()),
            "injured": int((notes["status"] != "recalled").sum()), "recalled": int((notes["status"] == "recalled").sum()), "espn": injuries_ok}
