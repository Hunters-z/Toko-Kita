# Parity B6 — Sistem (G6) — GAS vs React

Dibuat 2026-11-28. Spek: `gas-build/specs/g6-sistem-dan-konvensi.md`.
Kontrak UI: `gas-build/SHARED-UI.md` (Style.html dark-oranye verbatim di tiap
halaman, nav berkelompok, helper JS bersama, token lewat URL, tanpa
`localStorage`/`sessionStorage`/cookie). API: `gas-build/API-SERVER.md`.
`Code.gs` TIDAK disentuh; tidak ada file di `src/` yang disentuh.

Status per halaman: **penuh** / **sebagian** (+ alasan) / **tidak dibuat**.

## Ringkasan

| Halaman GAS | React | Status |
|---|---|---|
| `Login.html` | `Login.jsx` | Sebagian |
| `Pengaturan.html` | `Settings.jsx` | Sebagian |
| `JejakAudit.html` | `AuditTrail.jsx` | Penuh (lebih: log di server) |
| `Proyek.html` | `Projects.jsx` | Sebagian (+ pencarian/filter) |
| `Timesheet.html` | `Timesheets.jsx` | Sebagian (+ pencarian/filter, kolom pegawai) |
| `Perawatan.html` | `Maintenance.jsx` | Sebagian (+ pencarian/filter, penanda terlambat) |
| `Perbaikan.html` | `Repairs.jsx` | Sebagian (+ pencarian/filter) |
| `Armada.html` | `Fleet.jsx` | Sebagian (+ pencarian/filter, penanda jatuh tempo) |
| `Helpdesk.html` | `Helpdesk.jsx` | Sebagian (+ pencarian/filter) |
| `Index.html` (diperbarui) | — (landing) | Penuh |
| ComingSoon | `ComingSoon.jsx` | Tidak dibuat (mati, sesuai spek) |

## Catatan lintas halaman

- **Guard admin.** Sesuai spek, guard rute = ada sesi admin (matriks
  `permissions.js` tidak dipakai). Karena `Code.gs` tidak menyediakan endpoint
  info-sesi dan `gasGet`/`gasSave`/`gasDelete` tidak menerima token sama sekali,
  guard diimplementasikan di klien: tiap halaman terproteksi memanggil
  `gasAuditLog(TOKEN, {})` sebagai probe — fungsi itu khusus admin, jadi sesi
  pegawai/portal/token palsu ditolak dan halaman mengarah ke `?page=login`.
  Batas jujur: ini guard klien; siapa pun yang memanggil `gasSave`/`gasDelete`
  langsung dari `google.script.run` tetap bisa menulis sheet tanpa sesi.
  Memperbaikinya butuh mengubah `Code.gs` (di luar tugas ini).
- **Audit modul generik.** Keenam modul tidak tercatat di audit — sama seperti
  React (modul React lewat `erpModulesStore.js`, bukan `saveDB`). Server GAS
  juga tidak mengekspos `logAudit_` ke halaman. Ditulis di tiap halaman.
- **Pencarian/filter.** Keenam modul mendapat pencarian/filter sederhana yang
  tidak ada di React — perbaikan kecil yang diizinkan tugas ini.
- **Token lewat URL** di semua link nav (`navWithToken()`); logout memanggil
  `gas('logout', TOKEN)` lalu ke `?page=login`. Tanpa `localStorage`.

## Login.html — Sebagian

- Penuh: 2 tab Admin/Karyawan persis `Login.jsx`; PIN hash di server; PIN
  default 1234 tidak membuat sesi — tampil form ganti PIN wajib, lalu login
  ulang otomatis dengan PIN baru; lockout 5× salah → 5 menit (server,
  `tk_login_attempts`); sesi 12 jam; redirect admin → `?page=dashboard&token=…`,
  pegawai → `?page=karyawan-absen&token=…`; pesan error bahasa awam.
