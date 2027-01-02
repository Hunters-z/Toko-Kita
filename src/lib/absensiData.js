// Data absensi (2026-12-28, koreksi paduka sesudah "semua ikut cloud"):
// yang masuk cloud HANYA rekaman TERAKHIR tiap karyawan dan TANPA foto.
// db.attendance (DB utama yang didorong ke cloud) hanya memuat satu
// rekaman terakhir per karyawan, photoIn/photoOut selalu dibuang.
// Riwayat lengkap + foto selfie tetap lokal di perangkat asal
// (localStorage 'tk_attendance'), tidak pernah didorong. Perangkat lain
// yang membuka aplikasi karena itu hanya melihat absensi terakhir tiap
// karyawan dan tidak menerima foto apa pun. Server (api/_cloud-core.js
// + server/index.js) menegakkan aturan yang sama pada data tersimpan
// dan setiap respons, jadi klien lama pun tidak bisa mengembalikan
// riwayat/foto ke cloud.
//
// Bentuk rekaman kanonis: {id, employeeId, date, checkIn, checkOut,
// status, ...} (lihat AbsensiPanel.jsx). Rekaman lama DB utama memakai
// {empId, in, out} — dinormalkan di sini. Penghapusan (mis. admin
// menolak antrean verifikasi) memakai penanda db.deletedAttendance
// supaya rekaman tidak hidup lagi dari merge cloud perangkat lain.
//
// FOTO SELFIE: hanya lokal. Yang disimpan thumbnail kecil (target
// ±14 KB, dikompres di AbsensiPanel sesudah verifikasi wajah). Aturan
// lama yang lebih ketat dipertahankan: foto rekaman lokal lebih tua
// dari 30 hari dibuang (rekamannya tetap ada sampai retensi 3 bulan
// di bawah menghapus rekaman + foto bersama) supaya localStorage
// perangkat bersama tidak membengkak.

export const RETENSI_FOTO_HARI = 30
export const TARGET_FOTO_BYTES = 14 * 1024

// --- Retensi absensi 3 bulan kalender (2027-01-02, koreksi paduka) ---
// Data absensi hanya disimpan 3 bulan kalender TERMASUK bulan berjalan
// menurut Asia/Jakarta: Jan+Feb+Mar tersimpan, 1 Apr data Jan dihapus
// otomatis, 1 Mei data Feb, dst. Berlaku untuk riwayat lokal perangkat
// asal (+foto), rekaman terakhir cloud, dan rekap bulanan angka cloud.
// Bulan berjalan (dan rekaman bertanggal masa depan, mis. izin terjadwal)
// tidak pernah terhapus otomatis. TIDAK menyentuh modul lain: pengajuan
// izin/cuti (tk_leaves), kontrak, gaji, slip, dan audit log tetap utuh —
// yang kedaluwarsa hanya rekaman absensi itu sendiri (termasuk rekaman
// absensi berstatus 'izin'). Prune jalan saat aplikasi dibuka/sinkron di
// sini, dan ditegakkan server (api/_cloud-core.js + server/index.js)
// pada push/pull supaya klien lama tidak menghidupkan data kedaluwarsa.
// Tidak ada hapus manual: satu-satunya jalan keluar data lama adalah
// Download data absen sebelum bulannya kedaluwarsa.
export const RETENSI_ABSENSI_BULAN = 3
export const ZONA_RETENSI_ABSENSI = 'Asia/Jakarta'
const NAMA_BULAN_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const BULAN_SAH = /^\d{4}-(0[1-9]|1[0-2])$/

