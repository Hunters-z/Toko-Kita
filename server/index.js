// Toko Kita — Server API tipis untuk adapter MySQL.
//
// Satu file, Node.js stdlib (http) + mysql2 saja. Tugasnya cuma satu:
// menyimpan SELURUH objek DB toko ke SATU baris key-value (kv_store,
// key = 'toko_kita_db_v1') dan mengambilnya kembali. Browser tidak bisa
// bicara langsung ke MySQL, jadi server ini yang menjadi perantaranya.
//
// Env vars (lihat README.md):
//   MYSQL_HOST (default 127.0.0.1), MYSQL_PORT (default 3306),
//   MYSQL_USER, MYSQL_PASSWORD, MYSQL_DATABASE,
//   API_KEY (WAJIB — server menolak start bila kosong),
//   ALLOWED_ORIGIN (WAJIB diisi — bila kosong, semua origin ditolak CORS),
//   HOST (default 127.0.0.1), PORT (default 3001)
//
// RATE LIMIT (TK1-D2-F3, 2026-12-03, di bawah): semua /api/* dibatasi
// 120 req/menit/IP, dan kegagalan auth dibatasi 10x/5 menit/IP (lebih
// dari itu -> 429 + Retry-After). /api/health WAJIB X-Api-Key seperti
// endpoint /api/* lain — adapter MySQL sudah mengirim header itu ke
// health (src/lib/adapters/mysql.js test()).

import http from 'node:http'
import crypto from 'node:crypto'
import mysql from 'mysql2/promise'

const DB_KEY = 'toko_kita_db_v1'
const MAX_BODY_BYTES = 10 * 1024 * 1024 // 10 MB

const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGIN || '').split(',').map(x=>x.trim()).filter(Boolean)
const {
  MYSQL_HOST = '127.0.0.1',
  MYSQL_PORT = '3306',
  MYSQL_USER,
  MYSQL_PASSWORD,
  MYSQL_DATABASE,
  API_KEY,
  ALLOWED_ORIGIN = '',
  HOST = '127.0.0.1',
  PORT = '3001',
} = process.env

if (!API_KEY) {
  console.error(
    'ERROR: env API_KEY wajib diisi. Server tidak bisa start tanpa API key.\n' +
      'Contoh: API_KEY=$(openssl rand -hex 32) node index.js',
  )
  process.exit(1)
}

if (!ALLOWED_ORIGIN) {
  console.warn(
    'PERINGATAN: env ALLOWED_ORIGIN kosong — semua origin akan DITOLAK CORS ' +
      '(tidak ada header Access-Control-Allow-Origin). Isi dengan asal aplikasi, ' +
      'mis. https://toko.example.com',
  )
}

// Pool dibuat malas (lazy): koneksi baru dicoba saat ada query. Jadi kalau
// MySQL belum jalan, server tetap start dan /api/health menjawab db:'error'.
const pool = mysql.createPool({
  host: MYSQL_HOST,
  port: Number(MYSQL_PORT),
  user: MYSQL_USER,
  password: MYSQL_PASSWORD,
  database: MYSQL_DATABASE,
  waitForConnections: true,
  connectionLimit: 5,
  connectTimeout: 5000, // supaya /api/health tidak menggantung lama
})

// --- util ---

function log(method, path, status) {
  console.log(`${new Date().toISOString()} ${method} ${path} ${status}`)
}

function sendJson(res, status, obj, origin) {
  applyCors(res, origin)
  const body = JSON.stringify(obj)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  })
  res.end(body)
  return status
}

function isAllowedOrigin(origin) {
  return ALLOWED_ORIGINS.includes(origin)
}

function applyCors(res, origin) {
  // Hanya origin yang sama persis dengan ALLOWED_ORIGIN yang mendapat header.
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
  }
}

