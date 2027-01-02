# Toko-Kita 🏪

> Versi Bahasa Indonesia: [README.md](README.md)

A complete ERP + cashier app for Indonesian small businesses — **lightweight, no server, free**. A simple Odoo alternative, built with React + Vite + Tailwind + **shadcn/ui**.

![license](https://img.shields.io/badge/license-MIT-black)

> 🎨 **Design**: light blue theme (`toko-kita-blue`) — slate neutrals, one primary blue `#2563EB`, Sora + Plus Jakarta Sans fonts (weights 400–600), tabular figures, Lucide icons at one main size; dark mode is available as a variant. Statuses render as small thin-framed mono stamps. Emoji are only a fallback for products without a photo or whose photo fails to load.

## ✨ Features

> **2027-01-02 update** (details in the Indonesian README, which is canonical): staff roles **Crew** and **Warehouse** (own employee features + assigned-branch stock opname only, no Inventory/POS), **Warehouse Admin** (assigned-branch Inventory + opname only; Inventory is main Admin + Warehouse Admin only, Manager loses Inventory/Opname), **cafe/restaurant made-to-order products without stock** with per-portion cost snapshot (revenue/HPP/gross profit reporting net of returns and cancellations), **staff ID Cards** for every staff role (CR80, A4 cut sheet, random revocable barcode code only), **editable My Profile** with admin-created username read-only, tour v4 without a login-screen step, per-role server guards on cloud/MySQL, and **3-calendar-month retention for ALL history/transaction data with a Download/Data Archive Centre** (closed expired-month documents auto-deleted, open documents + master data survive however old, journal/AVCO/leave balances folded, deleted-month reports cannot be recreated — download the CSV first, not XLSX; downloads are sourced from the server database at download time, not the local cache — the client only sends category/range, offline fails with a retry and no fallback, pure local mode is labelled "this device's local database"; main Admin every category in Settings, non-admins including Managers only their own + their branch's opname under Leave; the attendance CSV holds only the latest record + numbers-only monthly recap, no photos, and the originating device's daily history is separate, labelled not-the-database). GAS parity for these is not claimed.

**Sales**
- 🛒 **Cashier (POS)** — catalog + fast search (the search box matches name, code, barcode, and SKU — case-insensitive, not just the name), cart, **automatic per-product discounts**, **VAT rate adjustable** (default rate 11%, decimals allowed, in Settings) + on/off toggle — note: VAT is off by default until the toggle is switched on, **flexible split payment** multi-method (max 4 rows, live remainder, change from cash handed over), **4 payment methods** (Cash / QRIS / Transfer / Debit), **change calculation**, compact receipt after payment — printable neatly at 80mm width (when printing, only the receipt comes out, not the whole page) — plus a **Session Closing Receipt** when closing a session (opening cash, cash, non-cash, total, returns, expected cash, closing cash, difference, transaction count + Print button), **real-time low-stock/out-of-stock toast warnings**, **cashier sessions** (open/close, cash difference; the cashier name when opening a session is filled in automatically from the logged-in account — employee → employee name, admin → 'Admin' — and can still be edited manually), **camera barcode scan** in search — scans match barcode / code / product SKU and variant SKU, **product variant picker** (variant products open a picker with each variant's price + stock, sold-out variants cannot be chosen; different variants become separate cart lines at the variant price and the sold variant's stock decreases — also for rentals and per-variant returns), **customer search in the cart** (type name/phone/email — 0812… and +62812… match the same — closest results first, up to 8 shown, ↑↓+Enter to pick, × back to Walk-in), coupons / loyalty points / gift cards via the **manual code fields in the cart** (Apply coupon button; no Coupon & Gift Card chip/panel and no list of active codes in the cashier, for admin or employee — codes are typed in manually from the customer; create/activate/deactivate/delete coupons+gift cards in the admin **Coupon & Gift Card** menu `/admin/kupon`, admin only), **pay later**, **hold order**, per-item returns with a condition choice: **Sellable** (back to the origin rack + sellable stock) or **Damaged/defective** (into separate **damaged stock** per product/variant/branch, shown in Inventory, never shown in the storefront/cashier and cannot be sold again; sellable COGS returns to Inventory 1300, damaged COGS goes to Damaged Goods Expense 5220) + a **Return Receipt** as physical proof (store, date, return no., original transaction, items+variants, qty, refund total, refund method, cashier, customer, cashier+customer signature lines; Print button after a return and reprint from Return History — also in the GAS Ringan cashier), **choose the origin rack in the cart** (products with > 1 rack; default Automatic/FIFO, shortages are taken from other racks and the split shows on the receipt; empty racks cannot be selected; single-rack products have no picker). Limits: a physical thermal printer has not been tested (the PDF printout is a proxy); direct thermal printing (ESC/POS) is not available yet
- 🧾 **Full sales flow** — Quotation → Sales Order → Delivery → Invoice → Payment, receivables tracked, **CRM** customer pipeline
- 📦 **Inventory** — real-time stock, **low-stock panel on the Dashboard**, set product discounts, products have **photo, barcode, SKU, category, description, and unit** (default `pcs`; photos PNG/JPG/WebP/SVG max 2 MB, auto-shrunk to < ~200 KB; search also matches barcode/SKU/category/description/variant name+SKU), **real product variants** (add/edit/remove size/colour variants in the Inventory form — each variant has its own name, SKU, selling price, buy price for COGS, and stock; total product stock = the sum of variant stock, the product list shows variant count + stock breakdown and price range; the product discount % still applies to variant prices; old products without variants work exactly as before), **stock per rack** (each product can be split across several racks, e.g. Rack A: 10 · Rack B: 2 — the total is still the global stock; sales reduce the first rack that still has stock (FIFO), incoming goods go to the first rack, returns go back to the rack of origin recorded at sale; stocktaking adjusts the rack; rack quantities must equal stock when saving, with a "Match to stock" button; if rack total ≠ stock a difference warning shows on the product row), **Stock Log** (in/out/sale/return/stocktake/transfer, actor + old → new stock, filter + CSV download; filters apply via the **Apply** button — typing/choosing in the form does not filter live), **stocktaking** (counted quantities can go into **global stock** without zoning or into a **specific rack** — the rack count becomes that rack's contents and global stock is recalculated from the racks; a **new rack** can be added straight from stocktaking; products without racks automatically go to global stock; the Stock Log records the target, e.g. "Stocktake Rack B: 4"). Old products keep working: no photo → emoji, no SKU → id used as SKU, no racks → one "Rak Utama" rack holding the whole stock. Supabase/MySQL sync carries racks and variants automatically because the whole DB is sent as one JSON.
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
- 🧑‍💼 **Employees** — employee accounts with **username + PIN** login through the **single-door portal `/portal`** (the admin username is **required** + admin PIN opens the admin menu `/admin`; the admin username can be changed in the Employees menu so it is not easy to guess, an empty username is never treated as admin, and changing it kills old sessions; an employee username opens the employee menu). After PIN login, the admin (in Settings) and employees (in My Settings) can register a **device fingerprint for portal login** (WebAuthn: the private key stays on the device, only the public key is stored, and the **server verifies the signature** before issuing a session token; local mode without cloud verifies on that device). The admin can reset employee/admin login fingerprints in the Employees menu.
- 📅 **Face + GPS attendance** — per-employee login, clock in/out with **face verification only** (fingerprint is only for portal login, not attendance) (face-api.js, threshold 0.25; only the 128-number descriptor is stored at face enrollment, not the raw photo — attendance selfies are still saved as photos for history/verification) + **GPS location**: recorded inside/outside the office radius (coordinates + radius set by admin; if the store location has not been set, the location check is skipped — attendance still works), history with thumbnails + OpenStreetMap links; **attendance in the database (cloud/MySQL) is only each employee's latest record + the numbers-only monthly recap, with no photos** (the full daily history + thumbnail selfies stay only on the device where the employee clocked in, separate and labelled **not the database**; selfie photos are dropped automatically after 30 days, while the attendance record itself is kept for the 3-month retention below; **attendance retention is 3 calendar months including the current month (Asia/Jakarta)** — e.g. January+February+March are kept, on 1 April the January data is deleted automatically, on 1 May February's; the oldest month's local history+photos, latest cloud record, and numbers-only monthly recap are pruned when the app opens/syncs and enforced by the cloud/MySQL server on push/pull so old clients cannot revive them. **There is no manual delete**; since the owner's option A every other history/transaction dataset follows the same system (see the Retention & Data Download item below; attendance records with leave status follow retention like any other record, and payslips are not stored data — an expired month's payslip can no longer be recalculated, so download the data/payslip before the deletion date). Before deletion, data can be downloaded via the **Download data absen** button on the Attendance/History page: **the source is the server database (cloud/MySQL) at download time, not the device's local cache** — the client only sends the category + a month range inside retention (an already-deleted month cannot be downloaded), and the server reads the database and builds the CSV per role: main Admin all/per employee, non-admins including Manager/employee/Crew/Warehouse/Warehouse Admin only their own; offline/server unreachable makes the download **fail with a retry, with no fallback** to the local cache; in pure local mode the source is **"this device's local database"** and is labelled as such. The result is a **CSV file only (not XLSX)**, tidy for Indonesian Excel (semicolon separator) containing what is actually in the database — each employee's latest record (date, employee, role, branch, clock-in/out times, status/lateness, overtime, location distance, note) + the numbers-only monthly recap — **without daily history and without selfies**; the originating device's daily history stays separate, labelled not-the-database, and is not part of the database download — selfie photos stay only on the originating device and are dropped automatically after 30 days, while the record is kept for the 3-month retention — and downloading does not delete data; and payslips for expired months can no longer be recomputed because they are calculated from attendance. Honest limits: the complete daily history exists only on the originating device and is not in the database, so an attendance download from any device contains the same thing — the latest record + numbers-only monthly recap from the server database at download time; a device that is never opened/synced keeps its local history until it is opened again; another device opening the app only sees each employee's latest attendance and never receives photos — the server prunes previously stored history/photos and refuses to restore them from old clients; employees only receive their own latest record from the server; the only other cloud attendance data is a **numbers-only monthly attendance recap** per employee (present/late/leave/overtime hours for the month, no photos and no daily dates, computed automatically from the originating device's local history and pruned by the server to those numeric fields only; employees only receive/push their own recap) so **payslips are correct from any device** — daily reports on another device still only show the latest attendance); a **"Needs verification"** queue with Approve/Reject by admin; a failed check-out does not damage the valid clock-in record. Limits: verification is 100% client-side (including the fingerprint signature — no server checks attestation yet; another device's fingerprint must be registered on that device), a real camera/phone fingerprint has not been tested, all employees must re-enroll their face; GPS on the Vercel production deployment is allowed by the `geolocation=(self)` Permissions-Policy in `vercel.json` — employees still have to allow location access when the browser asks, and real GPS on a phone has not been tested yet
- 🗄️ **Retention & Data Download (all history/transactions)** — only **3 calendar months including the current month (Asia/Jakarta)** are kept for every history/transaction category — Sales (POS, payments, returns, cashier sessions, POS receivables, online orders, held orders, abandoned carts, rentals, marketplace reservations, closed coupons/gift cards), CRM & Documents (leads/opportunities/activities, quotations, sales orders, deliveries, invoices, receivable follow-ups), Purchasing (POs, RFQs, receipts, vendor bills, supplier-price history), Finance & Stock (journal, expenses, bank statements/reconciliation, stock log, opname, depleted lots), Production (inactive BoMs, manufacturing/work orders), HR & Operations (attendance, leave, ended contracts, claims, shift schedules, recruitment, projects, timesheets, helpdesk, maintenance history, repairs), and Marketing & Audit (campaigns, campaign queue/clicks, audit log) (Jan+Feb+Mar kept; on 1 Apr closed January documents are deleted automatically, on 1 May February's). Only **closed** documents are deleted (paid/finished/cancelled/rejected/expired); **open documents are never deleted however old** (unpaid receivables/payables, unfinished orders/invoices, active coupons/gift cards with balance, running rentals, open cashier sessions, pending leave, approved-but-unpaid claims, etc.) and **master data is never deleted** (products, current stock, employees/accounts, customers, branches, settings, active coupons/gift cards, point balances). Pruning runs when the app opens/syncs and is enforced by the cloud/MySQL server on push/pull for every role with anti-revival tombstones, so old clients/backups cannot revive deleted data. Balances stay exact: expired journals are folded into one **opening-balance** entry (balance sheet unchanged), pruned purchase history is folded per product (AVCO exact; FIFO becomes a single average-price layer approximation), and used leave is folded — that fold is **not a copy of the detail**: expired-month detail is truly gone, there is no hidden copy, and reports/returns/payslips for a deleted month cannot be recreated. The **Download/Data Archive Centre** in Settings (main Admin: every store category + master snapshots; non-admins including Managers under Leave → **Download My Archive**: only their own leave/contracts/claims/payslip recap/schedules/timesheets + their branch's opname, attendance stays on the Attendance page; coupons/gift cards/point balances/journal/bank statements+reconciliation/campaign queue/audit log/employee master are main-Admin only) downloads **semicolon CSV for Indonesian Excel (BOM, decimal commas, anti-formula; not XLSX)** per category and still-available month/range. **The download source is the server database (cloud/MySQL) at download time, not the device's local cache** — the client only sends the category + month range, and the server reads the database and builds the CSV per role (main Admin every category; non-admins including Managers only their own + their branch's opname); offline/server unreachable makes the download **fail with a retry, with no fallback** to cached local data; in pure local mode the source is **"this device's local database"** and is labelled as such. The attendance category in the database contains only each employee's latest record + the numbers-only monthly recap without photos — the originating device's daily history is separate, labelled not-the-database, and is not part of the database download. The CSV carries summary + item detail for lined documents, with the oldest month, next deletion date, and the open-document exception stated. Downloading deletes nothing and already-deleted months are not offered (the attendance download is audit-logged without its contents). A pruned coupon/gift code may be created again (manual-delete markers still ban manually deleted codes). The downloaded audit log is the one stored in the server database at download time (a main-Admin category), like every other category — not a device cache. The separate GAS/Sheets version is not covered by this retention. Honest tax/bookkeeping limit: detailed evidence for expired-month transactions/invoices/journals leaves the app (balances folded, detail not) — the CSV archive downloaded before the deletion date is the only archive.
- 📅 **Leave** — leave requests with quotas; employee **payslips** in the classic blue format A (blue band with store name + period, colored Present/Late/Overtime/Leave summary with fine/overtime-pay notes, ruled breakdown, total bar) as a neat PDF, direct browser print, and a PNG image to share to the employee on WhatsApp — via the share sheet on phones, on desktop the image downloads and the employee WhatsApp chat opens for manual attachment) and **claims**

