"""One command: rebuild data/player_roles.csv and data/team_zone_time.csv for the site from the research pipeline.

    python refresh_roles.py [--season 20262027] [--skip-fetch] [--skip-xg] [--skip-edge] [--write] [--allow-gaps]

Without --write it only reports what would change (a dry run). Steps, current season only:
  1 fetch new play-by-play and shift charts (fetch2.py), fill empty shift charts from the NHL HTML reports (fetch_html_shifts.py)
  2 check coverage: every final regular-season game has a shift chart (else stop, unless --allow-gaps)
  3 project xG for the season's shots (xg_run.py) and extract per player-game rows (run_extract.py); replace the season in rows_all
  4 rebuild player-season features (players.load -> add_team_game_totals -> agg -> feats.build_ps) and assign roles (stage2.fit_group;
    role centres are fit on seasons before 2026-27 only, so a refresh moves only current-season labels)
  5 re-pull NHL EDGE zone time for the season's regulars (edge_fetch.py, zone time only) and rebuild the team zone table
  6 write the two site files (regulars only: 400+ 5v5 minutes, 150+ in 2026-27) and print what changed

Layout it expects: WORK (default /home/claude/work) holding the scripts in this folder plus raw/, feat/, xg/; REPO (default the repo this
file sits in) a checkout of main with data/games.csv up to date (`git pull`). Absolute paths inside the older scripts still point at
/home/claude/..., so run it in that workspace until they are tidied. Nothing is committed; review the diff and open a PR.
"""
import argparse, glob, gzip, json, os, shutil, subprocess, sys, time
from pathlib import Path
import numpy as np, pandas as pd

HERE = Path(__file__).resolve().parent
REPO = Path(os.environ.get("ARCH_REPO", HERE.parents[2]))
WORK = Path(os.environ.get("ARCH_WORK", "/home/claude/work"))
# the site shows this group under another name (it is about shot volume, not how good a player is); the research files keep theirs
SITE_NAMES = {"Star scorer": "High-volume scorer"}
CURRENT = 20262027        # stage2.py hard-codes this season's thresholds and the centre-fit cutoff; update both for 2027-28
MIN_REG, MIN_REG_CUR = 400, 150

