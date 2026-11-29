# Parity B1 — Penjualan & Kasir (G1) — GAS

Dibangun: 2026-11-28. Lokasi: `google-apps-script/` (13 file).
Sumber: `gas-build/specs/g1-penjualan-kasir.md`, `SHARED-UI.md`, `API-SERVER.md`, `SKEMA-SHEETS.md`,
dan `src/pages/` (Dashboard, POS, Invoices, Quotations, SalesOrders, Deliveries, CustomerPortal,
OnlineOrders, AbandonedCarts, KaryawanPOS, SalesCRM, Leads).
`Code.gs` dan `src/` TIDAK disentuh (modifikasi `Code.gs`/`src/` yang terlihat di `git status`
berasal dari pekerjaan lain yang sudah ada sebelum tugas ini; tugas ini hanya menulis 13 file HTML di bawah).

## File

| File | Slug | Status |
|---|---|---|
| `Dashboard.html` (baru) | `?page=dashboard` | Penuh |
| `Admin.html` (diubah jadi redirect stub) | `?page=admin` | Penuh (sebagai stub) |
| `Pos.html` (dibangun ulang total) | `?page=pos` | Penuh |
| `KaryawanPos.html` (baru) | `?page=karyawan-pos` | Penuh |
| `Invoice.html` (baru) | `?page=invoice` | Penuh (+ tambahan kecil, lihat bawah) |
| `Quotation.html` (baru) | `?page=quotation` | Penuh |
| `SalesOrder.html` (baru) | `?page=sales-order` | Penuh |
| `Delivery.html` (baru) | `?page=delivery` | Penuh |
| `Sales.html` (baru) | `?page=sales` | Penuh |
| `Leads.html` (baru) | `?page=leads` | Penuh |
| `PortalPelanggan.html` (baru) | `?page=portal-pelanggan` | Sebagian — lihat catatan keamanan |
| `PesananOnline.html` (baru) | `?page=pesanan-online` | Penuh |
| `KeranjangTerbengkalai.html` (baru) | `?page=keranjang-terbengkalai` | Penuh |

Semua halaman: CSS `Style.html` disalin verbatim inline, nav admin lengkap per SHARED-UI
(7 grup), helper JS bersama verbatim (`rp`/`esc`/`gas`/`toast`), token lewat URL + `navWithToken()`,
probe `gasGetSettings` → redirect `?page=login` bila sesi tidak valid, tanpa `localStorage`/
`sessionStorage`/cookie. Hanya fungsi server yang terdaftar di API-SERVER.md yang dipanggil
(diverifikasi dengan grep: 27 nama fungsi, semua ada di API-SERVER.md; `gasSave` hanya ke sheet
non-sensitif: `tk_coupons`, `tk_gift_cards`, `tk_held_orders`, `tk_quotations`, `tk_crm_leads`,
`tk_crm_opportunities`, `tk_crm_activities`, `tk_abandoned_carts`).

## Per halaman

### Dashboard.html — Penuh
`gasDashboard` (penjualan hari ini, total, belum dibayar, laba bersih, pelanggan, stok menipis/habis)
+ `gasSalesSummary` (produk terlaris, periode 7/30 hari) + grafik omzet harian dari `transaksi` nyata
(diagram batang CSS; recharts AreaChart tidak bisa di GAS — ditulis di halaman).
Delta vs kemarin tampil "—" bila kemarin 0. Tautan Buka Kasir / Restock / Laporan Lengkap ada.
Rumus laba bersih = laba kotor − pengeluaran mengikuti `gasDashboard` (bukan `sum(price−cost)` di klien).

### Admin.html — Penuh (sebagai stub)
Redirect ke `?page=dashboard` dengan token dipertahankan: meta refresh 0 + `location.replace`
di `<head>` + tautan fallback. Brand + teks "Membuka dasbor…" sesuai perintah. File tidak dihapus.

