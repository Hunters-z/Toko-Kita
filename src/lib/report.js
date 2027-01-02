// Laporan ringkas: hitung on-render dari data transaksi & pengeluaran existing.
// Periode "day" = hari ini, "week" = Senin-Minggu berjalan (lokal).
function startOfWeek(now) {
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)) // Senin
  return d
}
function endOfWeek(now) {
  const d = startOfWeek(now)
  d.setDate(d.getDate() + 6)
  d.setHours(23, 59, 59, 999)
  return d
}

function inPeriod(dateStr, from, to) {
  const d = new Date(dateStr)
  if (isNaN(d)) return false
  return d >= from && d <= to
}


// ---- Definisi omset/HPP/laba (konsisten POS, online, cafe) ----
// Omset = subtotal harga item (sesudah diskon produk) dikurangi kupon
// dan diskon loyalitas. PPN dan ongkir BUKAN omset. Gift card adalah
// alat bayar, bukan diskon. Transaksi dibatalkan tidak dihitung.
// HPP = snapshot modal item (cost x qty; cafe = modal per porsi),
// fallback tx.hpp. Retur mengurangi omset (ret.total) dan HPP
// (ret.hpp); nilai rusak (hppDamaged) menjadi beban terpisah supaya
// laba bersih benar. Laba kotor selalu tepat omset - HPP.
export const isTxBatal = t => ['dibatalkan', 'cancelled', 'batal'].includes(String(t?.status || '').toLowerCase())
export function txOmzet(t) {
  if (!t || isTxBatal(t)) return 0
  const itemGross = (t.items || []).reduce((a, i) => a + (Number(i.price) || 0) * (Number(i.qty) || 0), 0)
  const base = t.rental ? (Number(t.rentalFee ?? t.sub) || 0)
    : t.sub != null ? Number(t.sub) || 0
    : t.subtotal != null ? Number(t.subtotal) || 0
    : itemGross || Math.max(0, (Number(t.total) || 0) - (Number(t.tax) || 0) - (Number(t.shippingCost) || 0))
  // disc = diskon PRODUK (sub sudah bersih, jangan dikurangi lagi).
  // Kupon hanya couponDiscount; bentuk lama pesanan online (sebelum
  // couponDiscount ditulis) menyimpan kupon di disc + onlineOrderId.
  const kupon = Number(t.couponDiscount ?? (t.onlineOrderId ? t.disc : 0)) || 0
  const loyalitas = Number(t.loyaltyDiscount) || 0
  return Math.round(base - kupon - loyalitas)
}
export function txHpp(t) {
  if (!t || isTxBatal(t) || t.rental) return 0
  const dariItem = (t.items || []).reduce((a, i) => a + (Number(i.cost) || 0) * (Number(i.qty) || 0), 0)
  return Math.round(dariItem || Number(t.hpp) || 0)
}
function ringkas(txs, rets, pengeluaran) {
  const aktif = txs.filter(t => !isTxBatal(t))
  const omzet = aktif.reduce((s, t) => s + txOmzet(t), 0) - rets.reduce((s, r) => s + (Number(r.total) || 0), 0)
  const hpp = aktif.reduce((s, t) => s + txHpp(t), 0) - rets.reduce((s, r) => s + (Number(r.hpp) || 0), 0)
  const bebanRusak = rets.reduce((s, r) => s + (Number(r.hppDamaged) || 0), 0)
  const labaKotor = omzet - hpp
  return {
    omzet, hpp, labaKotor, pengeluaran, bebanRusak,
    labaBersih: labaKotor - pengeluaran - bebanRusak,
    jumlahTransaksi: aktif.length,
    itemTerjual: aktif.reduce((s, t) => s + (t.items || []).reduce((a, i) => a + (Number(i.qty) || 0), 0), 0)
      - rets.reduce((s, r) => s + (r.items || []).reduce((a, i) => a + (Number(i.qty) || 0), 0), 0),
    totalRetur: rets.reduce((s, r) => s + (Number(r.total) || 0), 0),
  }
}

// Ringkasan periode hari/minggu, net retur + tanpa transaksi batal.
export function summarize(transactions = [], expenses = [], period = 'day', now = new Date(), returns = []) {
  const from = period === 'week' ? startOfWeek(now) : (() => { const d = new Date(now); d.setHours(0,0,0,0); return d })()
  const to = period === 'week' ? endOfWeek(now) : (() => { const d = new Date(now); d.setHours(23,59,59,999); return d })()
  const yFrom = new Date(from); yFrom.setDate(yFrom.getDate() - 1)
  const yTo = new Date(to); yTo.setDate(yTo.getDate() - 1)
  const txs = transactions.filter(t => inPeriod(t.date, from, to))
  const rets = (returns || []).filter(r => inPeriod(r.date, from, to))
  const pengeluaran = expenses.filter(x => inPeriod(x.at || x.date, from, to)).reduce((s, x) => s + (x.amount || 0), 0)
  const hasil = ringkas(txs, rets, pengeluaran)
  const yTxs = transactions.filter(t => inPeriod(t.date, yFrom, yTo))
  const yRets = (returns || []).filter(r => inPeriod(r.date, yFrom, yTo))
  const omzetKemarin = ringkas(yTxs, yRets, 0).omzet
  hasil.deltaVsKemarin = omzetKemarin > 0 ? Math.round(((hasil.omzet - omzetKemarin) / omzetKemarin) * 100) : null
  return hasil
}

