// Toko Kita — Server API tipis untuk backend MySQL/MariaDB sendiri.
//
// KUNCI HANYA DI SERVER (2026-12-20): password MySQL dan rahasia
// penandatangan sesi (SESSION_SECRET, atau API_KEY lama sebagai nama
// cadangan) hanya ada di env server ini — TIDAK PERNAH dikirim ke atau
// diminta dari browser. Browser login dengan username + PIN yang
// diverifikasi server terhadap hash PIN di database, lalu memegang
// token sesi HMAC 12 jam. Pemindai situs tidak menemukan kunci apa pun.
//
//   GET  /api/health  -> publik {ok:true} saja; dengan token sah ->
//                        {ok:true, db:'ok'|'error'}
//   GET  /api/db      -> tanpa token: subset etalase publik saja;
//                        token admin: data utuh; token karyawan: data
//                        tanpa hash PIN orang lain (TKS-C1-F1);
//                        token pelanggan: data portal miliknya
//   POST /api/login   {username, pin} -> data (karyawan teredaksi)
//                        + token 12 jam
//                        (404 bila database masih kosong)
//   POST /api/db      {db} + Bearer token -> dorong data. Token
//                        karyawan tidak boleh mengubah settings/
//                        employees. SATU pengecualian: seed pertama
//                        tanpa token HANYA saat baris kv belum ada/
//                        kosong dan data membawa hash PIN admin —
//                        sesudah terisi, terkunci token. Lakukan seed
//                        segera sesudah server jalan, sebelum URL API
//                        dibagikan ke siapa pun.
//   POST /api/refresh + token -> token baru 12 jam (token terikat
//                        versi kredensial: karyawan dihapus/PIN diganti
//                        = token mati; batas absolut sesi 7 hari)
//   POST /api/test    + token -> uji baca database
//   POST /api/download-arsip + token -> CSV arsip dibaca server dari
//                        database MySQL segar (bukan cache klien);
//                        POST /api/download-arsip-info -> katalog +
//                        hitungan berscope. Non-admin termasuk Manajer
//                        hanya milik sendiri + opname cabang sendiri;
//                        pelanggan 403, tanpa token 401.
//   POST /api/portal  {action:'portal-login'|'portal-data'|
//                      'portal-profile'|'portal-confirm'|'refresh'}
//                        portal pelanggan, sama seperti api/cloud.js
//
// Env: MYSQL_HOST/PORT/USER/PASSWORD/DATABASE, SESSION_SECRET (atau
// API_KEY lama) WAJIB, ALLOWED_ORIGIN, HOST, PORT, TRUST_PROXY (hanya
// =1 bila di belakang reverse proxy tepercaya yang menimpa/menambah
// x-forwarded-for dan port server tidak terekspos langsung).
// Lihat README.md.
//
// Logika subset publik/portal/guard karyawan adalah cerminan
// api/_cloud-core.js (server ini berdiri sendiri tanpa folder api/,
// jadi tidak bisa mengimpornya — ubah keduanya bersamaan).

import http from 'node:http'
import crypto from 'node:crypto'
import { pathToFileURL } from 'node:url'
import mysql from 'mysql2/promise'

const DB_KEY = 'toko_kita_db_v1'
const MAX_BODY_BYTES = 10 * 1024 * 1024
const TOKEN_MS = 12 * 60 * 60 * 1000
const SESI_MAKS_MS = 7 * 24 * 60 * 60 * 1000 // batas absolut sejak login awal

const {
  MYSQL_HOST = '127.0.0.1',
  MYSQL_PORT = '3306',
  MYSQL_USER,
  MYSQL_PASSWORD,
  MYSQL_DATABASE,
  SESSION_SECRET,
  API_KEY,
  ALLOWED_ORIGIN = '',
  TRUST_PROXY = '',
  HOST = '127.0.0.1',
  PORT = '3001',
} = process.env

// Rahasia penandatangan token sesi. Nama lama API_KEY tetap diterima
// sebagai env server saja — nilainya tidak lagi dipakai browser.
export function rahasiaSesi() {
  return String(SESSION_SECRET || API_KEY || '')
}
const ALLOWED_ORIGINS = ALLOWED_ORIGIN.split(',').map(x => x.trim()).filter(Boolean)

// --- PIN + token (cerminan api/_cloud-core.js) ---
export const hashPin = (pin, salt) =>
  'sha256:' + crypto.createHash('sha256').update(`${salt}:${String(pin).trim()}`).digest('hex')
export function pinCocok(stored, pin, salt) {
  if (!stored) return false
  const kandidat = String(stored).startsWith('sha256:') ? hashPin(pin, salt || '') : String(pin).trim()
  const a = Buffer.from(kandidat), b = Buffer.from(String(stored))
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}
// Versi kredensial pemilik token (TKS-C1-F2): HMAC dari hash PIN
// tersimpan. PIN diganti / karyawan dihapus -> token lama mati di
// semua aksi, termasuk refresh. undefined = pemilik tidak ada.
export function kredensialPemilik(db, peran, id) {
  if (!db) return undefined
  if (peran === 'admin') return String(db.settings?.adminPinHash || db.settings?.adminPin || '') + '|' + String(db.settings?.adminUsername || 'admin').toLowerCase() + '|' + (db.settings?.adminMustChangePin ? 'wajib-ganti' : '') + '|' + (Array.isArray(db.settings?.adminSidikJariCreds) ? db.settings.adminSidikJariCreds.map(c => c?.id).join(',') : '')
  if (peran === 'pelanggan') {
    const cust = (db.customers || []).find(c => String(c.id) === String(id))
    return cust ? String(cust.portalPinHash || '') : undefined
  }
  if ((db.deletedEmployees || []).some(e => String(e?.id) === String(id))) return undefined
  const emp = (db.employees || []).find(e => String(e.id) === String(id))
  return emp ? String(emp.pin || '') + '|' + String(emp.username || '').toLowerCase() + '|' + normalizeRoleServer(emp.role) + '|' + String(emp.branchId || '') + '|' + (emp.active === false ? 'nonaktif' : '') + (emp.mustChangePin ? 'wajib-ganti' : '') + '|' + (Array.isArray(emp.sidikJariCreds) ? emp.sidikJariCreds.map(c => c?.id).join(',') : '') : undefined
}
const versiKredensial = (rahasia, nilai) =>
  crypto.createHmac('sha256', rahasia).update('cv:' + String(nilai ?? '')).digest('base64url').slice(0, 22)
export function buatToken(peran, id, rahasia = rahasiaSesi(), db = null, iat = Date.now()) {
  const exp = Math.min(Date.now() + TOKEN_MS, iat + SESI_MAKS_MS)
  const cv = versiKredensial(rahasia, kredensialPemilik(db, peran, id) ?? '')
  const payload = Buffer.from(JSON.stringify({ peran, id, exp, iat, cv })).toString('base64url')
  const sig = crypto.createHmac('sha256', rahasia).update(payload).digest('base64url')
  return `${payload}.${sig}`
}
export function tokenSahUntukDb(isi, db, rahasia = rahasiaSesi()) {
  if (!isi || !db || !rahasia) return false
  const kred = kredensialPemilik(db, isi.peran, isi.id)
  if (kred === undefined) return false
  const a = Buffer.from(String(isi.cv || '')), b = Buffer.from(versiKredensial(rahasia, kred))
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}
export function isiToken(req, rahasia = rahasiaSesi()) {
  const mentah = typeof req === 'string' ? req : String(req?.headers?.authorization || '')
  const t = mentah.replace(/^Bearer\s+/i, '')
  const [payload, sig] = t.split('.')
  if (!payload || !sig || !rahasia) return null
  const harap = crypto.createHmac('sha256', rahasia).update(payload).digest('base64url')
  const a = Buffer.from(sig), b = Buffer.from(harap)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  try {
    const isi = JSON.parse(Buffer.from(payload, 'base64url').toString())
    // Token format lama (tanpa iat/cv) tidak diterima: itulah token
    // yang tidak bisa dicabut. Pemiliknya login ulang sekali.
    if (!(isi.exp > Date.now()) || !isi.iat || !isi.cv) return null
    if (Date.now() - isi.iat > SESI_MAKS_MS) return null
    return isi
  } catch { return null }
}

// --- Subset etalase publik + data portal (daftar putih eksplisit) ---
export function subsetPublik(db) {
  if (!db) return null
  db = pruneRetensiDb(db).db
  const produk = (Array.isArray(db.products) ? db.products : []).map(p => {
    const c = { ...p }
    delete c.buyPrice; delete c.cost; delete c.hargaBeli; delete c.modalPerPorsi
    if (Array.isArray(c.variants)) c.variants = c.variants.map(v => { const x = { ...v }; delete x.buyPrice; delete x.cost; delete x.modalPerPorsi; return x })
    return c
  })
  const s = db.settings || {}
  const settings = {}
  for (const k of ['shopName', 'logo', 'businessMode', 'ppnOn', 'ppnRate', 'activeBranchId']) if (s[k] !== undefined) settings[k] = s[k]
  const branches = (Array.isArray(db.branches) ? db.branches : []).map(b => ({ id: b.id, name: b.name }))
  const txs = (Array.isArray(db.txs) ? db.txs : []).map(t => ({
    items: (Array.isArray(t.items) ? t.items : []).map(i => ({ id: i.id, qty: i.qty })),
  }))
  const out = { products: produk, settings, branches, tables: Array.isArray(db.tables) ? db.tables : [], txs }
  if (db.tk_website_settings && typeof db.tk_website_settings === 'object') out.tk_website_settings = db.tk_website_settings
  return out
}
const digitHp = v => { let d = String(v || '').replace(/\D/g, ''); if (d.startsWith('62')) d = '0' + d.slice(2); return d }
export function dataPortal(db, cust) {
  db = pruneRetensiDb(db).db
  const milik = list => (Array.isArray(list) ? list : []).filter(r => r && r.customerId === cust.id)
  const poin = (Array.isArray(db.tk_loyalty) ? db.tk_loyalty : []).find(l => l && l.customerId === cust.id)
  return {
    customer: { id: cust.id, name: cust.name || '', phone: cust.phone || '', address: cust.address || '', note: cust.note || '' },
    shopName: db.settings?.shopName || 'Toko Kita',
    logo: db.settings?.logo || '',
    quotations: milik(db.tk_quotations),
    orders: milik(db.tk_sales_orders),
    deliveries: milik(db.tk_deliveries),
    invoices: milik(db.invoices),
    txs: milik(db.txs).filter(t => (t.loyaltyEarned || 0) > 0 || (t.loyaltyPointsUsed || 0) > 0)
      .map(t => ({ id: t.id, date: t.date, loyaltyEarned: t.loyaltyEarned || 0, loyaltyPointsUsed: t.loyaltyPointsUsed || 0 })),
    points: poin?.points || 0,
  }
}
// Guard dorong karyawan: settings/employees/deletedEmployees tidak
// boleh berubah, kecuali PIN barisnya sendiri. true = boleh.
// Perbandingan JSON kanonik (urutan kunci diabaikan): db yang
// round-trip lewat klien + pemulihan kredensial mengubah urutan
// kunci, isinya sama harus tetap dianggap sama oleh guard.
export function samaKanonik(a, b) {
  const norm = v => {
    if (Array.isArray(v)) return v.map(norm)
    if (v && typeof v === 'object')
      return Object.fromEntries(Object.keys(v).sort().map(k => [k, norm(v[k])]))
    return v ?? null
  }
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b))
}
export function dorongKaryawanSah(dbBaru, dbLama, idKaryawan) {
  // Kompatibilitas: guard umum baru (profil aman sendiri boleh).
  // Role terbatas tidak memakai fungsi ini — push-nya direkonstruksi
  // rekonstruksiPushTerbatasServer di handler.
  return dorongPegawaiUmumSahServer(dbBaru, dbLama, idKaryawan)
}

// --- Redaksi kredensial untuk karyawan (TKS-C1-F1, cerminan
// api/_cloud-core.js) --- Karyawan menerima db operasional TANPA
// hash PIN admin, hash PIN karyawan lain, dan hash PIN portal
// pelanggan. pinSalt + hash PIN sendiri dipertahankan (salt bukan
// rahasia; PIN sendiri perlu verifikasi lokal/ganti PIN).
export const KUNCI_KUPON = ['tk_coupons', 'tk_gift_cards', 'tk_deleted_coupons', 'tk_deleted_gift_cards']

// --- Absensi cloud: terakhir per karyawan, tanpa foto (2026-12-28) ---
// Riwayat lengkap + foto hanya lokal di perangkat asal. db.attendance
// di cloud hanya rekaman terakhir tiap karyawan tanpa photoIn/photoOut,
// jadi perangkat lain hanya melihat absensi terakhir dan tidak pernah
// menerima foto. Karyawan hanya menerima rekaman terakhirnya sendiri;
// push karyawan digabung dengan yang tersimpan supaya absensi karyawan
// lain tidak terhapus salinan teredaksi dan tidak bisa dipalsukan.
// Merge per id: updatedAt terbaru menang, lalu dipangkas terakhir per
// karyawan tanpa foto; penanda deletedAttendance dihormati. (Cerminan
// di api/_cloud-core.js — ubah bersamaan.)
const idPemilikAbsensi = a => a?.employeeId ?? a?.empId

// Retensi absensi 3 bulan kalender termasuk bulan berjalan, zona
// Asia/Jakarta (2027-01-02, koreksi paduka; cerminan src/lib/
// absensiData.js — ubah bersamaan). Rekaman terakhir cloud + rekap
// bulanan bulan kedaluwarsa dibuang di setiap push/pull/simpan, jadi
// klien lama tidak bisa menghidupkan data kedaluwarsa. Bulan berjalan
// dan rekaman bertanggal masa depan tidak terhapus. Modul lain (izin/
// cuti, kontrak, gaji, slip, audit log) tidak disentuh.
const BULAN_SAH_SERVER = /^\d{4}-(0[1-9]|1[0-2])$/
export function bulanJakartaServer(sekarang = Date.now()) {
  const d = sekarang instanceof Date ? sekarang : new Date(sekarang)
  if (isNaN(d)) return null
  const bagian = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit' }).formatToParts(d)
  const tahun = bagian.find(p => p.type === 'year')?.value
  const bulan = bagian.find(p => p.type === 'month')?.value
  return tahun && bulan ? `${tahun}-${bulan}` : null
}
function tambahBulanServer(bulan, n) {
  const total = Number(bulan.slice(0, 4)) * 12 + (Number(bulan.slice(5, 7)) - 1) + n
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}
export function bulanTertuaRetensiServer(sekarang = Date.now()) {
  const kini = bulanJakartaServer(sekarang)
  return kini ? tambahBulanServer(kini, -2) : null
}
export function bulanKedaluwarsaServer(bulan, sekarang = Date.now()) {
  const tertua = bulanTertuaRetensiServer(sekarang)
  return !!(tertua && BULAN_SAH_SERVER.test(String(bulan || '')) && String(bulan) < tertua)
}
export function bulanRekamanServer(a) {
  const dariDate = String(a?.date || '').slice(0, 7)
  if (BULAN_SAH_SERVER.test(dariDate)) return dariDate
  const masuk = a?.checkIn ?? a?.in
  return masuk ? bulanJakartaServer(masuk) : null
}
export function rekamanKedaluwarsaServer(a, sekarang = Date.now()) {
  return bulanKedaluwarsaServer(bulanRekamanServer(a), sekarang)
}
// Penanda lama hanya boleh dibuang bila BULAN REKAMANNYA sendiri
// sudah kedaluwarsa DAN penandanya sudah cukup tua (dibuat sebelum
// bulan tertua retensi). Tanggal pembuatan saja tidak cukup: izin
// bertanggal masa depan (izin Apr ditolak Jan) penandanya dibuat Jan
// tetapi rekamannya Apr — membuangnya di Apr menghidupkan salinan
// Apr karena bulannya belum kedaluwarsa. Penanda tanpa bulan rekaman
// sah dipertahankan fail-safe (bulannya tidak terbukti kedaluwarsa).
// Cerminan bersihkanPenandaAbsensi di src/lib/absensiData.js.
// Daftar putih penanda (S2, audit retensi 2027-01-02): penanda hanya
// {id, employeeId, at, alasan:'retensi', bulan}. Field sisipan apa pun
// (photoIn/pin/token/faceDescriptor/dataURL besar) dibuang di sini,
// jadi jalur tombstone tidak bisa menyelundupkan foto/rahasia ke
// cloud dan tidak jadi saluran simpan-broadcast data sembarang.
const idSkalarServer = v => ((typeof v === 'string' || typeof v === 'number') && String(v).length <= 200) ? v : null
export function penandaBersihServer(e) {
  if (!e || typeof e !== 'object' || idSkalarServer(e.id) == null) return null
  const out = { id: e.id }
  if (idSkalarServer(e.employeeId) != null) out.employeeId = e.employeeId
  if (e.at && Number.isFinite(Date.parse(e.at))) out.at = String(e.at).slice(0, 40)
  if (e.alasan === 'retensi') out.alasan = 'retensi'
  if (BULAN_SAH_SERVER.test(String(e.bulan || ''))) out.bulan = String(e.bulan)
  return out
}
export function bersihkanPenandaServer(penanda, sekarang = Date.now()) {
  const tertua = bulanTertuaRetensiServer(sekarang)
  return (penanda || []).map(penandaBersihServer).filter(e => {
    if (!e) return false
    if (!tertua) return true
    const bulan = e.bulan || null
    if (!bulan || bulan >= tertua) return true
    const bulanAt = e.at ? bulanJakartaServer(e.at) : null
    return !bulanAt || bulanAt >= tertua
  })
}
function penandaRetensiServer(records, sekarang = Date.now()) {
  const at = new Date(sekarang instanceof Date ? sekarang.getTime() : sekarang).toISOString()
  // Id yang sama hanya diwakili rekaman pertama: salinan kedaluwarsa
  // ber-id sama milik orang lain tidak boleh menandai rekaman sah
  // pemilik pertama (S1 varian tombstone retensi).
  const terlihat = new Set()
  const out = []
  for (const a of records || []) {
    if (a?.id == null || terlihat.has(String(a.id))) continue
    terlihat.add(String(a.id))
    if (rekamanKedaluwarsaServer(a, sekarang))
      out.push({ id: a.id, employeeId: idPemilikAbsensi(a), at, alasan: 'retensi', bulan: bulanRekamanServer(a) })
  }
  return out
}
// Daftar putih rekaman absensi bentuk cloud (S2): hanya field kanonis
// AbsensiPanel, tanpa photoIn/photoOut dan tanpa field sisipan
// (pin/token/faceDescriptor/credId/sidikJariCreds/dll). Tipe + panjang
// string dibatasi supaya field teks tidak jadi blob selundupan.
export function rekamanAbsensiCloudServer(r) {
  if (!r || typeof r !== 'object' || idSkalarServer(r.id) == null) return null
  const out = { id: r.id }
  const pemilik = idPemilikAbsensi(r)
  if (idSkalarServer(pemilik) != null) out.employeeId = pemilik
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(r.date || ''))) out.date = String(r.date)
  const salinWaktu = (k, sumber, nolBoleh) => {
    if (sumber === null && nolBoleh) { out[k] = null; return }
    if (typeof sumber === 'string' && Number.isFinite(Date.parse(sumber))) out[k] = sumber.slice(0, 40)
  }
  salinWaktu('checkIn', r.checkIn ?? r.in, true)
  salinWaktu('checkOut', r.checkOut ?? r.out, true)
  salinWaktu('checkoutFailedAt', r.checkoutFailedAt, true)
  salinWaktu('updatedAt', r.updatedAt, false)
  const salinTeks = (k, maks) => { if (typeof r[k] === 'string') out[k] = r[k].slice(0, maks) }
  salinTeks('status', 64); salinTeks('note', 1000); salinTeks('branchName', 200)
  salinTeks('method', 64); salinTeks('methodOut', 64)
  const salinAngka = k => {
    if (r[k] === null) out[k] = null
    else if (typeof r[k] === 'number' && Number.isFinite(r[k])) out[k] = r[k]
  }
  for (const k of ['lateMinutes', 'latIn', 'lngIn', 'distIn', 'latOut', 'lngOut', 'distOut',
                   'faceDistance', 'faceDistanceOut']) salinAngka(k)
  if (r.branchId === null || idSkalarServer(r.branchId) != null) out.branchId = r.branchId
  const salinBool = k => { if (typeof r[k] === 'boolean' || r[k] === null) out[k] = r[k] }
  for (const k of ['faceMatch', 'faceMatchOut', 'needsReview', 'fotoDibuang']) salinBool(k)
  return out
}

// Bentuk cloud absensi (koreksi paduka 2026-12-28): hanya rekaman
// TERAKHIR tiap karyawan dan TANPA foto. Riwayat lengkap + foto hanya
// lokal di perangkat asal; server memangkas data lama yang terlanjur
// tersimpan dan menolak mengembalikan riwayat/foto dari klien lama.
export function absensiTerakhirServer(records, penandaTerhapus = [], sekarang = Date.now()) {
  // S1: penanda hanya menghapus rekaman yang pemiliknya SAMA dengan
  // employeeId penanda. Penanda ber-employeeId penyerang (atau tanpa
  // pemilik) yang menunjuk id rekaman korban diabaikan.
  const penandaById = new Map()
  for (const e of penandaTerhapus || []) {
    const bersih = penandaBersihServer(e)
    if (bersih && !penandaById.has(String(bersih.id))) penandaById.set(String(bersih.id), bersih)
  }
  const perKaryawan = new Map()
  const terlihatId = new Set()
  const kunci = a => [Date.parse(a?.checkIn || a?.in || a?.date) || 0, Date.parse(a?.updatedAt) || 0, Date.parse(a?.checkOut || a?.out) || 0]
  for (const r of records || []) {
    if (!r || r.id == null || terlihatId.has(String(r.id))) continue
    // Id sama hanya diwakili rekaman pertama (S3): salinan ber-id sama
    // milik orang lain tidak ikut tampil/mengganti pemilik.
    terlihatId.add(String(r.id))
    const penanda = penandaById.get(String(r.id))
    if (penanda && penanda.employeeId != null
        && String(penanda.employeeId) === String(idPemilikAbsensi(r))) continue
    if (rekamanKedaluwarsaServer(r, sekarang)) continue
    const id = String(idPemilikAbsensi(r) ?? '')
    const ada = perKaryawan.get(id)
    if (!ada) { perKaryawan.set(id, r); continue }
    const ka = kunci(ada), kr = kunci(r)
    if (kr[0] > ka[0] || (kr[0] === ka[0] && (kr[1] > ka[1] || (kr[1] === ka[1] && kr[2] >= ka[2]))))
      perKaryawan.set(id, r)
  }
  return [...perKaryawan.values()].map(rekamanAbsensiCloudServer).filter(Boolean)
}

// Rekap bulanan absensi angka saja (2026-12-28, "Gas rekap bulanan"):
// db.attendanceRekap hanya baris {id, employeeId, bulan, hadir, telat,
// izin, lemburJam, jumlah, updatedAt} — tanpa foto, tanpa tanggal
// harian, tanpa riwayat. Server memangkas field lain + membatasi
// angka, karyawan hanya menerima/mendorong rekapnya sendiri, gabung
// per karyawan-bulan angka terbesar menang. (Cerminan di file server
// satunya — ubah bersamaan.)
export function bersihkanRekapServer(rows, sekarang = Date.now()) {
  const angka = (v, maks) => {
    const n = Number(v)
    return Number.isFinite(n) ? Math.min(maks, Math.max(0, n)) : 0
  }
  const byId = new Map()
  for (const r of rows || []) {
    if (!r || typeof r !== 'object' || r.employeeId == null) continue
    const bulan = String(r.bulan || '')
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(bulan) || bulanKedaluwarsaServer(bulan, sekarang)) continue
    const b = {
      id: `${r.employeeId}:${bulan}`, employeeId: r.employeeId, bulan,
      hadir: Math.round(angka(r.hadir, 31)), telat: Math.round(angka(r.telat, 31)),
      izin: Math.round(angka(r.izin, 31)),
      lemburJam: Math.round(angka(r.lemburJam, 744) * 2) / 2,
      jumlah: Math.round(angka(r.jumlah, 93)),
      updatedAt: r.updatedAt && Number.isFinite(Date.parse(r.updatedAt)) ? String(r.updatedAt) : null,
    }
    byId.set(b.id, b)
  }
  return [...byId.values()]
}
export function gabungRekapServer(lama, baru, idSendiri) {
  const byId = new Map()
  const masukkan = (r, dariPush) => {
    if (dariPush && idSendiri != null && String(r.employeeId) !== String(idSendiri)) return
    const ada = byId.get(r.id)
    if (!ada) { byId.set(r.id, r); return }
    byId.set(r.id, {
      ...ada,
      hadir: Math.max(ada.hadir, r.hadir), telat: Math.max(ada.telat, r.telat),
      izin: Math.max(ada.izin, r.izin), lemburJam: Math.max(ada.lemburJam, r.lemburJam),
      jumlah: Math.max(ada.jumlah, r.jumlah),
      updatedAt: (Date.parse(r.updatedAt) || 0) > (Date.parse(ada.updatedAt) || 0) ? r.updatedAt : ada.updatedAt,
    })
  }
  for (const r of bersihkanRekapServer(lama)) masukkan(r, false)
  for (const r of bersihkanRekapServer(baru)) masukkan(r, true)
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id))
}
// --- Retensi 3 bulan SEMUA data riwayat/transaksi (2027-01-02,
// pilihan A paduka; cerminan src/lib/retensiData.js — ubah
// bersamaan). Dokumen tertutup kedaluwarsa dihapus + saldonya
// dilipat (jurnal -> saldo awal, biaya produk + cuti ->
// tk_retensi_saldo); dokumen terbuka dan master tidak pernah
// terhapus karena tua. Tombstone generik tk_retensi_penanda
// anti-bangkit. Diterapkan di dbAbsensiCloudSaja (pull admin +
// langkah terakhir sebelum setiap simpan, semua peran),
// dbUntukPegawai (pull karyawan), subsetPublik/dataPortal, dan
// pulihkanKredensial (penanda/saldo tidak bisa dihapus push
// karyawan). Pull tidak menulis ulang blob: respons terprune,
// blob bersih fisik pada simpan berikutnya.
export const RETENSI_BULAN = 3
const BULAN_SAH_RETENSI = /^\d{4}-(0[1-9]|1[0-2])$/
const NAMA_BULAN_RETENSI = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

