# B4 — Parity Pelanggan, Pemasaran & Toko Online (G4)

> Pembangun halaman GAS — modul G4. Tanggal: 2026-11-28.
> Spek: `gas-build/specs/g4-pelanggan-pemasaran.md`. Kontrak UI: `SHARED-UI.md`.
> Backend: `google-apps-script/Code.gs` (tidak diubah). `src/` (tidak diubah).

## Ringkasan

| Halaman React | File GAS | Status |
|---|---|---|
| `Customers.jsx` (`/pelanggan`) | `Pelanggan.html` | **Penuh** |
| `Campaigns.jsx` (`/kampanye`) | `Kampanye.html` | **Penuh** |
| `Marketing.jsx` (`/marketing`) | `Marketing.html` | **Penuh** |
| `WebsiteBuilder.jsx` (`/website`) | `Website.html` | **Penuh** |
| `PublicStore.jsx` (`/belanja`) | `Storefront.html` | **Penuh** (dibangun ulang total) |
| `Outlets.jsx` (`/outlet`) | `Outlet.html` | **Sebagian** — outlet aktif per perangkat tidak bisa (lihat §6) |
| `ApiDocs.jsx` (`/api-lokal`) | `ApiLokal.html` | **Sebagian** — sengaja diganti dokumentasi Web App GAS (lihat §7) |
| `CMS.html` (lama) | `CMS.html` | **Redirect stub** ke `?page=website` (bukan halaman) |
| `Contracts.jsx` (`/kontrak`) | — | **Tidak dibuat** — Kontrak Pegawai = modul HR, bukan modul ini (G4 §2) |

Semua halaman admin mengikuti `SHARED-UI.md` persis: CSS `Style.html` disalin verbatim
ke tiap file (self-contained, tanpa templating), nav 7 grup yang sama dengan
`?page=` + token, helper `rp/esc/gas/toast` verbatim, token lewat URL (tanpa
`localStorage`/`sessionStorage`/cookie — dicek otomatis di tes), probe sesi
`gasGetSettings` saat load (gagal → `?page=login`), dan teks
"Tidak tersedia di versi GAS: …" di tiap halaman yang punya batas.

## 1. Pelanggan — Penuh

- Tambah pelanggan (nama wajib, telepon + catatan opsional), pricelist per pelanggan
  via dropdown di kartu (tersimpan saat dipilih), poin loyalitas per kartu,
  klik kartu → panel riwayat (SO / transaksi POS / invoice + poin + total belanja;
  total = Σ SO + Σ POS, invoice tidak dijumlahkan — sama seperti React).
- Riwayat memakai `gasCustomerHistory` (server sudah mencocokkan POS/invoice
  via `customerId` ATAU nama — sama seperti React).
- Pricelist default (Normal 0 / Member −5 / Grosir −10) di-seed ke sheet
  `tk_pricelists` bila sheet masih kosong (nilai sama seperti `crm.js`).
- **Tambahan GAS (sesuai perintah): field `email` di form pelanggan.**
  Alasan: form React tidak punya email, padahal segmen Email di Kampanye
  membutuhkannya. Kolom `email` sudah ada di skema sheet `pelanggan`.
  Ditulis di halaman, bukan diam-diam.
- Penyimpangan kecil yang disengaja: nama kosong menampilkan toast
  "Nama wajib diisi." (React: batal diam-diam tanpa pesan).
- Sama seperti React: tidak ada pencarian/filter/sortir, tidak ada cek duplikat.

## 2. Kampanye — Penuh

- Template (simpan/hapus, placeholder `{nama}`/`{toko}`), bangun antrean kirim
  via `gasBuildCampaignQueue` (kampanye opsional, channel, segmen, template
  opsional atau pesan sendiri), pratinjau dengan penerima pertama, hitung
  penerima yang bisa dikirimi vs dilewati (tanpa HP untuk WA/SMS, tanpa email
  untuk Email).
- Kirim per entri: WhatsApp = link `wa.me/<62…>?text=…` (normalisasi `08xx` → `62…`,
  target `_blank`), Email = `mailto:`; klik tautan menandai `terkirim` via
  `gasCampaignMarkSent` (dengan `sentVia` yang sama seperti React).
  SMS = hanya teks "Butuh layanan pengiriman (API). Belum terhubung", tidak ada
  tombol kirim, dan server menolak `gasCampaignMarkSent` untuk SMS (dites).
- "Tandai gagal" untuk entri `antrean` (semua channel).
- Tracking klik: tabel kampanye → kode (ID kampanye) → jumlah klik dari
  `tk_campaign_clicks`; kunjungan toko `?ref=` dicatat Storefront.
