import gzip, json, glob, os, sys
import pandas as pd
from multiprocessing import Pool
def one(f):
    gid=int(os.path.basename(f).split('.')[0]); out=[]
    try: d=json.load(gzip.open(f))
    except Exception: return out
    for p in d.get('plays',[]):
        k=p.get('typeDescKey')
        if k in('shot-on-goal','goal'):
            dt=p.get('details',{}); out.append((gid,p.get('eventId'),dt.get('goalieInNetId'),k=='goal'))
    return out
if __name__=='__main__':
    fs=[f for f in glob.glob('raw/pbp/*.json.gz') if int(os.path.basename(f)[:4])>=2021]
    with Pool(2) as p: res=p.map(one,fs,chunksize=50)
    df=pd.DataFrame([x for r in res for x in r],columns=['game_id','event_id','goalie','isgoal']); df.to_parquet('feat/sog_goalie.parquet'); print(len(df),len(fs))
