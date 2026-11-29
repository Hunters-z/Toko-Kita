# Migrasi Token — gasSave/gasDelete/gasReplace (Putaran 2)

Dibuat: 2026-11-28. Dasar: `gas-build/PERBAIKAN-BACKEND-2.md` §5 (77 titik di 33
file — hasil audit ulang: 77 titik di **31 file**; daftar §5 memang berisi 31
nama file) + `gas-build/API-SERVER.md` §2–§3. `Code.gs` TIDAK disentuh.
`src/` TIDAK disentuh. Tidak ada deployment.

## 1. Pola migrasi

Semua halaman memanggil tulis generik lewat helper bersama `gas(fn, ...)` yang
meneruskan argumen apa adanya ke `google.script.run` (`SHARED-UI.md` Aturan 3),
jadi migrasi = sisipkan `TOKEN` sebagai argumen pertama setelah nama fungsi:

```js
// sebelum
gas('gasSave','produk',{...})
gas('gasDelete',TABLE,id)
// sesudah
gas('gasSave',TOKEN,'produk',{...})
gas('gasDelete',TOKEN,TABLE,id)
```

Semua 31 file sudah mendefinisikan `TOKEN` dari URL
(`var TOKEN = new URLSearchParams(location.search).get('token') || null;`) —
tidak ada file yang perlu ditambahi definisi. Tidak ada pemanggilan
`gasReplace` di halaman mana pun (0 titik) — hanya `doPost replace` sinkron
React yang tidak berubah. Tidak ada pemanggilan langsung `.gasSave(` di luar
helper `gas(...)`.

## 2. File yang diubah + jumlah titik

| File | gasSave | gasDelete | gasReplace | Total |
|---|---|---|---|---|
| AgingPiutang.html | 0 | 1 | 0 | 1 |
| Akuntansi.html | 1 | 0 | 0 | 1 |
| Armada.html | 1 | 1 | 0 | 2 |
| Gudang.html | 3 | 2 | 0 | 5 |
| HargaPemasok.html | 1 | 0 | 0 | 1 |
| Helpdesk.html | 1 | 1 | 0 | 2 |
| Inventori.html | 1 | 0 | 0 | 1 |
| JadwalShift.html | 2 | 2 | 0 | 4 |
| Kampanye.html | 1 | 1 | 0 | 2 |
| KaryawanPos.html | 3 | 2 | 0 | 5 |
| KeranjangTerbengkalai.html | 1 | 1 | 0 | 2 |
| Kontrak.html | 2 | 0 | 0 | 2 |
| Leads.html | 5 | 0 | 0 | 5 |
| Lot.html | 1 | 1 | 0 | 2 |
| Manufaktur.html | 3 | 2 | 0 | 5 |
| Marketing.html | 2 | 0 | 0 | 2 |
| Outlet.html | 3 | 1 | 0 | 4 |
| Pegawai.html | 2 | 0 | 0 | 2 |
| Pelanggan.html | 3 | 0 | 0 | 3 |
| Pemasok.html | 1 | 0 | 0 | 1 |
| Pembelian.html | 1 | 0 | 0 | 1 |
| Perawatan.html | 1 | 1 | 0 | 2 |
| Perbaikan.html | 1 | 1 | 0 | 2 |
| Pos.html | 3 | 2 | 0 | 5 |
| Proyek.html | 1 | 1 | 0 | 2 |
| Quotation.html | 1 | 0 | 0 | 1 |
| RekonsiliasiBank.html | 0 | 3 | 0 | 3 |
| Rekrutmen.html | 4 | 0 | 0 | 4 |
| Rfq.html | 2 | 0 | 0 | 2 |
| SlipGaji.html | 1 | 0 | 0 | 1 |
| Timesheet.html | 1 | 1 | 0 | 2 |
| **Total 31 file** | **53** | **24** | **0** | **77** |

Catatan per file:

- `KaryawanPos.html` / `Pos.html` (5 titik tiap file): tabel
  `tk_held_orders`, `tk_coupons`, `tk_gift_cards` ada di whitelist pegawai
  (`GENERIC_WRITE_TABLES_PEGAWAI_`), jadi cukup tambah TOKEN — server yang
  menegakkan peran.
- `Timesheet.html`: dipakai admin (TOKEN admin); bila dipakai pegawai, server
  hanya mengizinkan baris miliknya.
- Komentar guard kedaluwarsa ("gasGet/gasSave sendiri tanpa token di server")
  diperbarui di 6 file yang disentuh: Armada, Helpdesk, Perawatan, Perbaikan,
  Proyek, Timesheet. Komentar yang sama di JejakAudit, Login, Pengaturan
  DIBIARKAN (di luar daftar migrasi §5).
- `Pegawai.html`: komentar PIN diperbarui — update pegawai tanpa `pin` kini
  MEMPERTAHANKAN hash PIN lama (putaran 2 §5), bukan lagi ditimpa `''`.
- `KeranjangTerbengkalai.html:236` menyebut `gasSaveAbandonedCart` di teks
  penjelasan — itu fungsi publik tanpa token, sengaja TIDAK diubah.

## 3. KaryawanProfil.html — workaround `&emp=` dihapus

