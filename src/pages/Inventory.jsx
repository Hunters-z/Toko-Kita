import { useState, useMemo, useEffect } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { loadDB, saveDB, rp, effPrice } from '../lib/store.js'
import { logAction } from '../lib/audit.js'
import { Card } from './Dashboard.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Label } from '@/components/ui/label.jsx'
import { Input as ShadInput } from '@/components/ui/input.jsx'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table.jsx'
import { Package, PackagePlus, TriangleAlert, CheckCircle2, ScanBarcode, Warehouse, Clock, ArrowLeftRight } from 'lucide-react'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs.jsx'
import StockMovesList from '../components/StockMovesList.jsx'
import { BarcodeScannerModal } from '../components/BarcodeScannerModal.jsx'
import {
  getWarehouses, getLots, getStockByWarehouse, getProductStockValue,
  getStockValue, getReorderRules, refreshReorderSuggestions, getExpiringLots,
} from '../lib/inventory.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
// Palette v0.2: ocean/navy

export default function Inventory() {
  const [db, setDb] = useState(loadDB())
  const [form, setForm] = useState({name:'', price:'', stock:'', minStock:'', lengthM:'', widthM:'', rentalRate:'', rentalDeposit:''})
  const isPrint = (db.settings?.businessMode || 'retail') === 'percetakan'
  const isRental = (db.settings?.businessMode || 'retail') === 'rental'
  const [scanning, setScanning] = useState(false)
  const [warehouseFilter, setWarehouseFilter] = useState('')
  // Pencarian produk — diisi dari ?q= (command palette → tombol Stok)
  const [params] = useSearchParams()
  const [q, setQ] = useState(() => params.get('q') || '')
  useEffect(() => { const v = params.get('q'); if (v) setQ(v) }, [params])
  // Tab Produk / Log Barang — dibuka langsung dari ?tab=log bila ada.
  const [tab, setTab] = useState(() => params.get('tab') === 'log' ? 'log' : 'produk')
  const warehouses = getWarehouses()
  const lots = getLots()
  const suggestions = useMemo(() => refreshReorderSuggestions(db), [db])
  const rules = getReorderRules()
  const totalValue = getStockValue(db)
  const expiring = getExpiringLots()

  const add = e => {
    e.preventDefault()
    // Dimensi opsional (mode percetakan): kosong = produk biasa, tanpa
    // dimensi tidak berubah apa-apa. Harga produk berdimensi dibaca per m².
    const lengthM = Number(String(form.lengthM || '').replace(',', '.')) || 0
    const widthM = Number(String(form.widthM || '').replace(',', '.')) || 0
    // Tarif sewa opsional (mode Sewa): kosong = tidak disewakan.
    const rentalRate = Math.max(0, Number(form.rentalRate) || 0)
    const rentalDeposit = Math.max(0, Number(form.rentalDeposit) || 0)
    const produk = { name: form.name, price: +form.price, stock: +form.stock, minStock: +form.minStock || 0, id: 'p' + Date.now(),
      ...(lengthM > 0 ? { lengthM } : {}), ...(widthM > 0 ? { widthM } : {}),
      ...(rentalRate > 0 ? { rentalRate } : {}), ...(rentalDeposit > 0 ? { rentalDeposit } : {}) }
    // Re-base ke DB segar (pola POS/Invoices): db state halaman ini dimuat
    // saat mount dan bisa basi — modul lain menulis lewat loadDB/saveDB
    // segar, dan menulis snapshot basi akan menghapus perubahan itu.
    const fresh = loadDB()
    const next = { ...fresh, products: [...fresh.products, produk] }
    saveDB(next); setDb(next); setForm({ name: '', price: '', stock: '', minStock: '', lengthM: '', widthM: '', rentalRate: '', rentalDeposit: '' })
    logAction({
      action: 'buat', entity: 'produk', entityId: produk.id,
      detail: `Produk "${produk.name}" ditambah · harga ${rp(produk.price)} · stok ${produk.stock}`,
      before: null, after: { name: produk.name, price: produk.price, stock: produk.stock, minStock: produk.minStock },
    })
  }
  const handleScan = (code) => {
    setScanning(false)
    setQ(code) // hasil scan masuk ke kolom pencarian, seperti ketikan manual
  }

  const warehouseName = id => warehouses.find(w => w.id === id)?.name || '—'
  const lotsOf = pid => lots.filter(l => l.productId === pid)
  const skuOf = p => p.sku || p.code || p.barcode || p.id
  const filteredProducts = db.products.filter(p => {
    if (warehouseFilter && (getStockByWarehouse(p.id)[warehouseFilter] || 0) <= 0) return false
    const s = q.toLowerCase().trim()
    if (!s) return true
    return p.name.toLowerCase().includes(s) || String(skuOf(p)).toLowerCase().includes(s)
  })

  return (
    <div className="p-6 max-w-6xl mx-auto">
      {scanning && <BarcodeScannerModal onScan={handleScan} onClose={()=>setScanning(false)}/>}
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <div className="flex items-center gap-2.5">
          <Icon as={Package} size="lg" className="text-hero" />
          <h1 className="font-disp text-lg md:text-xl font-extrabold">Inventori</h1>
        </div>
        {tab === 'produk' && (
        <div className="flex items-center gap-2">
          <ShadInput value={q} onChange={e => setQ(e.target.value)} placeholder="Cari produk / SKU..." className="w-44 md:w-52 h-9 text-[13px]" />
          <Select value={(warehouseFilter) || '__all__'} onValueChange={v => setWarehouseFilter((v === '__all__' ? '' : v))}>
            <SelectTrigger className="w-48"><SelectValue placeholder="Semua gudang" /></SelectTrigger>
            <SelectContent>
            <SelectItem value="__all__">Semua gudang</SelectItem>
              {warehouses.map(w=><SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" onClick={() => setScanning(true)} className="gap-1.5"><Icon as={ScanBarcode} size="sm"/> Scan Barcode</Button>
        </div>
        )}
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4">
          <TabsTrigger value="produk" className="gap-1.5"><Icon as={Package} size="sm" /> Produk</TabsTrigger>
          <TabsTrigger value="log" className="gap-1.5"><Icon as={ArrowLeftRight} size="sm" /> Log Barang</TabsTrigger>
        </TabsList>

        <TabsContent value="produk" className="mt-0">

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-4">
        <div className="bg-white border border-line rounded-2xl p-4">
          <div className="text-[11px] text-muted-foreground font-semibold">Total Nilai Persediaan (AVCO)</div>
          <div className="text-lg font-extrabold">{rp(totalValue)}</div>
        </div>
        <div className="bg-white border border-line rounded-2xl p-4">
          <div className="text-[11px] text-muted-foreground font-semibold">Perlu Reorder (aturan reorder)</div>
          <div className="text-lg font-extrabold">{suggestions.length} produk</div>
        </div>
        <div className="bg-white border border-line rounded-2xl p-4">
          <div className="text-[11px] text-muted-foreground font-semibold">Lot Mendekati Kedaluwarsa</div>
          <div className="text-lg font-extrabold">{expiring.length} lot</div>
        </div>
      </div>

      {suggestions.length > 0 && (
        <Card title="Peringatan stok menipis (dari aturan reorder)">
          <div className="space-y-2">
            {suggestions.map(s => (
              <div key={s.id} className="flex items-center justify-between gap-2 text-[13px]">
                <span className="flex items-center gap-1.5"><Icon as={TriangleAlert} size="sm" className="text-amber-600"/><b>{s.productName}</b> — stok {s.currentStock} (min {s.minQty})</span>
                <span className="text-muted-foreground">Saran pesan: <b className="text-foreground">{s.suggestedQty}</b>{s.supplierName ? ` · ${s.supplierName}` : ''}</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card title="Daftar produk">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Produk</TableHead><TableHead>Harga</TableHead>{isPrint && <TableHead>Dimensi</TableHead>}{isRental && <TableHead>Sewa</TableHead>}<TableHead>Stok</TableHead><TableHead>Gudang</TableHead><TableHead>Lot / Kedaluwarsa</TableHead><TableHead>Nilai Stok (AVCO)</TableHead><TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredProducts.map(p => {
              const pLots = lotsOf(p.id)
              const byWh = getStockByWarehouse(p.id)
              const rule = rules.find(r => r.productId === p.id)
              const minQty = rule ? rule.minQty : (p.minStock || 0)
              const low = p.stock <= minQty
              return (
                <TableRow key={p.id}>
                  <TableCell><b>{p.name}</b></TableCell>
                  <TableCell>{rp(effPrice(p))}{p.discount > 0 && <s className="text-muted-foreground text-[11px] ml-1.5">{rp(p.price)}</s>}{p.lengthM && p.widthM ? <span className="text-muted-foreground text-[11px]"> /m²</span> : ''}</TableCell>
                  {isPrint && <TableCell>{p.lengthM && p.widthM ? <span>{String(p.lengthM).replace('.', ',')} × {String(p.widthM).replace('.', ',')} m</span> : <span className="text-muted-foreground text-[12px]">—</span>}</TableCell>}
                  {isRental && <TableCell>{p.rentalRate > 0 ? <span>{rp(p.rentalRate)}/hari{p.rentalDeposit > 0 ? <> · dep {rp(p.rentalDeposit)}</> : ''}</span> : <span className="text-muted-foreground text-[12px]">Tidak disewakan</span>}</TableCell>}
                  <TableCell>{p.stock}</TableCell>
                  <TableCell>
                    {pLots.length === 0
                      ? <span className="text-muted-foreground text-[12px]">Belum ada lot</span>
                      : Object.entries(byWh).map(([wid, qty]) => (
                          <div key={wid} className="text-[12px]">{warehouseName(wid)}: <b>{qty}</b></div>
                        ))}
                  </TableCell>
                  <TableCell>
                    {pLots.length === 0
                      ? <span className="text-muted-foreground text-[12px]">—</span>
                      : pLots.slice(0, 3).map(l => {
                          const exp = l.expiryDate ? new Date(l.expiryDate) : null
                          const daysLeft = exp ? Math.ceil((exp - new Date()) / 86400000) : null
                          const warn = daysLeft !== null && daysLeft <= 30
                          return (
                            <div key={l.id} className="text-[12px]">
                              {l.lotNumber}{l.serialNumber ? ` / SN ${l.serialNumber}` : ''} · {l.qty}
                              {exp && <span className={warn ? 'text-red-600 font-semibold' : 'text-muted-foreground'}> · exp {exp.toLocaleDateString('id-ID')}{warn ? ` (${daysLeft < 0 ? 'kedaluwarsa' : daysLeft + ' hari lagi'})` : ''}</span>}
                            </div>
                          )
                        })}
                    {pLots.length > 3 && <div className="text-[11px] text-muted-foreground">+{pLots.length - 3} lot lagi</div>}
                  </TableCell>
                  <TableCell>{rp(getProductStockValue(p.id, db))}</TableCell>
                  <TableCell>{low ? <Badge variant="destructive" className="gap-1"><Icon as={TriangleAlert} size="sm" strokeWidth={1.5}/> Restock</Badge> : <Badge variant="success" className="gap-1"><Icon as={CheckCircle2} size="sm" strokeWidth={1.5}/> Aman</Badge>}</TableCell>
                </TableRow>
              )
            })}
            {filteredProducts.length === 0 && (
              <TableRow><TableCell colSpan={isPrint || isRental ? 8 : 7} className="text-center text-muted-foreground text-[13px] py-6">{q ? `Tidak ada produk cocok "${q}".` : 'Tidak ada produk di gudang ini.'}</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
      <form onSubmit={add} className="mt-4 bg-white border border-line rounded-2xl p-5 flex flex-wrap gap-2.5 items-end">
        <Input label="Nama" value={form.name} onChange={e => setForm({...form, name: e.target.value})} required/>
        <Input label="Harga" type="number" value={form.price} onChange={e => setForm({...form, price: e.target.value})} required/>
        <Input label="Stok" type="number" value={form.stock} onChange={e => setForm({...form, stock: e.target.value})} required/>
        <Input label="Min. stok" type="number" value={form.minStock} onChange={e => setForm({...form, minStock: e.target.value})}/>
        {isPrint && <>
          <Input label="Panjang (m)" type="text" inputMode="decimal" value={form.lengthM} onChange={e => setForm({...form, lengthM: e.target.value})} />
          <Input label="Lebar (m)" type="text" inputMode="decimal" value={form.widthM} onChange={e => setForm({...form, widthM: e.target.value})} />
        </>}
        {isRental && <>
          <Input label="Tarif sewa /hari (Rp)" type="number" min="0" value={form.rentalRate} onChange={e => setForm({...form, rentalRate: e.target.value})} />
          <Input label="Deposit (Rp)" type="number" min="0" value={form.rentalDeposit} onChange={e => setForm({...form, rentalDeposit: e.target.value})} />
        </>}
        <Button size="sm" type="submit" className="gap-1.5"><Icon as={PackagePlus} size="sm" strokeWidth={1.5}/> Tambah produk</Button>
      </form>
      <p className="text-[11.5px] text-muted-foreground mt-3 flex items-center gap-1.5"><Icon as={Warehouse} size="sm"/> Kelola gudang, lokasi & pindah stok di halaman Gudang. <Icon as={Clock} size="sm"/> Lot & kedaluwarsa di halaman Lot.</p>
        </TabsContent>

        <TabsContent value="log" className="mt-0">
          <p className="text-[13px] text-muted-foreground mb-4">Setiap barang masuk & keluar tercatat di sini — siapa yang menambah, mengirim, mengubah, atau memindahkan barang, lengkap dengan stok lama → baru dan dokumennya.</p>
          <StockMovesList compact />
          <p className="text-[12px] text-muted-foreground mt-3">Lihat tampilan lengkap dengan statistik di halaman <Link to="/admin/jejak-stok" className="text-blue-600 underline font-semibold">Jejak Stok</Link>.</p>
        </TabsContent>
      </Tabs>
    </div>
  )
}
export function Input({label,...props}) {
  return (
    <label className="flex flex-col gap-1">
      <Label>{label}</Label>
      <ShadInput className="w-36 h-9 text-[13px]" {...props}/>
    </label>
  )
}
