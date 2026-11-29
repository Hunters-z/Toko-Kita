import { useMemo, useState } from 'react'
import { Card } from './Dashboard.jsx'
import { Button } from '../components/ui/button.jsx'
import { Badge } from '../components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { getAuditLog, clearAuditLog, summarizeChanges } from '../lib/audit.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'

function distinct(values) {
  return [...new Set(values.filter(Boolean))].sort()
}

function fmtWaktu(iso) {
  const d = new Date(iso)
  if (isNaN(d)) return iso || '—'
  return d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
}

export default function AuditTrail() {
  const [log, setLog] = useState(() => getAuditLog())
  const [dari, setDari] = useState('')
  const [sampai, setSampai] = useState('')
  const [pengguna, setPengguna] = useState('')
  const [aksi, setAksi] = useState('')
  const [entitas, setEntitas] = useState('')

  const users = useMemo(() => distinct(log.map(e => e.user)), [log])
  const actions = useMemo(() => distinct(log.map(e => e.action)), [log])
  const entities = useMemo(() => distinct(log.map(e => e.entity)), [log])

  const filtered = useMemo(() => {
    return log.filter(e => {
      if (dari && new Date(e.at) < new Date(dari + 'T00:00:00')) return false
      if (sampai && new Date(e.at) > new Date(sampai + 'T23:59:59')) return false
      if (pengguna && e.user !== pengguna) return false
      if (aksi && e.action !== aksi) return false
      if (entitas && e.entity !== entitas) return false
      return true
    })
  }, [log, dari, sampai, pengguna, aksi, entitas])

  const hapusLog = () => {
    if (!window.confirm('Hapus seluruh jejak audit? Tindakan ini tidak bisa dibatalkan.')) return
    clearAuditLog()
    setLog([])
  }

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <h1 className="font-disp text-lg md:text-xl font-extrabold">Jejak Audit</h1>
      <p className="text-muted-foreground text-[13px] mt-1 mb-6">
        Riwayat perubahan data toko. Log disimpan lokal di browser ini (bukan server),
        jadi hanya mencatat aktivitas di perangkat ini dan bisa terhapus bila data browser dibersihkan.
      </p>

      <Card title="Filter">
        <div className="flex flex-wrap gap-2.5 items-end">
          <Input label="Dari tanggal" type="date" value={dari} onChange={e => setDari(e.target.value)} />
          <Input label="Sampai tanggal" type="date" value={sampai} onChange={e => setSampai(e.target.value)} />
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-medium">Pengguna</span>
            <Select value={(pengguna) || '__all__'} onValueChange={v => setPengguna((v === '__all__' ? '' : v))}>
              <SelectTrigger className="h-9 text-[13px]"><SelectValue placeholder="Semua pengguna" /></SelectTrigger>
              <SelectContent>
              <SelectItem value="__all__">Semua pengguna</SelectItem>
                {users.map(u => <SelectItem key={u} value={u}>{u}</SelectItem>)}
              </SelectContent>
            </Select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-medium">Aksi</span>
            <Select value={(aksi) || '__all__'} onValueChange={v => setAksi((v === '__all__' ? '' : v))}>
              <SelectTrigger className="h-9 text-[13px]"><SelectValue placeholder="Semua aksi" /></SelectTrigger>
              <SelectContent>
              <SelectItem value="__all__">Semua aksi</SelectItem>
                {actions.map(a => <SelectItem key={a} value={a}>{a}</SelectItem>)}
              </SelectContent>
            </Select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-medium">Entitas</span>
            <Select value={(entitas) || '__all__'} onValueChange={v => setEntitas((v === '__all__' ? '' : v))}>
              <SelectTrigger className="h-9 text-[13px]"><SelectValue placeholder="Semua entitas" /></SelectTrigger>
              <SelectContent>
              <SelectItem value="__all__">Semua entitas</SelectItem>
                {entities.map(en => <SelectItem key={en} value={en}>{en}</SelectItem>)}
              </SelectContent>
            </Select>
          </label>
          <Button size="sm" variant="outline" onClick={() => { setDari(''); setSampai(''); setPengguna(''); setAksi(''); setEntitas('') }}>Reset filter</Button>
          <Button size="sm" variant="destructive" onClick={hapusLog}>Hapus log</Button>
        </div>
      </Card>

      <div className="mt-4 space-y-2">
        {filtered.length === 0 && (
          <div className="bg-white border border-line rounded-2xl p-6 text-center text-muted-foreground text-[13px]">
            Belum ada jejak audit yang cocok dengan filter. Setiap perubahan data yang disimpan akan tercatat di sini.
          </div>
        )}
        {filtered.map(e => {
          const changes = summarizeChanges(e.before, e.after)
          const hasAfter = e.after && typeof e.after === 'object' && Object.keys(e.after).length > 0
          return (
          <div key={e.id} className="bg-white border border-line rounded-2xl p-4 flex flex-wrap gap-3 items-start">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap gap-2 items-center">
                <Badge>{e.action}</Badge>
                <b className="text-[13.5px]">{e.entity}</b>
                {e.entityId && <span className="text-muted-foreground text-[12px] font-mono">{e.entityId}</span>}
              </div>
              <div className="text-[13px] mt-1">{e.detail || '—'}</div>
              {changes.length > 0 && (
                <div className="mt-2 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-[12px] leading-relaxed">
                  <p className="font-semibold text-slate-500 text-[11px] uppercase tracking-wide mb-1">Sebelum → Sesudah</p>
                  {changes.map((c, i) => <div key={i} className="font-mono text-slate-700 break-words">{c}</div>)}
                </div>
              )}
              {changes.length === 0 && hasAfter && (
                <div className="mt-2 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-[12px] leading-relaxed">
                  <p className="font-semibold text-slate-500 text-[11px] uppercase tracking-wide mb-1">Nilai baru</p>
                  {Object.entries(e.after).slice(0, 10).map(([k, v]) => (
                    <div key={k} className="font-mono text-slate-700 break-words">{k}: {Array.isArray(v) ? v.join('; ') : String(v)}</div>
                  ))}
                </div>
              )}
              <div className="text-muted-foreground text-[12px] mt-1">
                {fmtWaktu(e.at)} · {e.user} ({e.role})
              </div>
            </div>
          </div>
          )
        })}
      </div>
      <p className="text-muted-foreground text-[12px] mt-4">
        Menampilkan {filtered.length} dari {log.length} entri (terbaru dulu, maksimal 500 entri tersimpan).
      </p>
    </div>
  )
}
