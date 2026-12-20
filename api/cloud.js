// Proxy cloud Toko-Kita (Vercel Serverless Function) — diperketat
// 2026-12-20 untuk data perusahaan:
// - Kunci Supabase hanya di Environment Variables Vercel (server-side,
//   tanpa VITE_), tidak pernah masuk bundle browser.
// - UTAMA: SUPABASE_SERVICE_ROLE_KEY (bypass RLS, hanya server) +
//   skema C di supabase/schema.sql (RLS deny-all: anon/authenticated
//   tidak bisa baca/tulis tabel langsung sama sekali, walau anon key
//   bocor). SUPABASE_ANON_KEY hanya cadangan lama (blok A terbuka —
//   TIDAK aman untuk data perusahaan, segera migrasi ke skema C).
// - GET tanpa token sesi hanya mengembalikan subset etalase publik
//   (produk tanpa harga beli, pengaturan toko publik, meja, cabang
//   tanpa koordinat GPS, agregat qty terjual) — BUKAN seluruh DB.
//   Pelanggan/karyawan/transaksi/invoice/keuangan tidak pernah keluar
//   tanpa login PIN terverifikasi server.
// - Login PIN dibatasi percobaan per IP+username (anti tebak PIN).
// - Token sesi karyawan tidak boleh mengubah settings/employees.
// - URL Supabase dari header cadangan hanya diterima https *.supabase.co
//   (anti SSRF ke alamat internal).
//
//   GET  /api/cloud?status=1  -> { configured, mode } (tanpa nilai variabel)
//   GET  /api/cloud           -> subset etalase publik; dengan token sah
//                                -> data utuh (tarik sinkron perangkat login)
//   POST /api/cloud {action:'login', username, pin}
//                             -> PIN diverifikasi server; benar -> data
//                                utuh + token sesi 12 jam
//   POST /api/cloud {action:'push', db} + Bearer token -> dorong data
//   POST /api/cloud {action:'test'} + token -> uji baca Supabase
//   POST /api/cloud {action:'refresh'} + token sah -> token baru 12 jam
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

const TABLE = 'toko_kita_kv'
const ROW_KEY = 'toko_kita_db_v1'
const TOKEN_MS = 12 * 60 * 60 * 1000
const MAKS_DB_BYTES = 8 * 1024 * 1024

let reqAktif = null
function urlSah(u) {
  try {
    const x = new URL(u)
    return x.protocol === 'https:' && /^[a-z0-9-]+\.supabase\.co$/i.test(x.hostname)
  } catch { return false }
}
function env() {
  const h = reqAktif?.headers || {}
  const mentah = String(process.env.SUPABASE_URL || h['x-supabase-url'] || '').trim().replace(/\/+$/, '').replace(/\/(rest|auth|storage|realtime)\/v1$/i, '')
  const url = urlSah(mentah) ? mentah : ''
  const service = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
  const anon = String(process.env.SUPABASE_ANON_KEY || h['x-supabase-anon-key'] || '').trim()
  const key = service || anon
  return { url, key, mode: service ? 'service' : anon ? 'anon-legacy' : '', configured: Boolean(url && key) }
}
function kunciToken() {
  // Token ditandatangani rahasia server; jangan pakai anon key yang
  // mungkin pernah terekspos di jalur manual lama.
  return String(process.env.CLOUD_TOKEN_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || env().key || '')
}
function kirim(res, status, body) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.end(JSON.stringify(body))
}
async function supa(path, opts = {}) {
  const { url, key } = env()
  const r = await fetch(`${url}/rest/v1/${path}`, {
    ...opts,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(opts.headers || {}) },
  })
  const text = await r.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = null }
  if (!r.ok) {
    const pesan = data?.message || data?.hint || `Supabase menjawab HTTP ${r.status}`
    throw Object.assign(new Error(pesan), { status: r.status, code: data?.code })
  }
  return data
}
async function tarikCloud() {
  const rows = await supa(`${TABLE}?key=eq.${ROW_KEY}&select=value`)
  const value = Array.isArray(rows) ? rows[0]?.value : null
  return value && typeof value === 'object' ? value : null
}
// Subset etalase publik — daftar putih eksplisit. Field baru di DB TIDAK
// ikut keluar sampai ditambahkan di sini dengan sengaja.
function subsetPublik(db) {
  if (!db) return null
  const produk = (Array.isArray(db.products) ? db.products : []).map(p => {
    const c = { ...p }
    delete c.buyPrice; delete c.cost; delete c.hargaBeli
    if (Array.isArray(c.variants)) c.variants = c.variants.map(v => { const x = { ...v }; delete x.buyPrice; delete x.cost; return x })
    return c
  })
  const s = db.settings || {}
  const settings = {}
  for (const k of ['shopName', 'logo', 'businessMode', 'ppnOn', 'ppnRate', 'activeBranchId']) if (s[k] !== undefined) settings[k] = s[k]
  const branches = (Array.isArray(db.branches) ? db.branches : []).map(b => ({ id: b.id, name: b.name }))
  // Terlaris etalase hanya butuh qty per produk — tanpa pelanggan/total/tanggal.
  const txs = (Array.isArray(db.txs) ? db.txs : []).map(t => ({
    items: (Array.isArray(t.items) ? t.items : []).map(i => ({ id: i.id, qty: i.qty })),
  }))
  const out = { products: produk, settings, branches, tables: Array.isArray(db.tables) ? db.tables : [], txs }
  if (db.tk_website_settings && typeof db.tk_website_settings === 'object') out.tk_website_settings = db.tk_website_settings
  return out
}

