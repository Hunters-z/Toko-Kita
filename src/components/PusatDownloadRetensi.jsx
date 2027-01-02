// Pusat Download/Arsip Data retensi 3 bulan (2027-01-02, pilihan A).
// Dipakai dua tempat: Pengaturan (peran 'admin' = Admin utama, semua
// kategori) dan Izin/Cuti karyawan (peran 'karyawan', hanya milik
// sendiri + opname cabang sendiri). Scope ditegakkan builder
// barisDownloadRetensi di src/lib/retensiData.js, bukan hanya UI ini.
import { useMemo, useState } from 'react'
import { Button } from './ui/button.jsx'
import { Input } from './ui/input.jsx'
import { Badge } from './ui/badge.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { Download } from 'lucide-react'
import { toast } from './ui/use-toast.jsx'
import {
  KATALOG_DOWNLOAD_RETENSI, barisDownloadRetensi, csvRetensi,
  namaFileRetensi, infoRetensiDb, daftarBulanRetensiData,
  bulanTertuaRetensiData, jadwalHapusRetensi, namaBulanRetensi,
} from '../lib/retensiData.js'

const KELAS_SELECT = 'h-9 rounded-lg border border-slate-300 bg-white px-2 text-[13px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'

export default function PusatDownloadRetensi({ db, peran = 'karyawan', employeeId = null, branchId = null }) {
  const bulanTersedia = useMemo(() => daftarBulanRetensiData(), [])
  const [bulanDari, setBulanDari] = useState(bulanTersedia[0])
  const [bulanSampai, setBulanSampai] = useState(bulanTersedia[bulanTersedia.length - 1])
  const [cari, setCari] = useState('')

  const tertua = bulanTertuaRetensiData()
  const jadwal = jadwalHapusRetensi()
  const info = useMemo(() => new Map(infoRetensiDb(db).map(i => [i.key, i])), [db])

  // Karyawan hanya melihat kategori miliknya/cabangnya; jumlah baris
  // dihitung lewat builder berscope agar hitungan orang lain tidak
  // ikut tampil. Admin memakai infoRetensiDb (termasuk terbuka tua).
  const katalogTampil = KATALOG_DOWNLOAD_RETENSI.filter(k =>
    peran === 'admin' || k.scope === 'sendiri' || k.scope === 'cabang')
  const jumlahBaris = k => peran === 'admin'
    ? (info.get(k.key)?.tersimpan ?? 0)
    : (barisDownloadRetensi(db, k.key, { peran, employeeId, branchId })?.baris.length ?? 0)

  const unduh = (k, detail) => {
    const hasil = barisDownloadRetensi(db, k.key, {
      bulanDari, bulanSampai, peran, employeeId, branchId, detail,
    })
    if (!hasil) {
      toast({ title: 'Tidak boleh diunduh', description: `Kategori ${k.label} bukan untuk peran Anda.`, variant: 'destructive' })
      return
    }
    const blob = new Blob([csvRetensi(hasil.baris, hasil.kolom)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = namaFileRetensi(k.key, bulanDari, bulanSampai, detail)
    a.click()
    URL.revokeObjectURL(url)
    toast({
      title: 'Arsip diunduh',
      description: `${k.label}${detail ? ' (detail item)' : ''}: ${hasil.baris.length} baris, ${namaBulanRetensi(bulanDari)} – ${namaBulanRetensi(bulanSampai)}. Download tidak menghapus data.`,
    })
  }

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
          <b>Pengecualian:</b> dokumen terbuka (piutang/utang belum lunas, pesanan/invoice belum selesai,
          kupon/gift aktif bersaldo, sewa berjalan) dan master (produk, stok sekarang, karyawan, pelanggan,
          cabang, pengaturan) tidak terhapus walau tua. Download tidak menghapus.
          CSV titik-koma Excel Indonesia, bukan XLSX.
          {peran !== 'admin' && ' Anda hanya mengunduh data milik sendiri (opname: cabang sendiri).'}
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

      {kelompok.length === 0 && (
        <p className="text-[13px] text-slate-500 dark:text-slate-400">Tidak ada kategori yang cocok dengan pencarian.</p>
      )}
      {kelompok.map(grup => (
        <div key={grup.kategori}>
          <h4 className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{grup.kategori}</h4>
          <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
            {grup.items.map(k => {
              const i = info.get(k.key)
              const catatan = []
              if (peran === 'admin' && i?.terbukaTua) catatan.push(`${i.terbukaTua} dokumen terbuka lebih tua dari retensi (selamat sampai ditutup)`)
              if (peran === 'admin' && i?.tanpaTanggal) catatan.push(`${i.tanpaTanggal} baris tanpa tanggal sah (selamat)`)
              return (
                <div key={k.key} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                  <div className="min-w-[10rem] flex-1">
                    <p className="text-[13px] font-semibold text-slate-900 dark:text-slate-100">{k.label}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {jumlahBaris(k)} baris tersimpan
                      {catatan.length > 0 && <> · {catatan.join(' · ')}</>}
                    </p>
                  </div>
                  {k.scope === 'admin' && peran === 'admin' && (
                    <Badge variant="secondary" className="text-[10px]">Admin utama</Badge>
                  )}
                  <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => unduh(k, false)}>
                    <Icon as={Download} size="sm" /> CSV
                  </Button>
                  {k.detail && (
                    <Button type="button" variant="outline" size="sm" onClick={() => unduh(k, true)}>
                      Detail item
                    </Button>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
