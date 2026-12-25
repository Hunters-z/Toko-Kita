// Tema terang/gelap Toko-Kita — pilihan disimpan di localStorage (tk_theme),
// diterapkan lewat class `dark` di <html> (Tailwind darkMode: 'class').
// Script inline di index.html menerapkan pilihan sebelum React dimuat (anti-kedip).
// Bila belum ada pilihan tersimpan, ikuti preferensi sistem (2026-12-09,
// temuan uji HP #3: dulu selalu terang di kunjungan pertama walau sistem dark).
import { flushSync } from 'react-dom'

export const THEME_KEY = 'tk_theme'

export function systemTheme() {
  try { return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light' } catch { return 'light' }
}

export function getTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved === 'dark' || saved === 'light') return saved
  } catch { /* abaikan */ }
  return systemTheme()
}

export function applyTheme(mode) {
  const dark = mode === 'dark'
  document.documentElement.classList.toggle('dark', dark)
  try { localStorage.setItem(THEME_KEY, mode) } catch { /* abaikan */ }
}

// Circular reveal saat ganti tema: tema baru menyebar sebagai
// lingkaran dari tengah tombol toggle, seperti animasi mode gelap
// Flutter di video referensi paduka. Memakai View Transitions API:
// snapshot tema baru (::view-transition-new(root), diatur di
// index.css) di-clip circle() yang membesar sampai menutupi sudut
// terjauh layar. Berlaku dua arah (terang->gelap dan
// gelap->terang), di semua tombol toggle yang memanggil ini.
//
// Kelancaran: titik asal, radius, durasi, dan easing diteruskan
// lewat variabel CSS (--reveal-*) dan class `tema-reveal` di
// <html> SEBELUM transisi dimulai, lalu lingkaran digerakkan
// animasi CSS pada pseudo-element snapshot (index.css). Snapshot
// baru karena itu ter-clip circle(0) sejak frame pertama — tidak
// ada kedip tema baru selayar penuh sebelum lingkaran mulai, dan
// tidak ada jeda menunggu promise `ready` seperti WAAPI lama.
// Di mobile (lebar < 768px) durasi lebih singkat dan easing lebih
// rata, dan selama reveal transisi warna elemen + backdrop-blur
// dimatikan sesaat (index.css) supaya snapshot tidak repaint tiap
// frame dan lingkaran tidak beranimasi ganda dengan warna tombol/
// input yang ikut bertransisi. Desktop tetap 700ms dengan easing
// yang sama seperti sebelumnya.
//
// `update` menerapkan perubahan sebenarnya (setState ikon +
// applyTheme) dan dijalankan di dalam callback transisi dengan
// flushSync supaya snapshot "baru" sudah memakai tema + ikon baru.
// Tanpa `update`, hanya applyTheme(mode) yang dijalankan.
//
// Langsung ganti tanpa animasi bila: mode tujuan sama dengan yang
// aktif, pengguna memilih prefers-reduced-motion, browser tidak
// mendukung startViewTransition (mis. Firefox/Safari lama), atau
// titik asal tombol tidak diketahui. Logika tema tidak berubah:
// pilihan tetap tersimpan di tk_theme lewat applyTheme.
//
// Nomor urut reveal terakhir: klik beruntun memulai reveal baru
// (browser melewati transisi lama); hanya reveal terakhir yang
// boleh membersihkan class/variabel, supaya pembersihan reveal
// lama tidak memotong lingkaran reveal yang sedang berjalan.
let revealTerakhir = 0
export function gantiTemaDenganReveal(mode, event, update) {
  const terapkan = typeof update === 'function' ? update : () => applyTheme(mode)
  const sudahAktif = document.documentElement.classList.contains('dark') === (mode === 'dark')
  const kurangiGerak = (() => {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false }
  })()
  // Titik asal = tengah tombol yang diklik (stabil untuk klik,
  // sentuh, maupun keyboard Enter/Space pada tombol terfokus).
  const rect = event?.currentTarget?.getBoundingClientRect?.()
  const asal = rect && rect.width > 0
    ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    : (typeof event?.clientX === 'number' && (event.clientX > 0 || event.clientY > 0)
      ? { x: event.clientX, y: event.clientY }
      : null)
  if (sudahAktif || kurangiGerak || !asal || typeof document.startViewTransition !== 'function') {
    terapkan()
    return
  }
  const radius = Math.hypot(
    Math.max(asal.x, window.innerWidth - asal.x),
    Math.max(asal.y, window.innerHeight - asal.y),
  )
  // Mobile (< 768px, batas md Tailwind): 500ms dengan easing yang
  // radiusnya membesar lebih rata — easing desktop mencapai 87%
  // radius di tengah durasi sehingga 175ms terakhir tepi lingkaran
  // merayap dan terasa patah di GPU HP. Desktop tidak diubah.
  const mobile = (() => {
    try { return window.matchMedia('(max-width: 767px)').matches } catch { return false }
  })()
  const durasi = mobile ? 500 : 700
  const easing = mobile ? 'cubic-bezier(0.42, 0.2, 0.28, 1)' : 'cubic-bezier(0.22, 0.61, 0.36, 1)'
  const html = document.documentElement
  const nomor = ++revealTerakhir
  html.style.setProperty('--reveal-x', `${asal.x}px`)
  html.style.setProperty('--reveal-y', `${asal.y}px`)
  html.style.setProperty('--reveal-r', `${Math.ceil(radius)}px`)
  html.style.setProperty('--reveal-durasi', `${durasi}ms`)
  html.style.setProperty('--reveal-easing', easing)
  html.classList.add('tema-reveal')
  let sudahTerapkan = false
  const bersihkan = () => {
    if (nomor !== revealTerakhir) return
    html.classList.remove('tema-reveal')
    for (const v of ['--reveal-x', '--reveal-y', '--reveal-r', '--reveal-durasi', '--reveal-easing']) {
      html.style.removeProperty(v)
    }
  }
  let transisi
  try {
    transisi = document.startViewTransition(() => {
      sudahTerapkan = true
      flushSync(terapkan)
    })
  } catch {
    // Browser menolak memulai transisi: tema tetap diganti langsung.
    bersihkan()
    if (!sudahTerapkan) terapkan()
    return
  }
  // Pengaman: class/variabel tidak boleh tertinggal bila promise
  // transisi tidak pernah selesai (mis. tab disembunyikan).
  const pengaman = setTimeout(bersihkan, durasi + 300)
  const selesai = () => { clearTimeout(pengaman); bersihkan() }
  // Klik beruntun melewati transisi sebelumnya; penolakan ini
  // normal dan bukan kegagalan ganti tema. Bila callback belum
  // sempat jalan saat transisi dilewati, terapkan temanya di sini.
  transisi.finished.then(selesai, () => {
    if (!sudahTerapkan) { sudahTerapkan = true; terapkan() }
    selesai()
  })
}
