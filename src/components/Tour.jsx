// Tour per peran Toko-Kita v4 (2027-01-02) — Admin, Karyawan per
// sub-peran (Kasir/Manajer/Crew/Gudang/Admin Gudang), Pelanggan.
// Tanpa langkah layar login; sidik jari disebut di Pengaturan.
//
// Keamanan (catatan-security-v2):
// - Spotlight hanya menyorot label menu/tombol navigasi asli. Latar di
//   luar sorotan digelapkan + diburamkan (backdrop blur) supaya data
//   asli di belakangnya tidak terbaca.
// - Langkah yang menyinggung data (kartu produk, kolom kupon, keterangan
//   cabang opname) memakai permukaan CONTOH berlabel di dalam kartu
//   tour — bukan produk/kupon/cabang asli, dan tidak tersimpan.
// - Lapisan tour menahan semua klik/ketuk: lubang sorotan pun ditutup
//   penahan transparan, jadi klik tidak tembus ke UI asli. Tour
//   baca-saja: tidak mengubah data, tidak meminta PIN, tidak menyalakan
//   kamera/lokasi/sidik jari, tanpa telemetri.
// - Penanda "sudah lihat" lokal per perangkat + per peran (karyawan per
//   sub-peran), hanya berisi status + versi tour — tanpa identitas,
//   dan tidak ikut sinkron cloud. Ganti perangkat/browser, tour bisa
//   muncul lagi; itu normal. Ulangi kapan saja lewat "Lihat tour lagi".
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

export const TOUR_VERSI = 4
const EVENT_BUKA = 'tk:tour-buka'

const SUB_PERAN = ['kasir', 'manajer', 'crew', 'gudang', 'admin-gudang', 'karyawan']
const normalSub = (s) => (SUB_PERAN.includes(String(s || '').toLowerCase()) ? String(s).toLowerCase() : 'karyawan')

export function kunciTour(peran, subPeran) {
  return peran === 'karyawan'
    ? `tk_tour_v${TOUR_VERSI}_karyawan_${normalSub(subPeran)}`
    : `tk_tour_v${TOUR_VERSI}_${peran}`
}

export function sudahLihatTour(peran, subPeran) {
  try {
    const raw = localStorage.getItem(kunciTour(peran, subPeran))
    if (!raw) return false
    const v = JSON.parse(raw)
    return v?.selesai === true && v?.versi === TOUR_VERSI
  } catch { return false }
}

function tandaiSelesai(peran, subPeran) {
  try {
    localStorage.setItem(kunciTour(peran, subPeran), JSON.stringify({ selesai: true, versi: TOUR_VERSI }))
  } catch { /* penyimpanan penuh/diblokir: tour muncul lagi lain kali, bukan error */ }
}

/** Buka tour peran tertentu dari mana saja (tombol "Lihat tour lagi"). */
export function bukaTour(peran) {
  window.dispatchEvent(new CustomEvent(EVENT_BUKA, { detail: { peran } }))
}

export function TombolLihatTour({ peran, href, className = '' }) {
  const cls = `inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-card px-3.5 text-sm font-medium text-foreground transition hover:bg-muted ${className}`
  if (href) return <a href={href} className={cls}>Lihat tour lagi</a>
  return (
    <button type="button" onClick={() => bukaTour(peran)} className={cls}>
      Lihat tour lagi
    </button>
  )
}

