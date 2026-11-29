# G1 — Penjualan & Kasir (Spesifikasi GAS)

> Inventarisasi dari kode React utama (`src/pages/`, `src/lib/pos.js`, `src/lib/crm.js`,
> `src/lib/store.js`, `src/lib/session.js`, `src/lib/currency.js`, `src/lib/erpModulesStore.js`,
> `src/App.jsx`). **Hanya baca** — tidak ada file sumber yang diubah.
> Tujuan: acuan membangun ulang modul ini di Google Apps Script (Sheet sebagai database).
> Format uang: semua jumlah disimpan dalam **Rupiah (IDR)**; `rp(n)` = `Rp 85.000`.
> PPN = **11%** (`PPN_RATE = 0.11`, toggle `settings.ppnOn`).

## 0. Alur dokumen (lintas halaman)

```
Lead → Quotation → Sales Order → Delivery → Invoice (+DP) → Bayar → Lunas
                 ↘ POS checkout langsung jadi SO (status Done)
Pesanan Online → Dibayar → Dikirim → Selesai → SO (source online)
```

## 0a. Data layer yang dipakai modul ini (peta key → Sheet GAS)

| Key (localStorage / field DB utama) | Isi | Dipakai halaman |
|---|---|---|
| DB utama `toko_kita_db_v1` (`store.js`) | `products`, `customers`, `invoices`, `txs`, `payments`, `bundles`, `expenses`, `settings` | semua |
| `tk_sales_orders` (`crm.js`) | Sales Order — **ini toko SO kanonis** | SalesOrders, Quotations, POS, OnlineOrders |
| `tk_quotations` | Quotation | Quotations, CustomerPortal |
| `tk_deliveries` | Delivery Order | Deliveries, SalesOrders |
| `tk_crm_leads`, `tk_crm_opportunities`, `tk_crm_activities` | Lead / Opportunity / Aktivitas | Leads, SalesCRM |
| `tk_pricelists` | Pricelist (default: Normal 0%, Member −5%, Grosir −10%) | Quotations |
| `tk_pos_sessions` | Sesi kasir | POS |
| `tk_pos_returns` | Retur POS | POS |
| `tk_coupons` | Kupon (dipakai POS + toko online) | POS |
| `tk_gift_cards` | Gift card | POS |
| `tk_loyalty` | Poin loyalitas per pelanggan | POS |
| `tk_held_orders` | Order tertahan | POS |
| `tk_pos_receivables` | Hutang pelanggan (bayar nanti) | POS |
| `tk_journal` | Jurnal akuntansi (`tk_journal`, sumber `pos`/`invoice`) | POS, Invoices |
| `tk_online_orders` | Pesanan toko online | OnlineOrders |
| `tk_abandoned_carts` | Keranjang terbengkalai | AbandonedCarts |
| `tk_currency_rates` | Kurs tampil (USD 16000, SGD 12000 — default, bukan kurs pasar) | — (tampil saja) |

**Catatan penting — `tk_sales`:** task menyebut `tk_sales`/`tk_finance`, tapi di kode saat ini
`tk_sales` **bukan** toko SO kanonis. Ia hanya dipakai sebagai fallback lama:
`POS.jsx recordSalesOrder()` menulis satu baris SO ke `tk_sales` bila `crm.js` gagal di-load,
dan `purchase.js` membacanya sebagai fallback dropship. Bentuk fallback:
`{id: "SO-xxxx", customer, date, total, status: "Done", salesPerson, source: "pos", ref: txId}`.
Di GAS, **jangan** jadikan `tk_sales` sheet terpisah — pakai satu sheet Sales Order
(`tk_sales_orders`) saja; `tk_finance` tidak dipakai modul ini sama sekali (jurnal ada di `tk_journal`).

**Seed (bukan transaksi):** produk p1–p6 (Kopi Arabika 250g Rp85.000, Teh Melati, Cokelat Timur,
Kacang Garing, Beras Premium 5kg, Minyak Goreng 1L), pelanggan c1–c3 (Budi Santoso, PT Maju Jaya,
Toko Sinar), pegawai e1/e2. Semua koleksi transaksi mulai **kosong**.

**Penomoran dokumen — kelemahan yang harus diperbaiki di GAS:** semua nomor dihitung dari
`jumlah baris + 1` (`INV-` dari `db.invoices.length+1`; `QUO-/SO-/DO-` dari `nextNumber(prefix, list)` =
`list.length+1`). Ini rawan duplikat bila ada hapus/konkuren. Di GAS pakai counter tersendiri
(sheet Config / `PropertiesService`) + `LockService`.

**Pola anti-stale (React):** halaman memuat snapshot DB saat mount; sebelum tulis, baca ulang DB
segar (`loadDB()`) agar field modul lain (sesi, jurnal) tidak tertimpa. Padanan GAS: baca sheet
segar di tiap `google.script.run`, tulis dalam satu `LockService` lock.

---

## 1. Dashboard — `/` (`Dashboard.jsx`, 234 baris)

### (1) Tujuan
Ringkasan penjualan hari ini/minggu ini + peringatan stok. **Read-only, tanpa CRUD.**

### (2) Tabel & field
- `txs` (transaksi POS/online): `id, date, items[{productId, name, qty, price, cost}], total`.
- `invoices`: `id, total, status` (lihat §4).
- `products`: `id, name, stock, minStock`.
- `expenses`: `amount`.
- `customers`: hitung jumlah saja.
- `settings.shopName`, `settings.ppnOn` (tampil saja).

### (3) Aksi & hitung-hitungan
- Total penjualan = `sum(txs.total)`; belum dibayar = `sum(invoices.total)` yang `status != 'Dibayar'`.
- Stok menipis: `stock <= minStock` (`getLowStock`); habis: `stock == 0` (`getOutOfStock`).
- Laba bersih keseluruhan = `sum((price − cost) × qty)` semua item − `sum(expenses.amount)`.
- Laporan ringkas (`lib/report.js summarize`, periode `day`/`week`): omzet, laba kotor, jumlah
  transaksi, item terjual, pengeluaran, laba bersih, `deltaVsKemarin` (% vs kemarin; null bila
  kemarin 0 — tampil `—`, bukan angka palsu).
