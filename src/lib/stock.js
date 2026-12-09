// Helper stok: dipakai Dashboard, Sheet bel Layout, dan POS agar definisi konsisten.
// menipis = stock <= minStock && stock > 0 ; habis = stock === 0
import { getStore, setStore } from './erpModulesStore.js'
import { uid } from './store.js'
import { logAction } from './audit.js'
import { adjustRacksForDelta, applyRackAlloc, reconcileRacksToStock } from './racks.js'

// Aksi jejak audit untuk tiap tipe pergerakan stok (dipakai applyStockChanges).
// Satu entri per produk per transaksi, dengan stok lama → baru, supaya tidak
// ada jalan masuk/keluar barang tanpa jejak siapa yang melakukannya.
const STOCK_AUDIT_ACTION = {
  purchase: 'terima',
  sale: 'jual',
  return: 'retur',
  delivery: 'kirim',
  opname: 'opname',
  adjustment: 'sesuaikan',
  production: 'produksi',
  subcontract: 'produksi',
  reservation: 'reservasi',
}

export function getLowStock(products = []) {
  return products.filter(p => p.stock <= p.minStock && p.stock > 0)
}
export function getOutOfStock(products = []) {
  return products.filter(p => p.stock === 0)
}

// ---------------------------------------------------------------------------
// Jejak pergerakan stok (traceability) — key localStorage: tk_stock_moves
// Bentuk move:
//   { id, date, productId, productName, qty, type, ref, from, to, lot, user }
//   qty positif = stok masuk, negatif = stok keluar
//   type: 'sale' | 'purchase' | 'opname' | 'production' | 'return' |
//         'delivery' | 'adjustment'
// ---------------------------------------------------------------------------
export const STOCK_MOVES_KEY = 'tk_stock_moves'

export const MOVE_TYPE_LABELS = {
  sale: 'Penjualan',
  purchase: 'Pembelian',
  opname: 'Opname',
  production: 'Produksi',
  return: 'Retur',
  delivery: 'Pengiriman / Pindah Gudang',
  adjustment: 'Penyesuaian',
  reservation: 'Reservasi Marketplace',
}

export function getStockMoves() {
  return getStore(STOCK_MOVES_KEY, [])
}

/** Catat satu pergerakan stok. Mengembalikan move yang tersimpan. */
export function recordStockMove(move) {
  const m = {
    id: uid('mv'),
    date: move.date || new Date().toISOString(),
    productId: move.productId || '',
    productName: move.productName || '',
    qty: Number(move.qty) || 0,
    type: move.type || 'adjustment',
    ref: move.ref || '',
    from: move.from || '',
    to: move.to || '',
    lot: move.lot || '',
    user: move.user || currentUserName(),
    // Catatan bebas (mis. "Pemakaian komponen MO-001") — dipakai produksi
    // & transfer; sebelumnya field ini dibuang diam-diam.
    note: move.note || '',
    // Pelaku + stok lama → baru (2026-11-29, untuk Log Barang): supaya
    // pergerakan tetap bisa diusut walau jejak audit terpotong (cap 500).
    role: move.role || currentUserRole(),
    oldStock: move.oldStock ?? null,
    newStock: move.newStock ?? null,
  }
  if (!m.qty) return null
  const moves = getStockMoves()
  moves.push(m)
  setStore(STOCK_MOVES_KEY, moves)
  return m
}

/** Catat beberapa pergerakan sekaligus (satu transaksi multi-item). */
export function recordStockMoves(moves = []) {
  return moves.map(recordStockMove).filter(Boolean)
}

/** Nama pengguna aktif untuk kolom `user` pada move (Admin / nama pegawai). */
export function currentUserName(db) {
  try {
    const admin = JSON.parse(localStorage.getItem('tk_admin_session') || 'null')
    if (admin?.role === 'admin') return 'Admin'
    const s = JSON.parse(localStorage.getItem('tk_session') || 'null')
    if (s?.employeeId && db?.employees) {
      return db.employees.find(e => e.id === s.employeeId)?.name || 'Pegawai'
    }
    if (s) return 'Pegawai'
  } catch { /* abaikan */ }
  return 'Admin'
}

