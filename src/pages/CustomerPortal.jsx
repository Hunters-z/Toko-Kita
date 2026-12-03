// Portal pelanggan (halaman publik, di luar layout admin).
// Login lokal: nomor HP + PIN.
// KEAMANAN (2026-11-28): PIN portal SAAT INI adalah 4 digit terakhir nomor
// HP pelanggan — itu BUKAN autentikasi yang kuat (siapa pun yang tahu nomor
// HP pelanggan tahu PIN-nya). Karena itu halaman ini TIDAK BOLEH dipindah
// ke rute publik sebelum ada kredensial pelanggan yang sesungguhnya
// (mis. PIN acak per pelanggan yang diatur admin). Untuk sekarang halaman
// ini tetap berada di balik rute admin (App.jsx) dan skema PIN-nya TIDAK
// lagi diumumkan ke pengguna (label + pesan galat dibuat generik).
// TK1-A3-F1 (2026-12-03): pesan galat dibuat SATU untuk nomor tak dikenal
// maupun PIN salah supaya halaman ini bukan oracle enumerasi nomor
// pelanggan; percobaan dibatasi mesin pengunci yang sama dengan login
// (5 kali salah -> kunci 5 menit per nomor HP). Throttle ini hanya
// menghambat tebakan — skema kredensialnya sendiri tetap lemah sampai ada
// PIN pelanggan sungguhan.
// Setelah login pelanggan melihat quotation, SO, delivery, dan invoice-nya
// beserta status bayar — semua dibaca dari data nyata.
import { useState } from 'react'
import { loadDB, rp } from '../lib/store.js'
import { portalLoginLockedUntil, recordPortalLoginFailure, clearPortalLoginFailures } from '../lib/session.js'
import { Card } from './Dashboard.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { toast } from '../components/ui/use-toast.jsx'
import { getQuotations, getSalesOrders, getDeliveries } from '../lib/crm.js'

const digits = s => (s || '').replace(/\D/g, '')