- Grafik omzet harian 7/30 hari terakhir dari `txs` nyata (0 bila belum ada transaksi).
- Pertumbuhan mingguan: omzet minggu berjalan (Senin–Minggu) vs minggu lalu; null bila minggu
  lalu 0. Link "Buka Kasir" → `/pos`, "Restock" → `/inventori`, "Laporan lengkap" → `/laporan`.

### (4) Filter/pencarian/sortir
- Hanya toggle periode grafik: 7 hari / 30 hari. Tanpa pencarian/sortir.

### (5) Validasi
- Tidak ada input. Semua angka dihitung dari data nyata; bila kosong tampil 0/penjelasan.

### (6) Tidak bisa sama di GAS
- Grafik `recharts` AreaChart → ganti chart bawaan Google Sheets / Google Charts di
  HtmlService. Sisanya (agregasi) bisa dihitung dengan formula `QUERY`/`SUMIFS` atau di `Code.gs`.

---

## 2. POS / Kasir — `/pos` (`POS.jsx`, ~970 baris; lib `pos.js`)

### (1) Tujuan
Kasir toko: jual produk/bundel, terima bayar (tunai/QRIS/transfer/debit/split/bayar nanti),
kupon, gift card, poin loyalitas, tahan order, retur, sesi kasir + struk. Satu-satunya halaman
yang menulis transaksi penjualan (`txs`).

### (2) Tabel & field
- **Transaksi `txs`**: `id` (`t-`+uid), `date` (ISO), `items[{productId, name, qty, price
  (harga efektif), disc (% produk), isBundle, cost (HPP)}]`, `sub, disc, tax, total`,
  `couponCode, couponDiscount, loyaltyDiscount, loyaltyPointsUsed, giftCardCode, giftCardUsed`,
  `customerId, customerName` (default `'Umum'`), `cashier, sessionId, hpp, method
  (cash|qris|transfer|debit|split|later), payLater (bool), loyaltyEarned`.
- **Pembayaran `payments`**: `{txId, method, paid, tendered (tunai diserahkan), change, split?}`.
  `paid` = jumlah yang **diterapkan** ke tagihan (bukan uang diserahkan); kembalian bukan bagian jurnal.
- **Sesi `tk_pos_sessions`**: `id` (`SES-`), `cashier, openedAt, closedAt, openingCash, cashSales,
  nonCashSales, totalSales, txCount, cashReturns, status (open|closed), closingCash,
  expectedCash, difference`.
- **Kupon `tk_coupons`**: `id` (`CPN-`), `code` (huruf besar, unik), `type` (percent|fixed), `value`,
  `minPurchase, expiresAt, usageLimit, usedCount, active, createdAt`.
- **Gift card `tk_gift_cards`**: `id` (`GC-`), `code` (huruf besar, unik), `balance, createdAt`.
- **Loyalitas `tk_loyalty`**: `customerId, customerName, points, updatedAt`.
- **Order tertahan `tk_held_orders`**: `id` (`HLD-`), `items[{productId, qty, isBundle}]`,
  `customerId, customerName, note, createdAt`.
- **Retur `tk_pos_returns`**: `id` (`RTN-`), `txId, customerId, customerName,
  items[{productId, name, qty, price}], total, hpp, reason, cashier, method, date`.
- **Hutang `tk_pos_receivables`**: `id` (`AR-`), `txId, customerId, customerName, total, paid,
  status (Belum lunas|Lunas), cashier, createdAt, paidAt`.
- **Jurnal `tk_journal`**: `{id (JRN-), date, memo, ref, source: 'pos', lines[{account, accountName,
  debit, credit}]}`. Akun: Kas 1100, Bank 1110, Piutang 1200, Persediaan 1300, Utang Gift Card 2100,
  PPN Keluaran 2200, Pendapatan Penjualan 4100, HPP 5100.
- Baca juga: `products` (+`bundles`, flag `isBundle`, `discount` %, `barcode`, `code`, `cost`/
  `buyPrice`), `customers`, `settings.ppnOn` (toggle PPN di header halaman).

### (3) Aksi & alur
- **Sesi wajib dibuka dulu** sebelum jualan (tombol Buka Sesi: nama kasir + kas awal).
  Hanya boleh ada **1 sesi terbuka**; buka sesi baru ditolak bila masih ada yang terbuka.
  Tutup sesi: isi kas akhir → `expectedCash = openingCash + cashSales − cashReturns`,
  `difference = closingCash − expectedCash` (tampil lebih/kurang/pas). Riwayat sesi (8 terakhir).
- **Checkout** (semua langkah dibungkus agar checkout tidak pernah gagal karena integrasi):
  1. Kurangi stok via `applyStockChanges` (tidak boleh minus; bundel mengurangi komponennya);
     fallback manual bila gagal.
  2. Simpan `tx` + `payments`; kupon ditandai terpakai, gift card dipotong, poin ditukar,
     poin baru didapat, hutang dicatat bila bayar nanti, jurnal penjualan di-append.
  3. Catat ke Sales CRM: `createSalesOrder(...)` lalu ubah status → `Done` dan total = total
     akhir POS (fallback: tulis ke `tk_sales`, lihat §0a).
  4. `addSessionSale(sessionId, {cash, nonCash, total})`; tampil struk (lihat bawah).
- **Hitung-hitungan keranjang** (semua dibulatkan ke Rupiah):
  - `effPrice = round(price × (1 − discount%/100))`; `sub = Σ effPrice × qty`;
    `disc (produk) = Σ (price − effPrice) × qty`.
  - `tax = ppnOn ? round(sub × 0.11) : 0`.
  - Kupon: `couponDisc = min(diskon kupon, sub + tax)`.
  - Poin: `loyaltyDisc = min(poinDitukar × 100, sub + tax − couponDisc)`.
  - `totalAfterDisc = max(0, sub + tax − couponDisc − loyaltyDisc)`;
    `giftPreview = min(saldo gift card, totalAfterDisc)`; **`total bayar = totalAfterDisc − giftPreview`**.
  - Tunai: `change = max(0, paid − total)`; kembalian hanya untuk tunai.
  - **Split payment** (2 metode): nominal metode-1 diinput; sisa = `total − nominal`;
    metode-2 tidak boleh sama dengan metode-1; kembalian dihitung per sisi tunai.
  - **Bayar nanti**: dicatat sebagai hutang (`tk_pos_receivables`, method `later`), bukan
    pemrosesan pembayaran; jurnalnya debit Piutang 1200.
  - **HPP**: harga rata-rata dari `inventory.js getAverageCost` bila ada, else `product.cost /
    buyPrice`, else 0 (jurnal tetap seimbang, baris HPP dilewati); HPP bundel = jumlah HPP komponen.
  - **Jurnal penjualan** (`buildSaleJournal`): debit Kas/Bank/Piutang/Utang-Gift-Card per baris
    `pays`; kredit Pendapatan `4100` sebesar `sub − couponDiscount − loyaltyDiscount`;
    kredit PPN `2200` sebesar `tax`; bila `hpp > 0`: debit HPP `5100` / kredit Persediaan `1300`.