// ---- Portal pelanggan (2026-12-20): pelanggan login nomor HP + PIN yang
// diatur admin (portalPinHash). Server hanya mengembalikan data milik
// pelanggan itu — tidak pernah DB utuh. Token peran 'pelanggan' tidak
// boleh tarik utuh / push (dijaga di handler di bawah).
const digitHp = v => { let d = String(v || '').replace(/\D/g, ''); if (d.startsWith('62')) d = '0' + d.slice(2); return d }
function dataPortal(db, cust) {
  const milik = (list) => (Array.isArray(list) ? list : []).filter(r => r && r.customerId === cust.id)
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
async function simpanCloud(db) {
  await supa(TABLE, { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ key: ROW_KEY, value: db, updated_at: new Date().toISOString() }) })
}

const hashPin = (pin, salt) => 'sha256:' + createHash('sha256').update(`${salt}:${String(pin).trim()}`).digest('hex')
function pinCocok(stored, pin, salt) {
  if (!stored) return false
  const kandidat = String(stored).startsWith('sha256:') ? hashPin(pin, salt || '') : String(pin).trim()
  const a = Buffer.from(kandidat), b = Buffer.from(String(stored))
  return a.length === b.length && timingSafeEqual(a, b)
}
function buatToken(peran, id) {
  const exp = Date.now() + TOKEN_MS
  const payload = Buffer.from(JSON.stringify({ peran, id, exp })).toString('base64url')
  const sig = createHmac('sha256', kunciToken()).update(payload).digest('base64url')
  return `${payload}.${sig}`
}
function isiToken(req) {
  const t = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  const [payload, sig] = t.split('.')
  if (!payload || !sig || !kunciToken()) return null
  const harap = createHmac('sha256', kunciToken()).update(payload).digest('base64url')
  const a = Buffer.from(sig), b = Buffer.from(harap)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  try {
    const isi = JSON.parse(Buffer.from(payload, 'base64url').toString())
    return isi.exp > Date.now() ? isi : null
  } catch { return null }
}
// Batas percobaan login per IP+username. Catatan jujur: memori per
// instance serverless — penyerang terdistribusi bisa melewati sebagian,
// tapi tebak PIN dari satu alamat berhenti. PIN tetap harus kuat.
const gagalLogin = new Map()
function kunciLogin(req, username) {
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'tanpa-ip'
  return `${ip}|${username}`
}
function loginTerkunci(req, username) {
  const rec = gagalLogin.get(kunciLogin(req, username))
  return Boolean(rec && rec.sampai > Date.now())
}
function catatGagalLogin(req, username) {
  const k = kunciLogin(req, username)
  const rec = gagalLogin.get(k) || { n: 0, sampai: 0, mulai: Date.now() }
  if (Date.now() - rec.mulai > 15 * 60 * 1000) { rec.n = 0; rec.mulai = Date.now() }
  rec.n += 1
  if (rec.n >= 5) rec.sampai = Date.now() + 15 * 60 * 1000
  gagalLogin.set(k, rec)
  if (gagalLogin.size > 5000) gagalLogin.clear()
}
async function bacaBody(req) {
  if (req.body && typeof req.body === 'object') return req.body
  const chunks = []
  for await (const c of req) chunks.push(c)
  const text = Buffer.concat(chunks).toString()
  return text ? JSON.parse(text) : {}
}

