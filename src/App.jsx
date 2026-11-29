import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { loadDB } from './lib/store.js'
import { getAdminSession, getPegawaiSession } from './lib/session.js'
import { getCurrentRole, canAccess, roleCanAccessPath, firstAllowedPath } from './lib/permissions.js'
import AdminLayout from './components/AdminLayout.jsx'
import KaryawanLayout from './components/KaryawanLayout.jsx'
import Login from './pages/Login.jsx'
import Dashboard from './pages/Dashboard.jsx'
import POS from './pages/POS.jsx'
import Inventory from './pages/Inventory.jsx'
import Invoices from './pages/Invoices.jsx'
import Customers from './pages/Customers.jsx'
import Suppliers from './pages/Suppliers.jsx'
import Expenses from './pages/Expenses.jsx'
import Reports from './pages/Reports.jsx'
import Employees from './pages/Employees.jsx'
import Attendance from './pages/Attendance.jsx'
import Purchases from './pages/Purchases.jsx'
import Bundles from './pages/Bundles.jsx'
import Finance from './pages/Finance.jsx'
import SalesCRM from './pages/SalesCRM.jsx'
import WebsiteBuilder from './pages/WebsiteBuilder.jsx'
import SupplyChain from './pages/SupplyChain.jsx'
import HumanResources from './pages/HumanResources.jsx'
import Marketing from './pages/Marketing.jsx'
import SettingsPage from './pages/Settings.jsx'
import StockOpname from './pages/StockOpname.jsx'
import KaryawanAbsen from './pages/KaryawanAbsen.jsx'
import KaryawanRiwayat from './pages/KaryawanRiwayat.jsx'
import KaryawanProfil from './pages/KaryawanProfil.jsx'
import KaryawanPOS from './pages/KaryawanPOS.jsx'
import KaryawanIzin from './pages/KaryawanIzin.jsx'
import KaryawanGaji from './pages/KaryawanGaji.jsx'
import PublicStore from './pages/PublicStore.jsx'
// Halaman baru (fitur Odoo, 2026-11-28)
import Leads from './pages/Leads.jsx'
import Quotations from './pages/Quotations.jsx'
import SalesOrders from './pages/SalesOrders.jsx'
import Deliveries from './pages/Deliveries.jsx'
import CustomerPortal from './pages/CustomerPortal.jsx'
import OnlineOrders from './pages/OnlineOrders.jsx'
import AbandonedCarts from './pages/AbandonedCarts.jsx'
import Campaigns from './pages/Campaigns.jsx'
import Warehouses from './pages/Warehouses.jsx'
import Lots from './pages/Lots.jsx'
import StockMoves from './pages/StockMoves.jsx'
import RFQ from './pages/RFQ.jsx'
import SupplierPrices from './pages/SupplierPrices.jsx'
import VendorBills from './pages/VendorBills.jsx'
import Manufacturing from './pages/Manufacturing.jsx'
import Accounting from './pages/Accounting.jsx'
import FinancialReports from './pages/FinancialReports.jsx'
import Aging from './pages/Aging.jsx'
import BankReconciliation from './pages/BankReconciliation.jsx'
import Contracts from './pages/Contracts.jsx'
import Recruitment from './pages/Recruitment.jsx'
import WorkSchedules from './pages/WorkSchedules.jsx'
import ExpenseClaims from './pages/ExpenseClaims.jsx'
import Projects from './pages/Projects.jsx'
import Timesheets from './pages/Timesheets.jsx'
import Maintenance from './pages/Maintenance.jsx'
import Repairs from './pages/Repairs.jsx'
import Fleet from './pages/Fleet.jsx'
import Helpdesk from './pages/Helpdesk.jsx'
import Outlets from './pages/Outlets.jsx'
import Tables from './pages/Tables.jsx'
import Kitchen from './pages/Kitchen.jsx'
import AuditTrail from './pages/AuditTrail.jsx'
import ApiDocs from './pages/ApiDocs.jsx'
import { Toaster } from './components/ui/use-toast.jsx'