// Rupiah singkat: Rp 1,2jt / Rp 480rb / Rp 9.500
export function rpShort(n) {
  n = Math.round(n || 0)
  const abs = Math.abs(n)
  if (abs >= 1e9) return 'Rp ' + (n / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + 'M'
  if (abs >= 1e6) return 'Rp ' + (n / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + 'jt'
  if (abs >= 1e3) return 'Rp ' + (n / 1e3).toLocaleString('id-ID', { maximumFractionDigits: 0 }) + 'rb'
  return 'Rp ' + n.toLocaleString('id-ID')
}

// ---------------------------------------------------------------------------
// Filter tanggal + ekspor CSV (tambahan; fungsi lama di atas tidak diubah).
// Semua fungsi di bawah menerima startDate/endDate berupa 'YYYY-MM-DD'
// (nilai kosong = tanpa batas). Tanggal dibaca dari field tanggal baris.
// ---------------------------------------------------------------------------

// 'YYYY-MM-DD' -> Date jam 00:00 lokal, atau null bila kosong/tidak valid.
export function parseDateInput(value) {
  if (!value) return null
  const d = new Date(value + 'T00:00:00')
  return isNaN(d) ? null : d
}

export function endOfDateInput(value) {
  const d = parseDateInput(value)
  if (!d) return null
  d.setHours(23, 59, 59, 999)
  return d
}

// Saring baris berdasarkan rentang tanggal (inklusif). dateField default 'date';
// baris tanpa tanggal valid ikut lolos hanya bila tidak ada batas yang diisi.
export function filterByDateRange(rows = [], startDate = '', endDate = '', dateField = 'date') {
  const from = parseDateInput(startDate)
  const to = endOfDateInput(endDate)
  if (!from && !to) return rows
  return rows.filter(r => {
    const d = new Date(r?.[dateField] ?? r?.at ?? r?.createdAt)
    if (isNaN(d)) return false
    if (from && d < from) return false
    if (to && d > to) return false
    return true
  })
}

// Ringkasan omzet/laba pada rentang tanggal (bentuk hasil sama seperti summarize,
// tanpa delta vs kemarin karena rentang bebas tidak punya "kemarin" yang pasti).
export function summarizeRange(transactions = [], expenses = [], startDate = '', endDate = '', returns = []) {
  const txs = filterByDateRange(transactions, startDate, endDate, 'date')
  const rets = filterByDateRange(returns || [], startDate, endDate, 'date')
  const exps = filterByDateRange(expenses, startDate, endDate, 'at')
  const pengeluaran = exps.reduce((s, x) => s + (x.amount || 0), 0)
  return ringkas(txs, rets, pengeluaran)
}

// Produk terlaris pada rentang tanggal: [{ name, qty, omzet }], urut qty terbesar.
export function salesByProduct(transactions = [], startDate = '', endDate = '', returns = []) {
  // Rincian per produk net retur: qty, omzet, HPP snapshot, laba.
  // Kupon/loyalitas tingkat transaksi dialokasikan proporsional ke item
  // supaya total rincian tepat sama dengan omset ringkasan.
  const map = {}
  const ambil = name => map[name] || (map[name] = { name, qty: 0, omzet: 0, hpp: 0, laba: 0 })
  filterByDateRange(transactions, startDate, endDate, 'date').filter(t => !isTxBatal(t)).forEach(t => {
    const gross = (t.items || []).reduce((a, i) => a + (Number(i.price) || 0) * (Number(i.qty) || 0), 0)
    const faktor = gross > 0 ? Math.min(1, Math.max(0, txOmzet(t) / gross)) : 1
    ;(t.items || []).forEach(i => {
      const r = ambil(i.variantName ? `${i.name} — ${i.variantName}` : (i.name || 'Tanpa nama'))
      r.qty += Number(i.qty) || 0
      r.omzet += Math.round((Number(i.price) || 0) * (Number(i.qty) || 0) * faktor)
      r.hpp += (Number(i.cost) || 0) * (Number(i.qty) || 0)
    })
  })
  filterByDateRange(returns || [], startDate, endDate, 'date').forEach(ret => {
    (ret.items || []).forEach(i => {
      const r = ambil(i.variantName ? `${i.name} — ${i.variantName}` : (i.name || 'Tanpa nama'))
      r.qty -= Number(i.qty) || 0
      r.omzet -= (Number(i.price) || 0) * (Number(i.qty) || 0)
      r.hpp -= (Number(i.cost) || 0) * (Number(i.qty) || 0)
    })
  })
  return Object.values(map).map(r => ({ ...r, laba: r.omzet - r.hpp })).sort((a, b) => b.qty - a.qty)
}

// Omzet per hari pada rentang tanggal: [{ date: 'YYYY-MM-DD', omzet, jumlahTransaksi }].
export function salesByDay(transactions = [], startDate = '', endDate = '', returns = []) {
  const map = {}
  const ambil = key => map[key] || (map[key] = { date: key, omzet: 0, hpp: 0, labaKotor: 0, jumlahTransaksi: 0 })
  filterByDateRange(transactions, startDate, endDate, 'date').filter(t => !isTxBatal(t)).forEach(t => {
    const d = new Date(t.date)
    if (isNaN(d)) return
    const r = ambil(d.toISOString().slice(0, 10))
    r.omzet += txOmzet(t); r.hpp += txHpp(t); r.jumlahTransaksi += 1
  })
  filterByDateRange(returns || [], startDate, endDate, 'date').forEach(ret => {
    const d = new Date(ret.date)
    if (isNaN(d)) return
    const r = ambil(d.toISOString().slice(0, 10))
    r.omzet -= Number(ret.total) || 0; r.hpp -= Number(ret.hpp) || 0
  })
  return Object.values(map).map(r => ({ ...r, labaKotor: r.omzet - r.hpp })).sort((a, b) => a.date.localeCompare(b.date))
}

// Laporan piutang pada rentang tanggal (berdasarkan tanggal invoice).
export function receivablesReport(invoices = [], startDate = '', endDate = '') {
  const list = filterByDateRange(invoices, startDate, endDate, 'date')
  const unpaid = list.filter(i => i.status !== 'Dibayar')
  const paid = list.filter(i => i.status === 'Dibayar')
  return {
    list,
    unpaid,
    paid,
    totalPiutang: unpaid.reduce((s, i) => s + (i.total || 0), 0),
    totalLunas: paid.reduce((s, i) => s + (i.total || 0), 0),
  }
}

// Kehadiran per karyawan pada rentang tanggal: [{ empId, name, hadir }].
// Rekaman absensi DB utama: {employeeId, checkIn, status}; hanya
// hadir/terlambat yang dihitung (izin/verifikasi bukan kehadiran).
export function attendanceInRange(attendance = [], employees = [], startDate = '', endDate = '') {
  const from = parseDateInput(startDate)
  const to = endOfDateInput(endDate)
  const counts = {}
  attendance.forEach(a => {
    const masuk = a?.checkIn || a?.in
    if (!masuk) return
    if (a.status && a.status !== 'hadir' && a.status !== 'terlambat') return
    const d = new Date(masuk)
    if (isNaN(d)) return
    if (from && d < from) return
    if (to && d > to) return
    const empId = a.employeeId ?? a.empId
    counts[empId] = (counts[empId] || 0) + 1
  })
  return employees.map(e => ({ empId: e.id, name: e.name || '', hadir: counts[e.id] || 0 }))
}

// --- Ekspor CSV ------------------------------------------------------------
// columns: ['nama', 'qty'] atau [{ key: 'nama', header: 'Nama' }].
// Nilai yang mengandung koma / petik / baris baru otomatis dikutip (RFC 4180).
//
// KEAMANAN (diperbaiki 2026-11-28): sel yang diawali =, +, -, @, |, atau %
// (setelah spasi/tab awal) diawali tanda petik tunggal (') supaya spreadsheet
// (Excel/LibreOffice) tidak mengeksekusinya sebagai formula — nama produk /
// pelanggan / referensi adalah input yang bisa dikendalikan pihak lain.
// Angka murni (number, atau string numerik) tidak disentuh supaya nilai
// negatif tetap tampil sebagai angka, bukan teks.
function sanitizeCsvCell(v) {
  if (v === null || v === undefined) return ''
  if (typeof v === 'number') return String(v)
  const s = String(v)
  if (/^-?\d+(\.\d+)?$/.test(s.trim())) return s
  return /^[ \t]*[=+\-@|%]/.test(s) ? "'" + s : s
}

export function toCSV(rows = [], columns = [], { delimiter = ',' } = {}) {
  const cols = columns.map(c => typeof c === 'string' ? { key: c, header: c } : c)
  const esc = v => {
    let s = sanitizeCsvCell(v)
    // Excel Indonesia (pemisah ';'): desimal angka memakai koma.
    if (delimiter === ';' && typeof v === 'number') s = String(v).replace('.', ',')
    const perluKutip = delimiter === ';' ? /[";\n\r]/.test(s) : /[",\n\r]/.test(s)
    return perluKutip ? '"' + s.replace(/"/g, '""') + '"' : s
  }
  const lines = [cols.map(c => esc(c.header)).join(delimiter)]
  rows.forEach(r => lines.push(cols.map(c => esc(r?.[c.key])).join(delimiter)))
  return '\uFEFF' + lines.join('\r\n')
}

// Unduh string CSV sebagai file (dipakai tombol ekspor di halaman Laporan).
export function downloadCSV(filename, csvText) {
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function csvFilename(base) {
  return `${base}-${new Date().toISOString().slice(0, 10)}.csv`
}