// 'YYYY-MM' menurut Asia/Jakarta untuk satu momen (Date/ms/ISO).
export function bulanJakarta(sekarang = Date.now()) {
  const d = sekarang instanceof Date ? sekarang : new Date(sekarang)
  if (isNaN(d)) return null
  const bagian = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA_RETENSI_ABSENSI, year: 'numeric', month: '2-digit' }).formatToParts(d)
  const tahun = bagian.find(p => p.type === 'year')?.value
  const bulan = bagian.find(p => p.type === 'month')?.value
  return tahun && bulan ? `${tahun}-${bulan}` : null
}
// 'YYYY-MM-DD' menurut Asia/Jakarta untuk satu momen (Date/ms/ISO),
// atau null bila tidak sah.
export function tanggalJakarta(sekarang = Date.now()) {
  const d = sekarang instanceof Date ? sekarang : new Date(sekarang)
  if (isNaN(d)) return null
  const bagian = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA_RETENSI_ABSENSI, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d)
  const ambil = t => bagian.find(p => p.type === t)?.value
  const [tahun, bulan, hari] = [ambil('year'), ambil('month'), ambil('day')]
  return tahun && bulan && hari ? `${tahun}-${bulan}-${hari}` : null
}
export function tambahBulan(bulan, n) {
  if (!BULAN_SAH.test(String(bulan || ''))) return null
  const total = Number(bulan.slice(0, 4)) * 12 + (Number(bulan.slice(5, 7)) - 1) + n
  const tahun = Math.floor(total / 12)
  return `${tahun}-${String((total % 12) + 1).padStart(2, '0')}`
}
// Bulan tertua yang masih disimpan pada momen ini (bulan berjalan - 2).
export function bulanTertuaRetensi(sekarang = Date.now()) {
  const kini = bulanJakarta(sekarang)
  return kini ? tambahBulan(kini, -(RETENSI_ABSENSI_BULAN - 1)) : null
}
// Daftar bulan yang tersedia (tertua -> bulan berjalan), untuk pilihan
// download. Bulan kedaluwarsa tidak pernah ditawarkan.
export function daftarBulanRetensi(sekarang = Date.now()) {
  const tertua = bulanTertuaRetensi(sekarang)
  if (!tertua) return []
  return Array.from({ length: RETENSI_ABSENSI_BULAN }, (_, i) => tambahBulan(tertua, i))
}
export function namaBulanIndonesia(bulan) {
  if (!BULAN_SAH.test(String(bulan || ''))) return String(bulan || '')
  return `${NAMA_BULAN_ID[Number(bulan.slice(5, 7)) - 1]} ${bulan.slice(0, 4)}`
}
// Jadwal hapus otomatis berikutnya: tanggal 1 bulan depan (Jakarta),
// bulan tertua saat ini yang terhapus.
export function jadwalHapusAbsensiBerikutnya(sekarang = Date.now()) {
  const kini = bulanJakarta(sekarang)
  if (!kini) return null
  return { tanggal: `${tambahBulan(kini, 1)}-01`, bulanTerhapus: bulanTertuaRetensi(sekarang) }
}
// Bulan satu rekaman: field date (kunci tanggal lokal saat absen) yang
// utama; bila tidak ada/tidak sah, diturunkan dari checkIn menurut
// Asia/Jakarta. Null = tidak bisa ditentukan (rekaman dipertahankan —
// tidak menghapus data yang bulannya tidak terbukti kedaluwarsa).
export function bulanRekamanAbsensi(a) {
  const dariDate = String(a?.date || '').slice(0, 7)
  if (BULAN_SAH.test(dariDate)) return dariDate
  const masuk = a?.checkIn ?? a?.in
  return masuk ? bulanJakarta(masuk) : null
}
export function bulanKedaluwarsaAbsensi(bulan, sekarang = Date.now()) {
  const tertua = bulanTertuaRetensi(sekarang)
  return !!(tertua && BULAN_SAH.test(String(bulan || '')) && String(bulan) < tertua)
}
export function rekamanKedaluwarsaAbsensi(a, sekarang = Date.now()) {
  return bulanKedaluwarsaAbsensi(bulanRekamanAbsensi(a), sekarang)
}
// Saring daftar rekaman: buang yang bulannya kedaluwarsa (termasuk foto
// di dalamnya — rekamannya hilang utuh).
export function saringRetensiAbsensi(records, sekarang = Date.now()) {
  return (records || []).filter(a => a && typeof a === 'object' && !rekamanKedaluwarsaAbsensi(a, sekarang))
}
// Penanda (tombstone) untuk rekaman yang di-prune retensi, supaya salinan
// di perangkat/klien lain ikut terhapus saat merge dan tidak bangkit lagi.
export function penandaRetensiAbsensi(records, sekarang = Date.now()) {
  const at = new Date(sekarang instanceof Date ? sekarang.getTime() : sekarang).toISOString()
  return (records || [])
    .filter(a => a?.id != null && rekamanKedaluwarsaAbsensi(a, sekarang))
    .map(a => ({ id: a.id, employeeId: a.employeeId ?? a.empId, at, alasan: 'retensi', bulan: bulanRekamanAbsensi(a) }))
}
// Penanda lama hanya boleh dibuang bila BULAN REKAMANNYA sendiri sudah
// kedaluwarsa DAN penandanya sudah cukup tua (dibuat sebelum bulan
// tertua retensi, jadi sudah punya jendela retensi penuh untuk
// menyebar ke perangkat lain). Mengandalkan tanggal pembuatan saja
// berbahaya: izin bertanggal masa depan (mis. izin Apr ditolak Jan)
// penandanya dibuat Jan, tetapi rekamannya bertanggal Apr — membuang
// penanda itu di Apr menghidupkan lagi salinan Apr dari perangkat
// lain karena bulan Apr belum kedaluwarsa. Penanda tanpa bulan
// rekaman sah (penanda lama sebelum bulan dicatat, atau rekaman tanpa
// tanggal yang memang tidak pernah kedaluwarsa) dipertahankan
// fail-safe: bulannya tidak terbukti kedaluwarsa. Penanda baru selalu
// mencatat bulan (penandaRetensiAbsensi + hapus manual di
// AbsensiPanel), jadi yang tanpa bulan hanya sisa lama yang terbatas.
// Daftar putih penanda (S2, audit retensi 2027-01-02; cerminan
// penandaBersihServer di server): penanda hanya {id, employeeId, at,
// alasan:'retensi', bulan}. Field sisipan (photoIn/pin/token/
// faceDescriptor/dataURL) tidak pernah diteruskan klien ke cloud
// maupun disimpan dari pull.
const idSkalarAbsensi = v => ((typeof v === 'string' || typeof v === 'number') && String(v).length <= 200) ? v : null
export function penandaBersihAbsensi(e) {
  if (!e || typeof e !== 'object' || idSkalarAbsensi(e.id) == null) return null
  const out = { id: e.id }
  if (idSkalarAbsensi(e.employeeId) != null) out.employeeId = e.employeeId
  if (e.at && Number.isFinite(Date.parse(e.at))) out.at = String(e.at).slice(0, 40)
  if (e.alasan === 'retensi') out.alasan = 'retensi'
  if (BULAN_SAH.test(String(e.bulan || ''))) out.bulan = String(e.bulan)
  return out
}
export function bersihkanPenandaAbsensi(penanda, sekarang = Date.now()) {
  const tertua = bulanTertuaRetensi(sekarang)
  return (penanda || []).map(penandaBersihAbsensi).filter(e => {
    if (!e) return false
    if (!tertua) return true
    const bulan = e.bulan || null
    if (!bulan || bulan >= tertua) return true
    const bulanAt = e.at ? bulanJakarta(e.at) : null
    return !bulanAt || bulanAt >= tertua
  })
}