const Protected = ({ role, children }) => {
  const db = loadDB()
  const admin = getAdminSession()
  const pegawai = getPegawaiSession(db)
  const loc = useLocation()
  // Area admin ("/") kini boleh dimasuki sesi admin ATAU pegawai — manajer,
  // kasir, dan gudang masuk lewat sini untuk modul yang diizinkan matriks.
  // Modul per rute dijaga ModuleGuard di bawah; tanpa sesi apa pun -> login.
  if (role === 'admin' && !admin && !pegawai) return <Navigate to="/login" state={{ dari: loc.pathname }} replace />
  if (role === 'karyawan' && !pegawai) return <Navigate to="/login" state={{ dari: loc.pathname }} replace />
  return children
}

// Penjaga modul (matriks hak akses, permissions.js): rute yang tidak
// diizinkan untuk peran ini dialihkan ke halaman pertama yang diizinkan
// (biasanya Dasbor) — bukan halaman error mentah. Admin selalu lolos.
const ModuleGuard = ({ children }) => {
  const db = loadDB()
  const role = getCurrentRole(db)
  const loc = useLocation()
  if (!role) return <Navigate to="/login" state={{ dari: loc.pathname }} replace />
  if (!roleCanAccessPath(role, loc.pathname)) return <Navigate to={firstAllowedPath(role)} replace />
  return children
}

// Penjaga peran: halaman Kasir karyawan hanya boleh dibuka pegawai
// ber-role Kasir. Sebelumnya filter hanya ada di menu (tampilan) —
// route /karyawan/pos bisa dibuka langsung lewat URL oleh peran lain.
const RequireKasir = ({ children }) => {
  const db = loadDB()
  const role = getCurrentRole(db)
  if (!canAccess(role, 'pos', 'lihat')) return <Navigate to="/karyawan/absen" replace />
  return children
}

// Rute /login & catch-all sebagai KOMPONEN (bukan ternary inline di App):
// App hanya me-render sekali per muat halaman penuh, jadi ternary inline
// membekukan nilai sesi saat itu — setelah reload dalam keadaan login,
// /login membeku jadi <Navigate to="/"> dan logout SPA menampilkan halaman
// kosong (hanya Toaster). Komponen ini membaca sesi SEGAR tiap kali Routes
// me-render-nya, jadi tidak pernah basi.
const LoginRoute = () => {
  const db = loadDB()
  const admin = getAdminSession()
  const pegawai = getPegawaiSession(db)
  if (admin) return <Navigate to="/" replace />
  if (pegawai) return <Navigate to="/karyawan/absen" replace />
  return <Login />
}

const CatchAllRoute = () => {
  const db = loadDB()
  const admin = getAdminSession()
  const pegawai = getPegawaiSession(db)
  return <Navigate to={admin ? '/' : pegawai ? '/karyawan/absen' : '/login'} replace />
}

export default function App() {
  return (
    <>
      <Routes>
        <Route path="/login" element={<LoginRoute />} />

        <Route path="/" element={<Protected role="admin"><AdminLayout/></Protected>}>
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
           <Route path="portal-pelanggan" element={<ModuleGuard><CustomerPortal/></ModuleGuard>}/>
           <Route path="pesanan-online" element={<ModuleGuard><OnlineOrders/></ModuleGuard>}/>
           <Route path="meja" element={<ModuleGuard><Tables/></ModuleGuard>}/>
           <Route path="dapur" element={<ModuleGuard><Kitchen/></ModuleGuard>}/>
           <Route path="keranjang-terbengkalai" element={<ModuleGuard><AbandonedCarts/></ModuleGuard>}/>
           <Route path="kampanye" element={<ModuleGuard><Campaigns/></ModuleGuard>}/>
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
           <Route path="pos" element={<RequireKasir><KaryawanPOS/></RequireKasir>}/>
           <Route path="izin" element={<KaryawanIzin/>}/>
           <Route path="gaji" element={<KaryawanGaji/>}/>
           <Route path="klaim" element={<ExpenseClaims/>}/>
        </Route>

        <Route path="*" element={<CatchAllRoute />} />
        <Route path="/belanja" element={<PublicStore/>}/>
      </Routes>
      <Toaster />
    </>
  )
}
