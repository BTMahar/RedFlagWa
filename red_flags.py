#!/usr/bin/env python3
"""
Build the data behind the Red Flags page from the files fetch_wa_spending.py
downloads into data/.

It does NOT apply the final cut-offs (the dollar range, the June multiple,
and so on). It keeps every candidate above a low floor, with the numbers each
check needs, and the page applies the cut-offs live so readers can change them.

Each flag also carries, for the page's filters and contract panel:
  vk     the vendor's matching key
  kind   vendor kind guessed from words in the name (Inc, LLC, Foundation...)
  cats   the Checkbook spending categories the vendor was mostly paid under
and the output has a "contracts" lookup: the Agency Contracts records for
every flagged vendor, grouped by agency.

Output: docs/flags_data.json, and docs/sheet_pay.js, sheet_contracts.js and
sheet_detail.js, which the spreadsheet pages load (scripts, so the pages also
work when opened straight from disk). See sheets.py and matching.py.

Needs, in data/ (--fetch downloads all of them; fetch_wa_spending.py also
makes the first two):
  checkbook_fy_*.csv           Open Checkbook 2025-27
  master_contract_sales.csv    data.wa.gov n8q6-4twj
  agency_contracts_fy*.csv     agency contracts FY2019-FY2026  (--fetch gets them)
  VendorPayments2325.xlsx      Open Checkbook 2023-25          (--fetch gets it)

Note: data.wa.gov agvw-ch2s is NOT agency contracts. It is Amazon Business
purchase data. The FY2026 agency contracts are sdx6-a8b8.

Usage:
  pip install pandas openpyxl requests rapidfuzz gender-guesser
  python red_flags.py --fetch         # get missing files, refresh FY2026, build
  python red_flags.py                 # build from what's in data/
  python red_flags.py --data data --out docs
"""

import argparse
import json
import re
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

import sheets
from matching import HOW, MATCH_AT, match_vendors

# ---------------------------------------------------------------- settings
# Floors for what gets kept as a candidate. The page's sliders can't go lower
# than these, so keep them low.
FLOOR = 1_000              # dollars: smallest flag kept (the page's slider can't go lower)
WEB_FLOOR = 100_000        # dollars: vendors paid at least this get a website lookup
CONC_FLOOR_SHARE = 0.25     # vendor share of a spending category
JUNE_FLOOR_RATIO = 1.2      # June vs. average month
SOLE_FLOOR_SHARE = 0.10     # non-competitive share of contract dollars
NEAR_BAND = 0.20            # contracts up to 20% under a direct-buy limit
CONTRACTS_PER_AGENCY = 15   # contract records kept per vendor and agency (newest first)
CONTRACTS_PER_AGENCY_AMEND = 8  # the same, for vendors flagged only by check 12 (keeps the file small)
PER_CONTRACT_MAX = 15       # contracts listed in check 1's "each contract's dates" section
CAT_MIN_SHARE = 0.10        # a spending category counts for a vendor at this share of its dollars
AMEND_FLOOR = 3             # amendment rows a contract needs to be kept for check 12

# Washington direct-buy limits (DES policy POL-DES-125-03).
# From 1 Sep 2025: Level 1 up to $40,000; Level 2 up to $50,000 (small or
# veteran-owned business); Level 3 up to $100,000 with three quotes.
# Before that (policy of 17 Mar 2020 to 31 Aug 2025): $30,000 and $40,000.
LIMITS_NEW = [40_000, 50_000, 100_000]
LIMITS_OLD = [30_000, 40_000]
NEW_POLICY_DATE = pd.Timestamp("2025-09-01")

# Spending categories where an agency contract is normally expected
# (checks 1-3). Grants, travel, utilities, insurance, rent and payments to
# other agencies are left out: many of those legitimately have no contract
# in the DES list.
CONTRACT_SUBCATS = {
    "Other Contractual Services", "Data Processing Services",
    "Software Licenses and Maintenance",
}
CONTRACT_CATS = {"Personal Service Contracts"}

# ---------------------------------------------------------------- helpers
SUFFIX = re.compile(r"\b(INC|INCORPORATED|LLC|L L C|LLP|LP|PLLC|PC|PS|CORP|CORPORATION|CO|COMPANY|LTD|LIMITED|THE|DBA)\b")
BUSINESS_WORDS = re.compile(
    r"\b(INC|LLC|LLP|LP|PLLC|PC|PS|CORP|CO|COMPANY|LTD|GROUP|ASSOC|ASSOCIATION|SERVICES?|CENTER|"
    r"FOUNDATION|TRUST|BANK|UNIV|UNIVERSITY|COLLEGE|SCHOOL|DISTRICT|COUNTY|CITY|STATE|DEPT|TRIBE|TRIBES|"
    r"NATION|HOSPITAL|CLINIC|HOME|HOMES|CARE|PARTNERSHIP|PARTNERS|FUND|AUTHORITY|COUNCIL|COMMISSION|"
    r"SOCIETY|CHURCH|AGENCY|HEALTH|SYSTEMS?|SOLUTIONS|TECHNOLOGIES|ENTERPRISES?|INDUSTRIES|PROPERTIES|"
    r"INVESTMENTS|MANAGEMENT|CONSULTING|NETWORK|ALLIANCE|COALITION|PROGRAM|PROJECT|COOPERATIVE|COOP|"
    r"OF|AND|FOR)\b")


def norm(name):
    s = str(name).upper().replace("&", " AND ")
    s = re.sub(r"['.’]", "", s)
    s = re.sub(r"[^A-Z0-9 ]", " ", s)
    s = SUFFIX.sub(" ", s)
    return re.sub(r"\s+", " ", s).strip()


# Payees who are individual people are shown like any other vendor (the owner's decision,
# after legal advice). Set this to False to leave them out again, then rebuild.
SHOW_INDIVIDUALS = True


def is_individual(raw):
    """Checkbook writes people as 'LAST  FIRST M' (two spaces) or 'LAST, FIRST'.
    Used to label them "Individual" and, when SHOW_INDIVIDUALS is False, to leave them out
    (Washington's RCW 42.56.070(8) limits commercial use of lists of individuals)."""
    s = str(raw).strip()
    u = s.upper()
    if BUSINESS_WORDS.search(u) or ORG_WORDS.search(u):
        return False
    if re.match(r"^[A-Z'\-\. ]+?(\s{2,}|,\s*)[A-Z]", u):
        return True
    # "FIRST LAST" or "LAST FIRST M": 2-4 words, one of them a known first name
    words = re.sub(r"[^A-Z' ]", " ", u).split()
    if _FIRST and 2 <= len(words) <= 4:
        for w in (words[0], words[1], words[-1]):
            if len(w) > 1 and _FIRST.get_gender(w.capitalize()) != "unknown":
                return True
    return False


