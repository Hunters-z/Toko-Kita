import { useState, useMemo, useRef } from 'react'
import { Card } from './Dashboard.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table.jsx'
import { toast } from '../components/ui/use-toast.jsx'
import { getStore, setStore } from '../lib/erpModulesStore.js'
import {
  getJournal, getAccountBalance, getActiveAccounts, postJournal,
  BANK_STATEMENT_KEY, BANK_RECON_KEY, rp, todayStr,
} from '../lib/accounting.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'

// Rekonsiliasi bank MANUAL — batas jujur: tanpa sinkron bank otomatis.
// Mutasi bank diimpor dari file CSV (kolom: tanggal, keterangan, debit, kredit),
// lalu dicocokkan satu per satu dengan baris jurnal akun Bank (1110).
// Format tanggal CSV diterima: YYYY-MM-DD atau DD/MM/YYYY atau DD-MM-YYYY.

function parseDate(raw) {
  const s = String(raw || '').trim()
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return ''
}
function parseCsv(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  if (lines.length < 2) throw new Error('File CSV kosong atau hanya berisi header')
  const split = (line) => {
    const out = []
    let cur = '', inQ = false
    for (const ch of line) {
      if (ch === '"') inQ = !inQ
      else if (ch === ',' && !inQ) { out.push(cur); cur = '' }
      else cur += ch
    }
    out.push(cur)
    return out.map((v) => v.trim().replace(/^"|"$/g, ''))
  }
  const header = split(lines[0]).map((h) => h.toLowerCase())
  const idx = (names) => header.findIndex((h) => names.some((n) => h.includes(n)))
  const iDate = idx(['tanggal', 'date']), iDesc = idx(['keterangan', 'deskripsi', 'description'])
  const iDebit = idx(['debit', 'masuk']), iCredit = idx(['kredit', 'credit', 'keluar'])
  if (iDate < 0 || iDebit < 0 || iCredit < 0) {
    throw new Error('Header CSV tidak dikenali. Butuh kolom: tanggal, keterangan, debit, kredit.')
  }
  const rows = []
  for (const line of lines.slice(1)) {
    const c = split(line)
    const date = parseDate(c[iDate])
    if (!date) continue
    const debit = Math.round(Number(String(c[iDebit] || '').replace(/[^0-9.-]/g, '')) || 0)
    const credit = Math.round(Number(String(c[iCredit] || '').replace(/[^0-9.-]/g, '')) || 0)
    if (debit === 0 && credit === 0) continue
    rows.push({
      id: 'STMT-' + Date.now().toString(36) + '-' + rows.length,
      date, desc: iDesc >= 0 ? (c[iDesc] || '-') : '-',
      debit, credit, importedAt: todayStr(),
    })
  }
  if (rows.length === 0) throw new Error('Tidak ada baris mutasi yang bisa dibaca dari CSV')
  return rows
}

