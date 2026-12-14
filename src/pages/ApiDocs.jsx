import { useState } from 'react'
import { Card } from './Dashboard.jsx'
import { Button } from '../components/ui/button.jsx'
import { TokoKitaAPI } from '../lib/api.js'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import { Input } from '@/components/ui/input.jsx'

const FUNGSI = [
  { name: 'getProducts', desc: 'Daftar produk: id, nama, harga, diskon, harga efektif, stok, stok minimum.', params: null, run: () => TokoKitaAPI.getProducts() },
  { name: 'getTransactions', desc: 'Daftar transaksi penjualan, terbaru dulu. Parameter: limit (angka, default 50).', params: { label: 'Limit', key: 'limit', placeholder: '50' }, run: p => TokoKitaAPI.getTransactions(Number(p.limit) || 50) },
  { name: 'getCustomers', desc: 'Daftar pelanggan: id, nama, telepon, catatan.', params: null, run: () => TokoKitaAPI.getCustomers() },
  { name: 'getStock', desc: 'Ringkasan stok: total produk, total stok, dan produk yang stoknya menipis.', params: null, run: () => TokoKitaAPI.getStock() },
  { name: 'createSale', desc: 'Buat penjualan: kurangi stok dan simpan transaksi. Parameter: productId dan qty (jumlah). Mengembalikan struk transaksi atau pesan galat bila stok kurang.', params: { label: 'ID produk', key: 'productId', placeholder: 'p1' }, run: p => TokoKitaAPI.createSale({ items: [{ productId: p.productId, qty: Number(p.qty) || 1 }], method: p.method || 'Tunai' }) },
  { name: 'getReports', desc: 'Laporan ringkas dari transaksi & pengeluaran nyata. Parameter: period: day (hari ini) atau week (minggu berjalan).', params: { label: 'Periode (day/week)', key: 'period', placeholder: 'day' }, run: p => TokoKitaAPI.getReports(p.period === 'week' ? 'week' : 'day') },
]

export default function ApiDocs() {
  const [hasil, setHasil] = useState({})
  const [param, setParam] = useState({})

  const jalankan = f => {
    try {
      const out = f.run(param[f.name] || {})
      setHasil(h => ({ ...h, [f.name]: { ok: true, data: out } }))
    } catch (err) {
      setHasil(h => ({ ...h, [f.name]: { ok: false, error: String(err?.message || err) } }))
    }
  }

  const setP = (name, key, value) => setParam(p => ({ ...p, [name]: { ...(p[name] || {}), [key]: value } }))

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <h1 className="font-disp text-lg md:text-xl font-semibold">API Lokal</h1>
      <p className="text-muted-foreground text-[13px] mt-1 mb-6">
        Antarmuka baca/tulis data toko yang bisa dipanggil dari kode atau konsol browser.
      </p>

      <Card title="Penting: ini API lokal, bukan API server">
        <ul className="text-[13px] text-muted-foreground list-disc pl-5 space-y-1">
          <li>Fungsi-fungsi di bawah berjalan <b>di browser ini saja</b>, membaca dan menulis localStorage yang sama dengan aplikasi.</li>
          <li>Tidak ada endpoint HTTP, tidak ada server, dan tidak ada sinkronisasi antar perangkat.</li>
          <li>Tidak ada autentikasi server: siapa pun yang membuka browser ini bisa memanggil <code>window.TokoKitaAPI</code> dari konsol DevTools.</li>
          <li>Untuk integrasi antar perangkat atau multi-pengguna sungguhan, dibutuhkan backend/server. Itu di luar cakupan aplikasi ini.</li>
        </ul>
      </Card>

      <Card title="Cara pakai dari konsol browser">
        <pre className="bg-slate-900 text-emerald-200 text-[12px] rounded-xl p-4 overflow-x-auto whitespace-pre-wrap">
{`// Lihat semua produk
TokoKitaAPI.getProducts()

// Buat penjualan 2x Kopi Arabika (id p1), bayar Tunai
TokoKitaAPI.createSale({ items: [{ productId: 'p1', qty: 2 }], method: 'Tunai' })

// Laporan hari ini
TokoKitaAPI.getReports('day')`}
        </pre>
      </Card>

      <div className="space-y-4 mt-4">
        {FUNGSI.map(f => (
          <Card key={f.name} title={f.name + '()'}>
            <p className="text-[13px] text-muted-foreground">{f.desc}</p>
            <div className="flex flex-wrap gap-2.5 items-end mt-3">
              {f.params && (
                <label className="flex flex-col gap-1">
                  <span className="text-[12px] font-medium">{f.params.label}</span>
                  <Input className="h-9 text-[13px] w-40" placeholder={f.params.placeholder} value={(param[f.name] || {})[f.params.key] || ''} onChange={e => setP(f.name, f.params.key, e.target.value)} />
                </label>
              )}
              {f.name === 'createSale' && (
                <>
                  <label className="flex flex-col gap-1">
                    <span className="text-[12px] font-medium">Jumlah (qty)</span>
                    <Input className="h-9 text-[13px] w-24" type="number" min="1" placeholder="1" value={(param[f.name] || {}).qty || ''} onChange={e => setP(f.name, 'qty', e.target.value)} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[12px] font-medium">Metode bayar</span>
                    <Select value={(param[f.name] || {}).method || 'Tunai'} onValueChange={v => setP(f.name, 'method', v)}>
                      <SelectTrigger className="h-9 text-[13px]"><SelectValue placeholder="Pilih" /></SelectTrigger>
                      <SelectContent>
                      <SelectItem value="Tunai">Tunai</SelectItem><SelectItem value="QRIS">QRIS</SelectItem><SelectItem value="Transfer">Transfer</SelectItem><SelectItem value="Debit">Debit</SelectItem>
                      </SelectContent>
                    </Select>
                  </label>
                </>
              )}
              <Button size="sm" onClick={() => jalankan(f)}>Jalankan</Button>
            </div>
            {hasil[f.name] && (
              <pre className="bg-slate-900 text-emerald-200 text-[12px] rounded-xl p-4 mt-3 overflow-x-auto max-h-72 overflow-y-auto">
                {JSON.stringify(hasil[f.name], null, 2)}
              </pre>
            )}
          </Card>
        ))}
      </div>
    </div>
  )
}
