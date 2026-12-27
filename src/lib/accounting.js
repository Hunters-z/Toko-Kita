// Inti akuntansi double-entry Toko Kita (domain Keuangan & Akuntansi).
// Semua angka laporan dihitung dari jurnal di key tk_journal — tidak ada hardcode.
// CoA di key tk_coa, jurnal di key tk_journal, keduanya via erpModulesStore
// (getStore/setStore) supaya konsisten dengan modul ERP lain.
// Pekerja lain (POS, Pembelian, Produksi, Sales) menulis ke tk_journal yang
// SAMA lewat postJournal() — entri mereka otomatis terbaca di laporan sini.
//
// Bentuk jurnal: { id, date, memo, ref, source, lines: [{ account, accountName, debit, credit }] }
//   source: 'pos' | 'pembelian' | 'produksi' | 'invoice' | 'pembayaran-invoice'
//           | 'pengeluaran' | 'buku-kas' | 'gaji' | 'manual' | 'penyesuaian' | ...
//   ref: nomor dokumen asal, misal nomor invoice / ID transaksi.
// Saldo normal: Aset (1xxx) & Beban (5xxx) = debit; Kewajiban (2xxx),
//   Modal (3xxx) & Pendapatan (4xxx) = kredit.
import { getStore, setStore } from './erpModulesStore.js'
import { nextNumber } from './crm.js'

export const COA_KEY = 'tk_coa'
export const JOURNAL_KEY = 'tk_journal'
export const AR_FOLLOWUP_KEY = 'tk_ar_followups'
export const BANK_STATEMENT_KEY = 'tk_bank_statements'
export const BANK_RECON_KEY = 'tk_bank_recon'

export const DEFAULT_COA = [
  { code: '1100', name: 'Kas', type: 'aset', active: true },
  { code: '1110', name: 'Bank', type: 'aset', active: true },
  // Saldo Marketplace (2026-12-09): uang yang sudah diterima dari
  // marketplace tapi masih "dipegang" marketplace (belum ditarik ke bank).
  { code: '1120', name: 'Saldo Marketplace', type: 'aset', active: true },
  { code: '1200', name: 'Piutang Usaha', type: 'aset', active: true },
  { code: '1300', name: 'Persediaan', type: 'aset', active: true },
  { code: '1400', name: 'Uang Muka Diterima', type: 'kewajiban', active: true },
  { code: '2100', name: 'Hutang Usaha', type: 'kewajiban', active: true },
  { code: '2200', name: 'PPN Keluaran', type: 'kewajiban', active: true },
  { code: '2210', name: 'PPN Masukan', type: 'aset', active: true },
  { code: '3100', name: 'Modal', type: 'modal', active: true },
  { code: '4100', name: 'Pendapatan Penjualan', type: 'pendapatan', active: true },
  { code: '4200', name: 'Pendapatan Jasa', type: 'pendapatan', active: true },
  { code: '5100', name: 'HPP', type: 'beban', active: true },
  { code: '5200', name: 'Beban Operasional', type: 'beban', active: true },
  // Biaya Admin Marketplace (2026-12-09): fee marketplace saat konfirmasi
  // "Diterima" reservasi (persen dan/atau nominal per marketplace).
  { code: '5210', name: 'Biaya Admin Marketplace', type: 'beban', active: true },
  { code: '5220', name: 'Beban Barang Rusak', type: 'beban', active: true },
  { code: '5300', name: 'Beban Gaji', type: 'beban', active: true },
]

export const ACCOUNT_TYPES = ['aset', 'kewajiban', 'modal', 'pendapatan', 'beban']
export const ACCOUNT_TYPE_LABEL = {
  aset: 'Aset', kewajiban: 'Kewajiban', modal: 'Modal',
  pendapatan: 'Pendapatan', beban: 'Beban',
}
// Saldo normal debit (aset & beban) atau kredit (sisanya).
export const isDebitNormal = (type) => type === 'aset' || type === 'beban'

export const todayStr = () => new Date().toISOString().slice(0, 10)
export const rp = (n) => 'Rp ' + Math.round(n ?? 0).toLocaleString('id-ID')
export const toNum = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
const inRange = (dateStr, start, end) => {
  if (!dateStr) return false
  const d = String(dateStr).slice(0, 10)
  if (start && d < start) return false
  if (end && d > end) return false
  return true
}

