// Retensi 3 bulan kalender SEMUA data riwayat/transaksi + Pusat
// Download/Arsip Data (2027-01-02, pilihan A paduka). Satu kebenaran
// klien; cerminan identik blok prune ada di api/_cloud-core.js dan
// server/index.js (ubah bersamaan — server tidak mengimpor dari src).
// CATATAN PEMULIHAN: file ini hilang dari working tree ±09.17 WIB
// 2027-01-02 bersama komponen + tesnya; blok prune dipulihkan persis
// dari cerminan api/_cloud-core.js, bagian download dibangun ulang
// sesuai katalog yang sama. Aturan: hanya 3 bulan kalender TERMASUK
// bulan berjalan Asia/Jakarta; hanya dokumen TERTUTUP kedaluwarsa
// dihapus, dokumen TERBUKA + master selamat, saldo dilipat bukan
// disalin, anti-bangkit filter tanggal+status dan tombstone
// tk_retensi_penanda (id koleksi saja).

export const RETENSI_BULAN = 3
const BULAN_SAH_RETENSI = /^\d{4}-(0[1-9]|1[0-2])$/
const NAMA_BULAN_RETENSI = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

export function bulanJakartaRetensi(sekarang = Date.now()) {
  const d = sekarang instanceof Date ? sekarang : new Date(sekarang)
  if (isNaN(d)) return null
  const bagian = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit' }).formatToParts(d)
  const tahun = bagian.find(p => p.type === 'year')?.value
  const bulan = bagian.find(p => p.type === 'month')?.value
  return tahun && bulan ? `${tahun}-${bulan}` : null
}
export function tanggalJakartaRetensi(sekarang = Date.now()) {
  const d = sekarang instanceof Date ? sekarang : new Date(sekarang)
  if (isNaN(d)) return null
  const bagian = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d)
  const ambil = t => bagian.find(p => p.type === t)?.value
  const [tahun, bulan, hari] = [ambil('year'), ambil('month'), ambil('day')]
  return tahun && bulan && hari ? `${tahun}-${bulan}-${hari}` : null
}
export function tambahBulanRetensi(bulan, n) {
  if (!BULAN_SAH_RETENSI.test(String(bulan || ''))) return null
  const total = Number(bulan.slice(0, 4)) * 12 + (Number(bulan.slice(5, 7)) - 1) + n
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}
export function bulanTertuaRetensiData(sekarang = Date.now()) {
  const kini = bulanJakartaRetensi(sekarang)
  return kini ? tambahBulanRetensi(kini, -(RETENSI_BULAN - 1)) : null
}
export function daftarBulanRetensiData(sekarang = Date.now()) {
  const tertua = bulanTertuaRetensiData(sekarang)
  if (!tertua) return []
  return Array.from({ length: RETENSI_BULAN }, (_, i) => tambahBulanRetensi(tertua, i))
}
export function namaBulanRetensi(bulan) {
  if (!BULAN_SAH_RETENSI.test(String(bulan || ''))) return String(bulan || '')
  return `${NAMA_BULAN_RETENSI[Number(bulan.slice(5, 7)) - 1]} ${bulan.slice(0, 4)}`
}
export function jadwalHapusRetensi(sekarang = Date.now()) {
  const kini = bulanJakartaRetensi(sekarang)
  if (!kini) return null
  return { tanggal: `${tambahBulanRetensi(kini, 1)}-01`, bulanTerhapus: bulanTertuaRetensiData(sekarang) }
}
// Bulan satu nilai tanggal dokumen: potongan 'YYYY-MM' apa adanya
// untuk string bertanggal (konsisten rekap absensi); nilai lain yang
// bisa diparse diturunkan menurut Asia/Jakarta. Null = tidak sah.
export function bulanNilaiRetensi(v) {
  if (v == null || v === '') return null
  const s = String(v)
  const potong = s.slice(0, 7)
  if (BULAN_SAH_RETENSI.test(potong) && /^\d{4}-\d{2}(-\d{2})?([T ]|$)/.test(s)) return potong
  return bulanJakartaRetensi(v)
}
export function bulanKedaluwarsaRetensi(bulan, sekarang = Date.now()) {
  const tertua = bulanTertuaRetensiData(sekarang)
  return !!(tertua && BULAN_SAH_RETENSI.test(String(bulan || '')) && String(bulan) < tertua)
}

const klonRetensi = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))
const daftarRetensi = (db, k) => (Array.isArray(db?.[k]) ? db[k] : [])
const statusRetensi = r => String(r?.status || '').trim().toLowerCase()
const angkaRetensi = v => { const n = Number(v); return Number.isFinite(n) ? n : 0 }

// Sisa tagih invoice / sisa hutang bill (dokumen terbuka selamat).
export function sisaInvoiceRetensi(inv) {
  const dariPembayaran = (Array.isArray(inv?.payments) ? inv.payments : [])
    .reduce((s, p) => s + angkaRetensi(p?.amount), 0)
  const dibayar = Math.max(dariPembayaran, angkaRetensi(inv?.paidAmount))
  return Math.max(0, angkaRetensi(inv?.total) - dibayar)
}
export function sisaBillRetensi(bill) {
  const dibayar = (Array.isArray(bill?.payments) ? bill.payments : [])
    .reduce((s, p) => s + angkaRetensi(p?.amount), 0)
  return Math.max(0, angkaRetensi(bill?.total) - dibayar)
}

// --- Konteks relasi: dokumen terbuka yang menyelamatkan induknya ---
function konteksRetensi(db, sekarang) {
  const hariIni = tanggalJakartaRetensi(sekarang)
  const ctx = { hariIni, sekarang }
  ctx.piutangTerbukaTx = new Set(daftarRetensi(db, 'tk_pos_receivables')
    .filter(r => statusRetensi(r) !== 'lunas').map(r => String(r?.txId)))
  ctx.rentalAktifTx = new Set(daftarRetensi(db, 'rentals')
    .filter(r => statusRetensi(r) === 'active' || statusRetensi(r) === 'aktif')
    .flatMap(r => [r?.txId, r?.id]).filter(v => v != null).map(String))
  ctx.invoiceById = new Map(daftarRetensi(db, 'invoices').filter(r => r?.id != null).map(r => [String(r.id), r]))
  ctx.invoiceTerbuka = new Set([...ctx.invoiceById].filter(([, inv]) => sisaInvoiceRetensi(inv) > 0).map(([id]) => id))
  ctx.soById = new Map(daftarRetensi(db, 'tk_sales_orders').filter(r => r?.id != null).map(r => [String(r.id), r]))
  ctx.poById = new Map(daftarRetensi(db, 'purchases').filter(r => r?.id != null).map(r => [String(r.id), r]))
  ctx.billByPo = new Map()
  for (const b of daftarRetensi(db, 'tk_vendor_bills')) {
    if (b?.poId == null) continue
    const arr = ctx.billByPo.get(String(b.poId)) || []
    arr.push(b); ctx.billByPo.set(String(b.poId), arr)
  }
  ctx.deliveryTerbukaSo = new Set(daftarRetensi(db, 'tk_deliveries')
    .filter(r => ['siap', 'dikirim'].includes(statusRetensi(r)) && r?.salesOrderId != null)
    .map(r => String(r.salesOrderId)))
  ctx.leadDirujuk = new Set([
    ...daftarRetensi(db, 'tk_crm_opportunities')
      .filter(r => !['menang', 'kalah'].includes(statusRetensi(r) || String(r?.stage || '').toLowerCase()))
      .map(r => r?.leadId),
    ...daftarRetensi(db, 'tk_crm_activities').filter(r => r?.done !== true).map(r => r?.leadId),
  ].filter(v => v != null).map(String))
  ctx.proyekDirujuk = new Set(daftarRetensi(db, 'tk_timesheets')
    .filter(r => !bulanKedaluwarsaRetensi(bulanNilaiRetensi(r?.date), sekarang))
    .map(r => r?.projectId).filter(v => v != null).map(String))
  ctx.jobBerpelamar = new Set(((db?.tk_recruitment?.applicants) || [])
    .filter(r => !['diterima', 'ditolak'].includes(String(r?.stage || '').toLowerCase())
      || !bulanKedaluwarsaRetensi(bulanNilaiRetensi(r?.createdAt), sekarang))
    .map(r => r?.jobId).filter(v => v != null).map(String))
  ctx.bomDirujuk = new Set(daftarRetensi(db, 'tk_mos')
    .filter(r => !['selesai', 'dibatalkan'].includes(statusRetensi(r)))
    .map(r => r?.bomId).filter(v => v != null).map(String))
  ctx.moById = new Map(daftarRetensi(db, 'tk_mos').filter(r => r?.id != null).map(r => [String(r.id), r]))
  ctx.mutasiCocok = new Set(daftarRetensi(db, 'tk_bank_recon')
    .map(r => r?.statementId ?? r?.mutasiId).filter(v => v != null).map(String))
  ctx.mutasiTersimpan = new Set(daftarRetensi(db, 'tk_bank_statements')
    .filter(r => r?.id != null).map(r => String(r.id)))
  // Harga pemasok terbaru per pemasok+produk yang masih berlaku = master.
  ctx.hargaTerbaru = new Set()
  {
    const perKunci = new Map()
    for (const r of daftarRetensi(db, 'tk_supplier_prices')) {
      const kunci = `${r?.supplierId}|${r?.productId}`
      const ada = perKunci.get(kunci)
      if (!ada || String(r?.createdAt || '') > String(ada?.createdAt || '')) perKunci.set(kunci, r)
    }
    for (const r of perKunci.values())
      if (!r?.validUntil || String(r.validUntil).slice(0, 10) >= (hariIni || ''))
        if (r?.id != null) ctx.hargaTerbaru.add(String(r.id))
  }
  return ctx
}

