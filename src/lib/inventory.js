// Inventori lanjutan: gudang & lokasi, lot/serial/kedaluwarsa, valuasi stok
// (AVCO & FIFO), aturan reorder + saran reorder.
// Semua data rincian tinggal di key localStorage sendiri (via getStore/setStore).
// Stok produk di DB utama (toko_kita_db_v1) tetap sumber kebenaran jumlah;
// gudang/lokasi/lot adalah rincian di atasnya.
import { getStore, setStore } from './erpModulesStore.js'
import { variantsOf, productStock, tanpaStok } from './variants.js'
import { uid } from './store.js'
import { recordStockMove, currentUserName } from './stock.js'
import { logAction } from './audit.js'

export const WAREHOUSES_KEY = 'tk_warehouses'
export const LOCATIONS_KEY = 'tk_locations'
export const LOTS_KEY = 'tk_lots'
export const REORDER_RULES_KEY = 'tk_reorder_rules'
export const REORDER_SUGGESTIONS_KEY = 'tk_reorder_suggestions'

export const EXPIRY_WARNING_DAYS = 30

// ---------------------------------------------------------------------------
// Gudang & lokasi
// ---------------------------------------------------------------------------
/** Gudang default dibuat otomatis saat belum ada gudang sama sekali. */
export function ensureDefaultWarehouse() {
  const list = getStore(WAREHOUSES_KEY, [])
  if (list.length) return list
  const def = [{ id: 'wh-utama', name: 'Gudang Utama', code: 'GUD-UTAMA', address: '', active: true }]
  setStore(WAREHOUSES_KEY, def)
  return def
}

export function getWarehouses() {
  return ensureDefaultWarehouse()
}

export function saveWarehouses(list) {
  setStore(WAREHOUSES_KEY, list)
}

export function addWarehouse({ name, code, address }) {
  const list = getWarehouses()
  const wh = { id: uid('wh'), name: (name || '').trim(), code: (code || '').trim(), address: (address || '').trim(), active: true }
  if (!wh.name) return null
  setStore(WAREHOUSES_KEY, [...list, wh])
  logAction({
    action: 'buat', entity: 'gudang', entityId: wh.id,
    detail: `Gudang "${wh.name}" ditambah${wh.code ? ` (${wh.code})` : ''}`,
    before: null, after: { name: wh.name, kode: wh.code || '—', alamat: wh.address || '—' },
  })
  return wh
}

export function updateWarehouse(id, patch) {
  const before = getWarehouses().find(w => w.id === id)
  const list = getWarehouses().map(w => (w.id === id ? { ...w, ...patch } : w))
  setStore(WAREHOUSES_KEY, list)
  const after = list.find(w => w.id === id)
  if (before && after) {
    logAction({
      action: 'ubah', entity: 'gudang', entityId: id,
      detail: `Gudang "${after.name}" diubah`,
      before: { name: before.name, kode: before.code || '—', alamat: before.address || '—', aktif: !!before.active },
      after: { name: after.name, kode: after.code || '—', alamat: after.address || '—', aktif: !!after.active },
    })
  }
  return after
}

export function deleteWarehouse(id) {
  const list = getWarehouses()
  if (list.length <= 1) return { ok: false, reason: 'Gudang terakhir tidak bisa dihapus.' }
  const usedByLots = getLots().some(l => l.warehouseId === id && l.qty > 0)
  if (usedByLots) return { ok: false, reason: 'Gudang masih berisi stok lot. Pindahkan dulu stoknya.' }
  const before = list.find(w => w.id === id)
  setStore(WAREHOUSES_KEY, list.filter(w => w.id !== id))
  setStore(LOCATIONS_KEY, getLocations().filter(l => l.warehouseId !== id))
  if (before) {
    logAction({
      action: 'hapus', entity: 'gudang', entityId: id,
      detail: `Gudang "${before.name}" dihapus`,
      before: { name: before.name, kode: before.code || '—' }, after: null,
    })
  }
  return { ok: true }
}

export function getWarehouseName(id) {
  return getWarehouses().find(w => w.id === id)?.name || ''
}

export function getLocations(warehouseId) {
  const all = getStore(LOCATIONS_KEY, [])
  return warehouseId ? all.filter(l => l.warehouseId === warehouseId) : all
}