// ---------- Chart of Accounts ----------
export function ensureCoA() {
  let coa = getStore(COA_KEY, null)
  if (!Array.isArray(coa) || coa.length === 0) {
    coa = DEFAULT_COA.map((a) => ({ ...a }))
    setStore(COA_KEY, coa)
    return coa
  }
  // Tambah akun wajib yang belum ada (misal CoA lama dari versi sebelumnya).
  let changed = false
  for (const def of DEFAULT_COA) {
    if (!coa.some((a) => a.code === def.code)) { coa.push({ ...def }); changed = true }
  }
  if (changed) setStore(COA_KEY, coa)
  return coa
}
export function getCoA() { return ensureCoA() }
export function getAccount(code) { return getCoA().find((a) => a.code === String(code)) || null }
export function getActiveAccounts(type) {
  const coa = getCoA().filter((a) => a.active !== false)
  return type ? coa.filter((a) => a.type === type) : coa
}
export function addAccount({ code, name, type }) {
  const coa = ensureCoA()
  const c = String(code || '').trim()
  if (!/^\d{4}$/.test(c)) throw new Error('Kode akun harus 4 digit angka, contoh: 5210')
  if (!name || !String(name).trim()) throw new Error('Nama akun wajib diisi')
  if (!ACCOUNT_TYPES.includes(type)) throw new Error('Jenis akun tidak dikenal')
  if (coa.some((a) => a.code === c)) throw new Error(`Kode akun ${c} sudah dipakai`)
  const acc = { code: c, name: String(name).trim(), type, active: true }
  setStore(COA_KEY, [...coa, acc])
  return acc
}
export function updateAccount(code, patch) {
  const coa = ensureCoA()
  const next = coa.map((a) => (a.code === String(code) ? { ...a, ...patch, code: a.code } : a))
  setStore(COA_KEY, next)
  return next.find((a) => a.code === String(code))
}
export function setAccountActive(code, active) { return updateAccount(code, { active: !!active }) }

// ---------- Jurnal ----------
export function getJournal() {
  const j = getStore(JOURNAL_KEY, [])
  return Array.isArray(j) ? j : []
}
function nextJournalNumber(dateStr) {
  const ym = String(dateStr || todayStr()).slice(0, 7).replace('-', '')
  // Counter persisten (bukan hitung entri): nomor jurnal tidak dipakai ulang
  // bila entri dihapus. Prefix per bulan supaya urutan tetap terbaca.
  return nextNumber(`JU-${ym}`, getJournal())
}
export function nextJournalNumberFor(dateStr) { return nextJournalNumber(dateStr) }

/** Tulis satu entri jurnal. Validasi: debit total = kredit total, akun ada & aktif.
 *  Melempar Error bila tidak valid. Mengembalikan entri yang tersimpan. */
export function postJournal({ date, memo, ref, source, lines }) {
  if (!Array.isArray(lines) || lines.length < 2) {
    throw new Error('Jurnal butuh minimal 2 baris (satu debit, satu kredit)')
  }
  const coa = getCoA()
  const clean = lines.map((l) => {
    const code = String(l.account || '').trim()
    const acc = coa.find((a) => a.code === code)
    if (!acc) throw new Error(`Akun ${code || '(kosong)'} tidak ada di Chart of Accounts`)
    if (acc.active === false) throw new Error(`Akun ${code} ${acc.name} sudah nonaktif`)
    const debit = Math.round(toNum(l.debit))
    const credit = Math.round(toNum(l.credit))
    if (debit < 0 || credit < 0) throw new Error('Nominal debit/kredit tidak boleh negatif')
    if (debit > 0 && credit > 0) throw new Error(`Baris akun ${code}: isi debit ATAU kredit, bukan keduanya`)
    if (debit === 0 && credit === 0) throw new Error(`Baris akun ${code} nominalnya 0`)
    return { account: code, accountName: acc.name, debit, credit }
  })
  const totalDebit = clean.reduce((s, l) => s + l.debit, 0)
  const totalCredit = clean.reduce((s, l) => s + l.credit, 0)
  if (totalDebit !== totalCredit) {
    throw new Error(`Jurnal tidak seimbang: total debit ${rp(totalDebit)} ≠ total kredit ${rp(totalCredit)}`)
  }
  if (totalDebit <= 0) throw new Error('Total jurnal harus lebih dari Rp 0')
  const d = date || todayStr()
  const entry = {
    id: nextJournalNumber(d),
    date: String(d).slice(0, 10),
    memo: memo || '',
    ref: ref || '',
    source: source || 'manual',
    lines: clean,
    createdAt: new Date().toISOString(),
  }
  const journal = getJournal()
  setStore(JOURNAL_KEY, [...journal, entry])
  return entry
}

