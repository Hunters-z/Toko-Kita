# G3 — Keuangan & Laporan (Spesifikasi GAS Toko-Kita)

> Inventarisasi dari aplikasi utama (React SPA, `src/pages/` + `src/lib/accounting.js`,
> `src/lib/report.js`, `src/lib/hr.js`, `src/lib/store.js`, `src/lib/erpModulesStore.js`).
> HANYA inventarisasi — tidak ada file `src/` atau `google-apps-script/` yang diubah.
> Rute (dari `src/App.jsx`): `/keuangan`, `/akuntansi`, `/laporan-keuangan`,
> `/aging-piutang`, `/rekonsiliasi-bank`, `/pengeluaran`, `/klaim-pengeluaran`
> (alias `/klaim`), `/laporan`.

## 0. Fondasi bersama (dipakai semua halaman keuangan)

### 0.1 Prinsip: semua angka dari jurnal

Satu-satunya sumber kebenaran keuangan adalah **jurnal double-entry**. Saldo akun,
laba-rugi, neraca, arus kas, dan ringkasan kas semuanya dihitung ulang dari jurnal
(on-read, tanpa angka tersimpan). POS, Pembelian, Produksi, Invoice, Pengeluaran,
Gaji, dan Buku Kas semuanya menulis ke jurnal yang sama — jadi laporan di sini
otomatis mencakup transaksi modul lain.

### 0.2 Chart of Accounts (CoA) — 14 akun bawaan

| Kode | Nama | Jenis | Saldo normal |
|------|------|-------|--------------|
| 1100 | Kas | aset | debit |
| 1110 | Bank | aset | debit |
| 1200 | Piutang Usaha | aset | debit |
| 1300 | Persediaan | aset | debit |
| 1400 | Uang Muka Diterima | kewajiban | kredit |
| 2100 | Hutang Usaha | kewajiban | kredit |
| 2200 | PPN Keluaran | kewajiban | kredit |
| 2210 | PPN Masukan | aset | debit |
| 3100 | Modal | modal | kredit |
| 4100 | Pendapatan Penjualan | pendapatan | kredit |
| 4200 | Pendapatan Jasa | pendapatan | kredit |
| 5100 | HPP | beban | debit |
| 5200 | Beban Operasional | beban | debit |
| 5300 | Beban Gaji | beban | debit |

Field akun: `code` (4 digit angka, unik), `name`, `type` (aset/kewajiban/modal/
pendapatan/beban), `active` (boolean). Akun bawaan yang belum ada ditambah otomatis
saat pertama dibuka (`ensureCoA`); akun baru boleh ditambah user.

### 0.3 Jurnal — bentuk data

Entri jurnal: `{ id, date, memo, ref, source, lines[], createdAt }`.
Baris jurnal: `{ account, accountName, debit, credit }` — satu baris hanya boleh
debit ATAU kredit (tidak keduanya, tidak keduanya nol), nominal dibulatkan ke rupiah.

- `id`: penomoran otomatis `JU-YYYYMM-NNNN` (per bulan, urut dari jumlah entri
  bulan itu + 1), mis. `JU-202611-0007`.
- `source`: `pos | pembelian | produksi | invoice | pembayaran-invoice |
  pengeluaran | buku-kas | gaji | manual | penyesuaian | klaim-pengeluaran`.
- `ref`: nomor dokumen asal (mis. nomor invoice / ID transaksi).
- `date`: `YYYY-MM-DD`; `memo`: keterangan bebas.

### 0.4 Aturan `postJournal` (satu-satunya penulis jurnal yang valid)

1. Minimal 2 baris.
2. Setiap baris: akun harus ada di CoA dan masih aktif; nominal ≥ 0; tidak boleh
   debit dan kredit sekaligus; tidak boleh keduanya 0.
3. **Total debit harus = total kredit, dan > Rp 0** — jika tidak, entri ditolak
   dengan error (tidak ada jurnal setengah jadi).
4. `accountName` diisi otomatis dari CoA saat posting (denormalisasi, supaya
   laporan tetap bisa dibaca walau nama akun diubah kemudian).

### 0.5 Jurnal otomatis dari transaksi (pola yang harus dipertahankan di GAS)

| Peristiwa | Jurnal |
|-----------|--------|
| Terbit invoice | D Piutang 1200 / K Pendapatan Penjualan 4100 (sebesar total invoice; idempotent via `journalPosted`/`journalId`) |
| Bayar invoice | D Kas 1100 (tunai) atau Bank 1110 (transfer/bank) / K Piutang 1200 |
| Pengeluaran | D akun beban pilihan / K Kas 1100 atau Bank 1110 |
| Buku kas (pemasukan) | D Kas/Bank / K akun lawan (pendapatan/kewajiban/aset) |
| Buku kas (pengeluaran) | D akun lawan (beban/aset/kewajiban) / K Kas/Bank |
| Klaim dibayar | D Beban Operasional 5200 / K Kas 1100 |
| Penyesuaian rekonsiliasi (biaya bank) | D akun beban / K Bank 1110 |
| Penyesuaian rekonsiliasi (pemasukan) | D Bank 1110 / K akun lawan |

