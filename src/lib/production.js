// Logika produksi (Manufacturing) Toko Kita — domain Produksi.
// Penyimpanan: key localStorage via getStore/setStore (erpModulesStore.js),
// kecuali stok & katalog produk yang tinggal di DB utama (store.js).
// Pergerakan stok memakai fungsi bersama di stock.js (applyStockChanges /
// recordStockMove): stok berubah SEKALIGUS tercatat (move + jejak audit,
// dengan oldStock/newStock dan note). Versi lokal yang dulu ada di file ini
// (tanpa clamp, hanya perubahan pertama per produk, tanpa old/new stock,
// note dibuang) sudah dihapus 2026-11-29.

import { getStore, setStore } from './erpModulesStore.js'
import { loadDB, saveDB, uid } from './store.js'
import { logAction } from './audit.js'
import {
  applyStockChanges as applySharedStockChanges,
  recordStockMove as recordSharedStockMove,
  getStockMoves as getSharedStockMoves,
} from './stock.js'
import { nextNumber } from './crm.js'
import { tanpaStok, modalPerPorsi } from './variants.js'

export const KEY_BOMS = 'tk_boms'
export const KEY_MOS = 'tk_mos'
export const KEY_WORK_ORDERS = 'tk_work_orders'
export const KEY_WORK_CENTERS = 'tk_work_centers'
export const KEY_JOURNAL = 'tk_journal'
export const KEY_STOCK_MOVES = 'tk_stock_moves'

// Kode akun standar yang dipakai jurnal produksi
export const ACC = {
  PERSEDIAAN: '1300', // Persediaan
  HPP: '5100',        // HPP
  BEBAN_OPS: '5200',  // Beban Operasional
}
export const ACC_NAMES = {
  '1300': 'Persediaan',
  '5100': 'HPP',
  '5200': 'Beban Operasional',
}

export const MO_STATUS = ['Draft', 'Dikonfirmasi', 'Berjalan', 'Selesai', 'Dibatalkan']
export const WO_STATUS = ['Menunggu', 'Berjalan', 'Selesai', 'Dibatalkan']

const today = () => new Date().toISOString().slice(0, 10)
const nowIso = () => new Date().toISOString()

// ---------------------------------------------------------------------------
// Harga beli / AVCO — dihitung dari riwayat pembelian nyata (db.purchases).
// Produk TIDAK punya field harga beli di DB utama, jadi AVCO = rata-rata
// tertimbang biaya semua baris pembelian produk itu. Tanpa riwayat beli,
// hasilnya 0 dan penanda hasCost = false (ditampilkan sebagai "—").
// ---------------------------------------------------------------------------
export function getAvco(db, productId) {
  let qty = 0, val = 0, lastCost = 0, lastDate = ''
  // Lipatan retensi 3 bulan (tk_retensi_saldo.produkBiaya): AVCO
  // tetap persis sesudah riwayat pembelian lama terprune.
  const lipatan = db.tk_retensi_saldo?.produkBiaya?.[productId]
  if (lipatan && Number(lipatan.qty) > 0) {
    qty += Number(lipatan.qty)
    val += Number(lipatan.totalBiaya) || 0
  }
  for (const po of db.purchases || []) {
    for (const it of po.items || []) {
      if (it.productId !== productId || !it.qty) continue
      qty += +it.qty
      val += (+it.qty) * (+it.cost || 0)
      if ((po.date || '') >= lastDate) { lastDate = po.date || ''; lastCost = +it.cost || 0 }
    }
  }
  return { avco: qty > 0 ? val / qty : 0, lastCost, hasCost: qty > 0 }
}

// Biaya satuan satu komponen: kalau produk itu sendiri punya BoM aktif,
// pakai biaya BoM-nya (multi-level); kalau tidak, pakai AVCO.
export function componentUnitCost(db, productId, visited = new Set()) {
  const prod = (db.products || []).find(p => p.id === productId)
  if (prod && tanpaStok(prod)) return { cost: modalPerPorsi(prod), fromBom: null, hasCost: modalPerPorsi(prod) > 0 }
  const bom = getActiveBomForProduct(productId)
  if (bom && !visited.has(bom.id)) {
    visited.add(bom.id)
    return { cost: bomCostPerUnit(db, bom, visited), fromBom: bom.id, hasCost: true }
  }
  const a = getAvco(db, productId)
  return { cost: a.avco, fromBom: null, hasCost: a.hasCost }
}

