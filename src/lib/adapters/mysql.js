// Toko Kita — Adapter MySQL (server sendiri).
//
// Browser TIDAK memegang kunci database apa pun: password MySQL dan
// rahasia penandatangan sesi hanya ada di env server (server/index.js).
// Browser login dengan username + PIN (diverifikasi server terhadap
// hash PIN di database), lalu memegang token sesi 12 jam — pola yang
// sama persis dengan adapter cloud Supabase. Pemindai situs tidak akan
// menemukan kunci apa pun di bundle/localStorage selain token sesi
// berumur pendek itu.
//
// cfg = { mysql: { apiUrl: 'https://api.example.com' } }  (URL saja)
// Interface: { id, label, pull(cfg), push(cfg, db), test(cfg) }

const FETCH_TIMEOUT_MS = 15000
const TOKEN_KEY = 'tk_mysql_token'
const TERISI_KEY = 'tk_mysql_terisi' // server sudah berisi data (bukan seed pertama)
const TOKEN_MS = 12 * 60 * 60 * 1000

function normalizeApiUrl(apiUrl) {
  if (typeof apiUrl !== 'string') return ''
  return apiUrl.trim().replace(/\/+$/, '')
}
function getMysqlCfg(cfg) {
  const mysql = cfg && typeof cfg === 'object' ? cfg.mysql : null
  return { apiUrl: normalizeApiUrl(mysql?.apiUrl) }
}
function requireApiUrl(apiUrl) {
  if (!apiUrl) throw new Error('URL server MySQL belum diisi di Pengaturan → Backend Data.')
}

function expDariToken(token) {
  try {
    const payload = JSON.parse(atob(String(token).split('.')[0].replace(/-/g, '+').replace(/_/g, '/')))
    if (Number.isFinite(payload.exp)) return payload.exp
  } catch {}
  return Date.now() + TOKEN_MS
}
export function simpanTokenMysql(apiUrl, token) {
  try {
    if (!token) return
    localStorage.setItem(TOKEN_KEY, JSON.stringify({ token, exp: expDariToken(token), apiUrl: normalizeApiUrl(apiUrl) }))
  } catch {}
}
export function hapusTokenMysql() {
  try { localStorage.removeItem(TOKEN_KEY) } catch {}
}
function bacaTokenMysql(apiUrl) {
  try {
    const rec = JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null')
    if (!rec?.token) return null
    // Token terikat URL server penerbitnya; ganti URL = login ulang.
    if (rec.apiUrl && normalizeApiUrl(apiUrl) && rec.apiUrl !== normalizeApiUrl(apiUrl)) return null
    if (rec.exp > Date.now()) return rec
    hapusTokenMysql()
  } catch {}
  return null
}
function tandaiTerisi(apiUrl, terisi) {
  try {
    if (terisi) localStorage.setItem(TERISI_KEY, normalizeApiUrl(apiUrl))
    else if (localStorage.getItem(TERISI_KEY) === normalizeApiUrl(apiUrl)) localStorage.removeItem(TERISI_KEY)
  } catch {}
}
function serverTerisi(apiUrl) {
  try { return localStorage.getItem(TERISI_KEY) === normalizeApiUrl(apiUrl) } catch { return false }
}

async function requestJson(url, { token, method = 'GET', body } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    const res = await fetch(url, {
      method,
      signal: controller.signal,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    })
    let data = null
    const text = await res.text()
    if (text) {
      try { data = JSON.parse(text) } catch { throw new Error('Respons server MySQL bukan JSON yang valid.') }
    }
    if (!res.ok) {
      const pesan = data && typeof data.error === 'string' && data.error ? data.error : `Server MySQL menjawab HTTP ${res.status}.`
      throw Object.assign(new Error(pesan), { status: res.status })
    }
    return data
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError')
      throw new Error('Koneksi ke server MySQL habis waktu (15 detik).')
    if (err instanceof TypeError)
      throw new Error(`Tidak bisa terhubung ke server MySQL: ${err.message}`)
    throw err
  } finally {
    clearTimeout(timer)
  }
}