### 0.6 Penyimpanan (localStorage utama → padanan Sheet di GAS)

| Key utama | Isi | Catatan |
|-----------|-----|---------|
| `tk_coa` | CoA | via `erpModulesStore` (get/setStore) |
| `tk_journal` | semua entri jurnal | kunci utama seluruh modul keuangan |
| `tk_ar_followups` | follow-up piutang | lihat §5 |
| `tk_bank_statements` | mutasi bank impor CSV | lihat §6 |
| `tk_bank_recon` | pencocokan mutasi ↔ jurnal | lihat §6 |
| `tk_expense_claims` | klaim pengeluaran pegawai | di `src/lib/hr.js`, bukan accounting.js |
| DB utama (`loadDB`/`saveDB`): `expenses[]`, `invoices[]`, `txs[]`, `employees[]`, `attendance[]` | pengeluaran, invoice, transaksi POS, pegawai, absensi | dipakai §7–§8 |
| `tk_finance` | **MATI / tidak dipakai** | Data buku kas lama; halaman Keuangan menegaskan semua angka dari `tk_journal`. Jangan dihidupkan lagi di GAS. |

Format uang: `Rp` + ribuan pemisah titik (`id-ID`), dibulatkan (`Math.round`).
Tanggal: string `YYYY-MM-DD`; default periode = awal bulan berjalan s.d. hari ini.

---

## 1. Keuangan — `/keuangan` (`Finance.jsx`)

### (1) Tujuan
Dashboard kas harian + pencatatan cepat pemasukan/pengeluaran (buku kas). Semua
saldo dihitung dari jurnal, bukan dari tabel kas terpisah.

### (2) Data + field penting
- Jurnal (`tk_journal`, semua `source`), difilter `source === 'buku-kas'` untuk
  tabel buku kas.
- Ringkasan kas (`getCashSummary(start, end)`):
  `kas` = saldo 1100; `bank` = saldo 1110; `totalKasBank` = 1100+1110;
  `piutang` = saldo 1200; `hutang` = saldo 2100; `masuk` = total debit 1100/1110
  dalam periode; `keluar` = total kredit 1100/1110 dalam periode;
  `bersih = masuk − keluar`.
- Kartu atas: Saldo Kas (1100), Saldo Bank (1110), Pemasukan Periode, Pengeluaran
  Periode. Catatan: saldo kas/bank adalah saldo **kumulatif** (tidak dibatasi
  periode), sedangkan masuk/keluar dibatasi periode.

### (3) Aksi utama
- **Catat buku kas** (form cepat): pilih jenis (Pemasukan/Pengeluaran), akun kas
  (Kas 1100 / Bank 1110), akun lawan (dropdown CoA aktif — Pemasukan hanya
  `pendapatan/kewajiban/aset`, Pengeluaran hanya `beban/aset/kewajiban`;
  akun 1100/1110 tidak boleh jadi lawan), kategori (teks bebas), jumlah,
  catatan opsional. Submit → `postJournal` 2 baris (lihat §0.5); memo =
  `"<kategori> — <catatan>"`; tanggal = hari ini; `source='buku-kas'`.
  Setelah sukses form dikosongkan + toast menampilkan nomor jurnal baru.
- **Lihat rincian jurnal**: klik baris tabel → expand menampilkan `ref` +
  tiap baris (akun — nama, Debit hijau / Kredit merah). Jenis
  Pemasukan/Pengeluaran per baris ditentukan dari ada/tidaknya debit di
  1100/1110.
- Dua tabel: "Buku Kas Periode Ini" (hanya `source='buku-kas'`, urut tanggal
  desc) dan "Jurnal Terbaru (Semua Sumber)" (10 entri terakhir semua source,
  termasuk POS/Pembelian/Produksi/Invoice).

### (4) Filter / pencarian / periode
- Periode tanggal `start` s.d. `end` (default: tanggal 1 bulan ini s.d. hari ini)
  — memfilter ringkasan masuk/keluar dan tabel buku kas (saldo kas/bank tetap
  kumulatif). Tidak ada pencarian teks.

### (5) Validasi penting
- Nominal harus bilangan bulat > 0 (dibulatkan); kategori wajib diisi.
- Akun lawan tidak boleh 1100/1110 (dicegah di dropdown, bukan di `postJournal`).
- Semua validasi `postJournal` §0.4 berlaku; error ditampilkan sebagai toast.

### (6) Yang TIDAK BISA sama di GAS
- Perhitungan saldo "langsung dari jurnal" di GAS berarti tiap buka halaman harus
  memindai seluruh sheet Jurnal (atau memakai kolom saldo berjalan yang
  dihitung server-side) — tidak ada `useMemo`/state reaktif; perlu tombol
  refresh / hitung ulang eksplisit bila sheet diubah dari luar.
- Toast + expand-row adalah interaksi UI; di GAS (HTML Service) perlu
  diimplementasikan ulang, bukan bawaan.

