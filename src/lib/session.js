// Sesi login per peran: admin (PIN admin) & karyawan (username + PIN).
// localStorage: tk_admin_session = {role:'admin', loginAt}
//               tk_session       = {role:'pegawai', employeeId, loginAt}
// Sesi lama tanpa role dianggap karyawan (kompatibel data lama).
//
// KEAMANAN PIN (diperbaiki 2026-11-28, ditegaskan TK2-A1-F1 2026-12-03):
// - PIN TIDAK PERNAH disimpan plaintext. Yang disimpan adalah hash SHA-256
//   (Web Crypto, async) dengan format "sha256:<hex>" dari SHA-256(salt + ":" + pin).
// - Salt acak per toko disimpan di db.settings.pinSalt — tanpa salt, PIN 4 digit
//   bisa dipecahkan instan dengan tabel pelangi.
// - PIN lama yang masih plaintext (dari versi sebelum ini, atau ditulis halaman
//   lain seperti Employees.jsx) tetap diterima saat login, lalu LANGSUNG
//   dimigrasi ke hash — jadi tidak ada data yang terkunci.
// - TIDAK ADA PIN DEFAULT/SEED (TK2-A1-F1): PIN default lama sudah tersebar
//   di repo publik, jadi siapa pun yang memegangnya bisa login lalu memutar
//   PIN lewat form ganti PIN wajib (first-come takeover). Karena itu
//   instalasi baru TIDAK PUNYA PIN admin sampai pemilik membuatnya sendiri
//   lewat layar pengaturan awal (setupAdminPin, dipakai Login.jsx), dan
//   login/ganti PIN tidak pernah memakai PIN default sebagai pengganti.
//   PIN seed lama yang masih tersimpan di DB lama dinetralkan
//   migrateLegacyPins() di bawah (PIN admin seed -> wajib setup ulang;
//   PIN karyawan seed -> dihapus, admin mengatur ulang lewat menu Karyawan).
import { saveDB } from './store.js'

const ADMIN_KEY = 'tk_admin_session'
const EMP_KEY = 'tk_session'
// TK2-A1-F1 — PIN SEED YANG SUDAH DICABUT (revoked):
// Nilai-nilai PIN awal dari versi lama sudah ada di repo publik, jadi siapa
// pun bisa menebaknya. Daftar ini HANYA dipakai untuk MENOLAK / MENGHAPUS:
//   - migrateLegacyPins() di bawah: PIN tersimpan (plaintext maupun hash)
//     yang sama dengan salah satu nilai ini DIHAPUS, bukan dipertahankan.
//   - changeAdminPin() / changePegawaiPin(): nilai ini DITOLAK sebagai
//     PIN baru.
// Daftar ini TIDAK PERNAH dipakai untuk MENERIMA login: loginAdmin() dan
// loginPegawai() hanya membandingkan dengan hash PIN yang diatur pengguna
// sendiri, tanpa fallback apa pun ke nilai ini. Karena itu nilai-nilai ini
// tidak bisa dipakai login maupun memutar PIN (sebagai "PIN lama").
// Nilai-nilai ini SENGAJA tetap tertulis di sini (bukan dihapus begitu saja):
// tanpa daftarnya, migrasi tidak bisa mengenali hash PIN seed lama yang
// sudah terlanjur tersimpan di DB pengguna — hash memakai salt per toko,
// jadi tidak bisa dikenali dari bentuknya saja.
const REVOKED_SEED_PINS = ['1234', '2345']
const HASH_PREFIX = 'sha256:'

// Helper bersama: true bila PIN sama dengan salah satu PIN seed yang sudah
// dicabut. Dipakai form UI (Employees, Recruitment) supaya mereka tidak
// menulis ulang nilai seed itu di tempat lain — satu-satunya sumber nilai
// seed yang dicabut tetap daftar di atas, yang HANYA dipakai untuk menolak.
export function isRevokedSeedPin(pin) {
  return REVOKED_SEED_PINS.includes(String(pin ?? '').trim())
}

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

// Throttle portal pelanggan: memakai mesin pengunci percobaan login yang
// sama (5 kali salah -> kunci 5 menit), dengan cakupan per nomor HP
// ('portal:<digit>'). Dipakai CustomerPortal.jsx supaya percobaan PIN
// portal tidak bisa ditebak tanpa batas. Nilai PIN portal sendiri tetap
// skema lemah (lihat catatan di CustomerPortal.jsx) — throttle ini hanya
// menghambat tebakan, bukan menggantikan kredensial sungguhan.
const portalScope = phone => 'portal:' + String(phone || '').replace(/\D/g, '')
export function portalLoginLockedUntil(phone) { return loginLockedUntil(portalScope(phone)) }
export function recordPortalLoginFailure(phone) { recordLoginFailure(portalScope(phone)) }
export function clearPortalLoginFailures(phone) { clearLoginFailures(portalScope(phone)) }

