// Logika HR Toko Kita — dipakai halaman Kontrak, Rekrutmen, Izin/Cuti,
// Slip Gaji, Jadwal Kerja, dan Klaim Pengeluaran.
// Penyimpanan: getStore/setStore (src/lib/erpModulesStore.js).
//   tk_contracts, tk_recruitment, tk_leave_balances, tk_overtime_rules,
//   tk_schedules, tk_expense_claims, tk_journal
// Data karyawan tetap di koleksi employees database utama (loadDB/saveDB).

import { getStore, setStore } from './erpModulesStore.js'
import { uid } from './store.js'

export const HR_KEYS = {
  contracts: 'tk_contracts',
  recruitment: 'tk_recruitment',
  leaveBalances: 'tk_leave_balances',
  overtimeRules: 'tk_overtime_rules',
  schedules: 'tk_schedules',
  expenseClaims: 'tk_expense_claims',
  journal: 'tk_journal',
}

// Pembagi standar gaji bulanan -> tarif per jam (UU Ketenagakerjaan: 173 jam/bulan).
export const HOURS_PER_MONTH = 173
// Kontrak dianggap "hampir berakhir" bila sisa masa <= jumlah hari ini.
export const EXPIRING_SOON_DAYS = 30

export const CONTRACT_TYPES = ['Tetap', 'Kontrak', 'Magang']
export const PIPELINE_STAGES = ['Lamar', 'Seleksi Berkas', 'Wawancara', 'Tawaran', 'Diterima', 'Ditolak']
export const CLAIM_STATUSES = ['Diajukan', 'Disetujui', 'Ditolak', 'Dibayar']
export const DAYS_OF_WEEK = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu']

