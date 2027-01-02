import { useState, useMemo, useRef, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { loadDB, saveDB, rp, effPrice, uid, ppnRateOf, formatPpnRate } from '../lib/store.js'
import { getStore, setStore } from '../lib/erpModulesStore.js'
import { applyStockChanges, getStockMoves, recordStockMoves, currentUserName } from '../lib/stock.js'
import { adjustRacksForDelta, allocateRacks, applyRackAlloc, allocateReturn, normalizeRacks, racksToText, reconcileRacksToStock } from '../lib/racks.js'
import { Card } from './Dashboard.jsx'
import { BarcodeScannerModal } from '../components/BarcodeScannerModal.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog.jsx'
import { toast } from '@/components/ui/use-toast.jsx'
import { logAction } from '../lib/audit.js'
import { getBusinessMode, getTables, lineUnitPrice, lineDimDetail, isDimensional, calcPrintPricing, BUSINESS_MODE_LABELS, rentalRateOf, rentalDepositOf, isRentable, rentalDaysOf, rentalDueDate } from '../lib/businessMode.js'
import { nextNumber, createSalesOrder, updateSalesOrder } from '../lib/crm.js'
import { waLink } from '../lib/marketing.js'
import { formatRibuan, digitSaja } from '../lib/formFormat.js'
import { getAverageCost } from '../lib/inventory.js'
import ProductPhoto from '../components/ProductPhoto.jsx'
import { variantsOf, variantById, productStock, stockFor, basePriceFor, cartLineKey, applyVariantDelta, lineName, tanpaStok, modalPerPorsi } from '../lib/variants.js'
import { stockForBranch, productBranchStock, branchStockOf, activeBranch } from '../lib/branches.js'
import {
  getOpenSession, listSessions, openSession, closeSession, addSessionSale, addSessionCashReturn,
  listReturns, recordReturn, returnedQtyByTx,
  validateCoupon, markCouponUsed,
  getGiftCardByCode, useGiftCard,
  getLoyalty, earnPoints, redeemPoints, adjustPoints,
  listHeld, holdOrder, removeHeld, POS_KEYS,
  listReceivables, recordReceivable, markReceivablePaid,
  appendJournal, buildSaleJournal, buildReturnJournal,
  LOYALTY_EARN_PER, LOYALTY_POINT_VALUE,
} from '../lib/pos.js'
import { cekKuponServer, cekGiftServer, tebusKuponServer, adaSesiKuponServer } from '../lib/kuponServer.js'
import {
  ShoppingCart, Package, Banknote, CreditCard, Smartphone, Landmark, Search,
  CheckCircle2, TriangleAlert, Ban, Plus, Minus, ScanBarcode, X, Clock3, RotateCcw,
  Ticket, Star, Pause, Play, Wallet, Printer, History, Loader2, Check,
} from 'lucide-react'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'

const METHODS = [
  ['cash', 'Tunai', Banknote],
  ['qris', 'QRIS', Smartphone],
  ['transfer', 'Transfer', Landmark],
  ['debit', 'Debit', CreditCard],
]
const METHOD_LABEL = Object.fromEntries(METHODS.map(([k, l]) => [k, l]))

// HPP per baris: pakai harga rata-rata dari pekerja Inventori bila modulnya
// sudah ada; kalau belum, pakai harga beli produk bila ada, kalau tidak ada
// HPP = 0 dan baris HPP dilewati (jurnal tetap seimbang). Checkout tidak
// pernah gagal karena bagian ini.
async function calcHpp(cart, db) {
  // getAverageCost diimpor statis dari lib/inventory.js (modul sudah ada dan
  // dipakai modul lain, jadi dynamic import tidak memecah chunk).
  let total = 0
  const perItem = {}
  for (const l of cart) {
    let cost = 0
    // Produk tanpa stok (cafe): HPP = modal per porsi persis, AVCO
    // dilewati (tidak ada persediaan barang jadi untuk dirata-rata).
    if (!l.p.isBundle && tanpaStok(l.p)) {
      cost = modalPerPorsi(l.p, l.variant || null)
      perItem[cartLineKey(l.p.id, l.variant?.id)] = cost
      total += cost * l.qty
      continue
    }
    // Harga beli varian (bila diisi) lebih spesifik daripada AVCO produk.
    if (l.variant && Number(l.variant.buyPrice) > 0) cost = Number(l.variant.buyPrice)
    if (!cost) {
      try {
        if (typeof getAverageCost === 'function') cost = Number(await getAverageCost(l.p.id, db)) || 0
      } catch { cost = 0 }
    }
    if (!cost && !l.p.isBundle) cost = Number(l.p.cost ?? l.p.buyPrice ?? 0) || 0
    if (!cost && l.p.isBundle) {
      // Paket: HPP = jumlah HPP komponennya
      for (const comp of l.p.items || []) {
        const cp = (db.products || []).find(x => x.id === comp.productId)
        let cc = cp && tanpaStok(cp) ? modalPerPorsi(cp) : 0
        if (!cc && !(cp && tanpaStok(cp))) {
          try { if (typeof getAverageCost === 'function') cc = Number(await getAverageCost(comp.productId, db)) || 0 } catch { cc = 0 }
          if (!cc && cp) cc = Number(cp.cost ?? cp.buyPrice ?? 0) || 0
        }
        cost += cc * (comp.qty || 0)
      }
    }
    perItem[cartLineKey(l.p.id, l.variant?.id)] = cost
    total += cost * l.qty
  }
  return { total: Math.round(total), perItem }
}

// Stok yang bisa dijual untuk satu baris keranjang (2026-11-29, N2).
// Produk biasa = stok fisik. Paket = yang paling membatasi antara stok
// paket itu sendiri dan stok komponennya (komponen X butuh N per paket).
export function availableQty(p, products = [], variantId = null, branchId = null) {
  if (!p) return 0
  // Tanpa stok = dibuat saat dipesan, tidak pernah habis.
  if (!p.isBundle && tanpaStok(p)) return Infinity
  if (!p.isBundle) return branchId ? stockForBranch(p, variantId, branchId) : stockFor(p, variantId)
  let avail = p.stock == null ? Infinity : Number(p.stock) || 0
  for (const comp of p.items || []) {
    const need = Number(comp.qty) || 0
    if (need <= 0) continue
    const cp = products.find(x => x.id === comp.productId)
    if (cp && tanpaStok(cp)) continue // komponen cafe tidak membatasi paket
    avail = Math.min(avail, Math.floor((branchId ? productBranchStock(cp, branchId) : productStock(cp)) / need))
  }
  return avail === Infinity ? Infinity : Math.max(0, avail)
}

// Catat penjualan ke Sales CRM. Pakai createSalesOrder dari pekerja Sales &
// CRM bila sudah ada; kalau belum, tulis langsung ke tk_sales dengan bentuk
// yang sama seperti SalesCRM.jsx. Checkout tidak pernah gagal karena ini.
async function recordSalesOrder({ tx, cashier }) {
  const fallback = () => {
    const orders = getStore('tk_sales', [])
    const so = {
      id: `SO-${Date.now().toString().slice(-4)}`,
      customer: tx.customerName || 'Umum',
      date: new Date().toISOString().split('T')[0],
      total: tx.total, status: 'Done', salesPerson: cashier || 'Kasir',
      source: 'pos', ref: tx.id,
    }
    setStore('tk_sales', [so, ...orders])
    return so
  }
  try {
    if (typeof createSalesOrder === 'function') {
      // createSalesOrder selalu membuat SO berstatus 'Quotation' dan
      // menghitung total dari lines + tax — jadi setelah dibuat, samakan
      // status jadi Done dan total ke total akhir POS (setelah kupon/poin).
      const so = await createSalesOrder({
        customer: tx.customerName || 'Umum', customerId: tx.customerId || null,
        customerName: tx.customerName || 'Umum',
        date: new Date().toISOString().split('T')[0],
        lines: (tx.items || []).map(i => ({ productId: i.productId, ...(i.variantId ? { variantId: i.variantId, variantName: i.variantName || '' } : {}), name: lineName(i.name, i.variantName), qty: i.qty, price: i.price, discount: 0 })),
        tax: tx.tax || 0, source: 'pos', salesPerson: cashier || 'Kasir',
        ref: tx.id,
      })
      if (so && typeof updateSalesOrder === 'function') {
        return updateSalesOrder(so.id, { status: 'Done', total: tx.total, ref: tx.id })
      }
      return so
    }
    return fallback()
  } catch { return fallback() }
}

// Teks alokasi rak satu baris keranjang ("Rak B: 2 · Rak A: 1") — dipakai
// pratinjau di baris keranjang dan tampilan "Diambil dari" di panel retur.
function rackAllocText(p, qty, rack) {
  const a = allocateRacks(p?.racks, qty, rack || '')
  return a.length ? racksToText(a) : ''
}

export default function POS({ mode } = {}) {
  const [db, setDb] = useState(loadDB())
  const [cart, setCart] = useState([])
  const [method, setMethod] = useState('cash')
  const [paid, setPaid] = useState('')
  // Anti klik dobel tombol Bayar + spinner/centang; uang diterima tampil
  // berkelompok ribuan, state mentah digit (Number(paid) tetap benar).
  const [payState, setPayState] = useState('') // '' | 'proses' | 'sukses'
  const payGuard = useRef(false)
  const [paidTersentuh, setPaidTersentuh] = useState(false)
  const [done, setDone] = useState(null)
  // Struk penutup sesi (2026-11-29): ditampilkan setelah tutup sesi berhasil.
  const [closedSession, setClosedSession] = useState(null)
  // Struk retur (bukti fisik): tampil sesudah retur + cetak ulang riwayat.
  const [returnReceipt, setReturnReceipt] = useState(null)
  const [q, setQ] = useState('')
  const [scanning, setScanning] = useState(false)
  // Produk bervarian yang sedang dipilih variannya (dialog pemilih).
  const [variantPicker, setVariantPicker] = useState(null)
  const warnedLow = useRef({})
  const warnedOut = useRef({})

  // --- data POS (sesi, retur, kupon, loyalitas, tahan order, hutang) ---
  const [posData, setPosData] = useState(() => ({
    session: getOpenSession(), sessions: listSessions(), returns: listReturns(),
    held: listHeld(), receivables: listReceivables(),
  }))
  const refreshPos = () => setPosData({
    session: getOpenSession(), sessions: listSessions(), returns: listReturns(),
    held: listHeld(), receivables: listReceivables(),
  })
  const session = posData.session

  // --- mode usaha (lapisan tipis di atas POS yang sudah ada) ---
  const businessMode = getBusinessMode(db.settings)
  const isCafe = businessMode === 'cafe'
  const isPrint = businessMode === 'percetakan'
  const isRental = businessMode === 'rental'
  // Durasi sewa (hari) — satu durasi untuk seluruh keranjang sewa.
  const [rentalDays, setRentalDays] = useState(1)
  const tables = isCafe ? getTables(db) : []
  const [tableId, setTableId] = useState('')
  const selectedTable = tables.find(t => t.id === tableId) || null
  // Harga satuan satu baris menurut mode usaha (grosir otomatis / per m² /
  // sewa: tarif/hari × durasi). dims per baris (l.lengthM/l.widthM)
  // meng-override dimensi produk.
  const unitOf = l => isRental
    ? rentalRateOf(l.p) * rentalDaysOf(rentalDays)
    : lineUnitPrice(l.p, l.qty, businessMode, db.settings, { lengthM: l.lengthM ?? l.p.lengthM, widthM: l.widthM ?? l.p.widthM }, l.variant || null)
  const dimOf = l => lineDimDetail(l.p, businessMode, db.settings, { lengthM: l.lengthM ?? l.p.lengthM, widthM: l.widthM ?? l.p.widthM })

  // --- pelanggan & promo di keranjang ---
  const [customerId, setCustomerId] = useState('')
  const [customerQuery, setCustomerQuery] = useState('')
  const [customerOpen, setCustomerOpen] = useState(false)
  const [customerHighlight, setCustomerHighlight] = useState(0)
  const customer = db.customers?.find(c => c.id === customerId) || null
  // Pencarian pelanggan kasir: nama, nomor HP (0812… / +62812… sama),
  // email, dan ID. Hasil terdekat (awalan nama/HP) naik duluan.
  const customerMatches = useMemo(() => {
    const q = customerQuery.trim().toLowerCase()
    const qDigits = q.replace(/\D/g, '').replace(/^62/, '0')
    const rows = (db.customers || []).map(c => {
      const name = String(c.name || '').toLowerCase()
      const phone = String(c.phone || '').replace(/\D/g, '').replace(/^62/, '0')
      const hay = `${name} ${String(c.email || '').toLowerCase()} ${String(c.id || '').toLowerCase()}`
      let score = -1
      if (!q) score = 2
      else if (name.startsWith(q) || (qDigits && phone.startsWith(qDigits))) score = 0
      else if (hay.includes(q) || (qDigits && phone.includes(qDigits))) score = 1
      return { c, score }
    }).filter(r => r.score >= 0)
    rows.sort((a, b) => a.score - b.score || String(a.c.name || '').localeCompare(String(b.c.name || ''), 'id'))
    return rows.map(r => r.c)
  }, [db.customers, customerQuery])
  const pickCustomer = id => {
    setCustomerId(id || '')
    setCustomerQuery('')
    setCustomerOpen(false)
    setCustomerHighlight(0)
    setRedeemInput('')
    setPayLater(false)
  }
  const loyaltyRow = customerId ? getLoyalty(customerId) : null
  const [couponCode, setCouponCode] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState(null) // { coupon, discount }
  const [giftCode, setGiftCode] = useState('')
  // Gift card dicek ke server (daftar kode tidak ada di perangkat
  // karyawan); mode lokal tanpa sesi cloud jatuh ke data lokal.
  const [giftServer, setGiftServer] = useState(null) // { code, balance } | { code, message }
  useEffect(() => {
    const code = giftCode.trim()
    if (!code) { setGiftServer(null); return }
    let batal = false
    const t = setTimeout(async () => {
      const hasil = await cekGiftServer(code)
      if (!batal && hasil) setGiftServer(hasil.ok ? { code: hasil.code, balance: hasil.balance } : { code, message: hasil.message })
    }, 600)
    return () => { batal = true; clearTimeout(t) }
  }, [giftCode])
  const giftLokal = giftCode ? getGiftCardByCode(giftCode) : null
  const giftCard = giftServer && giftServer.code === giftCode.trim()
    ? (giftServer.message ? { code: giftCode.trim(), active: false, balance: 0, message: giftServer.message } : { code: giftServer.code, active: true, balance: giftServer.balance, dariServer: true })
    : giftLokal
  const [redeemInput, setRedeemInput] = useState('')
  const [payLater, setPayLater] = useState(false)

  // --- panel bawah & modal ---
  const [panel, setPanel] = useState('sesi')
  const [openSesiModal, setOpenSesiModal] = useState(false)
  const [closeSesiModal, setCloseSesiModal] = useState(false)
  // Nama kasir terisi otomatis dari akun login (2026-12-10): karyawan ->
  // nama pegawai, admin -> 'Admin'. Tetap bisa diubah manual (prefill,
  // bukan kunci mati) — sesi hanya menyimpan string nama ini.
  const [cashierName, setCashierName] = useState(() => currentUserName(db) || (mode === 'kasir' ? 'Kasir' : 'Admin'))
  // Chip/panel Kupon & Gift Card dihapus dari kasir (2026-12-23, admin
  // maupun karyawan): kode hanya dimasukkan manual dari pelanggan lewat
  // kolom di keranjang, daftar kode aktif tidak ditampilkan di kasir.
  const isKasirMode = mode === 'kasir'
  const sessionEmp = (()=>{try{const s=JSON.parse(localStorage.getItem('tk_session')||'null');return db.employees?.find(e=>e.id===s?.employeeId)}catch{return null}})()
  const [branchId,setBranchId]=useState(()=>sessionEmp?.branchId||activeBranch(db)?.id)
  const branch=db.branches?.find(b=>b.id===branchId)||activeBranch(db)
  const [openingCash, setOpeningCash] = useState('')
  const [closingCash, setClosingCash] = useState('')
  const [heldNote, setHeldNote] = useState('')
  const [returnTxId, setReturnTxId] = useState('')
  const [returnQty, setReturnQty] = useState({})
  const [returnReason, setReturnReason] = useState('')
  const [returnCondition, setReturnCondition] = useState({}) // per item: 'good'|'damaged'

  const handleScan = (code) => {
    // SKU varian cocok persis = langsung varian itu; SKU produk bervarian
    // membuka pemilih varian (lewat addP).
    let p = null; let variant = null
    for (const x of db.products) {
      const v = variantsOf(x).find(vv => vv.sku && vv.sku === code)
      if (v) { p = x; variant = v; break }
    }
    if (!p) p = db.products.find(x => x.barcode === code || x.code === code || x.sku === code)
    if (p) {
      addP(p, variant)
      if (variant || !variantsOf(p).length) toast({ title: `Ditambahkan: ${lineName(p.name, variant?.name)}` })
    } else {
      toast({ title: 'Produk tidak ditemukan', description: `Kode: ${code}`, variant: 'destructive' })
    }
    setScanning(false)
  }

  const [splitOn, setSplitOn] = useState(false)
  // Split fleksibel: daftar baris { key, method, amount } — tiap baris satu
  // metode (Tunai/QRIS/Transfer/Debit, unik per baris) + nominal isi-sendiri.
  // Gift card & bayar-nanti tetap di luar split seperti sebelumnya.
  const [splitRows, setSplitRows] = useState([])
  const toggleSplit = on => {
    setSplitOn(on)
    if (on) {
      const second = METHODS.find(([k]) => k !== method)?.[0] || 'qris'
      setSplitRows([
        { key: uid('sr'), method, amount: '' },
        { key: uid('sr'), method: second, amount: '' },
      ])
    }
  }
  const ppnOn = db.settings?.ppnOn
  const ppnRate = ppnRateOf(db.settings)
  const sub = cart.reduce((s, l) => s + unitOf(l) * l.qty, 0)
  // Diskon produk: selisih harga jual vs harga satuan akhir per baris.
  // Baris berdimensi (percetakan) tidak dihitung sebagai diskon — harga
  // per m²-nya memang bisa di atas harga satuan produk.
  // Mode sewa: tidak ada diskon produk (harga = tarif sewa per hari).
  const disc = isRental ? 0 : cart.reduce((s, l) => s + (isPrint && isDimensional(l.p) ? 0 : (basePriceFor(l.p, l.variant) - unitOf(l)) * l.qty), 0)
  const couponDisc = isRental ? 0 : (appliedCoupon ? Math.min(appliedCoupon.discount, sub) : 0)
  const redeemPts = Math.min(
    Math.max(0, Math.floor(Number(redeemInput) || 0)),
    loyaltyRow?.points || 0,
  )
  const loyaltyDisc = isRental ? 0 : Math.min(redeemPts * LOYALTY_POINT_VALUE, Math.max(0, sub - couponDisc))
  // PPN dihitung dari subtotal SETELAH diskon kupon & poin (TK1-C2-F1):
  // sebelumnya PPN dihitung dari sub sebelum diskon, jadi pajak membengkak
  // saat ada kupon/poin. Cap kupon/poin di atas memakai sub (bukan
  // sub + PPN) supaya tidak sirkular dengan PPN yang baru ini.
  const tax = ppnOn ? Math.round(Math.max(0, sub - couponDisc - loyaltyDisc) * ppnRate / 100) : 0
  const totalAfterDisc = Math.max(0, sub + tax - couponDisc - loyaltyDisc)
  const giftPreview = isRental ? 0 : (giftCard && giftCard.active !== false ? Math.min(giftCard.balance, totalAfterDisc) : 0)
  // Sewa: deposit ditagih di muka di atas biaya sewa + PPN (bukan diskon).
  const rentalDepositTotal = isRental ? cart.reduce((s, l) => s + rentalDepositOf(l.p) * l.qty, 0) : 0
  const total = totalAfterDisc - giftPreview + rentalDepositTotal // jumlah yang harus dibayar (setelah gift card)
  // --- split fleksibel: jumlah & sisa live ---
  const splitSum = splitRows.reduce((s, r) => s + (Number(r.amount) || 0), 0)
  const splitNonCash = splitRows.filter(r => r.method !== 'cash').reduce((s, r) => s + (Number(r.amount) || 0), 0)
  const splitHasCash = splitRows.some(r => r.method === 'cash')
  const splitRest = Math.max(0, total - splitSum)
  // Porsi tunai dari tagihan = total dikurangi porsi non-tunai. Bila nominal
  // tunai yang diketik melebihi porsi ini, kelebihannya jadi kembalian
  // (bukan bagian jurnal) — sama seperti uang tunai di pembayaran tunggal.
  const splitAppliedCash = Math.max(0, total - splitNonCash)
  const change = !splitOn
    ? Math.max(0, (Number(paid) || 0) - total)
    : splitHasCash ? Math.max(0, (Number(paid) || 0) - splitAppliedCash) : 0
  const paidValid = payLater
    ? !!customerId
    : splitOn
      ? splitRows.length > 0
        && splitRows.every(r => Number(r.amount) > 0)
        && splitSum >= total
        && splitNonCash <= total
        && (splitHasCash || splitSum <= total)
        && (!splitHasCash || (Number(paid) || 0) >= splitAppliedCash)
      : (method === 'cash' ? (Number(paid) || 0) >= total : true)

  const list = useMemo(() => {
    const s = q.toLowerCase().trim()
    if (!s) return [...db.products, ...db.bundles?.map(b => ({ ...b, isBundle: true }))]
    // Cari juga ke code / barcode / SKU, bukan cuma nama (pola Inventory.jsx).
    return [...db.products, ...db.bundles?.map(b => ({ ...b, isBundle: true }))].filter(p =>
      p.name.toLowerCase().includes(s)
      || (p.code || '').toLowerCase().includes(s)
      || (p.barcode || '').toLowerCase().includes(s)
      || (p.sku || '').toLowerCase().includes(s)
      || variantsOf(p).some(v => v.name.toLowerCase().includes(s) || (v.sku || '').toLowerCase().includes(s)))
  }, [db, q])

  const notifyStock = (p, variant = null) => {
    if (p.isBundle || tanpaStok(p)) return
    const now = Date.now()
    const stok = variant ? branchStockOf(variant,branchId) : productBranchStock(p,branchId)
    const nama = lineName(p.name, variant?.name)
    const key = cartLineKey(p.id, variant?.id)
    if (stok === 0) {
      if (!warnedOut.current[key] || now - warnedOut.current[key] > 5000) {
        warnedOut.current[key] = now
        toast({ title: `Stok ${nama} habis`, variant: 'destructive' })
      }
    } else if (!variant && stok <= p.minStock) {
      if (!warnedLow.current[key] || now - warnedLow.current[key] > 5000) {
        warnedLow.current[key] = now
        toast({ title: `Stok ${nama} tinggal ${stok} (min ${p.minStock})` })
      }
    }
  }

  const addP = (p, variant = null) => {
    if (!session) { toast({ title: 'Buka sesi kasir dulu', description: 'Kasir tidak bisa jualan sebelum sesi dibuka.', variant: 'destructive' }); return }
    // Mode sewa: hanya produk bertarif sewa yang bisa masuk keranjang.
    if (isRental && tanpaStok(p)) { toast({ title: `${p.name} tidak bisa disewakan`, description: 'Produk tanpa stok dibuat saat dipesan — tidak ada barang fisik untuk disewa.', variant: 'destructive' }); return }
    if (isRental && !isRentable(p)) { toast({ title: `${p.name} tidak bisa disewakan`, description: 'Isi tarif sewa per hari di Inventaris dulu (kolom Sewa).', variant: 'destructive' }); return }
    // Produk bervarian wajib dipilih variannya dulu (harga + stok per varian).
    const pVariants = p.isBundle ? [] : variantsOf(p)
    if (pVariants.length && !variant) { setVariantPicker(p); return }
    const chosen = variant ? pVariants.find(v => v.id === variant.id) || variant : null
    notifyStock(p, chosen)
    // Jual tidak boleh melebihi stok (2026-11-29): qty di keranjang + 1
    // harus muat di stok yang tersedia (stok varian terpilih bila ada).
    const key = cartLineKey(p.id, chosen?.id)
    const inCart = cart.find(l => cartLineKey(l.p.id, l.variant?.id) === key)?.qty || 0
    const avail = availableQty(p, db.products, chosen?.id || null, branchId)
    if (inCart + 1 > avail) {
      toast({ title: `Stok ${lineName(p.name, chosen?.name)} tidak cukup`, description: `Tersisa ${avail} — tidak bisa tambah lagi.`, variant: 'destructive' })
      return
    }
    setCart(c => {
      const f = c.find(l => cartLineKey(l.p.id, l.variant?.id) === key)
      // Produk berdimensi (percetakan): baris membawa ukuran default produk
      // (bisa diubah per baris di keranjang) — harga per m² dihitung darinya.
      const dims = isPrint && isDimensional(p) ? { lengthM: p.lengthM, widthM: p.widthM } : {}
      return f ? c?.map(l => cartLineKey(l.p.id, l.variant?.id) === key ? { ...l, qty: l.qty + 1 } : l) : [...c, { p, ...(chosen ? { variant: chosen } : {}), qty: 1, rack: '', ...dims }]
    })
  }

  // Tambahan dari command palette (Ctrl+K → + POS): produk yang dipilih
  // palette dikirim lewat ?add=<id>; dibaca saat mount / param berubah,
  // lalu param dibersihkan supaya refresh tidak menambah lagi. Bila sesi
  // kasir belum dibuka, addP menolak dengan toast (perilaku POS yang sama).
  const [searchParams, setSearchParams] = useSearchParams()
  useEffect(() => {
    const id = searchParams.get('add')
    if (!id) return
    setSearchParams({}, { replace: true })
    const p = db.products.find(x => x.id === id)
    if (p) addP(p)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])
  const setQty = (key, qty) => {
    if (qty <= 0) return setCart(c => c.filter(l => cartLineKey(l.p.id, l.variant?.id) !== key))
    const line = cart.find(l => cartLineKey(l.p.id, l.variant?.id) === key)
    if (line) {
      // Jual tidak boleh melebihi stok: tolak qty di atas stok tersedia
      // (stok varian baris ini bila bervarian).
      const avail = availableQty(line.p, db.products, line.variant?.id || null, branchId)
      if (qty > avail) {
        toast({ title: `Stok ${lineName(line.p.name, line.variant?.name)} tidak cukup`, description: `Maksimal ${avail} (tersisa ${avail}).`, variant: 'destructive' })
        return
      }
      if (qty > line.qty && !line.p.isBundle) notifyStock(line.p, line.variant || null)
    }
    setCart(c => c?.map(l => cartLineKey(l.p.id, l.variant?.id) === key ? { ...l, qty } : l))
  }

  const applyCoupon = async () => {
    // Server dulu: daftar kode tidak ada di perangkat karyawan.
    // Null = tidak ada sesi cloud/server tak terjangkau -> lokal.
    const server = await cekKuponServer(couponCode, sub)
    const res = server
      ? (server.ok
        ? { ok: true, coupon: { code: server.code }, discount: server.discount, dariServer: true }
        : { ok: false, message: server.message })
      : validateCoupon(couponCode, sub)
    if (!res.ok) { toast({ title: 'Kupon tidak bisa dipakai', description: res.message, variant: 'destructive' }); return }
    setAppliedCoupon(res)
    toast({ title: `Kupon ${res.coupon.code} dipakai`, description: `Diskon ${rp(res.discount)}` })
  }

  const doOpenSession = () => {
    const res = openSession({ cashier: cashierName.trim() || 'Kasir', openingCash })
    if (!res.ok) { toast({ title: 'Gagal buka sesi', description: res.message, variant: 'destructive' }); return }
    setOpenSesiModal(false); setOpeningCash('')
    refreshPos()
    logAction({
      action: 'buka-sesi', entity: 'sesi-kasir', entityId: res.session.id,
      detail: `Sesi kasir dibuka oleh ${res.session.cashier} · kas awal ${rp(res.session.openingCash)}`,
      before: null, after: { cashier: res.session.cashier, openingCash: res.session.openingCash, status: 'open' },
    })
    toast({ title: 'Sesi kasir dibuka', description: `${res.session.cashier} · kas awal ${rp(res.session.openingCash)}` })
  }

  const doCloseSession = () => {
    const res = closeSession(session.id, closingCash)
    if (!res.ok) { toast({ title: 'Gagal tutup sesi', description: res.message, variant: 'destructive' }); return }
    setCloseSesiModal(false); setClosingCash('')
    refreshPos()
    const s = res.session
    // Tampilkan struk penutup sesi (bukan cuma toast) — datanya dari
    // closeSession (pos.js): kas awal, penjualan tunai/non-tunai, retur,
    // kas seharusnya, kas akhir, selisih, jumlah transaksi.
    setClosedSession(s)
    logAction({
      action: 'tutup-sesi', entity: 'sesi-kasir', entityId: s.id,
      detail: `Sesi kasir ditutup · penjualan ${rp(s.totalSales)} · kas seharusnya ${rp(s.expectedCash)} · selisih ${s.difference >= 0 ? '+' : ''}${rp(s.difference)}`,
      before: { cashier: s.cashier, status: 'open', totalSales: s.totalSales },
      after: { cashier: s.cashier, status: 'closed', totalSales: s.totalSales, closingCash: s.closingCash, expectedCash: s.expectedCash, difference: s.difference },
    })
    toast({ title: 'Sesi ditutup', description: `Kas seharusnya ${rp(s.expectedCash)} · selisih ${s.difference >= 0 ? '+' : ''}${rp(s.difference)}` })
  }

  const doHoldOrder = () => {
    const res = holdOrder({ cart, customerId: customerId || null, customerName: customer?.name || '', note: heldNote })
    if (!res.ok) { toast({ title: 'Gagal menahan order', description: res.message, variant: 'destructive' }); return }
    // Simpan mode usaha pada order tertahan (TK1-C3-F1): harga per baris
    // tergantung mode (retail/cafe/percetakan/rental) — tanpa mode, recall
    // setelah ganti mode akan menghitung ulang harga secara diam-diam.
    // holdOrder (pos.js) belum menyimpan mode, jadi tempel di sini lewat
    // key yang sama; gagal menempel tidak menggagalkan tahan order.
    try {
      const heldId = res.held?.id
      if (heldId) setStore(POS_KEYS.held, listHeld().map(h => h.id === heldId ? { ...h, businessMode } : h))
    } catch { /* abaikan */ }
    setCart([]); setHeldNote(''); setPaid(''); setSplitRows([]); setSplitOn(false)
    setAppliedCoupon(null); setCouponCode(''); setGiftCode(''); setGiftServer(null); setRedeemInput(''); setPayLater(false)
    refreshPos()
    toast({ title: 'Order ditahan', description: 'Panggil lagi dari panel Order Tertahan.' })
  }

  const doRecallHeld = (h) => {
    if (cart.length) { toast({ title: 'Keranjang masih terisi', description: 'Selesaikan atau tahan dulu keranjang saat ini.', variant: 'destructive' }); return }
    // Mode usaha berubah sejak order ditahan (TK1-C3-F1): tolak recall
    // daripada menghitung ulang harga secara diam-diam. Order lama tanpa
    // mode tersimpan tetap bisa dipanggil (kompatibel mundur).
    if (h.businessMode && h.businessMode !== businessMode) {
      toast({ title: 'Mode usaha berubah — order tidak bisa dipanggil', description: `Order ini ditahan dalam mode ${BUSINESS_MODE_LABELS[h.businessMode] || h.businessMode}, sekarang mode ${BUSINESS_MODE_LABELS[businessMode]}. Ganti dulu mode usahanya di Pengaturan supaya harga tidak berubah.`, variant: 'destructive' })
      return
    }
    const all = [...db.products, ...db.bundles?.map(b => ({ ...b, isBundle: true }))]
    const lines = []
    for (const it of h.items) {
      const p = all.find(x => x.id === it.productId)
      if (!p) { toast({ title: `Produk ${it.productId} tidak ditemukan lagi`, description: 'Baris itu dilewati.', variant: 'destructive' }); continue }
      const variant = it.variantId ? variantById(p, it.variantId) : null
      if ((it.variantId && !variant) || (!it.variantId && variantsOf(p).length)) {
        toast({ title: `Varian ${p.name} berubah`, description: 'Baris itu dilewati — tambahkan lagi dan pilih variannya.', variant: 'destructive' }); continue
      }
      lines.push({ p, ...(variant ? { variant } : {}), qty: it.qty, rack: it.rack || '' })
    }
    if (!lines.length) { toast({ title: 'Order tertahan kosong', description: 'Semua produknya sudah tidak ada.', variant: 'destructive' }); return }
    setCart(lines)
    if (h.customerId) setCustomerId(h.customerId)
    removeHeld(h.id)
    refreshPos()
    toast({ title: 'Order dipanggil lagi', description: `${lines.length} baris kembali ke keranjang.` })
  }

  const checkout = async () => {
    if (payGuard.current) return
    payGuard.current = true
    setPayState('proses')
    try { return await checkoutInner() }
    finally { payGuard.current = false; setPayState('') }
  }
  const checkoutInner = async () => {
    if (!cart.length) return
    if (!session) { toast({ title: 'Buka sesi kasir dulu', description: 'Kasir tidak bisa jualan sebelum sesi dibuka.', variant: 'destructive' }); return }
    if (payLater && !customerId) { toast({ title: 'Pilih pelanggan dulu', description: 'Bayar nanti hanya untuk pelanggan yang dipilih.', variant: 'destructive' }); return }
    if (splitOn && splitRows.some(r => !Number(r.amount) || Number(r.amount) <= 0)) { toast({ title: 'Isi nominal tiap baris split dulu', variant: 'destructive' }); return }
    if (splitOn && splitNonCash > total) { toast({ title: 'Nominal non-tunai melebihi total', variant: 'destructive' }); return }
    if (splitOn && !splitHasCash && splitSum > total) { toast({ title: 'Jumlah split melebihi total', description: 'Tanpa baris tunai tidak ada kembalian.', variant: 'destructive' }); return }
    if (splitOn && splitHasCash && (Number(paid) || 0) < splitAppliedCash) { toast({ title: 'Uang tunai belum cukup', description: `Tunai yang harus diterima ${rp(splitAppliedCash)}.`, variant: 'destructive' }); return }
    if (splitOn && splitSum < total) { toast({ title: 'Pembayaran belum cukup', description: `Masih kurang ${rp(total - splitSum)}.`, variant: 'destructive' }); return }
    if (!payLater && !paidValid) { toast({ title: 'Pembayaran belum cukup', variant: 'destructive' }); return }
    // Mode sewa: bayar nanti tidak berlaku (deposit wajib dibayar di muka).
    if (isRental && payLater) { toast({ title: 'Sewa tidak bisa bayar nanti', description: 'Biaya sewa + deposit dibayar di muka.', variant: 'destructive' }); return }
    // Nomor penyewaan (RNT-0001, …) — dipesan di awal supaya ref stok
    // memakai nomor yang sama; nextNumber memuat + menyimpan DB sendiri,
    // jadi pemuatan DB segar di bawah sudah menyertakan counter baru.
    const rentalId = isRental ? nextNumber('RNT', loadDB().rentals || []) : null
    const rentalDue = isRental ? rentalDueDate(rentalDays) : null

    // Validasi akhir lawan DB SEGAR (2026-11-29, N2): stok bisa berubah
    // setelah halaman dimuat — checkout dibatalkan bila ada baris yang
    // melebihi stok, supaya tidak ada penjualan minus.
    const freshForCheck = loadDB()
    const over = []
    for (const l of cart) {
      const fp = l.p.isBundle
        ? (freshForCheck.bundles || []).find(b => b.id === l.p.id)
        : (freshForCheck.products || []).find(p => p.id === l.p.id)
      const avail = fp ? availableQty({ ...fp, isBundle: !!l.p.isBundle }, freshForCheck.products, l.variant?.id || null, branchId) : 0
      if (l.qty > avail) over.push(`${lineName(l.p.name, l.variant?.name)} (minta ${l.qty}, tersisa ${avail})`)
    }
    if (over.length) {
      toast({ title: 'Stok tidak cukup — checkout dibatalkan', description: over.join('; '), variant: 'destructive' })
      return
    }

    const hpp = await calcHpp(cart, db)
    // Alokasi rak per baris (2026-11-30, pilih rak di POS): dihitung dari
    // DB segar supaya yang dikurangi adalah isi rak saat ini, bukan
    // snapshot saat produk dimasukkan ke keranjang. Baris tanpa pilihan
    // (rack '') = FIFO dari rak pertama (perilaku lama). Hanya produk
    // dengan > 1 rak yang dicatat alokasinya — produk satu rak tetap
    // seperti sebelumnya (tanpa jejak rak). Paket: komponen tetap FIFO
    // (tidak ada pilihan rak per komponen).
    const allocByLine = {}
    const remainingRacks = {}
    for (const l of cart) {
      if (l.p.isBundle || tanpaStok(l.p)) continue
      const fp = (freshForCheck.products || []).find(p => p.id === l.p.id)
      if (!fp || normalizeRacks(fp).length <= 1) continue
      // Dua baris varian produk yang sama tidak boleh mengambil rak yang
      // sama dua kali: alokasi dihitung dari sisa rak baris sebelumnya.
      if (!remainingRacks[l.p.id]) remainingRacks[l.p.id] = normalizeRacks(fp).map(r => ({ ...r }))
      const alloc = allocateRacks(remainingRacks[l.p.id], l.qty, l.rack || '')
      if (alloc.length) {
        allocByLine[cartLineKey(l.p.id, l.variant?.id)] = alloc
        remainingRacks[l.p.id] = applyRackAlloc(remainingRacks[l.p.id], alloc.map(a => ({ name: a.name, qty: -a.qty })))
      }
    }
    const txId = uid('t')
    // Kurangi stok lewat applyStockChanges (pekerja Inventori) agar setiap
    // pergerakan tercatat di tk_stock_moves; stok tidak bisa minus.
    // Sewa: barang KELUAR ke penyewa (move 'delivery' → label "Keluar" di
    // Log Barang, ref nomor sewa) — BUKAN penjualan.
    const stockChanges = []
    cart.forEach(l => {
      if (l.p.isBundle) {
        ;(l.p.items || []).filter(comp => { const cp = freshForCheck.products.find(x => x.id === comp.productId); return !(cp && tanpaStok(cp)) }).forEach(comp => stockChanges.push({ productId: comp.productId, qty: -(comp.qty || 0) * l.qty, type: isRental ? 'delivery' : 'sale', ref: isRental ? rentalId : txId, auditEntity: isRental ? 'penyewaan' : 'penjualan', auditEntityId: isRental ? rentalId : txId, ...(isRental ? { auditAction: 'sewa' } : {}) }))
      } else if (!tanpaStok(l.p)) {
        const alloc = allocByLine[cartLineKey(l.p.id, l.variant?.id)]
        stockChanges.push({
          productId: l.p.id, ...(l.variant ? { variantId: l.variant.id, variantName: l.variant.name } : {}), qty: -l.qty, type: isRental ? 'delivery' : 'sale',
          ref: isRental ? rentalId : txId, auditEntity: isRental ? 'penyewaan' : 'penjualan',
          auditEntityId: isRental ? rentalId : txId, ...(isRental ? { auditAction: 'sewa' } : {}),
          // Alokasi rak (bila ada): rak yang dipilih dikurangi dulu,
          // kekurangannya sudah diambil dari rak lain di alloc.
          ...(alloc ? { rackAlloc: alloc.map(a => ({ name: a.name, qty: -a.qty })), note: racksToText(alloc), rackNote: racksToText(alloc) } : {}),
        })
      }
    })
    // Re-base ke DB segar: state `db` halaman ini dimuat saat mount dan bisa
    // basi — sesi kasir (tk_pos_sessions), jurnal, dsb ditulis modul lain
    // setelah mount. Menulis snapshot basi akan MENGHAPUS field tersebut
    // (pernah: sesi kasir hilang setelah checkout, addSessionSale gagal).
    // Pakai DB yang sudah dimuat untuk validasi di atas (masih segar).
    const freshDb = freshForCheck
    let dbAfterStock = freshDb
    try {
      // DEDUP 2026-11-29 (Temuan 6): { audit: false } — applyStockChanges
      // tetap mencatat move per produk ke tk_stock_moves (Log Barang, stok
      // lama → baru), tapi TIDAK menulis entri audit 'jual' per produk.
      // Satu-satunya entri 'jual' transaksi ini adalah ringkasan di bawah
      // (logAction 'jual' entity 'penjualan', 1 per transaksi apa pun
      // jumlah itemnya). Sebelumnya: 1 item = 2 entri, 2 item = 3 entri.
      dbAfterStock = applyStockChanges(freshDb, stockChanges, { audit: false, branchId })
    } catch (e) {
      console.warn('applyStockChanges gagal, pakai pengurangan stok manual:', e)
      // Berurutan per baris (dua varian produk yang sama tetap benar):
      // stok varian berkurang lewat applyVariantDelta, rak mengikuti
      // delta efektif total dan pilihan rak kasir bila ada.
      let prods = freshDb.products
      const kurangi = (productId, qty, variantId, alloc) => {
        prods = prods?.map(p => {
          if (p.id !== productId) return p
          const before = productStock(p)
          let next = { ...p }
          if (variantsOf(p).length) {
            const r = applyVariantDelta(p, variantId || null, -qty)
            next = { ...next, variants: r.variants, stock: r.stock }
          } else {
            next = { ...next, stock: Math.max(0, before - qty) }
          }
          next.racks = alloc
            ? reconcileRacksToStock(applyRackAlloc(p.racks, alloc.map(a => ({ name: a.name, qty: -a.qty }))), next.stock)
            : adjustRacksForDelta(p.racks, next.stock - before)
          return next
        })
      }
      cart.forEach(l => {
        if (l.p.isBundle) (l.p.items || []).forEach(comp => { const cp = freshDb.products.find(x => x.id === comp.productId); if (!(cp && tanpaStok(cp))) kurangi(comp.productId, (comp.qty || 0) * l.qty, null, null) })
        else if (!tanpaStok(l.p)) kurangi(l.p.id, l.qty, l.variant?.id || null, allocByLine[cartLineKey(l.p.id, l.variant?.id)] || null)
      })
      dbAfterStock = { ...freshDb, products: prods }
      // Jalur darurat ini tetap harus berjejak, tapi TANPA entri audit
      // 'jual' per produk (Temuan 6): catat move per produk ke Log Barang
      // saja — entri 'jual' transaksi ini tetap hanya ringkasan di bawah.
      const emergencyMoves = []
      cart.forEach(l => {
        const targets = l.p.isBundle
          ? (l.p.items || []).filter(comp => { const cp = freshDb.products.find(x => x.id === comp.productId); return !(cp && tanpaStok(cp)) }).map(comp => ({ productId: comp.productId, qty: (comp.qty || 0) * l.qty }))
          : tanpaStok(l.p) ? [] : [{ productId: l.p.id, qty: l.qty, variantId: l.variant?.id || null, variantName: l.variant?.name || '' }]
        targets.forEach(t => {
          const bp = freshDb.products.find(p => p.id === t.productId)
          const ap = prods.find(p => p.id === t.productId)
          if (!bp || !ap) return
          const alloc = t.variantId !== undefined && !l.p.isBundle ? allocByLine[cartLineKey(t.productId, t.variantId)] : null
          emergencyMoves.push({ productId: t.productId, ...(t.variantId ? { variantId: t.variantId, variantName: t.variantName } : {}), productName: ap.name, qty: -t.qty, type: 'sale', ref: txId, oldStock: productStock(bp), newStock: productStock(ap), ...(alloc ? { note: racksToText(alloc) } : {}) })
        })
      })
      try { recordStockMoves(emergencyMoves) } catch { /* abaikan: ringkasan tetap tercatat */ }
    }
    const prods = dbAfterStock.products
    prods.filter(p => !tanpaStok(p) && productStock(p) === 0 && productStock(db.products.find(x => x.id === p.id)) > 0).forEach(p => {
      toast({ title: `Stok ${p.name} habis`, variant: 'destructive' })
    })

    const cashier = session.cashier
    const tx = {
      id: txId, date: new Date().toISOString(),
      items: cart?.map(l => ({ productId: l.p.id, ...(l.variant ? { variantId: l.variant.id, variantName: l.variant.name, ...(l.variant.sku ? { variantSku: l.variant.sku } : {}) } : {}), name: l.p.name, qty: l.qty, price: unitOf(l), disc: l.p.discount || 0, isBundle: !!l.p.isBundle, cost: hpp.perItem[cartLineKey(l.p.id, l.variant?.id)] || 0, ...(!l.p.isBundle && tanpaStok(l.p) ? { trackStock: false, stockMode: 'tanpa-stok', modalPerPorsi: modalPerPorsi(l.p, l.variant || null) } : {}), dimDetail: dimOf(l) || undefined, rentalRate: isRental ? rentalRateOf(l.p) : undefined, deposit: isRental ? rentalDepositOf(l.p) : undefined, racks: allocByLine[cartLineKey(l.p.id, l.variant?.id)] || undefined })),
      sub, disc, tax, ppnRate, total: isRental ? total : totalAfterDisc,
      couponCode: appliedCoupon?.coupon.code || null, couponDiscount: couponDisc,
      loyaltyDiscount: loyaltyDisc, loyaltyPointsUsed: redeemPts,
      giftCardCode: giftCard?.code || null, giftCardUsed: giftPreview,
      customerId: customerId || null, customerName: customer?.name || 'Umum',
      cashier, branchId, branchName: branch?.name||'', sessionId: session.id, hpp: isRental ? 0 : hpp.total, hppTanpaStok: isRental ? 0 : cart.filter(l => !l.p.isBundle && tanpaStok(l.p)).reduce((a, l) => a + (hpp.perItem[cartLineKey(l.p.id, l.variant?.id)] || 0) * l.qty, 0),
      tableId: isCafe && selectedTable ? selectedTable.id : null,
      tableName: isCafe && selectedTable ? selectedTable.name : null,
      method: payLater ? 'later' : (splitOn ? 'split' : method),
      payLater,
      // Sewa: penanda + rincian (struk & halaman Penyewaan membacanya).
      rental: isRental || undefined,
      rentalId: rentalId || undefined,
      rentalDays: isRental ? rentalDaysOf(rentalDays) : undefined,
      rentalDueDate: rentalDue || undefined,
      rentalDeposit: isRental ? rentalDepositTotal : undefined,
      rentalFee: isRental ? sub : undefined,
    }
    // Pembayaran per metode (untuk jurnal & struk). Gift card & bayar nanti
    // dicatat sebagai baris pembayaran juga, bukan sebagai diskon.
    let pays
    if (payLater) {
      pays = [{ txId: tx.id, method: 'later', paid: totalAfterDisc, change: 0 }]
    } else if (splitOn) {
      // Satu baris pays per baris split (flag split tetap). Baris tunai
      // dicatat sebesar porsi tunai tagihan — bila nominal tunai yang
      // diketik melebihi porsi itu, selisihnya kembalian, bukan pemasukan.
      let cashLeft = splitAppliedCash
      pays = splitRows.filter(r => Number(r.amount) > 0).map(r => {
        if (r.method === 'cash') {
          const applied = Math.min(Number(r.amount), cashLeft)
          cashLeft -= applied
          return { txId: tx.id, method: 'cash', paid: applied, split: true }
        }
        return { txId: tx.id, method: r.method, paid: Number(r.amount), split: true }
      })
      const firstCash = pays.find(p => p.method === 'cash')
      if (firstCash) { firstCash.tendered = Number(paid) || 0; firstCash.change = change }
    } else {
      // paid = jumlah yang DITERAPKAN ke tagihan (bukan uang tunai yang
      // diserahkan) supaya jurnal seimbang: debit = total tagihan, dan
      // kembalian bukan bagian jurnal. Uang tunai yang diserahkan dicatat
      // terpisah di `tendered` untuk struk.
      pays = [{ txId: tx.id, method, paid: total, tendered: method === 'cash' ? (Number(paid) || total) : total, change: method === 'cash' ? change : 0 }]
    }
    if (giftPreview > 0) pays.push({ txId: tx.id, method: 'giftcard', paid: giftPreview, change: 0 })
    // Retensi 3 bulan: pembayaran ber-id + tanggal supaya merge
    // sinkron tidak membuangnya dan prune mengikuti tx induknya.
    pays = pays.map((p, i) => ({ id: `pay-${tx.id}-${i}`, date: tx.date, ...p }))
    // Tunai yang masuk laci = jumlah tunai yang diterapkan ke tagihan
    // (uang diserahkan dikurangi kembalian). pays[].paid sudah berupa jumlah
    // yang diterapkan, jadi tidak perlu dikurangi kembalian lagi.
    const cashIn = pays.filter(p => p.method === 'cash').reduce((s, p) => s + (Number(p.paid) || 0), 0)

    // Rekaman penyewaan (db.rentals) — satu per transaksi sewa.
    // depositCash = porsi deposit yang dibayar tunai (yang bisa kembali
    // tunai dari laci); sisanya kembali lewat non-tunai.
    const rentalRec = isRental ? {
      id: rentalId, txId: tx.id,
      customerId: customerId || null, customerName: customer?.name || 'Umum',
      items: cart.map(l => ({ productId: l.p.id, ...(l.variant ? { variantId: l.variant.id, variantName: l.variant.name } : {}), name: l.p.name, qty: l.qty, rate: rentalRateOf(l.p), deposit: rentalDepositOf(l.p) })),
      days: rentalDaysOf(rentalDays), dueDate: rentalDue,
      rentedAt: new Date().toISOString(), status: 'active',
      fee: sub, tax, deposit: rentalDepositTotal,
      depositCash: Math.min(cashIn, rentalDepositTotal),
      total, fine: 0, cashier,
    } : null

    const db2 = { ...freshDb, products: dbAfterStock.products, txs: [...(freshDb.txs || []), tx], payments: [...(freshDb.payments || []), ...pays], tk_stock_moves: getStockMoves(), ...(rentalRec ? { rentals: [...(freshDb.rentals || []), rentalRec] } : {}) }
    saveDB(db2); setDb(db2)
    if (isRental) {
      logAction({
        action: 'sewa', entity: 'penyewaan', entityId: rentalId,
        detail: `Sewa ${tx.items.length} item · ${rentalDaysOf(rentalDays)} hari · kembali ${rentalDue} · biaya ${rp(sub)} + deposit ${rp(rentalDepositTotal)} · total ${rp(total)} · pelanggan ${tx.customerName}`,
        before: null,
        after: {
          items: tx.items.map(i => `${i.qty}× ${lineName(i.name, i.variantName)}`),
          hari: rentalDaysOf(rentalDays), kembali: rentalDue,
          biayaSewa: sub, deposit: rentalDepositTotal, pajak: tax, total,
          metode: tx.method, pelanggan: tx.customerName, kasir: cashier,
        },
      })
    } else {
    logAction({
      action: 'jual', entity: 'penjualan', entityId: tx.id,
      detail: `Penjualan ${tx.items.length} item · total ${rp(totalAfterDisc)} · ${tx.payLater ? 'bayar nanti (hutang)' : METHOD_LABEL[method] || method} · pelanggan ${tx.customerName}`,
      before: null,
      after: {
        items: tx.items.map(i => `${i.qty}× ${lineName(i.name, i.variantName)}`),
        subtotal: sub, diskon: disc + couponDisc + loyaltyDisc, pajak: tax, total: totalAfterDisc,
        metode: tx.method, pelanggan: tx.customerName, kasir: cashier,
      },
    })
    }

    // --- integrasi (semua dibungkus agar checkout tidak pernah gagal) ---
    // Sewa: tanpa kupon/gift card/poin/hutang (tidak berlaku untuk sewa)
    // dan tanpa Sales Order CRM (sewa punya catatannya sendiri di
    // db.rentals). Jurnal tetap dicatat — deposit masuk akun Uang Muka
    // Diterima (bukan pendapatan), HPP 0 karena barangnya kembali.
    try {
      if (isRental) {
        appendJournal(buildSaleJournal({ tx, pays, hpp: 0 }))
      } else {
        if (appliedCoupon?.dariServer || giftCard?.dariServer) {
          // Pemakaian dicatat server (usedCount/saldo) — perangkat
          // karyawan tidak memegang daftar kode untuk diubah lokal.
          const tebus = await tebusKuponServer({
            couponCode: appliedCoupon?.dariServer ? appliedCoupon.coupon.code : '',
            giftCode: giftCard?.dariServer && giftPreview > 0 ? giftCard.code : '',
            giftAmount: giftPreview, subtotal: sub,
          })
          if (tebus && !tebus.ok) toast({ title: 'Kupon/gift card gagal ditebus di server', description: tebus.message, variant: 'destructive' })
          if (!appliedCoupon?.dariServer && appliedCoupon) markCouponUsed(appliedCoupon.coupon.id)
          if (!giftCard?.dariServer && giftPreview > 0 && giftCard) useGiftCard(giftCard.code, giftPreview)
        } else {
          if (appliedCoupon) markCouponUsed(appliedCoupon.coupon.id)
          if (giftPreview > 0 && giftCard) useGiftCard(giftCard.code, giftPreview)
        }
        if (redeemPts > 0 && customerId) redeemPoints(customerId, redeemPts)
        if (customerId) {
          const earned = earnPoints(customerId, customer?.name, totalAfterDisc)
          tx.loyaltyEarned = earned?.points || 0
        }
        if (payLater) recordReceivable({ txId: tx.id, customerId, customerName: customer?.name, total: totalAfterDisc, cashier })
        appendJournal(buildSaleJournal({ tx, pays, hpp: hpp.total, hppTanpaStok: tx.hppTanpaStok }))
      }
    } catch (e) { console.warn('Integrasi POS gagal (transaksi tetap tersimpan):', e) }
    if (!isRental) { try { await recordSalesOrder({ tx, cashier }) } catch (e) { console.warn('Sales CRM gagal dicatat:', e) } }
    try { addSessionSale(session.id, { cash: cashIn, nonCash: (isRental ? total : totalAfterDisc) - cashIn, total: isRental ? total : totalAfterDisc }) } catch { /* abaikan */ }
    refreshPos()

    // Centang hijau hanya sesudah transaksi tercatat; struk tampil sesudahnya.
    setPayState('sukses')
    await new Promise(r => setTimeout(r, 700))
    setDone({
      tx, change, paid: payLater ? 0 : (splitOn ? total : (Number(paid) || total)),
      pays, cashier, giftUsed: giftPreview,
      loyaltyEarned: tx.loyaltyEarned || 0,
      loyaltyBalance: customerId ? (getLoyalty(customerId)?.points || 0) : null,
      split: splitOn ? { rows: splitRows.map(r => ({ method: r.method, amount: Number(r.amount) || 0 })), baseMethod: splitRows[0]?.method, method: splitRows[1]?.method, amount: Number(splitRows[0]?.amount) || 0, rest: total - (Number(splitRows[0]?.amount) || 0) } : null,
    })
    setCart([]); setPaid(''); setSplitRows([]); setSplitOn(false)
    setAppliedCoupon(null); setCouponCode(''); setGiftCode(''); setRedeemInput(''); setPayLater(false)
    toast({ title: isRental ? 'Penyewaan berhasil' : 'Transaksi berhasil', description: isRental ? `${tx.items.length} item · ${rentalDaysOf(rentalDays)} hari · kembali ${rentalDue} · ${rp(total)}` : splitOn ? `${rp(totalAfterDisc)} · split ${splitRows.map(r => METHOD_LABEL[r.method] || r.method).join(' + ')}` : `${tx.items.length} item · ${rp(totalAfterDisc)}` })
  }
  const newSale = () => setDone(null)

  // --- retur ---
  const returnTx = db.txs.find(t => t.id === returnTxId) || null
  const alreadyReturned = returnTx ? returnedQtyByTx(returnTx.id) : {}
  const doReturn = () => {
    if (!returnTx) return
    const items = []
    let hppRet = 0, hppGood = 0, hppDamaged = 0
    for (const it of returnTx.items || []) {
      if (it.isBundle) continue // paket tidak bisa diretur per item di sini
      const rKey = it.variantId ? `${it.productId}::${it.variantId}` : it.productId
      const qty = Math.floor(Number(returnQty[rKey]) || 0)
      const max = (it.qty || 0) - (alreadyReturned[rKey] || 0)
      if (qty <= 0) continue
      if (qty > max) { toast({ title: `Jumlah retur ${lineName(it.name, it.variantName)} melebihi sisa`, description: `Maksimal ${max}.`, variant: 'destructive' }); return }
      // Retur kembali ke rak ASAL (2026-11-30): alokasi diambil dari
      // `it.racks` yang dicatat saat penjualan (urutan yang sama).
      // Transaksi lama tanpa `racks` kembali FIFO ke rak pertama (perilaku
      // lama) — alokasi kosong berarti tanpa rackAlloc di bawah.
      // Unit yang sudah diretur sebelumnya dilewati dulu (TK1-C1-F1),
      // supaya retur bertahap kembali ke rak yang benar.
      const condition = returnCondition[rKey] === 'damaged' ? 'damaged' : 'good'
      const retAlloc = condition === 'damaged' ? [] : allocateReturn(it.racks, qty, alreadyReturned[rKey] || 0)
      items.push({ productId: it.productId, ...(it.variantId ? { variantId: it.variantId, variantName: it.variantName || '' } : {}), name: it.name, qty, price: it.price, condition, cost: it.cost || 0, ...(it.trackStock === false ? { trackStock: false, stockMode: 'tanpa-stok', modalPerPorsi: it.modalPerPorsi ?? it.cost ?? 0 } : {}), racks: retAlloc.length ? retAlloc : undefined })
      hppRet += (it.cost || 0) * qty
      if (condition === 'damaged') hppDamaged += (it.cost || 0) * qty; else hppGood += (it.cost || 0) * qty
    }
    if (!items.length) { toast({ title: 'Pilih item dan jumlah yang diretur', variant: 'destructive' }); return }
    const retTotal = items.reduce((s, i) => s + i.price * i.qty, 0)
    const ret = recordReturn({
      txId: returnTx.id, customerId: returnTx.customerId, customerName: returnTx.customerName,
      items, reason: returnReason, cashier: session?.cashier || returnTx.cashier || 'Kasir',
      method: returnTx.method === 'split' || returnTx.method === 'later' ? 'cash' : returnTx.method, hpp: hppRet, hppGood, hppDamaged,
    })
    // Kembalikan stok lewat applyStockChanges agar jejak tercatat.
    // Re-base ke DB segar (lihat checkout): snapshot `db` bisa basi dan
    // menulisnya kembali akan menghapus field modul lain (sesi, jurnal).
    const freshRet = loadDB()
    let retProducts = freshRet.products
    try {
      // { audit: false } (TK1-C2-F2): satu-satunya entri audit retur ini
      // adalah ringkasan di bawah — sebelumnya applyStockChanges menulis
      // 1 entri per produk + ringkasan (pola N+1, sama seperti Temuan 6 di
      // checkout). Move per produk tetap tercatat di Log Barang.
      retProducts = applyStockChanges(freshRet, items.map(it => {
        const alloc = it.racks
        return {
          productId: it.productId, ...(it.variantId ? { variantId: it.variantId, variantName: it.variantName || '' } : {}), qty: it.qty, type: it.condition === 'damaged' ? 'return-damaged' : 'return', condition: it.condition, ref: ret.id,
          auditEntity: 'penjualan', auditEntityId: ret.id,
          ...(alloc?.length ? { rackAlloc: alloc.map(a => ({ name: a.name, qty: a.qty })), note: racksToText(alloc), rackNote: racksToText(alloc) } : {}),
        }
      }), { audit: false, branchId: returnTx.branchId || branchId }).products
    } catch (e) {
      console.warn('applyStockChanges retur gagal, pakai penambahan stok manual:', e)
      retProducts = freshRet.products
      items.forEach(it => {
        if (it.trackStock === false) return // cafe: tidak ada stok/damaged untuk dikembalikan
        retProducts = retProducts?.map(p => {
          if (p.id !== it.productId) return p
          if (it.condition === 'damaged') {
            if (variantsOf(p).length) { const vs = variantsOf(p).map(v => (it.variantId ? v.id === it.variantId : v === variantsOf(p)[0]) ? { ...v, damagedStock: (v.damagedStock || 0) + it.qty } : v); return { ...p, variants: vs, damagedStock: vs.reduce((a,v)=>a+(v.damagedStock||0),0) } }
            return { ...p, damagedStock: (p.damagedStock || 0) + it.qty }
          }
          const before = productStock(p)
          let next = { ...p }
          if (variantsOf(p).length) {
            const r = applyVariantDelta(p, it.variantId || null, it.qty)
            next = { ...next, variants: r.variants, stock: r.stock }
          } else next = { ...next, stock: before + it.qty }
          // Jalur darurat ini pun mengembalikan ke rak asal bila tercatat.
          next.racks = it.racks?.length
            ? reconcileRacksToStock(applyRackAlloc(p.racks, it.racks.map(a => ({ name: a.name, qty: a.qty }))), next.stock)
            : adjustRacksForDelta(p.racks, next.stock - before)
          return next
        })
      })
      // Jalur darurat ini tetap harus berjejak di Log Barang — tapi TANPA
      // entri audit 'retur' per produk (TK1-C2-F2): satu-satunya entri
      // audit retur ini tetap ringkasan di bawah.
      try {
        recordStockMoves(items.filter(it => it.trackStock !== false).map(it => {
          const bp = freshRet.products.find(p => p.id === it.productId)
          const ap = retProducts.find(p => p.id === it.productId)
          if (!bp || !ap) return null
          return { productId: it.productId, ...(it.variantId ? { variantId: it.variantId, variantName: it.variantName || '' } : {}), productName: ap.name, qty: it.qty, type: it.condition === 'damaged' ? 'return-damaged' : 'return', condition: it.condition, ref: ret.id, oldStock: it.condition === 'damaged' ? (bp.damagedStock || 0) : productStock(bp), newStock: it.condition === 'damaged' ? (ap.damagedStock || 0) : productStock(ap), ...(it.racks?.length ? { note: racksToText(it.racks) } : {}) }
        }).filter(Boolean))
      } catch { /* abaikan: ringkasan tetap tercatat */ }
    }
    const db2 = { ...freshRet, products: retProducts, tk_stock_moves: getStockMoves() }
    saveDB(db2); setDb(db2)
    logAction({
      action: 'retur', entity: 'penjualan', entityId: returnTx.id,
      detail: `Retur ${items.length} item dari transaksi ${returnTx.id} · total ${rp(retTotal)}${returnReason ? ` · alasan: ${returnReason}` : ''}`,
      before: { transaksi: returnTx.id, pelanggan: returnTx.customerName, totalTransaksi: returnTx.total },
      after: { items: items.map(i => `${i.qty}× ${lineName(i.name, i.variantName)} (${i.condition === 'damaged' ? 'rusak/cacat' : 'layak jual'})`), totalRetur: retTotal, alasan: returnReason || '—' },
    })
    try {
      appendJournal(buildReturnJournal({ ret, hpp: hppRet, hppGood, hppDamaged }))
      if (ret.method === 'cash' && session) addSessionCashReturn(session.id, retTotal)
      if (returnTx.customerId && (returnTx.loyaltyEarned || 0) > 0 && (returnTx.total || 0) > 0) {
        adjustPoints(returnTx.customerId, -Math.floor(returnTx.loyaltyEarned * retTotal / returnTx.total))
      }
    } catch (e) { console.warn('Integrasi retur gagal:', e) }
    setReturnQty({}); setReturnReason(''); setReturnCondition({}); setReturnTxId('')
    refreshPos()
    setReturnReceipt(ret)
    toast({ title: 'Retur dicatat', description: `${items.length} item · ${rp(retTotal)} · ${items.some(i=>i.condition==='damaged') ? 'rusak masuk stok rusak terpisah' : 'stok dikembalikan'}` })
  }

  const doPayReceivable = (r) => {
    const paidRec = markReceivablePaid(r.id)
    if (!paidRec) return
    try {
      appendJournal({
        memo: `Pelunasan hutang pelanggan ${r.customerName} (${r.txId})`, ref: r.id, source: 'pos',
        lines: [
          { account: '1100', accountName: 'Kas', debit: r.total, credit: 0 },
          { account: '1200', accountName: 'Piutang Usaha', debit: 0, credit: r.total },
        ],
      })
    } catch (e) { console.warn('Jurnal pelunasan gagal:', e) }
    refreshPos()
    toast({ title: 'Hutang ditandai lunas', description: `${r.customerName} · ${rp(r.total)}` })
  }

  // Antrean pesanan masuk (mode cafe): pesanan online bermeja yang belum
  // selesai — status yang sudah ada (Menunggu Bayar / Dibayar).
  // HARUS di atas early-return struk `if (done)` — hook tidak boleh
  // dipanggil setelah return bersyarat (React error: jumlah hook berubah).
  const [onlineOrders, setOnlineOrders] = useState(() => getStore('tk_online_orders', []))
  const refreshAntrean = () => setOnlineOrders(getStore('tk_online_orders', []))
  const cafeQueue = isCafe ? onlineOrders.filter(o => o.tableId && (o.status === 'Menunggu Bayar' || o.status === 'Dibayar')) : []
  const loadOrderToCart = o => {
    if (cart.length) { toast({ title: 'Keranjang masih terisi', description: 'Selesaikan atau tahan dulu keranjang saat ini.', variant: 'destructive' }); return }
    const all = [...db.products, ...db.bundles?.map(b => ({ ...b, isBundle: true }))]
    const lines = []
    for (const it of o.items || []) {
      const p = all.find(x => x.id === it.id || x.id === it.productId)
      if (!p) { toast({ title: `Produk ${it.name || it.id} tidak ditemukan lagi`, description: 'Baris itu dilewati.', variant: 'destructive' }); continue }
      const variant = it.variantId ? variantById(p, it.variantId) : null
      if ((it.variantId && !variant) || (!it.variantId && variantsOf(p).length)) {
        toast({ title: `Varian ${p.name} berubah`, description: 'Baris itu dilewati — tambahkan lagi dan pilih variannya.', variant: 'destructive' }); continue
      }
      lines.push({ p, ...(variant ? { variant } : {}), qty: it.qty })
    }
    if (!lines.length) { toast({ title: 'Pesanan kosong', description: 'Semua produknya sudah tidak ada.', variant: 'destructive' }); return }
    setCart(lines)
    if (o.tableId) setTableId(o.tableId)
    toast({ title: 'Pesanan dimuat ke keranjang', description: `${o.tableName || o.tableId} · ${lines.length} baris — selesaikan pembayaran di kasir, lalu tandai pesanan online-nya Dibayar/Selesai.` })
  }

  // ============================== STRUK ==============================
  if (done) return (
    <div className="p-4 md:p-7 max-w-lg mx-auto text-center">
      <div className="card p-8 receipt-print">
        <Icon as={CheckCircle2} size="lg" className="text-lime mx-auto mb-3" strokeWidth={1.5} style={{ width: 40, height: 40 }} />
        <h1 className="font-disp text-xl font-semibold mb-1">{db.settings?.shopName || 'Toko Kita'}</h1>
        <p className="text-muted-foreground text-[13px]">{done.tx.rental ? 'Struk Sewa' : 'Struk Penjualan'} · {new Date(done.tx.date).toLocaleString('id-ID')}</p>
        <p className="text-muted-foreground text-[12px] mb-5">
          Kasir: {done.cashier} · Sesi: {done.tx.sessionId} · Pelanggan: {done.tx.customerName}
          {done.tx.couponCode && <> · Kupon: {done.tx.couponCode}</>}
          {done.tx.tableName && <><br />Meja: {done.tx.tableName}</>}
        </p>
        <div className="card2 p-4 text-left text-[13px] space-y-1.5 mb-5">
          {done.tx.items?.map((i, idx) => (
            <div key={idx}>
              <div className="flex justify-between"><span>{i.qty}× {lineName(i.name, i.variantName)}{i.disc ? ` (-${i.disc}%)` : ''}</span><b>{rp(i.price * i.qty)}</b></div>
              {i.dimDetail && <div className="text-[11px] text-muted-foreground pl-1">{i.dimDetail} · {rp(i.price)}/lembar</div>}
              {i.rentalRate != null && <div className="text-[11px] text-muted-foreground pl-1">{rp(i.rentalRate)}/hari{` · deposit ${rp(i.deposit || 0)}`}</div>}
              {i.racks?.length > 0 && <div className="text-[11px] text-muted-foreground pl-1">Dari rak: {i.racks.map(r => `${r.name}: ${r.qty}`).join(' · ')}</div>}
            </div>
          ))}
          <div className="flex justify-between border-t border-line pt-2"><span>{done.tx.rental ? 'Biaya sewa' : 'Subtotal'}</span><span>{rp(done.tx.sub)}</span></div>
          {done.tx.disc > 0 && <div className="flex justify-between text-coral"><span>Diskon produk</span><span>−{rp(done.tx.disc)}</span></div>}
          {done.tx.couponDiscount > 0 && <div className="flex justify-between text-coral"><span>Diskon kupon ({done.tx.couponCode})</span><span>−{rp(done.tx.couponDiscount)}</span></div>}
          {done.tx.loyaltyDiscount > 0 && <div className="flex justify-between text-coral"><span>Tukar poin ({done.tx.loyaltyPointsUsed} poin)</span><span>−{rp(done.tx.loyaltyDiscount)}</span></div>}
          {done.tx.tax > 0 && <div className="flex justify-between"><span>PPN {formatPpnRate(done.tx.ppnRate ?? ppnRate)}%</span><span>{rp(done.tx.tax)}</span></div>}
          <div className="flex justify-between font-semibold text-[14px]"><span>Total</span><span className="text-hero">{rp(done.tx.total)}</span></div>
          {done.tx.rental && <>
            <div className="flex justify-between"><span>Deposit (dikembalikan saat barang kembali)</span><span>{rp(done.tx.rentalDeposit || 0)}</span></div>
            <div className="flex justify-between font-semibold"><span>Sewa · {done.tx.rentalDays} hari</span><span>Kembali: {new Date((done.tx.rentalDueDate || '') + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}</span></div>
          </>}
          {done.giftUsed > 0 && <div className="flex justify-between text-muted-foreground"><span>Gift card ({done.tx.giftCardCode})</span><span>−{rp(done.giftUsed)}</span></div>}
          <div className="border-t border-line mt-2 pt-2 space-y-1">
            {done.pays?.map((p, idx) => (
              <div key={idx} className="flex justify-between text-muted-foreground">
                <span>{p.method === 'giftcard' ? 'Gift card' : p.method === 'later' ? 'Bayar nanti (hutang)' : METHOD_LABEL[p.method] || p.method}{p.split ? ' (split)' : ''}</span>
                <b>{rp(p.paid)}</b>
              </div>
            ))}
          </div>
          {!done.tx.payLater && <>
            <div className="flex justify-between text-muted-foreground"><span>Dibayar</span><span>{rp(done.paid)}</span></div>
            {done.change > 0 && <div className="flex justify-between"><span>Kembalian</span><b className="text-lime">{rp(done.change)}</b></div>}
          </>}
          {done.tx.payLater && <div className="flex justify-between text-coral font-semibold"><span>Belum dibayar — dicatat sebagai hutang pelanggan</span><span>{rp(done.tx.total)}</span></div>}
          {done.loyaltyEarned > 0 && <div className="flex justify-between text-muted-foreground border-t border-line pt-2"><span>Poin didapat (1 poin / {rp(LOYALTY_EARN_PER)})</span><b>+{done.loyaltyEarned} poin</b></div>}
          {done.loyaltyBalance != null && <div className="flex justify-between text-muted-foreground"><span>Saldo poin pelanggan</span><b>{done.loyaltyBalance} poin</b></div>}
          <p className="text-center text-muted-foreground text-[11px] pt-2">Terima kasih sudah berbelanja di {db.settings?.shopName || 'Toko Kita'}</p>
        </div>
        <div className="flex gap-2 justify-center flex-wrap no-print">
          <Button onClick={() => window.print()} variant="outline" className="px-5 h-12 text-[14px] gap-2"><Icon as={Printer} size="md" /> Cetak</Button>
          {customer?.phone && (
            <Button variant="outline" className="px-5 h-12 text-[14px] gap-2" onClick={() => window.open(waLink(customer.phone,
              `Struk ${db.settings?.shopName || 'Toko Kita'}${done.tx.tableName ? ` — ${done.tx.tableName}` : ''}\n` +
              (done.tx.rental ? `Sewa ${done.tx.rentalDays} hari — kembali ${done.tx.rentalDueDate} · Deposit ${rp(done.tx.rentalDeposit || 0)} (dikembalikan saat barang kembali)\n` : '') +
              (done.tx.items || []).map(i => `${i.qty}x ${lineName(i.name, i.variantName)}${i.dimDetail ? ` (${i.dimDetail})` : ''}${i.rentalRate != null ? ` (${rp(i.rentalRate)}/hari)` : ''}${i.racks?.length ? ` [${i.racks.map(r => `${r.name}: ${r.qty}`).join(', ')}]` : ''} — ${rp(i.price * i.qty)}`).join('\n') +
              `\nTotal: ${rp(done.tx.total)}` +
              (done.change > 0 ? `\nDibayar: ${rp(done.paid)} · Kembalian: ${rp(done.change)}` : '') +
              `\nTerima kasih sudah berbelanja!`
            ), '_blank', 'noopener')}>
              Kirim struk via WhatsApp
            </Button>
          )}
          <Button onClick={newSale} className="px-6 h-12 text-[14px]">Transaksi baru</Button>
        </div>
      </div>
    </div>
  )


  // ============================== STRUK RETUR ==============================
  // Bukti fisik retur: dicetak kasir sesudah retur / cetak ulang riwayat.
  if (returnReceipt) return (
    <div className="p-4 md:p-7 max-w-lg mx-auto text-center">
      <div className="card p-8 receipt-print">
        <Icon as={RotateCcw} size="lg" className="text-coral mx-auto mb-3" strokeWidth={1.5} style={{ width: 40, height: 40 }} />
        <h1 className="font-disp text-xl font-semibold mb-1">{db.settings?.shopName || 'Toko Kita'}</h1>
        <p className="text-muted-foreground text-[13px]">Struk Retur Barang · {new Date(returnReceipt.date).toLocaleString('id-ID')}</p>
        <p className="text-muted-foreground text-[12px] mb-5">
          No. Retur: {returnReceipt.id} · Transaksi asal: {returnReceipt.txId}
          <br />Kasir: {returnReceipt.cashier || 'Kasir'} · Pelanggan: {returnReceipt.customerName || 'Umum'}
          {returnReceipt.reason && <><br />Alasan: {returnReceipt.reason}</>}
        </p>
        <div className="card2 p-4 text-left text-[13px] space-y-1.5 mb-5">
          {(returnReceipt.items || []).map((i, idx) => (
            <div key={idx} className="flex justify-between gap-3">
              <span>{i.qty}× {lineName(i.name, i.variantName)}<span className="text-muted-foreground"> @ {rp(i.price)} · {i.condition === 'damaged' ? 'Rusak/cacat' : 'Layak jual'}</span></span>
              <b>{rp(i.price * i.qty)}</b>
            </div>
          ))}
          <div className="flex justify-between font-semibold text-[14px] border-t border-line pt-2">
            <span>Total retur / refund</span><span className="text-coral">−{rp(returnReceipt.total)}</span>
          </div>
          <div className="flex justify-between text-muted-foreground">
            <span>Pengembalian via</span><span>{METHOD_LABEL[returnReceipt.method] || returnReceipt.method || 'Tunai'}</span>
          </div>
          <div className="grid grid-cols-2 gap-6 pt-8 text-center text-[12px]">
            <div><div className="pt-1" style={{borderTop:'1px solid #78716C'}}>Kasir<br />{returnReceipt.cashier || 'Kasir'}</div></div>
            <div><div className="pt-1" style={{borderTop:'1px solid #78716C'}}>Pelanggan<br />{returnReceipt.customerName || 'Umum'}</div></div>
          </div>
          <p className="text-center text-muted-foreground text-[11px] pt-2">Struk ini bukti fisik retur barang di {db.settings?.shopName || 'Toko Kita'}.</p>
        </div>
        <div className="flex gap-2 justify-center flex-wrap no-print">
          <Button onClick={() => window.print()} className="px-5 h-12 text-[14px] gap-2"><Icon as={Printer} size="md" /> Cetak Struk Retur</Button>
          <Button onClick={() => setReturnReceipt(null)} variant="outline" className="px-6 h-12 text-[14px]">Kembali ke Kasir</Button>
        </div>
      </div>
    </div>
  )

  // ============================== STRUK PENUTUP SESI ==============================
  // Tampil setelah tutup sesi berhasil (doCloseSession). Datanya dari
  // closeSession (pos.js) — semua field memang ada di sesi yang ditutup.
  if (closedSession) return (
    <div className="p-4 md:p-7 max-w-lg mx-auto text-center">
      <div className="card p-8 receipt-print">
        <Icon as={CheckCircle2} size="lg" className="text-lime mx-auto mb-3" strokeWidth={1.5} style={{ width: 40, height: 40 }} />
        <h1 className="font-disp text-xl font-semibold mb-1">{db.settings?.shopName || 'Toko Kita'}</h1>
        <p className="text-muted-foreground text-[13px]">Struk Penutup Sesi · {new Date(closedSession.closedAt).toLocaleString('id-ID')}</p>
        <p className="text-muted-foreground text-[12px] mb-5">
          Kasir: {closedSession.cashier} · Sesi: {closedSession.id}
          <br />Periode: {new Date(closedSession.openedAt).toLocaleString('id-ID')} — {new Date(closedSession.closedAt).toLocaleString('id-ID')}
        </p>
        <div className="card2 p-4 text-left text-[13px] space-y-1.5 mb-5">
          <div className="flex justify-between"><span>Kas awal</span><span>{rp(closedSession.openingCash || 0)}</span></div>
          <div className="flex justify-between"><span>Penjualan tunai</span><span>{rp(closedSession.cashSales || 0)}</span></div>
          <div className="flex justify-between"><span>Penjualan non-tunai</span><span>{rp(closedSession.nonCashSales || 0)}</span></div>
          <div className="flex justify-between"><span>Total penjualan</span><b>{rp(closedSession.totalSales || 0)}</b></div>
          <div className="flex justify-between"><span>Retur / pengembalian tunai</span><span>{(closedSession.cashReturns || 0) > 0 ? `−${rp(closedSession.cashReturns)}` : rp(0)}</span></div>
          <div className="flex justify-between border-t border-line pt-2"><span>Kas seharusnya</span><b>{rp(closedSession.expectedCash || 0)}</b></div>
          <div className="flex justify-between"><span>Kas akhir dihitung</span><b>{rp(closedSession.closingCash || 0)}</b></div>
          <div className={'flex justify-between font-semibold text-[14px] ' + ((closedSession.difference || 0) === 0 ? '' : 'text-coral')}><span>Selisih</span><span>{(closedSession.difference || 0) >= 0 ? '+' : ''}{rp(closedSession.difference || 0)}</span></div>
          <div className="flex justify-between text-muted-foreground border-t border-line pt-2"><span>Jumlah transaksi</span><span>{closedSession.txCount || 0} transaksi</span></div>
          <p className="text-center text-muted-foreground text-[11px] pt-2">Sesi kasir ditutup — struk ini ringkasan shift kasir di atas.</p>
        </div>
      </div>
        <div className="flex gap-2 justify-center flex-wrap mt-4 no-print">
          <Button onClick={() => window.print()} variant="outline" className="px-5 h-12 text-[14px] gap-2"><Icon as={Printer} size="md" /> Cetak</Button>
          <Button onClick={() => setClosedSession(null)} className="px-6 h-12 text-[14px]">Kembali ke Kasir</Button>
        </div>
    </div>
  )

  const expectedCash = session ? (session.openingCash || 0) + (session.cashSales || 0) - (session.cashReturns || 0) : 0
  const closingDiff = (Number(closingCash) || 0) - expectedCash
  const panelTabs = [['sesi', 'Sesi Kasir'], ['tahan', 'Order Tertahan'], ['retur', 'Retur'], ['hutang', 'Hutang Pelanggan']]

  return (
    <div className="p-3 md:p-6 max-w-6xl mx-auto">
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <Icon as={ShoppingCart} size="lg" className="text-hero" />
        <h1 className="font-disp text-lg md:text-xl font-semibold">Kasir</h1>
        <Select value={branchId} onValueChange={v=>{if(!isKasirMode)setBranchId(v)}} disabled={isKasirMode}>
          <SelectTrigger className="w-44 h-9 text-[13px]"><SelectValue placeholder="Cabang" /></SelectTrigger>
          <SelectContent>{(db.branches||[]).map(b=><SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}</SelectContent>
        </Select>
        {businessMode !== 'retail' && <span className="pill bg-hero-soft text-hero">Mode {BUSINESS_MODE_LABELS[businessMode]}</span>}
        {session ? (
          <span className="pill bg-lime-soft text-lime flex items-center gap-1"><Icon as={Clock3} size="sm" /> Sesi: {session.cashier} · sejak {new Date(session.openedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} · tunai {rp(session.cashSales || 0)}</span>
        ) : (
          <span className="pill bg-coral-soft text-coral flex items-center gap-1"><Icon as={TriangleAlert} size="sm" /> Belum ada sesi kasir</span>
        )}
        <Button variant="secondary" size="sm" onClick={() => { const fresh = loadDB(); const d2 = { ...fresh, settings: { ...fresh.settings, ppnOn: !ppnOn } }; saveDB(d2); setDb(d2) }}
          className={'ml-auto h-8 rounded-full ' + (ppnOn ? 'bg-hero-soft text-hero' : 'bg-card2 text-muted-foreground')}>
          PPN {formatPpnRate(ppnRate)}% {ppnOn ? 'AKTIF' : 'nonaktif'}
        </Button>
      </div>

      {!session && (
        <div className="card p-4 mb-4 flex flex-wrap items-center gap-3">
          <Icon as={Wallet} size="md" className="text-hero" />
          <p className="text-[13px] flex-1 min-w-[200px]"><b>Buka sesi kasir dulu</b> sebelum jualan. Isi kas awal laci, lalu tutup sesi di akhir shift untuk menghitung selisih kas.</p>
          <Button onClick={() => setOpenSesiModal(true)} className="gap-2"><Icon as={Clock3} size="md" /> Buka Sesi</Button>
        </div>
      )}

      <div className="grid lg:grid-cols-[1.4fr_1fr] gap-4">
        {/* katalog */}
        <div>
          <div className="relative mb-4">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"><Icon as={Search} size="sm" strokeWidth={1.5} /></span>
            <Input className="mb-0 h-11 pl-10 pr-12 rounded-xl text-sm" placeholder="Cari produk… atau scan" value={q} onChange={e => setQ(e.target.value)} />
            <Button variant="ghost" size="icon" onClick={() => setScanning(true)} className="absolute right-1.5 top-1/2 -translate-y-1/2 h-9 w-9 rounded-lg text-slate-500 hover:text-blue-600" title="Scan Barcode">
              <Icon as={ScanBarcode} size="sm" />
            </Button>
          </div>
          {scanning && (
            <BarcodeScannerModal onScan={handleScan} onClose={() => setScanning(false)} />
          )}
          <Dialog open={!!variantPicker} onOpenChange={open => { if (!open) setVariantPicker(null) }}>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>Pilih varian — {variantPicker?.name}</DialogTitle>
                <DialogDescription>{tanpaStok(variantPicker) ? 'Pilih varian — dibuat saat dipesan, tanpa stok.' : 'Harga dan stok tiap varian berbeda. Varian habis tidak bisa dipilih.'}</DialogDescription>
              </DialogHeader>
              <div className="space-y-2">
                {variantPicker && variantsOf(variantPicker).map(v => (
                  <button key={v.id} type="button" disabled={!tanpaStok(variantPicker) && branchStockOf(v,branchId) <= 0}
                    onClick={() => { const p = variantPicker; setVariantPicker(null); addP(p, v) }}
                    className={'flex w-full items-center justify-between gap-3 rounded-xl border border-line px-3.5 py-3 text-left ' + (!tanpaStok(variantPicker) && v.stock <= 0 ? 'opacity-50 cursor-not-allowed' : 'hover:bg-card2')}>
                    <span className="min-w-0">
                      <b className="block text-[13px]">{v.name}</b>
                      <span className="block text-[11px] text-muted-foreground">{v.sku ? `SKU ${v.sku} · ` : ''}{tanpaStok(variantPicker) ? 'dibuat saat dipesan' : branchStockOf(v,branchId) > 0 ? `stok cabang ${branchStockOf(v,branchId)}` : 'habis di cabang'}</span>
                    </span>
                    <b className="text-hero text-[13px] whitespace-nowrap">{isRental ? `${rp(rentalRateOf(variantPicker))}/hari` : rp(effPrice(variantPicker, v))}</b>
                  </button>
                ))}
              </div>
            </DialogContent>
          </Dialog>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {list?.map(p => {
              const pVars = p.isBundle ? [] : variantsOf(p)
              const pStock = productBranchStock(p,branchId)
              const habis = !p.isBundle && !tanpaStok(p) && pStock === 0
              return (
                <button key={p.id} onClick={() => addP(p)} disabled={habis || !session}
                  className={'card p-3.5 text-left hover:shadow-pop transition-shadow relative ' + (habis || !session ? 'opacity-60 cursor-not-allowed' : '')}>
                  {p.isBundle && <span className="absolute top-2 right-2 pill bg-bluea-soft text-bluea">Paket</span>}
                  {(p.discount > 0) && <span className="absolute top-2 left-2 pill bg-coral-soft text-coral">-{p.discount}%</span>}
                  {/* Foto tampil: photo (data URL di DB toko) > ikon. */}
                  <ProductPhoto product={p}
                    imgClassName="mb-2 h-12 w-12 rounded-lg border border-line bg-white object-cover"
                    fallbackClassName="mb-2 flex h-12 w-12 items-center justify-center rounded-lg border border-line bg-slate-50 text-2xl" />
                  <b className="text-[12px] block leading-tight truncate">{p.name}</b>
                  <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0 mt-0.5">
                    <span className="text-hero font-semibold text-[13px] whitespace-nowrap">{isRental && rentalRateOf(p) <= 0 ? '—' : pVars.length && !isRental ? `${rp(Math.min(...pVars.map(v => effPrice(p, v))))}${Math.min(...pVars.map(v => effPrice(p, v))) !== Math.max(...pVars.map(v => effPrice(p, v))) ? ` – ${rp(Math.max(...pVars.map(v => effPrice(p, v))))}` : ''}` : rp(isRental ? rentalRateOf(p) : isPrint && isDimensional(p) ? calcPrintPricing(p, db.settings).unitPrice : effPrice(p))}</span>
                    {p.discount > 0 && !isRental && <s className="text-muted-foreground text-[11px] whitespace-nowrap">{rp(p.price)}</s>}
                    {isPrint && isDimensional(p) && <span className="text-muted-foreground text-[11px]">/lembar · {calcPrintPricing(p, db.settings).detail}</span>}
                    {isRental && rentalRateOf(p) > 0 && <span className="text-muted-foreground text-[11px]">/hari · dep {rp(rentalDepositOf(p))}</span>}
                    {isRental && rentalRateOf(p) <= 0 && <span className="text-coral text-[11px]">Tidak disewakan — isi tarif di Inventaris</span>}
                  </div>
                  {!p.isBundle && (tanpaStok(p)
                    ? <div className="text-[11px] flex items-center gap-1 text-emerald-700 font-semibold">Tanpa stok · dibuat saat dipesan{pVars.length > 0 && <span className="font-semibold text-hero">· {pVars.length} varian</span>}</div>
                    : <div className={'text-[11px] flex items-center gap-1 ' + (pStock <= p.minStock ? 'text-coral font-semibold' : 'text-muted-foreground')}>
                    {habis && <Icon as={Ban} size="sm" strokeWidth={1.5} />} {habis ? 'Habis' : `stok ${pStock}${p.unit ? ` ${p.unit}` : ''}`}{pVars.length > 0 && <span className="font-semibold text-hero">· {pVars.length} varian</span>}
                  </div>)}
                </button>
              )
            })}
          </div>
        </div>
        {/* keranjang */}
        <div className="card p-4 h-fit sticky top-24">
          <h3 className="font-disp font-semibold text-[14px] mb-3">Keranjang ({cart.length})</h3>
          {isCafe && (
            <div className="mb-3">
              <label className="form-label block mb-1.5">Meja (dine-in)</label>
              <Select value={tableId || '__none__'} onValueChange={v => setTableId(v === '__none__' ? '' : v)}>
                <SelectTrigger className="w-full text-[12px]"><SelectValue placeholder="Tanpa meja (takeaway)" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Tanpa meja (takeaway)</SelectItem>
                  {tables.map(t => <SelectItem key={t.id} value={t.id}>{t.name}{t.seats ? ` · ${t.seats} kursi` : ''}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          {isRental && (
            <div className="mb-3 p-3 card2 rounded-xl space-y-1.5">
              <div className="flex items-center gap-2">
                <label className="form-label flex-1 flex items-center gap-2">Durasi sewa (hari)
                  <Input type="number" min="1" value={rentalDays} onChange={e => setRentalDays(rentalDaysOf(e.target.value))} className="w-20 h-8 text-[13px] text-right" />
                </label>
              </div>
              <p className="text-[12px] text-muted-foreground">Tanggal kembali: <b className="text-foreground">{new Date(rentalDueDate(rentalDays) + 'T00:00:00').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</b> · tarif dihitung per hari per barang.</p>
            </div>
          )}
          {/* pelanggan & loyalitas */}
          <div className="mb-3 space-y-2">
            <div className="relative">
              <label className="form-label block mb-1.5" htmlFor="pos-cari-pelanggan">Pelanggan</label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="pos-cari-pelanggan"
                  role="combobox"
                  aria-expanded={customerOpen}
                  aria-controls="pos-daftar-pelanggan"
                  aria-activedescendant={customerOpen && customerMatches[customerHighlight] ? `pos-pelanggan-${customerMatches[customerHighlight].id}` : undefined}
                  autoComplete="off"
                  placeholder={customer ? `${customer.name}${customer.phone ? ` · ${customer.phone}` : ''}` : 'Cari nama atau nomor HP pelanggan…'}
                  value={customerQuery}
                  onFocus={() => setCustomerOpen(true)}
                  onBlur={() => setTimeout(() => setCustomerOpen(false), 120)}
                  onChange={e => { setCustomerQuery(e.target.value); setCustomerOpen(true); setCustomerHighlight(0) }}
                  onKeyDown={e => {
                    if (e.key === 'ArrowDown') { e.preventDefault(); setCustomerOpen(true); setCustomerHighlight(h => Math.min(h + 1, Math.max(customerMatches.length - 1, 0))) }
                    else if (e.key === 'ArrowUp') { e.preventDefault(); setCustomerHighlight(h => Math.max(h - 1, 0)) }
                    else if (e.key === 'Enter' && customerOpen && customerMatches[customerHighlight]) { e.preventDefault(); pickCustomer(customerMatches[customerHighlight].id) }
                    else if (e.key === 'Escape') setCustomerOpen(false)
                  }}
                  className="h-11 pl-9 pr-9 text-[13px]"
                />
                {(customer || customerQuery) && (
                  <button type="button" aria-label="Kembali ke pelanggan Umum" title="Kembali ke pelanggan Umum"
                    onMouseDown={e => e.preventDefault()} onClick={() => pickCustomer('')}
                    className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-card2 hover:text-foreground">
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              {customer && !customerQuery && (
                <p className="mt-1.5 text-[11px] text-muted-foreground">Terpilih: <b className="text-foreground">{customer.name}</b>{customer.phone ? ` · ${customer.phone}` : ''} — ketik untuk mengganti, × untuk Umum.</p>
              )}
              {customerOpen && (
                <div id="pos-daftar-pelanggan" role="listbox" className="absolute left-0 right-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border border-line bg-card shadow-lg">
                  <button type="button" role="option" aria-selected={!customerId}
                    onMouseDown={e => e.preventDefault()} onClick={() => pickCustomer('')}
                    className="flex w-full items-center justify-between px-3 py-2.5 text-left text-[13px] hover:bg-card2">
                    <span>Umum <span className="text-muted-foreground">(tanpa nama)</span></span>
                    {!customerId && <CheckCircle2 className="h-4 w-4 text-hero" />}
                  </button>
                  <div className="max-h-64 overflow-y-auto border-t border-line">
                    {customerMatches.slice(0, 8).map((c, i) => (
                      <button key={c.id} id={`pos-pelanggan-${c.id}`} type="button" role="option" aria-selected={c.id === customerId}
                        onMouseDown={e => e.preventDefault()} onClick={() => pickCustomer(c.id)}
                        onMouseEnter={() => setCustomerHighlight(i)}
                        className={`flex w-full items-center gap-2.5 px-3 py-2.5 text-left ${i === customerHighlight ? 'bg-card2' : ''}`}>
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-hero/10 text-[12px] font-bold text-hero">{String(c.name || '?').trim().slice(0, 1).toUpperCase()}</span>
                        <span className="min-w-0 flex-1">
                          <b className="block truncate text-[13px]">{c.name}</b>
                          <span className="block truncate text-[11px] text-muted-foreground">{[c.phone, c.email].filter(Boolean).join(' · ') || 'Tanpa nomor HP'}</span>
                        </span>
                        {c.id === customerId && <CheckCircle2 className="h-4 w-4 shrink-0 text-hero" />}
                      </button>
                    ))}
                    {customerMatches.length === 0 && (
                      <p className="px-3 py-3 text-[12px] text-muted-foreground">Tidak ada pelanggan cocok dengan “{customerQuery}”. Coba nama atau nomor HP lain.</p>
                    )}
                  </div>
                  {customerMatches.length > 0 && (
                    <p className="border-t border-line px-3 py-1.5 text-[11px] text-muted-foreground">
                      {customerMatches.length} pelanggan cocok{customerMatches.length > 8 ? ' — menampilkan 8 teratas, ketik lebih spesifik' : ''} · ↑↓ lalu Enter untuk memilih
                    </p>
                  )}
                </div>
              )}
            </div>
            {customer && (
              <div className="flex items-center justify-between text-[12px] bg-card2 rounded-lg px-3 py-2">
                <span className="flex items-center gap-1.5"><Icon as={Star} size="sm" className="text-hero" /> Poin {customer.name}: <b>{loyaltyRow?.points || 0} poin</b></span>
                <span className="text-muted-foreground">1 poin / {rp(LOYALTY_EARN_PER)} · 1 poin = {rp(LOYALTY_POINT_VALUE)}</span>
              </div>
            )}
            {customer && !isRental && (loyaltyRow?.points || 0) > 0 && (
              <div className="flex gap-2">
                <Input type="number" placeholder="Tukar poin (jumlah)" value={redeemInput} onChange={e => setRedeemInput(e.target.value)} className="text-[12px]" />
                <Button variant="outline" size="sm" onClick={() => setRedeemInput(String(loyaltyRow.points))}>Pakai semua</Button>
              </div>
            )}
            {loyaltyDisc > 0 && <p className="text-[12px] text-coral">Diskon tukar poin: −{rp(loyaltyDisc)} ({redeemPts} poin)</p>}
          </div>
          {!isRental && (
            <div className="mb-3 p-3 card2 rounded-xl space-y-2">
              <p className="text-[12px] font-semibold flex items-center gap-1.5"><Icon as={Ticket} size="sm" className="text-hero" /> Kupon &amp; Gift Card</p>
              <div className="flex gap-2">
                <Input placeholder="Kode kupon" value={couponCode} onChange={e => setCouponCode(e.target.value.toUpperCase())} className="text-[12px]" />
                {appliedCoupon
                  ? <Button variant="outline" size="sm" onClick={() => { setAppliedCoupon(null); setCouponCode('') }}>Batal</Button>
                  : <Button variant="outline" size="sm" onClick={applyCoupon} className="gap-1"><Icon as={Ticket} size="sm" /> Pakai kupon</Button>}
              </div>
              <div className="flex gap-2">
                <Input placeholder="Kode gift card" value={giftCode} onChange={e => setGiftCode(e.target.value.toUpperCase())} className="text-[12px]" />
                {giftCard && giftCard.active !== false && <span className="text-[12px] self-center whitespace-nowrap">Saldo: <b>{rp(giftCard.balance)}</b></span>}
              </div>
              {giftCode && !giftCard && !adaSesiKuponServer() && <p className="text-[11px] text-coral">Gift card tidak ditemukan.</p>}
              {giftCard && giftCard.active === false && <p className="text-[11px] text-coral">{giftCard.message || 'Gift card sudah tidak aktif.'}</p>}
              {!cart.length && <p className="text-[11px] text-muted-foreground">Tambah produk dulu, lalu tekan Pakai kupon. Masukkan kode kupon/gift card dari pelanggan secara manual.</p>}
            </div>
          )}
          {!cart.length && <p className="text-muted-foreground text-[13px]">Klik produk untuk menambah.</p>}
          {cart?.map(l => { const lineKey = cartLineKey(l.p.id, l.variant?.id); return (
            <div key={lineKey} className="py-2 border-b border-line last:border-0">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-lg bg-card2 grid place-items-center text-muted-foreground"><Icon as={Package} size="md" /></span>
                <div className="min-w-0 flex-1"><b className="text-[12px] block truncate">{lineName(l.p.name, l.variant?.name)}</b><span className="text-[11px] text-muted-foreground">{l.variant?.sku ? `SKU ${l.variant.sku} · ` : ''}{rp(unitOf(l))}{isPrint && isDimensional(l.p) ? ' /lembar' : ''}{isRental ? ` · ${rp(rentalRateOf(l.p))}/hari × ${rentalDaysOf(rentalDays)} hari` : ''}</span></div>
                <div className="flex items-center gap-1.5">
                  <Button variant="secondary" size="icon" onClick={() => setQty(lineKey, l.qty - 1)} aria-label="Kurangi" className="h-7 w-7 rounded-lg"><Icon as={Minus} size="sm" strokeWidth={1.5} /></Button>
                  <span className="w-6 text-center text-[13px] font-semibold">{l.qty}</span>
                  <Button size="icon" onClick={() => setQty(lineKey, l.qty + 1)} aria-label="Tambah" className="h-7 w-7 rounded-lg bg-hero text-white"><Icon as={Plus} size="sm" strokeWidth={1.5} /></Button>
                </div>
              </div>
              {/* Pilih rak asal barang (2026-11-30): hanya bila produk punya
                  > 1 rak. Default "Otomatis (FIFO)" = perilaku lama. Rak
                  kosong tidak bisa dipilih. Pratinjau di bawahnya
                  menunjukkan pembagian pengambilan (bila qty melebihi isi
                  rak yang dipilih, kekurangannya diambil dari rak lain). */}
              {!l.p.isBundle && normalizeRacks(l.p).length > 1 && (
                <div className="mt-1.5 pl-10 space-y-1">
                  <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    Rak:
                    <Select value={l.rack || '__auto__'} onValueChange={v => setCart(c => c.map(x => cartLineKey(x.p.id, x.variant?.id) === lineKey ? { ...x, rack: v === '__auto__' ? '' : v } : x))}>
                      <SelectTrigger className="h-7 w-44 text-[12px]"><SelectValue placeholder="Otomatis (FIFO)" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__auto__">Otomatis (FIFO)</SelectItem>
                        {normalizeRacks(l.p).map(r => (
                          <SelectItem key={r.name} value={r.name} disabled={r.qty <= 0}>{r.name} — {r.qty}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </label>
                  {rackAllocText(l.p, l.qty, l.rack) && <p className="text-[11px] text-muted-foreground">Diambil: {rackAllocText(l.p, l.qty, l.rack)}</p>}
                </div>
              )}
              {isPrint && isDimensional(l.p) && (
                <div className="flex flex-wrap items-center gap-2 mt-1.5 pl-10">
                  <label className="text-[11px] text-muted-foreground flex items-center gap-1">Pjg (m)
                    <Input type="text" inputMode="decimal" value={l.lengthM ?? ''} onChange={e => setCart(c => c.map(x => cartLineKey(x.p.id, x.variant?.id) === lineKey ? { ...x, lengthM: e.target.value } : x))} className="w-16 h-7 text-[12px]" />
                  </label>
                  <label className="text-[11px] text-muted-foreground flex items-center gap-1">Lbr (m)
                    <Input type="text" inputMode="decimal" value={l.widthM ?? ''} onChange={e => setCart(c => c.map(x => cartLineKey(x.p.id, x.variant?.id) === lineKey ? { ...x, widthM: e.target.value } : x))} className="w-16 h-7 text-[12px]" />
                  </label>
                  <span className="text-[11px] font-semibold text-hero">{dimOf(l)}</span>
                </div>
              )}
            </div>
          ) })}
          {cart.length > 0 && <>
            <div className="mt-3 space-y-1 text-[13px]">
              <div className="flex justify-between text-muted-foreground"><span>{isRental ? 'Biaya sewa' : 'Subtotal'}</span><span>{rp(sub)}</span></div>
              {disc > 0 && <div className="flex justify-between text-coral"><span>Diskon produk</span><span>−{rp(disc)}</span></div>}
              {ppnOn && <div className="flex justify-between text-muted-foreground"><span>PPN {formatPpnRate(ppnRate)}%</span><span>{rp(tax)}</span></div>}
              {isRental && rentalDepositTotal > 0 && <div className="flex justify-between text-muted-foreground"><span>Deposit (dikembalikan saat barang kembali)</span><span>{rp(rentalDepositTotal)}</span></div>}
              {couponDisc > 0 && <div className="flex justify-between text-coral"><span>Diskon kupon ({appliedCoupon.coupon.code})</span><span>−{rp(couponDisc)}</span></div>}
              {loyaltyDisc > 0 && <div className="flex justify-between text-coral"><span>Tukar poin</span><span>−{rp(loyaltyDisc)}</span></div>}
              {giftPreview > 0 && <div className="flex justify-between text-muted-foreground"><span>Gift card ({giftCard.code})</span><span>−{rp(giftPreview)}</span></div>}
              <div className="flex justify-between font-disp font-semibold text-[16px] pt-1 border-t border-line"><span>Total bayar</span><span className="text-hero">{rp(total)}</span></div>
            </div>
            <div className="grid grid-cols-4 gap-1.5 mt-3">
              {METHODS?.map(([k, label, Ic]) => (
                <Button key={k} variant={method === k ? 'default' : 'secondary'} size="sm" onClick={() => setMethod(k)}
                  className="h-auto flex-col gap-1 rounded-xl py-2 text-[11px]">
                  <Icon as={Ic} size="sm" strokeWidth={1.5} />{label}
                </Button>
              ))}
            </div>
            {method === 'cash' && !splitOn && !payLater && <>
              <Input className="mt-2.5" type="text" inputMode="numeric" autoComplete="off" placeholder="Uang diterima" value={formatRibuan(paid)} onChange={e => setPaid(digitSaja(e.target.value))} onBlur={() => setPaidTersentuh(true)} aria-invalid={paidTersentuh && paid !== '' && Number(paid) < total ? true : undefined} aria-describedby={paidTersentuh && paid !== '' && Number(paid) < total ? 'err-paid' : undefined} />
              {paidTersentuh && paid !== '' && Number(paid) < total && <p id="err-paid" className="text-[12px] font-medium text-red-600 mt-1">Uang diterima kurang {rp(total - Number(paid))}.</p>}
              {Number(paid) > 0 && <div className="text-right text-[12px] mt-1">Kembalian: <b className={(change >= 0 ? 'text-lime' : 'text-coral')}>{rp(Math.abs(change))}{change < 0 ? ' kurang' : ''}</b></div>}
            </>}
            {/* Split payment fleksibel: N metode, nominal bebas */}
            <div className="mt-2.5 p-3 card2 rounded-xl space-y-2">
              <div className="flex items-center justify-between">
                <label className="form-label flex items-center gap-1.5">
                  <input type="checkbox" checked={splitOn} onChange={e => toggleSplit(e.target.checked)} className="accent-[#2563EB] w-4 h-4" disabled={payLater} />
                  Split pembayaran{splitOn ? ` (${splitRows.length} metode)` : ''}
                </label>
                <span className="text-[11px] text-muted-foreground">{splitSum > total ? `lebih ${rp(splitSum - total)}` : `sisa ${rp(splitRest)}`}</span>
              </div>
              {splitOn && <>
                {splitRows.map((row, idx) => (
                  <div key={row.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2 items-center">
                    <Select value={row.method} onValueChange={v => setSplitRows(rows => rows.map(r => r.key === row.key ? { ...r, method: v } : r))}>
                      <SelectTrigger className="w-full text-[12px]"><SelectValue placeholder="Pilih" /></SelectTrigger>
                      <SelectContent>
                        {METHODS.filter(([k]) => k === row.method || !splitRows.some(r => r.key !== row.key && r.method === k))?.map(([k, label]) =>
                          <SelectItem key={k} value={k}>{label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <Input type="text" inputMode="numeric" autoComplete="off" placeholder="Nominal" value={formatRibuan(row.amount)} onChange={e => setSplitRows(rows => rows.map(r => r.key === row.key ? { ...r, amount: digitSaja(e.target.value) } : r))} className="text-[12px]" />
                    <Button variant="ghost" size="icon" onClick={() => setSplitRows(rows => rows.filter(r => r.key !== row.key))} disabled={splitRows.length <= 1} className="h-8 w-8" title="Hapus baris ini" aria-label={`Hapus baris ${idx + 1}`}>
                      <Icon as={X} size="sm" />
                    </Button>
                  </div>
                ))}
                <Button variant="outline" size="sm" onClick={() => setSplitRows(rows => [...rows, { key: uid('sr'), method: METHODS.find(([k]) => !rows.some(r => r.method === k))?.[0] || 'qris', amount: '' }])}
                  disabled={splitRest <= 0 || splitRows.length >= METHODS.length} className="gap-1">
                  <Icon as={Plus} size="sm" /> Tambah metode
                </Button>
                {splitHasCash && <>
                  <Input type="text" inputMode="numeric" autoComplete="off" placeholder="Uang tunai diterima" value={formatRibuan(paid)} onChange={e => setPaid(digitSaja(e.target.value))} onBlur={() => setPaidTersentuh(true)} aria-invalid={paidTersentuh && paid !== '' && Number(paid) < splitAppliedCash ? true : undefined} aria-describedby={paidTersentuh && paid !== '' && Number(paid) < splitAppliedCash ? 'err-paid-split' : undefined} />
                  {paidTersentuh && paid !== '' && Number(paid) < splitAppliedCash && <p id="err-paid-split" className="text-[12px] font-medium text-red-600">Uang tunai kurang {rp(splitAppliedCash - Number(paid))}.</p>}
                  {Number(paid) > 0 && <div className="text-right text-[12px]">Kembalian: <b className={change >= 0 ? 'text-lime' : 'text-coral'}>{rp(change)}</b></div>}
                </>}
              </>}
            </div>
            {!isRental && <>
            {/* Bayar nanti — pencatatan saja, bukan pemrosesan pembayaran */}
            <label className="mt-2.5 flex items-center gap-2 text-[12px] font-semibold text-muted-foreground">
              <input type="checkbox" checked={payLater} disabled={!customerId} onChange={e => { setPayLater(e.target.checked); setSplitOn(false) }} className="accent-[#2563EB] w-4 h-4" />
              Bayar nanti (dicatat sebagai hutang pelanggan)
            </label>
            {!customerId && <p className="text-[11px] text-muted-foreground">Pilih pelanggan di atas untuk mengaktifkan bayar nanti.</p>}
            </>}
            <div className="flex gap-2 mt-3">
              <Button onClick={checkout} disabled={!paidValid || !session || payState !== ''} aria-busy={payState === 'proses'}
                className={`flex-1 h-12 text-[14px] gap-2 ${payState === 'sukses' ? 'bg-emerald-700 text-white hover:bg-emerald-700' : ''}`}>
                {payState === 'sukses' ? <><Icon as={Check} size="md" /> Transaksi tercatat</>
                  : payState === 'proses' ? <><Icon as={Loader2} size="md" className="animate-spin" /> Memproses…</>
                  : <><Icon as={CreditCard} size="md" /> {isRental ? `Sewa & Bayar ${rp(total)}` : payLater ? `Catat Hutang ${rp(total)}` : `Bayar ${rp(total)}`}</>}
              </Button>
              <Button onClick={doHoldOrder} variant="outline" className="h-12 gap-1" title={isRental ? 'Sewa tidak bisa ditahan' : 'Tahan order ini sementara'} disabled={isRental}>
                <Icon as={Pause} size="md" /> Tahan
              </Button>
            </div>
          </>}
        </div>
      </div>

      {/* ============ PANEL BAWAH: sesi / tahan / retur / hutang ============ */}
      <div className="card p-4 mt-4">
        <div className="flex gap-2 flex-wrap mb-4">
          {panelTabs.map(([k, label]) => (
            <Button key={k} variant={panel === k ? 'default' : 'secondary'} size="sm" onClick={() => setPanel(k)}
              className="h-8 rounded-full">
              {label}
              {k === 'tahan' && posData.held.length > 0 && <Badge className="ml-1 bg-white text-hero">{posData.held.length}</Badge>}
              {k === 'hutang' && posData.receivables.filter(r => r.status !== 'Lunas').length > 0 && <Badge className="ml-1 bg-white text-coral">{posData.receivables.filter(r => r.status !== 'Lunas').length}</Badge>}
            </Button>
          ))}
          {isCafe && (
            <Button variant={panel === 'antrean' ? 'default' : 'secondary'} size="sm" onClick={() => { refreshAntrean(); setPanel('antrean') }}
              className="h-8 rounded-full">
              Pesanan Masuk
              {cafeQueue.length > 0 && <Badge className="ml-1 bg-white text-hero">{cafeQueue.length}</Badge>}
            </Button>
          )}
        </div>

        {panel === 'antrean' && isCafe && (
          <div className="space-y-2.5">
            <p className="text-[12px] text-muted-foreground">Pesanan self-order dari QR meja (status Menunggu Bayar / Dibayar). Muat ke keranjang untuk dibayar di kasir — pesanan online-nya tetap dicatat di Pesanan Online.</p>
            {cafeQueue.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada pesanan masuk dari meja.</p>}
            {cafeQueue.map(o => (
              <div key={o.id} className="card2 p-3 rounded-xl flex flex-wrap items-center gap-3">
                <div className="flex-1 min-w-[200px]">
                  <b className="text-[13px]">{o.tableName || o.tableId}</b>
                  <span className="pill bg-amber-100 text-amber-700 ml-2">{o.status}</span>
                  <div className="text-[12px] text-muted-foreground">{o.number || o.id} · {o.customerName || '—'} · {(o.items || []).map(i => `${i.qty}× ${lineName(i.name, i.variantName)}`).join(', ')}</div>
                </div>
                <b className="text-[13px]">{rp(o.total || 0)}</b>
                <Button size="sm" onClick={() => loadOrderToCart(o)}>Muat ke keranjang</Button>
              </div>
            ))}
          </div>
        )}

        {panel === 'sesi' && (
          <div className="space-y-3">
            {session ? (
              <div className="flex flex-wrap items-center gap-3 text-[13px]">
                <span><b>Sesi berjalan:</b> {session.cashier} · dibuka {new Date(session.openedAt).toLocaleString('id-ID')}</span>
                <span>Kas awal: <b>{rp(session.openingCash)}</b></span>
                <span>Penjualan tunai: <b>{rp(session.cashSales)}</b></span>
                <span>Penjualan non-tunai (termasuk gift card): <b>{rp(session.nonCashSales)}</b></span>
                <span>Transaksi: <b>{session.txCount}</b></span>
                <Button onClick={() => setCloseSesiModal(true)} variant="outline" className="ml-auto gap-2"><Icon as={Clock3} size="md" /> Tutup Sesi</Button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3 text-[13px]">
                <span>Tidak ada sesi kasir yang terbuka.</span>
                <Button onClick={() => setOpenSesiModal(true)} className="gap-2"><Icon as={Clock3} size="md" /> Buka Sesi</Button>
              </div>
            )}
            <h4 className="font-disp font-semibold text-[13px] pt-2 flex items-center gap-2"><Icon as={History} size="md" /> Riwayat Sesi</h4>
            {posData.sessions.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada sesi kasir. Buka sesi untuk mulai berjualan.</p>}
            {posData.sessions.slice(0, 8).map(s => (
              <div key={s.id} className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] border-b border-line last:border-0 py-2">
                <span className="font-mono text-muted-foreground">{s.id}</span>
                <span>{s.cashier}</span>
                <span>{new Date(s.openedAt).toLocaleString('id-ID')}{s.closedAt ? ` → ${new Date(s.closedAt).toLocaleString('id-ID')}` : ''}</span>
                <span>Kas awal {rp(s.openingCash)}</span>
                <span>Penjualan {rp(s.totalSales)}</span>
                {s.status === 'closed' && <>
                  <span>Kas akhir {rp(s.closingCash)}</span>
                  <span>Seharusnya {rp(s.expectedCash)}</span>
                  <b className={s.difference === 0 ? 'text-lime' : 'text-coral'}>Selisih {s.difference > 0 ? '+' : ''}{rp(s.difference)}</b>
                </>}
                {s.status === 'open' && <Badge>Berjalan</Badge>}
              </div>
            ))}
          </div>
        )}

        {panel === 'tahan' && (
          <div className="space-y-3">
            <div className="flex gap-2">
              <Input placeholder="Catatan untuk order yang ditahan (mis. nama pelanggan / meja)" value={heldNote} onChange={e => setHeldNote(e.target.value)} className="text-[13px]" />
            </div>
            {posData.held.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada order tertahan. Klik tombol <b>Tahan</b> di keranjang untuk menyimpan keranjang sementara.</p>}
            {posData.held.map(h => (
              <div key={h.id} className="flex flex-wrap items-center gap-3 text-[13px] border-b border-line last:border-0 py-2">
                <span className="font-mono text-muted-foreground">{h.id}</span>
                <span>{new Date(h.createdAt).toLocaleString('id-ID')}</span>
                <span>{h.customerName || 'Umum'}</span>
                <span>{h.items.length} baris</span>
                {h.businessMode && <span className="pill bg-hero-soft text-hero">Mode {BUSINESS_MODE_LABELS[h.businessMode] || h.businessMode}</span>}
                {h.note && <span className="text-muted-foreground">“{h.note}”</span>}
                <span className="ml-auto flex gap-2">
                  <Button size="sm" onClick={() => doRecallHeld(h)} className="gap-1"><Icon as={Play} size="sm" /> Panggil</Button>
                  <Button size="sm" variant="outline" onClick={() => { removeHeld(h.id); refreshPos() }}><Icon as={X} size="sm" /></Button>
                </span>
              </div>
            ))}
          </div>
        )}

        {panel === 'retur' && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Select value={(returnTxId) || '__all__'} onValueChange={v => { setReturnTxId((v === '__all__' ? '' : v)); setReturnQty({}) }}>
                <SelectTrigger className="flex-1 min-w-[220px] text-[13px]"><SelectValue placeholder="Pilih transaksi yang mau diretur…" /></SelectTrigger>
                <SelectContent>
                <SelectItem value="__all__">Pilih transaksi yang mau diretur…</SelectItem>
                  {db.txs.slice().reverse().slice(0, 30).map(t => (
                    <SelectItem key={t.id} value={t.id}>{new Date(t.date).toLocaleString('id-ID')} · {t.customerName || 'Umum'} · {rp(t.total)} · {t.id}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input placeholder="Alasan retur (mis. barang rusak)" value={returnReason} onChange={e => setReturnReason(e.target.value)} className="flex-1 min-w-[200px] text-[13px]" />
            </div>
            {returnTx && (
              <div className="space-y-2">
                {returnTx.items?.map(it => {
                  const rKey = it.variantId ? `${it.productId}::${it.variantId}` : it.productId
                  const max = (it.qty || 0) - (alreadyReturned[rKey] || 0)
                  if (it.isBundle) return <p key={rKey} className="text-[12px] text-muted-foreground">{it.name}: paket tidak bisa diretur per item di sini.</p>
                  return (
                    <div key={rKey}>
                      <div className="flex items-center gap-3 text-[13px]">
                        <span className="flex-1">{lineName(it.name, it.variantName)} <span className="text-muted-foreground">(dibeli {it.qty}, sudah diretur {alreadyReturned[rKey] || 0})</span></span>
                        <span className="text-muted-foreground">{rp(it.price)}</span>
                        <Input type="number" min="0" max={max} placeholder="0" disabled={max <= 0}
                          value={returnQty[rKey] ?? ''} onChange={e => setReturnQty(q => ({ ...q, [rKey]: e.target.value }))}
                          className="w-20 text-[13px]" />
                        <span className="text-muted-foreground w-14 text-right">maks {max}</span>
                        <Select value={returnCondition[rKey] || 'good'} onValueChange={v => setReturnCondition(c => ({ ...c, [rKey]: v }))}>
                          <SelectTrigger className="w-36 text-[13px]" aria-label={`Kondisi retur ${lineName(it.name, it.variantName)}`}><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="good">Layak jual</SelectItem>
                            <SelectItem value="damaged">Rusak / cacat</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      {returnCondition[rKey] === 'damaged' && <p className="text-[11px] text-red-600 pl-1 mt-0.5">Masuk stok rusak terpisah, tidak dijual lagi.</p>}
                      {returnCondition[rKey] !== 'damaged' && it.racks?.length > 0 && (
                        <p className="text-[11px] text-muted-foreground pl-1 mt-0.5">
                          {Number(returnQty[rKey]) > 0
                            ? `Kembali ke: ${racksToText(allocateReturn(it.racks, Math.floor(Number(returnQty[rKey]) || 0), alreadyReturned[rKey] || 0))}`
                            : `Diambil dari: ${racksToText(it.racks)}`}
                        </p>
                      )}
                    </div>
                  )
                })}
                <Button onClick={doReturn} className="gap-2"><Icon as={RotateCcw} size="md" /> Proses Retur</Button>
              </div>
            )}
            <h4 className="font-disp font-semibold text-[13px] pt-2">Riwayat Retur</h4>
            {posData.returns.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada retur.</p>}
            {posData.returns.slice(0, 10).map(r => (
              <div key={r.id} className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] border-b border-line last:border-0 py-2">
                <span className="font-mono text-muted-foreground">{r.id}</span>
                <span>{new Date(r.date).toLocaleString('id-ID')}</span>
                <span>{r.customerName || 'Umum'}</span>
                <span>{r.items?.map(i => `${i.qty}× ${lineName(i.name, i.variantName)}`).join(', ')}</span>
                {r.items?.some(i=>i.condition==='damaged') && <span className="text-red-600 font-semibold">ada rusak/cacat</span>}{r.reason && <span className="text-muted-foreground">“{r.reason}”</span>}
                <b className="text-coral">{rp(r.total)}</b>
                <button type="button" onClick={() => setReturnReceipt(r)} className="inline-flex items-center gap-1 text-hero font-medium"><Icon as={Printer} size="sm" /> Cetak ulang</button>
              </div>
            ))}
          </div>
        )}

        {panel === 'hutang' && (
          <div className="space-y-2">
            <p className="text-[12px] text-muted-foreground">Pembayaran “bayar nanti” di kasir dicatat di sini sebagai hutang pelanggan. Ini pencatatan saja, bukan pemrosesan pembayaran.</p>
            {posData.receivables.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada hutang pelanggan.</p>}
            {posData.receivables.map(r => (
              <div key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] border-b border-line last:border-0 py-2">
                <span className="font-mono text-muted-foreground">{r.id}</span>
                <span>{new Date(r.createdAt).toLocaleString('id-ID')}</span>
                <span className="flex-1">{r.customerName} <span className="text-muted-foreground">(transaksi {r.txId})</span></span>
                <b>{rp(r.total)}</b>
                {r.status === 'Lunas'
                  ? <Badge className="bg-lime-soft text-lime">Lunas {r.paidAt ? new Date(r.paidAt).toLocaleDateString('id-ID') : ''}</Badge>
                  : <><Badge variant="outline" className="text-coral border-coral">Belum lunas</Badge>
                    <Button size="sm" onClick={() => doPayReceivable(r)}>Tandai lunas</Button></>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ============ MODAL BUKA SESI ============ */}
      <Dialog open={openSesiModal} onOpenChange={setOpenSesiModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Buka Sesi Kasir</DialogTitle>
            <DialogDescription>Isi nama kasir dan jumlah kas awal di laci. Tanpa sesi terbuka, kasir tidak bisa berjualan.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="form-label block mb-1.5">Nama kasir</label>
              <Input value={cashierName} onChange={e => setCashierName(e.target.value)} placeholder="Nama kasir" />
            </div>
            <div>
              <label className="form-label block mb-1.5">Kas awal (Rp)</label>
                <Input type="text" inputMode="numeric" autoComplete="off" value={formatRibuan(openingCash)} onChange={e => setOpeningCash(digitSaja(e.target.value))} placeholder="0" />
            </div>
            <Button onClick={doOpenSession} className="w-full h-11">Buka Sesi</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ============ MODAL TUTUP SESI ============ */}
      <Dialog open={closeSesiModal} onOpenChange={setCloseSesiModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tutup Sesi Kasir</DialogTitle>
            <DialogDescription>Hitung uang tunai di laci dan isi kas akhir. Selisih dihitung otomatis dari penjualan tunai sesi ini.</DialogDescription>
          </DialogHeader>
          {session && (
            <div className="space-y-3">
              <div className="card2 p-3 space-y-1 text-[13px]">
                <div className="flex justify-between"><span>Kasir</span><b>{session.cashier}</b></div>
                <div className="flex justify-between"><span>Kas awal</span><b>{rp(session.openingCash)}</b></div>
                <div className="flex justify-between"><span>Penjualan tunai</span><b>{rp(session.cashSales)}</b></div>
                <div className="flex justify-between"><span>Retur tunai</span><b>−{rp(session.cashReturns)}</b></div>
                <div className="flex justify-between"><span>Penjualan non-tunai</span><b>{rp(session.nonCashSales)}</b></div>
                <div className="flex justify-between"><span>Jumlah transaksi</span><b>{session.txCount}</b></div>
                <div className="flex justify-between border-t border-line pt-1"><span>Kas seharusnya ada</span><b>{rp(expectedCash)}</b></div>
              </div>
              <div>
                <label className="form-label block mb-1.5">Kas akhir dihitung (Rp)</label>
                <Input type="text" inputMode="numeric" autoComplete="off" value={formatRibuan(closingCash)} onChange={e => setClosingCash(digitSaja(e.target.value))} placeholder="0" />
                {closingCash !== '' && (
                  <p className={'text-[13px] mt-1 font-semibold ' + (closingDiff === 0 ? 'text-lime' : 'text-coral')}>
                    Selisih: {closingDiff > 0 ? '+' : ''}{rp(closingDiff)} {closingDiff === 0 ? '(pas)' : closingDiff > 0 ? '(lebih)' : '(kurang)'}
                  </p>
                )}
              </div>
              <Button onClick={doCloseSession} className="w-full h-11">Tutup Sesi</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
