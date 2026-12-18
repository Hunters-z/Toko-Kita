import { useState } from 'react'
import { loadDB, rp } from '../lib/store.js'
import { Card } from './Dashboard.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import {
  LEAD_STAGES, getLeads, getSalesOrders, getQuotations, getDeliveries,
  overdueActivities, leadScore,
} from '../lib/crm.js'

export default function SalesCRM() {
  const [db] = useState(loadDB())
  const leads = getLeads()
  const orders = getSalesOrders()
  const quotes = getQuotations()
  const deliveries = getDeliveries()
  const overdue = overdueActivities()

  const pipelineValue = leads.filter(l => l.stage !== 'Kalah').reduce((s, l) => s + (Number(l.budget) || 0), 0)
  const month = new Date().toISOString().slice(0, 7)
  const monthOrders = orders.filter(o => (o.date || '').startsWith(month))
  const monthTotal = monthOrders.reduce((s, o) => s + (o.total || 0), 0)
  const outstanding = (db.invoices || [])
    .filter(i => i.status !== 'Dibayar')
    .reduce((s, i) => s + Math.max(0, (i.total || 0) - (i.paidAmount || 0)), 0)
  const openQuotes = quotes.filter(q => q.status === 'Draft' || q.status === 'Sent')

  const stats = [
    { label: 'Nilai Pipeline (lead aktif)', value: rp(pipelineValue) },
    { label: 'SO bulan ini', value: `${monthOrders.length} pesanan · ${rp(monthTotal)}` },
    { label: 'Quotation terbuka', value: String(openQuotes.length) },
    { label: 'Piutang berjalan', value: rp(outstanding) },
    { label: 'Delivery bulan ini', value: String(deliveries.filter(d => (d.date || '').startsWith(month)).length) },
    { label: 'Aktivitas terlambat', value: String(overdue.length) },
  ]

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto">
      <h1 className="font-disp text-lg md:text-xl font-semibold mb-1">Penjualan & CRM (Sales)</h1>
      <p className="text-muted-foreground text-[13px] mb-6">Dasbor penjualan. Semua angka dibaca dari data nyata: lead, quotation, SO, delivery, invoice.</p>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        {stats.map(s => (
          <div key={s.label} className="bg-white border border-line rounded-2xl p-4">
            <div className="text-muted-foreground text-[12px]">{s.label}</div>
            <b className="text-[16px]">{s.value}</b>
          </div>
        ))}
      </div>

      <div className="mt-4">
        <Card title="Pipeline lead per tahap">
          <div className="flex flex-wrap gap-2">
            {LEAD_STAGES.map(stage => {
              const inStage = leads.filter(l => l.stage === stage)
              return (
                <div key={stage} className="border border-line rounded-xl px-3 py-2 text-[13px]">
                  <b>{stage}</b> · {inStage.length} lead
                  <span className="block text-muted-foreground text-[12px]">{rp(inStage.reduce((s, l) => s + (Number(l.budget) || 0), 0))}</span>
                </div>
              )
            })}
          </div>
          {leads.length === 0 && <p className="text-muted-foreground text-[13px] mt-2">Belum ada lead. Tambah di halaman Leads.</p>}
        </Card>
      </div>

      <div className="mt-4 grid md:grid-cols-2 gap-4">
        <Card title="Sales Order terbaru">
          {orders.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada Sales Order.</p>}
          {orders.slice(0, 5).map(o => (
            <div key={o.id} className="flex items-center gap-3 py-2 border-b border-[#E2E8F0] last:border-0 text-[13px]">
              <b className="font-disp">{o.number}</b>
              <span>{o.customerName}</span>
              <Badge variant="outline">{o.status}</Badge>
              <b className="ml-auto">{rp(o.total)}</b>
            </div>
          ))}
        </Card>
        <Card title="Lead skor tertinggi">
          {leads.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada lead.</p>}
          {[...leads].sort((a, b) => leadScore(b) - leadScore(a)).slice(0, 5).map(l => (
            <div key={l.id} className="flex items-center gap-3 py-2 border-b border-[#E2E8F0] last:border-0 text-[13px]">
              <b>{l.name}</b>
              <span className="text-muted-foreground">{l.stage} · {l.source}</span>
              <span className="ml-auto pill bg-gold-soft text-gold font-semibold">Skor {leadScore(l)}</span>
            </div>
          ))}
        </Card>
      </div>

      {overdue.length > 0 && (
        <div className="mt-4 bg-coral-soft border border-coral/30 rounded-2xl p-4 text-[13px]">
          <b>{overdue.length} aktivitas CRM terlambat</b>. Lihat detailnya di halaman Leads.
        </div>
      )}
    </div>
  )
}
