"""Second round, judged against data/awards/PASSMARK.md: tougher simple rules, projecting the season from December,
calibration of the stated chances, and whether our own metrics add anything. Run from the repo root."""
import os
import numpy as np, pandas as pd
from scipy.optimize import minimize, minimize_scalar
import backtest as b

AWARDS = ["hart", "norris", "vezina", "calder", "selke"]
HOLD = {"hart": "nikita kucherov", "norris": "zach werenski", "vezina": "andrei vasilevskiy", "calder": "matthew schaefer", "selke": "nick suzuki"}
LAM, K = 1.0, 25   # ridge; games of last season mixed into a December pace
SHORT = (2013, 2021)   # no games by Dec 1
full, dec = b.load("full"), b.load("dec1")

def tough_rule(a, c):
    skater = c.positionCode.notna() if "positionCode" in c else None
    if a in ("hart", "norris"):
        return np.where(skater & (c.playoff == 1), c.points.fillna(-1), -1)
    if a == "vezina":
        return (b.z(c.wins) + b.z(c.gsaa)).values
    if a == "calder":
        return np.where(skater, (c.points + c.goals).fillna(-1), -1)
    return (b.z(c.plusMinus) + b.z(c.sh)).values

def project(year):
    """December stats turned into a full-season estimate: pace to date mixed with last season's, over the games left."""
    out = []
    n_games = full[2][full[2].year == year].gamesPlayed.max()
    td = dec[2][dec[2].year == year].set_index("team"); tp = full[2][full[2].year == year - 1].set_index("team")
    tgp = td.gamesPlayed
    for i, counts, pergame in ((0, ["goals", "assists", "points", "plusMinus"], ["timeOnIcePerGame", "shTimeOnIcePerGame", "ppTimeOnIcePerGame"]),
                               (1, ["wins", "shutouts", "gamesStarted", "saves", "shotsAgainst"], ["goalsAgainstAverage"])):
        d = dec[i][dec[i].year == year].copy()
        p = full[i][full[i].year == year - 1].drop_duplicates("playerId").set_index("playerId")
        gp = d.gamesPlayed.astype(float)
        team_gp = d.team.map(tgp).fillna(tgp.median())
        left = (n_games - team_gp).clip(lower=0) * (gp / team_gp).clip(upper=1)
        for col in counts:
            if col == "plusMinus":
                prior = pd.Series(0.0, index=d.index)
            else:
                rate = p[col] / p.gamesPlayed
                prior = d.playerId.map(rate).fillna(rate.median())
            d[col] = d[col] + (d[col] + K * prior) / (gp + K) * left
        for col in pergame:
            prior = d.playerId.map(p[col]).fillna(p[col].median())
            d[col] = (d[col].fillna(prior) * gp + K * prior) / (gp + K)
        d["gamesPlayed"] = gp + left
        if i == 0:
            prior = d.playerId.map(p.faceoffWinPct).fillna(0.5)
            d["faceoffWinPct"] = (d.faceoffWinPct.fillna(prior) * gp + K * prior) / (gp + K)
        else:
            lg = p.saves.sum() / p.shotsAgainst.sum()
            seen = dec[1][dec[1].year == year]
            d["savePct"] = (seen.saves.values + 800 * lg) / (seen.shotsAgainst.values + 800)
        out.append(d)
    t = td.reset_index()
    prior = t.team.map(tp.pointPct).fillna(0.5)
    t["pointPct"] = (t.pointPct * t.gamesPlayed + K * prior) / (t.gamesPlayed + K)
    t["gamesPlayed"] = n_games
    return out[0], out[1], t

PROJ = {y: project(y) for y in b.YEARS + [2026] if y not in SHORT}

