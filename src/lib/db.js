// Toko Kita — Data layer: backend database (local / Supabase / MySQL).
//
// ARSITEKTUR (2026-11-28, pekerja A — inti data layer):
//   Seluruh data toko adalah SATU objek JSON di DB utama (lihat store.js:
//   loadDB()/saveDB() sinkron ke localStorage 'toko_kita_db_v1', dan
//   erpModulesStore.js mem-proxy modul tk_* ke dalam objek DB yang sama).
//   File ini TIDAK mengganti penyimpanan lokal itu — localStorage tetap
//   sumber kebenaran lokal & satu-satunya yang dipakai loadDB/saveDB secara
//   sinkron. Yang ditambahkan di sini adalah lapisan sinkronisasi ke backend
//   jarak jauh (Supabase / MySQL via API tipis), gabung per id (remote
//   menang) untuk objek DB utuh.
//
// ALUR:
//   - saveDB() (store.js) tetap sinkron ke localStorage, lalu memicu
//     schedulePush() (debounce 3 detik, no-op bila adapter lokal; push
//     yang tertahan sync/cooldown dijadwal ulang, bukan dibuang) — jadi
//     tiap perubahan lokal akhirnya terdorong ke remote tanpa pernah
//     memblokir UI atau membuat saveDB gagal.
//   - initSync() (dipanggil sekali dari main.jsx) menarik + menggabung data
//     remote sekali di latar belakang, lalu mengulang tiap 5 menit.
//   - syncNow() selalu re-base dari loadDB() segar — JANGAN pernah memakai
//     snapshot DB basi (mis. objek db yang dipegang halaman sejak lama),
//     karena snapshot basi akan menimpa perubahan modul lain (pelajaran dari
//     perbaikan 2026-11-28 di audit.js / halaman-halaman).
//
// ADAPTER (kontrak untuk pekerja lain):
//   Tiap adapter di src/lib/adapters/<nama>.js mengekspor
//     { id, label, pull(cfg), push(cfg, db), test(cfg) }
//     pull(cfg) -> Promise<object|null>  objek DB utuh, atau null bila remote kosong
//     push(cfg, db) -> Promise<void>     ganti DB remote utuh
//     test(cfg) -> Promise<string>       throw Error berbahasa Indonesia bila
//                                        gagal, kembalikan pesan sukses singkat
//                                        bila berhasil.
//   Adapter 'local' ditulis inline di sini sebagai no-op. Adapter remote
//   dimuat LAZY lewat dynamic import agar aplikasi tetap jalan (dan bundle
//   tetap lolos) sebelum file adapter itu dibuat pekerja lain; bila file-nya
//   belum ada, resolveAdapter() melempar Error berbahasa Indonesia yang jelas.
//   JANGAN ubah kontrak ini tanpa koordinasi dengan pekerja adapter &
//   pekerja Settings (UI pengaturan backend).
//
// KONFIGURASI (localStorage 'tk_db_backend', SATU objek JSON):
//   { adapter: 'local'|'cloud'|'mysql', mysql: { apiUrl } }
//   Default adapter/URL boleh dari env Vite (VITE_DB_ADAPTER,
//   VITE_MYSQL_API_URL — URL bukan rahasia). TIDAK ADA kunci database
//   di browser: kunci Supabase hanya di env server Vercel (api/cloud.js),
//   password + rahasia sesi MySQL hanya di env server sendiri
//   (server/index.js). Browser hanya memegang token sesi 12 jam hasil
//   login PIN terverifikasi server. Konfigurasi lama yang masih
//   menyimpan kunci di browser dibersihkan otomatis saat dibaca
//   (adapter manual lama dialihkan ke 'cloud', kunci dibuang).
//
// STATUS SINKRON (localStorage 'tk_db_sync_status'):
//   { adapter, lastSyncAt, lastPullAt, lastPushAt, pulledRows, pushedRows, error }
//
// CATATAN KEAMANAN: jangan pernah menambah kolom kunci database ke
//   konfigurasi browser ini — semua kunci tinggal di server.
import { loadDB, saveDB } from './store.js'
import { gabungAbsensi, gabungPenandaAbsensi, absensiTerakhirCloud, bacaRiwayatAbsensiLokal, tulisRiwayatAbsensiLokal, gabungRekapAbsensi, penandaRetensiAbsensi } from './absensiData.js'
import { pruneRetensiDb, gabungPenandaRetensi, gabungSaldoRetensi } from './retensiData.js'

export const BACKEND_CONFIG_KEY = 'tk_db_backend'
export const DATA_MODE_KEY = 'tk_data_mode' // 'cloud' | 'local' (pilihan eksplisit)
export const SYNC_STATUS_KEY = 'tk_db_sync_status'

const ADAPTER_IDS = ['local', 'cloud', 'turso', 'firebase', 'mysql']
export const ADAPTER_LABELS = {
  local: 'Lokal (localStorage)',
  cloud: 'Supabase otomatis (server)',
  turso: 'Turso otomatis (server)',
  firebase: 'Firebase otomatis (server)',
  mysql: 'MySQL (server sendiri)',
}
// Penyimpanan variabel terenkripsi cara lama — dihapus saat konfigurasi
// dibaca/disimpan supaya tidak ada sisa kunci di perangkat.
const KUNCI_WARISAN = 'tk_variabel_cloud_enkripsi'
function hapusWarisanKunci() {
  try { localStorage.removeItem(KUNCI_WARISAN) } catch {}
}

const PUSH_DEBOUNCE_MS = 3000
const SYNC_COOLDOWN_MS = 5000
const SYNC_INTERVAL_MS = 5 * 60 * 1000

// ---------------------------------------------------------------------------
// Konfigurasi backend
// ---------------------------------------------------------------------------

function readEnv(name) {
  try {
    // import.meta.env hanya ada di bawah Vite; di luar itu kembalikan undefined.
    return import.meta?.env?.[name]
  } catch {
    return undefined
  }
}

function defaultBackendConfig() {
  const adapter = readEnv('VITE_DB_ADAPTER')
  return {
    // Nilai lama 'supabase' (manual, kunci di browser) dialihkan ke
    // cloud otomatis server — jalur manual sudah dicabut.
    adapter: adapter === 'supabase' ? 'cloud' : ADAPTER_IDS.includes(adapter) ? adapter : 'local',
    mysql: { apiUrl: readEnv('VITE_MYSQL_API_URL') || '' },
  }
}

