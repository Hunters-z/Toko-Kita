# Etalase Toko-Kita di Blogger

Etalase toko online penuh di Blogger untuk toko mainan paduka. Blogger hanya
jadi tampang publiknya; data produk, stok, kupon, dan pesanan tetap di
Toko-Kita lewat endpoint GAS yang sudah ada. Satu sumber data, tidak ada
katalog dobel: ubah produk di Toko-Kita, etalase ikut berubah. Pesanan dari
Blogger masuk ke daftar Pesanan Online Toko-Kita (sheet
`tk_online_orders` yang sama dengan toko online GAS).

Tampilannya mengikuti toko online project Toko-Kita (`PublicStore`): latar
putih, biru-600 (`#2563EB`) sebagai warna utama, netral zinc, kartu radius
12px, tombol radius 8px, font Sora untuk judul dan Plus Jakarta Sans untuk
isi, bobot huruf 400-600, harga mono tabular, banner satu warna tegas,
ikon garis untuk state kosong dan produk tanpa foto. Di atas dasar itu ada dekorasi etalase ala marketplace (pola dekorasi
toko Tokopedia, kategori chip teks, navigasi bawah + skeleton loading
mobile) yang tetap memakai sistem visual yang sama:

1. **Banner promo geser** — carousel dari konfigurasi tema (judul, teks,
   gambar, link), auto-geser, indikator titik, geser sentuh, berhenti saat
   disentuh/hover. Tanpa banner terkonfigurasi, hero tampil seperti semula.
2. **Kategori teks** — chip pill teks per kategori dari data katalog
   (aktif biru, nonaktif zinc), geser horizontal bila banyak, ketuk
   menyaring. Bila data produk tidak memuat
   kategori (skema sheet GAS bawaan memang belum punya kolomnya), tampil
   fallback dari data nyata: Semua / Diskon / Terlaris.
3. **Produk Unggulan** — baris geser horizontal di atas katalog; sumbernya
   `featuredProductIds` pengaturan website Toko-Kita, lalu daftar id di
   konfigurasi tema, lalu terlaris.
4. **Badge diskon + harga coret** — dari field `discount` produk; harga
   yang tampil adalah harga efektif yang benar-benar ditagih server
   (lihat temuan harga diskon di bawah).
5. **Terjual** — agregat qty transaksi per produk dari server. **Rating
   bintang tidak tampil**: Toko-Kita tidak punya data rating di mana pun,
   jadi tidak dikarang. Tema hanya menampilkan bintang bila suatu saat
   server mengirim field `rating` asli.
6. **Kartu voucher** — dari konfigurasi tema; ketuk menyalin kode dan
   menerapkannya ke keranjang lewat validasi kupon server yang sudah ada.
7. **Navigasi bawah HP** — Beranda, Kategori, Keranjang (badge jumlah),
   Chat WhatsApp; lengket di bawah layar HP saja, drawer keranjang dan
   tombol checkout berada di atasnya.
8. **Bar kepercayaan** — strip pengiriman/pembayaran/WhatsApp di bawah
   hero dan versi ringkas di checkout, teks dari konfigurasi.
9. **Flash sale** — seksi + hitung mundur hanya selama jadwal konfigurasi
   aktif; harga promo tetap harga/diskon produk dari server, tema tidak
   mengarang harga. Di luar jadwal seksinya sembunyi.
10. **Skeleton loading** — kerangka banner/kategori/kartu berkedip saat
    katalog dimuat, diganti data asli atau pesan error yang jujur.
11. **Varian produk** — produk bervarian (ukuran/warna) tampil rentang
    harga + tombol "Pilih varian"; detail produk berisi pemilih varian
    (harga efektif + stok tiap varian, varian habis nonaktif), keranjang
    dan checkout mencatat varian terpilih, stok varian berkurang saat
    pesanan ditandai Dibayar di GAS. SKU/harga beli varian tidak keluar
    ke publik.
12. **Halaman admin bungkus** — halaman Blogger `/p/admin.html`
    (`halaman-admin-blogger.html`) membingkai halaman admin GAS Ringan
    di iframe. Login PIN + sesi tetap sepenuhnya di server GAS; tidak
    ada token/kata sandi di tema atau halaman Blogger. Tautan "Admin
    toko" ada di footer etalase (konfigurasi `halamanAdmin`).

## Isi paket

