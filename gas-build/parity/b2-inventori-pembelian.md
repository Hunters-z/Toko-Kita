# Parity B2 — Modul Inventori, Produksi & Pembelian (GAS)

> Pembangun: subagen G2, 2026-11-28. Spek: `gas-build/specs/g2-inventori-pembelian.md`
> (§14 ditaati: PO Pending dihitung dari status turunan, bundle menulis stock
> move, nomor MO dari counter server). Kontrak UI: `SHARED-UI.md` (Style.html
> inline verbatim, nav 7 grup, helper JS, token lewat URL, tanpa localStorage).
> Server: `API-SERVER.md` §9 + `SKEMA-SHEETS.md`. `Code.gs` dan `src/` TIDAK disentuh.
> File HTML digenerate dari `gas-build/build-g2.py` (dapat dijalankan ulang).

## Ringkasan

| # | Halaman GAS | Sumber React | Status | Catatan |
|---|---|---|---|---|
| 1 | `Inventori.html` | Inventory.jsx | **Penuh** | Dibangun ulang total (file lama tanpa CSS + simpan rusak). KPI AVCO, saran reorder via `gasReorderSuggestions`, lot ≤30 hari, filter gudang, tambah produk via `gasSave`. |
| 2 | `StockOpname.html` | StockOpname.jsx | **Penuh** | Baru. Zona ad-hoc, cari produk, kode barcode/SKU manual, lot per produk, diff badge, riwayat 10 terakhir, simpan via `gasApplyOpname` (atomik). |
| 3 | `Opname.html` | — (slug lama) | **Penuh (stub)** | Diubah jadi redirect stub ke `?page=stock-opname` (brand + "Membuka…" + meta refresh 0 + `location.replace` bawa token). File tidak dihapus. |
| 4 | `Gudang.html` | Warehouses.jsx | **Penuh** | CRUD gudang/lokasi, toggle aktif, hapus dengan validasi (gudang terakhir / lot qty>0), transfer FEFO via `gasTransferStock`, banner rekonsiliasi via `gasReconcileStock` (selisih ditampilkan, `products.stock` sumber kebenaran). |
| 5 | `Lot.html` | Lots.jsx | **Penuh** | CRUD lot (tambah tidak mengubah stok), banner kedaluwarsa ≤30 hari (maks 5), status Kedaluwarsa/N hari/Aman, urut expiry menaik (FEFO), filter produk. |
| 6 | `JejakStok.html` | StockMoves.jsx | **Penuh** | Baca-saja. KPI masuk/keluar, filter tanggal/produk/tipe/gudang (substring nama), reset, unduh CSV dengan pengaman CSV-injection (sama seperti React). |
| 7 | `Produksi.html` | Bundles.jsx | **Penuh** | Buat paket via `gasCreateBundle` (atomik, BoM paket otomatis), biaya komponen AVCO + margin, peringatan stok minus, daftar paket + versi BoM. |
| 8 | `Manufaktur.html` | Manufacturing.jsx | **Penuh** | 5 tab: BoM (buat/revisi v+1, biaya rekursif sub-BoM), MO (buat + 4 transisi via `gasMoTransition`, cadangan & kekurangan stok dihitung client-side untuk tampilan; server yang menegakkan), WO (buat/status/hapus, subkontrak), Work Center (CRUD), Costing & Jurnal (HPP dari WO Selesai + overhead, jurnal `source='produksi'/'production'`, jejak 30 terakhir). |
| 9 | `Pembelian.html` | Purchases.jsx | **Penuh** | Buat PO Draft via `gasSave`, kirim/batal/selesai via `gasSetPOStatus`, terima bertahap via `gasReceivePO` (clamp sisa, stok masuk hanya di sini, dropship tidak masuk stok), hint harga termurah, progress bar terima. |
| 10 | `Pemasok.html` | Suppliers.jsx | **Penuh** | Tambah/ubah (termin Tunai/COD/NET/Transfer + tempo hari), kartu + ringkasan pricelist (harga terakhir per produk). |
| 11 | `Rfq.html` | RFQ.jsx | **Penuh** | Buat RFQ (checkbox pemasok + baris barang + saran reorder sekali klik), kirim/tutup via `gasSave`, isi/ubah penawaran (harga awal = termurah tercatat), bandingkan + trofi, jadikan PO via `gasRFQToPO` (RFQ ditutup otomatis). |
| 12 | `HargaPemasok.html` | SupplierPrices.jsx | **Penuh** | Simpan harga append-only via `gasSave`, satu baris per pemasok×produk (terakhir per `createdAt`), termurah valid ditandai trofi, badge Kedaluarsa, riwayat harga per produk. |
| 13 | `TagihanPemasok.html` | VendorBills.jsx | **Penuh** | Buat tagihan via `gasCreateVendorBill` (hanya porsi diterima belum ditagih, PPN Masukan 11% bila dicentang & aktif di Pengaturan), bayar via `gasPayVendorBill` (Kas/Bank, ≤ sisa), status turunan, jurnal hutang `source='purchase'`. |
| 14 | `SupplyChain.html` | SupplyChain.jsx | **Penuh (diperbaiki)** | Baca-saja. **PO Pending DIPERBAIKI**: pending = Draft/Terkirim/Diterima Sebagian (bukan `status !== 'Diterima'` seperti React — itu menghitung PO yang sudah diterima penuh sebagai pending). Low Stock = stok 0 + 0<stok≤minStock, total nilai PO, tabel terbaru dulu. |

