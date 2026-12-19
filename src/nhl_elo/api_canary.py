"""API canary: `python -m nhl_elo.api_canary` asks the NHL endpoints we depend on one small question each and exits 1
if any answer is an error or lacks the fields we read. Run daily by .github/workflows/api-canary.yml so a change like
the one of Dec 2026 (stats/rest filter rules, `game` endpoint) fails a run within a day, not at the next yearly job.

Each check uses the exact URL shape the pipeline uses (xg/history.py builds its URLs the same way). The stats `game`
endpoint is allowed to fail: api.Client already falls back to the web API schedules; the canary reports it as a
warning so we know the fallback is carrying the nightly job.
"""

from __future__ import annotations

import sys
from urllib.parse import quote

from .api import STATS, WEB, ApiError, Client

SORT = '[{"property":"playerId","direction":"ASC"}]'


def stats_url(report: str, season: int, kind: str = "skater") -> str:
    expr = f"gameTypeId=2 and seasonId<={season} and seasonId>={season}"
    return (f"{STATS}{kind}/{report}?isAggregate=false&isGame=false&sort={quote(SORT)}&start=0&limit=2"
            f"&cayenneExp={quote(expr)}")


def current_season(client: Client) -> int:
    return max(s["id"] for s in client.standings_seasons())


def checks(season: int, game_id: int, player_id: int) -> list[tuple[str, str, list[str], bool]]:
    """(name, url, fields the first row/object must have, hard failure?)"""
    return [
        ("stats skater summary", stats_url("summary", season), ["data.0.playerId", "data.0.points"], True),
        ("stats skater bios", stats_url("bios", season), ["data.0.birthDate"], True),
        ("stats skater timeonice", stats_url("timeonice", season), ["data.0.timeOnIce"], True),
        ("stats team", STATS + "team", ["data.0.triCode"], True),
        ("stats franchise", STATS + "franchise?include=teams", ["data.0.id"], True),
        ("stats shiftcharts", STATS + f"shiftcharts?cayenneExp=gameId={game_id}", ["data"], True),
        ("stats game (fallback exists)", STATS + f"game?limit=2&cayenneExp=season={season}", ["data.0.id"], False),
        ("web club schedule", WEB + f"club-schedule-season/SEA/{season}", ["games.0.id"], True),
        ("web play-by-play", WEB + f"gamecenter/{game_id}/play-by-play", ["plays.0.typeDescKey"], True),
        ("web boxscore", WEB + f"gamecenter/{game_id}/boxscore", ["playerByGameStats"], True),
        ("web player game log", WEB + f"player/{player_id}/game-log/{season}/2", ["gameLog.0.toi"], True),
        ("web player landing", WEB + f"player/{player_id}/landing", ["seasonTotals.0.season", "seasonTotals.0.leagueAbbrev"], True),
        ("web standings seasons", WEB + "standings-season", ["seasons.0.id"], True),
    ]


def dig(obj, path: str):
    for key in path.split("."):
        obj = obj[int(key)] if key.isdigit() else obj[key]
    return obj


def main() -> int:
    client = Client()
    season = current_season(client)
    sched = client._download(WEB + f"club-schedule-season/SEA/{season}")
    played = [g for g in sched["games"] if g["gameType"] == 2 and g["gameState"] in ("FINAL", "OFF")]
    if not played:
        print("canary: no finished regular-season game yet this season; nothing to test with")
        return 0
    game_id = played[-1]["id"]
    box = client._download(WEB + f"gamecenter/{game_id}/boxscore")
    player_id = box["playerByGameStats"]["homeTeam"]["forwards"][0]["playerId"]
    failed, warned = [], []
    for name, url, fields, hard in checks(season, game_id, player_id):
        try:
            data = client._download(url, tries=2)
            for f in fields:
                if dig(data, f) is None:
                    raise ApiError(f"field {f} is empty")
            print(f"ok    {name}")
        except (ApiError, KeyError, IndexError, TypeError) as e:
            print(f"FAIL  {name}: {e}")
            (failed if hard else warned).append(name)
    if warned:
        print(f"warning: {', '.join(warned)} failing (fallback in use)")
    if failed:
        print(f"canary failed: {', '.join(failed)}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
