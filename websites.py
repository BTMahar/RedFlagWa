#!/usr/bin/env python3
"""
Vendor website lookup: for each company vendor, guess likely web addresses
from its name (acmeconsulting.com, acme-consulting.org, ...), see which ones
answer, and accept one only if the page actually mentions the company.

Results are kept in data/websites.csv, so later runs only check vendors that
are new. Delete that file to check everyone again.

Limits: a company whose site has an unusual address (initials, a brand name)
won't be found, and an unrelated site that happens to use the guessed address
and mention the same words can be taken as the company's. That's why a missing
site isn't a flag, and why known sites can be set in data/vendor_sites_overrides.csv.

Usage (normally run by red_flags.py --websites):
  python websites.py --data data
"""

import argparse
import concurrent.futures as cf
import re
import socket
import time
from pathlib import Path

import pandas as pd
import requests

TLDS = ["com", "org", "net", "us"]
DROP = {"AND", "OF", "THE", "FOR", "A", "AN", "AT", "IN", "DBA"}
GENERIC = {"SERVICES", "SERVICE", "GROUP", "CENTER", "COMPANY", "ASSOCIATES", "ENTERPRISES", "SOLUTIONS",
           "NORTHWEST", "WASHINGTON", "WA", "PACIFIC", "AMERICA", "AMERICAN", "NATIONAL", "INTERNATIONAL",
           "CONSULTING", "MANAGEMENT", "SYSTEMS", "TECHNOLOGIES", "PARTNERS", "INSTITUTE", "FOUNDATION"}
PARKED = re.compile(r"domain (is|may be) for sale|buy this domain|parked free|this domain is parked|"
                    r"godaddy|hugedomains|sedo\.com|dan\.com|afternic|domain name is available|"
                    r"future home of|coming soon|account suspended|default web site page|"
                    r"it works!|welcome to nginx|index of /", re.I)
UA = {"User-Agent": "Mozilla/5.0 (compatible; wa-spending-tracker/1.0; website check)"}
socket.setdefaulttimeout(5)


def tokens(vkey):
    return [t for t in vkey.split() if t not in DROP]


def candidates(vkey):
    t = tokens(vkey)
    if not t:
        return []
    stems = ["".join(t)]
    if len(t) > 1:
        stems.append("-".join(t))
    if len(t) >= 3:
        stems.append("".join(t[:2]))
    if len(t) >= 2 and t[-1] in GENERIC:
        stems.append("".join(t[:-1]))
    initials = "".join(w[0] for w in t)
    if len(t) >= 3 and len(initials) >= 3:
        stems.append(initials)
    seen, out = set(), []
    for s in stems:
        s = s.lower()
        if 3 <= len(s) <= 63 and s not in seen:
            seen.add(s)
            out += [f"{s}.{tld}" for tld in TLDS]
    return out


def resolves(domain):
    try:
        socket.getaddrinfo(domain, 443)
        return True
    except OSError:
        return False


def mentions(text, vkey):
    """Does the page talk about this company? Needs the distinctive words."""
    page = re.sub(r"[^A-Z0-9 ]", " ", text.upper())
    page = " " + re.sub(r"\s+", " ", page) + " "
    t = tokens(vkey)
    if " " + " ".join(t) + " " in page:
        return True
    words = [w for w in t if len(w) >= 3 and w not in GENERIC] or [w for w in t if len(w) >= 3]
    if not words:
        return False
    hit = sum(1 for w in words if f" {w} " in page)
    return hit == len(words) if len(words) <= 2 else hit / len(words) >= 0.67


def fetch(domain):
    for scheme in ("https", "http"):
        try:
            r = requests.get(f"{scheme}://{domain}", headers=UA, timeout=8, allow_redirects=True)
            if r.status_code < 400 and "html" in r.headers.get("content-type", "html"):
                return r.url, r.text[:150_000]
        except requests.RequestException:
            continue
    return None, None


def check(vkey):
    tried = 0
    for d in candidates(vkey):
        if not resolves(d):
            continue
        tried += 1
        url, text = fetch(d)
        if not text or PARKED.search(text[:20_000]):
            continue
        if mentions(text, vkey):
            return {"vkey": vkey, "website": url, "domains_answering": tried}
    return {"vkey": vkey, "website": "", "domains_answering": tried}


def run(vkeys, cache_path, workers=48):
    cache = pd.read_csv(cache_path, dtype=str, keep_default_na=False) if Path(cache_path).exists() else \
        pd.DataFrame(columns=["vkey", "website", "domains_answering", "checked"])
    todo = sorted(set(vkeys) - set(cache["vkey"]))
    print(f"website check: {len(todo):,} vendors to check ({len(cache):,} already in {cache_path})")
    rows, t0 = [], time.time()
    with cf.ThreadPoolExecutor(workers) as ex:
        for i, res in enumerate(ex.map(check, todo), 1):
            res["checked"] = time.strftime("%Y-%m-%d")
            rows.append(res)
            if i % 500 == 0 or i == len(todo):
                part = pd.concat([cache, pd.DataFrame(rows)], ignore_index=True)
                part.to_csv(cache_path, index=False)
                found = sum(1 for r in rows if r["website"])
                print(f"  {i:,}/{len(todo):,} checked, {found:,} with a site found, {time.time() - t0:.0f}s")
    out = pd.concat([cache, pd.DataFrame(rows)], ignore_index=True) if rows else cache
    out.to_csv(cache_path, index=False)
    return out


if __name__ == "__main__":
    import red_flags as rf
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="data")
    ap.add_argument("--min", type=float, default=rf.FLOOR, help="only vendors paid at least this much")
    a = ap.parse_args()
    cb = rf.load_checkbook(Path(a.data))
    paid = cb[~cb["person"] & ~cb["gov"]].groupby("vkey")["Amount"].sum()
    run(list(paid[paid >= a.min].index), Path(a.data) / "websites.csv")
