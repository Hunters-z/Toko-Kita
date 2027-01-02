// Panel Absensi bersama — dipakai halaman admin (/absen) & karyawan (/karyawan/absen, riwayat).
// Data (koreksi paduka 2026-12-28): riwayat lengkap + foto hanya lokal
// di perangkat ini ('tk_attendance'); db.attendance yang ikut cloud
// hanya rekaman terakhir tiap karyawan TANPA foto. Tampilan menggabung
// keduanya (absensiTampil), jadi perangkat lain hanya melihat absensi
// terakhir dan tidak menerima foto. Rekaman: {id, employeeId, date, checkIn,
// checkOut, status, note, lateMinutes, photoIn, photoOut, latIn, lngIn, distIn, distOut,
// method:'wajah', faceDistance, faceMatch, faceDistanceOut, faceMatchOut, needsReview,
// checkoutFailedAt (jam percobaan check-out yang ditolak; check-in sah TIDAK diubah).
// Status 'verifikasi' = percobaan absen yang wajahnya tidak cocok/ditolak,
// selfie tersimpan untuk verifikasi manual admin (bukan absen sah).
// PERBAIKAN 2026-11-29 (2 BESAR): (1) antrean 'verifikasi' kini punya aksi admin
// Setujui/Tolak (putuskanVerifikasi); (2) check-out gagal TIDAK LAGI mengubah
// status rekaman masuk yang sah menjadi 'verifikasi' — percobaan gagal hanya
// dicatat di photoOut/faceMatchOut/needsReview/checkoutFailedAt, status tetap
// hadir/terlambat sehingga karyawan tetap bisa check-out ulang. Rekaman lama
// yang sudah terlanjur rusak (status 'verifikasi' + photoOut) tetap bisa
// ditutup/diselesaikan lewat jalur fallback di simpanAbsen 'out' dan
// putuskanVerifikasi — dibedakan dari gagal check-in lewat photoOut != null.
// Prop mode: 'admin' (lihat semua pegawai, bisa catat izin) | 'pegawai' (data sendiri saja).
import { useEffect, useMemo, useState } from 'react'
import { loadDB, saveDB, uid } from '../lib/store.js'
import { loadSchedules, shiftForEmployeeOn, overtimeHoursForRecord, loadOvertimeRules } from '../lib/hr.js'
import { ambilLokasi, jarakMeter, fmtJarak, linkMaps, kompresFoto } from '../lib/absen.js'
import { TARGET_FOTO_BYTES, buangFotoAbsensiLama, gabungPenandaAbsensi, bulanRekamanAbsensi, absensiTampil, absensiTerakhirCloud, bacaRiwayatAbsensiLokal, tulisRiwayatAbsensiLokal, hitungRekapBulanan, gabungRekapAbsensi, daftarBulanRetensi, namaBulanIndonesia, jadwalHapusAbsensiBerikutnya, bulanKedaluwarsaAbsensi, saringRetensiAbsensi, penandaRetensiAbsensi } from '../lib/absensiData.js'
import { unduhAbsenDatabase, unduhRiwayatAbsenPerangkat, simpanCsvArsip, modeDownloadArsip } from '../lib/downloadArsip.js'
import { verifikasiWajah } from '../lib/face.js'
import FaceCaptureDialog from './FaceCaptureDialog.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Label } from '@/components/ui/label.jsx'
import { Textarea } from '@/components/ui/textarea.jsx'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import { Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog.jsx'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs.jsx'
import { toast } from '@/components/ui/use-toast.jsx'
import { logAction } from '../lib/audit.js'
import { getAdminSession, getPegawaiSession } from '../lib/session.js'
import { employeeBranch } from '../lib/branches.js'
import {
  CalendarCheck, Plus, CheckCircle2, Clock, CalendarOff, LogIn, LogOut,
  MapPin, CircleAlert, Camera, ShieldCheck, Timer, UserCheck, Users, History, Fingerprint, Download,
} from 'lucide-react'

const DEFAULT_SHIFT = '08:00'
// Label singkat pilihan bulan download supaya tidak terpotong di HP.
const BULAN_SINGKAT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const labelBulanSingkat = b => `${BULAN_SINGKAT[Number(String(b).slice(5, 7)) - 1] || ''} ${String(b).slice(0, 4)}`
const lateMinutes = (dateISO, shiftStart) => {
  const [h, m] = (shiftStart || DEFAULT_SHIFT).split(':')?.map(Number)
  const d = new Date(dateISO)
  const limit = new Date(d); limit.setHours(h, m, 0, 0)
  return Math.max(0, Math.round((d - limit) / 60000))
}
const todayKey = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
}
const loadAtt = () => absensiTampil(loadDB())
const jamFmt = iso => new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
const durasi = (a) => {
  if (!a?.checkIn) return ''
  const t1 = new Date(a.checkIn).getTime()
  const t2 = a.checkOut ? new Date(a.checkOut).getTime() : Date.now()
  const mins = Math.max(0, Math.round((t2 - t1) / 60000))
  return `${Math.floor(mins/60)}j ${mins%60}m`
}
const StatusBadge = ({status, note}) => {
  if (status === 'hadir') return <Badge variant="success" className="gap-1"><Icon as={CheckCircle2} size="sm" strokeWidth={1.5}/> Hadir</Badge>
  if (status === 'terlambat') return <Badge className="gap-1 bg-gold-soft text-gold border-0"><Icon as={Clock} size="sm" strokeWidth={1.5}/> Terlambat{note ? ` ${note}` : ''}</Badge>
  if (status === 'verifikasi') return <Badge className="gap-1 bg-amber-soft text-amber-700 border-0"><Icon as={CircleAlert} size="sm" strokeWidth={1.5}/> Perlu verifikasi</Badge>
  return <Badge variant="outline" className="gap-1 text-muted-foreground"><Icon as={CalendarOff} size="sm" strokeWidth={1.5}/> Izin</Badge>
}
const RadiusBadge = ({ dist, radius }) => {
  if (dist == null) return <Badge variant="outline" className="text-muted-foreground text-[11px]">tanpa lokasi</Badge>
  return dist <= radius
    ? <Badge variant="success" className="text-[11px] gap-1"><Icon as={MapPin} size="sm" strokeWidth={1.5}/> dalam radius · {fmtJarak(dist)}</Badge>
    : <Badge className="bg-coral/15 text-coral border-0 text-[11px] gap-1"><Icon as={CircleAlert} size="sm" strokeWidth={1.5}/> luar radius · {fmtJarak(dist)}</Badge>
}

