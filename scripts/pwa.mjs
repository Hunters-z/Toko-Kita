// PWA build-time (2026-12-28): tanpa dependensi baru.
// - Ikon PNG 192/512/maskable digambar dari logo yang ada (ikon toko biru
//   sama seperti public/favicon.svg) lalu di-emit ke dist/icons/ saat build,
//   jadi repo tidak perlu menyimpan biner PNG.
// - sw.js digenerate dengan daftar precache hasil build (cache builder):
//   index + aset JS/CSS/font ber-hash + manifest + ikon. Data/API TIDAK
//   pernah di-cache (lihat handler fetch di bawah).
import { createHash } from 'node:crypto'
import { deflateSync } from 'node:zlib'

// --- PNG encoder minimal (RGBA, filter 0) ---
const CRC_TABLE = (() => {
  const t = new Int32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c
  }
  return t
})()
function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}
function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8; ihdr[9] = 6 // 8-bit RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1))
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// Ikon toko (Lucide "store", sama seperti favicon.svg): garis putih di atas
// biru #2563EB. Koordinat dalam ruang 64x64 favicon; glyph di
// translate(14,14) scale(1.5), stroke 2 -> tebal 3 satuan.
const GLYPH = [
  // atap tenda
  [[2, 7], [6.41, 2.59], [7.83, 2], [16.17, 2], [17.59, 2.59], [22, 7]],
  [[2, 7], [22, 7]],
  // badan toko
  [[4, 12], [4, 20], [20, 20], [20, 12]],
  // pintu
  [[9, 20], [9, 14], [15, 14], [15, 20]],
  // lengkung bawah tenda (didekati poliline)
  [[22, 7], [22, 10], [20.59, 12], [18.59, 12], [17.17, 11.41], [15.83, 11.41], [14.41, 12], [12.41, 12], [11, 11.41], [9.66, 11.41], [8.24, 12], [6.24, 12], [4.83, 11.41], [3.41, 11.41], [2, 10], [2, 7]],
].map((line) => line.map(([x, y]) => [14 + 1.5 * x, 14 + 1.5 * y]))

function distToSegment(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

export function buatIkonPng(size, { maskable = false } = {}) {
  const rgba = Buffer.alloc(size * size * 4)
  const SS = 2 // supersampling anti-alias sederhana
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        // koordinat dalam ruang 64
        let u = ((x + (sx + 0.5) / SS) / size) * 64
        let v = ((y + (sy + 0.5) / SS) / size) * 64
        // maskable: latar penuh, glyph dikecilkan ke zona aman tengah 80%
        const gu = maskable ? 32 + (u - 32) / 0.8 : u
        const gv = maskable ? 32 + (v - 32) / 0.8 : v
        let inside
        if (maskable) inside = true
        else {
          const rad = 14, cx = Math.max(rad, Math.min(64 - rad, u)), cy = Math.max(rad, Math.min(64 - rad, v))
          inside = Math.hypot(u - cx, v - cy) <= rad
        }
        if (!inside) continue
        let white = false
        for (const line of GLYPH) {
          for (let i = 0; i < line.length - 1; i++) {
            if (distToSegment(gu, gv, line[i], line[i + 1]) <= 1.5) { white = true; break }
          }
          if (white) break
        }
        if (white) { r += 255; g += 255; b += 255 } else { r += 0x25; g += 0x63; b += 0xeb }
        a += 255
      }
      const n = SS * SS, o = (y * size + x) * 4
      rgba[o] = Math.round(r / n); rgba[o + 1] = Math.round(g / n)
      rgba[o + 2] = Math.round(b / n); rgba[o + 3] = Math.round(a / n)
    }
  }
  return encodePng(size, rgba)
}

function swSource(precache, version) {
  return `// Service worker Toko-Kita — DIGENERATE saat build (scripts/pwa.mjs).
// Precache hanya tampilan aplikasi hasil build. /api/ dan data cloud
// tidak pernah masuk cache.
const CACHE = 'toko-kita-${version}'
const RUNTIME = 'toko-kita-runtime-${version}'
const PRECACHE = ${JSON.stringify(precache)}
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)))
})
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter((k) => k !== CACHE && k !== RUNTIME).map((k) => caches.delete(k)))
    await self.clients.claim()
  })())
})
self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting()
})
self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return // data cloud: selalu jaringan
  if (req.mode === 'navigate') {
    // Halaman: jaringan dulu (versi terbaru), offline -> cangkang aplikasi.
    e.respondWith((async () => {
      try {
        const fresh = await fetch(req)
        const c = await caches.open(CACHE)
        c.put('/index.html', fresh.clone())
        return fresh
      } catch {
        const c = await caches.open(CACHE)
        return (await c.match('/index.html')) || Response.error()
      }
    })())
    return
  }
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/') ||
      url.pathname.startsWith('/models/') || url.pathname === '/favicon.svg' ||
      url.pathname === '/manifest.webmanifest' || url.pathname === '/theme-init.js') {
    // Aset ber-hash & model wajah: cache dulu, isi dari jaringan bila belum ada.
    e.respondWith((async () => {
      const hit = await caches.match(req, { ignoreSearch: true })
      if (hit) return hit
      const fresh = await fetch(req)
      if (fresh.ok) {
        const c = await caches.open(url.pathname.startsWith('/models/') ? RUNTIME : CACHE)
        c.put(req, fresh.clone())
      }
      return fresh
    })())
    return
  }
  // Sisanya (mis. foto produk /products/): tampilkan cache sambil perbarui.
  e.respondWith((async () => {
    const c = await caches.open(RUNTIME)
    const hit = await c.match(req)
    const network = fetch(req).then((fresh) => {
      if (fresh.ok) c.put(req, fresh.clone())
      return fresh
    }).catch(() => hit)
    return hit || network
  })())
})
`
}

export function pwaPlugin() {
  return {
    name: 'toko-kita-pwa',
    apply: 'build',
    generateBundle(_options, bundle) {
      const assets = Object.keys(bundle)
        .filter((f) => /\.(js|css|woff2?)$/.test(f))
        // Chunk raksasa yang jarang dipakai tidak ikut unduhan awal;
        // tetap ter-cache saat pertama dibuka online (runtime cache).
        .filter((f) => !/FaceCaptureDialog|charts-/.test(f))
        .map((f) => '/' + f)
        .sort()
      const precache = [
        '/', '/index.html', '/manifest.webmanifest', '/favicon.svg', '/theme-init.js',
        '/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon-maskable-512.png',
        ...assets,
      ]
      const version = createHash('sha256').update(precache.join('\n')).digest('hex').slice(0, 12)
      this.emitFile({ type: 'asset', fileName: 'icons/icon-192.png', source: buatIkonPng(192) })
      this.emitFile({ type: 'asset', fileName: 'icons/icon-512.png', source: buatIkonPng(512) })
      this.emitFile({ type: 'asset', fileName: 'icons/icon-maskable-512.png', source: buatIkonPng(512, { maskable: true }) })
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: swSource(precache, version) })
    },
  }
}
