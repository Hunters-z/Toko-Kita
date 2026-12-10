// Halaman login publik — dua kartu peran: ADMIN & KARYAWAN.
// Gaya Penna: sapaan 'Anda', pesan spesifik, error bahasa awam + saran.
//
// KEAMANAN PIN (TK2-A1-F1, 2026-12-03): TIDAK ADA PIN default/seed.
// Instalasi baru belum punya PIN admin — halaman ini menampilkan layar
// pengaturan awal untuk membuat PIN admin sendiri (setupAdminPin), bukan
// login dengan PIN yang sudah diketahui publik. Form ganti PIN wajib hanya
// muncul bila PIN sudah diatur pengguna sendiri sebelumnya (pegawai yang
// PIN awalnya dari admin). Nilai PIN apa pun TIDAK PERNAH ditampilkan di
// halaman ini — hanya disebut "PIN awal".
import { useState, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { loadDB } from '../lib/store.js'
import { loginAdmin, loginPegawai, getSession, migrateLegacyPins, adminPinIsSet, setupAdminPin, changeAdminPin, changePegawaiPin } from '../lib/session.js'
import { logAction } from '../lib/audit.js'
import { Icon } from '@/components/ui/icon.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Label } from '@/components/ui/label.jsx'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs.jsx'
import { toast } from '@/components/ui/use-toast.jsx'
import { ShieldCheck, CircleAlert, KeyRound } from 'lucide-react'

export default function Login() {
  const [adminPin, setAdminPin] = useState('')
  const [empForm, setEmpForm] = useState({ username: '', pin: '' })
  const [adminErr, setAdminErr] = useState('')
  const [empErr, setEmpErr] = useState('')
  // Form ganti PIN wajib (dipakai bila login berhasil tapi PIN masih wajib
  // diganti — kini hanya pegawai dengan PIN awal dari admin).
  // { role:'admin', oldPin } atau { role:'pegawai', emp, oldPin }.
  const [forceChange, setForceChange] = useState(null)
  const [pinBaru, setPinBaru] = useState('')
  const [pinKonfirmasi, setPinKonfirmasi] = useState('')
  const [pinErr, setPinErr] = useState('')
  const [busy, setBusy] = useState(false)
  const nav = useNavigate()
  const loc = useLocation()
  const db = loadDB()
  // Pengaturan awal (TK2-A1-F1): true bila belum ada PIN admin yang diatur
  // pengguna sendiri. Dicek ulang setelah migrasi jalan (migrasi bisa
  // mengubah status: PIN plaintext lama -> hash seed -> tetap butuh setup;
  // PIN plaintext pilihan pengguna -> hash -> login biasa).
  const [needsSetup, setNeedsSetup] = useState(() => !adminPinIsSet(db))

  // Migrasi sekali jalan: PIN plaintext lama diubah jadi hash (tanpa login).
  useEffect(() => {
    migrateLegacyPins(db)
      .then(() => setNeedsSetup(!adminPinIsSet(loadDB())))
      .catch(() => {})
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const arahkan = peran => {
    const ada = getSession(db)
    const dari = loc.state?.dari
    if (peran === 'admin') nav(dari && dari.startsWith('/admin') ? dari : '/admin', { replace: true })
    else nav(dari && dari.startsWith('/karyawan') ? dari : '/karyawan/absen', { replace: true })
  }

  const doAdmin = async e => {
    e.preventDefault()
    if (!adminPin.trim()) { setAdminErr('PIN masih kosong. Isi PIN admin terlebih dahulu.'); return }
    setBusy(true)
    try {
      const hasil = await loginAdmin(adminPin, db)
      if (!hasil.ok) {
        // PIN belum diatur (instalasi baru / PIN seed lama): alihkan ke
        // layar pengaturan awal, bukan menampilkan "PIN salah".
        if (hasil.notSet) { setNeedsSetup(true); setAdminErr('Belum ada PIN admin di perangkat ini. Buat PIN admin Anda di bawah ini.'); return }
        setAdminErr(hasil.locked
          ? 'Terlalu banyak PIN salah. Coba lagi dalam 5 menit.'
          : 'PIN admin salah. Periksa kembali PIN Anda, atau ubah PIN di Pengaturan bila lupa.')
        return
      }
      setAdminErr('')
      if (hasil.mustChangePin) {
        setForceChange({ role: 'admin', oldPin: adminPin })
        return
      }
      toast({ title: 'Selamat datang kembali, Admin!' })
      logAction({ action: 'login', entity: 'sesi', entityId: 'admin', detail: 'Admin masuk ke aplikasi', before: null, after: { peran: 'admin' } })
      arahkan('admin')
    } catch (err) {
      setAdminErr(err.message)
    } finally { setBusy(false) }
  }

  const doPegawai = async e => {
    e.preventDefault()
    if (!empForm.username.trim() || !empForm.pin.trim()) {
      setEmpErr('Username dan PIN harus diisi keduanya.'); return
    }
    setBusy(true)
    try {
      const hasil = await loginPegawai(empForm.username, empForm.pin, db)
      if (!hasil || !hasil.ok) {
        setEmpErr(hasil?.locked
          ? 'Terlalu banyak PIN salah untuk username ini. Coba lagi dalam 5 menit.'
          : 'Username atau PIN tidak cocok dengan data pegawai. Coba lagi, atau minta admin mengatur akses login di menu Pegawai.')
        return
      }
      setEmpErr('')
      if (hasil.mustChangePin) {
        setForceChange({ role: 'pegawai', emp: hasil.emp, oldPin: empForm.pin })
        return
      }
      toast({ title: `Selamat datang, ${(hasil.emp.name || 'Pegawai').split(' ')[0]}!` })
      logAction({ action: 'login', entity: 'sesi', entityId: hasil.emp.id, detail: `${hasil.emp.name} (${hasil.emp.role || 'pegawai'}) masuk ke aplikasi`, before: null, after: { pegawai: hasil.emp.name, peran: hasil.emp.role || 'pegawai' } })
      arahkan('pegawai')
    } catch (err) {
      setEmpErr(err.message)
    } finally { setBusy(false) }
  }

  // Pengaturan awal (TK2-A1-F1): buat PIN admin pertama, lalu masuk.
  // Tidak butuh PIN lama — justru karena belum ada PIN di perangkat ini.
  const doSetupPin = async e => {
    e.preventDefault()
    if (!pinBaru.trim() || !pinKonfirmasi.trim()) { setPinErr('Isi PIN baru dan konfirmasinya.'); return }
    if (pinBaru !== pinKonfirmasi) { setPinErr('Konfirmasi PIN baru tidak cocok.'); return }
    if (!/^\d{4,6}$/.test(pinBaru.trim())) { setPinErr('PIN baru harus 4–6 angka.'); return }
    setBusy(true)
    try {
      const hasil = await setupAdminPin(db, pinBaru)
      if (!hasil.ok) { setPinErr(hasil.error); return }
      setPinErr('')
      await loginAdmin(pinBaru, db)
      logAction({ action: 'login', entity: 'sesi', entityId: 'admin', detail: 'Admin masuk ke aplikasi (setelah pengaturan awal PIN admin)', before: null, after: { peran: 'admin' } })
      toast({ title: 'PIN admin berhasil dibuat. Selamat datang, Admin!' })
      arahkan('admin')
    } catch (err) {
      setPinErr(err.message)
    } finally { setBusy(false) }
  }

  // Simpan PIN baru (wajib), lalu login ulang dengan PIN baru itu.
  const doGantiPinWajib = async e => {
    e.preventDefault()
    if (!pinBaru.trim() || !pinKonfirmasi.trim()) { setPinErr('Isi PIN baru dan konfirmasinya.'); return }
    if (pinBaru !== pinKonfirmasi) { setPinErr('Konfirmasi PIN baru tidak cocok.'); return }
    setBusy(true)
    try {
      const hasil = forceChange.role === 'admin'
        ? await changeAdminPin(db, forceChange.oldPin, pinBaru)
        : await changePegawaiPin(db, forceChange.emp.id, forceChange.oldPin, pinBaru)
      if (!hasil.ok) { setPinErr(hasil.error); return }
      setPinErr('')
      if (forceChange.role === 'admin') {
        await loginAdmin(pinBaru, db)
        logAction({ action: 'login', entity: 'sesi', entityId: 'admin', detail: 'Admin masuk ke aplikasi (setelah ganti PIN awal)', before: { pin: 'awal' }, after: { pin: 'diganti' } })
        toast({ title: 'PIN admin berhasil diganti. Selamat datang kembali, Admin!' })
        arahkan('admin')
      } else {
        const masuk = await loginPegawai(forceChange.emp.username, pinBaru, db)
        logAction({ action: 'login', entity: 'sesi', entityId: forceChange.emp.id, detail: `${forceChange.emp.name} masuk ke aplikasi (setelah ganti PIN awal)`, before: { pin: 'awal' }, after: { pin: 'diganti' } })
        toast({ title: `PIN berhasil diganti. Selamat datang, ${(masuk.emp.name || 'Pegawai').split(' ')[0]}!` })
        arahkan('pegawai')
      }
    } catch (err) {
      setPinErr(err.message)
    } finally { setBusy(false) }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md text-center mb-6">
        <div className="w-14 h-14 rounded-2xl bg-blue-600 grid place-items-center text-xl text-white font-bold mx-auto mb-3 shadow-lg">T</div>
        <h1 className="font-disp text-2xl font-extrabold text-slate-900">Toko<span className="text-blue-600">Kita</span></h1>
        <p className="text-[13px] text-slate-500 mt-1">Silakan pilih peran Anda untuk masuk.</p>
      </div>

      <div className="w-full max-w-md">
      {needsSetup ? (
        <form onSubmit={doSetupPin} className="bg-white rounded-2xl border border-blue-300 p-6 shadow-sm">
          <h2 className="font-disp font-bold text-[15px] mb-1 text-slate-900 flex items-center gap-2"><Icon as={KeyRound} size="md" className="text-blue-600" /> Pengaturan awal — buat PIN admin</h2>
          <p className="text-[12.5px] text-slate-500 mb-4">
            Belum ada PIN admin di perangkat ini. Buat PIN admin Anda sendiri (4–6 angka) — PIN ini hanya tersimpan di perangkat ini sebagai hash, dan hanya Anda yang tahu. Tidak ada PIN bawaan yang bisa dipakai orang lain.
          </p>
          {pinErr && <p className="text-[12.5px] text-red-600 font-semibold mb-3 flex items-start gap-1.5"><Icon as={CircleAlert} size="sm" className="mt-0.5 shrink-0"/>{pinErr}</p>}
          {adminErr && <p className="text-[12.5px] text-amber-700 font-semibold mb-3">{adminErr}</p>}
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-slate-700">PIN admin baru (4–6 angka)</Label>
              <Input type="password" inputMode="numeric" value={pinBaru} onChange={e => { setPinBaru(e.target.value); setPinErr('') }} placeholder="PIN baru" autoFocus autoComplete="new-password"/>
            </div>
            <div className="space-y-1.5">
              <Label className="text-slate-700">Konfirmasi PIN baru</Label>
              <Input type="password" inputMode="numeric" value={pinKonfirmasi} onChange={e => { setPinKonfirmasi(e.target.value); setPinErr('') }} placeholder="Ulangi PIN baru" autoComplete="new-password"/>
            </div>
            <Button type="submit" disabled={busy} className="w-full gap-2 bg-blue-600 hover:bg-blue-700 text-white"><Icon as={KeyRound} size="md"/> Simpan PIN &amp; masuk</Button>
          </div>
        </form>
      ) : forceChange ? (
        <form onSubmit={doGantiPinWajib} className="bg-white rounded-2xl border border-amber-300 p-6 shadow-sm">
          <h2 className="font-disp font-bold text-[15px] mb-1 text-slate-900 flex items-center gap-2"><Icon as={KeyRound} size="md" className="text-amber-600" /> Ganti PIN Anda</h2>
          <p className="text-[12.5px] text-slate-500 mb-4">
            {forceChange.role === 'admin'
              ? 'Anda diminta mengganti PIN admin sebelum bisa masuk.'
              : `PIN Anda (${forceChange.emp.name}) masih PIN awal dari admin. Demi keamanan, Anda wajib menggantinya sebelum bisa masuk.`}
          </p>
          {pinErr && <p className="text-[12.5px] text-red-600 font-semibold mb-3 flex items-start gap-1.5"><Icon as={CircleAlert} size="sm" className="mt-0.5 shrink-0"/>{pinErr}</p>}
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-slate-700">PIN baru (4–6 angka)</Label>
              <Input type="password" inputMode="numeric" value={pinBaru} onChange={e => { setPinBaru(e.target.value); setPinErr('') }} placeholder="PIN baru" autoFocus autoComplete="new-password"/>
            </div>
            <div className="space-y-1.5">
              <Label className="text-slate-700">Konfirmasi PIN baru</Label>
              <Input type="password" inputMode="numeric" value={pinKonfirmasi} onChange={e => { setPinKonfirmasi(e.target.value); setPinErr('') }} placeholder="Ulangi PIN baru" autoComplete="new-password"/>
            </div>
            <Button type="submit" disabled={busy} className="w-full gap-2 bg-blue-600 hover:bg-blue-700 text-white"><Icon as={KeyRound} size="md"/> Simpan PIN baru &amp; masuk</Button>
          </div>
        </form>
      ) : (
      <Tabs defaultValue="admin">
        <TabsList className="w-full grid grid-cols-2 mb-1">
          <TabsTrigger value="admin" className="gap-1.5"><Icon as={ShieldCheck} size="sm"/> Admin</TabsTrigger>
          <TabsTrigger value="karyawan" className="gap-1.5"><Icon as={KeyRound} size="sm"/> Karyawan</TabsTrigger>
        </TabsList>

        <TabsContent value="admin">
          <form onSubmit={doAdmin} className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
            <h2 className="font-disp font-bold text-[15px] mb-1 text-slate-900">Masuk sebagai Admin</h2>
            <p className="text-[12.5px] text-slate-500 mb-4">Akses penuh: kasir, inventori, laporan, pegawai, dan pengaturan toko.</p>
            {adminErr && <p className="text-[12.5px] text-red-600 font-semibold mb-3 flex items-start gap-1.5"><Icon as={CircleAlert} size="sm" className="mt-0.5 shrink-0"/>{adminErr}</p>}
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label className="text-slate-700">PIN Admin</Label>
                <Input type="password" inputMode="numeric" value={adminPin} onChange={e => { setAdminPin(e.target.value); setAdminErr('') }} placeholder="PIN admin" autoFocus autoComplete="current-password"/>
              </div>
              <Button type="submit" disabled={busy} className="w-full gap-2 bg-blue-600 hover:bg-blue-700 text-white"><Icon as={ShieldCheck} size="md"/> Masuk ke aplikasi</Button>
            </div>
          </form>
        </TabsContent>

        <TabsContent value="karyawan">
          <form onSubmit={doPegawai} className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
            <h2 className="font-disp font-bold text-[15px] mb-1 text-slate-900">Masuk sebagai Karyawan</h2>
            <p className="text-[12.5px] text-slate-500 mb-4">Anda bisa absen, lihat riwayat absensi dan slip gaji sendiri, serta mengatur profil dan PIN Anda.</p>
            {empErr && <p className="text-[12.5px] text-red-600 font-semibold mb-3 flex items-start gap-1.5"><Icon as={CircleAlert} size="sm" className="mt-0.5 shrink-0"/>{empErr}</p>}
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label className="text-slate-700">Username</Label>
                <Input value={empForm.username} onChange={e => { setEmpForm({ ...empForm, username: e.target.value }); setEmpErr('') }} placeholder="cth. rina" autoComplete="username"/>
              </div>
              <div className="space-y-1.5">
                <Label className="text-slate-700">PIN</Label>
                <Input type="password" inputMode="numeric" value={empForm.pin} onChange={e => { setEmpForm({ ...empForm, pin: e.target.value }); setEmpErr('') }} placeholder="PIN 4–6 angka" autoComplete="current-password"/>
              </div>
              <Button type="submit" disabled={busy} className="w-full gap-2 bg-blue-600 hover:bg-blue-700 text-white"><Icon as={KeyRound} size="md"/> Masuk untuk absen</Button>
            </div>
            <p className="text-[11.5px] text-slate-400 mt-3">Belum punya akses login? Minta admin mengaturnya di menu Pegawai.</p>
          </form>
        </TabsContent>
      </Tabs>
      )}
      </div>
    </div>
  )
}