**Other**
- ⚙️ **Settings** — store name, **replaceable store logo** (Store card: PNG/JPG/WebP/SVG max 2 MB, auto-shrunk max 512px + WebP, target < 200 KB; shown in the online-store header, admin sidebar, mobile drawer, and favicon; remove → back to the "tk" tile in the online store — the admin sidebar fallback is a Store icon; not yet used on receipts, stored per device), VAT, shift start hour, **attendance location & radius**, **backup & restore data (JSON)**, reset
- 📱 **Fully responsive** — desktop, tablet, phone (floating bottom nav like a native app)
- 🌙 **Dark mode** — a dark blue/slate variant is available (dark background `#0C1221`, no purple accent); the sidebar follows the theme (dark in dark mode). Switching light/dark from a toggle button (storefront, admin & employee topbar/sidebar, employee My Settings) plays a **circular reveal**: the new theme spreads as a circle from the pressed button (View Transitions API, both directions; 0.7s on desktop, 0.5s on mobile with element color transitions and bar backdrop blur paused while the circle expands so it stays smooth on phone GPUs). With reduced motion (`prefers-reduced-motion`) or a browser without View Transitions support the theme switches instantly with no animation; the choice is still stored on the device (`tk_theme`) and follows the system preference when no choice is saved. The `/portal` login page follows the same theme (light: white page and fields; dark: dark page and fields, labels stay readable). Limits: some surfaces with arbitrary colors and canvas charts stay light.
- ⌨️ **Command palette** — press Ctrl+K to search menus, products, and employees; fixed-width search column; a **Scan Barcode** button next to the search box — scans match exactly barcode / code / SKU, then open Inventory if the role may see it, or add the product to the Cashier cart if not (product not found → toast, palette stays open to try again). Limits: live camera on a real phone has not been tested (only image decode in headless)
- 🛍️ **Online store** — catalog for buyers, cart, checkout (see the Online Store section below)
- ⌨️ **Form details** — focused fields glow blue (shared Input/Textarea ring, including the red `aria-invalid` state); per-field errors (red, `aria-invalid` + `aria-describedby`, shown after blur/submit, cleared live when fixed) in online-store checkout (name/WhatsApp/address), POS cash received (short of total/split), and the Inventory product form (name/selling price). Checkout WhatsApp numbers display grouped as `0812-3456-7890` but are stored as canonical `08…` digits, the same form the customer-portal server uses (`+628…` and `08…` are the same number, never silently rewritten to another form). Prices/amounts display with thousand separators (`1.000.000`, numeric keyboard) over raw-digit state in POS (cash received, split amounts, opening/closing cash) and Inventory (selling/buying/wholesale prices, variant prices, rental rate/deposit), so stored values are the full numbers. Place Order (checkout), Pay (POS), and save-product buttons cannot be double-clicked (ref guard + disabled + `aria-busy` + spinner) and show a green check only after the order/transaction/product is actually recorded — that is store recording, not payment-gateway verification. Portal/employee PINs deliberately have **no** eye toggle. Other admin forms do not all use this per-field validation yet.
- 🧭 **Role tours** — a short one-time introduction for **Admin**, **Employee**, and **Customer** (see the Role Tours section below)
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

