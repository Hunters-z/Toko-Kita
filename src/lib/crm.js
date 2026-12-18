// Logika Sales & CRM Toko Kita (domain c).
// Penyimpanan: key tk_* via getStore/setStore (erpModulesStore) + koleksi
// invoices di DB utama (toko_kita_db_v1). Semua koleksi mulai KOSONG —
// tidak ada seed data contoh transaksi.
//
// Alur dokumen: Lead -> Quotation -> Sales Order -> Delivery -> Invoice (+DP).
// DP (dpAmount) dicatat sebagai uang muka dan mengurangi sisa tagih invoice.
//
// Catatan stok: src/lib/stock.js hanya menyediakan getLowStock/getOutOfStock
// (tidak ada fungsi kurangi stok), jadi pengurangan stok dilakukan di sini
// dengan pola yang sama seperti POS.jsx (loadDB -> map products -> saveDB).

import { getStore, setStore } from './erpModulesStore.js'
import { loadDB, saveDB, uid, effPrice, ppnRateOf } from './store.js'
import { applyStockChanges, getStockMoves } from './stock.js'
import { ensureInvoiceJournal } from './accounting.js'
import { logAction } from './audit.js'

export const KEYS = {
  leads: 'tk_crm_leads',
  opportunities: 'tk_crm_opportunities',
  activities: 'tk_crm_activities',
  quotations: 'tk_quotations',
  salesOrders: 'tk_sales_orders',
  deliveries: 'tk_deliveries',
  pricelists: 'tk_pricelists',
  loyalty: 'tk_loyalty', // milik pekerja POS (dibaca saja di sini, defensif)
}

// Tahapan pipeline (kanban)
export const LEAD_STAGES = ['Baru', 'Dihubungi', 'Negosiasi', 'Menang', 'Kalah']
export const SO_STATUSES = ['Quotation', 'Confirmed', 'Delivered', 'Invoiced', 'Done', 'Cancelled']
export const DELIVERY_STATUSES = ['Siap', 'Dikirim', 'Selesai']

// Tarif PPN penjualan saat ini (%), dari db.settings.ppnRate.

export const todayISO = () => new Date().toISOString().split('T')[0]
export const addDaysISO = (iso, days) => {
  const d = new Date(iso || todayISO())
  d.setDate(d.getDate() + days)
  return d.toISOString().split('T')[0]
}

// ---------- akses koleksi generik ----------
export const getList = key => getStore(key, [])
export const saveList = (key, list) => setStore(key, list)
export const getLeads = () => getList(KEYS.leads)
export const getOpportunities = () => getList(KEYS.opportunities)
export const getActivities = () => getList(KEYS.activities)
export const getQuotations = () => getList(KEYS.quotations)
export const getSalesOrders = () => getList(KEYS.salesOrders)
export const getDeliveries = () => getList(KEYS.deliveries)
export const getPricelists = () => {
  const list = getList(KEYS.pricelists)
  if (list.length) return list
  // Master harga default (bukan data transaksi contoh): penyesuaian % terhadap
  // harga jual produk. 0 = harga normal, negatif = lebih murah.
  const defaults = [
    { id: 'pl-retail', name: 'Harga Normal', adjustment: 0 },
    { id: 'pl-member', name: 'Member', adjustment: -5 },
    { id: 'pl-grosir', name: 'Grosir', adjustment: -10 },
  ]
  saveList(KEYS.pricelists, defaults)
  return defaults
}

// ---------- nomor dokumen (counter persisten, 2026-11-29) ----------
// DULU nomor = panjang array + 1, jadi nomor DIPAKAI ULANG setelah hapus /
// restore / merge (mis. hapus SO-0003 lalu buat SO baru dapat SO-0003 lagi).
// Sekarang tiap prefix punya counter di db.settings.counters yang hanya
// naik — nomor tidak pernah dipakai ulang. Counter awal = max(nomor yang
// sudah dipakai) + 1, jadi nomor lama tetap aman. Celah nomor (mis. dokumen
// gagal dibuat setelah counter naik) tidak masalah: yang dilarang hanya
// pemakaian ulang, bukan urutan rapat.
const escapeRegExp = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
export function nextNumber(prefix, list, pad = 4) {
  const db = loadDB()
  const counters = { ...(db.settings?.counters || {}) }
  let n = Number(counters[prefix]) || 0
  for (const item of list || []) {
    const num = String(item?.number || item?.code || item?.id || '')
    const m = num.match(new RegExp(`^${escapeRegExp(prefix)}-(\\d+)$`))
    if (m) n = Math.max(n, Number(m[1]))
  }
  n += 1
  counters[prefix] = n
  saveDB({ ...db, settings: { ...db.settings, counters } })
  return `${prefix}-${String(n).padStart(pad, '0')}`
}

