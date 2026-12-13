# Panduan Instalasi GAS Ringan & Etalase Blogger — Toko-Kita

Panduan ini dua bagian yang bisa dipakai terpisah atau bersamaan:

1. **Bagian 1 — GAS Ringan**: memasang versi Google Apps Script Toko-Kita
   (folder `gas/` di repo ini) ke akun Google sendiri. Database di Google
   Sheets, foto produk di Google Drive. Bisa dipakai sendiri tanpa Vercel,
   atau disambungkan ke aplikasi React (Vercel) untuk unggah foto ke Drive
   dan sinkron Sheets.
2. **Bagian 2 — Etalase Blogger**: memasang etalase toko di Blogger yang
   tersambung ke GAS Ringan, supaya pembeli bisa melihat katalog dan
   memesan dari alamat `namatoko.blogspot.com` (atau domain sendiri).

> **Catatan file Blogger:** tema (`tema-blogger.xml`) dan snippet endpoint
> publik (`tambahan-gas-publik.gs.txt`) **tidak ada di repo ini** — keduanya
> dibagikan sebagai paket zip terpisah (`blogger-toko-kita.zip`, berisi tema,
> snippet, dan panduan pasang). Panduan di bawah menjelaskan cara
> memasangnya dari paket zip itu.

---

## Bagian 1 — Instalasi GAS Ringan

Yang di-upload hanya isi folder `gas/` (file `.gs`, file `.html`, dan
`appsscript.json`). Cara yang dianjurkan memakai **clasp** (alat resmi
Google untuk upload Apps Script dari komputer), karena upload manual lewat
editor web mudah hang untuk project sebesar ini.

### Prasyarat

- Node.js terpasang di PC (cek: `node -v`). Kalau belum ada, install Node.js
  LTS dari https://nodejs.org, lalu buka ulang terminal.
- Akun Google yang akan menjadi pemilik project Apps Script dan Sheet.
- Project Apps Script tujuan sudah dibuat, atau buat dulu dari Spreadsheet:
  buka spreadsheet baru → menu **Ekstensi → Apps Script**. Catat **Script
  ID**-nya (bagian tengah URL editor:
  `script.google.com/home/projects/<SCRIPT_ID>/edit`).

### Langkah 1 — Buka terminal di dalam folder `gas`

1. Clone/download repo ini, lalu masuk ke folder `gas` (folder yang berisi
   file `.gs` dan `.html`).
2. Buka terminal dengan posisi di dalam folder itu. Di Windows: klik
   address bar File Explorer, ketik `powershell`, tekan Enter.
3. Periksa posisi dengan perintah `dir` (Windows) atau `ls`. Yang tampil
   harus langsung file `.gs`/`.html` (`Code.gs`, `ApiPos.gs`, …), bukan
   folder-folder. Kalau yang tampil folder, masuk dulu: `cd gas`.

### Langkah 2 — Install clasp

Di PowerShell, perintah npm harus memakai `.cmd` (PowerShell memblokir
script `.ps1` bawaan Node.js):

```powershell
npm.cmd install -g @google/clasp
```

Di CMD biasa atau terminal macOS/Linux, cukup:
`npm install -g @google/clasp`.

### Langkah 3 — Login clasp

```powershell
clasp.cmd login
```

Browser terbuka; pilih akun Google yang sama dengan pemilik project Apps
Script tujuan, lalu izinkan (Allow). Login ini membuat file `.clasprc.json`
di folder home — file itu berisi token login, **jangan dibuat manual dan
jangan dibagikan**.

### Langkah 4 — Buat `.clasp.json` di dalam folder `gas`

Buat file `.clasp.json` di dalam folder `gas` dengan isi satu baris ini
(ganti `ID_SAJA` dengan Script ID asli dari Prasyarat):

```json
{"scriptId": "ID_SAJA"}
```

Penting — ID saja, tanpa yang lain:

- Jangan ikutkan `https://script.google.com/home/projects/` di depan.
- Jangan ikutkan `/edit` di belakang. Kalau `/edit` ikut masuk, push gagal
  dengan pesan "Request contains an invalid argument."
- Tanpa file ini, clasp gagal dengan pesan "Project settings not found."

### Langkah 5 — Push kode ke Apps Script

```powershell
clasp.cmd push
```

- Kalau ditanya "Manifest file has been updated. Do you want to push and
  overwrite?" jawab **Yes**.
- `clasp push` **mengganti seluruh isi project** Apps Script dengan isi
  folder `gas/` — file lama di project yang tidak ada di folder akan
  hilang. Itu memang cara membersihkan file yang tidak dipakai; tidak perlu
  menghapus file satu per satu di editor.
