// Logika Pembelian (domain e): RFQ, penerimaan bertahap, vendor bill,
// pricelist pemasok, dan jurnal hutang. Penyimpanan lewat getStore/setStore
// (erpModulesStore) + koleksi purchases & products di DB utama (store.js).
// Stok HANYA berubah saat penerimaan dicatat (receivePO), bukan saat PO dibuat,
// dan perubahan stok itu lewat applyStockChanges dari stock.js (milik
// pekerja Inventori) agar stock move tipe 'purchase' tercatat di tk_stock_moves.
import { getStore, setStore } from './erpModulesStore.js'
import { uid, loadDB } from './store.js'
import { nextNumber } from './crm.js'
import { applyStockChanges, getStockMoves } from './stock.js'
import { logAction } from './audit.js'

export const KEY_RFQS = 'tk_rfqs'
export const KEY_RECEIPTS = 'tk_receipts'
export const KEY_VENDOR_BILLS = 'tk_vendor_bills'
export const KEY_SUPPLIER_PRICES = 'tk_supplier_prices'
export const KEY_JOURNAL = 'tk_journal'

export const PO_STATUSES = ['Draft', 'Terkirim', 'Diterima Sebagian', 'Diterima Penuh', 'Selesai', 'Dibatalkan']
export const RFQ_STATUSES = ['Draft', 'Terkirim', 'Ditutup']
export const BILL_STATUSES = ['Belum Dibayar', 'Sebagian', 'Lunas', 'Jatuh Tempo']

// Kode akun standar untuk jurnal hutang pembelian
export const ACCOUNTS = {
  HUTANG_USAHA: '2100',
  PERSEDIAAN: '1300',
  PPN_MASUKAN: '2210',
  KAS: '1100',
  BANK: '1110',
}
export const ACCOUNT_NAMES = {
  '2100': 'Hutang Usaha',
  '1300': 'Persediaan',
  '2210': 'PPN Masukan',
  '1100': 'Kas',
  '1110': 'Bank',
}

export const todayISO = () => new Date().toISOString().slice(0, 10)

// ---------------------------------------------------------------- RFQ
export const listRFQs = () => getStore(KEY_RFQS, [])
export const saveRFQs = list => setStore(KEY_RFQS, list)

export function createRFQ({ supplierIds, items, notes = '' }) {
  const rfq = {
    id: uid('rfq'),
    date: todayISO(),
    sentDate: null,
    status: 'Draft',
    supplierIds: [...supplierIds],
    items: items.map(l => ({ productId: l.productId, qty: +l.qty || 0 })),
    quotes: [], // { supplierId, date, lines: [{productId, price}] }
    notes,
  }
  const list = listRFQs()
  saveRFQs([rfq, ...list])
  return rfq
}

export function sendRFQ(id) {
  const list = listRFQs().map(r => r.id === id ? { ...r, status: 'Terkirim', sentDate: todayISO() } : r)
  saveRFQs(list)
  return list.find(r => r.id === id)
}

export function submitQuote(rfqId, supplierId, lines) {
  const list = listRFQs().map(r => {
    if (r.id !== rfqId) return r
    const quotes = r.quotes.filter(q => q.supplierId !== supplierId)
    quotes.push({ supplierId, date: todayISO(), lines: lines.map(l => ({ productId: l.productId, price: +l.price || 0 })) })
    return { ...r, quotes }
  })
  saveRFQs(list)
  return list.find(r => r.id === rfqId)
}

export function closeRFQ(id) {
  const list = listRFQs().map(r => r.id === id ? { ...r, status: 'Ditutup' } : r)
  saveRFQs(list)
  return list.find(r => r.id === id)
}

// Total penawaran satu pemasok untuk satu RFQ (harga x qty RFQ)
export function quoteTotal(rfq, supplierId) {
  const q = rfq.quotes.find(x => x.supplierId === supplierId)
  if (!q) return null
  return rfq.items.reduce((s, item) => {
    const line = q.lines.find(l => l.productId === item.productId)
    return s + (line ? line.price * item.qty : 0)
  }, 0)
}

export function bestQuote(rfq) {
  let best = null
  for (const q of rfq.quotes) {
    const total = quoteTotal(rfq, q.supplierId)
    if (total == null) continue
    if (!best || total < best.total) best = { supplierId: q.supplierId, total }
  }
  return best
}

