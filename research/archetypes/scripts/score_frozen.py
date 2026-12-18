"""Score frozen_predictions_2026-27.csv on games played after 2026-12-17 (run from repo root after nightly updates).
Caveat: the model form (adding last season's shot-attempt share) was chosen after seeing partial 2026-27 results, so this is a
semi-out-of-sample test; the clean test is the 2027-28 season."""
import pandas as pd, numpy as np
g = pd.read_csv('output/xg/game_xg.csv'); gm = pd.read_csv('data/games.csv')[['game_id', 'date']]
tm = pd.read_csv('data/teams.csv').set_index('team_id')['tricode']
x = g[(g.season == 20262027) & (g.game_type == 2)].merge(gm, on='game_id'); x = x[x.date > '2026-12-17']; x['team'] = x.team.map(tm)
r = x.groupby('team').agg(games=('game_id', 'size'), xgd5=('fxgf_5v5', 'sum'), xga5=('fxga_5v5', 'sum'))
r['actual_xgd5_per_game'] = (r.xgd5 - r.xga5) / r.games
p = pd.read_csv('research/archetypes/output/frozen_predictions_2026-27.csv').set_index('team').join(r)
p = p.dropna(subset=['actual_xgd5_per_game'])
print(len(p), 'teams,', int(p.games.min()), '-', int(p.games.max()), 'games after the freeze')
print('corr predicted vs remaining-season xGD:', round(p.pred_xgd5_per_game.corr(p.actual_xgd5_per_game), 2),
      '| corr to-date xGD vs remaining:', round(p.to_date_xgd5_per_game.corr(p.actual_xgd5_per_game), 2))
print('RMSE predicted:', round(float(np.sqrt(((p.pred_xgd5_per_game - p.actual_xgd5_per_game) ** 2).mean())), 3),
      '| RMSE to-date carried forward:', round(float(np.sqrt(((p.to_date_xgd5_per_game - p.actual_xgd5_per_game) ** 2).mean())), 3))
