# Data Layer — Toko Kita

> **Status dokumen:** data layer ini **sudah diimplementasikan dan dites**
> (2026-11-28): `src/lib/db.js`, `src/lib/adapters/supabase.js`,
> `src/lib/adapters/mysql.js`, `supabase/schema.sql`, `server/`, dan kartu
> "Backend Data" di Pengaturan semuanya ada. Yang sudah dites: `npx vite build`
> bersih, smoke browser 56 route + 3 alur utama (kasir, invoice, PO) dengan
> backend Lokal, dan pull/push/merge kedua adapter melawan **mock server
> lokal** (mock HTTP kontrak MySQL + mock REST PostgREST). Yang **belum**
> dites: project Supabase asli, server MySQL asli, dan RLS — butuh project +
> kredensial milik pengguna (lihat §7).

## 1. Arsitektur local-first

Prinsipnya satu kalimat: **aplikasi tetap jalan penuh tanpa internet, dan
backend jarak jauh hanya tempat sinkron di latar belakang.**

| Lapisan | Peran |
|---|---|
| `localStorage` (`toko_kita_db_v1`) | Cache sekaligus **sumber kebenaran lokal**. Semua baca/tulis aplikasi lewat sini. |
| `loadDB()` / `saveDB()` (`src/lib/store.js`) | Tetap **sinkron** (tanpa `await`, tanpa jaringan). Tidak ada halaman yang menunggu network saat buka atau simpan. |
| `src/lib/db.js` (adapter sinkron) | Membungkus `saveDB()`/`loadDB()`: tiap simpan dijadwalkan dorong ke backend (debounce), tiap start aplikasi menarik data dari backend. |
| Backend jarak jauh (Supabase / MySQL) | Cermin data antar perangkat. Bukan database utama aplikasi. |

Alurnya:

1. **Buka aplikasi** — `loadDB()` membaca `localStorage` seperti biasa,
   aplikasi langsung bisa dipakai. Di latar belakang, `db.js` menarik data
   dari backend lalu menggabungkannya ke data lokal (lihat §5).
2. **Simpan (kasir, tambah produk, dsb.)** — `saveDB()` menulis ke
   `localStorage` dan selesai. Dorong ke backend **tidak** menghambat simpan:
   push dijadwalkan (debounce) beberapa saat setelah simpan terakhir.
3. **Interval** — selama aplikasi terbuka, pull otomatis tiap **5 menit**.
4. **Manual** — tombol **Sinkron Sekarang** di Pengaturan memaksa
   pull + push saat itu juga.
5. **Offline / backend mati** — aplikasi tetap jalan normal dengan data
   lokal. Sinkron gagal dicatat di status sinkron (bukan disembunyikan) dan
   dicoba lagi pada jadwal berikutnya. Tidak ada data lokal yang hilang
   gara-gara sinkron gagal.

Konsekuensi yang disengaja: kalau dua perangkat mengubah data yang sama
sebelum sempat sinkron, salah satu perubahan akan kalah (lihat §5). Ini
bukan bug yang terlewat — ini batas desain (§7).

## 2. Memilih backend

Ada tiga pilihan backend. Semuanya menyimpan **isi DB yang sama** (satu objek
DB utuh), hanya tempatnya yang berbeda.

| Backend | Nilai | Cocok untuk | Yang dibutuhkan |
|---|---|---|---|
| **Lokal** (bawaan) | `local` | Satu perangkat, tanpa setup apa pun | Tidak ada |
| **Supabase otomatis** | `cloud` | Multi-perangkat, tanpa mengelola server sendiri | Env server Vercel `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` (SQL skema) |
| **Turso otomatis** | `turso` | Alternatif Supabase, SQLite cloud | Env server Vercel `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN`; tabel kv dibuat otomatis |
| **Firebase otomatis** | `firebase` | Alternatif Supabase, Cloud Firestore | Env server Vercel `FIREBASE_PROJECT_ID` + `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY` (service account); Firestore Rules deny-all; koleksi dibuat otomatis |
| **MySQL** | `mysql` | Data di server/MySQL sendiri | Server tipis `server/` (env `SESSION_SECRET` + kredensial MySQL hanya di server) + URL API di Pengaturan |

### 2.1 Lewat Pengaturan (cara utama)

Buka **Pengaturan → Backend data**, lalu:

1. Pilih backend: **Lokal**, **Supabase**, **Turso**, **Firebase**, atau **MySQL**.
2. Pasang kunci di server saja (Supabase/Turso/Firebase: Environment Variables
   Vercel tanpa `VITE_`; MySQL: env server sendiri), lalu di Pengaturan
   pilih backend-nya (MySQL: isi URL API saja). Tidak ada kolom kunci
   di browser.
