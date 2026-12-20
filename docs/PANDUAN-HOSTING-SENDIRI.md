# Panduan Install Toko-Kita di Hosting Sendiri (MySQL / MariaDB)

Ya, backend **MySQL** di Toko-Kita memang untuk hosting sendiri. Bisa memakai
**MySQL 8** atau **MariaDB 10.4+** (keduanya kompatibel dengan driver
`mysql2` dan skema `server/schema.sql`). Database lain (PostgreSQL, SQLite,
SQL Server) **tidak** bisa langsung dipakai jalur ini.

## Cara kerjanya (penting)

```text
Browser ──HTTPS──> Aplikasi React (file statis hasil build: dist/)
Browser ──HTTPS──> Server API tipis Node.js (folder server/)
                        │
                        └──> MySQL / MariaDB (tabel kv_store, 1 baris JSON)
```

- Browser **tidak pernah** bicara langsung ke MySQL/MariaDB dan tidak pernah
  memegang password database. Password DB hanya ada di server API.
- Seluruh data toko disimpan sebagai **satu dokumen JSON** di tabel
  `kv_store`, key `toko_kita_db_v1`. Ini bukan tabel per produk/pelanggan.
- Syarat wajib hosting: bisa menjalankan **Node.js** untuk folder `server/`.
  Hosting shared PHP-saja (tanpa Node.js) hanya bisa menyajikan aplikasi
  statisnya; API + database harus ditaruh di tempat lain (VPS/subdomain
  Node), atau pakai backend Supabase/Lokal.

## Pilihan A — VPS sendiri (paling disarankan)

Contoh Ubuntu/Debian, domain `toko.contoh.id`, API di domain yang sama
lewat reverse proxy Nginx.

### 1. Install kebutuhan

```bash
sudo apt update
sudo apt install -y mariadb-server nodejs npm nginx certbot python3-certbot-nginx
node --version   # butuh Node.js 18 atau lebih baru
```

Untuk MySQL 8, ganti `mariadb-server` dengan `mysql-server`; sisanya sama.

### 2. Buat database + user khusus (hak minimal)

```bash
sudo mariadb
```

```sql
CREATE DATABASE toko_kita CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'toko_kita'@'127.0.0.1' IDENTIFIED BY 'password-kuat-ganti-ini';
GRANT SELECT, INSERT, UPDATE ON toko_kita.* TO 'toko_kita'@'127.0.0.1';
FLUSH PRIVILEGES;
EXIT;
```

Jangan pakai user `root` untuk aplikasi.

### 3. Ambil project, build aplikasi, buat tabel

```bash
git clone https://github.com/Hunters-z/Toko-Kita.git
cd Toko-Kita
npm ci
npm run build                 # hasil: dist/
mariadb -u root -p toko_kita < server/schema.sql
cd server
npm ci --omit=dev
cd ..
```

`npm ci` di root wajib sebelum build: model pengenalan wajah disalin dari
paket npm saat install/build, dan build sengaja gagal bila modelnya hilang.

### 4. Isi variabel server API

Buat `/etc/toko-kita.env` (mode `600`, jangan di-commit, jangan dikirim
lewat chat):

```ini
SESSION_SECRET=ganti-dengan-hasil-openssl-rand-hex-32
ALLOWED_ORIGIN=https://toko.contoh.id,https://www.toko.contoh.id
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_USER=toko_kita
MYSQL_PASSWORD=password-kuat-database
MYSQL_DATABASE=toko_kita
HOST=127.0.0.1
PORT=3001
```

`SESSION_SECRET` adalah rahasia penandatangan token sesi — **hanya di server ini**, tidak pernah diisi di aplikasi/browser. Buat acak: `openssl rand -hex 32`. Password MySQL juga hanya di file env ini. API key lama yang pernah diisi di browser anggap terekspos, jangan dipakai lagi sebagai `SESSION_SECRET`.
`ALLOWED_ORIGIN` boleh lebih dari satu, pisahkan koma, tanpa garis miring
di akhir, dan harus persis sama dengan alamat aplikasi yang dibuka browser.

### 5. Jalankan API sebagai service (systemd)

`/etc/systemd/system/toko-kita-api.service`:

```ini
[Unit]
Description=Toko-Kita MySQL/MariaDB API
After=network.target mariadb.service
Wants=mariadb.service

[Service]
Type=simple
WorkingDirectory=/home/USER/Toko-Kita/server
EnvironmentFile=/etc/toko-kita.env
ExecStart=/usr/bin/node index.js
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
```

