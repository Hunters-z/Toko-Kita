# G5 — Spek Modul HR & Karyawan (Google Apps Script)

> Inventarisasi dari project utama Toko-Kita (React SPA, `src/`). **Hanya baca + tulis spek — tidak ada file `src/` atau `google-apps-script/` yang diubah.**
> Sumber: `src/pages/Employees.jsx`, `Attendance.jsx`, `HumanResources.jsx`, `WorkSchedules.jsx`, `Recruitment.jsx`, `KaryawanAbsen.jsx`, `KaryawanRiwayat.jsx`, `KaryawanProfil.jsx`, `KaryawanIzin.jsx`, `KaryawanGaji.jsx`, `Contracts.jsx` (pendukung gaji), `src/components/AbsensiPanel.jsx`, `src/lib/hr.js`, `src/lib/absen.js`, `src/lib/auth.js`, `src/lib/session.js`, `src/lib/store.js`, `src/lib/erpModulesStore.js`, `src/lib/gas-adapter.js`, rute di `src/App.jsx`.
> Tanggal inventarisasi: 2026-11-28.

## 0. Peta rute & peran

| Rute | Halaman | Peran |
|---|---|---|
| `/pegawai` | 1. Pegawai (`Employees.jsx`) | admin |
| `/absen` | 2. Absensi admin (`Attendance.jsx` → `AbsensiPanel` mode `admin`) | admin |
| `/hr` | 3. Human Resources (`HumanResources.jsx`) | admin |
| `/jadwal-shift` | 4. Jadwal Kerja / Shift (`WorkSchedules.jsx`) | admin |
| `/rekrutmen` | 5. Rekrutmen (`Recruitment.jsx`) | admin |
| `/kontrak` | 6. Kontrak Pegawai (`Contracts.jsx`) — pendukung gaji, bukan di daftar tugas tapi wajib karena gaji mengambil dari sini | admin |
| `/izin-cuti` (admin) / `/karyawan/izin` (pegawai) | 7. Izin / Cuti (`KaryawanIzin.jsx`, halaman yang sama, tampilan menyesuaikan sesi) | admin + pegawai |
| `/slip-gaji` (admin) / `/karyawan/gaji` (pegawai) | 8. Slip Gaji (`KaryawanGaji.jsx`, halaman yang sama) | admin + pegawai |
| `/karyawan/absen` | 9. Absen Karyawan (`KaryawanAbsen.jsx` → `AbsensiPanel` mode `pegawai`) | pegawai |
| `/karyawan/riwayat` | 10. Riwayat Absensi (`KaryawanRiwayat.jsx` → `AbsensiPanel` mode `pegawai`, `onlyHistory`) | pegawai |
| `/karyawan/profil` | 11. Profil Karyawan (`KaryawanProfil.jsx`) | pegawai |

Hak akses pegawai (route guard, `session.js` `ROLE_PERMISSIONS`): `karyawan` hanya boleh `/karyawan/absen`, `/karyawan/riwayat`, `/karyawan/izin`, `/karyawan/gaji`, `/karyawan/profil`; `kasir` (role mengandung "kasir") ditambah `/karyawan/pos`. Admin boleh semua (`*`). Halaman karyawan yang tidak punya sesi pegawai valid menampilkan kartu "Sesi tidak valid" + tautan ke `/login`.

## 0.1. Tabel data (asal di project utama → usulan Sheet GAS)

| Data | Asal di project utama | Usulan Sheet GAS |
|---|---|---|
| Pegawai | `db.employees` (DB utama `toko_kita_db_v1`) | `Pegawai` (sudah ada di `gas-adapter.js`: sheet `pegawai`) |
| Absensi | `tk_attendance` (localStorage terpisah — **bukan** `db.attendance`) | `Absensi` (baru; sheet `absen` yang lama memetakan `db.attendance`, lihat Temuan 1) |
| Kontrak | `tk_contracts` via `erpModulesStore` (field di DB utama) | `Kontrak` |
| Shift + penugasan | `tk_schedules` via `erpModulesStore` | `Shift` + `PenugasanShift` |
| Rekrutmen | `tk_recruitment` via `erpModulesStore` | `Lowongan` + `Pelamar` |
| Izin/cuti | `tk_leaves` (localStorage terpisah) | `IzinCuti` |
| Saldo + aturan cuti | `tk_leave_balances` via `erpModulesStore` | `SaldoCuti` (+ aturan di `PengaturanHR`) |
| Tarif gaji harian | `tk_salaries` (localStorage terpisah, objek `{role: tarif}`) | `TarifGaji` |
| Aturan lembur | `tk_overtime_rules` via `erpModulesStore` | `PengaturanHR` |
| Pengaturan toko | `db.settings` | `Pengaturan` (sheet) — kecuali `pinSalt`, lihat § Keamanan |

