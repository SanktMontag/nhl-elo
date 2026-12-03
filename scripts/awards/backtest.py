"""Can we predict award voting better than a simple rule? Conditional logit on vote shares among each season's candidates,
leaving one season out. Seasons 2009-10 to 2024-25 (year = season end). Run from the repo root."""
import re, sys, unicodedata
import numpy as np, pandas as pd
from scipy.optimize import minimize

ROOT = __file__.rsplit("scripts", 1)[0] if "scripts" in __file__ else "./"
D = ROOT + "data/awards/"
rd = lambda n: pd.read_csv(D + n + ".csv")
voting = rd("voting")
teams = pd.read_csv(ROOT + "data/teams.csv")
code_of_id = dict(zip(teams.team_id, teams.tricode))
YEARS = list(range(2010, 2026))

def norm(s):
    s = unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[^a-z ]", "", s.replace("-", " "))
    return " ".join(s.split())

def load(part):
    sk = rd(f"skater_summary_{part}").merge(rd(f"skater_timeonice_{part}")[["playerId", "season", "shTimeOnIcePerGame", "ppTimeOnIcePerGame"]], on=["playerId", "season"], how="left")
    gk = rd(f"goalie_summary_{part}")
    tm = rd(f"team_summary_{part}")
    full_sk, full_gk = rd("skater_summary_full"), rd("goalie_summary_full")
    for df, full in ((sk, full_sk), (gk, full_gk)):
        if "teamAbbrevs" not in df:   # date-ranged reports have no team column: use the season's
            df["teamAbbrevs"] = df.merge(full[["playerId", "season", "teamAbbrevs"]], on=["playerId", "season"], how="left").teamAbbrevs.values
        df["year"] = df.season % 10000
        df["team"] = df.teamAbbrevs.fillna("").str.split(",").str[-1]
    tm["year"] = tm.season % 10000
    ids = tm.teamId if "teamId" in tm else None
    if ids is None:
        name_id = dict(zip(rd("team_summary_full").teamFullName, rd("team_summary_full").teamId))
        ids = tm.franchiseName.map(name_id)
    tm["team"] = ids.map(code_of_id)
    return sk, gk, tm

BIOS = rd("skater_bios_full").drop_duplicates("playerId").set_index("playerId").birthDate.to_dict()

def rookies():
    """(playerId, year) pairs that are rookies: under 26 on Sept 15 and little earlier NHL experience."""
    out = set()
    for part in (rd("skater_summary_full"), rd("goalie_summary_full")):
        for pid, g in part.assign(year=part.season % 10000).groupby("playerId"):
            gp = dict(zip(g.year, g.gamesPlayed))
            for y in gp:
                prior = [v for k, v in gp.items() if k < y]
                bd = BIOS.get(pid)
                if bd and str(bd) <= f"{y - 1 - 26}-09-15":
                    continue
                if any(v > 25 for v in prior) or sum(v >= 6 for v in prior) >= 2:
                    continue
                out.add((pid, y))
    return out

ROOK = rookies()

# vote share per award/year, keyed by normalised name, for reputation features
voting["key"] = voting.player.map(norm)
voting["share"] = voting.points / voting.groupby(["award", "year"]).points.transform("sum")

def reputation(award, year, key):
    v = voting[(voting.award == award) & (voting.key == key) & (voting.year < year)]
    recent = sum(r.share * {1: 1.0, 2: 0.5, 3: 0.25}.get(year - r.year, 0) for r in v.itertuples())
    return recent, float(((v["rank"] == 1)).sum())

def z(s):
    s = s.astype(float)
    return ((s - s.mean()) / (s.std() or 1)).fillna(0).clip(-4, 4)

