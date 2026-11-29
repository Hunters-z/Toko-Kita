# G2 — Inventarisasi Modul Inventori, Produksi & Pembelian (untuk build GAS)

> Sumber: `src/pages/` (Inventory, Warehouses, Lots, StockMoves, StockOpname,
> Bundles, Manufacturing, Purchases, Suppliers, RFQ, SupplierPrices,
> VendorBills, SupplyChain) + `src/lib/inventory.js`, `stock.js`,
> `purchase.js`, `production.js`, `store.js`. Rute dari `src/App.jsx`.
> Status: **HANYA inventarisasi (baca + tulis spek)** — tidak ada file
> `src/` atau `google-apps-script/` yang diubah.
> Tanggal inventarisasi: 2026-11-28.

## 0. Model data lintas modul (wajib dipahami sebelum build GAS)

### 0.1 Dua lapis penyimpanan di React (di GAS ini jadi sheet-sheet)

| Lapis | Isi | Kunci localStorage / field DB |
|---|---|---|
| DB utama `toko_kita_db_v1` (via `loadDB`/`saveDB`) | `products`, `suppliers`, `purchases` (PO), `bundles`, `opname`, `settings` | satu JSON |
| Key terpisah (via `erpModulesStore` `getStore`/`setStore`) | gudang, lokasi, lot, reorder, stock moves, RFQ, receipt, vendor bill, harga pemasok, jurnal, BoM, MO, WO, work center | `tk_warehouses`, `tk_locations`, `tk_lots`, `tk_reorder_rules`, `tk_reorder_suggestions`, `tk_stock_moves`, `tk_rfqs`, `tk_receipts`, `tk_vendor_bills`, `tk_supplier_prices`, `tk_journal`, `tk_boms`, `tk_mos`, `tk_work_orders`, `tk_work_centers` |

**Aturan emas: `products.stock` adalah sumber kebenaran jumlah stok.**
Lot, gudang, dan cadangan MO hanyalah rincian di atasnya. Bila lot tidak
lengkap, selisihnya ditampilkan apa adanya (lihat §2, `reconcileStock`) —
tidak disembunyikan.

### 0.2 Produk (dipakai semua halaman)

`products[]`: `{ id, name, emoji, price, stock, minStock, discount,
barcode?, code?, sku?, buyPrice?, cost? }`.
`barcode`/`code`/`sku` hanya dipakai pencocokan scan opname (§5) — tidak ada
halaman yang mengelolanya secara eksplisit. `cost` di produk jadi diisi HPP
terakhir dari MO selesai (§7).

### 0.3 Valuasi — AVCO (yang dipakai tampilan); FIFO (hanya helper)

- **AVCO** (`getAverageCost`): rata-rata tertimbang dari riwayat pembelian
  produk itu — semua item PO (`db.purchases[].items`) dengan `qty>0` dan
  `cost>0`, diurutkan tanggal. Fallback: `product.buyPrice ?? product.cost ?? 0`.
- Nilai persediaan produk = `stock × AVCO`; total nilai = jumlah semua produk.
- **FIFO** (`getFifoCost`): ada di `lib/inventory.js` (ambil dari pembelian
  tertua dulu, sisa fallback AVCO), tapi **tidak ada halaman yang menampilkan
  valuasi FIFO** — semua tampilan memakai AVCO.
- Biaya komponen bundle/MO juga memakai AVCO; komponen yang belum pernah
  dibeli → `hasCost=false`, biaya 0, ditandai "harga beli belum diketahui".

### 0.4 Jejak stok — satu-satunya jalur perubahan stok yang benar

`applyStockChanges(db, changes)` (stock.js) = ubah `products.stock`
(dibatasi bawah 0, `Math.max(0, …)`) **+** catat stock move. Semua modul
(POS, Pembelian, Produksi, Opname, retur, delivery) wajib lewat sini agar
jejak selalu tercatat. Bentuk move: §4.

### 0.5 Alur besar antar halaman

```
Saran reorder (Inventori/RFQ) → RFQ → PO Draft → Terkirim → Terima (stok masuk)
  → Vendor Bill → Bayar (jurnal hutang)
Stok masuk juga dari: MO selesai (produk jadi), opname (koreksi ±)
Stok keluar: penjualan (FEFO lot), transfer gudang, MO berjalan (komponen),
  bundle dibuat, opname (koreksi −)
```

---

## 1. Inventori — `/inventori` (`Inventory.jsx`)

**Tujuan:** Ringkasan + daftar produk dengan stok, nilai persediaan (AVCO),
peringatan restock, dan lot/kedaluwarsa per produk. Tambah produk cepat.

**Tabel & field:**
- `products` (lihat §0.2). `minStock` produk dipakai sebagai batas bila
  tidak ada aturan reorder.
- `tk_reorder_rules`: `{ id, productId, minQty, reorderQty, supplierId }`
  (dikelola lib; tidak ada UI CRUD aturan di halaman ini).
- `tk_reorder_suggestions` (dihitung ulang tiap render via
  `refreshReorderSuggestions(db)`): `{ id, productId, productName,
  currentStock, minQty, suggestedQty, supplierId, supplierName, date,
  status:'baru' }`.
- `tk_lots` (baca saja, maks 3 lot per produk ditampilkan).

**Aksi & hitungan:**
- KPI: Total Nilai Persediaan (AVCO, §0.3) · Perlu Reorder (jumlah saran) ·
  Lot Mendekati Kedaluwarsa (jumlah `getExpiringLots()`).