Catatan: key `tk_hr` terdaftar di `erpModulesStore.js` (`MODULE_KEYS`) tapi **tidak dipakai oleh modul mana pun** — tidak ada data yang perlu dipindah dari `tk_hr`. `gas-adapter.js` saat ini hanya menyinkronkan sheet `pegawai` dan `absen` (dari `db.attendance`); `tk_leaves` dan `tk_salaries` **tidak ikut sinkron** (dinyatakan eksplisit di komentar adapter).

## 0.2. Aturan keamanan lintas modul (wajib dipertahankan di GAS)

- **PIN tidak pernah plaintext.** Yang tersimpan: hash `sha256:<hex>` dari `SHA-256(salt + ":" + pin)` (`session.js`). Salt acak 16 byte (hex) per toko di `settings.pinSalt`. PIN lama yang masih plaintext tetap diterima sekali saat login lalu langsung dimigrasi ke hash (`migrateLegacyPins`).
- **PIN 4–6 angka, tidak boleh `1234`** (PIN default). PIN baru tidak boleh sama dengan PIN lama. Login berhasil dengan PIN `1234` **tidak membuat sesi** — pengguna diarahkan ke form ganti PIN dan baru bisa masuk setelah menggantinya (`mustChangePin`).
- **PIN tidak pernah ditampilkan / dimuat ke form.** Form edit pegawai sengaja mengosongkan PIN; ganti PIN hanya lewat jalur khusus yang meminta PIN lama.
- **Sesi 12 jam.** Sesi admin (`tk_admin_session`) dan pegawai (`tk_session`) menyimpan `loginAt`; sesi lebih dari 12 jam dianggap kedaluwarsa dan dihapus, paksa login ulang. Sesi pegawai juga batal bila pegawainya sudah tidak ada di database atau masih memakai PIN default.
- **Throttle login PIN.** 5 kali PIN salah berturut-turut → kunci login itu selama 5 menit. Cakupan kunci: `admin` atau `pegawai:<username>` (key `tk_login_attempts`). Di project utama ini hanya pengunci di sisi klien (bisa dihapus lewat DevTools) — **di GAS throttle wajib di sisi server** (catat percobaan gagal di Sheet/`PropertiesService`, bukan di `localStorage`).
- **Sinkron GAS tidak boleh menimpa kredensial** (`gas-adapter.js`): baris pegawai dari Sheets tidak boleh menimpa `pin`/`credId` lokal; pegawai baru dari Sheets dibuang `pin`/`credId`-nya (tidak bisa login sampai admin mengatur PIN). Perubahan PIN mengalir satu arah: lokal → Sheets.
- **Username unik** (case-insensitive) di seluruh pegawai; format `^[a-zA-Z0-9._-]{3,}$` (min. 3 karakter).

---

## 1. Pegawai — `/pegawai` (`Employees.jsx`, admin)

**Tujuan:** master data pegawai + pengaturan peran (role) + akses login pegawai + pendaftaran fingerprint + rekap absensi hari ini.

**Tabel & field penting — `employees`:**

| Field | Keterangan |
|---|---|
| `id` | `'e' + Date.now()` |
| `name` | wajib diisi |
| `role` | jabatan, dipilih dari daftar peran (`settings.roles`, default `Kasir, Gudang, Manager`); peran baru bisa ditambah dari halaman ini |
| `department` | teks bebas (datalist dari departemen yang sudah ada) |
| `hireDate` | tanggal masuk (dipakai accrual cuti & perhitungan masa kerja) |
| `contractType` | `Tetap` / `Kontrak` / `Magang` |
| `baseSalary`, `allowance` | gaji pokok + tunjangan (Rp/bulan) di data pegawai; **kalah** dari kontrak aktif bila ada (lihat §6/§8) |
| `phone`, `address` | kontak |
| `username` | unik, format di §0.2; pegawai seed tanpa username otomatis diberi username dari nama depan saat migrasi PIN |
| `pin` | **hanya hash SHA-256** (`sha256:<hex>`), tidak pernah plaintext |
| `credId` | ID kredensial WebAuthn (fingerprint); `null` bila belum daftar |
| `active` | `true` / `false`; pegawai nonaktif tidak muncul di daftar absen dan gaji |
| `mustChangePin` | `true` bila PIN masih default `1234` |

**Aksi utama:**
- Tambah pegawai (nama wajib; username unik; PIN 4–6 angka, bukan `1234`; PIN langsung di-hash via `migrateLegacyPins` setelah simpan).
- Ubah pegawai (PIN **tidak** disentuh di form edit — kunci `pin` dibuang dari data edit agar tidak tertimpa string kosong; bila ada kontrak aktif, tampil peringatan bahwa gaji mengikuti kontrak dan diubah lewat menu Kontrak).
- Atur akses login ("Akses login"): isi/ubah username + PIN. Bila pegawai sudah punya PIN, wajib isi PIN lama + PIN baru (`changePegawaiPin`); bila belum punya, isi PIN awal (langsung di-hash). PIN tidak pernah ditampilkan.
- Nonaktifkan / aktifkan kembali pegawai.
- Daftar fingerprint: `registerFingerprint(emp)` (WebAuthn, lihat §12 — TIDAK BISA di GAS).
- Tambah peran baru (nama peran disimpan ke `settings.roles`).

