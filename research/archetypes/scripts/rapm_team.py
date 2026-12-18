"""RAPM with and without a team-season term (research; does not touch src). Run from the repo root."""
import os, sys, gzip, json, glob, pickle, time
sys.path.insert(0, 'src')
import numpy as np, pandas as pd, scipy.sparse as sp
from nhl_elo.xg import rapm as R
from nhl_elo.xg import player as PL
from nhl_elo.xg.player import SHIFTS_DIR
PL.html_shift_rows = lambda gid, client=None: []   # nhl.com is not reachable from this workspace; games with an empty chart are skipped
RAW = '/home/claude/work/raw'; XG = '/home/claude/work/xg/shots_xg.parquet'; OUT = '/home/claude/work/feat'
SEASONS = [20242025, 20252026, 20262027]

def link_shifts():
    SHIFTS_DIR.mkdir(parents=True, exist_ok=True); n = 0
    for f in glob.glob(f'{RAW}/sh/*.json.gz'):
        dst = SHIFTS_DIR / os.path.basename(f)
        if not dst.exists(): os.symlink(f, dst); n += 1
    print('linked shifts', n, flush=True)

def event_times():
    rows = []
    for f in glob.glob(f'{RAW}/pbp/*.json.gz'):
        gid = int(os.path.basename(f).split('.')[0])
        if gid // 1000000 < 2024: continue
        try: d = json.load(gzip.open(f))
        except Exception: continue
        for p in d.get('plays', []):
            m, s = p.get('timeInPeriod', '00:00').split(':')
            rows.append((gid, p.get('eventId'), (p['periodDescriptor']['number'] - 1) * 1200 + int(m) * 60 + int(s)))
    return pd.DataFrame(rows, columns=['game_id', 'event_id', 't'])

def stints():
    p = f'{OUT}/rapm_rows.pkl'
    if os.path.exists(p): return pickle.load(open(p, 'rb'))
    link_shifts(); t0 = time.time()
    s = pd.read_parquet(XG); s = s[s.season.isin(SEASONS) & (s.state == 'EV')]
    s = s.merge(event_times(), on=['game_id', 'event_id'], how='left').dropna(subset=['t'])
    print('shots', len(s), flush=True)
    rows = []
    for se in SEASONS:
        st = R.season_stints(se, s, strengths=R.EV); r = R.design_rows(st); rows.append(r)
        print(se, len(r), round(time.time() - t0), 's', flush=True)
    rows = pd.concat(rows, ignore_index=True); pickle.dump(rows, open(p, 'wb')); return rows

def build(rows, players, teams):
    X = R.build_x(rows, players); n = len(rows); T = len(teams)
    ti = {t: i for i, t in enumerate(teams)}
    o = rows['off_team'].map(ti).to_numpy(); d = rows['def_team'].map(ti).to_numpy()
    Xt = sp.csr_matrix((np.ones(2 * n), (np.r_[np.arange(n), np.arange(n)], np.r_[o, T + d])), shape=(n, 2 * T))
    return sp.hstack([X, Xt]).tocsr()

def fit(rows, lam, lam_team=None, prior=None):
    players = R.player_index(rows); teams = sorted(set(rows['off_team']) | set(rows['def_team']))
    P, T, k0 = len(players), len(teams), 1 + len(R.CONTEXT)
    X = R.build_x(rows, players) if lam_team is None else build(rows, players, teams)
    w = rows['w'].to_numpy(); y = rows['y'].to_numpy()
    b0 = np.zeros(X.shape[1])
    if prior:
        for i, p in enumerate(players):
            if p in prior: b0[k0 + i], b0[k0 + P + i] = prior[p]
    pen = np.r_[np.full(k0, 1e-6), np.full(2 * P, lam)] if lam_team is None else np.r_[np.full(k0, 1e-6), np.full(2 * P, lam), np.full(2 * T, lam_team)]
    XtW = X.T.multiply(w).tocsr(); A = (XtW @ X).toarray(); A[np.diag_indices_from(A)] += pen
    beta = np.linalg.solve(A, XtW @ y + pen * b0)
    return dict(beta=beta, players=players, teams=teams, k0=k0, P=P, T=T, X=X, lam_team=lam_team)

def pred_rows(f, rows):
    X = R.build_x(rows, f['players']) if f['lam_team'] is None else build(rows, f['players'], f['teams'])
    return X @ f['beta']

def prior_of(f, shrink):
    k0, P, b = f['k0'], f['P'], f['beta']
    return {p: (shrink * b[k0 + i], shrink * b[k0 + P + i]) for i, p in enumerate(f['players'])}

def ratings(f):
    k0, P, b = f['k0'], f['P'], f['beta']
    r = pd.DataFrame({'player_id': f['players'], 'off': b[k0:k0 + P], 'def': -b[k0 + P:k0 + 2 * P]})
    r['net'] = r['off'] + r['def']; return r

if __name__ == '__main__':
    rows = stints(); print(rows.columns.tolist())
    tm = pd.read_csv('data/teams.csv').set_index('team_id')['tricode']
    out = {}
    for name, lt in [('base', None), ('team2k', 2000.0), ('team20k', 20000.0)]:
        prior, fits = None, {}
        for s in SEASONS:
            r = rows[rows.season == s]
            fits[s] = fit(r, R.LAMBDA_FIRST if prior is None else R.LAMBDA_PRIOR, lt, prior)
            prior = prior_of(fits[s], R.PRIOR_SHRINK)
            print(name, s, 'done', flush=True)
        out[name] = fits
    pickle.dump({k: {s: {kk: vv for kk, vv in f.items() if kk != 'X'} for s, f in v.items()} for k, v in out.items()}, open(f'{OUT}/rapm_fits.pkl', 'wb'))
    # 5-fold game CV for the last full season, same folds for all variants
    s = 20252026; r = rows[rows.season == s].reset_index(drop=True)
    games = r.game_id.unique(); rng = np.random.default_rng(0); fold = dict(zip(games, rng.integers(0, 5, len(games))))
    fo = r.game_id.map(fold).to_numpy()
    prior0 = prior_of(fit(rows[rows.season == 20242025], R.LAMBDA_FIRST), R.PRIOR_SHRINK)
    for name, lt in [('base', None), ('team2k', 2000.0), ('team20k', 20000.0), ('team100k', 100000.0)]:
        err = []; wsum = 0
        for k in range(5):
            tr, te = r[fo != k], r[fo == k]
            f = fit(tr, R.LAMBDA_PRIOR, lt, prior0)
            p = pred_rows(f, te); err.append(np.sum(te.w * (te.y - p) ** 2)); wsum += te.w.sum()
        print('CV wMSE', name, round(sum(err) / wsum, 3), flush=True)