// --- Isi tour (teks final v2, label menu asli) ---------------------------
// target: pemilih elemen UI asli yang disorot (label menu/tombol saja).
// contoh: permukaan contoh berlabel di dalam kartu, untuk langkah data.
function langkahAdmin() {
  return [
    {
      judul: 'Halo, Admin. Ini Toko-Kita.',
      isi: 'Kamu pegang kendali penuh: toko online, kasir, stok, karyawan, sampai pengaturan. Ikuti sebentar, atau tekan **Lewati** di langkah mana pun.',
      target: '[data-tour-group="Utama"]',
    },
    {
      judul: 'Toko Online: etalase buat pelanggan.',
      isi: 'Menu **Toko Online** membuka etalase pelanggan. Produk berstok tampil bila stoknya ada; menu **cafe/restaurant tanpa stok** tetap tampil berlabel "Dibuat saat dipesan" dan bisa dipesan walau stoknya nol.',
      target: '[data-tour="menu:Toko Online"]',
    },
    {
      judul: 'Kasir buat transaksi di toko.',
      isi: 'Di menu **Kasir**, catat penjualan langsung termasuk menu cafe tanpa stok: stok tidak berkurang dan tidak jadi negatif, modal per porsi tersimpan di transaksi untuk HPP dan laba.',
      target: '[data-tour="menu:Kasir"]',
    },
    {
      judul: 'Inventori hanya Admin utama + Admin Gudang.',
      isi: 'Menu **Inventori** tempat produk dikelola. Di form produk ada pilihan **Berstok (inventory)** atau **Tanpa stok — dibuat sendiri (Cafe/Restaurant)** lengkap dengan **Modal/HPP per porsi**. Inventory hanya untukmu dan **Admin Gudang** cabang ditetapkan; Manajer, Crew, dan Gudang biasa tidak punya menu ini.',
      target: '[data-tour="menu:Inventori"]',
      contoh: 'produk',
    },
    {
      judul: 'Stock Opname buat mencocokkan stok fisik.',
      isi: 'Di menu **Stock Opname**, hitung stok fisik per cabang. **Crew, Gudang, dan Admin Gudang terkunci di cabang yang kamu tetapkan** dan tidak bisa mengubah cabang lain, harga, atau modal. Produk cafe tanpa stok tidak masuk opname.',
      target: '[data-tour="menu:Stock Opname"]',
      contoh: 'opname',
    },
    {
      judul: 'Karyawan: tetapkan role + ID Card.',
      isi: 'Di menu **Karyawan** kamu menetapkan jabatan dan cabang tiap orang: **Crew** dan **Gudang** hanya opname + fitur pribadinya, **Admin Gudang** inventory + opname cabangnya, Kasir di POS. Di sini juga kamu mencetak **ID Card** satu orang atau massal lembar A4; barcode kartu hanya kode ID acak, bukan alat login/absen. Username karyawan dan username admin hanya bisa diganti olehmu.',
      target: '[data-tour="menu:Karyawan"]',
    },
    {
      judul: 'Semua data disimpan 3 bulan, bisa diunduh.',
      isi: '**Semua data riwayat/transaksi** (absensi, penjualan, pesanan, pembelian, invoice, retur, stok, izin/klaim, slip, audit) hanya disimpan **3 bulan kalender termasuk bulan berjalan**, lalu yang sudah tertutup di bulan tertua terhapus otomatis tiap tanggal 1. Di **Pengaturan → Retensi & Download Data** kamu mengunduh arsip CSV per kategori sebelum terhapus — sumbernya **database server saat download**, bukan cache lokal perangkat; offline download gagal dan bisa dicoba lagi, **tanpa fallback ke cache lokal**; mode lokal murni berlabel **"database lokal perangkat ini"**. **Dokumen terbuka** (piutang/utang belum lunas, pesanan belum selesai, kupon/gift aktif, sewa berjalan) dan data master **tidak terhapus** walau tua. Download absen tetap di halaman **Absensi** (isi database: rekaman terakhir + rekap bulanan angka, tanpa foto; riwayat harian perangkat asal terpisah, bukan database); non-admin termasuk **Manajer** hanya mengunduh miliknya sendiri + opname cabang sendiri.',
      target: '[data-tour="menu:HR & Absensi"]',
    },
    {
      judul: 'Pengaturan + sidik jari login.',
      isi: 'Menu **Pengaturan** buat pengaturan umum toko, **Retensi & Download Data** (arsip CSV semua kategori dari database server; mode lokal murni berlabel "database lokal perangkat ini"), dan **sidik jari untuk login portal** perangkatmu. Absen karyawan tetap wajah + GPS; sidik jari tidak dipakai absen.',
      target: '[data-tour="menu:Pengaturan"]',
    },
    {
      judul: 'Selesai. Toko di tanganmu.',
      isi: 'Mau mengulang tour admin, buka menu **Pengaturan** lalu tekan **Lihat tour lagi**.',
      target: '[data-tour="menu:Pengaturan"]',
    },
  ]
}

