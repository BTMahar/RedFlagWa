# CLAUDE.md

Washington State spending "Red Flags" site: Python scripts download public state
spending/contract data, run checks, and write JSON/JS data files that static HTML
pages read. Not a git repo. Windows; users run things via the `.bat` files.

## Layout
- `red_flags.py` — main build: downloads state data (`--fetch`) into `data/`
  (~300 MB, not uploaded), runs the checks, writes `flags_data.json` and
  `flags_data.js` (same data as a script, so the page works from `file://`).
- `contract_extras.py` — adds public records officers + agency websites to the
  flags data. Must run **after every** `red_flags.py` run (it rewrites the data file).
- `agency_sites.py` — agency website lookup from https://wa.gov/agency; shared by
  `contract_extras.py` and `cca.py`. Overrides: `data/agency_sites_overrides.csv`.
- `websites.py` — optional vendor website lookup (slow, hits the internet;
  results cached in `data/websites.csv`). Normally run via `red_flags.py --websites`.
  Known sites can be added by hand in `data/vendor_sites_overrides.csv` (vendor,website).
- `cca.py` — Climate Commitment Act awards → `cca_data.json/.js` for
  `climate_awards.html`. Run after `red_flags.py`; `--offline` rebuilds from `data/`.
- `law_check.py` — run by `cca.py`: adds the awards up against the shares in RCW 70A.65 → `docs/law_data.js`
  for `climate_law.html` (+ `climate_law.js/.css`). Tests spending shares only, one fiscal
  year at a time (the law says "each year" until July 2027); the data has no deposits. The formal-resolution
  split is typed in for FY2024-25 and read from `data/raw/2614103other*.xlsx` for FY2026; a year is dropped if
  it stops matching the dashboard. The law's percentages and yearly auction totals are typed into `climate_law.js`.
- `docs/` — the only output folder and everything that gets uploaded: the pages
  (`index.html` = the Red Flags page, `climate_awards.html`, `data-problems.html`),
  their generated data (`flags_data.*`, `cca_data.*`) and,
  when built with the options below, robots.txt, sitemap.xml, ads.txt and privacy.html.

## Commands
Every build is three steps, in this order (both `.bat` files do this, stopping on
the first failure):
```
pip install pandas openpyxl requests rapidfuzz gender-guesser
python red_flags.py --fetch --data data    # download + build (10–20 min); omit --fetch to build from data/
                                           # or --websites for the vendor website lookup (hours first time)
python contract_extras.py
python cca.py
```
Every script defaults to `--out docs`. Don't pass `--out`.

Publishing options: `--site-url URL` (adds canonical URL, writes robots.txt and
sitemap.xml), `--adsense-id pub-...` and `--contact-email` (adds ad code, ads.txt,
privacy.html). Reuse the same options on every rebuild.

## Design rules
- The build does **not** apply final cut-offs (dollar range, June multiple, etc.).
  It keeps every candidate above a low floor with the numbers each check needs;
  the page applies cut-offs live and remembers them in the browser.
- A flag means "worth a closer look", not proof of wrongdoing — keep wording that way.
- Show individual-person payees like any vendor (SHOW_INDIVIDUALS); skip payments to other
  governments and internal state accounts.
- Vendors are matched between payment and contract data by name (fuzzy), so
  spelling differences can produce false "no contract" flags.
- A missing vendor website is not a flag. Cards link the vendor's site when one
  is known and otherwise show only the "Search for [vendor]" button. There is no
  "No website found" check any more; `data/websites.csv` (which records vendors
  looked up with no site found) is kept for possible later use.
