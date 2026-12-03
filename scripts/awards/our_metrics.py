"""Our numbers per player for 2021-22 to 2025-26, for the full season and as of Dec 1: ixG, goals saved above expected,
on-ice 5v5 xG and the adjusted (RAPM) ratings, with the site's own pipeline. Runs on GitHub from the nightly's API cache."""
import numpy as np, pandas as pd
from nhl_elo.xg import rapm as R, pipeline as P
from nhl_elo.xg.pbp import fetch_pbp, final_games
from nhl_elo.fetch import load_games

SEASONS = [20212022, 20222023, 20232024, 20242025, 20252026]
games = load_games()
current = int(games.season.max())
dates = games.set_index("game_id").date.astype(str)
print(fetch_pbp(final_games(P.FIRST_SHOT_SEASON - 5 * 10001), workers=3), flush=True)
reg = final_games(SEASONS[0]); reg = reg[(reg.game_type == 2) & reg.season.isin(SEASONS)]
print("games without a shift chart:", P.fetch_shifts(reg, 3), flush=True)

out, prev_ev, prev_pp = [], None, None
for s in SEASONS:
    u = P.scored_shots(s, current)
    regids = set(reg[reg.season == s].game_id)
    u = u[u.game_id.isin(regids)]
    ev = R.design_rows(R.season_stints(s, u, strengths=R.EV))
    pp = R.design_rows(R.season_stints(s, u, strengths=R.PP), powerplay=True)
    print(s, "shots", len(u), "ev rows", len(ev), "pp rows", len(pp), "games with stints", ev.game_id.nunique(), "of", len(regids), flush=True)
    cutoff = f"{s // 10000}-12-01"
    for part, ids in (("full", regids), ("dec1", {g for g in regids if dates[g][:10] <= cutoff})):
        us, es, ps = u[u.game_id.isin(ids)], ev[ev.game_id.isin(ids)], pp[pp.game_id.isin(ids)]
        if not len(es):
            continue
        sk = us.groupby("shooter", observed=True).agg(ixg=("xg", "sum"), goals=("goal", "sum"))
        faced = us[(us.state != "EN") & us.goalie.notna()].groupby("goalie", observed=True).agg(xga_faced=("xg", "sum"), ga=("goal", "sum"))
        faced["gsax"] = faced.xga_faced - faced.ga
        on = {}
        for col, key in (("off", "oi_xgf"), ("def", "oi_xga")):
            x = pd.DataFrame({"p": es[col].map(list), "xg": es.xg}).explode("p").groupby("p").xg.sum()
            on[key] = x
        efit = R.fit_ridge(es, R.LAMBDA_FIRST if prev_ev is None else R.LAMBDA_PRIOR,
                           prior=None if prev_ev is None else R.as_prior(prev_ev, R.PRIOR_SHRINK))
        pfit = R.fit_ridge(ps, R.LAMBDA_PP, prior=None if prev_pp is None else R.as_prior(prev_pp, R.PRIOR_SHRINK_PP))
        er = R.ratings(efit).set_index("player_id")
        pr = R.ratings(pfit).set_index("player_id")
        t = pd.DataFrame(index=sorted(set(er.index) | set(int(i) for i in sk.index) | set(int(i) for i in faced.index)))
        for frame in (sk, faced.drop(columns="ga")):
            frame.index = frame.index.astype(int)
            t = t.join(frame)
        for k, v in on.items():
            v.index = v.index.astype(int); t[k] = v
        t["toi_5v5"] = er.toi_5v5; t["ev_off"] = er.off_xgf60; t["ev_def"] = er.def_xga60; t["ev_net"] = er.net_xg60
        t["pp"] = pr.off_xgf60; t["pk"] = pr.def_xga60
        t["season"], t["part"] = s, part
        out.append(t.rename_axis("player_id").reset_index())
        if part == "full":
            full_ev, full_pp = efit, pfit
    prev_ev, prev_pp = full_ev, full_pp

d = pd.concat(out, ignore_index=True).round(4)
d.to_csv("data/awards/our_metrics.csv", index=False)
print("rows", len(d))