Tidak ada halaman yang "tidak dibuat". Tidak ada fitur React yang sengaja
dihilangkan kecuali yang tercantum di "Tidak tersedia di versi GAS" di bawah.

## Yang sengaja berbeda dari React (perbaikan, bukan kelalaian)

1. **PO Pending Supply Chain** — memakai status turunan (§8), bukan status
   usang `Diterima` (G2 §13/§14). Dites: PO berstatus Diterima Penuh tidak
   dihitung pending.
2. **Bundle menulis stock move** (`production`) — di React pengurangan stok
   komponen tanpa jejak (G2 §6). Server `gasCreateBundle` sudah begitu;
   halaman hanya memanggilnya.
3. **Nomor MO dari counter server** (`MO-001` via `counters`, `gasCreateMO`)
   — bukan jumlah baris MO (G2 §7/§14).
4. **Jurnal produksi** dibaca dengan `source='produksi'` (yang dipakai
   `gasMoTransition` di Code.gs) **atau** `'production'` (yang ditulis spek
   §7.5) — keduanya difilter agar jurnal tampil apa pun ejaannya.
5. **Hapus gudang/lokasi** — validasi React (gudang terakhir, lot qty>0)
   dicek client-side sebelum `gasDelete`, karena `gasDelete` generik tidak
   punya validasi itu.
6. **RFQ buat/kirim/tutup/penawaran** memakai `gasSave('tk_rfqs', …)` —
   tidak ada fungsi aksi atomik khusus RFQ di API-SERVER §9 (hanya
   `gasRFQToPO`); satu baris RFQ ditulis utuh per aksi, jadi tidak ada
   rangkai multi-tulis parsial.
7. **WO / Work Center** memakai `gasSave`/`gasDelete` generik — tidak ada
   fungsi aksi atomik WO/WC di API-SERVER §9; tiap perubahan WO adalah satu
   upsert baris utuh.
8. **Harga termurah (PO/RFQ)** dihitung client-side dari
   `tk_supplier_prices` (harga valid termurah), bukan memanggil
   `gasCheapestPrice` per baris — hasilnya sama, tanpa N+1 call.

## Tidak tersedia di versi GAS (ditulis di halaman terkait)