ORG_WORDS = re.compile(
    r"\b(HOUSING|HARVEST|CAFE|CLUB|CLUBHOUSE|POST|PARKING|INVESTORS|RESTAURANT|FARMS?|TRANSIT|CONNECTIONS?|"
    r"CONSTRUCTORS|CONSTRUCTION|NORTHWEST|PACIFIC|CASCADE|PUGET|SOUND|AMERICAN|NATIONAL|INTERNATIONAL|"
    r"COMMUNITY|LIVING|VILLAGE|RESIDENCES|RELIEF|INSTITUTE|UNION|LIFELINE|WELLNESS|ENERGY|GRANTS|TRAINING|"
    r"BLUESHIELD|MINISTRIES|ACADEMY|PREP|ELECTRIC|POWER|WATER|SUPPLY|EQUIPMENT|MEDICAL|DENTAL|PHARMACY|"
    r"LABS?|LABORATORY|PRESS|MEDIA|NEWS|RADIO|STUDIO|DESIGN|ARCHITECTS|ENGINEERS|ENGINEERING|LAW|LEGAL|"
    r"COUNSELING|THERAPY|RECOVERY|SHELTER|MISSION|CHILDCARE|CHILDREN|YOUTH|SENIOR|SENIORS|VETERANS?|"
    r"TRANSPORT|TRANSPORTATION|LOGISTICS|MOTORS|AUTO|TIRE|FUEL|OIL|GAS|DOT|EXCHANGE|ACCT|ACCOUNT)\b")

try:
    import gender_guesser.detector as _gd
    _FIRST = _gd.Detector(case_sensitive=False)
except ImportError:  # pip install gender-guesser for the first-name check
    _FIRST = None

GOV = re.compile(
    r"(^WA |^WASH |^WASHINGTON STATE|\bSTATE OF\b|\bDEPT\b|\bDEPARTMENT\b|\bOFFICE OF\b|\bCOUNTY\b|\bCITY OF\b|"
    r"^TOWN OF|\bUSDA\b|^US |^U S |UNITED STATES|\bFEDERAL\b|\bUNIVERSITY\b|\bUNIV\b|\bCOLLEGE\b|"
    r"SCHOOL DIST|\bSD NO\b|PUBLIC UTILITY|^PORT OF|\bTRIBES?\b|\bTRIBAL\b|\bNATION\b|\bACCT\b|\bACCOUNT\b|"
    r"CORRECTIONAL INDUSTRIES|HEALTH BENEFIT EXCH|CAPITAL PROJECTS|\bTREASURER\b|\bCOMMISSION\b|"
    r"\bDSHS\b|\bDOH\b|\bDOC\b|\bDES\b|\bOFM\b|\bWSDOT\b|\bTRANSIT\b|\bAUTHORITY\b|\bDISTRICT\b|"
    r"CONSOLIDATED TECH|INTERAGENCY|\bATG\b|POSTMASTER|\bGRANTS\b|\bOREGON DOT\b)")


def is_government(raw):
    """Payments to other governments and internal state accounts are not
    vendor spending in the usual sense, so the vendor checks skip them."""
    return bool(GOV.search(str(raw).upper()))


# Vendor kind, guessed from words in the name. The state publishes no field
# saying what kind of organization a payee is, so this WILL mislabel some
# (a nonprofit without "Foundation" in its name shows as unclear, and so on).
NONPROFIT_WORDS = re.compile(
    r"\b(FOUNDATION|ASSOCIATION|ASSN|ASSOC|SOCIETY|COUNCIL|COALITION|ALLIANCE|CHURCH|MINISTRIES|MISSION|"
    r"CHARITIES|CHARITY|YMCA|YWCA|UNITED WAY|HABITAT FOR HUMANITY|FOOD BANK|LEAGUE|FRIENDS OF|NONPROFIT|"
    r"NON PROFIT|COMMUNITY ACTION|CLUBS?|INSTITUTE)\b")
COMPANY_WORDS = re.compile(
    r"\b(INC|INCORPORATED|LLC|L L C|LLP|LP|PLLC|PC|PS|CORP|CORPORATION|CO|COMPANY|LTD|LIMITED|"
    r"PARTNERSHIP|PARTNERS)\b")
KINDS = ["Business (Inc, LLC, Corp…)", "Nonprofit-style name", "Government or public body", "Unclear from name",
         "Individual (person’s name)"]


def vendor_kind(raw):
    u = re.sub(r"[^A-Z0-9 ]", " ", re.sub(r"['.]", "", str(raw).upper().replace("&", " AND ")))
    u = re.sub(r"\s+", " ", u).strip()
    if is_government(raw):
        return KINDS[2]
    if is_individual(raw):
        return KINDS[4]
    if NONPROFIT_WORDS.search(u):
        return KINDS[1]
    if COMPANY_WORDS.search(u):
        return KINDS[0]
    return KINDS[3]


def money(x):
    s = str(x).replace("$", "").replace(",", "").strip()
    if s in ("", "-", "- 0", "nan", "None"):
        return 0.0
    s = s.replace("- ", "-")
    try:
        return float(s)
    except ValueError:
        return 0.0


def _cid(x):
    """A contract or amendment number as text. Some years' files store numbers, so
    11848 can arrive as 11848.0; this makes it 11848 again."""
    s = "" if pd.isna(x) else str(x).strip()
    return s[:-2] if re.fullmatch(r"\d+\.0", s) else s


def fmonth_to_ym(fy_start_year, fmonth):
    """FMonth 1 = July of the biennium's first year."""
    idx = fmonth + 5
    return f"{fy_start_year + idx // 12}-{idx % 12 + 1:02d}"


def ym_index(ym):
    y, m = ym.split("-")
    return int(y) * 12 + int(m) - 1


# ---------------------------------------------------------------- loading
def load_checkbook(data):
    frames = []
    for f in sorted(data.glob("checkbook_fy_*.csv")):
        frames.append(pd.read_csv(f, low_memory=False))
    cb = pd.concat(frames, ignore_index=True)
    for c in ("Agency", "Vendor", "Category", "SubCategory"):
        cb[c] = cb[c].astype(str).str.strip()
    cb["ym"] = [fmonth_to_ym(2025, int(m)) for m in cb["FMonth"]]
    cb["vkey"] = cb["Vendor"].map(norm)
    names = cb["Vendor"].drop_duplicates()
    people = set(names[names.map(is_individual)])
    cb["person"] = cb["Vendor"].isin(people)
    gov = set(names[names.map(is_government)])
    cb["gov"] = cb["Vendor"].isin(gov)
    return cb