**Tampilan:** kartu per pegawai (avatar inisial, nama, jabatan · departemen · tanggal masuk, gaji efektif, HP), badge status hari ini (Hadir jam masuk / Belum absen / Nonaktif), badge "Biometrik aktif" bila `credId` ada, tombol Ubah / Akses login / Aktifkan-Nonaktifkan, keterangan username + alamat. Di bawah: "Riwayat absensi terbaru" (15 terakhir, nama + jam masuk/pulang + metode PIN/Fingerprint).

**Filter/pencarian:** **tidak ada** — daftar penuh tanpa pencarian/filter.

**Validasi penting:** nama wajib; username unik & format; PIN 4–6 angka dan bukan `1234`; gaji disimpan sebagai angka (`Number(...)`, default 0).

---

## 2. Absensi (admin) — `/absen` (`Attendance.jsx` → `AbsensiPanel.jsx` mode `admin`)

**Tujuan:** admin melihat absensi semua pegawai hari ini, mencatat absen masuk/pulang (dengan selfie + GPS), mencatat izin, dan melihat riwayat lengkap.

**Tabel & field penting — `tk_attendance` (rekaman absensi):**

| Field | Keterangan |
|---|---|
| `id` | `att_...` |
| `employeeId` | relasi ke `employees.id` |
| `date` | `YYYY-MM-DD` (tanggal lokal) |
| `checkIn`, `checkOut` | ISO timestamp; `checkOut` `null` sampai pulang |
| `status` | `hadir` / `terlambat` / `izin` |
| `note` | keterangan (dipakai untuk izin) |
| `lateMinutes` | menit keterlambatan check-in (0 bila tepat waktu) |
| `photoIn`, `photoOut` | selfie JPEG (data URL, dikompres ~150 KB, sisi maks 1024 — `kompresFoto`, `lib/absen.js`) |
| `latIn`, `lngIn`, `distIn` | koordinat + jarak (meter) dari kantor saat masuk |
| `latOut`, `lngOut`, `distOut` | sama, saat pulang |

Pengaturan terkait (di `db.settings`): `officeLat`, `officeLng`, `officeRadius` (default 100 m), `shiftStart` (default `08:00`).

**Aksi utama / alur:**
- Check-in: tombol per pegawai (kartu "Hari Ini"). Wajib selfie dulu (dialog kamera `getUserMedia` `facingMode: user`, fallback unggah file dari galeri) lalu cek lokasi: `navigator.geolocation` (`enableHighAccuracy`, timeout 12 dtk). **Di luar radius kantor → absen ditolak** dengan pesan jarak. Bila lokasi toko belum diatur (`officeLat` null) check-in diblokir ("minta admin atur di Pengaturan → Lokasi absensi"). Satu check-in per pegawai per hari (duplikat ditolak).
- Keterlambatan otomatis: check-in lewat jam mulai shift pegawai hari itu → status `terlambat` + `lateMinutes`. Jam mulai shift dari penugasan shift (§4, `shiftForEmployeeOn`); bila pegawai tidak punya shift hari itu, pakai jam global `settings.shiftStart`.
- Check-out: hanya bila ada check-in hari itu yang belum ditutup; wajib selfie + cek lokasi lagi; toast menampilkan total durasi kerja.
- Catat Izin (admin, dialog): pilih pegawai + tanggal + keterangan → rekaman `status: 'izin'`, `checkIn/checkOut: null`, `lateMinutes: 0`. Izin tidak dihitung sebagai hadir dan tidak memotong gaji pokok kontrak (tapi dihitung `izin` di slip gaji, unpaid — lihat §8).
- Riwayat (tab): tabel Foto (thumbnail selfie masuk/pulang) · Tanggal · Pegawai · Masuk · Keluar · Durasi · Lembur (jam, dihitung dari durasi kerja di atas jam normal shift/aturan — `overtimeHoursForRecord`) · Lokasi (badge dalam/luar radius + tautan Google Maps masuk/pulang) · Status (badge + catatan). Status lokasi dicek saat halaman dibuka (label "Lokasi OK …" / "Anda … dari toko").

**Filter/pencarian:** **tidak ada** filter tanggal/pegawai di riwayat — hanya 2 tab (Hari Ini / Riwayat), urutan terbaru dulu.