function normalizeConfig(cfg) {
  const def = defaultBackendConfig()
  // Hanya adapter + URL API MySQL yang boleh tersimpan. Field lain dari
  // konfigurasi lama (termasuk kunci apa pun) dibuang di sini, jadi
  // membaca lalu menyimpan konfigurasi membersihkan sisa kunci lama.
  return {
    adapter: cfg?.adapter === 'supabase' ? 'cloud'
      : ADAPTER_IDS.includes(cfg?.adapter) ? cfg.adapter : def.adapter,
    mysql: { apiUrl: typeof cfg?.mysql?.apiUrl === 'string' ? cfg.mysql.apiUrl : def.mysql.apiUrl },
  }
}

export function getBackendConfig() {
  hapusWarisanKunci()
  try {
    const raw = localStorage.getItem(BACKEND_CONFIG_KEY)
    if (!raw) return defaultBackendConfig()
    const bersih = normalizeConfig(JSON.parse(raw))
    // Tulis balik bentuk bersih bila tersimpan masih bentuk lama,
    // supaya kunci lama benar-benar hilang dari localStorage.
    if (JSON.stringify(bersih) !== raw) {
      try { localStorage.setItem(BACKEND_CONFIG_KEY, JSON.stringify(bersih)) } catch {}
    }
    return bersih
  } catch {
    return defaultBackendConfig()
  }
}

export function setBackendConfig(cfg) {
  hapusWarisanKunci()
  const normalized = normalizeConfig(cfg)
  try {
    localStorage.setItem(BACKEND_CONFIG_KEY, JSON.stringify(normalized))
  } catch {
    // Penyimpanan penuh / tidak tersedia: konfigurasi tetap dipakai di memori
    // untuk sesi ini, tapi tidak tersimpan. Jangan throw ke pemanggil UI.
  }
  return normalized
}

// Mode data (2026-12-18, cloud-first): 'cloud' = Supabase sumber utama,
// lokal hanya cache offline; 'local' = pilihan sadar pemakai sendiri.
// Belum memilih -> null. Menghubungkan Supabase hanya di Pengaturan
// admin -> Backend Data (bukan layar awal portal, koreksi 2026-12-18).
export function getDataMode() {
  try {
    const m = localStorage.getItem(DATA_MODE_KEY)
    if (m === 'cloud' || m === 'local') return m
  } catch {}
  return getBackendConfig().adapter !== 'local' ? 'cloud' : null
}
export function setDataMode(mode) {
  try { localStorage.setItem(DATA_MODE_KEY, mode) } catch {}
  return mode
}

export function getActiveAdapter() {
  return getBackendConfig().adapter
}

// ---------------------------------------------------------------------------
// Registry adapter
// ---------------------------------------------------------------------------

// Adapter 'local': no-op. pull -> null (tidak ada remote, jadi syncNow tidak
// pernah sampai ke cabang remote), push -> diam, test -> pesan sukses.
const localAdapter = {
  id: 'local',
  label: ADAPTER_LABELS.local,
  pull: async () => null,
  push: async () => {},
  test: async () => 'Mode lokal aktif',
}

// Adapter remote dimuat lazy dari src/lib/adapters/<nama>.js lewat peta
// import STATIS per adapter (bukan import dinamis ber-variabel):
//   - import('./adapters/' + id + '.js') TANPA @vite-ignore dibiarkan Vite
//     sebagai import mentah, dan browser me-resolve-nya relatif ke chunk
//     /assets/index-*.js -> /assets/adapters/... (404, diuji 28 Nov 2026);
//   - DENGAN @vite-ignore pun sama: 404 di build produksi.
//   - Peta statis ini membuat Vite mem-bundle tiap adapter jadi chunk lazy
//     sendiri dengan URL hash yang benar, dan tetap lazy (chunk hanya
//     diunduh saat adapter itu dipakai). Menambah adapter baru = tambah satu
//     baris di peta ini + id di ADAPTER_IDS.
const ADAPTER_MODULES = {
  cloud: () => import('./adapters/cloud.js'),
  turso: () => import('./adapters/turso.js'),
  firebase: () => import('./adapters/firebase.js'),
  mysql: () => import('./adapters/mysql.js'),
}

async function resolveAdapter(id) {
  if (id === 'local') return localAdapter
  if (!ADAPTER_IDS.includes(id)) {
    throw new Error(`Adapter database '${id}' tidak dikenal.`)
  }
  const loader = ADAPTER_MODULES[id]
  if (typeof loader !== 'function') {
    throw new Error(
      `Adapter '${ADAPTER_LABELS[id] || id}' belum tersedia. ` +
        `File src/lib/adapters/${id}.js belum dibuat.`,
    )
  }
  let mod
  try {
    mod = await loader()
  } catch {
    throw new Error(
      `Adapter '${ADAPTER_LABELS[id] || id}' belum tersedia. ` +
        `File src/lib/adapters/${id}.js belum dibuat.`,
    )
  }
  const adapter = mod?.default ?? mod
  if (
    !adapter ||
    typeof adapter.pull !== 'function' ||
    typeof adapter.push !== 'function' ||
    typeof adapter.test !== 'function'
  ) {
    throw new Error(
      `Adapter '${ADAPTER_LABELS[id] || id}' tidak lengkap: ` +
        `harus mengekspor { id, label, pull, push, test }.`,
    )
  }
  return adapter
}

// ---------------------------------------------------------------------------
// Status sinkron
// ---------------------------------------------------------------------------

function defaultSyncStatus() {
  return {
    adapter: getActiveAdapter(),
    lastSyncAt: null,
    lastPullAt: null,
    lastPushAt: null,
    pulledRows: 0,
    pushedRows: 0,
    error: null,
  }
}

export function getSyncStatus() {
  try {
    const raw = localStorage.getItem(SYNC_STATUS_KEY)
    if (!raw) return defaultSyncStatus()
    return { ...defaultSyncStatus(), ...JSON.parse(raw) }
  } catch {
    return defaultSyncStatus()
  }
}

function writeSyncStatus(patch) {
  try {
    const next = { ...getSyncStatus(), ...patch }
    localStorage.setItem(SYNC_STATUS_KEY, JSON.stringify(next))
    return next
  } catch {
    return { ...getSyncStatus(), ...patch }
  }
}

const nowISO = () => new Date().toISOString()