export function addLocation({ warehouseId, name, code }) {
  const loc = { id: uid('loc'), warehouseId, name: (name || '').trim(), code: (code || '').trim() }
  if (!loc.name || !loc.warehouseId) return null
  setStore(LOCATIONS_KEY, [...getLocations(), loc])
  logAction({
    action: 'buat', entity: 'lokasi', entityId: loc.id,
    detail: `Lokasi "${loc.name}" ditambah di ${getWarehouseName(warehouseId) || 'gudang'}`,
    before: null, after: { name: loc.name, kode: loc.code || '—', gudang: getWarehouseName(warehouseId) || '—' },
  })
  return loc
}

export function deleteLocation(id) {
  const usedByLots = getLots().some(l => l.locationId === id && l.qty > 0)
  if (usedByLots) return { ok: false, reason: 'Lokasi masih berisi stok lot. Pindahkan dulu stoknya.' }
  const before = getLocations().find(l => l.id === id)
  setStore(LOCATIONS_KEY, getLocations().filter(l => l.id !== id))
  if (before) {
    logAction({
      action: 'hapus', entity: 'lokasi', entityId: id,
      detail: `Lokasi "${before.name}" dihapus`,
      before: { name: before.name, gudang: getWarehouseName(before.warehouseId) || '—' }, after: null,
    })
  }
  return { ok: true }
}

export function getLocationName(id) {
  return getLocations().find(l => l.id === id)?.name || ''
}

// ---------------------------------------------------------------------------
// Lot / serial / kedaluwarsa
// ---------------------------------------------------------------------------
export function getLots(productId) {
  const all = getStore(LOTS_KEY, [])
  return productId ? all.filter(l => l.productId === productId) : all
}

export function addLot({ productId, lotNumber, serialNumber, qty, expiryDate, warehouseId, locationId }, opts = {}) {
  const lot = {
    id: uid('lot'),
    productId,
    lotNumber: (lotNumber || '').trim(),
    serialNumber: (serialNumber || '').trim(),
    qty: Math.max(0, Number(qty) || 0),
    expiryDate: expiryDate || '',
    warehouseId: warehouseId || '',
    locationId: locationId || '',
    createdAt: new Date().toISOString(),
  }
  if (!lot.productId || !lot.lotNumber) return null
  setStore(LOTS_KEY, [...getLots(), lot])
  // silent: dipakai transferStock — pindahnya sudah dicatat satu entri
  // 'transfer' sendiri, jadi jangan dobel dengan entri lot per lot.
  if (!opts.silent) {
    logAction({
      action: 'buat', entity: 'lot', entityId: lot.id,
      detail: `Lot ${lot.lotNumber} ditambah · ${lot.qty} unit di ${getWarehouseName(lot.warehouseId) || 'gudang'}`,
      before: null, after: { lot: lot.lotNumber, qty: lot.qty, gudang: getWarehouseName(lot.warehouseId) || '—', kedaluwarsa: lot.expiryDate || '—' },
    })
  }
  return lot
}

export function updateLot(id, patch, opts = {}) {
  const before = getLots().find(l => l.id === id)
  const list = getLots().map(l => (l.id === id ? { ...l, ...patch } : l))
  setStore(LOTS_KEY, list)
  const after = list.find(l => l.id === id)
  if (before && after && !opts.silent) {
    logAction({
      action: 'ubah', entity: 'lot', entityId: id,
      detail: `Lot ${after.lotNumber} diubah${Number(before.qty) !== Number(after.qty) ? ` · qty ${before.qty} → ${after.qty}` : ''}`,
      before: { lot: before.lotNumber, qty: before.qty, gudang: getWarehouseName(before.warehouseId) || '—', kedaluwarsa: before.expiryDate || '—' },
      after: { lot: after.lotNumber, qty: after.qty, gudang: getWarehouseName(after.warehouseId) || '—', kedaluwarsa: after.expiryDate || '—' },
    })
  }
  return after
}

export function deleteLot(id) {
  const before = getLots().find(l => l.id === id)
  setStore(LOTS_KEY, getLots().filter(l => l.id !== id))
  if (before) {
    logAction({
      action: 'hapus', entity: 'lot', entityId: id,
      detail: `Lot ${before.lotNumber} dihapus (${before.qty} unit)`,
      before: { lot: before.lotNumber, qty: before.qty, gudang: getWarehouseName(before.warehouseId) || '—' }, after: null,
    })
  }
}

/** Jumlah stok produk yang tercatat di lot, per gudang. */
export function getStockByWarehouse(productId) {
  const out = {}
  getLots(productId).forEach(l => {
    const w = l.warehouseId || ''
    out[w] = (out[w] || 0) + (Number(l.qty) || 0)
  })
  return out
}

