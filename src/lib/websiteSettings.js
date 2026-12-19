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
  // Hero lengkap (2026-12-19): warna, badge, tombol, posisi gambar.
  heroBadge: '',
  heroButtonText: '',
  heroButtonLink: '#katalog',
  heroBgColor: '#f4f6f8',
  heroAccentColor: '#2563eb',
  heroTextColor: '#1e293b',
  heroAlign: 'left', // left | center
  heroImageMode: 'right', // right | background | hidden
  heroImageData: '', // unggahan gambar hero (data URL terkompres)
  footerText: '',
  showPaymentInfo: true,
  showDiscountChip: true,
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
      const imageUrl = (typeof b.imageUrl==='string' && b.imageUrl.startsWith('data:image/') && b.imageUrl.length<400000) ? b.imageUrl : safeBannerUrl(b.imageUrl)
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

const HEX = /^#[0-9a-fA-F]{6}$/
function withDefaults(current) {
  const merged = { ...DEFAULT_WEBSITE_SETTINGS, ...(current || {}) }
  for (const k of ['heroBgColor','heroAccentColor','heroTextColor']) if (!HEX.test(merged[k]||'')) merged[k]=DEFAULT_WEBSITE_SETTINGS[k]
  // Trio bawaan lama diganti abu muda hampir putih + aksen biru
  // paduka (2026-12-19, bukan krem): hitam slate, krem+biru, kopi
  // krem, putih hangat cokelat, putih hangat biru. Pilihan lain aman.
  const trio = [merged.heroBgColor,merged.heroAccentColor,merged.heroTextColor].map(c=>c.toLowerCase()).join('/')
  if (['#020617/#2563eb/#ffffff','#fff6e9/#2563eb/#292524','#f8f3ea/#8a5a33/#3a2a1e','#faf8f4/#7c4a2d/#33241a','#faf8f4/#2563eb/#1e293b'].includes(trio)) {
    merged.heroBgColor=DEFAULT_WEBSITE_SETTINGS.heroBgColor
    merged.heroAccentColor=DEFAULT_WEBSITE_SETTINGS.heroAccentColor
    merged.heroTextColor=DEFAULT_WEBSITE_SETTINGS.heroTextColor
  }
  if (!['left','center'].includes(merged.heroAlign)) merged.heroAlign='left'
  if (!['right','background','hidden'].includes(merged.heroImageMode)) merged.heroImageMode='right'
  merged.heroButtonLink = safeBannerUrl(merged.heroButtonLink,{allowHash:true}) || '#katalog'
  if (typeof merged.heroImageData!=='string' || !merged.heroImageData.startsWith('data:image/')) merged.heroImageData=''
  merged.showPaymentInfo = merged.showPaymentInfo !== false
  merged.showDiscountChip = merged.showDiscountChip !== false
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