export function bulanJakartaRetensi(sekarang = Date.now()) {
  const d = sekarang instanceof Date ? sekarang : new Date(sekarang)
  if (isNaN(d)) return null
  const bagian = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit' }).formatToParts(d)
  const tahun = bagian.find(p => p.type === 'year')?.value
  const bulan = bagian.find(p => p.type === 'month')?.value
  return tahun && bulan ? `${tahun}-${bulan}` : null
}
export function tanggalJakartaRetensi(sekarang = Date.now()) {
  const d = sekarang instanceof Date ? sekarang : new Date(sekarang)
  if (isNaN(d)) return null
  const bagian = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d)
  const ambil = t => bagian.find(p => p.type === t)?.value
  const [tahun, bulan, hari] = [ambil('year'), ambil('month'), ambil('day')]
  return tahun && bulan && hari ? `${tahun}-${bulan}-${hari}` : null
}
export function tambahBulanRetensi(bulan, n) {
  if (!BULAN_SAH_RETENSI.test(String(bulan || ''))) return null
  const total = Number(bulan.slice(0, 4)) * 12 + (Number(bulan.slice(5, 7)) - 1) + n
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}
export function bulanTertuaRetensiData(sekarang = Date.now()) {
  const kini = bulanJakartaRetensi(sekarang)
  return kini ? tambahBulanRetensi(kini, -(RETENSI_BULAN - 1)) : null
}
export function daftarBulanRetensiData(sekarang = Date.now()) {
  const tertua = bulanTertuaRetensiData(sekarang)
  if (!tertua) return []
  return Array.from({ length: RETENSI_BULAN }, (_, i) => tambahBulanRetensi(tertua, i))
}
export function namaBulanRetensi(bulan) {
  if (!BULAN_SAH_RETENSI.test(String(bulan || ''))) return String(bulan || '')
  return `${NAMA_BULAN_RETENSI[Number(bulan.slice(5, 7)) - 1]} ${bulan.slice(0, 4)}`
}
export function jadwalHapusRetensi(sekarang = Date.now()) {
  const kini = bulanJakartaRetensi(sekarang)
  if (!kini) return null
  return { tanggal: `${tambahBulanRetensi(kini, 1)}-01`, bulanTerhapus: bulanTertuaRetensiData(sekarang) }
}
// Bulan satu nilai tanggal dokumen: potongan 'YYYY-MM' apa adanya
// untuk string bertanggal (konsisten rekap absensi); nilai lain yang
// bisa diparse diturunkan menurut Asia/Jakarta. Null = tidak sah.
export function bulanNilaiRetensi(v) {
  if (v == null || v === '') return null
  const s = String(v)
  const potong = s.slice(0, 7)
  if (BULAN_SAH_RETENSI.test(potong) && /^\d{4}-\d{2}(-\d{2})?([T ]|$)/.test(s)) return potong
  return bulanJakartaRetensi(v)
}
export function bulanKedaluwarsaRetensi(bulan, sekarang = Date.now()) {
  const tertua = bulanTertuaRetensiData(sekarang)
  return !!(tertua && BULAN_SAH_RETENSI.test(String(bulan || '')) && String(bulan) < tertua)
}

const klonRetensi = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))
const daftarRetensi = (db, k) => (Array.isArray(db?.[k]) ? db[k] : [])
const statusRetensi = r => String(r?.status || '').trim().toLowerCase()
const angkaRetensi = v => { const n = Number(v); return Number.isFinite(n) ? n : 0 }

// Sisa tagih invoice / sisa hutang bill (dokumen terbuka selamat).
export function sisaInvoiceRetensi(inv) {
  const dariPembayaran = (Array.isArray(inv?.payments) ? inv.payments : [])
    .reduce((s, p) => s + angkaRetensi(p?.amount), 0)
  const dibayar = Math.max(dariPembayaran, angkaRetensi(inv?.paidAmount))
  return Math.max(0, angkaRetensi(inv?.total) - dibayar)
}
export function sisaBillRetensi(bill) {
  const dibayar = (Array.isArray(bill?.payments) ? bill.payments : [])
    .reduce((s, p) => s + angkaRetensi(p?.amount), 0)
  return Math.max(0, angkaRetensi(bill?.total) - dibayar)
}

// --- Konteks relasi: dokumen terbuka yang menyelamatkan induknya ---
function konteksRetensi(db, sekarang) {
  const hariIni = tanggalJakartaRetensi(sekarang)
  const ctx = { hariIni, sekarang }
  ctx.piutangTerbukaTx = new Set(daftarRetensi(db, 'tk_pos_receivables')
    .filter(r => statusRetensi(r) !== 'lunas').map(r => String(r?.txId)))
  ctx.rentalAktifTx = new Set(daftarRetensi(db, 'rentals')
    .filter(r => statusRetensi(r) === 'active' || statusRetensi(r) === 'aktif')
    .flatMap(r => [r?.txId, r?.id]).filter(v => v != null).map(String))
  ctx.invoiceById = new Map(daftarRetensi(db, 'invoices').filter(r => r?.id != null).map(r => [String(r.id), r]))
  ctx.invoiceTerbuka = new Set([...ctx.invoiceById].filter(([, inv]) => sisaInvoiceRetensi(inv) > 0).map(([id]) => id))
  ctx.soById = new Map(daftarRetensi(db, 'tk_sales_orders').filter(r => r?.id != null).map(r => [String(r.id), r]))
  ctx.poById = new Map(daftarRetensi(db, 'purchases').filter(r => r?.id != null).map(r => [String(r.id), r]))
  ctx.billByPo = new Map()
  for (const b of daftarRetensi(db, 'tk_vendor_bills')) {
    if (b?.poId == null) continue
    const arr = ctx.billByPo.get(String(b.poId)) || []
    arr.push(b); ctx.billByPo.set(String(b.poId), arr)
  }
  ctx.deliveryTerbukaSo = new Set(daftarRetensi(db, 'tk_deliveries')
    .filter(r => ['siap', 'dikirim'].includes(statusRetensi(r)) && r?.salesOrderId != null)
    .map(r => String(r.salesOrderId)))
  ctx.leadDirujuk = new Set([
    ...daftarRetensi(db, 'tk_crm_opportunities')
      .filter(r => !['menang', 'kalah'].includes(statusRetensi(r) || String(r?.stage || '').toLowerCase()))
      .map(r => r?.leadId),
    ...daftarRetensi(db, 'tk_crm_activities').filter(r => r?.done !== true).map(r => r?.leadId),
  ].filter(v => v != null).map(String))
  ctx.proyekDirujuk = new Set(daftarRetensi(db, 'tk_timesheets')
    .filter(r => !bulanKedaluwarsaRetensi(bulanNilaiRetensi(r?.date), sekarang))
    .map(r => r?.projectId).filter(v => v != null).map(String))
  ctx.jobBerpelamar = new Set(((db?.tk_recruitment?.applicants) || [])
    .filter(r => !['diterima', 'ditolak'].includes(String(r?.stage || '').toLowerCase())
      || !bulanKedaluwarsaRetensi(bulanNilaiRetensi(r?.createdAt), sekarang))
    .map(r => r?.jobId).filter(v => v != null).map(String))
  ctx.bomDirujuk = new Set(daftarRetensi(db, 'tk_mos')
    .filter(r => !['selesai', 'dibatalkan'].includes(statusRetensi(r)))
    .map(r => r?.bomId).filter(v => v != null).map(String))
  ctx.moById = new Map(daftarRetensi(db, 'tk_mos').filter(r => r?.id != null).map(r => [String(r.id), r]))
  ctx.mutasiCocok = new Set(daftarRetensi(db, 'tk_bank_recon')
    .map(r => r?.statementId ?? r?.mutasiId).filter(v => v != null).map(String))
  ctx.mutasiTersimpan = new Set(daftarRetensi(db, 'tk_bank_statements')
    .filter(r => r?.id != null).map(r => String(r.id)))
  // Harga pemasok terbaru per pemasok+produk yang masih berlaku = master.
  ctx.hargaTerbaru = new Set()
  {
    const perKunci = new Map()
    for (const r of daftarRetensi(db, 'tk_supplier_prices')) {
      const kunci = `${r?.supplierId}|${r?.productId}`
      const ada = perKunci.get(kunci)
      if (!ada || String(r?.createdAt || '') > String(ada?.createdAt || '')) perKunci.set(kunci, r)
    }
    for (const r of perKunci.values())
      if (!r?.validUntil || String(r.validUntil).slice(0, 10) >= (hariIni || ''))
        if (r?.id != null) ctx.hargaTerbaru.add(String(r.id))
  }
  return ctx
}

// Aturan per koleksi: tanggal(row,ctx) = nilai penentu bulan;
// tertutup(row,ctx,db) = boleh diprune bila bulannya kedaluwarsa.
// Koleksi yang tidak terdaftar di sini = master, tidak pernah diprune.
const ATURAN_RETENSI = {
  txs: {
    tanggal: r => r?.date,
    tertutup: (r, ctx) => !ctx.piutangTerbukaTx.has(String(r?.id))
      && !ctx.rentalAktifTx.has(String(r?.id))
      && !(r?.rentalId != null && ctx.rentalAktifTx.has(String(r.rentalId)))
      && !(r?.tableId && !r?.kitchenDone && String(r?.date || '').slice(0, 10) === ctx.hariIni),
  },
  tk_pos_returns: { tanggal: r => r?.date, tertutup: () => true },
  tk_pos_sessions: {
    tanggal: r => r?.closedAt || r?.openedAt || r?.createdAt,
    tertutup: r => statusRetensi(r) === 'closed' || statusRetensi(r) === 'tutup',
  },
  tk_pos_receivables: {
    tanggal: r => r?.paidAt || r?.createdAt,
    tertutup: r => statusRetensi(r) === 'lunas',
  },
  tk_held_orders: { tanggal: r => r?.createdAt, tertutup: () => true },
  tk_online_orders: {
    tanggal: r => (statusRetensi(r) === 'selesai' ? (r?.completedAt || r?.createdAt) : r?.createdAt),
    tertutup: r => ['selesai', 'dibatalkan', 'batal'].includes(statusRetensi(r)),
  },
  tk_abandoned_carts: { tanggal: r => r?.createdAt, tertutup: () => true },
  rentals: {
    tanggal: r => r?.returnedAt || r?.rentedAt,
    tertutup: r => ['returned', 'kembali', 'selesai'].includes(statusRetensi(r)),
  },
  reservations: {
    tanggal: r => r?.receivedAt || r?.cancelledAt || r?.createdAt,
    tertutup: r => ['received', 'cancelled', 'canceled'].includes(statusRetensi(r)),
  },
  tk_coupons: {
    tanggal: r => r?.expiresAt || r?.createdAt,
    tertutup: (r, ctx) => r?.active === false
      || (r?.expiresAt && String(r.expiresAt).slice(0, 10) < (ctx.hariIni || ''))
      || (r?.usageLimit != null && angkaRetensi(r?.usedCount) >= angkaRetensi(r.usageLimit)),
  },
  tk_gift_cards: {
    tanggal: r => r?.createdAt,
    tertutup: r => r?.active === false || angkaRetensi(r?.balance) <= 0,
  },
  tk_sales: {
    tanggal: r => r?.date,
    tertutup: r => ['done', 'cancelled', 'canceled', 'selesai', 'dibatalkan'].includes(statusRetensi(r)),
  },
  tk_crm_leads: {
    tanggal: r => r?.createdAt,
    tertutup: (r, ctx) => ['menang', 'kalah'].includes(statusRetensi(r) || String(r?.stage || '').toLowerCase())
      && !ctx.leadDirujuk.has(String(r?.id)),
  },
  tk_crm_opportunities: {
    tanggal: r => r?.createdAt,
    tertutup: r => ['menang', 'kalah'].includes(statusRetensi(r) || String(r?.stage || '').toLowerCase()),
  },
  tk_crm_activities: {
    tanggal: r => r?.dueDate || r?.createdAt,
    tertutup: r => r?.done === true,
  },
  tk_quotations: {
    tanggal: r => r?.date,
    tertutup: (r, ctx) => statusRetensi(r) === 'converted'
      || (['draft', 'sent'].includes(statusRetensi(r)) && r?.validUntil
        && String(r.validUntil).slice(0, 10) < (ctx.hariIni || '')),
  },
  tk_sales_orders: {
    tanggal: r => r?.date,
    tertutup: (r, ctx) => {
      const s = statusRetensi(r)
      if (['done', 'cancelled', 'canceled'].includes(s)) return true
      if (s === 'invoiced') {
        const inv = r?.invoiceId != null ? ctx.invoiceById.get(String(r.invoiceId)) : null
        const invoiceLunas = inv ? sisaInvoiceRetensi(inv) <= 0 : false
        return invoiceLunas && !ctx.deliveryTerbukaSo.has(String(r?.id))
      }
      return false
    },
  },
  tk_deliveries: {
    tanggal: r => r?.date,
    tertutup: r => ['selesai', 'done'].includes(statusRetensi(r)),
  },
  invoices: {
    tanggal: r => r?.date || r?.at,
    tertutup: r => sisaInvoiceRetensi(r) <= 0,
  },
  tk_ar_followups: {
    tanggal: r => r?.date,
    tertutup: (r, ctx) => !(r?.invoiceId != null && ctx.invoiceTerbuka.has(String(r.invoiceId)))
      && !(r?.nextDate && String(r.nextDate).slice(0, 10) > (ctx.hariIni || '')),
  },
  purchases: {
    tanggal: r => r?.date,
    tertutup: (r, ctx) => {
      const s = statusRetensi(r)
      if (['selesai', 'dibatalkan', 'batal'].includes(s)) return true
      if (s === 'diterima penuh' || s === 'diterima') {
        const bills = ctx.billByPo.get(String(r?.id)) || []
        if (!bills.length) return false // belum ditagih vendor bill
        // Seluruh porsi diterima harus sudah ditagih + bill lunas.
        const ditagih = {}
        for (const b of bills) for (const l of b?.items || [])
          ditagih[l?.productId] = (ditagih[l?.productId] || 0) + angkaRetensi(l?.qty)
        const penuh = (r?.items || []).every(l =>
          (ditagih[l?.productId] || 0) >= angkaRetensi(l?.receivedQty ?? l?.qty))
        return penuh && bills.every(b => sisaBillRetensi(b) <= 0)
      }
      return false
    },
  },
  tk_rfqs: {
    tanggal: r => r?.date || r?.createdAt,
    tertutup: r => ['ditutup', 'closed'].includes(statusRetensi(r)),
  },
  tk_receipts: {
    tanggal: r => r?.date,
    tertutup: (r, ctx) => {
      const po = r?.poId != null ? ctx.poById.get(String(r.poId)) : null
      if (!po) return true
      return ATURAN_RETENSI.purchases.tertutup(po, ctx)
    },
  },
  tk_vendor_bills: {
    tanggal: r => r?.date,
    tertutup: r => sisaBillRetensi(r) <= 0,
  },
  tk_supplier_prices: {
    tanggal: r => r?.createdAt,
    tertutup: (r, ctx) => !ctx.hargaTerbaru.has(String(r?.id)),
  },
  tk_reorder_suggestions: { tanggal: r => r?.date || r?.createdAt, tertutup: () => true },
  expenses: { tanggal: r => r?.at || r?.date, tertutup: () => true },
  tk_bank_statements: {
    tanggal: r => r?.date,
    tertutup: (r, ctx) => ctx.mutasiCocok.has(String(r?.id)),
  },
  tk_bank_recon: {
    tanggal: r => r?.matchedAt || r?.date,
    tertutup: (r, ctx) => {
      const mid = r?.statementId ?? r?.mutasiId
      return mid == null || !ctx.mutasiTersimpan.has(String(mid))
        || ctx.mutasiCocok.has(String(mid))
    },
  },
  tk_stock_moves: { tanggal: r => r?.date, tertutup: () => true },
  opname: { tanggal: r => r?.date, tertutup: () => true },
  tk_lots: {
    tanggal: r => r?.expiryDate,
    tertutup: r => angkaRetensi(r?.qty) <= 0,
  },
  tk_boms: {
    tanggal: r => r?.updatedAt || r?.createdAt,
    tertutup: (r, ctx) => r?.active === false && !ctx.bomDirujuk.has(String(r?.id)),
  },
  tk_mos: {
    tanggal: r => r?.dateEnd || r?.finishedAt || r?.createdAt || r?.dateStart,
    tertutup: r => ['selesai', 'dibatalkan'].includes(statusRetensi(r)),
  },
  tk_work_orders: {
    tanggal: r => r?.finishedAt || r?.createdAt,
    tertutup: (r, ctx) => {
      if (!['selesai', 'dibatalkan'].includes(statusRetensi(r))) return false
      const mo = r?.moId != null ? ctx.moById.get(String(r.moId)) : null
      return !mo || ['selesai', 'dibatalkan'].includes(statusRetensi(mo))
    },
  },
  tk_leaves: {
    tanggal: r => r?.startDate,
    tertutup: (r, ctx) => {
      const s = statusRetensi(r)
      if (s === 'ditolak') return true
      if (s === 'disetujui')
        return !(r?.endDate && String(r.endDate).slice(0, 10) >= (ctx.hariIni || ''))
      return false // menunggu selamat
    },
  },
  tk_contracts: {
    tanggal: r => r?.endDate || r?.startDate,
    tertutup: (r, ctx) => statusRetensi(r) === 'berakhir'
      || (r?.endDate && String(r.endDate).slice(0, 10) < (ctx.hariIni || '')),
  },
  tk_expense_claims: {
    tanggal: r => r?.paidAt || r?.decidedAt || r?.date,
    tertutup: r => ['dibayar', 'ditolak'].includes(statusRetensi(r)),
  },
  tk_projects: {
    tanggal: r => r?.deadline || r?.createdAt,
    tertutup: (r, ctx) => statusRetensi(r) === 'selesai' && !ctx.proyekDirujuk.has(String(r?.id)),
  },
  tk_timesheets: { tanggal: r => r?.date, tertutup: () => true },
  tk_helpdesk: {
    tanggal: r => r?.date || r?.createdAt,
    tertutup: r => ['selesai', 'done'].includes(statusRetensi(r)),
  },
  tk_repairs: {
    tanggal: r => r?.date,
    tertutup: r => ['selesai', 'dibatalkan'].includes(statusRetensi(r)),
  },
  tk_marketing: {
    tanggal: r => r?.createdAt,
    tertutup: r => ['selesai', 'done'].includes(statusRetensi(r)),
  },
  tk_campaign_queue: {
    tanggal: r => r?.sentAt || r?.createdAt,
    tertutup: r => ['terkirim', 'gagal'].includes(statusRetensi(r)),
  },
  tk_campaign_clicks: { tanggal: r => r?.at, tertutup: () => true },
  tk_audit_log: { tanggal: r => r?.at, tertutup: () => true },
  // Kontainer warisan mati: prune defensif baris bertanggal tertutup.
  tk_finance: { tanggal: r => r?.date || r?.at || r?.createdAt, tertutup: () => true },
  tk_scm: { tanggal: r => r?.date || r?.at || r?.createdAt, tertutup: () => true },
  tk_hr: { tanggal: r => r?.date || r?.at || r?.createdAt, tertutup: () => true },
  tk_outlets: { tanggal: r => r?.date || r?.at || r?.createdAt, tertutup: () => true },
}
export const KOLEKSI_RETENSI = Object.keys(ATURAN_RETENSI)

// --- Penanda (tombstone) generik ---
const idSkalarRetensi = v => ((typeof v === 'string' || typeof v === 'number') && String(v).length <= 200) ? v : null
export function penandaBersihRetensi(e) {
  if (!e || typeof e !== 'object' || idSkalarRetensi(e.id) == null) return null
  if (typeof e.collection !== 'string' || !e.collection || e.collection.length > 64) return null
  const out = { collection: e.collection, id: e.id }
  if (BULAN_SAH_RETENSI.test(String(e.bulan || ''))) out.bulan = String(e.bulan)
  if (e.at && Number.isFinite(Date.parse(e.at))) out.at = String(e.at).slice(0, 40)
  out.alasan = 'retensi'
  return out
}
// Penanda boleh dibuang bila bulannya sudah jauh lewat jendela
// retensi (>= 2 jendela): baris aslinya saat itu pasti ditolak lapis
// tanggal+status. Penanda tanpa bulan sah dipertahankan fail-safe.
export function bersihkanPenandaRetensi(penanda, sekarang = Date.now()) {
  const tertua = bulanTertuaRetensiData(sekarang)
  const batas = tertua ? tambahBulanRetensi(tertua, -6) : null
  return (penanda || []).map(penandaBersihRetensi).filter(e => {
    if (!e) return false
    if (!batas || !e.bulan) return true
    if (e.bulan >= batas) return true
    // Penanda yang baru dibuat untuk baris sangat tua tetap disimpan
    // sampai penandanya sendiri tua (sudah punya waktu menyebar);
    // membuangnya seketika membuka bangkit lewat ubah tanggal.
    const bulanAt = e.at ? bulanJakartaRetensi(e.at) : null
    return !bulanAt || bulanAt >= tertua
  })
}
export function gabungPenandaRetensi(...daftar) {
  let sekarang = Date.now()
  if (daftar.length && (typeof daftar[daftar.length - 1] === 'number' || daftar[daftar.length - 1] instanceof Date))
    sekarang = daftar.pop()
  const byKunci = new Map()
  for (const list of daftar) for (const e of list || []) {
    const bersih = penandaBersihRetensi(e)
    if (!bersih) continue
    const kunci = `${bersih.collection}|${bersih.id}`
    if (!byKunci.has(kunci)) byKunci.set(kunci, bersih)
  }
  return bersihkanPenandaRetensi([...byKunci.values()], sekarang)
}

// --- Saldo bawaan tk_retensi_saldo ---
export function saldoRetensiBersih(s) {
  const out = { sampaiBulan: null, jurnalSampai: null, produkBiaya: {}, cutiTerpakai: {} }
  if (!s || typeof s !== 'object') return out
  if (BULAN_SAH_RETENSI.test(String(s.sampaiBulan || ''))) out.sampaiBulan = String(s.sampaiBulan)
  if (BULAN_SAH_RETENSI.test(String(s.jurnalSampai || ''))) out.jurnalSampai = String(s.jurnalSampai)
  if (s.produkBiaya && typeof s.produkBiaya === 'object')
    for (const [pid, v] of Object.entries(s.produkBiaya)) {
      const qty = angkaRetensi(v?.qty), totalBiaya = angkaRetensi(v?.totalBiaya)
      if (qty > 0 && totalBiaya >= 0) out.produkBiaya[pid] = { qty, totalBiaya }
    }
  if (s.cutiTerpakai && typeof s.cutiTerpakai === 'object')
    for (const [k, v] of Object.entries(s.cutiTerpakai)) {
      const hari = angkaRetensi(v)
      if (hari > 0 && /^[^:]+:\d{4}$/.test(k)) out.cutiTerpakai[k] = hari
    }
  return out
}
// Gabung dua saldo lipatan: yang sampaiBulannya terbaru menang;
// seri -> per kunci nilai terbesar (lipatan yang sama dari dua
// perangkat tidak boleh berkurang oleh salinan sebagian).
export function gabungSaldoRetensi(a, b) {
  const sa = saldoRetensiBersih(a), sb = saldoRetensiBersih(b)
  const kunci = s => s.sampaiBulan || ''
  if (kunci(sa) !== kunci(sb)) return kunci(sa) > kunci(sb) ? sa : sb
  const out = { sampaiBulan: sa.sampaiBulan, jurnalSampai: [sa.jurnalSampai, sb.jurnalSampai].filter(Boolean).sort().pop() || null, produkBiaya: {}, cutiTerpakai: {} }
  for (const s of [sa, sb]) {
    for (const [pid, v] of Object.entries(s.produkBiaya)) {
      const ada = out.produkBiaya[pid]
      if (!ada || v.totalBiaya > ada.totalBiaya) out.produkBiaya[pid] = { ...v }
    }
    for (const [k, v] of Object.entries(s.cutiTerpakai))
      out.cutiTerpakai[k] = Math.max(out.cutiTerpakai[k] || 0, v)
  }
  return out
}

