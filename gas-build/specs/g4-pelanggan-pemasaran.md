# G4 — Pelanggan, Pemasaran & Toko Online (Spesifikasi GAS)

> Inventarisasi baca-saja dari project utama Toko-Kita (React SPA, data localStorage).
> Sumber: `src/pages/{Customers,Contracts,Campaigns,Marketing,WebsiteBuilder,PublicStore,Outlets,ApiDocs}.jsx`
> dan `src/lib/{store,crm,marketing,websiteSettings,erpModulesStore,extraModules,hr,currency,api,pos}.js`.
> Rute (dari `src/App.jsx`): `/pelanggan`, `/kontrak`, `/kampanye`, `/marketing`,
> `/website`, `/belanja` (toko online publik), `/outlet`, `/api-lokal`.
> Tanggal inventarisasi: 2026-11-28. Tidak ada file `src/` atau `google-apps-script/` yang diubah.

## Peta data (ringkas)

| Key penyimpanan | Isi | Dipakai halaman |
|---|---|---|
| `db.customers` (di `toko_kita_db_v1`) | Pelanggan | Pelanggan, Kampanye |
| `tk_pricelists` | Daftar harga (Retail/Member/Grosir) | Pelanggan |
| `tk_loyalty` | Poin loyalitas per pelanggan (milik pekerja POS, di sini baca saja) | Pelanggan |
| `tk_sales_orders` (`tk_quotations`, `tk_deliveries`) | SO / quotation / delivery | Pelanggan (riwayat) |
| `db.txs`, `db.invoices` | Transaksi POS, invoice | Pelanggan (riwayat), Toko Online (cross-sell) |
| `tk_crm_leads` | Lead CRM | Pemasaran (hitung lead) |
| `tk_marketing` | Kampanye | Pemasaran, Kampanye |
| `tk_campaign_templates`, `tk_campaign_queue`, `tk_campaign_clicks` | Template, antrean kirim, klik `?ref=` | Kampanye |
| `tk_website_settings` (legacy: `tk_website`) | Pengaturan toko online | Website, Toko Online |
| `tk_online_orders`, `tk_abandoned_carts` | Pesanan online, keranjang terbengkalai | Toko Online |
| `tk_coupons` (milik pekerja POS, di sini baca saja) | Kupon | Toko Online |
| `tk_contracts` | Kontrak pegawai | Kontrak |
| `tk_outlets`, `db.settings.activeOutletId`, `tk_currency_rates` | Outlet, outlet aktif, kurs | Outlet |
| — (tidak ada) | API lokal = fungsi JS di atas localStorage, tanpa key sendiri | API Lokal |

Catatan arsitektur: `erpModulesStore.getStore/setStore(key)` membaca/menulis field
`db[key]` di dalam objek DB utama (`toko_kita_db_v1`), bukan key localStorage terpisah
(migrasi sekali jalan dari key `tk_*` lama). Di GAS padanannya: satu Sheet per key/tabel.

---

## 1. Pelanggan — `/pelanggan` (`Customers.jsx`)

### Tujuan
Master pelanggan + kartu pelanggan: tambah pelanggan, atur pricelist per pelanggan,
lihat poin loyalitas dan riwayat pembelian (SO + transaksi POS + invoice).

### Data & field penting
- **Pelanggan** (`db.customers`): `id` (`c` + timestamp), `name`, `phone`, `note`,
  `pricelistId`. Seed: 3 pelanggan contoh (Budi Santoso, PT Maju Jaya, Toko Sinar).
  **Tidak ada field `email` di form/seed** — tapi `marketing.js` membaca `c.email`
  (selalu kosong dari halaman ini); email pelanggan hanya bisa terisi dari sumber lain.
- **Pricelist** (`tk_pricelists`, via `crm.js getPricelists()`): `id`, `name`,
  `adjustment` (% terhadap harga jual; 0 = normal, negatif = lebih murah).
  Default bila kosong: Harga Normal (0), Member (−5), Grosir (−10).
  Harga efektif: `effPrice(produk) × (1 + adjustment/100)`, dibulatkan, min 0.
- **Loyalitas** (`tk_loyalty`, baca saja — ditulis pekerja POS): bentuk defensif,
  map `{ customerId: { points } }` atau `{ customerId: angka }` atau array
  `[{ customerId, points }]`; `getLoyaltyPoints(customerId)` → angka (0 bila tidak ada).
  Halaman ini **tidak menambah/menukar poin** — hanya menampilkan.
