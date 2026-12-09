// Matriks hak akses granular per modul (perluasan dari peran dasar
// di src/lib/session.js — file ini TIDAK mendefinisikan ulang peran
// dasar, hanya memetakan modul + aksi ke peran yang boleh).
//
// Peran yang dikenal:
//   admin    — sesi admin (PIN admin)
//   manajer  — pegawai dengan jabatan Manager
//   kasir    — pegawai dengan jabatan Kasir
//   gudang   — pegawai dengan jabatan Gudang
//   karyawan — pegawai lain (tanpa jabatan di atas)
//
// Aksi: lihat, tambah, ubah, hapus. 'lihat' = boleh membuka halaman
// modul; tambah/ubah/hapus = boleh melakukan aksi tersebut di dalamnya.
import { getAdminSession, getPegawaiSession } from './session.js'

export const ROLES = ['admin', 'manajer', 'kasir', 'gudang', 'karyawan']

export const ROLE_LABELS = {
  admin: 'Admin',
  manajer: 'Manajer',
  kasir: 'Kasir',
  gudang: 'Gudang',
  karyawan: 'Karyawan',
}

export const MODULES = [
  { id: 'dashboard', label: 'Dasbor' },
  { id: 'pos', label: 'Kasir (POS)' },
  { id: 'inventori', label: 'Inventori' },
  { id: 'pembelian', label: 'Pembelian' },
  { id: 'penjualan', label: 'Penjualan & CRM' },
  { id: 'keuangan', label: 'Keuangan' },
  { id: 'akuntansi', label: 'Akuntansi' },
  { id: 'hr', label: 'Kepegawaian (HR)' },
  { id: 'laporan', label: 'Laporan' },
  { id: 'pengaturan', label: 'Pengaturan' },
  { id: 'proyek', label: 'Proyek' },
  { id: 'timesheet', label: 'Timesheet' },
  { id: 'maintenance', label: 'Perawatan (Maintenance)' },
  { id: 'perbaikan', label: 'Perbaikan (Repairs)' },
  { id: 'armada', label: 'Armada (Fleet)' },
  { id: 'helpdesk', label: 'Helpdesk' },
  { id: 'outlet', label: 'Outlet' },
  { id: 'audit', label: 'Jejak Audit' },
  { id: 'api', label: 'API Lokal' },
]

export const ACTIONS = ['lihat', 'tambah', 'ubah', 'hapus']

export const ACTION_LABELS = {
  lihat: 'Lihat',
  tambah: 'Tambah',
  ubah: 'Ubah',
  hapus: 'Hapus',
}