- Sebagian / batas:
  - **Ganti PIN wajib pegawai kemungkinan gagal di server** (ditemukan saat
    membangun, `Code.gs` tidak diubah): `changePegawaiPin` di `Code.gs`
    memanggil `requireAuth_(token, …)`, padahal `loginPegawai` yang
    mengembalikan `mustChangePin` tidak membuat sesi/token — jadi pegawai yang
    wajib ganti PIN tidak punya token untuk dikirim. Halaman tetap mencoba,
    lalu menampilkan pesan jujur: minta admin mengatur PIN baru lewat menu
    Pegawai (`setPegawaiPin`). Alur admin tidak kena masalah ini
    (`changeAdminPin` mengizinkan token kosong saat setup pertama).
  - Tidak ada auto-redirect bila sudah login (React me-redirect `/login` bila
    ada sesi) — tidak ada endpoint info-sesi di `Code.gs` untuk memeriksanya.
  - Tidak ada migrasi PIN plaintext di klien — migrasi terjadi di server saat
    `loginPegawai` berhasil (sesuai `Code.gs`).
  - Tidak ada login sidik jari/WebAuthn (ditulis di halaman).

## Pengaturan.html — Sebagian

- Penuh (5 kartu seperti `Settings.jsx`):
  1. **Toko** — `shopName`, toggle PPN 11% (`ppnOn`), `shiftStart`; simpan
     langsung per perubahan via `gasSetSetting`.
  2. **Lokasi absensi** — `officeRadius` 10–2000 m, tombol "Ambil posisi toko
     sekarang" (Geolocation browser) → `officeLat`/`officeLng`; tanpa posisi,
     cek lokasi dilewati.
  3. **PIN Admin** — peringatan PIN default; form PIN lama + baru + konfirmasi
     → `changeAdminPin`; PIN 4–6 angka, bukan 1234.
  4. **Backend Data** — info saja: backend GAS adalah Sheet ini sendiri.
  5. **Koneksi GAS** — tampilkan URL Web App ini + tombol Uji Koneksi
     (`?action=ping` via `fetch`) + unduh backup JSON via `gasAll()`.
- Sebagian / batas:
  - Kartu Backend Data: pilihan Lokal/Supabase/MySQL + kredensial + Uji
    Koneksi/Sinkron backend **tidak dibuat** — tidak relevan di GAS (datanya
    memang sudah di Sheet); ditulis di halaman.
  - Kartu Koneksi GAS: URL Web App tidak bisa diubah dari sini (di React
    `gasUrl` disimpan di `db.settings`); riwayat sinkron terakhir (baris
    ditarik/didorong) tidak tersedia — status itu disimpan di browser React,
    bukan di Sheet. Tombol "Sinkronkan Sekarang" tidak ada di sini karena
    sinkron dijalankan dari aplikasi React (`gas-adapter.js`); kontrak
    sinkron (`?action=all` + `replace`) tidak diubah.
  - Status "PIN masih default" tidak bisa dicek dari halaman (hash PIN tidak
    pernah dikirim ke browser) — halaman hanya menampilkan peringatan umum.
  - Ekspor backup JSON tersedia (via `gasAll()`); impor backup JSON dan reset
    database **tidak tersedia** di versi GAS (ditulis di halaman).
  - `gasSaveWebsiteSettings` tidak dipakai di halaman ini — pengaturan website
    milik halaman Website/CMS (G4), bukan `Settings.jsx`.

## JejakAudit.html — Penuh (lebih dari React di satu hal)

- Penuh: filter tanggal dari/sampai + dropdown Pengguna/Aksi/Entitas (opsi dari
  nilai distinct di log) + Reset filter + Hapus log (`gasClearAuditLog`, pakai
  `window.confirm`); kartu per entri (`Badge` aksi + entitas + `entityId`
  monospace + detail + `fmtWaktu` id-ID + `user (role)`); footer "Menampilkan
  X dari Y entri"; maks 500 entri (server).
