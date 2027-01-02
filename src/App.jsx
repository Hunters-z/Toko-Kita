import { lazy, Suspense, useEffect } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { loadDB } from './lib/store.js'
import { applyFavicon } from './lib/logo.js'
import { getAdminSession, getPegawaiSession } from './lib/session.js'
import { getCurrentRole, canAccess, roleCanAccessPath, firstAllowedPath } from './lib/permissions.js'
import { routeAllowedForMode } from './lib/menu.js'
import { getBusinessMode } from './lib/businessMode.js'
import AdminLayout from './components/AdminLayout.jsx'
import KaryawanLayout from './components/KaryawanLayout.jsx'
import Login from './pages/Login.jsx'
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'))
const POS = lazy(() => import('./pages/POS.jsx'))
const Inventory = lazy(() => import('./pages/Inventory.jsx'))
const Invoices = lazy(() => import('./pages/Invoices.jsx'))
const Customers = lazy(() => import('./pages/Customers.jsx'))
const Suppliers = lazy(() => import('./pages/Suppliers.jsx'))
const Expenses = lazy(() => import('./pages/Expenses.jsx'))
const Reports = lazy(() => import('./pages/Reports.jsx'))
const Employees = lazy(() => import('./pages/Employees.jsx'))
const Attendance = lazy(() => import('./pages/Attendance.jsx'))
const Purchases = lazy(() => import('./pages/Purchases.jsx'))
const Bundles = lazy(() => import('./pages/Bundles.jsx'))
const Finance = lazy(() => import('./pages/Finance.jsx'))
const SalesCRM = lazy(() => import('./pages/SalesCRM.jsx'))
const WebsiteBuilder = lazy(() => import('./pages/WebsiteBuilder.jsx'))
const SupplyChain = lazy(() => import('./pages/SupplyChain.jsx'))
const HumanResources = lazy(() => import('./pages/HumanResources.jsx'))
const Marketing = lazy(() => import('./pages/Marketing.jsx'))
const SettingsPage = lazy(() => import('./pages/Settings.jsx'))
const StockOpname = lazy(() => import('./pages/StockOpname.jsx'))
const KaryawanAbsen = lazy(() => import('./pages/KaryawanAbsen.jsx'))
const KaryawanRiwayat = lazy(() => import('./pages/KaryawanRiwayat.jsx'))
const KaryawanProfil = lazy(() => import('./pages/KaryawanProfil.jsx'))
const KaryawanPOS = lazy(() => import('./pages/KaryawanPOS.jsx'))
const KaryawanIzin = lazy(() => import('./pages/KaryawanIzin.jsx'))
const KaryawanGaji = lazy(() => import('./pages/KaryawanGaji.jsx'))
const KaryawanPengaturan = lazy(() => import('./pages/KaryawanPengaturan.jsx'))
const KaryawanIdCard = lazy(() => import('./pages/KaryawanIdCard.jsx'))
import PublicStore from './pages/PublicStore.jsx'
// Halaman baru (fitur Odoo, 2026-11-28)
const Leads = lazy(() => import('./pages/Leads.jsx'))
const Quotations = lazy(() => import('./pages/Quotations.jsx'))
const SalesOrders = lazy(() => import('./pages/SalesOrders.jsx'))
const Deliveries = lazy(() => import('./pages/Deliveries.jsx'))
const CustomerPortal = lazy(() => import('./pages/CustomerPortal.jsx'))
const OnlineOrders = lazy(() => import('./pages/OnlineOrders.jsx'))
const AbandonedCarts = lazy(() => import('./pages/AbandonedCarts.jsx'))
const Campaigns = lazy(() => import('./pages/Campaigns.jsx'))
const Coupons = lazy(() => import('./pages/Coupons.jsx'))
const Warehouses = lazy(() => import('./pages/Warehouses.jsx'))
const Lots = lazy(() => import('./pages/Lots.jsx'))
const StockMoves = lazy(() => import('./pages/StockMoves.jsx'))
const RFQ = lazy(() => import('./pages/RFQ.jsx'))
const SupplierPrices = lazy(() => import('./pages/SupplierPrices.jsx'))
const VendorBills = lazy(() => import('./pages/VendorBills.jsx'))
const Manufacturing = lazy(() => import('./pages/Manufacturing.jsx'))
const Accounting = lazy(() => import('./pages/Accounting.jsx'))
const FinancialReports = lazy(() => import('./pages/FinancialReports.jsx'))
const Aging = lazy(() => import('./pages/Aging.jsx'))
const BankReconciliation = lazy(() => import('./pages/BankReconciliation.jsx'))
const Contracts = lazy(() => import('./pages/Contracts.jsx'))
const Recruitment = lazy(() => import('./pages/Recruitment.jsx'))
const WorkSchedules = lazy(() => import('./pages/WorkSchedules.jsx'))
const ExpenseClaims = lazy(() => import('./pages/ExpenseClaims.jsx'))
const Projects = lazy(() => import('./pages/Projects.jsx'))
const Timesheets = lazy(() => import('./pages/Timesheets.jsx'))
const Maintenance = lazy(() => import('./pages/Maintenance.jsx'))
const Repairs = lazy(() => import('./pages/Repairs.jsx'))
const Fleet = lazy(() => import('./pages/Fleet.jsx'))
const Helpdesk = lazy(() => import('./pages/Helpdesk.jsx'))
const Outlets = lazy(() => import('./pages/Outlets.jsx'))
const Tables = lazy(() => import('./pages/Tables.jsx'))
const Kitchen = lazy(() => import('./pages/Kitchen.jsx'))
const Rentals = lazy(() => import('./pages/Rentals.jsx'))
const MarketplaceReservations = lazy(() => import('./pages/MarketplaceReservations.jsx'))
const AuditTrail = lazy(() => import('./pages/AuditTrail.jsx'))
const ApiDocs = lazy(() => import('./pages/ApiDocs.jsx'))
import { Toaster } from './components/ui/use-toast.jsx'
import AnimasiHalus from './components/AnimasiHalus.jsx'
import { PwaUpdateBanner } from './components/InstallPwaButton.jsx'