// PERMISSIONS[modul][aksi] = daftar peran yang diizinkan.
// Admin selalu punya semua hak; modul yang tidak tercantum di sini
// berarti tidak ada yang boleh (fail-closed).
export const PERMISSIONS = {
  dashboard: {
    lihat: ['admin', 'manajer', 'kasir', 'gudang', 'karyawan'],
  },
  pos: {
    lihat: ['admin', 'manajer', 'kasir'],
    tambah: ['admin', 'manajer', 'kasir'],
    ubah: ['admin', 'manajer'],
    hapus: ['admin'],
  },
  inventori: {
    lihat: ['admin', 'manajer', 'gudang'],
    tambah: ['admin', 'manajer', 'gudang'],
    ubah: ['admin', 'manajer', 'gudang'],
    hapus: ['admin', 'manajer'],
  },
  pembelian: {
    lihat: ['admin', 'manajer', 'gudang'],
    tambah: ['admin', 'manajer', 'gudang'],
    ubah: ['admin', 'manajer'],
    hapus: ['admin'],
  },
  penjualan: {
    lihat: ['admin', 'manajer', 'kasir'],
    tambah: ['admin', 'manajer', 'kasir'],
    ubah: ['admin', 'manajer'],
    hapus: ['admin'],
  },
  keuangan: {
    lihat: ['admin', 'manajer'],
    tambah: ['admin', 'manajer'],
    ubah: ['admin', 'manajer'],
    hapus: ['admin'],
  },
  akuntansi: {
    lihat: ['admin', 'manajer'],
    tambah: ['admin', 'manajer'],
    ubah: ['admin'],
    hapus: ['admin'],
  },
  hr: {
    lihat: ['admin', 'manajer'],
    tambah: ['admin', 'manajer'],
    ubah: ['admin', 'manajer'],
    hapus: ['admin'],
  },
  laporan: {
    lihat: ['admin', 'manajer'],
  },
  pengaturan: {
    lihat: ['admin'],
    tambah: ['admin'],
    ubah: ['admin'],
    hapus: ['admin'],
  },
  proyek: {
    lihat: ['admin', 'manajer', 'karyawan'],
    tambah: ['admin', 'manajer'],
    ubah: ['admin', 'manajer'],
    hapus: ['admin'],
  },
  timesheet: {
    lihat: ['admin', 'manajer', 'kasir', 'gudang', 'karyawan'],
    tambah: ['admin', 'manajer', 'kasir', 'gudang', 'karyawan'],
    ubah: ['admin', 'manajer'],
    hapus: ['admin'],
  },
  maintenance: {
    lihat: ['admin', 'manajer', 'gudang'],
    tambah: ['admin', 'manajer', 'gudang'],
    ubah: ['admin', 'manajer', 'gudang'],
    hapus: ['admin'],
  },
  perbaikan: {
    lihat: ['admin', 'manajer', 'kasir', 'gudang'],
    tambah: ['admin', 'manajer', 'kasir', 'gudang'],
    ubah: ['admin', 'manajer', 'gudang'],
    hapus: ['admin'],
  },
  armada: {
    lihat: ['admin', 'manajer', 'gudang'],
    tambah: ['admin', 'manajer'],
    ubah: ['admin', 'manajer'],
    hapus: ['admin'],
  },
  helpdesk: {
    lihat: ['admin', 'manajer', 'kasir', 'gudang', 'karyawan'],
    tambah: ['admin', 'manajer', 'kasir', 'gudang', 'karyawan'],
    ubah: ['admin', 'manajer'],
    hapus: ['admin'],
  },
  outlet: {
    lihat: ['admin', 'manajer'],
    tambah: ['admin'],
    ubah: ['admin'],
    hapus: ['admin'],
  },
  audit: {
    lihat: ['admin', 'manajer'],
    hapus: ['admin'],
  },
  api: {
    lihat: ['admin', 'manajer'],
    tambah: ['admin'],
    ubah: ['admin'],
    hapus: ['admin'],
  },
}

/**
 * Apakah peran boleh melakukan aksi pada modul?
 * Admin SELALU lolos (fail-open untuk admin): bila lookup matriks gagal
 * atau modul tidak dikenal, admin tetap boleh — jangan sampai admin
 * terkunci dari aplikasinya sendiri.
 * @param {string} role - salah satu dari ROLES
 * @param {string} module - id modul dari MODULES
 * @param {string} action - salah satu dari ACTIONS
 * @returns {boolean}
 */
export function canAccess(role, module, action) {
  const r = String(role || '').toLowerCase()
  // Fail-closed (TK1-A2-F1): string peran tak dikenal TIDAK BOLEH lolos.
  // Hanya kunci di ROLES yang diakui; 'admin' tetap lolos semua modul.
  if (!ROLES.includes(r)) return false
  if (r === 'admin') return true
  const m = String(module || '').toLowerCase()
  const a = String(action || '').toLowerCase()
  const allowed = PERMISSIONS[m]?.[a]
  return Array.isArray(allowed) && allowed.includes(r)
}

/**
 * Normalisasi jabatan bebas (teks dari db.settings.roles / employees[].role)
 * ke kunci matriks — HANYA pencocokan persis (exact match, case-insensitive)
 * terhadap nama jabatan yang dikenal.
 *
 * PERBAIKAN TK1-A2-F1 (High): versi lama memakai substring
 * (`j.includes('admin')`) sehingga jabatan teks bebas apa pun yang
 * mengandung kata "admin" — mis. "Super Admin" yang ditambahkan manajer
 * sendiri di halaman Pegawai — dipromosikan menjadi admin penuh.
 * Peran admin TIDAK PERNAH diturunkan dari jabatan pegawai: admin hanya
 * berasal dari sesi admin (getAdminSession), jadi jabatan pegawai apa
 * pun — termasuk yang persis bernama "Admin" — tidak pernah menjadi
 * 'admin' di sini. Nama tak dikenal -> 'karyawan' (fail-closed).
 */
