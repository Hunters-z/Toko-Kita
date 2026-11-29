import React, { useState, useMemo } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { Badge } from '../components/ui/badge';
import { getStore, setStore } from '../lib/erpModulesStore';
import { rp } from '../lib/store.js';
import { normalizePhoneId } from '../lib/marketing';
import { ShoppingCart, MessageCircle, Check, Trash2 } from 'lucide-react';

const ABANDONED_CARTS_KEY = 'tk_abandoned_carts';

export default function AbandonedCarts() {
  const [carts, setCarts] = useState(() => getStore(ABANDONED_CARTS_KEY, []));
  const [filter, setFilter] = useState('belum');

  const persist = next => {
    setCarts(next);
    setStore(ABANDONED_CARTS_KEY, next);
  };

  const visible = carts.filter(c => (filter === 'belum' ? !c.followedUp : filter === 'sudah' ? c.followedUp : true));
  const potentialValue = useMemo(
    () => carts.filter(c => !c.followedUp).reduce((s, c) => s + (c.subtotal || 0), 0),
    [carts],
  );

  const markFollowedUp = id => persist(carts.map(c => (c.id === id ? { ...c, followedUp: true, followedUpAt: new Date().toISOString() } : c)));
  const removeCart = id => {
    if (!window.confirm('Hapus catatan keranjang ini?')) return;
    persist(carts.filter(c => c.id !== id));
  };

  const waMessage = c => {
    const items = (c.items || []).map(i => `• ${i.qty}× ${i.name} — Rp${((i.price || 0) * i.qty).toLocaleString('id-ID')}`).join('\n');
    return `Halo ${c.customerName || 'kak'}, kami melihat kakak sempat memilih barang berikut di toko online kami:\n${items}\nTotal: Rp${(c.subtotal || 0).toLocaleString('id-ID')}\n\nApakah kakak masih berminat melanjutkan pesanan? Kami siap bantu.`;
  };

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Keranjang Terbengkalai</h1>
        <p className="text-sm text-muted-foreground">
          Keranjang yang tidak jadi checkout. Tercatat saat pengunjung meninggalkan toko online dengan isi keranjang.
          Hubungi mereka kembali lewat WhatsApp.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="card p-4">
          <div className="text-muted-foreground text-[11.5px] font-semibold uppercase">Belum ditindaklanjuti</div>
          <div className="font-display font-extrabold text-lg mt-1">{carts.filter(c => !c.followedUp).length} keranjang</div>
        </div>
        <div className="card p-4">
          <div className="text-muted-foreground text-[11.5px] font-semibold uppercase">Nilai potensial (belum ditindaklanjuti)</div>
          <div className="font-display font-extrabold text-amber-600 text-lg mt-1">{rp(potentialValue)}</div>
        </div>
        <div className="card p-4">
          <div className="text-muted-foreground text-[11.5px] font-semibold uppercase">Sudah ditindaklanjuti</div>
          <div className="font-display font-extrabold text-lg mt-1">{carts.filter(c => c.followedUp).length} keranjang</div>
        </div>
      </div>

      <Card className="card">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><ShoppingCart className="w-4 h-4" /> Daftar Keranjang</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex gap-2 mb-4">
            {[
              ['belum', 'Belum ditindaklanjuti'],
              ['sudah', 'Sudah ditindaklanjuti'],
              ['semua', 'Semua'],
            ].map(([v, label]) => (
              <Button key={v} size="sm" variant={filter === v ? 'default' : 'outline'} onClick={() => setFilter(v)}>{label}</Button>
            ))}
          </div>
          {visible.length === 0 ? (
            <p className="text-sm text-muted-foreground">Belum ada keranjang terbengkalai{filter === 'belum' ? ' yang belum ditindaklanjuti' : ''}.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Pengunjung</TableHead>
                  <TableHead>Isi keranjang</TableHead>
                  <TableHead className="text-right">Nilai</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-center">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map(c => (
                  <TableRow key={c.id}>
                    <TableCell>
                      <span className="font-medium">{c.customerName || '(tanpa nama)'}</span>
                      <br /><span className="text-xs text-muted-foreground">{c.phone || 'tanpa nomor HP'} · {c.createdAt ? new Date(c.createdAt).toLocaleString('id-ID') : ''}</span>
                    </TableCell>
                    <TableCell className="text-[13px]">
                      {(c.items || []).map((i, idx) => (
                        <div key={idx}>{i.qty}× {i.name} — Rp{((i.price || 0) * i.qty).toLocaleString('id-ID')}</div>
                      ))}
                    </TableCell>
                    <TableCell className="text-right font-bold">{rp(c.subtotal || 0)}</TableCell>
                    <TableCell>
                      {c.followedUp
                        ? <Badge variant="success">Sudah ditindaklanjuti</Badge>
                        : <Badge variant="warning">Belum ditindaklanjuti</Badge>}
                    </TableCell>
                    <TableCell className="text-center space-x-2 whitespace-nowrap">
                      {c.phone ? (
                        <a
                          href={`https://wa.me/${normalizePhoneId(c.phone)}?text=${encodeURIComponent(waMessage(c))}`}
                          target="_blank" rel="noreferrer"
                          onClick={() => markFollowedUp(c.id)}
                          className="inline-flex items-center gap-1 rounded-md bg-green-600 text-white text-xs font-semibold px-3 py-1.5 hover:bg-green-700"
                        >
                          <MessageCircle className="w-3.5 h-3.5" /> Hubungi via WA
                        </a>
                      ) : (
                        <span className="text-xs text-muted-foreground">Tidak ada nomor HP. Tidak bisa dihubungi via WA.</span>
                      )}
                      {!c.followedUp && (
                        <Button size="sm" variant="outline" onClick={() => markFollowedUp(c.id)}><Check className="w-3.5 h-3.5 mr-1" /> Tandai sudah ditindaklanjuti</Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => removeCart(c.id)}><Trash2 className="w-3.5 h-3.5" /></Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
