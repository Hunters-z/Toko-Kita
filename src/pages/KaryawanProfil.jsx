// Halaman Profil Saya Karyawan — hanya tampil identitas (read-only).
// Ganti PIN dan tampilan pindah ke Pengaturan Saya (/karyawan/pengaturan),
// karyawan murni (2026-12-10). Form ganti PIN lama di sini dihapus karena
// membandingkan PIN plaintext dengan PIN tersimpan yang sudah di-hash
// (selalu "PIN Lama salah" setelah login pertama) dan menyimpan PIN baru
// sebagai plaintext — ganti PIN kini memakai changePegawaiPin di Pengaturan.
import { Link } from 'react-router-dom'
import { loadDB } from '../lib/store.js'
import { getPegawaiSession } from '../lib/session.js'
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/card.jsx'
import { Input } from '../components/ui/input.jsx'
import { Label } from '../components/ui/label.jsx'
import { TombolLihatTour } from '../components/Tour.jsx'

export default function KaryawanProfil() {
  const db = loadDB()
  const session = getPegawaiSession(db)
  const emp = db.employees.find(e => e.id === session?.employeeId) || {}

  return (
    <div className="p-4 md:p-7 max-w-xl mx-auto space-y-5">
      <div>
        <h1 className="text-xl md:text-2xl font-semibold font-disp">Profil Karyawan</h1>
        <p className="text-sm text-muted-foreground">Informasi akun Anda.</p>
      </div>
      <Card>
        <CardHeader><CardTitle className="text-base">Identitas Anda</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label>Nama Lengkap</Label>
            <Input value={emp.name || ''} disabled className="bg-muted/30" />
          </div>
          <div>
            <Label>Username (untuk login)</Label>
            <Input value={emp.username || ''} disabled className="bg-muted/30" />
          </div>
          <div>
            <Label>Jabatan</Label>
            <Input value={emp.role || ''} disabled className="bg-muted/30" />
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
            <p className="min-w-0 flex-1 text-[13px] text-muted-foreground">Mau mengulang pengenalan menu karyawan?</p>
            <TombolLihatTour peran="karyawan" />
          </div>
          <p className="text-[12px] text-muted-foreground pt-2 border-t border-border">
            Untuk mengganti PIN akses atau tampilan, buka{' '}
            <Link to="/karyawan/pengaturan" className="font-semibold text-primary underline underline-offset-2">Pengaturan Saya →</Link>
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