// Aturan per koleksi: tanggal(row,ctx) = nilai penentu bulan;
// tertutup(row,ctx,db) = boleh diprune bila bulannya kedaluwarsa.
// Koleksi yang tidak terdaftar di sini = master, tidak pernah diprune.
const ATURAN_RETENSI = {
  txs: {
    tanggal: r => r?.date,
    tertutup: (r, ctx) => !ctx.piutangTerbukaTx.has(String(r?.id))
      && !ctx.rentalAktifTx.has(String(r?.id))
      && !(r?.rentalId != null && ctx.rentalAktifTx.has(String(r.rentalId)))
      && !(r?.tableId && !r?.kitchenDone && String(r?.date || '').slice(0, 10) === ctx.hariIni),
  },
  tk_pos_returns: { tanggal: r => r?.date, tertutup: () => true },
  tk_pos_sessions: {
    tanggal: r => r?.closedAt || r?.openedAt || r?.createdAt,
    tertutup: r => statusRetensi(r) === 'closed' || statusRetensi(r) === 'tutup',
  },
  tk_pos_receivables: {
    tanggal: r => r?.paidAt || r?.createdAt,
    tertutup: r => statusRetensi(r) === 'lunas',
  },
  tk_held_orders: { tanggal: r => r?.createdAt, tertutup: () => true },
  tk_online_orders: {
    tanggal: r => (statusRetensi(r) === 'selesai' ? (r?.completedAt || r?.createdAt) : r?.createdAt),
    tertutup: r => ['selesai', 'dibatalkan', 'batal'].includes(statusRetensi(r)),
  },
  tk_abandoned_carts: { tanggal: r => r?.createdAt, tertutup: () => true },
  rentals: {
    tanggal: r => r?.returnedAt || r?.rentedAt,
    tertutup: r => ['returned', 'kembali', 'selesai'].includes(statusRetensi(r)),
  },
  reservations: {
    tanggal: r => r?.receivedAt || r?.cancelledAt || r?.createdAt,
    tertutup: r => ['received', 'cancelled', 'canceled'].includes(statusRetensi(r)),
  },
  tk_coupons: {
    tanggal: r => r?.expiresAt || r?.createdAt,
    tertutup: (r, ctx) => r?.active === false
      || (r?.expiresAt && String(r.expiresAt).slice(0, 10) < (ctx.hariIni || ''))
      || (r?.usageLimit != null && angkaRetensi(r?.usedCount) >= angkaRetensi(r.usageLimit)),
  },
  tk_gift_cards: {
    tanggal: r => r?.createdAt,
    tertutup: r => r?.active === false || angkaRetensi(r?.balance) <= 0,
  },
  tk_sales: {
    tanggal: r => r?.date,
    tertutup: r => ['done', 'cancelled', 'canceled', 'selesai', 'dibatalkan'].includes(statusRetensi(r)),
  },
  tk_crm_leads: {
    tanggal: r => r?.createdAt,
    tertutup: (r, ctx) => ['menang', 'kalah'].includes(statusRetensi(r) || String(r?.stage || '').toLowerCase())
      && !ctx.leadDirujuk.has(String(r?.id)),
  },
  tk_crm_opportunities: {
    tanggal: r => r?.createdAt,
    tertutup: r => ['menang', 'kalah'].includes(statusRetensi(r) || String(r?.stage || '').toLowerCase()),
  },
  tk_crm_activities: {
    tanggal: r => r?.dueDate || r?.createdAt,
    tertutup: r => r?.done === true,
  },
  tk_quotations: {
    tanggal: r => r?.date,
    tertutup: (r, ctx) => statusRetensi(r) === 'converted'
      || (['draft', 'sent'].includes(statusRetensi(r)) && r?.validUntil
        && String(r.validUntil).slice(0, 10) < (ctx.hariIni || '')),
  },
  tk_sales_orders: {
    tanggal: r => r?.date,
    tertutup: (r, ctx) => {
      const s = statusRetensi(r)
      if (['done', 'cancelled', 'canceled'].includes(s)) return true
      if (s === 'invoiced') {
        const inv = r?.invoiceId != null ? ctx.invoiceById.get(String(r.invoiceId)) : null
        const invoiceLunas = inv ? sisaInvoiceRetensi(inv) <= 0 : false
        return invoiceLunas && !ctx.deliveryTerbukaSo.has(String(r?.id))
      }
      return false
    },
  },
  tk_deliveries: {
    tanggal: r => r?.date,
    tertutup: r => ['selesai', 'done'].includes(statusRetensi(r)),
  },
  invoices: {
    tanggal: r => r?.date || r?.at,
    tertutup: r => sisaInvoiceRetensi(r) <= 0,
  },
  tk_ar_followups: {
    tanggal: r => r?.date,
    tertutup: (r, ctx) => !(r?.invoiceId != null && ctx.invoiceTerbuka.has(String(r.invoiceId)))
      && !(r?.nextDate && String(r.nextDate).slice(0, 10) > (ctx.hariIni || '')),
  },
  purchases: {
    tanggal: r => r?.date,
    tertutup: (r, ctx) => {
      const s = statusRetensi(r)
      if (['selesai', 'dibatalkan', 'batal'].includes(s)) return true
      if (s === 'diterima penuh' || s === 'diterima') {
        const bills = ctx.billByPo.get(String(r?.id)) || []
        if (!bills.length) return false // belum ditagih vendor bill
        // Seluruh porsi diterima harus sudah ditagih + bill lunas.
        const ditagih = {}
        for (const b of bills) for (const l of b?.items || [])
          ditagih[l?.productId] = (ditagih[l?.productId] || 0) + angkaRetensi(l?.qty)
        const penuh = (r?.items || []).every(l =>
          (ditagih[l?.productId] || 0) >= angkaRetensi(l?.receivedQty ?? l?.qty))
        return penuh && bills.every(b => sisaBillRetensi(b) <= 0)
      }
      return false
    },
  },
  tk_rfqs: {
    tanggal: r => r?.date || r?.createdAt,
    tertutup: r => ['ditutup', 'closed'].includes(statusRetensi(r)),
  },
  tk_receipts: {
    tanggal: r => r?.date,
    tertutup: (r, ctx) => {
      const po = r?.poId != null ? ctx.poById.get(String(r.poId)) : null
      if (!po) return true
      return ATURAN_RETENSI.purchases.tertutup(po, ctx)
    },
  },
  tk_vendor_bills: {
    tanggal: r => r?.date,
    tertutup: r => sisaBillRetensi(r) <= 0,
  },
  tk_supplier_prices: {
    tanggal: r => r?.createdAt,
    tertutup: (r, ctx) => !ctx.hargaTerbaru.has(String(r?.id)),
  },
  tk_reorder_suggestions: { tanggal: r => r?.date || r?.createdAt, tertutup: () => true },
  expenses: { tanggal: r => r?.at || r?.date, tertutup: () => true },
  tk_bank_statements: {
    tanggal: r => r?.date,
    tertutup: (r, ctx) => ctx.mutasiCocok.has(String(r?.id)),
  },
  tk_bank_recon: {
    tanggal: r => r?.matchedAt || r?.date,
    tertutup: (r, ctx) => {
      const mid = r?.statementId ?? r?.mutasiId
      return mid == null || !ctx.mutasiTersimpan.has(String(mid))
        || ctx.mutasiCocok.has(String(mid))
    },
  },
  tk_stock_moves: { tanggal: r => r?.date, tertutup: () => true },
  opname: { tanggal: r => r?.date, tertutup: () => true },
  tk_lots: {
    tanggal: r => r?.expiryDate,
    tertutup: r => angkaRetensi(r?.qty) <= 0,
  },
  tk_boms: {
    tanggal: r => r?.updatedAt || r?.createdAt,
    tertutup: (r, ctx) => r?.active === false && !ctx.bomDirujuk.has(String(r?.id)),
  },
  tk_mos: {
    tanggal: r => r?.dateEnd || r?.finishedAt || r?.createdAt || r?.dateStart,
    tertutup: r => ['selesai', 'dibatalkan'].includes(statusRetensi(r)),
  },
  tk_work_orders: {
    tanggal: r => r?.finishedAt || r?.createdAt,
    tertutup: (r, ctx) => {
      if (!['selesai', 'dibatalkan'].includes(statusRetensi(r))) return false
      const mo = r?.moId != null ? ctx.moById.get(String(r.moId)) : null
      return !mo || ['selesai', 'dibatalkan'].includes(statusRetensi(mo))
    },
  },
  tk_leaves: {
    tanggal: r => r?.startDate,
    tertutup: (r, ctx) => {
      const s = statusRetensi(r)
      if (s === 'ditolak') return true
      if (s === 'disetujui')
        return !(r?.endDate && String(r.endDate).slice(0, 10) >= (ctx.hariIni || ''))
      return false // menunggu selamat
    },
  },
  tk_contracts: {
    tanggal: r => r?.endDate || r?.startDate,
    tertutup: (r, ctx) => statusRetensi(r) === 'berakhir'
      || (r?.endDate && String(r.endDate).slice(0, 10) < (ctx.hariIni || '')),
  },
  tk_expense_claims: {
    tanggal: r => r?.paidAt || r?.decidedAt || r?.date,
    tertutup: r => ['dibayar', 'ditolak'].includes(statusRetensi(r)),
  },
  tk_projects: {
    tanggal: r => r?.deadline || r?.createdAt,
    tertutup: (r, ctx) => statusRetensi(r) === 'selesai' && !ctx.proyekDirujuk.has(String(r?.id)),
  },
  tk_timesheets: { tanggal: r => r?.date, tertutup: () => true },
  tk_helpdesk: {
    tanggal: r => r?.date || r?.createdAt,
    tertutup: r => ['selesai', 'done'].includes(statusRetensi(r)),
  },
  tk_repairs: {
    tanggal: r => r?.date,
    tertutup: r => ['selesai', 'dibatalkan'].includes(statusRetensi(r)),
  },
  tk_marketing: {
    tanggal: r => r?.createdAt,
    tertutup: r => ['selesai', 'done'].includes(statusRetensi(r)),
  },
  tk_campaign_queue: {
    tanggal: r => r?.sentAt || r?.createdAt,
    tertutup: r => ['terkirim', 'gagal'].includes(statusRetensi(r)),
  },
  tk_campaign_clicks: { tanggal: r => r?.at, tertutup: () => true },
  tk_audit_log: { tanggal: r => r?.at, tertutup: () => true },
  // Kontainer warisan mati: prune defensif baris bertanggal tertutup.
  tk_finance: { tanggal: r => r?.date || r?.at || r?.createdAt, tertutup: () => true },
  tk_scm: { tanggal: r => r?.date || r?.at || r?.createdAt, tertutup: () => true },
  tk_hr: { tanggal: r => r?.date || r?.at || r?.createdAt, tertutup: () => true },
  tk_outlets: { tanggal: r => r?.date || r?.at || r?.createdAt, tertutup: () => true },
}
export const KOLEKSI_RETENSI = Object.keys(ATURAN_RETENSI)