- **Riwayat (baca saja, gabungan 3 sumber)**:
  - SO: `tk_sales_orders` filter `customerId` — `number`, `date`, `status`,
    `lines[] { name, qty }`, `total`.
  - Transaksi POS: `db.txs` filter `customerId` ATAU `customer === nama` —
    `date`, `items[] { name, qty }`, `total`.
  - Invoice: `db.invoices` filter `customerId` ATAU `customer === nama` —
    `number/id`, `status`, `total`, `paidAmount`, sisa tagih = `total − paidAmount`.
  - Total belanja tercatat = Σ SO + Σ POS (invoice TIDAK dijumlahkan — hanya ditampilkan).

### Aksi utama
- Tambah pelanggan (form inline). Pricelist baru otomatis = pricelist pertama.
- Ubah pricelist pelanggan langsung dari kartu (dropdown per kartu, tersimpan saat dipilih).
- Klik kartu → panel riwayat pembelian (SO / POS / invoice + poin + total belanja + jumlah tiap jenis).

### Filter / pencarian
- **Tidak ada** pencarian/filter/sortir. Daftar kartu grid 3 kolom, urutan apa adanya dari DB.

### Validasi penting
- Nama wajib diisi (kosong → batal diam-diam, tanpa pesan error).
- Telepon & catatan opsional. Tidak ada validasi format telepon, tidak ada cek duplikat
  (nama/telepon sama bisa dibuat dua kali).

### Yang TIDAK BISA sama di GAS
- Tidak ada masalah besar: ini CRUD + agregasi baca saja. Perlu diperhatikan:
  pencocokan riwayat POS/invoice memakai **nama pelanggan sebagai fallback**
  (bukan hanya ID) — di GAS (Sheet) samakan logikanya atau terima risiko nama ganda.
  Poin loyalitas & pricelist default harus disepakati bentuk Sheet-nya
  (map vs baris), karena kode utama defensif terhadap 3 bentuk.

---

## 2. Kontrak — `/kontrak` (`Contracts.jsx`)

> ⚠️ **Temuan: ini Kontrak Pegawai (HR), bukan kontrak pelanggan.**
> Rute `/kontrak` tidak ada hubungannya dengan modul Pelanggan; datanya pegawai
> (`db.employees`) dan dipakai Slip Gaji sebagai sumber kebenaran gaji
> (`hr.js effectivePay()`). Dicatat di sini karena rutenya masuk kelompok tugas,
> tapi di GAS sebaiknya dipindah ke kelompok HR.

### Tujuan
Kelola kontrak kerja pegawai: jenis, masa berlaku, gaji pokok + tunjangan,
status aktif/berakhir, peringatan kontrak hampir berakhir.

### Data & field penting
- **Kontrak** (`tk_contracts`, via `src/lib/hr.js`):
  `id` (`ct_` + uid), `employeeId`, `type`, `startDate`, `endDate` (null = tanpa batas),
  `baseSalary`, `allowance` (Rp/bulan), `status` (`aktif`/`berakhir`), `createdAt`.
- **Jenis kontrak** (`CONTRACT_TYPES`): `Tetap`, `Kontrak`, `Magang`.
- **Status berakhir** dihitung juga otomatis: `status === 'berakhir'` ATAU
  `endDate < hari ini` (`isContractEnded()`).
- **Peringatan**: kontrak aktif dengan `0 ≤ sisa hari ≤ 30` (`EXPIRING_SOON_DAYS = 30`)
  tampil di banner kuning + badge "Sisa N hari" / "Berakhir hari ini".
- **Aturan gaji**: kontrak aktif adalah sumber gaji di Slip Gaji; bila tidak ada
  kontrak aktif, fallback ke `baseSalary`/`allowance` di data pegawai.

### Aksi utama
- Buat kontrak baru / ubah kontrak (form yang sama; edit mengisi ulang form).
- Akhiri kontrak (tombol "Akhiri", ubah status jadi `berakhir`; tanpa konfirmasi).
- **Satu pegawai hanya punya satu kontrak aktif**: kontrak baru otomatis mengakhiri
  kontrak aktif lama pegawai yang sama.
