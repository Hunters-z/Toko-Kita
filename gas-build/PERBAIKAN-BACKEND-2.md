# Perbaikan Backend Putaran 2 — Code.gs Toko-Kita (GAS)

Dibuat: 2026-11-28. Pelaku: satu subagen (satu-satunya yang mengubah
`google-apps-script/Code.gs` di tahap ini). `src/` TIDAK disentuh.
Kontrak sinkron `gas-adapter.js` TIDAK diubah (`?action=ping/all`,
`doPost replace`, 10 sheet sinkron + kolom beku). Tidak ada deployment.

File yang diubah: `google-apps-script/Code.gs` + 7 file HTML
(`Login.html`, `KaryawanAbsen.html`, `KaryawanRiwayat.html`,
`KaryawanIzin.html`, `KaryawanGaji.html`, `PortalPelanggan.html`,
`LaporanKeuangan.html`). Dokumen: `gas-build/API-SERVER.md`,
`gas-build/SKEMA-SHEETS.md`, laporan ini. Harness:
`gas-build/harness-gas-test.cjs` (pengganti `/tmp/gas-test.js` yang lama —
`/tmp` terhapus antar-turn, jadi harness kini tinggal di repo).

## 1. Daftar perbaikan

### 1. Endpoint "siapa saya" — `gasMe(token)`
- Baru: `gasMe(token)` → `{ ok, role, employeeId?, customerId?, name?,
  username?, employeeRole? }`. Admin → `{ role:'admin', name:'Admin' }`;
  pegawai → `employeeId` + `name` + `employeeRole` (dari sheet `pegawai`);
  portal → `customerId` + `name`. Token tidak valid → `{ ok:false, error }`.
- `Login.html`: redirect sukses pegawai kini
  `?page=karyawan-absen&token=…&emp=<employeeId>` (HANYA peran pegawai;
  redirect admin ke dashboard tanpa `&emp=`). Berlaku juga untuk jalur
  ganti-PIN-wajib → login ulang.
- `KaryawanAbsen.html`, `KaryawanRiwayat.html`, `KaryawanIzin.html`:
  workaround `&emp=` / username-ketik DIHAPUS total (kotak
  `#identitas-box`, `resolveMe()`, `cariSaya()`, pemuatan `gasGet('pegawai')`
  untuk identitas). Identitas kini dari `gasMe(TOKEN)`; `gasGet('absen')` /
  `gasGet('tk_leaves')` kini dipanggil DENGAN token supaya penyaringan
  server-side berlaku.
- `KaryawanGaji.html`: sudah tidak butuh identitas (server memfilter slip)
  — kini memanggil `gasMe(TOKEN)` sesudah probe dan menampilkan nama pegawai
  di `#user-box`.
- TIDAK diubah (di luar daftar 7 file): `KaryawanProfil.html` masih memakai
  workaround `&emp=`/username — tetap jalan karena Login kini menyertakan
  `&emp=`; migrasikan ke `gasMe` di putaran berikut.

### 2. Data portal di sisi server — `gasPortalData(token)`
- Baru: `gasPortalData(token)` — hanya peran `portal`. Mengembalikan data
  milik pelanggan itu saja, difilter SERVER: profil, quotation, SO,
  pengiriman, invoice (+ `derivedStatus`/`paid`/`remaining`/`dueDate`/
  `daysOverdue` dari `invoiceDerived_`), pembayaran (entri `payments` dari
  invoice miliknya), poin loyalitas (`tk_loyalty`), `totalTagihanSisa`.
- `PortalPelanggan.html`: tidak lagi memanggil `gasGet` 4 sheet + filter
  klien; satu panggilan `gasPortalData(TOKEN)`. Probe auth kini memakai
  `gasPortalData` (bukan `gasGetSettings` — perilaku itu dipertahankan:
  `gasGetSettings` tetap menolak peran portal). Bila token portal ada di URL
  saat halaman dibuka, data langsung dimuat; bila tidak, tetap di form login
  portal halaman itu (bukan redirect ke `?page=login`).
- Tambahan tampilan portal: kartu "Poin Loyalitas" + panel "Pembayaran Saya".

### 3. Ganti PIN wajib pegawai — `changeToken`
- Masalah: `loginPegawai` yang mengembalikan `mustChangePin:true` tidak
  membuat sesi, padahal `changePegawaiPin` butuh token → alur ini selalu
  gagal (dicatat b6-sistem.md).
