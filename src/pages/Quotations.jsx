import { useState, useMemo } from 'react'
import { loadDB, rp, ppnRateOf, formatPpnRate } from '../lib/store.js'
import { Card } from './Dashboard.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { toast } from '../components/ui/use-toast.jsx'
import {
  getQuotations, getPricelists, createQuotation, setQuotationStatus, setQuotationOwner,
  convertQuotationToSO, priceForProduct, calcTotals, todayISO, addDaysISO,
} from '../lib/crm.js'
import OwnerAssign, { ownerOf, needsOwner } from '../components/OwnerAssign.jsx'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import { Input as ShadInput } from '@/components/ui/input.jsx'
import { ScanBarcode } from 'lucide-react'
import { BarcodeScannerModal } from '../components/BarcodeScannerModal.jsx'

export default function Quotations() {
  const [db] = useState(loadDB())
  const [quotes, setQuotes] = useState(getQuotations())
  const pricelists = getPricelists()
  const [customerId, setCustomerId] = useState('')
  const [pricelistId, setPricelistId] = useState(pricelists[0]?.id || '')
  const [validUntil, setValidUntil] = useState(addDaysISO(todayISO(), 14))
  const [taxOn, setTaxOn] = useState(db.settings?.ppnOn || false)
  const [lines, setLines] = useState([])
  const [pickProduct, setPickProduct] = useState('')
  const [pickQty, setPickQty] = useState(1)
  const [q, setQ] = useState('')
  const [scanning, setScanning] = useState(false)
  const [onlyNoOwner, setOnlyNoOwner] = useState(false) // filter: hanya yang belum ada pemilik
  const handleScan = (code) => { setQ(code); setScanning(false) } // hasil scan masuk ke kolom pencarian, seperti ketikan manual
  const noOwnerCount = quotes.filter(qt => !ownerOf(db.customers, qt)).length
  const shownQuotes = quotes.filter(qt => {
    if (onlyNoOwner && ownerOf(db.customers, qt)) return false
    const v = q.toLowerCase().trim()
    if (!v) return true
    return [qt.number, qt.customerName, ...(qt.lines || []).map(l => l.name)]
      .some(x => (x || '').toLowerCase().includes(v))
  })

  const pricelist = pricelists.find(p => p.id === pricelistId) || pricelists[0]
  const customer = db.customers.find(c => c.id === customerId)

  const totals = useMemo(() => calcTotals(lines, taxOn), [lines, taxOn])

  const addLine = () => {
    const p = db.products.find(x => x.id === pickProduct)
    if (!p) { toast({ title: 'Pilih produk dulu', variant: 'destructive' }); return }
    const price = priceForProduct(p, pricelist)
    const existing = lines.find(l => l.productId === p.id)
    if (existing) {
      setLines(lines.map(l => l.productId === p.id ? { ...l, qty: l.qty + Number(pickQty) } : l))
    } else {
      setLines([...lines, { productId: p.id, name: p.name, qty: Number(pickQty) || 1, price, discount: 0 }])
    }
  }

  const submit = e => {
    e.preventDefault()
    if (!customer) { toast({ title: 'Pilih pelanggan dulu', variant: 'destructive' }); return }
    if (!lines.length) { toast({ title: 'Tambahkan minimal 1 produk', variant: 'destructive' }); return }
    const q = createQuotation({
      customerId: customer.id, customerName: customer.name,
      pricelistId: pricelist?.id, validUntil, taxOn, lines,
    })
    setQuotes(getQuotations())
    setLines([]); setCustomerId('')
    toast({ title: `Quotation ${q.number} dibuat`, description: `${customer.name} · ${rp(q.total)}` })
  }

  const toSO = q => {
    const so = convertQuotationToSO(q.id)
    if (so) { setQuotes(getQuotations()); toast({ title: `Jadi Sales Order ${so.number}`, description: rp(so.total) }) }
    else toast({ title: 'Quotation sudah pernah dikonversi', variant: 'destructive' })
  }

  // Tetapkan pemilik record lawas tanpa customerId (2026-12-10, audit toko-7
  // TK7-C7-F1): nama yang cocok 2+ pelanggan tidak bisa di-backfill, jadi
  // admin memilih pemiliknya di sini. setQuotationOwner menyimpan lewat
  // saveDB (ikut sinkron seperti field lain); portal langsung mengenalinya
  // lewat ownsRecord (hanya customerId). Backfill tidak diubah.
  const assignOwner = (qt, customerId) => {
    const next = setQuotationOwner(qt.id, customerId)
    if (!next) { toast({ title: 'Pemilik tidak bisa ditetapkan', description: 'Quotation atau pelanggan tidak ditemukan.', variant: 'destructive' }); return }
    setQuotes(getQuotations())
    const owner = db.customers.find(c => c.id === customerId)
    toast({ title: `Pemilik ${qt.number} ditetapkan`, description: `${owner?.name || ''} kini bisa melihat quotation ini di portal pelanggan.` })
  }

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <h1 className="font-disp text-lg md:text-xl font-extrabold mb-1">Quotation (Penawaran)</h1>
      <p className="text-muted-foreground text-[13px] mb-6">Buat penawaran dari produk nyata. Harga mengikuti pricelist pelanggan, dan penawaran bisa langsung jadi Sales Order.</p>

      <Card title="Buat quotation baru">
        <form onSubmit={submit} className="space-y-3">
          <div className="flex flex-wrap gap-2.5 items-end">
            <label className="flex flex-col gap-1 text-[13px]">Pelanggan
              <Select value={(customerId) || '__all__'} onValueChange={v => setCustomerId((v === '__all__' ? '' : v))}>
                <SelectTrigger className="h-9 w-52 rounded-xl border border-line bg-white px-2 text-[13px]"><SelectValue placeholder="— Pilih pelanggan —" /></SelectTrigger>
                <SelectContent>
                <SelectItem value="__all__">— Pilih pelanggan —</SelectItem>
                  {db.customers.map(c => <SelectItem key={c.id} value={c.id}>{c.name} ({c.phone || 'tanpa HP'})</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
            <label className="flex flex-col gap-1 text-[13px]">Pricelist
              <Select value={pricelistId} onValueChange={v => setPricelistId(v)}>
                <SelectTrigger className="h-9 w-44 rounded-xl border border-line bg-white px-2 text-[13px]"><SelectValue placeholder="Pilih" /></SelectTrigger>
                <SelectContent>
                {pricelists.map(p => <SelectItem key={p.id} value={p.id}>{p.name}{p.adjustment ? ` (${p.adjustment}%)` : ''}</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
            <Input label="Berlaku sampai" type="date" value={validUntil} onChange={e => setValidUntil(e.target.value)} />
            <label className="flex items-center gap-2 text-[13px] h-9">
              <input type="checkbox" checked={taxOn} onChange={e => setTaxOn(e.target.checked)} /> PPN {formatPpnRate(ppnRateOf(db.settings))}%
            </label>
          </div>

          <div className="flex flex-wrap gap-2.5 items-end">
            <label className="flex flex-col gap-1 text-[13px]">Produk
              <Select value={(pickProduct) || '__all__'} onValueChange={v => setPickProduct((v === '__all__' ? '' : v))}>
                <SelectTrigger className="h-9 w-64 rounded-xl border border-line bg-white px-2 text-[13px]"><SelectValue placeholder="— Pilih produk —" /></SelectTrigger>
                <SelectContent>
                <SelectItem value="__all__">— Pilih produk —</SelectItem>
                  {db.products.map(p => <SelectItem key={p.id} value={p.id}>{p.name} — {rp(priceForProduct(p, pricelist))} (stok {p.stock})</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
            <Input label="Qty" type="number" min="1" value={pickQty} onChange={e => setPickQty(e.target.value)} />
            <Button size="sm" type="button" onClick={addLine}>Tambah Produk</Button>
          </div>

          {lines.length > 0 && (
            <div className="border border-line rounded-2xl p-3 space-y-2 text-[13px]">
              {lines.map((l, i) => (
                <div key={l.productId} className="flex flex-wrap items-center gap-2">
                  <b className="flex-1">{l.name}</b>
                  <span>{rp(l.price)} ×</span>
                  <ShadInput type="number" min="1" className="w-16 h-8 rounded-lg border border-line px-2 text-[13px]" value={l.qty} onChange={e => setLines(lines.map((x, j) => j === i ? { ...x, qty: Number(e.target.value) || 0 } : x))} />
                  <span>diskon</span>
                  <ShadInput type="number" min="0" className="w-24 h-8 rounded-lg border border-line px-2 text-[13px]" placeholder="Rp" value={l.discount || ''} onChange={e => setLines(lines.map((x, j) => j === i ? { ...x, discount: Number(e.target.value) || 0 } : x))} />
                  <b>{rp(l.price * l.qty - (l.discount || 0))}</b>
                  <Button type="button" variant="secondary" size="sm" onClick={() => setLines(lines.filter((_, j) => j !== i))} className="h-7 rounded-full bg-coral-soft text-coral">Hapus</Button>
                </div>
              ))}
              <div className="flex justify-end gap-4 pt-2 border-t border-line">
                <span>Subtotal {rp(totals.subtotal)}</span>
                {taxOn && <span>PPN {rp(totals.tax)}</span>}
                <b>Total {rp(totals.total)}</b>
              </div>
            </div>
          )}
          <Button size="sm" type="submit">Simpan Quotation</Button>
        </form>
      </Card>

      <div className="relative mt-4 mb-4 max-w-md">
        <ShadInput value={q} onChange={e => setQ(e.target.value)} placeholder="Cari nomor quotation / pelanggan / produk…" className="h-9 text-[13px] pr-10" />
        <Button variant="ghost" size="icon" onClick={() => setScanning(true)} className="absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8" title="Scan Barcode" aria-label="Scan barcode">
          <ScanBarcode className="w-4 h-4" />
        </Button>
      </div>
      <label className="flex items-center gap-1.5 text-[12px] mb-4">
        <input type="checkbox" checked={onlyNoOwner} onChange={e => setOnlyNoOwner(e.target.checked)} />
        Hanya yang belum ada pemilik ({noOwnerCount})
      </label>
      {scanning && <BarcodeScannerModal onScan={handleScan} onClose={() => setScanning(false)} />}

      <div className="mt-4 bg-white border border-line rounded-2xl p-5">
        {shownQuotes.length === 0 && <p className="text-muted-foreground text-[13px]">{q ? 'Tidak ada quotation yang cocok dengan pencarian.' : onlyNoOwner ? 'Tidak ada quotation yang belum punya pemilik.' : 'Belum ada quotation. Buat yang pertama di atas.'}</p>}
        {shownQuotes.map(q => (
          <div key={q.id} className="py-3 border-b border-[#EEF1EB] last:border-0 text-[13px]">
            <div className="flex flex-wrap items-center gap-3">
              <b className="font-disp">{q.number}</b>
              <span>{q.customerName}</span>
              <Badge variant={q.status === 'Converted' ? 'default' : q.status === 'Sent' ? 'secondary' : 'outline'}>{q.status}</Badge>
              {!ownerOf(db.customers, q) && <Badge variant="outline" className="text-[11px] text-amber-700 border-amber-300">Belum ada pemilik</Badge>}
              <span className="text-muted-foreground">berlaku s.d. {q.validUntil}{q.validUntil < todayISO() && q.status !== 'Converted' ? ' (kedaluwarsa)' : ''}</span>
              <b className="ml-auto">{rp(q.total)}</b>
              {q.status === 'Draft' && <Button size="sm" variant="outline" onClick={() => { setQuotationStatus(q.id, 'Sent'); setQuotes(getQuotations()) }}>Kirim</Button>}
              {q.status === 'Sent' && <Button size="sm" variant="outline" onClick={() => { setQuotationStatus(q.id, 'Draft'); setQuotes(getQuotations()) }}>Tarik Kembali</Button>}
              {(q.status === 'Draft' || q.status === 'Sent') && <Button size="sm" onClick={() => toSO(q)}>Jadi Sales Order</Button>}
              {q.salesOrderId && <span className="text-muted-foreground text-[12px]">→ SO dibuat</span>}
            </div>
            <div className="text-muted-foreground text-[12px] mt-1">
              {q.lines.map(l => `${l.name} ×${l.qty}`).join(', ')}
            </div>
            {needsOwner(db.customers, q, 'customerName') && (
              <div className="mt-2">
                <OwnerAssign customers={db.customers} currentOwnerId={q.customerId} onAssign={(cid) => assignOwner(q, cid)} />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