- Daftar diurutkan: kontrak aktif dulu, lalu berdasarkan `startDate` terbaru.

### Filter / pencarian
- Tidak ada pencarian/filter. Hanya banner kontrak hampir berakhir + sortir aktif-dulu.

### Validasi penting
- Pegawai wajib dipilih (hanya pegawai `active !== false` yang bisa dipilih).
- `startDate` wajib. `endDate` boleh kosong (khususnya kontrak Tetap tanpa batas).
- `endDate` tidak boleh sebelum `startDate`.
- Gaji pokok & tunjangan tidak boleh negatif (kosong = 0).

### Yang TIDAK BISA sama di GAS
- Tidak ada hambatan khusus: CRUD + aturan tanggal + satu-aktif-per-pegawai.
  Peringatan "hampir berakhir" dihitung dari tanggal hari ini — di GAS hitung
  saat halaman dimuat (atau kolom formula), bukan pengingat otomatis.

---

## 3. Pemasaran & Kampanye (daftar) — `/marketing` (`Marketing.jsx`)

### Tujuan
Daftar kampanye promo + metrik efektivitas: total lead CRM, jumlah kampanye aktif,
total anggaran, dan lead per kampanye.

### Data & field penting
- **Kampanye** (`tk_marketing`, via `erpModulesStore`): `id` (`CAM-` + 4 digit akhir
  timestamp — **bisa bentrok bila dua kampanye dibuat dalam milidetik yang sama**),
  `name`, `channel`, `budget` (Rp, integer), `status` (`Aktif`/`Selesai`).
  Channel: `WhatsApp`, `SMS`, `Sosial Media`, `Email`.
- **Lead** (`tk_crm_leads`, via `crm.js getLeads()`): dihitung, **bukan** diisi manual
  per kampanye. Lead yang membawa `campaignId` dihitung ke kampanyenya;
  lead tanpa `campaignId` hanya masuk total, bukan ke kampanye mana pun.
  Field lead (dari `crm.js createLead`): `id`, `name`, `phone`, `source`, `budget`,
  `note`, `stage` (`Baru/Dihubungi/Negosiasi/Menang/Kalah`), `createdAt`.
  (`campaignId` pada lead tidak diisi oleh `createLead` — hanya terbaca bila ada.)
- **Metrik**: total lead (semua lead CRM), kampanye aktif `X dari Y`, total anggaran
  = Σ `budget` semua kampanye (aktif + selesai).

### Aksi utama
- Buat kampanye (nama + channel + anggaran).
- Toggle status: `Aktif` ↔ `Selesai` ("Tandai Selesai" / "Aktifkan lagi").
- Tidak ada ubah nama/anggaran/channel dan **tidak ada hapus kampanye**.

### Filter / pencarian
- Tidak ada.

### Validasi penting
- Nama kampanye wajib (kosong → batal diam-diam). Anggaran kosong/bukan angka = 0
  (`parseInt(...) || 0`).

### Yang TIDAK BISA sama di GAS
- Pengiriman pesan TIDAK dilakukan di halaman ini — hanya catatan di bawah form:
  "Pengiriman pesan kampanye dikelola di halaman Kampanye. Pengiriman massal
  lewat SMS/email butuh layanan pengiriman (API) yang belum terhubung."
- ID kampanye `CAM-xxxx` rawan duplikat — di GAS pakai ID yang lebih aman
  (mis. timestamp penuh / nomor urut Sheet).

---

## 4. Kampanye & Pengiriman Pesan — `/kampanye` (`Campaigns.jsx`)

### Tujuan
Membuat template pesan, membangun antrean kirim ke segmen pelanggan nyata,
mengirim per penerima via WhatsApp / email, dan melacak klik tautan kampanye.

### Data & field penting
- **Template** (`tk_campaign_templates`, via `marketing.js`):
  `id` (`TPL-` + timestamp base36), `name`, `channel` (`WhatsApp`/`Email`/`SMS`),
  `body`, `createdAt`. Placeholder di body: `{nama}` → nama penerima
  (default "Pelanggan"), `{toko}` → nama toko (dari pengaturan website).
- **Antrean kirim** (`tk_campaign_queue`): satu entri **per penerima**:
  `id` (`Q-...`), `campaignId`, `campaignName`, `channel`, `recipient` (nama),
  `phone`, `email`, `message` (body mentah, belum di-render per penerima),
  `status` (`antrean`/`terkirim`/`gagal`), `sentAt`, `sentVia`, `createdAt`.