### Pos.html — Penuh
Parity POS.jsx: sesi wajib dibuka dulu (1 sesi open, `gasOpenPosSession`/`gasClosePosSession`,
`expectedCash = openingCash + cashSales − cashReturns`, selisih tampil lebih/kurang/pas, riwayat 8 sesi);
cari produk + paket, input barcode/kode/SKU manual, tambah/qty, peringatan stok menipis (throttle 5 dtk)
& stok 0 nonaktif; keranjang dihitung persis spek G1 Lampiran A:
`effPrice = round(price×(1−discount%/100))`, `sub = Σ effPrice×qty`, `tax = round(sub×0.11)` bila PPN on,
kupon `min(diskon, sub+tax)`, poin `min(poin×100, sub+tax−kupon)`, `total = max(0, sub+tax−kupon−poin) − min(saldo GC, …)`,
poin didapat `floor(totalAfterDisc/10.000)`; toggle PPN 11% (disimpan via `gasSetSetting ppnOn`);
kupon (validasi aktif/kedaluwarsa/batas pakai/min belanja/persen 1–100) + buat kupon, gift card
(pakai sebagian/seluruh saldo, dicatat sebagai pembayaran) + buat gift card, tukar poin + "Pakai semua";
checkout SATU call `gasPosCheckout` (server yang berwenang atas stok/jurnal/nomor/SO);
tunai (kembalian), QRIS/transfer/debit, split 2 metode berbeda (nominal 1 > 0 dan ≤ total),
bayar nanti (wajib pelanggan → hutang `tk_pos_receivables`); tahan order (`gasSave`/`gasDelete`
`tk_held_orders`, panggil hanya bila keranjang kosong, produk hilang dilewati + peringatan);
retur (`gasPosReturn`, pilih dari 30 transaksi terakhir, qty ≤ dibeli − sudah diretur, paket tidak bisa
diretur per item, poin dikurangi proporsional oleh server, riwayat 10 terakhir);
hutang pelanggan + `gasPayReceivable` (lunas penuh); struk HTML + tombol `window.print()` + Transaksi Baru.
Tidak tersedia di versi GAS (ditulis di halaman): scan barcode kamera, cetak thermal/ESC-POS.

### KaryawanPos.html — Penuh
File sendiri dengan logika POS yang sama; perbedaan: nav ringkas karyawan
(Absen, Riwayat, Profil, POS, Izin, Gaji) dan nama kasir default `Kasir` (admin: `Admin`).
Peran dibedakan oleh sesi server (token pegawai), bukan oleh nama kasir.

### Invoice.html — Penuh (+ tambahan kecil)
`gasCreateInvoice` (jurnal penerbitan otomatis D 1200 / K 4100), `gasRecordInvoicePayment`
(nominal ≤ sisa, checkbox DP, tombol Lunasi Sisa), `gasSyncInvoiceJournals`,
status turunan persis `accounting.js` (Dibayar / DP / Sebagian / Jatuh Tempo / Menunggu),
`sisa = max(0, total − paid)`, jatuh tempo default terbit + 14 hari (server),
header total piutang + sudah terbayar, hari telat tampil.
Tambahan dari versi GAS (ditulis di halaman): filter status + cari nomor/pelanggan —
di React halaman ini tidak punya filter; data sudah tersedia, perilaku asli tidak diubah.

### Quotation.html — Penuh
`gasCreateQuotation` (pricelist: `round(effPrice×(1+adjustment/100))`, min 0; default Normal 0%,
Member −5%, Grosir −10% bila sheet kosong; produk sama digabung qty-nya; qty ≤ 0 dibuang server),
`calcTotals` klien = server (`subtotal = Σ(price×qty − discount)`, `tax = round(subtotal×0.11)`,
`total = subtotal + tax`), berlaku +14 hari default, status Draft → Kirim → Sent → Tarik Kembali,
konversi 1 klik `gasConvertQuotationToSO` (atomik, konversi kedua ditolak server),
label kedaluwarsa bila `validUntil < hari ini` dan bukan Converted (tanpa auto-expire).

### SalesOrder.html — Penuh
`gasCreateSalesOrder` manual (sumber manual, status awal Confirmed), filter sumber
(Semua/Quotation/POS/Online/Manual), `gasSetSOStatus` dropdown bebas ke 6 status (sesuai React,
tanpa guard transisi), `gasCreateDelivery` (qty per baris default sisa, kirim sebagian/penuh,
dropship tidak mengurangi stok), `gasCreateInvoiceFromSO` (DP 0 s.d. total, satu SO satu invoice),
detail expand per SO (dipesan/terkirim/subtotal/PPN/total/DP/sisa). SO `Cancelled`/`Quotation`
memblokir kirim & invoice (tombol disembunyikan).

### Delivery.html — Penuh
`gasGet tk_deliveries`, filter status (Semua/Siap/Dikirim/Selesai), `gasSetDeliveryStatus`
(hanya maju satu langkah: Siap → Dikirim → Selesai). Tidak ada form buat (dibuat dari Sales Order).
Tidak tersedia di versi GAS (ditulis di halaman): nomor resi di delivery (resi hanya ada di pesanan online).