Sesuaikan `USER`, path, dan nama service database (`mysql.service` untuk
MySQL 8). Lalu:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now toko-kita-api
curl http://127.0.0.1:3001/api/health
# {"ok":true}  <- publik hanya segini, status database tidak bocor
```

Browser login username + PIN ke API dan memegang token sesi 12 jam; tanpa token hanya subset etalase publik dan health `{ok:true}` yang keluar.

### 6. Nginx: aplikasi + API satu domain + HTTPS

```nginx
server {
  listen 80;
  server_name toko.contoh.id www.toko.contoh.id;
  root /home/USER/Toko-Kita/dist;
  index index.html;

  location /mysql-api/ {
    proxy_pass http://127.0.0.1:3001/;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    client_max_body_size 12m;
  }

  location / {
    try_files $uri $uri/ /index.html;
  }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/toko-kita /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d toko.contoh.id -d www.toko.contoh.id
```

`try_files ... /index.html` wajib supaya rute seperti `/portal`,
`/pelanggan`, `/admin` tidak 404 saat di-refresh. Port 3001 dan 3306 jangan
dibuka ke internet; cukup Nginx (80/443) yang publik.

### 7. Hubungkan dari aplikasi

Buka `https://toko.contoh.id/portal`, masuk admin, lalu
**Pengaturan → Backend Data → MySQL (server sendiri)**:

- **URL API:** `https://toko.contoh.id/mysql-api`
  (tanpa `/api` di akhir — aplikasi menambahkan `/api/db` sendiri)

Tidak ada kolom kunci — password MySQL dan `SESSION_SECRET` tetap di
server. Klik **Uji Koneksi**, lalu **Sinkron Sekarang** dari perangkat
admin ini untuk **seed pertama** (server masih kosong), segera sesudah
server jalan dan sebelum URL API dibagikan. Sesudah terisi, perangkat
lain cukup memilih MySQL + URL API yang sama lalu login portal
(username + PIN).

## Pilihan B — Shared hosting cPanel

Syarat: paket hosting punya **Setup Node.js App** (Passenger) dan
MySQL/MariaDB. Tanpa Node.js, jalur MySQL ini tidak bisa jalan di hosting
itu.

1. **MySQL Databases** di cPanel: buat database + user, beri user itu akses
   ke database tersebut. Nama biasanya berawalan akun, mis.
   `akun_toko_kita` dan `akun_toko`.
2. **phpMyAdmin**: pilih database itu → Import → `server/schema.sql`.
3. Di komputer sendiri: `npm ci && npm run build`, lalu unggah **isi**
   folder `dist/` ke `public_html/` (atau document root subdomain).
   File `.htaccess` bawaan build menangani refresh rute SPA di Apache.
4. Unggah folder `server/` ke luar `public_html` (mis. `~/toko-kita-api`).
   Jangan taruh folder server + file env di folder publik.
5. **Setup Node.js App**: Application root = folder server tadi, startup
   file = `index.js`, Node.js 18+. Isi Environment Variables yang sama
   seperti langkah A4 (`MYSQL_HOST` biasanya `localhost` di cPanel),
   lalu **Run NPM Install** dan Restart.
6. Arahkan subdomain API (mis. `api.toko.contoh.id`) ke Node.js app itu,
   aktifkan SSL (AutoSSL/Let's Encrypt), dan isi `ALLOWED_ORIGIN` dengan
   alamat aplikasi, mis. `https://toko.contoh.id`.
7. Di aplikasi: URL API = `https://api.toko.contoh.id` (tanpa `/api`).
   Tidak ada kunci yang diisi di aplikasi; seed pertama lewat Sinkron
   Sekarang dari perangkat admin, perangkat lain login portal.

## Update versi

```bash
cd Toko-Kita
git pull
npm ci
npm run build
cd server && npm ci --omit=dev
sudo systemctl restart toko-kita-api
```

Di cPanel: build ulang di komputer, unggah ulang isi `dist/`, unggah ulang
`server/` bila berubah, lalu Restart Node.js app. Database tidak perlu
diimpor ulang; skema `kv_store` tetap sama.

## Backup

```bash
mariadb-dump -u toko_kita -p toko_kita > toko-kita-$(date +%F).sql
```

Simpan di luar server secara berkala. Satu baris JSON itu seluruh data toko.

## Keamanan — baca sebelum dipakai perusahaan

- **Kunci hanya di server**: password MySQL + `SESSION_SECRET` tidak
  pernah masuk browser/bundle, jadi pemindai situs tidak menemukan kunci
  apa pun. Browser hanya token sesi 12 jam sesudah login PIN
  terverifikasi server; tanpa token hanya subset etalase publik.
- **Seed pertama segera** sesudah server jalan: selama database kosong,
  dorongan pertama ber-hash PIN admin diterima tanpa token; sesudah
  terisi terkunci. Jangan bagikan URL API sebelum seed selesai.
- Ganti `SESSION_SECRET` berkala (membatalkan semua token sesi).
  Password database dan `SESSION_SECRET` jangan pernah masuk repo,
  chat, atau folder publik. User DB hak minimal, port DB/API tidak
  publik, HTTPS wajib, PIN admin/karyawan kuat.

## Masalah umum

| Gejala | Penyebab tersering |
|---|---|
| Uji Koneksi gagal CORS | `ALLOWED_ORIGIN` tidak persis sama dengan alamat aplikasi (skema/domain/port), atau API belum di-restart sesudah env diubah |
| Login portal gagal / sinkron 500 | `MYSQL_*` salah, database/user belum dibuat, MariaDB/MySQL belum jalan, atau tabel `kv_store` belum dibuat |
| HTTP 401 saat sinkron | Sesi kedaluwarsa — keluar lalu masuk lagi lewat portal; atau server sudah terisi tapi perangkat belum login |
| HTTP 404 `/api/api/db` | URL API diisi berakhiran `/api`; hapus, cukup domain/prefix-nya |
| Refresh `/portal` 404 | Fallback SPA belum aktif (`try_files` Nginx / `.htaccess` Apache hilang) |
| HTTP 413 saat sinkron | Body melebihi batas; naikkan `client_max_body_size` Nginx (API sendiri maks 10 MB) |
