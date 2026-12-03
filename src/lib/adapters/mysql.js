// Toko Kita — Adapter MySQL (server sendiri).
//
// Adapter ini TIDAK bicara langsung ke MySQL (browser tidak bisa) —
// ia bicara ke server API tipis di server/index.js, yang menyimpan
// SELURUH objek DB toko ke SATU baris key-value (kv_store,
// key = 'toko_kita_db_v1').
//
// Bentuk cfg yang dipakai (diisi integrator, mis. dari pengaturan toko):
//   cfg = { mysql: { apiUrl: 'https://api.example.com', apiKey: '...' } }
//
// Interface yang diekspor (dipakai src/lib/db.js):
//   { id, label, pull(cfg), push(cfg, db), test(cfg) }
//
// Catatan keamanan: API key TIDAK PERNAH di-log di file ini.

const FETCH_TIMEOUT_MS = 15000

function normalizeApiUrl(apiUrl) {
  if (typeof apiUrl !== 'string') return ''
  return apiUrl.trim().replace(/\/+$/, '')
}

function getMysqlCfg(cfg) {
  const mysql = cfg && typeof cfg === 'object' ? cfg.mysql : null
  if (!mysql || typeof mysql !== 'object') return { apiUrl: '', apiKey: '' }
  return {
    apiUrl: normalizeApiUrl(mysql.apiUrl),
    apiKey: typeof mysql.apiKey === 'string' ? mysql.apiKey : '',
  }
}

function requireApiUrl(apiUrl) {
  if (!apiUrl) throw new Error('URL server MySQL belum diisi.')
}

function requireApiKey(apiKey) {
  if (!apiKey) throw new Error('API key MySQL belum diisi.')
}

async function requestJson(url, { apiKey, method = 'GET', body } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    const res = await fetch(url, {
      method,
      signal: controller.signal,
      headers: {
        ...(apiKey ? { 'X-Api-Key': apiKey } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    })

    let data = null
    const text = await res.text()
    if (text) {
      try {
        data = JSON.parse(text)
      } catch {
        throw new Error('Respons server MySQL bukan JSON yang valid.')
      }
    }

    if (!res.ok) {
      const pesanServer =
        data && typeof data.error === 'string' && data.error ? `: ${data.error}` : ''
      if (res.status === 401) {
        throw new Error(`API key MySQL ditolak oleh server${pesanServer}.`)
      }
      throw new Error(`Server MySQL menjawab HTTP ${res.status}${pesanServer}.`)
    }
    return data
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Koneksi ke server MySQL habis waktu (15 detik).')
    }
    if (err instanceof TypeError) {
      // fetch gagal total (server mati, DNS, CORS diblokir, dsb.)
      throw new Error(`Tidak bisa terhubung ke server MySQL: ${err.message}`)
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Tarik seluruh DB dari server. Kembalikan objek DB, atau null bila
 * server belum pernah menyimpan apa pun (belum ada baris).
 */
export async function pull(cfg) {
  const { apiUrl, apiKey } = getMysqlCfg(cfg)
  requireApiUrl(apiUrl)
  requireApiKey(apiKey)
  const data = await requestJson(`${apiUrl}/api/db`, { apiKey })
  if (!data || typeof data !== 'object' || !('db' in data)) {
    throw new Error('Respons server MySQL tidak berisi data DB.')
  }
  if (data.db === null) return null
  if (typeof data.db !== 'object' || Array.isArray(data.db)) {
    throw new Error('Data DB dari server MySQL tidak valid.')
  }
  return data.db
}

/**
 * Dorong seluruh DB ke server (menimpa baris yang ada).
 */
export async function push(cfg, db) {
  const { apiUrl, apiKey } = getMysqlCfg(cfg)
  requireApiUrl(apiUrl)
  requireApiKey(apiKey)
  if (!db || typeof db !== 'object' || Array.isArray(db)) {
    throw new Error('Data DB yang akan dikirim tidak valid.')
  }
  await requestJson(`${apiUrl}/api/db`, { apiKey, method: 'POST', body: { db } })
}

/**
 * Uji koneksi ke server. /api/health WAJIB auth (X-Api-Key) sejak perbaikan
 * TK1-D2-F3 — bukan lagi endpoint publik. Header API key disertakan. Supaya "Uji Koneksi" benar-benar
 * memvalidasi API key (bukan cuma servernya hidup), setelah health OK
 * dilakukan juga GET /api/db yang WAJIB auth: kunci salah -> 401 ->
 * pesan "API key ditolak" (requestJson sudah memetakan 401 ke pesan itu).
 * Tanpa langkah ini, kunci salah tetap lolos uji dan baru gagal saat sinkron.
 */
export async function test(cfg) {
  const { apiUrl, apiKey } = getMysqlCfg(cfg)
  requireApiUrl(apiUrl)
  requireApiKey(apiKey)
  const data = await requestJson(`${apiUrl}/api/health`, { apiKey })
  if (!data || data.ok !== true) {
    throw new Error('Server MySQL tidak menjawab dengan benar.')
  }
  const statusDb = data.db === 'ok' ? 'ok' : 'error'
  // Validasi API key lewat endpoint ber-auth.
  await requestJson(`${apiUrl}/api/db`, { apiKey })
  if (data.db === 'ok') {
    return 'Koneksi ke server MySQL berhasil (database: ok, API key valid).'
  }
  return (
    `Koneksi ke server MySQL berhasil, API key valid, tapi database: ${statusDb} ` +
    '(periksa koneksi MySQL di server).'
  )
}

export const mysqlAdapter = {
  id: 'mysql',
  label: 'MySQL (server sendiri)',
  pull,
  push,
  test,
}

export default mysqlAdapter
