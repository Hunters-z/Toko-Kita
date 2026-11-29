// Manajemen meja (mode Cafe/Restoran) — daftar sederhana di db.tables.
// Tiap meja punya QR self-order ke toko online: /belanja?meja=<id>.
// Tidak ada pustaka QR tambahan: URL + kode meja ditampilkan apa adanya
// (bisa disalin / dibuka), sesuai batasan tugas.
import { useState } from 'react'
import { loadDB, saveDB, uid } from '../lib/store.js'
import { getTables, tableOrderUrl } from '../lib/businessMode.js'
import { logAction } from '../lib/audit.js'
import { Card } from './Dashboard.jsx'
import { Icon } from '@/components/ui/icon.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Armchair, Plus, Trash2, Copy, ExternalLink, QrCode } from 'lucide-react'
import { toast } from '@/components/ui/use-toast.jsx'

export default function Tables() {
  const [db, setDb] = useState(loadDB())
  const [name, setName] = useState('')
  const [seats, setSeats] = useState('4')
  const tables = getTables(db)

  // Re-base ke DB segar (pola POS/Invoices): daftar meja dihitung dari
  // DB terbaru saat simpan, bukan dari state mount-time — perubahan modul
  // lain (atau meja dari tab lain) tidak tertimpa.
  const persist = updater => {
    const fresh = loadDB()
    const next = typeof updater === 'function' ? updater(getTables(fresh)) : updater
    const d = { ...fresh, tables: next }
    saveDB(d); setDb(d)
  }
  const add = e => {
    e.preventDefault()
    const nm = name.trim()
    if (!nm) return
    const t = { id: uid('meja-'), name: nm, seats: Math.max(1, Number(seats) || 4), active: true }
    persist(prev => [...prev, t])
    logAction({ action: 'buat', entity: 'meja', entityId: t.id, detail: `Meja "${t.name}" ditambah (${t.seats} kursi)`, before: null, after: { nama: t.name, kursi: t.seats } })
    setName(''); setSeats('4')
    toast({ title: `Meja "${nm}" ditambah` })
  }
  const rename = (t, nm) => {
    const v = nm.trim()
    if (!v || v === t.name) return
    persist(prev => prev.map(x => (x.id === t.id ? { ...x, name: v } : x)))
  }
  const remove = t => {
    if (!window.confirm(`Hapus ${t.name}? Pesanan yang sudah memakai meja ini tetap tersimpan (nama mejanya tercatat di pesanan).`)) return
    persist(prev => prev.filter(x => x.id !== t.id))
    logAction({ action: 'hapus', entity: 'meja', entityId: t.id, detail: `Meja "${t.name}" dihapus`, before: { nama: t.name }, after: null })
  }
  const copyUrl = async url => {
    try { await navigator.clipboard.writeText(url); toast({ title: 'Tautan meja disalin' }) }
    catch { toast({ title: 'Gagal menyalin', description: url, variant: 'destructive' }) }
  }

  return (
    <div className="p-4 md:p-7 max-w-4xl mx-auto">
      <div className="flex items-center gap-2.5 mb-1">
        <Icon as={Armchair} size="lg" className="text-hero" />
        <h1 className="font-disp text-lg md:text-xl font-extrabold">Meja</h1>
      </div>
      <p className="text-muted-foreground text-[13px] mb-5">
        Daftar meja cafe/restoran. Pelanggan scan QR meja (atau buka tautannya) untuk pesan sendiri dari toko online — pesanannya masuk sebagai pesanan online dengan nama meja.
      </p>
      <Card title="Daftar meja">
        <div className="space-y-2">
          {tables.map(t => {
            const url = tableOrderUrl(t.id)
            return (
              <div key={t.id} className="card2 p-3 rounded-xl flex flex-wrap items-center gap-3">
                <span className="w-9 h-9 rounded-lg bg-card2 grid place-items-center text-hero"><Icon as={QrCode} size="md" /></span>
                <div className="min-w-[140px] flex-1">
                  <Input value={t.name} onChange={e => rename(t, e.target.value)} className="font-bold text-[13.5px] h-8 w-40" aria-label="Nama meja" />
                  <div className="text-[11.5px] text-muted-foreground mt-1">{t.seats} kursi · kode: <span className="font-mono">{t.id}</span></div>
                  <div className="text-[11.5px] text-muted-foreground break-all font-mono">{url}</div>
                </div>
                <div className="flex gap-1.5">
                  <Button variant="outline" size="sm" onClick={() => copyUrl(url)} className="gap-1"><Icon as={Copy} size="sm" /> Salin tautan</Button>
                  <Button variant="outline" size="sm" onClick={() => window.open(url, '_blank', 'noopener')} className="gap-1"><Icon as={ExternalLink} size="sm" /> Buka</Button>
                  <Button variant="outline" size="sm" onClick={() => remove(t)} className="gap-1 text-coral"><Icon as={Trash2} size="sm" /></Button>
                </div>
              </div>
            )
          })}
          {tables.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada meja. Tambah di bawah.</p>}
        </div>
      </Card>
      <form onSubmit={add} className="mt-4 bg-white border border-line rounded-2xl p-5 flex flex-wrap gap-2.5 items-end">
        <label className="flex flex-col gap-1">
          <span className="text-[12px] font-semibold">Nama meja</span>
          <Input value={name} onChange={e => setName(e.target.value)} placeholder="cth. Meja 11" className="w-44 h-9 text-[13px]" required />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[12px] font-semibold">Kursi</span>
          <Input type="number" min="1" value={seats} onChange={e => setSeats(e.target.value)} className="w-24 h-9 text-[13px]" />
        </label>
        <Button size="sm" type="submit" className="gap-1.5"><Icon as={Plus} size="sm" strokeWidth={1.5} /> Tambah meja</Button>
      </form>
    </div>
  )
}
