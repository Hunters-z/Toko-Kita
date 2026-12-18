// Toko Kita — Database Adapter: localStorage <-> Google Apps Script (Sheets)
//
// SINKRON DUA ARAH YANG BENAR (diimplementasi 2026-11-28; sebelumnya file ini
// hanya berisi komentar/stub dan Settings hanya bisa "Uji Koneksi").
//
// KONTRAK DENGAN google-apps-script/Code.gs (N1, 2026-11-29 — auth HTTP):
//   GET  ?action=ping                  -> { ok:true, app, time }  (TERBUKA, uji koneksi)
//   POST { action:'login', pin }       -> { ok, token, role:'admin', expiresAt }
//        (login admin HTTP; throttle 5x -> 5 menit berlaku di server;
//        PIN bawaan server GAS -> { ok:false, mustChangePin:true } — ganti
//        dulu di Web App GAS. Ini logika PIN server GAS sendiri, terpisah
//        dari PIN aplikasi lokal — aplikasi lokal TIDAK PUNYA PIN bawaan.)
//   GET  ?action=all&token=...         -> { produk:[...], ... } (WAJIB token admin)
//   GET  ?action=<sheet>&token=...     -> { <sheet>:[...] } (WAJIB token admin)
//   POST { table, row, token }         -> tambah 1 baris (WAJIB token admin)
//   POST { action:'upload', token, namaFile, mimeType, dataBase64 }
//        -> { ok, fileId, url, viewUrl } (WAJIB token admin; foto produk
//        ke Drive, url = thumbnail Drive yang bisa dipakai <img src>)
//   POST { action:'replace', table, rows, token } -> GANTI isi sheet (WAJIB token admin)
//   Foto produk (2026-11-30): p.photoUrl (URL Drive, teks pendek) ikut
//   sinkron seperti field produk lain; p.photo (data URL ~200 KB) TIDAK
//   PERNAH didorong ke Sheets — satu sel Sheets maks 50.000 karakter.
//   syncGas membuang field photo dari baris produk sebelum push (dan
//   Code.gs memang tidak punya kolom 'photo' di SHEETS.produk).
//   Rak produk (2026-11-30): p.racks ikut sinkron sebagai JSON di kolom
//   'racks'; produk tanpa rak -> sel kosong.
//   Sel berisi JSON rusak / bukan array -> racks kosong (bukan crash,
//   stok tidak berubah); baris lama tanpa kolom racks tetap terbaca.
//   Varian produk: p.variants ikut sinkron sebagai JSON di kolom
//   'variants' (paling akhir SHEETS.produk, setelah racks) — id, nama,
//   SKU, harga, harga beli, stok per varian. Produk tanpa varian -> sel
//   kosong; JSON rusak / bukan array -> variants kosong (produk dibaca
//   tanpa varian, stok total dari kolom stock). Butuh redeploy Web App
//   GAS versi ini supaya kolomnya ada di sheet lama (ensureSheets_
//   menambahkan kolom baru di akhir).
//   Web App GAS SELALU menjawab HTTP 200: penolakan auth dibaca dari
//   `data.code` ('UNAUTHORIZED' = token hilang/kedaluwarsa,
//   'FORBIDDEN' = peran bukan admin), BUKAN dari status HTTP.
//   Token sesi (12 jam) disimpan di localStorage key tk_gas_token —
//   per browser, seperti kredensial backend lain (lib/db.js); token
//   TIDAK PERNAH ditulis ke log audit maupun ditampilkan di UI.
//
// CARA KERJA syncGas(url):
//   1. TARIK: baca semua sheet (?action=all), normalisasi tipe (angka & items
//      JSON), lalu GABUNG per ID dengan data lokal — baris yang ID-nya sama
//      dimenangkan data Sheets, baris yang hanya ada di satu sisi dipertahankan.
//   2. DORONG: kirim hasil gabungan tiap tabel ke Sheets via 'replace'.
//   Hasil + waktu sinkron dicatat di localStorage (tk_gas_sync_status) dan
//   ditampilkan apa adanya di Pengaturan (tanggal terakhir, jumlah baris).
//
// BATAS YANG JUJUR (baca sebelum mengandalkan fitur ini):
//   - Gabung per ID, konflik dimenangkan Sheets — karena baris tidak punya
//     penanda "terakhir diubah", sinkron tidak bisa tahu sisi mana yang lebih
//     baru. Jangan edit baris yang sama di dua tempat sebelum sinkron.
//   - Hanya tabel yang ada di DB utama yang disinkronkan (produk, transaksi,
//     pelanggan, invoice, pegawai, absen, pemasok, pengeluaran, pembelian,
//     opname). Izin/cuti & gaji (key localStorage terpisah tk_leaves /
//     tk_salaries) dan konfigurasi website tidak ikut.
//   - PIN karyawan yang terdorong ke Sheets adalah HASH SHA-256, bukan plaintext.
//   - URL Web App dengan akses "Anyone" bisa dibaca siapa pun yang punya URL
//     (peringatan lama di README tetap berlaku).
//   - Sejak N1 (2026-11-29) URL saja TIDAK CUKUP: baca/tulis butuh token sesi
//     admin GAS (login dengan PIN admin di Pengaturan). Tanpa token, server
//     menolak dan data lokal TIDAK PERNAH ditimpa respons gagal — syncGas
//     hanya menyimpan DB lokal setelah tarik berhasil (lihat di bawah).
//   - Gagal di satu tabel tidak membatalkan tabel lain; kegagalan dicatat di
//     status sinkron, bukan disembunyikan.
import { loadDB, saveDB } from './store.js'
// Mode backend eksklusif (2026-12-10): sinkron data GAS/Sheets hanya jalan
// bila backend aktif = Lokal. Bila backend Supabase/MySQL aktif, syncGas
// menolak supaya data Sheets tidak pernah menabrak data Supabase/MySQL.
// PENGECUALIAN FOTO: uploadFotoGas (di bawah) TIDAK punya gerbang adapter —
// unggah foto produk ke Drive tetap jalan di backend apa pun selama GAS
// terhubung, karena foto adalah file bukan sinkron data (sesuai README).
import { getActiveAdapter, ADAPTER_LABELS } from './db.js'

