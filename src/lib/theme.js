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

// Circular reveal saat ganti tema (2026-12-24): tema baru menyebar
// sebagai lingkaran dari tengah tombol toggle, seperti animasi
// mode gelap Flutter di video referensi paduka. Memakai View
// Transitions API: snapshot tema baru (::view-transition-new(root),
// diatur di index.css) di-clip circle() yang membesar sampai
// menutupi sudut terjauh layar. Berlaku dua arah (terang->gelap
// dan gelap->terang), di semua tombol toggle yang memanggil ini.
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
  const transisi = document.startViewTransition(() => { flushSync(terapkan) })
  transisi.ready.then(() => {
    document.documentElement.animate(
      {
        clipPath: [
          `circle(0px at ${asal.x}px ${asal.y}px)`,
          `circle(${radius}px at ${asal.x}px ${asal.y}px)`,
        ],
      },
      {
        duration: 700,
        easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)',
        fill: 'both',
        pseudoElement: '::view-transition-new(root)',
      },
    )
  }).catch(() => { /* transisi dilewati browser — tema sudah terpasang */ })
  // Klik beruntun melewati transisi sebelumnya; penolakan ini
  // normal dan bukan kegagalan ganti tema.
  transisi.finished.catch(() => {})
}
