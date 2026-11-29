import { useState } from 'react'
import { Card } from './Dashboard.jsx'
import { Button } from '../components/ui/button.jsx'
import { Badge } from '../components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { EXTRA_MODULE_KEYS, loadList, addItem, updateItem, removeItem } from '../lib/extraModules.js'
import { rp } from '../lib/store.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import { Input as ShadInput } from '@/components/ui/input.jsx'

const KEY = EXTRA_MODULE_KEYS.repairs
const STATUS = ['Diterima', 'Dikerjakan', 'Selesai', 'Dibatalkan']

export default function Repairs() {
  const [items, setItems] = useState(() => loadList(KEY))
  const [form, setForm] = useState({ item: '', complaint: '', customer: '', cost: '' })

  const refresh = () => setItems(loadList(KEY))

  const tambah = e => {
    e.preventDefault()
    if (!form.item.trim() || !form.complaint.trim()) return
    addItem(KEY, { ...form, item: form.item.trim(), complaint: form.complaint.trim(), cost: Number(form.cost) || 0, status: 'Diterima', date: new Date().toISOString().slice(0, 10) }, 'rep')
    setForm({ item: '', complaint: '', customer: '', cost: '' })
    refresh()
  }

  const ubahStatus = (id, status) => { updateItem(KEY, id, { status }); refresh() }
  const ubahBiaya = (id, cost) => { updateItem(KEY, id, { cost: Number(cost) || 0 }); refresh() }

  const hapus = id => {
    if (!window.confirm('Hapus catatan perbaikan ini?')) return
    removeItem(KEY, id)
    refresh()
  }

  const totalBiaya = items
    .filter(i => i.status === 'Selesai')
    .reduce((s, i) => s + (Number(i.cost) || 0), 0)

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <h1 className="font-disp text-lg md:text-xl font-extrabold">Perbaikan (Repairs)</h1>
      <p className="text-muted-foreground text-[13px] mt-1 mb-6">Catat barang masuk perbaikan: keluhan, status pengerjaan, dan biaya. Data tersimpan lokal di browser ini.</p>

      <div className="bg-white border border-line rounded-2xl p-4 mb-4">
        <div className="text-[11px] text-muted-foreground font-semibold">Total biaya perbaikan selesai</div>
        <div className="text-[20px] font-extrabold mt-1">{rp(totalBiaya)}</div>
        <div className="text-[11px] text-muted-foreground">{items.filter(i => i.status === 'Selesai').length} perbaikan selesai dari {items.length} catatan</div>
      </div>

      <Card title="Terima perbaikan baru">
        <form onSubmit={tambah} className="flex flex-wrap gap-2.5 items-end">
          <Input label="Barang" value={form.item} onChange={e => setForm({ ...form, item: e.target.value })} required />
          <Input label="Keluhan" value={form.complaint} onChange={e => setForm({ ...form, complaint: e.target.value })} required />
          <Input label="Pemilik / pelanggan" value={form.customer} onChange={e => setForm({ ...form, customer: e.target.value })} />
          <Input label="Biaya (Rp)" type="number" min="0" value={form.cost} onChange={e => setForm({ ...form, cost: e.target.value })} />
          <Button size="sm" type="submit">Simpan</Button>
        </form>
      </Card>

      <div className="space-y-2 mt-4">
        {items.length === 0 && (
          <div className="bg-white border border-line rounded-2xl p-6 text-center text-muted-foreground text-[13px]">
            Belum ada catatan perbaikan. Terima perbaikan pertama di atas.
          </div>
        )}
        {items.map(it => (
          <div key={it.id} className="bg-white border border-line rounded-2xl p-4 flex flex-wrap gap-3 items-center justify-between">
            <div className="min-w-0">
              <b className="text-[13.5px]">{it.item}</b>
              <span className="text-muted-foreground text-[12.5px] block">{it.complaint} · {it.customer || '—'} · {it.date}</span>
            </div>
            <div className="flex flex-wrap gap-2 items-center">
              <Select value={it.status} onValueChange={v => ubahStatus(it.id, v)}>
                <SelectTrigger className="h-9 text-[13px]"><SelectValue placeholder="Pilih" /></SelectTrigger>
                <SelectContent>
                {STATUS.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
              <label className="flex items-center gap-1 text-[12px]">
                Biaya Rp
                <ShadInput className="h-9 text-[13px] w-28" type="number" min="0" value={it.cost || ''} onChange={e => ubahBiaya(it.id, e.target.value)} />
              </label>
              <b className="text-[13.5px]">{rp(it.cost || 0)}</b>
              <Button size="sm" variant="destructive" onClick={() => hapus(it.id)}>Hapus</Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
