// Tes retensi absensi 3 bulan kalender + download data absen
// (2027-01-02, koreksi paduka). Jalankan:
//   node scripts/test-absen-retensi.mjs
// Tanpa jaringan: fungsi murni src/lib/absensiData.js + guard
// api/_cloud-core.js dan cerminan server/index.js (MySQL).
import { readFileSync } from 'node:fs'
import {
  bulanJakarta, daftarBulanRetensi, bulanTertuaRetensi, jadwalHapusAbsensiBerikutnya,
  bulanKedaluwarsaAbsensi, rekamanKedaluwarsaAbsensi, saringRetensiAbsensi,
  penandaRetensiAbsensi, bersihkanPenandaAbsensi, gabungAbsensi, gabungPenandaAbsensi,
  absensiTerakhirCloud, bersihkanRekapAbsensi, gabungRekapAbsensi, hitungRekapBulanan,
  buangFotoAbsensiLama, buatBarisDownloadAbsen, csvDownloadAbsen, namaFileDownloadAbsen,
  normalkanRekamanAbsensi, tanggalJakarta,
} from '../src/lib/absensiData.js'
import {
  bulanJakartaServer, bulanTertuaRetensiServer, absensiTerakhirServer,
  bersihkanRekapServer, gabungAbsensiServer, gabungRekapServer,
  dbAbsensiCloudSaja, dbUntukPegawai, bersihkanPenandaServer,
} from '../api/_cloud-core.js'
import { mergeDatabases } from '../src/lib/db.js'
import {
  absensiTerakhirServer as absensiTerakhirMysql,
  bersihkanRekapServer as bersihkanRekapMysql,
  gabungAbsensiServer as gabungAbsensiMysql,
  dbAbsensiCloudSaja as dbAbsensiCloudSajaMysql,
  dbUntukPegawai as dbUntukPegawaiMysql,
  bersihkanPenandaServer as bersihkanPenandaMysql,
} from '../server/index.js'

let lulus = 0, gagal = 0
const cek = (nama, kondisi) => {
  if (kondisi) { lulus++; console.log('  ok  ', nama) }
  else { gagal++; console.log('  GAGAL', nama) }
}
const sama = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const rec = (id, employeeId, date, extra = {}) => ({
  id, employeeId, date,
  checkIn: date ? `${date}T01:00:00.000Z` : null, checkOut: date ? `${date}T10:00:00.000Z` : null,
  status: 'hadir', ...extra,
})

// ---- Batas bulan Asia/Jakarta: 31 Mar vs 1 Apr ----
const mar31_2359Wib = Date.parse('2027-03-31T23:59:59+07:00')
const apr1_0000Wib = Date.parse('2027-04-01T00:00:00+07:00')
cek('31 Mar 23.59 WIB bulan berjalan Mar', bulanJakarta(mar31_2359Wib) === '2027-03')
cek('31 Mar tersimpan Jan+Feb+Mar', sama(daftarBulanRetensi(mar31_2359Wib), ['2027-01', '2027-02', '2027-03']))
cek('31 Mar Jan belum kedaluwarsa', !bulanKedaluwarsaAbsensi('2027-01', mar31_2359Wib))
cek('1 Apr 00.00 WIB bulan berjalan Apr', bulanJakarta(apr1_0000Wib) === '2027-04')
cek('1 Apr tersimpan Feb+Mar+Apr', sama(daftarBulanRetensi(apr1_0000Wib), ['2027-02', '2027-03', '2027-04']))
cek('1 Apr Jan kedaluwarsa, Feb tidak',
  bulanKedaluwarsaAbsensi('2027-01', apr1_0000Wib) && !bulanKedaluwarsaAbsensi('2027-02', apr1_0000Wib))
cek('1 Mei Feb kedaluwarsa', bulanKedaluwarsaAbsensi('2027-02', Date.parse('2027-05-01T00:00:00+07:00')))
cek('jadwal hapus saat Mar: 1 Apr hapus Jan',
  sama(jadwalHapusAbsensiBerikutnya(mar31_2359Wib), { tanggal: '2027-04-01', bulanTerhapus: '2027-01' }))
// UTC belum ganti bulan tapi Jakarta sudah: 31 Mar 17.30 UTC = 1 Apr 00.30 WIB.
cek('zona Jakarta menang atas UTC', bulanJakarta(Date.parse('2027-03-31T17:30:00Z')) === '2027-04')
cek('server bulan Jakarta sama', bulanJakartaServer(apr1_0000Wib) === '2027-04'
  && bulanTertuaRetensiServer(apr1_0000Wib) === '2027-02')

// ---- Tahun baru Des -> Jan ----
const jan1_2027 = Date.parse('2027-01-01T00:00:00+07:00')
cek('1 Jan 2027 tersimpan Nov+Des 2026 + Jan 2027',
  sama(daftarBulanRetensi(jan1_2027), ['2026-11', '2026-12', '2027-01']))
