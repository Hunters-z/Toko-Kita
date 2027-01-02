// Matriks hak akses granular per modul (perluasan dari peran dasar
// di src/lib/session.js — file ini TIDAK mendefinisikan ulang peran
// dasar, hanya memetakan modul + aksi ke peran yang boleh).
//
// Peran yang dikenal:
//   admin        — sesi admin utama (PIN admin)
//   manajer      — karyawan dengan jabatan Manager/Manajer
//   kasir        — karyawan dengan jabatan Kasir
//   crew         — Crew: fitur karyawan miliknya + Stock Opname cabang
//                  ditetapkan saja (tanpa Inventory/POS)
//   gudang       — Gudang biasa: sama seperti Crew (opname saja,
//                  TANPA Inventory/POS; data Gudang lama tetap Gudang
//                  biasa, tidak otomatis naik jadi Admin Gudang)
//   admin-gudang — Admin Gudang: Inventory + Stock Opname cabang
//                  ditetapkan + fitur miliknya (tanpa POS/keuangan/
//                  pengaturan toko/kupon/data karyawan lain)
//   karyawan     — karyawan lain (tanpa jabatan di atas)
//
// Aksi: lihat, tambah, ubah, hapus. 'lihat' = boleh membuka halaman
// modul; tambah/ubah/hapus = boleh melakukan aksi tersebut di dalamnya.
import { getAdminSession, getPegawaiSession } from './session.js'

export const ROLES = ['admin', 'manajer', 'kasir', 'crew', 'gudang', 'admin-gudang', 'karyawan']

export const ROLE_LABELS = {
  admin: 'Admin',
  manajer: 'Manajer',
  kasir: 'Kasir',
  crew: 'Crew',
  gudang: 'Gudang',
  'admin-gudang': 'Admin Gudang',
  karyawan: 'Karyawan',
}

