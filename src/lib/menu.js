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
  Armchair, ChefHat,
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
      { label: 'Grafik', path: '/', icon: BarChart2 },
      { label: 'Kasir', path: '/pos', icon: Monitor },
      { label: 'Toko Online', path: '/belanja', icon: Globe },
    ],
  },
  {
    label: 'Penjualan',
    items: [
      { label: 'Leads & Pipeline', path: '/leads', icon: Target },
      { label: 'Quotation', path: '/quotation', icon: FileSignature },
      { label: 'Sales Order', path: '/sales-order', icon: Receipt },
      { label: 'Delivery Order', path: '/delivery', icon: Send },
      { label: 'Sales CRM', path: '/sales', icon: Users },
      { label: 'Portal Pelanggan', path: '/portal-pelanggan', icon: Store },
      { label: 'Pesanan Online', path: '/pesanan-online', icon: ShoppingBag },
      { label: 'Keranjang Terbengkalai', path: '/keranjang-terbengkalai', icon: Clock },
      // Hanya mode Cafe/Restoran (businessMode 'cafe' di Pengaturan).
      { label: 'Meja', path: '/meja', icon: Armchair, modes: ['cafe'] },
      { label: 'Dapur', path: '/dapur', icon: ChefHat, modes: ['cafe'] },
    ],
  },
  {
    label: 'Operasional',
    items: [
      { label: 'Inventori', path: '/inventori', icon: Boxes },
      { label: 'Gudang & Lokasi', path: '/gudang', icon: Building2 },
      { label: 'Lot & Serial', path: '/lot', icon: Layers },
      { label: 'Jejak Stok', path: '/jejak-stok', icon: History },
      { label: 'Stock Opname', path: '/stock-opname', icon: ClipboardList },
      { label: 'Pembelian', path: '/pembelian', icon: ShoppingCart },
      { label: 'RFQ', path: '/rfq', icon: ClipboardPen },
      { label: 'Harga Pemasok', path: '/harga-pemasok', icon: Tag },
      { label: 'Tagihan Pemasok', path: '/tagihan-pemasok', icon: Landmark },
      { label: 'Pemasok', path: '/pemasok', icon: Truck },
      { label: 'Supply Chain', path: '/supply-chain', icon: Boxes },
      { label: 'Produksi', path: '/produksi', icon: Package },
      { label: 'Manufaktur', path: '/manufaktur', icon: Factory },
    ],
  },
  {
    label: 'Keuangan',
    items: [
      { label: 'Invoice', path: '/invoice', icon: FileText },
      { label: 'Akuntansi', path: '/akuntansi', icon: Scale },
      { label: 'Laporan Keuangan', path: '/laporan-keuangan', icon: PieChart },
      { label: 'Aging Piutang', path: '/aging-piutang', icon: Timer },
      { label: 'Rekonsiliasi Bank', path: '/rekonsiliasi-bank', icon: Landmark },
      { label: 'Pengeluaran', path: '/pengeluaran', icon: Wallet },
      { label: 'Keuangan', path: '/keuangan', icon: TrendingUp },
      { label: 'Laporan', path: '/laporan', icon: TrendingUp },
    ],
  },
  {
    label: 'HR',
    items: [
      { label: 'Pegawai', path: '/pegawai', icon: Users },
      { label: 'HR & Absensi', path: '/absen', icon: ClipboardCheck },
      { label: 'HR Modul', path: '/hr', icon: UserCog },
      { label: 'Kontrak', path: '/kontrak', icon: ScrollText },
      { label: 'Rekrutmen', path: '/rekrutmen', icon: UserPlus },
      { label: 'Jadwal / Shift', path: '/jadwal-shift', icon: CalendarDays },
      { label: 'Izin & Cuti', path: '/izin-cuti', icon: Plane },
      { label: 'Slip Gaji', path: '/slip-gaji', icon: Banknote },
      { label: 'Klaim Pengeluaran', path: '/klaim-pengeluaran', icon: Banknote },
    ],
  },
  {
    label: 'Toko',
    items: [
      { label: 'Pelanggan', path: '/pelanggan', icon: Users },
      { label: 'Pengaturan Website', path: '/website', icon: Globe },
      { label: 'Marketing', path: '/marketing', icon: Megaphone },
      { label: 'Kampanye', path: '/kampanye', icon: Megaphone },
      { label: 'Outlet & Mata Uang', path: '/outlet', icon: MapPin },
      { label: 'Proyek', path: '/proyek', icon: FolderKanban },
      { label: 'Timesheet', path: '/timesheet', icon: Clock },
      { label: 'Perawatan', path: '/perawatan', icon: Wrench },
      { label: 'Perbaikan', path: '/perbaikan', icon: Hammer },
      { label: 'Armada', path: '/armada', icon: Car },
      { label: 'Helpdesk', path: '/helpdesk', icon: LifeBuoy },
      { label: 'Jejak Audit', path: '/jejak-audit', icon: ShieldCheck },
      { label: 'API Lokal', path: '/api-lokal', icon: Code },
      { label: 'Pengaturan', path: '/pengaturan', icon: Settings2 },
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

export const filterGroupsByMode = (groups, businessMode) =>
  groups
    .map(g => ({ ...g, items: g.items.filter(m => menuVisibleForMode(m, businessMode)) }))
    .filter(g => g.items.length > 0)
