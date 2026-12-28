// Absensi sidik jari lewat WebAuthn (passkey perangkat).
//
// Browser TIDAK bisa membaca sidik jari mentah. Yang dipakai adalah
// kredensial WebAuthn milik perangkat: karyawan mendaftarkan perangkatnya
// sekali (sidik jari / kunci layar perangkat dipakai membuka kunci privat
// yang tidak pernah keluar dari perangkat), lalu tiap absen perangkat
// menandatangani tantangan acak sesudah verifikasi biometrik berhasil.
// Tanda tangan dicek di sini terhadap kunci publik yang tersimpan di data
// karyawan (employees[].sidikJariCreds), tantangan harus cocok, dan flag
// user-verified harus menyala — jadi absen sidik jari tidak bisa dipalsukan
// hanya dengan menekan tombol, harus ada jari/kunci perangkat yang sah.
//
// Batas jujur: verifikasi tanda tangan berjalan di sisi klien (sama seperti
// verifikasi wajah) — belum ada server yang memeriksa attestation. GPS
// radius cabang tetap dicek terpisah oleh panel absensi.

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
  if (err?.name === 'InvalidStateError') return 'Perangkat ini sudah terdaftar untuk karyawan tersebut.'
  if (err?.name === 'NotSupportedError') return 'Perangkat/browser ini tidak mendukung sidik jari untuk absensi.'
  if (err?.name === 'SecurityError') return 'Sidik jari hanya bisa dipakai di alamat aman (https) toko ini.'
  return err?.message || 'Verifikasi sidik jari gagal. Coba lagi.'
}

// Daftarkan perangkat ini untuk karyawan. Kembalikan kredensial untuk
// disimpan di employees[].sidikJariCreds: {id, publicKey, alg, label, createdAt}.
// Kunci privat tetap di perangkat; yang disimpan hanya kunci publik.
export async function daftarkanSidikJari(emp) {
  if (!sidikJariDidukung()) throw new Error('Perangkat/browser ini tidak mendukung sidik jari untuk absensi.')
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

// Verifikasi sidik jari karyawan di perangkat ini. Berhasil -> {credId}.
// Gagal/batal -> lempar Error berbahasa awam (absen tidak dicatat).
export async function verifikasiSidikJari(emp) {
  const creds = emp?.sidikJariCreds || []
  if (!creds.length) throw new Error(`Sidik jari ${emp?.name || 'karyawan'} belum didaftarkan di perangkat mana pun. Daftarkan dulu di halaman Absensi.`)
  if (!sidikJariDidukung()) throw new Error('Perangkat/browser ini tidak mendukung sidik jari untuk absensi.')
  const challenge = acak()
  let assertion
  try {
    assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        rpId: location.hostname,
        allowCredentials: creds.map(c => ({ type: 'public-key', id: dariB64url(c.id) })),
        userVerification: 'required',
        timeout: 60000,
      },
    })
  } catch (err) { throw new Error(pesanGalat(err)) }
  if (!assertion) throw new Error('Verifikasi sidik jari dibatalkan.')
  const tersimpan = creds.find(c => c.id === b64url(assertion.rawId))
  if (!tersimpan) throw new Error('Kredensial sidik jari tidak dikenal untuk karyawan ini.')

  const { authenticatorData, clientDataJSON, signature } = assertion.response
  const clientData = JSON.parse(new TextDecoder().decode(clientDataJSON))
  if (clientData.type !== 'webauthn.get' || clientData.challenge !== b64url(challenge)) {
    throw new Error('Tantangan sidik jari tidak cocok. Coba absen lagi.')
  }
  const authData = new Uint8Array(authenticatorData)
  const flags = authData[32]
  if (!(flags & 0x01)) throw new Error('Perangkat tidak terverifikasi. Coba lagi.')
  if (!(flags & 0x04)) throw new Error('Sidik jari/kunci perangkat belum diverifikasi. Tempelkan jari saat diminta.')
  const rpHash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(location.hostname)))
  if (!rpHash.every((v, i) => authData[i] === v)) throw new Error('Kredensial ini bukan untuk alamat toko ini.')

  const hashClient = await crypto.subtle.digest('SHA-256', clientDataJSON)
  const dataTandaTangan = new Uint8Array(authData.length + 32)
  dataTandaTangan.set(authData); dataTandaTangan.set(new Uint8Array(hashClient), authData.length)

  const alg = tersimpan.alg ?? -7
  const kunci = await crypto.subtle.importKey(
    'spki', dariB64url(tersimpan.publicKey),
    alg === -257
      ? { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }
      : { name: 'ECDSA', namedCurve: 'P-256' },
    false, ['verify'],
  )
  const sah = await crypto.subtle.verify(
    alg === -257 ? { name: 'RSASSA-PKCS1-v1_5' } : { name: 'ECDSA', hash: 'SHA-256' },
    kunci,
    alg === -257 ? signature : derKeRaw(signature),
    dataTandaTangan,
  )
  if (!sah) throw new Error('Tanda tangan sidik jari tidak sah. Absen ditolak.')
  return { credId: tersimpan.id }
}
