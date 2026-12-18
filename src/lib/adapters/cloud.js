// Adapter cloud otomatis: browser bicara ke proxy server /api/cloud.
// Anon key Supabase hanya ada di Environment Variables Vercel
// (server-side) — tidak pernah sampai ke browser/bundle/localStorage.
import { variabelDiMemori } from '../variabelCloud.js'
const TOKEN_KEY = 'tk_cloud_token'

export function simpanTokenCloud(token) {
  try { if (token) sessionStorage.setItem(TOKEN_KEY, token) } catch {}
}
function tokenCloud() {
  try { return sessionStorage.getItem(TOKEN_KEY) || '' } catch { return '' }
}
async function panggil(opts = {}) {
  let r
  try {
    r = await fetch('/api/cloud' + (opts.query || ''), {
      method: opts.method || 'GET',
      headers: { 'Content-Type': 'application/json', ...(tokenCloud() ? { Authorization: `Bearer ${tokenCloud()}` } : {}), ...(variabelDiMemori() ? { 'X-Supabase-Url': variabelDiMemori().url, 'X-Supabase-Anon-Key': variabelDiMemori().anonKey } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    })
  } catch {
    throw new Error('Tidak bisa menghubungi server cloud — periksa koneksi internet.')
  }
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(data.error || `Server cloud menjawab HTTP ${r.status}.`)
  return data
}

export async function statusCloud() {
  try { return Boolean((await panggil({ query: '?status=1' })).configured) } catch { return false }
}
// Login perangkat baru: PIN diverifikasi server, data utuh + token kembali.
export async function loginCloud(username, pin) {
  const data = await panggil({ method: 'POST', body: { action: 'login', username, pin } })
  simpanTokenCloud(data.token)
  return data
}

async function pull() {
  const data = await panggil()
  return data.db || null
}
async function push(cfg, db) {
  if (!tokenCloud()) throw new Error('Belum login cloud — masuk lewat portal supaya perubahan bisa didorong ke Supabase.')
  await panggil({ method: 'POST', body: { action: 'push', db } })
}
async function test() {
  if (!(await statusCloud())) throw new Error('Variabel SUPABASE_URL / SUPABASE_ANON_KEY belum diisi di Vercel Environment Variables (Settings → Environment Variables), lalu deploy ulang.')
  if (!tokenCloud()) return 'Variabel server terisi. Login lewat portal untuk menguji dorong data.'
  return (await panggil({ method: 'POST', body: { action: 'test' } })).pesan
}

export default { id: 'cloud', label: 'Supabase otomatis', pull, push, test }
