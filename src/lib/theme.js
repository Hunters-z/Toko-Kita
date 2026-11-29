// Tema terang/gelap Toko-Kita — pilihan disimpan di localStorage (tk_theme),
// diterapkan lewat class `dark` di <html> (Tailwind darkMode: 'class').
// Script inline di index.html menerapkan pilihan sebelum React dimuat (anti-kedip).
export const THEME_KEY = 'tk_theme'

export function getTheme() {
  try { return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light' } catch { return 'light' }
}

export function applyTheme(mode) {
  const dark = mode === 'dark'
  document.documentElement.classList.toggle('dark', dark)
  try { localStorage.setItem(THEME_KEY, mode) } catch { /* abaikan */ }
}