def sh(cmd, cwd=None, **kw):
    print("+", " ".join(map(str, cmd)), flush=True)
    env = {**os.environ, "PYTHONPATH": f"{REPO / 'src'}:{os.environ.get('PYTHONPATH', '')}"}   # the fetchers import nhl_elo
    r = subprocess.run(list(map(str, cmd)), cwd=cwd or WORK, env=env, **kw)
    if r.returncode: sys.exit(f"step failed ({r.returncode}): {cmd[1] if len(cmd) > 1 else cmd}")

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--season", type=int, default=CURRENT)
    ap.add_argument("--skip-fetch", action="store_true"); ap.add_argument("--skip-xg", action="store_true")
    ap.add_argument("--skip-edge", action="store_true"); ap.add_argument("--write", action="store_true")
    ap.add_argument("--allow-gaps", action="store_true")
    a = ap.parse_args(); S = a.season; t0 = time.time()
    if S != CURRENT: sys.exit(f"stage2.py has {CURRENT} hard-coded (thresholds, centre-fit cutoff); update it before refreshing {S}")
    for f in HERE.glob("*.py"):
        if not (WORK / f.name).exists(): shutil.copy(f, WORK / f.name)
    sys.path.insert(0, str(WORK))
    # 1 fetch
    if not a.skip_fetch:
        sh([sys.executable, "fetch2.py", f"pbp:{S};sh:{S}"])
        sh([sys.executable, WORK / "fetch_html_shifts.py", S], cwd=REPO)   # reads data/games.csv relative to the repo
    # 2 coverage
    g = pd.read_csv(REPO / "data" / "games.csv"); g = g[(g.game_type == 2) & (g.state == "final") & (g.season == S)]
    have_pbp = {int(Path(f).name.split(".")[0]) for f in glob.glob(f"{WORK}/raw/pbp/*.json.gz")}
    have_sh = set()
    for f in glob.glob(f"{WORK}/raw/sh/{S // 10000}*.json.gz"):
        try:
            d = json.load(gzip.open(f)); rows = d.get("data", d) if isinstance(d, dict) else d
            if rows: have_sh.add(int(Path(f).name.split(".")[0]))
        except Exception: pass
    ids = set(g.game_id); miss_p, miss_s = ids - have_pbp, ids - have_sh
    print(f"{len(ids)} final games: {len(ids) - len(miss_p)} with play-by-play, {len(ids) - len(miss_s)} with shifts", flush=True)
    if (miss_p or miss_s) and not a.allow_gaps:
        sys.exit(f"coverage gap: {len(miss_p)} games without play-by-play, {len(miss_s)} without shifts (first: {sorted(miss_s | miss_p)[:5]}). Retry, or pass --allow-gaps.")
    # 3 xG + rows
    cur_rows = WORK / "feat" / f"rows_{S}.parquet"
    if not a.skip_xg:
        first = (S // 10000 - 5) * 10000 + (S // 10000 - 5) + 1        # xG trains on the five prior seasons
        sh([sys.executable, "xg_run.py", str(first), str(S), WORK / "xg" / f"shots_{S}.parquet"])
        sh([sys.executable, "run_extract.py", str(S), WORK / "xg" / f"shots_{S}.parquet", cur_rows])
        old = pd.read_parquet(WORK / "feat" / "rows_all.parquet"); new = pd.read_parquet(cur_rows)
        keep = old[(old.game_id // 1000000) * 10000 + (old.game_id // 1000000) + 1 != S]
        shutil.copy(WORK / "feat" / "rows_all.parquet", WORK / "feat" / "rows_all.prev.parquet")
        pd.concat([keep, new], ignore_index=True).fillna(0).to_parquet(WORK / "feat" / "rows_all.parquet")
        print(f"rows_all: {len(keep)} old + {len(new)} new", flush=True)
    # 4 features and roles
    import players as P, feats as F, stage2 as S2
    d = P.add_team_game_totals(P.load(str(WORK / "feat" / "rows_all.parquet")))
    ps = F.build_ps(P.agg(d)); ps.to_parquet(WORK / "feat" / "ps_all.parquet")
    arch = []
    for grp in ("F", "D"):
        gdf, cent, nm, km, st, reg = S2.fit_group(ps, grp); arch.append(gdf)
    ps = pd.concat(arch); ps.to_parquet(WORK / "feat" / "ps_arch.parquet")
    # 5 EDGE zone time
    edge = WORK / "raw" / "edge"
    if not a.skip_edge:
        for f in glob.glob(f"{edge}/zt_{S}_*.json.gz"): os.remove(f)      # this season's numbers move every week
        regs = ps[(ps.season == S) & (ps.toi_5v5 >= MIN_REG_CUR)][["season", "player_id"]].drop_duplicates()
        regs.to_csv(WORK / "edge_pairs_refresh.csv", index=False)
        sh([sys.executable, "edge_fetch.py", WORK / "edge_pairs_refresh.csv", "zt"])
    tm = pd.read_csv(REPO / "data" / "teams.csv").set_index("team_id")["tricode"]
    ps["tri"] = ps.team.map(tm)
    reg_mask = ((ps.toi_5v5 >= MIN_REG) & (ps.season < CURRENT)) | ((ps.toi_5v5 >= MIN_REG_CUR) & (ps.season == CURRENT))
    rows = []
    for f in glob.glob(f"{edge}/zt_*.json.gz"):
        s, p = Path(f).name[3:-8].split("_")
        try: dd = json.load(gzip.open(f))
        except Exception: continue
        for z in dd.get("zoneTimeDetails", []):
            if z.get("strengthCode") == "es": rows.append((int(s), int(p), z["offensiveZonePctg"], z["neutralZonePctg"], z["defensiveZonePctg"]))
    e = pd.DataFrame(rows, columns=["season", "player_id", "oz", "nz", "dz"])
    m = ps[reg_mask].merge(e, on=["season", "player_id"])
    wm = lambda g, c: np.average(g[c], weights=g.toi_5v5)
    zone = m.groupby(["season", "tri"]).apply(lambda g: pd.Series({"oz": wm(g, "oz"), "nz": wm(g, "nz"), "dz": wm(g, "dz"), "cf": wm(g, "cf_pct")})).reset_index().round(4)
    zone = zone[zone.season >= 20232024].sort_values(["season", "tri"])
    # 6 export
    r = ps[reg_mask & (ps.season >= 20212022)].copy()
    roles = pd.DataFrame({"player_id": r.player_id, "season": r.season, "role": r.arch.replace(SITE_NAMES), "gp": r.gp, "team_tri": r.tri, "group": r.grp,
                          "toi5": (r.gp * r.toi5_gp).round(1)}).sort_values(["player_id", "season"])
    out = {"player_roles.csv": roles, "team_zone_time.csv": zone}
    for name, df in out.items():
        path = REPO / "data" / name; old = pd.read_csv(path) if path.exists() else None
        if old is None: print(f"{name}: new, {len(df)} rows"); 
        else:
            print(f"{name}: {len(old)} -> {len(df)} rows")
            if name == "player_roles.csv":
                k = old.merge(df, on=["player_id", "season"], suffixes=("_old", "_new"))
                cur = k[k.season == S]; chg = cur[cur.role_old != cur.role_new]
                print(f"  {S}: {len(cur)} players in both, {len(chg)} changed role ({len(chg) / max(len(cur), 1):.1%}); past seasons changed: {int((k[k.season != S].role_old != k[k.season != S].role_new).sum())}")
        if a.write: df.to_csv(path, index=False)
    print("written" if a.write else "dry run, nothing written (add --write)", f"in {time.time() - t0:.0f}s")

if __name__ == "__main__":
    main()
