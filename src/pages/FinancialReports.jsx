import { useState, useMemo } from 'react'
import { Card } from './Dashboard.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Input } from './Inventory.jsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table.jsx'
import {
  getProfitLoss, getBalanceSheet, getCashFlow, getLedger, downloadCsv, rp, todayStr,
} from '../lib/accounting.js'

const monthStart = () => todayStr().slice(0, 8) + '01'

// Baris akun yang bisa diklik untuk melihat rincian jurnal penyusunnya.
function AccountRow({ code, name, balance, start, end, negative }) {
  const [open, setOpen] = useState(false)
  const ledger = useMemo(() => (open ? getLedger(code, start || undefined, end || undefined) : null), [open, code, start, end])
  return (
    <>
      <TableRow className="cursor-pointer" onClick={() => setOpen(!open)}>
        <TableCell>{code} — {name}</TableCell>
        <TableCell className={`text-right font-semibold ${negative ? 'text-red-600' : ''}`}>{rp(balance)}</TableCell>
      </TableRow>
      {open && ledger && (
        <TableRow>
          <TableCell colSpan={2} className="bg-muted/40">
            <p className="text-xs font-semibold mb-1">Rincian jurnal ({ledger.rows.length} baris){ledger.opening ? ` · saldo awal ${rp(ledger.opening)}` : ''}</p>
            {ledger.rows.length === 0 && <p className="text-xs text-muted-foreground">Tidak ada mutasi di periode ini.</p>}
            {ledger.rows.map((r, i) => (
              <p key={i} className="text-xs flex justify-between gap-4">
                <span>{r.date} · {r.journalId} · {r.memo}</span>
                <span>{r.debit ? `Debit ${rp(r.debit)}` : `Kredit ${rp(r.credit)}`}</span>
              </p>
            ))}
          </TableCell>
        </TableRow>
      )}
    </>
  )
}