export const productName = (db, id) => db.products.find(p => p.id === id)?.name || 'Produk terhapus'
export const productPrice = (db, id) => db.products.find(p => p.id === id)?.price || 0

// ---------------------------------------------------------------------------
// Bill of Materials (tk_boms)
// Bentuk: { id, productId, name, version, active, lines:[{productId, qty}],
//           createdAt, updatedAt }
// productId 'bundle:<id-paket>' = BoM milik paket dari halaman Bundles.
// ---------------------------------------------------------------------------
export const getBoms = () => getStore(KEY_BOMS, [])
export const saveBoms = boms => setStore(KEY_BOMS, boms)
export const getActiveBomForProduct = productId =>
  getBoms().find(b => b.productId === productId && b.active)
export const getBom = id => getBoms().find(b => b.id === id)

export function bomCostPerUnit(db, bom, visited = new Set()) {
  if (!bom) return 0
  return (bom.lines || []).reduce((s, l) => {
    const c = componentUnitCost(db, l.productId, new Set(visited))
    return s + (+l.qty || 0) * c.cost
  }, 0)
}

// Buat BoM baru (versi 1, atau lanjut dari versi aktif produk yang sama).
export function createBom({ productId, name, lines }) {
  const boms = getBoms()
  const prev = boms.filter(b => b.productId === productId)
  const version = prev.length ? Math.max(...prev.map(b => b.version || 1)) + 1 : 1
  const bom = {
    id: uid('bom'), productId, name: name || productName(loadDB(), productId),
    version, active: true,
    lines: (lines || []).filter(l => l.productId && +l.qty > 0)
      .map(l => ({ productId: l.productId, qty: +l.qty })),
    createdAt: nowIso(), updatedAt: nowIso(),
  }
  setStore(KEY_BOMS, [...boms.map(b =>
    b.productId === productId ? { ...b, active: false } : b), bom])
  return bom
}

// Ubah BoM = buat versi baru, versi lama dinonaktifkan (riwayat tersimpan).
export function reviseBom(bomId, lines) {
  const bom = getBom(bomId)
  if (!bom) return null
  return createBom({ productId: bom.productId, name: bom.name, lines })
}

// Sinkron BoM milik paket (Bundles.jsx): satu BoM aktif per paket.
export function syncBundleBom(bundle) {
  const boms = getBoms()
  const productId = `bundle:${bundle.id}`
  const prev = boms.filter(b => b.productId === productId)
  const version = prev.length ? Math.max(...prev.map(b => b.version || 1)) + 1 : 1
  const bom = {
    id: uid('bom'), productId, name: bundle.name, version, active: true,
    lines: (bundle.items || []).map(i => ({ productId: i.productId, qty: +i.qty })),
    createdAt: nowIso(), updatedAt: nowIso(),
  }
  setStore(KEY_BOMS, [...boms.map(b =>
    b.productId === productId ? { ...b, active: false } : b), bom])
  return bom
}

// Biaya komponen satu paket (untuk tampilan di Bundles.jsx).
export function bundleComponentCost(db, bundle) {
  const lines = (bundle.items || []).map(i => {
    const c = componentUnitCost(db, i.productId)
    return { ...i, unitCost: c.cost, hasCost: c.hasCost, lineCost: (+i.qty || 0) * c.cost }
  })
  return {
    lines,
    total: lines.reduce((s, l) => s + l.lineCost, 0),
    allKnown: lines.every(l => l.hasCost),
  }
}

// ---------------------------------------------------------------------------
// Work Center (tk_work_centers)
// Bentuk: { id, name, capacity, hourlyRate, notes }
// capacity = jumlah mesin / orang yang bisa jalan bersamaan.
// ---------------------------------------------------------------------------
export const getWorkCenters = () => getStore(KEY_WORK_CENTERS, [])
export function createWorkCenter({ name, capacity, hourlyRate, notes }) {
  const list = getWorkCenters()
  const wc = {
    id: uid('wc'), name, capacity: +capacity || 1,
    hourlyRate: +hourlyRate || 0, notes: notes || '', createdAt: nowIso(),
  }
  setStore(KEY_WORK_CENTERS, [...list, wc])
  return wc
}
export function deleteWorkCenter(id) {
  setStore(KEY_WORK_CENTERS, getWorkCenters().filter(w => w.id !== id))
}