const SYNC_STATUS_KEY = 'tk_gas_sync_status'
const GAS_TOKEN_KEY = 'tk_gas_token'

// --- Token sesi GAS (N1) -------------------------------------------------
// Disimpan sebagai { token, expiresAt } di localStorage browser ini saja.
// Bukan bagian dari DB toko (tidak ikut backup JSON / sinkron backend lain).

function readGasTokenRecord() {
  try { return JSON.parse(localStorage.getItem(GAS_TOKEN_KEY)) } catch { return null }
}

function writeGasTokenRecord(rec) {
  try {
    if (rec) localStorage.setItem(GAS_TOKEN_KEY, JSON.stringify(rec))
    else localStorage.removeItem(GAS_TOKEN_KEY)
  } catch { /* abaikan */ }
}

// Token tersimpan yang belum kedaluwarsa, atau null. Tidak pernah melempar.
export function getGasToken() {
  const rec = readGasTokenRecord()
  if (!rec?.token) return null
  if (rec.expiresAt && Date.parse(rec.expiresAt) <= Date.now()) {
    writeGasTokenRecord(null)
    return null
  }
  return rec.token
}

// Info sesi untuk UI Pengaturan (tanpa pernah mengembalikan nilai token).
// Bentuk: { loggedIn, expiresAt } — expiresAt null bila tidak ada sesi.
export function getGasSessionInfo() {
  const rec = readGasTokenRecord()
  if (!rec?.token) return { loggedIn: false, expiresAt: null }
  if (rec.expiresAt && Date.parse(rec.expiresAt) <= Date.now()) {
    writeGasTokenRecord(null)
    return { loggedIn: false, expiresAt: null }
  }
  return { loggedIn: true, expiresAt: rec.expiresAt || null }
}

