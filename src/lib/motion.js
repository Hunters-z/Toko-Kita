// Motion premium Toko-Kita (2026-12-24) — satu sumber token gerak:
// - ease-out (bukan linear) untuk elemen yang membuka/masuk,
// - spring (overshoot halus) khusus tombol yang ditekan,
// - durasi membuka 200-300ms, stagger antar elemen 50ms,
// - elemen membuka dari tombol yang menekannya (transform-origin
//   diarahkan ke tombol terakhir yang ditekan; dropdown/select
//   memakai transform-origin bawaan Radix dari trigger-nya).
// Pengecualian yang disengaja: circular reveal ganti tema
// (src/lib/theme.js; desktop 0,7 detik, mobile 0,5 detik) dan
// angka CountUp 0,9 detik (menghitung nilai,
// bukan elemen membuka). Semua mati saat prefers-reduced-motion:
// CSS global di index.css + cek kurangiGerak() di AnimasiHalus.
export const MOTION_EASE_OUT = [0.22, 1, 0.36, 1]
export const MOTION_EASE_OUT_CSS = 'cubic-bezier(0.22, 1, 0.36, 1)'
export const MOTION_SPRING_CSS = 'cubic-bezier(0.34, 1.56, 0.64, 1)'
export const MOTION_DURATION_MS = 260
export const MOTION_STAGGER_MS = 50

// Tombol terakhir yang ditekan (klik/sentuh/keyboard). Dipakai
// dialog & panel agar membuka dari tombolnya, bukan dari tengah
// layar. Hanya titik tengah + waktu; tidak ada data lain disimpan.
let asalTerakhir = null

function catat(el) {
  if (!el || typeof el.getBoundingClientRect !== 'function') return
  const r = el.getBoundingClientRect()
  if (!r.width && !r.height) return
  asalTerakhir = { x: r.left + r.width / 2, y: r.top + r.height / 2, t: Date.now() }
}

// Pasang pendengar global sekali (dipanggil AnimasiHalus di App).
// pointerdown menangkap klik/sentuh sebelum dialog terbuka;
// keydown Enter/Space menangkap tombol terfokus yang dibuka
// lewat keyboard. Mengembalikan fungsi pelepas pendengar.
export function pasangPencatatAsalTombol() {
  if (typeof document === 'undefined') return () => {}
  const dariPointer = (e) => {
    const interaktif = e.target?.closest?.('button, [role="button"], a[href]')
    if (interaktif) { catat(interaktif); return }
    // Kartu produk yang diklik membuka dialog juga: catat elemen
    // yang ditekan sendiri bila ukurannya masuk akal sebagai asal
    // (bukan seksi/latar sebesar layar).
    const el = e.target
    const r = el?.getBoundingClientRect?.()
    if (r && r.width > 0 && r.width <= 480 && r.height > 0 && r.height <= 480) catat(el)
  }
  const dariKeyboard = (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    const el = document.activeElement
    if (el?.matches?.('button, [role="button"], a[href]')) catat(el)
  }
  document.addEventListener('pointerdown', dariPointer, true)
  document.addEventListener('keydown', dariKeyboard, true)
  return () => {
    document.removeEventListener('pointerdown', dariPointer, true)
    document.removeEventListener('keydown', dariKeyboard, true)
  }
}

// Arahkan transform-origin elemen yang membuka ke tombol terakhir
// yang ditekan (maks 1,5 detik lalu), dijepit ke dalam kotak
// elemen. Tanpa asal yang segar, origin tetap di tengah (bawaan).
export function terapkanAsalTombol(el) {
  if (!el || !asalTerakhir) return
  if (Date.now() - asalTerakhir.t > 1500) return
  const r = el.getBoundingClientRect()
  if (!r.width || !r.height) return
  const jepit = (v) => Math.min(100, Math.max(0, v))
  const x = jepit(((asalTerakhir.x - r.left) / r.width) * 100)
  const y = jepit(((asalTerakhir.y - r.top) / r.height) * 100)
  el.style.transformOrigin = `${x}% ${y}%`
}
