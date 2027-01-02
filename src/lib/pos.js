// Logika POS: sesi kasir, retur, loyalitas, kupon, gift card, tahan order,
// hutang pelanggan (bayar nanti), dan jurnal penjualan.
// Semua data disimpan di localStorage via getStore/setStore (erpModulesStore).
// TIDAK ada data contoh / angka hardcode sebagai data nyata — daftar kosong
// berarti memang belum ada data; semua aturan angka di bawah adalah konstanta
// bernama (aturan toko) yang bisa diubah di satu tempat ini.
import { getStore, setStore } from './erpModulesStore.js'
import { uid } from './store.js'

export const POS_KEYS = {
  sessions: 'tk_pos_sessions',
  returns: 'tk_pos_returns',
  coupons: 'tk_coupons',
  loyalty: 'tk_loyalty',
  held: 'tk_held_orders',
  giftCards: 'tk_gift_cards',
  deletedCoupons: 'tk_deleted_coupons',
  deletedGiftCards: 'tk_deleted_gift_cards',
  journal: 'tk_journal',
  receivables: 'tk_pos_receivables',
}

// --- Aturan loyalitas (aturan toko, bukan data transaksi) ---
export const LOYALTY_EARN_PER = 10000 // Rp belanja per 1 poin
export const LOYALTY_POINT_VALUE = 100 // 1 poin = Rp 100 saat ditukar

// --- Kode akun standar (dipakai jurnal POS) ---
export const ACCOUNTS = {
  kas: { code: '1100', name: 'Kas' },
  bank: { code: '1110', name: 'Bank' },
  saldoMarketplace: { code: '1120', name: 'Saldo Marketplace' },
  piutang: { code: '1200', name: 'Piutang Usaha' },
  persediaan: { code: '1300', name: 'Persediaan' },
  bahanBaku: { code: '1310', name: 'Persediaan Bahan Baku' },
  pendapatan: { code: '4100', name: 'Pendapatan Penjualan' },
  pendapatanJasa: { code: '4200', name: 'Pendapatan Jasa' },
  uangMuka: { code: '1400', name: 'Uang Muka Diterima' },
  ppn: { code: '2200', name: 'PPN Keluaran' },
  hpp: { code: '5100', name: 'HPP' },
  bebanOperasional: { code: '5200', name: 'Beban Operasional' },
  biayaMarketplace: { code: '5210', name: 'Biaya Admin Marketplace' },
  bebanRusak: { code: '5220', name: 'Beban Barang Rusak' },
  giftCard: { code: '2100', name: 'Utang Gift Card' },
}

const today = () => new Date().toISOString().slice(0, 10)
const nowIso = () => new Date().toISOString()

// ============================== SESI KASIR ==============================
export const listSessions = () => getStore(POS_KEYS.sessions, [])
export const getOpenSession = () => listSessions().find(s => s.status === 'open') || null

export function openSession({ cashier, openingCash }) {
  if (getOpenSession()) return { ok: false, message: 'Masih ada sesi kasir yang terbuka. Tutup dulu sebelum buka sesi baru.' }
  const s = {
    id: uid('SES-'), cashier: cashier || 'Kasir',
    openedAt: nowIso(), closedAt: null,
    openingCash: Number(openingCash) || 0,
    cashSales: 0, nonCashSales: 0, totalSales: 0, txCount: 0,
    cashReturns: 0, status: 'open',
    closingCash: null, expectedCash: null, difference: null,
  }
  const all = listSessions()
  setStore(POS_KEYS.sessions, [s, ...all])
  return { ok: true, session: s }
}

// Catat penjualan ke sesi yang sedang terbuka (dipanggil saat checkout).
// amount: { cash, nonCash, total } — cash = porsi tunai yang masuk laci.
export function addSessionSale(sessionId, { cash = 0, nonCash = 0, total = 0 } = {}) {
  const all = listSessions()
  const s = all.find(x => x.id === sessionId)
  if (!s || s.status !== 'open') return null
  s.cashSales += Number(cash) || 0
  s.nonCashSales += Number(nonCash) || 0
  s.totalSales += Number(total) || 0
  s.txCount += 1
  setStore(POS_KEYS.sessions, all)
  return s
}

