"""2025-26: not in the voting file, so never used in fitting. Winners from the NHL's June 2026 announcements."""
import numpy as np, backtest as b

WINNERS = {"hart": "nikita kucherov", "norris": "zach werenski", "vezina": "andrei vasilevskiy", "calder": "matthew schaefer", "selke": "nick suzuki"}
full, dec = b.load("full"), b.load("dec1")
for a, name in WINNERS.items():
    seas = {}
    for yr in b.YEARS:
        c, X, _ = b.candidates(a, yr, *full); y, _, _ = b.target(a, yr, c); seas[yr] = (X.values, y / y.sum())
    w = b.fit(list(seas.values()), 1.0)
    for label, data in (("full season", full), ("Dec 1", dec)):
        c, X, base = b.candidates(a, 2026, *data)
        p = b.softmax(X.values @ w); order = np.argsort(-p)
        place = [i for i, j in enumerate(order) if c.key[j] == name]
        print(f"{a:7s} {label:11s} winner {name}: model place {place[0] + 1 if place else '-'} | model top 3: "
              + ", ".join(f"{c['name'][j]} {p[j]:.0%}" for j in order[:3]) + f" | simple rule: {c['name'][int(np.argmax(base))]}")
