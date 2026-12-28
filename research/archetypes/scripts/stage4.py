import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from paths import WORK, REPO
import sys; import pandas as pd, numpy as np, statsmodels.api as sm
import teams as T, stage3 as S
pd.set_option('display.width',280); pd.set_option('display.max_columns',60)
ORDER=[20162017,20172018,20182019,20192020,20212022,20222023,20232024,20242025,20252026,20262027]
PREV=dict(zip(ORDER[1:],ORDER[:-1]))

def build():
    d=pd.read_parquet(str(WORK / 'feat/rows_adj.parquet'))
    ps=pd.read_parquet(str(WORK / 'feat/ps_arch.parquet'))
    tp=T.team_players(d)
    # prior-season production quality for each player-season
    ps=ps.copy()
    h=(ps.toi_5v5/60).clip(lower=0.01); ps['relq']=ps.rel_xgf_pct.fillna(0)*h/(h+15)
    reg=ps.toi_5v5>=np.where(ps.season==20262027,120,300)
    ps['relq']=(ps.relq-ps.groupby(['season','grp']).relq.transform(lambda v: v[reg.loc[v.index]].mean()))/ps.groupby(['season','grp']).relq.transform(lambda v: v[reg.loc[v.index]].std())
    pq=ps[['season','player_id','q','relq','arch']].rename(columns={'q':'q_prior','relq':'relq_prior','arch':'arch_prior','season':'prev'})
    ps['prev']=ps.season.map(PREV)
    ps=ps.merge(pq,on=['prev','player_id'],how='left')
    ps['arch_prior']=ps['arch_prior'].fillna('new'); ps['relq_prior']=ps['relq_prior'].fillna(0.0)
    fill=ps.loc[(ps.toi_5v5<300)&ps.q.notna(),'q'].mean()
    ps['q_prior']=ps['q_prior'].fillna(fill)
    cur=T.team_features(tp,ps,'arch','q'); pri=T.team_features(tp,ps,'arch_prior','q_prior')
    imp=T.team_features(tp,ps,'arch','relq'); impp=T.team_features(tp,ps,'arch_prior','relq_prior')
    prsh=pri[['season','team']+[c for c in pri.columns if c.startswith(('F_sh_','D_sh_'))]].rename(columns=lambda c: c+'_P' if c.startswith(('F_sh_','D_sh_')) else c)
    keep=[c for c in pri.columns if not c.startswith(('F_sh','D_sh'))]
    pri=pri[keep].rename(columns={c:c+'_pr' for c in keep if c not in ('season','team')})
    for nm,df in (('imp',imp),('imp_pr',impp)):
        k=[c for c in df.columns if c in ('F_talent','D_talent')]
        df2=df[['season','team']+k].rename(columns={c:c.replace('_talent','_'+nm) for c in k}); pri=pri.merge(df2,on=['season','team'])
    tf=cur.merge(pri,on=['season','team']).merge(prsh,on=['season','team'])
    tm=pd.read_csv(str(REPO / 'data/teams.csv')).set_index('team_id')['tricode']; tf['tri']=tf.team.map(tm)
    tf=tf.fillna(0)
    for sfx in ('','_pr'):
        tf['star_prem'+sfx]=tf['F_top2'+sfx]-tf['F_talent'+sfx]
    tf['F_scoring']=tf['F_sh_Star scorer']+tf['F_sh_Slot scorer']; tf['F_checking']=tf['F_sh_4th-line grinder']+tf['F_sh_Defensive checker']
    tf['F_depth']=tf['F_sh_Perimeter depth forward']; tf['F_c2w']=tf['F_sh_Two-way forward']; tf['F_grind']=tf['F_sh_4th-line grinder']
    tf['D_off']=tf['D_sh_Offensive star D']+tf['D_sh_Puck-moving 2nd pair']; tf['D_def']=tf['D_sh_Shutdown D']+tf['D_sh_Physical stay-at-home']
    import outcomes as O
    o=O.team_outcomes()
    m=tf.merge(o,left_on=['season','tri'],right_on=['season','team'],suffixes=('','_o'),how='left')
    return m, ps, tp

def ols(df,y,xs,cluster='season'):
    X=sm.add_constant(df[xs].astype(float)); X.iloc[:,1:]=(X.iloc[:,1:]-X.iloc[:,1:].mean())/X.iloc[:,1:].std()
    r=sm.OLS(df[y].astype(float),X).fit(cov_type='cluster',cov_kwds={'groups':df[cluster]})
    return r
def cv_r2(df,y,xs):
    """leave-one-season-out R2"""
    res=[];tot=[]
    for s in df.season.unique():
        tr,te=df[df.season!=s],df[df.season==s]
        X=sm.add_constant(tr[xs].astype(float)); r=sm.OLS(tr[y].astype(float),X).fit()
        p=r.predict(sm.add_constant(te[xs].astype(float),has_constant='add')); res.append(((te[y]-p)**2).sum()); tot.append(((te[y]-tr[y].mean())**2).sum())
    return 1-sum(res)/sum(tot)
if __name__=='__main__':
    m,ps,tp=build(); m.to_parquet(str(WORK / 'feat/team_all.parquet')); print(m.shape)
    full=m[(m.season<20262027)].copy()
    sets={'talent only':['F_talent','D_talent'],
          '+ shape':['F_talent','D_talent','F_gap','star_prem'],
          '+ identity':['F_talent','D_talent','F_scoring','F_checking','F_c2w','D_off','D_def'],
          '+ both':['F_talent','D_talent','F_gap','star_prem','F_scoring','F_checking','F_c2w','D_off','D_def']}
    for lab,sfx in (('CONCURRENT production',''),('PRIOR-season production','_pr')):
        print('=====',lab)
        for y in ('xgd5_gp','pts_pct'):
            for nm,xs in sets.items():
                xs2=[x+sfx if x in ('F_talent','D_talent','F_gap','star_prem') else x for x in xs]
                r=ols(full,y,xs2); print(f'{y:8s} {nm:12s} R2 {r.rsquared:.3f} cvR2 {cv_r2(full,y,xs2):.3f}')
            xs2=[x+sfx if x in ('F_talent','D_talent','F_gap','star_prem') else x for x in sets['+ both']]
            r=ols(full,y,xs2); print(pd.DataFrame({'coef':r.params,'se':r.bse,'t':r.tvalues}).round(3).T.to_string())
