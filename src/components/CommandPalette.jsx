// Command palette global (Ctrl+K) — pola dari prototipe referensi
// (modal ~600px, hasil berkategori, footer pintasan), tapi DATA ASLI:
// menu dari MENU_FLAT, produk + karyawan dari localStorage (loadDB).
// Dibuka dari AdminLayout (tombol topbar + Ctrl/Cmd+K), ditutup ESC.
import { useState, useEffect, useMemo, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, ScanBarcode } from 'lucide-react'
import { loadDB, rp } from '../lib/store.js'
import { MENU_FLAT } from '../lib/menu.js'
import { BarcodeScannerModal } from './BarcodeScannerModal.jsx'
import { terapkanAsalTombol } from '../lib/motion.js'
import { toast } from '@/components/ui/use-toast.jsx'
import { tanpaStok } from '../lib/variants.js'

// SKU produk: pakai sku/code/barcode bila ada (produk baru), kalau tidak id.
export function productSku(p) {
  return p.sku || p.code || p.barcode || p.id
}

export default function CommandPalette({ open, onClose, menuItems = null, roleLabel = 'Admin', posPath = '/admin/pos', showEmployees = true, canViewInventory = true, inventoryPath = '/admin/inventori' }) {
  const MENU_SOURCE = menuItems || MENU_FLAT
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [sel, setSel] = useState(0)
  const [db, setDb] = useState(null)
  const [scanning, setScanning] = useState(false)
  const inputRef = useRef(null)
  const listRef = useRef(null)

  // Muat data asli tiap kali dibuka + fokus ke input
  useEffect(() => {
    if (open) {
      try { setDb(loadDB()) } catch { setDb({ products: [], employees: [] }) }
      setQuery('')
      setSel(0)
      setTimeout(() => inputRef.current?.focus(), 30)
    }
  }, [open ])

  const results = useMemo(() => {
    if (!db) return { menus: [], products: [], employees: [], flat: [] }
    const q = query.toLowerCase().trim()
    const menus = MENU_SOURCE.filter(m => !q || m.label.toLowerCase().includes(q)).slice(0, 5)
    const products = (db.products || []).filter(p => {
      if (!q) return true
      const sku = String(productSku(p)).toLowerCase()
      return p.name.toLowerCase().includes(q) || sku.includes(q)
    }).slice(0, q ? 5 : 3)
    const employees = (!q || !showEmployees) ? [] : (db.employees || []).filter(e =>
      e.name.toLowerCase().includes(q) || (e.role || '').toLowerCase().includes(q)
    ).slice(0, 4)
    const flat = [
      ...menus.map(m => ({ kind: 'menu', key: 'm:' + m.path + m.label, data: m })),
      ...products.map(p => ({ kind: 'product', key: 'p:' + p.id, data: p })),
      ...employees.map(e => ({ kind: 'employee', key: 'e:' + e.id, data: e })),
    ]
    return { menus, products, employees, flat }
  }, [db, query])

  const empty = results.flat.length === 0

  // Reset pilihan saat hasil berubah
  useEffect(() => { setSel(0) }, [query])

  // ESC menutup palette
  useEffect(() => {
    if (!open) return
    const onKey = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  // Jaga baris terpilih tetap terlihat
  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${sel}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [sel])

  const goMenu = m => { onClose(); navigate(m.path) }
  const goPos = p => {
    // POS membaca ?add=<id> saat param berubah dan menambahkannya ke
    // keranjang (param langsung dibersihkan supaya refresh tidak menambah
    // lagi). Bila sesi kasir belum dibuka, POS menolak dengan toast.
    onClose(); navigate(posPath + '?add=' + encodeURIComponent(p.id))
  }
  const goStock = p => { onClose(); navigate(`${inventoryPath}?q=${encodeURIComponent(productSku(p))}`) }
  const goEmployee = () => { onClose(); navigate('/admin/pegawai') }

  // Scan barcode dari palette: cocok persis barcode/code/SKU (pola POS
  // handleScan), lalu navigasi role-aware — Inventaris bila peran boleh
  // melihatnya, POS bila tidak (mis. kasir). Modal menutup sendiri
  // setelah scan (BarcodeScannerModal.finish); palette tetap terbuka bila
  // produk tidak ketemu supaya bisa coba lagi.
  const handleScan = code => {
    const d = db || loadDB()
    const p = (d.products || []).find(x => x.barcode === code || x.code === code || x.sku === code)
    if (!p) { toast({ title: 'Produk tidak ditemukan', description: `Kode: ${code}`, variant: 'destructive' }); return }
    if (canViewInventory) goStock(p)
    else if (posPath) goPos(p)
    else toast({ title: `Produk ditemukan: ${p.name}`, description: `SKU: ${productSku(p)}` })
  }

  const activate = item => {
    if (!item) return
    if (item.kind === 'menu') goMenu(item.data)
    else if (item.kind === 'product') goPos(item.data)
    else if (item.kind === 'employee') goEmployee()
  }

  const onInputKey = e => {
    const n = results.flat.length
    if (e.key === 'ArrowDown') { e.preventDefault(); if (n) setSel(s => (s + 1) % n) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (n) setSel(s => (s - 1 + n) % n) }
    else if (e.key === 'Enter') { e.preventDefault(); activate(results.flat[sel]) }
  }

  const idxOf = key => results.flat.findIndex(f => f.key === key)
  const selCls = active =>
    active ? 'bg-blue-50 dark:bg-blue-600/10 ring-1 ring-blue-200 dark:ring-blue-600/30' : ''

  if (!open) return null

  return (
    <>
    <div className="fixed inset-0 z-[60] flex items-start justify-center pt-14 sm:pt-20 px-3 sm:px-4" role="dialog" aria-label="Pencarian global">
      <div className="motion-fade fixed inset-0 bg-slate-900/25 backdrop-blur-[1px]" onClick={onClose} />
      <div ref={(node) => { if (node) terapkanAsalTombol(node) }} className="motion-pop relative z-10 w-full max-w-xl bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden text-xs">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2.5">
          <Search className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={onInputKey}
            placeholder="Ketik nama modul, produk, SKU, karyawan..."
            className="flex-1 text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none bg-transparent"
          />
          <button onClick={() => setScanning(true)} title="Scan Barcode"
            className="p-1.5 rounded-md text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:text-blue-400 dark:hover:bg-blue-600/10 shrink-0">
            <ScanBarcode className="w-4 h-4" />
          </button>
          {query && (
            <button onClick={() => { setQuery(''); inputRef.current?.focus() }}
              className="text-[11px] font-semibold text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 px-1.5">Hapus</button>
          )}
          <button onClick={onClose}
            className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-mono text-[11px] hover:bg-slate-200 dark:hover:bg-slate-700">ESC</button>
        </div>

        <div ref={listRef} className="max-h-[65vh] overflow-y-auto p-2.5 space-y-3">
          {results.menus.length > 0 && (
            <div>
              <p className="px-2.5 py-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">Modul &amp; Menu</p>
              <div className="motion-stagger grid grid-cols-1 sm:grid-cols-2 gap-1 mt-0.5">
                {results.menus.map(m => {
                  const i = idxOf('m:' + m.path + m.label)
                  return (
                    <button key={'m:' + m.path + m.label} data-idx={i} onClick={() => goMenu(m)}
                      onMouseEnter={() => setSel(i)}
                      className={`px-3 py-2 rounded-xl hover:bg-blue-50 dark:hover:bg-blue-600/10 text-slate-700 dark:text-slate-200 hover:text-blue-700 dark:hover:text-blue-300 flex items-center justify-between transition text-left ${selCls(sel === i)}`}>
                      <span className="flex items-center gap-2 font-semibold min-w-0">
                        <m.icon className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                        <span className="truncate">{m.label}</span>
                      </span>
                      <span className="text-[11px] text-slate-400 dark:text-slate-500 shrink-0 ml-2">{m.group} →</span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {results.products.length > 0 && (
            <div>
              <p className="px-2.5 py-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">Produk &amp; SKU</p>
              <div className="space-y-1 mt-0.5">
                {results.products.map(p => {
                  const i = idxOf('p:' + p.id)
                  return (
                    <div key={'p:' + p.id} data-idx={i} onMouseEnter={() => setSel(i)}
                      className={`px-3 py-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/70 border border-transparent hover:border-slate-200 dark:hover:border-slate-700 flex items-center justify-between gap-2 ${selCls(sel === i)}`}>
                      <button onClick={() => goPos(p)} className="min-w-0 text-left">
                        <p className="font-semibold text-slate-900 dark:text-white truncate">{p.name}</p>
                        <p className="font-mono text-[11px] text-slate-400 dark:text-slate-500">{productSku(p)} • {tanpaStok(p) ? 'Tanpa stok' : `Stok ${p.stock}`} • {rp(p.price)}</p>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        {posPath && <button onClick={() => goPos(p)}
                          className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-[11px]">+ POS</button>}
                        {canViewInventory && <button onClick={() => goStock(p)}
                          className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-600/10 hover:bg-blue-100 dark:hover:bg-blue-600/20 text-blue-700 dark:text-blue-300 font-semibold text-[11px]">Stok</button>}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {results.employees.length > 0 && (
            <div>
              <p className="px-2.5 py-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">Karyawan</p>
              <div className="space-y-1 mt-0.5">
                {results.employees.map(e => {
                  const i = idxOf('e:' + e.id)
                  return (
                    <button key={'e:' + e.id} data-idx={i} onClick={goEmployee}
                      onMouseEnter={() => setSel(i)}
                      className={`w-full px-3 py-2 rounded-xl hover:bg-blue-50 dark:hover:bg-blue-600/10 flex items-center justify-between text-left transition ${selCls(sel === i)}`}>
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-white truncate">{e.name}</p>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500">{(e.role || '—').toUpperCase()}</p>
                      </div>
                      <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 shrink-0 ml-2">Detail →</span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {empty && (
            <div className="py-8 text-center text-slate-400 dark:text-slate-500">
              Tidak ditemukan hasil untuk &quot;<span className="font-semibold text-slate-600 dark:text-slate-300">{query}</span>&quot;
            </div>
          )}
        </div>

        <div className="px-4 py-2 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500">
          <span>Role aktif: <strong className="text-slate-600 dark:text-slate-300">{roleLabel}</strong></span>
          <span>Pintasan: <strong className="font-mono text-slate-600 dark:text-slate-300">Ctrl + K</strong></span>
        </div>
      </div>
    </div>
    {scanning && <BarcodeScannerModal onScan={handleScan} onClose={() => setScanning(false)} />}
    </>
  )
}