**Validasi penting:** lokasi wajib di dalam radius; selfie wajib (tidak ada absen tanpa foto); satu rekaman per pegawai per hari; pegawai nonaktif tidak tampil di kartu hari ini; sesi pegawai tidak valid → kartu "Sesi tidak valid".

---

## 3. Human Resources — `/hr` (`HumanResources.jsx`, admin)

**Tujuan:** ringkasan SDM baca-saja dari data pegawai nyata (`db.employees`). Bukan halaman CRUD — tambah/edit pegawai, kontrak, dan rekrutmen milik halaman lain.

**Tabel & field:** hanya `employees` (nama, `id` sebagai NIK, `role`). Departemen **diturunkan** dari jabatan via peta `kasir → Operasional`, `gudang → Logistik & Gudang`, `manager → Manajemen`; jabatan tak dikenal memakai nama jabatannya sendiri sebagai departemen. Kolom Gaji Pokok menampilkan `—` (tarif gaji dihitung dari absensi di Slip Gaji, bukan dari data pegawai — klaim ini di komentar file bertentangan dengan `Employees.jsx` yang menyimpan `baseSalary` di pegawai; lihat Temuan 3).

**Tampilan:** 3 kartu statistik (Total Karyawan, Departemen, Karyawan Aktif) + tabel NIK · Nama · Job Title · Departemen · Gaji Pokok (`—`) · Status (selalu badge "Aktif").

**Filter/pencarian:** tidak ada. **Aksi:** tidak ada (baca-saja).

**Validasi / catatan:** kartu "Karyawan Aktif" memakai `employees.length` mentah (tidak memfilter `active === false`) sehingga pegawai nonaktif tetap terhitung aktif — jangan ditiru di GAS; filter `active !== false`.

---

## 4. Jadwal Kerja / Shift — `/jadwal-shift` (`WorkSchedules.jsx`, admin)

**Tujuan:** definisi shift, penugasan shift per pegawai per minggu, dan kalender jadwal mingguan. Dipakai absensi (jam mulai shift → keterlambatan) dan slip gaji (durasi normal shift → lembur).

**Tabel & field penting — `tk_schedules` (`{shifts, assignments}`):**

| Tabel | Field |
|---|---|
| `shifts` | `id` (`sh_...`), `name` (cth. Pagi/Sore/Malam), `start`/`end` (`HH:MM`), `days` array angka 0=Senin … 6=Minggu (default `[0,1,2,3,4]`) |
| `assignments` | `id` (`asg_...`), `employeeId`, `shiftId`, `weekStart` (tanggal Senin minggu penugasan, dinormalisasi via `mondayOf()`) |

**Aksi utama:**
- Buat shift: nama wajib; jam selesai harus setelah jam mulai; minimal 1 hari kerja.
- Hapus shift: **ditolak bila masih dipakai penugasan** ("hapus penugasannya dulu"). Tidak ada ubah shift (hanya buat + hapus).
- Tetapkan shift per pegawai per minggu: pilih pegawai (hanya yang aktif) + shift + tanggal apa pun di minggu itu (dinormalisasi ke Senin). **Satu pegawai satu shift per minggu** — menetapkan lagi untuk minggu yang sama mengganti penugasan sebelumnya.
- Hapus penugasan per baris.
- Kalender mingguan: navigasi minggu (‹ ›, "Minggu ini"), grid pegawai × 7 hari; sel menampilkan nama + jam shift bila hari itu termasuk `days` shift yang ditugaskan, selain itu `—`.

**Filter/pencarian:** navigasi minggu saja; tidak ada pencarian pegawai.

**Validasi penting:** `end > start`; `days` tidak kosong; penugasan wajib pegawai + shift + minggu; penghapusan shift terproteksi referensi.

---

## 5. Rekrutmen — `/rekrutmen` (`Recruitment.jsx`, admin)

**Tujuan:** lowongan + pipeline pelamar sampai diterima dan diubah menjadi pegawai.

**Tabel & field penting — `tk_recruitment` (`{jobs, applicants}`):**

| Tabel | Field |
|---|---|
| `jobs` | `id` (`job_...`), `title` (wajib), `department`, `salaryOffer` (Rp/bulan, angka), `status` (`Buka`/`Tutup`), `createdAt` |
| `applicants` | `id` (`apl_...`), `jobId`, `name` (wajib), `phone`, `notes` (catatan CV: pengalaman, pendidikan), `stage`, `employeeId` (`null` sampai diangkat), `createdAt` |

Tahapan pipeline (`PIPELINE_STAGES`, `hr.js`): `Lamar → Seleksi Berkas → Wawancara → Tawaran → Diterima → Ditolak`.