def load_prior_vendors(data):
    """Vendor names paid in 2023-25, from VendorPayments2325.xlsx if present."""
    f = data / "VendorPayments2325.xlsx"
    if not f.exists():
        return None
    keys = set()
    for df in pd.read_excel(f, sheet_name=None, usecols=lambda c: str(c).strip() == "Vendor").values():
        if "Vendor" in df:
            keys |= set(df["Vendor"].dropna().astype(str).str.strip().map(norm))
    return keys


def load_contracts(data, agency_name):
    """All agency-contract datasets in data/ (FY2019 on). Older years name the
    agency without its number, so those are matched to Checkbook names.
    Returns (one row per contract, every reported row); check 12 needs the rows."""
    from rapidfuzz import fuzz, process
    frames = []
    for f in sorted(data.glob("agency_contracts_fy*.csv")):
        d = pd.read_csv(f, low_memory=False)
        d = d.rename(columns={"agency_name": "agency_number_agency_name",
                              "contractor_name": "contractor_name_search_for",
                              "procurement_type_competitive": "procurement_type"})
        d["dataset"] = f.stem
        frames.append(d)
    c = pd.concat(frames, ignore_index=True)
    for col in ("purpose_of_the_contract", "purpose_of_the_contract_1", "agency_contract_amendment",
                "contract_modifications"):
        if col not in c:
            c[col] = ""
    c["agency_contract_no"] = c["agency_contract_no"].map(_cid)
    # The free-text description; blank means none given.
    c["desc"] = c["purpose_of_the_contract_1"].map(_text)
    c["desc"] = c["desc"].where(c["desc"] != "")
    c["agency_number_agency_name"] = c["agency_number_agency_name"].astype(str).str.strip()
    c["agy"] = pd.to_numeric(c["agency_number_agency_name"].str.extract(r"^(\d+) -")[0], errors="coerce")
    keys = agency_keys(agency_name)
    named = {}
    for n in c.loc[c["agy"].isna(), "agency_number_agency_name"].unique():
        k = agency_key(re.sub(r"\(.*?\)", " ", n))
        hit = process.extractOne(k, list(keys), scorer=fuzz.token_set_ratio)
        if hit and hit[1] >= 90:
            named[n] = keys[hit[0]]
    if c["agy"].isna().any():
        c.loc[c["agy"].isna(), "agy"] = c.loc[c["agy"].isna(), "agency_number_agency_name"].map(named)
    c["vkey"] = c["contractor_name_search_for"].map(norm)
    c["cost"] = c["cost_of_contract"].map(money)
    c["start"] = pd.to_datetime(c["contract_effective_start"].astype(str).str[:10], errors="coerce", format="%Y-%m-%d")
    end = c["contract_effective_end_date"].astype(str).str[:10].replace({"9999-12-31": "2262-01-01"})
    c["end"] = pd.to_datetime(end, errors="coerce", format="%Y-%m-%d")
    c["ptype"] = c["procurement_type"].astype(str).str.strip()
    c["fy"] = pd.to_numeric(c["dataset"].str.extract(r"fy(\d{4})")[0], errors="coerce")
    # One row per contract: the biggest value and latest end across amendments.
    per = (c.dropna(subset=["agy"])
             .groupby(["agy", "agency_contract_no"], as_index=False)
             .agg(vkey=("vkey", "first"), vendor=("contractor_name_search_for", "first"),
                  cost=("cost", "max"), start=("start", "min"), end=("end", "max"),
                  ptype=("ptype", "first"), agency=("agency_number_agency_name", "first"),
                  purpose=("purpose_of_the_contract", "first"), desc=("desc", "first"),
                  fy=("fy", "max")))
    return per, c


def classify(ptype):
    p = str(ptype).lower()
    if any(k in p for k in ("sole source", "direct buy", "non-competitive", "non competitive", "noncompetitive",
                            "emergency", "exception", "director", "direct negotiation", "exempt from competition")):
        return "non"
    if any(k in p for k in ("competitive", "rfp", "request for", "informal solicitation", "statewide",
                            "master contract", "convenience")):
        return "comp"
    return None  # client services, interlocal, grants, revenue, non-financial, etc.


# ---------------------------------------------------------------- page extras
def cat_shares(df, keys):
    """Spending categories (Checkbook 'Category') making up at least
    CAT_MIN_SHARE of each group's dollars, biggest first, up to 3."""
    g = df.groupby(keys + ["Category"])["Amount"].sum()
    g = g[g > 0].reset_index()
    if g.empty:
        return {}
    g["share"] = g["Amount"] / g.groupby(keys)["Amount"].transform("sum")
    g = g[g["share"] >= CAT_MIN_SHARE].sort_values("Amount", ascending=False)
    return g.groupby(keys)["Category"].agg(lambda s: list(s)[:3]).to_dict()


def _day(x):
    if pd.isna(x):
        return None
    if x.year >= 2200:  # 9999-12-31 in the source: no end date
        return "open"
    return x.strftime("%Y-%m-%d")


def _text(x, limit=240):
    s = "" if pd.isna(x) else re.sub(r"\s+", " ", str(x)).strip()
    if s.lower() in ("nan", "none"):
        return ""
    return s if len(s) <= limit else s[:limit - 1].rstrip() + "…"


def contract_lookup(con, vkeys, agency_name, small=()):
    """Agency Contracts records for each flagged vendor, grouped by agency
    (Checkbook agency names, so the page can match them to flags). Each row is a list,
    [no, start, end, cost, type, purpose, desc, fy], to keep the file small; the page
    turns them back into named fields. Vendors in `small` keep fewer rows."""
    c = con[con["vkey"].isin(vkeys)].copy()
    if c.empty:
        return {}
    c["agname"] = [agency_name.get(int(a), re.sub(r"^\d+ - ", "", str(n))) for a, n in zip(c["agy"], c["agency"])]
    c = c.sort_values("start", ascending=False, na_position="last")
    out = {}
    for (vk, ag), g in c.groupby(["vkey", "agname"], sort=False):
        keep = CONTRACTS_PER_AGENCY_AMEND if vk in small else CONTRACTS_PER_AGENCY
        rows = [[_text(r.agency_contract_no, 60), _day(r.start), _day(r.end), round(r.cost), _text(r.ptype, 80),
                 _text(r.purpose), _text(r.desc, 120), int(r.fy) if pd.notna(r.fy) else None]
                for r in g.head(keep).itertuples()]
        out.setdefault(vk, {})[ag] = {"n": int(len(g)), "total": round(g["cost"].sum()), "rows": rows}
    return out


