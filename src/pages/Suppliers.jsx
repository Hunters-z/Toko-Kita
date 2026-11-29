import { useState } from 'react'
import { loadDB, saveDB, rp } from '../lib/store.js'
import { logAction } from '../lib/audit.js'
import { Card } from './Dashboard.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { Building2, Phone, Mail, MapPin, User, Pencil, ScanBarcode } from 'lucide-react'
import { BarcodeScannerModal } from '../components/BarcodeScannerModal.jsx'
import { Input as ShadInput } from '@/components/ui/input.jsx'
import { listSupplierPrices } from '../lib/purchase.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'

const EMPTY = { name: '', phone: '', item: '', contactPerson: '', email: '', address: '', paymentTerms: 'Tunai', paymentTermDays: 0, notes: '' }

export default function Suppliers() {
  const [db, setDb] = useState(loadDB())
  const [form, setForm] = useState(EMPTY)
  const [editingId, setEditingId] = useState(null)
  const [prices] = useState(listSupplierPrices())
  const [q, setQ] = useState('')
  const [scanning, setScanning] = useState(false)
  const handleScan = (code) => { setQ(code); setScanning(false) } // hasil scan masuk ke kolom pencarian, seperti ketikan manual

  const save = e => {
    e.preventDefault()
    if (!form.name.trim()) return
    const supplier = { ...form, id: editingId || 's' + Date.now(), paymentTermDays: +form.paymentTermDays || 0 }
    // Re-base ke DB segar (pola POS/Invoices): db state bisa basi —
    // menyimpan snapshot mount-time akan menimpa perubahan modul lain.
    const fresh = loadDB()
    const before = editingId ? fresh.suppliers.find(s => s.id === editingId) : null
    const suppliers = editingId
      ? fresh.suppliers.map(s => s.id === editingId ? supplier : s)
      : [...fresh.suppliers, supplier]
    const next = { ...fresh, suppliers }
    saveDB(next); setDb(next); setForm(EMPTY); setEditingId(null)
    logAction({
      action: editingId ? 'ubah' : 'buat', entity: 'pemasok', entityId: supplier.id,
      detail: editingId ? `Pemasok "${supplier.name}" diubah` : `Pemasok "${supplier.name}" ditambah`,
      before: before ? { name: before.name, phone: before.phone || '—', email: before.email || '—', termin: termLabel(before) } : null,
      after: { name: supplier.name, phone: supplier.phone || '—', email: supplier.email || '—', termin: termLabel(supplier) },
    })
  }
  const edit = s => { setForm({ ...EMPTY, ...s }); setEditingId(s.id) }
  const cancelEdit = () => { setForm(EMPTY); setEditingId(null) }

  const priceSummary = supplierId => {
    const seen = {}
    prices.forEach(r => {
      if (r.supplierId !== supplierId) return
      if (!seen[r.productId] || (r.createdAt || '') > (seen[r.productId].createdAt || '')) seen[r.productId] = r
    })
    return Object.values(seen)
  }
  const pname = id => db.products.find(p => p.id === id)?.name || 'Produk'
  const termLabel = s => s.paymentTerms === 'NET'
    ? `NET ${s.paymentTermDays || 0} hari`
    : (s.paymentTerms || 'Tunai')

  const shownSuppliers = db.suppliers.filter(s => {
    const v = q.toLowerCase().trim()
    if (!v) return true
    return [s.name, s.phone, s.item, s.contactPerson, s.email].some(x => (x || '').toLowerCase().includes(v))
  })

  return (
    <div className="p-4 md:p-7 max-w-6xl mx-auto">
      {scanning && <BarcodeScannerModal onScan={handleScan} onClose={() => setScanning(false)} />}
      <div className="flex items-center gap-2.5 mb-5">
        <Icon as={Building2} size="lg" className="text-hero" />
        <h1 className="font-disp text-lg md:text-xl font-extrabold">Pemasok</h1>
      </div>
      <Card title={editingId ? 'Ubah pemasok' : 'Tambah pemasok'}>
        <form onSubmit={save} className="flex flex-wrap gap-2.5 items-end">
          <Input label="Nama" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
          <Input label="Telepon" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
          <Input label="Barang utama" value={form.item} onChange={e => setForm({ ...form, item: e.target.value })} />
          <Input label="Kontak person" value={form.contactPerson} onChange={e => setForm({ ...form, contactPerson: e.target.value })} />
          <Input label="Email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
          <Input label="Alamat" value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} />
          <div>
            <label className="text-[11px] text-muted-foreground font-semibold block mb-1">Termin pembayaran</label>
            <Select value={form.paymentTerms} onValueChange={v => setForm({ ...form, paymentTerms: v })}>
              <SelectTrigger className="w-36"><SelectValue placeholder="Pilih" /></SelectTrigger>
              <SelectContent>
              <SelectItem value="Tunai">Tunai</SelectItem>
                <SelectItem value="COD">COD</SelectItem>
                <SelectItem value="NET">NET (tempo)</SelectItem>
                <SelectItem value="Transfer">Transfer</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {form.paymentTerms === 'NET' && (
            <Input label="Tempo (hari)" type="number" min="0" value={form.paymentTermDays} onChange={e => setForm({ ...form, paymentTermDays: e.target.value })} />
          )}
          <Input label="Catatan" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} />
          <Button size="sm" type="submit">{editingId ? 'Simpan Perubahan' : 'Simpan'}</Button>
          {editingId && <Button size="sm" variant="outline" type="button" onClick={cancelEdit}>Batal</Button>}
        </form>
      </Card>
      <div className="relative mb-4 max-w-md">
        <ShadInput value={q} onChange={e => setQ(e.target.value)} placeholder="Cari pemasok / barang / kontak…" className="h-9 text-[13px] pr-10" />
        <Button variant="ghost" size="icon" onClick={() => setScanning(true)} className="absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8" title="Scan Barcode" aria-label="Scan barcode">
          <ScanBarcode className="w-4 h-4" />
        </Button>
      </div>
      <div className="grid md:grid-cols-2 gap-3.5 mt-4">
        {db.suppliers.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada pemasok.</p>}
        {db.suppliers.length > 0 && shownSuppliers.length === 0 && <p className="text-muted-foreground text-[13px]">Tidak ada pemasok yang cocok dengan pencarian.</p>}
        {shownSuppliers?.map(s => {
          const plist = priceSummary(s.id)
          return (
            <div key={s.id} className="card p-5">
              <div className="flex items-start gap-2">
                <div className="flex-1">
                  <b className="text-[14px]">{s.name}</b>
                  <div className="text-muted-foreground text-[12.5px] mt-0.5 flex items-center gap-1.5"><Icon as={Phone} size="sm" strokeWidth={1.5} /> {s.phone || '—'}</div>
                </div>
                <Button size="sm" variant="outline" onClick={() => edit(s)} className="gap-1.5"><Icon as={Pencil} size="sm" /> Ubah</Button>
              </div>
              {s.contactPerson && <div className="text-muted-foreground text-[12.5px] mt-1 flex items-center gap-1.5"><Icon as={User} size="sm" /> {s.contactPerson}</div>}
              {s.email && <div className="text-muted-foreground text-[12.5px] mt-0.5 flex items-center gap-1.5"><Icon as={Mail} size="sm" /> {s.email}</div>}
              {s.address && <div className="text-muted-foreground text-[12.5px] mt-0.5 flex items-center gap-1.5"><Icon as={MapPin} size="sm" /> {s.address}</div>}
              {s.item && <div className="pill bg-ocean-soft text-ocean-ink mt-2">{s.item}</div>}
              <div className="mt-2"><Badge variant="secondary">Termin: {termLabel(s)}</Badge></div>
              {s.notes && <p className="text-muted-foreground text-[12.5px] mt-2">{s.notes}</p>}
              <div className="mt-3 pt-3 border-t border-line">
                <b className="text-[12px]">Pricelist pemasok ini</b>
                {plist.length === 0 && <p className="text-muted-foreground text-[12px] mt-1">Belum ada harga. Isi di halaman Harga Pemasok.</p>}
                {plist.map(r => (
                  <div key={r.id} className="flex justify-between text-[12.5px] py-0.5">
                    <span>{pname(r.productId)}{r.minQty > 1 ? ` (min. ${r.minQty})` : ''}</span>
                    <b>{rp(r.price)}</b>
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
