# API-SERVER.md — Toko-Kita (Backend GAS)

Acuan pembangun halaman HTML GAS (`google-apps-script/*.html`).
Backend: `google-apps-script/Code.gs` (satu file). Data: Google Sheet, file: Google Drive.
Skema sheet lengkap: `SKEMA-SHEETS.md`.

## 0. Cara memanggil dari halaman

Semua fungsi `gas*` dipanggil lewat `google.script.run`:

```js
google.script.run
  .withSuccessHandler(function (res) { /* res.ok === true */ })
  .withFailureHandler(function (err) { /* error tak terduga di server */ })
  .gasGet('produk');
```

**Bentuk kembalian umum:** `{ ok: true, ...data }` atau `{ ok: false, error: '...' }`.
Kegagalan bisnis (stok kurang, PIN salah, jurnal tidak seimbang) dikembalikan sebagai
`{ ok:false, error }` — BUKAN throw — jadi selalu cek `res.ok` di `withSuccessHandler`.

**Token sesi:** simpan HANYA di variabel JS memori (`let TOKEN = null;`), JANGAN di
`localStorage`/`sessionStorage`/cookie. Token dikirim sebagai argumen pertama fungsi
yang butuh login. Token kedaluwarsa 12 jam; bila server jawab
`error: 'Sesi tidak valid...'`, arahkan ke `?page=login`.

## 1. Routing halaman (`doGet`)

| URL | Hasil |
|---|---|
| `?action=ping` | `{ ok:true, app:'Toko Kita', time }` (uji koneksi — TETAP TERBUKA, tanpa token) |
| `?action=all&token=...` | JSON semua sheet non-sensitif — **WAJIB token sesi ADMIN** (N1, 2026-11-29). Tanpa token / token salah / kedaluwarsa / token pegawai → `{ ok:false, code:'UNAUTHORIZED'/'FORBIDDEN', error }`, TIDAK ADA baris yang keluar. |
| `?action=<nama-sheet>&token=...` | `{ <sheet>: [...] }` untuk satu sheet — **sama: wajib token admin** (alasan sama: baris `pegawai` memuat hash PIN). |
| `POST { action:'login', pin }` | `{ ok, token, role:'admin', expiresAt }` — login admin HTTP untuk aplikasi React (`gas-adapter.js` `loginGas`). Throttle 5× → 5 menit + aturan PIN 1234 dari `loginAdmin` berlaku. PIN 1234 → `{ ok:false, mustChangePin:true }`. |
| `POST { action:'replace', table, rows, token }` | Ganti SELURUH isi sheet — **WAJIB token admin di `body.token`**. |
| `POST { table, row, token }` | Append satu baris — **WAJIB token admin di `body.token`**. |
| `?page=<slug>` | File `<PascalCase>.html` |
| (tanpa param) | `Index.html` |

**Auth HTTP (N1, 2026-11-29 — penutup temuan audit "doPost tanpa auth"):** sebelum
N1, siapa pun yang punya URL Web App bisa membaca semua sheet (`?action=all`) dan
mengosongkan/menimpa sheet (`doPost {action:'replace'}`) tanpa login. Sekarang jalur
HTTP mengikuti aturan yang sama dengan `gasReplace()` versi `google.script.run`
(yang sudah wajib token admin sejak putaran 2): baca/tulis HTTP untuk sinkron hanya
untuk pemegang token sesi **admin**. Web App GAS selalu menjawab HTTP 200, jadi
penolakan auth dibaca dari field `code` di badan JSON (`UNAUTHORIZED` = token
hilang/kedaluwarsa, `FORBIDDEN` = peran bukan admin), BUKAN dari status HTTP.
Aplikasi React memperoleh token lewat `POST {action:'login', pin}` (`loginGas` di
`src/lib/gas-adapter.js`), menyimpannya di `localStorage` key `tk_gas_token`
(per browser, 12 jam, tidak pernah ditulis ke log/ditampilkan), mengirimnya di
tiap pull (`?action=all&token=...`) dan push (`body.token`), dan bila server
menolak, token langsung dihapus + sinkron gagal dengan pesan yang jelas TANPA
menimpa data lokal. **MIGRASI WAJIB:** deploy `Code.gs` baru + aplikasi React baru
HARUS bersamaan — deployment GAS lama menolak sync aplikasi baru, dan aplikasi
lama (tanpa token) ditolak deployment GAS baru. Langkahnya di `README.md`.

**Sisa yang belum digembok (sengaja, di luar N1):** `gasUploadDrive(dataBase64,
namaFile, mimeType)` TIDAK diubah — ia tidak bisa dipanggil lewat HTTP sama sekali
(hanya `google.script.run` dari halaman Absen/KaryawanAbsen yang sudah login di
Web App), jadi tidak termasuk jalur anonim `/exec` yang ditutup N1. Menambah
parameter token ke fungsi itu akan merusak 2 pemanggilnya tanpa menutup jalur
HTTP apa pun; bila nanti mau digembok juga, ubah tanda tangannya + kedua halaman
itu bersamaan. Halaman publik tanpa token tetap jalan (`gasGetPublicStore`,
`gasStoreCheckout`, `gasSaveAbandonedCart`, `gasRecordClick`,
`gasGetWebsiteSettings`, `gasWaLink`, `gasCheapestPrice`,
`gasLatestSupplierPrice`).
Contoh: `stock-opname` → `StockOpname.html`, `karyawan-absen` → `KaryawanAbsen.html`,
`slip-gaji` → `SlipGaji.html`, `jejak-audit` → `JejakAudit.html`, `api-lokal` → `ApiLokal.html`.