Marketplace-style product cards: dominant photo (data URL stored in the store database; no photo or a photo that fails to load → flat neutral background + big emoji), discount % badge (only when discount > 0), large effective price + crossed-out base price, stock indicator ("Low stock" when ≤ min. stock, "N <unit> left"), category chip, "Sold N" (only when there are real sales), and a clear Cart button; clicking a card opens Quick View (wide dialog, top bar "Product Preview • Category", one photo with zoom on hover on desktop / tap on phone, price box, Description section, quantity stepper + Subtotal, "+ Cart" and "Buy Now" buttons that open the cart directly; variant products show a price range + variant count on the card, their button becomes "Choose variant", and Quick View contains a variant picker (price + stock per variant, sold-out variants disabled) — price, stock, cart, and checkout record the chosen variant, and variant stock decreases when the online order is marked Paid; no photo gallery, ratings, or reviews — that data does not exist). The Description section shows the real per-product description, the action row (stepper + Subtotal + both buttons) sticks to the bottom of the dialog so it is always visible without scrolling on phones, product photos on phones use a 16/10 ratio (desktop stays square) so the price box shows fully when the sheet opens, and the buyer cart is saved in localStorage (`tk_cart_v1`) and restored when the page reloads — restored carts adjust to the latest product prices/stock and drop items whose product no longer exists. The **Best Sellers** section is computed from real transactions (total qty sold per product) — it does not show at all when there are no transactions yet. What **does not exist** (honestly, because the data does not exist): ratings/stars, reviews, store location, and flash sales. A fresh install starts empty with no dummy data, and old seed dummy rows are cleaned automatically (exact seed id+name only, real data untouched). Dark mode follows the system preference when no choice is saved (a manual choice still wins, applied before React loads so there is no flash). ID/EN language switcher inside My Account (customer portal `/pelanggan`, at the bottom of the portal — not the header; English product descriptions when EN; no Arabic). The Sort menu closes when the page scrolls, the Sort control is an icon-only button to the right of the filter chips in a single row, the customer-portal login form appears first on phones, filter chips use short labels on phones, product cards on phones use a 4:3 ratio, and the hero is tightened on phones so the first-row Cart button shows fully without scrolling.