3. Tekan **Uji Koneksi** untuk memastikan backend bisa dihubungi sebelum
   dipakai.
4. Tekan **Sinkron Sekarang** untuk pull + push pertama.
5. Status sinkron terakhir (waktu + berhasil/gagal + pesan error) tampil di
   halaman yang sama.

Pilihan backend + kredensial tersimpan di `localStorage` dengan key
`tk_db_backend` — **bukan** di dalam `db.settings`, supaya ganti backend
tidak ikut tersinkron sebagai data toko. Mengganti backend tidak menghapus
data lokal: data lokal tetap ada, dan sinkron berikutnya menggabungkannya
dengan isi backend baru.

### 2.2 Lewat env var `VITE_DB_ADAPTER`

Env var ini hanya menentukan **backend awal** saat aplikasi pertama kali
dibuka di perangkat yang belum pernah memilih backend:

```bash
VITE_DB_ADAPTER=local      # bawaan; boleh dikosongkan
VITE_DB_ADAPTER=supabase
VITE_DB_ADAPTER=mysql
```

Nilai tidak valid dianggap `local`. Setelah pengguna memilih backend di
Pengaturan, pilihan di Pengaturan yang menang — env tidak lagi berpengaruh
di perangkat itu. Env var Vite **dibekukan saat build**: mengganti env
berarti build ulang + deploy ulang (lihat `docs` Deploy di README).

## 3. Environment variables

| Variabel | Dipakai saat | Wajib? |
|---|---|---|
| `VITE_DB_ADAPTER` | Backend awal (lihat §2.2). Nilai: `local` / `supabase` / `mysql`. | Tidak (default `local`) |
| `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` | Proxy server `api/cloud.js` (env Vercel, tanpa `VITE_`) | Backend Supabase otomatis |
| `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` | Proxy server `api/turso.js` (env Vercel, tanpa `VITE_`) | Backend Turso otomatis |
| `FIREBASE_PROJECT_ID` + `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY` | Proxy server `api/firebase.js` (env Vercel, tanpa `VITE_`) | Backend Firebase otomatis |
| `VITE_MYSQL_API_URL` | URL server tipis MySQL, mis. `https://api.tokomu.id` | Hanya kalau backend awal MySQL |

Contoh `.env` (salin dari `.env.example` lalu isi):

```bash
VITE_DB_ADAPTER=supabase
SUPABASE_URL=https://xyzcompany.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<service-role-dari-dashboard>
# atau Turso:
TURSO_DATABASE_URL=libsql://toko-kita-xyz.turso.io
TURSO_AUTH_TOKEN=<token-dari-turso-db-tokens-create>
```

### Env hanya DEFAULT — Pengaturan menimpa env

Ini aturan yang paling sering disalahpahami, jadi ditegaskan:

- **Env var hanya nilai awal.** Begitu aplikasi dibuka, `lib/db.js` membaca
  config dari `localStorage` (`tk_db_backend`) dulu; env hanya dipakai kalau
  config itu belum ada.
- **Kredensial yang diisi di Pengaturan menimpa env.** Kalau env berisi
  env server menunjuk project A, yang dipakai adalah
  B — tanpa rebuild, tanpa redeploy.
- **Env tidak pernah dibaca ulang saat aplikasi jalan.** Env Vite disisipkan
  ke dalam bundle JavaScript saat `vite build`. Mengganti env di dashboard
  Vercel baru berlaku setelah deploy ulang.
- Praktik yang disarankan: isi env untuk **backend awal** saja (supaya
  perangkat baru langsung tersinkron), dan biarkan tiap perangkat mengatur
  kredensialnya sendiri dari Pengaturan bila perlu.

## 4. Skema backend

Kedua backend jarak jauh memakai pola yang sama: **satu tabel key-value**
yang menyimpan seluruh isi DB sebagai satu nilai JSON. Tidak ada satu tabel
per entitas (produk, transaksi, dsb.) — seluruh objek DB yang sama dengan
yang ada di `localStorage` disimpan utuh dalam satu baris.

### 4.1 Supabase — tabel `toko_kita_kv`

| Kolom | Tipe | Keterangan |
|---|---|---|
| `key` | `text` (primary key) | Kunci baris. Seluruh DB toko disimpan di satu baris, mis. key `toko_kita_db_v1`. |
| `value` | `jsonb` | Seluruh isi objek DB (produk, transaksi, pelanggan, settings, dst.). |
| `updated_at` | `timestamptz` | Waktu terakhir baris ditulis. Dicatat server, bukan sumber konflik (lihat §5). |