/** Saldo satu akun (saldo normal). endDate opsional: saldo s.d. tanggal itu. */
export function getAccountBalance(code, endDate) {
  const acc = getAccount(code)
  if (!acc) return 0
  let debit = 0, credit = 0
  for (const e of getJournal()) {
    if (endDate && String(e.date).slice(0, 10) > endDate) continue
    for (const l of e.lines || []) {
      if (l.account === String(code)) { debit += toNum(l.debit); credit += toNum(l.credit) }
    }
  }
  return isDebitNormal(acc.type) ? debit - credit : credit - debit
}
export function getAllBalances(endDate) {
  const out = {}
  for (const a of getCoA()) out[a.code] = getAccountBalance(a.code, endDate)
  return out
}

// ---------- Laporan ----------
export function getLedger(accountCode, startDate, endDate) {
  const acc = getAccount(accountCode)
  if (!acc) return { account: null, opening: 0, rows: [], closing: 0 }
  // Saldo awal = mutasi sebelum startDate
  let opening = 0
  if (startDate) {
    let d = 0, c = 0
    for (const e of getJournal()) {
      if (String(e.date).slice(0, 10) >= startDate) continue
      for (const l of e.lines || []) {
        if (l.account === String(accountCode)) { d += toNum(l.debit); c += toNum(l.credit) }
      }
    }
    opening = isDebitNormal(acc.type) ? d - c : c - d
  }
  const rows = []
  let running = opening
  const entries = getJournal()
    .filter((e) => inRange(e.date, startDate, endDate))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.id).localeCompare(String(b.id)))
  for (const e of entries) {
    for (const l of e.lines || []) {
      if (l.account !== String(accountCode)) continue
      const debit = toNum(l.debit), credit = toNum(l.credit)
      running += isDebitNormal(acc.type) ? debit - credit : credit - debit
      rows.push({ journalId: e.id, date: e.date, memo: e.memo, ref: e.ref, source: e.source, debit, credit, balance: running })
    }
  }
  return { account: acc, opening, rows, closing: running }
}

export function getTrialBalance(endDate) {
  const rows = []
  let totalDebit = 0, totalCredit = 0
  for (const a of getCoA()) {
    let d = 0, c = 0
    for (const e of getJournal()) {
      if (endDate && String(e.date).slice(0, 10) > endDate) continue
      for (const l of e.lines || []) {
        if (l.account === a.code) { d += toNum(l.debit); c += toNum(l.credit) }
      }
    }
    if (d === 0 && c === 0) continue
    const balance = isDebitNormal(a.type) ? d - c : c - d
    // Kolom neraca saldo = saldo akhir pada sisi normal akun; saldo berlawanan
    // (misal kas minus) tampil di kolom sebaliknya.
    const debitCol = isDebitNormal(a.type) ? Math.max(balance, 0) : Math.max(-balance, 0)
    const creditCol = isDebitNormal(a.type) ? Math.max(-balance, 0) : Math.max(balance, 0)
    rows.push({ code: a.code, name: a.name, type: a.type, debit: debitCol, credit: creditCol })
    totalDebit += debitCol; totalCredit += creditCol
  }
  return { rows, totalDebit, totalCredit, balanced: totalDebit === totalCredit }
}

function sumByType(types, startDate, endDate) {
  const coa = getCoA().filter((a) => types.includes(a.type))
  const perAccount = coa.map((a) => {
    let d = 0, c = 0
    for (const e of getJournal()) {
      if (!inRange(e.date, startDate, endDate)) continue
      for (const l of e.lines || []) {
        if (l.account === a.code) { d += toNum(l.debit); c += toNum(l.credit) }
      }
    }
    const balance = isDebitNormal(a.type) ? d - c : c - d
    return { code: a.code, name: a.name, type: a.type, balance }
  }).filter((r) => r.balance !== 0)
  return { perAccount, total: perAccount.reduce((s, r) => s + r.balance, 0) }
}

export function getProfitLoss(startDate, endDate) {
  const revenue = sumByType(['pendapatan'], startDate, endDate)
  const expense = sumByType(['beban'], startDate, endDate)
  return { revenue, expense, netProfit: revenue.total - expense.total, startDate, endDate }
}

