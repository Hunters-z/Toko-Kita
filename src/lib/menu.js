// Definisi menu admin Toko-Kita — dipakai sidebar (AdminLayout) dan
// command palette (CommandPalette) supaya satu sumber kebenaran.
// Dipindah dari AdminLayout.jsx (2026-11-29) tanpa mengubah isi/rute.
import {
  BarChart2, Monitor, Globe, Boxes, Users, TrendingUp, Settings2,
  ShoppingCart, FileText, Package, Truck, Wallet, Megaphone, Menu, Plane, Banknote,
  ClipboardList, ClipboardCheck, UserCog, Target, FileSignature, Receipt, Send,
  Store, ShoppingBag, Clock, Building2, Layers, History, Tag, Landmark, Factory,
  Scale, PieChart, Timer, ScrollText, UserPlus, CalendarDays, FolderKanban,
  Wrench, Hammer, Car, LifeBuoy, MapPin, ShieldCheck, Code, ClipboardPen,
  Armchair, ChefHat, KeyRound, BadgePercent,
} from 'lucide-react'

export const GROUP_DOT = {
  'Utama': 'bg-blue-500',
  'Penjualan': 'bg-emerald-500',
  'Operasional': 'bg-amber-500',
  'Keuangan': 'bg-violet-500',
  'HR': 'bg-rose-500',
  'Toko': 'bg-cyan-500',
}

export const MENU_GROUPS = [
  {
    label: 'Utama',
    items: [
      { label: 'Grafik', path: '/admin', icon: BarChart2 },
      { label: 'Kasir', path: '/admin/pos', icon: Monitor },
      { label: 'Toko Online', path: '/', icon: Globe },
    ],
  },
  {
    label: 'Penjualan',
    items: [
      { label: 'Leads & Pipeline', path: '/admin/leads', icon: Target },
      { label: 'Quotation', path: '/admin/quotation', icon: FileSignature },
      { label: 'Sales Order', path: '/admin/sales-order', icon: Receipt },
      { label: 'Delivery Order', path: '/admin/delivery', icon: Send },
      { label: 'Sales CRM', path: '/admin/sales', icon: Users },
      { label: 'Portal Pelanggan', path: '/admin/portal-pelanggan', icon: Store },
      { label: 'Pesanan Online', path: '/admin/pesanan-online', icon: ShoppingBag },
      { label: 'Keranjang Terbengkalai', path: '/admin/keranjang-terbengkalai', icon: Clock },
      // Hanya mode Cafe/Restoran (businessMode 'cafe' di Pengaturan).
      { label: 'Meja', path: '/admin/meja', icon: Armchair, modes: ['cafe'] },
      { label: 'Dapur', path: '/admin/dapur', icon: ChefHat, modes: ['cafe'] },
      // Hanya mode Sewa/Rental (businessMode 'rental' di Pengaturan).
      { label: 'Penyewaan', path: '/admin/penyewaan', icon: KeyRound, modes: ['rental'] },
      // Reservasi Marketplace: semua mode — order marketplace, stok
      // berkurang saat reservasi, omset masuk saat dikonfirmasi diterima.
      { label: 'Reservasi Marketplace', path: '/admin/reservasi-marketplace', icon: BadgePercent },
    ],
  },
  {
    label: 'Operasional',
    items: [
      { label: 'Inventori', path: '/admin/inventori', icon: Boxes },
      { label: 'Gudang & Lokasi', path: '/admin/gudang', icon: Building2 },
      { label: 'Lot & Serial', path: '/admin/lot', icon: Layers },
      { label: 'Jejak Stok', path: '/admin/jejak-stok', icon: History },
      { label: 'Stock Opname', path: '/admin/stock-opname', icon: ClipboardList },
      { label: 'Pembelian', path: '/admin/pembelian', icon: ShoppingCart },
      { label: 'RFQ', path: '/admin/rfq', icon: ClipboardPen },
      { label: 'Harga Pemasok', path: '/admin/harga-pemasok', icon: Tag },
      { label: 'Tagihan Pemasok', path: '/admin/tagihan-pemasok', icon: Landmark },
      { label: 'Pemasok', path: '/admin/pemasok', icon: Truck },
      { label: 'Supply Chain', path: '/admin/supply-chain', icon: Boxes },
      { label: 'Produksi', path: '/admin/produksi', icon: Package },
      { label: 'Manufaktur', path: '/admin/manufaktur', icon: Factory },
    ],
  },
  {
    label: 'Keuangan',
    items: [
      { label: 'Invoice', path: '/admin/invoice', icon: FileText },
      { label: 'Akuntansi', path: '/admin/akuntansi', icon: Scale },
      { label: 'Laporan Keuangan', path: '/admin/laporan-keuangan', icon: PieChart },
      { label: 'Aging Piutang', path: '/admin/aging-piutang', icon: Timer },
      { label: 'Rekonsiliasi Bank', path: '/admin/rekonsiliasi-bank', icon: Landmark },
      { label: 'Pengeluaran', path: '/admin/pengeluaran', icon: Wallet },
      { label: 'Keuangan', path: '/admin/keuangan', icon: TrendingUp },
      { label: 'Laporan', path: '/admin/laporan', icon: TrendingUp },
    ],
  },
  {
    label: 'HR',
    items: [
      { label: 'Pegawai', path: '/admin/pegawai', icon: Users },
      { label: 'HR & Absensi', path: '/admin/absen', icon: ClipboardCheck },
      { label: 'HR Modul', path: '/admin/hr', icon: UserCog },
      { label: 'Kontrak', path: '/admin/kontrak', icon: ScrollText },
      { label: 'Rekrutmen', path: '/admin/rekrutmen', icon: UserPlus },
      { label: 'Jadwal / Shift', path: '/admin/jadwal-shift', icon: CalendarDays },
      { label: 'Izin & Cuti', path: '/admin/izin-cuti', icon: Plane },
      { label: 'Slip Gaji', path: '/admin/slip-gaji', icon: Banknote },
      { label: 'Klaim Pengeluaran', path: '/admin/klaim-pengeluaran', icon: Banknote },
    ],
  },
  {
    label: 'Toko',
    items: [
      { label: 'Pelanggan', path: '/admin/pelanggan', icon: Users },
      { label: 'Pengaturan Website', path: '/admin/website', icon: Globe },
      { label: 'Marketing', path: '/admin/marketing', icon: Megaphone },
      { label: 'Kampanye', path: '/admin/kampanye', icon: Megaphone },
      { label: 'Outlet & Mata Uang', path: '/admin/outlet', icon: MapPin },
      { label: 'Proyek', path: '/admin/proyek', icon: FolderKanban },
      { label: 'Timesheet', path: '/admin/timesheet', icon: Clock },
      { label: 'Perawatan', path: '/admin/perawatan', icon: Wrench },
      { label: 'Perbaikan', path: '/admin/perbaikan', icon: Hammer },
      { label: 'Armada', path: '/admin/armada', icon: Car },
      { label: 'Helpdesk', path: '/admin/helpdesk', icon: LifeBuoy },
      { label: 'Jejak Audit', path: '/admin/jejak-audit', icon: ShieldCheck },
      { label: 'API Lokal', path: '/admin/api-lokal', icon: Code },
      { label: 'Pengaturan', path: '/admin/pengaturan', icon: Settings2 },
    ],
  },
]

