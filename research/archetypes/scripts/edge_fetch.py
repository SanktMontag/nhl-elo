import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from paths import WORK, REPO
import sys, os, json, gzip, time, threading
import pandas as pd, requests
from concurrent.futures import ThreadPoolExecutor
R = str(WORK / 'raw/edge'); os.makedirs(R, exist_ok=True)
pairs = pd.read_csv(sys.argv[1])  # season, player_id
URL = {'zt': 'https://api-web.nhle.com/v1/edge/skater-zone-time/{p}/{s}/2', 'cmp': 'https://api-web.nhle.com/v1/edge/skater-comparison/{p}/{s}/2'}
KINDS = sys.argv[2].split(',') if len(sys.argv) > 2 else ['zt', 'cmp']   # e.g. `edge_fetch.py pairs.csv zt` pulls zone time only
jobs = [(k, int(r.season), int(r.player_id)) for r in pairs.itertuples() for k in KINDS
        if not os.path.exists(f'{R}/{k}_{int(r.season)}_{int(r.player_id)}.json.gz')]
print(len(jobs), 'edge jobs', flush=True)
lock = threading.Lock(); st = {'next': 0.0, 'gap': 0.3, 'pause': 0.0, 'ok': 0, 'bad': 0, '429': 0}; t0 = time.time(); loc = threading.local()
def slot():
    with lock:
        now = time.time(); t = max(now, st['next'], st['pause']); st['next'] = t + st['gap']
    if t > now: time.sleep(t - now)
def one(j):
    k, s, p = j; path = f'{R}/{k}_{s}_{p}.json.gz'
    ses = getattr(loc, 's', None) or requests.Session(); loc.s = ses
    for a in range(5):
        slot()
        try: r = ses.get(URL[k].format(p=p, s=s), timeout=40)
        except requests.RequestException: time.sleep(3); continue
        if r.status_code == 200:
            with gzip.open(path + '.tmp', 'wt') as f: f.write(r.text)
            os.replace(path + '.tmp', path)
            with lock:
                st['ok'] += 1
                if st['ok'] % 200 == 0: print(st['ok'], st['bad'], st['429'], round(st['gap'], 2), round(time.time() - t0), flush=True)
            return
        if r.status_code == 404:
            with gzip.open(path + '.tmp', 'wt') as f: f.write('{}')
            os.replace(path + '.tmp', path); return
        if r.status_code == 429:
            with lock: st['429'] += 1; st['pause'] = max(st['pause'], time.time() + float(r.headers.get('Retry-After', 20)) + 1); st['gap'] = min(1.0, st['gap'] * 1.25)
            continue
        time.sleep(3)
    with lock: st['bad'] += 1
with ThreadPoolExecutor(4) as ex: list(ex.map(one, jobs))
print('finished', st, round(time.time() - t0), flush=True)