export function getBalanceSheet(endDate) {
  const assets = sumByType(['aset'], null, endDate)
  const liabilities = sumByType(['kewajiban'], null, endDate)
  const equity = sumByType(['modal'], null, endDate)
  // Laba berjalan = seluruh laba-rugi s.d. tanggal neraca.
  const pl = getProfitLoss(null, endDate)
  const totalLiabEquity = liabilities.total + equity.total + pl.netProfit
  return {
    assets, liabilities, equity,
    retainedProfit: pl.netProfit,
    totalAssets: assets.total,
    totalLiabEquity,
    balanced: assets.total === totalLiabEquity,
    endDate,
  }
}

// Arus kas: mutasi akun Kas (1100) + Bank (1110) dari jurnal, dikelompokkan
// menurut akun lawan tiap baris kas. Klasifikasi: operasi (pendapatan, beban,
// piutang, hutang, PPN, uang muka), investasi (persediaan & aset non-kas lain),
// pendanaan (modal & kewajiban non-operasional).
function cashFlowCategory(counterpartCode) {
  const c = String(counterpartCode || '')
  if (c.startsWith('4') || c.startsWith('5') || c === '1200' || c === '2100' || c === '2200' || c === '2210' || c === '1400') return 'operasi'
  if (c.startsWith('3') || c.startsWith('2')) return 'pendanaan'
  return 'investasi'
}
export function getCashFlow(startDate, endDate) {
  const opening = getAccountBalance('1100', startDate ? prevDay(startDate) : undefined)
    + getAccountBalance('1110', startDate ? prevDay(startDate) : undefined)
  const groups = { operasi: { masuk: 0, keluar: 0, rows: [] }, investasi: { masuk: 0, keluar: 0, rows: [] }, pendanaan: { masuk: 0, keluar: 0, rows: [] } }
  const entries = getJournal().filter((e) => inRange(e.date, startDate, endDate))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
  for (const e of entries) {
    const cashLines = (e.lines || []).filter((l) => l.account === '1100' || l.account === '1110')
    if (cashLines.length === 0) continue
    const others = (e.lines || []).filter((l) => l.account !== '1100' && l.account !== '1110')
    const cat = cashFlowCategory(others[0]?.account)
    for (const l of cashLines) {
      const masuk = toNum(l.debit), keluar = toNum(l.credit)
      groups[cat].masuk += masuk; groups[cat].keluar += keluar
      groups[cat].rows.push({
        journalId: e.id, date: e.date, memo: e.memo, ref: e.ref, source: e.source,
        account: l.account, accountName: l.accountName, masuk, keluar,
        lawan: others.map((o) => `${o.account} ${o.accountName}`).join(', '),
      })
    }
  }
  const net = (g) => g.masuk - g.keluar
  const closing = opening + net(groups.operasi) + net(groups.investasi) + net(groups.pendanaan)
  return { opening, groups, netOperasi: net(groups.operasi), netInvestasi: net(groups.investasi), netPendanaan: net(groups.pendanaan), netChange: closing - opening, closing, startDate, endDate }
}
function prevDay(dateStr) {
  const d = new Date(dateStr + 'T00:00:00')
  d.setDate(d.getDate() - 1)
  return d.toISOString().slice(0, 10)
}

// Ringkasan kas untuk halaman Keuangan.
export function getCashSummary(startDate, endDate) {
  let masuk = 0, keluar = 0
  for (const e of getJournal()) {
    if (!inRange(e.date, startDate, endDate)) continue
    for (const l of e.lines || []) {
      if (l.account === '1100' || l.account === '1110') { masuk += toNum(l.debit); keluar += toNum(l.credit) }
    }
  }
  return {
    kas: getAccountBalance('1100'),
    bank: getAccountBalance('1110'),
    totalKasBank: getAccountBalance('1100') + getAccountBalance('1110'),
    piutang: getAccountBalance('1200'),
    hutang: getAccountBalance('2100'),
    masuk, keluar, bersih: masuk - keluar,
  }
}

