# Matriks Parity — Project Utama vs Google Apps Script (GAS) Toko-Kita

Konsolidasi verifikasi akhir independen, 2026-11-28. Sumber: keenam laporan
`gas-build/parity/b1–b6.md`, `gas-build/PERBAIKAN-BACKEND-2.md`,
`gas-build/MIGRASI-TOKEN.md`, ditambah pengecekan ulang langsung terhadap
`src/App.jsx`, `google-apps-script/Code.gs`, dan semua file
`google-apps-script/*.html` pada verifikasi ini.

## Angka verifikasi akhir (diukur sendiri, bukan dikutip dari laporan worker)

| Butir | Hasil |
|---|---|
| Cakupan rute (`src/App.jsx` → `?page=` → file GAS) | **63/63** rute punya file (celah `/karyawan/klaim` ditutup 2026-11-28 20:22: `KaryawanKlaim.html` + entri `PAGE_MAP` + nav karyawan) |
| `node --check` JS inline semua file HTML | **67/67** file lolos (67 blok `<script>`, 1 per file) |
| Struktur HTML (`python html.parser`, tag berpasangan) | **67/67** file lolos |
| Larangan `localStorage` / `sessionStorage` / `document.cookie` / `<?= `/ `<?!=` | **0** kemunculan di semua file HTML |
| Kontrak sinkron `gas-adapter.js` di `Code.gs` | Utuh, dengan auth N1 (2026-11-29): `?action=ping` (terbuka), `?action=all&token=...` + `?action=<sheet>&token=...` (wajib token admin), `POST {action:'login', pin}` → token, `doPost {table,row,token}` append + `doPost {action:'replace',table,rows,token}` (wajib token admin). Deployment GAS lama menolak sync aplikasi baru dan sebaliknya — deploy bersamaan (lihat `README.md`). |
| Kolom beku 10 sheet sinkron (konstanta `SHEETS`) | **10/10** — kolom awal persis; kolom tambahan hanya di akhir |
| Pemanggilan server dari HTML vs `function` di `Code.gs` | **103/103** nama ada di `Code.gs` (0 hilang; `withSuccessHandler`/`withFailureHandler` adalah method rantai `google.script.run`, bukan fungsi server) |
| Pola lama `gasSave`/`gasDelete`/`gasReplace` tanpa token | **0** — semua pemanggilan memakai `TOKEN` sebagai argumen pertama; `gasReplace` tidak dipanggil dari HTML mana pun |
| `&emp=` di URL | **0** di kode setelah pembersihan ini (sisa 4 kemunculan hanya komentar di `KaryawanAbsen/Izin/Profil/Riwayat.html` yang menjelaskan identitas kini dari `gasMe`, bukan param URL) |
| Harness mock backend `gas-build/harness-gas-test.cjs` | **312/312 PASS, 0 FAIL** (dijalankan ulang setelah penambahan verifikasi wajah, §30: 34 tes baru; + §31 N1 2026-11-29: 22 tes auth HTTP — replace/append/`all`/`<sheet>` tanpa token, token salah, token kedaluwarsa, token pegawai, login HTTP; 4 tes §18/§30 yang menegaskan perilaku terbuka lama diperbarui ke kontrak baru) |
| Pembersihan butir 8 | `Login.html`: `&emp=` dihapus dari 2 redirect (baris 303 & 311 lama); komentar guard kedaluwarsa dihapus dari `JejakAudit.html`, `Login.html`, `Pengaturan.html` (logika `guardAdmin` tidak diubah); `node --check` ketiga file lolos setelah edit |

## Cara membaca status

- **Penuh** — seluruh fungsi halaman React ada di GAS (perbedaan yang ditulis
  di halaman itu sendiri, mis. grafik recharts diganti batang CSS, tetap
  dihitung Penuh bila fungsinya sama).
- **Sebagian** — fungsi inti jalan, ada bagian yang sengaja tidak dibuat /
  dibatasi; alasan singkat di kolom terakhir.
- **Tidak dibuat** — tidak ada file GAS-nya.

