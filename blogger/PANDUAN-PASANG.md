# Panduan Pasang Etalase Toko-Kita di Blogger

Ikuti urut dari atas. Ada dua bagian wajib: **A. siapkan endpoint GAS**
(sekali), **B. pasang tema Blogger** (sekali). Sesudah itu etalase jalan
sendiri mengikuti data Toko-Kita. Bagian **F** opsional: dekorasi etalase
(banner, voucher, flash sale, dan kawan-kawan).

Syarat awal: Toko-Kita versi GAS (folder `gas/`) sudah terpasang dan Web App
sudah pernah di-deploy, produk sudah ada di Toko-Kita, dan toko online
diaktifkan di pengaturan website Toko-Kita.

**Sudah pernah memasang versi sebelumnya?** Cukup ulangi A2 (ganti blok
tambahan lama dengan yang baru), A5 (deploy versi baru), lalu B2–B5 (tempel
tema baru, isi lagi konfigurasi paduka). Urutannya GAS dulu baru tema,
supaya badge diskon tidak pernah tampil sebelum server menagih harga
efektif.

---

## A. Siapkan endpoint GAS

1. Buka project Apps Script Toko-Kita paduka (script.google.com, akun yang
   sama dengan pemilik Sheet).
2. Buka file `Code.gs`. Gulir ke paling bawah, tempel **seluruh** isi file
   `tambahan-gas-publik.gs.txt` dari paket ini. Bila tambahan versi lama
   sudah ada di sana, **ganti seluruh blok lama** dengan isi file baru —
   jangan ditempel dobel.
3. Masih di `Code.gs`, cari fungsi `doGet`. Temukan baris ini:

   ```js
   if (action === 'ping') return json_({ ok: true, app: 'Toko-Kita', time: new Date().toISOString() });
   ```

   Tepat **di bawahnya** tambahkan dua baris ini (lewati bila sudah ada
   dari pemasangan sebelumnya):

   ```js
   const pub = handlePublicStoreAction_(params);
   if (pub) return pub;
   ```

4. Simpan (Ctrl+S).
5. Deploy versi baru: **Deploy > Manage deployments > ikon pensil (Edit) >
   Version: New version > Deploy**. Pastikan **Execute as: Me** dan
   **Who has access: Anyone**.
6. Salin URL Web App yang berakhiran `/exec`. Ini yang nanti diisi ke tema.
7. Tes cepat di browser: buka `URL-EXEC-ANDA?action=store`. Bila benar,
   muncul teks JSON berisi `storeName` dan daftar `products`, dan tiap
   produk sekarang juga memuat `discount`, `compareAtPrice`, dan `sold`.
   Bila yang muncul halaman login Google, akses deployment belum `Anyone`
   — ulangi langkah 5.

## B. Pasang tema Blogger

1. Buka blogger.com dengan akun Google paduka, buat blog baru (atau pakai
   blog yang memang khusus untuk toko). Nama blog bebas, alamat
   `namatoko.blogspot.com` pilih yang mudah diingat.
2. Di menu kiri pilih **Theme**, klik panah kecil di tombol **Customize**,
   pilih **Edit HTML**.
3. Hapus seluruh isi editor, lalu tempel **seluruh** isi file
   `tema-blogger.xml` dari paket ini.
4. Sebelum menyimpan, cari blok `KONFIGURASI TOKO` di bagian atas tema dan
   isi:
   - `endpointGAS`: URL `/exec` dari langkah A6, di dalam tanda kutip.
   - `namaToko`: nama toko paduka.
   - `whatsapp`: nomor WhatsApp toko format `628xxxxxxxxxx` (tanpa `+`,
     tanpa spasi). Boleh dikosongkan `""` — tombol WhatsApp tidak tampil
     sampai nomor ini diisi.
   - `qrisImage`: link gambar QRIS bila ada, boleh dikosongkan `""`.
   - `pengumuman`: teks strip atas, boleh dikosongkan `""`.
   - Sisanya (`bannerPromo`, `voucher`, `flashSale`, `unggulanId`,
     `kepercayaan`) opsional — lihat bagian F. Dikosongkan
     pun etalase tetap jalan, seksinya sembunyi sendiri.