def add_page_extras(out, biz, con, agency_name):
    """Vendor key, kind and spending categories on each vendor flag, the list of every
    payee (flagged or not), and the contracts, payers and monthly payments for all of them.
    Agency-wide flags (checks 6 and 7) get none of these."""
    agy_of = {v: k for k, v in agency_name.items()}
    pair_cat = cat_shares(biz, ["Agy", "vkey"])
    vend_cat = cat_shares(biz, ["vkey"])
    flagged, by_check = set(), {}
    for n, rows in out["checks"].items():
        if not rows or n in ("6", "7"):
            continue
        for r in rows:
            if not r.get("vendor"):
                continue
            vk = norm(r["vendor"])
            r["vk"] = vk
            r["kind"] = vendor_kind(r["vendor"])
            agy = agy_of.get(r.get("agency"))
            cats = pair_cat.get((agy, vk)) if agy is not None else None
            r["cats"] = cats or vend_cat.get(vk, [])
            flagged.add(vk)
            by_check.setdefault(n, set()).add(vk)
    amend_only = by_check.get("12", set()) - set().union(*[v for k, v in by_check.items() if k != "12"])
    # Every vendor an agency paid at least FLOOR since July 2025, flagged or not: the page's
    # "All vendors" view. [agency, vendor as paid, vendor key, amount paid, vendor kind, categories]
    b = biz[biz["ym"] >= "2025-07"]
    tot = b.groupby(["Agy", "vkey"]).agg(paid=("Amount", "sum"), vendor=("Vendor", "first"))
    tot = tot[tot["paid"] >= FLOOR].sort_values("paid", ascending=False)
    out["payees"] = [[agency_name[a], r.vendor, vk, round(float(r.paid)), vendor_kind(r.vendor), pair_cat.get((a, vk), [])]
                     for (a, vk), r in tot.iterrows()]
    unflagged = set(tot.index.get_level_values(1)) - flagged
    amend_only |= unflagged  # fewer contract rows for vendors with no flag, to keep the file small
    flagged |= unflagged
    out["contracts"] = contract_lookup(con, flagged, agency_name, small=amend_only)
    out["by_agency"] = by_agency(biz, flagged, agency_name)
    out["monthly"] = monthly(biz, flagged, agency_name)


def monthly(biz, vkeys, agency_name):
    """What each agency paid each flagged vendor, month by month since July 2025
    (Checkbook has monthly totals only, no payment dates), all spending categories:
    {vkey: {agency: [first month, [amount per month from there on]]}}. Months with no
    payment are 0; trailing zero months are dropped to keep the file small."""
    b = biz[biz["vkey"].isin(vkeys) & (biz["ym"] >= "2025-07")]
    s = b.groupby(["vkey", "Agy", "ym"])["Amount"].sum().round()
    out = {}
    for (vk, a), g in s.groupby(level=[0, 1]):
        g = g.droplevel([0, 1])
        g = g[g != 0]
        if g.empty:
            continue
        first, last = g.index.min(), g.index.max()
        y, m = map(int, first.split("-"))
        amounts = []
        while True:
            ym = f"{y:04d}-{m:02d}"
            amounts.append(int(g.get(ym, 0)))
            if ym >= last:
                break
            m += 1
            if m > 12:
                y, m = y + 1, 1
        out.setdefault(vk, {})[agency_name[a]] = [first, amounts]
    return out


def by_agency(biz, vkeys, agency_name):
    """Each agency that paid each flagged vendor since July 2025, biggest payer first:
    [agency, amount paid, top Checkbook spending category, that category's share]."""
    b = biz[biz["vkey"].isin(vkeys) & (biz["ym"] >= "2025-07")]
    net = b.groupby(["vkey", "Agy"])["Amount"].sum()
    net = net[net > 0].sort_values(ascending=False)
    cat = b.groupby(["vkey", "Agy", "Category"])["Amount"].sum()
    cat = cat[cat > 0].reset_index()
    pos = cat.groupby(["vkey", "Agy"])["Amount"].sum()
    top = cat.sort_values("Amount", ascending=False).drop_duplicates(["vkey", "Agy"]).set_index(["vkey", "Agy"])
    out = {}
    for (vk, a), paid in net.items():
        if (vk, a) in top.index:
            t = top.loc[(vk, a)]
            row = [agency_name[a], round(float(paid)), t["Category"], round(float(t["Amount"] / pos[(vk, a)]), 2)]
        else:
            row = [agency_name[a], round(float(paid)), "", 0]
        out.setdefault(vk, []).append(row)
    return out


def load_site_overrides(data):
    """data/vendor_sites_overrides.csv (vendor,website): known vendor websites.
    A vendor listed here uses that address, and websites.py doesn't look it up."""
    p = data / "vendor_sites_overrides.csv"
    if not p.exists():
        return {}
    o = pd.read_csv(p, dtype=str, keep_default_na=False)
    o = o[o["vendor"].str.strip().ne("") & o["website"].str.strip().ne("")]
    return {norm(v): w.strip() for v, w in zip(o["vendor"], o["website"])}


