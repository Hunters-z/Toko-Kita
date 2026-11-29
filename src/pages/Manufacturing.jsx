import { useState } from 'react'
import { loadDB, rp } from '../lib/store.js'
import { Card } from './Dashboard.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs.jsx'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table.jsx'
import {
  Factory, ClipboardList, Hammer, Building2, Calculator, Plus, X,
  Play, Check, Ban, Truck,
} from 'lucide-react'
import {
  getBoms, getMos, getWorkCenters, getWorkOrdersForMo, getProductionJournal,
  getStockMoves, createBom, reviseBom, createMo, confirmMo, startMo,
  completeMo, cancelMo, createWorkCenter, deleteWorkCenter, createWorkOrder,
  setWorkOrderStatus, deleteWorkOrder, bomCostPerUnit, componentUnitCost,
  availableStock, moShortages, computeMoCost, workOrderCost, productName,
  productPrice, getActiveBomForProduct, getAvco,
} from '../lib/production.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import { Input as ShadInput } from '@/components/ui/input.jsx'

const today = () => new Date().toISOString().slice(0, 10)
const fmtDate = d => (d ? new Date(d).toLocaleDateString('id-ID') : '—')
const statusVariant = s =>
  ({ Draft: 'secondary', Dikonfirmasi: 'default', Berjalan: 'default', Selesai: 'success', Dibatalkan: 'destructive',
     Menunggu: 'secondary' }[s] || 'secondary')