/** Total qty lot per produk (semua gudang). */
export function getLotTotalQty(productId) {
  return getLots(productId).reduce((s, l) => s + (Number(l.qty) || 0), 0)
}

/**
 * Rekonsiliasi: bandingkan stok produk (DB utama) dengan total lot.
 * Mengembalikan selisih bila tidak cocok — jangan ditutup-tutupi.
 */
export function reconcileStock(db) {
  return (db.products || []).map(p => {
    const lotQty = getLotTotalQty(p.id)
    const perWarehouse = getStockByWarehouse(p.id)
    return {
      productId: p.id,
      productName: p.name,
      systemStock: p.stock || 0,
      lotStock: lotQty,
      perWarehouse,
      diff: (p.stock || 0) - lotQty,
      hasLots: getLots(p.id).length > 0,
    }
  })
}

/** Lot yang kedaluwarsanya sudah lewat atau mendekati (default 30 hari). */
export function getExpiringLots(days = EXPIRY_WARNING_DAYS) {
  const now = new Date()
  now.setHours(0, 0, 0, 0)
  const limit = new Date(now)
  limit.setDate(limit.getDate() + days)
  return getLots()
    .filter(l => l.expiryDate && Number(l.qty) > 0)
    .map(l => {
      const exp = new Date(l.expiryDate)
      const daysLeft = Math.ceil((exp - now) / 86400000)
      return { ...l, daysLeft, expired: daysLeft < 0, nearExpiry: daysLeft >= 0 && daysLeft <= days }
    })
    .filter(l => l.expired || l.nearExpiry)
    .sort((a, b) => a.daysLeft - b.daysLeft)
}

/**
 * FEFO — pilih lot untuk dikeluarkan, yang paling dekat kedaluwarsa dulu.
 * Lot tanpa tanggal kedaluwarsa dianggap paling akhir.
 * Mengembalikan [{ lot, qty }] sebanyak `qty` (atau kurang bila stok lot tidak cukup).
 */
export function pickFefoLots(productId, qty, warehouseId) {
  let remaining = Number(qty) || 0
  const lots = getLots(productId)
    .filter(l => Number(l.qty) > 0 && (!warehouseId || l.warehouseId === warehouseId))
    .sort((a, b) => {
      const ea = a.expiryDate ? new Date(a.expiryDate) : new Date('9999-12-31')
      const eb = b.expiryDate ? new Date(b.expiryDate) : new Date('9999-12-31')
      return ea - eb
    })
  const picked = []
  for (const lot of lots) {
    if (remaining <= 0) break
    const take = Math.min(Number(lot.qty), remaining)
    picked.push({ lot, qty: take })
    remaining -= take
  }
  return { picked, shortfall: remaining }
}

/** Kurangi qty lot sesuai alokasi FEFO (dipakai saat penjualan/pengiriman). */
export function consumeLots(picked) {
  picked.forEach(({ lot, qty }) => {
    updateLot(lot.id, { qty: Math.max(0, Number(lot.qty) - Number(qty)) })
  })
}

// ---------------------------------------------------------------------------
// Valuasi stok: AVCO & FIFO
// ---------------------------------------------------------------------------
/** Riwayat pembelian satu produk dari db.purchases: [{ qty, cost }] terurut tanggal. */
export function getPurchaseHistory(productId, db) {
  const rows = []
  // Lipatan retensi 3 bulan: riwayat pembelian terprune dilipat ke
  // tk_retensi_saldo.produkBiaya — satu baris sintetis tertua
  // membuat AVCO persis sama seperti sebelum prune (FIFO menjadi
  // pendekatan satu lapisan harga rata-rata, dinyatakan di README).
  const lipatan = db?.tk_retensi_saldo?.produkBiaya?.[productId]
  if (lipatan && Number(lipatan.qty) > 0 && Number(lipatan.totalBiaya) > 0)
    rows.push({ date: '', qty: Number(lipatan.qty), cost: Number(lipatan.totalBiaya) / Number(lipatan.qty) })
  ;(db?.purchases || []).forEach(po => {
    ;(po.items || []).forEach(it => {
      if (it.productId === productId && Number(it.qty) > 0 && Number(it.cost) > 0) {
        rows.push({ date: po.date || '', qty: Number(it.qty), cost: Number(it.cost) })
      }
    })
  })
  rows.sort((a, b) => String(a.date).localeCompare(String(b.date)))
  return rows
}

