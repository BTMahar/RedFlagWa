# Watch WA Spend: Vendor Alerts

This folder holds two versions of the Vendor Alerts program:

- **web/**: the current version, built with Next.js. See `web/README.md` to run it
  (`npm install` once, then `npm run dev`, then open http://localhost:3000).
- **This folder (Python)**: the first prototype. `python server.py`, then open http://127.0.0.1:8765.
  `index.html` is the contracts browser; `index-old.html` is the original alert profile builder.

Data files (`web/data/*.json`) are left out of GitHub. Rebuild them with `npm run data` in the web folder,
which reads the state data the red flags site downloads into `..\data`.

---

# Watch WA Spend — Vendor Alerts (Version 1)

All files are saved locally on your hard drive in:
`C:\Users\user\.gemini\antigravity\scratch\wws-vendor-alerts`

*(Note: `.gemini` starts with a dot, so it may be hidden in Windows File Explorer unless **Hidden items** is turned on under the **View** menu.)*

---

## Requirements
- **Python 3.10+** (uses only Python's built-in standard library—no `pip install` needed).

---

## How to Run

1. Open **Command Prompt** or **PowerShell** on Windows.
2. Go to the project folder:
   ```powershell
   cd C:\Users\user\.gemini\antigravity\scratch\wws-vendor-alerts
   ```
3. Start the server:
   ```powershell
   python server.py
   ```
4. Open your browser and go to:
   **http://127.0.0.1:8765**

*(Keep the terminal window open while using the app. Press `Ctrl + C` in the terminal to stop it.)*

---

## Quick Test Walkthrough
1. Click **Load Sample Vendor** at the top right (or enter your own company/keywords).
2. Click **Save Vendor Alert Profile** (saves to `wws_alerts.db` SQLite database).
3. Click **Run Alert Match** on the right to match your profile against the seeded Washington State contracts and view the **Matched Alerts Log**.

---

## Importing Your Own CSV Data
You can load real Watch WA Spend / DES / Open Checkbook exports into `wws_alerts.db` using `ingest.py`:

```python
from ingest import import_csv
import_csv("path/to/your_contracts.csv")
```

Expected CSV columns:
`contract_number`, `vendor_name`, `agency`, `category`, `procurement_method`, `purpose`, `original_value`, `current_value`, `amendment_pct`, `paid_to_date`, `start_date`, `end_date`, `is_climate_award` (`0` or `1`).

---

## Files in This Folder
- `index.html` — Web UI for vendor profile setup, live email preview, and matched alerts log
- `server.py` — Local HTTP server + REST API (`http://127.0.0.1:8765`)
- `db.py` — SQLite database layer (`wws_alerts.db`)
- `ingest.py` — Sample WA data seeder + CSV importer
- `matcher.py` — Matching engine and deduplicated alert logger