// Konversi penawaran jadi PO (status Draft). PO disimpan pemanggil ke db.purchases.
// Nomor PO dari counter persisten prefix 'PO' (terpisah dari QUO/SO/DO/INV).
// nextNumber memindai daftar PO segar (loadDB), jadi nomor tetap urut walau
// pemanggil menyimpan snapshot DB lama — counter yang sempat tertimpa tidak
// membuat nomor dipakai ulang karena scan menemukan nomor tertinggi yang ada.
export function quoteToPO(rfq, supplierId) {
  const q = rfq.quotes.find(x => x.supplierId === supplierId)
  if (!q) return null
  const items = rfq.items.map(item => {
    const line = q.lines.find(l => l.productId === item.productId)
    return { productId: item.productId, qty: item.qty, cost: line ? line.price : 0, receivedQty: 0 }
  })
  return {
    id: uid('po'),
    number: nextNumber('PO', loadDB().purchases),
    supplierId,
    date: todayISO(),
    items,
    total: items.reduce((s, l) => s + l.qty * l.cost, 0),
    status: 'Draft',
    rfqId: rfq.id,
    isDropship: false,
    salesOrderId: '',
    notes: `Dari RFQ ${rfq.id.slice(0, 10)}`,
  }
}

// ---------------------------------------------------------------- Penerimaan
export const listReceipts = () => getStore(KEY_RECEIPTS, [])
export const saveReceipts = list => setStore(KEY_RECEIPTS, list)

// Normalisasi PO lama (format sebelum alur bertahap): status 'Diterima' lama
// berarti sudah diterima penuh, dan receivedQty mengikuti qty.
export function normalizePO(po) {
  const items = (po.items || []).map(l => ({
    ...l,
    qty: +l.qty || 0,
    cost: +l.cost || 0,
    receivedQty: l.receivedQty == null
      ? (po.status === 'Diterima' ? (+l.qty || 0) : 0)
      : (+l.receivedQty || 0),
  }))
  let status = po.status
  if (status === 'Diterima') status = 'Diterima Penuh'
  if (!PO_STATUSES.includes(status)) status = 'Draft'
  return { ...po, items, status, isDropship: !!po.isDropship, salesOrderId: po.salesOrderId || '' }
}

export function poReceivedQty(po, productId) {
  const line = (po.items || []).find(l => l.productId === productId)
  return line ? (+line.receivedQty || 0) : 0
}

export function poRemainingQty(po, productId) {
  const line = (po.items || []).find(l => l.productId === productId)
  return line ? Math.max(0, (+line.qty || 0) - (+line.receivedQty || 0)) : 0
}

export function derivePOStatus(po) {
  if (po.status === 'Dibatalkan' || po.status === 'Selesai') return po.status
  const total = (po.items || []).reduce((s, l) => s + (+l.qty || 0), 0)
  const received = (po.items || []).reduce((s, l) => s + (+l.receivedQty || 0), 0)
  if (total > 0 && received >= total) return 'Diterima Penuh'
  if (received > 0) return 'Diterima Sebagian'
  return po.status === 'Terkirim' ? 'Terkirim' : 'Draft'
}