// Catat retur tunai ke sesi terbuka (mengurangi kas yang seharusnya ada).
export function addSessionCashReturn(sessionId, amount) {
  const all = listSessions()
  const s = all.find(x => x.id === sessionId)
  if (!s || s.status !== 'open') return null
  s.cashReturns += Number(amount) || 0
  setStore(POS_KEYS.sessions, all)
  return s
}

export function closeSession(sessionId, closingCash) {
  const all = listSessions()
  const s = all.find(x => x.id === sessionId)
  if (!s) return { ok: false, message: 'Sesi tidak ditemukan.' }
  if (s.status !== 'open') return { ok: false, message: 'Sesi ini sudah ditutup.' }
  const expected = (s.openingCash || 0) + (s.cashSales || 0) - (s.cashReturns || 0)
  s.closingCash = Number(closingCash) || 0
  s.expectedCash = expected
  s.difference = s.closingCash - expected
  s.closedAt = nowIso()
  s.status = 'closed'
  setStore(POS_KEYS.sessions, all)
  return { ok: true, session: s }
}

// ============================== RETUR / REFUND ==============================
export const listReturns = () => getStore(POS_KEYS.returns, [])

// items: [{ productId, name, qty, price }] — harga per item saat dijual.
// total & hpp dihitung dari items; pemanggil yang mengembalikan stok.
export function recordReturn({ txId, customerId = null, customerName = '', items, reason = '', cashier = '', method = 'cash', hpp = 0, hppGood = null, hppDamaged = 0 }) {
  const total = items.reduce((s, i) => s + (i.price || 0) * (i.qty || 0), 0)
  const r = {
    id: uid('RTN-'), txId, customerId, customerName,
    items, total, hpp: Number(hpp) || 0, hppGood: hppGood == null ? (Number(hpp) || 0) : Number(hppGood) || 0, hppDamaged: Number(hppDamaged) || 0,
    reason, cashier, method, date: nowIso(),
  }
  setStore(POS_KEYS.returns, [r, ...listReturns()])
  return r
}

// Jumlah item yang sudah diretur dari satu transaksi (per produk+varian;
// item lama tanpa varian memakai kunci productId saja, seperti dulu).
export function returnedQtyByTx(txId) {
  const map = {}
  listReturns().filter(r => r.txId === txId).forEach(r => {
    r.items.forEach(i => {
      const key = i.variantId ? `${i.productId}::${i.variantId}` : i.productId
      map[key] = (map[key] || 0) + (i.qty || 0)
    })
  })
  return map
}

// ============================== LOYALITAS ==============================
export const listLoyalty = () => getStore(POS_KEYS.loyalty, [])
export const getLoyalty = customerId =>
  listLoyalty().find(l => l.customerId === customerId) || null

export function earnPoints(customerId, customerName, amount) {
  if (!customerId || !amount || amount <= 0) return null
  const points = Math.floor(amount / LOYALTY_EARN_PER)
  if (points <= 0) return getLoyalty(customerId)
  const all = listLoyalty()
  const row = all.find(l => l.customerId === customerId)
  if (row) { if (row.id == null) row.id = `loy-${customerId}`; row.points += points; row.customerName = customerName || row.customerName; row.updatedAt = nowIso() }
  else all.push({ id: `loy-${customerId}`, customerId, customerName: customerName || '', points, updatedAt: nowIso() })
  setStore(POS_KEYS.loyalty, all)
  return { points, balance: (row ? row.points : points) }
}

// Kurangi poin (penukaran atau pembatalan poin dari retur). points bisa negatif
// lewat adjustPoints; redeemPoints hanya untuk penukaran jadi diskon.
export function adjustPoints(customerId, delta) {
  const all = listLoyalty()
  const row = all.find(l => l.customerId === customerId)
  if (!row) return null
  row.points = Math.max(0, row.points + delta)
  row.updatedAt = nowIso()
  setStore(POS_KEYS.loyalty, all)
  return row
}

export function redeemPoints(customerId, points) {
  const row = getLoyalty(customerId)
  const available = row?.points || 0
  const use = Math.min(Math.max(0, Math.floor(points) || 0), available)
  if (use <= 0) return { ok: false, message: 'Poin tidak mencukupi atau belum ada poin.', discount: 0, pointsUsed: 0 }
  adjustPoints(customerId, -use)
  return { ok: true, discount: use * LOYALTY_POINT_VALUE, pointsUsed: use }
}

