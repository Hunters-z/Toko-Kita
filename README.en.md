# Toko-Kita 🏪

> Versi Bahasa Indonesia: [README.md](README.md)

A complete ERP + cashier app for Indonesian small businesses — **lightweight, no server, free**. A simple Odoo alternative, built with React + Vite + Tailwind + **shadcn/ui**.

![license](https://img.shields.io/badge/license-MIT-black)

> 🎨 **Design**: light blue theme (`toko-kita-blue`) — slate neutrals, one primary blue `#2563EB`, Sora + Plus Jakarta Sans fonts (weights 400–600), tabular figures, Lucide icons at one main size; dark mode is available as a variant. Statuses render as small thin-framed mono stamps. Emoji are only a fallback for products without a photo or whose photo fails to load.

## ✨ Features

**Sales**
- 🛒 **Cashier (POS)** — catalog + fast search (the search box matches name, code, barcode, and SKU — case-insensitive, not just the name), cart, **automatic per-product discounts**, **VAT rate adjustable** (default rate 11%, decimals allowed, in Settings) + on/off toggle — note: VAT is off by default until the toggle is switched on, **flexible split payment** multi-method (max 4 rows, live remainder, change from cash handed over), **4 payment methods** (Cash / QRIS / Transfer / Debit), **change calculation**, compact receipt after payment — printable neatly at 80mm width (when printing, only the receipt comes out, not the whole page) — plus a **Session Closing Receipt** when closing a session (opening cash, cash, non-cash, total, returns, expected cash, closing cash, difference, transaction count + Print button), **real-time low-stock/out-of-stock toast warnings**, **cashier sessions** (open/close, cash difference; the cashier name when opening a session is filled in automatically from the logged-in account — employee → employee name, admin → 'Admin' — and can still be edited manually), **camera barcode scan** in search — scans match barcode / code / product SKU and variant SKU, **product variant picker** (variant products open a picker with each variant's price + stock, sold-out variants cannot be chosen; different variants become separate cart lines at the variant price and the sold variant's stock decreases — also for rentals and per-variant returns), coupons / loyalty points / gift cards, **pay later**, **hold order**, returns (back to the item's origin rack), **choose the origin rack in the cart** (products with > 1 rack; default Automatic/FIFO, shortages are taken from other racks and the split shows on the receipt; empty racks cannot be selected; single-rack products have no picker). Limits: a physical thermal printer has not been tested (the PDF printout is a proxy); direct thermal printing (ESC/POS) is not available yet
- 🧾 **Full sales flow** — Quotation → Sales Order → Delivery → Invoice → Payment, receivables tracked, **CRM** customer pipeline
- 📦 **Inventory** — real-time stock, **low-stock panel on the Dashboard**, set product discounts, products have **photo, barcode, SKU, category, description, and unit** (default `pcs`; photos PNG/JPG/WebP/SVG max 2 MB, auto-shrunk to < ~200 KB; search also matches barcode/SKU/category/description/variant name+SKU), **real product variants** (add/edit/remove size/colour variants in the Inventory form — each variant has its own name, SKU, selling price, buy price for COGS, and stock; total product stock = the sum of variant stock, the product list shows variant count + stock breakdown and price range; the product discount % still applies to variant prices; old products without variants work exactly as before), **stock per rack** (each product can be split across several racks, e.g. Rack A: 10 · Rack B: 2 — the total is still the global stock; sales reduce the first rack that still has stock (FIFO), incoming goods go to the first rack, returns go back to the rack of origin recorded at sale; stocktaking adjusts the rack; rack quantities must equal stock when saving, with a "Match to stock" button; if rack total ≠ stock a difference warning shows on the product row), **Stock Log** (in/out/sale/return/stocktake/transfer, actor + old → new stock, filter + CSV download; filters apply via the **Apply** button — typing/choosing in the form does not filter live), **stocktaking** (counted quantities can go into **global stock** without zoning or into a **specific rack** — the rack count becomes that rack's contents and global stock is recalculated from the racks; a **new rack** can be added straight from stocktaking; products without racks automatically go to global stock; the Stock Log records the target, e.g. "Stocktake Rack B: 4"). Old products keep working: no photo → emoji, no SKU → id used as SKU, no racks → one "Rak Utama" rack holding the whole stock. Racks and variants sync to Google Sheets as JSON in the `racks` and `variants` columns (needs a GAS Web App redeploy to go live; broken variant JSON reads as no variants). Supabase/MySQL sync carries variants automatically because the whole DB is sent as one JSON.
- 🎁 **Production & Bundles** — combine products into one bundle (e.g. Coffee+Tea Hamper); components **automatically leave stock**; bundles show up directly in the Cashier

**Purchasing & Relations**
- 📥 **Purchasing** — RFQ → **numbered PO** → receive goods → vendor bill → pay, **stock in automatically**, purchase history
- 🏢 **Suppliers** — supplier list + contacts + main goods
- 👥 **Customers** — compact CRM
- 🚪 **Customer Portal** — customers sign in with phone number + PIN to see quotations, orders, deliveries, and invoices (every row opens a full detail view); **loyalty points** from `tk_loyalty` (1 point per Rp10,000 spent, 1 point = Rp100) + point history derived from cashier transactions; **payment confirmation** on unpaid invoices (amount, method Cash/Transfer/Bank, date, note/reference) — only a claim waiting for admin verification on the Invoice page (Accept = record payment + journal, Reject = rejected status + note); the invoice does not change until verified; **edit profile + address** (name, phone, address, note — if the phone number changes, the login PIN changes with the last 4 digits of the new number); **download/print invoice** via a print-ready view + Print/Save-as-PDF button (`window.print()`, no new library); **assign owner to legacy records**: legacy invoices/quotations without an owner whose name matches 2+ customers cannot be backfilled automatically and are invisible in every portal until the admin assigns an owner on the Invoice/Quotation page ('Belum ada pemilik' badge + 'Hanya yang belum ada pemilik' filter); once assigned, the record is only visible in the rightful owner's portal, and the assignment is recorded in the Audit Trail. Limit: only invoices + quotations can be assigned an owner — sales orders (SO), deliveries (DO), and cashier transactions (TX) cannot yet. Limits: the portal PIN is still the last 4 digits of the phone number (see the security section) — the portal stays behind the admin route.

**Finance & People**
- 💸 **Expenses** — categories + totals
- 📊 **Reports** — income vs expenses, cash profit, receivables, best-selling products (charts), daily attendance; **daily/weekly summary (revenue, gross profit, transaction count) on the Dashboard**, its top summary cards carry a smooth curved sparkline of the last 7 days from real transactions
- 🧮 **Double-entry accounting** — automatic journals for sales, purchases, and returns; detailed **Audit Trail** (who changed what, before → after)
- 🧑‍💼 **Employees** — employee accounts with **username + PIN** login through the **single-door portal `/portal`** (username `admin`/empty + admin PIN opens the admin menu `/admin`, an employee username + PIN opens the employee menu `/karyawan/absen`, detected automatically; legacy `/login` redirects to `/portal`, `/admin` without a session goes to `/portal`, the online store `/` stays public). **Pure employee mode:** `/admin` is admin-only — employees opening `/admin` are redirected to `/karyawan/absen`. The employee menu is personal only (Attendance, Attendance History, Leave, Payslip, Expense Claims, My Profile, **My Settings**) + Cashier/POS when the role allows it (manager/cashier). **My Settings** (`/karyawan/pengaturan`) holds the access-PIN change (hash-aware, via `changePegawaiPin`) and the dark/light mode. **Coupon and gift-card creation is admin-only** — in the employee Cashier, the create form and the Deactivate button are hidden; cashiers can still apply coupon codes in the cart while selling
- 📅 **Face + GPS attendance** — per-employee login, clock in/out with **face verification** (face-api.js, threshold 0.25; only the 128-number descriptor is stored at face enrollment, not the raw photo — attendance selfies are still saved as photos for history/verification) + **GPS location**: recorded inside/outside the office radius (coordinates + radius set by admin; if the store location has not been set, the location check is skipped — attendance still works), history with thumbnails + Google Maps links; a **"Needs verification"** queue with Approve/Reject by admin; a failed check-out does not damage the valid clock-in record. Limits: verification is 100% client-side, a real camera has not been tested, all employees must re-enroll their face; GPS on the Vercel production deployment is allowed by the `geolocation=(self)` Permissions-Policy in `vercel.json` — employees still have to allow location access when the browser asks, and real GPS on a phone has not been tested yet
- 📅 **Leave** — leave requests with quotas; employee **payslips** and **claims**

**Other**
- ⚙️ **Settings** — store name, **replaceable store logo** (Store card: PNG/JPG/WebP/SVG max 2 MB, auto-shrunk max 512px + WebP, target < 200 KB; shown in the online-store header, admin sidebar, mobile drawer, and favicon; remove → back to the "tk" tile in the online store — the admin sidebar fallback is a Store icon; not synced to Sheets/GAS, not yet used on receipts, stored per device), VAT, shift start hour, **attendance location & radius**, **backup & restore data (JSON)**, reset
- 📱 **Fully responsive** — desktop, tablet, phone (floating bottom nav like a native app)
- 🌙 **Dark mode** — a dark variant is available (dark background `#0C1221`); the sidebar follows the theme (dark in dark mode). Limits: surfaces with arbitrary colors and canvas charts stay light.
- ⌨️ **Command palette** — press Ctrl+K to search menus, products, and employees; fixed-width search column; a **Scan Barcode** button next to the search box — scans match exactly barcode / code / SKU, then open Inventory if the role may see it, or add the product to the Cashier cart if not (product not found → toast, palette stays open to try again). Limits: live camera on a real phone has not been tested (only image decode in headless)
- 🛍️ **Online store** — catalog for buyers, cart, checkout (see the Online Store section below)
- 💾 **No server** — data stays local on the device (localStorage)

---

## 🏪 Business Modes

One app, four ways to sell. Choose in **Settings → Business Mode** — clicking a mode only selects it ("not saved" badge); press **Save choice** for the mode to take effect and the menu to change. Until saved, menus and features keep following the old mode; **Cancel** discards the choice. Per-mode parameters (e.g. Retail wholesale minimum, Printing area limit) are also staged until saved. The **Tables**/**Kitchen** menus (Cafe only) and **Rentals** (Rental only) appear only in their mode — for admin and employees alike, in the sidebar and in Ctrl+K.

| Mode | What changes |
|---|---|
| **Retail** (default) | A regular store. Automatic wholesale: buy ≥ 10 to get the wholesale price per line. |
| **Cafe/Restaurant** | **Tables** + **Kitchen** menus appear in the sidebar. Manage the table list (default Tables 1–10) + self-order link per table (the app provides the URL + table code; the QR image is made outside the app). Order queue in the Kitchen ("Ready to serve" → "Done"). In the Cashier: pick a table, "Incoming Orders" tab, receipts show the table name. In the online store: customers open the `?meja=...` link → banner "Order for Table X", courier locked to "pick up in store". |
| **Printing** | Products can have Length × Width (meters) in Inventory; product price is read per m²; in the Cashier the area is computed automatically (e.g. 3 × 1.5 m = 4.5 m²) and the receipt lists the dimensions. |
| **Rental** | Products can have a daily rental rate + deposit in Inventory (Rental mode only). In the Cashier: rent, don't sell — pick a duration (days), return date is computed automatically, total = rental fee + VAT + deposit; receipts list the rental details. The **Rentals** page: list of active rentals, Return button (deposit returned; late returns get a fine = daily rate × late days, deducted from the deposit). Deposits are recorded to account 1400 Deposits Received (not income). Stock drops when rented, returns when returned. |

Note: renting via the online store does not exist yet — the online store still sells normally.

---

## 🛒 Marketplace Reservations

The **Marketplace Reservations** page (Sales menu, all business modes) — separate from the Cashier, but one shared stock database. For marketplace orders whose money arrives later (after the customer receives the goods):

| Step | What happens |
|---|---|
| Create reservation | Pick a marketplace, order number, customer, items + qty + price. Items are picked through the **Search products…** field (type a name/SKU — the list narrows to matches, with price and stock; out-of-stock products cannot be picked). **Stock drops immediately** when the reservation is created (`reservation` move in the Stock Trail). Requested qty may not exceed stock. |
| Shipped (optional) | Mark the goods as in transit. |
| Received | Confirm the customer received the goods — **revenue enters at this point**: gross to Sales Revenue 4100, fee to Marketplace Admin Fee 5210, money received to Marketplace Balance 1120. COGS is posted to 5100/1300 when purchase-price data exists (same as POS sales). |
| Cancelled | Stock returns to the warehouse (`return` move). Reservations already marked Received cannot be cancelled. |

- **Any marketplace**: presets Shopee, Tokopedia, TikTok Shop, Lazada — add/edit/delete your own via Manage marketplaces (name + fee). A marketplace still used by a reservation cannot be deleted (deactivate it instead).
- **Fee per marketplace**: percent and/or nominal, editable. Used as the default when confirming Received, and still editable there.
- **Money received can be entered manually**: the confirm dialog shows the gross, the computed fee, and a Money received field prefilled (gross − fee) that can be changed to what actually arrived. Any difference is recorded to Operating Expenses 5200 (received less — other marketplace deductions) or Service Revenue 4200 (received more), so the journal always balances. The journal uses the entered numbers.
- **Balance per marketplace**: cards at the top of the page show the balance (total money received still held by the marketplace) and revenue per marketplace.

---

## 🛍️ Online Store

A store for buyers at `/` — catalog, cart, checkout, "Frequently bought together", coupons, and table self-order (Cafe/Restaurant mode). The old address `/belanja` redirects to `/`.

Marketplace-style product cards: dominant photo (Drive photo preferred over the local data URL; no photo or a photo that fails to load → flat neutral background + big emoji), discount % badge (only when discount > 0), large effective price + crossed-out base price, stock indicator ("Low stock" when ≤ min. stock, "N <unit> left"), category chip, "Sold N" (only when there are real sales), and a clear Cart button; clicking a card opens Quick View (wide dialog, top bar "Product Preview • Category", one photo with zoom on hover on desktop / tap on phone, price box, Description section, quantity stepper + Subtotal, "+ Cart" and "Buy Now" buttons that open the cart directly; variant products show a price range + variant count on the card, their button becomes "Choose variant", and Quick View contains a variant picker (price + stock per variant, sold-out variants disabled) — price, stock, cart, and checkout record the chosen variant, and variant stock decreases when the online order is marked Paid; no photo gallery, ratings, or reviews — that data does not exist). The Description section shows the real per-product description (the 6 built-in products have short Indonesian descriptions; old products get the same descriptions when loaded), the action row (stepper + Subtotal + both buttons) sticks to the bottom of the dialog so it is always visible without scrolling on phones, product photos on phones use a 16/10 ratio (desktop stays square) so the price box shows fully when the sheet opens, and the buyer cart is saved in localStorage (`tk_cart_v1`) and restored when the page reloads — restored carts adjust to the latest product prices/stock and drop items whose product no longer exists. The **Best Sellers** section is computed from real transactions (total qty sold per product) — it does not show at all when there are no transactions yet. What **does not exist** (honestly, because the data does not exist): ratings/stars, reviews, store location, and flash sales. The built-in catalog has 12 products — 6 groceries + 6 toys (Teddy Bear Plush 30cm, Diecast Toy Car 1:32, Wooden Building Blocks 100 pcs, Wooden Animal Puzzle, Bunny Plush 25cm, Dancing Robot Toy) — stores saved before this catalog existed get the 6 toys when loaded; the real photos of all 12 products in `public/products/` are still local only (the 12 JPGs are not in the repo; production uses the emoji fallback; a Drive photo still wins when present). Dark mode follows the system preference when no choice is saved (a manual choice still wins, applied before React loads so there is no flash). ID/EN language switcher in the store header (English product descriptions when EN; no Arabic). The Sort menu closes when the page scrolls, filter chips use short labels on phones, product cards on phones use a 4:3 ratio, and the hero is tightened on phones so the first-row Cart button shows fully without scrolling.

**Sliding promo banner (carousel):** a large banner at the very top (after the header, before the hero text, like the Blogger storefront) that auto-slides every 5 seconds, with dot indicators, touch swipe on phones, arrow buttons on desktop, pausing on touch/hover/focus, and honoring `prefers-reduced-motion`. Managed without code edits in admin **Website & Online Store → Banner promo geser** (sliding promo banner): add/remove banners (max 12), move them up/down, toggle each active/inactive; each banner has an image URL (https/http or an internal `/…` path), title, subtitle, button text, and destination link (https/http, or an internal link such as `#katalog`; external links open in a new tab with `rel="noopener"`). Banners are stored with the other website settings in the main DB (`tk_website_settings`), so they follow the active data backend (Local/Supabase/MySQL) through the same save path — GAS/Sheets sync does not carry website configuration (same as the hero). With no active banner the store looks exactly as before (hero + the old text promo badge still work); old settings data without the banner field stays safe.

Rebuilt with **shadcn/ui** components: product cards (Card), discount/stock badges (Badge), all buttons (Button), cart as a **Sheet** sliding in from the right, and shadcn checkout forms (Input, Label, Textarea, Select). The logic is unchanged: effective price + crossed-out base price, cross-sell, coupons, and table parameters stay the same. Dark-mode note: product cards still use hardcoded colors (`bg-white` + `dark:`) — readable in both modes, but not shadcn theme tokens.

---

## 🚀 Installation A — Vercel (recommended)

1. Import this repo at [vercel.com/new](https://vercel.com/new)
2. Framework is auto-detected: **Vite** · no env vars needed when using the Local backend (default). For Supabase/MySQL, fill in env vars in the dashboard — see the [Deploy](#-deploy-to-vercel) section.
3. **Deploy** → URL is live right away

Security headers (CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy — `camera=(self)` because barcode scanning & face attendance use the camera, `geolocation=(self)` because attendance uses GPS; microphone, payment, USB, and motion sensors stay disabled) are set in `vercel.json`.

**Run locally:**
```bash
git clone https://github.com/Hunters-z/Toko-Kita
cd Toko-Kita
npm install
npm run dev          # http://localhost:5173
npm run build        # production build to dist/
```

**Live deployment:** https://toko-kita-sooty.vercel.app

**face-api models (face attendance):** the face-recognition models (~7 MB, 7 files in `public/models/`) are intentionally not in the repo — binary shard files are git-ignored. A fresh clone gets them automatically via `npm install` (postinstall runs `scripts/copy-face-models.mjs`, copying models from the npm package `@vladmandic/face-api`). If the models are missing, run manually: `node scripts/copy-face-models.mjs`. Without these models, face enrollment and verification do not work.

---

## 📊 Installation B — Google Apps Script Ringan (alternative, 1 Google project)

For when you **don't want to deploy anything** and want the data in your own Google Sheets.
One Google project = database + backend + API. The GAS version in this repo is **Toko-Kita Ringan**
in the `gas/` folder (19 `.gs` files + 45 `.html` files + `appsscript.json`).

> 📘 **Full guide for GAS Ringan + Blogger storefront:** [docs/PANDUAN-GAS-BLOGGER.md](docs/PANDUAN-GAS-BLOGGER.md) (in Indonesian) — detailed clasp steps, deploying the Web App, connecting it to the React app, and installing the store storefront on Blogger. The summary below is not a replacement for that guide.

### Installation summary

1. **Prepare the project** — create the database spreadsheet (e.g. via [sheets.new](https://sheets.new)), then **Extensions → Apps Script** and note the Script ID.
2. **Upload the `gas/` folder** — from inside the `gas/` folder, push all of it with clasp (`clasp push` replaces the whole Apps Script project; in PowerShell use `clasp.cmd`). Create `.clasp.json` containing only the Script ID. Details (installing clasp, login, enabling the Apps Script API) are in the guide.
3. **Deploy as a Web App** — **Deploy → New deployment → Web app**, **Execute as: Me**, **Who has access: Anyone**, then copy the `/exec` URL that appears (with no `/u/1/` in the middle).
4. **Test** — open `<URL>?action=ping`; it must answer JSON with `ok: true`. The first admin-PIN login must change the PIN. The database sheets are created automatically on first use — no manual sheet creation needed.
5. **Whenever the `gas/` code changes** — run `clasp push` again, then deploy a **new version** via **Deploy → Manage deployments → ✏️ → New version** so the change actually goes live and the deployment URL stays the same.

### API — admin token required, except ping

| Command | Function | Admin session token |
|---|---|---|
| `<URL>?action=ping` | Check the backend is alive | No |
| `<URL>?action=all&token=<admin session token>` | Fetch **all** data (JSON) | **Required** |
| `<URL>?action=produk&token=<admin session token>` | Fetch one table (produk/transaksi/pelanggan/invoice/pegawai/absen/pemasok/pengeluaran/pembelian) | **Required** |
| `POST <URL>` body `{"table":"transaksi","row":{...},"token":"<admin session token>"}` | Add one row | **Required** |

The token comes from the admin PIN login (in the React app or the Web App Login page) and is valid for
12 hours; without a token, or with an expired one, the server refuses data requests (`UNAUTHORIZED`).
More than `ping` is open without a token: the Web App HTML pages (including the login/storefront pages),
the `doPost` `login` action (throttled), and — when the Blogger snippet is installed — the three public
storefront actions (`store`, `validate-coupon`, `store-checkout`). Sheet data via `action=all`/table
name and data writes still require an admin token.

You can **add/edit rows directly in Google Sheets** — the API will read the latest data.

### Using it together with the React app

In the Toko-Kita app (Vercel mode), open **Settings → Google Sheets Sync** and paste the `/exec` URL above.
Then **connect with the GAS Web App admin PIN** (PIN field on the same card, "Connect" button) — sync **requires login**: without an admin session token, the server refuses to pull/push data.
Sessions last 12 hours; when expired, connect again (local data is unchanged when sync is refused).
**IMPORTANT — deploy together:** after updating the `gas/` code, redeploy the Web App (Deploy → Manage
deployments → ✏️ → New version) **together** with deploying the new React app. An old GAS deployment rejects
sync from the new app, and the old app (without a token) is rejected by the new GAS deployment.

**Product photos via Google Drive (photo sync):** when a product is saved in Inventory and GAS is connected (URL + admin session token), new photos are uploaded to Drive via `doPost` action `upload` (`uploadFotoGas` in `src/lib/gas-adapter.js`) and the direct image URL is saved in the `p.photoUrl` column — a short URL that also syncs to Sheets, while the local data URL (`p.photo`, ~200 KB) never enters Sheets (one cell holds max 50,000 characters) and stays as a fallback. Views use `p.photoUrl` first, then `p.photo` (`productPhotoSrc` in `src/lib/productPhoto.js`). **Requirement:** the new `gas/` code MUST be redeployed as a Web App together with the new React app — make sure the deployed Web App is the latest version. Photo files in Drive are shared "anyone with the link can view" so images show without Google login (product photos only; attendance selfies & receipts stay private). If GAS is not connected, photos still save locally and the app shows a toast warning "Photo saved locally only". **Honest limit:** real Drive upload has not been tested live (mock only); a failed upload never blocks saving the product.

For now you can also use the Sheet as a data source for:
- **Looker Studio** (Google's free dashboard) → Data source: URL `?action=all` — **not possible without
  a token** (needs `?action=all&token=<admin session token>`, tokens expire after 12 hours; for
  a permanent dashboard, use the Sheets connector directly, not this URL)
- **Add-ons / other scripts** calling the same API (must send the admin token, as in the API table above)

### Parity gaps (honest)

The Google Apps Script version is not equal to the React app. What is **not yet** built in GAS:
- **Adjustable VAT %** — GAS still has VAT hardcoded at 11%.
- **Flexible split payment** — GAS still has 2-method split (method 2 is always the remainder).
- **Rental mode** — not in GAS at all.
- **Marketplace Reservations** — not in GAS at all (needs new sheets: reservations + marketplaces).
- **Product variants in the GAS/Blogger UI** — variant data syncs both ways as JSON in the `variants` column of the `produk` sheet (React adapter + Code.gs), but the GAS Inventory/Cashier/storefront pages and the Blogger storefront have no variant picker yet; manage and sell variants from the React app.

For parity, these need to be built separately and the Web App redeployed.

### Tips & notes
- **Updating code**: after changing the `gas/` code, push again with clasp, then redeploy via **Deploy → Manage deployments → ✏️ → New version** (the deployment URL stays the same — Apps Script platform behavior).
- **Don't share the public URL** when data is sensitive — "Anyone" access means anyone with the URL can
  open the Web App pages (including login/storefront) and call `?action=ping`, the `login` action, and the
  three public Blogger actions when that snippet is installed. The URL alone is **not enough** to read/write
  sheet data: `?action=all`, `?action=<sheet>`, and data `doPost` calls need an admin session token (obtained
  via PIN login in the app / Login page). For internal use, change access to **Me** and use it with Google login.
- Want a mode **fully spreadsheet-based without React**? Just use the `produk` + `transaksi` sheets and make an input form via **Data → Create a form**.

---

## 💾 Data layer

This app is **local-first**: data lives on the device (`localStorage`) and
the app works fully without internet. A remote backend is only a background
sync place between devices — not the main database.

| Backend | Good for | How to choose |
|---|---|---|
| **Local** (default) | One device, no setup | Nothing needed |
| **Supabase** | Multi-device, no server to manage | Settings → Data backend, fill in your Supabase project's URL + anon key. The guide is inside the app: create project → run `supabase/schema.sql` in the SQL Editor (Copy SQL button) → run policy block A → paste URL + anon key → Test Connection. Test Connection failure messages are translated to Indonesian with fix steps. Test Connection checks read + write (a temporary test row that is deleted right away) so a silently-denied RLS is caught too. New features/collections sync automatically (one `toko_kita_kv` row — one table for the block A path; block B adds the `toko_kita_admins` allowlist table) — no extra tables/SQL needed. |
| **MySQL** | Data on your own MySQL server | Settings → Data backend, fill in the thin `server/` API URL + API key |

**Supabase, honestly:** the backend choice + project URL + anon key are
stored **per device/browser** and do not sync — on a second phone/computer,
choose the Supabase backend and fill in the same URL + anon key, otherwise
that device keeps using its own local data. A pasted URL with a trailing
slash or a `/rest/v1` suffix is cleaned up automatically; a Supabase
dashboard URL is rejected with a clear message. The policy this app uses is
**block A (OPEN DEV)**: anyone holding the project URL + anon key can read
and write all store data, because the anon key is visible in the browser —
use it only for your own store / non-sensitive data. Block B (registered
owners only via Supabase Auth) is safer, but Supabase Auth login in the app
does not exist yet, so block B cannot be used. The sync status in Settings
is shown as-is: never synced shows as never synced (not as success),
failures show with an Indonesian message and fix steps (missing table, RLS
denial, wrong anon key, network), and success only when a sync/push was
actually recorded for the currently active backend.

Full details — architecture, env vars, table schemas, merge/conflict rules,
security, and limits — are in [`docs/data-layer.md`](docs/data-layer.md).

**Exclusive rule: only one data backend runs at a time.**
Google Sheets data sync (Installation B) is only active when the backend is
Local. While the Supabase/MySQL backend is active, Sheets sync is rejected
(`syncGas` throws an error) and the Sync Now button in Settings is disabled
— switch Data backend back to Local to use Sheets sync again. **Exception:
product photos may still go to Drive**: photo
uploads to Drive via GAS keep working on any backend while GAS is connected
(URL + session token), because a photo is a file, not data sync. The Connect
and Test Connection buttons in Settings stay enabled on any backend. An
existing GAS session is not automatically disconnected when switching
backends — the gates block sync use instead.

---

## 🌐 Deploy to Vercel

1. Import this repo at [vercel.com/new](https://vercel.com/new).
2. **Framework Preset**: **Vite** (usually auto-detected).
3. **Build Command**: leave default (`npm run build`) — the build runs `prebuild` (`scripts/copy-face-models.mjs`, copying the face models) and then Vite.
4. **Output Directory**: `dist` (Vite default).
5. **Environment Variables** — in the Vercel dashboard (Settings →
   Environment Variables), fill in only what you use:

   | Variable | When to fill in |
   |---|---|
   | `VITE_DB_ADAPTER` | If the initial backend is not Local (`supabase` / `mysql`) |
   | `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` | If the initial backend is Supabase |
   | `VITE_MYSQL_API_URL` | If the initial backend is MySQL (thin `server/` URL) |

   The Local backend needs no env vars at all. Env vars are only **initial**
   values: credentials entered in Settings override env, and new env only
   applies after a **redeploy** (Vite env is frozen at build time).
6. **Deploy** → URL is live right away. SPA routing is handled by
   `vercel.json` (all paths go to `/index.html`).

---

## 🖥️ Self-host

### Static hosting (app only)

```bash
npm run build        # build output to dist/
npx serve dist       # serve at http://localhost:3000
```

With nginx, point root to `dist/` and fall back all non-file paths to `index.html` (React Router):

```nginx
server {
  listen 80;
  server_name toko.contoh.id;
  root /var/www/toko-kita/dist;
  index index.html;
  location / {
    try_files $uri $uri/ /index.html;
  }
}
```

### Thin MySQL server (only if using the MySQL backend)

The thin server in `server/` (Node stdlib `http` + `mysql2`) only stores
and returns the whole DB as one JSON document — no business logic. To run it:

```bash
cd server
npm install
# fill in env (MySQL connection + API key) — see server/README.md
node index.js
```

Run it as a service that stays alive (e.g. `systemd` or `pm2`) and
behind HTTPS. For MySQL itself: create a database + dedicated user,
then create the `kv_store` table using the schema in `server/schema.sql`. Full
details (server env, endpoints, schema) are in `server/README.md` and
[`docs/data-layer.md`](docs/data-layer.md).

Note: `server/README.md` and `docs/data-layer.md` §4.2 still describe
`GET /api/health` without auth — that is outdated; the truth: all `/api/*`
including `/api/health` require `X-Api-Key` (see the Current security section).

---

## 🔒 Privacy
- **Vercel mode**: store data stays local on the device (localStorage) while the Local backend is used and GAS is not connected. The browser still loads Google fonts and external images (e.g. banners/photos with outside URLs), and data is sent when a Supabase/MySQL backend or GAS is connected.
- **Apps Script mode**: data stays in your own Google Sheets, in your Google account.
- **Supabase/MySQL mode**: data syncs to your own chosen backend (your Supabase project / your MySQL server). The Supabase anon key and MySQL API key are visible in the browser — the real protection is RLS (Supabase) and API-key + CORS + HTTPS checks on the server (MySQL). Details in [`docs/data-layer.md`](docs/data-layer.md#6-keamanan--baca-sebelum-memakai-backend-jarak-jauh).

---

## 🔐 Current security

- **Server-side GAS auth** — admin PIN login yields a session token (SHA-256+salt, valid 12 hours) with a throttle of 5 failures / 5 minutes. Sheet data via `action=all`/table name and data writes require an admin token; open without a token are `?action=ping`, the Web App HTML pages (including login/storefront), the `doPost` `login` action (throttled), and — when the Blogger snippet is installed — the three public storefront actions (`store`, `validate-coupon`, `store-checkout`). The admin PIN hash is stored as a ScriptProperty, but employee rows are returned whole to an admin session during sync, so **employee PIN hashes are sent to the admin session** (not to the public). `replace`/`append` sync does not write a server audit log — `tk_audit_log` is not proof that sync was recorded.
- **Customer portal** — the portal PIN is the last 4 digits of the phone number, with a login throttle of 5 failures / 5 minutes and failed-login logging. There is no admin UI to display the current portal PIN, and no random per-customer PIN or rotation mechanism.
- **Thin MySQL server** — all `/api/*` require `X-Api-Key`, including `/api/health`; rate limit 120 requests/minute/IP; CORS only allows the exact origin in the `ALLOWED_ORIGIN` env (without the env, all origins are refused); errors use generic messages, raw MySQL messages are never sent to the client.
- **Vercel security headers** — CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, and Permissions-Policy (`camera=(self)` because barcode scanning & face attendance use the camera; `geolocation=(self)` because attendance uses GPS — employees still have to allow location in the browser; `microphone=()`, `payment=()`, `usb=()`, and motion sensors stay disabled because no feature uses them) are set in `vercel.json`.
- **Toolchain** — vite 6, react-router 7.18.7 (per `package-lock.json`).

### Limits that still apply (honest)

- **Supabase**: Test Connection succeeded — the `toko_kita_kv` table + block A policy run on the Supabase project in use; local → Supabase sync has been done, checking on another device is still awaiting confirmation. The SQL schema is also verified against a local Postgres 16.2 (`supabase/schema.sql` — 1 `toko_kita_kv` table + block A RLS; block B is not used by this app). **MySQL/GAS live are still not validated end-to-end** (no real-service credentials).
- **Face attendance** still needs live validation (a real camera has not been tested, employees must re-enroll their face).
- **Old seed PIN values are still written** in `src/lib/session.js` — they no longer work for login, kept only as revoked values (`REVOKED_SEED_PINS`) so it is clear they cannot be used. Their values are not listed in this README.
- **localStorage mode can be changed from DevTools** (there is no way to block that).
- **The local → backend push direction still sends the whole DB including PIN hashes** to the backend (`push()` in `src/lib/adapters/supabase.js` / `mysql.js` sends `db` whole, without filtering PIN hashes), including employee PIN hashes, every time data syncs. There is no way to block that without changing the architecture. PIN hashes are never shown in the UI.
- **The customer portal PIN is still derived from the phone number** (last 4 digits) + 5/5-minute throttle.
- **GAS server PIN sync** needs special handling and has not been discussed yet; the GAS server PIN logic is as-is.

---

## 🗺️ Roadmap

- [x] **Online store** — catalog + cart + checkout, "Frequently bought together", coupons, table self-order (Cafe/Restaurant mode), real per-product descriptions, sticky Quick View action row, saved cart (`tk_cart_v1`), 12 built-in products (6 groceries + 6 toys; `public/products/` photos still local, production emoji fallback), ID/EN language, sliding promo banner managed from admin
- [x] **Business Modes** — Retail, Cafe/Restaurant, Printing, Rental
- [x] **Marketplace Reservations** — stock drops when a reservation is created, revenue enters when Received, per-marketplace fees (percent/nominal, editable), **money received can be entered manually per transaction**, custom marketplaces (add/edit/delete), per-marketplace balance, automatic balanced journals (4100/1120/5210/5200/4200 + COGS when purchase price exists), product search in the reservation dialog (name/SKU, out-of-stock cannot be picked)
- [x] **Complete per-product pricing + Price Lists + admin profile photo** — the Inventory form has Selling Price, Purchase Price (COGS/AVCO fallback when there is no purchase history), Discount %, and per-product Wholesale Price (overrides the global Wholesale pricelist once qty reaches the wholesale threshold); the **Price Lists** card in Settings edits Normal/Member/Wholesale percentages and adds new lists (stored per device, not synced yet); admin profile photo in Settings → Security — Admin PIN, shown in the sidebar instead of initials
- [x] **Customer portal** — phone number + PIN sign-in, quotation/order/delivery/invoice details, loyalty points, payment confirmation awaiting admin verification, edit profile + address, download/print invoice, assign owner to legacy records
- [x] **Pure employee mode** — `/admin` admin-only, employee menu personal only + Cashier when the role allows, My Settings (PIN change + dark/light mode), coupon/gift-card creation admin-only
- [x] **POS + adjustable VAT %** (default rate 11%; VAT off by default) + 80mm receipt
- [x] **Cashier sessions + change + multi-method split payment** (max 4 rows) + session closing receipt
- [x] **Purchasing + RFQ + PO** with automatic stock-in + vendor bill
- [x] **Double-entry accounting** + detailed audit trail (who changed what)
- [x] **Face + GPS attendance** (face verification + location, "Needs verification" queue; GPS is allowed by `geolocation=(self)` on the Vercel production deployment, employees allow location in the browser — see Current security)
- [x] **Leave + payslips + claims** for employees
- [x] **shadcn/ui UI + Lucide icons** (light blue theme; dark mode as a variant)
- [x] **Two-way Google Sheets sync from the UI** (present in the UI, not yet tested on a real deployment)
- [x] **Google Apps Script** — the Ringan version in the `gas/` folder (19 `.gs` files + 45 `.html` files; core features + HR/attendance, Sheets database, Drive photos; guide in [docs/PANDUAN-GAS-BLOGGER.md](docs/PANDUAN-GAS-BLOGGER.md))
- [x] **Blogger storefront** — a Blogger theme in the `blogger/` folder (`tema-blogger.xml` + the GAS public-endpoint snippet `tambahan-gas-publik.gs.txt`) connected to the GAS public endpoint (catalog, cart, coupons, checkout; install guide in [docs/PANDUAN-GAS-BLOGGER.md](docs/PANDUAN-GAS-BLOGGER.md) and [blogger/PANDUAN-PASANG.md](blogger/PANDUAN-PASANG.md))
- [x] **Product photos** — product photo upload in Inventory (real Drive upload not yet tested live, mock only)
- [x] **Security** — server-side GAS PIN auth (sheet data requires an admin token; employee PIN hashes are sent to the admin session during sync), Vercel security headers, `/api/health` requires auth, strict CORS, MySQL server rate limit (see the Current security section)
- [x] **Supabase/MySQL adapters** — Supabase: Test Connection succeeded and local → Supabase sync has been done (other-device check awaiting confirmation); MySQL still tested against a local mock, not a real service
- [ ] **GAS dashboard `?page=ui`** — the `ui` slug is not mapped yet (currently falls back to the public Home)
- [ ] **Multi-outlet & multi-cashier** — an Outlet page exists (list + pick one active outlet per device), but it is not true multi-outlet
- [ ] **Thermal receipt printing (ESC/POS)** — currently only PDF printouts
- [ ] **Leave approval & automatic payslip PDF** — Q4 roadmap (payslips are currently downloaded as `.txt`, not PDF)

---

## 🛠️ Tech Stack

- **React 18** + **Vite 6** + **Tailwind CSS 3**
- **shadcn/ui** + **Radix UI** (components)
- **Lucide** (icons)
- **Recharts** (charts)
- **face-api.js** (face recognition — models downloaded at install)
- **html5-qrcode** (camera barcode scan)
- **Anime.js** (admin/employee pages slide in from the right while fading; dashboard statistics count up to their real values; buttons bounce gently when pressed; all still under `prefers-reduced-motion`; modals use the UI components' built-in animation)

---

## 🙏 Skill Credits

| Skill | Creator | Repo |
|---|---|---|
| anti-slop | miqdadbadjuber | [github.com/miqdadbadjuber/anti-slop](https://github.com/miqdadbadjuber/anti-slop) |
| superpowers | obra | [github.com/obra/superpowers](https://github.com/obra/superpowers) |
| hallmark | Nutlope | [github.com/Nutlope/hallmark](https://github.com/Nutlope/hallmark) |
| frontend-design | Anthropic | [github.com/anthropics/claude-code](https://github.com/anthropics/claude-code) |
| security-audit | Cloudflare | [github.com/cloudflare/security-audit](https://github.com/cloudflare/security-audit) |
| humanizer | blader | [github.com/blader/humanizer](https://github.com/blader/humanizer) |

Attribution for 4 skills (hallmark, frontend-design, security-audit, humanizer) follows the installation notes; not verified from the skill files.

---

## 📄 License

MIT — (no LICENSE file in this repo).
