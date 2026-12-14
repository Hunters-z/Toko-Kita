import { useState, useMemo } from 'react'
import { loadDB, rp } from '../lib/store.js'
import { Card } from './Dashboard.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table.jsx'
import { toast } from '../components/ui/use-toast.jsx'
import { getStore, setStore } from '../lib/erpModulesStore.js'
import {
  invoicePaidAmount, invoiceRemaining, invoiceStatus, invoiceDueDate,
  invoiceDaysOverdue, AR_FOLLOWUP_KEY, todayStr,
} from '../lib/accounting.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'

const BUCKETS = [
  { key: 'b0', label: '0–30 hari', test: (d) => d <= 30 },
  { key: 'b1', label: '31–60 hari', test: (d) => d > 30 && d <= 60 },
  { key: 'b2', label: '61–90 hari', test: (d) => d > 60 && d <= 90 },
  { key: 'b3', label: '> 90 hari', test: (d) => d > 90 },
]
const METHODS = ['Telepon', 'WhatsApp', 'Kunjungan', 'Email']

export default function Aging() {
  const [db] = useState(loadDB())
  const [refresh, setRefresh] = useState(0)
  const [followForm, setFollowForm] = useState({ invoiceId: '', method: 'Telepon', note: '', nextDate: '' })

  const followups = useMemo(() => getStore(AR_FOLLOWUP_KEY, []), [refresh])

  // Piutang terbuka: sisa > 0. Umur dihitung dari tanggal jatuh tempo.
  // Invoice belum jatuh tempo masuk bucket 0–30 (umur negatif = 0).
  const open = useMemo(() => {
    return db.invoices
      .map((inv) => {
        const remaining = invoiceRemaining(inv)
        const overdue = Math.max(invoiceDaysOverdue(inv), 0)
        return { ...inv, remaining, paid: invoicePaidAmount(inv), status: invoiceStatus(inv), dueDate: invoiceDueDate(inv), overdue }
      })
      .filter((i) => i.remaining > 0)
      .sort((a, b) => b.overdue - a.overdue)
  }, [db])

  const totals = useMemo(() => {
    const t = { total: 0 }
    for (const b of BUCKETS) t[b.key] = 0
    for (const i of open) {
      t.total += i.remaining
      const b = BUCKETS.find((x) => x.test(i.overdue))
      if (b) t[b.key] += i.remaining
    }
    return t
  }, [open])

  const addFollowup = (e) => {
    e.preventDefault()
    if (!followForm.invoiceId) { toast({ title: 'Pilih dulu invoice yang ditindaklanjuti', variant: 'destructive' }); return }
    if (!followForm.note.trim()) { toast({ title: 'Catatan follow-up wajib diisi', variant: 'destructive' }); return }
    const inv = db.invoices.find((i) => i.id === followForm.invoiceId)
    const rec = {
      id: 'FU-' + Date.now().toString(36),
      invoiceId: followForm.invoiceId,
      customer: inv?.customer || '',
      date: todayStr(),
      method: followForm.method,
      note: followForm.note.trim(),
      nextDate: followForm.nextDate || '',
    }
    setStore(AR_FOLLOWUP_KEY, [rec, ...followups])
    setFollowForm({ invoiceId: '', method: 'Telepon', note: '', nextDate: '' })
    setRefresh((r) => r + 1)
    toast({ title: 'Follow-up dicatat', description: `${rec.customer} · ${rec.method}` })
  }

  const deleteFollowup = (id) => {
    setStore(AR_FOLLOWUP_KEY, followups.filter((f) => f.id !== id))
    setRefresh((r) => r + 1)
  }

  return (
    <div className="p-4 md:p-7 max-w-6xl mx-auto">
      <h1 className="font-disp text-lg md:text-xl font-semibold mb-1">Aging Piutang</h1>
      <p className="text-[13px] text-muted-foreground mb-5">Umur piutang dihitung dari tanggal jatuh tempo invoice. Hanya invoice dengan sisa tagihan &gt; 0 yang muncul di sini.</p>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-5">
        <div className="card p-5 md:col-span-1 col-span-2">
          <p className="text-[12px] text-muted-foreground">Total piutang</p>
          <p className="font-disp font-semibold text-lg text-red-600">{rp(totals.total)}</p>
          <p className="text-[12px] text-muted-foreground">{open.length} invoice terbuka</p>
        </div>
        {BUCKETS.map((b) => (
          <div key={b.key} className="card p-5">
            <p className="text-[12px] text-muted-foreground">{b.label}</p>
            <p className="font-disp font-semibold text-lg">{rp(totals[b.key])}</p>
          </div>
        ))}
      </div>

      <Card title="Daftar piutang terbuka">
        {open.length === 0 && <p className="text-muted-foreground text-[13px]">Tidak ada piutang terbuka. Semua invoice sudah lunas.</p>}
        {open.length > 0 && (
          <Table>
            <TableHeader><TableRow><TableHead>Invoice</TableHead><TableHead>Pelanggan</TableHead><TableHead>Jatuh tempo</TableHead><TableHead>Umur</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Sisa tagihan</TableHead></TableRow></TableHeader>
            <TableBody>
              {open.map((i) => (
                <TableRow key={i.id}>
                  <TableCell className="font-mono font-semibold text-[12px]">{i.id}</TableCell>
                  <TableCell>{i.customer}</TableCell>
                  <TableCell>{i.dueDate}</TableCell>
                  <TableCell>{i.overdue > 0 ? <span className="text-red-600 font-semibold">{i.overdue} hari telat</span> : 'Belum jatuh tempo'}</TableCell>
                  <TableCell><Badge variant="outline">{i.status}</Badge></TableCell>
                  <TableCell className="text-right font-semibold text-red-600">{rp(i.remaining)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <p className="text-[12px] text-muted-foreground mt-3">Pembayaran dicatat di halaman Invoice. Sisa tagihan di sini otomatis ikut berubah.</p>
      </Card>

      <div className="mt-4 space-y-4">
        <Card title="Catat follow-up (pengingat / telepon)">
          <form onSubmit={addFollowup} className="flex flex-wrap gap-2.5 items-end">
            <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">Invoice
              <Select value={(followForm.invoiceId) || '__all__'} onValueChange={v => setFollowForm({ ...followForm, invoiceId: (v === '__all__' ? '' : v) })}>
                <SelectTrigger className="border border-line rounded-[9px] px-3 py-2 text-[13px] font-normal text-foreground bg-white"><SelectValue placeholder="— pilih invoice —" /></SelectTrigger>
                <SelectContent>
                <SelectItem value="__all__">— pilih invoice —</SelectItem>
                  {open.map((i) => <SelectItem key={i.id} value={i.id}>{i.id} — {i.customer} (sisa {rp(i.remaining)})</SelectItem>)}
                </SelectContent>
              </Select></label>
            <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">Cara
              <Select value={followForm.method} onValueChange={v => setFollowForm({ ...followForm, method: v })}>
                <SelectTrigger className="border border-line rounded-[9px] px-3 py-2 text-[13px] font-normal text-foreground bg-white"><SelectValue placeholder="Pilih" /></SelectTrigger>
                <SelectContent>
                {METHODS.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                </SelectContent>
              </Select></label>
            <Input label="Catatan hasil follow-up" value={followForm.note} onChange={(e) => setFollowForm({ ...followForm, note: e.target.value })} required />
            <Input label="Ingatkan lagi tanggal" type="date" value={followForm.nextDate} onChange={(e) => setFollowForm({ ...followForm, nextDate: e.target.value })} />
            <Button size="sm" type="submit">Simpan follow-up</Button>
          </form>
        </Card>

        <Card title={`Riwayat follow-up (${followups.length})`}>
          {followups.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada follow-up yang dicatat.</p>}
          {followups.map((f) => (
            <div key={f.id} className="flex flex-wrap gap-3 py-2.5 text-[13px] border-b border-line last:border-0 items-center">
              <b className="font-mono text-[12px]">{f.invoiceId}</b>
              <span>{f.customer}</span>
              <span className="pill bg-ocean-soft text-ocean-ink">{f.method}</span>
              <span className="text-muted-foreground">{f.date}</span>
              <span className="flex-1">{f.note}</span>
              {f.nextDate && <span className="text-[12px]">Ingatkan lagi: <b>{f.nextDate}</b></span>}
              <Button size="sm" variant="outline" onClick={() => deleteFollowup(f.id)}>Hapus</Button>
            </div>
          ))}
        </Card>
      </div>
    </div>
  )
}
