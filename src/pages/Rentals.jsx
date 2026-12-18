// Penyewaan (mode Sewa/Rental) — daftar sewa + pengembalian.
// Sewa dibuat dari Kasir (POS): stok berkurang saat disewa, deposit masuk
// lewat pembayaran normal. Di halaman ini barang dikembalikan:
// stok bertambah lagi, deposit kembali ke pelanggan (tunai = kas keluar
// dari sesi kasir supaya laci seimbang), dan bila telat ada denda
// otomatis = tarif sewa harian × hari telat (dipotong dari deposit).
// Semua aksi dicatat ke Jejak Audit + jurnal (deposit lunas, denda jadi
// Pendapatan Jasa, sisa denda jadi piutang bila denda > deposit).
import { useState, useMemo } from 'react'
import { loadDB, saveDB, rp } from '../lib/store.js'
import { rentalLateDays, calcRentalFine } from '../lib/businessMode.js'
import { applyStockChanges, getStockMoves } from '../lib/stock.js'
import { lineName } from '../lib/variants.js'
import { racksToText } from '../lib/racks.js'
import { getOpenSession, addSessionCashReturn, appendJournal, buildRentalReturnJournal } from '../lib/pos.js'
import { logAction } from '../lib/audit.js'
import { Card } from './Dashboard.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table.jsx'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog.jsx'
import { KeyRound, RotateCcw, Clock, Banknote, Landmark, TriangleAlert } from 'lucide-react'
import { toast } from '@/components/ui/use-toast.jsx'

