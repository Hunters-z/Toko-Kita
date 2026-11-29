import { useState } from 'react'
import { Card } from './Dashboard.jsx'
import { Button } from '../components/ui/button.jsx'
import { Badge } from '../components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { EXTRA_MODULE_KEYS, loadList, addItem, updateItem, removeItem } from '../lib/extraModules.js'
import { rp } from '../lib/store.js'
import { Input as ShadInput } from '@/components/ui/input.jsx'

const KEY = EXTRA_MODULE_KEYS.fleet

export default function Fleet() {
  const [vehicles, setVehicles] = useState(() => loadList(KEY))
  const [form, setForm] = useState({ plate: '', type: '', year: '', km: '', nextService: '', monthlyCost: '' })

  const refresh = () => setVehicles(loadList(KEY))

  const tambah = e => {
    e.preventDefault()
    if (!form.plate.trim()) return
    addItem(KEY, {
      ...form,
      plate: form.plate.trim().toUpperCase(),
      year: Number(form.year) || null,
      km: Number(form.km) || 0,
      monthlyCost: Number(form.monthlyCost) || 0,
    }, 'flt')
    setForm({ plate: '', type: '', year: '', km: '', nextService: '', monthlyCost: '' })
    refresh()
  }

  const ubahServis = (id, nextService) => { updateItem(KEY, id, { nextService }); refresh() }
  const ubahKm = (id, km) => { updateItem(KEY, id, { km: Number(km) || 0 }); refresh() }

  const hapus = id => {
    if (!window.confirm('Hapus kendaraan ini dari armada?')) return
    removeItem(KEY, id)
    refresh()
  }

  const totalBiaya = vehicles.reduce((s, v) => s + (Number(v.monthlyCost) || 0), 0)

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <h1 className="font-disp text-lg md:text-xl font-extrabold">Armada (Fleet)</h1>
      <p className="text-muted-foreground text-[13px] mt-1 mb-6">Daftar kendaraan operasional: plat, jenis, jadwal servis, dan biaya operasional. Data tersimpan lokal di browser ini.</p>

      <div className="bg-white border border-line rounded-2xl p-4 mb-4">
        <div className="text-[11px] text-muted-foreground font-semibold">Total biaya operasional / bulan</div>
        <div className="text-[20px] font-extrabold mt-1">{rp(totalBiaya)}</div>
        <div className="text-[11px] text-muted-foreground">{vehicles.length} kendaraan terdaftar</div>
      </div>

      <Card title="Tambah kendaraan">
        <form onSubmit={tambah} className="flex flex-wrap gap-2.5 items-end">
          <Input label="Plat nomor" value={form.plate} onChange={e => setForm({ ...form, plate: e.target.value })} required />
          <Input label="Jenis kendaraan" value={form.type} onChange={e => setForm({ ...form, type: e.target.value })} />
          <Input label="Tahun" type="number" value={form.year} onChange={e => setForm({ ...form, year: e.target.value })} />
          <Input label="Kilometer" type="number" min="0" value={form.km} onChange={e => setForm({ ...form, km: e.target.value })} />
          <Input label="Servis berikutnya" type="date" value={form.nextService} onChange={e => setForm({ ...form, nextService: e.target.value })} />
          <Input label="Biaya operasional / bln (Rp)" type="number" min="0" value={form.monthlyCost} onChange={e => setForm({ ...form, monthlyCost: e.target.value })} />
          <Button size="sm" type="submit">Simpan</Button>
        </form>
      </Card>

      <div className="grid md:grid-cols-2 gap-3.5 mt-4">
        {vehicles.length === 0 && (
          <div className="bg-white border border-line rounded-2xl p-6 text-center text-muted-foreground text-[13px] md:col-span-2">
            Belum ada kendaraan. Tambah kendaraan pertama di atas.
          </div>
        )}
        {vehicles.map(v => (
          <div key={v.id} className="bg-white border border-line rounded-2xl p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <b className="text-[15px] font-mono">{v.plate}</b>
                <span className="text-muted-foreground text-[12.5px] block">{v.type || '—'}{v.year ? ` · ${v.year}` : ''}</span>
              </div>
              <Badge>Servis: {v.nextService || '—'}</Badge>
            </div>
            <div className="text-[12.5px] mt-2">Biaya operasional: {rp(v.monthlyCost || 0)} / bulan</div>
            <div className="flex flex-wrap gap-2.5 items-end mt-3">
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-medium">Kilometer</span>
                <ShadInput className="h-9 text-[13px] w-28" type="number" min="0" value={v.km || ''} onChange={e => ubahKm(v.id, e.target.value)} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-medium">Servis berikutnya</span>
                <ShadInput className="h-9 text-[13px] w-36" type="date" value={v.nextService || ''} onChange={e => ubahServis(v.id, e.target.value)} />
              </label>
              <Button size="sm" variant="destructive" onClick={() => hapus(v.id)}>Hapus</Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