- **Segmen penerima** (`buildAudience()`, dari `db.customers` nyata):
  `semua` (semua pelanggan), `pernah_beli` (nama/nomor HP pernah muncul di
  `db.txs[].customer` — string `"Nama - 08xx"` dipecah per `-`/`–`, dicocokkan
  case-insensitive atau per digit HP), `belum_beli` (sisanya).
  Hanya field `id, name, phone, email` pelanggan yang dipakai.
- **Klik kampanye** (`tk_campaign_clicks`): `{ code, at }`, dibatasi 500 terakhir.
  Kode = ID kampanye, dibawa lewat URL toko online `?ref=<kode>`.
- **Kampanye** (`tk_marketing`) hanya dipakai sebagai dropdown pelabel antrean
  (boleh "(tanpa kampanye)"); nama toko dari `tk_website_settings.storeName`.

### Aksi utama
1. Simpan template (nama + channel + isi) / hapus template (tanpa konfirmasi).
2. Buat antrean kirim: pilih kampanye (opsional) → channel → segmen → template
   (opsional, bila dipilih maka pesan custom dikosongkan) atau tulis pesan sendiri
   → pratinjau dengan penerima pertama → "Buat antrean kirim (N penerima)".
   Penerima yang **tidak bisa dikirimi** (tanpa HP untuk WA/SMS, tanpa email
   untuk Email) dilewati dan dihitung di pemberitahuan.
3. Kirim per entri antrean:
   - WhatsApp: tombol "Buka WhatsApp" → link `https://wa.me/<62...>?text=<pesan>`
     (nomor dinormalisasi: `08xx` → `62...`, non-digit dibuang). Status jadi
     `terkirim`, `sentVia = "wa.me (WhatsApp dibuka)"`.
   - Email: tombol "Buka Email" → `mailto:<email>?subject=<nama kampanye>&body=<pesan>`.
     Status jadi `terkirim`, `sentVia = "mailto: (aplikasi email dibuka)"`.
   - SMS: **tidak ada tombol kirim** — hanya teks "Butuh layanan pengiriman (API).
     Belum terhubung". Entri SMS tidak pernah bisa ditandai terkirim.
   - "Tandai gagal" (semua channel, hanya saat status `antrean`).
4. Tracking klik: tabel kampanye → kode (`id` kampanye) → jumlah klik tercatat.

### Filter / pencarian
- Tidak ada pencarian pada antrean/template. Filter yang ada hanya segmen penerima
  (3 pilihan) + channel (3 pilihan).

### Validasi penting
- Template: nama & isi wajib (pesan error bila kosong).
- Buat antrean: pesan tidak boleh kosong; bila 0 penerima yang bisa dikirimi,
  antrean tidak dibuat + pesan error per channel.
- **Status "terkirim" = tautan wa.me/mailto: sudah dibuka. Bukan konfirmasi pesan
  sampai/dibaca** — ditulis eksplisit di banner kuning halaman.

### Yang TIDAK BISA sama di GAS
- **Tidak ada pengiriman massal sungguhan** di aplikasi utama, dan GAS pun tidak
  bisa mengirim WA/SMS massal sendiri. Yang bisa dipertahankan: template +
  antrean + link `wa.me`/`mailto:` per penerima (di GAS: link yang bisa diklik
  dari Sheet/Web App, dibuka di aplikasi pengguna). SMS tetap hanya tercatat.
- `mailto:` dengan body panjang bisa gagal di beberapa klien email — sama di GAS.
- Normalisasi nomor HP `08xx → 62...` harus dipertahankan agar link wa.me valid.
- Pencocokan segmen `pernah_beli` bergantung pada format string `txs[].customer`
  (`"Nama - 08xx"`) — rapuh; di GAS lebih baik cocokkan via `customerId` bila ada.

---

## 5. Website & Online Store — `/website` (`WebsiteBuilder.jsx`)

### Tujuan
Mengatur konten toko online (CMS mini). Semua perubahan langsung dipakai halaman
`/belanja`; disimpan lewat satu form + satu tombol simpan.