**Sliding promo banner (carousel):** a large banner at the very top (after the header, before the hero text, like the Blogger storefront) that auto-slides every 5 seconds, with dot indicators, touch swipe on phones, arrow buttons on desktop, pausing on touch/hover/focus, and honoring `prefers-reduced-motion`. Managed without code edits in admin **Website & Online Store → Banner promo geser** (sliding promo banner): add/remove banners (max 12), move them up/down, toggle each active/inactive; each banner has an image URL (https/http or an internal `/…` path), title, subtitle, button text, and destination link (https/http, or an internal link such as `#katalog`; external links open in a new tab with `rel="noopener"`). Banners are stored with the other website settings in the main DB (`tk_website_settings`), so they follow the active data backend (Local/Supabase/MySQL) through the same save path. With no active banner the store looks exactly as before (hero + the old text promo badge still work); old settings data without the banner field stays safe.

Rebuilt with **shadcn/ui** components: product cards (Card), discount/stock badges (Badge), all buttons (Button), cart as a **Sheet** sliding in from the right, and shadcn checkout forms (Input, Label, Textarea, Select). The logic is unchanged: effective price + crossed-out base price, cross-sell, coupons, and table parameters stay the same. Dark-mode note: product cards still use hardcoded colors (`bg-white` + `dark:`) — readable in both modes, but not shadcn theme tokens.

---

## 🧭 Role Tours

Three separate introduction tours by role, each showing only the menus that role actually sees:

