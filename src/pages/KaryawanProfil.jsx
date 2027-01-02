// Profil Saya — semua role staf bisa mengisi/mengubah data aman
// miliknya sendiri (foto profil, nama, HP, alamat, kontak darurat).
// Username buatan Admin tampil hanya-baca: hanya Admin yang bisa
// mengubahnya (menu Karyawan). Role/jabatan/cabang/gaji/status juga
// hanya-baca di sini dan dikunci server pada payload sinkron.
// PIN + sidik jari login tetap alur terpisah di Pengaturan Saya.
// Foto profil bukan data biometrik wajah (deskriptor absen terpisah).
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { loadDB, saveDB, rp } from '../lib/store.js'
import { getPegawaiSession } from '../lib/session.js'
import { employeeBranch } from '../lib/branches.js'
import { processProductPhotoFile } from '../lib/productPhoto.js'
import { buatIdCardCode, idCardCodeSah, idCardData } from '../lib/idCard.js'
import { IdCardView, IdCardPrintSheet, TombolCetakIdCard } from '../components/IdCard.jsx'
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/card.jsx'
import { Input } from '../components/ui/input.jsx'
import { Label } from '../components/ui/label.jsx'
import { Button } from '../components/ui/button.jsx'
import { TombolLihatTour } from '../components/Tour.jsx'
import { toast } from '../components/ui/use-toast.jsx'

const HP_RE = /^\+?[0-9][0-9\s-]{7,17}$/