function authorized(req) {
  const given = req.headers['x-api-key']
  if (typeof given !== 'string' || !given) return false
  // Perbandingan waktu-konstan supaya tidak bisa ditebak lewat timing.
  const a = Buffer.from(given)
  const b = Buffer.from(API_KEY)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

// --- rate limiting (TK1-D2-F3, 2026-12-03) ---
// Pembatas per-IP di memori, stdlib saja (tanpa dependensi). Dua ember:
//   - umum: 120 request/menit/IP untuk semua /api/* (termasuk health),
//     supaya satu klien tidak membanjiri server / MySQL;
//   - gagal-auth: 10 kegagalan/5 menit/IP — menahan brute force API key
//     (kunci salah berulang -> 429, bukan 401 terus-menerus).
// Batas ini per proses server (restart = ember kosong). Untuk deployment
// multi-proses / di belakang load balancer, pakai pembatas di proxy.
const RATE_LIMIT_WINDOW_MS = 60 * 1000
const RATE_LIMIT_MAX = 120
const AUTH_FAIL_WINDOW_MS = 5 * 60 * 1000
const AUTH_FAIL_MAX = 10
const rateBuckets = new Map() // ip -> { windowStart, count }
const authFailBuckets = new Map() // ip -> { windowStart, count }

function clientIp(req) {
  // Bila di belakang proxy tepercaya, X-Forwarded-For boleh dipakai;
  // server ini default-nya listen di 127.0.0.1 (bukan di depan publik
  // langsung), jadi header ini hanya dipercaya apa adanya.
  const fwd = req.headers['x-forwarded-for']
  const first = typeof fwd === 'string' ? fwd.split(',')[0].trim() : ''
  return first || req.socket?.remoteAddress || 'unknown'
}

function hitBucket(map, ip, windowMs, max) {
  const now = Date.now()
  // Bersihkan ember kedaluwarsa sesekali supaya Map tidak tumbuh tanpa batas.
  if (map.size > 1000) {
    for (const [k, b] of map) {
      if (now - b.windowStart >= windowMs) map.delete(k)
    }
  }
  let b = map.get(ip)
  if (!b || now - b.windowStart >= windowMs) {
    b = { windowStart: now, count: 0 }
    map.set(ip, b)
  }
  b.count += 1
  return {
    allowed: b.count <= max,
    retryAfterSec: Math.ceil((b.windowStart + windowMs - now) / 1000),
  }
}

function sendRateLimited(res, retryAfterSec, origin) {
  res.setHeader('Retry-After', String(Math.max(retryAfterSec, 1)))
  return sendJson(res, 429, { error: 'Terlalu banyak permintaan, coba lagi nanti' }, origin)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    let tooBig = false
    req.on('data', (chunk) => {
      if (tooBig) return
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        tooBig = true
        reject(Object.assign(new Error('Body melebihi 10 MB'), { code: 'BODY_TOO_LARGE' }))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (tooBig) return
      resolve(Buffer.concat(chunks).toString('utf8'))
    })
    req.on('error', reject)
  })
}

// --- handler ---

async function handleHealth(res, origin) {
  // HARUS bisa dijawab tanpa database: kalau pool gagal, tetap HTTP 200
  // dengan db:'error', supaya HTTP/auth/CORS bisa dites tanpa MySQL.
  let db = 'error'
  try {
    await pool.query('SELECT 1')
    db = 'ok'
  } catch {
    db = 'error'
  }
  return sendJson(res, 200, { ok: true, db }, origin)
}

async function handleGetDb(res, origin) {
  try {
    const [rows] = await pool.query('SELECT data FROM kv_store WHERE `key` = ?', [DB_KEY])
    if (!rows.length) return sendJson(res, 200, { db: null }, origin)
    let data = rows[0].data
    // Kolom JSON biasanya sudah diparse mysql2 jadi objek; kalau masih
    // string, parse manual.
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data)
      } catch {
        return sendJson(res, 500, { error: 'Data di server rusak' }, origin)
      }
    }
    return sendJson(res, 200, { db: data }, origin)
  } catch {
    return sendJson(res, 500, { error: 'Gagal membaca database' }, origin)
  }
}

async function handlePostDb(req, res, origin) {
  let raw
  try {
    raw = await readBody(req)
  } catch (err) {
    if (err.code === 'BODY_TOO_LARGE') {
      return sendJson(res, 413, { error: 'Body melebihi batas 10 MB' }, origin)
    }
    return sendJson(res, 400, { error: 'Body tidak bisa dibaca' }, origin)
  }

  let body
  try {
    body = JSON.parse(raw)
  } catch {
    return sendJson(res, 400, { error: 'Body JSON tidak valid' }, origin)
  }

  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      !body.db || typeof body.db !== 'object' || Array.isArray(body.db)) {
    return sendJson(res, 400, { error: 'Body harus berupa { db: <objek> }' }, origin)
  }

  const json = JSON.stringify(body.db)
  try {
    await pool.query(
      'INSERT INTO kv_store (`key`, data) VALUES (?, ?) ' +
        'ON DUPLICATE KEY UPDATE data = ?',
      [DB_KEY, json, json],
    )
    return sendJson(res, 200, { ok: true }, origin)
  } catch {
    return sendJson(res, 500, { error: 'Gagal menyimpan database' }, origin)
  }
}

