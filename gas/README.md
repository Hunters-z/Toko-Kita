# Toko-Kita Ringan — Backend Google Apps Script (GAS)

Versi kecil dan ringan dari backend Google Apps Script Toko-Kita. Ini **folder di
dalam repo Toko-Kita** (Hunters-z/Toko-Kita), **bukan** repo terpisah. Pengguna
bisa memakai folder ini dengan dua cara: deploy aplikasi React ke Vercel
(data di Supabase, foto di Google Drive lewat endpoint GAS ini), atau pakai
GAS saja (Web App + Sheets sebagai database + foto di Drive).

Isi folder ini:

- `gas/` — 19 file `.gs` (4.098 baris) + 44 file `.html` (19.773 baris) +
  `appsscript.json` (V8, zona waktu Asia/Jakarta)
- `README.md` — dokumen ini (Indonesia)
- `README.en.md` — versi Inggris
- `CARA-UPLOAD-GAS-RINGAN.txt` — langkah upload folder `gas/` dengan clasp
- `BUKTI.md` — bukti build + hasil verifikasi mock-run
- `ANALISIS.md` — laporan analisis sebelum build (keputusan file, peta marketing)
- `harness-ringan.cjs` — harness mock-run untuk versi ringan

Versi penuh (88 file, 80 sheet, 67 rute) tetap ada di folder GAS utama repo
Toko-Kita. Versi ringan ini memangkasnya menjadi 55 sheet dan modul yang
benar-benar inti saja (restore-b 2026-12-11 mengembalikan kupon, gift card,
dan poin loyalitas sebagai bagian kasir — lihat `BUKTI.md` §8; penghapusan
7 modul 2026-12-12 — lihat `BUKTI.md` §15).

## Fitur yang ada

- **Produk & stok** — produk, stok multi-gudang, lot, opname, transfer stok
- **Penjualan & kasir (POS)** — sesi kasir, checkout tunai, bayar nanti,
  retur, paket/bundle sebagai barang jualan; diskon % per produk tetap ada;
  tampilan kasir bersih seperti versi React (status sesi ringkas,
  Produk + Keranjang sebagai fokus, lalu tab Sesi Kasir / Order
  Tertahan / Retur / Kupon & Gift Card / Hutang Pelanggan), tampilan
  HP pas selebar layar (tabel bisa digeser samping), dan tombol Cetak
  Struk hanya mencetak struknya (lebar kertas 80mm);
  kupon, gift card, dan poin loyalitas (lihat bawah) diterapkan di checkout
- **Kupon, gift card & poin loyalitas (bagian kasir)** — kupon persen/nominal
  (batas pakai, min. belanja, masa berlaku), gift card (saldo), poin
  loyalitas (1 poin per Rp10.000 belanja, 1 poin = Rp100; retur memotong
  poin proporsional); sheet `tk_coupons`, `tk_gift_cards`, `tk_loyalty`;
  buat kupon/gift card dari halaman Kasir — HANYA admin (kasir pegawai
  tidak bisa: form buat tidak ada di halaman Kasir pegawai dan server
  menolak tulis pegawai ke `tk_coupons`/`tk_gift_cards`); poin tampil
  di halaman Pelanggan
- **Pembelian** — PO, terima barang, vendor bill + bayar (backend RFQ dan
  harga pemasok tetap ada; layarnya tidak ada di versi ini, lihat bawah)
- **Pelanggan** — data pelanggan, riwayat
- **Keuangan & akuntansi** — pengeluaran, klaim, jurnal double-entry,
  CoA, trial balance, laba rugi, neraca, arus kas
- **Laporan** — dashboard, aging piutang, ringkasan penjualan
- **Toko online** — storefront publik, checkout, pesanan online (checkout
  online bisa memakai kupon; kupon baru terpakai saat pesanan dibayar,
  min. belanja ditegakkan; rekomendasi "sering dibeli bersama" dihitung
  server-side)
