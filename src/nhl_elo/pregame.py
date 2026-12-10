"""Pregame lineup strength for upcoming games: last known lineup minus injured players (ESPN notes) and players no longer
on the team's NHL roster (sent down, waived, traded), with the goalie
as a probability-weighted mix from the start model (back-to-back rule etc.). Forward-looking only: scoring of played games
keeps using each game's actual lineup. Research behind it: claude/injury-backtest-results.md (lineup_backtest, goalie_backtest).

Returns goals/game on the same scale as team_lineup_strength.csv `total`. Returns {} when inputs are missing, so callers fall
back to engine.pregame_lineup.
"""
from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

from .config import DATA_DIR, OUTPUT_DIR
from .goalie_backtest import candidates
from .lineup_backtest import Strength, load_logs, load_snapshots, team_games

NOTES = DATA_DIR / "lineup_notes.csv"
FEATS = ["last", "prev2", "share_s", "share_10", "rest", "b2b", "b2b_last", "b2b_share"]
OUT_STATUSES = {"injured", "out", "ir", "ltir"}


def injured_ids(notes: pd.DataFrame) -> set[int]:
    """Player ids ESPN lists as injured/out. Roster-addition rows (other statuses) don't remove anyone."""
    if notes is None or notes.empty or "status" not in notes:
        return set()
    m = notes["status"].astype(str).str.lower().isin(OUT_STATUSES)
    return set(notes.loc[m, "player_id"].dropna().astype(int))


def rosters(roster: pd.DataFrame | None) -> dict[str, set[int]]:
    """{team: player ids on its NHL roster}. A team with no rows is absent, so nobody is removed for it."""
    if roster is None or roster.empty:
        return {}
    return {t: set(g["player_id"].astype(int)) for t, g in roster.groupby("team")}


def available(skaters, team: str, out_ids: set[int], on: dict[str, set[int]]) -> tuple:
    """The skaters from a team's last lineup who aren't injured and are still on its roster."""
    return tuple(p for p in skaters if int(p) not in out_ids and (team not in on or int(p) in on[team]))


def adjust_candidates(cn: pd.DataFrame, out_ids: set[int], roster: pd.DataFrame | None) -> pd.DataFrame:
    """Candidate goalies for each team's next game: drop those ESPN lists as injured or no longer on the team's roster; add healthy goalies on the team's NHL
    roster who have no recent start (a recalled or newly signed goalie) with zero start history, so the model gives them
    their small share. If that would leave a team with nobody, keep its original candidates."""
    if cn.empty:
        return cn
    out, on = [], rosters(roster)
    for team, g in cn.groupby("team", sort=False):
        keep = g[~g["cand"].astype(int).isin(out_ids)]
        if team in on:
            keep = keep[keep["cand"].astype(int).isin(on[team])]
        if roster is not None and not roster.empty:
            have = set(g["cand"].astype(int))
            for pid in roster.loc[(roster["team"] == team) & (roster["pos"] == "G"), "player_id"].astype(int):
                if pid not in have and pid not in out_ids:
                    row = g.iloc[0].copy()
                    row.update({"cand": pid, "y": 0, "last": 0, "prev2": 0, "share_s": 0.0, "share_10": 0.0, "rest": 10, "b2b_last": 0, "b2b_share": 0.0})
                    keep = pd.concat([keep, row.to_frame().T], ignore_index=True)
        out.append(keep if len(keep) else g)
    r = pd.concat(out, ignore_index=True)
    for c in FEATS + ["y"]:
        r[c] = pd.to_numeric(r[c])
    return r


def start_probs(cands: pd.DataFrame, model) -> pd.DataFrame:
    """Normalised start probability per candidate within each team-game."""
    c = cands.copy()
    c["p"] = model.predict_proba(c[FEATS])[:, 1]
    c["p"] = c["p"] / c.groupby(["game_id", "team"])["p"].transform("sum")
    return c


