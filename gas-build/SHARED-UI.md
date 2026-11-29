# SHARED-UI.md — Kontrak UI bersama halaman GAS Toko-Kita

Acuan WAJIB untuk semua pembangun halaman HTML (`google-apps-script/*.html`).
Backend: `Code.gs`. API server: `API-SERVER.md`. Skema sheet: `SKEMA-SHEETS.md`.

## 0. Fakta teknis yang mengikat

- `doGet` memakai `HtmlService.createHtmlOutputFromFile` — **TIDAK ada templating**.
  Artinya: `<?!= include('Style') ?>` TIDAK berfungsi. Tiap halaman harus
  **self-contained**: semua CSS + JS inline di file itu sendiri.
- Navigasi `?page=<slug>` adalah **full page load** (bukan SPA). Variabel JS
  hilang tiap pindah halaman — lihat Aturan 4 (token lewat URL).

## 1. Kerangka tiap halaman (wajib sama)

```html
<!DOCTYPE html>
<html lang="id">
<head>
<base target="_top">
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Toko Kita — [Nama Halaman]</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Sora:wght@600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
/* SALIN SELURUH ISI Style.html (tema dark + oranye #F97316) ke sini, verbatim.
   Tambahan khusus halaman BOLEH ditambah di <style> kedua di bawah blok ini.
   JANGAN ubah isi blok bersama. */
</style>
</head>
<body>
<header>
  <div class="brand"><div class="logo">T</div><span>Toko<b>Kita</b></span></div>
  <div id="user-box"></div>
</header>
<nav class="nav-links" id="main-nav"><!-- lihat Aturan 2 --></nav>
<!-- isi halaman: kartu ringkasan (.grid > .card), panel (.panel), tabel, form -->
<script>
/* helper bersama (Aturan 3) + logika halaman */
</script>
</body>
</html>
```

## 2. Navigasi (wajib sama di semua halaman admin)

Nav dikelompokkan seperti `AdminLayout.jsx` (baca `src/components/AdminLayout.jsx`
baris 28+ untuk daftar lengkap — ada 6-7 grup). Tautan memakai slug `?page=`:

- **Utama:** Dasbor (`?page=dashboard`), Kasir (`?page=pos`), Toko Online (`?page=website`)
- **Penjualan:** Leads (`?page=leads`), Quotation (`?page=quotation`), Sales Order
  (`?page=sales-order`), Delivery (`?page=delivery`), Sales CRM (`?page=sales`),
  Portal Pelanggan (`?page=portal-pelanggan`), Pesanan Online (`?page=pesanan-online`),
  Keranjang Terbengkalai (`?page=keranjang-terbengkalai`)
- **Operasional:** Inventori (`?page=inventori`), Gudang (`?page=gudang`),
  Lot (`?page=lot`), Jejak Stok (`?page=jejak-stok`), Stock Opname (`?page=stock-opname`),
  Pembelian (`?page=pembelian`), RFQ (`?page=rfq`), Harga Pemasok (`?page=harga-pemasok`),
  Tagihan Pemasok (`?page=tagihan-pemasok`), Pemasok (`?page=pemasok`),
  Supply Chain (`?page=supply-chain`), Produksi (`?page=produksi`),
  Manufaktur (`?page=manufaktur`)
- **Keuangan:** Invoice (`?page=invoice`), Akuntansi (`?page=akuntansi`),
  Laporan Keuangan (`?page=laporan-keuangan`), Aging Piutang (`?page=aging-piutang`),
  Rekonsiliasi Bank (`?page=rekonsiliasi-bank`), Pengeluaran (`?page=pengeluaran`),
  Keuangan (`?page=keuangan`), Laporan (`?page=laporan`)
- **HR:** Pegawai (`?page=pegawai`), HR & Absensi (`?page=absen`), HR Modul (`?page=hr`),
  Kontrak (`?page=kontrak`), Rekrutmen (`?page=rekrutmen`),
  Jadwal/Shift (`?page=jadwal-shift`), Izin & Cuti (`?page=izin-cuti`),
  Slip Gaji (`?page=slip-gaji`), Klaim Pengeluaran (`?page=klaim-pengeluaran`)
- **Toko:** Pelanggan (`?page=pelanggan`), Website (`?page=website`),
  Outlet (`?page=outlet`)
- **Sistem:** Proyek (`?page=proyek`), Timesheet (`?page=timesheet`),
  Perawatan (`?page=perawatan`), Perbaikan (`?page=perbaikan`),
  Armada (`?page=armada`), Helpdesk (`?page=helpdesk`),
  Jejak Audit (`?page=jejak-audit`), Pengaturan (`?page=pengaturan`)