- Lebih dari React: log tersimpan di Sheet `tk_audit_log` di **server**, bukan
  lokal per browser — jadi tidak hilang bila data browser dibersihkan dan
  mencatat aktivitas semua perangkat. Peringatan React soal "log lokal"
  diganti dengan penjelasan ini.
- Batas: modul Proyek/Timesheet/Perawatan/Perbaikan/Armada/Helpdesk tidak
  tercatat otomatis (sama seperti React); hapus log tidak butuh konfirmasi PIN
  (sama seperti React). Filter diterapkan di klien sesudah satu kali muat
  (server juga mendukung filter via `gasAuditLog`, tidak dipakai agar opsi
  dropdown tetap lengkap).

## Proyek.html — Sebagian (+ pencarian/filter)

- Penuh: tambah proyek (nama wajib, owner, deadline, status Baru/Berjalan/
  Selesai/Ditunda, deskripsi); tugas per proyek (tambah, ubah status
  Belum/Dikerjakan/Selesai via Select, hapus); hitungan `x/y tugas selesai`;
  hapus proyek + semua tugas (confirm); sheet `tk_projects`, id `prj…`,
  kolom `tasks` JSON.
- Tambahan GAS: pencarian teks + filter status.
- Sebagian: edit proyek setelah disimpan tidak ada (sama seperti React —
  nama/owner/tenggat/status tidak bisa diubah); tidak ada audit otomatis.

## Timesheet.html — Sebagian (+ pencarian/filter, kolom pegawai)

- Penuh: tambah catatan (proyek wajib dari dropdown `tk_projects`, tugas teks
  bebas, tanggal default hari ini, jam step 0.5, keterangan); `projectName`
  disalin saat simpan; ringkasan total jam + jumlah catatan + akumulasi 2
  proyek pertama; peringatan bila belum ada proyek; hapus (confirm); sheet
  `tk_timesheets`, id `ts…`.
- Tambahan GAS: kolom `employeeId` (opsional, sesuai `SKEMA-SHEETS.md` —
  di React siapa pencatat tidak terekam); pencarian teks + filter proyek +
  filter tanggal.
- Sebagian: edit catatan tidak ada (sama seperti React); tidak ada audit
  otomatis.

## Perawatan.html — Sebagian (+ pencarian/filter, penanda terlambat)

- Penuh: tambah peralatan (nama wajib, lokasi, interval hari, perawatan
  berikutnya); catat perawatan (catatan + tanggal, default hari ini);
  `nextDate` otomatis maju `intervalDays` dari tanggal perawatan; riwayat
  terbaru dulu; hapus peralatan + riwayat (confirm); sheet `tk_maintenance`,
  id `mnt…`, kolom `history` JSON, riwayat `his…`.
- Tambahan GAS: pencarian teks + filter jadwal + badge "Terlambat" bila
  `nextDate` sudah lewat.
- Sebagian: edit peralatan tidak ada, hapus satu riwayat tidak ada (sama
  seperti React); tidak ada audit otomatis.

## Perbaikan.html — Sebagian (+ pencarian/filter)

- Penuh: tambah perbaikan (barang + keluhan wajib, pelanggan, biaya Rp,
  status default Diterima, tanggal otomatis hari ini); ubah status via Select
  inline; ubah biaya via Input inline; ringkasan total biaya status Selesai +
  "x dari y catatan"; hapus (confirm); sheet `tk_repairs`, id `rep…`.
- Tambahan GAS: pencarian teks + filter status.
- Sebagian: tidak ada audit otomatis.

## Armada.html — Sebagian (+ pencarian/filter, penanda jatuh tempo)

- Penuh: tambah kendaraan (plat wajib, otomatis huruf besar, jenis, tahun,
  km, servis berikutnya, biaya/bulan); ubah km + servis berikutnya via Input
  inline; ringkasan total biaya operasional/bulan + jumlah kendaraan; grid
  2 kolom, plat monospace, badge servis; hapus (confirm); sheet `tk_fleet`,
  id `flt…`.