const Protected = ({ role, children }) => {
  const db = loadDB()
  // TK1-A1-F4: db diteruskan supaya invalidasi sesi PIN-default bekerja.
  const admin = getAdminSession(db)
  const pegawai = getPegawaiSession(db)
  const loc = useLocation()
  // Karyawan murni (2026-12-10): area admin ("/admin") HANYA untuk sesi
  // admin. Karyawan (manajer/kasir/gudang/karyawan) yang membuka /admin
  // dialihkan ke /karyawan/absen — bukan ke login (mereka sudah login).
  // Modul per rute dijaga ModuleGuard di bawah; tanpa sesi apa pun -> login.
  if (role === 'admin' && !admin) return <Navigate to={pegawai ? '/karyawan/absen' : '/portal'} state={{ dari: loc.pathname }} replace />
  if (role === 'karyawan' && !pegawai) return <Navigate to={admin ? '/admin' : '/portal'} state={{ dari: loc.pathname }} replace />
  return children
}

// Penjaga modul (matriks hak akses, permissions.js): rute yang tidak
// diizinkan untuk peran ini dialihkan ke halaman pertama yang diizinkan
// (biasanya Dasbor) — bukan halaman error mentah. Admin selalu lolos.
// TK1-A2-F4: penjaga ini JUGA menegakkan mode usaha di level rute —
// /admin/meja & /admin/dapur hanya di mode cafe, /admin/penyewaan hanya
// di mode rental. Menyembunyikan dari menu saja tidak cukup karena URL
// langsung sebelumnya tetap membuka modul mode-terkunci.
const ModuleGuard = ({ children }) => {
  const db = loadDB()
  const role = getCurrentRole(db)
  const loc = useLocation()
  if (!role) return <Navigate to="/portal" state={{ dari: loc.pathname }} replace />
  if (!roleCanAccessPath(role, loc.pathname)) return <Navigate to={firstAllowedPath(role)} replace />
  if (!routeAllowedForMode(loc.pathname, getBusinessMode(db.settings))) return <Navigate to={firstAllowedPath(role)} replace />
  return children
}