def candidates(award, year, sk, gk, tm):
    t = tm[tm.year == year].set_index("team")
    s = sk[sk.year == year].copy(); g = gk[gk.year == year].copy()
    if not len(s) or not len(g):
        return None
    most = max(s.gamesPlayed.max(), 1)
    s = s[s.gamesPlayed >= 0.4 * most]
    g = g[g.gamesPlayed >= max(0.25 * most, 5)]
    lg_sv = (g.saves.sum() / g.shotsAgainst.sum())
    g["gsaa"] = (g.savePct - lg_sv) * g.shotsAgainst
    for df in (s, g):
        df["team_pct"] = df.team.map(t.pointPct)
        df["playoff"] = (df.team.map(t.pointPct.rank(ascending=False)) <= 16).astype(float)
    s["toi"] = s.timeOnIcePerGame / 60; s["sh"] = s.shTimeOnIcePerGame.fillna(0) / 60; s["pp"] = s.ppTimeOnIcePerGame.fillna(0) / 60
    s["name"] = s.skaterFullName; g["name"] = g.goalieFullName
    # how far a skater leads (or trails) the best other scorer on his team
    best = s.groupby("team").points.transform("max")
    second = s.groupby("team").points.transform(lambda x: x.nlargest(2).iloc[-1])
    s["lead"] = s.points - np.where(s.points == best, second, best)

    if award == "norris":
        c = s[s.positionCode == "D"].copy()
        X = dict(pts=z(c.points), pts_top=(c.points == c.points.max()).astype(float), goals=z(c.goals), toi=z(c.toi), pm=z(c.plusMinus), team=z(c.team_pct))
        base = z(c.points)
    elif award == "selke":
        c = s[s.positionCode != "D"].copy()
        X = dict(pts=z(c.points).clip(upper=1.5), sh=z(c.sh), toi=z(c.toi), pm=z(c.plusMinus), center=(c.positionCode == "C").astype(float),
                 fo=z(c.faceoffWinPct.where(c.positionCode == "C", 0.5)), team=z(c.team_pct))
        base = None
    elif award == "hart":
        c = pd.concat([s, g], ignore_index=True)
        isg = c.positionCode.isna()
        sz = lambda col: z(s[col])
        def sk_only(col):
            v = pd.Series(0.0, index=c.index); v[~isg] = sz(col).values; return v
        def g_only(col):
            v = pd.Series(0.0, index=c.index); v[isg] = z(g[col]).values; return v
        X = dict(pts=sk_only("points"), pts_top=((c.points == s.points.max()) & ~isg).astype(float), goals=sk_only("goals"), lead=sk_only("lead"),
                 d=(c.positionCode == "D").astype(float), goalie=isg.astype(float), g_wins=g_only("wins"), g_gsaa=g_only("gsaa"),
                 team=z(c.team_pct), playoff=c.playoff)
        base = c.points.where(~isg, -1)
    elif award == "vezina":
        c = g.copy()
        X = dict(wins=z(c.wins), gsaa=z(c.gsaa), sv=z(c.savePct.where(c.gamesStarted >= 0.3 * most, c.savePct.median())), starts=z(c.gamesStarted),
                 so=z(c.shutouts), gaa=-z(c.goalsAgainstAverage), team=z(c.team_pct))
        base = c.wins + c.savePct / 10
    elif award == "calder":
        rs = s[[(p, year) in ROOK for p in s.playerId]]
        rg = g[[(p, year) in ROOK for p in g.playerId]]
        c = pd.concat([rs, rg], ignore_index=True)
        isg = c.positionCode.isna()
        def part(df, col, mask):
            v = pd.Series(0.0, index=c.index); v[mask] = z(df[col]).values; return v
        X = dict(pts=part(rs, "points", ~isg), pts_top=((c.points == rs.points.max()) & ~isg).astype(float), goals=part(rs, "goals", ~isg),
                 toi=part(rs, "toi", ~isg), gp=z(c.gamesPlayed.where(~isg, c.gamesPlayed * 1.6)), d=(c.positionCode == "D").astype(float),
                 goalie=isg.astype(float), g_wins=part(rg, "wins", isg), g_gsaa=part(rg, "gsaa", isg))
        base = c.points.where(~isg, -1)
    c = c.reset_index(drop=True)
    c["key"] = c["name"].map(norm)
    if award != "calder":
        rep = [reputation(award, year, k) for k in c.key]
        X["recent_votes"] = np.array([r[0] for r in rep]) * 4
        X["past_wins"] = np.minimum([r[1] for r in rep], 3)
    X = pd.DataFrame({k: np.asarray(v, float) for k, v in X.items()})
    if award == "selke":
        base = pd.Series([reputation(award, year, k)[0] for k in c.key]) + c.plusMinus.values / 1e4
    return c, X, np.asarray(base, float)