Link halaman yang sedang dibuka diberi class `active`. Halaman karyawan
(`Karyawan*.html`) memakai nav ringkas: Absen, Riwayat, Profil, POS, Izin, Gaji.
Halaman publik (Storefront, Login) tanpa nav admin.

## 3. Helper JS bersama (salin verbatim ke tiap halaman)

```js
// --- helper bersama (jangan diubah) ---
function rp(n){ return 'Rp ' + Math.round(Number(n)||0).toLocaleString('id-ID'); }
function esc(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function gas(fn){ // gas('gasGet','produk').then(res=>...); res = {ok:true/false, error?}
  var args = Array.prototype.slice.call(arguments,1);
  return new Promise(function(resolve,reject){
    var r = google.script.run.withSuccessHandler(resolve).withFailureHandler(reject);
    r[fn].apply(r,args);
  });
}
function toast(msg){ var t=document.getElementById('toast'); if(!t){ t=document.createElement('div'); t.id='toast'; t.style.cssText='position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#1A1D24;border:1px solid #F97316;color:#F4F6FA;padding:10px 18px;border-radius:12px;z-index:99'; document.body.appendChild(t);} t.textContent=msg; t.style.display='block'; setTimeout(function(){t.style.display='none';},3500); }
```

## 4. Auth — token lewat URL (PENTING, koreksi atas contoh di API-SERVER.md)

Contoh login di `API-SERVER.md` (`location.href='?page=admin'` tanpa token)
**tidak bisa jalan**: `?page=` adalah full reload, variabel JS hilang.
Aturan yang berlaku:

- Token dibaca dari URL saat halaman dimuat:
  `var TOKEN = new URLSearchParams(location.search).get('token') || null;`
- Login berhasil → `location.href = '?page=dashboard&token=' + res.token;`
  (pegawai → `?page=karyawan-absen&token=...`; portal → `?page=portal-pelanggan&token=...`).
- Semua link nav `?page=X` ditulis ulang saat load menjadi `?page=X&token=TOKEN`
  (bila TOKEN ada). Fungsi `navWithToken()` di tiap halaman (pakai helper di atas).
- Halaman terproteksi (semua kecuali Login, Storefront publik, Index):
  saat load, panggil `gas('gasGetSettings', TOKEN)` sebagai probe — bila
  `res.ok === false` (sesi tidak valid / peran tidak cocok) → arahkan ke
  `?page=login`. Bila TOKEN kosong → langsung ke `?page=login`.
- Logout: `gas('logout', TOKEN)` lalu ke `?page=login`.
- **DILARANG**: `localStorage`, `sessionStorage`, cookie untuk token/data.
  Token di URL terlihat di address bar/riwayat — trade-off yang didokumentasikan:
  token acak, hanya hash-nya disimpan server, kedaluwarsa 12 jam, bisa logout.
- Peran: `admin` (semua), `pegawai` (fitur karyawan + kasir), `portal`
  (hanya data milik pelanggan itu — filter pakai `customerId` dari sesi,
  BUKAN dari input).

## 5. Aturan panggil server

- Hanya fungsi yang terdaftar di `API-SERVER.md`. Selalu cek `res.ok`;
  kegagalan bisnis dikembalikan sebagai `{ok:false, error}` — tampilkan
  `error` ke pengguna, jangan diam-diam.
- Jangan tulis ke Sheet langsung dari browser (tidak bisa). Semua tulis
  lewat `gasSave` / fungsi aksi atomik (`gasPosCheckout`, `gasMoTransition`, …).
- Nomor dokumen JANGAN dari jumlah baris — fungsi aksi sudah memanggil
  penomoran server sendiri.
- Upload foto (produk/selfie): baca file sebagai base64 di browser →
  `gasUploadDrive(base64, namaFile, mime)` → simpan `fileId`/`url` ke Sheet.

## 6. Hal yang TIDAK BOLEH dipalsukan

- WebAuthn/sidik jari: TIDAK ADA. Absensi = selfie + GPS (geolocation browser).
- Cetak struk: tampilkan struk HTML + tombol `window.print()` (bukan printer kasir).
- Barcode scanner hardware: TIDAK ADA — input kode/SKU manual + pencarian.
- Sinkron real-time: TIDAK ADA — tiap halaman memuat ulang data dari server
  saat dibuka; tombol "Muat ulang" bila perlu.
- Ekspor CSV: ambil data via `gasGet`/`gasAll` lalu unduh Blob di browser.
- Bila satu fitur tidak bisa dibuat di GAS, tulis di halaman itu sendiri
  (teks kecil "Tidak tersedia di versi GAS: …") + catat di laporan parity.
