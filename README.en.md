# Toko Kita 🏪

> Versi Bahasa Indonesia: [README.md](README.md)

A complete ERP + cashier app for Indonesian small businesses — **lightweight, no server, free**. A simple Odoo alternative, built with React + Vite + Tailwind + **shadcn/ui**.

![license](https://img.shields.io/badge/license-MIT-black)

> 🎨 **Design**: light blue theme (`nusa-erp-blue`) — background `#F7F9FB`, primary blue `#2563EB`, Sora + Plus Jakarta Sans fonts, Lucide icons; dark mode is available as a variant. Emoji are used as visual fallbacks (e.g. icons for products without a photo).

## ✨ Features

**Sales**
- 🛒 **Cashier (POS)** — catalog + fast search (the search box matches name, code, barcode, and SKU — case-insensitive, not just the name), cart, **automatic per-product discounts**, **VAT rate adjustable** (default rate 11%, decimals allowed, in Settings) + on/off toggle — note: VAT is off by default until the toggle is switched on, **flexible split payment** multi-method (max 4 rows, live remainder, change from cash handed over), **4 payment methods** (Cash / QRIS / Transfer / Debit), **change calculation**, compact receipt after payment — printable neatly at 80mm width (when printing, only the receipt comes out, not the whole page) — plus a **Session Closing Receipt** when closing a session (opening cash, cash, non-cash, total, returns, expected cash, closing cash, difference, transaction count + Print button), **real-time low-stock/out-of-stock toast warnings**, **cashier sessions** (open/close, cash difference; the cashier name when opening a session is filled in automatically from the logged-in account — employee → employee name, admin → 'Admin' — and can still be edited manually), **camera barcode scan** in search — scans match barcode / code / SKU, coupons / loyalty points / gift cards, **pay later**, **hold order**, returns (back to the item's origin rack), **choose the origin rack in the cart** (products with > 1 rack; default Automatic/FIFO, shortages are taken from other racks and the split shows on the receipt; empty racks cannot be selected; single-rack products have no picker). Limits: a physical thermal printer has not been tested (the PDF printout is a proxy); direct thermal printing (ESC/POS) is not available yet
- 🧾 **Full sales flow** — Quotation → Sales Order → Delivery → Invoice → Payment, receivables tracked, **CRM** customer pipeline
- 📦 **Inventory** — real-time stock, **low-stock panel on the Dashboard**, set product discounts, products have **photo, barcode, SKU, category, description, and unit** (default `pcs`; photos PNG/JPG/WebP/SVG max 2 MB, auto-shrunk to < ~200 KB; search also matches barcode/SKU/category/description), **stock per rack** (each product can be split across several racks, e.g. Rack A: 10 · Rack B: 2 — the total is still the global stock; sales reduce the first rack that still has stock (FIFO), incoming goods go to the first rack, returns go back to the rack of origin recorded at sale; stocktaking adjusts the rack; rack quantities must equal stock when saving, with a "Match to stock" button; if rack total ≠ stock a difference warning shows on the product row), **Stock Log** (in/out/sale/return/stocktake/transfer, actor + old → new stock, filter + CSV download; filters apply via the **Apply** button — typing/choosing in the form does not filter live), **stocktaking** (counted quantities can go into **global stock** without zoning or into a **specific rack** — the rack count becomes that rack's contents and global stock is recalculated from the racks; a **new rack** can be added straight from stocktaking; products without racks automatically go to global stock; the Stock Log records the target, e.g. "Stocktake Rack B: 4"). Old products keep working: no photo → emoji, no SKU → id used as SKU, no racks → one "Rak Utama" rack holding the whole stock. Racks sync to Google Sheets as JSON in the `racks` column (needs a GAS Web App redeploy by paduka to go live).
- 🎁 **Production & Bundles** — combine products into one bundle (e.g. Coffee+Tea Hamper); components **automatically leave stock**; bundles show up directly in the Cashier

**Purchasing & Relations**
- 📥 **Purchasing** — RFQ → **numbered PO** → receive goods → vendor bill → pay, **stock in automatically**, purchase history
- 🏢 **Suppliers** — supplier list + contacts + main goods
- 👥 **Customers** — compact CRM
- 🚪 **Customer Portal** (2026-12-10) — customers sign in with phone number + PIN to see quotations, orders, deliveries, and invoices (every row opens a full detail view); **loyalty points** from `tk_loyalty` (1 point per Rp10,000 spent, 1 point = Rp100) + point history derived from cashier transactions; **payment confirmation** on unpaid invoices (amount, method Cash/Transfer/Bank, date, note/reference) — only a claim waiting for admin verification on the Invoice page (Accept = record payment + journal, Reject = rejected status + note); the invoice does not change until verified; **edit profile + address** (name, phone, address, note — if the phone number changes, the login PIN changes with the last 4 digits of the new number); **download/print invoice** via a print-ready view + Print/Save-as-PDF button (`window.print()`, no new library); **assign owner to legacy records** (2026-12-10, follow-up of audit toko-7 TK7-C7-F1): legacy invoices/quotations without an owner whose name matches 2+ customers cannot be backfilled automatically and are invisible in every portal until the admin assigns an owner on the Invoice/Quotation page ('Belum ada pemilik' badge + 'Hanya yang belum ada pemilik' filter); once assigned, the record is only visible in the rightful owner's portal, and the assignment is recorded in the Audit Trail. Limit: only invoices + quotations can be assigned an owner — sales orders (SO), deliveries (DO), and cashier transactions (TX) cannot yet. Limits: the portal PIN is still the last 4 digits of the phone number (see the security section) — the portal stays behind the admin route.

**Finance & People**
- 💸 **Expenses** — categories + totals
- 📊 **Reports** — income vs expenses, cash profit, receivables, best-selling products (charts), daily attendance; **daily/weekly summary (revenue, gross profit, transaction count) on the Dashboard**
- 🧮 **Double-entry accounting** — automatic journals for sales, purchases, and returns; detailed **Audit Trail** (who changed what, before → after)
- 🧑‍💼 **Employees** — employee accounts with **username + PIN** login. **Pure employee mode (2026-12-10):** `/admin` is admin-only — employees opening `/admin` are redirected to `/karyawan/absen`. The employee menu is personal only (Attendance, Attendance History, Leave, Payslip, Expense Claims, My Profile, **My Settings**) + Cashier/POS when the role allows it (manager/cashier). **My Settings** (`/karyawan/pengaturan`) holds the access-PIN change (hash-aware, via `changePegawaiPin` — the old form in Profile always said "Old PIN wrong" because it compared plaintext with the already-hashed stored PIN) and the dark/light mode. **Coupon and gift-card creation is admin-only** — in the employee Cashier, the create form and the Deactivate button are hidden; cashiers can still apply coupon codes in the cart while selling
- 📅 **Face + GPS attendance** — per-employee login, clock in/out with **face verification** (face-api.js, threshold 0.25; only the 128-number descriptor is stored at face enrollment, not the raw photo — attendance selfies are still saved as photos for history/verification) + **GPS location**: recorded inside/outside the office radius (coordinates + radius set by admin; if the store location has not been set, the location check is skipped — attendance still works), history with thumbnails + Google Maps links; a **"Needs verification"** queue with Approve/Reject by admin; a failed check-out does not damage the valid clock-in record. The camera button now attaches the stream after the video element mounts (fixed 2026-11-30; tested headless with a fake camera — video runs and "Take photo" shows a preview). Limits: verification is 100% client-side, a real camera has not been tested, all employees must re-enroll their face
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

Marketplace-style product cards: dominant photo (Drive photo preferred over the local data URL; no photo → gradient + big emoji), discount % badge (only when discount > 0), large effective price + crossed-out base price, stock indicator ("Low stock" when ≤ min. stock, "N <unit> left"), category chip, "Sold N" (only when there are real sales), and a clear Cart button; clicking a card opens Quick View (wide dialog, top bar "Product Preview • Category", one photo with zoom on hover on desktop / tap on phone, price box, Description section, quantity stepper + Subtotal, "+ Cart" and "Buy Now" buttons that open the cart directly; no photo gallery, ratings, reviews, or variants — that data does not exist). Since 2026-12-07: the Description section shows the real per-product description (products previously had no description, so only the same generic cashier note showed on every product; the 6 built-in products now have short Indonesian descriptions and old products get the same descriptions when loaded), the action row (stepper + Subtotal + both buttons) sticks to the bottom of the dialog so it is always visible without scrolling on phones; since 2026-12-07 (tidy-up) product photos on phones use a 16/10 ratio (desktop stays square) so the price box shows fully when the sheet opens without being covered by the action row, and the buyer cart is saved in localStorage (`tk_cart_v1`) and restored when the page reloads — previously the cart was lost after reload; restored carts adjust to the latest product prices/stock and drop items whose product no longer exists. The **Best Sellers** section is computed from real transactions (total qty sold per product) — it does not show at all when there are no transactions yet. What **does not exist** (honestly, because the data does not exist): ratings/stars, reviews, store location, and flash sales. Since 2026-12-09 (phone-tester findings fixes): the built-in catalog is now 12 products — 6 groceries + 6 toys (Teddy Bear Plush 30cm, Diecast Toy Car 1:32, Wooden Building Blocks 100 pcs, Wooden Animal Puzzle, Bunny Plush 25cm, Dancing Robot Toy) — stores saved before this get the 6 toys when loaded; all 12 products have real photos in `public/products/` (local only — the 12 JPGs have not been pushed to the repo; production still uses the emoji fallback; a Drive photo still wins when present); dark mode follows the system preference when no choice is saved (a manual choice still wins, applied before React loads so there is no flash); ID/EN language switcher in the store header (English product descriptions when EN; no Arabic, by paduka's decision on 2026-12-09); the Sort menu closes when the page scrolls; filter chips use short labels on phones so all three fit; product cards on phones use a 4:3 ratio and the hero is tightened ("View Products" button + payment info row only from sm up) so the first-row Cart button shows fully without scrolling on phones. Verified 11/11 headless checks (390×844, 360px) — local verification notes, 2026-12-09.

**Sliding promo banner (carousel, 2026-12-13):** a large banner above the catalog that auto-slides every 5 seconds, with dot indicators, touch swipe on phones, arrow buttons on desktop, pausing on touch/hover/focus, and honoring `prefers-reduced-motion`. Managed without code edits in admin **Website & Online Store → Banner promo geser** (sliding promo banner): add/remove banners (max 12), move them up/down, toggle each active/inactive; each banner has an image URL (https/http or an internal `/…` path), title, subtitle, button text, and destination link (https/http, or an internal link such as `#katalog`; external links open in a new tab with `rel="noopener"`). Banners are stored with the other website settings in the main DB (`tk_website_settings`), so they follow the active data backend (Local/Supabase/MySQL) through the same save path — GAS/Sheets sync does not carry website configuration (a pre-existing limit, same as the hero). With no active banner the store looks exactly as before (hero + the old text promo badge still work); old settings data without the banner field stays safe.

Rebuilt with **shadcn/ui** components: product cards (Card), discount/stock badges (Badge), all buttons (Button), cart as a **Sheet** sliding in from the right, and shadcn checkout forms (Input, Label, Textarea, Select). The logic is unchanged: effective price + crossed-out base price, cross-sell, coupons, and table parameters stay the same. Dark-mode note: product cards still use hardcoded colors (`bg-white` + `dark:`) — readable in both modes, but not shadcn theme tokens.

---

## 🚀 Installation A — Vercel (recommended)

1. Import this repo at [vercel.com/new](https://vercel.com/new)
2. Framework is auto-detected: **Vite** · no env vars needed when using the Local backend (default). For Supabase/MySQL, fill in env vars in the dashboard — see the [Deploy](#-deploy-to-vercel) section.
3. **Deploy** → URL is live right away

Security headers (CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy — `camera=(self)` because barcode scanning & face attendance use the camera) are set in `vercel.json`.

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

## 📊 Installation B — Google Apps Script (alternative, 1 Google project)

For when you **don't want to deploy anything** and want the data in your own Google Sheets.
One Google project = database + backend + API.

### Step by step

**1. Create the database spreadsheet**
- Open 👉 [sheets.new](https://sheets.new)
- Name it: **Toko Kita DB**

**2. Open the Apps Script editor**
- Menu **Extensions → Apps Script**
- Delete everything in the `Code.gs` that appears
- Open [`google-apps-script/Code.gs`](google-apps-script/Code.gs) in this repo → **copy its entire contents** → paste into the editor
- Save (Ctrl+S), name the project: **Toko Kita API**

> Note 2026-11-30: the GAS code in the local tree has been split into 20 `.gs` files (`Code.gs` + 19 `Api*.gs`/`SheetsUtil.gs`/etc.) — that split is **not pushed** to the remote yet, so the steps above follow the current remote contents (a single `Code.gs`). Once the split is pushed, copy all 20 `.gs` files (plus the `.html` files used), not just `Code.gs` — `Code.gs` alone calls functions from the other files and the Web App would fail.

**3. Deploy as a Web App**
- Button **Deploy → New deployment**
- Click the gear icon → choose type **Web app**
- Fill in:
  - **Description**: `Toko Kita API v1`
  - **Execute as**: **Me** (your Google account)
  - **Who has access**: **Anyone**
- Click **Deploy** → **Authorize access** → pick an account → *Advanced → Go to Toko Kita API (unsafe)* → **Allow**
- **Copy the Web App URL** that appears. It looks like:
  ```
  https://script.google.com/macros/s/AKfycb..../exec
  ```

**4. Done — ready to use**

Open that URL in a browser with extra parameters:

| Command | Function |
|---|---|
| `<URL>?action=ping` | Check the backend is alive |
| `<URL>?action=all` | Fetch **all** data (JSON) |
| `<URL>?action=produk` | Fetch one table (produk/transaksi/pelanggan/invoice/pegawai/absen/pemasok/pengeluaran/pembelian) |
| `POST <URL>` body `{"table":"transaksi","row":{...}}` | Add one row |

**5. Sheets are created automatically**

On first access, Apps Script creates 80 sheets with ready-made headers. Main sheets:

`produk` · `transaksi` · `pelanggan` · `invoice` · `pegawai` · `absen` · `pemasok` · `pengeluaran` · `pembelian` · `izin` · `gaji` · `website` · `opname` · `tk_wajah` (face descriptors) · `tk_sales_orders` · `tk_journal` · `tk_audit_log` · …

The full list of 80 sheets is in [`gas-build/SKEMA-SHEETS.md`](gas-build/SKEMA-SHEETS.md).

You can **add/edit rows directly in Google Sheets** — the API will read the latest data.

### Using it together with the React app

In the Toko Kita app (Vercel mode), open **Settings → Google Sheets Sync** and paste the `/exec` URL above.
Then **connect with the GAS Web App admin PIN** (PIN field on the same card, "Connect" button) — since
the security fix of 29 Nov 2026, sync **requires login**: without an admin session token, the server refuses to pull/push data.
Sessions last 12 hours; when expired, connect again (local data is unchanged when sync is refused).
**IMPORTANT — deploy together:** after updating `Code.gs`, redeploy the Web App (Deploy → Manage
deployments → ✏️ → New version) **together** with deploying the new React app. An old GAS deployment rejects
sync from the new app, and the old app (without a token) is rejected by the new GAS deployment.

**Product photos via Google Drive (photo sync):** when a product is saved in Inventory and GAS is connected (URL + admin session token), new photos are uploaded to Drive via `doPost` action `upload` (`uploadFotoGas` in `src/lib/gas-adapter.js`) and the direct image URL is saved in the `p.photoUrl` column — a short URL that also syncs to Sheets, while the local data URL (`p.photo`, ~200 KB) never enters Sheets (one cell holds max 50,000 characters) and stays as a fallback. Views use `p.photoUrl` first, then `p.photo` (`productPhotoSrc` in `src/lib/productPhoto.js`). **Requirement:** the new `Code.gs` MUST be redeployed as a Web App together with the new React app — make sure the Web App has been redeployed after 2026-11-30. Photo files in Drive are shared "anyone with the link can view" so images show without Google login (product photos only; attendance selfies & receipts stay private). If GAS is not connected, photos still save locally and the app shows a toast warning "Photo saved locally only". **Honest limit:** real Drive upload has not been tested live (mock only); a failed upload never blocks saving the product.

For now you can also use the Sheet as a data source for:
- **Looker Studio** (Google's free dashboard) → Data source: URL `?action=all` — **no longer possible without
  a token since 29 Nov 2026** (needs `?action=all&token=<admin session token>`, tokens expire after 12 hours; for
  a permanent dashboard, use the Sheets connector directly, not this URL)
- **Add-ons / other scripts** calling the same API (must send the admin token, see `gas-build/API-SERVER.md` §1)

### Parity gaps (honest)

The Google Apps Script version is not equal to the React app. What is **not yet** built in GAS:
- **Adjustable VAT %** — GAS still has VAT hardcoded at 11%.
- **Flexible split payment** — GAS still has 2-method split (method 2 is always the remainder).
- **Rental mode** — not in GAS at all.
- **Marketplace Reservations** — not in GAS at all (needs new sheets: reservations + marketplaces).

For parity, these need to be built separately and the Web App redeployed.

### Tips & notes
- **Updating code**: after changing `Code.gs`, redeploy via **Deploy → Manage deployments → ✏️ → New version** (the deployment URL stays the same — Apps Script platform behavior).
- **Don't share the public URL** when data is sensitive — "Anyone" access means anyone with the URL can
  open the Web App page. Since 29 Nov 2026, the URL alone is **not enough** to read/write data: `?action=all`,
  `?action=<sheet>`, and `doPost` need an admin session token (obtained via PIN login in the app / Login page).
  Only `?action=ping` (connection test) stays open without a token. For internal use, change access to **Me**
  and use it with Google login.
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

Full details — architecture, env vars, table schemas, merge/conflict rules,
security, and limits — are in [`docs/data-layer.md`](docs/data-layer.md).

**Exclusive rule (2026-12-10): only one data backend runs at a time.**
Google Sheets data sync (Installation B) is only active when the backend is
Local. While the Supabase/MySQL backend is active, Sheets sync is rejected
(`syncGas` throws an error) and the Sync Now button in Settings is disabled
— switch Data backend back to Local to use Sheets sync again. **Exception:
product photos may still go to Drive** (paduka's order, 2026-12-10): photo
uploads to Drive via GAS keep working on any backend while GAS is connected
(URL + session token), because a photo is a file, not data sync. The Connect
and Test Connection buttons in Settings stay enabled on any backend. An
existing GAS session is not automatically disconnected when switching
backends — the gates block sync use instead.

---

## 🌐 Deploy to Vercel

1. Import this repo at [vercel.com/new](https://vercel.com/new).
2. **Framework Preset**: **Vite** (usually auto-detected).
3. **Build Command**: leave default (`npm run build`) — the build script only runs Vite.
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
including `/api/health` require `X-Api-Key` (see § Security fixes TK-1).

---

## 🔒 Privacy
- **Vercel mode**: data stays on the device (localStorage), never sent anywhere.
- **Apps Script mode**: data stays in your own Google Sheets, in your Google account.
- **Supabase/MySQL mode**: data syncs to your own chosen backend (your Supabase project / your MySQL server). The Supabase anon key and MySQL API key are visible in the browser — the real protection is RLS (Supabase) and API-key + CORS + HTTPS checks on the server (MySQL). Details in [`docs/data-layer.md`](docs/data-layer.md#6-keamanan--baca-sebelum-memakai-backend-jarak-jauh).

---

## 🔐 Security fixes TK-1 (2026-12-03)

A machine audit found **49 findings** (2 High, 11 Medium, 22 Low, 14 Info).
The 2026-12-03 fix round fixed the following in this local tree (**already pushed 2026-12-03**, commits `0d6641d8` + `927582c1` + `160c71d6`; full per-finding report in `FIX-REPORT-TK1.md`, a local document not pushed to the repo):

| Area | Fix |
|---|---|
| GAS server auth | **Server-side PIN auth (GAS):** `loginAdmin` (PIN → SHA-256+salt session token, valid 12 hours), `requireAdmin_`, throttle 5 failures / 5 minutes; `doGet`/`doPost` reject without a token (`doPost` without login → fails with a clear message). `?action=ping` stays open without auth (connection test). |
| GAS response sanitization | Sensitive columns are not sent (`PIN_HASH`, `hash_pin`, `portal_pin`). |
| Lockfile (TK1-B1-F1–F5) | **Lockfile regenerated** (`package-lock.json` v3) and toolchain upgraded (vite 6, react-router 7.18.5, esbuild 0.25.12); TK-2 re-audit: react-router/vite/esbuild 0 advisories; 4 dev-tooling advisories remain (cross-spawn, glob, minimatch). Verification against the new lockfile later ran in the TK-2 round (clean build, smoke 9/9 — local report) and in later machine audits (toko-2, toko-3, toko-4: OSV 0 vulnerable out of 682 packages, clean build). |
| Vercel headers (TK1-E2-F1, Info) | `vercel.json` adds `Permissions-Policy` (still `camera=(self)` because barcode scanning & face attendance use the camera). |
| Customer portal (TK1-A3-F1, Medium) | **Portal PIN = last 4 digits of the phone number**, login throttle 5/5 minutes, failed-login logging. **Note:** no Admin UI to show the current portal PIN. |
| GAS deploy | **GAS redeploy + preview redeploy** by paduka; `?action=ping` without auth; `?action=all` requires an admin session token; audit trail `tk_audit_log` for sync |
| Safe `doPost` | **Added safe `doPost`** with sanitization, schema and type validation, `?action=sync` + `syncGas` (pull/push whole DB, Sheets-win conflict resolution), `?action=sync` for Sync from the UI |
| GAS API token | **Token extended to 12 hours** (admin session). |
| MySQL server (TK1-D2-F3, Low) | All `/api/*` now require `X-Api-Key` (`server/index.js:280-283`), including `/api/health`; rate-limit 120 requests/minute/IP (`server/index.js:116,286`). |
| MySQL server CORS | `server/index.js` only allows origins exactly matching env `ALLOWED_ORIGIN` (`server/index.js:86-87`); without the env, it rejects all origins. |
| Server error sanitization | Server errors use generic messages (`server/index.js:206,211,247`) — raw MySQL messages are never sent to the client. |

Note: the finding IDs in the previous draft (A1-F6, A3-F3, E2-F2, LS-1-F2, J1-J5, B1-B4, B5-B9, J4) did not match the TK-1 audit report, so they were removed; the IDs shown above were matched against the TK-1 audit report. The full per-finding mapping is in `FIX-REPORT-TK1.md` (local).

Worth noting:
- **Changes that do not apply to the old GAS deployment**: there is no random PIN per customer — portal PINs are always the last 4 digits of the phone number; there is no rotation mechanism (this scheme did not change in this round).
- **Old seed PIN values are still written** in `src/lib/session.js` — these values **no longer work** for login; they are only kept as revoked values (`REVOKED_SEED_PINS`, 2 values) to make clear they can no longer be used. The values are not listed in this README.
- **LocalStorage mode can be changed from DevTools** (there is no way to block it).
- **Local → backend push still sends the whole DB including PIN hashes** to the backend (push `push()` in `src/lib/adapters/supabase.js:81` / `mysql.js:109` — sends `db` whole, without filtering PIN hashes), including employee PIN hashes. This happens every time data is synced; there is no way to block it without changing the architecture. PIN hashes are never shown in the UI.
- **Customer portal PINs are still derived from phone numbers** (last 4 digits) + throttle 5/5 minutes.
- **GAS server PIN logic was not changed** by this round (separate decision: syncing the GAS server PIN needs special handling and has not been discussed yet).

---

## 🔐 Security fixes TK-2 (2026-12-03)

A second machine audit found **5 new findings** (3 Low, 2 Info) after the TK-1 fixes, besides the 49 TK-1 findings re-checked (44 closed, 5 still open). All five new findings are now fixed in the current code (verified from code, 2026-12-09). The TK-1 fixes were already pushed on 2026-12-03 (including commit `160c71d6`) and dynamically verified on 2026-12-03 (local report `FIX-REPORT-TK1.md` §6.3 — document not pushed):

| Finding | Evidence & fix |
|---|---|
| **TK2-A1-F1 (Low)** — First-come takeover via the forced-PIN-change form | Seed employees now have no PIN (`src/lib/store.js`: `pin:''`); the PIN is set by the admin in the Employees menu. |
| **TK2-A2-F1 (Low)** — Dashboard "Unpaid" shown to all roles | Now gated by `canViewLaporan` (`src/pages/Dashboard.jsx:79`). |
| **TK2-C1-F1 (Low)** — Stock edit failed `applyStockChanges`: stock saved without a move | A failed move write now CANCELS the save + shows an error toast (`src/pages/Inventory.jsx:174-180`). |
| **TK2-C1-F2 (Info)** — Rental-return `rackAlloc` not validated against quantity | Now clamped to the return quantity (`src/pages/Rentals.jsx:98`, `clampRackAllocToQty`). |
| **TK2-A1-F2 (Info)** — One `getAdminSession()` without `db` left | Now `getAdminSession(db)` (`src/pages/KaryawanGaji.jsx:41`). |

The TK-1 fixes were already pushed on 2026-12-03. (Standing rule for the next push: README → audit → ask permission before pushing.) The TK-2 round was dynamically verified on 2026-12-03 (local report): clean build, smoke 9/9, re-proof 4/4 + 2/2 units — but still no end-to-end validation (live GAS).

### Limits that still apply (honest)

- **Supabase**: **Test Connection succeeded on 2026-12-10** — the `toko_kita_kv` table + block A policy are live in paduka's Supabase project (the earlier RLS error was fixed by running block A); first-account registration + login proven live on 2026-12-09. Local → Supabase sync was done on 2026-12-10 (confirmed by paduka); checking it on another device still awaits confirmation. **Live MySQL/GAS still not validated** (no credentials); the Supabase SQL schema was also executed and verified against local Postgres 16.2 (`supabase/schema.sql` — 1 table `toko_kita_kv` + RLS block A; 1 block A schema + 1 block B that this app does not use).
- **Face attendance mode** still needs live validation (real camera not tested, employees must re-enroll their face).
- **Other security markers not yet fixed**: old seed PIN values still written in `src/lib/session.js` (no longer valid, only kept as revoked values); no Admin UI to show the current portal PIN; **customer portal PINs still derived from phone numbers** (last 4 digits); **localStorage mode can be changed from DevTools** (no way to block it); local → backend push still sends the whole DB including PIN hashes to the backend (every time data is synced, no way to block it without changing the architecture).

---

## 🗺️ Roadmap

- [x] **Online store** — catalog + cart + checkout, "Frequently bought together", coupons, table self-order (Cafe/Restaurant mode)
- [x] **Business Modes** — Retail, Cafe/Restaurant, Printing, Rental
- [x] **Marketplace Reservations** (2026-12-09): stock drops when a reservation is created, revenue enters when Received, fee per marketplace (percent/nominal, editable), **money received editable per transaction**, custom marketplaces (add/edit/delete), balance per marketplace, auto-balanced journal (4100/1120/5210/5200/4200 + COGS when purchase price exists) — **already pushed 2026-12-09 (b2a7c4ae), audit toko-3 SIAP PUSH**; verified 41/41 browser checks by the builder (local verification notes)
- [x] **Product search in Reservations + Supabase guide in Settings** (2026-12-09): Search products field in the reservation dialog (name/SKU, out-of-stock cannot be picked); 4-step Supabase guide (create project → run `supabase/schema.sql` + block A → fill in URL + anon key → Test Connection) + Indonesian Test Connection (5 error cases + read-write probe) — **already pushed 2026-12-09 (2be92ba1), audit toko-4 SIAP PUSH (119/119)**
- [x] **Full per-product pricing + Pricelists + admin profile photo** (2026-12-10): the Inventory form now has Sale Price, Buy Price (used as the HPP/AVCO fallback when there is no purchase history), Discount %, and per-product Wholesale Price (overrides the global Grosir pricelist once the wholesale qty threshold is reached); the price column shows Buy/Wholesale when set; the Description textarea is enlarged (full width, resizable). Settings has a **Pricelists** card to change the % of Normal/Member/Grosir and add new lists (stored per device, not synced yet). The admin profile photo can be uploaded in Settings → Security — Admin PIN and shows in the sidebar instead of the initial — **not pushed yet, awaiting paduka's word**
- [x] **Employees page blank after sync fix** (2026-12-10): an employee/customer row without a name (e.g. a sync/restore row that lost its `name` field) blanked the Employees, Payroll, and Customers pages entirely, because the avatar called `.slice` on `undefined` — adding and editing became impossible. Nameless rows now get a "Tanpa nama" fallback when data loads, avatar/name rendering is null-safe in Employees, Payroll, Customers, Attendance, and Login, and a failed employee save now shows an error message (it used to fail silently). Verified headless: the page renders again and adding an employee works on top of the previously breaking data — **not pushed yet, awaiting paduka's word**
- [x] **Online store (2026-12-07)**: real per-product descriptions, Quick View action row pinned, 16/10 photos on phones, saved cart (`tk_cart_v1`) — **already pushed (c54ca4fd)**
- [x] **Online store (2026-12-09)**: 12 products (6 groceries + 6 toys), real photos in `public/products/` (local only, not pushed), dark mode follows the system, ID/EN without Arabic, Sort menu closes on scroll, short filter chips on phones, 4:3 cards on phones, tightened hero — **already pushed (5e3de0cc)**; verified 11/11 headless checks (local verification notes, 2026-12-09)
- [x] **Security fixes TK-1** (2026-12-03) — server-side PIN auth (GAS), response sanitization, lockfile regeneration, `Permissions-Policy` — **already pushed (0d6641d8 + 927582c1 + 160c71d6)**; machine audit: **DO NOT PUSH** at 49 findings (2 High + 11 Medium + 22 Low + 14 Info)
- [x] **Security fixes TK-2** (2026-12-03) — `/api/health` requires auth, strict CORS, rate-limit 120/min, MySQL error sanitization — **already pushed (160c71d6)**; second machine audit: 5 new findings (3 Low + 2 Info)
- [x] **POS + adjustable VAT %** (default rate 11%; VAT off by default) + 80mm receipts
- [x] **Cashier sessions + change + multi-method split payment** (max 4 rows) + session closing receipt
- [x] **Purchasing + RFQ + PO** with automatic stock in + vendor bill
- [x] **Double-entry accounting** + detailed audit trail (who changed what)
- [x] **Face + GPS attendance** (face verification + location, "Needs verification" queue)
- [x] **Leave + payslips + claims** for employees
- [x] **shadcn/ui + Lucide icons** (light blue theme; dark mode as a variant)
- [x] **Two-way Google Sheets sync from the UI** (in the UI, not yet tested on a real deployment)
- [x] **Google Sheets (Apps Script) expanded**: Finance, Sales, SCM, Marketing — 80 sheets total
- [x] **Apps Script web pages** (public Home `Index.html` + per-role pages: Admin, Cashier, Employee)
- [x] **Product photos** — upload product photos in Inventory (real Drive upload not tested live, mock only)
- [x] **Hallmark Design System audit** (score 87/100, 2 issues found & fixed)
- [x] **Supabase/MySQL adapter** — Supabase: registration + login proven live 2026-12-09, **Test Connection succeeded 2026-12-10** (table + block A live in paduka's Supabase project); MySQL still tested against a local mock, not the real service; local → Supabase sync done 2026-12-10 (confirmed by paduka), check on another device still awaits confirmation
- [ ] **GAS dashboard `?page=ui`** — slug `ui` is not mapped yet (currently falls back to the public Home)
- [ ] **Multi-outlet & multi-cashier** — an Outlets page exists (list + pick one active outlet per device), but it is not real multi-outlet
- [ ] **Thermal receipt printing (ESC/POS)** — currently only PDF printout
- [ ] **Leave approval & automatic PDF payslips** — Q4 roadmap (payslips currently download as `.txt`, not PDF)

---

## 🛠️ Tech Stack

- **React 18** + **Vite 6** + **Tailwind CSS 3**
- **shadcn/ui** + **Radix UI** (components)
- **Lucide** (icons)
- **Recharts** (charts)
- **face-api.js** (face recognition — models downloaded at install)
- **html5-qrcode** (camera barcode scan)

---

## 🙏 Skill Credits

| Skill | Creator | Repo |
|---|---|---|
| anti-slop | miqdadbadjuber | [github.com/miqdadbadjuber/anti-slop](https://github.com/miqdadbadjuber/anti-slop) |
| superpowers | obra | [github.com/obra/superpowers](https://github.com/obra/superpowers) |
| architecture-diagram-generator | Cocoon AI | [github.com/cocoon-ai/architecture-diagram-generator](https://github.com/cocoon-ai/architecture-diagram-generator) |
| hallmark | Nutlope | [github.com/Nutlope/hallmark](https://github.com/Nutlope/hallmark) |
| frontend-design | Anthropic | [github.com/anthropics/claude-code](https://github.com/anthropics/claude-code) |
| security-audit | Cloudflare | [github.com/cloudflare/security-audit](https://github.com/cloudflare/security-audit) |
| humanizer | blader | [github.com/blader/humanizer](https://github.com/blader/humanizer) |

Attribution for 4 skills (hallmark, frontend-design, security-audit, humanizer) follows the installation notes; not verified from the skill files.

---

## 📄 License

MIT — (no LICENSE file in this repo).