### Data & field penting
- **Pengaturan website** (`tk_website_settings`, via `websiteSettings.js`;
  key lama `tk_website` dimigrasi sekali jalan bila key baru belum ada):
  - `storeName`, `contactPhone` (nomor WA toko), `openingHours` (teks bebas,
    mis. "Senin–Sabtu 08.00–21.00")
  - `heroTitle`, `heroSubtitle`, `heroImageUrl` (URL gambar, bukan upload)
  - `promoBanner` (teks), `promoBannerActive` (boolean)
  - `featuredProductIds` (array ID produk dari katalog nyata)
  - `couriers[]`: `{ id: "kurir-<timestamp>", name, cost }` — tarif ongkir manual
  - `isOnlineStoreActive` (boolean; default true)
  - `seoTitle`, `seoDescription`
- **Seed** (`erpModulesStore.seedErpModules()`): bila `tk_website` belum ada, diisi
  hero default ("Toko Kita — Grosir & Eceran", dst.) + `isOnlineStoreActive: true`.
  Perhatikan: seed menulis key lama `tk_website`, sedangkan
  `getWebsiteSettings()` membaca key baru dulu — migrasi menangani ini.
- **Produk** dibaca dari `db.products` (katalog nyata) untuk daftar pilihan unggulan.

### Aksi utama
- Edit semua field di atas dalam 6 kartu (Hero, Banner promo, Produk unggulan,
  Pengaturan toko, Kurir & ongkir, SEO dasar) → **satu tombol "Simpan Perubahan
  Website"** (seluruh objek disimpan sekaligus; pesan sukses hilang setelah 4 detik).
- Tambah/hapus kurir (nama + tarif; tarif negatif dipaksa jadi 0; nama kosong batal).
- Centang/hapus centang produk unggulan (toggle per produk; tampil jumlah terpilih).
- Preview singkat di bawah form (gambar hero + judul + subjudul + banner + kontak).

### Filter / pencarian
- Tidak ada pencarian produk unggulan (daftar produk di-scroll, maks. tinggi 64,
  semua produk tampil apa adanya).

### Validasi penting
- Praktis tidak ada validasi wajib: semua field boleh kosong. Banner hanya tampil
  bila teks terisi DAN toggle aktif. Gambar hero kosong = tidak dipakai.
- Nama kurir wajib (kosong batal); tarif kosong/bukan angka = 0, negatif → 0.

### Yang TIDAK BISA sama di GAS
- **Gambar hero hanya URL tempel, bukan upload** — di GAS tetap begitu
  (URL gambar), atau ganti dengan file Google Drive (lihat §6).
- **Ongkir tarif manual per kurir, bukan API kurir** (ditulis eksplisit di halaman).
  Di GAS sama: tarif manual di Sheet, tanpa integrasi RajaOngkir/dll.
- SEO (`seoTitle`/`seoDescription`) hanya dipakai sebagai judul tab browser toko
  online + "disimpan untuk dipakai saat dibagikan/diindeks" — tidak ada meta tag
  dinamis yang benar-benar di-inject di SPA ini. Di GAS Web App, judul tab bisa
  diatur dari `seoTitle`, deskripsi meta bisa di-inject (lebih bisa daripada SPA).

---

## 6. Toko Online (publik) — `/belanja` (`PublicStore.jsx`)

### Tujuan
Etalase publik: pengunjung melihat hero/banner/produk, masuk keranjang, checkout
menjadi pesanan online (status "Menunggu Bayar"). Tanpa login.

### Data & field penting
- **Pengaturan website** (`tk_website_settings`): dipakai untuk hero, banner,
  produk unggulan, kurir, nama/kontak/jam buka, `isOnlineStoreActive`, `seoTitle`
  (dipakai sebagai `document.title`).
- **Produk** (`db.products`): hanya yang `stock > 0` yang ditampilkan, dibagi dua:
  Produk Unggulan (ID ada di `featuredProductIds`, border amber) lalu Katalog
  (sisanya). Kartu produk: nama, harga (`price`, tanpa diskon di halaman ini),
  stok tersedia, tombol Keranjang.
- **Pesanan online** (`tk_online_orders`):
  `id` (`ONL-` + timestamp base36), `number` (`ONL-YYYYMMDD-NNN`, NNN = urutan
  jumlah pesanan + 1 — **bisa duplikat bila pesanan dihapus**), `customerName`,
  `phone`, `address`, `items[] { id, name, price, qty }`, `subtotal`, `shippingCost`,
  `discount`, `total`, `couponCode`, `courierId`, `courierName`,
  `status` (`Menunggu Bayar` saat dibuat), `paymentMethod`, `createdAt`.
