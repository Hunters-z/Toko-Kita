// Pabrik adapter proxy cloud: browser bicara ke proxy server sendiri
// (/api/cloud Supabase, /api/turso Turso, /api/firebase Firebase).
// Kunci database hanya ada di Environment Variables Vercel (server) — tidak pernah sampai ke
// browser/bundle/localStorage, dan browser tidak pernah mengirim
// kunci apa pun. Yang dipegang browser hanya token sesi 12 jam hasil
// login PIN terverifikasi server.
export function buatAdapterProxy({ id, label, endpoint, tokenKey, namaServer, pesanBelumKonfigurasi }) {
const TOKEN_KEY = tokenKey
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
function simpanTokenCloud(token) {
  try {
    if (!token) return
    localStorage.setItem(TOKEN_KEY, JSON.stringify({ token, exp: expDariToken(token) }))
    sessionStorage.removeItem(TOKEN_KEY)
  } catch {}
}
function hapusTokenCloud() {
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
    r = await fetch(endpoint + (opts.query || ''), {
      method: opts.method || 'GET',
      headers: { 'Content-Type': 'application/json', ...(tokenCloud() ? { Authorization: `Bearer ${tokenCloud()}` } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    })
  } catch {
    throw new Error(`Tidak bisa menghubungi server ${namaServer} — periksa koneksi internet.`)
  }
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(data.error || `Server cloud menjawab HTTP ${r.status}.`), { status: r.status })
  return data
}

async function status() {
  try { return Boolean((await panggil({ query: '?status=1' })).configured) } catch { return false }
}
// Login perangkat baru: PIN diverifikasi server, data utuh + token kembali.
async function login(username, pin) {
  const data = await panggil({ method: 'POST', body: { action: 'login', username, pin } })
  simpanTokenCloud(data.token)
  return data
}
// Login portal sidik jari: tantangan diterbitkan server, assertion
// WebAuthn diperiksa server terhadap kunci publik terdaftar.
async function sidikTantangan() {
  return panggil({ method: 'POST', body: { action: 'sidik-tantangan' } })
}
async function sidikLogin(payload) {
  const data = await panggil({ method: 'POST', body: { action: 'sidik-login', ...payload } })
  simpanTokenCloud(data.token)
  return data
}

async function pull() {
  const data = await panggil()
  return data.db || null
}
// Perpanjang token yang masih sah lewat proxy (tanpa PIN ulang) supaya
// sinkron otomatis tetap jalan selama sesi admin/pegawai berlaku.
async function refreshToken() {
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
  // Tanpa token tetap dicoba sekali: server hanya menerima dorongan
  // tanpa token sebagai seed pertama saat cloud kosong; selain itu 401.
  // Token hampir kedaluwarsa (<1 jam): perpanjang dulu sebelum mendorong.
  if (rec && rec.exp - Date.now() < 60 * 60 * 1000) await refreshToken()
  try {
    const hasil = await panggil({ method: 'POST', body: { action: 'push', db } })
    // Push yang mengganti PIN sendiri mengembalikan token pengganti
    // (token lama mati saat PIN berubah) — simpan supaya sesi lanjut.
    if (hasil?.token) simpanTokenCloud(hasil.token)
  } catch (e) {
    // Token ditolak server tapi masih tercatat: coba refresh sekali,
    // lalu dorong ulang sekali. Gagal lagi -> error asli diteruskan.
    if (e.status === 401 && await refreshToken()) {
      const hasil = await panggil({ method: 'POST', body: { action: 'push', db } })
      if (hasil?.token) simpanTokenCloud(hasil.token)
      return
    }
    if (e.status === 401) hapusTokenCloud()
    throw e
  }
}
async function test() {
  if (!(await status())) throw new Error(pesanBelumKonfigurasi)
  if (!tokenCloud()) return 'Variabel server terisi. Login lewat portal untuk menguji dorong data.'
  return (await panggil({ method: 'POST', body: { action: 'test' } })).pesan
}

return { adapter: { id, label, pull, push, test }, status, login, sidikTantangan, sidikLogin, refreshToken, simpanToken: simpanTokenCloud, hapusToken: hapusTokenCloud }
}
