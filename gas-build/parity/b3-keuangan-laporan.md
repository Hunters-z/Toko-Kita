# Parity B3 — Keuangan & Laporan (GAS vs React)

Dibangun 2026-11-28. File di `google-apps-script/`: `Keuangan.html`,
`Akuntansi.html`, `LaporanKeuangan.html`, `AgingPiutang.html`,
`RekonsiliasiBank.html`, `Pengeluaran.html`, `KlaimPengeluaran.html`,
`Laporan.html`. `Code.gs` dan `src/` tidak disentuh.

Aturan yang ditegakkan di semua halaman: jurnal hanya lewat
`gasSave('tk_journal', …)` / `gasPostManualJournal` / fungsi aksi server
(`gasRecordCashBook`, `gasRecordExpense`, `gasPayClaim`,
`gasBankAdjustment`) — tidak ada tulis jurnal jalur lain; tidak ada
edit/hapus jurnal (append-only); akun CoA terpakai tidak bisa dihapus;
ekspor CSV via `gasGet`/`gasAll` lalu unduh Blob di browser; token lewat
URL, tanpa `localStorage`/`sessionStorage`/cookie; CSS `Style.html`
di-inline verbatim; nav admin lengkap sesuai `SHARED-UI.md` §2.

## Per halaman

### 1. Keuangan (`Keuangan.html`) — SEBAGIAN
Penuh: 4 kartu ringkasan via `gasCashSummary` (saldo Kas 1100 / Bank 1110
kumulatif, masuk/keluar periode, bersih, piutang, hutang), form buku kas
cepat via `gasRecordCashBook` (jenis, akun kas, akun lawan difilter per
jenis, kategori wajib, nominal > 0), tabel "Buku Kas Periode Ini" +
"Jurnal Terbaru (Semua Sumber)" via `gasGet('tk_journal')` dengan
expand-rincian per baris (ref + debit hijau / kredit merah), catatan
`tk_finance` mati.
Yang tidak sama: tidak ada `useMemo`/state reaktif — data dimuat ulang
lewat tombol "Muat ulang" dan setelah tiap pencatatan berhasil.

### 2. Akuntansi (`Akuntansi.html`) — SEBAGIAN
Penuh: 3 tab (Jurnal Umum / Chart of Accounts / Buku Besar); jurnal
manual via `gasPostManualJournal` dengan total debit/kredit live dan
tombol Simpan terkunci sampai seimbang & total > 0, minimal 2 baris,
nomor berikutnya via `gasNextDocNumber('JU')`; filter jurnal
(tanggal, akun, sumber — 11 nilai + klaim-pengeluaran); CoA tambah
(`gasCoaAdd`, kode 4 digit unik), ubah nama inline (`gasSave('tk_coa')`),
aktifkan/nonaktifkan (`gasCoaSetActive`); buku besar via `gasLedger`
(saldo awal, mutasi + saldo berjalan, saldo akhir); neraca saldo via
`gasTrialBalance` (ringkas di header + tabel lengkap, status seimbang).
Yang tidak sama / batas server: **`gasCoaSetActive` di `Code.gs`
menolak menonaktifkan akun yang sudah terpakai di jurnal** (mengembalikan
`{ok:false}`) — lebih ketat dari aplikasi React, di mana akun terpakai
"hanya bisa dinonaktifkan". Halaman tetap menyediakan tombolnya dan
menampilkan pesan error server; penghapusan akun terpakai juga ditolak
server (`gasDelete`). Bukan cacat halaman — perlu keputusan server bila
perilaku React yang diinginkan.