cek('1 Jan 2027 Okt 2026 kedaluwarsa, Nov tidak',
  bulanKedaluwarsaAbsensi('2026-10', jan1_2027) && !bulanKedaluwarsaAbsensi('2026-11', jan1_2027))
cek('jadwal hapus saat Jan 2027: 1 Feb hapus Nov 2026',
  sama(jadwalHapusAbsensiBerikutnya(jan1_2027), { tanggal: '2027-02-01', bulanTerhapus: '2026-11' }))
cek('bulan tertua Des 2026 = Okt 2026', bulanTertuaRetensi(Date.parse('2026-12-15T12:00:00+07:00')) === '2026-10')

// ---- Prune rekaman: bulan berjalan + masa depan tidak terhapus ----
const kini = Date.parse('2027-03-15T10:00:00+07:00') // tertua 2027-01
const daftar = [
  rec('a-des', 'e1', '2026-12-20', { photoIn: 'data:foto-des' }),
  rec('a-jan', 'e1', '2027-01-05', { photoIn: 'data:foto-jan' }),
  rec('a-mar', 'e1', '2027-03-15'),
  rec('a-apr-izin', 'e1', '2027-04-10', { status: 'izin', checkIn: null, checkOut: null }),
  { id: 'a-tanpa-tanggal', employeeId: 'e1', status: 'hadir' },
]
cek('saring retensi: Des hilang, Jan/Mar/izin Apr/tanpa tanggal tetap',
  sama(saringRetensiAbsensi(daftar, kini).map(r => r.id), ['a-jan', 'a-mar', 'a-apr-izin', 'a-tanpa-tanggal']))
cek('rekaman Des kedaluwarsa, Mar tidak',
  rekamanKedaluwarsaAbsensi(daftar[0], kini) && !rekamanKedaluwarsaAbsensi(daftar[2], kini))
cek('bulan dari checkIn Jakarta bila date kosong',
  rekamanKedaluwarsaAbsensi({ id: 'x', employeeId: 'e1', checkIn: '2026-12-31T17:30:00Z' }, Date.parse('2027-04-01T00:00:00+07:00')) === true) // 1 Jan 00.30 WIB -> Jan, kedaluwarsa di Apr
const foto = [rec('f-jan', 'e1', '2027-01-05', { photoIn: 'data:jan' }), rec('f-des', 'e1', '2026-12-05', { photoIn: 'data:des' })]
buangFotoAbsensiLama(foto, kini)
cek('foto >30 hari dibuang (aturan lama)', foto[0].photoIn === null && foto[1].photoIn === null)
const fotoBaru = [rec('f-mar', 'e1', '2027-03-10', { photoIn: 'data:mar' })]
buangFotoAbsensiLama(fotoBaru, kini)
cek('foto dalam 30 hari tetap ada', fotoBaru[0].photoIn === 'data:mar')

// ---- Gabung/terakhir cloud/rekap klien ----
cek('gabungAbsensi menolak rekaman kedaluwarsa dari remote (klien lama)',
  sama(gabungAbsensi([], daftar, [], kini).map(r => r.id).sort(), ['a-apr-izin', 'a-jan', 'a-mar', 'a-tanpa-tanggal']))
cek('absensiTerakhirCloud karyawan lama hanya Des -> hilang dari cloud',
  absensiTerakhirCloud([rec('lama', 'e9', '2026-12-01')], [], kini).length === 0)
cek('absensiTerakhirCloud tanpa foto + terakhir saja',
  (() => { const o = absensiTerakhirCloud(daftar, [], kini); return o.length === 1 && !o[0].photoIn })())
const rekap = [
  { employeeId: 'e1', bulan: '2026-12', hadir: 20, telat: 1, izin: 0, lemburJam: 2, jumlah: 20 },
  { employeeId: 'e1', bulan: '2027-01', hadir: 21, telat: 0, izin: 1, lemburJam: 0, jumlah: 22 },
  { employeeId: 'e1', bulan: '2027-03', hadir: 10, telat: 0, izin: 0, lemburJam: 0, jumlah: 10 },
]
cek('rekap bulan kedaluwarsa dibuang, sisanya tetap',
  sama(bersihkanRekapAbsensi(rekap, kini).map(r => r.bulan), ['2027-01', '2027-03']))
cek('gabungRekap tidak menghidupkan rekap kedaluwarsa',
  sama(gabungRekapAbsensi(rekap, rekap, kini).map(r => r.bulan), ['2027-01', '2027-03']))
cek('hitungRekap dari riwayat hanya bulan retensi',
  sama(hitungRekapBulanan(daftar, { sekarang: kini }).map(r => r.bulan).sort(), ['2027-01', '2027-03', '2027-04']))