- **Scan barcode lewat kamera** (Inventori, Stock Opname): `getUserMedia` di
  iframe Apps Script sering diblokir — diganti input kode manual
  (barcode/code/SKU). Di Inventori hasil ketikan diisi ke nama produk baru
  (sama seperti hasil scan di React); di Stock Opname kode dicocokkan ke
  produk lalu tinggal isi stok fisik.
- **Kirim PO/RFQ lewat email/surat** (Pembelian, RFQ): tombol Kirim hanya
  mengubah status (+ tanggal kirim untuk RFQ), sama seperti di React.
- **Hapus pemasok, ubah/hapus paket, ubah/hapus PO, ubah/hapus tagihan,
  persetujuan opname, kunci periode**: tidak ada di UI React (G2 §14) —
  tidak dibuat di GAS.

## Tes (tanpa deployment)

- **JS inline tiap file → `node --check`: 14/14 lolos.**
- **Struktur HTML (python `html.parser`, tag berpasangan): 14/14 lolos.**
  Juga dicek: tanpa `localStorage`/`sessionStorage`, tanpa templating `<?=`.
- **Mock `google.script.run` + jsdom** (`/tmp/g2test/test.js`, mock meniru
  perilaku server dari Code.gs): **34/34 cek lolos**, termasuk dua alur
  tersulit:
  - **MO Draft→Selesai**: BoM (pB, 2× Bahan A) → MO `MO-001` (nomor counter)
    → Konfirmasi (stok belum berkurang) → Mulai (Bahan A 100→80, jurnal
    D 5100 / K 1300) → Selesai 10 unit (produk jadi 0→10, HPP/unit
    Rp10.000 = 20×5.000/10, `cost` produk jadi diupdate, jurnal selesai,
    jejak produksi, Costing tampil HPP).
  - **Terima PO→vendor bill**: PO Draft 5× Bahan A @5.000 (stok belum masuk)
    → Terkirim → Terima (stok 80→85, receipt Rp25.000, status turunan
    Diterima Penuh) → Tagihan (subtotal 25.000 + PPN 11% 2.750 = 27.750,
    jurnal D 1300+2210 / K 2100) → Bayar lunas (jurnal D 2100 / K 1100).
  - **Smoke 14 halaman** di jsdom: tanpa error JS, nav 52 tautan, judul
    benar; SupplyChain PO Pending = 0 untuk PO yang sudah Diterima Penuh.

## Yang TIDAK bisa dites tanpa deployment GAS sungguhan

- Perilaku nyata `HtmlService` (file HTML disajikan, `?page=` routing,
  `PAGE_MAP`), sesi/token sungguhan (`gasGetSettings` probe, throttle login,
  `Session.getActiveUser()` untuk kolom `user` jejak stok), dan `LockService`
  antar-eksekusi bersamaan (dua orang terima PO / transisi MO di saat yang
  sama).
- Tulis nyata ke Spreadsheet (termasuk `ensureSheets_` menambah kolom baru di
  akhir header untuk sheet lama, dan JSON `items`/`quotes`/`lines`/`payments`
  yang diparse `readSheet_`), serta `DriveApp` (tidak dipakai modul ini).
- Sinkron ujung-ke-ujung dengan aplikasi React (`gas-adapter.js`): apakah
  kolom GAS-only (mis. `zone`/`warehouse`/`location`/`lotId` di `opname`,
  `isDropship`/`rfqId` di `pembelian`) bertahan setelah sinkron `replace`
  dari React — adapter hanya mengirim field yang ada di objek React.
- Zona waktu server (`Utilities.formatDate`, `TZ_`) vs tanggal yang diketik
  di browser, dan batasan nyata iframe Apps Script untuk input tanggal/kamera.
- Validasi server yang hanya ada di Code.gs (mis. penolakan konfirmasi MO
  bila stok tersedia kurang, clamp qty terima, tolak bayar > sisa) sudah
  dites lewat mock yang meniru Code.gs — tetapi mock bukan server sungguhan;
  perilaku sesungguhnya tetap harus dites sekali setelah deploy Web App.