- Panel `#identitas-box` (input username + tombol "Muat Profil Saya") DIHAPUS
  dari HTML; fungsi `resolveMe()` dan `cariSaya()` DIHAPUS.
- Identitas kini dari `gasMe(TOKEN)` (pola sama seperti KaryawanAbsen /
  KaryawanRiwayat / KaryawanIzin putaran 2): `muatMe()` mengisi
  `ME={id:res.employeeId, name, username, role:res.employeeRole}`.
- `departemen` + `tanggal masuk` tidak dikembalikan `gasMe`, jadi tetap diambil
  dari baris `pegawai` — tetapi dicocokkan dengan `ME.id` dari server, bukan
  dari param URL: `gasGet('pegawai')` (baca, TANPA token — tidak diubah sesuai
  aturan) lalu `PEGAWAI.filter(p.id === ME.id)`.
- Urutan boot: `probeAuth()` → `muatMe()` → `gasGet('pegawai')` →
  `setelahMeDikenal()`. `simpanPin()` tidak berubah
  (`changePegawaiPin(ME.id, lama, baru, TOKEN)` — token sudah argumen terakhir
  sesuai `API-SERVER.md` §3).
- Setelah migrasi ini, TIDAK ADA lagi halaman yang membaca param URL `&emp=`
  (`grep get('emp')` = 0 hasil).

## 4. Yang TIDAK diubah (sengaja)

- **Bacaan** `gasGet`/`gasAll`: tetap tanpa token (127 + 14 titik) — sesuai
  tugas; penyaringan peran baca tetap celah sisa putaran 2.
- **Fungsi aksi atomik**: diaudit semua pemanggilan `gas('gas*', ...)` —
  TIDAK ADA yang berubah signature di putaran 2 dan TIDAK ADA yang dipanggil
  tanpa TOKEN sebagai argumen pertama. Yang tanpa token memang dirancang
  begitu (`API-SERVER.md`): `gasWaLink(phone, text)`, `gasRecordClick(ref)`,
  `gasStoreCheckout(order)` (publik), `gasGetPublicStore`,
  `gasSaveAbandonedCart`, `gasGetWebsiteSettings`, `gasCheapestPrice`,
  `gasLatestSupplierPrice`, `gasUploadDrive`. `changePegawaiPin` /
  `setPegawaiPin` / `changeAdminPin` memakai token sebagai argumen TERAKHIR
  (§3) — sudah benar di semua pemanggil. `loginAdmin` / `loginPegawai` /
  `loginPortal` tidak pakai token (membuat sesi). `gasSaveWebsiteSettings`
  sudah memakai TOKEN.
- `Storefront.html`: `gasSaveAbandonedCart` publik, tidak disentuh.

## 5. Tes

- **Grep akhir**: 0 pemanggilan lama — pola
  `gas('gasSave',[^T]` / `gas('gasDelete',[^T]` / `gas('gasReplace',[^T]` =
  0 hasil; pola baru `gas('gasSave',TOKEN` / `gas('gasDelete',TOKEN` /
  `gas('gasReplace',TOKEN` = **77**. `gasReplace` di semua `*.html` = 0.
- **`node --check` JS inline**: **32/32 file lolos** (31 file migrasi +
  KaryawanProfil.html), masing-masing 1 blok `<script>`.
- **Mock `google.script.run`** (`/tmp/gas-mock-test.cjs`, memakai helper
  `gas()` ASLI yang diekstrak dari `Inventori.html` + replika arity-check
  `Code.gs` — bentuk lama ditolak pesan migrasi, token tidak valid ditolak):
  **10 PASS, 0 FAIL** —
  1. tambah produk + `gasSave(TOKEN,'produk',…)` → ok, server menerima TOKEN
     sebagai argumen pertama;
  2. bentuk lama `gasSave('produk',…)` → ditolak "kini wajib token";
  3. simpan tanpa token (`null`) → ditolak "Sesi tidak valid";
  4. `gasDelete(TOKEN,'tk_lots',…)` → ok;
  5. bentuk lama `gasDelete('tk_lots',…)` → ditolak pesan migrasi;
  6. `gasMe(TOKEN pegawai)` → `employeeId e1`, Budi, Kasir;
  7. `gasMe(null)` → ditolak;
  8. pegawai simpan `tk_held_orders` → ok (whitelist);
  9. pegawai simpan `produk` → ditolak peran.
- **Tidak dites**: deployment GAS sungguhan (perilaku `HtmlService`,
  `SpreadsheetApp` nyata, token 12 jam) — sama seperti batas putaran 2.

## 6. Titik yang TIDAK bisa dimigrasi

Tidak ada. Semua 77 titik + KaryawanProfil berhasil dimigrasi.

## 7. Tindak lanjut (di luar wewenang tugas ini)

- `Login.html:303,311` masih menambahkan `&emp=<employeeId>` ke URL redirect
  pegawai — kini tidak dibaca halaman mana pun (harmless, tapi bisa dibersihkan
  saat Login.html disentuh).
- Komentar guard kedaluwarsa yang sama masih ada di `JejakAudit.html`,
  `Login.html`, `Pengaturan.html` (bukan file migrasi §5).