const waktu = v => {
  const t = v ? Date.parse(v) : NaN
  return Number.isFinite(t) ? t : 0
}

// Field kanonis satu rekaman absensi (AbsensiPanel). Di luar daftar
// ini tidak ada yang diteruskan merge/cloud (S2): pin/token/
// faceDescriptor/credId/sidikJariCreds sisipan selalu dibuang.
// photoIn/photoOut hanya untuk riwayat lokal — bentuk cloud
// membuangnya di tanpaFotoAbsensi/absensiTerakhirCloud.
const FIELD_REKAMAN_ABSENSI = [
  'id', 'employeeId', 'date', 'checkIn', 'checkOut', 'status', 'note',
  'lateMinutes', 'photoIn', 'photoOut', 'latIn', 'lngIn', 'distIn',
  'latOut', 'lngOut', 'distOut', 'branchId', 'branchName', 'method',
  'methodOut', 'faceDistance', 'faceMatch', 'faceDistanceOut',
  'faceMatchOut', 'needsReview', 'checkoutFailedAt', 'fotoDibuang',
  'updatedAt',
]
// Normalkan satu rekaman ke bentuk kanonis daftar putih di atas.
// Mengembalikan rekaman yang sama (dimutasi) atau null bila bukan objek.
export function normalkanRekamanAbsensi(a) {
  if (!a || typeof a !== 'object') return null
  if (a.employeeId == null && a.empId != null) a.employeeId = a.empId
  if (a.checkIn === undefined && a.in !== undefined) a.checkIn = a.in
  if (a.checkOut === undefined && a.out !== undefined) a.checkOut = a.out
  for (const k of Object.keys(a)) if (!FIELD_REKAMAN_ABSENSI.includes(k)) delete a[k]
  for (const k of ['id', 'employeeId', 'branchId'])
    if (a[k] !== undefined && a[k] !== null && idSkalarAbsensi(a[k]) == null) delete a[k]
  for (const k of ['date', 'checkIn', 'checkOut', 'status', 'note', 'branchName',
                   'method', 'methodOut', 'checkoutFailedAt', 'updatedAt', 'photoIn', 'photoOut'])
    if (a[k] !== undefined && a[k] !== null && typeof a[k] !== 'string') delete a[k]
  if (typeof a.note === 'string') a.note = a.note.slice(0, 1000)
  if (typeof a.branchName === 'string') a.branchName = a.branchName.slice(0, 200)
  for (const k of ['status', 'method', 'methodOut'])
    if (typeof a[k] === 'string') a[k] = a[k].slice(0, 64)
  for (const k of ['lateMinutes', 'latIn', 'lngIn', 'distIn', 'latOut', 'lngOut',
                   'distOut', 'faceDistance', 'faceDistanceOut'])
    if (a[k] !== undefined && a[k] !== null && !(typeof a[k] === 'number' && Number.isFinite(a[k]))) delete a[k]
  for (const k of ['faceMatch', 'faceMatchOut', 'needsReview', 'fotoDibuang'])
    if (a[k] !== undefined && a[k] !== null && typeof a[k] !== 'boolean') delete a[k]
  // date diturunkan dari checkIn menurut Asia/Jakarta, bukan potongan
  // UTC: check-in 00.30 WIB = 17.30 UTC hari sebelumnya, potongan UTC
  // memberi tanggal (dan bulan retensi) sehari lebih awal.
  if (!a.date && a.checkIn) {
    const tgl = tanggalJakarta(a.checkIn)
    if (tgl) a.date = tgl
  }
  if (!a.status) a.status = 'hadir'
  return a
}