// Beri id ke baris yang belum ber-id sebelum retensi/merge:
// payments (id+date dari tx induk), tk_loyalty, tk_campaign_clicks.
// Deterministik supaya dua perangkat menghasilkan id yang sama.
export function backfillIdRetensi(db) {
  if (!db || typeof db !== 'object') return db
  const txById = new Map(daftarRetensi(db, 'txs').filter(t => t?.id != null).map(t => [String(t.id), t]))
  if (Array.isArray(db.payments)) {
    const hitung = new Map()
    db.payments = db.payments.map(p => {
      if (!p || typeof p !== 'object') return p
      const out = { ...p }
      const n = hitung.get(String(out.txId)) || 0
      hitung.set(String(out.txId), n + 1)
      if (out.id == null) out.id = `pay-${out.txId}-${n}`
      if (!out.date) out.date = txById.get(String(out.txId))?.date || out.date || null
      return out
    })
  }
  if (Array.isArray(db.tk_loyalty))
    db.tk_loyalty = db.tk_loyalty.map(r => (r && typeof r === 'object' && r.id == null && r.customerId != null)
      ? { ...r, id: `loy-${r.customerId}` } : r)
  if (Array.isArray(db.tk_campaign_clicks))
    db.tk_campaign_clicks = db.tk_campaign_clicks.map((r, i) => (r && typeof r === 'object' && r.id == null)
      ? { ...r, id: `klik-${r.code || ''}-${r.at || i}` } : r)
  return db
}

const akhirBulanRetensi = bulan => {
  const [y, m] = bulan.split('-').map(Number)
  const hari = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return `${bulan}-${String(hari).padStart(2, '0')}`
}
const adalahSaldoAwalRetensi = e => e?.source === 'retensi' && String(e?.id || '').startsWith('RETENSI-SALDO-')

// Prune satu objek db utuh. Mengembalikan { db, berubah,
// terprune: {collection: jumlah}, penandaBaru: [...] }. Idempoten:
// prune kedua atas hasil prune pertama tidak mengubah apa pun.
// Baris yang dibuang karena tombstone TIDAK dilipat ulang (sudah
// dilipat saat pertama terprune) — mencegah saldo dobel saat klien
// lama menghidupkan baris yang sama.
export function pruneRetensiDb(dbInput, sekarang = Date.now()) {
  if (!dbInput || typeof dbInput !== 'object' || Array.isArray(dbInput))
    return { db: dbInput, berubah: false, terprune: {}, penandaBaru: [] }
  const db = klonRetensi(dbInput)
  const sebelum = JSON.stringify(db)
  backfillIdRetensi(db)
  const tertua = bulanTertuaRetensiData(sekarang)
  const ctx = konteksRetensi(db, sekarang)
  const saldo = saldoRetensiBersih(db.tk_retensi_saldo)
  const penanda = new Map(gabungPenandaRetensi(db.tk_retensi_penanda, sekarang)
    .map(e => [`${e.collection}|${e.id}`, e]))
  const penandaBaru = []
  const terprune = {}
  const atIso = new Date(sekarang instanceof Date ? sekarang.getTime() : sekarang).toISOString()
  const catatPrune = (collection, row, bulan) => {
    terprune[collection] = (terprune[collection] || 0) + 1
    if (row?.id != null) {
      const kunci = `${collection}|${row.id}`
      if (!penanda.has(kunci)) {
        const e = { collection, id: row.id, bulan: bulan || undefined, at: atIso, alasan: 'retensi' }
        penanda.set(kunci, e)
        penandaBaru.push(e)
      }
    }
  }
  const kedaluwarsa = bulan => !!(tertua && bulan && bulan < tertua)

  // 1) Jurnal: lipat entri kedaluwarsa (+ saldo awal sebelumnya)
  // menjadi satu entri saldo awal. Entri bertanggal tidak sah
  // dipertahankan apa adanya.
  if (Array.isArray(db.tk_journal)) {
    const lipat = []
    const sisa = []
    for (const e of db.tk_journal) {
      const bulan = bulanNilaiRetensi(e?.date)
      const ditandai = e?.id != null && penanda.has(`tk_journal|${e.id}`)
      if (ditandai && !adalahSaldoAwalRetensi(e)) { terprune.tk_journal = (terprune.tk_journal || 0) + 1; continue }
      // Baris jurnal bulan <= jurnalSampai sudah pernah dilipat
      // (jurnal melipat SEMUA entri kedaluwarsa tanpa pengecualian
      // terbuka): salinan lama yang bangkit dibuang tanpa lipat ulang.
      if (bulan && saldo.jurnalSampai && bulan <= saldo.jurnalSampai && !adalahSaldoAwalRetensi(e)) {
        catatPrune('tk_journal', e, bulan); continue
      }
      if (kedaluwarsa(bulan)) lipat.push({ e, bulan })
      else sisa.push(e)
    }
    if (lipat.length) {
      const bulanSampai = lipat.map(x => x.bulan).sort().pop()
      const perAkun = new Map()
      for (const { e } of lipat) for (const l of e?.lines || []) {
        const akun = String(l?.account || '')
        if (!akun) continue
        const ada = perAkun.get(akun) || { account: akun, accountName: l?.accountName || '', debit: 0, credit: 0 }
        ada.debit += angkaRetensi(l?.debit)
        ada.credit += angkaRetensi(l?.credit)
        if (!ada.accountName && l?.accountName) ada.accountName = l.accountName
        perAkun.set(akun, ada)
      }
      const lines = [...perAkun.values()]
        .map(l => {
          const net = Math.round((l.debit - l.credit) * 100) / 100
          return { account: l.account, accountName: l.accountName, debit: net > 0 ? net : 0, credit: net < 0 ? -net : 0 }
        })
        .filter(l => l.debit > 0 || l.credit > 0)
        .sort((a, b) => a.account.localeCompare(b.account))
      const saldoAwal = {
        id: `RETENSI-SALDO-${bulanSampai}`,
        date: akhirBulanRetensi(bulanSampai),
        memo: `Saldo awal retensi s.d. ${namaBulanRetensi(bulanSampai)}`,
        ref: '', source: 'retensi', lines,
        createdAt: atIso,
      }
      for (const { e, bulan } of lipat)
        if (!adalahSaldoAwalRetensi(e)) catatPrune('tk_journal', e, bulan)
      db.tk_journal = lines.length ? [saldoAwal, ...sisa] : sisa
      if (!saldo.jurnalSampai || bulanSampai > saldo.jurnalSampai) saldo.jurnalSampai = bulanSampai
      if (!saldo.sampaiBulan || bulanSampai > saldo.sampaiBulan) saldo.sampaiBulan = bulanSampai
    } else {
      db.tk_journal = sisa
    }
  }

  // 2) Koleksi riwayat/transaksi per aturan.
  const txTerprune = new Set()
  for (const [collection, aturan] of Object.entries(ATURAN_RETENSI)) {
    if (!Array.isArray(db[collection])) continue
    const sisa = []
    for (const row of db[collection]) {
      if (!row || typeof row !== 'object') { sisa.push(row); continue }
      const ditandai = row.id != null && penanda.has(`${collection}|${row.id}`)
      const bulan = bulanNilaiRetensi(aturan.tanggal(row, ctx))
      const bolehPrune = kedaluwarsa(bulan) && aturan.tertutup(row, ctx, db)
      if (ditandai) {
        // Sudah pernah terprune+terlipat: buang tanpa lipat ulang,
        // walau klien lama mengubah tanggal/statusnya jadi terbuka
        // atau masuk retensi lagi. Tombstone menang; dokumen yang
        // memang terbuka sejak awal tidak pernah ditandai.
        terprune[collection] = (terprune[collection] || 0) + 1
        if (collection === 'txs') txTerprune.add(String(row.id))
        continue
      }
      if (!bolehPrune) { sisa.push(row); continue }
      // Lipatan saldo sebelum baris hilang.
      if (collection === 'purchases') {
        for (const it of row.items || []) {
          const qty = angkaRetensi(it?.qty), cost = angkaRetensi(it?.cost)
          if (it?.productId == null || qty <= 0 || cost <= 0) continue
          const ada = saldo.produkBiaya[it.productId] || { qty: 0, totalBiaya: 0 }
          ada.qty += qty
          ada.totalBiaya += qty * cost
          saldo.produkBiaya[it.productId] = ada
        }
        if (!saldo.sampaiBulan || bulan > saldo.sampaiBulan) saldo.sampaiBulan = bulan
      }
      if (collection === 'tk_leaves' && row.type === 'cuti' && statusRetensi(row) === 'disetujui') {
        const tahun = String(row.startDate || '').slice(0, 4)
        if (row.employeeId != null && /^\d{4}$/.test(tahun)) {
          const kunci = `${row.employeeId}:${tahun}`
          saldo.cutiTerpakai[kunci] = (saldo.cutiTerpakai[kunci] || 0) + angkaRetensi(row.days)
        }
        if (!saldo.sampaiBulan || bulan > saldo.sampaiBulan) saldo.sampaiBulan = bulan
      }
      catatPrune(collection, row, bulan)
      if (collection === 'txs') txTerprune.add(String(row.id))
    }
    db[collection] = sisa
  }
  // payments mengikuti tx induknya.
  if (Array.isArray(db.payments) && txTerprune.size) {
    const sebelumBayar = db.payments.length
    db.payments = db.payments.filter(p => !txTerprune.has(String(p?.txId)))
    if (db.payments.length !== sebelumBayar)
      terprune.payments = (terprune.payments || 0) + (sebelumBayar - db.payments.length)
  }
  // payments yang tx-nya sudah tidak ada DAN tanggalnya kedaluwarsa
  // ikut terprune (induknya sudah hilang lebih dulu).
  if (Array.isArray(db.payments)) {
    const txAda = new Set(daftarRetensi(db, 'txs').map(t => String(t?.id)))
    const sisa = []
    for (const p of db.payments) {
      const bulan = bulanNilaiRetensi(p?.date)
      if (p && !txAda.has(String(p.txId)) && kedaluwarsa(bulan)) catatPrune('payments', p, bulan)
      else sisa.push(p)
    }
    db.payments = sisa
  }

  // 3) Koleksi bersarang dalam objek polos. Penanda dicek lebih
  // dulu (lapis-2 anti-bangkit): id sama yang tanggal/statusnya
  // diubah klien lama tetap ditolak, sama seperti koleksi datar.
  // Baris tanpa id (saldo cuti, riwayat perawatan) memakai id
  // gabungan deterministik untuk penandanya.
  const ditandaiBersarang = (collection, id) =>
    id != null && penanda.has(`${collection}|${id}`)
  if (db.tk_schedules && typeof db.tk_schedules === 'object' && Array.isArray(db.tk_schedules.assignments)) {
    const sisa = []
    for (const a of db.tk_schedules.assignments) {
      const bulan = bulanNilaiRetensi(a?.weekStart)
      if (ditandaiBersarang('tk_schedules.assignments', a?.id))
        terprune['tk_schedules.assignments'] = (terprune['tk_schedules.assignments'] || 0) + 1
      else if (kedaluwarsa(bulan)) catatPrune('tk_schedules.assignments', a, bulan)
      else sisa.push(a)
    }
    db.tk_schedules = { ...db.tk_schedules, assignments: sisa }
  }
  if (db.tk_recruitment && typeof db.tk_recruitment === 'object') {
    const rek = { ...db.tk_recruitment }
    if (Array.isArray(rek.applicants)) {
      const sisa = []
      for (const a of rek.applicants) {
        const bulan = bulanNilaiRetensi(a?.createdAt)
        const tertutup = ['diterima', 'ditolak'].includes(String(a?.stage || '').toLowerCase())
        if (ditandaiBersarang('tk_recruitment.applicants', a?.id))
          terprune['tk_recruitment.applicants'] = (terprune['tk_recruitment.applicants'] || 0) + 1
        else if (kedaluwarsa(bulan) && tertutup) catatPrune('tk_recruitment.applicants', a, bulan)
        else sisa.push(a)
      }
      rek.applicants = sisa
    }
    if (Array.isArray(rek.jobs)) {
      const sisa = []
      for (const j of rek.jobs) {
        const bulan = bulanNilaiRetensi(j?.createdAt)
        const tertutup = statusRetensi(j) === 'tutup' && !ctx.jobBerpelamar.has(String(j?.id))
        if (ditandaiBersarang('tk_recruitment.jobs', j?.id))
          terprune['tk_recruitment.jobs'] = (terprune['tk_recruitment.jobs'] || 0) + 1
        else if (kedaluwarsa(bulan) && tertutup) catatPrune('tk_recruitment.jobs', j, bulan)
        else sisa.push(j)
      }
      rek.jobs = sisa
    }
    db.tk_recruitment = rek
  }
  if (db.tk_leave_balances && typeof db.tk_leave_balances === 'object' && Array.isArray(db.tk_leave_balances.balances)) {
    const tahunKini = Number(String(bulanJakartaRetensi(sekarang) || '').slice(0, 4))
    const sisa = []
    for (const b of db.tk_leave_balances.balances) {
      const tahun = Number(b?.year)
      const idSaldo = b?.id ?? (b?.employeeId != null && Number.isFinite(tahun) ? `${b.employeeId}:${tahun}` : null)
      if (ditandaiBersarang('tk_leave_balances.balances', idSaldo)) {
        terprune['tk_leave_balances.balances'] = (terprune['tk_leave_balances.balances'] || 0) + 1
      } else if (Number.isFinite(tahun) && tahunKini && tahun < tahunKini) {
        catatPrune('tk_leave_balances.balances', { id: idSaldo }, `${tahun}-12`)
      } else sisa.push(b)
    }
    db.tk_leave_balances = { ...db.tk_leave_balances, balances: sisa }
    // Lipatan cuti tahun lampau ikut dibuang bersama saldonya.
    for (const k of Object.keys(saldo.cutiTerpakai))
      if (tahunKini && Number(k.slice(-4)) < tahunKini) delete saldo.cutiTerpakai[k]
  }
  if (Array.isArray(db.tk_maintenance)) {
    db.tk_maintenance = db.tk_maintenance.map(m => {
      if (!m || !Array.isArray(m.history)) return m
      const sisa = []
      for (const h of m.history) {
        const bulan = bulanNilaiRetensi(h?.date)
        const idRiwayat = h?.id ?? (m?.id != null && h?.date ? `${m.id}:${h.date}` : null)
        if (ditandaiBersarang('tk_maintenance.history', idRiwayat))
          terprune['tk_maintenance.history'] = (terprune['tk_maintenance.history'] || 0) + 1
        else if (kedaluwarsa(bulan)) catatPrune('tk_maintenance.history', { id: idRiwayat }, bulan)
        else sisa.push(h)
      }
      return { ...m, history: sisa }
    })
  }
  // Lipatan biaya produk yang master-nya sudah terhapus dibuang
  // (tidak ada stok/HPP lagi untuk produk itu).
  if (Array.isArray(db.products) && db.products.length) {
    const produkAda = new Set(db.products.map(p => String(p?.id)))
    for (const pid of Object.keys(saldo.produkBiaya))
      if (!produkAda.has(String(pid))) delete saldo.produkBiaya[pid]
  }

  db.tk_retensi_penanda = bersihkanPenandaRetensi([...penanda.values()], sekarang)
  db.tk_retensi_saldo = saldo
  return { db, berubah: JSON.stringify(db) !== sebelum, terprune, penandaBaru }
}

// Prune daftar audit log lokal perangkat (ekor terlama kedaluwarsa).
// Rantai hash sisa tetap terverifikasi: verifier tidak memeriksa
// prev entri tertua.
export function pruneAuditLogRetensi(entries, sekarang = Date.now()) {
  return (entries || []).filter(e => e && typeof e === 'object'
    && !bulanKedaluwarsaRetensi(bulanNilaiRetensi(e.at), sekarang))
}

export function dbAbsensiCloudSaja(db) {
  if (!db || typeof db !== 'object') return db
  const out = JSON.parse(JSON.stringify(db))
  if (Array.isArray(out.attendance)) {
    // S1: penanda yang id-nya milik karyawan lain di data tersimpan
    // dibuang (racun lama tidak diteruskan); penanda id tak dikenal
    // tetap disimpan, klien mengabaikannya bila pemilik tak cocok.
    const pemilikById = new Map()
    for (const a of out.attendance)
      if (a?.id != null && !pemilikById.has(String(a.id))) pemilikById.set(String(a.id), idPemilikAbsensi(a))
    const penanda = new Map(bersihkanPenandaServer(out.deletedAttendance)
      .filter(e => !pemilikById.has(String(e.id)) || String(e.employeeId) === String(pemilikById.get(String(e.id))))
      .map(e => [String(e.id), e]))
    for (const t of penandaRetensiServer(out.attendance)) if (!penanda.has(String(t.id))) penanda.set(String(t.id), t)
    out.deletedAttendance = [...penanda.values()]
    out.attendance = absensiTerakhirServer(out.attendance, out.deletedAttendance)
  } else if (Array.isArray(out.deletedAttendance)) {
    out.deletedAttendance = bersihkanPenandaServer(out.deletedAttendance)
  }
  if (Array.isArray(out.attendanceRekap))
    out.attendanceRekap = bersihkanRekapServer(out.attendanceRekap)
  // Retensi 3 bulan semua data: fungsi ini adalah filter respons
  // pull admin DAN langkah terakhir sebelum setiap simpan (push
  // semua peran, portal, kupon, seed) — prune di sini menjangkau
  // semuanya, klien lama tidak bisa menghidupkan yang kedaluwarsa.
  return pruneRetensiDb(out).db
}
export function gabungAbsensiServer(lama, baru, idSendiri, sekarang = Date.now()) {
  const lamaAttendance = Array.isArray(lama?.attendance) ? lama.attendance : []
  const baruAttendance = Array.isArray(baru?.attendance) ? baru.attendance : []
  // Pemilik rekaman tersimpan per id (rekaman pertama yang mewakili).
  const pemilikTersimpan = new Map()
  for (const r of lamaAttendance)
    if (r?.id != null && !pemilikTersimpan.has(String(r.id)))
      pemilikTersimpan.set(String(r.id), idPemilikAbsensi(r))
  const penanda = new Map()
  const masukkanPenanda = (e, dariPush) => {
    const bersih = penandaBersihServer(e)
    if (!bersih) return
    const id = String(bersih.id)
    const adaPenanda = penanda.get(id)
    if (adaPenanda) {
      // Lengkapi bulan rekaman dari salinan lain bila penanda lama
      // belum mencatatnya, supaya bisa dibersihkan aman kelak. Hanya
      // salinan pemilik yang sama (dan, untuk push karyawan, miliknya
      // sendiri) yang boleh melengkapi — salinan orang lain tidak
      // bisa membuat penanda korban cepat dibersihkan lalu bangkit.
      if (!adaPenanda.bulan && bersih.bulan
          && String(bersih.employeeId) === String(adaPenanda.employeeId)
          && (idSendiri == null || String(adaPenanda.employeeId) === String(idSendiri)))
        penanda.set(id, { ...adaPenanda, bulan: bersih.bulan })
      return
    }
    // S1: penanda hanya sah bila employeeId penanda sama dengan
    // pemilik rekaman yang id-nya ditandai di data tersimpan.
    // Karyawan yang menandai id rekaman korban dengan employeeId
    // dirinya sendiri ditolak; penanda racun yang sudah tersimpan
    // pun dibuang di sini. Id tak dikenal tetap boleh (rekaman bisa
    // hanya ada di riwayat lokal perangkat asal; klien memeriksa
    // pemilik sebelum menghapus).
    if (pemilikTersimpan.has(id) && String(bersih.employeeId) !== String(pemilikTersimpan.get(id))) return
    // Karyawan hanya boleh menambah penanda untuk absensinya sendiri.
    // Penanda lama orang lain sudah masuk dari daftar tersimpan di
    // atas, jadi salinan push-nya cukup jadi duplikat.
    if (dariPush && idSendiri != null && String(bersih.employeeId) !== String(idSendiri)) return
    penanda.set(id, bersih)
  }
  for (const e of Array.isArray(lama?.deletedAttendance) ? lama.deletedAttendance : []) masukkanPenanda(e, false)
  for (const e of Array.isArray(baru?.deletedAttendance) ? baru.deletedAttendance : []) masukkanPenanda(e, true)
  // Penanda lama dibersihkan; rekaman kedaluwarsa yang masih dibawa
  // klien lama ditolak dan ditandai supaya salinan lokalnya ikut
  // terhapus saat merge. Karyawan hanya boleh menandai miliknya
  // sendiri (rekaman tersimpan lama selalu boleh ditandai server).
  for (const [id, e] of [...penanda]) if (!bersihkanPenandaServer([e], sekarang).length) penanda.delete(id)
  const tandaiKedaluwarsa = (r, dariPush) => {
    if (!r || r.id == null || !rekamanKedaluwarsaServer(r, sekarang)) return
    if (dariPush && idSendiri != null && String(idPemilikAbsensi(r)) !== String(idSendiri)) return
    // S1 varian retensi: rekaman kedaluwarsa sisipan ber-id rekaman
    // sah orang lain tidak boleh membangkitkan tombstone untuk id itu.
    if (pemilikTersimpan.has(String(r.id))
        && String(idPemilikAbsensi(r)) !== String(pemilikTersimpan.get(String(r.id)))) return
    if (!penanda.has(String(r.id)))
      penanda.set(String(r.id), { id: r.id, employeeId: idPemilikAbsensi(r), at: new Date(sekarang).toISOString(), alasan: 'retensi', bulan: bulanRekamanServer(r) })
  }
  for (const r of lamaAttendance) tandaiKedaluwarsa(r, false)
  for (const r of baruAttendance) tandaiKedaluwarsa(r, true)
  const byId = new Map()
  const masukkan = (r, dariPush) => {
    if (!r || r.id == null || rekamanKedaluwarsaServer(r, sekarang)) return
    const p = penanda.get(String(r.id))
    if (p && String(p.employeeId) === String(idPemilikAbsensi(r))) return
    if (dariPush && idSendiri != null && String(idPemilikAbsensi(r)) !== String(idSendiri)) return
    const ada = byId.get(String(r.id))
    if (!ada) { byId.set(String(r.id), r); return }
    // S3: pemilik rekaman ber-id sama tidak boleh berganti lewat
    // merge — rekaman push karyawan lain ber-id sama dengan rekaman
    // korban ditolak walau updatedAt-nya lebih baru.
    if (String(idPemilikAbsensi(ada)) !== String(idPemilikAbsensi(r))) return
    const tAda = Date.parse(ada.updatedAt) || 0, tBaru = Date.parse(r.updatedAt) || 0
    if (tBaru > tAda || (tBaru === tAda && dariPush)) byId.set(String(r.id), r)
  }
  for (const r of lamaAttendance) masukkan(r, false)
  for (const r of baruAttendance) masukkan(r, true)
  return { attendance: absensiTerakhirServer([...byId.values()], [...penanda.values()], sekarang), deletedAttendance: [...penanda.values()] }
}

// Bentuk sidikJariCreds yang sah untuk didaftarkan karyawan sendiri:
// daftar kunci publik WebAuthn, dibatasi jumlah + ukuran supaya kolom
// ini tidak dipakai menyelundupkan data besar ke daftar karyawan.
export function sidikJariCredsSah(v) {
  if (v === undefined) return true
  if (!Array.isArray(v) || v.length > 5) return false
  return v.every(c => c && typeof c === 'object'
    && typeof c.id === 'string' && c.id.length > 0 && c.id.length <= 200
    && typeof c.publicKey === 'string' && c.publicKey.length > 0 && c.publicKey.length <= 2000
    && Object.keys(c).every(k => ['id', 'publicKey', 'alg', 'label', 'createdAt'].includes(k)))
}


