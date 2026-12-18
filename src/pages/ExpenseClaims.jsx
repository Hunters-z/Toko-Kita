// Klaim Pengeluaran Karyawan — ajukan klaim, admin setujui/tolak, tandai dibayar.
// Saat dibayar: tercatat sebagai pengeluaran di database utama (koleksi expenses)
// + jurnal double-entry ke tk_journal (debit Beban Operasional 5200,
// kredit Kas 1100). Data klaim: localStorage tk_expense_claims (src/lib/hr.js).
import { useState, useEffect, useMemo } from 'react'
import { loadDB, saveDB, uid, rp } from '../lib/store.js'
import { getAdminSession, getPegawaiSession } from '../lib/session.js'
import { isAdminSession } from '../lib/permissions.js'
import { loadClaims, saveClaims, appendJournal, todayStr, fmtDate, newId } from '../lib/hr.js'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Label } from '@/components/ui/label.jsx'
import { Textarea } from '@/components/ui/textarea.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { toast } from '@/components/ui/use-toast.jsx'
import { Receipt, CheckCircle2, XCircle, Clock, Banknote, Send, Paperclip, X, FileText } from 'lucide-react'
import { processAttachmentFile, ATTACH_MAX_FILES } from '../lib/claimAttachment.js'

function StatusBadge({ status }) {
  if (status === 'Disetujui') return <Badge variant="success" className="gap-1"><Icon as={CheckCircle2} size="sm" /> Disetujui</Badge>
  if (status === 'Ditolak') return <Badge variant="destructive" className="gap-1"><Icon as={XCircle} size="sm" /> Ditolak</Badge>
  if (status === 'Dibayar') return <Badge className="gap-1 bg-ocean-soft text-ocean-ink border-0"><Icon as={Banknote} size="sm" /> Dibayar</Badge>
  return <Badge className="gap-1 bg-gold-soft text-gold border-0"><Icon as={Clock} size="sm" /> Diajukan</Badge>
}