// Login perangkat baru: PIN diverifikasi server, data utuh + token kembali.
export async function loginMysql(apiUrl, username, pin) {
  const url = normalizeApiUrl(apiUrl)
  requireApiUrl(url)
  const data = await requestJson(`${url}/api/login`, { method: 'POST', body: { username, pin } })
  simpanTokenMysql(url, data.token)
  tandaiTerisi(url, true)
  return data
}
// Login portal sidik jari lewat server MySQL sendiri: tantangan +
// assertion diperiksa server (sama seperti proxy cloud).
export async function sidikTantanganMysql(apiUrl) {
  const url = normalizeApiUrl(apiUrl); requireApiUrl(url)
  return requestJson(`${url}/api/login`, { method: 'POST', body: { action: 'sidik-tantangan' } })
}
export async function sidikLoginMysql(apiUrl, payload) {
  const url = normalizeApiUrl(apiUrl); requireApiUrl(url)
  const data = await requestJson(`${url}/api/login`, { method: 'POST', body: { action: 'sidik-login', ...payload } })
  simpanTokenMysql(url, data.token); tandaiTerisi(url, true)
  return data
}
// Server sudah berisi data? (subset publik non-null) — dipakai portal
// login untuk tahu toko sudah terpasang di server MySQL.
export async function mysqlTerisi(apiUrl) {
  const url = normalizeApiUrl(apiUrl)
  if (!url) return false
  try {
    const data = await requestJson(`${url}/api/db`)
    return Boolean(data?.db)
  } catch { return false }
}
export async function refreshTokenMysql(cfg) {
  const { apiUrl } = getMysqlCfg(cfg)
  const rec = bacaTokenMysql(apiUrl)
  if (!apiUrl || !rec) return false
  try {
    const data = await requestJson(`${apiUrl}/api/refresh`, { token: rec.token, method: 'POST', body: {} })
    if (!data.token) return false
    simpanTokenMysql(apiUrl, data.token)
    return true
  } catch { return false }
}

/**
 * Tarik DB dari server. Dengan token sesi: data utuh. Tanpa token:
 * subset etalase publik saja (atau null bila server masih kosong).
 */
export async function pull(cfg) {
  const { apiUrl } = getMysqlCfg(cfg)
  requireApiUrl(apiUrl)
  const rec = bacaTokenMysql(apiUrl)
  const data = await requestJson(`${apiUrl}/api/db`, { token: rec?.token })
  if (!data || typeof data !== 'object' || !('db' in data))
    throw new Error('Respons server MySQL tidak berisi data DB.')
  tandaiTerisi(apiUrl, data.db != null)
  if (data.db === null) return null
  if (typeof data.db !== 'object' || Array.isArray(data.db))
    throw new Error('Data DB dari server MySQL tidak valid.')
  return data.db
}

/**
 * Dorong seluruh DB ke server (token sesi wajib). Satu pengecualian:
 * seed pertama saat server masih kosong sama sekali — server hanya
 * menerima dorongan tanpa token dalam keadaan itu, sesudahnya terkunci.
 */
export async function push(cfg, db) {
  const { apiUrl } = getMysqlCfg(cfg)
  requireApiUrl(apiUrl)
  if (!db || typeof db !== 'object' || Array.isArray(db))
    throw new Error('Data DB yang akan dikirim tidak valid.')
  const rec = bacaTokenMysql(apiUrl)
  if (!rec && serverTerisi(apiUrl))
    throw new Error('Belum login MySQL — masuk lewat portal supaya perubahan bisa didorong ke server.')
  if (rec && rec.exp - Date.now() < 60 * 60 * 1000) await refreshTokenMysql(cfg)
  const token = bacaTokenMysql(apiUrl)?.token
  try {
    const hasil = await requestJson(`${apiUrl}/api/db`, { token, method: 'POST', body: { db } })
    // Push yang mengganti PIN sendiri mengembalikan token pengganti
    // (token lama mati saat PIN berubah) — simpan supaya sesi lanjut.
    if (hasil?.token) simpanTokenMysql(apiUrl, hasil.token)
    tandaiTerisi(apiUrl, true)
  } catch (e) {
    if (e.status === 401 && token && await refreshTokenMysql(cfg)) {
      const hasil = await requestJson(`${apiUrl}/api/db`, { token: bacaTokenMysql(apiUrl)?.token, method: 'POST', body: { db } })
      if (hasil?.token) simpanTokenMysql(apiUrl, hasil.token)
      tandaiTerisi(apiUrl, true)
      return
    }
    if (e.status === 401 && token) hapusTokenMysql()
    throw e
  }
}

/**
 * Uji koneksi: /api/health publik hanya menjawab {ok:true} (tanpa
 * status database). Detail database hanya untuk token sesi sah.
 */
export async function test(cfg) {
  const { apiUrl } = getMysqlCfg(cfg)
  requireApiUrl(apiUrl)
  const data = await requestJson(`${apiUrl}/api/health`)
  if (!data || data.ok !== true) throw new Error('Server MySQL tidak menjawab dengan benar.')
  const rec = bacaTokenMysql(apiUrl)
  if (!rec) return 'Server MySQL hidup. Masuk lewat portal (username + PIN) untuk menguji database dan dorong data — tidak ada kunci yang perlu diisi di browser.'
  const hasil = await requestJson(`${apiUrl}/api/test`, { token: rec.token, method: 'POST', body: {} })
  return hasil?.pesan || 'Koneksi ke server MySQL berhasil.'
}

export const mysqlAdapter = { id: 'mysql', label: 'MySQL (server sendiri)', pull, push, test }
export default mysqlAdapter
