import { loadDB, rp } from '../lib/store.js'
import { absensiTampil } from '../lib/absensiData.js'
import { useMemo, useState } from 'react'
import { BarChart, Bar, XAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import {
  summarizeRange, salesByProduct, receivablesReport, attendanceInRange,
  filterByDateRange, toCSV, downloadCSV, csvFilename,
} from '../lib/report.js'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table.jsx'

function ErrorBoundary({ children, fallback }) {
  const [hasError, setHasError] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  if (hasError) return fallback || <div className="card p-6 text-center text-muted-foreground">Terjadi kesalahan saat menampilkan laporan: {errorMsg}</div>
  return children
}

const toISODate = d => d.toISOString().slice(0, 10)
const daysAgoISO = n => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return toISODate(d)
}
const fmtDate = iso => {
  const d = new Date(iso)
  return isNaN(d) ? '-' : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
}

export default function Reports() {
  const [dbError, setDbError] = useState('')
  const [db] = useState(() => {
    try { return loadDB() } catch (e) { setDbError(e.message); return null }
  })
  const [startDate, setStartDate] = useState(() => daysAgoISO(30))
  const [endDate, setEndDate] = useState(() => toISODate(new Date()))

  const data = useMemo(() => {
    if (!db) return null
    const txs = db?.txs || []
    const expenses = db?.expenses || []
    const invoices = db?.invoices || []
    const employees = db?.employees || []
    const attendance = absensiTampil(db) // riwayat lokal + terakhir cloud
    return {
      summary: summarizeRange(txs, expenses, startDate, endDate, db?.tk_pos_returns || []),
      best: salesByProduct(txs, startDate, endDate, db?.tk_pos_returns || []).slice(0, 6),
      txsFiltered: filterByDateRange(txs, startDate, endDate, 'date'),
      piutang: receivablesReport(invoices, startDate, endDate),
      hadir: attendanceInRange(attendance, [...employees, ...(db?.deletedEmployees || []).filter(d => !employees.some(e => String(e.id) === String(d.id)))], startDate, endDate),
      employeeCount: employees.length,
    }
  }, [db, startDate, endDate])

  if (dbError || !db || !data) {
    return (
      <div className="p-4 md:p-7 max-w-6xl mx-auto">
        <h1 className="font-display text-lg md:text-xl font-semibold mb-5">Laporan</h1>
        <div className="card p-6 text-center text-muted-foreground">{dbError || 'Data tidak dapat dimuat.'}</div>
      </div>
    )
  }

  const { summary, best, txsFiltered, piutang, hadir } = data
  const isCafe = (db.settings?.businessMode || 'retail') === 'cafe'
  const rangeLabel = startDate || endDate
    ? `${startDate ? fmtDate(startDate) : 'awal'} — ${endDate ? fmtDate(endDate) : 'sekarang'}`
    : 'Semua waktu'

  const setPreset = days => {
    if (days === null) { setStartDate(''); setEndDate('') }
    else if (days === 0) { setStartDate(toISODate(new Date())); setEndDate(toISODate(new Date())) }
    else { setStartDate(daysAgoISO(days)); setEndDate(toISODate(new Date())) }
  }

  const exportRingkasan = () => {
    const rows = [
      { uraian: 'Periode', nilai: rangeLabel },
      { uraian: 'Omset (net retur, tanpa PPN/ongkir)', nilai: summary.omzet },
      { uraian: 'HPP (snapshot modal, net retur)', nilai: summary.hpp },
      { uraian: 'Laba kotor (omset - HPP)', nilai: summary.labaKotor },
      { uraian: 'Beban barang rusak retur', nilai: summary.bebanRusak },
      { uraian: 'Pengeluaran', nilai: summary.pengeluaran },
      { uraian: 'Laba bersih (laba kotor - pengeluaran)', nilai: summary.labaBersih },
      { uraian: 'Jumlah transaksi', nilai: summary.jumlahTransaksi },
      { uraian: 'Item terjual', nilai: summary.itemTerjual },
      { uraian: 'Total piutang (belum dibayar)', nilai: piutang.totalPiutang },
      { uraian: 'Invoice lunas', nilai: piutang.totalLunas },
    ]
    downloadCSV(csvFilename('ringkasan-laporan'), toCSV(rows, [
      { key: 'uraian', header: 'Uraian' }, { key: 'nilai', header: 'Nilai (Rp / jumlah)' },
    ]))
  }
  const exportProduk = () => downloadCSV(csvFilename('produk-terlaris'), toCSV(
    salesByProduct(db.txs || [], startDate, endDate, db.tk_pos_returns || []),
    [{ key: 'name', header: 'Produk' }, { key: 'qty', header: 'Qty net retur' }, { key: 'omzet', header: 'Omset (Rp)' }, { key: 'hpp', header: 'HPP (Rp)' }, { key: 'laba', header: 'Laba (Rp)' }],
  ))
  const exportTransaksi = () => downloadCSV(csvFilename('transaksi'), toCSV(
    txsFiltered.map(t => ({
      tanggal: t.date ? new Date(t.date).toLocaleString('id-ID') : '-',
      id: t.id || '', pelanggan: t.customer || '-',
      ...(isCafe ? { meja: t.tableName || '-' } : {}),
      jumlahItem: (t.items || []).reduce((s, i) => s + (i.qty || 0), 0),
      total: t.total || 0, metode: t.method || '-',
    })),
    [
      { key: 'tanggal', header: 'Tanggal' }, { key: 'id', header: 'ID Transaksi' },
      { key: 'pelanggan', header: 'Pelanggan' },
      ...(isCafe ? [{ key: 'meja', header: 'Meja' }] : []),
      { key: 'jumlahItem', header: 'Jumlah item' },
      { key: 'total', header: 'Total (Rp)' }, { key: 'metode', header: 'Metode bayar' },
    ],
  ))
  const exportPiutang = () => downloadCSV(csvFilename('piutang'), toCSV(
    piutang.list.map(i => ({
      tanggal: i.date ? fmtDate(i.date) : '-', pelanggan: i.customer || '-',
      total: i.total || 0, status: i.status || '-',
    })),
    [
      { key: 'tanggal', header: 'Tanggal' }, { key: 'pelanggan', header: 'Pelanggan' },
      { key: 'total', header: 'Total (Rp)' }, { key: 'status', header: 'Status' },
    ],
  ))
  const exportKehadiran = () => downloadCSV(csvFilename('kehadiran'), toCSV(
    hadir,
    [{ key: 'name', header: 'Karyawan' }, { key: 'hadir', header: 'Hari hadir' }],
  ))

  return (
    <div className="p-4 md:p-7 max-w-6xl mx-auto">
      <h1 className="font-display text-lg md:text-xl font-semibold mb-1">Laporan</h1>
      <p className="text-muted-foreground text-[13px] mb-5">
        Semua angka dihitung dari transaksi, pengeluaran, invoice, dan absensi nyata pada periode {rangeLabel}.
      </p>

      {/* Filter tanggal */}
      <div className="card p-4 mb-5 flex flex-wrap items-end gap-3">
        <div>
          <label className="form-label block">Dari tanggal</label>
          <Input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="mt-1" />
        </div>
        <div>
          <label className="form-label block">Sampai tanggal</label>
          <Input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className="mt-1" />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setPreset(0)}>Hari ini</Button>
          <Button size="sm" variant="outline" onClick={() => setPreset(7)}>7 hari</Button>
          <Button size="sm" variant="outline" onClick={() => setPreset(30)}>30 hari</Button>
          <Button size="sm" variant="outline" onClick={() => setPreset(null)}>Semua</Button>
        </div>
        <Button size="sm" className="btn-primary ml-auto" onClick={exportRingkasan}>Ekspor ringkasan (CSV)</Button>
      </div>

      {/* Ringkasan */}
      <div className="grid grid-cols-2 gap-4 mb-6 lg:grid-cols-5">
        <div className="card p-4"><div className="text-[12px] font-medium text-muted-foreground">Omset</div><div className="font-display text-lg font-semibold mt-1">{rp(summary.omzet)}</div><div className="text-xs text-muted-foreground mt-1">{summary.jumlahTransaksi} transaksi · {summary.itemTerjual} item net retur{summary.totalRetur > 0 ? ` · retur ${rp(summary.totalRetur)}` : ''}</div></div>
        <div className="card p-4"><div className="text-[12px] font-medium text-muted-foreground">HPP</div><div className="font-display text-lg font-semibold mt-1">{rp(summary.hpp)}</div><div className="text-xs text-muted-foreground mt-1">Snapshot modal per item/porsi</div></div>
        <div className="card p-4"><div className="text-[12px] font-medium text-muted-foreground">Laba kotor</div><div className="font-display text-lg font-semibold mt-1">{rp(summary.labaKotor)}</div><div className="text-xs text-muted-foreground mt-1">Omset − HPP</div></div>
        <div className="card p-4"><div className="text-[12px] font-medium text-muted-foreground">Pengeluaran</div><div className="font-display text-lg font-semibold mt-1">{rp(summary.pengeluaran)}</div>{summary.bebanRusak > 0 && <div className="text-xs text-muted-foreground mt-1">+ beban rusak retur {rp(summary.bebanRusak)}</div>}</div>
        <div className="card p-4"><div className="text-[12px] font-medium text-muted-foreground">Laba bersih</div><div className="font-display text-lg font-semibold mt-1">{rp(summary.labaBersih)}</div><div className="text-xs text-muted-foreground mt-1">Piutang belum dibayar {rp(piutang.totalPiutang)}</div></div>
      </div>
      <p className="text-[12px] text-muted-foreground -mt-3 mb-5">Omset = harga item sesudah diskon produk, dikurangi kupon/loyalitas dan retur; PPN serta ongkir bukan omset, gift card adalah alat bayar. Transaksi dibatalkan tidak dihitung. Produk cafe tanpa stok: HPP dari modal per porsi yang tersimpan di transaksi.</p>

      <div className="grid lg:grid-cols-[1.4fr_1fr] gap-3.5 mb-5">
        <div className="card p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display font-semibold text-[14px]">Produk terlaris</h3>
            <Button size="sm" variant="outline" onClick={exportProduk}>Ekspor CSV</Button>
          </div>
          {best.length === 0 ? <p className="text-muted-foreground text-[13px]">Belum ada penjualan pada periode ini.</p> :
          <ErrorBoundary fallback={<div className="h-[210px] grid place-items-center text-muted-foreground text-[12px]">Grafik tidak tersedia</div>}>
            <ResponsiveContainer width="100%" height={210}>
              <BarChart data={best}><CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" /><XAxis dataKey="name" fontSize={11} stroke="#94A3B8" /><Tooltip formatter={v => [v, 'Qty']} /><Bar dataKey="qty" fill="#2563EB" radius={[6, 6, 0, 0]} /></BarChart>
            </ResponsiveContainer>
          </ErrorBoundary>}
          {best.length > 0 && (
            <div className="mt-3 space-y-1">
              {best.map(b => (
                <div key={b.name} className="flex flex-wrap justify-between gap-x-3 text-[13px]">
                  <span>{b.name}</span>
                  <span className="font-semibold">{b.qty} terjual · omset {rp(b.omzet)} · HPP {rp(b.hpp)} · laba {rp(b.laba)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="card p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display font-semibold text-[14px]">Kehadiran ({rangeLabel})</h3>
            <Button size="sm" variant="outline" onClick={exportKehadiran}>Ekspor CSV</Button>
          </div>
          {hadir.length === 0 ? <p className="text-muted-foreground text-[13px]">Belum ada data karyawan.</p> :
          <div>
            {hadir.map(e => (
              <div key={e.empId} className="flex items-center gap-2.5 py-1.5 text-[13px]">
                <span className="w-7 h-7 rounded-full bg-blue-100 text-blue-700 grid place-items-center text-[11px] font-semibold">{(e.name || '').slice(0, 2).toUpperCase()}</span>
                {e.name}<span className="ml-auto font-semibold">{e.hadir} hari hadir</span>
              </div>
            ))}
          </div>}
        </div>
      </div>

      {/* Daftar transaksi */}
      <div className="card p-5 mb-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-display font-semibold text-[14px]">Transaksi ({txsFiltered.length})</h3>
          <Button size="sm" variant="outline" onClick={exportTransaksi}>Ekspor CSV</Button>
        </div>
        {txsFiltered.length === 0 ? <p className="text-muted-foreground text-[13px]">Belum ada transaksi pada periode ini.</p> :
        <div className="overflow-x-auto">
          <Table className="w-full text-[13px]">
            <TableHeader><TableRow className="text-left text-muted-foreground border-b">
              <TableHead className="py-2 pr-2 font-semibold">Tanggal</TableHead><TableHead className="py-2 pr-2 font-semibold">Pelanggan</TableHead>
              {isCafe && <TableHead className="py-2 pr-2 font-semibold">Meja</TableHead>}
              <TableHead className="py-2 pr-2 font-semibold text-right">Item</TableHead><TableHead className="py-2 font-semibold text-right">Total</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {txsFiltered.slice(0, 50).map(t => (
                <TableRow key={t.id} className="border-b last:border-0">
                  <TableCell className="py-2 pr-2">{t.date ? new Date(t.date).toLocaleString('id-ID') : '-'}</TableCell>
                  <TableCell className="py-2 pr-2">{t.customer || '-'}</TableCell>
                  {isCafe && <TableCell className="py-2 pr-2">{t.tableName || '—'}</TableCell>}
                  <TableCell className="py-2 pr-2 text-right">{(t.items || []).reduce((s, i) => s + (i.qty || 0), 0)}</TableCell>
                  <TableCell className="py-2 text-right font-semibold">{rp(t.total || 0)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {txsFiltered.length > 50 && <p className="text-xs text-muted-foreground mt-2">Menampilkan 50 transaksi pertama. Unduh CSV untuk melihat semuanya ({txsFiltered.length} transaksi).</p>}
        </div>}
      </div>

      {/* Piutang */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-display font-semibold text-[14px]">Piutang / Invoice ({piutang.list.length})</h3>
          <Button size="sm" variant="outline" onClick={exportPiutang}>Ekspor CSV</Button>
        </div>
        {piutang.list.length === 0 ? <p className="text-muted-foreground text-[13px]">Belum ada invoice pada periode ini.</p> :
        <div className="overflow-x-auto">
          <Table className="w-full text-[13px]">
            <TableHeader><TableRow className="text-left text-muted-foreground border-b">
              <TableHead className="py-2 pr-2 font-semibold">Tanggal</TableHead><TableHead className="py-2 pr-2 font-semibold">Pelanggan</TableHead>
              <TableHead className="py-2 pr-2 font-semibold">Status</TableHead><TableHead className="py-2 font-semibold text-right">Total</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {piutang.list.map(i => (
                <TableRow key={i.id} className="border-b last:border-0">
                  <TableCell className="py-2 pr-2">{i.date ? fmtDate(i.date) : '-'}</TableCell>
                  <TableCell className="py-2 pr-2">{i.customer || '-'}</TableCell>
                  <TableCell className="py-2 pr-2"><span className={`pill ${i.status === 'Dibayar' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>{i.status || '-'}</span></TableCell>
                  <TableCell className="py-2 text-right font-semibold">{rp(i.total || 0)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>}
        <p className="text-xs text-muted-foreground mt-3">Total piutang (belum dibayar): {rp(piutang.totalPiutang)} · Sudah lunas: {rp(piutang.totalLunas)}</p>
      </div>
    </div>
  )
}