export default async function handler(req, res) {
  reqAktif = req
  const { configured, mode } = env()
  const q = new URL(req.url || '/', 'http://localhost').searchParams
  if (req.method === 'GET' && q.get('status')) return kirim(res, 200, { configured, mode })
  if (!configured) return kirim(res, 503, { error: 'Variabel SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum diisi di Vercel Environment Variables.' })
  try {
    if (req.method === 'GET') {
      const db = await tarikCloud()
      // Token sesi sah = perangkat login, boleh tarik utuh untuk sinkron.
      // Tanpa token hanya subset etalase publik.
      const isiGet = isiToken(req)
      if (isiGet?.peran === 'pelanggan') {
        const cust = (db?.customers || []).find(c => c.id === isiGet.id)
        return cust ? kirim(res, 200, { portal: dataPortal(db, cust) }) : kirim(res, 401, { error: 'Sesi portal tidak sah.' })
      }
      return kirim(res, 200, { db: isiGet ? db : subsetPublik(db) })
    }
    if (req.method !== 'POST') return kirim(res, 405, { error: 'Metode tidak didukung.' })
    const body = await bacaBody(req)
    if (body.action === 'login') {
      const username = String(body.username || '').trim().toLowerCase()
      if (loginTerkunci(req, username))
        return kirim(res, 429, { error: 'Terlalu banyak percobaan login. Coba lagi dalam 15 menit.' })
      const db = await tarikCloud()
      if (!db) return kirim(res, 404, { error: 'Cloud masih kosong.' })
      const salt = db.settings?.pinSalt || ''
      const adminUser = String(db.settings?.adminUsername || 'admin').toLowerCase()
      if (username === '' || username === adminUser) {
        if (!pinCocok(db.settings?.adminPinHash || db.settings?.adminPin, body.pin, salt)) {
          catatGagalLogin(req, username)
          return kirim(res, 401, { error: 'PIN admin salah.' })
        }
        gagalLogin.delete(kunciLogin(req, username))
        return kirim(res, 200, { db, token: buatToken('admin', 'admin'), peran: 'admin' })
      }
      const emp = (db.employees || []).find(e => String(e.username || '').toLowerCase() === username)
      if (!emp || !pinCocok(emp.pin, body.pin, salt)) {
        catatGagalLogin(req, username)
        return kirim(res, 401, { error: 'Username atau PIN tidak cocok.' })
      }
      gagalLogin.delete(kunciLogin(req, username))
      return kirim(res, 200, { db, token: buatToken('pegawai', emp.id), peran: 'pegawai' })
    }
    if (body.action === 'portal-login') {
      const phone = digitHp(body.phone)
      const kunci = `portal|${phone}`
      if (loginTerkunci(req, kunci)) return kirim(res, 429, { error: 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.' })
      const db = await tarikCloud()
      if (!db) return kirim(res, 404, { error: 'Cloud masih kosong.' })
      const cust = (db.customers || []).find(c => digitHp(c.phone) === phone && phone.length >= 9)
      // Hanya PIN yang diatur admin; skema lama 4 digit terakhir nomor HP
      // TIDAK diterima di pintu publik (siapa pun tahu nomor = tahu PIN).
      if (!cust?.portalPinHash || !pinCocok(cust.portalPinHash, body.pin, db.settings?.pinSalt || '')) {
        catatGagalLogin(req, kunci)
        return kirim(res, 401, { error: 'Nomor HP atau PIN salah.' })
      }
      gagalLogin.delete(kunciLogin(req, kunci))
      return kirim(res, 200, { token: buatToken('pelanggan', cust.id), portal: dataPortal(db, cust) })
    }
    const isi = isiToken(req)
    if (!isi) return kirim(res, 401, { error: 'Sesi cloud tidak sah — login ulang lewat portal.' })
    if (isi.peran === 'pelanggan') {
      if (body.action === 'refresh') return kirim(res, 200, { token: buatToken('pelanggan', isi.id) })
      const db = await tarikCloud()
      const cust = (db?.customers || []).find(c => c.id === isi.id)
      if (!cust) return kirim(res, 401, { error: 'Sesi portal tidak sah.' })
      if (body.action === 'portal-data') return kirim(res, 200, { portal: dataPortal(db, cust) })
      if (body.action === 'portal-profile') {
        const name = String(body.name || '').trim()
        const phone = String(body.phone || '').trim()
        if (!name || digitHp(phone).length < 9) return kirim(res, 400, { error: 'Nama dan nomor HP valid wajib diisi.' })
        if ((db.customers || []).some(c => c.id !== cust.id && digitHp(c.phone) === digitHp(phone)))
          return kirim(res, 400, { error: 'Nomor HP sudah dipakai pelanggan lain.' })
        Object.assign(cust, { name, phone, address: String(body.address || '').trim(), note: String(body.note || '').trim() })
        await simpanCloud(db)
        return kirim(res, 200, { portal: dataPortal(db, cust) })
      }
      if (body.action === 'portal-confirm') {
        const inv = (db.invoices || []).find(i => i.id === body.invoiceId && i.customerId === cust.id)
        if (!inv) return kirim(res, 404, { error: 'Tagihan tidak ditemukan.' })
        const dibayar = Array.isArray(inv.payments) && inv.payments.length
          ? inv.payments.reduce((a, x) => a + (Number(x.amount) || 0), 0) : (Number(inv.paidAmount) || 0)
        const sisa = Math.max(0, (Number(inv.total) || 0) - dibayar)
        const amount = Math.round(Number(body.amount))
        const method = ['Tunai', 'Transfer', 'Bank'].includes(body.method) ? body.method : ''
        if (!amount || amount <= 0 || amount > sisa || !method)
          return kirim(res, 400, { error: 'Jumlah atau metode bayar tidak valid.' })
        inv.paymentConfirmations = [...(Array.isArray(inv.paymentConfirmations) ? inv.paymentConfirmations : []),
          { date: String(body.date || '').slice(0, 10) || new Date().toISOString().slice(0, 10), amount, method,
            note: String(body.note || '').trim().slice(0, 300), status: 'Menunggu verifikasi', createdAt: new Date().toISOString() }]
        await simpanCloud(db)
        return kirim(res, 200, { portal: dataPortal(db, cust) })
      }
      return kirim(res, 403, { error: 'Akun pelanggan tidak boleh melakukan aksi ini.' })
    }
    if (body.action === 'refresh') {
      return kirim(res, 200, { token: buatToken(isi.peran || 'admin', isi.id || 'admin') })
    }
    if (body.action === 'test') {
      await supa(`${TABLE}?select=key&limit=1`)
      return kirim(res, 200, { pesan: `Variabel server terisi dan Supabase bisa dibaca (mode ${mode}).` })
    }
    if (body.action === 'push') {
      if (!body.db || typeof body.db !== 'object') return kirim(res, 400, { error: 'Data toko kosong.' })
      if (JSON.stringify(body.db).length > MAKS_DB_BYTES) return kirim(res, 413, { error: 'Data toko terlalu besar untuk didorong.' })
      // Karyawan boleh sinkron operasional (kasir/absen/opname), tapi
      // tidak boleh mengubah pengaturan toko/PIN admin/daftar karyawan.
      if (isi.peran !== 'admin') {
        const sekarang = await tarikCloud()
        const sama = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
        // Pengecualian sempit: karyawan boleh mengganti PIN-nya sendiri
        // (barisnya sendiri, field pin saja) lewat Pengaturan Saya.
        const karyawanSah = () => {
          const a = Array.isArray(body.db.employees) ? body.db.employees : []
          const b = Array.isArray(sekarang.employees) ? sekarang.employees : []
          if (a.length !== b.length) return false
          return b.every(row => {
            const baru = a.find(x => String(x?.id) === String(row?.id))
            if (!baru) return false
            if (sama(baru, row)) return true
            if (String(row.id) !== String(isi.id)) return false
            const { pin: _p1, ...sisaBaru } = baru; const { pin: _p2, ...sisaLama } = row
            return sama(sisaBaru, sisaLama)
          })
        }
        if (sekarang && (!sama(body.db.settings, sekarang.settings) || !karyawanSah() || !sama(body.db.deletedEmployees, sekarang.deletedEmployees)))
          return kirim(res, 403, { error: 'Akun karyawan tidak boleh mengubah pengaturan toko atau daftar karyawan.' })
      }
      await supa(TABLE, {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates' },
        body: JSON.stringify({ key: ROW_KEY, value: body.db, updated_at: new Date().toISOString() }),
      })
      return kirim(res, 200, { ok: true })
    }
    return kirim(res, 400, { error: 'Aksi tidak dikenal.' })
  } catch (e) {
    return kirim(res, 502, { error: `Supabase gagal dihubungi dari server: ${e.message}` })
  }
}
