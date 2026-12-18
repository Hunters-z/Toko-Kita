import { useState } from 'react'
import { rp } from '../lib/store.js'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { toast } from '../components/ui/use-toast.jsx'
import { DELIVERY_STATUSES, getDeliveries, setDeliveryStatus } from '../lib/crm.js'
import { Input as ShadInput } from '@/components/ui/input.jsx'
import { ScanBarcode } from 'lucide-react'
import { BarcodeScannerModal } from '../components/BarcodeScannerModal.jsx'

export default function Deliveries() {
  const [deliveries, setDeliveries] = useState(getDeliveries())
  const [filter, setFilter] = useState('Semua')
  const [q, setQ] = useState('')
  const [scanning, setScanning] = useState(false)
  const handleScan = (code) => { setQ(code); setScanning(false) } // hasil scan masuk ke kolom pencarian, seperti ketikan manual

  const shown = filter === 'Semua' ? deliveries : deliveries.filter(d => d.status === filter)
  const filtered = shown.filter(d => {
    const v = q.toLowerCase().trim()
    if (!v) return true
    return [d.number, d.customerName, d.salesOrderNumber, ...(d.lines || []).map(l => l.name)]
      .some(x => (x || '').toLowerCase().includes(v))
  })

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto">
      <h1 className="font-disp text-lg md:text-xl font-semibold mb-1">Delivery Order</h1>
      <p className="text-muted-foreground text-[13px] mb-6">Daftar pengiriman dari Sales Order. Delivery dibuat dari halaman Sales Order (termasuk kirim sebagian); dropship tidak mengeluarkan stok.</p>

      <div className="flex flex-wrap gap-2 mb-4">
        {['Semua', ...DELIVERY_STATUSES].map(f => (
          <Button key={f} variant={filter === f ? 'default' : 'outline'} size="sm" onClick={() => setFilter(f)} className={'h-8 rounded-full px-3 text-xs ' + (filter === f ? 'bg-ocean text-white' : 'bg-white border border-line')}>{f}</Button>
        ))}
      </div>

      <div className="relative mt-5 mb-5 max-w-md">
        <ShadInput value={q} onChange={e => setQ(e.target.value)} placeholder="Cari nomor delivery / SO / pelanggan…" className="h-11 text-sm pl-4 pr-12 rounded-xl" />
        <Button variant="ghost" size="icon" onClick={() => setScanning(true)} className="absolute right-1.5 top-1/2 -translate-y-1/2 h-9 w-9 rounded-lg text-slate-500 hover:text-blue-600" title="Scan Barcode" aria-label="Scan barcode">
          <ScanBarcode className="w-5 h-5" />
        </Button>
      </div>
      {scanning && <BarcodeScannerModal onScan={handleScan} onClose={() => setScanning(false)} />}

      <div className="bg-white border border-line rounded-2xl p-5">
        {filtered.length === 0 && <p className="text-muted-foreground text-[13px]">{q ? 'Tidak ada delivery yang cocok dengan pencarian.' : 'Belum ada delivery. Buat dari halaman Sales Order setelah SO dikonfirmasi.'}</p>}
        {filtered.map(d => (
          <div key={d.id} className="py-3 border-b border-[#E2E8F0] last:border-0 text-[13px]">
            <div className="flex flex-wrap items-center gap-3">
              <b className="font-disp">{d.number}</b>
              <span>{d.customerName}</span>
              <span className="text-muted-foreground">SO {d.salesOrderNumber} · {d.date}</span>
              <Badge variant={d.status === 'Selesai' ? 'default' : d.status === 'Dikirim' ? 'secondary' : 'outline'}>{d.status}</Badge>
              {d.note && <span className="text-muted-foreground">({d.note})</span>}
              <span className="ml-auto flex gap-2">
                {d.status === 'Siap' && <Button size="sm" variant="outline" onClick={() => { setDeliveryStatus(d.id, 'Dikirim'); setDeliveries(getDeliveries()); toast({ title: `${d.number} dikirim` }) }}>Tandai Dikirim</Button>}
                {d.status === 'Dikirim' && <Button size="sm" onClick={() => { setDeliveryStatus(d.id, 'Selesai'); setDeliveries(getDeliveries()); toast({ title: `${d.number} selesai` }) }}>Tandai Selesai</Button>}
              </span>
            </div>
            <div className="text-muted-foreground text-[12px] mt-1">
              {d.lines.map(l => `${l.name} ×${l.qty}`).join(', ')}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