- Perbaikan: `loginPegawai` kini mengembalikan juga `changeToken` (acak,
  disimpan HANYA hash-nya di sheet baru `tk_pin_change_tokens` — sensitif,
  tidak pernah keluar lewat API generik). Berlaku **10 menit, sekali pakai**
  (dihapus setelah dipakai; token lama pegawai itu dihapus saat token baru
  dibuat), terikat ke 1 pegawai, dan `changePegawaiPin` menerimanya sebagai
  pengganti token sesi. PIN lama tetap diverifikasi. Token ini BUKAN sesi:
  tidak bisa dipakai untuk fungsi lain.
- `Login.html` (cabang `mustChangePin`): menyimpan `changeToken` dari respons
  login (hanya di memori `forceChange`) dan mengirimkannya ke
  `changePegawaiPin`; pesan gagal kini menjelaskan masa berlaku 10 menit.
- Bonus perbaikan (satu akar masalah yang sama): `loginPegawai` dulu hanya
  memicu `mustChangePin` bila PIN `1234`, padahal `gasRecruitHire` membuat
  pegawai dengan `mustChangePin:true` + PIN acak — flag itu diabaikan, jadi
  pegawai rekrutan tidak pernah diminta ganti PIN. Kini flag `mustChangePin`
  juga memicu alur yang sama (dengan `changeToken`).

### 4. Pemeriksaan token server-side — `gasSave`/`gasDelete`/`gasReplace`
- Ketiganya kini WAJIB token sebagai argumen pertama:
  `gasSave(TOKEN, table, row)`, `gasDelete(TOKEN, table, id)`,
  `gasReplace(TOKEN, table, rows)`. Bentuk lama (2 argumen) DITOLAK dengan
  pesan migrasi yang jelas (`{ ok:false, error:'gasSave kini wajib token…' }`),
  bukan diam-diam.
- Aturan peran (lengkap di `API-SERVER.md` §2, konstanta
  `GENERIC_WRITE_TABLES_PEGAWAI_` di `Code.gs`):

  | Peran | `gasSave` / `gasDelete` | `gasReplace` |
  |---|---|---|
  | `admin` | Semua tabel non-sensitif (termasuk `pegawai`, `tk_coa`, `tk_journal` via `postJournal_`) | Ya (semua, kecuali `tk_journal`) |
  | `pegawai` | Hanya `tk_held_orders`, `tk_coupons`, `tk_gift_cards`, `tk_timesheets` (timesheet: hanya baris milik sendiri; `employeeId` diisi otomatis bila kosong; hapus baris orang lain ditolak) | Tidak |
  | `portal` | Ditolak semua | Tidak |

- `tk_journal` via `gasSave` tetap lewat `postJournal_`, kini hanya admin.
- **Audit halaman publik (fungsi tulis tanpa token):**
  - `Storefront.html` (publik, tanpa login): `gasGetPublicStore`,
    `gasStoreCheckout`, `gasSaveAbandonedCart`, `gasRecordClick` —
    **sengaja publik, TIDAK diubah, tetap jalan** (diuji harness).
    `gasGet('transaksi')` + `gasGet('tk_coupons')` di Storefront juga tetap
    jalan (jalur baca anonim `gasGet` dipertahankan).
  - `PortalPelanggan.html`: tidak ada lagi tulis generik (hanya
    `gasPortalData` + `loginPortal` + `logout`).
  - `ApiLokal.html`: `gasGet` tanpa token (baca) — tetap jalan.
  - Semua halaman admin/pegawai lain memanggil `gasSave`/`gasDelete`
    tanpa token (hanya guard klien) — lihat §5 Migrasi Wajib.
- `doPost` (`{table,row}` / `{action:'replace'}`) TIDAK diubah — itu kontrak
  sinkron React (`gas-adapter.js`).

### 5. Bocor hash PIN + penyaringan peran di `gasGet`/`gasAll`
- `gasGet(table, token?)` / `gasAll(token?)`: token opsional (argumen
  tambahan). Bila diisi harus valid; peran portal ditolak.