**Pengecualian (dipertahankan dari versi lama):**

| slug | file |
|---|---|
| `index` | `Index.html` |
| `admin` | `Admin.html` |
| `pos` | `Pos.html` |
| `absen` | `Absen.html` |
| `inventori` | `Inventori.html` |
| `opname` | `Opname.html` |
| `cms` | `CMS.html` |
| `store`, `belanja` | `Storefront.html` |

Bila file tidak ada → tampil `Index.html` (jangan error mentah).

**Daftar slug yang dikenali** (peta lengkap ada di `PAGE_MAP` di `Code.gs`):
`dashboard`, `login`, `pegawai`, `hr`, `jadwal-shift`, `rekrutmen`, `kontrak`,
`izin-cuti`, `izin`, `slip-gaji`, `gaji`, `karyawan-absen`, `karyawan-riwayat`,
`karyawan-izin`, `karyawan-gaji`, `karyawan-profil`, `karyawan-pos`, `riwayat`, `profil`,
`invoice`, `quotation`, `sales-order`, `delivery`, `sales`, `leads`, `portal-pelanggan`,
`pesanan-online`, `keranjang-terbengkalai`, `gudang`, `lot`, `jejak-stok`, `stock-opname`,
`produksi`, `manufaktur`, `pembelian`, `pemasok`, `rfq`, `harga-pemasok`, `tagihan-pemasok`,
`supply-chain`, `keuangan`, `akuntansi`, `laporan-keuangan`, `aging-piutang`,
`rekonsiliasi-bank`, `pengeluaran`, `klaim-pengeluaran`, `klaim`, `laporan`, `pelanggan`,
`kampanye`, `marketing`, `website`, `outlet`, `api-lokal`, `proyek`, `timesheet`,
`perawatan`, `perbaikan`, `armada`, `helpdesk`, `jejak-audit`, `pengaturan`.
Slug di luar daftar tetap dicoba dengan konvensi PascalCase generik.

## 2. API generik (CRUD per sheet)

| Fungsi | Parameter | Kembalian | Catatan |
|---|---|---|---|
| `gasAll(token?)` | token (opsional) | `{ produk:[...], transaksi:[...], ... }` (semua sheet non-sensitif) | Bentuk sama seperti `all()` lama. `all()` tetap ada sebagai alias. Bila token diisi: harus valid; peran portal ditolak; baris disaring per peran (lihat bawah). Tanpa token = jalur lama, tapi hash PIN pegawai tetap disaring. |
| `gasGet(table, token?)` | `table` (nama sheet), token (opsional) | `{ ok, table, rows }` | Lebih ringan dari `gasAll()`. Sheet sensitif ditolak. Bila token diisi: harus valid; peran portal ditolak (`gasPortalData` saja); baris disaring per peran. Tanpa token = jalur lama, tapi hash PIN pegawai tetap disaring. |
| `gasSave(token, table, row)` | token (WAJIB, pertama), `table`, `row` (objek) | `{ ok, row }` | Upsert per id (kolom pertama sheet): tambah bila id baru, ubah bila id ada. Id kosong → dibuatkan otomatis. **Bentuk lama `gasSave(table, row)` ditolak** (`{ ok:false, error:'gasSave kini wajib token…' }`). Aturan peran di bawah. |
| `gasDelete(token, table, id)` | token (WAJIB, pertama), `table`, `id` | `{ ok, deleted }` | Jurnal tidak bisa dihapus (append-only). Akun CoA yang sudah terpakai di jurnal tidak bisa dihapus. **Bentuk lama ditolak.** Aturan peran di bawah. |
| `gasReplace(token, table, rows)` | token admin (WAJIB, pertama), `table`, `rows` (array) | `{ ok, table, count }` | Ganti SELURUH isi sheet. Dipakai sinkron React. Jurnal tidak bisa diganti massal. **Hanya admin. Bentuk lama ditolak.** |
| `gasUploadDrive(dataBase64, namaFile, mimeType)` | base64 (murni atau data URL), nama file, mime | `{ ok, fileId, url }` | Simpan ke folder Drive **"Toko Kita"**. Sheet hanya simpan `fileId`/`url`, JANGAN base64. |

**Aturan peran tulis generik (putaran 2 — `GENERIC_WRITE_TABLES_PEGAWAI_` di `Code.gs`):**

| Peran | `gasSave` / `gasDelete` | `gasReplace` |
|---|---|---|
| `admin` | Semua tabel non-sensitif (termasuk `pegawai`, `tk_coa`, `tk_journal` via `postJournal_`) | Ya (semua, kecuali `tk_journal`) |
| `pegawai` | Hanya `tk_held_orders`, `tk_coupons`, `tk_gift_cards`, `tk_timesheets` (timesheet: hanya baris milik sendiri — `employeeId` diisi otomatis bila kosong; hapus baris orang lain ditolak) | Tidak |
| `portal` | **Ditolak semua** (baca hanya via `gasPortalData`) | Tidak |

**Penyaringan baca per peran (`gasGet`/`gasAll`, bila token diisi):**