- Banner batas pengiriman + catatan "terkirim = tautan dibuka, bukan konfirmasi
  sampai" dipertahankan verbatim dari React.
- **Tidak ada blast massal** — sama seperti aplikasi utama.
- Segmen `pernah_beli`/`belum_beli` dihitung di klien dengan logika yang sama
  seperti server (`customerId` + nama lowercase + digit HP, termasuk pecahan
  string `"Nama - 08xx"`), supaya pratinjau/hitungan cocok dengan antrean
  yang dibuat server.
- Catatan: bila tanpa kampanye, server menyimpan `campaignName` kosong;
  halaman menampilkan "(tanpa kampanye)" sebagai fallback (sama seperti React).

## 3. Marketing — Penuh

- 3 kartu metrik (total lead CRM, kampanye aktif X dari Y, total anggaran),
  form buat kampanye (nama + channel + anggaran), tabel kampanye + lead per
  kampanye (dihitung dari `tk_crm_leads` via `campaignId`), toggle
  Aktif ↔ Selesai.
- ID kampanye: `CAM-` + timestamp base36 (lebih aman dari `CAM-xxxx` 4 digit
  React yang bisa bentrok; sesuai temuan G4 §3).
- Sama seperti React: tidak ada ubah nama/anggaran/channel, tidak ada hapus
  kampanye. Catatan pengiriman massal dipertahankan.

## 4. Website — Penuh

- 6 kartu React (Hero, Banner promo, Produk unggulan, Pengaturan toko,
  Kurir & ongkir, SEO dasar) + satu tombol "Simpan Perubahan Website" via
  `gasSaveWebsiteSettings` (satu baris `site`), pesan sukses hilang setelah
  4 detik, preview singkat di bawah form.
- Gambar hero hanya URL tempel (ditulis di halaman); tarif kurir manual
  (bukan API kurir); banner hanya tampil bila teks terisi DAN toggle aktif;
  tarif kurir negatif dipaksa 0; nama kurir kosong batal.
- Produk unggulan dibaca dari katalog nyata (`gasGet('produk')`).

## 5. Toko Online (Storefront) — Penuh (dibangun ulang total)

File lama hanya memanggil `all()`/`doPost` tanpa CSS dan menulis transaksi
langsung (melewati logika pesanan online). Diganti total mengikuti
`PublicStore.jsx` + `gasGetPublicStore()` (publik, tanpa token):

- Hero + banner promo + Produk Unggulan (border amber) + Katalog (hanya
  `stock > 0`) + "Sering dibeli bersama" (dari `transaksi` nyata, maks 4,
  hanya `stock > 0`, tidak tampil bila belum ada riwayat cocok).
- Keranjang: tambah (qty +1, tidak boleh melebihi stok — alert
  "Stok tidak cukup!"), ubah qty +/− (min 1, maks stok), hapus item.
- Checkout: nama + nomor HP wajib; alamat wajib bila kurir; pilih
  pengiriman (Ambil di toko gratis / kurir + ongkir) dan pembayaran
  (COD / Transfer / QRIS — hanya dicatat, tanpa payment gateway).
- Kupon: validasi pratinjau di klien mengikuti aturan **server**
  `gasStoreCheckout` (ada, aktif, belum `expiresAt`, belum mencapai
  `usageLimit`/`maxUses`, potongan dibatasi subtotal); potongan final
  dihitung server. Tipe persen diterima sebagai `percent`/`persen`/`%`.
- `gasStoreCheckout` → pesanan `Menunggu Bayar` + layar sukses (nomor
  pesanan, total, ongkir, keterangan bayar) + "Belanja Lagi".
  **Stok tidak berkurang saat checkout** (dites) — baru berkurang saat admin
  menandai Dibayar (`gasOnlineOrderPay`, modul Pesanan Online).
- Toko nonaktif → hanya kartu "Toko online sedang tidak aktif" + jam buka +
  nomor WA, tidak bisa checkout. Judul tab dari `seoTitle`.
- Tracking klik: kunjungan `?ref=<kode>` dicatat via `gasRecordClick`.
- Keranjang terbengkalai: draf disimpan ke `tk_abandoned_carts` via
  `gasSaveAbandonedCart` saat meninggalkan halaman (`beforeunload` +
  `pagehide`), dan dihapus server saat checkout berhasil (`draftId`).
  **Penyimpangan dari React yang dipaksakan SHARED-UI:** tanpa
  `sessionStorage`, draf ber-ID per pemuatan halaman (bukan per sesi
  browser) — satu draf per pemuatan halaman. Pengiriman `beforeunload`
  bersifat best-effort (lihat "Yang tidak bisa dites").