- Saran reorder: produk dengan `stok <= minQty` (aturan, else `minStock`).
  `suggestedQty` = `reorderQty` aturan, else `max(1, minQty − stok + 1)`.
  Saran yang stoknya pulih otomatis hilang (dihitung ulang, bukan tersimpan
  permanen).
- Status produk: **Restock** bila `stok <= minQty`, else **Aman**.
- Lot per produk: nomor lot, serial, qty, tanggal kedaluwarsa; peringatan
  merah bila sisa ≤ 30 hari (`EXPIRY_WARNING_DAYS = 30`), label
  "kedaluwarsa" bila sudah lewat.
- Stok per gudang per produk dihitung dari lot (`getStockByWarehouse`).
- Tambah produk (form bawah): nama, harga, stok, min. stok → `id:'p'+Date.now()`.
- Scan barcode: `BarcodeScannerModal` → hasil scan diisikan sebagai **nama**
  produk di form (bukan pencocokan stok).

**Filter/pencarian:** Filter dropdown gudang — hanya produk yang punya
qty lot > 0 di gudang itu. Tidak ada pencarian teks / sortir kolom.

**Validasi:** Nama, harga, stok wajib (HTML `required`); harga/stok
dikonversi angka (`+value`).

**Tidak bisa sama di GAS:** Saran reorder dihitung ulang tiap render React;
di GAS harus dihitung server-side tiap load (atau sheet turunan). Scan
barcode butuh kamera (`getUserMedia`) — di halaman GAS (iframe Apps Script)
akses kamera sering diblokir/butuh izin; sediakan fallback ketik kode manual.

---

## 2. Gudang & Lokasi — `/gudang` (`Warehouses.jsx`)

**Tujuan:** CRUD gudang + lokasi (rak/bin) + pindah stok antar gudang/lokasi
(FEFO) + deteksi selisih stok lot vs stok produk.

**Tabel & field:**
- `tk_warehouses`: `{ id, name, code, address, active }`. Gudang default
  otomatis dibuat bila kosong: `{ id:'wh-utama', name:'Gudang Utama',
  code:'GUD-UTAMA', active:true }`.
- `tk_locations`: `{ id, warehouseId, name, code }`.
- `tk_lots` (baca): total unit per gudang = Σ `qty` lot di gudang itu.

**Aksi & hitungan:**
- Tambah gudang (nama wajib) · aktif/nonaktifkan (toggle `active`) · hapus.
- Tambah/hapus lokasi (pilih gudang dulu; lokasi difilter per gudang).
- **Pindah stok** (`transferStock`): produk, qty, gudang/lokasi asal →
  gudang/lokasi tujuan. Lot diambil dari gudang asal secara **FEFO**
  (paling dekat kedaluwarsa dulu); lot tujuan digabung bila nomor lot +
  gudang + lokasi sama, else lot baru (nomor lot, serial, expiry ikut).
  Menulis **2 stock move tipe `delivery`** (keluar −qty, masuk +qty).
  **Total stok produk TIDAK berubah** — hanya lokasi yang pindah.
- **Rekonsiliasi** (`reconcileStock`): per produk `{ systemStock
  (products.stock), lotStock (Σ lot), diff, hasLots, perWarehouse }`.
  Bila `hasLots && diff ≠ 0` tampil banner kuning; teks tegas: stok produk
  di DB utama tetap sumber kebenaran.

**Filter/pencarian:** Tidak ada (daftar gudang/lokasi apa adanya).

**Validasi:**
- Hapus gudang ditolak bila: itu gudang terakhir, atau masih ada lot
  `qty>0` di gudang itu ("Pindahkan dulu stoknya"). Hapus lokasi ditolak
  bila masih ada lot `qty>0` di lokasi itu. Hapus gudang ikut menghapus
  lokasinya.
- Transfer ditolak bila: qty ≤ 0; asal = tujuan (gudang + lokasi sama);
  stok lot di gudang asal kurang (pesan menyebut kekurangan unit).

**Tidak bisa sama di GAS:** Transfer adalah operasi multi-tulis (kurangi lot
asal + tambah/gabung lot tujuan + 2 move) yang di React sinkron seketika.
Di GAS (tanpa transaksi, `doPost` per aksi) harus jadi **satu call server
yang mengerjakan semuanya** — jangan dipecah jadi beberapa `google.script.run`
berurutan, rawan setengah jalan.

---

## 3. Lot, Serial & Kedaluwarsa — `/lot` (`Lots.jsx`)

**Tujuan:** Catat lot/serial per produk + peringatan kedaluwarsa. Prinsip
**FEFO**: saat penjualan/pengiriman, lot yang paling dekat kedaluwarsa
keluar dulu.

**Tabel & field:**
- `tk_lots`: `{ id, productId, lotNumber, serialNumber, qty, expiryDate,
  warehouseId, locationId }`. `serialNumber` & `expiryDate` opsional.

**Aksi & hitungan:**
- Tambah lot (produk, nomor lot, serial, qty, tgl kedaluwarsa, gudang,
  lokasi). **Menambah lot TIDAK mengubah `products.stock`** — lot hanya
  rincian; selisihnya muncul di rekonsiliasi §2.
- Hapus lot (tanpa validasi/penghalang di UI).
- Banner: jumlah lot kedaluwarsa + mendekati kedaluwarsa (≤ 30 hari),
  rincian maks 5 lot.
- Status per lot: **Kedaluwarsa** (sisa hari < 0) · **N hari lagi**
  (sisa ≤ 30) · **Aman**. `daysLeft = ceil((expiry − hari ini)/86400000)`.