**Catatan koreksi terhadap laporan parity:** status di bawah ini memakai
keadaan kode SEKARANG, bukan keadaan saat laporan b1/b5 ditulis. Dua
perbaikan sesudah laporan itu mengubah status berikut (sudah diverifikasi
langsung di kode, bukan dari klaim laporan):

- `PortalPelanggan.html` (b1: Sebagian karena `gasGet` publik + tidak ada
  `gasPortalData`) → **Penuh**: `gasPortalData(token)` kini memfilter di
  server dan halaman hanya memanggil itu (PERBAIKAN-BACKEND-2 §2).
- `KaryawanAbsen/Riwayat/Izin.html` (b5: Sebagian karena identitas
  pegawai butuh `&emp=`/username ketik) → **Penuh**: identitas kini dari
  `gasMe(TOKEN)`; `Login.html` tidak lagi menambahkan `&emp=` (dihapus pada
  verifikasi ini; MIGRASI-TOKEN.md). `KaryawanProfil.html` sudah Penuh di b5
  dan ikut dimigrasi ke `gasMe` (MIGRASI-TOKEN.md §3).
- `Login.html` — alur ganti-PIN-wajib pegawai (b6: selalu gagal karena
  `changePegawaiPin` butuh token) → **diperbaiki** via `changeToken`
  sekali-pakai 10 menit (PERBAIKAN-BACKEND-2 §3); Login tetap Sebagian karena
  sisa batas lain (lihat barisnya).
- `gasSave`/`gasDelete`/`gasReplace` (b6: tanpa token) → **kini wajib token**
  sebagai argumen pertama (PERBAIKAN-BACKEND-2 §4); bentuk lama ditolak
  server dengan pesan migrasi.
- Verifikasi wajah absensi (2026-11-29, cerminkan project utama):
  `Pegawai.html` (daftar/ubah/hapus wajah), `Absen.html` (admin) dan
  `KaryawanAbsen.html` kini memakai face-api.js dari CDN jsDelivr
  (threshold Euclidean < 0,60); deskriptor 128 angka di sheet baru
  `tk_wajah` (sensitif, hanya via `gasSimpanWajah`/`gasAmbilWajah`/
  `gasWajahTerdaftar`/`gasHapusWajah`); absen menyimpan `method:'wajah'`,
  `faceDistance`/`faceMatch`; wajah tidak cocok → absen ditolak, selfie
  dicatat status `verifikasi` + `needsReview` via `gasCatatVerifikasiGagal`
  dan tampil dengan badge "Perlu verifikasi". Satu-satunya alasan
  `/pegawai` dan `/absen` masih Sebagian adalah fingerprint — kini
  **Penuh** (fingerprint tetap tidak ada, sesuai project utama yang sudah
  menghapus WebAuthn; login sidik jari di `Login.html` tetap tidak ada).

## Matriks — satu baris per halaman project utama

### Halaman utama & login

| Rute React | Slug `?page=` | File GAS | Status | Alasan singkat |
|---|---|---|---|---|
| `/` (Dashboard) | `dashboard` | `Dashboard.html` | Penuh | Grafik omzet recharts diganti batang CSS (ditulis di halaman); rumus laba mengikuti `gasDashboard`. |
| `/login` | `login` | `Login.html` | Sebagian | Ganti-PIN-wajib pegawai sudah diperbaiki via `changeToken`; sisa: tidak ada auto-redirect bila sudah login; tidak ada login sidik jari/WebAuthn. |
| `/belanja` (PublicStore) | `belanja` | `Storefront.html` | Penuh | Dibangun ulang total (b4). |

### Admin — Penjualan & CRM