export default function Manufacturing() {
  const [db, setDb] = useState(loadDB())
  const [boms, setBoms] = useState(getBoms())
  const [mos, setMos] = useState(getMos())
  const [wcs, setWcs] = useState(getWorkCenters())
  const [journal, setJournal] = useState(getProductionJournal())
  const [moves, setMoves] = useState(getStockMoves())

  // --- form BoM ---
  const [bomProduct, setBomProduct] = useState('')
  const [bomLines, setBomLines] = useState([]) // {productId, qty}
  const [editBomId, setEditBomId] = useState(null)
  // --- form MO ---
  const [moBom, setMoBom] = useState('')
  const [moQty, setMoQty] = useState(10)
  const [moStart, setMoStart] = useState(today())
  const [moEnd, setMoEnd] = useState(today())
  const [moOverhead, setMoOverhead] = useState(0)
  const [moError, setMoError] = useState('')
  const [finishQty, setFinishQty] = useState({})
  // --- form WO ---
  const [woMo, setWoMo] = useState('')
  const [woForm, setWoForm] = useState({ name: '', workCenterId: '', assignee: '', hoursPlanned: '', hourlyRate: '', subcontract: false, supplierId: '', subcontractCost: '' })
  const [woHours, setWoHours] = useState({})
  // --- form WC ---
  const [wcForm, setWcForm] = useState({ name: '', capacity: 1, hourlyRate: '', notes: '' })
  // --- costing ---
  const [costMo, setCostMo] = useState('')

  const reload = () => {
    setDb(loadDB()); setBoms(getBoms()); setMos(getMos())
    setWcs(getWorkCenters()); setJournal(getProductionJournal()); setMoves(getStockMoves())
  }

  const saveBom = () => {
    if (!bomProduct || !bomLines.length) return
    if (editBomId) reviseBom(editBomId, bomLines)
    else createBom({ productId: bomProduct, lines: bomLines })
    setBomProduct(''); setBomLines([]); setEditBomId(null); reload()
  }
  const startEditBom = b => {
    setEditBomId(b.id); setBomProduct(b.productId)
    setBomLines(b.lines.map(l => ({ productId: l.productId, qty: l.qty })))
    window.scrollTo({ top: 0 })
  }
  const bomUnitCost = b => bomCostPerUnit(db, b)

  const saveMo = () => {
    setMoError('')
    if (!moBom || +moQty <= 0) { setMoError('Pilih BoM dan isi jumlah rencana lebih dari 0.'); return }
    try {
      createMo({ bomId: moBom, qtyPlanned: +moQty, dateStart: moStart, dateEnd: moEnd, overhead: +moOverhead || 0 })
    } catch (e) { setMoError(e.message); return }
    setMoQty(10); setMoOverhead(0); reload()
  }
  const doMo = (fn, id, arg) => {
    const r = fn(id, arg)
    if (!r.ok) setMoError(r.error || 'Gagal memproses MO')
    else setMoError('')
    reload()
  }
  const saveWo = () => {
    if (!woMo || !woForm.name) return
    createWorkOrder({ moId: woMo, ...woForm })
    setWoForm({ name: '', workCenterId: '', assignee: '', hoursPlanned: '', hourlyRate: '', subcontract: false, supplierId: '', subcontractCost: '' })
    reload()
  }
  const saveWc = () => {
    if (!wcForm.name) return
    createWorkCenter(wcForm)
    setWcForm({ name: '', capacity: 1, hourlyRate: '', notes: '' }); reload()
  }

  const activeBoms = boms.filter(b => b.active && !b.productId.startsWith('bundle:'))
  const selectedCostMo = mos.find(m => m.id === costMo) || mos.find(m => m.status === 'Selesai') || mos[0]
  const cost = selectedCostMo ? computeMoCost(selectedCostMo) : null
  const woList = woMo ? getWorkOrdersForMo(woMo) : []

  return (
    <div className="p-4 md:p-7 max-w-6xl mx-auto">
      <div className="flex items-center gap-2.5 mb-4">
        <Icon as={Factory} size="lg" className="text-hero" />
        <h1 className="font-disp text-lg md:text-xl font-extrabold">Manufaktur</h1>
      </div>

      <Tabs defaultValue="bom">
        <TabsList className="flex flex-wrap h-auto mb-4">
          <TabsTrigger value="bom">Bill of Materials</TabsTrigger>
          <TabsTrigger value="mo">Manufacturing Order</TabsTrigger>
          <TabsTrigger value="wo">Work Order</TabsTrigger>
          <TabsTrigger value="wc">Work Center</TabsTrigger>
          <TabsTrigger value="costing">Costing & Jurnal</TabsTrigger>
        </TabsList>

        {/* ================= BoM ================= */}
        <TabsContent value="bom">
          <Card title={editBomId ? 'Buat versi baru BoM (versi lama tetap tersimpan)' : 'Buat Bill of Materials'}>
            <div className="flex flex-wrap gap-2.5 items-end mb-3">
              <div>
                <label className="text-[11px] text-muted-foreground font-semibold block mb-1">Produk jadi</label>
                <Select value={(bomProduct) || '__all__'} onValueChange={v => setBomProduct((v === '__all__' ? '' : v))}>
                  <SelectTrigger className="w-52"><SelectValue placeholder="— Pilih produk —" /></SelectTrigger>
                  <SelectContent>
                  <SelectItem value="__all__">— Pilih produk —</SelectItem>
                    {db.products.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <Select value="__none__" onValueChange={v => { if ((v === '__all__' ? '' : v)) setBomLines(l => [...l, { productId: (v === '__all__' ? '' : v), qty: 1 }]) }}>
                <SelectTrigger className="w-48"><SelectValue placeholder="+ Tambah komponen…" /></SelectTrigger>
                <SelectContent>
                <SelectItem value="__all__">+ Tambah komponen…</SelectItem>
                  {db.products.filter(p => p.id !== bomProduct).map(p => {
                    const a = getAvco(db, p.id)
                    return <SelectItem key={p.id} value={p.id}>{p.name} (stok {p.stock}{a.hasCost ? ` · ${rp(a.avco)}` : ' · harga beli belum ada'})</SelectItem>
                  })}
                </SelectContent>
              </Select>
              <Button size="sm" onClick={saveBom} disabled={!bomProduct || !bomLines.length} className="gap-1.5">
                <Icon as={Plus} size="sm" strokeWidth={1.5} /> {editBomId ? 'Simpan sebagai versi baru' : 'Simpan BoM'}
              </Button>
              {editBomId && <Button size="sm" variant="secondary" onClick={() => { setEditBomId(null); setBomProduct(''); setBomLines([]) }}>Batal ubah</Button>}
            </div>
            <div className="flex flex-wrap gap-2 mb-2">
              {bomLines.map((l, i) => {
                const c = componentUnitCost(db, l.productId)
                const sub = getActiveBomForProduct(l.productId)
                return (
                  <span key={i} className="pill bg-card2 text-muted-foreground flex items-center gap-1.5">
                    {productName(db, l.productId)}{sub ? ' (sub-BoM)' : ''}
                    <ShadInput type="number" min="1" value={l.qty} onChange={e => setBomLines(bomLines.map((x, j) => j === i ? { ...x, qty: +e.target.value } : x))} className="w-12 bg-transparent text-center outline-none" />
                    <span className="text-muted-foreground">× {c.hasCost ? rp(c.cost) : '—'}</span>
                    <Button variant="ghost" size="icon" onClick={() => setBomLines(bomLines.filter((_, j) => j !== i))} aria-label="Hapus komponen" className="h-7 w-7 text-coral"><Icon as={X} size="sm" strokeWidth={1.5} /></Button>
                  </span>
                )
              })}
            </div>
            {bomLines.length > 0 && (
              <p className="text-[12px] text-muted-foreground">
                Perkiraan biaya bahan per unit: <b className="text-foreground">{rp(bomLines.reduce((s, l) => s + (+l.qty || 0) * componentUnitCost(db, l.productId).cost, 0))}</b>
                {' '}· harga komponen memakai AVCO dari riwayat pembelian (komponen yang punya BoM sendiri dihitung dari sub-BoM-nya).
              </p>
            )}
          </Card>

          <Card title="Daftar BoM">
            {!boms.length && <p className="text-muted-foreground text-[13px]">Belum ada BoM. Buat BoM dulu, atau buat paket di halaman Produksi & Paket (paket otomatis punya BoM).</p>}
            <div className="space-y-3">
              {boms.slice().reverse().map(b => (
                <div key={b.id} className="card2 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="text-[13.5px]">{b.name}</b>
                    <Badge variant={b.active ? 'success' : 'secondary'}>v{b.version}{b.active ? ' · aktif' : ''}</Badge>
                    {b.productId.startsWith('bundle:') && <Badge variant="secondary">BoM paket</Badge>}
                    <span className="ml-auto text-[13px]">Biaya bahan/unit: <b className="text-hero">{rp(bomUnitCost(b))}</b></span>
                    {!b.productId.startsWith('bundle:') && (
                      <Button size="sm" variant="outline" onClick={() => startEditBom(b)}>Ubah (versi baru)</Button>
                    )}
                  </div>
                  <div className="text-[12px] text-muted-foreground mt-1.5">
                    {b.lines.map(l => `${l.qty}× ${productName(db, l.productId)} (${rp(componentUnitCost(db, l.productId).cost)})`).join(' + ') || 'Tanpa komponen'}
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-1">Harga jual produk: {rp(productPrice(db, b.productId))} · dibuat {fmtDate(b.createdAt)}</div>
                </div>
              ))}
            </div>
          </Card>
        </TabsContent>

        {/* ================= MO ================= */}
        <TabsContent value="mo">
          {moError && <p className="text-coral text-[13px] mb-3">{moError}</p>}
          <Card title="Buat Manufacturing Order dari BoM">
            <div className="flex flex-wrap gap-2.5 items-end mb-3">
              <div>
                <label className="text-[11px] text-muted-foreground font-semibold block mb-1">BoM (produk jadi)</label>
                <Select value={(moBom) || '__all__'} onValueChange={v => setMoBom((v === '__all__' ? '' : v))}>
                  <SelectTrigger className="w-56"><SelectValue placeholder="— Pilih BoM aktif —" /></SelectTrigger>
                  <SelectContent>
                  <SelectItem value="__all__">— Pilih BoM aktif —</SelectItem>
                    {activeBoms.map(b => <SelectItem key={b.id} value={b.id}>{b.name} v{b.version} · {rp(bomUnitCost(b))}/unit</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <Input label="Jumlah rencana" type="number" min="1" value={moQty} onChange={e => setMoQty(e.target.value)} />
              <Input label="Mulai" type="date" value={moStart} onChange={e => setMoStart(e.target.value)} />
              <Input label="Selesai" type="date" value={moEnd} onChange={e => setMoEnd(e.target.value)} />
              <Input label="Overhead (Rp)" type="number" value={moOverhead} onChange={e => setMoOverhead(e.target.value)} />
              <Button size="sm" onClick={saveMo} disabled={!moBom} className="gap-1.5"><Icon as={ClipboardList} size="sm" strokeWidth={1.5} /> Buat MO</Button>
            </div>
            <p className="text-[12px] text-muted-foreground">Alur: Draft → Dikonfirmasi (komponen dicadangkan, stok belum berkurang) → Berjalan (komponen keluar stok) → Selesai (produk jadi masuk stok).</p>
          </Card>

          <Card title="Daftar Manufacturing Order">
            {!mos.length && <p className="text-muted-foreground text-[13px]">Belum ada MO.</p>}
            <div className="space-y-3">
              {mos.slice().reverse().map(mo => {
                const shortages = moShortages(db, mo)
                const compCost = mo.components.reduce((s, c) => s + c.qtyNeeded * c.unitCost, 0)
                return (
                  <div key={mo.id} className="card2 p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <b className="text-[13.5px]">{mo.code} — {mo.productName}</b>
                      <Badge variant={statusVariant(mo.status)}>{mo.status}</Badge>
                      <span className="text-[12px] text-muted-foreground">{fmtDate(mo.dateStart)} → {fmtDate(mo.dateEnd)} · rencana {mo.qtyPlanned} unit{mo.qtyProduced ? ` · hasil ${mo.qtyProduced} unit` : ''}</span>
                      <span className="ml-auto text-[12.5px]">Biaya komponen: <b>{rp(compCost)}</b></span>
                    </div>
                    <div className="text-[12px] text-muted-foreground mt-2">
                      {mo.components.map(c => {
                        const avail = availableStock(db, c.productId, mo.id)
                        const short = mo.status !== 'Selesai' && mo.status !== 'Dibatalkan' && avail < c.qtyNeeded - c.qtyConsumed
                        return (
                          <span key={c.productId} className={`pill mr-1.5 mb-1.5 ${short ? 'bg-red-50 text-red-700' : 'bg-card2'}`}>
                            {productName(db, c.productId)}: butuh {c.qtyNeeded}{c.qtyConsumed ? ` · terpakai ${c.qtyConsumed}` : ''} · tersedia {avail} · {rp(c.unitCost)}/unit
                          </span>
                        )
                      })}
                    </div>
                    {shortages.length > 0 && mo.status !== 'Selesai' && mo.status !== 'Dibatalkan' && (
                      <p className="text-[12px] text-coral mt-1">Stok tidak cukup untuk: {shortages.map(s => `${productName(db, s.productId)} (kurang ${s.qtyNeeded - s.available})`).join(', ')}</p>
                    )}
                    <div className="flex flex-wrap gap-2 mt-3">
                      {mo.status === 'Draft' && <Button size="sm" onClick={() => doMo(confirmMo, mo.id)}>Konfirmasi (cadangkan komponen)</Button>}
                      {mo.status === 'Dikonfirmasi' && <Button size="sm" onClick={() => doMo(startMo, mo.id)} className="gap-1.5"><Icon as={Play} size="sm" strokeWidth={1.5} /> Mulai produksi (komponen keluar)</Button>}
                      {mo.status === 'Berjalan' && (
                        <>
                          <ShadInput className="w-28" type="number" min="1" placeholder="Hasil (unit)" value={finishQty[mo.id] ?? mo.qtyPlanned} onChange={e => setFinishQty({ ...finishQty, [mo.id]: e.target.value })} />
                          <Button size="sm" onClick={() => doMo(completeMo, mo.id, +(finishQty[mo.id] ?? mo.qtyPlanned))} className="gap-1.5"><Icon as={Check} size="sm" strokeWidth={1.5} /> Selesaikan (produk jadi masuk stok)</Button>
                        </>
                      )}
                      {(mo.status === 'Draft' || mo.status === 'Dikonfirmasi' || mo.status === 'Berjalan') && (
                        <Button size="sm" variant="outline" onClick={() => doMo(cancelMo, mo.id)} className="gap-1.5"><Icon as={Ban} size="sm" strokeWidth={1.5} /> Batalkan</Button>
                      )}
                      {mo.status === 'Selesai' && mo.unitCost != null && (
                        <span className="text-[12.5px] text-muted-foreground">HPP/unit: <b className="text-foreground">{rp(mo.unitCost)}</b> · total biaya {rp(mo.totalCost || 0)}</span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </Card>
        </TabsContent>

        {/* ================= Work Order ================= */}
        <TabsContent value="wo">
          <Card title="Work Order — tahapan kerja per MO">
            <div className="flex flex-wrap gap-2.5 items-end mb-3">
              <div>
                <label className="text-[11px] text-muted-foreground font-semibold block mb-1">Manufacturing Order</label>
                <Select value={(woMo) || '__all__'} onValueChange={v => setWoMo((v === '__all__' ? '' : v))}>
                  <SelectTrigger className="w-56"><SelectValue placeholder="— Pilih MO —" /></SelectTrigger>
                  <SelectContent>
                  <SelectItem value="__all__">— Pilih MO —</SelectItem>
                    {mos.filter(m => m.status !== 'Dibatalkan').map(m => <SelectItem key={m.id} value={m.id}>{m.code} — {m.productName} ({m.status})</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {woMo && (
              <>
                <div className="flex flex-wrap gap-2.5 items-end mb-3">
                  <Input label="Nama tahap (mis. potong)" value={woForm.name} onChange={e => setWoForm({ ...woForm, name: e.target.value })} />
                  <div>
                    <label className="text-[11px] text-muted-foreground font-semibold block mb-1">Work center</label>
                    <Select value={(woForm.workCenterId) || '__all__'} onValueChange={v => setWoForm({ ...woForm, workCenterId: (v === '__all__' ? '' : v), hourlyRate: wcs.find(w => w.id === (v === '__all__' ? '' : v))?.hourlyRate ?? '' })}>
                      <SelectTrigger className="w-44"><SelectValue placeholder="— Pilih —" /></SelectTrigger>
                      <SelectContent>
                      <SelectItem value="__all__">— Pilih —</SelectItem>
                        {wcs.map(w => <SelectItem key={w.id} value={w.id}>{w.name} ({rp(w.hourlyRate)}/jam)</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <label className="text-[11px] text-muted-foreground font-semibold block mb-1">Penanggung jawab</label>
                    <Select value={(woForm.assignee) || '__all__'} onValueChange={v => setWoForm({ ...woForm, assignee: (v === '__all__' ? '' : v) })}>
                      <SelectTrigger className="w-40"><SelectValue placeholder="— Pilih pegawai —" /></SelectTrigger>
                      <SelectContent>
                      <SelectItem value="__all__">— Pilih pegawai —</SelectItem>
                        {db.employees.map(p => <SelectItem key={p.id} value={p.name}>{p.name} ({p.role})</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <Input label="Jam rencana" type="number" value={woForm.hoursPlanned} onChange={e => setWoForm({ ...woForm, hoursPlanned: e.target.value })} />
                  <Input label="Tarif/jam (Rp)" type="number" value={woForm.hourlyRate} onChange={e => setWoForm({ ...woForm, hourlyRate: e.target.value })} />
                  <label className="flex items-center gap-1.5 text-[12.5px] pb-2">
                    <input type="checkbox" checked={woForm.subcontract} onChange={e => setWoForm({ ...woForm, subcontract: e.target.checked })} /> Subkontrak ke pemasok
                  </label>
                  {woForm.subcontract && (
                    <>
                      <div>
                        <label className="text-[11px] text-muted-foreground font-semibold block mb-1">Pemasok subkontrak</label>
                        <Select value={(woForm.supplierId) || '__all__'} onValueChange={v => setWoForm({ ...woForm, supplierId: (v === '__all__' ? '' : v) })}>
                          <SelectTrigger className="w-44"><SelectValue placeholder="— Pilih pemasok —" /></SelectTrigger>
                          <SelectContent>
                          <SelectItem value="__all__">— Pilih pemasok —</SelectItem>
                            {db.suppliers.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                      <Input label="Biaya subkontrak (Rp)" type="number" value={woForm.subcontractCost} onChange={e => setWoForm({ ...woForm, subcontractCost: e.target.value })} />
                    </>
                  )}
                  <Button size="sm" onClick={saveWo} disabled={!woForm.name} className="gap-1.5"><Icon as={Hammer} size="sm" strokeWidth={1.5} /> Tambah tahap</Button>
                </div>
                {!woList.length && <p className="text-muted-foreground text-[13px]">Belum ada tahapan untuk MO ini. Contoh urutan: potong → rakit → kemas.</p>}
                <Table>
                  <TableHeader><TableRow>
                    <TableHead>Urutan</TableHead><TableHead>Tahap</TableHead><TableHead>Work Center</TableHead>
                    <TableHead>PJ</TableHead><TableHead>Jam</TableHead><TableHead>Biaya</TableHead><TableHead>Status</TableHead><TableHead></TableHead>
                  </TableRow></TableHeader>
                  <TableBody>
                    {woList.map(wo => {
                      const wc = wcs.find(w => w.id === wo.workCenterId)
                      const supplier = db.suppliers.find(s => s.id === wo.supplierId)
                      return (
                        <TableRow key={wo.id}>
                          <TableCell>{wo.sequence}</TableCell>
                          <TableCell><b>{wo.name}</b>{wo.subcontract && <div className="text-[11px] text-muted-foreground flex items-center gap-1"><Icon as={Truck} size="sm" /> Subkontrak: {supplier?.name || '—'}</div>}</TableCell>
                          <TableCell>{wc?.name || '—'}</TableCell>
                          <TableCell>{wo.assignee || '—'}</TableCell>
                          <TableCell>rencana {wo.hoursPlanned}j{wo.hoursActual ? ` · aktual ${wo.hoursActual}j` : ''}</TableCell>
                          <TableCell>{rp(workOrderCost(wo))}{wo.subcontract ? ' (subkontrak)' : ` (${rp(wo.hourlyRate)}/jam)`}</TableCell>
                          <TableCell><Badge variant={statusVariant(wo.status)}>{wo.status}</Badge></TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1.5 items-center">
                              {wo.status === 'Menunggu' && <Button size="sm" variant="outline" onClick={() => { setWorkOrderStatus(wo.id, 'Berjalan'); reload() }}>Mulai</Button>}
                              {wo.status === 'Berjalan' && (
                                <>
                                  <ShadInput className="w-20" type="number" min="0" step="0.5" placeholder="Jam aktual" value={woHours[wo.id] ?? wo.hoursPlanned} onChange={e => setWoHours({ ...woHours, [wo.id]: e.target.value })} />
                                  <Button size="sm" onClick={() => { setWorkOrderStatus(wo.id, 'Selesai', +(woHours[wo.id] ?? wo.hoursPlanned)); reload() }}>Selesai</Button>
                                </>
                              )}
                              {wo.status !== 'Selesai' && wo.status !== 'Dibatalkan' && (
                                <Button size="sm" variant="ghost" onClick={() => { setWorkOrderStatus(wo.id, 'Dibatalkan'); reload() }}>Batal</Button>
                              )}
                              <Button variant="ghost" size="icon" onClick={() => { deleteWorkOrder(wo.id); reload() }} aria-label="Hapus tahap" className="h-7 w-7 text-coral px-1"><Icon as={X} size="sm" strokeWidth={1.5} /></Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
                <p className="text-[12px] text-muted-foreground mt-2">Subkontrak: barang yang dikirim ke pemasok dicatat sebagai penitipan (keluar lalu masuk kembali), bukan penjualan. Jejaknya ada di tab Costing & Jurnal.</p>
              </>
            )}
          </Card>
        </TabsContent>

        {/* ================= Work Center ================= */}
        <TabsContent value="wc">
          <Card title="Work Center">
            <form onSubmit={e => { e.preventDefault(); saveWc() }} className="flex flex-wrap gap-2.5 items-end">
              <Input label="Nama (mis. Meja Potong)" value={wcForm.name} onChange={e => setWcForm({ ...wcForm, name: e.target.value })} required />
              <Input label="Kapasitas (mesin/orang)" type="number" min="1" value={wcForm.capacity} onChange={e => setWcForm({ ...wcForm, capacity: e.target.value })} />
              <Input label="Tarif/jam (Rp)" type="number" value={wcForm.hourlyRate} onChange={e => setWcForm({ ...wcForm, hourlyRate: e.target.value })} />
              <Input label="Catatan" value={wcForm.notes} onChange={e => setWcForm({ ...wcForm, notes: e.target.value })} />
              <Button size="sm" type="submit" className="gap-1.5"><Icon as={Building2} size="sm" strokeWidth={1.5} /> Tambah work center</Button>
            </form>
          </Card>
          <Card title="Daftar work center">
            {!wcs.length && <p className="text-muted-foreground text-[13px]">Belum ada work center.</p>}
            <div className="grid md:grid-cols-3 gap-3">
              {wcs.map(w => (
                <div key={w.id} className="card2 p-4">
                  <b className="text-[13.5px]">{w.name}</b>
                  <div className="text-[12px] text-muted-foreground mt-1">Kapasitas: {w.capacity} · Tarif: {rp(w.hourlyRate)}/jam</div>
                  {w.notes && <div className="text-[12px] text-muted-foreground mt-0.5">{w.notes}</div>}
                  <Button size="sm" variant="ghost" className="mt-2 text-coral" onClick={() => { deleteWorkCenter(w.id); reload() }}>Hapus</Button>
                </div>
              ))}
            </div>
          </Card>
        </TabsContent>

        {/* ================= Costing & Jurnal ================= */}
        <TabsContent value="costing">
          <Card title="Costing produksi per MO">
            <div className="flex flex-wrap gap-2.5 items-end mb-3">
              <div>
                <label className="text-[11px] text-muted-foreground font-semibold block mb-1">Manufacturing Order</label>
                <Select value={selectedCostMo?.id || ''} onValueChange={v => setCostMo(v)}>
                  <SelectTrigger className="w-64"><SelectValue placeholder="Pilih" /></SelectTrigger>
                  <SelectContent>
                  {mos.map(m => <SelectItem key={m.id} value={m.id}>{m.code} — {m.productName} ({m.status})</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {!selectedCostMo && <p className="text-muted-foreground text-[13px]">Belum ada MO.</p>}
            {selectedCostMo && cost && (
              <div className="space-y-2 text-[13px]">
                <div className="flex justify-between"><span>Biaya komponen (AVCO{selectedCostMo.components.some(c => !c.hasCost) ? ' — sebagian komponen belum pernah dibeli' : ''})</span><b>{rp(cost.componentCost)}</b></div>
                <div className="flex justify-between"><span>Biaya operasi (work order: tarif/jam × jam aktual + subkontrak)</span><b>{rp(cost.operationCost)}</b></div>
                <div className="flex justify-between"><span>Overhead</span><b>{rp(cost.overhead)}</b></div>
                <div className="flex justify-between border-t border-line pt-2"><span>Total biaya produksi ({selectedCostMo.qtyProduced || selectedCostMo.qtyPlanned} unit)</span><b>{rp(cost.total)}</b></div>
                <div className="flex justify-between"><span>HPP per unit</span><b className="text-hero">{rp(cost.unitCost)}</b></div>
                <div className="flex justify-between"><span>Harga jual per unit</span><b>{rp(cost.sellPrice)}</b></div>
                <div className="flex justify-between"><span>Selisih (harga jual − HPP) per unit</span>
                  <b className={cost.marginPerUnit >= 0 ? 'text-lime' : 'text-coral'}>{rp(cost.marginPerUnit)}</b></div>
                {cost.workOrders.length > 0 && (
                  <div className="pt-2">
                    <b className="text-[12.5px]">Rincian work order</b>
                    {cost.workOrders.map(w => (
                      <div key={w.id} className="flex justify-between text-[12.5px] text-muted-foreground">
                        <span>{w.name} ({w.status}{w.subcontract ? ' · subkontrak' : ''})</span><span>{rp(workOrderCost(w))}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Card>

          <Card title="Jurnal produksi (akun 1300 Persediaan · 5100 HPP · 5200 Beban Operasional)">
            {!journal.length && <p className="text-muted-foreground text-[13px]">Belum ada jurnal produksi. Jurnal dibuat otomatis saat MO dimulai, selesai, atau dibatalkan setelah berjalan.</p>}
            <div className="space-y-3">
              {journal.slice().reverse().map(j => (
                <div key={j.id} className="card2 p-4">
                  <div className="flex flex-wrap gap-2 text-[12.5px]"><b>{j.memo}</b><span className="text-muted-foreground ml-auto">{fmtDate(j.date)} · ref {j.ref}</span></div>
                  <Table>
                    <TableHeader><TableRow><TableHead>Akun</TableHead><TableHead>Debit</TableHead><TableHead>Kredit</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {j.lines.map((l, i) => (
                        <TableRow key={i}>
                          <TableCell>{l.account} — {l.accountName}</TableCell>
                          <TableCell>{l.debit ? rp(l.debit) : '—'}</TableCell>
                          <TableCell>{l.credit ? rp(l.credit) : '—'}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ))}
            </div>
          </Card>

          <Card title="Jejak pergerakan stok produksi">
            {!moves.length && <p className="text-muted-foreground text-[13px]">Belum ada pergerakan stok produksi.</p>}
            {moves.slice().reverse().slice(0, 30).map(m => (
              <div key={m.id} className="flex items-center gap-3 py-2 border-b border-line last:border-0 text-[12.5px]">
                <Badge variant={m.type === 'subcontract' ? 'secondary' : 'default'}>{m.type === 'subcontract' ? 'Penitipan' : 'Produksi'}</Badge>
                <span><b>{productName(db, m.productId)}</b> · {m.qty > 0 ? `+${m.qty}` : m.qty} · {m.note}</span>
                <span className="ml-auto text-muted-foreground">{fmtDate(m.date)} · {m.ref}</span>
              </div>
            ))}
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