# ---------------------------------------------------------------- checks
def build(data):
    cb = load_checkbook(data)
    agency_name = cb.groupby("Agy")["Agency"].first().to_dict()
    con, con_rows = load_contracts(data, agency_name)
    prior = load_prior_vendors(data)
    biz = cb[~cb["gov"]] if SHOW_INDIVIDUALS else cb[~cb["person"] & ~cb["gov"]]
    months = sorted(cb["ym"].unique())
    out = {"checks": {}}

    # Which contract vendor each paid vendor is, with a score (matching.py)
    pairs = biz.groupby(["Agy", "vkey"])["Vendor"].first().reset_index()
    match = match_vendors(zip(pairs["Agy"], pairs["Vendor"], pairs["vkey"]), con, con_rows, norm)
    out["match_counts"] = [sum(1 for m in match.values() if m[1] == i) for i in range(len(HOW))]

    # contract-type spending, by agency + vendor. A payment is filed under the name on the matched
    # contract, so checks 1-3 see a vendor's contracts even when the two names are spelled differently.
    ct = biz[biz["Category"].isin(CONTRACT_CATS) | biz["SubCategory"].isin(CONTRACT_SUBCATS)].copy()
    ct["vkey"] = [m[2] if m[0] >= MATCH_AT else k for m, k in
                  ((match[int(a), k], k) for a, k in zip(ct["Agy"], ct["vkey"]))]
    pair_pay = ct.groupby(["Agy", "vkey"]).agg(vendor=("Vendor", "first"), paid=("Amount", "sum")).reset_index()
    pair_con = con.groupby(["agy", "vkey"]).agg(
        value=("cost", "sum"), n=("agency_contract_no", "nunique"), end=("end", "max"),
        nos=("agency_contract_no", lambda s: list(s)[:6])).reset_index()
    pc = pair_pay.merge(pair_con, left_on=["Agy", "vkey"], right_on=["agy", "vkey"], how="left")

    mon = ct.groupby(["Agy", "vkey", "ym"])["Amount"].sum()  # contract-type payments by month

    # 1. Paid more than the contract is worth (plus each contract's own dates vs. payments)
    c1 = pc[(pc["value"] > 0) & (pc["paid"] > pc["value"]) & (pc["paid"] - pc["value"] >= FLOOR / 10)]
    per = contract_payments(con, mon, months, set(zip(c1["Agy"], c1["vkey"])))
    out["checks"]["1"] = [{
        "agency": agency_name[r.Agy], "vendor": r.vendor, "paid": round(r.paid), "value": round(r.value),
        "over": round(r.paid - r.value), "contracts": r.nos, "n": int(r.n),
        "per": per.get((r.Agy, r.vkey), [])} for r in c1.itertuples()]

    # 2. Paid after the contract ended (by month; Checkbook has no exact dates)
    ended = pc[pc["end"].notna() & (pc["end"] < pd.Timestamp(months[-1] + "-01"))]
    c2 = []
    for r in ended.itertuples():
        end_ym = r.end.strftime("%Y-%m")
        try:
            s = mon.loc[(r.Agy, r.vkey)]
        except KeyError:
            continue
        after = [[ym, round(a)] for ym, a in s.items() if ym > end_ym and a > 0]
        if after and sum(a for _, a in after) >= 10_000:
            c2.append({"agency": agency_name[r.Agy], "vendor": r.vendor, "end": r.end.strftime("%Y-%m-%d"),
                       "after": after, "contracts": r.nos})
    out["checks"]["2"] = c2

    # 3. Big payments with no contract
    c3 = pc[pc["value"].isna() & (pc["paid"] >= FLOOR)]
    sub = ct.groupby(["Agy", "vkey"])["SubCategory"].agg(lambda s: s.value_counts().index[0])
    out["checks"]["3"] = [{"agency": agency_name[r.Agy], "vendor": r.vendor, "paid": round(r.paid),
                           "category": sub.loc[(r.Agy, r.vkey)]} for r in c3.itertuples()]

    # (4. Possible duplicate payments was dropped: Open Checkbook has only monthly totals.)

    # (5. "Just under a bidding limit" was removed at the site owner's request.)

    # 6. Non-competitive share of contract dollars, by agency (FY2026 contracts)
    con["kind"] = con["ptype"].map(classify)
    recent = con[(con["start"] >= "2025-07-01") & con["kind"].notna() & (con["cost"] > 0)]
    c6 = []
    for agy, g in recent.groupby("agy"):
        tot = g["cost"].sum()
        non = g.loc[g["kind"] == "non", "cost"].sum()
        if tot >= FLOOR and non / tot >= SOLE_FLOOR_SHARE:
            by_type = g[g["kind"] == "non"].groupby("ptype")["cost"].sum().sort_values(ascending=False)
            c6.append({"agency": agency_name.get(int(agy), re.sub(r"^\d+ - ", "", str(g["agency"].iloc[0]))), "total": round(tot), "non": round(non),
                       "share": round(non / tot, 4), "n_non": int((g["kind"] == "non").sum()), "n": int(len(g)),
                       "types": {k: round(v) for k, v in by_type.head(4).items()}})
    out["checks"]["6"] = c6

    # 7. Year-end surge: June 2026 vs. the average of Jul 2025 - May 2026
    fy26 = cb[cb["FY"] == 2026]
    am = fy26.groupby(["Agy", "ym"])["Amount"].sum().unstack(fill_value=0)
    c7 = []
    if "2026-06" in am.columns:
        rest = am.drop(columns="2026-06")
        for agy in am.index:
            avg, june = rest.loc[agy].mean(), am.loc[agy, "2026-06"]
            if avg > 0 and june >= FLOOR and june / avg >= JUNE_FLOOR_RATIO:
                c7.append({"agency": agency_name[agy], "june": round(june), "avg": round(avg),
                           "ratio": round(june / avg, 2)})
    out["checks"]["7"] = c7

    # 8. New vendor, big money (no payments at all in 2023-25)
    if prior is None:
        out["checks"]["8"] = None
    else:
        tot = biz.groupby("vkey").agg(vendor=("Vendor", "first"), paid=("Amount", "sum"), first=("ym", "min"),
                                      agencies=("Agency", lambda s: sorted(set(s))[:5]))
        new = tot[~tot.index.isin(prior) & (tot["paid"] >= FLOOR)]
        out["checks"]["8"] = [{"vendor": r.vendor, "paid": round(r.paid), "first": r.first, "agencies": r.agencies}
                              for r in new.itertuples()]

    # 9. One vendor dominates an agency's spending category (FY2026)
    b26 = biz[biz["FY"] == 2026]
    cat_tot = fy26.groupby(["Agy", "SubCategory"])["Amount"].sum()
    vend = b26.groupby(["Agy", "SubCategory", "vkey"]).agg(vendor=("Vendor", "first"), paid=("Amount", "sum")).reset_index()
    vend["cat_total"] = [cat_tot.loc[(a, s)] for a, s in zip(vend["Agy"], vend["SubCategory"])]
    vend["share"] = vend["paid"] / vend["cat_total"]
    nvend = fy26.groupby(["Agy", "SubCategory"])["Vendor"].nunique()
    interagency = {"Attorney General Services", "Administrative Hearings Services"}
    vend = vend[~vend["SubCategory"].isin(interagency) & ~vend["SubCategory"].str.startswith("Public Employee Benefit")]
    c9 = vend[(vend["paid"] >= FLOOR) & (vend["share"] >= CONC_FLOOR_SHARE) & (vend["share"] <= 1.0)]
    mon9 = b26.groupby(["Agy", "SubCategory", "vkey", "ym"])["Amount"].sum().round()  # that category, by month
    out["checks"]["9"] = [{"agency": agency_name[r.Agy], "category": r.SubCategory, "vendor": r.vendor,
                           "paid": round(r.paid), "cat_total": round(r.cat_total), "share": round(r.share, 4),
                           "n_vendors": int(nvend.loc[(r.Agy, r.SubCategory)]),
                           "months": [[ym, int(x)] for ym, x in mon9.loc[(r.Agy, r.SubCategory, r.vkey)].items() if x]}
                          for r in c9.itertuples()]

    # 10. Master-contract sales reported vs. Checkbook payments (FY2026)
    out["checks"]["10"] = check_master(data, cb, agency_name)

    # 12 and 14. One contract at a time (the "Contracts" group on the page)
    out["checks"]["12"] = check_amendments(con_rows, agency_name)
    out["checks"]["14"] = check_vague_purpose(con, agency_name)

    # Each flagged vendor's website, when one is known: from data/websites.csv (made by
    # websites.py) or data/vendor_sites_overrides.csv, which wins. A missing website is
    # not a flag; the page shows a search button instead.
    known = {}
    wpath = data / "websites.csv"
    if wpath.exists():
        ws = pd.read_csv(wpath, dtype=str, keep_default_na=False).drop_duplicates("vkey", keep="last")
        known = {k: u for k, u in zip(ws["vkey"], ws["website"]) if u}
    known.update(load_site_overrides(data))
    names = {row["vendor"] for rows in out["checks"].values() if rows for row in rows if row.get("vendor")}
    out["websites"] = {n: known[norm(n)] for n in names if norm(n) in known}

    # Filters (spending category, vendor kind) and the contract panel
    add_page_extras(out, biz, con, agency_name)

    out["meta"] = {  # only what the page reads
        "built_at": datetime.now(timezone.utc).isoformat(timespec="minutes"),
        "payments_through": months[-1],
        "people_hidden": 0 if SHOW_INDIVIDUALS else int(cb.loc[cb["person"], "Vendor"].nunique()),
        "people_shown": int(cb.loc[cb["person"], "Vendor"].nunique()) if SHOW_INDIVIDUALS else 0,
        "contract_datasets": CONTRACT_DATASETS,
    }
    # the spreadsheet pages' files (sheets.py); the agency list tells contract_extras.py which to look up
    out["sheets"] = sheets.build(out, biz, con, match, agency_name, FLOOR, _text, _agname)
    out["meta"]["agencies"] = sorted(out["sheets"]["pay"]["t"]["ag"])
    return out


