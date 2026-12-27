# Toko-Kita Ringan — Backend Google Apps Script (GAS)

Versi kecil dan ringan dari backend Google Apps Script Toko-Kita. Ini **folder di
dalam repo Toko-Kita** (Hunters-z/Toko-Kita), **bukan** repo terpisah. Pengguna
bisa memakai folder ini dengan dua cara: deploy aplikasi React ke Vercel
(data di Supabase, foto di Google Drive lewat endpoint GAS ini), atau pakai
GAS saja (Web App + Sheets sebagai database + foto di Drive).

Isi folder ini:

- `gas/` — 19 file `.gs` (4.104 baris) + 45 file `.html` (20.067 baris) +
  `appsscript.json` (V8, zona waktu Asia/Jakarta)
- `README.md` — dokumen ini (Indonesia)
- `README.en.md` — versi Inggris
- `CARA-UPLOAD-GAS-RINGAN.txt` — langkah upload folder `gas/` dengan clasp
- `harness-ringan.cjs` — harness mock-run untuk versi ringan
- `drawer-test.cjs` — tes perilaku menu drawer di Chromium headless

Versi penuh (88 file, 80 sheet, 67 rute) tetap ada di folder GAS utama repo
Toko-Kita. Versi ringan ini memangkasnya menjadi 55 sheet dan modul yang
benar-benar inti saja.

## Fitur yang ada

- **Produk & stok** — produk, stok multi-gudang, lot, opname, transfer stok
- **Varian produk** — ukuran/warna per produk (kolom JSON `variants` di
  sheet produk, bentuk sama dengan React): tiap varian nama, SKU, harga
  jual, harga beli (HPP), stok sendiri; stok total = gabungan varian.
  Diatur di menu Inventori (panel Varian produk), dipilih di Kasir,
  Storefront, dan etalase Blogger; diskon % produk berlaku ke harga
  varian; retur/pengiriman/batal pesanan mengembalikan stok varian yang
  sama. Produk lama tanpa varian berjalan persis seperti sebelumnya.
- **Bungkus admin Blogger** — `?page=login&embed=blogger` mengizinkan
  halaman admin dibingkai iframe halaman Blogger (XFrame ALLOWALL
  hanya untuk permintaan embed itu) dan navigasi tetap di dalam
  iframe. Login PIN + sesi tetap server GAS; token tidak lewat Blogger.
  Tanpa `embed`, perilaku lama tidak berubah.
- **Penjualan & kasir (POS)** — sesi kasir, checkout tunai, bayar nanti,
  retur per item berkondisi Layak jual (stok jual) / Rusak-cacat
  (stok rusak terpisah `damagedStock`, tidak dijual lagi; jurnal rusak
  ke Beban Barang Rusak 5220), paket/bundle sebagai barang jualan; diskon % per produk tetap ada;
  tampilan kasir bersih seperti versi React (status sesi ringkas,
  Produk + Keranjang sebagai fokus, lalu tab Sesi Kasir / Order
  Tertahan / Retur / Hutang Pelanggan), tampilan
  HP pas selebar layar (tabel bisa digeser samping), dan tombol Cetak
  Struk hanya mencetak struknya (lebar kertas 80mm);
  kupon, gift card, dan poin loyalitas (lihat bawah) diterapkan di checkout
- **Kupon, gift card & poin loyalitas (bagian kasir)** — kupon persen/nominal
  (batas pakai, min. belanja, masa berlaku), gift card (saldo), poin
  loyalitas (1 poin per Rp10.000 belanja, 1 poin = Rp100; retur memotong
  poin proporsional); sheet `tk_coupons`, `tk_gift_cards`, `tk_loyalty`;
  buat kupon/gift card dari menu **Kupon & Gift Card** (halaman
  tersendiri; di Kasir voucher hanya diterapkan saat
  transaksi) — HANYA admin (kasir pegawai tidak bisa: form buat tidak
  ada di halaman Kasir pegawai dan server menolak tulis pegawai ke
  `tk_coupons`/`tk_gift_cards`); poin tampil
  di halaman Pelanggan
- **Pembelian** — PO, terima barang, vendor bill + bayar (backend RFQ dan
  harga pemasok tetap ada; layarnya tidak ada di versi ini, lihat bawah)
- **Pelanggan** — data pelanggan, riwayat
- **Keuangan & akuntansi** — pengeluaran, klaim, jurnal double-entry,
  CoA, trial balance, laba rugi, neraca, arus kas