export const todayStr = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const fmtDate = d => {
  if (!d) return '—'
  return new Date(d + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
}
export const toMinutes = hhmm => {
  if (!hhmm) return null
  const [h, m] = String(hhmm).split(':').map(Number)
  if (isNaN(h) || isNaN(m)) return null
  return h * 60 + m
}
export const daysBetween = (a, b) => {
  const s = new Date(a + 'T00:00:00'), e = new Date(b + 'T00:00:00')
  if (isNaN(s) || isNaN(e) || e < s) return 0
  return Math.round((e - s) / 86400000) + 1
}
// Jumlah bulan kalender penuh masa kerja dalam satu tahun (untuk accrual cuti).
export const monthsWorkedInYear = (hireDate, year) => {
  if (!hireDate) return 12 // karyawan lama tanpa tanggal masuk: hak penuh tahun berjalan
  const start = new Date(hireDate + 'T00:00:00')
  if (isNaN(start) || start.getFullYear() > year) return 0
  const yearStart = new Date(year, 0, 1)
  const from = start > yearStart ? start : yearStart
  const now = new Date()
  const yearEnd = new Date(year, 11, 31)
  const to = (year === now.getFullYear() && now < yearEnd) ? now : yearEnd
  if (to < from) return 0
  let months = (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth())
  if (to.getDate() < from.getDate()) months -= 1
  return Math.max(0, Math.min(12, months + 1))
}

// ---------------- Kontrak ----------------
// Kontrak: {id, employeeId, type, startDate, endDate|null, baseSalary, allowance, status, createdAt}
// status tersimpan 'aktif'/'berakhir'; berakhir juga dihitung otomatis bila endDate sudah lewat.
export const loadContracts = () => getStore(HR_KEYS.contracts, [])
export const saveContracts = list => setStore(HR_KEYS.contracts, list)

export const isContractEnded = c =>
  c.status === 'berakhir' || (c.endDate && c.endDate < todayStr())

export const activeContract = (employeeId, contracts = loadContracts()) =>
  contracts.find(c => c.employeeId === employeeId && !isContractEnded(c)) || null

export const contractDaysLeft = c => {
  if (!c.endDate) return null
  const diff = Math.round((new Date(c.endDate + 'T00:00:00') - new Date(todayStr() + 'T00:00:00')) / 86400000)
  return diff
}

export const expiringContracts = (contracts = loadContracts(), withinDays = EXPIRING_SOON_DAYS) =>
  contracts.filter(c => !isContractEnded(c) && c.endDate && contractDaysLeft(c) >= 0 && contractDaysLeft(c) <= withinDays)

// Gaji efektif pegawai: kontrak aktif menang, fallback ke data karyawan (gaji harian lama).
export const effectivePay = (emp, contracts = loadContracts()) => {
  const c = activeContract(emp.id, contracts)
  if (c) return { source: 'kontrak', contractId: c.id, type: c.type, baseSalary: Number(c.baseSalary || 0), allowance: Number(c.allowance || 0) }
  return { source: 'pegawai', contractId: null, type: emp.contractType || null, baseSalary: Number(emp.baseSalary || 0), allowance: Number(emp.allowance || 0) }
}

// ---------------- Rekrutmen ----------------
// tk_recruitment: {jobs: [{id, title, department, salaryOffer, status:'Buka'|'Tutup', createdAt}],
//                  applicants: [{id, jobId, name, phone, notes, stage, employeeId|null, createdAt}]}
export const loadRecruitment = () => getStore(HR_KEYS.recruitment, { jobs: [], applicants: [] })
export const saveRecruitment = data => setStore(HR_KEYS.recruitment, data)

// ---------------- Saldo Cuti ----------------
// tk_leave_balances: {rules: {accrualPerMonth, annualTotal},
//                     balances: [{employeeId, year, totalDays, usedDays, remainingDays}]}
// usedDays dihitung ulang dari tk_leaves yang disetujui (tipe 'cuti') agar tidak
// berbeda dengan riwayat ajuan; totalDays mengikuti accrual masa kerja.
export const DEFAULT_LEAVE_RULES = { accrualPerMonth: 1, annualTotal: 12 }
export const loadLeaveData = () => {
  const raw = getStore(HR_KEYS.leaveBalances, null)
  if (raw && typeof raw === 'object' && Array.isArray(raw.balances)) {
    return { rules: { ...DEFAULT_LEAVE_RULES, ...(raw.rules || {}) }, balances: raw.balances }
  }
  // Migrasi format lama (bila pernah array polos): anggap sebagai balances.
  return { rules: { ...DEFAULT_LEAVE_RULES }, balances: Array.isArray(raw) ? raw : [] }
}
export const saveLeaveData = data => setStore(HR_KEYS.leaveBalances, data)

export const usedLeaveDays = (employeeId, year, leaves) =>
  (leaves || []).filter(l => l.employeeId === employeeId && l.type === 'cuti' && l.status === 'disetujui'
    && (l.startDate || '').startsWith(String(year)))
    .reduce((s, l) => s + Number(l.days || 0), 0)

export const accruedDays = (emp, year, rules) =>
  Math.min(Number(rules.annualTotal || 0), monthsWorkedInYear(emp?.hireDate, year) * Number(rules.accrualPerMonth || 0))

// Pastikan ada record saldo tahun berjalan untuk pegawai; kembalikan record mutakhir.
export const leaveBalanceFor = (employeeId, year, employees, leaves, data = loadLeaveData()) => {
  const emp = (employees || []).find(e => e.id === employeeId)
  const totalDays = accruedDays(emp, year, data.rules)
  const used = usedLeaveDays(employeeId, year, leaves)
  const rec = { employeeId, year, totalDays, usedDays: used, remainingDays: Math.max(0, totalDays - used) }
  const idx = data.balances.findIndex(b => b.employeeId === employeeId && b.year === year)
  if (idx >= 0) data.balances[idx] = rec
  else data.balances.push(rec)
  saveLeaveData(data)
  return rec
}

// ---------------- Aturan Lembur ----------------
// tk_overtime_rules: {normalHoursPerDay, multiplier, ratePerHour|null, lateFine}
// ratePerHour kosong = dihitung dari gaji bulanan / 173 lalu dikali multiplier.
export const DEFAULT_OVERTIME_RULES = { normalHoursPerDay: 8, multiplier: 1.5, ratePerHour: null, lateFine: 10000 }
export const loadOvertimeRules = () => ({ ...DEFAULT_OVERTIME_RULES, ...getStore(HR_KEYS.overtimeRules, {}) })
export const saveOvertimeRules = rules => setStore(HR_KEYS.overtimeRules, rules)

export const hourlyBaseRate = (monthlySalary, rules) => {
  if (rules.ratePerHour != null && Number(rules.ratePerHour) > 0) return Number(rules.ratePerHour)
  return Math.round(Number(monthlySalary || 0) / HOURS_PER_MONTH)
}
export const overtimeHourlyRate = (monthlySalary, rules) =>
  Math.round(hourlyBaseRate(monthlySalary, rules) * Number(rules.multiplier || 1))

// Jam lembur dari satu rekaman absensi: durasi kerja (checkIn->checkOut) dikurangi
// jam normal. Jam normal = durasi shift karyawan hari itu bila ada, jika tidak
// mengikuti aturan lembur (normalHoursPerDay). Hasil dibulatkan ke 0,5 jam.
export const overtimeHoursForRecord = (rec, shift, rules = loadOvertimeRules()) => {
  if (!rec?.checkIn || !rec?.checkOut || rec.status === 'izin') return 0
  const mins = Math.max(0, (new Date(rec.checkOut) - new Date(rec.checkIn)) / 60000)
  let normalMins = Number(rules.normalHoursPerDay || 8) * 60
  if (shift) {
    const s = toMinutes(shift.start), e = toMinutes(shift.end)
    if (s != null && e != null && e > s) normalMins = e - s
  }
  const ot = Math.max(0, mins - normalMins) / 60
  return Math.round(ot * 2) / 2
}

// ---------------- Jadwal / Shift ----------------
// tk_schedules: {shifts: [{id, name, start, end, days:[0..6]}],
//                assignments: [{id, employeeId, shiftId, weekStart}]}
// days: 0=Senin .. 6=Minggu. weekStart = tanggal Senin minggu penugasan.
export const loadSchedules = () => getStore(HR_KEYS.schedules, { shifts: [], assignments: [] })
export const saveSchedules = data => setStore(HR_KEYS.schedules, data)

export const mondayOf = dateStr => {
  const d = new Date(dateStr + 'T00:00:00')
  const dow = (d.getDay() + 6) % 7 // Senin=0
  d.setDate(d.getDate() - dow)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const addDaysStr = (dateStr, n) => {
  const d = new Date(dateStr + 'T00:00:00')
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
// Shift karyawan pada tanggal tertentu (dari penugasan minggu itu); null bila tidak ada.
export const shiftForEmployeeOn = (employeeId, dateStr, data = loadSchedules()) => {
  const weekStart = mondayOf(dateStr)
  const asg = data.assignments.find(a => a.employeeId === employeeId && a.weekStart === weekStart)
  if (!asg) return null
  const shift = data.shifts.find(s => s.id === asg.shiftId)
  if (!shift) return null
  const dow = (new Date(dateStr + 'T00:00:00').getDay() + 6) % 7
  if (shift.days && !shift.days.includes(dow)) return null
  return shift
}

// ---------------- Klaim Pengeluaran ----------------
// Klaim: {id, employeeId, date, desc, amount, note, status, createdAt, decidedAt, paidAt}
// Dibayar -> tulis db.expenses + jurnal double-entry ke tk_journal:
//   debit Beban Operasional 5200, kredit Kas 1100.
export const loadClaims = () => getStore(HR_KEYS.expenseClaims, [])
export const saveClaims = list => setStore(HR_KEYS.expenseClaims, list)

export const loadJournal = () => getStore(HR_KEYS.journal, [])
export const appendJournal = entry => {
  const list = loadJournal()
  list.push(entry)
  setStore(HR_KEYS.journal, list)
  return entry
}

export const newId = prefix => uid(prefix)
