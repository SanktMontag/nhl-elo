"""Forwards on a map where similar players sit close together (first two principal components of the 16 role measures),
and how the two example players rank among forwards. Writes build/roles.json and build/roles_compare.json for roles.py."""
import json
import numpy as np, pandas as pd
from facts import BUILD, ROOT, SEASON

COLS = "avg_line_slot pp_gp pk_gp oz_start fo60 hits60 blocks60 give60 take60 att60 ixg60 pts60 dist close_sh pen_drawn60 pen_taken60".split()
a = pd.read_csv(ROOT / "research/archetypes/output/player_archetypes.csv")
f = a[(a.season == int(SEASON)) & (a.pos != "D")].copy()
z = f[COLS].fillna(f[COLS].mean())
z = ((z - z.mean()) / z.std()).clip(-2.5, 2.5).values
v = np.linalg.svd(z - z.mean(0), full_matrices=False)[2][:2]
# a component's sign is arbitrary: keep power-play forwards on the left (roles.py flips x) and penalty killers on top
v = v * np.array([[-np.sign(v[0][COLS.index("pp_gp")])], [np.sign(v[1][COLS.index("pk_gp")])]])
p = z @ v.T
BUILD.mkdir(exist_ok=True)
json.dump([[n, g, float(x), float(y)] for n, g, (x, y) in zip(f.name, f.archetype, p)], open(BUILD / "roles.json", "w"))
rank = lambda n, c: int(100 * (f[c] < f.loc[f.name == n, c].iloc[0]).mean())
json.dump([[label, rank("Filip Forsberg", c), rank("Phillip Danault", c)] for label, c in (("Shot attempts", "att60"),
          ("Power-play use", "pp_gp"), ("Penalty-kill use", "pk_gp"), ("Offensive-zone starts", "oz_start"), ("Faceoffs taken", "fo60"))],
          open(BUILD / "roles_compare.json", "w"))