// ---------------------------------------------------------------------------
// Manufacturing Order (tk_mos)
// Bentuk: { id, code, bomId, productId, productName, qtyPlanned, qtyProduced,
//   dateStart, dateEnd, status, reserved, overhead,
//   components:[{productId, qtyNeeded, qtyConsumed, unitCost}],
//   createdAt, updatedAt }
// Cadangan (reserved): komponen dihitung sebagai "sudah dipesan" MO ini —
// stok tersedia = stok fisik − total cadangan MO Dikonfirmasi/Berjalan.
// ---------------------------------------------------------------------------
export const getMos = () => getStore(KEY_MOS, [])
export const saveMos = mos => setStore(KEY_MOS, mos)
export const getMo = id => getMos().find(m => m.id === id)

export function createMo({ bomId, qtyPlanned, dateStart, dateEnd, overhead }) {
  const db = loadDB()
  const bom = getBom(bomId)
  if (!bom) throw new Error('BoM tidak ditemukan')
  const mos = getMos()
  const code = nextNumber('MO', mos, 3)
  const components = (bom.lines || []).map(l => {
    const c = componentUnitCost(db, l.productId)
    return {
      productId: l.productId, qtyNeeded: (+l.qty || 0) * (+qtyPlanned || 0),
      qtyConsumed: 0, unitCost: c.cost, hasCost: c.hasCost,
    }
  })
  const mo = {
    id: uid('mo'), code, bomId, productId: bom.productId,
    productName: bom.name, qtyPlanned: +qtyPlanned || 0, qtyProduced: 0,
    dateStart: dateStart || today(), dateEnd: dateEnd || today(),
    status: 'Draft', reserved: false, overhead: +overhead || 0,
    components, createdAt: nowIso(), updatedAt: nowIso(),
  }
  setStore(KEY_MOS, [...mos, mo])
  logAction({
    action: 'buat', entity: 'produksi', entityId: mo.id,
    detail: `Manufacturing Order ${mo.code} dibuat · ${mo.productName} × ${mo.qtyPlanned}`,
    before: null,
    after: { kode: mo.code, produk: mo.productName, qtyRencana: mo.qtyPlanned, status: mo.status },
  })
  return mo
}

// Total qty komponen yang sedang dicadangkan MO lain (status Dikonfirmasi/Berjalan).
export function getReservedQty(productId, excludeMoId = null) {
  return getMos()
    .filter(m => m.id !== excludeMoId && m.reserved &&
      (m.status === 'Dikonfirmasi' || m.status === 'Berjalan'))
    .reduce((s, m) => s + (m.components || [])
      .filter(c => c.productId === productId)
      .reduce((a, c) => a + (+c.qtyNeeded - +c.qtyConsumed || 0), 0), 0)
}

export function availableStock(db, productId, excludeMoId = null) {
  const p = db.products.find(x => x.id === productId)
  if (p && tanpaStok(p)) return Infinity // komponen cafe dibuat saat dipesan
  return (p?.stock || 0) - getReservedQty(productId, excludeMoId)
}

// Kekurangan stok untuk konfirmasi MO (di luar cadangan MO ini sendiri).
export function moShortages(db, mo) {
  return (mo.components || [])
    .map(c => ({ ...c, available: availableStock(db, c.productId, mo.id) }))
    .filter(c => c.available < c.qtyNeeded)
}

// Konfirmasi: komponen DICADANGKAN (stok fisik belum berkurang).
export function confirmMo(moId) {
  const db = loadDB()
  const mos = getMos()
  const mo = mos.find(m => m.id === moId)
  if (!mo || mo.status !== 'Draft') return { ok: false, error: 'MO hanya bisa dikonfirmasi dari status Draft' }
  const shortages = moShortages(db, mo)
  if (shortages.length) return { ok: false, error: 'Stok komponen tidak cukup', shortages }
  const next = { ...mo, status: 'Dikonfirmasi', reserved: true, updatedAt: nowIso() }
  saveMos(mos.map(m => (m.id === moId ? next : m)))
  logAction({
    action: 'ubah', entity: 'produksi', entityId: mo.id,
    detail: `MO ${mo.code} (${mo.productName}) dikonfirmasi · komponen dicadangkan`,
    before: { kode: mo.code, status: mo.status }, after: { kode: mo.code, status: 'Dikonfirmasi' },
  })
  return { ok: true, mo: next }
}

