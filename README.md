# Medicalcu

_Medicine price search, billing and discount calculator for Bangladesh (formerly "Medicine Calculator BD")._

Medicine price search, billing and percentage-discount calculator for Bangladesh (৳ BDT).
React + TypeScript + Vite + Tailwind, Supabase (Postgres, Auth, Edge Functions), installable PWA, ready for Capacitor (Android).

## Features
- **Search** by brand, generic, strength or manufacturer (multi-word, e.g. `para 500`). Every result shows its price **source**, last-updated date, and a cached/stale flag.
- **Manual entry** for any medicine. You can tick a box to remember it on the device so it shows up in later searches.
- **Medicine catalogue (built in, works offline):** 17,586 Bangladeshi brands with generic name, manufacturer, strength, dosage form, pack size and listed price per pack. The data comes from the open [medicinedb](https://github.com/WSAyan/medicinedb) dataset (MIT licence, © 2021 Wahid Sadique Ayan; licence text in `public/data/medicinedb-LICENSE.txt`).
  - **The dataset was last updated on 29 Sep 2021.** Every catalogue price is labelled "Dataset 2021" and "Price may be outdated". Confirm the current MRP before you bill; a price can be corrected with the row's Edit button.
  - 3,188 entries have no usable price in the source (missing, or ambiguous like `5456,50`). These show "Price not listed" and open the manual form when added, so nothing is guessed.
- **Sell by tablets:** tablets and capsules with a known pack count can be billed as the whole pack or as 1 / 10 / 20 / 30 / 40 / 50 units. The price is the listed pack price × N ÷ units per pack, rounded half-up to the paisa; no price is ever estimated. The default is 10 (one strip).
- **Demo data:** 10 *fictional* "Demo…" medicines, off by default. When switched on in Settings, they are labelled "DEMO – not a real price" everywhere.
- **Billing**: unlimited rows, quantity stepper, decimal quantities (e.g. 0.5 strip), edit, delete, clear. The current bill is saved automatically.
- **Discount**: 0–100 % with up to 2 decimals, quick presets, instant recalculation. Invalid input is flagged and blocks saving.
- **Exact money math**: integer paisa with a single half-up rounding step. The server recomputes and enforces the same totals.
- **Bills**: save, history, search, view, delete, copy back to the calculator, print (Bangla supported), and PDF (Latin text only, see the note below).
- **Bangla / English** interface with Bangla digits; opens in Bangla unless the browser is set to English. Search also accepts Bangla script and common misspellings ("নাপা", "secloo").
- **Invoices:** running invoice numbers: #0001… for bills in an account, D-0001… for bills saved on a device while signed out. "Save & print" saves first, so the receipt always has its number. Receipts printed before saving are marked DRAFT. Print and PDF are also available. The PDF is image-based whenever there is Bangla text, so Bangla renders correctly.
- **Accounts:** sign in, sign up, and reset a forgotten password. Bills saved while signed out stay on the device until the user taps "Add to my account", so other people's bills on a shared phone never end up in your account. Signing out removes that account's cached bills from the device.
- **Undo** after removing a medicine or clearing the bill. It restores only what was removed and keeps anything added since.
- **Fast search on budget phones:** the catalogue is built and searched in a Web Worker, off the main thread.
- **Offline**: the app shell is precached and saved bills are readable offline. Bills saved offline sync later, and the sync is idempotent.

## Run locally
```bash
npm install
cp .env.example .env.local     # optional: leave Supabase vars empty for local-only mode
npm run dev                    # http://localhost:5173
npm test                       # 77 tests: maths, UI flows, services, Edge Function, SQL/RLS
npm run build && npm run preview
```
If no Supabase variables are set, the app runs in **local-only mode**: search covers manual and demo entries, and bills are stored in the browser.

## Supabase setup
1. Create a project at supabase.com, then link it: `npx supabase link --project-ref <ref>`.
2. Apply the schema: `npx supabase db push` (runs `supabase/migrations/20261130000000_init.sql`).
   - Tables: `medicines`, `bills`, `bill_items` (price/name **snapshots**), `medicine_search_cache`.
   - RLS: users can only read, insert and delete their own bills. Saved bills are immutable. The catalogue is read-only to clients. The cache is visible to the service role only.
   - `create_bill()` RPC: inserts the bill and its items atomically, **recomputes totals server-side**, and is idempotent on the bill id.
3. Deploy the search function: `npx supabase functions deploy medicine-search`.
4. Put `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local` (and in Vercel).
5. Enable Email auth (Authentication → Providers) so users can sign in and sync bills.

## Medicine catalogue: refresh / Supabase seed
```bash
git clone --depth 1 https://github.com/WSAyan/medicinedb /tmp/medicinedb
npm run import:medicinedb -- /tmp/medicinedb   # regenerates public/data/medicines-catalog.json + supabase/seed/medicinedb.sql
npx supabase db execute --file supabase/seed/medicinedb.sql   # optional: load the same rows into Supabase (re-runnable, upserts)
```
The app searches the offline catalogue first, and it works without Supabase. Once the seed is loaded, the `medicine-search` Edge Function also searches it server-side, and duplicate results are merged. To use newer prices, replace this file with a newer verified source in the same format.

## Live prices (Oushodh API)
The `medicine-search` Edge Function uses the documented Oushodh API (`GET /v1/medicines/search`, `Authorization: Bearer oush_…`; fields per the official SDK [oushodh/oushodh-js](https://github.com/oushodh/oushodh-js)). It reads pack, strip and unit prices from `prices` (BDT), including the unit count used for per-tablet billing.

To turn on live prices:
1. Get an active plan and create a key (it starts with `oush_`) at https://app.oushodh.dev. Without an active plan, the API answers `403 plan_expired`.
2. Supabase dashboard → Edge Functions → Secrets → add `OUSHODH_API_KEY`.
3. Live search is used only for **signed-in** users, which protects the monthly quota. Results are cached for 6 h, fall back to a stale cache for up to 7 days (flagged in the UI), and then to the bundled catalogue.

The function only accepts the app's own origins (override with the `ALLOWED_ORIGINS` secret). Each user may run 30 searches a minute and 1000 a day (`SEARCH_LIMIT_PER_MINUTE`, `SEARCH_LIMIT_PER_DAY`), which protects the Oushodh quota.

Deploy or update the function with `npx supabase functions deploy medicine-search`. `VITE_ENABLE_REMOTE_SEARCH=true` makes the app call it.

## Deploy to Vercel
Import the repo in Vercel (framework: Vite), add the two `VITE_SUPABASE_*` env vars, and deploy. `vercel.json` handles SPA routing, service-worker caching and security headers. Optionally, set the Edge Function secret `ALLOWED_ORIGINS=https://your-app.vercel.app` to restrict CORS.

## Android (Capacitor)
Needs Android Studio / the Android SDK on your machine:
```bash
npm run cap:android        # build web app, add + sync the Android project
npx cap open android       # build the APK / AAB in Android Studio
```
Meanwhile, the PWA can be installed on Android straight from Chrome ("Install app").

## Notes & limitations
- The PDF uses jsPDF's built-in Latin fonts. Bangla text typed into names becomes "?" in the PDF. To get a fully Bangla invoice, use **Print → Save as PDF**.
- Prices are shown exactly as the source lists them. The app never invents prices: demo prices are fictional and clearly labelled.

## Structure
```
src/components/{MedicineSearch,MedicineList,BillingTable,DiscountCalculator,BillSummary,Header,common}
src/pages/{Dashboard,BillHistory,Settings}
src/services/{medicineApi,billingService,supabase}.ts
src/hooks  src/types  src/utils (money, pdf, storage…)  src/i18n  src/data/demoMedicines.ts
supabase/migrations  supabase/functions/{medicine-search,_shared}  supabase/tests
public/manifest.json  public/icons/
```