- **Laporan** — dashboard (kartu ringkasan dengan sparkline garis melengkung tren penjualan/transaksi 7 hari dari transaksi nyata), aging piutang, ringkasan penjualan
- **Toko online — DISEMBUNYIKAN** — menu
  Toko Online / Pesanan Online / Website tidak ada di navigasi, dan rute
  lamanya (`?page=website|store|belanja|pesanan-online|storefront`) jatuh
  ke Beranda. Data (`website`, `tk_online_orders`) dan API-nya
  (`gasGetPublicStore`, `gasStoreCheckout`, `gasValidateCoupon`, dst.)
  tetap ada, jadi bisa dimunculkan lagi dengan mengembalikan rute + link menu
- **HRD** — pegawai, cuti/izin, payroll (slip gaji)
- **Absensi** — check-in/out, verifikasi wajah
- **Foto** — upload foto produk ke Google Drive (file dishare "siapa pun yang
  punya link bisa lihat" supaya bisa dimuat `<img>` tanpa login Google)
- **Auth** — login PIN admin / pegawai, sesi 12 jam, throttle;
  semua endpoint baca data (`gasAll`/`gasGet`/dst.) wajib token sesi
  admin/pegawai — jalur publik API toko online tetap ada tanpa login
  (`gasGetPublicStore`, `gasStoreCheckout`, `gasValidateCoupon`),
  walau halamannya disembunyikan
- **Audit trail** — jejak aktivitas

## Fitur yang dicopot (by design)

- **Marketing** — kampanye, leads, keranjang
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
  TagihanPemasok, CMS, PortalPelanggan, Outlet, Rekrutmen, Sales,
  RekonsiliasiBank, Kontrak, JadwalShift.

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
  daftar di atas. Kupon, gift card, dan poin loyalitas ada sebagai bagian
  kasir (7 kolom `transaksi` + `couponCode` di `tk_online_orders` sama
  seperti versi penuh), jadi kode yang mengandalkan indeks kolom
  `transaksi` tidak perlu penyesuaian khusus untuk ini.
- **Tanpa produksi / armada / proyek / helpdesk** — by design.
- **`doPost replace` berpenjaga** — `replace` lewat HTTP menolak
  `tk_journal` massal dan mempertahankan hash PIN pegawai, sama seperti
  `gasReplace`. Jangan expose URL `/exec` ke publik
  tanpa pembatasan akses.
- **Jurnal tidak seimbang bila `pays.paid > total`** — dijaga: checkout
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
  mock (`vm` Node + mock SpreadsheetApp/DriveApp): **544 PASS, 3 FAIL dari
  547 tes**, plus tes drawer **16/16 lulus** di Chromium headless.
  Tiga FAIL itu artefak tanggal di harness, bukan regresi: tes vendor bill
  memakai jatuh tempo tetap yang sudah lewat sehingga statusnya
  "Jatuh Tempo" (bukan "Sebagian"), dan tes slip gaji + ringkasan
  penjualan menanyakan November sementara data harness bertanggal hari
  tes dijalankan. Belum dites terhadap Apps Script / Spreadsheet sungguhan.
- **Load halaman ringan sesudah pemeriksaan pertama** — pemeriksaan
  55 sheet di awal tiap fungsi server ditandai di CacheService
  (kunci hash skema, TTL 6 jam); panggilan berikutnya langsung lewat.
  Beban terukur buka Dashboard 54 panggilan sheet.
  Load pertama sesudah cache kedaluwarsa
  tetap membayar pemeriksaan penuh sekali. `doGet` tidak
  menjalankan pemeriksaan sheet untuk halaman HTML biasa; jalur
  `?action=all` dan baca 1 sheet tetap memastikan.
- **Navigasi antar-halaman lewat URL /exec yang disuntikkan server** —
  halaman disajikan sebagai template; `doGet` menyuntikkan URL Web App
  (`ScriptApp.getService().getUrl()`) sebagai `<base href>` + `BASE_URL`,
  plus token dan slug halaman. Tanpa itu, link relatif `?page=...` di
  dalam iframe Apps Script ter-resolve ke domain googleusercontent
  (userCodeAppPanel) dan login/fitur tidak bisa dipanggil.
  Konsekuensi sandbox Apps Script: pindah
  halaman tanpa klik (mis. sesi kedaluwarsa saat halaman dibuka)
  tidak bisa otomatis — halaman menampilkan tombol **Masuk** untuk
  diklik; sesudah login, bila dasbor tidak terbuka otomatis karena
  server lambat, muncul tombol **Buka Dasbor** / **Buka Absensi**.
- **Tampilan Web App GAS tema terang seperti project utama** — latar
  #F8FAFC, kartu putih, primary biru
  #2563EB; tanpa Google Fonts dan tanpa fetch eksternal (kecuali face-api di
  3 halaman absensi). Navigasi memakai menu hamburger drawer
  seperti Toko-Kita React: tombol ☰ di header,
  drawer 256px dengan kolom "Cari menu".
