import { useEffect, useState } from 'react'
import { Download, Share, SquarePlus, X } from 'lucide-react'
import { Button } from '@/components/ui/button.jsx'
import {
  getDeferredPrompt, clearDeferredPrompt, isStandalone, isIos,
  getUpdateRegistration, applyPwaUpdate,
} from '../lib/pwa.js'

// Tombol install PWA. Tempatnya: header etalase (di samping tema/Akun Saya)
// dan topbar admin/karyawan (di samping tema/Buka Kasir) — terlihat saat
// orang memang sedang memakai aplikasi, bukan banner melayang yang menutupi
// isi. Sembunyi bila sudah terinstall; di iOS (tanpa prompt otomatis)
// tombol membuka petunjuk "Bagikan -> Tambah ke Layar Utama".
export default function InstallPwaButton({ className = '', labelClassName = 'hidden sm:inline' }) {
  const [bisaInstall, setBisaInstall] = useState(() => !!getDeferredPrompt())
  const [terinstall, setTerinstall] = useState(() => isStandalone())
  const [petunjukIos, setPetunjukIos] = useState(false)
  const ios = isIos()

  useEffect(() => {
    const onInstallable = () => setBisaInstall(true)
    const onInstalled = () => { setTerinstall(true); setBisaInstall(false) }
    window.addEventListener('tk:pwa-installable', onInstallable)
    window.addEventListener('tk:pwa-installed', onInstalled)
    return () => {
      window.removeEventListener('tk:pwa-installable', onInstallable)
      window.removeEventListener('tk:pwa-installed', onInstalled)
    }
  }, [])

  if (terinstall || (!bisaInstall && !ios)) return null

  const onClick = async () => {
    const prompt = getDeferredPrompt()
    if (!prompt) { setPetunjukIos(true); return }
    try {
      await prompt.prompt()
      const pilihan = await prompt.userChoice
      if (pilihan?.outcome === 'accepted') setTerinstall(true)
    } catch { /* pengguna membatalkan */ }
    clearDeferredPrompt()
    setBisaInstall(false)
  }

  return (
    <>
      <Button
        variant="outline"
        onClick={onClick}
        className={`h-9 w-9 shrink-0 gap-2 px-0 text-sm font-medium sm:w-auto sm:px-2.5 ${className}`}
        title="Install aplikasi Toko-Kita"
        aria-label="Install aplikasi Toko-Kita"
      >
        <Download className="h-4 w-4" />
        <span className={labelClassName}>Install</span>
      </Button>
      {petunjukIos && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/50 p-4 sm:items-center" role="dialog" aria-modal="true" aria-label="Cara install di iPhone">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 text-slate-900 shadow-xl dark:bg-slate-900 dark:text-white">
            <div className="mb-3 flex items-start justify-between gap-3">
              <h2 className="text-base font-semibold">Install Toko-Kita</h2>
              <button onClick={() => setPetunjukIos(false)} aria-label="Tutup" className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="h-4 w-4" />
              </button>
            </div>
            <ol className="space-y-3 text-sm leading-relaxed">
              <li className="flex gap-2.5">
                <Share className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                <span>Ketuk tombol <strong>Bagikan</strong> di Safari.</span>
              </li>
              <li className="flex gap-2.5">
                <SquarePlus className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                <span>Pilih <strong>Tambah ke Layar Utama</strong>, lalu ketuk <strong>Tambah</strong>.</span>
              </li>
            </ol>
            <Button onClick={() => setPetunjukIos(false)} className="mt-5 h-10 w-full bg-blue-600 hover:bg-blue-700">Mengerti</Button>
          </div>
        </div>
      )}
    </>
  )
}

// Pemberitahuan versi baru: SW baru tidak langsung mengambil alih (tab kasir
// yang sedang terbuka tidak kehilangan aset lama); pengguna memilih kapan
// memuat ulang.
export function PwaUpdateBanner() {
  const [adaUpdate, setAdaUpdate] = useState(() => !!getUpdateRegistration())
  const [ditutup, setDitutup] = useState(false)
  useEffect(() => {
    const onUpdate = () => setAdaUpdate(true)
    window.addEventListener('tk:pwa-update', onUpdate)
    return () => window.removeEventListener('tk:pwa-update', onUpdate)
  }, [])
  if (!adaUpdate || ditutup) return null
  return (
    <div className="fixed bottom-4 left-1/2 z-[70] flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center gap-3 rounded-2xl bg-slate-900 px-4 py-3 text-white shadow-xl dark:bg-white dark:text-slate-900" role="status">
      <p className="min-w-0 flex-1 text-sm">Versi baru Toko-Kita tersedia.</p>
      <Button size="sm" onClick={applyPwaUpdate} className="shrink-0 bg-blue-600 hover:bg-blue-700">Muat ulang</Button>
      <button onClick={() => setDitutup(true)} aria-label="Tutup pemberitahuan" className="shrink-0 rounded-lg p-1 opacity-70 hover:opacity-100">
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}