/**
 * AVCO — harga rata-rata tertimbang dari riwayat pembelian.
 * Dipakai pekerja POS untuk HPP. Fallback ke harga beli produk bila belum
 * ada riwayat pembelian.
 */
export function getAverageCost(productId, db) {
  const product = db?.products?.find(p => p.id === productId)
  const fallback = Number(product?.buyPrice ?? product?.cost ?? 0) || 0
  const hist = getPurchaseHistory(productId, db)
  if (!hist.length) return fallback
  const totalQty = hist.reduce((s, h) => s + h.qty, 0)
  const totalCost = hist.reduce((s, h) => s + h.qty * h.cost, 0)
  return totalQty > 0 ? totalCost / totalQty : fallback
}

/**
 * FIFO — biaya untuk mengeluarkan `qty` unit berikutnya, dihitung dari
 * pembelian tertua dulu. Fallback ke AVCO bila riwayat tidak mencukupi.
 */
export function getFifoCost(productId, qty, db) {
  const hist = getPurchaseHistory(productId, db)
  let remaining = Number(qty) || 0
  let cost = 0
  let taken = 0
  for (const h of hist) {
    if (remaining <= 0) break
    const take = Math.min(h.qty, remaining)
    cost += take * h.cost
    taken += take
    remaining -= take
  }
  if (remaining > 0) {
    const avco = getAverageCost(productId, db)
    cost += remaining * avco
    taken += remaining
  }
  return taken > 0 ? cost / taken : getAverageCost(productId, db)
}

/** Nilai persediaan satu produk (stok × AVCO). */
export function getProductStockValue(productId, db) {
  const product = db?.products?.find(p => p.id === productId)
  if (!product) return 0
  const avco = getAverageCost(productId, db)
  const vs = variantsOf(product)
  // Varian ber-harga-beli sendiri dinilai dari harga beli variannya;
  // varian tanpa harga beli memakai AVCO produk seperti sebelumnya.
  if (vs.length) return vs.reduce((sum, v) => sum + v.stock * (Number(v.buyPrice) > 0 ? Number(v.buyPrice) : avco), 0)
  return productStock(product) * avco
}

/** Total nilai persediaan semua produk (stok × AVCO). */
export function getStockValue(db) {
  return (db?.products || []).reduce((s, p) => s + getProductStockValue(p.id, db), 0)
}

// ---------------------------------------------------------------------------
// Aturan reorder & saran reorder
// ---------------------------------------------------------------------------
export function getReorderRules() {
  return getStore(REORDER_RULES_KEY, [])
}

export function saveReorderRule({ productId, minQty, reorderQty, supplierId }) {
  const rules = getReorderRules()
  const existing = rules.find(r => r.productId === productId)
  const rule = {
    id: existing?.id || uid('rr'),
    productId,
    minQty: Math.max(0, Number(minQty) || 0),
    reorderQty: Math.max(1, Number(reorderQty) || 1),
    supplierId: supplierId || '',
  }
  const next = existing ? rules.map(r => (r.productId === productId ? rule : r)) : [...rules, rule]
  setStore(REORDER_RULES_KEY, next)
  return rule
}

export function deleteReorderRule(productId) {
  setStore(REORDER_RULES_KEY, getReorderRules().filter(r => r.productId !== productId))
}

export function getReorderSuggestions() {
  return getStore(REORDER_SUGGESTIONS_KEY, [])
}

/**
 * Buat/perbarui saran reorder otomatis: produk yang stoknya <= minQty
 * (dari aturan reorder; bila produk belum punya aturan, pakai minStock
 * produk sebagai batas). Saran yang stoknya sudah pulih dihapus.
 * Dibaca pekerja Pembelian untuk membuat RFQ.
 */
export function refreshReorderSuggestions(db) {
  const rules = getReorderRules()
  const ruleByProduct = {}
  rules.forEach(r => { ruleByProduct[r.productId] = r })
  const suggestions = []
  ;(db?.products || []).forEach(p => {
    if (tanpaStok(p)) return // cafe tanpa stok tidak pernah reorder/menipis
    const rule = ruleByProduct[p.id]
    const minQty = rule ? rule.minQty : (Number(p.minStock) || 0)
    const stock = Number(p.stock) || 0
    if (stock > minQty) return
    const supplierId = rule?.supplierId || ''
    const supplierName = db?.suppliers?.find(s => s.id === supplierId)?.name || ''
    suggestions.push({
      id: 'rs-' + p.id,
      productId: p.id,
      productName: p.name,
      currentStock: stock,
      minQty,
      suggestedQty: rule ? rule.reorderQty : Math.max(1, minQty - stock + 1),
      supplierId,
      supplierName,
      date: new Date().toISOString().split('T')[0],
      status: 'baru',
    })
  })
  setStore(REORDER_SUGGESTIONS_KEY, suggestions)
  return suggestions
}

