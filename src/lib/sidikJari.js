// Login portal sidik jari lewat WebAuthn (passkey perangkat, 2027-01-01).
// Absensi hanya wajah; sidik jari dipakai LOGIN.
//
// Browser TIDAK bisa membaca sidik jari mentah. Yang dipakai adalah
// kredensial WebAuthn milik perangkat: admin/karyawan mendaftarkan
// perangkatnya sekali sesudah login PIN (Pengaturan / Pengaturan Saya),
// kunci privat tidak pernah keluar perangkat, kunci publik tersimpan di
// settings.adminSidikJariCreds / employees[].sidikJariCreds. Saat login,
// perangkat menandatangani tantangan dari server sesudah biometrik
// berhasil dan SERVER memeriksa tanda tangan itu (api/_cloud-core.js /
// server/index.js) sebelum menerbitkan token sesi. Mode lokal tanpa
// cloud memeriksa tanda tangan di perangkat ini terhadap data lokal.

const b64url = buf => {
  const bytes = new Uint8Array(buf)
  let s = ''
  bytes.forEach(b => { s += String.fromCharCode(b) })
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const dariB64url = str => {
  const s = String(str).replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(s + '='.repeat((4 - s.length % 4) % 4))
  return Uint8Array.from(bin, c => c.charCodeAt(0))
}
const acak = (n = 32) => crypto.getRandomValues(new Uint8Array(n))

export function sidikJariDidukung() {
  return typeof window !== 'undefined' && !!window.PublicKeyCredential && !!navigator.credentials?.create
}

// Ada sensor biometrik/kunci layar perangkat yang bisa dipakai?
export async function adaSensorPerangkat() {
  if (!sidikJariDidukung()) return false
  try { return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable() } catch { return false }
}

const pesanGalat = err => {
  if (err?.name === 'NotAllowedError') return 'Verifikasi sidik jari dibatalkan atau tidak diizinkan. Coba lagi dan tempelkan jari saat diminta.'
  if (err?.name === 'InvalidStateError') return 'Perangkat ini sudah terdaftar untuk akun tersebut.'
  if (err?.name === 'NotSupportedError') return 'Perangkat/browser ini tidak mendukung sidik jari untuk login portal.'
  if (err?.name === 'SecurityError') return 'Sidik jari hanya bisa dipakai di alamat aman (https) toko ini.'
  return err?.message || 'Verifikasi sidik jari gagal. Coba lagi.'
}

// Daftarkan perangkat ini untuk login portal akun {id, username, name,
// sidikJariCreds} (admin atau karyawan). Kembalikan kredensial untuk
// disimpan di settings.adminSidikJariCreds / employees[].sidikJariCreds.
// Kunci privat tetap di perangkat; yang disimpan hanya kunci publik.
export async function daftarkanSidikJari(emp) {
  if (!sidikJariDidukung()) throw new Error('Perangkat/browser ini tidak mendukung sidik jari untuk login portal.')
  if (!(await adaSensorPerangkat())) throw new Error('Tidak ada sensor sidik jari/kunci layar di perangkat ini.')
  let cred
  try {
    cred = await navigator.credentials.create({
      publicKey: {
        challenge: acak(),
        rp: { name: 'Toko-Kita', id: location.hostname },
        user: {
          id: new TextEncoder().encode(String(emp.id)),
          name: emp.username || emp.name || String(emp.id),
          displayName: emp.name || 'Karyawan',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },   // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        excludeCredentials: (emp.sidikJariCreds || []).map(c => ({ type: 'public-key', id: dariB64url(c.id) })),
        timeout: 60000,
        attestation: 'none',
      },
    })
  } catch (err) { throw new Error(pesanGalat(err)) }
  if (!cred) throw new Error('Pendaftaran sidik jari dibatalkan.')
  const pub = cred.response.getPublicKey?.()
  if (!pub) throw new Error('Browser ini tidak memberikan kunci publik sidik jari. Coba Chrome/Edge terbaru.')
  return {
    id: b64url(cred.rawId),
    publicKey: b64url(pub),
    alg: cred.response.getPublicKeyAlgorithm?.() ?? -7,
    label: /Android/i.test(navigator.userAgent) ? 'HP Android' : /iPhone|iPad/i.test(navigator.userAgent) ? 'iPhone/iPad' : 'Perangkat ini',
    createdAt: new Date().toISOString(),
  }
}

// Tanda tangan ES256 dari authenticator berbentuk DER; WebCrypto minta r||s mentah.
function derKeRaw(der) {
  const b = new Uint8Array(der)
  let i = 0
  if (b[i++] !== 0x30) throw new Error('Format tanda tangan tidak dikenal.')
  if (b[i] & 0x80) i += (b[i] & 0x7f) + 1; else i++
  const bacaInt = () => {
    if (b[i++] !== 0x02) throw new Error('Format tanda tangan tidak dikenal.')
    const len = b[i++]
    let v = b.slice(i, i + len); i += len
    while (v.length > 32) v = v.slice(1)
    const out = new Uint8Array(32); out.set(v, 32 - v.length)
    return out
  }
  const r = bacaInt(), s = bacaInt()
  const raw = new Uint8Array(64); raw.set(r); raw.set(s, 32)
  return raw
}

// Penanda perangkat ini pernah mendaftarkan sidik jari login untuk
// akun apa (hanya id kredensial + nama tampilan, bukan rahasia) —
// dipakai portal untuk menampilkan tombol "Masuk dengan sidik jari"
// dan membatasi allowCredentials ke kredensial perangkat ini.
const HINT_KEY = 'tk_sidik_login_perangkat'
export function daftarSidikLoginPerangkat() {
  try { const v = JSON.parse(localStorage.getItem(HINT_KEY) || '[]'); return Array.isArray(v) ? v.filter(x => x?.credId) : [] } catch { return [] }
}
export function catatSidikLoginPerangkat({ credId, peran, nama }) {
  // Username sengaja tidak disimpan: username admin yang diganti supaya
  // tidak mudah ditebak jangan bocor dari penanda perangkat ini.
  const lama = daftarSidikLoginPerangkat().filter(x => x.credId !== credId)
  try { localStorage.setItem(HINT_KEY, JSON.stringify([...lama, { credId, peran, nama: nama || '' }].slice(-5))) } catch {}
}
export function hapusSidikLoginPerangkat(credId) {
  try { localStorage.setItem(HINT_KEY, JSON.stringify(daftarSidikLoginPerangkat().filter(x => x.credId !== credId))) } catch {}
}

// Minta assertion WebAuthn untuk tantangan (dari server, atau acak
// lokal mode tanpa cloud). Kembalikan payload siap kirim server.
export async function assertionSidikLogin(challengeB64url, credIds = []) {
  if (!sidikJariDidukung()) throw new Error('Perangkat/browser ini tidak mendukung sidik jari untuk login portal.')
  let assertion
  try {
    assertion = await navigator.credentials.get({
      publicKey: {
        challenge: dariB64url(challengeB64url),
        rpId: location.hostname,
        allowCredentials: credIds.map(id => ({ type: 'public-key', id: dariB64url(id) })),
        userVerification: 'required',
        timeout: 60000,
      },
    })
  } catch (err) { throw new Error(pesanGalat(err)) }
  if (!assertion) throw new Error('Verifikasi sidik jari dibatalkan.')
  const r = assertion.response
  return {
    credId: b64url(assertion.rawId),
    authenticatorData: b64url(r.authenticatorData),
    clientDataJSON: b64url(r.clientDataJSON),
    signature: b64url(r.signature),
    userHandle: r.userHandle ? new TextDecoder().decode(r.userHandle) : '',
  }
}

// Mode lokal tanpa cloud: periksa assertion di perangkat ini terhadap
// kunci publik di data lokal. Berhasil -> {peran, id, emp?}; gagal null.
export async function verifikasiSidikLoginLokal(db, challengeB64url, payload) {
  try {
    const cari = creds => (Array.isArray(creds) ? creds : []).find(c => c && c.id === payload.credId)
    let pemilik = null
    const credAdmin = cari(db?.settings?.adminSidikJariCreds)
    if (credAdmin && db.settings?.adminMustChangePin !== true) pemilik = { peran: 'admin', id: 'admin', cred: credAdmin }
    if (!pemilik) for (const emp of db?.employees || []) {
      if (!emp || emp.active === false || emp.mustChangePin === true) continue
      const cred = cari(emp.sidikJariCreds)
      if (cred) { pemilik = { peran: 'pegawai', id: emp.id, emp, cred }; break }
    }
    if (!pemilik) return null
    const clientDataBytes = dariB64url(payload.clientDataJSON)
    const clientData = JSON.parse(new TextDecoder().decode(clientDataBytes))
    if (clientData.type !== 'webauthn.get' || clientData.challenge !== challengeB64url) return null
    const authData = dariB64url(payload.authenticatorData)
    if (authData.length < 37) return null
    const flags = authData[32]
    if (!(flags & 0x01) || !(flags & 0x04)) return null
    const rpHash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(location.hostname)))
    if (!rpHash.every((v, i) => authData[i] === v)) return null
    const hashClient = await crypto.subtle.digest('SHA-256', clientDataBytes)
    const dataTandaTangan = new Uint8Array(authData.length + 32)
    dataTandaTangan.set(authData); dataTandaTangan.set(new Uint8Array(hashClient), authData.length)
    const alg = pemilik.cred.alg ?? -7
    const kunci = await crypto.subtle.importKey(
      'spki', dariB64url(pemilik.cred.publicKey),
      alg === -257 ? { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } : { name: 'ECDSA', namedCurve: 'P-256' },
      false, ['verify'],
    )
    const sah = await crypto.subtle.verify(
      alg === -257 ? { name: 'RSASSA-PKCS1-v1_5' } : { name: 'ECDSA', hash: 'SHA-256' },
      kunci,
      alg === -257 ? dariB64url(payload.signature) : derKeRaw(dariB64url(payload.signature)),
      dataTandaTangan,
    )
    return sah ? pemilik : null
  } catch { return null }
}