---

## 2. Akuntansi — `/akuntansi` (`Accounting.jsx`)

Tiga tab dalam satu halaman: **Jurnal Umum | Chart of Accounts | Buku Besar**.

### (1) Tujuan
Pusat akuntansi: tulis jurnal manual, kelola CoA, dan lihat buku besar per akun
plus neraca saldo.

### (2) Data + field penting
- Jurnal (`tk_journal`) lengkap dengan `lines[]`.
- CoA (`tk_coa`): `code, name, type, active`.
- Buku besar (`getLedger(akun, start, end)`): `opening` (saldo sebelum `start`),
  `rows[]` = `{ journalId, date, memo, ref, source, debit, credit, balance }`
  (saldo berjalan), `closing`.
- Neraca saldo (`getTrialBalance()`): per akun yang pernah bermutasi —
  `code, name, type, debit, credit` (saldo akhir di sisi normalnya; saldo
  berlawanan mis. kas minus tampil di kolom sebaliknya); `totalDebit`,
  `totalCredit`, `balanced` (harus sama). Ditampilkan ringkas di header tab.

### (3) Aksi utama
- **Jurnal manual**: tanggal + memo + N baris (default 2: 1100 / 4100).
  Tiap baris: dropdown akun aktif, input Debit ATAU Kredit (mengisi satu
  mengosongkan yang lain). Tombol + Tambah baris / Hapus baris (minimal 2 baris).
  Total debit vs total kredit + status "seimbang / belum seimbang" tampil
  live; tombol Simpan **nonaktif sampai seimbang dan total > 0**.
  Nomor jurnal berikutnya (`JU-YYYYMM-NNNN`) ditampilkan sebelum simpan.
  Simpan → `postJournal(source='manual')`.
- **CoA — tambah akun**: kode 4 digit, nama, jenis. **Ubah nama** akun (inline
  edit; kode tidak bisa diubah). **Nonaktifkan / Aktifkan** akun.
- **Buku besar**: pilih akun + rentang tanggal → saldo awal, daftar mutasi
  dengan saldo berjalan, saldo akhir.

### (4) Filter / pencarian / periode
- Jurnal: filter tanggal dari–sampai, filter akun (entri yang punya baris akun
  itu), filter sumber (11 nilai `source`, lihat §0.3 + `''` = semua). Urut
  tanggal desc lalu id desc.
- Buku besar: pilih akun + tanggal dari–sampai (kosong = tanpa batas).

### (5) Validasi penting
- Tambah akun: kode wajib 4 digit angka, nama wajib, jenis harus salah satu
  dari 5 jenis, kode tidak boleh duplikat.
- Jurnal manual: semua aturan `postJournal` §0.4; tombol simpan terkunci
  sampai seimbang.
- **Akun yang sudah dipakai di jurnal TIDAK bisa dihapus** — hanya bisa
  dinonaktifkan (alasan: laporan lama tetap bisa ditelusur). Akun nonaktif
  tidak bisa dipakai di jurnal baru. UI memberi peringatan saat menonaktifkan
  akun yang sudah terpakai.

### (6) Yang TIDAK BISA sama di GAS
- Tidak ada edit/hapus jurnal yang sudah diposting di aplikasi utama (tidak ada
  tombolnya) — GAS harus mempertahankan sifat yang sama: jurnal bersifat
  append-only; koreksi hanya lewat jurnal penyesuaian baru (`source='penyesuaian'`).
- Validasi "tombol simpan nonaktif sampai seimbang" adalah logika client-side
  React; di GAS harus ada validasi ganda: di form (JS) dan di server
  (`google.script.run` / Code.gs) karena client GAS tidak bisa dipercaya
  sendirian.
- Perhitungan neraca saldo & buku besar butuh scan penuh sheet Jurnal di
  server — pertimbangkan cache/saldo berjalan bila baris jurnal sudah ribuan.

---

## 3. Laporan Keuangan — `/laporan-keuangan` (`FinancialReports.jsx`)

Tiga tab: **Laba-Rugi | Neraca | Arus Kas**.

### (1) Tujuan
Tiga laporan keuangan standar, semuanya dihitung langsung dari jurnal untuk
periode yang dipilih.

### (2) Data + field penting
- **Laba-Rugi** (`getProfitLoss(start, end)`): `revenue` = akun jenis
  `pendapatan` (per akun + total), `expense` = akun jenis `beban` (per akun +
  total), `netProfit = revenue − expense`. Hanya akun bersaldo ≠ 0 yang
  ditampilkan; saldo per akun = kredit − debit (pendapatan) / debit − kredit
  (beban) dalam periode.
- **Neraca** (`getBalanceSheet(end)`): kumulatif s.d. tanggal akhir (bukan
  periode!). `assets` (jenis aset), `liabilities` (kewajiban), `equity`
  (modal), `retainedProfit` = laba-rugi kumulatif s.d. tanggal neraca,
  `totalAssets`, `totalLiabEquity = kewajiban + modal + laba berjalan`,
  `balanced` (aset harus = kewajiban+modal+laba; bila tidak tampil selisih).
