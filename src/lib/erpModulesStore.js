// Modul ekstensi ERP (gaya Odoo) — Keuangan, Sales, Website, SCM, HR, Marketing.
//
// ARSITEKTUR (diperbaiki 2026-11-28): modul-modul ini membaca/menulis DATABASE
// UTAMA (localStorage toko_kita_db_v1 via loadDB/saveDB dari store.js) dengan
// key yang sama (tk_sales, tk_finance, tk_scm, tk_hr, tk_marketing, tk_website)
// sebagai field di dalam objek DB. SEBELUMNYA tiap modul memakai key
// localStorage terpisah dengan data contoh sendiri — tidak terhubung ke
// transaksi nyata. Tanda tangan getStore/setStore TIDAK BERUBAH.
//
// MIGRASI: bila key tk_* lama masih ada di localStorage, isinya sekali jalan
// disalin ke dalam DB utama lalu key lama dihapus (migrateLegacyKeys, idempotent).
import { loadDB, saveDB } from './store.js'

export const MODULE_KEYS = ['tk_finance', 'tk_sales', 'tk_website', 'tk_scm', 'tk_hr', 'tk_marketing']

// Salin isi key tk_* lama (localStorage terpisah) ke dalam DB utama, lalu hapus
// key lama. Berjalan sekali — setelah key lama terhapus, fungsi ini no-op.
function migrateLegacyKeys() {
  let legacyFound = false
  const legacy = {}
  for (const key of MODULE_KEYS) {
    const raw = localStorage.getItem(key)
    if (raw == null) continue
    legacyFound = true
    try { legacy[key] = JSON.parse(raw) } catch { /* isi korup: buang saja */ }
    localStorage.removeItem(key)
  }
  if (!legacyFound) return
  const db = loadDB()
  let changed = false
  for (const [key, value] of Object.entries(legacy)) {
    if (value !== undefined && db[key] === undefined) { db[key] = value; changed = true }
  }
  if (changed) saveDB(db)
}

// Baca modul dari DB utama (fallback ke defaultVal bila belum ada).
export const getStore = (key, defaultVal = []) => {
  try {
    migrateLegacyKeys()
    const db = loadDB()
    return db[key] !== undefined ? db[key] : defaultVal
  } catch {
    return defaultVal
  }
}

// Tulis modul ke DB utama.
export const setStore = (key, val) => {
  try {
    migrateLegacyKeys()
    const db = loadDB()
    db[key] = val
    saveDB(db)
  } catch (e) {
    console.warn(`Failed to save ${key}:`, e)
  }
}

// Seed AWAL — hanya master data / konfigurasi yang jelas-jelas bukan transaksi.
// DILARANG mengisi data transaksi contoh (penjualan, PO, karyawan, kampanye
// palsu) yang menyamar sebagai data nyata. Modul yang butuh data transaksi
// harus membacanya dari DB utama (produk, pembelian, pegawai, dst).
// Satu-satunya yang di-seed: konfigurasi default toko online (judul hero dkk),
// karena PublicStore/WebsiteBuilder butuh nilai awal untuk tampil.
export const seedErpModules = () => {
  const db = loadDB()
  if (db.tk_website === undefined) {
    db.tk_website = {
      heroTitle: 'Toko Kita — Grosir & Eceran',
      heroSubtitle: 'Menyediakan kebutuhan harian terbaik dengan harga terjangkau.',
      bannerUrl: '',
      contactPhone: '',
      isOnlineStoreActive: true,
      featuredCategory: ''
    }
    saveDB(db)
  }
  // tk_finance, tk_sales, tk_scm, tk_hr, tk_marketing: TIDAK di-seed.
  // Keuangan dibaca dari transaksi/pengeluaran nyata, Sales dari transaksi,
  // SCM dari pembelian + inventori, HR dari data pegawai, Marketing dari
  // kampanye yang dibuat pengguna. Kosong = belum ada data, bukan nol palsu.
};
