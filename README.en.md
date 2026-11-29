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
- 🛒 **Cashier (POS)** — catalog + fast search, cart, **automatic per-product discounts**, **11% VAT (can be toggled on/off)**, **4 payment methods** (Cash / QRIS / Transfer / Debit), **change calculation**, compact receipt after payment, **real-time low/out-of-stock toast warnings**
- 🧾 **Invoices** — issue invoices, Paid / Deposit / Unpaid status, receivables tracked
- 📦 **Inventory** — real-time stock, **low-stock panel on the Dashboard**, set product discounts
- 🎁 **Production & Bundles** — combine products into one bundle (e.g. Coffee+Tea Hampers); components **leave stock automatically**; bundles appear in the Cashier right away

**Purchasing & Relations**
- 📥 **Purchasing** — POs to suppliers, **stock enters automatically**, purchase history
- 🏢 **Suppliers** — supplier list + contacts + main goods
- 👥 **Customers** — compact CRM

**Finance & HR**
- 💸 **Expenses** — categories + totals
- 📊 **Reports** — income vs expenses, cash profit, receivables, best-selling products (charts), daily attendance; **daily/weekly summaries (turnover, gross profit, transaction count) on the Dashboard**
- 🧑‍💼 **Employees** — employee accounts with **username + PIN** login
- 📅 **Employee attendance v2** — per-employee login, clock in/out with **mandatory camera selfie** (upload fallback) + **GPS location**: recorded inside/outside the office radius (coordinates + radius set by admin), history with thumbnails + Google Maps links; WebAuthn fingerprint + PIN fallback still available

**Other**
- ⚙️ **Settings** — store name, VAT, shift start time, **attendance location & radius**, **backup & restore data (JSON)**, reset
- 📱 **Fully responsive** — desktop, tablet, phone (floating bottom nav like a native app)
- 💾 **No server** — data stays local on the device (localStorage)

---

## 🚀 Installation A — Vercel (recommended)

1. Import this repo at [vercel.com/new](https://vercel.com/new)
2. Framework is auto-detected: **Vite** · no env vars needed at all if you use the default Local backend. If you use Supabase/MySQL, fill in env vars in the dashboard — see [Deploy](#-deploy-to-vercel).
3. **Deploy** → the URL goes live right away

**Run locally:**
```bash
git clone https://github.com/Hunters-z/Toko-Kita
cd Toko-Kita
npm install
npm run dev          # http://localhost:5173
npx vite build       # production build to dist/ (do not use npm run build: that script deletes node_modules and reinstalls)
```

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

On first access, Apps Script creates 13 sheets with ready headers:

`Produk` · `Transaksi` · `Pelanggan` · `Invoice` · `Pegawai` · `Absen` · `Pemasok` · `Pengeluaran` · `Pembelian` · `Izin` · `Gaji` · `Website` · `Opname`

You can **add/edit rows directly in Google Sheets** — the API reads the latest data.

### Using it together with the React app

In the Toko Kita app (Vercel mode), open **Settings → Google Sheets Sync** and paste the `/exec` URL above.
For now you can also use the Sheet as a data source for:
- **Looker Studio** (Google's free dashboard) → Data source: the `?action=all` URL
- **Google Form** for quick input from your phone (Form → Responses → the same Spreadsheet)
- **Other add-ons / scripts** that call the same API

### Tips & notes
- **Update the code**: after changing `Code.gs`, redeploy via **Deploy → Manage deployments → ✏️ → New version**. The URL stays the same.
- **Don't share the public URL** if the data is sensitive — "Anyone" access means anyone with the URL can read it. For internal use, change access to **Me** and use it with Google login.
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
| **Supabase** | Multi-device, no server to manage | Settings → Data backend, fill in your Supabase project URL + anon key |
| **MySQL** | Data on your own server/MySQL | Settings → Data backend, fill in the thin-server `server/` API URL + API key |

Full details — architecture, env vars, table schemas, merge/conflict
rules, security, and limits — in [`docs/data-layer.md`](docs/data-layer.md).

Note: Google Sheets sync (Installation B) is a **separate** feature, not
one of the backends above.

---

## 🌐 Deploy to Vercel

1. Import this repo at [vercel.com/new](https://vercel.com/new).
2. **Framework Preset**: **Vite** (usually auto-detected).
3. **Build Command** — ⚠️ change the default to:
   ```
   npx vite build
   ```
   Don't use `npm run build`: the script in `package.json` deletes
   `node_modules` and reinstalls before building — slow and risky to
   fail in the Vercel build environment. `npx vite build` uses the
   dependencies Vercel already installed.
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
npx vite build       # build output to dist/ (do not use npm run build: that script deletes node_modules and reinstalls)
npx serve dist       # serve at http://localhost:3000
```

> Note: `npm run build` deletes `node_modules` and reinstalls (see
> `package.json`) — allow extra time on the first build, or run
> `npx vite build` directly if dependencies are already installed.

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
- [x] POS + 11% VAT + multi payment methods + change
- [x] Purchasing (stock in) & product bundles
- [x] Per-product discounts
- [x] WebAuthn attendance (fingerprint) + PIN
- [x] JSON backup/restore
- [x] **shadcn/ui dark premium UI + minimalist Lucide icons**
- [x] **Attendance v2: per-employee login (username+PIN), mandatory camera selfie, GPS radius check, photo history + Google Maps**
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
- [ ] Two-way Google Sheets sync from the UI
- [ ] Thermal receipt printing (ESC/POS)
- [ ] Multi-outlet & multi-cashier
- [ ] Supabase/MySQL adapters — background sync between devices (see `docs/data-layer.md`; tested against a local mock, not yet against the real services)

---

## 🧱 Tech stack
React 18 · Vite · Tailwind CSS · **shadcn/ui (Radix)** · Recharts · Lucide Icons · WebAuthn API · localStorage (+ optional Supabase / MySQL, background sync) / Google Sheets · Google Apps Script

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