- **Arus Kas** (`getCashFlow(start, end)`): `opening` = saldo 1100+1110 sehari
  sebelum `start`; per kelompok `operasi/investasi/pendanaan` =
  `{ masuk, keluar, rows[] }`; `netChange`; `closing = opening + netChange`.
  Tiap baris kas: `{ journalId, date, memo, ref, source, account, accountName,
  masuk, keluar, lawan }` (lawan = akun non-kas pada jurnal yang sama).
  Klasifikasi dari **akun lawan** baris kas:
  - Operasi: lawan `4xxx` (pendapatan), `5xxx` (beban), 1200 (piutang),
    2100 (hutang), 2200/2210 (PPN), 1400 (uang muka).
  - Pendanaan: lawan `3xxx` (modal) atau `2xxx` lain.
  - Investasi: sisanya (aset non-kas, mis. 1300 persediaan).
  Perhatian: klasifikasi memakai lawan **pertama** saja bila jurnal punya
  banyak baris non-kas.

### (3) Aksi utama
- Ganti tab laporan; klik baris akun (Laba-Rugi & Neraca) → expand menampilkan
  rincian jurnal penyusun akun itu pada periode tersebut (via `getLedger`,
  lengkap dengan saldo awal bila ada).
- **Ekspor CSV** per tab, nama file `laba-rugi-<start>-sd-<end>.csv` /
  `neraca-<end>.csv` / `arus-kas-<start>-sd-<end>.csv`, BOM UTF-8, sel yang
  diawali `= + - @ | %` diberi awalan `'` (anti CSV-injection; angka murni
  tidak disentuh).

### (4) Filter / pencarian / periode
- Satu pasang tanggal dari–sampai untuk semua tab (default: awal bulan s.d.
  hari ini). Laba-rugi & arus kas memakai rentang itu; neraca hanya memakai
  tanggal akhir (kumulatif). Tidak ada pencarian teks.

### (5) Validasi penting
- Tidak ada input nominal — semua angka turunan jurnal. Yang dijaga: neraca
  harus seimbang (`balanced`); bila tidak, tampil selisih merah (indikasi
  jurnal bermasalah — secara teori tidak bisa terjadi karena `postJournal`
  selalu seimbang, kecuali data jurnal ditulis jalur lain, lihat §8.(6)).

### (6) Yang TIDAK BISA sama di GAS
- Hitung-ulang laporan dari ribuan baris jurnal di client HTML GAS akan lambat;
  hitung di Code.gs (server) dan kirim hasil jadi ke halaman.
- Ekspor CSV di GAS: unduh file lewat `google.script.run` tidak bisa langsung
  memicu download seperti `Blob` di browser — perlu pola unduh via
  `DriveApp`/`ContentService` atau tampilkan CSV untuk disalin, atau buat file
  di Drive user.
- Expand rincian per akun = panggilan server tambahan per klik; di GAS perlu
  loading state eksplisit (tidak ada `useMemo` reaktif).

---

## 4. Aging Piutang — `/aging-piutang` (`Aging.jsx`)

### (1) Tujuan
Mengetahui piutang yang belum lunas, dikelompokkan menurut umur keterlambatan,
plus mencatat follow-up penagihan per invoice.

### (2) Data + field penting
- Invoice dari DB utama: `{ id, customer, desc, total, status, at, dueDate,
  payments: [{ date, amount, method, note, journalId }], paidAmount, journalId,
  journalPosted, isDP }`.
- Turunan per invoice (dari `src/lib/accounting.js`):
  - `invoicePaidAmount` = jumlah `payments[].amount` (atau `paidAmount` bila
    tidak ada array payments).
  - `invoiceRemaining = max(total − terbayar, 0)`.
  - `invoiceDueDate` = `dueDate` bila ada, jika tidak `at + 14 hari`.
  - `invoiceDaysOverdue` = hari ini − jatuh tempo (0 bila sudah lunas atau
    belum jatuh tempo).
  - `invoiceStatus`: `Dibayar` (terbayar ≥ total) · `Sebagian` / `DP` (terbayar
    sebagian; `DP` bila `isDP`) · `Jatuh Tempo` (lewat tanggal + belum lunas) ·
    `Menunggu`.
- Hanya invoice dengan `remaining > 0` yang tampil, urut paling telat dulu.
- Bucket umur (dari jatuh tempo; belum jatuh tempo dihitung umur 0 → bucket
  pertama): **0–30 hari | 31–60 hari | 61–90 hari | > 90 hari**.
- Follow-up (`tk_ar_followups`): `{ id ('FU-' + base36 timestamp), invoiceId,
  customer, date (hari ini), method, note, nextDate }`.
  `method`: Telepon / WhatsApp / Kunjungan / Email.

### (3) Aksi utama
- Lihat kartu ringkasan: total piutang + jumlah invoice terbuka + total per
  bucket.
