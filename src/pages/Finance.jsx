import React, { useState, useMemo } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { Badge } from '../components/ui/badge';
import { toast } from '../components/ui/use-toast.jsx';
import {
  getJournal, getCashSummary, getActiveAccounts, postJournal, rp, todayStr,
} from '../lib/accounting.js';
import { DollarSign, TrendingUp, TrendingDown, Plus, Wallet, Landmark, ChevronDown, ChevronRight } from 'lucide-react';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'

const monthStart = () => todayStr().slice(0, 8) + '01';

// Satu baris jurnal yang bisa dibuka untuk melihat rincian debit/kreditnya.
function JournalRow({ e, children }) {
  const [open, setOpen] = useState(false);
  const total = (e.lines || []).reduce((s, l) => s + (l.debit || 0), 0);
  return (
    <>
      <TableRow className="cursor-pointer" onClick={() => setOpen(!open)}>
        <TableCell className="font-mono text-xs">
          {open ? <ChevronDown className="w-3 h-3 inline mr-1" /> : <ChevronRight className="w-3 h-3 inline mr-1" />}
          {e.id}<br /><span className="text-muted-foreground">{e.date}</span>
        </TableCell>
        <TableCell>{children}</TableCell>
        <TableCell className="text-sm text-muted-foreground">{e.memo}</TableCell>
        <TableCell><Badge variant="outline">{e.source}</Badge></TableCell>
        <TableCell className="text-right font-bold">Rp {total.toLocaleString('id-ID')}</TableCell>
      </TableRow>
      {open && (
        <TableRow>
          <TableCell colSpan={5} className="bg-muted/40">
            <div className="text-xs space-y-1">
              {e.ref && <p>Referensi: <span className="font-mono">{e.ref}</span></p>}
              {(e.lines || []).map((l, i) => (
                <p key={i} className="flex justify-between gap-4">
                  <span>{l.account} — {l.accountName}</span>
                  <span>
                    {l.debit > 0 && <span className="text-emerald-600">Debit Rp {l.debit.toLocaleString('id-ID')}</span>}
                    {l.credit > 0 && <span className="text-rose-600">Kredit Rp {l.credit.toLocaleString('id-ID')}</span>}
                  </span>
                </p>
              ))}
            </div>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}

export default function Finance() {
  const [refresh, setRefresh] = useState(0);
  const [start, setStart] = useState(monthStart());
  const [end, setEnd] = useState(todayStr());
  const [type, setType] = useState('Pemasukan');
  const [counterAccount, setCounterAccount] = useState('4100');
  const [cashAccount, setCashAccount] = useState('1100');
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');

  const journal = useMemo(() => getJournal(), [refresh]);
  const summary = useMemo(() => getCashSummary(start, end), [refresh, start, end]);
  const bukuKas = useMemo(
    () => journal.filter((e) => e.source === 'buku-kas' && e.date >= start && e.date <= end)
      .sort((a, b) => String(b.date).localeCompare(String(a.date))),
    [journal, start, end],
  );
  const recent = useMemo(
    () => [...journal].sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id))).slice(0, 10),
    [journal],
  );
  const lawanOptions = useMemo(() => {
    const all = getActiveAccounts().filter((a) => a.code !== '1100' && a.code !== '1110');
    return type === 'Pemasukan'
      ? all.filter((a) => ['pendapatan', 'kewajiban', 'aset'].includes(a.type))
      : all.filter((a) => ['beban', 'aset', 'kewajiban'].includes(a.type));
  }, [type]);

  const handleAdd = (e) => {
    e.preventDefault();
    const amt = Math.round(Number(amount));
    if (!amt || amt <= 0) { toast({ title: 'Nominal tidak valid', variant: 'destructive' }); return; }
    if (!category.trim()) { toast({ title: 'Kategori wajib diisi', variant: 'destructive' }); return; }
    try {
      const entry = postJournal({
        date: todayStr(),
        memo: `${category.trim()}${note ? ' — ' + note.trim() : ''}`,
        source: 'buku-kas',
        lines: type === 'Pemasukan'
          ? [{ account: cashAccount, debit: amt, credit: 0 }, { account: counterAccount, debit: 0, credit: amt }]
          : [{ account: counterAccount, debit: amt, credit: 0 }, { account: cashAccount, debit: 0, credit: amt }],
      });
      setCategory(''); setAmount(''); setNote('');
      setRefresh((r) => r + 1);
      toast({ title: `Buku kas tercatat (${entry.id})`, description: `${type} ${rp(amt)} — jurnal sudah dibuat` });
    } catch (err) {
      toast({ title: 'Gagal mencatat', description: err.message, variant: 'destructive' });
    }
  };

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Keuangan</h1>
          <p className="text-sm text-muted-foreground">Saldo dan arus kas dihitung dari jurnal akuntansi (double-entry).</p>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <label className="text-muted-foreground">Periode</label>
          <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} className="w-40" />
          <span className="text-muted-foreground">s.d.</span>
          <Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="w-40" />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="card">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Saldo Kas (1100)</CardTitle>
            <Wallet className="w-4 h-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{rp(summary.kas)}</div>
            <p className="text-xs text-muted-foreground mt-1">Saldo akun Kas dari jurnal</p>
          </CardContent>
        </Card>
        <Card className="card">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Saldo Bank (1110)</CardTitle>
            <Landmark className="w-4 h-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{rp(summary.bank)}</div>
            <p className="text-xs text-muted-foreground mt-1">Saldo akun Bank dari jurnal</p>
          </CardContent>
        </Card>
        <Card className="card">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-emerald-600">Pemasukan Periode</CardTitle>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-emerald-600">{rp(summary.masuk)}</div>
            <p className="text-xs text-muted-foreground mt-1">Debit Kas/Bank pada jurnal di periode ini</p>
          </CardContent>
        </Card>
        <Card className="card">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-rose-600">Pengeluaran Periode</CardTitle>
            <TrendingDown className="w-4 h-4 text-rose-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-rose-600">{rp(summary.keluar)}</div>
            <p className="text-xs text-muted-foreground mt-1">Kredit Kas/Bank pada jurnal di periode ini</p>
          </CardContent>
        </Card>
      </div>

      <Card className="card">
        <CardHeader>
          <CardTitle className="text-base">Buku Kas — Pencatatan Cepat</CardTitle>
          <p className="text-xs text-muted-foreground">Setiap entri di sini langsung menulis jurnal double-entry (debit/kredit seimbang).</p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-6 gap-3">
            <Select value={type} onValueChange={v => { setType(v); setCounterAccount(v === 'Pemasukan' ? '4100' : '5200'); }}>
              <SelectTrigger className="text-sm"><SelectValue placeholder="Pilih" /></SelectTrigger>
              <SelectContent>
              <SelectItem value="Pemasukan">Pemasukan (+)</SelectItem>
                <SelectItem value="Pengeluaran">Pengeluaran (-)</SelectItem>
              </SelectContent>
            </Select>
            <Select value={cashAccount} onValueChange={v => setCashAccount(v)}>
              <SelectTrigger className="text-sm"><SelectValue placeholder="Pilih" /></SelectTrigger>
              <SelectContent>
              <SelectItem value="1100">Kas (1100)</SelectItem>
                <SelectItem value="1110">Bank (1110)</SelectItem>
              </SelectContent>
            </Select>
            <Select value={counterAccount} onValueChange={v => setCounterAccount(v)}>
              <SelectTrigger className="text-sm"><SelectValue placeholder="Pilih" /></SelectTrigger>
              <SelectContent>
              {lawanOptions.map((a) => <SelectItem key={a.code} value={a.code}>{a.code} — {a.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Input placeholder="Kategori (misal: Penjualan, Sewa)" value={category} onChange={(e) => setCategory(e.target.value)} className="inp text-sm" />
            <Input type="number" placeholder="Jumlah (Rp)" value={amount} onChange={(e) => setAmount(e.target.value)} className="inp text-sm" />
            <Button type="submit" className="btn-primary w-full"><Plus className="w-4 h-4 mr-1" /> Catat & Jurnal</Button>
          </form>
          <Input placeholder="Catatan / keterangan (opsional)" value={note} onChange={(e) => setNote(e.target.value)} className="inp text-sm mt-3 w-full" />
        </CardContent>
      </Card>

      <Card className="card">
        <CardHeader>
          <CardTitle className="text-base">Buku Kas Periode Ini</CardTitle>
          <p className="text-xs text-muted-foreground">Klik baris untuk melihat rincian jurnalnya. Saldo kas + bank saat ini: <b>{rp(summary.totalKasBank)}</b> · Piutang: <b>{rp(summary.piutang)}</b> · Hutang: <b>{rp(summary.hutang)}</b></p>
        </CardHeader>
        <CardContent>
          {bukuKas.length === 0 && <p className="text-sm text-muted-foreground">Belum ada entri buku kas pada periode ini.</p>}
          {bukuKas.length > 0 && (
            <Table>
              <TableHeader><TableRow><TableHead>Jurnal / Tanggal</TableHead><TableHead>Jenis</TableHead><TableHead>Keterangan</TableHead><TableHead>Sumber</TableHead><TableHead className="text-right">Jumlah (Rp)</TableHead></TableRow></TableHeader>
              <TableBody>
                {bukuKas.map((e) => {
                  const isIn = (e.lines || []).some((l) => (l.account === '1100' || l.account === '1110') && l.debit > 0);
                  return (
                    <JournalRow key={e.id} e={e}>
                      <Badge variant={isIn ? 'default' : 'destructive'}>{isIn ? 'Pemasukan' : 'Pengeluaran'}</Badge>
                    </JournalRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card className="card">
        <CardHeader>
          <CardTitle className="text-base">Jurnal Terbaru (Semua Sumber)</CardTitle>
          <p className="text-xs text-muted-foreground">Termasuk jurnal dari POS, Pembelian, Produksi, dan Invoice. Klik baris untuk rincian.</p>
        </CardHeader>
        <CardContent>
          {recent.length === 0 && <p className="text-sm text-muted-foreground">Belum ada jurnal. Jurnal pertama akan muncul saat ada transaksi kas, pengeluaran, invoice, atau penjualan.</p>}
          {recent.length > 0 && (
            <Table>
              <TableHeader><TableRow><TableHead>Jurnal / Tanggal</TableHead><TableHead>Keterangan</TableHead><TableHead>Memo</TableHead><TableHead>Sumber</TableHead><TableHead className="text-right">Total (Rp)</TableHead></TableRow></TableHeader>
              <TableBody>
                {recent.map((e) => (
                  <JournalRow key={e.id} e={e}>
                    <span className="text-sm">{e.ref || '—'}</span>
                  </JournalRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground flex items-center gap-1.5"><DollarSign className="w-3.5 h-3.5" /> Semua angka di halaman ini dihitung dari jurnal (tk_journal). Data buku kas lama di tk_finance tidak lagi dipakai.</p>
    </div>
  );
}
