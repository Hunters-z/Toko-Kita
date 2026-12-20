// Inti bersama proxy cloud Toko-Kita — dipakai api/cloud.js (Supabase),
// api/turso.js (Turso/libSQL), dan api/firebase.js (Firestore). Kunci database hanya di env server
// masing-masing proxy; file ini tidak pernah membaca kunci dari
// header/browser. Browser hanya memegang token sesi 12 jam hasil
// login PIN terverifikasi server.
//
//   GET  ?status=1 -> { configured, mode } (tanpa nilai variabel)
//   GET            -> subset etalase publik; token sah -> data utuh;
//                     token pelanggan -> data portal miliknya
//   POST {action:'login', username, pin} -> data utuh + token
//   POST {action:'push', db} + token -> dorong (karyawan dijaga)
//   POST {action:'test'|'refresh'} + token
//   POST {action:'portal-login'|'portal-data'|'portal-profile'|
//                'portal-confirm'} portal pelanggan
//
// Penyedia menyediakan: configured(), mode(), tarik(), simpan(db),
// ujiBaca() -> pesan, kunciToken(), pesanBelumKonfigurasi, nama.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

const TOKEN_MS = 12 * 60 * 60 * 1000
const MAKS_DB_BYTES = 8 * 1024 * 1024

function kirim(res, status, body) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.end(JSON.stringify(body))
}

// Subset etalase publik — daftar putih eksplisit. Field baru di DB
// TIDAK ikut keluar sampai ditambahkan di sini dengan sengaja.
// (Cerminan di server/index.js untuk MySQL — ubah bersamaan.)
export function subsetPublik(db) {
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
  const txs = (Array.isArray(db.txs) ? db.txs : []).map(t => ({
    items: (Array.isArray(t.items) ? t.items : []).map(i => ({ id: i.id, qty: i.qty })),
  }))
  const out = { products: produk, settings, branches, tables: Array.isArray(db.tables) ? db.tables : [], txs }
  if (db.tk_website_settings && typeof db.tk_website_settings === 'object') out.tk_website_settings = db.tk_website_settings
  return out
}

