// Proxy Supabase Toko-Kita (Vercel Serverless Function).
// Kunci hanya di Environment Variables Vercel (server-side, tanpa
// VITE_): SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (utama, skema C
// RLS deny-all di supabase/schema.sql) atau SUPABASE_ANON_KEY sebagai
// cadangan lama server saja. TIDAK ADA jalur kunci dari browser —
// header apa pun dari klien diabaikan; pemindai situs tidak pernah
// melihat kunci. Logika login/portal/push/subset publik bersama ada
// di api/_cloud-core.js (dipakai juga api/turso.js + api/firebase.js).
import { buatHandlerCloud } from './_cloud-core.js'

const TABLE = 'toko_kita_kv'
const ROW_KEY = 'toko_kita_db_v1'

function urlSah(u) {
  try {
    const x = new URL(u)
    return x.protocol === 'https:' && /^[a-z0-9-]+\.supabase\.co$/i.test(x.hostname)
  } catch { return false }
}
function env() {
  const mentah = String(process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '').replace(/\/(rest|auth|storage|realtime)\/v1$/i, '')
  const url = urlSah(mentah) ? mentah : ''
  const service = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
  const anon = String(process.env.SUPABASE_ANON_KEY || '').trim()
  const key = service || anon
  return { url, key, mode: service ? 'service' : anon ? 'anon-legacy' : '', configured: Boolean(url && key) }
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

export default buatHandlerCloud({
  nama: 'Supabase',
  configured: () => env().configured,
  mode: () => env().mode,
  pesanBelumKonfigurasi: 'Variabel SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum diisi di Vercel Environment Variables.',
  // Token ditandatangani rahasia server; jangan pakai kunci yang
  // mungkin pernah terekspos di jalur manual lama bila ada pilihan.
  kunciToken: () => String(process.env.CLOUD_TOKEN_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || ''),
  async tarik() {
    const rows = await supa(`${TABLE}?key=eq.${ROW_KEY}&select=value`)
    const value = Array.isArray(rows) ? rows[0]?.value : null
    return value && typeof value === 'object' ? value : null
  },
  async simpan(db) {
    await supa(TABLE, { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify({ key: ROW_KEY, value: db, updated_at: new Date().toISOString() }) })
  },
  async ujiBaca() {
    await supa(`${TABLE}?select=key&limit=1`)
    return `Variabel server terisi dan Supabase bisa dibaca (mode ${env().mode}).`
  },
})
