// API lokal Toko Kita — antarmuka baca/tulis data utama di browser.
//
// BUKAN server dan BUKAN API HTTP: fungsi-fungsi ini berjalan di
// browser yang sama, membaca/menulis localStorage yang sama dengan
// aplikasi. Tidak ada endpoint jaringan, tidak ada sinkronisasi
// antar perangkat, dan tidak ada autentikasi server — siapa pun
// yang membuka browser ini bisa memanggilnya dari konsol DevTools.
// Dipasang sebagai window.TokoKitaAPI saat modul ini diimpor
// pertama kali (tidak menyentuh main.jsx).
//
// Pemakaian dari konsol browser atau dari kode lain:
//   const produk = TokoKitaAPI.getProducts()
//   const hasil  = TokoKitaAPI.createSale({ items: [{ productId: 'p1', qty: 2 }], method: 'Tunai' })
//   const lap    = TokoKitaAPI.getReports('day')
import { loadDB, saveDB, uid, effPrice } from './store.js'
import { applyStockChanges, getStockMoves } from './stock.js'
import { summarize } from './report.js'
import { tanpaStok, modalPerPorsi } from './variants.js'

/**
 * Daftar produk beserta harga efektif (setelah diskon) dan stok.
 * @returns {Array<{id, name, emoji, price, discount, effPrice, stock, minStock}>}
 */
export function getProducts() {
  const db = loadDB()
  return (db.products || []).map(p => ({
    id: p.id, name: p.name, emoji: p.emoji,
    price: p.price, discount: p.discount || 0,
    effPrice: effPrice(p), stock: tanpaStok(p) ? null : p.stock, minStock: p.minStock,
    trackStock: !tanpaStok(p), stockMode: tanpaStok(p) ? 'tanpa-stok' : 'berstok',
  }))
}

/**
 * Daftar transaksi penjualan (terbaru dulu).
 * @param {number} [limit=50] jumlah maksimum yang dikembalikan
 */
export function getTransactions(limit = 50) {
  const db = loadDB()
  return [...(db.txs || [])].reverse().slice(0, limit)
}

/** Daftar pelanggan. */
export function getCustomers() {
  const db = loadDB()
  return db.customers || []
}

/**
 * Ringkasan stok: stok saat ini per produk + daftar produk yang
 * stoknya di bawah batas minimum.
 */
export function getStock() {
  const db = loadDB()
  const products = db.products || []
  return {
    totalProduk: products.length,
    totalStok: products.reduce((s, p) => s + (p.stock || 0), 0),
    menipis: products
      .filter(p => !tanpaStok(p) && (p.stock || 0) <= (p.minStock ?? 5))
      .map(p => ({ id: p.id, name: p.name, stock: p.stock, minStock: p.minStock })),
    produk: products.map(p => ({ id: p.id, name: p.name, stock: tanpaStok(p) ? null : p.stock, minStock: p.minStock, trackStock: !tanpaStok(p) })),
  }
}

/**
 * Buat satu penjualan: kurangi stok, simpan transaksi, kembalikan struk.
 * @param {object} sale
 * @param {Array<{productId: string, qty: number}>} sale.items - barang yang dibeli
 * @param {string} [sale.method='Tunai'] - metode bayar: Tunai/QRIS/Transfer/Debit
 * @param {string} [sale.customerId] - id pelanggan (opsional)
 * @returns {{ok: boolean, tx?: object, error?: string}}
 */
export function createSale({ items = [], method = 'Tunai', customerId = null } = {}) {
  const db = loadDB()
  if (!Array.isArray(items) || items.length === 0) {
    return { ok: false, error: 'items kosong: isi minimal satu barang.' }
  }
  const lines = []
  for (const it of items) {
    const p = (db.products || []).find(x => x.id === it.productId)
    if (!p) return { ok: false, error: `Produk tidak ditemukan: ${it.productId}` }
    const qty = Math.max(1, Math.floor(Number(it.qty) || 1))
    if (!tanpaStok(p) && (p.stock || 0) < qty) {
      return { ok: false, error: `Stok tidak cukup untuk ${p.name} (tersisa ${p.stock}).` }
    }
    lines.push({ productId: p.id, name: p.name, price: effPrice(p), qty,
      cost: tanpaStok(p) ? modalPerPorsi(p) : (Number(p.cost ?? p.buyPrice) || 0),
      ...(tanpaStok(p) ? { trackStock: false, stockMode: 'tanpa-stok', modalPerPorsi: modalPerPorsi(p) } : {}) })
  }
  const total = lines.reduce((s, l) => s + l.price * l.qty, 0)
  const tx = {
    id: uid('tx'), date: new Date().toISOString(),
    items: lines, sub: total, total, method, customerId,
    hpp: lines.reduce((a, l) => a + (l.cost || 0) * l.qty, 0),
    hppTanpaStok: lines.filter(l => l.trackStock === false).reduce((a, l) => a + (l.cost || 0) * l.qty, 0),
    via: 'api-lokal',
  }
  // Kurangi stok lewat applyStockChanges (bukan langsung): stok tercatat
  // sebagai stock move tipe 'sale' + jejak audit, sama seperti penjualan POS.
  const dbAfterStock = applyStockChanges(db, lines.map(l => ({
    productId: l.productId, qty: -l.qty, type: 'sale', ref: tx.id,
    auditEntity: 'penjualan', auditEntityId: tx.id,
  })))
  // applyStockChanges menulis move lewat setStore (DB segar); gabungkan move
  // terbaru supaya saveDB berikut tidak menimpa dengan snapshot basi.
  saveDB({ ...dbAfterStock, txs: [...(dbAfterStock.txs || []), tx], tk_stock_moves: getStockMoves() })
  return { ok: true, tx }
}

/**
 * Laporan ringkas dari transaksi & pengeluaran nyata.
 * @param {'day'|'week'} [period='day'] periode laporan
 */
export function getReports(period = 'day') {
  const db = loadDB()
  return summarize(db.txs || [], db.expenses || [], period, new Date(), db.tk_pos_returns || [])
}

export const TokoKitaAPI = {
  getProducts,
  getTransactions,
  getCustomers,
  getStock,
  createSale,
  getReports,
}

// Pasang ke window saat modul diimpor pertama kali.
if (typeof window !== 'undefined') {
  window.TokoKitaAPI = TokoKitaAPI
}