// Buang foto rekaman lokal yang lebih tua dari 30 hari (rekamannya
// tetap ada sampai retensi 3 bulan). updatedAt dinaikkan supaya hasil
// buang foto menang atas salinan cloud lama yang masih berfoto.
export function buangFotoAbsensiLama(records, sekarangMs = Date.now()) {
  let berubah = false
  const batas = sekarangMs - RETENSI_FOTO_HARI * 24 * 3600e3
  for (const a of records || []) {
    if (!a || (!a.photoIn && !a.photoOut)) continue
    const t = waktu(a.checkIn) || waktu(a.date)
    if (t && t < batas) {
      a.photoIn = null; a.photoOut = null; a.fotoDibuang = true
      a.updatedAt = new Date(sekarangMs).toISOString()
      berubah = true
    }
  }
  return berubah
}

// Rekaman mana yang menang untuk id yang sama: updatedAt terbaru;
// seri -> yang sudah check-out / fotonya sudah dibuang (lebih final);
// masih seri -> b (remote/push terbaru).
function pemenang(a, b) {
  const ta = waktu(a?.updatedAt), tb = waktu(b?.updatedAt)
  if (ta !== tb) return ta > tb ? a : b
  const skor = r => (r?.checkOut ? 2 : 0) + (r?.fotoDibuang ? 1 : 0)
  if (skor(a) !== skor(b)) return skor(a) > skor(b) ? a : b
  return b
}

// Gabung dua daftar absensi per id + hormati penanda terhapus.
// Rekaman bulan kedaluwarsa (retensi 3 bulan) tidak pernah ikut gabung,
// dari sisi mana pun — klien lama tidak bisa menghidupkannya lagi.
export function gabungAbsensi(lokal, remote, penandaTerhapus = [], sekarang = Date.now()) {
  // S1: penanda hanya menghapus rekaman yang pemiliknya SAMA dengan
  // employeeId penanda. Penanda sisipan ber-employeeId penyerang (atau
  // tanpa pemilik) yang menunjuk id riwayat lokal korban diabaikan,
  // walau id itu tidak dikenal server.
  const penandaById = new Map()
  for (const e of penandaTerhapus || []) {
    const bersih = penandaBersihAbsensi(e)
    if (bersih && !penandaById.has(String(bersih.id))) penandaById.set(String(bersih.id), bersih)
  }
  const ditandaiSah = n => {
    const p = penandaById.get(String(n.id))
    return !!(p && p.employeeId != null && String(p.employeeId) === String(n.employeeId))
  }
  const byId = new Map()
  for (const r of lokal || []) {
    const n = normalkanRekamanAbsensi(r && typeof r === 'object' ? { ...r } : r)
    if (n?.id == null || ditandaiSah(n) || rekamanKedaluwarsaAbsensi(n, sekarang)) continue
    const ada = byId.get(String(n.id))
    // S3: id sama hanya diwakili pemilik pertama.
    if (ada && String(ada.employeeId) !== String(n.employeeId)) continue
    byId.set(String(n.id), n)
  }
  for (const r of remote || []) {
    const n = normalkanRekamanAbsensi(r && typeof r === 'object' ? { ...r } : r)
    if (n?.id == null || ditandaiSah(n) || rekamanKedaluwarsaAbsensi(n, sekarang)) continue
    const lama = byId.get(String(n.id))
    if (!lama) { byId.set(String(n.id), n); continue }
    // S3: pemilik rekaman ber-id sama tidak boleh berganti lewat
    // merge — salinan remote milik orang lain ditolak walau
    // updatedAt-nya lebih baru.
    if (String(lama.employeeId) !== String(n.employeeId)) continue
    const menang = pemenang(lama, n)
    const kalah = menang === lama ? n : lama
    // Salinan cloud tidak berfoto; foto lokal perangkat ini jangan
    // hilang hanya karena versi cloud rekaman yang sama lebih baru
    // (mis. check-out dari perangkat lain).
    if (!menang.photoIn && kalah.photoIn) menang.photoIn = kalah.photoIn
    if (!menang.photoOut && kalah.photoOut) menang.photoOut = kalah.photoOut
    byId.set(String(n.id), menang)
  }
  return [...byId.values()]
}

