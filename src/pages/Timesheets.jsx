import { useState } from 'react'
import { Card } from './Dashboard.jsx'
import { Button } from '../components/ui/button.jsx'
import { Input } from './Inventory.jsx'
import { EXTRA_MODULE_KEYS, loadList, addItem, removeItem } from '../lib/extraModules.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'

const KEY = EXTRA_MODULE_KEYS.timesheets
const PKEY = EXTRA_MODULE_KEYS.projects

export default function Timesheets() {
  const [entries, setEntries] = useState(() => loadList(KEY))
  const [projects] = useState(() => loadList(PKEY))
  const [form, setForm] = useState({ projectId: '', task: '', date: new Date().toISOString().slice(0, 10), hours: '', note: '' })

  const refresh = () => setEntries(loadList(KEY))

  const tambah = e => {
    e.preventDefault()
    if (!form.projectId || !form.hours) return
    const p = projects.find(x => x.id === form.projectId)
    addItem(KEY, {
      projectId: form.projectId,
      projectName: p?.name || '',
      task: form.task.trim(),
      date: form.date,
      hours: Number(form.hours),
      note: form.note.trim(),
    }, 'ts')
    setForm({ projectId: '', task: '', date: new Date().toISOString().slice(0, 10), hours: '', note: '' })
    refresh()
  }

  const hapus = id => {
    if (!window.confirm('Hapus catatan jam kerja ini?')) return
    removeItem(KEY, id)
    refresh()
  }

  const totalJam = entries.reduce((s, e) => s + (Number(e.hours) || 0), 0)
  const perProyek = entries.reduce((acc, e) => {
    acc[e.projectName || 'Tanpa proyek'] = (acc[e.projectName || 'Tanpa proyek'] || 0) + (Number(e.hours) || 0)
    return acc
  }, {})

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <h1 className="font-disp text-lg md:text-xl font-extrabold">Timesheet</h1>
      <p className="text-muted-foreground text-[13px] mt-1 mb-6">Catat jam kerja per proyek dan tugas. Data tersimpan lokal di browser ini.</p>

      <div className="grid md:grid-cols-3 gap-3.5 mb-4">
        <div className="bg-white border border-line rounded-2xl p-4">
          <div className="text-[11px] text-muted-foreground font-semibold">Total jam tercatat</div>
          <div className="text-[20px] font-extrabold mt-1">{totalJam.toLocaleString('id-ID')} jam</div>
          <div className="text-[11px] text-muted-foreground">{entries.length} catatan</div>
        </div>
        {Object.entries(perProyek).slice(0, 2).map(([nama, jam]) => (
          <div key={nama} className="bg-white border border-line rounded-2xl p-4">
            <div className="text-[11px] text-muted-foreground font-semibold truncate">{nama}</div>
            <div className="text-[20px] font-extrabold mt-1">{jam.toLocaleString('id-ID')} jam</div>
            <div className="text-[11px] text-muted-foreground">akumulasi jam proyek</div>
          </div>
        ))}
      </div>

      <Card title="Catat jam kerja">
        <form onSubmit={tambah} className="flex flex-wrap gap-2.5 items-end">
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-medium">Proyek</span>
            <Select value={(form.projectId) || '__all__'} required onValueChange={v => setForm({ ...form, projectId: (v === '__all__' ? '' : v) })}>
              <SelectTrigger className="h-9 text-[13px]"><SelectValue placeholder="Pilih proyek…" /></SelectTrigger>
              <SelectContent>
              <SelectItem value="__all__">Pilih proyek…</SelectItem>
                {projects.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </label>
          <Input label="Tugas" value={form.task} onChange={e => setForm({ ...form, task: e.target.value })} />
          <Input label="Tanggal" type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} required />
          <Input label="Jam" type="number" min="0" step="0.5" value={form.hours} onChange={e => setForm({ ...form, hours: e.target.value })} required />
          <Input label="Keterangan" value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} />
          <Button size="sm" type="submit">Simpan</Button>
        </form>
        {projects.length === 0 && (
          <p className="text-[12.5px] text-amber-700 mt-2">Belum ada proyek. Buat dulu di halaman Proyek agar bisa dipilih di sini.</p>
        )}
      </Card>

      <div className="mt-4 space-y-2">
        {entries.length === 0 && (
          <div className="bg-white border border-line rounded-2xl p-6 text-center text-muted-foreground text-[13px]">
            Belum ada catatan jam kerja. Catat jam pertama di atas.
          </div>
        )}
        {entries.map(en => (
          <div key={en.id} className="bg-white border border-line rounded-2xl p-4 flex flex-wrap gap-3 items-center justify-between">
            <div>
              <b className="text-[13.5px]">{en.projectName}</b>
              <span className="text-muted-foreground text-[12.5px] block">{en.task || '—'} · {en.date} · {en.note || ''}</span>
            </div>
            <div className="flex gap-2 items-center">
              <b className="text-[14px]">{Number(en.hours).toLocaleString('id-ID')} jam</b>
              <Button size="sm" variant="destructive" onClick={() => hapus(en.id)}>Hapus</Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
