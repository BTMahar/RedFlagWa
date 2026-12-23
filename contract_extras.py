#!/usr/bin/env python3
"""
Adds records-request details and agency websites to the Red Flags data.
Everything here is free: no API key and no paid services.

Run it right after red_flags.py, every time, because red_flags.py rewrites
the data file. Keep it in the same folder as red_flags.py and agency_sites.py:

    python red_flags.py
    python contract_extras.py

What it adds
------------
1. Public records officers. Each state agency must name a public records
   officer, and the Code Reviser keeps the list (RCW 42.56.580). This
   downloads that list and matches it to the agency names on the page. The
   page uses it for a ready-made public records request asking for the full
   contract and its statement of work.

2. Agency websites, from the state's Government Agency Directory
   (https://wa.gov/agency), for the "Agency website" links on each flag.

Setup (once):  pip install requests rapidfuzz

Files kept in data/
-------------------
    records_officers.html        last downloaded copy of the records directory
    records_overrides.csv        your own fixes: agency,email,officer,page
                                 (agency spelled exactly as it appears on the page)
    records_unmatched.csv        page agencies with no records officer match
    agency_directory.json        last downloaded copy of the agency directory
    agency_sites_overrides.csv   your own fixes: agency,website
    agency_sites_unmatched_red_flags.csv   page agencies with no website match
"""

import argparse
import csv
import html
import json
import re
from datetime import date, datetime
from pathlib import Path

import requests

from agency_sites import agency_sites, flip, match

# Code Reviser's list of public records officers. If the address stops
# working, find the current one from https://leg.wa.gov (Code Reviser,
# Washington State Register) and paste it here; the saved copy is used meanwhile.
DIRECTORY_URL = "https://leg.wa.gov/media/e2za2xis/prolist.htm"
UA = {"User-Agent": "wa-spending-tracker/1.0 (public open-data fetch)"}


def _text(s):
    s = re.sub(r"(?i)<br\s*/?>", " ", s)
    s = re.sub(r"<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", html.unescape(s)).strip()


def parse_directory(page):
    m = re.search(r"as of\s*(\d{1,2}/\d{1,2}/\d{4})", page, re.I)
    as_of = m.group(1) if m else ""
    rows = []
    for tr in re.findall(r"(?is)<tr[^>]*>(.*?)</tr>", page):
        cells = re.findall(r"(?is)<t[dh][^>]*>(.*?)</t[dh]>", tr)
        mail = re.search(r"(?i)mailto:([^\"'<>\s?]+)", tr)
        if len(cells) < 2 or not mail:
            continue
        first = _text(cells[0])
        link = re.search(r"https?://\S+", first)
        agency = re.sub(r"\s+", " ", re.sub(r"https?://\S+", " ", first)).strip()
        if not agency:
            continue
        rows.append({"agency": agency, "officer": _text(cells[1]),
                     "email": html.unescape(mail.group(1)).strip(),
                     "page": link.group(0) if link else ""})
    return as_of, rows


def load_directory(data):
    cache = data / "records_officers.html"
    try:
        r = requests.get(DIRECTORY_URL, headers=UA, timeout=60)
        r.raise_for_status()
        page = r.text
        if "mailto:" not in page:
            raise ValueError("the page has no email links; its address may have changed")
        cache.write_text(page, encoding="utf-8")
        fetched = date.today().isoformat()
    except Exception as e:
        if not cache.exists():
            print(f"records directory: download failed ({e}) and there's no saved copy")
            return None
        print(f"records directory: download failed ({e}); using the saved copy")
        page = cache.read_text(encoding="utf-8")
        fetched = datetime.fromtimestamp(cache.stat().st_mtime).date().isoformat()
    as_of, rows = parse_directory(page)
    print(f"records directory: {len(rows)} agencies (designations as of {as_of or 'unknown date'})")
    return as_of, fetched, rows


def load_overrides(data):
    p = data / "records_overrides.csv"
    if not p.exists():
        p.write_text("agency,email,officer,page\n", encoding="utf-8")
        return {}
    out = {}
    with p.open(encoding="utf-8-sig", newline="") as fh:
        for r in csv.DictReader(fh):
            a = (r.get("agency") or "").strip()
            e = (r.get("email") or "").strip()
            pg = (r.get("page") or "").strip()
            if a and (e or pg):
                out[a] = {"office": a, "officer": (r.get("officer") or "").strip(), "email": e, "page": pg}
    return out


def page_agencies(out):
    names = set()
    for rows in (out.get("checks") or {}).values():
        for r in rows or []:
            if r.get("agency"):
                names.add(r["agency"])
            names.update(r.get("agencies") or [])
    for by_ag in (out.get("contracts") or {}).values():
        names.update(by_ag.keys())
    names.update((out.get("meta") or {}).get("agencies") or [])  # every agency on the spreadsheet pages
    return names


def add_records(out, data, names):
    got = load_directory(data)
    as_of, fetched, directory = got if got else ("", "", [])
    overrides = load_overrides(data)
    found, unmatched = match([n for n in names if n not in overrides], directory,
                             value=lambda d: d["email"].lower())
    records = {n: {"office": flip(d["agency"]), "officer": d["officer"], "email": d["email"], "page": d["page"]}
               for n, d in found.items()}
    records.update({n: v for n, v in overrides.items() if n in names})
    out["records"] = records
    out["records_meta"] = {"source": DIRECTORY_URL, "as_of": as_of, "fetched": fetched}
    with (data / "records_unmatched.csv").open("w", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["agency", "email", "officer", "page"])
        for n in unmatched:
            w.writerow([n, "", "", ""])
    msg = f"records officers: matched {len(records)} of {len(names)} agencies"
    if unmatched:
        msg += f"; unmatched listed in {data / 'records_unmatched.csv'}"
    print(msg)


def main():
    ap = argparse.ArgumentParser(description="Add records officers and agency websites to flags_data.")
    ap.add_argument("--data", default="data")
    ap.add_argument("--out", default="docs")
    a = ap.parse_args()
    data, dest = Path(a.data), Path(a.out)
    data.mkdir(parents=True, exist_ok=True)
    f = dest / "flags_data.json"
    if not f.exists():
        raise SystemExit(f"{f} not found. Run python red_flags.py first.")
    out = json.loads(f.read_text(encoding="utf-8"))
    out.pop("contract_docs", None)  # from an earlier version; no longer used
    names = page_agencies(out)
    add_records(out, data, names)
    out["agency_sites"] = agency_sites(names, data, "red_flags")
    text = json.dumps(out, separators=(",", ":"), default=str)
    f.write_text(text, encoding="utf-8")
    extras = {k: out[k] for k in ("records", "records_meta", "agency_sites")}
    (dest / "sheet_extras.js").write_text("window.SHEET_EXTRAS=" + json.dumps(extras, ensure_ascii=False, separators=(",", ":"))
                                          + ";\n", encoding="utf-8")
    print(f"updated {f} and {dest / 'sheet_extras.js'}")


if __name__ == "__main__":
    main()