// Ringkasan status sinkron yang jujur untuk UI (Settings.jsx).
// Status bawaan (belum pernah sinkron) error-nya null, jadi "error kosong"
// TIDAK boleh dibaca sebagai "sinkron terakhir berhasil" — berhasil hanya
// bila memang pernah ada sinkron/push yang tercatat untuk backend yang
// sedang aktif. Status dari backend lain (mis. sisa Supabase setelah
// pindah ke MySQL) juga tidak boleh diklaim sebagai status backend ini.
export function ringkasStatusSinkron(status, adapterAktif) {
  const cocok = !adapterAktif || !status?.adapter || status.adapter === adapterAktif
  if (!status || !cocok) {
    return { keadaan: 'belum', terakhirPada: null, error: null }
  }
  const waktu = [status.lastSyncAt, status.lastPushAt]
    .map((v) => (v ? Date.parse(v) : NaN))
    .filter((v) => Number.isFinite(v))
  const terakhirPada = waktu.length ? new Date(Math.max(...waktu)).toISOString() : null
  if (status.error) return { keadaan: 'error', terakhirPada, error: status.error }
  if (!terakhirPada) return { keadaan: 'belum', terakhirPada: null, error: null }
  return { keadaan: 'berhasil', terakhirPada, error: null }
}

// syncNow() TIDAK selalu throw saat gagal: kegagalan push (seed maupun
// hasil merge) dikembalikan sebagai { db, status: { error } } supaya data
// lokal yang sudah tergabung tidak hilang. Pemanggil yang hanya memeriksa
// throw akan melaporkan "selesai" padahal gagal — helper ini membuat
// pemeriksaan itu eksplisit dan bisa dites.
export function pesanGagalHasilSinkron(hasil) {
  const error = hasil?.status?.error
  return error ? String(error) : null
}

// Tambahkan konteks ke pesan error adapter tanpa menggandakannya bila
// adapter sudah memakai awalan yang sama.
function denganKonteks(konteks, pesan) {
  const msg = String(pesan || 'kesalahan tidak diketahui')
  return msg.startsWith(konteks) ? msg : konteks + ': ' + msg
}

// ---------------------------------------------------------------------------
// Merge dua objek DB utuh
// ---------------------------------------------------------------------------

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
}

function clone(v) {
  if (v === undefined) return undefined
  return JSON.parse(JSON.stringify(v))
}

// Gabung dua daftar baris berdasarkan id: baris remote menang bila id
// sama, baris yang hanya ada
// di satu sisi dipertahankan, baris tanpa id dibuang.
function mergeById(localRows, remoteRows) {
  const byId = new Map()
  for (const r of localRows || []) if (r?.id != null) byId.set(String(r.id), r)
  for (const r of remoteRows || []) if (r?.id != null) byId.set(String(r.id), r)
  return [...byId.values()]
}

function isRowList(rows) {
  // Array dianggap "daftar baris" bila semua elemennya objek polos.
  // Baris ber-id digabung per id (remote menang); baris tanpa id dibuang
  // oleh mergeById. Syaratnya sengaja
  // "semua elemen objek", BUKAN "semua elemen ber-id": satu baris liar
  // tanpa id di tengah daftar ber-id harus dibuang, bukan membuat seluruh
  // daftar jatuh ke "remote menang utuh" (yang akan menghapus baris yang
  // hanya ada di lokal). Bila ada elemen bukan objek (string/angka/dll,
  // mis. daftar tag), baris itu tidak punya identitas untuk digabung, jadi
  // remote menang utuh (cabang else di mergeDatabases).
  return (rows || []).every((r) => isPlainObject(r))
}

// CARA HITUNG BARIS (dipakai syncNow untuk pulledRows / pushedRows):
//   pulledRows / pushedRows = total baris SEMUA field array pada objek DB
//   hasil merge (jumlah elemen tiap field yang nilainya array). Ini angka
//   sederhana "berapa baris data yang ikut sinkron", BUKAN jumlah baris yang
//   berubah atau yang benar-benar berasal dari remote — karena hasil merge
//   sudah tercampur lokal + remote, asal tiap baris tidak lagi bisa
//   dibedakan. Field non-array (mis. settings, tk_website) tidak dihitung.
export function countRows(db) {
  if (!isPlainObject(db)) return 0
  let n = 0
  for (const v of Object.values(db)) {
    if (Array.isArray(v)) n += v.length
  }
  return n
}

// ---------------------------------------------------------------------------
// Kredensial & merge (TK1-D1-F1, 2026-12-03)
// ---------------------------------------------------------------------------
// Kredensial login TIDAK PERNAH boleh ditimpa, ditambah, atau dihapus oleh
// sinkronisasi — termasuk lewat auto-sync tiap 5 menit (initSync).
//   - settings.adminPinHash / settings.pinSalt / settings.adminPin
//     (legacy plaintext, lihat session.js): kredensial PIN admin toko ini.
//   - employees[].pin / employees[].credId: kredensial login pegawai.
// Aturannya:
//   - settings: field kredensial SELALU dari lokal; remote hanya boleh
//     mengubah field non-kredensial. Bila lokal belum punya kredensial,
//     remote TIDAK BOLEH mengisinya — kalau tidak, penulis remote bisa
//     menetapkan PIN toko ini. Bila lokal belum punya kredensial, PIN
//     tetap kosong sampai pemilik membuatnya lewat pengaturan awal
//     (tidak ada PIN bawaan).
//   - employees: karyawan yang sudah ada lokal memakai pin/credId lokal
//     apa pun isi remote; karyawan yang hanya ada di remote ikut digabung
//     TANPA pin/credId (tidak bisa login sampai admin mengatur PIN lewat
//     menu Karyawan).
// Push ke remote (schedulePush / syncNow seed) tetap mengirim DB lokal
// apa adanya ke backend yang dikonfigurasi — backend itu diasumsikan
// tepercaya (lihat peringatan di Settings.jsx). Yang diperbaiki di sini
// adalah arah sebaliknya: remote tidak boleh menimpa kredensial lokal.
const SETTINGS_CREDENTIAL_KEYS = new Set(['adminPinHash', 'pinSalt', 'adminPin', 'adminUsername', 'adminName', 'adminMustChangePin', 'adminSidikJariCreds'])
const EMPLOYEE_CREDENTIAL_KEYS = ['pin', 'credId']

function mergeSettingsKeepingLocalCredentials(localSettings, remoteSettings) {
  const l = isPlainObject(localSettings) ? localSettings : {}
  const r = isPlainObject(remoteSettings) ? remoteSettings : {}
  const out = { ...clone(l) }
  for (const [k, v] of Object.entries(r)) {
    if (SETTINGS_CREDENTIAL_KEYS.has(k)) continue // tidak pernah dari remote
    out[k] = clone(v)
  }
  return out
}

