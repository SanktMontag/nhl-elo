"""Deployment context for skaters: what explains a player's raw 5v5 on-ice numbers.

The 5v5 rating model (rapm.py) is linear. For every stint row (one team on offense):

    xG/60 = μ + Σ off(attackers) + Σ def(defenders) + home + score state + zone start + residual

so a player's raw on-ice net xG per 60 (xGF/60 − xGA/60 over the stints he played, weighted by length)
splits exactly into

    own         his own rating (offence + defence)
    teammates   the ratings of the other four skaters on his side, split into
                teammates_f (the forwards among them) and teammates_d (the defencemen); they add up to teammates
    opponents   the ratings of the five skaters he faced
    zone        offensive / defensive-zone faceoff starts
    score_home  home ice and score state
    luck        what the model doesn't explain (chance-to-chance swings, anything unmeasured; it's all xG, so not goalies)

That answers "is his raw number his doing or his deployment?". It also gives plain descriptions:
quality of teammates / competition (average net rating, weighted by shared time; qot_f for the forwards he
played with, qot_d for the defencemen) and the share of his zone starts in the offensive zone. Linemates: his
most common 5v5 forward and defence teammates per team, with on-ice xG share together and apart.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from . import rapm as R

CONTEXT_COLS = ["player_id", "team", "toi_5v5", "raw_net60", "own", "teammates", "opponents", "zone",
                "score_home", "luck", "qot", "qoc", "oz_pct", "xgf60", "xga60",
                "teammates_f", "teammates_d", "qot_f", "qot_d", "gp"]
LINEMATE_COLS = ["player_id", "team", "mate_id", "mate_pos", "toi_with", "xgf_with", "xga_with", "toi_without",
                 "xgf_without", "xga_without"]


def pos_group(position: str | None) -> str:
    """"D" for defencemen, "F" for everyone else who skates (C, L, R)."""
    return "D" if position == "D" else "F"


def _coefs(fit: dict) -> tuple[float, dict[str, float], dict[int, float], dict[int, float]]:
    k0, P, b = fit["k0"], len(fit["players"]), fit["beta"]
    ctx = dict(zip(R.CONTEXT, b[1:k0]))
    off = dict(zip(fit["players"], b[k0:k0 + P]))
    dfn = dict(zip(fit["players"], b[k0 + P:]))          # model scale: + = allows more
    return float(b[0]), ctx, off, dfn


def _records(rows: pd.DataFrame, fit: dict, pos: dict[int, str] | None = None) -> pd.DataFrame:
    """One record per player per stint row he was on the ice for, with that row's model terms (vectorized).

    `pos` maps player id → position ("C", "L", "R", "D"); it only splits the teammate terms into forwards and
    defencemen (missing or no `pos`: everyone counts as a forward)."""
    mu, c, off, dfn = _coefs(fit)
    n = len(rows)
    O = np.array([list(t) for t in rows["off"]], dtype=np.int64).reshape(n, -1)
    D = np.array([list(t) for t in rows["def"]], dtype=np.int64).reshape(n, -1)
    look = lambda M, d: np.vectorize(lambda p: d.get(int(p), 0.0), otypes=[float])(M) if M.size else M.astype(float)
    off_O, dfn_O, off_D, dfn_D = look(O, off), look(O, dfn), look(D, off), look(D, dfn)
    s_off, s_def = off_O.sum(1), dfn_D.sum(1)
    net_O, net_D = off_O - dfn_O, off_D - dfn_D                     # each player's net rating
    zone = c["oz_start"] * rows["oz_start"].to_numpy(float) + c["dz_start"] * rows["dz_start"].to_numpy(float)
    other = sum(c[k] * rows[k].to_numpy(float) for k in ("home", "trail2", "trail1", "lead1", "lead2"))
    y, w, xg = rows["y"].to_numpy(float), rows["w"].to_numpy(float), rows["xg"].to_numpy(float)
    resid = y - (mu + s_off + s_def + zone + other)
    oz, dz = rows["oz_start"].to_numpy(float), rows["dz_start"].to_numpy(float)
    ri = np.arange(n)
    gid = rows["game_id"].to_numpy() if "game_id" in rows else np.zeros(n, dtype=np.int64)
    k_o, k_d = O.shape[1], D.shape[1]
    is_d = lambda M: np.vectorize(lambda p: bool(pos) and pos.get(int(p), "F") == "D", otypes=[bool])(M) if M.size else M.astype(bool)

    def split(M, val, tot):
        """Sum of `val` over the *other* skaters in the row, as (forwards, defencemen); `tot` = all others' sum."""
        fwd = ~is_d(M)
        vf = np.where(fwd, val, 0.0)
        mates_f = vf.sum(1)[:, None] - vf
        n_f = fwd.sum(1)[:, None] - fwd.astype(int)
        return mates_f, tot - mates_f, n_f

    def block(M, side, team, own, mates, opp, qot, qoc, k, mates_f, mates_d, qf, qf_n, qd, qd_n):
        r = np.repeat(ri, k)
        return pd.DataFrame({
            "row": r, "gid": gid[r], "player_id": M.ravel(), "side": side, "team": np.repeat(team, k),
            "w": w[r], "y": y[r], "xg": xg[r], "zone": zone[r], "other": other[r], "resid": resid[r],
            "oz": oz[r], "dz": dz[r], "own": own.ravel(), "mates": mates.ravel(), "opp": opp.ravel(),
            "qot": qot.ravel(), "qoc": qoc.ravel(), "mates_f": mates_f.ravel(), "mates_d": mates_d.ravel(),
            "qf": qf.ravel(), "qf_n": qf_n.ravel(), "qd": qd.ravel(), "qd_n": qd_n.ravel()})

    # teammate splits: offense side uses the others' offence ratings and net ratings, defense side their defence ratings
    mo_f, mo_d, nf_o = split(O, off_O, s_off[:, None] - off_O)
    qo_f, qo_d, _ = split(O, net_O, net_O.sum(1)[:, None] - net_O)
    md_f, md_d, _ = split(D, dfn_D, s_def[:, None] - dfn_D)
    zero_d = np.zeros(D.shape)

    # offense side: the row is his team's xGF
    f = block(O, "F", rows["off_team"].to_numpy(), off_O, s_off[:, None] - off_O, np.repeat(s_def[:, None], k_o, 1),
              (net_O.sum(1)[:, None] - net_O) / max(k_o - 1, 1), np.repeat((net_D.sum(1) / max(k_d, 1))[:, None], k_o, 1), k_o,
              mo_f, mo_d, qo_f, nf_o.astype(float), qo_d, (k_o - 1) - nf_o.astype(float))
    # defense side: the row is his team's xGA
    a = block(D, "A", rows["def_team"].to_numpy(), dfn_D, s_def[:, None] - dfn_D, np.repeat(s_off[:, None], k_d, 1),
              np.full(D.shape, np.nan), np.full(D.shape, np.nan), k_d, md_f, md_d, zero_d, zero_d, zero_d, zero_d)
    return pd.concat([f, a], ignore_index=True)