// Gabung penanda terhapus dari beberapa daftar (per id, yang pertama
// menang — isinya hanya id/employeeId/at).
export function gabungPenandaAbsensi(...daftar) {
  // Argumen terakhir boleh momen acuan (untuk tes); bawaan sekarang.
  let sekarang = Date.now()
  if (daftar.length && (typeof daftar[daftar.length - 1] === 'number' || daftar[daftar.length - 1] instanceof Date))
    sekarang = daftar.pop()
  const byId = new Map()
  for (const list of daftar) for (const e of list || []) {
    // S2: hanya bentuk daftar putih yang diteruskan/disimpan.
    const bersih = penandaBersihAbsensi(e)
    if (!bersih) continue
    const ada = byId.get(String(bersih.id))
    if (!ada) { byId.set(String(bersih.id), bersih); continue }
    // Salinan penanda lama mungkin belum mencatat bulan rekaman;
    // lengkapi dari salinan lain supaya penanda bisa dibersihkan
    // aman sesudah bulan rekamannya kedaluwarsa (lihat
    // bersihkanPenandaAbsensi), bukan dipertahankan selamanya. Hanya
    // salinan pemilik yang sama yang boleh melengkapi (S1).
    if (!ada.bulan && bersih.bulan && String(bersih.employeeId) === String(ada.employeeId))
      byId.set(String(bersih.id), { ...ada, bulan: bersih.bulan })
  }
  return bersihkanPenandaAbsensi([...byId.values()], sekarang)
}

// --- Bentuk cloud: terakhir per karyawan, tanpa foto ---
const kunciTerakhir = a => [waktu(a?.checkIn) || waktu(a?.date), waktu(a?.updatedAt), waktu(a?.checkOut)]
export function tanpaFotoAbsensi(records) {
  // Bentuk cloud: daftar putih field kanonis (S2) TANPA foto dan
  // tanpa field sisipan apa pun.
  return (records || []).map(r => {
    if (!r || typeof r !== 'object') return r
    const c = normalkanRekamanAbsensi({ ...r })
    delete c.photoIn; delete c.photoOut
    return c
  })
}
// Satu rekaman terakhir per karyawan (tanggal/check-in terbaru; seri
// -> updatedAt terbaru), foto dibuang. Inilah satu-satunya bentuk
// absensi yang boleh masuk db.attendance / cloud.
export function absensiTerakhirCloud(records, penandaTerhapus = [], sekarang = Date.now()) {
  const bersih = gabungAbsensi([], records, penandaTerhapus, sekarang)
  const perKaryawan = new Map()
  for (const r of bersih) {
    const id = String(r.employeeId ?? '')
    const ada = perKaryawan.get(id)
    if (!ada) { perKaryawan.set(id, r); continue }
    const ka = kunciTerakhir(ada), kr = kunciTerakhir(r)
    if (kr[0] > ka[0] || (kr[0] === ka[0] && (kr[1] > ka[1] || (kr[1] === ka[1] && kr[2] >= ka[2]))))
      perKaryawan.set(id, r)
  }
  return tanpaFotoAbsensi([...perKaryawan.values()])
}

// --- Riwayat lokal perangkat ini (lengkap + foto, tidak ke cloud) ---
export const KUNCI_RIWAYAT_ABSENSI_LOKAL = 'tk_attendance'
export function bacaRiwayatAbsensiLokal() {
  try {
    const v = JSON.parse(localStorage.getItem(KUNCI_RIWAYAT_ABSENSI_LOKAL) || '[]')
    return Array.isArray(v) ? v : []
  } catch { return [] }
}
export function tulisRiwayatAbsensiLokal(records) {
  try { localStorage.setItem(KUNCI_RIWAYAT_ABSENSI_LOKAL, JSON.stringify(records || [])) } catch {}
}
// Yang ditampilkan di perangkat ini: riwayat lokal lengkap digabung
// rekaman terakhir dari cloud (tanpa foto). Di perangkat lain yang
// tidak punya riwayat lokal, hasilnya hanya rekaman terakhir.
export function absensiTampil(db) {
  return gabungAbsensi(bacaRiwayatAbsensiLokal(), db?.attendance || [], db?.deletedAttendance || [])
}