// --- Login portal sidik jari WebAuthn (2027-01-01) ---
// Absensi hanya wajah; sidik jari dipakai LOGIN. Karyawan/admin
// mendaftarkan perangkat sesudah login PIN (kunci publik tersimpan di
// employees[].sidikJariCreds / settings.adminSidikJariCreds, kunci
// privat tidak pernah keluar perangkat). Saat login, SERVER yang
// memeriksa tanda tangan assertion terhadap kunci publik itu —
// browser tidak bisa mengaku sudah verifikasi sidik jari. Tantangan
// diterbitkan server (HMAC, 60 detik, sekali pakai per instance),
// flag user-verified wajib menyala, rpIdHash harus cocok dengan
// hostname origin, dan pemilik harus aktif + tidak wajib ganti PIN
// (sidik jari tidak boleh melewati ganti PIN wajib).
const tantanganSidikTerpakai = new Map()
export function buatTantanganSidik(kunci) {
  const challenge = crypto.randomBytes(32).toString('base64url')
  const payload = Buffer.from(JSON.stringify({ c: challenge, exp: Date.now() + 30 * 1000 })).toString('base64url')
  const sig = crypto.createHmac('sha256', kunci).update('sidik:' + payload).digest('base64url')
  return { challenge, tiket: `${payload}.${sig}` }
}
function pemilikSidikJari(db, credId) {
  if (!db || !credId) return null
  const cocok = []
  const adminCred = (Array.isArray(db.settings?.adminSidikJariCreds) ? db.settings.adminSidikJariCreds : [])
    .find(c => c && String(c.id) === String(credId))
  if (adminCred && db.settings?.adminMustChangePin !== true && (db.settings?.adminPinHash || db.settings?.adminPin))
    cocok.push({ peran: 'admin', id: 'admin', cred: adminCred })
  const terhapus = new Set((db.deletedEmployees || []).map(e => String(e?.id)))
  for (const emp of Array.isArray(db.employees) ? db.employees : []) {
    if (!emp || terhapus.has(String(emp.id)) || emp.active === false || emp.mustChangePin === true) continue
    if (String(emp.id) === 'admin' || emp.kategori === 'Admin' || !emp.pin) continue
    const cred = (Array.isArray(emp.sidikJariCreds) ? emp.sidikJariCreds : []).find(c => c && String(c.id) === String(credId))
    if (cred) cocok.push({ peran: 'pegawai', id: emp.id, emp, cred })
  }
  // credId duplikat lintas akun: fail-closed, tidak ada yang menang.
  return cocok.length === 1 ? cocok[0] : null
}
export function verifikasiLoginSidik(db, kunci, body) {
  try {
    if (!db || !kunci || !body) return null
    const { tiket, credId, authenticatorData, clientDataJSON, signature, userHandle } = body
    for (const v of [tiket, credId, authenticatorData, clientDataJSON, signature])
      if (typeof v !== 'string' || !v || v.length > 4096) return null
    const [payload, sig] = String(tiket).split('.')
    if (!payload || !sig) return null
    const harap = crypto.createHmac('sha256', kunci).update('sidik:' + payload).digest('base64url')
    const a = Buffer.from(sig), b = Buffer.from(harap)
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
    const isiTiket = JSON.parse(Buffer.from(payload, 'base64url').toString())
    if (!(isiTiket.exp > Date.now()) || !isiTiket.c) return null
    const sekarang = Date.now()
    for (const [c, exp] of tantanganSidikTerpakai) if (exp <= sekarang) tantanganSidikTerpakai.delete(c)
    if (tantanganSidikTerpakai.has(isiTiket.c)) return null // replay
    const clientData = JSON.parse(Buffer.from(clientDataJSON, 'base64url').toString())
    if (clientData.type !== 'webauthn.get' || clientData.challenge !== isiTiket.c) return null
    if (clientData.crossOrigin === true) return null
    const origin = new URL(String(clientData.origin || ''))
    if (origin.protocol !== 'https:' && origin.hostname !== 'localhost' && origin.hostname !== '127.0.0.1') return null
    const authData = Buffer.from(authenticatorData, 'base64url')
    if (authData.length < 37) return null
    const rpHash = crypto.createHash('sha256').update(origin.hostname).digest()
    if (!crypto.timingSafeEqual(authData.subarray(0, 32), rpHash)) return null
    const flags = authData[32]
    if (!(flags & 0x01) || !(flags & 0x04)) return null // user present + user verified (sidik jari/kunci perangkat)
    const pemilik = pemilikSidikJari(db, credId)
    if (!pemilik) return null
    if (userHandle && String(userHandle) !== String(pemilik.id)) return null
    const hashClient = crypto.createHash('sha256').update(Buffer.from(clientDataJSON, 'base64url')).digest()
    const dataTandaTangan = Buffer.concat([authData, hashClient])
    const kunciPublik = crypto.createPublicKey({ key: Buffer.from(pemilik.cred.publicKey, 'base64url'), format: 'der', type: 'spki' })
    const sah = crypto.verify('sha256', dataTandaTangan, { key: kunciPublik, ...(pemilik.cred.alg === -257 ? { padding: crypto.constants.RSA_PKCS1_PADDING } : {}) }, Buffer.from(signature, 'base64url'))
    if (!sah) return null
    tantanganSidikTerpakai.set(isiTiket.c, isiTiket.exp)
    return pemilik
  } catch { return null }
}

// --- Guard per-role karyawan (2027-01-02, cerminan di kedua server) ---
// Role SELALU diturunkan dari employees tersimpan di server, tidak
// pernah dari payload/token. Crew/Gudang hanya opname cabang sendiri
// + data pribadi sendiri; Admin Gudang inventory+opname cabang
// sendiri. Push role terbatas direkonstruksi server dari db lama +
// irisan yang diizinkan: mengubah produk/harga/stok cabang lain/
// transaksi/jurnal/pelanggan lewat payload tidak berpengaruh.
// Profil Saya: field aman saja; username/role/cabang/gaji/status/
// jabatan dari non-admin selalu dikembalikan ke nilai tersimpan.
export function normalizeRoleServer(jabatan) {
  const j = String(jabatan || '').trim().toLowerCase()
  if (j === 'crew') return 'crew'
  if (j === 'admin gudang' || j === 'admin-gudang') return 'admin-gudang'
  if (j === 'gudang') return 'gudang'
  if (j === 'kasir') return 'kasir'
  if (j === 'manajer' || j === 'manager') return 'manajer'
  return 'karyawan'
}
export const ROLE_TERBATAS_SERVER = ['crew', 'gudang', 'admin-gudang']
export function peranPegawaiServer(db, id) {
  const emp = (db?.employees || []).find(e => String(e?.id) === String(id))
  if (!emp || emp.active === false) return null
  if ((db?.deletedEmployees || []).some(e => String(e?.id) === String(id))) return null
  return normalizeRoleServer(emp.role)
}
const klonServer = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v))
const tanpaStokServer = p => !!p && (p.trackStock === false || p.stockMode === 'tanpa-stok')
const HP_SERVER_RE = /^\+?[0-9][0-9\s-]{7,17}$/
const ID_CARD_CODE_SERVER_RE = /^TK-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/
function fotoProfilSahServer(v) {
  if (v === '' || v == null) return true
  const s = String(v)
  // Hanya raster data URL kecil; SVG ditolak (bisa membawa skrip).
  return s.length <= 400000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s)
}
// Baris karyawan sendiri sesudah push non-admin: mulai dari nilai
// tersimpan, terapkan hanya field aman yang sah. Field administratif
// (username/role/branchId/department/contractType/hireDate/
// baseSalary/allowance/active/kategori/faceDescriptor) tidak bisa
// diubah non-admin lewat payload apa pun.
export function barisProfilSendiriServer(lama, baru, dbLama) {
  const out = klonServer(lama) || {}
  if (!baru || typeof baru !== 'object') return out
  const teks = (k, maks) => {
    if (typeof baru[k] === 'string' && baru[k].trim().length <= maks) out[k] = baru[k].trim()
  }
  if (typeof baru.name === 'string' && baru.name.trim() && baru.name.trim().length <= 80) out.name = baru.name.trim()
  if (fotoProfilSahServer(baru.photo)) out.photo = baru.photo || ''
  if (typeof baru.phone === 'string' && (baru.phone.trim() === '' || HP_SERVER_RE.test(baru.phone.trim()))) out.phone = baru.phone.trim()
  teks('address', 300); teks('emergencyName', 80); teks('emergencyRelation', 40)
  if (typeof baru.emergencyPhone === 'string' && (baru.emergencyPhone.trim() === '' || HP_SERVER_RE.test(baru.emergencyPhone.trim()))) out.emergencyPhone = baru.emergencyPhone.trim()
  if (typeof baru.pin === 'string' && baru.pin) out.pin = baru.pin
  if (typeof baru.mustChangePin === 'boolean') out.mustChangePin = baru.mustChangePin
  // Absen di push basi = pertahankan tersimpan, bukan hapus.
  if (baru.sidikJariCreds !== undefined && sidikJariCredsSah(baru.sidikJariCreds)) out.sidikJariCreds = klonServer(baru.sidikJariCreds)
  // Kode ID hanya ditetapkan karyawan bila belum ada (fallback lama);
  // mengganti/mencabut kode yang sudah ada hanya Admin utama, supaya
  // kode pilihan sendiri tidak bisa di-squat/diganti bebas.
  if (!ID_CARD_CODE_SERVER_RE.test(String(lama.idCardCode || ''))
    && ID_CARD_CODE_SERVER_RE.test(String(baru.idCardCode || ''))) {
    const dipakaiLain = (dbLama?.employees || []).some(e => String(e.id) !== String(lama.id) && e.idCardCode === baru.idCardCode)
      || dbLama?.settings?.adminIdCardCode === baru.idCardCode
    if (!dipakaiLain) out.idCardCode = baru.idCardCode
  }
  return out
}
function cabangSendiriServer(db, id) {
  const emp = (db?.employees || []).find(e => String(e?.id) === String(id))
  if (!emp?.branchId) return null
  return (db?.branches || []).find(b => String(b.id) === String(emp.branchId)) || null
}
function produkUntukTerbatasServer(p, peran, branchId) {
  const c = klonServer(p)
  if (peran !== 'admin-gudang') {
    delete c.buyPrice; delete c.cost; delete c.hargaBeli; delete c.modalPerPorsi
  }
  const pangkasCabang = item => {
    const bs = item.branchStock && typeof item.branchStock === 'object' ? item.branchStock : {}
    const qty = Math.max(0, Math.floor(Number(bs[branchId]) || 0))
    item.branchStock = qty > 0 ? { [branchId]: qty } : {}
    item.stock = qty
    if (item.damagedBranchStock && typeof item.damagedBranchStock === 'object') {
      const d = Math.max(0, Math.floor(Number(item.damagedBranchStock[branchId]) || 0))
      item.damagedBranchStock = d > 0 ? { [branchId]: d } : {}
      item.damagedStock = d
    }
  }
  if (Array.isArray(c.variants) && c.variants.length) {
    c.variants = c.variants.map(v => {
      const x = { ...v }
      if (peran !== 'admin-gudang') { delete x.buyPrice; delete x.cost; delete x.modalPerPorsi }
      pangkasCabang(x)
      return x
    })
    c.stock = c.variants.reduce((a, v) => a + (v.stock || 0), 0)
    delete c.branchStock
  } else pangkasCabang(c)
  if (tanpaStokServer(c)) { c.stock = 0; c.branchStock = {}; if (Array.isArray(c.variants)) c.variants.forEach(v => { v.stock = 0; v.branchStock = {} }) }
  return c
}
// Rekonstruksi push role terbatas. Mengembalikan db hasil (dari db
// lama + irisan sah push) atau null bila pelaku tidak sah.
// F2: klaim pengeluaran. Baris lama yang sudah diputuskan
// (status bukan Diajukan) utuh dari server — nominal/deskripsi/
// lampiran tidak bisa diubah pemiliknya sesudah disetujui. Yang
// masih Diajukan: pemilik boleh mengubah field ajuan saja, status
// tetap; pemutus (manajer) hanya mengubah status/keputusan, nominal
// baris lama selalu terkunci. Baris baru milik sendiri dipaksa
// Diajukan.
export function gabungKlaimServer(dbLama, push, idSendiri, bolehPutuskan) {
  const lama = Array.isArray(dbLama?.tk_expense_claims) ? dbLama.tk_expense_claims : []
  const lamaById = new Map(lama.map(r => [String(r?.id), r]))
  const hasil = []
  const terlihat = new Set()
  for (const r of Array.isArray(push?.tk_expense_claims) ? push.tk_expense_claims : []) {
    if (!r || r.id == null) continue
    const l = lamaById.get(String(r.id))
    if (!l) {
      if (String(r.employeeId) === String(idSendiri))
        hasil.push({ ...klonServer(r), status: 'Diajukan', decidedBy: undefined, decidedAt: undefined, paidAt: undefined })
      continue
    }
    terlihat.add(String(r.id))
    if (String(l.employeeId) === String(idSendiri)) {
      if (l.status !== 'Diajukan') { hasil.push(klonServer(l)); continue }
      const out = klonServer(l)
      for (const k of ['amount', 'note', 'desc', 'date', 'category', 'attachments'])
        if (r[k] !== undefined) out[k] = klonServer(r[k])
      hasil.push(out)
    } else if (bolehPutuskan) {
      const out = klonServer(l)
      const transisiSah = (l.status === 'Diajukan' && ['Disetujui', 'Ditolak'].includes(r.status))
        || (l.status === 'Disetujui' && r.status === 'Dibayar')
      if (transisiSah) {
        out.status = r.status
        for (const k of ['decidedBy', 'decidedAt', 'paidAt'])
          if (r[k] !== undefined) out[k] = r[k]
      }
      hasil.push(out)
    } else hasil.push(klonServer(l))
  }
  for (const l of lama) if (!terlihat.has(String(l?.id))) hasil.push(klonServer(l))
  return hasil
}

// F1: rekonstruksi push karyawan umum (kasir/manajer/karyawan biasa).
// Mulai dari db tersimpan; hanya kunci modul peran itu yang diambil
// dari push. products/branches/deletedProducts/settings/employees
// (selain baris sendiri) tidak pernah berubah dari push non-admin:
// stok produk hanya bergerak sesuai transaksi/retur BARU yang ikut
// push itu (tervalidasi), bukan nilai bebas dari payload. Baris
// transaksi/jurnal lama utuh (kecuali status tx -> dibatalkan).
const KUNCI_KASIR_SERVER = ['tk_pos_sessions', 'tk_held_orders', 'tk_pos_receivables',
  'tk_online_orders', 'tk_loyalty', 'rentals', 'reservations', 'tk_abandoned_carts']
const KUNCI_MANAJER_SERVER = [...KUNCI_KASIR_SERVER,
  'invoices', 'payments', 'expenses', 'purchases', 'suppliers',
  'tk_quotations', 'tk_sales_orders', 'tk_deliveries', 'tk_crm_leads',
  'tk_crm_opportunities', 'tk_crm_activities', 'tk_ar_followups', 'tk_rfqs',
  'tk_vendor_bills', 'tk_supplier_prices', 'tk_finance', 'tk_bank_recon',
  'tk_bank_statements', 'tk_contracts', 'tk_schedules', 'tk_timesheets',
  'tk_recruitment', 'tk_leave_balances', 'tk_overtime_rules', 'tk_projects',
  'tk_maintenance', 'tk_repairs', 'tk_fleet', 'tk_helpdesk', 'tk_marketing',
  'tk_campaign_templates', 'tk_campaign_queue', 'tk_campaign_clicks', 'tk_scm']
export function rekonstruksiPushUmumServer(dbBaru, dbLama, idSendiri) {
  const peran = peranPegawaiServer(dbLama, idSendiri)
  if (!peran || ROLE_TERBATAS_SERVER.includes(peran)) return null
  const push = dbBaru && typeof dbBaru === 'object' ? dbBaru : {}
  const out = klonServer(dbLama)
  const pos = peran === 'kasir' || peran === 'manajer'
  // Profil sendiri + absensi/izin/rekap (sudah digabung aman).
  const lamaSaya = (dbLama.employees || []).find(e => String(e.id) === String(idSendiri))
  const baruSaya = (Array.isArray(push.employees) ? push.employees : []).find(e => String(e?.id) === String(idSendiri))
  out.employees = (dbLama.employees || []).map(e =>
    String(e.id) === String(idSendiri) ? barisProfilSendiriServer(lamaSaya, baruSaya, dbLama) : e)
  for (const k of ['attendance', 'deletedAttendance', 'attendanceRekap'])
    if (push[k] !== undefined) out[k] = klonServer(push[k])
  // Izin: milik sendiri dari push; manajer boleh memutuskan izin
  // orang lain (status/keputusan saja, isi ajuan terkunci).
  {
    const lama = Array.isArray(dbLama.tk_leaves) ? dbLama.tk_leaves : []
    const lamaById = new Map(lama.map(r => [String(r?.id), r]))
    const hasil = []
    const terlihat = new Set()
    for (const r of Array.isArray(push.tk_leaves) ? push.tk_leaves : []) {
      if (!r || r.id == null) continue
      const l = lamaById.get(String(r.id))
      if (!l) {
        if (String(r.employeeId) === String(idSendiri)) hasil.push(klonServer(r))
        continue
      }
      terlihat.add(String(r.id))
      if (String(l.employeeId) === String(idSendiri)) hasil.push(klonServer(r))
      else if (peran === 'manajer') {
        const o = klonServer(l)
        for (const k of ['status', 'decidedBy', 'decidedAt', 'updatedAt'])
          if (r[k] !== undefined) o[k] = r[k]
        hasil.push(o)
      } else hasil.push(klonServer(l))
    }
    for (const l of lama) if (!terlihat.has(String(l?.id))) hasil.push(klonServer(l))
    if (hasil.length || lama.length) out.tk_leaves = hasil
  }
  out.tk_expense_claims = gabungKlaimServer(dbLama, push, idSendiri, peran === 'manajer')
  if (!pos) {
    // Karyawan biasa: hanya data miliknya (timesheet/helpdesk sendiri).
    for (const k of ['tk_timesheets', 'tk_helpdesk']) {
      const lama = Array.isArray(dbLama[k]) ? dbLama[k] : []
      const lamaById = new Map(lama.map(r => [String(r?.id), r]))
      const hasil = lama.filter(r => String(r?.employeeId) !== String(idSendiri)).map(klonServer)
      for (const r of Array.isArray(push[k]) ? push[k] : []) {
        if (!r || String(r.employeeId) !== String(idSendiri)) continue
        const l = lamaById.get(String(r.id))
        hasil.push(l ? { ...klonServer(r), employeeId: l.employeeId } : klonServer(r))
      }
      if (hasil.length || lama.length) out[k] = hasil
    }
    return out
  }
  // Kasir/manajer: kunci modulnya dari push.
  for (const k of (peran === 'manajer' ? KUNCI_MANAJER_SERVER : KUNCI_KASIR_SERVER))
    if (push[k] !== undefined) out[k] = klonServer(push[k])
  // Pelanggan: baris baru + ubah baris lama, PIN portal terkunci.
  {
    const lama = Array.isArray(dbLama.customers) ? dbLama.customers : []
    const lamaById = new Map(lama.map(r => [String(r?.id), r]))
    const hasil = []
    const terlihat = new Set()
    for (const r of Array.isArray(push.customers) ? push.customers : []) {
      if (!r || r.id == null) continue
      const l = lamaById.get(String(r.id))
      if (l) {
        terlihat.add(String(r.id))
        const o = klonServer(r)
        if (l.portalPinHash !== undefined) o.portalPinHash = l.portalPinHash
        else delete o.portalPinHash
        hasil.push(o)
      } else {
        const o = klonServer(r); delete o.portalPinHash; hasil.push(o)
      }
    }
    for (const l of lama) if (!terlihat.has(String(l?.id))) hasil.push(klonServer(l))
    out.customers = hasil
  }
  // Transaksi + retur: baris lama utuh (status boleh -> dibatalkan),
  // baris baru diterima. Delta stok dihitung dari baris baru saja.
  const gabungAppend = (kunci, bolehBatal) => {
    const lama = Array.isArray(dbLama[kunci]) ? dbLama[kunci] : []
    const lamaById = new Map(lama.map(r => [String(r?.id), r]))
    const hasil = []
    const baru = []
    const terlihat = new Set()
    for (const r of Array.isArray(push[kunci]) ? push[kunci] : []) {
      if (!r || r.id == null) continue
      const l = lamaById.get(String(r.id))
      if (!l) { hasil.push(klonServer(r)); baru.push(r); continue }
      terlihat.add(String(r.id))
      const o = klonServer(l)
      if (bolehBatal && r.status === 'dibatalkan' && l.status !== 'dibatalkan') o.status = 'dibatalkan'
      hasil.push(o)
    }
    for (const l of lama) if (!terlihat.has(String(l?.id))) hasil.push(klonServer(l))
    out[kunci] = hasil
    return baru
  }
  const txBaru = gabungAppend('txs', true)
  const returBaru = gabungAppend('tk_pos_returns', false)
  gabungAppend('tk_journal', false)
  gabungAppend('tk_audit_log', false)
  gabungAppend('tk_stock_moves', false)
  // Stok produk: hanya delta tervalidasi transaksi/retur baru.
  // Harga/modal/nama/penanda/daftar produk tidak berubah.
  const delta = new Map() // productId|variantId|branchId -> qty keluar
  const tambahDelta = (items, branchId, tanda) => {
    for (const i of items || []) {
      const pid = i?.productId ?? i?.id
      if (pid == null) continue
      const kunci = [pid, i.variantId || '', branchId || ''].join('|')
      delta.set(kunci, (delta.get(kunci) || 0) + tanda * (Number(i.qty) || 0))
    }
  }
  for (const t of txBaru) if (t.status !== 'dibatalkan' && !t.rental) tambahDelta(t.items, t.branchId, 1)
  for (const r of returBaru) tambahDelta(r.items, r.branchId, -1)
  if (delta.size) {
    const cabangSah = new Set((dbLama.branches || []).map(b => String(b.id)))
    const terapkan = (item, pid, vid) => {
      if (!item || typeof item !== 'object') return item
      const o = klonServer(item)
      const bs = { ...(o.branchStock || {}) }
      let berubah = false
      for (const [kunci, qty] of delta) {
        const [p, v, b] = kunci.split('|')
        if (String(p) !== String(pid) || String(v) !== String(vid || '')) continue
        if (b && cabangSah.size && !cabangSah.has(String(b))) continue
        const target = b || Object.keys(bs)[0]
        if (!target) continue
        bs[target] = Math.max(0, (Number(bs[target]) || 0) - qty)
        if (bs[target] === 0) delete bs[target]
        berubah = true
      }
      if (berubah) {
        o.branchStock = bs
        o.stock = Object.values(bs).reduce((a, x) => a + (Number(x) || 0), 0)
      }
      return o
    }
    out.products = (dbLama.products || []).map(p => {
      if (!p || tanpaStokServer(p)) return p
      if (Array.isArray(p.variants) && p.variants.length) {
        const o = klonServer(p)
        o.variants = p.variants.map(v => terapkan(v, p.id, v.id))
        o.stock = o.variants.reduce((a, v) => a + (Number(v.stock) || 0), 0)
        return o
      }
      return terapkan(p, p.id, '')
    })
  }
  return out
}

