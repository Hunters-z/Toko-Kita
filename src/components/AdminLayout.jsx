// Layout admin — wrapper tipis di atas AppShell (shell bersama).
// Menu difilter per role lewat matriks hak akses (permissions.js):
// admin melihat semua, manajer/kasir/gudang hanya modul yang diizinkan.
import { BarChart2, Monitor, Boxes, ShoppingBag, Menu } from 'lucide-react'
import { useState, useEffect } from 'react'
import AppShell from './AppShell.jsx'
import { loadDB } from '../lib/store.js'
import { getPegawaiSession } from '../lib/session.js'
import { getCurrentRole, canAccess, moduleForPath, ROLE_LABELS } from '../lib/permissions.js'
import { MENU_GROUPS, MENU_FLAT, filterGroupsByMode, menuVisibleForMode } from '../lib/menu.js'
import { getBusinessMode } from '../lib/businessMode.js'
import TourPeran from './Tour.jsx'

// Bottom nav mobile — 5 item. 'Menu' membuka drawer (bukan rute).
const BOTTOM_NAV = [
  { label: 'Dashboard', path: '/admin', icon: BarChart2 },
  { label: 'Kasir', path: '/admin/pos', icon: Monitor },
  { label: 'Inventori', path: '/admin/inventori', icon: Boxes },
  { label: 'Pesanan', path: '/admin/pesanan-online', icon: ShoppingBag },
  { label: 'Menu', path: null, icon: Menu },
]

export default function AdminLayout() {
  const db = loadDB()
  const role = getCurrentRole(db) || 'admin'
  const pegawai = getPegawaiSession(db)
  // Mode usaha bisa diganti di Pengaturan tanpa pindah halaman — dengarkan
  // eventnya supaya menu langsung beradaptasi (Meja/Dapur muncul/hilang).
  const [, setTick] = useState(0)
  useEffect(() => {
    const h = () => setTick(t => t + 1)
    window.addEventListener('tk:settings', h)
    return () => window.removeEventListener('tk:settings', h)
  }, [])
  const businessMode = getBusinessMode(loadDB().settings)
  const userName = role === 'admin'
    ? 'Admin'
    : (db.employees.find(e => e.id === pegawai?.employeeId)?.name || 'Karyawan')
  const roleLabel = ROLE_LABELS[role] || 'Admin'

  // Filter menu: item hanya tampil bila peran boleh 'lihat' modulnya DAN
  // mode usahanya cocok (Meja/Dapur hanya di mode cafe).
  // Admin selalu lolos (canAccess fail-open untuk admin).
  const groups = filterGroupsByMode(
    MENU_GROUPS.map(g => ({ ...g, items: g.items.filter(m => canAccess(role, moduleForPath(m.path), 'lihat')) })),
    businessMode,
  ).filter(g => g.items.length > 0)
  const flat = MENU_FLAT.filter(m => canAccess(role, moduleForPath(m.path), 'lihat') && menuVisibleForMode(m, businessMode))
  // Dock bawah mobile difilter per role seperti sidebar: item hanya tampil
  // bila peran boleh 'lihat' modulnya — kasir tidak lagi melihat Inventori
  // sejak akses lihat inventori dicabut (temuan audit 2 no. 3). 'Menu'
  // (tanpa path) selalu tampil.
  const bottomNav = BOTTOM_NAV.filter(b => !b.path || canAccess(role, moduleForPath(b.path), 'lihat'))

  return (
    <>
    <TourPeran peran="admin" />
    <AppShell
      groups={groups}
      bottomNav={bottomNav}
      userName={userName}
      userRoleLabel={roleLabel}
      kasirPath={canAccess(role, 'pos', 'lihat') ? '/admin/pos' : null}
      paletteMenus={flat}
      paletteRoleLabel={roleLabel}
      paletteCanViewInventory={canAccess(role, 'inventori', 'lihat')}
      showEmployeesInPalette={canAccess(role, 'hr', 'lihat')}
    />
    </>
  )
}
