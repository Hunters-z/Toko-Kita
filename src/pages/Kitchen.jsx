// Dapur (mode Cafe/Restoran) — antrean pesanan meja, memajukan status
// yang SUDAH ADA di pesanan online (tanpa mesin status baru):
//   Dibayar  -> Dikirim  ("Siap disajikan / diantar ke meja")
//   Dikirim  -> Selesai
// Plus pesanan kasir bermeja (tx POS hari ini dengan tableName) yang
// ditandai selesai lewat flag tx.kitchenDone.
import { useState } from 'react'
import { getStore, setStore } from '../lib/erpModulesStore.js'
import { loadDB, saveDB, rp } from '../lib/store.js'
import { logAction } from '../lib/audit.js'
import { Card } from './Dashboard.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { ChefHat, CheckCircle2, RefreshCw, Clock3 } from 'lucide-react'
import { toast } from '@/components/ui/use-toast.jsx'

const ONLINE_ORDERS_KEY = 'tk_online_orders'

export default function Kitchen() {
  const [orders, setOrders] = useState(() => getStore(ONLINE_ORDERS_KEY, []))
  const [db, setDb] = useState(loadDB())
  const refresh = () => { setOrders(getStore(ONLINE_ORDERS_KEY, [])); setDb(loadDB()) }

  // Hanya pesanan bermeja yang masih berjalan di dapur.
  const queue = orders.filter(o => o.tableId && (o.status === 'Dibayar' || o.status === 'Dikirim'))
  const today = new Date().toISOString().slice(0, 10)
  const posQueue = (db.txs || []).filter(t =>
    t.tableId && !t.kitchenDone && String(t.date || '').slice(0, 10) === today)

  const advance = o => {
    const next = o.status === 'Dibayar' ? 'Dikirim' : 'Selesai'
    const label = next === 'Dikirim' ? 'siap disajikan' : 'selesai'
    const list = orders.map(x => (x.id === o.id
      ? { ...x, status: next, ...(next === 'Dikirim' ? { shippedAt: new Date().toISOString() } : { completedAt: new Date().toISOString() }) }
      : x))
    setStore(ONLINE_ORDERS_KEY, list); setOrders(list)
    logAction({
      action: 'ubah', entity: 'pesanan-online', entityId: o.id,
      detail: `Dapur: pesanan ${o.number || o.id} (${o.tableName || o.tableId}) ${o.status} → ${next} (${label})`,
      before: { pesanan: o.number || o.id, status: o.status },
      after: { pesanan: o.number || o.id, status: next },
    })
    toast({ title: `Pesanan ${o.tableName || ''} ${label}` })
  }
  const donePos = t => {
    const fresh = loadDB()
    const txs = (fresh.txs || []).map(x => (x.id === t.id ? { ...x, kitchenDone: true } : x))
    saveDB({ ...fresh, txs }); setDb({ ...fresh, txs })
    toast({ title: `Pesanan kasir ${t.tableName || ''} selesai` })
  }

  return (
    <div className="p-4 md:p-7 max-w-4xl mx-auto">
      <div className="flex items-center gap-2.5 mb-1 flex-wrap">
        <Icon as={ChefHat} size="lg" className="text-hero" />
        <h1 className="font-disp text-lg md:text-xl font-extrabold">Dapur</h1>
        <Button variant="outline" size="sm" onClick={refresh} className="ml-auto gap-1.5"><Icon as={RefreshCw} size="sm" /> Segarkan</Button>
      </div>
      <p className="text-muted-foreground text-[13px] mb-5">
        Antrean pesanan meja yang sudah dibayar. Dapur memajukan status yang sudah ada: Dibayar → Dikirim (siap disajikan) → Selesai.
      </p>

      <Card title={`Antrean dapur — pesanan online (${queue.length})`}>
        {queue.length === 0
          ? <p className="text-muted-foreground text-[13px]">Belum ada pesanan meja yang menunggu di dapur. Pesanan masuk setelah pelanggan self-order lewat QR meja dan kasir menandainya Dibayar.</p>
          : (
            <div className="space-y-2.5">
              {queue.map(o => (
                <div key={o.id} className="card2 p-4 rounded-xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="text-[14px]">{o.tableName || o.tableId}</b>
                    <Badge variant={o.status === 'Dibayar' ? 'secondary' : 'default'}>{o.status}</Badge>
                    <span className="text-[12px] text-muted-foreground">{o.number || o.id} · {o.customerName || '—'}</span>
                    <span className="text-[12px] text-muted-foreground ml-auto flex items-center gap-1"><Icon as={Clock3} size="sm" />{o.createdAt ? new Date(o.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : ''}</span>
                  </div>
                  <div className="mt-2 space-y-0.5 text-[13px]">
                    {(o.items || []).map((i, idx) => (
                      <div key={idx} className="flex justify-between"><span>{i.qty}× {i.name}</span><span>{rp((i.price || 0) * i.qty)}</span></div>
                    ))}
                  </div>
                  <div className="flex justify-between items-center mt-2 pt-2 border-t border-line">
                    <b className="text-[13.5px]">Total {rp(o.total || 0)}</b>
                    <Button size="sm" onClick={() => advance(o)} className="gap-1.5">
                      <Icon as={CheckCircle2} size="sm" />
                      {o.status === 'Dibayar' ? 'Siap disajikan' : 'Selesai'}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
      </Card>

      <div className="mt-4">
        <Card title={`Pesanan kasir bermeja hari ini (${posQueue.length})`}>
          {posQueue.length === 0
            ? <p className="text-muted-foreground text-[13px]">Belum ada transaksi kasir bermeja hari ini yang menunggu di dapur.</p>
            : (
              <div className="space-y-2.5">
                {posQueue.map(t => (
                  <div key={t.id} className="card2 p-4 rounded-xl">
                    <div className="flex flex-wrap items-center gap-2">
                      <b className="text-[14px]">{t.tableName || t.tableId}</b>
                      <span className="text-[12px] text-muted-foreground">{t.id} · {t.customerName || 'Umum'}</span>
                      <span className="text-[12px] text-muted-foreground ml-auto">{t.date ? new Date(t.date).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : ''}</span>
                    </div>
                    <div className="mt-2 space-y-0.5 text-[13px]">
                      {(t.items || []).map((i, idx) => (
                        <div key={idx} className="flex justify-between"><span>{i.qty}× {i.name}</span><span>{rp((i.price || 0) * i.qty)}</span></div>
                      ))}
                    </div>
                    <div className="flex justify-between items-center mt-2 pt-2 border-t border-line">
                      <b className="text-[13.5px]">Total {rp(t.total || 0)}</b>
                      <Button size="sm" onClick={() => donePos(t)} className="gap-1.5"><Icon as={CheckCircle2} size="sm" /> Selesai</Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
        </Card>
      </div>
    </div>
  )
}