export default function Attendance({ mode = 'admin', session = null, onlyHistory = false }) {
  const [att, setAtt] = useState(loadAtt())
  const [selfie, setSelfie] = useState(null) // {mode:'in'|'out', emp}
  const [geoStatus, setGeoStatus] = useState('') // status lokasi saat halaman dibuka
  const [izinOpen, setIzinOpen] = useState(false)
  const [izin, setIzin] = useState({ employeeId: '', date: todayKey(), note: '' })
  // Download data absen: pilihan bulan hanya bulan dalam retensi 3 bulan.
  const bulanTersedia = daftarBulanRetensi()
  const [unduhDari, setUnduhDari] = useState(bulanTersedia[0])
  const [unduhSampai, setUnduhSampai] = useState(bulanTersedia[bulanTersedia.length - 1])
  const [unduhKaryawan, setUnduhKaryawan] = useState('semua')
  const [sibukUnduhAbsen, setSibukUnduhAbsen] = useState(false)
  const [gagalUnduhAbsen, setGagalUnduhAbsen] = useState(false)
  const db = loadDB()
  const schedules = useMemo(loadSchedules, [])
  const otRules = useMemo(loadOvertimeRules, [])
  // Jam mulai shift karyawan pada tanggal tertentu: shift yang ditetapkan di menu
  // Jadwal Kerja; bila karyawan tidak punya shift hari itu, pakai jam global.
  const shiftStartFor = (empId, dateStr) => {
    const shift = shiftForEmployeeOn(empId, dateStr, schedules)
    return shift ? shift.start : (db.settings?.shiftStart || DEFAULT_SHIFT)
  }
  // Jam lembur satu rekaman absensi (durasi kerja di atas jam normal shift/aturan).
  const lemburOf = a => {
    const shift = shiftForEmployeeOn(a.employeeId, a.date, schedules)
    return overtimeHoursForRecord(a, shift, otRules)
  }
  const shiftStart = db.settings?.shiftStart || DEFAULT_SHIFT
  const today = todayKey()
  const sessionEmpId = (()=>{try{return (session?.employeeId||JSON.parse(localStorage.getItem('tk_session')||'{}').employeeId)}catch{return null}})()
  const myBranch = employeeBranch(db, db.employees?.find(e=>e.id===sessionEmpId))
  const radius = myBranch?.radius ?? db.settings?.officeRadius ?? 100
  const office = myBranch?.lat != null ? { lat: myBranch.lat, lng: myBranch.lng } : (db.settings?.officeLat != null ? { lat: db.settings.officeLat, lng: db.settings.officeLng } : null)

  // Cek jarak saat halaman dibuka (info, validasi ulang saat absen).
  // PERBAIKAN 2026-11-29 (N9): dulu ini useMemo berisi side-effect
  // (ambilLokasi + setGeoStatus) — useMemo harus murni. Dipindah ke
  // useEffect, dan diletakkan SEBELUM early return di bawah supaya hook
  // tidak bersyarat (dulu hook-nya juga berada setelah return).
  useEffect(() => {
    if (!office) { setGeoStatus(''); return }
    setGeoStatus('Memeriksa lokasi…')
    ambilLokasi()
      .then(({ lat, lng }) => {
        const d = jarakMeter(lat, lng, office.lat, office.lng)
        setGeoStatus(d <= radius
          ? `Lokasi OK. ${fmtJarak(d)} dari cabang (radius ${fmtJarak(radius)})`
          : `Anda ${fmtJarak(d)} dari cabang. Absen akan ditolak (radius ${fmtJarak(radius)})`)
      })
      .catch(() => setGeoStatus('Lokasi belum terdeteksi. Pastikan GPS aktif.'))
  }, [office?.lat, office?.lng, radius])

  // Simpan: riwayat lengkap + foto ke penyimpanan lokal perangkat ini;
  // ke DB utama (yang didorong ke cloud) hanya rekaman terakhir tiap
  // karyawan tanpa foto. Rekaman berubah/baru dicap updatedAt, yang
  // hilang jadi penanda deletedAttendance supaya tidak hidup lagi
  // dari salinan cloud perangkat lain. Rekaman cloud yang tidak
  // berubah di sini tidak diserap ke riwayat lokal perangkat ini.
  const persist = next => {
    const sekarang = new Date().toISOString()
    const lamaById = new Map(att.map(a => [String(a.id), a]))
    const bersih = next.map(a => {
      const lama = lamaById.get(String(a.id))
      return (!lama || JSON.stringify(lama) !== JSON.stringify(a)) ? { ...a, updatedAt: sekarang } : a
    })
    buangFotoAbsensiLama(bersih)
    // Retensi 3 bulan: rekaman bulan kedaluwarsa tidak disimpan lagi
    // (mis. panel terbuka melewati pergantian bulan) dan ditandai
    // supaya salinan perangkat lain ikut terhapus, bukan bangkit lagi.
    const penandaRetensi = penandaRetensiAbsensi([...bersih, ...bacaRiwayatAbsensiLokal()])
    const bersihRetensi = saringRetensiAbsensi(bersih)
    const idBaru = new Set(bersihRetensi.map(a => String(a.id)))
    // Penanda hapus manual mencatat bulan rekaman: rekaman bertanggal
    // masa depan (izin terjadwal ditolak jauh sebelum bulannya)
    // penandanya harus hidup sampai bulan rekaman itu sendiri
    // kedaluwarsa, bukan dibuang mengikuti tanggal penolakan.
    const terhapus = [...att.filter(a => !idBaru.has(String(a.id)))
      .map(a => ({ id: a.id, employeeId: a.employeeId, at: sekarang, bulan: bulanRekamanAbsensi(a) })), ...penandaRetensi]
    const idTerhapus = new Set(terhapus.map(a => String(a.id)))
    const berubah = bersihRetensi.filter(a => {
      const lama = lamaById.get(String(a.id))
      return !lama || JSON.stringify(lama) !== JSON.stringify(a)
    })
    const riwayatLokal = saringRetensiAbsensi(bacaRiwayatAbsensiLokal())
      .filter(a => !idTerhapus.has(String(a.id)))
    const lokalById = new Map(riwayatLokal.map(a => [String(a.id), a]))
    for (const a of berubah) lokalById.set(String(a.id), a)
    tulisRiwayatAbsensiLokal([...lokalById.values()])
    const fresh = loadDB()
    const penanda = gabungPenandaAbsensi(fresh.deletedAttendance, terhapus)
    saveDB({
      ...fresh,
      attendance: absensiTerakhirCloud(bersihRetensi, penanda),
      deletedAttendance: penanda,
      // Rekap bulanan angka saja ikut cloud (tanpa foto/riwayat harian)
      // supaya slip gaji benar dari perangkat lain; dihitung dari
      // riwayat lokal perangkat asal ini.
      attendanceRekap: gabungRekapAbsensi(fresh.attendanceRekap, hitungRekapBulanan([...lokalById.values()], {
        schedules: fresh.tk_schedules || schedules,
        rules: fresh.tk_overtime_rules || otRules,
        penandaTerhapus: penanda,
      })),
    })
    setAtt(bersihRetensi)
  }
  // Foto yang disimpan thumbnail kecil saja dan hanya lokal
  // (verifikasi wajah sudah jalan di foto yang lebih besar sebelum
  // sampai sini); foto tidak pernah masuk cloud.
  const fotoSimpan = async photo => {
    if (!photo) return photo
    try { return await kompresFoto(photo, TARGET_FOTO_BYTES) } catch { return photo }
  }

  const admin = mode === 'admin'
  const me = !admin && (session || JSON.parse(localStorage.getItem('tk_session') || 'null')) ? db.employees.find(e => e.id === (session?.employeeId || JSON.parse(localStorage.getItem('tk_session') || '{}').employeeId)) : null
  // TK1-A3-F2: persetujuan antrean verifikasi hanya oleh sesi admin.
  // Manajer/pegawai yang membuka halaman ini lewat /admin/absen hanya
  // boleh melihat — tombol putusan disembunyikan untuk mereka dan
  // putuskanVerifikasi menolaknya (termasuk bila rekamannya sendiri).
  const canApprove = admin && !!getAdminSession(db)
  // Download data absen (2027-01-02): HANYA Admin utama (sesi admin)
  // boleh memilih semua/per karyawan. Manajer non-admin yang membuka
  // halaman admin, Crew, Gudang, Admin Gudang, Kasir, dan karyawan lain
  // hanya boleh mengunduh data miliknya sendiri. Bulan yang ditawarkan
  // hanya 3 bulan retensi; bulan terhapus tidak bisa diunduh. Download
  // tidak menghapus data; foto selfie tidak masuk file.
  const jadwalHapus = jadwalHapusAbsensiBerikutnya()
  // S5: cakupan "sendiri" dari sesi karyawan yang SAH
  // (getPegawaiSession: segar 12 jam, karyawan masih aktif, tidak
  // wajib ganti PIN) — bukan tk_session mentah. Sesi kedaluwarsa/
  // nonaktif di mode admin (Manajer) ditolak unduh di bawah.
  const idUnduhSendiri = getPegawaiSession(db)?.employeeId ?? null
  // Download absen dari DATABASE (2027-01-02): server menyusun CSV
  // rekaman terakhir + rekap bulanan angka dari database segar
  // (sinkron dulu; offline/token gagal = batal + coba lagi, tanpa
  // fallback cache lokal). Mode lokal murni berlabel "database
  // lokal perangkat ini". Riwayat harian perangkat asal terpisah
  // di tombol "riwayat perangkat ini (bukan database)".
  const unduhDataAbsen = async () => {
    if (unduhDari > unduhSampai) {
      toast({ title: 'Rentang bulan terbalik', description: 'Bulan dari harus sebelum atau sama dengan bulan sampai.', variant: 'destructive' })
      return
    }
    if (!canApprove && idUnduhSendiri == null) {
      toast({ title: 'Sesi karyawan tidak ditemukan, jadi data sendiri tidak bisa diunduh. Masuk lagi lewat portal.' })
      return
    }
    setSibukUnduhAbsen(true)
    setGagalUnduhAbsen(false)
    try {
      const empSendiri = (db.employees || []).find(e => String(e.id) === String(idUnduhSendiri))
      const berkas = await unduhAbsenDatabase({
        bulanDari: unduhDari, bulanSampai: unduhSampai,
        peran: canApprove ? 'admin' : 'karyawan',
        employeeId: idUnduhSendiri,
        branchId: empSendiri?.branchId || null,
        filterEmployeeId: canApprove && unduhKaryawan !== 'semua' ? unduhKaryawan : null,
      })
      for (const b of berkas) simpanCsvArsip(b.namaFile, b.csv)
      const totalBaris = berkas.reduce((n, b) => n + (b.jumlahBaris || 0), 0)
      logAction({
        action: 'download-absen', entity: 'absensi', entityId: null,
        detail: `Download data absen CSV ${unduhDari} s.d. ${unduhSampai} · cakupan ${canApprove ? (unduhKaryawan === 'semua' ? 'semua karyawan' : 'per karyawan') : 'data sendiri'} · ${totalBaris} baris · sumber ${berkas[0]?.labelSumber || ''}`,
        before: null, after: null,
      })
      toast({
        title: `Data absen terunduh dari ${berkas[0]?.labelSumber || 'database'} (2 file CSV: rekaman terakhir + rekap bulanan, ${totalBaris} baris). Download tidak menghapus data.`,
      })
    } catch (e) {
      setGagalUnduhAbsen(true)
      toast({
        title: 'Download absen gagal — tidak ada file dari cache lokal',
        description: e?.message || 'Coba lagi.',
        variant: 'destructive',
      })
    } finally {
      setSibukUnduhAbsen(false)
    }
  }
  // Riwayat harian lengkap hanya ada di perangkat asal: jalur lokal
  // terpisah, berlabel bukan database, tidak ikut download database.
  const unduhRiwayatPerangkat = () => {
    if (unduhDari > unduhSampai) {
      toast({ title: 'Rentang bulan terbalik', description: 'Bulan dari harus sebelum atau sama dengan bulan sampai.', variant: 'destructive' })
      return
    }
    const cakupanId = canApprove
      ? (unduhKaryawan === 'semua' ? null : unduhKaryawan)
      : idUnduhSendiri
    if (!canApprove && cakupanId == null) {
      toast({ title: 'Sesi karyawan tidak ditemukan, jadi data sendiri tidak bisa diunduh. Masuk lagi lewat portal.' })
      return
    }
    const hasil = unduhRiwayatAbsenPerangkat({
      records: att,
      employees: [...(db.employees || []), ...(db.deletedEmployees || [])],
      branches: db.branches || [],
      bulanDari: unduhDari, bulanSampai: unduhSampai,
      employeeId: cakupanId, schedules, rules: otRules,
    })
    if (!hasil.jumlahBaris) {
      toast({ title: `Tidak ada riwayat absen ${namaBulanIndonesia(unduhDari)}${unduhDari !== unduhSampai ? ` s.d. ${namaBulanIndonesia(unduhSampai)}` : ''} di perangkat ini.` })
      return
    }
    logAction({
      action: 'download-absen-riwayat-perangkat', entity: 'absensi', entityId: null,
      detail: `Download riwayat absen perangkat ini (bukan database) ${unduhDari} s.d. ${unduhSampai} · ${hasil.jumlahBaris} baris`,
      before: null, after: null,
    })
    toast({ title: `Riwayat perangkat ini (bukan database) terunduh: ${hasil.jumlahBaris} baris CSV tanpa foto. Download tidak menghapus data.` })
  }

  // ROLE GATE: hanya admin atau karyawan valid yang boleh lanjut
  if (!admin && !me) {
    return (
      <div className="p-4 md:p-7 max-w-md mx-auto text-center">
        <div className="card p-8">
          <Icon as={CircleAlert} size="xl" className="text-coral mx-auto mb-3"/>
          <h1 className="font-disp text-lg font-semibold mb-2">Sesi tidak valid</h1>
          <p className="text-[13px] text-muted-foreground mb-4">Data karyawan untuk sesi ini sudah tidak ada. Silakan keluar lalu masuk kembali di halaman login.</p>
          <a href="/portal" className="text-hero underline text-[13px] font-semibold">Ke portal login</a>
        </div>
      </div>
    )
  }

  // Validasi lokasi; kembalikan {lat,lng,dist} atau lempar Error dengan pesan jelas.
  const cekLokasi = async (emp) => {
    const br = employeeBranch(db, emp)
    const off = br?.lat != null ? { lat: br.lat, lng: br.lng } : office
    const rad = br?.radius ?? radius
    if (!off) return { lat: null, lng: null, dist: null, branchId: br?.id||null, branchName: br?.name||'' }
    const { lat, lng } = await ambilLokasi()
    const dist = jarakMeter(lat, lng, off.lat, off.lng)
    if (dist > rad) throw new Error(`Di luar radius ${br?.name||'cabang'} — ${fmtJarak(dist)} dari cabang, absen ditolak. Radius maksimal ${fmtJarak(rad)}.`)
    return { lat, lng, dist, branchId: br?.id||null, branchName: br?.name||'' }
  }

  // Simpan absen yang SUDAH lolos verifikasi wajah (foto dicek di dialog
  // sebelum sampai ke sini) + lokasi dalam radius. Bentuk rekaman lama
  // dipertahankan; ditambah method:'wajah', faceDistance, faceMatch.
  const simpanAbsen = async (jenis, emp, photo, faceDistance, method = 'wajah') => {
    photo = await fotoSimpan(photo)
    try {
      const loc = await cekLokasi(emp)
      const nowISO = new Date().toISOString()
      if (jenis === 'in') {
        // Rekaman 'verifikasi' (percobaan gagal) bukan absen sah — boleh
        // diganti oleh percobaan berikutnya yang lolos.
        const sudahAbsen = att.some(a => a.employeeId === emp.id && a.date === today && a.status !== 'verifikasi')
        if (sudahAbsen) { toast({ title: 'Anda sudah absen masuk hari ini.' }); return }
        const late = lateMinutes(nowISO, shiftStartFor(emp.id, today))
        const rec = {
          id: uid('att_'), employeeId: emp.id, date: today,
          checkIn: nowISO, checkOut: null,
          status: late > 0 ? 'terlambat' : 'hadir',
          note: '', lateMinutes: late,
          photoIn: photo, latIn: loc.lat, lngIn: loc.lng, distIn: loc.dist, branchId: loc.branchId, branchName: loc.branchName,
          method, faceDistance: faceDistance ?? null, faceMatch: method === 'wajah' ? true : null,
        }
        persist([...att.filter(a => !(a.employeeId === emp.id && a.date === today && a.status === 'verifikasi')), rec])
        logAction({
          action: 'absen', entity: 'absensi', entityId: rec.id,
          detail: `Absen masuk ${emp.name} ${jamFmt(nowISO)}${late > 0 ? ` · terlambat ${late} menit` : ''}`,
          before: null,
          after: { pegawai: emp.name, tanggal: today, status: rec.status, checkIn: nowISO, lateMinutes: late, jarakMeter: loc.dist },
        })
        toast({ title: `Absen masuk tercatat ${jamFmt(nowISO)}${late > 0 ? `. Terlambat ${late} menit` : ''}` })
      } else {
        // Cari rekaman masuk yang bisa ditutup: rekaman sah dulu (termasuk
        // yang percobaan check-out-nya pernah gagal — statusnya tetap sah
        // sejak perbaikan 2026-11-29). Fallback: rekaman LAMA yang sudah
        // terlanjur rusak jadi 'verifikasi' oleh check-out gagal sebelum
        // perbaikan — dikenali dari photoOut + faceMatchOut===false; saat
        // ditutup, status sahnya dipulihkan dari jam masuk (bukan 'verifikasi').
        // Rekaman 'verifikasi' murni gagal check-in (tanpa photoOut) TIDAK
        // boleh ditutup — itu bukan absen masuk yang sah.
        const rec = att.find(a => a.employeeId === emp.id && a.date === today && a.status !== 'verifikasi')
          || att.find(a => a.employeeId === emp.id && a.date === today && a.status === 'verifikasi' && a.photoOut && a.faceMatchOut === false && !a.checkOut)
        if (!rec || rec.checkOut) { toast({ title: 'Belum ada absen masuk yang bisa ditutup.' }); return }
        const statusPulih = rec.status === 'verifikasi'
          ? (lateMinutes(rec.checkIn, shiftStartFor(rec.employeeId, today)) > 0 ? 'terlambat' : 'hadir')
          : rec.status
        persist(att?.map(a => a.id === rec.id ? {
          ...a, status: statusPulih, checkOut: nowISO,
          photoOut: photo, latOut: loc.lat, lngOut: loc.lng, distOut: loc.dist,
          faceDistanceOut: faceDistance ?? null, faceMatchOut: method === 'wajah' ? true : null, methodOut: method,
          needsReview: false, checkoutFailedAt: null, note: '',
        } : a))
        logAction({
          action: 'absen', entity: 'absensi', entityId: rec.id,
          detail: `Absen pulang ${emp.name} ${jamFmt(nowISO)} · total kerja ${durasi({ ...rec, checkOut: nowISO })}`,
          before: { pegawai: emp.name, tanggal: today, status: rec.status, checkIn: rec.checkIn, checkOut: null },
          after: { pegawai: emp.name, tanggal: today, status: statusPulih, checkIn: rec.checkIn, checkOut: nowISO },
        })
        toast({ title: `Absen pulang tercatat ${jamFmt(nowISO)} · total kerja ${durasi({ ...rec, checkOut: nowISO })}` })
      }
    } catch (err) {
      toast({ title: err.message })
    }
  }

  // Percobaan absen yang wajahnya TIDAK cocok / tidak terdeteksi: absen
  // DITOLAK (tidak ada check-in sah), tapi selfie + jarak wajah disimpan
  // sebagai rekaman status 'verifikasi' supaya admin memeriksanya manual.
  // GAGAL CHECK-OUT (diperbaiki 2026-11-29, N8 — rantai buntu): percobaan
  // check-out gagal TIDAK BOLEH merusak rekaman masuk yang sah. Dulu kode di
  // sini mengubah status rekaman sah menjadi 'verifikasi', lalu simpanAbsen
  // 'out' hanya mencari status !== 'verifikasi' → tidak ketemu → karyawan
  // tidak bisa check-out hari itu, dan retry check-in malah membuat rekaman
  // baru sehingga jam masuk asli hilang. Sekarang: status, checkIn, dan
  // lateMinutes rekaman sah DIBIARKAN utuh; yang dicatat hanya percobaan
  // gagalnya (photoOut, faceDistanceOut, faceMatchOut:false, needsReview,
  // checkoutFailedAt) — karyawan tetap bisa check-out ulang, dan antrean
  // verifikasi menampilkan percobaan ini untuk diputuskan admin. Dipilih
  // cara ini (bukan membuat 'out' menutup rekaman 'verifikasi') karena tidak
  // ada data sah yang pernah berubah status, jadi tidak ada keadaan antara
  // yang bisa salah tafsir; fallback penutup rekaman 'verifikasi' lama
  // (photoOut) di simpanAbsen 'out' hanya untuk data yang sudah terlanjur
  // rusak sebelum perbaikan ini.
  const simpanGagalAbsen = async (jenis, emp, photo, hasil) => {
    photo = await fotoSimpan(photo)
    const nowISO = new Date().toISOString()
    const pesan = hasil?.pesan || 'Wajah tidak cocok.'
    if (jenis === 'out') {
      const rec = att.find(a => a.employeeId === emp.id && a.date === today && a.status !== 'verifikasi')
        || att.find(a => a.employeeId === emp.id && a.date === today && a.status === 'verifikasi' && a.photoOut && a.faceMatchOut === false && !a.checkOut)
      if (!rec) { toast({ title: 'Belum ada absen masuk yang bisa ditutup.' }); return }
      if (rec.checkOut) { toast({ title: 'Sudah check-out hari ini.' }); return }
      persist(att?.map(a => a.id === rec.id ? {
        ...a,
        note: 'Check-out ditolak: ' + pesan + ' — check-in tetap sah, silakan coba check-out lagi.',
        photoOut: photo, faceDistanceOut: hasil?.distance ?? null, faceMatchOut: false,
        needsReview: true, checkoutFailedAt: nowISO,
      } : a))
      logAction({
        action: 'absen-ditolak', entity: 'absensi', entityId: rec.id,
        detail: `Percobaan absen pulang ${emp.name} ditolak (wajah tidak cocok) — check-in ${jamFmt(rec.checkIn)} tetap sah (status ${rec.status}), menunggu verifikasi manual; karyawan bisa check-out ulang`,
        before: { pegawai: emp.name, tanggal: today, status: rec.status, checkIn: rec.checkIn, checkOut: null },
        after: { pegawai: emp.name, tanggal: today, status: rec.status, jenis: 'out', checkIn: rec.checkIn, checkoutFailedAt: nowISO, jarakWajah: hasil?.distance ?? null },
      })
      toast({ title: 'Absen pulang ditolak. Check-in tetap tercatat — silakan coba check-out lagi, atau tunggu verifikasi admin.' })
      return
    }
    const rec = {
      id: uid('att_'), employeeId: emp.id, date: today,
      checkIn: nowISO, checkOut: null,
      status: 'verifikasi',
      note: pesan,
      lateMinutes: 0,
      photoIn: photo, latIn: null, lngIn: null, distIn: null,
      method: 'wajah', faceDistance: hasil?.distance ?? null, faceMatch: false, needsReview: true,
    }
    persist([...att.filter(a => !(a.employeeId === emp.id && a.date === today && a.status === 'verifikasi')), rec])
    logAction({
      action: 'absen-ditolak', entity: 'absensi', entityId: rec.id,
      detail: `Percobaan absen masuk ${emp.name} ditolak (wajah tidak cocok) — selfie disimpan untuk verifikasi manual`,
      before: null,
      after: { pegawai: emp.name, tanggal: today, status: 'verifikasi', jenis, jarakWajah: hasil?.distance ?? null },
    })
    toast({ title: 'Absen ditolak. Selfie disimpan — admin akan memverifikasinya secara manual.' })
  }

  // ---- Keputusan admin atas antrean 'verifikasi' (perbaikan 2026-11-29) ----
  // HANYA sesi admin yang boleh memutuskan (TK1-A3-F2, 2026-12-03):
  // manajer/pegawai yang membuka halaman ini lewat /admin/absen tidak
  // boleh menyetujui — apalagi rekamannya sendiri. Penjagaannya ada di
  // putuskanVerifikasi di bawah + tombol disembunyikan bila bukan admin.
  // Dua jenis antrean, dibedakan lewat photoOut:
  //  * gagal CHECK-IN: status 'verifikasi', tanpa photoOut. Setujui → rekaman
  //    jadi sah (hadir, atau terlambat bila jam masuknya lewat shift — aturan
  //    yang sama dengan check-in lolos wajah). Tolak → rekaman DIHAPUS supaya
  //    karyawan bisa absen masuk ulang hari itu.
  //  * gagal CHECK-OUT: ada photoOut + faceMatchOut===false, checkOut masih
  //    null (statusnya sah, atau 'verifikasi' pada data lama yang terlanjur
  //    rusak). Setujui → percobaan check-out itu DITERIMA: checkOut diisi jam
  //    percobaan (checkoutFailedAt; data lama tanpa itu memakai jam putusan),
  //    status sah dipulihkan. Tolak → hanya percobaan gagalnya yang dibuang
  //    (photoOut dkk. dibersihkan); check-in sah tetap utuh dan karyawan bisa
  //    check-out ulang dengan wajah benar.
  const statusSahUntuk = rec => lateMinutes(rec.checkIn, shiftStartFor(rec.employeeId, rec.date)) > 0 ? 'terlambat' : 'hadir'
  // Foto hanya ada di perangkat karyawan; di perangkat admin lain
  // rekaman terakhir dari cloud tidak berfoto, jadi gagal check-out
  // dikenali dari checkoutFailedAt/faceMatchOut, bukan photoOut.
  const isCheckoutGagal = a => !!a && (!!a.photoOut || !!a.checkoutFailedAt) && a.faceMatchOut === false && !a.checkOut
  const putuskanVerifikasi = (rec, keputusan) => {
    if (!admin) return
    if (!rec || (rec.status !== 'verifikasi' && !rec.needsReview)) return
    // TK1-A3-F2: penyetuju tidak boleh menyetujui rekaman absensinya
    // sendiri, dan persetujuan hanya oleh admin — bukan manajer/pegawai.
    // Bila sesi admin aktif, penyetujunya adalah admin (bukan karyawan yang
    // sesinya mungkin masih tersimpan di browser yang sama), jadi cek diri
    // sendiri hanya berlaku bila tidak ada sesi admin.
    if (!getAdminSession(db)) {
      const approver = getPegawaiSession(db)
      if (approver?.employeeId === rec.employeeId) {
        toast({ title: 'Anda tidak dapat menyetujui verifikasi absensi Anda sendiri. Minta admin yang memutuskan.' })
        return
      }
      toast({ title: 'Hanya admin yang boleh memutuskan verifikasi absensi.' })
      return
    }
    const nama = empName(rec.employeeId)
    if (keputusan === 'setujui') {
      if (isCheckoutGagal(rec)) {
        const keluar = rec.checkoutFailedAt || new Date().toISOString()
        const statusPulih = rec.status === 'verifikasi' ? statusSahUntuk(rec) : rec.status
        persist(att.map(a => a.id === rec.id ? {
          ...a, status: statusPulih, checkOut: keluar,
          faceMatchOut: true, needsReview: false, checkoutFailedAt: null,
          note: 'Check-out disetujui admin (verifikasi manual).',
        } : a))
        logAction({
          action: 'absen', entity: 'absensi', entityId: rec.id,
          detail: `Check-out ${nama} disetujui admin (verifikasi manual) — pulang ${jamFmt(keluar)}, masuk ${jamFmt(rec.checkIn)} tetap`,
          before: { pegawai: nama, tanggal: rec.date, status: rec.status, checkIn: rec.checkIn, checkOut: null },
          after: { pegawai: nama, tanggal: rec.date, status: statusPulih, checkIn: rec.checkIn, checkOut: keluar },
        })
        toast({ title: `Check-out ${nama} disetujui — pulang ${jamFmt(keluar)}.` })
      } else {
        const statusBaru = statusSahUntuk(rec)
        persist(att.map(a => a.id === rec.id ? {
          ...a, status: statusBaru, faceMatch: true, needsReview: false,
          note: 'Disetujui admin (verifikasi manual).',
        } : a))
        logAction({
          action: 'absen', entity: 'absensi', entityId: rec.id,
          detail: `Absen masuk ${nama} disetujui admin (verifikasi manual) — masuk ${jamFmt(rec.checkIn)}, status ${statusBaru}`,
          before: { pegawai: nama, tanggal: rec.date, status: 'verifikasi', checkIn: rec.checkIn },
          after: { pegawai: nama, tanggal: rec.date, status: statusBaru, checkIn: rec.checkIn },
        })
        toast({ title: `Absen masuk ${nama} disetujui — tercatat ${statusBaru}.` })
      }
      return
    }
    // Tolak
    if (isCheckoutGagal(rec)) {
      const statusPulih = rec.status === 'verifikasi' ? statusSahUntuk(rec) : rec.status
      persist(att.map(a => a.id === rec.id ? {
        ...a, status: statusPulih, photoOut: null, faceDistanceOut: null, faceMatchOut: null,
        needsReview: false, checkoutFailedAt: null, note: '',
      } : a))
      logAction({
        action: 'absen-ditolak', entity: 'absensi', entityId: rec.id,
        detail: `Percobaan check-out ${nama} ditolak admin — percobaan dibuang, check-in ${jamFmt(rec.checkIn)} tetap sah, karyawan bisa check-out ulang`,
        before: { pegawai: nama, tanggal: rec.date, status: rec.status, checkIn: rec.checkIn, checkOut: null },
        after: { pegawai: nama, tanggal: rec.date, status: statusPulih, checkIn: rec.checkIn, checkOut: null },
      })
      toast({ title: `Percobaan check-out ${nama} ditolak — check-in tetap sah, karyawan bisa check-out ulang.` })
    } else {
      persist(att.filter(a => a.id !== rec.id))
      logAction({
        action: 'absen-ditolak', entity: 'absensi', entityId: rec.id,
        detail: `Percobaan absen masuk ${nama} ditolak admin dan dihapus — karyawan bisa absen masuk ulang hari itu`,
        before: { pegawai: nama, tanggal: rec.date, status: 'verifikasi', checkIn: rec.checkIn },
        after: null,
      })
      toast({ title: `Percobaan absen ${nama} ditolak dan dihapus — karyawan bisa absen ulang.` })
    }
  }

  const mintaAbsen = (mode, emp) => {
    if (!office) {
      toast({ title: 'Lokasi toko belum diatur. Minta admin atur di Pengaturan → Lokasi absensi sebelum absen.' })
      return
    }
    if (!emp.faceDescriptor?.length) {
      toast({ title: `Wajah ${emp.name} belum didaftarkan. Minta admin mendaftarkan wajah di menu Karyawan sebelum absen.` })
      return
    }
    setSelfie({ mode, emp })
  }

  const catatIzin = () => {
    if (!izin.employeeId) return
    if (bulanKedaluwarsaAbsensi(String(izin.date || '').slice(0, 7))) {
      toast({ title: 'Tanggal itu sudah di luar retensi absensi 3 bulan, jadi tidak bisa dicatat lagi.' })
      return
    }
    const rec = {
      id: uid('att_'), employeeId: izin.employeeId, date: izin.date,
      checkIn: null, checkOut: null, status: 'izin', note: izin.note, lateMinutes: 0,
    }
    persist([...att, rec])
    const namaIzin = db.employees.find(e => e.id === izin.employeeId)?.name || izin.employeeId
    logAction({
      action: 'izin', entity: 'absensi', entityId: rec.id,
      detail: `Izin dicatat untuk ${namaIzin} pada ${izin.date}${izin.note ? ` · ${izin.note}` : ''}`,
      before: null,
      after: { pegawai: namaIzin, tanggal: izin.date, status: 'izin', keterangan: izin.note || '—' },
    })
    setIzinOpen(false); setIzin({ employeeId: '', date: todayKey(), note: '' })
    toast({ title: 'Izin dicatat' })
  }

  const empName = id => db.employees.find(e => e.id === id)?.name || db.deletedEmployees?.find(e => String(e.id) === String(id))?.name || '?'
  // TAMPILAN: admin lihat semua; karyawan hanya data dirinya
  const history = [...att]
    // BUG LAMA (2026-11-29): filter dulu memakai session?.employeeId, tapi
    // route /karyawan/* tidak pernah meneruskan prop session — riwayat
    // karyawan selalu kosong. Pakai me?.id (sudah punya fallback ke
    // tk_session di localStorage, sama seperti yang dipakai strip hari ini).
    .filter(a => admin || a.employeeId === me?.id)
    .sort((a, b) => (b.checkIn || b.date) < (a.checkIn || a.date) ? 1 : -1).reverse()
  // Riwayat dikelompokkan per tanggal (terbaru dulu) supaya enak dibaca.
  const historyByDate = []
  history.forEach(a => {
    const g = historyByDate.find(x => x.date === a.date)
    if (g) g.items.push(a); else historyByDate.push({ date: a.date, items: [a] })
  })
  const recordsToday = useMemo(() => {
    const list = admin ? db.employees.filter(e => e.active !== false) : (me ? [me] : [])
    return list?.map(e => ({ emp: e, rec: att.find(a => a.employeeId === e.id && a.date === today) }))
  }, [att, db, today, admin, me])

  // ---- Turunan TAMPILAN saja (dihitung dari data yang sudah ada) ----
  const now = new Date()
  const jamBesar = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
  const tanggalPanjang = now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const jamSekarang = now.getHours()
  const attToday = att.filter(a => a.date === today)
  const statHadir = attToday.filter(a => a.status === 'hadir').length
  const statTerlambat = attToday.filter(a => a.status === 'terlambat').length
  const antreVerifikasi = attToday.filter(a => a.status === 'verifikasi' || (a.needsReview && a.faceMatchOut === false && !a.checkOut))
  const statVerifikasi = antreVerifikasi.length
  const statBelum = admin ? db.employees.filter(e => e.active !== false && !attToday.some(a => a.employeeId === e.id && a.status !== 'verifikasi')).length : 0
  const recSaya = !admin ? recordsToday?.[0]?.rec : null
  const tanggalLabel = iso => { try { return new Date(iso + 'T00:00:00').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' }) } catch { return iso } }
  const inisial = nama => (nama || '?').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase()

  return (
    <div className="p-4 md:p-7 max-w-6xl mx-auto">
      {/* ---- Header ---- */}
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-hero text-white grid place-items-center shadow-pop shrink-0">
            <Icon as={CalendarCheck} size="lg" />
          </div>
          <div>
            <h1 className="font-disp text-lg md:text-xl font-semibold leading-tight">{admin ? 'Absensi Karyawan' : 'Absensi Saya'}</h1>
            <p className="text-[12px] text-muted-foreground">{admin ? 'Kehadiran hari ini, antrean verifikasi & riwayat lengkap' : 'Absen masuk/pulang hanya dengan verifikasi wajah + GPS di dalam radius toko'}</p>
          </div>
          {!admin && me && <span className="pill bg-hero-soft text-hero">{me.name}</span>}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {geoStatus && <span className={'inline-flex items-center gap-1.5 text-[11px] font-semibold pill ' + (geoStatus.startsWith('Lokasi OK') ? 'bg-mint-soft text-emerald-700' : 'bg-amber-soft text-amber-700')}><Icon as={MapPin} size="sm" strokeWidth={1.5} />{geoStatus}</span>}
          {admin && (
            <Dialog open={izinOpen} onOpenChange={setIzinOpen}>
              <DialogTrigger asChild>
                <Button size="sm" variant="outline" className="gap-2 rounded-lg"><Icon as={Plus} size="sm" strokeWidth={1.5}/> Catat Izin</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Catat Izin</DialogTitle>
                  <DialogDescription>Rekam hari izin karyawan (status tidak hadir).</DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label>Karyawan</Label>
                    <Select value={izin.employeeId} onValueChange={v => setIzin({ ...izin, employeeId: v })}>
                      <SelectTrigger><SelectValue placeholder="Pilih karyawan" /></SelectTrigger>
                      <SelectContent>
                        {db.employees?.filter(e => e.active !== false).map(e => <SelectItem key={e.id} value={e.id}>{e.name} ({e.role})</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Tanggal</Label>
                    <Input type="date" value={izin.date} onChange={e => setIzin({ ...izin, date: e.target.value })} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Keterangan</Label>
                    <Textarea placeholder="Alasan izin…" value={izin.note} onChange={e => setIzin({ ...izin, note: e.target.value })} />
                  </div>
                </div>
                <DialogFooter>
                  <Button onClick={catatIzin} disabled={!izin.employeeId}>Simpan</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
        </div>
      </div>

      {/* ---- Kartu statistik hari ini (admin) ---- */}
      {admin && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
          <div className="card p-4 flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-mint-soft text-emerald-600 grid place-items-center shrink-0"><Icon as={CheckCircle2} size="lg" /></div>
            <div className="min-w-0"><div className="font-disp text-2xl font-semibold leading-none">{statHadir}</div><div className="text-[12px] text-muted-foreground mt-1">Hadir hari ini</div></div>
          </div>
          <div className="card p-4 flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-gold-soft text-gold grid place-items-center shrink-0"><Icon as={Clock} size="lg" /></div>
            <div className="min-w-0"><div className="font-disp text-2xl font-semibold leading-none">{statTerlambat}</div><div className="text-[12px] text-muted-foreground mt-1">Terlambat</div></div>
          </div>
          <div className="card p-4 flex items-center gap-3 border-2 border-amber-300">
            <div className="w-11 h-11 rounded-xl bg-amber-soft text-amber-700 grid place-items-center shrink-0"><Icon as={CircleAlert} size="lg" /></div>
            <div className="min-w-0"><div className="font-disp text-2xl font-semibold leading-none">{statVerifikasi}</div><div className="text-[12px] text-muted-foreground mt-1">Perlu verifikasi</div></div>
          </div>
          <div className="card p-4 flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-hero-soft text-hero grid place-items-center shrink-0"><Icon as={Users} size="lg" /></div>
            <div className="min-w-0"><div className="font-disp text-2xl font-semibold leading-none">{statBelum}</div><div className="text-[12px] text-muted-foreground mt-1">Belum absen</div></div>
          </div>
        </div>
      )}

      {/* ---- Antrean "Perlu Verifikasi" (admin, menonjol) ---- */}
      {admin && antreVerifikasi.length > 0 && (
        <div className="rounded-xl border-2 border-amber-300 bg-amber-50/60 dark:bg-amber-950/30 p-4 md:p-5 mb-5">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500 text-white grid place-items-center shrink-0"><Icon as={ShieldCheck} size="md" /></div>
            <h2 className="font-disp font-semibold text-[14px]">Perlu Verifikasi</h2>
            <Badge className="bg-amber-500 text-white border-0">{antreVerifikasi.length} menunggu</Badge>
            <span className="text-[12px] text-muted-foreground ml-auto">Wajah tidak cocok — foto selfie hanya tersimpan di perangkat karyawan, tidak ikut ke perangkat ini.</span>
          </div>
          <div className="space-y-2">
            {antreVerifikasi.map(a => {
              const gagalCheckout = isCheckoutGagal(a)
              const foto = gagalCheckout ? (a.photoOut || a.photoIn) : a.photoIn
              return (
              <div key={a.id} className="bg-white dark:bg-slate-900 rounded-xl border border-amber-200 dark:border-amber-900 p-3 flex items-center gap-3 flex-wrap">
                {foto
                  ? <img src={foto} alt={`Selfie ${empName(a.employeeId)}`} className="w-12 h-12 rounded-xl object-cover border border-line shrink-0" />
                  : <div className="w-12 h-12 rounded-xl bg-amber-soft text-amber-700 grid place-items-center font-semibold text-xs shrink-0">{inisial(empName(a.employeeId))}</div>}
                <div className="min-w-0 flex-1">
                  <b className="text-[13px] block truncate">{empName(a.employeeId)}{gagalCheckout ? ' · check-out ditolak' : ''}</b>
                  <div className="text-[12px] text-muted-foreground truncate">{gagalCheckout ? `Masuk ${a.checkIn ? jamFmt(a.checkIn) : '—'} · percobaan pulang ${a.checkoutFailedAt ? jamFmt(a.checkoutFailedAt) : ''}` : `${a.checkIn ? jamFmt(a.checkIn) : a.date}`}{a.note ? ` · ${a.note}` : ''}</div>
                </div>
                {gagalCheckout
                  ? <Badge className="gap-1 bg-amber-soft text-amber-700 border-0"><Icon as={CircleAlert} size="sm" strokeWidth={1.5}/> Check-out perlu verifikasi</Badge>
                  : <StatusBadge status="verifikasi" />}
                {canApprove ? (
                  <div className="flex gap-2 shrink-0">
                    <Button size="sm" className="gap-1.5 rounded-lg" onClick={() => putuskanVerifikasi(a, 'setujui')}><Icon as={CheckCircle2} size="sm" strokeWidth={1.5}/> {gagalCheckout ? 'Setujui check-out' : 'Setujui'}</Button>
                    <Button size="sm" variant="outline" className="gap-1.5 rounded-lg" onClick={() => putuskanVerifikasi(a, 'tolak')}><Icon as={CalendarOff} size="sm" strokeWidth={1.5}/> Tolak</Button>
                  </div>
                ) : (
                  <span className="text-[11px] text-muted-foreground shrink-0">Hanya admin yang dapat memutuskan.</span>
                )}
              </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ---- Strip status hari ini (karyawan): jam besar + tanggal + status ---- */}
      {!admin && !onlyHistory && me && (
        <div className="card p-5 md:p-6 mb-5">
          <div className="flex flex-col md:flex-row md:items-center gap-5">
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-semibold text-muted-foreground">Hari ini</p>
              <div className="flex items-end flex-wrap gap-x-3 gap-y-1 mt-1.5">
                <span className="font-disp text-5xl md:text-6xl font-semibold tracking-tight leading-none tabular-nums">{jamBesar}</span>
                <span className="text-[13px] text-muted-foreground pb-1.5">{(me.name || 'Karyawan').split(' ')[0]} · {tanggalPanjang}</span>
              </div>
              <div className="flex flex-wrap gap-2 mt-4">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-[11px] font-semibold text-muted-foreground"><Icon as={Clock} size="sm" strokeWidth={1.5} /> Shift mulai {shiftStartFor(me.id, today)}</span>
                <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-[11px] font-semibold text-muted-foreground"><Icon as={MapPin} size="sm" strokeWidth={1.5} /> Radius {fmtJarak(radius)}</span>
                <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-[11px] font-semibold text-muted-foreground"><Icon as={ShieldCheck} size="sm" strokeWidth={1.5} /> Verifikasi wajah · jarak &lt; 0,45</span>
              </div>
            </div>
            <div className="shrink-0 md:border-l md:border-line md:pl-6 md:text-right">
              <p className="text-[11px] font-semibold text-muted-foreground">Status hari ini</p>
              <div className="mt-2 flex md:justify-end">
                {recSaya?.status === 'terlambat' && <StatusBadge status="terlambat" note={`${recSaya.lateMinutes} mnt`} />}
                {recSaya?.status === 'hadir' && <StatusBadge status="hadir" />}
                {recSaya?.status === 'verifikasi' && <StatusBadge status="verifikasi" />}
                {recSaya?.status === 'izin' && <StatusBadge status="izin" />}
                {!recSaya && <Badge variant="outline" className="text-muted-foreground">Belum absen</Badge>}
              </div>
              <div className="flex md:justify-end gap-5 mt-3 text-[13px] text-muted-foreground">
                <span>Masuk <b className="text-foreground tabular-nums">{recSaya?.checkIn ? jamFmt(recSaya.checkIn) : '—'}</b></span>
                <span>Pulang <b className="text-foreground tabular-nums">{recSaya?.checkOut ? jamFmt(recSaya.checkOut) : '—'}</b></span>
                <span>Kerja <b className="text-foreground tabular-nums">{recSaya ? durasi(recSaya) : '—'}</b></span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ---- Download data absen + keterangan retensi 3 bulan ---- */}
      <div className="card p-4 md:p-5 mb-5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-hero-soft text-hero grid place-items-center shrink-0"><Icon as={Download} size="md" /></div>
          <div className="min-w-0 flex-1">
            <h2 className="font-disp font-semibold text-[14px] leading-tight">Download data absen</h2>
            <p className="text-[12px] text-muted-foreground mt-1">
              Data absensi disimpan <b className="text-foreground">3 bulan kalender termasuk bulan berjalan</b> (Asia/Jakarta), lalu bulan tertua terhapus otomatis — tidak ada hapus manual.
              Bulan tertua yang masih tersedia: <b className="text-foreground">{namaBulanIndonesia(bulanTersedia[0])}</b>.
              {jadwalHapus && <> Hapus otomatis berikutnya <b className="text-foreground">1 {namaBulanIndonesia(jadwalHapus.tanggal.slice(0, 7))}</b>: data <b className="text-foreground">{namaBulanIndonesia(jadwalHapus.bulanTerhapus)}</b> terhapus.</>}
              {' '}Unduh dulu sebelum bulannya terhapus. Download tidak menghapus data.
            </p>
            <p className="text-[12px] text-muted-foreground mt-1">
              Sumber download: <b className="text-foreground">{modeDownloadArsip().labelSumber}</b> — dua file CSV rapi untuk Excel Indonesia: <b className="text-foreground">rekaman terakhir tiap karyawan</b> (tanggal, karyawan, role, cabang, jam masuk/pulang, status/terlambat, jarak lokasi) + <b className="text-foreground">rekap bulanan angka</b> (hadir/telat/izin/lembur). <b className="text-foreground">Foto selfie tidak masuk file</b> dan koordinat presisi tidak ikut. Riwayat harian lengkap hanya ada di perangkat tempat karyawan absen dan <b className="text-foreground">tidak ikut download database</b> — unduh terpisah lewat tombol riwayat perangkat ini (bukan database) di bawah. Offline/token gagal membuat download database gagal dan bisa dicoba lagi, tanpa fallback ke cache lokal.
              {!canApprove && <> Kamu hanya bisa mengunduh <b className="text-foreground">data absen milikmu sendiri</b>.</>}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-4 items-end">
          <div className="space-y-1.5">
            <Label htmlFor="unduh-absen-dari">Bulan dari</Label>
            <Select value={unduhDari} onValueChange={setUnduhDari}>
              <SelectTrigger id="unduh-absen-dari" aria-label="Bulan dari"><SelectValue /></SelectTrigger>
              <SelectContent>
                {bulanTersedia.map(b => <SelectItem key={b} value={b}>{labelBulanSingkat(b)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="unduh-absen-sampai">Bulan sampai</Label>
            <Select value={unduhSampai} onValueChange={setUnduhSampai}>
              <SelectTrigger id="unduh-absen-sampai" aria-label="Bulan sampai"><SelectValue /></SelectTrigger>
              <SelectContent>
                {bulanTersedia.map(b => <SelectItem key={b} value={b}>{labelBulanSingkat(b)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {canApprove ? (
            <div className="space-y-1.5 col-span-2 lg:col-span-1">
              <Label htmlFor="unduh-absen-karyawan">Karyawan</Label>
              <Select value={unduhKaryawan} onValueChange={setUnduhKaryawan}>
                <SelectTrigger id="unduh-absen-karyawan" aria-label="Karyawan"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="semua">Semua karyawan</SelectItem>
                  {(db.employees || []).filter(e => e.active !== false).map(e => <SelectItem key={e.id} value={String(e.id)}>{e.name} ({e.role})</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <div className="space-y-1.5 col-span-2 lg:col-span-1">
              <Label>Cakupan</Label>
              <p className="text-[13px] font-semibold h-10 flex items-center">Data saya sendiri</p>
            </div>
          )}
          <Button onClick={unduhDataAbsen} disabled={sibukUnduhAbsen} className="gap-2 rounded-lg h-10 col-span-2 lg:col-span-1">
            <Icon as={Download} size="sm" strokeWidth={1.5}/> {sibukUnduhAbsen ? 'Mengunduh dari database…' : gagalUnduhAbsen ? 'Coba lagi download absen' : 'Download data absen'}
          </Button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={unduhRiwayatPerangkat} className="gap-2 rounded-lg h-10">
            <Icon as={History} size="sm" strokeWidth={1.5}/> Download riwayat perangkat ini (bukan database)
          </Button>
          <p className="text-[11px] text-muted-foreground">Riwayat harian lengkap + jarak lokasi hanya tersimpan di perangkat tempat karyawan absen; file ini bukan arsip database dan tanpa foto.</p>
        </div>
      </div>

      <Tabs defaultValue={onlyHistory ? 'riwayat' : 'hari-ini'}>
        <TabsList className="bg-slate-100 dark:bg-slate-800/80">
          {!onlyHistory && <TabsTrigger value="hari-ini" className="gap-1.5 data-[state=active]:bg-white data-[state=active]:text-slate-900 dark:data-[state=active]:bg-slate-900 dark:data-[state=active]:text-white"><Icon as={CalendarCheck} size="sm" strokeWidth={1.5} /> Hari Ini</TabsTrigger>}
          <TabsTrigger value="riwayat" className="gap-1.5 data-[state=active]:bg-white data-[state=active]:text-slate-900 dark:data-[state=active]:bg-slate-900 dark:data-[state=active]:text-white"><Icon as={History} size="sm" strokeWidth={1.5} /> {admin ? 'Riwayat' : 'Riwayat Absensi Saya'}</TabsTrigger>
        </TabsList>

        {!onlyHistory && <TabsContent value="hari-ini">
          {/* ---- Karyawan: bingkai kamera + tombol absen besar ---- */}
          {!admin && me && (
            <div className="grid md:grid-cols-5 gap-3 mt-1">
              <div className="card p-5 md:col-span-3">
                <div className="flex items-center gap-2 mb-3">
                  <div className="w-9 h-9 rounded-xl bg-hero-soft text-hero grid place-items-center shrink-0"><Icon as={Camera} size="md" /></div>
                  <div>
                    <h2 className="font-disp font-semibold text-[14px] leading-tight">Verifikasi Wajah</h2>
                    <p className="text-[12px] text-muted-foreground">Arahkan wajah ke kamera langsung saat check-in / check-out (tanpa unggah foto).</p>
                  </div>
                </div>
                {recSaya?.photoIn
                  ? <div className="rounded-xl overflow-hidden border border-line shadow-soft"><img src={recSaya.photoIn} alt="Selfie absen masuk hari ini" className="w-full max-h-64 object-cover" /></div>
                  : <div className="rounded-xl border-2 border-dashed border-line bg-slate-50 dark:bg-slate-900/60 grid place-items-center py-10 px-4 text-center">
                      <div>
                        <div className="w-14 h-14 rounded-full bg-hero-soft text-hero grid place-items-center mx-auto mb-3"><Icon as={Camera} size="lg" /></div>
                        <p className="text-[13px] font-semibold">Belum ada foto verifikasi hari ini</p>
                        <p className="text-[12px] text-muted-foreground mt-1">Foto selfie Anda akan tampil di sini setelah absen masuk.</p>
                      </div>
                    </div>}
                <div className="flex flex-wrap gap-2 mt-3">
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-mint-soft text-emerald-700 px-3 py-1.5 text-[11px] font-semibold"><Icon as={MapPin} size="sm" strokeWidth={1.5} /> {geoStatus || `Radius toko ${fmtJarak(radius)}`}</span>
                  {recSaya?.distIn != null && <RadiusBadge dist={recSaya.distIn} radius={radius} />}
                </div>
              </div>
              <div className="card p-5 md:col-span-2 flex flex-col">
                <div className="flex items-center gap-2 mb-1">
                  <div className="w-9 h-9 rounded-xl bg-hero-soft text-hero grid place-items-center shrink-0"><Icon as={Timer} size="md" /></div>
                  <h2 className="font-disp font-semibold text-[14px]">Absen Hari Ini</h2>
                </div>
                <p className="text-[12px] text-muted-foreground mb-4">{me.role} · shift mulai {shiftStartFor(me.id, today)}</p>
                {!me.faceDescriptor?.length && (
                  <p className="text-[11px] text-amber-700 bg-amber-soft rounded-lg px-2.5 py-1.5 mb-3">Wajah belum terdaftar — daftarkan di menu Karyawan sebelum absen.</p>
                )}
                {recSaya?.status === 'verifikasi' && !isCheckoutGagal(recSaya) && (
                  <p className="text-[11px] text-amber-700 bg-amber-soft rounded-lg px-2.5 py-1.5 mb-3">Percobaan absen terakhir ditolak (wajah tidak cocok) dan menunggu verifikasi manual admin. Silakan coba absen lagi.</p>
                )}
                {recSaya?.needsReview && recSaya?.faceMatchOut === false && !recSaya?.checkOut && (
                  <p className="text-[11px] text-amber-700 bg-amber-soft rounded-lg px-2.5 py-1.5 mb-3">Percobaan check-out terakhir ditolak (wajah tidak cocok). Check-in Anda tetap tercatat — silakan coba check-out lagi, atau tunggu verifikasi admin.</p>
                )}
                <div className="mt-auto space-y-2">
                  {(!recSaya || (recSaya.status === 'verifikasi' && !isCheckoutGagal(recSaya))) && (<>
                    <Button onClick={() => mintaAbsen('in', me)} className="w-full h-12 rounded-lg gap-2 text-[14px] font-semibold shadow-pop"><Icon as={LogIn} size="md" /> Check-in wajah</Button>
                  </>)}
                  {recSaya && recSaya.status !== 'izin' && (recSaya.status !== 'verifikasi' || isCheckoutGagal(recSaya)) && !recSaya.checkOut && (<>
                    <Button onClick={() => mintaAbsen('out', me)} variant="outline" className="w-full h-12 rounded-lg gap-2 text-[14px] font-semibold"><Icon as={LogOut} size="md" /> Check-out wajah</Button>
                  </>)}
                  {recSaya?.checkOut && <p className="text-[13px] text-muted-foreground text-center py-2">Pulang {jamFmt(recSaya.checkOut)} · total kerja <b className="text-foreground">{durasi(recSaya)}</b></p>}
                  {recSaya?.status === 'izin' && recSaya.note && <p className="text-[12px] text-muted-foreground italic text-center">{recSaya.note}</p>}
                </div>
                <p className="text-[11px] text-muted-foreground text-center mt-3">Absen hanya dengan verifikasi wajah; lokasi tetap dicek di dalam radius toko. Sidik jari dipakai untuk login portal (Pengaturan Saya).</p>
              </div>
            </div>
          )}
          {/* ---- Admin: kartu karyawan hari ini ---- */}
          {admin && (
            <div className="grid sm:grid-cols-2 gap-3 mt-1">
              {recordsToday?.map(({ emp, rec }) => (
                <div key={emp.id} className={'card p-5 rounded-xl ' + (rec && !rec.checkOut && rec.status !== 'izin' ? ' border-hero border-2 shadow-soft' : '')}>
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-full bg-hero text-white grid place-items-center font-semibold text-[13px] ring-4 ring-hero-soft shrink-0">{inisial(emp.name)}</div>
                    <div className="min-w-0">
                      <b className="text-[14px] block truncate">{emp.name}</b>
                      <div className="text-[12px] text-muted-foreground">
                        {emp.role}
                        {rec?.checkIn && rec.status !== 'izin' && ` · Masuk ${jamFmt(rec.checkIn)}`}
                      </div>
                    </div>
                    <div className="ml-auto shrink-0">
                      {rec?.status === 'terlambat' && <StatusBadge status="terlambat" note={`${rec.lateMinutes} mnt`} />}
                      {rec?.status === 'hadir' && <StatusBadge status="hadir" />}
                      {rec?.status === 'verifikasi' && <StatusBadge status="verifikasi" />}
                      {rec?.status === 'izin' && <StatusBadge status="izin" />}
                      {!rec && <Badge variant="outline" className="text-muted-foreground">Belum absen</Badge>}
                    </div>
                  </div>
                  {!emp.faceDescriptor?.length && (
                    <p className="text-[11px] text-amber-700 bg-amber-soft rounded-lg px-2.5 py-1.5 mt-3">Wajah belum terdaftar — daftarkan di menu Karyawan sebelum absen.</p>
                  )}
                  {rec?.status === 'verifikasi' && !isCheckoutGagal(rec) && (
                    <p className="text-[11px] text-amber-700 bg-amber-soft rounded-lg px-2.5 py-1.5 mt-3">Percobaan absen terakhir ditolak (wajah tidak cocok) dan menunggu verifikasi manual admin. Silakan coba absen lagi.</p>
                  )}
                  {rec?.needsReview && rec?.faceMatchOut === false && !rec?.checkOut && (
                    <p className="text-[11px] text-amber-700 bg-amber-soft rounded-lg px-2.5 py-1.5 mt-3">Percobaan check-out ditolak (wajah tidak cocok) — check-in tetap sah. Karyawan bisa check-out ulang, atau admin memutuskan di antrean verifikasi.</p>
                  )}
                  <div className="mt-4 flex items-center gap-2">
                    {(!rec || (rec.status === 'verifikasi' && !isCheckoutGagal(rec))) && (<>
                      <Button onClick={() => mintaAbsen('in', emp)} className="flex-1 gap-2 rounded-lg h-11"><Icon as={LogIn} size="md" /> Check-in</Button>
                    </>)}
                    {rec && rec.status !== 'izin' && (rec.status !== 'verifikasi' || isCheckoutGagal(rec)) && !rec.checkOut && (<>
                      <Button onClick={() => mintaAbsen('out', emp)} variant="outline" className="flex-1 gap-2 rounded-lg h-11"><Icon as={LogOut} size="md" /> Check-out</Button>
                    </>)}
                    {rec?.checkOut && <span className="text-[12px] text-muted-foreground">Pulang {jamFmt(rec.checkOut)} · <b className="text-foreground">{durasi(rec)}</b></span>}
                    {rec?.status === 'izin' && rec.note && <span className="text-[12px] text-muted-foreground italic truncate">{rec.note}</span>}
                  </div>
                </div>
              ))}
              {!db.employees.length && (
                <p className="text-muted-foreground text-[13px]">Belum ada karyawan terdaftar. Tambahkan karyawan pertama di menu <b>Karyawan</b> untuk mulai mencatat absensi.</p>
              )}
            </div>
          )}
          <p className="text-[11px] text-muted-foreground mt-4">Terlambat otomatis jika check-in lewat jam mulai shift karyawan hari itu (diatur di menu Jadwal Kerja; bila karyawan tidak punya shift, pakai jam global {shiftStart} dari Pengaturan). Lembur dihitung dari durasi kerja di atas jam normal shift/aturan lembur. Setiap absen wajib verifikasi wajah saja (cocok dengan wajah yang didaftarkan di menu Karyawan, jarak &lt; 0,45) dan posisi di dalam radius toko ({fmtJarak(radius)}{office ? '' : ', radius belum diatur'}). Wajah yang tidak cocok membuat absen ditolak dan selfie disimpan dengan status "Perlu verifikasi" untuk diperiksa manual oleh admin.</p>
        </TabsContent>}

        <TabsContent value="riwayat">
          {/* ---- Riwayat dikelompokkan per tanggal, baris ringkas ---- */}
          {history.length === 0 && (
            <div className="card p-8 text-center mt-1">
              <div className="w-14 h-14 rounded-full bg-hero-soft text-hero grid place-items-center mx-auto mb-3"><Icon as={History} size="lg" /></div>
              <p className="text-[13px] font-semibold">Belum ada riwayat absensi</p>
              <p className="text-[12px] text-muted-foreground mt-1">Absen pertama akan tampil di sini beserta foto dan lokasinya.</p>
            </div>
          )}
          {historyByDate.map(g => (
            <div key={g.date} className="mt-4 first:mt-1">
              <div className="flex items-center gap-2 mb-2">
                <span className="text-[11px] font-semibold text-muted-foreground">{tanggalLabel(g.date)}</span>
                <span className="h-px flex-1 bg-line" />
                <span className="text-[11px] text-muted-foreground">{g.items.length} catatan</span>
              </div>
              <div className="space-y-2.5">
                {g.items.map(a => (
                  <div key={a.id} className="card p-4">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      {admin && (
                        <div className="flex items-center gap-2.5 min-w-40">
                          <span className="w-9 h-9 rounded-full bg-hero-soft text-hero grid place-items-center font-semibold text-[12px] shrink-0">{inisial(empName(a.employeeId))}</span>
                          <span className="min-w-0">
                            <b className="block leading-tight text-[13px] truncate">{empName(a.employeeId)}</b>
                            <span className="text-[11px] text-muted-foreground">{db.employees.find(e => e.id === a.employeeId)?.role || ''}</span>
                          </span>
                        </div>
                      )}
                      {!admin && (
                        <span className={'w-2.5 h-2.5 rounded-full shrink-0 ' + (a.status === 'hadir' ? 'bg-emerald-500' : a.status === 'terlambat' ? 'bg-amber-500' : a.status === 'verifikasi' ? 'bg-amber-500' : 'bg-slate-400')} />
                      )}
                      {a.status === 'izin' ? (
                        <span className="text-[13px]">Izin{a.note ? <span className="text-muted-foreground"> — {a.note}</span> : ''}</span>
                      ) : (
                        <span className="text-[13px]">Masuk <b className="tabular-nums">{a.checkIn ? jamFmt(a.checkIn) : '—'}</b> <span className="text-muted-foreground">→</span> Pulang <b className="tabular-nums">{a.checkOut ? jamFmt(a.checkOut) : '—'}</b></span>
                      )}
                      {a.status !== 'izin' && (
                        <span className="text-[12px] text-muted-foreground">Durasi <b className="text-foreground">{durasi(a)}</b>{lemburOf(a) > 0 ? <> · Lembur <b className="text-foreground">{lemburOf(a)} jam</b></> : ''}</span>
                      )}
                      <span className="ml-auto"><StatusBadge status={a.status} note={a.status === 'terlambat' && a.lateMinutes ? `${a.lateMinutes} mnt` : ''} /></span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-3">
                      {a.photoIn && <img src={a.photoIn} alt="Selfie masuk" className="w-11 h-11 rounded-xl object-cover border border-line" title="Foto masuk" />}
                      {a.photoOut && <img src={a.photoOut} alt="Selfie pulang" className="w-11 h-11 rounded-xl object-cover border border-line" title="Foto pulang" />}
                      {a.distIn != null && <RadiusBadge dist={a.distIn} radius={radius} />}
                      {a.latIn != null && <a href={linkMaps(a.latIn, a.lngIn)} target="_blank" rel="noreferrer" className="text-[11px] text-hero underline">Peta masuk</a>}
                      {a.latOut != null && <a href={linkMaps(a.latOut, a.lngOut)} target="_blank" rel="noreferrer" className="text-[11px] text-hero underline">Peta pulang</a>}
                      {a.method === 'wajah' && <span className="text-[11px] text-muted-foreground">Wajah{a.faceDistance != null ? ` · jarak ${a.faceDistance}` : ''}{a.faceMatch === false ? ' · tidak cocok' : ''}</span>}
                      {a.method === 'sidik-jari' && <span className="text-[11px] text-muted-foreground inline-flex items-center gap-1"><Icon as={Fingerprint} size="sm" strokeWidth={1.5} /> Sidik jari</span>}
                      {a.methodOut === 'sidik-jari' && a.method !== 'sidik-jari' && <span className="text-[11px] text-muted-foreground inline-flex items-center gap-1"><Icon as={Fingerprint} size="sm" strokeWidth={1.5} /> Pulang sidik jari</span>}
                    </div>
                    {a.note && a.status !== 'izin' && <p className="text-[11px] text-muted-foreground mt-2">{a.note}</p>}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </TabsContent>
      </Tabs>

      {/* Dialog verifikasi wajah + simpan absen. Foto dicek dulu terhadap
          wajah terdaftar pegawai; tidak cocok = absen ditolak, selfie bisa
          disimpan untuk verifikasi manual admin. */}
      {selfie && (
        <FaceCaptureDialog
          open
          onOpenChange={o => { if (!o) setSelfie(null) }}
          title={selfie.mode === 'in' ? `Verifikasi wajah Absen masuk ${selfie.emp.name}` : `Verifikasi wajah absen pulang ${selfie.emp.name}`}
          description="Arahkan wajah ke kamera langsung (tanpa unggah foto). Wajah dicocokkan dengan wajah yang didaftarkan di menu Karyawan, lalu lokasi dicek di dalam radius toko."
          cekWajah={photo => verifikasiWajah(photo, selfie.emp.faceDescriptor)}
          onSubmit={(photo, hasil) => simpanAbsen(selfie.mode, selfie.emp, photo, hasil?.distance)}
          onSimpanGagal={(photo, hasil) => simpanGagalAbsen(selfie.mode, selfie.emp, photo, hasil)}
        />
      )}
    </div>
  )
}
