"""
Official websites for Washington State agencies, for the "Agency website"
links on the site's pages. Free: it reads the state's Government Agency
Directory at https://wa.gov/agency. No API key and no paid services.

Used by contract_extras.py (Red flags page) and cca.py (Climate awards page).
Keep it in the same folder as red_flags.py.

How it works: it collects every link on the directory pages that goes to an
outside website, uses the link's text as the agency name, and matches those
names to the agency names in our data. A name only gets a link on an exact
match, or a close match where one directory entry clearly wins; anything
else is left without a link rather than guessed. The page then shows a
"Find agency website" search link instead.

Your own fixes: data/agency_sites_overrides.csv, columns agency,website
(agency spelled exactly as it appears on the page). Names that couldn't be
matched are written to data/agency_sites_unmatched_<page>.csv.
"""

import csv
import html
import json
import re

from datetime import date
from pathlib import Path
from urllib.parse import urljoin, urlparse

import requests

from red_flags import agency_key

DIRECTORY = "https://wa.gov/agency"
UA = {"User-Agent": "wa-spending-tracker/1.0 (public open-data fetch)"}
SKIP_HOSTS = {"wa.gov", "www.wa.gov"}
SOCIAL = ("facebook.com", "twitter.com", "x.com", "instagram.com", "youtube.com", "linkedin.com",
          "flickr.com", "bsky.app", "threads.net", "tiktok.com")
REFRESH_DAYS = 7


def flip(name):
    """'Gambling Commission, Washington State' -> 'Washington State Gambling Commission'."""
    if ", " in name:
        a, b = name.rsplit(", ", 1)
        return f"{b} {a}"
    return name


def match(names, entries, value):
    """Match our agency names to directory entries ({'agency': ...}).
    Exact key first, then a close match only when one entry clearly wins.
    Entries whose keys collide with different values are dropped."""
    from rapidfuzz import fuzz, process
    by_key = {}
    for d in entries:
        k = agency_key(flip(d["agency"]))
        if not k:
            continue
        if k in by_key:
            if by_key[k] is not None and value(by_key[k]) != value(d):
                by_key[k] = None
        else:
            by_key[k] = d
    keys = [k for k, v in by_key.items() if v]
    found, unmatched = {}, []
    for n in sorted(names):
        k = agency_key(n)
        d = by_key.get(k)
        if d is None and k and k not in by_key and keys:
            hits = process.extract(k, keys, scorer=fuzz.token_sort_ratio, limit=2)
            if hits and hits[0][1] >= 92 and (len(hits) == 1 or hits[1][1] < hits[0][1]):
                d = by_key[hits[0][0]]
        if d:
            found[n] = d
        else:
            unmatched.append(n)
    return found, unmatched


def _parse(page, base):
    out = []
    for href, inner in re.findall(r'(?is)<a\b[^>]*?href\s*=\s*["\']([^"\']+)["\'][^>]*>(.*?)</a>', page):
        name = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", inner))).strip()
        url = urljoin(base, html.unescape(href).strip())
        p = urlparse(url)
        host = (p.hostname or "").lower()
        if p.scheme not in ("http", "https") or host in SKIP_HOSTS:
            continue
        if any(host == s or host.endswith("." + s) for s in SOCIAL):
            continue
        if len(name) < 4 or not re.search(r"[A-Za-z]", name) or name.lower().startswith(("http", "www.")):
            continue
        out.append({"agency": name, "website": url})
    return out


def load_directory(data):
    cache = data / "agency_directory.json"
    if cache.exists() and (date.today() - date.fromtimestamp(cache.stat().st_mtime)).days < REFRESH_DAYS:
        return json.loads(cache.read_text(encoding="utf-8"))
    # The directory is one list shown a page at a time ("Showing 1 to 60 of 197 entries").
    entries, failed, page, total, per = [], 0, 1, None, 60
    while page <= 50:
        u = f"{DIRECTORY}?delta={per}&start={page}"
        try:
            r = requests.get(u, headers=UA, timeout=60)
            r.raise_for_status()
            entries += _parse(r.text, u)
            m = re.search(r"of\s+([\d,]+)\s+entries", r.text)
            total = int(m.group(1).replace(",", "")) if m else total
        except Exception:
            failed += 1
        if total is None or page * per >= total:
            break
        page += 1
    seen, uniq = set(), []
    for e in entries:
        t = (e["agency"], e["website"])
        if t not in seen:
            seen.add(t)
            uniq.append(e)
    if uniq:
        cache.write_text(json.dumps(uniq), encoding="utf-8")
        return uniq
    if cache.exists():
        print("agency directory: no links found this time; using the saved copy")
        return json.loads(cache.read_text(encoding="utf-8"))
    print(f"agency directory: no website links found at {DIRECTORY} ({failed} pages failed to load)")
    return []


def load_overrides(data):
    p = data / "agency_sites_overrides.csv"
    if not p.exists():
        p.write_text("agency,website\n", encoding="utf-8")
        return {}
    out = {}
    with p.open(encoding="utf-8-sig", newline="") as fh:
        for r in csv.DictReader(fh):
            a, w = (r.get("agency") or "").strip(), (r.get("website") or "").strip()
            if a and re.match(r"(?i)^https?://", w):
                out[a] = w
    return out


def agency_sites(names, data, page):
    """Return {agency name: website} for the names that could be matched."""
    data = Path(data)
    over = load_overrides(data)
    found, unmatched = match([n for n in names if n not in over], load_directory(data),
                             value=lambda d: d["website"])
    sites = {n: d["website"] for n, d in found.items()}
    sites.update({n: w for n, w in over.items() if n in names})
    with (data / f"agency_sites_unmatched_{page}.csv").open("w", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["agency", "website"])
        for n in unmatched:
            w.writerow([n, ""])
    print(f"agency websites ({page}): {len(sites)} of {len(names)} agencies"
          + (f"; unmatched listed in {data / f'agency_sites_unmatched_{page}.csv'}" if unmatched else ""))
    return sites