import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from paths import WORK, REPO
import sys; import feats as F, arch as A, pandas as pd, numpy as np
from sklearn.cluster import KMeans
LOWRATE = ['hits60', 'blocks60', 'give60', 'take60', 'att60', 'ixg60', 'pts60', 'dist', 'close_sh', 'pen_drawn60', 'pen_taken60', 'fo60']
K = {'F': 6, 'D': 5}
COLS = {'F': A.FWD_COLS, 'D': A.D_COLS}

def season_stats(x, cols, reg_mask):
    st = {}
    for s, g in x[reg_mask].groupby('season'):
        X = g[cols].copy(); X['fo60'] = np.log1p(X['fo60']) if 'fo60' in X else None
        X = X.dropna(axis=1, how='all')
        lo, hi = X.quantile(.01), X.quantile(.99)
        c = X.clip(lo, hi, axis=1)
        st[s] = (lo, hi, c.mean(), c.std(ddof=0))
    return st

def zscore(x, cols, st):
    out = []
    for s, g in x.groupby('season'):
        lo, hi, mu, sd = st[s]
        X = g[cols].copy()
        if 'fo60' in X: X['fo60'] = np.log1p(X['fo60'])
        X = X.clip(lo[cols], hi[cols], axis=1)
        out.append((X - mu[cols]) / sd[cols])
    return pd.concat(out).loc[x.index]

def shrink_rates(x, n0_hours=3.0):
    x = x.copy(); h = (x.toi_5v5 / 60).clip(lower=0.01)
    w = h / (h + n0_hours)
    for c in LOWRATE:
        if c in x:
            mu = x.groupby(['season', 'grp'])[c].transform(lambda v: v[x.loc[v.index, 'toi_5v5'] >= np.where(x.loc[v.index, 'season'] == 20262027, 160, 400)].mean())
            x[c] = x[c].fillna(mu) * w + mu * (1 - w)
    return x

def name_clusters(cent, grp):
    """cent: DataFrame (k x cols) of centroid z-scores -> {cluster: name}, rule-based so the labels follow the profile"""
    names = {}; left = set(cent.index)
    def take(label, score):
        c = score[list(left)].idxmax(); names[c] = label; left.discard(c)
    if grp == 'F':
        take('4th-line grinder', cent['hits60'])
        take('Star scorer', cent['att60'] + cent['pts60'] - 0.5 * cent['slot'])
        take('Two-way forward', cent['fo60'] + cent['pp_gp'] - 0.0 * cent['slot'])
        take('Defensive checker', cent['pk_gp'] - cent['oz_start'] + cent['fo60'] * 0.5)
        take('Slot scorer', cent['close_sh'] + cent['ixg60'])
        for c in list(left): names[c] = 'Perimeter depth forward'
    else:
        take('Physical stay-at-home', cent['hits60'])
        take('Offensive star D', cent['pts60'] + cent['pp_gp'] + cent['att60'])
        take('Shutdown D', cent['blocks60'] + cent['pk_gp'] - cent['pp_gp'])
        take('Puck-moving 2nd pair', cent['pp_gp'] + cent['oz_start'])
        for c in list(left): names[c] = 'Two-way workhorse'
    return names

def fit_group(x, grp, k=None, seed=1):
    g = x[x.grp == grp].copy()
    cols = COLS[grp]; k = k or K[grp]
    reg = (g.toi_5v5 >= 400) & (g.season < 20262027) | ((g.toi_5v5 >= 150) & (g.season == 20262027))
    st = season_stats(g, cols, reg)
    gs = shrink_rates(g)
    Z = zscore(gs, cols, st).fillna(0.0)
    km = KMeans(k, n_init=40, random_state=seed).fit(Z[reg & (g.season < 20262027)].values)
    cent = pd.DataFrame(km.cluster_centers_, columns=cols)
    nm = name_clusters(cent, grp)
    g['cl'] = km.predict(Z.values); g['arch'] = g['cl'].map(nm)
    d = ((Z.values[:, None, :] - km.cluster_centers_[None]) ** 2).sum(-1)
    g['arch_dist'] = d.min(1)
    return g, cent.rename(index=nm), nm, km, st, reg

if __name__ == '__main__':
    x = pd.read_parquet(str(WORK / 'feat/ps_all.parquet'))
    out = []
    for grp in ('F', 'D'):
        g, cent, nm, km, st, reg = fit_group(x, grp)
        print(grp, nm); out.append(g)
    ps = pd.concat(out); ps.to_parquet(str(WORK / 'feat/ps_arch.parquet'))
    print(ps.groupby(['grp', 'arch']).size())
