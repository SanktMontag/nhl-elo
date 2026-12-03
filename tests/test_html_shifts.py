"""NHL time-on-ice HTML report -> shift rows (the fallback for games whose shift chart API is empty)."""

from nhl_elo.xg import player as P

HTML = """
<html><body><table>
<tr><td class="heading">TOI Shift Report</td></tr>
<tr><td align="center" class="playerHeading + border" colspan="8">6 LARSSON, ADAM</td></tr>
<tr><td>Shift #</td><td>Per</td><td>Start of Shift Elapsed / Game</td><td>End of Shift Elapsed / Game</td><td>Duration</td><td>Event</td></tr>
<tr class="oddColor"><td class="+ bborder">1</td><td class="+ bborder">1</td><td class="+ bborder">0:26 / 19:34</td><td class="+ bborder">1:10 / 18:50</td><td class="+ bborder">00:44</td><td class="+ bborder">&nbsp;</td></tr>
<tr class="evenColor"><td>2</td><td>OT</td><td>0:05 / 4:55</td><td>0:50 / 4:10</td><td>00:45</td><td>&nbsp;</td></tr>
<tr><td>3</td><td>SO</td><td>0:00 / 0:00</td><td>0:00 / 0:00</td><td>00:00</td><td></td></tr>
<tr><td class="playerHeading + border" colspan="8">99 UNKNOWN, PLAYER</td></tr>
<tr><td>1</td><td>1</td><td>0:10 / 19:50</td><td>0:50 / 19:10</td><td>00:40</td><td></td></tr>
<tr><td class="playerHeading + border" colspan="8">51 BEN, ONE</td></tr>
<tr><td>1</td><td>2</td><td>19:00 / 1:00</td><td>20:00 / 0:00</td><td>01:00</td><td></td></tr>
<tr><td>TOT</td><td>3</td><td>02:29</td><td>2</td><td></td></tr>
</table></body></html>
"""


def test_parse_shift_report():
    rows = P.parse_shift_report(HTML, 55, {6: 8474001, 51: 8474002})
    assert rows == [
        {"typeCode": 517, "playerId": 8474001, "teamId": 55, "period": 1, "startTime": "0:26", "endTime": "1:10"},
        {"typeCode": 517, "playerId": 8474001, "teamId": 55, "period": 4, "startTime": "0:05", "endTime": "0:50"},
        {"typeCode": 517, "playerId": 8474002, "teamId": 55, "period": 2, "startTime": "19:00", "endTime": "20:00"},
    ]
    # the shootout row, the unknown sweater number and the totals row are all dropped, and the rows load like the API's
    assert len(P._shift_rows({"data": rows})) == 3
