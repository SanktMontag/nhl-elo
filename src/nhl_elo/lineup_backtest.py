"""Phase 1 backtest: how much does the pregame lineup assumption matter? (research script, not part of the nightly)

The v2 model's 2025-26+ scores use each game's actual dressed lineup, known only after the game. The site's real pregame
predictions use each team's last-10-game average. This script re-scores 2025-26 and 2026-27 with the SAME ratings and the
SAME team-ELO chain (updated with the actual lineup, as the site does) and varies only the lineup used to predict:

  A  hindsight  the lineup that actually dressed (ceiling)
  B  last10     mean strength of the team's last 10 games (what the site predicts with today)
  C  last       last game's skaters and goalie, valued with tonight's ratings
  D  news       C minus players who will miss tonight and the next 2 games (an injury proxy), plus returnees and call-ups
  D+ blend      D with call-ups valued at replacement level blended by games played, w = gp / (gp + 20)
  X  nolineup   the model without any lineup term (reference)

Strength is rebuilt from output/players (game logs, ratings_history), mirroring xg/lineup.team_strength, because the NHL
cache that built output/xg/lineup_strength.csv isn't available outside the nightly; the script reports how closely A matches it.
Regular-season games only (the game logs have no playoffs). Run:  python -m nhl_elo.lineup_backtest
"""
from __future__ import annotations

import glob
import os
from collections import defaultdict

import numpy as np
import pandas as pd

from . import engine
from .config import DATA_DIR, OUTPUT_DIR, load_settings
from .engine import Game, load_games
from .methods import get_method
from .xg.lineup import EV_MIN, PP_MIN

PLAYERS = OUTPUT_DIR / "players"
WINDOW = pd.Timedelta(days=365)
REPLACEMENT_GP = 20
OUT_GAMES = 3          # a regular who misses tonight and the next 2 games counts as "out" (injury proxy)
REGULAR_OF_LAST = 6    # "regular" = dressed in at least 6 of the team's last 10 games


# ------------------------------------------------------------------ inputs

def load_logs() -> pd.DataFrame:
    L = pd.concat([pd.read_csv(f) for f in sorted(glob.glob(str(PLAYERS / "games_*_*.csv")))], ignore_index=True)
    L["date"] = pd.to_datetime(L["date"])
    return L


def load_snapshots() -> dict[pd.Timestamp, pd.DataFrame]:
    h = pd.read_csv(PLAYERS / "ratings_history.csv", parse_dates=["date"])
    return {d: g.set_index("player_id") for d, g in h.groupby("date")}


class Strength:
    """Team lineup strength in goals per game for any skater set and goalie, as of a date (mirrors lineup.team_strength)."""

    def __init__(self, logs: pd.DataFrame, snaps: dict, xga_pg: float):
        self.logs, self.snaps, self.xga = logs, snaps, xga_pg
        self.dates = sorted(snaps)
        self._use: dict = {}
        self.record = False
        self.unrated_q = None                 # None: unrated skaters count as average (0); q: value them at the bottom-q replacement level
        self._unr: list = []
        self.pool: dict = defaultdict(list)   # snapshot date -> per-skater contributions seen in real lineups

    def snap_date(self, date):
        i = np.searchsorted(np.array(self.dates, dtype="datetime64[ns]"), np.datetime64(date), side="right") - 1
        return self.dates[i] if i >= 0 else None

    def usage(self, d):
        if d not in self._use:
            w = self.logs[(self.logs["date"] < d) & (self.logs["date"] >= d - WINDOW) & (self.logs["pos"] != "G")]
            g = w.groupby("player_id")
            self._use[d] = {"u": g[["toi_5v5", "toi_pp", "toi_pk"]].mean(), "ixg": g["ixg"].sum() / g.size()}
        return self._use[d]

    def parts(self, skaters, goalie, date) -> dict[int, dict[str, float]]:
        """Per-skater contributions (goals/game) and the goalie's, as of `date`'s snapshot. Keyed by player id."""
        d = self.snap_date(date)
        if d is None:
            return {}
        S, U = self.snaps[d], self.usage(d)
        u = U["u"].reindex(skaters)
        ev = u["toi_5v5"].to_numpy(float)
        ev = np.where(np.isnan(ev), np.nanmedian(U["u"]["toi_5v5"]) if len(U["u"]) else 13.5, ev)
        pp = np.nan_to_num(u["toi_pp"].to_numpy(float))
        pk = np.nan_to_num(u["toi_pk"].to_numpy(float))
        if ev.sum() > 0:
            ev = ev * 5 * EV_MIN / ev.sum()
        if pp.sum() > 0:
            pp = pp * 5 * PP_MIN / pp.sum()
        if pk.sum() > 0:
            pk = pk * 4 * PP_MIN / pk.sum()
        out = {}
        self._unr = []
        for i, p in enumerate(skaters):
            r = S.loc[p] if p in S.index else None
            if r is None or pd.isna(r["ev_net"]):
                self._unr.append(p)
                if self.unrated_q is not None and self.pool.get(d):
                    out[p] = {"ev": _replacement(self, date, self.unrated_q), "pp": 0.0, "pk": 0.0, "fin": 0.0}
                    continue
            g = lambda c: 0.0 if r is None or pd.isna(r[c]) else float(r[c])   # noqa: E731
            fin = 1.0 if r is None or pd.isna(r["fin"]) else float(r["fin"])
            ixg = float(U["ixg"].get(p, 0.0))
            out[p] = {"ev": g("ev_net") * ev[i] / 60, "pp": g("pp") * pp[i] / 60, "pk": g("pk") * pk[i] / 60, "fin": (fin - 1) * ixg}
        return out

    def goalie(self, goalie, date) -> float:
        d = self.snap_date(date)
        if d is None or goalie is None or pd.isna(goalie):
            return 0.0
        S = self.snaps[d]
        q = 1.0 if goalie not in S.index or pd.isna(S.loc[goalie, "gk_q"]) else float(S.loc[goalie, "gk_q"])
        return (1 - q) * self.xga

    def total(self, skaters, goalie, date) -> float:
        pr = self.parts(skaters, goalie, date)
        if self.record and pr:
            self.pool[self.snap_date(date)].extend(sum(v.values()) for p, v in pr.items() if p not in self._unr)
        return sum(sum(v.values()) for v in pr.values()) + self.goalie(goalie, date)


