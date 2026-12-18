// Variabel Supabase terenkripsi di perangkat ini.
// AES-GCM, kunci diturunkan PBKDF2 dari PIN admin. localStorage hanya
// menyimpan ciphertext + salt + iv — tidak pernah plaintext, tidak masuk
// bundle. Nilai terdekripsi hanya hidup di memori selama sesi halaman.
const KEY = 'tk_variabel_cloud_enkripsi'
let memori = null
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)))
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0))
async function kunciDariPin(pin, salt) {
  const bahan = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(pin)), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, bahan, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}
export function adaVariabelTerenkripsi() { try { return Boolean(localStorage.getItem(KEY)) } catch { return false } }
export function variabelDiMemori() { return memori }
export async function simpanVariabelTerenkripsi(pin, url, anonKey) {
  const bersihUrl = String(url || '').trim().replace(/\/+$/, '').replace(/\/(rest|auth|storage|realtime)\/v1$/i, '')
  const bersihKey = String(anonKey || '').trim()
  if (!/^https:\/\//.test(bersihUrl)) throw new Error('SUPABASE_URL harus diawali https://')
  if (!bersihKey) throw new Error('SUPABASE_ANON_KEY belum diisi.')
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const kunci = await kunciDariPin(pin, salt)
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, kunci, new TextEncoder().encode(JSON.stringify({ url: bersihUrl, anonKey: bersihKey })))
  localStorage.setItem(KEY, JSON.stringify({ v: 1, salt: b64(salt), iv: b64(iv), cipher: b64(cipher) }))
  memori = { url: bersihUrl, anonKey: bersihKey }
  return memori
}
export async function bukaVariabelTerenkripsi(pin) {
  const raw = localStorage.getItem(KEY)
  if (!raw) throw new Error('Belum ada variabel tersimpan di perangkat ini.')
  const { salt, iv, cipher } = JSON.parse(raw)
  const kunci = await kunciDariPin(pin, unb64(salt))
  let plain
  try { plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, kunci, unb64(cipher)) }
  catch { throw new Error('PIN admin salah — variabel tidak bisa dibuka.') }
  memori = JSON.parse(new TextDecoder().decode(plain))
  return memori
}
export function hapusVariabelTerenkripsi() { try { localStorage.removeItem(KEY) } catch {} memori = null }
export function samarkan(nilai) { const s = String(nilai || ''); return s.length <= 8 ? '••••••••' : s.slice(0, 4) + '••••••••' + s.slice(-4) }
