// ID Card staf Toko-Kita (2027-01-02).
//
// Barcode Code39 pada kartu HANYA mengkodekan kode ID acak yang
// bisa dicabut/diganti (idCardCode, dibuat acak — BUKAN employees.id
// yang berbasis timestamp dan bisa ditebak urutannya). Bukan PIN,
// password, token, username, atau kredensial
// apa pun — memindainya tidak bisa dipakai login/absen. Tidak ada
// data pribadi sensitif di kartu: tanpa PIN/username admin/gaji/NIK/
// alamat/HP pribadi/biometrik.
import { normalizeRole, ROLE_LABELS } from './permissions.js'

// Pola Code39: 9 elemen (bar/spasi bergantian mulai bar), '1' = lebar.
const CODE39 = {
  '0': '000110100', '1': '100100001', '2': '001100001', '3': '101100000',
  '4': '000110001', '5': '100110000', '6': '001110000', '7': '000100101',
  '8': '100100100', '9': '001100100',
  A: '100001001', B: '001001001', C: '101001000', D: '000011001',
  E: '100011000', F: '001011000', G: '000001101', H: '100001100',
  I: '001001100', J: '000011100', K: '100000011', L: '001000011',
  M: '101000010', N: '000010011', O: '100010010', P: '001010010',
  Q: '000000111', R: '100000110', S: '001000110', T: '000010110',
  U: '110000001', V: '011000001', W: '111000000', X: '010010001',
  Y: '110010000', Z: '011010000', '-': '010000101', '.': '110000100',
  ' ': '011000100', $: '010101000', '/': '010100010', '+': '010001010',
  '%': '000101010', '*': '010010100',
}

export const ID_CARD_CODE_RE = /^TK-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/
export const idCardCodeSah = v => ID_CARD_CODE_RE.test(String(v || ''))

/** Kode ID acak baru (12 karakter acak kriptografis, tanpa data pribadi). */
export function buatIdCardCode() {
  const abjad = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const acak = new Uint8Array(12)
  globalThis.crypto.getRandomValues(acak)
  const isi = [...acak].map(n => abjad[n % abjad.length]).join('')
  return `TK-${isi.slice(0, 4)}-${isi.slice(4, 8)}-${isi.slice(8, 12)}`
}

/** ID tampil + terkode barcode = kode acak tersimpan; belum ada -> ''. */
export function staffIdOf(emp) {
  if (!emp) return ''
  if (emp.id === 'admin' || emp.kategori === 'Admin')
    return idCardCodeSah(emp.idCardCode) ? emp.idCardCode : ''
  return idCardCodeSah(emp.idCardCode) ? emp.idCardCode : ''
}

/** Batang barcode Code39 untuk teks ID: [{x, w}] dalam satuan modul. */
export function barcodeBars(text) {
  const isi = `*${String(text || '').toUpperCase().replace(/[^A-Z0-9 .$/+%-]/g, '-')}*`
  const bars = []
  let x = 0
  for (const ch of isi) {
    const pola = CODE39[ch] || CODE39['-']
    for (let i = 0; i < 9; i++) {
      const lebar = pola[i] === '1' ? 2 : 1
      if (i % 2 === 0) bars.push({ x, w: lebar }) // elemen genap = bar
      x += lebar
    }
    x += 1 // celah antar karakter
  }
  return { bars, width: x - 1 }
}

const inisial = nama => String(nama || '?').trim().split(/\s+/).slice(0, 2)
  .map(k => k[0]?.toUpperCase() || '').join('') || '?'

/**
 * Data kartu satu staf dari DB. Hanya field aman kartu yang diambil;
 * field sensitif karyawan tidak pernah ikut ke objek ini.
 * emp null + admin=true -> kartu Admin utama (tanpa username admin).
 */
export function idCardData(db, emp, { admin = false, adminName = '' } = {}) {
  // F5: cabang fail-closed (tidak jatuh ke cabang pertama) dan label
  // peran dari matriks ternormalisasi, bukan teks jabatan bebas —
  // jabatan bebas "Admin" tidak tercetak sebagai Admin.
  const cabang = admin
    ? db?.branches?.find(b => b.id === db?.settings?.activeBranchId)
    : db?.branches?.find(b => b.id === emp?.branchId)
  const nama = admin ? (adminName || db?.settings?.adminName || 'Admin') : (emp?.name || 'Tanpa nama')
  const peran = admin ? 'Admin' : (ROLE_LABELS[normalizeRole(emp?.role)] || 'Karyawan')
  return {
    id: staffIdOf(admin ? { id: 'admin', idCardCode: db?.settings?.adminIdCardCode } : emp),
    nama,
    peran,
    cabang: cabang?.name || (admin ? '' : 'Belum ditetapkan'),
    toko: db?.settings?.shopName || 'Toko Kita',
    logo: db?.settings?.logo || '/favicon.svg',
    foto: admin ? (db?.settings?.adminPhoto || '') : (emp?.photo || ''),
    inisial: inisial(nama),
  }
}

/** Semua kartu staf nyata: Admin utama + karyawan aktif. Bukan pelanggan. */
export function semuaIdCardStaf(db, adminName = '') {
  const karyawan = (db?.employees || [])
    .filter(e => e && String(e.id) !== 'admin' && e.kategori !== 'Admin' && e.active !== false)
    .map(e => ({ kunci: String(e.id), kartu: idCardData(db, e) }))
  return [{ kunci: 'admin', kartu: idCardData(db, null, { admin: true, adminName }) }, ...karyawan]
}