// ---------- harga & hitung ----------
export function priceForProduct(product, pricelist, variant = null) {
  const base = effPrice(product, variant)
  const adj = pricelist?.adjustment || 0
  return Math.max(0, Math.round(base * (1 + adj / 100)))
}

export function calcTotals(lines, taxOn = false) {
  const subtotal = lines.reduce((s, l) => s + (l.price * l.qty - (l.discount || 0)), 0)
  const tax = taxOn ? Math.round(subtotal * ppnRateOf(loadDB().settings) / 100) : 0
  return { subtotal, tax, total: subtotal + tax }
}

export function normalizeLines(lines) {
  return (lines || []).map(l => ({
    productId: l.productId || null,
    ...(l.variantId ? { variantId: l.variantId, variantName: l.variantName || '' } : {}),
    name: l.name || '',
    qty: Number(l.qty) || 0,
    price: Number(l.price) || 0,
    discount: Number(l.discount) || 0,
  })).filter(l => l.qty > 0)
}

// ---------- skor lead ----------
export function leadScore(lead) {
  let score = 0
  if (lead?.budget) score += lead.budget >= 1000000 ? 30 : lead.budget >= 200000 ? 20 : 10
  if (lead?.source === 'Toko Online') score += 15
  else if (lead?.source) score += 10
  if (lead?.stage === 'Negosiasi') score += 25
  else if (lead?.stage === 'Dihubungi') score += 15
  else if (lead?.stage === 'Menang') score += 40
  const done = getActivities().filter(a => a.leadId === lead?.id && a.done).length
  score += Math.min(15, done * 5)
  return Math.min(100, score)
}

// ---------- Lead & Opportunity ----------
export function createLead(data) {
  const lead = {
    id: uid('lead'), name: data.name || '', phone: data.phone || '',
    source: data.source || 'Manual', budget: Number(data.budget) || 0,
    note: data.note || '', stage: 'Baru', createdAt: todayISO(),
  }
  saveList(KEYS.leads, [lead, ...getLeads()])
  return lead
}

export function moveLead(id, stage) {
  const list = getLeads().map(l => (l.id === id ? { ...l, stage } : l))
  saveList(KEYS.leads, list)
  return list.find(l => l.id === id)
}

export function createOpportunity(leadId, data = {}) {
  const lead = getLeads().find(l => l.id === leadId)
  if (!lead) return null
  const opp = {
    id: uid('opp'), leadId, name: data.name || lead.name,
    customerName: lead.name, value: Number(data.value ?? lead.budget) || 0,
    stage: data.stage || 'Negosiasi', createdAt: todayISO(),
  }
  saveList(KEYS.opportunities, [opp, ...getOpportunities()])
  return opp
}

// Konversi lead jadi pelanggan (DB utama) + tandai Menang.
export function convertLeadToCustomer(leadId) {
  const lead = getLeads().find(l => l.id === leadId)
  if (!lead) return null
  const db = loadDB()
  let customer = db.customers.find(c => c.phone && lead.phone && c.phone === lead.phone)
  if (!customer) {
    customer = { id: 'c' + Date.now(), name: lead.name, phone: lead.phone, note: lead.note || '' }
    // Re-base ke DB segar sebelum simpan (pola POS/Invoices): loadDB()
    // di atas sudah segar saat fungsi dipanggil, tapi simpan tetap di
    // atas hasil loadDB() terakhir supaya tidak ada field modul lain
    // yang tertimpa bila fungsi ini dipanggil dari konteks basi.
    const fresh = loadDB()
    saveDB({ ...fresh, customers: [...fresh.customers, customer] })
    logAction({
      action: 'buat', entity: 'pelanggan', entityId: customer.id,
      detail: `Pelanggan "${customer.name}" dibuat dari lead (${lead.source || 'Manual'})`,
      before: null, after: { name: customer.name, phone: customer.phone || '—' },
    })
  }
  moveLead(leadId, 'Menang')
  return customer
}