def upcoming_strengths(games: pd.DataFrame, today, horizon_days: int = 14, notes: pd.DataFrame | None = None,
                       logs: pd.DataFrame | None = None, goalie_rows: list | None = None) -> dict[tuple[int, str], float]:
    """{(game_id, team_abbrev): strength} for upcoming games within horizon_days of today. If goalie_rows is a list, the
    projected starters are appended to it as dicts (game_id, team, player_id, name, p, basis: "model" for a team's next game,
    "chain" for later ones, rolled forward with rest and back-to-backs), for the site's previews."""
    try:
        logs = load_logs() if logs is None else logs
        xg = pd.read_csv(OUTPUT_DIR / "xg" / "game_xg.csv")
        st = Strength(logs, load_snapshots(), float(xg["fxga"].mean()))
    except (FileNotFoundError, ValueError):
        return {}
    notes = pd.read_csv(NOTES) if notes is None and NOTES.exists() else notes
    out_ids = injured_ids(notes)
    today = pd.Timestamp(today)
    up = games[(games["state"] != "final") & (games["season"] == games["season"].max()) & (games["date"] >= today - pd.Timedelta(days=1)) & (games["date"] <= today + pd.Timedelta(days=horizon_days))].sort_values(["date", "game_id"])
    if up.empty:
        return {}
    fin = games[games["state"] == "final"]
    T = team_games(logs, fin)
    # one synthetic row per team for its next game, so candidates() builds that game's features (goalie unknown)
    nxt = []
    for r in up.itertuples(index=False):
        for team, home in ((r.home, True), (r.away, False)):
            if team not in {x["team"] for x in nxt}:
                nxt.append({"game_id": r.game_id, "team": team, "date": r.date, "season": r.season, "skaters": (), "goalie": np.nan,
                            "away": r.away, "home": r.home, "home_side": home, "opp": r.away if home else r.home})
    Tn = pd.concat([T, pd.DataFrame(nxt)], ignore_index=True).sort_values(["team", "date", "game_id"]).reset_index(drop=True)
    C = candidates(logs, Tn)
    if C.empty:
        return {}
    known = C[C["game_id"].isin(set(T["game_id"]))]
    model = LogisticRegression(C=1.0, max_iter=2000).fit(known[FEATS], known["y"])
    names = logs.drop_duplicates("player_id").set_index("player_id")["name"].to_dict()
    first_ids = {(x["game_id"], x["team"]) for x in nxt}
    cn = C[[(g, t) in first_ids for g, t in zip(C["game_id"], C["team"])]]
    roster_file = DATA_DIR / "roster_snapshot.csv"
    roster = pd.read_csv(roster_file) if roster_file.exists() else None
    on = rosters(roster)
    cn = adjust_candidates(cn, out_ids, roster)
    P = start_probs(cn, model) if len(cn) else cn
    last = T.sort_values(["date", "game_id"]).groupby("team").tail(1).set_index("team")
    res: dict[tuple[int, str], float] = {}
    chain: dict[str, tuple[pd.Timestamp, pd.DataFrame]] = {}   # team -> (date of its last projected game, that game's candidate frame with p)
    for r in up.itertuples(index=False):
        for team in (r.home, r.away):
            if team not in last.index:
                continue
            sk = available(last.at[team, "skaters"], team, out_ids, on)
            base = st.total(sk, None, r.date)
            if team not in chain:            # the team's next game: the start model on real history
                pr, basis = P[P["team"] == team].copy(), "model"
            else:                            # later games: roll the model forward, treating each goalie as having started the
                pdate, prev = chain[team]    # previous projected game with his probability (so a back-to-back moves the starts)
                days = max(1, (r.date - pdate).days)
                pr, basis = prev.copy(), "chain"
                p_prev = pr["p"].to_numpy(float)
                pr["prev2"] = pr["last"].astype(float)
                pr["last"] = p_prev
                pr["rest"] = (1 - p_prev) * np.minimum(pr["rest"].astype(float) + days, 10) + p_prev * days
                pr["b2b"] = int(days <= 1)
                pr["b2b_last"] = pr["b2b"] * pr["last"]
                pr["b2b_share"] = pr["b2b"] * pr["share_10"]
                if len(pr):
                    pr = start_probs(pr.drop(columns=["p"]), model)
            chain[team] = (r.date, pr)
            g = float(sum(p * st.goalie(c, r.date) for c, p in zip(pr["cand"], pr["p"]))) if len(pr) else st.goalie(last.at[team, "goalie"], r.date)
            if goalie_rows is not None and len(pr):
                goalie_rows += [{"game_id": int(r.game_id), "team": team, "player_id": int(c), "name": names.get(c, ""), "p": round(float(p), 3), "basis": basis}
                                for c, p in zip(pr["cand"], pr["p"])]
            res[(int(r.game_id), team)] = base + g
    return res