- Daftar diurutkan expiry menaik (tanpa expiry = paling akhir) — ini urutan
  FEFO.
- FEFO lib (`pickFefoLots(productId, qty, warehouseId?)` → `{ picked:
  [{lot, qty}], shortfall }`; `consumeLots(picked)` mengurangi qty lot)
  dipakai penjualan/pengiriman & transfer — bukan oleh halaman ini langsung.
  Catatan halaman: lot kedaluwarsa sebaiknya tidak dijual; keluarkan lewat
  opname/penyesuaian.

**Filter/pencarian:** Filter dropdown produk saja. Tidak ada filter gudang /
status / pencarian teks.

**Validasi:** Produk + nomor lot wajib. Qty `max(0, …)`. Tidak ada cek
duplikasi nomor lot.

**Tidak bisa sama di GAS:** Tidak ada — ini CRUD sheet sederhana. Yang
perlu dijaga: logika FEFO (`pickFefoLots`) harus hidup di server GAS
(Code.gs), bukan dihitung di HTML, supaya penjualan/POS GAS memakainya
konsisten.

---

## 4. Jejak Pergerakan Stok — `/jejak-stok` (`StockMoves.jsx`)

**Tujuan:** Audit trail / traceability **baca-saja**: setiap perubahan stok
tercatat siapa, dari–ke mana, lot apa, referensi apa.

**Tabel & field:**
- `tk_stock_moves`: `{ id, date (ISO), productId, productName, qty
  (bertanda: + masuk / − keluar), type, ref, from, to, lot, user }`.
- Tipe (`MOVE_TYPE_LABELS`): `sale` Penjualan · `purchase` Pembelian ·
  `opname` Opname · `production` Produksi · `return` Retur ·
  `delivery` Pengiriman / Pindah Gudang · `adjustment` Penyesuaian.
  Tambahan dari lib produksi: `subcontract` = Penitipan (subkontrak, §7).
- `user` dari sesi: Admin / nama pegawai (`currentUserName` — baca
  `localStorage tk_admin_session` / `tk_session`).

**Aksi & hitungan:**
- Tidak ada aksi tulis. KPI: Total Pergerakan (jumlah baris terfilter) ·
  Stok Masuk (Σ qty>0) · Stok Keluar (Σ |qty<0|).
- **Unduh CSV** (`jejak-stok-YYYY-MM-DD.csv`), kolom:
  Tanggal, Produk, Qty, Tipe, Ref, Dari, Ke, Lot, Pengguna.
  Keamanan: sel teks yang diawali `= + - @ | %` (setelah spasi/tab) diawali
  `'` agar spreadsheet tidak mengeksekusinya sebagai formula (CSV injection);
  angka murni dibiarkan; semua teks di-quote ganda.
- Urutan terbaru dulu (`.reverse()`).

**Filter/pencarian:** Rentang tanggal (dari–sampai) · produk · tipe ·
gudang (cocok substring pada gabungan `from + to` — berbasis **nama**,
bukan ID) · tombol Reset filter.

**Validasi:** Tidak ada (baca-saja).

**Tidak bisa sama di GAS:** Jejak "mulai tercatat sejak fitur dipasang;
pergerakan sebelum itu tidak punya riwayat dan tidak bisa dipulihkan"
— sama di GAS: migrasi data lama tidak membawa jejak. Kolom `user` di
React berasal dari localStorage sesi; di GAS harus dari
`Session.getActiveUser()` (sering kosong) atau input manual — putuskan
sebelum build. Unduh CSV di GAS: generate string CSV server-side lalu
unduh via Blob di HTML (bisa), bukan `Blob` lokal murni.

---

## 5. Stock Opname — `/stock-opname` (`StockOpname.jsx`)

**Tujuan:** Hitung fisik stok per zona, bandingkan dengan stok sistem,
**langsung koreksi** stok + lot + tulis jejak.

**Tabel & field:**
- `db.opname[]`: `{ id, date, productId, productName, systemStock,
  physicalStock, diff, zone, warehouse (nama), location (nama),
  lotId, status:'applied' }`.
- Input sementara (state, tidak tersimpan sebelum Simpan): `entries[productId]
  = { physicalStock, zone, lotId }`.
- Zona: string bebas, dibuat ad-hoc oleh user (`DEFAULT_ZONES = []` —
  tidak ada zona bawaan); tombol chip per zona + "Semua Zona".
- Konteks opname: `opnameDate` (default hari ini), gudang + lokasi
  (dropdown; lokasi difilter per gudang).

**Aksi & hitungan:**
- `diff = physical − system` per produk (badge hijau 0 / biru + / merah −).
- Scan barcode: cocokkan kode ke `product.barcode || product.code ||
  product.sku`; ketemu → buat entri (isi fisik kosong, tinggal diketik);
  tidak ketemu → toast error.
- **Simpan & Koreksi Stok** (satu tombol, tanpa draft/persetujuan):
  1. `products.stock = physicalStock` untuk semua produk yang diinput.
  2. Simpan record opname (`status:'applied'`).
  3. Per record dengan `diff ≠ 0`: tulis stock move tipe `opname`
     (`qty: diff`, `ref: 'Opname YYYY-MM-DD'`, `from/to` = gudang/lokasi
     sesuai arah selisih); bila lot dipilih, `lot.qty = max(0, lot.qty +
     diff)`.
  4. Kosongkan input.
- Riwayat: 10 opname terakhir (terbaru dulu): nama produk, zona ·
  gudang/lokasi · Sistem → Fisik · diff.