export default function BankReconciliation() {
  const [refresh, setRefresh] = useState(0)
  const fileRef = useRef(null)
  const [adjust, setAdjust] = useState({}) // { [stmtId]: { type, account } }
  const [matchSel, setMatchSel] = useState({}) // { [stmtId]: journalId }

  const statements = useMemo(() => getStore(BANK_STATEMENT_KEY, []), [refresh])
  const recon = useMemo(() => getStore(BANK_RECON_KEY, []), [refresh])
  const journal = useMemo(() => getJournal(), [refresh])
  const bankBalance = getAccountBalance('1110')

  // Baris jurnal Bank (1110) — kandidat pencocokan.
  const bankLines = useMemo(() => {
    const rows = []
    for (const e of journal) {
      for (const l of e.lines || []) {
        if (l.account !== '1110') continue
        rows.push({ journalId: e.id, date: e.date, memo: e.memo, ref: e.ref, source: e.source, debit: l.debit || 0, credit: l.credit || 0 })
      }
    }
    return rows.sort((a, b) => String(b.date).localeCompare(String(a.date)))
  }, [journal])

  const matchedJournalIds = new Set(recon.map((r) => r.journalId).filter(Boolean))
  const matchedStmtIds = new Set(recon.map((r) => r.statementId))
  const unmatchedStmts = statements.filter((s) => !matchedStmtIds.has(s.id))
  const unmatchedLines = bankLines.filter((l) => !matchedJournalIds.has(l.journalId))
  const stmtTotal = statements.reduce((s, x) => s + (x.debit - x.credit), 0)
  const matchedTotal = recon.filter((r) => r.statementId).reduce((s, r) => {
    const st = statements.find((x) => x.id === r.statementId)
    return s + (st ? st.debit - st.credit : 0)
  }, 0)

  const importCsv = (file) => {
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const rows = parseCsv(String(reader.result || ''))
        setStore(BANK_STATEMENT_KEY, [...rows, ...statements])
        setRefresh((r) => r + 1)
        toast({ title: `${rows.length} mutasi bank diimpor`, description: 'Cocokkan satu per satu dengan jurnal Bank (1110) di bawah.' })
      } catch (err) { toast({ title: 'Impor gagal', description: err.message, variant: 'destructive' }) }
    }
    reader.readAsText(file)
  }

  const match = (stmt) => {
    const journalId = matchSel[stmt.id]
    if (!journalId) { toast({ title: 'Pilih dulu baris jurnal Bank yang cocok', variant: 'destructive' }); return }
    const line = bankLines.find((l) => l.journalId === journalId)
    if (!line) return
    const sameAmount = (line.debit - line.credit) === (stmt.debit - stmt.credit)
    setStore(BANK_RECON_KEY, [...recon, { id: 'REC-' + Date.now().toString(36), statementId: stmt.id, journalId, matchedAt: todayStr(), amountMatch: sameAmount }])
    setRefresh((r) => r + 1)
    toast({ title: `Mutasi ${stmt.date} ditandai cocok dengan ${journalId}`, description: sameAmount ? 'Nominal sama.' : 'Nominal berbeda. Cek selisihnya.' })
  }

  const unmatch = (recId) => {
    setStore(BANK_RECON_KEY, recon.filter((r) => r.id !== recId))
    setRefresh((r) => r + 1)
  }

  const adjustStmt = (stmt) => {
    const a = adjust[stmt.id] || { type: 'biaya', account: '5200' }
    const amt = stmt.debit > 0 ? stmt.debit : stmt.credit
    try {
      let entry
      if (a.type === 'biaya') {
        // Biaya bank di rekening koran tapi belum di buku: debit Beban, kredit Bank.
        entry = postJournal({ date: stmt.date, memo: `Penyesuaian rekonsiliasi bank: ${stmt.desc}`, ref: stmt.id, source: 'penyesuaian', lines: [{ account: a.account, debit: amt, credit: 0 }, { account: '1110', debit: 0, credit: amt }] })
      } else {
        // Pemasukan di rekening koran tapi belum di buku: debit Bank, kredit akun lawan.
        entry = postJournal({ date: stmt.date, memo: `Penyesuaian rekonsiliasi bank: ${stmt.desc}`, ref: stmt.id, source: 'penyesuaian', lines: [{ account: '1110', debit: amt, credit: 0 }, { account: a.account, debit: 0, credit: amt }] })
      }
      setStore(BANK_RECON_KEY, [...recon, { id: 'REC-' + Date.now().toString(36), statementId: stmt.id, journalId: entry.id, matchedAt: todayStr(), amountMatch: true, adjustment: true }])
      setRefresh((r) => r + 1)
      toast({ title: `Jurnal penyesuaian ${entry.id} dibuat`, description: `${stmt.desc} · ${rp(amt)}` })
    } catch (err) { toast({ title: 'Penyesuaian gagal', description: err.message, variant: 'destructive' }) }
  }

  const clearAll = () => {
    if (!window.confirm('Hapus semua mutasi bank yang diimpor dan semua pencocokan? Jurnal yang sudah dibuat tetap ada.')) return
    setStore(BANK_STATEMENT_KEY, []); setStore(BANK_RECON_KEY, [])
    setRefresh((r) => r + 1)
  }

  return (
    <div className="p-4 md:p-7 max-w-6xl mx-auto">
      <h1 className="font-disp text-lg md:text-xl font-semibold mb-1">Rekonsiliasi Bank</h1>
      <p className="text-[13px] text-muted-foreground mb-5">Rekonsiliasi manual: impor mutasi bank dari CSV, lalu cocokkan dengan jurnal akun Bank (1110). <b>Tanpa sinkron bank otomatis</b>. Tidak ada koneksi ke bank mana pun.</p>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5">
        <div className="card p-5"><p className="text-[12px] text-muted-foreground">Saldo Bank di buku (1110)</p><p className="font-disp font-semibold text-lg">{rp(bankBalance)}</p></div>
        <div className="card p-5"><p className="text-[12px] text-muted-foreground">Mutasi bank diimpor ({statements.length} baris)</p><p className="font-disp font-semibold text-lg">{rp(stmtTotal)}</p><p className="text-[12px] text-muted-foreground">Sudah dicocokkan: {rp(matchedTotal)}</p></div>
        <div className="card p-5"><p className="text-[12px] text-muted-foreground">Belum cocok</p><p className="font-disp font-semibold text-lg">{unmatchedStmts.length} mutasi · {unmatchedLines.length} baris jurnal</p><p className="text-[12px] text-muted-foreground">Selisih mutasi belum cocok: {rp(stmtTotal - matchedTotal)}</p></div>
      </div>

      <Card title="Impor mutasi bank (CSV)">
        <div className="flex flex-wrap gap-2 items-center">
          <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importCsv(f); e.target.value = '' }} />
          <Button size="sm" onClick={() => fileRef.current?.click()}>Pilih file CSV</Button>
          <span className="text-[12px] text-muted-foreground">Format: header <span className="font-mono">tanggal,keterangan,debit,kredit</span>. Contoh: <span className="font-mono">2026-11-28,Transfer masuk,500000,0</span></span>
          {statements.length > 0 && <Button size="sm" variant="outline" className="ml-auto" onClick={clearAll}>Hapus semua impor</Button>}
        </div>
      </Card>

      <div className="mt-4 bg-white border border-line rounded-2xl p-5">
        <h2 className="font-disp font-semibold mb-3">Mutasi bank yang belum cocok ({unmatchedStmts.length})</h2>
        {unmatchedStmts.length === 0 && <p className="text-muted-foreground text-[13px]">Semua mutasi sudah dicocokkan, atau belum ada impor CSV.</p>}
        {unmatchedStmts.map((s) => {
          const a = adjust[s.id] || { type: 'biaya', account: '5200' }
          return (
            <div key={s.id} className="py-3 border-b border-line last:border-0 text-[13px]">
              <div className="flex flex-wrap gap-3 items-center">
                <span>{s.date}</span><b>{s.desc}</b>
                <span className={`ml-auto font-semibold ${s.debit > 0 ? 'text-emerald-600' : 'text-red-600'}`}>{s.debit > 0 ? `+ ${rp(s.debit)}` : `− ${rp(s.credit)}`}</span>
              </div>
              <div className="flex flex-wrap gap-2 items-end mt-2">
                <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">Cocok dengan jurnal Bank
                  <Select value={(matchSel[s.id] || '') || '__all__'} onValueChange={v => setMatchSel({ ...matchSel, [s.id]: (v === '__all__' ? '' : v) })}>
                    <SelectTrigger className="border border-line rounded-[9px] px-3 py-2 text-[13px] font-normal text-foreground bg-white"><SelectValue placeholder="— pilih baris jurnal —" /></SelectTrigger>
                    <SelectContent>
                    <SelectItem value="__all__">— pilih baris jurnal —</SelectItem>
                      {unmatchedLines.map((l) => (
                        <SelectItem key={l.journalId} value={l.journalId}>{l.date} · {l.journalId} · {l.memo} · {l.debit > 0 ? `+${rp(l.debit)}` : `−${rp(l.credit)}`}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select></label>
                <Button size="sm" onClick={() => match(s)}>Tandai cocok</Button>
                <span className="text-muted-foreground text-[12px] pb-2">atau buat jurnal penyesuaian:</span>
                <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">Jenis
                  <Select value={a.type} onValueChange={v => setAdjust({ ...adjust, [s.id]: { ...a, type: v } })}>
                    <SelectTrigger className="border border-line rounded-[9px] px-3 py-2 text-[13px] font-normal text-foreground bg-white"><SelectValue placeholder="Pilih" /></SelectTrigger>
                    <SelectContent>
                    <SelectItem value="biaya">Biaya bank / potongan (keluar)</SelectItem>
                      <SelectItem value="masuk">Pemasukan belum tercatat (masuk)</SelectItem>
                    </SelectContent>
                  </Select></label>
                <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">Akun lawan
                  <Select value={a.account} onValueChange={v => setAdjust({ ...adjust, [s.id]: { ...a, account: v } })}>
                    <SelectTrigger className="border border-line rounded-[9px] px-3 py-2 text-[13px] font-normal text-foreground bg-white"><SelectValue placeholder="Pilih" /></SelectTrigger>
                    <SelectContent>
                    {getActiveAccounts().filter((x) => x.code !== '1110').map((x) => <SelectItem key={x.code} value={x.code}>{x.code} — {x.name}</SelectItem>)}
                    </SelectContent>
                  </Select></label>
                <Button size="sm" variant="outline" onClick={() => adjustStmt(s)}>Buat jurnal penyesuaian</Button>
              </div>
            </div>
          )
        })}
      </div>

      <div className="mt-4 bg-white border border-line rounded-2xl p-5">
        <h2 className="font-disp font-semibold mb-3">Sudah dicocokkan ({recon.length})</h2>
        {recon.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada pencocokan.</p>}
        {recon.map((r) => {
          const s = statements.find((x) => x.id === r.statementId)
          return (
            <div key={r.id} className="flex flex-wrap gap-3 py-2 text-[13px] border-b border-line last:border-0 items-center">
              <span>{s ? `${s.date} · ${s.desc} · ${s.debit > 0 ? `+${rp(s.debit)}` : `−${rp(s.credit)}`}` : '(mutasi dihapus)'}</span>
              <span className="text-muted-foreground">↔ jurnal {r.journalId}</span>
              {r.adjustment && <Badge variant="outline">Jurnal penyesuaian</Badge>}
              {!r.amountMatch && <Badge variant="destructive">Nominal berbeda</Badge>}
              <Button size="sm" variant="outline" className="ml-auto" onClick={() => unmatch(r.id)}>Batalkan cocok</Button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
