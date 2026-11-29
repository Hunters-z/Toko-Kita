# G6 — Sistem & Konvensi GAS (Inventarisasi)

> Spek inventarisasi (baca saja, 2026-11-28). Sumber: `src/pages/` + `src/lib/` +
> `src/components/` (project utama) dan `google-apps-script/` (project GAS).
> TIDAK ada file yang diubah dalam inventarisasi ini.
> Konteks: project GAS terpisah — backend hanya Google Sheet (data) + Google
> Drive (file), tanpa database; tampilannya sama/mirip project utama.

---

# BAGIAN A — Halaman sistem project utama

Rute-rute ini semua di bawah `<Protected role="admin">` + `AdminLayout`
(`src/App.jsx`), kecuali `/login` (publik). Guard admin hanya memeriksa
**ada sesi admin** — matriks granular `src/lib/permissions.js` (`canAccess`,
`visibleModules`) TIDAK dipakai untuk guard rute admin (hanya dipakai
`RequireKasir` untuk `/karyawan/pos`). Artinya: semua pemegang PIN admin bisa
membuka semua halaman admin, termasuk Pengaturan & Jejak Audit.

Pola umum 6 modul ekstra (Proyek, Timesheet, Perawatan, Perbaikan, Armada,
Helpdesk): `Card` dari `./Dashboard.jsx`, `Input` dari `./Inventory.jsx`,
komponen shadcn (`Button`, `Badge`, `Select`, `Input`), CRUD generik
`src/lib/extraModules.js`, layout `p-6 max-w-6xl mx-auto`, judul
`font-disp text-lg md:text-xl font-extrabold`, subjudul
`text-inksoft text-[13px]`, kartu daftar `bg-white border border-line
rounded-2xl p-4/5`, state kosong teks tengah, hapus pakai
`window.confirm(...)`. **Tidak ada** di keenamnya: form edit (hanya tambah +
hapus; ubah hanya via Select/Input inline di daftar), pencarian, filter,
pagination, dan audit trail (lihat §A.3 — `erpModulesStore.js` tidak memanggil
`logAudit`). Semua mulai kosong, tanpa data contoh.

## A.1 Pengaturan — `src/pages/Settings.jsx` (298 baris) — `/pengaturan`

Satu kolom `max-w-3xl`, 5 kartu:

| Kartu | Isi |
|---|---|
| Toko | `db.settings.shopName`, toggle PPN 11% (`ppnOn`, switch `.sw`), jam mulai shift `shiftStart` (default `08:00`) |
| Lokasi absensi | Radius boleh absen `officeRadius` (10–2000 m, default 100), tombol "Ambil posisi toko sekarang" → `ambilLokasi()` (`lib/absen.js`, Geolocation) simpan `officeLat`/`officeLng`; tanpa posisi, cek lokasi absen dilewati |
| Keamanan — PIN Admin | Peringatan bila PIN masih default 1234 (`adminMustChangePin`); form PIN lama + baru + konfirmasi → `changeAdminPin(db, ...)`; PIN hash SHA-256, 4–6 angka, bukan 1234 |
| Backend Data | Pilihan adapter `local` / `supabase` / `mysql` (config key `tk_db_backend`, **bukan** `db.settings` — `lib/db.js`); kredensial Supabase (URL + anon key) / MySQL (URL API + API key); tombol Uji Koneksi (`testBackend`) + Sinkron Sekarang (`syncNow`); panel status (adapter aktif, terakhir sinkron, baris ditarik/didorong, error); peringatan: sinkron mencakup hash PIN pegawai, kredensial terlihat di DevTools |
| Koneksi Google Sheets (Opsional) | URL Web App GAS di `db.settings.gasUrl`; Uji Koneksi (`testGasConnection`) + Sinkronkan Sekarang (`syncGas`, `lib/gas-adapter.js`); panel status sinkron (terakhir sinkron, baris ditarik/didorong) |

Lainnya: semua perubahan setting langsung `saveDB` per keystroke (tanpa tombol
simpan); ekspor backup JSON (`toko-kita-backup.json`, unduh blob) & impor JSON
(`FileReader`, `saveDB`); reset DB (`resetDB()` + `location.reload()`).
**Untuk GAS:** kartu "Koneksi Google Sheets" adalah jembatan ke project GAS
(sinkron 2 arah via `?action=all` + `replace`); kartu Backend Data
(Supabase/MySQL) TIDAK relevan untuk GAS. Setting toko yang relevan dibawa ke
GAS: `shopName`, `ppnOn`, `shiftStart`, `officeLat/Lng`, `officeRadius`.

