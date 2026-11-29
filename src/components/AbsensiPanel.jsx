// Panel Absensi bersama — dipakai halaman admin (/absen) & karyawan (/karyawan/absen, riwayat).
// Data: localStorage key tk_attendance; rekaman: {id, employeeId, date, checkIn,
// checkOut, status, note, lateMinutes, photoIn, photoOut, latIn, lngIn, distIn, distOut,
// method:'wajah', faceDistance, faceMatch, faceDistanceOut, faceMatchOut, needsReview}
// Status 'verifikasi' = percobaan absen yang wajahnya tidak cocok/ditolak,
// selfie tersimpan untuk verifikasi manual admin (bukan absen sah).
// Prop mode: 'admin' (lihat semua pegawai, bisa catat izin) | 'pegawai' (data sendiri saja).
import { useMemo, useState } from 'react'
import { loadDB, saveDB, uid } from '../lib/store.js'
import { loadSchedules, shiftForEmployeeOn, overtimeHoursForRecord, loadOvertimeRules } from '../lib/hr.js'
import { ambilLokasi, jarakMeter, fmtJarak, linkMaps } from '../lib/absen.js'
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
import {
  CalendarCheck, Plus, CheckCircle2, Clock, CalendarOff, LogIn, LogOut,
  MapPin, CircleAlert, Camera, ShieldCheck, Timer, UserCheck, Users, History,
} from 'lucide-react'

const KEY = 'tk_attendance'
const DEFAULT_SHIFT = '08:00'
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
const loadAtt = () => { try { return JSON.parse(localStorage.getItem(KEY)) || [] } catch { return [] } }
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
  if (dist == null) return <Badge variant="outline" className="text-muted-foreground text-[10px]">tanpa lokasi</Badge>
  return dist <= radius
    ? <Badge variant="success" className="text-[10px] gap-1"><Icon as={MapPin} size="sm" strokeWidth={1.5}/> dalam radius · {fmtJarak(dist)}</Badge>
    : <Badge className="bg-coral/15 text-coral border-0 text-[10px] gap-1"><Icon as={CircleAlert} size="sm" strokeWidth={1.5}/> luar radius · {fmtJarak(dist)}</Badge>
}

