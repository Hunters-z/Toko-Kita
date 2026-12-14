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
// PORTAL LENGKAP (2026-12-10): tiap baris bisa diklik untuk detail;
// poin loyalitas (saldo kanonik tk_loyalty + riwayat dari tx kasir);
// konfirmasi bayar pelanggan (status 'Menunggu verifikasi', TIDAK mengubah
// paidAmount/status invoice dan TIDAK mem-posting jurnal — verifikasi ada
// di halaman Invoice admin); ubah profil + alamat (field `address` baru
// di record pelanggan); unduh/cetak invoice lewat window.print() dengan
// tampilan siap-cetak (pola struk POS, tanpa library baru).
import { useState, useMemo } from 'react'
import { loadDB, saveDB, rp } from '../lib/store.js'
import { portalLoginLockedUntil, recordPortalLoginFailure, clearPortalLoginFailures } from '../lib/session.js'
import { Card } from './Dashboard.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { toast } from '../components/ui/use-toast.jsx'
import { getQuotations, getSalesOrders, getDeliveries } from '../lib/crm.js'
import { getLoyalty, LOYALTY_EARN_PER, LOYALTY_POINT_VALUE } from '../lib/pos.js'
import { invoicePaidAmount, invoiceRemaining, invoiceStatus, invoiceDueDate, todayStr } from '../lib/accounting.js'
import { logAction } from '../lib/audit.js'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog.jsx'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'

const digits = s => (s || '').replace(/\D/g, '')
const CONF_METHODS = ['Tunai', 'Transfer', 'Bank']

// Kepemilikan record (2026-12-10, audit toko-6 TK6-C1-F1 + toko-7 TK7-C7-F1):
// cocokkan HANYA lewat customerId — fallback nama DIHAPUS. Fallback nama
// membocorkan record lawas tanpa customerId ke pelanggan lain yang namanya
// sama (B melihat invoice A + bisa mengajukan konfirmasi bayar atasnya).
// Record lawas yang namanya unik di-stamp id-nya saat load (backfillCustomerIds
// di store.js); yang namanya ambigu (2+ pelanggan nama sama) TIDAK bisa
// di-backfill dan dengan sengaja HILANG dari portal pemiliknya (fail closed)
// — record itu tetap terlihat di /admin.
const ownsRecord = (rec, customer, idKey) => {
  if (!rec || !customer) return false
  return !!rec[idKey] && rec[idKey] === customer.id
}
const CONF_STATUS_LABEL = { 'Menunggu verifikasi': 'Menunggu verifikasi', 'Diterima': 'Diterima', 'Ditolak': 'Ditolak' }

// Satu baris daftar yang bisa diklik — membuka dialog detail.
function Row({ onClick, children }) {
  return (
    <div
      role="button" tabIndex={0} onClick={onClick}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick() } }}
      className="flex items-center gap-3 py-2 border-b border-[#E2E8F0] last:border-0 text-[13px] cursor-pointer rounded px-1 -mx-1 hover:bg-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-ring"
    >
      {children}
    </div>
  )
}

function LinesTable({ lines }) {
  const list = Array.isArray(lines) ? lines : []
  if (!list.length) return <p className="text-muted-foreground text-[13px]">Tidak ada rincian item.</p>
  return (
    <div className="text-[13px] space-y-1">
      {list.map((l, idx) => (
        <div key={idx} className="flex items-center gap-2 py-1 border-b border-[#E2E8F0] last:border-0">
          <span className="flex-1">{l.name || 'Item'}{l.discount ? <span className="text-muted-foreground"> · diskon {rp(l.discount)}</span> : ''}</span>
          <span className="text-muted-foreground">{l.qty} × {rp(l.price)}</span>
          <b>{rp(l.qty * l.price - (l.discount || 0))}</b>
        </div>
      ))}
    </div>
  )
}

function Totals({ subtotal, tax, total }) {
  return (
    <div className="text-[13px] space-y-1 pt-2">
      {subtotal != null && <div className="flex justify-between text-muted-foreground"><span>Subtotal</span><span>{rp(subtotal)}</span></div>}
      {tax != null && tax !== 0 && <div className="flex justify-between text-muted-foreground"><span>Pajak</span><span>{rp(tax)}</span></div>}
      <div className="flex justify-between font-semibold text-[14px]"><span>Total</span><span>{rp(total)}</span></div>
    </div>
  )
}

