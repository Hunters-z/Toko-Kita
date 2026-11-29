import { useState } from 'react'
import { rp } from '../lib/store.js'
import { Card } from './Dashboard.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { toast } from '../components/ui/use-toast.jsx'
import {
  LEAD_STAGES, getLeads, getActivities, getOpportunities, leadScore,
  createLead, moveLead, createOpportunity, convertLeadToCustomer,
  addActivity, toggleActivity, overdueActivities, todayISO,
} from '../lib/crm.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'

const SOURCES = ['Manual', 'Toko Online', 'WhatsApp', 'Referensi', 'Pameran']

export default function Leads() {
  const [leads, setLeads] = useState(getLeads())
  const [acts, setActs] = useState(getActivities())
  const [opps, setOpps] = useState(getOpportunities())
  const [form, setForm] = useState({ name: '', phone: '', source: 'Manual', budget: '', note: '' })
  const [actForm, setActForm] = useState({ leadId: '', type: 'Telepon', title: '', dueDate: todayISO() })
  const [selected, setSelected] = useState(null)

  const refresh = () => { setLeads(getLeads()); setActs(getActivities()); setOpps(getOpportunities()) }

  const submit = e => {
    e.preventDefault()
    if (!form.name.trim()) { toast({ title: 'Nama lead wajib diisi', variant: 'destructive' }); return }
    createLead(form)
    setForm({ name: '', phone: '', source: 'Manual', budget: '', note: '' })
    refresh()
    toast({ title: 'Lead baru ditambahkan' })
  }

  const submitAct = e => {
    e.preventDefault()
    if (!actForm.leadId || !actForm.title.trim()) { toast({ title: 'Pilih lead dan isi kegiatan', variant: 'destructive' }); return }
    addActivity(actForm)
    setActForm({ leadId: '', type: 'Telepon', title: '', dueDate: todayISO() })
    refresh()
    toast({ title: 'Aktivitas dijadwalkan' })
  }

  const toOpp = lead => {
    createOpportunity(lead.id)
    moveLead(lead.id, 'Negosiasi')
    refresh()
    toast({ title: `Opportunity dibuat dari ${lead.name}` })
  }

  const convert = lead => {
    const c = convertLeadToCustomer(lead.id)
    refresh()
    toast({ title: `${lead.name} jadi pelanggan`, description: c ? `ID pelanggan ${c.id}` : '' })
  }

  const overdue = overdueActivities()
  const sel = selected ? leads.find(l => l.id === selected) : null
  const selActs = sel ? acts.filter(a => a.leadId === sel.id) : []

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <h1 className="font-disp text-lg md:text-xl font-extrabold mb-1">Leads & Pipeline</h1>
      <p className="text-muted-foreground text-[13px] mb-6">Pipeline lead dan opportunity ala kanban, dengan skor dan aktivitas terjadwal.</p>

      {overdue.length > 0 && (
        <div className="mb-4 bg-coral-soft border border-coral/30 rounded-2xl p-4 text-[13px]">
          <b>{overdue.length} aktivitas terlambat</b>. Segera tindak lanjuti:{' '}
          {overdue.slice(0, 3).map(a => a.title).join(', ')}
          {overdue.length > 3 && ` +${overdue.length - 3} lagi`}
        </div>
      )}

      <Card title="Tambah lead baru">
        <form onSubmit={submit} className="flex flex-wrap gap-2.5 items-end">
          <Input label="Nama / Perusahaan" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
          <Input label="No. HP" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
          <label className="flex flex-col gap-1 text-[13px]">Sumber
            <Select value={form.source} onValueChange={v => setForm({ ...form, source: v })}>
              <SelectTrigger className="h-9 w-36 rounded-xl border border-line bg-white px-2 text-[13px]"><SelectValue placeholder="Pilih" /></SelectTrigger>
              <SelectContent>
              {SOURCES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
          </label>
          <Input label="Perkiraan budget (Rp)" type="number" value={form.budget} onChange={e => setForm({ ...form, budget: e.target.value })} />
          <Input label="Catatan" value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} />
          <Button size="sm" type="submit">Simpan Lead</Button>
        </form>
      </Card>

      <div className="grid md:grid-cols-5 gap-3 mt-4">
        {LEAD_STAGES.map(stage => (
          <div key={stage} className="bg-white border border-line rounded-2xl p-3">
            <div className="flex items-center justify-between mb-2">
              <b className="text-[13px]">{stage}</b>
              <span className="pill bg-ocean-soft text-ocean-ink">{leads.filter(l => l.stage === stage).length}</span>
            </div>
            <div className="space-y-2">
              {leads.filter(l => l.stage === stage).map(l => (
                <div key={l.id} className="border border-line rounded-xl p-2.5 text-[12.5px] cursor-pointer hover:border-ocean" onClick={() => setSelected(l.id)}>
                  <div className="flex justify-between gap-2">
                    <b>{l.name}</b>
                    <span className="pill bg-gold-soft text-gold font-bold shrink-0">Skor {leadScore(l)}</span>
                  </div>
                  <div className="text-muted-foreground">{l.phone || '—'} · {l.source}</div>
                  {l.budget > 0 && <div className="text-muted-foreground">{rp(l.budget)}</div>}
                  <div className="flex flex-wrap gap-1 mt-2">
                    {stage !== 'Menang' && stage !== 'Kalah' && (
                      <Button variant="secondary" size="sm" className="h-7 rounded-full px-3 text-xs bg-ocean-soft text-ocean-ink hover:opacity-80" onClick={e => { e.stopPropagation(); moveLead(l.id, LEAD_STAGES[LEAD_STAGES.indexOf(stage) + 1]); refresh() }}>
                        {LEAD_STAGES[LEAD_STAGES.indexOf(stage) + 1] === 'Menang' ? 'Menang' : 'Lanjut →'}
                      </Button>
                    )}
                    {stage === 'Negosiasi' && (
                      <Button variant="secondary" size="sm" className="h-7 rounded-full px-3 text-xs bg-mint-soft text-emerald-700 hover:opacity-80" onClick={e => { e.stopPropagation(); toOpp(l) }}>Jadi Opportunity</Button>
                    )}
                    {stage === 'Menang' && (
                      <Button variant="secondary" size="sm" className="h-7 rounded-full px-3 text-xs bg-mint-soft text-emerald-700 hover:opacity-80" onClick={e => { e.stopPropagation(); convert(l) }}>Jadi Pelanggan</Button>
                    )}
                    {stage !== 'Kalah' && stage !== 'Menang' && (
                      <Button variant="secondary" size="sm" className="h-7 rounded-full px-3 text-xs bg-coral-soft text-coral hover:opacity-80" onClick={e => { e.stopPropagation(); moveLead(l.id, 'Kalah'); refresh() }}>Kalah</Button>
                    )}
                  </div>
                </div>
              ))}
              {leads.filter(l => l.stage === stage).length === 0 && <p className="text-muted-foreground text-[12px]">Belum ada lead.</p>}
            </div>
          </div>
        ))}
      </div>

      {opps.length > 0 && (
        <Card title="Opportunity aktif">
          <div className="space-y-2 text-[13px]">
            {opps.map(o => (
              <div key={o.id} className="flex items-center gap-3 py-1.5 border-b border-[#EEF1EB] last:border-0">
                <b>{o.name}</b><span className="text-muted-foreground">{o.stage}</span>
                <b className="ml-auto">{rp(o.value)}</b>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="mt-4">
        <Card title="Jadwalkan aktivitas (telepon / meeting / catatan)">
          <form onSubmit={submitAct} className="flex flex-wrap gap-2.5 items-end">
            <label className="flex flex-col gap-1 text-[13px]">Lead
              <Select value={(actForm.leadId) || '__all__'} onValueChange={v => setActForm({ ...actForm, leadId: (v === '__all__' ? '' : v) })}>
                <SelectTrigger className="h-9 w-44 rounded-xl border border-line bg-white px-2 text-[13px]"><SelectValue placeholder="— Pilih lead —" /></SelectTrigger>
                <SelectContent>
                <SelectItem value="__all__">— Pilih lead —</SelectItem>
                  {leads.filter(l => l.stage !== 'Kalah' && l.stage !== 'Menang').map(l => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
            <label className="flex flex-col gap-1 text-[13px]">Jenis
              <Select value={actForm.type} onValueChange={v => setActForm({ ...actForm, type: v })}>
                <SelectTrigger className="h-9 w-32 rounded-xl border border-line bg-white px-2 text-[13px]"><SelectValue placeholder="Pilih" /></SelectTrigger>
                <SelectContent>
                {['Telepon', 'Meeting', 'Catatan'].map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
            <Input label="Kegiatan" value={actForm.title} onChange={e => setActForm({ ...actForm, title: e.target.value })} required />
            <Input label="Tanggal" type="date" value={actForm.dueDate} onChange={e => setActForm({ ...actForm, dueDate: e.target.value })} />
            <Button size="sm" type="submit">Jadwalkan</Button>
          </form>
          {sel && (
            <div className="mt-4">
              <b className="text-[13px]">Aktivitas {sel.name}</b>
              {selActs.length === 0 && <p className="text-muted-foreground text-[12.5px] mt-1">Belum ada aktivitas.</p>}
              {selActs.map(a => (
                <div key={a.id} className="flex items-center gap-3 py-2 border-b border-[#EEF1EB] last:border-0 text-[13px]">
                  <input type="checkbox" checked={a.done} onChange={e => { toggleActivity(a.id, e.target.checked); refresh() }} />
                  <Badge variant={a.done ? 'default' : a.dueDate < todayISO() ? 'destructive' : 'outline'}>{a.type}</Badge>
                  <span className={a.done ? 'line-through text-muted-foreground' : ''}>{a.title}</span>
                  <span className="ml-auto text-muted-foreground text-[12px]">{a.dueDate}{a.dueDate < todayISO() && !a.done ? ' · terlambat' : ''}</span>
                </div>
              ))}
            </div>
          )}
          {!sel && acts.length > 0 && (
            <div className="mt-4 text-[13px]">
              <b>Semua aktivitas mendatang</b>
              {acts.filter(a => !a.done).slice(0, 5).map(a => (
                <div key={a.id} className="py-1.5 border-b border-[#EEF1EB] last:border-0">
                  {a.type} — {a.title} · {a.dueDate} · {(leads.find(l => l.id === a.leadId)?.name) || '—'}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