- **Kupon** (`tk_coupons`, baca saja — milik pekerja POS, bentuk defensif):
  `{ code, type: 'persen'|'nominal', value, active, validFrom/startDate,
  validUntil/endDate, maxUses, usedCount }`.
- **Keranjang terbengkalai** (`tk_abandoned_carts`): `{ id, customerName, phone,
  items[] { id, name, price, qty }, subtotal, createdAt, followedUp: false,
  source: 'toko online' }`, satu draf per sesi browser (`sessionStorage`
  `tk_abandoned_draft_id`).
- **Riwayat transaksi** (`db.txs`) untuk "Sering dibeli bersama".

### Aksi utama (alur pembeli)
1. Lihat hero + banner promo (bila aktif & terisi) + produk unggulan + katalog.
2. Tambah ke keranjang (qty +1; tidak boleh melebihi `stock` — alert "Stok tidak cukup!").
   Ubah qty (+/−, min 1, maks stok), hapus item.
3. "Sering dibeli bersama": produk yang paling sering muncul dalam transaksi yang
   sama dengan isi keranjang (dari `db.txs` nyata, maks 4, hanya `stock > 0`);
   bagian ini **tidak tampil** bila belum ada riwayat yang cocok.
4. Isi data pembeli: nama, nomor WA, alamat (wajib bila dikirim kurir).
   Pilih pengiriman: "Ambil di toko (gratis)" atau kurir (ongkir ditambah ke total).
   Pilih pembayaran: `COD` / `Transfer` / `QRIS`.
5. Pakai kupon (kode, tombol "Pakai") → potongan persen dari subtotal atau nominal,
   dibatasi maks = subtotal.
6. "Buat Pesanan" → pesanan tersimpan (`Menunggu Bayar`), draf keranjang
   terbengkalai sesi itu dihapus, keranjang dikosongkan, tampil layar sukses
   (nomor pesanan, total, ongkir, keterangan bayar) + tombol "Belanja Lagi".
7. Bila toko nonaktif (`isOnlineStoreActive = false`): pengunjung hanya melihat
   kartu "Toko online sedang tidak aktif" + jam buka + nomor WA; tidak bisa checkout.
8. Tracking klik kampanye: kunjungan dengan `?ref=<kode>` dicatat via
   `recordClick(ref)` ke `tk_campaign_clicks`.

### Filter / pencarian
- **Tidak ada pencarian / filter kategori / sortir produk.** Katalog tampil semua
  (produk `stock > 0` saja). Tidak ada pagination.

### Validasi penting
- Checkout: nama & nomor HP wajib; alamat wajib bila kurir (tidak wajib bila ambil
  di toko); keranjang tidak boleh kosong.
- Kupon: tidak ditemukan / tidak aktif / belum berlaku / kedaluwarsa /
  `usedCount ≥ maxUses` / potongan ≤ 0 → pesan error spesifik, kupon tidak dipakai.
- Qty keranjang tidak boleh melebihi stok produk saat itu.
- **Stok TIDAK berkurang saat checkout** — baru berkurang setelah admin menandai
  pesanan Dibayar (di halaman Pesanan Online, di luar kelompok ini).
- **Pembayaran hanya dicatat, tidak ada payment gateway otomatis** (Transfer/QRIS
  menunggu konfirmasi admin).

### Yang TIDAK BISA sama di GAS
- **Tidak ada upload gambar produk** di aplikasi utama (produk hanya nama/harga/stok;
  hero hanya URL). Di GAS, bila mau ada gambar produk: simpan sebagai file
  Google Drive + simpan URL/ID Drive di Sheet produk, atau tetap tanpa gambar.
- **Keranjang terbengkalai** memakai `beforeunload` + `sessionStorage` (per sesi
  browser) — di GAS Web App bisa ditiru dengan `beforeunload` yang sama (data ke
  Sheet via `google.script.run`), tapi "satu draf per sesi" perlu ID sesi sendiri
  karena tidak ada `sessionStorage` yang andal lintas pemuatan Web App.
- **Toko publik di GAS = Web App yang di-deploy "Anyone"** — tanpa login, dan
  `doGet` harus membedakan mode admin vs publik; `?ref=` tetap bisa dipakai.
