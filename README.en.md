# Toko Kita 🏪

> Versi Bahasa Indonesia: [README.md](README.md)

A complete ERP + cashier for Indonesian MSMEs — **lightweight, no server,
free**. A simple Odoo alternative, built with React + Vite + Tailwind +
**shadcn/ui**.

![UI](https://img.shields.io/badge/UI-dark%20premium-F97316) ![bundle](https://img.shields.io/badge/bundle--gzip%20~200KB-16A34A) ![license](https://img.shields.io/badge/license-MIT-black)

> 🎨 **New design**: dark premium — black #111, 20px card radius, orange
> accent, green badges, Sora + Plus Jakarta Sans fonts, all minimalist
> Lucide icons (no emoji).

## ✨ Features

**Sales**
- 🛒 **Cashier (POS)** — catalog + fast search (the search box matches name, code, barcode, and SKU — case-insensitive, not just name), cart, **automatic per-product discounts**, **VAT rate configurable** (default 11%, decimals allowed, in Settings) + on/off toggle, **flexible split payment** across multiple methods (up to 4 rows, live remainder, change from cash tendered), **4 payment methods** (Cash / QRIS / Transfer / Debit), **change calculation**, compact receipt after payment — printable neatly at 80mm wide (when printing, only the receipt comes out, not the whole page) — plus a **Session Closing Receipt** when closing a session (opening cash, cash, non-cash, total, returns, expected cash, closing cash, difference, transaction count + a Print button), **real-time low/out-of-stock toast warnings**, **cashier sessions** (open/close, cash difference), **camera barcode scanning** in search — a scan matches a product's barcode / code / SKU, coupons / loyalty points / gift cards, **pay later**, **held orders**, returns (back to the item's original rack), **pick the source rack per cart line** (products with > 1 rack; default Automatic/FIFO, shortfall is taken from other racks and the split shows on the receipt; empty racks can't be picked; single-rack products have no picker). Limit: a physical thermal printer has not been tested (the printed PDF is a proxy); direct thermal printing (ESC/POS) does not exist yet
- 🧾 **Full sales flow** — Quotation → Sales Order → Delivery → Invoice → Payment, receivables tracked, **CRM** customer pipeline
- 📦 **Inventory** — real-time stock, **low-stock panel on the Dashboard**, set product discounts, products have a **photo, barcode, SKU, category, description, and unit** (default `pcs`; photo PNG/JPG/WebP/SVG up to 2 MB, auto-shrunk to < ~200 KB; search also matches barcode/SKU/category/description), **stock per rack** (each product can be split across several racks, e.g. Rack A: 10 · Rack B: 2 — the total is still the global stock; sales consume the first rack that still has stock, incoming goods/returns go to the first rack, opname adjusts the racks; the rack total must equal the stock when saving, with a "Match to stock" button; when the rack total ≠ stock a drift warning appears on the product row), **Stock Log** (in/out/sale/return/opname/transfer, actor + old → new stock, filters + CSV download; filters apply only when the **Apply** button is pressed — typing or picking in the form does not filter live), **stock opname** (the counted quantity can go to the **global stock** without a zone or to a **specific rack** — the counted quantity becomes that rack's quantity and the global stock is recalculated from the rack total; a **new rack** can be created right from opname; products without racks automatically go to global stock; the Stock Log records the target, e.g. "Opname Rak B: 4"). Older products keep working: no photo falls back to an emoji, no SKU falls back to the product id, no racks fall back to a single "Rak Utama" rack holding the whole stock. Racks sync to Google Sheets as JSON in the `racks` column (needs a Web App redeploy by paduka to go live).
- 🎁 **Production & Bundles** — combine products into one bundle (e.g. Coffee+Tea Hampers); components **leave stock automatically**; bundles appear in the Cashier right away

**Purchasing & Relations**
- 📥 **Purchasing** — RFQ → **numbered PO** → receive goods → vendor bill → pay, **stock enters automatically**, purchase history
- 🏢 **Suppliers** — supplier list + contacts + main goods
- 👥 **Customers** — compact CRM

**Finance & HR**
- 💸 **Expenses** — categories + totals
- 📊 **Reports** — income vs expenses, cash profit, receivables, best-selling products (charts), daily attendance; **daily/weekly summaries (turnover, gross profit, transaction count) on the Dashboard**
- 🧮 **Double-entry accounting** — automatic journals for sales, purchases, and returns; detailed **Audit Trail** (who changed what, before → after)
- 🧑‍💼 **Employees** — employee accounts with **username + PIN** login
- 📅 **Face + GPS attendance** — per-employee login, clock in/out with **face verification** (face-api.js, threshold 0.25; only the 128-number descriptor is stored, never the raw photo) + **GPS location**: recorded inside/outside the office radius (coordinates + radius set by admin), history with thumbnails + Google Maps links; **"Needs verification"** queue with admin Approve/Reject; a failed check-out does not damage the valid check-in record. The camera button now attaches the stream after the video element mounts (fixed 2026-11-30; tested headless with a fake camera — video runs at 640×480 and "Take photo" shows a preview). Limits: verification is 100% client-side, the real camera has not been tested, all employees must re-register their faces, the store location must be set
- 📅 **Leave** — leave requests with quotas; **payslips** and employee **claims**

**Other**
- ⚙️ **Settings** — store name, **a changeable store logo** (Store card: PNG/JPG/WebP/SVG up to 2 MB, auto-shrunk to max 512px + WebP, target < 200 KB; shown in the online-store header, admin sidebar, mobile drawer, and favicon; deleting it restores the "tk" tile; not synced to Sheets/GAS, not used on receipts yet, stored per device), VAT, shift start time, **attendance location & radius**, **backup & restore data (JSON)**, reset
- 📱 **Fully responsive** — desktop, tablet, phone (floating bottom nav like a native app)
- 🌙 **Dark mode** — dark theme across the app, white sidebar, original drawer + mobile bottom nav
- ⌨️ **Command palette** — press Ctrl+K to search menus, products, and employees; search pill with a fixed width; a **Scan Barcode** button next to the search box — a scan matches barcode / code / SKU exactly, then opens Inventory when the role is allowed to view it, or adds the product to the Cashier cart when it is not (product not found → toast, palette stays open so you can try again). Limit: live camera on a real phone has not been tested yet (only image decoding in headless)
- 🛍️ **Online store** — customer catalog, cart, checkout (see the Online Store section below)
- 💾 **No server** — data stays local on the device (localStorage)

---

## 🏪 Business Modes

One app, four ways to sell. Pick one in **Settings → Business Mode** — clicking a mode only stages it (a "not saved yet" badge); press **Save choice** for the new mode to apply and the menus to change. Until saved, menus and features keep following the old mode; **Cancel** discards the choice. Per-mode parameters (e.g. the Retail wholesale minimum, Printing area limits) are staged along with it. The **Tables**/**Kitchen** menus (Cafe only) and **Rentals** (Rental only) appear only in their mode — for admins and employees alike, in the sidebar and in Ctrl+K.

| Mode | What changes |
|---|---|
| **Retail** (default) | A regular store. Automatic wholesale: buying ≥ 10 gets the wholesale price per line. |
| **Cafe/Restaurant** | The **Tables** + **Kitchen** menus appear in the sidebar. Manage the table list (default Tables 1–10) + a self-order link per table (can be printed as a QR code). The Kitchen queue ("Ready to serve" → "Done"). In the Cashier: pick a table, an "Incoming Orders" tab, and the receipt shows the table name. In the online store: customers open a `?meja=...` link → an "Order for Table X" banner, courier locked to "pick up in store". |
| **Printing** | Products can have Length × Width (meters) in Inventory; product prices are read per m²; in the Cashier the area is calculated automatically (e.g. 3 × 1.5 m = 4.5 m²) and the receipt shows the dimension details. |
| **Rental** | Products can have a daily rental rate + deposit in Inventory (Rental mode only). In the Cashier: rent, don't sell — pick a duration (days), the return date is calculated automatically, total = rental fee + VAT + deposit; the receipt shows the rental details. The **Rentals** page: a list of active rentals, a Return button (deposit back; if late, a fine = daily rate × late days, deducted from the deposit). Deposits are recorded to the Advances Received account 1400 (not income). Stock decreases when rented and returns when given back. |

Note: renting via the online store is not available yet — the online store still sells as usual.

---

## 🛒 Marketplace Reservations

The **Marketplace Reservations** page (Sales menu, all business modes) — separate from the Cashier, but on the same shared stock database. For marketplace orders whose money arrives later (after the customer receives the goods):

| Step | What happens |
|---|---|
| Create reservation | Pick a marketplace, order number, customer, items + qty + price. Items are picked through a **Search products…** field (type a name/SKU — the list narrows to matches, with price and stock; out-of-stock products cannot be picked). **Stock decreases immediately** when the reservation is created (a `reservation` move in the Stock Log). Requested qty may not exceed stock. |
| Shipped (optional) | Mark the goods as in transit. |
| Received | Confirm the customer received the goods — **revenue is recorded at that point**: gross to Sales Revenue 4100, fee to Marketplace Admin Fee 5210, money received to Marketplace Balance 1120. COGS is posted to 5100/1300 when purchase-cost data exists (same as a POS sale). |
| Cancelled | Stock returns to the warehouse (a `return` move). A reservation that is already Received cannot be cancelled. |

- **Any marketplace**: presets for Shopee, Tokopedia, TikTok Shop, Lazada — add/edit/delete your own from Manage marketplaces (name + fee). A marketplace still referenced by reservations cannot be deleted (deactivate it instead).
- **Fee per marketplace**: percent and/or fixed amount, editable. Used as the default when confirming Received, and still editable there.
- **Money received can be entered manually**: the confirmation dialog shows the gross, the computed fee, and a Money received field pre-filled with (gross − fee) but editable to match what actually arrived. The difference is posted to Operational Expenses 5200 (received less — other marketplace deductions) or Service Revenue 4200 (received more), so the journal always balances. The journal uses the entered numbers.
- **Balance per marketplace**: cards at the top of the page show the balance (total money received still held by the marketplace) and revenue per marketplace.

---

## 🛍️ Online Store

The customer-facing store at `/belanja` — catalog, cart, checkout, "Frequently bought together", coupons, and table self-order (Cafe/Restaurant mode).

Marketplace-style product cards: a dominant photo (Drive photo preferred over the local data URL; no photo falls back to a soft gradient + big emoji), a discount % badge (only when discount > 0), a large effective price + struck-through base price, a stock indicator ("Low stock" at or below minimum stock, "N <unit> left"), a category chip, "Sold N" (only when there are real sales), and a clear Add to Cart button; clicking a card opens Quick View (a wide dialog with a "Preview Produk • Kategori" top bar, a single photo with hover zoom on desktop / tap zoom on mobile, a price box, a Description section, a quantity stepper + Subtotal, "+ Keranjang" and "Beli Sekarang" buttons — the latter opens the cart directly; no photo gallery, ratings, reviews, or variants — the data does not exist). Since 2026-12-07: the Description section shows a real per-product description (products previously had no description at all, so only the same generic cashier note showed on every product; the 6 built-in products now have a short Indonesian description and older saved products get the same description when loaded), the action row (stepper + Subtotal + both buttons) is pinned to the bottom of the dialog so it is always visible on phones without scrolling inside the sheet; since 2026-12-07 (tidy-up) the phone photo uses a 16/10 ratio (desktop stays square) so the price box is fully visible when the sheet opens instead of being covered by the action row, and the visitor's cart is saved in localStorage (`tk_cart_v1`) and restored when the page is reloaded — previously the cart was lost after a reload; a restored cart is reconciled against current prices and stock, and items whose product no longer exists are dropped. The **Best Sellers** section is computed from real transactions (total quantity sold per product) — it does not appear at all when there are no transactions. What is **not there** (honestly, because the data does not exist): ratings/stars, reviews, store location, and flash sales. Since 2026-12-09 (phone-tester findings fix): the built-in catalog is now 12 products — 6 groceries + 6 toys (30cm Teddy Bear, 1:32 Diecast Car, 100 pcs Wooden Blocks, Wooden Animal Puzzle, 25cm Bunny Plush, Dancing Robot Toy) — stores saved before this get the 6 toys when loaded; all 12 products have a real photo in `public/products/` (a Drive photo still wins when present); dark mode follows the system preference when no choice has been saved (an explicit choice still wins, applied before React loads so there is no flash); an ID/EN language switcher in the store header (product descriptions switch to English when EN; no Arabic, per paduka's 2026-12-09 decision); the Sort menu closes when the page scrolls; filter chips use short labels on phones so all three fit; product cards use a 4:3 ratio on phones and the hero is tightened (the "View Products" button and the payment-info line only show from sm up) so the first row's Add to Cart button is fully visible without scrolling on a phone. Verified 11/11 headless checks (390×844, 360px): system dark mode, explicit choice, 12 photos loaded, toy search, chips, sort menu, cart persistence, language cycle ID/EN, Quick View.

Rebuilt with **shadcn/ui** components: product cards (Card), discount/stock badges (Badge), all buttons (Button), the cart as a **Sheet** sliding in from the right, and a shadcn checkout form (Input, Label, Textarea, Select). The logic is unchanged: effective price + struck-through base price, cross-sell, coupons, and the table parameter all work the same. Dark-mode fix: product names used to be invisible because cards used hardcoded white — they now use theme tokens and read in both modes.

---

## 🚀 Installation A — Vercel (recommended)

1. Import this repo at [vercel.com/new](https://vercel.com/new)
2. Framework is auto-detected: **Vite** · no env vars needed at all if you use the default Local backend. If you use Supabase/MySQL, fill in env vars in the dashboard — see [Deploy](#-deploy-to-vercel).
3. **Deploy** → the URL goes live right away

Security headers (CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy — `camera=(self)` because barcode scanning & face attendance use the camera) are set in `vercel.json`.

**Run locally:**
```bash
git clone https://github.com/Hunters-z/Toko-Kita
cd Toko-Kita
npm install
npm run dev          # http://localhost:5173
npm run build        # production build to dist/
```

**Live deployment:** an example live deployment: https://toko-kita-5bq2nxz6p-me-f9d7.vercel.app

**Face-api models (face attendance):** the face-recognition models (~7 MB, 7 files in `public/models/`) are deliberately not in the repo — the binary shard files are git-ignored. A fresh clone gets them automatically via `npm install` (postinstall runs `scripts/copy-face-models.mjs`, copying the models from the `@vladmandic/face-api` npm package). If the models are missing, run it manually: `node scripts/copy-face-models.mjs`. Without these models, face enrollment and verification do not work.

---

## 📊 Installation B — Google Apps Script (alternative, 1 Google project)

For when you **don't want to deploy anything** and want your data in your
own Google Sheets. One Google project = database + backend + API. All free.

### Step by step

**1. Create the database spreadsheet**
- Open 👉 [sheets.new](https://sheets.new)
- Name it: **Toko Kita DB**

**2. Open the Apps Script editor**
- Menu **Extensions → Apps Script**
- Delete all the contents of the `Code.gs` that appears
- Open [`google-apps-script/Code.gs`](google-apps-script/Code.gs) in this repo → **copy all of it** → paste into the editor
- Save (Ctrl+S), name the project: **Toko Kita API**

**3. Deploy as a Web App**
- Button **Deploy → New deployment**
- Click the gear icon → choose type **Web app**
- Fill in:
  - **Description**: `Toko Kita API v1`
  - **Execute as**: **Me** (your Google account)
  - **Who has access**: **Anyone**
- Click **Deploy** → **Authorize access** → pick your account → *Advanced → Go to Toko Kita API (unsafe)* → **Allow**
- **Copy the Web App URL** that appears. It looks like:
  ```
  https://script.google.com/macros/s/AKfycb..../exec
  ```

**4. Done — ready to use**

Open that URL in a browser with an extra parameter:

| Command | Function |
|---|---|
| `<URL>?action=ping` | Check the backend is alive |
| `<URL>?action=all` | Fetch **all** data (JSON) |
| `<URL>?action=produk` | Fetch one table (produk/transaksi/pelanggan/invoice/pegawai/absen/pemasok/pengeluaran/pembelian) |
| `POST <URL>` body `{"table":"transaksi","row":{...}}` | Add one row |

**5. Sheets are created automatically**

On first access, Apps Script creates 79 sheets with ready headers. Main sheets:

`Produk` · `Transaksi` · `Pelanggan` · `Invoice` · `Pegawai` · `Absen` · `Pemasok` · `Pengeluaran` · `Pembelian` · `Izin` · `Gaji` · `Website` · `Opname` · `Wajah` (face descriptors) · `Penjualan` · `Jurnal` · `Audit` · …

The full list of 79 sheets is in [`gas-build/SKEMA-SHEETS.md`](gas-build/SKEMA-SHEETS.md).

You can **add/edit rows directly in Google Sheets** — the API reads the latest data.

### Using it together with the React app

In the Toko Kita app (Vercel mode), open **Settings → Google Sheets Sync** and paste the `/exec` URL above.
Then **connect with the GAS admin PIN** (the PIN field on the same card, "Connect" button) — since the 29 Nov 2026 security fix, sync **requires login**: without an admin session token, the server refuses to pull/push data. Sessions last 12 hours; if one expires, reconnect (local data is unchanged when sync is refused).
**IMPORTANT — deploy together:** after updating `Code.gs`, redeploy the Web App (Deploy → Manage deployments → ✏️ → New version) **at the same time** as the new React app. The old GAS deployment rejects sync from the new app, and the old app (no token) is rejected by the new GAS deployment.

**Product photos via Google Drive (photo sync):** when a product is saved in Inventory and GAS is connected (URL + admin session token), a new photo is uploaded to Drive via the `doPost` `upload` action (`uploadFotoGas` in `src/lib/gas-adapter.js`) and its direct image URL is stored in the `p.photoUrl` column — a short URL that syncs with Sheets, while the local data URL (`p.photo`, ~200 KB) never enters Sheets (one cell holds at most 50,000 characters) and stays saved as a fallback. Display uses `p.photoUrl` first, then `p.photo` (`productPhotoSrc` in `src/lib/productPhoto.js`). **Requirement:** the new `Code.gs` MUST be redeployed as a Web App together with the new React app — the old GAS deployment has no `upload` action. Photo files on Drive are shared as "anyone with the link can view" so images load without a Google login (product photos only; attendance selfies & receipts stay private). When GAS is not connected, the photo stays stored locally and the app shows a "Photo saved locally only" toast warning. **Honest limit:** the real Drive upload has not been tested live (mock only); a failed upload never blocks saving the product.

For now you can also use the Sheet as a data source for:
- **Looker Studio** (Google's free dashboard) → Data source: the `?action=all` URL — **no longer possible without a token since 29 Nov 2026** (needs `?action=all&token=<admin session token>`, token expires after 12 hours; for a permanent dashboard, use the Sheets connector directly, not this URL)
- **Google Form** for quick input from your phone (Form → Responses → the same Spreadsheet)
- **Other add-ons / scripts** that call the same API (must send the admin token, see `gas-build/API-SERVER.md` §1)

### Honest parity gaps

The Google Apps Script version is not yet equal to the React app. **Not** built in GAS yet:
- **Configurable VAT %** — GAS still has VAT 11% hardcoded.
- **Flexible split payment** — GAS still has the 2-method split (method 2 always takes the remainder).
- **Rental mode** — not in GAS at all.
- **Marketplace Reservations** — not in GAS at all (needs new sheets: reservations + marketplaces).

To reach parity, these need a separate build followed by a Web App redeploy.

### Tips & notes
- **Update the code**: after changing `Code.gs`, redeploy via **Deploy → Manage deployments → ✏️ → New version**. The URL stays the same.
- **Don't share the public URL** if the data is sensitive — "Anyone" access means anyone with the URL can open the Web App page. Since 29 Nov 2026, the URL alone is **not enough** to read/write data: `?action=all`, `?action=<sheet>`, and `doPost` need an admin session token (obtained via PIN login in the app / Login page). Only `?action=ping` (connection test) stays open without a token. For internal use, change access to **Me** and use it with Google login.
- Apps Script free quota: ~20,000 requests/day — more than enough for a small store.
- Want a mode that is **fully spreadsheet, without React**? Just use the `Produk` + `Transaksi` sheets and make an input form via **Data → Create a form**.

---

## 💾 Data backends

This app is **local-first**: data lives on the device (`localStorage`) and
the app works fully without internet. Remote backends are only a
background sync place between devices — not the main database.

| Backend | Good for | How to pick |
|---|---|---|
| **Local** (default) | One device, no setup | Nothing needed |
| **Supabase** | Multi-device, no server to manage | Settings → Data backend, fill in your Supabase project URL + anon key. The in-app guide walks through it: create a project → run `supabase/schema.sql` in the SQL Editor (Copy SQL button) → run policy block A → paste the URL + anon key → Test Connection. Test Connection failures are translated into Indonesian with fix steps. The connection test checks read + write (a temporary test row that is deleted right away) so silent RLS denials are caught too. New features/collections sync automatically (one `toko_kita_kv` row) — no extra tables or SQL needed. |
| **MySQL** | Data on your own server/MySQL | Settings → Data backend, fill in the thin-server `server/` API URL + API key |

Full details — architecture, env vars, table schemas, merge/conflict
rules, security, and limits — in [`docs/data-layer.md`](docs/data-layer.md).

Note: Google Sheets sync (Installation B) is a **separate** feature, not
one of the backends above.

---

## 🌐 Deploy to Vercel

1. Import this repo at [vercel.com/new](https://vercel.com/new).
2. **Framework Preset**: **Vite** (usually auto-detected).
3. **Build Command**: leave the default (`npm run build`) — the build script just runs Vite.
4. **Output Directory**: `dist` (Vite default).
5. **Environment Variables** — in the Vercel dashboard (Settings →
   Environment Variables), fill in only what you use:

   | Variable | When to fill it in |
   |---|---|
   | `VITE_DB_ADAPTER` | If the starting backend is not Local (`supabase` / `mysql`) |
   | `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` | If the starting backend is Supabase |
   | `VITE_MYSQL_API_URL` | If the starting backend is MySQL (thin-server `server/` URL) |

   The Local backend needs no env vars at all. Env vars are only the
   **starting** values: credentials filled in Settings override the env,
   and new env values only take effect after a **redeploy** (Vite env is
   frozen at build time).
6. **Deploy** → the URL goes live right away. SPA routing is handled by
   `vercel.json` (all paths go to `/index.html`).

---

## 🖥️ Self-host

### Static hosting (the app alone)

```bash
npm run build        # build output to dist/
npx serve dist       # serve at http://localhost:3000
```

With nginx, point the root at `dist/` and fall back all non-file paths
to `index.html` (React Router):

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

### Thin MySQL server (only if you use the MySQL backend)

The thin server in `server/` (Node stdlib `http` + `mysql2`) only stores
and returns the whole DB as one JSON document — no business logic. To run
it:

```bash
cd server
npm install
# fill in env (MySQL connection + API key) — see server/README.md
node index.js
```

Run it as a service that stays alive (e.g. `systemd` or `pm2`) and
behind HTTPS. For MySQL itself: create a database + dedicated user,
then create the `kv_store` table using the schema in `server/README.md`.
Full details (server env, endpoints, schema) are in `server/README.md`
and [`docs/data-layer.md`](docs/data-layer.md).

---

## 🔒 Privacy
- **Vercel mode**: data stays on the device (localStorage), never sent anywhere.
- **Apps Script mode**: data stays in your own Google Sheets, in your Google account.
- **Supabase/MySQL mode**: data syncs to a backend of your own choosing (your Supabase project / your MySQL server). The Supabase anon key and MySQL API key are visible in the browser — the real protection is RLS (Supabase) and API key checks + CORS + HTTPS on the server (MySQL). Details in [`docs/data-layer.md`](docs/data-layer.md#6-keamanan--baca-sebelum-memakai-backend-jarak-jauh).

---

## 🗺️ Roadmap
- [x] POS + configurable VAT % + flexible split payment + change
- [x] Purchasing (RFQ → numbered PO → receive → vendor bill) & product bundles
- [x] Per-product discounts
- [x] Face + GPS attendance (face-api.js, threshold 0.25) + verification queue Approve/Reject
- [x] JSON backup/restore
- [x] **shadcn/ui dark premium UI + minimalist Lucide icons**
- [x] **Attendance v2: per-employee login (username+PIN), face verification, GPS radius check, photo history + Google Maps**
- [x] **Separate Admin vs Employee login pages**
- [x] **Role Access: Cashier role gets POS/Cashier, non-cashier Employees get Attendance, Leave, Payslip, Profile**
- [ ] Leave approval & automatic PDF payslips — Q4 roadmap
- [x] **Odoo-style Modular Extensions: Finance, Sales CRM, Website Builder, Supply Chain, HR, Marketing**
- [x] **Apps Script dashboard (index.html) with role-based access: Admin / Cashier / Employee**
- [x] **Google Sheets (Apps Script) extended: Finance, Sales, SCM, Marketing**
- [x] **Hallmark Design System audit (Anti-AI-Slop): floor rules applied (CSS tokens, focus-visible, reduced-motion, overflow-x:clip)**
- [x] **Apps Script web pages (dashboard `?page=ui`)**
- [x] Low-stock notifications (Dashboard + POS toast)
- [x] Daily/weekly summaries on the Dashboard
- [x] Double-entry accounting + detailed Audit Trail
- [x] Stock Log (in/out/sale/return/opname/transfer)
- [x] Business Modes: Retail, Cafe/Restaurant, Printing, Rental
- [x] Marketplace Reservations (2026-12-09): admin page separate from the Cashier (Sales menu, all modes) — stock decreases when a reservation is created, revenue is recorded when confirmed Received (gross 4100, fee 5210, money received 1120, COGS 5100/1300 when purchase-cost data exists); any marketplace + custom ones (presets Shopee, Tokopedia, TikTok Shop, Lazada), per-marketplace fee (percent/fixed, editable), money received can be entered manually (difference to 5200/4200 so the journal stays balanced); cancelling returns the stock; verified 41/41 headless checks (desktop + 390×844) — not pushed, not machine-audited yet
- [x] Online store rebuilt with shadcn
- [x] Marketplace-style online-store product cards + Best Sellers section from real transactions (no ratings/reviews/store location/flash sale — the data does not exist)
- [x] Online store (2026-12-07): real per-product descriptions (6 built-in products + backfill for older saved products on load), Quick View action row pinned to the bottom of the dialog, cart saved in localStorage and restored after reload — fixes for phone-tester findings #1/#2/#4, verified in headless Chrome (360×780, 375×667 at 1.3× text, 820×1180); tidy-up 2026-12-07: phone photo 16/10 ratio (desktop stays square) so the price box is fully visible when the sheet opens; not pushed yet
- [x] Online store (2026-12-09): built-in catalog of 12 products (6 groceries + 6 toys, backfilled on load), real photos for all 12 products in `public/products/`, dark mode follows the system preference when no choice has been saved, ID/EN language switcher, Sort menu closes on scroll, short filter-chip labels on phones, 4:3 cards + tightened hero on phones — fixes for phone-tester findings #3/#6/#9/#11/#12/#13/#15/#16/#17/#21 (no Arabic, per paduka's 2026-12-09 decision), verified 11/11 headless checks (390×844, 360px)
- [x] Product photos (photo/barcode/SKU/category/description/unit) + photo sync to Google Drive via `photoUrl` (real Drive upload not tested live yet, mock only)
- [x] Changeable store logo (Settings → Store card)
- [x] Neat 80mm receipt printing (@media print, only the receipt prints) + Session Closing Receipt (physical thermal printer not tested)
- [x] Business Mode locked behind Save choice (clicking only stages it, Cancel discards the choice)
- [x] Two-way Google Sheets sync from the UI (in the UI, not yet tested on a real deployment)
- [ ] Thermal receipt printing (ESC/POS)
- [ ] Multi-outlet & multi-cashier
- [x] Supabase/MySQL adapters — background sync between devices (see `docs/data-layer.md`; tested against a local mock, not yet against the real services)

---

## 🧱 Tech stack
React 18 · Vite · Tailwind CSS · **shadcn/ui (Radix)** · Recharts · Lucide Icons · face-api.js · html5-qrcode · localStorage (+ optional Supabase / MySQL, background sync) / Google Sheets · Google Apps Script

## 🙏 Skill Credits
The following skills were used by the agent while developing and fixing this project — not by the app at runtime (the Toko-Kita app itself uses no skills). Their creators are credited as a mark of respect — thank you to them.

| Skill | Creator | Used for |
|---|---|---|
| hallmark | Nutlope — [github.com/Nutlope/hallmark](https://github.com/Nutlope/hallmark) | Standardizing the UI to shadcn (stage 2): anti-slop design guidance |
| frontend-design | Anthropic — [github.com/anthropics/skills](https://github.com/anthropics/skills) | Standardizing the UI to shadcn (stage 2): frontend visual direction |
| anti-slop | miqdadbadjuber — [github.com/miqdadbadjuber/anti-slop](https://github.com/miqdadbadjuber/anti-slop) | Standardizing the UI to shadcn (stage 2): filter for generic AI design/text |
| security-audit | Cloudflare — [github.com/cloudflare/security-audit-skill](https://github.com/cloudflare/security-audit-skill) | Security audit of the codebase (stage 3) |
| humanizer | blader — [github.com/blader/humanizer](https://github.com/blader/humanizer) | Rewriting UI text (stage 4) |
| architecture-diagram-generator | cocoon-ai — [github.com/cocoon-ai/architecture-diagram-generator](https://github.com/cocoon-ai/architecture-diagram-generator) | Architecture diagram (stage 5) |
| superpowers | obra — [github.com/obra/superpowers](https://github.com/obra/superpowers) | Development workflow (plans, TDD, debugging, verification) |

## 📄 License
MIT — free to use, modify, and resell. Contributions welcome.
