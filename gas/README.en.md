# Toko-Kita Ringan — Google Apps Script (GAS) Backend

A small, light version of the Toko-Kita Google Apps Script backend. This is a
**folder inside the Toko-Kita repo** (Hunters-z/Toko-Kita), **not** a separate
repo. Users can use this folder in two ways: deploy the React app to Vercel
(data in Supabase, photos in Google Drive via this GAS endpoint), or use GAS
alone (Web App + Sheets as the database + photos in Drive).

Contents of this folder:

- `gas/` — 19 `.gs` files (4,104 lines) + 45 `.html` files (20,067 lines) +
  `appsscript.json` (V8, Asia/Jakarta timezone)
- `README.md` — the Indonesian version of this document
- `README.en.md` — this document (English)
- `CARA-UPLOAD-GAS-RINGAN.txt` — steps to upload the `gas/` folder with clasp
  (in Indonesian)
- `harness-ringan.cjs` — mock-run harness for the light version
- `drawer-test.cjs` — drawer menu behavior tests in headless Chromium

The full version (88 files, 80 sheets, 67 routes) stays in the main GAS
folder of the Toko-Kita repo. This light version trims it down to 55 sheets
and only the truly core modules.

## Included features

- **Products & stock** — products, multi-warehouse stock, lots, stocktaking,
  stock transfers
- **Product variants** — size/colour per product (JSON `variants` column
  on the product sheet, same shape as React): each variant has its own
  name, SKU, selling price, buy price (COGS), and stock; total stock is
  the sum of variant stock. Managed in Inventory (Variant panel),
  chosen in POS, Storefront, and the Blogger storefront; the product
  discount % applies to variant prices; returns/deliveries/order
  cancellations restore the same variant's stock. Products without
  variants behave exactly as before.
- **Blogger admin wrapper** — `?page=login&embed=blogger` allows the
  admin pages to be framed by a Blogger page iframe (XFrame ALLOWALL
  only for that embed request) with navigation staying inside the
  iframe. PIN login + sessions stay on the GAS server; no token passes
  through Blogger. Without `embed`, behaviour is unchanged.
- **Sales & cashier (POS)** — cashier sessions, cash checkout, pay-later,
  returns, bundles as sellable items; per-product discount % is kept;
  the cashier layout is clean like the React version (compact session
  status, Products + Cart as the focus, then Cashier Session / Held
  Orders / Returns / Customer Debt tabs), the
  phone layout fits the screen width (wide tables scroll sideways),
  and Print Receipt prints only the receipt (80mm paper width);
  coupons, gift cards, and loyalty points (see below) are applied at
  checkout
- **Coupons, gift cards & loyalty points (part of the cashier)** — percent /
  fixed coupons (usage limit, minimum purchase, validity period), gift
  cards (balance), loyalty points (1 point per Rp10,000 spent, 1 point =
  Rp100; returns cut points proportionally); the `tk_coupons`,
  `tk_gift_cards`, and `tk_loyalty` sheets; create coupons/gift cards
  from the **Coupons & Gift Cards** menu (its own page; at the Cashier,
  vouchers are only applied during a transaction) — admin ONLY (employee
  cashiers cannot: the creation form is absent from the employee Cashier
  page and the server rejects employee writes to
  `tk_coupons`/`tk_gift_cards`); points are
  shown on the Customers page
- **Purchasing** — purchase orders, goods receipt, vendor bills + payment
  (the RFQ and supplier-price backend stays; its screens are not included,
  see below)
- **Customers** — customer data, history
- **Finance & accounting** — expenses, claims, double-entry journals,
  chart of accounts, trial balance, profit & loss, balance sheet, cash flow
- **Reports** — dashboard (summary cards with a smooth curved sparkline of
  the last 7 days of sales/transactions from real transactions),
  receivables aging, sales summary
- **Online store — HIDDEN** — the Online Store / Online Orders / Website
  menus are not in the navigation, and their old routes
  (`?page=website|store|belanja|pesanan-online|storefront`) fall back to
  the home page. The data (`website`, `tk_online_orders`) and API
  (`gasGetPublicStore`, `gasStoreCheckout`, `gasValidateCoupon`, etc.)
  remain, so it can be brought back by restoring the routes + menu links
- **HR** — employees, leave/permits, payroll (pay slips)
- **Attendance** — check-in/out, face verification
- **Photos** — product photo upload to Google Drive (files are shared as
  "anyone with the link can view" so they load in `<img>` without a Google
  login)
- **Auth** — admin / employee PIN login, 12-hour sessions, throttling;
  every data-read endpoint (`gasAll`/`gasGet`/etc.) requires an admin/employee
  session token — the public online-store API still works without login
  (`gasGetPublicStore`, `gasStoreCheckout`, `gasValidateCoupon`),
  even though its pages are hidden
- **Audit trail** — activity log

## Removed features (by design)

- **Marketing** — campaigns, leads, abandoned carts,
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
  TagihanPemasok, CMS, PortalPelanggan, Outlet, Rekrutmen, Sales,
  RekonsiliasiBank, Kontrak, JadwalShift.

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
  above. Coupons, gift cards, and loyalty points are part of the cashier
  (the 7 `transaksi` columns + `couponCode` in `tk_online_orders` match
  the full version), so code that relies on
  `transaksi` column indexes needs no special adjustment for this.
- **No production / fleet / projects / helpdesk** — by design.
- **`doPost replace` is guarded** — HTTP `replace` rejects mass
  replacement of `tk_journal` and preserves employee PIN hashes, just like
  `gasReplace`. Do not expose the `/exec` URL
  publicly without access restrictions.
- **Unbalanced journal when `pays.paid > total`** — guarded: a POS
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
  harness (Node `vm` + mocked SpreadsheetApp/DriveApp): **544 PASS, 3 FAIL
  out of 547 tests**, plus drawer tests **16/16 passing** in headless
  Chromium. The three failures are date artifacts in the harness, not
  regressions: the vendor-bill test uses a fixed due date that has passed,
  so its status is "overdue" (not "partial"), and the pay-slip and
  sales-summary tests ask about November while the harness data is dated
  the day the tests run. Not yet tested against a real Apps Script /
  Spreadsheet.
- **Light page loads after the first check** — the 55-sheet check at the
  start of each server function is marked in CacheService (schema-hash
  key, 6-hour TTL); later calls pass straight through. Measured cost of
  opening the Dashboard: 54 sheet calls. The first load after the cache
  expires still pays the full check once. `doGet` does not run the sheet
  check for plain HTML pages; the `?action=all` and single-sheet read
  paths still ensure.
- **Page navigation goes through the server-injected /exec URL** — pages
  are served as templates; `doGet` injects the Web App URL
  (`ScriptApp.getService().getUrl()`) as `<base href>` + `BASE_URL`,
  plus the token and page slug. Without it, relative `?page=...` links
  inside the Apps Script iframe resolve to the googleusercontent domain
  (userCodeAppPanel) and login/features cannot be called.
  Apps Script sandbox consequence: navigating without a click (e.g. a
  session expiring while a page is open) cannot be automatic — the page
  shows a **Masuk** (sign-in) button to click; after login, if the
  dashboard does not open automatically because the server is slow, a
  **Buka Dasbor** / **Buka Absensi** button appears.
- **The GAS Web App UI uses the light theme of the main project** —
  #F8FAFC background, white cards, blue #2563EB primary; no Google Fonts
  and no external fetches (except face-api on 3 attendance pages).
  Navigation uses a hamburger drawer like the React Toko-Kita app: a ☰
  button in the header and a 256px drawer with a "Cari menu" search box.
