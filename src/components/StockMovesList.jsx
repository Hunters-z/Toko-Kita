// Daftar pergerakan barang (Log Barang) — dipakai tab "Log Barang" di halaman
// Inventaris dan halaman Jejak Stok (/jejak-stok).
// Sumber: tk_stock_moves (tidak terpotong cap 500 seperti jejak audit).
// Tiap move membawa pelaku (nama + role) dan stok lama → baru, supaya ketahuan
// siapa yang menambah, mengirim, mengubah, atau memindahkan barang.
import { useState, useMemo } from 'react'
import { loadDB } from '../lib/store.js'
import { Card } from '../pages/Dashboard.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Label } from '@/components/ui/label.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table.jsx'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import { Download, ScanBarcode } from 'lucide-react'
import { getStockMoves } from '../lib/stock.js'
import { getWarehouses } from '../lib/inventory.js'
import { BarcodeScannerModal } from './BarcodeScannerModal.jsx'

// Jenis tampilan Log Barang: dari tipe move + arah.
// 'delivery' dengan ref "Pindah ..." = pindah gudang (transfer);
// delivery lainnya (ref DO-...) = barang keluar ke pelanggan.
export function jenisOf(m) {
  switch (m.type) {
    case 'purchase': return 'masuk'
    case 'sale': return 'jual'
    case 'return': return 'retur'
    case 'opname': return 'opname'
    case 'production': case 'subcontract': return 'produksi'
    case 'delivery': return (m.ref || '').startsWith('Pindah ') ? 'transfer' : 'keluar'
    default: return 'penyesuaian'
  }
}

