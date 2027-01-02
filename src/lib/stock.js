// Helper stok: dipakai Dashboard, Sheet bel Layout, dan POS agar definisi konsisten.
// menipis = stock <= minStock && stock > 0 ; habis = stock === 0
import { getStore, setStore } from './erpModulesStore.js'
import { uid } from './store.js'
import { logAction } from './audit.js'
import { adjustRacksForDelta, applyRackAlloc, reconcileRacksToStock } from './racks.js'
import { variantsOf, productStock, applyVariantDelta, damagedStockOf, tanpaStok } from './variants.js'
import { applyBranchDelta, branchStockOf, activeBranch } from './branches.js'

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
  return products.filter(p => !tanpaStok(p) && productStock(p) <= p.minStock && productStock(p) > 0)
}
export function getOutOfStock(products = []) {
  return products.filter(p => !tanpaStok(p) && productStock(p) === 0)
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
  'return-damaged': 'Retur rusak/cacat',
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
    ...(move.variantId ? { variantId: move.variantId, variantName: move.variantName || '' } : {}),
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
      return db.employees.find(e => e.id === s.employeeId)?.name || 'Karyawan'
    }
    if (s) return 'Karyawan'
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
 * @param {Array} changes - [{ productId, variantId?, variantName?, qty, type, ref, from, to, lot, user }]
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
  // Produk tanpa stok (cafe buatan sendiri) tidak pernah diubah
  // stoknya oleh jalur mana pun (POS/retur/pembelian/opname/delivery):
  // change untuknya dibuang di sini, tanpa stock move/audit stok.
  const idTanpaStok = new Set((db.products || []).filter(tanpaStok).map(p => String(p.id)))
  if (idTanpaStok.size) changes = changes.filter(c => !idTanpaStok.has(String(c?.productId)))
  const defaultBranch = opts.branchId || activeBranch(db)?.id
  const branchOf = c => c.branchId || defaultBranch
  const products = db.products.map(p => {
    const mine = changes.filter(c => c?.productId === p.id && Number(c.qty))
    if (!mine.length) return p
    const oldStock = productStock(p)
    let cur = { ...p, variants: variantsOf(p) }
    for (const c of mine) {
      const bid = branchOf(c); let qty = Number(c.qty)
      // Retur rusak/cacat: masuk stok rusak terpisah, TIDAK stok jual/rak.
      if (c.condition === 'damaged') {
        if (cur.variants.length) {
          let vs = cur.variants.map(v=>({...v}))
          const i = c.variantId ? vs.findIndex(v=>v.id===c.variantId) : 0
          if (i>=0 && qty>0) { vs[i].damagedStock=(vs[i].damagedStock||0)+qty; vs[i].damagedBranchStock={...(vs[i].damagedBranchStock||{}),[bid]:((vs[i].damagedBranchStock||{})[bid]||0)+qty} }
          cur = { ...cur, variants: vs, damagedStock: vs.reduce((a,v)=>a+(v.damagedStock||0),0) }
        } else if (qty>0) {
          cur = { ...cur, damagedStock:(cur.damagedStock||0)+qty, damagedBranchStock:{...(cur.damagedBranchStock||{}),[bid]:((cur.damagedBranchStock||{})[bid]||0)+qty} }
        }
        continue
      }
      if (cur.variants.length) {
        let vs = cur.variants.map(v=>({...v}))
        if (c.variantId) {
          const i = vs.findIndex(v=>v.id===c.variantId)
          if (i>=0) vs[i] = applyBranchDelta(vs[i], bid, qty).item
        } else if (qty > 0) {
          vs[0] = applyBranchDelta(vs[0], bid, qty).item
        } else {
          let sisa = -qty
          vs = vs.map(v=>{ if(!sisa) return v; const r=applyBranchDelta(v,bid,-sisa); sisa+=r.effective; return r.item })
        }
        cur = { ...cur, variants: vs, stock: vs.reduce((a,v)=>a+v.stock,0) }
      } else {
        cur = applyBranchDelta(cur, bid, qty).item
      }
    }
    const newStock = productStock(cur)
    const allocs = mine.filter(c => c.condition !== 'damaged' && Array.isArray(c.rackAlloc)).flatMap(c => c.rackAlloc)
    const racks = allocs.length
      ? reconcileRacksToStock(applyRackAlloc(p.racks, allocs), newStock)
      : adjustRacksForDelta(p.racks, newStock - oldStock)
    return { ...cur, stock: newStock, racks }
  })
  const nextDb = { ...db, products }
  // Catat move dengan nama produk dari db (sebelum perubahan).
  // Tiap move membawa pelaku (nama + role) dan stok lama → baru, dihitung
  // berurutan per produk supaya transaksi multi-baris yang menyentuh produk
  // yang sama tetap benar.
  const running = {}
  db.products.forEach(p => { running[p.id] = productStock(p); running[`damaged::${p.id}`] = damagedStockOf(p) })
  const who = { user: currentUserName(db), role: currentUserRole(db) }
  recordStockMoves(changes
    .filter(c => c?.productId && Number(c.qty))
    .map(c => {
      const prod = db.products.find(p => p.id === c.productId)
      const isDamaged = c.condition === 'damaged'
      const old = isDamaged ? (running[`damaged::${c.productId}`] ?? 0) : (running[c.productId] ?? 0)
      // Delta efektif varian (clamp per varian) — move mencatat yang
      // benar-benar terjadi, bukan yang diminta.
      const bid = c.branchId || defaultBranch
      const branchAvail = prod ? (variantsOf(prod).length
        ? (c.variantId ? branchStockOf(variantsOf(prod).find(v=>v.id===c.variantId), bid) + (running[`${c.productId}::${c.variantId}`] ?? 0)
           : variantsOf(prod).reduce((a,v)=>a+branchStockOf(v,bid)+(running[`${c.productId}::${v.id}`] ?? 0),0))
        : branchStockOf(prod, bid) + ((running[c.productId] ?? old) - old)) : 0
      const effective = isDamaged ? Math.max(0, Number(c.qty)) : (Number(c.qty) > 0 ? Number(c.qty) : -Math.min(-Number(c.qty), Math.max(0, branchAvail)))
      if (!isDamaged && prod && variantsOf(prod).length) {
        // Lacak delta kumulatif per varian untuk change berikutnya.
        const key = c.variantId ? `${c.productId}::${c.variantId}` : null
        if (key) running[key] = (running[key] ?? 0) + effective
        else {
          // FIFO tanpa variantId: catat ke varian yang benar-benar berubah
          // dengan membandingkan sebelum/sesudah.
          const before = variantsOf(prod).map(v => Math.max(0, v.stock + (running[`${c.productId}::${v.id}`] ?? 0)))
          const after = applyVariantDelta({ ...prod, variants: variantsOf(prod).map((v, i) => ({ ...v, stock: before[i] })) }, null, Number(c.qty)).variants
          after.forEach((v, i) => { running[`${c.productId}::${v.id}`] = v.stock - variantsOf(prod)[i].stock })
        }
      }
      const nw = Math.max(0, old + effective)
      if (isDamaged) running[`damaged::${c.productId}`] = nw; else running[c.productId] = nw
      const variantName = c.variantName || (c.variantId ? variantsOf(prod).find(v => v.id === c.variantId)?.name || '' : '')
      return {
        ...c,
        ...(c.variantId ? { variantId: c.variantId, variantName } : {}),
        productName: prod?.name || c.productName || '', branchId: bid, branchName: db.branches?.find(b=>b.id===bid)?.name || '',
        qty: effective,
        user: c.user || who.user,
        role: c.role || who.role,
        oldStock: old,
        newStock: nw,
      }
    }))
  // Jejak audit (2026-11-29): satu entri per produk (per varian bila
  // change-nya bervarian) dengan stok lama → baru.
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
    const key = `${c.productId}::${c.variantId || ''}::${c.condition || ''}`
    const cur = audited[key] || { qty: 0, first: c }
    cur.qty += Number(c.qty)
    audited[key] = cur
  })
  Object.values(audited).forEach(({ qty, first }) => {
    const product = db.products.find(p => p.id === first.productId)
    const isDamaged = first.condition === 'damaged'
    const oldStock = isDamaged ? damagedStockOf(product) : productStock(product)
    const newProd = products.find(p => p.id === first.productId)
    const newStock = isDamaged ? damagedStockOf(newProd) : (newProd?.stock ?? oldStock)
    const variantName = first.variantName || (first.variantId ? variantsOf(product).find(v => v.id === first.variantId)?.name || '' : '')
    const name = (product?.name || first.productName || first.productId) + (variantName ? ` — ${variantName}` : '')
    const action = first.auditAction || STOCK_AUDIT_ACTION[first.type] || 'sesuaikan'
    const arah = qty > 0 ? 'masuk' : 'keluar'
    const rute = [first.from, first.to].filter(Boolean).join(' → ')
    logAction({
      action,
      entity: first.auditEntity || 'produk',
      entityId: String(first.auditEntityId || first.ref || first.productId),
      detail: `${name}: stok ${isDamaged ? 'rusak ' : ''}${arah} ${Math.abs(qty)} · ${oldStock} → ${newStock}${first.ref ? ` · ref ${first.ref}` : ''}${first.rackNote ? ` · rak ${first.rackNote}` : ''}${rute ? ` · ${rute}` : ''}`,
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
