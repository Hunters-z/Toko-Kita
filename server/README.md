# toko-kita-mysql-server

Server API tipis untuk backend MySQL/MariaDB Toko Kita. Panduan install
lengkap: [`../docs/PANDUAN-HOSTING-SENDIRI.md`](../docs/PANDUAN-HOSTING-SENDIRI.md).
Satu file (`index.js`, Node stdlib `http` + `mysql2`): menyimpan SELURUH
objek DB toko ke SATU baris JSON di tabel `kv_store` (key
`toko_kita_db_v1`).

**Kunci hanya di server.** Password MySQL dan `SESSION_SECRET` hanya di
env server ini — tidak pernah dikirim ke/diminta dari browser, tidak ada
kolom kunci di Pengaturan. Browser login username + PIN (diverifikasi
server terhadap hash PIN di database), memegang token sesi 12 jam. API
key lama yang pernah diisi di browser anggap terekspos: buat
`SESSION_SECRET` baru.

## Install & jalankan

```bash
cd server
npm install
mysql -u <user> -p <nama_database> < schema.sql   # sekali saja
SESSION_SECRET=$(openssl rand -hex 32) \
MYSQL_USER=toko_kita MYSQL_PASSWORD='password-kuat' MYSQL_DATABASE=toko_kita \
ALLOWED_ORIGIN=https://toko.example.com \
npm start
curl http://127.0.0.1:3001/api/health   # {"ok":true} — publik hanya segini
```

Di aplikasi: Pengaturan → Backend Data → **MySQL (server sendiri)**, isi
**URL API saja**, tekan **Sinkron Sekarang** dari perangkat admin untuk
**seed pertama** (server kosong), segera sesudah server jalan dan
sebelum URL API dibagikan. Sesudah terisi terkunci token; perangkat lain
cukup login portal.

## Environment variables

| Variabel | Wajib | Default | Keterangan |
| --- | --- | --- | --- |
| `SESSION_SECRET` | Ya | — | Rahasia token sesi, hanya di server. Menolak start bila kosong. Nama lama `API_KEY` diterima sebagai env server saja. |
| `ALLOWED_ORIGIN` | Ya | — | Origin CORS persis, boleh koma. Kosong = semua ditolak. |
| `MYSQL_HOST` / `MYSQL_PORT` | Tidak | `127.0.0.1` / `3306` | Host/port MySQL |
| `MYSQL_USER` / `MYSQL_PASSWORD` / `MYSQL_DATABASE` | Ya* | — | Kredensial MySQL, hanya di server |
| `HOST` / `PORT` | Tidak | `127.0.0.1` / `3001` | Bind server |

\* Tanpa ketiganya server tetap start, health publik `{ok:true}`, tapi
login/sinkron gagal 500 generik.

## Endpoint

| Method | Path | Auth | Keterangan |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Publik/token | Publik `{ok:true}`; token `{ok:true, db:"ok"\|"error"}` |
| `GET` | `/api/db` | Publik/token | Tanpa token subset etalase publik / `{db:null}`; token admin-karyawan data utuh; token pelanggan data portal |
| `POST` | `/api/login` | PIN | `{username,pin}` → `{db,token,peran}`; kosong 404; 5 gagal = kunci 15 menit |
| `POST` | `/api/db` | Token | Dorong `{db}`; karyawan tak boleh ubah settings/employees; tanpa token hanya seed pertama |
| `POST` | `/api/refresh` / `/api/test` | Token | Token baru / uji database |
| `POST` | `/api/portal` | PIN/token | portal-login/data/profile/confirm |
| `OPTIONS` | `*` | — | Preflight CORS (`Authorization` diizinkan) |

Body maks 10 MB (413), JSON invalid 400, error DB 500 generik,
rate-limit 120/menit/IP.

## systemd

Env di `/etc/toko-kita-mysql-server.env` (mode `600`):

```ini
SESSION_SECRET=ganti-dengan-hasil-openssl-rand-hex-32
MYSQL_USER=toko_kita
MYSQL_PASSWORD=password-kuat
MYSQL_DATABASE=toko_kita
ALLOWED_ORIGIN=https://toko.example.com
```

Unit: `WorkingDirectory` folder server, `EnvironmentFile` file di atas,
`ExecStart=/usr/bin/node index.js`, `Restart=on-failure`,
`After=network.target mysql.service`. Lalu `systemctl daemon-reload &&
systemctl enable --now toko-kita-mysql-server`.

## Keamanan

- Jangan expose port 3001; bind `127.0.0.1`, akses luar lewat reverse
  proxy + HTTPS, `Origin` cocok `ALLOWED_ORIGIN`.
- `SESSION_SECRET` acak panjang, ganti berkala (membatalkan semua
  token). Jangan commit/log/chat.
- Seed pertama segera; jangan bagikan URL API sebelum selesai.
- User MySQL khusus hak minimal, bukan root:
  `GRANT SELECT, INSERT, UPDATE ON toko_kita.* TO 'toko_kita'@'127.0.0.1';`
- Perangkat login menerima DB utuh (satu JSON) — PIN harus kuat.