- **Loyalitas**: dapat `floor(totalAfterDisc / 10.000)` poin (1 poin / Rp10.000); 1 poin = Rp100
  saat ditukar; tukar dibatasi saldo poin pelanggan; "Pakai semua" mengisi saldo penuh.
- **Kupon**: persen 1–100 atau nominal; validasi di `validateCoupon` (lihat §5).
- **Gift card**: pakai sebagian/seluruh saldo (`useGiftCard` = `min(balance, amount)`); dicatat
  sebagai baris pembayaran, bukan diskon.
- **Tahan order**: simpan keranjang + pelanggan + catatan; panggil lagi hanya bila keranjang
  kosong; produk yang sudah tidak ada dilewati (peringatan); hapus order tertahan tanpa konfirmasi.
- **Retur**: pilih transaksi (30 terakhir) → isi qty per item + alasan. Paket **tidak bisa**
  diretur per item. `retTotal = Σ price × qty`; stok dikembalikan; poin yang didapat dari
  transaksi itu dikurangi proporsional: `floor(loyaltyEarned × retTotal / txTotal)`; retur tunai
  mengurangi kas sesi (`addSessionCashReturn`); jurnal retur (`buildReturnJournal`): debit
  Pendapatan 4100 / kredit Kas 1100 (atau Bank 1110), balik HPP/Persediaan; PPN retur **tidak**
  dihitung di sini (catatan kode: dicatat pekerja Keuangan bila perlu).
- **Hutang pelanggan**: daftar hutang; "Tandai lunas" melunasi penuh (`paid = total`, `paidAt`);
  jurnal pelunasan: debit Kas 1100 / kredit Piutang 1200.
- **Struk** (layar sukses setelah checkout): toko, tanggal, kasir, sesi, pelanggan, kupon,
  rincian item, subtotal, diskon produk/kupon/poin, PPN 11%, total, gift card, rincian per metode
  bayar, dibayar, kembalian, poin didapat & saldo poin; tombol **Cetak** (`window.print()`) dan
  "Transaksi baru". Toggle PPN 11% aktif/nonaktif di header (menulis `settings.ppnOn`).
- **Peringatan stok**: toast bila produk habis (`stock 0` → tombol nonaktif) atau `stock <= minStock`
  (throttle 5 detik per produk).

### (4) Filter/pencarian/sortir
- Pencarian produk: substring nama (case-insensitive) di produk + bundel.
- Scan barcode: cocok `barcode` **atau** `code` produk (lihat §6).
- Panel bawah 5 tab: Sesi Kasir / Order Tertahan (badge jumlah) / Retur / Kupon & Gift Card /
  Hutang Pelanggan (badge belum lunas). Riwayat sesi 8 terakhir, riwayat retur 10 terakhir.

### (5) Validasi penting
- Tanpa sesi terbuka → tidak bisa tambah produk / checkout.
- Bayar nanti wajib pilih pelanggan; split wajib nominal > 0 dan ≤ total; tunai wajib
  `paid ≥ total` (non-tunai dianggap selalu cukup).
- Kupon: kode ada, `active`, belum kedaluwarsa (`today > expiresAt` ditolak), `usedCount <
  usageLimit`, `subtotal ≥ minPurchase`; persen 1–100, nominal > 0; kode duplikat ditolak.
- Gift card: kode ada, saldo awal > 0, kode duplikat ditolak.
- Retur: qty per item ≤ `qty dibeli − sudah diretur`; qty 0 dilewati; tanpa item → ditolak.
- Tahan order: keranjang kosong ditolak. Panggil order tertahan: keranjang harus kosong.
- Tutup sesi: sesi harus ada & masih open.

### (6) Tidak bisa sama di GAS
- **Scan barcode kamera** (`BarcodeScannerModal.jsx`: `getUserMedia` + `BarcodeDetector`):
  HtmlService GAS berjalan di iframe sandbox — akses kamera & `BarcodeDetector` tidak bisa
  diandalkan. Solusi GAS: input kode manual (cocok `barcode`/`code`, sudah didukung logika
  `handleScan`) + opsi scan via aplikasi HP terpisah. Bukan blocker.
- **Cetak struk** (`window.print()`): tidak ada ESC/POS / printer thermal langsung dari GAS.
  Struk hanya bisa dibuka sebagai halaman print browser (CSS `@media print`) lalu dicetak manual.
- **Sesi kasir konkuren**: di React, 1 sesi terbuka dijamin oleh cek `getOpenSession()` di
  localStorage satu browser. Di GAS (multi-user), butuh `LockService` + aturan "1 sesi open per
  toko/kasir" di server; tanpa itu dua kasir bisa membuka sesi bersamaan dan stok bisa minus.
- **Stok tidak boleh minus** dijamin `applyStockChanges`; di GAS harus dicek + tulis atomik dalam lock.
- WebAuthn/sidik jari **tidak** dipakai halaman ini (hanya di absen, `lib/auth.js`) — lihat §12.

---

## 3. Invoice — `/invoice` (`Invoices.jsx`, 195 baris; `lib/accounting.js`)

### (1) Tujuan
Terbitkan invoice manual, lacak piutang, catat pembayaran (sebagian/lunas/DP) + jurnal otomatis.
Invoice yang dibuat dari Sales Order juga muncul di sini (sumber data sama: `db.invoices`).