// ---------- Aktivitas ----------
export function addActivity(data) {
  const act = {
    id: uid('act'), leadId: data.leadId || null, opportunityId: data.opportunityId || null,
    type: data.type || 'Catatan', title: data.title || '', dueDate: data.dueDate || todayISO(),
    done: false, createdAt: todayISO(),
  }
  saveList(KEYS.activities, [act, ...getActivities()])
  return act
}

export function toggleActivity(id, done) {
  saveList(KEYS.activities, getActivities().map(a => (a.id === id ? { ...a, done } : a)))
}

export function overdueActivities() {
  const today = todayISO()
  return getActivities().filter(a => !a.done && a.dueDate < today)
}

// ---------- Quotation ----------
export function createQuotation(data) {
  const lines = normalizeLines(data.lines)
  const { subtotal, tax, total } = calcTotals(lines, !!data.taxOn)
  const list = getQuotations()
  const q = {
    id: uid('q'), number: nextNumber('QUO', list),
    customerId: data.customerId || null, customerName: data.customerName || '',
    pricelistId: data.pricelistId || null, date: data.date || todayISO(),
    validUntil: data.validUntil || addDaysISO(todayISO(), 14),
    lines, subtotal, tax, total, status: 'Draft',
    salesOrderId: null, createdAt: todayISO(),
  }
  saveList(KEYS.quotations, [q, ...list])
  logAction({
    action: 'buat', entity: 'quotation', entityId: q.id,
    detail: `Quotation ${q.number} dibuat untuk ${q.customerName} · total ${q.total} · berlaku s.d. ${q.validUntil}`,
    before: null,
    after: { nomor: q.number, pelanggan: q.customerName, total: q.total, status: q.status, item: q.lines.map(l => `${l.qty}× ${l.name}`) },
  })
  return q
}

export function setQuotationStatus(id, status) {
  const before = getQuotations().find(q => q.id === id)
  saveList(KEYS.quotations, getQuotations().map(q => (q.id === id ? { ...q, status } : q)))
  if (before && before.status !== status) {
    logAction({
      action: 'ubah', entity: 'quotation', entityId: id,
      detail: `Quotation ${before.number} (${before.customerName}): status ${before.status} → ${status}`,
      before: { nomor: before.number, status: before.status },
      after: { nomor: before.number, status },
    })
  }
}

// Tetapkan pemilik record lawas tanpa customerId (2026-12-10, audit toko-7
// TK7-C7-F1): nama yang cocok 2+ pelanggan tidak bisa di-backfill, jadi
// admin memilih pemiliknya di halaman Quotation. Disimpan lewat saveList
// (→ saveDB → ikut sinkron seperti field lain); portal langsung mengenalinya
// lewat ownsRecord (hanya customerId). Kembalikan quotation baru, atau null
// bila quotation/pelanggan tidak ditemukan.
export function setQuotationOwner(id, customerId) {
  const before = getQuotations().find(q => q.id === id)
  if (!before) return null
  const owner = loadDB().customers.find(c => c.id === customerId)
  if (!owner) return null
  const next = { ...before, customerId }
  saveList(KEYS.quotations, getQuotations().map(q => (q.id === id ? next : q)))
  logAction({
    action: 'tetapkan-pemilik', entity: 'quotation', entityId: id,
    detail: `Pemilik quotation ${before.number} (${before.customerName}) ditetapkan ke ${owner.name} (${owner.phone || 'tanpa HP'})`,
    before: { nomor: before.number, customerName: before.customerName, customerId: before.customerId || null },
    after: { nomor: before.number, customerName: before.customerName, customerId },
  })
  return next
}