def target(award, year, c):
    v = voting[(voting.award == award) & (voting.year == year)]
    y = np.zeros(len(c)); missing = []; winner = None
    for r in v.itertuples():
        idx = c.index[c.key == r.key]
        if not len(idx):   # nickname spellings: same last name and team
            last = r.key.split()[-1]
            idx = c.index[(c.key.str.split().str[-1] == last) & c.teamAbbrevs.fillna("").str.contains(r.team.split("/")[-1])]
        if not len(idx):
            missing.append((year, r.player, r.points)); continue
        i = idx[0]
        if len(idx) > 1:
            i = idx[int(np.argmax(c.loc[idx].gamesPlayed.values))]
        y[i] = r.share
        if r.rank == 1:
            winner = i
    return y, winner, missing

def fit(data, lam):
    k = data[0][0].shape[1]
    def loss(w):
        f, g = lam * w @ w, 2 * lam * w
        for X, y in data:
            u = X @ w; u -= u.max(); p = np.exp(u); p /= p.sum()
            f -= y @ np.log(p + 1e-300); g += X.T @ (p - y)
        return f, g
    return minimize(loss, np.zeros(k), jac=True, method="L-BFGS-B").x

def softmax(u):
    p = np.exp(u - u.max()); return p / p.sum()

def run(lam=0.5, verbose=False):
    full, dec = load("full"), load("dec1")
    out = {}
    for a in ["hart", "norris", "vezina", "calder", "selke"]:
        seas, missing = {}, []
        for yr in YEARS:
            c, X, base = candidates(a, yr, *full)
            y, win, miss = target(a, yr, c); missing += miss
            seas[yr] = (c, X.values, y / y.sum(), win, base, list(X.columns))
        res = []
        for yr in YEARS:
            w = fit([(s[1], s[2]) for k, s in seas.items() if k != yr], lam)
            c, X, y, win, base, cols = seas[yr]
            p = softmax(X @ w)
            order = list(np.argsort(-p))
            r = dict(year=yr, win=win is not None and order[0] == win, top3=win in order[:3], p=p[win] if win is not None else 0.0,
                     base=win == int(np.argmax(base)), base3=win in list(np.argsort(-base))[:3], pick=c["name"][order[0]], actual=c["name"][win] if win is not None else "?")
            d = candidates(a, yr, *dec)
            if d is not None and len(d[0]):
                dc, dX, dbase = d
                dorder = list(np.argsort(-softmax(dX.values @ w)))
                k = c["key"][win] if win is not None else None
                hit = [i for i in range(len(dc)) if dc.key[i] == k]
                if yr not in (2013, 2021):      # no games by Dec 1 in those seasons
                    r.update(dec_win=bool(hit and dorder[0] == hit[0]), dec_top5=bool(hit and hit[0] in dorder[:5]),
                             dec_base=bool(hit and int(np.argmax(dbase)) == hit[0]))
            res.append(r)
        res = pd.DataFrame(res)
        w_all = fit([(s[1], s[2]) for s in seas.values()], lam)
        out[a] = (res, dict(zip(seas[YEARS[0]][5], w_all.round(2))), missing)
    return out

if __name__ == "__main__":
    for lam in (0.2, 1.0, 3.0):
        print(f"\n=== lambda {lam}")
        for a, (res, w, missing) in run(lam).items():
            d = res.dropna(subset=["dec_win"]) if "dec_win" in res else res.iloc[0:0]
            print(f"{a:7s} model {int(res.win.sum())}/{len(res)} (winner in top 3: {int(res.top3.sum())})  simple rule {int(res.base.sum())} (top 3: {int(res.base3.sum())})"
                  f"  mean chance on winner {res.p.mean():.2f}  median {res.p.median():.2f} | Dec 1: model {int(d.dec_win.astype(int).sum())}/{len(d)} (top 5: {int(d.dec_top5.sum())}) rule {int(d.dec_base.sum())}")
            if lam == 1.0:
                print("   weights", {k: float(v) for k, v in w.items()})
                print("   misses ", [(r.year, f"{r.pick} (was {r.actual})") for r in res.itertuples() if not r.win])
                print("   not in candidate pool", [m for m in missing if m[2] > 0][:8], len(missing))
