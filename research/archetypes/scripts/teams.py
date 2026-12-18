import numpy as np, pandas as pd

def team_players(d):
    """one row per (season, team, player): his minutes for that team"""
    g = d.groupby(['season', 'team', 'player_id']).agg(toi5=('toi_5v5', 'sum'), toi=('toi', 'sum'), gp=('game_id', 'nunique'),
                                                        pp=('toi_pp', 'sum'), pk=('toi_pk', 'sum')).reset_index()
    return g

def team_features(tp, ps, arch_col='arch', q_col='q', ids=None):
    """tp: team_players, ps: player-season table with grp, arch, q. Returns one row per (season, team)."""
    x = tp.merge(ps[['season', 'player_id', 'grp', arch_col, q_col, 'pos']], on=['season', 'player_id'], how='inner')
    rows = []
    for (s, t), g in x.groupby(['season', 'team']):
        r = {'season': s, 'team': t}
        for grp, n in (('F', 12), ('D', 6)):
            h = g[g.grp == grp].sort_values('toi5', ascending=False)
            tot = h.toi5.sum()
            if tot <= 0 or len(h) < n // 2: continue
            for a, v in h.groupby(arch_col).toi5.sum().items(): r[f'{grp}_sh_{a}'] = v / tot
            top = h.head(n); w = top.toi5 / top.toi5.sum()
            r[f'{grp}_talent'] = float((top[q_col] * w).sum())
            r[f'{grp}_q_sd'] = float(top.head(9 if grp == 'F' else 6)[q_col].std())
            r[f'{grp}_top2'] = float(top.sort_values(q_col, ascending=False)[q_col].head(2).mean())
            half = n // 2
            r[f'{grp}_top_half'] = float(top.head(half)[q_col].mean()); r[f'{grp}_bot_half'] = float(top.iloc[half:][q_col].mean())
            r[f'{grp}_gap'] = r[f'{grp}_top_half'] - r[f'{grp}_bot_half']
            r[f'{grp}_top_minshare'] = float(top.head(half).toi5.sum() / top.toi5.sum())
            if grp == 'F':
                for j in range(4):
                    ln = top.iloc[3 * j:3 * j + 3]
                    r[f'F_L{j+1}'] = float(ln[q_col].mean())
            else:
                for j in range(3):
                    ln = top.iloc[2 * j:2 * j + 2]
                    r[f'D_P{j+1}'] = float(ln[q_col].mean())
        rows.append(r)
    return pd.DataFrame(rows)
