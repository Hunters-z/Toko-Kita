// Proxy Firebase (Cloud Firestore) Toko-Kita — alternatif Supabase/
// Turso, setara penuh: login PIN, portal pelanggan, push terjaga
// karyawan, subset etalase publik (logika bersama api/_cloud-core.js).
//
// Kredensial hanya di Environment Variables Vercel (server-side,
// tanpa VITE_): FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL +
// FIREBASE_PRIVATE_KEY dari service account (Firebase Console →
// Project settings → Service accounts → Generate new private key).
// Private key tidak pernah sampai ke browser/bundle dan browser
// tidak pernah bicara ke googleapis.com — hanya ke /api/firebase
// dengan token sesi 12 jam hasil login PIN. Pemindai situs tidak
// menemukan kunci apa pun. Firestore Rules sebaiknya deny-all
// (allow read, write: if false;) — service account melewati Rules
// lewat IAM, jadi akses langsung dari internet tertutup total.
//
// Data satu dokumen JSON di koleksi toko_kita_kv. Batas dokumen
// Firestore 1 MiB: JSON besar dipecah otomatis jadi potongan
// (chunk) di dokumen toko_kita_db_v1_c0, _c1, … dan dokumen utama
// menyimpan jumlah potongannya. Panduan: README.md Backend Data.
import { createSign } from 'node:crypto'
import { buatHandlerCloud } from './_cloud-core.js'

const COLLECTION = 'toko_kita_kv'
const DOC_ID = 'toko_kita_db_v1'
// 300 ribu karakter per potongan: aman di bawah 1 MiB walau teks
// penuh karakter multibyte (emoji dll).
const UKURAN_POTONGAN = 300000

function env() {
  const projectId = String(process.env.FIREBASE_PROJECT_ID || '').trim()
  const clientEmail = String(process.env.FIREBASE_CLIENT_EMAIL || '').trim()
  // Di Vercel private key ditempel apa adanya dari JSON service
  // account (baris baru sebagai \n literal) — kembalikan jadi
  // baris baru asli. Tanda kutip pembungkus ikut dibuang.
  const privateKey = String(process.env.FIREBASE_PRIVATE_KEY || '')
    .trim().replace(/^"|"$/g, '').replace(/\\n/g, '\n')
  const sah = /^[a-z0-9][a-z0-9-]*[a-z0-9]$/.test(projectId)
    && /^[^@\s]+@[^@\s]+\.iam\.gserviceaccount\.com$/.test(clientEmail)
    && privateKey.includes('BEGIN PRIVATE KEY')
  return { projectId, clientEmail, privateKey, configured: sah }
}

// OAuth2 service account: JWT RS256 ditandatangani private key di
// server, ditukar access token datastore. Token di-cache per
// instance sampai hampir kedaluwarsa.
let tokenCache = { nilai: '', sampai: 0 }
async function accessToken() {
  if (tokenCache.nilai && tokenCache.sampai > Date.now() + 60000) return tokenCache.nilai
  const { clientEmail, privateKey } = env()
  const sekarang = Math.floor(Date.now() / 1000)
  const b64 = obj => Buffer.from(JSON.stringify(obj)).toString('base64url')
  const klaim = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({
    iss: clientEmail,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    iat: sekarang, exp: sekarang + 3600,
  })
  const tandaTangan = createSign('RSA-SHA256').update(klaim).sign(privateKey, 'base64url')
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${klaim}.${tandaTangan}`,
    }),
  })
  const data = await r.json().catch(() => null)
  if (!r.ok || !data?.access_token) {
    throw new Error('Firebase menolak kredensial service account — periksa FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY di Vercel Environment Variables.')
  }
  tokenCache = { nilai: data.access_token, sampai: Date.now() + (Number(data.expires_in) || 3600) * 1000 }
  return tokenCache.nilai
}

async function firestore(path, opts = {}) {
  const { projectId } = env()
  const token = await accessToken()
  const r = await fetch(
    `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${path}`,
    { ...opts, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(opts.headers || {}) } },
  )
  if (r.status === 404) return null
  const data = await r.json().catch(() => null)
  if (!r.ok) {
    const pesan = data?.error?.message || `Firestore menjawab HTTP ${r.status}`
    throw Object.assign(new Error(pesan), { status: r.status })
  }
  return data
}

const bacaDokumen = id => firestore(`${COLLECTION}/${id}`)
async function tulisDokumen(id, fields) {
  const mask = Object.keys(fields).map(k => `updateMask.fieldPaths=${k}`).join('&')
  await firestore(`${COLLECTION}/${id}?${mask}`, {
    method: 'PATCH',
    body: JSON.stringify({ fields }),
  })
}

export default buatHandlerCloud({
  nama: 'Firebase',
  configured: () => env().configured,
  mode: () => (env().configured ? 'firebase' : ''),
  pesanBelumKonfigurasi: 'Variabel FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY belum diisi di Vercel Environment Variables.',
  kunciToken: () => String(process.env.CLOUD_TOKEN_SECRET || process.env.FIREBASE_PRIVATE_KEY || ''),
  async tarik() {
    const utama = await bacaDokumen(DOC_ID)
    if (!utama) return null
    const fields = utama.fields || {}
    let teks = fields.value?.stringValue
    if (!teks) {
      const jumlah = Number(fields.chunks?.integerValue || 0)
      if (!jumlah) return null
      const potongan = await Promise.all(
        Array.from({ length: jumlah }, (_, i) => bacaDokumen(`${DOC_ID}_c${i}`)),
      )
      if (potongan.some(d => typeof d?.fields?.value?.stringValue !== 'string')) {
        throw new Error('Data Firebase tidak utuh (potongan hilang) — sinkron ulang dari perangkat admin.')
      }
      teks = potongan.map(d => d.fields.value.stringValue).join('')
    }
    try {
      const value = JSON.parse(teks)
      return value && typeof value === 'object' ? value : null
    } catch { return null }
  },
  async simpan(db) {
    const teks = JSON.stringify(db)
    const sekarang = new Date().toISOString()
    if (teks.length <= UKURAN_POTONGAN) {
      await tulisDokumen(DOC_ID, {
        value: { stringValue: teks },
        chunks: { integerValue: '0' },
        updated_at: { timestampValue: sekarang },
      })
      return
    }
    const potongan = []
    for (let i = 0; i < teks.length; i += UKURAN_POTONGAN) potongan.push(teks.slice(i, i + UKURAN_POTONGAN))
    // Potongan ditulis dulu, dokumen utama (penunjuk jumlah) terakhir,
    // supaya pembaca tidak pernah menunjuk potongan yang belum ada.
    // Potongan sisa dari data yang dulu lebih besar diabaikan pembaca.
    for (let i = 0; i < potongan.length; i++) {
      await tulisDokumen(`${DOC_ID}_c${i}`, { value: { stringValue: potongan[i] } })
    }
    await tulisDokumen(DOC_ID, {
      value: { stringValue: '' },
      chunks: { integerValue: String(potongan.length) },
      updated_at: { timestampValue: sekarang },
    })
  },
  async ujiBaca() {
    await bacaDokumen(DOC_ID)
    return 'Variabel server terisi dan Firestore bisa dibaca (koleksi toko_kita_kv).'
  },
})