5. Klik ikon **Save** (disket) di kanan atas editor tema.
6. Buka alamat blog paduka. Katalog mainan dari Toko-Kita harus tampil.
   Loading pertama bisa beberapa detik — itu normal, kecepatan GAS. Selama
   menunggu tampil kerangka skeleton, bukan halaman kosong.

## C. Tes pesanan uji (wajib sebelum dibagikan)

1. Di etalase Blogger, masukkan satu produk ke keranjang, checkout dengan
   nama "Tes" dan nomor WhatsApp paduka sendiri, pilih **Ambil di toko**,
   metode **COD**.
2. Halaman sukses harus menampilkan nomor pesanan `ONL-...`.
3. Buka Toko-Kita, menu **Pesanan Online**: pesanan tes harus ada di sana
   berstatus **Menunggu Bayar**, totalnya sesuai harga produk di Toko-Kita.
4. Ulangi sekali dengan produk yang punya **diskon** di Toko-Kita: harga
   di etalase tampil berbadge `-X%` dengan harga coret, dan total pesanan
   di Toko-Kita harus sama dengan harga sesudah diskon itu — bukan harga
   coretnya. Ini memastikan snippet GAS versi baru sudah ter-deploy.
5. Batalkan pesanan-pesanan tes itu dari Toko-Kita supaya tidak mengotori
   data.
6. Bila paduka memakai kupon/voucher, tes juga satu kupon: potongan di
   etalase harus sama dengan potongan di pesanan Toko-Kita.

## D. Ganti nama toko, WhatsApp, QRIS

Semua di blok `KONFIGURASI TOKO` pada tema (langkah B4). Edit, simpan tema,
selesai. Nama toko dan teks hero juga bisa mengikuti pengaturan website di
Toko-Kita; `namaToko` di tema menang untuk judul etalase.

Strip promo dan gambar hero mengikuti pengaturan website di Toko-Kita
(promo hanya tampil bila diaktifkan di sana), terpisah dari `pengumuman`.

Gambar QRIS: unggah gambar QRIS ke Blogger (buat postingan draf, sisipkan
gambar, salin alamat gambarnya) atau Google Drive yang dibagikan publik,
lalu tempel link-nya ke `qrisImage`. Gambar tampil saat pembeli memilih
metode QRIS. Cara yang sama dipakai untuk gambar banner di bagian F.

## E. Domain sendiri (opsional)

Di Blogger: **Settings > Publishing > Custom domain**. Ikuti petunjuk DNS
yang ditampilkan Blogger di penyedia domain paduka. Etalase tidak perlu
diubah; endpoint GAS tetap sama.

## F. Dekorasi etalase (opsional)

Semua di blok `KONFIGURASI TOKO` tema. Isi yang paduka mau saja; yang
dikosongkan seksinya tidak tampil. Sesudah mengedit, simpan tema.

### F1. Banner promo geser

```js
bannerPromo: [
  { judul: "Promo Mainan Edukasi",
    teks: "Diskon sampai 20% untuk pilihan favorit si kecil.",
    gambar: "https://contoh.com/banner1.jpg",
    link: "" },
  { judul: "Gratis Bungkus Kado",
    teks: "Tulis di catatan checkout, kami bungkus rapi.",
    gambar: "",
    link: "https://wa.me/628xxxxxxxxxx" }
],
```

- `gambar` boleh kosong — banner tampil biru polos dengan teksnya.
- `link` boleh kosong (banner tidak bisa diklik), alamat web
  `https://...`, atau anchor dalam halaman seperti `"#tk-vouchers"`.