// ============================== KUPON ==============================
// Bentuk kupon (dipakai bersama pekerja Website — key tk_coupons sama):
// { id, code, type:'percent'|'fixed', value, minPurchase, expiresAt,
//   usageLimit, usedCount, active }
export const listDeletedCoupons = () => getStore(POS_KEYS.deletedCoupons, [])
export const listCoupons = () => {
  const terhapus = new Set(listDeletedCoupons().filter(e => e?.id != null).map(e => String(e.id)))
  return getStore(POS_KEYS.coupons, []).filter(c => !terhapus.has(String(c?.id)))
}

export function createCoupon({ code, type = 'percent', value, minPurchase = 0, expiresAt = '', usageLimit = null }) {
  const clean = String(code || '').trim().toUpperCase()
  if (!clean) return { ok: false, message: 'Kode kupon wajib diisi.' }
  if (listCoupons().some(c => c.code === clean)) return { ok: false, message: `Kupon ${clean} sudah ada.` }
  if (type === 'percent' && (Number(value) <= 0 || Number(value) > 100)) return { ok: false, message: 'Diskon persen harus 1–100.' }
  if (type === 'fixed' && Number(value) <= 0) return { ok: false, message: 'Nominal diskon harus lebih dari 0.' }
  const c = {
    id: uid('CPN-'), code: clean, type,
    value: Number(value), minPurchase: Number(minPurchase) || 0,
    expiresAt: expiresAt || null,
    usageLimit: usageLimit ? Number(usageLimit) : null,
    usedCount: 0, active: true, createdAt: nowIso(),
  }
  setStore(POS_KEYS.coupons, [c, ...listCoupons()])
  return { ok: true, coupon: c }
}

export function validateCoupon(code, subtotal) {
  const clean = String(code || '').trim().toUpperCase()
  const c = listCoupons().find(x => x.code === clean)
  if (!c) return { ok: false, message: 'Kupon tidak ditemukan.' }
  if (!c.active) return { ok: false, message: 'Kupon sudah tidak aktif.' }
  if (c.expiresAt && today() > c.expiresAt) return { ok: false, message: 'Kupon sudah kedaluwarsa.' }
  if (c.usageLimit != null && (c.usedCount || 0) >= c.usageLimit) return { ok: false, message: 'Batas pakai kupon sudah habis.' }
  if ((subtotal || 0) < (c.minPurchase || 0)) return { ok: false, message: `Minimal belanja ${c.minPurchase.toLocaleString('id-ID')} untuk kupon ini.` }
  const discount = c.type === 'percent'
    ? Math.round((subtotal || 0) * c.value / 100)
    : Math.min(c.value, subtotal || 0)
  return { ok: true, coupon: c, discount }
}

export function markCouponUsed(couponId) {
  const all = listCoupons()
  const c = all.find(x => x.id === couponId)
  if (!c) return
  c.usedCount = (c.usedCount || 0) + 1
  setStore(POS_KEYS.coupons, all)
}

export function setCouponActive(couponId, active) {
  const all = listCoupons()
  const c = all.find(x => x.id === couponId)
  if (!c) return
  c.active = !!active
  setStore(POS_KEYS.coupons, all)
}

// Hapus kupon (2026-12-23): baris hilang dari daftar/kasir/etalase, penanda
// tk_deleted_coupons ikut sinkron cloud supaya kupon tidak hidup lagi dari
// perangkat/backup lama (pola deletedProducts). Transaksi lama yang memakai
// kupon ini tetap terbaca (kode + potongan tersimpan di transaksi).
export function deleteCoupon(couponId) {
  const all = listCoupons()
  const c = all.find(x => x.id === couponId)
  if (!c) return { ok: false, message: 'Kupon tidak ditemukan.' }
  const penanda = [...listDeletedCoupons().filter(e => String(e?.id) !== String(c.id)),
    { id: c.id, code: c.code, usedCount: c.usedCount || 0, at: nowIso() }]
  setStore(POS_KEYS.deletedCoupons, penanda)
  setStore(POS_KEYS.coupons, all.filter(x => x.id !== couponId))
  return { ok: true, coupon: c }
}