**Aksi utama / alur:**
- Buat lowongan (judul wajib) → status `Buka`; tombol Tutup/Buka lagi per lowongan. Jumlah pelamar per lowongan ditampilkan.
- Tambah pelamar: hanya ke lowongan yang masih `Buka` (bila tidak ada lowongan terbuka, form diblokir dengan pesan); nama wajib.
- Pindah tahap pelamar lewat dropdown per baris (bebas maju/mundur, tanpa validasi urutan).
- "Jadikan pegawai" (muncul bila tahap `Diterima` dan belum punya `employeeId`): membuat `employees` baru — `role` = judul lowongan, `department` = departemen lowongan, `hireDate` = hari ini, `contractType` = `Kontrak`, `baseSalary` = `salaryOffer`, `allowance` = 0, `username` otomatis dari nama (huruf kecil, non-alfanumerik → `.`, ditambah angka bila bentrok), **PIN awal acak 4 digit (bukan `1234`)** yang langsung di-hash (`migrateLegacyPins`); pelamar ditandai `stage: 'Diterima'`, `employeeId` terisi, badge "Sudah jadi pegawai". Admin harus menyampaikan PIN awal itu ke pegawai dan memintanya segera mengganti.

**Filter/pencarian:** tidak ada (daftar lowongan + pipeline penuh). **Hapus:** tidak ada hapus lowongan/pelamar di UI.

**Validasi penting:** judul lowongan & nama pelamar wajib; pelamar hanya untuk lowongan `Buka`; bila lowongan sudah tidak ada, pengangkatan ditolak.

---

## 6. Kontrak Pegawai — `/kontrak` (`Contracts.jsx`, admin; pendukung gaji)

**Tujuan:** kontrak kerja pegawai; kontrak aktif adalah **satu-satunya sumber kebenaran gaji** di Slip Gaji (`effectivePay`, `hr.js`).

**Tabel & field — `tk_contracts`:**

| Field | Keterangan |
|---|---|
| `id` | `ct_...` |
| `employeeId` | relasi ke pegawai (hanya pegawai aktif di dropdown) |
| `type` | `Tetap` / `Kontrak` / `Magang` |
| `startDate` | wajib; `endDate` boleh kosong (`null` = tanpa batas waktu, untuk Tetap) |
| `baseSalary`, `allowance` | Rp/bulan, tidak boleh negatif |
| `status` | tersimpan `aktif`/`berakhir`; berakhir juga dihitung otomatis bila `endDate` sudah lewat (`isContractEnded`) |
| `createdAt` | ISO timestamp |

**Aksi utama:** buat kontrak; ubah kontrak; akhiri kontrak (set `status: 'berakhir'`). **Satu pegawai hanya punya satu kontrak aktif** — kontrak baru otomatis mengakhiri kontrak aktif lama pegawai yang sama. Peringatan "Kontrak hampir berakhir (≤ 30 hari)" (`EXPIRING_SOON_DAYS = 30`) di atas daftar, diurutkan kontrak aktif dulu lalu terbaru.

**Validasi:** pegawai & tanggal mulai wajib; `endDate` tidak boleh sebelum `startDate`; gaji/tunjangan ≥ 0.

---

## 7. Izin / Cuti — `/izin-cuti` (admin) & `/karyawan/izin` (pegawai), `KaryawanIzin.jsx`

**Tujuan:** karyawan mengajukan izin/cuti; admin menyetujui/menolak; saldo cuti tahunan dihitung otomatis dari masa kerja.

**Tabel & field penting:**

`tk_leaves` (localStorage terpisah, array) — ajuan:

| Field | Keterangan |
|---|---|
| `id` | `lv_...` |
| `employeeId` | pengaju |
| `type` | `izin` (Izin Pribadi) / `cuti` (Cuti Tahunan) / `sakit` (Sakit, wajib surat dokter — teks label saja, tidak ada upload lampiran) / `dinas` (Dinas Luar) |
| `startDate`, `endDate` | `YYYY-MM-DD`; `days` = selisih hari + 1 (dihitung inklusif, semua hari kalender) |
| `reason` | alasan, wajib diisi |
| `status` | `menunggu` / `disetujui` / `ditolak` |
| `createdAt` | ISO timestamp; `decidedAt` saat diputuskan (`decidedBy` disebut di komentar file tapi **tidak pernah ditulis** kodenya) |

`tk_leave_balances` (`{rules, balances}`) — saldo cuti:

| Field | Keterangan |
|---|---|
| `rules.accrualPerMonth` | default 1 hari/bulan masa kerja (bisa diubah admin) |
| `rules.annualTotal` | default 12 hari/tahun (batas tahunan, bisa diubah admin) |
| `balances[]` | `{employeeId, year, totalDays, usedDays, remainingDays}` — dihitung ulang setiap kali ajuan/data pegawai berubah |

