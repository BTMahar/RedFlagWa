Watch WA Spend (watchwaspend.org) - Red Flags page
=======================================

WHAT'S IN THIS FOLDER
  UpdateRedFlags.bat   Double-click to download fresh state data and rebuild the page data.
  RebuildRedFlags.bat  Double-click to rebuild the page data from files already downloaded.
  AutoUpdate.bat       Run by the daily check: rebuilds only when the state has new data.
  SetupDailyCheck.bat  Double-click once to check for new data every day at 3:17 AM.
  RemoveDailyCheck.bat Double-click to stop the daily check.
  Check_Websites.bat   Double-click to look up vendor websites (see below).
  red_flags.py         The script that downloads the state data and runs the checks.
  contract_extras.py   Adds public records officers and agency websites to the flags.
  matching.py          Scores vendor names on payments against names on contracts.
  sheets.py            Writes the data files for the spreadsheet pages.
  cca.py               Downloads the Climate Commitment Act awards.
  agency_sites.py      Finds agency websites (used by cca.py and contract_extras.py).
  law_check.py         Compares them with the law. cca.py runs it for you.
  websites.py          Looks up vendor websites (see below).
  data                 The downloaded state files. Made the first time you update.
  docs                 Everything that goes on the web (see below).

THE SITE FOLDER
  index.html           Vendor payments. Double-click it to open it in your browser.
  contracts.html       State agency contracts.
  vendor-alerts.html   Vendor alerts: contracts ending soon, by line of work.
  climate_awards.html  Climate awards.
  climate_law.html     How climate spending compares with the shares in the law.
                       Needs climate_law.js, climate_law.css and law_data.js.
  sheets.js, sheets.css  The spreadsheet these four pages share.
  sheet_*.js           The data they show. Rebuilt by the update.
  data-problems.html   Problems with the state's spending data.
  flags_data.json      Every red flag as JSON, for the scripts and other tools.
  cca_data.js          The Climate awards the Climate page shows.
  cca_data.json        The same data as JSON.

USING IT
  1. Double-click "index.html" in the docs folder. It works without the
     internet, except for the fonts.
  2. Pick filters on the left, including dates. The dollar range starts at
     $1,000,000. Cut-offs for the red flags are under "Flag cut-offs".
  3. Click a row, then use the buttons above the sheet: "See detail", "Investigate
     with AI", "Discussion", "Records request" and so on. Your column layout and
     cut-offs are remembered in that browser.
  4. To test paid features, sign in on admin.html and use the test switch there. It
     only changes what your own browser shows.

UPDATING THE DATA
  Double-click "UpdateRedFlags.bat". It needs Python installed (python.org).
  It installs the Python packages it needs, downloads the state files into a
  "data" folder here (about 300 MB), and runs three scripts in order:
  red_flags.py, contract_extras.py and cca.py. Together they rewrite the data
  files in the docs folder. Open "docs\index.html" again afterwards.
  If a step fails, the window says so and stops.
  Use UpdateRedFlags.bat for the monthly update. To rebuild after changing the
  scripts, without downloading again, double-click "RebuildRedFlags.bat" instead.
  Automatic updates: double-click "SetupDailyCheck.bat" once. Every day at 3:17 AM
  (or as soon as the computer is on, if it was off) it checks the state's sites for
  new data, and only if something changed it downloads it and rebuilds the pages.
  What happened each day is in data\auto_update.log. It does not push to GitHub
  unless you set AUTO_PUSH = True in check_for_updates.py; review the pages and push
  yourself. "RemoveDailyCheck.bat" turns it off.
  The state's Open Checkbook is updated monthly, so once a month is enough.

  To update by hand, open a Command Prompt in this folder and run all three,
  in this order (contract_extras.py adds to the file red_flags.py just wrote):
      python red_flags.py --fetch --data data
      python contract_extras.py
      python cca.py

PUTTING IT ON THE INTERNET
  Upload everything in the docs folder to any static web host. index.html is
  the home page. The "data" folder doesn't need to go up.

