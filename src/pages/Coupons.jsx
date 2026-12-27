// Menu admin Kupon & Gift Card (2026-12-23): buat, daftar, aktif/nonaktif,
// hapus berkonfirmasi. Dipindah dari chip/panel kasir yang dihapus — kasir
// (admin maupun karyawan) kini hanya kolom kode manual di keranjang, daftar
// kode aktif tidak tampil di sana. Halaman ini admin saja (rute dipetakan ke
// modul 'pengaturan' di permissions.js). Penanda penghapusan
// tk_deleted_coupons / tk_deleted_gift_cards ikut sinkron cloud (pos.js).
import React, { useState } from 'react'
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/card'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Badge } from '../components/ui/badge'
import { TicketPercent, Gift, Plus, Trash2 } from 'lucide-react'
import {
  listCoupons, createCoupon, setCouponActive, deleteCoupon,
  listGiftCards, createGiftCard, setGiftCardActive, deleteGiftCard,
} from '../lib/pos.js'
import { logAudit } from '../lib/audit.js'

const rp = n => 'Rp' + (Number(n) || 0).toLocaleString('id-ID')
const label = 'text-[12px] font-medium text-muted-foreground block mb-1'

export default function Coupons() {
  const [coupons, setCoupons] = useState(() => listCoupons())
  const [giftCards, setGiftCards] = useState(() => listGiftCards())
  const [notice, setNotice] = useState('')
  const [cpn, setCpn] = useState({ code: '', type: 'percent', value: '', minPurchase: '', expiresAt: '', usageLimit: '' })
  const [gc, setGc] = useState({ code: '', balance: '' })

  const refresh = () => { setCoupons(listCoupons()); setGiftCards(listGiftCards()) }

  const buatKupon = () => {
    const r = createCoupon({
      code: cpn.code, type: cpn.type, value: cpn.value,
      minPurchase: cpn.minPurchase, expiresAt: cpn.expiresAt,
      usageLimit: cpn.usageLimit || null,
    })
    if (!r.ok) { setNotice(r.message); return }
    logAudit('tambah', 'kupon', r.coupon.id, `Kupon ${r.coupon.code} dibuat`)
    setCpn({ code: '', type: 'percent', value: '', minPurchase: '', expiresAt: '', usageLimit: '' })
    setNotice(`Kupon ${r.coupon.code} dibuat dan aktif.`)
    refresh()
  }

  const buatGiftCard = () => {
    const r = createGiftCard({ code: gc.code, balance: gc.balance })
    if (!r.ok) { setNotice(r.message); return }
    logAudit('tambah', 'gift-card', r.giftCard.id, `Gift card ${r.giftCard.code} dibuat saldo ${rp(r.giftCard.balance)}`)
    setGc({ code: '', balance: '' })
    setNotice(`Gift card ${r.giftCard.code} dibuat dan aktif.`)
    refresh()
  }

  const hapusKupon = c => {
    if (!window.confirm(`Hapus kupon ${c.code}? Sudah dipakai ${c.usedCount || 0} kali. Kode ini tidak bisa dipakai lagi dan tidak hidup lagi dari perangkat lain. Riwayat transaksi lama tetap terbaca.`)) return
    const r = deleteCoupon(c.id)
    if (!r.ok) { setNotice(r.message); return }
    logAudit('hapus', 'kupon', c.id, `Kupon ${c.code} dihapus (dipakai ${c.usedCount || 0} kali)`)
    setNotice(`Kupon ${c.code} dihapus.`)
    refresh()
  }

  const hapusGiftCard = g => {
    if (!window.confirm(`Hapus gift card ${g.code}? Sisa saldo ${rp(g.balance)} ikut hilang dan kode ini tidak bisa dipakai lagi. Riwayat transaksi lama tetap terbaca.`)) return
    const r = deleteGiftCard(g.id)
    if (!r.ok) { setNotice(r.message); return }
    logAudit('hapus', 'gift-card', g.id, `Gift card ${g.code} dihapus (sisa saldo ${rp(g.balance)})`)
    setNotice(`Gift card ${g.code} dihapus.`)
    refresh()
  }

  return (
    <div className="space-y-4 p-4 md:p-6 max-w-5xl mx-auto w-full">
      <div>
        <h1 className="text-xl font-bold flex items-center gap-2">
          <TicketPercent className="h-5 w-5" /> Kupon &amp; Gift Card
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Buat dan kelola kode di sini (admin saja). Di kasir kode hanya
          dimasukkan manual dari pelanggan — daftar kode aktif tidak tampil di kasir.
        </p>
      </div>
      {notice && <p className="text-sm rounded-lg border px-3 py-2" role="status">{notice}</p>}

      <Card>
        <CardHeader><CardTitle className="text-base flex items-center gap-2"><TicketPercent className="h-4 w-4" /> Kupon</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <div><label className={label}>Kode kupon</label>
              <Input placeholder="mis. HEMAT10" value={cpn.code}
                onChange={e => setCpn({ ...cpn, code: e.target.value.toUpperCase() })} /></div>
            <div><label className={label}>Jenis diskon</label>
              <select className="flex h-11 w-full rounded-xl border border-input bg-card px-3.5 text-sm font-medium shadow-[0_1px_2px_rgb(15_23_42/0.06)]"
                value={cpn.type} onChange={e => setCpn({ ...cpn, type: e.target.value })}>
                <option value="percent">Persen (%)</option>
                <option value="fixed">Nominal (Rp)</option>
              </select></div>
            <div><label className={label}>{cpn.type === 'percent' ? 'Diskon (%)' : 'Diskon (Rp)'}</label>
              <Input type="number" min="0" placeholder={cpn.type === 'percent' ? '10' : '20000'} value={cpn.value}
                onChange={e => setCpn({ ...cpn, value: e.target.value })} /></div>
            <div><label className={label}>Minimal belanja (Rp)</label>
              <Input type="number" min="0" placeholder="0" value={cpn.minPurchase}
                onChange={e => setCpn({ ...cpn, minPurchase: e.target.value })} /></div>
            <div><label className={label}>Berlaku sampai</label>
              <Input type="date" value={cpn.expiresAt}
                onChange={e => setCpn({ ...cpn, expiresAt: e.target.value })} /></div>
            <div><label className={label}>Batas pakai (kosong = bebas)</label>
              <Input type="number" min="0" placeholder="Bebas" value={cpn.usageLimit}
                onChange={e => setCpn({ ...cpn, usageLimit: e.target.value })} /></div>
          </div>
          <Button onClick={buatKupon} className="gap-1"><Plus className="h-4 w-4" /> Buat kupon</Button>

          <div className="divide-y">
            {coupons.length === 0 && <p className="text-sm text-muted-foreground py-2">Belum ada kupon.</p>}
            {coupons.map(c => (
              <div key={c.id} className="py-2.5 flex flex-wrap items-center gap-2">
                <b className="text-sm">{c.code}</b>
                <Badge variant={c.active ? 'default' : 'secondary'}>{c.active ? 'Aktif' : 'Nonaktif'}</Badge>
                <span className="text-sm text-muted-foreground">
                  {c.type === 'percent' ? `${c.value}%` : rp(c.value)}
                  {c.minPurchase ? ` · min. ${rp(c.minPurchase)}` : ''}
                  {c.expiresAt ? ` · s/d ${c.expiresAt}` : ''}
                  {` · dipakai ${c.usedCount || 0}${c.usageLimit != null ? `/${c.usageLimit}` : ''} kali`}
                </span>
                <span className="ml-auto flex gap-2">
                  <Button variant="outline" size="sm"
                    onClick={() => { setCouponActive(c.id, !c.active); logAudit('ubah', 'kupon', c.id, `Kupon ${c.code} ${c.active ? 'dinonaktifkan' : 'diaktifkan'}`); refresh() }}>
                    {c.active ? 'Nonaktifkan' : 'Aktifkan'}
                  </Button>
                  <Button variant="outline" size="sm" className="gap-1 text-destructive" onClick={() => hapusKupon(c)}>
                    <Trash2 className="h-3.5 w-3.5" /> Hapus
                  </Button>
                </span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base flex items-center gap-2"><Gift className="h-4 w-4" /> Gift Card</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <div><label className={label}>Kode gift card</label>
              <Input placeholder="mis. GC-100" value={gc.code}
                onChange={e => setGc({ ...gc, code: e.target.value.toUpperCase() })} /></div>
            <div><label className={label}>Saldo awal (Rp)</label>
              <Input type="number" min="0" placeholder="100000" value={gc.balance}
                onChange={e => setGc({ ...gc, balance: e.target.value })} /></div>
          </div>
          <Button onClick={buatGiftCard} className="gap-1"><Plus className="h-4 w-4" /> Buat gift card</Button>

          <div className="divide-y">
            {giftCards.length === 0 && <p className="text-sm text-muted-foreground py-2">Belum ada gift card.</p>}
            {giftCards.map(g => {
              const aktif = g.active !== false
              return (
                <div key={g.id} className="py-2.5 flex flex-wrap items-center gap-2">
                  <b className="text-sm">{g.code}</b>
                  <Badge variant={aktif ? 'default' : 'secondary'}>{aktif ? 'Aktif' : 'Nonaktif'}</Badge>
                  <span className="text-sm text-muted-foreground">Saldo {rp(g.balance)}</span>
                  <span className="ml-auto flex gap-2">
                    <Button variant="outline" size="sm"
                      onClick={() => { setGiftCardActive(g.id, !aktif); logAudit('ubah', 'gift-card', g.id, `Gift card ${g.code} ${aktif ? 'dinonaktifkan' : 'diaktifkan'}`); refresh() }}>
                      {aktif ? 'Nonaktifkan' : 'Aktifkan'}
                    </Button>
                    <Button variant="outline" size="sm" className="gap-1 text-destructive" onClick={() => hapusGiftCard(g)}>
                      <Trash2 className="h-3.5 w-3.5" /> Hapus
                    </Button>
                  </span>
                </div>
              )
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
