"""Keeps a dated record of the PWHL predictions as published, so they can be scored honestly later.

    python -m nhl_elo.pwhl_log --site <site.json>

Appends to data/pwhl/predictions.csv (home win chance for games in the next 7 days) and
data/pwhl/playoff_odds.csv (every team). One entry per day: later runs the same day add nothing, and nothing already
written is changed. To score a game, take its last row made on or before the game date.
"""

from __future__ import annotations

import argparse
import csv
import json
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

AHEAD = 7  # days of upcoming games to record


def append(path: Path, fields: list[str], rows: list[dict]) -> int:
    old = list(csv.DictReader(path.read_text(encoding="utf-8").splitlines())) if path.exists() else []
    if not rows or any(r["made"] == rows[0]["made"] for r in old):
        return 0
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fields, lineterminator="\n")
        if not old:
            w.writeheader()
        w.writerows(rows)
    return len(rows)


def log(site: dict, today: str, out: Path) -> tuple[int, int]:
    """`today` is the Eastern date the record is made; games before it are never recorded."""
    stamp = {"made": today, "through": site["through"]}
    last = (date.fromisoformat(today) + timedelta(days=AHEAD)).isoformat()
    games = [{**stamp, "date": g["date"], "away": g["away"], "home": g["home"], "home_chance": g["home_chance"]}
             for g in site.get("schedule") or [] if today <= g["date"] <= last]
    odds = [{**stamp, "team": r["code"], "playoffs": r["playoffs"], "mean_points": r["mean"]}
            for r in (site.get("odds") or {}).get("rows", [])]
    return (append(out / "predictions.csv", ["made", "through", "date", "away", "home", "home_chance"], games),
            append(out / "playoff_odds.csv", ["made", "through", "team", "playoffs", "mean_points"], odds))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--site", required=True)
    ap.add_argument("--out", default="data/pwhl")
    args = ap.parse_args()
    today = datetime.now(ZoneInfo("America/New_York")).date().isoformat()
    games, odds = log(json.loads(Path(args.site).read_text(encoding="utf-8")), today, Path(args.out))
    print(f"PWHL record for {today}: {games} game predictions, {odds} playoff odds added")


if __name__ == "__main__":
    main()
