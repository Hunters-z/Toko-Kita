# B5 — Laporan Parity Modul HR & Karyawan (G5)

> Pembangun halaman GAS — 2026-11-28. Spek: `gas-build/specs/g5-hr-karyawan.md`.
> File: `google-apps-script/` — `Pegawai.html`, `Absen.html` (dibangun ulang total),
> `Hr.html`, `JadwalShift.html`, `Rekrutmen.html`, `Kontrak.html`, `IzinCuti.html`,
> `SlipGaji.html`, `KaryawanAbsen.html`, `KaryawanRiwayat.html`, `KaryawanProfil.html`,
> `KaryawanIzin.html`, `KaryawanGaji.html`, `KaryawanKlaim.html` (13 baru + 1 dibangun ulang).
> `Code.gs` dan `src/` TIDAK disentuh.

## Kontrak bersama yang diikuti

- Tiap halaman self-contained: seluruh isi `Style.html` disalin verbatim ke `<style>`,
  plus satu blok `<style>` kedua untuk tambahan halaman (`.nav-group`, `.avatar`,
  `.tabs`, dsb.). Tanpa templating `<?!= include() ?>`.
- Helper JS bersama verbatim (`rp`, `esc`, `gas`, `toast`) + `TOKEN` dari URL,
  `navWithToken()` (semua link nav ditulis ulang jadi `?page=X&token=TOKEN`),
  probe auth `gasGetSettings(TOKEN)` → gagal/kosong = redirect `?page=login`,
  logout `gas('logout', TOKEN)`. **Tanpa `localStorage`/`sessionStorage`/cookie.**
- Nav admin lengkap 7 grup sesuai `SHARED-UI.md` §2 (class `active` di halaman kini);
  halaman karyawan memakai nav ringkas: Absen, Riwayat, Profil, POS, Izin, Gaji, Klaim.
- Satu tabel absensi (`absen`) dengan bentuk rekaman G5 §2; selfie diunggah via
  `gasUploadDrive()` (dikompres klien: sisi maks 1024, JPEG ±150 KB) — Sheet hanya
  menyimpan file ID Drive. Jarak dihitung klien (haversine, info saja); server yang
  menolak di luar radius. PIN tidak pernah ditampilkan/plaintext di halaman mana pun.

## Parity per halaman