// --- Penanda (tombstone) generik ---
const idSkalarRetensi = v => ((typeof v === 'string' || typeof v === 'number') && String(v).length <= 200) ? v : null
export function penandaBersihRetensi(e) {
  if (!e || typeof e !== 'object' || idSkalarRetensi(e.id) == null) return null
  if (typeof e.collection !== 'string' || !e.collection || e.collection.length > 64) return null
  const out = { collection: e.collection, id: e.id }
  if (BULAN_SAH_RETENSI.test(String(e.bulan || ''))) out.bulan = String(e.bulan)
  if (e.at && Number.isFinite(Date.parse(e.at))) out.at = String(e.at).slice(0, 40)
  out.alasan = 'retensi'
  return out
}
// Penanda boleh dibuang bila bulannya sudah jauh lewat jendela
// retensi (>= 2 jendela): baris aslinya saat itu pasti ditolak lapis
// tanggal+status. Penanda tanpa bulan sah dipertahankan fail-safe.
export function bersihkanPenandaRetensi(penanda, sekarang = Date.now()) {
  const tertua = bulanTertuaRetensiData(sekarang)
  const batas = tertua ? tambahBulanRetensi(tertua, -6) : null
  return (penanda || []).map(penandaBersihRetensi).filter(e => {
    if (!e) return false
    if (!batas || !e.bulan) return true
    if (e.bulan >= batas) return true
    // Penanda yang baru dibuat untuk baris sangat tua tetap disimpan
    // sampai penandanya sendiri tua (sudah punya waktu menyebar);
    // membuangnya seketika membuka bangkit lewat ubah tanggal.
    const bulanAt = e.at ? bulanJakartaRetensi(e.at) : null
    return !bulanAt || bulanAt >= tertua
  })
}
export function gabungPenandaRetensi(...daftar) {
  let sekarang = Date.now()
  if (daftar.length && (typeof daftar[daftar.length - 1] === 'number' || daftar[daftar.length - 1] instanceof Date))
    sekarang = daftar.pop()
  const byKunci = new Map()
  for (const list of daftar) for (const e of list || []) {
    const bersih = penandaBersihRetensi(e)
    if (!bersih) continue
    const kunci = `${bersih.collection}|${bersih.id}`
    if (!byKunci.has(kunci)) byKunci.set(kunci, bersih)
  }
  return bersihkanPenandaRetensi([...byKunci.values()], sekarang)
}

// --- Saldo bawaan tk_retensi_saldo ---
export function saldoRetensiBersih(s) {
  const out = { sampaiBulan: null, jurnalSampai: null, produkBiaya: {}, cutiTerpakai: {} }
  if (!s || typeof s !== 'object') return out
  if (BULAN_SAH_RETENSI.test(String(s.sampaiBulan || ''))) out.sampaiBulan = String(s.sampaiBulan)
  if (BULAN_SAH_RETENSI.test(String(s.jurnalSampai || ''))) out.jurnalSampai = String(s.jurnalSampai)
  if (s.produkBiaya && typeof s.produkBiaya === 'object')
    for (const [pid, v] of Object.entries(s.produkBiaya)) {
      const qty = angkaRetensi(v?.qty), totalBiaya = angkaRetensi(v?.totalBiaya)
      if (qty > 0 && totalBiaya >= 0) out.produkBiaya[pid] = { qty, totalBiaya }
    }
  if (s.cutiTerpakai && typeof s.cutiTerpakai === 'object')
    for (const [k, v] of Object.entries(s.cutiTerpakai)) {
      const hari = angkaRetensi(v)
      if (hari > 0 && /^[^:]+:\d{4}$/.test(k)) out.cutiTerpakai[k] = hari
    }
  return out
}
// Gabung dua saldo lipatan: yang sampaiBulannya terbaru menang;
// seri -> per kunci nilai terbesar (lipatan yang sama dari dua
// perangkat tidak boleh berkurang oleh salinan sebagian).
export function gabungSaldoRetensi(a, b) {
  const sa = saldoRetensiBersih(a), sb = saldoRetensiBersih(b)
  const kunci = s => s.sampaiBulan || ''
  if (kunci(sa) !== kunci(sb)) return kunci(sa) > kunci(sb) ? sa : sb
  const out = { sampaiBulan: sa.sampaiBulan, jurnalSampai: [sa.jurnalSampai, sb.jurnalSampai].filter(Boolean).sort().pop() || null, produkBiaya: {}, cutiTerpakai: {} }
  for (const s of [sa, sb]) {
    for (const [pid, v] of Object.entries(s.produkBiaya)) {
      const ada = out.produkBiaya[pid]
      if (!ada || v.totalBiaya > ada.totalBiaya) out.produkBiaya[pid] = { ...v }
    }
    for (const [k, v] of Object.entries(s.cutiTerpakai))
      out.cutiTerpakai[k] = Math.max(out.cutiTerpakai[k] || 0, v)
  }
  return out
}

// Beri id ke baris yang belum ber-id sebelum retensi/merge:
// payments (id+date dari tx induk), tk_loyalty, tk_campaign_clicks.
// Deterministik supaya dua perangkat menghasilkan id yang sama.
export function backfillIdRetensi(db) {
  if (!db || typeof db !== 'object') return db
  const txById = new Map(daftarRetensi(db, 'txs').filter(t => t?.id != null).map(t => [String(t.id), t]))
  if (Array.isArray(db.payments)) {
    const hitung = new Map()
    db.payments = db.payments.map(p => {
      if (!p || typeof p !== 'object') return p
      const out = { ...p }
      const n = hitung.get(String(out.txId)) || 0
      hitung.set(String(out.txId), n + 1)
      if (out.id == null) out.id = `pay-${out.txId}-${n}`
      if (!out.date) out.date = txById.get(String(out.txId))?.date || out.date || null
      return out
    })
  }
  if (Array.isArray(db.tk_loyalty))
    db.tk_loyalty = db.tk_loyalty.map(r => (r && typeof r === 'object' && r.id == null && r.customerId != null)
      ? { ...r, id: `loy-${r.customerId}` } : r)
  if (Array.isArray(db.tk_campaign_clicks))
    db.tk_campaign_clicks = db.tk_campaign_clicks.map((r, i) => (r && typeof r === 'object' && r.id == null)
      ? { ...r, id: `klik-${r.code || ''}-${r.at || i}` } : r)
  return db
}

const akhirBulanRetensi = bulan => {
  const [y, m] = bulan.split('-').map(Number)
  const hari = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return `${bulan}-${String(hari).padStart(2, '0')}`
}
const adalahSaldoAwalRetensi = e => e?.source === 'retensi' && String(e?.id || '').startsWith('RETENSI-SALDO-')

