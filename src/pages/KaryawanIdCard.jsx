// ID Card Saya — hanya kartu sesi karyawan sendiri. Parameter URL
// (?id=...) sengaja diabaikan: tidak ada cara melihat/mencetak kartu
// orang lain dari halaman ini. Cetak orang lain/massal hanya Admin
// utama di menu Karyawan. Barcode hanya kode ID acak yang bisa
// diganti (dicabut) — bukan PIN/token/login, tidak bisa login/absen.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { loadDB, saveDB } from '../lib/store.js'
import { getPegawaiSession } from '../lib/session.js'
import { buatIdCardCode, idCardCodeSah, idCardData } from '../lib/idCard.js'
import { IdCardView, IdCardPrintSheet, TombolCetakIdCard } from '../components/IdCard.jsx'
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/card.jsx'
import { Button } from '../components/ui/button.jsx'
import { toast } from '../components/ui/use-toast.jsx'

export default function KaryawanIdCard() {
  const [db, setDb] = useState(loadDB())
  const session = getPegawaiSession(db)
  const emp = db.employees.find(e => e.id === session?.employeeId) || null

  if (!emp) {
    return (
      <div className="p-4 md:p-7 max-w-xl mx-auto">
        <h1 className="text-xl font-semibold font-disp">ID Card Saya</h1>
        <p className="text-sm text-muted-foreground mt-2">Sesi karyawan tidak ditemukan. Silakan login ulang lewat portal.</p>
      </div>
    )
  }
  const kartu = idCardData(db, emp)

  const buatAtauGantiKode = ganti => {
    if (ganti) return // ganti kode hanya Admin utama
    const fresh = loadDB()
    if (!fresh.employees.some(e => e.id === emp.id)) return
    const next = {
      ...fresh,
      employees: fresh.employees.map(e => e.id === emp.id ? { ...e, idCardCode: buatIdCardCode() } : e),
    }
    saveDB(next); setDb(next)
    toast({ title: ganti ? 'Kode ID diganti' : 'Kode ID dibuat', description: 'Cetak ulang kartu Anda.' })
  }

  return (
    <div className="p-4 md:p-7 max-w-xl mx-auto space-y-5">
      <div>
        <h1 className="text-xl md:text-2xl font-semibold font-disp">ID Card Saya</h1>
        <p className="text-sm text-muted-foreground">Kartu identitas staf Anda — ukuran CR80 (85,6 × 54 mm), siap cetak / simpan PDF.</p>
      </div>
      <Card>
        <CardHeader><CardTitle className="text-base">Pratinjau (persis hasil cetak)</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="overflow-x-auto pb-1">
            {kartu.id
              ? <IdCardView data={kartu} />
              : <p className="text-[13px] text-muted-foreground">Kode ID Anda belum dibuat. Buat kode acak dulu, lalu kartu bisa dicetak.</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {kartu.id
              ? <TombolCetakIdCard />
              : <Button size="sm" onClick={() => buatAtauGantiKode(false)}>Buat kode ID saya</Button>}
            {kartu.id && (
              <span className="text-[12px] text-muted-foreground self-center">Ganti/cabut kode ID hanya lewat Admin utama.</span>
            )}
            <Button size="sm" variant="outline" asChild>
              <Link to="/karyawan/profil">Ubah foto/nama di Profil Saya</Link>
            </Button>
          </div>
          <ul className="text-[12px] text-muted-foreground space-y-1 list-disc pl-4">
            <li>Barcode hanya mengkodekan kode ID acak di kartu — bukan PIN, password, token, atau username.</li>
            <li>Kartu ini tidak bisa dipakai login atau absen; absen tetap wajah + GPS, login tetap username + PIN / sidik jari.</li>
            <li>Nama/foto mengikuti Profil Saya terbaru. Jabatan dan cabang ditetapkan Admin.</li>
            <li>Cetak memakai dialog browser: pilih printer, atau &ldquo;Simpan sebagai PDF&rdquo;. Kertas A4, skala 100%.</li>
          </ul>
        </CardContent>
      </Card>
      {kartu.id && <IdCardPrintSheet cards={[kartu]} />}
    </div>
  )
}