function mergeEmployeesKeepingLocalCredentials(localRows, remoteRows) {
  const l = Array.isArray(localRows) ? localRows : []
  const r = Array.isArray(remoteRows) ? remoteRows : []
  const merged = mergeById(l, r)
  const localById = new Map(
    l.filter((e) => e?.id != null).map((e) => [String(e.id), e]),
  )
  const remoteById = new Map(
    r.filter((e) => e?.id != null).map((e) => [String(e.id), e]),
  )
  return merged.map((row) => {
    const c = { ...row }
    const lama = localById.get(String(row?.id))
    // Kunci publik sidik jari login digabung per id kredensial: salinan
    // perangkat lain yang belum punya pendaftaran ini tidak boleh
    // menghapus pendaftaran yang sudah tersinkron (dan sebaliknya).
    {
      // Daftar server otoritatif bila baris remote membawa field-nya
      // (termasuk kosong sesudah reset): salinan lokal basi tidak
      // menghidupkan kredensial yang sudah dicabut. Baris teredaksi
      // karyawan lain tidak membawa field ini -> salinan lokal tetap.
      const remoteRow = remoteById.get(String(row?.id))
      const sumber = Array.isArray(remoteRow?.sidikJariCreds) ? remoteRow.sidikJariCreds
        : Array.isArray(lama?.sidikJariCreds) ? lama.sidikJariCreds : []
      const gabung = new Map()
      for (const cred of sumber) if (cred?.id) gabung.set(String(cred.id), cred)
      if (gabung.size) c.sidikJariCreds = [...gabung.values()].slice(-5)
      else delete c.sidikJariCreds
    }
    if (lama) {
      // Karyawan sudah ada lokal: kredensial SELALU dari lokal.
      for (const k of EMPLOYEE_CREDENTIAL_KEYS) {
        if (lama[k] !== undefined) c[k] = clone(lama[k])
        else delete c[k]
      }
    } else {
      // Karyawan baru dari remote: kredensial dibuang.
      for (const k of EMPLOYEE_CREDENTIAL_KEYS) delete c[k]
    }
    return c
  })
}

// Salinan DB tanpa kredensial — dipakai export backup (Settings.jsx).
// File backup tidak lagi berisi hash PIN admin maupun PIN pegawai, jadi
// file yang bocor / dibagikan tidak membocorkan kredensial login.
export function stripCredentialsForExport(db) {
  if (!isPlainObject(db)) return db
  const out = clone(db)
  if (isPlainObject(out.settings)) {
    for (const k of ['adminPinHash','pinSalt','adminPin','adminSidikJariCreds','adminUsername']) delete out.settings[k]
  }
  if (Array.isArray(out.employees)) {
    out.employees = out.employees.map((e) => {
      if (!isPlainObject(e)) return e
      const c = { ...e }
      for (const k of EMPLOYEE_CREDENTIAL_KEYS) delete c[k]
      delete c.sidikJariCreds
      return c
    })
  }
  return out
}

// Pulihkan kredensial lokal ke DB hasil restore (Settings.jsx): file
// backup tidak boleh menimpa PIN admin / PIN karyawan perangkat ini.
// Karyawan yang hanya ada di file backup ikut dipulihkan TANPA kredensial
// (tidak bisa login sampai admin mengatur PIN lewat menu Karyawan).
export function preserveLocalCredentials(restoredDb, localDb) {
  if (!isPlainObject(restoredDb)) return restoredDb
  const out = clone(restoredDb)
  const localSettings = isPlainObject(localDb?.settings) ? localDb.settings : {}
  if (isPlainObject(out.settings)) {
    for (const k of SETTINGS_CREDENTIAL_KEYS) {
      if (localSettings[k] !== undefined) out.settings[k] = clone(localSettings[k])
      else delete out.settings[k]
    }
  }
  const localById = new Map(
    (Array.isArray(localDb?.employees) ? localDb.employees : [])
      .filter((e) => e?.id != null)
      .map((e) => [String(e.id), e]),
  )
  // Retensi: penanda + saldo lipatan perangkat ini tetap berlaku
  // sesudah restore backup lama (baris kedaluwarsa tidak bangkit,
  // saldo lipatan tidak mundur), lalu hasilnya diprune.
  out.tk_retensi_penanda = gabungPenandaRetensi(out.tk_retensi_penanda, localDb?.tk_retensi_penanda)
  out.tk_retensi_saldo = gabungSaldoRetensi(out.tk_retensi_saldo, localDb?.tk_retensi_saldo)
  // Penanda hapus karyawan perangkat ini tetap berlaku sesudah restore:
  // backup lama tidak menghidupkan karyawan yang sudah dihapus.
  const penandaLokal = Array.isArray(localDb?.deletedEmployees) ? localDb.deletedEmployees : []
  if (penandaLokal.length) {
    const gabung = new Map((Array.isArray(out.deletedEmployees) ? out.deletedEmployees : []).filter(e => e?.id != null).map(e => [String(e.id), e]))
    for (const e of penandaLokal) if (e?.id != null) gabung.set(String(e.id), clone(e))
    out.deletedEmployees = [...gabung.values()]
  }
  if (Array.isArray(out.employees)) {
    const terhapus = new Set((out.deletedEmployees || []).filter(e => e?.id != null).map(e => String(e.id)))
    if (terhapus.size) out.employees = out.employees.filter(row => !terhapus.has(String(row?.id)))
    out.employees = out.employees.map((row) => {
      if (!isPlainObject(row)) return row
      const c = { ...row }
      const lama = localById.get(String(row.id))
      if (lama) {
        for (const k of EMPLOYEE_CREDENTIAL_KEYS) {
          if (lama[k] !== undefined) c[k] = clone(lama[k])
          else delete c[k]
        }
        // Sidik jari login dari file backup tidak boleh menanam kunci:
        // selalu kredensial perangkat ini.
        if (lama.sidikJariCreds !== undefined) c.sidikJariCreds = clone(lama.sidikJariCreds)
        else delete c.sidikJariCreds
      } else {
        for (const k of EMPLOYEE_CREDENTIAL_KEYS) delete c[k]
        delete c.sidikJariCreds
      }
      return c
    })
  }
  return pruneRetensiDb(out).db
}