**Filter/pencarian:** Pencarian teks (nama produk, barcode, code) ·
filter zona (hanya produk yang belum diinput / diinput di zona aktif).
Tidak ada filter tanggal/gudang pada riwayat.

**Validasi:** Simpan tanpa item → toast "Tidak ada item yang diinput".
Input fisik `min=0`; kosong dianggap 0 (`parseInt(...) || 0`) — **hati-hati:
produk yang tidak sengaja terisi 0 akan mengoreksi stok jadi 0**.
Tidak ada validasi selisih besar / persetujuan atasan / kunci periode.

**Tidak bisa sama di GAS:** Sheet `opname` yang sudah ada di GAS
(`Code.gs`: `['id','date','productId','productName','systemStock',
'physicalStock','diff','status']`) **kurang kolom** `zone`, `warehouse`,
`location`, `lotId` — harus ditambah. Scan barcode: lihat catatan kamera
§1. Simpan opname adalah multi-tulis (produk + opname + moves + lot) —
harus satu call server atomik-ish (§2).

---

## 6. Produksi & Paket (Bundle) — `/produksi` (`Bundles.jsx`)

**Tujuan:** Buat paket/racikan dari komponen: komponen langsung keluar stok,
paket masuk stok dan muncul di Kasir.

**Tabel & field:**
- `db.bundles[]`: `{ id, name, price, items: [{ productId, qty }], stock }`.
- BoM paket otomatis di `tk_boms` dengan `productId = 'bundle:<bundleId>'`
  (`syncBundleBom`) — dipakai halaman Manufaktur (§7).

**Aksi & hitungan:**
- Buat paket: nama, harga jual, jumlah buat (default 10), komponen
  (produk + qty per paket, bisa tambah/hapus baris).