- `pegawai`: `pin` dan `credId` DIHAPUS dari hasil, KECUALI pemanggil token
  admin. Berlaku untuk panggilan anonim juga — jadi hash PIN tidak lagi
  keluar ke halaman mana pun tanpa token admin.
- `tk_expense_claims`: token pegawai → hanya klaim miliknya.
- `absen`, `tk_leaves`, `gaji`: token pegawai → hanya baris miliknya.
- `gasLeaveBalances`: token pegawai → hanya saldo miliknya (sheet cache
  `tk_leave_balances` tetap berisi semua).
- Peran portal ditolak di `gasGet`/`gasAll` (semua tabel) — hanya
  `gasPortalData`.
- Pengaman pendukung: update `pegawai` lewat `gasSave`/`gasReplace` yang
  tidak membawa `pin` kini MEMPERTAHANKAN hash PIN tersimpan (sebelumnya
  `rowToValues_` menulis `''` → PIN terhapus). Ini yang membuat penyaringan
  di atas aman untuk `Pegawai.html`: edit pegawai tidak lagi menghapus PIN
  walau `gasGet('pegawai')` kini tanpa `pin`.

### 6. `gasCoaSetActive` samakan React
- Menonaktifkan akun yang sudah terpakai di jurnal kini BOLEH (sebelumnya
  `{ok:false}`). Jurnal lama tetap bisa ditelusur (ledger/neraca membaca akun
  nonaktif seperti biasa); jurnal BARU tetap menolak akun nonaktif di
  `postJournal_`. MENGHAPUS akun terpakai tetap dilarang (`gasDelete`).
- Didokumentasikan di `API-SERVER.md` §5.

### 7. Arus kas server-side — `gasCashFlow(token, start, end)`
- Baru, hanya admin. Menghitung dari `tk_journal` persis spek G3 §3 (logika
  yang dulu di browser, dipindah mentah-mentah): `opening` = saldo 1100+1110
  sehari sebelum `start` (0 bila `start` kosong); tiap baris kas
  diklasifikasi dari akun LAWAN PERTAMA (operasi: lawan 1200/2100/2200/2210/
  1400 atau jenis pendapatan/beban; pendanaan: lawan `3xxx` atau `2xxx`
  lain; investasi: sisanya). Kembali `{ ok, opening,
  groups:{operasi:{masuk,keluar,rows[]},investasi:{...},pendanaan:{...}},
  netChange, closing }`; baris `{ journalId, date, memo, ref, source,
  account, accountName, masuk, keluar, lawan }`.
- `LaporanKeuangan.html`: `loadCashFlow` kini satu panggilan
  `gasCashFlow(TOKEN, start, end)`; fungsi hitung klien (`loadJournal`,
  `loadCoa`, `classifyCounter`, blok hitung lama) DIHAPUS; bentuk `CF`
  dipertahankan sehingga render + ekspor CSV tidak berubah. Catatan "tidak
  tersedia di versi GAS" diganti penjelasan server-side.

### 8. Kupon toko online — `validFrom`
- Kolom baru `validFrom` di AKHIR `tk_coupons` (bukan sheet sinkron, jadi
  aman; `ensureSheets_` menambahkannya di akhir header sheet lama).
- `gasStoreCheckout` kini menolak kupon yang `validFrom`-nya di masa depan
  (`'Kupon belum berlaku.'`), di samping pemeriksaan lama (`expiresAt`).
  Pemeriksaan yang sama ditambahkan ke checkout POS (`posCheckout_`) karena
  memakai logika kupon yang sama.
- Pratinjau kupon di `Storefront.html` (klien) belum memeriksa `validFrom` —
  bukan file yang boleh diubah tahap ini; server tetap berwenang saat
  checkout (pratinjau bisa menampilkan diskon yang lalu ditolak server).
  Catat sebagai tindak lanjut kecil.

## 2. File HTML yang ikut diubah (hanya 7 yang diizinkan)

| File | Perubahan |
|---|---|
| `Login.html` | Redirect pegawai + `&emp=`; cabang `mustChangePin` pakai `changeToken`; teks gagal ganti PIN diperbarui |
| `KaryawanAbsen.html` | `gasMe` ganti workaround `&emp=`/username (kotak identitas + `resolveMe`/`cariSaya` dihapus); `gasGet('absen', TOKEN)` |
| `KaryawanRiwayat.html` | Sama; `gasGet('absen', TOKEN)` |
| `KaryawanIzin.html` | Sama; `gasGet('tk_leaves', TOKEN)` |
| `KaryawanGaji.html` | `gasMe` + tampilkan nama pegawai |
| `PortalPelanggan.html` | `gasPortalData` ganti 4× `gasGet` + filter klien; probe via `gasPortalData`; kartu poin + panel pembayaran |
| `LaporanKeuangan.html` | `gasCashFlow` ganti hitungan arus kas klien |

