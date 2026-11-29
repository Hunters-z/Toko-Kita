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

import http from 'node:http'
import crypto from 'node:crypto'
import mysql from 'mysql2/promise'

const DB_KEY = 'toko_kita_db_v1'
const MAX_BODY_BYTES = 10 * 1024 * 1024 // 10 MB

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
  return Boolean(ALLOWED_ORIGIN) && origin === ALLOWED_ORIGIN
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

  // Auth: semua /api/* KECUALI /api/health wajib X-Api-Key.
  if (path.startsWith('/api/') && path !== '/api/health' && !authorized(req)) {
    log(method, path, 401)
    return sendJson(res, 401, { error: 'API key tidak valid' }, origin)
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
  console.log(`CORS origin: ${ALLOWED_ORIGIN || '(tidak ada — semua ditolak)'}`)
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