# ------------------------------------------------------------------ lineups per team-game

def team_games(logs: pd.DataFrame, games: pd.DataFrame) -> pd.DataFrame:
    """One row per team-game with dressed skaters (tuple), starting goalie (most ice time), date, season, game_id."""
    sk = logs[logs["pos"] != "G"].groupby(["game_id", "team"])["player_id"].apply(lambda s: tuple(sorted(s)))
    gk = logs[(logs["pos"] == "G") & (logs["toi"] > 0)].sort_values("toi").groupby(["game_id", "team"])["player_id"].last()
    t = pd.concat([sk.rename("skaters"), gk.rename("goalie")], axis=1).reset_index()
    meta = games[["game_id", "date", "season", "away", "home"]]
    t = t.merge(meta, on="game_id")
    t["home_side"] = t["team"] == t["home"]
    t["opp"] = np.where(t["home_side"], t["away"], t["home"])
    return t.sort_values(["team", "date", "game_id"]).reset_index(drop=True)


def build_variants(T: pd.DataFrame, st: Strength, first_season: int) -> pd.DataFrame:
    """Add total strength for each variant to every team-game row of season >= first_season."""
    rows = []
    st.record = True
    for r in T.itertuples():
        st.total(r.skaters, r.goalie, r.date)
    st.record = False
    for team, g in T.groupby("team", sort=False):
        g = g.reset_index(drop=True)
        hist_totals: list[float] = []
        hist_sk: list[tuple] = []
        hist_gp = defaultdict(int)            # games dressed this season so far, by player
        miss = {}                              # player -> list of future dressed flags is built below from the full list
        dressed = [set(s) for s in g["skaters"]]
        season_seen = None
        for i, r in g.iterrows():
            date, tonight = r["date"], set(r["skaters"])
            if r["season"] != season_seen:
                season_seen, hist_gp = r["season"], defaultdict(int)
            a_total = st.total(r["skaters"], r["goalie"], date)
            row = {"game_id": r["game_id"], "team": team, "season": r["season"], "A": a_total}
            if r["season"] >= first_season and i >= 1:
                row["B"] = float(np.mean(hist_totals[-10:])) if hist_totals else np.nan
                last = set(hist_sk[-1])
                row["C"] = st.total(tuple(sorted(last)), g.at[i - 1, "goalie"], date)
                last10 = hist_sk[-10:]
                regulars = {p for p in last if sum(p in s for s in last10) >= min(REGULAR_OF_LAST, len(last10))}
                future = dressed[i:i + OUT_GAMES]
                out = {p for p in regulars if p not in tonight and all(p not in s for s in future)}
                seen10 = set().union(*last10) if last10 else set()
                back = {p for p in tonight if p not in last and p not in out}
                newcomers = {p for p in back if p not in seen10}                  # not dressed in the last 10: call-ups
                d_sk = tuple(sorted((last - out) | back))
                row["D"] = st.total(d_sk, g.at[i - 1, "goalie"], date)
                row["D_nout"], row["D_newcomers"] = len(out), len(newcomers)
                # D+: newcomers valued at the bottom-decile replacement, blended by games played
                row["Dplus"] = row["D"] + sum(_blend_delta(st, p, date, hist_gp[p], d_sk) for p in newcomers)
                # unrated newcomers (no rating row at the snapshot) are valued at 0 = average in D; try replacement levels instead
                d_snap = st.snap_date(date)
                unr = [p for p in newcomers if d_snap is None or p not in st.snaps[d_snap].index or pd.isna(st.snaps[d_snap].loc[p, "ev_net"])]
                row["D_unrated"] = len(unr)
                for q in RAMP_QS:
                    row[f"U_q{int(q*100)}"] = row["D"] + len(unr) * _replacement(st, date, q)
                for k in RAMP_KS:
                    for q in RAMP_QS:
                        row[f"R_k{k}_q{int(q*100)}"] = row["D"] + sum(_blend_delta(st, p, date, hist_gp[p], d_sk, k, q) for p in newcomers)
                row["Dgoalie_same"] = int(g.at[i - 1, "goalie"] == r["goalie"])
            hist_totals.append(a_total)
            hist_sk.append(r["skaters"])
            for p in tonight:
                hist_gp[p] += 1
            rows.append(row)
    return pd.DataFrame(rows)