const fmtDate = iso => iso ? new Date(iso + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
const fmtDateTime = iso => iso ? new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'

// TK2-C1-F2: alokasi rak pengembalian tidak boleh melebihi jumlah yang
// dikembalikan — per rak maupun total. Rak asal dicatat saat checkout dan
// bisa berisi qty lebih besar (mis. data lama / checkout parsial), jadi
// tiap rak dijepit ke sisa kuota pengembalian, berurutan.
export function clampRackAllocToQty(originRacks, returnQty) {
  let remaining = Math.max(0, Math.floor(Number(returnQty) || 0))
  return (originRacks || [])
    .map(a => ({ name: a?.name, qty: Math.max(0, Math.floor(Number(a?.qty) || 0)) }))
    .filter(a => a.name && a.qty > 0)
    .map(a => { const q = Math.min(a.qty, remaining); remaining -= q; return { name: a.name, qty: q } })
    .filter(a => a.qty > 0)
}

export default function Rentals() {
  const [db, setDb] = useState(loadDB())
  const [filter, setFilter] = useState('semua') // semua | aktif | telat | dikembalikan
  const [ret, setRet] = useState(null) // sewa yang sedang dikembalikan
  const [refundMethod, setRefundMethod] = useState('cash') // cash | noncash

  const rentals = useMemo(() => [...(db.rentals || [])].sort((a, b) => (b.rentedAt || '').localeCompare(a.rentedAt || '')), [db])
  const lateOf = r => r.status === 'active' ? rentalLateDays(r.dueDate) : (r.lateDays || 0)
  const active = rentals.filter(r => r.status === 'active')
  const late = active.filter(r => lateOf(r) > 0)
  const depositTertahan = active.reduce((s, r) => s + (r.deposit || 0), 0)
  const dendaTerkumpul = rentals.filter(r => r.status === 'returned').reduce((s, r) => s + (r.fine || 0), 0)
  const shown = rentals.filter(r =>
    filter === 'semua' ? true
    : filter === 'telat' ? r.status === 'active' && lateOf(r) > 0
    : filter === 'aktif' ? r.status === 'active'
    : r.status === 'returned')

  const openReturn = r => { setRet(r); setRefundMethod((r.depositCash || 0) > 0 ? 'cash' : 'noncash') }

  // Rincian pengembalian untuk dialog (dihitung dari data sewa, live).
  const retLate = ret ? rentalLateDays(ret.dueDate) : 0
  const retFine = ret ? calcRentalFine(ret.items, retLate) : 0
  const retDeposit = ret ? Math.round(ret.deposit || 0) : 0
  const retRefund = Math.max(0, retDeposit - retFine)
  const retShortfall = Math.max(0, retFine - retDeposit)

  const doReturn = () => {
    if (!ret) return
    // Re-base ke DB segar (pola POS/Invoices): snapshot `db` bisa basi dan
    // menulisnya kembali akan menghapus field modul lain (sesi, jurnal).
    const fresh = loadDB()
    const rental = (fresh.rentals || []).find(r => r.id === ret.id)
    if (!rental || rental.status !== 'active') { toast({ title: 'Sewa ini sudah tidak aktif', description: 'Mungkin sudah dikembalikan dari tab lain.', variant: 'destructive' }); return }
    const lateDays = rentalLateDays(rental.dueDate)
    const fine = calcRentalFine(rental.items, lateDays)
    const deposit = Math.round(rental.deposit || 0)
    const refund = Math.max(0, deposit - fine)
    const shortfall = Math.max(0, fine - deposit)
    const refundCash = refundMethod === 'cash' ? refund : 0
    const refundNonCash = refundMethod === 'cash' ? 0 : refund
    const session = getOpenSession()
    // Deposit tunai dikembalikan dari laci — tanpa sesi terbuka, laci tidak
    // bisa dicatat. (Non-tunai tidak menyentuh laci, jadi tetap bisa.)
    if (refundCash > 0 && !session) { toast({ title: 'Buka sesi kasir dulu', description: 'Deposit tunai dikembalikan dari laci — tidak ada sesi kasir yang terbuka.', variant: 'destructive' }); return }
    // 1) Stok kembali lewat applyStockChanges (move "Retur", ref nomor
    //    sewa) — jangan tulis stok manual. Barang kembali ke rak ASAL
    //    (TK1-C1-F2): rak dicatat di item transaksi sewa saat checkout
    //    (tx.items[].racks); tanpa catatan rak, kembali FIFO ke rak
    //    pertama (perilaku lama). Tipe move sebelumnya 'purchase'
    //    (label "Pembelian") — salah, ini pengembalian sewa.
    //    Sewa lama tanpa tx/racks tetap kembali seperti sebelumnya.
    const saleTx = (fresh.txs || []).find(t => t.id === rental.txId)
    let products = fresh.products
    try {
      products = applyStockChanges(fresh, (rental.items || []).map(it => {
        const originRacks = (saleTx?.items || []).find(i => i.productId === it.productId && (i.variantId || '') === (it.variantId || ''))?.racks
        const rackAlloc = clampRackAllocToQty(originRacks, it.qty)
        return {
          productId: it.productId, ...(it.variantId ? { variantId: it.variantId, variantName: it.variantName || '' } : {}), qty: it.qty, type: 'return', ref: rental.id,
          auditEntity: 'penyewaan', auditEntityId: rental.id, auditAction: 'kembali',
          ...(rackAlloc.length ? { rackAlloc, note: racksToText(rackAlloc), rackNote: racksToText(rackAlloc) } : {}),
        }
      })).products
    } catch (e) { toast({ title: 'Gagal mengembalikan stok', description: e.message, variant: 'destructive' }); return }
    // 2) Simpan dulu (sewa jadi Dikembalikan + stok kembali).
    const rental2 = { ...rental, status: 'returned', returnedAt: new Date().toISOString(), lateDays, fine, refund, refundMethod, refundCash, refundNonCash, shortfall }
    const db2 = { ...fresh, products, rentals: (fresh.rentals || []).map(r => r.id === rental.id ? rental2 : r), tk_stock_moves: getStockMoves() }
    saveDB(db2); setDb(db2)
    // 3) Deposit tunai keluar dari laci (kas keluar) supaya sesi seimbang.
    //    HARUS sesudah saveDB di atas: addSessionCashReturn memuat +
    //    menyimpan DB sendiri — bila dipanggil sebelum saveDB, tulisannya
    //    tertimpa snapshot `fresh` yang basi (pola stale-snapshot).
    if (refundCash > 0) addSessionCashReturn(session.id, refundCash)
    // 4) Jurnal pengembalian — sama: sesudah saveDB supaya tidak tertimpa.
    //    Deposit lunas, denda jadi pendapatan jasa, sisa denda (bila ada)
    //    jadi piutang pelanggan.
    try { appendJournal(buildRentalReturnJournal({ rental: rental2, fine, refundCash, refundNonCash, shortfall })) } catch (e) { console.warn('Jurnal pengembalian sewa gagal:', e) }
    // 5) Audit (key terpisah tk_audit_log — urutan bebas).
    logAction({
      action: 'kembali', entity: 'penyewaan', entityId: rental.id,
      detail: `Sewa ${rental.id} dikembalikan${lateDays > 0 ? ` · telat ${lateDays} hari · denda ${rp(fine)}` : ' · tepat waktu'} · deposit ${rp(deposit)} kembali ${rp(refund)} (${refundMethod === 'cash' ? 'tunai' : 'non-tunai'})${shortfall > 0 ? ` · sisa denda ${rp(shortfall)} belum dibayar` : ''} · pelanggan ${rental.customerName}`,
      before: { status: 'Aktif', deposit, kembali: rental.dueDate },
      after: { status: 'Dikembalikan', telatHari: lateDays, denda: fine, depositKembali: refund, metodeKembali: refundMethod, sisaDenda: shortfall },
    })
    setRet(null)
    toast({ title: `Sewa ${rental.id} dikembalikan`, description: lateDays > 0 ? `Telat ${lateDays} hari · denda ${rp(fine)} · deposit kembali ${rp(refund)}` : `Deposit ${rp(refund)} kembali ke pelanggan.` })
  }

  const filters = [
    ['semua', `Semua (${rentals.length})`],
    ['aktif', `Aktif (${active.length})`],
    ['telat', `Telat (${late.length})`],
    ['dikembalikan', `Dikembalikan (${rentals.length - active.length})`],
  ]

  return (
    <div className="p-3 md:p-6 max-w-6xl mx-auto">
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <Icon as={KeyRound} size="lg" className="text-hero" />
        <h1 className="font-disp text-lg md:text-xl font-semibold">Penyewaan</h1>
        <span className="pill bg-hero-soft text-hero">Mode Sewa / Rental</span>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <Card><p className="text-[12px] text-muted-foreground">Sewa aktif</p><p className="font-disp font-semibold text-[20px]">{active.length}</p></Card>
        <Card><p className="text-[12px] text-muted-foreground">Telat</p><p className={'font-disp font-semibold text-[20px] ' + (late.length > 0 ? 'text-coral' : '')}>{late.length}</p></Card>
        <Card><p className="text-[12px] text-muted-foreground">Deposit tertahan</p><p className="font-disp font-semibold text-[20px]">{rp(depositTertahan)}</p></Card>
        <Card><p className="text-[12px] text-muted-foreground">Denda terkumpul</p><p className="font-disp font-semibold text-[20px]">{rp(dendaTerkumpul)}</p></Card>
      </div>

      <Card>
        <div className="flex gap-2 flex-wrap mb-3">
          {filters.map(([k, label]) => (
            <Button key={k} variant={filter === k ? 'default' : 'secondary'} size="sm" onClick={() => setFilter(k)} className="h-8 rounded-full">{label}</Button>
          ))}
        </div>
        {shown.length === 0 ? (
          <p className="text-muted-foreground text-[13px] py-6 text-center">
            {rentals.length === 0
              ? 'Belum ada penyewaan. Sewakan produk dari Kasir — produk perlu tarif sewa per hari & deposit (isi di Inventaris, kolom Sewa).'
              : 'Tidak ada sewa pada filter ini.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Sewa</TableHead><TableHead>Pelanggan</TableHead><TableHead>Barang</TableHead>
                <TableHead>Durasi</TableHead><TableHead>Kembali</TableHead><TableHead>Deposit</TableHead><TableHead>Status</TableHead><TableHead></TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {shown.map(r => {
                  const l = lateOf(r)
                  return (
                    <TableRow key={r.id}>
                      <TableCell><b className="text-[13px]">{r.id}</b><br /><span className="text-[11px] text-muted-foreground">{fmtDateTime(r.rentedAt)}</span></TableCell>
                      <TableCell>{r.customerName || 'Umum'}</TableCell>
                      <TableCell>{(r.items || []).map(it => <div key={`${it.productId}::${it.variantId || ''}`} className="text-[12px]">{it.qty}× {lineName(it.name, it.variantName)} <span className="text-muted-foreground">· {rp(it.rate || 0)}/hari</span></div>)}</TableCell>
                      <TableCell>{r.days} hari</TableCell>
                      <TableCell>
                        <span className={r.status === 'active' && l > 0 ? 'text-coral font-semibold' : ''}>{fmtDate(r.dueDate)}</span>
                        {r.status === 'active' && l > 0 && <><br /><Badge className="bg-coral-soft text-coral mt-0.5">Telat {l} hari</Badge></>}
                        {r.status === 'returned' && <><br /><span className="text-[11px] text-muted-foreground">dikembalikan {fmtDateTime(r.returnedAt)}</span></>}
                      </TableCell>
                      <TableCell>{rp(r.deposit || 0)}</TableCell>
                      <TableCell>
                        {r.status === 'active'
                          ? (l > 0 ? <Badge className="bg-coral-soft text-coral">Telat</Badge> : <Badge className="bg-lime-soft text-lime">Aktif</Badge>)
                          : <Badge className="bg-card2 text-muted-foreground">Dikembalikan</Badge>}
                        {r.status === 'returned' && (r.fine || 0) > 0 && <><br /><span className="text-[11px] text-coral">denda {rp(r.fine)}</span></>}
                      </TableCell>
                      <TableCell className="text-right">
                        {r.status === 'active' && <Button size="sm" variant="outline" onClick={() => openReturn(r)} className="gap-1"><Icon as={RotateCcw} size="sm" /> Kembalikan</Button>}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}
        <p className="text-[12px] text-muted-foreground mt-3">Denda telat = tarif sewa harian × hari telat, dipotong otomatis dari deposit saat pengembalian. Sisa denda (bila denda lebih besar dari deposit) dicatat sebagai piutang pelanggan.</p>
      </Card>

      {/* Dialog pengembalian */}
      <Dialog open={!!ret} onOpenChange={v => { if (!v) setRet(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Kembalikan sewa {ret?.id}</DialogTitle>
            <DialogDescription>Stok kembali ke gudang, deposit kembali ke pelanggan. Denda telat dipotong otomatis dari deposit.</DialogDescription>
          </DialogHeader>
          {ret && (
            <div className="space-y-3 text-[13px]">
              <div className="space-y-1">
                {(ret.items || []).map(it => <div key={`${it.productId}::${it.variantId || ''}`} className="flex justify-between"><span>{it.qty}× {lineName(it.name, it.variantName)}</span><span className="text-muted-foreground">{rp(it.rate || 0)}/hari</span></div>)}
                <div className="flex justify-between text-muted-foreground"><span>Disewa</span><span>{fmtDateTime(ret.rentedAt)}</span></div>
                <div className="flex justify-between text-muted-foreground"><span>Pelanggan</span><span>{ret.customerName || 'Umum'}</span></div>
              </div>
              <div className="border-t border-line pt-2 space-y-1">
                <div className="flex justify-between"><span>Tanggal kembali</span><b>{fmtDate(ret.dueDate)}</b></div>
                <div className="flex justify-between"><span>Status</span>{retLate > 0 ? <b className="text-coral flex items-center gap-1"><Icon as={TriangleAlert} size="sm" /> Telat {retLate} hari</b> : <b className="text-lime flex items-center gap-1"><Icon as={Clock} size="sm" /> Tepat waktu</b>}</div>
                {retLate > 0 && <div className="flex justify-between text-coral"><span>Denda ({rp((ret.items || []).reduce((s, it) => s + (it.rate || 0) * (it.qty || 0), 0))}/hari × {retLate} hari)</span><b>−{rp(retFine)}</b></div>}
                <div className="flex justify-between"><span>Deposit</span><b>{rp(retDeposit)}</b></div>
                <div className="flex justify-between font-semibold text-[14px]"><span>Deposit kembali</span><span className="text-hero">{rp(retRefund)}</span></div>
                {retShortfall > 0 && <p className="text-coral text-[12px]">Denda lebih besar dari deposit — sisa {rp(retShortfall)} dicatat sebagai piutang pelanggan (belum dibayar).</p>}
              </div>
              {retRefund > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[12px] font-semibold text-muted-foreground">Deposit dikembalikan lewat</p>
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant={refundMethod === 'cash' ? 'default' : 'secondary'} onClick={() => setRefundMethod('cash')} className="gap-1.5 h-10"><Icon as={Banknote} size="sm" /> Tunai (dari laci)</Button>
                    <Button variant={refundMethod === 'noncash' ? 'default' : 'secondary'} onClick={() => setRefundMethod('noncash')} className="gap-1.5 h-10"><Icon as={Landmark} size="sm" /> Non-tunai</Button>
                  </div>
                  {refundMethod === 'cash' && !getOpenSession() && <p className="text-coral text-[12px]">Tidak ada sesi kasir yang terbuka — buka sesi dulu supaya deposit tunai tercatat sebagai kas keluar.</p>}
                </div>
              )}
              <div className="flex gap-2 justify-end pt-1">
                <Button variant="outline" onClick={() => setRet(null)}>Batal</Button>
                <Button onClick={doReturn} className="gap-1"><Icon as={RotateCcw} size="sm" /> Kembalikan barang</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