export function mergeDatabases(localDb, remoteDb, opts = {}) {
  const local = isPlainObject(localDb) ? localDb : {}
  const remote = isPlainObject(remoteDb) ? remoteDb : {}
  // Penanda karyawan terhapus dari kedua sisi: karyawan yang sudah
  // dihapus tidak boleh hidup lagi hanya karena perangkat/cloud lain
  // masih menyimpan baris lamanya (mergeById bersifat gabungan).
  const produkTerhapus = new Set(
    [...(Array.isArray(local.deletedProducts) ? local.deletedProducts : []),
     ...(Array.isArray(remote.deletedProducts) ? remote.deletedProducts : [])]
      .filter(e => e?.id != null).map(e => String(e.id)),
  )
  const karyawanTerhapus = new Set(
    [...(Array.isArray(local.deletedEmployees) ? local.deletedEmployees : []),
     ...(Array.isArray(remote.deletedEmployees) ? remote.deletedEmployees : [])]
      .filter(e => e?.id != null).map(e => String(e.id)),
  )
  const out = {}
  // Absensi cloud: gabung per id (updatedAt terbaru menang) lalu
  // pangkas jadi rekaman terakhir per karyawan tanpa foto — riwayat
  // lengkap + foto tidak pernah ikut merge/push cloud.
  // Rekaman bulan kedaluwarsa yang masih dibawa salah satu sisi
  // ditandai retensi di sini juga (bukan hanya disaring diam-diam
  // oleh gabungAbsensi), supaya salinan perangkat lain ikut terhapus
  // saat merge berikutnya dan tidak bangkit lagi. Aman: rekaman itu
  // memang sudah dibuang gabungAbsensi di merge ini juga.
  const penandaAbsensi = gabungPenandaAbsensi(local.deletedAttendance, remote.deletedAttendance,
    penandaRetensiAbsensi([...(Array.isArray(local.attendance) ? local.attendance : []),
                           ...(Array.isArray(remote.attendance) ? remote.attendance : [])]))
  const keys = new Set([...Object.keys(local), ...Object.keys(remote), 'attendance', 'deletedAttendance', 'attendanceRekap'])
  for (const key of keys) {
    const l = local[key]
    const r = remote[key]
    // Kredensial: tidak pernah diambil dari remote (lihat atas).
    if (key === 'settings' && (isPlainObject(l) || isPlainObject(r))) {
      out[key] = mergeSettingsKeepingLocalCredentials(l, r)
      // Mode cloud (pemilik menghubungkan Supabase-nya sendiri): PIN
      // admin + identitas admin dari cloud diadopsi — domain/perangkat
      // baru tidak lagi diminta membuat PIN baru.
      if (isPlainObject(r) && (opts.kredensialRemote || opts.isiKredensialKosong)) {
        for (const k of ['adminPinHash','pinSalt','adminPin','adminMustChangePin','adminUsername','adminName','adminSidikJariCreds']) {
          if (r[k] === undefined) continue
          // Sinkron berkala tidak menimpa perubahan lokal yang belum
          // terdorong; hanya mengisi yang kosong. Adopsi penuh hanya
          // saat hubungkan eksplisit dari Pengaturan admin.
          if (opts.kredensialRemote || out[key][k] === undefined || out[key][k] === '')
            out[key][k] = clone(r[k])
        }
      }
      continue
    }
    if (key === 'employees' && (Array.isArray(l) || Array.isArray(r))) {
      out[key] = mergeEmployeesKeepingLocalCredentials(l, r)
      if (opts.kredensialRemote && Array.isArray(r)) {
        const remoteById = new Map(r.filter(e=>e?.id!=null).map(e=>[String(e.id),e]))
        out[key] = out[key].map(row => {
          const rr = remoteById.get(String(row.id)); if (!rr) return row
          const c = {...row}
          for (const k of EMPLOYEE_CREDENTIAL_KEYS) if (rr[k]!==undefined) c[k]=clone(rr[k])
          return c
        })
      }
      if (karyawanTerhapus.size) out[key] = out[key].filter(row => !karyawanTerhapus.has(String(row?.id)))
      continue
    }
    if (key === 'attendance') {
      out[key] = absensiTerakhirCloud(gabungAbsensi(l, r, penandaAbsensi), penandaAbsensi)
      continue
    }
    if (key === 'deletedAttendance') {
      out[key] = penandaAbsensi
      continue
    }
    if (key === 'attendanceRekap') {
      // Rekap bulanan angka saja: gabung per karyawan-bulan, angka
      // terbesar menang (riwayat lengkap perangkat asal >= sebagian).
      out[key] = gabungRekapAbsensi(l, r)
      continue
    }
    if (l === undefined) {
      // Hanya ada di remote.
      out[key] = clone(r)
    } else if (r === undefined) {
      // Hanya ada di lokal.
      out[key] = clone(l)
    } else if (Array.isArray(l) && Array.isArray(r)) {
      if (isRowList(l) && isRowList(r)) {
        // Keduanya daftar baris (array objek) -> gabung per id, remote
        // menang, baris tanpa id dibuang.
        out[key] = mergeById(l, r)
      } else {
        // Array biasa (elemen bukan objek, mis. daftar string) -> remote
        // menang utuh.
        out[key] = clone(r)
      }
    } else if (isPlainObject(l) && isPlainObject(r)) {
      // Keduanya objek polos -> gabung dangkal, remote menang per key.
      out[key] = { ...clone(l), ...clone(r) }
    } else {
      // Selain itu remote menang (sudah pasti terdefinisi di sini).
      out[key] = clone(r)
    }
  }
  // Retensi 3 bulan semua data (2027-01-02): penanda + saldo lipatan
  // kedua sisi digabung (saldo tidak boleh mundur oleh salinan lama),
  // lalu hasil merge diprune — baris tertutup kedaluwarsa dari
  // perangkat lama tidak bangkit, objek bersarang remote-menang
  // (assignments/applicants/balances) ikut tersaring.
  out.tk_retensi_penanda = gabungPenandaRetensi(local.tk_retensi_penanda, remote.tk_retensi_penanda)
  out.tk_retensi_saldo = gabungSaldoRetensi(local.tk_retensi_saldo, remote.tk_retensi_saldo)
  if (produkTerhapus.size && Array.isArray(out.products))
    out.products = out.products.filter(row => !produkTerhapus.has(String(row?.id)))
  // Kupon/gift card terhapus tidak hidup lagi dari merge cloud (penanda
  // tk_deleted_coupons / tk_deleted_gift_cards, pola deletedProducts).
  for (const [penandaKey, dataKey] of [['tk_deleted_coupons', 'tk_coupons'], ['tk_deleted_gift_cards', 'tk_gift_cards']]) {
    const terhapus = new Set(
      [...(Array.isArray(local[penandaKey]) ? local[penandaKey] : []),
       ...(Array.isArray(remote[penandaKey]) ? remote[penandaKey] : [])]
        .filter(e => e?.id != null).map(e => String(e.id)),
    )
    if (terhapus.size && Array.isArray(out[dataKey]))
      out[dataKey] = out[dataKey].filter(row => !terhapus.has(String(row?.id)))
  }
  return pruneRetensiDb(out).db
}

// ---------------------------------------------------------------------------
// Sinkronisasi
// ---------------------------------------------------------------------------

