"""Build the contract data files for Watch WA Spend Vendor Alerts.

Reads the agency contracts files the red flags site downloads (Documents\\RedFlagWa\\data\\
agency_contracts_fy2025.csv and agency_contracts_fy2026.csv) and writes into ../data:

  demo.json     - contracts as they stood on DEMO_AS_OF (an older date), shown to
                  visitors who haven't signed up, so nothing in it is still biddable
  current.json  - contracts as they stand today, served only to subscribers
  records.json  - each agency's public records officer, from the Code Reviser's directory
                  the red flags site downloads (records_officers.html), plus your fixes
                  in records_overrides.csv next to it

Usage:  python scripts/build_data.py
        python scripts/build_data.py --data D:\\path\\to\\RedFlagWa\\data
        python scripts/build_data.py --contracts a.csv b.csv --cca cca.csv --records folder
Needs:  pip install pandas rapidfuzz
"""
import argparse, csv, html, json, re, sys
from datetime import date
from pathlib import Path
import pandas as pd

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "data"
DEFAULT_DATA = Path.home() / "Documents" / "RedFlagWa" / "data"
CONTRACT_FILES = ["agency_contracts_fy2025.csv", "agency_contracts_fy2026.csv"]
DEMO_AS_OF = pd.Timestamp("2024-12-20")
RECORDS_DIRECTORY_URL = "https://leg.wa.gov/media/e2za2xis/prolist.htm"
LATEST_REAL_END = pd.Timestamp("2060-12-31")  # later end dates are typos (3027) or "no end" (9999)

# Spending object codes grouped into the industry categories vendors pick from.
INDUSTRY = {
    "IT & Telecom": "CD EY 8 EB EL JB JQ 7 12 CH",
    "Consulting & Professional Services": "CZ CA 1 CB CE CF CG CJ CK CC EN EG SC TC ET EM EV EU EX EW",
    "Healthcare & Social Services": "NB NH NA 17 BD",
    "Grants & Benefits": "NZ SN TN NX",
    "Construction & Engineering": "JK JH JF JJ JL JZ SJ 22 28 13 30 5 JE",
    "Facilities & Maintenance": "EE EK EC EH ED 23 16 14 11 10 EP",
    "Transportation & Fleet": "4 ES 29 GN",
    "Environment & Clean Energy": "31 27 2",
    "Goods & Supplies": "18 EZ EA EJ 21 3 FA SE 9 15 20 24 25 26 6 19 EF JA JC JD JM TE EQ",
    "Other contractual services": "ER",
}
CODE_TO_IND = {c: name for name, codes in INDUSTRY.items() for c in codes.split()}


def proc_group(s):
    s = str(s).replace("\u2013", "-").strip().lower()
    if s in ("nan", ""): return "Not given"
    if "sole source" in s: return "Sole source"
    if "emergency" in s: return "Emergency"
    if "exception" in s: return "Competitive - exceptions"
    if s.startswith("direct buy"): return "Direct buy (non-competitive)"
    if "statewide" in s or "master" in s or "convenience" in s: return "Statewide / master contract"
    if s.startswith("client service"): return "Client services (exempt)"
    if "interlocal" in s or "interagency" in s or s in ("mou", "memorandum of understanding", "cooperative agreement"): return "Interlocal / interagency"
    if "grant" in s: return "Grant"
    if "non-financial" in s or s == "nfc": return "Non-financial"
    if s == "revenue": return "Revenue"
    if "competitive" in s or "rfp" in s or "request for" in s or "solicitation" in s or s == "procurement": return "Competitive"
    return "Other"


def money(col):
    """Dollar amounts come as numbers in some years and as text like "$   10,500.00" or "($500.00)" in others."""
    t = col.astype(str).str.strip()
    neg = t.str.contains(r"\(") & t.str.contains(r"\)")
    v = pd.to_numeric(t.str.replace(r"[$,()\s]", "", regex=True), errors="coerce")
    return v.where(~neg, -v)


def norm_name(s):
    s = re.sub(r"[^a-z0-9 ]", " ", str(s).lower())
    return " ".join(w for w in s.split() if w not in {"inc", "llc", "co", "corp", "corporation", "company", "ltd", "the", "of"})


PLACEHOLDER = {"", "nan", "none", "-", "n/a", "na"}