const JENIS = {
  masuk: { label: 'Masuk', badge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' },
  keluar: { label: 'Keluar', badge: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300' },
  jual: { label: 'Jual', badge: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300' },
  retur: { label: 'Retur', badge: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300' },
  opname: { label: 'Opname', badge: 'bg-slate-100 text-slate-700 dark:bg-slate-950 dark:text-slate-300' },
  transfer: { label: 'Transfer', badge: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300' },
  produksi: { label: 'Produksi', badge: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
  penyesuaian: { label: 'Penyesuaian', badge: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
}

// Peran pelaku: dari move.role (baru); move lama tanpa role dicari dari
// nama karyawan di database ('Admin' = admin).
export function roleOf(m, db) {
  if (m.role) return m.role
  if (!m.user || m.user === 'Admin') return 'admin'
  const emp = (db?.employees || []).find(e => e.name === m.user)
  return emp?.role || '—'
}

const skuOf = (pid, db) => {
  const p = (db?.products || []).find(x => x.id === pid)
  return p ? (p.sku || p.code || p.barcode || p.id) : (pid || '—')
}

const fmtWaktu = iso => {
  try { return new Date(iso).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) }
  catch { return iso || '—' }
}

export default function StockMovesList({ compact = false }) {
  const [db] = useState(loadDB())
  const [moves] = useState(() => getStockMoves())
  // Filter BERTAHAP (2026-11-30): yang diketik/dipilih di form hanya
  // draf (d*); daftar baru disaring setelah tombol "Terapkan" ditekan.
  // Sebelumnya semua filter langsung live — kolom pencarian produk tidak
  // punya tombol apply.
  const [fSearch, setFSearch] = useState('')
  const [fJenis, setFJenis] = useState('')
  const [fActor, setFActor] = useState('')
  const [fDateFrom, setFDateFrom] = useState('')
  const [fDateTo, setFDateTo] = useState('')
  const [fWarehouse, setFWarehouse] = useState('')
  const [dSearch, setDSearch] = useState('')
  const [dJenis, setDJenis] = useState('')
  const [dActor, setDActor] = useState('')
  const [dDateFrom, setDDateFrom] = useState('')
  const [dDateTo, setDDateTo] = useState('')
  const [dWarehouse, setDWarehouse] = useState('')
  const terapkanFilter = () => {
    setFSearch(dSearch); setFJenis(dJenis); setFActor(dActor)
    setFDateFrom(dDateFrom); setFDateTo(dDateTo); setFWarehouse(dWarehouse)
  }
  const [scanning, setScanning] = useState(false)
  const handleScan = (code) => { setDSearch(code); setFSearch(code); setScanning(false) } // hasil scan langsung diterapkan, seperti ketikan yang ditekan Terapkan
  const warehouses = getWarehouses()

  const actors = useMemo(() => {
    const names = [...new Set(moves.map(m => m.user).filter(Boolean))]
    return names.sort((a, b) => a.localeCompare(b, 'id'))
  }, [moves])

  const filtered = useMemo(() => {
    const s = fSearch.toLowerCase().trim()
    return moves.filter(m => {
      const d = (m.date || '').slice(0, 10)
      if (fDateFrom && d < fDateFrom) return false
      if (fDateTo && d > fDateTo) return false
      if (fJenis && jenisOf(m) !== fJenis) return false
      if (fActor && m.user !== fActor) return false
      if (fWarehouse) {
        const hay = `${m.from || ''} ${m.to || ''}`
        if (!hay.includes(fWarehouse)) return false
      }
      if (s) {
        const hay = `${m.productName || ''} ${skuOf(m.productId, db)} ${m.ref || ''}`.toLowerCase()
        if (!hay.includes(s)) return false
      }
      return true
    }).slice().reverse()
  }, [moves, db, fSearch, fJenis, fActor, fDateFrom, fDateTo, fWarehouse])

  const totalIn = filtered.filter(m => m.qty > 0).reduce((s, m) => s + m.qty, 0)
  const totalOut = filtered.filter(m => m.qty < 0).reduce((s, m) => s + Math.abs(m.qty), 0)

  const exportCsv = () => {
    // KEAMANAN: nama produk / ref / lokasi bisa diawali =, +, -, @, |, % —
    // awali dengan ' supaya spreadsheet tidak mengeksekusinya sebagai
    // formula (CSV injection). Angka murni aman.
    const safe = v => {
      if (v === null || v === undefined) return ''
      if (typeof v === 'number') return String(v)
      const s = String(v)
      if (/^-?\d+(\.\d+)?$/.test(s.trim())) return s
      return /^[ \t]*[=+\-@|%]/.test(s) ? "'" + s : s
    }
    const q = v => `"${safe(v).replace(/"/g, '""')}"`
    const header = 'Tanggal,Produk,SKU,Jenis,Qty,Stok Lama,Stok Baru,Ref,Dari,Ke,Lot,Pelaku,Peran,Catatan\n'
    const rows = filtered.map(m => [
      q(m.date || ''), q(m.productName || ''), q(skuOf(m.productId, db)),
      q(JENIS[jenisOf(m)]?.label || jenisOf(m)), m.qty,
      m.oldStock ?? '', m.newStock ?? '', q(m.ref || ''),
      q(m.from || ''), q(m.to || ''), q(m.lot || ''),
      q(m.user || ''), q(roleOf(m, db)), q(m.note || ''),
    ].join(',')).join('\n')
    const blob = new Blob([header + rows], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `log-barang-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const resetFilter = () => {
    setFSearch(''); setFJenis(''); setFActor(''); setFDateFrom(''); setFDateTo(''); setFWarehouse('')
    setDSearch(''); setDJenis(''); setDActor(''); setDDateFrom(''); setDDateTo(''); setDWarehouse('')
  }

  return (
    <div>
      {!compact && (
        <div className="grid grid-cols-3 gap-3 mb-4">
          <div className="bg-white dark:bg-slate-900 border border-line rounded-xl p-4">
            <div className="text-[11px] text-muted-foreground font-semibold">Total Pergerakan</div>
            <div className="text-lg font-semibold">{filtered.length}</div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-line rounded-xl p-4">
            <div className="text-[11px] text-muted-foreground font-semibold">Stok Masuk</div>
            <div className="text-lg font-semibold text-emerald-700">+{totalIn}</div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-line rounded-xl p-4">
            <div className="text-[11px] text-muted-foreground font-semibold">Stok Keluar</div>
            <div className="text-lg font-semibold text-red-600">−{totalOut}</div>
          </div>
        </div>
      )}

      <Card title="Filter">
        {scanning && <BarcodeScannerModal onScan={handleScan} onClose={() => setScanning(false)} />}
        <div className="form-grid">
          <Filter label="Cari produk / SKU / ref">
            <div className="relative">
              <Input className="w-full h-9 text-[13px] pr-10" placeholder="Nama, SKU, atau no. dokumen…" value={dSearch} onChange={e => setDSearch(e.target.value)} />
              <Button variant="ghost" size="icon" onClick={() => setScanning(true)} className="absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8" title="Scan Barcode" aria-label="Scan barcode">
                <Icon as={ScanBarcode} size="sm" />
              </Button>
            </div>
          </Filter>
          <Filter label="Jenis">
            <Select value={(dJenis) || '__all__'} onValueChange={v => setDJenis((v === '__all__' ? '' : v))}>
              <SelectTrigger className="w-full h-9 text-[13px]"><SelectValue placeholder="Semua jenis" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">Semua jenis</SelectItem>
                {Object.entries(JENIS).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </Filter>
          <Filter label="Pelaku">
            <Select value={(dActor) || '__all__'} onValueChange={v => setDActor((v === '__all__' ? '' : v))}>
              <SelectTrigger className="w-full h-9 text-[13px]"><SelectValue placeholder="Semua pelaku" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">Semua pelaku</SelectItem>
                {actors.map(a => <SelectItem key={a} value={a}>{a}</SelectItem>)}
              </SelectContent>
            </Select>
          </Filter>
          <Filter label="Dari tanggal"><Input type="date" className="w-full h-9 text-[13px]" value={dDateFrom} onChange={e => setDDateFrom(e.target.value)} /></Filter>
          <Filter label="Sampai tanggal"><Input type="date" className="w-full h-9 text-[13px]" value={dDateTo} onChange={e => setDDateTo(e.target.value)} /></Filter>
          <Filter label="Gudang">
            <Select value={(dWarehouse) || '__all__'} onValueChange={v => setDWarehouse((v === '__all__' ? '' : v))}>
              <SelectTrigger className="w-full h-9 text-[13px]"><SelectValue placeholder="Semua gudang" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">Semua gudang</SelectItem>
                {warehouses.map(w => <SelectItem key={w.id} value={w.name}>{w.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </Filter>
          <div className="w-full flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={terapkanFilter}>Terapkan</Button>
            <Button variant="ghost" size="sm" onClick={resetFilter}>Reset filter</Button>
            <Button variant="outline" size="sm" onClick={exportCsv} className="gap-1.5 ml-auto"><Icon as={Download} size="sm" /> Unduh CSV</Button>
          </div>
        </div>
      </Card>

      <div className="mt-4">
        <Card title={`Log barang (${filtered.length})`}>
          {filtered.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada pergerakan yang cocok dengan filter. Pergerakan baru (penjualan, pembelian, opname, produksi, retur, pengiriman) akan muncul di sini otomatis beserta pelakunya.</p>}
          {filtered.length > 0 && (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Waktu</TableHead><TableHead>Barang</TableHead><TableHead>Jenis</TableHead>
                    <TableHead>Jumlah</TableHead><TableHead>Stok</TableHead><TableHead>Dari → Ke</TableHead>
                    <TableHead>Lot</TableHead><TableHead>Ref</TableHead><TableHead>Pelaku</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map(m => {
                    const j = JENIS[jenisOf(m)] || JENIS.penyesuaian
                    return (
                      <TableRow key={m.id}>
                        <TableCell className="text-[12px] whitespace-nowrap">{fmtWaktu(m.date)}</TableCell>
                        <TableCell>
                          <b className="block leading-tight">{m.productName || '—'}</b>
                          <span className="text-[11px] text-muted-foreground font-mono">{skuOf(m.productId, db)}</span>
                          {m.note && <span className="block text-[11px] text-muted-foreground">{m.note}</span>}
                        </TableCell>
                        <TableCell><Badge className={j.badge + ' border-0'}>{j.label}</Badge></TableCell>
                        <TableCell><b className={'tabular-nums ' + (m.qty > 0 ? 'text-emerald-700' : 'text-red-600')}>{m.qty > 0 ? `+${m.qty}` : m.qty}</b></TableCell>
                        <TableCell className="text-[12px] tabular-nums whitespace-nowrap">
                          {m.oldStock != null && m.newStock != null ? <span>{m.oldStock} <span className="text-muted-foreground">→</span> <b>{m.newStock}</b></span> : <span className="text-muted-foreground">—</span>}
                        </TableCell>
                        <TableCell className="text-[12px]">{m.from || '—'}{m.to ? ` → ${m.to}` : ''}</TableCell>
                        <TableCell className="text-[12px]">{m.lot || '—'}</TableCell>
                        <TableCell className="text-[12px]">{m.ref || '—'}</TableCell>
                        <TableCell className="text-[12px] whitespace-nowrap">
                          {m.user || '—'}
                          <span className="block text-[11px] text-muted-foreground">{roleOf(m, db)}</span>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </Card>
      </div>
      {!compact && <p className="text-[11px] text-muted-foreground mt-3">Catatan: jejak mulai tercatat sejak fitur ini dipasang. Pergerakan sebelum itu tidak punya riwayat dan tidak bisa dipulihkan. Pelaku dan stok lama → baru tercatat sejak pembaruan Log Barang; pergerakan lama menampilkannya sebagai "—".</p>}
    </div>
  )
}

function Filter({ label, children }) {
  return (
    <div className="field-row">
      <span className="field-label">{label}</span>
      {children}
    </div>
  )
}
