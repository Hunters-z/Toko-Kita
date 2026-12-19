# Toko-Kita 🏪

> English version: [README.en.md](README.en.md)

ERP + kasir lengkap untuk UMKM Indonesia — **ringan, tanpa server, gratis**. Alternatif simpel Odoo, dibuat dengan React + Vite + Tailwind + **shadcn/ui**.

![license](https://img.shields.io/badge/license-MIT-black)

> 🎨 **Desain**: tema biru-terang (`toko-kita-blue`) — netral slate, satu biru primer `#2563EB`, font Sora + Plus Jakarta Sans (bobot 400–600), angka tabular, ikon Lucide satu ukuran utama; mode gelap tersedia sebagai varian biru/slate (tanpa aksen ungu). Status tampil sebagai cap mono kecil berbingkai tipis. Emoji hanya fallback produk tanpa foto atau yang fotonya gagal dimuat.

## ✨ Fitur

**Penjualan**
- 🛒 **Kasir (POS)** — katalog + pencarian cepat (kolom cari cocok ke nama, kode, barcode, dan SKU — tidak peka huruf besar/kecil, bukan cuma nama), keranjang, **diskon per produk otomatis**, **PPN bisa diatur persennya** (tarif default 11%, boleh desimal, di Pengaturan) + toggle on/off — catatan: PPN nonaktif secara default sampai toggle dinyalakan, **split payment fleksibel** multi-metode (maks 4 baris, sisa live, kembalian dari uang diserahkan), **4 metode bayar** (Tunai / QRIS / Transfer / Debit), hitung **kembalian**, struk ringkas setelah bayar — bisa dicetak rapi lebar 80mm (saat print, hanya struk yang keluar, bukan seluruh halaman) — plus **Struk Penutup Sesi** saat tutup sesi (kas awal, tunai, non-tunai, total, retur, kas seharusnya, kas akhir, selisih, jumlah transaksi + tombol Cetak), **toast peringatan stok menipis/habis real-time**, **sesi kasir** (buka/tutup, selisih kas; nama kasir di buka sesi terisi otomatis dari akun login — karyawan → nama karyawan, admin → 'Admin' — tetap bisa diubah manual), **scan barcode kamera** di pencarian — scan cocok ke barcode / kode / SKU produk dan SKU varian, **pilih varian produk** (produk bervarian membuka pemilih varian berisi harga + stok tiap varian, varian habis tidak bisa dipilih; varian berbeda jadi baris keranjang berbeda dengan harga variannya, stok yang berkurang stok varian terjual — berlaku juga untuk sewa dan retur per varian), kupon / poin loyalitas / gift card, **bayar nanti**, **tahan order**, retur (kembali ke rak asal barang), **pilih rak asal barang di keranjang** (produk dengan > 1 rak; default Otomatis/FIFO, kekurangan diambil dari rak lain dan pembagiannya tampil di struk; rak kosong tidak bisa dipilih; produk satu rak tanpa pemilih). Batas: printer thermal fisik belum dites (PDF hasil print adalah proksi); cetak thermal langsung (ESC/POS) belum ada
- 🧾 **Penjualan lengkap** — Quotation → Sales Order → Delivery → Invoice → Bayar, piutang terlacak, **CRM** pipeline pelanggan
- 📦 **Inventori** — stok real-time, **panel stok menipis di Dashboard**, atur diskon produk, produk punya **foto, barcode, SKU, kategori, deskripsi, dan satuan** (bawaan `pcs`; foto PNG/JPG/WebP/SVG maks 2 MB, dikecilkan otomatis < ~200 KB; pencarian juga cocok ke barcode/SKU/kategori/deskripsi/nama+SKU varian), **varian produk nyata** (tambah/edit/hapus varian ukuran/warna di form Inventaris — tiap varian punya nama, SKU, harga jual, harga beli untuk HPP, dan stok sendiri; stok total produk = gabungan stok varian, daftar produk menampilkan jumlah varian + rincian stoknya dan rentang harga; diskon % produk tetap berlaku ke harga varian; produk lama tanpa varian berjalan persis seperti sebelumnya), **stok per rak** (tiap produk bisa dibagi ke beberapa rak, mis. Rak A: 10 · Rak B: 2 — totalnya tetap stok global; penjualan mengurangi rak pertama yang masih berisi (FIFO), barang masuk ke rak pertama, retur kembali ke rak asal barang yang tercatat saat penjualan; opname menyesuaikan rak; jumlah rak harus sama dengan stok saat menyimpan, ada tombol "Samakan dengan stok"; bila jumlah rak ≠ stok tampil peringatan selisih di baris produk), **Log Barang** (masuk/keluar/jual/retur/opname/transfer, pelaku + stok lama → baru, filter + unduh CSV; filter diterapkan lewat tombol **Terapkan**, ketikan/pilihan di form tidak langsung menyaring), **stok opname** (hasil hitungan bisa masuk **stok global** tanpa zonasi atau ke **rak tertentu** — hitungan rak itu menjadi isi rak tersebut dan stok global dihitung ulang dari jumlah rak; bisa tambah **rak baru** langsung dari opname; produk tanpa rak otomatis masuk stok global; Log Barang mencatat targetnya, mis. "Opname Rak B: 4"). Produk lama tetap jalan: tanpa foto memakai emoji, tanpa SKU memakai id sebagai SKU, tanpa rak memakai satu rak "Rak Utama" berisi seluruh stok. Rak dan varian ikut tersinkron ke Google Sheets sebagai JSON di kolom `racks` dan `variants` (butuh redeploy Web App GAS agar live; JSON varian rusak dibaca sebagai tanpa varian). Sinkron Supabase/MySQL membawa varian otomatis karena seluruh DB dikirim sebagai satu JSON.
- 🎁 **Produksi & Paket** — gabungkan produk jadi 1 paket (mis. Hampers Kopi+Teh); komponen **otomatis keluar dari stok**; paket langsung muncul di Kasir

**Pembelian & Relasi**
- 📥 **Pembelian** — RFQ → **PO bernomor** → terima barang → vendor bill → bayar, **stok masuk otomatis**, riwayat pembelian
- 🏢 **Pemasok** — daftar pemasok + kontak + barang utama
- 👥 **Pelanggan** — CRM ringkas
- 🚪 **Portal Pelanggan** — pelanggan masuk dengan nomor HP + PIN untuk melihat quotation, pesanan, pengiriman, dan tagihan (tiap baris bisa diklik untuk rincian lengkap); **poin loyalitas** dari `tk_loyalty` (1 poin / Rp10.000, 1 poin = Rp100) + riwayat poin dari transaksi kasir; **konfirmasi bayar** di tagihan yang belum lunas (jumlah, metode Tunai/Transfer/Bank, tanggal, catatan/referensi) — hanya klaim yang menunggu verifikasi admin di halaman Invoice (Terima = catat pembayaran + jurnal, Tolak = status ditolak + catatan), tagihan tidak berubah sebelum diverifikasi; **ubah profil + alamat** (nama, nomor HP, alamat, catatan — bila nomor HP berubah, PIN login ikut berubah mengikuti 4 digit terakhir nomor baru); **unduh/cetak invoice** lewat tampilan siap-cetak + tombol Cetak/Simpan PDF (`window.print()`, tanpa library baru); **tetapkan pemilik record lawas**: tagihan/quotation lawas tanpa pemilik yang namanya cocok 2+ pelanggan tidak bisa di-backfill otomatis dan tidak terlihat di portal siapa pun sampai admin menetapkan pemiliknya di halaman Invoice/Quotation (lencana 'Belum ada pemilik' + filter 'Hanya yang belum ada pemilik'); setelah ditetapkan, record itu hanya terlihat di portal pemilik yang benar, dan penetapan tercatat di Jejak Audit. Batas: hanya invoice + quotation yang bisa ditetapkan pemiliknya — pesanan (SO), pengiriman (DO), dan transaksi kasir (TX) belum bisa. Batas: PIN portal masih 4 digit terakhir nomor HP (lihat bagian keamanan) — portal tetap di balik rute admin.

**Keuangan & SDM**
- 💸 **Pengeluaran** — kategori + total
- 📊 **Laporan** — pendapatan vs pengeluaran, laba kas, piutang, produk terlaris (grafik), kehadiran harian; **ringkasan harian/mingguan (omzet, laba kotor, jumlah transaksi) di Dashboard**, kartu ringkasan atasnya dilengkapi sparkline garis melengkung tren 7 hari dari transaksi nyata
- 🧮 **Akuntansi double-entry** — jurnal otomatis untuk penjualan, pembelian, dan pengembalian; **Jejak Audit** rinci (siapa mengubah apa, sebelum → sesudah)
- 🧑‍💼 **Karyawan** — akun karyawan dengan **username + PIN** untuk login lewat **portal satu pintu `/portal`** (username `admin`/kosong + PIN admin membuka menu admin `/admin`, username karyawan + PIN membuka menu karyawan `/karyawan/absen`, terdeteksi otomatis; `/login` lama dialihkan ke `/portal`, `/admin` tanpa sesi diarahkan ke `/portal`, toko online `/` tetap publik). **Karyawan murni:** `/admin` hanya untuk admin — karyawan yang membuka `/admin` dialihkan ke `/karyawan/absen`. Menu karyawan hanya menu pribadi (Absen, Riwayat Absensi, Izin/Cuti, Slip Gaji, Klaim Pengeluaran, Profil Saya, **Pengaturan Saya**); navbar bawah mobile menampilkan Slip Gaji (bukan Riwayat Absensi, yang tetap ada di drawer Menu) + Kasir/POS bila peran boleh (manajer/kasir). **Pengaturan Saya** (`/karyawan/pengaturan`) berisi ganti PIN akses (hash-aware, memakai `changePegawaiPin`) dan mode gelap/terang. **Pembuat kupon dan gift card hanya untuk admin** — di Kasir karyawan, form buat + tombol Nonaktifkan disembunyikan; kasir tetap bisa memakai kode kupon di keranjang saat berjualan. Admin bisa **menghapus karyawan** dari daftar Karyawan dengan konfirmasi: akses loginnya berhenti, riwayat absensi/kontrak/izin/klaim/gaji lama tetap tersimpan, akun admin tidak bisa dihapus dari daftar itu, dan penanda penghapusan ikut tersinkron (cloud/Sheets) supaya karyawan tidak hidup lagi dari data lama perangkat lain. Istilah tampilan memakai **Karyawan** (route lama `/admin/pegawai` tetap dipertahankan). Klaim pengeluaran karyawan bisa melampirkan foto kwitansi (PNG/JPG/WebP maks 5 MB, dikecilkan otomatis) atau dokumen PDF (maks 700 KB), maks 3 lampiran per klaim, tersimpan di rekaman klaim dan ikut sinkron cloud. Modal scan barcode di HP tidak langsung membuka keyboard; keyboard baru muncul bila kolom barcode manual diketuk, dan modalnya tampil di tengah layar di atas navbar bawah
- 📅 **Absensi wajah + GPS** — login per karyawan, absen masuk/pulang dengan **verifikasi wajah** (face-api.js, ambang 0,25; hanya deskriptor 128 angka yang disimpan saat pendaftaran wajah, bukan foto mentah — selfie absensi tetap disimpan sebagai foto untuk riwayat/verifikasi) + **lokasi GPS**: dicatat dalam/luar radius kantor (koordinat + radius diatur admin; bila lokasi toko belum diatur, pengecekan lokasi dilewati — absensi tetap jalan), riwayat dengan thumbnail + link Google Maps; antrean **"Perlu verifikasi"** dengan Setujui/Tolak oleh admin; check-out gagal tidak merusak rekaman masuk yang sah. Batas: verifikasi 100% sisi klien, kamera asli belum dites, semua karyawan harus daftar ulang wajah; GPS di produksi Vercel diizinkan Permissions-Policy `geolocation=(self)` di `vercel.json` — karyawan tetap harus mengizinkan akses lokasi saat browser memintanya, dan GPS asli di HP belum dites
- 📅 **Izin/Cuti** — pengajuan izin/cuti dengan kuota; **Slip gaji** dan **klaim** karyawan

**Lainnya**
- ⚙️ **Pengaturan** — nama toko, **logo usaha bisa diganti** (kartu Toko: PNG/JPG/WebP/SVG maks 2 MB, dikecilkan otomatis maks 512px + WebP, target < 200 KB; tampil di header toko online, sidebar admin, drawer mobile, dan favicon; hapus → kembali tile "tk" di toko online — fallback sidebar admin adalah ikon Store; tidak ikut sinkron Sheets/GAS, belum dipakai di struk, tersimpan per perangkat), PPN, jam mulai shift, **lokasi & radius absensi**, **backup & pulihkan data (JSON)**, reset
- 📱 **Responsif penuh** — desktop, tablet, HP (bottom-nav mengambang ala aplikasi native)
- 🌙 **Mode gelap** — varian gelap biru/slate tersedia (latar gelap `#0C1221`, tanpa aksen ungu); sidebar mengikuti tema (ikut gelap di dark mode). Batas: permukaan dengan warna arbitrer dan grafik canvas tetap terang.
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

Kartu produk gaya marketplace: foto dominan (foto Drive diutamakan atas data URL lokal; tanpa foto atau foto gagal dimuat memakai latar netral datar + emoji besar), badge diskon % (hanya bila diskon > 0), harga efektif besar + harga dasar dicoret, indikator stok ("Stok menipis" bila ≤ min. stok, "Sisa N <satuan>"), chip kategori, "Terjual N" (hanya bila ada penjualan nyata), dan tombol Keranjang yang jelas; klik kartu membuka Quick View (dialog lebar, bar atas "Preview Produk • Kategori", satu foto dengan zoom saat hover di desktop / ketuk di HP, kotak harga, bagian Deskripsi, stepper jumlah + Subtotal, tombol "+ Keranjang" dan "Beli Sekarang" yang langsung membuka keranjang; produk bervarian menampilkan rentang harga + jumlah varian di kartu, tombolnya menjadi "Pilih varian" dan Quick View berisi pemilih varian (harga + stok tiap varian, varian habis nonaktif) — harga, stok, keranjang, dan checkout mencatat varian yang dipilih, dan stok varian berkurang saat pesanan online ditandai Dibayar; tanpa galeri foto, rating, atau ulasan — datanya memang tidak ada). Bagian Deskripsi menampilkan deskripsi asli per produk (6 produk bawaan punya deskripsi singkat Bahasa Indonesia; produk lama mendapat deskripsi yang sama saat dimuat), baris aksi (stepper + Subtotal + kedua tombol) menempel di bawah dialog sehingga selalu terlihat tanpa menggulir di HP, foto produk di HP memakai rasio 16/10 (desktop tetap persegi) supaya kotak harga terlihat penuh saat sheet dibuka, dan keranjang pembeli tersimpan di localStorage (`tk_cart_v1`) lalu dipulihkan saat halaman dimuat ulang — keranjang yang dipulihkan menyesuaikan harga/stok produk terbaru dan membuang item yang produknya sudah tidak ada. Seksi **Terlaris** dihitung dari transaksi nyata (total qty terjual per produk) — tidak tampil sama sekali bila belum ada transaksi. Yang **tidak ada** (jujur, karena datanya memang tidak ada): rating/bintang, ulasan, lokasi toko, dan flash sale. Katalog bawaan berisi 12 produk — 6 sembako + 6 mainan (Boneka Beruang Teddy 30cm, Mobil-Mobilan Diecast 1:32, Balok Susun Kayu 100 pcs, Puzzle Kayu Hewan, Boneka Kelinci 25cm, Robot Mainan Dancing) — toko yang tersimpan sebelum katalog ini ada mendapat 6 mainan saat dimuat; foto asli ke-12 produk di `public/products/` masih lokal saja (12 JPG belum ada di repo; produksi memakai emoji fallback; foto Drive tetap diutamakan bila ada). Mode gelap mengikuti preferensi sistem bila belum ada pilihan tersimpan (pilihan manual tetap menang, diterapkan sebelum React dimuat supaya tidak kedip). Pengalih bahasa ID/EN di header toko (deskripsi produk berbahasa Inggris bila EN; tanpa bahasa Arab). Menu Urutkan menutup saat halaman di-scroll, chip filter memakai label pendek di HP, kartu produk di HP memakai rasio 4:3, dan hero etalase editorial (judul display besar, gambar full di kanan menempel tepi hero dengan tepi kiri memudar/blur menyatu ke latar hero, berisi unggahan/URL gambar hero atau produk asli unggulan/terlaris/katalog tanpa tag harga yang membuka Quick View saat diklik; warna latar hero abu muda hampir putih (bukan krem) dengan aksen biru, di HP gambar besar memenuhi tinggi hero di kanan dengan tepi kiri dan atas/bawah memudar lebar menyatu ke latar dan teks di kiri, tanpa grid dan tanpa kartu struk, ukuran hero ringkas seperti poster etalase; jumlah produk hanya tampil di chip filter). Pengaturan Web lengkap di admin Website & Online Store: judul, subjudul, badge, teks+link tombol, unggah gambar hero dari perangkat (otomatis dikecilkan) atau URL, posisi gambar (kanan/latar/sembunyi), rata teks, warna latar/aksen/teks hero + preset warna, tampil/sembunyi info pembayaran dan jumlah diskon, teks footer, dan unggah gambar banner promo geser. Urutan kartu Pengaturan Web: Hero, Banner promo, Kurir & tarif ongkir, SEO dasar, Produk unggulan, Pengaturan toko. Daftar Produk unggulan hanya menampilkan produk terpilih dan 6 paling sering laku (qty terjual nyata dari transaksi, berlabel “terjual N”); produk lain ditambah lewat pencarian nama/SKU/barcode (hasil maks 8). Skala sudut konsisten di seluruh aplikasi: kontrol 8px, kartu/dialog 12px, item dalam wadah 6px, tabs segmented 10px/6px konsentris, pill hanya avatar/titik status/switch/dock.

**Banner promo geser (carousel):** banner besar paling atas (sesudah header, sebelum hero teks, seperti etalase Blogger) yang bergeser otomatis tiap 5 detik, dengan indikator titik, geser sentuh (swipe) di HP, tombol panah di desktop, berhenti saat disentuh/hover/fokus, dan menghormati `prefers-reduced-motion`. Diatur tanpa edit kode di admin **Website & Online Store → Banner promo geser**: tambah/hapus banner (maksimal 12), geser urutan naik/turun, aktif/nonaktif per banner; tiap banner berisi gambar unggahan dari perangkat atau URL gambar (https/http atau path internal `/…`), judul, subjudul, teks tombol, dan link tujuan (https/http, atau link internal seperti `#katalog`; link eksternal dibuka di tab baru dengan `rel="noopener"`). Banner tersimpan bersama pengaturan website lain di DB utama (`tk_website_settings`), jadi mengikuti backend data yang aktif (Lokal/Supabase/MySQL) lewat jalur simpan yang sama — sinkron GAS/Sheets tidak membawa konfigurasi website (sama seperti hero). Tanpa banner aktif, toko tampil seperti sebelumnya (hero + badge promo teks lama tetap bekerja); data pengaturan lama tanpa field banner tetap aman.

Dibangun ulang dengan komponen **shadcn/ui**: kartu produk (Card), badge diskon/stok (Badge), semua tombol (Button), keranjang sebagai **Sheet** slide-over dari kanan, dan form checkout shadcn (Input, Label, Textarea, Select). Logika tidak berubah: harga efektif + harga dasar dicoret, cross-sell, kupon, dan parameter meja tetap sama. Catatan mode gelap: kartu produk masih memakai warna hardcoded (`bg-white` + `dark:`) — terbaca di kedua mode, tapi bukan token tema shadcn.

---

## 🚀 Instalasi A — Vercel (dianjurkan)

1. Import repo ini di [vercel.com/new](https://vercel.com/new)
2. Framework terdeteksi otomatis: **Vite** · tidak perlu env var apa pun kalau pakai backend Lokal (bawaan). Kalau pakai Supabase/MySQL, isi env var di dashboard — lihat bagian [Deploy](#-deploy-ke-vercel).
3. **Deploy** → URL langsung hidup

Header keamanan (CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy — `camera=(self)` karena scan barcode & absensi wajah memakai kamera, `geolocation=(self)` karena absensi memakai GPS; mikrofon, pembayaran, USB, dan sensor gerak tetap dimatikan) diatur di `vercel.json`.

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

## 📊 Instalasi B — Google Apps Script Ringan (alternatif, 1 project Google)

Cocok kalau kamu **tidak mau deploy apa pun** dan ingin datanya di Google Sheets milikmu sendiri.
Satu project Google = database + backend + API. Versi GAS di repo ini adalah **Toko-Kita Ringan**
di folder `gas/` (19 file `.gs` + 45 file `.html` + `appsscript.json`).

> 📘 **Panduan lengkap GAS Ringan + etalase Blogger:** [docs/PANDUAN-GAS-BLOGGER.md](docs/PANDUAN-GAS-BLOGGER.md) — langkah clasp rinci, deploy Web App, menghubungkan ke aplikasi React, dan memasang etalase toko di Blogger. Ringkasan di bawah ini bukan pengganti panduan itu.

### Ringkasan instalasi

1. **Siapkan project** — buat spreadsheet database (mis. lewat [sheets.new](https://sheets.new)), lalu menu **Ekstensi → Apps Script** dan catat Script ID-nya.
2. **Upload folder `gas/`** — dari dalam folder `gas/`, push seluruh isinya memakai clasp (`clasp push` mengganti seluruh isi project Apps Script; di PowerShell pakai `clasp.cmd`). Buat `.clasp.json` berisi Script ID saja. Detailnya (install clasp, login, menyalakan Apps Script API) ada di panduan.
3. **Deploy sebagai Web App** — **Deploy → Deployment baru → Aplikasi web**, **Jalankan sebagai: Saya (Me)**, **Siapa yang punya akses: Siapa saja (Anyone)**, lalu salin URL `/exec` yang muncul (tanpa `/u/1/` di tengahnya).
4. **Tes** — buka `<URL>?action=ping`, harus menjawab JSON berisi `ok: true`. Login pertama dengan PIN admin wajib ganti PIN. Sheet database dibuat otomatis saat pertama kali dipakai — tidak perlu membuat sheet manual.
5. **Setiap kode `gas/` berubah** — ulangi `clasp push`, lalu deploy **versi baru** lewat **Deploy → Kelola deployment → ✏️ → Versi baru** supaya perubahan benar-benar live dan URL deployment tetap sama.

### API — token admin wajib, kecuali ping

| Perintah | Fungsi | Token sesi admin |
|---|---|---|
| `<URL>?action=ping` | Cek backend hidup | Tidak |
| `<URL>?action=all&token=<token sesi admin>` | Ambil **semua** data (JSON) | **Wajib** |
| `<URL>?action=produk&token=<token sesi admin>` | Ambil satu tabel (produk/transaksi/pelanggan/invoice/pegawai/absen/pemasok/pengeluaran/pembelian) | **Wajib** |
| `POST <URL>` body `{"table":"transaksi","row":{...},"token":"<token sesi admin>"}` | Tambah satu baris | **Wajib** |

Token didapat lewat login PIN admin (di aplikasi React atau halaman Login Web App) dan berlaku 12 jam;
tanpa token atau bila token kedaluwarsa, server menolak permintaan data (`UNAUTHORIZED`).
Yang terbuka tanpa token bukan hanya `ping`: halaman HTML Web App (termasuk halaman login/storefront),
`doPost` aksi `login` (dengan throttle), dan — bila snippet Blogger dipasang — tiga aksi publik etalase
(`store`, `validate-coupon`, `store-checkout`). Data sheet lewat `action=all`/nama tabel dan penulisan
data tetap wajib token admin.

Kamu bisa **menambah/mengedit baris langsung di Google Sheets** — API akan membaca data terbaru.

### Cara pakai bersama aplikasi React

Di aplikasi Toko-Kita (mode Vercel), buka **Pengaturan → Sinkron Google Sheets** dan tempel URL `/exec` tadi.
Lalu **hubungkan dengan PIN admin Web App GAS** (kolom PIN di kartu yang sama, tombol "Hubungkan") — sinkron **wajib login**: tanpa token sesi admin, server menolak tarik/dorong data.
Sesi berlaku 12 jam; bila kedaluwarsa, hubungkan ulang (data lokal tidak berubah saat sinkron ditolak).
**PENTING — deploy bersamaan:** setelah memperbarui kode `gas/`, deploy ulang Web App-nya (Deploy → Kelola
deployment → ✏️ → Versi baru) **bersamaan** dengan deploy aplikasi React yang baru. Deployment GAS lama menolak
sync aplikasi baru, dan aplikasi lama (tanpa token) ditolak deployment GAS baru.

**Foto produk via Google Drive (sinkron foto):** saat produk disimpan di Inventaris dan GAS terhubung (URL + token sesi admin), foto baru diunggah ke Drive lewat `doPost` aksi `upload` (`uploadFotoGas` di `src/lib/gas-adapter.js`) dan URL gambar langsung-nya disimpan di kolom `p.photoUrl` — URL pendek yang ikut sinkron Sheets, sementara data URL lokal (`p.photo`, ~200 KB) tidak pernah masuk Sheets (satu sel maks 50.000 karakter) dan tetap disimpan sebagai fallback. Tampilan memakai `p.photoUrl` dulu, baru `p.photo` (`productPhotoSrc` di `src/lib/productPhoto.js`). **Syarat:** kode `gas/` yang baru HARUS di-redeploy sebagai Web App bersamaan dengan aplikasi React yang baru — pastikan Web App yang ter-deploy adalah versi terbaru. File foto di Drive di-sharing "siapa pun yang punya link bisa lihat" supaya gambar tampil tanpa login Google (hanya foto produk; selfie absensi & kwitansi tetap privat). Bila GAS tidak terhubung, foto tetap tersimpan lokal dan aplikasi menampilkan peringatan toast "Foto hanya tersimpan lokal". **Batas jujur:** unggah Drive asli belum dites live (baru lewat mock); gagal unggah tidak pernah menggagalkan penyimpanan produk.

Untuk saat ini kamu juga bisa memakai Sheet sebagai sumber data untuk:
- **Looker Studio** (dashboard gratis dari Google) → Data source: URL `?action=all` — **tidak bisa tanpa
  token** (butuh `?action=all&token=<token sesi admin>`, token kedaluwarsa 12 jam; untuk
  dashboard permanen, pakai konektor Sheets langsung, bukan URL ini)
- **Add-on / script lain** yang memanggil API yang sama (wajib kirim token admin seperti tabel API di atas)

### Gap parity (jujur)

Versi Google Apps Script belum setara dengan aplikasi React. Yang **belum** dibangun di GAS:
- **PPN bisa diatur %** — GAS masih PPN 11% hardcoded.
- **Split payment fleksibel** — GAS masih split 2-metode (metode ke-2 selalu sisa).
- **Mode Sewa/Rental** — belum ada di GAS sama sekali.
- **Reservasi Marketplace** — belum ada di GAS sama sekali (butuh sheet baru: reservasi + marketplace).
- **Varian produk di tampilan GAS/Blogger** — data varian ikut tersinkron bolak-balik sebagai JSON di kolom `variants` sheet `produk` (adapter React + Code.gs), tetapi halaman Inventori/Kasir/storefront GAS dan etalase Blogger belum punya pemilih varian; kelola dan jual varian lewat aplikasi React.

Bila mau parity, perlu dibangun terpisah lalu deploy ulang Web App.

### Tips & catatan
- **Update kode**: setelah mengubah kode `gas/`, push ulang dengan clasp lalu deploy ulang lewat **Deploy → Kelola deployment → ✏️ → Versi baru** (URL deployment tetap sama — perilaku platform Apps Script).
- **Jangan bagikan URL publik** kalau data sensitif — akses "Anyone" berarti siapa pun yang punya URL bisa
  membuka halaman Web App (termasuk login/storefront) dan memanggil `?action=ping`, aksi `login`, serta tiga
  aksi publik Blogger bila snippet-nya dipasang. URL saja **tidak cukup** untuk membaca/menulis data sheet:
  `?action=all`, `?action=<sheet>`, dan `doPost` data butuh token sesi admin (didapat lewat login PIN di
  aplikasi / halaman Login). Untuk internal, ganti akses ke **Saya** lalu pakai dengan login Google.
- Butuh mode **sepenuhnya spreadsheet tanpa React**? Cukup pakai sheet `produk` + `transaksi` dan buat form input lewat **Data → Buat formulir**.

---

## 💾 Backend data

Aplikasi ini **cloud-first bila variabel server Supabase diisi**:
Supabase sumber utama, perangkat hanya cache offline. Variabel
`SUPABASE_URL` + `SUPABASE_ANON_KEY` diisi sekali di **Vercel → Settings
→ Environment Variables** (Production, tanpa awalan `VITE_`), lalu
Redeploy — tersimpan terenkripsi di Vercel dan hanya dibaca serverless
proxy `api/cloud.js`, tidak pernah masuk bundle browser. Perangkat baru
buka langsung otomatis sinkron tanpa isi URL/key dan tanpa tarik manual;
PIN portal diverifikasi server. Token dorong cloud berlaku 12 jam
sejajar sesi admin/karyawan dan bertahan saat tab ditutup (diperpanjang
otomatis lewat proxy), jadi sinkron tetap jalan tanpa login ulang;
perangkat yang masih memakai adapter Supabase manual lama dialihkan
otomatis ke jalur ini bila variabel server terisi (mode Lokal sendiri
yang dipilih eksplisit tetap dihormati). Kolom di Pengaturan admin → Backend
Data → Supabase otomatis juga bisa diisi langsung: nilainya disimpan
terenkripsi AES-GCM dengan kunci dari PIN admin di perangkat itu
(ciphertext saja, tampil tersamar, bisa dihapus) dan dipakai sinkron
otomatis lewat proxy sendiri; sesudah reload perlu dibuka lagi dengan
PIN admin. Jalur utama perangkat baru tetap Environment Variables
Vercel. Mode **Lokal
sendiri** tetap ada untuk orang yang memakai project ini sendiri.

| Backend | Cocok untuk | Cara pilih |
|---|---|---|
| **Lokal sendiri** | Satu perangkat, pemakaian sendiri | Pengaturan admin → Backend Data |
| **Supabase otomatis (utama)** | Multi-perangkat/domain | Isi `SUPABASE_URL` + `SUPABASE_ANON_KEY` di Vercel Environment Variables lalu Redeploy; syarat sekali `supabase/schema.sql` + blok kebijakan A di SQL Editor. Perangkat baru otomatis sinkron. |
| **MySQL** | Data di server/MySQL sendiri | Pengaturan → Backend data, isi URL API + API key server tipis `server/` |

**Supabase jujur:** anon key hanya di server Vercel (terenkripsi), tidak
di bundle/localStorage. Tarik publik lewat proxy membuang hash PIN;
didorong hanya sesudah login PIN terverifikasi server (token sesi).
Data toko non-kredensial tetap bisa dibaca siapa pun yang tahu alamat
situs (etalase memang publik, kebijakan blok A) — pakai hanya untuk toko
sendiri. Cara manual lama (URL + anon key di browser) masih ada sebagai
pilihan, tapi kunci itu terlihat di DevTools.

Detail lengkap — arsitektur, env var, skema tabel, aturan gabung/konflik,
keamanan, dan batas-batasnya — ada di [`docs/data-layer.md`](docs/data-layer.md).

**Aturan eksklusif: hanya satu backend data yang jalan.**
Sinkron data Google Sheets (Instalasi B) hanya aktif bila backend-nya Lokal.
Bila backend Supabase/MySQL aktif, sinkron Sheets ditolak (`syncGas`
melempar galat) dan tombol Sinkronkan di Pengaturan nonaktif — ganti Backend
Data ke Lokal untuk memakai sinkron Sheets lagi. **Pengecualian: foto produk
tetap boleh ke Drive**: unggah foto ke Drive
lewat GAS tetap jalan di backend apa pun selama GAS terhubung (URL + token
sesi), karena foto adalah file, bukan sinkron data. Tombol Hubungkan dan Uji
Koneksi di Pengaturan tetap aktif di backend apa pun. Sesi GAS yang sudah ada
tidak otomatis diputus saat ganti backend — gerbangnya yang memblokir
pemakaian sinkron.

---

## 🌐 Deploy ke Vercel

1. Import repo ini di [vercel.com/new](https://vercel.com/new).
2. **Framework Preset**: **Vite** (biasanya terdeteksi otomatis).
3. **Build Command**: biarkan default (`npm run build`) — build menjalankan `prebuild` (`scripts/copy-face-models.mjs`, menyalin model wajah) lalu Vite.
4. **Output Directory**: `dist` (default Vite).
5. **Environment Variables** — di dashboard Vercel (Settings →
   Environment Variables), isi hanya yang kamu pakai:

   | Variabel | Kapan diisi |
   |---|---|
   | `VITE_DB_ADAPTER` | Kalau backend awal bukan Lokal (`supabase` / `mysql`) |
   | `SUPABASE_URL` + `SUPABASE_ANON_KEY` | Supabase otomatis — server-side, tanpa `VITE_`, terenkripsi Vercel |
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
termasuk `/api/health` wajib `X-Api-Key` (lihat bagian Keamanan saat ini).

---

## 🔒 Privasi
- **Mode Vercel**: data toko tetap lokal di perangkat (localStorage) selama backend Lokal dipakai dan GAS tidak dihubungkan. Browser tetap memuat font Google dan gambar eksternal (mis. banner/foto ber-URL luar), dan data memang dikirim bila backend Supabase/MySQL atau GAS dihubungkan.
- **Mode Apps Script**: data tinggal di Google Sheets milikmu sendiri, di akun Google-mu.
- **Mode Supabase/MySQL**: data tersinkron ke backend pilihanmu sendiri (project Supabase / server MySQL milikmu). Anon key Supabase dan API key MySQL terlihat di browser — perlindungan sebenarnya adalah RLS (Supabase) dan pemeriksaan API key + CORS + HTTPS di server (MySQL). Detailnya di [`docs/data-layer.md`](docs/data-layer.md#6-keamanan--baca-sebelum-memakai-backend-jarak-jauh).

---

## 🔐 Keamanan saat ini

- **Auth GAS server-side** — login PIN admin menghasilkan token sesi (SHA-256+salt, berlaku 12 jam) dengan throttle 5 gagal / 5 menit. Data sheet lewat `action=all`/nama tabel dan penulisan data wajib token admin; yang terbuka tanpa token adalah `?action=ping`, halaman HTML Web App (termasuk login/storefront), `doPost` aksi `login` (dengan throttle), dan — bila snippet Blogger dipasang — tiga aksi publik etalase (`store`, `validate-coupon`, `store-checkout`). Hash PIN admin tersimpan sebagai ScriptProperty, tetapi baris karyawan dikembalikan utuh ke sesi admin saat sinkron, jadi **hash PIN karyawan ikut terkirim ke sesi admin** (bukan ke publik). Sinkron `replace`/`append` tidak menulis audit log server — `tk_audit_log` bukan bukti sinkron tercatat.
- **Portal pelanggan** — PIN portal adalah 4 digit terakhir nomor HP, dengan throttle login 5 gagal / 5 menit dan log login gagal. Tidak ada UI admin untuk menampilkan PIN portal saat ini, dan tidak ada PIN acak per pelanggan atau mekanisme rotasi.
- **Server MySQL tipis** — semua `/api/*` wajib `X-Api-Key`, termasuk `/api/health`; rate-limit 120 permintaan/menit/IP; CORS hanya mengizinkan origin yang sama persis dengan env `ALLOWED_ORIGIN` (tanpa env, semua origin ditolak); error memakai pesan generik, pesan mentah MySQL tidak pernah dikirim ke klien.
- **Header keamanan Vercel** — CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, dan Permissions-Policy (`camera=(self)` karena scan barcode & absensi wajah memakai kamera; `geolocation=(self)` karena absensi memakai GPS — karyawan tetap harus mengizinkan lokasi di browser; `microphone=()`, `payment=()`, `usb=()`, dan sensor gerak tetap dimatikan karena tidak ada fitur yang memakainya) diatur di `vercel.json`.
- **Toolchain** — vite 6, react-router 7.18.7 (sesuai `package-lock.json`).

### Batas yang masih berlaku (jujur)

- **Supabase**: Uji Koneksi berhasil — tabel `toko_kita_kv` + kebijakan blok A jalan di project Supabase yang dipakai; sinkron data lokal → Supabase sudah dilakukan, cek di perangkat lain masih menunggu konfirmasi. Skema SQL juga terverifikasi terhadap Postgres 16.2 lokal (`supabase/schema.sql` — 1 tabel `toko_kita_kv` + RLS blok A; blok B tidak dipakai aplikasi ini). **MySQL/GAS live masih belum divalidasi end-to-end** (tanpa kredensial layanan asli).
- **Absensi wajah** masih memerlukan validasi live (kamera asli belum dites, karyawan harus daftar ulang wajah).
- **Nilai PIN seed lama masih tertulis** di `src/lib/session.js` — nilai ini tidak lagi berlaku untuk login, hanya tersimpan sebagai nilai yang dihapus (`REVOKED_SEED_PINS`) agar jelas sudah tidak bisa dipakai. Nilainya tidak dicantumkan di README ini.
- **Mode localStorage bisa diubah dari DevTools** (tidak ada cara untuk memblokirnya).
- **Arah push lokal → backend masih mengirim seluruh DB termasuk hash PIN** ke backend (`push()` di `src/lib/adapters/supabase.js` / `mysql.js` mengirim `db` secara utuh, tanpa menyaring hash PIN), termasuk hash PIN karyawan, setiap kali data disinkronkan. Tidak ada cara memblokirnya tanpa mengubah arsitektur. Hash PIN tidak pernah ditampilkan di UI.
- **PIN portal pelanggan masih diturunkan dari nomor HP** (4 digit terakhir) + throttle 5/5 menit.
- **Sinkron PIN server GAS** memerlukan penanganan khusus dan belum dibahas; logika PIN server GAS saat ini apa adanya.

---

## 🗺️ Roadmap

- [x] **Toko online** — katalog + keranjang + checkout, "Sering dibeli bersama", kupon, self-order meja (mode Cafe/Restoran), deskripsi asli per produk, baris aksi Quick View menempel, keranjang tersimpan (`tk_cart_v1`), 12 produk bawaan (6 sembako + 6 mainan; foto `public/products/` masih lokal, produksi emoji fallback), bahasa ID/EN, banner promo geser yang diatur dari admin
- [x] **Mode Usaha** — Retail, Cafe/Restoran, Percetakan, Sewa/Rental
- [x] **Reservasi Marketplace** — stok berkurang saat reservasi dibuat, omset masuk saat Diterima, fee per marketplace (persen/nominal, bisa diubah), **uang diterima bisa diinput sendiri per transaksi**, marketplace custom (tambah/ubah/hapus), saldo per marketplace, jurnal seimbang otomatis (4100/1120/5210/5200/4200 + HPP bila ada harga beli), pencarian produk di dialog reservasi (nama/SKU, stok 0 tidak bisa dipilih)
- [x] **Harga lengkap per produk + Daftar Harga + foto profil admin** — form Inventaris punya Harga Jual, Harga Beli (fallback HPP/AVCO bila belum ada riwayat pembelian), Diskon %, dan Harga Grosir per produk (mengalahkan pricelist Grosir global saat qty mencapai batas grosir); kartu **Daftar Harga** di Pengaturan untuk mengubah % Harga Normal/Member/Grosir dan tambah daftar baru (tersimpan per perangkat, belum ikut sinkron); foto profil admin di Pengaturan → Keamanan — PIN Admin, tampil di sidebar sebagai ganti huruf awal
- [x] **Portal pelanggan** — masuk dengan nomor HP + PIN, rincian quotation/pesanan/pengiriman/tagihan, poin loyalitas, konfirmasi bayar menunggu verifikasi admin, ubah profil + alamat, unduh/cetak invoice, tetapkan pemilik record lawas
- [x] **Karyawan murni** — `/admin` hanya admin, menu karyawan hanya menu pribadi + Kasir bila peran boleh, Pengaturan Saya (ganti PIN + mode gelap/terang), pembuat kupon/gift card hanya admin
- [x] **POS + PPN bisa diatur persennya** (tarif default 11%; PPN nonaktif secara default) + struk 80mm
- [x] **Sesi kasir + kembalian + split payment multi-metode** (maks 4 baris) + struk penutup sesi
- [x] **Pembelian + RFQ + PO** dengan stok masuk otomatis + vendor bill
- [x] **Akuntansi double-entry** + jejak audit rinci (siapa mengubah apa)
- [x] **Absensi wajah + GPS** (verifikasi wajah + lokasi, antrean "Perlu verifikasi"; GPS diizinkan `geolocation=(self)` di produksi Vercel, karyawan mengizinkan lokasi di browser — lihat bagian Keamanan saat ini)
- [x] **Izin/Cuti + slip gaji + klaim** karyawan
- [x] **UI shadcn/ui + ikon Lucide** (tema biru-terang; mode gelap sebagai varian)
- [x] **Sinkron dua arah Google Sheets dari UI** (ada di UI, belum dites di deployment sungguhan)
- [x] **Google Apps Script** — versi Ringan di folder `gas/` (19 file `.gs` + 45 file `.html`; fitur inti + HRD/absensi, database Sheets, foto di Drive; panduan di [docs/PANDUAN-GAS-BLOGGER.md](docs/PANDUAN-GAS-BLOGGER.md))
- [x] **Etalase Blogger** — tema Blogger di folder `blogger/` (`tema-blogger.xml` + snippet endpoint publik GAS `tambahan-gas-publik.gs.txt`) yang tersambung ke endpoint publik GAS (katalog, keranjang, kupon, checkout; panduan pasang di [docs/PANDUAN-GAS-BLOGGER.md](docs/PANDUAN-GAS-BLOGGER.md) dan [blogger/PANDUAN-PASANG.md](blogger/PANDUAN-PASANG.md))
- [x] **Foto produk** — upload foto produk di Inventaris (unggah Drive asli belum dites live, baru mock)
- [x] **Keamanan** — auth PIN server-side GAS (data sheet wajib token admin; hash PIN karyawan ikut terkirim ke sesi admin saat sinkron), header keamanan Vercel, `/api/health` wajib auth, CORS ketat, rate-limit server MySQL (lihat bagian Keamanan saat ini)
- [x] **Supabase/MySQL adapter** — Supabase: Uji Koneksi berhasil dan sinkron lokal → Supabase sudah dilakukan (cek perangkat lain menunggu konfirmasi); MySQL masih dites melawan mock lokal, belum dengan layanan asli
- [ ] **Dashboard GAS `?page=ui`** — slug `ui` belum terpetakan (saat ini jatuh ke Beranda publik)
- [x] **Multi-cabang** — menu Cabang: tiap cabang punya GPS + radius absensi sendiri, karyawan ditetapkan ke cabang, stok produk/varian terpisah per cabang (total gabungan tetap tampil), Kasir mengurangi stok cabang kasir, opname hanya mengoreksi cabang terpilih; karyawan berizin inventori membuka Stock Opname dari menu karyawan dan terkunci ke cabang yang ditetapkan (tidak bisa memilih cabang lain, riwayat hanya cabangnya), admin bebas memilih semua cabang dan melihat gabungan. Data lama otomatis masuk Cabang Utama (GPS lama ikut) dan cabang ikut sinkron cloud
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
- **Anime.js** (halaman admin/karyawan masuk bergeser dari kanan sambil memudar; angka statistik dashboard menghitung naik ke nilai nyata; tombol memantul halus saat ditekan; semua diam bila `prefers-reduced-motion`; modal memakai animasi bawaan komponen UI)

---

## 🙏 Kredit Skill

| Skill | Pembuat | Repo |
|---|---|---|
| anti-slop | miqdadbadjuber | [github.com/miqdadbadjuber/anti-slop](https://github.com/miqdadbadjuber/anti-slop) |
| superpowers | obra | [github.com/obra/superpowers](https://github.com/obra/superpowers) |
| hallmark | Nutlope | [github.com/Nutlope/hallmark](https://github.com/Nutlope/hallmark) |
| frontend-design | Anthropic | [github.com/anthropics/claude-code](https://github.com/anthropics/claude-code) |
| security-audit | Cloudflare | [github.com/cloudflare/security-audit](https://github.com/cloudflare/security-audit) |
| humanizer | blader | [github.com/blader/humanizer](https://github.com/blader/humanizer) |

Atribusi 4 skill (hallmark, frontend-design, security-audit, humanizer) menurut catatan instalasi; tidak terverifikasi dari isi file skill.

---

## 📄 Lisensi

MIT — (tidak ada file LICENSE di repo ini).
