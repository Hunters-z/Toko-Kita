// Tema terang/gelap Toko-Kita — pilihan disimpan di localStorage (tk_theme),
// diterapkan lewat class `dark` di <html> (Tailwind darkMode: 'class').
// Script inline di index.html menerapkan pilihan sebelum React dimuat (anti-kedip).
// Bila belum ada pilihan tersimpan, ikuti preferensi sistem (2026-12-09,
// temuan uji HP #3: dulu selalu terang di kunjungan pertama walau sistem dark).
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