## A.2 Login — `src/pages/Login.jsx` (200 baris) — `/login`

Halaman publik, dua tab (shadcn `Tabs`): **Admin** (hanya PIN) dan **Karyawan**
(username + PIN). Logo "T" biru, `bg-[#F8FAFC]`, kartu putih
`rounded-2xl border`.

- Auth: `lib/session.js` — `loginAdmin`, `loginPegawai`, PIN hash SHA-256
  (`hashPin` + `db.settings.pinSalt`); PIN default `1234`
  (`DEFAULT_ADMIN_PIN`); migrasi sekali jalan `migrateLegacyPins` (plaintext →
  hash) di `useEffect`.
- PIN default **wajib diganti**: login berhasil dengan PIN 1234 TIDAK membuat
  sesi — tampil form ganti PIN (`forceChange`: `{role, oldPin}` / `{role, emp,
  oldPin}`), lalu login ulang otomatis dengan PIN baru.
- Lockout: 5x PIN salah → kunci 5 menit (`tk_login_attempts`,
  `MAX_LOGIN_ATTEMPTS = 5`, `LOGIN_LOCK_MS = 5 menit`); pesan error bahasa
  awam + saran ("Periksa kembali PIN Anda, atau ubah PIN di Pengaturan bila
  lupa").
- Sesi: 12 jam (`SESSION_MAX_AGE_MS`); admin → `tk_admin_session`, pegawai →
  `tk_session`. Redirect sesudah login: admin → `loc.state.dari` (bila bukan
  `/karyawan...`) atau `/`; pegawai → `dari` (bila `/karyawan...`) atau
  `/karyawan/absen`. Bila sudah login, `/login` me-redirect keluar.
- **Untuk GAS:** GAS saat ini TIDAK punya login sama sekali (lihat §B.5).
  Yang bisa dipakai ulang: pola 2 peran + PIN 4–6 angka + paksa ganti PIN
  default + lockout 5×/5 menit. Catatan: PIN pegawai di Sheet GAS tersimpan
  **plaintext** di kolom `pin` (lihat §B.1) — tidak setara hash SHA-256 React.

## A.3 Jejak Audit — `src/pages/AuditTrail.jsx` (122 baris) — `/jejak-audit`

- Data: `getAuditLog()` dari `lib/audit.js`, key localStorage `tk_audit_log`,
  maks **500 entri** (terlama terhapus otomatis), terbaru dulu.
- Entri: `{id ('aud_'+...), at (ISO), user, role, action, entity, entityId,
  detail}`. `user` dari sesi: `Admin` (admin) / `employeeId` (pegawai) /
  `Sistem` (tanpa sesi).
- Filter: rentang tanggal (dari/sampai) + dropdown Pengguna / Aksi / Entitas
  (opsi diambil dari nilai distinct di log). Tombol Reset filter + Hapus log
  (`clearAuditLog()`, pakai `window.confirm`, tidak bisa dibatalkan).
- Tampilan: daftar kartu per entri (`Badge` aksi + nama entitas + `entityId`
  monospace + detail + `fmtWaktu` id-ID + `user (role)`); footer "Menampilkan
  X dari Y entri". Peringatan jujur di halaman: log lokal per browser, bukan
  server, bisa hilang bila data browser dibersihkan.
- Aturan penting `lib/audit.js`: file ini **TIDAK BOLEH mengimpor `store.js`**
  (rekursi `saveDB → logAudit → setStore → saveDB` pernah membuat app hang
  2026-11-28) — akses langsung ke `localStorage`. `logAudit()` gagal diam-diam
  (return null) agar audit tidak mematikan app.
- **Celah:** modul ekstra (§A.4–A.9) TIDAK tercatat di audit (lewat
  `erpModulesStore.js`, bukan `saveDB`); hapus log tidak butuh konfirmasi PIN.
- **Untuk GAS:** tidak ada sheet `audit` di `SHEETS` (§B.1) — audit GAS harus
  dibuat baru (sheet + `logAudit` server-side) bila diinginkan.

## A.4 Proyek — `src/pages/Projects.jsx` (133 baris) — `/proyek`

- Key: `tk_projects` (`EXTRA_MODULE_KEYS.projects`), prefix id `prj`.
- Field proyek: `name` (wajib), `owner`, `deadline` (date), `status` ∈
  {Baru, Berjalan, Selesai, Ditunda}, `description`, `tasks[]`.
- Tugas (sub-form per kartu proyek): `{id ('tsk'+Date.now()), title, status ∈
  {Belum, Dikerjakan, Selesai}}` — tambah via input inline, ubah status via
  Select, hapus per tugas. Kartu proyek menampilkan hitungan `x/y tugas
  selesai`.
- Aksi: tambah proyek, hapus proyek (+ semua tugas, confirm), tambah/ubah
  status/hapus tugas. **Tidak ada edit proyek** (nama/owner/tenggat/status
  tidak bisa diubah sesudah disimpan) dan tidak ada filter/pencarian.
- Hak (`permissions.js`): lihat admin/manajer/karyawan; tambah/ubah
  admin/manajer; hapus admin.
- Keterkaitan: Timesheet membaca daftar proyek (`loadList(PKEY)`) untuk
  dropdown; nama proyek di-timesheet disalin (denormalisasi `projectName`).

## A.5 Timesheet — `src/pages/Timesheets.jsx` (110 baris) — `/timesheet`

- Key: `tk_timesheets`, prefix id `ts`.
- Field: `projectId`, `projectName` (snapshot nama saat simpan),
  `task` (teks bebas — BUKAN id tugas proyek), `date` (default hari ini),
  `hours` (number, step 0.5), `note`.
- Ringkasan atas: kartu total jam tercatat + jumlah catatan, dan kartu
  akumulasi jam untuk 2 proyek pertama (`perProyek`, slice 0,2).
- Validasi: proyek wajib dipilih + jam wajib diisi; bila belum ada proyek,
  tampil peringatan kuning "Buat dulu di halaman Proyek".
- Aksi: tambah + hapus (confirm). **Tidak ada edit, tidak ada filter
  tanggal/proyek, tidak ada field pegawai** (siapa yang mencatat jam tidak
  terekam — celah untuk GAS: tambahkan `employeeId` bila timesheet dipakai
  multi-karyawan).
- Hak: lihat + tambah semua peran; ubah admin/manajer; hapus admin.

## A.6 Perawatan / Maintenance — `src/pages/Maintenance.jsx` (101 baris) — `/perawatan`

- Key: `tk_maintenance`, prefix id `mnt`.
- Field peralatan: `name` (wajib), `location`, `intervalDays` (number, hari),
  `nextDate` (date), `history[]`.
- Riwayat: `{id ('his'+Date.now()), date (default hari ini), note}` — tambah
  via form inline per kartu; **saat riwayat ditambah, `nextDate` otomatis
  maju `intervalDays` dari tanggal perawatan** (`d.setDate(d.getDate() +
  intervalDays)`).
- Tampilan: `Badge` "Berikutnya: {nextDate}", riwayat terbaru dulu
  (`[entry, ...history]`).
- Aksi: tambah peralatan + hapus peralatan (confirm, beserta riwayat) + catat
  perawatan. **Tidak ada edit peralatan, tidak ada hapus riwayat satuan,
  tidak ada penanda terlambat** (tidak ada perbandingan `nextDate` vs hari
  ini).
- Hak: lihat/tambah/ubah admin/manajer/gudang; hapus admin.

## A.7 Perbaikan / Repairs — `src/pages/Repairs.jsx` (93 baris) — `/perbaikan`

- Key: `tk_repairs`, prefix id `rep`.
- Field: `item` (wajib), `complaint` (wajib), `customer`, `cost` (Rp, number),
  `status` ∈ {Diterima, Dikerjakan, Selesai, Dibatalkan} (default Diterima),
  `date` (otomatis hari ini).
- Ringkasan: total biaya perbaikan **berstatus Selesai** (`rp(totalBiaya)`)
  + "x perbaikan selesai dari y catatan".
- Aksi: tambah, ubah status via Select inline, **ubah biaya via Input inline
  di daftar** (satu-satunya modul ekstra dengan edit inline nilai), hapus
  (confirm).
- Hak: lihat/tambah admin/manajer/kasir/gudang; ubah admin/manajer/gudang;
  hapus admin.

## A.8 Armada / Fleet — `src/pages/Fleet.jsx` (98 baris) — `/armada`

- Key: `tk_fleet`, prefix id `flt`.
- Field: `plate` (wajib, otomatis `.toUpperCase()`), `type`, `year` (number,
  null bila kosong), `km` (number), `nextService` (date), `monthlyCost` (Rp).
- Ringkasan: total biaya operasional/bulan (jumlah `monthlyCost` semua
  kendaraan) + jumlah kendaraan.
- Tampilan: grid 2 kolom kartu kendaraan (plat monospace besar, `Badge`
  "Servis: {nextService}").
- Aksi: tambah, **ubah km + servis berikutnya via Input inline**, hapus
  (confirm). **Tidak ada penanda servis jatuh tempo.**
- Hak: lihat admin/manajer/gudang; tambah/ubah admin/manajer; hapus admin.

## A.9 Helpdesk — `src/pages/Helpdesk.jsx` (125 baris) — `/helpdesk`

- Key: `tk_helpdesk`, prefix id `tkt`.
- Field tiket: `reporter` (wajib), `title` (wajib), `priority` ∈
  {Rendah, Sedang, Tinggi} (default Sedang), `description`, `status` ∈
  {Baru, Diproses, Selesai} (default Baru), `date` (otomatis hari ini),
  `replies[]`.
- Balasan: `{id ('rpl'+Date.now()), at (ISO), by (default 'Admin' bila
  kosong), text}` — form inline per tiket (input nama penjawab + teks).
- Ringkasan: jumlah tiket terbuka (status ≠ Selesai) + total tiket.
- Aksi: buat tiket, ubah status via Select, balas, hapus tiket (+ balasan,
  confirm). **Tidak ada edit tiket, tidak ada filter status/prioritas, tidak
  ada penetapan penanggung jawab (assignee).**
- Hak: lihat/tambah semua peran; ubah admin/manajer; hapus admin.

## A.10 ComingSoon — `src/pages/ComingSoon.jsx` (27 baris) — TIDAK dipakai

- Komponen generik `{title}`: ikon Construction, teks "Fitur ini masih
  dikembangkan", kartu "Status Pengembangan" berisi teks **usang** tentang
  "modul manajemen personalia lengkap (pengajuan izin, slip gaji digital, dan
  klaim pengeluaran)".
