// Validasi kupon/gift card di server (2026-12-27): daftar kode aktif
// tidak lagi dikirim ke perangkat karyawan, jadi kasir tidak bisa
// membaca kode/saldo dari DevTools/localStorage. Kasir mengetik kode
// dari pelanggan, server menjawab hasil kode itu saja.
//
// Mengembalikan null bila tidak ada sesi cloud/MySQL (mode lokal):
// pemanggil jatuh ke validasi lokal src/lib/pos.js seperti sebelumnya.
// Error jaringan/server juga null (jatuh ke lokal) — tetapi bila
// server MENJAWAB ok:false, jawaban itu yang dipakai, bukan lokal.
import { getBackendConfig } from './db.js'

const PROXY = {
  cloud: ['/api/cloud', 'tk_cloud_token'],
  turso: ['/api/turso', 'tk_turso_token'],
  firebase: ['/api/firebase', 'tk_firebase_token'],
}

function bacaToken(key) {
  try {
    const rec = JSON.parse(localStorage.getItem(key) || 'null')
    if (rec?.token && (!rec.exp || rec.exp > Date.now())) return rec
  } catch {}
  return null
}

function tujuan() {
  const cfg = getBackendConfig()
  if (PROXY[cfg.adapter]) {
    const [endpoint, tokenKey] = PROXY[cfg.adapter]
    const rec = bacaToken(tokenKey)
    return rec ? { url: endpoint, token: rec.token } : null
  }
  if (cfg.adapter === 'mysql' && cfg.mysql?.apiUrl) {
    const rec = bacaToken('tk_mysql_token')
    if (!rec) return null
    return { url: `${String(cfg.mysql.apiUrl).replace(/\/+$/, '')}/api/kupon`, token: rec.token }
  }
  return null
}

async function panggil(body) {
  const t = tujuan()
  if (!t) return null
  try {
    const r = await fetch(t.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t.token}` },
      body: JSON.stringify(body),
    })
    const data = await r.json().catch(() => null)
    if (!r.ok || !data || typeof data.ok !== 'boolean') return null
    return data
  } catch {
    return null
  }
}

export const adaSesiKuponServer = () => Boolean(tujuan())
export const cekKuponServer = (code, subtotal) => panggil({ action: 'coupon-check', code, subtotal })
export const cekGiftServer = code => panggil({ action: 'gift-check', code })
export const tebusKuponServer = payload => panggil({ action: 'coupon-redeem', ...payload })
