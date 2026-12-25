"""The data files behind the spreadsheet pages (docs/sheets.js). red_flags.py calls build() and write().

  docs/sheet_pay.js        vendors, the agencies that paid them, match scores and red flag figures
  docs/sheet_contracts.js  contracts, with what was paid while each one was open
  docs/sheet_months.js     what was paid each month, for the "Dates paid" filter; loaded when it is used
  docs/sheet_detail.js     amendment lists and contract-by-contract figures; loaded when a detail opens

Rows are lists and repeated text is numbered (the tables in "t") to keep the files small. sheets.js
turns them back into named fields: change the two together. Cut-offs are applied on the page.

Date match: Checkbook has one total per month, so each month's total is compared with the contracts
that agency had open with that vendor: one (it fits), several (shared) or none (outside dates).
A shared month counts under every contract that was open, so never add those rows together.
"""
import json
from collections import defaultdict

import pandas as pd

from matching import HOW, MATCH_AT

FROM = "2025-07"            # first payment month in the current Checkbook files
PER_PAIR = 15               # ended contracts kept for a vendor at one agency (newest first)
FOREVER = 10 ** 6


class Table(dict):          # text -> number, in order of first use
    def __call__(self, text):
        return self.setdefault(text, len(self))


def _idx(ym):
    return int(ym[:4]) * 12 + int(ym[5:7]) - 1