| Rute React | Slug `?page=` | File GAS | Status | Alasan singkat |
|---|---|---|---|---|
| `/pos` | `pos` | `Pos.html` | Penuh | Tidak ada scan barcode kamera & cetak thermal/ESC-POS (ditulis di halaman). |
| `/invoice` | `invoice` | `Invoice.html` | Penuh | Tambahan kecil vs React: filter status + cari nomor/pelanggan. |
| `/pelanggan` | `pelanggan` | `Pelanggan.html` | Penuh | — |
| `/sales` | `sales` | `Sales.html` | Penuh | Skor lead dihitung klien dengan rumus server yang sama. |
| `/leads` | `leads` | `Leads.html` | Penuh | Tidak ada hapus lead (sama seperti React). |
| `/quotation` | `quotation` | `Quotation.html` | Penuh | — |
| `/sales-order` | `sales-order` | `SalesOrder.html` | Penuh | — |
| `/delivery` | `delivery` | `Delivery.html` | Penuh | Tidak ada nomor resi di delivery (resi hanya di pesanan online; ditulis di halaman). |
| `/portal-pelanggan` | `portal-pelanggan` | `PortalPelanggan.html` | Penuh | Dulu Sebagian (b1); diperbaiki putaran 2: data difilter server via `gasPortalData`. |
| `/pesanan-online` | `pesanan-online` | `PesananOnline.html` | Penuh | PPN online selalu 0 (ditulis di halaman). |
| `/keranjang-terbengkalai` | `keranjang-terbengkalai` | `KeranjangTerbengkalai.html` | Penuh | Deteksi otomatis "meninggalkan toko" tidak ada (butuh storefront memanggil `gasSaveAbandonedCart`). |
| `/kampanye` | `kampanye` | `Kampanye.html` | Penuh | Tidak ada blast massal (sama seperti React). |

### Admin — Inventori, gudang & pembelian

| Rute React | Slug `?page=` | File GAS | Status | Alasan singkat |
|---|---|---|---|---|
| `/inventori` | `inventori` | `Inventori.html` | Penuh | Dibangun ulang total; KPI AVCO + saran reorder via server. |
| `/stock-opname` | `stock-opname` | `StockOpname.html` | Penuh | Simpan atomik via `gasApplyOpname`. |
| `/gudang` | `gudang` | `Gudang.html` | Penuh | Transfer FEFO; `products.stock` sumber kebenaran stok. |
| `/lot` | `lot` | `Lot.html` | Penuh | — |
| `/jejak-stok` | `jejak-stok` | `JejakStok.html` | Penuh | Baca-saja; unduh CSV anti CSV-injection. |
| `/produksi` | `produksi` | `Produksi.html` | Penuh | Paket via `gasCreateBundle` (atomik). |
| `/manufaktur` | `manufaktur` | `Manufaktur.html` | Penuh | 5 tab (BoM/MO/WO/Work Center/Costing & Jurnal). |
| `/pembelian` | `pembelian` | `Pembelian.html` | Penuh | Stok masuk hanya saat terima PO; dropship tidak masuk stok. |
| `/pemasok` | `pemasok` | `Pemasok.html` | Penuh | — |
| `/rfq` | `rfq` | `Rfq.html` | Penuh | — |
| `/harga-pemasok` | `harga-pemasok` | `HargaPemasok.html` | Penuh | Harga append-only, terakhir per `createdAt`. |
| `/tagihan-pemasok` | `tagihan-pemasok` | `TagihanPemasok.html` | Penuh | PPN Masukan 11% bila dicentang & aktif di Pengaturan. |
| `/supply-chain` | `supply-chain` | `SupplyChain.html` | Penuh | Baca-saja; definisi PO Pending diperbaiki dari React (Draft/Terkirim/Diterima Sebagian). |

### Admin — Keuangan, akuntansi & laporan