export default function CustomerPortal() {
  const [db] = useState(loadDB())
  const [phone, setPhone] = useState('')
  const [pin, setPin] = useState('')
  const [customer, setCustomer] = useState(null)

  const login = e => {
    e.preventDefault()
    // Kunci dulu bila nomor ini sudah terlalu banyak salah — dicek SEBELUM
    // lookup supaya status kunci tidak membocorkan nomor terdaftar/tidak.
    const lockedUntil = portalLoginLockedUntil(phone)
    if (lockedUntil) { toast({ title: 'Terlalu banyak percobaan. Coba lagi dalam 5 menit.', variant: 'destructive' }); return }
    const c = db.customers.find(x => digits(x.phone) === digits(phone))
    // PIN = 4 digit terakhir nomor HP (skema lokal sementara — lihat
    // catatan keamanan di atas; JANGAN umumkan skema ini ke pengguna).
    // Satu pesan galat untuk nomor tak dikenal MAUPUN PIN salah: membedakan
    // keduanya memberi oracle enumerasi nomor pelanggan (TK1-A3-F1).
    const expected = c ? digits(c.phone).slice(-4) : null
    if (!c || pin !== expected) {
      recordPortalLoginFailure(phone)
      toast({ title: 'Nomor HP atau PIN salah', description: 'Periksa kembali nomor HP dan PIN Anda.', variant: 'destructive' })
      return
    }
    clearPortalLoginFailures(phone)
    setCustomer(c)
    toast({ title: `Selamat datang, ${c.name}` })
  }

  if (!customer) {
    return (
      <div className="p-6 max-w-md mx-auto">
        <h1 className="font-disp text-lg md:text-xl font-extrabold mb-1">Portal Pelanggan</h1>
        <p className="text-muted-foreground text-[13px] mb-6">Masuk dengan nomor HP yang terdaftar di toko untuk melihat penawaran, pesanan, pengiriman, dan tagihan Anda.</p>
        <Card title="Masuk portal">
          <form onSubmit={login} className="flex flex-col gap-2.5">
            <Input label="Nomor HP" value={phone} onChange={e => setPhone(e.target.value)} placeholder="08xx-xxxx-xxxx" required />
            <Input label="PIN" type="password" inputMode="numeric" maxLength={4} value={pin} onChange={e => setPin(e.target.value)} required />
            <Button size="sm" type="submit">Masuk</Button>
          </form>
        </Card>
      </div>
    )
  }

  const quotes = getQuotations().filter(q => q.customerId === customer.id || q.customerName === customer.name)
  const orders = getSalesOrders().filter(o => o.customerId === customer.id || o.customerName === customer.name)
  const deliveries = getDeliveries().filter(d => d.customerId === customer.id || d.customerName === customer.name)
  const invoices = (db.invoices || []).filter(i => i.customerId === customer.id || i.customer === customer.name)

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <div>
          <h1 className="font-disp text-lg md:text-xl font-extrabold">Halo, {customer.name}</h1>
          <p className="text-muted-foreground text-[13px]">{customer.phone} · Portal pelanggan {db.settings?.shopName || 'Toko Kita'}</p>
        </div>
        <Button size="sm" variant="outline" className="ml-auto" onClick={() => { setCustomer(null); setPin('') }}>Keluar</Button>
      </div>

      <div className="space-y-4">
        <Card title={`Quotation (${quotes.length})`}>
          {quotes.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada quotation.</p>}
          {quotes.map(q => (
            <div key={q.id} className="flex items-center gap-3 py-2 border-b border-[#EEF1EB] last:border-0 text-[13px]">
              <b className="font-disp">{q.number}</b>
              <Badge variant="outline">{q.status}</Badge>
              <span className="text-muted-foreground">berlaku s.d. {q.validUntil}</span>
              <b className="ml-auto">{rp(q.total)}</b>
            </div>
          ))}
        </Card>

        <Card title={`Pesanan Saya (${orders.length})`}>
          {orders.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada pesanan.</p>}
          {orders.map(o => (
            <div key={o.id} className="py-2 border-b border-[#EEF1EB] last:border-0 text-[13px]">
              <div className="flex items-center gap-3">
                <b className="font-disp">{o.number}</b>
                <Badge variant="outline">{o.status}</Badge>
                <span className="text-muted-foreground">{o.date} · Kirim: {o.deliveryStatus}</span>
                <b className="ml-auto">{rp(o.total)}</b>
              </div>
              <div className="text-muted-foreground text-[12px] mt-0.5">{o.lines.map(l => `${l.name} ×${l.qty}`).join(', ')}</div>
            </div>
          ))}
        </Card>

        <Card title={`Pengiriman (${deliveries.length})`}>
          {deliveries.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada pengiriman.</p>}
          {deliveries.map(d => (
            <div key={d.id} className="flex items-center gap-3 py-2 border-b border-[#EEF1EB] last:border-0 text-[13px]">
              <b className="font-disp">{d.number}</b>
              <Badge variant={d.status === 'Selesai' ? 'default' : 'outline'}>{d.status}</Badge>
              <span className="text-muted-foreground">SO {d.salesOrderNumber} · {d.date}</span>
              <span className="ml-auto text-muted-foreground text-[12px]">{d.lines.map(l => `${l.name} ×${l.qty}`).join(', ')}</span>
            </div>
          ))}
        </Card>

        <Card title={`Tagihan (${invoices.length})`}>
          {invoices.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada tagihan.</p>}
          {invoices.map(i => {
            const remaining = Math.max(0, Number(i.total || 0) - Number(i.paidAmount || 0))
            return (
              <div key={i.id} className="flex items-center gap-3 py-2 border-b border-[#EEF1EB] last:border-0 text-[13px]">
                <b className="font-disp">{i.number || i.id}</b>
                <Badge variant={i.status === 'Dibayar' ? 'default' : 'outline'}>{i.status}</Badge>
                <span className="text-muted-foreground">jatuh tempo {i.dueDate || '—'}</span>
                <span className="ml-auto text-right">
                  <b>{rp(i.total)}</b>
                  <span className="block text-muted-foreground text-[12px]">Sisa tagih {rp(remaining)}</span>
                </span>
              </div>
            )
          })}
        </Card>
      </div>
    </div>
  )
}