| File | Guna |
|---|---|
| `tema-blogger.xml` | Tema Blogger kustom lengkap, siap tempel di Theme > Customize > Edit HTML |
| `tambahan-gas-publik.gs.txt` | Tambahan untuk `Code.gs` GAS Toko-Kita: 3 action publik HTTP (katalog diperluas + varian publik, kupon, checkout harga efektif per varian) |
| `halaman-admin-blogger.html` | Halaman Blogger `/p/admin.html`: bungkus iframe admin GAS Ringan (login+sesi di GAS, tanpa token di Blogger) |
| `PANDUAN-PASANG.md` | Langkah memasang dari nol + contoh konfigurasi dekorasi, bahasa sederhana |
| `bukti/` | Screenshot preview data contoh, tes alur belanja mock (46 cek), tes logika snippet GAS (17 cek) |

## Arsitektur

```
Pembeli ──> Etalase Blogger (tema-blogger.xml)
                │  JSONP (bebas CORS) ke Web App GAS /exec
                ▼
            doGet action publik (tambahan-gas-publik.gs.txt)
                │
                ├─ publicStoreCatalog_()  katalog + diskon/terjual/kategori
                ├─ gasValidateCoupon()    pratinjau kupon
                └─ publicStoreCheckout_() bungkus gasStoreCheckout()
                ▼
            Sheet Toko-Kita (produk, transaksi, tk_coupons, tk_online_orders)
```

Kenapa ada tambahan GAS? Fungsi toko publik di `ApiToko.gs` selama ini hanya
bisa dipanggil dari halaman internal GAS lewat `google.script.run`. Jalur
HTTP `doGet/doPost` hanya membuka `ping`, baca sheet wajib token admin,
login, upload, replace, dan append. Etalase Blogger berada di luar GAS,
jadi perlu 3 action publik HTTP.

Kenapa JSONP? Web App GAS tidak mengirim header CORS, jadi `fetch` biasa dari
domain Blogger diblokir browser. JSONP (memuat respons sebagai script dengan
callback) adalah pola yang bekerja untuk GAS. Konsekuensinya checkout dikirim
sebagai GET dengan payload order ter-encode base64url; tema menyisipkan kode
anti-dobel `[Ref: BLG-<32 hex acak>]` di alamat dan memakai ref yang sama
bila pengiriman pesanan yang sama diulang (klik ganda, respons hilang,
timeout), jadi tambahan GAS mengembalikan pesanan yang sudah ada, bukan
membuat pesanan kedua. Cek ref + pembuatan pesanan berjalan dalam satu lock
server, dan respons checkout/duplikat hanya memuat ringkasan (nomor, total,
ongkir, diskon) — nama/HP/alamat pembeli tidak dikembalikan lewat endpoint
publik. Tambahan GAS juga menggabungkan item ber-id sama dan menolak qty
bukan bilangan bulat >= 1 sebelum meneruskan ke `gasStoreCheckout()`.

## Temuan harga diskon server (penting)

Produk Toko-Kita punya field `discount` (persen). Kasir POS menagih harga
efektif `effPrice_(p) = round(price × (1 − discount/100))`, dan toko online
React menampilkan badge `-X%` + harga coret dari field yang sama. Tetapi
`gasStoreCheckout()` di `ApiToko.gs` menghitung subtotal dari harga penuh
`num_(p.price)` **tanpa** menerapkan diskon produk, dan
`gasGetPublicStore()` tidak mengirim `discount` sama sekali. Storefront GAS
internal konsisten dengan dirinya (tampil harga penuh, tagih harga penuh),
tapi etalase berbadge diskon akan menyesatkan pembeli bila checkout-nya
menagih harga penuh.

Snippet paket ini menutup celah itu dari sisi etalase, tanpa mengubah
project Toko-Kita:

1. Katalog mengirim `price` = harga efektif, `compareAtPrice` = harga
   awal, `discount` = persen — badge/coret di tema hanya tampil dari
   data server ini.
2. Checkout dibungkus: kupon divalidasi terhadap subtotal **efektif**
   (syarat minimal belanja tidak bisa dilewati memakai harga coret),
   pesanan tetap dibuat `gasStoreCheckout()` (cek stok, kurir, toko
   aktif, nomor pesanan), lalu baris pesanan yang baru dibuat
   disesuaikan di dalam lock yang sama ke harga efektif
   (items/subtotal/discount/total; ongkir tidak berubah). Retry
   anti-dobel menyembuhkan baris yang penyesuaiannya terputus, selama
   pesanan masih `Menunggu Bayar`.
3. Penyesuaian ini idempoten: bila `ApiToko.gs` kelak diperbaiki memakai
   `effPrice_()` juga, hasil bungkus tetap sama persis.