def first_text(s):
    s = s.dropna().astype(str).str.strip()
    s = s[~s.str.lower().isin(PLACEHOLDER)]
    return s.iloc[0] if len(s) else ""


def last_text(s):
    s = s.dropna().astype(str).str.strip()
    s = s[(s != "") & (s != "nan")]
    return s.iloc[-1] if len(s) else ""


def load(contract_files, cca_file):
    parts = []
    for f in contract_files:
        if Path(f).exists():
            parts.append(pd.read_csv(f, low_memory=False)); print(f"read {f}: {len(parts[-1]):,} rows")
        else:
            print(f"skipped {f}: not found")
    if not parts:
        raise SystemExit("No contract files found. Pass --data or --contracts.")
    d = pd.concat(parts, ignore_index=True)  # later files come last, so they win below
    d["key"] = d.agency_number_agency_name.astype(str).str.strip() + "|" + d.agency_contract_no.astype(str).str.strip()
    d["amd"] = d.agency_contract_amendment.astype(str).str.strip()
    # The same contract and amendment rows appear in more than one fiscal year's file. Keep one copy of each.
    d = d.drop_duplicates(subset=["key", "amd"], keep="last")
    d["procg"] = d.procurement_type.map(proc_group)
    for col in ["cost_of_contract", "federal_amount", "state_amount", "other_amount"]:
        d[col] = money(d[col])
    D = lambda s: pd.to_datetime(s, errors="coerce", format="ISO8601")
    d["end"] = D(d.contract_effective_end_date).fillna(D(d.period_of_performance_end))
    d.loc[d.end > LATEST_REAL_END, "end"] = pd.NaT
    d["start"] = D(d.contract_effective_start).fillna(D(d.period_of_performance_start))
    d["ps"], d["pe"] = D(d.period_of_performance_start), D(d.period_of_performance_end)
    # The original filing first (its amendment number equals the contract number), then amendments in order.
    d["is_amd"] = (d.amd != d.agency_contract_no.astype(str).str.strip()).astype(int)
    d = d.sort_values(["key", "is_amd", "start", "amd"])
    g = d.groupby("key", sort=False)
    # Funding split comes from the filing that carries the contract's value (normally the original).
    top = d.loc[d.cost_of_contract.fillna(float("-inf")).groupby(d.key).idxmax()].set_index("key")
    k = pd.DataFrame({
        "end": g.end.max(), "start": g.start.min(), "cost": g.cost_of_contract.max(),
        "cmin": g.cost_of_contract.apply(lambda s: s[s > 0].min()),
        "agency": g.agency_number_agency_name.first(), "no": g.agency_contract_no.first(),
        "vendor": g.contractor_name_search_for.agg(first_text), "obj": g.purpose_of_the_contract.agg(first_text),
        "desc": g.purpose_of_the_contract_1.agg(first_text), "lastnote": g.purpose_of_the_contract_1.agg(last_text),
        "proc": g.procg.first(), "procraw": g.procurement_type.agg(first_text),
        "rows": g.amd.nunique(),
        "svn": g.statewide_vendor_number.agg(last_text), "expl": g.explanation_of_costs_optional.agg(last_text),
        "dba": g.contractor_name_d_b_a_optional.agg(last_text), "mwbe": g.minority_woman_owned.agg(last_text),
        "sb": g.small_business.agg(last_text), "vet": g.veteran.agg(last_text), "mods": g.contract_modifications.agg(last_text),
        "ps": g.ps.min(), "pe": g.pe.max(),
        "amends": g.amd.agg(lambda s: ", ".join(dict.fromkeys(str(x) for x in s if str(x) not in ("nan", "")))[:200]),
    })
    k["fed"], k["state"], k["oth"] = top.federal_amount, top.state_amount, top.other_amount
    code = k.obj.str.extract(r"^([A-Z0-9]{1,2})\s*-", expand=False).fillna("").str.replace(r"^0(\d)$", r"\1", regex=True)
    k["ind"] = code.map(CODE_TO_IND).fillna("Internal / no code")
    # Revenue agreements bring money in to the state, and non-financial ones carry none: neither is work to bid on.
    k = k[~k.proc.isin(["Revenue", "Non-financial"])]
    k["agency"] = k.agency.astype(str).str.replace(r"^\d+\s*-?\s*", "", regex=True).str.strip()
    k["vendor"] = k.vendor.astype(str).str.strip()
    try:
        cc = pd.read_csv(cca_file, header=2, low_memory=False)
        rec = {norm_name(x) for x in cc["Pass-Through Recipient"].dropna()} - {""}
    except Exception as e:  # CCA file is optional
        print("CCA file not read:", e); rec = set()
    k["cca"] = k.vendor.map(lambda v: norm_name(v) in rec)
    return k[k.cost > 0]


