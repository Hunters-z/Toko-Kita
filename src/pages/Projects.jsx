import { useState } from 'react'
import { Card } from './Dashboard.jsx'
import { Button } from '../components/ui/button.jsx'
import { Badge } from '../components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { EXTRA_MODULE_KEYS, loadList, addItem, updateItem, removeItem } from '../lib/extraModules.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import { Input as ShadInput } from '@/components/ui/input.jsx'

const KEY = EXTRA_MODULE_KEYS.projects
const STATUS = ['Baru', 'Berjalan', 'Selesai', 'Ditunda']
const STATUS_TUGAS = ['Belum', 'Dikerjakan', 'Selesai']

export default function Projects() {
  const [projects, setProjects] = useState(() => loadList(KEY))
  const [form, setForm] = useState({ name: '', owner: '', deadline: '', status: 'Baru', description: '' })
  const [taskForm, setTaskForm] = useState({})

  const refresh = () => setProjects(loadList(KEY))

  const tambah = e => {
    e.preventDefault()
    if (!form.name.trim()) return
    addItem(KEY, { ...form, name: form.name.trim(), tasks: [] }, 'prj')
    setForm({ name: '', owner: '', deadline: '', status: 'Baru', description: '' })
    refresh()
  }

  const tambahTugas = (projectId, e) => {
    e.preventDefault()
    const t = taskForm[projectId] || {}
    if (!t.title?.trim()) return
    const p = projects.find(x => x.id === projectId)
    if (!p) return
    updateItem(KEY, projectId, { tasks: [...(p.tasks || []), { id: 'tsk' + Date.now(), title: t.title.trim(), status: 'Belum' }] })
    setTaskForm(f => ({ ...f, [projectId]: { title: '' } }))
    refresh()
  }

  const ubahStatusTugas = (projectId, taskId, status) => {
    const p = projects.find(x => x.id === projectId)
    if (!p) return
    updateItem(KEY, projectId, { tasks: (p.tasks || []).map(t => t.id === taskId ? { ...t, status } : t) })
    refresh()
  }

  const hapusTugas = (projectId, taskId) => {
    const p = projects.find(x => x.id === projectId)
    if (!p) return
    updateItem(KEY, projectId, { tasks: (p.tasks || []).filter(t => t.id !== taskId) })
    refresh()
  }

  const hapusProyek = id => {
    if (!window.confirm('Hapus proyek beserta semua tugasnya?')) return
    removeItem(KEY, id)
    refresh()
  }

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <h1 className="font-disp text-lg md:text-xl font-extrabold">Proyek</h1>
      <p className="text-muted-foreground text-[13px] mt-1 mb-6">Kelola proyek beserta tugas dan penanggung jawabnya. Data tersimpan lokal di browser ini.</p>

      <Card title="Tambah proyek">
        <form onSubmit={tambah} className="flex flex-wrap gap-2.5 items-end">
          <Input label="Nama proyek" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
          <Input label="Penanggung jawab" value={form.owner} onChange={e => setForm({ ...form, owner: e.target.value })} />
          <Input label="Tenggat" type="date" value={form.deadline} onChange={e => setForm({ ...form, deadline: e.target.value })} />
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-medium">Status</span>
            <Select value={form.status} onValueChange={v => setForm({ ...form, status: v })}>
              <SelectTrigger className="h-9 text-[13px]"><SelectValue placeholder="Pilih" /></SelectTrigger>
              <SelectContent>
              {STATUS.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
          </label>
          <Input label="Deskripsi" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
          <Button size="sm" type="submit">Simpan proyek</Button>
        </form>
      </Card>

      <div className="space-y-3.5 mt-4">
        {projects.length === 0 && (
          <div className="bg-white border border-line rounded-2xl p-6 text-center text-muted-foreground text-[13px]">
            Belum ada proyek. Tambah proyek pertama di atas.
          </div>
        )}
        {projects.map(p => {
          const done = (p.tasks || []).filter(t => t.status === 'Selesai').length
          return (
            <div key={p.id} className="bg-white border border-line rounded-2xl p-5">
              <div className="flex flex-wrap gap-2 items-center justify-between">
                <div>
                  <b className="text-[14px]">{p.name}</b>
                  <span className="text-muted-foreground text-[12.5px] block">{p.owner ? `Penanggung jawab: ${p.owner}` : 'Penanggung jawab: —'} · Tenggat: {p.deadline || '—'}</span>
                  {p.description && <span className="text-[12.5px] block mt-0.5">{p.description}</span>}
                </div>
                <div className="flex gap-2 items-center">
                  <Badge>{p.status}</Badge>
                  <span className="text-[12px] text-muted-foreground">{done}/{(p.tasks || []).length} tugas selesai</span>
                  <Button size="sm" variant="destructive" onClick={() => hapusProyek(p.id)}>Hapus</Button>
                </div>
              </div>
              <form onSubmit={e => tambahTugas(p.id, e)} className="flex gap-2 mt-3">
                <ShadInput className="h-9 text-[13px] flex-1" placeholder="Tulis tugas baru…" value={(taskForm[p.id] || {}).title || ''} onChange={e => setTaskForm(f => ({ ...f, [p.id]: { title: e.target.value } }))} />
                <Button size="sm" type="submit">Tambah tugas</Button>
              </form>
              <div className="mt-2 space-y-1.5">
                {(p.tasks || []).length === 0 && <div className="text-muted-foreground text-[12.5px]">Belum ada tugas.</div>}
                {(p.tasks || []).map(t => (
                  <div key={t.id} className="flex flex-wrap gap-2 items-center justify-between bg-slate-50 rounded-xl px-3 py-2">
                    <span className="text-[13px]">{t.title}</span>
                    <span className="flex gap-2 items-center">
                      <Select value={t.status} onValueChange={v => ubahStatusTugas(p.id, t.id, v)}>
                        <SelectTrigger className="h-8 text-[12.5px]"><SelectValue placeholder="Pilih" /></SelectTrigger>
                        <SelectContent>
                        {STATUS_TUGAS.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <Button size="sm" variant="outline" onClick={() => hapusTugas(p.id, t.id)}>Hapus</Button>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