// Catat penerimaan barang untuk satu PO.
// receivedLines: [{productId, qty}] — qty dibatasi sisa yang belum diterima.
// Mengembalikan { db, po, receipt } — pemanggil wajib saveDB(db) + simpan receipt.
// Stok HANYA bertambah di sini. PO dropship: barang TIDAK masuk stok, melainkan
// tercatat terkirim ke pelanggan pada sales order terkait (tk_sales_orders).
export function receivePO(db, poId, receivedLines, { note = '' } = {}) {
  const poIdx = (db.purchases || []).findIndex(p => p.id === poId)
  if (poIdx < 0) throw new Error('PO tidak ditemukan')
  const po = normalizePO(db.purchases[poIdx])
  if (po.status === 'Dibatalkan' || po.status === 'Selesai') throw new Error('PO sudah ' + po.status.toLowerCase())

  const cleanLines = receivedLines
    .map(l => ({ productId: l.productId, qty: Math.min(+l.qty || 0, poRemainingQty(po, l.productId)) }))
    .filter(l => l.qty > 0)
  if (!cleanLines.length) throw new Error('Tidak ada barang yang diterima')

  const items = po.items.map(l => {
    const rec = cleanLines.find(c => c.productId === l.productId)
    return rec ? { ...l, receivedQty: (+l.receivedQty || 0) + rec.qty } : l
  })
  const updatedPO = { ...po, items, status: derivePOStatus({ ...po, items }) }

  const receipt = {
    id: uid('rcv'),
    poId,
    supplierId: po.supplierId,
    date: todayISO(),
    items: cleanLines.map(l => {
      const line = po.items.find(i => i.productId === l.productId)
      return { productId: l.productId, qty: l.qty, cost: line ? line.cost : 0 }
    }),
    total: cleanLines.reduce((s, l) => {
      const line = po.items.find(i => i.productId === l.productId)
      return s + l.qty * (line ? line.cost : 0)
    }, 0),
    isDropship: updatedPO.isDropship,
    salesOrderId: updatedPO.salesOrderId || '',
    note,
  }

  let nextDb = { ...db, purchases: db.purchases.map((p, i) => i === poIdx ? updatedPO : p) }

  if (updatedPO.isDropship && updatedPO.salesOrderId) {
    // Dropship: barang langsung ke pelanggan, TIDAK masuk stok.
    markSalesOrderDropshipDelivered(updatedPO.salesOrderId, receipt.id)
  } else {
    // Stok masuk lewat fungsi stock.js (milik Inventori): ubah stok produk
    // SEKALIGUS catat stock move tipe 'purchase' (key tk_stock_moves) dan
    // entri audit 'terima' per produk (stok lama → baru, ref PO ini).
    nextDb = applyStockChanges(nextDb, cleanLines.map(l => ({
      productId: l.productId,
      qty: l.qty,
      type: 'purchase',
      ref: po.id,
      auditEntity: 'pembelian',
      auditEntityId: po.id,
      from: db.suppliers.find(s => s.id === po.supplierId)?.name || '',
      note: note || 'Penerimaan pembelian',
    })))
    // applyStockChanges menyimpan move lewat setStore (bisa ke key terpisah
    // atau ke field DB utama, tergantung erpModulesStore). Gabungkan move
    // terbaru ke nextDb supaya tidak tertimpa saat pemanggil saveDB(nextDb).
    nextDb = { ...nextDb, tk_stock_moves: getStockMoves() }
  }

  // Entri ringkas tingkat PO (di samping entri per produk dari
  // applyStockChanges): siapa menerima apa, status PO sebelum → sesudah.
  const stockOf = (d, pid) => Number(d.products.find(p => p.id === pid)?.stock) || 0
  const nameOf = pid => db.products.find(p => p.id === pid)?.name || pid
  logAction({
    action: 'terima', entity: 'pembelian', entityId: po.id,
    detail: `Terima barang PO ${po.id.slice(0, 10)} dari ${db.suppliers.find(s => s.id === po.supplierId)?.name || 'Umum'}${updatedPO.isDropship ? ' (dropship — langsung ke pelanggan, tanpa masuk stok)' : ''} · ${cleanLines.map(l => `${nameOf(l.productId)} +${l.qty} (stok ${stockOf(db, l.productId)} → ${stockOf(nextDb, l.productId)})`).join(', ')}`,
    before: { status: po.status, totalDiterima: (po.items || []).reduce((s, l) => s + (+l.receivedQty || 0), 0) },
    after: { status: updatedPO.status, totalDiterima: (updatedPO.items || []).reduce((s, l) => s + (+l.receivedQty || 0), 0), penerimaan: receipt.id },
  })

  saveReceipts([receipt, ...listReceipts()])
  return { db: nextDb, po: updatedPO, receipt }
}

export function sendPO(db, poId) {
  const before = (db.purchases || []).find(p => p.id === poId)
  const purchases = (db.purchases || []).map(p =>
    p.id === poId && p.status === 'Draft' ? { ...normalizePO(p), status: 'Terkirim' } : p)
  const after = purchases.find(p => p.id === poId)
  if (before && after && before.status !== after.status) {
    logAction({
      action: 'ubah', entity: 'pembelian', entityId: poId,
      detail: `PO ${poId.slice(0, 10)} dikirim ke pemasok`,
      before: { status: before.status }, after: { status: after.status },
    })
  }
  return { ...db, purchases }
}

export function cancelPO(db, poId) {
  const before = (db.purchases || []).find(p => p.id === poId)
  const purchases = (db.purchases || []).map(p => {
    if (p.id !== poId) return p
    const po = normalizePO(p)
    if (po.status === 'Diterima Penuh' || po.status === 'Selesai') return p
    return { ...po, status: 'Dibatalkan' }
  })
  const after = purchases.find(p => p.id === poId)
  if (before && after && normalizePO(before).status !== after.status) {
    logAction({
      action: 'batal', entity: 'pembelian', entityId: poId,
      detail: `PO ${poId.slice(0, 10)} dibatalkan`,
      before: { status: normalizePO(before).status }, after: { status: after.status },
    })
  }
  return { ...db, purchases }
}

