// Penetapan pemilik record lawas (2026-12-10, audit toko-7 TK7-C7-F1).
//
// Record lawas (invoice/quotation) tanpa customerId yang namanya cocok 2+
// pelanggan TIDAK bisa di-backfill (backfillCustomerIds di store.js hanya
// men-stamp bila nama cocok persis satu pelanggan; 'Umum' tidak pernah
// di-stamp) dan dengan sengaja HILANG dari portal siapa pun (fail closed,
// ownsRecord di CustomerPortal.jsx hanya cocok lewat customerId).
// Admin menetapkan pemiliknya lewat kontrol ini; setelah itu record muncul
// di portal pemilik yang benar saja — pelanggan lain yang namanya sama
// tetap tidak bisa melihat/mengonfirmasi bayar atas record itu.
import { useState } from 'react'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import { Button } from '@/components/ui/button.jsx'

// Pelanggan pemilik record ini, bila customerId-nya mengarah ke pelanggan
// yang masih ada (null bila tanpa id / id-nya sudah tidak ada).
export const ownerOf = (customers, rec) =>
  (customers || []).find(c => c.id === rec?.customerId) || null

// Pelanggan yang namanya sama persis (case-insensitive, tanpa spasi ujung).
export const nameMatches = (customers, name) =>
  (customers || []).filter(c => (c.name || '').trim().toLowerCase() === (name || '').trim().toLowerCase())

// Record butuh penetapan pemilik: tanpa pemilik, atau namanya cocok 2+
// pelanggan (cap-an lama bisa salah orang — admin boleh membetulkannya).
export const needsOwner = (customers, rec, nameKey) =>
  !ownerOf(customers, rec) || nameMatches(customers, rec?.[nameKey]).length > 1

export default function OwnerAssign({ customers, currentOwnerId, onAssign }) {
  const [selected, setSelected] = useState(currentOwnerId || '')
  const owner = (customers || []).find(c => c.id === currentOwnerId)
  return (
    <div className="border border-amber-200 bg-amber-50 rounded-[9px] px-3 py-2 space-y-2">
      <p className="text-[12px] font-semibold text-amber-800">
        {owner
          ? `Pemilik saat ini: ${owner.name} (${owner.phone || 'tanpa HP'})`
          : 'Belum ada pemilik — record ini tidak terlihat di portal pelanggan mana pun.'}
      </p>
      <p className="text-[12px] text-muted-foreground">Tetapkan pemilik supaya record ini muncul di portal pelanggan yang benar saja.</p>
      <div className="flex flex-wrap gap-2 items-end">
        <label className="flex flex-col gap-1 text-[11.5px] font-semibold text-muted-foreground">Tetapkan pemilik
          <Select value={selected || '__none__'} onValueChange={v => setSelected(v === '__none__' ? '' : v)}>
            <SelectTrigger className="h-9 w-64 rounded-xl border border-line bg-white px-2 text-[13px] font-normal text-foreground"><SelectValue placeholder="— Pilih pelanggan —" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">— Pilih pelanggan —</SelectItem>
              {(customers || []).map(c => <SelectItem key={c.id} value={c.id}>{c.name} ({c.phone || 'tanpa HP'})</SelectItem>)}
            </SelectContent>
          </Select>
        </label>
        <Button size="sm" disabled={!selected || selected === currentOwnerId} onClick={() => onAssign(selected)}>Tetapkan pemilik</Button>
      </div>
    </div>
  )
}