- `pegawai`: kolom `pin`/`credId` dihapus dari baris `pegawai` (hash PIN tidak pernah keluar kecuali untuk token admin); `tk_expense_claims`, `absen`, `tk_leaves`, `gaji` hanya baris dengan `employeeId` miliknya.
- `portal`: `gasGet`/`gasAll` ditolak mentah-mentah — pakai `gasPortalData`.
- Tanpa token (panggilan lama): hash PIN tetap disaring dari `pegawai`; sisanya apa adanya seperti sebelum putaran 2 (celah sisa, lihat `PERBAIKAN-BACKEND-2.md` §"Celah sisa").

**Pengaman lain `gasSave`:**

- `table === 'tk_journal'` → dialihkan ke `postJournal_()` (validasi jurnal penuh), hanya admin.
- `table === 'pegawai'` + `row.pin` bukan hash `sha256:<64 hex>` → ditolak. Atur PIN hanya lewat `setPegawaiPin()` / `changePegawaiPin()`.
- `table === 'pegawai'` + update tanpa `pin` → hash PIN lama dipertahankan (tidak ditimpa `''`). Ini yang membuat penyaringan `pin` di `gasGet` aman untuk halaman Pegawai (edit pegawai tidak lagi menghapus PIN).
- `table === 'tk_coa'` → kode harus 4 digit, jenis harus salah satu dari `aset/kewajiban/modal/pendapatan/beban`.

**MIGRASI WAJIB (breaking change putaran 2):** semua panggilan lama `gasSave(table, row)` / `gasDelete(table, id)` / `gasReplace(table, rows)` di 33 file HTML (77 titik — daftar lengkap di `gas-build/PERBAIKAN-BACKEND-2.md`) sekarang gagal dengan pesan migrasi sampai diubah jadi `gasSave(TOKEN, table, row)` dst. Halaman publik TIDAK kena: `gasGetPublicStore`, `gasStoreCheckout`, `gasSaveAbandonedCart`, `gasRecordClick`, `gasGetWebsiteSettings`, `gasWaLink`, `gasCheapestPrice`, `gasLatestSupplierPrice` tetap tanpa token dan tetap jalan. `gasGet`/`gasAll` tanpa token juga tetap jalan (jalur baca lama).

HTTP `doPost` (dipakai sinkron React) sejak N1 (2026-11-29) WAJIB token admin —
`{ table, row, token }` → append; `{ action:'replace', table, rows, token }` →
ganti isi sheet; plus `{ action:'login', pin }` → token (lihat §1). Bentuk tanpa
token DITOLAK (`{ ok:false, code:'UNAUTHORIZED'/'FORBIDDEN', error }`) dan sheet
tetap utuh. Tidak ada halaman HTML GAS yang memanggil `doPost` (mereka memakai
`gasSave`/`gasReplace`), jadi tidak ada pemanggil lama yang rusak.

## 3. Auth + sesi (server-side)

PIN tidak pernah plaintext. Yang tersimpan: hash `sha256:<hex>` dari
`SHA-256(salt + ":" + pin)`; salt di ScriptProperties (bukan di Sheet).
PIN 4–6 angka, bukan `1234`. Sesi 12 jam. Throttle: 5 gagal → kunci 5 menit
(per `admin` / `pegawai:<username>` / `portal:<customerId>`).

| Fungsi | Parameter | Kembalian |
|---|---|---|
| `loginAdmin(pin)` | `pin` | `{ ok, token, role:'admin', expiresAt }` atau `{ ok:false, mustChangePin:true, error }` bila PIN masih default 1234 |
| `loginPegawai(username, pin)` | `username`, `pin` | `{ ok, token, role:'pegawai', employeeId, name, employeeRole, expiresAt }` atau `{ ok:false, mustChangePin:true, employeeId, changeToken, error }`. Pegawai tanpa PIN → error "belum punya PIN, minta admin". PIN plaintext lama dimigrasi otomatis ke hash saat login berhasil. `mustChangePin` terjadi bila PIN 1234 ATAU flag `mustChangePin` pegawai (mis. PIN awal acak dari Rekrutmen). `changeToken` berlaku 10 menit, sekali pakai, hanya untuk `changePegawaiPin` pegawai itu — BUKAN sesi (tidak membuat token sesi). |
| `loginPortal(phoneOrId, pin)` | No. HP atau id pelanggan, `pin` | `{ ok, token, role:'portal', customerId, name }`. Tanpa PIN portal (default) → error "portal belum diaktifkan". **JANGAN pakai 4 digit terakhir HP sebagai PIN.** |
| `logout(token)` | `token` | `{ ok:true }` |
| `gasMe(token)` | `token` | `{ ok, role, employeeId?, customerId?, name?, username?, employeeRole? }` — identitas pemilik sesi dari server (pengganti param URL `&emp=` / username ketik). Admin → `{ role:'admin', name:'Admin' }`; pegawai → `employeeId` + `name` + `employeeRole`; portal → `customerId` + `name`. Token tidak valid → `{ ok:false, error }`. |
| `changeAdminPin(pinLama, pinBaru, token)` | PIN lama, PIN baru, token admin (boleh kosong saat setup pertama: PIN lama `1234` + belum ada hash) | `{ ok:true }` |
| `changePegawaiPin(employeeId, pinLama, pinBaru, token)` | id pegawai, PIN lama, PIN baru, token (milik pegawai itu atau admin) ATAU `changeToken` dari `loginPegawai` mustChangePin | `{ ok:true }` — `changeToken` dipakai sekali lalu dihapus; PIN lama tetap diverifikasi. |
| `setPegawaiPin(employeeId, pinBaru, token)` | id pegawai, PIN baru, token admin | `{ ok:true }` — untuk pegawai baru tanpa PIN. |
| `setPortalPin(customerId, pin, token)` | id pelanggan, PIN (kosong = nonaktifkan portal), token admin | `{ ok, active }` |