function langkahKaryawan(subPeran) {
  const sub = normalSub(subPeran)
  // Matriks tour v2 mengikuti kode: POS hanya Kasir/Manajer;
  // Inventory hanya Admin Gudang; Opname Crew/Gudang/Admin Gudang
  // cabang sendiri. Crew/Gudang tegas tanpa Inventory/POS.
  const bolehKasir = sub === 'kasir' || sub === 'manajer'
  const bolehInventori = sub === 'admin-gudang'
  const bolehOpname = sub === 'crew' || sub === 'gudang' || sub === 'admin-gudang'
  const namaPeran = { crew: 'Crew', gudang: 'Gudang', 'admin-gudang': 'Admin Gudang', kasir: 'Kasir', manajer: 'Manajer' }[sub] || 'Karyawan'
  return [
    {
      judul: `Halo, ${namaPeran}. Selamat bekerja.`,
      isi: sub === 'crew' || sub === 'gudang'
        ? `Sebagai **${namaPeran}**, menumu hanya fitur karyawan milikmu sendiri + **Stock Opname** cabang yang ditetapkan Admin. Kamu **tidak punya menu Inventory dan tidak punya POS/Kasir** — itu memang batas peranmu. Tekan **Lewati** kapan pun.`
        : sub === 'admin-gudang'
          ? 'Sebagai **Admin Gudang**, menumu **Inventori + Stock Opname** cabang yang ditetapkan Admin + fitur karyawan milikmu sendiri. Kamu tidak punya POS/Kasir, keuangan, atau pengaturan toko. Tekan **Lewati** kapan pun.'
          : 'Menu yang tampil menyesuaikan peranmu — yang tidak jadi tugasmu tidak ditampilkan. Ikuti sebentar, atau tekan **Lewati** di langkah mana pun.',
      target: '[data-tour="navigasi-bawah"], [data-tour-group="Karyawan"]',
    },
    ...(bolehKasir ? [{
      judul: 'Kasir / POS: layani transaksi.',
      isi: 'Menu **Kasir / POS** buat mencatat penjualan, termasuk menu cafe tanpa stok yang dibuat saat dipesan. Kupon dan gift card divalidasi server saat checkout.',
      target: '[data-tour="menu:Kasir / POS"]',
    }] : []),
    ...(bolehInventori ? [{
      judul: 'Inventori cabangmu.',
      isi: 'Menu **Inventori** hanya untuk Admin Gudang dan Admin utama. Kamu mengelola produk dan stok **cabangmu saja**; stok cabang lain tidak bisa kamu ubah dan produk tidak bisa kamu hapus global.',
      target: '[data-tour="menu:Inventori"]',
    }] : []),
    ...(bolehOpname ? [{
      judul: 'Stock Opname hanya cabangmu.',
      isi: 'Menu **Stock Opname** terkunci di cabang yang ditetapkan Admin. Kamu menghitung stok fisik cabangmu; cabang lain, harga, dan modal tidak bisa diubah dari sini. Produk cafe tanpa stok tidak masuk opname.',
      target: '[data-tour="menu:Stock Opname"]',
      contoh: 'opname',
    }] : []),
    {
      judul: 'Absen wajah + GPS.',
      isi: 'Kehadiran dicatat lewat menu **Absen** dengan **verifikasi wajah + lokasi GPS** di awal dan akhir jam kerja. Riwayatmu ada di **Riwayat Absensi**, di sana juga ada tombol **Download data absen** buat mengunduh data absenmu sendiri dari **database server** (CSV: rekaman terakhir + rekap bulanan angka, tanpa foto; riwayat harian di perangkat asal terpisah, bukan database; offline gagal dan bisa dicoba lagi **tanpa fallback ke cache lokal**; mode lokal murni berlabel **"database lokal perangkat ini"**). Semua data riwayat disimpan **3 bulan kalender termasuk bulan berjalan**, lalu yang tertutup di bulan tertua terhapus otomatis — arsip izin/klaim/slip/opname cabangmu bisa diunduh di **Izin / Cuti → Download Arsip Saya** (sumber database server, hanya milikmu sendiri termasuk bila kamu Manajer; offline gagal tanpa fallback cache; mode lokal murni berlabel "database lokal perangkat ini"). Tour ini cuma menunjuk menunya, tidak mencatat absenmu.',
      target: '[data-tour="menu:Absen"]',
    },
    {
      judul: 'Slip, izin, dan klaim milikmu.',
      isi: '**Slip Gaji** menampilkan slipmu, **Izin / Cuti** buat mengajukan izin (di sana juga **Download Arsip Saya** dari database server: izin/klaim/slip milikmu + opname cabangmu dalam retensi 3 bulan; offline gagal tanpa fallback cache, mode lokal murni berlabel "database lokal perangkat ini"), **Klaim Pengeluaran** buat klaimmu — semuanya hanya data milikmu sendiri, bukan punya rekan. Dokumen yang masih terbuka tidak terhapus walau tua.',
      target: '[data-tour="menu:Slip Gaji"]',
    },
    {
      judul: 'Profil Saya bisa kamu isi.',
      isi: 'Di **Profil Saya** kamu bisa mengisi foto profil, nama, HP, alamat, dan kontak darurat. **Username buatan Admin hanya-baca** — hanya Admin yang bisa mengubahnya, begitu juga jabatan, cabang, dan gaji.',
      target: '[data-tour="menu:Profil Saya"]',
    },
    {
      judul: 'ID Card Saya siap cetak.',
      isi: 'Menu **ID Card Saya** menampilkan kartumu (nama, peran, cabang, foto/inisial) ukuran kartu standar, bisa langsung dicetak atau disimpan PDF. Barcode-nya hanya kode ID acak — **tidak bisa dipakai login atau absen**.',
      target: '[data-tour="menu:ID Card Saya"]',
    },
    {
      judul: 'Pengaturan Saya + sidik jari login.',
      isi: 'Menu **Pengaturan** (Pengaturan Saya) buat mengganti PIN, mendaftarkan **sidik jari untuk login portal**, dan tema. Sidik jari hanya login; absen tetap wajah + GPS.',
      target: '[data-tour="menu:Pengaturan"]',
    },
    {
      judul: 'Selesai. Selamat bekerja.',
      isi: 'Mau mengulang tour ini, buka menu **Profil Saya** lalu tekan **Lihat tour lagi**.',
      target: '[data-tour="menu:Profil Saya"]',
    },
  ]
}

