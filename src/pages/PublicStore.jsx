import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { getStore, setStore } from '../lib/erpModulesStore';
import { nextNumber } from '../lib/crm.js';
import { getWebsiteSettings } from '../lib/websiteSettings';
import { recordClick } from '../lib/marketing';
import { loadDB, effPrice } from '../lib/store.js';
import { ShoppingBag, ShoppingCart, CheckCircle2, Phone, Truck, Tag, Store } from 'lucide-react';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'

const PAYMENT_METHODS = [
  { id: 'COD', label: 'COD (bayar di tempat)' },
  { id: 'Transfer', label: 'Transfer bank' },
  { id: 'QRIS', label: 'QRIS' },
];
const ONLINE_ORDERS_KEY = 'tk_online_orders';
const ABANDONED_CARTS_KEY = 'tk_abandoned_carts';

// Kupon dibaca dari key tk_coupons (milik pekerja POS — file ini hanya membaca).
// Bentuk yang dikenali (defensif terhadap variasi nama field):
// { code, type: 'persen'|'nominal', value, active, validFrom, validUntil, maxUses, usedCount }
function findCoupon(code) {
  const list = getStore('tk_coupons', []);
  if (!Array.isArray(list)) return null;
  const wanted = String(code || '').trim().toLowerCase();
  if (!wanted) return null;
  return list.find(c => String(c.code || '').trim().toLowerCase() === wanted) || null;
}

function validateCoupon(coupon, subtotal) {
  if (!coupon) return { ok: false, message: 'Kode kupon tidak ditemukan.' };
  if (coupon.active === false) return { ok: false, message: 'Kupon sudah tidak aktif.' };
  const now = new Date();
  const from = coupon.validFrom || coupon.startDate;
  const until = coupon.validUntil || coupon.endDate;
  if (from && new Date(from) > now) return { ok: false, message: 'Kupon belum berlaku.' };
  if (until && new Date(until) < now) return { ok: false, message: 'Kupon sudah kedaluwarsa.' };
  if (coupon.maxUses != null && (coupon.usedCount || 0) >= coupon.maxUses) return { ok: false, message: 'Kupon sudah mencapai batas pemakaian.' };
  const type = String(coupon.type || '').toLowerCase();
  let discount = 0;
  if (type === 'persen' || type === 'percent' || type === '%') discount = Math.round(subtotal * (Number(coupon.value) || 0) / 100);
  else discount = Math.round(Number(coupon.value) || 0);
  discount = Math.max(0, Math.min(discount, subtotal));
  if (discount <= 0) return { ok: false, message: 'Kupon ini tidak memberi potongan untuk belanja ini.' };
  return { ok: true, discount, coupon };
}