// --- Rekap bulanan absensi: ANGKA SAJA ikut cloud (2026-12-28) ---
// Keputusan paduka "Gas rekap bulanan": supaya slip gaji benar dibuka
// dari perangkat mana pun, yang ikut cloud cukup ringkasan angka per
// karyawan per bulan — hadir, terlambat, izin, jam lembur total.
// TANPA foto, TANPA tanggal harian, TANPA riwayat: baris rekap hanya
// {id, employeeId, bulan, hadir, telat, izin, lemburJam, jumlah,
// updatedAt}. Dihitung dari riwayat lokal perangkat asal (satu-satunya
// tempat riwayat lengkap ada) tiap absensi berubah / aplikasi dibuka,
// lalu didorong bersama DB utama. Slip memakai angka terbesar antara
// riwayat lokal perangkat itu dan rekap cloud, jadi perangkat lain
// (yang hanya memegang absensi terakhir) tetap menghitung sebulan
// penuh. Server memangkas baris rekap ke field angka ini saja dan
// karyawan hanya menerima/mendorong rekapnya sendiri.
const angkaRekap = (v, maks) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.min(maks, Math.max(0, n)) : 0
}
// Satu baris rekap yang sah, atau null. Field lain (foto, tanggal
// harian, catatan) selalu dibuang — bentuk cloud-nya angka saja.
export function bersihkanBarisRekap(r) {
  if (!r || typeof r !== 'object' || r.employeeId == null) return null
  const bulan = String(r.bulan || '')
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(bulan)) return null
  return {
    id: `${r.employeeId}:${bulan}`,
    employeeId: r.employeeId,
    bulan,
    hadir: Math.round(angkaRekap(r.hadir, 31)),
    telat: Math.round(angkaRekap(r.telat, 31)),
    izin: Math.round(angkaRekap(r.izin, 31)),
    lemburJam: Math.round(angkaRekap(r.lemburJam, 744) * 2) / 2,
    jumlah: Math.round(angkaRekap(r.jumlah, 93)),
    updatedAt: r.updatedAt && Number.isFinite(Date.parse(r.updatedAt)) ? String(r.updatedAt) : null,
  }
}
export function bersihkanRekapAbsensi(rows, sekarang = Date.now()) {
  const byId = new Map()
  for (const r of rows || []) {
    const b = bersihkanBarisRekap(r)
    // Retensi 3 bulan: rekap bulan kedaluwarsa dihapus otomatis.
    if (b && !bulanKedaluwarsaAbsensi(b.bulan, sekarang)) byId.set(b.id, b)
  }
  return [...byId.values()]
}
// Gabung rekap dari beberapa sumber per karyawan-bulan: angka terbesar
// per metrik menang (perangkat asal yang riwayatnya lengkap selalu
// >= perangkat lain yang hanya memegang sebagian), updatedAt terbaru.
// Konsekuensi jujur: koreksi yang MENGURANGI angka (mis. izin dihapus
// admin) tidak menurunkan rekap yang sudah terlanjur terdorong.
export function gabungRekapAbsensi(...daftar) {
  let sekarang = Date.now()
  if (daftar.length && (typeof daftar[daftar.length - 1] === 'number' || daftar[daftar.length - 1] instanceof Date))
    sekarang = daftar.pop()
  const byId = new Map()
  for (const list of daftar) for (const r of bersihkanRekapAbsensi(list, sekarang)) {
    const ada = byId.get(r.id)
    if (!ada) { byId.set(r.id, r); continue }
    byId.set(r.id, {
      ...ada,
      hadir: Math.max(ada.hadir, r.hadir),
      telat: Math.max(ada.telat, r.telat),
      izin: Math.max(ada.izin, r.izin),
      lemburJam: Math.max(ada.lemburJam, r.lemburJam),
      jumlah: Math.max(ada.jumlah, r.jumlah),
      updatedAt: waktu(r.updatedAt) > waktu(ada.updatedAt) ? r.updatedAt : ada.updatedAt,
    })
  }
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id))
}
// Shift karyawan pada tanggal tertentu (cerminan hr.js
// shiftForEmployeeOn; di sini supaya rekap bisa dihitung tanpa impor
// melingkar store -> hr -> erpModulesStore -> store).
export function shiftAbsensiPada(employeeId, dateStr, schedules) {
  if (!dateStr || !schedules) return null
  const d = new Date(dateStr + 'T00:00:00')
  if (isNaN(d)) return null
  const senin = new Date(d); senin.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  const weekStart = `${senin.getFullYear()}-${String(senin.getMonth() + 1).padStart(2, '0')}-${String(senin.getDate()).padStart(2, '0')}`
  const asg = (schedules.assignments || []).find(a => a.employeeId === employeeId && a.weekStart === weekStart)
  if (!asg) return null
  const shift = (schedules.shifts || []).find(s => s.id === asg.shiftId)
  if (!shift) return null
  const dow = (d.getDay() + 6) % 7
  if (shift.days && !shift.days.includes(dow)) return null
  return shift
}
// Jam lembur satu rekaman (cerminan hr.js overtimeHoursForRecord):
// durasi kerja di atas jam normal shift/aturan, bulat 0,5 jam.
export function lemburJamRekaman(rec, shift, rules) {
  if (!rec?.checkIn || !rec?.checkOut || rec.status === 'izin') return 0
  const mins = Math.max(0, (new Date(rec.checkOut) - new Date(rec.checkIn)) / 60000)
  let normalMins = Number(rules?.normalHoursPerDay || 8) * 60
  if (shift) {
    const keMenit = hhmm => {
      if (!hhmm) return null
      const [h, m] = String(hhmm).split(':').map(Number)
      return isNaN(h) || isNaN(m) ? null : h * 60 + m
    }
    const s = keMenit(shift.start), e = keMenit(shift.end)
    if (s != null && e != null && e > s) normalMins = e - s
  }
  return Math.round(Math.max(0, mins - normalMins) / 60 * 2) / 2
}
// Hitung rekap bulanan dari daftar rekaman (riwayat lokal perangkat
// asal). Status 'verifikasi' (percobaan ditolak) tidak dihitung.
// schedules/rules diambil dari field DB utama (tk_schedules /
// tk_overtime_rules) supaya jam lembur sama dengan hitungan slip.
export function hitungRekapBulanan(records, { schedules = null, rules = null, penandaTerhapus = [], sekarang = Date.now() } = {}) {
  const bersih = gabungAbsensi([], records, penandaTerhapus, sekarang)
  const perKunci = new Map()
  for (const a of bersih) {
    const bulan = String(a.date || '').slice(0, 7)
    if (!/^\d{4}-\d{2}$/.test(bulan) || a.employeeId == null) continue
    if (a.status !== 'hadir' && a.status !== 'terlambat' && a.status !== 'izin') continue
    const id = `${a.employeeId}:${bulan}`
    let row = perKunci.get(id)
    if (!row) {
      row = { id, employeeId: a.employeeId, bulan, hadir: 0, telat: 0, izin: 0, lemburJam: 0, jumlah: 0, updatedAt: null }
      perKunci.set(id, row)
    }
    row.jumlah += 1
    if (a.status === 'izin') row.izin += 1
    else {
      row.hadir += 1
      if (a.status === 'terlambat') row.telat += 1
      row.lemburJam += lemburJamRekaman(a, shiftAbsensiPada(a.employeeId, a.date, schedules), rules)
    }
    const t = a.updatedAt || a.checkOut || a.checkIn
    if (t && waktu(t) > waktu(row.updatedAt)) row.updatedAt = String(t)
  }
  return bersihkanRekapAbsensi([...perKunci.values()], sekarang)
}
// Baris rekap satu karyawan pada satu bulan (atau null).
export function rekapBulanKaryawan(db, employeeId, bulan) {
  return bersihkanRekapAbsensi(db?.attendanceRekap)
    .find(r => String(r.employeeId) === String(employeeId) && r.bulan === bulan) || null
}