- **Hasil grep: TIDAK ada rute atau komponen lain yang mengimpor/menggunakan
  ComingSoon** (hanya definisinya sendiri). Dead code — modul HR yang
  disebutnya sudah ada sebagai halaman tersendiri (`KaryawanIzin`,
  `KaryawanGaji`, `ExpenseClaims`). Jangan dipakai ulang untuk halaman GAS;
  bila perlu placeholder, buat baru dengan teks yang benar.

## A.11 Lib & layout terkait

| File | Yang perlu diketahui untuk GAS |
|---|---|
| `lib/extraModules.js` (55 baris) | `EXTRA_MODULE_KEYS`: projects `tk_projects`, timesheets `tk_timesheets`, maintenance `tk_maintenance`, repairs `tk_repairs`, fleet `tk_fleet`, helpdesk `tk_helpdesk`, outlets `tk_outlets`. CRUD generik `loadList/saveList/addItem/updateItem/removeItem(key, …)` via `getStore/setStore` (`lib/erpModulesStore.js`, localStorage per key, mulai kosong). `addItem` prepend (`[next, ...list]`), id via `uid(prefix)` bila kosong. |
| `lib/audit.js` (86 baris) | Lihat §A.3. Key `tk_audit_log`, maks 500, tanpa impor `store.js`. |
| `lib/permissions.js` (211 baris) | Peran: admin, manajer, kasir, gudang, karyawan (pegawai dipetakan dari jabatan: Manager→manajer, Kasir→kasir, Gudang→gudang, lain→karyawan). `MODULES` 19 modul incl. proyek/timesheet/maintenance/perbaikan/armada/helpdesk/outlet/audit/api. Matriks `PERMISSIONS[modul][aksi]` (lihat/tambah/ubah/hapus), fail-closed (modul tak tercantum = tidak ada yang boleh). Ringkas: pengaturan & outlet & audit-hapus = admin saja; timesheet/helpdesk tambah = semua peran. |
| `lib/api.js` (122 baris) | **Bukan** API HTTP: fungsi browser `window.TokoKitaAPI` (`getProducts`, `getTransactions`, `getCustomers`, `getStock`, `createSale`, `getReports`) baca/tulis localStorage yang sama. Tanpa autentikasi server — siapa pun bisa memanggil dari DevTools. Relevan sebagai pola "API lokal" untuk GAS (`ApiDocs.jsx` → `/api-lokal`), bukan sebagai endpoint GAS. |
| `lib/auth.js` (109 baris) | WebAuthn fingerprint khusus absen: `registerFingerprint` / `verifyFingerprint` (wajib `allowCredentials` berisi `credId` pegawai, verifikasi challenge + origin; tanpa server, tanda tangan kriptografis TIDAK bisa diverifikasi — batas jujur di komentar file). `verifyPin(employee, pin, salt)` — hash SHA-256 bila tersimpan hash, plaintext lama tetap diterima. **Tidak ada padanan di GAS** (GAS tidak punya WebAuthn/fingerprint). |
| `components/AdminLayout.jsx` (205 baris) | Sidebar desktop tetap (w-60) + drawer mobile + header 52px + tombol "Buka Kasir". Menu 6 grup: Utama (Grafik, Kasir, Toko Online), Penjualan (8), Operasional (13), Keuangan (8), HR (9), Toko (14 — termasuk Proyek, Timesheet, Perawatan, Perbaikan, Armada, Helpdesk, Jejak Audit, API Lokal, Pengaturan). Judul header = segmen path. Menu tampil SEMUA item untuk admin (tidak difilter `visibleModules`). |
| `components/KaryawanLayout.jsx` (104 baris) | Header pill + bottom nav mobile; menu: Kasir/POS (hanya bila jabatan mengandung "kasir"), Absen, Riwayat Absensi, Izin/Cuti, Slip Gaji, Klaim Pengeluaran, Profil Saya; tombol logout → `/login`. Modul sistem A.4–A.9 **tidak ada** di menu karyawan. |
| `components/Layout.jsx` (114 baris) | Layout lama (12 item nav, sidebar kartu + bottom nav pill, badge stok menipis di Inventori). **Tidak dipakai** untuk halaman sistem — `App.jsx` memakai `AdminLayout` untuk semua rute admin. Jangan jadikan acuan. |