- Kalau muncul "User has not enabled the Apps Script API": buka
  https://script.google.com/home/usersettings, nyalakan toggle **Google
  Apps Script API**, tunggu beberapa menit (kadang sampai 10 menit), lalu
  ulangi `clasp.cmd push`. Pastikan akun di browser sama dengan akun waktu
  `clasp login` — API yang dinyalakan di akun lain tidak berpengaruh.
- Kalau masih gagal setelah toggle ON + tunggu, hapus kredensial lama lalu
  login ulang:

  ```powershell
  Remove-Item $env:USERPROFILE\.clasprc.json
  clasp.cmd login
  ```

  lalu ulangi `clasp.cmd push`.

### Langkah 6 — Deploy sebagai Web App

Push saja belum cukup; project harus di-deploy supaya punya URL yang bisa
dibuka.

1. Buka editor Apps Script project tujuan di browser.
2. **Deploy → Deployment baru** (kalau sudah ada deployment lama, pakai
   **Deploy → Kelola deployment → ikon pensil → Versi: Versi baru** supaya
   URL-nya tidak berubah; jangan buat deployment baru).
3. Pilih jenis **Aplikasi web** (Web app).
4. **Jalankan sebagai (Execute as): Saya (Me)**.
5. **Siapa yang punya akses (Who has access): Siapa saja (Anyone)**.
6. Klik **Deploy**. Kalau muncul peringatan, klik **Advanced → Go to …
   (unsafe) → Allow**.
7. Salin URL Web App yang berakhiran `/exec`, bentuknya
   `https://script.google.com/macros/s/AKfycb..../exec`. URL yang benar
   tidak mengandung `/u/1/` di tengahnya.

Setiap kali kode di folder `gas/` berubah: ulangi Langkah 5 (`clasp push`),
lalu deploy **versi baru** (Langkah 6 cara kelola deployment) supaya
perubahan benar-benar live. Mengubah akses (Execute as / Who has access)
juga baru berlaku sesudah deploy versi baru.

### Langkah 7 — Tes

Buka di browser:

```
<URL>?action=ping
```

Harus menjawab JSON berisi `ok: true`. `ping` terbuka tanpa login, tetapi
bukan satu-satunya yang terbuka: halaman HTML Web App (termasuk halaman
login/storefront) dan aksi `login` lewat `doPost` (dengan throttle) juga
terbuka tanpa token, begitu pula tiga aksi publik etalase Blogger
(`store`, `validate-coupon`, `store-checkout`) bila snippet Bagian 2 sudah
dipasang. Data sheet (`action=all`/nama tabel) dan penulisan data tetap
butuh token sesi admin.

Lalu pilih cara pakai:

- **GAS saja (tanpa Vercel):** buka URL Web App, login dengan PIN admin.
  Login pertama wajib ganti PIN. Sheet database dibuat otomatis saat
  pertama kali dipakai — tidak perlu membuat sheet manual.
- **Bersama aplikasi React (Vercel):** buka aplikasi React → **Pengaturan →
  Koneksi Google Sheets**, tempel URL `/exec`, lalu **Hubungkan** dengan PIN
  admin GAS. Endpoint ini dipakai aplikasi untuk unggah foto produk ke
  Drive (berlaku di backend data apa pun) dan sinkron data Sheets (hanya
  bila backend data = Lokal; lihat aturan eksklusif di README).

### Catatan keamanan ringkas

- Token sesi admin didapat lewat login PIN (berlaku 12 jam, throttle
  5 gagal / 5 menit). Tanpa token, data sheet tidak bisa dibaca/ditulis.
- Saat sinkron, sesi admin menerima baris pegawai utuh — termasuk hash PIN
  pegawai. Hash itu tidak keluar ke publik, tetapi jangan bagikan token
  sesi admin ke siapa pun.
- Sinkron `replace`/`append` tidak menulis audit log server; sheet
  `tk_audit_log` bukan bukti bahwa sinkron tercatat di server.

### Masalah umum GAS

- `npm : File ... npm.ps1 cannot be loaded because running scripts is
  disabled` → pakai `npm.cmd` di PowerShell, atau pindah ke CMD.
- `clash.cmd : The term ... is not recognized` → ejaannya **clasp**
  (c-l-a-s-p): `clasp.cmd push`.
- "Request contains an invalid argument" → periksa `.clasp.json`: ID saja,
  tanpa `/edit` dan tanpa prefix URL; dan pastikan terminal berada di dalam
  folder `gas`.