export function completePO(db, poId) {
  const before = (db.purchases || []).find(p => p.id === poId)
  const purchases = (db.purchases || []).map(p => {
    if (p.id !== poId) return p
    const po = normalizePO(p)
    return po.status === 'Diterima Penuh' ? { ...po, status: 'Selesai' } : p
  })
  const after = purchases.find(p => p.id === poId)
  if (before && after && normalizePO(before).status !== after.status) {
    logAction({
      action: 'ubah', entity: 'pembelian', entityId: poId,
      detail: `PO ${poId.slice(0, 10)} ditandai Selesai`,
      before: { status: normalizePO(before).status }, after: { status: after.status },
    })
  }
  return { ...db, purchases }
}

// ---------------------------------------------------------------- Sales order (dropship)
// Dibaca dari tk_sales_orders (milik pekerja Sales & CRM). Kalau key itu belum
// ada, fallback ke tk_sales (format SalesCRM saat ini) agar dropship tetap jalan.
export function listSalesOrders() {
  const orders = getStore('tk_sales_orders', [])
  if (orders.length) return orders
  return getStore('tk_sales', [])
}

function markSalesOrderDropshipDelivered(salesOrderId, receiptId) {
  for (const key of ['tk_sales_orders', 'tk_sales']) {
    const orders = getStore(key, [])
    const idx = orders.findIndex(o => o.id === salesOrderId)
    if (idx >= 0) {
      orders[idx] = { ...orders[idx], dropshipDelivered: true, dropshipReceiptId: receiptId }
      setStore(key, orders)
      return
    }
  }
}

// ---------------------------------------------------------------- Harga pemasok
export const listSupplierPrices = () => getStore(KEY_SUPPLIER_PRICES, [])
export const saveSupplierPrices = list => setStore(KEY_SUPPLIER_PRICES, list)

// Harga baru ditambahkan sebagai catatan baru (riwayat lama tetap tersimpan).
export function upsertSupplierPrice({ supplierId, productId, price, minQty = 1, validUntil = '' }) {
  const rec = {
    id: uid('sp'), supplierId, productId,
    price: +price || 0, minQty: +minQty || 1, validUntil,
    createdAt: new Date().toISOString(),
  }
  const list = listSupplierPrices()
  saveSupplierPrices([rec, ...list])
  return rec
}

export function isPriceValid(rec) {
  if (!rec.validUntil) return true
  return rec.validUntil >= todayISO()
}

// Harga termurah yang masih berlaku untuk satu produk (saran saat buat PO/RFQ).
export function cheapestPriceFor(productId) {
  const valid = listSupplierPrices().filter(r => r.productId === productId && isPriceValid(r))
  if (!valid.length) return null
  return valid.reduce((best, r) => (r.price < best.price ? r : best))
}

// Harga terakhir per pemasok untuk satu produk (dipakai ringkasan di Pemasok).
export function latestPriceFor(supplierId, productId) {
  const rows = listSupplierPrices()
    .filter(r => r.supplierId === supplierId && r.productId === productId)
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
  return rows[0] || null
}

export function priceHistoryFor(productId) {
  return listSupplierPrices()
    .filter(r => r.productId === productId)
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
}

// Saran reorder dari pekerja Inventori (tk_reorder_suggestions). Bentuk tiap
// saran: { productId, qty } — field lain ditoleransi (suggestedQty/qty,
// product/productId). Mengembalikan [] kalau key belum ada.
export function listReorderSuggestions() {
  return getStore('tk_reorder_suggestions', []).map(s => ({
    productId: s.productId || s.product?.id || s.id || '',
    qty: +s.qty || +s.suggestedQty || +s.needQty || 1,
    reason: s.reason || s.note || '',
    raw: s,
  })).filter(s => s.productId)
}

// ---------------------------------------------------------------- Vendor bill
export const listBills = () => getStore(KEY_VENDOR_BILLS, [])
export const saveBills = list => setStore(KEY_VENDOR_BILLS, list)

export function billPaidAmount(bill) {
  return (bill.payments || []).reduce((s, p) => s + (+p.amount || 0), 0)
}