Rumus saldo (`hr.js`): `totalDays = min(annualTotal, bulanMasaKerjaDalamTahun × accrualPerMonth)`; bulan masa kerja dihitung dari `hireDate` (pegawai tanpa `hireDate` dianggap hak penuh 12 bulan); `usedDays` = jumlah hari ajuan `type: 'cuti'` berstatus `disetujui` pada tahun itu (dihitung ulang dari `tk_leaves`, bukan dari angka tersimpan); `remainingDays = max(0, totalDays − usedDays)`. **Hanya Cuti Tahunan yang memotong saldo** — Izin Pribadi, Sakit, Dinas Luar tidak.

**Aksi utama / alur:**
- Karyawan ajukan: pilih jenis, tanggal mulai/selesai (durasi tampil live + sisa saldo bila jenis cuti), alasan → status `menunggu`. Validasi: alasan wajib; tanggal selesai ≥ tanggal mulai; cuti melebihi sisa saldo ditolak; **double-apply ditolak** — tidak boleh ada ajuan `menunggu` lain di rentang tanggal yang tumpang tindih.
- Admin putuskan (tombol Setujui/Tolak per ajuan `menunggu`): saat menyetujui cuti, **saldo dicek ulang** — bila saldo sudah menipis oleh cuti lain yang disetujui sesudah ajuan dikirim, persetujuan ditolak dan ajuan tetap `menunggu`.
- Admin atur aturan cuti (accrual & batas tahunan) — saldo semua pegawai dihitung ulang.
- Tampilan karyawan: kartu Saldo Cuti Tahunan (Total hak / Terpakai / Sisa) + form ajuan + riwayat pemakaian cuti tahun berjalan + riwayat ajuan sendiri. Tampilan admin: aturan cuti + saldo semua pegawai aktif + semua ajuan (terbaru dulu) + tombol putuskan.

**Filter/pencarian:** tidak ada (hanya badge jumlah "menunggu"). **Validasi:** lihat alur di atas.

---

## 8. Slip Gaji — `/slip-gaji` (admin) & `/karyawan/gaji` (pegawai), `KaryawanGaji.jsx`

**Tujuan:** slip gaji bulanan yang dihitung dari absensi + kontrak aktif + aturan lembur. Pegawai hanya melihat slip dirinya; admin melihat semua pegawai aktif dan bisa mengatur tarif/aturan.

**Tabel & field penting:**

- `tk_salaries` (localStorage terpisah): objek `{role: tarifHarian}`. Default (`DEFAULT_RATE`): Kasir Rp120.000, Gudang Rp110.000, Manager Rp220.000, jabatan lain Rp100.000. **Hanya dipakai untuk pegawai tanpa kontrak aktif.**
- `tk_overtime_rules`: `{normalHoursPerDay: 8, multiplier: 1.5, ratePerHour: null, lateFine: 10000}`. Pembagi gaji bulanan → tarif/jam: `HOURS_PER_MONTH = 173` (UU Ketenagakerjaan).
- Sumber hitung: `tk_contracts` (kontrak aktif via `effectivePay`), `tk_attendance` (baca langsung dari localStorage, filter per bulan `YYYY-MM`), `tk_schedules` (shift hari itu).

**Rumus per pegawai per bulan:**

```
hadir  = rekaman status hadir/terlambat di bulan itu
telat  = rekaman status terlambat
izin   = rekaman status izin (unpaid)
otHours = Σ lembur per rekaman (durasi checkIn→checkOut − jam normal; jam normal =
          durasi shift hari itu bila ada, jika tidak normalHoursPerDay; dibulatkan ke 0,5 jam;
          0 bila belum check-out atau status izin)
otRate  = ratePerHour tetap bila diisi, jika tidak (gaji pokok bulanan / 173) × multiplier
otPay   = otHours × otRate (dibulatkan)
base    = kontrak aktif ? gaji pokok kontrak (bulanan)
        : hadir × tarif harian jabatan
allowance = kontrak aktif ? tunjangan kontrak : 0
dendaTelat = telat × lateFine
total   = base + allowance + otPay + bonus − (potongan lain + dendaTelat)
```

**Aksi utama:**
- Pilih periode (input `type="month"`, default bulan berjalan).
- Admin atur aturan lembur (jam normal/hari, pengali, tarif tetap opsional, denda telat) dan tarif harian per jabatan (tersimpan langsung tiap perubahan).
- Admin isi Bonus & Potongan lain per pegawai — **hanya state sementara di memori (useState `edits`), tidak tersimpan**; hilang saat halaman dimuat ulang (lihat Temuan 4 — di GAS harus disimpan, mis. kolom di sheet slip/gaji).
- Unduh slip per pegawai sebagai file `.txt` (`slip-gaji-<nama>-<bulan>.txt`): toko, periode, karyawan, kontrak/tarif harian, rincian (gaji pokok, tunjangan, lembur, telat, izin, bonus, potongan lain) + TOTAL GAJI.
- Tampilan per pegawai: kartu statistik (Hadir hari / Terlambat kali / Lembur jam / Izin hari) + rincian perhitungan baris demi baris + total.