Contoh login dari halaman:

```js
google.script.run.withSuccessHandler(function (res) {
  if (!res.ok && res.mustChangePin) { /* tampilkan form ganti PIN */ return; }
  if (!res.ok) { alert(res.error); return; }
  TOKEN = res.token; // variabel memori saja!
  location.href = '?page=admin';
}).loginAdmin(pin);
```

Peran sesi: `admin` (semua), `pegawai` (fitur karyawan + kasir), `portal` (hanya data milik pelanggan itu — HANYA via `gasPortalData`, lihat §12; `gasGet`/`gasAll`/`gasGetSettings` menolak peran portal).
Fungsi yang butuh admin akan mengembalikan `{ ok:false, error:'Peran ... tidak boleh...' }` bila peran tidak cocok.

## 4. Penomoran dokumen

JANGAN hitung nomor dari jumlah baris + 1. Semua nomor dari sheet `counters` + `LockService`.

| Fungsi | Parameter | Kembalian |
|---|---|---|
| `gasNextDocNumber(kind, token)` | `kind`, token | `{ ok, number }` |

`kind`: `INV` → `INV-0001`, `SO` → `SO-0001`, `QUO` → `QUO-0001`, `DO` → `DO-0001`,
`JU` → `JU-YYYYMM-NNNN`, `MO` → `MO-001`, `ONL` → `ONL-YYYYMMDD-NNN`,
`SES`/`RTN`/`CPN`/`GC`/`AR`/`HLD`/`CAM` → prefix + 4 digit, `FU`/`STMT`/`REC` → prefix + base36 waktu.
Fungsi aksi (checkout, terima PO, dsb.) memanggil penomoran ini sendiri — halaman umumnya tidak perlu memanggilnya langsung.

## 5. Jurnal & keuangan

**Satu-satunya jalur tulis jurnal adalah `postJournal_()`** (dipanggil lewat
`gasSave('tk_journal', ...)` atau `gasPostManualJournal()`).
Validasi: minimal 2 baris; akun harus ada di CoA dan aktif; satu baris hanya debit
ATAU kredit (tidak keduanya, tidak keduanya 0); total debit = total kredit > 0;
`accountName` diisi otomatis dari CoA; nomor `JU-YYYYMM-NNNN` otomatis bila tidak diisi.
Jurnal append-only — tidak ada edit/hapus.

| Fungsi | Parameter | Kembalian |
|---|---|---|
| `gasPostManualJournal(token, entry)` | token admin, `{ date, memo, ref, lines:[{account, debit, credit}] }` | `{ ok, id }` (id jurnal) |
| `gasCoaAdd(token, account)` | token admin, `{ code, name, type }` | `{ ok:true }` |
| `gasCoaSetActive(token, code, active)` | token admin, kode, boolean | `{ ok:true }` — akun yang sudah terpakai di jurnal BOLEH dinonaktifkan (sama seperti React; jurnal lama tetap bisa ditelusur, jurnal BARU tetap menolak akun nonaktif). Yang tetap dilarang: MENGHAPUS akun terpakai (`gasDelete('tk_coa')`). |
| `gasCashFlow(token, start, end)` | token admin, periode `YYYY-MM-DD` | `{ ok, opening, groups:{operasi:{masuk,keluar,rows[]},investasi:{...},pendanaan:{...}}, netChange, closing }` — dihitung server dari `tk_journal` (G3 §3): `opening` = saldo 1100+1110 sehari sebelum `start` (0 bila `start` kosong); tiap baris kas diklasifikasi dari akun lawan PERTAMA (operasi: lawan 1200/2100/2200/2210/1400 atau jenis pendapatan/beban; pendanaan: lawan `3xxx` atau `2xxx` lain; investasi: sisanya). Baris: `{ journalId, date, memo, ref, source, account, accountName, masuk, keluar, lawan }`. |
| `gasTrialBalance(token)` | token admin | `{ ok, rows:[{code,name,type,debit,credit}], totalDebit, totalCredit, balanced }` |
| `gasLedger(token, code, start, end)` | token admin, kode akun, `YYYY-MM-DD` | `{ ok, account, opening, rows:[{journalId,date,memo,ref,source,debit,credit,balance}], closing }` |
| `gasProfitLoss(token, start, end)` | token admin, periode | `{ ok, revenue:[...], expense:[...], revenueTotal, expenseTotal, netProfit }` |
| `gasBalanceSheet(token, end)` | token admin, tanggal akhir | `{ ok, assets, liabilities, equity, retainedProfit, totalAssets, totalLiabEquity, balanced, difference }` |
| `gasCashSummary(token, start, end)` | token admin, periode | `{ ok, kas, bank, totalKasBank, piutang, hutang, masuk, keluar, bersih }` |
| `gasRecordExpense(token, exp)` | token, `{ desc, cat, amount, at, source:'1100'/'1110', expenseAccount }` | `{ ok, expense, journalId }` — jurnal dibuat DULU, baru baris expense (dengan `journalId` + `expenseAccount`). |
| `gasSyncLegacyExpenses(token)` | token admin | `{ ok, made, failed }` — buatkan jurnal untuk expense lama tanpa `journalId` (idempotent; pakai `source` tersimpan, fallback Kas 1100). |
| `gasRecordCashBook(token, entry)` | token, `{ type:'masuk'/'keluar', cashAccount:'1100'/'1110', counterAccount, category, amount, note }` | `{ ok, id }` jurnal buku kas. |
| `gasAging(token)` | token | `{ ok, totalPiutang, openCount, buckets:{'0-30','31-60','61-90','>90'}, list }` — hanya invoice `remaining > 0`, urut paling telat dulu. |
| `gasArFollowupAdd(token, fu)` | token, `{ invoiceId, method, note, nextDate }` | `{ ok, followup }` |
| `gasBankImport(token, rows)` | token admin, `[{ date, desc, debit, credit }]` (sudah diparse dari CSV di klien) | `{ ok, added, skipped }` — duplikat persis (tanggal+keterangan+nominal) dilewati. |
| `gasBankMatch(token, statementId, journalId)` | token admin | `{ ok, recon, amountMatch }` — satu baris jurnal hanya bisa dicocokkan sekali. |
| `gasBankAdjustment(token, statementId, kind, counterAccount)` | token admin, `kind:'biaya'/'masuk'` | `{ ok, recon, journalId }` — jurnal penyesuaian + recon `adjustment:true`. |
| `gasSubmitClaim(token, claim)` | token pegawai, `{ desc, amount, date, note }` | `{ ok, claim }` (status `Diajukan`). |
| `gasDecideClaim(token, claimId, approve)` | token admin, id, boolean | `{ ok, claim }` |
| `gasPayClaim(token, claimId)` | token admin | `{ ok, claim, journalId }` — jurnal D 5200 / K 1100 + baris expense DENGAN `journalId` + `expenseAccount` (perbaikan celah duplikasi G3). |