### (2) Tabel & field
- `invoices` (DB utama): `id` **dan** `number` (keduanya `INV-0001`, urut dari `invoices.length+1`),
  `customer` (nama teks bebas), `customerId` (hanya bila dari SO), `desc, total, status,
  at` (tanggal terbit `YYYY-MM-DD`), `dueDate` (kosong = terbit + 14 hari),
  `payments[{date, amount, method, journalId}], paidAmount, isDP, journalId, journalPosted`,
  `salesOrderId, source, lines, subtotal, tax, dpAmount` (bila dari SO, lihat §6).
- Status tampil dihitung (`invoiceStatus`), **bukan** field tersimpan semata — lihat §3.

### (3) Aksi & alur
- **Terbitkan invoice**: form pelanggan + keterangan + total + jatuh tempo → status awal
  `Menunggu`; langsung buat jurnal penerbitan (idempotent via `journalPosted`/`journalId`):
  debit Piutang Usaha **1200** / kredit Pendapatan Penjualan **4100**.
- **Sinkronisasi jurnal**: tombol "Buatkan jurnal penerbitan" untuk invoice dari SO yang belum
  punya jurnal; melaporkan jumlah yang dibuatkan.
- **Catat pembayaran** (per invoice, panel expand): nominal + metode (Tunai/Transfer/QRIS/Debit)
  + checkbox "Ini uang muka (DP)" + tombol "Lunasi sisa". Jurnal bayar: debit Kas **1100**
  (Transfer/Bank → **1110**) / kredit Piutang **1200**; `paidAmount` bertambah; status dihitung ulang.
- **Status turunan** (`invoiceStatus`): `Dibayar` bila `paid ≥ total`; `DP` bila `paid > 0` dan
  `isDP`; `Sebagian` bila `paid > 0`; `Jatuh Tempo` bila `dueDate < hari ini` dan masih ada sisa;
  else `Menunggu`. `invoiceRemaining = max(0, total − paid)`; `invoiceDaysOverdue` = selisih hari
  dari `dueDate` (0 bila lunas).
- Header: Total piutang (`Σ remaining`) dan Sudah terbayar (`Σ paid`).

### (4) Filter/pencarian/sortir
- **Tidak ada** filter/pencarian di halaman ini. Daftar diurutkan `at` menurun. (Kekurangan untuk
  dibawa ke GAS: tambahkan filter status + cari pelanggan/nomor — data sudah tersedia.)

### (5) Validasi penting
- Nama pelanggan wajib; total harus > 0 (dibulatkan).
- Bayar: nominal > 0 dan **≤ sisa tagihan** (lebih → error `recordInvoicePayment` melempar).
- `ensureInvoiceJournal`: total ≤ 0 → tidak dibuatkan jurnal; invoice dibuat tapi diberi toast
  peringatan bila jurnal gagal.

### (6) Tidak bisa sama di GAS
- Tidak ada fitur khusus perangkat. Satu-satunya catatan: nomor `INV-` dari `length+1` rawan
  duplikat (lihat §0a); jurnal harus ditulis atomik bersama invoice (satu lock), karena di React
  jurnal ditulis dulu lalu invoice disimpan — di GAS keduanya harus satu transaksi logis.

---

## 4. Quotation — `/quotation` (`Quotations.jsx`, 155 baris; `crm.js`)

### (1) Tujuan
Buat penawaran harga ke pelanggan (dari produk nyata + pricelist), lalu konversi 1 klik jadi
Sales Order.

### (2) Tabel & field
- `tk_quotations`: `id` (`q-`+uid), `number` (`QUO-0001`, `length+1`), `customerId, customerName`,
  `pricelistId, date` (hari ini), `validUntil` (default hari ini + 14 hari),
  `lines[{productId, name, qty, price, discount (Rp per baris)}]`,
  `subtotal, tax, total, status` (Draft|Sent|Converted), `salesOrderId, createdAt`.
- `tk_pricelists` (default bila kosong): `pl-retail` Harga Normal 0%, `pl-member` Member −5%,
  `pl-grosir` Grosir −10%. Field: `id, name, adjustment (%)`.
- Baca `products` (nama, `price`, `effPrice`, `stock` tampil di dropdown) dan `customers`.

### (3) Aksi & alur
- **Buat quotation**: pilih pelanggan + pricelist + berlaku-sampai + toggle PPN 11% → tambah
  produk (produk sama digabung qty-nya) → edit qty & diskon Rp per baris, hapus baris → simpan.
  Status awal `Draft`.
- **Hitung-hitungan** (`calcTotals`): `subtotal = Σ (price × qty − discount)`;
  `tax = taxOn ? round(subtotal × 0.11) : 0`; `total = subtotal + tax`.
  Harga produk mengikuti pricelist: `priceForProduct = round(effPrice × (1 + adjustment/100))`,
  minimal 0.
- **Status**: `Draft` → "Kirim" → `Sent`; `Sent` → "Tarik Kembali" → `Draft`;
  `Draft`/`Sent` → "Jadi Sales Order" → `convertQuotationToSO` (buat SO source `quotation`,
  quotation → `Converted` + isi `salesOrderId`).
- Label kedaluwarsa tampil bila `validUntil < hari ini` dan status bukan `Converted` (hanya
  label — **tidak ada** penolakan otomatis / auto-expire).

### (4) Filter/pencarian/sortir
- Tidak ada filter/pencarian/sortir. Daftar urut pembuatan (terbaru dulu).

### (5) Validasi penting
- Pelanggan wajib dipilih; minimal 1 produk; tambah produk wajib pilih produk dulu.
- Konversi hanya sekali: quotation yang sudah punya `salesOrderId` → `convertQuotationToSO`
  mengembalikan null + toast "sudah pernah dikonversi".
- Qty 0 pada baris dihapus oleh `normalizeLines` (baris `qty ≤ 0` dibuang).

### (6) Tidak bisa sama di GAS
- Tidak ada fitur khusus perangkat. Perhatian: konversi quotation→SO harus atomik (cek
  `salesOrderId` + tulis SO + ubah status dalam satu lock) agar tidak terjadi SO ganda.

---

## 5. Sales Order — `/sales-order` (`SalesOrders.jsx`, 147 baris; `crm.js`)

### (1) Tujuan
Satu daftar semua pesanan (dari Quotation, POS, Online, Manual) + kirim sebagian, dropship,
dan buat invoice (+DP).

