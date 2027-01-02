// Slip Gaji — dihitung dari absensi + kontrak aktif karyawan + aturan lembur.
// SUMBER GAJI (satu kebenaran): kontrak aktif di tk_contracts (gaji pokok +
// tunjangan bulanan) bila ada; bila tidak ada kontrak, fallback ke tarif harian
// per jabatan (tk_salaries, bisa diubah admin) seperti sebelumnya.
//   total = gaji pokok + tunjangan + upah lembur + bonus − potongan − denda telat
// Lembur: jam kerja (check-in → check-out) di atas jam normal — durasi shift
// karyawan hari itu bila ada, jika tidak aturan tk_overtime_rules.
// Denda telat dan tarif lembur mengikuti tk_overtime_rules (bukan hardcode).
import { useState, useMemo } from 'react'
import { loadDB, rp } from '../lib/store.js'
import { absensiTampil, rekapBulanKaryawan, bulanTertuaRetensi, namaBulanIndonesia, jadwalHapusAbsensiBerikutnya } from '../lib/absensiData.js'
import { getStore, setStore } from '../lib/erpModulesStore.js'
import { getAdminSession, getPegawaiSession } from '../lib/session.js'
import {
  loadContracts, effectivePay, loadOvertimeRules, saveOvertimeRules,
  loadSchedules, shiftForEmployeeOn, overtimeHoursForRecord, overtimeHourlyRate,
  HOURS_PER_MONTH,
} from '../lib/hr.js'
import { Icon } from '@/components/ui/icon.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Label } from '@/components/ui/label.jsx'
import { toast } from '@/components/ui/use-toast.jsx'
import { Banknote, CalendarCheck, Clock, Plane, Download, Timer, Printer, MessageCircle } from 'lucide-react'
import { buatSlipGajiPdf, buatSlipGajiPng, cetakSlipGaji, nomorWhatsApp } from '../lib/slipGajiPdf.js'

// Tarif gaji di DB utama (ikut sinkron cloud); server memulihkan
// nilai tersimpan pada push karyawan supaya hanya admin yang mengubah.
const loadRates = () => getStore('tk_salaries', {})
const saveRates = r => setStore('tk_salaries', r)