| # | Halaman GAS | Sumber React | Status | Catatan |
|---|---|---|---|---|
| 1 | `Pegawai.html` (`?page=pegawai`) | `Employees.jsx` | **Sebagian** | Penuh untuk: tambah/ubah pegawai, username unik + format, PIN awal via `setPegawaiPin`, ganti PIN via `changePegawaiPin` (PIN lama wajib bila sudah ada PIN), aktif/nonaktif, tambah peran, kartu pegawai + gaji efektif (kontrak aktif menang), status absen hari ini, riwayat absensi 15 terakhir. **DITAMBAH (perbaikan spek Temuan 5):** pencarian nama/jabatan/username. **Tidak dibuat:** pendaftaran fingerprint/WebAuthn — tertulis di halaman ("Tidak tersedia di versi GAS: pendaftaran sidik jari…"). Badge "Biometrik aktif" dihapus. Catatan: PIN hash lama dipertahankan apa adanya saat edit (server menulis `''` untuk kolom yang hilang — `delete row.pin` akan menghapus PIN; sudah diperbaiki). |
| 2 | `Absen.html` (`?page=absen`) | `Attendance.jsx` + `AbsensiPanel` (admin) | **Sebagian** | **Dibangun ulang total** — file lama memanggil `.all()` untuk simpan (salah) dan tanpa CSS. Kini: tab Hari Ini (kartu per pegawai aktif + Check-in/Check-out selfie + GPS, status Hadir/Terlambat/Izin/Belum absen, statistik) dan Riwayat (tabel foto Drive + Maps, durasi, lembur, lokasi dalam/luar radius, status + catatan), Catat Izin admin (`gasRecordIzinAdmin`), label status lokasi saat buka halaman, ekspor CSV. **DITAMBAH (Temuan 5):** filter nama + tanggal di riwayat. **Tidak dibuat:** fingerprint (tertulis di halaman). Perilaku: bila lokasi toko belum diatur, halaman menampilkan peringatan dan absen jalan tanpa cek radius — **mengikuti server** (`gasCheckIn` hanya mengecek radius bila `officeLat/Lng` terisi; spek §2 menyebut check-in diblokir, server tidak memblokir). |
| 3 | `Hr.html` (`?page=hr`) | `HumanResources.jsx` | **Penuh** | 3 kartu statistik + tabel NIK/Nama/Job Title/Departemen (diturunkan dari jabatan)/Gaji Pokok/Status, baca-saja. **Diperbaiki dari React (Temuan 3 & 6):** menampilkan gaji efektif (kontrak aktif menang, bukan `—`) dan "Karyawan Aktif" memfilter `active !== false`. |
| 4 | `JadwalShift.html` (`?page=jadwal-shift`) | `WorkSchedules.jsx` | **Penuh** | Buat shift (validasi `end > start`, ≥1 hari), hapus shift terproteksi penugasan, tetapkan shift per pegawai per minggu (normalisasi ke Senin, satu shift/minggu mengganti yang lama), hapus penugasan, kalender mingguan (navigasi ‹ › / Minggu ini, grid pegawai × 7 hari). |
| 5 | `Rekrutmen.html` (`?page=rekrutmen`) | `Recruitment.jsx` | **Penuh** | Buat lowongan (Buka/Tutup), tambah pelamar hanya ke lowongan Buka, pindah tahap via dropdown (6 tahap), "Jadikan Pegawai" via `gasRecruitHire` — **PIN awal acak ditampilkan sekali** di kotak khusus + peringatan tidak disimpan; pelamar yang sudah jadi pegawai ber-badge. Tidak ada hapus lowongan/pelamar (sesuai React). |
| 6 | `Kontrak.html` (`?page=kontrak`) | `Contracts.jsx` | **Penuh** | Buat kontrak via `gasCreateContract` (kontrak aktif lama otomatis berakhir), ubah/akhiri via `gasSave`, peringatan "hampir berakhir ≤ 30 hari", urut aktif dulu lalu terbaru, validasi tanggal + gaji ≥ 0, catatan gaji mengikuti kontrak. |
| 7 | `IzinCuti.html` (`?page=izin-cuti`) | `KaryawanIzin.jsx` (tampilan admin) | **Penuh** | Aturan cuti (accrual + batas tahunan via `gasSetSetting`, saldo dihitung ulang), saldo semua pegawai (`gasLeaveBalances`), semua ajuan + Setujui/Tolak (`gasLeaveDecide`, saldo dicek ulang server), ajukan atas nama pegawai (`gasLeaveApply` + `employeeId`), filter status. **DITAMBAH (Temuan 5):** filter status ajuan. **Tidak dibuat:** upload lampiran surat dokter untuk Sakit — tertulis di halaman (di React pun hanya label). |
| 8 | `SlipGaji.html` (`?page=slip-gaji`) | `KaryawanGaji.jsx` (tampilan admin) | **Penuh** | Pilih bulan + `gasPayrollCompute`, tabel slip lengkap (hadir/telat/izin/lembur/pokok/tunjangan/lembur Rp/denda/bonus/potongan/total + sumber kontrak/tarif harian), **bonus & potongan DISIMPAN per pegawai per bulan** via `gasPayrollSetAdjustments` (Temuan 4 diperbaiki), unduh slip `.txt` per pegawai, atur aturan lembur + tarif harian per jabatan (`tk_salaries`). |
| 9 | `KaryawanAbsen.html` (`?page=karyawan-absen`) | `KaryawanAbsen.jsx` | **Sebagian** | Check-in/out diri sendiri (selfie + GPS, server memakai `employeeId` dari sesi — aksi inti jalan penuh tanpa identitas klien), status hari ini, riwayat sendiri. **Sebagian karena celah API (lihat § Celah):** riwayat/status butuh identitas pegawai yang hanya bisa didapat dari param URL `&emp=` atau username yang diketik — bila tidak ada keduanya, tombol absen tetap jalan, riwayat menunggu identitas. Fingerprint tidak tersedia (tertulis di halaman). |
| 10 | `KaryawanRiwayat.html` (`?page=karyawan-riwayat`) | `KaryawanRiwayat.jsx` | **Sebagian** | Langsung tab riwayat (tanpa tab Hari Ini), tabel sama (foto/durasi/lembur/lokasi/status, hanya baris sendiri). **Sebagian karena celah API yang sama:** butuh identitas via `&emp=` atau username; tanpa itu halaman menampilkan form identitas. |
| 11 | `KaryawanProfil.html` (`?page=karyawan-profil`) | `KaryawanProfil.jsx` | **Penuh** | Nama/Username/Jabatan/Departemen/Tgl masuk read-only + ganti PIN via `changePegawaiPin` (verifikasi hash di server). **Bug React diperbaiki (Temuan 2):** tidak lagi membandingkan hash dengan PIN plaintext dan tidak lagi menyimpan PIN baru tanpa hash. Identitas via `&emp=` atau username (celah API yang sama; form PIN butuh `employeeId`). |
| 12 | `KaryawanIzin.html` (`?page=karyawan-izin`) | `KaryawanIzin.jsx` (tampilan pegawai) | **Sebagian** | Kartu saldo cuti (Total/Terpakai/Sisa), form ajuan (durasi live + peringatan saldo untuk cuti), riwayat pemakaian cuti tahun berjalan + riwayat ajuan sendiri. Form ajuan jalan tanpa identitas (server memakai sesi); saldo & riwayat butuh identitas via `&emp=`/username. Lampiran surat dokter tidak tersedia (tertulis di halaman). |
| 13 | `KaryawanGaji.html` (`?page=karyawan-gaji`) | `KaryawanGaji.jsx` (tampilan pegawai) | **Penuh** | Pilih bulan + `gasPayrollCompute` — server memfilter ke pegawai sesi, jadi **tidak butuh identitas klien sama sekali**. Kartu statistik + rincian + unduh slip `.txt`. |
| 14 | `KaryawanKlaim.html` (`?page=karyawan-klaim`) | `ExpenseClaims.jsx` (tampilan pegawai — rute `/karyawan/klaim`, komponen sama dengan `/klaim-pengeluaran`) | **Penuh** | **Menutup celah rute terakhir (verifikasi akhir: 62/63 → 63/63).** Ajukan klaim baru via `gasSubmitClaim` (tanggal + nominal + keterangan + catatan teks) + daftar klaim milik sendiri via `gasGet('tk_expense_claims', TOKEN)` — server memfilter per pegawai, jadi tidak butuh filter klien. Kartu Menunggu / Disetujui / Total Dibayar + badge status Diajukan/Disetujui/Ditolak/Dibayar. **Tanpa** Setujui/Tolak/Bayar (admin saja, di `KlaimPengeluaran.html`). Identitas via `gasMe(TOKEN)` + probe `gasGetSettings` seperti `KaryawanIzin.html`. Nav ringkas karyawan kini menautkan Klaim di semua 6 halaman karyawan; entri `PAGE_MAP` ditambahkan di `Code.gs` (satu-satunya perubahan di `Code.gs`). Lampiran hanya teks + tidak ada ubah/batal setelah diajukan — tertulis di halaman (sama seperti aplikasi utama). |