export function clearGasToken() {
  writeGasTokenRecord(null)
}

// Login admin ke Web App GAS lewat HTTP dan simpan token sesinya.
// Melempar Error dengan pesan yang bisa ditampilkan apa adanya di UI.
// PIN bawaan server GAS / wajib ganti -> pesan mengarahkan ganti PIN dulu di Web App GAS.
export async function loginGas(url, pin) {
  if (!url) throw new Error('URL Web App Google Apps Script belum diisi.')
  if (!pin) throw new Error('Masukkan PIN admin Google Sheets.')
  let res
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'login', pin: String(pin) }),
    })
  } catch (e) {
    throw new Error('Tidak bisa terhubung ke URL tersebut: ' + e.message)
  }
  const data = await res.json().catch(() => null)
  if (!data || data.ok !== true || !data.token) {
    if (data?.mustChangePin) {
      throw new Error('PIN admin masih default / wajib diganti. Ganti PIN dulu di Web App GAS (menu Login), lalu hubungkan lagi.')
    }
    throw new Error(data?.error || ('Server merespons HTTP ' + res.status + '. Periksa URL Web App-nya.'))
  }
  writeGasTokenRecord({ token: data.token, expiresAt: data.expiresAt || null })
  return { role: data.role || 'admin', expiresAt: data.expiresAt || null }
}

// Kenali penolakan auth dari server GAS (HTTP 200 + { code } ATAU status
// HTTP 401/403 dari proksi/mock). Kembalikan pesan yang jelas untuk UI,
// atau null bila bukan error auth. Token yang ditolak LANGSUNG dihapus
// supaya sync berikutnya memaksa login ulang, bukan mengulang token mati.
export function isGasAuthError(data, res) {
  if (res && (res.status === 401 || res.status === 403)) return true
  return !!data && (data.code === 'UNAUTHORIZED' || data.code === 'FORBIDDEN')
}

function gasAuthErrorMessage() {
  clearGasToken()
  return 'Sesi Google Sheets tidak valid atau sudah kedaluwarsa (atau peran bukan admin). Hubungkan ulang dengan PIN admin di Pengaturan, lalu coba sinkron lagi. Data lokal tidak berubah.'
}

// Nama sheet GAS -> field di DB utama.
export const SHEET_TO_DB = {
  produk: 'products',
  transaksi: 'txs',
  pelanggan: 'customers',
  invoice: 'invoices',
  pegawai: 'employees',
  absen: 'attendance',
  pemasok: 'suppliers',
  pengeluaran: 'expenses',
  pembelian: 'purchases',
  opname: 'opname',
}

// Kolom angka per sheet (nilai dari Sheets bisa berupa string).
const NUMERIC_FIELDS = {
  produk: ['price', 'stock', 'minStock', 'discount'],
  transaksi: ['sub', 'disc', 'tax', 'total'],
  invoice: ['total'],
  absen: ['latIn', 'lngIn', 'distIn'],
  pengeluaran: ['amount'],
  pembelian: ['total'],
  opname: ['systemStock', 'physicalStock', 'diff'],
}

// Kolom berisi array/objek yang di Sheets tersimpan sebagai string JSON.
const JSON_FIELDS = {
  produk: ['racks', 'variants'],
  transaksi: ['items'],
  pembelian: ['items'],
}

