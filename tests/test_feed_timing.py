from datetime import datetime, timedelta

from nhl_elo.feed_timing import summarize


def _poll(minute, state="OFF", api_off=0, shifts="a"):
    return {"at": datetime(2026, 12, 7, 19, 0) + timedelta(minutes=minute), "state": state, "pbp_done": state == "OFF",
            "api_off": api_off, "html_off": None, "shot_hash": "s", "toi_hash": "t", "api_hash": shifts, "html_hash": "h"}


def test_summarize_measures_from_the_first_final_poll():
    s = summarize([_poll(0, "LIVE", None), _poll(3, api_off=4), _poll(6, shifts="b"), _poll(9, shifts="b")])
    assert (s["api_ready"], s["html_ready"], s["settled"], s["watched"]) == (3, None, 3, 6)
    assert not s["late_start"]


def test_summarize_unfinished_game():
    assert summarize([_poll(0, "LIVE")]) == {"seen_final": None}
