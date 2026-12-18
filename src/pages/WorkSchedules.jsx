// Jadwal / Shift — beberapa shift (nama, jam mulai/selesai, hari kerja),
// penugasan shift per karyawan per minggu, dan kalender jadwal mingguan.
// Data: localStorage tk_schedules {shifts, assignments} (src/lib/hr.js).
// Absensi membandingkan keterlambatan terhadap shift karyawan ini
// (lihat AbsensiPanel: shiftForEmployeeOn), bukan jam global.
import { useState } from 'react'
import { loadDB } from '../lib/store.js'
import {
  loadSchedules, saveSchedules, DAYS_OF_WEEK, mondayOf, addDaysStr, todayStr, fmtDate, newId,
} from '../lib/hr.js'
import { Card } from './Dashboard.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { CalendarDays, Clock, Trash2, ChevronLeft, ChevronRight } from 'lucide-react'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import { Label } from '@/components/ui/label.jsx'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table.jsx'

const EMPTY_SHIFT = { name: '', start: '08:00', end: '17:00', days: [0, 1, 2, 3, 4] }

export default function WorkSchedules() {
  const db = loadDB()
  const [data, setData] = useState(loadSchedules)
  const [shiftForm, setShiftForm] = useState(EMPTY_SHIFT)
  const [asg, setAsg] = useState({ employeeId: '', shiftId: '', weekStart: mondayOf(todayStr()) })
  const [weekStart, setWeekStart] = useState(mondayOf(todayStr()))
  const [msg, setMsg] = useState('')

  const persist = next => { saveSchedules(next); setData(next) }
  const flash = t => { setMsg(t); setTimeout(() => setMsg(''), 5000) }
  const empName = id => db.employees.find(e => e.id === id)?.name || db.deletedEmployees?.find(e => String(e.id) === String(id))?.name || '?'
  const shiftOf = id => data.shifts.find(s => s.id === id)
  const activeEmps = db.employees.filter(e => e.active !== false)
  const weekDays = Array.from({ length: 7 }, (_, i) => addDaysStr(weekStart, i))

  const addShift = e => {
    e.preventDefault()
    if (!shiftForm.name.trim()) { flash('Nama shift wajib diisi.'); return }
    if (!shiftForm.start || !shiftForm.end || shiftForm.end <= shiftForm.start) { flash('Jam selesai harus setelah jam mulai.'); return }
    if (shiftForm.days.length === 0) { flash('Pilih minimal satu hari kerja.'); return }
    const shift = { id: newId('sh_'), name: shiftForm.name.trim(), start: shiftForm.start, end: shiftForm.end, days: [...shiftForm.days].sort() }
    persist({ ...data, shifts: [...data.shifts, shift] })
    setShiftForm(EMPTY_SHIFT)
    flash(`Shift "${shift.name}" dibuat.`)
  }
  const delShift = s => {
    if (data.assignments.some(a => a.shiftId === s.id)) { flash(`Shift "${s.name}" masih dipakai penugasan. Hapus penugasannya dulu.`); return }
    persist({ ...data, shifts: data.shifts.filter(x => x.id !== s.id) })
    flash(`Shift "${s.name}" dihapus.`)
  }
  const toggleDay = d => {
    setShiftForm(f => ({ ...f, days: f.days.includes(d) ? f.days.filter(x => x !== d) : [...f.days, d] }))
  }

  const assign = e => {
    e.preventDefault()
    if (!asg.employeeId || !asg.shiftId || !asg.weekStart) { flash('Pilih karyawan, shift, dan minggu penugasan.'); return }
    const week = mondayOf(asg.weekStart)
    const rec = { id: newId('asg_'), employeeId: asg.employeeId, shiftId: asg.shiftId, weekStart: week }
    const next = {
      ...data,
      assignments: [
        ...data.assignments.filter(a => !(a.employeeId === rec.employeeId && a.weekStart === week)),
        rec,
      ],
    }
    persist(next)
    setWeekStart(week)
    flash(`${empName(rec.employeeId)} dijadwalkan shift ${shiftOf(rec.shiftId)?.name} untuk minggu ${fmtDate(week)}.`)
  }
  const unassign = a => {
    persist({ ...data, assignments: data.assignments.filter(x => x.id !== a.id) })
    flash(`Penugasan ${empName(a.employeeId)} minggu ${fmtDate(a.weekStart)} dihapus.`)
  }

  const weekAssignments = data.assignments.filter(a => a.weekStart === weekStart)

  return (
    <div className="p-4 md:p-7 max-w-6xl mx-auto">
      <div className="flex items-center gap-2.5 mb-5">
        <Icon as={CalendarDays} size="lg" className="text-hero" />
        <h1 className="font-disp text-lg md:text-xl font-semibold">Jadwal Kerja / Shift</h1>
      </div>
      {msg && <div className="card p-3.5 mb-4 text-[13px] font-semibold">{msg}</div>}

      <Card title="Buat shift">
        <form onSubmit={addShift} className="form-grid">
          <Input label="Nama shift" value={shiftForm.name} onChange={e => setShiftForm({ ...shiftForm, name: e.target.value })} placeholder="cth. Pagi / Sore / Malam" required />
          <Input label="Jam mulai" type="time" value={shiftForm.start} onChange={e => setShiftForm({ ...shiftForm, start: e.target.value })} required />
          <Input label="Jam selesai" type="time" value={shiftForm.end} onChange={e => setShiftForm({ ...shiftForm, end: e.target.value })} required />
          <div className="space-y-1.5">
            <Label>Hari kerja</Label>
            <div className="flex flex-wrap gap-1.5">
              {DAYS_OF_WEEK.map((d, i) => (
                <Button key={d} type="button" variant={shiftForm.days.includes(i) ? 'default' : 'outline'} size="sm" onClick={() => toggleDay(i)}
                  className="h-7 px-2.5 rounded-full text-[11px]">
                  {d.slice(0, 3)}
                </Button>
              ))}
            </div>
          </div>
          <Button size="sm" type="submit">Simpan shift</Button>
        </form>
      </Card>

      <div className="card p-5 mt-4">
        <h3 className="font-disp font-semibold text-[14px] mb-3">Daftar shift</h3>
        {data.shifts.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada shift. Buat shift pertama di atas.</p>}
        {data.shifts.map(s => (
          <div key={s.id} className="flex flex-wrap items-center gap-3 py-2.5 border-b border-line last:border-0">
            <div>
              <b className="text-[14px]">{s.name}</b>
              <div className="text-[12px] text-muted-foreground flex items-center gap-1">
                <Icon as={Clock} size="sm" /> {s.start} – {s.end} · {s.days.map(d => DAYS_OF_WEEK[d].slice(0, 3)).join(', ')}
              </div>
            </div>
            <Button size="sm" variant="outline" className="ml-auto rounded-full text-[11px] h-7 gap-1 text-red-600" onClick={() => delShift(s)}>
              <Icon as={Trash2} size="sm" /> Hapus
            </Button>
          </div>
        ))}
      </div>

      <Card title="Tetapkan shift per karyawan (per minggu)">
        <form onSubmit={assign} className="form-grid">
          <div className="space-y-1.5">
            <Label>Karyawan</Label>
            <Select value={asg.employeeId} onValueChange={v => setAsg({ ...asg, employeeId: v })}>
              <SelectTrigger className="w-44"><SelectValue placeholder="Pilih karyawan" /></SelectTrigger>
              <SelectContent>{activeEmps.map(e => <SelectItem key={e.id} value={e.id}>{e.name} ({e.role})</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Shift</Label>
            <Select value={asg.shiftId} onValueChange={v => setAsg({ ...asg, shiftId: v })}>
              <SelectTrigger className="w-44"><SelectValue placeholder="Pilih shift" /></SelectTrigger>
              <SelectContent>{data.shifts.map(s => <SelectItem key={s.id} value={s.id}>{s.name} ({s.start}–{s.end})</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <Input label="Minggu (tanggal apa pun di minggu itu)" type="date" value={asg.weekStart} onChange={e => setAsg({ ...asg, weekStart: e.target.value })} />
          <Button size="sm" type="submit">Tetapkan</Button>
        </form>
        <p className="text-[11px] text-muted-foreground mt-2">Satu karyawan satu shift per minggu. Menetapkan lagi untuk minggu yang sama mengganti shift sebelumnya.</p>
      </Card>

      <div className="card p-5 mt-4">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <h3 className="font-disp font-semibold text-[14px]">Kalender jadwal</h3>
          <div className="ml-auto flex items-center gap-1.5">
            <Button size="sm" variant="outline" className="h-8 w-8 p-0" onClick={() => setWeekStart(addDaysStr(weekStart, -7))}><Icon as={ChevronLeft} size="sm" /></Button>
            <span className="text-[12px] font-semibold px-1">{fmtDate(weekStart)} – {fmtDate(addDaysStr(weekStart, 6))}</span>
            <Button size="sm" variant="outline" className="h-8 w-8 p-0" onClick={() => setWeekStart(addDaysStr(weekStart, 7))}><Icon as={ChevronRight} size="sm" /></Button>
            <Button size="sm" variant="outline" className="h-8" onClick={() => setWeekStart(mondayOf(todayStr()))}>Minggu ini</Button>
          </div>
        </div>
        {activeEmps.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada karyawan aktif.</p>}
        {activeEmps.length > 0 && (
          <div className="overflow-x-auto">
            <Table className="w-full text-[12px] min-w-[640px]">
              <TableHeader>
                <TableRow className="text-left text-muted-foreground border-b border-line">
                  <TableHead className="py-2 pr-2 font-semibold">Karyawan</TableHead>
                  {weekDays.map((d, i) => (
                    <TableHead key={d} className="py-2 px-1.5 font-semibold text-center">
                      {DAYS_OF_WEEK[i].slice(0, 3)}<br /><span className="font-normal">{new Date(d + 'T00:00:00').getDate()}</span>
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {activeEmps.map(emp => (
                  <TableRow key={emp.id} className="border-b border-line last:border-0">
                    <TableCell className="py-2 pr-2 font-semibold whitespace-nowrap">{emp.name}</TableCell>
                    {weekDays.map(d => {
                      const asgRec = weekAssignments.find(a => a.employeeId === emp.id)
                      const shift = asgRec ? shiftOf(asgRec.shiftId) : null
                      const dow = (new Date(d + 'T00:00:00').getDay() + 6) % 7
                      const works = shift && shift.days.includes(dow)
                      return (
                        <TableCell key={d} className="py-2 px-1.5 text-center">
                          {works
                            ? <span className="inline-block bg-ocean-soft text-ocean-ink rounded-lg px-2 py-1 font-semibold whitespace-nowrap">{shift.name}<br /><span className="font-normal text-[11px]">{shift.start}–{shift.end}</span></span>
                            : <span className="text-muted-foreground">—</span>}
                        </TableCell>
                      )
                    })}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {weekAssignments.length > 0 && (
          <div className="mt-3">
            {weekAssignments.map(a => (
              <div key={a.id} className="flex items-center gap-2 py-1 text-[12px]">
                <Badge variant="outline">{empName(a.employeeId)} · {shiftOf(a.shiftId)?.name || '?'}</Badge>
                <span className="text-muted-foreground">minggu {fmtDate(a.weekStart)}</span>
                <Button size="sm" variant="outline" className="ml-auto rounded-full text-[11px] h-7" onClick={() => unassign(a)}>Hapus penugasan</Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