export function rekonstruksiPushTerbatasServer(dbBaru, dbLama, idSendiri) {
  const peran = peranPegawaiServer(dbLama, idSendiri)
  if (!ROLE_TERBATAS_SERVER.includes(peran)) return null
  const cabang = cabangSendiriServer(dbLama, idSendiri)
  const branchId = cabang?.id || null
  const out = klonServer(dbLama)
  const push = dbBaru && typeof dbBaru === 'object' ? dbBaru : {}
  // Profil + kredensial sendiri.
  const lamaSaya = (dbLama.employees || []).find(e => String(e.id) === String(idSendiri))
  const baruSaya = (Array.isArray(push.employees) ? push.employees : []).find(e => String(e?.id) === String(idSendiri))
  out.employees = (dbLama.employees || []).map(e =>
    String(e.id) === String(idSendiri) ? barisProfilSendiriServer(lamaSaya, baruSaya, dbLama) : e)
  // Absensi/izin/rekap sudah digabung aman di pulihkanKredensial.
  for (const k of ['attendance', 'deletedAttendance', 'attendanceRekap', 'tk_leaves'])
    if (push[k] !== undefined) out[k] = klonServer(push[k])
  // Klaim pengeluaran: F2 (baris diputuskan utuh dari server).
  out.tk_expense_claims = gabungKlaimServer(dbLama, push, idSendiri, false)
  // Opname: hanya record baru cabang sendiri, pelaku sendiri,
  // produk berstok yang dikenal.
  const produkLama = new Map((dbLama.products || []).map(p => [String(p.id), p]))
  const opnameLama = Array.isArray(dbLama.opname) ? dbLama.opname : []
  const idOpnameLama = new Set(opnameLama.map(r => String(r?.id)))
  const opnameBaru = []
  if (branchId) for (const r of Array.isArray(push.opname) ? push.opname : []) {
    if (!r || idOpnameLama.has(String(r.id))) continue
    const p = produkLama.get(String(r.productId))
    if (!p || tanpaStokServer(p)) continue
    if (String(r.branchId) !== String(branchId)) continue
    opnameBaru.push({ ...klonServer(r), branchId, branchName: cabang.name, employeeId: idSendiri, employeeRole: peran })
  }
  out.opname = [...opnameLama, ...opnameBaru]
  const fisikOpname = new Map(opnameBaru.map(r => [String(r.productId), Math.max(0, Math.floor(Number(r.physicalStock) || 0))]))
  // Produk.
  const pushProduk = new Map((Array.isArray(push.products) ? push.products : []).map(p => [String(p?.id), p]))
  const stokCabangLainSama = (baruItem, lamaItem) => {
    const a = baruItem?.branchStock || {}, b = lamaItem?.branchStock || {}
    const kunci = new Set([...Object.keys(a), ...Object.keys(b)])
    for (const k of kunci) if (String(k) !== String(branchId) && (Number(a[k]) || 0) !== (Number(b[k]) || 0)) return false
    return true
  }
  out.products = (dbLama.products || []).map(p => {
    const q = pushProduk.get(String(p.id))
    if (!q || !branchId) return p
    if (peran === 'admin-gudang') {
      // Inventory cabang sendiri: field produk boleh berubah, stok
      // cabang lain + rak global + penanda hapus tidak.
      const hasil = klonServer(q)
      hasil.id = p.id
      hasil.racks = klonServer(p.racks)
      // S9: harga/modal/diskon produk yang sudah ada hanya Admin
      // utama; Admin Gudang mengelola stok/inventory cabang sendiri.
      for (const k of ['price', 'buyPrice', 'modalPerPorsi', 'discount', 'wholesalePrice', 'trackStock', 'stockMode'])
        if (k in p) hasil[k] = p[k]; else delete hasil[k]
      const gabungCabang = (baruItem, lamaItem) => {
        const bs = { ...(lamaItem?.branchStock || {}) }
        const qtyBaru = Math.max(0, Math.floor(Number(baruItem?.branchStock?.[branchId]) || 0))
        if (qtyBaru > 0) bs[branchId] = qtyBaru; else delete bs[branchId]
        baruItem.branchStock = bs
        baruItem.stock = Object.values(bs).reduce((a, b) => a + (Number(b) || 0), 0)
        if (lamaItem?.damagedBranchStock || baruItem.damagedBranchStock) {
          const ds = { ...(lamaItem?.damagedBranchStock || {}) }
          const dBaru = Math.max(0, Math.floor(Number(baruItem.damagedBranchStock?.[branchId]) || 0))
          if (dBaru > 0) ds[branchId] = dBaru; else delete ds[branchId]
          baruItem.damagedBranchStock = ds
          baruItem.damagedStock = Object.values(ds).reduce((a, b) => a + (Number(b) || 0), 0)
        }
      }
      if (Array.isArray(hasil.variants) && hasil.variants.length) {
        const lamaVar = new Map((p.variants || []).map(v => [String(v.id), v]))
        hasil.variants = hasil.variants.map(v => {
          const lv = lamaVar.get(String(v.id))
          if (lv) {
            gabungCabang(v, lv)
            for (const k of ['price', 'buyPrice', 'modalPerPorsi'])
              if (k in lv) v[k] = lv[k]; else delete v[k]
          }
          else { const qty = Math.max(0, Math.floor(Number(v.branchStock?.[branchId]) || 0)); v.branchStock = qty > 0 ? { [branchId]: qty } : {}; v.stock = qty }
          return v
        })
        // Varian lama yang dibuang dari payload tetap dipertahankan
        // bila masih punya stok cabang lain (tidak menghapus global).
        for (const lv of p.variants || [])
          if (!hasil.variants.some(v => String(v.id) === String(lv.id))
            && Object.entries(lv.branchStock || {}).some(([k, qty]) => String(k) !== String(branchId) && qty > 0))
            hasil.variants.push(klonServer(lv))
        hasil.stock = hasil.variants.reduce((a, v) => a + (v.stock || 0), 0)
        delete hasil.branchStock
      } else gabungCabang(hasil, p)
      if (tanpaStokServer(hasil)) {
        hasil.stock = 0; hasil.branchStock = {}; hasil.minStock = 0
        delete hasil.damagedStock; delete hasil.damagedBranchStock
        if (Array.isArray(hasil.variants)) hasil.variants.forEach(v => { v.stock = 0; v.branchStock = {} })
      }
      return hasil
    }
    // Crew/Gudang: hanya stok cabang sendiri yang cocok dengan record
    // opname baru; semua field lain dari nilai tersimpan.
    if (!fisikOpname.has(String(p.id)) || tanpaStokServer(p)) return p
    const fisik = fisikOpname.get(String(p.id))
    const hasil = klonServer(p)
    if (Array.isArray(hasil.variants) && hasil.variants.length) {
      // Distribusi varian dari payload diterima hanya bila total
      // cabang sendiri = fisik opname dan cabang lain tidak berubah.
      const qVars = Array.isArray(q.variants) ? q.variants : []
      const totalPush = qVars.reduce((a, v) => a + (Math.max(0, Math.floor(Number(v?.branchStock?.[branchId]) || 0))), 0)
      const cabangLainSama = hasil.variants.every(lv => {
        const qv = qVars.find(v => String(v.id) === String(lv.id))
        return qv && stokCabangLainSama(qv, lv)
      })
      if (totalPush === fisik && cabangLainSama) {
        hasil.variants = hasil.variants.map(lv => {
          const qv = qVars.find(v => String(v.id) === String(lv.id))
          const bs = { ...(lv.branchStock || {}) }
          const qty = Math.max(0, Math.floor(Number(qv.branchStock?.[branchId]) || 0))
          if (qty > 0) bs[branchId] = qty; else delete bs[branchId]
          return { ...lv, branchStock: bs, stock: Object.values(bs).reduce((a, b) => a + (Number(b) || 0), 0) }
        })
        hasil.stock = hasil.variants.reduce((a, v) => a + (v.stock || 0), 0)
      }
    } else {
      const bs = { ...(hasil.branchStock || {}) }
      if (fisik > 0) bs[branchId] = fisik; else delete bs[branchId]
      hasil.branchStock = bs
      hasil.stock = Object.values(bs).reduce((a, b) => a + (Number(b) || 0), 0)
    }
    // Rak: diterima hanya bila jumlahnya sama dengan stok total hasil.
    if (Array.isArray(q.racks) && q.racks.reduce((a, r) => a + (Math.max(0, Math.floor(Number(r?.qty) || 0))), 0) === hasil.stock)
      hasil.racks = klonServer(q.racks)
    return hasil
  })
  // Produk baru hanya Admin Gudang, stok hanya cabang sendiri.
  if (peran === 'admin-gudang' && branchId) {
    for (const q of Array.isArray(push.products) ? push.products : []) {
      if (!q?.id || produkLama.has(String(q.id))) continue
      const hasil = klonServer(q)
      const pangkasBaru = item => {
        const qty = Math.max(0, Math.floor(Number(item.branchStock?.[branchId]) || 0))
        item.branchStock = qty > 0 ? { [branchId]: qty } : {}
        item.stock = qty
        delete item.damagedBranchStock; delete item.damagedStock
      }
      if (Array.isArray(hasil.variants) && hasil.variants.length) {
        hasil.variants.forEach(pangkasBaru)
        hasil.stock = hasil.variants.reduce((a, v) => a + (v.stock || 0), 0)
        delete hasil.branchStock
      } else pangkasBaru(hasil)
      if (tanpaStokServer(hasil)) { hasil.stock = 0; hasil.branchStock = {}; hasil.minStock = 0 }
      out.products.push(hasil)
    }
  }
  // Move stok: hanya move opname baru (Admin Gudang + adjustment).
  if (Array.isArray(dbLama.tk_stock_moves) || Array.isArray(push.tk_stock_moves)) {
    const lamaMoves = Array.isArray(dbLama.tk_stock_moves) ? dbLama.tk_stock_moves : []
    const kunciMove = m => JSON.stringify([m?.id, m?.date, m?.productId, m?.qty, m?.type, m?.ref])
    const ada = new Set(lamaMoves.map(kunciMove))
    const tipeBoleh = peran === 'admin-gudang' ? ['opname', 'adjustment'] : ['opname']
    const baruMoves = (Array.isArray(push.tk_stock_moves) ? push.tk_stock_moves : [])
      .filter(m => m && !ada.has(kunciMove(m)) && tipeBoleh.includes(m.type) && produkLama.has(String(m.productId)))
    out.tk_stock_moves = [...baruMoves, ...lamaMoves].slice(0, 5000)
  }
  // Lot: qty hanya berubah untuk produk yang diopname (Crew/Gudang)
  // atau bebas qty (Admin Gudang); field lain dari nilai tersimpan.
  if (Array.isArray(dbLama.tk_lots) || Array.isArray(push.tk_lots)) {
    const pushLot = new Map((Array.isArray(push.tk_lots) ? push.tk_lots : []).map(l => [String(l?.id), l]))
    out.tk_lots = (dbLama.tk_lots || []).map(l => {
      const q = pushLot.get(String(l.id))
      if (!q) return l
      if (peran !== 'admin-gudang' && !fisikOpname.has(String(l.productId))) return l
      return { ...l, qty: Math.max(0, Math.floor(Number(q.qty) || 0)) }
    })
    if (peran === 'admin-gudang')
      for (const q of Array.isArray(push.tk_lots) ? push.tk_lots : [])
        if (q?.id && !(dbLama.tk_lots || []).some(l => String(l.id) === String(q.id)) && produkLama.has(String(q.productId)))
          out.tk_lots.push(klonServer(q))
  }
  // Audit: hanya entri baru entity yang relevan peran ini.
  if (Array.isArray(dbLama.tk_audit_log) || Array.isArray(push.tk_audit_log)) {
    const lamaAudit = Array.isArray(dbLama.tk_audit_log) ? dbLama.tk_audit_log : []
    const idLama = new Set(lamaAudit.map(a => String(a?.id)))
    const entityBoleh = peran === 'admin-gudang' ? ['opname', 'produk'] : ['opname']
    const baruAudit = (Array.isArray(push.tk_audit_log) ? push.tk_audit_log : [])
      .filter(a => a && !idLama.has(String(a.id)) && entityBoleh.includes(a.entity))
    out.tk_audit_log = [...baruAudit, ...lamaAudit].slice(0, 5000)
  }
  return out
}
// Guard push karyawan umum (kasir/manajer/karyawan): settings +
// daftar karyawan tidak berubah kecuali baris sendiri field aman
// profil/PIN/sidik jari/kode ID. Operasional lain mengikuti lama.
export function dorongPegawaiUmumSahServer(dbBaru, dbLama, idSendiri) {
  if (!samaKanonik(dbBaru.settings, dbLama.settings)) return false
  if (!samaKanonik(dbBaru.deletedEmployees, dbLama.deletedEmployees)) return false
  const a = Array.isArray(dbBaru.employees) ? dbBaru.employees : []
  const b = Array.isArray(dbLama.employees) ? dbLama.employees : []
  if (a.length !== b.length) return false
  return b.every(row => {
    const baru = a.find(x => String(x?.id) === String(row?.id))
    if (!baru) return false
    if (samaKanonik(baru, row)) return true
    if (String(row.id) !== String(idSendiri)) return false
    // Baris sendiri harus persis hasil sanitasi profil server.
    return samaKanonik(baru, barisProfilSendiriServer(row, baru, dbLama))
  })
}

export function dbUntukPegawai(db, idSendiri) {
  if (!db) return db
  db = pruneRetensiDb(db).db
  const peran = peranPegawaiServer(db, idSendiri)
  const out = JSON.parse(JSON.stringify(db))
  if (out.settings) {
    delete out.settings.adminPinHash; delete out.settings.adminPin
    // Username admin bisa diganti supaya tidak mudah ditebak (2027-01-01):
    // karyawan tidak menerima username admin maupun kunci publik sidik
    // jari login admin. Dipulihkan server saat push (pulihkanKredensial).
    delete out.settings.adminUsername; delete out.settings.adminSidikJariCreds
    delete out.settings.adminIdCardCode; delete out.settings.adminPhoto
  }
  for (const k of KUNCI_KUPON) delete out[k]
  // Saldo lipatan retensi (biaya produk + cuti semua karyawan)
  // hanya Admin utama; penanda retensi (id koleksi saja) aman ikut
  // supaya salinan lokal karyawan ikut terhapus dan tidak bangkit.
  delete out.tk_retensi_saldo
  if (Array.isArray(out.attendance))
    out.attendance = absensiTerakhirServer(
      out.attendance.filter(a => String(idPemilikAbsensi(a)) === String(idSendiri)),
      out.deletedAttendance)
  if (Array.isArray(out.deletedAttendance)) {
    // Retensi 3 bulan: penanda lama dibersihkan + rekaman sendiri yang
    // kedaluwarsa ditandai supaya salinan lokal klien lama ikut terhapus.
    const penanda = new Map(bersihkanPenandaServer(out.deletedAttendance)
      .filter(a => String(a?.employeeId) === String(idSendiri)).map(e => [String(e.id), e]))
    for (const t of penandaRetensiServer(Array.isArray(db.attendance) ? db.attendance : []))
      if (String(t.employeeId) === String(idSendiri) && !penanda.has(String(t.id))) penanda.set(String(t.id), t)
    out.deletedAttendance = [...penanda.values()]
  }
  if (Array.isArray(out.tk_leaves))
    out.tk_leaves = out.tk_leaves.filter(a => String(a?.employeeId) === String(idSendiri))
  if (Array.isArray(out.attendanceRekap))
    out.attendanceRekap = bersihkanRekapServer(out.attendanceRekap)
      .filter(a => String(a.employeeId) === String(idSendiri))
  // Data pribadi HR hanya milik sendiri (semua role karyawan).
  for (const k of ['tk_contracts', 'tk_expense_claims', 'tk_schedules', 'tk_timesheets'])
    if (Array.isArray(out[k]) && peran !== 'manajer')
      out[k] = out[k].filter(r => String(r?.employeeId) === String(idSendiri))
  if (out.tk_leave_balances && typeof out.tk_leave_balances === 'object' && peran !== 'manajer') {
    if (Array.isArray(out.tk_leave_balances.balances))
      out.tk_leave_balances = { ...out.tk_leave_balances, balances: out.tk_leave_balances.balances.filter(r => String(r?.employeeId) === String(idSendiri)) }
    else if (Array.isArray(out.tk_leave_balances))
      out.tk_leave_balances = out.tk_leave_balances.filter(r => String(r?.employeeId) === String(idSendiri))
  }
  if (ROLE_TERBATAS_SERVER.includes(peran)) {
    // Crew/Gudang/Admin Gudang: daftar putih ketat. Tidak ada
    // transaksi/pelanggan/keuangan/kupon/karyawan lain/modal (kecuali
    // modal untuk Admin Gudang inventory cabang sendiri).
    const cabang = cabangSendiriServer(db, idSendiri)
    const branchId = cabang?.id || null
    const settings = {}
    for (const k of ['shopName', 'logo', 'businessMode', 'ppnOn', 'ppnRate', 'pinSalt',
      'officeLat', 'officeLng', 'officeRadius', 'shiftStart', 'shiftEnd', 'roles'])
      if (out.settings?.[k] !== undefined) settings[k] = out.settings[k]
    settings.activeBranchId = branchId || undefined
    const terbatas = {
      settings,
      branches: cabang ? [klonServer(cabang)] : [],
      employees: (out.employees || []).filter(e => String(e.id) === String(idSendiri)),
      products: (db.products || []).map(p => produkUntukTerbatasServer(p, peran, branchId)),
      attendance: out.attendance || [],
      deletedAttendance: out.deletedAttendance || [],
      attendanceRekap: out.attendanceRekap || [],
      tk_leaves: out.tk_leaves || [],
      opname: (Array.isArray(db.opname) ? db.opname : []).filter(r => branchId && String(r?.branchId) === String(branchId)),
      tk_stock_moves: (Array.isArray(db.tk_stock_moves) ? db.tk_stock_moves : []).filter(m => m?.type === 'opname'),
      tk_lots: Array.isArray(db.tk_lots) ? klonServer(db.tk_lots) : [],
      tk_warehouses: Array.isArray(db.tk_warehouses) ? klonServer(db.tk_warehouses) : [],
      tk_locations: Array.isArray(db.tk_locations) ? klonServer(db.tk_locations) : [],
      tk_retensi_penanda: Array.isArray(db.tk_retensi_penanda) ? klonServer(db.tk_retensi_penanda) : [],
    }
    for (const k of ['tk_contracts', 'tk_expense_claims', 'tk_schedules', 'tk_timesheets', 'tk_leave_balances', 'tk_overtime_rules'])
      if (out[k] !== undefined) terbatas[k] = out[k]
    return terbatas
  }
  // Kasir/manajer/karyawan umum: operasional seperti lama, tetapi
  // data sensitif rekan (gaji/HP/alamat/username/kontak darurat/
  // biometrik/PIN) tidak ikut. Manajer HR tetap melihat gaji rekan
  // untuk modul HR-nya, tanpa PIN/biometrik/username.
  if (Array.isArray(out.employees)) out.employees = out.employees.map(e => {
    if (!e || String(e.id) === String(idSendiri)) return e
    const c = { ...e }
    delete c.pin; delete c.credId; delete c.sidikJariCreds; delete c.faceDescriptor
    delete c.username; delete c.idCardCode
    if (peran !== 'manajer') {
      delete c.baseSalary; delete c.allowance; delete c.phone; delete c.address
      delete c.emergencyName; delete c.emergencyPhone; delete c.emergencyRelation
    }
    return c
  })
  if (Array.isArray(out.customers)) for (const c of out.customers) if (c) delete c.portalPinHash
  return out
}
// Pasangan redaksi di arah push: kredensial teredaksi dipulihkan
// dari db tersimpan sebelum guard + simpan. PIN sendiri boleh
// berubah. Admin: hanya field yang ABSEN dipulihkan.
export function pulihkanKredensial(dbBaru, dbLama, isi) {
  if (!dbBaru) return dbBaru
  if (!dbLama) {
    // Push pemulihan/seed admin: absensi tetap dipangkas terakhir
    // per karyawan tanpa foto sebelum disimpan.
    if (Array.isArray(dbBaru.attendance))
      dbBaru.attendance = absensiTerakhirServer(dbBaru.attendance, dbBaru.deletedAttendance)
    if (Array.isArray(dbBaru.deletedAttendance))
      dbBaru.deletedAttendance = bersihkanPenandaServer(dbBaru.deletedAttendance)
    if (Array.isArray(dbBaru.attendanceRekap))
      dbBaru.attendanceRekap = bersihkanRekapServer(dbBaru.attendanceRekap)
    const hasilSeed = pruneRetensiDb(dbBaru).db
    for (const k of Object.keys(dbBaru)) delete dbBaru[k]
    Object.assign(dbBaru, hasilSeed)
    return dbBaru
  }
  const pegawai = isi?.peran !== 'admin'
  if (dbLama.settings) {
    if (!dbBaru.settings || typeof dbBaru.settings !== 'object') dbBaru.settings = {}
    for (const k of ['adminPinHash', 'adminPin', 'adminUsername', 'adminName', 'adminSidikJariCreds', 'adminIdCardCode', 'adminPhoto']) {
      if (dbLama.settings[k] === undefined) continue
      if (pegawai || dbBaru.settings[k] === undefined) dbBaru.settings[k] = dbLama.settings[k]
    }
  }
  const pulihkanBaris = (baru, lama, kunci, lewatiId) => {
    if (!Array.isArray(baru) || !Array.isArray(lama)) return
    const lamaById = new Map(lama.filter(r => r?.id != null).map(r => [String(r.id), r]))
    for (const row of baru) {
      const src = row?.id != null ? lamaById.get(String(row.id)) : null
      if (!src) continue
      for (const k of kunci) {
        if (src[k] === undefined) continue
        if (lewatiId != null && String(row.id) === String(lewatiId)) continue
        if (pegawai || row[k] === undefined) row[k] = src[k]
      }
    }
  }
  pulihkanBaris(dbBaru.employees, dbLama.employees, ['pin', 'credId', 'sidikJariCreds', 'faceDescriptor'], pegawai ? isi.id : null)
  pulihkanBaris(dbBaru.customers, dbLama.customers, ['portalPinHash'], null)

  // Redaksi data rekan/HR (2027-01-02): field sensitif karyawan lain
  // yang absen di push dipulihkan; baris HR orang lain digabung utuh
  // supaya salinan terfilter tidak menghapusnya.
  if (pegawai) {
    pulihkanBaris(dbBaru.employees, dbLama.employees,
      ['username', 'baseSalary', 'allowance', 'phone', 'address',
       'emergencyName', 'emergencyPhone', 'emergencyRelation', 'idCardCode'], isi.id)
    const peranPush = peranPegawaiServer(dbLama, isi.id)
    if (peranPush !== 'manajer') {
      for (const k of ['tk_contracts', 'tk_expense_claims', 'tk_schedules', 'tk_timesheets']) {
        if (!Array.isArray(dbLama[k]) && !Array.isArray(dbBaru[k])) continue
        const orangLain = (Array.isArray(dbLama[k]) ? dbLama[k] : []).filter(r => String(r?.employeeId) !== String(isi.id))
        const milikPush = (Array.isArray(dbBaru[k]) ? dbBaru[k] : []).filter(r => String(r?.employeeId) === String(isi.id))
        dbBaru[k] = [...orangLain, ...milikPush]
      }
      if (dbLama.tk_leave_balances?.balances || dbBaru.tk_leave_balances?.balances) {
        const lamaBal = Array.isArray(dbLama.tk_leave_balances?.balances) ? dbLama.tk_leave_balances.balances : []
        const baruBal = Array.isArray(dbBaru.tk_leave_balances?.balances) ? dbBaru.tk_leave_balances.balances : []
        dbBaru.tk_leave_balances = {
          ...(dbLama.tk_leave_balances || {}),
          balances: [...lamaBal.filter(r => String(r?.employeeId) !== String(isi.id)),
            ...baruBal.filter(r => String(r?.employeeId) === String(isi.id))],
        }
      }
    }
  }
  // Kupon/gift card: push karyawan tidak bisa menghapus/membuat/
  // mengubah kode/saldo (pemakaian lewat /api/kupon coupon-redeem);
  // admin hanya kunci ABSEN yang dipulihkan.
  for (const k of KUNCI_KUPON) {
    if (pegawai) {
      if (dbLama[k] === undefined) delete dbBaru[k]
      else dbBaru[k] = JSON.parse(JSON.stringify(dbLama[k]))
    } else if (dbBaru[k] === undefined && dbLama[k] !== undefined) {
      dbBaru[k] = JSON.parse(JSON.stringify(dbLama[k]))
    }
  }
  // Absensi: gabung dengan yang tersimpan (lihat gabungAbsensiServer).
  // Admin pun digabung, bukan ditimpa utuh, supaya push dari perangkat
  // admin yang basi tidak menghapus check-in karyawan yang baru masuk.
  const gabung = gabungAbsensiServer(dbLama, dbBaru, pegawai ? isi.id : null)
  dbBaru.attendance = gabung.attendance
  dbBaru.deletedAttendance = gabung.deletedAttendance
  // Rekap bulanan angka saja digabung sama polanya: karyawan hanya
  // mendorong rekapnya sendiri, rekap orang lain dari server utuh.
  if (Array.isArray(dbLama.attendanceRekap) || Array.isArray(dbBaru.attendanceRekap))
    dbBaru.attendanceRekap = gabungRekapServer(dbLama.attendanceRekap, dbBaru.attendanceRekap, pegawai ? isi.id : null)
  // Pengajuan izin/cuti sama polanya: karyawan hanya menerima +
  // mendorong miliknya, keputusan admin (updatedAt terbaru) menang.
  {
    const byId = new Map()
    const waktu = r => Date.parse(r?.updatedAt || r?.decidedAt || r?.createdAt) || 0
    const masukkan = (r, dariPush) => {
      if (!r || r.id == null) return
      if (dariPush && pegawai && String(r.employeeId) !== String(isi.id)) return
      const ada = byId.get(String(r.id))
      if (!ada || waktu(r) > waktu(ada) || (waktu(r) === waktu(ada) && dariPush)) byId.set(String(r.id), r)
    }
    for (const r of Array.isArray(dbLama.tk_leaves) ? dbLama.tk_leaves : []) masukkan(r, false)
    for (const r of Array.isArray(dbBaru.tk_leaves) ? dbBaru.tk_leaves : []) masukkan(r, true)
    if (byId.size || Array.isArray(dbLama.tk_leaves)) dbBaru.tk_leaves = [...byId.values()]
  }
  // Tarif gaji per jabatan hanya admin yang mengubah.
  if (pegawai) {
    if (dbLama.tk_salaries === undefined) delete dbBaru.tk_salaries
    else dbBaru.tk_salaries = JSON.parse(JSON.stringify(dbLama.tk_salaries))
  } else if (dbBaru.tk_salaries === undefined && dbLama.tk_salaries !== undefined) {
    dbBaru.tk_salaries = JSON.parse(JSON.stringify(dbLama.tk_salaries))
  }
  // Retensi: penanda kedua sisi digabung (push karyawan tidak bisa
  // menghapus penanda); saldo lipatan karyawan dipertahankan utuh
  // dari server, admin digabung supaya tidak mundur oleh salinan
  // lama. Prune fisiknya langkah terakhir sebelum simpan
  // (dbAbsensiCloudSaja) sesudah rekonstruksi per peran.
  dbBaru.tk_retensi_penanda = gabungPenandaRetensi(dbLama.tk_retensi_penanda, dbBaru.tk_retensi_penanda)
  if (pegawai) {
    if (dbLama.tk_retensi_saldo === undefined) delete dbBaru.tk_retensi_saldo
    else dbBaru.tk_retensi_saldo = JSON.parse(JSON.stringify(dbLama.tk_retensi_saldo))
  } else {
    dbBaru.tk_retensi_saldo = gabungSaldoRetensi(dbLama.tk_retensi_saldo, dbBaru.tk_retensi_saldo)
  }
  return dbBaru
}