function readDbEmployees() {
  try {
    const db = JSON.parse(localStorage.getItem('toko_kita_db_v1'))
    return Array.isArray(db?.employees) ? db.employees : []
  } catch { return [] }
}

/** Peran pengguna aktif untuk kolom `role` pada move (admin / role pegawai). */
export function currentUserRole(db) {
  try {
    const admin = JSON.parse(localStorage.getItem('tk_admin_session') || 'null')
    if (admin?.role === 'admin') return 'admin'
    const s = JSON.parse(localStorage.getItem('tk_session') || 'null')
    if (s?.employeeId) {
      const emps = db?.employees || readDbEmployees()
      const emp = emps.find(e => e.id === s.employeeId)
      if (emp?.role) return String(emp.role)
      return 'pegawai'
    }
  } catch { /* abaikan */ }
  return 'sistem'
}

/**
 * Terapkan perubahan stok ke produk di `db` SEKALIGUS mencatat stock move.
 * Dipakai semua halaman yang mengubah stok (POS, Pembelian, Produksi, Opname,
 * retur, delivery) agar jejak selalu tercatat.
 *
 * @param {object} db - database hasil loadDB()
 * @param {Array} changes - [{ productId, qty, type, ref, from, to, lot, user }]
 *   qty positif = masuk, negatif = keluar. Bila satu change menyertakan
 *   `rackAlloc: [{ name, qty }]` (bertanda, negatif = keluar), rak
 *   dikurangi/ditambah mengikuti alokasi itu dulu (dipakai POS saat kasir
 *   memilih rak asal barang, dan retur yang kembali ke rak asal);
 *   selisih yang tidak tercakup alokasi (komponen paket, drift data)
 *   ditutup dengan reconcile ke stok baru. `rackNote` (teks, mis.
 *   "Rak B: 2, Rak A: 1") ikut tercatat di move + jejak audit.
 * @param {object} [opts] - { audit: false } mematikan entri jejak audit
 *   per produk. Dipakai pemanggil yang SUDAH menulis entri ringkasan
 *   transaksinya sendiri (checkout POS: 1 entri 'jual' ringkasan per
 *   transaksi) supaya 1 transaksi tidak jadi N+1 entri audit. Default
 *   audit tetap menyala untuk semua pemanggil lain. Move stok
 *   (tk_stock_moves, stok lama → baru per produk) SELALU tercatat,
 *   apa pun nilai opts.audit — yang dimatikan hanya duplikat auditnya.
 * @returns {object} db baru (produk sudah berubah stoknya, move sudah tersimpan)
 */
