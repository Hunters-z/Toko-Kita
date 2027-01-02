import { useState, useEffect, useRef } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  BarChart2, Monitor, Boxes, ShoppingBag, Menu, X,
  ChevronsLeft, LogOut, Sun, Moon, Search,
} from 'lucide-react'
import { Button } from '@/components/ui/button.jsx'
import { loadDB } from '../lib/store.js'
import { logout } from '../lib/session.js'
import { getTheme, applyTheme, gantiTemaDenganReveal } from '../lib/theme.js'
import { logAction } from '../lib/audit.js'
import CommandPalette from './CommandPalette.jsx'
import PageTransition from './PageTransition.jsx'
import InstallPwaButton from './InstallPwaButton.jsx'

// Shell bersama admin & karyawan (2026-11-29): sidebar putih, topbar
// (pil cari Ctrl+K + toggle mode gelap), floating dock mobile expanding
// pill, dan mode gelap yang SAMA. Yang beda hanya isi menu (prop groups),
// identitas pengguna, dan item dock bawah (prop bottomNav).
export default function AppShell({
  groups,
  bottomNav,
  userName = 'Admin',
  userRoleLabel = 'Admin',
  kasirPath = '/admin/pos',
  paletteMenus = null,
  paletteRoleLabel = 'Admin',
  showEmployeesInPalette = true,
  paletteCanViewInventory = true,
  paletteInventoryPath = '/admin/inventori',
}) {
  const location = useLocation()
  const navigate = useNavigate()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [menuQuery, setMenuQuery] = useState('')
  const dockRef = useRef(null)
  const [dockPill, setDockPill] = useState({ left: 0, top: 6, width: 0, height: 0, ready: false })
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem('tk_sidebar_collapsed') === '1' } catch { return false }
  })
  const [theme, setTheme] = useState(() => getTheme())

  // Tour per peran (Tour.jsx): di HP menu ada di drawer, tour meminta
  // drawer dibuka supaya sorotan menunjuk menu asli, lalu ditutup lagi.
  useEffect(() => {
    const buka = () => setDrawerOpen(true)
    const tutup = () => setDrawerOpen(false)
    window.addEventListener('tk:tour-buka-drawer', buka)
    window.addEventListener('tk:tour-tutup-drawer', tutup)
    return () => {
      window.removeEventListener('tk:tour-buka-drawer', buka)
      window.removeEventListener('tk:tour-tutup-drawer', tutup)
    }
  }, [])

  // Tutup drawer saat pindah halaman
  useEffect(() => { setDrawerOpen(false) }, [location.pathname])

  // Tutup dengan Escape
  useEffect(() => {
    if (!drawerOpen) return
    const onKey = e => { if (e.key === 'Escape') setDrawerOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawerOpen])

  // Ctrl+K / Cmd+K membuka command palette
  useEffect(() => {
    const onKey = e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Ukur posisi tombol aktif di dock bawah (pil biru bergeser, pola referensi)
  const measureDock = () => {
    const c = dockRef.current
    if (!c) return
    const active = c.querySelector('[data-nav-active="true"]')
    if (!active) return
    const cr = c.getBoundingClientRect()
    const br = active.getBoundingClientRect()
    setDockPill({
      left: br.left - cr.left,
      top: br.top - cr.top,
      width: br.width,
      height: br.height,
      ready: true,
    })
  }
  useEffect(() => {
    measureDock()
    const t = setTimeout(measureDock, 80)
    window.addEventListener('resize', measureDock)
    // Ukur ulang bila ukuran dock berubah (font selesai dimuat, rotasi,
    // perpindahan desktop<->mobile) — posisi lama bisa meleset beberapa px.
    let ro = null
    if (typeof ResizeObserver !== 'undefined' && dockRef.current) {
      ro = new ResizeObserver(() => measureDock())
      ro.observe(dockRef.current)
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => measureDock())
    return () => { clearTimeout(t); window.removeEventListener('resize', measureDock); if (ro) ro.disconnect() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, drawerOpen])

  useEffect(() => {
    try { localStorage.setItem('tk_sidebar_collapsed', collapsed ? '1' : '0') } catch { /* abaikan */ }
  }, [collapsed])

  const toggleTheme = (e) => {
    const next = theme === 'dark' ? 'light' : 'dark'
    gantiTemaDenganReveal(next, e, () => { setTheme(next); applyTheme(next) })
  }

  const shopName = (() => {
    try { return loadDB().settings?.shopName || 'Toko Kita' } catch { return 'Toko Kita' }
  })()

  // Logo usaha (2026-11-30): dari db.settings.logo; kosong = logo /favicon.svg.
  // AdminLayout me-render ulang saat event 'tk:settings', jadi logo ikut
  // berubah tepat setelah disimpan di Pengaturan tanpa reload halaman.
  const logo = (() => {
    try { return loadDB().settings?.logo || '' } catch { return '' }
  })()

  // Foto Profil Admin (2026-12-10): dari db.settings.adminPhoto; hanya
  // untuk peran Admin — karyawan tetap memakai huruf awal namanya.
  const adminPhoto = (() => {
    try { return loadDB().settings?.adminPhoto || '' } catch { return '' }
  })()
  const showAdminPhoto = Boolean(adminPhoto) && userRoleLabel === 'Admin'
  const avatar = (cls) => showAdminPhoto
    ? <img src={adminPhoto} alt="Foto profil admin" title={userRoleLabel} className={`${cls} rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0`} />
    : <div className={`${cls} rounded-full bg-blue-600 grid place-items-center text-white font-semibold text-sm shrink-0`} title={userRoleLabel}>{(userName || 'A').slice(0, 1).toUpperCase()}</div>

  const handleLogout = () => {
    try {
      logAction({ action: 'logout', entity: 'sesi', entityId: userName, detail: `${userName} (${userRoleLabel}) keluar dari aplikasi`, before: null, after: null })
    } catch { /* audit tidak boleh menggagalkan logout */ }
    logout()
    navigate('/portal', { replace: true })
  }


  // Item bottom nav yang aktif mengikuti rute saat ini: cocok persis dulu;
  // bila tidak ada yang cocok, rute seksi Operasional -> 'Inventori' dan
  // Penjualan -> 'Pesanan' (bila label itu ada di dock), sisanya -> Menu.
  const activeBottom = (() => {
    const p = location.pathname
    const exact = (bottomNav || []).find(b => b.path && b.path === p)
    if (exact) return exact.label
    const labels = new Set((bottomNav || []).map(b => b.label))
    for (const g of groups) {
      if (g.items.some(i => i.path === p)) {
        if (g.label === 'Operasional' && labels.has('Inventori')) return 'Inventori'
        if (g.label === 'Penjualan' && labels.has('Pesanan')) return 'Pesanan'
        break
      }
    }
    return 'Menu'
  })()
  const menuActive = drawerOpen || activeBottom === 'Menu'

  const brand = (
    <div className="flex items-center gap-2.5">
      {logo ? (
        <img src={logo} alt="Logo usaha" className="w-9 h-9 rounded-xl bg-white object-contain p-0.5 border border-slate-200 dark:border-slate-700 shrink-0" />
      ) : (
<img src="/favicon.svg" alt="Logo Toko-Kita" className="w-9 h-9 rounded-xl shrink-0" />
      )}
      {!collapsed && (
        <div className="min-w-0 leading-tight">
          <p className="font-disp font-semibold text-[14px] text-slate-900 dark:text-white truncate">Toko Kita</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{shopName} · {userRoleLabel}</p>
        </div>
      )}
    </div>
  )

  // Filter menu sidebar ("Cari menu...") — saring per label, grup kosong disembunyikan
  const filteredGroups = (() => {
    const q = menuQuery.toLowerCase().trim()
    if (!q) return groups
    return groups
      .map(g => ({ ...g, items: g.items.filter(m => m.label.toLowerCase().includes(q)) }))
      .filter(g => g.items.length > 0)
  })()

  // Navigasi sidebar desktop (putih) — struktur baru: label seksi + titik
  // warna, ubin ikon, pil aktif biru SOLID (pola drawer referensi), dukung lipat.
  const nav = (isCollapsed) => (
    <div className="flex flex-col flex-1 min-h-0">
      {!isCollapsed && (
        <div className="px-3 pt-3 shrink-0">
          <div className="flex items-center gap-2 px-2.5 h-9 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 focus-within:border-blue-600">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input value={menuQuery} onChange={e => setMenuQuery(e.target.value)}
              placeholder="Cari menu..." aria-label="Cari menu"
              className="flex-1 min-w-0 bg-transparent text-[13px] text-foreground placeholder:text-muted-foreground/70 focus:outline-none" />
            {menuQuery && (
              <button onClick={() => setMenuQuery('')} aria-label="Bersihkan pencarian"
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 px-1"><X className="w-4 h-4" /></button>
            )}
          </div>
        </div>
      )}
    <nav className={`flex-1 px-3 py-4 space-y-5 overflow-y-auto overflow-x-hidden ${isCollapsed ? 'px-2.5' : ''}`}
      style={{ scrollbarWidth: 'thin', scrollbarColor: '#cbd5e1 transparent' }}>
      {filteredGroups.map(g => (
        <div key={g.label} data-tour-group={g.label}>
          {isCollapsed ? (
            <div className="mx-2 mb-2 h-px bg-slate-200 dark:bg-slate-800" title={g.label} />
          ) : (
            <p className="px-2.5 mb-1.5 text-[12px] font-medium text-slate-500 dark:text-slate-400">
              {g.label}
            </p>
          )}
          <div className="space-y-0.5">
            {g.items.map(m => (
              <NavLink key={m.path + m.label} to={m.path} end={m.path === '/admin'} data-tour={`menu:${m.label}`}
                title={isCollapsed ? m.label : undefined}
                className={({ isActive }) => `group relative flex items-center gap-2.5 rounded-xl text-[13px] font-medium transition-[color,background-color,border-color,opacity,transform,box-shadow] duration-150 ${isCollapsed ? 'justify-center px-0 py-2.5' : 'px-2.5 py-2'} ${isActive
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'}`}>
                {({ isActive }) => (
                  <>
                    <span className={`w-7 h-7 rounded-lg grid place-items-center shrink-0 transition-colors ${isActive ? 'bg-white/15 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 group-hover:text-slate-700 dark:group-hover:text-white'}`}>
                      <m.icon className="w-4 h-4" />
                    </span>
                    {!isCollapsed && <span className="truncate">{m.label}</span>}
                    {isActive && !isCollapsed && (
                      <span className="ml-auto w-1.5 h-1.5 rounded-full bg-white/90 shrink-0" />
                    )}
                  </>
                )}
              </NavLink>
            ))}
          </div>
        </div>
      ))}
    </nav>
    </div>
  )

  // Navigasi drawer mobile — gaya ASLI (putih polos, label abu-abu,
  // aktif bg-blue-50), isi menu tetap yang sekarang supaya semua rute
  // tetap bisa dibuka dari drawer.
  const navDrawer = (
    <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
      {groups.map(g => (
        <div key={g.label} data-tour-group={g.label}>
          <p className="px-2 mb-1.5 text-[11px] font-semibold text-slate-400">{g.label}</p>
          <div className="space-y-0.5">
            {g.items.map(m => (
              <NavLink key={m.path + m.label} to={m.path} end={m.path === '/admin'} data-tour={`menu:${m.label}`}
                className={({ isActive }) => `flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium transition ${isActive ? 'bg-blue-50 text-blue-600 dark:bg-blue-600/15 dark:text-blue-300' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'}`}>
                {({ isActive }) => (
                  <>
                    <m.icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-blue-600 dark:text-blue-300' : 'text-slate-400 dark:text-slate-500'}`} />
                    {m.label}
                  </>
                )}
              </NavLink>
            ))}
          </div>
        </div>
      ))}
    </nav>
  )

  const userCard = (isCollapsed) => (
    <div className="border-t border-slate-200 dark:border-slate-800 shrink-0">
      {isCollapsed ? (
        <div className="flex flex-col items-center gap-2 py-3">
          {avatar('w-9 h-9')}
          <button onClick={toggleTheme} title={theme === 'dark' ? 'Mode terang' : 'Mode gelap'} aria-label="Ganti tema"
            className="w-9 h-9 rounded-lg grid place-items-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white transition">
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button onClick={handleLogout} title="Keluar" aria-label="Keluar"
            className="w-9 h-9 rounded-lg grid place-items-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white transition">
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div className="px-3 py-2.5 space-y-1">
          <button onClick={toggleTheme} aria-label="Ganti tema"
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[13px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white transition">
            {theme === 'dark' ? <Sun className="w-4 h-4 shrink-0" /> : <Moon className="w-4 h-4 shrink-0" />}
            <span className="flex-1 text-left">{theme === 'dark' ? 'Mode terang' : 'Mode gelap'}</span>
          </button>
          <div className="flex items-center gap-2.5 px-2.5 py-1.5">
            {avatar('w-9 h-9')}
            <div className="min-w-0 leading-tight flex-1">
              <p className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">{userName}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{shopName}</p>
            </div>
            <button onClick={handleLogout} title="Keluar" aria-label="Keluar"
              className="w-8 h-8 rounded-lg grid place-items-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white transition shrink-0">
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  )

  return (
    <div className="admin-shell min-h-screen bg-[#F8FAFC] dark:bg-slate-950">
      {/* Desktop: fixed sidebar putih */}
      <aside className={`hidden md:flex fixed left-0 top-0 h-screen bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex-col z-40 transition-[color,background-color,border-color,opacity,transform,box-shadow] duration-200 ${collapsed ? 'w-[76px]' : 'w-64'}`}>
        <div className="px-3 pt-4 pb-3 shrink-0">
          <div className="flex items-center justify-between gap-2">
            {collapsed ? (
              <button onClick={() => setCollapsed(false)} title="Buka sidebar" aria-label="Buka sidebar" className="mx-auto">
                {brand}
              </button>
            ) : (
              <>
                {brand}
                <Button variant="ghost" size="icon" onClick={() => setCollapsed(true)} aria-label="Lipat sidebar" title="Lipat sidebar"
                  className="h-7 w-7 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white shrink-0">
                  <ChevronsLeft className="w-4 h-4" />
                </Button>
              </>
            )}
          </div>
        </div>
        <div className="mx-3 h-px bg-slate-200 dark:bg-slate-800 shrink-0" />
        {nav(collapsed)}
        {userCard(collapsed)}
      </aside>

      {/* Mobile: drawer ASLI (putih, overlay slate-900/30, header TK) */}
      {drawerOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div className="motion-fade fixed inset-0 bg-slate-900/30" onClick={() => setDrawerOpen(false)} />
          <aside className="motion-slide-left w-64 bg-white dark:bg-slate-900 h-full flex flex-col shadow-xl relative">
            <div className="h-[52px] flex items-center justify-between px-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2">
                {logo ? (
                  <img src={logo} alt="Logo usaha" className="w-7 h-7 rounded-lg bg-white object-contain p-0.5 border border-slate-200 dark:border-slate-700" />
                ) : (
                  <img src="/favicon.svg" alt="Logo Toko-Kita" className="w-7 h-7 rounded-lg" />
                )}
                <span className="font-semibold text-sm text-slate-900 dark:text-white">Toko Kita</span>
              </div>
              <button onClick={() => setDrawerOpen(false)} aria-label="Tutup menu" className="w-8 h-8 grid place-items-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>
            {navDrawer}
            <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2.5">
                {avatar('w-9 h-9')}
                <div className="min-w-0 leading-tight flex-1">
                  <p className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">{userName}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{userRoleLabel} · Toko Kita</p>
                </div>
                <button onClick={handleLogout} title="Keluar" aria-label="Keluar"
                  className="h-9 px-3 rounded-xl flex items-center gap-1.5 text-[13px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white transition shrink-0">
                  <LogOut className="w-4 h-4" /> Keluar
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Content */}
      <div className={`flex flex-col min-h-screen transition-[color,background-color,border-color,opacity,transform,box-shadow] duration-200 ${collapsed ? 'md:ml-[76px]' : 'md:ml-64'}`}>
        <header className="h-[52px] bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 flex items-center justify-between gap-2 z-30 sticky top-0 shadow-sm">
          <div className="hidden md:flex items-center gap-2 min-w-0 flex-1">
            <span className="sr-only">
              {(() => {
                for (const g of groups) {
                  const m = g.items.find(i => i.path === location.pathname)
                  if (m) return m.label
                }
                const p = location.pathname.replace(/^\/admin/, '') || '/'; return p === '/' ? 'Dashboard' : p.slice(1).replace(/-/g, ' ')
              })()}
            </span>
          </div>
          <button onClick={() => setPaletteOpen(true)} type="button"
            className="flex-1 min-w-0 max-w-[420px] md:flex-none md:w-[260px] mx-0 sm:mx-3 h-9 px-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 hover:bg-blue-50/60 dark:hover:bg-blue-600/10 border border-slate-200 dark:border-slate-700 hover:border-blue-300 dark:hover:border-blue-600/50 flex items-center justify-between gap-2 text-xs text-slate-400 dark:text-slate-500 transition">
            <span className="flex items-center gap-2 min-w-0">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="truncate text-left">Cari modul, produk, SKU, karyawan...</span>
            </span>
            <kbd className="hidden md:inline-flex items-center px-1.5 py-0.5 text-[11px] font-mono font-semibold text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md shrink-0">Ctrl K</kbd>
          </button>
          <div className="flex items-center gap-1.5 shrink-0">
            <button onClick={toggleTheme} aria-label="Ganti tema" title={theme === 'dark' ? 'Mode terang' : 'Mode gelap'}
              className="h-9 w-9 grid place-items-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
              {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
            <InstallPwaButton labelClassName="hidden lg:inline" />
            {kasirPath && (
              <NavLink to={kasirPath} className="h-9 w-9 sm:w-auto px-0 sm:px-3 flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition shrink-0" title="Buka Kasir">
                <Monitor className="w-4 h-4" />
                <span className="hidden sm:inline">Buka Kasir</span>
              </NavLink>
            )}
          </div>
        </header>

        <main className="flex-1 px-3 sm:px-6 pt-3 sm:pt-6 pb-24 md:pb-6">
          <div className="max-w-6xl mx-auto">
            <PageTransition><Outlet /></PageTransition>
          </div>
        </main>
      </div>

      {/* Mobile: floating dock (pola referensi) — mengambang di bawah tengah,
          pil aktif biru solid BERGESER mengikuti tombol aktif (.nav-spring) */}
      <div className="md:hidden fixed bottom-3 inset-x-0 z-40 flex justify-center px-2 pointer-events-none" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <nav ref={dockRef} data-tour="navigasi-bawah" className="floating-dock pointer-events-auto relative max-w-full overflow-x-auto rounded-full px-2 py-1.5 flex items-center gap-1" aria-label="Navigasi bawah">
          <span aria-hidden
            className="nav-spring absolute rounded-full bg-blue-600 shadow-sm pointer-events-none"
            style={{
              left: 0,
              transform: `translateX(${dockPill.left}px)`,
              width: dockPill.width || 0,
              top: dockPill.top || 6,
              height: dockPill.height || 0,
              opacity: dockPill.ready ? 1 : 0,
            }} />
          {(bottomNav || []).map(item => {
            const active = item.path ? activeBottom === item.label : menuActive
            // Pola expanding pill: item tidak aktif = ikon saja (20px) di
            // tombol bundar 44px; item aktif MEMBESAR menampilkan ikon +
            // label (label max-width + margin beranimasi supaya lebar tombol
            // ikut mengembang halus, pil biru di belakang mengikutinya).
            const inner = (
              <>
                <item.icon className="w-5 h-5 shrink-0" />
                <span className={`whitespace-nowrap overflow-hidden transition-[color,background-color,border-color,opacity,transform,box-shadow] duration-300 ${active ? 'max-w-[90px] opacity-100 ml-1.5' : 'max-w-0 opacity-0 ml-0'}`}>{item.label}</span>
              </>
            )
            const cls = `relative z-10 h-11 min-w-11 rounded-full text-xs font-semibold flex items-center justify-center shrink-0 transition-[color,background-color,border-color,opacity,transform,box-shadow] duration-300 ${active ? 'px-3.5 text-white' : 'px-0 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400'}`
            return item.path ? (
              <NavLink key={item.label} to={item.path} end={item.path === '/admin'} data-tour={`menu:${item.tourLabel || item.label}`} data-nav-active={active} aria-label={item.label} title={item.label} className={cls}>{inner}</NavLink>
            ) : (
              <button key={item.label} onClick={() => setDrawerOpen(true)} aria-label="Buka menu" title="Menu" data-nav-active={active} className={cls}>{inner}</button>
            )
          })}
        </nav>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} menuItems={paletteMenus} roleLabel={paletteRoleLabel} posPath={kasirPath} showEmployees={showEmployeesInPalette} canViewInventory={paletteCanViewInventory} inventoryPath={paletteInventoryPath} />
    </div>
  )
}