- Sama seperti React: tidak ada pencarian / filter kategori / sortir /
  pagination, tidak ada gambar produk, tanpa login.

## 6. Outlet — Sebagian

- Penuh: tambah/hapus outlet (konfirmasi hapus; outlet aktif yang dihapus
  mengosongkan outlet aktif), "Jadikan aktif", mata uang IDR/USD/SGD,
  kurs manual (default USD 16000, SGD 12000; nilai ≤ 0 / bukan angka
  diabaikan), contoh konversi `formatMoney(100000, currency)` per kartu,
  outlet pertama otomatis aktif bila belum ada yang aktif.
- **Tidak dibuat: outlet aktif per perangkat.** Di React outlet aktif
  "hanya berlaku di perangkat ini". Di GAS data tersimpan di Sheet yang
  sama untuk semua pengguna, jadi outlet aktif bersifat **global**
  (`settings.activeOutletId` via `gasSetSetting`). Ditulis eksplisit di
  kotak peringatan halaman — bukan diam-diam. Tidak ada jalan keluar
  tanpa identitas pengguna (deployment "Anyone" tidak punya itu).
- Field `warehouse` tetap teks bebas, tidak divalidasi terhadap daftar
  gudang nyata (sama seperti React).

## 7. API Lokal — Sebagian (sengaja, sesuai spek G4 §8)

Halaman ini **tidak** dibuat ulang sebagai dokumentasi `window.TokoKitaAPI`
— API lokal itu bukan API server dan tidak ada di GAS. Sebagai gantinya
halaman mendokumentasikan Web App GAS itu sendiri:

- Endpoint HTTP `doGet`/`doPost`: `?action=ping` (`{ok, app, time}`),
  `?action=all`, `?action=<nama-sheet>`, `POST {table, row}` (append),
  `POST {action:'replace', table, rows}`, `?page=<slug>`; format respons
  `{ok:true,…}` / `{ok:false, error}`; sheet sensitif tidak pernah keluar.
- Contoh kode `google.script.run` (pengganti contoh konsol `TokoKitaAPI`).
- 6 kartu fungsi yang bisa dijalankan langsung (hasil JSON di bawahnya),
  dipetakan ke fungsi GAS:
  - `getProducts()` → `gasApiGetProducts`
  - `getTransactions(limit)` → `gasGet('transaksi')`, limit diterapkan
    di klien setelah diurutkan terbaru dulu
  - `getCustomers()` → `gasGet('pelanggan')` (ikut terbaca `email` +
    `pricelistId`)
  - `getStock()` → dihitung di klien dari `gasApiGetProducts`
    (menipis = `stock ≤ minStock`, default min 5)
  - `createSale({productId, qty, method})` → `gasApiCreateSale`
    (metode dipetakan Tunai→cash, QRIS→qris, Transfer→transfer,
    Debit→debit; memakai sesi kasir terbuka atau sesi darurat)
  - `getReports(period)` → `gasApiGetReports` (`day`/`week`)
- Perbedaan keamanan yang ditulis di halaman: fungsi `gasApi*` **butuh
  login** (token sesi argumen pertama), berbeda dari React yang bisa
  dipanggil siapa pun dari DevTools tanpa auth.
- Tidak tersedia: `window.TokoKitaAPI` tanpa login; pemanggilan API
  tanpa token sesi.

## 8. CMS — Redirect stub

`CMS.html` diganti total menjadi stub: brand + teks "Membuka…" +
`<meta http-equiv="refresh" content="0;url=?page=website">` + skrip yang
mengalihkan langsung dengan token bila ada (`?page=website&token=…`)
dan tautan fallback. File tidak dihapus (masih dipetakan di `PAGE_MAP`).

## Tes yang dilakukan (tanpa deployment)

1. **Ekstrak JS inline tiap file → `node --check`: 8/8 lolos.**
2. **Struktur HTML (python `html.parser`, tag berpasangan): 8/8 lolos.**
3. **Larangan SHARED-UI:** tidak ada `localStorage`/`sessionStorage`/cookie
   dan tidak ada placeholder `@@SHARED` tersisa di 8 file (dicek otomatis;
   dua kemunculan kata "localStorage"/"sessionStorage" awalnya hanya ada
   di teks penjelasan — sudah diubah redaksinya agar bersih).
4. **Semua fungsi `gas*` yang dipanggil halaman ada di `Code.gs`**
   (dicek otomatis terhadap definisi `function gas…(`): 26 pemanggilan,
   0 hilang.