- Maksimal 8 banner. Ukuran gambar yang enak: lebar ±1200px, rasio
  mendatar (mis. 1200×420). Unggah gambarnya seperti QRIS di bagian D.

### F2. Kartu voucher

```js
voucher: [
  { kode: "HEMAT10", keterangan: "Potongan 10% untuk semua produk" }
],
```

Kode harus kupon yang **sudah dibuat dan aktif** di Toko-Kita (menu kupon),
kalau tidak pembeli akan ditolak server saat memakainya. Ketuk kartu
menyalin kode dan langsung menerapkannya ke keranjang; potongannya tetap
dihitung server.

### F3. Flash sale

```js
flashSale: {
  label: "Flash Sale Akhir Pekan",
  mulai: "2026-12-19T19:00:00+07:00",
  selesai: "2026-12-19T21:00:00+07:00",
  produkId: ["id-produk-1", "id-produk-2"]
},
```

- Format tanggal wajib seperti contoh, termasuk `+07:00` (WIB). Seksi dan
  hitung mundurnya hanya tampil di antara `mulai` dan `selesai`.
- `produkId` adalah id produk di Toko-Kita. Cara melihatnya: buka
  `URL-EXEC-ANDA?action=store` di browser, cari nama produknya, salin
  nilai `id`-nya.
- **Penting:** jadwal flash sale tidak mengubah harga. Supaya produknya
  tampil berdiskon selama flash sale, beri `discount` pada produk itu di
  Toko-Kita. Harga yang tampil dan ditagih selalu harga dari server.

### F4. Produk unggulan dan bar kepercayaan

```js
unggulanId: ["id-produk-1", "id-produk-2", "id-produk-3"],
kepercayaan: {
  pengiriman: "Dikirim kurir pilihan atau ambil di toko",
  pembayaran: "Transfer, QRIS, atau COD",
  whatsapp: "Tanya stok lewat WhatsApp"
}
```

- `unggulanId` boleh dikosongkan: etalase memakai produk unggulan dari
  pengaturan website Toko-Kita, dan bila itu pun kosong, produk terlaris.
- Kategori tampil sebagai chip teks dari data produk. Versi GAS murni
  belum punya kolom kategori, jadi chipnya tampil sebagai
  Semua / Diskon / Terlaris — itu normal, bukan error.
- `kepercayaan` teksnya bebas diganti; kosongkan salah satu untuk
  menyembunyikan item itu. Item WhatsApp hanya tampil bila nomor
  `whatsapp` diisi.

### Yang memang tidak ada: rating bintang

Toko-Kita tidak menyimpan rating/ulasan produk, jadi etalase tidak
menampilkan bintang — angka yang tampil hanya "Terjual N" dari data
transaksi asli. Ini disengaja supaya tidak ada angka karangan di etalase.

---

## G. Halaman admin di Blogger (bungkus GAS)

Supaya admin/kasir bisa dibuka dari alamat Blogger yang sama dengan
etalase, tanpa pindah-pindah alamat. Halaman ini hanya bungkus:
login PIN dan sesi tetap di GAS, tidak ada token di Blogger.

1. Pastikan GAS Ringan versi terbaru sudah ter-deploy (mode bungkus
   `?embed=blogger` + varian produk ada di versi itu). Deploy versi
   baru seperti langkah A5.
2. Di Blogger, menu kiri **Pages** > **New page**. Judul: `Admin`.
3. Di editor halaman, klik ikon pensil di kiri atas, pilih **HTML view**.
4. Hapus isi editor, tempel **seluruh** isi file
   `halaman-admin-blogger.html`.
5. Di dalam tempelan itu, ganti nilai `endpointGAS` dengan URL Web App
   GAS paduka (berakhiran `/exec`, sama seperti etalase).
6. Klik **Publish**. Alamat halamannya menjadi `/p/admin.html`
   (tautan "Admin toko" di footer etalase menunjuk ke sana).
