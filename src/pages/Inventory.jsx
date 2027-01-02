import { useState, useMemo, useEffect, useRef } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { loadDB, saveDB, rp, effPrice } from '../lib/store.js'
import { logAction } from '../lib/audit.js'
import { toast } from '@/components/ui/use-toast.jsx'
import { processProductPhotoFile, productPhotoSrc } from '../lib/productPhoto.js'
import ProductPhoto from '../components/ProductPhoto.jsx'
import { Card } from './Dashboard.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Label } from '@/components/ui/label.jsx'
import { Input as ShadInput } from '@/components/ui/input.jsx'
import { Textarea } from '@/components/ui/textarea.jsx'
import { cn } from '@/lib/utils.js'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table.jsx'
import { Package, PackagePlus, TriangleAlert, CheckCircle2, ScanBarcode, Warehouse, Clock, ArrowLeftRight, Upload, X, Pencil, Loader2, Check } from 'lucide-react'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs.jsx'
import StockMovesList from '../components/StockMovesList.jsx'
import { BarcodeScannerModal } from '../components/BarcodeScannerModal.jsx'
import {
  getWarehouses, getLots, getStockByWarehouse, getProductStockValue,
  getStockValue, getReorderRules, refreshReorderSuggestions, getExpiringLots,
} from '../lib/inventory.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import { normalizeRacks, rackTotal, racksToText, reconcileRacksToStock } from '../lib/racks.js'
import { applyStockChanges, getStockMoves } from '../lib/stock.js'
import { variantsOf, productStock, variantPriceRange, damagedStockOf, tanpaStok } from '../lib/variants.js'
import { getCurrentRole } from '../lib/permissions.js'
import { getPegawaiSession } from '../lib/session.js'
import { employeeBranch } from '../lib/branches.js'
import { productBranchStock, applyBranchDelta, activeBranch } from '../lib/branches.js'
import { formatRibuan, digitSaja } from '../lib/formFormat.js'
// Palette v0.2: ocean/navy