### (2) Tabel & field
- `tk_sales_orders`: `id` (`so-`+uid), `number` (`SO-0001`, `length+1`), `customerId, customerName,
  date`, `lines[{productId, name, qty, price, discount (Rp)}]`, `subtotal, tax, total`,
  `status` (Quotation|Confirmed|Delivered|Invoiced|Done|Cancelled),
  `dpAmount, source` (pos|manual|online|quotation), `quotationId`,
  `deliveryStatus` (Belum Dikirim|Terkirim Sebagian|Terkirim Penuh|Dropship),
  `dropship (bool), invoiceId, deliveredQty {productId: qty terkirim}`.
- `SO_STATUSES` = `['Quotation','Confirmed','Delivered','Invoiced','Done','Cancelled']`.

### (3) Aksi & alur
- **Asal SO**: konversi quotation (§4); checkout POS (dibuat status `Quotation` lalu di-POS
  diubah jadi `Done` + total akhir); pesanan online Selesai (source `online`, status awal
  `Quotation` — perhatikan: bukan `Done`); manual tidak ada form buat di halaman ini
  (SO manual hanya bisa muncul via `createSalesOrder` dari kode lain).
- **Ubah status**: dropdown bebas ke semua `SO_STATUSES` (tanpa guard transisi — lihat §5).
- **Dropship**: checkbox; `deliveryStatus` → `Dropship`; pengiriman dropship **tidak mengurangi stok**.
- **Kirim sebagian/penuh** (bila masih ada sisa kirim dan status bukan `Cancelled`/`Quotation`):
  input qty per baris (default = sisa `qty − deliveredQty`); `createDelivery` menolak baris yang
  `sudah terkirim + qty baru > qty dipesan` (seluruh delivery gagal bila tidak ada baris valid).
  Efek: delivery dibuat, stok berkurang (kecuali dropship), `deliveredQty` bertambah,
  `deliveryStatus` → `Terkirim Sebagian`/`Terkirim Penuh`, status `Confirmed` → `Delivered`.
- **Buat invoice** (bila belum ada `invoiceId` dan status bukan `Cancelled`/`Quotation`):
  input DP (boleh 0); DP > total ditolak. `createInvoiceFromSO`: invoice `INV-` (lihat §3),
  `paidAmount = dpAmount`, status invoice `DP` (0 < DP < total) / `Dibayar` (DP ≥ total) /
  `Menunggu` (DP 0); SO → `invoiceId` terisi, status `Invoiced`, `dpAmount` tersimpan.
  Satu SO hanya bisa punya **satu** invoice.

### (4) Filter/pencarian/sortir
- Filter sumber: Semua / Quotation / POS / Online / Manual (chip). Tanpa pencarian teks/sortir.
  Detail per SO (rincian produk, terkirim, subtotal/PPN/total/DP-sisa) via expand per baris.

### (5) Validasi penting
- Qty kirim ≤ sisa per baris; tanpa baris valid → toast "Isi jumlah kirim dulu".
- DP ≤ total SO; invoice ganda dicegah oleh `invoiceId`.
- Status `Cancelled`/`Quotation` memblokir kirim & buat invoice (tombol disembunyikan).

### (6) Tidak bisa sama di GAS
- Tidak ada fitur khusus perangkat. Catatan desain: dropdown status tanpa guard berarti di GAS
  sebaiknya **tetap** dipertahankan bebas (sesuai perilaku asli) atau ditambah guard transisi
  bila paduka minta — jangan diam-diam mengubah perilaku.

---

## 6. Delivery Order — `/delivery` (`Deliveries.jsx`, 48 baris; `crm.js`)

### (1) Tujuan
Daftar pengiriman dari Sales Order + ubah status pengiriman. **Tidak ada form buat di sini**
(dibuat dari halaman Sales Order, §5).

### (2) Tabel & field
- `tk_deliveries`: `id` (`do-`+uid), `number` (`DO-0001`), `salesOrderId, salesOrderNumber,
  customerId, customerName, date`, `lines[{productId, name, qty, price, discount}]`,
  `status` (Siap|Dikirim|Selesai), `note`.

### (3) Aksi & alur
- Status: `Siap` → tombol "Tandai Dikirim" → `Dikirim`; `Dikirim` → "Tandai Selesai" →
  `Selesai`. Tidak ada tombol mundur/batal.
- Stok sudah dikurangi **saat delivery dibuat** (di `createDelivery`, kecuali dropship) —
  perubahan status di halaman ini tidak mengubah stok.

### (4) Filter/pencarian/sortir
- Filter status: Semua / Siap / Dikirim / Selesai. Tanpa pencarian/sortir.

### (5) Validasi penting
- Tidak ada input. Transisi hanya maju satu langkah via tombol yang tampil sesuai status.

### (6) Tidak bisa sama di GAS
- Tidak ada. Catatan: tidak ada field **resi** di delivery (resi hanya ada di pesanan online,
  §8) — bila GAS butuh lacak resi pengiriman SO, itu penambahan fitur, bukan bawaan.

---

## 7. Portal Pelanggan — `/portal-pelanggan` (`CustomerPortal.jsx`, 132 baris)

### (1) Tujuan
Pelanggan melihat quotation, pesanan, pengiriman, dan tagihannya sendiri. Read-only.

### (2) Tabel & field
- Login memakai `customers`: `id, name, phone`.
- Tampil (difilter per pelanggan): `tk_quotations` (`number, status, validUntil, total, lines`),
  `tk_sales_orders` (`number, status, date, deliveryStatus, total, lines`),
  `tk_deliveries` (`number, status, salesOrderNumber, date, lines`),
  `invoices` (`number|id, status, dueDate, total`, sisa = `total − paidAmount`).

### (3) Aksi & alur
- Login: isi nomor HP + PIN 4 digit → cocokkan pelanggan by nomor HP (digit saja) →
  bila cocok tampilkan 4 kartu (Quotation / Pesanan Saya / Pengiriman / Tagihan) + tombol Keluar.
  Tidak ada aksi lain (tidak bisa bayar/ubah dari portal).

### (4) Filter/pencarian/sortir
- Tidak ada — isi portal = filter otomatis per pelanggan yang login.

