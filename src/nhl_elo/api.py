"""Small cached client for the (unofficial, undocumented) NHL APIs.

Two hosts are used:
  api-web.nhle.com/v1/      season list, standings (divisions)
  api.nhle.com/stats/rest/  every game of a season in one call, team and franchise tables

Community reference: https://github.com/Zmalski/NHL-API-Reference
"""

from __future__ import annotations

import http.client
import json
import time
import urllib.error
import urllib.request
from pathlib import Path

from .config import CACHE_DIR, Settings, load_settings

WEB = "https://api-web.nhle.com/v1/"
STATS = "https://api.nhle.com/stats/rest/en/"


class ApiError(RuntimeError):
    pass


class Client:
    def __init__(self, settings: Settings | None = None, cache_dir: Path = CACHE_DIR, offline: bool = False):
        self.settings = settings or load_settings()
        self.cache_dir = cache_dir
        self.offline = offline
        self._last = 0.0
        self.requests = 0

    def get(self, url: str, cache: str, max_age_hours: float | None = None, refresh: bool = False):
        """GET JSON, cached at cache_dir/<cache>. max_age_hours=None means the cache never expires."""
        path = self.cache_dir / cache
        if path.exists() and not refresh:
            stored = json.loads(path.read_text(encoding="utf-8"))
            # The download time is stored in the file: file times are unreliable (a CI cache restore
            # resets them). Older cache files without it fall back to the file time.
            if isinstance(stored, dict) and "_fetched_at" in stored:
                fetched, data = stored["_fetched_at"], stored["payload"]
            else:
                fetched, data = path.stat().st_mtime, stored
            age_h = (time.time() - fetched) / 3600
            if self.offline or max_age_hours is None or age_h < max_age_hours:
                return data
        if self.offline:
            raise ApiError(f"offline and no cached copy of {url} ({path})")
        data = self._download(url)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({"_fetched_at": time.time(), "payload": data}), encoding="utf-8")
        return data

    def _download(self, url: str, tries: int = 4, text: bool = False):
        req = urllib.request.Request(url, headers={"User-Agent": self.settings.user_agent,
                                                   "Accept": "application/json"})
        for attempt in range(tries):
            wait = self.settings.delay - (time.time() - self._last)
            if wait > 0:
                time.sleep(wait)
            self._last = time.time()
            self.requests += 1
            try:
                # urllib follows the 307 redirects the /now endpoints return.
                with urllib.request.urlopen(req, timeout=60) as resp:
                    body = resp.read().decode("utf-8", errors="replace")
                    return body if text else json.loads(body)
            except urllib.error.HTTPError as e:
                # 520–524: Cloudflare edge errors in front of the NHL API (2026-12-01: a 520 on shiftcharts failed the nightly)
                if e.code not in (429, 500, 502, 503, 504, 520, 521, 522, 523, 524) or attempt == tries - 1:
                    raise ApiError(f"HTTP {e.code} for {url}") from e
            # URLError, timeouts, and connections dropped mid-response (ConnectionResetError, IncompleteRead)
            except (OSError, http.client.HTTPException) as e:
                if attempt == tries - 1:
                    raise ApiError(f"{e} for {url}") from e
            time.sleep(2 ** attempt * 2)
        raise ApiError(f"giving up on {url}")

    # ---- endpoints

    def teams(self, refresh=False) -> list[dict]:
        return self.get(STATS + "team", "teams.json", max_age_hours=24 * 7, refresh=refresh)["data"]

    def franchises(self, refresh=False) -> list[dict]:
        return self.get(STATS + "franchise?include=teams", "franchises.json", max_age_hours=24 * 7,
                        refresh=refresh)["data"]

    def standings_seasons(self, refresh=False) -> list[dict]:
        return self.get(WEB + "standings-season", "standings-season.json", max_age_hours=24,
                        refresh=refresh)["seasons"]

    def season_games(self, season: int, current: bool, refresh=False) -> list[dict]:
        url = STATS + f"game?limit=-1&cayenneExp=season={season}"
        ttl = self.settings.current_ttl_hours if current else None
        try:
            return self.get(url, f"games/{season}.json", max_age_hours=ttl, refresh=refresh)["data"]
        except ApiError as e:
            # 2026-12-02: the stats `game` endpoint started answering "Invalid filter" to every request. The per-team
            # season schedules on the web API carry the same facts, so rebuild the stats-style rows from those. Any
            # season, not just the current one: a lost data cache would otherwise leave past seasons unrebuildable.
            print(f"stats game endpoint failed ({e}); using the web API team schedules instead")
            return self.season_games_from_schedules(season, ttl, refresh)

    def season_games_from_schedules(self, season: int, ttl, refresh=False) -> list[dict]:
        rows: dict[int, dict] = {}
        for t in self.teams(refresh=False):
            tri = t.get("triCode")
            if not tri:
                continue
            try:
                games = self.get(WEB + f"club-schedule-season/{tri}/{season}", f"schedule/{season}_{tri}.json",
                                 max_age_hours=ttl, refresh=refresh).get("games", [])
            except ApiError:
                continue   # a team with no schedule this season (defunct franchise rows in the team table)
            for g in games:
                rows[g["id"]] = schedule_to_stats_row(g)
        if not rows:
            raise ApiError("no games from the web API team schedules")
        return list(rows.values())

    def standings(self, date: str, season: int, current: bool, refresh=False) -> list[dict]:
        """Standings on `date` (YYYY-MM-DD); for the current season use 'now'."""
        url = WEB + ("standings/now" if current else f"standings/{date}")
        ttl = 6 if current else None
        return self.get(url, f"standings/{season}.json", max_age_hours=ttl, refresh=refresh)["standings"]


def schedule_to_stats_row(g: dict) -> dict:
    """One web-API schedule game -> the stats/rest `game` row fields fetch.normalize_games reads."""
    state = g.get("gameState", "FUT")
    final = state in ("FINAL", "OFF")
    start = g.get("startTimeUTC", "")
    et = ""
    if start:
        from datetime import datetime, timedelta
        off = g.get("easternUTCOffset", "-05:00")
        sign = -1 if off.startswith("-") else 1
        hh, mm = off[1:].split(":")
        et = (datetime.strptime(start, "%Y-%m-%dT%H:%M:%SZ") + sign * timedelta(hours=int(hh), minutes=int(mm))).strftime("%Y-%m-%dT%H:%M:%S")
    return {
        "id": g["id"], "season": g["season"], "gameType": g["gameType"], "gameDate": g["gameDate"], "easternStartTime": et,
        "visitingTeamId": g["awayTeam"]["id"], "homeTeamId": g["homeTeam"]["id"],
        "visitingScore": g["awayTeam"].get("score"), "homeScore": g["homeTeam"].get("score"),
        "period": (g.get("periodDescriptor") or {}).get("number"),
        "gameStateId": 7 if final else (1 if state in ("FUT", "PRE") else 3),
        "gameScheduleStateId": 1 if g.get("gameScheduleState", "OK") == "OK" else 2,
    }