// Prune satu objek db utuh. Mengembalikan { db, berubah,
// terprune: {collection: jumlah}, penandaBaru: [...] }. Idempoten:
// prune kedua atas hasil prune pertama tidak mengubah apa pun.
// Baris yang dibuang karena tombstone TIDAK dilipat ulang (sudah
// dilipat saat pertama terprune) — mencegah saldo dobel saat klien
// lama menghidupkan baris yang sama.
export function pruneRetensiDb(dbInput, sekarang = Date.now()) {
  if (!dbInput || typeof dbInput !== 'object' || Array.isArray(dbInput))
    return { db: dbInput, berubah: false, terprune: {}, penandaBaru: [] }
  const db = klonRetensi(dbInput)
  const sebelum = JSON.stringify(db)
  backfillIdRetensi(db)
  const tertua = bulanTertuaRetensiData(sekarang)
  const ctx = konteksRetensi(db, sekarang)
  const saldo = saldoRetensiBersih(db.tk_retensi_saldo)
  const penanda = new Map(gabungPenandaRetensi(db.tk_retensi_penanda, sekarang)
    .map(e => [`${e.collection}|${e.id}`, e]))
  const penandaBaru = []
  const terprune = {}
  const atIso = new Date(sekarang instanceof Date ? sekarang.getTime() : sekarang).toISOString()
  const catatPrune = (collection, row, bulan) => {
    terprune[collection] = (terprune[collection] || 0) + 1
    if (row?.id != null) {
      const kunci = `${collection}|${row.id}`
      if (!penanda.has(kunci)) {
        const e = { collection, id: row.id, bulan: bulan || undefined, at: atIso, alasan: 'retensi' }
        penanda.set(kunci, e)
        penandaBaru.push(e)
      }
    }
  }
  const kedaluwarsa = bulan => !!(tertua && bulan && bulan < tertua)

  // 1) Jurnal: lipat entri kedaluwarsa (+ saldo awal sebelumnya)
  // menjadi satu entri saldo awal. Entri bertanggal tidak sah
  // dipertahankan apa adanya.
  if (Array.isArray(db.tk_journal)) {
    const lipat = []
    const sisa = []
    for (const e of db.tk_journal) {
      const bulan = bulanNilaiRetensi(e?.date)
      const ditandai = e?.id != null && penanda.has(`tk_journal|${e.id}`)
      if (ditandai && !adalahSaldoAwalRetensi(e)) { terprune.tk_journal = (terprune.tk_journal || 0) + 1; continue }
      // Baris jurnal bulan <= jurnalSampai sudah pernah dilipat
      // (jurnal melipat SEMUA entri kedaluwarsa tanpa pengecualian
      // terbuka): salinan lama yang bangkit dibuang tanpa lipat ulang.
      if (bulan && saldo.jurnalSampai && bulan <= saldo.jurnalSampai && !adalahSaldoAwalRetensi(e)) {
        catatPrune('tk_journal', e, bulan); continue
      }
      if (kedaluwarsa(bulan)) lipat.push({ e, bulan })
      else sisa.push(e)
    }
    if (lipat.length) {
      const bulanSampai = lipat.map(x => x.bulan).sort().pop()
      const perAkun = new Map()
      for (const { e } of lipat) for (const l of e?.lines || []) {
        const akun = String(l?.account || '')
        if (!akun) continue
        const ada = perAkun.get(akun) || { account: akun, accountName: l?.accountName || '', debit: 0, credit: 0 }
        ada.debit += angkaRetensi(l?.debit)
        ada.credit += angkaRetensi(l?.credit)
        if (!ada.accountName && l?.accountName) ada.accountName = l.accountName
        perAkun.set(akun, ada)
      }
      const lines = [...perAkun.values()]
        .map(l => {
          const net = Math.round((l.debit - l.credit) * 100) / 100
          return { account: l.account, accountName: l.accountName, debit: net > 0 ? net : 0, credit: net < 0 ? -net : 0 }
        })
        .filter(l => l.debit > 0 || l.credit > 0)
        .sort((a, b) => a.account.localeCompare(b.account))
      const saldoAwal = {
        id: `RETENSI-SALDO-${bulanSampai}`,
        date: akhirBulanRetensi(bulanSampai),
        memo: `Saldo awal retensi s.d. ${namaBulanRetensi(bulanSampai)}`,
        ref: '', source: 'retensi', lines,
        createdAt: atIso,
      }
      for (const { e, bulan } of lipat)
        if (!adalahSaldoAwalRetensi(e)) catatPrune('tk_journal', e, bulan)
      db.tk_journal = lines.length ? [saldoAwal, ...sisa] : sisa
      if (!saldo.jurnalSampai || bulanSampai > saldo.jurnalSampai) saldo.jurnalSampai = bulanSampai
      if (!saldo.sampaiBulan || bulanSampai > saldo.sampaiBulan) saldo.sampaiBulan = bulanSampai
    } else {
      db.tk_journal = sisa
    }
  }

  // 2) Koleksi riwayat/transaksi per aturan.
  const txTerprune = new Set()
  for (const [collection, aturan] of Object.entries(ATURAN_RETENSI)) {
    if (!Array.isArray(db[collection])) continue
    const sisa = []
    for (const row of db[collection]) {
      if (!row || typeof row !== 'object') { sisa.push(row); continue }
      const ditandai = row.id != null && penanda.has(`${collection}|${row.id}`)
      const bulan = bulanNilaiRetensi(aturan.tanggal(row, ctx))
      const bolehPrune = kedaluwarsa(bulan) && aturan.tertutup(row, ctx, db)
      if (ditandai) {
        // Sudah pernah terprune+terlipat: buang tanpa lipat ulang,
        // walau klien lama mengubah tanggal/statusnya jadi terbuka
        // atau masuk retensi lagi. Tombstone menang; dokumen yang
        // memang terbuka sejak awal tidak pernah ditandai.
        terprune[collection] = (terprune[collection] || 0) + 1
        if (collection === 'txs') txTerprune.add(String(row.id))
        continue
      }
      if (!bolehPrune) { sisa.push(row); continue }
      // Lipatan saldo sebelum baris hilang.
      if (collection === 'purchases') {
        for (const it of row.items || []) {
          const qty = angkaRetensi(it?.qty), cost = angkaRetensi(it?.cost)
          if (it?.productId == null || qty <= 0 || cost <= 0) continue
          const ada = saldo.produkBiaya[it.productId] || { qty: 0, totalBiaya: 0 }
          ada.qty += qty
          ada.totalBiaya += qty * cost
          saldo.produkBiaya[it.productId] = ada
        }
        if (!saldo.sampaiBulan || bulan > saldo.sampaiBulan) saldo.sampaiBulan = bulan
      }
      if (collection === 'tk_leaves' && row.type === 'cuti' && statusRetensi(row) === 'disetujui') {
        const tahun = String(row.startDate || '').slice(0, 4)
        if (row.employeeId != null && /^\d{4}$/.test(tahun)) {
          const kunci = `${row.employeeId}:${tahun}`
          saldo.cutiTerpakai[kunci] = (saldo.cutiTerpakai[kunci] || 0) + angkaRetensi(row.days)
        }
        if (!saldo.sampaiBulan || bulan > saldo.sampaiBulan) saldo.sampaiBulan = bulan
      }
      catatPrune(collection, row, bulan)
      if (collection === 'txs') txTerprune.add(String(row.id))
    }
    db[collection] = sisa
  }
  // payments mengikuti tx induknya.
  if (Array.isArray(db.payments) && txTerprune.size) {
    const sebelumBayar = db.payments.length
    db.payments = db.payments.filter(p => !txTerprune.has(String(p?.txId)))
    if (db.payments.length !== sebelumBayar)
      terprune.payments = (terprune.payments || 0) + (sebelumBayar - db.payments.length)
  }
  // payments yang tx-nya sudah tidak ada DAN tanggalnya kedaluwarsa
  // ikut terprune (induknya sudah hilang lebih dulu).
  if (Array.isArray(db.payments)) {
    const txAda = new Set(daftarRetensi(db, 'txs').map(t => String(t?.id)))
    const sisa = []
    for (const p of db.payments) {
      const bulan = bulanNilaiRetensi(p?.date)
      if (p && !txAda.has(String(p.txId)) && kedaluwarsa(bulan)) catatPrune('payments', p, bulan)
      else sisa.push(p)
    }
    db.payments = sisa
  }

  // 3) Koleksi bersarang dalam objek polos. Penanda dicek lebih
  // dulu (lapis-2 anti-bangkit): id sama yang tanggal/statusnya
  // diubah klien lama tetap ditolak, sama seperti koleksi datar.
  // Baris tanpa id (saldo cuti, riwayat perawatan) memakai id
  // gabungan deterministik untuk penandanya.
  const ditandaiBersarang = (collection, id) =>
    id != null && penanda.has(`${collection}|${id}`)
  if (db.tk_schedules && typeof db.tk_schedules === 'object' && Array.isArray(db.tk_schedules.assignments)) {
    const sisa = []
    for (const a of db.tk_schedules.assignments) {
      const bulan = bulanNilaiRetensi(a?.weekStart)
      if (ditandaiBersarang('tk_schedules.assignments', a?.id))
        terprune['tk_schedules.assignments'] = (terprune['tk_schedules.assignments'] || 0) + 1
      else if (kedaluwarsa(bulan)) catatPrune('tk_schedules.assignments', a, bulan)
      else sisa.push(a)
    }
    db.tk_schedules = { ...db.tk_schedules, assignments: sisa }
  }
  if (db.tk_recruitment && typeof db.tk_recruitment === 'object') {
    const rek = { ...db.tk_recruitment }
    if (Array.isArray(rek.applicants)) {
      const sisa = []
      for (const a of rek.applicants) {
        const bulan = bulanNilaiRetensi(a?.createdAt)
        const tertutup = ['diterima', 'ditolak'].includes(String(a?.stage || '').toLowerCase())
        if (ditandaiBersarang('tk_recruitment.applicants', a?.id))
          terprune['tk_recruitment.applicants'] = (terprune['tk_recruitment.applicants'] || 0) + 1
        else if (kedaluwarsa(bulan) && tertutup) catatPrune('tk_recruitment.applicants', a, bulan)
        else sisa.push(a)
      }
      rek.applicants = sisa
    }
    if (Array.isArray(rek.jobs)) {
      const sisa = []
      for (const j of rek.jobs) {
        const bulan = bulanNilaiRetensi(j?.createdAt)
        const tertutup = statusRetensi(j) === 'tutup' && !ctx.jobBerpelamar.has(String(j?.id))
        if (ditandaiBersarang('tk_recruitment.jobs', j?.id))
          terprune['tk_recruitment.jobs'] = (terprune['tk_recruitment.jobs'] || 0) + 1
        else if (kedaluwarsa(bulan) && tertutup) catatPrune('tk_recruitment.jobs', j, bulan)
        else sisa.push(j)
      }
      rek.jobs = sisa
    }
    db.tk_recruitment = rek
  }
  if (db.tk_leave_balances && typeof db.tk_leave_balances === 'object' && Array.isArray(db.tk_leave_balances.balances)) {
    const tahunKini = Number(String(bulanJakartaRetensi(sekarang) || '').slice(0, 4))
    const sisa = []
    for (const b of db.tk_leave_balances.balances) {
      const tahun = Number(b?.year)
      const idSaldo = b?.id ?? (b?.employeeId != null && Number.isFinite(tahun) ? `${b.employeeId}:${tahun}` : null)
      if (ditandaiBersarang('tk_leave_balances.balances', idSaldo)) {
        terprune['tk_leave_balances.balances'] = (terprune['tk_leave_balances.balances'] || 0) + 1
      } else if (Number.isFinite(tahun) && tahunKini && tahun < tahunKini) {
        catatPrune('tk_leave_balances.balances', { id: idSaldo }, `${tahun}-12`)
      } else sisa.push(b)
    }
    db.tk_leave_balances = { ...db.tk_leave_balances, balances: sisa }
    // Lipatan cuti tahun lampau ikut dibuang bersama saldonya.
    for (const k of Object.keys(saldo.cutiTerpakai))
      if (tahunKini && Number(k.slice(-4)) < tahunKini) delete saldo.cutiTerpakai[k]
  }
  if (Array.isArray(db.tk_maintenance)) {
    db.tk_maintenance = db.tk_maintenance.map(m => {
      if (!m || !Array.isArray(m.history)) return m
      const sisa = []
      for (const h of m.history) {
        const bulan = bulanNilaiRetensi(h?.date)
        const idRiwayat = h?.id ?? (m?.id != null && h?.date ? `${m.id}:${h.date}` : null)
        if (ditandaiBersarang('tk_maintenance.history', idRiwayat))
          terprune['tk_maintenance.history'] = (terprune['tk_maintenance.history'] || 0) + 1
        else if (kedaluwarsa(bulan)) catatPrune('tk_maintenance.history', { id: idRiwayat }, bulan)
        else sisa.push(h)
      }
      return { ...m, history: sisa }
    })
  }
  // Lipatan biaya produk yang master-nya sudah terhapus dibuang
  // (tidak ada stok/HPP lagi untuk produk itu).
  if (Array.isArray(db.products) && db.products.length) {
    const produkAda = new Set(db.products.map(p => String(p?.id)))
    for (const pid of Object.keys(saldo.produkBiaya))
      if (!produkAda.has(String(pid))) delete saldo.produkBiaya[pid]
  }

  db.tk_retensi_penanda = bersihkanPenandaRetensi([...penanda.values()], sekarang)
  db.tk_retensi_saldo = saldo
  return { db, berubah: JSON.stringify(db) !== sebelum, terprune, penandaBaru }
}

