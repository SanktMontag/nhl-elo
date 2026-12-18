import pandas as pd, numpy as np, matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
C=['#257de0','#f47230','#00b894','#f2a600','#ee7fac','#6a4ce2']; INK='#191919'; MUT='#666666'
plt.rcParams.update({'font.family':'DejaVu Sans','axes.edgecolor':'#cccccc','axes.labelcolor':MUT,'xtick.color':MUT,'ytick.color':MUT,'axes.spines.top':False,'axes.spines.right':False})
ps=pd.read_parquet('feat/ps_arch.parquet'); reg=ps[(ps.toi_5v5>=400)&(ps.season<20262027)]
# 1 forward archetypes: usage vs production, each archetype labelled
fig,ax=plt.subplots(figsize=(8,5.2),dpi=150)
f=reg[reg.grp=='F']; OFF={'Defensive checker':(8,-14),'4th-line grinder':(-100,10),'Two-way forward':(8,-10)}
order=['Star scorer','Slot scorer','Two-way forward','Perimeter depth forward','Defensive checker','4th-line grinder']
for i,a in enumerate(order):
    g=f[f.arch==a]; ax.scatter(g.toi5_gp,g.pts60,s=7,color=C[i],alpha=.25,linewidths=0)
    ax.scatter(g.toi5_gp.mean(),g.pts60.mean(),s=90,color=C[i],edgecolor='white',linewidth=2,zorder=3)
    ax.annotate(a.replace('Perimeter depth forward','Depth forward'),(g.toi5_gp.mean(),g.pts60.mean()),xytext=OFF.get(a,(8,6)),textcoords='offset points',color=INK,fontsize=9,fontweight='bold')
ax.set_xlabel('5v5 minutes per game'); ax.set_ylabel('5v5 points per 60'); ax.set_title('Forward archetypes: ice time vs production (big dots = type average)',loc='left',color=INK,fontsize=11)
ax.set_ylim(0,4.5); fig.tight_layout(); fig.savefig('out/fwd_archetypes.png')
# 2 deployment-adjusted impact
r=pd.read_csv('/home/claude/sanktmontag/nhl-elo/output/players/ratings_history.csv'); last=r[r.ev_net.notna()].sort_values('date').groupby(['season','player_id']).tail(1)
m=ps.merge(last[['season','player_id','ev_off','ev_def','ev_net']],on=['season','player_id']); m=m[(m.toi_5v5>=400)&(m.season==20252026)]
t=m.groupby(['grp','arch'])[['ev_off','ev_def','ev_net']].mean().reset_index(); t['grp']=pd.Categorical(t.grp,['F','D']); t=t.sort_values(['grp','ev_net'])
fig,ax=plt.subplots(figsize=(8,5.4),dpi=150); y=np.arange(len(t)); 
ax.barh(y-.2,t.ev_off,.38,color=C[0],label='Offence'); ax.barh(y+.2,t.ev_def,.38,color=C[1],label='Defence')
ax.set_yticks(y); ax.set_yticklabels([f"{'F' if g=='F' else 'D'} · {a}" for g,a in zip(t.grp,t.arch)],fontsize=8.5,color=INK)
for yi,v in zip(y,t.ev_net): ax.text(0.3,yi,f'net {v:+.2f}',va='center',fontsize=8,color=INK)
ax.axvline(0,color='#999',lw=.8); ax.set_xlim(-.15,.42); ax.legend(frameon=False,fontsize=8,loc='center right'); ax.set_xlabel('Impact, xG per 60 (adjusted for linemates, opponents, zone), 2025-26')
ax.set_title('What each archetype adds at 5v5',loc='left',color=INK,fontsize=11); fig.tight_layout(); fig.savefig('out/impact_by_arch.png')
# 3 team types
m=pd.read_parquet('feat/team_final.parquet'); a=m[m.season<20262027]
t=a.groupby('type').agg(pts=('pts_pct','mean'),xgd=('xgd5_gp','mean'),n=('tri','size')).sort_values('xgd')
fig,ax=plt.subplots(figsize=(8,4.2),dpi=150); ax.barh(t.index,t.xgd,color=C[0],height=.55)
for i,(v,n) in enumerate(zip(t.xgd,t.n)): ax.text(v+(.006 if v>=0 else -.006),i,f'{v:+.2f}  (n={n})',va='center',ha='left' if v>=0 else 'right',fontsize=8.5,color=INK)
ax.axvline(0,color='#999',lw=.8); ax.set_xlim(-.4,.3); ax.set_xlabel('5v5 xG differential per game'); ax.set_title('Team types and how they performed, 2016-17 to 2025-26',loc='left',color=INK,fontsize=11)
fig.tight_layout(); fig.savefig('out/team_types.png')
# 4 Kraken vs Oilers lines
fig,ax=plt.subplots(figsize=(8,4.2),dpi=150)
for tri,col,s,lab in (('SEA',C[0],20222023,'Kraken 2022-23'),('EDM',C[1],20232024,'Oilers 2023-24')):
    r=m[(m.tri==tri)&(m.season==s)].iloc[0]; v=[r.F_L1,r.F_L2,r.F_L3,r.F_L4]
    ax.plot([1,2,3,4],v,color=col,lw=2,marker='o',ms=8,mec='white',mew=2); ax.annotate(lab,(4,v[3]),xytext=(8,0),textcoords='offset points',color=INK,fontsize=9,va='center')
ax.axhline(0,color='#999',lw=.8); ax.set_xticks([1,2,3,4]); ax.set_xticklabels(['Line 1','Line 2','Line 3','Line 4']); ax.set_xlim(.8,5.2)
ax.set_ylabel('Scoring rate vs league forward (SD)'); ax.set_title('Even skill lines vs a few stars',loc='left',color=INK,fontsize=11); fig.tight_layout(); fig.savefig('out/lines.png')