// Konversi quotation jadi Sales Order (1 klik). Quotation ditandai Converted.
export function convertQuotationToSO(quotationId, extra = {}) {
  const q = getQuotations().find(x => x.id === quotationId)
  if (!q || q.salesOrderId) return null
  const so = createSalesOrder({
    customerId: q.customerId, customerName: q.customerName,
    lines: q.lines, tax: q.tax, source: 'quotation',
    quotationId: q.id, dpAmount: extra.dpAmount || 0,
  })
  setQuotationStatus(quotationId, 'Converted')
  saveList(KEYS.quotations, getQuotations().map(x => (x.id === quotationId ? { ...x, salesOrderId: so.id } : x)))
  logAction({
    action: 'konversi', entity: 'quotation', entityId: quotationId,
    detail: `Quotation ${q.number} (${q.customerName}) dikonversi jadi Sales Order ${so.number}`,
    before: { nomor: q.number, status: q.status, salesOrderId: null },
    after: { nomor: q.number, status: 'Converted', salesOrderId: so.id, salesOrder: so.number },
  })
  return so
}

// ---------- Sales Order ----------
// Dipakai juga oleh pekerja POS: createSalesOrder(order)
// order: {customerId, customerName, lines, tax?, dpAmount?, source?, quotationId?, date?}
export function createSalesOrder(order) {
  const lines = normalizeLines(order.lines)
  const totals = order.tax != null
    ? { subtotal: lines.reduce((s, l) => s + l.price * l.qty - (l.discount || 0), 0), tax: Number(order.tax) || 0, total: 0 }
    : calcTotals(lines, false)
  totals.total = totals.subtotal + totals.tax
  const list = getSalesOrders()
  const so = {
    id: uid('so'), number: nextNumber('SO', list),
    customerId: order.customerId || null,
    customerName: order.customerName || '',
    date: order.date || todayISO(),
    lines, subtotal: totals.subtotal, tax: totals.tax, total: totals.total,
    status: 'Quotation',
    dpAmount: Number(order.dpAmount) || 0,
    source: order.source || 'manual', // pos | manual | online | quotation
    quotationId: order.quotationId || null,
    deliveryStatus: 'Belum Dikirim',
    dropship: false,
    invoiceId: null,
    deliveredQty: {}, // productId -> qty yang sudah dikirim
  }
  saveList(KEYS.salesOrders, [so, ...list])
  logAction({
    action: 'buat', entity: 'sales-order', entityId: so.id,
    detail: `Sales Order ${so.number} dibuat (${so.source}) · ${so.customerName} · total ${so.total}`,
    before: null,
    after: { nomor: so.number, pelanggan: so.customerName, sumber: so.source, total: so.total, status: so.status, item: so.lines.map(l => `${l.qty}× ${l.name}`) },
  })
  return so
}

export function updateSalesOrder(id, patch) {
  const before = getSalesOrders().find(o => o.id === id)
  const list = getSalesOrders().map(o => (o.id === id ? { ...o, ...patch } : o))
  saveList(KEYS.salesOrders, list)
  const after = list.find(o => o.id === id)
  // Hanya perubahan status / dropship / status kirim yang dicatat — patch
  // deliveredQty dari createDelivery dicatat lewat entri delivery-nya sendiri.
  if (before && after) {
    const watched = ['status', 'deliveryStatus', 'dropship']
    const changed = watched.filter(k => JSON.stringify(before[k]) !== JSON.stringify(after[k]))
    if (changed.length) {
      const b = {}, a = {}
      changed.forEach(k => { b[k] = before[k]; a[k] = after[k] })
      logAction({
        action: 'ubah', entity: 'sales-order', entityId: id,
        detail: `Sales Order ${after.number} (${after.customerName}): ${changed.map(k => `${k} ${before[k]} → ${after[k]}`).join(', ')}`,
        before: b, after: a,
      })
    }
  }
  return after
}

export function markDropship(soId, on = true) {
  return updateSalesOrder(soId, { dropship: on, deliveryStatus: on ? 'Dropship' : 'Belum Dikirim' })
}