// ---------------------------------------------------------------------------
// Pergerakan stok & jurnal — dipakai startMo / completeMo / cancelMo.
// Perubahan angka stok ditulis ke db.products (DB utama) agar kasir &
// inventori langsung melihatnya; jejak pergerakannya dicatat di tk_stock_moves.
// Semua lewat fungsi bersama stock.js (lihat atas file).
// Kompatibilitas: pemanggil lama memakai tanda tangan {type, ref, productId,
// qty, note} — diteruskan ke recordStockMove bersama (note kini disimpan).
export function recordStockMove({ type, ref, productId, qty, note, productName }) {
  const db = loadDB()
  return recordSharedStockMove({
    type, ref, productId,
    productName: productName || db.products.find(p => p.id === productId)?.name || '',
    qty, note,
  })
}
export const getStockMoves = () => getStore(KEY_STOCK_MOVES, [])

export function appendJournal({ memo, ref, lines }) {
  const entries = getStore(KEY_JOURNAL, [])
  const entry = {
    id: uid('j'), date: today(), memo, ref, source: 'production',
    lines: lines.map(l => ({
      account: l.account, accountName: ACC_NAMES[l.account] || l.accountName || '',
      debit: +l.debit || 0, credit: +l.credit || 0,
    })),
  }
  setStore(KEY_JOURNAL, [...entries, entry])
  return entry
}
export const getProductionJournal = () =>
  getStore(KEY_JOURNAL, []).filter(j => j.source === 'production')

// Mulai produksi: komponen KELUAR dari stok (dicatat per komponen).
// applyStockChanges bersama: clamp stok di 0, SEMUA perubahan per produk
// (bukan hanya yang pertama), move tercatat dengan oldStock/newStock + note,
// dan jejak audit 'produksi' per komponen ikut tertulis.
export function startMo(moId) {
  const mos = getMos()
  const mo = mos.find(m => m.id === moId)
  if (!mo || mo.status !== 'Dikonfirmasi') return { ok: false, error: 'MO hanya bisa dimulai dari status Dikonfirmasi' }
  const db = loadDB()
  const shortages = moShortages(db, mo)
  if (shortages.length) return { ok: false, error: 'Stok komponen tidak cukup untuk memulai', shortages }
  const componentCost = mo.components.reduce((s, c) => s + c.qtyNeeded * c.unitCost, 0)
  const changes = mo.components.map(c => ({
    productId: c.productId, qty: -c.qtyNeeded, type: 'production', ref: mo.code,
    note: `Pemakaian komponen ${mo.code} (${mo.productName})`,
    auditEntity: 'produksi', auditEntityId: mo.id,
  }))
  const db2 = applySharedStockChanges(db, changes)
  // applyStockChanges menulis move lewat setStore (DB segar); gabungkan move
  // terbaru supaya saveDB berikut tidak menimpa dengan snapshot basi.
  saveDB({ ...db2, tk_stock_moves: getSharedStockMoves() })
  appendJournal({
    memo: `Pemakaian komponen ${mo.code} — ${mo.productName}`,
    ref: mo.code,
    lines: [
      { account: ACC.HPP, debit: componentCost, credit: 0 },
      { account: ACC.PERSEDIAAN, debit: 0, credit: componentCost },
    ],
  })
  const next = {
    ...mo, status: 'Berjalan',
    components: mo.components.map(c => ({ ...c, qtyConsumed: c.qtyNeeded })),
    updatedAt: nowIso(),
  }
  saveMos(mos.map(m => (m.id === moId ? next : m)))
  return { ok: true, mo: next }
}

// Pastikan produk jadi ada di katalog DB utama (kasir). Kalau belum ada,
// dibuat otomatis dengan harga jual dari produk BoM / 0; kalau sudah ada,
// stoknya ditambah. Mengembalikan { db, product }.
export function ensureFinishedProduct(db, mo, unitCost) {
  let product = db.products.find(p => p.id === mo.productId)
  if (product) return { db, product }
  product = {
    id: mo.productId.startsWith('bundle:') ? uid('p') : mo.productId,
    name: mo.productName, emoji: '📦', price: productPrice(db, mo.productId),
    stock: 0, minStock: 0, discount: 0, cost: unitCost,
  }
  return { db: { ...db, products: [...db.products, product] }, product }
}