// --- Download data absen (2027-01-02) ---
// File CSV rapi Excel Indonesia (BOM UTF-8 + pemisah ';' + desimal
// koma) — pola ekspor project memang CSV (src/lib/report.js), tidak ada
// library XLSX di project, jadi CSV ini yang dibuka Excel/LibreOffice
// langsung jadi kolom. Foto selfie TIDAK PERNAH masuk file. Bulan
// kedaluwarsa tidak bisa diunduh: baris di luar daftarBulanRetensi
// selalu disaring keluar di sini, apa pun pilihan pemanggil. Cakupan
// karyawan ditegakkan pemanggil lewat employeeId (admin utama boleh
// null = semua; selain itu wajib id sendiri) dan disaring lagi di sini.
const jamJakarta = iso => {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d)) return ''
  return new Intl.DateTimeFormat('id-ID', { timeZone: ZONA_RETENSI_ABSENSI, hour: '2-digit', minute: '2-digit', hour12: false }).format(d).replace('.', ':')
}
const LABEL_STATUS_ABSEN = { hadir: 'Hadir', terlambat: 'Terlambat', izin: 'Izin', verifikasi: 'Perlu verifikasi' }
export function buatBarisDownloadAbsen(records, {
  employees = [], branches = [], bulanDari = null, bulanSampai = null,
  employeeId = null, schedules = null, rules = null, sekarang = Date.now(),
} = {}) {
  const tersedia = daftarBulanRetensi(sekarang)
  // Rentang yang seluruhnya di luar retensi (bulan terhapus / masa
  // depan) hasilnya kosong — tidak diganti diam-diam ke bulan lain.
  // Rentang yang sebagian tumpang tindih dipotong ke bulan tersedia.
  const mintaDari = BULAN_SAH.test(String(bulanDari || '')) ? bulanDari : tersedia[0]
  const mintaSampai = BULAN_SAH.test(String(bulanSampai || '')) ? bulanSampai : tersedia[tersedia.length - 1]
  const [mLo, mHi] = mintaDari <= mintaSampai ? [mintaDari, mintaSampai] : [mintaSampai, mintaDari]
  if (mHi < tersedia[0] || mLo > tersedia[tersedia.length - 1]) return []
  const lo = mLo < tersedia[0] ? tersedia[0] : mLo
  const hi = mHi > tersedia[tersedia.length - 1] ? tersedia[tersedia.length - 1] : mHi
  const empById = new Map()
  for (const e of employees || []) if (e?.id != null && !empById.has(String(e.id))) empById.set(String(e.id), e)
  const cabangById = new Map((branches || []).filter(b => b?.id != null).map(b => [String(b.id), b]))
  const bersih = gabungAbsensi([], records, [], sekarang)
  return bersih
    .filter(a => {
      const bulan = bulanRekamanAbsensi(a)
      if (!bulan || bulan < lo || bulan > hi) return false
      if (employeeId != null && String(a.employeeId) !== String(employeeId)) return false
      return true
    })
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || ''))
      || String(empById.get(String(a.employeeId))?.name || '').localeCompare(String(empById.get(String(b.employeeId))?.name || ''))
      || String(a.checkIn || '').localeCompare(String(b.checkIn || '')))
    .map(a => {
      const emp = empById.get(String(a.employeeId))
      const cabang = a.branchName
        || cabangById.get(String(a.branchId ?? emp?.branchId ?? ''))?.name
        || ''
      const lembur = lemburJamRekaman(a, shiftAbsensiPada(a.employeeId, a.date, schedules), rules)
      return {
        tanggal: a.date || '',
        karyawan: emp?.name || String(a.employeeId ?? ''),
        role: emp?.role || '',
        cabang,
        jamMasuk: jamJakarta(a.checkIn),
        jamPulang: jamJakarta(a.checkOut),
        status: LABEL_STATUS_ABSEN[a.status] || a.status || '',
        terlambatMenit: a.status === 'terlambat' ? (Number(a.lateMinutes) || 0) : 0,
        lemburJam: lembur,
        jarakMasukMeter: a.distIn != null && Number.isFinite(Number(a.distIn)) ? Math.round(Number(a.distIn)) : '',
        latMasuk: a.latIn != null && Number.isFinite(Number(a.latIn)) ? Number(Number(a.latIn).toFixed(6)) : '',
        lngMasuk: a.lngIn != null && Number.isFinite(Number(a.lngIn)) ? Number(Number(a.lngIn).toFixed(6)) : '',
        jarakPulangMeter: a.distOut != null && Number.isFinite(Number(a.distOut)) ? Math.round(Number(a.distOut)) : '',
        latPulang: a.latOut != null && Number.isFinite(Number(a.latOut)) ? Number(Number(a.latOut).toFixed(6)) : '',
        lngPulang: a.lngOut != null && Number.isFinite(Number(a.lngOut)) ? Number(Number(a.lngOut).toFixed(6)) : '',
        keterangan: a.note || '',
      }
    })
}
export const KOLOM_DOWNLOAD_ABSEN = [
  ['tanggal', 'Tanggal'], ['karyawan', 'Karyawan'], ['role', 'Role'], ['cabang', 'Cabang'],
  ['jamMasuk', 'Jam Masuk'], ['jamPulang', 'Jam Pulang'], ['status', 'Status'],
  ['terlambatMenit', 'Terlambat (menit)'], ['lemburJam', 'Lembur (jam)'],
  ['jarakMasukMeter', 'Jarak Masuk (meter)'], ['latMasuk', 'Lat Masuk'], ['lngMasuk', 'Lng Masuk'],
  ['jarakPulangMeter', 'Jarak Pulang (meter)'], ['latPulang', 'Lat Pulang'], ['lngPulang', 'Lng Pulang'],
  ['keterangan', 'Keterangan'],
]
// Sel aman spreadsheet: awalan formula (= + - @ | %) dinetralkan petik
// tunggal (pola report.js) — termasuk sesudah spasi/tab/CR/BOM yang
// bisa dilucuti spreadsheet sebelum menilai formula (S4) — pemisah
// ';' + petik dikutip RFC 4180, desimal jam lembur memakai koma
// (1,5) khas Excel Indonesia.
function selCsvAbsen(v) {
  if (v === null || v === undefined) return ''
  let s = typeof v === 'number' ? String(v).replace('.', ',') : String(v)
  if (!/^-?\d+(,\d+)?$/.test(s.trim()) && /^[\s\uFEFF]*[=+\-@|%]/.test(s)) s = "'" + s
  return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}
export function csvDownloadAbsen(baris) {
  const kepala = KOLOM_DOWNLOAD_ABSEN.map(([, h]) => selCsvAbsen(h)).join(';')
  const isi = (baris || []).map(r => KOLOM_DOWNLOAD_ABSEN.map(([k]) => selCsvAbsen(r?.[k])).join(';'))
  return '\uFEFF' + [kepala, ...isi].join('\r\n') + '\r\n'
}
export function namaFileDownloadAbsen(bulanDari, bulanSampai, sendiri = false) {
  const rentang = bulanDari === bulanSampai ? bulanDari : `${bulanDari}-sd-${bulanSampai}`
  return `data-absen-${rentang}${sendiri ? '-saya' : ''}.csv`
}
