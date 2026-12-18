"""Leave-one-season-out benchmark of pre-season priors for team xGD/game and points%, 2018-19..2025-26.
Needs feat/team_final.parquet, feat/team_flow.parquet, elo_start.csv (season-start v2 ELO from engine.replay).
Variants: ELO start alone vs ELO + last-season CF% + compact prior role shares."""
import pandas as pd, numpy as np, statsmodels.api as sm
from sklearn.linear_model import Ridge
t=pd.read_parquet('feat/team_final.parquet'); fl=pd.read_parquet('feat/team_flow.parquet'); nxt=lambda s:(s//10000+1)*10000+(s//10000+2)
f2=fl[['season','tri','cf_pct']].copy(); f2['season']=f2.season.map(nxt); f2=f2.rename(columns={'cf_pct':'cf_pct_pf'})
e=pd.read_csv('elo_start.csv')[['season','tri','elo0']]; d=t.merge(f2,on=['season','tri'],how='left').merge(e,on=['season','tri'],how='left')
d['scorer_P']=d['F_sh_Star scorer_P']+d['F_sh_Slot scorer_P']; d['check_P']=d['F_sh_Defensive checker_P']+d['F_sh_4th-line grinder_P']; d['twoway_P']=d['F_sh_Two-way forward_P']; d['doff_P']=d['D_sh_Offensive star D_P']
C=['scorer_P','check_P','twoway_P','doff_P']
V={'ELO start only':['elo0'],'ELO + CF%':['elo0','cf_pct_pf'],'ELO + compact roles':['elo0']+C,'ELO + CF% + compact roles':['elo0','cf_pct_pf']+C}
allc=sorted({c for v in V.values() for c in v}); h=d[(d.season>=20182019)&(d.season<=20252026)].dropna(subset=allc+['xgd5_gp','pts_pct'])
def loso(cols,y,alpha=None):
    se=st=0
    for s in h.season.unique():
        tr=h[h.season!=s];te=h[h.season==s]; mu=tr[cols].mean();sd=tr[cols].std().replace(0,1); A=(tr[cols]-mu)/sd; B=(te[cols]-mu)/sd
        p=Ridge(alpha=alpha).fit(A,tr[y]).predict(B) if alpha else sm.OLS(tr[y],sm.add_constant(A)).fit().predict(sm.add_constant(B,has_constant='add'))
        se+=((te[y]-p)**2).sum(); st+=((te[y]-tr[y].mean())**2).sum()
    return 1-se/st
r=pd.DataFrame([{'variant':k,'xgd_r2':loso(c,'xgd5_gp'),'pts_r2':loso(c,'pts_pct'),'xgd_r2_ridge30':loso(c,'xgd5_gp',30),'pts_r2_ridge30':loso(c,'pts_pct',30)} for k,c in V.items()]).round(3)
r.to_csv('out/prior_benchmark.csv',index=False); print(len(h)); print(r.to_string(index=False))