def _summarize(rec: pd.DataFrame) -> pd.Series:
    f, a = rec[rec["side"] == "F"], rec[rec["side"] == "A"]
    wf, wa = f["w"].sum(), a["w"].sum()
    if wf <= 0 or wa <= 0:
        return pd.Series(dtype=float)
    m = lambda x, col: float((x["w"] * x[col]).sum() / x["w"].sum())
    # average net rating of the forwards / defencemen he played with, weighted by shared time (per teammate slot)
    qf_den, qd_den = (f["w"] * f["qf_n"]).sum(), (f["w"] * f["qd_n"]).sum()
    zs = (f["w"] * (f["oz"] + f["dz"])).sum()
    return pd.Series({
        "toi_5v5": wf / 60, "gp": int(f["gid"].nunique()), "xgf60": m(f, "y"), "xga60": m(a, "y"), "raw_net60": m(f, "y") - m(a, "y"),
        "own": m(f, "own") - m(a, "own"), "teammates": m(f, "mates") - m(a, "mates"),
        "opponents": m(f, "opp") - m(a, "opp"), "zone": m(f, "zone") - m(a, "zone"),
        "score_home": m(f, "other") - m(a, "other"), "luck": m(f, "resid") - m(a, "resid"),
        "qot": m(f, "qot"), "qoc": m(f, "qoc"),
        "oz_pct": float((f["w"] * f["oz"]).sum() / zs) if zs > 0 else np.nan,
        "teammates_f": m(f, "mates_f") - m(a, "mates_f"), "teammates_d": m(f, "mates_d") - m(a, "mates_d"),
        "qot_f": float((f["w"] * f["qf"]).sum() / qf_den) if qf_den > 0 else np.nan,
        "qot_d": float((f["w"] * f["qd"]).sum() / qd_den) if qd_den > 0 else np.nan,
    })


