import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from paths import WORK, REPO
import os, sys, time, pathlib
os.chdir(REPO)
sys.path.insert(0, str(REPO / 'src'))
import pandas as pd
from nhl_elo.xg import model as M
from nhl_elo.xg.build import parse_all
from nhl_elo.xg.pbp import final_games, pbp_path
from nhl_elo.xg.players import add_handedness, fetch_players
from nhl_elo.xg.rink import adjust
FIRST = int(sys.argv[1]); TARGETS = [int(x) for x in sys.argv[2].split(',')]
t0 = time.time()
# link downloaded play-by-play into the repo cache layout (local only)
raw = pathlib.Path(str(WORK / 'raw/pbp')); n = 0
for f in raw.glob('*.json.gz'):
    gid = int(f.name.split('.')[0]); y = gid // 1000000
    dst = pbp_path(gid, y * 10000 + y + 1)
    if not dst.exists():
        dst.parent.mkdir(parents=True, exist_ok=True); os.symlink(f, dst); n += 1
print('linked', n, flush=True)
g = final_games(FIRST)
g = g[g['game_type'] == 2]
shots = parse_all(g, workers=2)
print('parsed shots', len(shots), round(time.time() - t0), 's', flush=True)
fetch_players(shots['shooter'].dropna().unique(), workers=3)
print('players fetched', round(time.time() - t0), 's', flush=True)
shots = adjust(add_handedness(shots))
u = M.rolling_xg(shots, seasons_to_score=TARGETS, with_baseline=False, progress=lambda s: print('scored', s, round(time.time() - t0), 's', flush=True))
u = u[u['season'].isin(TARGETS)].copy()
u['xg_flurry'] = M.flurry_adjust(u, 'xg')
out = u[['game_id', 'event_id', 'season', 'team', 'shooter', 'state', 'xg', 'xg_flurry', 'goal', 'event']]
os.makedirs(str(WORK / 'xg'), exist_ok=True)
out.to_parquet(sys.argv[3] if len(sys.argv) > 3 else str(WORK / 'xg/shots_xg.parquet'))
print('done', len(out), out['xg'].sum(), out['goal'].sum(), round(time.time() - t0), 's', flush=True)
