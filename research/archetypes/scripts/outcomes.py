import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from paths import WORK, REPO
import pandas as pd, numpy as np
D=str(REPO / '')
def team_outcomes():
    g=pd.read_csv(D+'data/games.csv'); t=pd.read_csv(D+'data/teams.csv').set_index('team_id')['tricode']
    g=g[g.state=='final'].copy()
    rows=[]
    for side,opp in (('home','away'),('away','home')):
        x=pd.DataFrame({'game_id':g.game_id,'season':g.season,'gtype':g.game_type,'team_id':g[f'{side}_team_id'],'team':g[side],
                        'gf':g[f'{side}_score'],'ga':g[f'{opp}_score'],'outcome':g.outcome,'date':g.date})
        rows.append(x)
    x=pd.concat(rows); x['win']=(x.gf>x.ga).astype(int)
    x['pts']=np.where(x.win==1,2,np.where(x.outcome.isin(['OT','SO']),1,0))
    reg=x[x.gtype==2].groupby(['season','team']).agg(gp=('win','size'),w=('win','sum'),pts=('pts','sum'),gf=('gf','sum'),ga=('ga','sum')).reset_index()
    reg['pts_pct']=reg.pts/(2*reg.gp); reg['gd_gp']=(reg.gf-reg.ga)/reg.gp
    xg=pd.read_csv(D+'output/xg/game_xg.csv')
    xg['tm']=xg.team.map(t)
    xs=xg.groupby(['season','tm']).agg(xgf=('xgf','sum'),xga=('xga','sum'),xgf5=('xgf_5v5','sum'),xga5=('xga_5v5','sum'),fxgf5=('fxgf_5v5','sum'),fxga5=('fxga_5v5','sum'),n=('xgf','size')).reset_index().rename(columns={'tm':'team'})
    xs['xgd_gp']=(xs.xgf-xs.xga)/xs.n; xs['xgd5_gp']=(xs.fxgf5-xs.fxga5)/xs.n
    reg=reg.merge(xs[['season','team','xgd_gp','xgd5_gp','xgf','xga','fxgf5','fxga5']],on=['season','team'],how='left')
    reg['fin_gp']=((reg.gf-reg.xgf)-(reg.ga-reg.xga))/reg.gp  # goals above xG diff per game (finishing + goaltending)
    # playoffs
    p=x[x.gtype==3].copy(); p['rnd']=p.game_id.astype(str).str[7].astype(int); p['ser']=p.game_id.astype(str).str[8].astype(int)
    s=p.groupby(['season','rnd','ser','team']).agg(w=('win','sum'),n=('win','size'),gf=('gf','sum'),ga=('ga','sum')).reset_index()
    s['won_series']=(s.w==4).astype(int)
    po=s.groupby(['season','team']).agg(po_games=('n','sum'),po_wins=('w','sum'),rounds_won=('won_series','sum'),po_gf=('gf','sum'),po_ga=('ga','sum'),max_round=('rnd','max')).reset_index()
    po['po_gd_gp']=(po.po_gf-po.po_ga)/po.po_games
    return reg.merge(po,on=['season','team'],how='left')
if __name__=='__main__':
    o=team_outcomes(); print(o[o.season==20222023].sort_values('pts',ascending=False).head(8).to_string()); print(o[(o.team=='SEA')][['season','pts','pts_pct','gd_gp','xgd5_gp','rounds_won','po_games']].to_string())
    o.to_csv(str(WORK / 'feat/team_outcomes.csv'),index=False)
