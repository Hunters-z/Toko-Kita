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
// ±14 KB, dikompres di AbsensiPanel sesudah verifikasi wajah) dan foto
// rekaman lokal yang lebih tua dari 30 hari dibuang (rekamannya tetap
// ada) supaya localStorage perangkat tidak membengkak.

export const RETENSI_FOTO_HARI = 30
export const TARGET_FOTO_BYTES = 14 * 1024

const waktu = v => {
  const t = v ? Date.parse(v) : NaN
  return Number.isFinite(t) ? t : 0
}

// Normalkan satu rekaman ke bentuk kanonis. Mengembalikan rekaman yang
// sama (dimutasi) atau null bila bukan objek.
export function normalkanRekamanAbsensi(a) {
  if (!a || typeof a !== 'object') return null
  if (a.employeeId == null && a.empId != null) a.employeeId = a.empId
  if (a.checkIn === undefined && a.in !== undefined) a.checkIn = a.in
  if (a.checkOut === undefined && a.out !== undefined) a.checkOut = a.out
  delete a.empId; delete a.in; delete a.out
  if (!a.date && a.checkIn) a.date = String(a.checkIn).slice(0, 10)
  if (!a.status) a.status = 'hadir'
  return a
}

// Buang foto rekaman yang lebih tua dari retensi. Mengembalikan true
// bila ada yang berubah. updatedAt dinaikkan supaya hasil buang foto
// menang atas salinan cloud lama yang masih berfoto saat merge.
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
export function gabungAbsensi(lokal, remote, penandaTerhapus = []) {
  const terhapus = new Set((penandaTerhapus || []).filter(e => e?.id != null).map(e => String(e.id)))
  const byId = new Map()
  for (const r of lokal || []) {
    const n = normalkanRekamanAbsensi(r && typeof r === 'object' ? { ...r } : r)
    if (n?.id != null && !terhapus.has(String(n.id))) byId.set(String(n.id), n)
  }
  for (const r of remote || []) {
    const n = normalkanRekamanAbsensi(r && typeof r === 'object' ? { ...r } : r)
    if (n?.id == null || terhapus.has(String(n.id))) continue
    const lama = byId.get(String(n.id))
    if (!lama) { byId.set(String(n.id), n); continue }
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
  const byId = new Map()
  for (const list of daftar) for (const e of list || []) {
    if (e?.id != null && !byId.has(String(e.id))) byId.set(String(e.id), e)
  }
  return [...byId.values()]
}

// --- Bentuk cloud: terakhir per karyawan, tanpa foto ---
const kunciTerakhir = a => [waktu(a?.checkIn) || waktu(a?.date), waktu(a?.updatedAt), waktu(a?.checkOut)]
export function tanpaFotoAbsensi(records) {
  return (records || []).map(r => {
    if (!r || typeof r !== 'object') return r
    const c = { ...r }
    delete c.photoIn; delete c.photoOut
    return c
  })
}
// Satu rekaman terakhir per karyawan (tanggal/check-in terbaru; seri
// -> updatedAt terbaru), foto dibuang. Inilah satu-satunya bentuk
// absensi yang boleh masuk db.attendance / cloud.
export function absensiTerakhirCloud(records, penandaTerhapus = []) {
  const bersih = gabungAbsensi([], records, penandaTerhapus)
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