// --- server ---

const server = http.createServer(async (req, res) => {
  const method = req.method || 'GET'
  const origin = req.headers.origin
  let path = '/'
  try {
    path = new URL(req.url || '/', 'http://localhost').pathname
  } catch {
    path = req.url || '/'
  }

  // Preflight CORS: tangani dulu, TANPA auth (browser tidak mengirim
  // header kustom saat preflight). Origin tak dikenal: tetap 204, tapi
  // tanpa header CORS (bukan 403).
  if (method === 'OPTIONS') {
    if (origin && isAllowedOrigin(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Vary', 'Origin')
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Api-Key')
      res.setHeader('Access-Control-Max-Age', '86400')
    }
    res.writeHead(204)
    res.end()
    log(method, path, 204)
    return
  }

  // Auth + rate limit: SEMUA /api/* wajib X-Api-Key, termasuk /api/health
  // (TK1-D2-F3 — health yang terbuka membocorkan status DB ke siapa pun
  // dan jadi titik banjir request tanpa auth). Adapter MySQL sudah
  // mengirim API key ke health, jadi "Uji Koneksi" tetap jalan.
  if (path.startsWith('/api/')) {
    const ip = clientIp(req)
    const rl = hitBucket(rateBuckets, ip, RATE_LIMIT_WINDOW_MS, RATE_LIMIT_MAX)
    if (!rl.allowed) {
      log(method, path, 429)
      return sendRateLimited(res, rl.retryAfterSec, origin)
    }
    if (!authorized(req)) {
      const af = hitBucket(authFailBuckets, ip, AUTH_FAIL_WINDOW_MS, AUTH_FAIL_MAX)
      if (!af.allowed) {
        log(method, path, 429)
        return sendRateLimited(res, af.retryAfterSec, origin)
      }
      log(method, path, 401)
      return sendJson(res, 401, { error: 'API key tidak valid' }, origin)
    }
  }

  try {
    if (method === 'GET' && path === '/api/health') {
      log(method, path, await handleHealth(res, origin))
    } else if (method === 'GET' && path === '/api/db') {
      log(method, path, await handleGetDb(res, origin))
    } else if (method === 'POST' && path === '/api/db') {
      log(method, path, await handlePostDb(req, res, origin))
    } else if (path.startsWith('/api/')) {
      log(method, path, 404)
      sendJson(res, 404, { error: 'Endpoint tidak ditemukan' }, origin)
    } else {
      log(method, path, 404)
      sendJson(res, 404, { error: 'Tidak ditemukan' }, origin)
    }
  } catch {
    // Jaga-jaga: jangan pernah bocorkan detail error ke klien.
    if (!res.headersSent) {
      log(method, path, 500)
      sendJson(res, 500, { error: 'Terjadi kesalahan di server' }, origin)
    }
  }
})

server.on('error', (err) => {
  console.error('ERROR server:', err.message)
  process.exit(1)
})

server.listen(Number(PORT), HOST, () => {
  console.log(`toko-kita-mysql-server jalan di http://${HOST}:${PORT}`)
  console.log(`MySQL: ${MYSQL_HOST}:${MYSQL_PORT}/${MYSQL_DATABASE || '(belum diisi)'}`)
  console.log(`CORS origin: ${ALLOWED_ORIGINS.join(', ') || '(tidak ada — semua ditolak)'}`)
})

// Matikan dengan rapi: tutup server dulu, lalu pool MySQL.
let shuttingDown = false
async function shutdown(signal) {
  if (shuttingDown) return
  shuttingDown = true
  console.log(`Menerima ${signal}, menutup server...`)
  server.close(async () => {
    try {
      await pool.end()
    } catch {
      // Abaikan — pool mungkin sudah tertutup / tidak pernah terhubung.
    }
    process.exit(0)
  })
  // Paksa keluar kalau ada koneksi yang menggantung.
  setTimeout(() => process.exit(0), 5000).unref()
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
