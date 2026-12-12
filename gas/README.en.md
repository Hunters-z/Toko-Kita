# Toko-Kita Ringan — Google Apps Script (GAS) Backend

A small, light version of the Toko-Kita Google Apps Script backend. This is a
**folder inside the Toko-Kita repo** (Hunters-z/Toko-Kita), **not** a separate
repo. Users can use this folder in two ways: deploy the React app to Vercel
(data in Supabase, photos in Google Drive via this GAS endpoint), or use GAS
alone (Web App + Sheets as the database + photos in Drive).

Contents of this folder:

- `gas/` — 19 `.gs` files (4,098 lines) + 44 `.html` files (19,773 lines) +
  `appsscript.json` (V8, Asia/Jakarta timezone)
- `README.md` — the Indonesian version of this document
- `README.en.md` — this document (English)
- `CARA-UPLOAD-GAS-RINGAN.txt` — steps to upload the `gas/` folder with clasp
  (in Indonesian)
- `BUKTI.md` — build evidence + mock-run verification results (in Indonesian)
- `ANALISIS.md` — pre-build analysis report (in Indonesian)
- `harness-ringan.cjs` — mock-run harness for the light version

The full version (88 files, 80 sheets, 67 routes) stays in the main GAS
folder of the Toko-Kita repo. This light version trims it down to 55 sheets
and only the truly core modules (restore-b on 2026-12-11 brought back
coupons, gift cards, and loyalty points as part of the cashier — see
`BUKTI.md` §8; the removal of 7 modules on 2026-12-12 — see `BUKTI.md`
§15).

## Included features

- **Products & stock** — products, multi-warehouse stock, lots, stocktaking,
  stock transfers
- **Sales & cashier (POS)** — cashier sessions, cash checkout, pay-later,
  returns, bundles as sellable items; per-product discount % is kept;
  the cashier layout is clean like the React version (compact session
  status, Products + Cart as the focus, then Cashier Session / Held
  Orders / Returns / Coupons & Gift Cards / Customer Debt tabs), the
  phone layout fits the screen width (wide tables scroll sideways),
  and Print Receipt prints only the receipt (80mm paper width);
  coupons, gift cards, and loyalty points (see below) are applied at
  checkout
- **Coupons, gift cards & loyalty points (part of the cashier)** — percent /
  fixed coupons (usage limit, minimum purchase, validity period), gift
  cards (balance), loyalty points (1 point per Rp10,000 spent, 1 point =
  Rp100; returns cut points proportionally); the `tk_coupons`,
  `tk_gift_cards`, and `tk_loyalty` sheets; create coupons/gift cards
  from the Cashier page — admin ONLY (employee cashiers cannot: the
  creation form is absent from the employee Cashier page and the server
  rejects employee writes to `tk_coupons`/`tk_gift_cards`); points are
  shown on the Customers page
- **Purchasing** — purchase orders, goods receipt, vendor bills + payment
  (the RFQ and supplier-price backend stays; its screens are not included,
  see below)
- **Customers** — customer data, history
- **Finance & accounting** — expenses, claims, double-entry journals,
  chart of accounts, trial balance, profit & loss, balance sheet, cash flow
- **Reports** — dashboard, receivables aging, sales summary
- **Online store** — public storefront, checkout, online orders (online
  checkout can use a coupon; a coupon is only consumed when the order is
  paid, and the minimum purchase is enforced; "frequently bought together"
  recommendations are computed server-side)
- **HR** — employees, leave/permits, payroll (pay slips)
- **Attendance** — check-in/out, face verification
- **Photos** — product photo upload to Google Drive (files are shared as
  "anyone with the link can view" so they load in `<img>` without a Google
  login)
- **Auth** — admin / employee PIN login, 12-hour sessions, throttling;
  every data-read endpoint (`gasAll`/`gasGet`/etc.) requires an admin/employee
  session token — the public store still works without login through the
  public endpoints (`gasGetPublicStore`, `gasStoreCheckout`,
  `gasValidateCoupon`)
- **Audit trail** — activity log

## Removed features (by design)