export default function Inventory() {
  const [db, setDb] = useState(loadDB())
  // Admin Gudang (karyawan): Inventory hanya cabang ditetapkan,
  // tanpa hapus produk global / rak global. Admin utama bebas.
  const peranSaya = getCurrentRole(db)
  const sesiPegawai = getPegawaiSession(db)
  const saya = sesiPegawai ? db.employees?.find(e => e.id === sesiPegawai.employeeId) : null
  const adminGudang = peranSaya === 'admin-gudang'
  const cabangSaya = adminGudang && saya ? employeeBranch(db, saya) : null
  const emptyForm = { name: '', price: '', buyPrice: '', modalPerPorsi: '', stockMode: 'berstok', discount: '', wholesalePrice: '', stock: '', minStock: '', lengthM: '', widthM: '', rentalRate: '', rentalDeposit: '', photo: '', barcode: '', sku: '', category: '', description: '', unit: 'pcs' }
  const [form, setForm] = useState(emptyForm)
  // Validasi per-field nama/harga + anti klik dobel tombol simpan.
  // Harga tampil berkelompok ribuan; state mentah digit, simpan Number().
  const [formTersentuh, setFormTersentuh] = useState({})
  const [saveState, setSaveState] = useState('') // '' | 'proses' | 'sukses'
  const saveGuard = useRef(false)
  const formGalat = {
    name: !form.name.trim() ? 'Nama produk wajib diisi.' : '',
    price: form.price === '' ? 'Harga jual wajib diisi.' : '',
  }
  const formGalatTampil = k => (formTersentuh[k] ? formGalat[k] : '')
  // Edit produk: null = tambah baru; berisi id produk = ubah produk itu.
  // Foto lama tetap dipakai bila tidak diganti (form.photo sudah berisi
  // data URL lama saat edit dimulai; tombol Hapus foto mengosongkannya).
  const [editingId, setEditingId] = useState(null)
  // Stok per rak (2026-11-30): baris rak di form — {name, qty} string agar
  // input terkontrol. Jumlah rak harus sama dengan Stok saat disimpan.
  const [formRacks, setFormRacks] = useState([{ name: 'Rak Utama', qty: '' }])
  // Varian produk (ukuran/warna): baris form {id,name,sku,price,buyPrice,stock}
  // sebagai string agar input terkontrol. Kosong = produk tanpa varian
  // (perilaku lama persis). Bila ada varian, stok total produk = gabungan
  // stok varian dan kolom Stok mengikuti total itu.
  const [formVariants, setFormVariants] = useState([])
  const variantRowsFilled = formVariants.filter(v => v.name.trim() || v.sku.trim() || v.price !== '' || v.buyPrice !== '' || v.stock !== '')
  const formVariantStock = variantRowsFilled.reduce((sum, v) => sum + Math.max(0, Math.floor(Number(v.stock) || 0)), 0)
  const formTanpaStok = form.stockMode === 'tanpa-stok'
  const formStockNum = formTanpaStok ? 0 : (variantRowsFilled.length ? formVariantStock : Math.max(0, Number(form.stock) || 0))
  const resetForm = () => { setEditingId(null); setForm(emptyForm); setFormRacks([{ name: 'Rak Utama', qty: '' }]); setFormVariants([]) }
  const formRackSum = formRacks.reduce((s, r) => s + Math.max(0, Math.floor(Number(r.qty) || 0)), 0)
  const samakanRakDenganStok = () => {
    // Hanya selisih yang disesuaikan di rak pertama; nama + pembagian rak
    // yang sudah diisi dipertahankan (reconcileRacksToStock di racks.js).
    setFormRacks(reconcileRacksToStock(
      formRacks.map(r => ({ name: r.name, qty: r.qty })),
      formStockNum
    ).map(r => ({ name: r.name, qty: String(r.qty) })))
  }
  const photoInputRef = useRef(null)
  // Kategori yang sudah ada — datalist untuk kolom Kategori.
  const categories = useMemo(() => [...new Set(db.products.map(p => p.category).filter(Boolean))], [db.products])
  const isPrint = (db.settings?.businessMode || 'retail') === 'percetakan'
  const isRental = (db.settings?.businessMode || 'retail') === 'rental'
  const [scanning, setScanning] = useState(false)
  const [warehouseFilter, setWarehouseFilter] = useState('')
  const [branchFilter, setBranchFilter] = useState('')
  // Pencarian produk — diisi dari ?q= (command palette → tombol Stok)
  const [params] = useSearchParams()
  const [q, setQ] = useState(() => params.get('q') || '')
  useEffect(() => { const v = params.get('q'); if (v) setQ(v) }, [params])
  // Tab Produk / Log Barang — dibuka langsung dari ?tab=log bila ada.
  const [tab, setTab] = useState(() => params.get('tab') === 'log' ? 'log' : 'produk')
  const warehouses = getWarehouses()
  const lots = getLots()
  const suggestions = useMemo(() => refreshReorderSuggestions(db), [db])
  const rules = getReorderRules()
  const totalValue = getStockValue(db)
  const expiring = getExpiringLots()

  // Tambah produk baru, atau simpan perubahan bila editingId terisi.
  const save = async e => {
    e.preventDefault()
    if (saveGuard.current) return
    setFormTersentuh({ name: true, price: true })
    const buruk = ['name', 'price'].find(k => formGalat[k])
    if (buruk) { document.getElementById('produk-' + buruk)?.focus(); return }
    saveGuard.current = true
    setSaveState('proses')
    try { return await saveInner(e) }
    finally { saveGuard.current = false; setSaveState('') }
  }
  const saveInner = async e => {
    // Dimensi opsional (mode percetakan): kosong = produk biasa, tanpa
    // dimensi tidak berubah apa-apa. Harga produk berdimensi dibaca per m².
    const lengthM = Number(String(form.lengthM || '').replace(',', '.')) || 0
    const widthM = Number(String(form.widthM || '').replace(',', '.')) || 0
    // Tarif sewa opsional (mode Sewa): kosong = tidak disewakan.
    const rentalRate = Math.max(0, Number(form.rentalRate) || 0)
    const rentalDeposit = Math.max(0, Number(form.rentalDeposit) || 0)
    // Re-base ke DB segar (pola POS/Invoices): db state halaman ini dimuat
    // saat mount dan bisa basi — modul lain menulis lewat loadDB/saveDB
    // segar, dan menulis snapshot basi akan menghapus perubahan itu.
    const fresh = loadDB()
    const old = editingId ? fresh.products.find(p => p.id === editingId) : null
    if (editingId && !old) { resetForm(); return }
    // Foto produk tersimpan sebagai data URL di database toko (ikut
    // sinkron Supabase). Google Drive hanya untuk GAS Apps Script —
    // fitur Drive di React dihapus atas perintah paduka 2026-12-20.
    // Field baru (2026-11-30): foto, barcode, SKU, kategori, deskripsi,
    // satuan. Kosong = tidak disimpan (fallback: emoji bila tanpa foto,
    // id bila tanpa SKU, 'pcs' bila tanpa satuan).
    // Stok per rak (2026-11-30): jumlah rak harus sama dengan stok.
    // Baris rak kosong diabaikan; bila tidak ada rak sama sekali, seluruh
    // stok masuk "Rak Utama" otomatis.
    // Varian: baris terisi wajib bernama; harga kosong = harga produk;
    // SKU varian tidak boleh ganda di produk yang sama. Stok total =
    // gabungan stok varian (kolom Stok diabaikan bila ada varian).
    const filledVariants = formVariants.filter(v => v.name.trim() || v.sku.trim() || v.price !== '' || v.buyPrice !== '' || v.stock !== '')
    for (const v of filledVariants) {
      if (!v.name.trim()) { toast({ title: 'Nama varian wajib diisi', description: 'Setiap baris varian yang terisi harus punya nama (mis. Ukuran M / Warna Biru).', variant: 'destructive' }); return }
      if ((v.price !== '' && Number(v.price) < 0) || (v.buyPrice !== '' && Number(v.buyPrice) < 0) || Number(v.stock) < 0) {
        toast({ title: 'Harga / stok varian tidak boleh negatif', description: `Varian "${v.name.trim()}" — isi 0 atau lebih.`, variant: 'destructive' }); return
      }
    }
    const variantSkus = filledVariants.map(v => v.sku.trim().toLowerCase()).filter(Boolean)
    if (new Set(variantSkus).size !== variantSkus.length) {
      toast({ title: 'SKU varian ganda', description: 'Dua varian memakai SKU yang sama — buat SKU tiap varian berbeda.', variant: 'destructive' }); return
    }
    const cleanVariants = filledVariants.map((v, i) => ({
      id: v.id || `var-${Date.now().toString(36)}-${i + 1}`,
      name: v.name.trim(),
      ...(v.sku.trim() ? { sku: v.sku.trim() } : {}),
      price: v.price === '' ? Math.max(0, Number(form.price) || 0) : Math.max(0, Number(v.price) || 0),
      ...(Number(v.buyPrice) > 0 ? { buyPrice: Number(v.buyPrice), ...(form.stockMode === 'tanpa-stok' ? { modalPerPorsi: Number(v.buyPrice) } : {}) } : {}),
      stock: form.stockMode === 'tanpa-stok' ? 0 : Math.max(0, Math.floor(Number(v.stock) || 0)),
    }))
    const tanpaStokForm = form.stockMode === 'tanpa-stok'
    const stockNum = tanpaStokForm ? 0 : (cleanVariants.length ? cleanVariants.reduce((sum, v) => sum + v.stock, 0) : (+form.stock || 0))
    // Stok / harga negatif ditolak (TK1-C1-F5): sebelumnya form bisa
    // menyimpan stok atau harga minus tanpa validasi apa pun.
    // Harga (2026-12-10): jual, beli, diskon %, grosir per produk.
    const priceNum = Number(form.price)
    const buyPriceNum = Math.max(0, Number(tanpaStokForm ? form.modalPerPorsi : form.buyPrice) || 0)
    const discountNum = Math.min(100, Math.max(0, Number(form.discount) || 0))
    const wholesaleNum = Math.max(0, Number(form.wholesalePrice) || 0)
    if (priceNum < 0 || stockNum < 0 || buyPriceNum < 0 || wholesaleNum < 0) {
      toast({ title: 'Stok / harga tidak boleh negatif', description: `Harga ${form.price} · stok ${form.stock} — isi 0 atau lebih.`, variant: 'destructive' })
      return
    }
    const rackRows = formRacks
      .map(r => ({ name: String(r.name || '').trim(), qty: Math.max(0, Math.floor(Number(r.qty) || 0)) }))
      .filter(r => r.name)
    const rackSum = rackRows.reduce((s, r) => s + r.qty, 0)
    if (!tanpaStokForm && !adminGudang && rackRows.length > 0 && rackSum !== stockNum) {
      toast({ title: 'Jumlah rak tidak sama dengan stok', description: `Total rak ${rackSum}, stok ${stockNum}. Sesuaikan rak atau pakai "Samakan dengan stok".`, variant: 'destructive' })
      return
    }
    const finalRacks = tanpaStokForm ? [{ name: 'Rak Utama', qty: 0 }] : (adminGudang && old ? (old.racks || [{ name: 'Rak Utama', qty: stockNum }]) : (rackRows.length > 0 ? normalizeRacks({ racks: rackRows, stock: stockNum }) : [{ name: 'Rak Utama', qty: stockNum }]))
    const fields = {
      name: form.name, price: +form.price, stock: stockNum, minStock: tanpaStokForm ? 0 : (+form.minStock || 0),
      trackStock: !tanpaStokForm, stockMode: tanpaStokForm ? 'tanpa-stok' : 'berstok',
      ...(tanpaStokForm && buyPriceNum > 0 ? { modalPerPorsi: buyPriceNum } : {}),
      ...(cleanVariants.length ? { variants: cleanVariants } : {}),
      // Harga beli (buyPrice) = fallback AVCO/HPP bila belum ada riwayat
      // pembelian (inventory.js getAverageCost); diskon % dipakai effPrice;
      // harga grosir per produk mengalahkan pricelist Grosir global di Kasir
      // (businessMode.js lineUnitPrice). Kosong = tidak disimpan.
      ...(buyPriceNum > 0 ? { buyPrice: buyPriceNum } : {}),
      ...(discountNum > 0 ? { discount: discountNum } : { discount: 0 }),
      ...(wholesaleNum > 0 ? { wholesalePrice: wholesaleNum } : {}),
      racks: finalRacks,
      ...(form.photo ? { photo: form.photo } : {}),
      ...(form.barcode?.trim() ? { barcode: form.barcode.trim() } : {}),
      ...(form.sku?.trim() ? { sku: form.sku.trim() } : {}),
      ...(form.category?.trim() ? { category: form.category.trim() } : {}),
      ...(form.description?.trim() ? { description: form.description.trim() } : {}),
      unit: form.unit?.trim() || 'pcs',
      ...(lengthM > 0 ? { lengthM } : {}), ...(widthM > 0 ? { widthM } : {}),
      ...(rentalRate > 0 ? { rentalRate } : {}), ...(rentalDeposit > 0 ? { rentalDeposit } : {}),
    }
    if (editingId) {
      // Merge di atas data lama — tapi field opsional yang sengaja
      // dikosongkan di form (mis. Hapus foto) harus ikut terhapus, bukan
      // tertinggal dari data lama.
      const merged = { ...old, ...fields, id: editingId }
      // S9: harga/modal/diskon produk lama hanya Admin utama.
      if (adminGudang) {
        for (const k of ['price', 'buyPrice', 'modalPerPorsi', 'discount', 'wholesalePrice', 'trackStock', 'stockMode'])
          if (k in old) merged[k] = old[k]; else delete merged[k]
        if (Array.isArray(merged.variants)) merged.variants = merged.variants.map(v => {
          const ov = variantsOf(old).find(x => x.id === v.id)
          if (!ov) return v
          const out = { ...v }
          for (const k of ['price', 'buyPrice', 'modalPerPorsi'])
            if (k in ov) out[k] = ov[k]; else delete out[k]
          return out
        })
      }
      if (!form.photo) delete merged.photo
      delete merged.photoUrl // sisa lama dibersihkan saat produk disimpan
      if (!form.barcode?.trim()) delete merged.barcode
      if (!form.sku?.trim()) delete merged.sku
      if (!form.category?.trim()) delete merged.category
      if (!form.description?.trim()) delete merged.description
      if (!(buyPriceNum > 0)) { delete merged.buyPrice; delete merged.modalPerPorsi }
      if (!tanpaStokForm) delete merged.modalPerPorsi
      if (tanpaStokForm) { delete merged.damagedStock; delete merged.damagedBranchStock; merged.branchStock = {} }
      if (!(wholesaleNum > 0)) delete merged.wholesalePrice
      if (!(lengthM > 0)) delete merged.lengthM
      if (!(widthM > 0)) delete merged.widthM
      if (!(rentalRate > 0)) delete merged.rentalRate
      if (!(rentalDeposit > 0)) delete merged.rentalDeposit
      if (!cleanVariants.length) delete merged.variants
      // Stok per cabang dipertahankan; selisih edit masuk cabang aktif
      // admin, atau cabang ditetapkan untuk Admin Gudang. Produk tanpa
      // stok: semua cabang 0. Admin Gudang: stok varian/produk yang
      // diedit adalah stok cabang dia; cabang lain dipertahankan utuh.
      const bid = adminGudang ? cabangSaya?.id : activeBranch(fresh)?.id
      if (tanpaStokForm) {
        merged.stock = 0; merged.branchStock = {}
        if (cleanVariants.length) merged.variants = cleanVariants.map(v => ({ ...v, stock: 0, branchStock: {} }))
      } else if (cleanVariants.length) merged.variants = cleanVariants.map(v=>{const ov=variantsOf(old).find(x=>x.id===v.id);const base=ov?{...v,branchStock:ov.branchStock||{},...(ov.damagedStock?{damagedStock:ov.damagedStock}:{}),...(ov.damagedBranchStock?{damagedBranchStock:ov.damagedBranchStock}:{})}:{...v,branchStock:{}};const targetCabang = adminGudang ? v.stock : null;const delta = adminGudang ? targetCabang - (ov?.branchStock?.[bid] || 0) : v.stock-(ov?.stock||0);return applyBranchDelta(base,bid,delta).item})
      else if (adminGudang) merged.branchStock = applyBranchDelta({...old,branchStock:old.branchStock||{}},bid,stockNum-(old.branchStock?.[bid]||0)).item.branchStock
      else merged.branchStock = applyBranchDelta({...old,branchStock:old.branchStock||{}},bid,stockNum-productStock(old)).item.branchStock
      if (!tanpaStokForm) merged.stock = cleanVariants.length ? merged.variants.reduce((a,v)=>a+v.stock,0) : Object.values(merged.branchStock||{}).reduce((a,b)=>a+b,0)
      // Perubahan stok edit dicatat sebagai move di Log Barang lewat
      // applyStockChanges (TK1-C1-F6) — sebelumnya stok ditulis langsung
      // tanpa jejak. Rak hasil form (finalRacks) tetap dipakai; delta
      // hanya dipakai untuk mencatat move stok lama → baru.
      let base = fresh
      const stockDelta = tanpaStokForm ? 0 : (adminGudang ? stockNum - (cleanVariants.length ? productBranchStock(old, bid) : (old.branchStock?.[bid] || 0)) : stockNum - productStock(old))
      if (stockDelta !== 0) {
        try {
          base = applyStockChanges(fresh, [{ productId: editingId, qty: stockDelta, type: 'adjustment', ref: editingId, auditEntity: 'produk', auditEntityId: editingId, note: 'Ubah stok di Inventaris' }], { branchId: bid })
        } catch (err) {
          // TK2-C1-F1: pencatatan move gagal = simpan DIBATALKAN. Sebelumnya
          // catch hanya console.warn lalu stok tetap disimpan tanpa jejak
          // move di Log Barang. Form tetap terbuka supaya bisa coba lagi.
          toast({ title: 'Gagal mencatat perubahan stok', description: `Perubahan tidak disimpan: ${err?.message || 'pencatatan stok gagal'}. Coba simpan lagi.`, variant: 'destructive' })
          return
        }
      }
      // applyStockChanges menulis move lewat loadDB/saveDB segar — gabung
      // ulang supaya saveDB di bawah tidak menimpa move yang baru dicatat.
      const next = { ...base, products: base.products.map(p => p.id === editingId ? merged : p), tk_stock_moves: getStockMoves() }
      saveDB(next); setDb(next); resetForm()
      logAction({
        action: 'ubah', entity: 'produk', entityId: editingId,
        detail: `Produk "${fields.name}" diubah · harga ${rp(fields.price)} · stok ${fields.stock}`,
        before: { name: old.name, price: old.price, stock: old.stock },
        after: { name: fields.name, price: fields.price, stock: fields.stock },
      })
      toast({ title: 'Produk diubah', description: fields.name })
      setSaveState('sukses'); await new Promise(r => setTimeout(r, 700))
      return
    }
    const bidNew = adminGudang ? cabangSaya?.id : activeBranch(fresh)?.id
    const produk = { ...fields, id: 'p' + Date.now(),
      ...(tanpaStokForm
        ? { stock: 0, branchStock: {}, ...(cleanVariants.length ? { variants: cleanVariants.map(v => ({ ...v, stock: 0, branchStock: {} })) } : {}) }
        : cleanVariants.length ? { variants: cleanVariants.map(v=>applyBranchDelta({...v,branchStock:{}},bidNew,v.stock).item) } : { branchStock: stockNum>0?{[bidNew]:stockNum}:{} }) }
    const next = { ...fresh, products: [...fresh.products, produk] }
    saveDB(next); setDb(next); resetForm()
    logAction({
      action: 'buat', entity: 'produk', entityId: produk.id,
      detail: `Produk "${produk.name}" ditambah · harga ${rp(produk.price)} · stok ${produk.stock}`,
      before: null, after: { name: produk.name, price: produk.price, stock: produk.stock, minStock: produk.minStock },
    })
    toast({ title: 'Produk ditambah', description: produk.name })
    setSaveState('sukses'); await new Promise(r => setTimeout(r, 700))
  }
  const startEdit = p => {
    setEditingId(p.id)
    setFormVariants(variantsOf(p).map(v => ({ id: v.id, name: v.name, sku: v.sku || '', price: String(v.price ?? ''), buyPrice: (v.modalPerPorsi ?? v.buyPrice) != null ? String(v.modalPerPorsi ?? v.buyPrice) : '', stock: String(adminGudang ? (v.branchStock?.[cabangSaya?.id] || 0) : (v.stock ?? '')) })))
    setFormRacks(normalizeRacks(p).map(r => ({ name: r.name, qty: String(r.qty) })))
    setForm({
      name: p.name || '', price: String(p.price ?? ''), buyPrice: p.buyPrice != null ? String(p.buyPrice) : '', modalPerPorsi: (p.modalPerPorsi ?? p.buyPrice) != null ? String(p.modalPerPorsi ?? p.buyPrice) : '', stockMode: tanpaStok(p) ? 'tanpa-stok' : 'berstok', discount: p.discount != null ? String(p.discount) : '', wholesalePrice: p.wholesalePrice != null ? String(p.wholesalePrice) : '', stock: String(adminGudang ? productBranchStock(p, cabangSaya?.id) : productStock(p)), minStock: String(p.minStock ?? ''),
      lengthM: p.lengthM != null ? String(p.lengthM).replace('.', ',') : '', widthM: p.widthM != null ? String(p.widthM).replace('.', ',') : '',
      rentalRate: p.rentalRate != null ? String(p.rentalRate) : '', rentalDeposit: p.rentalDeposit != null ? String(p.rentalDeposit) : '',
      photo: p.photo || '', barcode: p.barcode || '', sku: p.sku || '', category: p.category || '',
      description: p.description || '', unit: p.unit || 'pcs',
    })
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' })
  }
  const cancelEdit = () => resetForm()
  // Hapus produk (2026-12-20): konfirmasi menyebut nama + stok, penanda
  // deletedProducts ikut sinkron supaya produk tidak hidup lagi dari
  // perangkat/cloud/backup lama. Riwayat transaksi tetap tersimpan.
  const hapusProduk = p => {
    if (adminGudang) { toast({ title: 'Admin Gudang tidak bisa menghapus produk', description: 'Penghapusan produk berdampak semua cabang — hanya Admin utama.', variant: 'destructive' }); return }
    if (!window.confirm(`Hapus produk "${p.name}"? Stok tercatat ${productStock(p)}. Riwayat transaksi lama tetap tersimpan, produk hilang dari katalog/kasir/etalase.`)) return
    const fresh = loadDB()
    const penanda = [...(Array.isArray(fresh.deletedProducts) ? fresh.deletedProducts : []).filter(e => String(e?.id) !== String(p.id)),
      { id: p.id, name: p.name, at: new Date().toISOString() }]
    const next = { ...fresh, products: fresh.products.filter(x => x.id !== p.id), deletedProducts: penanda }
    saveDB(next); setDb(next)
    if (editingId === p.id) resetForm()
    logAction({ action: 'hapus', entity: 'produk', entityId: p.id,
      detail: `Produk "${p.name}" dihapus`, before: { name: p.name, price: p.price, stock: productStock(p) }, after: null })
    toast({ title: 'Produk dihapus', description: p.name })
  }
  // Foto produk: dikecilkan di browser (productPhoto.js: maks 800px,
  // < ~200 KB) lalu disimpan sebagai data URL di form.photo — baru masuk
  // DB saat form disimpan.
  const unggahFoto = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const dataUrl = await processProductPhotoFile(file)
      setForm(f => ({ ...f, photo: dataUrl }))
      toast({ title: 'Foto siap', description: `Ukuran foto ${Math.round(dataUrl.length / 1024)} KB — simpan form untuk menerapkannya.` })
    } catch (err) {
      toast({ title: 'Foto gagal diproses', description: err.message, variant: 'destructive' })
    }
  }
  const handleScan = (code) => {
    setScanning(false)
    setQ(code) // hasil scan masuk ke kolom pencarian, seperti ketikan manual
  }

  const warehouseName = id => warehouses.find(w => w.id === id)?.name || '—'
  const lotsOf = pid => lots.filter(l => l.productId === pid)
  const skuOf = p => p.sku || p.code || p.barcode || p.id
  const filteredProducts = db.products.filter(p => {
    if (warehouseFilter && (getStockByWarehouse(p.id)[warehouseFilter] || 0) <= 0) return false
    if (!tanpaStok(p) && (adminGudang ? cabangSaya?.id : branchFilter) && productBranchStock(p, adminGudang ? cabangSaya?.id : branchFilter) <= 0 && !(adminGudang && productStock(p) >= 0 && false)) {
      // Admin Gudang tetap melihat produk yang stok cabangnya 0 agar bisa diisi.
      if (!adminGudang) return false
    }
    const s = q.toLowerCase().trim()
    if (!s) return true
    // Cari juga ke barcode / SKU / kategori / deskripsi, bukan cuma nama.
    return p.name.toLowerCase().includes(s) || String(skuOf(p)).toLowerCase().includes(s)
      || (p.barcode || '').toLowerCase().includes(s) || (p.sku || '').toLowerCase().includes(s)
      || (p.category || '').toLowerCase().includes(s) || (p.description || '').toLowerCase().includes(s)
      || variantsOf(p).some(v => v.name.toLowerCase().includes(s) || (v.sku || '').toLowerCase().includes(s))
  })

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto">
      {scanning && <BarcodeScannerModal onScan={handleScan} onClose={()=>setScanning(false)}/>}
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <div className="flex items-center gap-2.5">
          <Icon as={Package} size="lg" className="text-hero" />
          <h1 className="font-disp text-lg md:text-xl font-semibold">Inventori</h1>
        </div>
        {tab === 'produk' && (
        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
          <ShadInput value={q} onChange={e => setQ(e.target.value)} placeholder="Cari produk / SKU..." className="flex-1 min-w-[150px] sm:w-52 md:w-60 h-10 text-sm pl-3.5 rounded-lg" />
          {adminGudang
            ? <Badge variant="secondary">Cabang: {cabangSaya?.name || 'belum ditetapkan'}</Badge>
            : <Select value={branchFilter || '__all__'} onValueChange={v => setBranchFilter(v === '__all__' ? '' : v)}>
            <SelectTrigger className="w-full sm:w-48"><SelectValue placeholder="Semua cabang" /></SelectTrigger>
            <SelectContent><SelectItem value="__all__">Semua cabang (gabungan)</SelectItem>
              {(db.branches||[]).map(b=><SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
            </SelectContent>
          </Select>}
          {!adminGudang && <Select value={(warehouseFilter) || '__all__'} onValueChange={v => setWarehouseFilter((v === '__all__' ? '' : v))}>
            <SelectTrigger className="w-full sm:w-48"><SelectValue placeholder="Semua gudang" /></SelectTrigger>
            <SelectContent>
            <SelectItem value="__all__">Semua gudang</SelectItem>
              {warehouses.map(w=><SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
            </SelectContent>
          </Select>}
          <Button variant="outline" size="sm" onClick={() => setScanning(true)} className="gap-1.5"><Icon as={ScanBarcode} size="sm"/> Scan Barcode</Button>
        </div>
        )}
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4">
          <TabsTrigger value="produk" className="gap-1.5"><Icon as={Package} size="sm" /> Produk</TabsTrigger>
          <TabsTrigger value="log" className="gap-1.5"><Icon as={ArrowLeftRight} size="sm" /> Log Barang</TabsTrigger>
        </TabsList>

        <TabsContent value="produk" className="mt-0">

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-4">
        <div className="bg-white border border-line rounded-xl p-4">
          <div className="text-[11px] text-muted-foreground font-semibold">Total Nilai Persediaan (AVCO)</div>
          <div className="text-lg font-semibold">{rp(totalValue)}</div>
        </div>
        <div className="bg-white border border-line rounded-xl p-4">
          <div className="text-[11px] text-muted-foreground font-semibold">Perlu Reorder (aturan reorder)</div>
          <div className="text-lg font-semibold">{suggestions.length} produk</div>
        </div>
        <div className="bg-white border border-line rounded-xl p-4">
          <div className="text-[11px] text-muted-foreground font-semibold">Lot Mendekati Kedaluwarsa</div>
          <div className="text-lg font-semibold">{expiring.length} lot</div>
        </div>
      </div>

      {suggestions.length > 0 && (
        <Card title="Peringatan stok menipis (dari aturan reorder)">
          <div className="space-y-2">
            {suggestions.map(s => (
              <div key={s.id} className="flex items-center justify-between gap-2 text-[13px]">
                <span className="flex items-center gap-1.5"><Icon as={TriangleAlert} size="sm" className="text-amber-600"/><b>{s.productName}</b> — stok {s.currentStock} (min {s.minQty})</span>
                <span className="text-muted-foreground">Saran pesan: <b className="text-foreground">{s.suggestedQty}</b>{s.supplierName ? ` · ${s.supplierName}` : ''}</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card title="Daftar produk">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Produk</TableHead><TableHead>Harga</TableHead>{isPrint && <TableHead>Dimensi</TableHead>}{isRental && <TableHead>Sewa</TableHead>}<TableHead>Stok</TableHead><TableHead>Gudang</TableHead><TableHead>Lot / Kedaluwarsa</TableHead><TableHead>Nilai Stok (AVCO)</TableHead><TableHead>Status</TableHead><TableHead>Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredProducts.map(p => {
              const pLots = lotsOf(p.id)
              const byWh = getStockByWarehouse(p.id)
              const rule = rules.find(r => r.productId === p.id)
              const minQty = rule ? rule.minQty : (p.minStock || 0)
              const pVariants = variantsOf(p)
              const pStockTotal = productStock(p)
              const priceRange = variantPriceRange(p)
              const low = pStockTotal <= minQty
              // Stok per rak (2026-11-30): rincian rak dihitung dari p.racks;
              // drift = jumlah rak != stok global (data lama/rusak) ditampilkan.
              const racks = normalizeRacks(p)
              const rackSum = rackTotal(racks)
              const rackDrift = rackSum - pStockTotal
              // Foto tampil: ProductPhoto (photo > emoji, fallback saat gagal muat).
              return (
                <TableRow key={p.id}>
                  <TableCell>
                    <div className="flex items-start gap-2.5">
                      <ProductPhoto product={p}
                        imgClassName="h-10 w-10 shrink-0 rounded-lg border border-line bg-white object-cover"
                        fallbackClassName="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-slate-100 text-xl dark:bg-slate-800" />
                      <div className="min-w-0">
                        <b className="block leading-tight">{p.name}</b>
                        <span className="block text-[11px] text-muted-foreground">SKU: {skuOf(p)}{p.barcode ? ` · Barcode: ${p.barcode}` : ''}</span>
                        {p.category && <span className="block text-[11px] text-muted-foreground">Kategori: {p.category}</span>}
                        {p.unit && p.unit !== 'pcs' && <span className="block text-[11px] text-muted-foreground">Satuan: {p.unit}</span>}
                        {tanpaStok(p) && <span className="mt-0.5 inline-flex rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">Tanpa stok · dibuat saat dipesan</span>}
                        {pVariants.length > 0 && <span className="block text-[11px] font-semibold text-hero">{pVariants.length} varian: {pVariants.map(v => tanpaStok(p) ? v.name : `${v.name} (${v.stock})`).join(' · ')}</span>}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>{priceRange && priceRange.min !== priceRange.max ? `${rp(priceRange.min)} – ${rp(priceRange.max)}` : rp(priceRange ? priceRange.min : effPrice(p))}{p.discount > 0 && <s className="text-muted-foreground text-[11px] ml-1.5">{rp(p.price)}</s>}{p.lengthM && p.widthM ? <span className="text-muted-foreground text-[11px]"> /m²</span> : ''}{(p.buyPrice > 0 || p.wholesalePrice > 0) && <span className="block text-[11px] text-muted-foreground">{p.buyPrice > 0 ? `${tanpaStok(p) ? 'Modal/porsi' : 'Beli'} ${rp(p.modalPerPorsi ?? p.buyPrice)}` : ''}{p.buyPrice > 0 && p.wholesalePrice > 0 ? ' · ' : ''}{p.wholesalePrice > 0 ? `Grosir ${rp(p.wholesalePrice)}` : ''}</span>}</TableCell>
                  {isPrint && <TableCell>{p.lengthM && p.widthM ? <span>{String(p.lengthM).replace('.', ',')} × {String(p.widthM).replace('.', ',')} m</span> : <span className="text-muted-foreground text-[12px]">—</span>}</TableCell>}
                  {isRental && <TableCell>{p.rentalRate > 0 ? <span>{rp(p.rentalRate)}/hari{p.rentalDeposit > 0 ? <> · dep {rp(p.rentalDeposit)}</> : ''}</span> : <span className="text-muted-foreground text-[12px]">Tidak disewakan</span>}</TableCell>}
                  <TableCell>
                    {tanpaStok(p)
                      ? <><b>—</b><span className="block text-[11px] text-muted-foreground">Tanpa stok (cafe/restaurant)</span></>
                      : <><b>{adminGudang ? productBranchStock(p, cabangSaya?.id) : pStockTotal}</b>{pVariants.length > 0 && <span className="text-[11px] text-muted-foreground"> {adminGudang ? 'di cabang Anda' : `total ${pVariants.length} varian`}</span>}
                    <span className="block text-[11px] text-muted-foreground">{adminGudang ? `${cabangSaya?.name || 'Cabang'}: ${productBranchStock(p, cabangSaya?.id)}` : (db.branches||[]).map(b=>`${b.name}: ${productBranchStock(p,b.id)}`).join(' · ')}</span>
                    {!adminGudang && <span className="block text-[11px] text-muted-foreground">{racksToText(racks)}</span>}</>}
                    {damagedStockOf(p) > 0 && <span className="mt-0.5 inline-flex items-center gap-1 rounded-md bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700">Stok rusak: {damagedStockOf(p)} (tidak dijual)</span>}
                    {rackDrift !== 0 && (
                      <span className="mt-0.5 inline-flex items-center gap-1 rounded-md bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                        <Icon as={TriangleAlert} size="sm" /> Selisih rak {rackDrift > 0 ? '+' : ''}{rackDrift}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    {pLots.length === 0
                      ? <span className="text-muted-foreground text-[12px]">Belum ada lot</span>
                      : Object.entries(byWh).map(([wid, qty]) => (
                          <div key={wid} className="text-[12px]">{warehouseName(wid)}: <b>{qty}</b></div>
                        ))}
                  </TableCell>
                  <TableCell>
                    {pLots.length === 0
                      ? <span className="text-muted-foreground text-[12px]">—</span>
                      : pLots.slice(0, 3).map(l => {
                          const exp = l.expiryDate ? new Date(l.expiryDate) : null
                          const daysLeft = exp ? Math.ceil((exp - new Date()) / 86400000) : null
                          const warn = daysLeft !== null && daysLeft <= 30
                          return (
                            <div key={l.id} className="text-[12px]">
                              {l.lotNumber}{l.serialNumber ? ` / SN ${l.serialNumber}` : ''} · {l.qty}
                              {exp && <span className={warn ? 'text-red-600 font-semibold' : 'text-muted-foreground'}> · exp {exp.toLocaleDateString('id-ID')}{warn ? ` (${daysLeft < 0 ? 'kedaluwarsa' : daysLeft + ' hari lagi'})` : ''}</span>}
                            </div>
                          )
                        })}
                    {pLots.length > 3 && <div className="text-[11px] text-muted-foreground">+{pLots.length - 3} lot lagi</div>}
                  </TableCell>
                  <TableCell>{rp(getProductStockValue(p.id, db))}</TableCell>
                  <TableCell>{tanpaStok(p) ? <Badge variant="success">Dibuat saat dipesan</Badge> : low ? <Badge variant="destructive" className="gap-1"><Icon as={TriangleAlert} size="sm" strokeWidth={1.5}/> Restock</Badge> : <Badge variant="success" className="gap-1"><Icon as={CheckCircle2} size="sm" strokeWidth={1.5}/> Aman</Badge>}</TableCell>
                  <TableCell className="whitespace-nowrap"><div className="flex flex-nowrap gap-1.5"><Button variant="outline" size="sm" className="gap-1" onClick={() => startEdit(p)}><Icon as={Pencil} size="sm" strokeWidth={1.5} /> Ubah</Button>{!adminGudang && <Button variant="outline" size="sm" className="gap-1 text-red-600 hover:text-red-700" onClick={() => hapusProduk(p)}><Icon as={X} size="sm" strokeWidth={1.5} /> Hapus</Button>}</div></TableCell>
                </TableRow>
              )
            })}
            {filteredProducts.length === 0 && (
              <TableRow><TableCell colSpan={isPrint || isRental ? 9 : 8} className="text-center text-muted-foreground text-[13px] py-6">{q ? `Tidak ada produk cocok "${q}".` : 'Tidak ada produk di gudang ini.'}</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
      <form onSubmit={save} className="mt-4 bg-white border border-line rounded-xl p-5" noValidate>
        <div className="text-[13px] font-semibold mb-3">{editingId ? `Ubah produk: ${form.name || ''}` : 'Tambah produk'}</div>
        <div className="form-grid">
        <div className="field-row">
          <Label className="field-label">Foto</Label>
          <div className="flex min-w-0 flex-col gap-1">
          <div className="flex items-center gap-2">
            {form.photo
              ? <img src={form.photo} alt="Foto produk" className="h-14 w-14 rounded-lg border border-line bg-white object-cover" />
              : <span className="flex h-14 w-14 items-center justify-center rounded-lg border border-line bg-slate-100 text-2xl dark:bg-slate-800" role="img" aria-label="Tanpa foto">📦</span>}
            <div className="flex flex-col gap-1">
              <Button type="button" variant="outline" size="sm" className="gap-1" onClick={() => photoInputRef.current?.click()}><Icon as={Upload} size="sm" strokeWidth={1.5} /> {form.photo ? 'Ganti foto' : 'Unggah foto'}</Button>
              {form.photo && <Button type="button" variant="outline" size="sm" className="gap-1" onClick={() => setForm(f => ({ ...f, photo: '' }))}><Icon as={X} size="sm" strokeWidth={1.5} /> Hapus foto</Button>}
            </div>
            <input ref={photoInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={unggahFoto} aria-label="Pilih foto produk" />
          </div>
          {form.photo ? <span className="text-[11px] font-semibold text-emerald-700">Tersimpan di database toko</span> : null}
          <span className="text-[11px] text-muted-foreground">Maks 2 MB, dikecilkan otomatis (&lt; ~200 KB). Tanpa foto memakai emoji.</span>
          </div>
        </div>
        <Input id="produk-name" label="Nama" value={form.name} onChange={e => setForm({...form, name: e.target.value})} onBlur={() => setFormTersentuh(t => ({ ...t, name: true }))} error={formGalatTampil('name')}/>
        <Input id="produk-price" label="Harga Jual (Rp)" type="text" inputMode="numeric" autoComplete="off" value={formatRibuan(form.price)} onChange={e => setForm({...form, price: digitSaja(e.target.value)})} onBlur={() => setFormTersentuh(t => ({ ...t, price: true }))} error={formGalatTampil('price')} placeholder="cth: 25.000"/>
        <div className="field-row">
          <Label className="field-label" htmlFor="produk-stock-mode">Jenis stok</Label>
          <div className="flex min-w-0 flex-col gap-1">
            <Select value={form.stockMode} onValueChange={v => setForm({ ...form, stockMode: v })}>
              <SelectTrigger id="produk-stock-mode" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="berstok">Berstok (inventory)</SelectItem>
                <SelectItem value="tanpa-stok">Tanpa stok — dibuat sendiri (Cafe/Restaurant)</SelectItem>
              </SelectContent>
            </Select>
            <span className="text-[11px] text-muted-foreground">{formTanpaStok ? 'Dibuat saat dipesan: tidak wajib inventory, stok tidak berkurang/tidak negatif, tetap bisa dijual. Isi modal per porsi untuk HPP & laba.' : 'Stok berkurang saat terjual dan tercatat di inventory/opname.'}</span>
          </div>
        </div>
        {formTanpaStok
          ? <Input label="Modal/HPP per porsi (Rp)" type="text" inputMode="numeric" autoComplete="off" value={formatRibuan(form.modalPerPorsi)} onChange={e => setForm({...form, modalPerPorsi: digitSaja(e.target.value)})} placeholder="cth: 8.000 per porsi"/>
          : <Input label="Harga Beli (Rp)" type="text" inputMode="numeric" autoComplete="off" value={formatRibuan(form.buyPrice)} onChange={e => setForm({...form, buyPrice: digitSaja(e.target.value)})} placeholder="Untuk HPP / laba"/>}
        <Input label="Diskon (%)" type="number" min="0" max="100" value={form.discount} onChange={e => setForm({...form, discount: e.target.value})} placeholder="0"/>
        <Input label="Harga Grosir (Rp)" type="text" inputMode="numeric" autoComplete="off" value={formatRibuan(form.wholesalePrice)} onChange={e => setForm({...form, wholesalePrice: digitSaja(e.target.value)})} placeholder="Kosong = ikut pricelist Grosir"/>
        {!formTanpaStok && <Input label={variantRowsFilled.length ? 'Stok total (gabungan varian)' : (adminGudang ? `Stok cabang ${cabangSaya?.name || 'Anda'}` : 'Stok')} type="number" min="0" value={variantRowsFilled.length ? formVariantStock : form.stock} onChange={e => setForm({...form, stock: e.target.value})} disabled={variantRowsFilled.length > 0} required/>}
        {!formTanpaStok && <Input label="Min. stok" type="number" value={form.minStock} onChange={e => setForm({...form, minStock: e.target.value})}/>}
        <Input label="Barcode" value={form.barcode} onChange={e => setForm({...form, barcode: e.target.value})} placeholder="Scan / ketik barcode"/>
        <Input label="SKU" value={form.sku} onChange={e => setForm({...form, sku: e.target.value})} placeholder="cth: KPA-001"/>
        <Input label="Kategori" value={form.category} onChange={e => setForm({...form, category: e.target.value})} list="kategori-list" placeholder="cth: Minuman"/>
        <datalist id="kategori-list">{categories.map(c => <option key={c} value={c} />)}</datalist>
        <Input label="Satuan" value={form.unit} onChange={e => setForm({...form, unit: e.target.value})} placeholder="pcs"/>
        <label className="field-row w-full">
          <Label className="field-label">Deskripsi</Label>
          <Textarea value={form.description} onChange={e => setForm({...form, description: e.target.value})} rows={4} placeholder="Deskripsi singkat produk (tampil di toko online)" className="min-h-[96px] resize-y" />
        </label>
        {/* Varian produk (ukuran/warna): tiap varian punya SKU, harga, dan
            stok sendiri. Stok total produk = gabungan stok varian; Kasir
            dan toko online memilih varian. Kosongkan semua baris untuk
            produk tanpa varian (perilaku lama). */}
        <div className="w-full rounded-xl border border-line bg-slate-50 dark:bg-slate-900 p-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="form-label">Varian produk (ukuran / warna)</span>
            {variantRowsFilled.length > 0 && <span className="text-[12px] font-semibold text-emerald-700">{variantRowsFilled.length} varian · stok total {formVariantStock}</span>}
          </div>
          {formVariants.length === 0 && <p className="text-[11px] text-muted-foreground mt-1">Tanpa varian — stok dan harga dari kolom produk di atas. Tambah varian bila produk punya ukuran/warna dengan harga atau stok berbeda.</p>}
          {formVariants.map((v, i) => (
            <div key={v.id || i} className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.8fr)_auto] md:items-end">
              <label className="flex min-w-0 flex-col gap-1.5">
                <span className="form-label">Nama varian</span>
                <ShadInput value={v.name} placeholder="cth: Ukuran M / Biru" onChange={e => setFormVariants(vs => vs.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} className="h-9 text-[13px]" />
              </label>
              <label className="flex min-w-0 flex-col gap-1.5">
                <span className="form-label">SKU varian</span>
                <ShadInput value={v.sku} placeholder="cth: KPA-M" onChange={e => setFormVariants(vs => vs.map((x, j) => j === i ? { ...x, sku: e.target.value } : x))} className="h-9 text-[13px]" />
              </label>
              <label className="flex min-w-0 flex-col gap-1.5">
                <span className="form-label">Harga (Rp)</span>
                <ShadInput type="text" inputMode="numeric" autoComplete="off" value={formatRibuan(v.price)} placeholder="Kosong = harga produk" onChange={e => setFormVariants(vs => vs.map((x, j) => j === i ? { ...x, price: digitSaja(e.target.value) } : x))} className="h-9 text-[13px]" />
              </label>
              <label className="flex min-w-0 flex-col gap-1.5">
                <span className="form-label">{formTanpaStok ? 'Modal/porsi varian (Rp)' : 'Harga beli (Rp)'}</span>
                <ShadInput type="text" inputMode="numeric" autoComplete="off" value={formatRibuan(v.buyPrice)} placeholder="Untuk HPP" onChange={e => setFormVariants(vs => vs.map((x, j) => j === i ? { ...x, buyPrice: digitSaja(e.target.value) } : x))} className="h-9 text-[13px]" />
              </label>
              {!formTanpaStok && <label className="flex min-w-0 flex-col gap-1.5">
                <span className="form-label">{adminGudang ? 'Stok varian cabang Anda' : 'Stok varian'}</span>
                <ShadInput type="number" min="0" value={v.stock} placeholder="0" onChange={e => setFormVariants(vs => vs.map((x, j) => j === i ? { ...x, stock: e.target.value } : x))} className="h-9 text-[13px]" />
              </label>}
              <Button type="button" variant="ghost" size="sm" className="h-9 w-9 p-0" title="Hapus varian" aria-label={`Hapus varian ${v.name || i + 1}`} onClick={() => setFormVariants(vs => vs.filter((_, j) => j !== i))}><Icon as={X} size="sm" strokeWidth={1.5} /></Button>
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => setFormVariants(vs => [...vs, { id: `var-${Date.now().toString(36)}-${vs.length + 1}`, name: '', sku: '', price: '', buyPrice: '', stock: '' }])}>+ Tambah varian</Button>
          {variantRowsFilled.length > 0 && <p className="text-[11px] text-muted-foreground mt-1">{formTanpaStok ? 'Varian tanpa stok: harga + modal per porsi tiap varian, stok tidak dicatat.' : `Stok total produk mengikuti gabungan stok varian (${formVariantStock}); jumlah rak di bawah harus sama dengan total itu.`} Diskon % produk tetap berlaku ke harga varian.</p>}
        </div>
        {/* Stok per rak (2026-11-30): rincian letak stok. Stok global tetap
            sumber kebenaran; jumlah rak harus sama dengan Stok. */}
        {adminGudang && !formTanpaStok && <p className="w-full text-[11px] text-muted-foreground">Rak global hanya diubah Admin utama. Stok yang Anda ubah hanya cabang {cabangSaya?.name || 'Anda'}; cabang lain tidak berubah.</p>}
        {!formTanpaStok && !adminGudang && <div className="w-full min-w-0 overflow-hidden rounded-xl border border-line bg-slate-50 dark:bg-slate-900 p-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <Label>Stok per rak</Label>
            <div className="flex items-center gap-2">
              <span className={`text-[12px] font-semibold ${formRackSum === formStockNum ? 'text-emerald-700' : 'text-red-600'}`}>
                Total rak: {formRackSum} / Stok: {formStockNum}
              </span>
              <Button type="button" variant="outline" size="sm" onClick={samakanRakDenganStok}>Samakan dengan stok</Button>
            </div>
          </div>
          {formRacks.map((r, i) => (
            <div key={i} className="mt-2 grid w-full min-w-0 grid-cols-[minmax(0,1fr)_6rem_2.25rem] items-center gap-2">
              <ShadInput value={r.name} placeholder="Nama rak (cth: Rak A)" aria-label="Nama rak" onChange={e => setFormRacks(rs => rs.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} className="min-w-0 h-9 text-[13px]" />
              <ShadInput type="number" min="0" value={r.qty} placeholder="Qty" aria-label="Qty rak" onChange={e => setFormRacks(rs => rs.map((x, j) => j === i ? { ...x, qty: e.target.value } : x))} className="min-w-0 h-9 text-[13px]" />
              <Button type="button" variant="ghost" size="sm" className="h-9 w-9 shrink-0 p-0" disabled={Math.max(0, Math.floor(Number(r.qty) || 0)) > 0} title={Math.max(0, Math.floor(Number(r.qty) || 0)) > 0 ? 'Rak berisi stok tidak bisa dihapus — pindahkan dulu isinya ke rak lain' : 'Hapus rak'} aria-label="Hapus rak" onClick={() => setFormRacks(rs => rs.filter((_, j) => j !== i))}><Icon as={X} size="sm" strokeWidth={1.5} /></Button>
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => setFormRacks(rs => [...rs, { name: '', qty: '' }])}>+ Tambah rak</Button>
          {formRackSum !== formStockNum && <p className="text-[12px] text-red-600 font-semibold mt-2">Jumlah rak ({formRackSum}) harus sama dengan stok ({formStockNum}). Sesuaikan rak atau pakai "Samakan dengan stok".</p>}
          <p className="text-[11px] text-muted-foreground mt-1">Stok global tetap {formStockNum} — rak hanya menunjukkan di mana barang itu berada. Penjualan mengurangi rak pertama yang masih berisi; barang masuk ditambah ke rak pertama.</p>
        </div>}
        {isPrint && <>
          <Input label="Panjang (m)" type="text" inputMode="decimal" value={form.lengthM} onChange={e => setForm({...form, lengthM: e.target.value})} />
          <Input label="Lebar (m)" type="text" inputMode="decimal" value={form.widthM} onChange={e => setForm({...form, widthM: e.target.value})} />
        </>}
        {isRental && !formTanpaStok && <>
          <Input label="Tarif sewa /hari (Rp)" type="text" inputMode="numeric" autoComplete="off" value={formatRibuan(form.rentalRate)} onChange={e => setForm({...form, rentalRate: digitSaja(e.target.value)})} />
          <Input label="Deposit (Rp)" type="text" inputMode="numeric" autoComplete="off" value={formatRibuan(form.rentalDeposit)} onChange={e => setForm({...form, rentalDeposit: digitSaja(e.target.value)})} />
        </>}
        <div className="w-full flex flex-wrap gap-2">
          <Button size="sm" type="submit" disabled={saveState !== ''} aria-busy={saveState === 'proses'} className={`gap-1.5 ${saveState === 'sukses' ? 'bg-emerald-700 text-white hover:bg-emerald-700' : ''}`}>{saveState === 'sukses' ? <><Icon as={Check} size="sm" strokeWidth={2}/> Tersimpan</> : saveState === 'proses' ? <><Icon as={Loader2} size="sm" strokeWidth={1.5} className="animate-spin"/> Menyimpan…</> : <><Icon as={PackagePlus} size="sm" strokeWidth={1.5}/> {editingId ? 'Simpan perubahan' : 'Tambah produk'}</>}</Button>
          {editingId && <Button size="sm" type="button" variant="outline" onClick={cancelEdit}>Batal</Button>}
        </div>
        </div>
      </form>
      <p className="text-[11px] text-muted-foreground mt-3 flex items-center gap-1.5"><Icon as={Warehouse} size="sm"/> Kelola gudang, lokasi & pindah stok di halaman Gudang. <Icon as={Clock} size="sm"/> Lot & kedaluwarsa di halaman Lot.</p>
        </TabsContent>

        <TabsContent value="log" className="mt-0">
          <p className="text-[13px] text-muted-foreground mb-4">Setiap barang masuk & keluar tercatat di sini — siapa yang menambah, mengirim, mengubah, atau memindahkan barang, lengkap dengan stok lama → baru dan dokumennya.</p>
          <StockMovesList compact />
          <p className="text-[12px] text-muted-foreground mt-3">Lihat tampilan lengkap dengan statistik di halaman <Link to="/admin/jejak-stok" className="text-blue-600 underline font-semibold">Jejak Stok</Link>.</p>
        </TabsContent>
      </Tabs>
    </div>
  )
}
// Field form berlabel bersama (dipakai 26 halaman): lebar 176px, tinggi
// 40px — sama dengan SelectTrigger. className pemanggil digabung (cn),
// bukan menimpa, supaya ukuran/warna dasar tidak hilang.
export function Input({label, className, error, id, ...props}) {
  // error opsional: pesan merah per-field + aria-invalid/describedby.
  // Tanpa error perilaku lama persis (dipakai banyak halaman).
  const errId = id && error ? `err-${id}` : undefined
  const aria = error ? { 'aria-invalid': true, 'aria-describedby': errId } : {}
  if (!label) return <ShadInput id={id} className={cn("w-full max-w-full", className)} {...aria} {...props}/>
  return (
    <label className="field-row">
      <Label className="field-label" htmlFor={id}>{label}</Label>
      <ShadInput id={id} className={cn("w-full max-w-full", className)} {...aria} {...props}/>
      {error && <p id={errId} className="mt-1 text-[12px] font-medium text-red-600">{error}</p>}
    </label>
  )
}