_REPL: dict = {}


RAMP_KS = (10, 20, 40, 80)       # w = gp / (gp + K)
RAMP_QS = (0.10, 0.25, 0.50)     # replacement level = mean of the bottom q of real-lineup skater contributions


def _replacement(st: Strength, date, q: float = 0.10) -> float:
    """Bottom-decile mean per-skater contribution (goals/game) across real lineups at that snapshot."""
    d = st.snap_date(date)
    if (d, q) not in _REPL:
        v = np.sort(np.array(st.pool.get(d, [0.0])))
        _REPL[(d, q)] = float(v[: max(1, int(len(v) * q))].mean())
    return _REPL[(d, q)]


def _blend_delta(st: Strength, p, date, gp, d_sk, k: int = REPLACEMENT_GP, q: float = 0.10) -> float:
    """Add to D's total for newcomer p: (w * own + (1 - w) * replacement) - own; own = p's share of the lineup D already counted."""
    w = gp / (gp + k)
    own = sum(st.parts(list(d_sk), None, date).get(p, {}).values())
    return (w * own + (1 - w) * _replacement(st, date, q)) - own


# ------------------------------------------------------------------ chain and scoring

def chain_scores(games: pd.DataFrame, method, d_variants: dict[str, dict[int, float]], season_from: int) -> pd.DataFrame:
    """Replay every final game (actual-lineup update, as the site does) and return per-game predictions for each variant."""
    xg = engine._game_xg()
    actual = engine._game_lineup()
    games = games.sort_values(["date", "start_et", "game_id"], kind="stable")
    start = engine._season_start_fn(method)
    ratings: dict[int, float] = {}
    out = []
    for season, sg in games.groupby("season", sort=True):
        for f in ratings:
            ratings[f] = start(ratings[f], season)
        for f in sorted((set(sg["away_franchise"]) | set(sg["home_franchise"])) - set(ratings)):
            ratings[f] = method.new_team_rating()
        for r in sg.loc[sg["state"] == "final"].itertuples(index=False):
            gid, af, hf = int(r.game_id), r.away_franchise, r.home_franchise
            g = Game(int(r.away_score), int(r.home_score), r.outcome, r.game_type == 3, bool(r.neutral))
            ra, rh = ratings[af], ratings[hf]
            e0 = method.home_expected(ra, rh, bool(r.neutral))
            u = method.update(ra, rh, g, {"xg": xg.get(gid), "lineup": actual.get(gid), "season": int(season)})
            ratings[af], ratings[hf] = ra + u.away_delta, rh + u.home_delta
            if season >= season_from and r.game_type == 2:
                row = {"game_id": gid, "season": int(season), "date": r.date, "home_win": 1.0 if r.home_score > r.away_score else 0.0, "X": e0, "file": u.home_expected}
                for name, dv in d_variants.items():
                    d = dv.get(gid)
                    row[name] = method.expected_with_lineup(e0, {"lineup": d, "season": int(season)}) if d is not None else np.nan
                out.append(row)
    return pd.DataFrame(out)