export function applyStockChanges(db, changes = [], opts = {}) {
  const byId = {}
  changes.forEach(c => {
    if (!c?.productId || !Number(c.qty)) return
    byId[c.productId] = (byId[c.productId] || 0) + Number(c.qty)
  })
  const products = db.products.map(p => {
    const d = byId[p.id]
    if (!d) return p
    // Stok per rak (2026-11-30): rak ikut berubah dengan delta EFEKTIF
    // (setelah clamp stok di 0) supaya sum(racks) == stock tetap terjaga
    // walau yang diminta keluar melebihi stok. Keluar = FIFO dari rak
    // pertama yang berisi; masuk = ke rak pertama. Semua jalur yang
    // mengubah stok (POS, pembelian, produksi, retur, kirim) lewat sini.
    const oldStock = Number(p.stock) || 0
    const newStock = Math.max(0, oldStock + d)
    // Alokasi rak eksplisit (POS: kasir memilih rak; retur: kembali ke rak
    // asal) dipakai dulu; selisih yang tidak tercakup alokasi (komponen
    // paket yang ikut berkurang, drift data) ditutup dengan reconcile ke
    // stok baru — hanya selisihnya yang menyesuaikan rak pertama.
    const allocs = changes
      .filter(c => c?.productId === p.id && Array.isArray(c.rackAlloc))
      .flatMap(c => c.rackAlloc)
    const racks = allocs.length
      ? reconcileRacksToStock(applyRackAlloc(p.racks, allocs), newStock)
      : adjustRacksForDelta(p.racks, newStock - oldStock)
    return { ...p, stock: newStock, racks }
  })
  const nextDb = { ...db, products }
  // Catat move dengan nama produk dari db (sebelum perubahan).
  // Tiap move membawa pelaku (nama + role) dan stok lama → baru, dihitung
  // berurutan per produk supaya transaksi multi-baris yang menyentuh produk
  // yang sama tetap benar.
  const running = {}
  db.products.forEach(p => { running[p.id] = Number(p.stock) || 0 })
  const who = { user: currentUserName(db), role: currentUserRole(db) }
  recordStockMoves(changes
    .filter(c => c?.productId && Number(c.qty))
    .map(c => {
      const old = running[c.productId] ?? 0
      const nw = Math.max(0, old + Number(c.qty))
      running[c.productId] = nw
      return {
        ...c,
        productName: db.products.find(p => p.id === c.productId)?.name || c.productName || '',
        user: c.user || who.user,
        role: c.role || who.role,
        oldStock: old,
        newStock: nw,
      }
    }))
  // Jejak audit (2026-11-29): satu entri per produk dengan stok lama → baru.
  // Dijumlah per produk dulu supaya satu transaksi multi-baris yang menyentuh
  // produk yang sama tidak menulis entri ganda dengan angka yang sama.
  // logAction tidak pernah melempar (try/catch di dalam) — pencatatan gagal
  // tidak boleh menggagalkan perubahan stok.
  // DEDUP 2026-11-29 (Temuan 6): bila opts.audit === false, lewati blok ini
  // sepenuhnya — pemanggil (checkout POS) sudah menulis 1 entri ringkasan
  // 'jual' per transaksi, dan rincian per produk tetap ada di tk_stock_moves
  // (Log Barang) di atas. Pemanggil lain tanpa opts tetap seperti semula.
  if (opts?.audit === false) return nextDb
  const audited = {}
  changes.forEach(c => {
    if (!c?.productId || !Number(c.qty)) return
    const cur = audited[c.productId] || { qty: 0, first: c }
    cur.qty += Number(c.qty)
    audited[c.productId] = cur
  })
  Object.entries(audited).forEach(([productId, { qty, first }]) => {
    const product = db.products.find(p => p.id === productId)
    const oldStock = Number(product?.stock) || 0
    const newStock = Math.max(0, oldStock + qty)
    const name = product?.name || first.productName || productId
    const action = first.auditAction || STOCK_AUDIT_ACTION[first.type] || 'sesuaikan'
    const arah = qty > 0 ? 'masuk' : 'keluar'
    const rute = [first.from, first.to].filter(Boolean).join(' → ')
    logAction({
      action,
      entity: first.auditEntity || 'produk',
      entityId: String(first.auditEntityId || first.ref || productId),
      detail: `${name}: stok ${arah} ${Math.abs(qty)} · ${oldStock} → ${newStock}${first.ref ? ` · ref ${first.ref}` : ''}${first.rackNote ? ` · rak ${first.rackNote}` : ''}${rute ? ` · ${rute}` : ''}`,
      before: { produk: name, stok: oldStock },
      after: { produk: name, stok: newStock },
    })
  })
  return nextDb
}

/**
 * Penyesuaian stok satu produk (koreksi manual / opname).
 * Tanda tangan dipertahankan sederhana agar halaman lama mudah bermigrasi.
 */
export function adjustStock(db, productId, qtyDelta, meta = {}) {
  return applyStockChanges(db, [{ productId, qty: qtyDelta, type: meta.type || 'adjustment', ...meta }])
}
