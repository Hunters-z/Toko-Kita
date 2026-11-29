// Sesi login per peran: admin (PIN admin) & pegawai (username + PIN).
// localStorage: tk_admin_session = {role:'admin', loginAt}
//               tk_session       = {role:'pegawai', employeeId, loginAt}
// Sesi lama tanpa role dianggap pegawai (kompatibel data lama).
//
// KEAMANAN PIN (diperbaiki 2026-11-28):
// - PIN TIDAK PERNAH disimpan plaintext. Yang disimpan adalah hash SHA-256
//   (Web Crypto, async) dengan format "sha256:<hex>" dari SHA-256(salt + ":" + pin).
// - Salt acak per toko disimpan di db.settings.pinSalt — tanpa salt, PIN 4 digit
//   bisa dipecahkan instan dengan tabel pelangi.
// - PIN lama yang masih plaintext (dari versi sebelum ini, atau ditulis halaman
//   lain seperti Employees.jsx) tetap diterima saat login, lalu LANGSUNG
//   dimigrasi ke hash — jadi tidak ada data yang terkunci.
// - PIN default "1234" WAJIB diganti saat login pertama: login yang berhasil
//   dengan PIN default TIDAK membuat sesi — pengguna diarahkan ke form ganti
//   PIN dan baru bisa masuk setelah PIN diganti.
import { saveDB } from './store.js'

const ADMIN_KEY = 'tk_admin_session'
const EMP_KEY = 'tk_session'
export const DEFAULT_ADMIN_PIN = '1234'
const HASH_PREFIX = 'sha256:'

// KEAMANAN (diperbaiki 2026-11-28):
// - Sesi KEDALUWARSA: loginAt dicatat saat login dan sesi hanya berlaku
//   12 jam. Sebelumnya loginAt tidak pernah diperiksa — sesi di
//   localStorage berlaku selamanya, jadi sesi yang dicuri/disalin dari
//   browser tetap bisa dipakai tanpa batas waktu.
// - BRUTE-FORCE: 5 kali PIN salah berturut-turut mengunci login itu
//   selama 5 menit (dicatat di localStorage tk_login_attempts, per
//   cakupan: admin, atau pegawai:<username>). PIN hanya 4–6 angka
//   (maks. 1 juta kombinasi, 10 ribu untuk 4 digit) dan sebelumnya
//   percobaan tidak dibatasi sama sekali. BATAS JUJUR: pengunci ini
//   hanya menghambat tebakan lewat UI login — penyerang yang bisa
//   membuka DevTools dapat menghapus key pengunci (tapi saat itu ia
//   juga sudah bisa membaca seluruh isi localStorage, termasuk hash
//   PIN; perlindungan terhadap itu adalah PIN yang kuat + perangkat
//   yang terkunci, bukan aplikasi ini).
export const SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000
const ATTEMPT_KEY = 'tk_login_attempts'
const MAX_LOGIN_ATTEMPTS = 5
const LOGIN_LOCK_MS = 5 * 60 * 1000

function isSessionFresh(s) {
  if (!s || typeof s.loginAt !== 'string') return false
  const at = Date.parse(s.loginAt)
  if (Number.isNaN(at)) return false
  return Date.now() - at < SESSION_MAX_AGE_MS
}

function readAttempts() {
  try { return JSON.parse(localStorage.getItem(ATTEMPT_KEY)) || {} } catch { return {} }
}

function writeAttempts(all) {
  try { localStorage.setItem(ATTEMPT_KEY, JSON.stringify(all)) } catch { /* abaikan */ }
}

// null bila tidak terkunci; epoch ms batas kunci bila terkunci.
export function loginLockedUntil(scope) {
  const rec = readAttempts()[scope]
  if (!rec || !rec.lockedUntil) return null
  if (Date.now() >= rec.lockedUntil) return null
  return rec.lockedUntil
}

function recordLoginFailure(scope) {
  const all = readAttempts()
  const rec = all[scope] || { count: 0, lockedUntil: 0 }
  rec.count = (rec.count || 0) + 1
  if (rec.count >= MAX_LOGIN_ATTEMPTS) {
    rec.lockedUntil = Date.now() + LOGIN_LOCK_MS
    rec.count = 0
  }
  all[scope] = rec
  writeAttempts(all)
}