- Tanpa login berarti tanpa proteksi spam pesanan: di GAS pertimbangkan CAPTCHA
  sederhana / batasan (di aplikasi utama juga tidak ada).
- Nomor pesanan `ONL-YYYYMMDD-NNN` dari hitungan jumlah baris — di GAS pakai
  nomor urut yang tidak bisa duplikat bila ada baris yang dihapus
  (mis. counter di Sheet terpisah).

---

## 7. Outlet & Mata Uang — `/outlet` (`Outlets.jsx`)

### Tujuan
Kelola cabang/outlet toko + mata uang tampilan + kurs manual. Outlet aktif
menentukan konteks perangkat ini.

### Data & field penting
- **Outlet** (`tk_outlets`, via `extraModules.js` — `EXTRA_MODULE_KEYS.outlets`):
  `id` (otomatis, prefix `out`), `name`, `address`, `phone`, `currency`
  (default `IDR`), `warehouse` (nama gudang default, teks bebas).
- **Outlet aktif**: `db.settings.activeOutletId`. Bila belum ada outlet aktif,
  outlet pertama yang dibuat otomatis jadi aktif.
- **Mata uang** (`src/lib/currency.js`): hanya 3 — `IDR` (Rupiah), `USD` (Dolar AS),
  `SGD` (Dolar Singapura). **Semua jumlah di database tetap disimpan dalam Rupiah**;
  mata uang lain hanya untuk tampilan (`formatMoney()`).
- **Kurs** (`tk_currency_rates`): `{ USD: <Rp per 1 USD>, SGD: <Rp per 1 SGD> }`,
  default USD 16000, SGD 12000. **Bukan kurs pasar real-time** — diubah manual
  oleh admin. Hanya mata uang non-IDR yang disimpan; nilai harus > 0.

### Aksi utama
- Tambah outlet (nama wajib; alamat/telepon/gudang opsional; mata uang default
  dari dropdown) / hapus outlet (dengan `window.confirm`; bila yang dihapus
  adalah outlet aktif, outlet aktif dikosongkan).
- "Jadikan aktif" per outlet (tombol di kartu outlet non-aktif).
- Ubah kurs (form edit: "Rp per 1 USD/SGD", simpan/batal; nilai tidak valid
  dilewati `setRates()`).

### Filter / pencarian
- Tidak ada.

### Validasi penting
- Nama outlet wajib (kosong → batal diam-diam). Kurs harus angka > 0
  (nilai ≤ 0 / bukan angka diabaikan saat simpan).

### Yang TIDAK BISA sama di GAS
- **Outlet aktif "hanya berlaku di perangkat ini, bukan sinkronisasi antar
  perangkat atau server"** (ditulis eksplisit di halaman). Di GAS justru
  sebaliknya: data tersimpan di Sheet yang sama untuk semua pengguna —
  konsep "outlet aktif per perangkat" **tidak bisa dipertahankan apa adanya**.
  Perlu keputusan: outlet aktif per pengguna (simpan di `PropertiesService`
  per user — tapi Web App "Anyone" tidak punya identitas pengguna) atau
  outlet aktif global / dipilih per sesi (parameter URL).
- Kurs manual tetap bisa (Sheet + form edit). Konversi tampilan IDR→USD/SGD
  tetap bisa dihitung di server GAS.
- Field `warehouse` hanya teks bebas — tidak ada validasi terhadap daftar gudang
  nyata (modul multi-gudang ada di halaman lain, tidak terhubung di sini).

---

## 8. API Lokal — `/api-lokal` (`ApiDocs.jsx`)

### Tujuan
Dokumentasi + konsol uji untuk antarmuka baca/tulis data toko dari kode
JavaScript (`window.TokoKitaAPI`, `src/lib/api.js`).

### Data & fungsi (6 fungsi)
| Fungsi | Deskripsi | Parameter |
|---|---|---|
| `getProducts()` | Daftar produk: `id, name, emoji, price, discount, effPrice, stock, minStock` | — |
| `getTransactions(limit?)` | Transaksi penjualan, terbaru dulu | `limit` (angka, default 50) |
| `getCustomers()` | Pelanggan: `id, name, phone, note` | — |
| `getStock()` | `totalProduk, totalStok`, produk menipis (`stock ≤ minStock`, default min 5), daftar produk + stok | — |
| `createSale({ items, method })` | Buat penjualan: kurangi stok, simpan transaksi, kembalikan struk `{ ok, tx }` atau `{ ok: false, error }` | `productId`, `qty`, `method` (`Tunai/QRIS/Transfer/Debit`, default Tunai) |
| `getReports(period)` | Laporan ringkas dari transaksi & pengeluaran nyata | `period`: `day` (hari ini) / `week` (minggu berjalan) |

