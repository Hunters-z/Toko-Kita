// Izin / Cuti — karyawan ajukan, admin approve/reject.
// Data: db.tk_leaves di DB utama (ikut sinkron cloud); dulu localStorage 'tk_leaves' = [{id, employeeId, type, startDate, endDate, days, reason, status, createdAt, decidedAt, decidedBy}]
// SALDO CUTI: localStorage 'tk_leave_balances' = {rules: {accrualPerMonth, annualTotal},
//   balances: [{employeeId, year, totalDays, usedDays, remainingDays}]} (src/lib/hr.js).
// Saldo bertambah per bulan masa kerja (accrual) sampai batas tahunan; cuti tahunan
// yang disetujui mengurangi saldo. usedDays dihitung ulang dari ajuan cuti yang
// disetujui agar selalu cocok dengan riwayat. Izin/sakit/dinas tidak memotong saldo.
import { useState, useEffect, useMemo } from 'react'
import { loadDB, uid } from '../lib/store.js'
import { getStore, setStore } from '../lib/erpModulesStore.js'
import { getAdminSession, getPegawaiSession } from '../lib/session.js'
import { isAdminSession } from '../lib/permissions.js'
import {
  loadLeaveData, saveLeaveData, leaveBalanceFor,
} from '../lib/hr.js'
import { Icon } from '@/components/ui/icon.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Label } from '@/components/ui/label.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { toast } from '@/components/ui/use-toast.jsx'
import { CalendarClock, CheckCircle2, XCircle, Clock, Send, Plane, FileText } from 'lucide-react'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import PusatDownloadRetensi from '../components/PusatDownloadRetensi.jsx'
import { Archive } from 'lucide-react'

const loadLeaves = () => getStore('tk_leaves', [])
// Cap updatedAt pada rekaman yang berubah supaya merge cloud memilih
// keputusan admin terbaru, bukan salinan basi perangkat karyawan.
const persist = next => {
  const lama = new Map(loadLeaves().map(l => [String(l.id), l]))
  const sekarang = new Date().toISOString()
  setStore('tk_leaves', next.map(l => {
    const sblm = lama.get(String(l.id))
    return (!sblm || JSON.stringify(sblm) !== JSON.stringify(l)) ? { ...l, updatedAt: sekarang } : l
  }))
}

const TYPES = [
  ['izin', 'Izin Pribadi'],
  ['cuti', 'Cuti Tahunan'],
  ['sakit', 'Sakit (wajib surat dokter)'],
  ['dinas', 'Dinas Luar'],
]

const todayStr = () => new Date().toISOString().slice(0, 10)
const fmtDate = d => new Date(d + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })

function StatusBadge({ status }) {
  if (status === 'disetujui') return <Badge variant="success" className="gap-1"><Icon as={CheckCircle2} size="sm" /> Disetujui</Badge>
  if (status === 'ditolak') return <Badge variant="destructive" className="gap-1"><Icon as={XCircle} size="sm" /> Ditolak</Badge>
  return <Badge className="gap-1 bg-gold-soft text-gold border-0"><Icon as={Clock} size="sm" /> Menunggu</Badge>
}

