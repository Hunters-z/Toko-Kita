// Proxy cloud Toko-Kita (Vercel Serverless Function).
// SUPABASE_URL + SUPABASE_ANON_KEY dibaca dari Environment Variables
// Vercel (server-side, terenkripsi Vercel, TANPA awalan VITE_) — tidak
// pernah masuk bundle browser dan tidak pernah dikirim ke browser.
// Browser hanya bicara ke /api/cloud ini.
//
//   GET  /api/cloud?status=1  -> { configured } (tanpa nilai variabel)
//   GET  /api/cloud           -> data toko publik TANPA kredensial
//                                (hash PIN admin/pegawai dibuang) untuk
//                                etalase + tarik otomatis perangkat baru
//   POST /api/cloud {action:'login', username, pin}
//                             -> PIN diverifikasi di server terhadap
//                                hash di cloud; benar -> data utuh + token
//   POST /api/cloud {action:'push', db} + Authorization: Bearer <token>
//                             -> dorong data; tanpa token ditolak
//   POST /api/cloud {action:'test'} + token -> uji baca Supabase
//   POST /api/cloud {action:'refresh'} + token sah -> token baru 12 jam
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

const TABLE = 'toko_kita_kv'
const ROW_KEY = 'toko_kita_db_v1'
const TOKEN_MS = 12 * 60 * 60 * 1000

// Jalur utama: Environment Variables Vercel (perangkat baru otomatis).
// Cadangan: variabel yang diisi admin di Pengaturan, tersimpan terenkripsi
// di perangkatnya, dikirim hanya ke proxy ini lewat header HTTPS.
let reqAktif = null
function env() {
  const h = reqAktif?.headers || {}
  const url = String(process.env.SUPABASE_URL || h['x-supabase-url'] || '').trim().replace(/\/+$/, '').replace(/\/(rest|auth|storage|realtime)\/v1$/i, '')
  const key = String(process.env.SUPABASE_ANON_KEY || h['x-supabase-anon-key'] || '').trim()
  return { url, key, configured: Boolean(url && key) }
}
function kirim(res, status, body) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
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
function tanpaKredensial(db) {
  if (!db) return null
  const out = JSON.parse(JSON.stringify(db))
  if (out.settings) for (const k of ['adminPinHash', 'pinSalt', 'adminPin']) delete out.settings[k]
  if (Array.isArray(out.employees)) out.employees = out.employees.map(e => { const c = { ...e }; delete c.pin; delete c.credId; return c })
  return out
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
  const sig = createHmac('sha256', env().key).update(payload).digest('base64url')
  return `${payload}.${sig}`
}
function isiToken(req) {
  const t = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  const [payload, sig] = t.split('.')
  if (!payload || !sig) return null
  const harap = createHmac('sha256', env().key).update(payload).digest('base64url')
  const a = Buffer.from(sig), b = Buffer.from(harap)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  try {
    const isi = JSON.parse(Buffer.from(payload, 'base64url').toString())
    return isi.exp > Date.now() ? isi : null
  } catch { return null }
}
function tokenSah(req) { return Boolean(isiToken(req)) }
async function bacaBody(req) {
  if (req.body && typeof req.body === 'object') return req.body
  const chunks = []
  for await (const c of req) chunks.push(c)
  const text = Buffer.concat(chunks).toString()
  return text ? JSON.parse(text) : {}
}

export default async function handler(req, res) {
  reqAktif = req
  const { configured } = env()
  const q = new URL(req.url || '/', 'http://localhost').searchParams
  if (req.method === 'GET' && q.get('status')) return kirim(res, 200, { configured })
  if (!configured) return kirim(res, 503, { error: 'Variabel SUPABASE_URL / SUPABASE_ANON_KEY belum diisi di Vercel Environment Variables.' })
  try {
    if (req.method === 'GET') {
      const db = await tarikCloud()
      return kirim(res, 200, { db: tanpaKredensial(db) })
    }
    if (req.method !== 'POST') return kirim(res, 405, { error: 'Metode tidak didukung.' })
    const body = await bacaBody(req)
    if (body.action === 'login') {
      const db = await tarikCloud()
      if (!db) return kirim(res, 404, { error: 'Cloud masih kosong.' })
      const username = String(body.username || '').trim().toLowerCase()
      const salt = db.settings?.pinSalt || ''
      const adminUser = String(db.settings?.adminUsername || 'admin').toLowerCase()
      if (username === '' || username === adminUser) {
        if (!pinCocok(db.settings?.adminPinHash || db.settings?.adminPin, body.pin, salt))
          return kirim(res, 401, { error: 'PIN admin salah.' })
        return kirim(res, 200, { db, token: buatToken('admin', 'admin'), peran: 'admin' })
      }
      const emp = (db.employees || []).find(e => String(e.username || '').toLowerCase() === username)
      if (!emp || !pinCocok(emp.pin, body.pin, salt))
        return kirim(res, 401, { error: 'Username atau PIN tidak cocok.' })
      return kirim(res, 200, { db, token: buatToken('pegawai', emp.id), peran: 'pegawai' })
    }
    if (!tokenSah(req)) return kirim(res, 401, { error: 'Sesi cloud tidak sah — login ulang lewat portal.' })
    if (body.action === 'refresh') {
      const isi = isiToken(req)
      return kirim(res, 200, { token: buatToken(isi.peran || 'admin', isi.id || 'admin') })
    }
    if (body.action === 'test') {
      await supa(`${TABLE}?select=key&limit=1`)
      return kirim(res, 200, { pesan: 'Variabel server terisi dan Supabase bisa dibaca.' })
    }
    if (body.action === 'push') {
      if (!body.db || typeof body.db !== 'object') return kirim(res, 400, { error: 'Data toko kosong.' })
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
