// Halaman Gudang — CRUD gudang + lokasi (rak/bin) + pindah stok antar gudang/lokasi.
import { useState, useMemo } from 'react'
import { loadDB } from '../lib/store.js'
import { Card } from './Dashboard.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Label } from '@/components/ui/label.jsx'
import { Input as ShadInput } from '@/components/ui/input.jsx'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table.jsx'
import { Warehouse, MapPin, Plus, Trash2, ArrowRightLeft, TriangleAlert } from 'lucide-react'
import { toast } from '../components/ui/use-toast.jsx'
import {
  getWarehouses, addWarehouse, updateWarehouse, deleteWarehouse,
  getLocations, addLocation, deleteLocation,
  getLots, transferStock, reconcileStock,
} from '../lib/inventory.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'

export default function Warehouses() {
  const [db] = useState(loadDB())
  const [warehouses, setWarehouses] = useState(getWarehouses())
  const [locations, setLocations] = useState(getLocations())
  const [whForm, setWhForm] = useState({ name: '', code: '', address: '' })
  const [locForm, setLocForm] = useState({ warehouseId: '', name: '', code: '' })
  const [transfer, setTransfer] = useState({ productId: '', qty: '', fromWarehouseId: '', fromLocationId: '', toWarehouseId: '', toLocationId: '' })
  const [tick, setTick] = useState(0)

  const lots = useMemo(() => getLots(), [tick])
  const recon = useMemo(() => reconcileStock(db), [db, tick])
  const mismatches = recon.filter(r => r.hasLots && r.diff !== 0)
  const stockInWh = whId => lots.filter(l => l.warehouseId === whId).reduce((s, l) => s + (Number(l.qty) || 0), 0)

  const refresh = () => { setWarehouses(getWarehouses()); setLocations(getLocations()); setTick(t => t + 1) }

  const saveWarehouse = e => {
    e.preventDefault()
    if (!addWarehouse(whForm)) { toast({ title: 'Nama gudang wajib diisi', variant: 'destructive' }); return }
    setWhForm({ name: '', code: '', address: '' }); refresh()
    toast({ title: 'Gudang ditambahkan' })
  }
  const removeWarehouse = id => {
    const r = deleteWarehouse(id)
    if (!r.ok) { toast({ title: r.reason, variant: 'destructive' }); return }
    refresh(); toast({ title: 'Gudang dihapus' })
  }
  const saveLocation = e => {
    e.preventDefault()
    if (!addLocation(locForm)) { toast({ title: 'Pilih gudang dan isi nama lokasi', variant: 'destructive' }); return }
    setLocForm({ warehouseId: '', name: '', code: '' }); refresh()
    toast({ title: 'Lokasi ditambahkan' })
  }
  const removeLocation = id => {
    const r = deleteLocation(id)
    if (!r.ok) { toast({ title: r.reason, variant: 'destructive' }); return }
    refresh(); toast({ title: 'Lokasi dihapus' })
  }
  const doTransfer = e => {
    e.preventDefault()
    const r = transferStock({ ...transfer, productName: db.products.find(p => p.id === transfer.productId)?.name || '' })
    if (!r.ok) { toast({ title: r.message, variant: 'destructive' }); return }
    setTransfer({ productId: '', qty: '', fromWarehouseId: '', fromLocationId: '', toWarehouseId: '', toLocationId: '' })
    refresh(); toast({ title: r.message })
  }

  const productName = pid => db.products.find(p => p.id === pid)?.name || '—'
  const fromLots = transfer.fromWarehouseId ? lots.filter(l => l.warehouseId === transfer.fromWarehouseId && Number(l.qty) > 0) : []

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="flex items-center gap-2.5 mb-6">
        <Icon as={Warehouse} size="lg" className="text-hero" />
        <div>
          <h1 className="font-disp text-lg md:text-xl font-extrabold">Gudang & Lokasi</h1>
          <p className="text-[12px] text-muted-foreground">Kelola gudang, rak/bin, dan pindah stok antar gudang.</p>
        </div>
      </div>

      {mismatches.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 mb-4">
          <b className="text-[13px] text-amber-800 flex items-center gap-1.5"><Icon as={TriangleAlert} size="sm"/> Selisih stok lot vs stok produk</b>
          <div className="text-[12.5px] text-amber-800 mt-1 space-y-0.5">
            {mismatches.map(m => (
              <div key={m.productId}>{m.productName}: stok produk {m.systemStock}, total lot {m.lotStock} (selisih {m.diff > 0 ? '+' : ''}{m.diff})</div>
            ))}
          </div>
          <p className="text-[11.5px] text-amber-700 mt-1">Stok produk di database utama tetap sumber kebenaran. Selisih ini muncul bila lot belum dicatat lengkap. Tambahkan lot di halaman Lot.</p>
        </div>
      )}

      <Card title="Daftar gudang">
        <Table>
          <TableHeader>
            <TableRow><TableHead>Gudang</TableHead><TableHead>Kode</TableHead><TableHead>Alamat</TableHead><TableHead>Total Unit (lot)</TableHead><TableHead>Status</TableHead><TableHead></TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {warehouses.map(w => (
              <TableRow key={w.id}>
                <TableCell><b>{w.name}</b></TableCell>
                <TableCell>{w.code || '—'}</TableCell>
                <TableCell>{w.address || '—'}</TableCell>
                <TableCell>{stockInWh(w.id)}</TableCell>
                <TableCell>{w.active ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Nonaktif</Badge>}</TableCell>
                <TableCell className="text-right">
                  <Button variant="link" onClick={() => { updateWarehouse(w.id, { active: !w.active }); refresh() }} className="text-[12px] p-0 h-auto mr-3">{w.active ? 'Nonaktifkan' : 'Aktifkan'}</Button>
                  <Button variant="ghost" size="icon" onClick={() => removeWarehouse(w.id)} aria-label="Hapus gudang" className="h-7 w-7 text-coral"><Icon as={Trash2} size="sm" /></Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <form onSubmit={saveWarehouse} className="mt-4 flex flex-wrap gap-2.5 items-end">
          <Field label="Nama gudang" value={whForm.name} onChange={v => setWhForm({ ...whForm, name: v })} required />
          <Field label="Kode" value={whForm.code} onChange={v => setWhForm({ ...whForm, code: v })} />
          <Field label="Alamat" value={whForm.address} onChange={v => setWhForm({ ...whForm, address: v })} wide />
          <Button size="sm" type="submit" className="gap-1.5"><Icon as={Plus} size="sm" /> Tambah gudang</Button>
        </form>
      </Card>

      <div className="mt-4">
        <Card title="Lokasi (rak / bin)">
          {locations.length === 0 && <p className="text-muted-foreground text-[13px] mb-3">Belum ada lokasi. Tambahkan rak/bin di bawah gudang yang dipilih.</p>}
          {locations.map(l => (
            <div key={l.id} className="flex items-center gap-2 py-2 border-b border-line last:border-0 text-[13px]">
              <Icon as={MapPin} size="sm" className="text-hero" />
              <b>{l.name}</b><span className="text-muted-foreground">{l.code ? `· ${l.code}` : ''} · {warehouses.find(w => w.id === l.warehouseId)?.name || '—'}</span>
              <Button variant="ghost" size="icon" onClick={() => removeLocation(l.id)} aria-label="Hapus lokasi" className="ml-auto h-7 w-7 text-coral"><Icon as={Trash2} size="sm" /></Button>
            </div>
          ))}
          <form onSubmit={saveLocation} className="mt-4 flex flex-wrap gap-2.5 items-end">
            <label className="flex flex-col gap-1">
              <Label>Gudang</Label>
              <Select value={(locForm.warehouseId) || '__all__'} required onValueChange={v => setLocForm({ ...locForm, warehouseId: (v === '__all__' ? '' : v) })}>
                <SelectTrigger className="w-44 h-9 text-[13px]"><SelectValue placeholder="— Pilih gudang —" /></SelectTrigger>
                <SelectContent>
                <SelectItem value="__all__">— Pilih gudang —</SelectItem>
                  {warehouses.map(w => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
            <Field label="Nama lokasi (cth: Rak A1)" value={locForm.name} onChange={v => setLocForm({ ...locForm, name: v })} required />
            <Field label="Kode" value={locForm.code} onChange={v => setLocForm({ ...locForm, code: v })} />
            <Button size="sm" type="submit" className="gap-1.5"><Icon as={Plus} size="sm" /> Tambah lokasi</Button>
          </form>
        </Card>
      </div>

      <div className="mt-4">
        <Card title="Pindah stok antar gudang / lokasi">
          <form onSubmit={doTransfer} className="flex flex-wrap gap-2.5 items-end">
            <label className="flex flex-col gap-1">
              <Label>Produk</Label>
              <Select value={(transfer.productId) || '__all__'} required onValueChange={v => setTransfer({ ...transfer, productId: (v === '__all__' ? '' : v) })}>
                <SelectTrigger className="w-48 h-9 text-[13px]"><SelectValue placeholder="— Pilih produk —" /></SelectTrigger>
                <SelectContent>
                <SelectItem value="__all__">— Pilih produk —</SelectItem>
                  {db.products.map(p => <SelectItem key={p.id} value={p.id}>{p.name} (stok {p.stock})</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
            <Field label="Jumlah" type="number" value={transfer.qty} onChange={v => setTransfer({ ...transfer, qty: v })} required />
            <label className="flex flex-col gap-1">
              <Label>Dari gudang</Label>
              <Select value={(transfer.fromWarehouseId) || '__all__'} required onValueChange={v => setTransfer({ ...transfer, fromWarehouseId: (v === '__all__' ? '' : v), fromLocationId: '' })}>
                <SelectTrigger className="w-44 h-9 text-[13px]"><SelectValue placeholder="— Asal —" /></SelectTrigger>
                <SelectContent>
                <SelectItem value="__all__">— Asal —</SelectItem>
                  {warehouses.map(w => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
            <label className="flex flex-col gap-1">
              <Label>Dari lokasi</Label>
              <Select value={(transfer.fromLocationId) || '__all__'} onValueChange={v => setTransfer({ ...transfer, fromLocationId: (v === '__all__' ? '' : v) })}>
                <SelectTrigger className="w-40 h-9 text-[13px]"><SelectValue placeholder="— Semua —" /></SelectTrigger>
                <SelectContent>
                <SelectItem value="__all__">— Semua —</SelectItem>
                  {locations.filter(l => l.warehouseId === transfer.fromWarehouseId).map(l => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
            <label className="flex flex-col gap-1">
              <Label>Ke gudang</Label>
              <Select value={(transfer.toWarehouseId) || '__all__'} required onValueChange={v => setTransfer({ ...transfer, toWarehouseId: (v === '__all__' ? '' : v), toLocationId: '' })}>
                <SelectTrigger className="w-44 h-9 text-[13px]"><SelectValue placeholder="— Tujuan —" /></SelectTrigger>
                <SelectContent>
                <SelectItem value="__all__">— Tujuan —</SelectItem>
                  {warehouses.map(w => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
            <label className="flex flex-col gap-1">
              <Label>Ke lokasi</Label>
              <Select value={(transfer.toLocationId) || '__all__'} onValueChange={v => setTransfer({ ...transfer, toLocationId: (v === '__all__' ? '' : v) })}>
                <SelectTrigger className="w-40 h-9 text-[13px]"><SelectValue placeholder="— Tanpa lokasi —" /></SelectTrigger>
                <SelectContent>
                <SelectItem value="__all__">— Tanpa lokasi —</SelectItem>
                  {locations.filter(l => l.warehouseId === transfer.toWarehouseId).map(l => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
            <Button size="sm" type="submit" className="gap-1.5"><Icon as={ArrowRightLeft} size="sm" /> Pindahkan</Button>
          </form>
          <p className="text-[11.5px] text-muted-foreground mt-3">Lot diambil dari gudang asal dengan FEFO (yang paling dekat kedaluwarsa dulu). Pindah stok menulis 2 jejak pergerakan (keluar & masuk) dan tidak mengubah total stok produk.</p>
          {transfer.productId && fromLots.length > 0 && (
            <div className="text-[12px] text-muted-foreground mt-2">Lot tersedia di gudang asal untuk {productName(transfer.productId)}: {fromLots.filter(l => l.productId === transfer.productId).map(l => `${l.lotNumber} (${l.qty})`).join(', ') || '—'}</div>
          )}
        </Card>
      </div>
    </div>
  )
}

function Field({ label, value, onChange, type = 'text', required, wide }) {
  return (
    <label className="flex flex-col gap-1">
      <Label>{label}</Label>
      <ShadInput className={`${wide ? 'w-56' : 'w-40'} h-9 text-[13px]`} type={type} value={value} onChange={e => onChange(e.target.value)} required={required} />
    </label>
  )
}