export default function IzinCuti() {
  const db = loadDB()
  // TK1-A1-F4: db diteruskan supaya invalidasi sesi PIN-default bekerja.
  const admin = getAdminSession(db)
  const pegawai = getPegawaiSession(db)
  const me = admin ? null : db.employees.find(e => e.id === pegawai?.employeeId)

  const [leaves, setLeaves] = useState(loadLeaves)
  const [leaveData, setLeaveData] = useState(loadLeaveData)
  const [form, setForm] = useState({ type: 'izin', startDate: todayStr(), endDate: todayStr(), reason: '' })

  // simpan ke storage bila berubah
  useEffect(() => { persist(leaves) }, [leaves])

  // Hitung ulang saldo cuti tahun berjalan untuk semua karyawan aktif setiap kali
  // ajuan atau data karyawan berubah (accrual dari tanggal masuk + pemakaian nyata).
  const year = new Date().getFullYear()
  const activeEmps = db.employees.filter(e => e.active !== false)
  useEffect(() => {
    const data = loadLeaveData()
    const balances = activeEmps.map(emp => leaveBalanceFor(emp.id, year, db.employees, leaves, data))
    setLeaveData({ rules: data.rules, balances })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaves, db.employees.length])

  const balanceOf = empId => leaveData.balances.find(b => b.employeeId === empId && b.year === year)
    || { employeeId: empId, year, totalDays: 0, usedDays: 0, remainingDays: 0 }
  const myBalance = me ? balanceOf(me.id) : null

  const myLeaves = useMemo(
    () => admin ? [...leaves].sort((a, b) => (b.createdAt || '') < (a.createdAt || '') ? -1 : 1)
      : leaves.filter(l => l.employeeId === me?.id).sort((a, b) => (b.createdAt || '') < (a.createdAt || '') ? -1 : 1),
    [leaves, admin, me]
  )
  const pending = myLeaves.filter(l => l.status === 'menunggu').length
  // Riwayat pemakaian cuti (yang disetujui, tipe cuti) — sumber usedDays saldo.
  const cutiUsage = useMemo(
    () => myLeaves.filter(l => l.type === 'cuti' && l.status === 'disetujui'),
    [myLeaves]
  )

  const days = (() => {
    const s = new Date(form.startDate), e = new Date(form.endDate)
    if (isNaN(s) || isNaN(e) || e < s) return 0
    return Math.round((e - s) / 86400000) + 1
  })()

  const submit = e => {
    e.preventDefault()
    if (!me) return
    if (!form.reason.trim()) { toast({ title: 'Alasan wajib diisi', variant: 'destructive' }); return }
    if (days <= 0) { toast({ title: 'Tanggal tidak valid', description: 'Tanggal selesai harus sama atau setelah tanggal mulai.', variant: 'destructive' }); return }
    if (form.type === 'cuti' && myBalance && days > myBalance.remainingDays) {
      toast({
        title: 'Saldo cuti tidak cukup',
        description: `Anda mengajukan ${days} hari, sisa saldo cuti ${year} tinggal ${myBalance.remainingDays} hari (total ${myBalance.totalDays}, terpakai ${myBalance.usedDays}). Kurangi durasi atau ajukan sebagai Izin Pribadi.`,
        variant: 'destructive',
      })
      return
    }
    // tolak double-apply pada rentang yang sama & masih menunggu
    const clash = leaves.some(l => l.employeeId === me.id && l.status === 'menunggu' &&
      !(new Date(form.endDate) < new Date(l.startDate) || new Date(form.startDate) > new Date(l.endDate)))
    if (clash) { toast({ title: 'Sudah ada ajuan menunggu di rentang tanggal ini', variant: 'destructive' }); return }
    const rec = {
      id: uid('lv_'), employeeId: me.id, type: form.type,
      startDate: form.startDate, endDate: form.endDate, days,
      reason: form.reason.trim(), status: 'menunggu',
      createdAt: new Date().toISOString(),
    }
    setLeaves(prev => [rec, ...prev])
    setForm({ type: 'izin', startDate: todayStr(), endDate: todayStr(), reason: '' })
    toast({ title: 'Ajuan terkirim', description: 'Menunggu persetujuan admin.' })
  }

  const decide = (id, status) => {
    // TK1-A2-F3: persetujuan HANYA sesi admin — tombol yang disembunyikan
    // di UI bukan pengaman. Cek di dalam fungsi penentu, dengan sesi segar
    // (bukan state render-time), supaya pemanggilan dari mana pun tetap
    // ditolak bila bukan admin.
    if (!isAdminSession(loadDB())) {
      toast({ title: 'Hanya admin yang boleh memutuskan ajuan', variant: 'destructive' })
      return
    }
    const rec = leaves.find(l => l.id === id)
    // Cek ulang saldo saat menyetujui cuti: saldo bisa sudah menipis oleh
    // cuti lain yang disetujui setelah ajuan ini dikirim. Tolak persetujuan
    // bila saldo tidak cukup (ajuan tetap menunggu, admin bisa menolaknya).
    if (status === 'disetujui' && rec?.type === 'cuti') {
      const bal = balanceOf(rec.employeeId)
      if (rec.days > bal.remainingDays) {
        toast({
          title: 'Saldo cuti tidak cukup',
          description: `${empName(rec.employeeId)} mengajukan ${rec.days} hari, sisa saldo cuti ${year} tinggal ${bal.remainingDays} hari (total ${bal.totalDays}, terpakai ${bal.usedDays}). Ajuan tidak bisa disetujui.`,
          variant: 'destructive',
        })
        return
      }
    }
    setLeaves(prev => prev.map(l => l.id === id ? { ...l, status, decidedAt: new Date().toISOString() } : l))
    toast({ title: status === 'disetujui' ? 'Ajuan disetujui' : 'Ajuan ditolak' })
  }

  const saveRules = patch => {
    const rules = {
      accrualPerMonth: Math.max(0, Number(patch.accrualPerMonth ?? leaveData.rules.accrualPerMonth)),
      annualTotal: Math.max(0, Number(patch.annualTotal ?? leaveData.rules.annualTotal)),
    }
    const data = { ...leaveData, rules }
    saveLeaveData(data)
    // hitung ulang saldo dengan aturan baru
    const d2 = loadLeaveData()
    const balances = activeEmps.map(emp => leaveBalanceFor(emp.id, year, db.employees, leaves, d2))
    setLeaveData({ rules: d2.rules, balances })
    toast({ title: 'Aturan cuti tersimpan', description: 'Saldo semua karyawan dihitung ulang.' })
  }

  const empName = id => db.employees.find(e => e.id === id)?.name || db.deletedEmployees?.find(e => String(e.id) === String(id))?.name || '?'
  const typeLabel = t => TYPES.find(([k]) => k === t)?.[1] || t

  return (
    <div className="p-4 md:p-7 max-w-4xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2.5">
          <Icon as={Plane} size="lg" className="text-blue-600" />
          <h1 className="font-disp text-lg md:text-xl font-semibold text-slate-900">Izin / Cuti</h1>
        </div>
        {pending > 0 && <span className="bg-gold-soft text-gold text-[11px] font-semibold px-2.5 py-0.5 rounded-md">{pending} menunggu</span>}
      </div>

      {/* SALDO CUTI SAYA — karyawan */}
      {!admin && me && myBalance && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h3 className="font-disp font-semibold text-[14px] mb-3 text-slate-900 flex items-center gap-2">
            <Icon as={CalendarClock} size="md" className="text-blue-600" /> Saldo Cuti Tahunan {year}
          </h3>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="text-[11px] font-semibold text-slate-500">Total hak</div>
              <div className="text-lg font-semibold text-slate-900 mt-0.5">{myBalance.totalDays} <span className="text-[11px] font-medium text-slate-400">hari</span></div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="text-[11px] font-semibold text-slate-500">Terpakai</div>
              <div className="text-lg font-semibold text-slate-900 mt-0.5">{myBalance.usedDays} <span className="text-[11px] font-medium text-slate-400">hari</span></div>
            </div>
            <div className="rounded-xl bg-blue-50 p-3">
              <div className="text-[11px] font-semibold text-blue-600">Sisa</div>
              <div className="text-lg font-semibold text-blue-700 mt-0.5">{myBalance.remainingDays} <span className="text-[11px] font-medium text-blue-400">hari</span></div>
            </div>
          </div>
          <p className="text-[11px] text-slate-500 mt-2">
            Saldo bertambah {leaveData.rules.accrualPerMonth} hari per bulan masa kerja, maksimal {leaveData.rules.annualTotal} hari/tahun.
            Hanya Cuti Tahunan yang memotong saldo. Izin Pribadi, Sakit, dan Dinas Luar tidak.
          </p>
        </div>
      )}

      {/* SALDO SEMUA KARYAWAN + ATURAN — admin */}
      {admin && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
          <h3 className="font-disp font-semibold text-[14px] text-slate-900">Saldo Cuti Tahunan {year}</h3>
          <div className="form-grid">
            <div className="space-y-1">
              <Label>Accrual (hari/bulan masa kerja)</Label>
              <Input type="number" min="0" step="0.5" value={leaveData.rules.accrualPerMonth}
                onChange={e => saveRules({ accrualPerMonth: e.target.value })} className="w-28" />
            </div>
            <div className="space-y-1">
              <Label>Batas tahunan (hari)</Label>
              <Input type="number" min="0" value={leaveData.rules.annualTotal}
                onChange={e => saveRules({ annualTotal: e.target.value })} className="w-28" />
            </div>
            <p className="text-[11px] text-slate-500">Saldo = bulan masa kerja × accrual, dibatasi batas tahunan. Terpakai dihitung dari cuti yang disetujui.</p>
          </div>
          {activeEmps.length === 0 && <p className="text-slate-500 text-[13px]">Belum ada karyawan aktif.</p>}
          {activeEmps.map(emp => {
            const b = balanceOf(emp.id)
            return (
              <div key={emp.id} className="flex flex-wrap items-center gap-3 py-2 border-b border-slate-100 last:border-0 text-[13px]">
                <b className="text-slate-900">{emp.name}</b>
                <span className="text-slate-500">{emp.role}{emp.hireDate ? ` · masuk ${fmtDate(emp.hireDate)}` : ''}</span>
                <span className="ml-auto text-slate-600">
                  Total <b className="text-slate-900">{b.totalDays}</b> · Terpakai <b className="text-slate-900">{b.usedDays}</b> · Sisa <b className="text-blue-700">{b.remainingDays} hari</b>
                </span>
              </div>
            )
          })}
        </div>
      )}

      {/* FORM — hanya karyawan */}
      {!admin && me && (
        <form onSubmit={submit} className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-sm">
          <h3 className="font-disp font-semibold text-[14px] text-slate-900">Ajukan Izin / Cuti</h3>
          <div className="form-grid">
            <div className="space-y-1.5">
              <Label>Jenis</Label>
              <Select value={form.type} onValueChange={v => setForm({ ...form, type: v })}>
                <SelectTrigger className="w-full h-10 text-[13px]"><SelectValue placeholder="Pilih" /></SelectTrigger>
                <SelectContent>
                {TYPES.map(([k, label]) => <SelectItem key={k} value={k}>{label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Durasi</Label>
              <div className="text-[13px] text-slate-500 h-10 flex items-center">
                {days > 0 ? `${days} hari` : '—'}
                {form.type === 'cuti' && myBalance && days > 0 && (
                  <span className={days > myBalance.remainingDays ? 'text-red-600 font-semibold ml-2' : 'text-blue-600 ml-2'}>
                    (sisa saldo: {myBalance.remainingDays} hari{days > myBalance.remainingDays ? ' — tidak cukup' : ''})
                  </span>
                )}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Mulai</Label>
              <Input type="date" value={form.startDate} onChange={e => setForm({ ...form, startDate: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>Selesai</Label>
              <Input type="date" value={form.endDate} onChange={e => setForm({ ...form, endDate: e.target.value })} min={form.startDate} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Alasan</Label>
            <Input value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })} placeholder="cth. acara keluarga / kontrol dokter" />
          </div>
          <Button type="submit" className="gap-2 bg-blue-600 hover:bg-blue-700 text-white"><Icon as={Send} size="sm" /> Kirim ajuan</Button>
        </form>
      )}

      {/* RIWAYAT PEMAKAIAN CUTI */}
      {cutiUsage.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h3 className="font-disp font-semibold text-[14px] mb-3 text-slate-900">Riwayat Pemakaian Cuti Tahunan {year}</h3>
          {cutiUsage.map(l => (
            <div key={l.id} className="flex flex-wrap items-center gap-2.5 py-2 border-b border-slate-100 last:border-0 text-[13px]">
              {admin && <b className="text-slate-900">{empName(l.employeeId)}</b>}
              <span className="text-slate-600">{fmtDate(l.startDate)}{l.endDate !== l.startDate ? ` → ${fmtDate(l.endDate)}` : ''}</span>
              <span className="ml-auto font-semibold text-slate-900">{l.days} hari</span>
            </div>
          ))}
        </div>
      )}

      {/* RIWAYAT */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
        <h3 className="font-disp font-semibold text-[14px] mb-3 text-slate-900">{admin ? 'Semua Ajuan Karyawan' : 'Riwayat Ajuan Saya'}</h3>
        {myLeaves.length === 0 && <p className="text-slate-500 text-[13px]">Belum ada ajuan.</p>}
        {myLeaves.map(l => (
          <div key={l.id} className="py-3 border-b border-slate-100 last:border-0">
            <div className="flex flex-wrap items-center gap-2.5 text-[13px]">
              <span className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 grid place-items-center shrink-0"><Icon as={FileText} size="sm" /></span>
              <div className="min-w-0">
                {admin && <b className="block text-slate-900">{empName(l.employeeId)}</b>}
                <span className="text-slate-600">{typeLabel(l.type)} · {fmtDate(l.startDate)}{l.endDate !== l.startDate ? ` → ${fmtDate(l.endDate)}` : ''} · {l.days} hari</span>
              </div>
              <div className="ml-auto flex items-center gap-2">
                <StatusBadge status={l.status} />
                {admin && l.status === 'menunggu' && (
                  <span className="flex gap-1.5">
                    <Button size="sm" variant="outline" className="h-7 rounded-lg text-[11px] gap-1 text-emerald-700 hover:bg-emerald-50" onClick={() => decide(l.id, 'disetujui')}><Icon as={CheckCircle2} size="sm" /> Setujui</Button>
                    <Button size="sm" variant="outline" className="h-7 rounded-lg text-[11px] gap-1 text-red-600 hover:bg-red-50" onClick={() => decide(l.id, 'ditolak')}><Icon as={XCircle} size="sm" /> Tolak</Button>
                  </span>
                )}
              </div>
              {l.reason && <p className="w-full text-[12px] text-slate-500 pl-[48px]">"{l.reason}"</p>}
            </div>
          </div>
        ))}
      </div>

      {/* PUSAT DOWNLOAD MILIK SENDIRI: absen/izin/klaim/slip/opname cabang */}
      {!admin && me && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <h3 className="font-disp font-semibold text-[14px] mb-3 text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Icon as={Archive} size="md" className="text-blue-600" /> Download Arsip Saya
          </h3>
          <PusatDownloadRetensi db={db} peran="karyawan" employeeId={me.id} branchId={me.branchId || null} />
        </div>
      )}
    </div>
  )
}
