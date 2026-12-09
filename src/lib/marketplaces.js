// Daftar marketplace + fee — dipakai halaman Reservasi Marketplace.
// Marketplace disimpan di db.marketplaces (ikut objek DB utama, tersinkron
// seperti koleksi lain). Fee default 0: paduka yang mengisi sesuai
// ketentuan tiap marketplace (tidak ada angka fee yang ditebak di sini).
// Marketplace berlaku untuk SEMUA marketplace — daftar preset hanya jalan
// pintas, paduka bisa tambah/ubah/hapus sendiri dari halaman Reservasi.
import { uid } from './store.js'

export const DEFAULT_MARKETPLACES = [
  { id: 'mp-shopee', name: 'Shopee', feePercent: 0, feeFixed: 0, active: true },
  { id: 'mp-tokopedia', name: 'Tokopedia', feePercent: 0, feeFixed: 0, active: true },
  { id: 'mp-tiktok', name: 'TikTok Shop', feePercent: 0, feeFixed: 0, active: true },
  { id: 'mp-lazada', name: 'Lazada', feePercent: 0, feeFixed: 0, active: true },
]

export const getMarketplaces = (db) => (Array.isArray(db?.marketplaces) ? db.marketplaces : [])
export const getActiveMarketplaces = (db) => getMarketplaces(db).filter((m) => m.active !== false)
export const getMarketplace = (db, id) => getMarketplaces(db).find((m) => m.id === id) || null

// Fee marketplace untuk satu bruto: persen dari bruto + nominal tetap.
// Keduanya bisa diubah per marketplace; fee yang dipakai saat konfirmasi
// "Diterima" adalah fee saat itu (bukan saat reservasi dibuat).
export function calcMarketplaceFee(marketplace, gross) {
  const g = Math.round(Number(gross) || 0)
  if (g <= 0) return 0
  const pct = Math.min(100, Math.max(0, Number(marketplace?.feePercent) || 0))
  const fixed = Math.max(0, Number(marketplace?.feeFixed) || 0)
  return Math.round((g * pct) / 100) + Math.round(fixed)
}

// Bruto reservasi = jumlah (harga × qty) semua barang.
export const reservationGross = (items) =>
  Math.round((items || []).reduce((s, it) => s + (Number(it.price) || 0) * (Number(it.qty) || 0), 0))

// Saldo satu marketplace = total uang diterima dari reservasi yang sudah
// berstatus Diterima. Belum ada fitur penarikan ke bank — saldo di sini
// adalah uang yang masih "dipegang" marketplace.
export function marketplaceBalance(db, marketplaceId) {
  return (db?.reservations || [])
    .filter((r) => r.marketplaceId === marketplaceId && r.status === 'received')
    .reduce((s, r) => s + (Number(r.amountReceived) || 0), 0)
}

// Omset bruto satu marketplace (yang sudah diterima).
export function marketplaceGrossReceived(db, marketplaceId) {
  return (db?.reservations || [])
    .filter((r) => r.marketplaceId === marketplaceId && r.status === 'received')
    .reduce((s, r) => s + (Number(r.gross) || 0), 0)
}

export const newMarketplaceId = () => uid('mp-')
