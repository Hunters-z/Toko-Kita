import { useState } from 'react'
import { loadDB, rp } from '../lib/store.js'
import { Card } from './Dashboard.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Tags, Plus, Trophy, History } from 'lucide-react'
import {
  listSupplierPrices, upsertSupplierPrice, cheapestPriceFor,
  priceHistoryFor, isPriceValid,
} from '../lib/purchase.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import { Input } from '@/components/ui/input.jsx'

export default function SupplierPrices() {
  const [db] = useState(loadDB())
  const [prices, setPrices] = useState(listSupplierPrices())
  const [form, setForm] = useState({ supplierId: '', productId: '', price: '', minQty: 1, validUntil: '' })
  const [historyFor, setHistoryFor] = useState(null)
  const [error, setError] = useState('')

  const pname = id => db.products.find(p => p.id === id)?.name || 'Produk'
  const sname = id => db.suppliers.find(s => s.id === id)?.name || 'Umum'

  const save = () => {
    setError('')
    if (!form.supplierId || !form.productId || !form.price) return setError('Pilih pemasok, produk, dan isi harga.')
    upsertSupplierPrice(form)
    setPrices(listSupplierPrices())
    setForm({ supplierId: '', productId: '', price: '', minQty: 1, validUntil: '' })
  }

  // Satu baris per kombinasi pemasok × produk: harga terakhir yang masih berlaku
  const latest = {}
  prices.forEach(r => {
    const key = `${r.supplierId}|${r.productId}`
    if (!latest[key] || (r.createdAt || '') > (latest[key].createdAt || '')) latest[key] = r
  })
  const rows = Object.values(latest).sort((a, b) => pname(a.productId).localeCompare(pname(b.productId)))

  // Produk yang punya harga dari >1 pemasok → bandingkan
  const productIds = [...new Set(rows.map(r => r.productId))]

  return (
    <div className="p-4 md:p-7 max-w-6xl mx-auto">
      <div className="flex items-center gap-2.5 mb-4">
        <Icon as={Tags} size="lg" className="text-hero" />
        <h1 className="font-disp text-lg md:text-xl font-extrabold">Harga Pemasok</h1>
      </div>
      <p className="text-muted-foreground text-[13px] -mt-2 mb-4">Pricelist pemasok per produk. Harga termurah dipakai sebagai saran saat buat PO dan RFQ.</p>

      <Card title="Tambah / perbarui harga pemasok">
        <div className="flex flex-wrap gap-2.5 items-end">
          <div>
            <label className="text-[11px] text-muted-foreground font-semibold block mb-1">Pemasok</label>
            <Select value={(form.supplierId) || '__all__'} onValueChange={v => setForm({ ...form, supplierId: (v === '__all__' ? '' : v) })}>
              <SelectTrigger className="w-48"><SelectValue placeholder="— Pilih pemasok —" /></SelectTrigger>
              <SelectContent>
              <SelectItem value="__all__">— Pilih pemasok —</SelectItem>
                {db.suppliers.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-[11px] text-muted-foreground font-semibold block mb-1">Produk</label>
            <Select value={(form.productId) || '__all__'} onValueChange={v => setForm({ ...form, productId: (v === '__all__' ? '' : v) })}>
              <SelectTrigger className="w-48"><SelectValue placeholder="— Pilih produk —" /></SelectTrigger>
              <SelectContent>
              <SelectItem value="__all__">— Pilih produk —</SelectItem>
                {db.products.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-[11px] text-muted-foreground font-semibold block mb-1">Harga beli (Rp)</label>
            <Input className="w-32" type="number" min="0" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} />
          </div>
          <div>
            <label className="text-[11px] text-muted-foreground font-semibold block mb-1">Min. qty</label>
            <Input className="w-20" type="number" min="1" value={form.minQty} onChange={e => setForm({ ...form, minQty: e.target.value })} />
          </div>
          <div>
            <label className="text-[11px] text-muted-foreground font-semibold block mb-1">Berlaku sampai</label>
            <Input className="w-40" type="date" value={form.validUntil} onChange={e => setForm({ ...form, validUntil: e.target.value })} />
          </div>
          <Button size="sm" onClick={save} className="gap-1.5"><Icon as={Plus} size="sm" /> Simpan Harga</Button>
        </div>
        {error && <p className="text-coral text-[12.5px] mt-2">{error}</p>}
      </Card>

      <Card title="Perbandingan harga antar pemasok">
        {!rows.length && <p className="text-muted-foreground text-[13px]">Belum ada harga pemasok. Isi pricelist di atas.</p>}
        {productIds.map(pid => {
          const cheapest = cheapestPriceFor(pid)
          const rowsFor = rows.filter(r => r.productId === pid).sort((a, b) => a.price - b.price)
          return (
            <div key={pid} className="py-3 border-b border-line last:border-0">
              <div className="flex items-center gap-2 flex-wrap">
                <b className="text-[13.5px]">{pname(pid)}</b>
                <Button size="sm" variant="outline" onClick={() => setHistoryFor(historyFor === pid ? null : pid)} className="gap-1.5 ml-auto">
                  <Icon as={History} size="sm" /> Riwayat harga
                </Button>
              </div>
              {rowsFor.map(r => (
                <div key={r.id} className={`flex items-center gap-2 py-1.5 px-2 rounded-lg text-[13px] ${cheapest?.id === r.id ? 'bg-lime-soft' : ''}`}>
                  {cheapest?.id === r.id && <Icon as={Trophy} size="sm" className="text-lime" />}
                  <span className="flex-1">{sname(r.supplierId)}</span>
                  <span className="text-muted-foreground">min. {r.minQty} pcs</span>
                  <span className="text-muted-foreground">{r.validUntil ? `s.d. ${r.validUntil}` : 'tanpa batas'}</span>
                  {!isPriceValid(r) && <Badge variant="destructive">Kedaluarsa</Badge>}
                  <b>{rp(r.price)}</b>
                </div>
              ))}
              {historyFor === pid && (
                <div className="mt-2 ml-2 p-3 rounded-xl bg-card2 text-[12.5px]">
                  <b>Riwayat harga {pname(pid)}</b>
                  {priceHistoryFor(pid).map(h => (
                    <div key={h.id} className="flex gap-2 py-0.5 text-muted-foreground">
                      <span>{(h.createdAt || '').slice(0, 10)}</span>
                      <span className="flex-1">{sname(h.supplierId)}</span>
                      <span>{rp(h.price)}</span>
                      <span>{h.validUntil ? `s.d. ${h.validUntil}` : ''}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </Card>
    </div>
  )
}
