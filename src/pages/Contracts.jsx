// Kontrak Karyawan — jenis Tetap/Kontrak/Magang, masa berlaku, gaji pokok +
// tunjangan, status aktif/berakhir, dan peringatan kontrak hampir berakhir.
// Data: localStorage tk_contracts (src/lib/hr.js).
// Kontrak aktif adalah sumber kebenaran gaji di Slip Gaji (lihat hr.js effectivePay).
import { useState } from 'react'
import { loadDB, rp } from '../lib/store.js'
import {
  loadContracts, saveContracts, CONTRACT_TYPES, EXPIRING_SOON_DAYS,
  isContractEnded, contractDaysLeft, expiringContracts, todayStr, fmtDate, newId,
} from '../lib/hr.js'
import { Card } from './Dashboard.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { FileSignature, TriangleAlert, Pencil, Ban } from 'lucide-react'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import { Label } from '@/components/ui/label.jsx'

const EMPTY = { employeeId: '', type: 'Kontrak', startDate: todayStr(), endDate: '', baseSalary: '', allowance: '' }

export default function Contracts() {
  const db = loadDB()
  const [contracts, setContracts] = useState(loadContracts)
  const [form, setForm] = useState(EMPTY)
  const [editId, setEditId] = useState(null)
  const [msg, setMsg] = useState('')

  const persist = next => { saveContracts(next); setContracts(next) }
  const flash = t => { setMsg(t); setTimeout(() => setMsg(''), 5000) }
  const empName = id => db.employees.find(e => e.id === id)?.name || db.deletedEmployees?.find(e => String(e.id) === String(id))?.name || '?'
  const activeEmps = db.employees.filter(e => e.active !== false)
  const expiring = expiringContracts(contracts)

  const submit = e => {
    e.preventDefault()
    if (!form.employeeId) { flash('Pilih karyawan dulu.'); return }
    if (!form.startDate) { flash('Tanggal mulai wajib diisi.'); return }
    if (form.endDate && form.endDate < form.startDate) { flash('Tanggal selesai tidak boleh sebelum tanggal mulai.'); return }
    if (Number(form.baseSalary || 0) < 0 || Number(form.allowance || 0) < 0) { flash('Gaji dan tunjangan tidak boleh negatif.'); return }
    const rec = {
      id: editId || newId('ct_'), employeeId: form.employeeId, type: form.type,
      startDate: form.startDate, endDate: form.endDate || null,
      baseSalary: Number(form.baseSalary || 0), allowance: Number(form.allowance || 0),
      status: 'aktif', createdAt: new Date().toISOString(),
    }
    // Satu karyawan hanya punya satu kontrak aktif: kontrak aktif lama diakhiri.
    let next = contracts.map(c =>
      (c.employeeId === rec.employeeId && c.id !== rec.id && !isContractEnded(c))
        ? { ...c, status: 'berakhir' } : c)
    next = editId ? next.map(c => c.id === editId ? rec : c) : [...next, rec]
    persist(next)
    setForm(EMPTY); setEditId(null)
    flash(`Kontrak ${rec.type} untuk ${empName(rec.employeeId)} tersimpan dan menjadi kontrak aktif.`)
  }

  const mulaiEdit = c => {
    setEditId(c.id)
    setForm({
      employeeId: c.employeeId, type: c.type, startDate: c.startDate,
      endDate: c.endDate || '', baseSalary: c.baseSalary ?? '', allowance: c.allowance ?? '',
    })
  }
  const akhiri = c => {
    persist(contracts.map(x => x.id === c.id ? { ...x, status: 'berakhir' } : x))
    flash(`Kontrak ${empName(c.employeeId)} diakhiri.`)
  }

  const sorted = [...contracts].sort((a, b) => {
    const ae = isContractEnded(a) ? 1 : 0, be = isContractEnded(b) ? 1 : 0
    if (ae !== be) return ae - be
    return (b.startDate || '') < (a.startDate || '') ? -1 : 1
  })

  return (
    <div className="p-4 md:p-7 max-w-6xl mx-auto">
      <div className="flex items-center gap-2.5 mb-5">
        <Icon as={FileSignature} size="lg" className="text-hero" />
        <h1 className="font-disp text-lg md:text-xl font-semibold">Kontrak Karyawan</h1>
      </div>
      {msg && <div className="card p-3.5 mb-4 text-[13px] font-semibold">{msg}</div>}

      {expiring.length > 0 && (
        <div className="card p-4 mb-4 border-2 border-gold bg-gold-soft/40">
          <div className="flex items-center gap-2 font-disp font-semibold text-[14px] text-gold mb-2">
            <Icon as={TriangleAlert} size="md" /> Kontrak hampir berakhir (≤ {EXPIRING_SOON_DAYS} hari)
          </div>
          {expiring.map(c => (
            <div key={c.id} className="text-[13px] py-1 border-b border-line last:border-0">
              <b>{empName(c.employeeId)}</b> — {c.type} berakhir {fmtDate(c.endDate)}
              {' '}({contractDaysLeft(c) === 0 ? 'hari ini' : `sisa ${contractDaysLeft(c)} hari`})
            </div>
          ))}
        </div>
      )}

      <Card title={editId ? 'Ubah kontrak' : 'Buat kontrak baru'}>
        <form onSubmit={submit} className="form-grid">
          <div className="space-y-1.5">
            <Label>Karyawan</Label>
            <Select value={form.employeeId} onValueChange={v => setForm({ ...form, employeeId: v })}>
              <SelectTrigger className="w-44"><SelectValue placeholder="Pilih karyawan" /></SelectTrigger>
              <SelectContent>{activeEmps.map(e => <SelectItem key={e.id} value={e.id}>{e.name} ({e.role})</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Jenis kontrak</Label>
            <Select value={form.type} onValueChange={v => setForm({ ...form, type: v })}>
              <SelectTrigger className="w-36"><SelectValue placeholder="Pilih" /></SelectTrigger>
              <SelectContent>{CONTRACT_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <Input label="Tanggal mulai" type="date" value={form.startDate} onChange={e => setForm({ ...form, startDate: e.target.value })} required />
          <Input label="Tanggal selesai" type="date" value={form.endDate} onChange={e => setForm({ ...form, endDate: e.target.value })} />
          <Input label="Gaji pokok (Rp/bulan)" type="number" value={form.baseSalary} onChange={e => setForm({ ...form, baseSalary: e.target.value })} />
          <Input label="Tunjangan (Rp/bulan)" type="number" value={form.allowance} onChange={e => setForm({ ...form, allowance: e.target.value })} />
          <Button size="sm" type="submit">{editId ? 'Simpan perubahan' : 'Simpan kontrak'}</Button>
          {editId && <Button size="sm" variant="outline" type="button" onClick={() => { setEditId(null); setForm(EMPTY) }}>Batal</Button>}
        </form>
        <p className="text-[11px] text-muted-foreground mt-2">Kosongkan tanggal selesai untuk kontrak Tetap tanpa batas waktu. Kontrak baru otomatis mengakhiri kontrak aktif lama karyawan yang sama. Gaji di Slip Gaji mengikuti kontrak aktif ini.</p>
      </Card>

      <div className="card p-5 mt-4">
        <h3 className="font-disp font-semibold text-[14px] mb-3">Daftar kontrak</h3>
        {sorted.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada kontrak. Buat kontrak pertama lewat formulir di atas.</p>}
        {sorted.map(c => {
          const ended = isContractEnded(c)
          const left = contractDaysLeft(c)
          return (
            <div key={c.id} className="py-3 border-b border-line last:border-0">
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <b className="text-[14px]">{empName(c.employeeId)}</b>
                  <div className="text-[12px] text-muted-foreground">
                    {c.type} · {fmtDate(c.startDate)} → {c.endDate ? fmtDate(c.endDate) : 'tanpa batas waktu'}
                    {' · '}Gaji pokok {rp(c.baseSalary)} + tunjangan {rp(c.allowance)}
                  </div>
                </div>
                <div className="ml-auto flex items-center gap-2 flex-wrap">
                  {ended
                    ? <Badge variant="outline">Berakhir</Badge>
                    : <Badge variant="success">Aktif</Badge>}
                  {!ended && c.endDate && left != null && left <= EXPIRING_SOON_DAYS && (
                    <span className="pill bg-gold-soft text-gold flex items-center gap-1">
                      <Icon as={TriangleAlert} size="sm" strokeWidth={1.5} /> {left === 0 ? 'Berakhir hari ini' : `Sisa ${left} hari`}
                    </span>
                  )}
                  {!ended && (
                    <>
                      <Button size="sm" variant="outline" className="rounded-full text-[11px] h-7 gap-1" onClick={() => mulaiEdit(c)}>
                        <Icon as={Pencil} size="sm" strokeWidth={1.5} /> Ubah
                      </Button>
                      <Button size="sm" variant="destructive" className="rounded-full text-[11px] h-7 gap-1" onClick={() => akhiri(c)}>
                        <Icon as={Ban} size="sm" strokeWidth={1.5} /> Akhiri
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
