"""Deployment context (nhl_elo.xg.context): the decomposition adds up and linemate sums are right."""

import numpy as np
import pandas as pd

from nhl_elo.xg import context as C
from nhl_elo.xg import rapm as R


def _rows(n=4000, seed=1):
    rng = np.random.default_rng(seed)
    team_a, team_b = list(range(1, 13)), list(range(101, 113))
    talent = {p: rng.normal(0, 0.3) for p in team_a + team_b}
    out = []
    for i in range(n):
        a = tuple(sorted(rng.choice(team_a, 5, replace=False).tolist()))
        b = tuple(sorted(rng.choice(team_b, 5, replace=False).tolist()))
        zone = rng.choice(["O", "D", "N"])
        lead = int(rng.integers(-2, 3))
        w = float(rng.integers(10, 90))
        for off, dfn, home, z, ld, ot, dt in ((a, b, 1.0, zone, lead, 10, 20),
                                             (b, a, 0.0, {"O": "D", "D": "O", "N": "N"}[zone], -lead, 20, 10)):
            y = 2.5 + sum(talent[p] for p in off) - sum(talent[p] for p in dfn) / 2 + 0.2 * home \
                + 0.6 * (z == "O") - 0.4 * (z == "D") + rng.normal(0, 3)
            out.append(dict(game_id=i // 50, season=20262027, off=off, **{"def": dfn}, off_team=ot, def_team=dt,
                            home=home, trail2=float(ld <= -2), trail1=float(ld == -1), lead1=float(ld == 1),
                            lead2=float(ld >= 2), oz_start=float(z == "O"), dz_start=float(z == "D"),
                            xg=max(y, 0) * w / 3600, g=0, w=w))
    d = pd.DataFrame(out)
    d["y"] = d["xg"] * 3600 / d["w"]
    return d


def test_decomposition_adds_up_and_own_is_the_rating():
    rows = _rows()
    fit = R.fit_ridge(rows, 2000.0)
    ctx = C.player_context(rows, fit, {10: "AAA", 20: "BBB"})
    assert list(ctx.columns) == C.CONTEXT_COLS and set(ctx["team"]) == {"AAA", "BBB"}
    parts = ctx[["own", "teammates", "opponents", "zone", "score_home", "luck"]].sum(axis=1)
    assert np.allclose(parts, ctx["raw_net60"], atol=1e-9)
    assert np.allclose(ctx["raw_net60"], ctx["xgf60"] - ctx["xga60"])
    rt = R.ratings(fit).set_index("player_id")["net_xg60"]
    assert np.allclose(ctx.set_index("player_id")["own"], rt.reindex(ctx["player_id"]).to_numpy(), atol=1e-9)
    assert ctx["oz_pct"].between(0, 1).all() and ctx["toi_5v5"].gt(0).all()


def test_linemates_with_and_without():
    # player 1 plays two stints with 2 and one without; 2 is his top linemate
    def row(off, dfn, xg, w, ot=10, dt=20):
        return dict(game_id=1, season=1, off=off, **{"def": dfn}, off_team=ot, def_team=dt, home=1.0, trail2=0.0,
                    trail1=0.0, lead1=0.0, lead2=0.0, oz_start=0.0, dz_start=0.0, xg=xg, g=0, w=w)
    them = (101, 102, 103, 104, 105)
    rows = pd.DataFrame([
        row((1, 2, 3, 4, 5), them, 0.3, 600), row(them, (1, 2, 3, 4, 5), 0.1, 600, 20, 10),
        row((1, 2, 6, 7, 8), them, 0.2, 600), row(them, (1, 2, 6, 7, 8), 0.2, 600, 20, 10),
        row((1, 9, 11, 12, 13), them, 0.1, 600), row(them, (1, 9, 11, 12, 13), 0.3, 600, 20, 10),
    ])
    rows["y"] = rows["xg"] * 3600 / rows["w"]
    fit = R.fit_ridge(rows, 1e6)
    rec = C._records(rows, fit)
    lm = C.linemates(rec, {10: "AAA", 20: "BBB"}, top=1, min_minutes=1)
    m = lm[lm["player_id"] == 1].iloc[0]
    assert m["mate_id"] == 2 and m["team"] == "AAA"
    assert np.isclose(m["toi_with"], 20) and np.isclose(m["toi_without"], 10)
    assert np.isclose(m["xgf_with"], 0.5) and np.isclose(m["xga_with"], 0.3)
    assert np.isclose(m["xgf_without"], 0.1) and np.isclose(m["xga_without"], 0.3)


