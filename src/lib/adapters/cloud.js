// Adapter cloud otomatis: browser bicara ke proxy server /api/cloud.
// Anon key Supabase hanya ada di Environment Variables Vercel
// (server-side) — tidak pernah sampai ke browser/bundle/localStorage.
import { variabelDiMemori } from '../variabelCloud.js'
const TOKEN_KEY = 'tk_cloud_token'
// Token dorong cloud disimpan di localStorage dengan umur sama seperti
// sesi admin/pegawai (12 jam) — bukan sessionStorage. Dulu token hilang
// saat tab ditutup sedangkan sesi admin (localStorage, 12 jam) bertahan,
// jadi admin masuk tanpa login portal tapi dorong data ditolak
// "Belum login cloud" dan sinkron terlihat tidak jalan.
const TOKEN_MS = 12 * 60 * 60 * 1000
function expDariToken(token) {
  try {
    const payload = JSON.parse(atob(String(token).split('.')[0].replace(/-/g, '+').replace(/_/g, '/')))
    if (Number.isFinite(payload.exp)) return payload.exp
  } catch {}
  return Date.now() + TOKEN_MS
}
export function simpanTokenCloud(token) {
  try {
    if (!token) return
    localStorage.setItem(TOKEN_KEY, JSON.stringify({ token, exp: expDariToken(token) }))
    sessionStorage.removeItem(TOKEN_KEY)
  } catch {}
}
export function hapusTokenCloud() {
  try { localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY) } catch {}
}
function bacaTokenCloud() {
  try {
    const mentah = localStorage.getItem(TOKEN_KEY)
    if (mentah) {
      try {
        const rec = JSON.parse(mentah)
        if (rec?.token && rec.exp > Date.now()) return rec
        if (rec?.token) { hapusTokenCloud(); return null }
      } catch {
        // Format lama: token polos tanpa bungkus exp.
        if (expDariToken(mentah) > Date.now()) return { token: mentah, exp: expDariToken(mentah) }
        hapusTokenCloud(); return null
      }
    }
    // Migrasi token lama dari sessionStorage (sebelum perbaikan ini).
    const lama = sessionStorage.getItem(TOKEN_KEY)
    if (lama && expDariToken(lama) > Date.now()) {
      simpanTokenCloud(lama)
      return { token: lama, exp: expDariToken(lama) }
    }
  } catch {}
  return null
}
function tokenCloud() { return bacaTokenCloud()?.token || '' }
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
  if (!r.ok) throw Object.assign(new Error(data.error || `Server cloud menjawab HTTP ${r.status}.`), { status: r.status })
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
// Perpanjang token yang masih sah lewat proxy (tanpa PIN ulang) supaya
// sinkron otomatis tetap jalan selama sesi admin/pegawai berlaku.
export async function refreshTokenCloud() {
  if (!tokenCloud()) return false
  try {
    const data = await panggil({ method: 'POST', body: { action: 'refresh' } })
    if (!data.token) return false
    simpanTokenCloud(data.token)
    return true
  } catch { return false }
}
async function push(cfg, db) {
  const rec = bacaTokenCloud()
  if (!rec) throw new Error('Belum login cloud — masuk lewat portal supaya perubahan bisa didorong ke Supabase.')
  // Token hampir kedaluwarsa (<1 jam): perpanjang dulu sebelum mendorong.
  if (rec.exp - Date.now() < 60 * 60 * 1000) await refreshTokenCloud()
  try {
    await panggil({ method: 'POST', body: { action: 'push', db } })
  } catch (e) {
    // Token ditolak server tapi masih tercatat: coba refresh sekali,
    // lalu dorong ulang sekali. Gagal lagi -> error asli diteruskan.
    if (e.status === 401 && await refreshTokenCloud()) {
      await panggil({ method: 'POST', body: { action: 'push', db } })
      return
    }
    if (e.status === 401) hapusTokenCloud()
    throw e
  }
}
async function test() {
  if (!(await statusCloud())) throw new Error('Variabel SUPABASE_URL / SUPABASE_ANON_KEY belum diisi di Vercel Environment Variables (Settings → Environment Variables), lalu deploy ulang.')
  if (!tokenCloud()) return 'Variabel server terisi. Login lewat portal untuk menguji dorong data.'
  return (await panggil({ method: 'POST', body: { action: 'test' } })).pesan
}

export default { id: 'cloud', label: 'Supabase otomatis', pull, push, test }