Kategori → akun beban default pengeluaran: Gaji → 5300; Sewa/Listrik & Air/Transport/Lain-lain → 5200; Bahan baku → 5100.

## 6. POS & kasir

Sesi wajib dibuka dulu (hanya 1 sesi `open`). Checkout adalah SATU call server
(cek stok + kurangi stok + tx + pembayaran + jurnal + kupon/gift card/loyalitas +
hutang + SO + sesi) di bawah `LockService`.

| Fungsi | Parameter | Kembalian |
|---|---|---|
| `gasOpenPosSession(token, cashier, openingCash)` | token, nama kasir, kas awal | `{ ok, session }` |
| `gasClosePosSession(token, sessionId, closingCash)` | token, id sesi, kas akhir | `{ ok, session }` — `expectedCash = openingCash + cashSales − cashReturns`, `difference = closingCash − expectedCash`. |
| `gasPosCheckout(token, payload)` | token, lihat bawah | `{ ok, txId, total, change, journalId, soNumber, loyaltyEarned, customerName }` |
| `gasPosReturn(token, txId, items, reason, method)` | token, id tx, `[{productId, qty}]`, alasan, metode | `{ ok, returnId, total, journalId }` — qty retur ≤ qty beli − sudah diretur; poin dikurangi proporsional. |
| `gasPayReceivable(token, arId, method)` | token, id hutang, metode | `{ ok, journalId }` — pelunasan penuh. |

`payload` checkout:

```js
{ items: [{ productId, qty, isBundle }],
  customerId,            // wajib bila method 'later'
  method: 'cash'|'qris'|'transfer'|'debit'|'split'|'later',
  pays: [{ method, paid, tendered }],  // split: tepat 2 metode berbeda
  couponCode, giftCardCode, loyaltyPointsUsed,
  sessionId,             // sesi kasir yang terbuka
  ppnOn,                 // default dari settings.ppnOn
  cashier }
```

Hitung-hitungan (G1 Lampiran A): `effPrice = round(price × (1 − discount%/100))`;
`tax = ppnOn ? round(sub × 0.11) : 0`; kupon `min(diskon, sub+tax)`; kupon juga diperiksa `validFrom` di POS (sama seperti toko online); poin 1 poin = Rp100,
dapat `floor(totalAfterDisc / 10.000)`; gift card dipakai sebagai pembayaran, bukan diskon.
Jurnal: debit Kas/Bank/Piutang/Utang-Gift-Card; kredit Pendapatan 4100 + PPN 2200;
bila HPP > 0: debit HPP 5100 / kredit Persediaan 1300. PPN retur tidak dihitung
(dicatat Keuangan bila perlu — sesuai React).

## 7. Dokumen penjualan (quotation → SO → delivery → invoice)

