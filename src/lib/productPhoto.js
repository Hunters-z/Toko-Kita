// Foto produk — diproses di browser SEBELUM disimpan ke p.photo.
//
// Pola sama seperti logo.js (lib/logo.js): raster (png/jpg/webp) downscale
// maks 800px sisi terpanjang + kompresi (WebP 0.85, turun ke 0.6 lalu
// JPEG 0.75 bila masih besar) supaya data URL < ~200 KB dan localStorage
// tetap aman. SVG diteruskan apa adanya bila < 200 KB.
// File > 2 MB atau bukan gambar ditolak sebelum diproses.
//
// Batasan jujur: foto disimpan sebagai data URL di dalam db (localStorage)
// — TIDAK ikut sinkron Google Sheets (sel Sheets tidak muat data URL) dan
// tidak ikut adapter GAS; ikut backup JSON seperti logo. Yang ikut sinkron
// adalah p.photoUrl (URL gambar Drive, diisi Inventaris saat GAS terhubung
// — lihat uploadFotoGas di lib/gas-adapter.js); data URL lokal tetap
// disimpan sebagai fallback bila Drive belum tersinkron / tidak terhubung.
export const PHOTO_MAX_FILE = 2 * 1024 * 1024
export const PHOTO_MAX_SIDE = 800
export const PHOTO_MAX_BYTES = 200 * 1024
const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']

export function validatePhotoFile(file) {
  if (!file) throw new Error('Tidak ada file yang dipilih.')
  if (!ALLOWED_TYPES.includes(file.type)) throw new Error('File harus gambar PNG, JPG, WebP, atau SVG.')
  if (file.size > PHOTO_MAX_FILE) throw new Error('File terlalu besar (maks 2 MB).')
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

export async function processProductPhotoFile(file) {
  validatePhotoFile(file)
  // SVG: teruskan data URL-nya bila cukup kecil (tanpa canvas).
  if (file.type === 'image/svg+xml') {
    const dataUrl = await readAsDataURL(file)
    if (dataUrl.length > PHOTO_MAX_BYTES) throw new Error('Foto SVG masih terlalu besar (maks ~200 KB setelah diproses).')
    return dataUrl
  }
  const src = await readAsDataURL(file)
  const img = await loadImage(src)
  const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.max(1, Math.round(img.naturalWidth * scale))
  const h = Math.max(1, Math.round(img.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx.drawImage(img, 0, 0, w, h)
  // WebP dulu (paling kecil); bila hasilnya masih besar, turunkan kualitas.
  let out = canvas.toDataURL('image/webp', 0.85)
  if (out.length > PHOTO_MAX_BYTES) out = canvas.toDataURL('image/webp', 0.6)
  if (out.length > PHOTO_MAX_BYTES) out = canvas.toDataURL('image/jpeg', 0.75)
  if (out.length > PHOTO_MAX_BYTES) throw new Error('Foto masih terlalu besar setelah dikecilkan (maks ~200 KB). Coba gambar yang lebih sederhana.')
  return out
}

// Sumber foto untuk TAMPIL — prioritas: photoUrl (Drive, ikut sinkron
// Sheets) > photo (data URL lokal, fallback) > null (pemanggil pakai emoji).
// Dipakai Inventaris, Kasir, dan toko online supaya ketiganya konsisten.
export function productPhotoSrc(p) {
  if (!p) return null
  return p.photoUrl || p.photo || null
}

// Mime dari data URL ("data:image/webp;base64,..." -> "image/webp"),
// atau '' bila bukan data URL. Dipakai untuk nama file saat unggah Drive.
export function mimeFromDataUrl(dataUrl) {
  const m = String(dataUrl || '').match(/^data:([^;]+);base64,/)
  return m ? m[1] : ''
}