// Selesaikan produksi: produk jadi MASUK stok, biaya dihitung & dijurnal.
export function completeMo(moId, qtyProduced) {
  const mos = getMos()
  const mo = mos.find(m => m.id === moId)
  if (!mo || mo.status !== 'Berjalan') return { ok: false, error: 'MO hanya bisa diselesaikan dari status Berjalan' }
  const produced = +qtyProduced || 0
  if (produced <= 0) return { ok: false, error: 'Jumlah hasil produksi harus lebih dari 0' }
  const cost = computeMoCost(mo)
  const unitCost = cost.total / produced
  let db = loadDB()
  const ensured = ensureFinishedProduct(db, mo, unitCost)
  db = ensured.db
  db = applySharedStockChanges(db, [{
    productId: ensured.product.id, qty: produced, type: 'production', ref: mo.code,
    note: `Hasil produksi ${mo.code} (${mo.productName})`,
    auditEntity: 'produksi', auditEntityId: mo.id,
  }])
  // Simpan HPP terakhir di produk jadi (dipakai costing berikutnya).
  // Gabung move terbaru (lihat startMo): saveDB snapshot basi menimpa move.
  // Re-base ke DB segar (pola POS/Invoices): perubahan modul lain di luar
  // products dipertahankan — products diambil dari hasil applyStockChanges.
  const fresh = loadDB()
  db = {
    ...fresh,
    products: db.products.map(p => (p.id === ensured.product.id ? { ...p, cost: unitCost } : p)),
    tk_stock_moves: getSharedStockMoves(),
  }
  saveDB(db)
  appendJournal({
    memo: `Hasil produksi ${mo.code} — ${mo.productName} (${produced} unit)`,
    ref: mo.code,
    lines: [
      { account: ACC.PERSEDIAAN, debit: cost.total, credit: 0 },
      { account: ACC.HPP, debit: 0, credit: cost.componentCost },
      { account: ACC.BEBAN_OPS, debit: 0, credit: cost.operationCost + cost.overhead },
    ],
  })
  const next = {
    ...mo, status: 'Selesai', reserved: false, qtyProduced: produced,
    unitCost, totalCost: cost.total, updatedAt: nowIso(),
  }
  saveMos(mos.map(m => (m.id === moId ? next : m)))
  return { ok: true, mo: next, cost }
}

// Batalkan MO. Draft/Dikonfirmasi: lepas cadangan saja. Berjalan: komponen
// yang sudah keluar DIKEMBALIKAN ke stok + jurnal pembalik.
export function cancelMo(moId) {
  const mos = getMos()
  const mo = mos.find(m => m.id === moId)
  if (!mo || mo.status === 'Selesai' || mo.status === 'Dibatalkan') {
    return { ok: false, error: 'MO sudah selesai atau sudah dibatalkan' }
  }
  if (mo.status === 'Berjalan') {
    const componentCost = mo.components.reduce((s, c) => s + c.qtyConsumed * c.unitCost, 0)
    let db = loadDB()
    db = applySharedStockChanges(db, mo.components
      .filter(c => c.qtyConsumed)
      .map(c => ({
        productId: c.productId, qty: c.qtyConsumed, type: 'production', ref: mo.code,
        note: `Pengembalian komponen (MO dibatalkan) ${mo.code}`,
        auditEntity: 'produksi', auditEntityId: mo.id,
      })))
    // Gabung move terbaru (lihat startMo): saveDB snapshot basi menimpa move.
    saveDB({ ...db, tk_stock_moves: getSharedStockMoves() })
    appendJournal({
      memo: `Pembatalan ${mo.code} — pengembalian komponen`,
      ref: mo.code,
      lines: [
        { account: ACC.PERSEDIAAN, debit: componentCost, credit: 0 },
        { account: ACC.HPP, debit: 0, credit: componentCost },
      ],
    })
  }
  const next = {
    ...mo, status: 'Dibatalkan', reserved: false,
    components: mo.components.map(c => ({ ...c, qtyConsumed: 0 })),
    updatedAt: nowIso(),
  }
  saveMos(mos.map(m => (m.id === moId ? next : m)))
  logAction({
    action: 'batal', entity: 'produksi', entityId: mo.id,
    detail: `MO ${mo.code} (${mo.productName}) dibatalkan dari status ${mo.status}`,
    before: { kode: mo.code, status: mo.status }, after: { kode: mo.code, status: 'Dibatalkan' },
  })
  return { ok: true, mo: next }
}

// ---------------------------------------------------------------------------
// Work Order (tk_work_orders)
// Bentuk: { id, moId, name, sequence, workCenterId, assignee, status,
//   hoursPlanned, hoursActual, hourlyRate, subcontract, supplierId,
//   subcontractCost, startedAt, finishedAt, createdAt }
// subcontract=true: tahap dikerjakan pemasok; barang keluar/masuk dicatat
// sebagai penitipan (bukan penjualan) dan biayanya masuk costing MO.
// ---------------------------------------------------------------------------
export const getWorkOrders = () => getStore(KEY_WORK_ORDERS, [])
export const getWorkOrdersForMo = moId =>
  getWorkOrders().filter(w => w.moId === moId).sort((a, b) => a.sequence - b.sequence)

