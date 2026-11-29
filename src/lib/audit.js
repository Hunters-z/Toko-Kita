// Audit trail lokal — jejak perubahan data Toko Kita.
// Disimpan di localStorage key tk_audit_log (bukan di database utama),
// supaya log tetap ada walau database di-reset.
// Semua data lokal per browser: bukan audit server dan bukan bukti
// multi-user — lihat halaman Jejak Audit untuk batasannya.
//
// PENTING (perbaikan rekursi 2026-11-28): file ini TIDAK BOLEH mengimpor
// store.js atau erpModulesStore.js. saveDB() dulu memanggil logAudit(), dan
// setStore() mem-proxy ke saveDB() — bila logAudit menulis lewat
// setStore/getStore, setiap penyimpanan data memicu rekursi tak berujung
// dan aplikasi hang. Semua akses di sini LANGSUNG ke localStorage.
//
// PERUBAHAN 2026-11-29: pencatatan generik "Perubahan data disimpan" di
// saveDB DIHAPUS (membanjiri log dengan entri identik tanpa aktor).
// Sebagai gantinya aksi utama memanggil logAction() dengan aktor asli
// (nama + role dari sesi), entitas + id, dan nilai lama vs baru.
export const AUDIT_KEY = 'tk_audit_log'
// Batasi jumlah entri agar localStorage tidak membengkak:
// entri terlama dihapus otomatis saat melewati batas.
const MAX_ENTRIES = 500

// Field yang TIDAK PERNAH masuk log (rahasia / terlalu besar).
const HIDDEN_FIELDS = new Set([
  'pin', 'adminPin', 'adminPinHash', 'pinSalt', 'faceDescriptor',
  'photoIn', 'photoOut', 'photo', 'password', 'token',
])

function readDbEmployees() {
  try {
    const db = JSON.parse(localStorage.getItem('toko_kita_db_v1'))
    return Array.isArray(db?.employees) ? db.employees : []
  } catch { return [] }
}

function currentUser() {
  try {
    const admin = JSON.parse(localStorage.getItem('tk_admin_session'))
    if (admin?.role === 'admin') return { user: 'Admin', role: 'admin' }
  } catch { /* abaikan */ }
  try {
    const pegawai = JSON.parse(localStorage.getItem('tk_session'))
    if (pegawai?.employeeId) {
      const emp = readDbEmployees().find(e => e.id === pegawai.employeeId)
      return {
        user: emp?.name || pegawai.employeeId,
        role: emp?.role ? String(emp.role) : 'pegawai',
      }
    }
  } catch { /* abaikan */ }
  return { user: 'Sistem', role: 'sistem' }
}

function readLog() {
  try {
    const raw = localStorage.getItem(AUDIT_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeLog(log) {
  try {
    localStorage.setItem(AUDIT_KEY, JSON.stringify(log.slice(0, MAX_ENTRIES)))
  } catch {
    // localStorage penuh / tidak tersedia: audit tidak boleh mematikan app.
  }
}

// Ringkas satu nilai untuk log: angka/boolean apa adanya, string dipotong,
// objek/array dihitung jumlahnya. Tidak pernah melempar.
function shortVal(v) {
  if (v == null) return '—'
  if (typeof v === 'number' || typeof v === 'boolean') return v
  if (typeof v === 'string') return v.length > 60 ? v.slice(0, 60) + '…' : v
  if (Array.isArray(v)) return `${v.length} item`
  if (typeof v === 'object') return `${Object.keys(v).length} field`
  return String(v)
}

// Bersihkan objek sebelum disimpan ke log: buang field rahasia/berat,
// potong string panjang. Mengembalikan null bila bukan objek / kosong.
export function cleanForLog(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj ?? null
  const out = {}
  for (const [k, v] of Object.entries(obj)) {
    if (HIDDEN_FIELDS.has(k)) continue
    if (typeof v === 'string' && v.length > 200) { out[k] = v.slice(0, 200) + '…'; continue }
    if (Array.isArray(v)) { out[k] = v.map(x => (x && typeof x === 'object' ? cleanForLog(x) : shortVal(x))); continue }
    if (v && typeof v === 'object') { out[k] = cleanForLog(v); continue }
    out[k] = v
  }
  return out
}

// Daftar perubahan "field: lama → baru" dari dua snapshot (maks 10 baris).
// Dipakai halaman Jejak Audit untuk menampilkan sebelum/sesudah.
export function summarizeChanges(before, after) {
  const b = before && typeof before === 'object' ? before : {}
  const a = after && typeof after === 'object' ? after : {}
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])]
  const lines = []
  for (const k of keys) {
    if (HIDDEN_FIELDS.has(k)) continue
    const bv = b[k], av = a[k]
    if (JSON.stringify(bv) === JSON.stringify(av)) continue
    lines.push(`${k}: ${shortVal(bv)} → ${shortVal(av)}`)
    if (lines.length >= 10) break
  }
  return lines
}

/**
 * Catat satu aksi rinci ke jejak audit.
 * @param {object} opts
 * @param {string} opts.action - kata kerja: 'buat' | 'ubah' | 'hapus' |
 *   'login' | 'logout' | 'bayar' | 'jual' | 'absen' | 'buka-sesi' | 'tutup-sesi' | ...
 * @param {string} opts.entity - entitas, mis. 'produk', 'pegawai', 'penjualan', 'invoice', 'absensi'
 * @param {string} opts.entityId - id entitas
 * @param {string} opts.detail - keterangan singkat yang bisa dibaca manusia
 * @param {object} [opts.before] - snapshot ringkas nilai LAMA (tanpa field rahasia)
 * @param {object} [opts.after] - snapshot ringkas nilai BARU
 * @returns {object|null} entri yang dicatat, atau null bila pencatatan gagal
 */
export function logAction({ action, entity, entityId, detail, before, after } = {}) {
  try {
    const who = currentUser()
    const entry = {
      id: 'aud_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      at: new Date().toISOString(),
      user: who.user,
      role: who.role,
      action: String(action || ''),
      entity: String(entity || ''),
      entityId: String(entityId || ''),
      detail: String(detail || ''),
      before: cleanForLog(before) ?? null,
      after: cleanForLog(after) ?? null,
    }
    const log = readLog()
    log.unshift(entry)
    writeLog(log)
    return entry
  } catch {
    return null
  }
}

/**
 * Catat satu peristiwa ke jejak audit (API lama, dipertahankan untuk
 * kompatibilitas). Pemanggil baru sebaiknya memakai logAction() yang
 * mencatat aktor asli + sebelum/sesudah.
 */
export function logAudit(action, entity, entityId, detail) {
  return logAction({ action, entity, entityId, detail })
}

/** Ambil seluruh log audit, terbaru dulu. */
export function getAuditLog() {
  return [...readLog()].sort((a, b) => new Date(b.at) - new Date(a.at))
}

/** Hapus seluruh log audit. Dipakai dari halaman Jejak Audit. */
export function clearAuditLog() {
  writeLog([])
}