- Halaman Google "Maaf, saat ini tidak dapat membuka file" di HP → pastikan
  URL tanpa `/u/1/`, deployment Execute as Me + Anyone, dan sudah deploy
  versi baru sesudah mengubah akses. Coba juga tab samaran/incognito untuk
  memastikan bukan masalah akun yang sedang login di browser HP.

---

## Bagian 2 — Etalase Blogger

Etalase Blogger menampilkan katalog dari Toko-Kita GAS dan menerima
pesanan yang masuk ke menu **Pesanan Online** di Toko-Kita. Harga, diskon,
kupon, ongkir, dan total selalu dihitung ulang oleh server GAS — tema
Blogger hanya tampilan.

Syarat awal: GAS Ringan (Bagian 1) sudah terpasang dan Web App sudah
di-deploy, produk sudah ada di Toko-Kita, dan toko online diaktifkan di
pengaturan website Toko-Kita. Siapkan paket zip Blogger yang berisi
`tema-blogger.xml` dan `tambahan-gas-publik.gs.txt` (lihat catatan di atas
— file ini tidak ada di repo).

Urutan wajib: **endpoint GAS dulu, baru tema Blogger**, supaya badge diskon
tidak pernah tampil sebelum server menagih harga efektif.

### Langkah A — Siapkan endpoint publik GAS

1. Buka project Apps Script Toko-Kita (script.google.com, akun yang sama
   dengan pemilik Sheet).
2. Buka file `Code.gs`, gulir ke paling bawah, tempel **seluruh** isi file
   `tambahan-gas-publik.gs.txt` dari paket zip. Bila tambahan versi lama
   sudah ada di sana, **ganti seluruh blok lama** dengan isi file baru —
   jangan ditempel dobel.
3. Masih di `Code.gs`, cari fungsi `doGet`. Temukan baris ini:

   ```js
   if (action === 'ping') return json_({ ok: true, app: 'Toko Kita', time: new Date().toISOString() });
   ```

   Tepat **di bawahnya** tambahkan dua baris ini (lewati bila sudah ada dari
   pemasangan sebelumnya):

   ```js
   const pub = handlePublicStoreAction_(params);
   if (pub) return pub;
   ```

4. Simpan (Ctrl+S).
5. Deploy versi baru: **Deploy → Kelola deployment → ikon pensil (Edit) →
   Versi: Versi baru → Deploy**. Pastikan **Execute as: Me** dan **Who has
   access: Anyone**.
6. Salin URL Web App yang berakhiran `/exec`. Ini yang nanti diisi ke tema.
7. Tes cepat di browser: buka `<URL>?action=store`. Bila benar, muncul
   teks JSON berisi `storeName` dan daftar `products`, dan tiap produk
   memuat `discount`, `compareAtPrice`, dan `sold`. Bila yang muncul halaman
   login Google, akses deployment belum `Anyone` — ulangi langkah 5.

Snippet ini hanya membuka tiga aksi publik (`store`, `validate-coupon`,
`store-checkout`) yang meneruskan ke fungsi toko online yang sudah ada;
harga beli/HPP tidak pernah keluar server, dan total pesanan dihitung ulang
server dari data Sheet.

### Langkah B — Pasang tema Blogger

1. Buka blogger.com dengan akun Google pemilik toko, buat blog baru (atau
   pakai blog yang memang khusus untuk toko). Alamat
   `namatoko.blogspot.com` pilih yang mudah diingat.
2. Di menu kiri pilih **Tema (Theme)**, klik panah kecil di tombol
   **Sesuaikan (Customize)**, pilih **Edit HTML**.
3. Hapus seluruh isi editor, lalu tempel **seluruh** isi file
   `tema-blogger.xml` dari paket zip.
4. Sebelum menyimpan, cari blok `KONFIGURASI TOKO` di bagian atas tema dan
   isi:
   - `endpointGAS`: URL `/exec` dari Langkah A6, di dalam tanda kutip.
   - `namaToko`: nama toko.
   - `whatsapp`: nomor WhatsApp toko format `628xxxxxxxxxx` (tanpa `+`,
     tanpa spasi). Boleh dikosongkan `""` — tombol WhatsApp tidak tampil
     sampai nomor ini diisi.
   - `qrisImage`: link gambar QRIS bila ada, boleh dikosongkan `""`.
   - `pengumuman`: teks strip atas, boleh dikosongkan `""`.
   - Sisanya (`bannerPromo`, `voucher`, `flashSale`, `unggulanId`,
     `kepercayaan`) opsional — lihat Langkah D. Dikosongkan pun etalase
     tetap jalan, seksinya sembunyi sendiri.