// Prune daftar audit log lokal perangkat (ekor terlama kedaluwarsa).
// Rantai hash sisa tetap terverifikasi: verifier tidak memeriksa
// prev entri tertua.
export function pruneAuditLogRetensi(entries, sekarang = Date.now()) {
  return (entries || []).filter(e => e && typeof e === 'object'
    && !bulanKedaluwarsaRetensi(bulanNilaiRetensi(e.at), sekarang))
}


// --- Pusat Download/Arsip Data ---
// scope: 'admin' = Admin utama saja; 'manajer' = Admin utama +
// Manajer; 'sendiri' = karyawan hanya miliknya; 'cabang' = karyawan
// hanya cabang sendiri. Kolom daftar putih eksplisit per koleksi:
// field rahasia/biometrik/kredensial/foto/lampiran tidak pernah masuk.
const K = (key, label, kategori, scope, kolom, detail) =>
  ({ key, label, kategori, scope, kolom, detail: detail || null })
export const KATALOG_DOWNLOAD_RETENSI = [
  K('txs', 'Penjualan / POS', 'Penjualan', 'manajer',
    [['id', 'ID'], ['date', 'Tanggal'], ['cashier', 'Kasir'], ['branchName', 'Cabang'], ['customerName', 'Pelanggan'], ['method', 'Metode'], ['sub', 'Subtotal'], ['disc', 'Diskon produk'], ['couponCode', 'Kupon'], ['couponDiscount', 'Potongan kupon'], ['loyaltyPointsUsed', 'Poin dipakai'], ['loyaltyEarned', 'Poin diperoleh'], ['giftCardCode', 'Gift card'], ['giftCardAmount', 'Gift card dipakai'], ['tax', 'Pajak'], ['shippingCost', 'Ongkir'], ['total', 'Total'], ['hpp', 'HPP'], ['payLater', 'Bayar nanti'], ['tableName', 'Meja'], ['rentalId', 'Rental'], ['status', 'Status']],
    [['id', 'ID Transaksi'], ['productId', 'ID Produk'], ['name', 'Produk'], ['variantName', 'Varian'], ['qty', 'Qty'], ['price', 'Harga'], ['cost', 'Modal']]),
  K('payments', 'Pembayaran POS', 'Penjualan', 'manajer',
    [['id', 'ID'], ['txId', 'ID Transaksi'], ['date', 'Tanggal'], ['method', 'Metode'], ['paid', 'Dibayar'], ['tendered', 'Diserahkan'], ['change', 'Kembalian']]),
  K('tk_pos_returns', 'Retur Penjualan', 'Penjualan', 'manajer',
    [['id', 'ID'], ['date', 'Tanggal'], ['txId', 'ID Transaksi'], ['customerName', 'Pelanggan'], ['cashier', 'Kasir'], ['method', 'Metode'], ['reason', 'Alasan'], ['total', 'Total'], ['hpp', 'HPP layak'], ['hppDamaged', 'HPP rusak']],
    [['id', 'ID Retur'], ['productId', 'ID Produk'], ['name', 'Produk'], ['qty', 'Qty'], ['price', 'Harga'], ['condition', 'Kondisi']]),
  K('tk_pos_sessions', 'Sesi Kasir', 'Penjualan', 'manajer',
    [['id', 'ID'], ['cashier', 'Kasir'], ['openedAt', 'Buka'], ['closedAt', 'Tutup'], ['openingCash', 'Modal awal'], ['cashSales', 'Penjualan tunai'], ['nonCashSales', 'Non-tunai'], ['totalSales', 'Total penjualan'], ['txCount', 'Jumlah transaksi'], ['expectedCash', 'Kas diharapkan'], ['countedCash', 'Kas dihitung'], ['difference', 'Selisih'], ['status', 'Status']]),
  K('tk_pos_receivables', 'Piutang POS', 'Penjualan', 'manajer',
    [['id', 'ID'], ['txId', 'ID Transaksi'], ['customerName', 'Pelanggan'], ['cashier', 'Kasir'], ['total', 'Total'], ['paid', 'Dibayar'], ['status', 'Status'], ['createdAt', 'Dibuat'], ['paidAt', 'Lunas']]),
  K('tk_online_orders', 'Pesanan Online', 'Penjualan', 'manajer',
    [['id', 'ID'], ['number', 'Nomor'], ['createdAt', 'Dibuat'], ['customerName', 'Pelanggan'], ['phone', 'HP'], ['address', 'Alamat'], ['courier', 'Kurir'], ['resi', 'Resi'], ['paymentMethod', 'Metode bayar'], ['subtotal', 'Subtotal'], ['discount', 'Diskon'], ['couponCode', 'Kupon'], ['shippingCost', 'Ongkir'], ['total', 'Total'], ['status', 'Status'], ['paidAt', 'Dibayar'], ['shippedAt', 'Dikirim'], ['completedAt', 'Selesai']],
    [['id', 'ID Pesanan'], ['productId', 'ID Produk'], ['name', 'Produk'], ['variantName', 'Varian'], ['qty', 'Qty'], ['price', 'Harga']]),
  K('tk_held_orders', 'Tahan Order', 'Penjualan', 'manajer',
    [['id', 'ID'], ['createdAt', 'Dibuat'], ['customerName', 'Pelanggan'], ['note', 'Catatan']]),
  K('tk_abandoned_carts', 'Keranjang Terbengkalai', 'Penjualan', 'manajer',
    [['id', 'ID'], ['createdAt', 'Dibuat'], ['customerName', 'Pelanggan'], ['phone', 'HP'], ['subtotal', 'Subtotal'], ['followedUp', 'Ditindaklanjuti'], ['source', 'Sumber']]),
  K('rentals', 'Penyewaan', 'Penjualan', 'manajer',
    [['id', 'ID'], ['txId', 'ID Transaksi'], ['customerName', 'Pelanggan'], ['cashier', 'Kasir'], ['rentedAt', 'Disewa'], ['dueAt', 'Jatuh tempo'], ['returnedAt', 'Kembali'], ['days', 'Hari'], ['fee', 'Biaya'], ['deposit', 'Deposit'], ['fine', 'Denda'], ['total', 'Total'], ['status', 'Status']]),
  K('reservations', 'Reservasi Marketplace', 'Penjualan', 'manajer',
    [['id', 'ID'], ['orderId', 'Order marketplace'], ['marketplace', 'Marketplace'], ['createdAt', 'Dibuat'], ['shippedAt', 'Dikirim'], ['receivedAt', 'Diterima'], ['cancelledAt', 'Batal'], ['gross', 'Bruto'], ['fee', 'Fee'], ['net', 'Diterima'], ['hpp', 'HPP'], ['status', 'Status']]),
  K('tk_coupons', 'Kupon', 'Penjualan', 'admin',
    [['id', 'ID'], ['code', 'Kode'], ['type', 'Tipe'], ['value', 'Nilai'], ['minPurchase', 'Min. belanja'], ['expiresAt', 'Kedaluwarsa'], ['usedCount', 'Terpakai'], ['usageLimit', 'Kuota'], ['active', 'Aktif'], ['createdAt', 'Dibuat']]),
  K('tk_gift_cards', 'Gift Card', 'Penjualan', 'admin',
    [['id', 'ID'], ['code', 'Kode'], ['balance', 'Saldo'], ['initialBalance', 'Saldo awal'], ['active', 'Aktif'], ['createdAt', 'Dibuat']]),
  K('tk_loyalty', 'Saldo Poin Loyalitas', 'Penjualan', 'admin',
    [['customerId', 'ID Pelanggan'], ['customerName', 'Pelanggan'], ['points', 'Poin'], ['updatedAt', 'Diperbarui']]),
  K('tk_crm_leads', 'Lead CRM', 'CRM & Dokumen', 'manajer',
    [['id', 'ID'], ['name', 'Nama'], ['phone', 'HP'], ['source', 'Sumber'], ['budget', 'Budget'], ['stage', 'Tahap'], ['status', 'Status'], ['note', 'Catatan'], ['createdAt', 'Dibuat'], ['campaignId', 'Kampanye']]),
  K('tk_crm_opportunities', 'Peluang CRM', 'CRM & Dokumen', 'manajer',
    [['id', 'ID'], ['leadId', 'ID Lead'], ['name', 'Nama'], ['customerName', 'Pelanggan'], ['value', 'Nilai'], ['stage', 'Tahap'], ['status', 'Status'], ['createdAt', 'Dibuat']]),
  K('tk_crm_activities', 'Aktivitas CRM', 'CRM & Dokumen', 'manajer',
    [['id', 'ID'], ['leadId', 'ID Lead'], ['opportunityId', 'ID Peluang'], ['type', 'Tipe'], ['title', 'Judul'], ['dueDate', 'Jatuh tempo'], ['done', 'Selesai'], ['createdAt', 'Dibuat']]),
  K('tk_quotations', 'Quotation', 'CRM & Dokumen', 'manajer',
    [['id', 'ID'], ['number', 'Nomor'], ['date', 'Tanggal'], ['validUntil', 'Berlaku s.d.'], ['customerName', 'Pelanggan'], ['subtotal', 'Subtotal'], ['tax', 'Pajak'], ['total', 'Total'], ['status', 'Status'], ['salesOrderId', 'Sales Order']],
    [['id', 'ID Quotation'], ['productId', 'ID Produk'], ['name', 'Produk'], ['qty', 'Qty'], ['price', 'Harga']]),
  K('tk_sales_orders', 'Sales Order', 'CRM & Dokumen', 'manajer',
    [['id', 'ID'], ['number', 'Nomor'], ['date', 'Tanggal'], ['customerName', 'Pelanggan'], ['source', 'Sumber'], ['quotationId', 'Quotation'], ['subtotal', 'Subtotal'], ['tax', 'Pajak'], ['total', 'Total'], ['dpAmount', 'DP'], ['status', 'Status'], ['deliveryStatus', 'Status kirim'], ['invoiceId', 'Invoice']],
    [['id', 'ID Sales Order'], ['productId', 'ID Produk'], ['name', 'Produk'], ['qty', 'Qty'], ['price', 'Harga'], ['deliveredQty', 'Terkirim']]),
  K('tk_deliveries', 'Pengiriman', 'CRM & Dokumen', 'manajer',
    [['id', 'ID'], ['number', 'Nomor'], ['date', 'Tanggal'], ['salesOrderId', 'Sales Order'], ['customerName', 'Pelanggan'], ['status', 'Status'], ['note', 'Catatan']],
    [['id', 'ID Pengiriman'], ['productId', 'ID Produk'], ['name', 'Produk'], ['qty', 'Qty']]),
  K('invoices', 'Invoice / Piutang', 'CRM & Dokumen', 'manajer',
    [['id', 'ID'], ['number', 'Nomor'], ['date', 'Tanggal'], ['dueDate', 'Jatuh tempo'], ['customer', 'Pelanggan'], ['desc', 'Keterangan'], ['total', 'Total'], ['dpAmount', 'DP'], ['dibayar', 'Dibayar'], ['sisa', 'Sisa'], ['status', 'Status'], ['salesOrderId', 'Sales Order']],
    [['id', 'ID Invoice'], ['date', 'Tanggal Bayar'], ['amount', 'Jumlah'], ['method', 'Metode'], ['note', 'Catatan']]),
  K('tk_ar_followups', 'Follow-up Piutang', 'CRM & Dokumen', 'manajer',
    [['id', 'ID'], ['invoiceId', 'Invoice'], ['date', 'Tanggal'], ['method', 'Metode'], ['note', 'Catatan'], ['nextDate', 'Tindak lanjut berikutnya']]),
  K('purchases', 'Pembelian / PO', 'Pembelian', 'manajer',
    [['id', 'ID'], ['number', 'Nomor'], ['date', 'Tanggal'], ['supplierName', 'Pemasok'], ['status', 'Status'], ['isDropship', 'Dropship'], ['salesOrderId', 'Sales Order'], ['rfqId', 'RFQ'], ['total', 'Total'], ['notes', 'Catatan']],
    [['id', 'ID PO'], ['productId', 'ID Produk'], ['name', 'Produk'], ['qty', 'Qty'], ['receivedQty', 'Diterima'], ['cost', 'Biaya']]),
  K('tk_rfqs', 'RFQ', 'Pembelian', 'manajer',
    [['id', 'ID'], ['date', 'Tanggal'], ['sentDate', 'Terkirim'], ['status', 'Status'], ['notes', 'Catatan']]),
  K('tk_receipts', 'Penerimaan Barang', 'Pembelian', 'manajer',
    [['id', 'ID'], ['poId', 'ID PO'], ['supplierName', 'Pemasok'], ['date', 'Tanggal'], ['total', 'Total'], ['note', 'Catatan']],
    [['id', 'ID Penerimaan'], ['productId', 'ID Produk'], ['name', 'Produk'], ['qty', 'Qty'], ['cost', 'Biaya']]),
  K('tk_vendor_bills', 'Tagihan Pemasok / Utang', 'Pembelian', 'manajer',
    [['id', 'ID'], ['poId', 'ID PO'], ['supplierName', 'Pemasok'], ['date', 'Tanggal'], ['dueDate', 'Jatuh tempo'], ['subtotal', 'Subtotal'], ['ppn', 'PPN'], ['total', 'Total'], ['dibayar', 'Dibayar'], ['sisa', 'Sisa'], ['status', 'Status']],
    [['id', 'ID Tagihan'], ['date', 'Tanggal Bayar'], ['amount', 'Jumlah'], ['method', 'Metode']]),
  K('tk_supplier_prices', 'Harga Pemasok', 'Pembelian', 'manajer',
    [['id', 'ID'], ['supplierName', 'Pemasok'], ['productName', 'Produk'], ['price', 'Harga'], ['minQty', 'Min. qty'], ['validUntil', 'Berlaku s.d.'], ['createdAt', 'Dibuat']]),
  K('tk_journal', 'Jurnal Akuntansi', 'Keuangan & Stok', 'admin',
    [['id', 'ID Jurnal'], ['date', 'Tanggal'], ['memo', 'Memo'], ['ref', 'Ref'], ['source', 'Sumber'], ['account', 'Akun'], ['accountName', 'Nama Akun'], ['debit', 'Debit'], ['credit', 'Kredit']]),
  K('expenses', 'Pengeluaran', 'Keuangan & Stok', 'manajer',
    [['id', 'ID'], ['at', 'Tanggal'], ['desc', 'Keterangan'], ['category', 'Kategori'], ['amount', 'Jumlah'], ['source', 'Sumber kas/bank'], ['account', 'Akun beban'], ['journalId', 'Jurnal']]),
  K('tk_bank_statements', 'Mutasi Bank', 'Keuangan & Stok', 'admin',
    [['id', 'ID'], ['date', 'Tanggal'], ['desc', 'Keterangan'], ['debit', 'Debit'], ['credit', 'Kredit']]),
  K('tk_bank_recon', 'Rekonsiliasi Bank', 'Keuangan & Stok', 'admin',
    [['id', 'ID'], ['statementId', 'ID Mutasi'], ['journalId', 'ID Jurnal'], ['matchedAt', 'Dicocokkan'], ['amount', 'Nominal cocok']]),
  K('tk_stock_moves', 'Log Barang / Mutasi Stok', 'Keuangan & Stok', 'manajer',
    [['id', 'ID'], ['date', 'Tanggal'], ['productName', 'Produk'], ['variantName', 'Varian'], ['qty', 'Qty'], ['type', 'Tipe'], ['ref', 'Ref'], ['from', 'Dari'], ['to', 'Ke'], ['lotId', 'Lot'], ['user', 'Pengguna'], ['role', 'Role'], ['stockBefore', 'Stok lama'], ['stockAfter', 'Stok baru'], ['note', 'Catatan']]),
  K('opname', 'Stock Opname', 'Keuangan & Stok', 'cabang',
    [['id', 'ID'], ['date', 'Tanggal'], ['productName', 'Produk'], ['branchName', 'Cabang'], ['systemStock', 'Stok sistem'], ['physicalStock', 'Fisik'], ['difference', 'Selisih'], ['employeeName', 'Karyawan'], ['employeeRole', 'Role']]),
  K('tk_lots', 'Lot / Serial', 'Keuangan & Stok', 'manajer',
    [['id', 'ID'], ['productName', 'Produk'], ['lotNumber', 'Lot'], ['serial', 'Serial'], ['qty', 'Qty'], ['expiryDate', 'Kedaluwarsa'], ['warehouseId', 'Gudang'], ['locationId', 'Lokasi']]),
  K('tk_boms', 'Bill of Materials', 'Produksi', 'manajer',
    [['id', 'ID'], ['productName', 'Produk'], ['name', 'Nama'], ['version', 'Versi'], ['active', 'Aktif'], ['createdAt', 'Dibuat'], ['updatedAt', 'Diubah']]),
  K('tk_mos', 'Manufacturing Order', 'Produksi', 'manajer',
    [['id', 'ID'], ['code', 'Kode'], ['productName', 'Produk'], ['bomId', 'BoM'], ['qtyPlanned', 'Rencana'], ['qtyProduced', 'Dihasilkan'], ['dateStart', 'Mulai'], ['dateEnd', 'Selesai'], ['status', 'Status'], ['overhead', 'Overhead']],
    [['id', 'ID MO'], ['productId', 'ID Komponen'], ['name', 'Komponen'], ['qtyNeeded', 'Butuh'], ['qtyUsed', 'Terpakai'], ['unitCost', 'Biaya satuan']]),
  K('tk_work_orders', 'Work Order', 'Produksi', 'manajer',
    [['id', 'ID'], ['moId', 'ID MO'], ['name', 'Nama'], ['sequence', 'Urutan'], ['workCenterId', 'Work center'], ['assignee', 'Penanggung'], ['status', 'Status'], ['hoursPlanned', 'Jam rencana'], ['hoursActual', 'Jam aktual'], ['rate', 'Tarif'], ['cost', 'Biaya'], ['startedAt', 'Mulai'], ['finishedAt', 'Selesai']]),
  K('tk_leaves', 'Izin / Cuti', 'HR & Operasional', 'sendiri',
    [['id', 'ID'], ['employeeName', 'Karyawan'], ['type', 'Tipe'], ['startDate', 'Mulai'], ['endDate', 'Selesai'], ['days', 'Hari'], ['reason', 'Alasan'], ['status', 'Status'], ['createdAt', 'Diajukan'], ['decidedAt', 'Diputuskan'], ['decidedBy', 'Oleh']]),
  K('tk_contracts', 'Kontrak Kerja', 'HR & Operasional', 'sendiri',
    [['id', 'ID'], ['employeeName', 'Karyawan'], ['type', 'Tipe'], ['startDate', 'Mulai'], ['endDate', 'Selesai'], ['baseSalary', 'Gaji pokok'], ['allowance', 'Tunjangan'], ['status', 'Status'], ['createdAt', 'Dibuat']]),
  K('tk_expense_claims', 'Klaim Pengeluaran', 'HR & Operasional', 'sendiri',
    [['id', 'ID'], ['employeeName', 'Karyawan'], ['date', 'Tanggal'], ['desc', 'Keterangan'], ['category', 'Kategori'], ['amount', 'Jumlah'], ['note', 'Catatan'], ['status', 'Status'], ['createdAt', 'Diajukan'], ['decidedAt', 'Diputuskan'], ['paidAt', 'Dibayar'], ['jumlahLampiran', 'Jumlah lampiran']]),
  K('slip_gaji', 'Rekap Slip Gaji (dari rekap absensi + kontrak)', 'HR & Operasional', 'sendiri',
    [['employeeName', 'Karyawan'], ['bulan', 'Bulan'], ['hadir', 'Hadir'], ['telat', 'Telat'], ['izin', 'Izin'], ['lemburJam', 'Lembur (jam)'], ['gajiPokok', 'Gaji pokok'], ['tunjangan', 'Tunjangan'], ['upahLembur', 'Upah lembur'], ['dendaTelat', 'Denda telat'], ['total', 'Total']]),
  K('attendance', 'Absensi Terakhir per Karyawan (tanpa foto)', 'HR & Operasional', 'sendiri',
    [['id', 'ID'], ['employeeName', 'Karyawan'], ['employeeRole', 'Role'], ['date', 'Tanggal'], ['checkIn', 'Jam Masuk'], ['checkOut', 'Jam Pulang'], ['status', 'Status'], ['lateMinutes', 'Terlambat (menit)'], ['branchName', 'Cabang'], ['distIn', 'Jarak Masuk (meter)'], ['distOut', 'Jarak Pulang (meter)'], ['method', 'Metode'], ['note', 'Keterangan']]),
  K('attendanceRekap', 'Rekap Bulanan Absensi (angka saja)', 'HR & Operasional', 'sendiri',
    [['employeeName', 'Karyawan'], ['bulan', 'Bulan'], ['hadir', 'Hadir'], ['telat', 'Telat'], ['izin', 'Izin'], ['lemburJam', 'Lembur (jam)'], ['jumlah', 'Jumlah']]),
  K('tk_schedules.assignments', 'Jadwal Shift', 'HR & Operasional', 'sendiri',
    [['id', 'ID'], ['employeeName', 'Karyawan'], ['shiftName', 'Shift'], ['weekStart', 'Minggu mulai']]),
  K('tk_recruitment.jobs', 'Lowongan', 'HR & Operasional', 'manajer',
    [['id', 'ID'], ['title', 'Judul'], ['department', 'Departemen'], ['salaryOffer', 'Gaji ditawarkan'], ['status', 'Status'], ['createdAt', 'Dibuat']]),
  K('tk_recruitment.applicants', 'Pelamar', 'HR & Operasional', 'manajer',
    [['id', 'ID'], ['jobId', 'ID Lowongan'], ['name', 'Nama'], ['phone', 'HP'], ['stage', 'Tahap'], ['notes', 'Catatan'], ['createdAt', 'Dibuat']]),
  K('tk_projects', 'Proyek', 'HR & Operasional', 'manajer',
    [['id', 'ID'], ['name', 'Nama'], ['owner', 'Pemilik'], ['deadline', 'Deadline'], ['status', 'Status'], ['desc', 'Keterangan'], ['createdAt', 'Dibuat']]),
  K('tk_timesheets', 'Timesheet', 'HR & Operasional', 'sendiri',
    [['id', 'ID'], ['employeeName', 'Karyawan'], ['projectName', 'Proyek'], ['task', 'Tugas'], ['date', 'Tanggal'], ['hours', 'Jam'], ['note', 'Catatan']]),
  K('tk_helpdesk', 'Helpdesk', 'HR & Operasional', 'manajer',
    [['id', 'ID'], ['reporter', 'Pelapor'], ['title', 'Judul'], ['priority', 'Prioritas'], ['desc', 'Keterangan'], ['status', 'Status'], ['date', 'Tanggal'], ['jumlahBalasan', 'Jumlah balasan']]),
  K('tk_maintenance.history', 'Riwayat Perawatan', 'HR & Operasional', 'manajer',
    [['equipment', 'Peralatan'], ['location', 'Lokasi'], ['date', 'Tanggal'], ['note', 'Catatan']]),
  K('tk_repairs', 'Perbaikan', 'HR & Operasional', 'manajer',
    [['id', 'ID'], ['item', 'Barang'], ['complaint', 'Keluhan'], ['customerName', 'Pelanggan'], ['cost', 'Biaya'], ['status', 'Status'], ['date', 'Tanggal']]),
  K('tk_marketing', 'Kampanye Marketing', 'Marketing & Audit', 'manajer',
    [['id', 'ID'], ['name', 'Nama'], ['channel', 'Kanal'], ['budget', 'Budget'], ['status', 'Status'], ['createdAt', 'Dibuat']]),
  K('tk_campaign_queue', 'Antrean Kirim Kampanye', 'Marketing & Audit', 'admin',
    [['id', 'ID'], ['campaignName', 'Kampanye'], ['channel', 'Kanal'], ['recipient', 'Penerima'], ['phone', 'HP'], ['email', 'Email'], ['status', 'Status'], ['createdAt', 'Dibuat'], ['sentAt', 'Terkirim']]),
  K('tk_campaign_clicks', 'Klik Kampanye', 'Marketing & Audit', 'manajer',
    [['id', 'ID'], ['code', 'Kode kampanye'], ['at', 'Waktu']]),
  K('tk_audit_log', 'Audit Log (isi database, parsial — audit lengkap di perangkat ini)', 'Marketing & Audit', 'admin',
    [['id', 'ID'], ['at', 'Waktu'], ['user', 'Pengguna'], ['role', 'Role'], ['action', 'Aksi'], ['entity', 'Entitas'], ['entityId', 'ID Entitas'], ['detail', 'Detail']]),
  K('products', 'Produk & Stok Sekarang (master)', 'Master', 'manajer',
    [['id', 'ID'], ['sku', 'SKU'], ['name', 'Nama'], ['category', 'Kategori'], ['price', 'Harga'], ['buyPrice', 'Modal'], ['stock', 'Stok total'], ['damagedStock', 'Stok rusak'], ['minStock', 'Min. stok'], ['unit', 'Satuan'], ['active', 'Aktif']]),
  K('employees', 'Karyawan (master, tanpa kredensial)', 'Master', 'admin',
    [['id', 'ID'], ['name', 'Nama'], ['username', 'Username'], ['role', 'Role'], ['branchName', 'Cabang'], ['hireDate', 'Tanggal masuk'], ['baseSalary', 'Gaji pokok'], ['allowance', 'Tunjangan'], ['active', 'Aktif']]),
  K('customers', 'Pelanggan (master)', 'Master', 'manajer',
    [['id', 'ID'], ['name', 'Nama'], ['phone', 'HP'], ['email', 'Email'], ['address', 'Alamat'], ['note', 'Catatan']]),
  K('suppliers', 'Pemasok (master)', 'Master', 'manajer',
    [['id', 'ID'], ['name', 'Nama'], ['contact', 'Kontak'], ['phone', 'HP'], ['email', 'Email'], ['address', 'Alamat']]),
  K('branches', 'Cabang (master)', 'Master', 'manajer',
    [['id', 'ID'], ['name', 'Nama'], ['address', 'Alamat'], ['phone', 'HP'], ['lat', 'Lat'], ['lng', 'Lng'], ['radius', 'Radius'], ['active', 'Aktif']]),
]
const KATALOG_BY_KEY = new Map(KATALOG_DOWNLOAD_RETENSI.map(k => [k.key, k]))
const MASTER_DOWNLOAD = new Set(['products', 'employees', 'customers', 'suppliers', 'branches', 'tk_loyalty'])