const digitHp = v => { let d = String(v || '').replace(/\D/g, ''); if (d.startsWith('62')) d = '0' + d.slice(2); return d }
export function dataPortal(db, cust) {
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

export const hashPin = (pin, salt) => 'sha256:' + createHash('sha256').update(`${salt}:${String(pin).trim()}`).digest('hex')
export function pinCocok(stored, pin, salt) {
  if (!stored) return false
  const kandidat = String(stored).startsWith('sha256:') ? hashPin(pin, salt || '') : String(pin).trim()
  const a = Buffer.from(kandidat), b = Buffer.from(String(stored))
  return a.length === b.length && timingSafeEqual(a, b)
}

// Batas percobaan login per IP+username. Catatan jujur: memori per
// instance serverless — penyerang terdistribusi bisa melewati sebagian,
// tapi tebak PIN dari satu alamat berhenti. PIN tetap harus kuat.
const gagalLogin = new Map()
const kunciLogin = (req, username) =>
  `${String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'tanpa-ip'}|${username}`
const loginTerkunci = (req, username) => {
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

export function buatHandlerCloud(penyedia) {
  const buatToken = (peran, id) => {
    const exp = Date.now() + TOKEN_MS
    const payload = Buffer.from(JSON.stringify({ peran, id, exp })).toString('base64url')
    const sig = createHmac('sha256', penyedia.kunciToken()).update(payload).digest('base64url')
    return `${payload}.${sig}`
  }
  const isiToken = req => {
    const t = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '')
    const [payload, sig] = t.split('.')
    if (!payload || !sig || !penyedia.kunciToken()) return null
    const harap = createHmac('sha256', penyedia.kunciToken()).update(payload).digest('base64url')
    const a = Buffer.from(sig), b = Buffer.from(harap)
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null
    try {
      const isi = JSON.parse(Buffer.from(payload, 'base64url').toString())
      return isi.exp > Date.now() ? isi : null
    } catch { return null }
  }

  return async function handler(req, res) {
    const q = new URL(req.url || '/', 'http://localhost').searchParams
    if (req.method === 'GET' && q.get('status'))
      return kirim(res, 200, { configured: penyedia.configured(), mode: penyedia.mode() })
    if (!penyedia.configured()) return kirim(res, 503, { error: penyedia.pesanBelumKonfigurasi })
    try {
      if (req.method === 'GET') {
        const db = await penyedia.tarik()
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
        const db = await penyedia.tarik()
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
        const db = await penyedia.tarik()
        if (!db) return kirim(res, 404, { error: 'Cloud masih kosong.' })
        const cust = (db.customers || []).find(c => digitHp(c.phone) === phone && phone.length >= 9)
        // Hanya PIN yang diatur admin; PIN dari nomor HP tidak diterima.
        if (!cust?.portalPinHash || !pinCocok(cust.portalPinHash, body.pin, db.settings?.pinSalt || '')) {
          catatGagalLogin(req, kunci)
          return kirim(res, 401, { error: 'Nomor HP atau PIN salah.' })
        }
        gagalLogin.delete(kunciLogin(req, kunci))
        return kirim(res, 200, { token: buatToken('pelanggan', cust.id), portal: dataPortal(db, cust) })
      }
      const isi = isiToken(req)
      if (!isi) {
        // Seed pertama: cloud kosong belum punya PIN untuk login, jadi
        // dorongan awal dari Pengaturan admin diterima tanpa token HANYA
        // bila cloud benar-benar kosong dan data membawa hash PIN admin.
        // Sesudah terisi terkunci token. Lakukan seed segera sesudah env
        // dipasang, sebelum alamat situs dibagikan (jendela balapan).
        if (body.action === 'push' && body.db && typeof body.db === 'object'
          && body.db.settings?.adminPinHash
          && JSON.stringify(body.db).length <= MAKS_DB_BYTES
          && (await penyedia.tarik()) == null) {
          await penyedia.simpan(body.db)
          return kirim(res, 200, { ok: true, seed: true })
        }
        return kirim(res, 401, { error: 'Sesi cloud tidak sah — login ulang lewat portal.' })
      }
      if (isi.peran === 'pelanggan') {
        if (body.action === 'refresh') return kirim(res, 200, { token: buatToken('pelanggan', isi.id) })
        const db = await penyedia.tarik()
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
          await penyedia.simpan(db)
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
          await penyedia.simpan(db)
          return kirim(res, 200, { portal: dataPortal(db, cust) })
        }
        return kirim(res, 403, { error: 'Akun pelanggan tidak boleh melakukan aksi ini.' })
      }
      if (body.action === 'refresh')
        return kirim(res, 200, { token: buatToken(isi.peran || 'admin', isi.id || 'admin') })
      if (body.action === 'test')
        return kirim(res, 200, { pesan: await penyedia.ujiBaca() })
      if (body.action === 'push') {
        if (!body.db || typeof body.db !== 'object') return kirim(res, 400, { error: 'Data toko kosong.' })
        if (JSON.stringify(body.db).length > MAKS_DB_BYTES) return kirim(res, 413, { error: 'Data toko terlalu besar untuk didorong.' })
        // Karyawan boleh sinkron operasional, tapi tidak boleh mengubah
        // pengaturan toko/PIN admin/daftar karyawan (kecuali PIN sendiri).
        if (isi.peran !== 'admin') {
          const sekarang = await penyedia.tarik()
          const sama = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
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
        await penyedia.simpan(body.db)
        return kirim(res, 200, { ok: true })
      }
      return kirim(res, 400, { error: 'Aksi tidak dikenal.' })
    } catch (e) {
      return kirim(res, 502, { error: `${penyedia.nama} gagal dihubungi dari server: ${e.message}` })
    }
  }
}