- **Catat follow-up**: pilih invoice terbuka (dropdown menampilkan sisa
  tagihan), cara, catatan hasil, tanggal ingatkan lagi (opsional) → simpan
  (paling baru di atas).
- **Hapus follow-up** (per baris riwayat; tanpa konfirmasi).
- Pembayaran TIDAK dicatat di sini — dicatat di halaman Invoice; sisa tagihan
  di sini otomatis ikut berubah (karena dihitung dari `payments[]`).

### (4) Filter / pencarian / periode
- Tidak ada filter tanggal/pencarian di halaman ini. Satu-satunya penyaring
  adalah "sisa > 0".

### (5) Validasi penting
- Follow-up wajib pilih invoice dan wajib isi catatan.
- Umur negatif (belum jatuh tempo) dijepit ke 0 — tidak ada bucket negatif.

### (6) Yang TIDAK BISA sama di GAS
- Perhitungan umur memakai "hari ini" server vs client bisa selisih zona waktu;
  di GAS tentukan satu zona (Asia/Jakarta) secara eksplisit di Code.gs.
- `dueDate` default (at + 14 hari) adalah aturan bisnis yang harus ditulis
  eksplisit di GAS — jangan sampai invoice tanpa `dueDate` dianggap tidak
  pernah jatuh tempo.

---

## 5. Rekonsiliasi Bank — `/rekonsiliasi-bank` (`BankReconciliation.jsx`)

### (1) Tujuan
Mencocokkan mutasi rekening koran bank dengan jurnal akun Bank (1110) secara
manual. **Ditegaskan di halaman: tanpa sinkron bank otomatis, tanpa koneksi
ke bank mana pun.**

### (2) Data + field penting
- Mutasi bank impor (`tk_bank_statements`): `{ id ('STMT-' + base36 + '-' + n),
  date, desc, debit, credit, importedAt }`.
- Pencocokan (`tk_bank_recon`): `{ id ('REC-' + base36), statementId,
  journalId, matchedAt, amountMatch (boolean), adjustment? (boolean) }`.
- Kandidat jurnal: baris jurnal akun **1110 saja**, tiap baris jadi satu
  kandidat `{ journalId, date, memo, ref, source, debit, credit }`.
- Ringkasan atas: saldo Bank di buku (saldo akun 1110), total mutasi diimpor
  (Σ debit−kredit), sudah dicocokkan, belum cocok (jumlah mutasi + jumlah
  baris jurnal), selisih mutasi belum cocok.

### (3) Aksi utama
- **Impor CSV mutasi**: pilih file `.csv` (FileReader, client-side). Header
  dikenali fleksibel berdasarkan kata kunci: tanggal (`tanggal/date`),
  keterangan (`keterangan/deskripsi/description`), debit (`debit/masuk`),
  kredit (`kredit/credit/keluar`) — kolom keterangan boleh absen.
  Parser CSV sendiri (penanganan tanda kutip `"`). Format tanggal diterima:
  `YYYY-MM-DD`, `DD/MM/YYYY`, `DD-MM-YYYY`. Baris tanpa tanggal valid atau
  debit=kredit=0 dilewati. Minimal 2 baris (header + 1 data) atau impor
  ditolak. Mutasi baru ditambahkan di depan daftar lama (impor berulang
  menumpuk — tidak ada dedup).
- **Tandai cocok**: untuk tiap mutasi belum cocok, pilih satu baris jurnal Bank
  yang belum dicocokkan → simpan record recon. `amountMatch` = apakah
  (debit−kredit) jurnal sama persis dengan (debit−kredit) mutasi; bila beda,
  toast memperingatkan "Nominal berbeda" dan baris yang sudah dicocokkan
  diberi badge "Nominal berbeda" (tetap tercatat cocok).
- **Buat jurnal penyesuaian** (alternatif bila mutasi tidak ada di buku):
  jenis `biaya` (biaya bank/potongan — D akun beban pilihan / K Bank 1110) atau
  `masuk` (pemasukan belum tercatat — D Bank 1110 / K akun lawan pilihan,
  default lawan 5200). Nominal = `debit` mutasi bila > 0, jika tidak `credit`.
  Jurnal `source='penyesuaian'`, `ref` = id mutasi, memo =
  `"Penyesuaian rekonsiliasi bank: <desc>"`; record recon dibuat sekaligus
  dengan `adjustment: true` + `amountMatch: true`.
- **Batalkan cocok** (per baris yang sudah dicocokkan; jurnal penyesuaian yang
  sudah dibuat TIDAK dihapus — hanya pencocokannya yang batal).
- **Hapus semua impor**: konfirmasi `window.confirm`; menghapus semua mutasi +
  semua pencocokan, jurnal yang sudah dibuat tetap ada.

### (4) Filter / pencarian / periode
- Tidak ada filter tanggal/pencarian. Daftar dipisah dua kelompok: "belum cocok"
  dan "sudah dicocokkan". Urutan baris jurnal kandidat: tanggal desc.

### (5) Validasi penting
- File CSV wajib punya header tanggal+debit+kredit yang dikenali; isi kosong
  atau tanpa baris valid → impor ditolak dengan pesan error.