Halaman ini: kartu peringatan + contoh kode konsol + tiap fungsi punya kartu
dengan input parameter, tombol "Jalankan", dan hasil JSON (sukses/error) di bawahnya.
`createSale` mengembalikan galat bila produk tidak ditemukan atau stok kurang;
`qty` dipaksa ≥ 1 (bilangan bulat).

### Filter / pencarian
- Hanya parameter tiap fungsi (`limit`, `productId`, `qty`, `method`, `period`).
  Tidak ada filter tanggal bebas.

### Validasi penting
- `createSale`: `items` kosong → galat; produk tidak ada → galat;
  stok kurang → galat (tidak ada penjualan sebagian).
- `getReports`: period selain `week` dianggap `day`.

### Yang TIDAK BISA sama di GAS
- **API lokal ini BUKAN API server dan tidak ada di GAS** — ditulis eksplisit di
  halaman: "Tidak ada endpoint HTTP, tidak ada server, dan tidak ada
  sinkronisasi antar perangkat. Tidak ada autentikasi server: siapa pun yang
  membuka browser ini bisa memanggil `window.TokoKitaAPI` dari konsol DevTools."
- Padanan GAS yang benar: **fungsi server `google.script.run` / Web App
  `doGet/doPost`** — yang justru *lebih* dari API lokal (bisa diakses lintas
  perangkat, dengan autentikasi Google bila deployment-nya dibatasi).
  Jadi halaman ini di GAS tidak dibuat ulang sebagai dokumentasi API lokal,
  melainkan diganti spesifikasi endpoint Web App (perlu diputuskan: endpoint
  publik vs butuh login, dan format respons JSON yang sama dengan 6 fungsi ini).
- `getReports('day'/'week')` bergantung pada `report.js summarize()` — di GAS
  perlu ditulis ulang dari transaksi & pengeluaran di Sheet.

---

## Temuan lintas halaman (untuk perancang GAS)

1. **Kontrak di kelompok ini sebenarnya HR, bukan pelanggan** (§2). Jangan
   membangun "kontrak pelanggan" dari halaman ini.
2. **Dua halaman kampanye yang tumpang tindih**: `/marketing` mengelola daftar
   kampanye (`tk_marketing`), `/kampanye` mengelola template + antrean + klik
   dan hanya *membaca* `tk_marketing` sebagai label. Satu Sheet kampanye dipakai
   berdua; jangan buat dua tabel kampanye.
3. **Pengiriman pesan jujur-jujuran**: WA = link `wa.me` per penerima,
   Email = `mailto:` per penerima, SMS = hanya tercatat. Tidak ada pengiriman
   massal di aplikasi utama — GAS harus meniru batas yang sama, bukan
   menjanjikan blast WA/SMS.
4. **Pelanggan tanpa email**: form pelanggan tidak punya field email, tapi
   segmen Email di Kampanye membutuhkannya — di GAS putuskan apakah tambah
   field `email` ke pelanggan (disarankan) atau terima segmen Email selalu kosong.
5. **Toko online tanpa pencarian & tanpa gambar produk**; stok tidak berkurang
   saat checkout; pembayaran hanya dicatat. Semua ini perilaku yang disengaja
   di aplikasi utama — pertahankan, jangan "diperbaiki" diam-diam.
6. **ID rawan duplikat**: `CAM-xxxx` (4 digit timestamp) dan nomor pesanan
   `ONL-YYYYMMDD-NNN` (dari hitungan baris). Di GAS pakai counter/ID yang aman.
7. **Outlet aktif per perangkat tidak bisa dibawa ke GAS** (§7) — butuh keputusan
   desain sebelum membangun.
8. **Seed & migrasi key website**: `tk_website` (lama) vs `tk_website_settings`
   (baru). Di GAS cukup satu tabel pengaturan website, tanpa warisan migrasi.