- Saat simpan: tiap komponen `stock −= qty × jumlah buat`
  (**boleh minus** — hanya peringatan teks "Stok komponen akan menjadi
  minus bila tetap diproduksi"; tombol tetap jalan).
- Biaya komponen/paket = Σ `qty × AVCO` komponen (`bundleComponentCost`);
  bila sebagian komponen belum pernah dibeli → tampil "sebagian harga beli
  belum diketahui". Margin = `harga jual − biaya`.
- Daftar "Paket aktif (muncul di Kasir)": kartu per paket — harga, komposisi,
  stok paket, biaya, margin, info BoM (`v{n}` / "—").

**Filter/pencarian:** Tidak ada.

**Validasi:** Nama wajib + minimal 1 komponen (tombol diam bila tidak
terpenuhi — tanpa pesan error). Tidak ada validasi stok cukup (minus
diperbolehkan, lihat atas). **Tidak ada ubah/hapus paket di UI.**

**Tidak bisa sama di GAS:** Tidak ada yang istimewa — CRUD + pengurangan
stok. Catatan: pengurangan stok komponen di sini **tidak menulis stock
move** (langsung `db.products.map`, tanpa `applyStockChanges`) — di GAS
putuskan: samakan perilaku (tanpa jejak) atau perbaiki dengan menulis
move tipe `production` (disarankan, tapi itu perubahan perilaku — tandai).

---

## 7. Manufaktur — `/manufaktur` (`Manufacturing.jsx`, 5 tab)

**Tujuan:** Produksi formal ala Odoo: BoM berversi → MO → Work Order →
Costing/HPP → Jurnal. Ini modul paling kompleks di G2.

### 7.1 Tab BoM (Bill of Materials)

- `tk_boms`: `{ id, productId, name, version, active, lines:
  [{ productId, qty }], createdAt, updatedAt }`.
- Buat BoM: produk jadi + komponen (qty per unit). Komponen tidak boleh
  produk jadinya sendiri; harga komponen tampil AVCO / "harga beli belum ada".
- **Revisi = versi baru**: `reviseBom` membuat BoM baru `version+1` dan
  menonaktifkan versi lama (riwayat tersimpan, tidak dihapus). BoM paket
  (`productId` diawali `bundle:`) tidak bisa diubah dari sini.
- Biaya bahan/unit (`bomCostPerUnit`): Σ `qty × componentUnitCost`
  (rekursif sub-BoM bila komponen punya BoM sendiri, dengan pelindung
  siklus `visited`).
- Daftar: semua versi (terbaru dulu), badge `v{n} · aktif`, biaya/unit,
  harga jual produk, tanggal dibuat.

### 7.2 Tab MO (Manufacturing Order)

- `tk_mos`: `{ id, code ('MO-001' dst, nomor urut jumlah MO),
  bomId, productId, productName, qtyPlanned, qtyProduced,
  dateStart, dateEnd, status, reserved, overhead,
  components: [{ productId, qtyNeeded, qtyConsumed, unitCost, hasCost }],
  createdAt, updatedAt, unitCost?, totalCost? }`.
- Status: `Draft`, `Dikonfirmasi`, `Berjalan`, `Selesai`, `Dibatalkan`.
- **Alur + efek stok/jurnal:**
  1. **Buat MO** dari BoM aktif: qty rencana, tgl mulai/selesai, overhead
     (Rp). `qtyNeeded = qty komponen × qtyPlanned`; `unitCost` dikunci dari
     AVCO saat itu.
  2. **Konfirmasi** (Draft → Dikonfirmasi): komponen **dicadangkan**
     (`reserved=true`), stok fisik **belum** berkurang. **Ditolak bila stok
     tersedia tidak cukup** (pesan + daftar kekurangan).
  3. **Mulai produksi** (Dikonfirmasi → Berjalan): komponen **keluar stok**,
     move tipe `production` per komponen, jurnal: **HPP 5100 (D) /
     Persediaan 1300 (K)** sebesar biaya komponen. `qtyConsumed = qtyNeeded`.
  4. **Selesaikan** (Berjalan → Selesai, input hasil unit, default =
     qty rencana): produk jadi **masuk stok** (produk dibuat otomatis bila
     belum ada di katalog, harga jual dari produk BoM / 0); HPP/unit =
     total biaya / hasil; `products[].cost` produk jadi diupdate ke HPP
     itu; move `production` +qty; jurnal: **Persediaan 1300 (D) /
     HPP 5100 (K) komponen / Beban Operasional 5200 (K) operasi+overhead**.
  5. **Batalkan**: Draft/Dikonfirmasi → lepas cadangan saja. Berjalan →
     komponen **dikembalikan ke stok** + move + jurnal pembalik
     (Persediaan D / HPP K). Selesai/Dibatalkan tidak bisa dibatalkan.
- **Cadangan & ketersediaan:** `availableStock = stok − Σ cadangan MO lain
  (status Dikonfirmasi/Berjalan, dikurangi yang sudah terpakai)`.
  `moShortages` = komponen yang `available < qtyNeeded`. Peringatan merah
  per komponen bila kurang.
- Transisi status dijaga ketat (hanya dari status yang benar; pesan error
  bila tidak).

### 7.3 Tab Work Order

- `tk_work_orders`: `{ id, moId, name, sequence, workCenterId, assignee,
  status, hoursPlanned, hoursActual, hourlyRate, subcontract,
  supplierId, subcontractCost, startedAt, finishedAt, createdAt }`.
- Status WO: `Menunggu`, `Berjalan`, `Selesai`, `Dibatalkan`.
- Buat tahap per MO (pilih MO dulu; MO yang Dibatalkan tidak muncul):
  nama tahap (cth. potong → rakit → kemas), work center (tarif/jam
  otomatis terisi dari work center), penanggung jawab (dropdown pegawai
  `db.employees`), jam rencana, tarif/jam.
- **Subkontrak**: checkbox → pilih pemasok + biaya subkontrak. Barang ke
  pemasok dicatat sebagai **penitipan** (move tipe `subcontract`, keluar
  lalu masuk kembali), **bukan penjualan**.
- Jalankan: Menunggu → Mulai → Selesai (input jam aktual, default jam
  rencana) / Batal. Hapus WO (tombol X, tanpa konfirmasi).
- Biaya WO (`workOrderCost`): subkontrak → `subcontractCost`; else
  `hoursActual × hourlyRate`.

### 7.4 Tab Work Center

- `tk_work_centers`: `{ id, name, capacity, hourlyRate, notes }`.
- CRUD tambah + hapus (tanpa ubah). Hapus tanpa cek pemakaian di WO.

### 7.5 Tab Costing & Jurnal

- Pilih MO → rincian: Biaya komponen (AVCO) · Biaya operasi (Σ WO:
  tarif×jam aktual + subkontrak) · Overhead · **Total biaya** ·
  **HPP/unit** · Harga jual/unit · Selisih (margin/unit).
  Default MO terpilih: MO pertama berstatus Selesai, else MO pertama.
- **Jurnal produksi** (`tk_journal`, `source='production'`): memo, tanggal,
  ref (kode MO), baris `{ account, accountName, debit, credit }`.
  Akun: **1300 Persediaan · 5100 HPP · 5200 Beban Operasional**.
  Jurnal dibuat otomatis saat MO mulai/selesai/dibatalkan-setelah-berjalan.
- Jejak pergerakan stok produksi: 30 terakhir, badge Produksi/Penitipan.

**Filter/pencarian:** Tidak ada di semua tab (daftar apa adanya).

**Validasi:** MO: BoM wajib, qty rencana > 0. WO: MO + nama tahap wajib.
BoM: produk jadi + ≥1 komponen wajib. Semua transisi status dijaga
(lihat §7.2). Kekurangan stok memblokir konfirmasi & mulai MO — tapi
**tidak** memblokir pembuatan MO (Draft boleh dibuat walau stok kurang).

**Tidak bisa sama di GAS:**
- Ini modul dengan state machine + cadangan stok + jurnal double-entry
  terbanyak. Semua transisi MO harus jadi **satu call server per aksi**
  (cek stok → ubah stok → move → jurnal → status MO) — tanpa itu, stok
  dan jurnal mudah tidak konsisten (khususnya di Spreadsheet yang
  diedit dua orang bersamaan; `LockService` wajib).
- Nomor MO (`MO-001` dari jumlah MO) rawan duplikat bila dua MO dibuat
  bersamaan — di GAS pakai counter di sheet / `PropertiesService`.
- Sub-BoM rekursif + pelindung siklus harus diimplementasi server-side.
- `availableStock` (stok − cadangan) adalah angka turunan — jangan simpan
  sebagai kolom, hitung tiap baca.

---

## 8. Pembelian (PO) — `/pembelian` (`Purchases.jsx`)

**Tujuan:** Purchase Order: buat → kirim → terima bertahap (stok masuk
hanya di sini) → selesai; plus dropship.

**Tabel & field:**
- `db.purchases[]` (PO): `{ id, supplierId, date, items:
  [{ productId, qty, cost, receivedQty }], total, status,
  isDropship, salesOrderId, notes, rfqId? }`.
- `tk_receipts`: `{ id, poId, supplierId, date, items:
  [{ productId, qty, cost }], total, isDropship, salesOrderId, note }`.
- `tk_sales_orders` (baca; fallback `tk_sales`): sales order pelanggan
  untuk dropship.

**Status PO:** `Draft`, `Terkirim`, `Diterima Sebagian`, `Diterima Penuh`,
`Selesai`, `Dibatalkan`. Status **diturunkan** (`derivePOStatus`) dari
`receivedQty`: semua diterima → Penuh; sebagian → Sebagian; 0 → Draft/
Terkirim. PO lama berstatus `Diterima` dinormalisasi jadi `Diterima Penuh`
(`receivedQty = qty`).

**Alur:**
1. **Buat PO Draft**: pemasok (boleh kosong → "Umum"), baris barang
   (produk, qty, harga beli), total = Σ `qty × cost` (live di tombol
   simpan). Hint per baris: harga termurah tercatat
   (`cheapestPriceFor` + nama pemasok + min. qty).
2. **Kirim PO** (Draft → Terkirim). Hanya ganti status — **tidak ada
   pengiriman email/surat aktual**.
3. **Terima Barang** (Terkirim / Diterima Sebagian): input qty terima per
   baris, **dibatasi sisa** (`qty − receivedQty`, clamp 0..sisa di input
   dan di lib); catatan opsional. `receivePO`:
   - tambah `receivedQty`, update status turunan;
   - simpan receipt;
   - **stok masuk** via `applyStockChanges` (move tipe `purchase`,
     `from` = nama pemasok, `ref` = PO id) — **stok HANYA berubah di sini,
     bukan saat PO dibuat**;
   - **Dropship**: barang **TIDAK masuk stok**; sales order terkait
     ditandai `dropshipDelivered=true` (+ `dropshipReceiptId`).
4. **Tandai Selesai** (hanya dari Diterima Penuh). **Batalkan** (hanya
   Draft/Terkirim; PO Diterima Penuh/Selesai tidak bisa batal).
5. PO yang sudah diterima (sebagian/penuh/selesai) → tombol **Buat Tagihan**
   (link ke `/tagihan-pemasok`, §12).

**Filter/pencarian:** Tidak ada (riwayat PO terbaru dulu, progress bar
terima per baris).

**Validasi:** PO butuh ≥1 baris (tombol simpan nonaktif bila kosong).
Terima: qty 0 / PO tidak ditemukan / PO Dibatalkan/Selesai → error
("Tidak ada barang yang diterima"). Qty terima melebihi sisa dipotong
otomatis (`Math.min`), bukan ditolak.

**Tidak bisa sama di GAS:** Sheet `pembelian` GAS saat ini
(`['id','supplierId','date','items','total','status']`) **tidak punya**
`receivedQty` per baris, `isDropship`, `salesOrderId`, `rfqId` — dan
`items` di GAS disimpan sebagai JSON string dalam satu sel (cek saat
build). Perlu sheet `receipts` baru + kolom-kolom itu. Terima barang =
multi-tulis (PO + receipt + stok + move) dalam satu call server.

---

## 9. Pemasok — `/pemasok` (`Suppliers.jsx`)

**Tujuan:** Master pemasok + termin pembayaran + ringkasan pricelist-nya.

**Tabel & field:**
- `db.suppliers[]`: `{ id, name, phone, item (barang utama),
  contactPerson, email, address, paymentTerms, paymentTermDays, notes }`.
- `paymentTerms`: `Tunai` (default) · `COD` · `NET` · `Transfer`.
  Bila `NET` → input tempo hari; label tampil `NET {n} hari`.
- `tk_supplier_prices` (baca): ringkasan per pemasok = harga **terakhir**
  per produk.

**Aksi:** Tambah / ubah (form sama; mode edit mengisi form + tombol
"Batal"). Kartu per pemasok: kontak, barang utama (pill), termin (badge),
catatan, daftar "Pricelist pemasok ini" (produk + min. qty + harga).

**Filter/pencarian:** Tidak ada.

**Validasi:** Hanya nama wajib (kosong → simpan diam-diam dibatalkan).
Tidak ada validasi format telepon/email, tidak ada cek duplikat.

**Tidak bisa sama di GAS:** Sheet `pemasok` GAS saat ini hanya
`['id','name','phone','item']` — **kurang** `contactPerson`, `email`,
`address`, `paymentTerms`, `paymentTermDays`, `notes`. **Tidak ada hapus
pemasok di UI** (jangan tambahkan tanpa perintah — pemasok dipakai PO/RFQ/
bill; hapus butuh cek pemakaian).

---

## 10. RFQ — `/rfq` (`RFQ.jsx`)

**Tujuan:** Minta penawaran ke beberapa pemasok sekaligus, bandingkan,
jadikan PO dari penawaran termurah.

**Tabel & field:**
- `tk_rfqs`: `{ id, date, sentDate, status, supplierIds[],
  items: [{ productId, qty }], quotes: [{ supplierId, date,
  lines: [{ productId, price }] }], notes }`.
- Status: `Draft`, `Terkirim`, `Ditutup`.

**Alur:**
1. **Buat RFQ**: pilih ≥1 pemasok (checkbox chip), ≥1 barang (produk +
   qty), catatan opsional. Saran reorder (dari §1) bisa diklik untuk
   menambah baris (tidak duplikat produk yang sudah ada).
2. **Kirim RFQ** (Draft → Terkirim, isi `sentDate`). Hanya ganti status —
   **tidak ada pengiriman aktual ke pemasok**.
3. **Isi/Ubah penawaran** per pemasok: input harga per item; harga awal
   terisi otomatis dari harga termurah tercatat produk itu
   (`cheapestPriceFor`). Satu pemasok = satu penawaran (submit baru
   menimpa yang lama).
4. **Bandingkan**: total per pemasok = Σ `harga × qty RFQ`; penawaran
   termurah ditandai trofi + highlight. **Jadikan PO** → PO Draft
   (`supplierId` pemenang, `cost` = harga penawaran, `rfqId` terisi,
   `notes: 'Dari RFQ …'`) + RFQ **ditutup otomatis** + notice berisi link
   ke Pembelian.
5. **Tutup** RFQ manual (tombol di status apa pun kecuali Ditutup).

**Filter/pencarian:** Tidak ada.

**Validasi:** Tanpa pemasok → "Pilih minimal satu pemasok." Tanpa barang
→ "Tambahkan minimal satu barang." Jadikan PO tanpa penawaran → tombol
tidak muncul. Tidak ada batas tanggal berlaku penawaran.

**Tidak bisa sama di GAS:** Perlu sheet baru `rfqs` (dengan `quotes` sebagai
JSON per baris atau sheet anak `rfq_quotes`) — `quotes` bersarang tidak bisa
satu baris sheet datar tanpa serialisasi. Putuskan format saat build
(disarankan: kolom JSON seperti `items` di pembelian GAS).

---

## 11. Harga Pemasok — `/harga-pemasok` (`SupplierPrices.jsx`)

**Tujuan:** Pricelist pemasok per produk + perbandingan antar pemasok +
riwayat harga. Dipakai sebagai saran di PO/RFQ.

**Tabel & field:**
- `tk_supplier_prices`: `{ id, supplierId, productId, price,
  minQty (default 1), validUntil ('' = tanpa batas), createdAt }`.
- **Append-only**: tambah/perbarui = baris baru; riwayat lama tetap
  tersimpan (tidak ada ubah/hapus).

**Aksi & hitungan:**
- Simpan harga (pemasok, produk, harga, min. qty, berlaku sampai).
- Tampilan = **satu baris per kombinasi pemasok × produk**: harga terakhir
  (berdasar `createdAt` terbesar). Dikelompokkan per produk, diurutkan
  harga menaik; termurah ditandai trofi + highlight.
- `isPriceValid`: berlaku bila `validUntil` kosong atau `>= hari ini`;
  harga kedaluwarsa diberi badge "Kedaluarsa" tapi tetap tampil.
- **Riwayat harga** per produk (expandable): semua baris produk itu,
  tanggal + pemasok + harga + berlaku s.d.
- `cheapestPriceFor(productId)`: harga valid termurah (dipakai PO/RFQ/
  ringkasan Pemasok). `latestPriceFor(supplierId, productId)`: terakhir
  per pemasok (dipakai ringkasan §9).

**Filter/pencarian:** Tidak ada (urut abjad produk).

**Validasi:** Pemasok + produk + harga wajib (pesan error bila kosong).
Harga `min=0`.

**Tidak bisa sama di GAS:** Append-only + "terakhir per kombinasi" =
query agregasi (MAX createdAt per pasangan) — di GAS hitung server-side
saat baca, jangan andalkan urutan baris sheet. Tidak ada hapus harga di
UI — harga kedaluwarsa cukup ditandai, bukan dihapus.

---

## 12. Tagihan Pemasok — `/tagihan-pemasok` (`VendorBills.jsx`)

**Tujuan:** Tagihan dari PO yang sudah diterima + pembayaran (sebagian/
penuh) + jurnal hutang otomatis.

**Tabel & field:**
- `tk_vendor_bills`: `{ id, poId, supplierId, date, dueDate,
  items: [{ productId, qty, cost }], subtotal, ppn, total,
  payments: [{ id, date, amount, method, note }], note }`.
- `tk_journal` (source `'purchase'`): `{ id, date, memo, ref,
  source, lines: [{ account, accountName, debit, credit }] }`.
- Tarif PPN dari `db.settings`: `ppnOn` + `ppn` (default 11%).

**Alur:**
1. **Buat tagihan**: pilih PO dari daftar "PO yang sudah diterima dan
   masih punya porsi belum ditagih" (status Diterima Sebagian/Penuh/
   Selesai; ada `receivedQty − sudah ditagih > 0`). Jatuh tempo (opsional)
   + checkbox PPN Masukan.
   - Item tagihan = **hanya porsi diterima yang belum ditagih**
     (`receivedQty − Σ qty bill lain untuk PO itu`); bila 0 → error
     "Tidak ada barang diterima yang belum ditagih".
   - `subtotal = Σ qty × cost`; `ppn = round(subtotal × ppnRate)`;
     `total = subtotal + ppn`.
   - Jurnal saat buat: **Persediaan 1300 (D) subtotal [+ PPN Masukan
     2210 (D) ppn] / Hutang Usaha 2100 (K) total**.