### 3. Laporan Keuangan (`LaporanKeuangan.html`) — SEBAGIAN
Penuh: 3 tab Laba-Rugi (`gasProfitLoss`), Neraca (`gasBalanceSheet`,
kumulatif s.d. tanggal akhir, status seimbang + selisih), klik baris akun
→ rincian jurnal via `gasLedger`; label tegas **"Laba Bersih (akuntansi,
dari jurnal)"**; ekspor CSV per tab (nama file sama seperti React, BOM
UTF-8, anti CSV-injection).
Sebagian — Arus Kas: **tidak ada `gasCashFlow` di `Code.gs`**
(`API-SERVER.md` §5 tidak mendaftarkannya), jadi arus kas dihitung di
browser dari `gasGet('tk_journal')` + `gasGet('tk_coa')` dengan
klasifikasi lawan yang sama seperti spek §3 (operasi/investasi/pendanaan,
lawan pertama, saldo awal = 1100+1110 sehari sebelum periode). Akibatnya
pada jurnal yang sangat banyak tab ini lebih lambat daripada Laba-Rugi /
Neraca yang dihitung server. Ditulis di halaman itu sendiri.

### 4. Aging Piutang (`AgingPiutang.html`) — PENUH
`gasAging` (total piutang = sisa tagihan, jumlah invoice terbuka, bucket
0–30 / 31–60 / 61–90 / >90, daftar urut paling telat dulu, jatuh tempo
default terbit + 14 hari dihitung server zona Asia/Jakarta); form
follow-up via `gasArFollowupAdd` (invoice + catatan wajib, metode
Telepon/WhatsApp/Kunjungan/Email, tanggal ingatkan lagi opsional);
riwayat follow-up via `gasGet('tk_ar_followups')`, hapus per baris via
`gasDelete`. Pembayaran tetap dicatat di halaman Invoice, seperti React.
Label di halaman menegaskan angka ini adalah **sisa tagihan**, berbeda
dari total invoice penuh di halaman Laporan.

### 5. Rekonsiliasi Bank (`RekonsiliasiBank.html`) — SEBAGIAN
Penuh: impor CSV manual (FileReader + parser klien sama seperti React:
header fleksibel kata kunci, format tanggal `YYYY-MM-DD`/`DD/MM/YYYY`/
`DD-MM-YYYY`, tanda kutip, baris tanpa tanggal valid atau 0/0 dilewati)
lalu `gasBankImport` (server menduplikasi-persis tanggal+keterangan+
nominal); kartu ringkasan (saldo Bank 1110, total mutasi, sudah/belum
cocok, selisih); tandai cocok via `gasBankMatch` (satu baris jurnal hanya
sekali, badge "Nominal berbeda" bila jumlah tidak sama); jurnal
penyesuaian via `gasBankAdjustment` (biaya/masuk, nominal dari mutasi,
`source='penyesuaian'`); teks tegas tanpa sinkron bank otomatis.
Yang tidak sama: tidak ada fungsi server khusus untuk batalkan cocok /
hapus semua impor — keduanya memakai `gasDelete` generik pada
`tk_bank_recon` / `tk_bank_statements` (jurnal penyesuaian yang sudah
dibuat tetap ada, sesuai React).

### 6. Pengeluaran (`Pengeluaran.html`) — PENUH
Form via `gasRecordExpense` (jurnal dibuat dulu, baru baris expense —
bila jurnal gagal, expense tidak disimpan); kategori → akun beban default
(Gaji 5300, Bahan baku 5100, lainnya 5200, bisa diubah per entri);
dibayar dari Kas 1100 / Bank 1110; riwayat dengan badge nomor jurnal /
"Tanpa jurnal"; total pengeluaran; tombol sinkronisasi lama via
`gasSyncLegacyExpenses` (idempotent lewat `journalId`, memakai `source`
tersimpan, fallback Kas 1100 — perbaikan atas perilaku React yang selalu
memaksa Kas 1100). Tidak ada edit/hapus pengeluaran, seperti React.

