#!/usr/bin/env python3
"""
Climate Commitment Act (CCA) awards, for the Climate awards page.

Downloads every record behind the state's CCA dashboard (published by OFM on
ArcGIS) and writes docs/cca_data.json and docs/cca_data.js, which
climate_awards.html reads. It also adds:
  - each agency's website, from the state's Government Agency Directory;
  - what Open Checkbook shows the same agency paid the same recipient in the
    same fiscal year or budget period (all fund sources), from the checkbook
    files that red_flags.py downloads into data/.
Free: no API key and no paid services.

Run it after red_flags.py, from the same folder as red_flags.py and agency_sites.py:

    python cca.py                 # download and build
    python cca.py --offline       # rebuild from the last download in data/
    python cca.py --layer URL     # use a different data layer

Source
------
Dashboard: https://climate.wa.gov/washington-climate-action-work/cca-dashboard-how-climate-commitment-act-funds-are-invested
Its public data layer (fields confirmed 9 Dec 2026):
  https://services.arcgis.com/bCYnGqM4FMTBSjd1/arcgis/rest/services/CCA2527/FeatureServer/0
If OFM moves the data to a new layer, put the new address in LAYER below or
pass --layer. The layer returns at most 1,000 records per request, so this
pages through them.

Open Checkbook match
--------------------
Recipients are matched to Checkbook vendors by name, the same way red_flags.py
matches vendors, and agencies by name. The 2025-27 checkbook files cover
fiscal years 2026 and 2027; VendorPayments2325.xlsx, if present, adds 2024 and
2025 (its four needed columns are saved to data/prior_checkbook_2023_25.csv so
later runs are quick). Awards labeled with a budget period such as "2025-27"
are compared with both of its fiscal years together. An award whose period
isn't over in the loaded data gets "cbpart", and the page shows its payments
as "so far" without flagging it. A recipient spelled differently in Checkbook
won't match.

Privacy
-------
Payees who are individual people are shown by name like any other recipient,
following SHOW_INDIVIDUALS in red_flags.py. With it set to False they are shown as
"Individual (name withheld)", with no description, and not matched to Checkbook.
Map coordinates are not copied.

Needs: pip install pandas requests rapidfuzz gender-guesser
"""

import argparse
import json
import re
import time
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd
import requests

from agency_sites import agency_sites, match
import law_check
from red_flags import SHOW_INDIVIDUALS, is_individual, load_checkbook, norm

LAYER = "https://services.arcgis.com/bCYnGqM4FMTBSjd1/arcgis/rest/services/CCA2527/FeatureServer/0"
DASHBOARD = ("https://climate.wa.gov/washington-climate-action-work/"
             "cca-dashboard-how-climate-commitment-act-funds-are-invested")
REPORT = "https://apps.ecology.wa.gov/publications/SummaryPages/2614103.html"
FIELDS = ["ObjectId", "FYBienn", "Agency", "AppropTitle", "CCAAccount", "ExpAmount", "PassThruRecip",
          "ProjDescrip", "ClimateRes", "FutureGHG", "EnergyAfford", "OCB", "OCBAmount", "OCBBenefit",
          "TribeSupport", "TribeAmount", "GHGReduced", "ProjectTags"]
UA = {"User-Agent": "wa-spending-tracker/1.0 (public open-data fetch)"}
PAGE = 1000
DESC_LIMIT = 500
HIDDEN = "Individual (name withheld)"


def fetch(layer):
    rows, off = [], 0
    s = requests.Session()
    s.headers.update(UA)
    while True:
        params = {"where": "1=1", "outFields": ",".join(FIELDS), "returnGeometry": "false", "f": "json",
                  "orderByFields": "ObjectId", "resultOffset": off, "resultRecordCount": PAGE}
        for i in range(5):
            try:
                r = s.get(layer.rstrip("/") + "/query", params=params, timeout=120)
                r.raise_for_status()
                res = r.json()
                break
            except (requests.RequestException, ValueError) as e:
                if i == 4:
                    raise
                wait = 10 * 2 ** i
                print(f"  {e.__class__.__name__}; retrying in {wait}s")
                time.sleep(wait)
        if "error" in res:
            raise RuntimeError(f"the data layer returned an error: {res['error']}")
        feats = res.get("features", [])
        rows += [f.get("attributes", {}) for f in feats]
        print(f"  {len(rows):,} records")
        if not feats or (not res.get("exceededTransferLimit") and len(feats) < PAGE):
            break
        off += len(feats)
    return pd.DataFrame(rows, columns=FIELDS)