// ============================== GIFT CARD ==============================
export const listDeletedGiftCards = () => getStore(POS_KEYS.deletedGiftCards, [])
export const listGiftCards = () => {
  const terhapus = new Set(listDeletedGiftCards().filter(e => e?.id != null).map(e => String(e.id)))
  return getStore(POS_KEYS.giftCards, []).filter(g => !terhapus.has(String(g?.id)))
}

// Hapus gift card: pola sama dengan kupon — penanda ikut sinkron, riwayat
// transaksi yang pernah memakai saldonya tetap terbaca.
export function deleteGiftCard(giftCardId) {
  const all = listGiftCards()
  const g = all.find(x => x.id === giftCardId)
  if (!g) return { ok: false, message: 'Gift card tidak ditemukan.' }
  const penanda = [...listDeletedGiftCards().filter(e => String(e?.id) !== String(g.id)),
    { id: g.id, code: g.code, balance: g.balance || 0, at: nowIso() }]
  setStore(POS_KEYS.deletedGiftCards, penanda)
  setStore(POS_KEYS.giftCards, all.filter(x => x.id !== giftCardId))
  return { ok: true, giftCard: g }
}
export const getGiftCardByCode = code =>
  listGiftCards().find(g => g.code === String(code || '').trim().toUpperCase()) || null

export function createGiftCard({ code, balance }) {
  const clean = String(code || '').trim().toUpperCase()
  if (!clean) return { ok: false, message: 'Kode gift card wajib diisi.' }
  if (getGiftCardByCode(clean)) return { ok: false, message: `Gift card ${clean} sudah ada.` }
  if (Number(balance) <= 0) return { ok: false, message: 'Saldo awal harus lebih dari 0.' }
  const g = { id: uid('GC-'), code: clean, balance: Number(balance), active: true, createdAt: nowIso() }
  setStore(POS_KEYS.giftCards, [g, ...listGiftCards()])
  return { ok: true, giftCard: g }
}

// Aktif/nonaktif gift card (2026-12-23, menu admin Kupon & Gift Card).
// Gift card lama tanpa field active dianggap aktif.
export function setGiftCardActive(giftCardId, active) {
  const all = listGiftCards()
  const g = all.find(x => x.id === giftCardId)
  if (!g) return
  g.active = !!active
  setStore(POS_KEYS.giftCards, all)
}

// Pakai sebagian / seluruh saldo. Mengembalikan jumlah yang benar-benar terpakai.
export function useGiftCard(code, amount) {
  const g = getGiftCardByCode(code)
  if (!g) return { ok: false, message: 'Gift card tidak ditemukan.', used: 0 }
  if (g.active === false) return { ok: false, message: 'Gift card sudah tidak aktif.', used: 0 }
  const used = Math.min(g.balance, Math.max(0, Number(amount) || 0))
  if (used <= 0) return { ok: false, message: 'Saldo gift card sudah habis.', used: 0 }
  const all = listGiftCards()
  const row = all.find(x => x.id === g.id)
  row.balance -= used
  setStore(POS_KEYS.giftCards, all)
  return { ok: true, used, remaining: row.balance }
}

// ============================== TAHAN ORDER ==============================
export const listHeld = () => getStore(POS_KEYS.held, [])

// cart: [{ productId, qty, isBundle }] — produk diambil ulang dari db saat dipanggil.
export function holdOrder({ cart, customerId = null, customerName = '', note = '' }) {
  if (!cart?.length) return { ok: false, message: 'Keranjang masih kosong.' }
  const h = {
    id: uid('HLD-'), items: cart?.map(l => ({ productId: l.p.id, ...(l.variant ? { variantId: l.variant.id, variantName: l.variant.name } : {}), qty: l.qty, isBundle: !!l.p.isBundle, rack: l.rack || '' })),
    customerId, customerName, note, createdAt: nowIso(),
  }
  setStore(POS_KEYS.held, [h, ...listHeld()])
  return { ok: true, held: h }
}

export function removeHeld(id) {
  setStore(POS_KEYS.held, listHeld().filter(h => h.id !== id))
}

// ============================== HUTANG PELANGGAN (BAYAR NANTI) ==============================
export const listReceivables = () => getStore(POS_KEYS.receivables, [])

