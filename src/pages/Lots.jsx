// Halaman Lot / Serial & Kedaluwarsa — FEFO: keluarkan yang paling dekat
// kedaluwarsa dulu saat penjualan/pengiriman.
import { useState, useMemo } from 'react'
import { loadDB } from '../lib/store.js'
import { Card } from './Dashboard.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Label } from '@/components/ui/label.jsx'
import { Input as ShadInput } from '@/components/ui/input.jsx'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table.jsx'
import { Tags, Plus, Trash2, TriangleAlert, Clock } from 'lucide-react'
import { toast } from '../components/ui/use-toast.jsx'
import {
  getWarehouses, getLocations, getLots, addLot, deleteLot,
  getExpiringLots, EXPIRY_WARNING_DAYS,
} from '../lib/inventory.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'

export default function Lots() {
  const [db] = useState(loadDB())
  const [lots, setLots] = useState(getLots())
  const [form, setForm] = useState({ productId: '', lotNumber: '', serialNumber: '', qty: '', expiryDate: '', warehouseId: '', locationId: '' })
  const [fProduct, setFProduct] = useState('')
  const warehouses = getWarehouses()
  const locations = getLocations()
  const expiring = useMemo(() => getExpiringLots(), [lots])
  const expiringIds = new Set(expiring.map(l => l.id))

  const productName = pid => db.products.find(p => p.id === pid)?.name || '—'
  const warehouseName = id => warehouses.find(w => w.id === id)?.name || '—'
  const locationName = id => locations.find(l => l.id === id)?.name || ''

  const filtered = fProduct ? lots.filter(l => l.productId === fProduct) : lots
  const sorted = filtered.slice().sort((a, b) => {
    const ea = a.expiryDate ? new Date(a.expiryDate) : new Date('9999-12-31')
    const eb = b.expiryDate ? new Date(b.expiryDate) : new Date('9999-12-31')
    return ea - eb
  })

  const save = e => {
    e.preventDefault()
    const lot = addLot(form)
    if (!lot) { toast({ title: 'Produk dan nomor lot wajib diisi', variant: 'destructive' }); return }
    setForm({ productId: '', lotNumber: '', serialNumber: '', qty: '', expiryDate: '', warehouseId: '', locationId: '' })
    setLots(getLots())
    toast({ title: `Lot ${lot.lotNumber} ditambahkan` })
  }
  const remove = id => {
    deleteLot(id)
    setLots(getLots())
    toast({ title: 'Lot dihapus' })
  }

  const daysLeftOf = l => {
    if (!l.expiryDate) return null
    return Math.ceil((new Date(l.expiryDate) - new Date()) / 86400000)
  }

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto">
      <div className="flex items-center gap-2.5 mb-6">
        <Icon as={Tags} size="lg" className="text-hero" />
        <div>
          <h1 className="font-disp text-lg md:text-xl font-semibold">Lot, Serial & Kedaluwarsa</h1>
          <p className="text-[12px] text-muted-foreground">FEFO: keluarkan lot yang paling dekat kedaluwarsa dulu.</p>
        </div>
      </div>

      {expiring.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 mb-4">
          <b className="text-[13px] text-red-800 flex items-center gap-1.5"><Icon as={TriangleAlert} size="sm" /> {expiring.filter(l => l.expired).length} lot kedaluwarsa, {expiring.filter(l => l.nearExpiry).length} lot mendekati kedaluwarsa (≤ {EXPIRY_WARNING_DAYS} hari)</b>
          <div className="text-[12px] text-red-800 mt-1 space-y-0.5">
            {expiring.slice(0, 5).map(l => (
              <div key={l.id}>{productName(l.productId)} · {l.lotNumber} · {l.qty} unit · {l.expired ? 'kedaluwarsa' : `${l.daysLeft} hari lagi`} ({warehouseName(l.warehouseId)})</div>
            ))}
            {expiring.length > 5 && <div>+{expiring.length - 5} lot lagi</div>}
          </div>
        </div>
      )}

      <Card title="Tambah lot">
        <form onSubmit={save} className="form-grid">
          <label className="flex flex-col gap-1.5">
            <Label>Produk</Label>
            <Select value={(form.productId) || '__all__'} required onValueChange={v => setForm({ ...form, productId: (v === '__all__' ? '' : v) })}>
              <SelectTrigger className="w-48 h-9 text-[13px]"><SelectValue placeholder="— Pilih produk —" /></SelectTrigger>
              <SelectContent>
              <SelectItem value="__all__">— Pilih produk —</SelectItem>
                {db.products.map(p => <SelectItem key={p.id} value={p.id}>{p.name} (stok {p.stock})</SelectItem>)}
              </SelectContent>
            </Select>
          </label>
          <Field label="Nomor lot" value={form.lotNumber} onChange={v => setForm({ ...form, lotNumber: v })} required />
          <Field label="No. serial (opsional)" value={form.serialNumber} onChange={v => setForm({ ...form, serialNumber: v })} />
          <Field label="Jumlah" type="number" value={form.qty} onChange={v => setForm({ ...form, qty: v })} required />
          <Field label="Tgl kedaluwarsa" type="date" value={form.expiryDate} onChange={v => setForm({ ...form, expiryDate: v })} />
          <label className="flex flex-col gap-1.5">
            <Label>Gudang</Label>
            <Select value={(form.warehouseId) || '__all__'} onValueChange={v => setForm({ ...form, warehouseId: (v === '__all__' ? '' : v), locationId: '' })}>
              <SelectTrigger className="w-40 h-9 text-[13px]"><SelectValue placeholder="— Pilih gudang —" /></SelectTrigger>
              <SelectContent>
              <SelectItem value="__all__">— Pilih gudang —</SelectItem>
                {warehouses.map(w => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </label>
          <label className="flex flex-col gap-1.5">
            <Label>Lokasi</Label>
            <Select value={(form.locationId) || '__all__'} onValueChange={v => setForm({ ...form, locationId: (v === '__all__' ? '' : v) })}>
              <SelectTrigger className="w-36 h-9 text-[13px]"><SelectValue placeholder="— Tanpa lokasi —" /></SelectTrigger>
              <SelectContent>
              <SelectItem value="__all__">— Tanpa lokasi —</SelectItem>
                {locations.filter(l => l.warehouseId === form.warehouseId).map(l => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </label>
          <Button size="sm" type="submit" className="gap-1.5"><Icon as={Plus} size="sm" /> Tambah lot</Button>
        </form>
      </Card>

      <div className="mt-4">
        <Card title="Daftar lot">
          <div className="flex items-center gap-2 mb-3">
            <Label>Filter produk</Label>
            <Select value={(fProduct) || '__all__'} onValueChange={v => setFProduct((v === '__all__' ? '' : v))}>
              <SelectTrigger className="w-52 h-9 text-[13px]"><SelectValue placeholder="Semua produk" /></SelectTrigger>
              <SelectContent>
              <SelectItem value="__all__">Semua produk</SelectItem>
                {db.products.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {sorted.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada lot. Lot dicatat saat barang masuk (pembelian) atau ditambahkan manual di atas.</p>}
          {sorted.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow><TableHead>Produk</TableHead><TableHead>Lot / Serial</TableHead><TableHead>Qty</TableHead><TableHead>Kedaluwarsa</TableHead><TableHead>Gudang / Lokasi</TableHead><TableHead>Status</TableHead><TableHead></TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {sorted.map(l => {
                  const daysLeft = daysLeftOf(l)
                  const warn = expiringIds.has(l.id)
                  const expired = daysLeft !== null && daysLeft < 0
                  return (
                    <TableRow key={l.id}>
                      <TableCell><b>{productName(l.productId)}</b></TableCell>
                      <TableCell>{l.lotNumber}{l.serialNumber ? <span className="text-muted-foreground text-[12px]"> · SN {l.serialNumber}</span> : ''}</TableCell>
                      <TableCell>{l.qty}</TableCell>
                      <TableCell>
                        {l.expiryDate
                          ? <span className={warn ? 'text-red-600 font-semibold' : ''}>{new Date(l.expiryDate).toLocaleDateString('id-ID')}</span>
                          : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className="text-[12px]">{warehouseName(l.warehouseId)}{locationName(l.locationId) ? ` / ${locationName(l.locationId)}` : ''}</TableCell>
                      <TableCell>
                        {expired ? <Badge variant="destructive" className="gap-1"><Icon as={TriangleAlert} size="sm" /> Kedaluwarsa</Badge>
                          : daysLeft !== null && daysLeft <= EXPIRY_WARNING_DAYS ? <Badge variant="destructive" className="gap-1"><Icon as={Clock} size="sm" /> {daysLeft} hari lagi</Badge>
                          : <Badge variant="success">Aman</Badge>}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="icon" onClick={() => remove(l.id)} aria-label="Hapus lot" className="h-7 w-7 text-coral"><Icon as={Trash2} size="sm" /></Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </Card>
      </div>
      <p className="text-[11px] text-muted-foreground mt-3">Saat penjualan/pengiriman, lot yang dikeluarkan mengikuti FEFO (lihat <code>pickFefoLots</code> di src/lib/inventory.js). Lot kedaluwarsa sebaiknya tidak dijual. Keluarkan lewat opname atau penyesuaian.</p>
    </div>
  )
}

function Field({ label, value, onChange, type = 'text', required }) {
  return (
    <label className="field-row">
      <Label className="field-label">{label}</Label>
      <ShadInput className="w-full h-9 text-[13px]" type={type} value={value} onChange={e => onChange(e.target.value)} required={required} />
    </label>
  )
}
