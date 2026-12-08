"""Numbers and charts for the blog post web/content/blog/elo-basics.md. Run: python scripts/blog_elo_basics.py

Prints the test figures quoted in the post and writes its SVG charts to web/public/blog/elo-basics/.
Changes no model output. Seasons are fixed so a rerun gives the same figures.
"""
from pathlib import Path

import numpy as np

from nhl_elo.backtest import evaluate

OUT = Path(__file__).resolve().parents[1] / "web" / "public" / "blog" / "elo-basics"
SPAN = (20102011, 20222023)
FLAT = {"gd.one_goal": 1, "gd.two_goals": 1, "gd.three_goals": 1, "gd.step": 0, "result.ot_win": 1, "result.so_win": 1}


def nest(flat: dict) -> dict:
    out: dict = {}
    for key, v in flat.items():
        *path, last = key.split(".")
        d = out
        for p in path:
            d = d.setdefault(p, {})
        d[last] = v
    return out


def run(method, flat=None, seasons=SPAN):
    return evaluate(method, nest(flat or {}), seasons=seasons)


def svg(name: str, height: int, title: str, body: str) -> None:
    (OUT / name).write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 {height}" font-family="Barlow, Arial, sans-serif" '
        f'font-size="12" fill="#13202f" role="img" aria-label="{title}"><rect width="360" height="{height}" rx="6" fill="#fff"/>'
        f'<text x="12" y="22" font-size="15" font-weight="600">{title}</text>{body}</svg>\n')


def text(x, y, s, anchor="start", fill="#13202f"):
    return f'<text x="{x:.1f}" y="{y:.1f}" text-anchor="{anchor}" fill="{fill}">{s}</text>'


def curve_chart():
    x = lambda gap: 44 + (gap + 300) / 600 * 300
    y = lambda p: 230 - p * 190
    body = ""
    for p in (0, .25, .5, .75, 1):
        body += f'<path d="M44 {y(p):.1f}H344" stroke="#dde2e7"/>' + text(38, y(p) + 4, f"{p:.0%}", "end", "#5f6b76")
    for g in (-300, -150, 0, 150, 300):
        body += text(x(g), 246, f"{g:+d}" if g else "0", "middle", "#5f6b76")
    for edge, colour, dash in ((0, "#8b949c", "4 3"), (30, "#13202f", "")):
        pts = " ".join(f"{x(g):.1f},{y(1 / (1 + 10 ** (-(g + edge) / 400))):.1f}" for g in range(-300, 301, 10))
        body += f'<polyline points="{pts}" fill="none" stroke="{colour}" stroke-width="2" stroke-dasharray="{dash}"/>'
    body += text(194, 262, "Rating gap (points)", "middle", "#5f6b76")
    body += text(54, 48, "solid: at home (+30)") + text(54, 63, "dashed: neutral ice", fill="#5f6b76")
    svg("curve.svg", 272, "Rating gap to win chance", body)


def layers_chart(rows):
    base = rows[0][1]
    top = base - min(v for _, v in rows)
    body = text(12, 40, "Log loss, lower is better. Bar = gain on home ice only.", fill="#5f6b76")
    for i, (label, v) in enumerate(rows):
        y = 56 + i * 36
        w = (base - v) / top * 280
        body += text(12, y + 10, label) + text(348, y + 10, f"{v:.4f}", "end")
        body += f'<rect x="12" y="{y + 16}" width="{max(w, 1):.1f}" height="8" fill="#1d5fd1"/>'
    svg("layers.svg", 62 + len(rows) * 36, "What each step adds", body)


def calibration_chart(scored):
    e, won = scored["e"].to_numpy(), scored["home_win"].to_numpy().astype(float)
    # from the favourite's side, so every game sits between 50% and 100%
    p = np.where(e >= .5, e, 1 - e)
    hit = np.where(e >= .5, won, 1 - won)
    bins = [(lo, hi) for lo, hi in ((.5, .55), (.55, .6), (.6, .65), (.65, .7), (.7, .8))]
    v = lambda q: (q - .5) / .3
    body = text(12, 40, "Blue dot: how often the favourite really won", fill="#5f6b76")
    table = []
    for i, (lo, hi) in enumerate(bins):
        m = (p >= lo) & (p < hi)
        said, did, n = p[m].mean(), hit[m].mean(), int(m.sum())
        table.append((lo, hi, n, said, did))
        y = 62 + i * 30
        body += text(12, y + 4, f"{lo * 100:.0f}-{hi * 100:.0f}%") + f'<path d="M76 {y}H316" stroke="#dde2e7"/>'
        body += f'<path d="M{76 + v(said) * 240:.1f} {y - 8}v16" stroke="#13202f" stroke-width="2"/>'
        body += f'<circle cx="{76 + v(did) * 240:.1f}" cy="{y}" r="5" fill="#1d5fd1"/>' + text(348, y + 4, f"{did:.1%}", "end")
    body += text(12, 214, "Black tick: what the model said", fill="#5f6b76")
    svg("calibration.svg", 226, "Do the percentages hold up?", body)
    return table


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    plain, sc = run("v1", FLAT)
    rate = sc["home_win"].mean()
    home_only = float(-(rate * np.log(rate) + (1 - rate) * np.log(1 - rate)))
    v1, _ = run("v1")
    v2, v2sc = run("v2")
    rows = [("Home ice only", home_only), ("Plain win/loss ELO", plain["logloss"]),
            ("+ margin and overtime", v1["logloss"]), ("+ shot quality (xG)", v2["logloss"])]
    print("games", v2["games"], "picks", {"plain": plain["pick_pct"], "v1": v1["pick_pct"], "v2": v2["pick_pct"]}, "home rate", rate)
    for r in rows:
        print(f"{r[0]:26s} {r[1]:.4f}")
    late = (20182019, 20252026)
    for name in ("v1", "v2"):
        print("2018-19 to 2025-26 without lineups", name, run(name, {"lineup.weight": 0} if name == "v2" else {}, late)[0])
    for k in (2, 4, 6, 8, 12, 20, 30):
        print("v1 k", k, f"{run('v1', {'k': k})[0]['logloss']:.4f}")
    for h in (0, 15, 30, 50, 70):
        print("v1 home_ice", h, f"{run('v1', {'home_ice': h})[0]['logloss']:.4f}")
    for span in ((20102011, 20172018), late):
        print("xG share", span, [(w, round(run("v2", {"xg.weight": w, "lineup.weight": 0}, span)[0]["logloss"], 4))
                                  for w in (0, .2, .4, .5, .6, .7, .8, 1)])
    curve_chart()
    layers_chart(rows)
    for row in calibration_chart(v2sc):
        print("calibration", row)


if __name__ == "__main__":
    main()
