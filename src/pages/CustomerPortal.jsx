// Portal pelanggan PUBLIK di /pelanggan (2026-12-20). Pelanggan masuk
// dari etalase (tombol Akun Saya di header/footer/nav bawah) dengan
// nomor HP + PIN yang diatur admin di menu Pelanggan.
// Keamanan: login diverifikasi SERVER (api/cloud action portal-login),
// server hanya mengembalikan data milik pelanggan itu (dataPortal) —
// DB utuh tidak pernah turun ke perangkat pelanggan. Token peran
// 'pelanggan' tidak bisa tarik utuh/push. Skema lama PIN = 4 digit
// terakhir nomor HP TIDAK diterima di pintu publik cloud; hanya mode
// lokal (cloud belum terpasang, perangkat toko sendiri) yang memakai
// data lokal, dan di situ pun PIN admin didahulukan.
// Isi portal: poin loyalitas, quotation, pesanan, pengiriman, tagihan
// (detail klik), konfirmasi bayar (klaim, verifikasi admin), ubah
// profil, cetak invoice.
import { useState, useEffect } from 'react'
import { loadDB, saveDB, rp } from '../lib/store.js'
import { portalLoginLockedUntil, recordPortalLoginFailure, clearPortalLoginFailures, hashPin } from '../lib/session.js'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { Textarea } from '@/components/ui/textarea.jsx'
import { toast } from '../components/ui/use-toast.jsx'
import { getQuotations, getSalesOrders, getDeliveries } from '../lib/crm.js'
import { getLoyalty, LOYALTY_EARN_PER, LOYALTY_POINT_VALUE } from '../lib/pos.js'
import { invoicePaidAmount, invoiceRemaining, invoiceStatus, invoiceDueDate, todayStr } from '../lib/accounting.js'
import { logAction } from '../lib/audit.js'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog.jsx'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import { User, LogOut, Star, ShoppingBag, Truck, Receipt, FileText, ArrowLeft, ShieldCheck, Pencil, Globe, Settings } from 'lucide-react'
import { getLang, setLang as simpanBahasa, LANGS, LANG_LABEL } from '../lib/storefront-i18n.js'
import { getBackendConfig } from '../lib/db.js'

const digits = s => { let d = (s || '').replace(/\D/g, ''); if (d.startsWith('62')) d = '0' + d.slice(2); return d }
const CONF_METHODS = ['Tunai', 'Transfer', 'Bank']
const TOKEN_KEY = 'tk_portal_token'
const owns = (rec, cust) => !!rec?.customerId && rec.customerId === cust.id