export function createWorkOrder({ moId, name, workCenterId, assignee, hoursPlanned, hourlyRate, subcontract, supplierId, subcontractCost }) {
  const list = getWorkOrders()
  const siblings = list.filter(w => w.moId === moId)
  const wc = getWorkCenters().find(w => w.id === workCenterId)
  const wo = {
    id: uid('wo'), moId, name,
    sequence: siblings.length ? Math.max(...siblings.map(w => w.sequence || 0)) + 1 : 1,
    workCenterId: workCenterId || '', assignee: assignee || '',
    status: 'Menunggu', hoursPlanned: +hoursPlanned || 0, hoursActual: 0,
    hourlyRate: hourlyRate != null && hourlyRate !== '' ? +hourlyRate : (wc?.hourlyRate || 0),
    subcontract: !!subcontract, supplierId: supplierId || '',
    subcontractCost: +subcontractCost || 0,
    startedAt: null, finishedAt: null, createdAt: nowIso(),
  }
  setStore(KEY_WORK_ORDERS, [...list, wo])
  return wo
}

export function setWorkOrderStatus(woId, status, hoursActual) {
  const list = getWorkOrders()
  const wo = list.find(w => w.id === woId)
  if (!wo) return { ok: false, error: 'Work order tidak ditemukan' }
  const order = { Menunggu: 0, Berjalan: 1, Selesai: 2, Dibatalkan: 3 }
  if (order[status] < order[wo.status] && status !== 'Dibatalkan') {
    return { ok: false, error: 'Status work order tidak bisa mundur' }
  }
  const next = {
    ...wo, status,
    hoursActual: hoursActual != null ? +hoursActual : wo.hoursActual,
    startedAt: status === 'Berjalan' && !wo.startedAt ? nowIso() : wo.startedAt,
    finishedAt: status === 'Selesai' ? nowIso() : wo.finishedAt,
  }
  // Subkontrak: saat tahap selesai, catat barang keluar & masuk kembali
  // sebagai penitipan ke pemasok (bukan penjualan).
  if (status === 'Selesai' && wo.subcontract && wo.status !== 'Selesai') {
    const mo = getMo(wo.moId)
    if (mo) {
      recordStockMove({
        type: 'subcontract', ref: mo.code, productId: mo.productId,
        productName: mo.productName,
        qty: -(mo.qtyPlanned || 0), note: `Penitipan ke pemasok — ${wo.name} (${mo.code}), bukan penjualan`,
      })
      recordStockMove({
        type: 'subcontract', ref: mo.code, productId: mo.productId,
        productName: mo.productName,
        qty: mo.qtyPlanned || 0, note: `Kembali dari pemasok — ${wo.name} (${mo.code})`,
      })
    }
  }
  setStore(KEY_WORK_ORDERS, list.map(w => (w.id === woId ? next : w)))
  return { ok: true, wo: next }
}

export function deleteWorkOrder(woId) {
  setStore(KEY_WORK_ORDERS, getWorkOrders().filter(w => w.id !== woId))
}

// ---------------------------------------------------------------------------
// Costing
// ---------------------------------------------------------------------------
export function workOrderCost(wo) {
  if (wo.subcontract) return +wo.subcontractCost || 0
  return (+wo.hoursActual || 0) * (+wo.hourlyRate || 0)
}

export function computeMoCost(mo) {
  const db = loadDB()
  const wos = getWorkOrdersForMo(mo.id)
  const componentCost = (mo.components || [])
    .reduce((s, c) => s + (+c.qtyNeeded || 0) * (+c.unitCost || 0), 0)
  const operationCost = wos.reduce((s, w) => s + workOrderCost(w), 0)
  const overhead = +mo.overhead || 0
  const total = componentCost + operationCost + overhead
  const qty = mo.qtyProduced || mo.qtyPlanned || 0
  return {
    componentCost, operationCost, overhead, total,
    unitCost: qty > 0 ? total / qty : 0,
    sellPrice: productPrice(db, mo.productId),
    marginPerUnit: qty > 0 ? productPrice(db, mo.productId) - total / qty : 0,
    workOrders: wos,
  }
}