- Cocok wajib pilih baris jurnal dulu; satu baris jurnal hanya bisa dicocokkan
  sekali (kandidat yang sudah cocok tidak muncul lagi di dropdown).
- Nominal penyesuaian diambil dari mutasi (bukan input bebas) — tidak bisa
  salah ketik jumlah.

### (6) Yang TIDAK BISA sama di GAS
- **Upload file CSV di GAS (HTML Service) tidak bisa dibaca dengan FileReader
  lalu `setStore` lokal** — file harus diunggah ke server (`google.script.run`
  dengan blob / Drive picker) lalu diparse di Code.gs, atau diparse di client
  lalu dikirim baris demi baris. Ini perbedaan arsitektur terbesar halaman ini.
- Tidak ada sinkron bank otomatis di kedua versi — jangan menjanjikan fitur
  itu di GAS.
- Impor berulang menumpuk duplikat (tanpa dedup) — di GAS pertimbangkan
  peringatan/dedup berdasarkan (tanggal + keterangan + nominal), karena
  mengimpor ulang file yang sama adalah kesalahan yang mudah terjadi.

---

## 6. Pengeluaran — `/pengeluaran` (`Expenses.jsx`)

### (1) Tujuan
Mencatat pengeluaran operasional toko; tiap pengeluaran langsung menjadi jurnal.

### (2) Data + field penting
- Pengeluaran di DB utama (`db.expenses[]`): `{ id ('x' + timestamp), desc,
  cat, amount, at (ISO), source ('1100'/'1110'), journalId?, expenseAccount? }`.
- Kategori → akun beban default:
  Gaji → 5300; Sewa → 5200; Listrik & Air → 5200; Transport → 5200;
  Bahan baku → 5100; Lain-lain → 5200.
  Akun beban bisa diubah per entri (dropdown semua akun aktif jenis `beban`).
- Total pengeluaran = Σ `amount` semua baris (tanpa filter periode).

### (3) Aksi utama
- **Catat pengeluaran**: keterangan + kategori (otomatis mengisi akun beban
  default) + akun beban (bisa diubah) + dibayar dari (Kas 1100 / Bank 1110) +
  jumlah → `postJournal(source='pengeluaran', memo="Pengeluaran: <desc>
  (<kategori>)", tanggal hari ini)`: D akun beban / K Kas/Bank; simpan baris
  expense dengan `journalId` + `expenseAccount`. Toast menampilkan nomor jurnal.
- **Sinkronisasi pengeluaran lama** (tombol muncul hanya bila ada baris tanpa
  `journalId`): buatkan jurnal untuk tiap baris lama satu per satu —
  tanggal dari `at`, akun beban dari `expenseAccount` atau kategori,
  **sumber dana selalu Kas 1100** (bukan `source` tersimpan), idempotent lewat
  `journalId` (baris yang sudah punya jurnal dilewati; klik dua kali tidak
  dobel). Hasil: jumlah berhasil + gagal dilaporkan.
- Daftar riwayat: tiap baris menampilkan desc, kategori, akun beban + tanggal,
  badge nomor jurnal atau badge merah "Tanpa jurnal", jumlah merah.
- Tidak ada edit/hapus pengeluaran di halaman ini.

### (4) Filter / pencarian / periode
- Tidak ada filter tanggal/pencarian. Daftar tampil apa adanya (urutan input
  terbaru dulu).

### (5) Validasi penting
- Jumlah harus > 0 (dibulatkan); keterangan wajib diisi.
- Semua aturan `postJournal` §0.4; bila jurnal gagal, baris expense TIDAK
  disimpan (jurnal dulu, baru simpan expense).

### (6) Yang TIDAK BISA sama di GAS
- **Celah nyata (temuan, lihat §9)**: pengeluaran hasil bayar klaim (§7) dibuat
  tanpa `journalId`, sehingga tombol sinkronisasi lama akan membuatkan jurnal
  KEDUA untuk pengeluaran yang jurnalnya sudah ada — duplikasi beban. Di GAS
  ini harus diperbaiki: saat bayar klaim, isi `journalId` + `expenseAccount`
  pada baris expense yang dibuat.
- Sinkronisasi lama yang memaksa sumber dana ke Kas 1100 (mengabaikan sumber
  asli) adalah perilaku yang harus diputuskan ulang di GAS: pakai `source`
  tersimpan bila ada, fallback 1100.

---

## 7. Klaim Pengeluaran — `/klaim-pengeluaran` (`ExpenseClaims.jsx`)

### (1) Tujuan
Alur klaim pengeluaran pegawai: pegawai mengajukan → admin menyetujui/menolak →
admin menandai dibayar (saat itulah uang benar-benar dicatat).

### (2) Data + field penting
- Klaim (`tk_expense_claims`, via `src/lib/hr.js`): `{ id ('clm_' + uid),
  employeeId, date, desc, amount, note, status, createdAt, decidedAt?, paidAt? }`.
