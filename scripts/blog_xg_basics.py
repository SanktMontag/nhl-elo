"""Numbers and charts for the blog post web/content/blog/xg-basics.md. Run: python scripts/blog_xg_basics.py

Reads the per-game shot files the site already publishes (web/public/data/games/<season>/*.csv, 2026-27 so far),
prints the figures quoted in the post and writes SVG charts to web/public/blog/xg-basics/. Changes no model output.
Chances are shaded in ink only (no blue or red), and a single game is never coloured by team.
"""
import glob
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web" / "public" / "blog" / "xg-basics"
NET_X = 89.0
INK, GREY, LINE = "#13202f", "#5f6b76", "#dde2e7"


def load() -> pd.DataFrame:
    fs = sorted(glob.glob(str(ROOT / "web/public/data/games/*/*.csv")))
    d = pd.concat([pd.read_csv(f).assign(game=Path(f).stem) for f in fs], ignore_index=True)
    d["dist"] = np.hypot(NET_X - d["x"], d["y"])
    d["goal"] = (d["result"] == "G").astype(int)
    return d


def svg(name, w, h, title, body):
    (OUT / name).write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" font-family="Barlow, Arial, sans-serif" '
        f'font-size="12" fill="{INK}" role="img" aria-label="{title}"><rect width="{w}" height="{h}" rx="6" fill="#fff"/>'
        f'<text x="12" y="22" font-size="15" font-weight="600">{title}</text>{body}</svg>\n')


def text(x, y, s, anchor="start", fill=INK, size=None, weight=None):
    extra = (f' font-size="{size}"' if size else "") + (f' font-weight="{weight}"' if weight else "")
    return f'<text x="{x:.1f}" y="{y:.1f}" text-anchor="{anchor}" fill="{fill}"{extra}>{s}</text>'


def half_rink(ox, oy, s):
    """Attacking half: x 0..100 ft left to right, y -42.5..42.5 top to bottom, net at x=89. Returns svg and mapper."""
    X, Y = (lambda x: ox + x * s), (lambda y: oy + (y + 42.5) * s)
    b = f'<rect x="{X(0)}" y="{Y(-42.5)}" width="{100 * s}" height="{85 * s}" rx="{14 * s:.1f}" fill="#f5f8fb" stroke="#c9d0d7"/>'
    b += f'<path d="M{X(25)} {Y(-42.5)}V{Y(42.5)}" stroke="#c9d0d7" stroke-width="2"/>'  # blue line
    b += f'<path d="M{X(89)} {Y(-42.5)}V{Y(42.5)}" stroke="#e4a7a9" stroke-width="1"/>'  # goal line
    b += f'<circle cx="{X(69)}" cy="{Y(22)}" r="{15 * s}" fill="none" stroke="#e4a7a9"/><circle cx="{X(69)}" cy="{Y(-22)}" r="{15 * s}" fill="none" stroke="#e4a7a9"/>'
    b += f'<rect x="{X(89)}" y="{Y(-3)}" width="{3 * s}" height="{6 * s}" fill="#fff" stroke="{GREY}"/>'
    return b, X, Y


def shot_map(d):
    ev = d[(d.state == "EV") & (d.x > 0)]
    s = 3.1
    rink, X, Y = half_rink(20, 40, s)
    body = rink
    rng = np.random.default_rng(3)
    miss = ev[ev.goal == 0].sample(1800, random_state=3)
    for r in miss.itertuples():
        body += f'<circle cx="{X(r.x):.1f}" cy="{Y(r.y):.1f}" r="1.4" fill="{INK}" opacity=".22"/>'
    for r in ev[ev.goal == 1].sample(160, random_state=3).itertuples():
        body += f'<circle cx="{X(r.x):.1f}" cy="{Y(r.y):.1f}" r="3.2" fill="#fff" stroke="{INK}" stroke-width="1.6"/>'
    body += text(20, 316, "Dots: 1,800 unblocked 5v5 attempts. Rings: 160 goals.", fill=GREY, size=11)
    body += text(20, 332, "This season. Net on the right, blue line on the left.", fill=GREY, size=11)
    svg("shot-map.svg", 360, 344, "Where shots come from", body)
    return len(ev)