// ---- Tombstone anti-bangkit + pembersihan aman ----
const penanda = penandaRetensiAbsensi(daftar, kini)
cek('penanda retensi hanya rekaman kedaluwarsa', penanda.length === 1 && penanda[0].id === 'a-des' && penanda[0].alasan === 'retensi' && penanda[0].bulan === '2026-12')
cek('penanda menahan rekaman walau bulannya masih retensi (hapus manual)',
  gabungAbsensi([], [rec('a-jan', 'e1', '2027-01-05')], [{ id: 'a-jan', employeeId: 'e1', at: '2027-03-01T00:00:00Z' }], kini).length === 0)
cek('penanda lama (bulan rekaman kedaluwarsa + penanda tua) dibersihkan, penanda baru tetap',
  sama(bersihkanPenandaAbsensi([
    { id: 'p-lama', employeeId: 'e1', at: '2026-12-20T00:00:00Z', bulan: '2026-12' },
    { id: 'p-baru', employeeId: 'e1', at: '2027-03-01T00:00:00Z', bulan: '2027-03' },
    { id: 'p-tanpa-at', employeeId: 'e1', bulan: '2026-12' },
    { id: 'p-legacy-tanpa-bulan', employeeId: 'e1', at: '2026-12-20T00:00:00Z' },
  ], kini).map(e => e.id), ['p-baru', 'p-tanpa-at', 'p-legacy-tanpa-bulan']))
cek('gabungPenanda membersihkan penanda lama berbulan kedaluwarsa',
  sama(gabungPenandaAbsensi([{ id: 'p-lama', at: '2026-11-01T00:00:00Z', bulan: '2026-11' }], kini), []))
cek('gabungPenanda melengkapi bulan penanda legacy dari salinan lain lalu membersihkannya',
  sama(gabungPenandaAbsensi(
    [{ id: 'p-lama', employeeId: 'e1', at: '2026-11-01T00:00:00Z' }],
    [{ id: 'p-lama', employeeId: 'e1', at: '2026-11-01T00:00:00Z', bulan: '2026-11' }], kini), []))

// ---- Server cloud + MySQL: push/pull menegakkan retensi ----
for (const [nama, m] of [['cloud', { absensiTerakhirServer, bersihkanRekapServer, gabungAbsensiServer, dbAbsensiCloudSaja, dbUntukPegawai }],
                         ['mysql', { absensiTerakhirServer: absensiTerakhirMysql, bersihkanRekapServer: bersihkanRekapMysql, gabungAbsensiServer: gabungAbsensiMysql, dbAbsensiCloudSaja: dbAbsensiCloudSajaMysql, dbUntukPegawai: dbUntukPegawaiMysql }]]) {
  const db = {
    employees: [{ id: 'e1', name: 'Ani', role: 'Crew' }, { id: 'e2', name: 'Budi', role: 'Kasir' }],
    attendance: [rec('s-des', 'e1', '2026-12-20', { photoIn: 'data:x' }), rec('s-mar', 'e1', '2027-03-10'), rec('s2-des', 'e2', '2026-12-21')],
    attendanceRekap: rekap,
    deletedAttendance: [{ id: 'p-lama', employeeId: 'e1', at: '2026-11-01T00:00:00Z', bulan: '2026-11' }],
    tk_leaves: [{ id: 'cuti-2026', employeeId: 'e1', date: '2026-08-01' }],
    tk_contracts: [{ id: 'kontrak-2026', employeeId: 'e1' }],
  }
  // dbAbsensiCloudSaja memakai waktu nyata; pakai tanggal relatif aman:
  // rekaman 2026-12 kedaluwarsa untuk "sekarang" >= Mar 2027. Tes ini
  // ditulis Jan 2027 (tertua Nov 2026) — jadi pakai fungsi berparameter.
  const terakhir = m.absensiTerakhirServer(db.attendance, [], kini)
  cek(`${nama}: terakhir server hanya rekaman retensi tanpa foto`,
    sama(terakhir.map(r => r.id), ['s-mar']) && !terakhir[0].photoIn)
  cek(`${nama}: rekap server bulan kedaluwarsa dibuang`,
    sama(m.bersihkanRekapServer(rekap, kini).map(r => r.bulan), ['2027-01', '2027-03']))
  const gabung = m.gabungAbsensiServer(db, { attendance: [rec('s-des', 'e1', '2026-12-20')], deletedAttendance: [] }, 'e1', kini)
  cek(`${nama}: push klien lama tidak menghidupkan rekaman kedaluwarsa`,
    !gabung.attendance.some(r => r.id === 's-des') && gabung.attendance.some(r => r.id === 's-mar'))
  cek(`${nama}: penanda retensi tercatat, penanda lama dibersihkan`,
    gabung.deletedAttendance.some(e => e.id === 's-des' && e.alasan === 'retensi' && e.bulan === '2026-12')
    && !gabung.deletedAttendance.some(e => e.id === 'p-lama'))
  const gabungJahat = m.gabungAbsensiServer({ attendance: [], deletedAttendance: [] },
    { attendance: [rec('s2-des', 'e2', '2026-12-21')], deletedAttendance: [] }, 'e1', kini)
  cek(`${nama}: karyawan tidak bisa menandai rekaman karyawan lain`,
    !gabungJahat.deletedAttendance.some(e => e.id === 's2-des'))
}
cek('cloud: gabungRekapServer tidak menghidupkan rekap kedaluwarsa (waktu nyata Jan 2027: Des masih retensi)',
  gabungRekapServer(rekap, []).every(r => r.bulan >= '2026-11'))
