"""Measure how soon after a final the shot and shift feeds are complete.

Polls the NHL APIs for one day's games and records, per game and per poll, what each feed holds. Nothing is
cached and nothing in data/ or output/ is written. Run: python -m nhl_elo.feed_timing --out timing

A game is "complete" at a poll when it is final, the play-by-play has a game-end event and its goals match the
score, and every player's shift total is within a minute of his box-score time on ice. "Settled" is the last
time the shot events, shifts or time on ice changed.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import time
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from .api import WEB, ApiError, Client
from .xg import player as P

PT = ZoneInfo("America/Los_Angeles")
SHOTS = {"goal", "shot-on-goal", "missed-shot", "blocked-shot"}
FINAL = {"FINAL", "OFF"}


def _hash(obj) -> str:
    return hashlib.sha1(json.dumps(obj, sort_keys=True).encode()).hexdigest()[:10]


def shift_mismatches(rows: list[dict], box: dict) -> int | None:
    """Players whose shift total is over a minute off their box-score TOI; None if either side is empty."""
    def sec(mmss):
        m, s = mmss.split(":")
        return int(m) * 60 + int(s)

    total: dict[int, int] = {}
    for r in rows:
        total[r["playerId"]] = total.get(r["playerId"], 0) + sec(r["endTime"]) - sec(r["startTime"])
    pl = P.box_players(box) if box.get("playerByGameStats") else []
    if not len(pl) or not rows:
        return None
    return sum(abs(total.get(int(r.player_id), 0) / 60 - r.toi) > 1.0 for r in pl.itertuples() if r.toi > 0)


def html_rows(gid: int, box: dict, client: Client) -> list[dict]:
    """The HTML-report fallback, parsed against this poll's box score (never the cached one)."""
    season, short = str(gid)[:4], str(gid)[4:]
    rows: list[dict] = []
    for side, key in (("H", "homeTeam"), ("V", "awayTeam")):
        stats = box.get("playerByGameStats", {}).get(key, {})
        sweaters = {int(q["sweaterNumber"]): q["playerId"]
                    for grp in ("forwards", "defense", "goalies") for q in stats.get(grp, [])
                    if q.get("sweaterNumber") is not None}
        url = P.HTML_SHIFT_URL.format(season=f"{season}{int(season) + 1}", side=side, short=short)
        rows += P.parse_shift_report(client._download(url, tries=1, text=True), box[key]["id"], sweaters)
    return rows


def snapshot(gid: int, client: Client) -> dict:
    pbp = client._download(WEB + f"gamecenter/{gid}/play-by-play", tries=2)
    box = client._download(P.BOX_URL.format(gid=gid), tries=2)
    plays = pbp.get("plays", [])
    shots = [p for p in plays if p.get("typeDescKey") in SHOTS]
    goals = sum(p["typeDescKey"] == "goal" and p.get("periodDescriptor", {}).get("periodType") != "SO" for p in shots)
    score = sum(box[k].get("score", 0) for k in ("homeTeam", "awayTeam"))
    if box.get("gameOutcome", {}).get("lastPeriodType") == "SO":
        score -= 1      # the shootout winner gets a goal that no skater scored

    out = {"state": box.get("gameState", ""), "shots": len(shots),
           "pbp_done": any(p.get("typeDescKey") == "game-end" for p in plays) and goals == score}
    toi = [(r.player_id, r.toi) for r in P.box_players(box).itertuples()] if box.get("playerByGameStats") else []
    out["shot_hash"] = _hash([(p.get("eventId"), p["typeDescKey"], p.get("timeInPeriod"), p.get("details")) for p in shots])
    out["toi_hash"] = _hash(sorted((int(a), float(b)) for a, b in toi))

    for source in ("api", "html"):
        try:
            if source == "api":
                rows = P._shift_rows(client._download(P.SHIFT_URL.format(gid=gid), tries=2))
            else:
                rows = html_rows(gid, box, client)
        except (ApiError, KeyError, ValueError):
            rows = []
        out[f"{source}_shifts"] = len(rows)
        out[f"{source}_off"] = shift_mismatches(rows, box)
        out[f"{source}_hash"] = _hash(sorted((r["playerId"], r["period"], r["startTime"], r["endTime"]) for r in rows))
    final = out["state"] in FINAL and out["pbp_done"]
    out["complete"] = final and 0 in (out["api_off"], out["html_off"])
    return out