export function normalizeRole(jabatan) {
  const j = String(jabatan || '').trim().toLowerCase()
  if (j === 'manager' || j === 'manajer') return 'manajer'
  if (j === 'kasir') return 'kasir'
  if (j === 'gudang') return 'gudang'
  return 'karyawan'
}

/** Daftar aksi yang boleh dilakukan peran pada satu modul. */
export function allowedActions(role, module) {
  return ACTIONS.filter(a => canAccess(role, module, a))
}

/** Daftar modul yang boleh dilihat peran (untuk membangun menu). */
export function visibleModules(role) {
  return MODULES.filter(m => canAccess(role, m.id, 'lihat'))
}

/**
 * Petakan sesi login aktif ke salah satu dari ROLES.
 * Admin -> 'admin'; pegawai dipetakan dari jabatan di database
 * (Manager -> manajer, Kasir -> kasir, Gudang -> gudang, lainnya
 * -> karyawan). Tanpa sesi -> null.
 * @param {object} db - database dari loadDB()
 */
export function getCurrentRole(db) {
  // TK1-A1-F4: db diteruskan supaya invalidasi sesi PIN-default
  // (getAdminSession menghapus sesi bila PIN admin masih default) bekerja.
  if (getAdminSession(db)) return 'admin'
  const s = getPegawaiSession(db)
  if (!s) return null
  const emp = db?.employees?.find(e => e.id === s.employeeId)
  return normalizeRole(emp?.role)
}

/** true bila ada sesi admin aktif (db diteruskan — lihat TK1-A1-F4). */
export function isAdminSession(db) {
  return !!getAdminSession(db)
}

// ---- Peta rute -> modul (dipakai guard rute & filter menu) ----
// Setiap path admin dipetakan ke SATU modul matriks. Path yang tidak ada
// di sini dianggap modul 'dashboard' (boleh dilihat semua peran) supaya
// rute baru tidak terkunci diam-diam; guard tetap fail-open untuk admin.
export const ROUTE_MODULE = {
  '/admin': 'dashboard',
  '/admin/pos': 'pos',
  '/admin/inventori': 'inventori',
  '/admin/gudang': 'inventori',
  '/admin/lot': 'inventori',
  '/admin/jejak-stok': 'inventori',
  '/admin/stock-opname': 'inventori',
  '/admin/supply-chain': 'inventori',
  '/admin/produksi': 'inventori',
  '/admin/manufaktur': 'inventori',
  '/admin/pembelian': 'pembelian',
  '/admin/rfq': 'pembelian',
  '/admin/harga-pemasok': 'pembelian',
  '/admin/tagihan-pemasok': 'pembelian',
  '/admin/pemasok': 'pembelian',
  '/admin/leads': 'penjualan',
  '/admin/quotation': 'penjualan',
  '/admin/sales-order': 'penjualan',
  '/admin/delivery': 'penjualan',
  '/admin/sales': 'penjualan',
  // TK1-A3-F1: Portal Pelanggan kembali admin-only (modul 'pengaturan').
  // PIN portal masih 4 digit terakhir nomor HP pelanggan — bukan kredensial
  // sungguhan — jadi rute ini tidak boleh dibuka kasir/manajer sampai ada
  // PIN pelanggan acak yang diatur admin. Pemetaan ini sekaligus
  // menyembunyikan item menunya dari peran non-admin (filter menu memakai
  // moduleForPath yang sama).
  '/admin/portal-pelanggan': 'pengaturan',
  '/admin/pesanan-online': 'penjualan',
  '/admin/keranjang-terbengkalai': 'penjualan',
  '/admin/kampanye': 'penjualan',
  '/admin/pelanggan': 'penjualan',
  '/admin/marketing': 'penjualan',
  '/admin/invoice': 'keuangan',
  '/admin/pengeluaran': 'keuangan',
  '/admin/keuangan': 'keuangan',
  '/admin/akuntansi': 'akuntansi',
  '/admin/laporan-keuangan': 'akuntansi',
  '/admin/aging-piutang': 'akuntansi',
  '/admin/rekonsiliasi-bank': 'akuntansi',
  '/admin/pegawai': 'hr',
  '/admin/absen': 'hr',
  '/admin/hr': 'hr',
  '/admin/kontrak': 'hr',
  '/admin/rekrutmen': 'hr',
  '/admin/jadwal-shift': 'hr',
  '/admin/izin-cuti': 'hr',
  '/admin/slip-gaji': 'hr',
  '/admin/klaim-pengeluaran': 'hr',
  '/admin/laporan': 'laporan',
  '/admin/meja': 'pos',
  '/admin/dapur': 'pos',
  '/admin/penyewaan': 'pos',
  '/admin/reservasi-marketplace': 'pos',
  '/admin/pengaturan': 'pengaturan',
  '/admin/proyek': 'proyek',
  '/admin/timesheet': 'timesheet',
  '/admin/perawatan': 'maintenance',
  '/admin/perbaikan': 'perbaikan',
  '/admin/armada': 'armada',
  '/admin/helpdesk': 'helpdesk',
  '/admin/outlet': 'outlet',
  '/admin/website': 'outlet',
  '/admin/jejak-audit': 'audit',
  '/admin/api-lokal': 'api',
  // Rute karyawan (area /karyawan): absen & data diri boleh semua peran;
  // POS hanya yang boleh lihat modul pos (lihat RequireKasir di App.jsx).
  '/karyawan/absen': 'dashboard',
  '/karyawan/riwayat': 'dashboard',
  '/karyawan/profil': 'dashboard',
  '/karyawan/izin': 'dashboard',
  '/karyawan/gaji': 'dashboard',
  '/karyawan/klaim': 'dashboard',
  '/karyawan/pos': 'pos',
}