def loss(e, w):
    p = np.clip(np.where(w == 1, e, 1 - e), 1e-9, 1)
    return -np.log(p)


def report(S: pd.DataFrame, names: list[str], base: str = "B", seed: int = 7) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    rows = []
    for name in names:
        d = S.dropna(subset=[name, base])
        w = d["home_win"].to_numpy()
        l, lb = loss(d[name].to_numpy(), w), loss(d[base].to_numpy(), w)
        diff = l - lb
        boots = [rng.choice(diff, len(diff)).mean() for _ in range(2000)]
        rows.append({"variant": name, "games": len(d), "logloss": l.mean(), "brier": float(np.mean((w - d[name]) ** 2)),
                     "pick%": float(np.mean((d[name] > 0.5) == (w == 1)) * 100),
                     f"vs_{base}": diff.mean(), "lo95": np.percentile(boots, 2.5), "hi95": np.percentile(boots, 97.5)})
    return pd.DataFrame(rows).round(5)


def main():
    settings = load_settings()
    method = get_method("v2")
    games = load_games()
    games = games.loc[games["season"] >= settings.first_season]
    logs = load_logs()
    xg = pd.read_csv(OUTPUT_DIR / "xg" / "game_xg.csv")
    xga = float(xg["fxga"].mean())
    st = Strength(logs, load_snapshots(), xga)
    T = team_games(logs, games)
    uq = float(os.environ.get("NHL_UNRATED_Q", "nan"))
    if uq == uq:   # unrated skaters in every lineup at replacement level (pool is built from rated skaters only, first)
        st.record = True
        for r in T.itertuples():
            st.total(r.skaters, r.goalie, r.date)
        st.record = False
        st.unrated_q = uq
        print(f"unrated skaters valued at the bottom {uq:.0%} replacement level")
    V = build_variants(T, st, method.lineup_from)
    V.to_csv(OUTPUT_DIR / "xg" / "lineup_variants_backtest.csv", index=False)

    # home minus away for each variant
    meta = T[["game_id", "team", "home_side"]].merge(V, on=["game_id", "team"])
    d_variants: dict[str, dict[int, float]] = {}
    ramp = [f"R_k{k}_q{int(q*100)}" for k in RAMP_KS for q in RAMP_QS] + [f"U_q{int(q*100)}" for q in RAMP_QS]
    for name in ["A", "B", "C", "D", "Dplus"] + ramp:
        piv = meta.pivot_table(index="game_id", columns="home_side", values=name, aggfunc="first")
        d_variants[name] = (piv[True] - piv[False]).dropna().to_dict()
    S = chain_scores(games, method, d_variants, method.lineup_from)
    S["Dplus"] = S["Dplus"]
    S.to_csv(OUTPUT_DIR / "xg" / "lineup_backtest_scores.csv", index=False)
    S = S.dropna(subset=["A", "B", "C", "D", "Dplus"])

    names = ["A", "B", "C", "D", "Dplus", "X", "file"]
    print("\n== ramp grid on D (vs B): newcomer value = w*own + (1-w)*replacement, w = gp/(gp+K), replacement = mean of bottom q ==")
    print(report(S.dropna(subset=ramp), ["D"] + ramp).to_string(index=False))
    for label, sub in (("2025-26", S[S["season"] == 20252026]), ("2026-27 to date", S[S["season"] == 20262027]), ("both", S)):
        sub = sub.dropna(subset=["A", "B", "C", "D", "Dplus"])
        print(f"\n== {label} ==   (file = the site's hindsight score from lineup_strength.csv; X = no lineup)")
        print(report(sub, names).to_string(index=False))
    print("\nA vs the file's exact d_total: correlation", round(float(np.corrcoef(*(pd.concat([pd.Series(d_variants['A']), pd.Series(engine._game_lineup())], axis=1).dropna().T.to_numpy())) [0, 1]), 3))
    nn = V[V["season"] >= method.lineup_from]
    print("unrated newcomers per team-game", round(nn["D_unrated"].mean(), 3), "| team-games with any", int((nn["D_unrated"] > 0).sum()), "of", len(nn))
    print("D: mean regulars removed per game", round(nn["D_nout"].mean(), 2), "| newcomers per game", round(nn["D_newcomers"].mean(), 2),
          "| goalie same as last game", round(nn["Dgoalie_same"].mean(), 3))


if __name__ == "__main__":
    main()