5. Klik ikon **Simpan (Save)** di kanan atas editor tema.
6. Buka alamat blog. Katalog dari Toko-Kita harus tampil. Loading pertama
   bisa beberapa detik — itu normal, kecepatan GAS. Selama menunggu tampil
   kerangka skeleton, bukan halaman kosong.

### Langkah C — Tes pesanan uji (wajib sebelum dibagikan)

1. Di etalase Blogger, masukkan satu produk ke keranjang, checkout dengan
   nama "Tes" dan nomor WhatsApp sendiri, pilih **Ambil di toko**, metode
   **COD**.
2. Halaman sukses harus menampilkan nomor pesanan `ONL-...`.
3. Buka Toko-Kita, menu **Pesanan Online**: pesanan tes harus ada di sana
   berstatus **Menunggu Bayar**, totalnya sesuai harga produk di Toko-Kita.
   Stok berkurang saat admin menandai pesanan **Dibayar**.
4. Ulangi sekali dengan produk yang punya **diskon** di Toko-Kita: harga di
   etalase tampil berbadge `-X%` dengan harga coret, dan total pesanan di
   Toko-Kita harus sama dengan harga sesudah diskon — bukan harga coretnya.
   Ini memastikan snippet GAS versi baru sudah ter-deploy.
5. Batalkan pesanan-pesanan tes itu dari Toko-Kita supaya tidak mengotori
   data.
6. Bila memakai kupon/voucher, tes juga satu kupon: potongan di etalase
   harus sama dengan potongan di pesanan Toko-Kita.

### Langkah D — Dekorasi etalase (opsional)

Semua di blok `KONFIGURASI TOKO` tema. Isi yang diinginkan saja; yang
dikosongkan seksinya tidak tampil. Sesudah mengedit, simpan tema.

**Banner promo geser** — maksimal 8 banner; `gambar` boleh kosong (banner
tampil biru polos dengan teksnya), `link` boleh kosong, alamat `https://…`,
atau anchor dalam halaman seperti `"#tk-vouchers"`. Ukuran gambar yang
enak: lebar ±1200px, rasio mendatar (mis. 1200×420).

```js
bannerPromo: [
  { judul: "Promo Mainan Edukasi",
    teks: "Diskon sampai 20% untuk pilihan favorit si kecil.",
    gambar: "https://contoh.com/banner1.jpg",
    link: "" }
],
```

**Kartu voucher** — kode harus kupon yang sudah dibuat dan aktif di
Toko-Kita; ketuk kartu menyalin kode dan langsung menerapkannya ke
keranjang, potongannya tetap dihitung server.

```js
voucher: [
  { kode: "HEMAT10", keterangan: "Potongan 10% untuk semua produk" }
],
```

**Flash sale** — format tanggal wajib seperti contoh, termasuk `+07:00`
(WIB); seksi dan hitung mundur hanya tampil di antara `mulai` dan
`selesai`. Jadwal tidak mengubah harga: supaya produk tampil berdiskon
selama flash sale, beri `discount` pada produk itu di Toko-Kita.
`produkId` adalah id produk di Toko-Kita — lihat dari
`<URL>?action=store`, cari nama produknya, salin nilai `id`-nya.

```js
flashSale: {
  label: "Flash Sale Akhir Pekan",
  mulai: "2026-12-19T19:00:00+07:00",
  selesai: "2026-12-19T21:00:00+07:00",
  produkId: ["id-produk-1", "id-produk-2"]
},
```

**Produk unggulan dan bar kepercayaan** — `unggulanId` boleh dikosongkan
(etalase memakai produk unggulan dari pengaturan website Toko-Kita, dan
bila itu pun kosong, produk terlaris). Kategori tampil sebagai chip teks
dari data produk; versi GAS murni belum punya kolom kategori, jadi chipnya
tampil Semua / Diskon / Terlaris — itu normal.

```js
unggulanId: ["id-produk-1", "id-produk-2", "id-produk-3"],
kepercayaan: {
  pengiriman: "Dikirim kurir pilihan atau ambil di toko",
  pembayaran: "Transfer, QRIS, atau COD",
  whatsapp: "Tanya stok lewat WhatsApp"
}
```

Item `kepercayaan.whatsapp` hanya tampil bila nomor `whatsapp` di
konfigurasi tema diisi; kosongkan salah satu item `kepercayaan` untuk
menyembunyikan item itu.

