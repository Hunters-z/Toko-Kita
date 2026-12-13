# Toko Kita 🏪

> English version: [README.en.md](README.en.md)

ERP + kasir lengkap untuk UMKM Indonesia — **ringan, tanpa server, gratis**. Alternatif simpel Odoo, dibuat dengan React + Vite + Tailwind + **shadcn/ui**.

![license](https://img.shields.io/badge/license-MIT-black)

> 🎨 **Desain**: tema biru-terang (`nusa-erp-blue`) — latar `#F7F9FB`, primer biru `#2563EB`, font Sora + Plus Jakarta Sans, ikon Lucide; mode gelap tersedia sebagai varian. Emoji dipakai sebagai fallback visual (mis. ikon produk tanpa foto).

## ✨ Fitur

**Penjualan**
- 🛒 **Kasir (POS)** — katalog + pencarian cepat (kolom cari cocok ke nama, kode, barcode, dan SKU — tidak peka huruf besar/kecil, bukan cuma nama), keranjang, **diskon per produk otomatis**, **PPN bisa diatur persennya** (tarif default 11%, boleh desimal, di Pengaturan) + toggle on/off — catatan: PPN nonaktif secara default sampai toggle dinyalakan, **split payment fleksibel** multi-metode (maks 4 baris, sisa live, kembalian dari uang diserahkan), **4 metode bayar** (Tunai / QRIS / Transfer / Debit), hitung **kembalian**, struk ringkas setelah bayar — bisa dicetak rapi lebar 80mm (saat print, hanya struk yang keluar, bukan seluruh halaman) — plus **Struk Penutup Sesi** saat tutup sesi (kas awal, tunai, non-tunai, total, retur, kas seharusnya, kas akhir, selisih, jumlah transaksi + tombol Cetak), **toast peringatan stok menipis/habis real-time**, **sesi kasir** (buka/tutup, selisih kas; nama kasir di buka sesi terisi otomatis dari akun login — pegawai → nama pegawai, admin → 'Admin' — tetap bisa diubah manual), **scan barcode kamera** di pencarian — scan cocok ke barcode / kode / SKU produk, kupon / poin loyalitas / gift card, **bayar nanti**, **tahan order**, retur (kembali ke rak asal barang), **pilih rak asal barang di keranjang** (produk dengan > 1 rak; default Otomatis/FIFO, kekurangan diambil dari rak lain dan pembagiannya tampil di struk; rak kosong tidak bisa dipilih; produk satu rak tanpa pemilih). Batas: printer thermal fisik belum dites (PDF hasil print adalah proksi); cetak thermal langsung (ESC/POS) belum ada
- 🧾 **Penjualan lengkap** — Quotation → Sales Order → Delivery → Invoice → Bayar, piutang terlacak, **CRM** pipeline pelanggan
- 📦 **Inventori** — stok real-time, **panel stok menipis di Dashboard**, atur diskon produk, produk punya **foto, barcode, SKU, kategori, deskripsi, dan satuan** (bawaan `pcs`; foto PNG/JPG/WebP/SVG maks 2 MB, dikecilkan otomatis < ~200 KB; pencarian juga cocok ke barcode/SKU/kategori/deskripsi), **stok per rak** (tiap produk bisa dibagi ke beberapa rak, mis. Rak A: 10 · Rak B: 2 — totalnya tetap stok global; penjualan mengurangi rak pertama yang masih berisi (FIFO), barang masuk ke rak pertama, retur kembali ke rak asal barang yang tercatat saat penjualan; opname menyesuaikan rak; jumlah rak harus sama dengan stok saat menyimpan, ada tombol "Samakan dengan stok"; bila jumlah rak ≠ stok tampil peringatan selisih di baris produk), **Log Barang** (masuk/keluar/jual/retur/opname/transfer, pelaku + stok lama → baru, filter + unduh CSV; filter diterapkan lewat tombol **Terapkan**, ketikan/pilihan di form tidak langsung menyaring), **stok opname** (hasil hitungan bisa masuk **stok global** tanpa zonasi atau ke **rak tertentu** — hitungan rak itu menjadi isi rak tersebut dan stok global dihitung ulang dari jumlah rak; bisa tambah **rak baru** langsung dari opname; produk tanpa rak otomatis masuk stok global; Log Barang mencatat targetnya, mis. "Opname Rak B: 4"). Produk lama tetap jalan: tanpa foto memakai emoji, tanpa SKU memakai id sebagai SKU, tanpa rak memakai satu rak "Rak Utama" berisi seluruh stok. Rak ikut tersinkron ke Google Sheets sebagai JSON di kolom `racks` (butuh redeploy Web App GAS oleh paduka agar live).
- 🎁 **Produksi & Paket** — gabungkan produk jadi 1 paket (mis. Hampers Kopi+Teh); komponen **otomatis keluar dari stok**; paket langsung muncul di Kasir

**Pembelian & Relasi**
- 📥 **Pembelian** — RFQ → **PO bernomor** → terima barang → vendor bill → bayar, **stok masuk otomatis**, riwayat pembelian
- 🏢 **Pemasok** — daftar pemasok + kontak + barang utama
- 👥 **Pelanggan** — CRM ringkas
- 🚪 **Portal Pelanggan** (2026-12-10) — pelanggan masuk dengan nomor HP + PIN untuk melihat quotation, pesanan, pengiriman, dan tagihan (tiap baris bisa diklik untuk rincian lengkap); **poin loyalitas** dari `tk_loyalty` (1 poin / Rp10.000, 1 poin = Rp100) + riwayat poin dari transaksi kasir; **konfirmasi bayar** di tagihan yang belum lunas (jumlah, metode Tunai/Transfer/Bank, tanggal, catatan/referensi) — hanya klaim yang menunggu verifikasi admin di halaman Invoice (Terima = catat pembayaran + jurnal, Tolak = status ditolak + catatan), tagihan tidak berubah sebelum diverifikasi; **ubah profil + alamat** (nama, nomor HP, alamat, catatan — bila nomor HP berubah, PIN login ikut berubah mengikuti 4 digit terakhir nomor baru); **unduh/cetak invoice** lewat tampilan siap-cetak + tombol Cetak/Simpan PDF (`window.print()`, tanpa library baru); **tetapkan pemilik record lawas** (2026-12-10, tindak lanjut audit toko-7 TK7-C7-F1): tagihan/quotation lawas tanpa pemilik yang namanya cocok 2+ pelanggan tidak bisa di-backfill otomatis dan tidak terlihat di portal siapa pun sampai admin menetapkan pemiliknya di halaman Invoice/Quotation (lencana 'Belum ada pemilik' + filter 'Hanya yang belum ada pemilik'); setelah ditetapkan, record itu hanya terlihat di portal pemilik yang benar, dan penetapan tercatat di Jejak Audit. Batas: hanya invoice + quotation yang bisa ditetapkan pemiliknya — pesanan (SO), pengiriman (DO), dan transaksi kasir (TX) belum bisa. Batas: PIN portal masih 4 digit terakhir nomor HP (lihat bagian keamanan) — portal tetap di balik rute admin.

**Keuangan & SDM**
- 💸 **Pengeluaran** — kategori + total
- 📊 **Laporan** — pendapatan vs pengeluaran, laba kas, piutang, produk terlaris (grafik), kehadiran harian; **ringkasan harian/mingguan (omzet, laba kotor, jumlah transaksi) di Dashboard**
- 🧮 **Akuntansi double-entry** — jurnal otomatis untuk penjualan, pembelian, dan pengembalian; **Jejak Audit** rinci (siapa mengubah apa, sebelum → sesudah)
- 🧑‍💼 **Pegawai** — akun pegawai dengan **username + PIN** untuk login. **Karyawan murni (2026-12-10):** `/admin` hanya untuk admin — pegawai yang membuka `/admin` dialihkan ke `/karyawan/absen`. Menu pegawai hanya menu pribadi (Absen, Riwayat Absensi, Izin/Cuti, Slip Gaji, Klaim Pengeluaran, Profil Saya, **Pengaturan Saya**) + Kasir/POS bila peran boleh (manajer/kasir). **Pengaturan Saya** (`/karyawan/pengaturan`) berisi ganti PIN akses (hash-aware, memakai `changePegawaiPin` — form lama di Profil selalu "PIN Lama salah" karena membandingkan plaintext dengan PIN yang sudah di-hash) dan mode gelap/terang. **Pembuat kupon dan gift card hanya untuk admin** — di Kasir pegawai, form buat + tombol Nonaktifkan disembunyikan; kasir tetap bisa memakai kode kupon di keranjang saat berjualan
- 📅 **Absensi wajah + GPS** — login per pegawai, absen masuk/pulang dengan **verifikasi wajah** (face-api.js, ambang 0,25; hanya deskriptor 128 angka yang disimpan saat pendaftaran wajah, bukan foto mentah — selfie absensi tetap disimpan sebagai foto untuk riwayat/verifikasi) + **lokasi GPS**: dicatat dalam/luar radius kantor (koordinat + radius diatur admin; bila lokasi toko belum diatur, pengecekan lokasi dilewati — absensi tetap jalan), riwayat dengan thumbnail + link Google Maps; antrean **"Perlu verifikasi"** dengan Setujui/Tolak oleh admin; check-out gagal tidak merusak rekaman masuk yang sah. Tombol kamera kini memasang stream setelah elemen video ter-mount (perbaikan 2026-11-30; dites headless dengan kamera palsu — video jalan dan "Ambil foto" menampilkan pratinjau). Batas: verifikasi 100% sisi klien, kamera asli belum dites, semua pegawai harus daftar ulang wajah
- 📅 **Izin/Cuti** — pengajuan izin/cuti dengan kuota; **Slip gaji** dan **klaim** karyawan

**Lainnya**
- ⚙️ **Pengaturan** — nama toko, **logo usaha bisa diganti** (kartu Toko: PNG/JPG/WebP/SVG maks 2 MB, dikecilkan otomatis maks 512px + WebP, target < 200 KB; tampil di header toko online, sidebar admin, drawer mobile, dan favicon; hapus → kembali tile "tk" di toko online — fallback sidebar admin adalah ikon Store; tidak ikut sinkron Sheets/GAS, belum dipakai di struk, tersimpan per perangkat), PPN, jam mulai shift, **lokasi & radius absensi**, **backup & pulihkan data (JSON)**, reset
- 📱 **Responsif penuh** — desktop, tablet, HP (bottom-nav mengambang ala aplikasi native)
- 🌙 **Mode gelap** — varian gelap tersedia (latar gelap `#0C1221`); sidebar mengikuti tema (ikut gelap di dark mode). Batas: permukaan dengan warna arbitrer dan grafik canvas tetap terang.
- ⌨️ **Command palette** — tekan Ctrl+K untuk mencari menu, produk, dan karyawan; kolom pencarian dengan lebar tetap; tombol **Scan Barcode** di samping kolom cari — scan cocok persis ke barcode / kode / SKU, lalu buka Inventaris bila peran boleh melihatnya, atau tambah produk ke keranjang Kasir bila tidak (produk tidak ketemu → toast, palette tetap terbuka supaya bisa coba lagi). Batas: kamera live di HP sungguhan belum dites (baru decode gambar di headless)
- 🛍️ **Toko online** — katalog untuk pembeli, keranjang, checkout (lihat bagian Toko Online di bawah)
- 💾 **Tanpa server** — data tersimpan lokal di perangkat (localStorage)

---

## 🏪 Mode Usaha

Satu aplikasi, empat cara jualan. Pilih di **Pengaturan → Mode Usaha** — klik mode hanya memilih (badge "belum disimpan"); tekan **Simpan pilihan** baru mode berlaku dan menu berubah. Selama belum disimpan, menu dan fitur tetap mengikuti mode lama; **Batalkan** membuang pilihan. Parameter per-mode (mis. min. grosir Retail, batas luas Percetakan) ikut staged sampai disimpan. Menu **Meja**/**Dapur** (hanya Cafe) dan **Penyewaan** (hanya Sewa) hanya muncul pada modenya — untuk admin maupun karyawan, di sidebar maupun Ctrl+K.

| Mode | Yang berubah |
|---|---|
| **Retail** (bawaan) | Toko biasa. Grosir otomatis: beli ≥ 10 harga grosir per baris. |
| **Cafe/Restoran** | Menu **Meja** + **Dapur** muncul di sidebar. Kelola daftar meja (default Meja 1–10) + link self-order per meja (aplikasi menyediakan URL + kode meja; gambar QR dibuat di luar aplikasi). Antrean pesanan di Dapur ("Siap disajikan" → "Selesai"). Di Kasir: pilih meja, tab "Pesanan Masuk", struk mencantumkan nama meja. Di toko online: pelanggan buka link `?meja=...` → banner "Pesanan untuk Meja X", kurir terkunci "ambil di toko". |
| **Percetakan** | Produk bisa diisi Panjang × Lebar (meter) di Inventaris; harga produk dibaca per m²; di Kasir luas dihitung otomatis (mis. 3 × 1,5 m = 4,5 m²) dan struk berisi rincian dimensinya. |
| **Sewa/Rental** | Produk bisa diisi tarif sewa per hari + deposit di Inventaris (hanya mode Sewa). Di Kasir: sewa, bukan jual — pilih durasi (hari), tanggal kembali terhitung otomatis, total = biaya sewa + PPN + deposit; struk berisi rincian sewa. Halaman **Penyewaan**: daftar sewa aktif, tombol Kembalikan (deposit kembali; kalau telat kena denda = tarif harian × hari telat, dipotong dari deposit). Deposit dicatat ke akun Uang Muka Diterima 1400 (bukan pendapatan). Stok berkurang saat disewa, kembali saat dikembalikan. |

Catatan: sewa via toko online belum ada — toko online tetap jual biasa.

---

## 🛒 Reservasi Marketplace

Halaman **Reservasi Marketplace** (menu Penjualan, semua mode usaha) — terpisah dari Kasir, tapi satu database stok yang sama. Untuk order dari marketplace yang uangnya masuk belakangan (setelah customer menerima barang):

| Langkah | Yang terjadi |
|---|---|
| Buat reservasi | Pilih marketplace, no. order, pelanggan, barang + qty + harga. Barang dipilih lewat kolom **Cari produk…** (ketik nama/SKU — daftar mengecil ke yang cocok, lengkap dengan harga dan stok; produk stok 0 tidak bisa dipilih). **Stok langsung berkurang** saat reservasi dibuat (move `reservation` di Jejak Stok). Qty yang diminta tidak boleh melebihi stok. |
| Dikirim (opsional) | Tandai barang sedang dalam perjalanan. |
| Diterima | Konfirmasi barang sudah diterima customer — **omset masuk saat itu**: bruto ke Pendapatan Penjualan 4100, fee ke Biaya Admin Marketplace 5210, uang diterima ke Saldo Marketplace 1120. HPP diposting ke 5100/1300 bila ada data harga beli (seperti penjualan POS). |
| Dibatalkan | Stok kembali ke gudang (move `return`). Reservasi yang sudah Diterima tidak bisa dibatalkan. |

- **Marketplace apa saja**: preset Shopee, Tokopedia, TikTok Shop, Lazada — tambah/ubah/hapus sendiri lewat Kelola marketplace (nama + fee). Marketplace yang masih dipakai reservasi tidak bisa dihapus (nonaktifkan saja).
- **Fee per marketplace**: persen dan/atau nominal, bisa diubah. Dipakai sebagai default saat konfirmasi Diterima, dan masih bisa diubah di sana.
- **Uang diterima bisa diinput sendiri**: dialog konfirmasi menampilkan bruto, fee terhitung, dan kolom Uang diterima yang terisi otomatis (bruto − fee) tapi bisa diubah sesuai yang benar-benar masuk. Selisih dicatat ke Beban Operasional 5200 (diterima kurang — potongan lain marketplace) atau Pendapatan Jasa 4200 (diterima lebih), supaya jurnal selalu seimbang. Jurnal memakai angka yang diinput.
- **Saldo per marketplace**: kartu di atas halaman menampilkan saldo (total uang diterima yang masih dipegang marketplace) dan omset per marketplace.

---

## 🛍️ Toko Online

Toko untuk pembeli di `/` — katalog, keranjang, checkout, "Sering dibeli bersama", kupon, dan self-order meja (mode Cafe/Restoran). Alamat lama `/belanja` dialihkan ke `/`.

Kartu produk gaya marketplace: foto dominan (foto Drive diutamakan atas data URL lokal; tanpa foto memakai gradasi + emoji besar), badge diskon % (hanya bila diskon > 0), harga efektif besar + harga dasar dicoret, indikator stok ("Stok menipis" bila ≤ min. stok, "Sisa N <satuan>"), chip kategori, "Terjual N" (hanya bila ada penjualan nyata), dan tombol Keranjang yang jelas; klik kartu membuka Quick View (dialog lebar, bar atas "Preview Produk • Kategori", satu foto dengan zoom saat hover di desktop / ketuk di HP, kotak harga, bagian Deskripsi, stepper jumlah + Subtotal, tombol "+ Keranjang" dan "Beli Sekarang" yang langsung membuka keranjang; tanpa galeri foto, rating, ulasan, atau varian — datanya memang tidak ada). Sejak 2026-12-07: bagian Deskripsi menampilkan deskripsi asli per produk (sebelumnya produk tidak punya deskripsi sehingga hanya tampil catatan kasir generik yang sama di semua produk; 6 produk bawaan kini punya deskripsi singkat Bahasa Indonesia dan produk lama mendapat deskripsi yang sama saat dimuat), baris aksi (stepper + Subtotal + kedua tombol) menempel di bawah dialog sehingga selalu terlihat tanpa menggulir di HP; sejak 2026-12-07 (rapi) foto produk di HP memakai rasio 16/10 (desktop tetap persegi) supaya kotak harga terlihat penuh saat sheet dibuka tanpa tertutup baris aksi, dan keranjang pembeli tersimpan di localStorage (`tk_cart_v1`) lalu dipulihkan saat halaman dimuat ulang — sebelumnya keranjang hilang setelah reload; keranjang yang dipulihkan menyesuaikan harga/stok produk terbaru dan membuang item yang produknya sudah tidak ada. Seksi **Terlaris** dihitung dari transaksi nyata (total qty terjual per produk) — tidak tampil sama sekali bila belum ada transaksi. Yang **tidak ada** (jujur, karena datanya memang tidak ada): rating/bintang, ulasan, lokasi toko, dan flash sale. Sejak 2026-12-09 (perbaikan temuan uji HP): katalog bawaan jadi 12 produk — 6 sembako + 6 mainan (Boneka Beruang Teddy 30cm, Mobil-Mobilan Diecast 1:32, Balok Susun Kayu 100 pcs, Puzzle Kayu Hewan, Boneka Kelinci 25cm, Robot Mainan Dancing) — toko yang tersimpan sebelum ini mendapat 6 mainan saat dimuat; ke-12 produk punya foto asli di `public/products/` (lokal saja — 12 JPG belum di-push ke repo; produksi masih emoji fallback; foto Drive tetap diutamakan bila ada); mode gelap mengikuti preferensi sistem bila belum ada pilihan tersimpan (pilihan manual tetap menang, diterapkan sebelum React dimuat supaya tidak kedip); pengalih bahasa ID/EN di header toko (deskripsi produk berbahasa Inggris bila EN; tanpa bahasa Arab atas keputusan paduka 2026-12-09); menu Urutkan menutup saat halaman di-scroll; chip filter memakai label pendek di HP supaya ketiganya muat; kartu produk di HP memakai rasio 4:3 dan hero dipadatkan (tombol "Lihat Produk" + baris info pembayaran hanya dari sm ke atas) supaya tombol Keranjang baris pertama terlihat penuh tanpa menggulir di HP. Terverifikasi 11/11 cek headless (390×844, 360px) — catatan verifikasi lokal 2026-12-09.

**Banner promo geser (carousel, 2026-12-13):** banner besar paling atas (sesudah header, sebelum hero teks, seperti etalase Blogger) yang bergeser otomatis tiap 5 detik, dengan indikator titik, geser sentuh (swipe) di HP, tombol panah di desktop, berhenti saat disentuh/hover/fokus, dan menghormati `prefers-reduced-motion`. Diatur tanpa edit kode di admin **Website & Online Store → Banner promo geser**: tambah/hapus banner (maksimal 12), geser urutan naik/turun, aktif/nonaktif per banner; tiap banner berisi URL gambar (https/http atau path internal `/…`), judul, subjudul, teks tombol, dan link tujuan (https/http, atau link internal seperti `#katalog`; link eksternal dibuka di tab baru dengan `rel="noopener"`). Banner tersimpan bersama pengaturan website lain di DB utama (`tk_website_settings`), jadi mengikuti backend data yang aktif (Lokal/Supabase/MySQL) lewat jalur simpan yang sama — sinkron GAS/Sheets tidak membawa konfigurasi website (batas lama, sama seperti hero). Tanpa banner aktif, toko tampil seperti sebelumnya (hero + badge promo teks lama tetap bekerja); data pengaturan lama tanpa field banner tetap aman.

Dibangun ulang dengan komponen **shadcn/ui**: kartu produk (Card), badge diskon/stok (Badge), semua tombol (Button), keranjang sebagai **Sheet** slide-over dari kanan, dan form checkout shadcn (Input, Label, Textarea, Select). Logika tidak berubah: harga efektif + harga dasar dicoret, cross-sell, kupon, dan parameter meja tetap sama. Catatan mode gelap: kartu produk masih memakai warna hardcoded (`bg-white` + `dark:`) — terbaca di kedua mode, tapi bukan token tema shadcn.

---

## 🚀 Instalasi A — Vercel (dianjurkan)

1. Import repo ini di [vercel.com/new](https://vercel.com/new)
2. Framework terdeteksi otomatis: **Vite** · tidak perlu env var apa pun kalau pakai backend Lokal (bawaan). Kalau pakai Supabase/MySQL, isi env var di dashboard — lihat bagian [Deploy](#-deploy-ke-vercel).
3. **Deploy** → URL langsung hidup

Header keamanan (CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy — `camera=(self)` karena scan barcode & absensi wajah memakai kamera) diatur di `vercel.json`.

**Jalankan lokal:**
```bash
git clone https://github.com/Hunters-z/Toko-Kita
cd Toko-Kita
npm install
npm run dev          # http://localhost:5173
npm run build        # produksi ke dist/
```

**Deployment live:** https://toko-kita-sooty.vercel.app

**Model face-api (absensi wajah):** model pengenal wajah (~7 MB, 7 file di `public/models/`) sengaja tidak ada di repo — file shard binernya diabaikan git. Clone baru otomatis mendapatkannya lewat `npm install` (postinstall menjalankan `scripts/copy-face-models.mjs`, menyalin model dari paket npm `@vladmandic/face-api`). Kalau model belum ada, jalankan manual: `node scripts/copy-face-models.mjs`. Tanpa model ini, pendaftaran dan verifikasi wajah tidak jalan.

---

## 📊 Instalasi B — Google Apps Script (alternatif, 1 project Google)

Cocok kalau kamu **tidak mau deploy apa pun** dan ingin datanya di Google Sheets milikmu sendiri.
Satu project Google = database + backend + API.

### Langkah demi langkah

**1. Buat spreadsheet database**
- Buka 👉 [sheets.new](https://sheets.new)
- Beri nama: **Toko Kita DB**

**2. Buka editor Apps Script**
- Menu **Ekstensi → Apps Script**
- Hapus semua isi `Code.gs` yang muncul
- Buka file [`google-apps-script/Code.gs`](google-apps-script/Code.gs) di repo ini → **copy seluruh isinya** → tempel ke editor
- Simpan (Ctrl+S), beri nama project: **Toko Kita API**

> Catatan 2026-11-30: kode GAS di tree lokal sudah dipecah ke 20 file `.gs` (`Code.gs` + 19 file `Api*.gs`/`SheetsUtil.gs`/dst.) — pemecahan ini **belum di-push** ke remote, jadi langkah di atas mengikuti isi repo remote saat ini (satu `Code.gs`). Bila pemecahan sudah di-push, salin ke-20 file `.gs` (plus file `.html` yang dipakai), bukan hanya `Code.gs` — `Code.gs` saja memanggil fungsi dari file lain dan Web App-nya akan gagal.

**3. Deploy sebagai Web App**
- Tombol **Deploy → Deployment baru**
- Klik ikon gerigi → pilih jenis **Aplikasi web**
- Isi:
  - **Deskripsi**: `Toko Kita API v1`
  - **Jalankan sebagai**: **Saya** (akun Google kamu)
  - **Siapa yang punya akses**: **Siapa saja** (Anyone)
- Klik **Deploy** → **Izinkan akses** (Authorize) → pilih akun → *Advanced → Go to Toko Kita API (unsafe)* → **Allow**
- **Salin URL Web App** yang muncul. Bentuknya:
  ```
  https://script.google.com/macros/s/AKfycb..../exec
  ```

**4. Selesai — langsung bisa dipakai**

Buka URL itu di browser dengan tambahan parameter:

| Perintah | Fungsi |
|---|---|
| `<URL>?action=ping` | Cek backend hidup |
| `<URL>?action=all` | Ambil **semua** data (JSON) |
| `<URL>?action=produk` | Ambil satu tabel (produk/transaksi/pelanggan/invoice/pegawai/absen/pemasok/pengeluaran/pembelian) |
| `POST <URL>` body `{"table":"transaksi","row":{...}}` | Tambah satu baris |

**5. Sheet otomatis terbentuk**

Saat pertama diakses, Apps Script membuat 80 sheet dengan header siap pakai. Sheet utama:

`produk` · `transaksi` · `pelanggan` · `invoice` · `pegawai` · `absen` · `pemasok` · `pengeluaran` · `pembelian` · `izin` · `gaji` · `website` · `opname` · `tk_wajah` (deskriptor wajah) · `tk_sales_orders` · `tk_journal` · `tk_audit_log` · …

Daftar lengkap 80 sheet ada di [`gas-build/SKEMA-SHEETS.md`](gas-build/SKEMA-SHEETS.md).

Kamu bisa **menambah/mengedit baris langsung di Google Sheets** — API akan membaca data terbaru.

### Cara pakai bersama aplikasi React

Di aplikasi Toko Kita (mode Vercel), buka **Pengaturan → Sinkron Google Sheets** dan tempel URL `/exec` tadi.
Lalu **hubungkan dengan PIN admin Web App GAS** (kolom PIN di kartu yang sama, tombol "Hubungkan") — sejak
perbaikan keamanan 29 Nov 2026, sinkron **wajib login**: tanpa token sesi admin, server menolak tarik/dorong data.
Sesi berlaku 12 jam; bila kedaluwarsa, hubungkan ulang (data lokal tidak berubah saat sinkron ditolak).
**PENTING — deploy bersamaan:** setelah memperbarui `Code.gs`, deploy ulang Web App-nya (Deploy → Kelola
deployment → ✏️ → Versi baru) **bersamaan** dengan deploy aplikasi React yang baru. Deployment GAS lama menolak
sync aplikasi baru, dan aplikasi lama (tanpa token) ditolak deployment GAS baru.

**Foto produk via Google Drive (sinkron foto):** saat produk disimpan di Inventaris dan GAS terhubung (URL + token sesi admin), foto baru diunggah ke Drive lewat `doPost` aksi `upload` (`uploadFotoGas` di `src/lib/gas-adapter.js`) dan URL gambar langsung-nya disimpan di kolom `p.photoUrl` — URL pendek yang ikut sinkron Sheets, sementara data URL lokal (`p.photo`, ~200 KB) tidak pernah masuk Sheets (satu sel maks 50.000 karakter) dan tetap disimpan sebagai fallback. Tampilan memakai `p.photoUrl` dulu, baru `p.photo` (`productPhotoSrc` di `src/lib/productPhoto.js`). **Syarat:** `Code.gs` yang baru HARUS di-redeploy sebagai Web App bersamaan dengan aplikasi React yang baru — pastikan Web App sudah di-redeploy setelah 2026-11-30. File foto di Drive di-sharing "siapa pun yang punya link bisa lihat" supaya gambar tampil tanpa login Google (hanya foto produk; selfie absensi & kwitansi tetap privat). Bila GAS tidak terhubung, foto tetap tersimpan lokal dan aplikasi menampilkan peringatan toast "Foto hanya tersimpan lokal". **Batas jujur:** unggah Drive asli belum dites live (baru lewat mock); gagal unggah tidak pernah menggagalkan penyimpanan produk.

Untuk saat ini kamu juga bisa memakai Sheet sebagai sumber data untuk:
- **Looker Studio** (dashboard gratis dari Google) → Data source: URL `?action=all` — **tidak lagi bisa tanpa
  token sejak 29 Nov 2026** (butuh `?action=all&token=<token sesi admin>`, token kedaluwarsa 12 jam; untuk
  dashboard permanen, pakai konektor Sheets langsung, bukan URL ini)
- **Add-on / script lain** yang memanggil API yang sama (wajib kirim token admin, lihat `gas-build/API-SERVER.md` §1)

### Gap parity (jujur)

Versi Google Apps Script belum setara dengan aplikasi React. Yang **belum** dibangun di GAS:
- **PPN bisa diatur %** — GAS masih PPN 11% hardcoded.
- **Split payment fleksibel** — GAS masih split 2-metode (metode ke-2 selalu sisa).
- **Mode Sewa/Rental** — belum ada di GAS sama sekali.
- **Reservasi Marketplace** — belum ada di GAS sama sekali (butuh sheet baru: reservasi + marketplace).

Bila mau parity, perlu dibangun terpisah lalu deploy ulang Web App.

### Tips & catatan
- **Update kode**: setelah mengubah `Code.gs`, deploy ulang lewat **Deploy → Kelola deployment → ✏️ → Versi baru** (URL deployment tetap sama — perilaku platform Apps Script).
- **Jangan bagikan URL publik** kalau data sensitif — akses "Anyone" berarti siapa pun yang punya URL bisa
  membuka halaman Web App. Sejak 29 Nov 2026, URL saja **tidak cukup** untuk membaca/menulis data: `?action=all`,
  `?action=<sheet>`, dan `doPost` butuh token sesi admin (didapat lewat login PIN di aplikasi / halaman Login).
  Yang masih terbuka tanpa token hanya `?action=ping` (uji koneksi). Untuk internal, ganti akses ke **Saya**
  lalu pakai dengan login Google.
- Butuh mode **sepenuhnya spreadsheet tanpa React**? Cukup pakai sheet `produk` + `transaksi` dan buat form input lewat **Data → Buat formulir**.

---

## 💾 Backend data

Aplikasi ini **local-first**: data tinggal di perangkat (`localStorage`) dan
aplikasi tetap jalan penuh tanpa internet. Backend jarak jauh hanya tempat
sinkron di latar belakang antar perangkat — bukan database utama.

| Backend | Cocok untuk | Cara pilih |
|---|---|---|
| **Lokal** (bawaan) | Satu perangkat, tanpa setup | Tidak perlu apa-apa |
| **Supabase** | Multi-perangkat, tanpa kelola server | Pengaturan → Backend data, isi URL + anon key project Supabase. Panduannya ada di dalam aplikasi: buat project → jalankan `supabase/schema.sql` di SQL Editor (tombol Salin SQL) → jalankan blok kebijakan A → tempel URL + anon key → Uji Koneksi. Pesan gagal Uji Koneksi sudah diterjemahkan ke bahasa Indonesia beserta langkah perbaikannya. Uji Koneksi memeriksa baca + tulis (baris uji sementara yang langsung dihapus) supaya penolakan RLS yang diam-diam ikut ketahuan. Fitur/koleksi baru otomatis ikut tersinkron (satu baris `toko_kita_kv` — satu tabel untuk jalur blok A; blok B menambah tabel allowlist `toko_kita_admins`) — tidak perlu tambah tabel/SQL lagi. |
| **MySQL** | Data di server/MySQL sendiri | Pengaturan → Backend data, isi URL API + API key server tipis `server/` |

Detail lengkap — arsitektur, env var, skema tabel, aturan gabung/konflik,
keamanan, dan batas-batasnya — ada di [`docs/data-layer.md`](docs/data-layer.md).

**Aturan eksklusif (2026-12-10): hanya satu backend data yang jalan.**
Sinkron data Google Sheets (Instalasi B) hanya aktif bila backend-nya Lokal.
Bila backend Supabase/MySQL aktif, sinkron Sheets ditolak (`syncGas`
melempar galat) dan tombol Sinkronkan di Pengaturan nonaktif — ganti Backend
Data ke Lokal untuk memakai sinkron Sheets lagi. **Pengecualian: foto produk
tetap boleh ke Drive** (perintah paduka 2026-12-10): unggah foto ke Drive
lewat GAS tetap jalan di backend apa pun selama GAS terhubung (URL + token
sesi), karena foto adalah file, bukan sinkron data. Tombol Hubungkan dan Uji
Koneksi di Pengaturan tetap aktif di backend apa pun. Sesi GAS yang sudah ada
tidak otomatis diputus saat ganti backend — gerbangnya yang memblokir
pemakaian sinkron.

---

## 🌐 Deploy ke Vercel

1. Import repo ini di [vercel.com/new](https://vercel.com/new).
2. **Framework Preset**: **Vite** (biasanya terdeteksi otomatis).
3. **Build Command**: biarkan default (`npm run build`) — skrip build hanya menjalankan Vite.
4. **Output Directory**: `dist` (default Vite).
5. **Environment Variables** — di dashboard Vercel (Settings →
   Environment Variables), isi hanya yang kamu pakai:

   | Variabel | Kapan diisi |
   |---|---|
   | `VITE_DB_ADAPTER` | Kalau backend awal bukan Lokal (`supabase` / `mysql`) |
   | `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` | Kalau backend awal Supabase |
   | `VITE_MYSQL_API_URL` | Kalau backend awal MySQL (URL server tipis `server/`) |

   Backend Lokal tidak butuh env var apa pun. Env var hanya nilai **awal**:
   kredensial yang diisi di Pengaturan menimpa env, dan env baru berlaku
   setelah **deploy ulang** (env Vite dibekukan saat build).
6. **Deploy** → URL langsung hidup. Routing SPA sudah ditangani
   `vercel.json` (semua path diarahkan ke `/index.html`).

---

## 🖥️ Self-host

### Hosting statis (aplikasi saja)

```bash
npm run build        # hasil build ke dist/
npx serve dist       # sajikan di http://localhost:3000
```

Dengan nginx, arahkan root ke `dist/` dan jatuhkan semua path yang bukan
file ke `index.html` (React Router):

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

### Server MySQL tipis (hanya kalau pakai backend MySQL)

Server tipis di `server/` (Node stdlib `http` + `mysql2`) hanya menyimpan
dan mengembalikan seluruh isi DB sebagai satu dokumen JSON — tanpa logika
bisnis. Cara menjalankan:

```bash
cd server
npm install
# isi env (koneksi MySQL + API key) — lihat server/README.md
node index.js
```

Jalankan sebagai layanan yang tetap hidup (mis. `systemd` atau `pm2`) dan
di belakang HTTPS. Untuk MySQL-nya sendiri: buat database + user khusus,
lalu buat tabel `kv_store` sesuai skema di `server/schema.sql`. Detail
lengkap (env server, endpoint, skema) ada di `server/README.md` dan
[`docs/data-layer.md`](docs/data-layer.md).

Catatan: `server/README.md` dan `docs/data-layer.md` §4.2 masih menulis
`GET /api/health` tanpa auth — itu kedaluwarsa; yang benar: semua `/api/*`
termasuk `/api/health` wajib `X-Api-Key` (lihat § Perbaikan keamanan TK-1).

---

## 🔒 Privasi
- **Mode Vercel**: data tinggal di perangkat (localStorage), tidak pernah dikirim ke mana pun.
- **Mode Apps Script**: data tinggal di Google Sheets milikmu sendiri, di akun Google-mu.
- **Mode Supabase/MySQL**: data tersinkron ke backend pilihanmu sendiri (project Supabase / server MySQL milikmu). Anon key Supabase dan API key MySQL terlihat di browser — perlindungan sebenarnya adalah RLS (Supabase) dan pemeriksaan API key + CORS + HTTPS di server (MySQL). Detailnya di [`docs/data-layer.md`](docs/data-layer.md#6-keamanan--baca-sebelum-memakai-backend-jarak-jauh).

---

## 🔐 Perbaikan keamanan TK-1 (2026-12-03)

Perintah audit mesin menemukan **49 temuan** (2 High, 11 Medium, 22 Low, 14 Info).
Putaran perbaikan 2026-12-03 memperbaiki temuan-temuan berikut di tree lokal ini (**sudah di-push 2026-12-03**, commit `0d6641d8` + `927582c1` + `160c71d6`; laporan lengkap per-temuan ada di `FIX-REPORT-TK1.md`, dokumen lokal yang tidak ikut di-push):

| Area | Perbaikan |
|---|---|
| Auth server GAS | **Auth PIN server-side (GAS):** `loginAdmin` (PIN → token sesi SHA-256+salt, berlaku 12 jam), `requireAdmin_`, throttle 5 gagal / 5 menit; `doGet`/`doPost` menolak tanpa token (`doPost` tanpa login → gagal dengan pesan yang jelas). `?action=ping` tetap tanpa auth (uji koneksi). |
| Sanitasi respons GAS | Kolom sensitif tidak dikirim (`PIN_HASH`, `hash_pin`, `portal_pin`). |
| Lockfile (TK1-B1-F1–F5) | **Regenerasi lockfile** (`package-lock.json` v3) dan upgrade toolchain (vite 6, react-router 7.18.5, esbuild 0.25.12); audit ulang TK-2: react-router/vite/esbuild 0 advisory; tersisa 4 advisory dev-tooling (cross-spawn, glob, minimatch). Verifikasi terhadap lockfile baru kemudian jalan di putaran TK-2 (build bersih, smoke 9/9 — laporan lokal) dan di audit mesin berikutnya (toko-2, toko-3, toko-4: OSV 0 rentan dari 682 paket, build bersih). |
| Header Vercel (TK1-E2-F1, Info) | `vercel.json` menambah `Permissions-Policy` (masih `camera=(self)` karena scan barcode & absensi wajah memakai kamera). |
| Portal pelanggan (TK1-A3-F1, Medium) | **PIN portal = 4 digit terakhir nomor HP**, throttle login 5/5 menit, log login gagal. **Catatan:** tidak ada UI Admin untuk menampilkan PIN portal saat ini. |
| Deploy GAS | **Deploy ulang GAS + redeploy preview** oleh paduka; `?action=ping` tanpa auth; `?action=all` memerlukan token sesi admin; audit trail `tk_audit_log` untuk sync |
| `doPost` aman | **Tambah `doPost` aman** dengan sanitasi, validasi skema dan tipe, `?action=sync` + `syncGas` (tarik/dorong seluruh DB, resolusi konflik Sheets menang), `?action=sync` untuk Sync dari UI |
| Token API GAS | **Token diperpanjang 12 jam** (sesi admin). |
| Server MySQL (TK1-D2-F3, Low) | Semua `/api/*` kini wajib `X-Api-Key` (`server/index.js:280-283`), termasuk `/api/health`; rate-limit 120 permintaan/menit/IP (`server/index.js:116,286`). |
| CORS server MySQL | `server/index.js` hanya mengizinkan origin yang sama persis dengan env `ALLOWED_ORIGIN` (`server/index.js:86-87`); tanpa env, menolak semua origin. |
| Sanitasi error server | Error server memakai pesan generik (`server/index.js:206,211,247`) — pesan mentah MySQL tidak pernah dikirim ke klien. |

Catatan: ID temuan pada draf sebelumnya (A1-F6, A3-F3, E2-F2, LS-1-F2, J1-J5, B1-B4, B5-B9, J4) tidak cocok dengan laporan audit TK-1, jadi dihapus; ID yang dicantumkan di atas sudah dicocokkan dengan laporan audit TK-1. Pemetaan lengkap per-temuan ada di `FIX-REPORT-TK1.md` (lokal).

Perlu digarisbawahi:
- **Perubahan yang tidak berlaku ke deployment GAS lama**: tidak ada PIN acak per pelanggan — PIN portal selalu 4 digit terakhir nomor HP; tidak ada mekanisme rotasi (skema ini tidak berubah di putaran ini).
- **Nilai PIN seed lama masih tertulis** di `src/lib/session.js` — nilai ini **tidak lagi berlaku** untuk login; hanya tersimpan sebagai nilai yang dihapus (`REVOKED_SEED_PINS`, 2 nilai) agar jelas bahwa nilai tersebut sudah tidak bisa dipakai. Nilainya tidak dicantumkan di README ini.
- **Mode localStorage bisa diubah dari DevTools** (tidak ada cara untuk memblokirnya).
- **Arah push lokal → backend masih mengirim seluruh DB termasuk hash PIN** ke backend (push `push()` di `src/lib/adapters/supabase.js:81` / `mysql.js:109` — mengirim `db` secara utuh, tanpa menyaring hash PIN), termasuk hash PIN pegawai. Ini terjadi setiap kali data disinkronkan; tidak ada cara untuk memblokirnya tanpa mengubah arsitektur. Hash PIN tidak pernah ditampilkan di UI.
- **PIN portal pelanggan masih diturunkan dari nomor HP** (4 digit terakhir) + throttle 5/5 menit.
- **Logika PIN server GAS tidak diubah** oleh putaran ini (keputusan terpisah: sinkron PIN server GAS memerlukan penanganan khusus dan belum dibahas).

---

## 🔐 Perbaikan keamanan TK-2 (2026-12-03)

Audit mesin kedua menemukan **5 temuan baru** (3 Low, 2 Info) setelah perbaikan TK-1, di luar 49 temuan TK-1 yang diperiksa ulang (44 tertutup, 5 masih terbuka). Kelima temuan baru itu sudah diperbaiki di kode saat ini (terverifikasi dari kode, 2026-12-09). Perbaikan TK-1 sudah di-push 2026-12-03 (termasuk commit `160c71d6`) dan diverifikasi dinamis 2026-12-03 (laporan lokal `FIX-REPORT-TK1.md` §6.3 — dokumen tidak ikut di-push):

| Temuan | Bukti & perbaikan |
|---|---|
| **TK2-A1-F1 (Low)** — Pengambilalihan first-come lewat form ganti-PIN paksa | Pegawai seed kini tanpa PIN (`src/lib/store.js`: `pin:''`); PIN ditetapkan admin lewat menu Pegawai. |
| **TK2-A2-F1 (Low)** — Dashboard "Belum dibayar" tampil ke semua peran | Kini digerbang `canViewLaporan` (`src/pages/Dashboard.jsx:79`). |
| **TK2-C1-F1 (Low)** — Edit stok gagal `applyStockChanges`: stok tersimpan tanpa move | Kini pencatatan move gagal = simpan DIBATALKAN + toast error (`src/pages/Inventory.jsx:174-180`). |
| **TK2-C1-F2 (Info)** — `rackAlloc` retur sewa tidak divalidasi terhadap kuantitas | Kini di-clamp ke kuantitas retur (`src/pages/Rentals.jsx:98`, `clampRackAllocToQty`). |
| **TK2-A1-F2 (Info)** — Satu `getAdminSession()` tanpa `db` tersisa | Kini `getAdminSession(db)` (`src/pages/KaryawanGaji.jsx:41`). |

Perbaikan TK-1 sudah di-push 2026-12-03. (Aturan tetap untuk push berikutnya: README → audit → minta izin sebelum push.) Putaran TK-2 sudah diverifikasi dinamis 2026-12-03 (laporan lokal): build bersih, smoke 9/9, proof ulang 4/4 + 2/2 unit — tetapi masih belum ada validasi end-to-end (GAS live).

### Batas yang masih berlaku (jujur)

- **Supabase**: **Uji Koneksi berhasil 2026-12-10** — tabel `toko_kita_kv` + kebijakan blok A sudah jalan di project Supabase paduka (error RLS sebelumnya teratasi dengan menjalankan blok A); registrasi + login akun pertama terbukti live 2026-12-09. Sinkron data lokal → Supabase sudah dilakukan 2026-12-10 (dikonfirmasi paduka); cek di perangkat lain masih menunggu konfirmasi. **MySQL/GAS live masih belum divalidasi** (tanpa kredensial); skema SQL Supabase juga sudah dieksekusi dan diverifikasi terhadap Postgres 16.2 lokal (`supabase/schema.sql` — 1 tabel `toko_kita_kv` + RLS blok A; 1 skema blok A + 1 blok B yang tidak dipakai aplikasi ini).
- **Mode absensi wajah** masih memerlukan validasi live (kamera asli belum dites, pegawai harus daftar ulang wajah).
- **Penanda keamanan lain yang belum diperbaiki**: nilai PIN seed lama masih tertulis di `src/lib/session.js` (tidak lagi berlaku, hanya tersimpan sebagai nilai yang dihapus); tidak ada UI Admin untuk menampilkan PIN portal saat ini; **PIN portal pelanggan masih diturunkan dari nomor HP** (4 digit terakhir); **mode localStorage bisa diubah dari DevTools** (tidak ada cara untuk memblokirnya); arah push lokal → backend masih mengirim seluruh DB termasuk hash PIN ke backend (setiap kali data disinkronkan, tidak ada cara untuk memblokirnya tanpa mengubah arsitektur).

---

## 🗺️ Roadmap

- [x] **Toko online** — katalog + keranjang + checkout, "Sering dibeli bersama", kupon, self-order meja (mode Cafe/Restoran)
- [x] **Mode Usaha** — Retail, Cafe/Restoran, Percetakan, Sewa/Rental
- [x] **Reservasi Marketplace** (2026-12-09): stok berkurang saat reservasi dibuat, omset masuk saat Diterima, fee per marketplace (persen/nominal, bisa diubah), **uang diterima bisa diinput sendiri per transaksi**, marketplace custom (tambah/ubah/hapus), saldo per marketplace, jurnal seimbang otomatis (4100/1120/5210/5200/4200 + HPP bila ada harga beli) — **sudah di-push 2026-12-09 (b2a7c4ae), audit toko-3 SIAP PUSH**; terverifikasi 41/41 cek browser oleh builder (catatan verifikasi lokal)
- [x] **Pencarian produk di Reservasi + panduan Supabase di Pengaturan** (2026-12-09): kolom Cari produk di dialog reservasi (nama/SKU, stok 0 tidak bisa dipilih); panduan Supabase 4 langkah (buat project → jalankan `supabase/schema.sql` + blok A → isi URL + anon key → Uji Koneksi) + Uji Koneksi berbahasa Indonesia (5 kasus error + probe baca-tulis) — **sudah di-push 2026-12-09 (2be92ba1), audit toko-4 SIAP PUSH (119/119)**
- [x] **Harga lengkap per produk + Daftar Harga + foto profil admin** (2026-12-10): form Inventaris kini punya Harga Jual, Harga Beli (dipakai sebagai fallback HPP/AVCO bila belum ada riwayat pembelian), Diskon %, dan Harga Grosir per produk (mengalahkan pricelist Grosir global saat qty mencapai batas grosir); kolom Harga di tabel menampilkan Beli/Grosir bila diisi; textarea Deskripsi diperbesar (lebar penuh, bisa diubah tinggi). Pengaturan punya kartu **Daftar Harga** untuk mengubah % Harga Normal/Member/Grosir dan tambah daftar baru (tersimpan per perangkat, belum ikut sinkron). Foto profil admin bisa diunggah di Pengaturan → Keamanan — PIN Admin dan tampil di sidebar sebagai ganti huruf awal — **belum di-push, menunggu izin paduka**
- [x] **Perbaikan halaman Pegawai blank setelah sinkron** (2026-12-10): pegawai/pelanggan tanpa nama (baris hasil sinkron/restore yang kehilangan field `name`) membuat halaman Pegawai, Slip Gaji, dan Pelanggan blank total karena avatar memanggil `.slice` pada `undefined` — tambah dan ubah jadi mustahil. Kini baris tanpa nama diberi nama pengganti "Tanpa nama" saat data dimuat, tampilan avatar/nama dibuat aman di Pegawai, Slip Gaji, Pelanggan, Absen, dan Login, dan gagal simpan pegawai kini menampilkan pesan (dulu gagal diam-diam). Terverifikasi headless: halaman tampil lagi dan tambah pegawai jalan di atas data yang tadinya rusak — **belum di-push, menunggu izin paduka**
- [x] **Toko online (2026-12-07)**: deskripsi asli per produk, baris aksi Quick View menempel, foto 16/10 di HP, keranjang tersimpan (`tk_cart_v1`) — **sudah di-push (c54ca4fd)**
- [x] **Toko online (2026-12-09)**: 12 produk (6 sembako + 6 mainan), foto asli di `public/products/` (lokal saja, belum di-push), mode gelap mengikuti sistem, bahasa ID/EN tanpa Arab, menu Urutkan menutup saat scroll, chip filter pendek di HP, kartu 4:3 di HP, hero dipadatkan — **sudah di-push (5e3de0cc)**; terverifikasi 11/11 cek headless (catatan verifikasi lokal 2026-12-09)
- [x] **Perbaikan keamanan TK-1** (2026-12-03) — auth PIN server-side (GAS), sanitasi respons, regenerasi lockfile, `Permissions-Policy` — **sudah di-push (0d6641d8 + 927582c1 + 160c71d6)**; audit mesin: **JANGAN PUSH** di 49 temuan (2 High + 11 Medium + 22 Low + 14 Info)
- [x] **Perbaikan keamanan TK-2** (2026-12-03) — `/api/health` wajib auth, CORS ketat, rate-limit 120/menit, sanitasi error MySQL — **sudah di-push (160c71d6)**; audit mesin kedua: 5 temuan baru (3 Low + 2 Info)
- [x] **POS + PPN bisa diatur persennya** (tarif default 11%; PPN nonaktif secara default) + struk 80mm
- [x] **Sesi kasir + kembalian + split payment multi-metode** (maks 4 baris) + struk penutup sesi
- [x] **Pembelian + RFQ + PO** dengan stok masuk otomatis + vendor bill
- [x] **Akuntansi double-entry** + jejak audit rinci (siapa mengubah apa)
- [x] **Absensi wajah + GPS** (verifikasi wajah + lokasi, antrean "Perlu verifikasi")
- [x] **Izin/Cuti + slip gaji + klaim** karyawan
- [x] **UI shadcn/ui + ikon Lucide** (tema biru-terang; mode gelap sebagai varian)
- [x] **Sinkron dua arah Google Sheets dari UI** (ada di UI, belum dites di deployment sungguhan)
- [x] **Google Sheets (Apps Script) diperluas**: Finance, Sales, SCM, Marketing — total 80 sheet
- [x] **Halaman web Apps Script** (Beranda publik `Index.html` + halaman per peran: Admin, Kasir, Karyawan)
- [x] **Foto produk** — upload foto produk di Inventaris (unggah Drive asli belum dites live, baru mock)
- [x] **Audit Hallmark Design System** (skor 87/100, 2 issue ditemukan & diperbaiki)
- [x] **Supabase/MySQL adapter** — Supabase: registrasi + login terbukti live 2026-12-09, **Uji Koneksi berhasil 2026-12-10** (tabel + blok A sudah jalan di project Supabase paduka); MySQL masih dites melawan mock lokal, belum dengan layanan asli; sinkron lokal → Supabase sudah dilakukan 2026-12-10 (dikonfirmasi paduka), cek di perangkat lain masih menunggu konfirmasi
- [ ] **Dashboard GAS `?page=ui`** — slug `ui` belum terpetakan (saat ini jatuh ke Beranda publik)
- [ ] **Multi-outlet & multi-kasir** — halaman Outlet ada (daftar + pilih satu outlet aktif per perangkat), tapi bukan multi-outlet sungguhan
- [ ] **Cetak struk thermal (ESC/POS)** — saat ini hanya PDF hasil print
- [ ] **Approval Izin/Cuti & slip gaji PDF otomatis** — roadmap Q4 (slip gaji saat ini diunduh sebagai `.txt`, bukan PDF)

---

## 🛠️ Teknologi

- **React 18** + **Vite 6** + **Tailwind CSS 3**
- **shadcn/ui** + **Radix UI** (komponen)
- **Lucide** (ikon)
- **Recharts** (grafik)
- **face-api.js** (pengenal wajah — model diunduh saat install)
- **html5-qrcode** (scan barcode kamera)

---

## 🙏 Kredit Skill

| Skill | Pembuat | Repo |
|---|---|---|
| anti-slop | miqdadbadjuber | [github.com/miqdadbadjuber/anti-slop](https://github.com/miqdadbadjuber/anti-slop) |
| superpowers | obra | [github.com/obra/superpowers](https://github.com/obra/superpowers) |
| architecture-diagram-generator | Cocoon AI | [github.com/cocoon-ai/architecture-diagram-generator](https://github.com/cocoon-ai/architecture-diagram-generator) |
| hallmark | Nutlope | [github.com/Nutlope/hallmark](https://github.com/Nutlope/hallmark) |
| frontend-design | Anthropic | [github.com/anthropics/claude-code](https://github.com/anthropics/claude-code) |
| security-audit | Cloudflare | [github.com/cloudflare/security-audit](https://github.com/cloudflare/security-audit) |
| humanizer | blader | [github.com/blader/humanizer](https://github.com/blader/humanizer) |

Atribusi 4 skill (hallmark, frontend-design, security-audit, humanizer) menurut catatan instalasi; tidak terverifikasi dari isi file skill.

---

## 📄 Lisensi

MIT — (tidak ada file LICENSE di repo ini).
