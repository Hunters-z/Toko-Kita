// Dialog ambil foto: kamera getUserMedia + fallback upload file.
// Dipakai untuk pendaftaran wajah pegawai (menu Pegawai) dan selfie absen.
// Bila prop cekWajah diberikan, foto dicek dulu sebelum disimpan:
//   - cocok  -> onSubmit(foto, hasil) lalu dialog menutup.
//   - gagal  -> dialog tetap terbuka, tampilkan pesan; bila prop
//     onSimpanGagal ada, pengguna bisa menyimpan foto itu sebagai bahan
//     verifikasi manual admin.
import { useState, useEffect, useRef } from 'react'
import { kompresFoto } from '../lib/absen.js'
import { Icon } from '@/components/ui/icon.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog.jsx'
import { Camera, ScanFace, Upload, RefreshCw } from 'lucide-react'

export default function FaceCaptureDialog({ open, onOpenChange, title, description, cekWajah, onSubmit, onSimpanGagal }) {
  const [stream, setStream] = useState(null)
  const [err, setErr] = useState('')
  const [shot, setShot] = useState(null)
  const [foto, setFoto] = useState(null) // foto terkompres dari percobaan terakhir
  const [gagal, setGagal] = useState(null) // hasil cekWajah yang tidak cocok
  const [busy, setBusy] = useState('')
  const videoRef = useRef(null)

  // Pasang stream ke elemen <video> SETELAH ia ter-mount (2026-11-30).
  // Sebelumnya startCam() memasang srcObject langsung setelah setStream —
  // tapi <video> baru di-render bila `stream` truthy, jadi saat itu
  // videoRef.current masih null dan srcObject TIDAK PERNAH dipasang:
  // video hitam dan "Ambil foto" diam-diam batal (videoWidth 0).
  useEffect(() => {
    const v = videoRef.current
    if (stream && v) {
      v.srcObject = stream
      v.play().catch(() => {})
    }
  }, [stream])

  const startCam = async () => {
    setErr(''); setShot(null); setFoto(null); setGagal(null)
    if (!navigator.mediaDevices?.getUserMedia) {
      setErr('Perangkat ini tidak mendukung kamera browser. Silakan unggah foto sebagai gantinya.')
      return
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false })
      setStream(s) // <video> dipasang srcObject-nya oleh useEffect di atas
    } catch (e) {
      if (e.name === 'NotAllowedError') setErr('Izin kamera ditolak. Izinkan kamera untuk situs ini di pengaturan browser, atau unggah foto.')
      else if (e.name === 'NotFoundError') setErr('Kamera tidak ditemukan di perangkat ini. Silakan unggah foto.')
      else setErr('Kamera tidak bisa dibuka. Tutup aplikasi lain yang memakai kamera, atau unggah foto.')
    }
  }
  const stopCam = () => { stream?.getTracks().forEach(t => t.stop()); setStream(null) }
  const capture = () => {
    const v = videoRef.current
    if (!v || !v.videoWidth) return
    const c = document.createElement('canvas')
    c.width = v.videoWidth; c.height = v.videoHeight
    c.getContext('2d').drawImage(v, 0, 0)
    setShot(c.toDataURL('image/jpeg', 0.9))
    stopCam()
  }
  const pilihFile = async e => {
    const f = e.target.files?.[0]; if (!f) return
    setErr(''); setGagal(null)
    try { setShot(await kompresFoto(f)) } catch (err) { setErr(err.message) }
  }
  const ulang = () => { setShot(null); setFoto(null); setGagal(null); setErr(''); startCam() }
  const kirim = async () => {
    if (!shot || busy) return
    setBusy(cekWajah ? 'Memverifikasi wajah…' : 'Menyimpan…')
    setErr('')
    try {
      const terkompres = await kompresFoto(shot)
      setFoto(terkompres)
      if (cekWajah) {
        const hasil = await cekWajah(terkompres)
        if (!hasil?.cocok) { setGagal(hasil); setBusy(''); return }
        await onSubmit(terkompres, hasil)
      } else {
        await onSubmit(terkompres, null)
      }
      setShot(null); setFoto(null); setGagal(null); setErr('')
      onOpenChange(false)
    } catch (err) {
      setErr(err?.message || 'Foto tidak bisa diproses. Coba ambil ulang.')
    } finally { setBusy('') }
  }
  const simpanManual = async () => {
    if (!foto || !onSimpanGagal) return
    setBusy('Menyimpan…')
    try {
      await onSimpanGagal(foto, gagal)
      setShot(null); setFoto(null); setGagal(null); setErr('')
      onOpenChange(false)
    } catch (err) { setErr(err?.message || 'Gagal menyimpan.') } finally { setBusy('') }
  }
  const tutup = o => { if (!o) { stopCam(); setShot(null); setFoto(null); setGagal(null); setErr(''); setBusy('') } onOpenChange(o) }

  return (
    <Dialog open={open} onOpenChange={tutup}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Icon as={ScanFace} size="md" className="text-hero" /> {title}</DialogTitle>
          <DialogDescription>{description || 'Seluruh wajah terlihat jelas di foto. Foto tersimpan sebagai bukti kehadiran di perangkat ini.'}</DialogDescription>
        </DialogHeader>
        {err && <p className="text-[12.5px] text-coral font-semibold">{err}</p>}
        {gagal && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5">
            <p className="text-[12.5px] text-amber-800 font-semibold">Absen ditolak — {gagal.pesan}</p>
            {onSimpanGagal && <p className="text-[12px] text-amber-700 mt-1">Foto ini bisa disimpan supaya admin memeriksanya secara manual.</p>}
          </div>
        )}
        {shot ? (
          <div className="space-y-3">
            <img src={shot} alt="Pratinjau foto wajah" className="rounded-xl w-full max-h-72 object-cover border border-line" />
            <div className="flex gap-2 flex-wrap">
              <Button variant="outline" className="flex-1 gap-2" onClick={ulang} disabled={!!busy}><Icon as={RefreshCw} size="md" /> Ambil ulang</Button>
              {gagal && onSimpanGagal
                ? <Button variant="outline" className="flex-1" onClick={simpanManual} disabled={!!busy}>Simpan untuk verifikasi manual</Button>
                : <Button className="flex-1" onClick={kirim} disabled={!!busy}>{busy || 'Pakai foto ini'}</Button>}
            </div>
          </div>
        ) : stream ? (
          <div className="space-y-3">
            <video ref={videoRef} playsInline muted className="rounded-xl w-full max-h-72 object-cover border border-line bg-black" />
            <div className="flex gap-2">
              <Button className="flex-1 gap-2" onClick={capture}><Icon as={Camera} size="md" /> Ambil foto</Button>
              <Button variant="outline" onClick={stopCam}>Matikan kamera</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="h-40 rounded-xl border-2 border-dashed border-line grid place-items-center text-muted-foreground text-[13px] text-center px-6">
              Kamera belum menyala. Tekan "Nyalakan kamera", atau unggah foto dari galeri bila kamera tidak tersedia.
            </div>
            <div className="flex flex-wrap gap-2">
              <Button className="flex-1 gap-2" onClick={startCam}><Icon as={Camera} size="md" /> Nyalakan kamera</Button>
              <label className="inline-flex items-center gap-2 rounded-full border border-line px-4 py-2 text-[13px] font-semibold cursor-pointer hover:bg-card2">
                <Icon as={Upload} size="md" strokeWidth={1.5} /> Unggah foto
                <input type="file" accept="image/*" capture="user" className="hidden" onChange={pilihFile} />
              </label>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