| Rute React | Slug `?page=` | File GAS | Status | Alasan singkat |
|---|---|---|---|---|
| `/keuangan` | `keuangan` | `Keuangan.html` | Sebagian | Tidak ada state reaktif — muat ulang manual/tombol "Muat ulang" setelah pencatatan. |
| `/akuntansi` | `akuntansi` | `Akuntansi.html` | Sebagian | `gasCoaSetActive` server menolak menonaktifkan akun terpakai — lebih ketat dari React; perlu keputusan server bila perilaku React diinginkan. |
| `/laporan-keuangan` | `laporan-keuangan` | `LaporanKeuangan.html` | Sebagian | Arus Kas tidak ada fungsi server (`gasCashFlow` tidak ada di `Code.gs`) — dihitung di browser dari jurnal; lambat bila jurnal sangat banyak. |
| `/aging-piutang` | `aging-piutang` | `AgingPiutang.html` | Penuh | Angka = sisa tagihan (bukan total invoice penuh). |
| `/rekonsiliasi-bank` | `rekonsiliasi-bank` | `RekonsiliasiBank.html` | Sebagian | Tidak ada fungsi server khusus batalkan-cocok / hapus-semua-impor — memakai `gasDelete` generik (jurnal penyesuaian yang sudah dibuat tetap ada). |
| `/pengeluaran` | `pengeluaran` | `Pengeluaran.html` | Penuh | Tidak ada edit/hapus pengeluaran (sama seperti React). |
| `/klaim-pengeluaran` | `klaim-pengeluaran` | `KlaimPengeluaran.html` | Sebagian | Tampilan tidak dibedakan admin/pegawai (penegakan peran hanya di server); daftar klaim kini difilter server per pegawai, tapi form ajuan + tombol admin tampil untuk semua; lampiran hanya teks. |
| `/laporan` | `laporan` | `Laporan.html` | Sebagian | Grafik recharts diganti tabel + bar HTML/CSS; "Total piutang" memakai total invoice penuh sesuai React (Aging Piutang acuan sisa tagihan). |

### Admin — HR

| Rute React | Slug `?page=` | File GAS | Status | Alasan singkat |
|---|---|---|---|---|
| `/pegawai` | `pegawai` | `Pegawai.html` | Penuh | Pendaftaran wajah tersedia (tombol "Daftar wajah" per pegawai, deskriptor 128 angka di sheet `tk_wajah` via face-api CDN; badge "Wajah terdaftar/belum terdaftar", hapus wajah). Fingerprint/WebAuthn tetap tidak dibuat — sesuai project utama yang sudah menghapusnya. |
| `/absen` | `absen` | `Absen.html` | Penuh | Verifikasi wajah + GPS seperti project utama (jarak < 0,60; tidak cocok → ditolak + antrean "Perlu verifikasi" yang bisa dihapus admin; kartu "Perlu Verifikasi" di statistik; ekspor CSV berisi metode + jarak wajah). Bila lokasi toko belum diatur, cek radius dilewati (mengikuti server). |
| `/hr` | `hr` | `Hr.html` | Penuh | Baca-saja; menampilkan gaji efektif (perbaikan dari React). |
| `/kontrak` | `kontrak` | `Kontrak.html` | Penuh | (b4 mencatat "Tidak dibuat" hanya karena Kontrak Pegawai modul HR, bukan G4 — file-nya ada di batch HR.) |
| `/rekrutmen` | `rekrutmen` | `Rekrutmen.html` | Penuh | PIN awal acak pegawai baru ditampilkan sekali saja. |
| `/jadwal-shift` | `jadwal-shift` | `JadwalShift.html` | Penuh | — |
| `/izin-cuti` | `izin-cuti` | `IzinCuti.html` | Penuh | Upload lampiran surat dokter tidak dibuat (di React pun hanya label). |
| `/slip-gaji` | `slip-gaji` | `SlipGaji.html` | Penuh | Bonus & potongan disimpan per pegawai per bulan. |

### Admin — Pemasaran, toko & sistem

