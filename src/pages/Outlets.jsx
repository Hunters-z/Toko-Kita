import { useState } from 'react'
import { loadDB, saveDB } from '../lib/store.js'
import { Card } from './Dashboard.jsx'
import { Button } from '../components/ui/button.jsx'
import { Badge } from '../components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { EXTRA_MODULE_KEYS, loadList, addItem, removeItem } from '../lib/extraModules.js'
import { CURRENCIES, getRates, setRates, formatMoney } from '../lib/currency.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'

const KEY = EXTRA_MODULE_KEYS.outlets

export default function Outlets() {
  const [db, setDb] = useState(loadDB())
  const [outlets, setOutlets] = useState(() => loadList(KEY))
  const [form, setForm] = useState({ name: '', address: '', phone: '', currency: 'IDR', warehouse: '' })
  const [rates, setRatesState] = useState(() => getRates())
  const [editRates, setEditRates] = useState(false)

  const activeId = db.settings?.activeOutletId || null
  const active = outlets.find(o => o.id === activeId) || null

  const tambah = e => {
    e.preventDefault()
    if (!form.name.trim()) return
    const next = addItem(KEY, { ...form, name: form.name.trim() }, 'out')
    setOutlets(loadList(KEY))
    setForm({ name: '', address: '', phone: '', currency: 'IDR', warehouse: '' })
    if (!activeId) pilihAktif(next.id)
  }

  const pilihAktif = id => {
    // Re-base ke DB segar (pola POS/Invoices): db state bisa basi —
    // menyimpan snapshot mount-time akan menimpa perubahan modul lain.
    const fresh = loadDB()
    const next = { ...fresh, settings: { ...fresh.settings, activeOutletId: id } }
    saveDB(next)
    setDb(next)
  }

  const hapus = id => {
    if (!window.confirm('Hapus outlet ini?')) return
    removeItem(KEY, id)
    setOutlets(loadList(KEY))
    if (activeId === id) pilihAktif(null)
  }

  const simpanKurs = e => {
    e.preventDefault()
    setRatesState(setRates(rates))
    setEditRates(false)
  }

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <h1 className="font-disp text-lg md:text-xl font-extrabold">Outlet & Mata Uang</h1>
      <p className="text-muted-foreground text-[13px] mt-1 mb-6">
        Kelola cabang/outlet toko dan mata uang yang dipakai. Semua data tersimpan lokal di browser ini —
        outlet aktif hanya berlaku di perangkat ini, bukan sinkronisasi antar perangkat atau server.
      </p>

      {active ? (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 mb-4">
          <span className="text-[12px] font-semibold text-emerald-700">OUTLET AKTIF</span>
          <b className="block text-[15px] mt-0.5">{active.name}</b>
          <span className="text-muted-foreground text-[12.5px]">{active.address || '—'} · {active.phone || '—'} · Gudang: {active.warehouse || '—'} · Mata uang: {active.currency}</span>
        </div>
      ) : (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 mb-4 text-[13px]">
          Belum ada outlet aktif. Tambah outlet lalu pilih sebagai aktif.
        </div>
      )}

      <Card title="Tambah outlet">
        <form onSubmit={tambah} className="flex flex-wrap gap-2.5 items-end">
          <Input label="Nama outlet" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
          <Input label="Alamat" value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} />
          <Input label="Telepon" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
          <Input label="Gudang default" value={form.warehouse} onChange={e => setForm({ ...form, warehouse: e.target.value })} />
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-medium">Mata uang default</span>
            <Select value={form.currency} onValueChange={v => setForm({ ...form, currency: v })}>
              <SelectTrigger className="h-9 text-[13px]"><SelectValue placeholder="Pilih" /></SelectTrigger>
              <SelectContent>
              {CURRENCIES.map(c => <SelectItem key={c.code} value={c.code}>{c.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </label>
          <Button size="sm" type="submit">Simpan outlet</Button>
        </form>
      </Card>

      <div className="grid md:grid-cols-2 gap-3.5 mt-4">
        {outlets.length === 0 && (
          <div className="bg-white border border-line rounded-2xl p-6 text-center text-muted-foreground text-[13px] md:col-span-2">
            Belum ada outlet. Tambah outlet pertama di atas.
          </div>
        )}
        {outlets.map(o => (
          <div key={o.id} className="bg-white border border-line rounded-2xl p-5">
            <div className="flex items-start justify-between gap-2">
              <b className="text-[14px]">{o.name}</b>
              {o.id === activeId && <Badge>Aktif</Badge>}
            </div>
            <div className="text-muted-foreground text-[12.5px] mt-1">{o.address || '—'}</div>
            <div className="text-muted-foreground text-[12.5px]">{o.phone || '—'} · Gudang: {o.warehouse || '—'}</div>
            <div className="text-[12.5px] mt-1">Mata uang: {o.currency} · Contoh: {formatMoney(100000, o.currency)} untuk Rp 100.000</div>
            <div className="flex gap-2 mt-3">
              {o.id !== activeId && <Button size="sm" variant="outline" onClick={() => pilihAktif(o.id)}>Jadikan aktif</Button>}
              <Button size="sm" variant="destructive" onClick={() => hapus(o.id)}>Hapus</Button>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4">
        <Card title="Kurs mata uang (untuk tampilan)">
          <p className="text-[13px] text-muted-foreground mb-3">
            Kurs dipakai untuk menampilkan jumlah Rupiah dalam mata uang lain. Ini <b>bukan kurs pasar real-time</b>.
            Perbarui sendiri sesuai kurs yang berlaku. Semua jumlah di database tetap disimpan dalam Rupiah.
          </p>
          {editRates ? (
            <form onSubmit={simpanKurs} className="flex flex-wrap gap-2.5 items-end">
              {CURRENCIES.filter(c => c.code !== 'IDR').map(c => (
                <Input
                  key={c.code}
                  label={`Rp per 1 ${c.code}`}
                  type="number" min="1"
                  value={rates[c.code] || ''}
                  onChange={e => setRatesState({ ...rates, [c.code]: e.target.value })}
                />
              ))}
              <Button size="sm" type="submit">Simpan kurs</Button>
              <Button size="sm" variant="outline" onClick={() => { setRatesState(getRates()); setEditRates(false) }}>Batal</Button>
            </form>
          ) : (
            <div className="flex flex-wrap gap-2.5 items-center">
              {CURRENCIES.filter(c => c.code !== 'IDR').map(c => (
                <span key={c.code} className="pill bg-ocean-soft text-ocean-ink text-[12.5px]">1 {c.code} = {formatMoney(rates[c.code], 'IDR')}</span>
              ))}
              <Button size="sm" variant="outline" onClick={() => setEditRates(true)}>Ubah kurs</Button>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