def text(x, limit=None):
    if x is None or (isinstance(x, float) and pd.isna(x)):
        return ""
    s = re.sub(r"\s+", " ", str(x)).strip()
    if s.lower() in ("nan", "none", "null"):
        return ""
    if limit and len(s) > limit:
        s = s[:limit - 1].rstrip() + "…"
    return s


def number(x):
    try:
        v = float(x)
    except (TypeError, ValueError):
        return None
    return None if pd.isna(v) else v


def build(df, fetched, layer):
    names = df["PassThruRecip"].map(text)
    people = {n for n in names.unique() if n and is_individual(n)}
    rows = []
    for r in df.to_dict("records"):
        rec = text(r.get("PassThruRecip"))
        hide = (not SHOW_INDIVIDUALS) and rec in people
        amt = number(r.get("ExpAmount")) or 0
        rows.append({
            "id": int(r["ObjectId"]) if number(r.get("ObjectId")) is not None else None,
            "fy": text(r.get("FYBienn")), "ag": text(r.get("Agency")), "ap": text(r.get("AppropTitle")),
            "ac": text(r.get("CCAAccount")), "amt": round(amt),
            "rec": HIDDEN if hide else rec,
            "desc": "" if hide else text(r.get("ProjDescrip"), DESC_LIMIT),
            "cr": text(r.get("ClimateRes"), 200), "fg": text(r.get("FutureGHG"), 200),
            "ea": text(r.get("EnergyAfford"), 200),
            "ocb": text(r.get("OCB"), 60), "ocba": number(r.get("OCBAmount")), "ocbb": text(r.get("OCBBenefit"), 300),
            "tr": text(r.get("TribeSupport"), 60), "tra": number(r.get("TribeAmount")),
            "ghg": number(r.get("GHGReduced")), "tags": text(r.get("ProjectTags"), 200),
        })
    meta = {
        "fetched": fetched, "built_at": datetime.now(timezone.utc).isoformat(timespec="minutes"),
        "records": len(rows), "total": round(sum(r["amt"] for r in rows)),
        "people_hidden": 0 if SHOW_INDIVIDUALS else len(people), "people_shown": len(people) if SHOW_INDIVIDUALS else 0, "layer": layer, "dashboard": DASHBOARD, "report": REPORT,
    }
    return {"meta": meta, "rows": rows}


def load_prior_checkbook(data):
    """Open Checkbook 2023-25 (fiscal years 2024 and 2025): FY, Agency, vkey, Amount."""
    x = data / "VendorPayments2325.xlsx"
    if not x.exists():
        return None
    c = data / "prior_checkbook_2023_25.csv"
    if c.exists() and c.stat().st_mtime >= x.stat().st_mtime:
        p = pd.read_csv(c, dtype={"Agency": str, "Vendor": str})
    else:
        cols = ["FY", "Agency", "Vendor", "Amount"]
        p = pd.concat([df[cols] for df in pd.read_excel(x, sheet_name=None, usecols=cols).values()],
                      ignore_index=True)
        p.to_csv(c, index=False)
    p["Agency"] = p["Agency"].fillna("").astype(str).str.strip()
    p["vkey"] = p["Vendor"].fillna("").astype(str).str.strip().map(norm)
    return p[["FY", "Agency", "vkey", "Amount"]]


def award_fys(label):
    """Fiscal years an award's year label covers: '2025' -> [2025], '2025-27' -> [2026, 2027]."""
    s = str(label).strip()
    m = re.fullmatch(r"(\d{4})\s*-\s*(\d{2}|\d{4})", s)
    if m:
        y = int(m.group(1))
        return list(range(y + 1, y + 3))
    try:
        return [int(float(s))]
    except ValueError:
        return []