// ---------- Stok (lewat applyStockChanges dari stock.js) ----------
// SEBELUMNYA fungsi ini mengurangi stok langsung (loadDB -> map -> saveDB)
// TANPA mencatat stock move ke tk_stock_moves dan TANPA jejak audit —
// delivery SO keluar gudang tanpa jejak sama sekali. Sekarang semua
// pengiriman lewat applyStockChanges: stok berubah SEKALIGUS tercatat
// (move tipe 'delivery' untuk pengiriman SO / 'sale' untuk penjualan online
// + entri audit 'kirim'/'jual' per produk, stok lama → baru).
// meta: { ref, auditAction, auditEntity, auditEntityId, from, to } —
// dipakai pemanggil (delivery SO, pesanan online dibayar) untuk merujuk
// dokumen sumbernya.
export function decreaseStockForLines(lines, meta = {}) {
  const db = loadDB()
  // Tipe move mengikuti kanal: penjualan (auditAction 'jual', mis. pesanan
  // online dibayar) dicatat 'sale' supaya Log Barang menampilkannya "Jual"
  // (jenisOf: sale → jual, sama seperti POS); pengiriman sungguhan
  // (auditAction 'kirim' dari delivery SO) tetap 'delivery' → "Keluar".
  const moveType = meta.auditAction === 'jual' ? 'sale' : 'delivery'
  const changes = (lines || [])
    .filter(l => l.productId && Number(l.qty))
    .map(l => ({
      productId: l.productId,
      ...(l.variantId ? { variantId: l.variantId, variantName: l.variantName || '' } : {}),
      qty: -Math.abs(Number(l.qty)),
      type: moveType,
      ref: meta.ref || '',
      auditAction: meta.auditAction || 'kirim',
      auditEntity: meta.auditEntity || 'delivery',
      auditEntityId: meta.auditEntityId || meta.ref || '',
      from: meta.from || '',
      to: meta.to || '',
    }))
  if (!changes.length) return db.products
  const nextDb = applyStockChanges(db, changes)
  // applyStockChanges menulis move lewat setStore (DB segar); gabungkan move
  // terbaru ke nextDb supaya saveDB berikut tidak menimpa dengan snapshot basi.
  const merged = { ...nextDb, tk_stock_moves: getStockMoves() }
  saveDB(merged)
  return merged.products
}

// ---------- Delivery ----------
export function createDelivery(soId, lines, note = '') {
  const so = getSalesOrders().find(o => o.id === soId)
  if (!so) return null
  const delLines = normalizeLines(lines).filter(l => {
    const already = so.deliveredQty?.[l.productId] || 0
    const ordered = so.lines.find(x => x.productId === l.productId)?.qty || 0
    return l.qty > 0 && already + l.qty <= ordered
  })
  if (!delLines.length) return null
  const list = getDeliveries()
  const delivery = {
    id: uid('do'), number: nextNumber('DO', list), salesOrderId: so.id,
    salesOrderNumber: so.number, customerId: so.customerId, customerName: so.customerName,
    date: todayISO(), lines: delLines, status: 'Siap', note,
  }
  saveList(KEYS.deliveries, [delivery, ...list])
  // Kurangi stok hanya untuk pengiriman dari gudang sendiri (bukan dropship).
  // decreaseStockForLines kini lewat applyStockChanges: move + audit 'kirim'
  // per produk tercatat dengan ref nomor delivery ini.
  if (!so.dropship) {
    decreaseStockForLines(delLines, {
      ref: delivery.number, auditAction: 'kirim',
      auditEntity: 'delivery', auditEntityId: delivery.id,
    })
  }
  const deliveredQty = { ...(so.deliveredQty || {}) }
  delLines.forEach(l => { deliveredQty[l.productId] = (deliveredQty[l.productId] || 0) + l.qty })
  const totalOrdered = so.lines.reduce((s, l) => s + l.qty, 0)
  const totalDelivered = Object.values(deliveredQty).reduce((s, q) => s + q, 0)
  const updatedSO = updateSalesOrder(soId, {
    deliveredQty,
    deliveryStatus: totalDelivered >= totalOrdered ? 'Terkirim Penuh' : 'Terkirim Sebagian',
    status: so.status === 'Confirmed' ? 'Delivered' : so.status,
  })
  logAction({
    action: 'buat', entity: 'delivery', entityId: delivery.id,
    detail: `Delivery ${delivery.number} dibuat dari SO ${so.number} (${so.customerName}) · ${delLines.map(l => `${l.qty}× ${l.name}`).join(', ')}${so.dropship ? ' · Dropship — tanpa stok keluar' : ' · stok berkurang'}`,
    before: { salesOrder: so.number, status: so.status, deliveryStatus: so.deliveryStatus },
    after: { delivery: delivery.number, status: 'Siap', deliveryStatus: updatedSO?.deliveryStatus || so.deliveryStatus, item: delLines.map(l => `${l.qty}× ${l.name}`) },
  })
  return delivery
}