- Status: `Diajukan → Disetujui / Ditolak`; `Disetujui → Dibayar`. Tidak ada
  status lain; tidak ada alur kembali (mis. Disetujui tidak bisa kembali ke
  Diajukan).
- Peran: admin (`getAdminSession`) melihat SEMUA klaim; pegawai
  (`getPegawaiSession`, dicocokkan ke `db.employees` via `employeeId`) hanya
  melihat klaim miliknya dan hanya bisa mengajukan. Form ajukan hanya tampil
  untuk pegawai yang berhasil dicocokkan ke data pegawai (`me` ada).
- `note`: catatan/lampiran teks bebas (contoh: "Kwitansi SPBU no. 123, foto
  kwitansi tersimpan di arsip toko") — **bukan upload file**, hanya teks.

### (3) Aksi utama
- **Ajukan klaim** (pegawai): tanggal pengeluaran (default hari ini), nominal,
  keterangan, catatan/lampiran → status awal `Diajukan`.
- **Setujui / Tolak** (admin, hanya saat `Diajukan`): ubah status + isi
  `decidedAt`. Tanpa alasan penolakan (tidak ada fieldnya).
- **Tandai dibayar** (admin, hanya saat `Disetujui`) — tiga efek sekaligus:
  1. Tambah baris ke `db.expenses`: desc = `"Klaim <nama pegawai>: <desc>"`,
     `cat='Lain-lain'`, `amount`, `at` = sekarang;
  2. Jurnal: D Beban Operasional 5200 / K Kas 1100 (selalu 5200/1100, tanpa
     pilihan akun/sumber dana);
  3. Klaim → `Dibayar` + `paidAt`.
- Header menampilkan jumlah klaim menunggu + total nominal yang sudah dibayar
  (pada klaim yang terlihat oleh peran itu).

### (4) Filter / pencarian / periode
- Tidak ada filter tanggal/pencarian. Daftar urut `createdAt` desc; admin
  melihat semua, pegawai hanya miliknya.

### (5) Validasi penting
- Keterangan wajib; nominal harus > 0.
- Transisi status dijaga oleh UI (tombol hanya muncul pada status yang tepat)
  — tidak ada validasi server-side di jalur ini.
- Hanya admin yang bisa menyetujui/menolak/membayar; pegawai tidak bisa
  mengubah klaim setelah diajukan (tidak ada tombol edit/batal).

### (6) Yang TIDAK BISA sama di GAS
- **Jurnal klaim TIDAK melewati `postJournal`** — `hr.js:appendJournal`
  mendorong entri langsung ke `tk_journal` tanpa cek debit=kredit, tanpa cek
  akun aktif, dan nomornya `jrn_…` (bukan `JU-YYYYMM-NNNN`). Di GAS, samakan
  jalurnya dengan `postJournal` (atau validasi setara di Code.gs) supaya
  neraca saldo tidak bisa rusak dari jalur ini.
- **Celah duplikasi** (lihat §6.(6)): baris expense hasil bayar klaim dibuat
  tanpa `journalId`/`expenseAccount` — di GAS isi kedua field itu saat bayar.
- Peran admin/pegawai di GAS harus ditegakkan di **server** (Code.gs +
  `Session.getActiveUser()`), bukan hanya dengan menyembunyikan tombol di
  HTML — karena klaim menyangkut uang.
- Lampiran hanya teks: bila GAS mau mendukung foto kwitansi, itu fitur baru
  (upload ke Drive), bukan bawaan halaman ini.

---

## 8. Laporan (Umum) — `/laporan` (`Reports.jsx`)

### (1) Tujuan
Laporan operasional toko (bukan laporan akuntansi formal seperti §3): ringkasan
penjualan + pengeluaran + piutang + kehadiran dalam satu periode. Ini halaman
laporan "lama" yang menghitung dari transaksi, bukan dari jurnal.

### (2) Data + field penting
- Transaksi POS (`db.txs[]`): `{ id, date, customer, total, method,
  items: [{ name, price, cost?, qty }] }`.
- Pengeluaran (`db.expenses[]`): `{ amount, at }`.
- Invoice (`db.invoices[]`): `{ date, customer, total, status }`.
- Pegawai + absensi (`db.employees[]`, `db.attendance[]` dengan field `in` ISO).
- Hasil hitung (`src/lib/report.js`):
  - `summarizeRange(txs, expenses, start, end)`: `omzet` = Σ `total`;
    `labaKotor` = Σ `(price − cost) × qty` (cost default 0);
    `pengeluaran` = Σ `amount`; `labaBersih = labaKotor − pengeluaran`;
    `jumlahTransaksi`, `itemTerjual`.
  - `salesByProduct(...)`: `[{ name, qty, omzet }]` urut qty terbesar (top 6
    ditampilkan).
  - `receivablesReport(invoices, start, end)`: `list` (invoice dalam periode
    berdasarkan `date`), `unpaid` (status ≠ 'Dibayar'), `paid`,
    `totalPiutang` = Σ total unpaid, `totalLunas` = Σ total paid.
    **Catatan: memakai `total` penuh invoice, bukan sisa tagihan** (berbeda
    dengan Aging §4 yang memakai `remaining`).
  - `attendanceInRange(...)`: `[{ empId, name, hadir }]` = jumlah record
    absensi per pegawai dalam periode.
  - Kartu "Laba kas" = `omzet − pengeluaran` (angka kas, bukan laba akuntansi).

### (3) Aksi utama
- Lihat: 4 kartu ringkasan (Pendapatan, Pengeluaran, Laba kas, Piutang),
  grafik batang Produk terlaris (top 6, qty), daftar kehadiran per pegawai,
  daftar transaksi (maks 50 baris tampil), daftar piutang/invoice.
- **Ekspor CSV** per bagian (5 tombol): ringkasan, produk terlaris, transaksi,
  piutang, kehadiran. Nama file `<bagian>-YYYY-MM-DD.csv` (tanggal hari ini),
  BOM UTF-8, anti CSV-injection sama seperti §3 (sel `= + - @ | %` diberi `'`),
  RFC 4180 quoting. Transaksi di CSV lengkap (semua baris), sedangkan tabel
  layar dibatasi 50 pertama.

### (4) Filter / pencarian / periode
- Rentang tanggal dari–sampai (default: 30 hari terakhir s.d. hari ini).
  Preset cepat: Hari ini / 7 hari / 30 hari / Semua (kosongkan kedua tanggal).
  Tidak ada pencarian teks. Semua bagian memakai periode yang sama.
- `filterByDateRange`: baris tanpa tanggal valid ikut lolos hanya bila tidak
  ada batas yang diisi; bila ada batas, baris tanpa tanggal valid dibuang.

### (5) Validasi penting
- Bila `loadDB()` gagal, halaman menampilkan kartu error dan tidak menghitung
  apa pun (tidak ada angka setengah jadi).
- Tidak ada input nominal — semua angka turunan data transaksi.

### (6) Yang TIDAK BISA sama di GAS
- **Dua definisi "laba" yang berbeda** hidup berdampingan: §3 Laba Bersih =
  pendapatan jurnal − beban jurnal, sedangkan di sini Laba Bersih =
  laba kotor (harga−modal) − pengeluaran, dan "Laba kas" = omzet − pengeluaran.
  Ketiganya bisa berbeda angkanya. Di GAS, beri label yang membedakan dengan
  jelas (atau satukan definisi) supaya user tidak membandingkan angka yang
  tidak sebanding.
- `totalPiutang` di sini memakai total invoice penuh (bukan sisa) — bila
  invoice dibayar sebagian, angkanya melebih-lebihkan piutang dibanding Aging.
  Di GAS, putuskan satu definisi dan pakai konsisten.
- Grafik batang (recharts) tidak ada padanannya di GAS HTML Service — ganti
  dengan tabel + bar sederhana (HTML/CSS) atau Google Charts.
- Tabel transaksi dibatasi 50 baris di layar — di GAS pertimbangkan paging
  server-side bila transaksi banyak.

---

## 9. Temuan terpenting (lintas halaman)

1. **Dua jalur tulis jurnal — satu tanpa validasi.** Semua modul memakai
   `accounting.js:postJournal` (cek debit=kredit, akun aktif, penomoran
   `JU-YYYYMM-NNNN`) — KECUALI bayar klaim (§7) yang memakai
   `hr.js:appendJournal` langsung ke `tk_journal` tanpa validasi apa pun dan
   bernomor `jrn_…`. Di GAS: satu jalur tulis jurnal saja, dengan validasi di
   Code.gs.
2. **Celah duplikasi beban klaim → pengeluaran.** Bayar klaim membuat baris
   `db.expenses` tanpa `journalId`/`expenseAccount`, padahal jurnalnya sudah
   dibuat. Tombol "sinkronisasi pengeluaran lama" (§6) akan membuatkan jurnal
   kedua untuk baris itu. Di GAS: isi `journalId` + `expenseAccount` saat
   bayar klaim (dan/atau jadikan sinkronisasi mengecek memo/`ref` klaim).
3. **Dua definisi laba & piutang yang tidak konsisten.** Laba bersih akuntansi
   (§3, dari jurnal) ≠ laba bersih operasional (§8, harga−modal−pengeluaran);
   total piutang §8 (total penuh) ≠ sisa tagihan Aging §4. Bukan bug, tapi
   harus dijelaskan di UI GAS supaya angka yang berbeda tidak dianggap salah.
4. **Jurnal bersifat append-only** (tidak ada edit/hapus jurnal di halaman
   mana pun) dan **akun terpakai tidak bisa dihapus** (hanya nonaktif). Dua
   aturan ini harus dipertahankan di GAS.
5. **`tk_finance` sudah mati** — jangan dihidupkan lagi; semua angka keuangan
   dari `tk_journal`.
6. **Tidak ada sinkron bank otomatis** di versi mana pun — rekonsiliasi selalu
   impor CSV manual; jangan janjikan integrasi bank di GAS.