export function deriveBillStatus(bill) {
  const paid = billPaidAmount(bill)
  if (paid >= bill.total && bill.total > 0) return 'Lunas'
  if (bill.dueDate && bill.dueDate < todayISO() && paid < bill.total) return 'Jatuh Tempo'
  if (paid > 0) return 'Sebagian'
  return 'Belum Dibayar'
}

// Buat tagihan dari porsi PO yang sudah diterima tapi belum ditagih.
// ppnRate: 0 s.d. 1 — diambil dari pengaturan toko (db.settings.ppn) bila ada.
export function createBillFromPO(po, { dueDate = '', ppnRate = 0, note = '' } = {}) {
  const bills = listBills()
  const billedQty = {}
  bills.filter(b => b.poId === po.id).forEach(b => {
    (b.items || []).forEach(l => { billedQty[l.productId] = (billedQty[l.productId] || 0) + (+l.qty || 0) })
  })
  const items = (po.items || [])
    .map(l => ({ productId: l.productId, qty: Math.max(0, (+l.receivedQty || 0) - (billedQty[l.productId] || 0)), cost: +l.cost || 0 }))
    .filter(l => l.qty > 0)
  if (!items.length) throw new Error('Tidak ada barang diterima yang belum ditagih untuk PO ini')

  const subtotal = items.reduce((s, l) => s + l.qty * l.cost, 0)
  const ppn = Math.round(subtotal * ppnRate)
  const bill = {
    id: uid('bill'),
    poId: po.id,
    supplierId: po.supplierId,
    date: todayISO(),
    dueDate,
    items,
    subtotal,
    ppn,
    total: subtotal + ppn,
    payments: [],
    note,
  }
  saveBills([bill, ...bills])
  appendJournal({
    memo: `Tagihan pemasok ${bill.id.slice(0, 10)} (PO ${po.id.slice(0, 10)})`,
    ref: bill.id,
    lines: [
      { account: ACCOUNTS.PERSEDIAAN, accountName: ACCOUNT_NAMES[ACCOUNTS.PERSEDIAAN], debit: subtotal, credit: 0 },
      ...(ppn > 0 ? [{ account: ACCOUNTS.PPN_MASUKAN, accountName: ACCOUNT_NAMES[ACCOUNTS.PPN_MASUKAN], debit: ppn, credit: 0 }] : []),
      { account: ACCOUNTS.HUTANG_USAHA, accountName: ACCOUNT_NAMES[ACCOUNTS.HUTANG_USAHA], debit: 0, credit: subtotal + ppn },
    ],
  })
  return bill
}

// Bayar tagihan sebagian/penuh. method: 'Kas' | 'Bank'.
export function payBill(billId, { amount, method = 'Kas', note = '' }) {
  const amt = +amount || 0
  if (amt <= 0) throw new Error('Jumlah bayar harus lebih dari 0')
  const bills = listBills()
  const bill = bills.find(b => b.id === billId)
  if (!bill) throw new Error('Tagihan tidak ditemukan')
  if (amt > bill.total - billPaidAmount(bill)) throw new Error('Jumlah bayar melebihi sisa tagihan')
  const payment = { id: uid('pay'), date: todayISO(), amount: amt, method, note }
  const updated = { ...bill, payments: [...(bill.payments || []), payment] }
  saveBills(bills.map(b => b.id === billId ? updated : b))
  const cashAccount = method === 'Bank' ? ACCOUNTS.BANK : ACCOUNTS.KAS
  appendJournal({
    memo: `Bayar tagihan ${bill.id.slice(0, 10)} (${method})`,
    ref: bill.id,
    lines: [
      { account: ACCOUNTS.HUTANG_USAHA, accountName: ACCOUNT_NAMES[ACCOUNTS.HUTANG_USAHA], debit: amt, credit: 0 },
      { account: cashAccount, accountName: ACCOUNT_NAMES[cashAccount], debit: 0, credit: amt },
    ],
  })
  return updated
}

// ---------------------------------------------------------------- Jurnal
export const listJournal = () => getStore(KEY_JOURNAL, [])

export function appendJournal({ memo, ref, lines }) {
  const entry = {
    id: uid('jrn'),
    date: todayISO(),
    memo,
    ref: ref || '',
    source: 'purchase',
    lines: lines.map(l => ({ account: l.account, accountName: l.accountName, debit: +l.debit || 0, credit: +l.credit || 0 })),
  }
  setStore(KEY_JOURNAL, [entry, ...listJournal()])
  return entry
}