// --- Validasi kupon/gift card di server (cerminan server/index.js) ---
// Logika sama dengan validateCoupon/useGiftCard di src/lib/pos.js,
// termasuk menghormati penanda terhapus. Respons hanya memuat hasil
// kode yang ditanyakan, tidak pernah daftar kode lain.
const hariIniWib = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10)
function daftarAktif(db, dataKey, penandaKey) {
  const terhapus = new Set((Array.isArray(db?.[penandaKey]) ? db[penandaKey] : [])
    .filter(e => e?.id != null).map(e => String(e.id)))
  return (Array.isArray(db?.[dataKey]) ? db[dataKey] : []).filter(r => r && !terhapus.has(String(r.id)))
}
export function cekKuponServer(db, code, subtotal) {
  const clean = String(code || '').trim().toUpperCase()
  const c = daftarAktif(db, 'tk_coupons', 'tk_deleted_coupons')
    .find(x => String(x.code || '').trim().toUpperCase() === clean)
  if (!clean || !c) return { ok: false, message: 'Kupon tidak ditemukan.' }
  if (c.active === false) return { ok: false, message: 'Kupon sudah tidak aktif.' }
  if (c.expiresAt && hariIniWib() > String(c.expiresAt).slice(0, 10)) return { ok: false, message: 'Kupon sudah kedaluwarsa.' }
  if (c.usageLimit != null && (c.usedCount || 0) >= c.usageLimit) return { ok: false, message: 'Batas pakai kupon sudah habis.' }
  const sub = Math.max(0, Number(subtotal) || 0)
  if (sub < (c.minPurchase || 0)) return { ok: false, message: `Minimal belanja ${(c.minPurchase || 0).toLocaleString('id-ID')} untuk kupon ini.` }
  const discount = c.type === 'percent'
    ? Math.round(sub * (Number(c.value) || 0) / 100)
    : Math.min(Number(c.value) || 0, sub)
  if (discount <= 0) return { ok: false, message: 'Kupon tidak memberi potongan.' }
  return { ok: true, code: c.code, discount }
}
export function cekGiftServer(db, code) {
  const clean = String(code || '').trim().toUpperCase()
  const g = daftarAktif(db, 'tk_gift_cards', 'tk_deleted_gift_cards')
    .find(x => String(x.code || '').trim().toUpperCase() === clean)
  if (!clean || !g) return { ok: false, message: 'Gift card tidak ditemukan.' }
  if (g.active === false) return { ok: false, message: 'Gift card sudah tidak aktif.' }
  return { ok: true, code: g.code, balance: Math.max(0, Number(g.balance) || 0) }
}
// Tebus saat checkout: validasi ulang di server lalu catat pemakaian
// (usedCount +1, saldo gift berkurang) pada db yang akan disimpan
// pemanggil. Gagal satu = tidak ada yang berubah.
export function tebusKuponServer(db, { couponCode, giftCode, giftAmount, subtotal } = {}) {
  let coupon = null, gift = null, giftUsed = 0
  if (couponCode) {
    const hasil = cekKuponServer(db, couponCode, subtotal)
    if (!hasil.ok) return hasil
    coupon = hasil
  }
  if (giftCode && Number(giftAmount) > 0) {
    const hasil = cekGiftServer(db, giftCode)
    if (!hasil.ok) return hasil
    giftUsed = Math.min(hasil.balance, Math.round(Number(giftAmount)))
    if (giftUsed <= 0) return { ok: false, message: 'Saldo gift card sudah habis.' }
    gift = hasil
  }
  if (coupon) {
    const row = daftarAktif(db, 'tk_coupons', 'tk_deleted_coupons')
      .find(x => String(x.code || '').trim().toUpperCase() === String(couponCode).trim().toUpperCase())
    row.usedCount = (row.usedCount || 0) + 1
  }
  if (gift) {
    const row = daftarAktif(db, 'tk_gift_cards', 'tk_deleted_gift_cards')
      .find(x => String(x.code || '').trim().toUpperCase() === String(giftCode).trim().toUpperCase())
    row.balance = Math.max(0, (Number(row.balance) || 0) - giftUsed)
  }
  return { ok: true, couponDiscount: coupon?.discount || 0, giftUsed }
}



// --- Download arsip DARI DATABASE server (2027-01-02) ---
// Klien hanya mengirim kategori + rentang bulan + detail. Server
// membaca database segar sendiri, menurunkan identitas/role/cabang
// dari token terikat cv + baris karyawan tersimpan, memprune retensi
// di memori (read-only, tanpa simpan), lalu menyusun CSV daftar-putih.
// Field tamper body (db/peran/role/employeeId/branchId untuk
// non-admin) diabaikan total. Katalog+builder cerminan
// src/lib/retensiData.js — ubah bersamaan di api/_cloud-core.js dan
// server/index.js.
// --- Pusat Download/Arsip Data ---
// scope katalog: 'admin'/'manajer' = Admin utama saja di server
// (Manajer non-admin TIDAK mendapat scope manajer); 'sendiri' =
// karyawan hanya miliknya; 'cabang' = opname cabang sendiri. Kolom daftar putih eksplisit per koleksi:
// field rahasia/biometrik/kredensial/foto/lampiran tidak pernah masuk.
const KArsip = (key, label, kategori, scope, kolom, detail) =>
  ({ key, label, kategori, scope, kolom, detail: detail || null })
const KATALOG_ARSIP_SERVER = [
  KArsip('txs', 'Penjualan / POS', 'Penjualan', 'manajer',
    [['id', 'ID'], ['date', 'Tanggal'], ['cashier', 'Kasir'], ['branchName', 'Cabang'], ['customerName', 'Pelanggan'], ['method', 'Metode'], ['sub', 'Subtotal'], ['disc', 'Diskon produk'], ['couponCode', 'Kupon'], ['couponDiscount', 'Potongan kupon'], ['loyaltyPointsUsed', 'Poin dipakai'], ['loyaltyEarned', 'Poin diperoleh'], ['giftCardCode', 'Gift card'], ['giftCardAmount', 'Gift card dipakai'], ['tax', 'Pajak'], ['shippingCost', 'Ongkir'], ['total', 'Total'], ['hpp', 'HPP'], ['payLater', 'Bayar nanti'], ['tableName', 'Meja'], ['rentalId', 'Rental'], ['status', 'Status']],
    [['id', 'ID Transaksi'], ['productId', 'ID Produk'], ['name', 'Produk'], ['variantName', 'Varian'], ['qty', 'Qty'], ['price', 'Harga'], ['cost', 'Modal']]),
  KArsip('payments', 'Pembayaran POS', 'Penjualan', 'manajer',
    [['id', 'ID'], ['txId', 'ID Transaksi'], ['date', 'Tanggal'], ['method', 'Metode'], ['paid', 'Dibayar'], ['tendered', 'Diserahkan'], ['change', 'Kembalian']]),
  KArsip('tk_pos_returns', 'Retur Penjualan', 'Penjualan', 'manajer',
    [['id', 'ID'], ['date', 'Tanggal'], ['txId', 'ID Transaksi'], ['customerName', 'Pelanggan'], ['cashier', 'Kasir'], ['method', 'Metode'], ['reason', 'Alasan'], ['total', 'Total'], ['hpp', 'HPP layak'], ['hppDamaged', 'HPP rusak']],
    [['id', 'ID Retur'], ['productId', 'ID Produk'], ['name', 'Produk'], ['qty', 'Qty'], ['price', 'Harga'], ['condition', 'Kondisi']]),
  KArsip('tk_pos_sessions', 'Sesi Kasir', 'Penjualan', 'manajer',
    [['id', 'ID'], ['cashier', 'Kasir'], ['openedAt', 'Buka'], ['closedAt', 'Tutup'], ['openingCash', 'Modal awal'], ['cashSales', 'Penjualan tunai'], ['nonCashSales', 'Non-tunai'], ['totalSales', 'Total penjualan'], ['txCount', 'Jumlah transaksi'], ['expectedCash', 'Kas diharapkan'], ['countedCash', 'Kas dihitung'], ['difference', 'Selisih'], ['status', 'Status']]),
  KArsip('tk_pos_receivables', 'Piutang POS', 'Penjualan', 'manajer',
    [['id', 'ID'], ['txId', 'ID Transaksi'], ['customerName', 'Pelanggan'], ['cashier', 'Kasir'], ['total', 'Total'], ['paid', 'Dibayar'], ['status', 'Status'], ['createdAt', 'Dibuat'], ['paidAt', 'Lunas']]),
  KArsip('tk_online_orders', 'Pesanan Online', 'Penjualan', 'manajer',
    [['id', 'ID'], ['number', 'Nomor'], ['createdAt', 'Dibuat'], ['customerName', 'Pelanggan'], ['phone', 'HP'], ['address', 'Alamat'], ['courier', 'Kurir'], ['resi', 'Resi'], ['paymentMethod', 'Metode bayar'], ['subtotal', 'Subtotal'], ['discount', 'Diskon'], ['couponCode', 'Kupon'], ['shippingCost', 'Ongkir'], ['total', 'Total'], ['status', 'Status'], ['paidAt', 'Dibayar'], ['shippedAt', 'Dikirim'], ['completedAt', 'Selesai']],
    [['id', 'ID Pesanan'], ['productId', 'ID Produk'], ['name', 'Produk'], ['variantName', 'Varian'], ['qty', 'Qty'], ['price', 'Harga']]),
  KArsip('tk_held_orders', 'Tahan Order', 'Penjualan', 'manajer',
    [['id', 'ID'], ['createdAt', 'Dibuat'], ['customerName', 'Pelanggan'], ['note', 'Catatan']]),
  KArsip('tk_abandoned_carts', 'Keranjang Terbengkalai', 'Penjualan', 'manajer',
    [['id', 'ID'], ['createdAt', 'Dibuat'], ['customerName', 'Pelanggan'], ['phone', 'HP'], ['subtotal', 'Subtotal'], ['followedUp', 'Ditindaklanjuti'], ['source', 'Sumber']]),
  KArsip('rentals', 'Penyewaan', 'Penjualan', 'manajer',
    [['id', 'ID'], ['txId', 'ID Transaksi'], ['customerName', 'Pelanggan'], ['cashier', 'Kasir'], ['rentedAt', 'Disewa'], ['dueAt', 'Jatuh tempo'], ['returnedAt', 'Kembali'], ['days', 'Hari'], ['fee', 'Biaya'], ['deposit', 'Deposit'], ['fine', 'Denda'], ['total', 'Total'], ['status', 'Status']]),
  KArsip('reservations', 'Reservasi Marketplace', 'Penjualan', 'manajer',
    [['id', 'ID'], ['orderId', 'Order marketplace'], ['marketplace', 'Marketplace'], ['createdAt', 'Dibuat'], ['shippedAt', 'Dikirim'], ['receivedAt', 'Diterima'], ['cancelledAt', 'Batal'], ['gross', 'Bruto'], ['fee', 'Fee'], ['net', 'Diterima'], ['hpp', 'HPP'], ['status', 'Status']]),
  KArsip('tk_coupons', 'Kupon', 'Penjualan', 'admin',
    [['id', 'ID'], ['code', 'Kode'], ['type', 'Tipe'], ['value', 'Nilai'], ['minPurchase', 'Min. belanja'], ['expiresAt', 'Kedaluwarsa'], ['usedCount', 'Terpakai'], ['usageLimit', 'Kuota'], ['active', 'Aktif'], ['createdAt', 'Dibuat']]),
  KArsip('tk_gift_cards', 'Gift Card', 'Penjualan', 'admin',
    [['id', 'ID'], ['code', 'Kode'], ['balance', 'Saldo'], ['initialBalance', 'Saldo awal'], ['active', 'Aktif'], ['createdAt', 'Dibuat']]),
  KArsip('tk_loyalty', 'Saldo Poin Loyalitas', 'Penjualan', 'admin',
    [['customerId', 'ID Pelanggan'], ['customerName', 'Pelanggan'], ['points', 'Poin'], ['updatedAt', 'Diperbarui']]),
  KArsip('tk_crm_leads', 'Lead CRM', 'CRM & Dokumen', 'manajer',
    [['id', 'ID'], ['name', 'Nama'], ['phone', 'HP'], ['source', 'Sumber'], ['budget', 'Budget'], ['stage', 'Tahap'], ['status', 'Status'], ['note', 'Catatan'], ['createdAt', 'Dibuat'], ['campaignId', 'Kampanye']]),
  KArsip('tk_crm_opportunities', 'Peluang CRM', 'CRM & Dokumen', 'manajer',
    [['id', 'ID'], ['leadId', 'ID Lead'], ['name', 'Nama'], ['customerName', 'Pelanggan'], ['value', 'Nilai'], ['stage', 'Tahap'], ['status', 'Status'], ['createdAt', 'Dibuat']]),
  KArsip('tk_crm_activities', 'Aktivitas CRM', 'CRM & Dokumen', 'manajer',
    [['id', 'ID'], ['leadId', 'ID Lead'], ['opportunityId', 'ID Peluang'], ['type', 'Tipe'], ['title', 'Judul'], ['dueDate', 'Jatuh tempo'], ['done', 'Selesai'], ['createdAt', 'Dibuat']]),
  KArsip('tk_quotations', 'Quotation', 'CRM & Dokumen', 'manajer',
    [['id', 'ID'], ['number', 'Nomor'], ['date', 'Tanggal'], ['validUntil', 'Berlaku s.d.'], ['customerName', 'Pelanggan'], ['subtotal', 'Subtotal'], ['tax', 'Pajak'], ['total', 'Total'], ['status', 'Status'], ['salesOrderId', 'Sales Order']],
    [['id', 'ID Quotation'], ['productId', 'ID Produk'], ['name', 'Produk'], ['qty', 'Qty'], ['price', 'Harga']]),
  KArsip('tk_sales_orders', 'Sales Order', 'CRM & Dokumen', 'manajer',
    [['id', 'ID'], ['number', 'Nomor'], ['date', 'Tanggal'], ['customerName', 'Pelanggan'], ['source', 'Sumber'], ['quotationId', 'Quotation'], ['subtotal', 'Subtotal'], ['tax', 'Pajak'], ['total', 'Total'], ['dpAmount', 'DP'], ['status', 'Status'], ['deliveryStatus', 'Status kirim'], ['invoiceId', 'Invoice']],
    [['id', 'ID Sales Order'], ['productId', 'ID Produk'], ['name', 'Produk'], ['qty', 'Qty'], ['price', 'Harga'], ['deliveredQty', 'Terkirim']]),
  KArsip('tk_deliveries', 'Pengiriman', 'CRM & Dokumen', 'manajer',
    [['id', 'ID'], ['number', 'Nomor'], ['date', 'Tanggal'], ['salesOrderId', 'Sales Order'], ['customerName', 'Pelanggan'], ['status', 'Status'], ['note', 'Catatan']],
    [['id', 'ID Pengiriman'], ['productId', 'ID Produk'], ['name', 'Produk'], ['qty', 'Qty']]),
  KArsip('invoices', 'Invoice / Piutang', 'CRM & Dokumen', 'manajer',
    [['id', 'ID'], ['number', 'Nomor'], ['date', 'Tanggal'], ['dueDate', 'Jatuh tempo'], ['customer', 'Pelanggan'], ['desc', 'Keterangan'], ['total', 'Total'], ['dpAmount', 'DP'], ['dibayar', 'Dibayar'], ['sisa', 'Sisa'], ['status', 'Status'], ['salesOrderId', 'Sales Order']],
    [['id', 'ID Invoice'], ['date', 'Tanggal Bayar'], ['amount', 'Jumlah'], ['method', 'Metode'], ['note', 'Catatan']]),
  KArsip('tk_ar_followups', 'Follow-up Piutang', 'CRM & Dokumen', 'manajer',
    [['id', 'ID'], ['invoiceId', 'Invoice'], ['date', 'Tanggal'], ['method', 'Metode'], ['note', 'Catatan'], ['nextDate', 'Tindak lanjut berikutnya']]),
  KArsip('purchases', 'Pembelian / PO', 'Pembelian', 'manajer',
    [['id', 'ID'], ['number', 'Nomor'], ['date', 'Tanggal'], ['supplierName', 'Pemasok'], ['status', 'Status'], ['isDropship', 'Dropship'], ['salesOrderId', 'Sales Order'], ['rfqId', 'RFQ'], ['total', 'Total'], ['notes', 'Catatan']],
    [['id', 'ID PO'], ['productId', 'ID Produk'], ['name', 'Produk'], ['qty', 'Qty'], ['receivedQty', 'Diterima'], ['cost', 'Biaya']]),
  KArsip('tk_rfqs', 'RFQ', 'Pembelian', 'manajer',
    [['id', 'ID'], ['date', 'Tanggal'], ['sentDate', 'Terkirim'], ['status', 'Status'], ['notes', 'Catatan']]),
  KArsip('tk_receipts', 'Penerimaan Barang', 'Pembelian', 'manajer',
    [['id', 'ID'], ['poId', 'ID PO'], ['supplierName', 'Pemasok'], ['date', 'Tanggal'], ['total', 'Total'], ['note', 'Catatan']],
    [['id', 'ID Penerimaan'], ['productId', 'ID Produk'], ['name', 'Produk'], ['qty', 'Qty'], ['cost', 'Biaya']]),
  KArsip('tk_vendor_bills', 'Tagihan Pemasok / Utang', 'Pembelian', 'manajer',
    [['id', 'ID'], ['poId', 'ID PO'], ['supplierName', 'Pemasok'], ['date', 'Tanggal'], ['dueDate', 'Jatuh tempo'], ['subtotal', 'Subtotal'], ['ppn', 'PPN'], ['total', 'Total'], ['dibayar', 'Dibayar'], ['sisa', 'Sisa'], ['status', 'Status']],
    [['id', 'ID Tagihan'], ['date', 'Tanggal Bayar'], ['amount', 'Jumlah'], ['method', 'Metode']]),
  KArsip('tk_supplier_prices', 'Harga Pemasok', 'Pembelian', 'manajer',
    [['id', 'ID'], ['supplierName', 'Pemasok'], ['productName', 'Produk'], ['price', 'Harga'], ['minQty', 'Min. qty'], ['validUntil', 'Berlaku s.d.'], ['createdAt', 'Dibuat']]),
  KArsip('tk_journal', 'Jurnal Akuntansi', 'Keuangan & Stok', 'admin',
    [['id', 'ID Jurnal'], ['date', 'Tanggal'], ['memo', 'Memo'], ['ref', 'Ref'], ['source', 'Sumber'], ['account', 'Akun'], ['accountName', 'Nama Akun'], ['debit', 'Debit'], ['credit', 'Kredit']]),
  KArsip('expenses', 'Pengeluaran', 'Keuangan & Stok', 'manajer',
    [['id', 'ID'], ['at', 'Tanggal'], ['desc', 'Keterangan'], ['category', 'Kategori'], ['amount', 'Jumlah'], ['source', 'Sumber kas/bank'], ['account', 'Akun beban'], ['journalId', 'Jurnal']]),
  KArsip('tk_bank_statements', 'Mutasi Bank', 'Keuangan & Stok', 'admin',
    [['id', 'ID'], ['date', 'Tanggal'], ['desc', 'Keterangan'], ['debit', 'Debit'], ['credit', 'Kredit']]),
  KArsip('tk_bank_recon', 'Rekonsiliasi Bank', 'Keuangan & Stok', 'admin',
    [['id', 'ID'], ['statementId', 'ID Mutasi'], ['journalId', 'ID Jurnal'], ['matchedAt', 'Dicocokkan'], ['amount', 'Nominal cocok']]),
  KArsip('tk_stock_moves', 'Log Barang / Mutasi Stok', 'Keuangan & Stok', 'manajer',
    [['id', 'ID'], ['date', 'Tanggal'], ['productName', 'Produk'], ['variantName', 'Varian'], ['qty', 'Qty'], ['type', 'Tipe'], ['ref', 'Ref'], ['from', 'Dari'], ['to', 'Ke'], ['lotId', 'Lot'], ['user', 'Pengguna'], ['role', 'Role'], ['stockBefore', 'Stok lama'], ['stockAfter', 'Stok baru'], ['note', 'Catatan']]),
  KArsip('opname', 'Stock Opname', 'Keuangan & Stok', 'cabang',
    [['id', 'ID'], ['date', 'Tanggal'], ['productName', 'Produk'], ['branchName', 'Cabang'], ['systemStock', 'Stok sistem'], ['physicalStock', 'Fisik'], ['difference', 'Selisih'], ['employeeName', 'Karyawan'], ['employeeRole', 'Role']]),
  KArsip('tk_lots', 'Lot / Serial', 'Keuangan & Stok', 'manajer',
    [['id', 'ID'], ['productName', 'Produk'], ['lotNumber', 'Lot'], ['serial', 'Serial'], ['qty', 'Qty'], ['expiryDate', 'Kedaluwarsa'], ['warehouseId', 'Gudang'], ['locationId', 'Lokasi']]),
  KArsip('tk_boms', 'Bill of Materials', 'Produksi', 'manajer',
    [['id', 'ID'], ['productName', 'Produk'], ['name', 'Nama'], ['version', 'Versi'], ['active', 'Aktif'], ['createdAt', 'Dibuat'], ['updatedAt', 'Diubah']]),
  KArsip('tk_mos', 'Manufacturing Order', 'Produksi', 'manajer',
    [['id', 'ID'], ['code', 'Kode'], ['productName', 'Produk'], ['bomId', 'BoM'], ['qtyPlanned', 'Rencana'], ['qtyProduced', 'Dihasilkan'], ['dateStart', 'Mulai'], ['dateEnd', 'Selesai'], ['status', 'Status'], ['overhead', 'Overhead']],
    [['id', 'ID MO'], ['productId', 'ID Komponen'], ['name', 'Komponen'], ['qtyNeeded', 'Butuh'], ['qtyUsed', 'Terpakai'], ['unitCost', 'Biaya satuan']]),
  KArsip('tk_work_orders', 'Work Order', 'Produksi', 'manajer',
    [['id', 'ID'], ['moId', 'ID MO'], ['name', 'Nama'], ['sequence', 'Urutan'], ['workCenterId', 'Work center'], ['assignee', 'Penanggung'], ['status', 'Status'], ['hoursPlanned', 'Jam rencana'], ['hoursActual', 'Jam aktual'], ['rate', 'Tarif'], ['cost', 'Biaya'], ['startedAt', 'Mulai'], ['finishedAt', 'Selesai']]),
  KArsip('tk_leaves', 'Izin / Cuti', 'HR & Operasional', 'sendiri',
    [['id', 'ID'], ['employeeName', 'Karyawan'], ['type', 'Tipe'], ['startDate', 'Mulai'], ['endDate', 'Selesai'], ['days', 'Hari'], ['reason', 'Alasan'], ['status', 'Status'], ['createdAt', 'Diajukan'], ['decidedAt', 'Diputuskan'], ['decidedBy', 'Oleh']]),
  KArsip('tk_contracts', 'Kontrak Kerja', 'HR & Operasional', 'sendiri',
    [['id', 'ID'], ['employeeName', 'Karyawan'], ['type', 'Tipe'], ['startDate', 'Mulai'], ['endDate', 'Selesai'], ['baseSalary', 'Gaji pokok'], ['allowance', 'Tunjangan'], ['status', 'Status'], ['createdAt', 'Dibuat']]),
  KArsip('tk_expense_claims', 'Klaim Pengeluaran', 'HR & Operasional', 'sendiri',
    [['id', 'ID'], ['employeeName', 'Karyawan'], ['date', 'Tanggal'], ['desc', 'Keterangan'], ['category', 'Kategori'], ['amount', 'Jumlah'], ['note', 'Catatan'], ['status', 'Status'], ['createdAt', 'Diajukan'], ['decidedAt', 'Diputuskan'], ['paidAt', 'Dibayar'], ['jumlahLampiran', 'Jumlah lampiran']]),
  KArsip('slip_gaji', 'Rekap Slip Gaji (dari rekap absensi + kontrak)', 'HR & Operasional', 'sendiri',
    [['employeeName', 'Karyawan'], ['bulan', 'Bulan'], ['hadir', 'Hadir'], ['telat', 'Telat'], ['izin', 'Izin'], ['lemburJam', 'Lembur (jam)'], ['gajiPokok', 'Gaji pokok'], ['tunjangan', 'Tunjangan'], ['upahLembur', 'Upah lembur'], ['dendaTelat', 'Denda telat'], ['total', 'Total']]),
  KArsip('attendance', 'Absensi Terakhir per Karyawan (tanpa foto)', 'HR & Operasional', 'sendiri',
    [['id', 'ID'], ['employeeName', 'Karyawan'], ['employeeRole', 'Role'], ['date', 'Tanggal'], ['checkIn', 'Jam Masuk'], ['checkOut', 'Jam Pulang'], ['status', 'Status'], ['lateMinutes', 'Terlambat (menit)'], ['branchName', 'Cabang'], ['distIn', 'Jarak Masuk (meter)'], ['distOut', 'Jarak Pulang (meter)'], ['method', 'Metode'], ['note', 'Keterangan']]),
  KArsip('attendanceRekap', 'Rekap Bulanan Absensi (angka saja)', 'HR & Operasional', 'sendiri',
    [['employeeName', 'Karyawan'], ['bulan', 'Bulan'], ['hadir', 'Hadir'], ['telat', 'Telat'], ['izin', 'Izin'], ['lemburJam', 'Lembur (jam)'], ['jumlah', 'Jumlah']]),
  KArsip('tk_schedules.assignments', 'Jadwal Shift', 'HR & Operasional', 'sendiri',
    [['id', 'ID'], ['employeeName', 'Karyawan'], ['shiftName', 'Shift'], ['weekStart', 'Minggu mulai']]),
  KArsip('tk_recruitment.jobs', 'Lowongan', 'HR & Operasional', 'manajer',
    [['id', 'ID'], ['title', 'Judul'], ['department', 'Departemen'], ['salaryOffer', 'Gaji ditawarkan'], ['status', 'Status'], ['createdAt', 'Dibuat']]),
  KArsip('tk_recruitment.applicants', 'Pelamar', 'HR & Operasional', 'manajer',
    [['id', 'ID'], ['jobId', 'ID Lowongan'], ['name', 'Nama'], ['phone', 'HP'], ['stage', 'Tahap'], ['notes', 'Catatan'], ['createdAt', 'Dibuat']]),
  KArsip('tk_projects', 'Proyek', 'HR & Operasional', 'manajer',
    [['id', 'ID'], ['name', 'Nama'], ['owner', 'Pemilik'], ['deadline', 'Deadline'], ['status', 'Status'], ['desc', 'Keterangan'], ['createdAt', 'Dibuat']]),
  KArsip('tk_timesheets', 'Timesheet', 'HR & Operasional', 'sendiri',
    [['id', 'ID'], ['employeeName', 'Karyawan'], ['projectName', 'Proyek'], ['task', 'Tugas'], ['date', 'Tanggal'], ['hours', 'Jam'], ['note', 'Catatan']]),
  KArsip('tk_helpdesk', 'Helpdesk', 'HR & Operasional', 'manajer',
    [['id', 'ID'], ['reporter', 'Pelapor'], ['title', 'Judul'], ['priority', 'Prioritas'], ['desc', 'Keterangan'], ['status', 'Status'], ['date', 'Tanggal'], ['jumlahBalasan', 'Jumlah balasan']]),
  KArsip('tk_maintenance.history', 'Riwayat Perawatan', 'HR & Operasional', 'manajer',
    [['equipment', 'Peralatan'], ['location', 'Lokasi'], ['date', 'Tanggal'], ['note', 'Catatan']]),
  KArsip('tk_repairs', 'Perbaikan', 'HR & Operasional', 'manajer',
    [['id', 'ID'], ['item', 'Barang'], ['complaint', 'Keluhan'], ['customerName', 'Pelanggan'], ['cost', 'Biaya'], ['status', 'Status'], ['date', 'Tanggal']]),
  KArsip('tk_marketing', 'Kampanye Marketing', 'Marketing & Audit', 'manajer',
    [['id', 'ID'], ['name', 'Nama'], ['channel', 'Kanal'], ['budget', 'Budget'], ['status', 'Status'], ['createdAt', 'Dibuat']]),
  KArsip('tk_campaign_queue', 'Antrean Kirim Kampanye', 'Marketing & Audit', 'admin',
    [['id', 'ID'], ['campaignName', 'Kampanye'], ['channel', 'Kanal'], ['recipient', 'Penerima'], ['phone', 'HP'], ['email', 'Email'], ['status', 'Status'], ['createdAt', 'Dibuat'], ['sentAt', 'Terkirim']]),
  KArsip('tk_campaign_clicks', 'Klik Kampanye', 'Marketing & Audit', 'manajer',
    [['id', 'ID'], ['code', 'Kode kampanye'], ['at', 'Waktu']]),
  KArsip('tk_audit_log', 'Audit Log (isi database, parsial — audit lengkap di perangkat ini)', 'Marketing & Audit', 'admin',
    [['id', 'ID'], ['at', 'Waktu'], ['user', 'Pengguna'], ['role', 'Role'], ['action', 'Aksi'], ['entity', 'Entitas'], ['entityId', 'ID Entitas'], ['detail', 'Detail']]),
  KArsip('products', 'Produk & Stok Sekarang (master)', 'Master', 'manajer',
    [['id', 'ID'], ['sku', 'SKU'], ['name', 'Nama'], ['category', 'Kategori'], ['price', 'Harga'], ['buyPrice', 'Modal'], ['stock', 'Stok total'], ['damagedStock', 'Stok rusak'], ['minStock', 'Min. stok'], ['unit', 'Satuan'], ['active', 'Aktif']]),
  KArsip('employees', 'Karyawan (master, tanpa kredensial)', 'Master', 'admin',
    [['id', 'ID'], ['name', 'Nama'], ['username', 'Username'], ['role', 'Role'], ['branchName', 'Cabang'], ['hireDate', 'Tanggal masuk'], ['baseSalary', 'Gaji pokok'], ['allowance', 'Tunjangan'], ['active', 'Aktif']]),
  KArsip('customers', 'Pelanggan (master)', 'Master', 'manajer',
    [['id', 'ID'], ['name', 'Nama'], ['phone', 'HP'], ['email', 'Email'], ['address', 'Alamat'], ['note', 'Catatan']]),
  KArsip('suppliers', 'Pemasok (master)', 'Master', 'manajer',
    [['id', 'ID'], ['name', 'Nama'], ['contact', 'Kontak'], ['phone', 'HP'], ['email', 'Email'], ['address', 'Alamat']]),
  KArsip('branches', 'Cabang (master)', 'Master', 'manajer',
    [['id', 'ID'], ['name', 'Nama'], ['address', 'Alamat'], ['phone', 'HP'], ['lat', 'Lat'], ['lng', 'Lng'], ['radius', 'Radius'], ['active', 'Aktif']]),
]
const KATALOG_ARSIP_BY_KEY = new Map(KATALOG_ARSIP_SERVER.map(k => [k.key, k]))
const MASTER_ARSIP_SERVER = new Set(['products', 'employees', 'customers', 'suppliers', 'branches', 'tk_loyalty'])