**Catatan sinkron GAS (penting):** `lib/gas-adapter.js` (`SHEET_TO_DB`)
hanya memetakan 10 sheet → DB utama (produk, transaksi, pelanggan, invoice,
pegawai, absen, pemasok, pengeluaran, pembelian, opname). **Keenam modul
ekstra + outlet + audit TIDAK disinkronkan ke Sheets** — tidak ada sheet-nya
di GAS, dan tidak ada di `lib/db.js` (sinkron Supabase/MySQL) sebagai field
khusus. Bila modul sistem dibuat di GAS, sheet + pemetaan sinkronnya harus
dibuat baru.

---

# BAGIAN B — Konvensi GAS yang sudah ada

Folder `google-apps-script/` berisi 10 file: `Code.gs` + 9 halaman HTML.
Tidak ada `appsscript.json` di folder ini, tidak ada file JS/CSS terpisah.

## B.1 Backend — `Code.gs` (179 baris)

**Sheet (13)** — `SHEETS`, header dibuat otomatis `ensureSheets_` bila sheet
belum ada:

| Sheet | Kolom |
|---|---|
| produk | id, name, emoji, price, stock, minStock, discount |
| transaksi | id, date, items, sub, disc, tax, total, method |
| pelanggan | id, name, phone, note |
| invoice | id, customerId, date, due, total, status |
| pegawai | id, name, role, **pin** (plaintext — lihat §B.5) |
| absen | id, employeeId, name, in, out, status, latIn, lngIn, distIn, photoIn, photoOut |
| pemasok | id, name, phone, item |
| pengeluaran | id, date, category, note, amount |
| pembelian | id, supplierId, date, items, total, status |
| izin | id, employeeId, tanggal, jenis, status |
| gaji | id, employeeId, bulan, jumlah |
| website | id, title, subtitle, status |
| opname | id, date, productId, productName, systemStock, physicalStock, diff, status |

