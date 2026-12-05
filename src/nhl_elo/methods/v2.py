"""v2: the site's model since 2026-11-28 (developed as the sandbox "v2-dev"). Writes to output/v2/.

v1 plus expected goals (xG). The rating update blends the game result with how the
shots went:

    Δhome = K × [ (1 − w) × G × (S − E)  +  w × (X − E) ]

    S  = result score (1 / ot_win / so_win for a win, as v1)
    G  = goal-difference multiplier (gd.style: "steps" = v1's table, "log" = ln(gd + 1) with the
         autocorrelation correction ac / (0.001 × winner_edge + ac))
    X  = the home team's "xG result", from flurry-adjusted xG for and against (xg.source):
           xg.form = "share":   X = xh^a / (xh^a + xa^a)               (a = xg.exponent; a = 1 is xGF%)
           xg.form = "poisson": X = P(Poisson(xh) > Poisson(xa)) + ½ P(tie)
    w  = xg.weight. Games without xG (before 2009-10, or not built yet) use w = 0.

X is on the same 0..1 scale as S and E, so w = 0 is exactly the result-only model. G is applied to the
result part only.
"""

from __future__ import annotations

import math

import numpy as np

from .base import Game, GameUpdate
from .v1 import V1


def poisson_win(xh: float, xa: float, max_goals: int = 15) -> float:
    """P(home goals > away goals) + ½ P(equal) with independent Poisson goal counts."""
    k = np.arange(max_goals + 1)
    lf = np.array([math.lgamma(i + 1) for i in k])
    ph = np.exp(k * math.log(max(xh, 1e-9)) - xh - lf)
    pa = np.exp(k * math.log(max(xa, 1e-9)) - xa - lf)
    joint = np.outer(ph, pa)                 # [home goals, away goals]
    return float(np.tril(joint, -1).sum() + 0.5 * np.trace(joint))


class V2(V1):
    name = "v2"

    def __init__(self, cfg: dict):
        super().__init__(cfg)
        gd = cfg.get("gd", {})
        self.gd_style = gd.get("style", "log")
        self.ac = float(gd.get("autocorrelation", 2.2))
        xg = cfg.get("xg", {})
        self.xg_weight = float(xg.get("weight", 0.0))
        self.xg_source = xg.get("source", "fxgf")
        self.xg_form = xg.get("form", "share")
        self.xg_exponent = float(xg.get("exponent", 1.0))
        lu = cfg.get("lineup", {})
        self.lineup_weight = float(lu.get("weight", 0.0))          # logit per goal/game of lineup edge
        self.lineup_from = int(lu.get("from_season", 20252026))
        self.lineup_reset = float(lu.get("start_regression", 0.0))  # extra pull to the mean when lineups start
        self.lineup_k = float(lu.get("k", self.k))                   # K once lineups are in
        if self.xg_form not in ("share", "poisson"):
            raise ValueError(f"xg.form must be 'share' or 'poisson', not {self.xg_form!r}")

    @property
    def uses_xg(self) -> bool:
        return self.xg_weight > 0

    @property
    def uses_lineup(self) -> bool:
        return self.lineup_weight != 0

    def season_start(self, rating: float, season: int | None = None) -> float:
        r = super().season_start(rating, season)
        if self.uses_lineup and season == self.lineup_from:
            # from here on the lineup carries the players' strength, so the team rating keeps only the rest
            r += self.lineup_reset * (self.mean - r)
        return r

    def in_lineup_era(self, ctx: dict | None) -> bool:
        return self.uses_lineup and (ctx or {}).get("season", 0) >= self.lineup_from

    def expected_with_lineup(self, e: float, ctx: dict | None) -> float:
        d = (ctx or {}).get("lineup")
        if not self.in_lineup_era(ctx) or d is None:
            return e
        z = math.log(e / (1 - e)) + self.lineup_weight * d
        return 1 / (1 + math.exp(-z))

    @property
    def result_weight(self) -> float:
        return 1.0 - self.xg_weight

    # --- goal-difference multiplier ---
    def gd_multiplier(self, g: Game, home_edge: float) -> float:
        if self.gd_style == "steps":
            return super().gd_multiplier(g, home_edge)
        if g.home_score == g.away_score:
            return 1.0
        winner_edge = home_edge if g.home_score > g.away_score else -home_edge
        return math.log(self.goal_diff(g) + 1) * self.ac / (0.001 * winner_edge + self.ac)

    def gd_multiplier_vec(self, margin, winner_edge):
        if self.gd_style == "steps":
            return super().gd_multiplier_vec(margin, winner_edge)
        return np.log(margin + 1) * self.ac / (0.001 * winner_edge + self.ac)

    # --- xG ---
    def xg_result(self, xh: float, xa: float) -> float | None:
        if not (xh >= 0 and xa >= 0) or xh + xa <= 0:
            return None
        if self.xg_form == "poisson":
            return poisson_win(xh, xa)
        a = self.xg_exponent
        return xh ** a / (xh ** a + xa ** a)

    def update(self, r_away: float, r_home: float, g: Game, ctx: dict | None = None) -> GameUpdate:
        e = self.expected_with_lineup(self.home_expected(r_away, r_home, g.neutral), ctx)
        s = self.home_result(g)
        edge = r_home + (0.0 if g.neutral else self.home_ice) - r_away
        k = self.k_factor(g)
        if self.in_lineup_era(ctx):
            k *= self.lineup_k / self.k
        x = None
        rec = (ctx or {}).get("xg")
        if self.xg_weight > 0 and rec:
            x = self.xg_result(rec[f"home_{self.xg_source}"], rec[f"away_{self.xg_source}"])
        w = self.xg_weight if x is not None else 0.0
        xg_part = k * w * (x - e) if w else None
        delta = k * (1 - w) * self.gd_multiplier(g, edge) * (s - e) + (xg_part or 0.0)
        return GameUpdate(e, s, delta, -delta, xg_part)