### (5) Validasi penting
- HP harus terdaftar; PIN salah → toast generik. **Skema PIN saat ini: 4 digit terakhir nomor HP**
  (lihat §6 — ini kelemahan keamanan yang diakui di komentar kode).

### (6) Tidak bisa sama di GAS — ⚠️ PERINGATAN KEAMANAN
- **Skema PIN = 4 digit terakhir HP adalah BUKAN autentikasi** (siapa pun yang tahu nomor HP
  tahu PIN-nya). Komentar kode menegaskan halaman ini **TIDAK BOLEH** dipindah ke rute publik
  sebelum ada kredensial sungguhan (mis. PIN acak per pelanggan yang diatur admin), dan
  skemanya tidak boleh diumumkan ke pengguna. Di GAS: **jangan replikasi skema ini**.
  Butuh desain ulang: PIN acak per pelanggan (kolom baru di sheet Customers, di-hash) atau
  login Google; sesi portal harus token server-side, bukan sekadar state halaman.
- **Kebocoran lintas pelanggan**: filter memakai `customerId` **ATAU** `customerName`
  (`q.customerId === customer.id || q.customerName === customer.name`). Dua pelanggan bernama
  sama bisa saling melihat dokumen. Di GAS pakai `customerId` saja.
- GAS web app tidak punya login per-pelanggan bawaan — perlu `Session.getActiveUser()` (Google)
  atau token login kustom.

---

## 8. Pesanan Online — `/pesanan-online` (`OnlineOrders.jsx`, 254 baris)

### (1) Tujuan
Kelola pesanan dari toko online (`/belanja`, ditulis `PublicStore.jsx`): tandai bayar → kirim
(resi) → selesai, atau batalkan. Stok baru berkurang saat ditandai Dibayar.

### (2) Tabel & field
- `tk_online_orders`: `id, number, customerName, phone, address` (kosong = ambil di toko),
  `items[{id (productId), name, price, qty}]`, `subtotal, discount, couponCode, shippingCost,
  courierId, courierName, total, paymentMethod`, `status`,
  `resi, stockApplied (bool), txId, paidAt, shippedAt, completedAt, cancelledAt,
  salesOrderCreated (bool), createdAt`.
- Status: `Menunggu Bayar | Dibayar | Dikirim | Selesai | Dibatalkan`.

### (3) Aksi & alur
- **Tandai Bayar** (hanya dari `Menunggu Bayar`): cek stok cukup per item — bila kurang, blokir
  dengan daftar item yang kurang. Bila `!stockApplied`, kurangi stok (`decreaseStockForLines`,
  `max(0, stock − qty)`); lalu tulis transaksi penjualan **nyata** ke `db.txs`:
  `{id: txId/`TX-...`, date, items[{id, name, price, qty, cost}], sub, disc, tax: 0,
  shippingCost, total, method: "Online Store - <paymentMethod>", customer: "<nama> - <HP>",
  status: 'selesai', onlineOrderId}`. Idempotent via `stockApplied`; set `status Dibayar`,
  `paidAt`, `txId`.
- **Tandai Kirim** (hanya dari `Dibayar`): wajib isi **nomor resi** → `status Dikirim`, `shippedAt`.
- **Selesai** (hanya dari `Dikirim`): `createSalesOrder({source: 'online', tax: 0, ...})`;
  bila gagal, pesanan tetap `Selesai` tapi `salesOrderCreated = false` + peringatan kuning.
  Set `completedAt`.
- **Batalkan** (dari `Menunggu Bayar`/`Dibayar`, konfirmasi `window.confirm`): bila `Dibayar` dan
  `stockApplied`, kembalikan stok + tandai transaksi terkait `status: 'dibatalkan'`; set
  `status Dibatalkan`, `stockApplied = false`, `cancelledAt`. Tidak bisa batalkan yang sudah
  `Selesai`/`Dibatalkan`.
- **Hitung-hitungan** (di `PublicStore.jsx` saat checkout): `subtotal = Σ price × qty`;
  diskon kupon = persen `round(subtotal × value/100)` atau nominal, dibatasi ≤ subtotal;
  `shippingCost` = 0 bila kurir `ambil`, else `courier.cost` (dari `tk_website.couriers`);
  **`total = max(0, subtotal − discount + shippingCost)`; PPN online selalu 0** (tidak ada
  `tax` di pesanan online). Metode bayar checkout: `COD` default (state `paymentMethod`).
- Kartu ringkas: jumlah per status + "Nilai pesanan aktif" = `Σ total` status bukan
  `Selesai`/`Dibatalkan`.

### (4) Filter/pencarian/sortir
- Filter status (6 kartu hitung: Semua + 5 status). Pencarian substring (case-insensitive) di
  `number + customerName + phone`. Detail per pesanan via expand (item, subtotal, diskon+kupon,
  ongkir+kurir, total, alamat, pembayaran, kurir, txId, resi).

### (5) Validasi penting
- Stok tidak cukup → tandai bayar diblokir (per item).
- Resi wajib sebelum kirim; tombol aksi hanya muncul pada status yang sesuai (state machine
  ditegakkan di UI: bayar/kirim/selesai/batal masing-masing dari status tertentu saja).
- Batalkan butuh konfirmasi; batalkan setelah `Dibayar` mengembalikan stok (sekali saja,
  via `stockApplied`).

### (6) Tidak bisa sama di GAS
- Tidak ada fitur khusus perangkat. Yang kritis: cek stok + kurangi stok + tulis `tx` +
  set `stockApplied` harus **satu transaksi atomik** (`LockService`); di React ini rawan balapan
  bila dua admin menandai bayar bersamaan. Juga: penulisan `tk_online_orders` berasal dari
  toko online (`PublicStore`) — di GAS, checkout storefront harus memanggil endpoint yang sama.

---

## 9. Keranjang Terbengkalai — `/keranjang-terbengkalai` (`AbandonedCarts.jsx`, 136 baris)

### (1) Tujuan
Menindaklanjuti pengunjung toko online yang meninggalkan keranjang tanpa checkout, via WhatsApp.

### (2) Tabel & field
- `tk_abandoned_carts` (ditulis `PublicStore.jsx` saat pengunjung pergi dengan isi keranjang;
  satu draf per sesi): `id, customerName, phone, items[{qty, name, price}], subtotal, createdAt,
  followedUp (bool), followedUpAt`.