def test_export_reads_cached_stints(tmp_path, monkeypatch):
    import pickle
    from nhl_elo.xg import export as E

    rows = _rows(n=300)
    with open(tmp_path / "stints_20262027.pkl", "wb") as f:
        pickle.dump((rows, rows.iloc[0:0]), f)
    monkeypatch.setattr(E, "XG_CACHE", tmp_path)
    latest = {"ev_off_prior": pd.Series({1: 0.1, 101: -0.1}), "ev_def_prior": pd.Series({1: 0.05, 101: 0.0})}
    ctx, lm = E.player_context_tables({"latest": latest}, 20262027)
    assert list(ctx.columns) == C.CONTEXT_COLS and list(lm.columns) == C.LINEMATE_COLS
    assert len(ctx) == 24 and len(lm) > 0
    assert set(ctx["team"]) <= {"10", "20"} | set(pd.read_csv("data/teams.csv")["tricode"])


def _pos():
    # team A: players 1-4 defencemen, 5-12 forwards; team B: 101-104 defencemen, the rest forwards
    return {p: "D" for p in (1, 2, 3, 4, 101, 102, 103, 104)} | {p: "C" for p in list(range(5, 13)) + list(range(105, 113))}


def test_teammate_split_adds_up_and_matches_a_hand_calculation():
    rows = _rows()
    fit = R.fit_ridge(rows, 2000.0)
    pos = _pos()
    ctx = C.player_context(rows, fit, {10: "AAA", 20: "BBB"}, pos=pos)
    assert np.allclose(ctx["teammates_f"] + ctx["teammates_d"], ctx["teammates"], atol=1e-9)
    # the whole decomposition still adds up
    parts = ctx[["own", "teammates_f", "teammates_d", "opponents", "zone", "score_home", "luck"]].sum(axis=1)
    assert np.allclose(parts, ctx["raw_net60"], atol=1e-9)
    # without positions everyone is a forward: all the teammate effect is the forward part
    flat = C.player_context(rows, fit, {10: "AAA", 20: "BBB"})
    assert np.allclose(flat["teammates_d"], 0.0) and np.allclose(flat["teammates_f"], flat["teammates"])

    # hand calculation of qot_f / qot_d for one skater: average net rating of the forwards / defencemen on his side
    _, _, off, dfn = C._coefs(fit)
    net = {p: off.get(p, 0.0) - dfn.get(p, 0.0) for p in set(off) | set(dfn)}
    pid, tot = 5, {"F": [0.0, 0.0], "D": [0.0, 0.0]}      # [Σ w·net, Σ w·count]
    for _, r in rows[rows["off"].map(lambda t: pid in t)].iterrows():
        for m in r["off"]:
            if m != pid:
                g = tot[C.pos_group(pos[m])]
                g[0] += r["w"] * net[m]
                g[1] += r["w"]
    row = ctx[(ctx["player_id"] == pid) & (ctx["team"] == "AAA")].iloc[0]
    assert np.isclose(row["qot_f"], tot["F"][0] / tot["F"][1], atol=1e-9)
    assert np.isclose(row["qot_d"], tot["D"][0] / tot["D"][1], atol=1e-9)
    # a mix of the two (weighted by how many slots each filled) is the old overall figure
    nf, nd = tot["F"][1], tot["D"][1]
    assert np.isclose(row["qot"], (row["qot_f"] * nf + row["qot_d"] * nd) / (nf + nd), atol=1e-9)


def test_linemates_keep_forwards_and_defence_apart():
    rows = _rows()
    fit = R.fit_ridge(rows, 2000.0)
    pos = _pos()
    rec = C._records(rows, fit, pos)
    lm = C.linemates(rec, {10: "AAA", 20: "BBB"}, top=2, top_d=1, pos=pos, min_minutes=1)
    assert list(lm.columns) == C.LINEMATE_COLS
    for (_, _), g in lm.groupby(["player_id", "team"]):
        assert (g["mate_pos"] == "F").sum() <= 2 and (g["mate_pos"] == "D").sum() <= 1
    # every row's group matches the mate's position
    assert all(C.pos_group(pos[m]) == p for m, p in zip(lm["mate_id"], lm["mate_pos"]))
    # a forward gets forwards and a defenceman even when forwards share more time with him
    f5 = lm[lm["player_id"] == 5]
    assert set(f5["mate_pos"]) == {"F", "D"}


def test_context_counts_games_with_five_on_five_time():
    rows = _rows()
    fit = R.fit_ridge(rows, 2000.0)
    ctx = C.player_context(rows, fit, {10: "AAA", 20: "BBB"})
    assert "gp" in ctx.columns
    # player 1 is on team 10 only: games = distinct game ids among rows where he is in the offence list
    g = rows[rows["off"].map(lambda t: 1 in t)]["game_id"].nunique()
    assert int(ctx[(ctx.player_id == 1) & (ctx.team == "AAA")]["gp"].iloc[0]) == g