function clearLoginFailures(scope) {
  const all = readAttempts()
  if (all[scope]) { delete all[scope]; writeAttempts(all) }
}

// Peta hak akses per peran — dipakai integrator di route guard (App.jsx).
// 'admin' boleh ke semua rute ('*'). 'karyawan' hanya rute karyawan non-kasir;
// 'kasir' = karyawan yang role-nya mengandung "kasir" (lihat resolvePegawaiRole),
// ditambah rute /karyawan/pos. Rute admin TIDAK ada di daftar ini: hanya admin
// yang boleh masuk area / (dashboard, POS admin, pengaturan, dst).
export const ROLE_PERMISSIONS = {
  admin: ['*'],
  karyawan: ['/karyawan/absen', '/karyawan/riwayat', '/karyawan/izin', '/karyawan/gaji', '/karyawan/profil'],
  kasir: ['/karyawan/absen', '/karyawan/riwayat', '/karyawan/izin', '/karyawan/gaji', '/karyawan/profil', '/karyawan/pos'],
}

// Tentukan peran route-guard dari data pegawai: role mengandung "kasir" -> 'kasir'.
export function resolvePegawaiRole(emp) {
  return (emp?.role || '').toLowerCase().includes('kasir') ? 'kasir' : 'karyawan'
}

// Cek apakah peran boleh membuka sebuah path (dipakai route guard).
export function roleCanAccess(role, path) {
  const list = ROLE_PERMISSIONS[role] || []
  if (list.includes('*')) return true
  return list.includes(path)
}

function readKey(key) {
  try { return JSON.parse(localStorage.getItem(key)) } catch { return null }
}

// ---- Hash PIN (SHA-256 via Web Crypto, async) ----

export function isHashedPin(value) {
  return typeof value === 'string' && value.startsWith(HASH_PREFIX)
}