def season(a, year, data):
    got = b.candidates(a, year, *data)
    if got is None or not len(got[0]):
        return None
    c, X, base = got
    if year == 2026:
        hit = np.flatnonzero(c.key.values == HOLD[a]); win = int(hit[0]) if len(hit) else None
        y = np.zeros(len(c))
        if win is not None:
            y[win] = 1
    else:
        y, win, _ = b.target(a, year, c); y = y / y.sum()
    key = HOLD[a] if year == 2026 else b.voting[(b.voting.award == a) & (b.voting.year == year) & (b.voting["rank"] == 1)].key.iloc[0]
    hit = np.flatnonzero(c.key.values == key)
    win = win if win is not None else (int(hit[0]) if len(hit) else None)
    return dict(c=c, X=X.values, y=y, win=win, base=base, tough=tough_rule(a, c))

def score(s, p, rule=None):
    order = list(np.argsort(-(p if rule is None else rule), kind="stable"))
    w = s["win"]
    return dict(first=int(w is not None and order[0] == w), top3=int(w in order[:3]), top5=int(w in order[:5]),
                p=float(p[w]) if w is not None else 0.0, mine=float(p[order[0]]))

FULL = {a: {y: season(a, y, full) for y in b.YEARS + [2026]} for a in AWARDS}
DEC = {a: {y: season(a, y, dec) for y in PROJ} for a in AWARDS}
PRJ = {a: {y: season(a, y, PROJ[y]) for y in PROJ} for a in AWARDS}

def base_w(a, year):
    return b.fit([(FULL[a][y]["X"], FULL[a][y]["y"]) for y in b.YEARS if y != year], LAM)

rows = []
for a in AWARDS:
    for y in b.YEARS + [2026]:
        w = base_w(a, y)
        for when, store in (("full", FULL), ("dec", DEC), ("proj", PRJ)):
            s = store[a].get(y)
            if s is None:
                continue
            p = b.softmax(s["X"] @ w)
            rows.append(dict(award=a, year=y, when=when, how="model", **score(s, p)))
            for how in ("base", "tough"):
                rows.append(dict(award=a, year=y, when=when, how=how, **score(s, p, np.asarray(s[how], float))))
res = pd.DataFrame(rows)
voted = res[res.year <= 2025]

print("=== 1. Full season, 16 seasons: winners picked (top 3)")
for a in AWARDS:
    g = voted[(voted.award == a) & (voted.when == "full")].groupby("how")[["first", "top3"]].sum()
    print(f"{a:7s} " + "  ".join(f"{h} {g.loc[h, 'first']} ({g.loc[h, 'top3']})" for h in ("model", "base", "tough")))

print("=== 3. December, 14 seasons: winners picked (top 5)")
for a in AWARDS + ["all"]:
    d = voted[voted.when.isin(["dec", "proj"]) & ((voted.award == a) | (a == "all"))]
    g = d.groupby(["when", "how"])[["first", "top5"]].sum()
    print(f"{a:7s} " + "  ".join(f"{w}-{h} {g.loc[(w, h), 'first']} ({g.loc[(w, h), 'top5']})" for w, h in (("dec", "model"), ("proj", "model"), ("dec", "base"), ("dec", "tough"), ("proj", "base"), ("proj", "tough"))))
print("mean chance on winner, December: raw", round(voted[(voted.when == "dec") & (voted.how == "model")].p.mean(), 3), "projected", round(voted[(voted.when == "proj") & (voted.how == "model")].p.mean(), 3))

def buckets(d):
    for lo, hi in ((0, .4), (.4, .7), (.7, 1.01)):
        x = d[(d.mine >= lo) & (d.mine < hi)]
        if len(x):
            print(f"   claimed {lo:.0%}-{min(hi, 1):.0%}: n={len(x)} mean claimed {x.mine.mean():.0%} right {x['first'].mean():.0%}")
print("=== 4. Calibration (all awards)")
for when in ("full", "dec", "proj"):
    print(when); buckets(voted[(voted.when == when) & (voted.how == "model")])

