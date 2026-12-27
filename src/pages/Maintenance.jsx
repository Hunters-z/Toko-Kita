import { useState } from 'react'
import { Card } from './Dashboard.jsx'
import { Button } from '../components/ui/button.jsx'
import { Badge } from '../components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { EXTRA_MODULE_KEYS, loadList, addItem, updateItem, removeItem } from '../lib/extraModules.js'
import { Input as ShadInput } from '@/components/ui/input.jsx'

const KEY = EXTRA_MODULE_KEYS.maintenance

export default function Maintenance() {
  const [items, setItems] = useState(() => loadList(KEY))
  const [form, setForm] = useState({ name: '', location: '', intervalDays: '', nextDate: '' })
  const [historyForm, setHistoryForm] = useState({})

  const refresh = () => setItems(loadList(KEY))

  const tambah = e => {
    e.preventDefault()
    if (!form.name.trim()) return
    addItem(KEY, { ...form, name: form.name.trim(), intervalDays: Number(form.intervalDays) || 0, history: [] }, 'mnt')
    setForm({ name: '', location: '', intervalDays: '', nextDate: '' })
    refresh()
  }

  const tambahRiwayat = (id, e) => {
    e.preventDefault()
    const h = historyForm[id] || {}
    if (!h.note?.trim()) return
    const it = items.find(x => x.id === id)
    if (!it) return
    const entry = { id: 'his' + Date.now(), date: h.date || new Date().toISOString().slice(0, 10), note: h.note.trim() }
    let nextDate = it.nextDate
    if (it.intervalDays > 0) {
      const d = new Date(entry.date)
      d.setDate(d.getDate() + it.intervalDays)
      nextDate = d.toISOString().slice(0, 10)
    }
    updateItem(KEY, id, { history: [entry, ...(it.history || [])], nextDate })
    setHistoryForm(f => ({ ...f, [id]: { note: '', date: '' } }))
    refresh()
  }

  const hapus = id => {
    if (!window.confirm('Hapus peralatan beserta riwayat perawatannya?')) return
    removeItem(KEY, id)
    refresh()
  }

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto">
      <h1 className="font-disp text-lg md:text-xl font-semibold">Perawatan (Maintenance)</h1>
      <p className="text-muted-foreground text-[13px] mt-1 mb-6">Daftar peralatan, jadwal perawatan berkala, dan riwayat perawatan. Data tersimpan lokal di browser ini.</p>

      <Card title="Tambah peralatan">
        <form onSubmit={tambah} className="form-grid">
          <Input label="Nama peralatan" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
          <Input label="Lokasi" value={form.location} onChange={e => setForm({ ...form, location: e.target.value })} />
          <Input label="Interval (hari)" type="number" min="0" value={form.intervalDays} onChange={e => setForm({ ...form, intervalDays: e.target.value })} />
          <Input label="Perawatan berikutnya" type="date" value={form.nextDate} onChange={e => setForm({ ...form, nextDate: e.target.value })} />
          <Button size="sm" type="submit">Simpan</Button>
        </form>
      </Card>

      <div className="space-y-3.5 mt-4">
        {items.length === 0 && (
          <div className="bg-white border border-line rounded-xl p-6 text-center text-muted-foreground text-[13px]">
            Belum ada peralatan. Tambah peralatan pertama di atas.
          </div>
        )}
        {items.map(it => (
          <div key={it.id} className="bg-white border border-line rounded-xl p-5">
            <div className="flex flex-wrap gap-2 items-center justify-between">
              <div>
                <b className="text-[14px]">{it.name}</b>
                <span className="text-muted-foreground text-[12px] block">Lokasi: {it.location || '—'} · Interval: {it.intervalDays ? `${it.intervalDays} hari` : '—'}</span>
              </div>
              <div className="flex gap-2 items-center">
                <Badge>Berikutnya: {it.nextDate || '—'}</Badge>
                <Button size="sm" variant="destructive" onClick={() => hapus(it.id)}>Hapus</Button>
              </div>
            </div>
            <form onSubmit={e => tambahRiwayat(it.id, e)} className="flex flex-wrap gap-2 mt-3">
              <ShadInput className="h-9 text-[13px] flex-1 min-w-[180px]" placeholder="Catatan perawatan (misal: ganti oli, bersihkan filter)…" value={(historyForm[it.id] || {}).note || ''} onChange={e => setHistoryForm(f => ({ ...f, [it.id]: { ...(f[it.id] || {}), note: e.target.value } }))} />
              <ShadInput className="h-9 text-[13px] w-36 shrink-0" type="date" value={(historyForm[it.id] || {}).date || ''} onChange={e => setHistoryForm(f => ({ ...f, [it.id]: { ...(f[it.id] || {}), date: e.target.value } }))} />
              <Button size="sm" type="submit">Catat perawatan</Button>
            </form>
            <div className="mt-2 space-y-1">
              {(it.history || []).length === 0 && <div className="text-muted-foreground text-[12px]">Belum ada riwayat perawatan.</div>}
              {(it.history || []).map(h => (
                <div key={h.id} className="text-[12px] bg-slate-50 rounded-xl px-3 py-2">
                  <b>{h.date}</b> — {h.note}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
