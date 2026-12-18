Watch WA Spend (watchwaspend.org) - Red Flags page
=======================================

WHAT'S IN THIS FOLDER
  Red Flags.html       The page. Double-click it to open it in your browser.
  flags_data.js        The flagged spending the page shows (built from state data).
  flags_data.json      The same data as JSON, for a web host or other tools.
  red_flags.py         The script that downloads the state data and runs the checks.
  websites.py          The "No website found" check (see below).
  UpdateRedFlags.bat   Double-click to download fresh state data and rebuild the page data.
  RebuildRedFlags.bat  Double-click to rebuild the page data from files already downloaded.
  AutoUpdate.bat       Run by the daily check: rebuilds only when the state has new data.
  SetupDailyCheck.bat  Double-click once to check for new data every day at 3:17 AM.
  RemoveDailyCheck.bat Double-click to stop the daily check.

USING IT
  1. Double-click "Red Flags.html". It works without the internet, except for the fonts.
  2. Change the cut-offs at the top (the big money line starts at $1,000,000).
     Your settings are remembered in that browser.
  3. Pick a check in the menu on the left to see how it works, and click
     "See evidence" on any flag to see the numbers and links to the state's records.

UPDATING THE DATA
  Double-click "UpdateRedFlags.bat". It needs Python installed (python.org).
  It installs the Python packages it needs, downloads the state files into a
  "data" folder here (about 300 MB), and rewrites flags_data.js and flags_data.json.
  Open "Red Flags.html" again afterwards.
  The state's Open Checkbook is updated monthly, so once a month is enough.
  To rebuild after changing the scripts, without downloading again, double-click
  "RebuildRedFlags.bat" instead.
  Automatic updates: double-click "SetupDailyCheck.bat" once. Every day at 3:17 AM
  (or as soon as the computer is on, if it was off) it checks the state's sites for
  new data, and only if something changed it downloads it and rebuilds the pages.
  What happened each day is in data\auto_update.log. It does not push to GitHub
  unless you set AUTO_PUSH = True in check_for_updates.py; review the pages and push
  yourself. "RemoveDailyCheck.bat" turns it off.

PUTTING IT ON THE INTERNET
  Upload "Red Flags.html" (rename it index.html if the host expects that) and
  flags_data.js to any static web host. The "data" folder doesn't need to go up.

SEARCH ENGINES (SEO)
  The page already has a search-friendly title and description, preview text
  for links shared on social media, structured data describing it as a public
  dataset, and a "How the checks work" section that search engines can read.
  Once you know the page's web address, rebuild with it, for example:
      python red_flags.py --data data --out . --site-url https://yourdomain.org/
  That adds the page's official address to it and writes robots.txt and
  sitemap.xml. Upload those two files to the top folder of your site, then add
  the site in Google Search Console and Bing Webmaster Tools and submit
  sitemap.xml so they find it sooner. Name the page index.html on the host.

ADS (GOOGLE ADSENSE)
  Ads can only be added once the site is live on its own web address.
  1. Put the site online, then apply at https://adsense.google.com (you must be
     18 or older). Google reviews the site before approving it.
  2. Rebuild with your publisher id (shown in AdSense, starts with pub-):
       python red_flags.py --data data --out . --site-url https://yourdomain.org/ --adsense-id pub-XXXXXXXXXXXXXXXX --contact-email you@example.com
     That adds Google's ad code to the page, writes ads.txt and a privacy page
     (privacy.html), and links the privacy page from the footer.
  3. Upload index.html, flags_data.js, privacy.html, ads.txt, robots.txt and
     sitemap.xml to the top folder of the site.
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
  - "Possible duplicate payments" can't run: the state only publishes monthly totals.
  - data.wa.gov dataset agvw-ch2s is Amazon Business purchase data, not agency
    contracts. The FY2026 agency contracts dataset is sdx6-a8b8.
  - When the state publishes the FY2027 agency contracts dataset, add its id to
    CONTRACT_DATASETS in red_flags.py and change CURRENT_FY to 2027.

NO WEBSITE FOUND CHECK (optional, you start it yourself)
  This check visits the internet from your PC: for each company paid at least
  $100,000 (about 10,800 of them) it tries web addresses made from the name,
  such as acmeconsulting.com and acme-consulting.org, and reads the page to see
  if it mentions the company. The first run can take a few hours; later runs
  only check new vendors. Results are kept in data\websites.csv.
  To run it, open a Command Prompt in this folder and type:
      python red_flags.py --websites --data data --out .
  Until it has run, the check shows "Coming soon" on the page.

SOURCES
  Open Checkbook: https://fiscal.wa.gov/Spending/Checkbook
  Agency contracts FY2026: https://data.wa.gov/d/sdx6-a8b8
  Master-contract sales: https://data.wa.gov/d/n8q6-4twj
  Direct-buy policy (bidding limits): https://des.wa.gov/sites/default/files/policy-documents/POL-DES-125-03DirectBuy_0.pdf