### 7. Klaim Pengeluaran (`KlaimPengeluaran.html`) — SEBAGIAN
Penuh: ajukan via `gasSubmitClaim`, setujui/tolak via `gasDecideClaim`,
tandai dibayar via `gasPayClaim` — satu jalur jurnal bervalidasi
(`postJournal_`, nomor `JU-YYYYMM-NNNN`), bukan `appendJournal` tanpa
validasi seperti `hr.js` React; **saat dibayar, baris expense dibuat
DENGAN `journalId` + `expenseAccount` (5200)** — perbaikan celah
duplikasi beban G3 §9.2; status Diajukan → Disetujui/Ditolak → Dibayar;
header jumlah menunggu + total dibayar; lampiran hanya teks (bukan
upload foto).
Yang tidak sama: halaman **tidak bisa membedakan tampilan
admin/pegawai** — `gasGetSettings` tidak mengembalikan peran, dan
`gasGet('tk_expense_claims')` mengembalikan semua klaim ke token apa pun.
Form ajukan ditampilkan untuk semua, tombol admin juga; penegakan peran
hanya terjadi di server (token admin ditolak `gasSubmitClaim`, token
pegawai ditolak `gasDecideClaim`/`gasPayClaim`) dan pesan error server
ditampilkan. Daftar klaim tidak difilter per pegawai di halaman. Bila
filter peran per-pegawai diinginkan, perlu fungsi server yang
mengembalikan peran / klaim milik sendiri. Ditulis di halaman itu sendiri.

### 8. Laporan (`Laporan.html`) — SEBAGIAN
Penuh: periode + preset Hari ini / 7 hari / 30 hari / Semua;
`gasSalesSummary` (omzet, laba kotor, pengeluaran, jumlah transaksi,
item terjual, produk terlaris); kartu dengan label yang dibedakan tegas —
**"Laba bersih (operasional)"** (= laba kotor − pengeluaran) dan
**"Laba kas"** (= omzet − pengeluaran), plus catatan bahwa keduanya bukan
"Laba bersih (akuntansi, dari jurnal)"; daftar transaksi (maks 50 tampil,
CSV lengkap), kehadiran per pegawai (dari `gasGet('absen')` +
`gasGet('pegawai')`), piutang/invoice; 5 ekspor CSV (ringkasan, produk
terlaris, transaksi, piutang, kehadiran) dengan BOM + anti CSV-injection.
Yang tidak sama: grafik batang recharts diganti tabel + bar HTML/CSS
sederhana; "Total piutang" memakai **total invoice penuh** (bukan sisa)
sesuai React, dengan penjelasan eksplisit di halaman bahwa Aging Piutang
adalah acuan sisa tagihan.

## Tes (tanpa deployment)

- `node --check` pada JS inline hasil ekstrak tiap file: **8/8 lolos**.
- Struktur HTML (`python html.parser`, tag berpasangan): **8/8 lolos**.
- Tidak ada `localStorage`/`sessionStorage` di halaman mana pun;
  Style.html ter-inline; token dibaca dari URL.
- Mock `google.script.run` minimal (`/tmp/mock_g3.js`, DOM stub +
  `vm`, semantik server ditiru: `postJournal_` bervalidasi, penomoran
  `JU-YYYYMM-NNNN`, `gasPayClaim`, `gasTrialBalance`): **semua lolos** —
  bayar klaim `clm_1` (Disetujui, Rp 150.000) → status `Dibayar`,
  expense dibuat dengan `journalId JU-202611-0003` +
  `expenseAccount 5200`, jurnal `klaim-pengeluaran` seimbang
  (D 5200 / K 1100), bayar ulang ditolak (tetap 1 jurnal); neraca saldo
  tampil "debit Rp 500.000 = kredit Rp 500.000 · seimbang".

## Yang TIDAK bisa dites tanpa deployment GAS sungguhan

- Perilaku nyata `HtmlService` (file HTML dirender, `?page=` routing,
  `PAGE_MAP`), `SpreadsheetApp`/`LockService` (konkurensi, penomoran
  atomik), `Session`/zona waktu server Asia/Jakarta, dan `DriveApp`.
- Alur login sungguhan (PIN, throttle, token 12 jam) dan penegakan peran
  ujung-ke-ujung (termasuk temuan §7 di atas: pegawai bisa membaca semua
  klaim lewat `gasGet`).
- `gasCoaSetActive` menolak nonaktifkan akun terpakai — perilaku server
  ini hanya bisa diverifikasi terhadap `Code.gs` yang dibaca, bukan
  dieksekusi.
- Arus Kas klien-side pada jurnal ribuan baris (kinerja), impor CSV
  besar, dan sinkron ujung-ke-ujung dengan aplikasi React
  (`gas-adapter.js`).