/** Modul matriks untuk sebuah path (tanpa trailing slash, tanpa query). */
export function moduleForPath(path) {
  const p = String(path || '').split('?')[0].replace(/\/+$/, '') || '/'
  return ROUTE_MODULE[p] || 'dashboard'
}

/** Apakah peran boleh membuka path ini (aksi 'lihat' pada modulnya)? */
export function roleCanAccessPath(role, path) {
  return canAccess(role, moduleForPath(path), 'lihat')
}

// Urutan rute admin untuk mencari halaman pertama yang diizinkan peran
// (dipakai sebagai tujuan pengalihan saat rute ditolak — bukan error mentah).
// PERBAIKAN 2026-11-29 (N10): dulu daftar ini berisi 19 entri, tapi semua
// entri setelah '/admin' TIDAK PERNAH tercapai — modul 'dashboard' mengizinkan
// semua peran (PERMISSIONS.dashboard.lihat), sehingga loop di
// firstAllowedPath selalu berhenti di entri pertama '/'. Entri-entri mati
// itu dihapus (bukan logika yang diubah) supaya tidak menyesatkan: perilaku
// pengalihan TIDAK BERUBAH — peran non-admin yang ditolak tetap diarahkan
// ke Dasbor '/admin'. Bila suatu hari dashboard tidak lagi boleh dilihat semua
// peran, daftar ini perlu diisi lagi dengan rute yang relevan.
const FALLBACK_ORDER = [
  '/admin',
 ]

/**
 * Path pertama (area admin) yang boleh dibuka peran ini. Admin -> '/admin'.
 * Bila tidak ada satu pun (seharusnya tidak terjadi — dashboard boleh
 * semua peran), kembalikan '/karyawan/absen' untuk pegawai.
 */
export function firstAllowedPath(role) {
  const r = String(role || '').toLowerCase()
  if (r === 'admin') return '/admin'
  for (const p of FALLBACK_ORDER) {
    if (roleCanAccessPath(r, p)) return p
  }
  return '/karyawan/absen'
}