Perbaikan permanen itu **sudah dilakukan** di GAS Ringan (22 Des 2026,
paket varian): `gasStoreCheckout()` menagih `effPrice_(p, variant)` dan
`gasGetPublicStore()` mengirim harga efektif + `discount` + varian
publik, jadi Storefront GAS internal, POS, dan etalase konsisten.
Bungkus snippet tetap dipertahankan dan idempoten. Urutan pasang yang
aman: ganti snippet
GAS + deploy dulu, baru tema — tema baru tanpa snippet baru tidak
menampilkan badge (tidak ada data diskon), jadi tidak ada harga yang
menyesatkan di masa transisi.

## Kontrak API (persis dari kode GAS + perluasan snippet)

Sumber: `~/workspace/toko-kita-ringan/gas/ApiToko.gs`, `Storefront.html`,
dan perluasan di `tambahan-gas-publik.gs.txt` paket ini.

### Katalog — `GET ?action=store&callback=...`
Memanggil `gasGetPublicStore()`, lalu snippet memperluas tiap produk.
Respons `{ ok:true, storeName, contactPhone, openingHours, heroTitle,
heroSubtitle, heroImageUrl, promoBanner, promoBannerActive,
featuredProductIds, couriers, isOnlineStoreActive, seoTitle,
seoDescription, products, coBought }`.

Produk hanya yang stoknya > 0, kolom publik saja:
`id, name, emoji, price, stock, photoUrl, photo` dari kontrak asal, plus
perluasan snippet `compareAtPrice, discount, sold, variants`
(`variants` = `[{id, name, price, compareAtPrice, stock}]`, price
efektif per varian; SKU dan harga beli tidak keluar), dan `category` /
`rating` / `ratingCount` **hanya bila baris produk di sheet memang memuat
kolom itu**. `price` adalah harga efektif sesudah diskon produk (yang
ditagih checkout), `compareAtPrice` harga awalnya, `sold` agregat qty
terjual dari sheet `transaksi` (transaksi `dibatalkan` dikecualikan, pola
yang sama dengan `coBought`). Harga beli/HPP, minStock, barcode, code, dan
sku **tidak** keluar ke publik. Gambar hero (`heroImageUrl`), strip promo
(`promoBanner` bila `promoBannerActive`), dan produk unggulan
(`featuredProductIds`) ikut dirender dari kontrak yang sama. URL
gambar/banner/link hanya diterima bila `http(s)://`, `data:image/...`
(untuk gambar), path relatif, atau anchor `#...` (untuk link banner) —
skema lain (mis. `javascript:`) diabaikan.

Catatan kategori: skema sheet `produk` GAS (`id,name,emoji,price,stock,
minStock,discount,barcode,code,sku,buyPrice,cost,photoUrl,racks,variants`) tidak
punya kolom `category`; kategori hanya muncul bila baris produk memuatnya
(mis. hasil sinkron dari React yang datanya memang berkategori). Tanpa
kategori, baris ikon memakai fallback Semua/Diskon/Terlaris dari data
diskon/terjual yang nyata.

### Kupon — `GET ?action=validate-coupon&code=...&subtotal=...&callback=...`
Memanggil `gasValidateCoupon(code, subtotal)`. Respons sukses
`{ ok:true, code, discount }`; gagal satu pesan generik (anti-oracle) dengan
throttle global 10 gagal → kunci 10 menit. Ini hanya pratinjau; potongan
final dihitung ulang server saat checkout. Kartu voucher di tema memakai
jalur yang sama persis — kode voucher harus kupon yang memang ada dan
aktif di Toko-Kita.

### Checkout — `GET ?action=store-checkout&data=<base64url JSON>&callback=...`
Order berbentuk sama persis seperti `Storefront.html`:

```json
{
  "customerName": "Nama pembeli",
  "phone": "08xxxxxxxxxx",
  "address": "Alamat (Catatan: ...) [Ref: BLG-...]",
  "items": [{ "id": "id-produk", "qty": 1 }],
  "couponCode": "",
  "courierId": "ambil",
  "paymentMethod": "Transfer"
}
```