AGENCY_STOP = re.compile(r"\b(DEPT|DEPARTMENT|OF|WA|WASH|WASHINGTON|ST|STATE|THE)\b")


def agency_key(s):
    s = norm(s)
    return re.sub(r"\s+", " ", AGENCY_STOP.sub(" ", s)).strip()


def agency_keys(agency_name):
    """Match keys for agency names, leaving out any key two agencies share."""
    keys, dup = {}, set()
    for k, v in agency_name.items():
        key = agency_key(v)
        if key in keys:
            dup.add(key)
        keys[key] = k
    return {k: v for k, v in keys.items() if k not in dup}


def check_master(data, cb, agency_name):
    f = data / "master_contract_sales.csv"
    if not f.exists():
        return None
    from rapidfuzz import fuzz, process
    m = pd.read_csv(f, low_memory=False)
    m = m[m["customer_type"].astype(str).str.strip().eq("State Agency")].copy()
    # FY2026 = Jul 2025 - Jun 2026 = calendar 2025 Q3, Q4 + 2026 Q1, Q2
    m["fy26"] = 0.0
    m.loc[m["year"] == 2025, "fy26"] = m["q3_sales_reported"].fillna(0) + m["q4_sales_reported"].fillna(0)
    m.loc[m["year"] == 2026, "fy26"] = m["q1_sales_reported"].fillna(0) + m["q2_sales_reported"].fillna(0)
    m = m[m["fy26"] != 0]
    # match customer names to Checkbook agencies; keep only confident matches
    keys = agency_keys(agency_name)
    cust_map = {}
    for cust in m["customer_name"].astype(str).str.strip().unique():
        hit = process.extractOne(agency_key(cust), list(keys), scorer=fuzz.token_sort_ratio)
        if hit and hit[1] >= 92:
            cust_map[cust] = keys[hit[0]]
    m["Agy"] = m["customer_name"].astype(str).str.strip().map(cust_map)
    m = m.dropna(subset=["Agy"])
    m["vkey"] = m["vendor_name"].map(norm)
    rep = m.groupby(["Agy", "vkey"]).agg(vendor=("vendor_name", "first"), reported=("fy26", "sum"),
                                         contracts=("contract_number", lambda s: sorted(set(map(str, s)))[:5])).reset_index()
    paid = cb[cb["FY"] == 2026].groupby(["Agy", "vkey"])["Amount"].sum()
    # U.S. Bank reports the state's purchase-card spending as its "sales";
    # those are payments to thousands of merchants, so it can't be compared.
    rep = rep[~rep["vkey"].str.startswith("U S BANK") & ~rep["vkey"].str.startswith("US BANK")]
    rows = []
    for r in rep.itertuples():
        p = float(paid.get((r.Agy, r.vkey), 0.0))
        diff = r.reported - p
        if abs(diff) >= 10_000:
            rows.append({"agency": agency_name[int(r.Agy)], "vendor": str(r.vendor).strip(), "reported": round(r.reported),
                         "paid": round(p), "diff": round(diff), "contracts": r.contracts})
    return rows


# ---------------------------------------------------------------- contract checks (12-14)
def _agname(agy, raw, agency_name):
    return agency_name.get(int(agy), re.sub(r"^\d+ - ", "", str(raw)))


def check_amendments(c, agency_name):
    """12. Contracts with AMEND_FLOOR or more amendment rows. An amendment row has an
    amendment number (FY2023 on) that isn't just the contract number, with or without a
    "-0"/"-00" ending. The same amendment reported again in a later year counts once.
    No growth is calculated: agencies report an amendment's amount as the new total,
    as only the amount added, or as $0. Each row: [amendment, date, amount, note, data year]."""
    a = c.dropna(subset=["agy"]).copy()
    a["key"] = a["agency_contract_no"].str.upper()
    a["amd"] = a["agency_contract_amendment"].map(_cid)
    up = a["amd"].str.upper()
    orig = [u == "" or u == k or (u.startswith(k) and re.fullmatch(r"[-_ .]*0*", u[len(k):]) is not None)
            for u, k in zip(up, a["key"])]
    a["orig"] = orig
    a["amdu"] = up
    am = (a[~a["orig"]].sort_values("fy")
          .drop_duplicates(["agy", "key", "amdu"], keep="last"))
    counts = am.groupby(["agy", "key"]).size()
    keep = counts[counts >= AMEND_FLOOR].index
    if not len(keep):
        return []
    per = (a.groupby(["agy", "key"])
             .agg(vendor=("contractor_name_search_for", "first"), no=("agency_contract_no", "first"),
                  value=("cost", "max"), start=("start", "min"), end=("end", "max"), ptype=("ptype", "first"),
                  purpose=("purpose_of_the_contract", "first"), desc=("desc", "first"),
                  agency=("agency_number_agency_name", "first"))
             .loc[keep])
    per = per[per["value"] >= FLOOR]
    first = (a[a["orig"]].sort_values("fy").drop_duplicates(["agy", "key"], keep="first")
             .set_index(["agy", "key"]))
    am = am.set_index(["agy", "key"]).sort_index()
    out = []
    for (agy, key), r in per.iterrows():
        g = am.loc[[(agy, key)]].sort_values(["start", "amd"], na_position="last")
        rows = []
        if (agy, key) in first.index:
            o = first.loc[(agy, key)]
            rows.append(["Original", _day(o["start"]), round(o["cost"]), _text(o["contract_modifications"], 200),
                         int(o["fy"])])
        rows += [[x.amd, _day(x.start), round(x.cost), _text(x.contract_modifications, 200), int(x.fy)]
                 for x in g.itertuples()]
        out.append({"agency": _agname(agy, r["agency"], agency_name), "vendor": r["vendor"], "no": r["no"],
                    "value": round(r["value"]), "n": int(counts[(agy, key)]), "start": _day(r["start"]),
                    "end": _day(r["end"]), "type": _text(r["ptype"], 80), "purpose": _text(r["purpose"]),
                    "desc": _text(r["desc"]), "rows": rows[:25], "contracts": [r["no"]]})
    return out