7. Tes: buka halaman Admin, login PIN admin, pindah menu (Kasir,
   Inventori) — semua tetap di dalam halaman Blogger. Keluar (logout)
   kembali ke layar login di dalam bungkus yang sama.

Catatan jujur: siapa pun bisa membuka halaman Admin dan melihat layar
login (sama seperti membuka URL GAS langsung); yang melindungi data
tetap PIN + sesi server GAS. Jangan pernah menempel token sesi ke
halaman/tema Blogger. Bila panel kosong, pakai tautan "Buka admin
langsung di tab baru" di bawah panel, lalu periksa deployment GAS
sudah versi terbaru dan aksesnya Anyone.

## H. Varian produk

Varian diatur di GAS: menu **Inventori** > panel **Varian produk**
(pilih produk, isi baris nama/SKU/harga jual/harga beli/stok, simpan).
Stok total produk menjadi gabungan stok varian. Di etalase Blogger
produk bervarian tampil tombol "Pilih varian"; pembeli memilih varian
di detail produk. Di Kasir GAS, klik produk bervarian membuka pemilih
varian. Produk tanpa varian tidak berubah sama sekali.

## Masalah umum

**Katalog menampilkan "Etalase belum disambungkan"**
`endpointGAS` di tema masih kosong. Isi URL `/exec` lalu simpan tema
(langkah B4).

**Katalog gagal dimuat terus**
Cek tiga hal: (1) buka `URL-EXEC?action=store` di browser — harus JSON,
bukan halaman login; (2) deployment terbaru sudah versi yang berisi
tambahan GAS (langkah A5, New version); (3) URL di tema berakhiran `/exec`,
bukan `/dev` dan tidak ada `/u/1/` di tengahnya.

**Katalog kosong padahal produk ada**
Kontrak publik hanya menampilkan produk yang stoknya lebih dari 0, dan toko
online harus aktif di pengaturan website Toko-Kita. Cek stok produk dan
status toko online di sana.

**Badge diskon / harga coret tidak tampil**
Produknya harus punya `discount` lebih dari 0 di Toko-Kita, dan snippet
GAS harus versi baru yang sudah di-deploy (cek `URL-EXEC?action=store`:
produk harus memuat `discount` dan `compareAtPrice`). Tema baru dengan
snippet lama memang sengaja tidak menampilkan badge.

**Flash sale tidak tampil**
Cek format tanggalnya persis seperti contoh F3 (termasuk `+07:00`), jam
sekarang berada di antara `mulai` dan `selesai`, dan `produkId` berisi id
yang benar (produknya harus stok > 0 supaya ada di katalog).

**Voucher ditolak saat dipakai**
Kode di kartu voucher harus sama persis dengan kupon aktif di Toko-Kita,
dan syarat kuponnya (masa berlaku, minimal belanja, kuota) harus terpenuhi
— server yang memutuskan, pesan di etalase berasal dari server.

**Pesanan gagal dibuat**
Pesan error di etalase berasal dari server Toko-Kita, misalnya stok tidak
cukup atau kupon tidak valid — itu penjagaan server, ikuti pesannya. Bila
pesannya soal koneksi, periksa internet lalu coba lagi; keranjang pembeli
tetap tersimpan di perangkatnya, dan kode referensi pesanan mencegah
pesanan dobel bila pengiriman pesanan yang sama diulang tanpa mengubah
isinya.

**Harga di etalase beda dengan Toko-Kita**
Tidak seharusnya terjadi: harga diambil langsung dari Toko-Kita (sudah
termasuk diskon produk) dan total dihitung ulang server. Bila terlihat
beda, muat ulang halaman etalase (katalog lama mungkin masih tersimpan di
browser) dan cek harga serta diskon produk di Toko-Kita.

**Tampilan blog lama masih muncul**
Tema belum tersimpan atau blog yang dibuka bukan blog yang dipasangi tema.
Ulangi langkah B2–B5 dan pastikan ikon Save sudah diklik.
