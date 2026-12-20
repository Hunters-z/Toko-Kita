import { useState } from 'react'
import { loadDB, saveDB, rp } from '../lib/store.js'
import { logAction } from '../lib/audit.js'
import { hashPin, ensurePinSalt } from '../lib/session.js'
import { Card } from './Dashboard.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { Input as ShadInput } from '@/components/ui/input.jsx'
import { ScanBarcode } from 'lucide-react'
import { BarcodeScannerModal } from '../components/BarcodeScannerModal.jsx'
import { toast } from '../components/ui/use-toast.jsx'
import {
  getPricelists, getLoyaltyPoints, getCustomerOrders, getCustomerPosTxs, getCustomerInvoices,
} from '../lib/crm.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'

export default function Customers() {
  const [db, setDb] = useState(loadDB())
  const [form, setForm] = useState({ name: '', phone: '', note: '', address: '', portalPin: '' })
  const [pinBaru, setPinBaru] = useState('')
  const [selected, setSelected] = useState(null)
  const [q, setQ] = useState('')
  const [scanning, setScanning] = useState(false)
  const handleScan = (code) => { setQ(code); setScanning(false) } // hasil scan masuk ke kolom pencarian, seperti ketikan manual
  const pricelists = getPricelists()

  const add = async e => {
    e.preventDefault()
    if (!form.name.trim()) return
    // Nomor HP adalah kunci login portal (audit toko-6 TK6-C3-F1): tolak
    // nomor yang sudah dipakai pelanggan lain, supaya login portal tidak
    // ambigu (find pertama menang — duplikat tak pernah bisa masuk portal).
    // Hanya validasi tambah; data lama tidak diubah.
    const phoneDigits = (form.phone || '').replace(/\D/g, '')
    if (phoneDigits && loadDB().customers.some(c => (c.phone || '').replace(/\D/g, '') === phoneDigits)) {
      toast({ title: 'Nomor HP sudah dipakai pelanggan lain', variant: 'destructive' })
      return
    }
    if (form.portalPin && !/^\d{4,6}$/.test(form.portalPin.trim())) {
      toast({ title: 'PIN portal harus 4-6 digit angka', variant: 'destructive' }); return
    }
    const fresh = loadDB()
    const { portalPin, ...sisaForm } = form
    const pelanggan = { ...sisaForm, id: 'c' + Date.now(), pricelistId: pricelists[0]?.id || null,
      ...(portalPin.trim() ? { portalPinHash: await hashPin(portalPin.trim(), ensurePinSalt(fresh)) } : {}) }
    const next = { ...fresh, customers: [...fresh.customers, pelanggan] }
    saveDB(next); setDb(next); setForm({ name: '', phone: '', note: '', address: '', portalPin: '' })
    logAction({
      action: 'buat', entity: 'pelanggan', entityId: pelanggan.id,
      detail: `Pelanggan "${pelanggan.name}" ditambah`,
      before: null, after: { name: pelanggan.name, phone: pelanggan.phone || '—', note: pelanggan.note || '—' },
    })
    toast({ title: 'Pelanggan ditambahkan' })
  }

  const setPricelist = (customerId, pricelistId) => {
    // Re-base ke DB segar (pola POS/Invoices): lihat add() di atas.
    const fresh = loadDB()
    const before = fresh.customers.find(c => c.id === customerId)
    const next = { ...fresh, customers: fresh.customers.map(c => c.id === customerId ? { ...c, pricelistId } : c) }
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

  const aturPinPortal = async () => {
    if (!sel) return
    if (!/^\d{4,6}$/.test(pinBaru.trim())) { toast({ title: 'PIN portal harus 4-6 digit angka', variant: 'destructive' }); return }
    const fresh = loadDB()
    const hash = await hashPin(pinBaru.trim(), ensurePinSalt(fresh))
    const next = { ...fresh, customers: fresh.customers.map(c => c.id === sel.id ? { ...c, portalPinHash: hash } : c) }
    saveDB(next); setDb(next); setPinBaru('')
    logAction({ action: 'ubah', entity: 'pelanggan', entityId: sel.id,
      detail: `PIN portal ${sel.name} diatur ulang admin`, before: null, after: { pelanggan: sel.name } })
    toast({ title: 'PIN portal disimpan', description: 'Sampaikan PIN ini ke pelanggan secara pribadi.' })
  }

  const sel = selected ? db.customers.find(c => c.id === selected) : null
  const selOrders = sel ? getCustomerOrders(sel.id) : []
  const selPos = sel ? getCustomerPosTxs(sel.id, sel.name) : []
  const selInvoices = sel ? getCustomerInvoices(sel.id, sel.name) : []
  const selTotal = selOrders.reduce((s, o) => s + (o.total || 0), 0) + selPos.reduce((s, t) => s + (t.total || 0), 0)
  const selPoints = sel ? getLoyaltyPoints(sel.id) : 0

  const shownCustomers = db.customers.filter(c => {
    const s = q.toLowerCase().trim()
    if (!s) return true
    return [c.name, c.phone, c.note].some(v => (v || '').toLowerCase().includes(s))
  })

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto">
      {scanning && <BarcodeScannerModal onScan={handleScan} onClose={() => setScanning(false)} />}
      <h1 className="font-disp text-lg md:text-xl font-semibold mb-6">Pelanggan</h1>
      <Card title="Tambah pelanggan">
        <form onSubmit={add} className="form-grid">
          <Input label="Nama" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
          <Input label="Telepon" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
          <Input label="Alamat" value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} />
          <Input label="Catatan" value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} />
          <Input label="PIN portal (4-6 digit)" type="password" inputMode="numeric" maxLength={6} value={form.portalPin} onChange={e => setForm({ ...form, portalPin: e.target.value })} placeholder="Kosong = belum diatur" />
          <Button size="sm" type="submit">Simpan</Button>
        </form>
      </Card>

      <div className="relative mt-5 mb-5 w-full">
        <ShadInput value={q} onChange={e => setQ(e.target.value)} placeholder="Cari pelanggan / telepon…" className="h-11 text-sm pl-4 pr-12 rounded-xl" />
        <Button variant="ghost" size="icon" onClick={() => setScanning(true)} className="absolute right-1.5 top-1/2 -translate-y-1/2 h-9 w-9 rounded-lg text-slate-500 hover:text-blue-600" title="Scan Barcode" aria-label="Scan barcode">
          <ScanBarcode className="w-5 h-5" />
        </Button>
      </div>

      <div className="grid md:grid-cols-3 gap-3.5 mt-4">
        {shownCustomers.length === 0 && <p className="text-muted-foreground text-[13px]">Tidak ada pelanggan yang cocok dengan pencarian.</p>}
        {shownCustomers.map(c => {
          const pl = pricelists.find(p => p.id === c.pricelistId)
          return (
            <div key={c.id} className="bg-white border border-line rounded-xl p-5 cursor-pointer hover:border-ocean" onClick={() => setSelected(c.id)}>
              <div className="w-10 h-10 rounded-full bg-blue-600 text-white grid place-items-center font-semibold text-xs shadow-soft">{(c.name || '?').slice(0, 2).toUpperCase()}</div>
              <b className="block mt-2.5 text-[14px]">{c.name || 'Tanpa nama'}</b>
              <div className="text-muted-foreground text-[12px]">{c.phone || '—'}</div>
              {c.note && <div className="text-[11px] mt-1.5 pill bg-ocean-soft text-ocean-ink">{c.note}</div>}
              <div className="flex items-center gap-2 mt-2.5 text-[12px]">
                <span className="text-muted-foreground">Pricelist:</span>
                <Select value={c.pricelistId || ''} onValueChange={v => setPricelist(c.id, v)}>
                  <SelectTrigger className="h-8 text-[12px]" onClick={e => e.stopPropagation()}><SelectValue placeholder="Pilih" /></SelectTrigger>
                  <SelectContent>
                  {pricelists.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="text-[12px] mt-1.5">Poin loyalitas: <b>{getLoyaltyPoints(c.id)}</b></div>
              <div className="text-[12px] mt-1">{c.portalPinHash ? <span className="text-emerald-700 font-semibold">PIN portal diatur</span> : <span className="text-amber-700 font-semibold">PIN portal belum diatur</span>}</div>
              <div className="text-muted-foreground text-[12px] mt-1">Klik untuk riwayat pembelian</div>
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
            {selOrders.length === 0 && selPos.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada riwayat pembelian.</p>}
            {selOrders.map(o => (
              <div key={o.id} className="flex items-center gap-3 py-2 border-b border-[#E2E8F0] text-[13px]">
                <Badge variant="outline">SO</Badge>
                <b className="font-disp">{o.number}</b>
                <span className="text-muted-foreground">{o.date} · {o.status}</span>
                <span className="text-muted-foreground text-[12px]">{o.lines.map(l => `${l.name} ×${l.qty}`).join(', ')}</span>
                <b className="ml-auto">{rp(o.total)}</b>
              </div>
            ))}
            {selPos.map(t => (
              <div key={t.id} className="flex items-center gap-3 py-2 border-b border-[#E2E8F0] text-[13px]">
                <Badge variant="outline">POS</Badge>
                <span className="text-muted-foreground">{new Date(t.date).toLocaleDateString('id-ID')}</span>
                <span className="text-muted-foreground text-[12px]">{(t.items || []).map(i => `${i.name} ×${i.qty}`).join(', ')}</span>
                <b className="ml-auto">{rp(t.total)}</b>
              </div>
            ))}
            {selInvoices.map(i => (
              <div key={i.id} className="flex items-center gap-3 py-2 border-b border-[#E2E8F0] text-[13px]">
                <Badge variant={i.status === 'Dibayar' ? 'default' : 'outline'}>Invoice {i.status}</Badge>
                <b className="font-disp">{i.number || i.id}</b>
                <span className="text-muted-foreground">sisa tagih {rp(Math.max(0, (i.total || 0) - (i.paidAmount || 0)))}</span>
                <b className="ml-auto">{rp(i.total)}</b>
              </div>
            ))}
            <div className="flex flex-wrap items-end gap-2 mt-4">
              <div className="min-w-[180px] flex-1 max-w-xs">
                <Input label="Atur PIN portal baru (4-6 digit)" type="password" inputMode="numeric" maxLength={6} value={pinBaru} onChange={e => setPinBaru(e.target.value)} placeholder="PIN untuk pelanggan ini" />
              </div>
              <Button size="sm" onClick={aturPinPortal}>Simpan PIN portal</Button>
            </div>
            <Button size="sm" variant="outline" className="mt-3" onClick={() => setSelected(null)}>Tutup</Button>
          </Card>
        </div>
      )}
    </div>
  )
}