def contract_payments(con, mon, months, pairs):
    """For check 1's evidence: each contract an agency had with a vendor that was active
    while Checkbook has payments, with the contract-type payments made during its own
    months (the same monthly series check 2 uses). Checkbook has no contract numbers,
    so payments in months when contracts overlap count under each of them; the last
    number says how many other contracts overlap. Rows: [no, start, end, value, paid,
    overlapping], newest first."""
    first, last = months[0], months[-1]
    k = con[con["start"].notna()].copy()
    k["agy"] = k["agy"].astype(int)
    k = k[[(a, v) in pairs for a, v in zip(k["agy"], k["vkey"])]]
    k["s"] = k["start"].dt.strftime("%Y-%m")
    k["e"] = ["9999-12" if pd.isna(e) or e.year >= 2200 else e.strftime("%Y-%m") for e in k["end"]]
    k = k[(k["e"] >= first) & (k["s"] <= last)].sort_values("start", ascending=False)
    out = {}
    for (agy, vk), g in k.groupby(["agy", "vkey"]):
        items = list(mon.loc[(agy, vk)].items()) if (agy, vk) in pairs else []
        recs = g.to_dict("records")
        rows = []
        for i, r in enumerate(recs[:PER_CONTRACT_MAX]):
            paid = sum(x for ym, x in items if r["s"] <= ym <= r["e"])
            ov = sum(1 for j, o in enumerate(recs) if j != i and o["s"] <= r["e"] and r["s"] <= o["e"])
            rows.append([r["agency_contract_no"], _day(r["start"]), _day(r["end"]), round(r["cost"]), round(paid), ov])
        out[(agy, vk)] = rows
    return out


def check_vague_purpose(con, agency_name):
    """14. Contracts in the current year's data whose purpose is only an "Other ..."
    spending category and that have no description in any year reported."""
    v = con[(con["fy"] == CURRENT_FY) & (con["cost"] >= FLOOR) & con["desc"].isna()
            & con["purpose"].astype(str).str.contains(r"\bOther\b", case=False, na=False)]
    return [{"agency": _agname(r.agy, r.agency, agency_name), "vendor": r.vendor, "no": r.agency_contract_no,
             "value": round(r.cost), "purpose": _text(r.purpose), "start": _day(r.start), "end": _day(r.end),
             "type": _text(r.ptype, 80), "contracts": [r.agency_contract_no]} for r in v.itertuples()]


CONTRACT_DATASETS = {  # fiscal year -> data.wa.gov id (Agency Contracts Fiscal Year N)
    2019: "87uq-bpim", 2020: "meyu-a42z", 2021: "buf8-6px9", 2022: "pwse-3zea",
    2023: "mz6y-pfem", 2024: "s8d5-pj78", 2025: "6fx9-ncas", 2026: "sdx6-a8b8",
}
CURRENT_FY = 2026  # refreshed on every --fetch; add the next year's id when DES publishes it


def _get(url, h, params=None, timeout=900, tries=5):
    """GET with retries: the state's servers sometimes drop big downloads."""
    import time
    import requests
    for i in range(tries):
        try:
            r = requests.get(url, params=params, headers=h, timeout=timeout)
            r.raise_for_status()
            return r
        except requests.RequestException as e:
            if i == tries - 1:
                raise
            wait = 10 * 2 ** i
            print(f"  {e.__class__.__name__}; retrying in {wait}s")
            time.sleep(wait)


def _socrata(ds, dest, h):
    rows, off = [], 0
    while True:
        r = _get(f"https://data.wa.gov/resource/{ds}.json", h,
                 params={"$limit": 50000, "$offset": off, "$order": ":id"}, timeout=300)
        page = r.json()
        rows += page
        if len(page) < 50000:
            break
        off += 50000
    df = pd.DataFrame(rows)
    for c in df.select_dtypes(include=["object", "string"]).columns:
        df[c] = df[c].astype(str).str.strip()
    df.to_csv(dest, index=False)
    print(f"fetched {dest.name}: {len(rows):,} rows")


def fetch_missing(data):
    """Download everything this script needs. The current Checkbook, current
    contracts and master-contract sales are refreshed every time; older years
    only when missing."""
    import io
    data.mkdir(parents=True, exist_ok=True)
    h = {"User-Agent": "wa-spending-tracker/1.0 (public open-data fetch)"}
    r = _get("https://fiscal.wa.gov/Spending/VendorPayments2527.xlsx", h)
    for sheet, df in pd.read_excel(io.BytesIO(r.content), sheet_name=None).items():
        df = df.dropna(how="all").dropna(axis=1, how="all")
        if df.empty:
            continue
        for c in df.select_dtypes(include=["object", "string"]).columns:
            df[c] = df[c].astype(str).str.strip()
        name = "checkbook_" + "".join(ch if ch.isalnum() else "_" for ch in sheet).strip("_").lower()
        df.to_csv(data / f"{name}.csv", index=False)
        print(f"fetched {name}: {len(df):,} rows")
    _socrata("n8q6-4twj", data / "master_contract_sales.csv", h)
    for fy, ds in CONTRACT_DATASETS.items():
        dest = data / f"agency_contracts_fy{fy}.csv"
        if dest.exists() and fy < CURRENT_FY:
            continue
        _socrata(ds, dest, h)
    prior = data / "VendorPayments2325.xlsx"
    if not prior.exists():
        r = _get("https://fiscal.wa.gov/Spending/VendorPayments2325.xlsx", h)
        prior.write_bytes(r.content)
        print("fetched Open Checkbook 2023-25")


