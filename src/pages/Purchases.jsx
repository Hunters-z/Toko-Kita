import { useState } from 'react'
import { Link } from 'react-router-dom'
import { loadDB, saveDB, rp, uid } from '../lib/store.js'
import { logAction } from '../lib/audit.js'
import { Card } from './Dashboard.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Truck, X, Plus, Download, PackageCheck, Send, CheckCircle2, Ban, ScanBarcode } from 'lucide-react'
import { BarcodeScannerModal } from '../components/BarcodeScannerModal.jsx'
import {
  normalizePO, derivePOStatus, receivePO, sendPO, cancelPO, completePO,
  cheapestPriceFor, listSalesOrders,
} from '../lib/purchase.js'
import { nextNumber } from '../lib/crm.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import { Input } from '@/components/ui/input.jsx'

const STATUS_VARIANT = {
  'Draft': 'outline',
  'Terkirim': 'secondary',
  'Diterima Sebagian': 'warning',
  'Diterima Penuh': 'success',
  'Selesai': 'default',
  'Dibatalkan': 'destructive',
}

export default function Purchases() {
  const [db, setDb] = useState(() => {
    const loaded = loadDB()
    const purchases = (loaded.purchases || []).map(normalizePO)
    const changed = purchases.some((p, i) => JSON.stringify(p) !== JSON.stringify(loaded.purchases[i]))
    if (changed) { const next = { ...loaded, purchases }; saveDB(next); return next }
    return loaded
  })
  const [supplierId, setSupplierId] = useState('')
  const [lines, setLines] = useState([]) // {productId, qty, cost}
  const [isDropship, setIsDropship] = useState(false)
  const [salesOrderId, setSalesOrderId] = useState('')
  const [receiveFor, setReceiveFor] = useState(null) // po id yang sedang diterima
  const [receiveQty, setReceiveQty] = useState({}) // productId -> qty
  const [receiveNote, setReceiveNote] = useState('')
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [scanning, setScanning] = useState(false)
  const handleScan = (code) => { setQ(code); setScanning(false) } // hasil scan masuk ke kolom pencarian, seperti ketikan manual

  const salesOrders = listSalesOrders()
  const addLine = () => setLines(l => [...l, { productId: db.products[0]?.id || '', qty: 1, cost: 0 }])
  const setLine = (i, k, v) => setLines(l => l.map((x, j) => j === i ? { ...x, [k]: v } : x))
  const cheapestHint = productId => {
    const best = cheapestPriceFor(productId)
    if (!best) return null
    const s = db.suppliers.find(x => x.id === best.supplierId)
    return `Termurah: ${rp(best.price)}${s ? ` dari ${s.name}` : ''}${best.minQty > 1 ? ` (min. ${best.minQty})` : ''}`
  }

  const saveDraft = () => {
    if (!lines.length) return
    // Nomor PO dari counter persisten prefix 'PO' (terpisah dari QUO/SO/DO/INV).
    // nextNumber menulis counter lewat saveDB — panggil DULU, baru re-base ke
    // DB segar, supaya saveDB(db2) di bawah tidak menimpa counter yang baru naik.
    const number = nextNumber('PO', loadDB().purchases)
    const po = {
      id: uid('po'), number, supplierId, date: new Date().toISOString().slice(0, 10),
      items: lines.map(l => ({ productId: l.productId, qty: +l.qty, cost: +l.cost, receivedQty: 0 })),
      total: lines.reduce((s, l) => s + l.qty * l.cost, 0),
      status: 'Draft', isDropship, salesOrderId: isDropship ? salesOrderId : '', notes: '',
    }
    // Re-base ke DB segar (pola POS/Invoices): db state bisa basi —
    // menyimpan snapshot mount-time akan menimpa perubahan modul lain.
    const fresh = loadDB()
    const db2 = { ...fresh, purchases: [...fresh.purchases, po] }
    saveDB(db2); setDb(db2); setLines([]); setIsDropship(false); setSalesOrderId('')
    logAction({
      action: 'buat', entity: 'pembelian', entityId: po.id,
      detail: `PO ${number} dibuat untuk ${sname(supplierId)}${isDropship ? ' (dropship)' : ''} · total ${rp(po.total)} · ${po.items.map(l => `${l.qty}× ${pname(l.productId)}`).join(', ')}`,
      before: null,
      after: { nomor: number, pemasok: sname(supplierId), total: po.total, status: 'Draft', item: po.items.map(l => `${l.qty}× ${pname(l.productId)}`) },
    })
  }

  // Re-base ke DB segar (pola POS/Invoices): sendPO/cancelPO/completePO
  // menulis dari DB yang diterimanya — beri DB terbaru, bukan state
  // mount-time, supaya perubahan modul lain tidak tertimpa.
  const doSend = poId => { const fresh = loadDB(); const db2 = sendPO(fresh, poId); saveDB(db2); setDb(db2) }
  const doCancel = poId => { const fresh = loadDB(); const db2 = cancelPO(fresh, poId); saveDB(db2); setDb(db2) }
  const doComplete = poId => { const fresh = loadDB(); const db2 = completePO(fresh, poId); saveDB(db2); setDb(db2) }

  const openReceive = po => {
    const init = {}
    po.items.forEach(l => { init[l.productId] = Math.max(0, l.qty - (l.receivedQty || 0)) })
    setReceiveQty(init); setReceiveNote(''); setReceiveFor(po.id); setError('')
  }
  const doReceive = po => {
    try {
      const receivedLines = po.items.map(l => ({ productId: l.productId, qty: +receiveQty[l.productId] || 0 }))
      // Re-base ke DB segar (pola POS/Invoices): receivePO menulis stok +
      // stock move dari DB yang diterimanya — beri DB terbaru.
      const fresh = loadDB()
      const { db: db2 } = receivePO(fresh, po.id, receivedLines, { note: receiveNote })
      saveDB(db2); setDb(db2); setReceiveFor(null); setError('')
    } catch (e) { setError(e.message) }
  }

  const sname = id => db.suppliers.find(s => s.id === id)?.name || 'Umum'
  const pname = id => db.products.find(p => p.id === id)?.name || 'Produk'
  const shownPurchases = db.purchases.filter(po => {
    const v = q.toLowerCase().trim()
    if (!v) return true
    return [po.number, po.id, sname(po.supplierId), ...po.items.map(l => pname(l.productId))]
      .some(x => (x || '').toLowerCase().includes(v))
  })
  const soLabel = id => {
    const so = salesOrders.find(o => o.id === id)
    return so ? `${so.id} — ${so.customer || so.name || ''}` : id
  }

  return (
    <div className="p-4 md:p-7 max-w-6xl mx-auto">
      <div className="flex items-center gap-2.5 mb-4">
        <Icon as={Truck} size="lg" className="text-hero" />
        <h1 className="font-disp text-lg md:text-xl font-semibold">Pembelian</h1>
      </div>
      <p className="text-muted-foreground text-[13px] -mt-2 mb-4">
        Alur: Draft → Terkirim → Diterima Sebagian/Penuh → Selesai. Stok baru masuk saat barang diterima, bukan saat PO dibuat.
      </p>
      <Card title="Buat Purchase Order (PO)">
        <div className="form-grid mb-3">
          <div>
            <label className="form-label block mb-1.5">Pemasok</label>
            <Select value={(supplierId) || '__all__'} onValueChange={v => setSupplierId((v === '__all__' ? '' : v))}>
              <SelectTrigger className="w-52"><SelectValue placeholder="Pilih pemasok" /></SelectTrigger>
              <SelectContent>
              <SelectItem value="__all__">Pilih pemasok</SelectItem>
                {db.suppliers.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <Button size="sm" variant="secondary" onClick={addLine} className="gap-1.5"><Icon as={Plus} size="sm" strokeWidth={1.5} /> Barang</Button>
          <label className="flex items-center gap-1.5 text-[13px] font-semibold">
            <input type="checkbox" checked={isDropship} onChange={e => setIsDropship(e.target.checked)} /> Dropship
          </label>
          {isDropship && (
            <div>
              <label className="form-label block mb-1.5">Sales Order pelanggan</label>
              <Select value={(salesOrderId) || '__all__'} onValueChange={v => setSalesOrderId((v === '__all__' ? '' : v))}>
                <SelectTrigger className="w-64"><SelectValue placeholder="Pilih sales order" /></SelectTrigger>
                <SelectContent>
                <SelectItem value="__all__">Pilih sales order</SelectItem>
                  {salesOrders.map(o => <SelectItem key={o.id} value={o.id}>{o.id} — {o.customer || o.name || ''}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
        {isDropship && <p className="text-[12px] text-muted-foreground mb-2">PO dropship: saat diterima, barang langsung tercatat terkirim ke pelanggan dan tidak masuk stok.</p>}
        {lines.map((l, i) => (
          <div key={i} className="mb-3 grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_2.5rem] items-end gap-3 rounded-xl border border-line p-3 sm:grid-cols-[minmax(0,1fr)_6rem_9rem_2.5rem]">
            <div className="col-span-3 min-w-0 sm:col-span-1">
              <label className="form-label mb-1.5 block">Barang</label>
              <Select value={l.productId} onValueChange={v => setLine(i, 'productId', v)}>
                <SelectTrigger className="w-full min-w-0"><SelectValue placeholder="Pilih barang" /></SelectTrigger>
                <SelectContent>
                {db.products.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-0">
              <label className="form-label mb-1.5 block">Qty</label>
              <Input className="w-full min-w-0" type="number" min="1" value={l.qty} onChange={e => setLine(i, 'qty', e.target.value)} placeholder="Qty" />
            </div>
            <div className="min-w-0">
              <label className="form-label mb-1.5 block">Harga beli (Rp)</label>
              <Input className="w-full min-w-0" type="number" min="0" value={l.cost} onChange={e => setLine(i, 'cost', e.target.value)} placeholder="Harga beli" />
            </div>
            <Button variant="ghost" size="icon" onClick={() => setLines(lines.filter((_, j) => j !== i))} aria-label="Hapus baris" title="Hapus baris" className="h-10 w-10 shrink-0 justify-self-end text-coral"><Icon as={X} size="sm" strokeWidth={1.5} /></Button>
            {cheapestHint(l.productId) && <span className="col-span-3 text-[11px] text-muted-foreground sm:col-span-4">{cheapestHint(l.productId)}</span>}
          </div>
        ))}
        <Button size="sm" onClick={saveDraft} disabled={!lines.length}>Simpan sebagai Draft ({rp(lines.reduce((s, l) => s + l.qty * l.cost, 0))})</Button>
      </Card>
      <Card title="Riwayat pembelian">
        {scanning && <BarcodeScannerModal onScan={handleScan} onClose={() => setScanning(false)} />}
        <div className="relative mb-3 max-w-md">
          <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Cari pemasok / produk / PO…" className="h-11 text-sm pl-4 pr-12 rounded-xl" />
          <Button variant="ghost" size="icon" onClick={() => setScanning(true)} className="absolute right-1.5 top-1/2 -translate-y-1/2 h-9 w-9 rounded-lg text-slate-500 hover:text-blue-600" title="Scan Barcode" aria-label="Scan barcode">
            <Icon as={ScanBarcode} size="sm" />
          </Button>
        </div>
        {!db.purchases.length && <p className="text-muted-foreground text-[13px]">Belum ada pembelian.</p>}
        {db.purchases.length > 0 && shownPurchases.length === 0 && <p className="text-muted-foreground text-[13px]">Tidak ada pembelian yang cocok dengan pencarian.</p>}
        {shownPurchases.slice().reverse().map(po => {
          const status = derivePOStatus(po)
          const receiving = receiveFor === po.id
          const canReceive = status === 'Terkirim' || status === 'Diterima Sebagian'
          return (
            <div key={po.id} className="py-3 border-b border-line last:border-0">
              <div className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-full bg-card2 grid place-items-center"><Icon as={Download} size="md" /></span>
                <div>
                  <b className="text-[13px]">{sname(po.supplierId)}</b>
                  {po.isDropship && <span className="pill bg-ocean-soft text-ocean-ink ml-2">Dropship{po.salesOrderId ? ` → ${soLabel(po.salesOrderId)}` : ''}</span>}
                  <div className="text-[11px] text-muted-foreground">{po.number || po.id.slice(0, 10)} · {po.date} · {po.items.length} item{po.rfqId ? ` · dari RFQ ${po.rfqId.slice(0, 10)}` : ''}</div>
                </div>
                <b className="ml-auto text-[13px]">{rp(po.total)}</b>
                <Badge variant={STATUS_VARIANT[status] || 'outline'}>{status}</Badge>
              </div>
              <div className="mt-2 ml-12 space-y-1">
                {po.items.map(l => (
                  <div key={l.productId} className="flex items-center gap-2 text-[12px]">
                    <span className="flex-1">{pname(l.productId)}</span>
                    <span className="text-muted-foreground">Dipesan {l.qty} · Diterima {l.receivedQty || 0}</span>
                    <span className="w-24 h-1.5 rounded bg-card2 overflow-hidden"><span className="block h-full bg-lime" style={{ width: `${l.qty ? Math.min(100, ((l.receivedQty || 0) / l.qty) * 100) : 0}%` }} /></span>
                    <span className="text-muted-foreground w-20 text-right">{rp(l.cost)} / pcs</span>
                  </div>
                ))}
              </div>
              <div className="mt-2 ml-12 flex flex-wrap gap-2">
                {status === 'Draft' && <Button size="sm" variant="secondary" onClick={() => doSend(po.id)} className="gap-1.5"><Icon as={Send} size="sm" /> Kirim PO</Button>}
                {canReceive && !receiving && <Button size="sm" onClick={() => openReceive(po)} className="gap-1.5"><Icon as={PackageCheck} size="sm" /> Terima Barang</Button>}
                {status === 'Diterima Penuh' && <Button size="sm" variant="secondary" onClick={() => doComplete(po.id)} className="gap-1.5"><Icon as={CheckCircle2} size="sm" /> Tandai Selesai</Button>}
                {(status === 'Draft' || status === 'Terkirim') && <Button size="sm" variant="outline" onClick={() => doCancel(po.id)} className="gap-1.5"><Icon as={Ban} size="sm" /> Batalkan</Button>}
                {(status === 'Diterima Sebagian' || status === 'Diterima Penuh' || status === 'Selesai') && (
                  <Button size="sm" variant="outline" asChild><Link to="/admin/tagihan-pemasok">Buat Tagihan</Link></Button>
                )}
              </div>
              {receiving && (
                <div className="mt-3 ml-12 p-3 rounded-xl bg-card2">
                  <b className="text-[13px]">Terima barang {po.isDropship ? '(dropship: langsung ke pelanggan, tanpa masuk stok)' : '(stok masuk)'}</b>
                  {po.items.map(l => {
                    const remaining = Math.max(0, l.qty - (l.receivedQty || 0))
                    return (
                      <div key={l.productId} className="flex flex-wrap items-center gap-2 mt-2 text-[13px]">
                        <span className="flex-1 min-w-32">{pname(l.productId)}</span>
                        <span className="text-muted-foreground text-[12px]">Sisa {remaining}</span>
                        <Input className="w-20" type="number" min="0" max={remaining} value={receiveQty[l.productId] ?? 0} onChange={e => setReceiveQty(q => ({ ...q, [l.productId]: Math.min(remaining, Math.max(0, +e.target.value || 0)) }))} />
                      </div>
                    )
                  })}
                  <Input className="w-full mt-2" placeholder="Catatan penerimaan (opsional)" value={receiveNote} onChange={e => setReceiveNote(e.target.value)} />
                  {error && <p className="text-coral text-[12px] mt-2">{error}</p>}
                  <div className="flex gap-2 mt-2">
                    <Button size="sm" onClick={() => doReceive(po)}>Simpan Penerimaan</Button>
                    <Button size="sm" variant="outline" onClick={() => setReceiveFor(null)}>Batal</Button>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </Card>
    </div>
  )
}
