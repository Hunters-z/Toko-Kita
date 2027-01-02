// Pusat Download/Arsip Data retensi 3 bulan (2027-01-02).
// Sumber file adalah DATABASE: mode cloud/MySQL meminta server
// menyusun CSV dari database segar (sinkron dulu, gagal = batal +
// coba lagi, tanpa fallback cache lokal); mode lokal murni berlabel
// "database lokal perangkat ini". Dipakai Pengaturan (Admin utama,
// semua kategori) dan Izin/Cuti (non-admin termasuk Manajer: hanya
// milik sendiri + opname cabang sendiri — ditegakkan server).
// Absensi tidak di sini: tetap di halaman Absensi.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Button } from './ui/button.jsx'
import { Input } from './ui/input.jsx'
import { Badge } from './ui/badge.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { Download } from 'lucide-react'
import { toast } from './ui/use-toast.jsx'
import {
  daftarBulanRetensiData, bulanTertuaRetensiData,
  jadwalHapusRetensi, namaBulanRetensi,
} from '../lib/retensiData.js'
import { infoDownloadArsip, unduhArsip, simpanCsvArsip, modeDownloadArsip } from '../lib/downloadArsip.js'
import { logAction } from '../lib/audit.js'

const KELAS_SELECT = 'h-9 rounded-lg border border-slate-300 bg-white px-2 text-[13px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
const KUNCI_ABSEN = new Set(['attendance', 'attendanceRekap'])