export default function FinancialReports() {
  const [start, setStart] = useState(monthStart())
  const [end, setEnd] = useState(todayStr())
  const [tab, setTab] = useState('pl') // pl | bs | cf

  const pl = useMemo(() => getProfitLoss(start || undefined, end || undefined), [start, end])
  const bs = useMemo(() => getBalanceSheet(end || undefined), [start, end])
  const cf = useMemo(() => getCashFlow(start || undefined, end || undefined), [start, end])

  const exportCsv = () => {
    if (tab === 'pl') {
      downloadCsv(`laba-rugi-${start}-sd-${end}.csv`, ['Akun', 'Jumlah (Rp)'], [
        ...pl.revenue.perAccount.map((a) => [`${a.code} ${a.name} (Pendapatan)`, a.balance]),
        ['TOTAL PENDAPATAN', pl.revenue.total],
        ...pl.expense.perAccount.map((a) => [`${a.code} ${a.name} (Beban)`, a.balance]),
        ['TOTAL BEBAN', pl.expense.total],
        ['LABA BERSIH', pl.netProfit],
      ])
    } else if (tab === 'bs') {
      downloadCsv(`neraca-${end}.csv`, ['Akun', 'Jumlah (Rp)'], [
        ...bs.assets.perAccount.map((a) => [`${a.code} ${a.name} (Aset)`, a.balance]),
        ['TOTAL ASET', bs.totalAssets],
        ...bs.liabilities.perAccount.map((a) => [`${a.code} ${a.name} (Kewajiban)`, a.balance]),
        ...bs.equity.perAccount.map((a) => [`${a.code} ${a.name} (Modal)`, a.balance]),
        ['Laba berjalan', bs.retainedProfit],
        ['TOTAL KEWAJIBAN + MODAL + LABA', bs.totalLiabEquity],
      ])
    } else {
      const rows = []
      for (const [key, label] of [['operasi', 'Operasi'], ['investasi', 'Investasi'], ['pendanaan', 'Pendanaan']]) {
        rows.push([`Arus kas ${label} — masuk`, cf.groups[key].masuk])
        rows.push([`Arus kas ${label} — keluar`, -cf.groups[key].keluar])
        rows.push([`Arus kas bersih ${label}`, cf.groups[key].masuk - cf.groups[key].keluar])
      }
      rows.push(['Saldo awal kas & bank', cf.opening], ['Kenaikan/penurunan kas bersih', cf.netChange], ['Saldo akhir kas & bank', cf.closing])
      downloadCsv(`arus-kas-${start}-sd-${end}.csv`, ['Keterangan', 'Jumlah (Rp)'], rows)
    }
  }

  return (
    <div className="p-4 md:p-7 max-w-6xl mx-auto">
      <h1 className="font-disp text-lg md:text-xl font-semibold mb-1">Laporan Keuangan</h1>
      <p className="text-[13px] text-muted-foreground mb-5">Semua angka dihitung langsung dari jurnal (tk_journal). Klik baris akun untuk melihat rincian jurnal penyusunnya.</p>

      <div className="flex flex-wrap gap-2.5 items-end mb-5">
        <Input label="Dari tanggal" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        <Input label="Sampai tanggal" type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
        <Button variant="outline" size="sm" onClick={exportCsv}>Ekspor CSV</Button>
      </div>

      <div className="flex gap-2 mb-5 flex-wrap">
        {[['pl', 'Laba-Rugi'], ['bs', 'Neraca'], ['cf', 'Arus Kas']].map(([k, label]) => (
          <Button key={k} size="sm" variant={tab === k ? 'default' : 'outline'} onClick={() => setTab(k)}>{label}</Button>
        ))}
      </div>

      {tab === 'pl' && (
        <Card title={`Laba-Rugi · ${start || 'awal'} s.d. ${end || 'hari ini'}`}>
          <Table>
            <TableHeader><TableRow><TableHead>Akun</TableHead><TableHead className="text-right">Jumlah</TableHead></TableRow></TableHeader>
            <TableBody>
              <TableRow><TableCell colSpan={2} className="font-semibold bg-muted/40">Pendapatan</TableCell></TableRow>
              {pl.revenue.perAccount.length === 0 && <TableRow><TableCell colSpan={2} className="text-muted-foreground">Belum ada pendapatan di periode ini.</TableCell></TableRow>}
              {pl.revenue.perAccount.map((a) => <AccountRow key={a.code} code={a.code} name={a.name} balance={a.balance} start={start} end={end} />)}
              <TableRow><TableCell className="font-semibold">Total Pendapatan</TableCell><TableCell className="text-right font-semibold">{rp(pl.revenue.total)}</TableCell></TableRow>
              <TableRow><TableCell colSpan={2} className="font-semibold bg-muted/40">Beban</TableCell></TableRow>
              {pl.expense.perAccount.length === 0 && <TableRow><TableCell colSpan={2} className="text-muted-foreground">Belum ada beban di periode ini.</TableCell></TableRow>}
              {pl.expense.perAccount.map((a) => <AccountRow key={a.code} code={a.code} name={a.name} balance={a.balance} start={start} end={end} />)}
              <TableRow><TableCell className="font-semibold">Total Beban</TableCell><TableCell className="text-right font-semibold">{rp(pl.expense.total)}</TableCell></TableRow>
              <TableRow><TableCell className="font-semibold text-base">Laba Bersih</TableCell><TableCell className={`text-right font-semibold text-base ${pl.netProfit >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>{rp(pl.netProfit)}</TableCell></TableRow>
            </TableBody>
          </Table>
        </Card>
      )}

      {tab === 'bs' && (
        <Card title={`Neraca · per ${end || 'hari ini'} (saldo kumulatif dari seluruh jurnal)`}>
          <Table>
            <TableHeader><TableRow><TableHead>Akun</TableHead><TableHead className="text-right">Jumlah</TableHead></TableRow></TableHeader>
            <TableBody>
              <TableRow><TableCell colSpan={2} className="font-semibold bg-muted/40">Aset</TableCell></TableRow>
              {bs.assets.perAccount.length === 0 && <TableRow><TableCell colSpan={2} className="text-muted-foreground">Belum ada aset tercatat.</TableCell></TableRow>}
              {bs.assets.perAccount.map((a) => <AccountRow key={a.code} code={a.code} name={a.name} balance={a.balance} start="" end={end} />)}
              <TableRow><TableCell className="font-semibold">Total Aset</TableCell><TableCell className="text-right font-semibold">{rp(bs.totalAssets)}</TableCell></TableRow>
              <TableRow><TableCell colSpan={2} className="font-semibold bg-muted/40">Kewajiban</TableCell></TableRow>
              {bs.liabilities.perAccount.map((a) => <AccountRow key={a.code} code={a.code} name={a.name} balance={a.balance} start="" end={end} />)}
              <TableRow><TableCell colSpan={2} className="font-semibold bg-muted/40">Modal & Laba</TableCell></TableRow>
              {bs.equity.perAccount.map((a) => <AccountRow key={a.code} code={a.code} name={a.name} balance={a.balance} start="" end={end} />)}
              <TableRow><TableCell>Laba berjalan (dari seluruh laba-rugi s.d. tanggal neraca)</TableCell><TableCell className="text-right font-semibold">{rp(bs.retainedProfit)}</TableCell></TableRow>
              <TableRow><TableCell className="font-semibold">Total Kewajiban + Modal + Laba</TableCell><TableCell className="text-right font-semibold">{rp(bs.totalLiabEquity)}</TableCell></TableRow>
              <TableRow>
                <TableCell className="font-semibold">Status neraca</TableCell>
                <TableCell className={`text-right font-semibold ${bs.balanced ? 'text-emerald-600' : 'text-red-600'}`}>
                  {bs.balanced ? 'Seimbang' : `Selisih ${rp(bs.totalAssets - bs.totalLiabEquity)}`}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </Card>
      )}

      {tab === 'cf' && (
        <div className="space-y-4">
          <Card title={`Arus Kas · ${start || 'awal'} s.d. ${end || 'hari ini'}`}>
            <Table>
              <TableHeader><TableRow><TableHead>Keterangan</TableHead><TableHead className="text-right">Jumlah</TableHead></TableRow></TableHeader>
              <TableBody>
                <TableRow><TableCell>Saldo awal kas & bank (1100 + 1110)</TableCell><TableCell className="text-right font-semibold">{rp(cf.opening)}</TableCell></TableRow>
                {Object.entries({ operasi: 'Arus kas operasi', investasi: 'Arus kas investasi', pendanaan: 'Arus kas pendanaan' }).map(([key, label]) => (
                  <TableRow key={key}>
                    <TableCell>{label} <span className="text-muted-foreground text-[12px]">(masuk {rp(cf.groups[key].masuk)} − keluar {rp(cf.groups[key].keluar)})</span></TableCell>
                    <TableCell className={`text-right font-semibold ${cf.groups[key].masuk - cf.groups[key].keluar >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>{rp(cf.groups[key].masuk - cf.groups[key].keluar)}</TableCell>
                  </TableRow>
                ))}
                <TableRow><TableCell className="font-semibold">Kenaikan / (penurunan) kas bersih</TableCell><TableCell className="text-right font-semibold">{rp(cf.netChange)}</TableCell></TableRow>
                <TableRow><TableCell className="font-semibold text-base">Saldo akhir kas & bank</TableCell><TableCell className="text-right font-semibold text-base">{rp(cf.closing)}</TableCell></TableRow>
              </TableBody>
            </Table>
            <p className="text-[12px] text-muted-foreground mt-3">Klasifikasi: operasi = lawan akun pendapatan, beban, piutang, hutang, PPN, uang muka; pendanaan = modal & kewajiban lain; investasi = aset non-kas (misal persediaan). Rincian per jurnal ada di bawah.</p>
          </Card>
          {Object.entries({ operasi: 'Operasi', investasi: 'Investasi', pendanaan: 'Pendanaan' }).map(([key, label]) => (
            <Card key={key} title={`Rincian arus kas ${label.toLowerCase()} (${cf.groups[key].rows.length} baris kas)`}>
              {cf.groups[key].rows.length === 0 && <p className="text-muted-foreground text-[13px]">Tidak ada mutasi kas {label.toLowerCase()} di periode ini.</p>}
              {cf.groups[key].rows.map((r, i) => (
                <p key={i} className="text-[13px] flex flex-wrap justify-between gap-2 py-1.5 border-b border-line last:border-0">
                  <span>{r.date} · {r.journalId} · {r.memo} <span className="text-muted-foreground">({r.accountName} ↔ {r.lawan})</span></span>
                  <span className={r.masuk > 0 ? 'text-emerald-600 font-semibold' : 'text-red-600 font-semibold'}>{r.masuk > 0 ? `+ ${rp(r.masuk)}` : `− ${rp(r.keluar)}`}</span>
                </p>
              ))}
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