- **HRD** — pegawai, cuti/izin, payroll (slip gaji)
- **Absensi** — check-in/out, verifikasi wajah
- **Foto** — upload foto produk ke Google Drive (file dishare "siapa pun yang
  punya link bisa lihat" supaya bisa dimuat `<img>` tanpa login Google)
- **Auth** — login PIN admin / pegawai, sesi 12 jam, throttle;
  semua endpoint baca data (`gasAll`/`gasGet`/dst.) wajib token sesi
  admin/pegawai — toko publik tetap jalan tanpa login lewat jalur publik
  (`gasGetPublicStore`, `gasStoreCheckout`, `gasValidateCoupon`)
- **Audit trail** — jejak aktivitas

## Fitur yang dicopot (by design)

- **Marketing (yang tersisa dicopot)** — kampanye, leads, keranjang
  terbengkalai, dan pelacak klik (`?ref=`). Tidak ada halaman Marketing /
  Kampanye / Leads / KeranjangTerbengkalai, tidak ada fungsi lead/kampanye,
  dan tidak ada `gasSaveAbandonedCart` / `gasRecordClick`. Kupon, gift card,
  dan poin loyalitas **ADA** sebagai bagian kasir (lihat "Fitur yang ada").
- **Produksi/Manufaktur** — BoM, MO, work order, work center
  (`tk_boms`, `tk_mos`, `tk_work_orders`, `tk_work_centers` tidak ada).
  Pembuatan paket (bundle) tetap bisa lewat `google.script.run`, tapi
  penulisan BoM otomatis dihapus.
- **Armada/Fleet, Proyek/Timesheet, Helpdesk** — seluruh modul beserta
  sheet-nya tidak ada.
- **Supply Chain lanjutan** — layar RFQ, harga pemasok, dan tagihan pemasok
  di GAS dicopot. Backend-nya (`gasRFQToPO`, `gasCheapestPrice`,
  `gasCreateVendorBill`, dan sejenisnya) tetap ada dan bisa dipakai lewat
  API generik / aplikasi React.
- **Layar GAS yang dicopot** — Marketing, Kampanye, Leads,
  KeranjangTerbengkalai, Produksi, Manufaktur, Armada, Perawatan, Perbaikan,
  Proyek, Timesheet, Helpdesk, SupplyChain, Rfq, HargaPemasok,
  TagihanPemasok, CMS (17 file) + PortalPelanggan, Outlet, Rekrutmen, Sales,
  RekonsiliasiBank, Kontrak, JadwalShift (7 file, 2026-12-12).

## Pilihan deploy

### A. Vercel — React + Supabase + foto Drive via endpoint GAS

1. Deploy aplikasi React dari repo ini ke Vercel (cara biasa).
2. Atur database Supabase di aplikasi (Pengaturan → backend Supabase).
   Data toko tinggal di Supabase; GAS tidak menyimpan data toko.
3. Upload folder `gas/` ini sebagai project Apps Script terpisah dan deploy
   sebagai Web App — caranya di `CARA-UPLOAD-GAS-RINGAN.txt`.
4. Tempel URL `/exec` Web App itu di aplikasi React
   (Pengaturan → Koneksi Google Sheets) dan hubungkan dengan PIN admin GAS.
   Endpoint ini dipakai aplikasi untuk **upload foto ke Drive** (dan login).
5. Tes: buka `<URL>/exec?action=ping` — harus menjawab `ok: true`.

### B. GAS saja — Web App + Sheets + foto Drive

1. Upload folder `gas/` ini sebagai project Apps Script dan deploy sebagai
   Web App — caranya di `CARA-UPLOAD-GAS-RINGAN.txt`.
2. Buka URL Web App. Saat pertama dipakai, sheet + header yang belum ada
   dibuat otomatis (55 sheet).
3. Login pertama dengan PIN admin wajib ganti PIN.
4. Semua data tinggal di Spreadsheet itu; foto produk tersimpan di Google
   Drive (folder dibuat otomatis).

## Batasan yang jujur

- **Auth PIN masih simpan di Sheet kecil** — PIN admin, sesi login, dan
  token perubahan PIN tersimpan di Spreadsheet yang sama (5 sheet sensitif
  yang tidak pernah keluar lewat jalur `?action=all`), bukan di Supabase.
  Ini bawaan dari versi penuh, bukan hal baru.
- **Tanpa kampanye / leads / keranjang terbengkalai by design** — lihat
  daftar di atas. Kupon, gift card, dan poin loyalitas kembali ADA sejak
  restore-b (7 kolom `transaksi` + `couponCode` di `tk_online_orders`
  kembali seperti versi penuh), jadi kode yang mengandalkan indeks kolom
  `transaksi` tidak lagi perlu penyesuaian khusus untuk ini.
- **Tanpa produksi / armada / proyek / helpdesk** — by design.
- **`doPost replace` kini berpenjaga** — sejak perbaikan toko-ringan-1
  (2026-12-11), `replace` lewat HTTP menolak `tk_journal` massal dan
  mempertahankan hash PIN pegawai, sama seperti `gasReplace`. Sebelumnya
  celah bawaan dari versi penuh; jangan expose URL `/exec` ke publik
  tanpa pembatasan akses.
- **Jurnal tidak seimbang bila `pays.paid > total`** — kini dijaga: checkout
  POS dengan bayar melebihi total ditolak server sebelum tulis apa pun.
  Residual: urutan tulis checkout (stok/transaksi dulu, jurnal belakangan,
  tanpa rollback) masih seperti versi penuh.
- **Token sesi dibawa di URL (`?token=`)** — token 12 jam tercatat di
  histori browser dan ikut tersalin bila link halaman dibagikan; jangan
  bagikan link halaman yang masih memuat token.
- **PIN plaintext warisan masih diterima** — nilai PIN lama yang tersimpan
  bukan hash masih bisa dipakai login sampai baris itu dimigrasi ke hash
  (pegawai dimigrasi otomatis saat login sukses).
- **Verifikasi baru mock-run, bukan live**. Kode diuji dengan harness
  mock (`vm` Node + mock SpreadsheetApp/DriveApp): **538 PASS, 2 FAIL dari
  540 tes** (sesudah perbaikan navigasi iframe 2026-12-12, yang menambah
  2 tes suntikan baseUrl/token di doGet; sebelumnya 536 PASS, 2 FAIL dari
  538 tes sesudah penghapusan 7 modul 2026-12-12, yang menambah 20 tes
  §37 dan menghapus 19 tes portal; sebelumnya 535 PASS, 2 FAIL dari 537
  sesudah peringan server toko-ringan-4 2026-12-11, yang
  menambah 20 tes §36; sebelumnya 515 PASS, 2 FAIL dari 517 sesudah menu hamburger drawer toko-ringan-3 2026-12-11, yang
  menambah 16 tes §35 perilaku drawer di Chromium headless; sebelumnya
  499 PASS, 2 FAIL dari 501 sesudah perbaikan follow-up N1–N3 2026-12-11,
  464 PASS, 2 FAIL dari 466 sesudah perbaikan toko-ringan-1 2026-12-11,
  406 PASS, 2 FAIL dari 408 sesudah keputusan (c)).
  Dua FAIL itu artefak tanggal di harness (tes menanyakan
  November 2026 sementara data harness bertanggal 11 Des 2026) dan gagal
  identik di versi penuh (328 PASS, 2 FAIL dari 330), jadi bukan regresi.
  Belum dites terhadap Apps Script / Spreadsheet sungguhan.
- **Load halaman ringan sesudah pemeriksaan pertama** — pemeriksaan
  55 sheet di awal tiap fungsi server kini ditandai di CacheService
  (kunci hash skema, TTL 6 jam); panggilan berikutnya langsung lewat.
  Beban terukur buka Dashboard turun 1.204 -> 54 panggilan sheet
  (2026-12-12, BUKTI.md §17). Load pertama sesudah cache kedaluwarsa
  tetap membayar pemeriksaan penuh sekali.
- **Navigasi antar-halaman lewat URL /exec yang disuntikkan server** —
  halaman disajikan sebagai template; `doGet` menyuntikkan URL Web App
  (`ScriptApp.getService().getUrl()`) sebagai `<base href>` + `BASE_URL`,
  plus token dan slug halaman. Tanpa itu, link relatif `?page=...` di
  dalam iframe Apps Script ter-resolve ke domain googleusercontent
  (userCodeAppPanel) dan login/fitur tidak bisa dipanggil (diperbaiki
  2026-12-12, BUKTI.md §16). Konsekuensi sandbox Apps Script: pindah
  halaman tanpa klik (mis. sesi kedaluwarsa saat halaman dibuka)
  tidak bisa otomatis — halaman menampilkan tombol **Masuk** untuk
  diklik; sesudah login, bila dasbor tidak terbuka otomatis karena
  server lambat, muncul tombol **Buka Dasbor** / **Buka Absensi**
  (2026-12-12, BUKTI.md §18).
- **Tampilan Web App GAS sudah tema terang seperti project utama**. Restyle
  2026-12-11 (BUKTI.md §12): latar #F8FAFC, kartu putih, primary biru
  #2563EB; tanpa Google Fonts dan tanpa fetch eksternal (kecuali face-api di
  3 halaman absensi). Navigasi pil sudah diganti menu hamburger drawer
  seperti Toko-Kita React (BUKTI.md §13, 2026-12-11): tombol ☰ di header,
  drawer 256px dengan kolom "Cari menu...". Sisi server sudah lebih ringan sejak toko-ringan-4 (BUKTI.md §14, 2026-12-11): `doGet` tidak lagi
  menjalankan `ensureSheets_` untuk halaman HTML biasa, dan tiap fungsi server kini memastikan sheet sendiri di awal. Jalur `?action=all` dan baca 1 sheet tetap memastikan. Beban per load halaman turun untuk Kasir dan Toko, tapi naik untuk Dashboard yang memanggil banyak fungsi gas sekaligus (angka ukur di BUKTI.md §14.4). Tujuh modul dihapus 2026-12-12 (BUKTI.md §15): PortalPelanggan, Outlet, Rekrutmen, Sales, RekonsiliasiBank, Kontrak, JadwalShift — drawer kini 31 link, sheet 55.