function barisMentahDownload(db, key) {
  if (key === 'tk_schedules.assignments') return db?.tk_schedules?.assignments || []
  if (key === 'tk_recruitment.jobs') return db?.tk_recruitment?.jobs || []
  if (key === 'tk_recruitment.applicants') return db?.tk_recruitment?.applicants || []
  if (key === 'tk_maintenance.history')
    return daftarRetensi(db, 'tk_maintenance').flatMap(m => (m?.history || [])
      .map(h => ({ equipment: m?.name || m?.equipment || '', location: m?.location || '', date: h?.date, note: h?.note || h?.desc || '' })))
  return daftarRetensi(db, key)
}
function bulanBarisDownload(db, key, row, ctx) {
  const aturan = ATURAN_RETENSI[key]
  if (aturan) return bulanNilaiRetensi(aturan.tanggal(row, ctx))
  if (key === 'attendance') return bulanNilaiRetensi(row?.date || row?.checkIn)
  if (key === 'attendanceRekap') return BULAN_SAH_RETENSI.test(String(row?.bulan || '')) ? row.bulan : null
  if (key === 'payments') return bulanNilaiRetensi(row?.date)
  if (key === 'tk_schedules.assignments') return bulanNilaiRetensi(row?.weekStart)
  if (key.startsWith('tk_recruitment.')) return bulanNilaiRetensi(row?.createdAt)
  if (key === 'tk_maintenance.history') return bulanNilaiRetensi(row?.date)
  return null
}
function bolehDownloadRetensi(katalog, peran) {
  if (peran === 'admin') return true
  if (peran === 'manajer') return katalog.scope !== 'admin'
  return katalog.scope === 'sendiri' || katalog.scope === 'cabang'
}

