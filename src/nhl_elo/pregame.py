"""Pregame lineup strength for upcoming games: last known lineup minus injured players (ESPN notes) and players no longer
on the team's NHL roster (sent down, waived, traded), with the goalie
as a probability-weighted mix from the start model (back-to-back rule etc.). Forward-looking only: scoring of played games
keeps using each game's actual lineup. Research behind it: claude/injury-backtest-results.md (lineup_backtest, goalie_backtest).

Ratings and past lineups come from the state `nhl xg lineups` saved moments earlier (pipeline.STATE_PATH), never from
output/players: those files are written after the forecasts, so reading them meant forecasting from the night before.

Returns goals/game on the same scale as team_lineup_strength.csv `total`. Raises FileNotFoundError / ValueError when the state
is missing or older than the results, so the caller falls back to engine.pregame_lineup and says so.
"""
from __future__ import annotations

import pickle

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

from .config import DATA_DIR
from .goalie_backtest import candidates
from .xg.lineup import goalie_strength, skater_parts
from .xg.pipeline import FIRST_STINT_SEASON, STATE_PATH
from .xg.players import fetch_players, load_players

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


def load_state(games: pd.DataFrame, path=STATE_PATH) -> dict:
    """The ratings and lineups `nhl xg lineups` saved. They must cover every final game."""
    if not path.exists():
        raise FileNotFoundError(f"{path.name}: run `nhl xg lineups` first")
    with open(path, "rb") as f:
        state = pickle.load(f)
    final = games[(games["state"] == "final") & (games["season"] == games["season"].max())]
    missing = set(final["game_id"].astype(int)) - set(state["lineups"]["game_id"].astype(int))
    if missing or state.get("latest") is None:
        raise ValueError(f"{path.name} is older than the results ({len(missing)} final games missing)")
    return state


def played_lineups(state: dict, games: pd.DataFrame) -> pd.DataFrame:
    """One row per team-game: dressed skaters, starting goalie, date, season (playoffs included)."""
    L = state["lineups"]
    L = L[L["season"] >= FIRST_STINT_SEASON].drop(columns=["home", "away", "date", "season"], errors="ignore")
    m = L.merge(games[["game_id", "game_type", "date", "season", "away", "home"]], on="game_id")
    out = [pd.DataFrame({"game_id": m["game_id"], "game_type": m["game_type"], "date": m["date"], "season": m["season"],
                         "team": m[side], "skaters": m[f"{side}_sk"], "goalie": pd.to_numeric(m[f"{side}_g"])}) for side in ("home", "away")]
    return pd.concat(out, ignore_index=True).sort_values(["team", "date", "game_id"]).reset_index(drop=True)


def goalie_names(ids) -> dict[int, str]:
    """{player id: name}. data/players.csv is filled from shooters, so a goalie new to the league is looked up here (and saved
    there). A failed lookup leaves the name blank until the next run: it must never stop the forecasts."""
    read = lambda d: d.dropna(subset=["name"]).drop_duplicates("player_id").set_index("player_id")["name"].to_dict()
    names = read(load_players())
    new = sorted({int(i) for i in ids} - set(names))
    if new:
        try:
            names = read(fetch_players(new))
        except Exception as ex:
            print(f"goalie names not looked up ({type(ex).__name__}: {ex})")
    return names


def upcoming_strengths(games: pd.DataFrame, today, horizon_days: int = 14, notes: pd.DataFrame | None = None,
                       state: dict | None = None, goalie_rows: list | None = None) -> dict[tuple[int, str], float]:
    """{(game_id, team_abbrev): strength} for upcoming games within horizon_days of today. If goalie_rows is a list, the
    projected starters are appended to it as dicts (game_id, team, player_id, name, p, basis: "model" for a team's next game,
    "chain" for later ones, rolled forward with rest and back-to-backs), for the site's previews."""
    state = load_state(games) if state is None else state
    snap, xga = state["latest"], state["xga_pg"]
    notes = pd.read_csv(NOTES) if notes is None and NOTES.exists() else notes
    out_ids = injured_ids(notes)
    today = pd.Timestamp(today)
    up = games[(games["state"] != "final") & (games["season"] == games["season"].max()) & (games["date"] >= today - pd.Timedelta(days=1)) & (games["date"] <= today + pd.Timedelta(days=horizon_days))].sort_values(["date", "game_id"])
    if up.empty:
        return {}
    T = played_lineups(state, games)
    # one synthetic row per team for its next game, so candidates() builds that game's features (goalie unknown)
    nxt = []
    for r in up.itertuples(index=False):
        for team in (r.home, r.away):
            if team not in {x["team"] for x in nxt}:
                nxt.append({"game_id": r.game_id, "game_type": r.game_type, "team": team, "date": r.date, "season": r.season,
                            "skaters": (), "goalie": np.nan})
    Tn = pd.concat([T, pd.DataFrame(nxt)], ignore_index=True).sort_values(["team", "date", "game_id"]).reset_index(drop=True)
    C = candidates(Tn)
    if C.empty:
        return {}
    known = C[C["game_id"].isin(set(T.loc[T["game_type"] == 2, "game_id"]))]   # playoff nets are a different question
    model = LogisticRegression(C=1.0, max_iter=2000).fit(known[FEATS], known["y"])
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
            base = sum(sum(v.values()) for v in skater_parts(snap, sk).values())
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
            g = float(sum(p * goalie_strength(snap, int(c), xga) for c, p in zip(pr["cand"], pr["p"]))) if len(pr) else goalie_strength(snap, last.at[team, "goalie"], xga)
            if goalie_rows is not None and len(pr):
                goalie_rows += [{"game_id": int(r.game_id), "team": team, "player_id": int(c), "name": "", "p": round(float(p), 3), "basis": basis}
                                for c, p in zip(pr["cand"], pr["p"])]
            res[(int(r.game_id), team)] = base + g
    if goalie_rows:
        names = goalie_names(x["player_id"] for x in goalie_rows)
        for x in goalie_rows:
            x["name"] = names.get(x["player_id"], "")
    return res
