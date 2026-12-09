# Toko Kita 🏪

> English version: [README.en.md](README.en.md)

ERP + kasir lengkap untuk UMKM Indonesia — **ringan, tanpa server, gratis**. Alternatif simpel Odoo, dibuat dengan React + Vite + Tailwind + **shadcn/ui**.

![UI](https://img.shields.io/badge/UI-dark%20premium-F97316) ![bundle](https://img.shields.io/badge/bundle--gzip%20~200KB-16A34A) ![license](https://img.shields.io/badge/license-MIT-black)

> 🎨 **Desain baru**: dark premium — hitam #111, kartu radius 20px, aksen oranye, badge hijau, font Sora + Plus Jakarta Sans, semua ikon minimalis Lucide (tanpa emoji).

## ✨ Fitur

**Penjualan**
- 🛒 **Kasir (POS)** — katalog + pencarian cepat (kolom cari cocok ke nama, kode, barcode, dan SKU — tidak peka huruf besar/kecil, bukan cuma nama), keranjang, **diskon per produk otomatis**, **PPN bisa diatur persennya** (default 11%, boleh desimal, di Pengaturan) + toggle on/off, **split payment fleksibel** multi-metode (maks 4 baris, sisa live, kembalian dari uang diserahkan), **4 metode bayar** (Tunai / QRIS / Transfer / Debit), hitung **kembalian**, struk ringkas setelah bayar — bisa dicetak rapi lebar 80mm (saat print, hanya struk yang keluar, bukan seluruh halaman) — plus **Struk Penutup Sesi** saat tutup sesi (kas awal, tunai, non-tunai, total, retur, kas seharusnya, kas akhir, selisih, jumlah transaksi + tombol Cetak), **toast peringatan stok menipis/habis real-time**, **sesi kasir** (buka/tutup, selisih kas), **scan barcode kamera** di pencarian — scan cocok ke barcode / kode / SKU produk, kupon / poin loyalitas / gift card, **bayar nanti**, **tahan order**, retur (kembali ke rak asal barang), **pilih rak asal barang di keranjang** (produk dengan > 1 rak; default Otomatis/FIFO, kekurangan diambil dari rak lain dan pembagiannya tampil di struk; rak kosong tidak bisa dipilih; produk satu rak tanpa pemilih). Batas: printer thermal fisik belum dites (PDF hasil print adalah proksi); cetak thermal langsung (ESC/POS) belum ada
- 🧾 **Penjualan lengkap** — Quotation → Sales Order → Delivery → Invoice → Bayar, piutang terlacak, **CRM** pipeline pelanggan
- 📦 **Inventori** — stok real-time, **panel stok menipis di Dashboard**, atur diskon produk, produk punya **foto, barcode, SKU, kategori, deskripsi, dan satuan** (bawaan `pcs`; foto PNG/JPG/WebP/SVG maks 2 MB, dikecilkan otomatis < ~200 KB; pencarian juga cocok ke barcode/SKU/kategori/deskripsi), **stok per rak** (tiap produk bisa dibagi ke beberapa rak, mis. Rak A: 10 · Rak B: 2 — totalnya tetap stok global; penjualan mengurangi rak pertama yang masih berisi, barang masuk/retur ke rak pertama, opname menyesuaikan rak; jumlah rak harus sama dengan stok saat menyimpan, ada tombol "Samakan dengan stok"; bila jumlah rak ≠ stok tampil peringatan selisih di baris produk), **Log Barang** (masuk/keluar/jual/retur/opname/transfer, pelaku + stok lama → baru, filter + unduh CSV; filter diterapkan lewat tombol **Terapkan**, ketikan/pilihan di form tidak langsung menyaring), **stok opname** (hasil hitungan bisa masuk **stok global** tanpa zonasi atau ke **rak tertentu** — hitungan rak itu menjadi isi rak tersebut dan stok global dihitung ulang dari jumlah rak; bisa tambah **rak baru** langsung dari opname; produk tanpa rak otomatis masuk stok global; Log Barang mencatat targetnya, mis. "Opname Rak B: 4"). Produk lama tetap jalan: tanpa foto memakai emoji, tanpa SKU memakai id sebagai SKU, tanpa rak memakai satu rak "Rak Utama" berisi seluruh stok. Rak ikut tersinkron ke Google Sheets sebagai JSON di kolom `racks` (butuh redeploy Web App GAS oleh paduka agar live).
- 🎁 **Produksi & Paket** — gabungkan produk jadi 1 paket (mis. Hampers Kopi+Teh); komponen **otomatis keluar dari stok**; paket langsung muncul di Kasir

**Pembelian & Relasi**
- 📥 **Pembelian** — RFQ → **PO bernomor** → terima barang → vendor bill → bayar, **stok masuk otomatis**, riwayat pembelian
- 🏢 **Pemasok** — daftar pemasok + kontak + barang utama
- 👥 **Pelanggan** — CRM ringkas

**Keuangan & SDM**
- 💸 **Pengeluaran** — kategori + total
- 📊 **Laporan** — pendapatan vs pengeluaran, laba kas, piutang, produk terlaris (grafik), kehadiran harian; **ringkasan harian/mingguan (omzet, laba kotor, jumlah transaksi) di Dashboard**
- 🧮 **Akuntansi double-entry** — jurnal otomatis untuk penjualan, pembelian, dan pengembalian; **Jejak Audit** rinci (siapa mengubah apa, sebelum → sesudah)
- 🧑‍💼 **Pegawai** — akun pegawai dengan **username + PIN** untuk login
- 📅 **Absensi wajah + GPS** — login per pegawai, absen masuk/pulang dengan **verifikasi wajah** (face-api.js, ambang 0,25; hanya deskriptor 128 angka yang disimpan, bukan foto mentah) + **lokasi GPS**: dicatat dalam/luar radius kantor (koordinat + radius diatur admin), riwayat dengan thumbnail + link Google Maps; antrean **"Perlu verifikasi"** dengan Setujui/Tolak oleh admin; check-out gagal tidak merusak rekaman masuk yang sah. Tombol kamera kini memasang stream setelah elemen video ter-mount (perbaikan 2026-11-30; dites headless dengan kamera palsu — video jalan 640×480 dan "Ambil foto" menampilkan pratinjau). Batas: verifikasi 100% sisi klien, kamera asli belum dites, semua pegawai harus daftar ulang wajah, lokasi toko wajib diatur
- 📅 **Izin/Cuti** — pengajuan izin/cuti dengan kuota; **Slip gaji** dan **klaim** karyawan

**Lainnya**
- ⚙️ **Pengaturan** — nama toko, **logo usaha bisa diganti** (kartu Toko: PNG/JPG/WebP/SVG maks 2 MB, dikecilkan otomatis maks 512px + WebP, target < 200 KB; tampil di header toko online, sidebar admin, drawer mobile, dan favicon; hapus → kembali tile "tk"; tidak ikut sinkron Sheets/GAS, belum dipakai di struk, tersimpan per perangkat), PPN, jam mulai shift, **lokasi & radius absensi**, **backup & pulihkan data (JSON)**, reset
- 📱 **Responsif penuh** — desktop, tablet, HP (bottom-nav mengambang ala aplikasi native)
- 🌙 **Mode gelap** — tema gelap di seluruh aplikasi, sidebar tetap putih, drawer asli + bottom nav mobile
- ⌨️ **Command palette** — tekan Ctrl+K untuk mencari menu, produk, dan karyawan; kolom pencarian dengan lebar tetap; tombol **Scan Barcode** di samping kolom cari — scan cocok persis ke barcode / kode / SKU, lalu buka Inventaris bila peran boleh melihatnya, atau tambah produk ke keranjang Kasir bila tidak (produk tidak ketemu → toast, palette tetap terbuka supaya bisa coba lagi). Batas: kamera live di HP sungguhan belum dites (baru decode gambar di headless)
- 🛍️ **Toko online** — katalog untuk pembeli, keranjang, checkout (lihat bagian Toko Online di bawah)
- 💾 **Tanpa server** — data tersimpan lokal di perangkat (localStorage)

---

## 🏪 Mode Usaha

Satu aplikasi, empat cara jualan. Pilih di **Pengaturan → Mode Usaha** — klik mode hanya memilih (badge "belum disimpan"); tekan **Simpan pilihan** baru mode berlaku dan menu berubah. Selama belum disimpan, menu dan fitur tetap mengikuti mode lama; **Batalkan** membuang pilihan. Parameter per-mode (mis. min. grosir Retail, batas luas Percetakan) ikut staged sampai disimpan. Menu **Meja**/**Dapur** (hanya Cafe) dan **Penyewaan** (hanya Sewa) hanya muncul pada modenya — untuk admin maupun karyawan, di sidebar maupun Ctrl+K.

| Mode | Yang berubah |
|---|---|
| **Retail** (bawaan) | Toko biasa. Grosir otomatis: beli ≥ 10 harga grosir per baris. |
| **Cafe/Restoran** | Menu **Meja** + **Dapur** muncul di sidebar. Kelola daftar meja (default Meja 1–10) + link self-order per meja (bisa ditempel jadi QR). Antrean pesanan di Dapur ("Siap disajikan" → "Selesai"). Di Kasir: pilih meja, tab "Pesanan Masuk", struk mencantumkan nama meja. Di toko online: pelanggan buka link `?meja=...` → banner "Pesanan untuk Meja X", kurir terkunci "ambil di toko". |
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

Toko untuk pembeli di `/belanja` — katalog, keranjang, checkout, "Sering dibeli bersama", kupon, dan self-order meja (mode Cafe/Restoran).

Kartu produk gaya marketplace: foto dominan (foto Drive diutamakan atas data URL lokal; tanpa foto memakai gradasi + emoji besar), badge diskon % (hanya bila diskon > 0), harga efektif besar + harga dasar dicoret, indikator stok ("Stok menipis" bila ≤ min. stok, "Sisa N <satuan>"), chip kategori, "Terjual N" (hanya bila ada penjualan nyata), dan tombol Keranjang yang jelas; klik kartu membuka Quick View (dialog lebar, bar atas "Preview Produk • Kategori", satu foto dengan zoom saat hover di desktop / ketuk di HP, kotak harga, bagian Deskripsi, stepper jumlah + Subtotal, tombol "+ Keranjang" dan "Beli Sekarang" yang langsung membuka keranjang; tanpa galeri foto, rating, ulasan, atau varian — datanya memang tidak ada). Sejak 2026-12-07: bagian Deskripsi menampilkan deskripsi asli per produk (sebelumnya produk tidak punya deskripsi sehingga hanya tampil catatan kasir generik yang sama di semua produk; 6 produk bawaan kini punya deskripsi singkat Bahasa Indonesia dan produk lama mendapat deskripsi yang sama saat dimuat), baris aksi (stepper + Subtotal + kedua tombol) menempel di bawah dialog sehingga selalu terlihat tanpa menggulir di HP; sejak 2026-12-07 (rapi) foto produk di HP memakai rasio 16/10 (desktop tetap persegi) supaya kotak harga terlihat penuh saat sheet dibuka tanpa tertutup baris aksi, dan keranjang pembeli tersimpan di localStorage (`tk_cart_v1`) lalu dipulihkan saat halaman dimuat ulang — sebelumnya keranjang hilang setelah reload; keranjang yang dipulihkan menyesuaikan harga/stok produk terbaru dan membuang item yang produknya sudah tidak ada. Seksi **Terlaris** dihitung dari transaksi nyata (total qty terjual per produk) — tidak tampil sama sekali bila belum ada transaksi. Yang **tidak ada** (jujur, karena datanya memang tidak ada): rating/bintang, ulasan, lokasi toko, dan flash sale. Sejak 2026-12-09 (perbaikan temuan uji HP): katalog bawaan jadi 12 produk — 6 sembako + 6 mainan (Boneka Beruang Teddy 30cm, Mobil-Mobilan Diecast 1:32, Balok Susun Kayu 100 pcs, Puzzle Kayu Hewan, Boneka Kelinci 25cm, Robot Mainan Dancing) — toko yang tersimpan sebelum ini mendapat 6 mainan saat dimuat; ke-12 produk punya foto asli di `public/products/` (foto Drive tetap diutamakan bila ada); mode gelap mengikuti preferensi sistem bila belum ada pilihan tersimpan (pilihan manual tetap menang, diterapkan sebelum React dimuat supaya tidak kedip); pengalih bahasa ID/EN di header toko (deskripsi produk berbahasa Inggris bila EN; tanpa bahasa Arab atas keputusan paduka 2026-12-09); menu Urutkan menutup saat halaman di-scroll; chip filter memakai label pendek di HP supaya ketiganya muat; kartu produk di HP memakai rasio 4:3 dan hero dipadatkan (tombol "Lihat Produk" + baris info pembayaran hanya dari sm ke atas) supaya tombol Keranjang baris pertama terlihat penuh tanpa menggulir di HP. Terverifikasi 11/11 cek headless (390×844, 360px): dark mode sistem, pilihan eksplisit, 12 foto termuat, pencarian mainan, chip, menu urutkan, keranjang persisten, siklus bahasa ID/EN, Quick View.

Dibangun ulang dengan komponen **shadcn/ui**: kartu produk (Card), badge diskon/stok (Badge), semua tombol (Button), keranjang sebagai **Sheet** slide-over dari kanan, dan form checkout shadcn (Input, Label, Textarea, Select). Logika tidak berubah: harga efektif + harga dasar dicoret, cross-sell, kupon, dan parameter meja tetap sama. Perbaikan mode gelap: sebelumnya nama produk tidak terlihat karena kartu memakai warna putih hardcoded — kini memakai token tema sehingga terbaca di kedua mode.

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

**Deployment live:** contoh deployment yang hidup: https://toko-kita-5bq2nxz6p-me-f9d7.vercel.app

**Model face-api (absensi wajah):** model pengenal wajah (~7 MB, 7 file di `public/models/`) sengaja tidak ada di repo — file shard binernya diabaikan git. Clone baru otomatis mendapatkannya lewat `npm install` (postinstall menjalankan `scripts/copy-face-models.mjs`, menyalin model dari paket npm `@vladmandic/face-api`). Kalau model belum ada, jalankan manual: `node scripts/copy-face-models.mjs`. Tanpa model ini, pendaftaran dan verifikasi wajah tidak jalan.

---

## 📊 Instalasi B — Google Apps Script (alternatif, 1 project Google)

Cocok kalau kamu **tidak mau deploy apa pun** dan ingin datanya di Google Sheets milikmu sendiri.
Satu project Google = database + backend + API. Semua gratis.

### Langkah demi langkah

**1. Buat spreadsheet database**
- Buka 👉 [sheets.new](https://sheets.new)
- Beri nama: **Toko Kita DB**

**2. Buka editor Apps Script**
- Menu **Ekstensi → Apps Script**
- Hapus semua isi `Code.gs` yang muncul
- Buka file [`google-apps-script/Code.gs`](google-apps-script/Code.gs) di repo ini → **copy seluruh isinya** → tempel ke editor
- Simpan (Ctrl+S), beri nama project: **Toko Kita API**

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

Saat pertama diakses, Apps Script membuat 79 sheet dengan header siap pakai. Sheet utama:

`Produk` · `Transaksi` · `Pelanggan` · `Invoice` · `Pegawai` · `Absen` · `Pemasok` · `Pengeluaran` · `Pembelian` · `Izin` · `Gaji` · `Website` · `Opname` · `Wajah` (deskriptor wajah) · `Penjualan` · `Jurnal` · `Audit` · …

Daftar lengkap 79 sheet ada di [`gas-build/SKEMA-SHEETS.md`](gas-build/SKEMA-SHEETS.md).

Kamu bisa **menambah/mengedit baris langsung di Google Sheets** — API akan membaca data terbaru.

### Cara pakai bersama aplikasi React

Di aplikasi Toko Kita (mode Vercel), buka **Pengaturan → Sinkron Google Sheets** dan tempel URL `/exec` tadi.
Lalu **hubungkan dengan PIN admin Web App GAS** (kolom PIN di kartu yang sama, tombol "Hubungkan") — sejak
perbaikan keamanan 29 Nov 2026, sinkron **wajib login**: tanpa token sesi admin, server menolak tarik/dorong data.
Sesi berlaku 12 jam; bila kedaluwarsa, hubungkan ulang (data lokal tidak berubah saat sinkron ditolak).
**PENTING — deploy bersamaan:** setelah memperbarui `Code.gs`, deploy ulang Web App-nya (Deploy → Kelola
deployment → ✏️ → Versi baru) **bersamaan** dengan deploy aplikasi React yang baru. Deployment GAS lama menolak
sync aplikasi baru, dan aplikasi lama (tanpa token) ditolak deployment GAS baru.

**Foto produk via Google Drive (sinkron foto):** saat produk disimpan di Inventaris dan GAS terhubung (URL + token sesi admin), foto baru diunggah ke Drive lewat `doPost` aksi `upload` (`uploadFotoGas` di `src/lib/gas-adapter.js`) dan URL gambar langsung-nya disimpan di kolom `p.photoUrl` — URL pendek yang ikut sinkron Sheets, sementara data URL lokal (`p.photo`, ~200 KB) tidak pernah masuk Sheets (satu sel maks 50.000 karakter) dan tetap disimpan sebagai fallback. Tampilan memakai `p.photoUrl` dulu, baru `p.photo` (`productPhotoSrc` di `src/lib/productPhoto.js`). **Syarat:** `Code.gs` yang baru HARUS di-redeploy sebagai Web App bersamaan dengan aplikasi React yang baru — deployment GAS lama tidak punya aksi `upload`. File foto di Drive di-sharing "siapa pun yang punya link bisa lihat" supaya gambar tampil tanpa login Google (hanya foto produk; selfie absensi & kwitansi tetap privat). Bila GAS tidak terhubung, foto tetap tersimpan lokal dan aplikasi menampilkan peringatan toast "Foto hanya tersimpan lokal". **Batas jujur:** unggah Drive asli belum dites live (baru lewat mock); gagal unggah tidak pernah menggagalkan penyimpanan produk.

Untuk saat ini kamu juga bisa memakai Sheet sebagai sumber data untuk:
- **Looker Studio** (dashboard gratis dari Google) → Data source: URL `?action=all` — **tidak lagi bisa tanpa
  token sejak 29 Nov 2026** (butuh `?action=all&token=<token sesi admin>`, token kedaluwarsa 12 jam; untuk
  dashboard permanen, pakai konektor Sheets langsung, bukan URL ini)
- **Google Form** untuk input cepat dari HP (Form → Responses → Spreadsheet yang sama)
- **Add-on / script lain** yang memanggil API yang sama (wajib kirim token admin, lihat `gas-build/API-SERVER.md` §1)

### Gap parity (jujur)

Versi Google Apps Script belum setara dengan aplikasi React. Yang **belum** dibangun di GAS:
- **PPN bisa diatur %** — GAS masih PPN 11% hardcoded.
- **Split payment fleksibel** — GAS masih split 2-metode (metode ke-2 selalu sisa).
- **Mode Sewa/Rental** — belum ada di GAS sama sekali.
- **Reservasi Marketplace** — belum ada di GAS sama sekali (butuh sheet baru: reservasi + marketplace).

Bila mau parity, perlu dibangun terpisah lalu deploy ulang Web App.

### Tips & catatan
- **Update kode**: setelah mengubah `Code.gs`, deploy ulang lewat **Deploy → Kelola deployment → ✏️ → Versi baru**. URL tetap sama.
- **Jangan bagikan URL publik** kalau data sensitif — akses "Anyone" berarti siapa pun yang punya URL bisa
  membuka halaman Web App. Sejak 29 Nov 2026, URL saja **tidak cukup** untuk membaca/menulis data: `?action=all`,
  `?action=<sheet>`, dan `doPost` butuh token sesi admin (didapat lewat login PIN di aplikasi / halaman Login).
  Yang masih terbuka tanpa token hanya `?action=ping` (uji koneksi). Untuk internal, ganti akses ke **Saya**
  lalu pakai dengan login Google.
- Kuota gratis Apps Script: ±20.000 request/hari — lebih dari cukup untuk toko kecil.
- Butuh mode **sepenuhnya spreadsheet tanpa React**? Cukup pakai sheet `Produk` + `Transaksi` dan buat form input lewat **Data → Buat formulir**.

---

## 💾 Backend data

Aplikasi ini **local-first**: data tinggal di perangkat (`localStorage`) dan
aplikasi tetap jalan penuh tanpa internet. Backend jarak jauh hanya tempat
sinkron di latar belakang antar perangkat — bukan database utama.

| Backend | Cocok untuk | Cara pilih |
|---|---|---|
| **Lokal** (bawaan) | Satu perangkat, tanpa setup | Tidak perlu apa-apa |
| **Supabase** | Multi-perangkat, tanpa kelola server | Pengaturan → Backend data, isi URL + anon key project Supabase. Panduannya ada di dalam aplikasi: buat project → jalankan `supabase/schema.sql` di SQL Editor (tombol Salin SQL) → jalankan blok kebijakan A → tempel URL + anon key → Uji Koneksi. Pesan gagal Uji Koneksi sudah diterjemahkan ke bahasa Indonesia beserta langkah perbaikannya. Uji Koneksi memeriksa baca + tulis (baris uji sementara yang langsung dihapus) supaya penolakan RLS yang diam-diam ikut ketahuan. Fitur/koleksi baru otomatis ikut tersinkron (satu baris `toko_kita_kv`) — tidak perlu tambah tabel/SQL lagi. |
| **MySQL** | Data di server/MySQL sendiri | Pengaturan → Backend data, isi URL API + API key server tipis `server/` |

Detail lengkap — arsitektur, env var, skema tabel, aturan gabung/konflik,
keamanan, dan batas-batasnya — ada di [`docs/data-layer.md`](docs/data-layer.md).

Catatan: sinkron Google Sheets (Instalasi B) adalah fitur **terpisah**, bukan
salah satu backend di atas.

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
lalu buat tabel `kv_store` sesuai skema di `server/README.md`. Detail
lengkap (env server, endpoint, skema) ada di `server/README.md` dan
[`docs/data-layer.md`](docs/data-layer.md).

---

## 🔒 Privasi
- **Mode Vercel**: data tinggal di perangkat (localStorage), tidak pernah dikirim ke mana pun.
- **Mode Apps Script**: data tinggal di Google Sheets milikmu sendiri, di akun Google-mu.
- **Mode Supabase/MySQL**: data tersinkron ke backend pilihanmu sendiri (project Supabase / server MySQL milikmu). Anon key Supabase dan API key MySQL terlihat di browser — perlindungan sebenarnya adalah RLS (Supabase) dan pemeriksaan API key + CORS + HTTPS di server (MySQL). Detailnya di [`docs/data-layer.md`](docs/data-layer.md#6-keamanan--baca-sebelum-memakai-backend-jarak-jauh).

---

## 🛡️ Perbaikan keamanan TK-1 (audit 2026-12-03)

Audit keamanan penuh pertama (TK-1, 2026-12-03) menemukan **49 temuan** (High 2 · Medium 11 · Low 22 · Info 14) dan memberi verdict **JANGAN PUSH**. Putaran perbaikan 2026-12-03 memperbaiki temuan-temuan berikut di tree lokal ini (belum di-push; laporan lengkap per-temuan ada di `FIX-REPORT-TK1.md`, file lokal yang tidak ikut di-push):

- **Peran & otorisasi** — peran admin tidak pernah lagi diturunkan dari teks jabatan (dulu substring "admin" di jabatan mana pun = admin penuh); `canAccess()` fail-closed untuk peran tak dikenal; kartu Pengaturan Peran + editor jabatan di halaman Pegawai hanya untuk sesi admin; manajer yang menambah pegawai tidak bisa mengisi jabatan (kosong sampai admin mengisinya). Statistik laba/omzet di Dashboard hanya untuk peran yang boleh lihat laporan. Persetujuan cuti/klaim dan putusan verifikasi absensi ditegakkan di dalam fungsi (bukan cuma tombol disembunyikan); verifikasi absensi tidak bisa disetujui diri sendiri. Guard rute (`ModuleGuard`) kini menegakkan mode usaha di level rute — URL langsung tidak lagi membuka modul mode-terkunci; rute portal pelanggan dipetakan ke modul admin-only.
- **Sesi & PIN** — **tidak ada lagi PIN default/seed**: instalasi baru menampilkan layar pengaturan awal di halaman login untuk membuat PIN admin sendiri (4–6 angka, hanya tersimpan sebagai hash di perangkat itu); PIN seed lama yang masih tersimpan di data lama dicabut oleh migrasi (PIN admin lama tidak bisa dipakai login sampai pemilik membuat PIN baru; PIN pegawai seed dihapus — admin mengaturnya ulang lewat menu Pegawai); instalasi yang PIN-nya sudah diatur pengguna sendiri tetap bisa login seperti biasa. Halaman login tidak pernah menampilkan nilai PIN. Portal pelanggan: satu pesan galat generik untuk nomor tak dikenal maupun PIN salah (menutup oracle enumerasi) + throttle 5 percobaan gagal → kunci 5 menit per nomor.
- **Sinkron & backup** — merge sinkronisasi tidak pernah lagi menimpa kredensial lokal (`adminPinHash`/`pinSalt`/PIN pegawai selalu menang dari sisi lokal); restore backup mempertahankan kredensial perangkat ini dan memvalidasi bentuk file sebelum disimpan; ekspor backup tidak lagi memuat kredensial. Push ke Google Sheets tidak lagi mengirim PIN/credId pegawai. Jejak Audit memakai hash-chain (tamper-evidence, bukan tamper-proof). Skema Supabase blok B diganti allowlist `toko_kita_admins`. Server MySQL tipis: rate limit per-IP (120 req/menit `/api/*`; 10 gagal auth/5 menit → 429) dan `/api/health` kini wajib API key.
- **POS / rak / stok** — PPN dihitung dari subtotal **setelah** kupon/poin (bukan sebelum diskon). Retur bertahap kembali ke rak asal dengan memperhitungkan yang sudah diretur; pengembalian sewa kembali ke rak asal dengan move bertipe `return`; opname merapikan drift rak (`sum(rak) ≠ stok` diperbaiki dan dicatat); checkout darurat menjepit stok di 0; form Inventaris menolak stok/harga negatif dan edit stok lewat `applyStockChanges` (tercatat di Log Barang); satu retur = satu entri audit; order tertahan menyimpan mode usaha dan recall lintas mode ditolak.
- **Dependensi & build** — `react-router-dom` ^6.28.0 → **^7.18.5**, `vite` ^5.4.11 → **^6.4.6**, `@vitejs/plugin-react` ^4.3.4 → **^4.7.0** (menutup 4 advisory react-router termasuk ReDoS HIGH, dan advisory vite/esbuild/cross-spawn/glob/minimatch). **Status lockfile — jujur:** `package.json` sudah dibump, dan `npm install` 2026-12-03 sudah meregenerasi `package-lock.json` di tree lokal ini (react-router 7.18.7, vite 6.4.6). Tapi langkah itu ditandai execution-risk check oleh runtime, sehingga **verifikasi ulang terhadap lockfile baru (OSV batch + `npm run build` bersih + smoke test + proof ulang) belum sempat jalan di putaran ini** — perbaikan dependensi ada di lockfile, tapi belum terbukti lewat build/OSV. Jangan anggap sudah selesai sebelum verifikasi itu jalan (butuh persetujuan eksplisit untuk menjalankan build/preview).
- **Model face-api** — selain disalin dari paket npm lewat postinstall (`scripts/copy-face-models.mjs`, juga dijalankan `prebuild`), build kini **gagal dengan pesan jelas** bila model di `public/models/` hilang/kosong (plugin `face-models-check` di `vite.config.js`), dan `loadFaceModels()` melempar pesan jelas bila model gagal dimuat. Halaman GAS absensi memakai SRI pada loader face-api. `.npmrc` kini `min-release-age=7` (butuh npm ≥ 11.10; npm lama mengabaikannya).

### Perbaikan TK-2 — lima temuan audit ulang (2026-12-03)

Audit ulang fokus (TK-2) menemukan 5 temuan baru; semuanya diperbaiki di tree lokal ini (belum di-push) dan diverifikasi dinamis 2026-12-03 — build bersih, smoke 9/9, proof ulang 4/4 + 2/2 unit. Rincian per-temuan ada di `FIX-REPORT-TK1.md` §6 (file lokal yang tidak ikut di-push):

- **A1-F1 — first-come takeover lewat PIN seed (dulu TK1-A1-F1 sebagian)** — tidak ada lagi PIN default/seed di aplikasi lokal: nilai PIN default lama dihapus dari `src/`; instalasi baru wajib membuat PIN admin lewat layar pengaturan awal; login/ganti PIN tidak pernah memakai PIN seed sebagai pengganti; PIN seed lama yang tersimpan di data lama dimigrasi (admin wajib setup ulang, PIN pegawai seed dihapus); nilai seed lama hanya tersisa sebagai daftar tolak. Pegawai seed kini tanpa PIN (tidak bisa login sampai admin mengatur PIN lewat menu Pegawai). Ganti PIN admin kini mensyaratkan PIN yang sudah diatur pengguna sendiri.
- **A2-F1 — kartu "Belum dibayar" di Dashboard terlihat peran tanpa hak laporan** — Mini kini digerbang `canViewLaporan` (hanya admin/manajer yang melihatnya).
- **C1-F1 — edit stok gagal mencatat move tapi stok tetap tersimpan** — `catch` di Inventaris kini menampilkan toast galat destruktif dan membatalkan simpan (form tetap terbuka untuk coba lagi).
- **C1-F2 — pengembalian sewa ke rak melebihi jumlah yang dikembalikan** — `clampRackAllocToQty()` baru di `Rentals.jsx` menjepit alokasi rak ke jumlah pengembalian, per rak maupun total.
- **A1-F4 (TK1) — `getAdminSession()` tanpa `db` di Slip Gaji** — `KaryawanGaji.jsx` kini meneruskan `db` sehingga invalidasi sesi bekerja.

Catatan: build + smoke + proof ulang yang di putaran TK-1 masih tertunda kini sudah jalan di putaran ini atas tree perbaikan (build bersih 16,82 dtk, smoke 9/9, proof 4/4 + unit 2/2). Tidak ada perubahan dependensi di putaran ini, jadi OSV tidak diulang.

**Batas yang masih berlaku (jujur):**
- Mode localStorage bisa diubah dari DevTools oleh pemilik perangkat — itu batas arsitektur, bukan bug yang bisa ditambal.
- Belum ada validasi live Supabase / MySQL / GAS (tanpa kredensial); skema SQL Supabase sudah dieksekusi dan diverifikasi terhadap Postgres 16.2 lokal pada 2026-12-03 (blok B allowlist + GRANT-nya dites dari file apa adanya: owner ok, non-owner/anon ditolak; lihat `runs/sql-fix-2026-12-03/` di mesin audit) — server MySQL tetap hanya ditelaah baris per baris.
- PIN portal pelanggan masih diturunkan dari nomor HP (perlu PIN acak per pelanggan — di luar cakupan putaran ini); rute portal sudah admin-only dan ber-throttle.
- Arah push lokal → backend masih mengirim seluruh DB termasuk hash PIN (backend diasumsikan tepercaya); yang diperbaiki adalah arah merge/restore/ekspor dan push GAS.
- Nilai PIN seed lama masih tertulis di `src/lib/session.js` — hanya sebagai daftar tolak (`REVOKED_SEED_PINS`): dipakai migrasi untuk menghapus PIN seed lama yang masih tersimpan, dan dipakai form buat/ganti PIN untuk menolak nilai itu sebagai PIN baru. Nilai itu **tidak bisa** dipakai login maupun memutar PIN (login/ganti PIN tidak pernah memakainya sebagai pengganti); nilai yang sama juga masih ada di riwayat git. Logika PIN server GAS terpisah dan tidak diubah di putaran ini (keputusan sendiri).
- **Push tetap menunggu izin paduka** (aturan tetap: README → audit → minta izin sebelum push). Putaran perbaikan TK-2 sudah diverifikasi dinamis (build bersih, smoke 9/9, proof 4/4 + unit 2/2 — lihat `FIX-REPORT-TK1.md` §6); yang belum diuji live: Supabase/MySQL/GAS asli (tanpa kredensial).

---

## 🗺️ Roadmap
- [x] POS + PPN bisa diatur % + split payment fleksibel + kembalian
- [x] Pembelian (RFQ → PO bernomor → terima → vendor bill) & produksi paket
- [x] Diskon per produk
- [x] Absensi wajah + GPS (face-api.js, ambang 0,25) + antrean verifikasi Setujui/Tolak
- [x] Backup/pulihkan JSON
- [x] **UI shadcn/ui dark premium + ikon minimalis Lucide**
- [x] **Absensi v2: login per pegawai (username+PIN), verifikasi wajah, cek radius lokasi GPS, riwayat foto + Google Maps**
- [x] **Halaman login terpisah Admin vs Karyawan**
- [x] **Role Access: role Kasir dapat POS/Kasir, Karyawan non-kasir dapat Absen, Izin/Cuti, Slip Gaji, Profil**
- [ ] Approval Izin/Cuti & slip gaji PDF otomatis — roadmap Q4
- [x] **Ekstensi Odoo-style Modular: Keuangan, Penjualan CRM, Website Builder, Supply Chain, HR, Pemasaran**
- [x] **Apps Script dashboard (index.html) terintegrasi role-based: Admin / Kasir / Karyawan**
- [x] **Google Sheets (Apps Script) diperluas: Finance, Sales, SCM, Marketing**
- [x] **Audit Hallmark Design System (Anti-AI-Slop): Floor rules diterapkan (CSS tokens, fokus-visible, reduced-motion, overflow-x:clip)**
- [x] **Halaman web Apps Script (dashboard `?page=ui`)**
- [x] Notifikasi stok menipis (Dashboard + toast POS)
- [x] Ringkasan harian/mingguan di Dashboard
- [x] Akuntansi double-entry + Jejak Audit rinci
- [x] Log Barang (masuk/keluar/jual/retur/opname/transfer)
- [x] Mode Usaha: Retail, Cafe/Restoran, Percetakan, Sewa/Rental
- [x] Reservasi Marketplace (2026-12-09): halaman admin terpisah dari Kasir (menu Penjualan, semua mode) — stok berkurang saat reservasi dibuat, omset masuk saat dikonfirmasi Diterima (bruto 4100, fee 5210, uang diterima 1120, HPP 5100/1300 bila ada data harga beli); marketplace apa saja + custom (preset Shopee, Tokopedia, TikTok Shop, Lazada), fee per marketplace (persen/nominal, bisa diubah), uang diterima bisa diinput sendiri (selisih ke 5200/4200 supaya jurnal seimbang); batalkan mengembalikan stok; terverifikasi 41/41 cek headless (desktop + 390×844) — belum push, belum audit mesin
- [x] Toko online dibangun ulang dengan shadcn
- [x] Kartu produk toko online gaya marketplace + seksi Terlaris dari transaksi nyata (tanpa rating/ulasan/lokasi toko/flash sale — memang tidak ada datanya)
- [x] Toko online (2026-12-07): deskripsi asli per produk (6 produk bawaan + backfill produk lama saat dimuat), baris aksi Quick View menempel di bawah dialog, keranjang tersimpan di localStorage dan pulih setelah reload — perbaikan temuan uji HP #1/#2/#4, terverifikasi di headless Chrome (360×780, 375×667 teks 1,3×, 820×1180); rapi 2026-12-07: foto HP rasio 16/10 (desktop tetap persegi) supaya kotak harga terlihat penuh saat sheet dibuka; belum push
- [x] Toko online (2026-12-09): katalog bawaan 12 produk (6 sembako + 6 mainan, backfill saat dimuat), foto asli ke-12 produk di `public/products/`, mode gelap mengikuti preferensi sistem bila belum ada pilihan tersimpan, pengalih bahasa ID/EN, menu Urutkan menutup saat scroll, chip filter label pendek di HP, kartu 4:3 + hero padat di HP — perbaikan temuan uji HP #3/#6/#9/#11/#12/#13/#15/#16/#17/#21 (tanpa bahasa Arab atas keputusan paduka 2026-12-09), terverifikasi 11/11 cek headless (390×844, 360px)
- [x] Foto produk (foto/barcode/SKU/kategori/deskripsi/satuan) + sinkron foto ke Google Drive via `photoUrl` (unggah Drive asli belum dites live, baru mock)
- [x] Logo usaha bisa diganti pengguna (Pengaturan → kartu Toko)
- [x] Cetak struk rapi 80mm (@media print, hanya struk yang tercetak) + Struk Penutup Sesi (printer thermal fisik belum dites)
- [x] Mode Usaha dikunci pakai Simpan pilihan (klik hanya staged, Batalkan membuang pilihan)
- [x] Sinkron dua arah Google Sheets dari UI (ada di UI, belum dites di deployment sungguhan)
- [ ] Cetak struk thermal (ESC/POS)
- [ ] Multi-outlet & multi-kasir
- [x] Supabase/MySQL adapter — sinkron latar belakang antar perangkat (lihat `docs/data-layer.md`; sudah dites melawan mock lokal, belum dengan layanan asli)

---

## 🧱 Teknologi
React 18 · Vite · Tailwind CSS · **shadcn/ui (Radix)** · Recharts · Lucide Icons · face-api.js · html5-qrcode · localStorage (+ Supabase / MySQL opsional, sinkron latar belakang) / Google Sheets · Google Apps Script

## 🙏 Kredit Skill
Skill-skill berikut dipakai oleh agen saat mengembangkan dan memperbaiki project ini — bukan oleh aplikasi saat berjalan (aplikasi Toko-Kita sendiri tidak memakai skill). Pembuatnya dicantumkan sebagai bentuk penghargaan — terima kasih kepada mereka.

| Skill | Pembuat | Dipakai untuk |
|---|---|---|
| hallmark | Nutlope — [github.com/Nutlope/hallmark](https://github.com/Nutlope/hallmark) | Standarisasi UI ke shadcn (tahap 2): panduan desain anti-slop |
| frontend-design | Anthropic — [github.com/anthropics/skills](https://github.com/anthropics/skills) | Standarisasi UI ke shadcn (tahap 2): arah visual frontend |
| anti-slop | miqdadbadjuber — [github.com/miqdadbadjuber/anti-slop](https://github.com/miqdadbadjuber/anti-slop) | Standarisasi UI ke shadcn (tahap 2): filter desain/teks generik AI |
| security-audit | Cloudflare — [github.com/cloudflare/security-audit-skill](https://github.com/cloudflare/security-audit-skill) | Audit keamanan codebase (tahap 3) |
| humanizer | blader — [github.com/blader/humanizer](https://github.com/blader/humanizer) | Penulisan ulang teks UI (tahap 4) |
| architecture-diagram-generator | cocoon-ai — [github.com/cocoon-ai/architecture-diagram-generator](https://github.com/cocoon-ai/architecture-diagram-generator) | Diagram arsitektur (tahap 5) |
| superpowers | obra — [github.com/obra/superpowers](https://github.com/obra/superpowers) | Alur kerja pengembangan (rencana, TDD, debugging, verifikasi) |

## 📄 Lisensi
MIT — bebas dipakai, dimodifikasi, dan dijual kembali. Kontribusi terbuka.