// dbAbsensiCloudSaja/dbUntukPegawai memakai Date.now(): data jauh lampau
// (2020) pasti kedaluwarsa kapan pun tes dijalankan; modul lain utuh.
for (const [nama, fnSaja, fnPegawai] of [['cloud', dbAbsensiCloudSaja, dbUntukPegawai], ['mysql', dbAbsensiCloudSajaMysql, dbUntukPegawaiMysql]]) {
  const db = {
    employees: [{ id: 'e1', name: 'Ani', role: 'Crew' }],
    attendance: [rec('tua', 'e1', '2020-01-05', { photoIn: 'data:x' })],
    attendanceRekap: [{ employeeId: 'e1', bulan: '2020-01', hadir: 20 }],
    deletedAttendance: [{ id: 'p-tua', employeeId: 'e1', at: '2020-01-06T00:00:00Z', bulan: '2020-01' }],
    tk_leaves: [{ id: 'cuti-tua', employeeId: 'e1' }],
    tk_contracts: [{ id: 'kontrak-tua', employeeId: 'e1' }],
    settings: {},
  }
  const out = fnSaja(JSON.parse(JSON.stringify(db)))
  cek(`${nama}: pull admin membuang absensi+rekap kedaluwarsa, izin/kontrak utuh`,
    out.attendance.length === 0 && out.attendanceRekap.length === 0
    && out.tk_leaves.length === 1 && out.tk_contracts.length === 1
    && out.deletedAttendance.some(e => e.id === 'tua') && !out.deletedAttendance.some(e => e.id === 'p-tua'))
  const outPegawai = fnPegawai(JSON.parse(JSON.stringify(db)), 'e1')
  cek(`${nama}: pull karyawan membuang absensi kedaluwarsa + penanda retensi miliknya`,
    outPegawai.attendance.length === 0 && outPegawai.attendanceRekap.length === 0
    && outPegawai.deletedAttendance.some(e => e.id === 'tua'))
}

// ---- Download: cakupan, rentang, kolom, CSV ----
const karyawan = [
  { id: 'e1', name: 'Ani CONTOH', role: 'Crew', branchId: 'b1' },
  { id: 'e2', name: 'Budi CONTOH', role: 'Admin Gudang', branchId: 'b2' },
]
const cabang = [{ id: 'b1', name: 'Pusat' }, { id: 'b2', name: 'Gudang Timur' }]
const dataUnduh = [
  rec('u-des', 'e1', '2026-12-20'),
  rec('u-jan', 'e1', '2027-01-05', { status: 'terlambat', lateMinutes: 7, distIn: 42.4, distOut: 55, photoIn: 'data:rahasia-foto' }),
  rec('u-feb', 'e2', '2027-02-03'),
  rec('u-mar', 'e1', '2027-03-02', { status: 'izin', checkIn: null, checkOut: null, note: 'Sakit' }),
]
const semua = buatBarisDownloadAbsen(dataUnduh, { employees: karyawan, branches: cabang, sekarang: kini })
cek('download semua: bulan kedaluwarsa tidak ikut, 3 baris urut tanggal',
  sama(semua.map(r => r.tanggal), ['2027-01-05', '2027-02-03', '2027-03-02']))
cek('download kolom lengkap (role/cabang/jam/status/terlambat/jarak)',
  semua[0].karyawan === 'Ani CONTOH' && semua[0].role === 'Crew' && semua[0].cabang === 'Pusat'
  && semua[0].jamMasuk === '08:00' && semua[0].jamPulang === '17:00'
  && semua[0].status === 'Terlambat' && semua[0].terlambatMenit === 7
  && semua[0].jarakMasukMeter === 42 && semua[0].jarakPulangMeter === 55)
cek('download lembur dihitung (9 jam kerja, normal 8 = 1 jam)', semua[0].lemburJam === 1)
cek('download sendiri hanya milik sendiri',
  sama(buatBarisDownloadAbsen(dataUnduh, { employees: karyawan, branches: cabang, employeeId: 'e2', sekarang: kini }).map(r => r.karyawan), ['Budi CONTOH']))
