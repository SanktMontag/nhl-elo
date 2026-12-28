import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from paths import WORK, REPO
import sys, gzip, json, time, threading, os
import pandas as pd, requests
from concurrent.futures import ThreadPoolExecutor
R=str(WORK / 'raw')
g=pd.read_csv(str(REPO / 'data/games.csv'))
g=g[(g.game_type==2)&(g.state=='final')]
# jobs: "kind:season,season;kind:season..." in order
jobs=[]
for part in sys.argv[1].split(';'):
    kind,ss=part.split(':'); 
    for s in ss.split(','):
        for i in sorted(g[g.season==int(s)].game_id): jobs.append((kind,int(i)))
URL={'pbp':'https://api-web.nhle.com/v1/gamecenter/{}/play-by-play','sh':'https://api.nhle.com/stats/rest/en/shiftcharts?cayenneExp=gameId={}'}
todo=[(k,i) for k,i in jobs if not os.path.exists(f'{R}/{k}/{i}.json.gz')]
print(len(jobs),'jobs',len(todo),'todo',flush=True)
lock=threading.Lock(); state={'next':0.0,'gap':0.25,'pause':0.0,'ok':0,'bad':0,'r429':0}
t0=time.time(); loc=threading.local()
def wait_slot():
    with lock:
        now=time.time(); t=max(now,state['next'],state['pause']); state['next']=t+state['gap']
    d=t-now
    if d>0: time.sleep(d)
def one(job):
    k,i=job; p=f'{R}/{k}/{i}.json.gz'
    s=getattr(loc,'s',None) or requests.Session(); loc.s=s
    for a in range(6):
        wait_slot()
        try: r=s.get(URL[k].format(i),timeout=40)
        except requests.RequestException: time.sleep(3); continue
        if r.status_code==200:
            try: d=r.json()
            except ValueError: time.sleep(2); continue
            with gzip.open(p+'.tmp','wt') as f: json.dump(d,f,separators=(',',':'))
            os.replace(p+'.tmp',p)
            with lock:
                state['ok']+=1
                if state['ok']%200==0:
                    print(state['ok'],'ok',state['bad'],'bad',state['r429'],'429s gap',round(state['gap'],2),round(time.time()-t0),'s',flush=True)
                    state['gap']=max(0.2,state['gap']*0.97)
            return
        if r.status_code==429:
            ra=float(r.headers.get('Retry-After','20'))
            with lock:
                state['r429']+=1; state['pause']=max(state['pause'],time.time()+ra+1); state['gap']=min(1.0,state['gap']*1.25)
            continue
        if r.status_code in (403,407): raise SystemExit(f'blocked {r.status_code}')
        time.sleep(3)
    with lock: state['bad']+=1
with ThreadPoolExecutor(4) as ex: list(ex.map(one,todo))
print('finished',state,round(time.time()-t0),'s',flush=True)