function normalizeRow(sheet, row) {
  const out = { ...row }
  for (const f of NUMERIC_FIELDS[sheet] || []) {
    if (out[f] !== undefined && out[f] !== '' && out[f] !== null) {
      const n = Number(out[f])
      if (!Number.isNaN(n)) out[f] = n
    }
  }
  for (const f of JSON_FIELDS[sheet] || []) {
    if (typeof out[f] === 'string' && out[f] !== '') {
      try { out[f] = JSON.parse(out[f]) } catch { /* biarkan apa adanya */ }
    }
  }
  // Rak (2026-11-30): sel rusak / bukan array -> racks kosong, jangan
  // crash, jangan ubah stock. normalizeRacks() di racks.js mengubah []
  // jadi satu rak "Rak Utama" berisi seluruh stok saat ditampilkan.
  if (sheet === 'produk' && out.racks !== undefined && !Array.isArray(out.racks)) {
    out.racks = []
  }
  // Varian: sel rusak / bukan array -> tanpa varian (stok dari kolom stock).
  if (sheet === 'produk' && out.variants !== undefined && !Array.isArray(out.variants)) {
    out.variants = []
  }
  if (sheet === 'produk' && Array.isArray(out.variants) && out.variants.length === 0) {
    delete out.variants
  }
  return out
}

// Gabung dua daftar baris berdasarkan id. Baris remote menang bila id sama;
// baris yang hanya ada di satu sisi dipertahankan.
function mergeById(localRows, remoteRows) {
  const byId = new Map()
  for (const r of localRows || []) if (r?.id != null) byId.set(String(r.id), r)
  for (const r of remoteRows || []) if (r?.id != null) byId.set(String(r.id), r)
  return [...byId.values()]
}

function readSyncStatus() {
  try { return JSON.parse(localStorage.getItem(SYNC_STATUS_KEY)) } catch { return null }
}

function writeSyncStatus(status) {
  try { localStorage.setItem(SYNC_STATUS_KEY, JSON.stringify(status)) } catch { /* abaikan */ }
}

// Status sinkron terakhir (atau null bila belum pernah sinkron).
// Bentuk: { lastSyncAt, pulled:{sheet:n}, pushed:{sheet:n}, error }
export function getSyncStatus() {
  return readSyncStatus()
}

// Unggah foto produk ke Drive lewat Web App GAS (aksi doPost 'upload',
// 2026-11-30). Mengembalikan URL gambar langsung (thumbnail Drive) untuk
// disimpan di p.photoUrl — URL pendek yang muat di sel Sheets dan ikut
// sinkron bersama produk. Butuh token sesi admin (loginGas); penolakan
// auth dilempar seperti syncGas (token mati langsung dihapus supaya login
// ulang, bukan mengulang token mati). base64 boleh data URL lengkap atau
// base64 murni; server yang memvalidasi mime gambar + maks 2 MB.
export async function uploadFotoGas(url, base64, namaFile, mimeType) {
  if (!url) throw new Error('URL Web App Google Apps Script belum diisi di Pengaturan.')
  const token = getGasToken()
  if (!token) {
    throw new Error('Belum terhubung ke Google Sheets. Masukkan PIN admin di Pengaturan → Koneksi Google Sheets, tekan "Hubungkan", lalu coba lagi.')
  }
  let res
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'upload', token, namaFile, mimeType, dataBase64: base64 }),
    })
  } catch (e) {
    throw new Error('Tidak bisa terhubung ke URL tersebut: ' + e.message)
  }
  const data = await res.json().catch(() => null)
  if (!res.ok || !data || data.ok !== true || !data.url) {
    if (isGasAuthError(data, res)) throw new Error(gasAuthErrorMessage())
    throw new Error(data?.error || ('Server merespons HTTP ' + res.status + '.'))
  }
  return data.url
}

// Uji koneksi baca ke Web App GAS. Mengembalikan true bila merespons {ok:true}.
export async function testGasConnection(url) {
  if (!url) throw new Error('URL Web App Google Apps Script belum diisi.')
  let res
  try {
    res = await fetch(url + '?action=ping')
  } catch (e) {
    throw new Error('Tidak bisa terhubung ke URL tersebut: ' + e.message)
  }
  if (!res.ok) throw new Error('Server merespons HTTP ' + res.status + '. Periksa URL Web App-nya.')
  const data = await res.json().catch(() => null)
  if (!data || data.ok !== true) throw new Error('URL merespons, tapi bukan Web App Toko Kita (cek ?action=ping).')
  return true
}