| Fungsi | Parameter | Kembalian |
|---|---|---|
| `gasCreateQuotation(token, q)` | token, `{ customerId, pricelistId, validUntil, lines:[{productId,name,qty,price,discount}], taxOn }` | `{ ok, quotation }` — nomor `QUO-…`, status `Draft`, berlaku +14 hari default. |
| `gasConvertQuotationToSO(token, quotationId)` | token, id quotation | `{ ok, salesOrder }` — atomik; konversi kedua ditolak. |
| `gasCreateSalesOrder(token, so)` | token, `{ customerId, customerName, lines, taxOn, source, status }` | `{ ok, salesOrder }` — nomor `SO-…`. |
| `gasSetSOStatus(token, soId, status)` | token, id SO, salah satu `Quotation/Confirmed/Delivered/Invoiced/Done/Cancelled` | `{ ok, salesOrder }` — dropdown bebas (sesuai React). |
| `gasCreateDelivery(token, soId, lines, note)` | token, id SO, `[{productId, qty}]`, catatan | `{ ok, delivery }` — stok berkurang (kecuali dropship, FEFO lot); `deliveredQty` + `deliveryStatus` diperbarui; qty kirim ≤ sisa. SO `Cancelled`/`Quotation` diblokir. |
| `gasSetDeliveryStatus(token, deliveryId, status)` | token, id, `Siap/Dikirim/Selesai` | `{ ok, delivery }` — hanya maju satu langkah. |
| `gasCreateInvoiceFromSO(token, soId, dpAmount)` | token, id SO, DP (0 s.d. total) | `{ ok, invoice, journalId }` — satu SO satu invoice; SO `Cancelled`/`Quotation` diblokir. |
| `gasCreateInvoice(token, inv)` | token, `{ customer, customerId, total, desc, at, dueDate }` | `{ ok, invoice, journalId }` — jurnal penerbitan otomatis (D 1200 / K 4100). |
| `gasRecordInvoicePayment(token, invoiceId, amount, method, isDP)` | token, id invoice, nominal (≤ sisa), metode, checkbox DP | `{ ok, invoice, journalId, remaining }` |
| `gasSyncInvoiceJournals(token)` | token admin | `{ ok, made, failed }` — buatkan jurnal penerbitan untuk invoice yang belum punya. |
| `gasCustomerHistory(token, customerId)` | token, id pelanggan | `{ ok, customer, salesOrders, transactions, invoices, loyaltyPoints, totalBelanja }` (invoice tidak dijumlahkan ke total belanja). |
| `gasLeadScore(token, leadId)` | token, id lead | `{ ok, score }` (maks 100). |
| `gasConvertLeadToCustomer(token, leadId)` | token, id lead | `{ ok, customer }` — cari pelanggan by phone persis; lead → `Menang`. |

Status invoice dihitung (`invoiceDerived_`): `Dibayar` bila `paid ≥ total`;
`DP` bila `paid > 0` dan `isDP`; `Sebagian` bila `paid > 0`;
`Jatuh Tempo` bila lewat `dueDate` dan masih ada sisa; else `Menunggu`.
Jatuh tempo default = terbit + 14 hari.

## 8. Toko online & pesanan online

Checkout publik TANPA login. Stok TIDAK berkurang saat checkout — baru saat admin
menandai Dibayar (atomik: cek stok + kurangi stok + tulis tx).

| Fungsi | Parameter | Kembalian |
|---|---|---|
| `gasGetPublicStore()` | — (publik) | `{ ok, storeName, contactPhone, openingHours, heroTitle, heroSubtitle, heroImageUrl, promoBanner, promoBannerActive, featuredProductIds, couriers, isOnlineStoreActive, seoTitle, seoDescription, products }` — hanya produk `stock > 0`. |
| `gasStoreCheckout(order)` | `{ customerName, phone, address, items:[{id,qty}], couponCode, courierId ('ambil' = gratis), paymentMethod, draftId }` | `{ ok, order }` — nomor `ONL-YYYYMMDD-NNN`; PPN online selalu 0. Kupon diperiksa server: ada, aktif, `validFrom` (belum berlaku → ditolak), `expiresAt`, batas pakai. |
| `gasOnlineOrderPay(token, orderId)` | token, id pesanan | `{ ok, order, txId }` — hanya dari `Menunggu Bayar`; stok kurang → diblokir dengan daftar item. |
| `gasOnlineOrderShip(token, orderId, resi)` | token, id, nomor resi (wajib) | `{ ok, order }` — hanya dari `Dibayar`. |
| `gasOnlineOrderComplete(token, orderId)` | token, id | `{ ok, order }` — hanya dari `Dikirim`; membuat SO source `online` (bila gagal, pesanan tetap `Selesai`, `salesOrderCreated:false`). |
| `gasOnlineOrderCancel(token, orderId)` | token, id | `{ ok, order }` — dari `Menunggu Bayar`/`Dibayar`; bila sudah dibayar, stok dikembalikan + tx terkait `dibatalkan`. |
| `gasSaveAbandonedCart(cart)` | `{ id (id draf sesi), customerName, phone, items, subtotal, followedUp }` | `{ ok, cart }` — upsert per id draf. |
| `gasRecordClick(code)` | kode kampanye (`?ref=`) | `{ ok:true }` — dibatasi 500 terakhir. |

## 9. Inventori, gudang, pembelian, produksi