// Menu bahasa ID/EN tinggal DI DALAM Akun Saya (portal pelanggan),
// di bagian BAWAH portal — bukan di header (paduka 2026-12-20).
// Header etalase tetap tombol Akun Saya.
// Pilihan tersimpan di tk_lang yang sama dengan etalase, jadi bahasa
// etalase ikut berubah saat pelanggan kembali berbelanja.
const TEKS = {
  id: {
    portal: 'Portal Pelanggan', etalase: 'Etalase', keluar: 'Keluar', bahasa: 'Bahasa',
    akunSaya: 'Akun Saya', sambutan: 'Halo, selamat datang di portal pelanggan',
    sambutanSub: 'Masuk dengan nomor HP yang terdaftar di toko dan PIN portal dari admin untuk melihat pesanan, tagihan, dan poin Anda.',
    manfaat: [
      ['Pesanan & pengiriman', 'Lihat status pesanan dan kiriman Anda.'],
      ['Tagihan', 'Cek sisa tagihan, konfirmasi bayar, unduh invoice.'],
      ['Poin loyalitas', 'Saldo dan riwayat poin dari belanja di kasir.'],
      ['Penawaran', 'Quotation dari toko, lengkap dengan rincian.'],
    ],
    masukPortal: 'Masuk portal', masukSub: 'Nomor HP terdaftar + PIN portal (4–6 digit) dari admin toko.',
    nomorHp: 'Nomor HP', pinPortal: 'PIN portal', memeriksa: 'Memeriksa…', masuk: 'Masuk',
    belumPin: 'Belum punya PIN? Minta admin toko mengaturnya di menu Pelanggan. PIN hanya untuk Anda — jangan berikan ke siapa pun.',
    halo: 'Halo', ubahProfil: 'Ubah Profil', poin: 'poin', diKasir: 'di kasir',
    pengaturanProfil: 'Pengaturan Profil', pengaturanProfilSub: 'Perbarui nama, nomor HP, alamat, dan catatan Anda. Nomor HP ini dipakai untuk masuk portal.',
    nama: 'Nama', alamat: 'Alamat', catatan: 'Catatan', simpanProfil: 'Simpan profil',
    pesananAktif: 'pesanan aktif', totalPesanan: 'total pesanan',
    pengirimanBerjalan: 'pengiriman berjalan', totalPengiriman: 'total pengiriman',
    sisaTagihan: 'sisa tagihan belum lunas',
    poinLoyalitas: 'Poin Loyalitas', pesananSaya: 'Pesanan Saya', tagihan: 'Tagihan',
    pengiriman: 'Pengiriman', penawaran: 'Penawaran (Quotation)',
    belumPesanan: '{L.belumPesanan}', belumTagihan: '{L.belumTagihan}',
    belumPengiriman: '{L.belumPengiriman}', belumPenawaran: '{L.belumPenawaran}',
    belumRiwayatPoin: '{L.belumRiwayatPoin}',
    bilaDitukar: 'bila ditukar di kasir',
  },
  en: {
    portal: 'Customer Portal', etalase: 'Store', keluar: 'Sign out', bahasa: 'Language',
    akunSaya: 'My Account', sambutan: 'Hello, welcome to the customer portal of',
    sambutanSub: 'Sign in with the phone number registered at the store and the portal PIN from the admin to see your orders, bills, and points.',
    manfaat: [
      ['Orders & deliveries', 'See the status of your orders and deliveries.'],
      ['Bills', 'Check outstanding bills, confirm payment, download invoices.'],
      ['Loyalty points', 'Point balance and history from cashier purchases.'],
      ['Quotations', 'Quotations from the store, with full details.'],
    ],
    masukPortal: 'Portal sign-in', masukSub: 'Registered phone number + portal PIN (4–6 digits) from the store admin.',
    nomorHp: 'Phone number', pinPortal: 'Portal PIN', memeriksa: 'Checking…', masuk: 'Sign in',
    belumPin: 'No PIN yet? Ask the store admin to set it in the Customers menu. The PIN is only for you — do not share it with anyone.',
    halo: 'Hello', ubahProfil: 'Edit Profile', poin: 'points', diKasir: 'at the cashier',
    pengaturanProfil: 'Profile Settings', pengaturanProfilSub: 'Update your name, phone number, address, and note. This phone number is used to sign in to the portal.',
    nama: 'Name', alamat: 'Address', catatan: 'Note', simpanProfil: 'Save profile',
    pesananAktif: 'active orders', totalPesanan: 'total orders',
    pengirimanBerjalan: 'deliveries in progress', totalPengiriman: 'total deliveries',
    sisaTagihan: 'outstanding bill balance',
    poinLoyalitas: 'Loyalty Points', pesananSaya: 'My Orders', tagihan: 'Bills',
    pengiriman: 'Deliveries', penawaran: 'Quotations',
    belumPesanan: 'No orders yet.', belumTagihan: 'No bills yet.',
    belumPengiriman: 'No deliveries yet.', belumPenawaran: 'No quotations yet.',
    belumRiwayatPoin: 'No point history from your cashier transactions yet.',
    bilaDitukar: 'when redeemed at the cashier',
  },
}

async function apiPortal(body, token) {
  // Backend MySQL server sendiri: portal bicara ke server itu
  // (/api/portal, aksi yang sama). Selain itu proxy Supabase /api/cloud.
  const cfg = getBackendConfig()
  const tujuan = cfg.adapter === 'mysql' && cfg.mysql?.apiUrl
    ? cfg.mysql.apiUrl.replace(/\/+$/, '') + '/api/portal'
    : cfg.adapter === 'turso' ? '/api/turso'
    : cfg.adapter === 'firebase' ? '/api/firebase' : '/api/cloud'
  const r = await fetch(tujuan, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  })
  const data = await r.json().catch(() => ({}))
  return { status: r.status, data }
}

// Data portal dari DB lokal (mode lokal saja).
function dataLokal(db, cust) {
  return {
    customer: { id: cust.id, name: cust.name, phone: cust.phone, address: cust.address || '', note: cust.note || '' },
    shopName: db.settings?.shopName || 'Toko Kita', logo: db.settings?.logo || '',
    quotations: getQuotations().filter(q => owns(q, cust)),
    orders: getSalesOrders().filter(o => owns(o, cust)),
    deliveries: getDeliveries().filter(d => owns(d, cust)),
    invoices: (db.invoices || []).filter(i => owns(i, cust)),
    txs: (db.txs || []).filter(t => owns(t, cust) && ((t.loyaltyEarned || 0) > 0 || (t.loyaltyPointsUsed || 0) > 0)),
    points: getLoyalty(cust.id)?.points || 0,
  }
}

