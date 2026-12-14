import { useState, useMemo } from 'react'
import { loadDB } from '../lib/store.js'
import { Card } from './Dashboard.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table.jsx'
import { toast } from '../components/ui/use-toast.jsx'
import {
  getCoA, getJournal, getLedger, getTrialBalance, addAccount, updateAccount,
  setAccountActive, postJournal, nextJournalNumberFor, rp, todayStr, ACCOUNT_TYPE_LABEL,
} from '../lib/accounting.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import { Input as ShadInput } from '@/components/ui/input.jsx'

const SOURCES = ['', 'pos', 'pembelian', 'produksi', 'invoice', 'pembayaran-invoice', 'pengeluaran', 'buku-kas', 'gaji', 'manual', 'penyesuaian']

export default function Accounting() {
  const [refresh, setRefresh] = useState(0)
  const [tab, setTab] = useState('jurnal') // jurnal | coa | ledger
  // --- filter jurnal ---
  const [fStart, setFStart] = useState('')
  const [fEnd, setFEnd] = useState('')
  const [fAccount, setFAccount] = useState('')
  const [fSource, setFSource] = useState('')
  // --- CoA form ---
  const [accForm, setAccForm] = useState({ code: '', name: '', type: 'beban' })
  const [editCode, setEditCode] = useState(null)
  const [editName, setEditName] = useState('')
  // --- jurnal manual ---
  const [jDate, setJDate] = useState(todayStr())
  const [jMemo, setJMemo] = useState('')
  const [jLines, setJLines] = useState([
    { account: '1100', debit: '', credit: '' },
    { account: '4100', debit: '', credit: '' },
  ])
  // --- buku besar ---
  const [ledgerAccount, setLedgerAccount] = useState('1100')
  const [ledgerStart, setLedgerStart] = useState('')
  const [ledgerEnd, setLedgerEnd] = useState(todayStr())

  const coa = useMemo(() => getCoA(), [refresh])
  const journal = useMemo(() => getJournal(), [refresh])
  const trial = useMemo(() => getTrialBalance(), [refresh])

  const filteredJournal = useMemo(() => {
    return journal
      .filter((e) => (!fStart || e.date >= fStart) && (!fEnd || e.date <= fEnd) && (!fSource || e.source === fSource))
      .filter((e) => !fAccount || (e.lines || []).some((l) => l.account === fAccount))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id)))
  }, [journal, fStart, fEnd, fSource, fAccount])

  const ledger = useMemo(() => getLedger(ledgerAccount, ledgerStart || undefined, ledgerEnd || undefined), [ledgerAccount, ledgerStart, ledgerEnd, refresh])

  const jTotalDebit = jLines.reduce((s, l) => s + (Number(l.debit) || 0), 0)
  const jTotalCredit = jLines.reduce((s, l) => s + (Number(l.credit) || 0), 0)
  const jBalanced = jTotalDebit === jTotalCredit && jTotalDebit > 0

  const submitAccount = (e) => {
    e.preventDefault()
    try {
      addAccount(accForm)
      setAccForm({ code: '', name: '', type: 'beban' })
      setRefresh((r) => r + 1)
      toast({ title: `Akun ${accForm.code} ditambahkan` })
    } catch (err) { toast({ title: 'Gagal menambah akun', description: err.message, variant: 'destructive' }) }
  }
  const saveEdit = (code) => {
    if (!editName.trim()) return
    updateAccount(code, { name: editName.trim() })
    setEditCode(null); setRefresh((r) => r + 1)
  }
  const toggleActive = (acc) => {
    const used = journal.some((e) => (e.lines || []).some((l) => l.account === acc.code))
    if (acc.active !== false && used) {
      toast({ title: `Akun ${acc.code} sudah dipakai di jurnal. Hanya bisa dinonaktifkan, bukan dihapus`, description: 'Akun nonaktif tidak bisa dipakai di jurnal baru.' })
    }
    setAccountActive(acc.code, acc.active === false)
    setRefresh((r) => r + 1)
  }

  const submitJournal = (e) => {
    e.preventDefault()
    try {
      const entry = postJournal({
        date: jDate, memo: jMemo.trim() || 'Jurnal manual', source: 'manual',
        lines: jLines.map((l) => ({ account: l.account, debit: Number(l.debit) || 0, credit: Number(l.credit) || 0 })),
      })
      setJMemo('')
      setJLines([{ account: '1100', debit: '', credit: '' }, { account: '4100', debit: '', credit: '' }])
      setRefresh((r) => r + 1)
      toast({ title: `Jurnal ${entry.id} tersimpan`, description: `${rp(jTotalDebit)} · debit = kredit` })
    } catch (err) { toast({ title: 'Jurnal gagal disimpan', description: err.message, variant: 'destructive' }) }
  }

  return (
    <div className="p-4 md:p-7 max-w-6xl mx-auto">
      <h1 className="font-disp text-lg md:text-xl font-semibold mb-1">Akuntansi</h1>
      <p className="text-[13px] text-muted-foreground mb-5">Chart of Accounts, jurnal umum double-entry, dan buku besar. Semuanya dari jurnal tk_journal yang sama dengan POS, Pembelian, dan Invoice.</p>

      <div className="flex gap-2 mb-5 flex-wrap">
        {[['jurnal', 'Jurnal Umum'], ['coa', 'Chart of Accounts'], ['ledger', 'Buku Besar']].map(([k, label]) => (
          <Button key={k} size="sm" variant={tab === k ? 'default' : 'outline'} onClick={() => setTab(k)}>{label}</Button>
        ))}
        <span className="ml-auto text-[13px] self-center">Neraca saldo: debit {rp(trial.totalDebit)} = kredit {rp(trial.totalCredit)} {trial.balanced ? '· seimbang' : '· TIDAK SEIMBANG'}</span>
      </div>

      {tab === 'jurnal' && (
        <div className="space-y-4">
          <Card title="Tambah jurnal manual">
            <form onSubmit={submitJournal} className="space-y-3">
              <div className="flex flex-wrap gap-2.5 items-end">
                <Input label="Tanggal" type="date" value={jDate} onChange={(e) => setJDate(e.target.value)} required />
                <Input label="Keterangan / memo" value={jMemo} onChange={(e) => setJMemo(e.target.value)} />
                <span className="text-[12px] text-muted-foreground pb-2">Nomor berikutnya: <b className="font-mono">{nextJournalNumberFor(jDate)}</b></span>
              </div>
              {jLines.map((l, idx) => (
                <div key={idx} className="flex flex-wrap gap-2.5 items-end">
                  <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">Akun
                    <Select value={l.account} onValueChange={v => setJLines(jLines.map((x, i) => (i === idx ? { ...x, account: v } : x)))}>
                      <SelectTrigger className="border border-line rounded-[9px] px-3 py-2 text-[13px] font-normal text-foreground bg-white"><SelectValue placeholder="Pilih" /></SelectTrigger>
                      <SelectContent>
                      {coa.filter((a) => a.active !== false).map((a) => <SelectItem key={a.code} value={a.code}>{a.code} — {a.name}</SelectItem>)}
                      </SelectContent>
                    </Select></label>
                  <Input label="Debit (Rp)" type="number" value={l.debit} onChange={(e) => setJLines(jLines.map((x, i) => (i === idx ? { ...x, debit: e.target.value, credit: '' } : x)))} />
                  <Input label="Kredit (Rp)" type="number" value={l.credit} onChange={(e) => setJLines(jLines.map((x, i) => (i === idx ? { ...x, credit: e.target.value, debit: '' } : x)))} />
                  <Button size="sm" variant="outline" type="button" disabled={jLines.length <= 2} onClick={() => setJLines(jLines.filter((_, i) => i !== idx))}>Hapus baris</Button>
                </div>
              ))}
              <div className="flex flex-wrap gap-2 items-center">
                <Button size="sm" variant="outline" type="button" onClick={() => setJLines([...jLines, { account: '5200', debit: '', credit: '' }])}>+ Tambah baris</Button>
                <span className={`text-[13px] font-semibold ${jBalanced ? 'text-emerald-600' : 'text-red-600'}`}>
                  Total debit {rp(jTotalDebit)} · Total kredit {rp(jTotalCredit)} {jBalanced ? '· seimbang' : '· belum seimbang'}
                </span>
                <Button size="sm" type="submit" disabled={!jBalanced} className="ml-auto">Simpan jurnal</Button>
              </div>
            </form>
          </Card>

          <Card title={`Daftar jurnal (${filteredJournal.length})`}>
            <div className="flex flex-wrap gap-2.5 items-end mb-3">
              <Input label="Dari tanggal" type="date" value={fStart} onChange={(e) => setFStart(e.target.value)} />
              <Input label="Sampai tanggal" type="date" value={fEnd} onChange={(e) => setFEnd(e.target.value)} />
              <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">Akun
                <Select value={(fAccount) || '__all__'} onValueChange={v => setFAccount((v === '__all__' ? '' : v))}>
                  <SelectTrigger className="border border-line rounded-[9px] px-3 py-2 text-[13px] font-normal text-foreground bg-white"><SelectValue placeholder="Semua akun" /></SelectTrigger>
                  <SelectContent>
                  <SelectItem value="__all__">Semua akun</SelectItem>
                    {coa.map((a) => <SelectItem key={a.code} value={a.code}>{a.code} — {a.name}</SelectItem>)}
                  </SelectContent>
                </Select></label>
              <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">Sumber
                <Select value={fSource} onValueChange={v => setFSource(v)}>
                  <SelectTrigger className="border border-line rounded-[9px] px-3 py-2 text-[13px] font-normal text-foreground bg-white"><SelectValue placeholder="Pilih" /></SelectTrigger>
                  <SelectContent>
                  {SOURCES.map((s) => <SelectItem key={s} value={s}>{s === '' ? 'Semua sumber' : s}</SelectItem>)}
                  </SelectContent>
                </Select></label>
            </div>
            {filteredJournal.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada jurnal yang cocok dengan filter.</p>}
            {filteredJournal.map((e) => (
              <div key={e.id} className="py-3 border-b border-line last:border-0 text-[13px]">
                <div className="flex flex-wrap gap-2 items-center">
                  <b className="font-mono text-[12px]">{e.id}</b>
                  <span className="text-muted-foreground">{e.date}</span>
                  <Badge variant="outline">{e.source}</Badge>
                  {e.ref && <span className="text-muted-foreground font-mono text-[12px]">{e.ref}</span>}
                  <span className="ml-auto font-semibold">{rp((e.lines || []).reduce((s, l) => s + (l.debit || 0), 0))}</span>
                </div>
                <p className="text-muted-foreground mt-1">{e.memo}</p>
                <div className="mt-1 space-y-0.5">
                  {(e.lines || []).map((l, i) => (
                    <p key={i} className="text-[12px] flex justify-between gap-4">
                      <span>{l.account} — {l.accountName}</span>
                      <span>{l.debit > 0 ? <span className="text-emerald-600">Debit {rp(l.debit)}</span> : <span className="text-red-600">Kredit {rp(l.credit)}</span>}</span>
                    </p>
                  ))}
                </div>
              </div>
            ))}
          </Card>
        </div>
      )}

      {tab === 'coa' && (
        <div className="space-y-4">
          <Card title="Tambah akun baru">
            <form onSubmit={submitAccount} className="flex flex-wrap gap-2.5 items-end">
              <Input label="Kode (4 digit)" value={accForm.code} onChange={(e) => setAccForm({ ...accForm, code: e.target.value })} required />
              <Input label="Nama akun" value={accForm.name} onChange={(e) => setAccForm({ ...accForm, name: e.target.value })} required />
              <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">Jenis
                <Select value={accForm.type} onValueChange={v => setAccForm({ ...accForm, type: v })}>
                  <SelectTrigger className="border border-line rounded-[9px] px-3 py-2 text-[13px] font-normal text-foreground bg-white"><SelectValue placeholder="Pilih" /></SelectTrigger>
                  <SelectContent>
                  {Object.entries(ACCOUNT_TYPE_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                  </SelectContent>
                </Select></label>
              <Button size="sm" type="submit">Tambah akun</Button>
            </form>
          </Card>
          <Card title="Daftar akun">
            <Table>
              <TableHeader><TableRow><TableHead>Kode</TableHead><TableHead>Nama</TableHead><TableHead>Jenis</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Aksi</TableHead></TableRow></TableHeader>
              <TableBody>
                {coa.map((a) => (
                  <TableRow key={a.code}>
                    <TableCell className="font-mono font-semibold">{a.code}</TableCell>
                    <TableCell>
                      {editCode === a.code
                        ? <span className="flex gap-2"><ShadInput className="border border-line rounded px-2 py-1 text-[13px]" value={editName} onChange={(e) => setEditName(e.target.value)} /><Button size="sm" onClick={() => saveEdit(a.code)}>Simpan</Button></span>
                        : a.name}
                    </TableCell>
                    <TableCell>{ACCOUNT_TYPE_LABEL[a.type] || a.type}</TableCell>
                    <TableCell>{a.active === false ? <Badge variant="destructive">Nonaktif</Badge> : <Badge variant="outline">Aktif</Badge>}</TableCell>
                    <TableCell className="text-right space-x-2">
                      <Button size="sm" variant="outline" onClick={() => { setEditCode(a.code); setEditName(a.name) }}>Ubah nama</Button>
                      <Button size="sm" variant="outline" onClick={() => toggleActive(a)}>{a.active === false ? 'Aktifkan' : 'Nonaktifkan'}</Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <p className="text-[12px] text-muted-foreground mt-3">Akun yang sudah dipakai di jurnal tidak bisa dihapus. Akun itu hanya bisa dinonaktifkan, supaya laporan lama tetap bisa ditelusur.</p>
          </Card>
        </div>
      )}

      {tab === 'ledger' && (
        <Card title="Buku besar per akun">
          <div className="flex flex-wrap gap-2.5 items-end mb-3">
            <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">Akun
              <Select value={ledgerAccount} onValueChange={v => setLedgerAccount(v)}>
                <SelectTrigger className="border border-line rounded-[9px] px-3 py-2 text-[13px] font-normal text-foreground bg-white"><SelectValue placeholder="Pilih" /></SelectTrigger>
                <SelectContent>
                {coa.map((a) => <SelectItem key={a.code} value={a.code}>{a.code} — {a.name}</SelectItem>)}
                </SelectContent>
              </Select></label>
            <Input label="Dari tanggal" type="date" value={ledgerStart} onChange={(e) => setLedgerStart(e.target.value)} />
            <Input label="Sampai tanggal" type="date" value={ledgerEnd} onChange={(e) => setLedgerEnd(e.target.value)} />
          </div>
          <p className="text-[13px] mb-3">Saldo awal: <b>{rp(ledger.opening)}</b> · Saldo akhir: <b>{rp(ledger.closing)}</b></p>
          {ledger.rows.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada mutasi pada akun ini di periode tersebut.</p>}
          {ledger.rows.length > 0 && (
            <Table>
              <TableHeader><TableRow><TableHead>Tanggal</TableHead><TableHead>Jurnal</TableHead><TableHead>Keterangan</TableHead><TableHead className="text-right">Debit</TableHead><TableHead className="text-right">Kredit</TableHead><TableHead className="text-right">Saldo</TableHead></TableRow></TableHeader>
              <TableBody>
                {ledger.rows.map((r, i) => (
                  <TableRow key={i}>
                    <TableCell>{r.date}</TableCell>
                    <TableCell className="font-mono text-[12px]">{r.journalId}</TableCell>
                    <TableCell className="text-muted-foreground">{r.memo}{r.ref ? ` (${r.ref})` : ''}</TableCell>
                    <TableCell className="text-right">{r.debit ? rp(r.debit) : '—'}</TableCell>
                    <TableCell className="text-right">{r.credit ? rp(r.credit) : '—'}</TableCell>
                    <TableCell className="text-right font-semibold">{rp(r.balance)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      )}
    </div>
  )
}