def clean(v):
    """Blank out missing values so the file is valid JSON."""
    if isinstance(v, float) and v != v: return ""
    if isinstance(v, list): return [clean(x) for x in v]
    if isinstance(v, dict): return {k: clean(x) for k, x in v.items()}
    if isinstance(v, str) and v.strip().lower() == "nan": return ""
    return v


def rows_as_of(k, as_of, horizon_days=None):
    """Contracts still running on as_of (or started in the year before it).
    horizon_days, if given, keeps only those ending within that many days, to keep the demo file small."""
    running = (k.end >= as_of) if horizon_days is None else ((k.end >= as_of) & (k.end <= as_of + pd.Timedelta(days=horizon_days)))
    keep = k[running | ((k.start >= as_of - pd.Timedelta(days=365)) & (k.start <= as_of))]
    keep = keep[(keep.start.isna()) | (keep.start <= as_of)]
    f = lambda x: "" if pd.isna(x) else x.strftime("%Y-%m-%d")
    n = lambda x: None if pd.isna(x) else round(float(x))
    out = []
    for r in keep.itertuples():
        extra = {"Procurement type (as filed)": r.procraw, "Federal amount": n(r.fed), "State amount": n(r.state),
                 "Other amount": n(r.oth), "Statewide vendor number": r.svn, "Doing business as": r.dba,
                 "Explanation of costs": r.expl, "Minority / woman owned": r.mwbe, "Small business": r.sb,
                 "Veteran owned": r.vet, "Contract modifications": r.mods,
                 "Performance period": (f(r.ps) + " to " + f(r.pe)).strip(" to"), "Amendment numbers on file": r.amends,
                 "Latest amendment note": r.lastnote if r.lastnote and r.lastnote != r.desc else ""}
        out.append(clean([r.ind, f(r.end), round(float(r.cost)), r.agency, str(r.no), r.vendor, r.obj, r.desc, r.proc,
                    int(r.rows), f(r.start), n(r.cmin), int(r.cca), extra]))
    return out


# ---- public records officers (same matching as the red flags site's contract_extras.py) ----
SUFFIX = re.compile(r"\b(INC|INCORPORATED|LLC|L L C|LLP|LP|PLLC|PC|PS|CORP|CORPORATION|CO|COMPANY|LTD|LIMITED|THE|DBA)\b")
AGENCY_STOP = re.compile(r"\b(DEPT|DEPARTMENT|OF|WA|WASH|WASHINGTON|ST|STATE|THE)\b")


def agency_key(name):
    s = str(name).upper().replace("&", " AND ")
    s = re.sub(r"['.’]", "", s)
    s = re.sub(r"[^A-Z0-9 ]", " ", s)
    s = SUFFIX.sub(" ", s)
    return re.sub(r"\s+", " ", AGENCY_STOP.sub(" ", s)).strip()


def flip(name):
    """'Gambling Commission, Washington State' -> 'Washington State Gambling Commission'."""
    if ", " in name:
        a, b = name.rsplit(", ", 1)
        return f"{b} {a}"
    return name


def _text(s):
    s = re.sub(r"(?i)<br\s*/?>", " ", s)
    s = re.sub(r"<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", html.unescape(s)).strip()


def parse_directory(page):
    m = re.search(r"as of\s*(\d{1,2}/\d{1,2}/\d{4})", page, re.I)
    rows = []
    for tr in re.findall(r"(?is)<tr[^>]*>(.*?)</tr>", page):
        cells = re.findall(r"(?is)<t[dh][^>]*>(.*?)</t[dh]>", tr)
        mail = re.search(r"(?i)mailto:([^\"'<>\s?]+)", tr)
        if len(cells) < 2 or not mail:
            continue
        first = _text(cells[0])
        link = re.search(r"https?://\S+", first)
        agency = re.sub(r"\s+", " ", re.sub(r"https?://\S+", " ", first)).strip()
        if agency:
            rows.append({"agency": agency, "officer": _text(cells[1]), "email": html.unescape(mail.group(1)).strip(), "page": link.group(0) if link else ""})
    return (m.group(1) if m else ""), rows