def summarize(history: list[dict]) -> dict:
    """Timing for one game from its polls (oldest first). Minutes are measured from the first poll seen final."""
    first_final = next((i for i, h in enumerate(history) if h["state"] in FINAL), None)
    if first_final is None:
        return {"seen_final": None}
    t0 = history[first_final]["at"]

    def mins(h):
        return None if h is None else round((h["at"] - t0).total_seconds() / 60)

    after = history[first_final:]
    keys = ("shot_hash", "toi_hash", "api_hash", "html_hash")
    changed = [b for a, b in zip(after, after[1:]) if any(a[k] != b[k] for k in keys)]
    return {
        "seen_final": t0.strftime("%-I:%M%p"),
        "late_start": first_final == 0,   # already final at the first poll: the timing is only an upper bound
        "api_ready": mins(next((h for h in after if h["pbp_done"] and h["api_off"] == 0), None)),
        "html_ready": mins(next((h for h in after if h["pbp_done"] and h["html_off"] == 0), None)),
        "settled": mins(changed[-1]) if changed else 0,
        "watched": mins(after[-1]),
    }


def report(games: dict[int, str], history: dict[int, list]) -> str:
    lines = ["| Game | Final seen (PT) | Shift API ready | HTML ready | Last change | Watched |",
             "|---|---|---|---|---|---|"]

    def m(v):
        return "not yet" if v is None else f"+{v} min"

    for gid, name in games.items():
        s = summarize(history[gid])
        if s["seen_final"] is None:
            lines.append(f"| {name} | not final | | | | |")
            continue
        note = " (already final at start)" if s["late_start"] else ""
        lines.append(f"| {name} | {s['seen_final']}{note} | {m(s['api_ready'])} | {m(s['html_ready'])} | "
                     f"{m(s['settled'])} | {s['watched']} min |")
    return "\n".join(lines) + "\n"


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--date", default="", help="NHL game date YYYY-MM-DD (default: today in Pacific time)")
    ap.add_argument("--every", type=float, default=3, help="minutes between polls")
    ap.add_argument("--hours", type=float, default=5.5, help="stop after this long")
    ap.add_argument("--watch", type=float, default=60, help="minutes to keep checking a game after it is complete")
    ap.add_argument("--out", default="feed_timing", help="folder for polls.csv and summary.md")
    a = ap.parse_args(argv)

    date = a.date or datetime.now(PT).date().isoformat()
    client = Client()
    day = client._download(WEB + f"score/{date}")["games"]
    games = {g["id"]: f"{g['awayTeam']['abbrev']} @ {g['homeTeam']['abbrev']}" for g in day}
    if not games:
        print(f"no games on {date}")
        return
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    history: dict[int, list] = {gid: [] for gid in games}
    done: set[int] = set()
    stop = datetime.now(PT) + timedelta(hours=a.hours)
    writer = None
    with open(out / "polls.csv", "w", newline="", encoding="utf-8") as f:
        while len(done) < len(games) and datetime.now(PT) < stop:
            began = time.time()
            states = {g["id"]: g["gameState"] for g in client._download(WEB + f"score/{date}")["games"]}
            for gid, name in games.items():
                # live games and finals only
                if gid in done or states.get(gid) in ("FUT", "PRE"):
                    continue
                try:
                    snap = {"at": datetime.now(PT), **snapshot(gid, client)}
                except (ApiError, KeyError, ValueError) as e:
                    print(f"{name}: poll failed ({e})", flush=True)
                    continue
                history[gid].append(snap)
                row = {"game_id": gid, "game": name, **snap, "at": snap["at"].isoformat(timespec="seconds")}
                if writer is None:
                    writer = csv.DictWriter(f, fieldnames=list(row))
                    writer.writeheader()
                writer.writerow(row)
                f.flush()
                if snap["state"] in FINAL:
                    print(f"{name}: shots {snap['shots']}, shift players off api={snap['api_off']} "
                          f"html={snap['html_off']}, complete={snap['complete']}", flush=True)
                first = next((h["at"] for h in history[gid] if h["complete"]), None)
                if first and snap["complete"] and snap["at"] - first >= timedelta(minutes=a.watch):
                    done.add(gid)
            (out / "summary.md").write_text(f"Feed timing, {date}\n\n" + report(games, history), encoding="utf-8")
            if len(done) < len(games):
                time.sleep(max(0, a.every * 60 - (time.time() - began)))
    print((out / "summary.md").read_text(encoding="utf-8"))


if __name__ == "__main__":
    main()