2. **Status turunan** (`deriveBillStatus`): `Lunas` (dibayar ≥ total) ·
   `Jatuh Tempo` (ada dueDate < hari ini & belum lunas) · `Sebagian`
   (dibayar > 0) · `Belum Dibayar`.
3. **Bayar**: jumlah (default = sisa), metode `Kas`/`Bank`. Jurnal:
   **Hutang Usaha 2100 (D) / Kas 1100 (K) atau Bank 1110 (K)**.
   Riwayat pembayaran tampil per tagihan (tanggal, jumlah, metode).
- Kartu "Jurnal hutang pembelian": semua entri jurnal `source='purchase'`
  (akun 2100/1300/2210/1100/1110).

**Filter/pencarian:** Tidak ada.

**Validasi:** Tanpa PO → "Pilih PO yang sudah diterima." Bayar ≤ 0 →
error; bayar > sisa → "Jumlah bayar melebihi sisa tagihan". Satu PO bisa
punya **beberapa tagihan** (parsial bertahap) — bukan satu tagihan per PO.

**Tidak bisa sama di GAS:** Perlu sheet baru `vendor_bills` (+ `bill_payments`
atau kolom JSON), `journal` (dipakai bersama §7 — satu sheet jurnal dengan
kolom `source`), dan kolom `dueDate`/`ppn`. Jurnal double-entry harus
seimbang (debit = kredit) — validasi ini tidak ada eksplisit di React
(karena jurnal dibangun kode); di GAS tambahkan cek seimbang saat tulis.