export default function KaryawanProfil() {
  const [db, setDb] = useState(loadDB())
  const session = getPegawaiSession(db)
  const emp = db.employees.find(e => e.id === session?.employeeId) || null
  const [form, setForm] = useState(null)
  const [msg, setMsg] = useState('')
  const f = form || (emp ? {
    name: emp.name || '', photo: emp.photo || '', phone: emp.phone || '',
    address: emp.address || '', emergencyName: emp.emergencyName || '',
    emergencyPhone: emp.emergencyPhone || '', emergencyRelation: emp.emergencyRelation || '',
  } : null)

  if (!emp || !f) {
    return (
      <div className="p-4 md:p-7 max-w-xl mx-auto">
        <h1 className="text-xl font-semibold font-disp">Profil Saya</h1>
        <p className="text-sm text-muted-foreground mt-2">Sesi karyawan tidak ditemukan. Silakan login ulang lewat portal.</p>
      </div>
    )
  }
  const cabang = employeeBranch(db, emp)
  const kartu = idCardData(
    { ...db, employees: db.employees.map(e => e.id === emp.id ? { ...e, name: f.name, photo: f.photo } : e) },
    { ...emp, name: f.name, photo: f.photo },
  )

  const unggahFoto = async e => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const dataUrl = await processProductPhotoFile(file)
      setForm({ ...f, photo: dataUrl })
      setMsg('Foto profil siap — tekan Simpan Profil untuk menerapkannya.')
    } catch (err) { setMsg('Foto gagal diproses: ' + err.message) }
  }

  const simpan = e => {
    e.preventDefault()
    if (!f.name.trim()) { setMsg('Nama wajib diisi.'); return }
    if (f.phone && !HP_RE.test(f.phone.trim())) { setMsg('Nomor HP tidak valid — isi angka (boleh +62, spasi, tanda hubung).'); return }
    if (f.emergencyPhone && !HP_RE.test(f.emergencyPhone.trim())) { setMsg('HP kontak darurat tidak valid.'); return }
    // Simpan HANYA field aman milik sendiri di atas DB segar. Username,
    // role, cabang, gaji, status, PIN, sidik jari tidak disentuh —
    // server juga mengunci field itu pada payload sinkron non-admin.
    const fresh = loadDB()
    const saya = fresh.employees.find(x => x.id === emp.id)
    if (!saya) { setMsg('Data karyawan tidak ditemukan. Login ulang.'); return }
    const next = {
      ...fresh,
      employees: fresh.employees.map(x => x.id === emp.id ? {
        ...x,
        name: f.name.trim(), photo: f.photo || '', phone: f.phone.trim(),
        address: f.address.trim(), emergencyName: f.emergencyName.trim(),
        emergencyPhone: f.emergencyPhone.trim(), emergencyRelation: f.emergencyRelation.trim(),
        ...(idCardCodeSah(x.idCardCode) ? {} : { idCardCode: buatIdCardCode() }),
      } : x),
    }
    saveDB(next); setDb(next); setForm(null)
    setMsg('')
    toast({ title: 'Profil tersimpan', description: 'ID Card memakai nama/foto terbaru.' })
  }

  return (
    <div className="p-4 md:p-7 max-w-xl mx-auto space-y-5">
      <div>
        <h1 className="text-xl md:text-2xl font-semibold font-disp">Profil Saya</h1>
        <p className="text-sm text-muted-foreground">Isi data Anda sendiri. Username, jabatan, cabang, dan gaji hanya bisa diubah Admin.</p>
      </div>
      {msg && <div className="card p-3.5 text-[13px] font-semibold">{msg}</div>}
      <Card>
        <CardHeader><CardTitle className="text-base">Data saya</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={simpan} className="space-y-4">
            <div className="flex items-center gap-3">
              {f.photo
                ? <img src={f.photo} alt="Foto profil" className="h-20 w-16 rounded-xl border border-border object-cover" />
                : <span className="flex h-20 w-16 items-center justify-center rounded-xl border border-border bg-muted/40 text-lg font-bold">{(f.name || '?').slice(0, 2).toUpperCase()}</span>}
              <div className="flex flex-col gap-1.5">
                <label className="cursor-pointer rounded-lg border border-border px-3 py-1.5 text-[13px] font-semibold text-center">
                  {f.photo ? 'Ganti foto profil' : 'Unggah foto profil'}
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={unggahFoto} />
                </label>
                {f.photo && <Button type="button" size="sm" variant="outline" onClick={() => setForm({ ...f, photo: '' })}>Hapus foto</Button>}
                <span className="text-[11px] text-muted-foreground">Foto tampil di ID Card. Bukan data biometrik wajah.</span>
              </div>
            </div>
            <div>
              <Label htmlFor="profil-nama">Nama lengkap / tampilan</Label>
              <Input id="profil-nama" value={f.name} onChange={e => setForm({ ...f, name: e.target.value })} required />
            </div>
            <div>
              <Label htmlFor="profil-username">Username (dibuat Admin)</Label>
              <Input id="profil-username" value={emp.username || ''} readOnly disabled className="bg-muted/30" aria-describedby="profil-username-note" />
              <p id="profil-username-note" className="text-[11px] text-muted-foreground mt-1">Username hanya bisa diubah oleh Admin di menu Karyawan.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label>Jabatan / role</Label>
                <Input value={emp.role || '—'} readOnly disabled className="bg-muted/30" />
              </div>
              <div>
                <Label>Cabang</Label>
                <Input value={cabang?.name || 'Belum ditetapkan Admin'} readOnly disabled className="bg-muted/30" />
              </div>
              <div>
                <Label>Gaji pokok</Label>
                <Input value={emp.baseSalary > 0 ? rp(emp.baseSalary) : '—'} readOnly disabled className="bg-muted/30" />
              </div>
              <div>
                <Label>Status</Label>
                <Input value={emp.active === false ? 'Nonaktif' : 'Aktif'} readOnly disabled className="bg-muted/30" />
              </div>
            </div>
            <div>
              <Label htmlFor="profil-hp">Nomor HP</Label>
              <Input id="profil-hp" value={f.phone} onChange={e => setForm({ ...f, phone: e.target.value })} placeholder="cth. 0812-3456-7890" inputMode="tel" autoComplete="tel" />
            </div>
            <div>
              <Label htmlFor="profil-alamat">Alamat</Label>
              <Input id="profil-alamat" value={f.address} onChange={e => setForm({ ...f, address: e.target.value })} placeholder="Alamat tinggal" />
            </div>
            <div>
              <Label htmlFor="profil-darurat-nama">Kontak darurat (nama)</Label>
              <Input id="profil-darurat-nama" value={f.emergencyName} onChange={e => setForm({ ...f, emergencyName: e.target.value })} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="profil-darurat-hp">Kontak darurat (HP)</Label>
                <Input id="profil-darurat-hp" value={f.emergencyPhone} onChange={e => setForm({ ...f, emergencyPhone: e.target.value })} inputMode="tel" />
              </div>
              <div>
                <Label htmlFor="profil-darurat-hubungan">Hubungan</Label>
                <Input id="profil-darurat-hubungan" value={f.emergencyRelation} onChange={e => setForm({ ...f, emergencyRelation: e.target.value })} placeholder="cth. Ibu / Suami / Istri" />
              </div>
            </div>
            <Button type="submit" className="w-full">Simpan Profil</Button>
          </form>
          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3 mt-4">
            <p className="min-w-0 flex-1 text-[13px] text-muted-foreground">Mau mengulang pengenalan menu karyawan?</p>
            <TombolLihatTour peran="karyawan" />
          </div>
          <p className="text-[12px] text-muted-foreground pt-2 border-t border-border mt-3">
            PIN dan sidik jari login diatur terpisah di{' '}
            <Link to="/karyawan/pengaturan" className="font-semibold text-primary underline underline-offset-2">Pengaturan Saya →</Link>
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">ID Card Saya</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="overflow-x-auto pb-1">
            {kartu.id
              ? <IdCardView data={kartu} />
              : <p className="text-[13px] text-muted-foreground">Kode ID belum dibuat — tekan Simpan Profil, kode acak dibuat otomatis, lalu kartu bisa dicetak.</p>}
          </div>
          {kartu.id && <TombolCetakIdCard />}
          <p className="text-[11px] text-muted-foreground">Barcode hanya pengenal ID — bukan alat login/absen. <Link to="/karyawan/id-card" className="font-semibold text-primary underline underline-offset-2">Buka halaman ID Card Saya →</Link></p>
        </CardContent>
      </Card>
      {kartu.id && <IdCardPrintSheet cards={[kartu]} />}
    </div>
  )
}
