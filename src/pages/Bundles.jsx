import { useState } from 'react'
import { loadDB, saveDB, rp, uid } from '../lib/store.js'
import { logAction } from '../lib/audit.js'
import { applyStockChanges, getStockMoves } from '../lib/stock.js'
import { bundleComponentCost, syncBundleBom, getActiveBomForProduct } from '../lib/production.js'
import { Card } from './Dashboard.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { Gift, PackagePlus, X } from 'lucide-react'
import { toast } from '../components/ui/use-toast.jsx'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import { tanpaStok } from '../lib/variants.js'
import { Input as ShadInput } from '@/components/ui/input.jsx'

export default function Bundles() {
  const [db, setDb] = useState(loadDB())
  const [form, setForm] = useState({name:'', price:''})
  const [items, setItems] = useState([]) // {productId, qty}
  const [stock, setStock] = useState(10)
  const add = () => {
    if (!form.name || !items.length) return
    const makeQty = +stock || 0
    // Blokir bila komponen tidak cukup (2026-11-29, N3): dulu produksi
    // tetap jalan dan stok komponen jadi minus tanpa jejak. Cek lawan DB
    // segar — state halaman bisa basi.
    const freshDb = loadDB()
    const lacking = items.filter(i => {
      const p = freshDb.products.find(x => x.id === i.productId)
      return !p || (!tanpaStok(p) && (Number(p.stock) || 0) < (Number(i.qty) || 0) * makeQty)
    })
    if (lacking.length) {
      toast({
        title: 'Stok komponen tidak cukup — produksi dibatalkan',
        description: lacking.map(i => {
          const p = freshDb.products.find(x => x.id === i.productId)
          return `${p?.name || i.productId} (butuh ${(Number(i.qty) || 0) * makeQty}, tersisa ${Number(p?.stock) || 0})`
        }).join('; '),
        variant: 'destructive',
      })
      return
    }
    const b = { id:uid('b'), name:form.name, price:+form.price||0, items, stock:makeQty }
    // Produksi: komponen keluar dari stok lewat applyStockChanges (DB segar)
    // supaya tercatat di Log Barang (move tipe 'production' + jejak audit,
    // dengan oldStock/newStock). Move + audit ditulis applyStockChanges
    // lewat setStore (DB segar) — gabungkan move terbaru supaya saveDB
    // berikut tidak menimpa dengan snapshot basi.
    const dbAfterStock = applyStockChanges(freshDb, items.map(i => ({
      productId: i.productId, qty: -((Number(i.qty) || 0) * makeQty),
      type: 'production', ref: b.id,
      note: `Produksi paket "${b.name}" (${makeQty} unit)`,
      auditEntity: 'bundle', auditEntityId: b.id,
    })))
    const db2 = { ...dbAfterStock, bundles: [...(dbAfterStock.bundles || []), b], tk_stock_moves: getStockMoves() }
    saveDB(db2); setDb(db2)
    // Jejak audit (2026-11-29): paket dibuat. Per-komponen sudah dicatat
    // applyStockChanges di atas (aksi 'produksi', stok lama → baru) — tidak
    // ditulis manual lagi supaya tidak dobel.
    logAction({
      action: 'buat', entity: 'bundle', entityId: b.id,
      detail: `Paket "${b.name}" diproduksi · ${b.stock} unit · harga ${rp(b.price)} · ${items.map(i => `${i.qty}× ${db.products.find(p => p.id === i.productId)?.name || i.productId}`).join(' + ')}`,
      before: null,
      after: { name: b.name, harga: b.price, stokPaket: b.stock, item: items.map(i => `${i.qty}× ${db.products.find(p => p.id === i.productId)?.name || i.productId}`) },
    })
    // setiap paket punya BoM-nya di tk_boms (dipakai halaman Manufaktur)
    syncBundleBom(b)
    setForm({name:'', price:''}); setItems([]); setStock(10)
  }
  // Biaya paket dari harga beli komponen (AVCO riwayat pembelian).
  const draftCost = bundleComponentCost(db, { items })
  const insufficient = items.filter(i => {
    const p = db.products.find(x=>x.id===i.productId)
    return p && !tanpaStok(p) && p.stock < i.qty*stock
  })
  return (
    <div className="p-4 md:p-7 max-w-6xl mx-auto">
      <div className="flex items-center gap-2.5 mb-4">
        <Icon as={Gift} size="lg" className="text-hero" />
        <h1 className="font-disp text-lg md:text-xl font-semibold">Produksi & Paket</h1>
      </div>
      <Card title="Buat paket / produksi (komponen otomatis keluar dari stok)">
        <div className="form-grid mb-3">
          <Input label="Nama paket" value={form.name} onChange={e => setForm({...form, name: e.target.value})}/>
          <Input label="Harga jual" value={form.price} onChange={e => setForm({...form, price: e.target.value})} type="number"/>
          <Input label="Jumlah buat" value={stock} onChange={e => setStock(e.target.value)} type="number"/>
        </div>
        <div className="form-grid mb-3">
          <Select value="__none__" onValueChange={v => {if((v === '__all__' ? '' : v)) setItems(i=>[...i,{productId:(v === '__all__' ? '' : v), qty:1}])}}>
            <SelectTrigger className="w-48"><SelectValue placeholder="+ Tambah komponen…" /></SelectTrigger>
            <SelectContent>
            <SelectItem value="__all__">+ Tambah komponen…</SelectItem>
              {db.products.map(p=><SelectItem key={p.id} value={p.id}>{p.name} (stok {p.stock})</SelectItem>)}
            </SelectContent>
          </Select>
          {items.map((it,i)=>(
            <span key={i} className="pill bg-card2 text-muted-foreground flex min-w-0 items-center gap-1.5">
              {db.products.find(p=>p.id===it.productId)?.name}
              <ShadInput type="number" min="1" value={it.qty} onChange={e=>setItems(items.map((x,j)=>j===i?{...x,qty:+e.target.value}:x))} className="w-12 shrink-0 bg-transparent text-center" />
              <Button variant="ghost" size="icon" onClick={()=>setItems(items.filter((_,j)=>j!==i))} aria-label="Hapus komponen" className="h-7 w-7 text-coral"><Icon as={X} size="sm" strokeWidth={1.5}/></Button>
            </span>
          ))}
        </div>
        <Button size="sm" onClick={add} disabled={insufficient.length > 0} className="gap-1.5"><Icon as={PackagePlus} size="sm" strokeWidth={1.5}/> Produksi</Button>
        {items.length > 0 && (
          <p className="text-[12px] text-muted-foreground mt-2">
            Biaya komponen/paket: <b className="text-foreground">{draftCost.allKnown ? rp(draftCost.total) : `${rp(draftCost.total)} (sebagian komponen belum pernah dibeli, jadi harga beli belum diketahui)`}</b>
            {form.price ? <> · margin: <b className={+form.price - draftCost.total >= 0 ? 'text-lime' : 'text-coral'}>{rp(+form.price - draftCost.total)}</b></> : null}
          </p>
        )}
        {insufficient.length > 0 && (
          <p className="text-[12px] text-coral mt-1">Stok kurang untuk: {insufficient.map(i=>db.products.find(p=>p.id===i.productId)?.name).join(', ')}. Produksi diblokir sampai stok komponen cukup.</p>
        )}
      </Card>
      <Card title="Paket aktif (muncul di Kasir)">
        {!db.bundles.length && <p className="text-muted-foreground text-[13px]">Belum ada paket.</p>}
        <div className="grid md:grid-cols-3 gap-3">
          {db.bundles.map(b=>{
            const cost = bundleComponentCost(db, b)
            const bom = getActiveBomForProduct(`bundle:${b.id}`)
            return (
            <div key={b.id} className="card2 p-4">
              <div className="mb-1 text-muted-foreground"><Icon as={Gift} size="md" /></div>
              <b className="text-[13px]">{b.name}</b>
              <div className="text-hero font-semibold text-[13px]">{rp(b.price)}</div>
              <div className="text-[11px] text-muted-foreground mt-1">{b.items.map(i=>`${i.qty}× ${db.products.find(p=>p.id===i.productId)?.name}`).join(' + ')}</div>
              <div className="text-[11px] text-muted-foreground">stok {b.stock}</div>
              <div className="text-[11px] text-muted-foreground mt-1">
                Biaya komponen: <b className="text-foreground">{cost.allKnown ? rp(cost.total) : `${rp(cost.total)} (sebagian harga beli belum diketahui)`}</b>
                {' '}· margin <b className={b.price - cost.total >= 0 ? 'text-lime' : 'text-coral'}>{rp(b.price - cost.total)}</b>
              </div>
              <div className="text-[11px] text-muted-foreground mt-0.5">BoM: {bom ? `v${bom.version} (lihat di Manufaktur)` : '—'}</div>
            </div>
            )
          })}
        </div>
      </Card>
    </div>
  )
}
