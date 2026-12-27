// Scanner Barcode menggunakan Kamera (html5-qrcode / ZXing, jalan offline
// setelah install) + fallback input manual + scan dari gambar/file.
// Dipakai semua kolom pencarian: hasil scan masuk ke state pencarian halaman
// lewat onScan — persis seperti ketikan manual.
import { useState, useEffect, useRef } from 'react'
import { terapkanAsalTombol } from '../lib/motion.js'
import { createPortal } from 'react-dom'
import { Html5Qrcode } from 'html5-qrcode'
import { Button } from '@/components/ui/button.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { ScanBarcode, X, RefreshCw, AlertCircle, ImagePlus } from 'lucide-react'
import { Input } from '@/components/ui/input.jsx'

export function BarcodeScannerModal({ onScan, onClose }) {
  const videoRef = useRef(null)
  const scannerRef = useRef(null)
  const fileRef = useRef(null)
  const [error, setError] = useState('')
  const [fileError, setFileError] = useState('')
  const [manual, setManual] = useState('')
  const [facingMode, setFacingMode] = useState('environment') // kamera belakang HP
  const [cameraOn, setCameraOn] = useState(false)
  const doneRef = useRef(false) // sekali scan -> tutup, jangan dobel

  const finish = (code) => {
    if (doneRef.current) return
    doneRef.current = true
    stopCamera()
    onScan(code)
    onClose()
  }

  const stopCamera = async () => {
    const s = scannerRef.current
    if (!s) return
    try {
      if (s.isScanning) await s.stop()
    } catch { /* sudah berhenti */ }
    try { s.clear() } catch { /* abaikan */ }
  }

  const startCamera = async () => {
    setError('')
    setCameraOn(false)
    await stopCamera()
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError('Kamera tidak didukung pada browser ini. Gunakan input manual atau scan dari gambar di bawah.')
      return
    }
    let scanner = scannerRef.current
    if (!scanner) {
      scanner = new Html5Qrcode('tk-barcode-reader')
      scannerRef.current = scanner
    }
    try {
      await scanner.start(
        { facingMode },
        { fps: 10, qrbox: { width: 250, height: 150 } },
        (decodedText) => { if (decodedText) finish(decodedText) },
        () => { /* frame tanpa barcode — abaikan */ },
      )
      setCameraOn(true)
    } catch (err) {
      const name = err?.name || ''
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        setError('Izin kamera ditolak. Izinkan akses kamera di pengaturan browser, atau gunakan input manual / scan dari gambar di bawah.')
      } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
        setError('Kamera tidak ditemukan di perangkat ini. Gunakan input manual atau scan dari gambar di bawah.')
      } else {
        setError('Kamera tidak bisa dibuka (' + (err?.message || name || 'kesalahan tidak dikenal') + '). Gunakan input manual atau scan dari gambar di bawah.')
      }
    }
  }

  useEffect(() => {
    // Jangan langsung buka keyboard di HP: lepas fokus kolom pencarian di
    // belakang modal; keyboard baru muncul bila kolom manual diketuk.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    doneRef.current = false
    startCamera()
    return () => { stopCamera() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facingMode])

  const flipCamera = () => {
    setFacingMode(prev => prev === 'environment' ? 'user' : 'environment')
  }

  const handleManualSubmit = (e) => {
    e.preventDefault()
    if (manual.trim()) finish(manual.trim())
  }

  const handleFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setFileError('')
    let scanner = scannerRef.current
    if (!scanner) {
      scanner = new Html5Qrcode('tk-barcode-reader')
      scannerRef.current = scanner
    }
    try {
      // Berhentikan kamera dulu bila sedang jalan (scanFile butuh scanner menganggur)
      if (scanner.isScanning) { try { await scanner.stop() } catch { /* abaikan */ } }
      const decoded = await scanner.scanFile(file, true)
      if (decoded) finish(decoded)
    } catch {
      setFileError('Barcode tidak terbaca dari gambar ini. Coba foto yang lebih jelas, atau ketik kodenya manual di bawah.')
    }
  }

  // Portal ke body: modal harus selalu di tengah layar dan di atas
  // navbar bawah (z-40) serta command palette (z-[60]), tidak boleh
  // terjebak transform/overflow leluhur halaman.
  return createPortal(
    <div className="motion-fade fixed inset-0 bg-black/70 z-[80] flex items-center justify-center p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Scan Barcode Kamera">
      <div ref={(node) => { if (node) terapkanAsalTombol(node) }} className="motion-pop card max-w-sm w-full max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 space-y-4 bg-card text-card-foreground relative rounded-xl shadow-pop">
        <div className="flex justify-between items-center border-b border-line pb-3">
          <h3 className="font-disp font-semibold text-sm flex items-center gap-2 text-foreground">
            <Icon as={ScanBarcode} size="md" className="text-hero"/> Scan Barcode Kamera
          </h3>
          <Button variant="ghost" size="icon" onClick={() => { stopCamera(); onClose() }} className="h-8 w-8 rounded-full text-muted-foreground">
            <Icon as={X} size="sm"/>
          </Button>
        </div>

        {/* Camera Preview Area */}
        <div className="aspect-square bg-slate-950 rounded-xl relative overflow-hidden flex items-center justify-center text-white border border-line">
          <div id="tk-barcode-reader" ref={videoRef} className="w-full h-full [&_video]:w-full [&_video]:h-full [&_video]:object-cover" />
          {error ? (
            <div className="absolute inset-0 p-4 text-center space-y-2 flex flex-col items-center justify-center bg-slate-950">
              <Icon as={AlertCircle} size="xl" className="text-coral mx-auto"/>
              <p className="text-xs text-slate-300 leading-relaxed">{error}</p>
            </div>
          ) : (
            <>
              <div className="absolute inset-6 border-2 border-dashed border-hero rounded-lg flex flex-col items-center justify-between p-3 pointer-events-none">
                <span className="text-[11px] bg-black/60 px-2 py-0.5 rounded text-white font-medium">Arahkan Barcode ke Kotak Ini</span>
                <div className="w-full h-0.5 bg-hero/80 animate-pulse"/>
                <span className="text-[11px] text-slate-300">{cameraOn ? 'Auto Scan Aktif' : 'Menyalakan kamera…'}</span>
              </div>
              <Button variant="ghost" size="icon"
                onClick={flipCamera}
                className="absolute top-2 right-2 h-8 w-8 bg-black/50 hover:bg-black/80 rounded-full text-white backdrop-blur-md"
                title="Ganti Kamera"
              >
                <Icon as={RefreshCw} size="xs"/>
              </Button>
            </>
          )}
        </div>

        {/* Scan dari gambar (cadangan bila kamera tidak bisa) */}
        <div className="space-y-1">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFile} aria-label="Pilih gambar barcode" />
          <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} className="w-full gap-1.5 text-xs">
            <Icon as={ImagePlus} size="sm" /> Scan dari gambar / file
          </Button>
          {fileError && <p className="text-[11px] text-coral leading-relaxed">{fileError}</p>}
        </div>

        {/* Manual Input Fallback */}
        <form onSubmit={handleManualSubmit} className="space-y-2">
          <div className="flex gap-2">
            <Input
              type="text"
              placeholder="Atau ketik/scan manual..."
              value={manual}
              onChange={e => setManual(e.target.value)}
              className="flex-1 min-w-0 text-xs bg-card2"
            />
            <Button type="submit" size="sm" className="rounded-xl text-xs px-3">OK</Button>
          </div>
          <p className="text-[11px] text-muted-foreground text-center">Mendukung kamera HP Android/iOS & scanner fisik USB/Bluetooth.</p>
        </form>
      </div>
    </div>,
    document.body,
  )
}