export function setDeliveryStatus(id, status) {
  const before = getDeliveries().find(d => d.id === id)
  saveList(KEYS.deliveries, getDeliveries().map(d => (d.id === id ? { ...d, status } : d)))
  if (before && before.status !== status) {
    logAction({
      action: 'ubah', entity: 'delivery', entityId: id,
      detail: `Delivery ${before.number} (SO ${before.salesOrderNumber}): status ${before.status} → ${status}`,
      before: { nomor: before.number, status: before.status },
      after: { nomor: before.number, status },
    })
  }
}

// ---------- Invoice (tulis ke koleksi invoices DB utama) ----------
// dpAmount = uang muka yang sudah diterima; sisa tagih = total - dpAmount - paidAmount.
// Status: 'Menunggu' (belum lunas) / 'DP' (baru DP, sisa tagih > 0) / 'Dibayar'.
export function createInvoiceFromSO(soId, dpAmount = 0) {
  const so = getSalesOrders().find(o => o.id === soId)
  if (!so) return null
  const dp = Math.max(0, Math.min(Number(dpAmount) || 0, so.total))
  const db = loadDB()
  // Nomor dari counter persisten (bukan panjang array) + jurnal penerbitan
  // langsung dibuat di sini (dulu invoice dari SO lahir tanpa jurnal dan
  // baru berjurnal setelah tombol "Buatkan jurnal" di halaman Invoice).
  const number = nextNumber('INV', db.invoices)
  const inv = {
    id: number,
    number,
    customerId: so.customerId, customer: so.customerName,
    date: todayISO(), dueDate: addDaysISO(todayISO(), 14),
    lines: so.lines, subtotal: so.subtotal, tax: so.tax, total: so.total,
    dpAmount: dp, paidAmount: dp,
    status: dp >= so.total ? 'Dibayar' : dp > 0 ? 'DP' : 'Menunggu',
    salesOrderId: so.id, source: so.source,
  }
  try {
    const entry = ensureInvoiceJournal(inv)
    if (entry) { inv.journalId = entry.id; inv.journalPosted = true }
  } catch { /* jurnal gagal: invoice tetap dibuat, bisa disinkron manual */ }
  // Re-base ke DB segar: nextNumber + ensureInvoiceJournal sudah menulis
  // (counter, jurnal) lewat loadDB/saveDB segar — menyimpan snapshot `db`
  // di atas akan menimpa tulisan mereka.
  const fresh = loadDB()
  saveDB({ ...fresh, invoices: [inv, ...(fresh.invoices || [])] })
  updateSalesOrder(soId, { invoiceId: inv.id, status: 'Invoiced', dpAmount: dp })
  logAction({
    action: 'buat', entity: 'invoice', entityId: inv.id,
    detail: `Invoice ${inv.number} dibuat dari SO ${so.number} (${so.customerName}) · total ${inv.total}${dp > 0 ? ` · DP ${dp} · sisa tagih ${inv.total - dp}` : ''}`,
    before: { salesOrder: so.number, status: so.status },
    after: { invoice: inv.number, total: inv.total, dpAmount: dp, status: inv.status },
  })
  return inv
}

// ---------- Loyalitas & riwayat pelanggan (baca saja) ----------
export function getLoyaltyPoints(customerId) {
  if (!customerId) return 0
  const data = getStore(KEYS.loyalty, {})
  if (typeof data === 'object' && !Array.isArray(data)) return Number(data[customerId]?.points ?? data[customerId] ?? 0) || 0
  const row = (Array.isArray(data) ? data : []).find(r => r.customerId === customerId)
  return Number(row?.points ?? 0) || 0
}

export function getCustomerOrders(customerId) {
  return getSalesOrders().filter(o => o.customerId === customerId)
}

export function getCustomerPosTxs(customerId, customerName) {
  const db = loadDB()
  return (db.txs || []).filter(t => (customerId && t.customerId === customerId) || (customerName && t.customer === customerName))
}

export function getCustomerInvoices(customerId, customerName) {
  const db = loadDB()
  return (db.invoices || []).filter(i => (customerId && i.customerId === customerId) || (customerName && i.customer === customerName))
}
