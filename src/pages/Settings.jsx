import { useState, useRef } from 'react'
import { loadDB, saveDB, resetDB, ppnRateOf, formatPpnRate } from '../lib/store.js'
import { logAction } from '../lib/audit.js'
import { changeAdminPin, adminMustChangePin } from '../lib/session.js'
import { getSyncStatus, syncGas, testGasConnection, loginGas, getGasSessionInfo, clearGasToken } from '../lib/gas-adapter.js'
import { getBackendConfig, setBackendConfig, getSyncStatus as getDbSyncStatus, syncNow, testBackend, stripCredentialsForExport, preserveLocalCredentials, ringkasStatusSinkron, pesanGagalHasilSinkron, hubungkanSupabase, setDataMode } from '../lib/db.js'
import { getPricelists, saveList, KEYS as CRM_KEYS } from '../lib/crm.js'
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/card.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { Settings as SettingsIcon, Download, Upload, MapPin, Database, RefreshCw, CheckCircle2, KeyRound, ShieldAlert, Globe, Store, UtensilsCrossed, Printer, Copy } from 'lucide-react'
import { AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from '../components/ui/alert-dialog.jsx'
import { Button } from '../components/ui/button.jsx'
import { Input } from '../components/ui/input.jsx'
import { Badge } from '../components/ui/badge.jsx'
import { ambilLokasi, fmtJarak } from '../lib/absen.js'
import { processLogoFile } from '../lib/logo.js'
import { adaVariabelTerenkripsi, simpanVariabelTerenkripsi, bukaVariabelTerenkripsi, hapusVariabelTerenkripsi, samarkan, variabelDiMemori } from '../lib/variabelCloud.js'
import { toast } from '../components/ui/use-toast.jsx'
// Isi supabase/schema.sql sebagai teks (Vite ?raw) untuk tombol "Salin SQL".
import schemaSql from '../../supabase/schema.sql?raw'

export default function Settings() {
  const [db, setDb] = useState(loadDB())
  // Mode Usaha staged (2026-11-29): klik mode hanya menandai pilihan
  // sementara + parameternya; mode BENAR-BENAR berubah hanya setelah
  // "Simpan pilihan". Selama belum disimpan, menu/fitur tetap mengikuti
  // mode lama (set() tidak dipanggil, event tk:settings tidak dikirim).
  const [pendingMode, setPendingMode] = useState(null) // null = tidak ada pilihan tertunda
  const [pendingParams, setPendingParams] = useState({})
  const MODE_NAMA = { retail: 'Retail', cafe: 'Cafe / Restoran', percetakan: 'Percetakan', rental: 'Sewa / Rental' }
  const modeAktif = db.settings?.businessMode || 'retail'
  const modeTampil = pendingMode ?? modeAktif
  const [msg, setMsg] = useState('')
  const [geoMsg, setGeoMsg] = useState('')
  // Form ganti PIN admin (PIN disimpan sebagai hash SHA-256, lihat session.js).
  const [pinLama, setPinLama] = useState('')
  const [pinBaru, setPinBaru] = useState('')
  const [pinKonfirmasi, setPinKonfirmasi] = useState('')
  const [pinMsg, setPinMsg] = useState('')
  const [pinBusy, setPinBusy] = useState(false)
  // Status sinkron Google Sheets yang nyata (tanggal + jumlah baris terakhir).
  const [syncStatus, setSyncStatus] = useState(getSyncStatus())
  const [syncBusy, setSyncBusy] = useState(false)
  const [syncMsg, setSyncMsg] = useState('')
  // Sesi GAS (N1, 2026-11-29): sinkron butuh token sesi admin Web App GAS
  // (12 jam). PIN hanya dipakai sekali saat "Hubungkan" — tokennya yang
  // disimpan (localStorage tk_gas_token), PIN tidak pernah disimpan.
  const [gasPin, setGasPin] = useState('')
  const [gasLoginBusy, setGasLoginBusy] = useState(false)
  const [gasLoginMsg, setGasLoginMsg] = useState('')
  const [gasSession, setGasSession] = useState(getGasSessionInfo())
  // Backend data (localStorage key tk_db_backend, bukan db.settings — lihat lib/db.js).
  const [backendCfg, setBackendCfg] = useState(getBackendConfig())
  // Mode backend eksklusif (2026-12-10): sinkron data GAS/Sheets hanya jalan
  // bila backend aktif = Lokal. Bila Supabase/MySQL aktif, HANYA tombol
  // Sinkronkan yang nonaktif supaya data Sheets tidak menabrak
  // Supabase/MySQL — Hubungkan + Uji Koneksi tetap aktif, dan unggah foto
  // ke Drive tetap jalan di backend apa pun (pengecualian foto).
  const gasNonaktif = backendCfg.adapter !== 'local'
  const gasNonaktifPesan = 'Sinkron data Sheets nonaktif karena backend ' + (backendCfg.adapter === 'supabase' ? 'Supabase' : backendCfg.adapter === 'mysql' ? 'MySQL' : backendCfg.adapter) + ' aktif — hanya satu backend data yang jalan. Login GAS dan unggah foto ke Drive tetap bisa dipakai. Ganti Backend Data ke Lokal untuk memakai sinkron Sheets lagi.'
  const [dbSyncStatus, setDbSyncStatus] = useState(getDbSyncStatus())
  const [dbTestBusy, setDbTestBusy] = useState(false)
  const [dbTestMsg, setDbTestMsg] = useState('')
  const [dbTestOk, setDbTestOk] = useState(false)
  const [copySqlMsg, setCopySqlMsg] = useState('')
  const [varUrl, setVarUrl] = useState('')
  const [varKey, setVarKey] = useState('')
  const [varPin, setVarPin] = useState('')
  const [varMsg, setVarMsg] = useState('')
  const [varAda, setVarAda] = useState(() => adaVariabelTerenkripsi())
  const [varTerbuka, setVarTerbuka] = useState(() => variabelDiMemori())
  const [dbSyncBusy, setDbSyncBusy] = useState(false)
  const [dbSyncMsg, setDbSyncMsg] = useState('')
  // Status jujur: belum pernah sinkron (error bawaan null) dan status sisa
  // backend lain tidak boleh tampil sebagai "Sinkron terakhir berhasil".
  const dbStatusRingkas = ringkasStatusSinkron(dbSyncStatus, backendCfg.adapter)
  // Daftar Harga / pricelist (2026-12-10): penyesuaian % terhadap harga
  // ecer (setelah diskon produk). Disimpan di localStorage tk_pricelists —
  // per perangkat, TIDAK ikut sinkron Supabase/MySQL/GAS (koleksi terpisah
  // dari DB utama). Disimpan saat field kehilangan fokus / tambah / hapus.
  const [pricelists, setPricelists] = useState(() => getPricelists())
  const simpanPricelists = next => { setPricelists(next); saveList(CRM_KEYS.pricelists, next) }
  // Foto Profil Admin (2026-12-10): diproses seperti logo (maks 512px,
  // < ~200 KB) lalu disimpan di settings.adminPhoto — tampil di sidebar
  // sebagai ganti huruf awal; ikut backup JSON, tidak ikut sinkron Sheets.
  const adminPhotoInputRef = useRef(null)
  const unggahFotoAdmin = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const dataUrl = await processLogoFile(file)
      set('adminPhoto', dataUrl)
      toast({ title: 'Foto profil admin disimpan', description: `Ukuran foto ${Math.round(dataUrl.length / 1024)} KB — tampil di sidebar.` })
    } catch (err) {
      toast({ title: 'Foto gagal disimpan', description: err.message, variant: 'destructive' })
    }
  }
  const hapusFotoAdmin = () => {
    set('adminPhoto', '')
    toast({ title: 'Foto profil dihapus', description: 'Kembali memakai huruf awal nama.' })
  }
  // Input file restore (2026-11-29): exportJson/importJson sudah ada tapi
  // tidak pernah terpasang di UI — tombol backup/pulihkan tidak ada di
  // halaman ini, jadi restore tidak bisa dipakai sama sekali. Dipasang di
  // kartu "Backup Data" di bawah (tanpa mengubah perilaku restore).
  const fileRef = useRef(null)
  const gantiBackend = adapter => {
    const cfg = { ...backendCfg, adapter }
    setBackendCfg(cfg); setBackendConfig(cfg)
    // Mode lokal sendiri adalah pilihan sadar di Pengaturan ini; mode
    // cloud baru aktif sesudah tombol Hubungkan berhasil menarik data.
    if (adapter === 'local') setDataMode('local')
    setDbTestMsg(''); setDbSyncMsg('')
    if (backendCfg.adapter !== adapter) {
      logAction({
        action: 'ubah', entity: 'pengaturan', entityId: 'backend',
        detail: `Backend data diubah: ${backendCfg.adapter || 'lokal'} → ${adapter}`,
        before: { backend: backendCfg.adapter || 'lokal' }, after: { backend: adapter },
      })
    }
  }
  const gantiKredensial = (kelompok, kunci, nilai) => {
    const cfg = { ...backendCfg, [kelompok]: { ...(backendCfg[kelompok] || {}), [kunci]: nilai } }
    setBackendCfg(cfg); setBackendConfig(cfg)
    // Nilai kredensial TIDAK PERNAH masuk log — hanya dicatat field-nya.
    queueSettingLog(`backend:${kelompok}.${kunci}`, '(diisi sebelumnya)', '(diperbarui)', `Kredensial backend ${kelompok} (${kunci}) diperbarui — nilai disembunyikan`)
  }
  // Terjemahkan pesan gagal Uji Koneksi menjadi bahasa Indonesia + langkah
  // perbaikan. test() adapter (src/lib/adapters/supabase.js) melempar
  // "Tes koneksi Supabase gagal: <detail PostgREST>" atau getCredentials
  // "URL/Anon key belum diisi". Pencocokan memakai potongan pesan
  // PostgREST yang didokumentasikan (PGRST205 tabel tidak ada, 42501
  // RLS/GRANT, 401 anon key salah, Failed to fetch jaringan).
  const jelaskanGagalUji = err => {
    const m = String(err?.message || err || '')
    // Pesan dari adapter test() baru sudah jelas (Indonesia + langkah) —
    // teruskan apa adanya (buang awalan teknis bila ada).
    const bersih = m.replace(/^uji koneksi gagal:\s*/i, '').replace(/^tes koneksi supabase gagal:\s*/i, '')
    const b = bersih.toLowerCase()
    if (b.startsWith('tabel belum ada') || b.startsWith('rls menolak') || b.startsWith('periksa url') || b.startsWith('periksa koneksi') || b.startsWith('terhubung') || b.includes('jalankan schema.sql') || b.includes('jalankan blok kebijakan')) return bersih
    const s = m.toLowerCase()
    if (s.includes('url supabase belum diisi')) return 'URL Proyek belum diisi — salin dari Supabase → Project Settings → API → Project URL, lalu tempel di kolom URL Proyek di bawah ini.'
    if (s.includes('anon key supabase belum diisi')) return 'Anon key belum diisi — salin dari Supabase → Project Settings → API → anon public key, lalu tempel di kolom Anon Key di bawah ini.'
    if (s.includes('could not find the table') || s.includes('pgrst205') || s.includes('42p01') || s.includes('does not exist')) return 'Tabel toko_kita_kv belum ada di project ini — jalankan supabase/schema.sql di SQL Editor Supabase (tombol "Salin SQL" pada panduan di atas), lalu tekan Uji Koneksi lagi.'
    if (s.includes('42501') || s.includes('permission denied') || s.includes('row-level security') || s.includes('row level security')) return 'Supabase menolak akses (RLS) — tabel ada tapi kebijakan/GRANT belum dijalankan. Jalankan blok kebijakan A di schema.sql sebagai query terpisah di SQL Editor, lalu tekan Uji Koneksi lagi.'
    if (s.includes('invalid api key') || s.includes('invalid jwt') || s.includes('401')) return 'Anon key salah atau kedaluwarsa — salin ulang anon key dari Supabase → Project Settings → API (anon public key, bukan service_role), lalu tempel di kolom Anon Key.'
    if (s.includes('invalid url')) return 'URL proyek tidak valid — salin dari Supabase → Project Settings → API. Formatnya https://xxxx.supabase.co (tanpa garis miring di akhir).'
    if (s.includes('failed to fetch') || s.includes('networkerror') || s.includes('network request failed') || s.includes('econnrefused') || s.includes('enotfound')) return 'Tidak bisa terhubung ke Supabase — periksa koneksi internet dan pastikan URL proyek benar (https://xxxx.supabase.co).'
    return 'Uji koneksi gagal: ' + m.replace(/^uji koneksi gagal:\s*/i, '').replace(/^tes koneksi supabase gagal:\s*/i, '')
  }
  // Salin isi supabase/schema.sql (diimpor mentah lewat Vite ?raw).
  const salinSchemaSql = async () => {
    const salinLewatTextarea = () => {
      const ta = document.createElement('textarea')
      ta.value = schemaSql
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      document.body.removeChild(ta)
    }
    try {
      await navigator.clipboard.writeText(schemaSql)
    } catch {
      try { salinLewatTextarea() } catch {
        setCopySqlMsg('Gagal menyalin otomatis — buka file supabase/schema.sql di repo lalu salin manual.')
        return
      }
    }
    setCopySqlMsg('SQL tersalin — tempel di SQL Editor Supabase → New query → Run.')
    toast({ title: 'SQL schema tersalin.' })
    setTimeout(() => setCopySqlMsg(''), 6000)
  }
  const jumlahBaris = v => typeof v === 'number' ? v : Object.values(v || {}).reduce((s, n) => s + (n || 0), 0)
  const pinBelumDiaturSendiri = adminMustChangePin(db)
  // Jejak audit pengaturan (2026-11-29): perubahan setting dicatat dengan
  // field yang berubah. Input teks memanggil set() per ketikan — log-nya
  // di-debounce 1,2 detik dan digabung (sebelum pertama → sesudah terakhir)
  // supaya satu kali mengetik tidak membanjiri log. Nilai rahasia
  // (URL GAS, PIN/hash/kunci) tidak pernah ditulis nilainya.
  const settingLogTimers = useRef({})
  const isSecretSetting = k => /pin|hash|salt|key|token|secret|password|gasurl|url/i.test(k)
  const queueSettingLog = (field, before, after, detail) => {
    const timers = settingLogTimers.current
    if (timers[field]) clearTimeout(timers[field].timer)
    const firstBefore = timers[field]?.before ?? before
    const show = v => (isSecretSetting(field) ? '(disembunyikan)' : (typeof v === 'string' && v.startsWith('data:') ? `(data, ${Math.round(v.length / 1024)} KB)` : v))
    timers[field] = {
      before: firstBefore,
      timer: setTimeout(() => {
        delete timers[field]
        logAction({
          action: 'ubah', entity: 'pengaturan', entityId: field,
          detail: detail || `Pengaturan ${field} diubah`,
          before: { [field]: show(firstBefore) }, after: { [field]: show(after) },
        })
      }, 1200),
    }
  }
  // Selisih stok sebelum → sesudah sinkron/impor: perubahan stok yang masuk
  // lewat sinkronisasi tetap berjejak per produk (aksi 'sinkron').
  const logStockDiffs = (beforeDb, afterDb, sumber) => {
    ;(afterDb.products || []).forEach(p => {
      const old = (beforeDb.products || []).find(x => x.id === p.id)
      const oldStock = Number(old?.stock) || 0
      const newStock = Number(p.stock) || 0
      if (!old || oldStock === newStock) return
      logAction({
        action: 'sinkron', entity: 'produk', entityId: p.id,
        detail: `Sinkron ${sumber}: stok ${p.name} berubah ${oldStock} → ${newStock}`,
        before: { produk: p.name, stok: oldStock }, after: { produk: p.name, stok: newStock },
      })
    })
  }
  const set = (k,v) => {
    const before = db.settings?.[k]
    if (before === v) return
    // Baca DB segar dari localStorage, bukan state `db` di closure: dua
    // set() berurutan (mis. ambilLokasiToko menulis officeLat lalu
    // officeLng) akan saling menimpa bila memakai snapshot state lama.
    const cur = loadDB()
    const s={...cur.settings,[k]:v}; const d={...cur,settings:s}; saveDB(d); setDb(d)
    queueSettingLog(k, before, v)
    // Beri tahu layout (menu) bahwa pengaturan berubah — menu Meja/Dapur
    // langsung muncul/hilang tanpa reload halaman.
    try { window.dispatchEvent(new Event('tk:settings')) } catch { /* abaikan */ }
  }
  const flash = t => { setMsg(t); setTimeout(()=>setMsg(''),2000) }
  // Logo usaha (2026-11-30): pengguna bisa mengganti logo sendiri. File
  // dikecilkan di browser (processLogoFile: maks 512px, < ~200 KB) lalu
  // disimpan sebagai data URL di settings.logo — ikut backup JSON, tapi
  // TIDAK ikut sinkron Google Sheets (settings memang tidak ada di
  // SHEET_TO_DB gas-adapter.js; sel Sheets juga tidak muat data URL).
  const logoInputRef = useRef(null)
  const unggahLogo = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const dataUrl = await processLogoFile(file)
      set('logo', dataUrl)
      toast({ title: 'Logo disimpan', description: `Ukuran logo ${Math.round(dataUrl.length / 1024)} KB — tampil di toko online, sidebar, dan favicon.` })
    } catch (err) {
      toast({ title: 'Logo gagal disimpan', description: err.message, variant: 'destructive' })
    }
  }
  const hapusLogo = () => {
    set('logo', '')
    toast({ title: 'Logo dihapus', description: 'Kembali memakai tile default.' })
  }
  // --- Mode Usaha staged: pilih dulu, simpan belakangan ---
  const pilihMode = (id) => {
    if (id === modeAktif && pendingMode == null) return // sudah aktif, tidak ada yang diubah
    if (id === modeAktif) { setPendingMode(null); setPendingParams({}); return } // kembali ke mode aktif
    setPendingMode(id)
    setPendingParams({
      wholesaleMinQty: db.settings?.wholesaleMinQty ?? 10,
      printMinArea: db.settings?.printMinArea ?? 1,
      printMinSide: db.settings?.printMinSide ?? 0.5,
      printRoundStep: db.settings?.printRoundStep ?? 0.5,
    })
  }
  // Parameter per-mode ikut staged: bila ada pilihan tertunda, ubah state
  // lokal saja; bila tidak ada, perilaku lama (langsung simpan via set()).
  const ubahParamMode = (k, v) => {
    if (pendingMode != null) setPendingParams(p => ({ ...p, [k]: v }))
    else set(k, v)
  }
  const paramMode = (k, def) => pendingParams[k] ?? db.settings?.[k] ?? def
  const simpanMode = () => {
    if (pendingMode == null) return
    const keys = pendingMode === 'retail' ? ['wholesaleMinQty']
      : pendingMode === 'percetakan' ? ['printMinArea', 'printMinSide', 'printRoundStep'] : []
    keys.forEach(k => { if (pendingParams[k] !== undefined && pendingParams[k] !== db.settings?.[k]) set(k, pendingParams[k]) })
    set('businessMode', pendingMode) // set() kirim event tk:settings → menu ikut berubah
    const nama = MODE_NAMA[pendingMode] || pendingMode
    setPendingMode(null); setPendingParams({})
    flash(`Mode usaha disimpan: ${nama}`)
  }
  const batalMode = () => { setPendingMode(null); setPendingParams({}) }
  const doReset = () => {
    logAction({
      action: 'reset', entity: 'pengaturan', entityId: 'reset-data',
      detail: `Seluruh data toko direset ke awal (${db.products?.length || 0} produk, ${db.customers?.length || 0} pelanggan)`,
      before: { produk: db.products?.length || 0, pelanggan: db.customers?.length || 0, pemasok: db.suppliers?.length || 0 },
      after: null,
    })
    resetDB(); location.reload()
  }
  // Export backup TANPA kredensial (TK1-D1-F3, 2026-12-03): file JSON tidak
  // lagi berisi hash PIN admin (adminPinHash/pinSalt) maupun PIN pegawai,
  // jadi file yang bocor / dibagikan tidak membocorkan kredensial login.
  // Konsekuensi: memulihkan backup di perangkat lain TIDAK memulihkan
  // PIN — PIN yang berlaku tetap PIN perangkat itu. Bila perangkat itu
  // belum punya PIN yang diatur pemiliknya (mis. baru dipulihkan dari
  // backup tanpa kredensial), pemilik wajib membuatnya lewat layar
  // pengaturan awal di halaman login — tidak ada PIN bawaan. PIN karyawan
  // diatur ulang lewat menu Karyawan setelah pulihkan.
  const exportJson = () => {
    const bersih = stripCredentialsForExport(db)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(bersih,null,2)],{type:'application/json'}))
    a.download = 'toko-kita-backup.json'; a.click(); flash('Backup terunduh (tanpa kredensial PIN)')
  }
  // Validasi file backup SEBELUM saveDB (2026-11-29, N4): dulu file JSON
  // apa pun langsung disimpan mentah — file korup / bukan backup membuat
  // loadDB() gagal lalu jatuh ke seed, data tampak hilang. Kembalikan null
  // bila valid, atau pesan kesalahan yang jelas bila tidak.
  const BACKUP_ARRAYS = ['products', 'customers', 'employees', 'invoices', 'txs', 'suppliers', 'expenses', 'purchases', 'bundles', 'payments', 'opname']
  const validateBackup = d => {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return 'File bukan backup Toko Kita: isi file harus berupa objek data toko.'
    for (const k of ['products', 'customers', 'employees', 'settings']) {
      if (d[k] === undefined) return `File backup tidak valid: bagian "${k}" tidak ada.`
    }
    if (typeof d.settings !== 'object' || d.settings === null || Array.isArray(d.settings)) return 'File backup tidak valid: "settings" harus berupa objek.'
    // Kredensial di file (bila ada) harus berupa string — nilai aneh di
    // sini menandakan file rusak / bukan backup Toko Kita. Nilainya sendiri
    // TIDAK PERNAH dipakai: restore selalu memakai kredensial lokal
    // (preserveLocalCredentials di bawah).
    for (const k of ['adminPinHash', 'pinSalt', 'adminPin']) {
      if (d.settings[k] !== undefined && typeof d.settings[k] !== 'string') return `File backup tidak valid: "settings.${k}" harus berupa teks.`
    }
    for (const k of BACKUP_ARRAYS) {
      if (d[k] !== undefined && !Array.isArray(d[k])) return `File backup tidak valid: "${k}" harus berupa daftar.`
    }
    for (const k of ['products', 'customers', 'employees']) {
      if (d[k].some(x => !x || typeof x !== 'object' || Array.isArray(x))) return `File backup tidak valid: ada baris "${k}" yang rusak.`
    }
    return null
  }
  const importJson = e => {
    const f = e.target.files[0]; if (!f) return
    const r = new FileReader()
    r.onload = () => {
      let d
      try { d = JSON.parse(r.result) } catch { flash('File tidak valid: bukan JSON.'); e.target.value = ''; return }
      const err = validateBackup(d)
      if (err) { flash(err); e.target.value = ''; return }
      // Restore TIDAK PERNAH menimpa kredensial perangkat ini (TK1-D1-F2,
      // 2026-12-03): PIN admin (adminPinHash/pinSalt) dan PIN tiap karyawan
      // selalu dipertahankan dari data lokal, apa pun isi file backup.
      // Karyawan yang hanya ada di file backup ikut dipulihkan TANPA PIN
      // (tidak bisa login sampai admin mengatur PIN lewat menu Karyawan).
      const beforeDb = db
      const dipulihkan = preserveLocalCredentials(d, beforeDb)
      saveDB(dipulihkan); setDb(dipulihkan); flash('Data dipulihkan (PIN perangkat ini tetap berlaku)')
      logAction({
        action: 'pulihkan', entity: 'pengaturan', entityId: 'impor-data',
        detail: 'Data toko dipulihkan dari file backup (kredensial PIN perangkat ini dipertahankan)',
        before: { produk: beforeDb.products?.length || 0, pelanggan: beforeDb.customers?.length || 0 },
        after: { produk: dipulihkan.products?.length || 0, pelanggan: dipulihkan.customers?.length || 0, pemasok: dipulihkan.suppliers?.length || 0 },
      })
      logStockDiffs(beforeDb, dipulihkan, 'impor backup')
      e.target.value = ''
    }
    r.readAsText(f)
  }
  const ambilLokasiToko = async () => {
    setGeoMsg('Mencari posisi…')
    try {
      const { lat, lng, accuracy } = await ambilLokasi()
      set('officeLat', Number(lat.toFixed(6)))
      set('officeLng', Number(lng.toFixed(6)))
      setGeoMsg(`Posisi toko tersimpan: ${lat.toFixed(5)}, ${lng.toFixed(5)} (akurasi ${fmtJarak(accuracy)})`)
    } catch (err) { setGeoMsg(err.message) }
  }
  const radius = db.settings?.officeRadius
  return (
    <div className="p-4 md:p-7 max-w-3xl mx-auto">
      <div className="flex items-center gap-2.5 mb-4">
        <Icon as={SettingsIcon} size="lg" className="text-hero" />
        <h1 className="font-disp text-lg md:text-xl font-semibold">Pengaturan</h1>
      </div>
      {msg && <Badge variant="success" className="mb-3">{msg}</Badge>}
      <Card className="card">
        <CardHeader><CardTitle className="flex items-center gap-2"><Icon as={Store} size="md" className="text-hero" /> Toko</CardTitle></CardHeader>
        <CardContent>
        <div className="space-y-3">
          <div>
            <label className="form-label block mb-1.5">Nama toko</label>
            <Input value={db.settings?.shopName||''} onChange={e=>set('shopName',e.target.value)}/>
          </div>
          <div>
            <label className="form-label block mb-1.5">Logo Usaha</label>
            <div className="flex items-center gap-3">
              {db.settings?.logo ? (
                <img src={db.settings.logo} alt="Logo usaha" className="h-16 w-16 rounded-xl border border-border bg-white object-contain p-1 shrink-0" />
              ) : (
                <div className="h-16 w-16 rounded-xl bg-blue-600 text-white grid place-items-center text-xl font-semibold shrink-0">tk</div>
              )}
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" className="gap-2" onClick={() => logoInputRef.current?.click()}><Icon as={Upload} size="md" strokeWidth={1.5} /> Unggah logo</Button>
                {db.settings?.logo && <Button variant="outline" onClick={hapusLogo}>Hapus logo</Button>}
                <input ref={logoInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={unggahLogo} />
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground mt-1.5">PNG / JPG / WebP / SVG, maks 2 MB. Logo dikecilkan otomatis sebelum disimpan (maks ~200 KB) dan tampil di toko online, sidebar admin, dan favicon browser. Tersimpan di perangkat ini &amp; ikut backup JSON; tidak ikut sinkron Google Sheets.</p>
          </div>
          <label className="flex items-center gap-3 cursor-pointer">
            <div onClick={()=>set('ppnOn',!db.settings?.ppnOn)} className={'sw '+(db.settings?.ppnOn?'on':'')}><i/></div>
            <div><b className="text-[14px]">PPN {formatPpnRate(ppnRateOf(db.settings))}%</b><div className="text-[12px] text-muted-foreground">Tambahkan pajak di Kasir</div></div>
          </label>
          <div>
            <label className="form-label block mb-1.5">Tarif PPN (%)</label>
            <Input type="number" min="0" max="100" step="0.1" value={ppnRateOf(db.settings)} onChange={e=>set('ppnRate', Math.min(100, Math.max(0, Number(e.target.value) || 0)))} className="w-32" />
            <p className="text-[11px] text-muted-foreground mt-1.5">Tarif pajak penjualan yang dipakai Kasir &amp; Quotation. Isi 0–100 (boleh desimal, mis. 10,5). Tarif PPN vendor bill tidak ikut berubah.</p>
          </div>
          <div>
            <label className="form-label block mb-1.5">Jam mulai shift (absensi)</label>
            <Input type="time" value={db.settings?.shiftStart||'08:00'} onChange={e=>set('shiftStart',e.target.value)} className="w-32"/>
          </div>
          <div>
            <Button variant="outline" className="gap-2" onClick={() => window.open('/', '_blank', 'noopener')}><Icon as={Globe} size="md" strokeWidth={1.5} /> Buka Toko Online</Button>
            <p className="text-[11px] text-muted-foreground mt-1.5">Lihat toko online yang dilihat pelanggan (halaman utama /, tab baru).</p>
          </div>
        </div>
        </CardContent>
      </Card>
      <Card className="card">
        <CardHeader><CardTitle className="flex items-center gap-2"><Icon as={Store} size="md" className="text-hero" /> Mode Usaha</CardTitle></CardHeader>
        <CardContent>
        <div className="space-y-3">
          <p className="text-[12px] text-muted-foreground">Mode usaha hanya mengubah tampilan &amp; perilaku kasir — data, stok, dan alur penjualan tetap sama. Mode Retail sama persis seperti sekarang. Klik mode untuk memilih, lalu tekan <b>Simpan pilihan</b> — mode baru berlaku setelah disimpan; selama belum disimpan, menu &amp; fitur tetap mengikuti mode lama.</p>
          <p className="text-[12px]">Mode aktif saat ini: <b>{MODE_NAMA[modeAktif] || modeAktif}</b>{pendingMode != null && <> · <span className="font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5">Pilihan belum disimpan: {MODE_NAMA[pendingMode]}</span></>}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {[
              { id: 'retail', nama: 'Retail', ket: 'Toko biasa. Harga grosir otomatis saat qty mencapai batas di bawah.', icon: Store },
              { id: 'cafe', nama: 'Cafe / Restoran', ket: 'Pemilih meja di Kasir, antrean pesanan, halaman Dapur & Meja, QR meja ke toko online.', icon: UtensilsCrossed },
              { id: 'percetakan', nama: 'Percetakan', ket: 'Produk bisa punya panjang × lebar (meter); Kasir menghitung luas m² & harga per m² otomatis.', icon: Printer },
              { id: 'rental', nama: 'Sewa / Rental', ket: 'Sewa harian + deposit; Kasir menghitung durasi, tanggal kembali & denda telat otomatis.', icon: KeyRound },
            ].map(p => (
              <button key={p.id} type="button" onClick={() => pilihMode(p.id)}
                className={'text-left rounded-lg border px-3 py-2.5 ' + (modeTampil === p.id ? 'border-primary bg-primary/10' : 'border-border bg-secondary/50')}>
                <div className="text-[13px] font-semibold flex items-center gap-1.5"><Icon as={p.icon} size="sm" className="text-hero" />{p.nama}{pendingMode === p.id && <span className="ml-auto text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded px-1 py-0.5">belum disimpan</span>}</div>
                <div className="text-[11px] text-muted-foreground">{p.ket}</div>
              </button>
            ))}
          </div>
          {pendingMode != null && (
            <div className="flex flex-wrap gap-2">
              <Button onClick={simpanMode}>Simpan pilihan</Button>
              <Button variant="outline" onClick={batalMode}>Batalkan</Button>
            </div>
          )}
          {modeTampil === 'retail' && (
            <div>
              <label className="form-label block mb-1.5">Batas qty grosir otomatis (per baris keranjang)</label>
              <Input type="number" min="0" value={paramMode('wholesaleMinQty', 10)} onChange={e => ubahParamMode('wholesaleMinQty', Math.max(0, Number(e.target.value) || 0))} className="w-32" />
              <p className="text-[11px] text-muted-foreground mt-1.5">Bila qty satu produk di keranjang mencapai batas ini, harganya otomatis memakai pricelist Grosir (diskon pricelist yang sudah ada). Isi 0 untuk menonaktifkan.</p>
            </div>
          )}
          {modeTampil === 'percetakan' && (
            <div className="form-grid">
              <div>
                <label className="form-label block mb-1.5">Min. luas (m²)</label>
                <Input type="number" min="0" step="0.1" value={paramMode('printMinArea', 1)} onChange={e => ubahParamMode('printMinArea', Math.max(0, Number(e.target.value) || 0))} className="w-28" />
              </div>
              <div>
                <label className="form-label block mb-1.5">Min. sisi (meter)</label>
                <Input type="number" min="0" step="0.1" value={paramMode('printMinSide', 0.5)} onChange={e => ubahParamMode('printMinSide', Math.max(0, Number(e.target.value) || 0))} className="w-28" />
              </div>
              <div>
                <label className="form-label block mb-1.5">Pembulatan luas (m²)</label>
                <Input type="number" min="0" step="0.1" value={paramMode('printRoundStep', 0.5)} onChange={e => ubahParamMode('printRoundStep', Math.max(0, Number(e.target.value) || 0))} className="w-28" />
              </div>
              <p className="text-[11px] text-muted-foreground w-full">Harga produk dibaca sebagai harga per m². Luas dihitung panjang × lebar, dibatasi min. luas &amp; min. sisi, lalu dibulatkan ke atas per langkah pembulatan. Contoh: 3m × 1,5m = 4,5 m².</p>
            </div>
          )}
          {modeTampil === 'cafe' && (
            <p className="text-[12px] text-muted-foreground">Kelola daftar meja di halaman <b>Meja</b> (menu Penjualan). Setiap meja punya QR ke toko online (<span className="font-mono">/?meja=…</span>) untuk self-order pelanggan.</p>
          )}
          {modeTampil === 'rental' && (
            <p className="text-[12px] text-muted-foreground">Kelola penyewaan di halaman <b>Penyewaan</b> (menu Penjualan). Produk perlu tarif sewa per hari &amp; deposit — isi di Inventaris (kolom Sewa). Kasir menyewakan (bukan menjual): durasi, tanggal kembali, dan denda telat dihitung otomatis.</p>
          )}
        </div>
        </CardContent>
      </Card>
      <Card className="card">
        <CardHeader><CardTitle className="flex items-center gap-2"><Icon as={Store} size="md" className="text-hero" /> Daftar Harga</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-3">
            <p className="text-[12px] text-muted-foreground">Harga Normal, Member, Grosir, dan lainnya — penyesuaian % terhadap harga ecer produk (setelah diskon produk). 0 = harga normal, negatif = lebih murah. Pricelist <b>Grosir</b> dipakai otomatis di Kasir bila qty satu baris mencapai batas grosir di Mode Usaha; harga grosir yang diisi per produk di Inventaris mengalahkan pricelist ini. Pelanggan bisa dipasangi pricelist di halaman Pelanggan.</p>
            {pricelists.map(pl => (
              <div key={pl.id} className="flex flex-wrap items-center gap-2">
                <Input value={pl.name} onChange={e => setPricelists(pricelists.map(x => x.id === pl.id ? { ...x, name: e.target.value } : x))} onBlur={() => simpanPricelists(pricelists)} className="w-40" placeholder="Nama daftar harga" />
                <div className="flex items-center gap-1">
                  <Input type="number" step="1" value={pl.adjustment ?? 0} onChange={e => setPricelists(pricelists.map(x => x.id === pl.id ? { ...x, adjustment: Number(e.target.value) || 0 } : x))} onBlur={() => simpanPricelists(pricelists)} className="w-24" />
                  <span className="text-[12px] text-muted-foreground">%</span>
                </div>
                <span className="text-[12px] text-muted-foreground">cth: {pl.adjustment === 0 ? 'harga normal' : pl.adjustment < 0 ? `${pl.adjustment}% lebih murah` : `+${pl.adjustment}% lebih mahal`}</span>
                <Button type="button" variant="outline" size="sm" onClick={() => simpanPricelists(pricelists.filter(x => x.id !== pl.id))}>Hapus</Button>
              </div>
            ))}
            <div>
              <Button variant="outline" size="sm" onClick={() => simpanPricelists([...pricelists, { id: 'pl-' + Date.now(), name: 'Daftar baru', adjustment: 0 }])}>+ Tambah daftar harga</Button>
              <p className="text-[11px] text-muted-foreground mt-1.5">Tersimpan di perangkat ini (tidak ikut sinkron Supabase/MySQL/GAS). Menghapus pricelist Grosir membuat harga grosir otomatis kembali ke harga ecer, kecuali produk punya harga grosir sendiri.</p>
            </div>
          </div>
        </CardContent>
      </Card>
      <Card className="card">
        <CardHeader><CardTitle className="flex items-center gap-2"><Icon as={Download} size="md" className="text-hero" /> Backup Data</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-3">
            <p className="text-[12px] text-muted-foreground">Unduh seluruh data toko sebagai file JSON, atau pulihkan dari file backup. File yang bukan backup Toko Kita ditolak dan data yang ada tetap utuh. File backup <b>tidak berisi kredensial PIN</b> (hash PIN admin &amp; PIN karyawan tidak ikut diunduh) — saat dipulihkan, PIN yang berlaku tetap PIN perangkat ini.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" className="gap-2" onClick={exportJson}><Icon as={Download} size="md" strokeWidth={1.5} /> Unduh Backup (JSON)</Button>
              <Button variant="outline" className="gap-2" onClick={() => fileRef.current?.click()}><Icon as={Upload} size="md" strokeWidth={1.5} /> Pulihkan dari File</Button>
              <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={importJson} />
            </div>
          </div>
        </CardContent>
      </Card>
      <Card className="card">
        <CardHeader><CardTitle className="flex items-center gap-2"><Icon as={MapPin} size="md" className="text-hero" /> Lokasi absensi</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-3">
            <p className="text-[12px] text-muted-foreground">Karyawan hanya bisa absen jika berada di sekitar lokasi toko. Berdiri di dalam toko, lalu tekan tombol di bawah untuk mencatat posisi toko.</p>
            <div className="flex flex-wrap items-end gap-2.5">
              <div>
                <label className="form-label block mb-1.5">Radius boleh absen (meter)</label>
                <Input type="number" min="10" max="2000" value={radius ?? 100} onChange={e=>set('officeRadius', Math.max(10, Number(e.target.value)||100))} className="w-32"/>
              </div>
              <Button variant="outline" className="gap-2" onClick={ambilLokasiToko}><Icon as={MapPin} size="md" strokeWidth={1.5}/> Ambil posisi toko sekarang</Button>
            </div>
            {geoMsg && <p className="text-[12px] font-semibold">{geoMsg}</p>}
            <p className="text-[11px] text-muted-foreground">
              {db.settings?.officeLat != null
                ? <>Posisi tersimpan: {db.settings.officeLat}, {db.settings.officeLng} · radius {fmtJarak(radius ?? 100)}</>
                : <>Belum ada posisi toko. Tanpa posisi, pengecekan lokasi absen dilewati.</>}
            </p>
          </div>
        </CardContent>
      </Card>
      <Card className="card">
        <CardHeader><CardTitle className="flex items-center gap-2"><Icon as={KeyRound} size="md" className="text-hero"/> Keamanan — PIN Admin</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {pinBelumDiaturSendiri && (
            <p className="text-[12px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-start gap-2">
              <Icon as={ShieldAlert} size="sm" className="mt-0.5 shrink-0"/> PIN admin belum diatur oleh Anda sendiri (mis. dari data lama). PIN lama tidak bisa dipakai login — buat PIN admin Anda lewat layar pengaturan awal saat login.
            </p>
          )}
          <div>
            <label className="form-label block mb-1.5">Foto Profil Admin</label>
            <div className="flex items-center gap-3">
              {db.settings?.adminPhoto ? (
                <img src={db.settings.adminPhoto} alt="Foto profil admin" className="h-16 w-16 rounded-full border border-border bg-white object-cover shrink-0" />
              ) : (
                <div className="h-16 w-16 rounded-full bg-blue-600 grid place-items-center text-white font-semibold text-xl shrink-0">A</div>
              )}
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" className="gap-2" onClick={() => adminPhotoInputRef.current?.click()}><Icon as={Upload} size="md" strokeWidth={1.5} /> {db.settings?.adminPhoto ? 'Ganti foto' : 'Unggah foto'}</Button>
                {db.settings?.adminPhoto && <Button variant="outline" onClick={hapusFotoAdmin}>Hapus foto</Button>}
                <input ref={adminPhotoInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={unggahFotoAdmin} />
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground mt-1.5">PNG / JPG / WebP / SVG, maks 2 MB (dikecilkan otomatis &lt; ~200 KB). Foto tampil di sidebar sebagai ganti huruf awal. Tersimpan di perangkat ini &amp; ikut backup JSON; tidak ikut sinkron Google Sheets.</p>
          </div>
          <p className="text-[12px] text-muted-foreground">PIN disimpan sebagai hash SHA-256, bukan plaintext. PIN baru harus 4–6 angka dan tidak boleh memakai PIN yang sudah pernah tersebar sebagai PIN awal.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="form-label block mb-1.5">PIN lama</label>
              <Input type="password" inputMode="numeric" value={pinLama} onChange={e => { setPinLama(e.target.value); setPinMsg('') }} placeholder="PIN saat ini" autoComplete="current-password"/>
            </div>
            <div>
              <label className="form-label block mb-1.5">PIN baru</label>
              <Input type="password" inputMode="numeric" value={pinBaru} onChange={e => { setPinBaru(e.target.value); setPinMsg('') }} placeholder="4–6 angka" autoComplete="new-password"/>
            </div>
            <div>
              <label className="form-label block mb-1.5">Konfirmasi PIN baru</label>
              <Input type="password" inputMode="numeric" value={pinKonfirmasi} onChange={e => { setPinKonfirmasi(e.target.value); setPinMsg('') }} placeholder="Ulangi PIN baru" autoComplete="new-password"/>
            </div>
          </div>
          {pinMsg && <p className="text-[12px] font-semibold">{pinMsg}</p>}
          <Button disabled={pinBusy} onClick={async () => {
            if (!pinLama || !pinBaru || !pinKonfirmasi) { setPinMsg('Isi ketiga kolom PIN.'); return }
            if (pinBaru !== pinKonfirmasi) { setPinMsg('Konfirmasi PIN baru tidak cocok.'); return }
            setPinBusy(true)
            try {
              const hasil = await changeAdminPin(db, pinLama, pinBaru)
              if (!hasil.ok) { setPinMsg(hasil.error); return }
              setPinLama(''); setPinBaru(''); setPinKonfirmasi('')
              setDb(loadDB())
              setPinMsg('PIN admin berhasil diganti.')
              // Nilai PIN tidak pernah masuk log — hanya dicatat bahwa PIN diganti.
              logAction({
                action: 'ubah', entity: 'pengaturan', entityId: 'pin-admin',
                detail: 'PIN admin diganti',
                before: { pin: 'terpasang' }, after: { pin: 'diperbarui' },
              })
              toast({ title: 'PIN admin berhasil diganti.' })
            } catch (e) { setPinMsg(e.message) } finally { setPinBusy(false) }
          }}>{pinBusy ? 'Menyimpan…' : 'Ganti PIN Admin'}</Button>
        </CardContent>
      </Card>
      <Card className="card">
        <CardHeader><CardTitle className="flex items-center gap-2"><Icon as={Database} size="md" className="text-hero"/> Backend Data</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <p className="text-[12px] text-muted-foreground">Pilih tempat data toko disimpan dan disinkronkan. Pengaturan ini tersimpan di browser ini saja dan tetap berlaku walau backend diganti.</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {[
              { id: 'local', nama: 'Lokal sendiri', ket: 'Data hanya di browser ini — untuk pemakaian sendiri.' },
              { id: 'cloud', nama: 'Supabase otomatis', ket: 'Variabel di server Vercel; perangkat baru langsung sinkron.' },
              { id: 'supabase', nama: 'Supabase (manual, lama)', ket: 'URL + anon key di browser ini. Cara lama.' },
              { id: 'mysql', nama: 'MySQL (server sendiri)', ket: 'Sinkron ke server MySQL sendiri via API tipis.' },
            ].map(p => (
              <button key={p.id} type="button" onClick={() => gantiBackend(p.id)}
                className={'text-left rounded-lg border px-3 py-2.5 ' + (backendCfg.adapter === p.id ? 'border-primary bg-primary/10' : 'border-border bg-secondary/50')}>
                <div className="text-[13px] font-semibold">{p.nama}</div>
                <div className="text-[11px] text-muted-foreground">{p.ket}</div>
              </button>
            ))}
          </div>
          {backendCfg.adapter === 'cloud' && (
            <div className="space-y-2.5" data-testid="cloud-variabel">
              <div className="rounded-lg border border-border bg-secondary/50 px-3 py-2.5 text-[12px] space-y-2">
                <div className="font-semibold">Variabel Supabase — bisa diisi di sini</div>
                <p className="text-muted-foreground">Isi kolom di bawah lalu tekan <b className="text-foreground">Simpan terenkripsi</b>. Nilai disimpan <b className="text-foreground">terenkripsi AES-GCM dengan kunci dari PIN admin</b> di perangkat ini — yang tersimpan hanya ciphertext, tidak plaintext, tidak masuk bundle publik. Jalur utama perangkat baru tetap <b className="text-foreground">Vercel Environment Variables</b> (SUPABASE_URL + SUPABASE_ANON_KEY tanpa awalan VITE_), lalu Redeploy.</p>
              </div>
              <div>
                <label className="form-label block mb-1.5">SUPABASE_URL</label>
                <Input placeholder={varTerbuka ? samarkan(varTerbuka.url) : 'https://xxxx.supabase.co'} value={varUrl} onChange={e => setVarUrl(e.target.value)} autoComplete="off" data-testid="var-supabase-url" />
              </div>
              <div>
                <label className="form-label block mb-1.5">SUPABASE_ANON_KEY</label>
                <Input type="password" placeholder={varTerbuka ? samarkan(varTerbuka.anonKey) : 'Anon public key, bukan service_role'} value={varKey} onChange={e => setVarKey(e.target.value)} autoComplete="off" data-testid="var-supabase-key" />
              </div>
              <div>
                <label className="form-label block mb-1.5">PIN admin (kunci enkripsi)</label>
                <Input type="password" inputMode="numeric" placeholder="PIN admin untuk menyimpan / membuka variabel" value={varPin} onChange={e => setVarPin(e.target.value)} autoComplete="off" data-testid="var-pin" />
              </div>
              {varAda && <p className="text-[12px] text-muted-foreground">Status: variabel tersimpan terenkripsi di perangkat ini{varTerbuka ? ' dan sedang terbuka untuk sinkron otomatis' : ' — masukkan PIN admin lalu tekan Buka untuk memakai sinkron otomatis'}.</p>}
              {varMsg && <p className="text-[12px] font-semibold">{varMsg}</p>}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" data-testid="var-simpan" onClick={async () => {
                  try {
                    if (!varPin) throw new Error('Isi PIN admin dulu sebagai kunci enkripsi.')
                    const v = await simpanVariabelTerenkripsi(varPin, varUrl || varTerbuka?.url, varKey || varTerbuka?.anonKey)
                    setVarAda(true); setVarTerbuka(v); setVarUrl(''); setVarKey(''); setVarPin('')
                    setVarMsg('Variabel tersimpan terenkripsi dan aktif untuk sinkron otomatis.')
                  } catch (e) { setVarMsg(e.message) }
                }}>Simpan terenkripsi</Button>
                {varAda && !varTerbuka && <Button size="sm" variant="outline" data-testid="var-buka" onClick={async () => {
                  try { const v = await bukaVariabelTerenkripsi(varPin); setVarTerbuka(v); setVarPin(''); setVarMsg('Variabel terbuka — sinkron otomatis aktif di sesi ini.') }
                  catch (e) { setVarMsg(e.message) }
                }}>Buka dengan PIN</Button>}
                {varAda && <Button size="sm" variant="outline" data-testid="var-hapus" onClick={() => { hapusVariabelTerenkripsi(); setVarAda(false); setVarTerbuka(null); setVarMsg('Variabel terenkripsi di perangkat ini dihapus.') }}>Hapus variabel</Button>}
              </div>
              <p className="text-[12px] text-muted-foreground">Jangan pakai awalan <code>VITE_</code> di Vercel — variabel berawalan itu masuk bundle publik. Syarat sekali: <b className="text-foreground">supabase/schema.sql</b> + blok kebijakan A sudah dijalankan di SQL Editor Supabase.</p>
            </div>
          )}
          {backendCfg.adapter === 'supabase' && (
            <div className="space-y-2.5">
              <div data-testid="supabase-guide" className="rounded-lg border border-border bg-secondary/50 px-3 py-2.5 text-[12px] space-y-2">
                <div className="font-semibold">Cara menghubungkan Supabase (4 langkah)</div>
                <ol className="list-decimal ml-4 space-y-1.5 text-muted-foreground">
                  <li>Buat project gratis di <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer" className="text-primary font-semibold underline">supabase.com/dashboard</a> (tombol New project). Tunggu sampai project berstatus aktif.</li>
                  <li>Jalankan file <b className="text-foreground">supabase/schema.sql</b> sekali di SQL Editor project itu (menu SQL Editor → New query → tempel → Run). File ini membuat tabel <code>toko_kita_kv</code> dan mengaktifkan RLS. <b className="text-foreground">Tanpa langkah ini, Uji Koneksi di bawah pasti gagal</b> — ini penyebab gagal yang paling sering.
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Button size="sm" variant="outline" data-testid="copy-schema-sql" onClick={salinSchemaSql} className="gap-1.5"><Icon as={Copy} size="sm" /> Salin SQL</Button>
                      {copySqlMsg && <span className="text-emerald-700 font-semibold">{copySqlMsg}</span>}
                    </div>
                    <div className="pt-1">Setelah tabel terbentuk, jalankan <b className="text-foreground">blok kebijakan A (DEV TERBUKA)</b> dari file yang sama sebagai query terpisah — hapus pembungkus <code>/* … */</code>-nya lalu Run. Blok A yang dipakai aplikasi ini, karena aplikasi masuk memakai anon key tanpa login Supabase Auth.</div>
                    <div className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-amber-800 flex items-start gap-2">
                      <Icon as={ShieldAlert} size="sm" className="mt-0.5 shrink-0" />
                      <span><b>Jujur soal keamanan:</b> anon key memang terlihat di browser (itu sifatnya), dan blok A mengizinkan siapa pun yang memegang URL + anon key project ini membaca dan menulis <b>semua</b> data toko. Perlindungan sebenarnya adalah RLS — dan blok A membukanya. Pakai hanya untuk toko sendiri / data yang tidak sensitif. Blok B (hanya pemilik terdaftar via Supabase Auth) lebih aman, tapi butuh login Supabase Auth di aplikasi — fitur itu <b>belum ada</b>, jadi blok B belum bisa dipakai di aplikasi ini.</span>
                    </div>
                  </li>
                  <li>Tempel <b className="text-foreground">URL Proyek</b> dan <b className="text-foreground">Anon Key</b> dari Supabase → Project Settings → API (anon <b>public</b> key, bukan service_role) ke kolom di bawah ini.</li>
                  <li>Tekan <b className="text-foreground">Uji Koneksi</b> di bawah — pastikan langkah 2 sudah dijalankan, karena tanpa tabel <code>toko_kita_kv</code> tes pasti gagal. Bila gagal, pesannya berisi langkah perbaikannya.</li>
                </ol>
                <p className="text-muted-foreground">Fitur/koleksi baru (mis. Reservasi Marketplace) <b className="text-foreground">otomatis ikut tersinkron</b> — tidak perlu tambah tabel atau SQL lagi: seluruh database toko tersimpan sebagai satu baris di tabel <code>toko_kita_kv</code>.</p>
                <p className="text-muted-foreground"><b className="text-foreground">Di perangkat lain</b> (HP/komputer kedua): masuk sebagai admin, buka Pengaturan → Backend Data, pilih Supabase, isi <b className="text-foreground">URL Proyek + Anon Key yang sama</b>, lalu tekan <b className="text-foreground">Hubungkan &amp; tarik data cloud</b> — pengaturan backend tersimpan per perangkat/browser dan tidak ikut tersinkron, jadi perangkat yang belum dihubungkan akan tetap memakai data lokalnya sendiri. URL yang ditempel dengan garis miring di akhir atau akhiran <code>/rest/v1</code> dibersihkan otomatis.</p>
              </div>
              <div>
                <label className="form-label block mb-1.5">URL Proyek Supabase</label>
                <Input placeholder="https://xxxx.supabase.co" value={backendCfg.supabase?.url || ''} onChange={e => gantiKredensial('supabase', 'url', e.target.value)} />
              </div>
              <div>
                <label className="form-label block mb-1.5">Anon Key</label>
                <Input type="password" placeholder="Anon key proyek Supabase" value={backendCfg.supabase?.anonKey || ''} onChange={e => gantiKredensial('supabase', 'anonKey', e.target.value)} autoComplete="off" />
              </div>
            </div>
          )}
          {backendCfg.adapter === 'mysql' && (
            <div className="space-y-2.5">
              <div>
                <label className="form-label block mb-1.5">URL API</label>
                <Input placeholder="https://server-anda.com/api" value={backendCfg.mysql?.apiUrl || ''} onChange={e => gantiKredensial('mysql', 'apiUrl', e.target.value)} />
              </div>
              <div>
                <label className="form-label block mb-1.5">API Key</label>
                <Input type="password" placeholder="API key server MySQL Anda" value={backendCfg.mysql?.apiKey || ''} onChange={e => gantiKredensial('mysql', 'apiKey', e.target.value)} autoComplete="off" />
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {backendCfg.adapter === 'supabase' && (
              <Button className="gap-2" data-testid="db-connect-btn" disabled={dbSyncBusy} onClick={async () => {
                setDbSyncBusy(true); setDbSyncMsg('')
                try {
                  const hasil = await hubungkanSupabase(backendCfg.supabase?.url, backendCfg.supabase?.anonKey)
                  setBackendCfg(getBackendConfig())
                  setDbSyncStatus(getDbSyncStatus())
                  setDb(loadDB())
                  const pesan = hasil.adaDataCloud
                    ? 'Terhubung ke Supabase. Data toko, admin, dan karyawan ditarik dari cloud — lokal sekarang hanya cache offline.'
                    : 'Terhubung ke Supabase, cloud masih kosong. Data di perangkat ini didorong sebagai data awal ke cloud.'
                  setDbSyncMsg(hasil.error ? pesan + ' ' + hasil.error : pesan)
                  toast({ title: hasil.error ? 'Terhubung, tapi dorong balik bermasalah.' : 'Terhubung ke Supabase.', description: hasil.error || pesan, variant: hasil.error ? 'destructive' : undefined })
                } catch (e) {
                  const jelas = jelaskanGagalUji(e)
                  setDbSyncMsg('Gagal menghubungkan Supabase: ' + jelas)
                  setDbSyncStatus(getDbSyncStatus())
                  toast({ title: 'Gagal menghubungkan Supabase.', description: jelas, variant: 'destructive' })
                } finally { setDbSyncBusy(false) }
              }}><Icon as={Database} size="sm" /> {dbSyncBusy ? 'Menghubungkan…' : 'Hubungkan & tarik data cloud'}</Button>
            )}
            <Button variant="outline" data-testid="db-test-btn" disabled={backendCfg.adapter === 'local' || dbTestBusy} onClick={async () => {
              setDbTestBusy(true); setDbTestMsg(''); setDbTestOk(false)
              try {
                const hasil = await testBackend(backendCfg)
                setDbTestMsg(hasil); setDbTestOk(true)
                toast({ title: hasil })
              } catch (e) {
                const jelas = jelaskanGagalUji(e)
                setDbTestMsg(jelas); setDbTestOk(false)
                toast({ title: jelas })
              } finally { setDbTestBusy(false) }
            }}>{dbTestBusy ? 'Menguji…' : 'Uji Koneksi'}</Button>
            <Button variant="outline" className="gap-2" disabled={backendCfg.adapter === 'local' || dbSyncBusy} onClick={async () => {
              setDbSyncBusy(true); setDbSyncMsg('')
              try {
                const hasil = await syncNow()
                setDbSyncStatus(hasil.status)
                const dbSesudah = loadDB()
                setDb(dbSesudah)
                // syncNow tidak throw bila push gagal — kegagalannya ada di
                // hasil.status.error. Tanpa pemeriksaan ini tombol ini
                // menampilkan toast "selesai" padahal data tidak terdorong.
                const pesanGagal = pesanGagalHasilSinkron(hasil)
                if (pesanGagal) {
                  setDbSyncMsg(pesanGagal)
                  logAction({
                    action: 'sinkron', entity: 'pengaturan', entityId: 'backend',
                    detail: `Sinkron backend (${backendCfg.adapter}) gagal: ${pesanGagal}`,
                    before: null,
                    after: { backend: backendCfg.adapter, ditarik: jumlahBaris(hasil.status?.pulledRows), didorong: jumlahBaris(hasil.status?.pushedRows) },
                  })
                  // Data hasil tarikan sudah tergabung lokal walau push
                  // gagal — selisih stoknya tetap harus berjejak.
                  logStockDiffs(db, dbSesudah, 'sinkron backend')
                  toast({ title: 'Sinkronisasi backend gagal.', description: pesanGagal, variant: 'destructive' })
                } else {
                  const ringkas = `Sinkron selesai: ${jumlahBaris(hasil.status?.pulledRows)} baris ditarik, ${jumlahBaris(hasil.status?.pushedRows)} baris didorong.`
                  setDbSyncMsg(ringkas)
                  logAction({
                    action: 'sinkron', entity: 'pengaturan', entityId: 'backend',
                    detail: `Sinkron backend (${backendCfg.adapter}): ${ringkas}`,
                    before: null,
                    after: { backend: backendCfg.adapter, ditarik: jumlahBaris(hasil.status?.pulledRows), didorong: jumlahBaris(hasil.status?.pushedRows) },
                  })
                  logStockDiffs(db, dbSesudah, 'sinkron backend')
                  toast({ title: 'Sinkronisasi backend selesai.' })
                }
              } catch (e) {
                setDbSyncStatus(getDbSyncStatus())
                const pesanGagal = String(e?.message || e || '')
                setDbSyncMsg(pesanGagal.startsWith('Gagal') ? pesanGagal : 'Sinkron gagal: ' + pesanGagal)
                toast({ title: 'Sinkronisasi backend gagal.', description: pesanGagal, variant: 'destructive' })
              } finally { setDbSyncBusy(false) }
            }}><Icon as={RefreshCw} size="sm" /> {dbSyncBusy ? 'Menyinkronkan…' : 'Sinkron Sekarang'}</Button>
          </div>
          {dbTestMsg && <p data-testid="db-test-msg" className={'text-[12px] font-semibold ' + (dbTestOk ? 'text-emerald-700' : 'text-red-600')}>{dbTestMsg}</p>}
          <div className="rounded-lg border border-border bg-secondary/50 px-3 py-2.5 text-[12px] space-y-1">
            <div className="font-semibold">Status sinkronisasi backend</div>
            <div>Backend aktif: <b>{backendCfg.adapter === 'cloud' ? 'Supabase otomatis (variabel server)' : backendCfg.adapter === 'supabase' ? 'Supabase (manual)' : backendCfg.adapter === 'mysql' ? 'MySQL (server sendiri)' : 'Lokal'}</b></div>
            {dbStatusRingkas.keadaan === 'belum' ? (
              <div className="text-muted-foreground">Belum pernah sinkron untuk backend ini{backendCfg.adapter === 'local' ? ' — mode lokal tidak menyinkronkan data ke mana pun.' : ' — tekan "Sinkron Sekarang" untuk menarik data dari backend dan mendorong data lokal.'}</div>
            ) : (
              <>
                <div>Terakhir sinkron: <b>{dbStatusRingkas.terakhirPada ? new Date(dbStatusRingkas.terakhirPada).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}</b></div>
                <div>{jumlahBaris(dbSyncStatus.pulledRows)} baris ditarik · {jumlahBaris(dbSyncStatus.pushedRows)} baris didorong</div>
                {dbStatusRingkas.keadaan === 'error'
                  ? <div className="text-red-600 font-semibold">Sinkron terakhir bermasalah: {dbStatusRingkas.error}</div>
                  : <div className="text-emerald-700 font-semibold flex items-center gap-1.5"><Icon as={CheckCircle2} size="sm" /> Sinkron terakhir berhasil.</div>}
              </>
            )}
            {dbSyncMsg && dbSyncMsg !== dbStatusRingkas.error && <div className="font-semibold">{dbSyncMsg}</div>}
          </div>
          <p className="text-[12px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-start gap-2">
            <Icon as={ShieldAlert} size="sm" className="mt-0.5 shrink-0"/>
            <span>Perhatian: data yang tersinkron mencakup SELURUH data toko, termasuk hash PIN karyawan. Hanya pakai backend yang kamu percaya. Kredensial tersimpan di browser ini saja dan terlihat oleh siapa pun yang bisa membuka DevTools di perangkat ini.</span>
          </p>
        </CardContent>
      </Card>
      <Card className="card">
        <CardHeader><CardTitle className="flex items-center gap-2"><Icon as={Database} size="md" className="text-hero"/> Koneksi Google Sheets (Opsional)</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {gasNonaktif && (
            <p className="text-[12px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{gasNonaktifPesan}</p>
          )}
          <p className="text-[12px] text-muted-foreground">Hubungkan aplikasi Vercel ini ke Google Apps Script / Google Sheets Anda agar data aman dari kehilangan lokal. Sinkronisasi menggabungkan data per ID (baris yang sama dimenangkan data Sheets) lalu mendorong hasilnya kembali.</p>
          <p className="text-[12px] text-muted-foreground">Sejak perbaikan keamanan 29 Nov 2026, sinkron butuh login: masukkan PIN admin Web App GAS (PIN yang sama dipakai login di halaman Web App — bisa berbeda dengan PIN admin aplikasi ini) lalu tekan "Hubungkan". Sesi berlaku 12 jam; bila kedaluwarsa, sinkron menolak dengan pesan yang jelas dan data lokal tetap utuh — hubungkan ulang, jangan ulangi sinkron.</p>
          <div>
            <label className="form-label block mb-1.5">PIN admin Google Sheets</label>
            <div className="flex gap-2">
              <Input type="password" inputMode="numeric" placeholder="PIN admin Web App GAS" value={gasPin} onChange={e => { setGasPin(e.target.value); setGasLoginMsg('') }} autoComplete="off" />
              {gasSession.loggedIn ? (
                <Button variant="outline" onClick={() => {
                  clearGasToken(); setGasSession(getGasSessionInfo()); setGasPin('')
                  setGasLoginMsg('Terputus dari Google Sheets. Sinkron tidak bisa jalan sampai dihubungkan lagi.')
                }}>Putuskan</Button>
              ) : (
                <Button variant="outline" disabled={gasLoginBusy || !db.settings?.gasUrl} onClick={async () => {
                  if (!db.settings?.gasUrl) { setGasLoginMsg('Masukkan URL Web App terlebih dahulu.'); return }
                  if (!gasPin) { setGasLoginMsg('Masukkan PIN admin Google Sheets.'); return }
                  setGasLoginBusy(true); setGasLoginMsg('')
                  try {
                    const hasil = await loginGas(db.settings.gasUrl, gasPin)
                    setGasPin(''); setGasSession(getGasSessionInfo())
                    setGasLoginMsg('Terhubung ke Google Sheets sebagai admin' + (hasil.expiresAt ? ' (sesi sampai ' + new Date(hasil.expiresAt).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ').' : '.'))
                    toast({ title: 'Terhubung ke Google Sheets.' })
                  } catch (e) {
                    setGasLoginMsg(e.message)
                  } finally { setGasLoginBusy(false) }
                }}>{gasLoginBusy ? 'Menghubungkan…' : 'Hubungkan'}</Button>
              )}
            </div>
            {gasSession.loggedIn
              ? <p className="text-[12px] font-semibold text-emerald-700 mt-1.5">Terhubung sebagai admin{gasSession.expiresAt ? ' · sesi sampai ' + new Date(gasSession.expiresAt).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}.</p>
              : <p className="text-[12px] text-muted-foreground mt-1.5">Belum terhubung — sinkron tidak bisa jalan sampai dihubungkan. PIN tidak disimpan di mana pun.</p>}
            {gasLoginMsg && <p className="text-[12px] font-semibold mt-1.5">{gasLoginMsg}</p>}
          </div>
          <div>
            <label className="form-label block mb-1.5">URL Web App Google Apps Script</label>
            <div className="flex gap-2">
              <Input placeholder="https://script.google.com/macros/s/.../exec" value={db.settings?.gasUrl || ''} onChange={e => set('gasUrl', e.target.value)} />
              <Button variant="outline" onClick={async () => {
                if (!db.settings?.gasUrl) { toast({ title: 'Masukkan URL Web App terlebih dahulu' }); return; }
                try {
                  await testGasConnection(db.settings.gasUrl);
                  toast({ title: 'Terhubung ke Web App Toko Kita.' });
                } catch (e) {
                  toast({ title: 'Gagal terhubung: ' + e.message });
                }
              }}>Uji Koneksi</Button>
            </div>
          </div>
          <div className="rounded-lg border border-border bg-secondary/50 px-3 py-2.5 text-[12px] space-y-1">
            <div className="font-semibold">Status sinkronisasi</div>
            {syncStatus ? (
              <>
                <div>Terakhir sinkron: <b>{new Date(syncStatus.lastSyncAt).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</b></div>
                <div>
                  {Object.values(syncStatus.pulled || {}).reduce((s, n) => s + (n || 0), 0)} baris ditarik dari Sheets · {Object.values(syncStatus.pushed || {}).reduce((s, n) => s + (n || 0), 0)} baris didorong ke Sheets
                </div>
                {syncStatus.error
                  ? <div className="text-red-600 font-semibold">Sinkron terakhir bermasalah: {syncStatus.error}</div>
                  : <div className="text-emerald-700 font-semibold flex items-center gap-1.5"><Icon as={CheckCircle2} size="sm" /> Sinkron terakhir berhasil.</div>}
              </>
            ) : (
              <div className="text-muted-foreground">Belum pernah sinkron. Tekan "Sinkronkan Sekarang" untuk menarik data dari Sheets dan mendorong data lokal.</div>
            )}
            {syncMsg && <div className="font-semibold">{syncMsg}</div>}
          </div>
          <Button variant="outline" className="gap-2" disabled={gasNonaktif || syncBusy || !db.settings?.gasUrl || !gasSession.loggedIn} onClick={async () => {
            if (!db.settings?.gasUrl) { toast({ title: 'Masukkan URL Web App terlebih dahulu' }); return; }
            if (!gasSession.loggedIn) { setSyncMsg('Belum terhubung ke Google Sheets. Hubungkan dulu dengan PIN admin di atas.'); return; }
            setSyncBusy(true); setSyncMsg('')
            try {
              const { db: dbBaru, status } = await syncGas(db.settings.gasUrl)
              const dbSebelum = db
              setDb(dbBaru); setSyncStatus(status)
              const ditarik = Object.values(status.pulled).reduce((s, n) => s + (n || 0), 0)
              const didorong = Object.values(status.pushed).reduce((s, n) => s + (n || 0), 0)
              setSyncMsg(`Sinkron selesai: ${ditarik} baris ditarik, ${didorong} baris didorong.`)
              logAction({
                action: 'sinkron', entity: 'pengaturan', entityId: 'google-sheets',
                detail: `Sinkron Google Sheets selesai: ${ditarik} baris ditarik, ${didorong} baris didorong`,
                before: null,
                after: { ditarik, didorong },
              })
              logStockDiffs(dbSebelum, dbBaru, 'sinkron Google Sheets')
              toast({ title: 'Sinkronisasi selesai.' })
            } catch (e) {
              setSyncStatus(getSyncStatus())
              setGasSession(getGasSessionInfo())
              setSyncMsg('Sinkron gagal: ' + e.message)
            } finally { setSyncBusy(false) }
          }}><Icon as={RefreshCw} size="sm" /> {syncBusy ? 'Menyinkronkan…' : 'Sinkronkan Sekarang'}</Button>
          {!gasSession.loggedIn && db.settings?.gasUrl && <p className="text-[12px] text-muted-foreground">Tombol sinkron aktif setelah "Hubungkan" berhasil.</p>}
        </CardContent>
      </Card>
    </div>
  )
}
