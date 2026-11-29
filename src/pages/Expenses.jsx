import { useState, useMemo } from 'react'
import { loadDB, saveDB, rp } from '../lib/store.js'
import { logAction } from '../lib/audit.js'
import { Card } from './Dashboard.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { toast } from '../components/ui/use-toast.jsx'
import { getActiveAccounts, postJournal, todayStr } from '../lib/accounting.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'

// Kategori beban → akun CoA bawaan (bisa diubah per entri lewat pilihan akun).
const CATS = [
  { label: 'Gaji', account: '5300' },
  { label: 'Sewa', account: '5200' },
  { label: 'Listrik & Air', account: '5200' },
  { label: 'Transport', account: '5200' },
  { label: 'Bahan baku', account: '5100' },
  { label: 'Lain-lain', account: '5200' },
]
const catAccount = (cat) => (CATS.find((c) => c.label === cat) || CATS[CATS.length - 1]).account

export default function Expenses() {
  const [db, setDb] = useState(loadDB())
  const [refresh, setRefresh] = useState(0)
  const [form, setForm] = useState({ desc: '', cat: 'Lain-lain', amount: '', source: '1100' })
  const [account, setAccount] = useState('5200')
  const expenseAccounts = useMemo(() => getActiveAccounts('beban'), [refresh])

  const add = (e) => {
    e.preventDefault()
    const amt = Math.round(Number(form.amount))
    if (!amt || amt <= 0) { toast({ title: 'Jumlah tidak valid', variant: 'destructive' }); return }
    if (!form.desc.trim()) { toast({ title: 'Keterangan wajib diisi', variant: 'destructive' }); return }
    let entry
    try {
      entry = postJournal({
        date: todayStr(),
        memo: `Pengeluaran: ${form.desc.trim()} (${form.cat})`,
        source: 'pengeluaran',
        lines: [
          { account, debit: amt, credit: 0 },
          { account: form.source, debit: 0, credit: amt },
        ],
      })
    } catch (err) {
      toast({ title: 'Jurnal gagal', description: err.message, variant: 'destructive' })
      return
    }
    const expense = { ...form, amount: amt, id: 'x' + Date.now(), at: new Date().toISOString(), journalId: entry.id, expenseAccount: account }
    // Re-base ke DB segar (pola POS/Invoices): postJournal di atas menulis
    // lewat store segar — menyimpan snapshot `db` akan menghapus jurnal
    // yang baru dibuat plus perubahan modul lain sejak mount.
    const fresh = loadDB()
    const next = { ...fresh, expenses: [expense, ...fresh.expenses] }
    saveDB(next); setDb(next)
    logAction({
      action: 'buat', entity: 'pengeluaran', entityId: expense.id,
      detail: `Pengeluaran "${expense.desc}" (${expense.cat}) · ${rp(amt)} dari ${expense.source === '1110' ? 'Bank (1110)' : 'Kas (1100)'} · jurnal ${entry.id}`,
      before: null,
      after: { keterangan: expense.desc, kategori: expense.cat, jumlah: amt, sumber: expense.source, akunBeban: account, jurnal: entry.id },
    })
    setForm({ desc: '', cat: 'Lain-lain', amount: '', source: '1100' })
    setAccount('5200')
    toast({ title: `Pengeluaran tercatat (${entry.id})`, description: `${form.desc} · ${rp(amt)} — jurnal sudah dibuat` })
  }

  // Pengeluaran lama (sebelum ada jurnal) bisa disinkronkan sekali — idempotent
  // lewat journalId, jadi tidak akan dobel bila diklik dua kali.
  const syncLegacy = () => {
    let made = 0, failed = 0
    // Re-base ke DB segar (pola POS/Invoices): jurnal dibuat dari daftar
    // pengeluaran terbaru, dan simpan menimpa DB segar — bukan snapshot
    // mount-time (postJournal di bawah menulis lewat store segar).
    const fresh = loadDB()
    const nextExpenses = fresh.expenses.map((x) => {
      if (x.journalId) return x
      try {
        const entry = postJournal({
          date: String(x.at || '').slice(0, 10) || todayStr(),
          memo: `Pengeluaran: ${x.desc || ''} (${x.cat || 'Lain-lain'})`,
          source: 'pengeluaran',
          lines: [
            { account: x.expenseAccount || catAccount(x.cat), debit: Math.round(Number(x.amount) || 0), credit: 0 },
            { account: '1100', debit: 0, credit: Math.round(Number(x.amount) || 0) },
          ],
        })
        made++
        return { ...x, journalId: entry.id, expenseAccount: x.expenseAccount || catAccount(x.cat) }
      } catch { failed++; return x }
    })
    const next = { ...fresh, expenses: nextExpenses }
    saveDB(next); setDb(next); setRefresh((r) => r + 1)
    logAction({
      action: 'sinkron', entity: 'pengeluaran', entityId: 'sinkron-jurnal-lama',
      detail: `Sinkronisasi jurnal pengeluaran lama: ${made} dibuatkan jurnal${failed ? `, ${failed} gagal` : ''}`,
      before: { tanpaJurnal: legacyCount }, after: { jurnalDibuat: made, gagal: failed },
    })
    toast({ title: 'Sinkronisasi jurnal selesai', description: `${made} pengeluaran lama dibuatkan jurnal${failed ? `, ${failed} gagal` : ''}` })
  }

  const total = db.expenses.reduce((s, x) => s + (Number(x.amount) || 0), 0)
  const legacyCount = db.expenses.filter((x) => !x.journalId).length
  return (
    <div className="p-4 md:p-7 max-w-6xl mx-auto">
      <h1 className="font-disp text-lg md:text-xl font-extrabold mb-5">Pengeluaran</h1>
      <Card title="Catat pengeluaran">
        <form onSubmit={add} className="flex flex-wrap gap-2.5 items-end">
          <Input label="Keterangan" value={form.desc} onChange={(e) => setForm({ ...form, desc: e.target.value })} required />
          <label className="flex flex-col gap-1 text-[11.5px] font-semibold text-muted-foreground">Kategori
            <Select value={form.cat} onValueChange={v => { setForm({ ...form, cat: v }); setAccount(catAccount(v)) }}>
              <SelectTrigger className="border border-line rounded-[9px] px-3 py-2 text-[13px] font-normal text-foreground bg-white"><SelectValue placeholder="Pilih" /></SelectTrigger>
              <SelectContent>
              {CATS.map((c) => <SelectItem key={c.label} value={c.label}>{c.label}</SelectItem>)}
              </SelectContent>
            </Select></label>
          <label className="flex flex-col gap-1 text-[11.5px] font-semibold text-muted-foreground">Akun beban (CoA)
            <Select value={account} onValueChange={v => setAccount(v)}>
              <SelectTrigger className="border border-line rounded-[9px] px-3 py-2 text-[13px] font-normal text-foreground bg-white"><SelectValue placeholder="Pilih" /></SelectTrigger>
              <SelectContent>
              {expenseAccounts.map((a) => <SelectItem key={a.code} value={a.code}>{a.code} — {a.name}</SelectItem>)}
              </SelectContent>
            </Select></label>
          <label className="flex flex-col gap-1 text-[11.5px] font-semibold text-muted-foreground">Dibayar dari
            <Select value={form.source} onValueChange={v => setForm({ ...form, source: v })}>
              <SelectTrigger className="border border-line rounded-[9px] px-3 py-2 text-[13px] font-normal text-foreground bg-white"><SelectValue placeholder="Pilih" /></SelectTrigger>
              <SelectContent>
              <SelectItem value="1100">Kas (1100)</SelectItem>
                <SelectItem value="1110">Bank (1110)</SelectItem>
              </SelectContent>
            </Select></label>
          <Input label="Jumlah (Rp)" type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
          <Button size="sm" type="submit">Catat & Jurnal</Button>
        </form>
        <p className="text-[12px] text-muted-foreground mt-3">Setiap pengeluaran menulis jurnal: debit akun beban yang dipilih, kredit Kas (1100) / Bank (1110). Jurnalnya bisa dilihat di halaman Akuntansi.</p>
      </Card>
      {legacyCount > 0 && (
        <div className="card p-4 mt-4 flex flex-wrap items-center gap-3">
          <p className="text-[13px] flex-1">{legacyCount} pengeluaran lama belum punya jurnal, jadi belum masuk laporan keuangan.</p>
          <Button size="sm" variant="outline" onClick={syncLegacy}>Buatkan jurnal untuk yang lama</Button>
        </div>
      )}
      <div className="card p-5 mt-4">
        <div className="flex justify-between font-disp font-extrabold mb-2"><span>Total pengeluaran</span><span className="text-red-600">{rp(total)}</span></div>
        {db.expenses.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada pengeluaran tercatat.</p>}
        {db.expenses.map((x) => (
          <div key={x.id} className="flex flex-wrap gap-3 py-2.5 text-[13px] border-b border-line last:border-0 items-center">
            <b>{x.desc}</b>
            <span className="pill bg-ocean-soft text-ocean-ink">{x.cat}</span>
            <span className="text-muted-foreground text-[12px]">{x.expenseAccount ? `${x.expenseAccount}` : ''}{x.at ? ` · ${new Date(x.at).toLocaleDateString('id-ID')}` : ''}</span>
            {x.journalId
              ? <Badge variant="outline" className="text-[11px]">{x.journalId}</Badge>
              : <Badge variant="destructive" className="text-[11px]">Tanpa jurnal</Badge>}
            <span className="ml-auto font-bold text-red-600">-{rp(x.amount)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