- **Admin** (9 steps) — opening, **Toko Online**, **Kasir**, **Inventori**, **Stock Opname**, **Karyawan** (role assignment + ID Cards), **all data kept 3 months, downloadable** (retention for all history/transactions + the CSV Download/Data Archive Centre in Settings sourced from the server database at download time, not the local cache; offline fails with a retry and no fallback; pure local mode is labelled "this device's local database"; open documents + master data survive, attendance download stays on the Attendance page with the latest record + numbers-only monthly recap, no photos), **Pengaturan** (including Retention & Data Download) + login fingerprint, and a closing step. Replay from the **Pengaturan** menu → **Lihat tour lagi** ("View tour again").
- **Employee** (7–9 steps, depending on sub-role) — opening, filtered by sub-role: Kasir/Manager sees the **Kasir / POS** step, Crew/Warehouse/Warehouse Admin sees the **Stock Opname** step (locked to their own branch; Crew/Warehouse explicitly have no Inventory/POS, Warehouse Admin also sees **Inventori** for their branch without POS), every sub-role sees **Absen**/**Riwayat Absensi** (face+GPS + download of their own attendance data from the server database: latest record + numbers-only monthly recap, no photos, the originating device's daily history separate and labelled not-the-database, 3-calendar-month retention; offline fails with a retry and no cache fallback, pure local mode is labelled "this device's local database") and the personal **Slip Gaji**, **Izin / Cuti** (including **Download My Archive** from the server database: only their own + their branch's opname, Managers included; offline fails with no fallback, pure local mode labelled "this device's local database"), **Klaim**, **Profil Saya**, **ID Card Saya**, and **Pengaturan** (My Settings + login fingerprint) menus, then a closing step. The employee tour never points at admin menus/routes. Replay from **Profil Saya** → **Lihat tour lagi**.
- **Customer** (6 steps) — opening, storefront, **Keranjang** (cart), the **coupon** field at checkout, **Akun Saya** (My Account), and a closing step. Replay from **Akun Saya** → **Lihat tour lagi** (opens the tour on the storefront).

Shared behavior: a spotlight over the real menu/button label with the background darkened and blurred so real data behind it cannot be read; steps that touch on data (product card, coupon field, stocktake branch note) use a **labeled example surface** — not a real product, coupon code, or branch, and nothing is stored. Every step has **Lewati** (Skip — one press finishes the whole tour), **Kembali**/**Lanjut** (Back/Next), and a progress indicator; keyboard **Esc** (skip) and left/right arrows (back/next) work, clicks do not pass through to the UI behind the tour, and animation is off with reduced motion (`prefers-reduced-motion`). On short screens, the tour card's content scrolls inside the card while the **Lewati**/**Kembali**/**Lanjut** button row stays visible (pinned to the bottom of the card), so the buttons are never covered or require scrolling the page to reach. The tours are read-only: they change no data, ask for no PIN, turn on no camera/location/fingerprint, and have no telemetry. Each tour appears automatically **once per device + per role** (employees per sub-role); the marker is stored locally on this device only (`tk_tour_v4_*` keys, status + version only, no identity, never cloud-synced), so switching phone/browser or clearing app data can make a tour appear again — that is normal, and the **Lihat tour lagi** button is always available in each role's place.

---

## 🚀 Installation A — Vercel (recommended)