def match(names, entries):
    """Exact key first, then a close match only when one directory entry clearly wins."""
    from rapidfuzz import fuzz, process
    by_key = {}
    for d in entries:
        k = agency_key(flip(d["agency"]))
        if not k:
            continue
        if k in by_key:
            if by_key[k] is not None and by_key[k]["email"].lower() != d["email"].lower():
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
        (found.__setitem__(n, d) if d else unmatched.append(n))
    return found, unmatched


def build_records(agencies, records_dir):
    page_file = Path(records_dir) / "records_officers.html"
    if not page_file.exists():
        print(f"records officers: {page_file} not found, so requests won't have an email filled in")
        return {"source": RECORDS_DIRECTORY_URL, "asOf": "", "agencies": {}}
    as_of, rows = parse_directory(page_file.read_text(encoding="utf-8", errors="replace"))
    try:
        found, unmatched = match(agencies, rows)
    except ImportError:
        print("records officers: run  pip install rapidfuzz  to match agency names"); found, unmatched = {}, sorted(agencies)
    out = {n: {"office": flip(d["agency"]), "officer": d["officer"], "email": d["email"], "page": d["page"]} for n, d in found.items()}
    ov = Path(records_dir) / "records_overrides.csv"
    if ov.exists():
        with ov.open(encoding="utf-8-sig", newline="") as fh:
            for r in csv.DictReader(fh):
                a = (r.get("agency") or "").strip()
                if a in agencies and ((r.get("email") or "").strip() or (r.get("page") or "").strip()):
                    out[a] = {"office": a, "officer": (r.get("officer") or "").strip(), "email": (r.get("email") or "").strip(), "page": (r.get("page") or "").strip()}
                    if a in unmatched: unmatched.remove(a)
    print(f"records officers: matched {len(out)} of {len(agencies)} agencies (directory as of {as_of or 'unknown'})")
    if unmatched:
        print("  no match for: " + "; ".join(unmatched[:15]) + (" …" if len(unmatched) > 15 else ""))
        print(f"  add them to {ov} as agency,email,officer,page")
    return {"source": RECORDS_DIRECTORY_URL, "asOf": as_of, "agencies": out}


def main():
    ap = argparse.ArgumentParser(description="Build the Vendor Alerts data files.")
    ap.add_argument("--data", default=str(DEFAULT_DATA), help="folder with the red flags site's data (default: Documents\\RedFlagWa\\data)")
    ap.add_argument("--contracts", nargs="+", help="agency contracts CSV files (default: FY2025 and FY2026 in --data)")
    ap.add_argument("--cca", help="CCA report CSV (default: cca_report_extended_appendix__fy26.csv in --data)")
    ap.add_argument("--records", help="folder with records_officers.html (default: --data)")
    a = ap.parse_args()
    data = Path(a.data)
    k = load(a.contracts or [data / f for f in CONTRACT_FILES], a.cca or data / "cca_report_extended_appendix__fy26.csv")
    OUT.mkdir(exist_ok=True)
    today = pd.Timestamp(date.today())
    for name, as_of, horizon in (("demo", DEMO_AS_OF, 365), ("current", today, None)):
        rows = rows_as_of(k, as_of, horizon)
        payload = {"asOf": as_of.strftime("%Y-%m-%d"), "source": "data.wa.gov agency contracts, FY2025 and FY2026 filings", "rows": rows}
        (OUT / f"{name}.json").write_text(json.dumps(payload, separators=(",", ":"), allow_nan=False), encoding="utf-8")
        print(f"{name}.json: {len(rows):,} contracts as of {payload['asOf']}")
    rec = build_records(set(k.agency), a.records or data)
    (OUT / "records.json").write_text(json.dumps(rec, separators=(",", ":"), allow_nan=False), encoding="utf-8")


if __name__ == "__main__":
    main()