/** Produk yang stoknya menipis menurut aturan reorder (untuk peringatan di UI). */
export function getLowStockByRules(db) {
  refreshReorderSuggestions(db)
  return getReorderSuggestions()
}

// ---------------------------------------------------------------------------
// Pindah stok antar gudang / lokasi
// ---------------------------------------------------------------------------
/**
 * Pindah stok antar gudang/lokasi. Mengurangi lot sumber (FEFO) dan menambah
 * lot tujuan (lot yang sama bila nomor lot cocok, atau lot baru "PINDAHAN").
 * Menulis 2 stock move tipe 'delivery' (keluar sumber, masuk tujuan).
 * Stok total produk di DB utama TIDAK berubah (hanya lokasi yang pindah).
 * Mengembalikan { ok, message }.
 */
export function transferStock({ productId, productName, qty, fromWarehouseId, fromLocationId, toWarehouseId, toLocationId, user, ref }) {
  const n = Number(qty) || 0
  if (!productId || n <= 0) return { ok: false, message: 'Jumlah pindah harus lebih dari 0.' }
  if (fromWarehouseId === toWarehouseId && (fromLocationId || '') === (toLocationId || '')) {
    return { ok: false, message: 'Gudang/lokasi asal dan tujuan sama.' }
  }
  const { picked, shortfall } = pickFefoLots(productId, n, fromWarehouseId)
  if (shortfall > 0) return { ok: false, message: `Stok lot di gudang asal kurang ${shortfall} unit.` }
  const fromName = getWarehouseName(fromWarehouseId) || 'Gudang asal'
  const toName = getWarehouseName(toWarehouseId) || 'Gudang tujuan'
  const fromLoc = getLocationName(fromLocationId)
  const toLoc = getLocationName(toLocationId)
  const refText = ref || `Pindah ${fromName} → ${toName}`
  const who = user || currentUserName()
  const name = productName || productId

  // Kurangi lot sumber (FEFO), tambah lot tujuan dengan nomor lot yang sama.
  picked.forEach(({ lot, qty: take }) => {
    updateLot(lot.id, { qty: Math.max(0, Number(lot.qty) - take) }, { silent: true })
    const dest = getLots(productId).find(
      l => l.lotNumber === lot.lotNumber && l.warehouseId === toWarehouseId && (l.locationId || '') === (toLocationId || '')
    )
    if (dest) {
      updateLot(dest.id, { qty: Number(dest.qty) + take }, { silent: true })
    } else {
      addLot({
        productId,
        lotNumber: lot.lotNumber,
        serialNumber: lot.serialNumber,
        qty: take,
        expiryDate: lot.expiryDate,
        warehouseId: toWarehouseId,
        locationId: toLocationId || '',
      }, { silent: true })
    }
    recordStockMove({
      productId, qty: -take, type: 'delivery', ref: refText,
      from: fromLoc ? `${fromName} / ${fromLoc}` : fromName,
      to: toLoc ? `${toName} / ${toLoc}` : toName,
      lot: lot.lotNumber, user: who,
    })
    recordStockMove({
      productId, qty: take, type: 'delivery', ref: refText,
      from: fromLoc ? `${fromName} / ${fromLoc}` : fromName,
      to: toLoc ? `${toName} / ${toLoc}` : toName,
      lot: lot.lotNumber, user: who,
    })
    // Jejak audit (2026-11-29): satu entri per lot yang dipindah — total stok
    // produk TIDAK berubah, yang berubah hanya gudang/lokasinya.
    logAction({
      action: 'transfer', entity: 'produk', entityId: productId,
      detail: `Pindah ${take} × ${name} (lot ${lot.lotNumber}) dari ${fromLoc ? `${fromName} / ${fromLoc}` : fromName} ke ${toLoc ? `${toName} / ${toLoc}` : toName} · total stok produk tidak berubah`,
      before: { produk: name, gudang: fromLoc ? `${fromName} / ${fromLoc}` : fromName, stokLot: Number(lot.qty) || 0 },
      after: { produk: name, gudang: toLoc ? `${toName} / ${toLoc}` : toName, stokLot: take },
    })
  })
  return { ok: true, message: `Berhasil memindahkan ${n} unit ke ${toName}.` }
}
