import React, { useState, useMemo } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { Badge } from '../components/ui/badge';
import { getStore, setStore } from '../lib/erpModulesStore';
import { loadDB, saveDB, rp } from '../lib/store.js';
import { createSalesOrder, decreaseStockForLines } from '../lib/crm.js';
import { applyStockChanges, getStockMoves } from '../lib/stock.js';
import { logAction } from '../lib/audit.js';
import { variantsOf, variantById, productStock, lineName, tanpaStok, modalPerPorsi } from '../lib/variants.js';
import { Package, Truck, CheckCircle2, XCircle, Banknote, ScanBarcode } from 'lucide-react';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal.jsx';

const ONLINE_ORDERS_KEY = 'tk_online_orders';
const STATUSES = ['Menunggu Bayar', 'Dibayar', 'Dikirim', 'Selesai', 'Dibatalkan'];

const statusVariant = s => ({
  'Menunggu Bayar': 'warning',
  Dibayar: 'secondary',
  Dikirim: 'default',
  Selesai: 'success',
  Dibatalkan: 'destructive',
}[s] || 'outline');

export default function OnlineOrders() {
  const [orders, setOrders] = useState(() => getStore(ONLINE_ORDERS_KEY, []));
  const [filter, setFilter] = useState('Semua');
  const [query, setQuery] = useState('');
  const [scanning, setScanning] = useState(false);
  const handleScan = (code) => { setQuery(code); setScanning(false) } // hasil scan masuk ke kolom pencarian, seperti ketikan manual
  const [expandedId, setExpandedId] = useState(null);
  const [resiInput, setResiInput] = useState('');

  const persist = next => {
    setOrders(next);
    setStore(ONLINE_ORDERS_KEY, next);
  };

  const counts = useMemo(() => {
    const map = { Semua: orders.length };
    STATUSES.forEach(s => { map[s] = orders.filter(o => o.status === s).length; });
    return map;
  }, [orders]);

  const activeValue = useMemo(
    () => orders.filter(o => o.status !== 'Dibatalkan' && o.status !== 'Selesai')
      .reduce((s, o) => s + (o.total || 0), 0),
    [orders],
  );

  const filtered = orders.filter(o => {
    if (filter !== 'Semua' && o.status !== filter) return false;
    if (query) {
      const q = query.toLowerCase();
      if (!`${o.number || ''} ${o.customerName || ''} ${o.phone || ''}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  // Tandai Dibayar: tulis transaksi penjualan NYATA ke DB utama + kurangi stok.
  // Dijaga idempotent: bila stok sudah pernah dikurangi (stockApplied), tidak diulang.
  const markPaid = order => {
    if (order.status !== 'Menunggu Bayar') return;
    const db = loadDB();
    const lacking = (order.items || []).filter(i => {
      const p = (db.products || []).find(x => x.id === i.id);
      if (!p) return true;
      if (tanpaStok(p)) return false; // cafe dibuat saat dipesan
      // Stok dicek per varian pesanan; pesanan lama tanpa varian untuk
      // produk yang kini bervarian tidak ditebak variannya.
      if (variantsOf(p).length) {
        const v = i.variantId ? variantById(p, i.variantId) : null;
        return !v || v.stock < i.qty;
      }
      return productStock(p) < i.qty;
    });
    if (lacking.length) {
      alert(`Stok tidak cukup untuk: ${lacking.map(i => lineName(i.name, i.variantName)).join(', ')}. Lengkapi stok dulu sebelum menandai dibayar.`);
      return;
    }
    if (!order.stockApplied) {
      // Stok keluar lewat decreaseStockForLines (applyStockChanges): move +
      // entri audit 'jual' per produk, ref nomor pesanan online ini.
      decreaseStockForLines((order.items || []).map(i => ({ productId: i.id, ...(i.variantId ? { variantId: i.variantId, variantName: i.variantName || '' } : {}), name: i.name, qty: i.qty, price: i.price })), {
        ref: order.number || order.id, auditAction: 'jual',
        auditEntity: 'pesanan-online', auditEntityId: order.id,
      });
    }
    const freshDb = loadDB();
    const tx = {
      id: order.txId || `TX-${Date.now()}`,
      date: new Date().toISOString(),
      items: (order.items || []).map(i => {
        const p = (freshDb.products || []).find(x => x.id === i.id);
        const v = i.variantId && p ? variantById(p, i.variantId) : null;
        return { id: i.id, productId: i.id, ...(i.variantId ? { variantId: i.variantId, variantName: i.variantName || '' } : {}), name: i.name, price: i.price, qty: i.qty, cost: p && tanpaStok(p) ? modalPerPorsi(p, v) : (v?.buyPrice || p?.cost || p?.buyPrice || 0), ...(p && tanpaStok(p) ? { trackStock: false, stockMode: 'tanpa-stok', modalPerPorsi: modalPerPorsi(p, v) } : {}) };
      }),
      sub: order.subtotal || 0,
      disc: order.discount || 0,
      couponDiscount: order.discount || 0,
      tax: 0,
      shippingCost: order.shippingCost || 0,
      total: order.total || 0,
      method: `Online Store - ${order.paymentMethod || ''}`,
      customer: `${order.customerName || ''} - ${order.phone || ''}`,
      status: 'selesai',
      onlineOrderId: order.id,
      hpp: 0, hppTanpaStok: 0,
    };
    tx.hpp = tx.items.reduce((a, i) => a + (i.cost || 0) * i.qty, 0);
    tx.hppTanpaStok = tx.items.filter(i => i.trackStock === false).reduce((a, i) => a + (i.cost || 0) * i.qty, 0);
    saveDB({ ...freshDb, txs: [tx, ...(freshDb.txs || [])] });
    persist(orders.map(o => (o.id === order.id
      ? { ...o, status: 'Dibayar', stockApplied: true, txId: tx.id, paidAt: new Date().toISOString() }
      : o)));
    logAction({
      action: 'bayar', entity: 'pesanan-online', entityId: order.id,
      detail: `Pesanan online ${order.number || order.id} (${order.customerName || '—'}) ditandai dibayar · total ${rp(order.total || 0)} · stok berkurang`,
      before: { pesanan: order.number || order.id, status: 'Menunggu Bayar' },
      after: { pesanan: order.number || order.id, status: 'Dibayar', transaksi: tx.id },
    });
  };

  const markShipped = order => {
    if (order.status !== 'Dibayar') return;
    if (!resiInput.trim()) { alert('Masukkan nomor resi pengiriman.'); return; }
    persist(orders.map(o => (o.id === order.id
      ? { ...o, status: 'Dikirim', resi: resiInput.trim(), shippedAt: new Date().toISOString() }
      : o)));
    logAction({
      action: 'ubah', entity: 'pesanan-online', entityId: order.id,
      detail: `Pesanan online ${order.number || order.id} dikirim · resi ${resiInput.trim()}`,
      before: { pesanan: order.number || order.id, status: 'Dibayar' },
      after: { pesanan: order.number || order.id, status: 'Dikirim', resi: resiInput.trim() },
    });
    setResiInput('');
  };

  // Selesai: catat sebagai sales order (source 'online') via crm.js.
  // try/catch: bila pencatatan CRM gagal, pesanan tetap selesai dan dicatat.
  const markDone = order => {
    if (order.status !== 'Dikirim') return;
    let salesOrderCreated = false;
    try {
      createSalesOrder({
        customerName: order.customerName || 'Pelanggan Online',
        lines: (order.items || []).map(i => ({ productId: i.id, ...(i.variantId ? { variantId: i.variantId, variantName: i.variantName || '' } : {}), name: lineName(i.name, i.variantName), qty: i.qty, price: i.price })),
        tax: 0,
        source: 'online',
        date: new Date().toISOString().slice(0, 10),
      });
      salesOrderCreated = true;
    } catch (e) {
      console.warn('Gagal mencatat sales order untuk pesanan online:', e);
    }
    persist(orders.map(o => (o.id === order.id
      ? { ...o, status: 'Selesai', salesOrderCreated, completedAt: new Date().toISOString() }
      : o)));
    logAction({
      action: 'ubah', entity: 'pesanan-online', entityId: order.id,
      detail: `Pesanan online ${order.number || order.id} selesai${salesOrderCreated ? ' · tercatat sebagai sales order (online)' : ' · pencatatan sales order di CRM gagal'}`,
      before: { pesanan: order.number || order.id, status: 'Dikirim' },
      after: { pesanan: order.number || order.id, status: 'Selesai', salesOrderCreated },
    });
    if (!salesOrderCreated) alert('Pesanan ditandai Selesai, tetapi pencatatan sales order di CRM gagal. Cek halaman Sales.');
  };

  const cancelOrder = order => {
    if (order.status === 'Selesai' || order.status === 'Dibatalkan') return;
    if (!window.confirm(`Batalkan pesanan ${order.number || order.id}?${order.status === 'Dibayar' ? ' Stok akan dikembalikan dan transaksi terkait ditandai dibatalkan.' : ''}`)) return;
    let next = orders;
    if (order.status === 'Dibayar' && order.stockApplied) {
      // Kembalikan stok lewat applyStockChanges (move + entri audit 'batal'
      // per produk) — SEBELUMNYA langsung map products tanpa jejak apa pun.
      const db = loadDB();
      const afterStock = applyStockChanges(db, (order.items || []).map(i => ({
        productId: i.id, ...(i.variantId ? { variantId: i.variantId, variantName: i.variantName || '' } : {}), qty: i.qty, type: 'adjustment', ref: order.number || order.id,
        auditAction: 'batal', auditEntity: 'pesanan-online', auditEntityId: order.id,
      })));
      const txs = (db.txs || []).map(t => (t.onlineOrderId === order.id ? { ...t, status: 'dibatalkan' } : t));
      // applyStockChanges menulis move lewat setStore (DB segar); gabungkan
      // move terbaru supaya saveDB berikut tidak menimpa snapshot basi.
      saveDB({ ...db, products: afterStock.products, txs, tk_stock_moves: getStockMoves() });
    }
    next = next.map(o => (o.id === order.id ? { ...o, status: 'Dibatalkan', stockApplied: false, cancelledAt: new Date().toISOString() } : o));
    persist(next);
    logAction({
      action: 'batal', entity: 'pesanan-online', entityId: order.id,
      detail: `Pesanan online ${order.number || order.id} (${order.customerName || '—'}) dibatalkan${order.status === 'Dibayar' && order.stockApplied ? ' · stok dikembalikan' : ''}`,
      before: { pesanan: order.number || order.id, status: order.status },
      after: { pesanan: order.number || order.id, status: 'Dibatalkan', stokDikembalikan: !!(order.status === 'Dibayar' && order.stockApplied) },
    });
  };

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Pesanan Online</h1>
        <p className="text-sm text-muted-foreground">
          Pesanan dari toko online (/), bukan transaksi kasir. Stok baru berkurang saat pesanan ditandai Dibayar,
          dan pesanan yang Selesai tercatat sebagai sales order (sumber: online).
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        {['Semua', ...STATUSES].map(s => (
          <button key={s} onClick={() => setFilter(s)} className={`card p-3 text-left ${filter === s ? 'ring-2 ring-primary' : ''}`}>
            <div className="text-[11px] font-semibold text-muted-foreground">{s}</div>
            <div className="font-display font-semibold text-lg mt-0.5">{counts[s] || 0}</div>
          </button>
        ))}
      </div>
      <p className="text-sm text-muted-foreground -mt-3">Nilai pesanan aktif (belum selesai / belum dibatalkan): <strong className="text-foreground">{rp(activeValue)}</strong></p>

      <Card className="card">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><Package className="w-4 h-4" /> Daftar Pesanan</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="relative mt-5 mb-5">
            <Input placeholder="Cari nomor pesanan / nama / HP…" value={query} onChange={e => setQuery(e.target.value)} className="h-11 text-sm pl-4 pr-12 rounded-xl" />
            <Button variant="ghost" size="icon" onClick={() => setScanning(true)} className="absolute right-1.5 top-1/2 -translate-y-1/2 h-9 w-9 rounded-lg text-slate-500 hover:text-blue-600" title="Scan Barcode" aria-label="Scan barcode">
              <ScanBarcode className="w-5 h-5" />
            </Button>
          </div>
          {scanning && (
            <BarcodeScannerModal onScan={handleScan} onClose={() => setScanning(false)} />
          )}
          {filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground">Belum ada pesanan online{filter !== 'Semua' ? ` dengan status ${filter}` : ''}. Pesanan baru muncul di sini setelah pelanggan checkout di /.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Pesanan</TableHead>
                  <TableHead>Pelanggan</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-center">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map(o => (
                  <React.Fragment key={o.id}>
                    <TableRow>
                      <TableCell>
                        <Button variant="link" onClick={() => setExpandedId(expandedId === o.id ? null : o.id)} className="font-mono text-xs font-semibold p-0 h-auto">
                          {o.number || o.id}
                        </Button>
                        <br /><span className="text-xs text-muted-foreground">{o.createdAt ? new Date(o.createdAt).toLocaleString('id-ID') : ''}</span>
                      </TableCell>
                      <TableCell className="font-medium">{o.customerName}<br /><span className="text-xs text-muted-foreground">{o.phone}</span></TableCell>
                      <TableCell><Badge variant={statusVariant(o.status)}>{o.status}</Badge>{o.resi && <div className="text-xs text-muted-foreground mt-1">Resi: {o.resi}</div>}</TableCell>
                      <TableCell className="text-right font-semibold">{rp(o.total || 0)}</TableCell>
                      <TableCell className="text-center space-x-2 whitespace-nowrap">
                        {o.status === 'Menunggu Bayar' && (
                          <Button size="sm" onClick={() => markPaid(o)}><Banknote className="w-4 h-4 mr-1" /> Tandai Bayar</Button>
                        )}
                        {o.status === 'Dikirim' && (
                          <Button size="sm" onClick={() => markDone(o)}><CheckCircle2 className="w-4 h-4 mr-1" /> Selesai</Button>
                        )}
                        {(o.status === 'Menunggu Bayar' || o.status === 'Dibayar') && (
                          <Button size="sm" variant="outline" onClick={() => cancelOrder(o)}><XCircle className="w-4 h-4 mr-1" /> Batalkan</Button>
                        )}
                      </TableCell>
                    </TableRow>
                    {expandedId === o.id && (
                      <TableRow>
                        <TableCell colSpan={5} className="bg-slate-50">
                          <div className="grid sm:grid-cols-2 gap-4 text-sm py-2">
                            <div>
                              <p className="font-semibold mb-1">Item pesanan</p>
                              {(o.items || []).map((i, idx) => (
                                <div key={idx} className="flex justify-between text-[13px] py-0.5">
                                  <span>{i.qty} × {lineName(i.name, i.variantName)}</span><span>Rp{((i.price || 0) * i.qty).toLocaleString('id-ID')}</span>
                                </div>
                              ))}
                              <div className="border-t mt-2 pt-2 space-y-0.5 text-[13px]">
                                <div className="flex justify-between"><span>Subtotal</span><span>Rp{(o.subtotal || 0).toLocaleString('id-ID')}</span></div>
                                {(o.discount || 0) > 0 && <div className="flex justify-between text-emerald-700"><span>Diskon{o.couponCode ? ` (${o.couponCode})` : ''}</span><span>− Rp{(o.discount || 0).toLocaleString('id-ID')}</span></div>}
                                <div className="flex justify-between"><span>Ongkir ({o.courierName || '-'})</span><span>Rp{(o.shippingCost || 0).toLocaleString('id-ID')}</span></div>
                                <div className="flex justify-between font-semibold"><span>Total</span><span>{rp(o.total || 0)}</span></div>
                              </div>
                            </div>
                            <div className="space-y-1 text-[13px]">
                              <p><span className="font-semibold">Alamat:</span> {o.address || '— (ambil di toko)'}</p>
                              <p><span className="font-semibold">Pembayaran:</span> {o.paymentMethod || '-'}</p>
                              <p><span className="font-semibold">Kurir:</span> {o.courierName || '-'}</p>
                              {o.txId && <p><span className="font-semibold">Transaksi penjualan:</span> <span className="font-mono text-xs">{o.txId}</span></p>}
                              {o.salesOrderCreated === false && o.status === 'Selesai' && <p className="text-amber-700">Pencatatan sales order di CRM gagal saat penyelesaian.</p>}
                              {o.status === 'Dibayar' && (
                                <div className="flex flex-wrap gap-2 pt-2">
                                  <Input className="flex-1 min-w-[160px]" placeholder="Nomor resi pengiriman" value={resiInput} onChange={e => setResiInput(e.target.value)} />
                                  <Button size="sm" onClick={() => markShipped(o)}><Truck className="w-4 h-4 mr-1" /> Tandai Kirim</Button>
                                </div>
                              )}
                            </div>
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </React.Fragment>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
