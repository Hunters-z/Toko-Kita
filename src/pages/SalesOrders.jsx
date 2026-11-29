import { useState } from 'react'
import { rp } from '../lib/store.js'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { toast } from '../components/ui/use-toast.jsx'
import {
  SO_STATUSES, getSalesOrders, updateSalesOrder, createDelivery,
  createInvoiceFromSO, markDropship, todayISO,
} from '../lib/crm.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import { Input as ShadInput } from '@/components/ui/input.jsx'
import { ScanBarcode } from 'lucide-react'
import { BarcodeScannerModal } from '../components/BarcodeScannerModal.jsx'

const SOURCE_LABEL = { pos: 'POS', manual: 'Manual', online: 'Online', quotation: 'Quotation' }

export default function SalesOrders() {
  const [orders, setOrders] = useState(getSalesOrders())
  const [filter, setFilter] = useState('Semua')
  const [q, setQ] = useState('')
  const [scanning, setScanning] = useState(false)
  const handleScan = (code) => { setQ(code); setScanning(false) } // hasil scan masuk ke kolom pencarian, seperti ketikan manual
  const [expanded, setExpanded] = useState(null)
  const [delQty, setDelQty] = useState({})
  const [dp, setDp] = useState({})

  const refresh = () => setOrders(getSalesOrders())

  const shown = filter === 'Semua' ? orders : orders.filter(o => o.source === filter)
  const filtered = shown.filter(o => {
    const v = q.toLowerCase().trim()
    if (!v) return true
    return [o.number, o.customerName, ...(o.lines || []).map(l => l.name)]
      .some(x => (x || '').toLowerCase().includes(v))
  })

  const doDelivery = so => {
    const lines = so.lines.map(l => ({
      ...l,
      qty: Math.min(Number(delQty[`${so.id}:${l.productId}`] ?? (l.qty - (so.deliveredQty?.[l.productId] || 0))), l.qty - (so.deliveredQty?.[l.productId] || 0)),
    })).filter(l => l.qty > 0)
    if (!lines.length) { toast({ title: 'Isi jumlah kirim dulu', variant: 'destructive' }); return }
    const d = createDelivery(so.id, lines)
    if (!d) { toast({ title: 'Jumlah kirim melebihi sisa pesanan', variant: 'destructive' }); return }
    setDelQty({}); refresh()
    toast({ title: `Delivery ${d.number} dibuat`, description: so.dropship ? 'Dropship. Tanpa stok keluar' : 'Stok sudah dikurangi' })
  }

  const doInvoice = so => {
    const dpAmount = Math.max(0, Number(dp[so.id]) || 0)
    if (dpAmount > so.total) { toast({ title: 'DP melebihi total SO', variant: 'destructive' }); return }
    const inv = createInvoiceFromSO(so.id, dpAmount)
    if (!inv) { toast({ title: 'Gagal membuat invoice', variant: 'destructive' }); return }
    setDp({}); refresh()
    toast({
      title: `Invoice ${inv.number} dibuat`,
      description: dpAmount > 0 ? `DP ${rp(dpAmount)} · sisa tagih ${rp(inv.total - dpAmount)}` : `Total ${rp(inv.total)} · status Menunggu`,
    })
  }

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <h1 className="font-disp text-lg md:text-xl font-extrabold mb-1">Sales Order</h1>
      <p className="text-muted-foreground text-[13px] mb-6">Semua pesanan dari Quotation, POS, dan Online, lengkap dengan rincian produk, pengiriman sebagian, dropship, dan invoice.</p>

      <div className="flex flex-wrap gap-2 mb-4">
        {['Semua', 'quotation', 'pos', 'online', 'manual'].map(f => (
          <Button key={f} variant={filter === f ? 'default' : 'outline'} size="sm" className={'h-8 rounded-full px-3 text-xs ' + (filter === f ? 'bg-ocean text-white' : 'bg-white border border-line')} onClick={() => setFilter(f)}>
            {f === 'Semua' ? 'Semua sumber' : SOURCE_LABEL[f]}
          </Button>
        ))}
      </div>

      <div className="relative mb-4 max-w-md">
        <ShadInput value={q} onChange={e => setQ(e.target.value)} placeholder="Cari nomor SO / pelanggan / produk…" className="h-9 text-[13px] pr-10" />
        <Button variant="ghost" size="icon" onClick={() => setScanning(true)} className="absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8" title="Scan Barcode" aria-label="Scan barcode">
          <ScanBarcode className="w-4 h-4" />
        </Button>
      </div>
      {scanning && <BarcodeScannerModal onScan={handleScan} onClose={() => setScanning(false)} />}

      <div className="bg-white border border-line rounded-2xl p-5">
        {filtered.length === 0 && <p className="text-muted-foreground text-[13px]">{q ? 'Tidak ada Sales Order yang cocok dengan pencarian.' : 'Belum ada Sales Order. Buat dari Quotation, atau dari POS (otomatis tercatat saat checkout).'}</p>}
        {filtered.map(so => {
          const remaining = so.lines.map(l => ({ ...l, remaining: l.qty - (so.deliveredQty?.[l.productId] || 0) }))
          const canDeliver = remaining.some(l => l.remaining > 0) && so.status !== 'Cancelled' && so.status !== 'Quotation'
          return (
            <div key={so.id} className="py-3 border-b border-[#EEF1EB] last:border-0 text-[13px]">
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="link" onClick={() => setExpanded(expanded === so.id ? null : so.id)} className="font-disp font-bold p-0 h-auto">
                  {so.number} {expanded === so.id ? '▾' : '▸'}
                </Button>
                <span>{so.customerName}</span>
                <Badge variant="outline">{SOURCE_LABEL[so.source] || so.source}</Badge>
                <Badge variant={so.status === 'Done' ? 'default' : so.status === 'Cancelled' ? 'destructive' : 'secondary'}>{so.status}</Badge>
                <span className="text-muted-foreground">{so.date} · Kirim: {so.deliveryStatus}{so.dropship ? ' (Dropship)' : ''}</span>
                <b className="ml-auto">{rp(so.total)}</b>
              </div>

              {expanded === so.id && (
                <div className="mt-3 ml-1 space-y-3">
                  <div className="border border-line rounded-xl p-3">
                    <b className="text-[12.5px]">Rincian produk</b>
                    {so.lines.map(l => (
                      <div key={l.productId} className="flex gap-3 py-1 text-[12.5px]">
                        <span className="flex-1">{l.name}</span>
                        <span>{rp(l.price)} × {l.qty}</span>
                        {l.discount > 0 && <span className="text-muted-foreground">diskon {rp(l.discount)}</span>}
                        <span className="text-muted-foreground">terkirim {so.deliveredQty?.[l.productId] || 0}</span>
                        <b>{rp(l.price * l.qty - (l.discount || 0))}</b>
                      </div>
                    ))}
                    <div className="flex justify-end gap-4 pt-1 border-t border-line text-[12.5px]">
                      <span>Subtotal {rp(so.subtotal)}</span>
                      {so.tax > 0 && <span>PPN {rp(so.tax)}</span>}
                      <b>Total {rp(so.total)}</b>
                      {so.dpAmount > 0 && <span className="text-emerald-700">DP {rp(so.dpAmount)} · sisa {rp(so.total - so.dpAmount)}</span>}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="text-[12.5px]">Status</label>
                    <Select value={so.status} onValueChange={v => { updateSalesOrder(so.id, { status: v }); refresh() }}>
                      <SelectTrigger className="h-9 rounded-xl border border-line bg-white px-2 text-[13px]"><SelectValue placeholder="Pilih" /></SelectTrigger>
                      <SelectContent>
                      {SO_STATUSES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <label className="flex items-center gap-1.5 text-[12.5px]">
                      <input type="checkbox" checked={!!so.dropship} onChange={e => { markDropship(so.id, e.target.checked); refresh(); toast({ title: e.target.checked ? 'Ditandai dropship. Diteruskan ke pemasok, stok tidak keluar' : 'Dropship dibatalkan' }) }} />
                      Dropship
                    </label>
                  </div>

                  {so.status === 'Quotation' && (
                    <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">SO masih berstatus Quotation — konfirmasi dulu dengan mengubah Status di atas menjadi Confirmed, baru tombol Buat Delivery dan Buat Invoice muncul.</p>
                  )}

                  {canDeliver && (
                    <div className="border border-line rounded-xl p-3">
                      <b className="text-[12.5px]">Kirim sebagian / penuh</b>
                      <div className="flex flex-wrap gap-3 mt-2">
                        {remaining.filter(l => l.remaining > 0).map(l => (
                          <label key={l.productId} className="flex items-center gap-1.5 text-[12.5px]">{l.name} (sisa {l.remaining})
                            <ShadInput type="number" min="0" max={l.remaining} className="w-16 h-8 rounded-lg border border-line px-2 text-[13px]" value={delQty[`${so.id}:${l.productId}`] ?? ''} placeholder={String(l.remaining)} onChange={e => setDelQty({ ...delQty, [`${so.id}:${l.productId}`]: e.target.value })} />
                          </label>
                        ))}
                        <Button size="sm" onClick={() => doDelivery(so)}>Buat Delivery</Button>
                      </div>
                    </div>
                  )}

                  {!so.invoiceId && so.status !== 'Cancelled' && so.status !== 'Quotation' && (
                    <div className="border border-line rounded-xl p-3 flex flex-wrap items-end gap-2.5">
                      <Input label="DP / uang muka (Rp, boleh 0)" type="number" min="0" value={dp[so.id] ?? ''} onChange={e => setDp({ ...dp, [so.id]: e.target.value })} />
                      <Button size="sm" onClick={() => doInvoice(so)}>Buat Invoice</Button>
                      <span className="text-muted-foreground text-[12px]">DP mengurangi sisa tagih invoice.</span>
                    </div>
                  )}
                  {so.invoiceId && <p className="text-muted-foreground text-[12.5px]">Invoice {so.invoiceId} sudah dibuat dari SO ini.</p>}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