cek('download rentang Feb saja',
  sama(buatBarisDownloadAbsen(dataUnduh, { employees: karyawan, branches: cabang, bulanDari: '2027-02', bulanSampai: '2027-02', sekarang: kini }).map(r => r.tanggal), ['2027-02-03']))
cek('download bulan kedaluwarsa diminta paksa hasilnya kosong',
  buatBarisDownloadAbsen(dataUnduh, { employees: karyawan, branches: cabang, bulanDari: '2026-12', bulanSampai: '2026-12', sekarang: kini }).length === 0)
cek('download rentang sebagian kedaluwarsa dipotong ke bulan tersedia',
  sama(buatBarisDownloadAbsen(dataUnduh, { employees: karyawan, branches: cabang, bulanDari: '2026-12', bulanSampai: '2027-01', sekarang: kini }).map(r => r.tanggal), ['2027-01-05']))
const csv = csvDownloadAbsen(semua)
cek('CSV BOM + pemisah ; + kepala kolom Indonesia',
  csv.startsWith('\uFEFFTanggal;Karyawan;Role;Cabang;Jam Masuk;Jam Pulang;Status;Terlambat (menit);Lembur (jam)'))
cek('CSV tanpa foto selfie', !csv.includes('rahasia-foto') && !csv.includes('data:'))
cek('CSV desimal koma + baris izin berketerangan', csv.includes(';1;42;;;55;;;') && csv.includes('Izin') && csv.includes('Sakit'))
const csvJahat = csvDownloadAbsen(buatBarisDownloadAbsen(
  [rec('u-jahat', 'e1', '2027-03-03', { note: '=SUM(A1:A9);x' })],
  { employees: [{ id: 'e1', name: '=Ani', role: 'Crew' }], sekarang: kini }))
cek('CSV sel formula dinetralkan + pemisah dikutip', csvJahat.includes("'=Ani") && csvJahat.includes('"\'=SUM(A1:A9);x"'))
cek('nama file download', namaFileDownloadAbsen('2027-01', '2027-03') === 'data-absen-2027-01-sd-2027-03.csv'
  && namaFileDownloadAbsen('2027-03', '2027-03', true) === 'data-absen-2027-03-saya.csv')

// ---- Perbaikan Tester: tombstone rekaman masa depan tidak dibuang
// mengikuti tanggal penolakan (izin Apr ditolak Jan) ----
const izinApr = rec('izin-apr', 'e1', '2027-04-10', { status: 'izin', checkIn: null, checkOut: null })
const penandaIzinApr = { id: 'izin-apr', employeeId: 'e1', at: '2027-01-10T02:00:00Z', bulan: '2027-04' }
const apr1 = Date.parse('2027-04-01T00:00:00+07:00') // tertua Feb: at Jan sudah "lama"
const jul1 = Date.parse('2027-07-01T00:00:00+07:00') // tertua Mei: Apr kedaluwarsa
cek('tombstone izin Apr (ditolak Jan) tetap ada di Apr/Mei/Jun, dibuang Jul sesudah bulannya kedaluwarsa',
  bersihkanPenandaAbsensi([penandaIzinApr], apr1).length === 1
  && bersihkanPenandaAbsensi([penandaIzinApr], Date.parse('2027-06-15T10:00:00+07:00')).length === 1
  && bersihkanPenandaAbsensi([penandaIzinApr], jul1).length === 0)
cek('salinan izin Apr tidak bangkit di Apr sesudah pembersihan penanda',
  gabungAbsensi([], [izinApr], bersihkanPenandaAbsensi([penandaIzinApr], apr1), apr1).length === 0)
cek('tombstone legacy tanpa bulan (ditolak Jan) fail-safe tetap ada di Apr',
  bersihkanPenandaAbsensi([{ id: 'izin-apr', employeeId: 'e1', at: '2027-01-10T02:00:00Z' }], apr1).length === 1)
cek('tombstone retensi segar tetap menyebar, dibuang sesudah penandanya tua + bulannya kedaluwarsa',
  bersihkanPenandaAbsensi([{ id: 'r-des', employeeId: 'e1', at: '2027-03-15T03:00:00Z', alasan: 'retensi', bulan: '2026-12' }], kini).length === 1
  && bersihkanPenandaAbsensi([{ id: 'r-des', employeeId: 'e1', at: '2027-03-15T03:00:00Z', alasan: 'retensi', bulan: '2026-12' }], Date.parse('2027-06-01T00:00:00+07:00')).length === 0)
