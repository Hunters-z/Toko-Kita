// Portal login satu pintu (/portal, 2026-12-18): satu form username + PIN,
// atau sidik jari perangkat terdaftar (2027-01-01, diperiksa server).
// Username admin WAJIB diisi dan bisa diganti di menu Karyawan supaya
// tidak mudah ditebak; username kosong tidak pernah dianggap admin.
// Username karyawan -> /karyawan/absen. /login lama dialihkan
// ke /portal di App.jsx.
// Gaya Penna: sapaan 'Anda', pesan spesifik, error bahasa awam + saran.
//
// KEAMANAN PIN (TK2-A1-F1, 2026-12-03): TIDAK ADA PIN default/seed.
// Instalasi baru belum punya PIN admin — halaman ini menampilkan layar
// pengaturan awal untuk membuat PIN admin sendiri (setupAdminPin), bukan
// login dengan PIN yang sudah diketahui publik. Form ganti PIN wajib hanya
// muncul bila PIN sudah diatur pengguna sendiri sebelumnya (karyawan yang
// PIN awalnya dari admin). Nilai PIN apa pun TIDAK PERNAH ditampilkan di
// halaman ini — hanya disebut "PIN awal".
import { useState, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { loadDB } from '../lib/store.js'
import { loginAdmin, loginPegawai, getSession, migrateLegacyPins, adminPinIsSet, setupAdminPin, changeAdminPin, changePegawaiPin, adminUsername, buatSesiAdmin, buatSesiPegawai } from '../lib/session.js'
import { getDataMode, getBackendConfig, syncNow, loginCloudOtomatis, loginTursoOtomatis, loginFirebaseOtomatis, loginMysqlOtomatis, loginSidikOtomatis } from '../lib/db.js'
import { assertionSidikLogin, verifikasiSidikLoginLokal, daftarSidikLoginPerangkat, sidikJariDidukung } from '../lib/sidikJari.js'
import { logAction } from '../lib/audit.js'
import { Icon } from '@/components/ui/icon.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Label } from '@/components/ui/label.jsx'
import { toast } from '@/components/ui/use-toast.jsx'
import { ShieldCheck, CircleAlert, KeyRound, Store, Fingerprint } from 'lucide-react'

export default function Login() {
  const [form, setForm] = useState({ username: '', pin: '' })
  const [err, setErr] = useState('')
  // Form ganti PIN wajib (dipakai bila login berhasil tapi PIN masih wajib
  // diganti — kini hanya karyawan dengan PIN awal dari admin).
  // { role:'admin', oldPin } atau { role:'pegawai', emp, oldPin }.
  const [forceChange, setForceChange] = useState(null)
  const [pinBaru, setPinBaru] = useState('')
  const [pinKonfirmasi, setPinKonfirmasi] = useState('')
  const [pinErr, setPinErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [sidikPerangkat] = useState(() => (sidikJariDidukung() ? daftarSidikLoginPerangkat() : []))
  const nav = useNavigate()
  const loc = useLocation()
  const db = loadDB()
  // Pengaturan awal (TK2-A1-F1): true bila belum ada PIN admin yang diatur
  // pengguna sendiri. Dicek ulang setelah migrasi jalan (migrasi bisa
  // mengubah status: PIN plaintext lama -> hash seed -> tetap butuh setup;
  // PIN plaintext pilihan pengguna -> hash -> login biasa).
  const [needsSetup, setNeedsSetup] = useState(() => !adminPinIsSet(db))
  const mode = getBackendConfig().adapter !== 'local' ? 'cloud' : 'local'

  // Migrasi sekali jalan: PIN plaintext lama diubah jadi hash (tanpa login).
  useEffect(() => {
    migrateLegacyPins(db)
      .then(async () => {
        if (!adminPinIsSet(loadDB()) && getDataMode() === 'cloud') {
          try { await syncNow() } catch {}
        }
        let setup = !adminPinIsSet(loadDB())
        if (setup) {
          try {
            const cfg = getBackendConfig()
            if (cfg.adapter === 'mysql' && cfg.mysql?.apiUrl) {
              const { mysqlTerisi } = await import('../lib/adapters/mysql.js')
              if (await mysqlTerisi(cfg.mysql.apiUrl)) setup = false // server MySQL punya admin
            } else {
              const { statusCloud } = await import('../lib/adapters/cloud.js')
              const { statusTurso } = await import('../lib/adapters/turso.js')
              const { statusFirebase } = await import('../lib/adapters/firebase.js')
              if (await statusCloud() || await statusTurso() || await statusFirebase()) setup = false // cloud punya admin
            }
          } catch {}
        }
        setNeedsSetup(setup)
      })
      .catch(() => {})
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const arahkan = peran => {
    const ada = getSession(db)
    const dari = loc.state?.dari
    if (peran === 'admin') nav(dari && dari.startsWith('/admin') ? dari : '/admin', { replace: true })
    else nav(dari && dari.startsWith('/karyawan') ? dari : '/karyawan/absen', { replace: true })
  }

  const doAdmin = async pin => {
    setBusy(true)
    try {
      const hasil = await loginAdmin(pin, loadDB(), form.username)
      if (!hasil.ok) {
        // PIN belum diatur (instalasi baru / PIN seed lama): alihkan ke
        // layar pengaturan awal, bukan menampilkan "PIN salah".
        if (hasil.notSet) { setNeedsSetup(true); setErr('Belum ada PIN admin di perangkat ini. Buat PIN admin Anda di bawah ini.'); return }
        setErr(hasil.locked
          ? 'Terlalu banyak percobaan salah. Coba lagi dalam 5 menit.'
          : 'Username atau PIN tidak cocok. Periksa kembali.')
        return
      }
      setErr('')
      if (hasil.mustChangePin) {
        setForceChange({ role: 'admin', oldPin: pin })
        return
      }
      toast({ title: 'Berhasil masuk sebagai Admin' })
      logAction({ action: 'login', entity: 'sesi', entityId: 'admin', detail: 'Admin masuk ke aplikasi', before: null, after: { peran: 'admin' } })
      arahkan('admin')
    } catch (e) {
      setErr(e.message)
    } finally { setBusy(false) }
  }

  const doPegawai = async (username, pin) => {
    setBusy(true)
    try {
      const hasil = await loginPegawai(username, pin, loadDB())
      if (!hasil || !hasil.ok) {
        setErr(hasil?.locked
          ? 'Terlalu banyak PIN salah untuk username ini. Coba lagi dalam 5 menit.'
          : 'Username atau PIN tidak cocok. Periksa kembali, atau minta admin mengatur akses login di menu Karyawan.')
        return
      }
      setErr('')
      if (hasil.mustChangePin) {
        setForceChange({ role: 'pegawai', emp: hasil.emp, oldPin: pin })
        return
      }
      toast({ title: `Berhasil masuk sebagai ${(hasil.emp.name || 'Karyawan').split(' ')[0]}` })
      logAction({ action: 'login', entity: 'sesi', entityId: hasil.emp.id, detail: `${hasil.emp.name} (${hasil.emp.role || 'pegawai'}) masuk ke aplikasi`, before: null, after: { pegawai: hasil.emp.name, peran: hasil.emp.role || 'pegawai' } })
      arahkan('pegawai')
    } catch (e) {
      setErr(e.message)
    } finally { setBusy(false) }
  }

  // Satu pintu: deteksi peran dari username. Username admin (wajib,
  // bisa diganti) -> admin, username lain -> karyawan. Tidak ada fallback silang (PIN admin tidak
  // membuka akun karyawan dan sebaliknya) supaya deteksi tidak ambigu.
  const doPortal = async e => {
    e.preventDefault()
    const username = form.username.trim().toLowerCase()
    if (!username) { setErr('Username wajib diisi. Admin memakai username admin yang diatur di menu Karyawan.'); return }
    if (!form.pin.trim()) { setErr('PIN masih kosong. Isi PIN Anda terlebih dahulu.'); return }
    // Perangkat baru: PIN diverifikasi server (Supabase otomatis atau
    // server MySQL sendiri bila itu backend terkonfigurasi) dan data
    // diadopsi otomatis — tanpa isi kunci apa pun, tanpa tarik manual.
    // Gagal server tidak menghalangi login lokal yang sudah ada.
    try {
      const cfg = getBackendConfig()
      if (cfg.adapter === 'mysql' && cfg.mysql?.apiUrl) await loginMysqlOtomatis(form.username, form.pin)
      else if (cfg.adapter === 'turso') await loginTursoOtomatis(form.username, form.pin)
      else if (cfg.adapter === 'firebase') await loginFirebaseOtomatis(form.username, form.pin)
      else if (!(await loginCloudOtomatis(form.username, form.pin))) {
        if (!(await loginTursoOtomatis(form.username, form.pin))) await loginFirebaseOtomatis(form.username, form.pin)
      }
    } catch {}
    if (username === adminUsername(loadDB())) return doAdmin(form.pin)
    return doPegawai(form.username, form.pin)
  }

  // Login sidik jari perangkat terdaftar. Mode cloud: tantangan +
  // pemeriksaan tanda tangan di server, token diterbitkan server.
  // Tanpa cloud terkonfigurasi: periksa di perangkat ini terhadap
  // data lokal. Server menolak tidak jatuh ke lokal.
  const doSidik = async () => {
    setBusy(true); setErr('')
    try {
      const credIds = sidikPerangkat.map(x => x.credId)
      const hasil = await loginSidikOtomatis(challenge => assertionSidikLogin(challenge, credIds))
      if (hasil) {
        if (hasil.peran === 'admin') { buatSesiAdmin(); toast({ title: 'Berhasil masuk sebagai Admin' }); arahkan('admin') }
        else { buatSesiPegawai(hasil.employeeId); toast({ title: `Berhasil masuk sebagai ${(hasil.nama || 'Karyawan').split(' ')[0]}` }); arahkan('pegawai') }
        logAction({ action: 'login', entity: 'sesi', entityId: hasil.peran === 'admin' ? 'admin' : hasil.employeeId, detail: 'Masuk dengan sidik jari perangkat terdaftar', before: null, after: { peran: hasil.peran, cara: 'sidik-jari' } })
        return
      }
      const challenge = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
      const payload = await assertionSidikLogin(challenge, credIds)
      const pemilik = await verifikasiSidikLoginLokal(loadDB(), challenge, payload)
      if (!pemilik) { setErr('Sidik jari tidak dikenal di perangkat ini. Masuk dengan username dan PIN, lalu daftarkan sidik jari di Pengaturan.'); return }
      if (pemilik.peran === 'admin') { buatSesiAdmin(); toast({ title: 'Berhasil masuk sebagai Admin' }); arahkan('admin') }
      else { buatSesiPegawai(pemilik.id); toast({ title: `Berhasil masuk sebagai ${(pemilik.emp.name || 'Karyawan').split(' ')[0]}` }); arahkan('pegawai') }
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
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
      toast({ title: 'PIN admin berhasil dibuat' })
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
        toast({ title: 'PIN admin berhasil diganti' })
        arahkan('admin')
      } else {
        const masuk = await loginPegawai(forceChange.emp.username, pinBaru, db)
        logAction({ action: 'login', entity: 'sesi', entityId: forceChange.emp.id, detail: `${forceChange.emp.name} masuk ke aplikasi (setelah ganti PIN awal)`, before: { pin: 'awal' }, after: { pin: 'diganti' } })
        toast({ title: `PIN berhasil diganti. Berhasil masuk sebagai ${(masuk.emp.name || 'Karyawan').split(' ')[0]}!` })
        arahkan('pegawai')
      }
    } catch (err) {
      setPinErr(err.message)
    } finally { setBusy(false) }
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md text-center mb-6">
        <img src={db.settings?.logo || '/favicon.svg'} alt="Logo Toko-Kita" className="w-14 h-14 rounded-xl object-contain mx-auto mb-3 shadow-lg" />
        <h1 className="font-disp text-2xl font-semibold text-foreground">Toko-<span className="text-blue-600 dark:text-blue-400">Kita</span></h1>
        <p className="text-[13px] text-muted-foreground mt-1">Masuk lewat satu pintu — admin dan karyawan terdeteksi otomatis.</p>
      </div>

      <div className="w-full max-w-md">
{needsSetup ? (
        <form onSubmit={doSetupPin} className="bg-card text-card-foreground rounded-xl border border-blue-300 dark:border-blue-800 p-6 shadow-sm">
          <h2 className="font-disp font-semibold text-[14px] mb-1 text-foreground flex items-center gap-2"><Icon as={KeyRound} size="md" className="text-blue-600 dark:text-blue-400" /> Pengaturan awal — buat PIN admin</h2>
          <p className="text-[12px] text-muted-foreground mb-4">
            {mode === 'cloud' ? 'Cloud belum punya PIN admin. Buat PIN admin (4–6 angka) — hash-nya tersimpan di cloud dan berlaku di semua perangkat yang terhubung.' : 'Belum ada PIN admin di perangkat ini. Buat PIN admin Anda sendiri (4–6 angka). Menghubungkan cloud dilakukan sesudah masuk, di Pengaturan admin → Backend Data.'}
          </p>
          {pinErr && <p className="text-[12px] text-red-600 dark:text-red-400 font-semibold mb-3 flex items-start gap-1.5"><Icon as={CircleAlert} size="sm" className="mt-0.5 shrink-0"/>{pinErr}</p>}
          {err && <p className="text-[12px] text-amber-700 dark:text-amber-400 font-semibold mb-3">{err}</p>}
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>PIN admin baru (4–6 angka)</Label>
              <Input type="password" inputMode="numeric" value={pinBaru} onChange={e => { setPinBaru(e.target.value); setPinErr('') }} placeholder="PIN baru" autoFocus autoComplete="new-password"/>
            </div>
            <div className="space-y-1.5">
              <Label>Konfirmasi PIN baru</Label>
              <Input type="password" inputMode="numeric" value={pinKonfirmasi} onChange={e => { setPinKonfirmasi(e.target.value); setPinErr('') }} placeholder="Ulangi PIN baru" autoComplete="new-password"/>
            </div>
            <Button type="submit" disabled={busy} className="w-full gap-2 bg-blue-600 hover:bg-blue-700 text-white"><Icon as={KeyRound} size="md"/> Simpan PIN &amp; masuk</Button>
          </div>
        </form>
      ) : forceChange ? (
        <form onSubmit={doGantiPinWajib} className="bg-card text-card-foreground rounded-xl border border-amber-300 dark:border-amber-800 p-6 shadow-sm">
          <h2 className="font-disp font-semibold text-[14px] mb-1 text-foreground flex items-center gap-2"><Icon as={KeyRound} size="md" className="text-amber-600" /> Ganti PIN Anda</h2>
          <p className="text-[12px] text-muted-foreground mb-4">
            {forceChange.role === 'admin'
              ? 'Anda diminta mengganti PIN admin sebelum bisa masuk.'
              : `PIN Anda (${forceChange.emp.name}) masih PIN awal dari admin. Demi keamanan, Anda wajib menggantinya sebelum bisa masuk.`}
          </p>
          {pinErr && <p className="text-[12px] text-red-600 dark:text-red-400 font-semibold mb-3 flex items-start gap-1.5"><Icon as={CircleAlert} size="sm" className="mt-0.5 shrink-0"/>{pinErr}</p>}
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>PIN baru (4–6 angka)</Label>
              <Input type="password" inputMode="numeric" value={pinBaru} onChange={e => { setPinBaru(e.target.value); setPinErr('') }} placeholder="PIN baru" autoFocus autoComplete="new-password"/>
            </div>
            <div className="space-y-1.5">
              <Label>Konfirmasi PIN baru</Label>
              <Input type="password" inputMode="numeric" value={pinKonfirmasi} onChange={e => { setPinKonfirmasi(e.target.value); setPinErr('') }} placeholder="Ulangi PIN baru" autoComplete="new-password"/>
            </div>
            <Button type="submit" disabled={busy} className="w-full gap-2 bg-blue-600 hover:bg-blue-700 text-white"><Icon as={KeyRound} size="md"/> Simpan PIN baru &amp; masuk</Button>
          </div>
        </form>
      ) : (
      <>
      <form onSubmit={doPortal} className="bg-card text-card-foreground rounded-xl border border-border p-6 shadow-sm">
        <h2 className="font-disp font-semibold text-[14px] mb-1 text-foreground flex items-center gap-2"><Icon as={ShieldCheck} size="md" className="text-blue-600 dark:text-blue-400" /> Masuk ke Toko-Kita</h2>
        <p className="text-[12px] text-muted-foreground mb-4">Admin membuka menu admin, karyawan membuka menu karyawan — terdeteksi otomatis dari akun Anda.</p>
        {err && <p className="text-[12px] text-red-600 dark:text-red-400 font-semibold mb-3 flex items-start gap-1.5"><Icon as={CircleAlert} size="sm" className="mt-0.5 shrink-0"/>{err}</p>}
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Username</Label>
            <Input value={form.username} onChange={e => { setForm({ ...form, username: e.target.value }); setErr('') }} placeholder="Username admin atau karyawan" autoFocus autoComplete="username"/>
            <p className="text-[11px] text-muted-foreground">Username admin wajib diisi dan bisa diganti di menu Karyawan supaya tidak mudah ditebak. Karyawan: isi username dari admin.</p>
          </div>
          <div className="space-y-1.5">
            <Label>PIN</Label>
            <Input type="password" inputMode="numeric" value={form.pin} onChange={e => { setForm({ ...form, pin: e.target.value }); setErr('') }} placeholder="PIN 4–6 angka" autoComplete="current-password"/>
          </div>
          <Button type="submit" disabled={busy} className="w-full gap-2 bg-blue-600 hover:bg-blue-700 text-white"><Icon as={KeyRound} size="md"/> Masuk</Button>
          {sidikPerangkat.length > 0 && (
            <Button type="button" variant="outline" disabled={busy} onClick={doSidik} className="w-full gap-2"><Icon as={Fingerprint} size="md"/> Masuk dengan sidik jari{sidikPerangkat[0]?.nama ? ` (${sidikPerangkat.map(x => x.nama).filter(Boolean).join(', ')})` : ''}</Button>
          )}
        </div>
        <p className="text-[11px] text-muted-foreground mt-3">Belum punya akses login karyawan? Minta admin mengaturnya di menu Karyawan.</p>
        <p className="text-[11px] mt-2 font-semibold " >{mode === 'cloud' ? <span className="text-emerald-700 dark:text-emerald-400">Mode cloud — lokal hanya cache offline.</span> : <span className="text-amber-700 dark:text-amber-400">Mode lokal — data hanya di perangkat ini. Cloud dihubungkan di Pengaturan admin → Backend Data.</span>}</p>
      </form>
      <p className="text-center mt-4"><a href="/" className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"><Icon as={Store} size="sm"/> Kembali ke toko online</a></p>
      </>
      )}
      </div>
    </div>
  )
}