**Tidak ada sheet untuk:** proyek, timesheet, maintenance, repairs, fleet,
helpdesk, outlet, audit, settings. (Kolom absen `latIn/lngIn/distIn/photoIn/
photoOut` ada tapi tidak pernah diisi halaman GAS mana pun.)

**`doGet(e)`** — routing berdasar `?page=` (lowercase, default `index`):
`admin→Admin`, `pos→Pos`, `absen→Absen`, `inventori→Inventori`, `cms→CMS`,
`store→Storefront`, `opname→Opname`, lain → `Index`.
Aksi JSON: `?action=ping` → `{ok, app, time}`; `?action=all` → dump semua
sheet; `?action=<nama-sheet>` → isi satu sheet. Tanpa `page`/`action` →
`Index.html`. Judul halaman `'Toko Kita — ' + page.toUpperCase()`. Error →
HTML mentah `<h3>Error:</h3><pre>...`.

**`doPost(e)`** — dua jalur body (HTTP POST JSON, atau
`google.script.run.doPost({...})`): `{table, row}` → `appendRow_` (tambah
satu baris, objek → `JSON.stringify`); `{action:'replace', table, rows}` →
`replaceSheet_` (hapus isi di bawah header, tulis ulang per batch 500 baris
— dipakai sinkron 2 arah React). Validasi: tabel harus ada di
`TABLES_FOR_POST` (= semua key `SHEETS`), `row`/`rows` wajib. **Tidak ada**
endpoint update-per-baris, hapus-per-baris, atau cari — hanya append +
ganti-seluruh-sheet.