5. **Mock `google.script.run` (server mock meniru Code.gs) — 33 assert lolos:**
   - Storefront: judul tab dari `seoTitle`; klik `?ref=CAM-TEST` tercatat;
     katalog hanya `stock > 0`; unggulan tampil; keranjang 3 item subtotal
     68000; kupon `HEMAT10` potongan 6800; qty mentok di stok 5 + alert;
     checkout → pesanan `ONL-20261128-001` status `Menunggu Bayar`
     total 136000 (140000−14000+10000), `usedCount` kupon naik,
     **stok tetap 10/5 (tidak berkurang)**, layar sukses tampil;
     draf keranjang terbengkalai tersimpan.
   - Kampanye: auth probe lolos; klik 2 tercatat; template tersimpan;
     antrean WA segmen semua = 2 (Budi + Joko; Siti tanpa HP dilewati);
     pesan mentah tersimpan; pratinjau render `{nama}`/`{toko}`;
     `markSent` via wa.me + `markFailed`; antrean Email = 2
     (Budi + Siti; Joko tanpa email dilewati); antrean SMS = 2 dan
     **tetap `antrean` karena server menolak `markSent` SMS**;
     segmen `pernah_beli` WA = 1 (Budi).
6. **Smoke test 5 halaman admin lain (mock yang sama) — 30 assert lolos:**
   Pelanggan (kartu + poin 120 + tambah pelanggan ber-email + riwayat
   total 68000), Marketing (metrik + tambah kampanye + toggle Selesai),
   Website (isi form + simpan hero baru + tambah kurir), Outlet
   (tampil + kurs + tambah outlet + ubah kurs USD 17000/SGD 13000),
   ApiLokal (6 kartu + `getProducts`/`getStock`/`getReports` jalan),
   CMS (meta refresh + token dipertahankan).
   Dua ekspektasi tes awal yang salah sudah diperbaiki (bukan bug halaman):
   outlet baru memang jadi aktif bila belum ada yang aktif (sama seperti
   React); hasil ApiLokal dirender di dalam `#fn-list`.

## Yang TIDAK bisa dites tanpa deployment GAS sungguhan

- Perilaku nyata `HtmlService` (file HTML dilayani, `<base target="_top">`,
  meta refresh CMS, judul tab dari `seoTitle` di browser sungguhan).
- `google.script.run` asli: latensi, kegagalan jaringan, dan apakah
  `beforeunload`/`pagehide` sempat mengirim draf keranjang terbengkalai
  sebelum halaman ditutup (di browser nyata pengiriman ini tidak dijamin).
- Login sungguhan + probe `gasGetSettings` dengan token asli (12 jam,
  throttle 5 gagal → kunci 5 menit) dan peran admin/pegawai.
- Penomoran server `ONL-YYYYMMDD-NNN` dari sheet `counters` + `LockService`
  (mock memakai nomor tetap); perilaku bersamaan (dua checkout bersamaan).
- `gasGet('produk')` di Website dan `gasGet('transaksi')`/`gasGet('tk_coupons')`
  di Storefront yang dipanggil tanpa token dari halaman publik — sesuai
  `Code.gs` (fungsi generik tanpa `requireAuth_`), tapi belum dibuktikan
  terhadap deployment yang sudah membatasi akses.
- Sinkronisasi ujung-ke-ujung dengan aplikasi React (`gas-adapter.js`):
  mis. pelanggan ber-email yang dibuat di GAS lalu tersinkron ke React,
  dan kupon yang dibuat di POS lalu dipakai di Storefront.
- Tampilan visual (tema dark + oranye, nav 7 grup di layar kecil,
  pratinjau hero Website) — belum dicek di browser.

## Catatan untuk modul lain / tindak lanjut

- `gasStoreCheckout` server hanya memeriksa `expiresAt` kupon (tidak ada
  pemeriksaan `validFrom`) — pratinjau Storefront mengikuti server, bukan
  pemeriksaan `validFrom` React. Bila `validFrom` ingin ditegakkan, itu
  perubahan `Code.gs` (di luar modul ini).
- `gasBuildCampaignQueue` menyimpan `campaignName` kosong bila tanpa
  kampanye; halaman sudah menampilkan fallback "(tanpa kampanye)".
- Tipe kupon: POS React memakai `percent`/`fixed` dan server memeriksa
  `percent` — konsisten; pratinjau Storefront menerima
  `percent`/`persen`/`%` sebagai persen.
- Bila suatu hari Web App memakai deployment terbatas (bukan "Anyone"),
  `gasGet` publik di Storefront dan `gasGetWebsiteSettings` di
  Kampanye/Website tetap bisa dipanggil halaman publik karena
  `google.script.run` berjalan dalam konteks deployment — perlu dites
  ulang saat itu.