// gaji harian default per jabatan (rupiah) — hanya dipakai bila karyawan TANPA kontrak
const DEFAULT_RATE = { Kasir: 120000, Gudang: 110000, Manager: 220000 }
const rateOf = (emp, rates) => Number(rates[emp.role] ?? DEFAULT_RATE[emp.role] ?? 100000)

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const now = new Date()
const CUR = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`

export default function SlipGaji() {
  const db = loadDB()
  const admin = getAdminSession(db)
  const pegawai = getPegawaiSession(db)
  const me = admin ? null : db.employees.find(e => e.id === pegawai?.employeeId)

  const [rates, setRates] = useState(loadRates)
  const [rules, setRules] = useState(loadOvertimeRules)
  const [month, setMonth] = useState(CUR)
  const [edits, setEdits] = useState({}) // {empId: {bonus, potongan}}

  const att = absensiTampil(db) // riwayat lokal perangkat ini + rekaman terakhir cloud (tanpa foto)
  const contracts = useMemo(loadContracts, [])
  const schedules = useMemo(loadSchedules, [])

  const employees = admin ? db.employees.filter(e => e.active !== false) : (me ? [me] : [])

  const calc = emp => {
    const monthAtt = att.filter(a => a.employeeId === emp.id && (a.date || '').startsWith(month))
    // Rekap bulanan angka saja dari cloud (2026-12-28): di perangkat
    // lain riwayat lokal hanya absensi terakhir, jadi angka sebulan
    // penuh diambil dari rekap yang didorong perangkat asal. Angka
    // terbesar menang per metrik; di perangkat asal keduanya sama.
    const rekap = rekapBulanKaryawan(db, emp.id, month)
    const hadirLokal = monthAtt.filter(a => a.status === 'hadir' || a.status === 'terlambat').length
    const telatLokal = monthAtt.filter(a => a.status === 'terlambat').length
    const izinLokal = monthAtt.filter(a => a.status === 'izin').length
    const hadir = Math.max(hadirLokal, rekap?.hadir || 0)
    const telat = Math.max(telatLokal, rekap?.telat || 0)
    const izin = Math.max(izinLokal, rekap?.izin || 0)
    const dariRekap = Boolean(rekap) && (hadir > hadirLokal || telat > telatLokal || izin > izinLokal)
    const pay = effectivePay(emp, contracts)
    const hasContract = pay.source === 'kontrak'
    // Jam lembur bulan ini (per rekaman absensi, vs shift / aturan).
    const otHoursLokal = monthAtt.reduce((s, a) => {
      const shift = shiftForEmployeeOn(emp.id, a.date, schedules)
      return s + overtimeHoursForRecord(a, shift, rules)
    }, 0)
    const otHours = Math.max(otHoursLokal, rekap?.lemburJam || 0)
    const otRate = overtimeHourlyRate(pay.baseSalary, rules)
    const otPay = Math.round(otHours * otRate)
    const dailyRate = rateOf(emp, rates)
    const base = hasContract ? pay.baseSalary : hadir * dailyRate
    const allowance = hasContract ? pay.allowance : 0
    const bonus = Number(edits[emp.id]?.bonus || 0)
    const potonganLain = Number(edits[emp.id]?.potongan || 0)
    const dendaTelat = telat * Number(rules.lateFine || 0)
    const potongan = potonganLain + dendaTelat
    const total = base + allowance + otPay + bonus - potongan
    return { hadir, telat, izin, dariRekap, rate: dailyRate, hasContract, pay, base, allowance, otHours, otRate, otPay, bonus, potonganLain, dendaTelat, potongan, total }
  }

  const setRate = (role, val) => {
    const next = { ...rates, [role]: Number(val || 0) }
    setRates(next); saveRates(next)
  }
  const setRule = patch => {
    const next = { ...rules, ...patch }
    setRules(next); saveOvertimeRules(next)
  }

  const slipData = emp => {
    const c = calc(emp)
    return {
      shopName: db.settings?.shopName || 'Toko Kita',
      period: `${MONTHS[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`,
      employee: emp.name,
      role: emp.role,
      contractLabel: c.hasContract ? `Kontrak ${c.pay.type} aktif` : 'Tanpa kontrak aktif (tarif harian)',
      stats: [
        ['Hadir', `${c.hadir} hari`, 'termasuk terlambat', 'hijau'],
        ['Terlambat', `${c.telat} kali`, c.telat ? `denda ${rp(c.dendaTelat)}` : 'tidak ada denda', 'kuning'],
        ['Lembur', `${c.otHours} jam`, c.otHours ? `upah ${rp(c.otPay)}` : 'tidak ada lembur', 'biru'],
        ['Izin', `${c.izin} hari`, c.izin ? 'tidak dibayar' : 'tidak ada izin', 'abu'],
      ],
      rows: [
        [c.hasContract ? 'Gaji pokok' : `Gaji pokok (${c.hadir} hari x ${rp(c.rate)})`, rp(c.base)],
        ['Tunjangan', rp(c.allowance)],
        [`Upah lembur (${c.otHours} jam x ${rp(c.otRate)})`, rp(c.otPay)],
        ['Bonus', rp(c.bonus)],
        [`Denda telat (${c.telat} kali)`, `-${rp(c.dendaTelat)}`, true],
        ['Potongan lain', `-${rp(c.potonganLain)}`, true],
      ],
      totalLabel: 'Total diterima',
      totalValue: rp(c.total),
    }
  }
  const namaFileSlip = (emp, ext) => `slip-gaji-${emp.name.replace(/\s+/g, '-').toLowerCase()}-${month}.${ext}`
  const unduhBlob = (blob, nama) => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = nama
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const downloadSlip = emp => {
    unduhBlob(buatSlipGajiPdf(slipData(emp)), namaFileSlip(emp, 'pdf'))
    toast({ title: 'Slip PDF diunduh' })
  }
  const printSlip = emp => {
    if (!cetakSlipGaji(slipData(emp))) toast({ title: 'Jendela cetak diblokir browser', description: 'Izinkan pop-up untuk situs ini, lalu coba lagi.' })
  }
  const kirimWhatsApp = async emp => {
    const data = slipData(emp)
    const blob = await buatSlipGajiPng(data)
    const file = new File([blob], namaFileSlip(emp, 'png'), { type: 'image/png' })
    const teks = `Halo ${emp.name}, ini slip gaji ${data.period} dari ${data.shopName}. Total diterima ${data.totalValue}.`
    // Di HP, menu bagikan bisa mengirim gambar langsung ke WhatsApp.
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: `Slip gaji ${data.period}`, text: teks })
        return
      } catch (e) {
        if (e?.name === 'AbortError') return
      }
    }
    // Browser desktop tidak bisa melampirkan gambar lewat tautan WhatsApp:
    // gambar diunduh, lalu chat karyawan dibuka untuk dilampirkan manual.
    unduhBlob(blob, file.name)
    const nomor = nomorWhatsApp(emp.phone)
    window.open(nomor ? `https://wa.me/${nomor}?text=${encodeURIComponent(teks)}` : `https://wa.me/?text=${encodeURIComponent(teks)}`, '_blank', 'noopener')
    toast({ title: 'Gambar slip diunduh', description: nomor ? 'Lampirkan gambar itu di chat WhatsApp yang terbuka.' : 'Nomor HP karyawan belum diisi; lampirkan gambar di WhatsApp.' })
  }
  const monthLabel = `${MONTHS[Number(month.slice(5)) - 1] || ''} ${month.slice(0, 4)}`

  return (
    <div className="p-4 md:p-7 max-w-4xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2.5">
          <Icon as={Banknote} size="lg" className="text-blue-600" />
          <h1 className="font-disp text-lg md:text-xl font-semibold text-slate-900">Slip Gaji</h1>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Input type="month" aria-label="Pilih bulan slip gaji" min={bulanTertuaRetensi()} value={month} onChange={e => setMonth(e.target.value)} className="month-picker w-[11.5rem] max-w-[calc(100vw-2rem)] h-10 shrink-0" />
        </div>
      </div>
      <p className="text-[12px] text-slate-500 -mt-3">
        Gaji bulan <b className="text-slate-700">{monthLabel}</b> · gaji pokok + tunjangan mengikuti <b className="text-slate-700">kontrak aktif</b> karyawan (menu Kontrak); tanpa kontrak memakai tarif harian per jabatan · denda keterlambatan {rp(rules.lateFine)}/kali · izin tidak dibayar.
      </p>
      <p className="text-[12px] text-amber-700 dark:text-amber-400 bg-amber-soft rounded-lg px-3 py-2 -mt-3">
        Slip dihitung dari data absensi yang disimpan <b>3 bulan kalender termasuk bulan berjalan</b> (bulan tertua tersedia: <b>{namaBulanIndonesia(bulanTertuaRetensi())}</b>).
        Bulan sebelum itu sudah terhapus otomatis dan slipnya tidak bisa dihitung ulang — unduh data absen/slip sebelum jadwal hapus berikutnya
        {jadwalHapusAbsensiBerikutnya() ? <> (<b>1 {namaBulanIndonesia(jadwalHapusAbsensiBerikutnya().tanggal.slice(0, 7))}</b>, data {namaBulanIndonesia(jadwalHapusAbsensiBerikutnya().bulanTerhapus)} terhapus)</> : null}.
      </p>

      {/* Aturan lembur — admin saja */}
      {admin && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h3 className="font-disp font-semibold text-[14px] mb-1 text-slate-900 flex items-center gap-2">
            <Icon as={Timer} size="md" className="text-blue-600" /> Aturan Lembur
          </h3>
          <p className="text-[11px] text-slate-500 mb-3">
            Jam lembur = durasi kerja (check-in → check-out) di atas jam normal. Durasi shift karyawan hari itu bila ada, jika tidak jam normal di bawah ini.
            Tarif lembur per jam = pengali × (gaji pokok bulanan / {HOURS_PER_MONTH}). Atau isi tarif tetap di bawah.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="space-y-1.5">
              <Label>Jam normal / hari</Label>
              <Input type="number" min="1" max="24" value={rules.normalHoursPerDay} onChange={e => setRule({ normalHoursPerDay: Number(e.target.value || 0) })} />
            </div>
            <div className="space-y-1.5">
              <Label>Pengali tarif lembur</Label>
              <Input type="number" min="1" step="0.25" value={rules.multiplier} onChange={e => setRule({ multiplier: Number(e.target.value || 0) })} />
            </div>
            <div className="space-y-1.5">
              <Label>Tarif lembur tetap (Rp/jam, opsional)</Label>
              <Input type="number" min="0" value={rules.ratePerHour ?? ''} placeholder="otomatis dari gaji" onChange={e => setRule({ ratePerHour: e.target.value === '' ? null : Number(e.target.value) })} />
            </div>
            <div className="space-y-1.5">
              <Label>Denda telat (Rp/kali)</Label>
              <Input type="number" min="0" value={rules.lateFine} onChange={e => setRule({ lateFine: Number(e.target.value || 0) })} />
            </div>
          </div>
        </div>
      )}

      {/* Rate per jabatan — admin saja, hanya untuk karyawan tanpa kontrak */}
      {admin && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h3 className="font-disp font-semibold text-[14px] mb-1 text-slate-900">Gaji Harian per Jabatan</h3>
          <p className="text-[11px] text-slate-500 mb-3">Hanya dipakai untuk karyawan yang <b>belum punya kontrak aktif</b>. Karyawan berkontrak memakai gaji pokok + tunjangan dari kontraknya.</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[...new Set([...db.employees.map(e => e.role), ...Object.keys(DEFAULT_RATE)])].filter(Boolean).map(role => (
              <div key={role} className="space-y-1.5">
                <label className="form-label block mb-1.5">{role}</label>
                <Input type="number" value={rates[role] ?? DEFAULT_RATE[role] ?? 100000} onChange={e => setRate(role, e.target.value)} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Slip per karyawan */}
      {employees.length === 0 && <p className="text-slate-500 text-[13px]">Belum ada data karyawan.</p>}
      {employees.map(emp => {
        const c = calc(emp)
        return (
          <div key={emp.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
            <div className="flex flex-wrap items-center gap-2.5 mb-4">
              <span className="w-10 h-10 rounded-full bg-blue-600 text-white grid place-items-center font-semibold text-xs">{(emp.name || '?').slice(0, 2).toUpperCase()}</span>
              <div>
                <b className="text-[14px] text-slate-900 block">{emp.name || 'Tanpa nama'}</b>
                <span className="text-[12px] text-slate-500">
                  {emp.role} · {c.hasContract ? `kontrak ${c.pay.type} · ${rp(c.base)}/bulan` : `${rp(c.rate)}/hari`}
                </span>
                {c.hasContract && <Badge variant="success" className="ml-2">Kontrak aktif</Badge>}
                {c.dariRekap && <Badge variant="outline" className="ml-2">Rekap bulanan cloud</Badge>}
              </div>
              <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                <span className="font-disp font-semibold text-lg text-blue-600">{rp(c.total)}</span>
                <Button size="sm" variant="outline" className="h-8 rounded-lg gap-1.5" onClick={() => downloadSlip(emp)}>
                  <Icon as={Download} size="sm" /> PDF
                </Button>
                <Button size="sm" variant="outline" className="h-8 rounded-lg gap-1.5" onClick={() => printSlip(emp)}>
                  <Icon as={Printer} size="sm" /> Cetak
                </Button>
                <Button size="sm" variant="outline" className="h-8 rounded-lg gap-1.5" onClick={() => kirimWhatsApp(emp)}>
                  <Icon as={MessageCircle} size="sm" /> WhatsApp
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500"><Icon as={CalendarCheck} size="sm" /> Hadir</div>
                <div className="text-lg font-semibold text-slate-900 mt-0.5">{c.hadir} <span className="text-[11px] font-medium text-slate-400">hari</span></div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500"><Icon as={Clock} size="sm" /> Terlambat</div>
                <div className="text-lg font-semibold text-gold mt-0.5">{c.telat} <span className="text-[11px] font-medium text-slate-400">kali</span></div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500"><Icon as={Timer} size="sm" /> Lembur</div>
                <div className="text-lg font-semibold text-blue-600 mt-0.5">{c.otHours} <span className="text-[11px] font-medium text-slate-400">jam</span></div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500"><Icon as={Plane} size="sm" /> Izin</div>
                <div className="text-lg font-semibold text-slate-500 mt-0.5">{c.izin} <span className="text-[11px] font-medium text-slate-400">hari</span></div>
              </div>
            </div>

            {/* Rincian perhitungan */}
            <div className="rounded-xl border border-slate-100 divide-y divide-slate-100 text-[13px] mb-3">
              <div className="flex justify-between py-1.5 px-3">
                <span className="text-slate-600">Gaji pokok {c.hasContract ? '(kontrak, bulanan)' : `(${c.hadir} hari × ${rp(c.rate)})`}</span>
                <b className="text-slate-900">{rp(c.base)}</b>
              </div>
              <div className="flex justify-between py-1.5 px-3">
                <span className="text-slate-600">Tunjangan</span>
                <b className="text-slate-900">{rp(c.allowance)}</b>
              </div>
              <div className="flex justify-between py-1.5 px-3">
                <span className="text-slate-600">Upah lembur ({c.otHours} jam × {rp(c.otRate)})</span>
                <b className="text-blue-600">{rp(c.otPay)}</b>
              </div>
              <div className="flex justify-between py-1.5 px-3">
                <span className="text-slate-600">Bonus</span>
                <b className="text-slate-900">{rp(c.bonus)}</b>
              </div>
              <div className="flex justify-between py-1.5 px-3">
                <span className="text-slate-600">Potongan lain</span>
                <b className="text-red-600">−{rp(c.potonganLain)}</b>
              </div>
              <div className="flex justify-between py-1.5 px-3">
                <span className="text-slate-600">Denda telat ({c.telat} × {rp(rules.lateFine)})</span>
                <b className="text-red-600">−{rp(c.dendaTelat)}</b>
              </div>
              <div className="flex justify-between py-2 px-3 bg-slate-50 rounded-b-xl">
                <b className="text-slate-900">Total diterima</b>
                <b className="text-blue-600">{rp(c.total)}</b>
              </div>
            </div>

            {admin && (
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="form-label block mb-1.5">Bonus (Rp)</label>
                  <Input type="number" placeholder="0" value={edits[emp.id]?.bonus ?? ''} onChange={e => setEdits({ ...edits, [emp.id]: { ...edits[emp.id], bonus: e.target.value } })} />
                </div>
                <div className="space-y-1">
                  <label className="form-label block mb-1.5">Potongan lain (Rp)</label>
                  <Input type="number" placeholder="0" value={edits[emp.id]?.potongan ?? ''} onChange={e => setEdits({ ...edits, [emp.id]: { ...edits[emp.id], potongan: e.target.value } })} />
                </div>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