## Celah API yang ditemukan (butuh keputusan, di luar wewenang halaman)

1. **Tidak ada endpoint "siapa saya".** `Code.gs` tidak menyediakan fungsi yang
   mengembalikan `employeeId`/nama dari token sesi (`gasGetSettings` hanya
   mengembalikan map settings). Akibatnya halaman karyawan tidak bisa mengetahui
   identitas pemilik token dari server — padahal `changePegawaiPin`,
   `gasLeaveBalances` (filter klien), dan riwayat absensi/izin butuh `employeeId`.
   **Solusi sementara yang dipakai halaman:** identitas diambil dari param URL
   `&emp=<employeeId>` bila ada, atau dari username yang diketik pegawai
   (dicocokkan ke daftar pegawai — daftar itu sudah dikembalikan `gasGet`
   tanpa auth). Aksi yang memakai sesi server (`gasCheckIn`/`gasCheckOut`,
   `gasLeaveApply`, `gasPayrollCompute`) tetap jalan penuh tanpa identitas.
   **Rekomendasi:** tambahkan `gasMe(token)` di `Code.gs` (kembalikan
   `{employeeId, name, username, role}` dari `validateSession_`) dan minta halaman
   Login menyertakan `&emp=` saat redirect ke `?page=karyawan-absen`.