export default function ExpenseClaims() {
  const db = loadDB()
  // TK1-A1-F4: db diteruskan supaya invalidasi sesi PIN-default bekerja.
  const admin = getAdminSession(db)
  const pegawai = getPegawaiSession(db)
  const me = admin ? null : db.employees.find(e => e.id === pegawai?.employeeId)

  const [claims, setClaims] = useState(loadClaims)
  const [form, setForm] = useState({ date: todayStr(), desc: '', amount: '', note: '' })
  const [attachments, setAttachments] = useState([])

  useEffect(() => { saveClaims(claims) }, [claims])

  const visible = useMemo(
    () => admin ? [...claims].sort((a, b) => (b.createdAt || '') < (a.createdAt || '') ? -1 : 1)
      : claims.filter(c => c.employeeId === me?.id).sort((a, b) => (b.createdAt || '') < (a.createdAt || '') ? -1 : 1),
    [claims, admin, me]
  )
  const pending = visible.filter(c => c.status === 'Diajukan').length
  const totalDibayar = visible.filter(c => c.status === 'Dibayar').reduce((s, c) => s + Number(c.amount || 0), 0)

  const submit = e => {
    e.preventDefault()
    if (!me) return
    if (!form.desc.trim()) { toast({ title: 'Keterangan wajib diisi', variant: 'destructive' }); return }
    if (!(Number(form.amount) > 0)) { toast({ title: 'Nominal harus lebih dari 0', variant: 'destructive' }); return }
    const rec = {
      id: newId('clm_'), employeeId: me.id, date: form.date, desc: form.desc.trim(),
      amount: Number(form.amount), note: form.note.trim(), attachments, status: 'Diajukan',
      createdAt: new Date().toISOString(),
    }
    setClaims(prev => [rec, ...prev])
    setForm({ date: todayStr(), desc: '', amount: '', note: '' }); setAttachments([])
    toast({ title: 'Klaim diajukan', description: 'Menunggu persetujuan admin.' })
  }


  const addFiles = async e => {
    const files = [...(e.target.files || [])]
    e.target.value = ''
    if (attachments.length + files.length > ATTACH_MAX_FILES) {
      toast({ title: `Maks ${ATTACH_MAX_FILES} lampiran per klaim`, variant: 'destructive' }); return
    }
    try {
      const processed = []
      for (const f of files) processed.push(await processAttachmentFile(f))
      setAttachments(prev => [...prev, ...processed])
    } catch (err) {
      toast({ title: err.message, variant: 'destructive' })
    }
  }

  const decide = (id, status) => {
    // TK1-A2-F3: persetujuan HANYA sesi admin — tombol yang disembunyikan
    // di UI bukan pengaman. Cek di dalam fungsi penentu, dengan sesi segar.
    if (!isAdminSession(loadDB())) {
      toast({ title: 'Hanya admin yang boleh memutuskan klaim', variant: 'destructive' })
      return
    }
    setClaims(prev => prev.map(c => c.id === id ? { ...c, status, decidedAt: new Date().toISOString() } : c))
    toast({ title: status === 'Disetujui' ? 'Klaim disetujui' : 'Klaim ditolak' })
  }

  const pay = claim => {
    // Alur persetujuan yang sama (klaim yang disetujui -> dibayar, menulis
    // pengeluaran + jurnal): hanya sesi admin, dicek di sini juga.
    if (!isAdminSession(loadDB())) {
      toast({ title: 'Hanya admin yang boleh membayar klaim', variant: 'destructive' })
      return
    }
    // Re-base ke DB segar (pola POS/Invoices): `db` di atas dimuat saat
    // render dan bisa basi — menyimpan snapshot-nya akan menimpa perubahan
    // modul lain sejak halaman dibuka.
    const fresh = loadDB()
    const emp = fresh.employees.find(e => e.id === claim.employeeId)
    const desc = `Klaim ${emp?.name || '?'}: ${claim.desc}`
    // 1) Pengeluaran di database utama (masuk laporan keuangan toko).
    const nextDb = {
      ...fresh,
      expenses: [{ id: 'x' + Date.now(), desc, cat: 'Lain-lain', amount: Number(claim.amount), at: new Date().toISOString() }, ...fresh.expenses],
    }
    saveDB(nextDb)
    // 2) Jurnal double-entry: debit Beban Operasional 5200, kredit Kas 1100.
    appendJournal({
      id: uid('jrn_'), date: todayStr(),
      memo: `Pembayaran ${desc}`,
      source: 'klaim-pengeluaran', refId: claim.id,
      lines: [
        { account: '5200', name: 'Beban Operasional', debit: Number(claim.amount), credit: 0 },
        { account: '1100', name: 'Kas', debit: 0, credit: Number(claim.amount) },
      ],
    })
    setClaims(prev => prev.map(c => c.id === claim.id ? { ...c, status: 'Dibayar', paidAt: new Date().toISOString() } : c))
    toast({ title: 'Klaim dibayar', description: `${rp(claim.amount)} tercatat di Pengeluaran + jurnal (5200/1100).` })
  }

  const empName = id => db.employees.find(e => e.id === id)?.name || db.deletedEmployees?.find(e => String(e.id) === String(id))?.name || '?'

  return (
    <div className="p-4 md:p-7 max-w-4xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2.5">
          <Icon as={Receipt} size="lg" className="text-blue-600" />
          <h1 className="font-disp text-lg md:text-xl font-semibold text-slate-900">Klaim Pengeluaran</h1>
        </div>
        {pending > 0 && <span className="bg-gold-soft text-gold text-[11px] font-semibold px-2.5 py-0.5 rounded-md">{pending} menunggu</span>}
        {totalDibayar > 0 && <span className="text-[12px] text-slate-500">Total dibayar: <b className="text-slate-700">{rp(totalDibayar)}</b></span>}
      </div>

      {!admin && me && (
        <form onSubmit={submit} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
          <h3 className="font-disp font-semibold text-[14px] text-slate-900">Ajukan Klaim</h3>
          <div className="form-grid">
            <div className="space-y-1.5">
              <Label>Tanggal pengeluaran</Label>
              <Input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>Nominal (Rp)</Label>
              <Input type="number" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} placeholder="cth. 150000" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Keterangan</Label>
            <Input value={form.desc} onChange={e => setForm({ ...form, desc: e.target.value })} placeholder="cth. Bensin antar barang ke pelanggan" />
          </div>
          <div className="space-y-1.5">
            <Label>Catatan</Label>
            <Textarea value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} placeholder="cth. Kwitansi SPBU no. 123, foto kwitansi tersimpan di arsip toko" />
          </div>
          <div className="space-y-1.5">
            <Label>Foto / dokumen lampiran (opsional, maks {ATTACH_MAX_FILES})</Label>
            <label className="flex items-center gap-2 border border-dashed border-slate-300 rounded-lg px-3 py-2.5 text-[13px] text-slate-600 cursor-pointer hover:bg-slate-50">
              <Icon as={Paperclip} size="sm" className="text-blue-600" />
              Tambah foto kwitansi atau PDF (foto maks 5 MB, PDF maks 700 KB)
              <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" multiple className="hidden" onChange={addFiles} />
            </label>
            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {attachments.map((a, i) => (
                  <span key={i} className="relative inline-flex items-center gap-2 border border-slate-200 rounded-lg p-1.5 pr-2 text-[12px] text-slate-700">
                    {a.kind === 'foto'
                      ? <img src={a.dataUrl} alt={a.name} className="w-10 h-10 object-cover rounded" />
                      : <span className="w-10 h-10 grid place-items-center bg-red-50 text-red-600 rounded"><Icon as={FileText} size="sm" /></span>}
                    <span className="max-w-[140px] truncate">{a.name}</span>
                    <button type="button" aria-label={`Hapus ${a.name}`} className="text-slate-400 hover:text-red-600"
                      onClick={() => setAttachments(prev => prev.filter((_, j) => j !== i))}>
                      <Icon as={X} size="sm" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
          <Button type="submit" className="gap-2 bg-blue-600 hover:bg-blue-700 text-white"><Icon as={Send} size="sm" /> Kirim klaim</Button>
        </form>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <h3 className="font-disp font-semibold text-[14px] mb-3 text-slate-900">{admin ? 'Semua Klaim Karyawan' : 'Riwayat Klaim Saya'}</h3>
        {visible.length === 0 && <p className="text-slate-500 text-[13px]">Belum ada klaim.</p>}
        {visible.map(c => (
          <div key={c.id} className="py-3 border-b border-slate-100 last:border-0">
            <div className="flex flex-wrap items-center gap-2.5 text-[13px]">
              <span className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 grid place-items-center shrink-0"><Icon as={Receipt} size="sm" /></span>
              <div className="min-w-0">
                {admin && <b className="block text-slate-900">{empName(c.employeeId)}</b>}
                <span className="text-slate-600">{c.desc} · {fmtDate(c.date)}</span>
                {c.note && <span className="block text-[12px] text-slate-500 italic">"{c.note}"</span>}
              </div>
              <div className="ml-auto flex items-center gap-2">
                <b className="text-slate-900">{rp(c.amount)}</b>
                <StatusBadge status={c.status} />
                {admin && c.status === 'Diajukan' && (
                  <span className="flex gap-1.5">
                    <Button size="sm" variant="outline" className="h-7 rounded-full text-[11px] gap-1 text-emerald-700 hover:bg-emerald-50" onClick={() => decide(c.id, 'Disetujui')}><Icon as={CheckCircle2} size="sm" /> Setujui</Button>
                    <Button size="sm" variant="outline" className="h-7 rounded-full text-[11px] gap-1 text-red-600 hover:bg-red-50" onClick={() => decide(c.id, 'Ditolak')}><Icon as={XCircle} size="sm" /> Tolak</Button>
                  </span>
                )}
                {admin && c.status === 'Disetujui' && (
                  <Button size="sm" className="h-7 rounded-full text-[11px] gap-1 bg-blue-600 hover:bg-blue-700 text-white" onClick={() => pay(c)}>
                    <Icon as={Banknote} size="sm" /> Tandai dibayar
                  </Button>
                )}
              </div>
            </div>
            {Array.isArray(c.attachments) && c.attachments.length > 0 && (
              <div className="flex flex-wrap gap-2 pl-[48px] mt-2">
                {c.attachments.map((a, i) => (
                  <a key={i} href={a.dataUrl} target="_blank" rel="noreferrer" download={a.kind === 'pdf' ? a.name : undefined}
                    className="inline-flex items-center gap-2 border border-slate-200 rounded-lg p-1.5 pr-2 text-[12px] text-blue-700 hover:bg-blue-50">
                    {a.kind === 'foto'
                      ? <img src={a.dataUrl} alt={a.name} className="w-9 h-9 object-cover rounded" />
                      : <span className="w-9 h-9 grid place-items-center bg-red-50 text-red-600 rounded"><Icon as={FileText} size="sm" /></span>}
                    <span className="max-w-[140px] truncate">{a.name}</span>
                  </a>
                ))}
              </div>
            )}
            {c.status === 'Dibayar' && <p className="text-[11px] text-slate-500 pl-[48px] mt-1">Dibayar {c.paidAt ? fmtDate(c.paidAt.slice(0, 10)) : ''}. Tercatat di Pengeluaran toko + jurnal 5200/1100.</p>}
          </div>
        ))}
      </div>
    </div>
  )
}
