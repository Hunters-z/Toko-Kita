// Mode Usaha Toko-Kita — lapisan tipis di atas data + alur yang sudah ada.
// businessMode: 'retail' | 'cafe' | 'percetakan', tersimpan di db.settings.
// TIDAK mengubah alur POS/stok/order/akuntansi: hanya cabang kecil harga
// (grosir otomatis, harga per m²) + data meja + label/menu kondisional.
//
// - Retail: harga grosir otomatis via pricelist 'Grosir' yang sudah ada
//   (crm.js) saat qty satu baris mencapai settings.wholesaleMinQty.
// - Percetakan: produk boleh punya panjang & lebar (meter). Harga produk
//   dibaca sebagai harga PER m²; harga per lembar = harga/m² × luas
//   (dibatasi min. luas / min. sisi, dibulatkan ke atas per langkah).
//   Stok tetap dihitung per lembar/pcs seperti biasa — dimensi hanya
//   memengaruhi harga, bukan stok.
// - Cafe: meja disimpan sebagai koleksi db.tables (default Meja 1–10).
// - Sewa/Rental: produk boleh punya tarif sewa per hari + deposit.
//   Di Kasir, harga satu baris = tarif/hari × durasi (hari); deposit
//   ditagih di muka dan dikembalikan saat barang kembali (dipotong denda
//   bila telat). Stok berkurang saat disewa, kembali saat dikembalikan.
//   Penyewaan dicatat di db.rentals (halaman Penyewaan).
import { effPrice } from './store.js'
import { getPricelists, priceForProduct } from './crm.js'

export const BUSINESS_MODES = [
  { id: 'retail', label: 'Retail', ket: 'Toko biasa — seperti sekarang.' },
  { id: 'cafe', label: 'Cafe / Restoran', ket: 'Pemilih meja, antrean pesanan, Dapur, QR meja.' },
  { id: 'percetakan', label: 'Percetakan', ket: 'Produk berdimensi — harga dihitung per m².' },
  { id: 'rental', label: 'Sewa / Rental', ket: 'Sewa harian + deposit, tanggal kembali, denda telat.' },
]

export const BUSINESS_MODE_LABELS = Object.fromEntries(BUSINESS_MODES.map(m => [m.id, m.label]))

export function getBusinessMode(settings) {
  const m = settings?.businessMode
  return BUSINESS_MODES.some(x => x.id === m) ? m : 'retail'
}

// ---------- Meja (cafe) ----------
export const DEFAULT_TABLES = Array.from({ length: 10 }, (_, i) => ({
  id: `meja-${i + 1}`, name: `Meja ${i + 1}`, seats: 4, active: true,
}))

export function getTables(db) {
  if (Array.isArray(db?.tables) && db.tables.length) return db.tables
  return DEFAULT_TABLES
}

export function tableById(db, id) {
  return getTables(db).find(t => t.id === id) || null
}

export function tableOrderUrl(tableId) {
  return `${window.location.origin}/?meja=${encodeURIComponent(tableId)}`
}

// ---------- Dimensi (percetakan) ----------
// Terima "3", "3.5", "3,5" (koma desimal Indonesia) -> meter (number).
export function parseMeter(v) {
  if (v == null || v === '') return 0
  const n = Number(String(v).replace(',', '.'))
  return Number.isFinite(n) && n > 0 ? n : 0
}

// Format angka gaya Indonesia: 4,5 (bukan 4.5), tanpa nol berlebih.
export const fmtMeter = n => {
  const r = Math.round(Number(n || 0) * 100) / 100
  return String(r).replace('.', ',')
}

export function isDimensional(p) {
  return parseMeter(p?.lengthM) > 0 && parseMeter(p?.widthM) > 0
}

// Hitung harga satu lembar produk berdimensi. lengthM/widthM boleh
// di-override per baris keranjang (default dari produk).
// settings: printMinSide (m, default 0,5), printMinArea (m², default 1),
// printRoundStep (m², default 0,5 — luas dibulatkan ke ATAS per langkah).
export function calcPrintPricing(p, settings, dims = {}, variant = null) {
  const minSide = Number(settings?.printMinSide) || 0
  const minArea = Number(settings?.printMinArea) || 0
  const step = Number(settings?.printRoundStep) || 0
  const L = Math.max(parseMeter(dims.lengthM ?? p?.lengthM), minSide)
  const W = Math.max(parseMeter(dims.widthM ?? p?.widthM), minSide)
  const area = L * W
  const effArea = Math.max(area, minArea)
  const rounded = step > 0 ? Math.ceil(effArea / step) * step : effArea
  const unitPrice = Math.round(effPrice(p, variant) * rounded)
  return {
    lengthM: L, widthM: W, area, effArea, roundedArea: rounded,
    unitPrice,
    detail: `${fmtMeter(L)}m x ${fmtMeter(W)}m = ${fmtMeter(rounded)} m²`,
  }
}