Skema lengkap beserta aturan RLS ada di `supabase/schema.sql`. Yang wajib
ada di file itu:

- `CREATE TABLE toko_kita_kv (...)` sesuai tabel di atas.
- `ALTER TABLE toko_kita_kv ENABLE ROW LEVEL SECURITY;` — RLS **wajib
  aktif**. Tanpa RLS, anon key bisa membaca/menulis tabel apa pun yang
  diizinkan role `anon`.
- SQL skema (`supabase/schema.sql`): RLS deny-all + grant dicabut,
  sehingga anon/authenticated tidak bisa menyentuh tabel langsung.
  Satu-satunya jalan adalah proxy server `api/cloud.js` dengan
  `SUPABASE_SERVICE_ROLE_KEY` di env Vercel.

> Adapter manual lama (`src/lib/adapters/supabase.js`, kunci di browser)
> **sudah dihapus** 2026-12-20; browser memakai adapter proxy
> `src/lib/adapters/cloud.js` (Supabase) / `turso.js` (Turso). Log audit
> tersimpan lokal di key `tk_audit_log` dan tidak ikut sinkron (§7).

### 4.1b Turso — tabel `toko_kita_kv` (SQLite/libSQL)

Sama bentuknya: `key TEXT PRIMARY KEY`, `value TEXT` (JSON utuh),
`updated_at TEXT`. Dibuat otomatis oleh proxy `api/turso.js`
(`CREATE TABLE IF NOT EXISTS`) saat pertama dipakai — tidak perlu SQL
manual. Token Turso hanya di env Vercel.

### 4.1c Firebase — koleksi `toko_kita_kv` (Cloud Firestore)

Dokumen `toko_kita_db_v1`: field `value` (JSON utuh sebagai teks),
`chunks`, `updated_at`. Batas dokumen Firestore 1 MiB: JSON di atas
300 ribu karakter dipecah proxy `api/firebase.js` ke dokumen
`toko_kita_db_v1_c0`, `_c1`, … dan dokumen utama menyimpan jumlah
potongannya (potongan ditulis dulu, penunjuk terakhir). Koleksi
dibuat otomatis saat pertama dipakai. Kredensial service account
hanya di env Vercel; browser tidak pernah bicara ke
`googleapis.com`. Firestore Rules wajib deny-all
(`allow read, write: if false;`) — service account melewati Rules
lewat IAM, akses langsung dari internet tertutup total. Firebase
web config (`apiKey` dll) **tidak dipakai sama sekali** di sini.

### 4.2 MySQL — tabel `kv_store` + server tipis `server/`

| Kolom | Tipe | Keterangan |
|---|---|---|
| `key` | `VARCHAR` (primary key) | Kunci baris, mis. `toko_kita_db_v1`. |
| `data` | `JSON` | Seluruh isi objek DB. |
| `updated_at` | `TIMESTAMP` | Waktu terakhir baris ditulis. |

Server tipis di `server/index.js` (Node stdlib `http` + `mysql2`, tanpa
framework) mengekspos:

| Endpoint | Fungsi |
|---|---|
| `GET /api/health` | Cek server hidup (tanpa auth, tanpa data). Dipakai tombol Uji Koneksi sebagai langkah pertama. |
| `GET /api/db` | Tanpa token: subset etalase publik. Token admin: seluruh isi DB; token karyawan: isi DB tanpa hash PIN admin/karyawan lain/portal pelanggan. Dipakai sinkron (pull). |
| `POST /api/db` | Simpan seluruh isi DB (token sesi; tanpa token hanya seed pertama saat kosong). Dipakai sinkron (push). |
| `POST /api/login` | Login username + PIN terverifikasi server → data (karyawan teredaksi hash PIN orang lain) + token sesi 12 jam. |
| `POST /api/refresh`, `/api/test`, `/api/portal` | Perpanjang token, uji database (token), portal pelanggan. |

Detail menjalankan server + env server (koneksi MySQL, `SESSION_SECRET`) ada di
`server/README.md`. Server ini **bukan** tempat logika bisnis — ia hanya
menyimpan dan mengembalikan satu dokumen JSON, plus login PIN + token sesi.

## 5. Aturan gabung & konflik

Sinkron bekerja pada **seluruh DB sekaligus**, bukan per baris. Setiap pull
menghasilkan satu objek DB remote utuh, lalu digabung dengan DB lokal:

