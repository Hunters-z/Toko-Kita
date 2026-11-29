import { useState } from 'react'
import { Link } from 'react-router-dom'
import { loadDB, saveDB, rp } from '../lib/store.js'
import { logAction } from '../lib/audit.js'
import { Card } from './Dashboard.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { FileText, X, Plus, Send, Trophy, ArrowRight, Lightbulb } from 'lucide-react'
import {
  listRFQs, createRFQ, sendRFQ, submitQuote, closeRFQ, quoteTotal, bestQuote,
  quoteToPO, listReorderSuggestions, cheapestPriceFor,
} from '../lib/purchase.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import { Input } from '@/components/ui/input.jsx'

const STATUS_VARIANT = { 'Draft': 'outline', 'Terkirim': 'secondary', 'Ditutup': 'default' }

export default function RFQ() {
  const [db, setDb] = useState(loadDB())
  const [rfqs, setRfqs] = useState(listRFQs())
  const [supplierIds, setSupplierIds] = useState([])
  const [lines, setLines] = useState([])
  const [notes, setNotes] = useState('')
  const [quoteFor, setQuoteFor] = useState(null) // { rfqId, supplierId }
  const [quotePrices, setQuotePrices] = useState({})
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const suggestions = listReorderSuggestions()
  const refresh = () => setRfqs(listRFQs())
  const pname = id => db.products.find(p => p.id === id)?.name || 'Produk'
  const sname = id => db.suppliers.find(s => s.id === id)?.name || 'Umum'

  const addLine = (productId = '', qty = 1) =>
    setLines(l => [...l, { productId: productId || db.products[0]?.id || '', qty }])
  const setLine = (i, k, v) => setLines(l => l.map((x, j) => j === i ? { ...x, [k]: v } : x))
  const toggleSupplier = id => setSupplierIds(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id])
  const useSuggestion = s => { if (!lines.some(l => l.productId === s.productId)) addLine(s.productId, s.qty) }

  const save = () => {
    setError('')
    if (!supplierIds.length) return setError('Pilih minimal satu pemasok.')
    if (!lines.length) return setError('Tambahkan minimal satu barang.')
    createRFQ({ supplierIds, items: lines, notes })
    setSupplierIds([]); setLines([]); setNotes(''); refresh()
  }

  const doSend = id => { sendRFQ(id); refresh() }
  const doClose = id => { closeRFQ(id); refresh() }

  const openQuote = (rfq, supplierId) => {
    const existing = rfq.quotes.find(q => q.supplierId === supplierId)
    const init = {}
    rfq.items.forEach(item => {
      const line = existing?.lines.find(l => l.productId === item.productId)
      init[item.productId] = line ? line.price : (cheapestPriceFor(item.productId)?.price || 0)
    })
    setQuotePrices(init); setQuoteFor({ rfqId: rfq.id, supplierId })
  }
  const saveQuote = rfq => {
    const lines = rfq.items.map(item => ({ productId: item.productId, price: +quotePrices[item.productId] || 0 }))
    submitQuote(rfq.id, quoteFor.supplierId, lines)
    setQuoteFor(null); refresh()
  }

  const convertToPO = rfq => {
    const best = bestQuote(rfq)
    if (!best) return
    // quoteToPO memanggil nextNumber('PO') yang menaikkan counter PO di
    // settings lewat saveDB — panggil DULU, baru re-base ke DB segar,
    // supaya saveDB(db2) di bawah tidak menimpa counter yang baru naik
    // (pola Purchases.saveDraft: db state mount-time bisa basi dan akan
    // menimpa perubahan modul lain + counter settings).
    const po = quoteToPO(rfq, best.supplierId)
    const fresh = loadDB()
    const db2 = { ...fresh, purchases: [...fresh.purchases, po] }
    saveDB(db2); setDb(db2)
    logAction({
      action: 'buat', entity: 'pembelian', entityId: po.id,
      detail: `PO Draft dibuat dari RFQ ${rfq.id.slice(0, 10)} · penawaran terbaik ${sname(best.supplierId)} (${rp(best.total)})`,
      before: { rfq: rfq.id.slice(0, 10), statusRFQ: rfq.status },
      after: { pemasok: sname(best.supplierId), total: po.total, status: 'Draft' },
    })
    closeRFQ(rfq.id); refresh()
    setNotice(`Penawaran terbaik (${sname(best.supplierId)} — ${rp(best.total)}) dijadikan PO Draft. Lanjutkan di halaman Pembelian.`)
  }

  return (
    <div className="p-4 md:p-7 max-w-6xl mx-auto">
      <div className="flex items-center gap-2.5 mb-4">
        <Icon as={FileText} size="lg" className="text-hero" />
        <h1 className="font-disp text-lg md:text-xl font-extrabold">Request for Quotation (RFQ)</h1>
      </div>
      <p className="text-muted-foreground text-[13px] -mt-2 mb-4">Minta penawaran harga ke beberapa pemasok sekaligus, bandingkan, lalu jadikan PO.</p>
      {notice && <div className="mb-4 p-3 rounded-xl bg-lime-soft text-lime text-[13px]">{notice} <Link to="/admin/pembelian" className="underline font-semibold">Buka Pembelian</Link></div>}

      {suggestions.length > 0 && (
        <Card title="Saran reorder (stok menipis)">
          <p className="text-muted-foreground text-[12.5px] mb-2">Produk berikut disarankan untuk dipesan ulang. Klik untuk memasukkan ke RFQ.</p>
          <div className="flex flex-wrap gap-2">
            {suggestions.map((s, i) => (
              <Button key={i} size="sm" variant="outline" onClick={() => useSuggestion(s)} className="gap-1.5">
                <Icon as={Lightbulb} size="sm" /> {pname(s.productId)} — {s.qty} pcs{s.reason ? ` (${s.reason})` : ''}
              </Button>
            ))}
          </div>
        </Card>
      )}

      <Card title="Buat RFQ baru">
        <div className="mb-3">
          <label className="text-[11px] text-muted-foreground font-semibold block mb-1">Pemasok yang dimintai penawaran</label>
          {!db.suppliers.length && <p className="text-muted-foreground text-[13px]">Belum ada pemasok. Tambahkan dulu di halaman Pemasok.</p>}
          <div className="flex flex-wrap gap-2">
            {db.suppliers.map(s => (
              <label key={s.id} className={`flex items-center gap-1.5 text-[13px] px-3 py-1.5 rounded-full border cursor-pointer ${supplierIds.includes(s.id) ? 'bg-ocean-soft border-ocean text-ocean-ink' : 'border-line'}`}>
                <input type="checkbox" checked={supplierIds.includes(s.id)} onChange={() => toggleSupplier(s.id)} /> {s.name}
              </label>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 items-end mb-2">
          <Button size="sm" variant="secondary" onClick={() => addLine()} className="gap-1.5"><Icon as={Plus} size="sm" strokeWidth={1.5} /> Barang</Button>
          <Input className="flex-1 min-w-48" placeholder="Catatan RFQ (opsional)" value={notes} onChange={e => setNotes(e.target.value)} />
          <Button size="sm" onClick={save}>Simpan RFQ</Button>
        </div>
        {lines.map((l, i) => (
          <div key={i} className="flex flex-wrap gap-2 items-end mb-2">
            <Select value={l.productId} onValueChange={v => setLine(i, 'productId', v)}>
              <SelectTrigger className="w-48"><SelectValue placeholder="Pilih" /></SelectTrigger>
              <SelectContent>
              {db.products.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Input className="w-20" type="number" min="1" value={l.qty} onChange={e => setLine(i, 'qty', e.target.value)} placeholder="Qty" />
            <Button variant="ghost" size="icon" onClick={() => setLines(lines.filter((_, j) => j !== i))} aria-label="Hapus baris" className="h-7 w-7 text-coral px-2"><Icon as={X} size="sm" strokeWidth={1.5} /></Button>
            {cheapestPriceFor(l.productId) && <span className="text-[11.5px] text-muted-foreground w-full">Harga termurah tercatat: {rp(cheapestPriceFor(l.productId).price)} dari {sname(cheapestPriceFor(l.productId).supplierId)}</span>}
          </div>
        ))}
        {error && <p className="text-coral text-[12.5px] mt-1">{error}</p>}
      </Card>

      <Card title="Daftar RFQ">
        {!rfqs.length && <p className="text-muted-foreground text-[13px]">Belum ada RFQ.</p>}
        {rfqs.map(rfq => {
          const best = bestQuote(rfq)
          return (
            <div key={rfq.id} className="py-3 border-b border-line last:border-0">
              <div className="flex items-center gap-3 flex-wrap">
                <b className="text-[13px]">RFQ {rfq.id.slice(0, 10)}</b>
                <span className="text-[11.5px] text-muted-foreground">{rfq.date}{rfq.sentDate ? ` · dikirim ${rfq.sentDate}` : ''} · {rfq.items.length} item</span>
                <Badge variant={STATUS_VARIANT[rfq.status] || 'outline'} className="ml-auto">{rfq.status}</Badge>
                {rfq.status === 'Draft' && <Button size="sm" variant="secondary" onClick={() => doSend(rfq.id)} className="gap-1.5"><Icon as={Send} size="sm" /> Kirim RFQ</Button>}
                {rfq.status !== 'Ditutup' && <Button size="sm" variant="outline" onClick={() => doClose(rfq.id)}>Tutup</Button>}
              </div>
              {rfq.notes && <p className="text-[12.5px] text-muted-foreground mt-1">{rfq.notes}</p>}
              <div className="mt-2 ml-1 space-y-1">
                {rfq.items.map(item => (
                  <div key={item.productId} className="text-[12.5px]">{pname(item.productId)} — {item.qty} pcs</div>
                ))}
              </div>
              <div className="mt-3">
                <b className="text-[12.5px]">Penawaran pemasok</b>
                {rfq.supplierIds.map(sid => {
                  const total = quoteTotal(rfq, sid)
                  const isBest = best && best.supplierId === sid
                  const editing = quoteFor?.rfqId === rfq.id && quoteFor?.supplierId === sid
                  return (
                    <div key={sid} className={`flex flex-wrap items-center gap-2 py-1.5 px-2 rounded-lg ${isBest ? 'bg-lime-soft' : ''}`}>
                      <span className="text-[13px] font-semibold flex items-center gap-1.5">
                        {isBest && <Icon as={Trophy} size="sm" className="text-lime" />} {sname(sid)}
                      </span>
                      <span className="text-[13px]">{total == null ? 'Belum ada penawaran' : rp(total)}</span>
                      {rfq.status !== 'Ditutup' && !editing && (
                        <Button size="sm" variant="outline" onClick={() => openQuote(rfq, sid)}>
                          {total == null ? 'Isi penawaran' : 'Ubah penawaran'}
                        </Button>
                      )}
                      {editing && (
                        <span className="flex flex-wrap gap-2 items-center">
                          {rfq.items.map(item => (
                            <label key={item.productId} className="flex items-center gap-1 text-[12px]">
                              {pname(item.productId)}
                              <Input className="w-24" type="number" value={quotePrices[item.productId] ?? 0} onChange={e => setQuotePrices(q => ({ ...q, [item.productId]: e.target.value }))} />
                            </label>
                          ))}
                          <Button size="sm" onClick={() => saveQuote(rfq)}>Simpan</Button>
                          <Button size="sm" variant="outline" onClick={() => setQuoteFor(null)}>Batal</Button>
                        </span>
                      )}
                    </div>
                  )
                })}
              </div>
              {best && rfq.status !== 'Ditutup' && (
                <Button size="sm" className="mt-2 gap-1.5" onClick={() => convertToPO(rfq)}>
                  Jadikan PO — {sname(best.supplierId)} ({rp(best.total)}) <Icon as={ArrowRight} size="sm" />
                </Button>
              )}
            </div>
          )
        })}
      </Card>
    </div>
  )
}
