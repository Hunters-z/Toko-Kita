// Data absensi di DB utama (2026-12-28, perintah paduka "semua ikut
// cloud"): rekaman absensi hidup di db.attendance supaya ikut
// push/pull sinkron cloud seperti data lain. Sebelumnya rekaman
// disimpan di localStorage terpisah 'tk_attendance' yang tidak pernah
// ikut sinkron — admin di perangkat lain tidak melihat absensi.
//
// Bentuk rekaman kanonis: {id, employeeId, date, checkIn, checkOut,
// status, ...} (lihat AbsensiPanel.jsx). Rekaman lama DB utama memakai
// {empId, in, out} — dinormalkan di sini. Penghapusan (mis. admin
// menolak antrean verifikasi) memakai penanda db.deletedAttendance
// supaya rekaman tidak hidup lagi dari merge cloud perangkat lain.
//
// FOTO SELFIE: DB utuh didorong tiap perubahan dan server membatasi
// ukuran push (8 MB), jadi foto yang disimpan adalah thumbnail kecil
// (target ±14 KB, dikompres di AbsensiPanel sesudah verifikasi wajah)
// dan foto rekaman yang lebih tua dari 30 hari dibuang (rekamannya
// tetap ada) — kalau tidak, foto harian semua karyawan cepat memenuhi
// batas push dan sinkron berhenti total.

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
    byId.set(String(n.id), lama ? pemenang(lama, n) : n)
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
