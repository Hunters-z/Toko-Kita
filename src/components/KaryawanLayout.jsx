// Layout KARYAWAN — wrapper tipis di atas AppShell (shell yang SAMA dengan
// admin: sidebar putih, topbar pil cari Ctrl+K + toggle mode gelap,
// floating dock mobile expanding pill, mode gelap). Yang beda hanya ISI
// MENU (difilter per role lewat matriks hak akses) — pill nav + badge
// avatar lama sudah dihapus (2026-11-29).
import { CalendarCheck, History, UserRound, ShoppingCart, ShieldAlert, Banknote, Menu } from 'lucide-react'
import { useState, useEffect } from 'react'
import AppShell from './AppShell.jsx'
import { loadDB } from '../lib/store.js'
import { getPegawaiSession } from '../lib/session.js'
import { getCurrentRole, canAccess, moduleForPath, ROLE_LABELS } from '../lib/permissions.js'
import { MENU_GROUPS, filterGroupsByMode, menuVisibleForMode } from '../lib/menu.js'
import { getBusinessMode } from '../lib/businessMode.js'

export default function KaryawanLayout() {
  const db = loadDB()
  // Mode usaha bisa diganti di Pengaturan tanpa pindah halaman — dengarkan
  // eventnya supaya menu langsung beradaptasi (sama seperti AdminLayout).
  const [, setTick] = useState(0)
  useEffect(() => {
    const h = () => setTick(t => t + 1)
    window.addEventListener('tk:settings', h)
    return () => window.removeEventListener('tk:settings', h)
  }, [])
  const businessMode = getBusinessMode(loadDB().settings)
  const session = getPegawaiSession(db)
  const me = db.employees.find(e => e.id === session?.employeeId)
  const role = getCurrentRole(db) || 'karyawan'
  const roleLabel = me?.role || ROLE_LABELS[role] || 'Karyawan'
  const bolehPos = canAccess(role, 'pos', 'lihat')

  // Menu pribadi karyawan (selalu tampil; POS hanya bila matriks mengizinkan).
  const personal = [
    ...(bolehPos ? [{ to: '/karyawan/pos', icon: ShoppingCart, name: 'Kasir / POS' }] : []),
    { to: '/karyawan/absen', icon: CalendarCheck, name: 'Absen' },
    { to: '/karyawan/riwayat', icon: History, name: 'Riwayat Absensi' },
    { to: '/karyawan/izin', icon: ShieldAlert, name: 'Izin / Cuti' },
    { to: '/karyawan/gaji', icon: Banknote, name: 'Slip Gaji' },
    { to: '/karyawan/klaim', icon: Banknote, name: 'Klaim Pengeluaran' },
    { to: '/karyawan/profil', icon: UserRound, name: 'Profil Saya' },
  ]
  const personalGroup = {
    label: 'Karyawan',
    items: personal.map(p => ({ label: p.name, path: p.to, icon: p.icon })),
  }

  // Modul area admin yang diizinkan matriks untuk peran ini (mis. manajer
  // melihat hampir semua kecuali Pengaturan; gudang melihat Inventori &
  // Pembelian; kasir melihat POS, Inventori & Penjualan). Kosong bila
  // peran hanya boleh Dasbor — Dasbor tetap tampil sebagai 'Grafik'.
  // Disaring juga per MODE USAHA (2026-11-30): Meja/Dapur hanya di mode
  // cafe, Penyewaan hanya di mode rental — sebelumnya menu ini lolos ke
  // karyawan di semua mode karena ketiganya dipetakan ke modul 'pos'.
  const adminGroups = filterGroupsByMode(
    MENU_GROUPS.map(g => ({ ...g, items: g.items.filter(m => canAccess(role, moduleForPath(m.path), 'lihat')) })),
    businessMode,
  ).filter(g => g.items.length > 0)

  const groups = [personalGroup, ...adminGroups]

  // Dock bawah mobile: 4 item pribadi pertama + tombol Menu (drawer).
  const SHORT = { 'Kasir / POS': 'Kasir', 'Riwayat Absensi': 'Riwayat', 'Izin / Cuti': 'Izin', 'Slip Gaji': 'Gaji', 'Klaim Pengeluaran': 'Klaim', 'Profil Saya': 'Profil' }
  const bottomNav = [
    ...personal.slice(0, 4).map(p => ({ label: SHORT[p.name] || p.name, path: p.to, icon: p.icon })),
    { label: 'Menu', path: null, icon: Menu },
  ]

  // Command palette: ikut disaring per mode usaha (groups di atas sudah
  // tersaring, tapi saring eksplisit supaya tidak ada yang lolos bila
  // groups berubah).
  const flat = groups.flatMap(g => g.items.map(m => ({ ...m, group: g.label })))
    .filter(m => menuVisibleForMode(m, businessMode))

  return (
    <AppShell
      groups={groups}
      bottomNav={bottomNav}
      userName={me?.name || 'Karyawan'}
      userRoleLabel={roleLabel}
      kasirPath={bolehPos ? '/karyawan/pos' : null}
      paletteMenus={flat}
      paletteRoleLabel={roleLabel}
      paletteCanViewInventory={canAccess(role, 'inventori', 'lihat')}
      showEmployeesInPalette={false}
    />
  )
}
