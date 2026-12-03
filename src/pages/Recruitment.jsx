// Rekrutmen — lowongan + pipeline pelamar (Lamar → Seleksi Berkas → Wawancara
// → Tawaran → Diterima/Ditolak). Pelamar yang Diterima bisa diubah jadi pegawai:
// record employees baru dibuat di database utama.
// Data: localStorage tk_recruitment {jobs, applicants} (src/lib/hr.js).
import { useState } from 'react'
import { loadDB, saveDB, rp } from '../lib/store.js'
import { loadRecruitment, saveRecruitment, PIPELINE_STAGES, todayStr, fmtDate, newId } from '../lib/hr.js'
import { isRevokedSeedPin, migrateLegacyPins } from '../lib/session.js'
import { Card } from './Dashboard.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { UserSearch, UserPlus, Phone } from 'lucide-react'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import { Label } from '@/components/ui/label.jsx'
import { Textarea } from '@/components/ui/textarea.jsx'

const EMPTY_JOB = { title: '', department: '', salaryOffer: '' }
const EMPTY_APP = { jobId: '', name: '', phone: '', notes: '' }

export default function Recruitment() {
  const [db, setDb] = useState(loadDB())
  const [data, setData] = useState(loadRecruitment)
  const [jobForm, setJobForm] = useState(EMPTY_JOB)
  const [appForm, setAppForm] = useState(EMPTY_APP)
  const [msg, setMsg] = useState('')

  const persist = next => { saveRecruitment(next); setData(next) }
  const flash = t => { setMsg(t); setTimeout(() => setMsg(''), 6000) }
  const openJobs = data.jobs.filter(j => j.status === 'Buka')
  const jobOf = id => data.jobs.find(j => j.id === id)

  const addJob = e => {
    e.preventDefault()
    if (!jobForm.title.trim()) { flash('Judul lowongan wajib diisi.'); return }
    const job = {
      id: newId('job_'), title: jobForm.title.trim(), department: jobForm.department.trim(),
      salaryOffer: Number(jobForm.salaryOffer || 0), status: 'Buka', createdAt: new Date().toISOString(),
    }
    persist({ ...data, jobs: [job, ...data.jobs] })
    setJobForm(EMPTY_JOB)
    flash(`Lowongan "${job.title}" dibuka.`)
  }
  const toggleJob = job => {
    persist({ ...data, jobs: data.jobs.map(j => j.id === job.id ? { ...j, status: j.status === 'Buka' ? 'Tutup' : 'Buka' } : j) })
  }

  const addApplicant = e => {
    e.preventDefault()
    if (!appForm.jobId) { flash('Pilih lowongan dulu.'); return }
    if (!appForm.name.trim()) { flash('Nama pelamar wajib diisi.'); return }
    const app = {
      id: newId('apl_'), jobId: appForm.jobId, name: appForm.name.trim(),
      phone: appForm.phone.trim(), notes: appForm.notes.trim(),
      stage: 'Lamar', employeeId: null, createdAt: new Date().toISOString(),
    }
    persist({ ...data, applicants: [app, ...data.applicants] })
    setAppForm(EMPTY_APP)
    flash(`${app.name} masuk pipeline tahap Lamar.`)
  }

  const setStage = (app, stage) => {
    persist({ ...data, applicants: data.applicants.map(a => a.id === app.id ? { ...a, stage } : a) })
  }

  const hire = async app => {
    const job = jobOf(app.jobId)
    if (!job) { flash('Lowongan pelamar ini sudah tidak ada.'); return }
    // Re-base ke DB segar (pola POS/Invoices): cek username + simpan
    // pegawai di atas DB terbaru, bukan state mount-time.
    const fresh = loadDB()
    const base = String(app.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '') || 'pegawai')
    let username = base, n = 2
    while (fresh.employees.some(e => e.username && e.username.toLowerCase() === username)) username = `${base}${n++}`
    let pin = String(Math.floor(1000 + Math.random() * 9000))
    while (isRevokedSeedPin(pin)) pin = String(Math.floor(1000 + Math.random() * 9000))
    const emp = {
      id: 'e' + Date.now(), name: app.name, role: job.title, department: job.department,
      hireDate: todayStr(), contractType: 'Kontrak', baseSalary: Number(job.salaryOffer || 0),
      allowance: 0, phone: app.phone, address: '', username, pin, faceDescriptor: null, active: true,
    }
    const nextDb = { ...fresh, employees: [...fresh.employees, emp] }
    saveDB(nextDb); setDb(nextDb)
    // PIN awal langsung di-hash (SHA-256) — tidak tersimpan plaintext.
    // Migrasi jalan di atas DB segar supaya saveDB di dalamnya tidak
    // menulis kembali snapshot lama.
    await migrateLegacyPins(loadDB())
    setDb(loadDB())
    persist({ ...data, applicants: data.applicants.map(a => a.id === app.id ? { ...a, stage: 'Diterima', employeeId: emp.id } : a) })
    flash(`${app.name} diterima sebagai ${job.title}. Akun login dibuat. Username "${username}", PIN "${pin}". Sampaikan PIN ini ke pegawai, lalu minta ia ganti di menu Pegawai.`)
  }

  return (
    <div className="p-4 md:p-7 max-w-6xl mx-auto">
      <div className="flex items-center gap-2.5 mb-5">
        <Icon as={UserSearch} size="lg" className="text-hero" />
        <h1 className="font-disp text-lg md:text-xl font-extrabold">Rekrutmen</h1>
      </div>
      {msg && <div className="card p-3.5 mb-4 text-[13px] font-semibold">{msg}</div>}

      <Card title="Buat lowongan">
        <form onSubmit={addJob} className="flex flex-wrap gap-2.5 items-end">
          <Input label="Judul lowongan" value={jobForm.title} onChange={e => setJobForm({ ...jobForm, title: e.target.value })} placeholder="cth. Kasir" required />
          <Input label="Departemen" value={jobForm.department} onChange={e => setJobForm({ ...jobForm, department: e.target.value })} placeholder="cth. Operasional" />
          <Input label="Tawaran gaji (Rp/bulan)" type="number" value={jobForm.salaryOffer} onChange={e => setJobForm({ ...jobForm, salaryOffer: e.target.value })} />
          <Button size="sm" type="submit">Buka lowongan</Button>
        </form>
      </Card>

      <div className="card p-5 mt-4">
        <h3 className="font-disp font-bold text-[14.5px] mb-3">Lowongan</h3>
        {data.jobs.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada lowongan. Buat lowongan pertama di atas.</p>}
        {data.jobs.map(j => {
          const count = data.applicants.filter(a => a.jobId === j.id).length
          return (
            <div key={j.id} className="flex flex-wrap items-center gap-3 py-2.5 border-b border-line last:border-0">
              <div>
                <b className="text-[14px]">{j.title}</b>
                <div className="text-[12px] text-muted-foreground">
                  {j.department || 'Tanpa departemen'}{j.salaryOffer > 0 ? ` · tawaran ${rp(j.salaryOffer)}/bulan` : ''} · {count} pelamar · dibuka {fmtDate(j.createdAt?.slice(0, 10))}
                </div>
              </div>
              <div className="ml-auto flex items-center gap-2">
                {j.status === 'Buka' ? <Badge variant="success">Buka</Badge> : <Badge variant="outline">Tutup</Badge>}
                <Button size="sm" variant="outline" className="rounded-full text-[11px] h-7" onClick={() => toggleJob(j)}>
                  {j.status === 'Buka' ? 'Tutup lowongan' : 'Buka lagi'}
                </Button>
              </div>
            </div>
          )
        })}
      </div>

      <Card title="Tambah pelamar">
        <form onSubmit={addApplicant} className="flex flex-wrap gap-2.5 items-end">
          <div className="space-y-1.5">
            <Label>Lowongan</Label>
            <Select value={appForm.jobId} onValueChange={v => setAppForm({ ...appForm, jobId: v })}>
              <SelectTrigger className="w-44"><SelectValue placeholder="Pilih lowongan" /></SelectTrigger>
              <SelectContent>{openJobs.map(j => <SelectItem key={j.id} value={j.id}>{j.title}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <Input label="Nama pelamar" value={appForm.name} onChange={e => setAppForm({ ...appForm, name: e.target.value })} required />
          <Input label="Nomor HP" value={appForm.phone} onChange={e => setAppForm({ ...appForm, phone: e.target.value })} placeholder="cth. 0812-3456-7890" />
          <div className="space-y-1.5 w-full sm:w-auto">
            <Label>Catatan CV</Label>
            <Textarea className="w-72 min-h-9 h-9" value={appForm.notes} onChange={e => setAppForm({ ...appForm, notes: e.target.value })} placeholder="Pengalaman, pendidikan, dsb." />
          </div>
          <Button size="sm" type="submit">Tambah pelamar</Button>
        </form>
        {openJobs.length === 0 && <p className="text-[11.5px] text-muted-foreground mt-2">Tidak ada lowongan yang sedang dibuka. Buka lowongan dulu sebelum menambah pelamar.</p>}
      </Card>

      <div className="card p-5 mt-4">
        <h3 className="font-disp font-bold text-[14.5px] mb-3">Pipeline pelamar</h3>
        {data.applicants.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada pelamar.</p>}
        {data.applicants.map(a => {
          const job = jobOf(a.jobId)
          return (
            <div key={a.id} className="py-3 border-b border-line last:border-0">
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <b className="text-[14px]">{a.name}</b>
                  <div className="text-[12px] text-muted-foreground">
                    {job ? job.title : 'Lowongan dihapus'}{a.phone ? <> · <Icon as={Phone} size="sm" className="inline" /> {a.phone}</> : ''} · melamar {fmtDate(a.createdAt?.slice(0, 10))}
                  </div>
                  {a.notes && <div className="text-[12px] text-muted-foreground italic mt-0.5">"{a.notes}"</div>}
                </div>
                <div className="ml-auto flex items-center gap-2 flex-wrap">
                  <div className="space-y-1.5">
                    <Label className="text-[10.5px]">Tahap</Label>
                    <Select value={a.stage} onValueChange={v => setStage(a, v)}>
                      <SelectTrigger className="w-40 h-8 text-[12px]"><SelectValue /></SelectTrigger>
                      <SelectContent>{PIPELINE_STAGES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  {a.stage === 'Diterima' && !a.employeeId && (
                    <Button size="sm" className="gap-1.5 mt-4" onClick={() => hire(a)}>
                      <Icon as={UserPlus} size="sm" /> Jadikan pegawai
                    </Button>
                  )}
                  {a.employeeId && <Badge variant="success">Sudah jadi pegawai</Badge>}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