function langkahPelanggan() {
  return [
    {
      judul: 'Halo, selamat datang di toko kami.',
      isi: 'Belanja dari HP, tanpa ribet. Ikuti sebentar, atau tekan **Lewati** dan langsung lihat-lihat.',
      target: '[data-tour="pelanggan:katalog"]',
    },
    {
      judul: 'Lihat-lihat di etalase.',
      isi: 'Produk berstok yang tampil adalah yang stoknya tersedia. Menu berlabel **"Dibuat saat dipesan"** adalah menu cafe/restaurant yang dibuat segar saat kamu pesan, jadi tetap bisa dipesan. Ketuk produk buat detail, lalu **+ Keranjang** atau **Beli Sekarang**.',
      target: '[data-tour="pelanggan:katalog"]',
      contoh: 'produk',
    },
    {
      judul: 'Masukkan ke keranjang.',
      isi: 'Produk masuk ke **Keranjang**, bisa dibuka kapan saja dari tombol Keranjang. Jumlahnya masih bisa diubah sebelum bayar.',
      target: '[data-tour="pelanggan:keranjang"]',
    },
    {
      judul: 'Punya kupon? Pakai saat checkout.',
      isi: 'Kode **kupon** dimasukkan **saat checkout** dan hanya berlaku bila kodenya sah dan syaratnya terpenuhi; potongannya langsung kelihatan di total sebelum pembayaran selesai.',
      target: null,
      contoh: 'kupon',
    },
    {
      judul: 'Akun Saya buat pesananmu.',
      isi: '**Akun Saya** terbuka sesudah kamu login sebagai pelanggan dengan nomor HP + PIN dari toko. Di sana kamu melihat pesanan, tagihan, dan poinmu.',
      target: '[data-tour="pelanggan:akun"]',
    },
    {
      judul: 'Selesai. Selamat belanja.',
      isi: 'Mau mengulang tour pelanggan, buka **Akun Saya** lalu tekan **Lihat tour lagi**.',
      target: '[data-tour="pelanggan:akun"]',
    },
  ]
}

export function langkahTour(peran, subPeran) {
  if (peran === 'admin') return langkahAdmin()
  if (peran === 'karyawan') return langkahKaryawan(subPeran)
  return langkahPelanggan()
}

// --- Permukaan contoh berlabel (bukan data asli, tidak tersimpan) --------
function Contoh({ jenis }) {
  const bungkus = 'rounded-xl border border-dashed border-border bg-muted/60 p-3 text-left'
  const label = (
    <span className="mb-2 inline-block rounded-md bg-blue-600/10 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
      Contoh — bukan data asli
    </span>
  )
  if (jenis === 'produk') {
    return (
      <div className={bungkus} aria-hidden="true">
        {label}
        <div className="flex items-center gap-3">
          <div className="grid h-14 w-14 shrink-0 place-items-center rounded-lg bg-card text-2xl">🧸</div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-foreground">Produk Contoh</p>
            <p className="text-sm font-bold text-blue-600 dark:text-blue-400">Rp0</p>
          </div>
        </div>
        <div className="mt-3 flex gap-2">
          <span className="inline-flex h-8 flex-1 items-center justify-center rounded-lg border border-blue-600 text-xs font-semibold text-blue-700 dark:text-blue-300">+ Keranjang</span>
          <span className="inline-flex h-8 flex-1 items-center justify-center rounded-lg bg-blue-600 text-xs font-semibold text-white">Beli Sekarang</span>
        </div>
      </div>
    )
  }
  if (jenis === 'kupon') {
    return (
      <div className={bungkus} aria-hidden="true">
        {label}
        <p className="mb-1.5 text-xs font-medium text-foreground">Kode kupon</p>
        <div className="flex gap-2">
          <span className="flex h-9 flex-1 items-center rounded-lg border border-input bg-card px-3 text-sm text-muted-foreground">
            Masukkan kode kupon
          </span>
          <span className="inline-flex h-9 items-center rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white">Pakai</span>
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">Kolom contoh kosong — tour tidak menampilkan atau menguji kode kupon asli.</p>
      </div>
    )
  }
  if (jenis === 'opname') {
    return (
      <div className={bungkus} aria-hidden="true">
        {label}
        <p className="rounded-lg bg-card px-3 py-2 text-[13px] font-medium text-foreground">
          Cabang kamu: Cabang Contoh — opname hanya untuk cabang ini
        </p>
      </div>
    )
  }
  return null
}