def build(out, biz, con, match, agency_name, floor, text, agname):
    ag, cat, kind, typ, pur = Table(), Table(), Table(), Table(), Table()
    chk, meta = out["checks"], out["meta"]
    agy_of = {v: k for k, v in agency_name.items()}
    con = con.reset_index(drop=True)
    con["s"] = [-1 if pd.isna(x) else x.year * 12 + x.month - 1 for x in con["start"]]
    con["e"] = [FOREVER if pd.isna(x) or x.year >= 2200 else x.year * 12 + x.month - 1 for x in con["end"]]
    groups = {(int(a), k): list(g.itertuples()) for (a, k), g in con.groupby(["agy", "vkey"])}
    amend = {(r["agency"], r["no"]): r for r in chk["12"]}
    vague = {(r["agency"], r["no"]) for r in chk["14"]}

    # red flag figures by agency + vendor; the page applies the cut-offs
    figures = defaultdict(dict)
    vk = lambda r: r["vk"]
    for r in chk["1"]:
        figures[r["agency"], vk(r)][1] = [r["paid"], r["value"], r["over"], r["n"]]
    for r in chk["2"]:
        figures[r["agency"], vk(r)][2] = [r["end"], r["after"]]
    for r in chk["3"]:
        figures[r["agency"], vk(r)][3] = [r["paid"], r["category"]]
    for r in chk["8"] or []:
        for a in r["agencies"]:
            figures[a, vk(r)][8] = [r["paid"], r["first"], len(r["agencies"])]
    for r in chk["9"]:
        figures[r["agency"], vk(r)].setdefault(9, []).append([r["category"], r["paid"], r["cat_total"], r["share"], r["n_vendors"]])
    for r in chk["10"] or []:
        figures[r["agency"], vk(r)][10] = [r["reported"], r["paid"], r["diff"], r["contracts"]]

    contracts, number = [], {}

    def contract(r):
        a = agname(r.agy, r.agency, agency_name)
        if r.Index not in number:
            number[r.Index] = len(contracts)
            am = amend.get((a, r.agency_contract_no))
            day = lambda x: "" if pd.isna(x) else x.strftime("%Y-%m-%d")
            contracts.append([r.agency_contract_no, str(r.vendor).strip(), ag(a), day(r.start),
                              "open" if r.e == FOREVER and not pd.isna(r.end) else day(r.end), round(r.cost), typ(text(r.ptype, 80)),
                              pur(text(r.purpose)), text(r.desc, 300), am["n"] if am else 0,
                              int((a, r.agency_contract_no) in vague), int(r.fy) if pd.notna(r.fy) else 0, 0, 0])
        return number[r.Index]

    months = biz[biz["ym"] >= FROM].groupby(["Agy", "vkey", "ym"])["Amount"].sum()
    by_pair = defaultdict(list)
    for (a, k, ym), x in months.items():
        if round(x, 2):
            by_pair[int(a), k].append((_idx(ym), float(x)))

    vendors, monthly, where, shared = [], [], {}, defaultdict(lambda: [0.0, 0, 0.0, 0])
    tied = defaultdict(list)                          # agency + contract vendor -> payment rows that match it
    start = _idx(FROM)
    for a, vendor, k, paid, kd, cats in out["payees"]:   # biggest first
        n = agy_of[a]
        score, how, ck, cname = match[n, k]
        rows = groups.get((n, ck), []) if score >= MATCH_AT else []
        one = sh = none = 0.0
        n1 = ns = n0 = 0
        for m, x in by_pair[n, k]:
            live = [r for r in rows if 0 <= r.s <= m <= r.e]
            if len(live) == 1:
                one += x; n1 += 1
            elif live:
                sh += x; ns += 1
            else:
                none += x; n0 += 1
            for r in live:
                q = shared[r.Index]
                i = 0 if len(live) == 1 else 2
                q[i] += x; q[i + 1] += 1
        live = [r for r in rows if r.e >= start and r.s >= 0 or r.e == FOREVER]
        ended = sorted((r for r in rows if r not in live), key=lambda r: -r.e)[:PER_PAIR] if len(rows) < 2000 else []
        ids = [contract(r) for r in sorted(live, key=lambda r: -r.s)] + [contract(r) for r in ended]
        split = [round(one), n1, round(sh), ns, round(none), n0] if rows else 0
        if k not in where:
            where[k] = len(vendors)
            site = out["websites"].get(vendor, "")
            vendors.append([vendor, k, kind(kd), site, []])
            monthly.append([])
        v = vendors[where[k]]
        v[4].append([ag(a), paid, [cat(c) for c in cats], score, how, cname if cname.upper() != vendor.upper() else "", split,
                     ids, len(live), {str(c): f for c, f in figures.get((a, k), {}).items()}])
        by = {m - start: round(x) for m, x in by_pair[n, k] if round(x)}   # [months after FROM, amount, amount, ...]
        monthly[where[k]].append([min(by), *(by.get(i, 0) for i in range(min(by), max(by) + 1))] if by else [])
        if rows:
            tied[n, ck].append((where[k], len(v[4]) - 1))
    paid_through = _idx(meta["payments_through"])
    for r in con.itertuples():                        # open contracts and flagged ones with no matched payment
        a = agname(r.agy, r.agency, agency_name)
        if r.e >= paid_through or (a, r.agency_contract_no) in amend or (a, r.agency_contract_no) in vague:
            contract(r)
    for r in con.itertuples():
        if r.Index in number:
            c = contracts[number[r.Index]]
            t = tied.get((int(r.agy), r.vkey))
            if t:
                q = shared.get(r.Index, [0, 0, 0, 0])
                c[12] = [round(q[0]), q[1], round(q[2]), q[3]]
                c[13] = t

    lists = lambda t: list(t)
    wide = [[6, ag(r["agency"]), r["total"], r["non"], r["share"], r["n_non"], r["n"], r["types"]] for r in chk["6"]] + \
           [[7, ag(r["agency"]), r["june"], r["avg"], r["ratio"]] for r in chk["7"]]
    head = {"built": meta["built_at"], "through": meta["payments_through"], "datasets": meta["contract_datasets"],
            "floor": floor, "match_at": MATCH_AT}
    pay = {"meta": head, "t": {"cat": lists(cat), "kind": lists(kind), "how": HOW}, "vendors": vendors, "wide": wide}
    conf = {"meta": head, "t": {"type": lists(typ), "purpose": lists(pur)}, "rows": contracts}
    pay["t"]["ag"] = lists(ag)                        # last: contracts add agencies too
    detail = {"amend": {f'{r["agency"]}|{r["no"]}': r["rows"] for r in chk["12"]},
              "per": {f'{r["agency"]}|{r["vk"]}': r["per"] for r in chk["1"] if r["per"]}}
    return {"pay": pay, "contracts": conf, "months": {"from": FROM, "rows": monthly}, "detail": detail}


def write(dest, data):
    for name, d in data.items():
        t = json.dumps(d, ensure_ascii=False, separators=(",", ":"), default=str)
        (dest / f"sheet_{name}.js").write_text(f"window.SHEET_{name.upper()}={t};\n", encoding="utf-8")
        print(f"wrote {dest / f'sheet_{name}.js'} ({len(t.encode()) / 1e6:.1f} MB)")