function Row({ onClick, children }) {
  return (
    <div role="button" tabIndex={0} onClick={onClick}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick() } }}
      className="flex items-center gap-3 py-2.5 border-b border-slate-100 dark:border-slate-800 last:border-0 text-[13px] cursor-pointer rounded-lg px-2 -mx-2 hover:bg-slate-50 dark:hover:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-ring">
      {children}
    </div>
  )
}
function LinesTable({ lines }) {
  const list = Array.isArray(lines) ? lines : []
  if (!list.length) return <p className="text-muted-foreground text-[13px]">Tidak ada rincian item.</p>
  return <div className="text-[13px] space-y-1">{list.map((l, i) => (
    <div key={i} className="flex items-center gap-2 py-1 border-b border-slate-100 last:border-0">
      <span className="flex-1">{l.name || 'Item'}{l.discount ? <span className="text-muted-foreground"> · diskon {rp(l.discount)}</span> : ''}</span>
      <span className="text-muted-foreground">{l.qty} × {rp(l.price)}</span><b>{rp(l.qty * l.price - (l.discount || 0))}</b>
    </div>))}</div>
}
function Totals({ subtotal, tax, total }) {
  return <div className="text-[13px] space-y-1 pt-2">
    {subtotal != null && <div className="flex justify-between text-muted-foreground"><span>Subtotal</span><span>{rp(subtotal)}</span></div>}
    {tax != null && tax !== 0 && <div className="flex justify-between text-muted-foreground"><span>Pajak</span><span>{rp(tax)}</span></div>}
    <div className="flex justify-between font-semibold text-[14px]"><span>Total</span><span>{rp(total)}</span></div>
  </div>
}
function Seksi({ icon: Icon, judul, jumlah, children }) {
  return <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950 sm:p-5">
    <h2 className="mb-2 flex items-center gap-2 font-disp text-[15px] font-semibold">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-slate-900"><Icon className="h-4 w-4" /></span>
      {judul}{jumlah != null && <span className="text-muted-foreground text-[12px] font-normal">({jumlah})</span>}
    </h2>{children}
  </section>
}