export async function hashPin(pin, salt) {
  if (!window.crypto?.subtle) {
    throw new Error('Browser tidak mendukung Web Crypto (butuh HTTPS atau localhost). PIN tidak bisa diverifikasi dengan aman.')
  }
  const data = new TextEncoder().encode(`${salt}:${String(pin).trim()}`)
  const digest = await window.crypto.subtle.digest('SHA-256', data)
  return HASH_PREFIX + [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('')
}

// Pastikan ada salt acak per toko; dibuat sekali dan disimpan di settings.
function ensurePinSalt(db) {
  if (!db.settings) db.settings = {}
  if (!db.settings.pinSalt) {
    const bytes = new Uint8Array(16)
    window.crypto.getRandomValues(bytes)
    db.settings.pinSalt = [...bytes].map(b => b.toString(16).padStart(2, '0')).join('')
    saveDB(db)
  }
  return db.settings.pinSalt
}

// Verifikasi PIN terhadap nilai tersimpan (hash atau plaintext lama).
async function verifyStoredPin(stored, pin, salt) {
  const clean = String(pin ?? '').trim()
  if (!clean || stored == null || stored === '') return false
  if (isHashedPin(stored)) return (await hashPin(clean, salt)) === stored
  return String(stored) === clean
}

// Migrasi sekali jalan: ubah semua PIN plaintext yang masih tersimpan
// (PIN admin di settings.adminPin, PIN pegawai di employees[].pin) menjadi hash.
// PIN plaintext "1234" ditandai wajib diganti (mustChangePin).
// Aman dipanggil berulang — nilai yang sudah hash dilewati.
export async function migrateLegacyPins(db) {
  if (!db) return db
  const salt = ensurePinSalt(db)
  let changed = false
  const s = db.settings || {}
  if (typeof s.adminPin === 'string' && s.adminPin !== '' && !isHashedPin(s.adminPin)) {
    if (s.adminPin === DEFAULT_ADMIN_PIN) s.adminMustChangePin = true
    s.adminPinHash = await hashPin(s.adminPin, salt)
    delete s.adminPin
    changed = true
  }
  for (const emp of db.employees || []) {
    if (typeof emp.pin === 'string' && emp.pin !== '' && !isHashedPin(emp.pin)) {
      if (emp.pin === DEFAULT_ADMIN_PIN) emp.mustChangePin = true
      emp.pin = await hashPin(emp.pin, salt)
      changed = true
    }
    // Pegawai seed (Rina, Doni) tidak punya username, padahal login pegawai
    // mencocokkan e.username — tanpa ini tidak ada pegawai seed yang bisa
    // login. Turunkan dari nama depan (sesuai contoh placeholder "cth. rina").
    if (!emp.username && typeof emp.name === 'string' && emp.name.trim()) {
      const base = emp.name.trim().split(/\s+/)[0].toLowerCase()
      let candidate = base
      let n = 2
      while ((db.employees || []).some(x => x !== emp && x.username && x.username.toLowerCase() === candidate)) {
        candidate = base + n++
      }
      emp.username = candidate
      changed = true
    }
  }
  if (changed) saveDB(db)
  return db
}

// true bila PIN admin masih PIN default (belum pernah diganti dengan PIN kustom).
export function adminMustChangePin(db) {
  const s = db?.settings || {}
  if (s.adminMustChangePin) return true
  if (!s.adminPinHash) return true // belum ada hash PIN kustom = masih default 1234
  return false
}

// true bila pegawai ini masih memakai PIN default 1234.
export function pegawaiMustChangePin(emp) {
  return emp?.mustChangePin === true
}

export function getAdminSession(db) {
  const s = readKey(ADMIN_KEY)
  if (s?.role !== 'admin') return null
  // Sesi kedaluwarsa (12 jam) tidak berlaku — paksa login ulang.
  if (!isSessionFresh(s)) { localStorage.removeItem(ADMIN_KEY); return null }
  // Sesi lama tidak berlaku bila PIN admin masih default — paksa login ulang
  // supaya pengguna melewati form ganti PIN. (Butuh db; tanpa db, perilaku lama.)
  if (db && adminMustChangePin(db)) { localStorage.removeItem(ADMIN_KEY); return null }
  return s
}

// Sesi pegawai valid hanya jika pegawainya masih ada di database.
// Sesi korup/kedaluwarsa dihapus otomatis (dianggap habis).
export function getPegawaiSession(db) {
  const s = readKey(EMP_KEY)
  if (!s) return null
  // Sesi kedaluwarsa (12 jam) tidak berlaku — paksa login ulang.
  if (!isSessionFresh(s)) { localStorage.removeItem(EMP_KEY); return null }
  const role = s.role || 'pegawai'
  if (role !== 'pegawai') return null
  const emp = db?.employees?.find(e => e.id === s.employeeId)
  if (!emp) { localStorage.removeItem(EMP_KEY); return null }
  // Pegawai yang PIN-nya masih default tidak boleh lanjut dengan sesi lama.
  if (pegawaiMustChangePin(emp)) { localStorage.removeItem(EMP_KEY); return null }
  return { ...s, role: 'pegawai', employeeId: emp.id }
}

// Sesi gabungan apa pun yang aktif (untuk cek "sudah login" di /login).
export function getSession(db) {
  return getAdminSession(db) || getPegawaiSession(db)
}

// Login admin (async karena hash SHA-256).
// Berhasil + PIN masih default -> { ok:true, mustChangePin:true } TANPA sesi:
// akses diblokir sampai PIN diganti (lihat changeAdminPin).
export async function loginAdmin(pin, db) {
  const clean = String(pin ?? '').trim()
  if (!clean) return { ok: false, mustChangePin: false }
  const lockedUntil = loginLockedUntil('admin')
  if (lockedUntil) return { ok: false, mustChangePin: false, locked: true, lockedUntil }
  await migrateLegacyPins(db)
  const s = db.settings || {}
  const ok = s.adminPinHash
    ? (await hashPin(clean, s.pinSalt)) === s.adminPinHash
    : clean === DEFAULT_ADMIN_PIN
  if (!ok) { recordLoginFailure('admin'); return { ok: false, mustChangePin: false } }
  clearLoginFailures('admin')
  const mustChangePin = adminMustChangePin(db)
  if (!mustChangePin) {
    localStorage.setItem(ADMIN_KEY, JSON.stringify({ role: 'admin', loginAt: new Date().toISOString() }))
  }
  return { ok: true, mustChangePin }
}

// Login pegawai (async karena hash SHA-256).
// Berhasil -> { emp, mustChangePin }; gagal -> null.
// PIN plaintext lama tetap diterima sekali, lalu dimigrasi ke hash.
export async function loginPegawai(username, pin, db) {
  const clean = String(pin ?? '').trim()
  const scope = 'pegawai:' + String(username || '').trim().toLowerCase()
  const emp = db.employees.find(
    e => e.username && e.username.toLowerCase() === String(username).trim().toLowerCase()
  )
  if (!emp || !clean) return { ok: false, locked: false }
  const lockedUntil = loginLockedUntil(scope)
  if (lockedUntil) return { ok: false, locked: true, lockedUntil }
  await migrateLegacyPins(db)
  const ok = await verifyStoredPin(emp.pin, clean, db.settings.pinSalt)
  if (!ok) { recordLoginFailure(scope); return { ok: false, locked: false } }
  clearLoginFailures(scope)
  const mustChangePin = pegawaiMustChangePin(emp)
  if (!mustChangePin) {
    localStorage.setItem(EMP_KEY, JSON.stringify({ role: 'pegawai', employeeId: emp.id, loginAt: new Date().toISOString() }))
  }
  return { ok: true, emp, mustChangePin }
}

// Ganti PIN admin. PIN baru: 4-6 angka, tidak boleh sama dengan PIN lama,
// tidak boleh PIN default 1234. Mengembalikan { ok:true } atau { ok:false, error }.
export async function changeAdminPin(db, oldPin, newPin) {
  const baru = String(newPin ?? '').trim()
  if (!/^\d{4,6}$/.test(baru)) return { ok: false, error: 'PIN baru harus 4–6 angka.' }
  if (baru === DEFAULT_ADMIN_PIN) return { ok: false, error: 'PIN baru tidak boleh PIN default 1234.' }
  if (baru === String(oldPin ?? '').trim()) return { ok: false, error: 'PIN baru sama dengan PIN lama.' }
  await migrateLegacyPins(db)
  const s = db.settings || {}
  const cocok = s.adminPinHash
    ? (await hashPin(String(oldPin ?? '').trim(), s.pinSalt)) === s.adminPinHash
    : String(oldPin ?? '').trim() === DEFAULT_ADMIN_PIN
  if (!cocok) return { ok: false, error: 'PIN lama salah.' }
  db.settings.adminPinHash = await hashPin(baru, s.pinSalt)
  delete db.settings.adminPin
  db.settings.adminMustChangePin = false
  saveDB(db)
  return { ok: true }
}

// Ganti PIN pegawai. Aturan sama seperti changeAdminPin.
export async function changePegawaiPin(db, employeeId, oldPin, newPin) {
  const baru = String(newPin ?? '').trim()
  if (!/^\d{4,6}$/.test(baru)) return { ok: false, error: 'PIN baru harus 4–6 angka.' }
  if (baru === DEFAULT_ADMIN_PIN) return { ok: false, error: 'PIN baru tidak boleh PIN default 1234.' }
  if (baru === String(oldPin ?? '').trim()) return { ok: false, error: 'PIN baru sama dengan PIN lama.' }
  await migrateLegacyPins(db)
  const emp = db.employees.find(e => e.id === employeeId)
  if (!emp) return { ok: false, error: 'Pegawai tidak ditemukan.' }
  const cocok = await verifyStoredPin(emp.pin, String(oldPin ?? '').trim(), db.settings.pinSalt)
  if (!cocok) return { ok: false, error: 'PIN lama salah.' }
  emp.pin = await hashPin(baru, db.settings.pinSalt)
  emp.mustChangePin = false
  saveDB(db)
  return { ok: true }
}

export function logoutAdmin() { localStorage.removeItem(ADMIN_KEY) }
export function logoutPegawai() { localStorage.removeItem(EMP_KEY) }
// Keluar dari semua peran (dipakai tombol logout di kedua layout).
export function logout() { logoutAdmin(); logoutPegawai() }