### Sales.html — Penuh
6 kartu statistik persis SalesCRM.jsx (pipeline = Σ budget lead aktif; SO bulan ini hitung + Σ total;
quotation terbuka Draft/Sent; piutang = Σ max(0, total − paid) invoice belum Dibayar;
delivery bulan ini; aktivitas terlambat), pipeline per tahap, 5 SO terbaru, 5 lead skor tertinggi.
Skor lead dihitung di klien dengan rumus `leadScore_` server (budget +30/+20/+10; sumber +15/+10;
tahap +25/+15/+40; +5/aktivitas selesai maks 15; cap 100). Banner aktivitas terlambat → Leads.

### Leads.html — Penuh
Kanban 5 tahap (Baru/Dihubungi/Negosiasi/Menang/Kalah) dengan hitung + Σ budget per kolom;
tambah lead (nama wajib, tahap awal Baru); tombol kontekstual per tahap (Lanjut →, Kalah,
Jadi Opportunity hanya di Negosiasi, Jadi Pelanggan hanya di Menang);
`gasConvertLeadToCustomer` (cari pelanggan by phone persis); opportunity via `gasSave`;
aktivitas (form lead + jenis + kegiatan + tanggal; checkbox selesai; badge Terlambat;
klik kartu lead → aktivitasnya; bila tak ada yang dipilih → 5 aktivitas mendatang);
banner aktivitas terlambat (maks 3 judul + "+N lagi"); skor lead per kartu.
Tidak ada hapus lead (sesuai React — ditulis di halaman).

### PortalPelanggan.html — Sebagian
Login `loginPortal` (HP + PIN), 4 kartu read-only (quotation / pesanan / pengiriman / tagihan),
filter memakai `customerId` dari respons login server (disimpan di variabel JS memori),
BUKAN dari input dan BUKAN dari nama (dua pelanggan bernama sama tidak saling melihat).
PIN portal dari `setPortalPin` admin — skema lama "4 digit terakhir HP" TIDAK dipakai dan
dijelaskan di halaman. Tidak bisa bayar/ubah dari portal (sesuai React).
**Batas jujur (alasan "sebagian"):** (1) `gasGet` di `Code.gs` saat ini publik tanpa token,
jadi pemisahan antar-pelanggan di halaman ini hanya filter klien atas `customerId` sesi —
siapa pun yang memanggil `gasGet` langsung tetap bisa membaca sheet non-sensitif; isolasi
server-side per peran `portal` belum ada di `Code.gs` (di luar kewenangan tugas ini yang
melarang menyentuh `Code.gs`). (2) Probe `gasGetSettings` menolak peran `portal`, jadi
validitas token portal tidak bisa diprobe dari halaman ini seperti halaman admin;
sesi portal hanya tervalidasi saat `loginPortal` berhasil. Perlu fungsi server
`gasPortalData(token)` yang memfilter di server bila portal ini dipakai serius.

### PesananOnline.html — Penuh
`gasOnlineOrderPay` (hanya dari Menunggu Bayar; stok kurang diblokir server),
`gasOnlineOrderShip` (resi wajib, hanya dari Dibayar), `gasOnlineOrderComplete`
(hanya dari Dikirim; SO gagal dibuat → `salesOrderCreated:false` + peringatan kuning),
`gasOnlineOrderCancel` (dari Menunggu Bayar/Dibayar, konfirmasi; bila dibayar stok kembali),
filter status + pencarian nomor/nama/HP, kartu ringkas per status + nilai pesanan aktif
(Σ total status bukan Selesai/Dibatalkan), detail expand (item, subtotal, diskon+kupon,
ongkir+kurir, total, alamat, pembayaran, resi, txId). PPN online selalu 0 (ditulis di halaman).

### KeranjangTerbengkalai.html — Penuh
Statistik (belum/sudah ditindaklanjuti, nilai potensial = Σ subtotal belum ditindaklanjuti),
filter Belum/Sudah/Semua, hubungi via WA (`gasWaLink` + fallback `wa.me` klien dengan
normalisasi 08… → 62…; klik otomatis menandai `followedUp = true` + `followedUpAt`),
tandai manual, hapus (konfirmasi). Tanpa nomor HP → WA ditolak dengan pesan.
Tidak tersedia di versi GAS (ditulis di halaman): deteksi otomatis "meninggalkan toko"
di storefront — butuh storefront memanggil `gasSaveAbandonedCart` saat sesi berakhir.