// Semua item menu datar (label + path + ikon + nama grup) — untuk pencarian.
export const MENU_FLAT = MENU_GROUPS.flatMap(g =>
  g.items.map(m => ({ ...m, group: g.label }))
)

// Item menu hanya tampil pada mode usaha tertentu (field `modes`).
// Tanpa `modes` = tampil di semua mode (retail persis seperti sekarang).
export const menuVisibleForMode = (item, businessMode) =>
  !item.modes || item.modes.includes(businessMode || 'retail')

// TK1-A2-F4: penegakan mode usaha di LEVEL RUTE (dipakai ModuleGuard di
// App.jsx), bukan hanya di menu. Menu yang disembunyikan tidak cukup:
// URL langsung (/admin/meja, /admin/dapur, /admin/penyewaan) sebelumnya
// tetap terbuka di mode yang salah. Path tanpa entri `modes` di menu
// boleh dibuka di semua mode.
export const routeAllowedForMode = (path, businessMode) => {
  const p = String(path || '').split('?')[0].replace(/\/+$/, '') || '/'
  const item = MENU_FLAT.find(m => m.path === p)
  return menuVisibleForMode(item || {}, businessMode)
}

export const filterGroupsByMode = (groups, businessMode) =>
  groups
    .map(g => ({ ...g, items: g.items.filter(m => menuVisibleForMode(m, businessMode)) }))
    .filter(g => g.items.length > 0)
