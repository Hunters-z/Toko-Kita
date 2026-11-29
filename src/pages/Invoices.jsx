import { useState, useMemo } from 'react'
import { loadDB, saveDB, rp } from '../lib/store.js'
import { Card } from './Dashboard.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { toast } from '../components/ui/use-toast.jsx'
import { logAction } from '../lib/audit.js'
import {
  ensureInvoiceJournal, recordInvoicePayment, invoicePaidAmount, invoiceRemaining,
  invoiceStatus, invoiceDueDate, invoiceDaysOverdue, todayStr,
} from '../lib/accounting.js'
import { nextNumber } from '../lib/crm.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'

const STATUS_BADGE = {
  'Menunggu': 'bg-gold-soft text-gold',
  'DP': 'bg-ocean-soft text-ocean-ink',
  'Sebagian': 'bg-ocean-soft text-ocean-ink',
  'Dibayar': 'bg-mint-soft text-emerald-700',
  'Jatuh Tempo': 'bg-red-100 text-red-700',
}
const METHODS = ['Tunai', 'Transfer', 'QRIS', 'Debit']

export default function Invoices() {
  const [db, setDb] = useState(loadDB())
  const [form, setForm] = useState({ customer: '', desc: '', total: '', dueDate: '' })
  const [pay, setPay] = useState({}) // { [invoiceId]: { amount, method, isDP } }
  const [openId, setOpenId] = useState(null)

  const invoices = useMemo(
    () => [...db.invoices].sort((a, b) => String(b.at || '').localeCompare(String(a.at || ''))),
    [db],
  )
  const totalPiutang = invoices.reduce((s, i) => s + invoiceRemaining(i), 0)
  const totalTerbayar = invoices.reduce((s, i) => s + invoicePaidAmount(i), 0)

  // Re-base ke DB segar dari localStorage: db state halaman ini dimuat saat
  // mount dan bisa basi — modul lain (jurnal, sesi kasir, dsb) menulis lewat
  // loadDB/saveDB segar. Menulis snapshot basi akan MENGHAPUS field yang
  // berubah setelah mount (pernah: jurnal invoice hilang, sesi kasir hilang).
  const saveInvoices = (nextInvoices) => {
    const next = { ...loadDB(), invoices: nextInvoices }
    saveDB(next); setDb(next)
  }

  const issue = (e) => {
    e.preventDefault()
    const total = Math.round(Number(form.total))
    if (!form.customer.trim()) { toast({ title: 'Nama pelanggan wajib diisi', variant: 'destructive' }); return }
    if (!total || total <= 0) { toast({ title: 'Total tidak valid', variant: 'destructive' }); return }
    // Nomor dari counter persisten (bukan panjang array): tidak dipakai
    // ulang setelah hapus/restore (2026-11-29, N5).
    const invId = nextNumber('INV', db.invoices)
    const inv = {
      id: invId,
      customer: form.customer.trim(), desc: form.desc.trim(), total,
      status: 'Menunggu',
      at: new Date().toISOString().slice(0, 10),
      dueDate: form.dueDate || '',
      payments: [], paidAmount: 0,
    }
    // Jurnal penerbitan: debit Piutang Usaha (1200), kredit Pendapatan Penjualan (4100).
    try {
      const entry = ensureInvoiceJournal(inv)
      if (entry) { inv.journalId = entry.id; inv.journalPosted = true }
    } catch (err) {
      toast({ title: 'Invoice dibuat tapi jurnal gagal', description: err.message, variant: 'destructive' })
    }
    saveInvoices([inv, ...db.invoices])
    logAction({
      action: 'buat', entity: 'invoice', entityId: inv.id,
      detail: `Invoice ${inv.id} diterbitkan untuk ${inv.customer} · total ${rp(inv.total)}`,
      before: null, after: { customer: inv.customer, total: inv.total, status: inv.status, dueDate: inv.dueDate },
    })
    setForm({ customer: '', desc: '', total: '', dueDate: '' })
    toast({ title: `Invoice ${inv.id} diterbitkan`, description: `${inv.customer} · ${rp(inv.total)}${inv.journalId ? ` · jurnal ${inv.journalId}` : ''}` })
  }

  // Invoice dari Sales Order (pekerja Sales & CRM) mungkin belum punya jurnal —
  // buatkan sekali, idempotent lewat journalPosted/journalId.
  const syncJournals = () => {
    let made = 0
    const next = db.invoices.map((inv) => {
      if (inv.journalPosted || inv.journalId) return inv
      try {
        const entry = ensureInvoiceJournal(inv)
        if (entry) { made++; return { ...inv, journalId: entry.id, journalPosted: true } }
      } catch { /* biarkan tanpa jurnal, laporkan di bawah */ }
      return inv
    })
    saveInvoices(next)
    toast({ title: 'Sinkronisasi jurnal selesai', description: `${made} invoice dibuatkan jurnal penerbitan (Piutang → Pendapatan)` })
  }

  const recordPay = (inv) => {
    const p = pay[inv.id] || {}
    const amt = Math.round(Number(p.amount))
    if (!amt || amt <= 0) { toast({ title: 'Nominal pembayaran tidak valid', variant: 'destructive' }); return }
    try {
      const { invoice, entry } = recordInvoicePayment(inv, {
        amount: amt, date: todayStr(), method: p.method || 'Tunai', isDP: !!p.isDP,
      })
      saveInvoices(db.invoices.map((i) => (i.id === inv.id ? invoice : i)))
      logAction({
        action: 'bayar', entity: 'invoice', entityId: inv.id,
        detail: `Pembayaran ${rp(amt)} (${p.method || 'Tunai'}) untuk invoice ${inv.id} (${inv.customer}) · sisa ${rp(invoiceRemaining(invoice))}`,
        before: { customer: inv.customer, total: inv.total, terbayar: invoicePaidAmount(inv), sisa: invoiceRemaining(inv), status: invoiceStatus(inv) },
        after: { customer: invoice.customer, total: invoice.total, terbayar: invoicePaidAmount(invoice), sisa: invoiceRemaining(invoice), status: invoiceStatus(invoice) },
      })
      setPay({ ...pay, [inv.id]: { amount: '', method: 'Tunai', isDP: false } })
      toast({ title: `Pembayaran ${rp(amt)} tercatat (${entry.id})`, description: `Sisa tagihan ${inv.id}: ${rp(invoiceRemaining(invoice))}` })
    } catch (err) {
      toast({ title: 'Pembayaran gagal', description: err.message, variant: 'destructive' })
    }
  }

  const missingJournal = db.invoices.filter((i) => !i.journalPosted && !i.journalId).length

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="flex flex-wrap justify-between items-end gap-3 mb-6">
        <div>
          <h1 className="font-disp text-lg md:text-xl font-extrabold">Invoice</h1>
          <p className="text-[13px] text-muted-foreground mt-1">Invoice dibaca dari database utama (sama dengan yang dibuat Sales Order). Pembayaran menulis jurnal: debit Kas/Bank, kredit Piutang Usaha (1200).</p>
        </div>
        <div className="flex gap-4 text-[13px]">
          <span>Total piutang: <b className="text-red-600">{rp(totalPiutang)}</b></span>
          <span>Sudah terbayar: <b className="text-emerald-600">{rp(totalTerbayar)}</b></span>
        </div>
      </div>

      <Card title="Terbitkan invoice">
        <form onSubmit={issue} className="flex flex-wrap gap-2.5 items-end">
          <Input label="Pelanggan" value={form.customer} onChange={(e) => setForm({ ...form, customer: e.target.value })} required />
          <Input label="Keterangan" value={form.desc} onChange={(e) => setForm({ ...form, desc: e.target.value })} />
          <Input label="Total (Rp)" type="number" value={form.total} onChange={(e) => setForm({ ...form, total: e.target.value })} required />
          <Input label="Jatuh tempo" type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
          <Button size="sm" type="submit">Terbitkan</Button>
        </form>
        <p className="text-[12px] text-muted-foreground mt-3">Jatuh tempo kosong = 14 hari setelah tanggal terbit. Penerbitan langsung membuat jurnal Piutang → Pendapatan.</p>
      </Card>

      {missingJournal > 0 && (
        <div className="card p-4 mt-4 flex flex-wrap items-center gap-3">
          <p className="text-[13px] flex-1">{missingJournal} invoice (misalnya dari Sales Order) belum punya jurnal penerbitan.</p>
          <Button size="sm" variant="outline" onClick={syncJournals}>Buatkan jurnal penerbitan</Button>
        </div>
      )}

      <div className="mt-4 bg-white border border-line rounded-2xl p-5">
        {invoices.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada invoice. Buat yang pertama di atas, atau buat Sales Order di Sales CRM.</p>}
        {invoices.map((i) => {
          const status = invoiceStatus(i)
          const paid = invoicePaidAmount(i)
          const remaining = invoiceRemaining(i)
          const overdue = invoiceDaysOverdue(i)
          const p = pay[i.id] || { amount: '', method: 'Tunai', isDP: false }
          const open = openId === i.id
          return (
            <div key={i.id} className="py-3 border-b border-[#EEF1EB] last:border-0 text-[13px]">
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="link" onClick={() => setOpenId(open ? null : i.id)} className="font-disp font-bold p-0 h-auto">{i.id}</Button>
                <span>{i.customer}</span>
                <span className="text-muted-foreground text-[12px]">{i.desc}</span>
                <span className="text-muted-foreground text-[12px]">Jatuh tempo {invoiceDueDate(i)}{overdue > 0 ? ` · telat ${overdue} hari` : ''}</span>
                <span className={`pill ${STATUS_BADGE[status] || 'bg-ocean-soft text-ocean-ink'}`}>{status}</span>
                <span className="ml-auto text-right">
                  <b>{rp(i.total)}</b>
                  <span className="block text-[12px] text-muted-foreground">Terbayar {rp(paid)} · Sisa <b className={remaining > 0 ? 'text-red-600' : 'text-emerald-600'}>{rp(remaining)}</b></span>
                </span>
                {i.journalId && <Badge variant="outline" className="text-[11px]">{i.journalId}</Badge>}
              </div>
              {open && (
                <div className="mt-3 ml-1 space-y-3">
                  {Array.isArray(i.payments) && i.payments.length > 0 && (
                    <div className="text-[12px] space-y-1">
                      <p className="font-semibold">Riwayat pembayaran</p>
                      {i.payments.map((pm, idx) => (
                        <p key={idx} className="text-muted-foreground">{pm.date} · {pm.method} · {rp(pm.amount)}{pm.journalId ? ` · jurnal ${pm.journalId}` : ''}</p>
                      ))}
                    </div>
                  )}
                  {remaining > 0 && (
                    <div className="flex flex-wrap gap-2 items-end">
                      <Input label="Bayar sebagian / lunas (Rp)" type="number" value={p.amount} onChange={(e) => setPay({ ...pay, [i.id]: { ...p, amount: e.target.value } })} />
                      <label className="flex flex-col gap-1 text-[11.5px] font-semibold text-muted-foreground">Metode
                        <Select value={p.method || 'Tunai'} onValueChange={v => setPay({ ...pay, [i.id]: { ...p, method: v } })}>
                          <SelectTrigger className="border border-line rounded-[9px] px-3 py-2 text-[13px] font-normal text-foreground bg-white"><SelectValue placeholder="Pilih" /></SelectTrigger>
                          <SelectContent>
                          {METHODS.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                          </SelectContent>
                        </Select></label>
                      <label className="flex items-center gap-1.5 text-[12px] pb-2">
                        <input type="checkbox" checked={!!p.isDP} onChange={(e) => setPay({ ...pay, [i.id]: { ...p, isDP: e.target.checked } })} />
                        Ini uang muka (DP)
                      </label>
                      <Button size="sm" onClick={() => recordPay(i)}>Catat pembayaran</Button>
                      <Button size="sm" variant="outline" onClick={() => setPay({ ...pay, [i.id]: { ...p, amount: String(remaining) } })}>Lunasi sisa {rp(remaining)}</Button>
                    </div>
                  )}
                  {remaining <= 0 && <p className="text-[12px] text-emerald-700 font-semibold">Lunas. Tidak ada sisa tagihan.</p>}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