// Penjaga peran: halaman Kasir karyawan hanya boleh dibuka karyawan
// ber-role Kasir. Sebelumnya filter hanya ada di menu (tampilan) —
// route /karyawan/pos bisa dibuka langsung lewat URL oleh peran lain.
const RequireOpname = ({ children }) => {
  const db = loadDB()
  const role = getCurrentRole(db)
  if (!canAccess(role, 'opname', 'lihat')) return <Navigate to="/karyawan/absen" replace />
  return children
}
// Inventory karyawan HANYA Admin Gudang (Crew/Gudang biasa/Kasir/
// Manajer dialihkan; Admin utama memakai /admin/inventori).
const RequireInventoriKaryawan = ({ children }) => {
  const db = loadDB()
  const role = getCurrentRole(db)
  if (role !== 'admin-gudang' || !canAccess(role, 'inventori', 'lihat')) return <Navigate to="/karyawan/absen" replace />
  return children
}
const RequireKasir = ({ children }) => {
  const db = loadDB()
  const role = getCurrentRole(db)
  if (!canAccess(role, 'pos', 'lihat')) return <Navigate to="/karyawan/absen" replace />
  return children
}

// Rute /portal & catch-all sebagai KOMPONEN (bukan ternary inline di App):
// App hanya me-render sekali per muat halaman penuh, jadi ternary inline
// membekukan nilai sesi saat itu — setelah reload dalam keadaan login,
// /portal membeku jadi <Navigate to="/admin"> dan logout SPA menampilkan halaman
// kosong (hanya Toaster). Komponen ini membaca sesi SEGAR tiap kali Routes
// me-render-nya, jadi tidak pernah basi.
const PortalRoute = () => {
  const db = loadDB()
  // TK1-A1-F4: db diteruskan supaya invalidasi sesi PIN-default bekerja.
  const admin = getAdminSession(db)
  const pegawai = getPegawaiSession(db)
  if (admin) return <Navigate to="/admin" replace />
  if (pegawai) return <Navigate to="/karyawan/absen" replace />
  return <Login />
}

// /login lama -> /portal (satu pintu), state tujuan dipertahankan.
const LoginRedirect = () => {
  const loc = useLocation()
  return <Navigate to="/portal" state={loc.state} replace />
}

const CatchAllRoute = () => {
  const db = loadDB()
  // TK1-A1-F4: db diteruskan supaya invalidasi sesi PIN-default bekerja.
  const admin = getAdminSession(db)
  const pegawai = getPegawaiSession(db)
  return <Navigate to={admin ? '/admin' : pegawai ? '/karyawan/absen' : '/portal'} replace />
}

// /belanja lama (QR meja tercetak) dialihkan ke / dengan query
// dipertahankan — /belanja?meja=X tetap sampai ke toko sebagai /?meja=X.
const BelanjaRedirect = () => {
  const loc = useLocation()
  return <Navigate to={{ pathname: '/', search: loc.search }} replace />
}