SEARCH ENGINES (SEO)
  The page already has a search-friendly title and description, preview text
  for links shared on social media, structured data describing it as a public
  dataset, and a "How the checks work" section that search engines can read.
  Once you know the page's web address, rebuild with it, for example:
      python red_flags.py --data data --site-url https://yourdomain.org/
      python contract_extras.py
      python cca.py
  That adds the page's official address to it and writes robots.txt and
  sitemap.xml into the docs folder. Upload those two files to the top folder
  of your site, then add
  the site in Google Search Console and Bing Webmaster Tools and submit
  sitemap.xml so they find it sooner.

ADS (GOOGLE ADSENSE)
  Ads can only be added once the site is live on its own web address.
  1. Put the site online, then apply at https://adsense.google.com (you must be
     18 or older). Google reviews the site before approving it.
  2. Rebuild with your publisher id (shown in AdSense, starts with pub-):
       python red_flags.py --data data --site-url https://yourdomain.org/ --adsense-id pub-XXXXXXXXXXXXXXXX --contact-email you@example.com
       python contract_extras.py
       python cca.py
     That adds Google's ad code to the page, writes ads.txt and a privacy page
     (privacy.html) into the docs folder, and links the privacy page from the footer.
  3. Upload everything in the docs folder (including privacy.html, ads.txt,
     robots.txt and sitemap.xml) to the top folder of the site.
  4. In AdSense, turn on Auto ads for the site, and turn on Google's consent
     message under "Privacy & messaging" for visitors from Europe, the UK and
     Switzerland (Google requires a certified consent tool there).
  Keep using the same options every month when you rebuild, or the ad code
  stays as it was but the dates won't update.

THINGS TO KNOW
  - A flag means "worth a closer look", not proof of wrongdoing.
  - Payees who are individual people are shown by name like any other vendor
    (SHOW_INDIVIDUALS in red_flags.py). Payments to other governments and internal
    state accounts are skipped.
  - Vendors are matched between the payment and contract data by name, so a
    company spelled differently in the two can look like it has no contract.
  - The "Contracts" checks look at one contract at a time. Agencies report
    amendment amounts in different ways, so the page lists each amendment as the
    agency reported it instead of working out how much a contract grew.
  - There is no "possible duplicate payments" check, because the state only
    publishes monthly totals, not single payments.
  - data.wa.gov dataset agvw-ch2s is Amazon Business purchase data, not agency
    contracts. The FY2026 agency contracts dataset is sdx6-a8b8.
  - When the state publishes the FY2027 agency contracts dataset, add its id to
    CONTRACT_DATASETS in red_flags.py and change CURRENT_FY to 2027.

VENDOR WEBSITES (optional, you start it yourself)
  This looks up each company's website so the cards can link to it. It visits
  the internet from your PC: for each company paid at least
  $100,000 (about 10,800 of them) it tries web addresses made from the name,
  such as acmeconsulting.com and acme-consulting.org, and reads the page to see
  if it mentions the company. The first run can take a few hours; later runs
  only check new vendors. Results are kept in data\websites.csv.
  To run it, double-click "Check_Websites.bat". It also runs contract_extras.py
  and cca.py afterwards, so all the page data stays up to date. To run it by
  hand instead, open a Command Prompt in this folder and type:
      python red_flags.py --websites --data data
      python contract_extras.py
      python cca.py
  A company with no website found is not flagged. Its card just shows a
  "Search for [company name]" button. If you know a company's website, add it
  to data\vendor_sites_overrides.csv: one line per company, the name, a comma,
  then the web address.

SOURCES
  Open Checkbook: https://fiscal.wa.gov/Spending/Checkbook
  Agency contracts FY2026: https://data.wa.gov/d/sdx6-a8b8
  Master-contract sales: https://data.wa.gov/d/n8q6-4twj
  Direct-buy policy (bidding limits): https://des.wa.gov/sites/default/files/policy-documents/POL-DES-125-03DirectBuy_0.pdf