**Fungsi server lain:** `all()` (dipanggil semua halaman via
`google.script.run.all()`, kembalikan objek 13 sheet); `readSheet_`
(baris kosong — `r[0]` falsy — dibuang; `Date` → ISO string);
`appendRow_`; `replaceSheet_`; `json_`.

## B.2 Cara tiap halaman memuat data

| Halaman | Pemuatan | Simpan |
|---|---|---|
| Index | **Tidak memuat data sama sekali** (landing statis, 0× `google.script.run`) | — |
| Admin | `google.script.run.all()` 1× saat load; KPI + 8 transaksi terakhir dihitung di klien | — (read-only) |
| Pos | `all()` 1×; filter transaksi hari ini di klien; **tanpa** `withFailureHandler` | `absenKasir()` → `appendAbsen({...})` — **FUNGSI TIDAK ADA di Code.gs → selalu gagal** (§B.5) |
| Inventori | `all()` 1× | `tambahProduk()` → `doPost({table:'produk', row:{id: String(Date.now()), …}})` lalu `location.reload()` — pola simpan yang benar |
| Opname | `all()` 1× di `loadProducts()` + 1× di `loadHistory()` | **RUSAK**: `saveOpname()` membangun `records` + `updatedProducts` di memori lalu membuangnya; yang dikirim hanya `doPost({table:'produk', row:{}})` (dummy) — tidak ada yang tersimpan (§B.5) |
| Absen | `all()` 1× saat load (disimpan ke `allData` global); izin & gaji difilter per pegawai di klien | **RUSAK**: `absen()` membangun `rec` lalu memanggil `.all()` (baca) bukan `doPost` — absensi tidak pernah tersimpan (§B.5) |
| CMS | **Tidak memuat data** (nilai awal hardcode di HTML) | **RUSAK**: `simpanCMS()` hanya ubah preview + panggil `.all()` (baca); tombol SEO hanya `alert('Pengaturan SEO tersimpan!')` — keduanya tidak menyimpan apa pun (§B.5) |
| Storefront | `all()` 1×; judul/subjudul dari `website[0]`; katalog = produk `stock > 0` | `checkout()` → `doPost({table:'transaksi', row: txRow})` — benar; tapi stok TIDAK dikurangi & pelanggan TIDAK dibuat |

Pola umum: **selalu `all()` (dump 13 sheet sekaligus)**, walau halaman hanya
butuh 1–2 sheet; endpoint `?action=<sheet>` tidak pernah dipakai dari klien.
Fungsi util diulang per halaman (nama sama, isi sedikit berbeda): `rp(n)` →
`'Rp' + Number(n).toLocaleString('id-ID')`, `esc(s)` → escape `&<>"`
(menurut implementasi masing-masing halaman — ada 3 varian).

## B.3 Navigasi antar halaman

- Mekanisme: link `?page=...` biasa (`<a href="?page=admin">`), semua dengan
  `<base target="_top">`. Tidak ada router JS, tidak ada nav bersama
  (shared component) — **tiap halaman menulis ulang nav-nya sendiri** dengan
  set link, urutan, label, dan gaya yang berbeda-beda.