export default function CustomerPortal() {
  const [db, setDb] = useState(loadDB())
  const [phone, setPhone] = useState('')
  const [pin, setPin] = useState('')
  const [customer, setCustomer] = useState(null)
  // Detail yang sedang dibuka: { kind: 'quote'|'order'|'delivery'|'invoice', item } | null
  const [sel, setSel] = useState(null)
  // Invoice yang sedang ditampilkan siap-cetak (tampilan penuh, window.print()).
  const [printInv, setPrintInv] = useState(null)
  // Form konfirmasi bayar (di dalam detail tagihan).
  const [conf, setConf] = useState({ amount: '', method: 'Transfer', date: todayStr(), note: '' })
  // Form ubah profil.
  const [profileOpen, setProfileOpen] = useState(false)
  const [profile, setProfile] = useState({ name: '', phone: '', address: '', note: '' })

  // FIX 2026-12-10 (Rules of Hooks, React error #310): SEMUA hook WAJIB
  // dipanggil tanpa syarat di setiap render, dalam urutan yang sama.
  // useMemo ini dulunya berada di bawah early return `if (!customer)` —
  // saat login mengubah customer null -> terisi, jumlah hook berubah dan
  // React crash (halaman putih). Guard null ada di DALAM callback.
  const myTxs = useMemo(
    () => {
      if (!customer) return []
      return (db.txs || [])
        .filter(t => ownsRecord(t, customer, 'customerId'))
        .filter(t => (t.loyaltyEarned || 0) > 0 || (t.loyaltyPointsUsed || 0) > 0)
        .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
    },
    [db, customer],
  )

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
    toast({ title: `Berhasil masuk sebagai ${c.name}` })
  }

  // Muat ulang DB segar dari localStorage (setelah simpan dari portal) dan
  // sinkronkan record pelanggan yang sedang login.
  const refreshDb = () => {
    const fresh = loadDB()
    setDb(fresh)
    if (customer) {
      const updated = fresh.customers.find(c => c.id === customer.id)
      if (updated) setCustomer(updated)
    }
    return fresh
  }

  const openDetail = (kind, item) => {
    setSel({ kind, item })
    if (kind === 'invoice') {
      setConf({ amount: String(invoiceRemaining(item)), method: 'Transfer', date: todayStr(), note: '' })
    }
  }

  if (!customer) {
    return (
      <div className="p-6 max-w-md mx-auto">
        <h1 className="font-disp text-lg md:text-xl font-semibold mb-1">Portal Pelanggan</h1>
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

  // ---- Tampilan siap-cetak invoice (early return: saat print, HANYA
  // invoice yang keluar — pola struk POS, .receipt-print + window.print()). ----
  if (printInv) {
    const inv = printInv
    const paid = invoicePaidAmount(inv)
    const remaining = invoiceRemaining(inv)
    return (
      <div className="p-4 md:p-7 max-w-lg mx-auto text-center">
        <div className="card p-8 receipt-print text-left">
          <h1 className="font-disp text-xl font-semibold mb-1 text-center">{db.settings?.shopName || 'Toko Kita'}</h1>
          <p className="text-muted-foreground text-[13px] text-center">INVOICE {inv.number || inv.id}</p>
          <p className="text-muted-foreground text-[12px] text-center mb-5">Tanggal {inv.date || inv.at?.slice(0, 10) || '—'} · Jatuh tempo {invoiceDueDate(inv)}</p>
          <div className="text-[13px] space-y-1.5 mb-5">
            <div className="flex justify-between"><span>Pelanggan</span><b>{inv.customer || customer.name}</b></div>
            {customer.address && <div className="flex justify-between text-muted-foreground"><span>Alamat</span><span className="text-right">{customer.address}</span></div>}
            <div className="flex justify-between text-muted-foreground"><span>Telepon</span><span>{customer.phone}</span></div>
            {inv.desc && <div className="flex justify-between text-muted-foreground"><span>Keterangan</span><span>{inv.desc}</span></div>}
          </div>
          <div className="card2 p-4 text-left text-[13px] space-y-1.5 mb-5">
            <LinesTable lines={inv.lines} />
            <Totals subtotal={inv.subtotal} tax={inv.tax} total={inv.total} />
            <div className="flex justify-between text-muted-foreground border-t border-line pt-2"><span>Sudah dibayar</span><span>{rp(paid)}</span></div>
            <div className="flex justify-between font-semibold text-[14px]"><span>Sisa tagih</span><span>{rp(remaining)}</span></div>
            <div className="flex justify-between text-muted-foreground"><span>Status</span><span>{invoiceStatus(inv)}</span></div>
            {Array.isArray(inv.payments) && inv.payments.length > 0 && (
              <div className="border-t border-line pt-2 text-muted-foreground text-[12px] space-y-0.5">
                <p className="font-semibold text-foreground text-[13px]">Riwayat pembayaran</p>
                {inv.payments.map((p, idx) => <p key={idx}>{p.date} · {p.method} · {rp(p.amount)}</p>)}
              </div>
            )}
            <p className="text-center text-muted-foreground text-[11px] pt-2">Terima kasih sudah berbelanja di {db.settings?.shopName || 'Toko Kita'}</p>
          </div>
        </div>
        <div className="flex gap-2 justify-center flex-wrap mt-4 no-print">
          <Button onClick={() => window.print()} className="px-6 h-12 text-[14px]">Cetak / Simpan PDF</Button>
          <Button variant="outline" onClick={() => setPrintInv(null)} className="px-6 h-12 text-[14px]">Kembali</Button>
        </div>
        <p className="text-muted-foreground text-[12px] mt-3 no-print">Di dialog cetak browser, pilih “Save as PDF” untuk mengunduh invoice sebagai file PDF.</p>
      </div>
    )
  }

  const quotes = getQuotations().filter(q => ownsRecord(q, customer, 'customerId'))
  const orders = getSalesOrders().filter(o => ownsRecord(o, customer, 'customerId'))
  const deliveries = getDeliveries().filter(d => ownsRecord(d, customer, 'customerId'))
  const invoices = (db.invoices || []).filter(i => ownsRecord(i, customer, 'customerId'))

  // ---- Poin loyalitas: saldo KANONIK tk_loyalty (pos.js). Riwayat
  // diturunkan dari transaksi kasir pelanggan (loyaltyEarned /
  // loyaltyPointsUsed per tx) — tidak ada tabel riwayat poin terpisah.
  // (myTxs dihitung useMemo di ATAS, sebelum early return — Rules of Hooks.)
  const loyalty = getLoyalty(customer.id)
  const points = loyalty?.points || 0

  const openProfile = () => {
    setProfile({ name: customer.name || '', phone: customer.phone || '', address: customer.address || '', note: customer.note || '' })
    setProfileOpen(true)
  }

  const saveProfile = e => {
    e.preventDefault()
    const name = profile.name.trim()
    const phoneDigits = digits(profile.phone)
    if (!name) { toast({ title: 'Nama tidak boleh kosong', variant: 'destructive' }); return }
    if (phoneDigits.length < 9) { toast({ title: 'Nomor HP tidak valid', description: 'Nomor HP hanya boleh berisi digit, minimal 9 digit.', variant: 'destructive' }); return }
    // Nomor HP sudah dipakai pelanggan lain (bukan diri sendiri)?
    const fresh = loadDB()
    const clash = fresh.customers.find(c => c.id !== customer.id && digits(c.phone) && digits(c.phone) === phoneDigits)
    if (clash) { toast({ title: 'Nomor HP sudah dipakai pelanggan lain', variant: 'destructive' }); return }
    const before = { name: customer.name, phone: customer.phone, address: customer.address || '', note: customer.note || '' }
    const after = { name, phone: profile.phone.trim(), address: profile.address.trim(), note: profile.note.trim() }
    const next = {
      ...fresh,
      customers: fresh.customers.map(c => (c.id === customer.id ? { ...c, ...after } : c)),
    }
    saveDB(next)
    setDb(next)
    setCustomer({ ...customer, ...after })
    logAction({
      action: 'ubah', entity: 'pelanggan', entityId: customer.id,
      detail: `Profil pelanggan "${name}" diubah dari Portal Pelanggan`,
      before, after,
    })
    setProfileOpen(false)
    if (phoneDigits !== digits(customer.phone)) {
      toast({ title: 'Profil disimpan', description: 'Nomor HP berubah — PIN login Anda ikut berubah mengikuti 4 digit terakhir nomor HP baru. Masuk lagi dengan nomor dan PIN baru.' })
    } else {
      toast({ title: 'Profil disimpan' })
    }
  }

  const phoneWillChange = digits(profile.phone) && digits(profile.phone) !== digits(customer.phone)

  // ---- Konfirmasi bayar: HANYA klaim pelanggan, disimpan di invoice.
  // paidAmount / status invoice TIDAK berubah dan TIDAK ada jurnal sampai
  // admin memverifikasi di halaman Invoice. ----
  const submitConfirmation = e => {
    e.preventDefault()
    if (!sel || sel.kind !== 'invoice') return
    const inv = sel.item
    const amount = Math.round(Number(conf.amount))
    const remaining = invoiceRemaining(inv)
    if (!amount || amount <= 0) { toast({ title: 'Jumlah bayar tidak valid', variant: 'destructive' }); return }
    if (amount > remaining) { toast({ title: 'Jumlah melebihi sisa tagih', description: `Sisa tagih invoice ini ${rp(remaining)}.`, variant: 'destructive' }); return }
    if (!CONF_METHODS.includes(conf.method)) { toast({ title: 'Metode bayar tidak valid', variant: 'destructive' }); return }
    const entry = {
      date: conf.date || todayStr(), amount, method: conf.method,
      note: (conf.note || '').trim(), status: 'Menunggu verifikasi', createdAt: new Date().toISOString(),
    }
    const fresh = loadDB()
    const target = fresh.invoices.find(i => i.id === inv.id)
    if (!target) { toast({ title: 'Invoice tidak ditemukan', variant: 'destructive' }); return }
    // Pertahanan berlapis (TK7-C7-F1): cek kepemilikan Ulang sebelum simpan —
    // pelanggan hanya boleh mengonfirmasi invoice miliknya sendiri. Tanpa
    // cek ini, pelanggan senama bisa mengajukan konfirmasi atas invoice
    // lawas milik orang lain (dulu lolos lewat fallback nama di ownsRecord).
    if (!ownsRecord(target, customer, 'customerId')) { toast({ title: 'Invoice ini bukan milik Anda', variant: 'destructive' }); return }
    const nextInvoices = fresh.invoices.map(i => (i.id === inv.id
      ? { ...i, paymentConfirmations: [...(Array.isArray(i.paymentConfirmations) ? i.paymentConfirmations : []), entry] }
      : i))
    saveDB({ ...fresh, invoices: nextInvoices })
    setDb({ ...fresh, invoices: nextInvoices })
    setSel({ kind: 'invoice', item: nextInvoices.find(i => i.id === inv.id) })
    logAction({
      action: 'konfirmasi-bayar', entity: 'invoice', entityId: inv.id,
      detail: `Konfirmasi bayar ${rp(amount)} (${conf.method}) untuk invoice ${inv.number || inv.id} (${inv.customer}) — menunggu verifikasi admin`,
      before: { konfirmasi: (inv.paymentConfirmations || []).length },
      after: { konfirmasi: (inv.paymentConfirmations || []).length + 1, jumlah: amount, metode: conf.method },
    })
    toast({ title: 'Konfirmasi bayar terkirim', description: 'Menunggu verifikasi admin. Tagihan baru berubah setelah admin menerima pembayaran.' })
  }

  const selInvoice = sel?.kind === 'invoice' ? sel.item : null
  const selRemaining = selInvoice ? invoiceRemaining(selInvoice) : 0
  const selPaid = selInvoice ? invoicePaidAmount(selInvoice) : 0
  const selConfirmations = selInvoice && Array.isArray(selInvoice.paymentConfirmations) ? selInvoice.paymentConfirmations : []

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex items-center gap-3 mb-6 flex-wrap">
        <div>
          <h1 className="font-disp text-lg md:text-xl font-semibold">Halo, {customer.name}</h1>
          <p className="text-muted-foreground text-[13px]">{customer.phone}{customer.address ? ` · ${customer.address}` : ''} · Portal pelanggan {db.settings?.shopName || 'Toko Kita'}</p>
        </div>
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" onClick={openProfile}>Ubah Profil</Button>
          <Button size="sm" variant="outline" onClick={() => { setCustomer(null); setPin(''); setSel(null) }}>Keluar</Button>
        </div>
      </div>

      <div className="space-y-4">
        <Card title="Poin Loyalitas">
          <div className="flex items-baseline gap-2 flex-wrap">
            <b className="font-disp text-2xl">{points} poin</b>
            <span className="text-muted-foreground text-[13px]">≈ {rp(points * LOYALTY_POINT_VALUE)} bila ditukar di kasir</span>
          </div>
          <p className="text-muted-foreground text-[12px] mt-1">1 poin didapat tiap belanja {rp(LOYALTY_EARN_PER)} · 1 poin = {rp(LOYALTY_POINT_VALUE)} saat ditukar. Poin dipakai/didapat di kasir toko.</p>
          {myTxs.length === 0
            ? <p className="text-muted-foreground text-[13px] mt-3">Belum ada riwayat poin dari transaksi kasir Anda.{points === 0 ? ' Saldo masih 0 — poin baru tercatat setelah Anda berbelanja di kasir.' : ''}</p>
            : (
              <div className="mt-3 text-[13px] space-y-1">
                <p className="font-semibold">Riwayat poin (dari transaksi kasir)</p>
                {myTxs.slice(0, 10).map(t => (
                  <div key={t.id} className="flex items-center gap-2 py-1 border-b border-[#E2E8F0] last:border-0">
                    <span className="text-muted-foreground">{String(t.date || '').slice(0, 10)} · {t.id}</span>
                    <span className="ml-auto">
                      {(t.loyaltyEarned || 0) > 0 && <b className="text-emerald-700">+{t.loyaltyEarned} poin</b>}
                      {(t.loyaltyEarned || 0) > 0 && (t.loyaltyPointsUsed || 0) > 0 && <span className="text-muted-foreground"> · </span>}
                      {(t.loyaltyPointsUsed || 0) > 0 && <b className="text-red-600">−{t.loyaltyPointsUsed} poin dipakai</b>}
                    </span>
                  </div>
                ))}
              </div>
            )}
        </Card>

        <Card title={`Quotation (${quotes.length})`}>
          {quotes.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada quotation. Ketuk salah satu baris untuk melihat rincian.</p>}
          {quotes.map(q => (
            <Row key={q.id} onClick={() => openDetail('quote', q)}>
              <b className="font-disp">{q.number}</b>
              <Badge variant="outline">{q.status}</Badge>
              <span className="text-muted-foreground">berlaku s.d. {q.validUntil}</span>
              <b className="ml-auto">{rp(q.total)}</b>
            </Row>
          ))}
        </Card>

        <Card title={`Pesanan Saya (${orders.length})`}>
          {orders.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada pesanan.</p>}
          {orders.map(o => (
            <Row key={o.id} onClick={() => openDetail('order', o)}>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-3">
                  <b className="font-disp">{o.number}</b>
                  <Badge variant="outline">{o.status}</Badge>
                  <span className="text-muted-foreground">{o.date} · Kirim: {o.deliveryStatus}</span>
                  <b className="ml-auto">{rp(o.total)}</b>
                </div>
                <div className="text-muted-foreground text-[12px] mt-0.5">{o.lines.map(l => `${l.name} ×${l.qty}`).join(', ')}</div>
              </div>
            </Row>
          ))}
        </Card>

        <Card title={`Pengiriman (${deliveries.length})`}>
          {deliveries.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada pengiriman.</p>}
          {deliveries.map(d => (
            <Row key={d.id} onClick={() => openDetail('delivery', d)}>
              <b className="font-disp">{d.number}</b>
              <Badge variant={d.status === 'Selesai' ? 'default' : 'outline'}>{d.status}</Badge>
              <span className="text-muted-foreground">SO {d.salesOrderNumber} · {d.date}</span>
              <span className="ml-auto text-muted-foreground text-[12px]">{d.lines.map(l => `${l.name} ×${l.qty}`).join(', ')}</span>
            </Row>
          ))}
        </Card>

        <Card title={`Tagihan (${invoices.length})`}>
          {invoices.length === 0 && <p className="text-muted-foreground text-[13px]">Belum ada tagihan.</p>}
          {invoices.map(i => {
            const remaining = invoiceRemaining(i)
            const pending = (i.paymentConfirmations || []).filter(c => c.status === 'Menunggu verifikasi').length
            return (
              <Row key={i.id} onClick={() => openDetail('invoice', i)}>
                <b className="font-disp">{i.number || i.id}</b>
                <Badge variant={invoiceStatus(i) === 'Dibayar' ? 'default' : 'outline'}>{invoiceStatus(i)}</Badge>
                <span className="text-muted-foreground">jatuh tempo {invoiceDueDate(i)}</span>
                {pending > 0 && <Badge variant="outline">{pending} konfirmasi menunggu</Badge>}
                <span className="ml-auto text-right">
                  <b>{rp(i.total)}</b>
                  <span className="block text-muted-foreground text-[12px]">Sisa tagih {rp(remaining)}</span>
                </span>
              </Row>
            )
          })}
        </Card>
      </div>

      {/* ---------- Dialog detail ---------- */}
      <Dialog open={!!sel} onOpenChange={open => { if (!open) setSel(null) }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          {sel?.kind === 'quote' && (
            <>
              <DialogHeader>
                <DialogTitle>Quotation {sel.item.number}</DialogTitle>
                <DialogDescription>{sel.item.date} · berlaku s.d. {sel.item.validUntil} · Status: {sel.item.status}{sel.item.salesOrderId ? ' · Sudah jadi Sales Order' : ''}</DialogDescription>
              </DialogHeader>
              <LinesTable lines={sel.item.lines} />
              <Totals subtotal={sel.item.subtotal} tax={sel.item.tax} total={sel.item.total} />
            </>
          )}
          {sel?.kind === 'order' && (
            <>
              <DialogHeader>
                <DialogTitle>Pesanan {sel.item.number}</DialogTitle>
                <DialogDescription>{sel.item.date} · Status: {sel.item.status} · Pengiriman: {sel.item.deliveryStatus}{sel.item.source ? ` · Sumber: ${sel.item.source}` : ''}{sel.item.dpAmount ? ` · DP ${rp(sel.item.dpAmount)}` : ''}</DialogDescription>
              </DialogHeader>
              <LinesTable lines={sel.item.lines} />
              <Totals subtotal={sel.item.subtotal} tax={sel.item.tax} total={sel.item.total} />
            </>
          )}
          {sel?.kind === 'delivery' && (
            <>
              <DialogHeader>
                <DialogTitle>Pengiriman {sel.item.number}</DialogTitle>
                <DialogDescription>SO {sel.item.salesOrderNumber} · {sel.item.date} · Status: {sel.item.status}{sel.item.note ? ` · ${sel.item.note}` : ''}</DialogDescription>
              </DialogHeader>
              <LinesTable lines={sel.item.lines} />
            </>
          )}
          {sel?.kind === 'invoice' && selInvoice && (
            <>
              <DialogHeader>
                <DialogTitle>Tagihan {selInvoice.number || selInvoice.id}</DialogTitle>
                <DialogDescription>{selInvoice.date || selInvoice.at?.slice(0, 10) || '—'} · Jatuh tempo {invoiceDueDate(selInvoice)} · Status: {invoiceStatus(selInvoice)}</DialogDescription>
              </DialogHeader>
              {selInvoice.desc && <p className="text-[13px] text-muted-foreground">{selInvoice.desc}</p>}
              <LinesTable lines={selInvoice.lines} />
              <Totals subtotal={selInvoice.subtotal} tax={selInvoice.tax} total={selInvoice.total} />
              <div className="text-[13px] space-y-1 pt-2 border-t border-line">
                <div className="flex justify-between text-muted-foreground"><span>Sudah dibayar</span><span>{rp(selPaid)}</span></div>
                <div className="flex justify-between font-semibold"><span>Sisa tagih</span><span className={selRemaining > 0 ? 'text-red-600' : 'text-emerald-600'}>{rp(selRemaining)}</span></div>
              </div>
              {Array.isArray(selInvoice.payments) && selInvoice.payments.length > 0 && (
                <div className="text-[12px] space-y-1">
                  <p className="font-semibold text-[13px]">Riwayat pembayaran (terverifikasi)</p>
                  {selInvoice.payments.map((p, idx) => (
                    <p key={idx} className="text-muted-foreground">{p.date} · {p.method} · {rp(p.amount)}{p.journalId ? ` · jurnal ${p.journalId}` : ''}</p>
                  ))}
                </div>
              )}
              {selConfirmations.length > 0 && (
                <div className="text-[12px] space-y-1">
                  <p className="font-semibold text-[13px]">Konfirmasi bayar saya</p>
                  {selConfirmations.map((c, idx) => (
                    <p key={idx} className="text-muted-foreground">{c.date} · {c.method} · {rp(c.amount)} · <b className={c.status === 'Diterima' ? 'text-emerald-700' : c.status === 'Ditolak' ? 'text-red-600' : 'text-amber-700'}>{CONF_STATUS_LABEL[c.status] || c.status}</b>{c.note ? ` · ${c.note}` : ''}{c.adminNote ? ` · Catatan admin: ${c.adminNote}` : ''}</p>
                  ))}
                </div>
              )}
              {selRemaining > 0 && (
                <form onSubmit={submitConfirmation} className="border-t border-line pt-3 space-y-2.5">
                  <p className="font-semibold text-[13px]">Konfirmasi pembayaran</p>
                  <p className="text-muted-foreground text-[12px]">Kirim bukti bahwa Anda sudah membayar. Tagihan baru berubah setelah admin memverifikasi — konfirmasi ini bukan bukti uang diterima.</p>
                  <div className="flex flex-wrap gap-2.5 items-end">
                    <Input label="Jumlah (Rp)" type="number" value={conf.amount} onChange={e => setConf({ ...conf, amount: e.target.value })} required />
                    <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">Metode
                      <Select value={conf.method} onValueChange={v => setConf({ ...conf, method: v })}>
                        <SelectTrigger className="border border-line rounded-[9px] px-3 py-2 text-[13px] font-normal text-foreground bg-white w-36 h-9"><SelectValue placeholder="Pilih" /></SelectTrigger>
                        <SelectContent>
                          {CONF_METHODS.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </label>
                    <Input label="Tanggal bayar" type="date" value={conf.date} onChange={e => setConf({ ...conf, date: e.target.value })} required />
                  </div>
                  <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">Catatan / referensi transfer
                    <textarea className="border border-line rounded-[9px] px-3 py-2 text-[13px] font-normal text-foreground bg-white w-full min-h-9" value={conf.note} onChange={e => setConf({ ...conf, note: e.target.value })} placeholder="Mis. bukti transfer BCA 123456" />
                  </label>
                  <Button size="sm" type="submit">Kirim konfirmasi bayar</Button>
                </form>
              )}
              {selRemaining <= 0 && <p className="text-[12px] text-emerald-700 font-semibold">Lunas. Tidak ada sisa tagihan.</p>}
              <div className="flex gap-2 pt-1">
                <Button size="sm" variant="outline" onClick={() => { setPrintInv(selInvoice); setSel(null) }}>Unduh / Cetak Invoice</Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ---------- Dialog ubah profil ---------- */}
      <Dialog open={profileOpen} onOpenChange={setProfileOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ubah Profil</DialogTitle>
            <DialogDescription>Nama, nomor HP, alamat, dan catatan Anda. Perubahan tersimpan di data pelanggan toko.</DialogDescription>
          </DialogHeader>
          <form onSubmit={saveProfile} className="flex flex-col gap-2.5">
            <Input label="Nama" value={profile.name} onChange={e => setProfile({ ...profile, name: e.target.value })} required />
            <Input label="Nomor HP" value={profile.phone} onChange={e => setProfile({ ...profile, phone: e.target.value })} placeholder="08xx-xxxx-xxxx" required />
            {phoneWillChange && (
              <p className="text-[12px] text-amber-700 bg-amber-50 border border-amber-200 rounded-[9px] px-3 py-2">
                Perhatian: nomor HP adalah kunci login portal. Bila nomor diubah, PIN login Anda ikut berubah mengikuti 4 digit terakhir nomor HP baru — Anda harus masuk lagi dengan nomor dan PIN baru.
              </p>
            )}
            <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">Alamat
              <textarea className="border border-line rounded-[9px] px-3 py-2 text-[13px] font-normal text-foreground bg-white w-full min-h-16" value={profile.address} onChange={e => setProfile({ ...profile, address: e.target.value })} placeholder="Jl. contoh No. 12, Kota" />
            </label>
            <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">Catatan
              <textarea className="border border-line rounded-[9px] px-3 py-2 text-[13px] font-normal text-foreground bg-white w-full min-h-9" value={profile.note} onChange={e => setProfile({ ...profile, note: e.target.value })} placeholder="Catatan untuk toko (opsional)" />
            </label>
            <div className="flex gap-2 pt-1">
              <Button size="sm" type="submit">Simpan profil</Button>
              <Button size="sm" variant="outline" type="button" onClick={() => setProfileOpen(false)}>Batal</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