// ---------- Invoice: status & jurnal (dipakai Invoices.jsx & Aging.jsx) ----------
// Invoice di DB utama (loadDB): { id, customer, desc, total, status, at, dueDate,
//   payments: [{ date, amount, method, note, journalId }], paidAmount, journalId, journalPosted, isDP }
export function invoicePaidAmount(inv) {
  if (Array.isArray(inv.payments)) return inv.payments.reduce((s, p) => s + toNum(p.amount), 0)
  return toNum(inv.paidAmount)
}
export function invoiceRemaining(inv) { return Math.max(toNum(inv.total) - invoicePaidAmount(inv), 0) }
export function invoiceDueDate(inv) {
  if (inv.dueDate) return String(inv.dueDate).slice(0, 10)
  const base = inv.at ? new Date(inv.at) : new Date()
  if (isNaN(base)) return todayStr()
  base.setDate(base.getDate() + 14)
  return base.toISOString().slice(0, 10)
}
export function invoiceStatus(inv) {
  const total = toNum(inv.total), paid = invoicePaidAmount(inv)
  if (total > 0 && paid >= total) return 'Dibayar'
  if (paid > 0) return inv.isDP ? 'DP' : 'Sebagian'
  if (invoiceDueDate(inv) < todayStr()) return 'Jatuh Tempo'
  return 'Menunggu'
}
export function invoiceDaysOverdue(inv) {
  const due = invoiceDueDate(inv)
  if (invoiceRemaining(inv) <= 0) return 0
  return Math.floor((new Date(todayStr() + 'T00:00:00') - new Date(due + 'T00:00:00')) / 86400000)
}
/** Jurnal penerbitan invoice (idempotent via inv.journalPosted/journalId).
 *  Debit Piutang 1200, kredit Pendapatan Penjualan 4100. */
export function ensureInvoiceJournal(inv) {
  if (!inv || inv.journalPosted || inv.journalId) return null
  if (toNum(inv.total) <= 0) return null
  const entry = postJournal({
    date: (inv.at ? String(inv.at).slice(0, 10) : todayStr()),
    memo: `Invoice ${inv.id} — ${inv.customer || ''} ${inv.desc || ''}`.trim(),
    ref: inv.id, source: 'invoice',
    lines: [
      { account: '1200', debit: toNum(inv.total), credit: 0 },
      { account: '4100', debit: 0, credit: toNum(inv.total) },
    ],
  })
  return entry
}
/** Catat pembayaran invoice + jurnalnya. Mengembalikan { invoice, entry }. */
export function recordInvoicePayment(inv, { amount, date, method, isDP }) {
  const amt = Math.round(toNum(amount))
  if (amt <= 0) throw new Error('Nominal pembayaran harus lebih dari Rp 0')
  if (amt > invoiceRemaining(inv)) throw new Error(`Nominal melebihi sisa tagihan ${rp(invoiceRemaining(inv))}`)
  const cashAccount = method === 'Transfer' || method === 'Bank' ? '1110' : '1100'
  const entry = postJournal({
    date: date || todayStr(),
    memo: `Pembayaran invoice ${inv.id} — ${inv.customer || ''}`,
    ref: inv.id, source: 'pembayaran-invoice',
    lines: [
      { account: cashAccount, debit: amt, credit: 0 },
      { account: '1200', debit: 0, credit: amt },
    ],
  })
  const payment = { date: date || todayStr(), amount: amt, method: method || 'Tunai', journalId: entry.id }
  const next = {
    ...inv,
    payments: [...(Array.isArray(inv.payments) ? inv.payments : []), payment],
    paidAmount: invoicePaidAmount(inv) + amt,
    isDP: isDP === true ? true : inv.isDP,
  }
  next.status = invoiceStatus(next)
  return { invoice: next, entry }
}

// ---------- Ekspor CSV ----------
// KEAMANAN (diperbaiki 2026-11-28): sel yang diawali =, +, -, @, |, atau %
// diawali tanda petik tunggal (') supaya spreadsheet tidak mengeksekusinya
// sebagai formula (CSV injection). Angka murni tidak disentuh.
function sanitizeCsvCell(v) {
  if (v === null || v === undefined) return ''
  if (typeof v === 'number') return String(v)
  const s = String(v)
  if (/^-?\d+(\.\d+)?$/.test(s.trim())) return s
  return /^[ \t]*[=+\-@|%]/.test(s) ? "'" + s : s
}

export function downloadCsv(filename, header, rows) {
  const esc = (v) => `"${sanitizeCsvCell(v).replace(/"/g, '""')}"`
  const csv = [header.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n')
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = filename; a.click()
  URL.revokeObjectURL(url)
}