// Bangun baris CSV satu koleksi. Scope ditegakkan di sini, bukan
// hanya UI. Bulan terhapus tidak ditawarkan; dokumen terbuka tua
// yang masih tersimpan tetap bisa diunduh.
export function barisDownloadRetensi(db, key, {
  bulanDari = null, bulanSampai = null, peran = 'karyawan',
  employeeId = null, branchId = null, sekarang = Date.now(), detail = false,
} = {}) {
  const katalog = KATALOG_BY_KEY.get(key)
  if (!katalog || !bolehDownloadRetensi(katalog, peran)) return null
  if (peran !== 'admin' && peran !== 'manajer' && employeeId == null) return null
  const tersedia = daftarBulanRetensiData(sekarang)
  const mintaDari = BULAN_SAH_RETENSI.test(String(bulanDari || '')) ? bulanDari : tersedia[0]
  const mintaSampai = BULAN_SAH_RETENSI.test(String(bulanSampai || '')) ? bulanSampai : tersedia[tersedia.length - 1]
  const [mLo, mHi] = mintaDari <= mintaSampai ? [mintaDari, mintaSampai] : [mintaSampai, mintaDari]
  const master = MASTER_DOWNLOAD.has(key)
  if (!master && (mHi < tersedia[0] || mLo > tersedia[tersedia.length - 1]))
    return { kolom: detail && katalog.detail ? katalog.detail : katalog.kolom, baris: [], label: katalog.label }
  const lo = mLo < tersedia[0] ? tersedia[0] : mLo
  const hi = mHi > tersedia[tersedia.length - 1] ? tersedia[tersedia.length - 1] : mHi
  const ctx = konteksRetensi(db, sekarang)
  const nama = (list, id) => (list || []).find(r => String(r?.id) === String(id))?.name || ''
  // Proyeksi daftar putih sejak awal: objek baris hanya memuat kolom
  // katalog — field rahasia tidak pernah ikut objek.
  const perkaya = (row, kolom) => {
    const out = { ...row }
    // Nama karyawan/cabang dari master, bukan teks di baris (bisa
    // dipalsukan push lama); nama produk/pelanggan/pemasok hanya
    // diisi bila kosong karena baris historis sah membawanya.
    if (out.employeeId != null) {
      const emp = [...(db?.employees || []), ...(db?.deletedEmployees || [])]
        .find(r => String(r?.id) === String(out.employeeId))
      if (emp) { out.employeeName = emp.name || ''; out.employeeRole = emp.role || '' }
      else if (out.employeeName == null) out.employeeName = ''
    }
    if (out.branchId != null) out.branchName = nama(db?.branches, out.branchId)
    if (out.customerName == null && out.customerId != null) out.customerName = nama(db?.customers, out.customerId)
    if (out.supplierName == null && out.supplierId != null) out.supplierName = nama(db?.suppliers, out.supplierId)
    if (out.productName == null && out.productId != null) out.productName = nama(db?.products, out.productId)
    if (key === 'invoices') { out.dibayar = angkaRetensi(out.total) - sisaInvoiceRetensi(row); out.sisa = sisaInvoiceRetensi(row); if (!out.date) out.date = out.at }
    if (key === 'tk_vendor_bills') { out.dibayar = angkaRetensi(out.total) - sisaBillRetensi(row); out.sisa = sisaBillRetensi(row) }
    if (key === 'tk_expense_claims') out.jumlahLampiran = Array.isArray(row?.attachments) ? row.attachments.length : 0
    if (key === 'tk_helpdesk') out.jumlahBalasan = Array.isArray(row?.replies) ? row.replies.length : 0
    if (key === 'tk_schedules.assignments')
      out.shiftName = (db?.tk_schedules?.shifts || []).find(s => String(s?.id) === String(row?.shiftId))?.name || ''
    // Opname cabang untuk non-admin: nama/role karyawan pelaku tidak
    // ikut (bisa membocorkan nama rekan/manajer ke crew cabang sama).
    if (key === 'opname' && peran !== 'admin') { out.employeeName = ''; out.employeeRole = '' }
    const proyeksi = {}
    for (const [k] of kolom) if (out[k] !== undefined) proyeksi[k] = out[k]
    return proyeksi
  }
  const milikSendiri = row => {
    if (peran === 'admin' || peran === 'manajer') return true
    if (katalog.scope === 'cabang')
      return branchId != null && String(row?.branchId) === String(branchId)
    if (key === 'tk_timesheets') return row?.employeeId != null && String(row.employeeId) === String(employeeId)
    return String(row?.employeeId) === String(employeeId)
  }
  let mentah
  if (key === 'slip_gaji') {
    mentah = barisSlipGajiRetensi(db, lo, hi, peran, employeeId)
  } else if (key === 'tk_journal') {
    mentah = daftarRetensi(db, 'tk_journal').flatMap(e => (e?.lines || [])
      .map(l => ({ id: e.id, date: e.date, memo: e.memo, ref: e.ref, source: e.source, account: l?.account, accountName: l?.accountName, debit: l?.debit, credit: l?.credit })))
  } else {
    mentah = barisMentahDownload(db, key)
  }
  const dalamRentang = row => {
    if (master) return true
    const bulan = key === 'slip_gaji' ? row?.bulan : bulanBarisDownload(db, key, row, ctx)
    if (!bulan) return true
    if (bulan >= lo && bulan <= hi) return true
    const aturan = ATURAN_RETENSI[key]
    return aturan ? !aturan.tertutup(row, ctx, db) : false
  }
  const terpilih = mentah.filter(r => r && typeof r === 'object' && milikSendiri(r) && dalamRentang(r))
  if (detail && katalog.detail) {
    const baris = []
    for (const row of terpilih) {
      const mentahItems = row.items || row.lines || row.payments || row.components || []
      const items = Array.isArray(mentahItems) ? mentahItems.filter(it => it && typeof it === 'object' && !Array.isArray(it)) : []
      for (const it of items) baris.push(perkaya({ ...it, id: row.id }, katalog.detail))
    }
    return { kolom: katalog.detail, baris, label: katalog.label }
  }
  return { kolom: katalog.kolom, baris: terpilih.map(r => perkaya(r, katalog.kolom)), label: katalog.label }
}