export function recordReceivable({ txId, customerId, customerName, total, cashier = '' }) {
  const r = {
    id: uid('AR-'), txId, customerId, customerName,
    total: Number(total) || 0, paid: 0, status: 'Belum lunas',
    cashier, createdAt: nowIso(), paidAt: null,
  }
  setStore(POS_KEYS.receivables, [r, ...listReceivables()])
  return r
}

export function markReceivablePaid(id) {
  const all = listReceivables()
  const r = all.find(x => x.id === id)
  if (!r || r.status === 'Lunas') return null
  r.paid = r.total
  r.status = 'Lunas'
  r.paidAt = nowIso()
  setStore(POS_KEYS.receivables, all)
  return r
}

// ============================== JURNAL (tk_journal) ==============================
export const listJournal = () => getStore(POS_KEYS.journal, [])

export function appendJournal(entry) {
  const e = { id: uid('JRN-'), date: nowIso(), source: 'pos', ...entry }
  setStore(POS_KEYS.journal, [e, ...listJournal()])
  return e
}

// Bentuk entri: { id, date, memo, ref, source:'pos',
//   lines:[{ account, accountName, debit, credit }] }
// pays: [{ method, paid }] — method: cash|qris|transfer|debit|giftcard|later
// hpp: total harga pokok penjualan (0 = baris HPP dilewati, jurnal tetap seimbang).
export function buildSaleJournal({ tx, pays = [], hpp = 0, hppTanpaStok = null }) {
  // HPP produk tanpa stok (cafe dibuat sendiri) TIDAK mengkredit
  // Persediaan barang jadi 1300 — modal per porsi berasal dari bahan
  // baku (1310). Bila pemanggil tidak memberi rincian, turunkan dari
  // snapshot item transaksi (trackStock:false + cost).
  const revenue = Math.max(0, (tx.sub || 0) - (tx.couponDiscount || 0) - (tx.loyaltyDiscount || 0))
  const lines = []
  pays.forEach(p => {
    const amt = Number(p.paid) || 0
    if (amt <= 0) return
    if (p.method === 'cash') lines.push({ account: ACCOUNTS.kas.code, accountName: ACCOUNTS.kas.name, debit: amt, credit: 0 })
    else if (p.method === 'giftcard') lines.push({ account: ACCOUNTS.giftCard.code, accountName: ACCOUNTS.giftCard.name, debit: amt, credit: 0 })
    else if (p.method === 'later') lines.push({ account: ACCOUNTS.piutang.code, accountName: ACCOUNTS.piutang.name, debit: amt, credit: 0 })
    else lines.push({ account: ACCOUNTS.bank.code, accountName: ACCOUNTS.bank.name, debit: amt, credit: 0 })
  })
  if (revenue > 0) lines.push({ account: ACCOUNTS.pendapatan.code, accountName: ACCOUNTS.pendapatan.name, debit: 0, credit: revenue })
  // Deposit sewa BUKAN pendapatan — kewajiban yang dikembalikan saat
  // barang kembali (akun 1400 Uang Muka Diterima). Tanpa baris ini jurnal
  // sewa tidak seimbang sebesar deposit (debit = fee + pajak + deposit,
  // kredit hanya fee + pajak). HPP sengaja 0 untuk sewa (pemanggil
  // mengoper hpp: 0): barangnya kembali ke stok, bukan terjual.
  if ((tx.rentalDeposit || 0) > 0) lines.push({ account: ACCOUNTS.uangMuka.code, accountName: ACCOUNTS.uangMuka.name, debit: 0, credit: Math.round(tx.rentalDeposit) })
  if ((tx.tax || 0) > 0) lines.push({ account: ACCOUNTS.ppn.code, accountName: ACCOUNTS.ppn.name, debit: 0, credit: tx.tax })
  const hppTotal = Math.round(Number(hpp) || 0)
  const hppCafe = Math.min(hppTotal, Math.round(Number(hppTanpaStok == null
    ? (tx.items || []).filter(i => i.trackStock === false).reduce((a, i) => a + (Number(i.cost) || 0) * (Number(i.qty) || 0), 0)
    : hppTanpaStok) || 0))
  const hppStok = hppTotal - hppCafe
  if (hppTotal > 0) lines.push({ account: ACCOUNTS.hpp.code, accountName: ACCOUNTS.hpp.name, debit: hppTotal, credit: 0 })
  if (hppStok > 0) lines.push({ account: ACCOUNTS.persediaan.code, accountName: ACCOUNTS.persediaan.name, debit: 0, credit: hppStok })
  if (hppCafe > 0) lines.push({ account: ACCOUNTS.bahanBaku.code, accountName: ACCOUNTS.bahanBaku.name, debit: 0, credit: hppCafe })
  return { memo: `Penjualan POS ${tx.id} — ${tx.customerName || 'Umum'}`, ref: tx.id, source: 'pos', lines }
}

