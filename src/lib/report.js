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

// Laba kotor per item = (price jual - cost modal) * qty. cost opsional, default 0.
export function summarize(transactions = [], expenses = [], period = 'day', now = new Date()) {
  const from = period === 'week' ? startOfWeek(now) : (() => { const d = new Date(now); d.setHours(0,0,0,0); return d })()
  const to = period === 'week' ? endOfWeek(now) : (() => { const d = new Date(now); d.setHours(23,59,59,999); return d })()
  const yFrom = new Date(from); yFrom.setDate(yFrom.getDate() - 1)
  const yTo = new Date(to); yTo.setDate(yTo.getDate() - 1)

  const txs = transactions.filter(t => inPeriod(t.date, from, to))
  const omzet = txs.reduce((s, t) => s + (t.total || 0), 0)
  const labaKotor = txs.reduce((s, t) => s + (t.items || []).reduce((a, i) => a + ((i.price - (i.cost || 0)) * i.qty), 0), 0)
  const itemTerjual = txs.reduce((s, t) => s + (t.items || []).reduce((a, i) => a + i.qty, 0), 0)
  const pengeluaran = expenses
    .filter(x => inPeriod(x.at || x.date, from, to))
    .reduce((s, x) => s + (x.amount || 0), 0)

  // delta omzet vs kemarin (untuk tab "day")
  const yTxs = transactions.filter(t => inPeriod(t.date, yFrom, yTo))
  const omzetKemarin = yTxs.reduce((s, t) => s + (t.total || 0), 0)
  const deltaVsKemarin = omzetKemarin > 0 ? Math.round(((omzet - omzetKemarin) / omzetKemarin) * 100) : null

  return {
    omzet, labaKotor, pengeluaran,
    labaBersih: labaKotor - pengeluaran,
    jumlahTransaksi: txs.length,
    itemTerjual,
    deltaVsKemarin,
  }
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
export function summarizeRange(transactions = [], expenses = [], startDate = '', endDate = '') {
  const txs = filterByDateRange(transactions, startDate, endDate, 'date')
  const exps = filterByDateRange(expenses, startDate, endDate, 'at')
  const omzet = txs.reduce((s, t) => s + (t.total || 0), 0)
  const labaKotor = txs.reduce((s, t) => s + (t.items || []).reduce((a, i) => a + ((i.price - (i.cost || 0)) * i.qty), 0), 0)
  const itemTerjual = txs.reduce((s, t) => s + (t.items || []).reduce((a, i) => a + i.qty, 0), 0)
  const pengeluaran = exps.reduce((s, x) => s + (x.amount || 0), 0)
  return {
    omzet, labaKotor, pengeluaran,
    labaBersih: labaKotor - pengeluaran,
    jumlahTransaksi: txs.length,
    itemTerjual,
  }
}

// Produk terlaris pada rentang tanggal: [{ name, qty, omzet }], urut qty terbesar.
export function salesByProduct(transactions = [], startDate = '', endDate = '') {
  const map = {}
  filterByDateRange(transactions, startDate, endDate, 'date').forEach(t => {
    (t.items || []).forEach(i => {
      const key = i.name || 'Tanpa nama'
      if (!map[key]) map[key] = { name: key, qty: 0, omzet: 0 }
      map[key].qty += i.qty || 0
      map[key].omzet += (i.price || 0) * (i.qty || 0)
    })
  })
  return Object.values(map).sort((a, b) => b.qty - a.qty)
}

// Omzet per hari pada rentang tanggal: [{ date: 'YYYY-MM-DD', omzet, jumlahTransaksi }].
export function salesByDay(transactions = [], startDate = '', endDate = '') {
  const map = {}
  filterByDateRange(transactions, startDate, endDate, 'date').forEach(t => {
    const d = new Date(t.date)
    if (isNaN(d)) return
    const key = d.toISOString().slice(0, 10)
    if (!map[key]) map[key] = { date: key, omzet: 0, jumlahTransaksi: 0 }
    map[key].omzet += t.total || 0
    map[key].jumlahTransaksi += 1
  })
  return Object.values(map).sort((a, b) => a.date.localeCompare(b.date))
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

export function toCSV(rows = [], columns = []) {
  const cols = columns.map(c => typeof c === 'string' ? { key: c, header: c } : c)
  const esc = v => {
    const s = sanitizeCsvCell(v)
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
  }
  const lines = [cols.map(c => esc(c.header)).join(',')]
  rows.forEach(r => lines.push(cols.map(c => esc(r?.[c.key])).join(',')))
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
