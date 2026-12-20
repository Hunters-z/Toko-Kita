// Proxy Turso (libSQL/SQLite cloud) Toko-Kita — alternatif Supabase,
// setara penuh: login PIN, portal pelanggan, push terjaga karyawan,
// subset etalase publik (logika bersama api/_cloud-core.js).
//
// Kunci hanya di Environment Variables Vercel (server-side, tanpa
// VITE_): TURSO_DATABASE_URL (libsql://…turso.io) + TURSO_AUTH_TOKEN.
// Token tidak pernah sampai ke browser/bundle; browser hanya memegang
// token sesi 12 jam hasil login PIN. Tabel kv dibuat otomatis saat
// pertama dipakai (CREATE TABLE IF NOT EXISTS) — tidak perlu SQL
// manual. Panduan: README.md bagian Backend Data.
import { buatHandlerCloud } from './_cloud-core.js'

const ROW_KEY = 'toko_kita_db_v1'

function env() {
  const mentah = String(process.env.TURSO_DATABASE_URL || '').trim().replace(/\/+$/, '')
  const token = String(process.env.TURSO_AUTH_TOKEN || '').trim()
  let url = ''
  try {
    const x = new URL(mentah)
    // libsql:// adalah skema koneksi Turso; API HTTP-nya https di host sama.
    if (x.protocol === 'libsql:' || x.protocol === 'https:') url = `https://${x.host}`
  } catch { url = '' }
  return { url, token, configured: Boolean(url && token) }
}

// libSQL HTTP API (Hrana v2 pipeline): satu request berisi daftar
// statement; argumen teks dikirim sebagai {type:'text', value}.
async function sql(statements) {
  const { url, token } = env()
  const r = await fetch(`${url}/v2/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requests: [
        ...statements.map(([stmt, args = []]) => ({
          type: 'execute',
          stmt: { sql: stmt, args: args.map(v => ({ type: 'text', value: String(v) })) },
        })),
        { type: 'close' },
      ],
    }),
  })
  const data = await r.json().catch(() => null)
  if (!r.ok) throw new Error(data?.error || `Turso menjawab HTTP ${r.status}`)
  const hasil = []
  for (const item of data?.results || []) {
    if (item.type === 'error') throw new Error(item.error?.message || 'Query Turso gagal.')
    if (item.type === 'ok' && item.response?.type === 'execute') hasil.push(item.response.result)
  }
  return hasil
}

let tabelSiap = null
function pastikanTabel() {
  if (!tabelSiap) {
    tabelSiap = sql([[
      'CREATE TABLE IF NOT EXISTS toko_kita_kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT)',
    ]]).catch(e => { tabelSiap = null; throw e })
  }
  return tabelSiap
}

export default buatHandlerCloud({
  nama: 'Turso',
  configured: () => env().configured,
  mode: () => (env().configured ? 'turso' : ''),
  pesanBelumKonfigurasi: 'Variabel TURSO_DATABASE_URL / TURSO_AUTH_TOKEN belum diisi di Vercel Environment Variables.',
  kunciToken: () => String(process.env.CLOUD_TOKEN_SECRET || process.env.TURSO_AUTH_TOKEN || ''),
  async tarik() {
    await pastikanTabel()
    const [result] = await sql([['SELECT value FROM toko_kita_kv WHERE key = ?', [ROW_KEY]]])
    const cell = result?.rows?.[0]?.[0]
    if (!cell || cell.value == null) return null
    try {
      const value = JSON.parse(cell.value)
      return value && typeof value === 'object' ? value : null
    } catch { return null }
  },
  async simpan(db) {
    await pastikanTabel()
    await sql([[
      'INSERT INTO toko_kita_kv (key, value, updated_at) VALUES (?, ?, ?) ' +
      'ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
      [ROW_KEY, JSON.stringify(db), new Date().toISOString()],
    ]])
  },
  async ujiBaca() {
    await pastikanTabel()
    await sql([['SELECT key FROM toko_kita_kv LIMIT 1']])
    return 'Variabel server terisi dan Turso bisa dibaca (tabel kv siap).'
  },
})
