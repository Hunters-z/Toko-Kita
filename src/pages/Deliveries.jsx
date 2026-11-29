import { useState } from 'react'
import { rp } from '../lib/store.js'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { toast } from '../components/ui/use-toast.jsx'
import { DELIVERY_STATUSES, getDeliveries, setDeliveryStatus } from '../lib/crm.js'

export default function Deliveries() {
  const [deliveries, setDeliveries] = useState(getDeliveries())
  const [filter, setFilter] = useState('Semua')

  const shown = filter === 'Semua' ? deliveries : deliveries.filter(d => d.status === filter)

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <h1 className="font-disp text-lg md:text-xl font-extrabold mb-1">Delivery Order</h1>
      <p className="text-inksoft text-[13px] mb-6">Daftar pengiriman dari Sales Order. Delivery dibuat dari halaman Sales Order (termasuk kirim sebagian); dropship tidak mengeluarkan stok.</p>

      <div className="flex flex-wrap gap-2 mb-4">
        {['Semua', ...DELIVERY_STATUSES].map(f => (
          <Button key={f} variant={filter === f ? 'default' : 'outline'} size="sm" onClick={() => setFilter(f)} className={'h-8 rounded-full px-3 text-xs ' + (filter === f ? 'bg-ocean text-white' : 'bg-white border border-line')}>{f}</Button>
        ))}
      </div>

      <div className="bg-white border border-line rounded-2xl p-5">
        {shown.length === 0 && <p className="text-inksoft text-[13px]">Belum ada delivery. Buat dari halaman Sales Order setelah SO dikonfirmasi.</p>}
        {shown.map(d => (
          <div key={d.id} className="py-3 border-b border-[#EEF1EB] last:border-0 text-[13px]">
            <div className="flex flex-wrap items-center gap-3">
              <b className="font-disp">{d.number}</b>
              <span>{d.customerName}</span>
              <span className="text-inksoft">SO {d.salesOrderNumber} · {d.date}</span>
              <Badge variant={d.status === 'Selesai' ? 'default' : d.status === 'Dikirim' ? 'secondary' : 'outline'}>{d.status}</Badge>
              {d.note && <span className="text-inksoft">({d.note})</span>}
              <span className="ml-auto flex gap-2">
                {d.status === 'Siap' && <Button size="sm" variant="outline" onClick={() => { setDeliveryStatus(d.id, 'Dikirim'); setDeliveries(getDeliveries()); toast({ title: `${d.number} dikirim` }) }}>Tandai Dikirim</Button>}
                {d.status === 'Dikirim' && <Button size="sm" onClick={() => { setDeliveryStatus(d.id, 'Selesai'); setDeliveries(getDeliveries()); toast({ title: `${d.number} selesai` }) }}>Tandai Selesai</Button>}
              </span>
            </div>
            <div className="text-inksoft text-[12px] mt-1">
              {d.lines.map(l => `${l.name} ×${l.qty}`).join(', ')}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
