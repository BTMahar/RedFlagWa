#!/usr/bin/env python3
"""
Climate law check: adds up the Climate awards data against the spending shares
in RCW 70A.65 and writes docs/law_data.js, which climate_law.html reads.

cca.py runs this at the end of every build. To run it alone (no download):

    python law_check.py

Only spending shares are tested. The law's deposit rules (what goes into each
account) can't be tested, because the state's data lists spending, not deposits.

Shares are worked out for each fiscal year (July to June), because RCW
70A.65.230 says "each year" until July 2027 and "each biennium" after that.

The split between formal Tribal resolutions and other Tribal support comes from
Ecology's yearly reports: REPORTED below for 2024 and 2025, and the Excel
supplement (data/raw/2614103other*.xlsx) for 2026. A year's split is used only
when it adds up to the dashboard's total; otherwise it is left out.
"""

import argparse
import json
from collections import defaultdict
from pathlib import Path

import pandas as pd

# accounts RCW 70A.65.230 names; 26M and 26N were named until they closed in 2025
NAMED = {"26A", "26C", "26D", "26E", "26M", "26N"}
# (formal Tribal resolution, other Tribal support) from page 51 of Ecology's
# fiscal year 2025 report, publication 25-14-107, updated March 2026
REPORTED = {"2024": (1301363, 0), "2025": (53749818, 57504169)}


def code(account):
    return account.rsplit(" - ", 1)[-1]


def total(rows):
    return {"amt": round(sum(r["amt"] for r in rows)), "ocb": round(sum(r["ocba"] or 0 for r in rows)),
            "tribe": round(sum(r["tra"] or 0 for r in rows)), "n": len(rows)}


def group(rows, key):
    g = defaultdict(list)
    for r in rows:
        g[key(r)].append(r)
    return {k: total(v) for k, v in sorted(g.items())}


def supplement(data):
    """(spent, formal, other) for fiscal year 2026 from Ecology's Excel supplement, or None."""
    files = sorted((data / "raw").glob("2614103other*.xlsx"))
    if not files:
        return None
    d = pd.read_excel(files[-1], header=3)
    col = lambda s: pd.to_numeric(d[next(c for c in d.columns if s in str(c))], errors="coerce").sum()
    try:
        return tuple(round(col(s)) for s in
                     ("Expenditure Amount", "formally supported by Tribal resolution", "through other methods"))
    except StopIteration:
        print("  law check: the supplement's columns changed; leaving it out")
        return None


def write(dest, data):
    src = json.loads((dest / "cca_data.json").read_text(encoding="utf-8"))
    rows = src["rows"]
    split = dict(REPORTED)
    # The dashboard labels fiscal year 2026 "2025-27". Call it 2026 only while the
    # total equals Ecology's 2026 report; later years will be mixed in under that label.
    sup, new = supplement(data), total([r for r in rows if r["fy"] == "2025-27"])
    is26 = bool(sup) and abs(sup[0] - new["amt"]) <= 100
    if is26:
        split["2026"] = sup[1:]
    elif new["n"]:
        print("  law check: '2025-27' no longer equals the fiscal year 2026 report; showing it as 2025-27")
    year = lambda r: "2026" if is26 and r["fy"] == "2025-27" else r["fy"]
    fy = group(rows, year)
    now = max(fy)
    res = {}
    for y, (formal, other) in split.items():
        if y in fy and abs(formal + other - fy[y]["tribe"]) <= 100:
            res[y] = {"formal": formal, "other": other}
        else:
            print(f"  law check: the Tribal split for {y} doesn't match the dashboard; leaving it out")
    out = {
        "fetched": src["meta"]["fetched"], "now": now, "all": total(rows), "fy": fy,
        "named": group([r for r in rows if code(r["ac"]) in NAMED], year),
        "acct": {y: group([r for r in rows if year(r) == y], lambda r: code(r["ac"])) for y in fy},
        "ag": group([r for r in rows if year(r) == now], lambda r: r["ag"]),
        "res": res,
    }
    (dest / "law_data.js").write_text("window.LAW_DATA=" + json.dumps(out, separators=(",", ":")) + ";\n",
                                      encoding="utf-8")
    p = fy[now]
    print(f"law check: {now}: {p['ocb'] / p['amt']:.1%} to overburdened communities, "
          f"{p['tribe'] / p['amt']:.1%} with Tribal support; wrote {dest / 'law_data.js'}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Compare Climate Commitment Act spending with the shares in the law.")
    ap.add_argument("--data", default="data")
    ap.add_argument("--out", default="docs")
    a = ap.parse_args()
    write(Path(a.out), Path(a.data))