1. **Gabung per ID, remote menang.** Untuk setiap koleksi (produk,
   transaksi, pelanggan, invoice, pegawai, absen, pemasok, pengeluaran,
   pembelian, opname, dst.): baris yang `id`-nya sama di kedua sisi
   dimenangkan versi **remote**; baris yang hanya ada di satu sisi
   dipertahankan di kedua sisi.
2. **Baris tanpa `id` dibuang.** Baris yang `id`-nya kosong/`null` tidak
   bisa digabungkan secara aman, jadi tidak ikut sinkron.
3. **`settings` digabung dangkal (shallow merge).** `settings` bukan
   koleksi ber-ID, jadi digabung per kunci: kunci yang ada di remote
   menimpa kunci lokal yang sama; kunci yang hanya ada di lokal tetap ada.
4. **Push mengirim hasil gabungan.** Setelah pull + gabung, hasil gabungan
   disimpan lokal (`saveDB`) lalu didorong utuh ke backend, supaya backend
   juga mendapatkan baris-barisan yang tadinya hanya ada di lokal.
5. **Tidak ada penanda "terakhir diubah" per baris.** Karena itu sinkron
   **tidak bisa** memutuskan sisi mana yang lebih baru — remote selalu
   menang bila `id` sama, berapa pun umur datanya. Jangan edit baris yang
   sama di dua perangkat sebelum keduanya sempat sinkron.

Aturan ini sengaja dibuat sama dengan sinkron Google Sheets (lihat §8),
supaya perilaku gabung konsisten di semua jalur sinkron.

## 6. Keamanan — baca sebelum memakai backend jarak jauh

Aplikasi browser statis ini **tidak memegang kunci database sama
sekali**: semua kunci tinggal di server (proxy Vercel / server MySQL
sendiri) dan browser hanya bicara ke proxy itu dengan token sesi PIN.

- **Kunci database hanya di server (2026-12-20).** Supabase
  service_role/anon, token Turso, private key service account
  Firebase, password MySQL, dan `SESSION_SECRET`
  hanya ada di env server (Vercel / server sendiri) — tidak di bundle,
  localStorage, atau header dari browser, jadi pemindai situs tidak
  menemukan kunci apa pun. Browser hanya token sesi 12 jam sesudah
  login PIN terverifikasi server; tanpa token hanya subset etalase
  publik. Kunci lama yang pernah masuk browser wajib dirotasi.
- **Hash PIN ikut tersinkron, tapi tidak ke karyawan.** PIN pegawai/admin
  tidak disimpan plaintext — yang tersimpan adalah **hash SHA-256**-nya
  (lihat `src/lib/session.js`). Server tidak mengirim hash PIN admin,
  hash PIN karyawan lain, dan hash PIN portal pelanggan ke perangkat
  karyawan (hanya hash PIN sendiri + salt); push karyawan memulihkan
  kredensial teredaksi dari database tersimpan di server. Perangkat
  admin tetap memegang semua hash untuk verifikasi lokal, jadi PIN
  harus kuat (6 angka): hash satu putaran bisa ditebak offline bila
  perangkat admin/database bocor.
- **Token bisa dicabut lewat PIN.** Token sesi terikat versi kredensial
  pemiliknya: karyawan dihapus atau PIN diganti membuat token lama
  mati (termasuk refresh), dan sesi berakhir mutlak 7 hari sejak login
  awal. Kunci login berlaku per IP+username dan global per username;
  `x-forwarded-for` dari klien tidak dipercaya (server MySQL: IP
  socket, kecuali `TRUST_PROXY=1` di belakang reverse proxy
  tepercaya).
- **Jangan pakai backend yang tidak dipercaya.** Backend jarak jauh
  menerima dan menyimpan **seluruh isi DB toko** — produk, transaksi,
  pelanggan, pegawai, sampai hash PIN. Pakai hanya Supabase project milik
  sendiri, database Turso/Firebase milik sendiri, atau server MySQL milik
  sendiri. Jangan mengarahkan URL API ke server pihak ketiga yang
  tidak dikenal.
- **Data lokal tetap milik perangkat.** Mengganti backend tidak menghapus
  `localStorage`. Kalau backend dihapus datanya dari sisi server, data
  lokal tetap ada sampai sinkron berikutnya menimpanya — karena itu
  **ekspor JSON berkala tetap wajib** (lihat §7).

## 7. Batas yang jujur