Tidak ada file HTML lain yang disentuh; tidak ada file `src/` yang disentuh.

## 3. Perubahan skema (SKEMA-SHEETS.md)
- Sheet baru **`tk_pin_change_tokens`** (sensitif):
  `tokenHash, employeeId, expiresAt, createdAt`. Total sheet 78 → 79.
- Kolom baru **`validFrom`** di akhir `tk_coupons`.
- Tidak ada perubahan pada 10 sheet sinkron (nama + kolom awal beku).

## 4. Tes

Harness: `gas-build/harness-gas-test.cjs`
(`node gas-build/harness-gas-test.cjs`, mock `SpreadsheetApp` /
`LockService` / `Utilities` / `PropertiesService` / `DriveApp` di Node `vm`).

- **Baseline 166 tes lama: LULOS SEMUA (166/166)** — dengan catatan:
  panggilan `gasSave`/`gasDelete`/`gasReplace` di harness lama diperbarui ke
  signature baru (token pertama; token seed admin dibuat via `createSession_`
  untuk §6 yang berjalan sebelum tes login §7). Perilaku yang diuji §1–§20
  tidak berubah.
- **90 tes baru (§21–§29): LULOS SEMUA. Total: 256 PASS, 0 FAIL dari 256 tes.**
  - §21 `gasMe`: admin / pegawai (`e1`, Budi, Kasir) / portal (`c1`, Andi) /
    token palsu & kosong ditolak (5 tes).
  - §22 `gasPortalData`: c1 melihat datanya sendiri (quotation/SO/delivery/
    invoice sisa 30000 + status turunan `Sebagian` + pembayaran 20000 + poin
    120 + `totalTagihanSisa` 30000); c2 tidak melihat data c1 dan sebaliknya;
    token admin & tanpa token ditolak; `gasGet`/`gasAll` tolak portal.
  - §23 `changeToken`: login 1234 → `mustChangePin` + `changeToken` tanpa
    sesi; cara lama (token kosong) ditolak; ganti via token OK + login PIN
    baru OK; pakai ulang ditolak (sekali pakai); token pegawai lain ditolak;
    token kedaluwarsa (diatur manual ke 2000-01-01) ditolak; login ulang
    memberi token baru yang berlaku; flag `mustChangePin` (PIN acak
    rekrutan) memicu alur yang sama + flag bersih sesudah ganti.
  - §24 tulis generik: bentuk lama `gasSave`/`gasDelete`/`gasReplace`
    ditolak; token null ditolak; portal ditolak ketiganya; pegawai ditolak
    ke `produk`/`pegawai`/`tk_coa`/`tk_journal`/`gasReplace`; pegawai BOLEH
    `tk_held_orders` + hapus; timesheet orang lain ditolak (simpan & hapus),
    timesheet sendiri OK + `employeeId` diisi otomatis; admin OK.
  - §25 `gasGet`/`gasAll`: anonim tanpa `pin`; admin dengan `pin`; pegawai
    tanpa `pin`; token palsu ditolak; `absen`/`gaji` pegawai hanya miliknya;
    `gasSave` pegawai tanpa `pin` mempertahankan hash lama.
  - §26 klaim & saldo: klaim pegawai hanya miliknya; admin melihat semua;
    saldo cuti pegawai hanya 1 baris miliknya; admin semua.
  - §27 CoA: pegawai tidak boleh; nonaktifkan 1100 (terpakai) BOLEH; jurnal
    baru dengan akun nonaktif ditolak; aktifkan lagi OK; hapus akun terpakai
    tetap dilarang.
  - §28 `gasCashFlow`: jurnal uji 2026-11-05/10 → opening 20000, operasi
    masuk 100000 / keluar 30000 (2 baris, lawan "Pendapatan Penjualan" &
    "Beban Operasional"), investasi keluar 50000 (1 baris), pendanaan 0,
    netChange 20000, closing 40000; token pegawai/palsu ditolak.
  - §29 kupon: kolom `validFrom` ada; checkout kupon `validFrom` 2999
    ditolak ("belum berlaku") di toko online DAN POS; kupon `validFrom`
    2020 OK; kupon tanpa `validFrom` (lama) tetap OK.