function barisMentahArsip(db, key) {
  if (key === 'tk_schedules.assignments') return db?.tk_schedules?.assignments || []
  if (key === 'tk_recruitment.jobs') return db?.tk_recruitment?.jobs || []
  if (key === 'tk_recruitment.applicants') return db?.tk_recruitment?.applicants || []
  if (key === 'tk_maintenance.history')
    return daftarRetensi(db, 'tk_maintenance').flatMap(m => (m?.history || [])
      .map(h => ({ equipment: m?.name || m?.equipment || '', location: m?.location || '', date: h?.date, note: h?.note || h?.desc || '' })))
  return daftarRetensi(db, key)
}
function bulanBarisArsip(db, key, row, ctx) {
  const aturan = ATURAN_RETENSI[key]
  if (aturan) return bulanNilaiRetensi(aturan.tanggal(row, ctx))
  if (key === 'attendance') return bulanNilaiRetensi(row?.date || row?.checkIn)
  if (key === 'attendanceRekap') return BULAN_SAH_RETENSI.test(String(row?.bulan || '')) ? row.bulan : null
  if (key === 'payments') return bulanNilaiRetensi(row?.date)
  if (key === 'tk_schedules.assignments') return bulanNilaiRetensi(row?.weekStart)
  if (key.startsWith('tk_recruitment.')) return bulanNilaiRetensi(row?.createdAt)
  if (key === 'tk_maintenance.history') return bulanNilaiRetensi(row?.date)
  return null
}
function bolehArsipServer(katalog, adalahAdmin) {
  // Keputusan fail-closed (Security 2027-01-02): non-admin TERMASUK
  // Manajer hanya milik sendiri + opname cabang sendiri. Scope
  // 'manajer' katalog berarti Admin utama saja di server.
  if (adalahAdmin) return true
  return katalog.scope === 'sendiri' || katalog.scope === 'cabang'
}

// Bangun baris CSV satu koleksi. Scope ditegakkan di sini, bukan
// hanya UI. Bulan terhapus tidak ditawarkan; dokumen terbuka tua
// yang masih tersimpan tetap bisa diunduh.
function barisArsipServer(db, key, {
  bulanDari = null, bulanSampai = null, adalahAdmin = false,
  employeeId = null, branchId = null, sekarang = Date.now(), detail = false,
  filterEmployeeId = null,
} = {}) {
  const katalog = KATALOG_ARSIP_BY_KEY.get(key)
  if (!katalog || !bolehArsipServer(katalog, adalahAdmin)) return null
  if (!adalahAdmin && employeeId == null) return null
  const peran = adalahAdmin ? 'admin' : 'karyawan'
  const tersedia = daftarBulanRetensiData(sekarang)
  const mintaDari = BULAN_SAH_RETENSI.test(String(bulanDari || '')) ? bulanDari : tersedia[0]
  const mintaSampai = BULAN_SAH_RETENSI.test(String(bulanSampai || '')) ? bulanSampai : tersedia[tersedia.length - 1]
  const [mLo, mHi] = mintaDari <= mintaSampai ? [mintaDari, mintaSampai] : [mintaSampai, mintaDari]
  const master = MASTER_ARSIP_SERVER.has(key)
  if (!master && (mHi < tersedia[0] || mLo > tersedia[tersedia.length - 1]))
    return { kolom: detail && katalog.detail ? katalog.detail : katalog.kolom, baris: [], label: katalog.label }
  const lo = mLo < tersedia[0] ? tersedia[0] : mLo
  const hi = mHi > tersedia[tersedia.length - 1] ? tersedia[tersedia.length - 1] : mHi
  const ctx = konteksRetensi(db, sekarang)
  const nama = (list, id) => (list || []).find(r => String(r?.id) === String(id))?.name || ''
  // Proyeksi daftar putih sejak awal: objek baris hanya memuat kolom
  // katalog — field rahasia tidak pernah ikut objek.
  const perkaya = (row, kolom) => {
    const out = { ...row }
    // Nama karyawan/cabang dari master, bukan teks di baris (bisa
    // dipalsukan push lama); nama produk/pelanggan/pemasok hanya
    // diisi bila kosong karena baris historis sah membawanya.
    if (out.employeeId != null) {
      const emp = [...(db?.employees || []), ...(db?.deletedEmployees || [])]
        .find(r => String(r?.id) === String(out.employeeId))
      if (emp) { out.employeeName = emp.name || ''; out.employeeRole = emp.role || '' }
      else if (out.employeeName == null) out.employeeName = ''
    }
    if (out.branchId != null) out.branchName = nama(db?.branches, out.branchId)
    if (out.customerName == null && out.customerId != null) out.customerName = nama(db?.customers, out.customerId)
    if (out.supplierName == null && out.supplierId != null) out.supplierName = nama(db?.suppliers, out.supplierId)
    if (out.productName == null && out.productId != null) out.productName = nama(db?.products, out.productId)
    if (key === 'invoices') { out.dibayar = angkaRetensi(out.total) - sisaInvoiceRetensi(row); out.sisa = sisaInvoiceRetensi(row); if (!out.date) out.date = out.at }
    if (key === 'tk_vendor_bills') { out.dibayar = angkaRetensi(out.total) - sisaBillRetensi(row); out.sisa = sisaBillRetensi(row) }
    if (key === 'tk_expense_claims') out.jumlahLampiran = Array.isArray(row?.attachments) ? row.attachments.length : 0
    if (key === 'tk_helpdesk') out.jumlahBalasan = Array.isArray(row?.replies) ? row.replies.length : 0
    if (key === 'tk_schedules.assignments')
      out.shiftName = (db?.tk_schedules?.shifts || []).find(s => String(s?.id) === String(row?.shiftId))?.name || ''
    // Opname cabang untuk non-admin: nama/role karyawan pelaku tidak
    // ikut (bisa membocorkan nama rekan/manajer ke crew cabang sama).
    if (key === 'opname' && peran !== 'admin') { out.employeeName = ''; out.employeeRole = '' }
    const proyeksi = {}
    for (const [k] of kolom) if (out[k] !== undefined) proyeksi[k] = out[k]
    return proyeksi
  }
  const milikSendiri = row => {
    if (peran === 'admin') return true
    if (katalog.scope === 'cabang')
      return branchId != null && String(row?.branchId) === String(branchId)
    if (key === 'tk_timesheets') return row?.employeeId != null && String(row.employeeId) === String(employeeId)
    return String(row?.employeeId) === String(employeeId)
  }
  let mentah
  if (key === 'slip_gaji') {
    mentah = barisSlipGajiArsip(db, lo, hi, peran, employeeId)
  } else if (key === 'tk_journal') {
    mentah = daftarRetensi(db, 'tk_journal').flatMap(e => (e?.lines || [])
      .map(l => ({ id: e.id, date: e.date, memo: e.memo, ref: e.ref, source: e.source, account: l?.account, accountName: l?.accountName, debit: l?.debit, credit: l?.credit })))
  } else {
    mentah = barisMentahArsip(db, key)
  }
  const dalamRentang = row => {
    if (master) return true
    const bulan = key === 'slip_gaji' ? row?.bulan : bulanBarisArsip(db, key, row, ctx)
    if (!bulan) return peran === 'admin'
    if (bulan >= lo && bulan <= hi) return true
    const aturan = ATURAN_RETENSI[key]
    return aturan ? !aturan.tertutup(row, ctx, db) : false
  }
  const saringKaryawan = r => !(adalahAdmin && filterEmployeeId != null
    && ['attendance', 'attendanceRekap', 'slip_gaji'].includes(key))
    || String(r?.employeeId) === String(filterEmployeeId)
  const terpilih = mentah.filter(r => r && typeof r === 'object' && milikSendiri(r) && saringKaryawan(r) && dalamRentang(r))
  if (detail && katalog.detail) {
    const baris = []
    for (const row of terpilih) {
      const mentahItems = row.items || row.lines || row.payments || row.components || []
      const items = Array.isArray(mentahItems) ? mentahItems.filter(it => it && typeof it === 'object' && !Array.isArray(it)) : []
      for (const it of items) baris.push(perkaya({ ...it, id: row.id }, katalog.detail))
    }
    return { kolom: katalog.detail, baris, label: katalog.label }
  }
  return { kolom: katalog.kolom, baris: terpilih.map(r => perkaya(r, katalog.kolom)), label: katalog.label }
}

function barisSlipGajiArsip(db, lo, hi, peran, employeeId) {
  const rules = db?.tk_overtime_rules || {}
  const rates = db?.tk_salaries || {}
  const contracts = daftarRetensi(db, 'tk_contracts')
  const out = []
  for (const emp of daftarRetensi(db, 'employees')) {
    if (emp?.active === false) continue
    if (peran !== 'admin' && String(emp.id) !== String(employeeId)) continue
    const kontrak = contracts.find(c => String(c?.employeeId) === String(emp.id)
      && statusRetensi(c) !== 'berakhir' && (!c?.endDate || String(c.endDate) >= tanggalJakartaRetensi()))
    for (const rekap of daftarRetensi(db, 'attendanceRekap')) {
      if (String(rekap?.employeeId) !== String(emp.id)) continue
      if (!rekap?.bulan || rekap.bulan < lo || rekap.bulan > hi) continue
      const hadir = angkaRetensi(rekap.hadir), telat = angkaRetensi(rekap.telat)
      const lemburJam = angkaRetensi(rekap.lemburJam)
      const gajiPokok = kontrak ? angkaRetensi(kontrak.baseSalary)
        : hadir * angkaRetensi(rates[emp.role] ?? 100000)
      const tunjangan = kontrak ? angkaRetensi(kontrak.allowance) : 0
      const tarifLembur = Number(rules.ratePerHour) > 0 ? Number(rules.ratePerHour)
        : Math.round((kontrak ? angkaRetensi(kontrak.baseSalary) : gajiPokok) / 173
          * (Number(rules.multiplier) || 1.5))
      const upahLembur = Math.round(lemburJam * tarifLembur)
      const dendaTelat = telat * angkaRetensi(rules.lateFine ?? 10000)
      out.push({
        employeeId: emp.id, employeeName: emp.name || '', bulan: rekap.bulan,
        hadir, telat, izin: angkaRetensi(rekap.izin), lemburJam,
        gajiPokok, tunjangan, upahLembur, dendaTelat,
        total: gajiPokok + tunjangan + upahLembur - dendaTelat,
      })
    }
  }
  return out.sort((a, b) => a.bulan.localeCompare(b.bulan) || a.employeeName.localeCompare(b.employeeName))
}

// CSV Excel Indonesia: BOM, pemisah ';', desimal koma, sanitasi
// formula-injection.
function selCsvArsip(v) {
  if (v === null || v === undefined) return ''
  if (typeof v === 'object') return ''
  if (typeof v === 'number' && !Number.isFinite(v)) return ''
  let s = typeof v === 'number' ? String(v).replace('.', ',')
    : typeof v === 'boolean' ? (v ? 'Ya' : 'Tidak') : String(v)
  if (/^data:[^;,]*;base64,/i.test(s.trim())) return ''
  if (s.length > 2000) s = s.slice(0, 2000)
  if (!/^-?\d+(,\d+)?$/.test(s.trim()) && /^[\s\uFEFF]*[=+\-@|%]/.test(s)) s = "'" + s
  return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}
function csvArsipServer(baris, kolom) {
  const kepala = (kolom || []).map(([, h]) => selCsvArsip(h)).join(';')
  const isi = (baris || []).map(r => (kolom || []).map(([k]) => selCsvArsip(r?.[k])).join(';'))
  return '\uFEFF' + [kepala, ...isi].join('\r\n') + '\r\n'
}
function namaFileArsipServer(key, bulanDari, bulanSampai, detail = false) {
  const rentang = bulanDari === bulanSampai ? bulanDari : `${bulanDari}-sd-${bulanSampai}`
  return `arsip-${key.replace(/[^a-z0-9]+/gi, '-')}-${rentang}${detail ? '-detail' : ''}.csv`
}

// Identitas download dari token + database segar. Null = tolak.
// Pelanggan tidak pernah sampai sini (403 di handler/proses).
export function identitasArsipServer(db, isi) {
  if (!db || !isi) return null
  if (isi.peran === 'admin') {
    if (db.settings?.adminMustChangePin === true) return null
    return { adalahAdmin: true, employeeId: null, branchId: null, peranServer: 'admin' }
  }
  if (isi.peran !== 'pegawai') return null
  const peranServer = peranPegawaiServer(db, isi.id)
  if (!peranServer) return null
  const emp = (db.employees || []).find(e => String(e?.id) === String(isi.id))
  if (!emp || emp.mustChangePin === true) return null
  return {
    adalahAdmin: false, employeeId: isi.id, peranServer,
    branchId: cabangSendiriServer(db, isi.id)?.id ?? null,
  }
}

const MAKS_CSV_ARSIP_BYTES = 8 * 1024 * 1024
const MAKS_BARIS_ARSIP = 200000
// Rate limit download per akun+IP. 180/menit: jauh di atas pemakaian
// UI (satu kategori per klik), menahan panen massal beruntun.
const downloadArsipBuckets = new Map()
export function bolehDownloadArsip(isi, ip = '') {
  const k = `${isi?.peran}|${isi?.id}|${ip}`
  const now = Date.now()
  let b = downloadArsipBuckets.get(k)
  if (!b || now - b.mulai >= 60 * 1000) { b = { mulai: now, n: 0 }; downloadArsipBuckets.set(k, b) }
  b.n += 1
  if (downloadArsipBuckets.size > 5000) downloadArsipBuckets.clear()
  return b.n <= 180
}

// Info katalog dari database: hanya kategori yang boleh peran itu,
// hitungan baris berscope dari database segar terprune di memori.
export function prosesInfoArsipServer(dbMentah, isi, sekarang = Date.now()) {
  if (isi?.peran === 'pelanggan') return { status: 403, body: { error: 'Akun pelanggan tidak boleh mengunduh arsip.' } }
  const idn = identitasArsipServer(dbMentah, isi)
  if (!idn) return { status: 401, body: { error: 'Sesi tidak sah — login ulang lewat portal.' } }
  const db = dbAbsensiCloudSaja(dbMentah)
  const bulanTersedia = daftarBulanRetensiData(sekarang)
  const ctx = konteksRetensi(db, sekarang)
  const katalog = []
  for (const k of KATALOG_ARSIP_SERVER) {
    if (!bolehArsipServer(k, idn.adalahAdmin)) continue
    const hasil = barisArsipServer(db, k.key, {
      bulanDari: bulanTersedia[0], bulanSampai: bulanTersedia[bulanTersedia.length - 1],
      adalahAdmin: idn.adalahAdmin, employeeId: idn.employeeId, branchId: idn.branchId, sekarang,
    })
    const entri = {
      key: k.key, label: k.label, kategori: k.kategori, scope: k.scope,
      detail: Boolean(k.detail), master: MASTER_ARSIP_SERVER.has(k.key),
      baris: hasil?.baris.length ?? 0,
    }
    if (idn.adalahAdmin) {
      let rows = k.key === 'slip_gaji'
        ? barisSlipGajiArsip(db, bulanTersedia[0], bulanTersedia[bulanTersedia.length - 1], 'admin', null)
        : barisMentahArsip(db, k.key)
      let terbukaTua = 0, tanpaTanggal = 0
      for (const row of rows || []) {
        if (!row || typeof row !== 'object') continue
        const bulan = k.key === 'slip_gaji' ? row?.bulan : bulanBarisArsip(db, k.key, row, ctx)
        if (!bulan && !MASTER_ARSIP_SERVER.has(k.key)) tanpaTanggal++
        else if (bulan && bulan < bulanTersedia[0]) terbukaTua++
      }
      entri.terbukaTua = terbukaTua
      entri.tanpaTanggal = tanpaTanggal
    }
    katalog.push(entri)
  }
  return {
    status: 200,
    body: {
      ok: true, sumber: 'database', diambilPada: new Date(sekarang).toISOString(),
      bulanTersedia, katalog,
    },
  }
}

// Satu kategori per permintaan. Rentang wajib sah + di dalam retensi
// 3 bulan Asia/Jakarta menurut jam server; di luar = 400 (tidak
// dipotong/ditukar diam-diam). Master tetap wajib rentang sah dan
// dilabeli master (bulan tidak menyaring isinya).
export function prosesDownloadArsipServer(dbMentah, isi, body = {}, sekarang = Date.now()) {
  if (isi?.peran === 'pelanggan') return { status: 403, body: { error: 'Akun pelanggan tidak boleh mengunduh arsip.' } }
  const idn = identitasArsipServer(dbMentah, isi)
  if (!idn) return { status: 401, body: { error: 'Sesi tidak sah — login ulang lewat portal.' } }
  const key = typeof body?.key === 'string' ? body.key : ''
  const katalog = KATALOG_ARSIP_BY_KEY.get(key)
  if (!katalog) return { status: 400, body: { error: 'Kategori download tidak dikenal.' } }
  if (body.detail !== undefined && typeof body.detail !== 'boolean')
    return { status: 400, body: { error: 'Detail harus boolean.' } }
  const detail = body.detail === true
  if (detail && !katalog.detail)
    return { status: 400, body: { error: 'Kategori ini tidak punya detail item.' } }
  const bulanTersedia = daftarBulanRetensiData(sekarang)
  const { bulanDari, bulanSampai } = body
  if (!BULAN_SAH_RETENSI.test(String(bulanDari || '')) || !BULAN_SAH_RETENSI.test(String(bulanSampai || ''))
    || bulanDari > bulanSampai
    || bulanDari < bulanTersedia[0] || bulanSampai > bulanTersedia[bulanTersedia.length - 1])
    return { status: 400, body: { error: `Rentang bulan harus di dalam retensi ${bulanTersedia[0]} s.d. ${bulanTersedia[bulanTersedia.length - 1]}.` } }
  if (!bolehArsipServer(katalog, idn.adalahAdmin))
    return { status: 403, body: { error: 'Kategori ini bukan untuk peran Anda.' } }
  // Filter per karyawan HANYA Admin utama + hanya absensi/rekap/slip.
  // employeeId kiriman non-admin diabaikan total (scope dari token).
  const filterEmployeeId = idn.adalahAdmin
    && (typeof body.employeeId === 'string' || typeof body.employeeId === 'number')
    && String(body.employeeId).length <= 200 && String(body.employeeId) !== ''
    ? body.employeeId : null
  const db = dbAbsensiCloudSaja(dbMentah)
  const hasil = barisArsipServer(db, key, {
    bulanDari, bulanSampai, adalahAdmin: idn.adalahAdmin,
    employeeId: idn.employeeId, branchId: idn.branchId, sekarang, detail, filterEmployeeId,
  })
  if (!hasil) return { status: 403, body: { error: 'Kategori ini bukan untuk peran Anda.' } }
  if (hasil.baris.length > MAKS_BARIS_ARSIP)
    return { status: 413, body: { error: 'Arsip terlalu besar. Persempit rentang bulan.' } }
  const csv = csvArsipServer(hasil.baris, hasil.kolom)
  if (Buffer.byteLength(csv, 'utf8') > MAKS_CSV_ARSIP_BYTES)
    return { status: 413, body: { error: 'Arsip terlalu besar. Persempit rentang bulan.' } }
  return {
    status: 200,
    body: {
      ok: true, sumber: 'database', diambilPada: new Date(sekarang).toISOString(),
      key, label: katalog.label, kategori: katalog.kategori, scope: katalog.scope,
      master: MASTER_ARSIP_SERVER.has(key), bulanDari, bulanSampai, detail,
      jumlahBaris: hasil.baris.length,
      namaFile: namaFileArsipServer(key, bulanDari, bulanSampai, detail),
      ...(key === 'attendance'
        ? { cakupan: 'absensi terakhir per karyawan (tanpa foto)', lengkap: false } : {}),
      csv,
    },
  }
}