- **Sinkron seluruh DB sekaligus, bukan per baris.** Setiap pull/push
  mengangkut satu dokumen JSON berisi semua produk, transaksi, pelanggan,
  dan seterusnya. Makin besar DB (ribuan transaksi, banyak foto absensi),
  makin besar payload, makin lambat sinkron, dan makin besar kemungkinan
  request ditolak karena batas ukuran (mis. batas body JSON server atau
  batas ukuran baris `jsonb`/`JSON`). Untuk toko kecil-menengah ini cukup;
  untuk DB yang sudah sangat besar, sinkron akan terasa berat sebelum
  fungsionalitas lain bermasalah.
- **Tanpa penanda waktu per baris, konflik tidak bisa dimenangkan sisi
  yang lebih baru.** Kolom `updated_at` hanya mencatat kapan *seluruh*
  dokumen terakhir ditulis, bukan kapan tiap baris diubah. Dua perangkat
  yang mengedit produk yang sama secara bersamaan: yang tersinkron
  belakangan kalah, tanpa peringatan. Pola kerja yang aman: satu perangkat
  aktif mengedit dalam satu waktu, atau sinkronkan dulu sebelum pindah
  perangkat.
- **Sinkron bukan pengganti backup.** Sinkron menyebarkan data — termasuk
  data yang terhapus atau tertimpa secara tidak sengaja — ke semua
  perangkat. Kalau data terhapus lalu tersinkron, penghapusan itu ikut
  menyebar. Tetap **ekspor JSON berkala** dari Pengaturan → Backup &
  pulihkan data (JSON), dan simpan file backup di luar perangkat.
- **Supabase/MySQL baru dites melawan mock lokal, belum dengan layanan
  asli.** Pull/push/merge kedua adapter sudah terbukti jalan melawan mock
  HTTP di `localhost` (mock kontrak `server/` untuk MySQL; mock REST
  PostgREST untuk Supabase — keduanya meniru bentuk request yang dikirim
  adapter, termasuk header `Authorization` token sesi dan `Prefer: resolution=merge-duplicates`).
  Yang belum dites: project Supabase sungguhan, server MySQL sungguhan
  (dengan tabel `kv_store` beneran), dan RLS. Sebelum mengandalkan backend
  ini untuk data toko yang sebenarnya: buat project/kredensial, jalankan
  Uji Koneksi, lakukan sinkron pertama dengan data contoh, dan verifikasi
  isinya di sisi server (dashboard Supabase / tabel `kv_store`). Catatan
  khusus RLS: SQL skema (`supabase/schema.sql`, deny-all) —
  aplikasi tidak memakai login Supabase Auth; akses hanya lewat proxy
  server dengan secret key di env.
- **Hanya satu backend aktif dalam satu waktu.** Tidak ada sinkron
  Supabase + MySQL sekaligus; ganti backend berarti sinkron berikutnya
  memakai backend baru.
- **Data di luar DB utama tidak ikut sinkron.** Key `localStorage` yang
  dibaca langsung (bukan lewat objek DB utama) tidak tersinkron lewat jalur
  ini: izin/cuti `tk_leaves`, gaji `tk_salaries`, absensi `tk_attendance`,
  dan log audit `tk_audit_log`. Sebaliknya, konfigurasi website
  (`tk_website`) **ikut** tersinkron karena ia tersimpan di dalam objek DB
  utama (lewat `erpModulesStore`), sama seperti sesi kasir, vendor bill,
  dan modul-modul `tk_*` lainnya.

## 8. Sinkron Google Sheets — fitur terpisah, BUKAN backend data layer

Sinkron Google Sheets **bukan** salah satu backend di §2 dan **tidak**
melewati `lib/db.js`. Ia adalah fitur tersendiri yang sudah jalan hari ini:
aplikasi terhubung ke Web App Google Apps Script milik pengguna (URL
`/exec` diisi di Pengaturan → Koneksi Google Sheets), lalu
`src/lib/gas-adapter.js` menarik semua sheet (`?action=all`), menggabungkan
per ID dengan data lokal (konflik dimenangkan data Sheets), dan mendorong
hasil gabungan kembali ke Sheets (`action: 'replace'`). Status sinkronnya
dicatat terpisah di `localStorage` key `tk_gas_sync_status`. Kontrak
lengkapnya — termasuk daftar sheet, normalisasi tipe, dan batas-batasnya —
ada di komentar atas `src/lib/gas-adapter.js` dan di README bagian
Instalasi B. Jangan mencampuradukkan keduanya saat debugging: masalah
sinkron Sheets diperbaiki di `gas/Code.gs` (GAS Ringan),
masalah sinkron Supabase/MySQL di `db.js` + backend masing-masing.
