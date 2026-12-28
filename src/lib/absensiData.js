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
export function bersihkanRekapAbsensi(rows) {
  const byId = new Map()
  for (const r of rows || []) {
    const b = bersihkanBarisRekap(r)
    if (b) byId.set(b.id, b)
  }
  return [...byId.values()]
}
// Gabung rekap dari beberapa sumber per karyawan-bulan: angka terbesar
// per metrik menang (perangkat asal yang riwayatnya lengkap selalu
// >= perangkat lain yang hanya memegang sebagian), updatedAt terbaru.
// Konsekuensi jujur: koreksi yang MENGURANGI angka (mis. izin dihapus
// admin) tidak menurunkan rekap yang sudah terlanjur terdorong.
export function gabungRekapAbsensi(...daftar) {
  const byId = new Map()
  for (const list of daftar) for (const r of bersihkanRekapAbsensi(list)) {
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
export function hitungRekapBulanan(records, { schedules = null, rules = null, penandaTerhapus = [] } = {}) {
  const bersih = gabungAbsensi([], records, penandaTerhapus)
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
  return bersihkanRekapAbsensi([...perKunci.values()])
}
// Baris rekap satu karyawan pada satu bulan (atau null).
export function rekapBulanKaryawan(db, employeeId, bulan) {
  return bersihkanRekapAbsensi(db?.attendanceRekap)
    .find(r => String(r.employeeId) === String(employeeId) && r.bulan === bulan) || null
}