// Peta hak akses per peran — dipakai integrator di route guard (App.jsx).
// 'admin' boleh ke semua rute ('*'). 'karyawan' hanya rute karyawan non-kasir;
// 'kasir' = karyawan yang role-nya mengandung "kasir" (lihat resolvePegawaiRole),
// ditambah rute /karyawan/pos. Rute admin TIDAK ada di daftar ini: hanya admin
// yang boleh masuk area / (dashboard, POS admin, pengaturan, dst).
export const ROLE_PERMISSIONS = {
  admin: ['*'],
  karyawan: ['/karyawan/absen', '/karyawan/riwayat', '/karyawan/izin', '/karyawan/gaji', '/karyawan/profil', '/karyawan/opname'],
  kasir: ['/karyawan/absen', '/karyawan/riwayat', '/karyawan/izin', '/karyawan/gaji', '/karyawan/profil', '/karyawan/pos', '/karyawan/opname'],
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
export function ensurePinSalt(db) {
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
// (PIN admin di settings.adminPin, PIN karyawan di employees[].pin) menjadi hash.
// TK1-A1-F3: PIN plaintext adalah PIN yang ditetapkan seed/admin, bukan
// dipilih karyawan sendiri — SEMUA PIN plaintext ditandai wajib diganti
// (mustChangePin), bukan hanya yang sama dengan PIN default admin. PIN yang
// sengaja ditetapkan admin lewat menu Karyawan (mustChangePin:false)
// dihormati. PIN yang sudah ter-hash SEBELUM perbaikan ini tanpa pernah
// ditandai/diganti (mis. PIN seed yang sudah terlanjur tersebar) juga wajib
// diganti: hanya PIN yang sudah diganti karyawan sendiri (mustChangePin
// diisi false oleh changePegawaiPin / menu Karyawan) yang dikecualikan.
// TK2-A1-F1 (2026-12-03): PIN seed yang SUDAH DICABUT (REVOKED_SEED_PINS)
// tidak lagi di-hash/dipertahankan — baik plaintext maupun hash-nya DIHAPUS,
// karena nilainya sudah tersebar di repo publik. PIN admin plaintext
// di-hash TAPI ditandai bukan PIN pilihan pengguna (adminMustChangePin),
// jadi pemilik wajib membuat PIN lewat pengaturan awal dan PIN lama itu
// tidak bisa dipakai login lagi. PIN karyawan seed dihapus — admin mengatur
// PIN baru lewat menu Karyawan.
// Aman dipanggil berulang — nilai yang sudah hash dilewati (kecuali hash
// PIN seed yang dicabut), dan flag yang sudah terisi tidak ditulis ulang.
export async function migrateLegacyPins(db) {
  if (!db) return db
  const salt = ensurePinSalt(db)
  let changed = false
  const s = db.settings || {}
  if (typeof s.adminPin === 'string' && s.adminPin !== '' && !isHashedPin(s.adminPin)) {
    // PIN admin plaintext (versi lama / seed): hash supaya tidak tersimpan
    // plaintext, TAPI tandai sebagai bukan PIN pilihan pengguna — pemilik
    // wajib membuat PIN lewat pengaturan awal (adminPinIsSet() false).
    // PIN ini tidak pernah bisa dipakai login lagi.
    s.adminMustChangePin = true
    s.adminPinHash = await hashPin(s.adminPin, salt)
    delete s.adminPin
    changed = true
  }
  for (const emp of db.employees || []) {
    if (typeof emp.pin === 'string' && emp.pin !== '' && !isHashedPin(emp.pin)) {
      if (REVOKED_SEED_PINS.includes(emp.pin)) {
        // PIN seed yang dicabut (nilainya sudah publik) — hapus, jangan
        // di-hash: meng-hash-nya sama saja membiarkan PIN itu dipakai login.
        emp.pin = ''
        delete emp.mustChangePin
      } else if (emp.mustChangePin === true) {
        // PIN awal yang belum pernah diganti karyawan sendiri dan bukan
        // dari form tambah karyawan (yang flag-nya kosong, lihat di bawah)
        // — hanya bisa berasal dari seed lama: hapus.
        emp.pin = ''
        delete emp.mustChangePin
      } else {
        // PIN plaintext yang ditetapkan admin (menu Karyawan / form tambah:
        // mustChangePin false, atau belum terisi) — hash, dan tandai wajib
        // diganti kecuali admin sudah menandainya selesai (false).
        if (emp.mustChangePin !== false) emp.mustChangePin = true
        emp.pin = await hashPin(emp.pin, salt)
      }
      changed = true
    } else if (isHashedPin(emp.pin)) {
      // Hash PIN seed yang dicabut (sudah di-hash migrasi lama dari PIN
      // seed yang tersebar): hapus — hash-nya tetap bisa ditebak dari
      // nilai seed yang sudah publik. Berlaku untuk semua pegawai, apa pun
      // flag-nya: PIN yang nilainya sudah publik tidak aman dipakai siapa pun.
      if ((await Promise.all(REVOKED_SEED_PINS.map(v => hashPin(v, salt)))).includes(emp.pin)) {
        emp.pin = ''
        delete emp.mustChangePin
        changed = true
      } else if (emp.mustChangePin == null) {
        // Sudah ter-hash sebelum perbaikan ini dan belum pernah diganti
        // karyawan sendiri — paksa ganti saat login berikutnya.
        emp.mustChangePin = true
        changed = true
      }
    }
    // Karyawan seed (Rina, Doni) tidak punya username, padahal login karyawan
    // mencocokkan e.username — tanpa ini tidak ada karyawan seed yang bisa
    // login. Turunkan dari nama depan (sesuai contoh placeholder "cth. rina").
    if (!emp.username && typeof emp.name === 'string' && emp.name.trim()) {
      const base = emp.name.trim().split(/\s+/)[0].toLowerCase()
      let candidate = base
      let n = 2
      const taken = new Set((db.employees || [])
        .filter(x => x !== emp && x.username)
        .map(x => x.username.toLowerCase()))
      while (taken.has(candidate)) {
        candidate = base + n++
      }
      emp.username = candidate
      changed = true
    }
  }
  if (changed) saveDB(db)
  return db
}

// true bila PIN admin BELUM diatur pengguna sendiri (TK2-A1-F1: bukan lagi
// "masih PIN default" — tidak ada PIN default). Tanpa hash, atau hash-nya
// berasal dari PIN seed/plaintext lama (adminMustChangePin), pemilik wajib
// membuat PIN lewat pengaturan awal. Dipakai Login.jsx (banner lama) dan
// Settings.jsx; getAdminSession() di bawah juga memakai ini untuk
// membatalkan sesi lama bila PIN belum diatur pengguna sendiri.
export function adminUsername(db) { return (db?.settings?.adminUsername || 'admin').trim().toLowerCase() }
export function adminName(db) { return db?.settings?.adminName || 'Admin' }
export function adminMustChangePin(db) {
  const s = db?.settings || {}
  if (s.adminMustChangePin) return true
  if (!s.adminPinHash) return true // belum ada hash PIN = belum diatur pengguna sendiri
  return false
}

// true HANYA bila ada hash PIN admin yang SUDAH diatur pengguna sendiri.
// - Tanpa hash (instalasi baru) -> false: tampilkan pengaturan awal.
// - Hash seed lama (adminMustChangePin === true, mis. hasil migrasi PIN
//   plaintext/default lama) -> false: pemilik wajib setup ulang, PIN lama
//   tidak bisa dipakai login.
export function adminPinIsSet(db) {
  const s = db?.settings || {}
  return isHashedPin(s.adminPinHash) && s.adminMustChangePin !== true
}

// true bila karyawan ini masih memakai PIN yang wajib diganti (PIN seed /
// PIN awal dari admin yang belum pernah diganti karyawan sendiri).
export function pegawaiMustChangePin(emp) {
  return emp?.mustChangePin === true
}

export function getAdminSession(db) {
  const s = readKey(ADMIN_KEY)
  if (s?.role !== 'admin') return null
  // Sesi kedaluwarsa (12 jam) tidak berlaku — paksa login ulang.
  if (!isSessionFresh(s)) { localStorage.removeItem(ADMIN_KEY); return null }
  // Sesi lama tidak berlaku bila PIN admin belum diatur pengguna sendiri —
  // paksa login ulang supaya pengguna melewati pengaturan awal / form ganti
  // PIN. (Butuh db; tanpa db, perilaku lama.)
  if (db && adminMustChangePin(db)) { localStorage.removeItem(ADMIN_KEY); return null }
  return s
}

// Sesi karyawan valid hanya jika pegawainya masih ada di database.
// Sesi korup/kedaluwarsa dihapus otomatis (dianggap habis).
export function getPegawaiSession(db) {
  const s = readKey(EMP_KEY)
  if (!s) return null
  // Sesi kedaluwarsa (12 jam) tidak berlaku — paksa login ulang.
  if (!isSessionFresh(s)) { localStorage.removeItem(EMP_KEY); return null }
  const role = s.role || 'pegawai'
  if (role !== 'pegawai') return null
  const emp = db?.employees?.find(e => e.id === s.employeeId)
  if (!emp || emp.active === false) { localStorage.removeItem(EMP_KEY); return null }
  // Karyawan yang PIN-nya masih wajib diganti tidak boleh lanjut dengan sesi lama.
  if (pegawaiMustChangePin(emp)) { localStorage.removeItem(EMP_KEY); return null }
  return { ...s, role: 'pegawai', employeeId: emp.id }
}

// Sesi gabungan apa pun yang aktif (untuk cek "sudah login" di /login).
export function getSession(db) {
  return getAdminSession(db) || getPegawaiSession(db)
}

// Buat sesi lokal sesudah login sidik jari terverifikasi (server untuk
// mode cloud, perangkat ini untuk mode lokal). PIN tidak terlibat.
export function buatSesiAdmin() {
  localStorage.setItem(ADMIN_KEY, JSON.stringify({ role: 'admin', loginAt: new Date().toISOString(), via: 'sidik-jari' }))
}
export function buatSesiPegawai(employeeId) {
  localStorage.setItem(EMP_KEY, JSON.stringify({ role: 'pegawai', employeeId, loginAt: new Date().toISOString(), via: 'sidik-jari' }))
}

// Login admin (async karena hash SHA-256).
// TK2-A1-F1: tanpa PIN yang diatur pengguna sendiri TIDAK ADA login —
// tidak ada fallback PIN default/seed. Instalasi baru / PIN seed lama
// mengembalikan { ok:false, notSet:true } supaya Login.jsx menampilkan
// layar pengaturan awal. PIN yang sudah diatur pengguna selalu berhasil
// dengan sesi langsung (mustChangePin:false); form ganti PIN wajib admin
// tidak lagi terjangkau dari login.
export async function loginAdmin(pin, db, username) {
  const clean = String(pin ?? '').trim()
  if (!clean) return { ok: false, mustChangePin: false }
  const lockedUntil = loginLockedUntil('admin')
  if (lockedUntil) return { ok: false, mustChangePin: false, locked: true, lockedUntil }
  await migrateLegacyPins(db)
  // Username admin WAJIB diisi dan harus cocok (2027-01-01): username
  // kosong tidak lagi dianggap admin, supaya mengganti username admin
  // di menu Karyawan benar-benar membuat akun admin tidak mudah ditebak.
  // Panggilan internal sesudah setup/ganti PIN tidak mengirim username.
  if (username !== undefined && String(username).trim().toLowerCase() !== adminUsername(db))
    return { ok: false, mustChangePin: false, usernameSalah: true }
  if (!adminPinIsSet(db)) return { ok: false, mustChangePin: false, notSet: true }
  const s = db.settings || {}
  const ok = (await hashPin(clean, s.pinSalt)) === s.adminPinHash
  if (!ok) { recordLoginFailure('admin'); return { ok: false, mustChangePin: false } }
  clearLoginFailures('admin')
  localStorage.setItem(ADMIN_KEY, JSON.stringify({ role: 'admin', loginAt: new Date().toISOString() }))
  return { ok: true, mustChangePin: false }
}

// Pengaturan awal / first-run setup (TK2-A1-F1): buat PIN admin PERTAMA
// saat BELUM ADA PIN yang diatur pengguna sendiri. TIDAK BUTUH PIN lama —
// justru karena belum ada PIN. Menolak bila PIN sudah diatur (pakai
// changeAdminPin dengan PIN lama), supaya PIN yang sudah ada tidak bisa
// ditimpa dari halaman login oleh siapa pun. Setelah ini loginAdmin()
// dengan PIN baru tersebut langsung berhasil + membuat sesi.
export async function setupAdminPin(db, newPin) {
  const baru = String(newPin ?? '').trim()
  if (!/^\d{4,6}$/.test(baru)) return { ok: false, error: 'PIN baru harus 4–6 angka.' }
  if (isRevokedSeedPin(baru)) return { ok: false, error: 'PIN ini sudah pernah tersebar sebagai PIN awal. Pilih PIN lain.' }
  await migrateLegacyPins(db)
  if (adminPinIsSet(db)) return { ok: false, error: 'PIN admin sudah diatur. Ganti PIN lewat Pengaturan dengan PIN lama Anda.' }
  if (!db.settings) db.settings = {}
  const salt = ensurePinSalt(db)
  db.settings.adminPinHash = await hashPin(baru, salt)
  delete db.settings.adminPin
  db.settings.adminMustChangePin = false
  saveDB(db)
  return { ok: true }
}

// Login karyawan (async karena hash SHA-256).
// Berhasil -> { emp, mustChangePin }; gagal -> null.
// PIN plaintext lama tetap diterima sekali, lalu dimigrasi ke hash.
export async function loginPegawai(username, pin, db) {
  const clean = String(pin ?? '').trim()
  const scope = 'pegawai:' + String(username || '').trim().toLowerCase()
  const emp = db.employees.find(
    e => e.id !== 'admin' && e.kategori !== 'Admin' && e.active !== false && e.username && e.username.toLowerCase() === String(username).trim().toLowerCase()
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

// Verifikasi PIN admin saat ini (untuk perubahan kredensial seperti
// ganti username admin: wajib PIN lama, bukan hanya sesi yang terbuka).
export async function verifikasiPinAdmin(db, pin) {
  if (!adminPinIsSet(db)) return false
  const s = db.settings || {}
  return (await hashPin(String(pin ?? '').trim(), s.pinSalt)) === s.adminPinHash
}

// Ganti PIN admin. PIN baru: 4-6 angka, tidak boleh sama dengan PIN lama,
// tidak boleh PIN seed yang sudah dicabut. Hanya bisa dipakai bila sudah
// ada PIN pilihan pengguna (adminPinIsSet) — tanpa itu tidak ada "PIN lama"
// yang sah untuk diverifikasi, dan PIN seed lama tidak bisa dipakai
// memutar PIN (TK2-A1-F1; dulu ada fallback PIN default di sini).
// Mengembalikan { ok:true } atau { ok:false, error }.
export async function changeAdminPin(db, oldPin, newPin) {
  const baru = String(newPin ?? '').trim()
  if (!/^\d{4,6}$/.test(baru)) return { ok: false, error: 'PIN baru harus 4–6 angka.' }
  if (isRevokedSeedPin(baru)) return { ok: false, error: 'PIN ini sudah pernah tersebar sebagai PIN awal. Pilih PIN lain.' }
  if (baru === String(oldPin ?? '').trim()) return { ok: false, error: 'PIN baru sama dengan PIN lama.' }
  await migrateLegacyPins(db)
  if (!adminPinIsSet(db)) return { ok: false, error: 'PIN admin belum diatur. Buat PIN admin lewat pengaturan awal di halaman login.' }
  const s = db.settings || {}
  const cocok = (await hashPin(String(oldPin ?? '').trim(), s.pinSalt)) === s.adminPinHash
  if (!cocok) return { ok: false, error: 'PIN lama salah.' }
  db.settings.adminPinHash = await hashPin(baru, s.pinSalt)
  delete db.settings.adminPin
  db.settings.adminMustChangePin = false
  saveDB(db)
  return { ok: true }
}

// Ganti PIN pegawai. Aturan sama seperti changeAdminPin: PIN baru tidak
// boleh PIN seed yang dicabut, dan karyawan tanpa PIN (mis. karyawan seed
// yang PIN-nya sudah dihapus migrasi TK2-A1-F1) tidak bisa "mengganti" PIN
// — admin mengatur PIN-nya lewat menu Karyawan.
export async function changePegawaiPin(db, employeeId, oldPin, newPin) {
  const baru = String(newPin ?? '').trim()
  if (!/^\d{4,6}$/.test(baru)) return { ok: false, error: 'PIN baru harus 4–6 angka.' }
  if (isRevokedSeedPin(baru)) return { ok: false, error: 'PIN ini sudah pernah tersebar sebagai PIN awal. Pilih PIN lain.' }
  if (baru === String(oldPin ?? '').trim()) return { ok: false, error: 'PIN baru sama dengan PIN lama.' }
  await migrateLegacyPins(db)
  const emp = db.employees.find(e => e.id === employeeId)
  if (!emp) return { ok: false, error: 'Karyawan tidak ditemukan.' }
  if (!emp.pin) return { ok: false, error: 'Karyawan ini belum punya PIN. Minta admin mengatur PIN lewat menu Karyawan.' }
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
export function logout() {
  logoutAdmin(); logoutPegawai()
  // Token dorong cloud ikut dibuang saat keluar, supaya perangkat
  // bersama tidak bisa mendorong data atas nama sesi sebelumnya.
  try { localStorage.removeItem('tk_cloud_token'); sessionStorage.removeItem('tk_cloud_token'); localStorage.removeItem('tk_mysql_token'); localStorage.removeItem('tk_turso_token'); localStorage.removeItem('tk_firebase_token') } catch {}
}