---

## 13. Supply Chain — `/supply-chain` (`SupplyChain.jsx`)

**Tujuan:** Dasbor **baca-saja** monitoring PO + stok menipis. Tidak ada
aksi tulis — semua aksi milik halaman Pembelian.

**Tabel & field:** Baca `db.purchases`, `db.products`, `db.suppliers`
langsung (tidak ada key sendiri).

**Aksi & hitungan:**
- KPI: **PO Pending** = jumlah PO dengan `status !== 'Diterima'` ·
  **Low Stock Alert** = `getOutOfStock` (stok 0) + `getLowStock`
  (0 < stok ≤ minStock) · **Total Nilai Pembelian** = Σ `po.total`
  semua PO.
- Tabel "Status Pengadaan Barang" (terbaru dulu): PO ID · Pemasok ·
  Barang (ringkasan: item pertama `×qty` + `+N barang`) · Jumlah (Σ qty
  item) · Nilai · Status (badge) · Tanggal.

**Filter/pencarian:** Tidak ada.

**Validasi:** Tidak ada.

**Tidak bisa sama di GAS / catatan ketidakkonsistenan (penting):**
- **Status `Diterima` di sini sudah usang**: alur PO baru memakai
  `Diterima Sebagian`/`Diterima Penuh`/`Selesai` (§8), sehingga hitungan
  "PO Pending" (`status !== 'Diterima'`) menghitung hampir semua PO
  sebagai pending — termasuk yang sudah diterima penuh. **Di GAS, pakai
  himpunan status turunan §8** (pending = Draft/Terkirim/Diterima
  Sebagian), jangan salin logika ini mentah-mentah.