**Filter/pencarian:** pemilih bulan saja; tidak ada pencarian pegawai.

---

## 9. Absen Karyawan — `/karyawan/absen` (`KaryawanAbsen.jsx` → `AbsensiPanel` mode `pegawai`)

**Tujuan:** pegawai check-in/out untuk dirinya sendiri (selfie + GPS). Implementasi sama dengan §2 (`AbsensiPanel.jsx`), hanya `mode="pegawai"`.

**Perbedaan dari mode admin:**
- Hanya kartu pegawai yang login (`me` dari sesi `tk_session`); tidak ada kartu pegawai lain, tidak ada dialog "Catat Izin".
- Riwayat difilter ke `employeeId` sesi sendiri.
- Judul "Absensi Saya" + pill nama pegawai.
- Sesi pegawai tidak valid → kartu "Sesi tidak valid" + tautan ke `/login`.

**Alur, field, validasi:** identik §2 (selfie wajib, GPS dalam radius, satu check-in/hari, keterlambatan vs shift, check-out butuh check-in).

---

## 10. Riwayat Absensi Karyawan — `/karyawan/riwayat` (`KaryawanRiwayat.jsx`)

**Tujuan:** riwayat absensi pribadi karyawan. Implementasi sama dengan §2, `mode="pegawai"` + `onlyHistory`.

**Perbedaan:** tab "Hari Ini" disembunyikan — langsung tampil tab "Riwayat Absensi Saya" (tabel yang sama: foto, tanggal, masuk, keluar, durasi, lembur, lokasi, status; hanya baris milik sendiri). Tidak ada aksi lain.

---

## 11. Profil Karyawan — `/karyawan/profil` (`KaryawanProfil.jsx`, pegawai)

**Tujuan:** pegawai melihat identitasnya dan mengganti PIN aksesnya sendiri.

**Field yang tampil (semua read-only/disabled):** Nama Lengkap, Username, Jabatan. Form ganti PIN: PIN Lama + PIN Baru (4–6 angka, `maxLength=6`).

**Aksi:** Simpan Perubahan — menyimpan perubahan profil + PIN baru bila diisi.

**⚠️ BUG di project utama — JANGAN ditiru di GAS (lihat Temuan 2):** kode membandingkan `emp.pin` (nilai tersimpan = **hash** SHA-256) langsung dengan PIN lama plaintext (`String(emp.pin) !== String(pinLama)`), sehingga ganti PIN dari halaman ini praktis selalu gagal untuk PIN yang sudah ter-hash; dan bila lolos (PIN lama masih plaintext), PIN baru ditulis mentah ke `emp.pin` **tanpa hashing** dan tanpa memanggil `migrateLegacyPins`. Di GAS, ganti PIN harus memakai jalur yang sama dengan `changePegawaiPin` di `session.js`: verifikasi PIN lama terhadap hash (dengan salt), validasi PIN baru (4–6 angka, bukan `1234`, ≠ PIN lama), lalu simpan hash baru.

---

## 12. Yang TIDAK BISA sama di GAS

