// Reservasi Marketplace — order dari marketplace, TERPISAH dari POS kasir.
// Alur: buat reservasi -> STOK LANGSUNG BERKURANG -> barang dikirim
// (opsional) -> customer terima -> konfirmasi "Diterima" -> OMSET MASUK
// (bruto ke Pendapatan Penjualan 4100, fee ke Biaya Admin Marketplace 5210,
// uang diterima ke Saldo Marketplace 1120). Batalkan -> stok kembali.
// Marketplace berlaku untuk SEMUA marketplace — daftar preset (Shopee,
// Tokopedia, TikTok Shop, Lazada) hanya jalan pintas; paduka bisa
// tambah/ubah/hapus sendiri, tiap marketplace punya fee sendiri (persen
// dan/atau nominal). Uang diterima bisa diinput sendiri saat konfirmasi
// (default = bruto − fee); selisih dicatat ke Beban Operasional 5200
// (diterima kurang) atau Pendapatan Jasa 4200 (diterima lebih) supaya
// jurnal selalu seimbang. HPP diposting seperti penjualan POS (Debit 5100
// / Kredit 1300) bila ada data harga beli; bila tidak ada, baris HPP
// dilewati dan jurnal tetap seimbang.
import { useState, useMemo } from 'react'
import { loadDB, saveDB, rp, uid, effPrice } from '../lib/store.js'
import { applyStockChanges, getStockMoves } from '../lib/stock.js'
import { appendJournal, buildReservationReceivedJournal } from '../lib/pos.js'
import { getAverageCost } from '../lib/inventory.js'
import {
  calcMarketplaceFee, reservationGross, getActiveMarketplaces, getMarketplace,
  marketplaceBalance, marketplaceGrossReceived, newMarketplaceId,
} from '../lib/marketplaces.js'
import { logAction } from '../lib/audit.js'
import { Card } from './Dashboard.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table.jsx'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Label } from '@/components/ui/label.jsx'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import { Textarea } from '@/components/ui/textarea.jsx'
import { ShoppingBag, Plus, Pencil, Trash2, Truck, PackageCheck, Ban, Store, X, Search } from 'lucide-react'
import { toast } from '@/components/ui/use-toast.jsx'