- Selain itu ini murni agregasi baca — paling mudah dibawa ke GAS.

---

## 14. Yang TIDAK BISA sama di GAS (ringkasan lintas modul)

1. **Sheet yang belum ada di GAS.** `Code.gs` saat ini hanya punya
   `produk, transaksi, pelanggan, invoice, pegawai, absen, pemasok,
   pengeluaran, pembelian, izin, gaji, website, opname` — dan tiga di
   antaranya kurang kolom (lihat §5, §8, §9). Baru yang wajib dibuat:
   `warehouses, locations, lots, reorder_rules, stock_moves, rfqs,
   receipts, supplier_prices, vendor_bills, journal, boms, mos,
   work_orders, work_centers` (+ kolom tambahan di `pembelian`,
   `pemasok`, `opname`). Nested array (`items`, `quotes`, `lines`,
   `payments`, `components`) perlu diputuskan: kolom JSON (seperti
   `items` di sheet `pembelian` GAS saat ini) atau sheet anak.
2. **Tanpa transaksi.** Alur multi-tulis (terima PO, simpan opname,
   transfer gudang, mulai/selesaikan MO, buat/bayar bill) di React
   sinkron dalam satu `saveDB`. Di GAS tiap aksi harus **satu
   `google.script.run` yang mengerjakan semua tulis + `LockService`**
   (Spreadsheet bisa diedit dua orang bersamaan; tanpa lock, stok dan
   jurnal mudah dobel/tidak konsisten).
3. **Status turunan, jangan simpan mentah.** Status PO (§8), status bill
   (§12), `availableStock` (§7), saran reorder (§1) adalah hasil hitung
   dari data — hitung server-side tiap baca; jangan jadikan kolom yang
   diedit manual.
4. **Sumber kebenaran stok tunggal.** `products.stock` tetap satu-satunya
   angka stok resmi; lot/gudang/cadangan MO hanya rincian. Rekonsiliasi
   (§2) harus tetap ada dan selisih ditampilkan, bukan disembunyikan.
5. **Barcode scanner & kamera.** `getUserMedia` di halaman GAS (iframe)
   sering diblokir/butuh izin — sediakan input kode manual sebagai jalur
   utama, scan sebagai bonus.
6. **Kolom `user` pada jejak stok.** React mengambil dari sesi
   localStorage; GAS tidak punya itu — pakai `Session.getActiveUser()`
   (sering kosong) atau minta nama operator diinput.
7. **Tidak ada di React, jangan diada-adakan di GAS:** hapus pemasok,
   ubah/hapus paket, ubah/hapus PO, ubah/hapus tagihan, kirim email RFQ/
   PO, persetujuan opname, kunci periode. Semua itu tidak ada di UI React
   — kalau mau ada, itu keputusan baru, bukan hasil inventarisasi ini.
8. **Inkonsistensi yang jangan disalin:** hitungan "PO Pending" Supply
   Chain (§13) memakai status lama `Diterima`; pengurangan stok bundle
   (§6) tanpa stock move; nomor MO dari jumlah MO (rawan duplikat).
