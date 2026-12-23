# Watch WA Spend — Vendor Alerts (Next.js)

A subscription site where vendors browse Washington State contracts and save alerts
(expiring contracts, amendments, new awards, master-contract activity, Climate Commitment Act awards).

- **Visitors (demo):** real state contracts as they stood on **20 Dec 2024**, so nothing shown is still open.
- **Subscribers:** today's contracts. The server decides which file to send, so demo visitors never receive current data.

## Run it on your PC

1. Install **Node.js 20 or newer** from https://nodejs.org (the LTS version).
2. Open Command Prompt in this `web` folder and run:
   ```
   npm install
   npm run dev
   ```
3. Open **http://localhost:3000**. Press `Ctrl + C` in the window to stop it.

## Refresh the data

After the red flags site's data update, rebuild the data files (needs Python with pandas and rapidfuzz, which the red flags site already uses):
```
npm run data
```
By default it reads from `Documents\RedFlagWa\data`: the agency contracts for FY2025 and FY2026, the CCA report,
and the public records officer list (`records_officers.html`). Point it elsewhere with
`python scripts/build_data.py --data path\to\data`, or name files with `--contracts`, `--cca` and `--records`.
It prints any agencies with no records officer match; add those to `RedFlagWa\data\records_overrides.csv`
as `agency,email,officer,page`, the same file the red flags site uses.
To move the demo date, change `DEMO_AS_OF` at the top of `scripts/build_data.py`.

## What's real and what's a placeholder

| Piece | Now | To go live |
|---|---|---|
| Contract browser, filters, sorting, column resize and move, detail view | Working | — |
| Demo vs. subscriber data | Working (server picks the file) | — |
| Sign-up | Placeholder: checks the form, then signs you in as a subscriber. Nothing stored or charged. | Supabase Auth for accounts, Stripe Checkout for payment, Stripe webhook marks them a subscriber (`app/api/signup/route.ts`) |
| Saved alerts | Kept in the visitor's own browser | Store in Supabase; a daily Vercel Cron job runs each alert against new data (`app/api/alerts/route.ts`) |
| Email / text alerts | Checkboxes only | Resend for email, Twilio for text |
| Public records request (in Detail) | Working: builds the request, fills in the agency's records officer, opens it in your own email program | — |

Keys for those services go in `.env.local` (copy `.env.example`). None are needed for the demo.

## Hosting

Vercel is the simplest fit for Next.js: push this folder to a GitHub repo, import it at vercel.com, add the
`.env.local` values as Environment Variables, and point watchwaspend.org (or a subdomain such as
alerts.watchwaspend.org) at it in Namecheap. The data files ship with the site, so redeploy after `npm run data`.

## Files

- `app/page.tsx` — the page; reads who is signed in
- `components/Browser.tsx` — the whole interface (sidebar groups, table, detail, saved alerts, sign-up)
- `app/api/contracts` — sends the contract list for the visitor's plan; `/api/contracts/[id]` sends one contract's details
- `app/api/signup`, `app/api/alerts` — placeholders described above
- `lib/session.ts` — placeholder signed-cookie session
- `scripts/build_data.py` — builds `data/demo.json`, `data/current.json` and `data/records.json`