- Tambahan GAS: pencarian teks + filter servis + badge "Jatuh tempo" bila
  `nextService` sudah lewat.
- Sebagian: tidak ada audit otomatis.

## Helpdesk.html — Sebagian (+ pencarian/filter)

- Penuh: buat tiket (pelapor + judul wajib, prioritas Rendah/Sedang/Tinggi
  default Sedang, deskripsi, status default Baru, tanggal otomatis hari ini);
  ubah status via Select; balas (nama penjawab default "Admin", teks, `at`
  ISO); ringkasan tiket terbuka + total; hapus tiket + balasan (confirm);
  sheet `tk_helpdesk`, id `tkt…`, kolom `replies` JSON, balasan `rpl…`.
- Tambahan GAS: pencarian teks + filter status + filter prioritas.
- Sebagian: edit tiket tidak ada, assignee tidak ada (sama seperti React);
  tidak ada audit otomatis.

## Index.html (diperbarui) — Penuh

- Landing/router baru mengikuti SHARED-UI (tema dark-oranye Style.html
  verbatim, bukan tema terang-biru lama): hero + 3 kartu — Login
  (`?page=login`), Dasbor admin (`?page=dashboard`, dengan catatan butuh
  login — tanpa sesi diarahkan ke Login), Toko Online (`?page=store`).
- Index tetap halaman publik: tidak memuat data (`0× google.script.run`),
  tidak butuh login/token. Link modul lama (POS/Inventori/CMS/Absen) dihapus
  dari landing — modul-modul itu tetap bisa dibuka lewat nav admin sesudah
  login.

## ComingSoon — Tidak dibuat

- `ComingSoon.jsx` adalah dead code (tidak ada rute/komponen yang
  menggunakannya; teksnya usang soal modul HR yang sudah ada sebagai halaman
  sendiri). Sesuai spek G6 §A.10 dan instruksi tugas: tidak dibuat.

## Tes yang dilakukan

- `node --check` pada JS inline tiap file (10/10 lolos; Index tidak punya
  `<script>`).
- Struktur HTML tiap file dicek dengan `python html.parser` (tag berpasangan,
  0 error).
- Mock `google.script.run` minimal di `/tmp/mock_g6.js` (Node `vm`, meniru
  semantik `Code.gs` yang relevan): **11/11 cek lolos** — login PIN default
  1234 → panel ganti PIN tampil → ganti ke 5678 → redirect
  `?page=dashboard&token=…`; lockout: percobaan ke-6 sesudah 5× PIN salah
  ditolak; Proyek: guard lolos + tambah proyek tersimpan + tambah tugas +
  ubah status tugas jadi Selesai + hapus proyek; Proyek tanpa token →
  redirect `?page=login`.
- Dicek: tidak ada `localStorage`/`sessionStorage` di 10 file; `Code.gs`
  tidak disentuh (mtime 12:59, sebelum penulisan 13:04); tidak ada file
  `src/` yang disentuh.

## Yang TIDAK bisa dites tanpa deployment GAS sungguhan

- Perilaku nyata `HtmlService` (file HTML belum dibuat), `DriveApp`,
  `Session.getActiveUser()`, zona waktu server, `LockService` antar-eksekusi
  bersamaan, dan sinkron ujung-ke-ujung dengan aplikasi React
  (`gas-adapter.js`).
- Alur ganti PIN wajib **pegawai** (kemungkinan gagal server, lihat bagian
  Login di atas) hanya bisa dibuktikan melawan `Code.gs` sungguhan.
- Geolocation di Pengaturan (butuh izin lokasi browser), `fetch ?action=ping`
  (butuh URL Web App ter-deploy), dan `gasAll()` untuk backup (butuh Sheet
  sungguhan).
- Guard admin klien (`gasAuditLog` sebagai probe) belum dibuktikan menolak
  sesi pegawai/portal sungguhan — hanya ditolaknya token kosong/palsu oleh
  mock.
- Tampilan visual (render CSS dark-oranye + nav berkelompok) belum dicek di
  browser.
