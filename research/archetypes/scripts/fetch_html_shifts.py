"""Fill empty shift charts from the NHL's HTML time-on-ice reports (the repo's own fallback). Needs www.nhl.com reachable.
Run from the repo root. Writes raw/sh/<gid>.json.gz in the stats-API row format, so extract.py works unchanged."""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from paths import WORK, REPO
import os, sys, gzip, json, glob, time
sys.path.insert(0, str(REPO / 'src'))
import pandas as pd
from nhl_elo.xg import player as PL
RAW = str(WORK / 'raw/sh')
gm = pd.read_csv(REPO / 'data' / 'games.csv'); gm = gm[(gm.game_type == 2) & (gm.state == 'final') & (gm.season >= int(sys.argv[1]) if len(sys.argv) > 1 else True)]
todo = []
for gid in gm.game_id.astype(int):
    p = f'{RAW}/{gid}.json.gz'
    try: n = len(json.load(gzip.open(p)).get('data', []))
    except Exception: n = 0
    if n == 0: todo.append(gid)
print(len(todo), 'games to try', flush=True); ok = bad = 0
for gid in todo:
    rows = PL.html_shift_rows(gid)
    if rows:
        with gzip.open(f'{RAW}/{gid}.json.gz', 'wt') as f: json.dump({'data': rows, 'source': 'html'}, f, separators=(',', ':'))
        ok += 1
    else: bad += 1
    if (ok + bad) % 25 == 0: print(ok, 'filled', bad, 'still empty', flush=True)
print('done', ok, bad)