Server yang berkuasa penuh: nama produk, harga satuan efektif, subtotal,
diskon kupon, ongkir kurir, dan total **dihitung ulang dari data Sheet**,
bukan dari kiriman client. Client hanya mengirim id produk + qty
(+ `variantId` untuk produk bervarian; tanpa variantId yang sah,
checkout produk bervarian ditolak server). Stok
dicek per item, kupon divalidasi bersama aturan POS terhadap subtotal
efektif, kurir harus ada di daftar `website.couriers` dan alamat wajib
bila dikirim kurir, toko nonaktif ditolak. Pesanan tersimpan di
`tk_online_orders` berstatus `Menunggu Bayar` dengan nomor
`ONL-YYYYMMDD-NNN`; stok baru berkurang saat admin menandai Dibayar di
Toko-Kita. Catatan pembeli ditempel ke alamat karena kontrak order tidak
punya kolom catatan.

## Konfigurasi tema

Satu tempat di atas `tema-blogger.xml`, blok `KONFIGURASI TOKO`:
`endpointGAS` (URL `/exec`), `namaToko`, `halamanAdmin` (bawaan
`/p/admin.html`), `whatsapp` (format `628...`,
boleh kosong — tombol WhatsApp hanya tampil bila diisi), `qrisImage`
(opsional), `pengumuman` (opsional), dan dekorasi opsional `bannerPromo`,
`voucher`, `flashSale`, `unggulanId`, `kepercayaan`.
Seksi dekorasi yang konfigurasinya kosong sembunyi sendiri. Contoh
pengisian lengkap ada di `PANDUAN-PASANG.md`. Tidak ada token admin, kata
sandi, atau data sensitif di tema — etalase hanya memakai endpoint publik.
Endpoint kosong menampilkan pesan setup yang jelas, bukan katalog palsu.

## Batas jujur

- **Rating tidak ada.** Toko-Kita tidak menyimpan rating/ulasan, jadi
  etalase tidak menampilkan bintang. Yang tampil hanya `Terjual N` dari
  agregat transaksi asli. Bintang baru tampil bila server kelak mengirim
  field `rating` asli.
- **Kategori tergantung data.** Versi GAS murni belum punya kolom
  kategori; baris ikon memakai fallback Diskon/Terlaris sampai data
  produk memuat `category`. Menambah kolom manual ke sheet tidak
  disarankan tanpa memastikan sinkron tidak menimpanya.
- **Flash sale hanya jadwal + tampilan.** Harga promo adalah
  harga/diskon produk yang diatur di Toko-Kita; mengatur jadwal flash
  sale di tema tidak mengubah harga apa pun. Produk flash sale yang mau
  tampil berdiskon harus diberi `discount` di Toko-Kita.
- **Banner/voucher/flash sale diatur manual di konfigurasi tema**, bukan
  dari dashboard Toko-Kita. Mengubahnya berarti mengedit tema Blogger.
- **Kecepatan mengikuti GAS.** Katalog pertama bisa beberapa detik
  (termasuk agregat terjual dari sheet transaksi); tema menampilkan
  skeleton loading. Bukan secepat etalase Vercel.
- **Pembayaran manual.** Transfer/QRIS/COD dicatat sebagai metode, admin
  mengonfirmasi pembayaran sebelum kirim. Tidak ada payment gateway.
- **Kuota Apps Script** berlaku (panggilan Web App harian). Cukup untuk toko
  kecil-menengah, bukan ribuan transaksi sehari.
- **Stok habis tidak tampil** di katalog karena kontrak publik hanya
  mengirim produk stok > 0; tema tetap menjaga tombol nonaktif bila stok 0
  sampai ke client, dan server menolak qty melebihi stok.
- **Checkout lewat GET JSONP** berarti data pesanan (nama, HP, alamat) ada di
  URL permintaan ke Google. Itu pola yang sama dengan banyak integrasi GAS
  publik, tapi bukan jalur seprivat POST ber-CORS. Bila nanti Toko-Kita
  punya API POST ber-CORS, tema bisa dipindah ke jalur itu.
- **Kupon pratinjau dilepas bila keranjang berubah** sesudah kupon dipakai
  (supaya potongan tidak basi); pembeli memakai lagi kuponnya untuk hitung
  ulang. Potongan final tetap dihitung server saat checkout.
- **Checkout publik bisa disalahgunakan untuk pesanan fiktif** (tanpa login,
  sama seperti toko online GAS): pesanan belum mengurangi stok sebelum
  admin menandai Dibayar, dan pesanan fiktif dibatalkan dari menu Pesanan
  Online. Tidak ada captcha/rate-limit checkout di paket ini.
- Artikel/blog tidak dibangun (pilihan paduka nomor 1: etalase penuh).
  Postingan Blogger disembunyikan tema; artikel bisa ditambah belakangan di
  alamat yang sama tanpa membongkar etalase.
