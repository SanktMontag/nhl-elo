"""Append-only nightly archive of what was knowable before games, for honest pregame backtests later.

ESPN keeps no injury history and `elo_predictions.csv` is overwritten every night, so each night we append (never rewrite):
  data/archive/pregame_predictions.csv  the model's win chances for games in the next few days, as of that night
  data/archive/lineup_notes_history.csv ESPN injury / call-up notes as of that night
  data/archive/scratches_history.csv    healthy scratches from each team's last game sheet (first seen night)
Each file has a `captured` date column; re-running the same night does not duplicate rows.
"""
from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path

import pandas as pd

from .config import DATA_DIR, OUTPUT_DIR

ARCHIVE = DATA_DIR / "archive"
HORIZON_DAYS = 4   # games further out add little and would bloat the file


def _append(path: Path, new: pd.DataFrame, key: list[str]) -> int:
    """Append rows of `new` whose `key` isn't already in the file; returns the number added."""
    path.parent.mkdir(parents=True, exist_ok=True)
    if len(new) == 0:
        return 0
    if path.exists():
        old = pd.read_csv(path, dtype=str)
        seen = set(map(tuple, old[key].astype(str).to_numpy()))
        keep = [tuple(map(str, r)) not in seen for r in new[key].to_numpy()]
        new = new[keep]
        if len(new) == 0:
            return 0
        pd.concat([old, new.astype(str)], ignore_index=True).to_csv(path, index=False)
    else:
        new.to_csv(path, index=False)
    return len(new)


def latest_predictions(out: Path = OUTPUT_DIR / "v2") -> Path | None:
    seasons = sorted(p for p in out.iterdir() if p.is_dir() and p.name.isdigit()) if out.exists() else []
    for s in reversed(seasons):
        if (s / "predictions.csv").exists():
            return s / "predictions.csv"
    return None


def archive_predictions(today: str, horizon: int = HORIZON_DAYS, src: Path | None = None) -> int:
    src = src or latest_predictions()
    if src is None or not src.exists():
        return 0
    p = pd.read_csv(src)
    if "game_id" not in p.columns:
        return 0
    end = (pd.Timestamp(today) + pd.Timedelta(days=horizon)).strftime("%Y-%m-%d")
    p = p[(p["Date"] >= today) & (p["Date"] <= end)].copy()
    p.insert(0, "captured", today)
    return _append(ARCHIVE / "pregame_predictions.csv", p, ["captured", "game_id"])


RECORD_COLS = ["game_id", "date", "captured", "away", "home", "home_chance", "home_won"]


def pregame_record(games: pd.DataFrame, path: Path | None = None) -> pd.DataFrame:
    """Every finished game with a saved prediction: the home win chance as saved, and who won. Uses the latest day saved up to
    the game's own date; a day keeps the first run's numbers (see _append), so nothing learned later gets in."""
    path = path or ARCHIVE / "pregame_predictions.csv"
    if not path.exists():
        return pd.DataFrame(columns=RECORD_COLS)
    p = pd.read_csv(path)[["captured", "game_id", "Home Win %"]]
    g = games.loc[games["state"] == "final", ["game_id", "date", "away", "home", "away_score", "home_score"]].copy()
    g["date"] = pd.to_datetime(g["date"]).dt.strftime("%Y-%m-%d")
    d = p.merge(g, on="game_id")
    d = d[d["captured"] <= d["date"]].sort_values(["date", "game_id", "captured"]).drop_duplicates("game_id", keep="last")
    d["home_chance"] = (d["Home Win %"] / 100).round(4)
    d["home_won"] = (d["home_score"] > d["away_score"]).astype(int)
    return d[RECORD_COLS].reset_index(drop=True)


def archive_notes(today: str, notes: pd.DataFrame) -> int:
    n = notes.copy()
    n.insert(0, "captured", today)
    return _append(ARCHIVE / "lineup_notes_history.csv", n, ["captured", "team", "player_id", "status"])


def archive_scratches(today: str, scratches: pd.DataFrame) -> int:
    s = scratches.copy()
    s.insert(0, "captured", today)
    return _append(ARCHIVE / "scratches_history.csv", s, ["game_id", "player_id"])


def archive_all(today: str | None, notes: pd.DataFrame, scratches: pd.DataFrame) -> dict:
    """The lineup news. Predictions are archived separately (`nhl archive-predictions`), after the model has run on that news."""
    today = today or date.today().isoformat()
    return {"notes": archive_notes(today, notes), "scratches": archive_scratches(today, scratches)}