- **JS inline 7 file HTML → `node --check`: 7/7 lolos.** Struktur HTML
  dicek `html.parser` (hanya "unclosed base" — `<base>` memang void di
  HTML5, false positive checker). Tidak ada `localStorage`/`sessionStorage`
  di 7 file. `node --check` `Code.gs` (via salinan `.js`): lolos.

## 5. MIGRASI WAJIB (breaking change — baca sebelum deploy)

`gasSave`/`gasDelete`/`gasReplace` bentuk lama kini gagal dengan pesan
migrasi. **77 titik di 33 file HTML harus diubah** jadi
`gasSave(TOKEN, table, row)` / `gasDelete(TOKEN, table, id)` /
`gasReplace(TOKEN, table, rows)` — semuanya di file DI LUAR wewenang tahap
ini (hanya 7 file yang boleh diubah). Sampai dimigrasi, tombol simpan/hapus
di halaman-halaman itu menampilkan pesan error migrasi. Daftar lengkap
(file:baris — hasil audit `grep` putaran 2):

| File | Titik |
|---|---|
| `AgingPiutang.html:388` | `gasDelete('tk_ar_followups')` |
| `Akuntansi.html:465` | `gasSave('tk_coa')` |
| `Armada.html:335-336` | `gasSave`/`gasDelete` (`TABLE` = `tk_fleet`) |
| `Gudang.html:381,387,393,398,404` | `tk_warehouses` ×2 simpan, hapus; `tk_locations` simpan, hapus |
| `HargaPemasok.html:341` | `gasSave('tk_supplier_prices')` |
| `Helpdesk.html:334-335` | `gasSave`/`gasDelete` (`TABLE` = `tk_helpdesk`) |
| `Inventori.html:386` | `gasSave('produk')` |
| `JadwalShift.html:355-358` | `tk_shifts` simpan/hapus; `tk_shift_assignments` simpan/hapus |
| `Kampanye.html:470,480` | `tk_campaign_templates` simpan/hapus |
| `KaryawanPos.html:595,612,615,665,675` | `tk_held_orders` simpan/hapus ×2; `tk_coupons`; `tk_gift_cards` — halaman pegawai: pakai TOKEN pegawai (ketiga tabel ada di whitelist pegawai, jadi cukup tambah TOKEN) |
| `KeranjangTerbengkalai.html:293,310` | `tk_abandoned_carts` simpan/hapus |
| `Kontrak.html:324,327` | `tk_contracts` ×2 |
| `Leads.html:313,318,327,341,348` | `tk_crm_leads` ×2; `tk_crm_opportunities`; `tk_crm_activities` ×2 |
| `Lot.html:367,371` | `tk_lots` simpan/hapus |
| `Manufaktur.html:541,548,550,561,563` | `tk_work_orders` ×2 simpan, hapus; `tk_work_centers` simpan, hapus |
| `Marketing.html:315,328` | `tk_campaigns` ×2 |
| `Outlet.html:367,368,391,418` | `tk_currency_rates` ×2; `tk_outlets` simpan, hapus |
| `Pegawai.html:364,367` | `gasSave('pegawai')` ×2 (tambah PIN + toggle aktif) |
| `Pelanggan.html:285,329,344` | `tk_pricelists`; `pelanggan` ×2 |
| `Pemasok.html:351` | `gasSave('pemasok')` |
| `Pembelian.html:362` | `gasSave('pembelian')` (buat PO Draft) |
| `Perawatan.html:332-333` | `gasSave`/`gasDelete` (`TABLE` = `tk_maintenance`) |
| `Perbaikan.html:333-334` | `gasSave`/`gasDelete` (`TABLE` = `tk_repairs`) |
| `Pos.html:595,612,615,665,675` | `tk_held_orders` simpan/hapus ×2; `tk_coupons`; `tk_gift_cards` |
| `Proyek.html:333-334` | `gasSave`/`gasDelete` (`TABLE` = `tk_projects`) |
| `Quotation.html:348` | `gasSave('tk_quotations')` (ubah status) |
| `RekonsiliasiBank.html:423,432,433` | `gasDelete('tk_bank_recon')` ×2; `gasDelete('tk_bank_statements')` |
| `Rekrutmen.html:339-342` | `tk_recruitment_jobs` ×2; `tk_recruitment_applicants` ×2 |
| `Rfq.html:372,388` | `gasSave('tk_rfqs')` ×2 |
| `SlipGaji.html:340` | `gasSave('tk_salaries')` |
| `Timesheet.html:337-338` | `gasSave`/`gasDelete` (`TABLE` = `tk_timesheets`; halaman ini dipakai admin — pakai TOKEN admin; bila dipakai pegawai, server hanya mengizinkan baris miliknya) |