export const MODULES = [
  { id: 'dashboard', label: 'Dasbor' },
  { id: 'pos', label: 'Kasir (POS)' },
  { id: 'inventori', label: 'Inventori' },
  { id: 'opname', label: 'Stock Opname' },
  { id: 'pembelian', label: 'Pembelian' },
  { id: 'penjualan', label: 'Penjualan & CRM' },
  { id: 'keuangan', label: 'Keuangan' },
  { id: 'akuntansi', label: 'Akuntansi' },
  { id: 'hr', label: 'Karyawan (HR)' },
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
    lihat: ['admin', 'manajer', 'kasir', 'crew', 'gudang', 'admin-gudang', 'karyawan'],
  },
  pos: {
    lihat: ['admin', 'manajer', 'kasir'],
    tambah: ['admin', 'manajer', 'kasir'],
    ubah: ['admin', 'manajer'],
    hapus: ['admin'],
  },
  // Inventory HANYA Admin utama + Admin Gudang (perintah paduka
  // 2027-01-02). Manajer/Gudang biasa/Crew tidak lagi melihatnya.
  // Hapus produk global tetap Admin utama saja: Admin Gudang terikat
  // cabang ditetapkan, menghapus produk berdampak semua cabang.
  inventori: {
    lihat: ['admin', 'admin-gudang'],
    tambah: ['admin', 'admin-gudang'],
    ubah: ['admin', 'admin-gudang'],
    hapus: ['admin'],
  },
  // Stock Opname terpisah dari Inventory: Crew/Gudang/Admin Gudang
  // terkunci cabang ditetapkan + Admin utama. Manajer kehilangan
  // Inventory dan Opname (keputusan turunan perintah paduka).
  opname: {
    lihat: ['admin', 'crew', 'gudang', 'admin-gudang'],
    tambah: ['admin', 'crew', 'gudang', 'admin-gudang'],
    ubah: ['admin', 'crew', 'gudang', 'admin-gudang'],
  },
  pembelian: {
    lihat: ['admin', 'manajer'],
    tambah: ['admin', 'manajer'],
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
    lihat: ['admin', 'manajer'],
    tambah: ['admin', 'manajer'],
    ubah: ['admin', 'manajer'],
    hapus: ['admin'],
  },
  perbaikan: {
    lihat: ['admin', 'manajer', 'kasir'],
    tambah: ['admin', 'manajer', 'kasir'],
    ubah: ['admin', 'manajer'],
    hapus: ['admin'],
  },
  armada: {
    lihat: ['admin', 'manajer'],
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
 * sendiri di halaman Karyawan — dipromosikan menjadi admin penuh.
 * Peran admin TIDAK PERNAH diturunkan dari jabatan pegawai: admin hanya
 * berasal dari sesi admin (getAdminSession), jadi jabatan karyawan apa
 * pun — termasuk yang persis bernama "Admin" — tidak pernah menjadi
 * 'admin' di sini. Nama tak dikenal -> 'karyawan' (fail-closed).
 */
export function normalizeRole(jabatan) {
  const j = String(jabatan || '').trim().toLowerCase()
  if (j === 'manager' || j === 'manajer') return 'manajer'
  if (j === 'kasir') return 'kasir'
  if (j === 'crew') return 'crew'
  if (j === 'admin gudang' || j === 'admin-gudang') return 'admin-gudang'
  if (j === 'gudang') return 'gudang'
  return 'karyawan'
}

/** Role terbatas cabang: hanya fitur miliknya + opname (+inventori Admin Gudang). */
export const ROLE_TERBATAS = ['crew', 'gudang', 'admin-gudang']
export const isRoleTerbatas = role => ROLE_TERBATAS.includes(String(role || '').toLowerCase())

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
 * Admin -> 'admin'; karyawan dipetakan dari jabatan di database
 * (Manager -> manajer, Kasir -> kasir, Crew -> crew, Gudang ->
 * gudang biasa, Admin Gudang -> admin-gudang, lainnya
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
// Setiap path admin/karyawan dipetakan ke SATU modul matriks. Path yang
// tidak ada di sini FAIL-CLOSED (S8): rute baru wajib didaftarkan di
// peta ini sebelum bisa dibuka peran mana pun.
export const ROUTE_MODULE = {
  '/admin': 'dashboard',
  '/admin/pos': 'pos',
  '/admin/inventori': 'inventori',
  '/admin/gudang': 'inventori',
  '/admin/lot': 'inventori',
  '/admin/jejak-stok': 'inventori',
  '/admin/stock-opname': 'opname',
  '/karyawan/opname': 'opname',
  '/karyawan/inventori': 'inventori',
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
  // Kupon & Gift Card (2026-12-23): menu admin saja — daftar kode aktif
  // tidak boleh terlihat kasir/manajer (modul 'pengaturan' = admin saja).
  '/admin/kupon': 'pengaturan',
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
  '/karyawan': 'dashboard',
  '/karyawan/absen': 'dashboard',
  '/karyawan/riwayat': 'dashboard',
  '/karyawan/profil': 'dashboard',
  '/karyawan/izin': 'dashboard',
  '/karyawan/gaji': 'dashboard',
  '/karyawan/klaim': 'dashboard',
  '/karyawan/pos': 'pos',
  '/karyawan/pengaturan': 'dashboard',
  '/karyawan/id-card': 'dashboard',
}

/** Modul matriks untuk sebuah path (tanpa trailing slash, tanpa query). */
export function moduleForPath(path) {
  const p = String(path || '').split('?')[0].replace(/\/+$/, '') || '/'
  return ROUTE_MODULE[p] || null
}

/** Apakah peran boleh membuka path ini (aksi 'lihat' pada modulnya)? */
export function roleCanAccessPath(role, path) {
  const p = String(path || '').split('?')[0]
  // Area /admin tidak pernah untuk Crew/Gudang/Admin Gudang/karyawan
  // murni, walau modulnya (mis. inventori Admin Gudang) diizinkan di
  // area /karyawan.
  if ((p === '/admin' || p.startsWith('/admin/'))
    && ['crew', 'gudang', 'admin-gudang', 'karyawan'].includes(String(role || '').toLowerCase())) return false
  const modul = moduleForPath(path)
  if (!modul) return false // rute tak dikenal fail-closed
  return canAccess(role, modul, 'lihat')
}

// Karyawan murni (2026-12-10): /admin HANYA untuk admin. Karyawan yang
// ditolak di mana pun TIDAK PERNAH diarahkan ke '/admin' lagi — tujuan
// pengalihan mereka selalu '/karyawan/absen'. (Dulu daftar ini berisi
// '/admin' karena modul 'dashboard' mengizinkan semua peran, sehingga
// karyawan yang ditolak selalu berakhir di Dasbor admin.)
/**
 * Path pertama yang boleh dibuka peran ini. Admin -> '/admin'.
 * Karyawan (semua sub-peran) -> '/karyawan/absen'.
 */
export function firstAllowedPath(role) {
  const r = String(role || '').toLowerCase()
  if (r === 'admin') return '/admin'
  return '/karyawan/absen'
}
