// Halaman Stock Opname (Vercel) — input stok fisik & koreksi otomatis + scan barcode.
import { useState, useMemo } from 'react'
import { loadDB, saveDB } from '../lib/store.js'
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/card.jsx'
import { Button } from '../components/ui/button.jsx'
import { Icon } from '../components/ui/icon.jsx'
import { ClipboardList, Check, Scale, AlertTriangle, ScanBarcode, X, Smartphone, Layers, Plus, Trash2, Search } from 'lucide-react'
import { toast } from '../components/ui/use-toast.jsx'
import { BarcodeScannerModal } from '../components/BarcodeScannerModal.jsx'
import { recordStockMove, getStockMoves } from '../lib/stock.js'
import { logAction } from '../lib/audit.js'
import { getWarehouses, getLocations, getLots, updateLot } from '../lib/inventory.js'
import { normalizeRacks, rackTotal, racksToText, reconcileRacksToStock, DEFAULT_RACK_NAME } from '../lib/racks.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import { Input } from '@/components/ui/input.jsx'
import { variantsOf, applyVariantDelta } from '../lib/variants.js'
import { productBranchStock, applyBranchDelta, activeBranch, employeeBranch } from '../lib/branches.js'
import { tanpaStok } from '../lib/variants.js'
import { canAccess, getCurrentRole, normalizeRole } from '../lib/permissions.js'
import { getPegawaiSession } from '../lib/session.js'

// ZONA: zona hanya muncul bila user membuat zona baru (sebagai objek di opname)
const DEFAULT_ZONES = []

// Target opname per rak (2026-11-30): hitungan bisa masuk Stok Global
// (tanpa zonasi) atau ke satu rak tertentu; rak baru bisa dibuat langsung
// dari sini. Produk tanpa rak tersimpan → otomatis Stok Global.
const TARGET_GLOBAL = '__global__'
const TARGET_NEW_RACK = '__new__'

// Rak yang benar-benar tersimpan di produk (array kosong = produk tanpa rak;
// normalizeRacks mensintesis "Rak Utama" untuk tampilan, bukan untuk ini).
function storedRacks(p) {
  return Array.isArray(p?.racks) && p.racks.length > 0 ? normalizeRacks(p) : []
}

// Proyeksi rak + stok global setelah opname diterapkan ke produk p.
// entry: { physicalStock, target, newRackName }. Kembalikan null bila
// target rak baru tapi namanya belum diisi.
function projectOpname(p, entry) {
  const racks = storedRacks(p)
  const physical = Math.max(0, parseInt(entry?.physicalStock) || 0)
  const oldStock = Number(p?.stock) || 0
  const target = entry?.target || TARGET_GLOBAL
  if (racks.length === 0 || target === TARGET_GLOBAL) {
    const stock = physical
    // Produk tanpa rak: rak disintesis "Rak Utama" berisi stok hasil opname
    // (sama seperti migrasi produk lama) — bukan rak 0 yang drift.
    if (racks.length === 0) {
      return { racks: [{ name: DEFAULT_RACK_NAME, qty: stock }], stock, target: 'global', targetLabel: 'Stok Global', counted: physical, diff: stock - oldStock, driftFixed: 0 }
    }
    // Opname global MERAPIKAN drift rak (TK1-C1-F3): dulu
    // adjustRacksForDelta hanya menggeser selisih sehingga
    // sum(racks) != stock yang sudah ada sebelumnya ikut dipertahankan.
    // reconcileRacksToStock menyamakan jumlah rak ke stok hasil opname
    // dengan hanya menyesuaikan selisihnya di rak pertama — pembagian
    // rak yang sudah diisi pengguna tetap dipertahankan.
    const driftBefore = rackTotal(racks) - oldStock
    return {
      racks: reconcileRacksToStock(p.racks, stock),
      stock, target: 'global', targetLabel: 'Stok Global', counted: physical, diff: stock - oldStock,
      driftFixed: driftBefore,
    }
  }
  if (target === TARGET_NEW_RACK) {
    const name = (entry?.newRackName || '').trim()
    if (!name) return null
    // Nama duplikat (tak peduli huruf besar/kecil) disamakan ke rak yang
    // sudah ada — jangan bikin dua rak bernama sama.
    const dup = racks.find(r => r.name.toLowerCase() === name.toLowerCase())
    const realName = dup ? dup.name : name
    const next = dup
      ? racks.map(r => (r.name === realName ? { ...r, qty: physical } : r))
      : [...racks, { name: realName, qty: physical }]
    const stock = rackTotal(next)
    return { racks: next, stock, target: realName, targetLabel: realName, counted: physical, diff: stock - oldStock, driftFixed: rackTotal(racks) - oldStock }
  }
  // Rak tertentu yang tidak ada lagi di produk (data berubah) → global.
  if (!racks.some(r => r.name === target)) {
    return projectOpname(p, { ...entry, target: TARGET_GLOBAL })
  }
  const next = racks.map(r => (r.name === target ? { ...r, qty: physical } : r))
  const stock = rackTotal(next)
  return { racks: next, stock, target, targetLabel: target, counted: physical, diff: stock - oldStock, driftFixed: rackTotal(racks) - oldStock }
}