1. Import this repo at [vercel.com/new](https://vercel.com/new)
2. Framework is auto-detected: **Vite** · no env vars needed when using the Local backend (default). For Supabase/MySQL, fill in env vars in the dashboard — see the [Deploy](#-deploy-to-vercel) section.
3. **Deploy** → URL is live right away

Security headers are set in `vercel.json`: a strict CSP (`default-src 'self'`, scripts only from this site with no inline scripts, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`; https/data/blob images and https connections stay allowed because banners/hero can use external image URLs and a user's own MySQL backend can live on another https server), X-Frame-Options, X-Content-Type-Options, Referrer-Policy, and Permissions-Policy (`camera=(self)` because barcode scanning & face attendance use the camera, `geolocation=(self)` because attendance uses GPS, `publickey-credentials-get/create=(self)` for WebAuthn portal-login fingerprint; microphone, payment, USB, and motion sensors stay disabled).

**Run locally:**
```bash
git clone https://github.com/Hunters-z/Toko-Kita
cd Toko-Kita
npm install
npm run dev          # http://localhost:5173
npm run build        # production build to dist/
npm run lint         # ESLint (config in .eslintrc.cjs)
```

**Live deployment:** https://toko-kita-sooty.vercel.app

**face-api models (face attendance):** the face-recognition models (~7 MB, 7 files in `public/models/`) are intentionally not in the repo — binary shard files are git-ignored. A fresh clone gets them automatically via `npm install` (postinstall runs `scripts/copy-face-models.mjs`, copying models from the npm package `@vladmandic/face-api`). If the models are missing, run manually: `node scripts/copy-face-models.mjs`. Without these models, face enrollment and verification do not work.

---

## 📊 Installation B — Google Apps Script Ringan (alternative, 1 Google project)

For when you **don't want to deploy anything** and want the data in your own Google Sheets.
One Google project = database + backend + API. The GAS version in this repo is **Toko-Kita Ringan**
in the `gas/` folder (19 `.gs` files + 45 `.html` files + `appsscript.json`).

> 📘 **Full guide for GAS Ringan + Blogger storefront:** [docs/PANDUAN-GAS-BLOGGER.md](docs/PANDUAN-GAS-BLOGGER.md) (in Indonesian) — detailed clasp steps, deploying the Web App, and installing the store storefront on Blogger. The summary below is not a replacement for that guide.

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

### Google Sheets is GAS-only

The React app (Vercel mode) **does not connect to Google Sheets** — the
Sheets connection in React was removed (2026-12-20). Sheets is only the
database of this standalone GAS Ringan version, with its own Web App
pages. React app data stays local or syncs to Supabase/MySQL. Product
photos uploaded in React Inventory are stored as data URLs in the store
database and sync via Supabase; Google Drive is only used by the GAS
Apps Script version.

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
- **Product variants in the GAS/Blogger UI** — the GAS Inventory/Cashier/storefront pages and the Blogger storefront have no variant picker yet; variants are managed and sold from the React app.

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
| **Supabase automatic** | Multi-device, no server to manage | Vercel Environment Variables `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` (no `VITE_` prefix), redeploy; run `supabase/schema.sql` (SQL schema, deny-all RLS; the admin Settings "Salin SQL skema" button copies it) in the SQL Editor. Keys live only on the server — there is no key field in the app. |
| **Turso automatic** | Multi-device, SQLite cloud alternative | Create a database at turso.tech / `turso db create toko-kita`; Vercel Environment Variables `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` (no `VITE_`), redeploy. The kv table is created automatically. |
| **Firebase automatic** | Multi-device, Firestore alternative | Create a Firebase project + Firestore Database; set Firestore Rules to `allow read, write: if false;` (deny-all — the server uses a service account); Project settings → Service accounts → Generate new private key; Vercel Environment Variables `FIREBASE_PROJECT_ID` + `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY` (no `VITE_`, paste the private key as-is), redeploy. The collection is created automatically; large JSON is chunked past Firestore's 1 MiB document limit. The browser never talks to Firebase. |
| **MySQL** | Data on your own MySQL server | Run the thin `server/` (env `SESSION_SECRET` + MySQL credentials stay on that server), then enter **only the API URL** in Settings. Login is username + PIN. |

**All database keys are server-only (2026-12-20):** nothing in the
bundle/localStorage, nothing sent from the browser — site scanners find
no key. The browser only holds a 12-hour session token after a
server-verified PIN login; without it, only the public storefront
subset is served. Old keys that ever entered a browser must be rotated.
Supabase, Turso, and Firebase are fully equivalent (shared proxy core
`api/_cloud-core.js`): PIN login, customer portal, public subset,
employee push guard, login rate limit. MySQL follows the same pattern.

Full details — architecture, env vars, table schemas, merge/conflict rules,
security, and limits — are in [`docs/data-layer.md`](docs/data-layer.md).

**Exclusive rule: only one data backend runs at a time** (Local, Supabase,
Turso, Firebase, or MySQL). Google Sheets and Google Drive are only for the GAS Apps
Script version — the React app does not connect to Sheets and does not
upload photos to Drive (both removed from React on 2026-12-20). Product
photos are stored as data URLs in the store database and sync via
Supabase.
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
   | `VITE_DB_ADAPTER` | If the initial backend is not Local (`cloud` / `turso` / `firebase` / `mysql`) |
   | `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` | Supabase automatic — server-side, no `VITE_` |
   | `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` | Turso automatic — server-side, no `VITE_` |
   | `FIREBASE_PROJECT_ID` + `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY` | Firebase automatic — server-side, no `VITE_` |
   | `VITE_MYSQL_API_URL` | If the initial backend is MySQL (thin `server/` URL; a URL is not a secret) |

   The Local backend needs no env vars at all. Database keys are **never**
   entered in Settings/browser — only the server env above, effective
   after a **redeploy**.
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
# fill in env (MySQL connection + SESSION_SECRET, server-only) — see server/README.md
node index.js
```

Run it as a service that stays alive (e.g. `systemd` or `pm2`) and
behind HTTPS. For MySQL itself: create a database + dedicated user,
then create the `kv_store` table using the schema in `server/schema.sql`. Full
details (server env, endpoints, schema) are in `server/README.md` and
[`docs/data-layer.md`](docs/data-layer.md).

The browser logs in with username + PIN and holds a session token;
the MySQL password + `SESSION_SECRET` never leave the server.
`/api/health` publicly answers only `{ok:true}`.

---

## 🔒 Privacy
- **Vercel mode**: store data stays local on the device (localStorage) while the Local backend is used. Sora + Plus Jakarta Sans fonts are self-hosted (@fontsource, bundled). The browser still loads external images when banners/photos use outside URLs, and data is sent when a Supabase/MySQL backend is connected. The React app has no Google connection at all (Sheets/Drive are GAS-only, fonts self-hosted, attendance map links go to OpenStreetMap).
- **Apps Script mode**: data stays in your own Google Sheets, in your Google account.
- **Cloud/MySQL mode**: data syncs to your own chosen backend (Supabase/Turso/Firebase/your MySQL server). Database keys live only in server env — invisible to the browser and site scanners; the browser holds only a 12-hour PIN session token. Details in [`docs/data-layer.md`](docs/data-layer.md#6-keamanan--baca-sebelum-memakai-backend-jarak-jauh).

---

## 🔐 Current security

- **Server-side GAS auth** — admin PIN login yields a session token (SHA-256+salt, valid 12 hours) with a throttle of 5 failures / 5 minutes. Sheet data via `action=all`/table name and data writes require an admin token; open without a token are `?action=ping`, the Web App HTML pages (including login/storefront), the `doPost` `login` action (throttled), and — when the Blogger snippet is installed — the three public storefront actions (`store`, `validate-coupon`, `store-checkout`). The admin PIN hash is stored as a ScriptProperty, but employee rows are returned whole to an admin session during sync, so **employee PIN hashes are sent to the admin session** (not to the public). `replace`/`append` sync does not write a server audit log — `tk_audit_log` is not proof that sync was recorded.
- **Customer portal** — the portal PIN is the last 4 digits of the phone number, with a login throttle of 5 failures / 5 minutes and failed-login logging. There is no admin UI to display the current portal PIN, and no random per-customer PIN or rotation mechanism.
- **Thin MySQL server + cloud proxies (Supabase/Turso/Firebase)** — server-verified PIN login + 12-hour HMAC session token (secret in server env only). Employee devices receive operational data **without the admin PIN hash, other employees' PIN hashes, or customer portal PIN hashes** (only their own PIN hash + salt); when an employee pushes, the server restores the redacted credentials from the stored database, so an employee push cannot delete or set anyone's PIN hash. Tokens are bound to the owner's credential version: deleting an employee or changing a PIN kills old tokens including for refresh, and sessions end absolutely 7 days after the initial login (PIN login required again). Without a token only the public storefront subset is served (+ health `{ok:true}` on MySQL); first-seed without a token only while the database is empty, and employee tokens cannot seed. Login lockout is 5 failures/15 minutes per IP+username **and** 10 failures = 30-minute lock per username from any IP; client-supplied `x-forwarded-for` is not trusted (cloud proxies use the platform IP, the MySQL server uses the socket IP unless `TRUST_PROXY=1` behind a trusted reverse proxy). MySQL rate limit 120 requests/minute/IP; CORS only the exact `ALLOWED_ORIGIN`; generic errors, raw MySQL messages never sent to the client. PIN hashes are still single-round SHA-256+salt, so a leaked admin device/database can still brute-force short PINs offline — use a 6-digit PIN. **Coupons & gift cards are validated on the server**: employee devices no longer receive the list of active codes/balances (nothing to read from cashier DevTools/localStorage; stale copies are purged on employee login/sync), the cashier types the customer's code and the server answers for that code only (`coupon-check`/`gift-check`, max 30 checks/minute/account) and records redemption at checkout (`coupon-redeem`); employee pushes cannot create/change/delete codes or balances. Local mode without a backend still validates locally as before, and storefront coupons still read from that device's local data.
- **Vercel security headers** — strict CSP in `vercel.json` (`default-src 'self'`; `script-src 'self' 'wasm-unsafe-eval'` with no inline scripts — theme/language init lives in `public/theme-init.js`, `wasm-unsafe-eval` is for the face/barcode models; `style-src 'self' 'unsafe-inline'` because React/animation write inline styles; `img-src 'self' data: blob: https:` for data-URL product photos, camera previews, and external banner/hero image URLs; `connect-src 'self' https:` because the cloud proxy is same-origin but a user's own MySQL server URL can be https on another host; `worker-src 'self' blob:`, `frame-src 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`), X-Frame-Options, X-Content-Type-Options, Referrer-Policy, and Permissions-Policy (`camera=(self)` because barcode scanning & face attendance use the camera; `geolocation=(self)` because attendance uses GPS — employees still have to allow location in the browser; `microphone=()`, `payment=()`, `usb=()`, and motion sensors stay disabled because no feature uses them).
- **Toolchain** — vite 6, react-router 7.18.7 (per `package-lock.json`).

### Limits that still apply (honest)

- **Supabase**: Test Connection succeeded and local → Supabase sync has been done, checking on another device is still awaiting confirmation. The SQL schema is verified against a local Postgres 16.2 (`supabase/schema.sql` — 1 `toko_kita_kv` table, SQL schema deny-all). **MySQL/GAS live are still not validated end-to-end** (no real-service credentials).
- **Face attendance** still needs live validation (a real camera has not been tested, employees must re-enroll their face).
- **Old seed PIN values are still written** in `src/lib/session.js` — they no longer work for login, kept only as revoked values (`REVOKED_SEED_PINS`) so it is clear they cannot be used. Their values are not listed in this README.
- **localStorage mode can be changed from DevTools** (there is no way to block that).
- **Pushes from an admin device still send the whole DB including PIN hashes** to your own backend (the admin holds them for local verification); employee devices no longer receive other people's PIN hashes from the server, so employee pushes do not carry them and the server restores redacted credentials from the stored database. PIN hashes are never shown in the UI.
- **The customer portal PIN is still derived from the phone number** (last 4 digits) + 5/5-minute throttle.
- **GAS server PIN sync** needs special handling and has not been discussed yet; the GAS server PIN logic is as-is.

---

## 📱 PWA — install & offline

Toko-Kita can be installed to a phone/desktop home screen as an app (PWA):

- **Install button** lives in the storefront header (next to the
  theme/Account buttons) and in the admin/employee topbar (next to the
  theme/Open Cashier buttons). It only appears when the browser offers
  installation and the app is not installed yet; on iPhone/iPad it opens
  **Share → Add to Home Screen** instructions.
- **Offline from the build cache**: at build time the service worker
  (`scripts/pwa.mjs`) is generated with a precache list of the app shell
  (index, hashed JS/CSS/fonts, manifest, 192/512/maskable icons drawn from
  the existing logo). After the first visit the app opens without internet.
  Large rarely-used chunks (face/charts) and face models are cached when
  first opened online.
- **Data is never cached**: `/api/` requests and cloud data always go to
  the network and are never stored by the service worker. Local data stays
  in device storage as before.
- **Updates never force a reload**: a new version waits and shows a
  "new version available" notice; the app reloads only when the user taps
  **Reload**, so an open cashier tab is not interrupted mid-transaction.

## 🗺️ Roadmap

- [x] **Online store** — catalog + cart + checkout, "Frequently bought together", coupons, table self-order (Cafe/Restaurant mode), real per-product descriptions, sticky Quick View action row, saved cart (`tk_cart_v1`), 12 built-in products (6 groceries + 6 toys; `public/products/` photos still local, production emoji fallback), ID/EN language, sliding promo banner managed from admin
- [x] **Business Modes** — Retail, Cafe/Restaurant, Printing, Rental
- [x] **Marketplace Reservations** — stock drops when a reservation is created, revenue enters when Received, per-marketplace fees (percent/nominal, editable), **money received can be entered manually per transaction**, custom marketplaces (add/edit/delete), per-marketplace balance, automatic balanced journals (4100/1120/5210/5200/4200 + COGS when purchase price exists), product search in the reservation dialog (name/SKU, out-of-stock cannot be picked)
- [x] **Complete per-product pricing + Price Lists + admin profile photo** — the Inventory form has Selling Price, Purchase Price (COGS/AVCO fallback when there is no purchase history), Discount %, and per-product Wholesale Price (overrides the global Wholesale pricelist once qty reaches the wholesale threshold); the **Price Lists** card in Settings edits Normal/Member/Wholesale percentages and adds new lists (stored per device, not synced yet); admin profile photo in Settings → Security — Admin PIN, shown in the sidebar instead of initials
- [x] **Customer portal** — phone number + PIN sign-in, quotation/order/delivery/invoice details, loyalty points, payment confirmation awaiting admin verification, edit profile + address, download/print invoice, assign owner to legacy records
- [x] **Pure employee mode** — `/admin` admin-only, employee menu personal only + Cashier when the role allows, My Settings (PIN change + dark/light mode), cashier without a Coupon & Gift Card chip/panel (manual code fields only, admin and employee alike)
- [x] **POS + adjustable VAT %** (default rate 11%; VAT off by default) + 80mm receipt
- [x] **Cashier sessions + change + multi-method split payment** (max 4 rows) + session closing receipt
- [x] **Purchasing + RFQ + PO** with automatic stock-in + vendor bill
- [x] **Double-entry accounting** + detailed audit trail (who changed what)
- [x] **Face + GPS attendance** (face verification only + location; WebAuthn fingerprint for portal login, "Needs verification" queue; **3-calendar-month retention including the current month** (Asia/Jakarta) — automatic local/cloud/MySQL pruning with no manual delete + **Download data absen CSV** (not XLSX, no photos; source is the server database at download time, not the local cache — the client only sends category/range, offline fails with a retry and no fallback, pure local mode is labelled "this device's local database"; main Admin all/per employee, non-admins including Managers only their own, deleted months cannot be downloaded; the database holds only the latest record + numbers-only monthly recap, the originating device's daily history is separate and labelled not-the-database); GPS is allowed by `geolocation=(self)` on the Vercel production deployment, employees allow location in the browser — see Current security)
- [x] **3-month retention for all data + Download/Data Archive Centre** (option A: closed expired-month history/transactions auto-deleted, Asia/Jakarta; open documents + master data survive however old; journal/AVCO/leave balance folds; deleted-month reports cannot be recreated — download the CSV first, not XLSX; source is the server database at download time, not the local cache — the client only sends category/range, offline fails with a retry and no fallback, pure local mode is labelled "this device's local database"; main Admin every category in Settings, non-admins including Managers only their own + their branch's opname under Leave)
- [x] **Leave + payslips + claims** for employees
- [x] **shadcn/ui UI + Lucide icons** (light blue theme; dark mode as a variant)
- [x] **Google Apps Script** — the Ringan version in the `gas/` folder (19 `.gs` files + 45 `.html` files; core features + HR/attendance, Sheets database, Drive photos; guide in [docs/PANDUAN-GAS-BLOGGER.md](docs/PANDUAN-GAS-BLOGGER.md))
- [x] **Blogger storefront** — a Blogger theme in the `blogger/` folder (`tema-blogger.xml` + the GAS public-endpoint snippet `tambahan-gas-publik.gs.txt`) connected to the GAS public endpoint (catalog, cart, coupons, checkout; install guide in [docs/PANDUAN-GAS-BLOGGER.md](docs/PANDUAN-GAS-BLOGGER.md) and [blogger/PANDUAN-PASANG.md](blogger/PANDUAN-PASANG.md))
- [x] **Product photos** — product photo upload in Inventory (real Drive upload not yet tested live, mock only)
- [x] **Security** — server-side GAS PIN auth (sheet data requires an admin token; employee PIN hashes are sent to the admin session during sync), Vercel security headers, `/api/health` requires auth, strict CORS, MySQL server rate limit (see the Current security section)
- [x] **Supabase/MySQL adapters** — Supabase: Test Connection succeeded and local → Supabase sync has been done (other-device check awaiting confirmation); MySQL still tested against a local mock, not a real service
- [ ] **GAS dashboard `?page=ui`** — the `ui` slug is not mapped yet (currently falls back to the public Home)
- [ ] **Multi-outlet & multi-cashier** — an Outlet page exists (list + pick one active outlet per device), but it is not true multi-outlet
- [ ] **Thermal receipt printing (ESC/POS)** — currently only PDF printouts
- [ ] **Leave approval & automatic payslip PDF** — Q4 roadmap (payslips download as a neat PDF)

---

## 🛠️ Tech Stack

- **React 18** + **Vite 6** + **Tailwind CSS 3**
- **shadcn/ui** + **Radix UI** (components)
- **Lucide** (icons)
- **Recharts** (charts)
- **face-api.js** (face recognition — models downloaded at install)
- **html5-qrcode** (camera barcode scan)
- **Motion** (admin/employee pages slide in from the right while fading, 280ms ease-out per route change; the transform is cleaned up afterwards so `position:fixed` modals stay relative to the screen)
- **GSAP + ScrollTrigger** (dashboard statistics count up to their real values; public storefront sections marked `data-reveal` — hero, catalog, footer — fade/rise in at 280ms ease-out with a 50ms stagger, once when they enter the viewport)
- **Lenis** (smooth scrolling on public routes only, not `/admin` or `/karyawan`; modal/cart-drawer scroll areas are marked `data-lenis-prevent` so they scroll on their own)
- **Attractive dropdowns on every page**: every shadcn Select (108 usages across 41 page/component files) uses a rounded trigger with the chevron in a light-blue pill that turns solid blue and rotates while the panel is open, plus a rounded panel with a check on the selected item; native browser selects (Website Settings, Coupons) use the same blue chevron; placeholders are clean with no dash marks (e.g. "Pilih pemasok")
- **Premium motion** (tokens in `src/lib/motion.js` + CSS in `src/index.css`): opening elements use ease-out (never linear) at 200–300ms — dialog/alert/sheet/dropdown/select/toast/panels uniformly 260ms, closing 200ms; lists enter in sequence with a 50ms stagger (storefront product grids, command-palette results, dropdown/select items, `data-reveal` sections); buttons shrink to scale 0.96 when pressed and spring back over 200ms (shadcn buttons, `.btn-primary`, tabs, close buttons, and other plain buttons; select is a field so it is excluded and its chevron rotates ease-out instead); elements open from the button that pressed them — dropdown/select from the Radix trigger transform-origin, dialog/alert/command palette/barcode modal aimed at the last pressed button (click/touch/keyboard), the mobile menu drawer slides from the left edge, and theme switching circular-reveals from the toggle button. Deliberate duration exceptions: the theme circular reveal (0.7s desktop, 0.5s mobile) and CountUp numbers at 0.9s (counting a value, not an element opening)
- All of the above are fully off under `prefers-reduced-motion: reduce` (elements stay visible, no scale/stagger/slide)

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
