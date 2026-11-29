// Logo usaha — diproses di browser SEBELUM disimpan ke db.settings.logo.
//
// Raster (png/jpg/webp): downscale maks 512px sisi terpanjang + kompresi
// (WebP 0.85, turun ke 0.6 lalu JPEG 0.75 bila masih besar) supaya data URL
// < ~200 KB dan localStorage tetap aman.
// SVG: diteruskan apa adanya (tidak digambar ke canvas — SVG bisa berisi
// foreignObject yang membuat canvas tainted / toDataURL gagal) bila < 200 KB.
// File > 2 MB atau bukan gambar ditolak sebelum diproses.
export const LOGO_MAX_FILE = 2 * 1024 * 1024
export const LOGO_MAX_SIDE = 512
export const LOGO_MAX_BYTES = 200 * 1024
const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']

export function validateLogoFile(file) {
  if (!file) throw new Error('Tidak ada file yang dipilih.')
  if (!ALLOWED_TYPES.includes(file.type)) throw new Error('File harus gambar PNG, JPG, WebP, atau SVG.')
  if (file.size > LOGO_MAX_FILE) throw new Error('File terlalu besar (maks 2 MB).')
}

function readAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result)
    r.onerror = () => reject(new Error('File tidak bisa dibaca.'))
    r.readAsDataURL(file)
  })
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Gambar tidak bisa dibaca.'))
    img.src = src
  })
}

export async function processLogoFile(file) {
  validateLogoFile(file)
  // SVG: teruskan data URL-nya bila cukup kecil (tanpa canvas).
  if (file.type === 'image/svg+xml') {
    const dataUrl = await readAsDataURL(file)
    if (dataUrl.length > LOGO_MAX_BYTES) throw new Error('Logo SVG masih terlalu besar (maks ~200 KB setelah diproses).')
    return dataUrl
  }
  const src = await readAsDataURL(file)
  const img = await loadImage(src)
  const scale = Math.min(1, LOGO_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.max(1, Math.round(img.naturalWidth * scale))
  const h = Math.max(1, Math.round(img.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx.drawImage(img, 0, 0, w, h)
  // WebP dulu (paling kecil); bila hasilnya masih besar, turunkan kualitas.
  let out = canvas.toDataURL('image/webp', 0.85)
  if (out.length > LOGO_MAX_BYTES) out = canvas.toDataURL('image/webp', 0.6)
  if (out.length > LOGO_MAX_BYTES) out = canvas.toDataURL('image/jpeg', 0.75)
  if (out.length > LOGO_MAX_BYTES) throw new Error('Logo masih terlalu besar setelah dikecilkan (maks ~200 KB). Coba gambar yang lebih sederhana.')
  return out
}

// Favicon dinamis: ganti <link rel="icon"> ke logo bila ada, kembali ke
// /favicon.svg bila tidak ada. Aman dipanggil berulang (idempotent).
export function applyFavicon(logoDataUrl) {
  try {
    let link = document.querySelector('link[rel="icon"]')
    if (!link) {
      link = document.createElement('link')
      link.rel = 'icon'
      document.head.appendChild(link)
    }
    if (logoDataUrl) {
      const m = /^data:([^;]+);/.exec(logoDataUrl)
      link.type = m ? m[1] : 'image/png'
      link.href = logoDataUrl
    } else {
      link.type = 'image/svg+xml'
      link.href = '/favicon.svg'
    }
  } catch { /* abaikan */ }
}