// Harga satuan satu baris keranjang (per pcs/lembar) menurut mode usaha.
// - percetakan + produk berdimensi -> harga per m² × luas (calcPrintPricing)
// - retail + qty >= batas grosir -> harga pricelist Grosir (crm.js)
// - selain itu -> effPrice biasa (harga ecer + diskon produk)
export function lineUnitPrice(p, qty, businessMode, settings, dims = {}, variant = null) {
  if (businessMode === 'percetakan' && isDimensional(p)) {
    return calcPrintPricing(p, settings, dims, variant).unitPrice
  }
  if (businessMode === 'retail') {
    const batas = Number(settings?.wholesaleMinQty) || 0
    if (batas > 0 && Number(qty) >= batas) {
      // Harga grosir per produk (2026-12-10) mengalahkan pricelist global:
      // kosong = ikut pricelist Grosir (crm.js, default -10%).
      if (Number(p?.wholesalePrice) > 0) return Math.round(Number(p.wholesalePrice))
      const grosir = getPricelists().find(x => /grosir/i.test(x.name || ''))
      if (grosir) return priceForProduct(p, grosir, variant)
    }
  }
  return effPrice(p, variant)
}

// Rincian dimensi untuk struk ('' bila bukan produk berdimensi di mode cetak).
export function lineDimDetail(p, businessMode, settings, dims = {}) {
  if (businessMode !== 'percetakan' || !isDimensional(p)) return ''
  return calcPrintPricing(p, settings, dims).detail
}

// ---------- Sewa / Rental ----------
// Tarif sewa per hari (Rp) dan deposit (Rp) tersimpan di produk
// (p.rentalRate, p.rentalDeposit). Produk tanpa tarif sewa tidak bisa
// disewakan — Kasir menolaknya dengan petunjuk ke Inventaris.
export const rentalRateOf = p => Math.max(0, Number(p?.rentalRate) || 0)
export const rentalDepositOf = p => Math.max(0, Number(p?.rentalDeposit) || 0)
export const isRentable = p => rentalRateOf(p) > 0

// Durasi sewa (hari), minimal 1. Tanggal kembali = hari ini + durasi.
export const rentalDaysOf = v => Math.max(1, Math.floor(Number(v) || 1))
export function rentalDueDate(days, from = new Date()) {
  const d = new Date(from)
  d.setDate(d.getDate() + rentalDaysOf(days))
  return d.toISOString().slice(0, 10) // 'YYYY-MM-DD'
}

// Biaya sewa satu baris (tarif/hari × hari × qty) + deposit baris itu.
export function calcRentalLine(p, days, qty = 1) {
  const rate = rentalRateOf(p)
  const d = rentalDaysOf(days)
  const q = Math.max(0, Number(qty) || 0)
  return {
    rate, days: d, qty: q,
    fee: Math.round(rate * d * q),
    deposit: Math.round(rentalDepositOf(p) * q),
    detail: `${rate ? `Rp ${rate.toLocaleString('id-ID')}/hari` : '—'} × ${d} hari`,
  }
}

// Hari telat = hari ini melewati tanggal kembali (0 bila belum telat).
// dueDate 'YYYY-MM-DD' dibaca sebagai tanggal lokal (bukan UTC).
export function rentalLateDays(dueDate, today = new Date()) {
  if (!dueDate) return 0
  const [y, m, d] = String(dueDate).split('-').map(Number)
  if (!y || !m || !d) return 0
  const due = new Date(y, m - 1, d)
  const now = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  return Math.max(0, Math.floor((now - due) / 86400000))
}

// Denda = tarif sewa harian (per unit × qty) × hari telat.
export function calcRentalFine(items, lateDays) {
  const late = Math.max(0, Number(lateDays) || 0)
  if (!late) return 0
  return Math.round((items || []).reduce((s, it) =>
    s + (Number(it.rate) || 0) * (Number(it.qty) || 0), 0) * late)
}
