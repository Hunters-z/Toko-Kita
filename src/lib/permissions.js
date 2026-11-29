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
    lihat: ['admin', 'manajer', 'kasir', 'gudang'],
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
  if (r === 'admin') return true
  const m = String(module || '').toLowerCase()
  const a = String(action || '').toLowerCase()
  const allowed = PERMISSIONS[m]?.[a]
  return Array.isArray(allowed) && allowed.includes(r)
}

/**
 * Normalisasi jabatan bebas (teks dari db.settings.roles / employees[].role)
 * ke kunci matriks. 'Manager'/'Manajer' -> manajer, 'Kasir' -> kasir,
 * 'Gudang' -> gudang, 'Admin' -> admin, tanpa yang cocok -> karyawan.
 */
export function normalizeRole(jabatan) {
  const j = String(jabatan || '').toLowerCase()
  if (j.includes('admin')) return 'admin'
  if (j.includes('manager') || j.includes('manajer')) return 'manajer'
  if (j.includes('kasir')) return 'kasir'
  if (j.includes('gudang')) return 'gudang'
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
  if (getAdminSession()) return 'admin'
  const s = getPegawaiSession(db)
  if (!s) return null
  const emp = db?.employees?.find(e => e.id === s.employeeId)
  return normalizeRole(emp?.role)
}

// ---- Peta rute -> modul (dipakai guard rute & filter menu) ----
// Setiap path admin dipetakan ke SATU modul matriks. Path yang tidak ada
// di sini dianggap modul 'dashboard' (boleh dilihat semua peran) supaya
// rute baru tidak terkunci diam-diam; guard tetap fail-open untuk admin.
export const ROUTE_MODULE = {
  '/': 'dashboard',
  '/pos': 'pos',
  '/inventori': 'inventori',
  '/gudang': 'inventori',
  '/lot': 'inventori',
  '/jejak-stok': 'inventori',
  '/stock-opname': 'inventori',
  '/supply-chain': 'inventori',
  '/produksi': 'inventori',
  '/manufaktur': 'inventori',
  '/pembelian': 'pembelian',
  '/rfq': 'pembelian',
  '/harga-pemasok': 'pembelian',
  '/tagihan-pemasok': 'pembelian',
  '/pemasok': 'pembelian',
  '/leads': 'penjualan',
  '/quotation': 'penjualan',
  '/sales-order': 'penjualan',
  '/delivery': 'penjualan',
  '/sales': 'penjualan',
  '/portal-pelanggan': 'penjualan',
  '/pesanan-online': 'penjualan',
  '/keranjang-terbengkalai': 'penjualan',
  '/kampanye': 'penjualan',
  '/pelanggan': 'penjualan',
  '/marketing': 'penjualan',
  '/invoice': 'keuangan',
  '/pengeluaran': 'keuangan',
  '/keuangan': 'keuangan',
  '/akuntansi': 'akuntansi',
  '/laporan-keuangan': 'akuntansi',
  '/aging-piutang': 'akuntansi',
  '/rekonsiliasi-bank': 'akuntansi',
  '/pegawai': 'hr',
  '/absen': 'hr',
  '/hr': 'hr',
  '/kontrak': 'hr',
  '/rekrutmen': 'hr',
  '/jadwal-shift': 'hr',
  '/izin-cuti': 'hr',
  '/slip-gaji': 'hr',
  '/klaim-pengeluaran': 'hr',
  '/laporan': 'laporan',
  '/meja': 'pos',
  '/dapur': 'pos',
  '/pengaturan': 'pengaturan',
  '/proyek': 'proyek',
  '/timesheet': 'timesheet',
  '/perawatan': 'maintenance',
  '/perbaikan': 'perbaikan',
  '/armada': 'armada',
  '/helpdesk': 'helpdesk',
  '/outlet': 'outlet',
  '/website': 'outlet',
  '/jejak-audit': 'audit',
  '/api-lokal': 'api',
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
// entri setelah '/' TIDAK PERNAH tercapai — modul 'dashboard' mengizinkan
// semua peran (PERMISSIONS.dashboard.lihat), sehingga loop di
// firstAllowedPath selalu berhenti di entri pertama '/'. Entri-entri mati
// itu dihapus (bukan logika yang diubah) supaya tidak menyesatkan: perilaku
// pengalihan TIDAK BERUBAH — peran non-admin yang ditolak tetap diarahkan
// ke Dasbor '/'. Bila suatu hari dashboard tidak lagi boleh dilihat semua
// peran, daftar ini perlu diisi lagi dengan rute yang relevan.
const FALLBACK_ORDER = [
  '/',
 ]

/**
 * Path pertama (area admin) yang boleh dibuka peran ini. Admin -> '/'.
 * Bila tidak ada satu pun (seharusnya tidak terjadi — dashboard boleh
 * semua peran), kembalikan '/karyawan/absen' untuk pegawai.
 */
export function firstAllowedPath(role) {
  const r = String(role || '').toLowerCase()
  if (r === 'admin') return '/'
  for (const p of FALLBACK_ORDER) {
    if (roleCanAccessPath(r, p)) return p
  }
  return '/karyawan/absen'
}