def add_checkbook(out, data):
    """Add cbag (paid by the same agency) and cbany (paid by any agency) to
    each award, for the same recipient and fiscal year, all fund sources."""
    meta = out["meta"]
    meta["checkbook_fys"] = []
    if not list(data.glob("checkbook_fy_*.csv")):
        print("open checkbook: no checkbook files in data/ (run python red_flags.py --fetch first); skipping the match")
        return
    cb = load_checkbook(data)
    through = cb["ym"].max()
    cb = cb[["FY", "Agency", "vkey", "Amount"]]
    prior = load_prior_checkbook(data)
    if prior is not None:
        cb = pd.concat([prior, cb], ignore_index=True)
    cb["FY"] = pd.to_numeric(cb["FY"], errors="coerce")
    cb = cb.dropna(subset=["FY"])
    cb["FY"] = cb["FY"].astype(int)
    fys = sorted(cb["FY"].unique().tolist())
    by_agency = cb.groupby(["Agency", "vkey", "FY"])["Amount"].sum().to_dict()
    by_any = cb.groupby(["vkey", "FY"])["Amount"].sum().to_dict()
    vkeys = set(cb["vkey"].unique())
    found, unmatched = match({r["ag"] for r in out["rows"] if r["ag"]},
                             [{"agency": a} for a in cb["Agency"].unique()], value=lambda d: d["agency"])
    agmap = {k: v["agency"] for k, v in found.items()}
    compared = named = 0
    partial = 0
    for r in out["rows"]:
        years = award_fys(r["fy"])
        if not years or any(y not in fys for y in years) or not r["rec"] or r["rec"] == HIDDEN:
            continue
        vk = norm(r["rec"])
        compared += 1
        r["cbname"] = vk in vkeys
        named += r["cbname"]
        r["cbany"] = round(sum(by_any.get((vk, y), 0) for y in years))
        if r["ag"] in agmap:
            r["cbag"] = round(sum(by_agency.get((agmap[r["ag"]], vk, y), 0) for y in years))
        if through < f"{max(years)}-06":  # fiscal year ends in June
            r["cbpart"] = True
            partial += 1
    meta["checkbook_fys"] = fys
    meta["checkbook_through"] = through
    meta["checkbook_agencies_unmatched"] = unmatched
    print(f"open checkbook: fiscal years {fys}; {compared:,} awards compared, recipient name found in Checkbook "
          f"for {named:,} ({partial:,} still in progress, not flagged); "
          f"agencies matched {len(agmap)} of {len(agmap) + len(unmatched)}")
    if unmatched:
        print("  agencies not matched to Checkbook: " + "; ".join(unmatched[:10]) + (" ..." if len(unmatched) > 10 else ""))


def link_pages(dest):
    """Point the menu links at the real page files in the docs folder."""
    pages = list(dest.glob("*.html"))
    red = "index.html" if (dest / "index.html").exists() else \
        next((p.name for p in pages if "<h1>Red flags</h1>" in p.read_text(encoding="utf-8")), None)
    climate = dest / "climate_awards.html"
    for p in pages:
        h = p.read_text(encoding="utf-8")
        new = h
        if climate.exists():
            new = new.replace('<a href="#">Climate awards</a>', '<a href="climate_awards.html">Climate awards</a>')
        if red:
            new = re.sub(r'<a href="[^"]*" data-nav="redflags">', f'<a href="{red}" data-nav="redflags">', new)
        if new != h:
            p.write_text(new, encoding="utf-8")
    if not climate.exists():
        print(f"note: copy climate_awards.html into {dest} so the menu can link to it")


def main():
    ap = argparse.ArgumentParser(description="Build the Climate awards page data from the state's CCA dashboard.")
    ap.add_argument("--data", default="data")
    ap.add_argument("--out", default="docs")
    ap.add_argument("--layer", default=LAYER)
    ap.add_argument("--offline", action="store_true", help="use the last download instead of fetching")
    a = ap.parse_args()
    data, dest = Path(a.data), Path(a.out)
    data.mkdir(parents=True, exist_ok=True)
    dest.mkdir(parents=True, exist_ok=True)
    raw = data / "cca_awards.csv"
    if a.offline:
        if not raw.exists():
            raise SystemExit(f"{raw} not found; run without --offline first")
        df = pd.read_csv(raw, low_memory=False)
        fetched = datetime.fromtimestamp(raw.stat().st_mtime).date().isoformat()
    else:
        print(f"CCA dashboard data: {a.layer}")
        df = fetch(a.layer)
        df.to_csv(raw, index=False)
        fetched = datetime.now().date().isoformat()
    out = build(df, fetched, a.layer)
    add_checkbook(out, data)
    out["agency_sites"] = agency_sites({r["ag"] for r in out["rows"] if r["ag"]}, data, "climate")
    s = json.dumps(out, separators=(",", ":"), default=str)
    (dest / "cca_data.json").write_text(s, encoding="utf-8")
    (dest / "cca_data.js").write_text("window.CCA_DATA=" + s + ";\n", encoding="utf-8")
    link_pages(dest)
    law_check.write(dest, data)
    m = out["meta"]
    print(f"{m['records']:,} CCA records, ${m['total']:,} total; individual payees shown: {m['people_shown']:,}, hidden: {m['people_hidden']:,}")
    print(f"wrote {dest / 'cca_data.js'} ({len(s) / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()