export default function App() {
  // Favicon dinamis (2026-11-30): pakai logo usaha bila ada, kembali ke
  // /favicon.svg bila tidak ada. Ikut berubah saat logo disimpan di
  // Pengaturan (event 'tk:settings' dari set()).
  useEffect(() => {
    const terapkan = () => {
      try { applyFavicon(loadDB().settings?.logo || '') } catch { /* abaikan */ }
    }
    terapkan()
    window.addEventListener('tk:settings', terapkan)
    return () => window.removeEventListener('tk:settings', terapkan)
  }, [])
  return (
    <>
      {/* Gulir halus Lenis (rute publik) + reveal GSAP; mati saat
          prefers-reduced-motion. Lihat components/AnimasiHalus.jsx. */}
      <AnimasiHalus />
      <PwaUpdateBanner />
      <Suspense fallback={<div className="flex min-h-screen items-center justify-center p-8 text-sm text-muted-foreground">Memuat halaman…</div>}>
      <Routes>
        <Route path="/portal" element={<PortalRoute />} />
        <Route path="/login" element={<LoginRedirect />} />

        {/* Toko online adalah halaman utama (index, publik, tanpa login). */}
        <Route path="/" element={<PublicStore/>}/>
        {/* Alamat lama /belanja dialihkan ke / (query dipertahankan). */}
        <Route path="/belanja" element={<BelanjaRedirect/>}/>
        {/* Portal pelanggan publik: pelanggan masuk dari etalase (tombol
            Akun Saya) dengan nomor HP + PIN yang diatur admin. */}
        <Route path="/pelanggan" element={<CustomerPortal/>}/>
        <Route path="/portal-pelanggan" element={<Navigate to="/pelanggan" replace />}/>

        <Route path="/admin" element={<Protected role="admin"><AdminLayout/></Protected>}>
           <Route index element={<ModuleGuard><Dashboard/></ModuleGuard>}/>
           <Route path="pos" element={<ModuleGuard><POS/></ModuleGuard>}/>
           <Route path="inventori" element={<ModuleGuard><Inventory/></ModuleGuard>}/>
           <Route path="invoice" element={<ModuleGuard><Invoices/></ModuleGuard>}/>
           <Route path="pelanggan" element={<ModuleGuard><Customers/></ModuleGuard>}/>
           <Route path="pemasok" element={<ModuleGuard><Suppliers/></ModuleGuard>}/>
           <Route path="pengeluaran" element={<ModuleGuard><Expenses/></ModuleGuard>}/>
           <Route path="laporan" element={<ModuleGuard><Reports/></ModuleGuard>}/>
           <Route path="pegawai" element={<ModuleGuard><Employees/></ModuleGuard>}/>
           <Route path="absen" element={<ModuleGuard><Attendance/></ModuleGuard>}/>
           <Route path="pembelian" element={<ModuleGuard><Purchases/></ModuleGuard>}/>
           <Route path="produksi" element={<ModuleGuard><Bundles/></ModuleGuard>}/>
           <Route path="stock-opname" element={<ModuleGuard><StockOpname/></ModuleGuard>}/>
           <Route path="keuangan" element={<ModuleGuard><Finance/></ModuleGuard>}/>
           <Route path="sales" element={<ModuleGuard><SalesCRM/></ModuleGuard>}/>
           <Route path="website" element={<ModuleGuard><WebsiteBuilder/></ModuleGuard>}/>
           <Route path="supply-chain" element={<ModuleGuard><SupplyChain/></ModuleGuard>}/>
           <Route path="hr" element={<ModuleGuard><HumanResources/></ModuleGuard>}/>
           <Route path="marketing" element={<ModuleGuard><Marketing/></ModuleGuard>}/>
           <Route path="izin-cuti" element={<ModuleGuard><KaryawanIzin/></ModuleGuard>}/>
           <Route path="slip-gaji" element={<ModuleGuard><KaryawanGaji/></ModuleGuard>}/>
           <Route path="pengaturan" element={<ModuleGuard><SettingsPage/></ModuleGuard>}/>
           {/* Penjualan & CRM */}
           <Route path="leads" element={<ModuleGuard><Leads/></ModuleGuard>}/>
           <Route path="quotation" element={<ModuleGuard><Quotations/></ModuleGuard>}/>
           <Route path="sales-order" element={<ModuleGuard><SalesOrders/></ModuleGuard>}/>
           <Route path="delivery" element={<ModuleGuard><Deliveries/></ModuleGuard>}/>
           <Route path="portal-pelanggan" element={<Navigate to="/pelanggan" replace />}/>
           <Route path="pesanan-online" element={<ModuleGuard><OnlineOrders/></ModuleGuard>}/>
           <Route path="meja" element={<ModuleGuard><Tables/></ModuleGuard>}/>
           <Route path="dapur" element={<ModuleGuard><Kitchen/></ModuleGuard>}/>
           <Route path="penyewaan" element={<ModuleGuard><Rentals/></ModuleGuard>}/>
           <Route path="reservasi-marketplace" element={<ModuleGuard><MarketplaceReservations/></ModuleGuard>}/>
           <Route path="keranjang-terbengkalai" element={<ModuleGuard><AbandonedCarts/></ModuleGuard>}/>
           <Route path="kampanye" element={<ModuleGuard><Campaigns/></ModuleGuard>}/>
           <Route path="kupon" element={<ModuleGuard><Coupons/></ModuleGuard>}/>
           {/* Inventori & gudang */}
           <Route path="gudang" element={<ModuleGuard><Warehouses/></ModuleGuard>}/>
           <Route path="lot" element={<ModuleGuard><Lots/></ModuleGuard>}/>
           <Route path="jejak-stok" element={<ModuleGuard><StockMoves/></ModuleGuard>}/>
           <Route path="rfq" element={<ModuleGuard><RFQ/></ModuleGuard>}/>
           <Route path="harga-pemasok" element={<ModuleGuard><SupplierPrices/></ModuleGuard>}/>
           <Route path="tagihan-pemasok" element={<ModuleGuard><VendorBills/></ModuleGuard>}/>
           <Route path="manufaktur" element={<ModuleGuard><Manufacturing/></ModuleGuard>}/>
           {/* Keuangan & akuntansi */}
           <Route path="akuntansi" element={<ModuleGuard><Accounting/></ModuleGuard>}/>
           <Route path="laporan-keuangan" element={<ModuleGuard><FinancialReports/></ModuleGuard>}/>
           <Route path="aging-piutang" element={<ModuleGuard><Aging/></ModuleGuard>}/>
           <Route path="rekonsiliasi-bank" element={<ModuleGuard><BankReconciliation/></ModuleGuard>}/>
           {/* HR */}
           <Route path="kontrak" element={<ModuleGuard><Contracts/></ModuleGuard>}/>
           <Route path="rekrutmen" element={<ModuleGuard><Recruitment/></ModuleGuard>}/>
           <Route path="jadwal-shift" element={<ModuleGuard><WorkSchedules/></ModuleGuard>}/>
           <Route path="klaim-pengeluaran" element={<ModuleGuard><ExpenseClaims/></ModuleGuard>}/>
           {/* Proyek & layanan */}
           <Route path="proyek" element={<ModuleGuard><Projects/></ModuleGuard>}/>
           <Route path="timesheet" element={<ModuleGuard><Timesheets/></ModuleGuard>}/>
           <Route path="perawatan" element={<ModuleGuard><Maintenance/></ModuleGuard>}/>
           <Route path="perbaikan" element={<ModuleGuard><Repairs/></ModuleGuard>}/>
           <Route path="armada" element={<ModuleGuard><Fleet/></ModuleGuard>}/>
           <Route path="helpdesk" element={<ModuleGuard><Helpdesk/></ModuleGuard>}/>
           {/* Sistem */}
           <Route path="outlet" element={<ModuleGuard><Outlets/></ModuleGuard>}/>
           <Route path="jejak-audit" element={<ModuleGuard><AuditTrail/></ModuleGuard>}/>
           <Route path="api-lokal" element={<ModuleGuard><ApiDocs/></ModuleGuard>}/>
        </Route>

        <Route path="/karyawan" element={<Protected role="karyawan"><KaryawanLayout/></Protected>}>
           <Route index element={<Navigate to="/karyawan/absen" replace />} />
           <Route path="absen" element={<KaryawanAbsen />}/>
           <Route path="riwayat" element={<KaryawanRiwayat />}/>
           <Route path="profil" element={<KaryawanProfil />}/>
           <Route path="pengaturan" element={<KaryawanPengaturan/>}/>
           <Route path="pos" element={<RequireKasir><KaryawanPOS/></RequireKasir>}/>
           <Route path="izin" element={<KaryawanIzin/>}/>
           <Route path="gaji" element={<KaryawanGaji/>}/>
           <Route path="klaim" element={<ExpenseClaims/>}/>
           <Route path="id-card" element={<KaryawanIdCard/>}/>
           <Route path="inventori" element={<RequireInventoriKaryawan><Inventory/></RequireInventoriKaryawan>}/>
           <Route path="opname" element={<RequireOpname><StockOpname/></RequireOpname>}/>
        </Route>

        <Route path="*" element={<CatchAllRoute />} />
      </Routes>
      </Suspense>
      <Toaster />
    </>
  )
}
