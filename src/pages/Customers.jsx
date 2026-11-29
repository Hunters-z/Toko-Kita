import { useState } from 'react'
import { loadDB, saveDB, rp } from '../lib/store.js'
import { logAction } from '../lib/audit.js'
import { Card } from './Dashboard.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { toast } from '../components/ui/use-toast.jsx'
import {
  getPricelists, getLoyaltyPoints, getCustomerOrders, getCustomerPosTxs, getCustomerInvoices,
} from '../lib/crm.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'

export default function Customers() {
  const [db, setDb] = useState(loadDB())
  const [form, setForm] = useState({ name: '', phone: '', note: '' })
  const [selected, setSelected] = useState(null)
  const pricelists = getPricelists()

  const add = e => {
    e.preventDefault()
    if (!form.name.trim()) return
    const pelanggan = { ...form, id: 'c' + Date.now(), pricelistId: pricelists[0]?.id || null }
    const next = { ...db, customers: [...db.customers, pelanggan] }
    saveDB(next); setDb(next); setForm({ name: '', phone: '', note: '' })
    logAction({
      action: 'buat', entity: 'pelanggan', entityId: pelanggan.id,
      detail: `Pelanggan "${pelanggan.name}" ditambah`,
      before: null, after: { name: pelanggan.name, phone: pelanggan.phone || '—', note: pelanggan.note || '—' },
    })
    toast({ title: 'Pelanggan ditambahkan' })
  }

  const setPricelist = (customerId, pricelistId) => {
    const before = db.customers.find(c => c.id === customerId)
    const next = { ...db, customers: db.customers.map(c => c.id === customerId ? { ...c, pricelistId } : c) }
    saveDB(next); setDb(next)
    if (before) {
      logAction({
        action: 'ubah', entity: 'pelanggan', entityId: customerId,
        detail: `Pricelist ${before.name}: ${pricelists.find(p => p.id === before.pricelistId)?.name || '—'} → ${pricelists.find(p => p.id === pricelistId)?.name || '—'}`,
        before: { pelanggan: before.name, pricelist: pricelists.find(p => p.id === before.pricelistId)?.name || '—' },
        after: { pelanggan: before.name, pricelist: pricelists.find(p => p.id === pricelistId)?.name || '—' },
      })
    }
    toast({ title: 'Pricelist pelanggan diperbarui' })
  }

  const sel = selected ? db.customers.find(c => c.id === selected) : null
  const selOrders = sel ? getCustomerOrders(sel.id) : []
  const selPos = sel ? getCustomerPosTxs(sel.id, sel.name) : []
  const selInvoices = sel ? getCustomerInvoices(sel.id, sel.name) : []
  const selTotal = selOrders.reduce((s, o) => s + (o.total || 0), 0) + selPos.reduce((s, t) => s + (t.total || 0), 0)
  const selPoints = sel ? getLoyaltyPoints(sel.id) : 0

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <h1 className="font-disp text-lg md:text-xl font-extrabold mb-6">Pelanggan</h1>
      <Card title="Tambah pelanggan">
        <form onSubmit={add} className="flex flex-wrap gap-2.5 items-end">
          <Input label="Nama" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
          <Input label="Telepon" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
          <Input label="Catatan" value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} />
          <Button size="sm" type="submit">Simpan</Button>
        </form>
      </Card>

      <div className="grid md:grid-cols-3 gap-3.5 mt-4">
        {db.customers.map(c => {
          const pl = pricelists.find(p => p.id === c.pricelistId)
          return (
            <div key={c.id} className="bg-white border border-line rounded-2xl p-5 cursor-pointer hover:border-ocean" onClick={() => setSelected(c.id)}>
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-ocean to-blue-600 text-white grid place-items-center font-bold text-xs shadow-soft">{c.name.slice(0, 2).toUpperCase()}</div>
              <b className="block mt-2.5 text-[14px]">{c.name}</b>
              <div className="text-inksoft text-[12.5px]">{c.phone || '—'}</div>
              {c.note && <div className="text-[11.5px] mt-1.5 pill bg-ocean-soft text-ocean-ink">{c.note}</div>}
              <div className="flex items-center gap-2 mt-2.5 text-[12.5px]">
                <span className="text-inksoft">Pricelist:</span>
                <Select value={c.pricelistId || ''} onValueChange={v => setPricelist(c.id, v)}>
                  <SelectTrigger className="h-8 rounded-lg border border-line bg-white px-2 text-[12.5px]" onClick={e => e.stopPropagation()}><SelectValue placeholder="Pilih" /></SelectTrigger>
                  <SelectContent>
                  {pricelists.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="text-[12.5px] mt-1.5">Poin loyalitas: <b>{getLoyaltyPoints(c.id)}</b></div>
              <div className="text-inksoft text-[12px] mt-1">Klik untuk riwayat pembelian</div>
            </div>
          )
        })}
      </div>

      {sel && (
        <div className="mt-4">
          <Card title={`Riwayat pembelian — ${sel.name}`}>
            <div className="flex flex-wrap gap-4 text-[13px] mb-3">
              <span>Poin loyalitas: <b>{selPoints}</b></span>
              <span>Pricelist: <b>{pricelists.find(p => p.id === sel.pricelistId)?.name || '—'}</b></span>
              <span>Total belanja tercatat: <b>{rp(selTotal)}</b></span>
              <span>SO: <b>{selOrders.length}</b> · Transaksi POS: <b>{selPos.length}</b> · Invoice: <b>{selInvoices.length}</b></span>
            </div>
            {selOrders.length === 0 && selPos.length === 0 && <p className="text-inksoft text-[13px]">Belum ada riwayat pembelian.</p>}
            {selOrders.map(o => (
              <div key={o.id} className="flex items-center gap-3 py-2 border-b border-[#EEF1EB] text-[13px]">
                <Badge variant="outline">SO</Badge>
                <b className="font-disp">{o.number}</b>
                <span className="text-inksoft">{o.date} · {o.status}</span>
                <span className="text-inksoft text-[12px]">{o.lines.map(l => `${l.name} ×${l.qty}`).join(', ')}</span>
                <b className="ml-auto">{rp(o.total)}</b>
              </div>
            ))}
            {selPos.map(t => (
              <div key={t.id} className="flex items-center gap-3 py-2 border-b border-[#EEF1EB] text-[13px]">
                <Badge variant="outline">POS</Badge>
                <span className="text-inksoft">{new Date(t.date).toLocaleDateString('id-ID')}</span>
                <span className="text-inksoft text-[12px]">{(t.items || []).map(i => `${i.name} ×${i.qty}`).join(', ')}</span>
                <b className="ml-auto">{rp(t.total)}</b>
              </div>
            ))}
            {selInvoices.map(i => (
              <div key={i.id} className="flex items-center gap-3 py-2 border-b border-[#EEF1EB] text-[13px]">
                <Badge variant={i.status === 'Dibayar' ? 'default' : 'outline'}>Invoice {i.status}</Badge>
                <b className="font-disp">{i.number || i.id}</b>
                <span className="text-inksoft">sisa tagih {rp(Math.max(0, (i.total || 0) - (i.paidAmount || 0)))}</span>
                <b className="ml-auto">{rp(i.total)}</b>
              </div>
            ))}
            <Button size="sm" variant="outline" className="mt-3" onClick={() => setSelected(null)}>Tutup</Button>
          </Card>
        </div>
      )}
    </div>
  )
}
