import numpy as np, pandas as pd
from sklearn.preprocessing import StandardScaler
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score, adjusted_rand_score
from scipy.optimize import linear_sum_assignment

FWD_COLS = ['slot', 'pp_gp', 'pk_gp', 'oz_start', 'fo60', 'hits60', 'blocks60', 'give60', 'take60', 'att60', 'ixg60', 'pts60',
            'dist', 'close_sh', 'pen_drawn60', 'pen_taken60']
D_COLS = ['slot', 'pp_gp', 'pk_gp', 'oz_start', 'hits60', 'blocks60', 'give60', 'take60', 'att60', 'ixg60', 'pts60', 'dist',
          'pen_drawn60', 'pen_taken60']

def prep(f, cols, extra_log=('fo60',)):
    X = f[cols].copy()
    for c in extra_log:
        if c in X: X[c] = np.log1p(X[c])
    # clip within season, then z-score within season so league-wide drift does not matter
    out = []
    for s, x in X.groupby(f['season']):
        x = x.clip(x.quantile(.01), x.quantile(.99), axis=1)
        out.append((x - x.mean()) / x.std(ddof=0))
    return pd.concat(out).loc[f.index]

def fit(Z, k, seed=1):
    return KMeans(k, n_init=30, random_state=seed).fit(Z)

def match(a_centers, b_centers):
    d = ((a_centers[:, None, :] - b_centers[None, :, :]) ** 2).sum(-1)
    r, c = linear_sum_assignment(d)
    return dict(zip(c, r))  # b cluster -> a cluster

def stability(Z, k, seasons, n=8):
    """Split by season halves and by random halves: ARI between two independent fits, each labelling everyone."""
    rng = np.random.RandomState(0); aris = []
    idx = np.arange(len(Z))
    for i in range(n):
        m = rng.rand(len(Z)) < 0.5
        a = fit(Z[m], k, seed=i); b = fit(Z[~m], k, seed=100 + i)
        aris.append(adjusted_rand_score(a.predict(Z), b.predict(Z)))
    return float(np.mean(aris)), float(np.std(aris))
