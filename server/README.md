# toko-kita-mysql-server

Server API tipis untuk adapter MySQL/MariaDB Toko Kita. Panduan install lengkap di hosting sendiri (VPS/cPanel): [`../docs/PANDUAN-HOSTING-SENDIRI.md`](../docs/PANDUAN-HOSTING-SENDIRI.md). Satu file (`index.js`, Node.js
stdlib `http` + `mysql2`), satu tugas: menyimpan SELURUH objek DB toko ke SATU
baris JSON di tabel `kv_store` (key `toko_kita_db_v1`) dan mengambilnya kembali.
Browser tidak bisa bicara langsung ke MySQL — server ini perantaranya.

## Install & jalankan

```bash
cd server
npm install
mysql -u <user> -p <nama_database> < schema.sql   # sekali saja, buat tabel (MariaDB: mariadb ...)
API_KEY=$(openssl rand -hex 32) \
MYSQL_USER=toko_kita MYSQL_PASSWORD=... MYSQL_DATABASE=toko_kita \
ALLOWED_ORIGIN=https://toko.example.com \
npm start
```

Server jalan di `http://127.0.0.1:3001` secara default. Cek:

```bash
curl -H "X-Api-Key: $API_KEY" http://127.0.0.1:3001/api/health
# {"ok":true,"db":"ok"}            <- db:"error" kalau MySQL belum jalan,
#                                     tapi tetap HTTP 200
```

## Environment variables

| Variabel | Wajib | Default | Keterangan |
| --- | --- | --- | --- |
| `API_KEY` | Ya | — | Kunci untuk header `X-Api-Key`. **Server menolak start bila kosong.** |
| `ALLOWED_ORIGIN` | Ya | — | Asal aplikasi yang diizinkan CORS, mis. `https://toko.example.com`. Boleh lebih dari satu dipisah koma. Bila kosong, semua origin ditolak CORS (tanpa header). |
| `MYSQL_HOST` | Tidak | `127.0.0.1` | Host MySQL |
| `MYSQL_PORT` | Tidak | `3306` | Port MySQL |
| `MYSQL_USER` | Ya* | — | User MySQL |
| `MYSQL_PASSWORD` | Ya* | — | Password user MySQL |
| `MYSQL_DATABASE` | Ya* | — | Nama database |
| `HOST` | Tidak | `127.0.0.1` | Alamat bind server |
| `PORT` | Tidak | `3001` | Port server |

\* Tanpa ketiganya server tetap start, tapi `/api/health` akan menjawab
`db:"error"` dan `/api/db` gagal (HTTP 500).

## Endpoint

| Method | Path | Auth | Keterangan |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Ya | `{ ok:true, db:"ok"\|"error" }` — selalu HTTP 200 |
| `GET` | `/api/db` | Ya | `{ db: <objek> }` atau `{ db: null }` bila belum ada baris |
| `POST` | `/api/db` | Ya | Body `{ db: <objek> }` → `{ ok:true }` |
| `OPTIONS` | `*` | Tidak | Preflight CORS |

Auth: header `X-Api-Key: <API_KEY>`, selain itu HTTP 401. Batas body 10 MB
(HTTP 413). JSON tidak valid → HTTP 400. Error database → HTTP 500 dengan
pesan umum (detail SQL tidak dibocorkan ke klien).

## Menjalankan sebagai service (systemd)

Simpan API key & kredensial di file env yang hanya bisa dibaca pemiliknya,
mis. `/etc/toko-kita-mysql-server.env` (mode `600`, pemilik `root`):

```ini
# /etc/toko-kita-mysql-server.env
API_KEY=isi-dengan-kunci-acak-panjang
MYSQL_USER=toko_kita
MYSQL_PASSWORD=...
MYSQL_DATABASE=toko_kita
ALLOWED_ORIGIN=https://toko.example.com
```

Lalu unit systemd (`/etc/systemd/system/toko-kita-mysql-server.service`):

```ini
[Unit]
Description=Toko Kita MySQL API server
After=network.target mysql.service
Wants=mysql.service

[Service]
Type=simple
User=toko-kita
WorkingDirectory=/opt/toko-kita-mysql-server
EnvironmentFile=/etc/toko-kita-mysql-server.env
ExecStart=/usr/bin/node index.js
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now toko-kita-mysql-server
sudo systemctl status toko-kita-mysql-server
```

## Keamanan

- **Jangan expose port 3001 langsung ke internet.** Server ini bind ke
  `127.0.0.1` secara default; akses dari luar harus lewat reverse proxy
  (Nginx/Caddy) + HTTPS, dengan header `Origin` yang cocok dengan
  `ALLOWED_ORIGIN`.
- **API key diganti berkala.** Buat kunci acak panjang
  (`openssl rand -hex 32`), simpan di file env mode `600`, jangan pernah
  di-commit ke git dan jangan ditulis di log (server ini tidak pernah
  me-log API key).
- **User MySQL khusus, hak minimal.** Buat user yang hanya boleh mengakses
  satu database ini, mis.:

  ```sql
  CREATE USER 'toko_kita'@'127.0.0.1' IDENTIFIED BY 'password-kuat';
  GRANT SELECT, INSERT, UPDATE ON toko_kita.* TO 'toko_kita'@'127.0.0.1';
  FLUSH PRIVILEGES;
  ```

  Jangan pakai user `root` untuk server ini.
- Seluruh DB toko tersimpan sebagai satu baris JSON — siapa pun yang punya
  API key bisa membaca & menimpa seluruh data toko. Jaga kerahasiaan key
  seperti menjaga password.