Catatan migrasi: pola perbaikannya mekanis — sisipkan `TOKEN` sebagai argumen
pertama di tiap panggilan (`gas('gasSave', TOKEN, …)`); semua halaman itu
sudah punya variabel `TOKEN` dari URL. Tidak ada `gasReplace` yang dipakai
halaman mana pun (0 titik) — hanya `doPost replace` sinkron React yang tidak
berubah. Komentar lama di beberapa halaman ("gasGet/gasSave sendiri tanpa
token di server") kini kedaluwarsa — hapus saat migrasi.

## 6. Celah sisa & batas jujur

1. **Migrasi §5 di atas adalah celah operasional terbesar saat ini** — sampai
   33 file itu dimigrasi, tulis generik dari halaman admin/pegawai gagal
   (dengan pesan yang jelas, bukan diam-diam). Fungsi aksi ber-token
   (`gasPosCheckout`, `gasCheckIn`, dsb.) tidak kena.
2. **`gasGet`/`gasAll` tanpa token masih mengembalikan semua baris**
   (kecuali `pin`/`credId` pegawai yang selalu disaring). Ini disengaja
   supaya halaman yang belum dimigrasi tetap jalan (mis. `KlaimPengeluaran`
   memanggil `gasGet('tk_expense_claims')` tanpa token dan masih melihat
   semua klaim; `Laporan`/`Keuangan` membaca `tk_journal`/`absen` tanpa
   token). Penegakan penuh butuh tiap halaman mengirim `TOKEN` ke `gasGet`
   — pola yang sama seperti migrasi §5. `KaryawanProfil.html` masih memakai
   workaround `&emp=`/username (di luar 7 file).
3. **Sinkron HTTP `doPost` / `?action=all` tidak diautentikasi** — itu
   kontrak `gas-adapter.js` yang dilarang diubah tahap ini. `?action=all`
   mengembalikan baris penuh termasuk hash PIN `pegawai` (React butuh hash
   itu untuk sinkron). Bila Web App dibuka "Anyone", endpoint itu bisa
   dibaca siapa pun yang tahu URL — risiko yang sudah ada sejak awal, bukan
   dibuat putaran ini; mitigasi butuh keputusan deployment (mis. batasi
   akses Web App / tambah kunci sinkron), di luar wewenang tahap ini.
4. **`gasUploadDrive` tetap tanpa token** (dipakai selfie absensi +
   halaman lain). Di luar 8 item tugas; dicatat saja.
5. **Pratinjau kupon Storefront** belum memeriksa `validFrom` (server yang
   menolak saat checkout). Perlu 1 baris di `Storefront.html` di putaran
   berikut (file itu tidak boleh diubah tahap ini).
6. **Tidak bisa dites tanpa deployment GAS sungguhan:** perilaku nyata
   `HtmlService` (render + `<base target="_top">` + navigasi `?page=` +
   token), `SpreadsheetApp` sungguhan (`ensureSheets_` menambah kolom
   `validFrom` + sheet `tk_pin_change_tokens` di deployment lama),
   `LockService` antar-eksekusi bersamaan (dua checkout / dua ganti PIN
   bersamaan), kedaluwarsa `changeToken` 10 menit terhadap jam server
   (mock memakai jam Node), `DriveApp` sungguhan, zona waktu server, dan
   sinkron ujung-ke-ujung dengan React (`gas-adapter.js`, termasuk apakah
   kolom `validFrom` bertahan setelah `replace` dari React — adapter hanya
   mengirim field yang ada di objek React).