| Fungsi | Parameter | Kembalian |
|---|---|---|
| `gasReorderSuggestions(token)` | token | `{ ok, suggestions }` — stok ≤ minQty (aturan, else `minStock`); sheet `tk_reorder_suggestions` ikut diperbarui. |
| `gasReconcileStock(token)` | token | `{ ok, rows:[{productId,productName,systemStock,lotStock,diff,hasLots}] }` — `products.stock` tetap sumber kebenaran. |
| `gasTransferStock(token, productId, qty, fromWarehouseId, fromLocationId, toWarehouseId, toLocationId)` | token, … | `{ ok:true }` — FEFO lot asal, gabung lot tujuan, 2 stock move; total stok TIDAK berubah. |
| `gasApplyOpname(token, entries, opnameDate, warehouse, location)` | token, `[{productId, physicalStock, zone, lotId}]`, tanggal, gudang, lokasi | `{ ok, saved }` — produk + opname + moves + lot dalam SATU call. |
| `gasReceivePO(token, poId, receiveLines, note)` | token, id PO, `[{productId, qty}]`, catatan | `{ ok, po, receipt }` — qty terima dibatasi sisa (clamp); stok masuk HANYA di sini; dropship tidak masuk stok (SO ditandai `dropshipDelivered`). |
| `gasSetPOStatus(token, poId, status)` | token, id, `Draft/Terkirim/Diterima Sebagian/Diterima Penuh/Selesai/Dibatalkan` | `{ ok, po }` — `Selesai` hanya dari `Diterima Penuh`. |
| `gasRFQToPO(token, rfqId, supplierId)` | token, id RFQ, id pemasok pemenang | `{ ok, po }` — RFQ ditutup otomatis. |
| `gasCheapestPrice(productId)` | id produk | `{ ok, cheapest }` — harga valid termurah (lewat `validUntil` tidak dihitung). |
| `gasLatestSupplierPrice(supplierId, productId)` | id pemasok, id produk | `{ ok, latest }` |
| `gasCreateVendorBill(token, poId, dueDate, ppnOn)` | token, id PO, jatuh tempo, PPN Masukan? | `{ ok, bill, journalId }` — hanya porsi diterima yang belum ditagih; jurnal D 1300 (+2210) / K 2100. |
| `gasPayVendorBill(token, billId, amount, method, note)` | token, id tagihan, nominal (≤ sisa), `Kas`/`Bank` | `{ ok, bill, status, journalId }` — jurnal D 2100 / K 1100/1110. |
| `gasCreateBundle(token, bundle)` | token, `{ name, price, makeQty, items:[{productId,qty}] }` | `{ ok, bundle, warnings }` — komponen keluar stok (boleh minus, dengan peringatan); BoM paket dibuat otomatis. |
| `gasCreateBom(token, bom)` | token, `{ productId, name, lines }` | `{ ok, bom }` |
| `gasReviseBom(token, bomId, lines)` | token, id BoM, lines baru | `{ ok, bom }` — versi baru `version+1`, versi lama nonaktif. BoM paket tidak bisa direvisi di sini. |
| `gasCreateMO(token, mo)` | token, `{ bomId, qtyPlanned, dateStart, dateEnd, overhead }` | `{ ok, mo }` — nomor `MO-001`, status `Draft`. |
| `gasMoTransition(token, moId, action, payload)` | token, id MO, `confirm/start/complete/cancel`, `{ qtyProduced }` untuk complete | `{ ok, mo }` — confirm: cadangan (ditolak bila stok tersedia kurang); start: komponen keluar stok + jurnal D 5100 / K 1300; complete: produk jadi masuk stok + HPP/unit + jurnal D 1300 / K 5100+5200; cancel: Berjalan → komponen kembali + jurnal pembalik. |

Valuasi: AVCO (rata-rata tertimbang riwayat pembelian; fallback `buyPrice`/`cost`).
`availableStock` = stok − cadangan MO lain (Dikonfirmasi/Berjalan) — dihitung, bukan disimpan.

## 10. HR & karyawan

Absensi: SATU tabel `absen` (bentuk rekaman G5 §2; kolom lama `in`/`out` tetap ditulis
untuk kompatibilitas adapter).

| Fungsi | Parameter | Kembalian |
|---|---|---|
| `gasCheckIn(token, payload)` | token, `{ photoFileId (Drive), lat, lng }` — admin boleh tambah `employeeId` | `{ ok, record, lateMinutes }` — selfie wajib; GPS wajib bila lokasi toko sudah diatur (di luar radius → ditolak); satu check-in/hari; terlambat vs jam shift hari itu. |
| `gasCheckOut(token, payload)` | token, `{ photoFileId, lat, lng }` | `{ ok, record, durationMinutes }` — butuh check-in hari itu. |
| `gasRecordIzinAdmin(token, employeeId, date, note)` | token admin, id pegawai, tanggal, keterangan | `{ ok, record }` — rekaman `status:'izin'`. |
| `gasLeaveApply(token, leave)` | token, `{ type:'izin'/'cuti'/'sakit'/'dinas', startDate, endDate, reason, employeeId (admin saja) }` | `{ ok, leave }` — `days` inklusif; cuti melebihi sisa saldo ditolak; ajuan `menunggu` tumpang tindih ditolak. |
| `gasLeaveDecide(token, leaveId, approve)` | token admin, id, boolean | `{ ok, leave }` — saldo dicek ULANG saat menyetujui. |
| `gasLeaveBalances(token, year)` | token, tahun | `{ ok, year, balances }` — `totalDays = min(annualTotal, bulanMasaKerja × accrualPerMonth)`; hanya `cuti` disetujui yang memotong saldo. **Putaran 2: token pegawai hanya mengembalikan saldo miliknya.** |
| `gasCreateContract(token, contract)` | token admin, `{ employeeId, type, startDate, endDate, baseSalary, allowance }` | `{ ok, contract }` — kontrak aktif lama pegawai yang sama otomatis diakhiri. |
| `gasPayrollCompute(token, month)` | token, `YYYY-MM` | `{ ok, month, slips }` — kontrak aktif menang (else hadir × tarif harian jabatan); lembur dibulatkan 0,5 jam; tarif/jam = gaji pokok/173 × pengali (atau tarif tetap); denda telat per kejadian. Slip disimpan ke sheet `gaji` (id `<employeeId>-<YYYY-MM>`). |
| `gasPayrollSetAdjustments(token, employeeId, month, bonus, potonganLain)` | token admin, … | `{ ok, slip }` — bonus/potongan DISIMPAN (tidak hilang saat reload). |
| `gasRecruitHire(token, applicantId)` | token admin, id pelamar | `{ ok, employee, pinAwal, note }` — hanya dari tahap `Diterima`; PIN awal acak 4 digit (bukan 1234) langsung di-hash; **PIN awal hanya dikembalikan sekali di respons ini** — sampaikan ke pegawai, jangan simpan di halaman. |

