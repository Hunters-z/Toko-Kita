// Tour per peran Toko-Kita (2026-12-30) — satu komponen reusable untuk
// 3 tour: Admin, Karyawan (difilter sub-peran kasir/manajer vs
// gudang/manajer), dan Pelanggan. Teks mengikuti teks final v2.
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

export const TOUR_VERSI = 1
const EVENT_BUKA = 'tk:tour-buka'

const SUB_PERAN = ['kasir', 'manajer', 'gudang', 'karyawan']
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
      isi: 'Kamu pegang kendali penuh: toko online, kasir, stok, karyawan, sampai pengaturan. Ikuti sebentar, atau tekan **Lewati**.',
      target: '[data-tour-group="Utama"]',
    },
    {
      judul: 'Toko Online: etalase buat pelanggan.',
      isi: 'Menu **Toko Online** membuka etalase yang dilihat pelanggan. Produk tampil di etalase **hanya bila stoknya ada** — stok habis, produk tidak ditampilkan. Pelanggan bisa mengurutkan etalase (unggulan, terbaru, atau harga) lewat menu **Urutkan**, tapi admin **tidak mengatur urutan per produk** secara manual.',
      target: '[data-tour="menu:Toko Online"]',
    },
    {
      judul: 'Kasir buat transaksi di toko.',
      isi: 'Di menu **Kasir**, catat penjualan langsung: pilih produk, terima pembayaran, berikan struk. Ini jalur transaksi tatap muka, terpisah dari pesanan online yang masuk lewat menu **Pesanan Online**.',
      target: '[data-tour="menu:Kasir"]',
    },
    {
      judul: 'Inventori: produk dan stok tiap cabang.',
      isi: 'Menu **Inventori** tempat produk dan stok dikelola, termasuk **stok per cabang** yang tercatat terpisah, jadi stok cabang satu tidak tercampur cabang lain. Produk aktif dari sini yang tampil di Toko Online dan Kasir.',
      target: '[data-tour="menu:Inventori"]',
    },
    {
      judul: 'Stock Opname buat mencocokkan stok fisik.',
      isi: 'Di menu **Stock Opname**, hitung stok fisik lalu cocokkan dengan catatan sistem per cabang. Karyawan yang mengerjakan opname **terkunci di cabangnya sendiri** — dia hanya bisa opname cabang tempat dia bertugas, tidak bisa mengutak-atik cabang lain; kamu sebagai admin bebas semua cabang.',
      target: '[data-tour="menu:Stock Opname"]',
    },
    {
      judul: 'Karyawan dan HR & Absensi buat urusan tim.',
      isi: 'Data karyawan dikelola di menu **Karyawan**, kehadiran dipantau di menu **HR & Absensi**. Dari sini kamu lihat siapa masuk, siapa libur.',
      target: '[data-tour="menu:HR & Absensi"]',
    },
    {
      judul: 'Menu lain, masing-masing berdiri sendiri.',
      isi: [
        '**Slip Gaji** (grup HR): menu tersendiri buat slip gaji karyawan.',
        '**Cabang** (grup Toko): menu tersendiri buat mengelola cabang.',
        '**Pengaturan Website** (grup Toko): menu tersendiri buat tampilan toko online.',
        '**Pengaturan** (grup Toko): menu tersendiri buat pengaturan umum toko.',
        'Empat menu ini terpisah, bukan satu halaman gabungan — kalau mencari sesuatu, masuk ke menu yang namanya paling cocok.',
      ],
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
  // Filter sub-peran (catatan-security-v2): kasir/manajer melihat langkah
  // Kasir / POS, gudang/manajer melihat langkah Stock Opname, karyawan
  // biasa hanya absensi + menu pribadi. Tour tidak pernah menunjuk rute
  // /admin/* untuk karyawan.
  const bolehKasir = sub === 'kasir' || sub === 'manajer'
  const bolehOpname = sub === 'gudang' || sub === 'manajer'
  return [
    {
      judul: 'Halo, selamat bekerja.',
      isi: 'Menu yang tampil menyesuaikan peranmu — yang tidak jadi tugasmu tidak ditampilkan. Ikuti sebentar, atau tekan **Lewati**.',
      target: '[data-tour="navigasi-bawah"], [data-tour-group="Karyawan"]',
    },
    ...(bolehKasir ? [{
      judul: 'Kasir / POS: layani transaksi.',
      isi: 'Kalau peranmu kasir, menu **Kasir / POS** tampil buatmu: catat penjualan, terima pembayaran, berikan struk. Kalau menu ini tidak ada di layarmu, berarti memang bukan tugasmu — lewati saja langkah ini.',
      target: '[data-tour="menu:Kasir / POS"]',
    }] : []),
    {
      judul: 'Jangan lupa Absen.',
      isi: 'Kehadiran dicatat lewat menu **Absen** sesuai aturan toko, di awal dan akhir jam kerja. Riwayatnya bisa kamu cek sendiri di menu **Riwayat Absensi**. (Tour ini cuma menunjuk menunya, tidak mencatat absenmu.)',
      target: '[data-tour="menu:Absen"]',
    },
    {
      judul: 'Urusan pribadimu ada menunya sendiri.',
      isi: '**Slip Gaji** buat melihat slip gajimu, **Izin / Cuti** buat mengajukan izin, dan **Profil Saya** buat data dirimu. Semua menu pribadi, tidak tercampur urusan admin.',
      target: '[data-tour="menu:Profil Saya"]',
    },
    ...(bolehOpname ? [{
      judul: 'Opname hanya cabangmu sendiri.',
      isi: 'Kalau kamu ditugaskan opname, kamu **terkunci di cabangmu sendiri**: layar opname menunjukkan "Cabang kamu: … — opname hanya untuk cabang ini", dan cabang lain tidak bisa kamu pilih atau ubah. Itu memang disengaja, bukan error.',
      target: '[data-tour="menu:Stock Opname"]',
      contoh: 'opname',
    }] : []),
    {
      judul: 'Selesai. Selamat bekerja.',
      isi: 'Mau mengulang tour karyawan, buka menu **Profil Saya** lalu tekan **Lihat tour lagi**.',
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
      isi: 'Produk yang tampil di etalase adalah yang stoknya tersedia. Ketuk produk buat melihat detailnya, lalu tekan **+ Keranjang** kalau cocok, atau **Beli Sekarang** kalau mau langsung bayar.',
      target: '[data-tour="pelanggan:katalog"]',
      contoh: 'produk',
    },
    {
      judul: 'Masukkan ke keranjang.',
      isi: 'Sudah cocok? Produk masuk ke **Keranjang**, yang bisa dibuka kapan saja dari tombol Keranjang. Jumlahnya masih bisa diubah sebelum bayar, jadi santai saja dulu.',
      target: '[data-tour="pelanggan:keranjang"]',
    },
    {
      judul: 'Punya kupon? Pakai saat checkout.',
      isi: 'Kode **kupon** dimasukkan **saat checkout**, sebelum pembayaran selesai. Masukkan kodenya di kolom kupon, potongannya langsung kelihatan di total.',
      // Tanpa target asli: kolom kupon asli (dan kode yang mungkin sedang
      // terpasang) tidak pernah disorot/ditampilkan tour.
      target: null,
      contoh: 'kupon',
    },
    {
      judul: 'Akun Saya buat pesananmu.',
      isi: 'Di **Akun Saya** kamu bisa melihat pesanan dan statusnya. Simpan data masukmu baik-baik supaya gampang mengecek pesanan berikutnya.',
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
      const r = temu.el.getBoundingClientRect()
      const pad = 6
      setRect({
        top: jepit(r.top - pad, 4, window.innerHeight - 8),
        left: jepit(r.left - pad, 4, window.innerWidth - 8),
        width: Math.min(r.width + pad * 2, window.innerWidth - 8),
        height: Math.min(r.height + pad * 2, window.innerHeight - 8),
      })
    }
    ukur()
    const segarkan = () => {
      const temu = cariTarget(kini.target)
      if (!temu || !temu.diLayar) return
      const r = temu.el.getBoundingClientRect()
      const pad = 6
      setRect({
        top: jepit(r.top - pad, 4, window.innerHeight - 8),
        left: jepit(r.left - pad, 4, window.innerWidth - 8),
        width: Math.min(r.width + pad * 2, window.innerWidth - 8),
        height: Math.min(r.height + pad * 2, window.innerHeight - 8),
      })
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

  const gelap = 'fixed bg-slate-950/70 backdrop-blur-[6px]'
  const panel = rect ? [
    { top: 0, left: 0, right: 0, height: rect.top },
    { top: rect.top + rect.height, left: 0, right: 0, bottom: 0 },
    { top: rect.top, left: 0, width: rect.left, height: rect.height },
    { top: rect.top, left: rect.left + rect.width, right: 0, height: rect.height },
  ] : [{ inset: 0 }]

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
      {panel.map((p, i) => <div key={i} aria-hidden="true" className={gelap} style={p} />)}
      {rect && (
        <div
          aria-hidden="true"
          className="fixed rounded-xl border-2 border-blue-500 shadow-[0_0_0_4px_rgba(37,99,235,0.25)]"
          style={{
            top: rect.top, left: rect.left, width: rect.width, height: rect.height,
            transition: kurangiGerak ? 'none' : 'all 220ms cubic-bezier(0.22,0.61,0.36,1)',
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
