import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from paths import WORK, REPO
import sys; import pandas as pd, numpy as np
from sklearn.preprocessing import StandardScaler
from sklearn.cluster import KMeans
import outcomes as O
FEAT=['F_talent','D_talent','F_gap','star_prem','F_scoring','F_checking','F_depth','F_c2w','D_off','D_def']
def prep_team():
    tf=pd.read_parquet(str(WORK / 'feat/team_feat0.parquet')).fillna(0)
    tf['star_prem']=tf.F_top2-tf.F_talent
    tf['F_scoring']=tf['F_sh_Star scorer']+tf['F_sh_Slot scorer']
    tf['F_checking']=tf['F_sh_4th-line grinder']+tf['F_sh_Defensive checker']
    tf['F_depth']=tf['F_sh_Perimeter depth forward']; tf['F_c2w']=tf['F_sh_Two-way forward']
    tf['F_grind']=tf['F_sh_4th-line grinder']
    tf['D_off']=tf['D_sh_Offensive star D']+tf['D_sh_Puck-moving 2nd pair']; tf['D_def']=tf['D_sh_Shutdown D']+tf['D_sh_Physical stay-at-home']
    o=O.team_outcomes()
    m=tf.merge(o,left_on=['season','tri'],right_on=['season','team'],suffixes=('','_o'),how='left')
    return m
if __name__=='__main__':
    pd.set_option('display.width',280); pd.set_option('display.max_columns',60)
    m=prep_team(); full=m[m.season<20262027].copy()
    Z=StandardScaler().fit(full[FEAT]); X=Z.transform(full[FEAT])
    for k in (5,6):
        km=KMeans(k,n_init=50,random_state=3).fit(X); full['t']=km.labels_
        cen=pd.DataFrame(km.cluster_centers_,columns=FEAT).round(2)
        res=full.groupby('t').agg(n=('t','size'),pts=('pts_pct','mean'),xgd5=('xgd5_gp','mean'),gd=('gd_gp','mean'),po=('po_games',lambda s:s.notna().mean()),rounds=('rounds_won','mean'))
        print('k',k); print(pd.concat([cen,res.round(3)],axis=1).to_string())
        for t in range(k):
            s=full[full.t==t].sort_values('pts_pct',ascending=False)
            print(t, ', '.join(f"{r.tri}{str(r.season)[2:4]}" for r in s.head(10).itertuples()))
