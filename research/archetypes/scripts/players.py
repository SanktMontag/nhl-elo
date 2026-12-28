import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from paths import WORK, REPO
import numpy as np, pandas as pd
FWD = ('C', 'L', 'R')
SUM_COLS = None

RINK_COLS = ['hits', 'hits5', 'hits_taken', 'hits_taken5', 'oi_hits_f', 'oi_hits_a', 'give', 'give5', 'give_d', 'give_o', 'give_n',
             'take', 'take5', 'take_d', 'take_o', 'take_n']
def rink_factors(d):
    """Scorer bias: per season and host, game totals in the host's own games vs the same team's road games (style cancels).
    Returns {col: DataFrame[season, host, f]}; f is 1.0 on average, shrunk toward 1."""
    g = pd.read_csv(str(REPO / 'data/games.csv'), usecols=['game_id', 'home_team_id', 'away_team_id'])
    g = g.set_index('game_id')
    tot = d.groupby('game_id')[['hits', 'give', 'take']].sum()
    tot = tot.join(g, how='left'); tot['season'] = (tot.index // 1000000) * 10000 + (tot.index // 1000000) + 1
    out = {}
    for c in ('hits', 'give', 'take'):
        rows = []
        for (s, h), x in tot.groupby(['season', 'home_team_id']):
            away = tot[(tot.season == s) & (tot.away_team_id == h)]
            if len(x) >= 10 and len(away) >= 10: rows.append((s, h, x[c].mean() / away[c].mean()))
        r = pd.DataFrame(rows, columns=['season', 'host', 'ratio'])
        r['ratio'] = r.groupby('season')['ratio'].transform(lambda v: v / v.mean())
        r['f'] = 1 + 0.85 * (r['ratio'] - 1)
        out[c] = r.set_index(['season', 'host'])['f']
    return out, tot['home_team_id']

def rink_adjust(d):
    f, host = rink_factors(d)
    d = d.copy(); d['host'] = d['game_id'].map(host); d['season'] = (d['game_id'] // 1000000) * 10000 + (d['game_id'] // 1000000) + 1
    for kind, cols in (('hits', ['hits', 'hits5', 'hits_taken', 'hits_taken5', 'oi_hits_f', 'oi_hits_a']), ('give', ['give', 'give5', 'give_d', 'give_o', 'give_n']), ('take', ['take', 'take5', 'take_d', 'take_o', 'take_n'])):
        idx = pd.MultiIndex.from_arrays([d['season'], d['host']])
        w = pd.Series(f[kind].reindex(idx).to_numpy(), index=d.index).fillna(1.0)
        for c in cols:
            if c in d: d[c] = d[c] / w
    return d, f

def load(path, adjust=True):
    d = pd.read_parquet(path)
    if adjust:
        d, _ = rink_adjust(d)
    d = d[d['pos'] != 'G'].copy()
    d['season'] = (d['game_id'] // 1000000) * 10000 + (d['game_id'] // 1000000) + 1
    d['grp'] = np.where(d['pos'].isin(FWD), 'F', 'D')
    # line slot: rank of 5v5 minutes among the team's forwards (1-12) or defencemen (1-6) in that game
    d = d[d['toi'] > 0]
    d['slot'] = d.groupby(['game_id', 'team', 'grp'])['toi_5v5'].rank(ascending=False, method='first')
    return d

def agg(d):
    num = [c for c in d.columns if c not in ('game_id', 'player_id', 'team', 'pos', 'season', 'grp', 'slot')]
    g = d.groupby(['season', 'player_id'])
    s = g[num].sum()
    s['gp'] = g.size()
    s['slot'] = g['slot'].mean()
    # main team / position by minutes
    t = d.sort_values('toi', ascending=False).drop_duplicates(['season', 'player_id']).set_index(['season', 'player_id'])
    pos_mode = d.groupby(['season', 'player_id'])['pos'].agg(lambda x: x.value_counts().index[0])
    teams = d.groupby(['season', 'player_id', 'team'])['toi'].sum().reset_index().sort_values('toi', ascending=False).drop_duplicates(['season', 'player_id']).set_index(['season', 'player_id'])['team']
    s['pos'] = pos_mode; s['team'] = teams; s['grp'] = np.where(s['pos'].isin(FWD), 'F', 'D')
    s['nteams'] = d.groupby(['season', 'player_id'])['team'].nunique()
    return s.reset_index()

def add_team_game_totals(d):
    """rel on-ice numbers need the team's 5v5 totals in each game (each event is on the ice for 5 skaters)."""
    d = d.copy()
    for c in ('xgf', 'xga', 'cf', 'ca', 'gf', 'ga'):
        if c in d:
            d['tm_' + c] = d.groupby(['game_id', 'team'])[c].transform('sum') / 5.0
    d['tm_toi5'] = d.groupby(['game_id', 'team'])['toi_5v5'].transform('sum') / 5.0
    for c in ('xgf', 'xga', 'cf', 'ca'):
        if c in d:
            d['off_' + c] = (d['tm_' + c] - d[c]).clip(lower=0)
    d['off_toi5'] = (d['tm_toi5'] - d['toi_5v5']).clip(lower=0)
    return d