- Per halaman:
  - Index: 6 link (Admin, POS, Inventori, CMS, Absen, Toko Online).
  - Admin: 6 link (Admin aktif, POS, Inventori, CMS, Toko, Absen) — **tanpa
    link Opname**.
  - Pos: 6 link (sama seperti Admin).
  - Inventori: nav `.bar`/`.nav` 6 link (Admin, POS, Absen, Inventori, CMS,
    Toko Online `target="_blank"`).
  - Opname: 7 link — **satu-satunya yang menautkan Opname** (aktif).
  - Absen: hanya 3 link (Admin, POS Kasir, Absensi).
  - CMS: 4 link, salah satunya **salah**: `?page=inventory` (tulis `inventory`,
    bukan `inventori`) berlabel "Website" — mengarah ke Index (fallback
    `doGet`), bukan ke halaman mana pun.
  - Storefront: **tanpa nav halaman** — hanya header `.bar` + badge keranjang.
- Font: semua halaman memuat Google Fonts Sora (600–800) + Plus Jakarta Sans
  (400–700). Semua kecuali CMS/Opname/Storefront/Inventori memakai
  `<html lang="id" class="dark">` — kelas `dark` **tidak berpengaruh** (tidak
  ada CSS yang memakainya).

## B.4 Gaya CSS — Style.html vs inline per halaman

**`Style.html` (171 baris) adalah tema gelap "FinPoint Dark" yang TIDAK
DIPAKAI di mana pun.** Isinya CSS mentah (tanpa tag `<style>`): `:root`
`--background #111114`, `--card #1A1D24`, `--card-border #262A33`,
`--foreground #F4F6FA`, `--muted #8A8F9C`, `--primary #F97316` (oranye),
`--primary-fg #111114`, `--green/--amber/--red` + varian `-bg`,
`--radius 20px`, `--radius-ctl 12px`. Kelas: `.nav-links`, `.hero`,
`.grid`, `.card` (+ `.g/.a/.r` garis kiri warna), `.panel`, `table/th/td`
(`td.num` Sora tabular), `.badge` (`.green/.amber/.red`),
`.btn` (+`.secondary`), `select/input`, `label`, `.status-ok`, `.empty`.

Tidak ada halaman yang meng-include-nya: tidak ada `<?!= include('Style')
?>`, tidak ada `<link>`, tidak ada impor. Yang terjadi justru:

| Halaman | CSS yang benar-benar dipakai |
|---|---|
| Index | `<style>` inline sendiri — tema **terang** (`--bg #F8F9FA`, `--primary #2563EB` biru, `--radius 20px/12px`), kelas `.nav-links/.hero/.grid/.card/.panel/.btn/.badge/.modal/.empty` — nama kelas mirip Style.html tapi nilai & palet berbeda |
| Admin | **Tidak** punya `<style>`; menyuntik CSS lewat JS `insertAdjacentHTML` (komentar: "Inlined dari Style.css") — isinya salinan tema **terang** Index (biru `#2563EB`), BUKAN isi Style.html (oranye gelap) |
| Absen | Menyuntik CSS lewat JS — salinan tema **gelap** yang mirip Style.html (oranye `#F97316`, `--background #111114`) tapi **bukan salinan persis** (nama variabel beda: `--background/--card/--card-border/--foreground`, tanpa `.card/.grid/.hero`) |
| Opname | `<style>` inline sendiri — tema terang dengan variabel sendiri (`--bg #F8F9FA`, `--ink #10131A`, `--line #E2E8F0`, `--primary #2563EB`, radius `1rem/.5rem` — skala berbeda dari semua halaman lain), kelas `.nav/.card/.btn/.badge-diff/.badge-ok/.badge-neg` |
| Pos, Inventori, CMS, Storefront | **TIDAK PUNYA CSS SAMA SEKALI** (tanpa `<style>`, tanpa include, tanpa suntikan JS) — kelas yang dipakai di markup (`.card/.panel/.btn/.bar/.nav/.hero/.badge-sm/.add-card/.tbl/.cart-badge/.price/.empty`, dll.) **tidak terdefinisi → halaman tampil tanpa gaya** |

Akibat: 3 sumber gaya yang saling bertentangan (terang-biru Index/Admin,
gelap-oranye Style.html/Absen, terang-satuan-rem Opname) + 4 halaman tanpa
gaya. Tidak ada komponen bersama (tabel/form) — tiap halaman menulis markup
tabel & form sendiri.

