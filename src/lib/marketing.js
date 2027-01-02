// Kampanye pemasaran yang benar-benar bisa "dikirim" sebatas kemampuan lokal.
// BATAS JUJUR: tidak ada layanan pengiriman massal di aplikasi ini.
// - WhatsApp: tautan wa.me dibuka di aplikasi WhatsApp (nyata, per penerima).
// - Email: tautan mailto: dibuka di aplikasi email (nyata, per penerima).
// - SMS & email massal: HANYA tercatat sebagai antrean/template —
//   butuh layanan pengiriman (API) yang belum terhubung, jangan ditandai terkirim.
import { getStore, setStore } from './erpModulesStore.js'
import { loadDB } from './store.js'

export const CAMPAIGN_QUEUE_KEY = 'tk_campaign_queue'
export const CAMPAIGN_TEMPLATES_KEY = 'tk_campaign_templates'
export const CAMPAIGN_CLICKS_KEY = 'tk_campaign_clicks'

// --- Template pesan -------------------------------------------------------
export function getTemplates() {
  const t = getStore(CAMPAIGN_TEMPLATES_KEY, [])
  return Array.isArray(t) ? t : []
}

export function saveTemplate(template) {
  const list = getTemplates()
  setStore(CAMPAIGN_TEMPLATES_KEY, [template, ...list])
  return template
}

export function deleteTemplate(id) {
  setStore(CAMPAIGN_TEMPLATES_KEY, getTemplates().filter(t => t.id !== id))
}

// Isi placeholder {nama} dan {toko} dengan data penerima/toko.
export function renderTemplate(body = '', recipient = {}, storeName = '') {
  return String(body)
    .replaceAll('{nama}', recipient.name || 'Pelanggan')
    .replaceAll('{toko}', storeName || 'Toko Kita')
}

// --- Segmen penerima (dari pelanggan & pembeli nyata) ----------------------
// 'semua': semua pelanggan di DB. 'pernah_beli': pelanggan yang namanya /
// nomor HP-nya pernah muncul di transaksi. 'belum_beli': sisanya.
// Pelanggan tanpa nomor HP tetap masuk daftar, tapi tidak bisa dikirimi WA/SMS.
export function buildAudience(segment = 'semua') {
  const db = loadDB()
  const customers = (db.customers || []).map(c => ({
    id: c.id, name: c.name || '', phone: c.phone || '', email: c.email || '',
  }))
  if (segment === 'semua') return customers
  const buyerKeys = new Set()
  ;(db.txs || []).forEach(t => {
    const raw = String(t.customer || '')
    raw.split(/[-–]/).forEach(part => {
      const k = part.trim().toLowerCase()
      if (k) buyerKeys.add(k)
    })
    // nomor HP sering menempel di string customer "Nama - 08xx"
    const digits = raw.replace(/\D/g, '')
    if (digits) buyerKeys.add(digits)
  })
  const hasBought = c => {
    const nameKey = (c.name || '').trim().toLowerCase()
    const phoneDigits = String(c.phone || '').replace(/\D/g, '')
    return (nameKey && buyerKeys.has(nameKey)) || (phoneDigits && buyerKeys.has(phoneDigits))
  }
  if (segment === 'pernah_beli') return customers.filter(hasBought)
  if (segment === 'belum_beli') return customers.filter(c => !hasBought(c))
  return customers
}

// --- Antrean kirim ---------------------------------------------------------
export function getQueue() {
  const q = getStore(CAMPAIGN_QUEUE_KEY, [])
  return Array.isArray(q) ? q : []
}

export function queueCampaign({ campaignId, campaignName, channel, recipients = [], message }) {
  const queue = getQueue()
  const entries = recipients.map(r => ({
    id: `Q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    campaignId: campaignId || '',
    campaignName: campaignName || '',
    channel,
    recipient: r.name || '',
    phone: r.phone || '',
    email: r.email || '',
    message,
    status: 'antrean',
    sentAt: null,
    sentVia: null,
    createdAt: new Date().toISOString(),
  }))
  setStore(CAMPAIGN_QUEUE_KEY, [...entries, ...queue])
  return entries
}

export function updateQueueEntry(id, patch) {
  const queue = getQueue().map(q => (q.id === id ? { ...q, ...patch } : q))
  setStore(CAMPAIGN_QUEUE_KEY, queue)
  return queue
}

// --- Tautan kirim nyata (per penerima) -------------------------------------
export function normalizePhoneId(phone = '') {
  let d = String(phone).replace(/\D/g, '')
  if (d.startsWith('0')) d = '62' + d.slice(1)
  return d
}

export function waLink(phone, message) {
  return `https://wa.me/${normalizePhoneId(phone)}?text=${encodeURIComponent(message || '')}`
}

export function mailtoLink(email, subject, body) {
  return `mailto:${email}?subject=${encodeURIComponent(subject || '')}&body=${encodeURIComponent(body || '')}`
}

// --- Tracking klik ----------------------------------------------------------
// Tautan kampanye berisi ?ref=<kode>. PublicStore mencatat kunjungan ke sini.
export function getClicks() {
  const c = getStore(CAMPAIGN_CLICKS_KEY, [])
  return Array.isArray(c) ? c : []
}

export function recordClick(code) {
  if (!code) return
  const clicks = getClicks()
  const at = new Date().toISOString()
  clicks.push({ id: `klik-${code}-${at}`, code, at })
  setStore(CAMPAIGN_CLICKS_KEY, clicks.slice(-500))
}

export function clicksByCampaign() {
  const map = {}
  getClicks().forEach(c => { map[c.code] = (map[c.code] || 0) + 1 })
  return map
}