| Fitur di project utama | Status di GAS | Pengganti / catatan |
|---|---|---|
| **Fingerprint / sidik jari WebAuthn** (`auth.js`: `registerFingerprint`, `verifyFingerprint`; `credId` di pegawai; tombol "Daftar fingerprint" & badge "Biometrik aktif" di §1; metode `fingerprint` di riwayat absensi §1) | **TIDAK BISA** | **Absensi selfie + GPS via geolocation browser** (sudah menjadi jalur utama di §2/§9: kamera `getUserMedia` + `navigator.geolocation` + radius kantor). Kolom `credId` tidak perlu dibuat; badge/metode "Fingerprint" dihapus dari UI GAS. Catatan jujur dari `auth.js`: verifikasi WebAuthn di project utama pun tanpa server — tanda tangan kriptografis terhadap public key tidak bisa diverifikasi murni di browser (public key tidak disimpan di tempat tepercaya); yang dilakukan hanya `allowCredentials` + verifikasi challenge/origin. Jadi kehilangan fingerprint di GAS bukan kehilangan verifikasi server-grade. |
| **Hash PIN via Web Crypto (`crypto.subtle`)** | Bisa, tapi **jangan di sisi klien** | Hitung hash di server Apps Script (`Utilities.computeDigest`) dengan salt yang disimpan di `PropertiesService` (bukan di Sheet yang bisa dibaca). Klien hanya mengirim PIN ke endpoint server (Web App HTTPS). Jangan pernah menyimpan/mengirim hash dari klien sebagai pengganti PIN. |
| **Throttle login & sesi 12 jam di `localStorage`** | **Tidak bisa diandalkan di klien** | Throttle (5 gagal → kunci 5 menit per `admin` / `pegawai:<username>`) dan sesi (token + `loginAt`, kedaluwarsa 12 jam) harus di sisi server: catat di Sheet/`PropertiesService`/`CacheService`. `localStorage` hanya menyimpan token sesi, bukan menjadi sumber kebenarannya. |
| **Selfie sebagai data URL di localStorage** | **Tidak bisa** (sel Sheet tidak cocok untuk base64 besar) | Foto dikompres di klien (~150 KB, sisi maks 1024, seperti `kompresFoto`), diunggah ke **Google Drive** (folder khusus), dan yang disimpan di Sheet hanya file ID/URL Drive + thumbnail. |
| **GPS presisi & radius** | Bisa, dengan catatan | `navigator.geolocation` tetap jalan di halaman HTML GAS (butuh izin lokasi + HTTPS — Web App GAS sudah HTTPS). Akurasi GPS HP bervariasi; simpan `accuracy` bila tersedia. Jarak haversine (`jarakMeter`) dihitung di server. |
| **Sinkron dua arah `gas-adapter.js`** | Perlu ditulis ulang untuk tabel baru | Adapter lama hanya mengenal `pegawai` + `absen` (dari `db.attendance`). Tabel baru (§0.1: kontrak, shift, rekrutmen, izin/cuti, tarif gaji, aturan lembur) butuh entri sheet + aturan yang sama: baris pegawai dari Sheets tidak boleh menimpa `pin`/`credId`; konflik per ID dimenangkan Sheets; `tk_leaves`/`tk_salaries` sebelumnya tidak ikut sinkron. |
| **Perhitungan gaji real-time di klien** | Bisa, tapi sebaiknya di server | Rumus §8 (kontrak vs tarif harian, lembur 0,5 jam, denda telat) dihitung di Apps Script dari Sheet Absensi + Kontrak + TarifGaji + PengaturanHR, supaya slip yang diunduh admin dan yang dilihat pegawai selalu sama. Bonus/potongan harus disimpan (di project utama hilang saat reload — Temuan 4). |

## Temuan terpenting (untuk backlog GAS)

1. **Dua penyimpanan absensi yang tidak terhubung.** Absensi "hidup" ditulis/dibaca lewat key terpisah `tk_attendance` (`AbsensiPanel.jsx`, `KaryawanGaji.jsx` — baca langsung dari `localStorage`), sementara `db.attendance` (yang disinkronkan `gas-adapter.js` sebagai sheet `absen`) dibaca oleh `Employees.jsx` dengan bentuk rekaman **yang berbeda** (`{empId, in, out, method}` vs `{employeeId, date, checkIn, checkOut, status, ...}`). Akibatnya riwayat absensi di halaman Pegawai (§1) praktis tidak pernah menampilkan data absensi nyata, dan absensi nyata tidak pernah tersinkron ke GAS. **Di GAS: satu tabel Absensi saja** dengan bentuk rekaman §2.
2. **Ganti PIN dari Profil Karyawan rusak** (§11): membandingkan hash tersimpan dengan PIN lama plaintext, dan menyimpan PIN baru tanpa hash. Di GAS pakai jalur `changePegawaiPin` (verifikasi hash + salt, simpan hash baru).
3. **Kontradiksi soal gaji pokok pegawai.** `HumanResources.jsx` mengklaim pegawai "tidak punya kolom gaji pokok" dan menampilkan `—`, padahal `Employees.jsx`/`Contracts.jsx`/`KaryawanGaji.jsx` memakai `baseSalary`/`allowance` pegawai sebagai fallback bila tidak ada kontrak. **Keputusan untuk GAS: gaji pokok + tunjangan tetap ada di Pegawai, kontrak aktif menang** (sesuai `effectivePay`); halaman ringkasan HR menampilkan gaji efektif, bukan `—`.
4. **Bonus & potongan slip gaji tidak tersimpan** (§8): hanya state React sementara, hilang saat reload. Di GAS simpan per pegawai per bulan (mis. kolom `bonus`, `potonganLain` di sheet `SlipGaji` atau `PenggajianBulanan`).
5. **Tidak ada pencarian/filter di hampir semua halaman** (§1, §3, §5, §7, §8, riwayat §2): daftar ditampilkan penuh. Untuk GAS dengan data membesar, tambahkan minimal pencarian nama pegawai + filter bulan/status di Absensi, Izin/Cuti, dan Slip Gaji.
6. **`decidedBy` ajuan cuti tidak pernah ditulis** (§7) dan **"Karyawan Aktif" di HR tidak memfilter nonaktif** (§3) — dua cacat kecil yang mudah diperbaiki di GAS (simpan siapa yang memutuskan; hitung aktif dengan `active !== false`).