export default function PusatDownloadRetensi({ peran = 'karyawan', employeeId = null, branchId = null }) {
  const bulanAwal = useMemo(() => daftarBulanRetensiData(), [])
  const [bulanDari, setBulanDari] = useState(bulanAwal[0])
  const [bulanSampai, setBulanSampai] = useState(bulanAwal[bulanAwal.length - 1])
  const [cari, setCari] = useState('')
  const [info, setInfo] = useState(null)
  const [galat, setGalat] = useState('')
  const [memuat, setMemuat] = useState(true)
  const [sibuk, setSibuk] = useState('')
  const [gagalTerakhir, setGagalTerakhir] = useState(null)

  const tertua = bulanTertuaRetensiData()
  const jadwal = jadwalHapusRetensi()
  const bulanTersedia = info?.bulanTersedia?.length ? info.bulanTersedia : bulanAwal
  const labelSumber = info?.labelSumber || modeDownloadArsip().labelSumber

  const muatInfo = useCallback(async () => {
    setMemuat(true)
    setGalat('')
    try {
      setInfo(await infoDownloadArsip({ peran, employeeId, branchId }))
    } catch (e) {
      setInfo(null)
      setGalat(e?.message || 'Info arsip dari database gagal dimuat.')
    } finally {
      setMemuat(false)
    }
  }, [peran, employeeId, branchId])

  useEffect(() => { muatInfo() }, [muatInfo])

  const unduh = async (k, detail) => {
    if (bulanDari > bulanSampai) {
      toast({ title: 'Rentang bulan terbalik', description: 'Bulan dari harus sebelum atau sama dengan bulan sampai.', variant: 'destructive' })
      return
    }
    setSibuk(`${k.key}|${detail ? 'detail' : 'utama'}`)
    setGagalTerakhir(null)
    try {
      const hasil = await unduhArsip({
        key: k.key, bulanDari, bulanSampai, detail, peran, employeeId, branchId,
      })
      simpanCsvArsip(hasil.namaFile, hasil.csv)
      logAction({
        action: 'download-arsip', entity: 'arsip', entityId: k.key,
        detail: `Download arsip ${k.key} ${bulanDari} s.d. ${bulanSampai}${detail ? ' detail' : ''} · ${hasil.jumlahBaris} baris · sumber ${hasil.labelSumber}`,
        before: null, after: null,
      })
      toast({
        title: 'Arsip diunduh dari ' + hasil.labelSumber,
        description: `${k.label}${detail ? ' (detail item)' : ''}: ${hasil.jumlahBaris} baris, ${namaBulanRetensi(bulanDari)} – ${namaBulanRetensi(bulanSampai)}${k.master ? ' (master: bulan tidak menyaring isi)' : ''}. Download tidak menghapus data.`,
      })
    } catch (e) {
      setGagalTerakhir({ k, detail })
      toast({
        title: 'Download gagal — tidak ada file dari cache lokal',
        description: e?.message || 'Coba lagi.',
        variant: 'destructive',
      })
    } finally {
      setSibuk('')
    }
  }

  const katalogTampil = (info?.katalog || []).filter(k => !KUNCI_ABSEN.has(k.key))
  const kelompok = []
  for (const k of katalogTampil) {
    if (cari && !`${k.label} ${k.kategori}`.toLowerCase().includes(cari.toLowerCase())) continue
    const grup = kelompok.find(g => g.kategori === k.kategori)
    if (grup) grup.items.push(k)
    else kelompok.push({ kategori: k.kategori, items: [k] })
  }

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-[12px] leading-relaxed text-slate-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-slate-200">
        <p>
          Semua data riwayat/transaksi hanya disimpan <b>3 bulan kalender termasuk bulan berjalan</b> (Asia/Jakarta).
          Bulan tersedia: <b>{bulanTersedia.map(namaBulanRetensi).join(' · ')}</b> · bulan tertua <b>{namaBulanRetensi(tertua)}</b>
          {jadwal && <> · penghapusan berikutnya <b>{jadwal.tanggal.slice(8, 10).replace(/^0/, '')} {namaBulanRetensi(jadwal.tanggal.slice(0, 7))}</b> (data {namaBulanRetensi(jadwal.bulanTerhapus)} yang sudah tertutup terhapus otomatis)</>}.
          Unduh arsip CSV sebelum jadwal hapus — sesudah terhapus tidak ada salinan tersembunyi dan laporan bulan itu tidak bisa dibuat lagi.
        </p>
        <p className="mt-1.5">
          <b>Sumber download: {labelSumber}</b>
          {labelSumber === 'database server'
            ? ' — file disusun server dari database pada saat download (sinkron dulu), bukan cache lokal perangkat. Offline/token gagal membuat download gagal dan bisa dicoba lagi, tanpa fallback ke cache.'
            : ' — mode lokal murni tidak punya database server, jadi file berasal dari data lokal perangkat ini saja.'}
          {' '}<b>Pengecualian retensi:</b> dokumen terbuka (piutang/utang belum lunas, pesanan/invoice belum selesai,
          kupon/gift aktif bersaldo, sewa berjalan) dan master (produk, stok sekarang, karyawan, pelanggan,
          cabang) tidak terhapus walau tua; dokumen terbuka tua milikmu tetap ikut arsip. Download tidak menghapus.
          CSV titik-koma Excel Indonesia, bukan XLSX.
          {peran !== 'admin' && ' Anda hanya mengunduh data milik sendiri (opname: cabang sendiri), termasuk Manajer.'}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="text-[13px] font-semibold text-slate-900 dark:text-slate-100" htmlFor="retensi-dari">Rentang bulan</label>
        <select id="retensi-dari" className={KELAS_SELECT} value={bulanDari} onChange={e => setBulanDari(e.target.value)}>
          {bulanTersedia.map(b => <option key={b} value={b}>{namaBulanRetensi(b)}</option>)}
        </select>
        <span className="text-slate-500 dark:text-slate-400">–</span>
        <select aria-label="Bulan sampai" className={KELAS_SELECT} value={bulanSampai} onChange={e => setBulanSampai(e.target.value)}>
          {bulanTersedia.map(b => <option key={b} value={b}>{namaBulanRetensi(b)}</option>)}
        </select>
        <Input
          value={cari} onChange={e => setCari(e.target.value)}
          placeholder="Cari kategori…" aria-label="Cari kategori"
          className="min-w-[12rem] flex-1"
        />
      </div>

      {memuat && (
        <p className="text-[13px] text-slate-500 dark:text-slate-400">
          Memuat katalog arsip dari {labelSumber}…
        </p>
      )}
      {!memuat && galat && (
        <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-[13px] text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200">
          <p>{galat}</p>
          <Button type="button" variant="outline" size="sm" className="mt-2" onClick={muatInfo}>
            Coba lagi
          </Button>
        </div>
      )}
      {gagalTerakhir && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-[13px] text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200">
          <span className="flex-1">Download {gagalTerakhir.k.label} gagal. Tidak ada file dari cache lokal.</span>
          <Button type="button" variant="outline" size="sm"
            onClick={() => unduh(gagalTerakhir.k, gagalTerakhir.detail)}>
            Coba lagi
          </Button>
        </div>
      )}

      {!memuat && !galat && kelompok.length === 0 && (
        <p className="text-[13px] text-slate-500 dark:text-slate-400">Tidak ada kategori yang cocok dengan pencarian.</p>
      )}
      {kelompok.map(grup => (
        <div key={grup.kategori}>
          <h4 className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{grup.kategori}</h4>
          <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
            {grup.items.map(k => {
              const catatan = []
              if (k.master) catatan.push('master — bulan tidak menyaring isi')
              if (peran === 'admin' && k.terbukaTua) catatan.push(`${k.terbukaTua} dokumen terbuka lebih tua dari retensi (selamat sampai ditutup)`)
              if (peran === 'admin' && k.tanpaTanggal) catatan.push(`${k.tanpaTanggal} baris tanpa tanggal sah (selamat)`)
              const sibukIni = sibuk.startsWith(`${k.key}|`)
              return (
                <div key={k.key} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                  <div className="min-w-[10rem] flex-1">
                    <p className="text-[13px] font-semibold text-slate-900 dark:text-slate-100">{k.label}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {k.baris} baris di {labelSumber}
                      {catatan.length > 0 && <> · {catatan.join(' · ')}</>}
                    </p>
                  </div>
                  {(k.scope === 'admin' || k.scope === 'manajer') && peran === 'admin' && (
                    <Badge variant="secondary" className="text-[10px]">Admin utama</Badge>
                  )}
                  <Button type="button" variant="outline" size="sm" className="gap-1.5"
                    disabled={Boolean(sibuk)} onClick={() => unduh(k, false)}>
                    <Icon as={Download} size="sm" /> {sibuk === `${k.key}|utama` ? 'Mengunduh…' : 'CSV'}
                  </Button>
                  {k.detail && (
                    <Button type="button" variant="outline" size="sm"
                      disabled={Boolean(sibuk)} onClick={() => unduh(k, true)}>
                      {sibuk === `${k.key}|detail` ? 'Mengunduh…' : 'Detail item'}
                    </Button>
                  )}
                  {sibukIni && <span className="sr-only">Mengunduh {k.label}</span>}
                </div>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
