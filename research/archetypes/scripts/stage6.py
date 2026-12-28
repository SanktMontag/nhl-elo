import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from paths import WORK, REPO
import sys; import pandas as pd, numpy as np, statsmodels.api as sm, statsmodels.formula.api as smf
from sklearn.preprocessing import StandardScaler
from sklearn.cluster import KMeans
import stage3 as S3
pd.set_option('display.width',280); pd.set_option('display.max_columns',60)
NAMES={}
def run(k=6,seed=3):
    m=pd.read_parquet(str(WORK / 'feat/team_all2.parquet'))
    full=m[m.season<20262027].copy()
    sc=StandardScaler().fit(full[S3.FEAT]); X=sc.transform(full[S3.FEAT])
    km=KMeans(k,n_init=50,random_state=seed).fit(X); full['t']=km.labels_
    cen=pd.DataFrame(km.cluster_centers_,columns=S3.FEAT)
    return m,full,cen,km,sc
def name_types(cen):
    """rule-based names from the centroid"""
    left=set(cen.index); names={}
    def take(label,score):
        c=score[list(left)].idxmax(); names[c]=label; left.discard(c)
    take('Thin roster',-(cen.F_talent+cen.D_talent))
    take('Deep stars',cen.F_talent+cen.D_talent+cen.F_gap)
    take('Skill + offensive D',cen.F_scoring+cen.D_off-cen.F_checking)
    take('Star-led, thin support',cen.star_prem+cen.F_gap-cen.F_talent*0.5-cen.D_talent)
    take('Checking-heavy',cen.F_checking+cen.D_def)
    for c in left: names[c]='Balanced, two-way-led'
    return names
if __name__=='__main__':
    m,full,cen,km,sc=run(); names=name_types(cen); print(names)
    full['type']=full.t.map(names); m['t']=km.predict(sc.transform(m[S3.FEAT].fillna(0))); m['type']=m.t.map(names)
    print(cen.rename(index=names).round(2))
    res=full.groupby('type').agg(n=('t','size'),pts=('pts_pct','mean'),xgd5=('xgd5_gp','mean'),gd=('gd_gp','mean'),made_po=('po_games',lambda s:s.notna().mean()),rounds=('rounds_won','mean')).round(3)
    print(res)
    # does type add beyond talent?
    full=full.assign(tp=full.type)
    for y in ('xgd5_gp','pts_pct'):
        r0=smf.ols(f'{y} ~ F_talent + D_talent',full).fit(); r1=smf.ols(f'{y} ~ F_talent + D_talent + C(tp)',full).fit()
        f=r1.compare_f_test(r0); print(y,'talent only R2',round(r0.rsquared,3),'+type R2',round(r1.rsquared,3),'F p=',round(f[1],4))
    print(m[(m.tri.isin(['SEA','EDM','TOR','PIT']))&(m.season>=20212022)][['season','tri','type','pts_pct','xgd5_gp']].sort_values(['tri','season']).round(2).to_string())
    m.to_parquet(str(WORK / 'feat/team_final.parquet'))
