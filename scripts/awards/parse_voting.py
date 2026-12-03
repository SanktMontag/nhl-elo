"""Voting tables from the NHL Awards Guide text (pdftotext -layout): award, year (season end), rank, player, team, points,
place votes. Two year-blocks sit side by side, so a match's position on the line says which year it belongs to."""
import csv, re, sys
from collections import defaultdict
from pathlib import Path

AWARDS = {"HART MEMORIAL": "hart", "JAMES NORRIS": "norris", "VEZINA": "vezina", "CALDER MEMORIAL": "calder", "FRANK J. SELKE": "selke"}
ENTRY = re.compile(r"(?<![\w-])(t-)?(\d{1,2})\.\s+([^,\d()]+?),\s*([A-Z]{3}(?:/[A-Z]{3})*)\s+(?:(C|LW|RW|D|G|F|W|R|L)\s+)?([\d,]+)(?:\s+\(([\d-]+)\))?")
YEAR = re.compile(r"(?<![\d,(-])(19[6-9]\d|20[0-2]\d)(?=\s+(?:t-)?1\.)")

def parse(text):
    rows, award, years, split = [], None, {}, None
    for line in text.splitlines():
        head = re.search(r"^\s*(.*?)\s+(?:TROPHY|AWARD)\s+VOTING RESULTS", line)
        if head:
            award = next((v for k, v in AWARDS.items() if k in head.group(1).upper()), None)
            years, split = {}, None
            continue
        if not award:
            continue
        if line.strip().startswith("Year"):
            second = line.find("Year", line.find("Year") + 4)
            split = second - 4 if second > 0 else None
            continue
        if re.match(r"\s*Voting\s*$", line):
            continue
        col = lambda pos: 0 if split is None or pos < split else 1
        for y in YEAR.finditer(line):
            years[col(y.start())] = int(y.group(1))
        for m in ENTRY.finditer(line):
            c = col(m.start())
            if c in years:
                rows.append(dict(award=award, year=years[c], rank=int(m.group(2)), player=m.group(3).strip(), team=m.group(4),
                                 pos=m.group(5) or "", points=int(m.group(6).replace(",", "")), votes=m.group(7) or ""))
    seen, out = set(), []
    for r in rows:
        k = (r["award"], r["year"], r["player"])
        if k not in seen:
            seen.add(k); out.append(r)
    return out

if __name__ == "__main__":
    rows = parse(Path(sys.argv[1]).read_text())
    with open("data/awards/voting.csv", "w", newline="") as f:
        w = csv.DictWriter(f, list(rows[0])); w.writeheader(); w.writerows(sorted(rows, key=lambda r: (r["award"], r["year"], r["rank"])))
    by = defaultdict(list)
    for r in rows:
        by[(r["award"], r["year"])].append(r)
    for a in AWARDS.values():
        ys = sorted(y for x, y in by if x == a and y >= 2008)
        print(a, "years", ys[:1], ys[-1:], len(ys), "rows/year", [len(by[(a, y)]) for y in ys])
        for y in ys:
            rs = sorted(by[(a, y)], key=lambda r: r["rank"])
            pts = [r["points"] for r in rs]
            flag = "" if rs[0]["rank"] == 1 and pts == sorted(pts, reverse=True) else "  <-- check"
            print(f"  {a} {y}: {rs[0]['player']} {rs[0]['points']} / {rs[1]['player'] if len(rs) > 1 else '-'}{flag}")
