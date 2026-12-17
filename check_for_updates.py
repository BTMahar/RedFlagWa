"""Check the state's websites for new data. If anything changed, download it and rebuild the pages.

The daily scheduled task (set up with SetupDailyCheck.bat) runs this through AutoUpdate.bat.
You can also run it by hand:
  python check_for_updates.py               check, and update only if something changed
  python check_for_updates.py --check-only  just report what changed; download nothing
  python check_for_updates.py --force       update even if nothing changed

What it watches (cheap checks, no big downloads):
  Open Checkbook 2025-27   fiscal.wa.gov VendorPayments2527.xlsx (file date and size)
  Agency contracts         data.wa.gov dataset for the current fiscal year (last update time)
  Master-contract sales    data.wa.gov n8q6-4twj (last update time)
  Climate Commitment Act   the state's CCA map layer (last edit time)

What it last saw is kept in data/last_update_check.json, and every run is logged to
data/auto_update.log. If a rebuild fails, nothing is marked as done, so the next run tries again.
"""
import argparse
import hashlib
import json
import subprocess
import sys
from datetime import datetime
from pathlib import Path

import requests

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
STATE = DATA / "last_update_check.json"
LOG = DATA / "auto_update.log"
H = {"User-Agent": "wa-spending-tracker/1.0 (public open-data fetch)"}

# After a successful rebuild, commit the docs folder and push it to GitHub (puts the new data on the
# live site). Off: you review the pages and push yourself in GitHub Desktop. Needs git on the PATH.
AUTO_PUSH = False

sys.path.insert(0, str(HERE))
from red_flags import CONTRACT_DATASETS, CURRENT_FY  # noqa: E402  (keeps the dataset ids in one place)
from cca import LAYER  # noqa: E402

CHECKBOOK_URL = "https://fiscal.wa.gov/Spending/VendorPayments2527.xlsx"


def log(msg):
    line = f"{datetime.now():%Y-%m-%d %H:%M} {msg}"
    print(line)
    DATA.mkdir(parents=True, exist_ok=True)
    with LOG.open("a", encoding="utf-8") as f:
        f.write(line + "\n")


def sig_file(url):
    """The file's date and size from the server; if the server gives neither, a hash of the file."""
    r = requests.head(url, headers=H, timeout=60, allow_redirects=True)
    r.raise_for_status()
    lm, et, cl = r.headers.get("Last-Modified"), r.headers.get("ETag"), r.headers.get("Content-Length")
    if lm or et:
        return f"{lm or ''}|{et or ''}|{cl or ''}"
    r = requests.get(url, headers=H, timeout=900)
    r.raise_for_status()
    return "sha256:" + hashlib.sha256(r.content).hexdigest()


def sig_socrata(ds):
    j = requests.get(f"https://data.wa.gov/api/views/{ds}.json", headers=H, timeout=60).json()
    v = j.get("rowsUpdatedAt") or j.get("viewLastModified")
    if not v:
        raise ValueError(f"no update time for {ds}")
    return str(v)


def sig_arcgis(layer):
    j = requests.get(layer, params={"f": "json"}, headers=H, timeout=60).json()
    e = j.get("editingInfo") or {}
    v = e.get("dataLastEditDate") or e.get("lastEditDate")
    if not v:
        raise ValueError("no edit time on the CCA layer")
    return str(v)


SOURCES = {
    "Open Checkbook 2025-27": lambda: sig_file(CHECKBOOK_URL),
    f"Agency contracts FY{CURRENT_FY}": lambda: sig_socrata(CONTRACT_DATASETS[CURRENT_FY]),
    "Master-contract sales": lambda: sig_socrata("n8q6-4twj"),
    "Climate Commitment Act awards": lambda: sig_arcgis(LAYER),
}

STEPS = [  # the same steps as UpdateRedFlags.bat
    ["red_flags.py", "--fetch", "--data", "data"],
    ["contract_extras.py"],
    ["cca.py"],
]


def run_steps():
    for step in STEPS:
        log("running " + " ".join(step))
        p = subprocess.run([sys.executable, *step], cwd=HERE, capture_output=True, text=True)
        with LOG.open("a", encoding="utf-8") as f:
            f.write((p.stdout or "") + (p.stderr or ""))
        if p.returncode != 0:
            log(f"FAILED: {step[0]} stopped with an error (details above). Will try again next run.")
            return False
    return True


def push():
    day = datetime.now().strftime("%Y-%m-%d")
    for cmd in (["git", "add", "docs"], ["git", "commit", "-m", f"Automatic data update {day}"], ["git", "push"]):
        p = subprocess.run(cmd, cwd=HERE, capture_output=True, text=True)
        if p.returncode != 0 and not (cmd[1] == "commit" and "nothing to commit" in (p.stdout + p.stderr)):
            log(f"push step failed: {' '.join(cmd)}: {(p.stderr or p.stdout).strip()[:300]}")
            return
    log("pushed the new pages to GitHub")


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--check-only", action="store_true", help="report changes; download nothing")
    ap.add_argument("--force", action="store_true", help="rebuild even if nothing changed")
    a = ap.parse_args()

    old = json.loads(STATE.read_text(encoding="utf-8")) if STATE.exists() else {}
    new, changed = dict(old), []
    for name, fn in SOURCES.items():
        try:
            new[name] = fn()
        except Exception as e:  # a site that's down shouldn't stop the others
            log(f"couldn't check {name}: {e.__class__.__name__}: {e}")
            continue
        if old.get(name) != new[name]:
            changed.append(name)

    if not changed and not a.force:
        log("no new data")
        return 0
    log("new data: " + (", ".join(changed) if changed else "none (forced)"))
    if a.check_only:
        return 0
    if not run_steps():
        return 1
    STATE.write_text(json.dumps(new, indent=2), encoding="utf-8")
    log("pages rebuilt")
    if AUTO_PUSH:
        push()
    return 0


if __name__ == "__main__":
    sys.exit(main())