// Teks **tebal** sederhana dari teks final.
function Teks({ isi }) {
  const aman = String(isi).replace(/ \*\*/g, '\u00A0**').replace(/\*\* /g, '**\u00A0')
  const potong = aman.split(/(\*\*[^*]+\*\*)/g)
  return (
    <>
      {potong.map((p, i) => (p.startsWith('**') && p.endsWith('**')
        ? <strong key={i} className="font-semibold text-foreground">{p.slice(2, -2)}</strong>
        : <span key={i}>{p}</span>))}
    </>
  )
}

function cariTarget(selector) {
  if (!selector) return null
  const vh = window.innerHeight
  const vw = window.innerWidth
  for (const el of document.querySelectorAll(selector)) {
    if (el.closest('[data-tour-overlay]')) continue
    const r = el.getBoundingClientRect()
    if (r.width < 4 || r.height < 4) continue
    // Harus (sebagian) di dalam layar; yang di bawah lipatan digulir dulu
    // oleh pemanggil, jadi di sini terima juga yang masih di luar layar
    // asal elemennya benar-benar tampil (bukan display:none).
    const gaya = window.getComputedStyle(el)
    if (gaya.display === 'none' || gaya.visibility === 'hidden') continue
    if (r.right < 0 || r.left > vw) continue
    return { el, rect: r, diLayar: r.bottom > 0 && r.top < vh }
  }
  return null
}

const jepit = (v, min, max) => Math.min(Math.max(v, min), Math.max(min, max))

// --- Bentuk sorotan mengikuti shape target (perintah paduka 30 Des 2026) --
// Lubang potongan BUKAN kotak: radius tiap sudut dibaca dari gaya asli
// target (getComputedStyle), ditambah padding sorotan, lalu dijepit
// maks setengah sisi lubang. Menu rounded-lg -> lubang+cincin radius
// 8+6=14px; dock rounded-full -> lubang pil penuh. Sudut putih target
// tidak bocor di luar cincin lagi.
const PAD_SOROTAN = 6

function radiusTarget(el, r) {
  const gaya = window.getComputedStyle(el)
  // Nilai sudut bisa "12px", "9999px" (rounded-full), "50%", atau elips
  // "12px 8px" (horizontal vertikal). Persen horizontal dari lebar,
  // vertikal dari tinggi — sama seperti CSS menafsirkannya.
  const baca = (v) => {
    const bagian = String(v || '0px').trim().split(/\s+/)
    const sumbu = (b, dasar) => {
      const n = parseFloat(b)
      if (!Number.isFinite(n)) return 0
      return b.endsWith('%') ? (n / 100) * dasar : n
    }
    return {
      x: sumbu(bagian[0], r.width) + PAD_SOROTAN,
      y: sumbu(bagian[1] ?? bagian[0], r.height) + PAD_SOROTAN,
    }
  }
  return {
    tl: baca(gaya.borderTopLeftRadius),
    tr: baca(gaya.borderTopRightRadius),
    br: baca(gaya.borderBottomRightRadius),
    bl: baca(gaya.borderBottomLeftRadius),
  }
}

/** Kotak sorotan: rect target + padding, dijepit ke layar, + radius sudut. */
function kotakSorotan(el) {
  const r = el.getBoundingClientRect()
  const top = Math.max(4, r.top - PAD_SOROTAN)
  const left = Math.max(4, r.left - PAD_SOROTAN)
  const width = Math.min(window.innerWidth - 4, r.right + PAD_SOROTAN) - left
  const height = Math.min(window.innerHeight - 4, r.bottom + PAD_SOROTAN) - top
  const radius = radiusTarget(el, r)
  // Jepit seperti CSS: bila jumlah radius dua sudut melebihi sisi,
  // semua radius diskalakan turun proporsional (rounded-full -> pil).
  const faktor = Math.min(
    1,
    width / Math.max(1, radius.tl.x + radius.tr.x),
    width / Math.max(1, radius.bl.x + radius.br.x),
    height / Math.max(1, radius.tl.y + radius.bl.y),
    height / Math.max(1, radius.tr.y + radius.br.y),
  )
  for (const sudut of Object.values(radius)) {
    sudut.x *= faktor
    sudut.y *= faktor
  }
  return { top, left, width, height, radius }
}

const angka = (n) => Math.round(n * 100) / 100

/** border-radius CSS (termasuk elips) persis bentuk lubang, buat cincin. */
function gayaRadius(radius) {
  const { tl, tr, br, bl } = radius
  return `${angka(tl.x)}px ${angka(tr.x)}px ${angka(br.x)}px ${angka(bl.x)}px / ${angka(tl.y)}px ${angka(tr.y)}px ${angka(br.y)}px ${angka(bl.y)}px`
}

/**
 * Path clip overlay: persegi layar penuh searah jarum jam + lubang
 * rounded-rect berlawanan arah, jadi aturan nonzero membuat lubangnya
 * tembus pandang mengikuti radius target. Struktur perintah selalu sama
 * antar langkah supaya transisi clip-path bisa berinterpolasi mulus.
 */