let syncPromise = null
let syncStarted = false
let syncIntervalId = null
// Waktu (ms epoch) syncNow terakhir SELESAI — dipakai schedulePush sebagai
// cooldown supaya push tidak menabrak sync yang baru saja selesai.
let lastSyncEndMs = 0
// saveDB(merged) di dalam syncNow memicu schedulePush lewat store.js,
// padahal hasil merge itu sendiri sedang didorong syncNow — panggilan
// schedulePush yang satu itu diabaikan supaya tidak ada push ganda.
// Perubahan pengguna yang lain tetap menjadwalkan push seperti biasa.
let abaikanSchedulePushBerikutnya = false
// Push terjadwal (schedulePush) yang sedang berjalan. syncNow menunggu
// push ini selesai dulu (maks 15 detik) supaya upsert snapshot lama dari
// push terjadwal tidak menimpa hasil merge syncNow yang selesai duluan.
let pushJadwalBerjalan = false

export async function syncNow() {
  // Bila sudah ada sync yang berjalan, ikut promise yang sama supaya tidak
  // ada dua pull/push yang saling menimpa.
  if (syncPromise) return syncPromise
  syncPromise = (async () => {
    const cfg = getBackendConfig()
    const adapterId = cfg.adapter

    // Adapter lokal: tidak ada jaringan, tidak ada yang perlu disinkronkan.
    if (adapterId === 'local') {
      return { db: loadDB(), status: getSyncStatus() }
    }

    // Tunggu push terjadwal yang sedang berjalan (lihat pushJadwalBerjalan).
    // syncPromise sudah terisi sejak syncNow dipanggil, jadi penjadwal
    // tidak akan memulai push baru selama sync ini berjalan.
    for (let tungguMs = 0; pushJadwalBerjalan && tungguMs < 15000; tungguMs += 200) {
      await new Promise((resolve) => setTimeout(resolve, 200))
    }

    let adapter
    try {
      adapter = await resolveAdapter(adapterId)
    } catch (e) {
      writeSyncStatus({
        adapter: adapterId,
        lastSyncAt: nowISO(),
        error: e.message,
      })
      lastSyncEndMs = Date.now()
      throw e instanceof Error ? e : new Error(String(e))
    }

    // 1. TARIK — gagal total di sini berarti tidak ada yang boleh diubah.
    let remote
    try {
      remote = await adapter.pull(cfg)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      const status = writeSyncStatus({
        adapter: adapterId,
        lastSyncAt: nowISO(),
        error: denganKonteks('Gagal menarik data dari ' + (ADAPTER_LABELS[adapterId] || adapterId), msg),
      })
      lastSyncEndMs = Date.now()
      throw new Error(status.error)
    }

    const pulledAt = nowISO()

    // Remote kosong -> seed: dorong DB lokal apa adanya, tanpa merge.
    if (remote == null) {
      const db = loadDB()
      try {
        await adapter.push(cfg, db)
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e)
        const status = writeSyncStatus({
          adapter: adapterId,
          lastSyncAt: nowISO(),
          lastPullAt: pulledAt,
          pushedRows: 0,
          error: denganKonteks('Gagal mendorong data awal ke ' + (ADAPTER_LABELS[adapterId] || adapterId), msg),
        })
        lastSyncEndMs = Date.now()
        // Data lokal aman (tidak diubah); kembalikan db + status.error.
        return { db, status }
      }
      const status = writeSyncStatus({
        adapter: adapterId,
        lastSyncAt: nowISO(),
        lastPullAt: pulledAt,
        lastPushAt: nowISO(),
        pulledRows: 0,
        pushedRows: countRows(db),
        error: null,
      })
      lastSyncEndMs = Date.now()
      return { db, status }
    }

    // 2. GABUNG — WAJIB re-base dari loadDB() segar di titik ini, jangan
    //    pakai snapshot DB yang dipegang dari sebelum pull (snapshot basi
    //    akan menimpa perubahan yang terjadi selama pull berjalan).
    const merged = buangKuponBilaPegawai(mergeDatabases(loadDB(), remote, { isiKredensialKosong: getDataMode() === 'cloud' }), identitasDariTokenTersimpan())
    abaikanSchedulePushBerikutnya = true
    try {
      saveDB(merged)
    } finally {
      abaikanSchedulePushBerikutnya = false
    }

    // 3. DORONG hasil gabungan. Gagal di sini TIDAK boleh menghapus data
    //    lokal yang baru saja tersimpan: catat error, kembalikan db.
    try {
      await adapter.push(cfg, merged)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      const status = writeSyncStatus({
        adapter: adapterId,
        lastSyncAt: nowISO(),
        lastPullAt: pulledAt,
        pulledRows: countRows(merged),
        pushedRows: 0,
        error: denganKonteks('Gagal mendorong data ke ' + (ADAPTER_LABELS[adapterId] || adapterId), msg),
      })
      lastSyncEndMs = Date.now()
      return { db: merged, status }
    }

    const status = writeSyncStatus({
      adapter: adapterId,
      lastSyncAt: nowISO(),
      lastPullAt: pulledAt,
      lastPushAt: nowISO(),
      pulledRows: countRows(merged),
      pushedRows: countRows(merged),
      error: null,
    })
    lastSyncEndMs = Date.now()
    return { db: merged, status }
  })()
  try {
    return await syncPromise
  } finally {
    syncPromise = null
  }
}

// Penjadwal push yang bisa dites dengan timer palsu. Aturannya:
//   - perubahan beruntun di-debounce (satu push untuk banyak saveDB);
//   - bila saat timer berbunyi sedang ada sync/push lain berjalan, atau
//     masih dalam cooldown sesudah sync terakhir, push DIJADWAL ULANG —
//     bukan dibuang. Versi lama membuangnya, jadi perubahan yang disimpan
//     saat sync berjalan / <5 detik sesudahnya bisa tidak pernah
//     terdorong sampai ada perubahan berikutnya atau sync berkala 5 menit
//     (dan hilang dari remote bila tab ditutup sebelum itu);
//   - adapter lokal = tidak ada yang dijadwalkan.
// jalankanPush bertanggung jawab mencatat kegagalannya sendiri ke status.
export function buatPenjadwalPush({
  debounceMs,
  cooldownMs,
  retryMs = 1000,
  sekarang = () => Date.now(),
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  bolehPush,
  sedangSync,
  terakhirSyncMs,
  jalankanPush,
}) {
  let timer = null
  let pushBerjalan = false
  function jadwalkanUlang(jedaMs) {
    if (timer) clearTimer(timer)
    timer = setTimer(cobaPush, jedaMs)
    // Di Node (tes) timer tidak boleh menahan proses tetap hidup.
    if (timer && typeof timer.unref === 'function') timer.unref()
  }
  async function cobaPush() {
    timer = null
    if (!bolehPush()) return
    if (pushBerjalan || sedangSync()) {
      jadwalkanUlang(retryMs)
      return
    }
    const berlaluMs = sekarang() - (terakhirSyncMs() || 0)
    if (berlaluMs >= 0 && berlaluMs < cooldownMs) {
      // +50 ms supaya tidak berbunyi persis di batas cooldown. Timestamp
      // masa depan (jam perangkat mundur) diabaikan — kalau tidak, push
      // tertahan sampai jam mengejar timestamp itu.
      jadwalkanUlang(cooldownMs - berlaluMs + 50)
      return
    }
    pushBerjalan = true
    try {
      await jalankanPush()
    } catch {
      // jalankanPush mencatat error ke status; penjadwal tidak throw.
    } finally {
      pushBerjalan = false
    }
  }
  return function jadwalkan() {
    if (!bolehPush()) return
    jadwalkanUlang(debounceMs)
  }
}

