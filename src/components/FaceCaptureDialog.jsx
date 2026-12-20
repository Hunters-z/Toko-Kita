// Dialog ambil foto: HANYA kamera langsung getUserMedia (tanpa unggah file —
// foto galeri bisa dipalsukan, perintah paduka 2026-12-20).
// Dipakai untuk pendaftaran wajah karyawan (menu Karyawan) dan selfie absen.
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
import { Camera, ScanFace, RefreshCw } from 'lucide-react'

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
      setErr('Perangkat ini tidak mendukung kamera browser. Absen wajah wajib kamera langsung.')
      return
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false })
      setStream(s) // <video> dipasang srcObject-nya oleh useEffect di atas
    } catch (e) {
      if (e.name === 'NotAllowedError') setErr('Izin kamera ditolak. Izinkan kamera untuk situs ini di pengaturan browser lalu coba lagi.')
      else if (e.name === 'NotFoundError') setErr('Kamera tidak ditemukan di perangkat ini. Absen wajah wajib kamera langsung.')
      else setErr('Kamera tidak bisa dibuka. Tutup aplikasi lain yang memakai kamera lalu coba lagi.')
    }
  }
  const stopCam = () => { stream?.getTracks().forEach(t => t.stop()); setStream(null) }
  const capture = () => {
    const v = videoRef.current
    if (!v || !v.videoWidth) return
    const c = document.createElement('canvas')
    c.width = v.videoWidth; c.height = v.videoHeight
    const ctx = c.getContext('2d')
    // Mirror seperti cermin (pratinjau + hasil foto sama-sama terbalik),
    // pendaftaran & verifikasi memakai jalur ini jadi tetap konsisten.
    ctx.translate(c.width, 0); ctx.scale(-1, 1); ctx.drawImage(v, 0, 0)
    setShot(c.toDataURL('image/jpeg', 0.9))
    stopCam()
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
        {err && <p className="text-[12px] text-coral font-semibold">{err}</p>}
        {gagal && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5">
            <p className="text-[12px] text-amber-800 font-semibold">Absen ditolak — {gagal.pesan}</p>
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
            <video ref={videoRef} playsInline muted className="rounded-xl w-full max-h-72 object-cover border border-line bg-black -scale-x-100" />
            <div className="flex gap-2">
              <Button className="flex-1 gap-2" onClick={capture}><Icon as={Camera} size="md" /> Ambil foto</Button>
              <Button variant="outline" onClick={stopCam}>Matikan kamera</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="h-40 rounded-xl border-2 border-dashed border-line grid place-items-center text-muted-foreground text-[13px] text-center px-6">
              Kamera belum menyala. Tekan "Nyalakan kamera" — foto wajib diambil langsung, tidak bisa unggah dari galeri.
            </div>
            <div className="flex flex-wrap gap-2">
              <Button className="flex-1 gap-2" onClick={startCam}><Icon as={Camera} size="md" /> Nyalakan kamera</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