const fmtDate = iso => iso ? new Date(iso + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
const fmtDateTime = iso => iso ? new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'

const STATUS_LABEL = { reserved: 'Reservasi', shipped: 'Dikirim', received: 'Diterima', cancelled: 'Dibatalkan' }
const STATUS_BADGE = {
  reserved: 'bg-amber-100 text-amber-700',
  shipped: 'bg-sky-100 text-sky-700',
  received: 'bg-lime-100 text-lime-700',
  cancelled: 'bg-zinc-100 text-zinc-500',
}

const feeText = mp => {
  const parts = []
  if ((Number(mp?.feePercent) || 0) > 0) parts.push(`${Number(mp.feePercent)}%`)
  if ((Number(mp?.feeFixed) || 0) > 0) parts.push(rp(mp.feeFixed))
  return parts.length ? parts.join(' + ') : '—'
}

// HPP seperti POS: harga beli rata-rata (AVCO) per produk, fallback harga
// beli produk; 0 bila tidak ada data biaya — baris HPP dilewati.
function calcHppForItems(items, db) {
  let total = 0
  for (const it of items || []) {
    let cost = 0
    try { cost = Number(getAverageCost(it.productId, db)) || 0 } catch { cost = 0 }
    if (!cost) {
      const p = (db?.products || []).find(x => x.id === it.productId)
      cost = Number(p?.cost ?? p?.buyPrice ?? 0) || 0
    }
    total += cost * (Number(it.qty) || 0)
  }
  return Math.round(total)
}

const emptyLine = () => ({ key: uid('ln-'), productId: '__none__', qty: '1', price: '' })
const emptyForm = () => ({ marketplaceId: '__none__', orderNo: '', customerName: '', note: '', lines: [emptyLine()] })

export default function MarketplaceReservations() {
  const [db, setDb] = useState(loadDB())
  const [filter, setFilter] = useState('semua') // semua | reserved | shipped | received | cancelled
  const [createOpen, setCreateOpen] = useState(false)
  const [form, setForm] = useState(emptyForm())
  const [recv, setRecv] = useState(null) // reservasi yang dikonfirmasi diterima
  const [recvFee, setRecvFee] = useState('')
  const [recvAmount, setRecvAmount] = useState('')
  const [cancelTarget, setCancelTarget] = useState(null)
  const [mpOpen, setMpOpen] = useState(false)
  const [mpEditId, setMpEditId] = useState(null)
  const [mpForm, setMpForm] = useState({ name: '', feePercent: '', feeFixed: '', active: true })
  // Cari produk per baris (dipetakan per line.key, bukan bagian dari data
  // reservasi): teks ketikan + apakah daftar hasil cari sedang terbuka.
  const [lineQuery, setLineQuery] = useState({})
  const [linePickerOpen, setLinePickerOpen] = useState({})

  const reservations = useMemo(() => [...(db.reservations || [])].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')), [db])
  const active = reservations.filter(r => r.status === 'reserved' || r.status === 'shipped')
  const shipped = reservations.filter(r => r.status === 'shipped')
  const received = reservations.filter(r => r.status === 'received')
  const omsetDiterima = received.reduce((s, r) => s + (Number(r.gross) || 0), 0)
  const saldoTotal = received.reduce((s, r) => s + (Number(r.amountReceived) || 0), 0)
  const shown = reservations.filter(r =>
    filter === 'semua' ? true : r.status === filter)
  const marketplaces = db.marketplaces || []
  const activeMarketplaces = getActiveMarketplaces(db)

  // Bruto form buat (live, hanya baris valid).
  const formGross = useMemo(() => reservationGross(
    form.lines.filter(l => l.productId && l.productId !== '__none__').map(l => ({ qty: Number(l.qty) || 0, price: Number(l.price) || 0 }))
  ), [form.lines])

  const setLine = (key, patch) => setForm(f => ({ ...f, lines: f.lines.map(l => l.key === key ? { ...l, ...patch } : l) }))
  const onLineProduct = (key, productId) => {
    const p = db.products.find(x => x.id === productId)
    setLine(key, { productId, price: p ? String(effPrice(p)) : '' })
  }

  // Cari produk per baris (pola POS.jsx: nama + kode + barcode + SKU,
  // tidak peka huruf besar/kecil). Teks yang tampil di kolom cari: ketikan
  // pengguna bila ada, kalau tidak nama produk yang sudah dipilih.
  const lineSearchText = line => {
    const q = lineQuery[line.key]
    if (q !== undefined) return q
    const p = line.productId && line.productId !== '__none__' ? db.products.find(x => x.id === line.productId) : null
    return p ? p.name : ''
  }
  const lineMatches = line => {
    const s = (lineQuery[line.key] ?? '').toLowerCase().trim()
    if (!s) return db.products
    return db.products.filter(p =>
      p.name.toLowerCase().includes(s)
      || (p.code || '').toLowerCase().includes(s)
      || (p.barcode || '').toLowerCase().includes(s)
      || (p.sku || '').toLowerCase().includes(s))
  }
  const pickLineProduct = (line, productId) => {
    onLineProduct(line.key, productId)
    const p = db.products.find(x => x.id === productId)
    setLineQuery(q => ({ ...q, [line.key]: p ? p.name : '' }))
    setLinePickerOpen(o => ({ ...o, [line.key]: false }))
  }
  const onLineSearchChange = (line, value) => {
    setLineQuery(q => ({ ...q, [line.key]: value }))
    setLinePickerOpen(o => ({ ...o, [line.key]: true }))
    // Mengetik = memilih ulang: bersihkan pilihan lama supaya baris tidak
    // menyimpan produk yang tidak sesuai dengan teks cari.
    if (line.productId && line.productId !== '__none__') {
      const p = db.products.find(x => x.id === line.productId)
      if (!p || p.name !== value) setLine(line.key, { productId: '__none__', price: '' })
    }
  }

  const doCreate = () => {
    const fresh = loadDB()
    const mp = getMarketplace(fresh, form.marketplaceId)
    if (!mp) { toast({ title: 'Pilih marketplace dulu', variant: 'destructive' }); return }
    const lines = form.lines.filter(l => l.productId && l.productId !== '__none__')
    if (!lines.length) { toast({ title: 'Pilih minimal 1 barang', variant: 'destructive' }); return }
    const items = []
    for (const l of lines) {
      const p = fresh.products.find(x => x.id === l.productId)
      if (!p) { toast({ title: 'Produk tidak ditemukan', description: 'Mungkin sudah dihapus dari Inventaris.', variant: 'destructive' }); return }
      const qty = Math.floor(Number(l.qty) || 0)
      const price = Math.round(Number(l.price) || 0)
      if (qty < 1) { toast({ title: 'Jumlah barang minimal 1', variant: 'destructive' }); return }
      if (price < 0) { toast({ title: 'Harga tidak boleh negatif', variant: 'destructive' }); return }
      if (qty > (Number(p.stock) || 0)) { toast({ title: `Stok ${p.name} tidak cukup`, description: `Sisa stok ${p.stock}, diminta ${qty}.`, variant: 'destructive' }); return }
      items.push({ productId: p.id, name: p.name, qty, price })
    }
    const resId = uid('RSV-')
    let products
    try {
      // Stok LANGSUNG BERKURANG saat reservasi dibuat (move "reservation").
      products = applyStockChanges(fresh, items.map(it => ({
        productId: it.productId, qty: -it.qty, type: 'reservation', ref: resId,
        auditEntity: 'reservasi-marketplace', auditEntityId: resId, auditAction: 'reservasi',
      }))).products
    } catch (e) { toast({ title: 'Gagal mengurangi stok', description: e.message, variant: 'destructive' }); return }
    const reservation = {
      id: resId, marketplaceId: mp.id, marketplaceName: mp.name,
      orderNo: form.orderNo.trim(), customerName: form.customerName.trim() || 'Umum',
      note: form.note.trim(), items, gross: reservationGross(items),
      status: 'reserved', createdAt: new Date().toISOString(),
      shippedAt: null, receivedAt: null, cancelledAt: null,
      fee: null, amountReceived: null, journalId: null, hpp: null,
    }
    const db2 = { ...fresh, products, reservations: [reservation, ...(fresh.reservations || [])], tk_stock_moves: getStockMoves() }
    saveDB(db2); setDb(db2)
    logAction({
      action: 'reservasi', entity: 'reservasi-marketplace', entityId: resId,
      detail: `Reservasi ${resId} — ${mp.name} ${reservation.orderNo} · ${items.map(i => `${i.qty}× ${i.name}`).join(', ')} · bruto ${rp(reservation.gross)} · stok berkurang`,
      before: { status: '—' },
      after: { status: 'Reservasi', bruto: reservation.gross },
    })
    setCreateOpen(false)
    setForm(emptyForm())
    toast({ title: `Reservasi ${resId} dibuat`, description: `Stok berkurang · bruto ${rp(reservation.gross)}.` })
  }

  const doShip = r => {
    const fresh = loadDB()
    const row = (fresh.reservations || []).find(x => x.id === r.id)
    if (!row || row.status !== 'reserved') { toast({ title: 'Reservasi ini sudah berubah status', description: 'Mungkin sudah diubah dari tab lain.', variant: 'destructive' }); return }
    const row2 = { ...row, status: 'shipped', shippedAt: new Date().toISOString() }
    const db2 = { ...fresh, reservations: (fresh.reservations || []).map(x => x.id === r.id ? row2 : x) }
    saveDB(db2); setDb(db2)
    logAction({
      action: 'kirim', entity: 'reservasi-marketplace', entityId: r.id,
      detail: `Reservasi ${r.id} dikirim — ${row.marketplaceName} ${row.orderNo || ''}`,
      before: { status: 'Reservasi' },
      after: { status: 'Dikirim' },
    })
    toast({ title: `Reservasi ${r.id} ditandai Dikirim` })
  }

  const openReceive = r => {
    setRecv(r)
    const mp = getMarketplace(db, r.marketplaceId)
    const fee = calcMarketplaceFee(mp, r.gross)
    setRecvFee(String(fee))
    setRecvAmount(String(Math.max(0, (Number(r.gross) || 0) - fee)))
  }
  const recvGross = recv ? (Number(recv.gross) || 0) : 0
  const recvFeeNum = Math.round(Number(recvFee) || 0)
  const recvAmountNum = Math.round(Number(recvAmount) || 0)
  const recvSelisih = recvGross - recvFeeNum - recvAmountNum
  const recvHpp = useMemo(() => (recv ? calcHppForItems(recv.items, db) : 0), [recv, db])

  const doReceive = () => {
    if (!recv) return
    const fee = Math.round(Number(recvFee) || 0)
    const received = Math.round(Number(recvAmount) || 0)
    if (fee < 0) { toast({ title: 'Fee tidak boleh negatif', variant: 'destructive' }); return }
    if (received <= 0) { toast({ title: 'Uang diterima harus lebih dari Rp 0', variant: 'destructive' }); return }
    const fresh = loadDB()
    const row = (fresh.reservations || []).find(x => x.id === recv.id)
    if (!row || (row.status !== 'reserved' && row.status !== 'shipped')) { toast({ title: 'Reservasi ini sudah berubah status', description: 'Mungkin sudah diubah dari tab lain.', variant: 'destructive' }); return }
    const hpp = calcHppForItems(row.items, fresh)
    // Urutan PENTING (pola stale-snapshot, seperti Rentals): bangun jurnal
    // dulu (murni, melempar bila tidak valid), simpan status reservasi,
    // BARU append jurnal. appendJournal memuat + menyimpan DB sendiri —
    // bila dipanggil SEBELUM saveDB di bawah, tulisannya tertimpa snapshot
    // `fresh` yang basi dan entri jurnal hilang (reservasi sudah
    // menyimpan journalId-nya). Id jurnal dibuat di sini supaya reservasi
    // bisa menyimpan journalId sebelum append (appendJournal memakai
    // id dari entri bila ada, karena spread ...entry menimpa id buatannya).
    let built
    try {
      built = buildReservationReceivedJournal({ reservation: row, fee, received, hpp })
    } catch (e) { toast({ title: 'Jurnal gagal dibuat', description: e.message, variant: 'destructive' }); return }
    const entry = { id: uid('JRN-'), ...built }
    const row2 = { ...row, status: 'received', receivedAt: new Date().toISOString(), fee, amountReceived: received, journalId: entry.id, hpp }
    const db2 = { ...fresh, reservations: (fresh.reservations || []).map(x => x.id === row.id ? row2 : x) }
    saveDB(db2); setDb(db2)
    appendJournal(entry)
    logAction({
      action: 'terima', entity: 'reservasi-marketplace', entityId: row.id,
      detail: `Reservasi ${row.id} diterima — ${row.marketplaceName} ${row.orderNo || ''} · bruto ${rp(row.gross)} · fee ${rp(fee)} · diterima ${rp(received)} · jurnal ${entry.id}`,
      before: { status: row.status === 'shipped' ? 'Dikirim' : 'Reservasi' },
      after: { status: 'Diterima', bruto: row.gross, fee, diterima: received },
    })
    setRecv(null)
    toast({ title: `Reservasi ${row.id} diterima`, description: `Omset ${rp(row.gross)} masuk · fee ${rp(fee)} · saldo ${row.marketplaceName} +${rp(received)}.` })
  }

  const doCancel = () => {
    if (!cancelTarget) return
    const fresh = loadDB()
    const row = (fresh.reservations || []).find(x => x.id === cancelTarget.id)
    if (!row || (row.status !== 'reserved' && row.status !== 'shipped')) { toast({ title: 'Reservasi ini sudah berubah status', description: 'Mungkin sudah diubah dari tab lain.', variant: 'destructive' }); return }
    let products
    try {
      // Stok kembali (move "return", aksi audit "batal").
      products = applyStockChanges(fresh, (row.items || []).map(it => ({
        productId: it.productId, qty: it.qty, type: 'return', ref: row.id,
        auditEntity: 'reservasi-marketplace', auditEntityId: row.id, auditAction: 'batal',
        note: `Pembatalan reservasi ${row.id}`,
      }))).products
    } catch (e) { toast({ title: 'Gagal mengembalikan stok', description: e.message, variant: 'destructive' }); return }
    const row2 = { ...row, status: 'cancelled', cancelledAt: new Date().toISOString() }
    const db2 = { ...fresh, products, reservations: (fresh.reservations || []).map(x => x.id === row.id ? row2 : x), tk_stock_moves: getStockMoves() }
    saveDB(db2); setDb(db2)
    logAction({
      action: 'batal', entity: 'reservasi-marketplace', entityId: row.id,
      detail: `Reservasi ${row.id} dibatalkan — ${row.marketplaceName} ${row.orderNo || ''} · stok kembali`,
      before: { status: row.status === 'shipped' ? 'Dikirim' : 'Reservasi' },
      after: { status: 'Dibatalkan' },
    })
    setCancelTarget(null)
    toast({ title: `Reservasi ${row.id} dibatalkan`, description: 'Stok kembali ke gudang.' })
  }

  // ---- Kelola marketplace ----
  const openMpNew = () => { setMpEditId(null); setMpForm({ name: '', feePercent: '', feeFixed: '', active: true }); setMpOpen(true) }
  const openMpEdit = mp => { setMpEditId(mp.id); setMpForm({ name: mp.name, feePercent: String(mp.feePercent ?? 0), feeFixed: String(mp.feeFixed ?? 0), active: mp.active !== false }); setMpOpen(true) }
  const doSaveMarketplace = () => {
    const name = String(mpForm.name || '').trim()
    if (!name) { toast({ title: 'Nama marketplace wajib diisi', variant: 'destructive' }); return }
    const pct = Number(mpForm.feePercent) || 0
    const fixed = Math.round(Number(mpForm.feeFixed) || 0)
    if (pct < 0 || pct > 100) { toast({ title: 'Fee persen harus 0–100', variant: 'destructive' }); return }
    if (fixed < 0) { toast({ title: 'Fee nominal tidak boleh negatif', variant: 'destructive' }); return }
    const fresh = loadDB()
    const list = Array.isArray(fresh.marketplaces) ? [...fresh.marketplaces] : []
    if (list.some(m => m.id !== mpEditId && String(m.name).trim().toLowerCase() === name.toLowerCase())) {
      toast({ title: `Marketplace ${name} sudah ada`, variant: 'destructive' }); return
    }
    if (mpEditId) {
      const i = list.findIndex(m => m.id === mpEditId)
      if (i < 0) { toast({ title: 'Marketplace tidak ditemukan', variant: 'destructive' }); return }
      list[i] = { ...list[i], name, feePercent: pct, feeFixed: fixed, active: !!mpForm.active }
    } else {
      list.push({ id: newMarketplaceId(), name, feePercent: pct, feeFixed: fixed, active: !!mpForm.active })
    }
    const db2 = { ...fresh, marketplaces: list }
    saveDB(db2); setDb(db2)
    setMpOpen(false)
    toast({ title: mpEditId ? `Marketplace ${name} disimpan` : `Marketplace ${name} ditambahkan` })
  }
  const doDeleteMarketplace = mp => {
    const fresh = loadDB()
    if ((fresh.reservations || []).some(r => r.marketplaceId === mp.id)) {
      toast({ title: `Marketplace ${mp.name} masih dipakai reservasi`, description: 'Tidak bisa dihapus — nonaktifkan saja supaya tidak muncul di form baru.', variant: 'destructive' }); return
    }
    const db2 = { ...fresh, marketplaces: (fresh.marketplaces || []).filter(m => m.id !== mp.id) }
    saveDB(db2); setDb(db2)
    toast({ title: `Marketplace ${mp.name} dihapus` })
  }
  const toggleMpActive = mp => {
    const fresh = loadDB()
    const db2 = { ...fresh, marketplaces: (fresh.marketplaces || []).map(m => m.id === mp.id ? { ...m, active: m.active === false } : m) }
    saveDB(db2); setDb(db2)
  }

  const filters = [
    ['semua', `Semua (${reservations.length})`],
    ['reserved', `Reservasi (${reservations.filter(r => r.status === 'reserved').length})`],
    ['shipped', `Dikirim (${shipped.length})`],
    ['received', `Diterima (${received.length})`],
    ['cancelled', `Dibatalkan (${reservations.filter(r => r.status === 'cancelled').length})`],
  ]

  return (
    <div className="p-3 md:p-6 max-w-6xl mx-auto">
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <Icon as={ShoppingBag} size="lg" className="text-hero" />
        <h1 className="font-disp text-lg md:text-xl font-extrabold">Reservasi Marketplace</h1>
        <span className="pill bg-hero-soft text-hero">Terpisah dari Kasir</span>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <Card><p className="text-[12px] text-muted-foreground">Reservasi aktif</p><p className="font-disp font-extrabold text-[20px]">{active.length}</p></Card>
        <Card><p className="text-[12px] text-muted-foreground">Dikirim</p><p className="font-disp font-extrabold text-[20px]">{shipped.length}</p></Card>
        <Card><p className="text-[12px] text-muted-foreground">Omset diterima</p><p className="font-disp font-extrabold text-[20px]">{rp(omsetDiterima)}</p></Card>
        <Card><p className="text-[12px] text-muted-foreground">Saldo marketplace</p><p className="font-disp font-extrabold text-[20px]">{rp(saldoTotal)}</p></Card>
      </div>

      <Card>
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <Icon as={Store} size="md" className="text-hero" />
          <h2 className="font-disp font-bold text-[15px]">Saldo per marketplace</h2>
          <Button size="sm" variant="outline" onClick={openMpNew} className="ml-auto gap-1"><Icon as={Plus} size="sm" /> Kelola marketplace</Button>
        </div>
        {marketplaces.length === 0 ? (
          <p className="text-muted-foreground text-[13px] py-2">Belum ada marketplace. Tambah lewat tombol Kelola marketplace.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Marketplace</TableHead><TableHead>Fee</TableHead><TableHead>Saldo</TableHead><TableHead>Omset diterima</TableHead><TableHead>Reservasi aktif</TableHead><TableHead></TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {marketplaces.map(mp => {
                  const saldo = marketplaceBalance(db, mp.id)
                  const omset = marketplaceGrossReceived(db, mp.id)
                  const aktif = reservations.filter(r => r.marketplaceId === mp.id && (r.status === 'reserved' || r.status === 'shipped')).length
                  return (
                    <TableRow key={mp.id} className={mp.active === false ? 'opacity-50' : ''}>
                      <TableCell><b className="text-[13px]">{mp.name}</b>{mp.active === false && <Badge className="bg-zinc-100 text-zinc-500 ml-2">Nonaktif</Badge>}</TableCell>
                      <TableCell>{feeText(mp)}</TableCell>
                      <TableCell>{rp(saldo)}</TableCell>
                      <TableCell>{rp(omset)}</TableCell>
                      <TableCell>{aktif}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex gap-1 justify-end">
                          <Button size="sm" variant="outline" onClick={() => openMpEdit(mp)} className="gap-1"><Icon as={Pencil} size="sm" /> Ubah</Button>
                          <Button size="sm" variant="outline" onClick={() => toggleMpActive(mp)}>{mp.active === false ? 'Aktifkan' : 'Nonaktifkan'}</Button>
                          <Button size="sm" variant="outline" onClick={() => doDeleteMarketplace(mp)} className="gap-1 text-coral"><Icon as={Trash2} size="sm" /> Hapus</Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      <Card>
        <div className="flex gap-2 flex-wrap mb-3">
          <Button onClick={() => { setForm(emptyForm()); setCreateOpen(true) }} className="gap-1 h-9"><Icon as={Plus} size="sm" /> Buat reservasi</Button>
          {filters.map(([k, label]) => (
            <Button key={k} variant={filter === k ? 'default' : 'secondary'} size="sm" onClick={() => setFilter(k)} className="h-8 rounded-full">{label}</Button>
          ))}
        </div>
        {shown.length === 0 ? (
          <p className="text-muted-foreground text-[13px] py-6 text-center">
            {reservations.length === 0
              ? 'Belum ada reservasi. Buat reservasi saat ada order dari marketplace — stok langsung berkurang, omset masuk saat barang dikonfirmasi diterima.'
              : 'Tidak ada reservasi pada filter ini.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Reservasi</TableHead><TableHead>Marketplace</TableHead><TableHead>Pelanggan</TableHead><TableHead>Barang</TableHead><TableHead>Bruto</TableHead><TableHead>Status</TableHead><TableHead></TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {shown.map(r => (
                  <TableRow key={r.id}>
                    <TableCell><b className="text-[13px]">{r.id}</b><br /><span className="text-[11.5px] text-muted-foreground">{r.orderNo ? `Order ${r.orderNo} · ` : ''}{fmtDateTime(r.createdAt)}</span></TableCell>
                    <TableCell>{r.marketplaceName}</TableCell>
                    <TableCell>{r.customerName || 'Umum'}</TableCell>
                    <TableCell>{(r.items || []).map(it => <div key={it.productId} className="text-[12.5px]">{it.qty}× {it.name} <span className="text-muted-foreground">· {rp(it.price || 0)}</span></div>)}</TableCell>
                    <TableCell>{rp(r.gross || 0)}{r.status === 'received' && <><br /><span className="text-[11.5px] text-muted-foreground">diterima {rp(r.amountReceived || 0)} · fee {rp(r.fee || 0)}</span></>}</TableCell>
                    <TableCell>
                      <Badge className={STATUS_BADGE[r.status] || ''}>{STATUS_LABEL[r.status] || r.status}</Badge>
                      {r.status === 'received' && r.receivedAt && <><br /><span className="text-[11.5px] text-muted-foreground">{fmtDateTime(r.receivedAt)}{r.journalId ? ` · ${r.journalId}` : ''}</span></>}
                      {r.status === 'cancelled' && r.cancelledAt && <><br /><span className="text-[11.5px] text-muted-foreground">{fmtDateTime(r.cancelledAt)}</span></>}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex gap-1 justify-end flex-wrap">
                        {r.status === 'reserved' && <Button size="sm" variant="outline" onClick={() => doShip(r)} className="gap-1"><Icon as={Truck} size="sm" /> Kirim</Button>}
                        {(r.status === 'reserved' || r.status === 'shipped') && (
                          <>
                            <Button size="sm" onClick={() => openReceive(r)} className="gap-1"><Icon as={PackageCheck} size="sm" /> Terima</Button>
                            <Button size="sm" variant="outline" onClick={() => setCancelTarget(r)} className="gap-1"><Icon as={Ban} size="sm" /> Batalkan</Button>
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <p className="text-[12px] text-muted-foreground mt-3">Stok berkurang saat reservasi dibuat dan kembali bila dibatalkan. Omset masuk saat dikonfirmasi Diterima: bruto ke Pendapatan Penjualan 4100, fee ke Biaya Admin Marketplace 5210, uang diterima ke Saldo Marketplace 1120, HPP ke 5100/1300 bila ada data harga beli.</p>
      </Card>

      {/* Dialog buat reservasi */}
      <Dialog open={createOpen} onOpenChange={v => { if (!v) setCreateOpen(false) }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Buat reservasi marketplace</DialogTitle>
            <DialogDescription>Order dari marketplace — stok langsung berkurang saat reservasi dibuat. Omset baru masuk saat barang dikonfirmasi diterima.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-[13.5px]">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Marketplace</Label>
                <Select value={form.marketplaceId} onValueChange={v => setForm(f => ({ ...f, marketplaceId: v }))}>
                  <SelectTrigger><SelectValue placeholder="— Pilih marketplace —" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__" disabled>— Pilih marketplace —</SelectItem>
                    {activeMarketplaces.map(mp => <SelectItem key={mp.id} value={mp.id}>{mp.name}{feeText(mp) !== '—' ? ` · fee ${feeText(mp)}` : ''}</SelectItem>)}
                  </SelectContent>
                </Select>
                {activeMarketplaces.length === 0 && <p className="text-coral text-[12.5px]">Belum ada marketplace aktif — tambah dulu lewat Kelola marketplace.</p>}
              </div>
              <div className="space-y-1.5">
                <Label>No. order marketplace</Label>
                <Input value={form.orderNo} onChange={e => setForm(f => ({ ...f, orderNo: e.target.value }))} placeholder="mis. SPX123456789" />
              </div>
              <div className="space-y-1.5">
                <Label>Nama pelanggan</Label>
                <Input value={form.customerName} onChange={e => setForm(f => ({ ...f, customerName: e.target.value }))} placeholder="Nama pembeli di marketplace" />
              </div>
              <div className="space-y-1.5">
                <Label>Catatan (opsional)</Label>
                <Input value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} placeholder="Catatan internal" />
              </div>
            </div>
            <div className="space-y-2">
              <p className="text-[12px] font-semibold text-muted-foreground">Barang</p>
              {form.lines.map(line => {
                const matches = lineMatches(line)
                const open = !!linePickerOpen[line.key]
                const selected = line.productId && line.productId !== '__none__' ? db.products.find(x => x.id === line.productId) : null
                return (
                <div key={line.key} className="flex flex-wrap gap-2 items-center">
                  <div className="relative flex-1 min-w-[180px]">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"><Icon as={Search} size="sm" strokeWidth={1.5} /></span>
                    <Input
                      data-testid="line-search"
                      value={lineSearchText(line)}
                      onChange={e => onLineSearchChange(line, e.target.value)}
                      onFocus={() => setLinePickerOpen(o => ({ ...o, [line.key]: true }))}
                      onBlur={() => setTimeout(() => setLinePickerOpen(o => ({ ...o, [line.key]: false })), 150)}
                      placeholder="Cari produk… (nama / SKU)"
                      autoComplete="off"
                      className="pl-8"
                    />
                    {open && (
                      <div className="absolute z-50 mt-1 w-full max-h-56 overflow-y-auto rounded-lg border border-line bg-white shadow-lg">
                        {matches.length === 0 && <div className="px-3 py-2 text-[12.5px] text-muted-foreground">Tidak ada produk yang cocok.</div>}
                        {matches.map(p => {
                          const habis = (Number(p.stock) || 0) <= 0
                          return (
                            <button key={p.id} type="button" data-testid="line-search-option" disabled={habis}
                              onMouseDown={e => { e.preventDefault(); if (!habis) pickLineProduct(line, p.id) }}
                              className={'flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[12.5px] ' + (habis ? 'opacity-50 cursor-not-allowed' : 'hover:bg-secondary/70 cursor-pointer') + (selected?.id === p.id ? ' bg-secondary/50' : '')}>
                              <span className="truncate">{p.name}{habis ? ' — Habis' : ''}</span>
                              <span className="shrink-0 text-muted-foreground whitespace-nowrap">{rp(effPrice(p))} · stok {p.stock}</span>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                  <Input type="number" min="1" value={line.qty} onChange={e => setLine(line.key, { qty: e.target.value })} placeholder="Qty" className="w-16 shrink-0" />
                  <Input type="number" min="0" value={line.price} onChange={e => setLine(line.key, { price: e.target.value })} placeholder="Harga" className="w-28 shrink-0" />
                  <Button size="sm" variant="outline" onClick={() => setForm(f => ({ ...f, lines: f.lines.length > 1 ? f.lines.filter(l => l.key !== line.key) : f.lines }))} className="h-9 w-8 px-0 shrink-0"><Icon as={X} size="sm" /></Button>
                </div>
                )
              })}
              <Button size="sm" variant="outline" onClick={() => setForm(f => ({ ...f, lines: [...f.lines, emptyLine()] }))} className="gap-1"><Icon as={Plus} size="sm" /> Tambah barang</Button>
            </div>
            <div className="border-t border-line pt-2 flex justify-between font-bold text-[15px]"><span>Bruto</span><span className="text-hero">{rp(formGross)}</span></div>
            <div className="flex gap-2 justify-end flex-wrap pt-1">
              <Button variant="outline" onClick={() => setCreateOpen(false)}>Batal</Button>
              <Button onClick={doCreate} className="gap-1"><Icon as={ShoppingBag} size="sm" /> Buat reservasi</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog konfirmasi diterima */}
      <Dialog open={!!recv} onOpenChange={v => { if (!v) setRecv(null) }}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Konfirmasi diterima {recv?.id}</DialogTitle>
            <DialogDescription>Barang sudah diterima customer — omset masuk sekarang. Uang diterima bisa diubah sesuai yang benar-benar masuk dari marketplace.</DialogDescription>
          </DialogHeader>
          {recv && (
            <div className="space-y-3 text-[13.5px]">
              <div className="space-y-1">
                {(recv.items || []).map(it => <div key={it.productId} className="flex justify-between"><span>{it.qty}× {it.name}</span><span className="text-muted-foreground">{rp((it.price || 0) * (it.qty || 0))}</span></div>)}
                <div className="flex justify-between text-muted-foreground"><span>Marketplace</span><span>{recv.marketplaceName}{recv.orderNo ? ` · ${recv.orderNo}` : ''}</span></div>
                <div className="flex justify-between text-muted-foreground"><span>Pelanggan</span><span>{recv.customerName || 'Umum'}</span></div>
              </div>
              <div className="border-t border-line pt-2 space-y-2">
                <div className="flex justify-between"><span>Bruto (ke 4100)</span><b>{rp(recvGross)}</b></div>
                <div className="flex justify-between items-center gap-2">
                  <Label className="shrink-0">Fee marketplace (ke 5210)</Label>
                  <Input type="number" min="0" value={recvFee} onChange={e => setRecvFee(e.target.value)} className="w-36 text-right" />
                </div>
                <div className="flex justify-between items-center gap-2">
                  <Label className="shrink-0">Uang diterima (ke 1120)</Label>
                  <Input type="number" min="0" value={recvAmount} onChange={e => setRecvAmount(e.target.value)} className="w-36 text-right" />
                </div>
                <div className="flex justify-between">
                  <span>Selisih</span>
                  {recvSelisih === 0
                    ? <b>Pas — tidak ada selisih</b>
                    : recvSelisih > 0
                      ? <b className="text-coral">−{rp(recvSelisih)} → Beban Operasional 5200</b>
                      : <b className="text-lime">+{rp(-recvSelisih)} → Pendapatan Jasa 4200</b>}
                </div>
                {recvHpp > 0 && <div className="flex justify-between text-muted-foreground"><span>HPP (otomatis, ke 5100/1300)</span><span>{rp(recvHpp)}</span></div>}
              </div>
              <p className="text-[12px] text-muted-foreground">Selisih = bruto − fee − uang diterima. Bila uang yang masuk lebih kecil, selisihnya dicatat sebagai beban (potongan lain marketplace, mis. ongkir yang ditanggung penjual). Bila lebih besar, kelebihannya dicatat sebagai pendapatan jasa.</p>
              <div className="flex gap-2 justify-end flex-wrap pt-1">
                <Button variant="outline" onClick={() => setRecv(null)}>Batal</Button>
                <Button onClick={doReceive} className="gap-1"><Icon as={PackageCheck} size="sm" /> Konfirmasi diterima</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Dialog batalkan */}
      <Dialog open={!!cancelTarget} onOpenChange={v => { if (!v) setCancelTarget(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Batalkan reservasi {cancelTarget?.id}?</DialogTitle>
            <DialogDescription>Stok kembali ke gudang. Reservasi yang sudah Diterima tidak bisa dibatalkan.</DialogDescription>
          </DialogHeader>
          {cancelTarget && (
            <div className="space-y-3 text-[13.5px]">
              <div className="space-y-1">
                {(cancelTarget.items || []).map(it => <div key={it.productId} className="flex justify-between"><span>{it.qty}× {it.name}</span><span className="text-muted-foreground">{rp((it.price || 0) * (it.qty || 0))}</span></div>)}
                <div className="flex justify-between text-muted-foreground"><span>Marketplace</span><span>{cancelTarget.marketplaceName}{cancelTarget.orderNo ? ` · ${cancelTarget.orderNo}` : ''}</span></div>
              </div>
              <div className="flex gap-2 justify-end flex-wrap pt-1">
                <Button variant="outline" onClick={() => setCancelTarget(null)}>Kembali</Button>
                <Button variant="destructive" onClick={doCancel} className="gap-1"><Icon as={Ban} size="sm" /> Batalkan reservasi</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Dialog kelola marketplace */}
      <Dialog open={mpOpen} onOpenChange={v => { if (!v) setMpOpen(false) }}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Kelola marketplace</DialogTitle>
            <DialogDescription>Berlaku untuk semua marketplace — tambah sendiri bila ada marketplace baru. Fee dipakai saat konfirmasi Diterima (bisa diubah lagi di sana).</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-[13.5px]">
            <div className="space-y-2 border border-line rounded-xl p-3">
              <div className="space-y-1.5">
                <Label>Nama marketplace</Label>
                <Input value={mpForm.name} onChange={e => setMpForm(f => ({ ...f, name: e.target.value }))} placeholder="mis. Shopee" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label>Fee (%)</Label>
                  <Input type="number" min="0" max="100" value={mpForm.feePercent} onChange={e => setMpForm(f => ({ ...f, feePercent: e.target.value }))} placeholder="0" />
                </div>
                <div className="space-y-1.5">
                  <Label>Fee nominal (Rp)</Label>
                  <Input type="number" min="0" value={mpForm.feeFixed} onChange={e => setMpForm(f => ({ ...f, feeFixed: e.target.value }))} placeholder="0" />
                </div>
              </div>
              <label className="flex items-center gap-2 text-[13px]">
                <input type="checkbox" checked={mpForm.active} onChange={e => setMpForm(f => ({ ...f, active: e.target.checked }))} />
                Aktif (muncul di form buat reservasi)
              </label>
              <div className="flex gap-2 justify-end">
                {mpEditId && <Button variant="outline" onClick={openMpNew}>Tambah baru</Button>}
                <Button onClick={doSaveMarketplace}>{mpEditId ? 'Simpan perubahan' : 'Tambah marketplace'}</Button>
              </div>
            </div>
            <div className="space-y-1">
              {marketplaces.map(mp => (
                <div key={mp.id} className="flex items-center justify-between gap-2 border-b border-line py-2">
                  <div>
                    <b>{mp.name}</b>{mp.active === false && <span className="text-muted-foreground text-[12px]"> · nonaktif</span>}
                    <div className="text-[12px] text-muted-foreground">Fee: {feeText(mp)} · Saldo {rp(marketplaceBalance(db, mp.id))}</div>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <Button size="sm" variant="outline" onClick={() => openMpEdit(mp)}>Ubah</Button>
                    <Button size="sm" variant="outline" onClick={() => doDeleteMarketplace(mp)} className="text-coral">Hapus</Button>
                  </div>
                </div>
              ))}
              {marketplaces.length === 0 && <p className="text-muted-foreground text-[13px] py-2 text-center">Belum ada marketplace.</p>}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