function pathPotongan(rect, vw, vh) {
  const { top: y, left: x, width: w, height: h, radius: r } = rect
  const busur = (sudut, tx, ty) => `A${angka(Math.max(0.01, sudut.x))} ${angka(Math.max(0.01, sudut.y))} 0 0 0 ${angka(tx)} ${angka(ty)}`
  return `path("M0 0H${angka(vw)}V${angka(vh)}H0Z`
    + `M${angka(x + r.tl.x)} ${angka(y)}`
    + busur(r.tl, x, y + r.tl.y)
    + `L${angka(x)} ${angka(y + h - r.bl.y)}`
    + busur(r.bl, x + r.bl.x, y + h)
    + `L${angka(x + w - r.br.x)} ${angka(y + h)}`
    + busur(r.br, x + w, y + h - r.br.y)
    + `L${angka(x + w)} ${angka(y + r.tr.y)}`
    + busur(r.tr, x + w - r.tr.x, y)
    + 'Z")'
}

// clip-path: path() didukung Chrome/Edge/Safari/Firefox modern. Browser
// lama tanpa itu memakai fallback box-shadow raksasa dari div rounded
// (tetap gelap + mengikuti radius, hanya tanpa backdrop-blur) — tidak
// pernah kembali ke lubang kotak.
const DUKUNG_CLIP_PATH = (() => {
  try { return typeof CSS !== 'undefined' && CSS.supports('clip-path', 'path("M0 0H1V1H0Z")') } catch { return false }
})()

function utuhTerlihat(el) {
  const r = el.getBoundingClientRect()
  if (r.top < 4 || r.bottom > window.innerHeight - 4 || r.left < 0 || r.right > window.innerWidth) return false
  let induk = el.parentElement
  while (induk && induk !== document.body) {
    const gaya = window.getComputedStyle(induk)
    if (/(auto|scroll|hidden)/.test(gaya.overflowY + gaya.overflowX)) {
      const ir = induk.getBoundingClientRect()
      if (r.top < ir.top + 2 || r.bottom > ir.bottom - 2 || r.left < ir.left - 2 || r.right > ir.right + 2) return false
    }
    induk = induk.parentElement
  }
  return true
}