function barisSlipGajiRetensi(db, lo, hi, peran, employeeId) {
  const rules = db?.tk_overtime_rules || {}
  const rates = db?.tk_salaries || {}
  const contracts = daftarRetensi(db, 'tk_contracts')
  const out = []
  for (const emp of daftarRetensi(db, 'employees')) {
    if (emp?.active === false) continue
    if (peran !== 'admin' && peran !== 'manajer' && String(emp.id) !== String(employeeId)) continue
    const kontrak = contracts.find(c => String(c?.employeeId) === String(emp.id)
      && statusRetensi(c) !== 'berakhir' && (!c?.endDate || String(c.endDate) >= tanggalJakartaRetensi()))
    for (const rekap of daftarRetensi(db, 'attendanceRekap')) {
      if (String(rekap?.employeeId) !== String(emp.id)) continue
      if (!rekap?.bulan || rekap.bulan < lo || rekap.bulan > hi) continue
      const hadir = angkaRetensi(rekap.hadir), telat = angkaRetensi(rekap.telat)
      const lemburJam = angkaRetensi(rekap.lemburJam)
      const gajiPokok = kontrak ? angkaRetensi(kontrak.baseSalary)
        : hadir * angkaRetensi(rates[emp.role] ?? 100000)
      const tunjangan = kontrak ? angkaRetensi(kontrak.allowance) : 0
      const tarifLembur = Number(rules.ratePerHour) > 0 ? Number(rules.ratePerHour)
        : Math.round((kontrak ? angkaRetensi(kontrak.baseSalary) : gajiPokok) / 173
          * (Number(rules.multiplier) || 1.5))
      const upahLembur = Math.round(lemburJam * tarifLembur)
      const dendaTelat = telat * angkaRetensi(rules.lateFine ?? 10000)
      out.push({
        employeeId: emp.id, employeeName: emp.name || '', bulan: rekap.bulan,
        hadir, telat, izin: angkaRetensi(rekap.izin), lemburJam,
        gajiPokok, tunjangan, upahLembur, dendaTelat,
        total: gajiPokok + tunjangan + upahLembur - dendaTelat,
      })
    }
  }
  return out.sort((a, b) => a.bulan.localeCompare(b.bulan) || a.employeeName.localeCompare(b.employeeName))
}

// CSV Excel Indonesia: BOM, pemisah ';', desimal koma, sanitasi
// formula-injection.
function selCsvRetensi(v) {
  if (v === null || v === undefined) return ''
  if (typeof v === 'object') return ''
  if (typeof v === 'number' && !Number.isFinite(v)) return ''
  let s = typeof v === 'number' ? String(v).replace('.', ',')
    : typeof v === 'boolean' ? (v ? 'Ya' : 'Tidak') : String(v)
  if (/^data:[^;,]*;base64,/i.test(s.trim())) return ''
  if (s.length > 2000) s = s.slice(0, 2000)
  if (!/^-?\d+(,\d+)?$/.test(s.trim()) && /^[\s\uFEFF]*[=+\-@|%]/.test(s)) s = "'" + s
  return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}
export function csvRetensi(baris, kolom) {
  const kepala = (kolom || []).map(([, h]) => selCsvRetensi(h)).join(';')
  const isi = (baris || []).map(r => (kolom || []).map(([k]) => selCsvRetensi(r?.[k])).join(';'))
  return '\uFEFF' + [kepala, ...isi].join('\r\n') + '\r\n'
}
export function namaFileRetensi(key, bulanDari, bulanSampai, detail = false) {
  const rentang = bulanDari === bulanSampai ? bulanDari : `${bulanDari}-sd-${bulanSampai}`
  return `arsip-${key.replace(/[^a-z0-9]+/gi, '-')}-${rentang}${detail ? '-detail' : ''}.csv`
}

export function infoRetensiDb(db, sekarang = Date.now()) {
  const ctx = konteksRetensi(db, sekarang)
  const tertua = bulanTertuaRetensiData(sekarang)
  return KATALOG_DOWNLOAD_RETENSI.map(katalog => {
    let rows = katalog.key === 'slip_gaji'
      ? barisSlipGajiRetensi(db, tertua, bulanJakartaRetensi(sekarang), 'admin', null)
      : barisMentahDownload(db, katalog.key)
    if (katalog.key === 'tk_journal') rows = daftarRetensi(db, 'tk_journal')
    let terbukaTua = 0, tanpaTanggal = 0
    for (const row of rows) {
      const bulan = katalog.key === 'slip_gaji' ? row?.bulan
        : bulanBarisDownload(db, katalog.key, row, ctx)
      if (!bulan && !MASTER_DOWNLOAD.has(katalog.key)) tanpaTanggal++
      else if (bulan && tertua && bulan < tertua) terbukaTua++
    }
    return { ...katalog, tersimpan: rows.length, terbukaTua, tanpaTanggal }
  })
}