### (3) Aksi & alur
- Statistik: jumlah belum ditindaklanjuti; **nilai potensial** = `Σ subtotal` yang belum
  ditindaklanjuti; jumlah sudah ditindaklanjuti.
- **Hubungi via WA**: link `https://wa.me/<nomor normalisasi>?text=<pesan>` (target `_blank`);
  **klik link otomatis menandai `followedUp = true`** (+ `followedUpAt`). Pesan template:
  `Halo <nama>, kami melihat kakak sempat memilih barang berikut di toko online kami:`
  + daftar `• <qty>× <nama> — Rp<price×qty>` + `Total: Rp<subtotal>` +
  `Apakah kakak masih berminat melanjutkan pesanan? Kami siap bantu.`
- **Tandai sudah ditindaklanjuti** (manual, tanpa WA); **Hapus** (konfirmasi `window.confirm`).

### (4) Filter/pencarian/sortir
- Filter: Belum ditindaklanjuti / Sudah / Semua. Tanpa pencarian/sortir.

### (5) Validasi penting
- Tanpa nomor HP → tidak bisa WA (tampil "Tidak ada nomor HP. Tidak bisa dihubungi via WA.").
- Hapus butuh konfirmasi. Tidak ada validasi lain.

### (6) Tidak bisa sama di GAS
- Link WA adalah URL eksternal biasa — **bisa sama** di GAS. Yang tidak otomatis: **deteksi
  "meninggalkan toko"** (event browser di storefront) — di GAS butuh storefront (HtmlService)
  yang memanggil server saat sesi berakhir / interval, atau pencatatan manual.
  Normalisasi nomor HP (`lib/marketing normalizePhoneId`, format `62...`) harus dibawa ke GAS
  agar `wa.me` valid.

---

## 10. POS Karyawan — `/karyawan/pos` (`KaryawanPOS.jsx`, 5 baris)

### (1) Tujuan
Versi POS untuk role Kasir (pegawai). **File ini hanya wrapper.**

### (2) Tabel & field
Tidak ada tabel/field sendiri — semua dari §2 (POS).

### (3) Aksi & alur
`export default function KaryawanPOS() { return <POS mode="kasir" /> }`.
Satu-satunya perbedaan perilaku: `cashierName` default `'Kasir'` (admin: `'Admin'`).
Rute dilindungi `Protected role="karyawan"` + `RequireKasir` (`src/App.jsx`).

### (4) Filter/pencarian/sortir — (5) Validasi — (6) Tidak bisa sama di GAS
Sama dengan §2. Catatan GAS: role kasir berasal dari sesi pegawai (`lib/session.js`:
`tk_session = {role:'pegawai', employeeId, loginAt}`, kedaluwarsa 12 jam) — GAS butuh sesi/
peran sendiri; jangan andalkan nama kasir default sebagai pembeda peran.

---

## 11. Sales / CRM Dashboard — `/sales` (`SalesCRM.jsx`, 98 baris; `crm.js`)

### (1) Tujuan
Dasbor penjualan (bukan form): nilai pipeline, SO bulan ini, quotation terbuka, piutang,
delivery bulan ini, aktivitas terlambat. **Read-only.**

### (2) Tabel & field
- `tk_crm_leads` (`budget, stage`), `tk_sales_orders` (`date, total`), `tk_quotations`
  (`status`), `tk_deliveries` (`date`), `db.invoices` (`total, paidAmount, status`),
  `tk_crm_activities` (via `overdueActivities()`), skor lead (`leadScore`, lihat §12).

### (3) Aksi & alur — 6 kartu statistik
- Nilai Pipeline (lead aktif) = `Σ budget` lead `stage != 'Kalah'`.
- SO bulan ini = hitung + `Σ total` SO yang `date` berawalan `YYYY-MM` berjalan.
- Quotation terbuka = hitung status `Draft`/`Sent`.
- Piutang berjalan = `Σ max(0, total − paidAmount)` invoice `status != 'Dibayar'`.
- Delivery bulan ini = hitung `date` berawalan bulan berjalan.
- Aktivitas terlambat = hitung `overdueActivities()` (aktivitas belum selesai & `dueDate < hari ini`).
- Panel "Pipeline lead per tahap": per `LEAD_STAGES` hitung lead + `Σ budget`.
- Panel "Sales Order terbaru" (5) dan "Lead skor tertinggi" (5, urut `leadScore` menurun).
- Banner bila ada aktivitas terlambat (arahkan ke halaman Leads).

### (4) Filter/pencarian/sortir
- Tidak ada. Bulan berjalan dihitung otomatis dari tanggal hari ini.

### (5) Validasi — (6) Tidak bisa sama di GAS
- Tidak ada input/validasi. Semua angka dari data nyata; di GAS hitung dengan `QUERY`/agregasi
  di `Code.gs` (perhatikan: filter bulan via prefix `YYYY-MM` pada string tanggal `YYYY-MM-DD`).

---

## 12. Leads & Pipeline — `/leads` (`Leads.jsx`, 198 baris; `crm.js`)

### (1) Tujuan
Pipeline lead ala kanban + opportunity + aktivitas terjadwal, lalu konversi lead jadi pelanggan.

### (2) Tabel & field
- **Lead `tk_crm_leads`**: `id` (`lead-`+uid), `name, phone, source` (Manual|Toko Online|
  WhatsApp|Referensi|Pameran), `budget, note, stage, createdAt`.
- **Tahapan `LEAD_STAGES`**: `Baru → Dihubungi → Negosiasi → Menang / Kalah`.
- **Opportunity `tk_crm_opportunities`**: `id` (`opp-`+uid), `leadId, name, customerName,
  value` (default = budget lead), `stage` (default `Negosiasi`), `createdAt`.
- **Aktivitas `tk_crm_activities`**: `id` (`act-`+uid), `leadId, opportunityId, type`
  (Telepon|Meeting|Catatan), `title, dueDate` (default hari ini), `done, createdAt`.

