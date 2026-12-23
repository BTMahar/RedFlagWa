"""Match vendor names in Open Checkbook payments to vendor names on agency contracts.

The state publishes no key that links the two, so names are compared within one agency.
match_vendors() scores every agency + vendor pair from 0 to 100:

  100   the same name once "Inc", "LLC", punctuation and so on are removed (red_flags.norm)
  100   the same name once the contract's name is cut at 32 letters, where Checkbook cuts its own
  100   the contract's trade name ("doing business as")
  90+   a close spelling, such as "Dist" for "District": the score is the exact similarity
  <90   no contract found (the closest name is kept so readers can judge for themselves)

Guards keep look-alikes apart. Numbers must be equal ("Fire District 5" is not "Fire District 15"),
and so must initials when both names have one ("David W" is not "David L"). One-word names must be
nearly identical ("Vertiv" is not "Veritiv"). Adult family homes are compared without those words.
"""
import re
from collections import defaultdict

MATCH_AT = 90             # a score this high counts as a match
CHECKBOOK_CUT = 32        # letters Open Checkbook keeps of a vendor's name
SAME, CUT, DBA, CLOSE, NONE, NODATA = range(6)
HOW = ["Same name", "Same name, cut short at 32 letters", "Trade name (d/b/a)", "Close spelling",
       "No contract found", "Agency not in the contract data"]
SHARED = {"ADULT", "FAMILY", "HOME", "HOMES", "AFH"}


COUNT = {"ONE": "1", "TWO": "2", "THREE": "3", "FOUR": "4", "FIVE": "5", "SIX": "6", "SEVEN": "7", "EIGHT": "8",
         "NINE": "9", "TEN": "10", "II": "2", "III": "3", "IV": "4", "VI": "6"}


def numbers(name):
    return {COUNT.get(t, t) for t in name.split() if t in COUNT} | set(re.findall(r"\d+", name))


def similarity(a, b, fuzz):
    s = fuzz.token_sort_ratio(a, b)
    if s < 75:
        return s
    if numbers(a) != numbers(b):
        return min(s, 70)
    ia, ib = ({t for t in x.split() if len(t) == 1} for x in (a, b))
    if ia and ib and not ia & ib:
        return min(s, 70)
    if min(len(a.split()), len(b.split())) == 1 and s < 95:
        return min(s, 85)
    ta, tb = ([t for t in x.split() if t not in SHARED] for x in (a, b))
    if len(ta) < len(a.split()):
        s = min(s, fuzz.token_sort_ratio(" ".join(t for t in ta if len(t) > 2 or t in tb), " ".join(tb)))
    return s


def match_vendors(pairs, con, con_rows, norm):
    """pairs: (agency number, vendor as paid, vendor key). Returns
    {(agency number, vendor key): (score, HOW number, contract vendor key, contract vendor name)}."""
    from rapidfuzz import fuzz, process
    names, cut, trade = defaultdict(dict), defaultdict(dict), defaultdict(dict)
    for agy, key, name in zip(con["agy"], con["vkey"], con["vendor"]):
        if key:
            names[int(agy)].setdefault(key, str(name).strip())
            cut[int(agy)].setdefault(norm(str(name).strip()[:CHECKBOOK_CUT]), key)
    if "contractor_name_d_b_a_optional" in con_rows:
        d = con_rows[con_rows["agy"].notna() & con_rows["contractor_name_d_b_a_optional"].notna()]
        for agy, key, name in zip(d["agy"], d["vkey"], d["contractor_name_d_b_a_optional"]):
            t = norm(name)
            if len(t) > 3 and t != "NAN" and key in names[int(agy)]:
                trade[int(agy)].setdefault(t, key)
    out = {}
    for agy, vendor, key in pairs:
        agy = int(agy)
        known = names.get(agy)
        if not known:
            out[agy, key] = (0, NODATA, "", "")
        elif key in known:
            out[agy, key] = (100, SAME, key, known[key])
        elif len(str(vendor).strip()) >= CHECKBOOK_CUT - 1 and key in cut[agy]:
            k = cut[agy][key]
            out[agy, key] = (100, CUT, k, known[k])
        elif key in trade[agy]:
            k = trade[agy][key]
            out[agy, key] = (100, DBA, k, known[k])
        else:
            best = max(((similarity(key, x[0], fuzz), x[0]) for x in
                        process.extract(key, list(known), scorer=fuzz.token_sort_ratio, limit=6)), default=(0, ""))
            score = int(best[0] * 10) / 10          # rounded down, so 89.96 never shows as 90
            score = int(score) if score == int(score) else score
            out[agy, key] = (score, CLOSE if score >= MATCH_AT else NONE, best[1], known.get(best[1], ""))
    return out