export default function StockOpname() {
  const [db, setDb] = useState(loadDB())
  const [opnameDate, setOpnameDate] = useState(new Date().toISOString().split('T')[0])
  const [entries, setEntries] = useState({})
  const [zones, setZones] = useState(DEFAULT_ZONES)
  const [activeZone, setActiveZone] = useState('')
  const [customZone, setCustomZone] = useState('')
  const [search, setSearch] = useState('')
  const [saving, setSaving] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [scanCode, setScanCode] = useState('')
  const [opnameWarehouse, setOpnameWarehouse] = useState('')
  // Karyawan: opname TERKUNCI cabang yang ditetapkan admin — tidak bisa
  // memilih cabang lain (2026-12-19). Admin bebas memilih semua cabang.
  const pegawaiSession = getPegawaiSession(db)
  const me = pegawaiSession ? db.employees?.find(e=>e.id===pegawaiSession.employeeId) : null
  const lockedBranch = me ? employeeBranch(db, me) : null
  const [branchId, setBranchId] = useState(()=>lockedBranch?.id || activeBranch(loadDB())?.id)
  const effectiveBranchId = lockedBranch?.id || branchId
  const [opnameLocation, setOpnameLocation] = useState('')
  const warehouses = getWarehouses()
  const locations = getLocations(opnameWarehouse || undefined)

  const addZone = () => {
    const z = customZone.trim()
    if (z && !zones.includes(z)) {
      setZones(prev => [...prev, z])
      setActiveZone(z)
      setCustomZone('')
    }
  }

  const handleEntry = (productId, physicalStock, zone = activeZone, lotId) => {
    setEntries(prev => ({ ...prev, [productId]: { ...prev[productId], physicalStock, zone, lotId: lotId !== undefined ? lotId : prev[productId]?.lotId || '' } }))
  }

  // Target opname per baris: Stok Global / nama rak / rak baru.
  const handleTarget = (productId, target) => {
    setEntries(prev => ({ ...prev, [productId]: { ...prev[productId], target } }))
  }
  const handleNewRackName = (productId, name) => {
    setEntries(prev => ({ ...prev, [productId]: { ...prev[productId], newRackName: name } }))
  }

  const handleScan = (code) => {
    setSearch(code) // hasil scan masuk ke kolom pencarian, seperti ketikan manual
    const p = db.products.find(x => x.barcode === code || x.code === code || x.sku === code)
    if (p && tanpaStok(p)) {
      toast({ title: 'Produk tanpa stok', description: `${p.name} dibuat saat dipesan — tidak masuk stock opname.`, variant: 'destructive' })
    } else if (p) {
      handleEntry(p.id, '', activeZone)
      toast({ title: 'Produk ditemukan', description: `${p.name}. Masukkan stok fisik` })
    } else {
      toast({ title: 'Produk tidak ditemukan', description: `Kode: ${code}`, variant: 'destructive' })
    }
    setScanning(false)
  }

  // Filter produk: hanya yang ada di zon aktif atau semua
  const filteredProducts = useMemo(() => {
    // Produk tanpa stok (cafe) tidak pernah masuk opname.
    const berstok = db.products.filter(p => !tanpaStok(p))
    if (!activeZone) return berstok
    return berstok.filter(p => !entries[p.id] || entries[p.id]?.zone === activeZone || Object.keys(entries).length === 0 || !entries[p.id]?.zone)
  }, [db.products, activeZone, entries])

  const searchFiltered = useMemo(() => {
    if (!search) return filteredProducts
    const q = search.toLowerCase()
    return filteredProducts.filter(p => p.name.toLowerCase().includes(q) || p.barcode?.includes(q) || p.code?.includes(q))
  }, [filteredProducts, search])

  const saveOpname = () => {
    setSaving(true)
    // Validasi dulu: hitungan negatif & nama rak baru kosong — gagalkan
    // seluruh simpan dengan pesan yang menyebut produknya.
    for (const [productId, data] of Object.entries(entries)) {
      const product = db.products.find(p => p.id === productId)
      if (!product) continue
      const physical = parseInt(data.physicalStock)
      if (!Number.isNaN(physical) && physical < 0) {
        toast({ title: 'Hitungan tidak boleh negatif', description: `${product.name}: ${physical}`, variant: 'destructive' })
        setSaving(false)
        return
      }
      if (data.target === TARGET_NEW_RACK && !(data.newRackName || '').trim()) {
        toast({ title: 'Nama rak baru wajib diisi', description: `${product.name}: isi nama rak baru dulu`, variant: 'destructive' })
        setSaving(false)
        return
      }
    }

    // Re-base ke DB segar (pola POS/Invoices): `db` state dimuat saat mount
    // dan bisa basi — modul lain menulis lewat loadDB/saveDB segar.
    const freshDb = loadDB()
    // Kunci cabang karyawan dihitung ulang dari DB segar saat simpan —
    // state UI yang diubah paksa tidak bisa memindahkan opname ke cabang lain.
    const freshSession = getPegawaiSession(freshDb)
    const freshMe = freshSession ? freshDb.employees?.find(e=>e.id===freshSession.employeeId) : null
    // Guard handler: role dari DB segar harus punya modul opname
    // (Admin/Crew/Gudang/Admin Gudang). Kasir/Manajer ditolak di sini
    // walau route/menu dibypass.
    const peranSegar = getCurrentRole(freshDb)
    if (!canAccess(peranSegar, 'opname', 'lihat')) {
      toast({ title: 'Tidak punya akses Stock Opname', description: 'Opname hanya untuk Admin, Crew, Gudang, dan Admin Gudang.', variant: 'destructive' })
      setSaving(false); return
    }
    const branchId = freshMe ? employeeBranch(freshDb, freshMe)?.id : effectiveBranchId
    if (!branchId) {
      // Fail-closed: cabang belum ditetapkan Admin != cabang pertama.
      toast({ title: 'Cabang belum ditetapkan', description: 'Minta Admin utama menetapkan cabang Anda di menu Karyawan sebelum opname.', variant: 'destructive' })
      setSaving(false); return
    }
    const opnameRecords = Object.entries(entries)?.map(([productId, data]) => {
      const product = freshDb.products.find(p => p.id === productId)
      if (!product || tanpaStok(product)) return null
      const proj = projectOpname(product, data)
      if (!proj) return null
      return {
        id: 'op' + Date.now() + Math.random().toString(36).slice(2,6),
        date: opnameDate,
        productId,
        productName: product.name,
        systemStock: productBranchStock(product, branchId), branchId, branchName: freshDb.branches?.find(b=>b.id===branchId)?.name||'',
        // Fisik = stok GLOBAL sesudah opname (untuk rak: jumlah semua rak).
        physicalStock: Math.max(0,parseInt(data.physicalStock)||0),
        // Hitungan yang diketik (untuk rak: isi rak itu; global: stok global).
        counted: Math.max(0,parseInt(data.physicalStock)||0),
        diff: Math.max(0,parseInt(data.physicalStock)||0)-productBranchStock(product,branchId),
        target: proj.target,
        targetLabel: proj.targetLabel,
        // Selisih rak yang dirapikan opname ini (0 = rak sudah konsisten).
        driftFixed: proj.driftFixed || 0,
        racksText: `${racksToText(proj.racks)} — Total ${proj.stock}`,
        zone: data.zone || 'Tanpa Zon',
        warehouse: warehouses.find(w => w.id === opnameWarehouse)?.name || '',
        location: locations.find(l => l.id === opnameLocation)?.name || '',
        lotId: data.lotId || '',
        employeeId: freshMe?.id || 'admin', employeeRole: freshMe ? normalizeRole(freshMe.role) : 'admin',
        status: 'applied'
      }
    }).filter(r => r)

    if (opnameRecords.length === 0) {
      toast({ title: 'Tidak ada item yang diinput' })
      setSaving(false)
      return
    }

    const updatedProducts = freshDb.products?.map(p => {
      const entry = entries[p.id]
      if (!entry || tanpaStok(p)) return p
      const physical = Math.max(0, parseInt(entry.physicalStock)||0)
      const diff = physical - productBranchStock(p, branchId)
      if (variantsOf(p).length) {
        let vs = variantsOf(p).map(v=>({...v})); let sisa = diff
        if (sisa > 0) vs[0] = applyBranchDelta(vs[0], branchId, sisa).item
        else vs = vs.map(v=>{ if(!sisa) return v; const r=applyBranchDelta(v,branchId,sisa); sisa-=r.effective; return r.item })
        return { ...p, variants: vs, stock: vs.reduce((a,v)=>a+v.stock,0) }
      }
      return applyBranchDelta(p, branchId, diff).item
    })

    const nextDb = {
      ...freshDb,
      products: updatedProducts,
      opname: [...(freshDb.opname || []), ...opnameRecords]
    }
    // Koreksi opname menulis jejak pergerakan stok (tipe 'opname').
    const whName = warehouses.find(w => w.id === opnameWarehouse)?.name || ''
    const locName = locations.find(l => l.id === opnameLocation)?.name || ''
    const place = locName ? `${whName} / ${locName}` : whName
    // Stempel move = tanggal opname + JAM ASLI saat menyimpan (2026-11-29):
    // dulu hanya tanggal (new Date(opnameDate)) sehingga jam jadi 00.00.
    const moveDate = new Date(`${opnameDate}T${new Date().toTimeString().slice(0, 8)}`).toISOString()
    opnameRecords.forEach(r => {
      if (r.diff === 0) return
      const entry = entries[r.productId]
      const lot = entry?.lotId ? getLots(r.productId).find(x => x.id === entry.lotId) : null
      recordStockMove({
        date: moveDate,
        productId: r.productId, productName: r.productName,
        qty: r.diff, type: 'opname', ref: `Opname ${opnameDate}`,
        from: r.diff < 0 ? place : '', to: r.diff > 0 ? place : '',
        lot: lot?.lotNumber || '',
        oldStock: r.systemStock, newStock: r.physicalStock,
        note: `Opname ${r.targetLabel}: ${r.counted}`,
      })
      // Jejak audit (2026-11-29): selisih fisik vs sistem per produk.
      logAction({
        action: 'opname', entity: 'opname', entityId: r.id,
        detail: `Opname ${opnameDate} · ${r.productName}: sistem ${r.systemStock} → fisik ${r.physicalStock} (selisih ${r.diff > 0 ? '+' : ''}${r.diff}) · target ${r.targetLabel}${r.racksText ? ` · ${r.racksText}` : ''}${(r.driftFixed || 0) !== 0 ? ` · selisih rak ${r.driftFixed > 0 ? '+' : ''}${r.driftFixed} dirapikan (jumlah rak disamakan ke stok)` : ''}${place ? ` · ${place}` : ''}${r.zone && r.zone !== 'Tanpa Zon' ? ` · zona ${r.zone}` : ''}${lot ? ` · lot ${lot.lotNumber}` : ''}`,
        before: { produk: r.productName, stokSistem: r.systemStock },
        after: { produk: r.productName, stokFisik: r.physicalStock, selisih: r.diff },
      })
      // Bila lot dipilih, sesuaikan qty lot dengan selisih opname.
      if (lot) updateLot(lot.id, { qty: Math.max(0, Number(lot.qty) + r.diff) })
    })
    // Bila semua yang dihitung cocok dengan sistem, catat satu entri ringkas
    // supaya opname tanpa selisih pun tetap berjejak.
    if (!opnameRecords.some(r => r.diff !== 0)) {
      logAction({
        action: 'opname', entity: 'opname', entityId: 'op-' + opnameDate,
        detail: `Opname ${opnameDate} · ${opnameRecords.length} item dihitung${place ? ` · ${place}` : ''} · tidak ada selisih`,
        before: null,
        after: { tanggal: opnameDate, itemDihitung: opnameRecords.length, selisih: 0 },
      })
    }
    // recordStockMove di atas menulis lewat loadDB/saveDB segar; nextDb di sini
    // berasal dari snapshot `db` saat mount — tanpa gabung ulang, saveDB di
    // bawah akan menimpa tk_stock_moves dengan nilai basi dan move opname
    // hilang (pola yang sama seperti crm.js / purchase.js).
    // updateLot() di dalam loop di atas juga menulis lewat setStore (DB
    // segar): tanpa gabung ulang, perubahan qty lot ikut tertimpa snapshot
    // basi (bug yang sama, 2026-11-29).
    const savedDb = { ...nextDb, tk_stock_moves: getStockMoves(), tk_lots: getLots() }
    saveDB(savedDb)
    setDb(savedDb)
    setEntries({})
    setSaving(false)
    toast({ title: `Stock opname disimpan. ${opnameRecords.length} item terkoreksi.` })
  }

  return (
    <div className="p-4 md:p-7 max-w-6xl mx-auto">
      <div className="flex items-center gap-2.5 mb-5 flex-wrap">
        <Icon as={ClipboardList} size="lg" className="text-hero" />
        <div>
          <h1 className="font-disp text-lg md:text-xl font-semibold">Stock Opname</h1>
          <p className="text-[12px] text-muted-foreground">Hitung fisik stok per cabang — koreksi hanya mengubah stok cabang terpilih, cabang lain tidak tersentuh.{me ? ` Anda terkunci di cabang ${lockedBranch?.name || '(belum ditetapkan Admin)'}.` : ''} Produk tanpa stok (cafe) tidak masuk opname.</p>
        </div>
        <Button size="sm" variant="outline" onClick={()=>setScanning(true)} className="ml-auto flex items-center gap-2">
          <Icon as={ScanBarcode} size="md"/> Scan Barcode
        </Button>
      </div>

      {scanning && (
        <BarcodeScannerModal onScan={handleScan} onClose={()=>setScanning(false)}/>
      )}

      <Card className="card mb-4">
        <CardHeader>
          <CardTitle>Tanggal & Zona Opname</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block">
              <span className="mb-1.5 block text-[12px] font-medium text-muted-foreground">Tanggal opname</span>
              <Input type="date" value={opnameDate} onChange={e => setOpnameDate(e.target.value)} className="h-10 w-full text-[14px]" />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[12px] font-medium text-muted-foreground">Cabang</span>
              <Select value={effectiveBranchId} onValueChange={v=>{if(!lockedBranch)setBranchId(v)}} disabled={!!lockedBranch}>
                <SelectTrigger className="h-10 w-full text-[13px]"><SelectValue placeholder="Cabang opname" /></SelectTrigger>
                <SelectContent>{(lockedBranch?[lockedBranch]:(db.branches||[])).map(b=><SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[12px] font-medium text-muted-foreground">Gudang</span>
              <Select value={(opnameWarehouse) || '__all__'} onValueChange={v => { setOpnameWarehouse((v === '__all__' ? '' : v)); setOpnameLocation('') }}>
                <SelectTrigger className="h-10 w-full text-[13px]"><SelectValue placeholder="Semua gudang" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">Semua gudang</SelectItem>
                  {warehouses.map(w => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[12px] font-medium text-muted-foreground">Lokasi</span>
              <Select value={(opnameLocation) || '__all__'} disabled={!opnameWarehouse} onValueChange={v => setOpnameLocation((v === '__all__' ? '' : v))}>
                <SelectTrigger className="h-10 w-full text-[13px]"><SelectValue placeholder="Semua lokasi" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">Semua lokasi</SelectItem>
                  {locations.map(l => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
          </div>
          {lockedBranch && <p className="text-[12px] text-muted-foreground">Cabang kamu: <b className="text-foreground">{lockedBranch.name}</b> — opname hanya untuk cabang ini.</p>}

          <div>
            <span className="mb-1.5 block text-[12px] font-medium text-muted-foreground">Zona</span>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant={activeZone===''?'default':'secondary'} size="sm" onClick={()=>setActiveZone('')} className="h-9 rounded-lg px-3 text-[12px]">Semua Zona</Button>
              {zones?.map(z => (
                <Button key={z} variant={activeZone===z?'default':'secondary'} size="sm" onClick={()=>setActiveZone(z)} className="h-9 rounded-lg px-3 text-[12px]">{z}</Button>
              ))}
              <div className="flex items-center gap-1.5">
                <Input type="text" placeholder="Zona baru…" value={customZone} onChange={e=>setCustomZone(e.target.value)} onKeyDown={e=>e.key==='Enter'&&addZone()} className="h-9 w-36 text-[12px]" />
                <Button size="sm" variant="outline" onClick={addZone} className="h-9 w-9 rounded-lg p-0" aria-label="Tambah zona"><Icon as={Plus} size="xs"/></Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {activeZone && (
        <div className="card p-3 mb-4 flex items-center justify-between">
          <div className="text-[13px] font-medium text-muted-foreground flex items-center gap-1.5">
            <Icon as={Layers} size="sm" className="text-hero"/> Menampilkan zona: <b className="text-foreground">{activeZone}</b>
          </div>
          <Button variant="link" onClick={()=>setActiveZone('')} className="text-[11px] text-coral font-medium gap-1 p-0 h-auto">
            <Icon as={X} size="xs"/> Reset zon
          </Button>
        </div>
      )}

      <Card className="card mb-4">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Input Stok Fisik</CardTitle>
              <p className="mt-0.5 text-[12px] text-muted-foreground">{searchFiltered.length} produk · {Object.keys(entries).length} sudah dihitung</p>
            </div>
            <div className="relative w-full sm:w-72">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"><Icon as={Search} size="xs"/></span>
              <Input type="text" placeholder="Cari produk…" value={search} onChange={e=>setSearch(e.target.value)} className="bg-card2 pl-10 pr-10 text-[13px] w-full h-10 rounded-lg" />
              <Button variant="ghost" size="icon" onClick={()=>setScanning(true)} className="absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg text-slate-500 hover:text-blue-600" title="Scan Barcode" aria-label="Scan barcode">
                <Icon as={ScanBarcode} size="xs"/>
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="divide-y divide-line">
            {searchFiltered.length===0 ? <p className="text-muted-foreground text-[13px]">Produk tidak ditemukan.</p> :
            searchFiltered?.map(p => {
              const entry = entries[p.id]
              const physicalStock = entry?.physicalStock ?? ''
              const hasInput = physicalStock !== '' && physicalStock != null
              const racks = storedRacks(p)
              const proj = hasInput ? projectOpname(p, entry) : null
              const diff = proj ? proj.diff : null
              return (
                <div key={p.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-3">
                  <div className="flex-1 min-w-0">
                    <b className="text-[14px] truncate block">{p.name}</b>
                    <div className="text-[12px] text-muted-foreground">Sistem cabang: {productBranchStock(p,effectiveBranchId)} (total {p.stock}){racks.length > 0 ? ` · ${racksToText(racks)}` : ''}{p.barcode ? ` · ${p.barcode}` : ''}</div>
                  </div>
                  <div className="flex items-end gap-2 sm:shrink-0">
                    {getLots(p.id).length > 0 && (
                      <Select value={(entry?.lotId || '') || '__all__'} onValueChange={v => handleEntry(p.id, entry?.physicalStock ?? '', activeZone, (v === '__all__' ? '' : v))}>
                        <SelectTrigger className="h-10 w-32 text-[12px]"><SelectValue placeholder="Lot" /></SelectTrigger>
                        <SelectContent>
                        <SelectItem value="__all__">Lot</SelectItem>
                          {getLots(p.id).map(l => <SelectItem key={l.id} value={l.id}>{l.lotNumber} ({l.qty})</SelectItem>)}
                        </SelectContent>
                      </Select>
                    )}
                    <label className="block flex-1 sm:flex-none">
                      <span className="mb-1 block text-[11px] font-medium text-muted-foreground sm:sr-only">Stok fisik</span>
                      <Input type="number" min="0" placeholder="Fisik" value={physicalStock} onChange={e => handleEntry(p.id, e.target.value, activeZone)} className="h-10 w-full text-right text-[13px] sm:w-24" />
                    </label>
                    {diff !== null && (
                      <span className={`pill text-[11px] font-semibold px-2.5 py-1 ${diff === 0 ? 'bg-emerald-50 text-emerald-700' : diff > 0 ? 'bg-blue-50 text-blue-700' : 'bg-red-50 text-red-700'}`}>
                        {diff > 0 ? '+' : ''}{diff}
                      </span>
                    )}
                  </div>
                  </div>
                  {racks.length > 0 && (
                    <div className="mt-2 grid gap-2 sm:flex sm:flex-wrap sm:items-center">
                      <span className="text-[11px] text-muted-foreground">Masuk ke:</span>
                      {rackTotal(racks) - (Number(p.stock) || 0) !== 0 && (
                        <span className="text-[11px] text-amber-700 font-medium">Selisih rak {rackTotal(racks) - (Number(p.stock) || 0) > 0 ? '+' : ''}{rackTotal(racks) - (Number(p.stock) || 0)} — dirapikan otomatis saat disimpan (jumlah rak disamakan ke stok).</span>
                      )}
                      <Select value={entry?.target || TARGET_GLOBAL} onValueChange={v => handleTarget(p.id, v)}>
                        <SelectTrigger className="h-10 w-full text-[12px] sm:w-60"><SelectValue placeholder="Stok Global" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value={TARGET_GLOBAL}>Stok Global (tanpa zonasi)</SelectItem>
                          {racks.map(r => <SelectItem key={r.name} value={r.name}>{r.name} (sistem: {r.qty})</SelectItem>)}
                          <SelectItem value={TARGET_NEW_RACK}>+ Rak baru…</SelectItem>
                        </SelectContent>
                      </Select>
                      {entry?.target === TARGET_NEW_RACK && (
                        <Input type="text" placeholder="Nama rak baru…" value={entry?.newRackName || ''} onChange={e => handleNewRackName(p.id, e.target.value)} className="h-10 w-full text-[12px] sm:w-40" />
                      )}
                      {proj && (
                        <span className="text-[11px] text-muted-foreground">
                          {proj.targetLabel} · Sesudah: {racksToText(proj.racks)} — Total {proj.stock}
                        </span>
                      )}
                      {hasInput && !proj && (
                        <span className="text-[11px] text-red-600 font-medium">Isi nama rak baru dulu.</span>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center gap-3 mb-6">
        <Button onClick={saveOpname} disabled={saving} className="gap-2">
          <Icon as={saving ? 'RefreshCw' : Check} size="md" className={saving ? 'animate-spin' : ''} />
          Simpan & Koreksi Stok ({Object.keys(entries).length} item)
        </Button>
        {Object.keys(entries).length>0 && (
          <Button variant="ghost" size="sm" onClick={()=>setEntries({})} className="text-coral">
            <Icon as={Trash2} size="sm"/> Hapus input
          </Button>
        )}
      </div>

      <Card className="card">
        <CardHeader>
          <CardTitle>Riwayat Opname Terakhir</CardTitle>
        </CardHeader>
        <CardContent>
          {(!db.opname || db.opname.length === 0) ? (
            <p className="text-[13px] text-muted-foreground">Belum ada riwayat stock opname{lockedBranch ? ` di ${lockedBranch.name}` : ''}.</p>
          ) : (
            <div className="space-y-2">
              {[...(db.opname || [])].filter(r=>!lockedBranch || r.branchId===lockedBranch.id).reverse().slice(0, 10)?.map(r => (
                <div key={r.id} className="flex items-center justify-between py-2 border-b border-line last:border-0">
                  <div>
                    <b className="text-[13px]">{r.productName}</b>
                    <span className="text-[11px] text-muted-foreground block">
                      {r.targetLabel || r.zone}{r.warehouse ? ` · ${r.warehouse}${r.location ? ' / ' + r.location : ''}` : ''} · Sistem: {r.systemStock} → Fisik: {r.physicalStock}
                      {r.racksText ? ` · ${r.racksText}` : ''}
                    </span>
                  </div>
                  <span className={`text-[12px] font-semibold ${r.diff === 0 ? 'text-muted-foreground' : r.diff > 0 ? 'text-blue-600' : 'text-red-600'}`}>
                    {r.diff > 0 ? '+' : ''}{r.diff}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}