### (3) Aksi & alur
- **Tambah lead**: nama wajib; stage awal `Baru`.
- **Kanban 5 kolom** (per tahap, hitung per kolom): tombol "Lanjut →" pindah ke tahap berikut
  (dari `Negosiasi` → `Menang`); tombol "Kalah" dari tahap mana pun kecuali `Menang`/`Kalah`;
  tombol "Jadi Opportunity" hanya di tahap `Negosiasi` (buat opportunity + lead tetap di
  `Negosiasi` — `moveLead` ke `Negosiasi` dipanggil lagi, no-op); tombol "Jadi Pelanggan"
  hanya di tahap `Menang`.
- **Skor lead** (`leadScore`, maks 100): budget ≥ Rp1.000.000 → +30, ≥ Rp200.000 → +20,
  ada budget lain → +10; sumber `Toko Online` → +15, sumber lain → +10; tahap `Negosiasi` +25,
  `Dihubungi` +15, `Menang` +40; +5 per aktivitas selesai (maks +15).
- **Konversi lead → pelanggan** (`convertLeadToCustomer`): cari pelanggan by `phone` persis;
  bila belum ada buat `{id: 'c'+Date.now(), name, phone, note}` di `db.customers`;
  lead → `Menang`.
- **Aktivitas**: form lead + jenis + kegiatan + tanggal → jadwalkan; klik kartu lead tampilkan
  aktivitasnya (checkbox selesai; badge merah bila `dueDate < hari ini` dan belum selesai);
  bila tak ada lead dipilih, tampilkan 5 aktivitas mendatang yang belum selesai.
  Banner aktivitas terlambat di atas (maks 3 judul + "+N lagi").

### (4) Filter/pencarian/sortir
- Tidak ada filter/pencarian/sortir; kanban dikelompokkan per tahap, opportunity diurutkan
  pembuatan.

### (5) Validasi penting
- Nama lead wajib; aktivitas wajib pilih lead + isi kegiatan.
- Tombol aksi kontekstual per tahap (lihat §3) — tidak ada aksi hapus/edit lead di halaman ini.

### (6) Tidak bisa sama di GAS
- Tidak ada fitur khusus perangkat. Kanban bisa diwujudkan sebagai 5 kolom di HtmlService
  atau sheet + dropdown status. Catatan: **tidak ada hapus lead** di halaman ini — bila GAS
  butuh hapus, itu penambahan (perlu aturan: opportunity/aktivitas terkait ikut dihapus atau
  ditinggalkan).

---

## Lampiran A. Hitung-hitungan yang harus sama persis di GAS

| # | Rumus | Sumber |
|---|---|---|
| 1 | `effPrice = round(price × (1 − discount%/100))` | `store.js` |
| 2 | POS: `sub = Σ effPrice×qty`; `disc = Σ (price−effPrice)×qty`; `tax = ppnOn ? round(sub×0.11) : 0` | `POS.jsx` |
| 3 | POS: `total = max(0, sub + tax − min(kupon, sub+tax) − min(poin×100, sub+tax−kupon)) − min(saldo GC, …)` | `POS.jsx` |
| 4 | Kupon persen: `round(subtotal × value/100)`; nominal: `min(value, subtotal)` | `pos.js validateCoupon` |
| 5 | Loyalitas: dapat `floor(totalAfterDisc / 10.000)` poin; 1 poin = Rp100 | `pos.js` |
| 6 | Quotation/SO: `subtotal = Σ (price×qty − discount)`; `tax = round(subtotal×0.11)` bila PPN on; `total = subtotal + tax` | `crm.js calcTotals` |
| 7 | Pricelist: `round(effPrice × (1 + adjustment/100))`, min 0 | `crm.js priceForProduct` |
| 8 | Online: `total = max(0, subtotal − discount + shippingCost)`; tax 0; ambil-di-toko ongkir 0 | `PublicStore.jsx` |
| 9 | Sesi: `expectedCash = openingCash + cashSales − cashReturns`; `difference = closingCash − expectedCash` | `pos.js closeSession` |
| 10 | Invoice: `remaining = max(0, total − paid)`; jatuh tempo default terbit + 14 hari; status turunan (Dibayar/DP/Sebagian/Jatuh Tempo/Menunggu) | `accounting.js` |
| 11 | Retur: `retTotal = Σ price×qty`; poin dikurangi `floor(loyaltyEarned × retTotal / txTotal)` | `POS.jsx` |
| 12 | Skor lead: budget +30/+20/+10; sumber +15/+10; tahap +25/+15/+40; +5/aktivitas selesai (maks 15); cap 100 | `crm.js leadScore` |

## Lampiran B. Hal yang TIDAK BISA sama di GAS (ringkas)

1. **Sidik jari / WebAuthn** (`lib/auth.js`, dipakai absen pegawai — `employees.credId`,
   `navigator.credentials.create/get`, `PublicKeyCredential`): tidak bisa di GAS HtmlService
   (butuh secure context + RP ID di domain sendiri). Di modul Penjualan & Kasir sendiri
   WebAuthn **tidak dipakai** — hanya login PIN (lihat butir 4).
2. **Scan barcode kamera** (`BarcodeScannerModal.jsx`: `getUserMedia` + `BarcodeDetector`):
   tidak andal di iframe GAS → fallback input kode manual.
3. **Cetak struk thermal / ESC/POS** (`window.print()` di POS): GAS hanya bisa halaman print
   browser; tidak ada akses printer kasir langsung.
4. **PIN portal pelanggan = 4 digit terakhir HP** (§7): wajib **diganti** desainnya sebelum
   dibawa ke GAS (PIN acak per pelanggan / login Google + token server-side). Jangan replikasi.
5. **Sesi login** (`lib/session.js`): PIN di-hash SHA-256 + salt (`db.settings.pinSalt`),
   sesi 12 jam, kunci 5× salah → 5 menit, PIN default `1234` wajib diganti saat login pertama.
   Di GAS, hash + expiry + lockout harus diimplementasikan di `Code.gs` (bukan di client).
6. **Konkurensi**: React mengandalkan localStorage satu browser + baca-ulang-sebelum-tulis.
   GAS multi-user wajib `LockService` pada: penomoran dokumen, cek + kurangi stok, buka/tutup
   sesi, konversi quotation→SO, tandai-bayar online, retur (cek `qty − sudah diretur`).
7. **Multi-mata uang** (`currency.js`): hanya format tampilan dari IDR (kurs manual
   `tk_currency_rates`); tidak ada kurs live — di GAS pertahankan begitu (jangan klaim kurs pasar).
