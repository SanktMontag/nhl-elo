import gzip, json, glob, os
import pandas as pd
from multiprocessing import Pool
OK={'hit','giveaway','takeaway','shot-on-goal','missed-shot'}; SH={'shot-on-goal','missed-shot','goal'}
def sec(t): m,s=t.split(':'); return int(m)*60+int(s)
def one(f):
    gid=int(os.path.basename(f).split('.')[0]); out=[]
    try: d=json.load(gzip.open(f))
    except Exception: return out
    P=d.get('plays',[]); 
    for i,p in enumerate(P):
        k=p.get('typeDescKey')
        if k not in SH or p.get('situationCode')!='1551' or i==0: continue
        dt=p.get('details',{}); own=dt.get('eventOwnerTeamId'); rush=0; gap=None
        for j in range(i-1,max(i-4,-1),-1):
            pr=P[j]; pk=pr.get('typeDescKey')
            if pr['periodDescriptor']['number']!=p['periodDescriptor']['number']: break
            gap=sec(p['timeInPeriod'])-sec(pr['timeInPeriod'])
            if gap>5: break
            if pk in('faceoff','stoppage','penalty'): break
            if pk not in OK: continue
            pd_=pr.get('details',{}); z=pd_.get('zoneCode')
            if z in('O','D','N'):
                if pd_.get('eventOwnerTeamId')!=own: z={'O':'D','D':'O','N':'N'}[z]
                rush=int(z in('N','D'))
            break
        out.append((gid,p.get('eventId'),rush))
    return out
if __name__=='__main__':
    fs=[f for f in glob.glob('raw/pbp/*.json.gz') if int(os.path.basename(f)[:4])>=2021]
    with Pool(2) as p: res=p.map(one,fs,chunksize=50)
    pd.DataFrame([x for r in res for x in r],columns=['game_id','event_id','rush']).to_parquet('feat/rush_flags.parquet'); print(len(fs))