const jadwalPush = buatPenjadwalPush({
  debounceMs: PUSH_DEBOUNCE_MS,
  cooldownMs: SYNC_COOLDOWN_MS,
  bolehPush: () => getActiveAdapter() !== 'local',
  sedangSync: () => syncPromise !== null,
  terakhirSyncMs: () => Math.max(
    lastSyncEndMs,
    Date.parse(getSyncStatus().lastSyncAt) || 0,
  ),
  jalankanPush: async () => {
    pushJadwalBerjalan = true
    try {
      const cfg = getBackendConfig()
      const adapter = await resolveAdapter(cfg.adapter)
      // Re-base segar: jangan dorong snapshot basi.
      const db = loadDB()
      await adapter.push(cfg, db)
      writeSyncStatus({
        adapter: cfg.adapter,
        lastPushAt: nowISO(),
        pushedRows: countRows(db),
        error: null,
      })
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      writeSyncStatus({
        adapter: getActiveAdapter(),
        lastSyncAt: nowISO(),
        error: denganKonteks('Gagal mendorong data', msg),
      })
    } finally {
      pushJadwalBerjalan = false
    }
  },
})

// Dorong DB lokal ke remote setelah jeda (debounce). Dipanggil dari saveDB()
// di store.js — perubahan lokal yang beruntun hanya memicu satu push, dan
// push yang tertahan sync/cooldown dijadwal ulang (lihat buatPenjadwalPush),
// bukan dibuang. No-op bila adapter lokal. Gagal push hanya dicatat ke
// status, tidak pernah throw.
export function schedulePush() {
  if (abaikanSchedulePushBerikutnya) {
    abaikanSchedulePushBerikutnya = false
    return
  }
  jadwalPush()
}

// Jalankan satu sync di latar belakang, lalu ulang tiap 5 menit. Tidak pernah
// throw dan tidak memblokir render — aman dipanggil sekali saat startup.
export function initSync() {
  if (syncStarted) return
  syncStarted = true
  ;(async () => {
    // Otomatis: bila variabel server Supabase terisi di Vercel dan
    // pengguna tidak memilih mode Lokal sendiri, perangkat baru langsung
    // memakai cloud tanpa isi URL/key dan tanpa tarik manual.
    try {
      // Perangkat yang belum memilih backend (atau warisan manual lama
      // yang sudah dialihkan ke 'cloud' oleh normalizeConfig) memakai
      // cloud otomatis bila variabel server terisi. Mode Lokal sendiri
      // yang dipilih eksplisit tetap dihormati, begitu juga MySQL.
      const adapterAwal = getActiveAdapter()
      if (adapterAwal === 'local' && getDataMode() !== 'local') {
        // Supabase didahulukan (instalasi lama), lalu Turso, lalu
        // Firebase — yang variabel servernya terisi yang dipakai.
        for (const [id, muat, namaStatus] of [
          ['cloud', () => import('./adapters/cloud.js'), 'statusCloud'],
          ['turso', () => import('./adapters/turso.js'), 'statusTurso'],
          ['firebase', () => import('./adapters/firebase.js'), 'statusFirebase'],
        ]) {
          const mod = await muat()
          if (await mod[namaStatus]()) {
            setBackendConfig({ ...getBackendConfig(), adapter: id })
            setDataMode('cloud')
            break
          }
        }
      }
    } catch {}
    syncNow().catch(() => {})
  })()
  syncIntervalId = setInterval(() => {
    syncNow().catch(() => {})
  }, SYNC_INTERVAL_MS)
  // Mencegah interval menahan proses Node (mis. saat tes) tetap hidup.
  if (typeof syncIntervalId === 'object' && syncIntervalId !== null && typeof syncIntervalId.unref === 'function') {
    syncIntervalId.unref()
  }
}

// Uji koneksi backend sesuai konfigurasi yang diberikan (bila cfg kosong,
// pakai konfigurasi aktif). 'local' selalu mengembalikan 'Mode lokal aktif'.
export async function testBackend(cfg) {
  const config = cfg ? normalizeConfig(cfg) : getBackendConfig()
  if (config.adapter === 'local') return 'Mode lokal aktif'
  const adapter = await resolveAdapter(config.adapter)
  return adapter.test(config)
}

// Kupon/gift card hanya untuk admin (2026-12-27): server tidak lagi
// mengirim daftar kode ke karyawan dan memvalidasi kode di server
// (src/lib/kuponServer.js). Salinan lama di perangkat bersama harus
// dibuang saat karyawan login/sinkron, kalau tidak merge lokal akan
// menghidupkannya lagi di localStorage kasir.
const KUNCI_KUPON = ['tk_coupons', 'tk_gift_cards', 'tk_deleted_coupons', 'tk_deleted_gift_cards']
function buangKuponBilaPegawai(db, identitas) {
  const peran = typeof identitas === 'string' ? identitas : identitas?.peran
  const idSendiri = typeof identitas === 'object' ? identitas?.id : null
  if (peran && peran !== 'admin') {
    for (const k of KUNCI_KUPON) delete db[k]
    // Absensi karyawan lain tidak tinggal di perangkat karyawan —
    // server hanya mengirim rekaman terakhir miliknya sendiri tanpa
    // foto, salinan lama perangkat bersama dibuang di sini (termasuk
    // riwayat lokal + foto karyawan lain). Push karyawan digabung
    // server dengan absensi karyawan lain yang tersimpan, jadi
    // membuang salinan lokal ini tidak menghapus data cloud.
    if (idSendiri != null && Array.isArray(db.attendance))
      db.attendance = db.attendance.filter(a => String(a?.employeeId ?? a?.empId) === String(idSendiri))
    if (idSendiri != null) {
      const riwayat = bacaRiwayatAbsensiLokal()
      const milikSendiri = riwayat.filter(a => String(a?.employeeId ?? a?.empId) === String(idSendiri))
      if (milikSendiri.length !== riwayat.length) tulisRiwayatAbsensiLokal(milikSendiri)
    }
    if (idSendiri != null && Array.isArray(db.deletedAttendance))
      db.deletedAttendance = db.deletedAttendance.filter(a => String(a?.employeeId) === String(idSendiri))
    if (idSendiri != null && Array.isArray(db.attendanceRekap))
      db.attendanceRekap = db.attendanceRekap.filter(a => String(a?.employeeId) === String(idSendiri))
  }
  return db
}
function identitasDariTokenTersimpan() {
  for (const key of ['tk_cloud_token', 'tk_turso_token', 'tk_firebase_token', 'tk_mysql_token']) {
    try {
      const rec = JSON.parse(localStorage.getItem(key) || 'null')
      if (!rec?.token) continue
      const payload = JSON.parse(atob(String(rec.token).split('.')[0].replace(/-/g, '+').replace(/_/g, '/')))
      if (payload.peran) return { peran: payload.peran, id: payload.id }
    } catch {}
  }
  return null
}