export function buildReturnJournal({ ret, hpp = 0, hppGood = null, hppDamaged = 0 }) {
  const lines = []
  const taxPortion = 0 // PPN retur dicatat pekerja Keuangan bila diperlukan; di sini pokok saja
  void taxPortion
  if ((ret.total || 0) > 0) lines.push({ account: ACCOUNTS.pendapatan.code, accountName: ACCOUNTS.pendapatan.name, debit: ret.total, credit: 0 })
  const acct = ret.method === 'cash' ? ACCOUNTS.kas : ACCOUNTS.bank
  if ((ret.total || 0) > 0) lines.push({ account: acct.code, accountName: acct.name, debit: 0, credit: ret.total })
  // Layak jual: HPP kembali ke Persediaan. Rusak/cacat: nilai barang
  // hilang, direklasifikasi ke Beban Barang Rusak (bukan Persediaan).
  const good = Math.round(hppGood == null ? (Number(hpp) || 0) : Number(hppGood) || 0)
  const damaged = Math.round(Number(hppDamaged) || 0)
  // Retur layak jual produk tanpa stok kembali ke Bahan Baku 1310,
  // bukan Persediaan barang jadi. Rincian dari snapshot item retur.
  const goodCafe = Math.min(good, Math.round((ret.items || [])
    .filter(i => i.trackStock === false && i.condition !== 'damaged')
    .reduce((a, i) => a + (Number(i.cost) || 0) * (Number(i.qty) || 0), 0)))
  if (good - goodCafe > 0) {
    lines.push({ account: ACCOUNTS.persediaan.code, accountName: ACCOUNTS.persediaan.name, debit: good - goodCafe, credit: 0 })
    lines.push({ account: ACCOUNTS.hpp.code, accountName: ACCOUNTS.hpp.name, debit: 0, credit: good - goodCafe })
  }
  if (goodCafe > 0) {
    lines.push({ account: ACCOUNTS.bahanBaku.code, accountName: ACCOUNTS.bahanBaku.name, debit: goodCafe, credit: 0 })
    lines.push({ account: ACCOUNTS.hpp.code, accountName: ACCOUNTS.hpp.name, debit: 0, credit: goodCafe })
  }
  if (damaged > 0) {
    lines.push({ account: ACCOUNTS.bebanRusak.code, accountName: ACCOUNTS.bebanRusak.name, debit: damaged, credit: 0 })
    lines.push({ account: ACCOUNTS.hpp.code, accountName: ACCOUNTS.hpp.name, debit: 0, credit: damaged })
  }
  return { memo: `Retur POS ${ret.id} (transaksi ${ret.txId})`, ref: ret.id, source: 'pos', lines }
}