// Sinkron dua arah: tarik semua sheet -> gabung ke DB utama -> dorong hasil
// gabungan kembali ke Sheets. Mengembalikan { db, status }.
// - db: objek DB utama sesudah digabung (sudah tersimpan via saveDB).
// - status: { lastSyncAt, pulled, pushed, error } — juga tersimpan dan bisa
//   dibaca lewat getSyncStatus(). Bila gagal total (mis. URL mati), throw Error
//   dan status error ikut tercatat.
export async function syncGas(url) {
  // Mode backend eksklusif (2026-12-10): sinkron Sheets hanya untuk backend
  // Lokal. Bila backend Supabase/MySQL aktif, tolak sebelum menyentuh data
  // apa pun — data Sheets tidak boleh masuk lalu terdorong ke Supabase/MySQL.
  const adapterAktif = getActiveAdapter()
  if (adapterAktif !== 'local') {
    throw new Error('Sinkron Google Sheets nonaktif karena backend ' + (ADAPTER_LABELS[adapterAktif] || adapterAktif) + ' aktif. Ganti Backend Data ke Lokal di Pengaturan untuk memakai Google Sheets/Drive.')
  }
  if (!url) throw new Error('URL Web App Google Apps Script belum diisi di Pengaturan.')
  const token = getGasToken()
  if (!token) {
    throw new Error('Belum terhubung ke Google Sheets. Masukkan PIN admin di Pengaturan → Koneksi Google Sheets, tekan "Hubungkan", lalu sinkron lagi. Data lokal tidak berubah.')
  }
  const db = loadDB()
  const status = { lastSyncAt: new Date().toISOString(), pulled: {}, pushed: {}, error: null }

  // 1. TARIK — baca semua sheet (WAJIB token admin sejak N1).
  //    Gagal di sini = throw SEBELUM saveDB — data lokal tidak pernah
  //    ditimpa oleh respons gagal / respons penolakan auth.
  let remote
  try {
    const res = await fetch(url + '?action=all&token=' + encodeURIComponent(token))
    remote = await res.json().catch(() => null)
    if (!res.ok || !remote || remote.ok === false) {
      if (isGasAuthError(remote, res)) throw new Error(gasAuthErrorMessage())
      throw new Error(remote?.error || ('Server merespons HTTP ' + res.status + '.'))
    }
  } catch (e) {
    status.error = 'Gagal menarik data dari Sheets: ' + e.message
    writeSyncStatus(status)
    throw new Error(status.error)
  }
  if (!remote || typeof remote !== 'object' || Array.isArray(remote)) {
    status.error = 'Data dari Sheets bukan format yang dikenal (harapkan ?action=all mengembalikan objek per sheet).'
    writeSyncStatus(status)
    throw new Error(status.error)
  }
  for (const [sheet, dbKey] of Object.entries(SHEET_TO_DB)) {
    const rows = Array.isArray(remote[sheet]) ? remote[sheet].map(r => normalizeRow(sheet, r)) : []
    status.pulled[sheet] = rows.length
    // KEAMANAN (diperbaiki 2026-11-28): baris 'pegawai' dari Sheets TIDAK
    // BOLEH menimpa kredensial login. Sebelumnya mergeById memakai baris
    // remote apa adanya — editor sheet (yang bukan admin aplikasi, sheet
    // bisa dibagikan / tautan "Anyone") bisa menulis pin (plaintext,
    // diterima verifyPin) untuk karyawan mana pun, atau menambah karyawan
    // baru dengan PIN yang ia ketahui, lalu login sebagai karyawan itu. Aturannya:
    //   - karyawan yang sudah ada lokal: pin & credId SELALU dipertahankan
    //     dari lokal, apa pun isi Sheets;
    //   - karyawan baru dari Sheets: pin & credId DIBUANG — akun itu tidak
    //     bisa login sampai admin mengatur PIN lewat menu Karyawan.
    // Perubahan PIN tetap mengalir satu arah: lokal -> Sheets (push di
    // bawah mengirim hasil gabungan), tidak pernah Sheets -> lokal.
    if (sheet === 'pegawai') {
      // Karyawan yang sudah dihapus (penanda deletedEmployees) tidak
      // boleh hidup lagi dari baris lama di Sheets; hasil gabungan yang
      // didorong balik sesudah ini ikut membersihkan sheet-nya.
      const terhapus = new Set((db.deletedEmployees || []).filter(e => e?.id != null).map(e => String(e.id)))
      if (terhapus.size) {
        db[dbKey] = (db[dbKey] || []).filter(e => !terhapus.has(String(e?.id)))
        for (let i = rows.length - 1; i >= 0; i--) if (terhapus.has(String(rows[i]?.id))) rows.splice(i, 1)
      }
      const lokal = new Map((db[dbKey] || []).filter(e => e?.id != null).map(e => [String(e.id), e]))
      for (const r of rows) {
        const lama = lokal.get(String(r?.id))
        if (lama) { r.pin = lama.pin; r.credId = lama.credId }
        else { delete r.pin; delete r.credId }
      }
    }
    db[dbKey] = mergeById(db[dbKey] || [], rows)
  }
  saveDB(db)

  // 2. DORONG — kirim hasil gabungan tiap tabel (ganti isi sheet).
  //    Token admin dikirim di tiap POST (N1). Penolakan auth LANGSUNG
  //    menghentikan loop (Bug 6, 2026-11-29): gasAuthErrorMessage()
  //    sudah menghapus token, jadi melanjutkan ke tabel berikut hanya
  //    mengulang error auth yang sama dengan token mati (10 tabel =
  //    10 error identik). Kegagalan non-auth tetap lanjut ke tabel
  //    berikut; data lokal sudah tersimpan & tercatat.
  let pushAuthFailed = false
  for (const [sheet, dbKey] of Object.entries(SHEET_TO_DB)) {
    const rows = db[dbKey] || []
    // FOTO PRODUK: data URL (p.photo, ~200 KB) TIDAK PERNAH didorong ke
    // Sheets — satu sel Sheets maks 50.000 karakter. Yang didorong hanya
    // p.photoUrl (URL Drive, teks pendek). Baris disalin dulu supaya DB
    // lokal (yang tetap menyimpan data URL sebagai fallback) tidak berubah.
    // PIN KARYAWAN (TK1-D1-F5, 2026-12-03): hash PIN (pin) & credId karyawan
    // TIDAK PERNAH didorong ke Sheet bersama — Sheet bisa dibagikan dan
    // hash PIN 4 digit mudah ditebak ulang (brute force) walau salt tidak
    // ikut terkirim. Karyawan yang ditarik dari Sheets memang sudah tanpa
    // PIN sejak perbaikan 2026-11-28 (tidak bisa login sampai admin
    // mengatur PIN lewat menu Karyawan); push ini menutup arah sebaliknya.
    const pushRows = sheet === 'produk'
      ? rows.map(r => { const c = { ...r }; delete c.photo; return c })
      : sheet === 'pegawai'
        ? rows.map(r => { const c = { ...r }; delete c.pin; delete c.credId; return c })
        : rows
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'replace', table: sheet, rows: pushRows, token }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data || data.ok !== true) {
        if (isGasAuthError(data, res)) { pushAuthFailed = true; throw new Error(gasAuthErrorMessage()) }
        throw new Error(data?.error || ('HTTP ' + res.status))
      }
      status.pushed[sheet] = rows.length
    } catch (e) {
      const msg = `Gagal mendorong tabel "${sheet}": ${e.message}`
      status.error = status.error ? status.error + ' | ' + msg : msg
      status.pushed[sheet] = 0
      // Auth error: token sudah dihapus — berhenti, jangan lanjut ke
      // tabel berikut dengan token mati. Error lain: lanjut ke tabel
      // berikutnya; data lokal sudah tersimpan & tercatat.
      if (pushAuthFailed) break
    }
  }
  writeSyncStatus(status)
  if (status.error) throw new Error(status.error)
  return { db, status }
}
