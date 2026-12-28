// PWA Toko-Kita (2026-12-28): tangkap prompt install sedini mungkin,
// daftarkan service worker (hanya build produksi), dan kabari UI bila ada
// versi baru yang menunggu. Data/API tidak di-cache service worker
// (lihat scripts/pwa.mjs).

let deferredPrompt = null
let updateRegistration = null

export function isStandalone() {
  try {
    return window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true
  } catch { return false }
}

export function isIos() {
  try {
    return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  } catch { return false }
}

export function getDeferredPrompt() { return deferredPrompt }
export function clearDeferredPrompt() { deferredPrompt = null }
export function getUpdateRegistration() { return updateRegistration }

function kabari(nama) {
  try { window.dispatchEvent(new CustomEvent(nama)) } catch { /* abaikan */ }
}

export function initPwa() {
  if (typeof window === 'undefined') return
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferredPrompt = e
    kabari('tk:pwa-installable')
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    kabari('tk:pwa-installed')
  })
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' })
      const tandaiUpdate = () => {
        // Hanya "update" bila sudah ada SW lama yang mengendalikan halaman;
        // install pertama bukan update.
        if (reg.waiting && navigator.serviceWorker.controller) {
          updateRegistration = reg
          kabari('tk:pwa-update')
        }
      }
      tandaiUpdate()
      reg.addEventListener('updatefound', () => {
        const baru = reg.installing
        if (!baru) return
        baru.addEventListener('statechange', () => {
          if (baru.state === 'installed') tandaiUpdate()
        })
      })
      // Cek versi baru berkala selagi aplikasi terbuka lama (kasir seharian).
      setInterval(() => { reg.update().catch(() => {}) }, 60 * 60 * 1000)
    } catch { /* PWA gagal tidak boleh mengganggu aplikasi */ }
  })
}

export function applyPwaUpdate() {
  const reg = updateRegistration
  if (!reg?.waiting) { window.location.reload(); return }
  let selesai = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (selesai) return
    selesai = true
    window.location.reload()
  })
  reg.waiting.postMessage({ type: 'SKIP_WAITING' })
}