| Rute React | Slug `?page=` | File GAS | Status | Alasan singkat |
|---|---|---|---|---|
| `/marketing` | `marketing` | `Marketing.html` | Penuh | — |
| `/website` | `website` | `Website.html` | Penuh | — |
| `/outlet` | `outlet` | `Outlet.html` | Sebagian | Outlet aktif per perangkat tidak bisa — deployment "Anyone" tidak punya identitas pengguna (ditulis di halaman). |
| `/api-lokal` | `api-lokal` | `ApiLokal.html` | Sebagian | Sengaja: isinya dokumentasi Web App GAS, bukan dokumentasi API lokal React (spek G4 §8). |
| `/proyek` | `proyek` | `Proyek.html` | Sebagian | Tidak ada edit proyek setelah disimpan (sama seperti React); modul tidak tercatat di audit (sama seperti React). |
| `/timesheet` | `timesheet` | `Timesheet.html` | Sebagian | Tidak ada edit catatan (sama seperti React); tidak ada audit otomatis. |
| `/perawatan` | `perawatan` | `Perawatan.html` | Sebagian | Tidak ada edit peralatan & hapus satu riwayat (sama seperti React); tidak ada audit otomatis. |
| `/perbaikan` | `perbaikan` | `Perbaikan.html` | Sebagian | Tidak ada audit otomatis. |
| `/armada` | `armada` | `Armada.html` | Sebagian | Tidak ada audit otomatis. |
| `/helpdesk` | `helpdesk` | `Helpdesk.html` | Sebagian | Tidak ada edit tiket & assignee (sama seperti React); tidak ada audit otomatis. |
| `/jejak-audit` | `jejak-audit` | `JejakAudit.html` | Penuh | Lebih dari React di satu hal: log tersimpan di Sheet server, bukan lokal per browser. |
| `/pengaturan` | `pengaturan` | `Pengaturan.html` | Sebagian | Pilihan backend Lokal/Supabase/MySQL + kredensial tidak dibuat (tidak relevan — data memang sudah di Sheet); impor backup JSON & reset database tidak ada; riwayat sinkron terakhir tidak tersedia (status itu disimpan di browser React, bukan di Sheet). |

### Karyawan

| Rute React | Slug `?page=` | File GAS | Status | Alasan singkat |
|---|---|---|---|---|
| `/karyawan/absen` | `karyawan-absen` | `KaryawanAbsen.html` | Penuh | Dulu Sebagian (b5); diperbaiki putaran 2 + migrasi token: identitas dari `gasMe(TOKEN)`, tanpa `&emp=`/username ketik. Verifikasi wajah + GPS seperti project utama (2026-11-29): wajah tidak cocok → absen ditolak + antrean "Perlu verifikasi"; fingerprint tetap tidak ada (sudah dihapus dari project utama). |
| `/karyawan/riwayat` | `karyawan-riwayat` | `KaryawanRiwayat.html` | Penuh | Dulu Sebagian (b5); diperbaiki seperti di atas via `gasMe`. |
| `/karyawan/profil` | `karyawan-profil` | `KaryawanProfil.html` | Penuh | Sudah Penuh di b5; migrasi token hanya menghapus workaround `&emp=` (kini identitas dari `gasMe`). Departemen + tanggal masuk tetap diambil dari sheet karena `gasMe` tidak mengembalikannya. |
| `/karyawan/pos` | `karyawan-pos` | `KaryawanPos.html` | Penuh | Logika POS sama dengan admin; nav ringkas karyawan. |
| `/karyawan/izin` | `karyawan-izin` | `KaryawanIzin.html` | Penuh | Dulu Sebagian (b5); diperbaiki via `gasMe`; saldo & riwayat kini dari sesi server. Lampiran surat dokter tidak ada. |
| `/karyawan/gaji` | `karyawan-gaji` | `KaryawanGaji.html` | Penuh | Server memfilter slip ke pegawai sesi; tidak butuh identitas klien sama sekali. |
| `/karyawan/klaim` | `karyawan-klaim` | `KaryawanKlaim.html` | Penuh | Ditutup 2026-11-28 20:22 (file + entri `karyawan-klaim` di `PAGE_MAP` + nav di 6 halaman karyawan; KaryawanPos belum ditautkan — lihat batas). Memakai komponen klaim yang sama dengan `/klaim-pengeluaran`, difilter per pegawai di server. |

## File GAS tambahan (bukan rute React)