export default function Attendance({ mode = 'admin', session = null, onlyHistory = false }) {
  const [att, setAtt] = useState(loadAtt())
  const [selfie, setSelfie] = useState(null) // {mode:'in'|'out', emp}
  const [geoStatus, setGeoStatus] = useState('') // status lokasi saat halaman dibuka
  const [izinOpen, setIzinOpen] = useState(false)
  const [izin, setIzin] = useState({ employeeId: '', date: todayKey(), note: '' })
  const db = loadDB()
  const schedules = useMemo(loadSchedules, [])
  const otRules = useMemo(loadOvertimeRules, [])
  // Jam mulai shift pegawai pada tanggal tertentu: shift yang ditetapkan di menu
  // Jadwal Kerja; bila pegawai tidak punya shift hari itu, pakai jam global.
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
  const radius = db.settings?.officeRadius ?? 100
  const office = db.settings?.officeLat != null
    ? { lat: db.settings.officeLat, lng: db.settings.officeLng } : null

  const persist = next => { localStorage.setItem(KEY, JSON.stringify(next)); setAtt(next) }

  const admin = mode === 'admin'
  const me = !admin && (session || JSON.parse(localStorage.getItem('tk_session') || 'null')) ? db.employees.find(e => e.id === (session?.employeeId || JSON.parse(localStorage.getItem('tk_session') || '{}').employeeId)) : null

  // ROLE GATE: hanya admin atau pegawai valid yang boleh lanjut
  if (!admin && !me) {
    return (
      <div className="p-4 md:p-7 max-w-md mx-auto text-center">
        <div className="card p-8">
          <Icon as={CircleAlert} size="xl" className="text-coral mx-auto mb-3"/>
          <h1 className="font-disp text-lg font-extrabold mb-2">Sesi tidak valid</h1>
          <p className="text-[13px] text-muted-foreground mb-4">Data pegawai untuk sesi ini sudah tidak ada. Silakan keluar lalu masuk kembali di halaman login.</p>
          <a href="/login" className="text-hero underline text-[13px] font-semibold">Ke halaman login</a>
        </div>
      </div>
    )
  }

  // Cek jarak saat halaman dibuka (info, validasi ulang saat absen)
  useMemo(() => {
    if (!office) { setGeoStatus(''); return }
    setGeoStatus('Memeriksa lokasi…')
    ambilLokasi()
      .then(({ lat, lng }) => {
        const d = jarakMeter(lat, lng, office.lat, office.lng)
        setGeoStatus(d <= radius
          ? `Lokasi OK. ${fmtJarak(d)} dari toko (radius ${fmtJarak(radius)})`
          : `Anda ${fmtJarak(d)} dari toko. Absen akan ditolak (radius ${fmtJarak(radius)})`)
      })
      .catch(() => setGeoStatus('Lokasi belum terdeteksi. Pastikan GPS aktif.'))
  }, [office?.lat, office?.lng, radius])

  // Validasi lokasi; kembalikan {lat,lng,dist} atau lempar Error dengan pesan jelas.
  const cekLokasi = async () => {
    if (!office) return { lat: null, lng: null, dist: null }
    const { lat, lng } = await ambilLokasi()
    const dist = jarakMeter(lat, lng, office.lat, office.lng)
    if (dist > radius) {
      throw new Error(`Di luar radius kantor — ${fmtJarak(dist)} dari toko, absen ditolak. Radius maksimal ${fmtJarak(radius)}.`)
    }
    return { lat, lng, dist }
  }

  // Simpan absen yang SUDAH lolos verifikasi wajah (foto dicek di dialog
  // sebelum sampai ke sini) + lokasi dalam radius. Bentuk rekaman lama
  // dipertahankan; ditambah method:'wajah', faceDistance, faceMatch.
  const simpanAbsen = async (jenis, emp, photo, faceDistance) => {
    try {
      const loc = await cekLokasi()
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
          photoIn: photo, latIn: loc.lat, lngIn: loc.lng, distIn: loc.dist,
          method: 'wajah', faceDistance: faceDistance ?? null, faceMatch: true,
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
        const rec = att.find(a => a.employeeId === emp.id && a.date === today && a.status !== 'verifikasi')
        if (!rec || rec.checkOut) { toast({ title: 'Belum ada absen masuk yang bisa ditutup.' }); return }
        persist(att?.map(a => a.id === rec.id ? {
          ...a, checkOut: nowISO,
          photoOut: photo, latOut: loc.lat, lngOut: loc.lng, distOut: loc.dist,
          faceDistanceOut: faceDistance ?? null, faceMatchOut: true,
        } : a))
        logAction({
          action: 'absen', entity: 'absensi', entityId: rec.id,
          detail: `Absen pulang ${emp.name} ${jamFmt(nowISO)} · total kerja ${durasi({ ...rec, checkOut: nowISO })}`,
          before: { pegawai: emp.name, tanggal: today, status: rec.status, checkIn: rec.checkIn, checkOut: null },
          after: { pegawai: emp.name, tanggal: today, status: rec.status, checkIn: rec.checkIn, checkOut: nowISO },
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
  // GAGAL CHECK-OUT (2026-11-29, N8): ditempel ke rekaman masuk hari itu
  // (rekaman yang sama, checkIn asli dipertahankan) — dulu malah membuat
  // rekaman BARU status 'verifikasi' dengan checkIn=sekarang, seolah-olah
  // pegawai baru masuk saat itu. Gagal check-in tetap membuat rekaman
  // 'verifikasi' sendiri seperti sebelumnya (belum ada rekaman masuk).
  const simpanGagalAbsen = async (jenis, emp, photo, hasil) => {
    const nowISO = new Date().toISOString()
    const pesan = hasil?.pesan || 'Wajah tidak cocok.'
    if (jenis === 'out') {
      const rec = att.find(a => a.employeeId === emp.id && a.date === today && a.status !== 'verifikasi')
      if (!rec) { toast({ title: 'Belum ada absen masuk yang bisa ditutup.' }); return }
      persist(att?.map(a => a.id === rec.id ? {
        ...a, status: 'verifikasi',
        note: 'Check-out ditolak: ' + pesan,
        photoOut: photo, faceDistanceOut: hasil?.distance ?? null, faceMatchOut: false,
        needsReview: true,
      } : a))
      logAction({
        action: 'absen-ditolak', entity: 'absensi', entityId: rec.id,
        detail: `Percobaan absen pulang ${emp.name} ditolak (wajah tidak cocok) — ditempel ke rekaman masuk ${jamFmt(rec.checkIn)}, menunggu verifikasi manual`,
        before: { pegawai: emp.name, tanggal: today, status: rec.status, checkIn: rec.checkIn, checkOut: null },
        after: { pegawai: emp.name, tanggal: today, status: 'verifikasi', jenis: 'out', checkIn: rec.checkIn, jarakWajah: hasil?.distance ?? null },
      })
      toast({ title: 'Absen pulang ditolak. Selfie disimpan — admin akan memverifikasinya secara manual.' })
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

  const mintaAbsen = (mode, emp) => {
    if (!office) {
      toast({ title: 'Lokasi toko belum diatur. Minta admin atur di Pengaturan → Lokasi absensi sebelum absen.' })
      return
    }
    if (!emp.faceDescriptor?.length) {
      toast({ title: `Wajah ${emp.name} belum didaftarkan. Minta admin mendaftarkan wajah di menu Pegawai sebelum absen.` })
      return
    }
    setSelfie({ mode, emp })
  }

  const catatIzin = () => {
    if (!izin.employeeId) return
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

  const empName = id => db.employees.find(e => e.id === id)?.name || '?'
  // TAMPILAN: admin lihat semua; pegawai hanya data dirinya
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
  const sapaan = jamSekarang < 11 ? 'Selamat pagi' : jamSekarang < 15 ? 'Selamat siang' : jamSekarang < 19 ? 'Selamat sore' : 'Selamat malam'
  const attToday = att.filter(a => a.date === today)
  const statHadir = attToday.filter(a => a.status === 'hadir').length
  const statTerlambat = attToday.filter(a => a.status === 'terlambat').length
  const statVerifikasi = attToday.filter(a => a.status === 'verifikasi').length
  const statBelum = admin ? db.employees.filter(e => e.active !== false && !attToday.some(a => a.employeeId === e.id && a.status !== 'verifikasi')).length : 0
  const antreVerifikasi = attToday.filter(a => a.status === 'verifikasi')
  const recSaya = !admin ? recordsToday?.[0]?.rec : null
  const tanggalLabel = iso => { try { return new Date(iso + 'T00:00:00').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' }) } catch { return iso } }
  const inisial = nama => (nama || '?').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase()

  return (
    <div className="p-4 md:p-7 max-w-6xl mx-auto">
      {/* ---- Header ---- */}
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-hero text-white grid place-items-center shadow-pop shrink-0">
            <Icon as={CalendarCheck} size="lg" />
          </div>
          <div>
            <h1 className="font-disp text-lg md:text-xl font-extrabold leading-tight">{admin ? 'Absensi Pegawai' : 'Absensi Saya'}</h1>
            <p className="text-[12px] text-muted-foreground">{admin ? 'Kehadiran hari ini, antrean verifikasi & riwayat lengkap' : 'Verifikasi wajah + GPS untuk absen masuk dan pulang'}</p>
          </div>
          {!admin && me && <span className="pill bg-hero-soft text-hero">{me.name}</span>}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {geoStatus && <span className={'inline-flex items-center gap-1.5 text-[11.5px] font-semibold pill ' + (geoStatus.startsWith('Lokasi OK') ? 'bg-mint-soft text-emerald-700' : 'bg-amber-soft text-amber-700')}><Icon as={MapPin} size="sm" strokeWidth={1.5} />{geoStatus}</span>}
          {admin && (
            <Dialog open={izinOpen} onOpenChange={setIzinOpen}>
              <DialogTrigger asChild>
                <Button size="sm" variant="outline" className="rounded-full gap-2"><Icon as={Plus} size="sm" strokeWidth={1.5}/> Catat Izin</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Catat Izin</DialogTitle>
                  <DialogDescription>Rekam hari izin pegawai (status tidak hadir).</DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label>Pegawai</Label>
                    <Select value={izin.employeeId} onValueChange={v => setIzin({ ...izin, employeeId: v })}>
                      <SelectTrigger><SelectValue placeholder="— pilih pegawai —" /></SelectTrigger>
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
            <div className="w-11 h-11 rounded-2xl bg-mint-soft text-emerald-600 grid place-items-center shrink-0"><Icon as={CheckCircle2} size="lg" /></div>
            <div className="min-w-0"><div className="font-disp text-2xl font-extrabold leading-none">{statHadir}</div><div className="text-[12px] text-muted-foreground mt-1">Hadir hari ini</div></div>
          </div>
          <div className="card p-4 flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gold-soft text-gold grid place-items-center shrink-0"><Icon as={Clock} size="lg" /></div>
            <div className="min-w-0"><div className="font-disp text-2xl font-extrabold leading-none">{statTerlambat}</div><div className="text-[12px] text-muted-foreground mt-1">Terlambat</div></div>
          </div>
          <div className="card p-4 flex items-center gap-3 border-2 border-amber-300">
            <div className="w-11 h-11 rounded-2xl bg-amber-soft text-amber-700 grid place-items-center shrink-0"><Icon as={CircleAlert} size="lg" /></div>
            <div className="min-w-0"><div className="font-disp text-2xl font-extrabold leading-none">{statVerifikasi}</div><div className="text-[12px] text-muted-foreground mt-1">Perlu verifikasi</div></div>
          </div>
          <div className="card p-4 flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-hero-soft text-hero grid place-items-center shrink-0"><Icon as={Users} size="lg" /></div>
            <div className="min-w-0"><div className="font-disp text-2xl font-extrabold leading-none">{statBelum}</div><div className="text-[12px] text-muted-foreground mt-1">Belum absen</div></div>
          </div>
        </div>
      )}

      {/* ---- Antrean "Perlu Verifikasi" (admin, menonjol) ---- */}
      {admin && antreVerifikasi.length > 0 && (
        <div className="rounded-2xl border-2 border-amber-300 bg-amber-50/60 dark:bg-amber-950/30 p-4 md:p-5 mb-5">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500 text-white grid place-items-center shrink-0"><Icon as={ShieldCheck} size="md" /></div>
            <h2 className="font-disp font-bold text-[15px]">Perlu Verifikasi</h2>
            <Badge className="bg-amber-500 text-white border-0">{antreVerifikasi.length} menunggu</Badge>
            <span className="text-[12px] text-muted-foreground ml-auto">Wajah tidak cocok — selfie disimpan untuk diperiksa manual.</span>
          </div>
          <div className="space-y-2">
            {antreVerifikasi.map(a => (
              <div key={a.id} className="bg-white dark:bg-slate-900 rounded-xl border border-amber-200 dark:border-amber-900 p-3 flex items-center gap-3">
                {a.photoIn
                  ? <img src={a.photoIn} alt={`Selfie ${empName(a.employeeId)}`} className="w-12 h-12 rounded-xl object-cover border border-line shrink-0" />
                  : <div className="w-12 h-12 rounded-xl bg-amber-soft text-amber-700 grid place-items-center font-bold text-xs shrink-0">{inisial(empName(a.employeeId))}</div>}
                <div className="min-w-0 flex-1">
                  <b className="text-[13.5px] block truncate">{empName(a.employeeId)}</b>
                  <div className="text-[12px] text-muted-foreground truncate">{a.checkIn ? jamFmt(a.checkIn) : a.date}{a.note ? ` · ${a.note}` : ''}</div>
                </div>
                <StatusBadge status="verifikasi" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ---- Strip status hari ini (karyawan): jam besar + tanggal + status ---- */}
      {!admin && !onlyHistory && me && (
        <div className="card p-5 md:p-6 mb-5">
          <div className="flex flex-col md:flex-row md:items-center gap-5">
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Hari ini</p>
              <div className="flex items-end flex-wrap gap-x-3 gap-y-1 mt-1.5">
                <span className="font-disp text-5xl md:text-6xl font-extrabold tracking-tight leading-none tabular-nums">{jamBesar}</span>
                <span className="text-[13px] text-muted-foreground pb-1.5">{sapaan}, {me.name.split(' ')[0]} 👋 · {tanggalPanjang}</span>
              </div>
              <div className="flex flex-wrap gap-2 mt-4">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-[11.5px] font-semibold text-muted-foreground"><Icon as={Clock} size="sm" strokeWidth={1.5} /> Shift mulai {shiftStartFor(me.id, today)}</span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-[11.5px] font-semibold text-muted-foreground"><Icon as={MapPin} size="sm" strokeWidth={1.5} /> Radius {fmtJarak(radius)}</span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-[11.5px] font-semibold text-muted-foreground"><Icon as={ShieldCheck} size="sm" strokeWidth={1.5} /> Verifikasi wajah · jarak &lt; 0,60</span>
              </div>
            </div>
            <div className="shrink-0 md:border-l md:border-line md:pl-6 md:text-right">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Status hari ini</p>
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
                    <h2 className="font-disp font-bold text-[14.5px] leading-tight">Verifikasi Wajah</h2>
                    <p className="text-[12px] text-muted-foreground">Arahkan wajah ke kamera atau unggah foto saat check-in / check-out.</p>
                  </div>
                </div>
                {recSaya?.photoIn
                  ? <div className="rounded-2xl overflow-hidden border border-line shadow-soft"><img src={recSaya.photoIn} alt="Selfie absen masuk hari ini" className="w-full max-h-64 object-cover" /></div>
                  : <div className="rounded-2xl border-2 border-dashed border-line bg-slate-50 dark:bg-slate-900/60 grid place-items-center py-10 px-4 text-center">
                      <div>
                        <div className="w-14 h-14 rounded-full bg-hero-soft text-hero grid place-items-center mx-auto mb-3"><Icon as={Camera} size="lg" /></div>
                        <p className="text-[13px] font-semibold">Belum ada foto verifikasi hari ini</p>
                        <p className="text-[12px] text-muted-foreground mt-1">Foto selfie Anda akan tampil di sini setelah absen masuk.</p>
                      </div>
                    </div>}
                <div className="flex flex-wrap gap-2 mt-3">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-mint-soft text-emerald-700 px-3 py-1.5 text-[11.5px] font-semibold"><Icon as={MapPin} size="sm" strokeWidth={1.5} /> {geoStatus || `Radius toko ${fmtJarak(radius)}`}</span>
                  {recSaya?.distIn != null && <RadiusBadge dist={recSaya.distIn} radius={radius} />}
                </div>
              </div>
              <div className="card p-5 md:col-span-2 flex flex-col">
                <div className="flex items-center gap-2 mb-1">
                  <div className="w-9 h-9 rounded-xl bg-hero-soft text-hero grid place-items-center shrink-0"><Icon as={Timer} size="md" /></div>
                  <h2 className="font-disp font-bold text-[14.5px]">Absen Hari Ini</h2>
                </div>
                <p className="text-[12px] text-muted-foreground mb-4">{me.role} · shift mulai {shiftStartFor(me.id, today)}</p>
                {!me.faceDescriptor?.length && (
                  <p className="text-[11.5px] text-amber-700 bg-amber-soft rounded-lg px-2.5 py-1.5 mb-3">Wajah belum terdaftar — daftarkan di menu Pegawai sebelum absen.</p>
                )}
                {recSaya?.status === 'verifikasi' && (
                  <p className="text-[11.5px] text-amber-700 bg-amber-soft rounded-lg px-2.5 py-1.5 mb-3">Percobaan absen terakhir ditolak (wajah tidak cocok) dan menunggu verifikasi manual admin. Silakan coba absen lagi.</p>
                )}
                <div className="mt-auto space-y-2">
                  {(!recSaya || recSaya.status === 'verifikasi') && (
                    <Button onClick={() => mintaAbsen('in', me)} className="w-full h-12 rounded-full gap-2 text-[15px] font-bold shadow-pop"><Icon as={LogIn} size="md" /> Check-in</Button>
                  )}
                  {recSaya && recSaya.status !== 'izin' && recSaya.status !== 'verifikasi' && !recSaya.checkOut && (
                    <Button onClick={() => mintaAbsen('out', me)} variant="outline" className="w-full h-12 rounded-full gap-2 text-[15px] font-bold"><Icon as={LogOut} size="md" /> Check-out</Button>
                  )}
                  {recSaya?.checkOut && <p className="text-[13px] text-muted-foreground text-center py-2">Pulang {jamFmt(recSaya.checkOut)} · total kerja <b className="text-foreground">{durasi(recSaya)}</b></p>}
                  {recSaya?.status === 'izin' && recSaya.note && <p className="text-[12px] text-muted-foreground italic text-center">{recSaya.note}</p>}
                </div>
                <p className="text-[11px] text-muted-foreground text-center mt-3">Wajah dicocokkan dengan data terdaftar, lokasi dicek di dalam radius toko.</p>
              </div>
            </div>
          )}
          {/* ---- Admin: kartu pegawai hari ini ---- */}
          {admin && (
            <div className="grid sm:grid-cols-2 gap-3 mt-1">
              {recordsToday?.map(({ emp, rec }) => (
                <div key={emp.id} className={'card p-5 rounded-2xl ' + (rec && !rec.checkOut && rec.status !== 'izin' ? ' border-hero border-2 shadow-soft' : '')}>
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-full bg-hero text-white grid place-items-center font-bold text-[13px] ring-4 ring-hero-soft shrink-0">{inisial(emp.name)}</div>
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
                    <p className="text-[11.5px] text-amber-700 bg-amber-soft rounded-lg px-2.5 py-1.5 mt-3">Wajah belum terdaftar — daftarkan di menu Pegawai sebelum absen.</p>
                  )}
                  {rec?.status === 'verifikasi' && (
                    <p className="text-[11.5px] text-amber-700 bg-amber-soft rounded-lg px-2.5 py-1.5 mt-3">Percobaan absen terakhir ditolak (wajah tidak cocok) dan menunggu verifikasi manual admin. Silakan coba absen lagi.</p>
                  )}
                  <div className="mt-4 flex items-center gap-2">
                    {(!rec || rec.status === 'verifikasi') && (
                      <Button onClick={() => mintaAbsen('in', emp)} className="flex-1 gap-2 rounded-full h-11"><Icon as={LogIn} size="md" /> Check-in</Button>
                    )}
                    {rec && rec.status !== 'izin' && rec.status !== 'verifikasi' && !rec.checkOut && (
                      <Button onClick={() => mintaAbsen('out', emp)} variant="outline" className="flex-1 gap-2 rounded-full h-11"><Icon as={LogOut} size="md" /> Check-out</Button>
                    )}
                    {rec?.checkOut && <span className="text-[12.5px] text-muted-foreground">Pulang {jamFmt(rec.checkOut)} · <b className="text-foreground">{durasi(rec)}</b></span>}
                    {rec?.status === 'izin' && rec.note && <span className="text-[12px] text-muted-foreground italic truncate">{rec.note}</span>}
                  </div>
                </div>
              ))}
              {!db.employees.length && (
                <p className="text-muted-foreground text-[13px]">Belum ada pegawai terdaftar. Tambahkan pegawai pertama di menu <b>Pegawai</b> untuk mulai mencatat absensi.</p>
              )}
            </div>
          )}
          <p className="text-[11.5px] text-muted-foreground mt-4">Terlambat otomatis jika check-in lewat jam mulai shift pegawai hari itu (diatur di menu Jadwal Kerja; bila pegawai tidak punya shift, pakai jam global {shiftStart} dari Pengaturan). Lembur dihitung dari durasi kerja di atas jam normal shift/aturan lembur. Setiap absen wajib verifikasi wajah (cocok dengan wajah yang didaftarkan di menu Pegawai, jarak &lt; 0,60) dan posisi di dalam radius toko ({fmtJarak(radius)}{office ? '' : ', radius belum diatur'}). Wajah yang tidak cocok membuat absen ditolak dan selfie disimpan dengan status "Perlu verifikasi" untuk diperiksa manual oleh admin.</p>
        </TabsContent>}

        <TabsContent value="riwayat">
          {/* ---- Riwayat dikelompokkan per tanggal, baris ringkas ---- */}
          {history.length === 0 && (
            <div className="card p-8 text-center mt-1">
              <div className="w-14 h-14 rounded-full bg-hero-soft text-hero grid place-items-center mx-auto mb-3"><Icon as={History} size="lg" /></div>
              <p className="text-[13.5px] font-semibold">Belum ada riwayat absensi</p>
              <p className="text-[12.5px] text-muted-foreground mt-1">Absen pertama akan tampil di sini beserta foto dan lokasinya.</p>
            </div>
          )}
          {historyByDate.map(g => (
            <div key={g.date} className="mt-4 first:mt-1">
              <div className="flex items-center gap-2 mb-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{tanggalLabel(g.date)}</span>
                <span className="h-px flex-1 bg-line" />
                <span className="text-[11px] text-muted-foreground">{g.items.length} catatan</span>
              </div>
              <div className="space-y-2.5">
                {g.items.map(a => (
                  <div key={a.id} className="card p-4">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      {admin && (
                        <div className="flex items-center gap-2.5 min-w-40">
                          <span className="w-9 h-9 rounded-full bg-hero-soft text-hero grid place-items-center font-bold text-[12px] shrink-0">{inisial(empName(a.employeeId))}</span>
                          <span className="min-w-0">
                            <b className="block leading-tight text-[13.5px] truncate">{empName(a.employeeId)}</b>
                            <span className="text-[11px] text-muted-foreground">{db.employees.find(e => e.id === a.employeeId)?.role || ''}</span>
                          </span>
                        </div>
                      )}
                      {!admin && (
                        <span className={'w-2.5 h-2.5 rounded-full shrink-0 ' + (a.status === 'hadir' ? 'bg-emerald-500' : a.status === 'terlambat' ? 'bg-amber-500' : a.status === 'verifikasi' ? 'bg-amber-500' : 'bg-slate-400')} />
                      )}
                      {a.status === 'izin' ? (
                        <span className="text-[13.5px]">Izin{a.note ? <span className="text-muted-foreground"> — {a.note}</span> : ''}</span>
                      ) : (
                        <span className="text-[13.5px]">Masuk <b className="tabular-nums">{a.checkIn ? jamFmt(a.checkIn) : '—'}</b> <span className="text-muted-foreground">→</span> Pulang <b className="tabular-nums">{a.checkOut ? jamFmt(a.checkOut) : '—'}</b></span>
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
                      {a.latIn != null && <a href={linkMaps(a.latIn, a.lngIn)} target="_blank" rel="noreferrer" className="text-[11.5px] text-hero underline">Peta masuk</a>}
                      {a.latOut != null && <a href={linkMaps(a.latOut, a.lngOut)} target="_blank" rel="noreferrer" className="text-[11.5px] text-hero underline">Peta pulang</a>}
                      {a.method === 'wajah' && <span className="text-[11px] text-muted-foreground">Wajah{a.faceDistance != null ? ` · jarak ${a.faceDistance}` : ''}{a.faceMatch === false ? ' · tidak cocok' : ''}</span>}
                    </div>
                    {a.note && a.status !== 'izin' && <p className="text-[11.5px] text-muted-foreground mt-2">{a.note}</p>}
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
          title={selfie.mode === 'in' ? `Verifikasi wajah — absen masuk ${selfie.emp.name}` : `Verifikasi wajah — absen pulang ${selfie.emp.name}`}
          description="Arahkan wajah ke kamera atau unggah foto. Wajah dicocokkan dengan wajah yang didaftarkan di menu Pegawai, lalu lokasi dicek di dalam radius toko."
          cekWajah={photo => verifikasiWajah(photo, selfie.emp.faceDescriptor)}
          onSubmit={(photo, hasil) => simpanAbsen(selfie.mode, selfie.emp, photo, hasil?.distance)}
          onSimpanGagal={(photo, hasil) => simpanGagalAbsen(selfie.mode, selfie.emp, photo, hasil)}
        />
      )}
    </div>
  )
}