2. **`gasGet('pegawai')` mengembalikan hash PIN** (`sha256:…`) ke halaman mana pun
   yang memanggilnya — halaman-halaman ini tidak pernah menampilkannya, tapi
   secara desain hash tidak seharusnya keluar lewat API generik tanpa auth
   (di luar wewenang halaman; dicatat untuk backlog `Code.gs`).
3. **Perbedaan spek vs server (Absen):** spek G5 §2 menyebut check-in diblokir
   bila lokasi toko belum diatur; `gasCheckIn` justru melewati cek radius bila
   `officeLat/Lng` kosong. Halaman mengikuti server + menampilkan peringatan.

## Tes yang dilakukan (tanpa deployment)

- **Struktur HTML** (python `html.parser`, tag berpasangan): 13/13 OK.
- **`node --check` JS inline** tiap file (ekstrak `<script>`): 13/13 lolos.
- **Larangan:** 13/13 bebas `localStorage`/`sessionStorage`/cookie/`credId`/templating.
- **KaryawanKlaim (penutup celah rute, 2026-11-28):** struktur HTML OK, `node --check` JS inline lolos, bebas `localStorage`/`sessionStorage`, blok CSS pertama identik verbatim dengan `Style.html`, `PAGE_MAP` mengandung `karyawan-klaim`, ke-6 file karyawan menautkan `?page=karyawan-klaim`.
- **Mock `google.script.run`** (`/tmp/test_hr.js`, server mock meniru `Code.gs` —
  selfie wajib, radius 100 m dari kantor, satu check-in/hari, terlambat vs 08:00):
  **21/21 asersi lulus**, meliputi: identitas dari `&emp=`, check-in tanpa selfie
  ditolak di klien tanpa panggilan server, check-in dalam radius + `photoFileId`
  dari `gasUploadDrive` diteruskan ke `gasCheckIn`, duplikat check-in ditolak,
  check-out di luar radius ditolak, check-out dalam radius berhasil + durasi,
  haversine klien (7,8 m), `gasPayrollCompute` + render total slip
  Rp 3.592.000 + teks `.txt` (rumus `3.000.000+500.000+52.000+100.000−(50.000+10.000)`).
- **Bug nyata yang ditemukan & diperbaiki saat tes baca-kode:** `delete row.pin`
  di form edit Pegawai akan menghapus hash PIN (server menulis `''` untuk kolom
  yang hilang di `rowToValues_`) — hash kini dipertahankan; PIN baru hanya lewat
  `setPegawaiPin`/`changePegawaiPin`.

## Yang TIDAK bisa dites tanpa deployment GAS sungguhan

- `HtmlService` sungguhan (render file, `?page=` + token di URL, full page load).
- `DriveApp` sungguhan (folder "Toko Kita", file selfie, link `drive.google.com`).
- `getUserMedia` + `navigator.geolocation` di browser nyata (izin kamera/lokasi,
  akurasi GPS HP, fallback unggah file).
- Sesi 12 jam + throttle 5-gagal/5-menit di sisi server, `LockService` antar
  eksekusi bersamaan (duplikat check-in / hire ganda).
- `SpreadsheetApp` sungguhan (bentuk baris, kolom JSON `days`, `gasSave` pegawai
  menolak PIN non-hash, `gasPayrollCompute` menulis sheet `gaji`).
- Zona waktu server (`Utilities.formatDate`, `todayStr_`) vs tanggal klien.
- Alur ujung-ke-ujung: Login pegawai → redirect `?page=karyawan-absen&token=…`
  (halaman Login dibuat builder lain; param `&emp=` belum tentu disertakan),
  dan sinkron React (`gas-adapter.js`) untuk sheet baru (`tk_contracts`,
  `tk_shifts`, `tk_leaves`, `tk_salaries`, `tk_recruitment_*`).