| File | Peran | Status |
|---|---|---|
| `Index.html` | Landing default + fallback `doGet` bila file `?page=` tidak ada | Penuh |
| `Admin.html` | Redirect stub lama `?page=admin` → `?page=dashboard` (token dipertahankan) | Penuh (sebagai stub) |
| `CMS.html` | Redirect stub lama `?page=cms` → `?page=website` | Penuh (sebagai stub) |
| `Opname.html` | Redirect stub lama `?page=opname` → `?page=stock-opname` | Penuh (sebagai stub) |
| `Style.html` | Sumber tema CSS bersama — di-inline verbatim ke tiap halaman oleh `gas-build/build-g2.py`, bukan halaman yang dilayani | Bukan halaman |
| `ComingSoon.jsx` (React) | — | Tidak dibuat — komponen mati, sesuai spek (b6) |

## Ringkasan jumlah

Dari **63 rute** project utama (`src/App.jsx`: 1 index + 53 admin + 7 karyawan + `/login` + `/belanja`):

| Status | Jumlah | Rute |
|---|---|---|
| Penuh | **47** | Semua kecuali di bawah |
| Sebagian | **16** | `/login`; `/laporan`, `/keuangan`, `/pengaturan`, `/akuntansi`, `/laporan-keuangan`, `/rekonsiliasi-bank`, `/klaim-pengeluaran`, `/proyek`, `/timesheet`, `/perawatan`, `/perbaikan`, `/armada`, `/helpdesk`, `/outlet`, `/api-lokal` |
| Tidak dibuat (file khusus) | **0** | — |
| **Total** | **63** | |

Per batch laporan parity: b1 Penjualan & Kasir 12 penuh + 1 sebagian (portal — kini penuh) dari 13; b2 Inventori & Pembelian 13 penuh + 1 stub penuh dari 14; b3 Keuangan & Laporan 2 penuh + 6 sebagian dari 8; b4 Pelanggan & Pemasaran 5 penuh + 2 sebagian + 1 stub dari 8 (+ Kontrak dicatat di HR); b5 HR & Karyawan 11 penuh + 2 sebagian dari 13 (3 sebagian karyawan — Absen/Riwayat/Izin — kini penuh via `gasMe`; tersisa Sebagian: Pegawai & Absen admin karena fingerprint); b6 Sistem 2 penuh + 8 sebagian dari 10 (+ Index penuh, ComingSoon tidak dibuat).

## Daftar batas jujur yang masih berlaku

1. **Belum pernah dites di deployment GAS sungguhan.** Semua angka di atas
   berasal dari baca kode + mock: render `HtmlService` nyata, `SpreadsheetApp`/
   `LockService` di bawah konkurensi (sesi/stok/penomoran bersamaan), `DriveApp`,
   zona waktu server, login sungguhan end-to-end, throttle PIN 5×, kedaluwarsa
   sesi 12 jam, dan sinkron ujung-ke-ujung dengan aplikasi React
   (`gas-adapter.js`) belum dieksekusi di Web App ter-deploy. Harness mock
   256/256 membuktikan logika mock, bukan perilaku server nyata.
2. **Fingerprint/WebAuthn tidak ada** di versi GAS — dan sudah dihapus dari
   project utama. Penggantinya, verifikasi wajah, SUDAH ada di Pegawai,
   Absen admin, dan KaryawanAbsen (2026-11-29). Yang tetap tidak ada:
   login sidik jari di `Login.html`.
3. **POS:** tidak ada scan barcode kamera dan cetak thermal/ESC-POS.
4. **Laporan Keuangan:** Arus Kas dihitung di browser (tidak ada `gasCashFlow`
   server) — lambat bila jurnal sangat banyak.
5. **Akuntansi:** `gasCoaSetActive` menolak menonaktifkan akun yang sudah
   terpakai di jurnal — lebih ketat dari React; perlu keputusan server bila
   perilaku React diinginkan.
6. **Klaim Pengeluaran:** tampilan tidak dibedakan admin/pegawai; penegakan
   peran hanya di server (token admin ditolak ajukan, token pegawai ditolak
   setujui/bayar). Lampiran hanya teks.
7. **Outlet aktif per perangkat tidak bisa** (deployment "Anyone" tanpa
   identitas pengguna).
