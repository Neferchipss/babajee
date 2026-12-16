"""Usability score per design and round. Usage: python score.py [screens.json ...]
screens json = output of measure-screens.js saved as screens-r<N>.json"""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from tasks import TASKS, SAFETY_ISSUES, X

def steps(v):
    return 15 if v == X else v

def score(rnd):
    shots = Path(__file__).parent / f"screens-r{rnd}.json"
    screens = json.loads(shots.read_text()) if shots.exists() else []
    res = {}
    for i, look in enumerate(("legacy", "aronium")):
        vals = [t[3][rnd][i] for t in TASKS if rnd in t[3]]
        could = sum(t[2] for t in TASKS)
        total = sum(steps(v) for v in vals)
        dead = sum(1 for v in vals if v == X)
        code = "L" if look == "legacy" else "A"
        safe = sum(1 for _, d, f, x in SAFETY_ISSUES if code in d and f <= rnd and (x is None or x > rnd))
        rows = [r for r in screens if r["look"] == ("current" if look == "legacy" else "aronium")]
        checks = sum(sum(bool(r[k]) for k in ("contrast", "targets", "disabled", "phoneFit", "phoneText")) for r in rows)
        n = 5 * len(rows) or 1
        parts = {
            "steps": 40 * min(1, could / total),
            "dead_ends": 25 * max(0, 1 - dead / 20),
            "safety": 15 * max(0, 1 - safe / 40),
            "screens": 20 * checks / n,
        }
        res[look] = {"score": round(sum(parts.values()), 1), "parts": {k: round(v, 1) for k, v in parts.items()},
                     "total_steps": total, "could_be": could, "dead_ends": dead, "safety_issues": safe,
                     "screen_checks": f"{checks}/{n}"}
    return res

if __name__ == "__main__":
    rounds = sorted({r for t in TASKS for r in t[3]})
    print(json.dumps({r: score(r) for r in rounds}, indent=1))