- **Marketing (what stays removed)** — campaigns, leads, abandoned carts,
  and click tracking (`?ref=`). There is no Marketing / Kampanye / Leads /
  KeranjangTerbengkalai page, no lead/campaign functions, and no
  `gasSaveAbandonedCart` / `gasRecordClick`. Coupons, gift cards, and
  loyalty points **are included** as part of the cashier (see "Included
  features").
- **Production/Manufacturing** — BoM, manufacturing orders, work orders,
  work centers (`tk_boms`, `tk_mos`, `tk_work_orders`, `tk_work_centers`
  do not exist). Bundle creation is still available via
  `google.script.run`, but automatic BoM writing was removed.
- **Fleet, Projects/Timesheets, Helpdesk** — the whole modules and their
  sheets are gone.
- **Advanced supply chain** — the RFQ, supplier-price, and supplier-bill
  screens in GAS were removed. Their backend (`gasRFQToPO`,
  `gasCheapestPrice`, `gasCreateVendorBill`, and similar) stays and can be
  used through the generic API / the React app.
- **Removed GAS screens** — Marketing, Kampanye, Leads,
  KeranjangTerbengkalai, Produksi, Manufaktur, Armada, Perawatan, Perbaikan,
  Proyek, Timesheet, Helpdesk, SupplyChain, Rfq, HargaPemasok,
  TagihanPemasok, CMS (17 files) + PortalPelanggan, Outlet, Rekrutmen, Sales,
  RekonsiliasiBank, Kontrak, JadwalShift (7 files, 2026-12-12).

## Deployment options

### A. Vercel — React + Supabase + Drive photos via the GAS endpoint

1. Deploy the React app from this repo to Vercel (the usual way).
2. Set up the Supabase database in the app (Settings → Supabase backend).
   Shop data lives in Supabase; GAS stores no shop data.
3. Upload this `gas/` folder as a separate Apps Script project and deploy
   it as a Web App — see `CARA-UPLOAD-GAS-RINGAN.txt`.
4. Paste the Web App `/exec` URL into the React app
   (Settings → Google Sheets Connection) and connect with the GAS admin
   PIN. This endpoint is used by the app for **photo uploads to Drive**
   (and login).
5. Test: open `<URL>/exec?action=ping` — it must answer `ok: true`.

### B. GAS only — Web App + Sheets + Drive photos

1. Upload this `gas/` folder as an Apps Script project and deploy it as a
   Web App — see `CARA-UPLOAD-GAS-RINGAN.txt`.
2. Open the Web App URL. On first use, missing sheets + headers are
   created automatically (55 sheets).
3. The first login with the admin PIN requires changing the PIN.
4. All data lives in that Spreadsheet; product photos are stored in
   Google Drive (folder created automatically).

## Honest limitations

- **The admin PIN is still stored in a small Sheet** — the admin PIN, login
  sessions, and PIN-change tokens live in the same Spreadsheet (5
  sensitive sheets that never leave through the `?action=all` route), not
  in Supabase. This is inherited from the full version, not something new.
- **No campaigns / leads / abandoned carts by design** — see the list
  above. Coupons, gift cards, and loyalty points are back since restore-b
  (the 7 `transaksi` columns + `couponCode` in `tk_online_orders` are
  back exactly as in the full version), so code that relies on
  `transaksi` column indexes no longer needs a special adjustment for
  this.
- **No production / fleet / projects / helpdesk** — by design.
- **`doPost replace` is now guarded** — since the toko-ringan-1 fixes
  (2026-12-11), HTTP `replace` rejects mass replacement of `tk_journal`
  and preserves employee PIN hashes, just like `gasReplace`. This used to
  be an inherited gap from the full version. Do not expose the `/exec` URL
  publicly without access restrictions.
- **Unbalanced journal when `pays.paid > total`** — now guarded: a POS
  checkout paid above the total is rejected by the server before anything
  is written. Residual: the checkout write order (stock/transactions
  first, journal last, no rollback) is still as in the full version.
- **Session tokens travel in the URL (`?token=`)** — the 12-hour token is
  recorded in browser history and copied along when a page link is shared;
  do not share page links that still carry a token.
- **Legacy plaintext PINs are still accepted** — old PIN values stored
  without a hash can still log in until that row is migrated to a hash
  (employees migrate automatically on successful login).
- **Verified by mock-run only, not live**. The code was tested with a mock
  harness (Node `vm` + mocked SpreadsheetApp/DriveApp): **536 PASS, 2 FAIL
  out of 538 tests** (after the removal of 7 modules on 2026-12-12, which
  added 20 §37 tests and removed 19 portal tests; before that 535 PASS, 2
  FAIL out of 537 after the server-lightening work, toko-ringan-4, on
  2026-12-11, which added 20 §36 tests; before that 515 PASS, 2 FAIL out of
  517 after the hamburger drawer work, toko-ringan-3, on
  2026-12-11, which added 16 §35 drawer-behavior tests in headless Chromium;
  before that 499 PASS, 2 FAIL out of 501 after the N1–N3 follow-up fixes on
  2026-12-11, 464 PASS, 2 FAIL out of 466 after the toko-ringan-1 fixes on
  2026-12-11, 406 PASS, 2 FAIL out of 408 after decision (c)). The two failures are date artifacts in the harness
  (tests ask about November 2026 while harness data is dated 11 Dec 2026)
  and fail identically in the full version (328 PASS, 2 FAIL out of 330),
  so they are not regressions. Not yet tested against a real Apps Script /
  Spreadsheet.
- **The GAS Web App UI now uses the light theme of the main project**.
  Restyled 2026-12-11 (BUKTI.md §12): #F8FAFC background, white cards, blue
  #2563EB primary; no Google Fonts and no external fetches (except face-api
  on 3 attendance pages). The pill navigation is now a hamburger drawer like
  the React Toko-Kita app (BUKTI.md §13, 2026-12-11): a ☰ button in the
  header and a 256px drawer with a "Cari menu..." search box. The server side is lighter since toko-ringan-4 (BUKTI.md §14, 2026-12-11): `doGet` no longer
  runs `ensureSheets_` for plain HTML pages, and each server function now ensures its sheets first. The `?action=all` and single-sheet read paths still ensure. Per-page load cost went down for Kasir and Toko, but up for Dashboard, which calls many gas functions at once (measured numbers in BUKTI.md §14.4). Seven modules were removed on 2026-12-12 (BUKTI.md §15): PortalPelanggan, Outlet, Rekrutmen, Sales, RekonsiliasiBank, Kontrak, JadwalShift — the drawer now has 31 links, 55 sheets.
