"""Offline checks on the URL shapes the NHL stats API accepts since Dec 2026 (see xg/history._paged)."""
from urllib.parse import parse_qsl, urlparse

from nhl_elo import api_canary
from nhl_elo.xg import history


class Recorder:
    def __init__(self):
        self.urls = []

    def _download(self, url, **kw):
        self.urls.append(url)
        return {"data": [{"playerId": 1}], "total": 1}


def test_paged_url_follows_canonical_order():
    c = Recorder()
    history._paged(c, "summary", 20252026)
    q = parse_qsl(urlparse(c.urls[0]).query)
    assert [k for k, _ in q] == ["isAggregate", "isGame", "sort", "start", "limit", "cayenneExp"]
    d = dict(q)
    assert d["cayenneExp"] == "gameTypeId=2 and seasonId<=20252026 and seasonId>=20252026"
    assert '"direction":"ASC"' in d["sort"]


def test_canary_urls_match_pipeline_urls():
    c = Recorder()
    history._paged(c, "bios", 20252026)
    assert api_canary.stats_url("bios", 20252026).split("?", 1)[1].replace("limit=2", "limit=100") == c.urls[0].split("?", 1)[1]


def test_toi_seconds():
    assert history._toi_seconds("23:21") == 1401
    assert history._toi_seconds("1:02:03") == 3723
    assert history._toi_seconds(None) == 0