export default function PublicStore() {
  const [website, setWebsite] = useState(() => getWebsiteSettings());
  const [products, setProducts] = useState([]);
  const [txs, setTxs] = useState([]);
  const [cart, setCart] = useState([]);
  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [buyerAddress, setBuyerAddress] = useState('');
  const [courierId, setCourierId] = useState('ambil');
  const [paymentMethod, setPaymentMethod] = useState('COD');
  const [couponCode, setCouponCode] = useState('');
  const [coupon, setCoupon] = useState(null);
  const [couponMsg, setCouponMsg] = useState('');
  const [orderResult, setOrderResult] = useState(null);
  // Self-order meja (mode cafe): /belanja?meja=<id> — pesanan ditandai mejanya.
  const [table, setTable] = useState(null);

  // Ref agar listener beforeunload selalu membaca keranjang terbaru.
  const cartRef = useRef(cart);
  cartRef.current = cart;
  const buyerRef = useRef({ name: buyerName, phone: buyerPhone });
  buyerRef.current = { name: buyerName, phone: buyerPhone };

  useEffect(() => {
    setWebsite(getWebsiteSettings());
    const db = loadDB();
    setProducts(db.products || []);
    setTxs(db.txs || []);
    // Tracking klik kampanye: tautan berisi ?ref=<kode kampanye>.
    const ref = new URLSearchParams(window.location.search).get('ref');
    if (ref) recordClick(ref);
    // QR meja: ?meja=<id meja> — kenali mejanya dari db.tables.
    const mejaParam = new URLSearchParams(window.location.search).get('meja');
    if (mejaParam) {
      const t = (db.tables || []).find(x => x.id === mejaParam) || null;
      if (t) { setTable(t); setCourierId('ambil'); }
    }
    document.title = getWebsiteSettings().seoTitle || getWebsiteSettings().storeName || 'Toko Kita';
  }, []);

  // Keranjang terbengkalai: saat pengunjung menutup / meninggalkan halaman
  // dengan isi keranjang, simpan ke tk_abandoned_carts (satu draf per sesi).
  useEffect(() => {
    const saveAbandoned = () => {
      const items = cartRef.current;
      if (!items.length) return;
      const list = getStore(ABANDONED_CARTS_KEY, []);
      const draftId = sessionStorage.getItem('tk_abandoned_draft_id');
      const entry = {
        id: draftId || `AC-${Date.now()}`,
        customerName: buyerRef.current.name || '',
        phone: buyerRef.current.phone || '',
        items: items.map(i => ({ id: i.id, name: i.name, price: i.price, qty: i.qty })),
        subtotal: items.reduce((s, i) => s + i.price * i.qty, 0),
        createdAt: new Date().toISOString(),
        followedUp: false,
        source: 'toko online',
      };
      const next = draftId
        ? (list.some(a => a.id === draftId)
          ? list.map(a => (a.id === draftId ? { ...entry, followedUp: a.followedUp || false, createdAt: a.createdAt } : a))
          : [...list, entry])
        : [...list, entry];
      setStore(ABANDONED_CARTS_KEY, next);
      if (!draftId) sessionStorage.setItem('tk_abandoned_draft_id', entry.id);
    };
    window.addEventListener('beforeunload', saveAbandoned);
    return () => {
      window.removeEventListener('beforeunload', saveAbandoned);
      saveAbandoned(); // juga saat komponen dilepas (pindah halaman di aplikasi)
    };
  }, []);

  const subtotal = cart.reduce((s, i) => s + i.price * i.qty, 0);
  const discount = coupon ? coupon.discount : 0;
  const couriers = website.couriers || [];
  const selectedCourier = courierId === 'ambil'
    ? { id: 'ambil', name: 'Ambil di toko', cost: 0 }
    : couriers.find(c => c.id === courierId) || { id: courierId, name: 'Kurir', cost: 0 };
  const shippingCost = courierId === 'ambil' ? 0 : (selectedCourier.cost || 0);
  const total = Math.max(0, subtotal - discount + shippingCost);

  const addToCart = (p) => {
    const existing = cart.find(item => item.id === p.id);
    if (existing) {
      if (existing.qty >= p.stock) { alert('Stok tidak cukup!'); return; }
      setCart(cart.map(item => item.id === p.id ? { ...item, qty: item.qty + 1 } : item));
    } else {
      setCart([...cart, { id: p.id, name: p.name, price: effPrice(p), qty: 1, stock: p.stock }]);
    }
  };

  const changeQty = (id, delta) => {
    setCart(cart.map(item => {
      if (item.id !== id) return item;
      const next = item.qty + delta;
      if (next <= 0) return item;
      const p = products.find(x => x.id === id);
      if (p && next > p.stock) { alert('Stok tidak cukup!'); return item; }
      return { ...item, qty: next };
    }));
  };

  const removeFromCart = (id) => setCart(cart.filter(item => item.id !== id));

  const applyCoupon = () => {
    const result = validateCoupon(findCoupon(couponCode), subtotal);
    if (!result.ok) { setCoupon(null); setCouponMsg(result.message); return; }
    setCoupon({ code: result.coupon.code, discount: result.discount });
    setCouponMsg(`Kupon dipakai: potongan Rp${result.discount.toLocaleString('id-ID')}.`);
  };

  // "Sering dibeli bersama": dari riwayat transaksi nyata — produk yang
  // paling sering muncul dalam transaksi yang sama dengan isi keranjang.
  // Bila belum ada riwayat yang cocok, bagian ini tidak ditampilkan.
  const crossSell = useMemo(() => {
    if (cart.length === 0 || txs.length === 0) return [];
    const cartIds = new Set(cart.map(i => i.id));
    const counts = {};
    txs.forEach(t => {
      // Item transaksi POS memakai `productId`, pesanan online memakai `id` —
      // baca keduanya supaya riwayat POS ikut dihitung cross-sell-nya.
      const ids = (t.items || []).map(i => i.productId ?? i.id).filter(Boolean);
      if (!ids.some(id => cartIds.has(id))) return;
      ids.forEach(id => { if (!cartIds.has(id)) counts[id] = (counts[id] || 0) + 1; });
    });
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([id]) => products.find(p => p.id === id))
      .filter(p => p && p.stock > 0);
  }, [cart, txs, products]);

  const checkout = () => {
    if (!buyerName.trim() || !buyerPhone.trim()) { alert('Mohon isi nama dan nomor HP Anda.'); return; }
    if (!buyerAddress.trim() && courierId !== 'ambil') { alert('Mohon isi alamat pengiriman.'); return; }
    if (cart.length === 0) { alert('Keranjang masih kosong.'); return; }

    const order = {
      id: `ONL-${Date.now().toString(36).toUpperCase()}`,
      // Nomor dari counter persisten per tanggal (bukan panjang array):
      // tidak dipakai ulang setelah hapus/restore (2026-11-29, N5).
      number: nextNumber(`ONL-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}`, getStore(ONLINE_ORDERS_KEY, []), 3),
      customerName: buyerName.trim(),
      phone: buyerPhone.trim(),
      address: buyerAddress.trim(),
      items: cart.map(i => ({ id: i.id, name: i.name, price: i.price, qty: i.qty })),
      subtotal,
      shippingCost,
      discount,
      total,
      couponCode: coupon ? coupon.code : '',
      courierId: selectedCourier.id,
      courierName: selectedCourier.name,
      status: 'Menunggu Bayar',
      paymentMethod,
      tableId: table ? table.id : null,
      tableName: table ? table.name : null,
      createdAt: new Date().toISOString(),
    };
    setStore(ONLINE_ORDERS_KEY, [order, ...getStore(ONLINE_ORDERS_KEY, [])]);

    // Keranjang ini jadi pesanan — hapus draf keranjang terbengkalainya.
    const draftId = sessionStorage.getItem('tk_abandoned_draft_id');
    if (draftId) {
      setStore(ABANDONED_CARTS_KEY, getStore(ABANDONED_CARTS_KEY, []).filter(a => a.id !== draftId));
      sessionStorage.removeItem('tk_abandoned_draft_id');
    }

    setOrderResult(order);
    setCart([]);
    setCoupon(null);
    setCouponCode('');
    setCouponMsg('');
  };

  if (orderResult) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center p-6 text-center">
        <Card className="w-full max-w-md border-green-200 bg-white shadow-sm">
          <CardContent className="pt-6">
            <CheckCircle2 className="w-16 h-16 text-green-500 mx-auto mb-4" />
            <h1 className="text-2xl font-bold tracking-tight text-gray-900">Pesanan Diterima!</h1>
            {orderResult.tableName && <p className="text-sm font-bold text-orange-600 mt-1">Pesanan untuk {orderResult.tableName} — makan di tempat</p>}
            <p className="text-muted-foreground mt-2 text-sm">
              Nomor Pesanan: <span className="font-mono font-bold text-gray-900">{orderResult.number}</span><br />
              Status: <span className="font-bold text-amber-600">Menunggu Bayar</span><br />
              Total: <span className="font-bold text-gray-900">Rp{orderResult.total.toLocaleString('id-ID')}</span>
              {orderResult.shippingCost > 0 && <><br />Termasuk ongkir {orderResult.courierName}: Rp{orderResult.shippingCost.toLocaleString('id-ID')}</>}
            </p>
            <p className="text-xs text-muted-foreground mt-3">
              {orderResult.paymentMethod === 'COD'
                ? 'Pembayaran COD: bayar saat pesanan diterima.'
                : orderResult.paymentMethod === 'Transfer'
                  ? 'Pembayaran dicatat sebagai Transfer. Admin akan mengonfirmasi pembayaran Anda sebelum pesanan dikirim. Tidak ada payment gateway otomatis.'
                  : 'Pembayaran dicatat sebagai QRIS. Admin akan mengonfirmasi pembayaran Anda sebelum pesanan dikirim. Tidak ada payment gateway otomatis.'}
            </p>
            <div className="mt-6">
              <Button onClick={() => window.location.reload()} variant="outline" className="w-full">Belanja Lagi</Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const storeName = website.storeName || 'Toko Kita';
  const featured = (website.featuredProductIds || [])
    .map(id => products.find(p => p.id === id))
    .filter(p => p && p.stock > 0);
  const regularProducts = products.filter(p => p.stock > 0 && !(website.featuredProductIds || []).includes(p.id));

  if (!website.isOnlineStoreActive) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center p-6 text-center">
        <Card className="w-full max-w-md bg-white shadow-sm">
          <CardContent className="pt-6">
            <Store className="w-12 h-12 text-gray-400 mx-auto mb-4" />
            <h1 className="text-2xl font-bold text-gray-900">{storeName}</h1>
            <p className="text-muted-foreground mt-2 text-sm">Toko online sedang tidak aktif. Silakan kembali lagi nanti{website.openingHours ? `. Jam buka: ${website.openingHours}` : '.'}{website.contactPhone ? ` Hubungi kami via WhatsApp: ${website.contactPhone}.` : ''}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      {/* Hero */}
      <div className="bg-white border-b">
        <div className="max-w-6xl mx-auto p-8">
          {website.heroImageUrl && (
            <img src={website.heroImageUrl} alt="" className="w-full max-h-56 object-cover rounded-xl mb-4" onError={e => { e.currentTarget.style.display = 'none'; }} />
          )}
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-orange-500 text-white flex items-center justify-center font-black text-lg">{(storeName[0] || 'T').toUpperCase()}</div>
            <h1 className="text-3xl font-black tracking-tighter text-gray-900">{website.heroTitle || storeName}</h1>
          </div>
          <p className="text-gray-600">{website.heroSubtitle || 'Belanja kebutuhan harian jadi lebih gampang.'}</p>
          {table && (
            <div className="mt-3 bg-orange-50 border border-orange-200 rounded-xl px-4 py-3">
              <p className="text-sm font-bold text-orange-700">Pesanan untuk {table.name} — makan di tempat</p>
              <p className="text-xs text-orange-600">Pesan dari meja, bayar di kasir atau sesuai arahan pelayan. Pesanan langsung masuk ke dapur setelah dibayar.</p>
            </div>
          )}
          <p className="text-xs text-gray-500 mt-1">
            {website.contactPhone ? `WhatsApp: ${website.contactPhone}` : ''}
            {website.openingHours ? ` · Jam buka: ${website.openingHours}` : ''}
          </p>
          <p className="text-xs mt-2"><a href="/" className="text-orange-600 hover:underline font-semibold">← Masuk Admin</a></p>
        </div>
      </div>

      {website.promoBannerActive && website.promoBanner && (
        <div className="bg-amber-100 border-b border-amber-200">
          <div className="max-w-6xl mx-auto px-6 py-2.5 text-sm font-semibold text-amber-800 text-center">{website.promoBanner}</div>
        </div>
      )}

      <div className="max-w-6xl mx-auto p-6 space-y-8">
        {/* Produk unggulan */}
        {featured.length > 0 && (
          <div>
            <h2 className="text-lg font-bold text-gray-900 mb-4">Produk Unggulan</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {featured.map(p => (
                <Card key={p.id} className="bg-white shadow-sm border-amber-200">
                  <CardHeader className="p-4 pb-2">
                    <CardTitle className="text-sm font-bold line-clamp-2">{p.name}</CardTitle>
                  </CardHeader>
                  <CardContent className="p-4 pt-2">
                    <div className="text-orange-500 font-black text-lg">Rp{effPrice(p).toLocaleString('id-ID')}{p.discount > 0 && <s className="text-gray-400 font-semibold text-sm ml-2">Rp{p.price.toLocaleString('id-ID')}</s>}</div>
                    <div className="text-[10px] text-gray-500 uppercase font-semibold mb-4">Stok: {p.stock} tersedia</div>
                    <Button size="sm" className="w-full bg-gray-900 hover:bg-orange-500 transition-colors" onClick={() => addToCart(p)}>
                      <ShoppingCart className="w-3.5 h-3.5 mr-1.5" /> Keranjang
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        )}

        {/* Katalog */}
        <div>
          <h2 className="text-lg font-bold text-gray-900 mb-4">Katalog Produk</h2>
          {regularProducts.length === 0 && featured.length === 0
            ? <p className="text-gray-500 text-sm">Belum ada produk yang tersedia.</p>
            : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {regularProducts.map(p => (
                  <Card key={p.id} className="bg-white shadow-sm border-gray-200">
                    <CardHeader className="p-4 pb-2">
                      <CardTitle className="text-sm font-bold line-clamp-2">{p.name}</CardTitle>
                    </CardHeader>
                    <CardContent className="p-4 pt-2">
                      <div className="text-orange-500 font-black text-lg">Rp{effPrice(p).toLocaleString('id-ID')}{p.discount > 0 && <s className="text-gray-400 font-semibold text-sm ml-2">Rp{p.price.toLocaleString('id-ID')}</s>}</div>
                      <div className="text-[10px] text-gray-500 uppercase font-semibold mb-4">Stok: {p.stock} tersedia</div>
                      <Button size="sm" className="w-full bg-gray-900 hover:bg-orange-500 transition-colors" onClick={() => addToCart(p)}>
                        <ShoppingCart className="w-3.5 h-3.5 mr-1.5" /> Keranjang
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
        </div>

        {/* Sering dibeli bersama — hanya tampil bila ada riwayat transaksi */}
        {crossSell.length > 0 && (
          <div>
            <h2 className="text-lg font-bold text-gray-900 mb-1">Sering dibeli bersama</h2>
            <p className="text-xs text-gray-500 mb-4">Berdasarkan riwayat transaksi toko ini.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {crossSell.map(p => (
                <Card key={p.id} className="bg-white shadow-sm border-gray-200">
                  <CardHeader className="p-4 pb-2">
                    <CardTitle className="text-sm font-bold line-clamp-2">{p.name}</CardTitle>
                  </CardHeader>
                  <CardContent className="p-4 pt-2">
                    <div className="text-orange-500 font-black text-lg">Rp{effPrice(p).toLocaleString('id-ID')}{p.discount > 0 && <s className="text-gray-400 font-semibold text-sm ml-2">Rp{p.price.toLocaleString('id-ID')}</s>}</div>
                    <div className="text-[10px] text-gray-500 uppercase font-semibold mb-4">Stok: {p.stock} tersedia</div>
                    <Button size="sm" variant="outline" className="w-full" onClick={() => addToCart(p)}>
                      <ShoppingCart className="w-3.5 h-3.5 mr-1.5" /> Tambah
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        )}

        {/* Cart Section */}
        {cart.length > 0 && (
          <Card className="bg-white shadow-sm border-gray-200">
            <CardHeader className="p-5">
              <CardTitle className="flex items-center gap-2 font-bold text-lg"><ShoppingBag className="w-5 h-5 text-orange-500" /> Keranjang Belanja</CardTitle>
            </CardHeader>
            <CardContent className="p-5 space-y-6">
              <div className="space-y-3">
                {cart.map(item => (
                  <div key={item.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-xl border">
                    <div>
                      <p className="font-bold text-sm">{item.name}</p>
                      <p className="text-xs text-gray-500">{item.qty} x Rp{item.price.toLocaleString('id-ID')}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="flex items-center gap-1">
                        <Button variant="outline" size="icon" onClick={() => changeQty(item.id, -1)} className="h-7 w-7 font-bold">−</Button>
                        <span className="w-6 text-center text-sm font-bold">{item.qty}</span>
                        <Button variant="outline" size="icon" onClick={() => changeQty(item.id, 1)} className="h-7 w-7 font-bold">+</Button>
                      </div>
                      <span className="font-black text-sm">Rp{(item.price * item.qty).toLocaleString('id-ID')}</span>
                      <Button variant="link" onClick={() => removeFromCart(item.id)} className="text-red-500 text-xs font-bold uppercase p-0 h-auto">Hapus</Button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="border-t pt-4 space-y-4">
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <Input placeholder="Nama Pelanggan" value={buyerName} onChange={e => setBuyerName(e.target.value)} className="bg-gray-50 border-gray-200" />
                    <div className="relative">
                      <Phone className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <Input placeholder="No. WhatsApp (08xx...)" value={buyerPhone} onChange={e => setBuyerPhone(e.target.value)} className="bg-gray-50 border-gray-200 pl-9" />
                    </div>
                  </div>
                  <Input placeholder="Alamat pengiriman (wajib bila dikirim kurir)" value={buyerAddress} onChange={e => setBuyerAddress(e.target.value)} className="bg-gray-50 border-gray-200" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground uppercase flex items-center gap-1"><Truck className="w-3.5 h-3.5" /> Pengiriman</label>
                    <Select value={courierId} onValueChange={v => setCourierId(v)} disabled={!!table}>
                      <SelectTrigger className="mt-1"><SelectValue placeholder="Pilih" /></SelectTrigger>
                      <SelectContent>
                      <SelectItem value="ambil">Ambil di toko (gratis)</SelectItem>
                        {couriers.map(c => (
                          <SelectItem key={c.id} value={c.id}>{c.name} — Rp{(c.cost || 0).toLocaleString('id-ID')}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {couriers.length === 0 && <p className="text-xs text-muted-foreground mt-1">Belum ada kurir yang diatur toko.</p>}
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground uppercase">Pembayaran</label>
                    <Select value={paymentMethod} onValueChange={v => setPaymentMethod(v)}>
                      <SelectTrigger className="mt-1"><SelectValue placeholder="Pilih" /></SelectTrigger>
                      <SelectContent>
                      {PAYMENT_METHODS.map(m => <SelectItem key={m.id} value={m.id}>{m.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground mt-1">Pembayaran hanya dicatat. Tidak ada payment gateway otomatis.</p>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-muted-foreground uppercase flex items-center gap-1"><Tag className="w-3.5 h-3.5" /> Kode kupon</label>
                  <div className="flex gap-2 mt-1">
                    <Input placeholder="Masukkan kode kupon (bila ada)" value={couponCode} onChange={e => setCouponCode(e.target.value)} className="bg-gray-50 border-gray-200" />
                    <Button variant="outline" onClick={applyCoupon}>Pakai</Button>
                  </div>
                  {couponMsg && <p className={`text-xs mt-1 ${coupon ? 'text-green-700' : 'text-red-600'}`}>{couponMsg}</p>}
                </div>

                <div className="space-y-1 text-sm border-t pt-3">
                  <div className="flex justify-between"><span className="text-gray-500">Subtotal</span><span>Rp{subtotal.toLocaleString('id-ID')}</span></div>
                  {discount > 0 && <div className="flex justify-between text-green-700"><span>Diskon kupon{coupon ? ` (${coupon.code})` : ''}</span><span>− Rp{discount.toLocaleString('id-ID')}</span></div>}
                  <div className="flex justify-between"><span className="text-gray-500">Ongkir ({selectedCourier.name})</span><span>{shippingCost === 0 ? 'Gratis' : `Rp${shippingCost.toLocaleString('id-ID')}`}</span></div>
                  <div className="flex justify-between items-center pt-1">
                    <span className="text-gray-500 font-medium">Total Belanja</span>
                    <span className="font-black text-xl text-gray-900">Rp{total.toLocaleString('id-ID')}</span>
                  </div>
                </div>
                <Button className="w-full bg-orange-500 hover:bg-orange-600 h-12 text-base shadow-lg shadow-orange-500/20" onClick={checkout}>
                  Buat Pesanan
                </Button>
                <p className="text-xs text-muted-foreground text-center">Pesanan dibuat dengan status “Menunggu Bayar”. Stok baru berkurang setelah admin menandai pesanan Dibayar.</p>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