Foto selfie: kompres di klien (~150 KB, sisi maks 1024, seperti `kompresFoto` React),
unggah via `gasUploadDrive()`, kirim `photoFileId`-nya ke `gasCheckIn`/`gasCheckOut`.
Jarak dihitung server (haversine) dari `settings.officeLat/officeLng/officeRadius`.

## 11. Pemasaran, pengaturan, laporan, API lokal

| Fungsi | Parameter | Kembalian |
|---|---|---|
| `gasBuildCampaignQueue(token, payload)` | token, `{ campaignId, channel:'WhatsApp'/'Email'/'SMS', segment:'semua'/'pernah_beli'/'belum_beli', message }` | `{ ok, created, skipped }` — penerima tanpa HP (WA/SMS) / tanpa email dilewati. Status `terkirim` = link sudah dibuka, BUKAN konfirmasi sampai. SMS tidak pernah bisa terkirim. |
| `gasCampaignMarkSent(token, queueId, sentVia)` | token, id antrean, keterangan | `{ ok, queue }` |
| `gasCampaignMarkFailed(token, queueId)` | token, id antrean | `{ ok, queue }` |
| `gasWaLink(phone, text)` | nomor HP, pesan | `{ ok, url }` — `https://wa.me/62...?text=...` |
| `gasGetSettings(token)` | token | `{ ok, settings }` (map key→value) |
| `gasSetSetting(token, key, value)` | token admin, key, value | `{ ok:true }` |
| `gasGetWebsiteSettings()` | — | `{ ok, website }` |
| `gasSaveWebsiteSettings(token, obj)` | token admin, objek pengaturan website | `{ ok, website }` — satu baris `site`. |
| `gasDashboard(token)` | token | `{ ok, penjualanHariIni, jumlahTransaksiHariIni, totalPenjualan, belumDibayar, labaBersih, jumlahPelanggan, lowStock, outOfStock }` |
| `gasSalesSummary(token, start, end)` | token, periode | `{ ok, omzet, labaKotor, pengeluaran, labaBersih, labaKas, jumlahTransaksi, itemTerjual, produkTerlaris }` — tiga definisi laba dibedakan labelnya (lihat SKEMA-SHEETS.md). |
| `gasAuditLog(token, filters)` | token admin, `{ from, to, user, action, entity }` | `{ ok, rows }` — terbaru dulu, maks 500 entri. |
| `gasClearAuditLog(token)` | token admin | `{ ok:true }` |
| `gasApiGetProducts(token)` | token | `{ ok, products:[{id,name,emoji,price,discount,effPrice,stock,minStock}] }` |
| `gasApiCreateSale(token, sale)` | token, `{ items:[{productId,qty}], method }` | `{ ok, txId, total, ... }` — memakai sesi kasir terbuka (atau membuka sesi darurat). **Butuh login** (beda dari React tanpa auth). |
| `gasApiGetReports(token, period)` | token, `'day'`/`'week'` | ringkasan `gasSalesSummary` minggu/hari berjalan. |

## 12. Portal pelanggan (`gasPortalData` + `gasMe`)

Satu-satunya jalur baca peran `portal`. Data difilter di SERVER berdasar
`customerId` dari sesi — halaman tidak lagi memfilter sheet mentah di klien.

| Fungsi | Parameter | Kembalian |
|---|---|---|
| `gasPortalData(token)` | token portal | `{ ok, customer:{id,name,phone,email,pricelistId,note}, quotations, salesOrders, deliveries, invoices, payments, loyaltyPoints, totalTagihanSisa }` — invoice membawa `derivedStatus` / `paid` / `remaining` / `dueDate` / `daysOverdue` (turunan server); `payments` = entri `payments` dari invoice miliknya saja (urut tanggal terbaru dulu). Token admin/pegawai/palsu → ditolak. |
| `gasMe(token)` | token | Lihat §3. Untuk portal: `{ ok, role:'portal', customerId, name }`. |

Probe auth halaman portal memakai `gasPortalData` — `gasGetSettings` tetap menolak peran portal (jangan diubah).

## 13. Yang TIDAK bisa dites tanpa deployment GAS sungguhan

Lihat laporan pembangunan (bagian Tes). Ringkas: perilaku nyata `HtmlService`
(file HTML belum dibuat), `DriveApp` (folder/file sungguhan), `Session.getActiveUser()`,
zona waktu server, `LockService` antar-eksekusi bersamaan, dan sinkron ujung-ke-ujung
dengan aplikasi React (`gas-adapter.js`) hanya bisa dibuktikan setelah deploy Web App.