8. **API Lokal sengaja diganti** dokumentasi Web App GAS (bukan API lokal React).
9. **Pengaturan:** pilihan backend Lokal/Supabase/MySQL, impor backup JSON,
   reset database, dan riwayat sinkron terakhir tidak ada/tidak relevan di GAS.
10. **Login:** tidak ada auto-redirect bila sudah login.
11. **Absen admin:** bila lokasi toko belum diatur, cek radius dilewati
    (mengikuti server, bukan diblokir seperti spek awal).
12. **Sinkron dua arah (`gas-adapter.js`):** gabung per ID dan konflik
    dimenangkan Sheets (baris tidak punya penanda "terakhir diubah"); hanya
    10 sheet yang disinkronkan (izin/cuti, gaji, dan konfigurasi website
    tidak ikut); PIN pegawai yang terdorong adalah hash SHA-256; URL Web App
    "Anyone" bisa dibaca siapa pun yang punya URL.
13. **Guard admin halaman masih probe klien** via `gasAuditLog` (khusus admin)
    — bukan via `gasMe`; komentar kedaluwarsanya sudah dihapus pada verifikasi
    ini, logika guard-nya tidak diubah dan tetap jalan (token + fungsi khusus
    admin). Penegakan peran yang sebenarnya tetap di server (`gasSave`/
    `gasDelete`/`gasReplace` kini wajib token).
14. **`/karyawan/klaim` tidak punya file/nav khusus** (temuan verifikasi akhir;
    lihat baris matriks). Satu-satunya rute tanpa file.
15. **Modul Proyek/Timesheet/Perawatan/Perbaikan/Armada/Helpdesk tidak
    tercatat otomatis di audit** — sama seperti React.
16. **Tidak ada deployment** yang dilakukan pada verifikasi ini maupun pada
    tahap-tahap parity sebelumnya.
17. **Verifikasi wajah butuh internet + CDN jsDelivr.** Library
    `@vladmandic/face-api@1.7.15` dan 3 model dimuat dari
    `cdn.jsdelivr.net` saat halaman dibuka (terverifikasi terjangkau
    2026-11-29: library 1,3 MB + 3 manifest + 3 `.bin`, semua HTTP 200).
    Bila CDN tidak terjangkau / diblokir, verifikasi gagal dimuat dan absen
    tidak bisa diproses — halaman menampilkan pesan dan TIDAK mencatat
    percobaan apa pun (bukan "tidak cocok"). GAS tidak bisa bundle file
    model, jadi tidak ada fallback offline. Kamera juga wajib diizinkan di
    browser; tanpa kamera, yang bisa dipakai hanya unggah foto.
18. **Kolom wajah di sheet `absen` (`method`, `faceDistance`, `faceMatch`,
    `faceDistanceOut`, `faceMatchOut`, `needsReview`) hanya ada di GAS.**
    Sinkron `replace` dari React mengirim baris apa adanya — baris absen
    yang dibuat murni di React (tanpa field itu) akan menimpa kolom-kolom
    tersebut dengan kosong saat sinkron. Sebaliknya, baris yang sudah
    membawa field itu (hasil tarik dari GAS) dipertahankan
    (`gas-adapter.js` `normalizeRow` tidak membuang field tak dikenal).
    Sheet `tk_wajah` sendiri TIDAK ikut sinkron (sensitif, bukan salah satu
    dari 10 sheet sinkron) — deskriptor wajah hanya hidup di Spreadsheet
    GAS, tidak pernah masuk `localStorage` React.
19. **Field `credId` mati di `src/lib/gas-adapter.js` (era sidik jari)
    SENGAJA tidak dibersihkan** pada tahap ini: baris itu menyatu dengan
    logika pengaman PIN (pin & credId dipertahankan dari lokal saat tarik),
    dan tidak ada mock harness yang mencakup `gas-adapter.js` (harness
    hanya memuat `Code.gs` di `vm`), sehingga pembersihan tidak bisa
    diverifikasi aman tanpa tes live. Dibiarkan apa adanya sampai ada
    harness sinkron / tes live.