for (const [nama, bersihkanServer, gabungServer] of [['cloud', bersihkanPenandaServer, gabungAbsensiServer],
                                                     ['mysql', bersihkanPenandaMysql, gabungAbsensiMysql]]) {
  cek(`${nama}: tombstone izin Apr ditolak Jan tetap ada di Apr, dibuang Jul`,
    bersihkanServer([penandaIzinApr], apr1).length === 1
    && bersihkanServer([penandaIzinApr], jul1).length === 0
    && bersihkanServer([{ id: 'izin-apr', employeeId: 'e1', at: '2027-01-10T02:00:00Z' }], apr1).length === 1)
  const gabungApr = gabungServer(
    { attendance: [], deletedAttendance: [penandaIzinApr] },
    { attendance: [izinApr], deletedAttendance: [] }, 'e1', apr1)
  cek(`${nama}: push salinan izin Apr di Apr tidak menghidupkannya, tombstone tetap tercatat`,
    gabungApr.attendance.length === 0
    && gabungApr.deletedAttendance.some(e => e.id === 'izin-apr' && e.bulan === '2027-04'))
}

// ---- Perbaikan Tester: date turunan checkIn menurut Asia/Jakarta ----
cek('normalkan: checkIn 31 Mar 17.30 UTC = 1 Apr 00.30 WIB -> date 2027-04-01 (bukan UTC 03-31)',
  normalkanRekamanAbsensi({ id: 'n1', employeeId: 'e1', checkIn: '2027-03-31T17:30:00Z' }).date === '2027-04-01')
cek('normalkan: checkIn 31 Des 17.30 UTC = 1 Jan WIB -> date tahun baru Jakarta',
  normalkanRekamanAbsensi({ id: 'n2', employeeId: 'e1', checkIn: '2026-12-31T17:30:00Z' }).date === '2027-01-01')
cek('normalkan: checkIn pagi WIB tanggal sama, bentuk lama in ikut Jakarta',
  normalkanRekamanAbsensi({ id: 'n3', empId: 'e1', in: '2027-03-15T01:00:00Z' }).date === '2027-03-15'
  && normalkanRekamanAbsensi({ id: 'n4', employeeId: 'e1', in: '2027-03-31T17:30:00+00:00' }).date === '2027-04-01')
cek('normalkan: date yang sudah ada tidak ditimpa, checkIn tidak sah tidak mengarang date',
  normalkanRekamanAbsensi({ id: 'n5', employeeId: 'e1', date: '2027-03-31', checkIn: '2027-03-31T17:30:00Z' }).date === '2027-03-31'
  && !normalkanRekamanAbsensi({ id: 'n6', employeeId: 'e1', checkIn: 'bukan-tanggal' }).date
  && tanggalJakarta('bukan-tanggal') === null)
cek('gabung: rekaman tanpa date checkIn 1 Jan WIB kedaluwarsa di Apr (bulan Jakarta, bukan Des UTC)',
  gabungAbsensi([], [{ id: 'n7', employeeId: 'e1', checkIn: '2026-12-31T17:30:00Z', status: 'hadir' }], [], apr1).length === 0)

// ---- mergeDatabases membangkitkan tombstone retensi ----
{
  const hasilMerge = mergeDatabases(
    { attendance: [rec('m-tua-lokal', 'e1', '2020-01-05')], deletedAttendance: [{ id: 'm-izin-depan', employeeId: 'e1', at: '2027-01-10T02:00:00Z', bulan: '2099-04' }] },
    { attendance: [rec('m-tua-remote', 'e2', '2020-02-05')], deletedAttendance: [] })
  cek('mergeDatabases: rekaman kedaluwarsa kedua sisi hilang + tombstone retensi tercatat',
    hasilMerge.attendance.length === 0
    && hasilMerge.deletedAttendance.some(e => e.id === 'm-tua-lokal' && e.alasan === 'retensi' && e.bulan === '2020-01')
    && hasilMerge.deletedAttendance.some(e => e.id === 'm-tua-remote' && e.alasan === 'retensi' && e.bulan === '2020-02'))
  cek('mergeDatabases: tombstone rekaman masa depan tidak dibuang',
    hasilMerge.deletedAttendance.some(e => e.id === 'm-izin-depan' && e.bulan === '2099-04'))
}

