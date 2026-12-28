import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from paths import WORK, REPO
import sys; import pandas as pd, numpy as np, statsmodels.api as sm
pd.set_option('display.width',280); pd.set_option('display.max_columns',60)
def team_style():
    d=pd.read_parquet(str(WORK / 'feat/rows_adj.parquet')); d=d[d.pos!='G']
    g=d.groupby(['season','team']).agg(toi5=('toi_5v5','sum'),hits=('hits5','sum'),blocks=('blocks5','sum'),give=('give5','sum'),take=('take5','sum'),att=('att5','sum'),
        fo=('fo','sum'),fow=('fo_w','sum'),pen_t=('pen_min','sum'),pen_d=('pen_drawn','sum'),toi_pp=('toi_pp','sum'),toi_pk=('toi_pk','sum'),toi=('toi','sum'),fights=('fights','sum')).reset_index()
    g['hits60']=g.hits/g.toi5*60*5; g['blocks60']=g.blocks/g.toi5*60*5; g['give60']=g.give/g.toi5*60*5; g['take60']=g['take']/g.toi5*60*5
    g['fo_pct']=g.fow/g.fo; g['pen_diff_gp']=0.0
    g['pp_share']=g.toi_pp/g.toi_pp.groupby(g.season).transform('mean'); g['pk_share']=g.toi_pk/g.toi_pk.groupby(g.season).transform('mean')
    tm=pd.read_csv(str(REPO / 'data/teams.csv')).set_index('team_id')['tricode']; g['tri']=g.team.map(tm)
    # games for rate per game of penalties
    return g
def hc3(df,y,xs):
    X=sm.add_constant(df[xs].astype(float)); X.iloc[:,1:]=(X.iloc[:,1:]-X.iloc[:,1:].mean())/X.iloc[:,1:].std()
    return sm.OLS(df[y].astype(float),X).fit(cov_type='HC3')
if __name__=='__main__':
    m=pd.read_parquet(str(WORK / 'feat/team_all.parquet'))
    st=team_style(); m=m.merge(st[['season','tri','hits60','blocks60','give60','take60','fo_pct','pp_share','pk_share','fights']],on=['season','tri'])
    m.to_parquet(str(WORK / 'feat/team_all2.parquet'))
    full=m[(m.season<20262027)].copy()
    print('--- team style vs results (z, per SD), n=',len(full))
    for y in ('xgd5_gp','pts_pct'):
        xs=['hits60','blocks60','give60','take60','fo_pct']
        r=hc3(full,y,xs); print(y); print(pd.DataFrame({'coef':r.params,'se':r.bse,'t':r.tvalues}).round(3).T.to_string())
    print(full[['hits60','blocks60','give60','take60','fo_pct','xgd5_gp','pts_pct','F_talent','D_talent']].corr().round(2).loc[['hits60','blocks60','give60','take60','fo_pct']])
    # playoffs
    po=full[full.po_games>=4].copy(); print('--- playoffs n=',len(po))
    for nm,xs in {'reg season xGD only':['xgd5_gp'],'+ star premium (concurrent)':['xgd5_gp','star_prem'],'+ top-vs-bottom gap':['xgd5_gp','F_gap'],'+ hits60':['xgd5_gp','hits60'],'+ checking share':['xgd5_gp','F_checking'],'+ depth share':['xgd5_gp','F_depth'],'+ all':['xgd5_gp','star_prem','F_gap','hits60','F_checking']}.items():
        r=hc3(po,'po_gd_gp',xs); print(f'{nm:30s} R2 {r.rsquared:.3f}', ' | '.join(f'{k}: {v:+.3f} (t {t:+.1f})' for k,v,t in zip(r.params.index[1:],r.params.values[1:],r.tvalues.values[1:])))
    po2=po.copy(); po2['xgd5_pr']=po2.xgd5_gp
    for nm,xs in {'prior-season shape: star prem':['xgd5_gp','star_prem_pr'],'prior-season gap':['xgd5_gp','F_gap_pr']}.items():
        r=hc3(po2[po2.season>20162017],'po_gd_gp',xs); print(f'{nm:30s} R2 {r.rsquared:.3f}', ' | '.join(f'{k}: {v:+.3f} (t {t:+.1f})' for k,v,t in zip(r.params.index[1:],r.params.values[1:],r.tvalues.values[1:])))