## Rumus yang diverifikasi sama dengan spek (G1 Lampiran A)

| # | Rumus | Status |
|---|---|---|
| 1–3 | effPrice, POS sub/disc/tax, total setelah kupon→poin→gift card | Sama persis; diuji mock (lihat Tes) |
| 4 | Kupon persen `round(sub×value/100)` / nominal `min(value, sub)` | Sama (pratinjau klien + server berwenang) |
| 5 | Poin dapat `floor(totalAfterDisc/10.000)`; 1 poin = Rp100 | Sama |
| 6 | Quotation/SO `subtotal/tax/total` | Sama |
| 7 | Pricelist `round(effPrice×(1+adjustment/100))`, min 0 | Sama |
| 8 | Online `total = max(0, subtotal − discount + shippingCost)`; tax 0 | Sama (server; halaman hanya tampil) |
| 9 | Sesi `expectedCash`, `difference` | Sama (server; halaman tampil + hitung pratinjau) |
| 10 | Invoice `remaining`, jatuh tempo +14 hari, status turunan | Sama |
| 11 | Retur `retTotal = Σ price×qty`; poin proporsional | Sama (server; halaman patuh batas qty) |
| 12 | Skor lead | Sama dengan `leadScore_` server |

Catatan: angka akhir (total bayar, jurnal, nomor dokumen, stok) selalu dari server
(`gasPosCheckout` dkk. di bawah `LockService`); hitungan klien hanya pratinjau.

## Tes (tanpa deployment)

1. **JS inline tiap file → `node --check`: LULOS semua** (13 file, 14 blok `<script>`,
   termasuk 2 blok di `Admin.html`). Skrip tes: `/tmp/test_g1.py`.
2. **Struktur HTML (python `html.parser`, tag berpasangan): LULOS semua** — tidak ada tag
   tak berpasangan / stray di 13 file.
3. **Larangan:** tidak ada `localStorage`/`sessionStorage`/cookie di 13 file; tidak ada
   pemanggilan fungsi server di luar API-SERVER.md (27 nama fungsi diperiksa via grep);
   tidak ada `appendAbsen`/API lama (flag awal `.all(` ternyata hanya `Promise.all`).
4. **Mock `google.script.run` — POS checkout (`/tmp/test_pos.js`): 18/18 PASS.**
   Mock mengembalikan produk seed (Kopi Arabika Rp85.000, Teh Melati Rp10.000 diskon 10%,
   Beras stok 0), 1 sesi open, kupon, loyalitas 50 poin; `gasPosCheckout` mock menghitung
   ulang total dari payload. Yang diuji: sesi terdeteksi; subtotal 103.000, diskon produk
   2.000, PPN 11% 11.330, total 114.330; poin didapat 11; stok 0 ditolak; scan barcode
   `899001` menambah item (total jadi 208.680); checkout tunai 210.000 → `gasPosCheckout`
   terpanggil dengan `method=cash`, `sessionId=SES-0001`, `ppnOn=true`, struk tampil,
   kembalian 1.320; bayar nanti tanpa pelanggan ditolak di klien tanpa memanggil server.

## Yang TIDAK bisa dites tanpa deployment GAS sungguhan

- Perilaku nyata `HtmlService` (file HTML dirender, font Google, `<base target="_top">`),
  `SpreadsheetApp`/`LockService` antar-eksekusi bersamaan (konkurensi sesi/stok/penomoran),
  `DriveApp`, zona waktu server, dan sinkron ujung-ke-ujung dengan aplikasi React.
- Semua fungsi server (`gasPosCheckout`, `gasCreateDelivery`, dsb.) hanya dibaca kodenya di
  `Code.gs` — respons nyata, pesan error bisnis, dan efek ke Sheet belum dieksekusi.
- Login sungguhan (admin/pegawai/portal), throttle PIN 5×, kedaluwarsa sesi 12 jam,
  dan peran `portal` di `gasGetSettings` (lihat batas Portal di atas).
- `window.print()` struk, tautan `wa.me`, dan navigasi `?page=` + token antar-halaman
  (full reload) hanya bisa dibuktikan di Web App ter-deploy. `Login.html` sendiri sudah ada
  (dibangun paralel oleh tugas lain, 19.508 byte) sehingga target redirect `?page=login` tersedia.