## B.5 Form submit & simpan — dan apa yang BELUM ada

**Pola simpan yang benar (2 halaman):** `google.script.run
.withSuccessHandler(...).withFailureHandler(...).doPost({table, row})`
(Inventori tambah produk, Storefront checkout). `doPost` di sisi server hanya
append; id dibuat klien (`String(Date.now())`, `'TX-' + Date.now()`,
`'op' + Date.now() + random`).

**Pola simpan yang rusak / palsu (4 halaman)** — harus diperbaiki sebelum
modul baru mencontohnya:

1. **Pos** — memanggil `google.script.run.appendAbsen(...)`; fungsi
   `appendAbsen` **tidak didefinisikan** di `Code.gs` (yang ada hanya
   `doPost`/`all`). Tombol "Cek In Absen" selalu gagal diam-diam (tanpa
   failure handler pula).
2. **Absen** — `absen('in'/'out')` membangun `rec` lalu memanggil `.all()`
   (operasi baca) — tidak ada `doPost`, absensi tidak tersimpan. Tombol
   Cek Out awalnya `disabled` dan hanya aktif sesudah Cek In berhasil.
3. **CMS** — `simpanCMS()` hanya memperbarui preview di layar + memanggil
   `.all()`; tombol SEO hanya `alert(...)`. Tidak ada yang tertulis ke sheet
   `website`.
4. **Opname** — `saveOpname()` menghitung `records` + `updatedProducts`
   (koreksi stok) tapi membuang keduanya; `doPost({table:'produk', row:{}})`
   adalah pemicu dummy. Selain itu ada `const API =
   "<?=ScriptApp.getServiceUrl()?>"` — scriptlet `<?=...?>` **tidak
   dievaluasi** karena `doGet` memakai `createHtmlOutputFromFile` (bukan
   `createTemplateFromFile`), jadi `API` berisi string literal.

**Yang BELUM ada di GAS (celah untuk modul sistem):**

- **Tidak ada login/autentikasi.** Siapa pun yang punya URL Web App bisa
  membuka semua halaman (termasuk Admin) dan menulis ke semua sheet via
  `doPost`. Pilihan pegawai di Absen hanya dropdown nama — tanpa PIN,
  padahal sheet `pegawai` menyimpan `pin` plaintext (berbeda dengan React
  yang memakai hash SHA-256 + paksa ganti PIN default + lockout).
- **Tidak ada nav bersama / layout bersama** — nav ditulis ulang per halaman
  (link tidak konsisten, ada typo `?page=inventory`, Opname hanya ditautkan
  dari dirinya sendiri).
- **Tidak ada komponen tabel/form bersama** — tidak ada include HTML, tidak
  ada JS bersama; `rp()`/`esc()` diduplikasi per halaman.
- **Tidak ada komponen bersama yang bisa dipakai ulang apa adanya** — yang
  paling dekat adalah: (a) pola `all()` + render klien (Admin/Pos/Inventori),
  (b) pola `doPost({table,row})` (Inventori/Storefront), (c) kelas CSS
  `.card/.panel/.grid/.btn/.badge` **sebagai nama** (bukan implementasi —
  definisinya berbeda-beda per halaman). Modul baru sebaiknya MENETAPKAN SATU
  sumber gaya (rapikan `Style.html` jadi satu-satunya tema, atau tema terang
  Index/Admin) + SATU nav bersama + SATU file util JS bersama, lalu
  memperbaiki 4 bug simpan di atas — bukan mencontoh halaman yang rusak.
- **Tidak ada:** sheet untuk modul sistem (proyek/timesheet/maintenance/
  repairs/fleet/helpdesk/outlet/audit/settings); endpoint update/hapus
  per-baris; validasi server-side (id duplikat, tipe data); penanganan
  konkurensi; foto/lokasi absen (kolom sheet ada, halaman tidak mengisi);
  fingerprint/WebAuthn; sinkron Supabase/MySQL (hanya Sheet).
- **Lain-lain:** `Index.html` memakai `<html class="dark">` tapi CSS-nya
  terang; `Admin.html` memuat `https://www.gstatic.com/apps-script/util.js`
  (tidak dipakai kodenya); `Opname.html` tidak punya `<base target="_top">`
  (satu-satunya); Storefront `addToCart(...)` menyisipkan nama produk ke
  atribut `onclick` dengan `esc()` — rawan pecah bila nama mengandung kutip.
