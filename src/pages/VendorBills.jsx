import { useState } from 'react'
import { loadDB, rp } from '../lib/store.js'
import { logAction } from '../lib/audit.js'
import { Card } from './Dashboard.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { ReceiptText, Wallet, BookOpen } from 'lucide-react'
import {
  listBills, deriveBillStatus, billPaidAmount, createBillFromPO,
  payBill, listJournal, normalizePO,
} from '../lib/purchase.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import { Input } from '@/components/ui/input.jsx'

const STATUS_VARIANT = {
  'Belum Dibayar': 'destructive',
  'Sebagian': 'warning',
  'Lunas': 'success',
  'Jatuh Tempo': 'destructive',
}

export default function VendorBills() {
  const [db] = useState(loadDB())
  const [bills, setBills] = useState(listBills())
  const [journal, setJournal] = useState(listJournal())
  const [poId, setPoId] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [usePpn, setUsePpn] = useState(false)
  const [payFor, setPayFor] = useState(null)
  const [payAmount, setPayAmount] = useState('')
  const [payMethod, setPayMethod] = useState('Kas')
  const [error, setError] = useState('')

  const pname = id => db.products.find(p => p.id === id)?.name || 'Produk'
  const sname = id => db.suppliers.find(s => s.id === id)?.name || 'Umum'
  const ppnRate = db.settings?.ppnOn ? ((db.settings?.ppn || 11) / 100) : 0

  // PO yang sudah diterima (sebagian/penuh) dan masih punya porsi belum ditagih
  const billablePOs = (db.purchases || []).map(normalizePO).filter(po => {
    if (!['Diterima Sebagian', 'Diterima Penuh', 'Selesai'].includes(po.status)) return false
    const billed = {}
    bills.filter(b => b.poId === po.id).forEach(b =>
      (b.items || []).forEach(l => { billed[l.productId] = (billed[l.productId] || 0) + (+l.qty || 0) }))
    return po.items.some(l => (+l.receivedQty || 0) > (billed[l.productId] || 0))
  })

  const doCreate = () => {
    setError('')
    const po = (db.purchases || []).map(normalizePO).find(p => p.id === poId)
    if (!po) return setError('Pilih PO yang sudah diterima.')
    try {
      const bill = createBillFromPO(po, { dueDate, ppnRate: usePpn ? ppnRate : 0 })
      logAction({
        action: 'buat', entity: 'tagihan-pemasok', entityId: bill.id,
        detail: `Tagihan pemasok ${bill.id.slice(0, 10)} dibuat dari PO ${po.id.slice(0, 10)} (${sname(po.supplierId)}) · total ${rp(bill.total)}${bill.dueDate ? ` · jatuh tempo ${bill.dueDate}` : ''}`,
        before: { po: po.id.slice(0, 10), statusPO: po.status },
        after: { tagihan: bill.id.slice(0, 10), pemasok: sname(po.supplierId), total: bill.total, status: 'Belum Dibayar' },
      })
      setBills(listBills()); setJournal(listJournal()); setPoId(''); setDueDate(''); setUsePpn(false)
    } catch (e) { setError(e.message) }
  }

  const doPay = bill => {
    setError('')
    const paidBefore = billPaidAmount(bill)
    const statusBefore = deriveBillStatus(bill)
    try {
      const updated = payBill(bill.id, { amount: payAmount, method: payMethod })
      logAction({
        action: 'bayar', entity: 'tagihan-pemasok', entityId: bill.id,
        detail: `Bayar tagihan ${bill.id.slice(0, 10)} (${sname(bill.supplierId)}) · ${rp(Number(payAmount))} via ${payMethod} · sisa ${rp(updated.total - billPaidAmount(updated))}`,
        before: { tagihan: bill.id.slice(0, 10), total: bill.total, terbayar: paidBefore, sisa: bill.total - paidBefore, status: statusBefore },
        after: { tagihan: bill.id.slice(0, 10), total: updated.total, terbayar: billPaidAmount(updated), sisa: updated.total - billPaidAmount(updated), status: deriveBillStatus(updated) },
      })
      setBills(listBills()); setJournal(listJournal()); setPayFor(null); setPayAmount('')
    } catch (e) { setError(e.message) }
  }

  return (
    <div className="p-4 md:p-7 max-w-6xl mx-auto">
      <div className="flex items-center gap-2.5 mb-4">
        <Icon as={ReceiptText} size="lg" className="text-hero" />
        <h1 className="font-disp text-lg md:text-xl font-extrabold">Tagihan Pemasok</h1>
      </div>
      <p className="text-muted-foreground text-[13px] -mt-2 mb-4">Tagihan dibuat dari PO yang barangnya sudah diterima. Pembayaran menulis jurnal hutang otomatis.</p>

      <Card title="Buat tagihan dari PO yang diterima">
        <div className="flex flex-wrap gap-2.5 items-end">
          <div>
            <label className="text-[11px] text-muted-foreground font-semibold block mb-1">PO yang diterima</label>
            <Select value={(poId) || '__all__'} onValueChange={v => setPoId((v === '__all__' ? '' : v))}>
              <SelectTrigger className="w-72"><SelectValue placeholder="— Pilih PO —" /></SelectTrigger>
              <SelectContent>
              <SelectItem value="__all__">— Pilih PO —</SelectItem>
                {billablePOs.map(po => (
                  <SelectItem key={po.id} value={po.id}>{po.id.slice(0, 10)} — {sname(po.supplierId)} ({po.status})</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-[11px] text-muted-foreground font-semibold block mb-1">Jatuh tempo</label>
            <Input className="w-40" type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} />
          </div>
          <label className="flex items-center gap-1.5 text-[13px] font-semibold">
            <input type="checkbox" checked={usePpn} onChange={e => setUsePpn(e.target.checked)} />
            Tambah PPN Masukan {ppnRate ? `(${(ppnRate * 100).toLocaleString('id-ID')}%)` : '(PPN tidak aktif di Pengaturan)'}
          </label>
          <Button size="sm" onClick={doCreate} disabled={!poId}>Buat Tagihan</Button>
        </div>
        {!billablePOs.length && <p className="text-muted-foreground text-[12.5px] mt-2">Belum ada PO yang diterima dan belum ditagih.</p>}
        {error && <p className="text-coral text-[12.5px] mt-2">{error}</p>}
      </Card>

      <Card title="Daftar tagihan">
        {!bills.length && <p className="text-muted-foreground text-[13px]">Belum ada tagihan pemasok.</p>}
        {bills.map(bill => {
          const status = deriveBillStatus(bill)
          const paid = billPaidAmount(bill)
          const remaining = bill.total - paid
          const paying = payFor === bill.id
          return (
            <div key={bill.id} className="py-3 border-b border-line last:border-0">
              <div className="flex items-center gap-3 flex-wrap">
                <b className="text-[13px]">Tagihan {bill.id.slice(0, 10)}</b>
                <span className="text-[11.5px] text-muted-foreground">{bill.date} · {sname(bill.supplierId)} · PO {bill.poId.slice(0, 10)}{bill.dueDate ? ` · jatuh tempo ${bill.dueDate}` : ''}</span>
                <Badge variant={STATUS_VARIANT[status] || 'outline'} className="ml-auto">{status}</Badge>
              </div>
              <div className="mt-1 ml-1 space-y-0.5 text-[12.5px]">
                {(bill.items || []).map(l => (
                  <div key={l.productId}>{pname(l.productId)} — {l.qty} pcs × {rp(l.cost)} = {rp(l.qty * l.cost)}</div>
                ))}
                <div className="text-muted-foreground">Subtotal {rp(bill.subtotal)}{bill.ppn > 0 ? ` · PPN Masukan ${rp(bill.ppn)}` : ''}</div>
              </div>
              <div className="mt-1 flex items-center gap-3 flex-wrap text-[13px]">
                <b>Total {rp(bill.total)}</b>
                <span className="text-muted-foreground">Dibayar {rp(paid)} · Sisa {rp(remaining)}</span>
                {status !== 'Lunas' && !paying && (
                  <Button size="sm" variant="secondary" onClick={() => { setPayFor(bill.id); setPayAmount(remaining); setError('') }} className="gap-1.5">
                    <Icon as={Wallet} size="sm" /> Bayar
                  </Button>
                )}
              </div>
              {(bill.payments || []).length > 0 && (
                <div className="mt-1 ml-1 text-[12px] text-muted-foreground">
                  {bill.payments.map(p => <div key={p.id}>{p.date} — {rp(p.amount)} via {p.method}{p.note ? ` (${p.note})` : ''}</div>)}
                </div>
              )}
              {paying && (
                <div className="mt-2 flex flex-wrap gap-2 items-end">
                  <div>
                    <label className="text-[11px] text-muted-foreground font-semibold block mb-1">Jumlah bayar</label>
                    <Input className="w-36" type="number" min="1" max={remaining} value={payAmount} onChange={e => setPayAmount(e.target.value)} />
                  </div>
                  <div>
                    <label className="text-[11px] text-muted-foreground font-semibold block mb-1">Metode</label>
                    <Select value={payMethod} onValueChange={v => setPayMethod(v)}>
                      <SelectTrigger className="w-28"><SelectValue placeholder="Pilih" /></SelectTrigger>
                      <SelectContent>
                      <SelectItem value="Kas">Kas</SelectItem>
                        <SelectItem value="Bank">Bank</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <Button size="sm" onClick={() => doPay(bill)}>Simpan Pembayaran</Button>
                  <Button size="sm" variant="outline" onClick={() => setPayFor(null)}>Batal</Button>
                </div>
              )}
            </div>
          )
        })}
      </Card>

      <Card title="Jurnal hutang pembelian">
        <div className="flex items-center gap-2 mb-2">
          <Icon as={BookOpen} size="sm" />
          <span className="text-[12.5px] text-muted-foreground">Entri jurnal dari tagihan & pembayaran pemasok (akun 2100 Hutang Usaha, 1300 Persediaan, 2210 PPN Masukan, 1100 Kas, 1110 Bank).</span>
        </div>
        {journal.filter(j => j.source === 'purchase').length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada entri jurnal pembelian.</p>}
        {journal.filter(j => j.source === 'purchase').map(j => (
          <div key={j.id} className="py-2 border-b border-line last:border-0 text-[12.5px]">
            <div className="flex gap-2 flex-wrap"><b>{j.date}</b><span>{j.memo}</span></div>
            {(j.lines || []).map((l, i) => (
              <div key={i} className="flex gap-2 ml-1 text-muted-foreground">
                <span className="w-12 font-mono">{l.account}</span>
                <span className="flex-1">{l.accountName}</span>
                <span className="w-24 text-right">{l.debit ? `D ${rp(l.debit)}` : ''}</span>
                <span className="w-24 text-right">{l.credit ? `K ${rp(l.credit)}` : ''}</span>
              </div>
            ))}
          </div>
        ))}
      </Card>
    </div>
  )
}
