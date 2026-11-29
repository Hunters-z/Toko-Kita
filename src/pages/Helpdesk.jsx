import { useState } from 'react'
import { Card } from './Dashboard.jsx'
import { Button } from '../components/ui/button.jsx'
import { Badge } from '../components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { EXTRA_MODULE_KEYS, loadList, addItem, updateItem, removeItem } from '../lib/extraModules.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import { Input as ShadInput } from '@/components/ui/input.jsx'

const KEY = EXTRA_MODULE_KEYS.helpdesk
const PRIORITAS = ['Rendah', 'Sedang', 'Tinggi']
const STATUS = ['Baru', 'Diproses', 'Selesai']

export default function Helpdesk() {
  const [tickets, setTickets] = useState(() => loadList(KEY))
  const [form, setForm] = useState({ reporter: '', title: '', priority: 'Sedang', description: '' })
  const [replyForm, setReplyForm] = useState({})

  const refresh = () => setTickets(loadList(KEY))

  const tambah = e => {
    e.preventDefault()
    if (!form.title.trim() || !form.reporter.trim()) return
    addItem(KEY, { ...form, title: form.title.trim(), reporter: form.reporter.trim(), status: 'Baru', date: new Date().toISOString().slice(0, 10), replies: [] }, 'tkt')
    setForm({ reporter: '', title: '', priority: 'Sedang', description: '' })
    refresh()
  }

  const ubahStatus = (id, status) => { updateItem(KEY, id, { status }); refresh() }

  const balas = (id, e) => {
    e.preventDefault()
    const r = replyForm[id] || {}
    if (!r.text?.trim()) return
    const t = tickets.find(x => x.id === id)
    if (!t) return
    updateItem(KEY, id, {
      replies: [...(t.replies || []), { id: 'rpl' + Date.now(), at: new Date().toISOString(), by: r.by?.trim() || 'Admin', text: r.text.trim() }],
    })
    setReplyForm(f => ({ ...f, [id]: { by: '', text: '' } }))
    refresh()
  }

  const hapus = id => {
    if (!window.confirm('Hapus tiket ini beserta balasannya?')) return
    removeItem(KEY, id)
    refresh()
  }

  const terbuka = tickets.filter(t => t.status !== 'Selesai').length

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <h1 className="font-disp text-lg md:text-xl font-extrabold">Helpdesk</h1>
      <p className="text-muted-foreground text-[13px] mt-1 mb-6">Tiket bantuan pelanggan: laporan masalah, prioritas, status, dan balasan. Data tersimpan lokal di browser ini.</p>

      <div className="bg-white border border-line rounded-2xl p-4 mb-4">
        <div className="text-[11px] text-muted-foreground font-semibold">Tiket terbuka</div>
        <div className="text-[20px] font-extrabold mt-1">{terbuka} tiket</div>
        <div className="text-[11px] text-muted-foreground">{tickets.length} tiket total</div>
      </div>

      <Card title="Buat tiket baru">
        <form onSubmit={tambah} className="flex flex-wrap gap-2.5 items-end">
          <Input label="Pelapor" value={form.reporter} onChange={e => setForm({ ...form, reporter: e.target.value })} required />
          <Input label="Judul" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} required />
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-medium">Prioritas</span>
            <Select value={form.priority} onValueChange={v => setForm({ ...form, priority: v })}>
              <SelectTrigger className="h-9 text-[13px]"><SelectValue placeholder="Pilih" /></SelectTrigger>
              <SelectContent>
              {PRIORITAS.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
              </SelectContent>
            </Select>
          </label>
          <Input label="Deskripsi" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
          <Button size="sm" type="submit">Buat tiket</Button>
        </form>
      </Card>

      <div className="space-y-3.5 mt-4">
        {tickets.length === 0 && (
          <div className="bg-white border border-line rounded-2xl p-6 text-center text-muted-foreground text-[13px]">
            Belum ada tiket. Buat tiket pertama di atas.
          </div>
        )}
        {tickets.map(t => (
          <div key={t.id} className="bg-white border border-line rounded-2xl p-5">
            <div className="flex flex-wrap gap-2 items-center justify-between">
              <div>
                <b className="text-[14px]">{t.title}</b>
                <span className="text-muted-foreground text-[12.5px] block">Pelapor: {t.reporter} · {t.date}</span>
                {t.description && <span className="text-[12.5px] block mt-0.5">{t.description}</span>}
              </div>
              <div className="flex gap-2 items-center">
                <Badge>{t.priority}</Badge>
                <Select value={t.status} onValueChange={v => ubahStatus(t.id, v)}>
                  <SelectTrigger className="h-9 text-[13px]"><SelectValue placeholder="Pilih" /></SelectTrigger>
                  <SelectContent>
                  {STATUS.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Button size="sm" variant="destructive" onClick={() => hapus(t.id)}>Hapus</Button>
              </div>
            </div>
            <div className="mt-3 space-y-1.5">
              {(t.replies || []).length === 0 && <div className="text-muted-foreground text-[12.5px]">Belum ada balasan.</div>}
              {(t.replies || []).map(r => (
                <div key={r.id} className="text-[12.5px] bg-slate-50 rounded-xl px-3 py-2">
                  <b>{r.by}</b> <span className="text-muted-foreground">{new Date(r.at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                  <div>{r.text}</div>
                </div>
              ))}
            </div>
            <form onSubmit={e => balas(t.id, e)} className="flex gap-2 mt-3">
              <ShadInput className="h-9 text-[13px] w-32" placeholder="Nama penjawab" value={(replyForm[t.id] || {}).by || ''} onChange={e => setReplyForm(f => ({ ...f, [t.id]: { ...(f[t.id] || {}), by: e.target.value } }))} />
              <ShadInput className="h-9 text-[13px] flex-1" placeholder="Tulis balasan…" value={(replyForm[t.id] || {}).text || ''} onChange={e => setReplyForm(f => ({ ...f, [t.id]: { ...(f[t.id] || {}), text: e.target.value } }))} />
              <Button size="sm" type="submit">Balas</Button>
            </form>
          </div>
        ))}
      </div>
    </div>
  )
}