// Jurnal konfirmasi "Diterima" reservasi marketplace — selalu seimbang:
//   debit  Saldo Marketplace 1120 (uang yang benar-benar diterima, diinput
//          manual di dialog konfirmasi; default = bruto − fee)
//   debit  Biaya Admin Marketplace 5210 (fee marketplace, bila > 0)
//   debit  Beban Operasional 5200 (selisih bila diterima < bruto − fee:
//          potongan lain marketplace, mis. ongkir yang ditanggung penjual)
//   kredit Pendapatan Penjualan 4100 (bruto)
//   kredit Pendapatan Jasa 4200 (kelebihan bila diterima > bruto − fee)
//   + baris HPP bila hpp > 0 (Debit 5100 / Kredit 1300, seperti penjualan
//     POS — pemanggil menghitung hpp dari harga beli rata-rata).
// selisih = gross − fee − received. Melempar Error bila tidak seimbang
// (appendJournal tidak memvalidasi, jadi builder yang menjaga).
export function buildReservationReceivedJournal({ reservation, fee = 0, received = 0, hpp = 0 } = {}) {
  const gross = Math.round(Number(reservation?.gross) || 0)
  const f = Math.round(Number(fee) || 0)
  const recv = Math.round(Number(received) || 0)
  if (gross <= 0) throw new Error('Bruto reservasi harus lebih dari Rp 0')
  if (recv <= 0) throw new Error('Uang diterima harus lebih dari Rp 0')
  if (f < 0) throw new Error('Fee tidak boleh negatif')
  const selisih = gross - f - recv
  const lines = []
  lines.push({ account: ACCOUNTS.saldoMarketplace.code, accountName: ACCOUNTS.saldoMarketplace.name, debit: recv, credit: 0 })
  if (f > 0) lines.push({ account: ACCOUNTS.biayaMarketplace.code, accountName: ACCOUNTS.biayaMarketplace.name, debit: f, credit: 0 })
  if (selisih > 0) lines.push({ account: ACCOUNTS.bebanOperasional.code, accountName: ACCOUNTS.bebanOperasional.name, debit: selisih, credit: 0 })
  lines.push({ account: ACCOUNTS.pendapatan.code, accountName: ACCOUNTS.pendapatan.name, debit: 0, credit: gross })
  if (selisih < 0) lines.push({ account: ACCOUNTS.pendapatanJasa.code, accountName: ACCOUNTS.pendapatanJasa.name, debit: 0, credit: -selisih })
  const hppTotal = Math.round(Number(hpp) || 0)
  if (hppTotal > 0) {
    lines.push({ account: ACCOUNTS.hpp.code, accountName: ACCOUNTS.hpp.name, debit: hppTotal, credit: 0 })
    lines.push({ account: ACCOUNTS.persediaan.code, accountName: ACCOUNTS.persediaan.name, debit: 0, credit: hppTotal })
  }
  const d = lines.reduce((s, l) => s + (l.debit || 0), 0)
  const c = lines.reduce((s, l) => s + (l.credit || 0), 0)
  if (d !== c) throw new Error(`Jurnal reservasi tidak seimbang: debit ${d} ≠ kredit ${c}`)
  return {
    memo: `Penjualan marketplace ${reservation?.id || ''} — ${reservation?.marketplaceName || ''} ${reservation?.orderNo || ''}`.trim(),
    ref: reservation?.id || '', source: 'reservasi-marketplace', lines,
  }
}

// Jurnal pengembalian sewa — selalu seimbang:
//   debit  Uang Muka Diterima (deposit penuh — kewajiban lunas)
//   kredit Kas (deposit yang dikembalikan tunai, bila ada)
//   kredit Bank (deposit yang dikembalikan non-tunai, bila ada)
//   kredit Pendapatan Jasa (denda telat yang ditahan dari deposit)
//   debit  Piutang Usaha (sisa denda bila denda > deposit — belum dibayar)
// refund = max(0, deposit − denda); shortfall = max(0, denda − deposit).
export function buildRentalReturnJournal({ rental, fine = 0, refundCash = 0, refundNonCash = 0, shortfall = 0 } = {}) {
  const lines = []
  const deposit = Math.round(Number(rental?.deposit) || 0)
  const f = Math.round(Number(fine) || 0)
  const rc = Math.round(Number(refundCash) || 0)
  const rnc = Math.round(Number(refundNonCash) || 0)
  const sh = Math.round(Number(shortfall) || 0)
  if (deposit > 0) lines.push({ account: ACCOUNTS.uangMuka.code, accountName: ACCOUNTS.uangMuka.name, debit: deposit, credit: 0 })
  if (rc > 0) lines.push({ account: ACCOUNTS.kas.code, accountName: ACCOUNTS.kas.name, debit: 0, credit: rc })
  if (rnc > 0) lines.push({ account: ACCOUNTS.bank.code, accountName: ACCOUNTS.bank.name, debit: 0, credit: rnc })
  if (f > 0) lines.push({ account: ACCOUNTS.pendapatanJasa.code, accountName: ACCOUNTS.pendapatanJasa.name, debit: 0, credit: f })
  if (sh > 0) lines.push({ account: ACCOUNTS.piutang.code, accountName: ACCOUNTS.piutang.name, debit: sh, credit: 0 })
  return { memo: `Pengembalian sewa ${rental?.id || ''} — deposit ${deposit}${f > 0 ? `, denda ${f}` : ''}`, ref: rental?.id || '', source: 'pos', lines }
}