export default function CustomerPortal() {
  const [portal, setPortal] = useState(null) // dataPortal dari server / lokal
  const [mode, setMode] = useState('cloud')
  const [phone, setPhone] = useState('')
  const [pin, setPin] = useState('')
  const [sibuk, setSibuk] = useState(false)
  const [sel, setSel] = useState(null)
  const [printInv, setPrintInv] = useState(null)
  const [conf, setConf] = useState({ amount: '', method: 'Transfer', date: todayStr(), note: '' })
  const [profile, setProfile] = useState({ name: '', phone: '', address: '', note: '' })
  const [lang, setLangState] = useState(() => getLang())
  const L = TEKS[lang] || TEKS.id
  const gantiBahasa = l => { simpanBahasa(l); setLangState(l) }
  const shopName = portal?.shopName || loadDB().settings?.shopName || 'Toko Kita'

  // Sesi portal tersimpan (token server) -> muat ulang data segar.
  useEffect(() => {
    const token = sessionStorage.getItem(TOKEN_KEY)
    if (!token) return
    apiPortal({ action: 'portal-data' }, token)
      .then(({ status, data }) => { if (status === 200 && data.portal) { setPortal(data.portal); setMode('cloud') } else sessionStorage.removeItem(TOKEN_KEY) })
      .catch(() => sessionStorage.removeItem(TOKEN_KEY))
  }, [])

  const loginLokal = async () => {
    const db = loadDB()
    if (portalLoginLockedUntil(phone)) { toast({ title: 'Terlalu banyak percobaan. Coba lagi dalam 5 menit.', variant: 'destructive' }); return }
    const c = (db.customers || []).find(x => digits(x.phone) === digits(phone))
    let cocok = false
    if (c?.portalPinHash) { try { cocok = (await hashPin(pin, db.settings?.pinSalt || '')) === c.portalPinHash } catch { cocok = false } }
    else if (c) cocok = pin === digits(c.phone).slice(-4)
    if (!c || !cocok) {
      recordPortalLoginFailure(phone)
      toast({ title: 'Nomor HP atau PIN salah', description: 'PIN portal diatur admin toko. Belum punya PIN? Hubungi toko.', variant: 'destructive' })
      return
    }
    clearPortalLoginFailures(phone); setMode('local'); setPortal(dataLokal(db, c))
    toast({ title: `Berhasil masuk sebagai ${c.name}` })
  }

  const login = async e => {
    e.preventDefault(); setSibuk(true)
    try {
      const { status, data } = await apiPortal({ action: 'portal-login', phone, pin })
      if (status === 200 && data.portal) {
        sessionStorage.setItem(TOKEN_KEY, data.token); setMode('cloud'); setPortal(data.portal)
        toast({ title: `Berhasil masuk sebagai ${data.portal.customer.name}` })
      } else if (status === 503 || status === 404) {
        await loginLokal() // cloud belum terpasang -> mode lokal perangkat toko
      } else {
        toast({ title: data.error || 'Nomor HP atau PIN salah', description: 'PIN portal diatur admin toko. Belum punya PIN? Hubungi toko.', variant: 'destructive' })
      }
    } catch { await loginLokal() } finally { setSibuk(false) }
  }

  // Form Pengaturan Profil selalu mengikuti data pelanggan terbaru.
  useEffect(() => {
    if (portal?.customer) setProfile({ name: portal.customer.name || '', phone: portal.customer.phone || '', address: portal.customer.address || '', note: portal.customer.note || '' })
  }, [portal?.customer?.id, portal?.customer?.name, portal?.customer?.phone, portal?.customer?.address, portal?.customer?.note])

  const keluar = () => { sessionStorage.removeItem(TOKEN_KEY); setPortal(null); setPin(''); setSel(null) }
  const openDetail = (kind, item) => {
    setSel({ kind, item })
    if (kind === 'invoice') setConf({ amount: String(invoiceRemaining(item)), method: 'Transfer', date: todayStr(), note: '' })
  }
  const segarkanDari = data => { setPortal(data); if (sel) { const list = { quote: data.quotations, order: data.orders, delivery: data.deliveries, invoice: data.invoices }[sel.kind] || []; const item = list.find(x => x.id === sel.item.id); if (item) setSel({ kind: sel.kind, item }) } }

  const saveProfile = async e => {
    e.preventDefault()
    const name = profile.name.trim()
    if (!name || digits(profile.phone).length < 9) { toast({ title: 'Nama dan nomor HP valid wajib diisi', variant: 'destructive' }); return }
    if (mode === 'cloud') {
      const { status, data } = await apiPortal({ action: 'portal-profile', ...profile }, sessionStorage.getItem(TOKEN_KEY))
      if (status !== 200) { toast({ title: data.error || 'Gagal menyimpan profil', variant: 'destructive' }); return }
      segarkanDari(data.portal)
    } else {
      const fresh = loadDB()
      if (fresh.customers.some(c => c.id !== portal.customer.id && digits(c.phone) === digits(profile.phone))) { toast({ title: 'Nomor HP sudah dipakai pelanggan lain', variant: 'destructive' }); return }
      const after = { name, phone: profile.phone.trim(), address: profile.address.trim(), note: profile.note.trim() }
      const next = { ...fresh, customers: fresh.customers.map(c => c.id === portal.customer.id ? { ...c, ...after } : c) }
      saveDB(next); segarkanDari(dataLokal(next, next.customers.find(c => c.id === portal.customer.id)))
      logAction({ action: 'ubah', entity: 'pelanggan', entityId: portal.customer.id, detail: `Profil pelanggan "${name}" diubah dari Portal Pelanggan` })
    }
    toast({ title: 'Profil disimpan' })
  }

  const submitConfirmation = async e => {
    e.preventDefault()
    if (!sel || sel.kind !== 'invoice') return
    const amount = Math.round(Number(conf.amount))
    if (!amount || amount <= 0 || amount > invoiceRemaining(sel.item)) { toast({ title: 'Jumlah bayar tidak valid', variant: 'destructive' }); return }
    if (mode === 'cloud') {
      const { status, data } = await apiPortal({ action: 'portal-confirm', invoiceId: sel.item.id, amount, method: conf.method, date: conf.date, note: conf.note }, sessionStorage.getItem(TOKEN_KEY))
      if (status !== 200) { toast({ title: data.error || 'Gagal mengirim konfirmasi', variant: 'destructive' }); return }
      segarkanDari(data.portal)
    } else {
      const fresh = loadDB()
      const target = fresh.invoices.find(i => i.id === sel.item.id)
      if (!target || !owns(target, portal.customer)) { toast({ title: 'Tagihan ini bukan milik Anda', variant: 'destructive' }); return }
      const entry = { date: conf.date || todayStr(), amount, method: conf.method, note: conf.note.trim(), status: 'Menunggu verifikasi', createdAt: new Date().toISOString() }
      const next = { ...fresh, invoices: fresh.invoices.map(i => i.id === target.id ? { ...i, paymentConfirmations: [...(i.paymentConfirmations || []), entry] } : i) }
      saveDB(next); segarkanDari(dataLokal(next, next.customers.find(c => c.id === portal.customer.id)))
      logAction({ action: 'konfirmasi-bayar', entity: 'invoice', entityId: target.id, detail: `Konfirmasi bayar ${rp(amount)} (${conf.method}) untuk invoice ${target.number || target.id} — menunggu verifikasi admin` })
    }
    toast({ title: 'Konfirmasi bayar terkirim', description: 'Menunggu verifikasi admin.' })
  }

  const Kepala = () => (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/90">
      <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-4 sm:px-6">
        <a href="/" className="flex items-center gap-2.5">
          {portal?.logo ? <img src={portal.logo} alt={shopName} className="h-8 w-8 rounded-lg border border-slate-200 object-contain p-0.5" />
            : <img src="/favicon.svg" alt={shopName} className="h-8 w-8 rounded-lg" />}
          <span className="text-lg font-semibold tracking-tight">{shopName}</span>
        </a>
        <span className="hidden rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 dark:bg-slate-900 dark:text-blue-400 sm:inline">{L.portal}</span>
        <div className="ml-auto flex items-center gap-2">
          <Button asChild variant="outline" size="sm"><a href="/"><ArrowLeft className="h-4 w-4" /> <span className="hidden sm:inline">{L.etalase}</span></a></Button>
          {portal && <Button variant="outline" size="sm" onClick={keluar}><LogOut className="h-4 w-4" /> <span className="hidden sm:inline">{L.keluar}</span></Button>}
        </div>
      </div>
    </header>
  )

  // Menu bahasa di bagian bawah portal (bukan header).
  const Kaki = () => (
    <footer className="mx-auto max-w-5xl px-4 pb-10 pt-2 sm:px-6">
      <div className="flex flex-wrap items-center justify-center gap-3 border-t border-slate-200 pt-5 dark:border-slate-800">
        <span className="flex items-center gap-1.5 text-[13px] font-medium text-slate-600 dark:text-slate-300">
          <Globe className="h-4 w-4 text-slate-500" aria-hidden="true" /> {L.bahasa}
        </span>
        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900" role="group" aria-label={L.bahasa}>
          {LANGS.map(l => (
            <button key={l} type="button" onClick={() => gantiBahasa(l)} aria-pressed={lang === l}
              className={`rounded-md px-3 py-1.5 text-[12px] font-semibold ${lang === l ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
              {LANG_LABEL[l]}
            </button>
          ))}
        </div>
      </div>
    </footer>
  )

  if (!portal) {
    const manfaat = [ShoppingBag, Receipt, Star, FileText].map((Icon, i) => [Icon, L.manfaat[i][0], L.manfaat[i][1]])
    return (
      <div className="min-h-screen bg-[#f4f6f8] text-slate-950 dark:bg-slate-950 dark:text-slate-50">
        <Kepala />
        <main className="mx-auto grid max-w-5xl gap-6 px-4 py-8 sm:px-6 md:grid-cols-2 md:py-14">
          {/* Mobile: form login dulu di atas (jangan terkubur di bawah
              sambutan + kartu manfaat); desktop tetap sambutan kiri,
              login kanan. */}
          <div className="order-2 md:order-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-blue-600">{L.akunSaya}</p>
            <h1 className="mt-2 font-disp text-3xl font-semibold leading-tight sm:text-4xl">{L.sambutan} {shopName}.</h1>
            <p className="mt-3 max-w-md text-[14px] text-slate-600 dark:text-slate-400">{L.sambutanSub}</p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {manfaat.map(([Icon, judul, teks]) => (
                <div key={judul} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-slate-800"><Icon className="h-4 w-4" /></span>
                  <p className="mt-2.5 text-[13px] font-semibold">{judul}</p>
                  <p className="mt-0.5 text-[12px] text-slate-500 dark:text-slate-400">{teks}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="order-1 h-fit rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6 md:order-2">
            <h2 className="flex items-center gap-2 font-disp text-lg font-semibold"><User className="h-5 w-5 text-blue-600" /> {L.masukPortal}</h2>
            <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">{L.masukSub}</p>
            <form onSubmit={login} className="mt-4 flex flex-col gap-3">
              <Input label={L.nomorHp} value={phone} onChange={e => setPhone(e.target.value)} placeholder="08xx-xxxx-xxxx" inputMode="tel" autoComplete="tel" required />
              <Input label={L.pinPortal} type="password" inputMode="numeric" maxLength={6} value={pin} onChange={e => setPin(e.target.value)} autoComplete="current-password" required />
              <Button type="submit" disabled={sibuk} className="h-11 bg-blue-600 text-[14px] hover:bg-blue-700">{sibuk ? L.memeriksa : L.masuk}</Button>
            </form>
            <a href="/?tour=pelanggan" className="mt-4 inline-flex h-9 items-center rounded-lg border border-slate-200 px-3.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">Lihat tour lagi</a>
            <p className="mt-4 flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2.5 text-[12px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
              {L.belumPin}
            </p>
          </div>
        </main>
        <Kaki />
      </div>
    )
  }

  const customer = portal.customer
  if (printInv) {
    const inv = printInv, paid = invoicePaidAmount(inv), remaining = invoiceRemaining(inv)
    return (
      <div className="min-h-screen bg-[#f4f6f8] dark:bg-slate-950">
        <Kepala />
        <div className="mx-auto max-w-lg p-4 text-center sm:p-7">
          <div className="card receipt-print p-8 text-left">
            <h1 className="text-center font-disp text-xl font-semibold">{shopName}</h1>
            <p className="text-center text-[13px] text-muted-foreground">INVOICE {inv.number || inv.id}</p>
            <p className="mb-5 text-center text-[12px] text-muted-foreground">Tanggal {inv.date || inv.at?.slice(0, 10) || '—'} · Jatuh tempo {invoiceDueDate(inv)}</p>
            <div className="mb-5 space-y-1.5 text-[13px]">
              <div className="flex justify-between"><span>Pelanggan</span><b>{inv.customer || customer.name}</b></div>
              {customer.address && <div className="flex justify-between text-muted-foreground"><span>Alamat</span><span className="text-right">{customer.address}</span></div>}
              <div className="flex justify-between text-muted-foreground"><span>Telepon</span><span>{customer.phone}</span></div>
            </div>
            <div className="card2 mb-5 space-y-1.5 p-4 text-left text-[13px]">
              <LinesTable lines={inv.lines} />
              <Totals subtotal={inv.subtotal} tax={inv.tax} total={inv.total} />
              <div className="flex justify-between border-t border-line pt-2 text-muted-foreground"><span>Sudah dibayar</span><span>{rp(paid)}</span></div>
              <div className="flex justify-between text-[14px] font-semibold"><span>Sisa tagih</span><span>{rp(remaining)}</span></div>
              <div className="flex justify-between text-muted-foreground"><span>Status</span><span>{invoiceStatus(inv)}</span></div>
              <p className="pt-2 text-center text-[11px] text-muted-foreground">Terima kasih sudah berbelanja di {shopName}</p>
            </div>
          </div>
          <div className="no-print mt-4 flex flex-wrap justify-center gap-2">
            <Button onClick={() => window.print()} className="h-12 px-6">Cetak / Simpan PDF</Button>
            <Button variant="outline" onClick={() => setPrintInv(null)} className="h-12 px-6">Kembali</Button>
          </div>
        </div>
      </div>
    )
  }

  const sisaTagihan = portal.invoices.reduce((a, i) => a + invoiceRemaining(i), 0)
  const pesananAktif = portal.orders.filter(o => !['Done', 'Cancelled'].includes(o.status)).length
  const kirimAktif = portal.deliveries.filter(d => d.status !== 'Selesai').length
  const stats = [
    [Star, `${portal.points} ${L.poin}`, `≈ ${rp(portal.points * LOYALTY_POINT_VALUE)} ${L.diKasir}`],
    [ShoppingBag, `${pesananAktif} ${L.pesananAktif}`, `${portal.orders.length} ${L.totalPesanan}`],
    [Truck, `${kirimAktif} ${L.pengirimanBerjalan}`, `${portal.deliveries.length} ${L.totalPengiriman}`],
    [Receipt, rp(sisaTagihan), L.sisaTagihan],
  ]
  const selInvoice = sel?.kind === 'invoice' ? sel.item : null
  const selRemaining = selInvoice ? invoiceRemaining(selInvoice) : 0

  return (
    <div className="min-h-screen bg-[#f4f6f8] text-slate-950 dark:bg-slate-950 dark:text-slate-50">
      <Kepala />
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        <div className="rounded-xl bg-[#f4f6f8] p-1 dark:bg-slate-950">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-600 font-disp text-lg font-semibold text-white">{(customer.name || '?').trim().charAt(0).toUpperCase()}</span>
            <div className="min-w-0">
              <h1 className="font-disp text-xl font-semibold sm:text-2xl">{L.halo}, {customer.name}</h1>
              <p className="truncate text-[13px] text-slate-500 dark:text-slate-400">{customer.phone}{customer.address ? ` · ${customer.address}` : ''}</p>
            </div>
            <Button size="sm" variant="outline" className="ml-auto" asChild>
              <a href="/?tour=pelanggan">Lihat tour lagi</a>
            </Button>
            <Button size="sm" variant="outline" onClick={() => document.getElementById('pengaturan-profil')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
              <Pencil className="h-4 w-4" /> {L.ubahProfil}
            </Button>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {stats.map(([Icon, nilai, label]) => (
              <div key={label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <Icon className="h-5 w-5 text-blue-600" />
                <p className="mt-2 font-disp text-lg font-semibold leading-none">{nilai}</p>
                <p className="mt-1 text-[12px] text-slate-500 dark:text-slate-400">{label}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-5 space-y-4">
          <Seksi icon={Star} judul={L.poinLoyalitas}>
            <div className="flex flex-wrap items-baseline gap-2"><b className="font-disp text-2xl">{portal.points} {L.poin}</b>
              <span className="text-[13px] text-muted-foreground">≈ {rp(portal.points * LOYALTY_POINT_VALUE)} {L.bilaDitukar}</span></div>
            <p className="mt-1 text-[12px] text-muted-foreground">1 poin tiap belanja {rp(LOYALTY_EARN_PER)} · 1 poin = {rp(LOYALTY_POINT_VALUE)} saat ditukar.</p>
            {portal.txs.length === 0
              ? <p className="mt-3 text-[13px] text-muted-foreground">Belum ada riwayat poin dari transaksi kasir Anda.</p>
              : <div className="mt-2">{portal.txs.slice(0, 10).map(t => (
                <div key={t.id} className="flex items-center gap-2 border-b border-slate-100 py-1.5 text-[13px] last:border-0 dark:border-slate-800">
                  <span className="text-muted-foreground">{String(t.date || '').slice(0, 10)} · {t.id}</span>
                  <span className="ml-auto">{(t.loyaltyEarned || 0) > 0 && <b className="text-emerald-700">+{t.loyaltyEarned} poin</b>}
                    {(t.loyaltyPointsUsed || 0) > 0 && <b className="text-red-600"> −{t.loyaltyPointsUsed} poin dipakai</b>}</span>
                </div>))}</div>}
          </Seksi>

          <Seksi icon={ShoppingBag} judul={L.pesananSaya} jumlah={portal.orders.length}>
            {portal.orders.length === 0 && <p className="text-[13px] text-muted-foreground">Belum ada pesanan.</p>}
            {portal.orders.map(o => <Row key={o.id} onClick={() => openDetail('order', o)}>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><b className="font-disp">{o.number}</b><Badge variant="outline">{o.status}</Badge>
                  <span className="text-muted-foreground">{o.date} · Kirim: {o.deliveryStatus}</span><b className="ml-auto">{rp(o.total)}</b></div>
                <div className="mt-0.5 truncate text-[12px] text-muted-foreground">{(o.lines || []).map(l => `${l.name} ×${l.qty}`).join(', ')}</div>
              </div></Row>)}
          </Seksi>

          <Seksi icon={Receipt} judul={L.tagihan} jumlah={portal.invoices.length}>
            {portal.invoices.length === 0 && <p className="text-[13px] text-muted-foreground">Belum ada tagihan.</p>}
            {portal.invoices.map(i => {
              const pending = (i.paymentConfirmations || []).filter(c => c.status === 'Menunggu verifikasi').length
              return <Row key={i.id} onClick={() => openDetail('invoice', i)}>
                <b className="font-disp">{i.number || i.id}</b>
                <Badge variant={invoiceStatus(i) === 'Dibayar' ? 'default' : 'outline'}>{invoiceStatus(i)}</Badge>
                <span className="hidden text-muted-foreground sm:inline">jatuh tempo {invoiceDueDate(i)}</span>
                {pending > 0 && <Badge variant="outline">{pending} konfirmasi menunggu</Badge>}
                <span className="ml-auto text-right"><b>{rp(i.total)}</b>
                  <span className="block text-[12px] text-muted-foreground">Sisa {rp(invoiceRemaining(i))}</span></span>
              </Row>
            })}
          </Seksi>

          <div className="grid gap-4 lg:grid-cols-2">
            <Seksi icon={Truck} judul={L.pengiriman} jumlah={portal.deliveries.length}>
              {portal.deliveries.length === 0 && <p className="text-[13px] text-muted-foreground">Belum ada pengiriman.</p>}
              {portal.deliveries.map(d => <Row key={d.id} onClick={() => openDetail('delivery', d)}>
                <b className="font-disp">{d.number}</b><Badge variant={d.status === 'Selesai' ? 'default' : 'outline'}>{d.status}</Badge>
                <span className="text-muted-foreground">{d.date}</span></Row>)}
            </Seksi>
            <Seksi icon={FileText} judul={L.penawaran} jumlah={portal.quotations.length}>
              {portal.quotations.length === 0 && <p className="text-[13px] text-muted-foreground">Belum ada penawaran.</p>}
              {portal.quotations.map(q => <Row key={q.id} onClick={() => openDetail('quote', q)}>
                <b className="font-disp">{q.number}</b><Badge variant="outline">{q.status}</Badge>
                <span className="text-muted-foreground">s.d. {q.validUntil}</span><b className="ml-auto">{rp(q.total)}</b></Row>)}
            </Seksi>
          </div>
          <div id="pengaturan-profil" className="scroll-mt-20">
            <Seksi icon={Settings} judul={L.pengaturanProfil}>
              <p className="mb-3 text-[13px] text-slate-500 dark:text-slate-400">{L.pengaturanProfilSub}</p>
              <form onSubmit={saveProfile} className="flex flex-col gap-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input label={L.nama} value={profile.name} onChange={e => setProfile({ ...profile, name: e.target.value })} autoComplete="name" required />
                  <Input label={L.nomorHp} value={profile.phone} onChange={e => setProfile({ ...profile, phone: e.target.value })} inputMode="tel" autoComplete="tel" required />
                </div>
                <label className="form-label flex flex-col gap-1.5">{L.alamat}
                  <Textarea className="min-h-16" value={profile.address} onChange={e => setProfile({ ...profile, address: e.target.value })} autoComplete="street-address" /></label>
                <label className="form-label flex flex-col gap-1.5">{L.catatan}
                  <Textarea className="min-h-10" value={profile.note} onChange={e => setProfile({ ...profile, note: e.target.value })} /></label>
                <div><Button size="sm" type="submit" className="bg-blue-600 hover:bg-blue-700">{L.simpanProfil}</Button></div>
              </form>
            </Seksi>
          </div>
        </div>
      </main>
      <Kaki />

      <Dialog open={!!sel} onOpenChange={o => { if (!o) setSel(null) }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          {sel?.kind === 'quote' && <><DialogHeader><DialogTitle>Quotation {sel.item.number}</DialogTitle>
            <DialogDescription>{sel.item.date} · berlaku s.d. {sel.item.validUntil} · {sel.item.status}</DialogDescription></DialogHeader>
            <LinesTable lines={sel.item.lines} /><Totals subtotal={sel.item.subtotal} tax={sel.item.tax} total={sel.item.total} /></>}
          {sel?.kind === 'order' && <><DialogHeader><DialogTitle>Pesanan {sel.item.number}</DialogTitle>
            <DialogDescription>{sel.item.date} · {sel.item.status} · Pengiriman: {sel.item.deliveryStatus}</DialogDescription></DialogHeader>
            <LinesTable lines={sel.item.lines} /><Totals subtotal={sel.item.subtotal} tax={sel.item.tax} total={sel.item.total} /></>}
          {sel?.kind === 'delivery' && <><DialogHeader><DialogTitle>Pengiriman {sel.item.number}</DialogTitle>
            <DialogDescription>SO {sel.item.salesOrderNumber} · {sel.item.date} · {sel.item.status}</DialogDescription></DialogHeader>
            <LinesTable lines={sel.item.lines} /></>}
          {sel?.kind === 'invoice' && selInvoice && <>
            <DialogHeader><DialogTitle>Tagihan {selInvoice.number || selInvoice.id}</DialogTitle>
              <DialogDescription>{selInvoice.date || '—'} · Jatuh tempo {invoiceDueDate(selInvoice)} · {invoiceStatus(selInvoice)}</DialogDescription></DialogHeader>
            <LinesTable lines={selInvoice.lines} />
            <Totals subtotal={selInvoice.subtotal} tax={selInvoice.tax} total={selInvoice.total} />
            <div className="space-y-1 border-t border-line pt-2 text-[13px]">
              <div className="flex justify-between text-muted-foreground"><span>Sudah dibayar</span><span>{rp(invoicePaidAmount(selInvoice))}</span></div>
              <div className="flex justify-between font-semibold"><span>Sisa tagih</span><span className={selRemaining > 0 ? 'text-red-600' : 'text-emerald-600'}>{rp(selRemaining)}</span></div>
            </div>
            {(selInvoice.paymentConfirmations || []).length > 0 && <div className="space-y-1 text-[12px]">
              <p className="text-[13px] font-semibold">Konfirmasi bayar saya</p>
              {selInvoice.paymentConfirmations.map((c, i) => <p key={i} className="text-muted-foreground">{c.date} · {c.method} · {rp(c.amount)} · <b>{c.status}</b>{c.note ? ` · ${c.note}` : ''}</p>)}
            </div>}
            {selRemaining > 0
              ? <form onSubmit={submitConfirmation} className="space-y-2.5 border-t border-line pt-3">
                  <p className="text-[13px] font-semibold">Konfirmasi pembayaran</p>
                  <p className="text-[12px] text-muted-foreground">Tagihan baru berubah setelah admin memverifikasi.</p>
                  <div className="form-grid">
                    <Input label="Jumlah (Rp)" type="number" value={conf.amount} onChange={e => setConf({ ...conf, amount: e.target.value })} required />
                    <label className="form-label flex flex-col gap-1.5">Metode
                      <Select value={conf.method} onValueChange={v => setConf({ ...conf, method: v })}>
                        <SelectTrigger className="h-9 w-36 text-[13px]"><SelectValue /></SelectTrigger>
                        <SelectContent>{CONF_METHODS.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
                      </Select></label>
                    <Input label="Tanggal bayar" type="date" value={conf.date} onChange={e => setConf({ ...conf, date: e.target.value })} required />
                  </div>
                  <label className="form-label flex flex-col gap-1.5">Catatan / referensi transfer
                    <Textarea className="min-h-10" value={conf.note} onChange={e => setConf({ ...conf, note: e.target.value })} /></label>
                  <Button size="sm" type="submit">Kirim konfirmasi bayar</Button>
                </form>
              : <p className="text-[12px] font-semibold text-emerald-700">Lunas. Tidak ada sisa tagihan.</p>}
            <Button size="sm" variant="outline" onClick={() => { setPrintInv(selInvoice); setSel(null) }}>Unduh / Cetak Invoice</Button>
          </>}
        </DialogContent>
      </Dialog>

    </div>
  )
}