// --- rate limit: umum 120/menit/IP + kunci login per IP+user dan
// global per user (TKS-C1-F3) ---
const rateBuckets = new Map()
const gagalLogin = new Map()
function clientIp(req) {
  // x-forwarded-for hanya dipercaya bila TRUST_PROXY=1 (di belakang
  // reverse proxy tepercaya yang menimpa/menambah header itu dan
  // port server tidak terekspos langsung); yang diambil entri
  // TERAKHIR (ditambahkan proxy), bukan entri pertama yang bisa
  // ditulis klien. Tanpa itu IP = alamat socket langsung.
  if (TRUST_PROXY === '1' || TRUST_PROXY === 'true') {
    const fwd = req.headers['x-forwarded-for']
    const parts = typeof fwd === 'string' ? fwd.split(',').map(x => x.trim()).filter(Boolean) : []
    if (parts.length) return parts[parts.length - 1]
  }
  return req.socket?.remoteAddress || 'unknown'
}
function hitBucket(ip) {
  const now = Date.now(), windowMs = 60 * 1000
  if (rateBuckets.size > 1000) for (const [k, b] of rateBuckets) if (now - b.mulai >= windowMs) rateBuckets.delete(k)
  let b = rateBuckets.get(ip)
  if (!b || now - b.mulai >= windowMs) { b = { mulai: now, n: 0 }; rateBuckets.set(ip, b) }
  b.n += 1
  return b.n <= 120
}
const kunciIp = (req, u) => `${clientIp(req)}|${u}`
const kunciGlobal = u => `global|${u}`
const terkunci = k => { const r = gagalLogin.get(k); return Boolean(r && r.sampai > Date.now()) }
// Per IP+username 5 gagal = kunci 15 menit; global per username
// 10 gagal = kunci 30 menit, supaya rotasi IP/header tidak membuka
// tebak PIN tanpa batas.
const loginTerkunci = (req, u) => terkunci(kunciIp(req, u)) || terkunci(kunciGlobal(u))
function catatSatu(k, ambang, kunciMs) {
  const rec = gagalLogin.get(k) || { n: 0, sampai: 0, mulai: Date.now() }
  if (Date.now() - rec.mulai > 15 * 60 * 1000 && rec.sampai <= Date.now()) { rec.n = 0; rec.mulai = Date.now() }
  rec.n += 1
  if (rec.n >= ambang) rec.sampai = Date.now() + kunciMs
  gagalLogin.set(k, rec)
}
function catatGagalLogin(req, u) {
  catatSatu(kunciIp(req, u), 5, 15 * 60 * 1000)
  catatSatu(kunciGlobal(u), 10, 30 * 60 * 1000)
  if (gagalLogin.size > 5000) gagalLogin.clear()
}
function bersihkanGagalLogin(req, u) {
  gagalLogin.delete(kunciIp(req, u))
  gagalLogin.delete(kunciGlobal(u))
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0; let tooBig = false
    req.on('data', chunk => {
      if (tooBig) return
      size += chunk.length
      if (size > MAX_BODY_BYTES) { tooBig = true; reject(Object.assign(new Error('Body melebihi 10 MB'), { code: 'BODY_TOO_LARGE' })); req.destroy(); return }
      chunks.push(chunk)
    })
    req.on('end', () => { if (!tooBig) resolve(Buffer.concat(chunks).toString('utf8')) })
    req.on('error', reject)
  })
}
async function bacaJson(req) {
  const raw = await readBody(req)
  if (!raw) return {}
  return JSON.parse(raw)
}

export function buatServer(poolOverride) {
  // Pool malas: koneksi dicoba saat query pertama; server tetap start
  // walau MySQL belum jalan (health publik tetap {ok:true}).
  const pool = poolOverride || mysql.createPool({
    host: MYSQL_HOST, port: Number(MYSQL_PORT), user: MYSQL_USER,
    password: MYSQL_PASSWORD, database: MYSQL_DATABASE,
    waitForConnections: true, connectionLimit: 5, connectTimeout: 5000,
  })

  async function tarikDb() {
    const [rows] = await pool.query('SELECT data FROM kv_store WHERE `key` = ?', [DB_KEY])
    if (!rows.length) return null
    let data = rows[0].data
    if (typeof data === 'string') { try { data = JSON.parse(data) } catch { return null } }
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null
  }
  async function simpanDb(db) {
    const json = JSON.stringify(db)
    await pool.query(
      'INSERT INTO kv_store (`key`, data) VALUES (?, ?) ON DUPLICATE KEY UPDATE data = ?',
      [DB_KEY, json, json],
    )
  }
  // Seed pertama tanpa token: hanya bila baris belum ada (INSERT IGNORE
  // kalah balapan = sudah terisi) atau baris ada tapi kosong {}.
  async function seedPertama(db) {
    const json = JSON.stringify(dbAbsensiCloudSaja(db))
    const [ins] = await pool.query('INSERT IGNORE INTO kv_store (`key`, data) VALUES (?, ?)', [DB_KEY, json])
    if (ins.affectedRows > 0) return true
    const [upd] = await pool.query(
      "UPDATE kv_store SET data = ? WHERE `key` = ? AND (data IS NULL OR JSON_LENGTH(data) = 0)",
      [json, DB_KEY],
    )
    return upd.affectedRows > 0
  }

  const server = http.createServer(async (req, res) => {
    const method = req.method || 'GET'
    const origin = req.headers.origin
    let path = '/'
    try { path = new URL(req.url || '/', 'http://localhost').pathname } catch { path = req.url || '/' }
    const cors = () => {
      if (origin && ALLOWED_ORIGINS.includes(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin)
        res.setHeader('Vary', 'Origin')
      }
    }
    const kirim = (status, obj) => {
      cors()
      const body = JSON.stringify(obj)
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(body),
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      })
      res.end(body)
      console.log(`${new Date().toISOString()} ${method} ${path} ${status}`)
      return status
    }

    if (method === 'OPTIONS') {
      if (origin && ALLOWED_ORIGINS.includes(origin)) {
        cors()
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
        res.setHeader('Access-Control-Max-Age', '86400')
      }
      res.writeHead(204); res.end()
      return
    }
    if (!path.startsWith('/api/')) return kirim(404, { error: 'Tidak ditemukan' })
    if (!hitBucket(clientIp(req))) {
      res.setHeader('Retry-After', '60')
      return kirim(429, { error: 'Terlalu banyak permintaan, coba lagi nanti.' })
    }

    try {
      if (method === 'GET' && path === '/api/health') {
        // Publik: hanya {ok:true}, status database tidak bocor.
        const isiHealth = isiToken(req)
        if (!isiHealth) return kirim(200, { ok: true })
        const dbHealth = await tarikDb().catch(() => null)
        if (dbHealth && !tokenSahUntukDb(isiHealth, dbHealth)) return kirim(200, { ok: true })
        let db = 'error'
        try { await pool.query('SELECT 1'); db = 'ok' } catch { db = 'error' }
        return kirim(200, { ok: true, db })
      }
      if (method === 'GET' && path === '/api/db') {
        const db = await tarikDb()
        const isi = isiToken(req)
        if (isi?.peran === 'pelanggan') {
          const cust = (db?.customers || []).find(c => c.id === isi.id)
          return cust && tokenSahUntukDb(isi, db)
            ? kirim(200, { portal: dataPortal(db, cust) })
            : kirim(401, { error: 'Sesi portal tidak sah.' })
        }
        // Token yang pemiliknya sudah dihapus/PIN-nya diganti turun
        // jadi subset publik, sama seperti token kedaluwarsa.
        if (tokenSahUntukDb(isi, db))
          return kirim(200, { db: isi.peran === 'admin' ? dbAbsensiCloudSaja(db) : dbUntukPegawai(db, isi.id) })
        return kirim(200, { db: subsetPublik(db), publik: true })
      }
      if (method !== 'POST') return kirim(404, { error: 'Endpoint tidak ditemukan' })
      let body
      try { body = await bacaJson(req) } catch (e) {
        return kirim(e.code === 'BODY_TOO_LARGE' ? 413 : 400,
          { error: e.code === 'BODY_TOO_LARGE' ? 'Body melebihi batas 10 MB' : 'Body JSON tidak valid' })
      }

      if (path === '/api/login' && (body.action === 'sidik-tantangan' || body.action === 'sidik-login')) {
        if (loginTerkunci(req, 'sidik-jari'))
          return kirim(429, { error: 'Terlalu banyak percobaan login. Coba lagi dalam 15 menit.' })
        if (body.action === 'sidik-tantangan')
          return kirim(200, buatTantanganSidik(rahasiaSesi()))
        const dbSidik = await tarikDb()
        if (!dbSidik || !Object.keys(dbSidik).length) return kirim(404, { error: 'Server MySQL masih kosong.' })
        const pemilik = verifikasiLoginSidik(dbSidik, rahasiaSesi(), body)
        if (!pemilik) {
          catatSatu(kunciIp(req, 'sidik-jari'), 5, 15 * 60 * 1000)
          return kirim(401, { error: 'Sidik jari tidak dikenal atau tidak sah. Masuk dengan username dan PIN, lalu daftarkan sidik jari di Pengaturan.' })
        }
        bersihkanGagalLogin(req, 'sidik-jari')
        return kirim(200, pemilik.peran === 'admin'
          ? { db: dbAbsensiCloudSaja(dbSidik), token: buatToken('admin', 'admin', rahasiaSesi(), dbSidik), peran: 'admin' }
          : { db: dbUntukPegawai(dbSidik, pemilik.id), token: buatToken('pegawai', pemilik.id, rahasiaSesi(), dbSidik), peran: 'pegawai', employeeId: pemilik.id, nama: pemilik.emp?.name || '' })
      }

      if (path === '/api/login') {
        const username = String(body.username || '').trim().toLowerCase()
        if (loginTerkunci(req, username))
          return kirim(429, { error: 'Terlalu banyak percobaan login. Coba lagi dalam 15 menit.' })
        const db = await tarikDb()
        if (!db || !Object.keys(db).length) return kirim(404, { error: 'Server MySQL masih kosong.' })
        const salt = db.settings?.pinSalt || ''
        const adminUser = String(db.settings?.adminUsername || 'admin').toLowerCase()
        if (username !== '' && username === adminUser) {
          if (db.settings?.adminMustChangePin === true || !pinCocok(db.settings?.adminPinHash || db.settings?.adminPin, body.pin, salt)) {
            catatGagalLogin(req, username)
            return kirim(401, { error: 'Username atau PIN tidak cocok.' })
          }
          bersihkanGagalLogin(req, username)
          return kirim(200, { db: dbAbsensiCloudSaja(db), token: buatToken('admin', 'admin', rahasiaSesi(), db), peran: 'admin' })
        }
        const kandidat = username === '' ? [] : (db.employees || []).filter(e => e && String(e.id) !== 'admin' && e.kategori !== 'Admin'
          && e.active !== false && !(db.deletedEmployees || []).some(x => String(x?.id) === String(e.id))
          && String(e.username || '').toLowerCase() === username)
        const emp = kandidat.length === 1 ? kandidat[0] : null
        if (!emp || !pinCocok(emp.pin, body.pin, salt)) {
          catatGagalLogin(req, username)
          return kirim(401, { error: 'Username atau PIN tidak cocok.' })
        }
        bersihkanGagalLogin(req, username)
        return kirim(200, { db: dbUntukPegawai(db, emp.id), token: buatToken('pegawai', emp.id, rahasiaSesi(), db), peran: 'pegawai' })
      }

      if (path === '/api/portal' && body.action === 'portal-login') {
        const phone = digitHp(body.phone)
        const kunci = `portal|${phone}`
        if (loginTerkunci(req, kunci)) return kirim(429, { error: 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.' })
        const db = await tarikDb()
        if (!db) return kirim(404, { error: 'Server MySQL masih kosong.' })
        const cust = (db.customers || []).find(c => digitHp(c.phone) === phone && phone.length >= 9)
        if (!cust?.portalPinHash || !pinCocok(cust.portalPinHash, body.pin, db.settings?.pinSalt || '')) {
          catatGagalLogin(req, kunci)
          return kirim(401, { error: 'Nomor HP atau PIN salah.' })
        }
        bersihkanGagalLogin(req, kunci)
        return kirim(200, { token: buatToken('pelanggan', cust.id, rahasiaSesi(), db), portal: dataPortal(db, cust) })
      }

      if (path === '/api/db') {
        if (!body.db || typeof body.db !== 'object' || Array.isArray(body.db))
          return kirim(400, { error: 'Body harus berupa { db: <objek> }' })
        const isi = isiToken(req)
        if (!isi) {
          // Seed pertama saja: server kosong + data membawa PIN admin.
          if (!body.db.settings?.adminPinHash)
            return kirim(401, { error: 'Sesi tidak sah — masuk lewat portal. Seed pertama hanya dari perangkat admin yang PIN-nya sudah diatur.' })
          if (await seedPertama(body.db)) return kirim(200, { ok: true, seed: true })
          return kirim(401, { error: 'Server sudah berisi data — masuk lewat portal untuk mendorong perubahan.' })
        }
        if (isi.peran === 'pelanggan') return kirim(403, { error: 'Akun pelanggan tidak boleh mendorong data.' })
        const sekarang = await tarikDb()
        if (sekarang && Object.keys(sekarang).length && !tokenSahUntukDb(isi, sekarang))
          return kirim(401, { error: 'Sesi tidak sah — masuk lewat portal.' })
        // Token karyawan tidak boleh men-seed database kosong; hanya
        // admin (pemulihan) atau seed pertama tanpa token di atas.
        if ((!sekarang || !Object.keys(sekarang).length) && isi.peran !== 'admin')
          return kirim(401, { error: 'Sesi tidak sah — masuk lewat portal.' })
        // Kredensial teredaksi dipulihkan dari db tersimpan supaya
        // push karyawan tidak menghapus/menetapkan hash PIN siapa pun.
        pulihkanKredensial(body.db, sekarang, isi)
        // Guard per-role cerminan _cloud-core: role terbatas
        // direkonstruksi server; umum field aman profil saja.
        if (isi.peran !== 'admin') {
          const peran = peranPegawaiServer(sekarang, isi.id)
          if (!peran) return kirim(401, { error: 'Sesi tidak sah — masuk lewat portal.' })
          if (ROLE_TERBATAS_SERVER.includes(peran)) {
            const hasil = rekonstruksiPushTerbatasServer(body.db, sekarang, isi.id)
            if (!hasil) return kirim(403, { error: 'Push ditolak guard role.' })
            body.db = hasil
          } else {
            const barisPushSaya = (Array.isArray(body.db.employees) ? body.db.employees : []).find(e => String(e?.id) === String(isi.id))
            if (barisPushSaya && barisPushSaya.sidikJariCreds !== undefined && !sidikJariCredsSah(barisPushSaya.sidikJariCreds))
              return kirim(403, { error: 'Kredensial sidik jari tidak sah.' })
            if (!samaKanonik(body.db.settings, sekarang.settings))
              return kirim(403, { error: 'Akun karyawan tidak boleh mengubah pengaturan toko.' })
            // F1: kasir/manajer/karyawan biasa juga direkonstruksi
            // allowlist per role — products/branches/txs lama/jurnal
            // lama tidak bisa diubah bebas lewat payload.
            const hasilUmum = rekonstruksiPushUmumServer(body.db, sekarang, isi.id)
            if (!hasilUmum) return kirim(403, { error: 'Push ditolak guard role.' })
            body.db = hasilUmum
          }
        }
        await simpanDb(dbAbsensiCloudSaja(body.db))
        // PIN sendiri baru saja diganti lewat push ini: token lama
        // langsung mati (cv berubah), kirim token pengganti.
        const kredLama = sekarang ? kredensialPemilik(sekarang, isi.peran, isi.id) : undefined
        const kredBaru = kredensialPemilik(body.db, isi.peran, isi.id)
        if (kredLama !== undefined && kredBaru !== undefined && kredLama !== kredBaru)
          return kirim(200, { ok: true, token: buatToken(isi.peran, isi.id, rahasiaSesi(), body.db, isi.iat) })
        return kirim(200, { ok: true })
      }

      const isi = isiToken(req)
      if (!isi) return kirim(401, { error: 'Sesi tidak sah — login ulang lewat portal.' })
      if (path === '/api/download-arsip' || path === '/api/download-arsip-info') {
        // Cerminan _cloud-core download-arsip: database segar, cv
        // dicek, read-only, scope dari token+database (body tamper
        // diabaikan), pelanggan 403, tanpa token 401 di atas.
        if (isi.peran === 'pelanggan') return kirim(403, { error: 'Akun pelanggan tidak boleh mengunduh arsip.' })
        if (JSON.stringify(body).length > 16 * 1024)
          return kirim(413, { error: 'Permintaan download terlalu besar.' })
        if (!bolehDownloadArsip(isi, clientIp(req))) {
          res.setHeader('Retry-After', '60')
          return kirim(429, { error: 'Terlalu banyak download. Coba lagi sebentar.' })
        }
        const db = await tarikDb()
        if (!db || !tokenSahUntukDb(isi, db))
          return kirim(401, { error: 'Sesi tidak sah — login ulang lewat portal.' })
        const hasil = path === '/api/download-arsip-info'
          ? prosesInfoArsipServer(db, isi)
          : prosesDownloadArsipServer(db, isi, body)
        if (hasil.status === 200 && path === '/api/download-arsip') {
          res.setHeader('Content-Disposition', `attachment; filename="${hasil.body.namaFile}"`)
          res.setHeader('Referrer-Policy', 'no-referrer')
        }
        return kirim(hasil.status, hasil.body)
      }
      if (path === '/api/kupon') {
        // Validasi kupon/gift card di server (cerminan _cloud-core):
        // daftar kode tidak dikirim ke karyawan, hanya hasil kode yang
        // diketik. Batas umum 120/menit/IP di atas ikut menahan tebak kode.
        if (isi.peran === 'pelanggan') return kirim(403, { error: 'Akun pelanggan tidak boleh melakukan aksi ini.' })
        const db = await tarikDb()
        if (!db || !tokenSahUntukDb(isi, db)) return kirim(401, { error: 'Sesi tidak sah — login ulang lewat portal.' })
        if (isi.peran !== 'admin' && !['kasir', 'manajer'].includes(peranPegawaiServer(db, isi.id)))
          return kirim(403, { error: 'Role Anda tidak memakai kupon/gift card.' })
        if (body.action === 'coupon-check') return kirim(200, cekKuponServer(db, body.code, body.subtotal))
        if (body.action === 'gift-check') return kirim(200, cekGiftServer(db, body.code))
        if (body.action === 'coupon-redeem') {
          const hasil = tebusKuponServer(db, body)
          if (!hasil.ok) return kirim(200, hasil)
          await simpanDb(dbAbsensiCloudSaja(db))
          return kirim(200, hasil)
        }
        return kirim(400, { error: 'Aksi tidak dikenal.' })
      }
      if (path === '/api/refresh' || path === '/api/test') {
        const db = await tarikDb()
        // Refresh/test wajib pemilik token masih ada + PIN belum
        // diganti. Pengecualian: admin saat database kosong
        // (pemulihan) — batas absolut tetap berlaku.
        const kosong = !db || !Object.keys(db).length
        if (!tokenSahUntukDb(isi, db) && !(isi.peran === 'admin' && kosong))
          return kirim(401, { error: 'Sesi tidak sah — login ulang lewat portal.' })
        if (path === '/api/refresh')
          return kirim(200, { token: buatToken(isi.peran, isi.id, rahasiaSesi(), db, isi.iat) })
        await pool.query('SELECT 1')
        return kirim(200, { pesan: 'Server MySQL hidup dan database bisa dibaca.' })
      }
      if (isi.peran === 'pelanggan') {
        if (path !== '/api/portal') return kirim(403, { error: 'Akun pelanggan tidak boleh melakukan aksi ini.' })
        const db = await tarikDb()
        const cust = (db?.customers || []).find(c => c.id === isi.id)
        if (!cust || !tokenSahUntukDb(isi, db)) return kirim(401, { error: 'Sesi portal tidak sah.' })
        if (body.action === 'portal-data') return kirim(200, { portal: dataPortal(db, cust) })
        if (body.action === 'portal-profile') {
          const name = String(body.name || '').trim()
          const phone = String(body.phone || '').trim()
          if (!name || digitHp(phone).length < 9) return kirim(400, { error: 'Nama dan nomor HP valid wajib diisi.' })
          if ((db.customers || []).some(c => c.id !== cust.id && digitHp(c.phone) === digitHp(phone)))
            return kirim(400, { error: 'Nomor HP sudah dipakai pelanggan lain.' })
          Object.assign(cust, { name, phone, address: String(body.address || '').trim(), note: String(body.note || '').trim() })
          await simpanDb(dbAbsensiCloudSaja(db))
          return kirim(200, { portal: dataPortal(db, cust) })
        }
        if (body.action === 'portal-confirm') {
          const inv = (db.invoices || []).find(i => i.id === body.invoiceId && i.customerId === cust.id)
          if (!inv) return kirim(404, { error: 'Tagihan tidak ditemukan.' })
          const dibayar = Array.isArray(inv.payments) && inv.payments.length
            ? inv.payments.reduce((a, x) => a + (Number(x.amount) || 0), 0) : (Number(inv.paidAmount) || 0)
          const sisa = Math.max(0, (Number(inv.total) || 0) - dibayar)
          const amount = Math.round(Number(body.amount))
          const methodBayar = ['Tunai', 'Transfer', 'Bank'].includes(body.method) ? body.method : ''
          if (!amount || amount <= 0 || amount > sisa || !methodBayar)
            return kirim(400, { error: 'Jumlah atau metode bayar tidak valid.' })
          inv.paymentConfirmations = [...(Array.isArray(inv.paymentConfirmations) ? inv.paymentConfirmations : []),
            { date: String(body.date || '').slice(0, 10) || new Date().toISOString().slice(0, 10), amount, method: methodBayar,
              note: String(body.note || '').trim().slice(0, 300), status: 'Menunggu verifikasi', createdAt: new Date().toISOString() }]
          await simpanDb(dbAbsensiCloudSaja(db))
          return kirim(200, { portal: dataPortal(db, cust) })
        }
        return kirim(400, { error: 'Aksi tidak dikenal.' })
      }
      return kirim(404, { error: 'Endpoint tidak ditemukan' })
    } catch {
      // Jangan bocorkan detail error/MySQL ke klien.
      if (!res.headersSent) return kirim(500, { error: 'Gagal menghubungi database di server.' })
    }
  })
  server.tutupPool = async () => { try { await pool.end() } catch {} }
  return server
}

// Hanya start bila dijalankan langsung (node index.js); diimpor tes
// tidak membuka port dan tidak menuntut env.
const dijalankanLangsung = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (dijalankanLangsung) {
  if (!rahasiaSesi()) {
    console.error(
      'ERROR: env SESSION_SECRET wajib diisi (rahasia penandatangan sesi, hanya di server).\n' +
      'Contoh: SESSION_SECRET=$(openssl rand -hex 32) node index.js\n' +
      'Nama lama API_KEY juga diterima sebagai env server saja.',
    )
    process.exit(1)
  }
  if (!ALLOWED_ORIGIN) {
    console.warn('PERINGATAN: ALLOWED_ORIGIN kosong — semua origin ditolak CORS. Isi asal aplikasi, mis. https://toko.example.com')
  }
  const server = buatServer()
  server.on('error', err => { console.error('ERROR server:', err.message); process.exit(1) })
  server.listen(Number(PORT), HOST, () => {
    console.log(`toko-kita-mysql-server jalan di http://${HOST}:${PORT}`)
    console.log(`MySQL: ${MYSQL_HOST}:${MYSQL_PORT}/${MYSQL_DATABASE || '(belum diisi)'}`)
    console.log(`CORS origin: ${ALLOWED_ORIGINS.join(', ') || '(tidak ada — semua ditolak)'}`)
  })
  let shuttingDown = false
  const shutdown = signal => {
    if (shuttingDown) return
    shuttingDown = true
    console.log(`Menerima ${signal}, menutup server...`)
    server.close(async () => { await server.tutupPool(); process.exit(0) })
    setTimeout(() => process.exit(0), 5000).unref()
  }
  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))
}