def player_context(rows: pd.DataFrame, fit: dict, code: dict[int, str] | None = None,
                   rec: pd.DataFrame | None = None, pos: dict[int, str] | None = None) -> pd.DataFrame:
    """The decomposition per player for the season ("ALL") and per team he played for."""
    rec = _records(rows, fit, pos) if rec is None else rec
    rec = rec.assign(team=rec["team"].map(code) if code else rec["team"].astype(str))
    parts = []
    for (pid, team), g in rec.groupby(["player_id", "team"]):
        s = _summarize(g)
        if len(s):
            parts.append(s.to_dict() | {"player_id": pid, "team": team})
    for pid, g in rec.groupby("player_id"):
        if g["team"].nunique() > 1:          # traded: also the whole season
            s = _summarize(g)
            if len(s):
                parts.append(s.to_dict() | {"player_id": pid, "team": "ALL"})
    out = pd.DataFrame(parts)
    return out.reindex(columns=CONTEXT_COLS).sort_values(["player_id", "team"]).reset_index(drop=True) if len(out) \
        else pd.DataFrame(columns=CONTEXT_COLS)


def linemates(rec: pd.DataFrame, code: dict[int, str] | None = None, top: int = 3, min_minutes: float = 10.0,
              pos: dict[int, str] | None = None, top_d: int | None = None) -> pd.DataFrame:
    """Each player's most common 5v5 teammates per team: time and on-ice xGF/xGA together and apart.

    The `top` most common forwards and the `top_d` (default: `top`) most common defencemen, so a forward's wingers
    aren't crowded out by his defence pair (or the other way round); `mate_pos` says which group a row is in.
    Without `pos` everyone is a forward and `top` is the total."""
    rec = rec.assign(team=rec["team"].map(code) if code else rec["team"].astype(str))
    on = rec.groupby(["row", "side"])["player_id"].agg(frozenset)     # who was on each side of each row
    out = []
    for (pid, team), g in rec.groupby(["player_id", "team"]):
        f, a = g[g["side"] == "F"], g[g["side"] == "A"]
        mates_f = [on[(r, "F")] - {pid} for r in f["row"]]
        mates_a = [on[(r, "A")] - {pid} for r in a["row"]]
        shared: dict[int, float] = {}
        for ms, w in zip(mates_f, f["w"]):
            for m in ms:
                shared[m] = shared.get(m, 0.0) + w
        ranked = sorted(((w / 60, m) for m, w in shared.items() if w / 60 >= min_minutes), reverse=True)
        grp = lambda m: pos_group((pos or {}).get(int(m)))
        best = [x for x in ranked if grp(x[1]) == "F"][:top] + [x for x in ranked if grp(x[1]) == "D"][:top if top_d is None else top_d]
        best.sort(reverse=True)
        tot_f, tot_a, tot_w = f["xg"].sum(), a["xg"].sum(), f["w"].sum()
        for mins, m in best:
            wf = np.array([m in ms for ms in mates_f])
            wa = np.array([m in ms for ms in mates_a])
            xgf_w, xga_w = f["xg"].to_numpy()[wf].sum(), a["xg"].to_numpy()[wa].sum()
            out.append({"player_id": pid, "team": team, "mate_id": m, "mate_pos": grp(m), "toi_with": mins, "xgf_with": xgf_w,
                        "xga_with": xga_w, "toi_without": (tot_w - f["w"].to_numpy()[wf].sum()) / 60,
                        "xgf_without": tot_f - xgf_w, "xga_without": tot_a - xga_w})
    return pd.DataFrame(out, columns=LINEMATE_COLS)


def season_fit(rows: pd.DataFrame, latest: dict) -> dict:
    """Refit the season's 5v5 model exactly as the latest rating snapshot did (same rows, prior and λ), to get its
    coefficients (the snapshot keeps only the ratings table)."""
    po, pdf = latest.get("ev_off_prior"), latest.get("ev_def_prior")
    if po is not None and len(po):
        prior = {int(p): (float(po[p]), -float(pdf.get(p, 0.0))) for p in po.index}
        return R.fit_ridge(rows, R.LAMBDA_PRIOR, prior=prior)
    return R.fit_ridge(rows, R.LAMBDA_FIRST)
