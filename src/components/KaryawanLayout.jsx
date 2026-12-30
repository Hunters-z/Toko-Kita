// Layout KARYAWAN — wrapper tipis di atas AppShell (shell yang SAMA dengan
// admin: sidebar putih, topbar pil cari Ctrl+K + toggle mode gelap,
// floating dock mobile expanding pill, mode gelap).
//
// Karyawan murni (2026-12-10): menu karyawan HANYA menu pribadi (Absen,
// Riwayat, Izin, Gaji, Klaim, Profil, Pengaturan) + Kasir/POS bila matriks
// mengizinkan. Modul area admin TIDAK LAGI tampil di sini — /admin hanya
// untuk sesi admin (Protected di App.jsx mengalihkan karyawan ke
// /karyawan/absen), jadi manajer/kasir/gudang pun tidak lagi melihat
// Inventori, Penjualan, Toko Online, dsb. di menu pegawai.
import { CalendarCheck, History, UserRound, ShoppingCart, ShieldAlert, Banknote, Menu, Settings, ClipboardList } from 'lucide-react'
import AppShell from './AppShell.jsx'
import { loadDB } from '../lib/store.js'
import { getPegawaiSession } from '../lib/session.js'
import { getCurrentRole, canAccess, ROLE_LABELS } from '../lib/permissions.js'
import TourPeran from './Tour.jsx'

export default function KaryawanLayout() {
  const db = loadDB()
  const session = getPegawaiSession(db)
  const me = db.employees.find(e => e.id === session?.employeeId)
  const role = getCurrentRole(db) || 'karyawan'
  const roleLabel = me?.role || ROLE_LABELS[role] || 'Karyawan'
  const bolehPos = canAccess(role, 'pos', 'lihat')
  const bolehOpname = canAccess(role, 'inventori', 'lihat')

  // Menu pribadi karyawan (selalu tampil; POS hanya bila matriks mengizinkan).
  const personal = [
    ...(bolehPos ? [{ to: '/karyawan/pos', icon: ShoppingCart, name: 'Kasir / POS' }] : []),
    ...(bolehOpname ? [{ to: '/karyawan/opname', icon: ClipboardList, name: 'Stock Opname' }] : []),
    { to: '/karyawan/absen', icon: CalendarCheck, name: 'Absen' },
    { to: '/karyawan/riwayat', icon: History, name: 'Riwayat Absensi' },
    { to: '/karyawan/izin', icon: ShieldAlert, name: 'Izin / Cuti' },
    { to: '/karyawan/gaji', icon: Banknote, name: 'Slip Gaji' },
    { to: '/karyawan/klaim', icon: Banknote, name: 'Klaim Pengeluaran' },
    { to: '/karyawan/profil', icon: UserRound, name: 'Profil Saya' },
    { to: '/karyawan/pengaturan', icon: Settings, name: 'Pengaturan' },
  ]
  const personalGroup = {
    label: 'Karyawan',
    items: personal.map(p => ({ label: p.name, path: p.to, icon: p.icon })),
  }

  const groups = [personalGroup]

  // Dock bawah mobile: 4 item pribadi pertama + tombol Menu (drawer).
  const SHORT = { 'Kasir / POS': 'Kasir', 'Riwayat Absensi': 'Riwayat', 'Izin / Cuti': 'Izin', 'Slip Gaji': 'Gaji', 'Klaim Pengeluaran': 'Klaim', 'Profil Saya': 'Profil' }
  // Navbar bawah: Riwayat Absensi diganti Slip Gaji (permintaan 2026-12-18);
  // Riwayat tetap ada di drawer Menu.
  const bottomNames = bolehPos
    ? ['Kasir / POS', 'Absen', 'Slip Gaji', 'Izin / Cuti']
    : ['Absen', 'Slip Gaji', 'Izin / Cuti', 'Klaim Pengeluaran']
  const bottomNav = [
    ...bottomNames.map(n => personal.find(p => p.name === n)).filter(Boolean)
      .map(p => ({ label: SHORT[p.name] || p.name, tourLabel: p.name, path: p.to, icon: p.icon })),
    { label: 'Menu', path: null, icon: Menu },
  ]

  // Command palette: hanya menu pribadi (tidak ada lagi modul admin).
  const flat = groups.flatMap(g => g.items.map(m => ({ ...m, group: g.label })))

  return (
    <>
    <TourPeran peran="karyawan" subPeran={role} />
    <AppShell
      groups={groups}
      bottomNav={bottomNav}
      userName={me?.name || 'Karyawan'}
      userRoleLabel={roleLabel}
      kasirPath={bolehPos ? '/karyawan/pos' : null}
      paletteMenus={flat}
      paletteRoleLabel={roleLabel}
      paletteCanViewInventory={false}
      showEmployeesInPalette={false}
    />
    </>
  )
}
