// Format kolom form: tampilan berkelompok, nilai mentah digit kanonis.
//
// Harga: tampil "1.000.000", state mentah "1000000", kirim Number(mentah).
// Jangan pernah parseInt/parseFloat tampilan berkelompok —
// parseInt('1.000.000') menghasilkan 1.
//
// Nomor HP: kanonis yang sama dengan server portal pelanggan
// (api/_cloud-core.js digitHp): digit saja, awalan 62 diubah jadi 0,
// jadi bentuk kanonisnya selalu 08xxxxxxxxx. Tampilan berkelompok
// "0812-3456-7890" hanya untuk dibaca manusia; yang disimpan/dikirim
// digit kanonisnya tanpa pemisah, supaya cocok dengan data pelanggan
// dan login portal (08… dan +628… adalah nomor yang sama).

export function digitSaja(v) {
  return String(v == null ? '' : v).replace(/\D/g, '')
}

export function formatRibuan(v) {
  const d = digitSaja(v).replace(/^0+(?=\d)/, '')
  return d.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

// Digit kanonis HP Indonesia: buang non-digit, +62/62 di awal jadi 0.
// Ketikan yang belum lengkap dibiarkan apa adanya (mis. "0812") supaya
// format tampilan tidak melompat saat mengetik; awalan "8" saja (tanpa 0)
// dilengkapi jadi "08" karena itu maksud yang jelas dari nomor lokal.
export function kanonisHp(v) {
  let d = digitSaja(v)
  if (d.startsWith('62')) d = '0' + d.slice(2)
  else if (d.startsWith('8')) d = '0' + d
  return d.slice(0, 13)
}

// Tampilan berkelompok 4-4-sisanya: 0812-3456-7890.
export function formatHpGrup(v) {
  const d = kanonisHp(v)
  return [d.slice(0, 4), d.slice(4, 8), d.slice(8)].filter(Boolean).join('-')
}

export function hpValid(v) {
  return /^08\d{8,11}$/.test(kanonisHp(v))
}