**Yang memang tidak ada: rating bintang.** Toko-Kita tidak menyimpan
rating/ulasan produk, jadi etalase tidak menampilkan bintang — angka yang
tampil hanya "Terjual N" dari data transaksi asli.

### Ganti nama toko, WhatsApp, QRIS

Semua di blok `KONFIGURASI TOKO` pada tema (Langkah B4). Edit, simpan tema,
selesai. Nama toko dan teks hero juga bisa mengikuti pengaturan website di
Toko-Kita; `namaToko` di tema menang untuk judul etalase. Strip promo dan
gambar hero mengikuti pengaturan website di Toko-Kita (promo hanya tampil
bila diaktifkan di sana), terpisah dari `pengumuman`. Gambar QRIS/banner: unggah gambar ke Blogger (buat postingan draf,
sisipkan gambar, salin alamat gambarnya) atau Google Drive yang dibagikan
publik, lalu tempel link-nya ke konfigurasi.

### Domain sendiri (opsional)

Di Blogger: **Setelan (Settings) → Publikasi (Publishing) → Domain kustom
(Custom domain)**. Ikuti petunjuk DNS yang ditampilkan Blogger di penyedia
domain. Etalase tidak perlu diubah; endpoint GAS tetap sama.

### Batas jujur etalase Blogger

- Pembayaran manual (transfer/QRIS/COD) — tidak ada payment gateway;
  pesanan masuk sebagai Menunggu Bayar dan admin yang memverifikasi.
- Kecepatan katalog mengikuti GAS, dan kuota harian Apps Script berlaku.
- Checkout dikirim sebagai permintaan GET (JSONP, karena Web App GAS tidak
  punya header CORS), jadi data pesanan terlihat di URL permintaan ke
  Google.
- Tema terverifikasi well-formed dan alur belanjanya teruji dengan data
  contoh; pemasangan di Blogger + GAS asli tetap perlu tes pesanan uji
  (Langkah C) di akun sendiri.

### Masalah umum Blogger

**Katalog menampilkan "Etalase belum disambungkan"** — `endpointGAS` di
tema masih kosong. Isi URL `/exec` lalu simpan tema (Langkah B4).

**Katalog gagal dimuat terus** — cek tiga hal: (1) buka
`<URL>?action=store` di browser, harus JSON bukan halaman login;
(2) deployment terbaru sudah versi yang berisi tambahan GAS (Langkah A5,
Versi baru); (3) URL di tema berakhiran `/exec`, bukan `/dev`, dan tidak ada
`/u/1/` di tengahnya.

**Katalog kosong padahal produk ada** — kontrak publik hanya menampilkan
produk yang stoknya lebih dari 0, dan toko online harus aktif di pengaturan
website Toko-Kita.

**Badge diskon / harga coret tidak tampil** — produk harus punya `discount`
lebih dari 0 di Toko-Kita, dan snippet GAS harus versi baru yang sudah
di-deploy (cek `<URL>?action=store`: produk harus memuat `discount`
dan `compareAtPrice`).

**Flash sale tidak tampil** — cek format tanggal persis seperti contoh
(termasuk `+07:00`), jam sekarang berada di antara `mulai` dan `selesai`,
dan `produkId` berisi id yang benar (produknya harus stok > 0).

**Voucher ditolak saat dipakai** — kode di kartu voucher harus sama persis
dengan kupon aktif di Toko-Kita, dan syarat kuponnya (masa berlaku, minimal
belanja, kuota) harus terpenuhi; server yang memutuskan.

**Pesanan gagal dibuat** — pesan error di etalase berasal dari server
Toko-Kita, misalnya stok tidak cukup atau kupon tidak valid; ikuti
pesannya. Keranjang pembeli tetap tersimpan di perangkatnya, dan kode
referensi pesanan mencegah pesanan dobel bila pengiriman yang sama diulang
tanpa mengubah isinya.

**Harga di etalase beda dengan Toko-Kita** — tidak seharusnya terjadi:
harga diambil langsung dari Toko-Kita (sudah termasuk diskon produk) dan
total dihitung ulang server. Bila terlihat beda, muat ulang halaman
etalase (katalog lama mungkin masih tersimpan di browser) dan cek harga
serta diskon produk di Toko-Kita.

**Tampilan blog lama masih muncul** — tema belum tersimpan atau blog yang
dibuka bukan blog yang dipasangi tema. Ulangi Langkah B2–B5 dan pastikan
ikon Simpan sudah diklik.