# a second try at calibration: one stretch factor per award, learned on the other seasons only
for when, store in (("full", FULL), ("proj", PRJ)):
    adj = []
    for a in AWARDS:
        years = [y for y in b.YEARS if store[a].get(y) is not None]
        logits = {y: store[a][y]["X"] @ base_w(a, y) for y in years}
        for y in years:
            def loss(t):
                return -sum(store[a][k]["y"] @ np.log(b.softmax(logits[k] * t) + 1e-300) for k in years if k != y)
            t = minimize_scalar(loss, bounds=(0.05, 5), method="bounded").x
            adj.append(score(store[a][y], b.softmax(logits[y] * t)))
    print(when, "stretched"); buckets(pd.DataFrame(adj))

if os.path.exists(b.D + "our_metrics.csv"):
    om = pd.read_csv(b.D + "our_metrics.csv")
    om["year"] = om.season % 10000
    om["xgf_pct"] = om.oi_xgf / (om.oi_xgf + om.oi_xga)
    FEATS = dict(hart=["ixg", "ev_net", "xgf_pct", "gsax"], norris=["ixg", "ev_net", "xgf_pct", "pp"], vezina=["gsax"],
                 calder=["ixg", "ev_net", "xgf_pct", "gsax"], selke=["ev_def", "pk", "xgf_pct"])

    def mfeats(a, year, part, s):
        m = om[(om.year == year) & (om.part == part)].set_index("player_id")
        c = s["c"]
        goalie = c.positionCode.isna() if a in ("hart", "calder") else pd.Series(a == "vezina", index=c.index)
        out = []
        for f in FEATS[a]:
            mask = goalie if f == "gsax" else ~goalie
            v = pd.Series(0.0, index=c.index)
            v[mask] = b.z(c.playerId[mask].map(m[f])).values
            out.append(v.values)
        return np.column_stack(out)

    def fit_offset(data, lam):
        def loss(v):
            f, g = lam * v @ v, 2 * lam * v
            for off, M, y in data:
                p = b.softmax(off + M @ v)
                f -= y @ np.log(p + 1e-300); g += M.T @ (p - y)
            return f, g
        return minimize(loss, np.zeros(data[0][1].shape[1]), jac=True, method="L-BFGS-B").x

    MY = [2022, 2023, 2024, 2025, 2026]
    rows = []
    for a in AWARDS:
        for y in MY:
            w = base_w(a, y)
            v = fit_offset([(FULL[a][k]["X"] @ w, mfeats(a, k, "full", FULL[a][k]), FULL[a][k]["y"]) for k in MY if k != y], LAM)
            for when, store, part in (("full", FULL, "full"), ("dec", DEC, "dec1"), ("proj", PRJ, "dec1")):
                s = store[a][y]
                u = s["X"] @ w
                rows.append(dict(award=a, year=y, when=when, how="without", **score(s, b.softmax(u))))
                rows.append(dict(award=a, year=y, when=when, how="with", **score(s, b.softmax(u + mfeats(a, y, part, s) @ v))))
        print(a, "weights on our metrics (all 5 seasons):", dict(zip(FEATS[a], fit_offset([(FULL[a][k]["X"] @ base_w(a, None), mfeats(a, k, "full", FULL[a][k]), FULL[a][k]["y"]) for k in MY], LAM).round(2))))
    r = pd.DataFrame(rows)
    print("=== 2. Our metrics, 2021-22 to 2025-26: winners picked of 5 per award, mean chance on winner")
    for a in AWARDS + ["all"]:
        g = r[(r.award == a) | (a == "all")].groupby(["when", "how"]).agg(first=("first", "sum"), top3=("top3", "sum"), p=("p", "mean"))
        print(f"{a:7s} " + " | ".join(f"{w}: without {g.loc[(w, 'without'), 'first']:.0f} {g.loc[(w, 'without'), 'p']:.2f} with {g.loc[(w, 'with'), 'first']:.0f} {g.loc[(w, 'with'), 'p']:.2f}" for w in ("full", "dec", "proj")))
