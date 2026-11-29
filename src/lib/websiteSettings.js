// Pengaturan website/toko online — SATU key yang dipakai WebsiteBuilder
// dan PublicStore: 'tk_website_settings'.
// Migrasi sekali jalan: bila key baru belum ada tapi key lama 'tk_website'
// ada, isinya dipindah ke key baru (key lama dibiarkan, tidak dihapus).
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
  featuredProductIds: [],
  contactPhone: '',
  openingHours: '',
  couriers: [], // [{ id, name, cost }] — tarif ongkir per kurir, diatur manual
  isOnlineStoreActive: true,
  seoTitle: '',
  seoDescription: '',
}

export function getWebsiteSettings() {
  const current = getStore(WEBSITE_SETTINGS_KEY, null)
  if (current && typeof current === 'object') {
    return { ...DEFAULT_WEBSITE_SETTINGS, ...current }
  }
  const legacy = getStore(LEGACY_KEY, null)
  if (legacy && typeof legacy === 'object') {
    const migrated = {
      ...DEFAULT_WEBSITE_SETTINGS,
      heroTitle: legacy.heroTitle || '',
      heroSubtitle: legacy.heroSubtitle || '',
      heroImageUrl: legacy.bannerUrl || '',
      contactPhone: legacy.contactPhone || '',
      isOnlineStoreActive: legacy.isOnlineStoreActive !== false,
    }
    setStore(WEBSITE_SETTINGS_KEY, migrated)
    return migrated
  }
  return { ...DEFAULT_WEBSITE_SETTINGS }
}

export function saveWebsiteSettings(settings) {
  const merged = { ...DEFAULT_WEBSITE_SETTINGS, ...(settings || {}) }
  setStore(WEBSITE_SETTINGS_KEY, merged)
  return merged
}