// ---- Probe Security S1–S5 (audit retensi 2027-01-02) ----
// S1: karyawan menombstone rekaman korban dengan employeeId dirinya.
// S2: field sisipan photoIn/pin/token/faceDescriptor di penanda +
// rekaman. S3: menimpa rekaman korban ber-id sama updatedAt baru.
// S4: CSV awalan BOM/CR sebelum formula. S5: cakupan unduh dari sesi
// sah getPegawaiSession, bukan tk_session mentah.
{
  const korban = rec('v1', 'e2', '2027-03-10', { updatedAt: '2027-03-10T10:00:00.000Z' })
  const penandaPenyerang = { id: 'v1', employeeId: 'e1', at: '2027-03-15T03:00:00Z', bulan: '2027-03' }
  for (const [nama, m] of [['cloud', { gabungAbsensiServer, absensiTerakhirServer, dbAbsensiCloudSaja, dbUntukPegawai }],
                           ['mysql', { gabungAbsensiServer: gabungAbsensiMysql, absensiTerakhirServer: absensiTerakhirMysql, dbAbsensiCloudSaja: dbAbsensiCloudSajaMysql, dbUntukPegawai: dbUntukPegawaiMysql }]]) {
    const s1 = m.gabungAbsensiServer(
      { attendance: [korban], deletedAttendance: [] },
      { attendance: [], deletedAttendance: [penandaPenyerang] }, 'e1', kini)
    cek(`${nama} S1: tombstone id korban ber-employeeId penyerang ditolak, rekaman korban utuh`,
      s1.attendance.some(r => r.id === 'v1' && r.employeeId === 'e2')
      && !s1.deletedAttendance.some(e => e.id === 'v1'))
    const s1Admin = m.gabungAbsensiServer(
      { attendance: [korban], deletedAttendance: [] },
      { attendance: [], deletedAttendance: [penandaPenyerang] }, null, kini)
    cek(`${nama} S1: penanda pemilik tak cocok ditolak juga di push admin`,
      s1Admin.attendance.some(r => r.id === 'v1') && !s1Admin.deletedAttendance.some(e => e.id === 'v1'))
    const s1Racun = m.gabungAbsensiServer(
      { attendance: [korban], deletedAttendance: [penandaPenyerang] },
      { attendance: [], deletedAttendance: [] }, 'e1', kini)
    cek(`${nama} S1: penanda racun tersimpan dibuang, rekaman korban tidak terhapus`,
      s1Racun.attendance.some(r => r.id === 'v1') && !s1Racun.deletedAttendance.some(e => e.id === 'v1'))
    cek(`${nama} S1: absensiTerakhir mengabaikan penanda pemilik tak cocok, menghormati pemilik cocok`,
      m.absensiTerakhirServer([korban], [penandaPenyerang], kini).length === 1
      && m.absensiTerakhirServer([korban], [{ ...penandaPenyerang, employeeId: 'e2' }], kini).length === 0)
    const s1Retensi = m.gabungAbsensiServer(
      { attendance: [korban], deletedAttendance: [] },
      { attendance: [rec('v1', 'e1', '2026-12-20')], deletedAttendance: [] }, 'e1', kini)
    cek(`${nama} S1: rekaman kedaluwarsa sisipan ber-id korban tidak membangkitkan tombstone`,
      s1Retensi.attendance.some(r => r.id === 'v1' && r.employeeId === 'e2')
      && !s1Retensi.deletedAttendance.some(e => e.id === 'v1'))
    const s3 = m.gabungAbsensiServer(
      { attendance: [korban], deletedAttendance: [] },
      { attendance: [rec('v1', 'e1', '2027-03-11', { updatedAt: '2027-03-12T10:00:00.000Z' })], deletedAttendance: [] }, 'e1', kini)
    cek(`${nama} S3: rekaman push ber-id korban updatedAt baru tidak mengganti pemilik`,
      s3.attendance.length === 1 && s3.attendance[0].employeeId === 'e2' && s3.attendance[0].date === '2027-03-10')
    const s2 = m.gabungAbsensiServer(
      { attendance: [], deletedAttendance: [] },
      { attendance: [rec('saya-1', 'e1', '2027-03-10', {
          photoIn: 'data:foto-saya', pin: '123456', token: 'rahasia-token',
          faceDescriptor: [1, 2], credId: 'cred-x', sidikJariCreds: [{ id: 'y' }], note: 'Hadir pagi' })],
        deletedAttendance: [{ id: 'hapus-saya', employeeId: 'e1', at: '2027-03-15T03:00:00Z', bulan: '2027-03',
          photoIn: 'data:foto-penanda', pin: '999999', token: 'tok-penanda', faceDescriptor: [3] }] },
      'e1', kini)
    const s2Json = JSON.stringify(s2)
    cek(`${nama} S2: penanda + rekaman push dipangkas daftar putih, foto/PIN/token/deskriptor tidak tersimpan`,
      !s2Json.includes('data:') && !s2Json.includes('123456') && !s2Json.includes('999999')
      && !s2Json.includes('rahasia-token') && !s2Json.includes('tok-penanda')
      && !s2Json.includes('faceDescriptor') && !s2Json.includes('credId') && !s2Json.includes('sidikJariCreds')
      && sama(Object.keys(s2.deletedAttendance[0]).sort(), ['at', 'bulan', 'employeeId', 'id'])
      && s2.attendance[0].note === 'Hadir pagi')
    const dbRacun = {
      employees: [{ id: 'e1', name: 'Ani', role: 'Crew' }],
      attendance: [rec('jauh', 'e1', '2099-01-05', { photoIn: 'data:foto', pin: '111111', token: 'tok-jauh' })],
      deletedAttendance: [{ id: 'p-jauh', employeeId: 'e1', at: '2099-01-06T00:00:00Z', bulan: '2099-01',
        photoIn: 'data:foto-p', pin: '222222', faceDescriptor: [9] }],
      attendanceRekap: [], settings: {},
    }
    for (const [label, out] of [['pull admin', m.dbAbsensiCloudSaja(JSON.parse(JSON.stringify(dbRacun)))],
                                ['pull karyawan', m.dbUntukPegawai(JSON.parse(JSON.stringify(dbRacun)), 'e1')]]) {
      const j = JSON.stringify({ a: out.attendance, d: out.deletedAttendance })
      cek(`${nama} S2: ${label} tidak meneruskan foto/PIN/token/deskriptor sisipan`,
        out.attendance.length === 1 && out.deletedAttendance.length === 1
        && !j.includes('data:') && !j.includes('111111') && !j.includes('222222')
        && !j.includes('tok-jauh') && !j.includes('faceDescriptor'))
    }
  }
  // Klien: guard yang sama di merge lokal + bentuk cloud.
  cek('klien S1: penanda penyerang tidak menghapus riwayat lokal korban, penanda pemilik cocok menghapus',
    gabungAbsensi([korban], [], [penandaPenyerang], kini).length === 1
    && gabungAbsensi([korban], [], [{ ...penandaPenyerang, employeeId: 'e2' }], kini).length === 0
    && absensiTerakhirCloud([korban], [penandaPenyerang], kini).length === 1)
  cek('klien S3: salinan remote ber-id korban milik penyerang updatedAt baru ditolak',
    (() => {
      const o = gabungAbsensi([korban],
        [rec('v1', 'e1', '2027-03-11', { updatedAt: '2027-03-12T10:00:00.000Z' })], [], kini)
      return o.length === 1 && o[0].employeeId === 'e2' && o[0].date === '2027-03-10'
    })())
  const penandaKlien = gabungPenandaAbsensi([{ id: 'p1', employeeId: 'e1', at: '2027-03-15T03:00:00Z',
    bulan: '2027-03', photoIn: 'data:foto', pin: '123456', token: 'tok', faceDescriptor: [1] }], kini)
  cek('klien S2: gabungPenanda hanya daftar putih {id,employeeId,at,bulan}',
    sama(Object.keys(penandaKlien[0]).sort(), ['at', 'bulan', 'employeeId', 'id'])
    && !JSON.stringify(penandaKlien).includes('data:'))
  const cloudKlien = absensiTerakhirCloud([rec('saya-1', 'e1', '2027-03-10', {
    photoIn: 'data:foto', photoOut: 'data:foto2', pin: '123456', token: 'tok',
    faceDescriptor: [1], credId: 'x', sidikJariCreds: [{ id: 'y' }],
    note: 'Hadir', branchName: 'Pusat' })], [], kini)
  cek('klien S2: bentuk cloud tanpa foto/PIN/token/deskriptor, field kanonis tetap',
    cloudKlien.length === 1 && !JSON.stringify(cloudKlien).includes('data:')
    && !('pin' in cloudKlien[0]) && !('token' in cloudKlien[0])
    && !('faceDescriptor' in cloudKlien[0]) && !('credId' in cloudKlien[0])
    && !('sidikJariCreds' in cloudKlien[0])
    && cloudKlien[0].note === 'Hadir' && cloudKlien[0].branchName === 'Pusat')
  const lokalKlien = gabungAbsensi([rec('saya-1', 'e1', '2027-03-10', {
    photoIn: 'data:foto-lokal', pin: '123456', token: 'tok', faceDescriptor: [1] })], [], [], kini)
  cek('klien S2: riwayat lokal foto tetap, PIN/token/deskriptor sisipan dibuang',
    lokalKlien[0].photoIn === 'data:foto-lokal'
    && !('pin' in lokalKlien[0]) && !('token' in lokalKlien[0]) && !('faceDescriptor' in lokalKlien[0]))
  const csvS4 = csvDownloadAbsen([{ tanggal: '2027-03-03', karyawan: '\uFEFF=boom',
    keterangan: '\r@SUM(1)', latMasuk: -6.2 }])
  cek('S4: CSV awalan BOM/CR sebelum formula dinetralkan, lat negatif tetap angka',
    csvS4.includes("'\uFEFF=boom") && csvS4.includes("\"'\r@SUM(1)\"")
    && csvS4.includes('-6,2') && !csvS4.includes("'-6,2"))
  const panel = readFileSync(new URL('../src/components/AbsensiPanel.jsx', import.meta.url), 'utf8')
  cek('S5: cakupan unduh sendiri dari getPegawaiSession(db), bukan tk_session mentah',
    panel.includes('const idUnduhSendiri = getPegawaiSession(db)?.employeeId')
    && !panel.includes('const idUnduhSendiri = admin ? sessionEmpId'))
}

console.log(`\n${lulus} lulus, ${gagal} gagal`)
process.exit(gagal ? 1 : 0)
