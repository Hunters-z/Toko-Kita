// Mata uang & format uang — multi-mata uang lokal.
// Semua jumlah di database utama tetap disimpan dalam Rupiah (IDR);
// formatMoney mengonversi untuk tampilan saja.
// Kurs disimpan di localStorage key tk_currency_rates dan BISA diubah
// admin dari halaman Outlet — kurs awal di bawah ini hanya nilai
// awal, perbarui sesuai kurs yang berlaku sebelum dipakai bertransaksi.
import { getStore, setStore } from './erpModulesStore.js'

export const RATES_KEY = 'tk_currency_rates'

export const CURRENCIES = [
  { code: 'IDR', label: 'Rupiah (IDR)', symbol: 'Rp', locale: 'id-ID' },
  { code: 'USD', label: 'Dolar AS (USD)', symbol: '$', locale: 'en-US' },
  { code: 'SGD', label: 'Dolar Singapura (SGD)', symbol: 'S$', locale: 'en-SG' },
]

// Kurs awal: jumlah Rupiah per 1 unit mata uang asing.
// BUKAN kurs pasar real-time — ubah dari halaman Outlet.
const DEFAULT_RATES = { USD: 16000, SGD: 12000 }

export function getRates() {
  const saved = getStore(RATES_KEY, null)
  if (saved && typeof saved === 'object') return { ...DEFAULT_RATES, ...saved }
  return { ...DEFAULT_RATES }
}

export function setRates(rates) {
  const next = {}
  for (const c of CURRENCIES) {
    if (c.code === 'IDR') continue
    const v = Number(rates?.[c.code])
    if (Number.isFinite(v) && v > 0) next[c.code] = v
  }
  setStore(RATES_KEY, next)
  return getRates()
}

export function getCurrency(code) {
  return CURRENCIES.find(c => c.code === code) || CURRENCIES[0]
}

/** Format jumlah Rupiah: Rp 85.000 */
export function formatRupiah(amount) {
  return 'Rp ' + Math.round(amount ?? 0).toLocaleString('id-ID')
}

/**
 * Format jumlah (disimpan dalam IDR) ke mata uang yang diminta.
 * @param {number} amountIdr - jumlah dalam Rupiah
 * @param {string} currency - kode mata uang (IDR/USD/SGD)
 */
export function formatMoney(amountIdr, currency = 'IDR') {
  const cur = getCurrency(currency)
  if (cur.code === 'IDR') return formatRupiah(amountIdr)
  const rate = getRates()[cur.code]
  if (!rate) return formatRupiah(amountIdr)
  const converted = (amountIdr ?? 0) / rate
  return cur.symbol + ' ' + converted.toLocaleString(cur.locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** Konversi jumlah IDR ke mata uang lain (angka mentah, tanpa format). */
export function convertFromIdr(amountIdr, currency = 'IDR') {
  if (currency === 'IDR') return amountIdr ?? 0
  const rate = getRates()[currency]
  if (!rate) return amountIdr ?? 0
  return (amountIdr ?? 0) / rate
}
