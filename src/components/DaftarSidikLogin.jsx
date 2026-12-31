// Pendaftaran sidik jari untuk LOGIN portal (2027-01-01).
// Dipakai Pengaturan (admin) dan Pengaturan Saya (karyawan) sesudah
// login PIN. Absensi tetap hanya wajah. Kunci privat tetap di
// perangkat; yang disimpan hanya kunci publik lewat onSimpan.
import { useEffect, useState } from 'react'
import { Fingerprint } from 'lucide-react'
import { Icon } from '@/components/ui/icon.jsx'
import { Button } from '@/components/ui/button.jsx'
import { toast } from '@/components/ui/use-toast.jsx'
import { daftarkanSidikJari, adaSensorPerangkat, catatSidikLoginPerangkat, hapusSidikLoginPerangkat } from '../lib/sidikJari.js'
import { logAction } from '../lib/audit.js'

export default function DaftarSidikLogin({ akun, peran, onSimpan, onReset }) {
  const [adaSensor, setAdaSensor] = useState(false)
  const [sibuk, setSibuk] = useState(false)
  useEffect(() => { adaSensorPerangkat().then(setAdaSensor) }, [])
  const creds = akun?.sidikJariCreds || []

  const daftar = async () => {
    setSibuk(true)
    try {
      const cred = await daftarkanSidikJari(akun)
      onSimpan(cred)
      catatSidikLoginPerangkat({ credId: cred.id, peran, nama: akun.name })
      logAction({
        action: 'ubah', entity: 'sesi', entityId: String(akun.id),
        detail: `Sidik jari perangkat didaftarkan untuk login portal ${akun.name} (${cred.label})`,
        before: null, after: { peran, perangkat: cred.label },
      })
      toast({ title: `Sidik jari perangkat ini terdaftar untuk login portal ${akun.name}.` })
    } catch (err) {
      toast({ title: err.message })
    } finally { setSibuk(false) }
  }

  const reset = () => {
    if (!confirm(`Hapus semua sidik jari login terdaftar ${akun.name}? Ia harus mendaftarkan ulang perangkatnya untuk login portal dengan sidik jari.`)) return
    creds.forEach(c => hapusSidikLoginPerangkat(c.id))
    onReset()
    toast({ title: 'Sidik jari login dihapus. Login berikutnya pakai username dan PIN.' })
  }

  return (
    <div className="space-y-2">
      <p className="text-[12px] text-muted-foreground">
        Sidik jari untuk login portal. Daftarkan sesudah login PIN di perangkat ini;
        kunci privat tetap di perangkat dan server memeriksa tanda tangan saat login.
        Absensi tetap hanya verifikasi wajah + GPS.
        {creds.length > 0 && <> Terdaftar: <b className="text-foreground">{creds.length} perangkat</b>.</>}
      </p>
      {adaSensor ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={sibuk} onClick={daftar} className="gap-2">
            <Icon as={Fingerprint} size="md" /> {creds.length ? 'Daftarkan sidik jari perangkat ini juga' : 'Daftarkan sidik jari perangkat ini'}
          </Button>
          {creds.length > 0 && (
            <Button type="button" variant="outline" disabled={sibuk} onClick={reset} className="gap-2 text-red-600 border-red-200 hover:bg-red-50">
              Reset sidik jari login
            </Button>
          )}
        </div>
      ) : (
        <p className="text-[12px] text-muted-foreground">Perangkat/browser ini tidak punya sensor sidik jari atau kunci layar yang bisa dipakai untuk login portal.</p>
      )}
    </div>
  )
}
