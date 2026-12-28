import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from paths import WORK, REPO
import sys, os, gzip, json, time
import pandas as pd, numpy as np
from multiprocessing import Pool
import extract as X
R = str(WORK / 'raw')
xgmap = {}
def init(path):
    global xgmap
    if path and os.path.exists(path):
        d = pd.read_parquet(path, columns=['game_id', 'event_id', 'xg', 'xg_flurry'])
        for gid, g in d.groupby('game_id'):
            xgmap[int(gid)] = dict(zip(g['event_id'].astype(int), zip(g['xg'].fillna(0.0), g['xg_flurry'].fillna(0.0))))
def one(gid):
    try:
        return X.game_rows(gid, xgmap.get(gid))
    except Exception as e:
        return [{'_err': f'{gid} {e!r}'}]
if __name__ == '__main__':
    seasons = [int(s) for s in sys.argv[1].split(',')]; xgp = sys.argv[2] if len(sys.argv) > 2 else None
    out = sys.argv[3] if len(sys.argv) > 3 else str(WORK / 'feat/rows.parquet')
    ids = sorted(int(f.split('.')[0]) for f in os.listdir(f'{R}/pbp') if f.endswith('.json.gz')
                 and os.path.exists(f'{R}/sh/{f}') and int(f[:4]) * 10000 + int(f[:4]) + 1 in seasons)
    t0 = time.time(); rows = []; errs = []
    with Pool(2, initializer=init, initargs=(xgp,)) as p:
        for r in p.imap(one, ids, chunksize=50):
            if r:
                for x in r: (errs if '_err' in x else rows).append(x)
    df = pd.DataFrame(rows).fillna(0)
    for c in df.columns: 
        if c not in ('pos',) : df[c] = pd.to_numeric(df[c])
    df.to_parquet(out)
    print(len(ids), 'games', df.shape, len(errs), 'errors', errs[:3], round(time.time() - t0), 's')
