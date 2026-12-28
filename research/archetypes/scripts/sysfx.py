import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from paths import WORK, REPO
import pandas as pd, numpy as np
r=pd.read_parquet('feat/rows_adj.parquet')
tm=pd.read_csv(str(REPO / 'data/teams.csv')).set_index('team_id')['tricode']
r['tri']=r.team.map(tm)
a=r.groupby(['season','tri','player_id','grp']).agg(toi=('toi_5v5','sum'),cf=('cf','sum'),ca=('ca','sum'),xgf=('xgf','sum'),xga=('xga','sum')).reset_index()
a=a[a.toi>=250].copy()
a['cf_pct']=a.cf/(a.cf+a.ca)*100; a['xgd60']=(a.xgf-a.xga)/a.toi*60; a['ca60']=a.ca/a.toi*60
for c in ['cf_pct','xgd60','ca60']: a[c]=a[c]-a.groupby(['season','grp'])[c].transform('mean')
a['ts']=a.season.astype(str)+a.tri
def fit(d,y,it=60):
    d=d.copy(); w=d.toi.values; pid=d.player_id.values; ts=d.ts.values
    pu,pi=np.unique(pid,return_inverse=True); tu,ti=np.unique(ts,return_inverse=True)
    al=np.zeros(len(pu)); be=np.zeros(len(tu)); yv=d[y].values
    for _ in range(it):
        res=yv-be[ti]; al=np.bincount(pi,w*res,len(pu))/np.bincount(pi,w,len(pu))
        res=yv-al[pi]; be=np.bincount(ti,w*res,len(tu))/(np.bincount(ti,w,len(tu))+3000)  # ridge-like shrink (3000 min)
    return pd.Series(be,index=tu), pd.Series(al,index=pu)
if __name__=='__main__':
    import sys
    out=[]
    seasons=sorted(a.season.unique())
    for y in ['cf_pct','xgd60','ca60']:
        b,_=fit(a,y); b.name=y; out.append(b)
    full=pd.concat(out,axis=1); full.to_parquet('feat/sysfx_full.parquet')
    # pre-season clean: fit through season s, take team effect of s
    rows=[]
    for s in seasons:
        d=a[a.season<=s]
        for y in ['cf_pct','xgd60','ca60']:
            b,_=fit(d,y)
            b=b[[i for i in b.index if i.startswith(str(s))]]; 
            for i,v in b.items(): rows.append((s,i[8:],y,v))
    pd.DataFrame(rows,columns=['season','tri','m','v']).pivot_table(index=['season','tri'],columns='m',values='v').reset_index().to_parquet('feat/sysfx_asof.parquet')
    print('done')