- The "Contracts" group (checks 12 and 14) works one contract at a time. The Agency
  Contracts data has no original-value column, and agencies report an amendment's
  amount as the new total, the amount added or $0, so never compute contract growth:
  check 12 counts amendment numbers (FY2023 on) and shows the agency's own
  `contract_modifications` notes; the page starts at 6 amendments, the build keeps 3+.
  There is no check 13: its one-contract payment comparison is a section in check 1's
  evidence (`contract_payments`, reusing check 2's monthly series). Checkbook has no
  contract numbers, so overlapping contracts share the payments.
  Check 14 flags only "Other ..." categories with a blank `purpose_of_the_contract_1`.
- To keep `flags_data` small, contract rows and check 12's amendment rows are stored as
  lists (field order in `contract_lookup` / `check_amendments`); the page expands them
  on load. Vendors flagged only by check 12 keep 8 contracts per agency, not 15. Only
  fields the page reads go in the file; turn on gzip compression on the web host.
- Evidence shows "Paid by month": `flags_data.monthly` = {vkey: {agency: [first month,
  [amount per month]]}} for every flagged vendor since July 2025 (all categories); check 9
  rows also carry their own category's `months`. Checkbook has monthly totals only.
- Comments use Supabase (project dldrffpupapasladvdmp, table `messages`; the publishable key in
  docs/index.html is meant to be public). Thread keys: `vendor:<agency>|<vk>` (`*` when no single
  agency), `contract:<agency>|<contract no as listed>`, `agency:<agency>` for agency-wide checks,
  `award:<id>` for Climate awards.
  Read/post/private rules live in supabase/comments_setup.sql (row level security), never in page code.
- The site is named "Watch WA Spend" (domain watchwaspend.org). Don't use the old name "Washington State Waste".
- Supabase project: dldrffpupapasladvdmp ("watchwaspend"), set in docs/discussion.js, docs/admin.html and docs/messages.html (moved from the old project tnwqzjlaekzhoxgzsgdt on 2026-12-18). For a new empty project run supabase/fresh_setup.sql, then admin_setup.sql.
- docs/ai_ask.js runs every "Investigate with AI" button (cards on both pages, each contract and each paying agency on the vendor page) and the "Your AI" picker in the top bar (saved in localStorage "ai-pick"). Pages call AIAsk.ask(button, questionText).
- Our own wording inside a data field (e.g. "None reported", "Not reported", "No end date") is shown in italics with class "ours" (OURS regex in each page), so readers can tell it from the state's data.
- docs/admin.html is the discussion admin page (not linked from the menus, noindex). The owner signs in with their site account and can hide (make private) or delete any post; delete also removes the replies under it. Admin rights come from the public.site_admins table and is_site_admin(), set up by supabase/admin_setup.sql.
- docs/feedback.js adds the "Feedback" button (bottom left) and its small form on every page. Entries go to Formspree (https://formspree.io/f/mwlbnlze), which emails them to the owner. Free plan: 50 submissions a month. Any element with data-feedback opens the form.
- docs/field_help.js holds the plain-language description of every field name shown in "See detail" (fact labels and table headings) on both pages. When you add or rename a field label, add its description there.
- The discussion box is docs/discussion.js + docs/discussion.css, shared by Red flags and Climate
  awards (keys `award:<id>`; run supabase/comments_add_climate_awards.sql once). Pages call
  Disc.init, Disc.select(key, label, back, open) and Disc.count(key).
- Individuals: SHOW_INDIVIDUALS in red_flags.py (True = shown by name like any vendor, the owner's
  decision after legal advice; cca.py follows it). Website lookups still skip people.
- `flags_data.payees` = [agency, vendor as paid, vkey, paid since July 2025, kind, categories] for
  every agency + vendor paid at least FLOOR, flagged or not: the page's "All vendors" view (check
  number 20 on the page, not a real check). Contracts, payers and months cover these vendors too.
- Check 5 ("just under a bidding limit") was removed at the owner's request.
- Cards show the newest public comment (Disc.preview); Climate awards has the same log-scale
  amount slider as Red flags, where the far left means any amount.
- Every page footer carries the owner's legal notice (class "legal"); keep its wording as given.
- Prefer leaving a link out over guessing (e.g. agency websites only on exact or
  clearly-winning matches).
- Everything must stay free: no API keys or paid services.
- There is no "Possible duplicate payments" check (removed from the page): the state
  publishes only monthly totals, so single payments can't be compared. Check numbers
  skip 4 on purpose.

## Data sources
- Open Checkbook: https://fiscal.wa.gov/Spending/Checkbook (updated monthly)
- Agency contracts FY2026: data.wa.gov `sdx6-a8b8`
- Master-contract sales: data.wa.gov `n8q6-4twj`
- Direct-buy policy (bidding limits): https://des.wa.gov/sites/default/files/policy-documents/POL-DES-125-03DirectBuy_0.pdf
- Gotcha: data.wa.gov `agvw-ch2s` is Amazon Business purchase data, **not** agency contracts.
- When the FY2027 agency contracts dataset appears, add its id to
  `CONTRACT_DATASETS` in `red_flags.py` and set `CURRENT_FY = 2027`.

## User-facing docs
`README.txt` is written for a non-technical user (plain language, double-click
instructions). Keep that tone when updating it.