def goal_heat(d):
    ev = d[(d.state == "EV") & (d.x > 25)].copy()
    s = 3.1
    rink, X, Y = half_rink(20, 40, s)
    body = rink
    cell = 6
    ev["cx"], ev["cy"] = (ev.x // cell) * cell, ((ev.y + 42) // cell) * cell - 42
    g = ev.groupby(["cx", "cy"]).agg(n=("goal", "size"), goals=("goal", "sum"))
    g = g[g.n >= 40]
    top = (g.goals / g.n).max()
    for (cx, cy), r in g.iterrows():
        rate = r.goals / r.n
        body += (f'<rect x="{X(cx):.1f}" y="{Y(cy):.1f}" width="{cell * s:.1f}" height="{cell * s:.1f}" fill="{INK}" '
                 f'opacity="{0.08 + 0.85 * rate / top:.2f}"/>')
    body += f'<rect x="{X(89)}" y="{Y(-3)}" width="{3 * s}" height="{6 * s}" fill="#fff" stroke="{GREY}"/>'
    body += text(20, 316, "Darker = more of the attempts from that spot went in.", fill=GREY, size=11)
    body += text(20, 332, f"Darkest square: about {top:.0%} scored. 5v5, 6-ft squares.", fill=GREY, size=11)
    svg("goal-heat.svg", 360, 344, "How often a shot scores, by spot", body)
    return top


def distance_chart(d):
    ev = d[(d.state == "EV") & (d.x > 0)]
    bins = list(range(0, 65, 5))
    rows = []
    for lo in bins[:-1]:
        m = ev[(ev.dist >= lo) & (ev.dist < lo + 5)]
        rows.append((lo, len(m), m.goal.mean(), m.xg.mean()))
    x = lambda lo: 52 + lo / 60 * 290
    y = lambda p: 214 - p / 0.30 * 170
    body = ""
    for p in (0, .1, .2, .3):
        body += f'<path d="M52 {y(p):.1f}H342" stroke="{LINE}"/>' + text(46, y(p) + 4, f"{p:.0%}", "end", GREY)
    for lo in range(0, 61, 10):
        body += text(x(lo), 230, str(lo), "middle", GREY)
    pts = " ".join(f"{x(lo + 2.5):.1f},{y(p):.1f}" for lo, n, p, _ in rows if n >= 50)
    body += f'<polyline points="{pts}" fill="none" stroke="{GREY}" stroke-width="1.5" stroke-dasharray="4 3"/>'
    for lo, n, p, q in rows:
        if n >= 50:
            body += f'<circle cx="{x(lo + 2.5):.1f}" cy="{y(p):.1f}" r="4" fill="{INK}"/>'
            body += f'<path d="M{x(lo + 2.5) - 5:.1f} {y(q):.1f}h10" stroke="{INK}" stroke-width="2"/>'
    body += text(197, 248, "Distance from the net (feet)", "middle", GREY)
    body += text(150, 50, "Dot: share of attempts that scored", size=11) + text(150, 64, "Tick: what the model said on average", fill=GREY, size=11)
    svg("distance.svg", 360, 258, "Goal chance by distance", body)
    return rows


def calibration(d):
    bins = [(0, .02), (.02, .04), (.04, .08), (.08, .12), (.12, .2), (.2, 1.01)]
    x = lambda q: 70 + q / 0.4 * 250
    body = text(12, 40, "Dot: how often these shots really scored", fill=GREY, size=11)
    out = []
    for i, (lo, hi) in enumerate(bins):
        m = d[(d.xg >= lo) & (d.xg < hi)]
        said, did = m.xg.mean(), m.goal.mean()
        out.append((lo, hi, len(m), said, did))
        yy = 66 + i * 30
        label = f"{lo:.0%}-{min(hi, 1):.0%}" if hi <= 1 else f"{lo:.0%}+"
        body += text(12, yy + 4, label) + f'<path d="M70 {yy}H320" stroke="{LINE}"/>'
        body += f'<path d="M{x(said):.1f} {yy - 8}v16" stroke="{INK}" stroke-width="2"/>'
        body += f'<circle cx="{x(did):.1f}" cy="{yy}" r="5" fill="{INK}"/>' + text(348, yy + 4, f"{did:.1%}", "end")
    body += text(12, 66 + 6 * 30, "Tick: the model's average for the group. All attempts, this season.", fill=GREY, size=11)
    svg("calibration.svg", 360, 66 + 6 * 30 + 16, "Do the percentages hold up?", body)
    return out


def pick_game(d):
    best = None
    for gid, g in d.groupby("game"):
        goals = g.groupby("team").goal.sum()
        xg = g.groupby("team").xg.sum()
        if len(goals) != 2 or goals.sum() < 5:
            continue
        w, l = goals.idxmax(), goals.idxmin()
        if goals[w] == goals[l]:
            continue
        gap = xg[l] - xg[w]
        if gap > 0.8 and (best is None or abs(gap - 1.5) < abs(best[0] - 1.5)):
            best = (gap, gid)
    return best[1] if best else None


def game_chart(d, gid):
    g = d[d.game == gid].sort_values("t")
    teams = list(g.groupby("team").goal.sum().sort_values(ascending=False).index)
    end = max(3600, int(g.t.max()))
    x = lambda t: 40 + t / end * 304
    top = max(g.groupby("team").xg.sum().max(), 1) * 1.1
    y = lambda v: 214 - v / top * 170
    body = ""
    for p in range(0, int(top) + 1):
        body += f'<path d="M40 {y(p):.1f}H344" stroke="{LINE}"/>' + text(34, y(p) + 4, str(p), "end", GREY)
    for k in (0, 1200, 2400, 3600):
        body += text(x(k), 230, f"{k // 60}", "middle", GREY)
    info = []
    for team, dash in zip(teams, ("", "5 3")):
        t = g[g.team == team]
        ts, cum = [0] + list(t.t), [0.0] + list(t.xg.cumsum())
        pts = ""
        for i in range(len(ts)):
            if i:
                pts += f"{x(ts[i]):.1f},{y(cum[i - 1]):.1f} "
            pts += f"{x(ts[i]):.1f},{y(cum[i]):.1f} "
        pts += f"{x(end):.1f},{y(cum[-1]):.1f}"
        body += f'<polyline points="{pts}" fill="none" stroke="{INK}" stroke-width="2" stroke-dasharray="{dash}"/>'
        for r in t[t.goal == 1].itertuples():
            c = t[t.t <= r.t].xg.sum()
            body += f'<circle cx="{x(r.t):.1f}" cy="{y(c):.1f}" r="4.5" fill="#fff" stroke="{INK}" stroke-width="2"/>'
        info.append((team, int(t.goal.sum()), t.xg.sum(), dash))
    for i, (team, gl, xg, dash) in enumerate(info):
        yy = 44 + i * 15
        body += f'<path d="M60 {yy - 4}h22" stroke="{INK}" stroke-width="2" stroke-dasharray="{dash}"/>'
        body += text(90, yy, f"{team}: {gl} goals, {xg:.1f} expected goals", size=11)
    body += text(192, 248, "Minutes played. Rings are goals.", "middle", GREY)
    svg("game.svg", 360, 258, "One game, shot by shot", body)
    return gid, info


def flow():
    steps = ["Play-by-play feed", "One row per shot attempt", "Fix the rink and the direction", "Add the context of each shot",
             "Model per strength state", "A chance for every shot"]
    body = ""
    for i, s in enumerate(steps):
        y = 40 + i * 44
        body += f'<rect x="40" y="{y}" width="280" height="32" rx="6" fill="#f5f8fb" stroke="#c9d0d7"/>' + text(180, y + 21, s, "middle")
        if i < len(steps) - 1:
            body += f'<path d="M180 {y + 32}v12" stroke="{GREY}" stroke-width="1.5"/><path d="M175 {y + 40}l5 5 5-5" fill="none" stroke="{GREY}" stroke-width="1.5"/>'
    svg("pipeline.svg", 360, 40 + len(steps) * 44, "From a feed to a chance", body)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    d = load()
    print("games", d.game.nunique(), "attempts", len(d), "goals", int(d.goal.sum()), "xG", round(d.xg.sum(), 1))
    print("by result", d.groupby("result").size().to_dict(), "by state", d.state.value_counts().to_dict())
    print("EV attempts attacking half", shot_map(d))
    print("hottest cell rate", goal_heat(d))
    for r in distance_chart(d):
        print("dist", r)
    for r in calibration(d):
        print("calib", r)
    gid = pick_game(d)
    print("game", game_chart(d, gid))
    flow()
    print(d[d.game == gid].sort_values("t").head(6).to_string())


if __name__ == "__main__":
    main()
