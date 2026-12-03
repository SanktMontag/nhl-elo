"""Fetch season stats (full season and as of Dec 1) from the NHL stats API, and look at the NHL Awards Guide PDFs.
Runs on a GitHub runner. The PDFs themselves are not committed: only the facts parsed from them."""
import csv, json, os, subprocess, sys, time, urllib.parse, urllib.request
from pathlib import Path

OUT = Path("data/awards"); OUT.mkdir(parents=True, exist_ok=True)
UA = {"User-Agent": "Mozilla/5.0 (greyareahockey.com research)"}

def get(url, tries=4):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90) as r:
                return r.read()
        except Exception as e:
            print("  retry", i + 1, url[:140], e, flush=True)
            if i == tries - 1:
                raise
            time.sleep(3 * (i + 1))

def report(kind, name, season, until=None):
    rows, start = [], 0
    where = f"seasonId={season} and gameTypeId=2" + (f' and gameDate<="{until} 23:59:59"' if until else "")
    while True:
        q = dict(isAggregate="true" if until else "false", isGame="true" if until else "false", start=start, limit=100, cayenneExp=where)
        # without a fixed order the pages overlap: some players come twice and others never
        key = ("franchiseId" if until else "teamId") if kind == "team" else "playerId"
        q["sort"] = json.dumps([{"property": key, "direction": "ASC"}])
        data = json.loads(get(f"https://api.nhle.com/stats/rest/en/{kind}/{name}?" + urllib.parse.urlencode(q)))
        rows += data["data"]; start += 100
        if start >= data["total"] or not data["data"]:
            ids = [r.get("playerId", r.get("franchiseId", r.get("teamId"))) for r in rows]
            assert len(set(ids)) == len(ids) == data["total"], f"{kind}/{name} {season}: {len(set(ids))} unique of {data['total']}"
            return rows

def save(path, rows):
    keys = list(dict.fromkeys(k for r in rows for k in r))
    with open(path, "w", newline="") as f:
        w = csv.DictWriter(f, keys); w.writeheader(); w.writerows(rows)
    print(path, len(rows), "rows", flush=True)

REPORTS = [("skater", "summary"), ("skater", "timeonice"), ("skater", "bios"), ("goalie", "summary"), ("team", "summary")]
seasons = [f"{y}{y+1}" for y in range(2007, 2026)]
errors = []
for kind, name in ([] if os.environ.get("SKIP_STATS") else REPORTS):
    for part, until in (("full", False), ("dec1", True)):
        if name == "bios" and until:
            continue
        rows = []
        for s in seasons:
            try:
                got = report(kind, name, s, f"{s[:4]}-12-01" if until else None)
                for r in got:
                    r["season"] = s
                rows += got
            except Exception as e:
                errors.append(f"{kind}/{name} {s} {part}: {e}")
        if rows:
            save(OUT / f"{kind}_{name}_{part}.csv", rows)
print("errors:", errors)
if errors:
    sys.exit(1)

Path("/tmp/guides").mkdir(exist_ok=True)
for season, year in (("2025-26", 2026), ("2024-25", 2025)):
    url = f"https://media.nhl.com/site/asset/public/ext/{season}/{year}AwardsGuide.pdf"
    try:
        Path(f"/tmp/guides/{year}.pdf").write_bytes(get(url, tries=2))
        subprocess.run(["pdftotext", "-layout", f"/tmp/guides/{year}.pdf", f"/tmp/guides/{year}.txt"], check=True)
        print("guide", year, "ok")
    except Exception as e:
        print("guide", year, "failed", e)
