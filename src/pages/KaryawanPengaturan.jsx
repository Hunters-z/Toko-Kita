// Halaman Pengaturan Saya (Karyawan) — karyawan murni (2026-12-10).
// Isinya hanya yang menyangkut karyawan itu sendiri: ganti PIN akses dan
// tampilan (mode gelap/terang). Tidak ada pengaturan toko di sini —
// pengaturan toko tetap hanya untuk admin di /admin/pengaturan.
//
// Ganti PIN memakai changePegawaiPin (session.js, hash-aware): form lama di
// Profil membandingkan PIN plaintext dengan PIN tersimpan yang sudah
// di-hash, sehingga selalu "PIN Lama salah" setelah login pertama, dan
// menyimpan PIN baru sebagai plaintext (lalu dipaksa ganti lagi di login
// berikutnya). Jangan kembalikan logika lama itu.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Sun, Moon } from 'lucide-react'
import { loadDB, saveDB } from '../lib/store.js'
import DaftarSidikLogin from '../components/DaftarSidikLogin.jsx'
import { getPegawaiSession, changePegawaiPin } from '../lib/session.js'
import { getTheme, applyTheme, gantiTemaDenganReveal } from '../lib/theme.js'
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/card.jsx'
import { Button } from '../components/ui/button.jsx'
import { Input } from '../components/ui/input.jsx'
import { Label } from '../components/ui/label.jsx'
import { toast } from '../components/ui/use-toast.jsx'

export default function KaryawanPengaturan() {
  const db = loadDB()
  const session = getPegawaiSession(db)
  const emp = db.employees.find(e => e.id === session?.employeeId) || {}
  const [pinLama, setPinLama] = useState('')
  const [pinBaru, setPinBaru] = useState('')
  const [pinMsg, setPinMsg] = useState('')
  const [pinBusy, setPinBusy] = useState(false)
  const [theme, setTheme] = useState(() => getTheme())

  const gantiPin = async e => {
    e.preventDefault()
    setPinMsg('')
    if (!/^\d{4,6}$/.test(pinBaru.trim())) { setPinMsg('PIN baru harus 4–6 angka.'); return }
    setPinBusy(true)
    try {
      const fresh = loadDB()
      const hasil = await changePegawaiPin(fresh, emp.id, pinLama, pinBaru)
      if (!hasil.ok) { setPinMsg(hasil.error || 'Gagal mengganti PIN.'); return }
      toast({ title: 'PIN akses berhasil diganti.' })
      setPinLama('')
      setPinBaru('')
    } catch (err) {
      setPinMsg(err.message)
    } finally { setPinBusy(false) }
  }

  const gantiTema = (mode, e) => {
    gantiTemaDenganReveal(mode, e, () => { setTheme(mode); applyTheme(mode) })
  }

  return (
    <div className="p-4 md:p-7 max-w-xl mx-auto space-y-5">
      <div>
        <h1 className="text-xl md:text-2xl font-semibold font-disp">Pengaturan Saya</h1>
        <p className="text-sm text-muted-foreground">
          PIN akses, sidik jari login, dan tampilan — hanya berlaku untuk akun dan perangkat ini.
          {emp.name ? ` Masuk sebagai ${emp.name}.` : ''}
        </p>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Ganti PIN Akses</CardTitle></CardHeader>
        <CardContent>
          {!emp.pin ? (
            <p className="text-[13px] text-muted-foreground">Anda belum punya PIN. Minta admin mengaturnya di menu Karyawan.</p>
          ) : (
            <form onSubmit={gantiPin} className="space-y-4">
              <div>
                <Label>PIN Lama</Label>
                <Input type="password" inputMode="numeric" maxLength={6} value={pinLama} onChange={e => { setPinLama(e.target.value); setPinMsg('') }} placeholder="••••" autoComplete="current-password" />
              </div>
              <div>
                <Label>PIN Baru (4-6 angka)</Label>
                <Input type="password" inputMode="numeric" maxLength={6} value={pinBaru} onChange={e => { setPinBaru(e.target.value); setPinMsg('') }} placeholder="••••" autoComplete="new-password" />
              </div>
              {pinMsg && <p className="text-[12px] text-red-600 font-semibold">{pinMsg}</p>}
              <Button type="submit" disabled={pinBusy} className="w-full bg-primary text-primary-foreground hover:bg-primary/90">{pinBusy ? 'Menyimpan…' : 'Simpan PIN Baru'}</Button>
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Sidik Jari Login</CardTitle></CardHeader>
        <CardContent>
          <DaftarSidikLogin
            akun={emp}
            peran="pegawai"
            onSimpan={cred => {
              const fresh = loadDB()
              saveDB({ ...fresh, employees: fresh.employees.map(x => x.id === emp.id
                ? { ...x, sidikJariCreds: [...(x.sidikJariCreds || []), cred].slice(-5) } : x) })
            }}
            onReset={() => {
              const fresh = loadDB()
              saveDB({ ...fresh, employees: fresh.employees.map(x => x.id === emp.id ? { ...x, sidikJariCreds: [] } : x) })
            }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Tampilan</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          <div className="flex gap-2">
            <Button type="button" variant={theme === 'light' ? 'default' : 'outline'} onClick={e => gantiTema('light', e)} className="flex-1 gap-2"><Sun size={16} /> Terang</Button>
            <Button type="button" variant={theme === 'dark' ? 'default' : 'outline'} onClick={e => gantiTema('dark', e)} className="flex-1 gap-2"><Moon size={16} /> Gelap</Button>
          </div>
          <p className="text-[12px] text-muted-foreground">Mode tampilan hanya berlaku di perangkat ini.</p>
        </CardContent>
      </Card>

      <p className="text-[12px] text-muted-foreground">
        Data pribadi (foto, nama, HP, alamat, kontak darurat) bisa Anda isi di Profil Saya.
        Username, jabatan, cabang, dan gaji hanya bisa diubah Admin.{' '}
        <Link to="/karyawan/profil" className="font-semibold text-primary underline underline-offset-2">Profil Saya →</Link>{' '}
        <Link to="/karyawan/id-card" className="font-semibold text-primary underline underline-offset-2">ID Card Saya →</Link>
      </p>
    </div>
  )
}
