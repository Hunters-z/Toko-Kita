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
import OwnerAssign, { ownerOf, needsOwner } from '../components/OwnerAssign.jsx'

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
  const [rejectNote, setRejectNote] = useState({}) // { [`${invoiceId}:${idx}`]: catatan penolakan }
  const [onlyNoOwner, setOnlyNoOwner] = useState(false) // filter: hanya yang belum ada pemilik

  const invoices = useMemo(
    () => [...db.invoices].sort((a, b) => String(b.at || '').localeCompare(String(a.at || ''))),
    [db],
  )
  const noOwnerCount = invoices.filter(i => !ownerOf(db.customers, i)).length
  const shownInvoices = onlyNoOwner ? invoices.filter(i => !ownerOf(db.customers, i)) : invoices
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
    // Cap customerId (audit toko-6 TK6-C1-F1): invoice manual tadinya hanya
    // menyimpan nama pelanggan, jadi portal hanya bisa mencocokkan lewat
    // nama (bocor antar pelanggan bernama sama). Bila nama yang diketik
    // cocok PERSIS SATU pelanggan, simpan id-nya; bila 0/lebih dari satu
    // yang cocok, biarkan tanpa id (fallback nama lawas di portal).
    const nameKey = form.customer.trim().toLowerCase()
    const idMatch = loadDB().customers.filter(c => (c.name || '').trim().toLowerCase() === nameKey)
    if (idMatch.length === 1) inv.customerId = idMatch[0].id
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

  // ---- Konfirmasi bayar dari Portal Pelanggan (2026-12-10) ----
  // Klaim pelanggan BUKAN bukti uang diterima: konfirmasi hanya tercatat
  // di invoice.paymentConfirmations (status 'Menunggu verifikasi') dan
  // TIDAK mengubah paidAmount/status/jurnal. Admin:
  // - Terima: panggil recordInvoicePayment (pola "Catat pembayaran" yang
  //   sama) — baru di sini paidAmount naik + jurnal Kas/Bank → Piutang
  //   diposting; konfirmasi ditandai 'Diterima'.
  // - Tolak: status konfirmasi jadi 'Ditolak' + catatan, tanpa jurnal.
  const pendingConfirmations = (inv) => (Array.isArray(inv.paymentConfirmations) ? inv.paymentConfirmations : []).filter(c => c.status === 'Menunggu verifikasi')
  const totalPendingConfirmations = invoices.reduce((s, i) => s + pendingConfirmations(i).length, 0)

  const acceptConfirmation = (inv, idx) => {
    // Baca ulang invoice segar + pastikan konfirmasi masih menunggu
    // (audit toko-6 TK6-C2-F1): klik ganda Terima sebelum React re-render
    // memakai closure basi dan mem-posting jurnal DUA kali untuk satu
    // konfirmasi (invoice hanya mencatat satu pembayaran). Pembacaan segar
    // membuat klik kedua melihat status 'Diterima' lalu berhenti.
    const freshInv = loadDB().invoices.find(i => i.id === inv.id)
    const conf = (freshInv?.paymentConfirmations || [])[idx]
    if (!conf || conf.status !== 'Menunggu verifikasi') return
    try {
      const { invoice, entry } = recordInvoicePayment(freshInv, {
        amount: conf.amount, date: conf.date || todayStr(), method: conf.method || 'Tunai', isDP: false,
      })
      const next = {
        ...invoice,
        paymentConfirmations: invoice.paymentConfirmations.map((c, j) => (j === idx ? { ...c, status: 'Diterima' } : c)),
      }
      saveInvoices(db.invoices.map((i) => (i.id === inv.id ? next : i)))
      logAction({
        action: 'verifikasi-bayar', entity: 'invoice', entityId: inv.id,
        detail: `Konfirmasi bayar ${rp(conf.amount)} (${conf.method}) dari portal untuk invoice ${inv.id} (${inv.customer}) DITERIMA · pembayaran tercatat (${entry.id}) · sisa ${rp(invoiceRemaining(next))}`,
        before: { customer: freshInv.customer, terbayar: invoicePaidAmount(freshInv), sisa: invoiceRemaining(freshInv), konfirmasi: 'Menunggu verifikasi' },
        after: { customer: next.customer, terbayar: invoicePaidAmount(next), sisa: invoiceRemaining(next), konfirmasi: 'Diterima' },
      })
      toast({ title: `Konfirmasi diterima — pembayaran ${rp(conf.amount)} tercatat (${entry.id})`, description: `Sisa tagihan ${inv.id}: ${rp(invoiceRemaining(next))}` })
    } catch (err) {
      toast({ title: 'Konfirmasi tidak bisa diterima', description: err.message, variant: 'destructive' })
    }
  }

  const rejectConfirmation = (inv, idx) => {
    const conf = (inv.paymentConfirmations || [])[idx]
    if (!conf) return
    const key = `${inv.id}:${idx}`
    const note = (rejectNote[key] || '').trim()
    const next = {
      ...inv,
      paymentConfirmations: inv.paymentConfirmations.map((c, j) => (j === idx ? { ...c, status: 'Ditolak', adminNote: note } : c)),
    }
    saveInvoices(db.invoices.map((i) => (i.id === inv.id ? next : i)))
    logAction({
      action: 'verifikasi-bayar', entity: 'invoice', entityId: inv.id,
      detail: `Konfirmasi bayar ${rp(conf.amount)} (${conf.method}) dari portal untuk invoice ${inv.id} (${inv.customer}) DITOLAK${note ? ` — ${note}` : ''}`,
      before: { customer: inv.customer, konfirmasi: 'Menunggu verifikasi' },
      after: { customer: inv.customer, konfirmasi: 'Ditolak', catatan: note || '—' },
    })
    setRejectNote({ ...rejectNote, [key]: '' })
    toast({ title: 'Konfirmasi bayar ditolak', description: 'Pelanggan melihat status "Ditolak" di portal. Tagihan tidak berubah.' })
  }

  // ---- Tetapkan pemilik record lawas (2026-12-10, audit toko-7 TK7-C7-F1) ----
  // Invoice tanpa customerId yang namanya cocok 2+ pelanggan tidak bisa
  // di-backfill dan hilang dari portal siapa pun. Admin memilih pemiliknya
  // di detail invoice; disimpan lewat saveInvoices (→ saveDB → ikut
  // sinkron seperti field lain) dan portal langsung mengenalinya lewat
  // ownsRecord (hanya customerId). Backfill tidak diubah.
  const assignOwner = (inv, customerId) => {
    const fresh = loadDB()
    const owner = fresh.customers.find(c => c.id === customerId)
    if (!owner) { toast({ title: 'Pelanggan tidak ditemukan', variant: 'destructive' }); return }
    const target = fresh.invoices.find(x => x.id === inv.id)
    if (!target) { toast({ title: 'Invoice tidak ditemukan', variant: 'destructive' }); return }
    const next = { ...target, customerId }
    saveInvoices(fresh.invoices.map(x => (x.id === inv.id ? next : x)))
    logAction({
      action: 'tetapkan-pemilik', entity: 'invoice', entityId: inv.id,
      detail: `Pemilik invoice ${inv.id} (${inv.customer}) ditetapkan ke ${owner.name} (${owner.phone || 'tanpa HP'})`,
      before: { customer: inv.customer, customerId: inv.customerId || null },
      after: { customer: inv.customer, customerId },
    })
    toast({ title: `Pemilik ${inv.id} ditetapkan`, description: `${owner.name} kini bisa melihat invoice ini di portal pelanggan.` })
  }

  const missingJournal = db.invoices.filter((i) => !i.journalPosted && !i.journalId).length

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="flex flex-wrap justify-between items-end gap-3 mb-6">
        <div>
          <h1 className="font-disp text-lg md:text-xl font-semibold">Invoice</h1>
          <p className="text-[13px] text-muted-foreground mt-1">Invoice dibaca dari database utama (sama dengan yang dibuat Sales Order). Pembayaran menulis jurnal: debit Kas/Bank, kredit Piutang Usaha (1200).</p>
        </div>
        <div className="flex gap-4 text-[13px]">
          <span>Total piutang: <b className="text-red-600">{rp(totalPiutang)}</b></span>
          <span>Sudah terbayar: <b className="text-emerald-600">{rp(totalTerbayar)}</b></span>
          {totalPendingConfirmations > 0 && <span>Konfirmasi bayar menunggu verifikasi: <b className="text-amber-700">{totalPendingConfirmations}</b></span>}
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
        <div className="flex flex-wrap items-center gap-3 pb-2">
          <label className="flex items-center gap-1.5 text-[12px]">
            <input type="checkbox" checked={onlyNoOwner} onChange={e => setOnlyNoOwner(e.target.checked)} />
            Hanya yang belum ada pemilik ({noOwnerCount})
          </label>
        </div>
        {shownInvoices.length === 0 && <p className="text-muted-foreground text-[13px]">{onlyNoOwner ? 'Tidak ada invoice yang belum punya pemilik.' : 'Belum ada invoice. Buat yang pertama di atas, atau buat Sales Order di Sales CRM.'}</p>}
        {shownInvoices.map((i) => {
          const status = invoiceStatus(i)
          const paid = invoicePaidAmount(i)
          const remaining = invoiceRemaining(i)
          const overdue = invoiceDaysOverdue(i)
          const p = pay[i.id] || { amount: '', method: 'Tunai', isDP: false }
          const open = openId === i.id
          return (
            <div key={i.id} className="py-3 border-b border-[#E2E8F0] last:border-0 text-[13px]">
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="link" onClick={() => setOpenId(open ? null : i.id)} className="font-disp font-semibold p-0 h-auto">{i.id}</Button>
                <span>{i.customer}</span>
                <span className="text-muted-foreground text-[12px]">{i.desc}</span>
                <span className="text-muted-foreground text-[12px]">Jatuh tempo {invoiceDueDate(i)}{overdue > 0 ? ` · telat ${overdue} hari` : ''}</span>
                <span className={`pill ${STATUS_BADGE[status] || 'bg-ocean-soft text-ocean-ink'}`}>{status}</span>
                {!ownerOf(db.customers, i) && <Badge variant="outline" className="text-[11px] text-amber-700 border-amber-300">Belum ada pemilik</Badge>}
                {pendingConfirmations(i).length > 0 && <Badge variant="outline" className="text-[11px] text-amber-700 border-amber-300">{pendingConfirmations(i).length} konfirmasi menunggu</Badge>}
                <span className="ml-auto text-right">
                  <b>{rp(i.total)}</b>
                  <span className="block text-[12px] text-muted-foreground">Terbayar {rp(paid)} · Sisa <b className={remaining > 0 ? 'text-red-600' : 'text-emerald-600'}>{rp(remaining)}</b></span>
                </span>
                {i.journalId && <Badge variant="outline" className="text-[11px]">{i.journalId}</Badge>}
              </div>
              {open && (
                <div className="mt-3 ml-1 space-y-3">
                  {needsOwner(db.customers, i, 'customer') && (
                    <OwnerAssign customers={db.customers} currentOwnerId={i.customerId} onAssign={(cid) => assignOwner(i, cid)} />
                  )}
                  {Array.isArray(i.payments) && i.payments.length > 0 && (
                    <div className="text-[12px] space-y-1">
                      <p className="font-semibold">Riwayat pembayaran</p>
                      {i.payments.map((pm, idx) => (
                        <p key={idx} className="text-muted-foreground">{pm.date} · {pm.method} · {rp(pm.amount)}{pm.journalId ? ` · jurnal ${pm.journalId}` : ''}</p>
                      ))}
                    </div>
                  )}
                  {Array.isArray(i.paymentConfirmations) && i.paymentConfirmations.length > 0 && (
                    <div className="text-[12px] space-y-2">
                      <p className="font-semibold">Konfirmasi bayar dari portal pelanggan</p>
                      <p className="text-muted-foreground">Klaim pelanggan — bukan bukti uang diterima. Terima = catat pembayaran + jurnal (pola “Catat pembayaran”); Tolak = hanya mengubah status, tagihan tidak berubah.</p>
                      {i.paymentConfirmations.map((c, idx) => {
                        const key = `${i.id}:${idx}`
                        const pending = c.status === 'Menunggu verifikasi'
                        return (
                          <div key={idx} className="border border-line rounded-[9px] px-3 py-2 space-y-2">
                            <p className="text-muted-foreground">{c.date} · {c.method} · <b className="text-foreground">{rp(c.amount)}</b>{c.note ? ` · ${c.note}` : ''} · <b className={pending ? 'text-amber-700' : c.status === 'Diterima' ? 'text-emerald-700' : 'text-red-600'}>{c.status}</b>{c.adminNote ? ` · Catatan admin: ${c.adminNote}` : ''}</p>
                            {pending && (
                              <div className="flex flex-wrap gap-2 items-end">
                                <Input label="Catatan penolakan (bila ditolak)" value={rejectNote[key] || ''} onChange={(e) => setRejectNote({ ...rejectNote, [key]: e.target.value })} />
                                <Button size="sm" onClick={() => acceptConfirmation(i, idx)}>Terima</Button>
                                <Button size="sm" variant="outline" onClick={() => rejectConfirmation(i, idx)}>Tolak</Button>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                  {remaining > 0 && (
                    <div className="flex flex-wrap gap-2 items-end">
                      <Input label="Bayar sebagian / lunas (Rp)" type="number" value={p.amount} onChange={(e) => setPay({ ...pay, [i.id]: { ...p, amount: e.target.value } })} />
                      <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">Metode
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
