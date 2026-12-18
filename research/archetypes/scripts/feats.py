import numpy as np, pandas as pd
def rate(s, num, den='toi_5v5'): return s[num] / s[den] * 60
def shrink(x, n, prior, k): return (x + prior * k) / (n + k)

def forward_features(s):
    f = s[s.grp == 'F'].copy()
    f['toi5_gp'] = f.toi_5v5 / f.gp; f['pp_gp'] = f.toi_pp / f.gp; f['pk_gp'] = f.toi_pk / f.gp
    f['oz_start'] = f.zs_O / (f.zs_O + f.zs_D).clip(lower=1)
    fo = f.fo5_O + f.fo5_D + f.fo5_N
    f['fo60'] = fo / f.toi_5v5 * 60
    f['fo_n'] = f.fo; f['fo_pct'] = (f.fo_w + 0.5 * 50) / (f.fo + 50)  # shrunk toward 50%
    for nm, c in (('hits60', 'hits5'), ('blocks60', 'blocks5'), ('give60', 'give5'), ('take60', 'take5'), ('att60', 'att5'),
                  ('ixg60', 'ixg5'), ('g60', 'g5'), ('pts60', 'pts5'), ('hit_taken60', 'hits_taken5')):
        if c in f: f[nm] = f[c] / f.toi_5v5 * 60
    f['pen_taken60'] = (f.pen_min + f.pen_oth + f.fights) / f.toi * 60
    f['pen_drawn60'] = f.pen_drawn / f.toi * 60
    f['fights_gp'] = f.fights / f.gp
    f['dist'] = f.att_dist_sum / f.unb.clip(lower=1)
    f['close_sh'] = f.att_close / f.unb.clip(lower=1)
    f['a1_60'] = f.a1 / f.toi * 60
    f['shot_pct_unb'] = f.g / f.unb.clip(lower=1)
    # on-ice outcomes (kept out of clustering)
    f['cf_pct'] = f.cf / (f.cf + f.ca).clip(lower=1)
    if 'xgf' in f: f['xgf_pct'] = f.xgf / (f.xgf + f.xga).clip(lower=1e-9); f['xgf60'] = f.xgf / f.toi_5v5 * 60; f['xga60'] = f.xga / f.toi_5v5 * 60
    f['oi_hit_share'] = f.oi_hits_f / (f.oi_hits_f + f.oi_hits_a).clip(lower=1)
    return f

def build_ps(s, min_toi=0):
    """features for both groups from the aggregated player-season table"""
    f = forward_features(s.assign(grp='F')).assign(grp=s['grp'].values) if False else None
    x = s.copy()
    x['toi5_gp'] = x.toi_5v5 / x.gp; x['pp_gp'] = x.toi_pp / x.gp; x['pk_gp'] = x.toi_pk / x.gp
    x['oz_start'] = x.zs_O / (x.zs_O + x.zs_D).clip(lower=1)
    fo = x.fo5_O + x.fo5_D + x.fo5_N
    x['fo60'] = fo / x.toi_5v5.clip(lower=1) * 60
    x['fo_pct'] = (x.fo_w + 0.5 * 100) / (x.fo + 100)
    for nm, c in (('hits60', 'hits5'), ('blocks60', 'blocks5'), ('give60', 'give5'), ('take60', 'take5'), ('att60', 'att5'),
                  ('ixg60', 'ixg5'), ('g60', 'g5'), ('pts60', 'pts5'), ('hit_taken60', 'hits_taken5')):
        if c in x: x[nm] = x[c] / x.toi_5v5.clip(lower=1) * 60
    x['pen_taken60'] = (x.pen_min + x.pen_oth + x.fights) / x.toi.clip(lower=1) * 60
    x['pen_drawn60'] = x.pen_drawn / x.toi.clip(lower=1) * 60
    x['fights_gp'] = x.fights / x.gp
    x['dist'] = x.att_dist_sum / x.unb.clip(lower=1)
    x['close_sh'] = x.att_close / x.unb.clip(lower=1)
    x['a1_60'] = x.a1 / x.toi.clip(lower=1) * 60
    x['cf_pct'] = x.cf / (x.cf + x.ca).clip(lower=1)
    x['xgf_pct'] = x.xgf / (x.xgf + x.xga).clip(lower=1e-9)
    x['xgf60'] = x.xgf / x.toi_5v5.clip(lower=1) * 60; x['xga60'] = x.xga / x.toi_5v5.clip(lower=1) * 60
    # relative to team with him off the ice (5v5), the project's Rel xGF% idea
    off_xgf_pct = x.off_xgf / (x.off_xgf + x.off_xga).clip(lower=1e-9)
    x['rel_xgf_pct'] = x.xgf_pct - off_xgf_pct
    x['rel_cf_pct'] = x.cf_pct - x.off_cf / (x.off_cf + x.off_ca).clip(lower=1)
    x['oi_hit_share'] = x.oi_hits_f / (x.oi_hits_f + x.oi_hits_a).clip(lower=1)
    x['pp_xgf60'] = x.pp_xgf / x.toi_pp.clip(lower=1) * 60; x['pk_xga60'] = x.pk_xga / x.toi_pk.clip(lower=1) * 60
    # production quality: shrunk 5v5 points/60 (15 hours prior), z within season and group
    x['q_raw'] = np.nan
    for (sn, g), idx in x.groupby(['season', 'grp']).groups.items():
        sub = x.loc[idx]; reg = sub.toi_5v5 >= (120 if sn == 20262027 else 300)
        p0 = sub.loc[reg, 'pts5'].sum() / sub.loc[reg, 'toi_5v5'].sum() * 60
        r = (sub.pts5 + p0 * 15) / (sub.toi_5v5 / 60 + 15)
        mu, sd = r[reg].mean(), r[reg].std()
        x.loc[idx, 'q'] = (r - mu) / sd
    return x