// Login cloud perangkat baru (Supabase/Turso/Firebase): PIN diverifikasi proxy
// server, data utuh diadopsi, token dorong disimpan 12 jam sejajar
// sesi admin/karyawan. Mengembalikan null bila variabel server
// penyedia itu belum terisi.
async function loginProxyOtomatis(adapterId, username, pin) {
  const peta = {
    cloud: [() => import('./adapters/cloud.js'), 'statusCloud', 'loginCloud'],
    turso: [() => import('./adapters/turso.js'), 'statusTurso', 'loginTurso'],
    firebase: [() => import('./adapters/firebase.js'), 'statusFirebase', 'loginFirebase'],
  }
  const [muat, namaStatus, namaLogin] = peta[adapterId] || peta.cloud
  const mod = await muat()
  const status = mod[namaStatus]
  const login = mod[namaLogin]
  if (!(await status())) return null
  const hasil = await login(username, pin)
  setBackendConfig({ ...getBackendConfig(), adapter: adapterId })
  setDataMode('cloud')
  const merged = buangKuponBilaPegawai(mergeDatabases(loadDB(), hasil.db, { kredensialRemote: true }), identitasDariTokenTersimpan() || hasil.peran)
  abaikanSchedulePushBerikutnya = true
  try { saveDB(merged) } finally { abaikanSchedulePushBerikutnya = false }
  writeSyncStatus({ adapter: adapterId, lastSyncAt: nowISO(), lastPullAt: nowISO(), pulledRows: countRows(merged), error: null })
  return hasil
}
export const loginCloudOtomatis = (username, pin) => loginProxyOtomatis('cloud', username, pin)
export const loginTursoOtomatis = (username, pin) => loginProxyOtomatis('turso', username, pin)
export const loginFirebaseOtomatis = (username, pin) => loginProxyOtomatis('firebase', username, pin)

// Login MySQL perangkat baru: sama seperti cloud — PIN diverifikasi
// server sendiri, data utuh diadopsi, token sesi disimpan 12 jam.
// Hanya jalan bila backend MySQL + URL API memang terkonfigurasi di
// perangkat ini; selain itu mengembalikan null (portal lanjut cloud).
export async function loginMysqlOtomatis(username, pin) {
  const cfg = getBackendConfig()
  if (cfg.adapter !== 'mysql' || !cfg.mysql?.apiUrl) return null
  const { loginMysql } = await import('./adapters/mysql.js')
  const hasil = await loginMysql(cfg.mysql.apiUrl, username, pin)
  setDataMode('cloud')
  const merged = buangKuponBilaPegawai(mergeDatabases(loadDB(), hasil.db, { kredensialRemote: true }), identitasDariTokenTersimpan() || hasil.peran)
  abaikanSchedulePushBerikutnya = true
  try { saveDB(merged) } finally { abaikanSchedulePushBerikutnya = false }
  writeSyncStatus({ adapter: 'mysql', lastSyncAt: nowISO(), lastPullAt: nowISO(), pulledRows: countRows(merged), error: null })
  return hasil
}

// Login portal sidik jari (2027-01-01): tantangan diterbitkan server
// penyedia cloud yang terkonfigurasi, assertion dibuat callback
// (biometrik perangkat), lalu SERVER memeriksa tanda tangan terhadap
// kunci publik terdaftar dan menerbitkan token + data seperti login
// PIN. Mengembalikan null bila tidak ada penyedia cloud terkonfigurasi
// (portal lanjut login lokal). Server menolak = error diteruskan,
// TIDAK jatuh ke login lokal (supaya tidak bisa dilewati).
export async function loginSidikOtomatis(buatAssertion) {
  const cfg = getBackendConfig()
  const adopsi = (hasil, adapterId) => {
    setBackendConfig({ ...getBackendConfig(), adapter: adapterId })
    setDataMode('cloud')
    const merged = buangKuponBilaPegawai(mergeDatabases(loadDB(), hasil.db, { kredensialRemote: true }), identitasDariTokenTersimpan() || hasil.peran)
    abaikanSchedulePushBerikutnya = true
    try { saveDB(merged) } finally { abaikanSchedulePushBerikutnya = false }
    writeSyncStatus({ adapter: adapterId, lastSyncAt: nowISO(), lastPullAt: nowISO(), pulledRows: countRows(merged), error: null })
    return hasil
  }
  if (cfg.adapter === 'mysql' && cfg.mysql?.apiUrl) {
    const { sidikTantanganMysql, sidikLoginMysql } = await import('./adapters/mysql.js')
    const t = await sidikTantanganMysql(cfg.mysql.apiUrl)
    const payload = await buatAssertion(t.challenge)
    return adopsi(await sidikLoginMysql(cfg.mysql.apiUrl, { tiket: t.tiket, ...payload }), 'mysql')
  }
  const peta = {
    cloud: [() => import('./adapters/cloud.js'), 'statusCloud', 'sidikTantanganCloud', 'sidikLoginCloud'],
    turso: [() => import('./adapters/turso.js'), 'statusTurso', 'sidikTantanganTurso', 'sidikLoginTurso'],
    firebase: [() => import('./adapters/firebase.js'), 'statusFirebase', 'sidikTantanganFirebase', 'sidikLoginFirebase'],
  }
  const urutan = cfg.adapter && peta[cfg.adapter] ? [cfg.adapter] : ['cloud', 'turso', 'firebase']
  for (const adapterId of urutan) {
    const [muat, namaStatus, namaTantangan, namaLogin] = peta[adapterId]
    const mod = await muat()
    if (!(await mod[namaStatus]())) continue
    const t = await mod[namaTantangan]()
    const payload = await buatAssertion(t.challenge)
    return adopsi(await mod[namaLogin]({ tiket: t.tiket, ...payload }), adapterId)
  }
  return null
}
