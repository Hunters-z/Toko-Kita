import React from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { loadDB, rp } from '../lib/store';
import { getLowStock, getOutOfStock } from '../lib/stock';
import { AlertTriangle, Truck, ShoppingBag } from 'lucide-react';
import { Badge } from '../components/ui/badge';

// Halaman BACA-SAJA: angka & tabel dari data nyata di DB utama
// (pembelian + inventori). Bukan dari seed terpisah, bukan angka hardcode.
// Fitur lanjutan (buat PO, terima barang, dsb) milik halaman Pembelian.
export default function SupplyChain() {
  const db = loadDB();
  const purchases = [...(db.purchases || [])].reverse(); // terbaru dulu
  const lowAll = [...getOutOfStock(db.products), ...getLowStock(db.products)];
  const pending = purchases.filter(p => p.status !== 'Diterima').length;
  const totalNilai = purchases.reduce((s, p) => s + (p.total || 0), 0);
  const supplierName = id => db.suppliers.find(s => s.id === id)?.name || 'Umum';
  const productName = id => db.products.find(p => p.id === id)?.name || 'Produk';
  // Ringkasan isi PO: nama barang pertama + jumlah barang lain + total qty.
  const ringkasItems = items => {
    if (!items?.length) return '—';
    const pertama = `${productName(items[0].productId)} ×${items[0].qty}`;
    const lain = items.length - 1;
    return lain > 0 ? `${pertama} +${lain} barang` : pertama;
  };
  const totalQty = items => (items || []).reduce((s, i) => s + (i.qty || 0), 0);
  const fmtTanggal = iso => {
    const d = new Date(iso);
    return isNaN(d) ? '—' : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Supply Chain Management</h1>
        <p className="text-sm text-muted-foreground">Monitoring pembelian (PO) dan status pengiriman barang dari pemasok.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="card">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">PO Pending (Belum Diterima)</CardTitle>
            <Truck className="w-4 h-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold">{pending}</div>
            <p className="text-xs text-muted-foreground">dari {purchases.length} pembelian tercatat</p>
          </CardContent>
        </Card>
        <Card className="card">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-red-500">Low Stock Alert</CardTitle>
            <AlertTriangle className="w-4 h-4 text-red-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold">{lowAll.length}</div>
            <p className="text-xs text-muted-foreground">
              {lowAll.length === 0 ? 'Semua stok aman.' : `${lowAll.filter(p => p.stock === 0).length} habis · ${lowAll.filter(p => p.stock > 0).length} menipis`}
            </p>
          </CardContent>
        </Card>
        <Card className="card">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Total Nilai Pembelian</CardTitle>
            <ShoppingBag className="w-4 h-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold">{rp(totalNilai)}</div>
            <p className="text-xs text-muted-foreground">akumulasi semua pembelian</p>
          </CardContent>
        </Card>
      </div>

      <Card className="card">
        <CardHeader><CardTitle className="text-base">Status Pengadaan Barang</CardTitle></CardHeader>
        <CardContent>
          {purchases.length === 0 ? (
            <p className="text-sm text-muted-foreground">Belum ada pembelian. Buat pembelian di menu Pembelian. Pembelian otomatis tercatat di sini.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>PO ID</TableHead>
                  <TableHead>Pemasok</TableHead>
                  <TableHead>Barang</TableHead>
                  <TableHead>Jumlah</TableHead>
                  <TableHead className="text-right">Nilai</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Tanggal</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {purchases.map(p => (
                  <TableRow key={p.id}>
                    <TableCell className="font-mono text-xs">{p.id}</TableCell>
                    <TableCell>{supplierName(p.supplierId)}</TableCell>
                    <TableCell>{ringkasItems(p.items)}</TableCell>
                    <TableCell>{totalQty(p.items)}</TableCell>
                    <TableCell className="text-right">{rp(p.total)}</TableCell>
                    <TableCell><Badge variant={p.status === 'Diterima' ? 'default' : 'outline'}>{p.status}</Badge></TableCell>
                    <TableCell className="text-muted-foreground">{fmtTanggal(p.date)}</TableCell>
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