def seo(dest, site_url, day):
    """Search-engine details: date in the page's structured data, and, when the
    public address is known, a canonical link, robots.txt and sitemap.xml."""
    pages = [p for p in dest.glob("*.html") if "<!--seo-url-->" in p.read_text(encoding="utf-8")
             or 'rel="canonical"' in p.read_text(encoding="utf-8")]
    for p in pages:
        h = p.read_text(encoding="utf-8")
        h = re.sub(r'"dateModified":"[^"]*"', f'"dateModified":"{day}"', h)
        if site_url:
            base = site_url if site_url.endswith("/") else site_url + "/"
            url = base if p.name.lower() == "index.html" else base + p.name.replace(" ", "%20")
            tags = f'<link rel="canonical" href="{url}">\n<meta property="og:url" content="{url}">'
            h = re.sub(r'<!--seo-url-->|<link rel="canonical"[^>]*>\n<meta property="og:url"[^>]*>', tags, h, count=1)
            h = re.sub(r'("@type":"Dataset",)("url":"[^"]*",)?', lambda m: m.group(1) + f'"url":"{url}",', h, count=1)
        p.write_text(h, encoding="utf-8")
    if site_url and pages:
        base = site_url if site_url.endswith("/") else site_url + "/"
        (dest / "robots.txt").write_text(f"User-agent: *\nAllow: /\nSitemap: {base}sitemap.xml\n")
        urls = "".join(f"  <url><loc>{base if p.name.lower() == 'index.html' else base + p.name.replace(' ', '%20')}</loc>"
                       f"<lastmod>{day}</lastmod><changefreq>monthly</changefreq></url>\n" for p in pages)
        (dest / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>\n'
                                          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
                                          + urls + "</urlset>\n")
        print(f"wrote robots.txt and sitemap.xml for {base}")


PRIVACY_PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Privacy policy | Watch WA Spend</title>
<meta name="description" content="How Watch WA Spend handles visitor data, cookies and advertising.">
<style>body{margin:0;background:#F5EFE2;color:#1E2B3C;font:18px/1.6 'Source Serif 4',Georgia,serif}
main{max-width:760px;margin:0 auto;padding:40px 24px 64px}h1,h2{font-family:'EB Garamond',Garamond,'Times New Roman',serif;font-weight:500}
h1{font-size:46px;line-height:1.1;margin:0 0 8px}h2{font-size:26px;margin:28px 0 6px}a{color:#1F3A68}p,li{color:#3A3229}</style></head>
<body><main>
<p><a href="index.html">Back to vendor payments</a></p>
<h1>Privacy policy</h1>
<p>Last updated: <!--updated--></p>
<h2>What this site shows</h2>
<p>This site republishes public records from the State of Washington about state payments and contracts, including payments to individual people as the state publishes them in Open Checkbook. If you are named and believe a record is wrong, contact us and we will check it against the state’s records.</p>
<h2>What we collect</h2>
<p>We don't ask for your name, email or any account. Your cut-off settings are saved only in your own browser, using local storage, and never sent to us.</p>
<h2>Advertising and cookies</h2>
<p>This site shows ads served by Google. Google and its partners use cookies to serve ads based on your visits to this and other websites. You can turn off personalized advertising in <a href="https://adssettings.google.com">Google's Ads Settings</a>, and learn more at <a href="https://policies.google.com/technologies/ads">How Google uses information from sites that use its services</a>. Visitors in the European Economic Area, the UK and Switzerland are asked for consent before personalized ads are shown.</p>
<h2>Links to other sites</h2>
<p>Pages link to state websites and to web searches. Those sites have their own privacy policies.</p>
<!--contact-->
</main></body></html>
"""


def ads(dest, adsense_id, contact, day):
    """Google AdSense: the ad script in each page, ads.txt, and a privacy page."""
    pages = [p for p in dest.glob("*.html") if "<!--ads-->" in p.read_text(encoding="utf-8")
             or "adsbygoogle.js" in p.read_text(encoding="utf-8")]
    if not adsense_id:
        return
    pub = adsense_id.strip().removeprefix("ca-")
    if not re.fullmatch(r"pub-\d{10,20}", pub):
        raise SystemExit(f"--adsense-id should look like pub-1234567890123456, got {adsense_id!r}")
    tag = (f'<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-{pub}" '
           f'crossorigin="anonymous"></script>')
    for p in pages:
        h = p.read_text(encoding="utf-8")
        h = re.sub(r'<!--ads-->|<script async src="https://pagead2\.googlesyndication\.com[^>]*></script>', tag, h, count=1)
        h = h.replace("<!--privacy-->", '<p><a href="privacy.html">Privacy policy</a></p>', 1)
        p.write_text(h, encoding="utf-8")
    (dest / "ads.txt").write_text(f"google.com, {pub}, DIRECT, f08c47fec0942fa0\n")
    contact_html = f'<h2>Contact</h2>\n<p>Questions about this policy: <a href="mailto:{contact}">{contact}</a></p>' if contact else ""
    (dest / "privacy.html").write_text(PRIVACY_PAGE.replace("<!--updated-->", day).replace("<!--contact-->", contact_html),
                                       encoding="utf-8")
    print(f"ads added for ca-{pub}; wrote ads.txt and privacy.html")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="data")
    ap.add_argument("--out", default="docs")
    ap.add_argument("--fetch", action="store_true", help="download missing source files first")
    ap.add_argument("--site-url", help="the page's public web address, e.g. https://example.org/ "
                    "(adds canonical link, robots.txt and sitemap.xml for search engines)")
    ap.add_argument("--adsense-id", help="your AdSense publisher id, e.g. pub-1234567890123456 "
                    "(adds Google ads to the page and writes ads.txt)")
    ap.add_argument("--contact-email", help="email shown on the privacy page")
    ap.add_argument("--websites", action="store_true",
                    help="look up vendor websites (websites.py) for vendors not yet checked")
    a = ap.parse_args()
    if a.fetch:
        fetch_missing(Path(a.data))
    if a.websites:
        import websites
        cb = load_checkbook(Path(a.data))
        paid = cb[~cb["person"] & ~cb["gov"]].groupby("vkey")["Amount"].sum()  # no web lookups for people
        over = load_site_overrides(Path(a.data))
        websites.run([k for k in paid[paid >= WEB_FLOOR].index if k not in over], Path(a.data) / "websites.csv")
    out = build(Path(a.data))
    dest = Path(a.out)
    dest.mkdir(parents=True, exist_ok=True)
    sheets.write(dest, out.pop("sheets"))
    counts = out.pop("match_counts")
    text = json.dumps(out, separators=(",", ":"), default=str)
    (dest / "flags_data.json").write_text(text)
    seo(dest, a.site_url, out["meta"]["built_at"][:10])
    ads(dest, a.adsense_id, a.contact_email, out["meta"]["built_at"][:10])
    for k, v in out["checks"].items():
        print(f"check {k}: {'not run' if v is None else str(len(v)) + ' candidates'}")
    n_con = sum(g["n"] for v in out["contracts"].values() for g in v.values())
    print(f"contracts attached for {len(out['contracts']):,} flagged vendors ({n_con:,} contract records)")
    print("vendor names matched to contracts: " + "; ".join(f"{h.lower()} {n:,}" for h, n in zip(HOW, counts)))
    print(f"individual payees shown: {out['meta']['people_shown']:,}, hidden: {out['meta']['people_hidden']:,}; wrote {dest / 'flags_data.json'} ({len(text) / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
