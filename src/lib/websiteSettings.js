// Pengaturan website/toko online — SATU key yang dipakai WebsiteBuilder
// dan PublicStore: 'tk_website_settings'.
// Migrasi sekali jalan: bila key baru belum ada tapi key lama 'tk_website'
// ada, isinya dipindah ke key baru (key lama dibiarkan, tidak dihapus).
//
// Penyimpanan: key ini hidup di dalam DB utama (toko_kita_db_v1) lewat
// getStore/setStore, jadi ikut jalur simpan yang sama dengan data toko —
// lokal, atau terdorong ke backend aktif (Supabase/MySQL) oleh schedulePush
// di saveDB. Tidak ada jalur simpan khusus banner. (Sinkron GAS/Sheets
// memang tidak membawa konfigurasi website — batas lama, sama untuk hero
// dan banner promo teks.)
//
// Banner promo carousel (2026-12-13): field `promoBanners` — daftar banner
// geser di atas katalog toko online. Bentuk tiap banner:
//   { id, imageUrl, title, subtitle, buttonText, linkUrl, active, sortOrder }
// Data lama tanpa field ini aman: default [] dan normalizePromoBanners
// membuang/membersihkan entri yang tidak valid. Banner lama
// (promoBanner/promoBannerActive + hero) tetap bekerja seperti sebelumnya;
// carousel hanya tampil bila ada banner aktif yang valid.
import { getStore, setStore } from './erpModulesStore.js'

export const WEBSITE_SETTINGS_KEY = 'tk_website_settings'
const LEGACY_KEY = 'tk_website'

export const DEFAULT_WEBSITE_SETTINGS = {
  storeName: '',
  heroTitle: '',
  heroSubtitle: '',
  heroImageUrl: '',
  promoBanner: '',
  promoBannerActive: false,
  promoBanners: [],
  featuredProductIds: [],
  contactPhone: '',
  openingHours: '',
  couriers: [], // [{ id, name, cost }] — tarif ongkir per kurir, diatur manual
  isOnlineStoreActive: true,
  seoTitle: '',
  seoDescription: '',
}

// URL aman untuk banner: hanya http/https, atau relatif internal
// ('/path' dan '#anchor' untuk link). Skema lain (javascript:, data:,
// vbscript:, protocol-relative '//host') ditolak — dikembalikan ''.
// Mengembalikan URL yang sudah di-trim, atau '' bila tidak valid/kosong.
export function safeBannerUrl(raw, { allowHash = false } = {}) {
  const url = String(raw || '').trim()
  if (!url || url.length > 2048) return ''
  // Backslash ditolak: browser menormalisasi '/\host' menjadi '//host'
  // (host luar) dan 'https:/\host' menjadi 'https://host', jadi URL
  // semacam itu bisa menyamar sebagai link internal tanpa rel noopener
  // (temuan audit toko-banner-1). Karakter kontrol juga ditolak.
  if (url.includes('\\') || /[\u0000-\u0020\u007f]/.test(url)) return ''
  if (url.startsWith('//')) return ''
  if (url.startsWith('/')) return url
  if (allowHash && url.startsWith('#')) return url
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return url
  } catch { /* bukan URL absolut yang valid */ }
  return ''
}

export function isExternalBannerUrl(url) {
  // Berbasis skema, bukan pola 'https://': 'https:host' tetap link
  // berskema http/https sehingga wajib target _blank + rel noopener.
  return /^https?:/i.test(String(url || '').trim())
}

// Batas jumlah banner geser (audit toko-banner-1): tanpa batas, data
// sinkron/manual berisi puluhan banner membuat indikator titik meluber
// dan puluhan gambar dimuat. 12 cukup untuk promo toko.
export const MAX_PROMO_BANNERS = 12

const cleanText = (v, max) => String(v || '').trim().slice(0, max)

// Bersihkan daftar banner dari settings (bisa data lama / hasil sinkron /
// edit manual): hanya objek valid yang dipertahankan, teks dipangkas,
// URL gambar/link yang tidak aman dikosongkan, banner tanpa judul DAN
// tanpa gambar dibuang (tidak ada yang bisa ditampilkan), urutan mengikuti
// sortOrder lalu urutan asal. Tidak pernah melempar.
export function normalizePromoBanners(list) {
  if (!Array.isArray(list)) return []
  const seen = new Set()
  return list
    .map((b, i) => {
      if (!b || typeof b !== 'object') return null
      const title = cleanText(b.title, 120)
      const imageUrl = safeBannerUrl(b.imageUrl)
      if (!title && !imageUrl) return null
      let id = cleanText(b.id, 64)
      if (!id || seen.has(id)) {
        // Id pengganti juga harus unik (id asal bisa saja sudah memakai
        // pola 'banner-N' yang sama — temuan audit toko-banner-1).
        id = `banner-${i + 1}`
        let n = 2
        while (seen.has(id)) id = `banner-${i + 1}-${n++}`
      }
      seen.add(id)
      const sortOrder = Number(b.sortOrder)
      return {
        id,
        imageUrl,
        title,
        subtitle: cleanText(b.subtitle, 200),
        buttonText: cleanText(b.buttonText, 40),
        linkUrl: safeBannerUrl(b.linkUrl, { allowHash: true }),
        active: b.active !== false,
        sortOrder: Number.isFinite(sortOrder) ? sortOrder : i,
        _asal: i,
      }
    })
    .filter(Boolean)
    .sort((a, b) => (a.sortOrder - b.sortOrder) || (a._asal - b._asal))
    .slice(0, MAX_PROMO_BANNERS)
    .map(({ _asal, ...b }) => b)
}

// Banner yang benar-benar ditampilkan di toko: aktif + valid, terurut.
export function activePromoBanners(settings) {
  return normalizePromoBanners(settings?.promoBanners).filter(b => b.active)
}

function withDefaults(current) {
  const merged = { ...DEFAULT_WEBSITE_SETTINGS, ...(current || {}) }
  merged.promoBanners = normalizePromoBanners(merged.promoBanners)
  if (!Array.isArray(merged.featuredProductIds)) merged.featuredProductIds = []
  if (!Array.isArray(merged.couriers)) merged.couriers = []
  return merged
}

export function getWebsiteSettings() {
  const current = getStore(WEBSITE_SETTINGS_KEY, null)
  if (current && typeof current === 'object') {
    return withDefaults(current)
  }
  const legacy = getStore(LEGACY_KEY, null)
  if (legacy && typeof legacy === 'object') {
    const migrated = withDefaults({
      heroTitle: legacy.heroTitle || '',
      heroSubtitle: legacy.heroSubtitle || '',
      heroImageUrl: legacy.bannerUrl || '',
      contactPhone: legacy.contactPhone || '',
      isOnlineStoreActive: legacy.isOnlineStoreActive !== false,
    })
    setStore(WEBSITE_SETTINGS_KEY, migrated)
    return migrated
  }
  return withDefaults(null)
}

export function saveWebsiteSettings(settings) {
  const merged = withDefaults(settings)
  setStore(WEBSITE_SETTINGS_KEY, merged)
  return merged
}