export default function TourPeran({ peran, subPeran, auto = true }) {
  const langkah = useMemo(() => langkahTour(peran, subPeran), [peran, subPeran])
  const [buka, setBuka] = useState(false)
  const [idx, setIdx] = useState(0)
  const [rect, setRect] = useState(null)
  const kartuRef = useRef(null)
  const lanjutRef = useRef(null)
  const drawerDibukaTour = useRef(false)
  const kurangiGerak = useMemo(() => {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false }
  }, [])

  const mulai = useCallback(() => { setIdx(0); setBuka(true) }, [])

  const tutup = useCallback(() => {
    tandaiSelesai(peran, subPeran)
    setBuka(false)
    setRect(null)
    if (drawerDibukaTour.current) {
      drawerDibukaTour.current = false
      window.dispatchEvent(new CustomEvent('tk:tour-tutup-drawer'))
    }
  }, [peran, subPeran])

  // Buka otomatis sekali saja (penanda lokal) / paksa lewat ?tour=<peran>
  // (tombol Lihat tour lagi pelanggan dari Akun Saya) / event bukaTour().
  useEffect(() => {
    let paksa = false
    try {
      const q = new URLSearchParams(window.location.search)
      if (q.get('tour') === peran) {
        paksa = true
        q.delete('tour')
        const sisa = q.toString()
        window.history.replaceState(null, '', window.location.pathname + (sisa ? `?${sisa}` : '') + window.location.hash)
      }
    } catch { /* abaikan */ }
    let timer = null
    if (paksa) timer = setTimeout(mulai, 350)
    else if (auto && !sudahLihatTour(peran, subPeran)) timer = setTimeout(mulai, 700)
    const dengar = (e) => { if (e.detail?.peran === peran) mulai() }
    window.addEventListener(EVENT_BUKA, dengar)
    return () => { if (timer) clearTimeout(timer); window.removeEventListener(EVENT_BUKA, dengar) }
  }, [peran, subPeran, auto, mulai])

  const kini = langkah[Math.min(idx, langkah.length - 1)]

  // Ukur target langkah ini; di HP menu admin/karyawan ada di drawer —
  // minta AppShell membukanya supaya sorotan menunjuk menu asli. Target
  // tidak ketemu bukan error: kartu tampil di tengah, Lewati tetap jalan.
  useEffect(() => {
    if (!buka) return undefined
    let hidup = true
    let percobaan = 0
    let timer = null
    const ukur = () => {
      if (!hidup) return
      if (!kini.target) { setRect(null); return }
      const temu = cariTarget(kini.target)
      if (!temu) {
        if ((peran === 'admin' || peran === 'karyawan') && window.innerWidth < 768 && percobaan === 0) {
          drawerDibukaTour.current = true
          window.dispatchEvent(new CustomEvent('tk:tour-buka-drawer'))
        }
        if (percobaan++ < 8) { timer = setTimeout(ukur, 90); return }
        setRect(null)
        return
      }
      const r0 = temu.el.getBoundingClientRect()
      if (!utuhTerlihat(temu.el) && r0.height < window.innerHeight - 8) {
        temu.el.scrollIntoView({ block: 'center', behavior: 'auto' })
        if (percobaan++ < 8) { timer = setTimeout(ukur, 90); return }
      }
      setRect(kotakSorotan(temu.el))
    }
    ukur()
    const segarkan = () => {
      const temu = cariTarget(kini.target)
      if (!temu || !temu.diLayar) return
      setRect(kotakSorotan(temu.el))
    }
    window.addEventListener('resize', segarkan)
    window.addEventListener('scroll', segarkan, true)
    return () => {
      hidup = false
      if (timer) clearTimeout(timer)
      window.removeEventListener('resize', segarkan)
      window.removeEventListener('scroll', segarkan, true)
    }
  }, [buka, idx, kini.target, peran, kurangiGerak])

  // Kunci gulir latar + fokus ke kartu saat tour terbuka.
  useEffect(() => {
    if (!buka) return undefined
    const lama = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const t = setTimeout(() => lanjutRef.current?.focus(), 60)
    return () => { document.body.style.overflow = lama; clearTimeout(t) }
  }, [buka])

  const lanjut = useCallback(() => {
    if (idx >= langkah.length - 1) tutup()
    else setIdx(idx + 1)
  }, [idx, langkah.length, tutup])
  const kembali = useCallback(() => setIdx(i => Math.max(0, i - 1)), [])

  // Keyboard: Esc = Lewati (selesai semua), panah kanan/kiri = Lanjut/Kembali.
  useEffect(() => {
    if (!buka) return undefined
    const tekan = (e) => {
      // Ctrl/Cmd+K ditahan selama tour aktif: command palette aplikasi
      // tidak boleh terbuka / mengambil fokus di belakang tour.
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); e.stopPropagation() }
      else if (e.key === 'Escape') { e.preventDefault(); tutup() }
      else if (e.key === 'ArrowRight') { e.preventDefault(); lanjut() }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); kembali() }
      else if (e.key === 'Tab') {
        // Jebak fokus di dalam kartu tour.
        const tombol = kartuRef.current?.querySelectorAll('button:not([disabled])')
        if (!tombol?.length) return
        const pertama = tombol[0]
        const terakhir = tombol[tombol.length - 1]
        if (e.shiftKey && document.activeElement === pertama) { e.preventDefault(); terakhir.focus() }
        else if (!e.shiftKey && document.activeElement === terakhir) { e.preventDefault(); pertama.focus() }
      }
    }
    window.addEventListener('keydown', tekan, true)
    return () => window.removeEventListener('keydown', tekan, true)
  }, [buka, tutup, lanjut, kembali])

  if (!buka) return null

  const vw = window.innerWidth
  const vh = window.innerHeight
  const mobile = vw < 768
  const lebarKartu = Math.min(384, vw - 24)
  // Posisi kartu: HP = lembar bawah (atau atas bila sorotan di bawah);
  // desktop = di kanan sorotan sidebar, selain itu di bawah/atas sorotan.
  let gayaKartu
  if (mobile) {
    const sorotanDiBawah = rect && rect.top + rect.height > vh - 190
    gayaKartu = sorotanDiBawah
      ? { top: 12, left: 12, right: 12 }
      : { bottom: 'calc(12px + env(safe-area-inset-bottom))', left: 12, right: 12 }
  } else if (rect && rect.left < 320 && rect.left + rect.width + 16 + lebarKartu < vw) {
    gayaKartu = {
      left: rect.left + rect.width + 16,
      top: jepit(rect.top - 8, 12, vh - 340),
      width: lebarKartu,
    }
  } else if (rect) {
    const diBawah = rect.top + rect.height + 16
    const muatDiBawah = diBawah + 320 < vh
    gayaKartu = {
      left: jepit(rect.left, 12, vw - lebarKartu - 12),
      width: lebarKartu,
      ...(muatDiBawah ? { top: diBawah } : { bottom: jepit(vh - rect.top + 16, 12, vh - 200) }),
    }
  } else {
    gayaKartu = { left: '50%', top: '50%', width: lebarKartu, transform: 'translate(-50%, -50%)' }
  }

  const transisiSorotan = kurangiGerak ? 'none' : 'all 220ms cubic-bezier(0.22,0.61,0.36,1)'

  return createPortal(
    <div
      data-tour-overlay
      role="dialog"
      aria-modal="true"
      aria-label={`Tour ${peran}: ${kini.judul}`}
      className="fixed inset-0 z-[120]"
      // Klik/ketuk di luar kartu tidak tembus ke UI asli.
      onPointerDown={(e) => { if (!kartuRef.current?.contains(e.target)) e.preventDefault() }}
      onClick={(e) => { if (!kartuRef.current?.contains(e.target)) { e.preventDefault(); e.stopPropagation() } }}
    >
      {/* Gelap+blur di luar sorotan: satu overlay penuh yang dipotong
          clip-path mengikuti radius target (bukan 4 panel persegi yang
          menyisakan sudut kotak bocor). Klik tetap ditahan wadah tour
          di atas, termasuk di dalam lubang sorotan. */}
      {rect && DUKUNG_CLIP_PATH ? (
        <div
          aria-hidden="true"
          className="fixed inset-0 bg-slate-950/70 backdrop-blur-[6px]"
          style={{
            clipPath: pathPotongan(rect, vw, vh),
            WebkitClipPath: pathPotongan(rect, vw, vh),
            transition: kurangiGerak ? 'none' : 'clip-path 220ms cubic-bezier(0.22,0.61,0.36,1), -webkit-clip-path 220ms cubic-bezier(0.22,0.61,0.36,1)',
          }}
        />
      ) : rect ? (
        // Fallback tanpa clip-path path(): bayangan raksasa dari div
        // rounded — lubang tetap mengikuti radius target, luar sorotan
        // tetap gelap (tanpa backdrop-blur di jalur ini).
        <div
          aria-hidden="true"
          className="fixed"
          style={{
            top: rect.top, left: rect.left, width: rect.width, height: rect.height,
            borderRadius: gayaRadius(rect.radius),
            boxShadow: '0 0 0 9999px rgba(2, 6, 23, 0.70)',
            transition: transisiSorotan,
          }}
        />
      ) : (
        <div aria-hidden="true" className="fixed inset-0 bg-slate-950/70 backdrop-blur-[6px]" />
      )}
      {rect && (
        <div
          aria-hidden="true"
          className="fixed border-2 border-blue-500 shadow-[0_0_0_4px_rgba(37,99,235,0.25)]"
          style={{
            top: rect.top, left: rect.left, width: rect.width, height: rect.height,
            // Radius cincin sama persis dengan lubang potongan.
            borderRadius: gayaRadius(rect.radius),
            transition: transisiSorotan,
          }}
        />
      )}
      <div
        ref={kartuRef}
        className="fixed max-h-[calc(100dvh-24px)] overflow-y-auto overscroll-contain rounded-2xl border border-border bg-card p-5 text-card-foreground shadow-2xl"
        style={{ ...gayaKartu, wordSpacing: '0.07em', transition: kurangiGerak ? 'none' : 'top 220ms cubic-bezier(0.22,0.61,0.36,1), left 220ms cubic-bezier(0.22,0.61,0.36,1), bottom 220ms cubic-bezier(0.22,0.61,0.36,1), transform 220ms cubic-bezier(0.22,0.61,0.36,1)' }}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-blue-600 dark:text-blue-400">
            Tour {peran === 'admin' ? 'Admin' : peran === 'karyawan' ? 'Karyawan' : 'Pelanggan'}
          </p>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            Langkah {idx + 1} dari {langkah.length}
          </p>
        </div>
        <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={1} aria-valuemax={langkah.length} aria-valuenow={idx + 1} aria-label="Kemajuan tour">
          <div
            className="h-full rounded-full bg-blue-600"
            style={{ width: `${((idx + 1) / langkah.length) * 100}%`, transition: kurangiGerak ? 'none' : 'width 220ms ease' }}
          />
        </div>
        <h2 className="font-disp text-lg font-semibold leading-snug">{kini.judul}</h2>
        {Array.isArray(kini.isi) ? (
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-muted-foreground">
            {kini.isi.map((baris, i) => <li key={i}><Teks isi={baris} /></li>)}
          </ul>
        ) : (
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground"><Teks isi={kini.isi} /></p>
        )}
        {kini.contoh && <div className="mt-3"><Contoh jenis={kini.contoh} /></div>}
        <div className="mt-5 flex items-center gap-2">
          <button
            type="button"
            onClick={tutup}
            className="h-10 rounded-lg px-3 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            Lewati
          </button>
          <div className="ml-auto flex gap-2">
            <button
              type="button"
              onClick={kembali}
              disabled={idx === 0}
              className="h-10 rounded-lg border border-border px-4 text-sm font-medium transition enabled:hover:bg-muted disabled:opacity-40"
            >
              Kembali
            </button>
            <button
              ref={lanjutRef}
              type="button"
              onClick={lanjut}
              className="h-10 rounded-lg bg-blue-600 px-5 text-sm font-semibold text-white transition hover:bg-blue-700"
            >
              {idx >= langkah.length - 1 ? 'Selesai' : 'Lanjut'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
