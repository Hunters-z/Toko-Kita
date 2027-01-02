import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '../components/ui/sheet';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { toast } from '@/components/ui/use-toast.jsx';
import { getTheme, applyTheme, gantiTemaDenganReveal } from '../lib/theme.js';
import InstallPwaButton from '../components/InstallPwaButton.jsx';
import TourPeran from '../components/Tour.jsx';
import { t, getLang, productDescription } from '../lib/storefront-i18n.js';
import { getStore, setStore } from '../lib/erpModulesStore';
import { nextNumber } from '../lib/crm.js';
import { getWebsiteSettings, activePromoBanners } from '../lib/websiteSettings';
import PromoBannerCarousel from '../components/PromoBannerCarousel.jsx';
import { recordClick } from '../lib/marketing';
import { kanonisHp, formatHpGrup, hpValid } from '../lib/formFormat.js';
import { loadDB, effPrice } from '../lib/store.js';
import { variantsOf, variantById, productStock, variantPriceRange, cartLineKey, lineName, tanpaStok } from '../lib/variants.js';
import { productPhotoSrc } from '../lib/productPhoto.js';
import ProductPhoto from '../components/ProductPhoto.jsx';
import { ShoppingBag, ShoppingCart, CheckCircle2, Check, Loader2, Phone, Truck, Tag, Store, Search, Clock, Trash2, Plus, Minus, ArrowRight , Home, Sun, Moon, User, Banknote, CreditCard, QrCode, X, Eye, ZoomIn, ArrowUpDown } from 'lucide-react';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'

const ONLINE_ORDERS_KEY = 'tk_online_orders';
const ABANDONED_CARTS_KEY = 'tk_abandoned_carts';
// Keranjang pengunjung (2026-12-07): disimpan di localStorage agar tidak
// hilang saat halaman di-reload (temuan uji HP: tambah item -> reload ->
// keranjang kosong). Isi item sama seperti state keranjang:
// { id, name, price, qty, stock }. Terpisah dari tk_abandoned_carts
// (draf untuk tindak lanjut admin) — kunci ini HANYA untuk pulihkan
// keranjang pengunjung saat load.
const CART_KEY = 'tk_cart_v1';
function readCart() {
  try {
    const raw = localStorage.getItem(CART_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list
      .filter(i => i && typeof i.id === 'string' && Number.isFinite(Number(i.qty)) && Number(i.qty) > 0)
      .map(i => ({ id: i.id, ...(i.variantId ? { variantId: String(i.variantId), variantName: String(i.variantName || ''), ...(i.variantSku ? { variantSku: String(i.variantSku) } : {}) } : {}), name: String(i.name || ''), price: Math.max(0, Number(i.price) || 0), qty: Math.min(Math.floor(Number(i.qty)), 99), stock: Math.max(0, Number(i.stock) || 0) }));
  } catch { return []; }
}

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

function validateCoupon(coupon, subtotal, lang = 'id') {
  if (!coupon) return { ok: false, message: t(lang, 'couponNotFound') };
  if (coupon.active === false) return { ok: false, message: t(lang, 'couponInactive') };
  const now = new Date();
  const from = coupon.validFrom || coupon.startDate;
  const until = coupon.validUntil || coupon.endDate;
  if (from && new Date(from) > now) return { ok: false, message: t(lang, 'couponNotYet') };
  if (until && new Date(until) < now) return { ok: false, message: t(lang, 'couponExpired') };
  if (coupon.maxUses != null && (coupon.usedCount || 0) >= coupon.maxUses) return { ok: false, message: t(lang, 'couponMaxed') };
  const type = String(coupon.type || '').toLowerCase();
  let discount = 0;
  if (type === 'persen' || type === 'percent' || type === '%') discount = Math.round(subtotal * (Number(coupon.value) || 0) / 100);
  else discount = Math.round(Number(coupon.value) || 0);
  discount = Math.max(0, Math.min(discount, subtotal));
  if (discount <= 0) return { ok: false, message: t(lang, 'couponNoDiscount') };
  return { ok: true, discount, coupon };
}

// Latar datar untuk produk tanpa foto — netral slate/biru muda, dipilih
// deterministik dari id produk supaya satu produk selalu punya latar sama.
const NO_PHOTO_TONES = [
  'bg-blue-50 dark:bg-slate-800',
  'bg-slate-100 dark:bg-slate-800',
  'bg-slate-50 dark:bg-slate-900',
];
const toneFor = (p) => {
  const id = String(p?.id || p?.name || '');
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return NO_PHOTO_TONES[h % NO_PHOTO_TONES.length];
};

// Kartu produk gaya marketplace — bahasa visual referensi (biru-600 +
// netral slate): foto dominan object-cover + hover zoom, badge diskon %
// (hanya bila discount > 0, data nyata), harga efektif besar + coret,
// chip kategori (bila ada), "Terjual N" (hanya bila N hasil hitung nyata
// dari transaksi), indikator stok nyata, tombol Keranjang biru yang jelas.
// Produk tanpa foto: gradasi lembut + emoji besar, bukan abu polos.
// `sold` = total qty terjual (0 = tidak ditampilkan), `rank` = peringkat
// Terlaris (null = bukan kartu Terlaris).
// Klik kartu membuka Quick View (Dialog); tombol tambah tetap menambah 1.
function ProductCard({ p, onAdd, onQuickView, featured, sold = 0, rank = null, actionLabel = null, outline = false, lang = 'id' }) {
  const pVariants = variantsOf(p);
  const priceRange = variantPriceRange(p);
  const price = priceRange ? priceRange.min : effPrice(p);
  const pStock = productStock(p);
  const disc = (p.discount || 0) > 0;
  const low = !tanpaStok(p) && pStock <= (p.minStock ?? 5);
  const photo = productPhotoSrc(p);
  const desc = productDescription(p, lang);
  return (
    <Card
      onClick={() => onQuickView(p)}
      className={`group flex cursor-pointer flex-col overflow-hidden rounded-xl border-slate-200 bg-white shadow-sm transition-[color,background-color,border-color,opacity,transform,box-shadow] duration-[260ms] ease-premium hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0 hover:border-slate-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-slate-700 ${featured ? 'ring-2 ring-blue-600/60 dark:ring-blue-600/60' : ''}`}
    >
      {/* Area visual: foto produk bila ada (data URL di DB toko), gradasi + emoji besar bila tidak.
          Rasio 4:3 di HP supaya tombol Keranjang baris pertama naik ke atas lipatan (temuan uji #16:
          kartu aspect-square terlalu tinggi, tombol tertutup nav bawah); kotak penuh dari sm ke atas. */}
      <div className={`relative flex aspect-[4/3] items-center justify-center overflow-hidden sm:aspect-square ${photo ? 'bg-slate-100 dark:bg-slate-800' : toneFor(p)}`}>
        <ProductPhoto product={p}
          imgClassName="h-full w-full object-cover transition-transform duration-300 ease-premium group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
          fallbackClassName="text-7xl leading-none transition-transform duration-300 ease-premium group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100" />
        <div className="absolute left-2.5 top-2.5 flex flex-col items-start gap-1.5">
          {rank != null && <Badge className="bg-blue-600 text-white shadow-sm hover:bg-blue-600">#{rank} {t(lang, 'bestseller')}</Badge>}
          {disc && <Badge className="bg-blue-600 text-white shadow-sm hover:bg-blue-600">-{p.discount}%</Badge>}
        </div>
        {tanpaStok(p) ? <Badge className="absolute right-2.5 top-2.5 bg-emerald-600 text-white shadow-sm hover:bg-emerald-600">{lang === 'en' ? 'Made to order' : 'Dibuat saat dipesan'}</Badge> : low && <Badge variant="warning" className="absolute right-2.5 top-2.5 shadow-sm">{t(lang, 'lowStock')}</Badge>}
      </div>
      <CardHeader className="p-3 pb-1 sm:p-4 sm:pb-1">
        <CardTitle className="line-clamp-2 min-h-[2.1em] text-sm leading-snug group-hover:text-blue-600 dark:group-hover:text-blue-400">{p.name}</CardTitle>
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {p.category && <span className="inline-flex items-center rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">{p.category}</span>}
          {p.sku && <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">SKU: {p.sku}</span>}
          {pVariants.length > 0 && <span className="inline-flex items-center rounded-md bg-blue-600/10 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300">{pVariants.length} {lang === 'en' ? 'variants' : 'varian'}</span>}
        </div>
      </CardHeader>
      <CardContent className="flex-1 space-y-2 p-3 pt-1 sm:p-4 sm:pt-1">
        {desc && <p className="line-clamp-2 text-[12px] leading-relaxed text-slate-600 dark:text-slate-400">{desc}</p>}
        <div className="border-t border-slate-100 pt-2 dark:border-slate-800/80">
          {disc && <p className="text-[11px] text-slate-400 line-through">Rp{p.price.toLocaleString('id-ID')}</p>}
          <p className="whitespace-nowrap text-lg font-semibold tracking-tight text-slate-950 dark:text-white">{priceRange && priceRange.min !== priceRange.max ? `Rp${priceRange.min.toLocaleString('id-ID')} – Rp${priceRange.max.toLocaleString('id-ID')}` : `Rp${price.toLocaleString('id-ID')}`}</p>
          <p className="pt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {sold > 0 && <span className="font-medium text-slate-600 dark:text-slate-300">{t(lang, 'sold', { n: sold })}</span>}
            {sold > 0 && ' · '}
            {tanpaStok(p) ? (lang === 'en' ? 'Made fresh when you order' : 'Dibuat segar saat dipesan') : `${t(lang, 'remaining', { n: pStock })}${p.unit ? ` ${p.unit}` : ''}`}
          </p>
        </div>
      </CardContent>
      <CardFooter className="p-3 pt-0 sm:p-4 sm:pt-0">
        <Button
          size="sm"
          variant={outline ? 'outline' : 'default'}
          className={outline
            ? 'h-9 w-full'
            : 'h-9 w-full bg-blue-600 text-white hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-700'}
          onClick={(e) => { e.stopPropagation(); if (pVariants.length) onQuickView(p); else onAdd(p); }}
        >
          <Plus className="mr-1.5 h-4 w-4" /> {pVariants.length ? (lang === 'en' ? 'Choose variant' : 'Pilih varian') : (actionLabel ?? t(lang, 'cart'))}
        </Button>
      </CardFooter>
    </Card>
  );
}

export default function PublicStore() {
  const [website, setWebsite] = useState(() => getWebsiteSettings());
  // Logo usaha (2026-11-30): dari db.settings.logo; kosong = tile "tk".
  const [logo, setLogo] = useState('');
  const [products, setProducts] = useState([]);
  const [txs, setTxs] = useState([]);
  // Keranjang dipulihkan dari localStorage (tk_cart_v1) saat load.
  const [cart, setCart] = useState(() => readCart());
  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [buyerAddress, setBuyerAddress] = useState('');
  const [courierId, setCourierId] = useState('ambil');
  const [paymentMethod, setPaymentMethod] = useState('COD');
  const [couponCode, setCouponCode] = useState('');
  const [coupon, setCoupon] = useState(null);
  const [couponMsg, setCouponMsg] = useState('');
  // Validasi checkout per-field + anti klik dobel tombol Buat Pesanan.
  // buyerPhone menyimpan digit kanonis 08… (sama dengan server portal);
  // yang tampil di kolom berkelompok 0812-3456-7890.
  const [checkoutTersentuh, setCheckoutTersentuh] = useState({});
  const [checkoutState, setCheckoutState] = useState(''); // '' | 'proses' | 'sukses'
  const checkoutGuard = useRef(false);
  const [orderResult, setOrderResult] = useState(null);
  // Self-order meja (mode cafe): /?meja=<id> — pesanan ditandai mejanya.
  const [table, setTable] = useState(null);
  // Pencarian + chip filter katalog (hanya menyaring data produk yang
  // sudah dimuat — tanpa data atau logika baru).
  const [search, setSearch] = useState('');
  const [chip, setChip] = useState('semua');
  // Keranjang sebagai Sheet shadcn (slide-over kanan) — state UI saja.
  const [cartOpen, setCartOpen] = useState(false);
  // Urutkan katalog: 'default' (Unggulan dulu / urutan asli), 'terbaru'
  // (urutan penambahan — dibalik, karena produk tidak punya field tanggal),
  // 'harga-asc', 'harga-desc'. Semua dari field yang benar-benar ada.
  const [sortBy, setSortBy] = useState('default');
  // Menu urutkan (Radix Select, portal) tidak mengikuti scroll halaman —
  // temuan uji HP #9: opsi bisa terpotong di atas layar. Tutup menu begitu
  // halaman bergeser, supaya tidak ada opsi yang tak bisa diketuk.
  const [sortOpen, setSortOpen] = useState(false);
  useEffect(() => {
    if (!sortOpen) return;
    const close = () => setSortOpen(false);
    window.addEventListener('scroll', close, { capture: true, passive: true });
    return () => window.removeEventListener('scroll', close, { capture: true });
  }, [sortOpen]);
  // Header: pencarian mobile (expandable) + toggle tema (mekanisme aplikasi).
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [theme, setTheme] = useState(() => getTheme());
  // Bahasa toko (ID/EN) — tersimpan di localStorage (tk_lang).
  // Tanpa bahasa Arab (keputusan paduka 2026-12-09), jadi tidak ada RTL:
  // dir dokumen selalu 'ltr' (juga mereset bila dulu pernah tersimpan 'ar').
  const [lang] = useState(() => getLang()); // menu bahasa ada di dalam Akun Saya /pelanggan (2026-12-20), pilihan tk_lang berlaku di etalase
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = 'ltr';
  }, [lang]);
  // Quick View (Dialog): produk yang dibuka + jumlah yang dipilih.
  const [quickView, setQuickView] = useState(null);
  const [quickViewQty, setQuickViewQty] = useState(1);
  const [quickViewVariantId, setQuickViewVariantId] = useState('');
  // Zoom foto Quick View: hover (desktop) / ketuk (mobile). Satu foto saja.
  const [qvZoomed, setQvZoomed] = useState(false);
  const [qvZoomOrigin, setQvZoomOrigin] = useState({ x: 50, y: 50 });
  // Bottom nav mobile: tab aktif (tampilan saja).
  const [activeBottomTab, setActiveBottomTab] = useState('home');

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
    setLogo(db.settings?.logo || '');
    // Keranjang tersimpan: buang item yang produknya sudah tidak ada &
    // batasi qty ke stok saat ini (harga/nama ikut data produk terbaru).
    setCart(prev => prev
      .filter(i => (db.products || []).some(p => p.id === i.id))
      .map(i => {
        const p = (db.products || []).find(x => x.id === i.id);
        const pVars = variantsOf(p);
        if (pVars.length) {
          // Keranjang lama tanpa varian / varian sudah dihapus: buang
          // barisnya — varian tidak ditebak.
          const v = i.variantId ? variantById(p, i.variantId) : null;
          if (!v) return { ...i, qty: 0 };
          return { ...i, variantName: v.name, ...(v.sku ? { variantSku: v.sku } : {}), qty: tanpaStok(p) ? i.qty : Math.min(i.qty, v.stock), stock: tanpaStok(p) ? 9999 : v.stock, price: effPrice(p, v), name: p.name };
        }
        const { variantId, variantName, variantSku, ...rest } = i;
        return { ...rest, qty: tanpaStok(p) ? i.qty : Math.min(i.qty, productStock(p)), stock: tanpaStok(p) ? 9999 : productStock(p), price: effPrice(p), name: p.name };
      })
      .filter(i => i.qty > 0));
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

  // Simpan keranjang ke localStorage setiap kali berubah (termasuk saat
  // dikosongkan oleh checkout) — dibaca kembali oleh readCart() saat load.
  useEffect(() => {
    try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch { /* abaikan: mode privat / kuota penuh */ }
  }, [cart]);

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
        items: items.map(i => ({ id: i.id, ...(i.variantId ? { variantId: i.variantId, variantName: i.variantName || '' } : {}), name: i.name, price: i.price, qty: i.qty })),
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
    ? { id: 'ambil', name: t(lang, 'pickupName'), cost: 0 }
    : couriers.find(c => c.id === courierId) || { id: courierId, name: 'Kurir', cost: 0 };
  const shippingCost = courierId === 'ambil' ? 0 : (selectedCourier.cost || 0);
  const total = Math.max(0, subtotal - discount + shippingCost);
  const cartCount = cart.reduce((s, i) => s + i.qty, 0);

  const toggleTheme = (e) => {
    const next = theme === 'dark' ? 'light' : 'dark';
    gantiTemaDenganReveal(next, e, () => { applyTheme(next); setTheme(next); });
  };

  const openQuickView = (p) => {
    setQuickView(p); setQuickViewQty(1); setQvZoomed(false); setQvZoomOrigin({ x: 50, y: 50 });
    const vs = variantsOf(p);
    setQuickViewVariantId((tanpaStok(p) ? vs[0] : (vs.find(v => v.stock > 0) || vs[0]))?.id || '');
  };

  const addToCart = (p, variant = null) => {
    if (variantsOf(p).length && !variant) { openQuickView(p); return; }
    const stok = tanpaStok(p) ? Infinity : (variant ? variant.stock : productStock(p));
    const key = cartLineKey(p.id, variant?.id);
    const existing = cart.find(item => cartLineKey(item.id, item.variantId) === key);
    if (existing) {
      if (existing.qty >= stok) { toast({ title: t(lang, 'stockInsufficient'), variant: 'destructive' }); return; }
      setCart(cart.map(item => cartLineKey(item.id, item.variantId) === key ? { ...item, qty: item.qty + 1 } : item));
    } else {
      setCart([...cart, { id: p.id, ...(variant ? { variantId: variant.id, variantName: variant.name, ...(variant.sku ? { variantSku: variant.sku } : {}) } : {}), name: p.name, price: effPrice(p, variant), qty: 1, stock: stok === Infinity ? 9999 : stok }]);
    }
    toast({ title: t(lang, 'addedToCart', { name: lineName(p.name, variant?.name) }) });
  };

  // Tambah dari Quick View dengan jumlah pilihan — aturan stok sama seperti
  // addToCart (tidak boleh melebihi stok).
  const addToCartQty = (p, qty, variant = null) => {
    if (variantsOf(p).length && !variant) { toast({ title: lang === 'en' ? 'Choose a variant first' : 'Pilih varian dulu', variant: 'destructive' }); return; }
    const stok = tanpaStok(p) ? Infinity : (variant ? variant.stock : productStock(p));
    const want = Math.max(1, Math.min(qty, stok));
    const key = cartLineKey(p.id, variant?.id);
    const existing = cart.find(item => cartLineKey(item.id, item.variantId) === key);
    const already = existing ? existing.qty : 0;
    const canAdd = Math.max(0, stok - already);
    const add = Math.min(want, canAdd);
    if (add <= 0) { toast({ title: t(lang, 'stockInsufficient'), variant: 'destructive' }); return; }
    if (existing) setCart(cart.map(item => cartLineKey(item.id, item.variantId) === key ? { ...item, qty: item.qty + add } : item));
    else setCart([...cart, { id: p.id, ...(variant ? { variantId: variant.id, variantName: variant.name, ...(variant.sku ? { variantSku: variant.sku } : {}) } : {}), name: p.name, price: effPrice(p, variant), qty: add, stock: stok === Infinity ? 9999 : stok }]);
    toast({ title: t(lang, 'addedToCartQty', { name: lineName(p.name, variant?.name), qty: add }) });
  };

  const changeQty = (key, delta) => {
    setCart(cart.map(item => {
      if (cartLineKey(item.id, item.variantId) !== key) return item;
      const next = item.qty + delta;
      if (next <= 0) return item;
      const p = products.find(x => x.id === item.id);
      const stok = p && tanpaStok(p) ? Infinity : p ? (item.variantId ? (variantById(p, item.variantId)?.stock ?? 0) : productStock(p)) : item.stock;
      if (next > stok) { toast({ title: t(lang, 'stockInsufficient'), variant: 'destructive' }); return item; }
      return { ...item, qty: next };
    }));
  };

  const removeFromCart = (key) => setCart(cart.filter(item => cartLineKey(item.id, item.variantId) !== key));

  const applyCoupon = () => {
    const result = validateCoupon(findCoupon(couponCode), subtotal, lang);
    if (!result.ok) { setCoupon(null); setCouponMsg(result.message); return; }
    setCoupon({ code: result.coupon.code, discount: result.discount });
    setCouponMsg(t(lang, 'couponApplied', { amount: result.discount.toLocaleString('id-ID') }));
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
      .filter(p => p && productStock(p) > 0);
  }, [cart, txs, products]);

  // Total qty terjual per produk — dihitung dari db.txs NYATA.
  // Item transaksi POS memakai `productId`, pesanan online memakai `id`
  // (pola yang sama seperti crossSell di atas). Hanya qty > 0 yang dihitung.
  const soldById = useMemo(() => {
    const map = {};
    (txs || []).forEach(t => {
      (t.items || []).forEach(i => {
        const id = i.productId ?? i.id;
        const q = Number(i.qty) || 0;
        if (id && q > 0) map[id] = (map[id] || 0) + q;
      });
    });
    return map;
  }, [txs]);

  // "Terlaris" — produk paling banyak terjual (total qty dari txs), 6
  // teratas, hanya produk yang masih ada di katalog & stoknya > 0.
  // Bila tidak ada transaksi sama sekali, hasilnya [] dan seksinya tidak
  // ditampilkan — tidak ada angka karangan.
  const bestSellers = useMemo(() => {
    if (!txs.length) return [];
    return Object.entries(soldById)
      .map(([id, sold]) => ({ p: products.find(x => x.id === id), sold }))
      .filter(x => x.p && (tanpaStok(x.p) || productStock(x.p) > 0) && x.sold > 0)
      .sort((a, b) => b.sold - a.sold)
      .slice(0, 6);
  }, [soldById, txs, products]);

  // Hasil pencarian + chip filter (hanya menyaring `products` yang sudah
  // dimuat). Bila tidak aktif, tampilkan bagian Unggulan + Katalog biasa.
  // Produk toko tidak punya field kategori — jadi pill filter memakai
  // turunan data asli (Semua / Diskon / Stok menipis), BUKAN kategori
  // referensi (Elektronik/Fashion/dll).
  const inStock = useMemo(() => products.filter(p => tanpaStok(p) || productStock(p) > 0), [products]);
  const chipCounts = useMemo(() => ({
    semua: inStock.length,
    diskon: inStock.filter(p => (p.discount || 0) > 0).length,
    menipis: inStock.filter(p => !tanpaStok(p) && productStock(p) <= (p.minStock ?? 5)).length,
  }), [inStock]);
  const searching = search.trim() !== '' || chip !== 'semua';
  const visibleProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = inStock;
    if (q) list = list.filter(p => p.name.toLowerCase().includes(q) || variantsOf(p).some(v => v.name.toLowerCase().includes(q) || (v.sku || '').toLowerCase().includes(q)));
    if (chip === 'diskon') list = list.filter(p => (p.discount || 0) > 0);
    if (chip === 'menipis') list = list.filter(p => !tanpaStok(p) && productStock(p) <= (p.minStock ?? 5));
    return list;
  }, [inStock, search, chip]);
  // Urutkan dari field yang benar-benar ada (harga efektif / urutan array).
  const sortedProducts = useMemo(() => {
    const sortPrice = p => { const r = variantPriceRange(p); return r ? r.min : effPrice(p); };
    if (sortBy === 'harga-asc') return [...visibleProducts].sort((a, b) => sortPrice(a) - sortPrice(b));
    if (sortBy === 'harga-desc') return [...visibleProducts].sort((a, b) => sortPrice(b) - sortPrice(a));
    if (sortBy === 'terbaru') return [...visibleProducts].reverse();
    return visibleProducts;
  }, [visibleProducts, sortBy]);
  // Bila mencari, memfilter, atau mengurutkan → satu grid hasil (seperti
  // referensi). Kalau tidak, tampilkan Unggulan + Katalog seperti biasa.
  const singleGrid = searching || sortBy !== 'default';

  const checkoutGalat = {
    nama: !buyerName.trim() ? t(lang, 'nameRequired') : '',
    telepon: !hpValid(buyerPhone) ? t(lang, 'phoneInvalid') : '',
    alamat: courierId !== 'ambil' && !buyerAddress.trim() ? t(lang, 'addressRequired') : '',
  };
  const checkoutGalatTampil = k => (checkoutTersentuh[k] ? checkoutGalat[k] : '');
  const checkout = async () => {
    if (checkoutGuard.current) return;
    setCheckoutTersentuh({ nama: true, telepon: true, alamat: true });
    const buruk = ['nama', 'telepon', 'alamat'].find(k => checkoutGalat[k]);
    if (buruk) { document.getElementById('checkout-' + buruk)?.focus(); return; }
    if (cart.length === 0) { toast({ title: t(lang, 'cartEmptyToast'), variant: 'destructive' }); return; }
    checkoutGuard.current = true;
    setCheckoutState('proses');

    const order = {
      id: `ONL-${Date.now().toString(36).toUpperCase()}`,
      // Nomor dari counter persisten per tanggal (bukan panjang array):
      // tidak dipakai ulang setelah hapus/restore (2026-11-29, N5).
      number: nextNumber(`ONL-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}`, getStore(ONLINE_ORDERS_KEY, []), 3),
      customerName: buyerName.trim(),
      phone: kanonisHp(buyerPhone),
      address: buyerAddress.trim(),
      items: cart.map(i => { const p = products.find(x => x.id === i.id); return { id: i.id, ...(i.variantId ? { variantId: i.variantId, variantName: i.variantName || '', ...(i.variantSku ? { variantSku: i.variantSku } : {}) } : {}), name: i.name, price: i.price, qty: i.qty, ...(p && tanpaStok(p) ? { trackStock: false, stockMode: 'tanpa-stok' } : {}) }; }),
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

    // Centang hijau sesudah pesanan benar-benar tercatat (status Menunggu
    // Bayar; ini pencatatan pesanan, bukan pembayaran terverifikasi).
    setCheckoutState('sukses');
    await new Promise(r => setTimeout(r, 700));
    setCheckoutState('');
    checkoutGuard.current = false;
    setCartOpen(false);
    setOrderResult(order);
    setCart([]);
    setCoupon(null);
    setCouponCode('');
    setCouponMsg('');
    setCheckoutTersentuh({});
  };

  const goHome = () => {
    setActiveBottomTab('home');
    setSearch('');
    setChip('semua');
    setSortBy('default');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (orderResult) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-white p-6 text-center dark:bg-slate-950">
        <Card className="w-full max-w-md rounded-xl border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-950">
          <CardHeader className="items-center space-y-4 pb-2 pt-6">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <div className="space-y-1">
              <CardTitle className="text-lg font-semibold">{t(lang, 'orderSuccessTitle')}</CardTitle>
              <CardDescription className="text-xs">
                {t(lang, 'orderSuccessThanks')}<strong className="text-slate-800 dark:text-slate-200">{orderResult.customerName}</strong>{t(lang, 'orderSuccessRecorded')}
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {orderResult.tableName && <p className="font-semibold text-blue-600 dark:text-blue-400">{t(lang, 'orderForTable', { table: orderResult.tableName })}</p>}
            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-left text-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex justify-between"><span className="text-slate-500">{t(lang, 'orderNo')}</span><span className="font-mono font-semibold">{orderResult.number}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">WhatsApp</span><span className="font-medium">{formatHpGrup(orderResult.phone)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">{t(lang, 'orderPayMethod')}</span><span className="font-medium">{orderResult.paymentMethod}</span></div>
              {orderResult.shippingCost > 0 && <div className="flex justify-between"><span className="text-slate-500">{t(lang, 'orderShipping', { courier: orderResult.courierName })}</span><span>Rp{orderResult.shippingCost.toLocaleString('id-ID')}</span></div>}
              <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-semibold dark:border-slate-800"><span>{t(lang, 'totalPay')}</span><span className="text-blue-600 dark:text-blue-600">Rp{orderResult.total.toLocaleString('id-ID')}</span></div>
            </div>
            <p className="text-xs text-muted-foreground">
              {orderResult.paymentMethod === 'COD'
                ? t(lang, 'payNoteCOD')
                : orderResult.paymentMethod === 'Transfer'
                  ? t(lang, 'payNoteTransfer')
                  : t(lang, 'payNoteQRIS')}
            </p>
          </CardContent>
          <CardFooter>
            <Button onClick={() => window.location.reload()} className="h-9 w-full bg-blue-600 text-sm font-medium hover:bg-blue-700">{t(lang, 'backToStore')}</Button>
          </CardFooter>
        </Card>
      </div>
    );
  }

  const storeName = website.storeName || 'Toko Kita';
  const nameWords = storeName.trim().split(/\s+/);
  const brandFirst = nameWords.slice(0, -1).join(' ') || storeName;
  const brandLast = nameWords.length > 1 ? nameWords[nameWords.length - 1] : '';
  const featured = (website.featuredProductIds || [])
    .map(id => products.find(p => p.id === id))
    .filter(p => p && productStock(p) > 0);
  const regularProducts = products.filter(p => productStock(p) > 0 && !(website.featuredProductIds || []).includes(p.id));
  // Banner promo carousel (2026-12-13): hanya banner aktif + valid dari
  // pengaturan website. Kosong = tidak dirender, toko seperti sebelumnya.
  const promoBanners = activePromoBanners(website);
  // Signature etalase (awwwards 2026-12-19): satu produk asli tampil di
  // kartu struk hero — unggulan, lalu terlaris nyata, lalu katalog.
  const heroProduct = featured[0] || bestSellers[0]?.p || regularProducts[0] || null;

  if (!website.isOnlineStoreActive) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-white p-6 text-center dark:bg-slate-950">
        <Card className="w-full max-w-md rounded-xl border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
          <CardHeader className="items-center space-y-2 pb-2">
            <Store className="mb-1 h-12 w-12 text-muted-foreground" />
            <CardTitle className="text-2xl">{storeName}</CardTitle>
            <CardDescription>{t(lang, 'storeInactive')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-center">
            <p className="text-sm text-muted-foreground">{t(lang, 'comeBackLater')}</p>
            <div className="flex flex-wrap justify-center gap-2">
              {website.openingHours && <Badge variant="outline"><Clock className="mr-1 h-3 w-3" /> {t(lang, 'openingHours')}: {website.openingHours}</Badge>}
              {website.contactPhone && <Badge variant="outline"><Phone className="mr-1 h-3 w-3" /> WhatsApp: {website.contactPhone}</Badge>}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white font-sans text-slate-950 antialiased transition-colors duration-200 selection:bg-blue-600 selection:text-white dark:bg-slate-950 dark:text-slate-50">
      {/* Header sticky minimalis (referensi): logo "tk" biru + wordmark,
          search bersih di tengah (desktop), toggle tema, tombol Keranjang
          biru dengan badge jumlah. Mobile: search expandable dari ikon. */}
      <header className="sticky top-0 z-40 w-full border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/90">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:gap-6 sm:px-6 lg:px-8">
          <button onClick={goHome} className="flex shrink-0 items-center gap-2.5" aria-label={t(lang, 'homeAria')}>
            {logo ? (
              <img src={logo} alt={storeName} className="h-8 w-8 rounded-lg border border-slate-200 bg-white object-contain p-0.5 shadow-sm dark:border-slate-800" />
            ) : (
              <img src="/favicon.svg" alt={storeName} className="h-8 w-8 rounded-lg shadow-sm" />
            )}
            <span className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white sm:text-xl">
              {brandFirst}{brandLast ? <span className="text-blue-600 dark:text-blue-600"> {brandLast}</span> : ''}
            </span>
          </button>

          <div className="hidden max-w-md flex-1 sm:flex">
            <div className="relative w-full">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder={t(lang, 'searchPlaceholder')}
                className="h-9 w-full rounded-lg border-slate-200 bg-slate-50 pl-10 pr-9 text-sm placeholder:text-slate-400 focus-visible:border-blue-600 focus-visible:ring-blue-600/30 dark:border-slate-800 dark:bg-slate-900"
              />
              {search && (
                <button onClick={() => setSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200" aria-label={t(lang, 'clearSearch')}>
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <Button
              variant="outline"
              size="icon"
              onClick={() => setMobileSearchOpen(v => !v)}
              className="h-9 w-9 sm:hidden"
              aria-label={t(lang, 'searchProducts')}
            >
              <Search className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={toggleTheme}
              className="h-9 w-9"
              title={theme === 'dark' ? t(lang, 'themeLight') : t(lang, 'themeDark')}
              aria-label={t(lang, 'themeToggle')}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </Button>
            <InstallPwaButton />
            <Button asChild variant="outline" className="h-9 shrink-0 gap-2 px-2.5 text-sm font-medium sm:px-3" aria-label={t(lang, 'accountAria')}>
              <a href="/pelanggan" data-tour="pelanggan:akun"><User className="h-4 w-4" /><span className="hidden sm:inline">{t(lang, 'navAccount')}</span></a>
            </Button>
            <Button onClick={() => setCartOpen(true)} data-tour="pelanggan:keranjang" className="h-9 shrink-0 gap-2 bg-blue-600 px-2.5 text-sm font-medium hover:bg-blue-700 sm:px-3.5" aria-label={t(lang, 'cartAria')}>
              <ShoppingBag className="h-4 w-4" />
              <span className="hidden sm:inline">{t(lang, 'navCart')}</span>
              {cartCount > 0 && <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-white/20 px-1.5 text-xs font-semibold">{cartCount}</span>}
            </Button>
          </div>
        </div>

        {mobileSearchOpen && (
          <div className="border-t border-slate-100 bg-white px-4 pb-3 pt-1 dark:border-slate-800 dark:bg-slate-950 sm:hidden">
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                autoFocus
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder={t(lang, 'searchPlaceholderMobile')}
                className="h-9 w-full rounded-lg border-slate-200 bg-slate-50 pl-10 pr-9 text-sm focus-visible:border-blue-600 focus-visible:ring-blue-600/30 dark:border-slate-800 dark:bg-slate-900"
              />
              {search && (
                <button onClick={() => setSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400" aria-label={t(lang, 'clearSearch')}>
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 pb-20 sm:px-6 md:pb-6 lg:px-8">
        {/* Banner promo geser paling atas (2026-12-13, permintaan paduka:
            seperti etalase Blogger): sesudah header, sebelum hero teks.
            Tampil hanya bila paduka mengisi banner aktif di Website &
            Online Store. Tanpa banner, bagian ini tidak ada, hero
            tetap paling atas dan tidak ada celah kosong. */}
        {promoBanners.length > 0 && (
          <PromoBannerCarousel
            banners={promoBanners}
            labels={{
              region: t(lang, 'promoBannerRegion'),
              prev: t(lang, 'promoBannerPrev'),
              next: t(lang, 'promoBannerNext'),
              goTo: n => t(lang, 'promoBannerGoTo', { n }),
              promo: t(lang, 'promoLabel'),
              viewPromo: t(lang, 'viewPromo'),
            }}
          />
        )}

        {/* Hero: teks kiri, gambar di kanan. Desktop gambar full
            menempel tepi atas/bawah/kanan dengan tepi kiri memudar;
            mobile gambar lebih kecil di kanan, teks tetap di kiri.
            Tanpa grid/struk/hitam. */}
        <section data-reveal className="store-hero relative overflow-hidden rounded-xl" style={{ backgroundColor: website.heroBgColor, color: website.heroTextColor, '--hero-bg': website.heroBgColor }}>
          {website.heroImageMode === 'background' && (website.heroImageData || website.heroImageUrl) && (
            <>
              <img src={website.heroImageData || website.heroImageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" onError={e=>{e.currentTarget.style.display='none'}} />
              <div className="absolute inset-0" style={{ backgroundColor: website.heroBgColor, opacity: 0.72 }} />
            </>
          )}
          {website.heroImageMode === 'right' && ((website.heroImageData || website.heroImageUrl) ? (
            <span className="absolute inset-y-0 right-0 block h-full w-[56%] sm:w-[50%]" aria-hidden="true">
              <img src={website.heroImageData || website.heroImageUrl} alt={website.heroTitle || storeName} className="store-hero-fade absolute inset-0 h-full w-full object-cover" onError={e=>{e.currentTarget.style.display='none'}} />
            </span>
          ) : heroProduct ? (
            <button type="button" onClick={() => openQuickView(heroProduct)} className="group absolute inset-y-0 right-0 block h-full w-[56%] text-left sm:w-[50%]" aria-label={`${t(lang, 'quickView')}: ${heroProduct.name}`}>
              <ProductPhoto product={heroProduct} imgClassName="store-hero-fade absolute inset-0 h-full w-full object-cover" fallbackClassName="absolute right-6 top-1/2 -translate-y-1/2 text-6xl leading-none sm:text-7xl" />
            </button>
          ) : null)}
          <div className="relative p-5 sm:px-10 sm:py-[52px]">
            <div className={`store-hero-in relative z-10 min-w-0 space-y-3 ${website.heroImageMode==='right' ? 'w-[54%] sm:w-[56%]' : ''} ${website.heroAlign==='center' ? 'mx-auto max-w-2xl text-center' : ''}`}>
              <p className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium">
                <span className="h-1.5 w-1.5 rounded-full" style={{backgroundColor:website.heroAccentColor}} />
                {website.heroBadge || t(lang, 'storeOnline')}{website.openingHours ? ` — ${website.openingHours}` : ''}
              </p>
              {website.promoBannerActive && website.promoBanner && (
                <span className="pill">{website.promoBanner}</span>
              )}
              <h1 className="store-hero-title text-[27px] font-bold leading-[1.05] tracking-tight sm:text-[56px]">{website.heroTitle || storeName}</h1>
              <div className="h-1.5 w-12 rounded-full sm:w-16" style={{backgroundColor:website.heroAccentColor}} aria-hidden="true" />
              <p className="max-w-md text-[13px] leading-relaxed opacity-80 sm:text-base" style={website.heroAlign==='center'?{marginInline:'auto'}:undefined}>{website.heroSubtitle || t(lang, 'defaultSubtitle')}</p>
              <div className={`flex flex-wrap items-center gap-2 pt-1 ${website.heroAlign==='center'?'justify-center':''}`}>
                <a href={website.heroButtonLink || '#katalog'} className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-lg px-4 text-[13px] font-semibold text-white transition hover:opacity-90 sm:h-10 sm:px-5 sm:text-sm" style={{backgroundColor:website.heroAccentColor}}>
                  {website.heroButtonText || t(lang, 'viewProducts')} <ArrowRight className="h-4 w-4" />
                </a>
                {website.contactPhone && <span className="pill"><Phone className="h-3 w-3" /> WhatsApp: {website.contactPhone}</span>}
                {website.showDiscountChip && chipCounts.diskon > 0 && <span className="pill">{chipCounts.diskon} {t(lang, 'heroDiscounted')}</span>}
              </div>
              {website.showPaymentInfo && <p className="pt-1 text-[11px] uppercase tracking-wider opacity-60">{t(lang, 'paymentLabel')} {t(lang, 'payCOD')}, {t(lang, 'payTransfer')}, {t(lang, 'payQRIS')}. {t(lang, 'pickupFree')}</p>}
              {table && (
                <div className="rounded-lg border p-3.5">
                  <p className="text-sm font-semibold">{t(lang, 'orderForTable', { table: table.name })}</p>
                  <p className="text-xs opacity-80">{t(lang, 'tableOrderDesc')}</p>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Bar filter horizontal (referensi): pill filter + jumlah produk +
            dropdown urutkan. Pill memakai turunan data asli (Semua / Diskon /
            Stok menipis) karena produk tidak punya field kategori. */}
        <section id="katalog" data-reveal className="scroll-mt-20 space-y-5">
          <div data-tour="pelanggan:katalog" className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {[
                { id: 'semua', label: t(lang, 'chipAll'), short: t(lang, 'chipAllShort'), count: chipCounts.semua },
                { id: 'diskon', label: t(lang, 'chipDiscount'), short: t(lang, 'chipDiscount'), count: chipCounts.diskon },
                { id: 'menipis', label: t(lang, 'chipLow'), short: t(lang, 'chipLowShort'), count: chipCounts.menipis },
              ].map(c => (
                <Button
                  key={c.id}
                  size="sm"
                  onClick={() => setChip(c.id)}
                  className={chip === c.id
                    ? 'h-8 shrink-0 whitespace-nowrap rounded-md bg-blue-600 px-3.5 text-xs font-medium text-white shadow-sm hover:bg-blue-700 sm:text-sm'
                    : 'h-8 shrink-0 whitespace-nowrap rounded-md bg-slate-100/80 px-3.5 text-xs font-medium text-slate-600 hover:bg-slate-200/70 hover:text-slate-950 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 sm:text-sm'}
                >
                  {/* Label pendek di HP (temuan uji #13: chip ketiga terpotong
                      di tepi kanan 360px); label lengkap dari sm ke atas. */}
                  <span className="sm:hidden">{c.short} ({c.count})</span>
                  <span className="hidden sm:inline">{c.label} ({c.count})</span>
                </Button>
              ))}
            </div>
            <div className="flex shrink-0 items-center justify-end">
              <Select value={sortBy} onValueChange={v => setSortBy(v)} open={sortOpen} onOpenChange={setSortOpen}>
                <SelectTrigger className="h-9 w-9 justify-center px-0 [&>span:last-child]:hidden" aria-label={t(lang, 'sortAria')} title={t(lang, 'sortAria')}>
                  <ArrowUpDown className="h-4 w-4" aria-hidden="true" /><span className="sr-only"><SelectValue placeholder={t(lang, 'sortLabel')} /></span>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="default">{t(lang, 'sortDefault')}</SelectItem>
                  <SelectItem value="terbaru">{t(lang, 'sortNewest')}</SelectItem>
                  <SelectItem value="harga-asc">{t(lang, 'sortPriceAsc')}</SelectItem>
                  <SelectItem value="harga-desc">{t(lang, 'sortPriceDesc')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {singleGrid ? (
            <div>
              {sortedProducts.length === 0 ? (
                <div className="space-y-3 rounded-xl border border-dashed border-slate-300 p-12 text-center dark:border-slate-800">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-500 dark:bg-slate-900">
                    <Search className="h-5 w-5" />
                  </div>
                  <h3 className="text-base font-semibold">{t(lang, 'notFoundTitle')}</h3>
                  <p className="mx-auto max-w-md text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
                    {t(lang, 'notFoundDesc', { q: search.trim() })}
                  </p>
                  <Button onClick={() => { setSearch(''); setChip('semua'); setSortBy('default'); }} className="h-9 bg-blue-600 px-4 text-xs font-medium hover:bg-blue-700 sm:text-sm">
                    {t(lang, 'showAll')}
                  </Button>
                </div>
              ) : (
                <div className="motion-stagger grid grid-cols-2 gap-3.5 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
                  {sortedProducts.map(p => (
                    <ProductCard key={p.id} p={p} sold={soldById[p.id] || 0} onAdd={addToCart} onQuickView={openQuickView} lang={lang} />
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Terlaris — HANYA dari transaksi nyata (db.txs): total qty
                  terjual per produk, urut terbanyak, 6 teratas. Bila tidak
                  ada transaksi, bestSellers kosong dan seksi ini tidak
                  muncul sama sekali. TIDAK ada rating / ulasan / angka
                  karangan — hanya "Terjual N" hasil hitungan. */}
              {bestSellers.length > 0 && (
                <div>
                  <div className="mb-4 flex items-center gap-2">
                    <h2 className="text-lg font-semibold tracking-tight">{t(lang, 'bestSellersTitle')}</h2>
                  </div>
                  <p className="mb-4 -mt-2 text-xs text-muted-foreground sm:text-sm">{t(lang, 'bestSellersDesc')}</p>
                  <div className="motion-stagger grid grid-cols-2 gap-3.5 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
                    {bestSellers.map(({ p, sold }, i) => (
                      <ProductCard key={p.id} p={p} sold={sold} rank={i + 1} onAdd={addToCart} onQuickView={openQuickView} lang={lang} />
                    ))}
                  </div>
                </div>
              )}
              {featured.length > 0 && (
                <div>
                  <div className="mb-4 flex items-center gap-2">
                    <h2 className="text-lg font-semibold tracking-tight">{t(lang, 'featuredTitle')}</h2>
                  </div>
                  <p className="mb-4 -mt-2 text-xs text-muted-foreground sm:text-sm">{t(lang, 'featuredDesc')}</p>
                  <div className="motion-stagger grid grid-cols-2 gap-3.5 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
                    {featured.map(p => (
                      <ProductCard key={p.id} p={p} sold={soldById[p.id] || 0} onAdd={addToCart} onQuickView={openQuickView} featured lang={lang} />
                    ))}
                  </div>
                </div>
              )}
              <div>
                <div className="mb-4 flex items-center gap-2">
                  <h2 className="text-lg font-semibold tracking-tight">{t(lang, 'catalogTitle')}</h2>
                </div>
                {regularProducts.length === 0 && featured.length === 0 ? (
                  <Card><CardContent className="p-5 text-sm text-muted-foreground">{t(lang, 'catalogEmpty')}</CardContent></Card>
                ) : (
                  <div className="motion-stagger grid grid-cols-2 gap-3.5 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
                    {regularProducts.map(p => (
                      <ProductCard key={p.id} p={p} sold={soldById[p.id] || 0} onAdd={addToCart} onQuickView={openQuickView} lang={lang} />
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {/* Sering dibeli bersama — hanya tampil bila ada riwayat transaksi */}
          {crossSell.length > 0 && (
            <div>
              <div className="mb-1 flex items-center gap-2">
                <h2 className="text-lg font-semibold tracking-tight">{t(lang, 'crossSellTitle')}</h2>
              </div>
              <p className="mb-4 text-xs text-muted-foreground sm:text-sm">{t(lang, 'crossSellDesc')}</p>
              <div className="motion-stagger grid grid-cols-2 gap-3.5 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
                {crossSell.map(p => (
                  <ProductCard key={p.id} p={p} sold={soldById[p.id] || 0} onAdd={addToCart} onQuickView={openQuickView} actionLabel={t(lang, 'add')} outline lang={lang} />
                ))}
              </div>
            </div>
          )}
        </section>
      </main>

      {/* Footer minimalis (referensi): logo, copyright, tautan nyata */}
      <footer data-reveal className="mt-16 border-t border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 py-8 text-xs text-slate-500 dark:text-slate-400 sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <img src={logo || '/favicon.svg'} alt={storeName} className="h-6 w-6 rounded-md object-contain" />
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {brandFirst}{brandLast ? <span className="text-blue-600"> {brandLast}</span> : ''}
            </span>
            <span>{website.footerText || t(lang, 'footerRights')}</span>
          </div>
          <div className="flex items-center gap-5">
            <a href="#katalog" className="hover:text-slate-900 dark:hover:text-slate-100">{t(lang, 'footerCatalog')}</a>
            <a href="/pelanggan" className="hover:text-slate-900 dark:hover:text-slate-100">{t(lang, 'navAccount')}</a>
          </div>
        </div>
      </footer>

      {/* Tour pelanggan: muncul sekali (penanda lokal), ulang dari Akun Saya. */}
      <TourPeran peran="pelanggan" />

      {/* Bottom nav mobile (referensi): Beranda / Cari / Keranjang */}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-slate-200 bg-white/95 px-4 py-1.5 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/95 md:hidden">
        <button
          onClick={goHome}
          className={`flex flex-col items-center justify-center rounded-lg px-4 py-1 text-[11px] font-medium transition-colors ${activeBottomTab === 'home' ? 'font-semibold text-blue-600 dark:text-blue-600' : 'text-slate-500 dark:text-slate-400'}`}
        >
          <Home className="mb-0.5 h-5 w-5" />
          <span>{t(lang, 'navHome')}</span>
        </button>
        <button
          onClick={() => { setActiveBottomTab('search'); setMobileSearchOpen(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
          className={`flex flex-col items-center justify-center rounded-lg px-4 py-1 text-[11px] font-medium transition-colors ${activeBottomTab === 'search' ? 'font-semibold text-blue-600 dark:text-blue-600' : 'text-slate-500 dark:text-slate-400'}`}
        >
          <Search className="mb-0.5 h-5 w-5" />
          <span>{t(lang, 'navSearch')}</span>
        </button>
        <button
          onClick={() => { setActiveBottomTab('cart'); setCartOpen(true); }}
          className={`relative flex flex-col items-center justify-center rounded-lg px-4 py-1 text-[11px] font-medium transition-colors ${activeBottomTab === 'cart' ? 'font-semibold text-blue-600 dark:text-blue-600' : 'text-slate-500 dark:text-slate-400'}`}
        >
          <div className="relative">
            <ShoppingBag className="mb-0.5 h-5 w-5" />
            {cartCount > 0 && (
              <span className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[11px] font-semibold text-white">{cartCount}</span>
            )}
          </div>
          <span>{t(lang, 'navCart')}</span>
        </button>
        <a href="/pelanggan" className="flex flex-col items-center justify-center rounded-lg px-4 py-1 text-[11px] font-medium text-slate-500 dark:text-slate-400" aria-label={t(lang, 'accountAria')}>
          <User className="mb-0.5 h-5 w-5" />
          <span>{t(lang, 'navAccount')}</span>
        </a>
      </nav>

      {/* Quick View produk (Dialog shadcn) gaya referensi preview:
          top bar "Preview Produk • Kategori" (tombol X bawaan Dialog),
          dialog max-w-4xl, grid 2 kolom desktop / 1 kolom mobile.
          KOLOM KIRI: SATU foto aspect-square + zoom hover (scale 1.75
          mengikuti kursor) / ketuk di mobile, badge diskon, petunjuk zoom.
          Zoom memakai pointer events: hover hanya untuk pointer mouse
          (pointerType 'mouse') supaya ketukan jari di HP tidak dibatalkan
          oleh mouseenter kompatibilitas — ketuk pertama di HP langsung
          mengaktifkan zoom, ketuk kedua mematikannya.
          KOLOM KANAN: chip kategori + status stok berdot, judul, kotak
          harga (slate-50, harga besar biru + coret), bagian Deskripsi saja
          (tanpa tab — produk tidak punya spesifikasi/ulasan), stepper +
          Subtotal, "+ Keranjang" (outline biru) + "Beli Sekarang" (solid
          biru, memakai addToCartQty lalu membuka Sheet keranjang).
          TIDAK ada galeri/thumbnail/panah, TIDAK ada rating/bintang/
          ulasan/varian/spesifikasi/garansi — data produk tidak punya
          field itu. Foto tetap lewat productPhotoSrc (data URL DB toko). */}
      <Dialog open={!!quickView} onOpenChange={(open) => { if (!open) setQuickView(null); }}>
        <DialogContent data-lenis-prevent className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-xl bg-white p-0 dark:bg-slate-950">
          {quickView && (() => {
            const qv = quickView;
            const qvVariants = variantsOf(qv);
            const qvVariant = qvVariants.length ? (variantById(qv, quickViewVariantId) || (tanpaStok(qv) ? qvVariants[0] : qvVariants.find(v => v.stock > 0)) || qvVariants[0]) : null;
            const qvStock = qvVariant ? qvVariant.stock : productStock(qv);
            const qvPrice = effPrice(qv, qvVariant);
            const qvDisc = (qv.discount || 0) > 0;
            const qvPhoto = productPhotoSrc(qv);
            const qvOut = !tanpaStok(qv) && qvStock <= 0;
            const qvLow = !tanpaStok(qv) && !qvOut && qvStock <= (qv.minStock ?? 5);
            const qvSold = soldById[qv.id] || 0;
            const qvUnit = qv.unit ? ` ${qv.unit}` : '';
            const qvDesc = productDescription(qv, lang);
            return (
              <>
                {/* Top bar modal preview (tombol tutup = X bawaan Dialog) */}
                <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2 pr-12 dark:border-slate-800 dark:bg-slate-950 sm:px-6">
                  <div className="flex min-w-0 items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <Eye className="h-4 w-4 shrink-0 text-blue-600" />
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{t(lang, 'quickView')}</span>
                    <span>•</span>
                    <span className="truncate">{qv.category || t(lang, 'productFallback')}</span>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2">
                  {/* KOLOM KIRI: satu foto + zoom — di HP rasio 16/10 (bukan
                      persegi) supaya kotak harga tidak tertutup footer sticky
                      saat sheet dibuka (rapi 2026-12-07); di desktop tetap
                      persegi (md:aspect-square). */}
                  <div className="border-b border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-900/30 sm:p-6 md:border-b-0 md:border-r">
                    <div
                      onPointerEnter={(e) => { if (qvPhoto && e.pointerType === 'mouse') setQvZoomed(true); }}
                      onPointerLeave={(e) => { if (e.pointerType === 'mouse') setQvZoomed(false); }}
                      onPointerMove={(e) => {
                        if (e.pointerType !== 'mouse') return;
                        const r = e.currentTarget.getBoundingClientRect();
                        setQvZoomOrigin({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
                      }}
                      onClick={() => { if (qvPhoto) setQvZoomed((z) => !z); }}
                      className={`relative flex aspect-[16/10] items-center justify-center overflow-hidden rounded-xl border border-slate-200/80 ${qvPhoto ? 'cursor-zoom-in bg-white dark:bg-slate-900' : toneFor(qv)} dark:border-slate-800 md:aspect-square`}
                    >
                      <ProductPhoto product={qv} draggable={false}
                        style={qvZoomed ? { transform: 'scale(1.75)', transformOrigin: `${qvZoomOrigin.x}% ${qvZoomOrigin.y}%` } : { transform: 'scale(1)', transformOrigin: 'center center' }}
                        imgClassName="h-full w-full select-none object-cover transition-transform duration-200"
                        fallbackClassName="text-8xl leading-none" />
                      {qvDisc && !qvZoomed && <Badge className="absolute left-3 top-3 bg-blue-600 text-white shadow-sm hover:bg-blue-600">-{qv.discount}%</Badge>}
                      {qvPhoto && !qvZoomed && (
                        <span className="pointer-events-none absolute bottom-3 right-3 flex items-center gap-1 rounded-md bg-black/60 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
                          <ZoomIn className="h-4 w-4" />
                          <span className="hidden sm:inline">{t(lang, 'zoomHover')}</span>
                          <span className="sm:hidden">{t(lang, 'zoomTap')}</span>
                        </span>
                      )}
                    </div>
                  </div>
                  {/* KOLOM KANAN: info + aksi */}
                  <div className="flex flex-col justify-between space-y-5 p-4 sm:p-6">
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {qv.category && <span className="inline-flex items-center rounded-md bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">{qv.category}</span>}
                        <span className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-0.5 text-xs font-medium ${qvOut ? 'bg-red-500/10 text-red-600 dark:text-red-400' : qvLow ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400' : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${qvOut ? 'bg-red-500' : qvLow ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                          {tanpaStok(qv) ? (lang === 'en' ? 'Made to order' : 'Dibuat saat dipesan') : qvOut ? t(lang, 'outOfStock') : qvLow ? `${t(lang, 'lowStockDetail', { n: qvStock })}${qvUnit}` : `${t(lang, 'availableDetail', { n: qvStock })}${qvUnit}`}
                        </span>
                      </div>
                      <DialogHeader className="space-y-1.5 text-left">
                        <DialogTitle className="text-xl font-semibold leading-snug sm:text-2xl">{qv.name}</DialogTitle>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                          {(qvVariant?.sku || qv.sku) && <span>SKU: {qvVariant?.sku || qv.sku}</span>}
                          {qvSold > 0 && <span className="font-medium text-slate-700 dark:text-slate-300">{t(lang, 'sold', { n: qvSold })}</span>}
                        </div>
                      </DialogHeader>
                      <div className="flex items-baseline gap-2.5 rounded-xl border border-slate-200/70 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-900/70">
                        <span className="text-2xl font-semibold text-blue-600 dark:text-blue-600">Rp{qvPrice.toLocaleString('id-ID')}</span>
                        {qvDisc && <span className="text-sm text-slate-400 line-through">Rp{(qvVariant ? qvVariant.price : qv.price).toLocaleString('id-ID')}</span>}
                      </div>
                      {qvVariants.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{lang === 'en' ? 'Choose variant' : 'Pilih varian'}{qvVariant ? `: ${qvVariant.name}` : ''}</p>
                          <div className="flex flex-wrap gap-2">
                            {qvVariants.map(v => (
                              <button key={v.id} type="button" disabled={!tanpaStok(qv) && v.stock <= 0}
                                onClick={() => { setQuickViewVariantId(v.id); setQuickViewQty(q => tanpaStok(qv) ? Math.max(1, q) : Math.max(1, Math.min(q, v.stock || 1))); }}
                                className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${qvVariant?.id === v.id ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300' : 'border-slate-200 text-slate-700 hover:border-slate-300 dark:border-slate-800 dark:text-slate-300'} ${!tanpaStok(qv) && v.stock <= 0 ? 'cursor-not-allowed opacity-50' : ''}`}>
                                <span className="block font-semibold">{v.name}</span>
                                <span className="block text-[11px] opacity-80">Rp{effPrice(qv, v).toLocaleString('id-ID')} · {tanpaStok(qv) ? (lang === 'en' ? 'made to order' : 'dibuat saat dipesan') : v.stock > 0 ? `${lang === 'en' ? 'stock' : 'stok'} ${v.stock}` : t(lang, 'outOfStock')}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      {qvDesc && (
                        <div className="space-y-1.5">
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t(lang, 'description')}</h3>
                          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">{qvDesc}</p>
                        </div>
                      )}
                      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        {t(lang, 'priceNote')}
                      </p>
                    </div>
                    {/* Baris aksi NEMPEL di bawah sheet (sticky bottom, 2026-12-07):
                        sebelumnya stepper + Subtotal + tombol beli ada di
                        ujung bawah konten sheet yang bisa di-scroll, jadi
                        saat sheet dibuka tombol berada di luar viewport
                        (temuan uji HP: 14 persona) dan pengguna harus
                        menggulir di dalam sheet dulu. Kini tombol selalu
                        terlihat tanpa scroll; isi atas tetap bisa digulir
                        di balik footer ini (latar solid menutupinya).
                        -mx/-mb membuat footer selebar kolom, bukan hanya
                        selebar isi (kolom punya p-4/sm:p-6).
                        Rapi 2026-12-07: footer dibuat lebih ramping (pt/pb-3)
                        dan, bersama foto 16/10 di HP + spasi kanan lebih
                        rapat, kotak harga kini terlihat penuh saat sheet
                        dibuka — sebelumnya tertutup footer (33px di sinta,
                        seluruh kotak di clara teks 1,3x). */}
                    <div className="sticky bottom-0 -mx-4 -mb-4 space-y-3 border-t border-slate-200 bg-white px-4 pb-3 pt-3 dark:border-slate-800 dark:bg-slate-950 sm:-mx-6 sm:-mb-6 sm:px-6 sm:pb-6">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-slate-600 dark:text-slate-400">{t(lang, 'qtyLabel')}</span>
                        <div className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                          <Button variant="ghost" size="icon" disabled={qvOut || quickViewQty <= 1} onClick={() => setQuickViewQty(q => Math.max(1, q - 1))} className="h-full w-9 rounded-l-lg rounded-r-none" aria-label={t(lang, 'decreaseQty')}><Minus className="h-4 w-4" /></Button>
                          <span className="w-10 text-center text-xs font-semibold">{quickViewQty}</span>
                          <Button variant="ghost" size="icon" disabled={qvOut || (!tanpaStok(qv) && quickViewQty >= qvStock)} onClick={() => setQuickViewQty(q => tanpaStok(qv) ? q + 1 : Math.min(qvStock, q + 1))} className="h-full w-9 rounded-l-none rounded-r-lg" aria-label={t(lang, 'increaseQty')}><Plus className="h-4 w-4" /></Button>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-slate-500 dark:text-slate-400">{t(lang, 'subtotal')}</span>
                        <span className="font-semibold">Rp{(qvPrice * quickViewQty).toLocaleString('id-ID')}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <Button
                          variant="outline"
                          disabled={qvOut}
                          className="h-10 border-blue-600 text-sm font-semibold text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/50"
                          onClick={() => { addToCartQty(qv, quickViewQty, qvVariant); setQuickView(null); }}
                        >
                          <ShoppingBag className="mr-1.5 h-4 w-4" /> {t(lang, 'addToCart')}
                        </Button>
                        <Button
                          disabled={qvOut}
                          className="h-10 bg-blue-600 text-sm font-semibold hover:bg-blue-700"
                          onClick={() => { addToCartQty(qv, quickViewQty, qvVariant); setQuickView(null); setCartOpen(true); }}
                        >
                          {t(lang, 'buyNow')} <ArrowRight className="ml-1.5 h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Keranjang — Sheet shadcn (slide-over kanan), gaya referensi:
          daftar item + stepper + hapus, input kode promo, form nama +
          WhatsApp, pilihan metode bayar, ringkasan subtotal/diskon/total.
          Logika checkout sama seperti sebelumnya (ONL-*, kupon asli,
          kurir & ?meja= yang sudah ada). */}
      <Sheet open={cartOpen} onOpenChange={setCartOpen}>
        <SheetContent side="right" className="flex h-full w-full flex-col gap-0 border-l border-slate-200 bg-white p-0 shadow-2xl dark:border-slate-800 dark:bg-slate-950 sm:max-w-md">
          <SheetHeader className="border-b border-slate-200 p-5 pr-12 text-left dark:border-slate-800">
            <SheetTitle className="flex items-center gap-2 text-base font-semibold">
              <ShoppingBag className="h-5 w-5 text-blue-600" /> {t(lang, 'cartTitle')}
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold dark:bg-slate-800">{cartCount}</span>
            </SheetTitle>
            <SheetDescription>{t(lang, 'cartSummary', { n: cartCount, total: total.toLocaleString('id-ID') })}</SheetDescription>
          </SheetHeader>
          <div data-lenis-prevent className="flex-1 space-y-5 overflow-y-auto p-5">
            {cart.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center space-y-3 py-12 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400 dark:bg-slate-900">
                  <ShoppingBag className="h-6 w-6" />
                </div>
                <h3 className="text-base font-semibold">{t(lang, 'cartEmptyTitle')}</h3>
                <p className="max-w-xs text-xs text-slate-500 dark:text-slate-400">{t(lang, 'cartEmptyDesc')}</p>
                <SheetClose asChild>
                  <Button className="mt-2 h-9 bg-blue-600 px-4 text-xs font-medium hover:bg-blue-700">{t(lang, 'viewProducts')}</Button>
                </SheetClose>
              </div>
            ) : (
              <>
                <div className="space-y-3">
                  {cart.map(item => {
                    const itemProduct = products.find(p => p.id === item.id);
                    const itemKey = cartLineKey(item.id, item.variantId);
                    return (
                      <div key={itemKey} className="flex gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-900/40">
                        <ProductPhoto product={itemProduct} name={item.name}
                          imgClassName="h-16 w-16 shrink-0 rounded-lg bg-slate-100 object-cover dark:bg-slate-800"
                          fallbackClassName="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-2xl dark:bg-slate-800" />
                        <div className="flex min-w-0 flex-1 flex-col justify-between">
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <h4 className="line-clamp-1 text-xs font-semibold text-slate-900 dark:text-slate-100 sm:text-sm">{lineName(item.name, item.variantName)}</h4>
                              <button onClick={() => removeFromCart(itemKey)} aria-label={t(lang, 'removeItem')} className="text-slate-400 transition-colors hover:text-red-500">
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                          <div className="mt-2 flex items-center justify-between">
                            <span className="text-xs font-semibold sm:text-sm">Rp{(item.price * item.qty).toLocaleString('id-ID')}</span>
                            <div className="inline-flex h-7 items-center rounded-md border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                              <button onClick={() => changeQty(itemKey, -1)} className="flex h-full w-7 items-center justify-center rounded-l-md text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800" aria-label={t(lang, 'decreaseQty')}><Minus className="h-3 w-3" /></button>
                              <span className="w-6 text-center text-xs font-semibold">{item.qty}</span>
                              <button onClick={() => changeQty(itemKey, 1)} className="flex h-full w-7 items-center justify-center rounded-r-md text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800" aria-label={t(lang, 'increaseQty')}><Plus className="h-3 w-3" /></button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-2 border-t border-slate-200 pt-2 dark:border-slate-800">
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Tag className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <Input
                        value={couponCode}
                        onChange={e => setCouponCode(e.target.value)}
                        placeholder={t(lang, 'couponPlaceholder')}
                        className="h-9 pl-8 text-xs focus-visible:border-blue-600 focus-visible:ring-blue-600/30 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <Button variant="outline" onClick={applyCoupon} className="h-9 px-3.5 text-xs font-semibold">{t(lang, 'couponApply')}</Button>
                  </div>
                  {couponMsg && <p className={`text-xs ${coupon ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>{couponMsg}</p>}
                  {coupon && (
                    <div className="flex items-center justify-between rounded-lg border border-blue-600/20 bg-blue-600/10 px-3 py-2 text-xs text-blue-700 dark:text-blue-400">
                      <span>{t(lang, 'couponActivePrefix')} <strong>{coupon.code}</strong> {t(lang, 'couponActiveSuffix')}</span>
                      <button onClick={() => { setCoupon(null); setCouponMsg(''); }} className="text-[11px] underline">{t(lang, 'couponRemove')}</button>
                    </div>
                  )}
                </div>

                <div className="space-y-3 border-t border-slate-200 pt-2 dark:border-slate-800">
                  <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t(lang, 'buyerTitle')}</h3>
                  <div className="space-y-2.5">
                    <div>
                      <div className="relative">
                        <User className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <Input id="checkout-nama" autoComplete="name" value={buyerName} onChange={e => setBuyerName(e.target.value)} onBlur={() => setCheckoutTersentuh(x => ({ ...x, nama: true }))} aria-invalid={checkoutGalatTampil('nama') ? true : undefined} aria-describedby={checkoutGalatTampil('nama') ? 'err-checkout-nama' : undefined} placeholder={t(lang, 'namePlaceholder')} className="h-9 pl-9 text-xs focus-visible:border-blue-600 focus-visible:ring-blue-600/30" />
                      </div>
                      {checkoutGalatTampil('nama') && <p id="err-checkout-nama" className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">{checkoutGalatTampil('nama')}</p>}
                    </div>
                    <div>
                      <div className="relative">
                        <Phone className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <Input id="checkout-telepon" type="tel" inputMode="tel" autoComplete="tel" value={formatHpGrup(buyerPhone)} onChange={e => setBuyerPhone(kanonisHp(e.target.value))} onBlur={() => setCheckoutTersentuh(x => ({ ...x, telepon: true }))} aria-invalid={checkoutGalatTampil('telepon') ? true : undefined} aria-describedby={checkoutGalatTampil('telepon') ? 'err-checkout-telepon' : undefined} placeholder={t(lang, 'phonePlaceholder')} className="h-9 pl-9 text-xs focus-visible:border-blue-600 focus-visible:ring-blue-600/30" />
                      </div>
                      {checkoutGalatTampil('telepon') && <p id="err-checkout-telepon" className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">{checkoutGalatTampil('telepon')}</p>}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="checkout-alamat">{t(lang, 'addressLabel')}</Label>
                      <Textarea id="checkout-alamat" autoComplete="street-address" placeholder={t(lang, 'addressPlaceholder')} rows={2} value={buyerAddress} onChange={e => setBuyerAddress(e.target.value)} onBlur={() => setCheckoutTersentuh(x => ({ ...x, alamat: true }))} aria-invalid={checkoutGalatTampil('alamat') ? true : undefined} aria-describedby={checkoutGalatTampil('alamat') ? 'err-checkout-alamat' : undefined} />
                      {checkoutGalatTampil('alamat') && <p id="err-checkout-alamat" className="text-xs font-medium text-red-600 dark:text-red-400">{checkoutGalatTampil('alamat')}</p>}
                    </div>
                    <div className="space-y-1.5">
                      <Label className="flex items-center gap-1"><Truck className="h-4 w-4" /> {t(lang, 'shippingLabel')}</Label>
                      <Select value={courierId} onValueChange={v => setCourierId(v)} disabled={!!table}>
                        <SelectTrigger><SelectValue placeholder={t(lang, 'shippingPlaceholder')} /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ambil">{t(lang, 'pickupOption')}</SelectItem>
                          {couriers.map(c => (
                            <SelectItem key={c.id} value={c.id}>{c.name} — Rp{(c.cost || 0).toLocaleString('id-ID')}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {couriers.length === 0 && <p className="text-xs text-muted-foreground">{t(lang, 'noCourier')}</p>}
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      {[
                        { id: 'COD', label: 'COD', Icon: Banknote },
                        { id: 'Transfer', label: 'Transfer', Icon: CreditCard },
                        { id: 'QRIS', label: 'QRIS', Icon: QrCode },
                      ].map(({ id, label, Icon }) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setPaymentMethod(id)}
                          className={`flex h-9 items-center justify-center gap-1.5 rounded-lg border text-xs font-medium transition-[color,background-color,border-color,opacity,transform,box-shadow] ${paymentMethod === id ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-400' : 'border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400'}`}
                        >
                          <Icon className="h-4 w-4" />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground">{t(lang, 'paymentNote')}</p>
                  </div>
                </div>
              </>
            )}
          </div>
          {cart.length > 0 && (
            <SheetFooter className="flex-col gap-3 border-t border-slate-200 bg-slate-50/80 p-5 dark:border-slate-800 dark:bg-slate-900/60 sm:flex-col sm:space-x-0">
              <div className="w-full space-y-1 text-xs">
                <div className="flex justify-between text-slate-600 dark:text-slate-400"><span>{t(lang, 'subtotal')}</span><span>Rp{subtotal.toLocaleString('id-ID')}</span></div>
                {discount > 0 && <div className="flex justify-between font-medium text-blue-600 dark:text-blue-400"><span>{t(lang, 'discountCoupon')}{coupon ? ` (${coupon.code})` : ''}</span><span>− Rp{discount.toLocaleString('id-ID')}</span></div>}
                <div className="flex justify-between text-slate-600 dark:text-slate-400"><span>{t(lang, 'shippingCost', { courier: selectedCourier.name })}</span><span>{shippingCost === 0 ? t(lang, 'free') : `Rp${shippingCost.toLocaleString('id-ID')}`}</span></div>
                <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-semibold dark:border-slate-800 sm:text-base"><span>{t(lang, 'totalPay')}</span><span>Rp{total.toLocaleString('id-ID')}</span></div>
              </div>
              <Button disabled={checkoutState !== ''} aria-busy={checkoutState === 'proses'} className={`h-10 w-full gap-2 text-sm font-semibold shadow-sm ${checkoutState === 'sukses' ? 'bg-emerald-700 text-white hover:bg-emerald-700' : 'bg-blue-600 hover:bg-blue-700'}`} onClick={checkout}>
                {checkoutState === 'sukses' ? <><Check className="h-4 w-4" /><span>{t(lang, 'orderRecorded')}</span></>
                  : checkoutState === 'proses' ? <><Loader2 className="h-4 w-4 animate-spin" /><span>{t(lang, 'orderProcessing')}</span></>
                  : <><span>{t(lang, 'createOrder')}</span><ArrowRight className="h-4 w-4" /></>}
              </Button>
              <p className="text-center text-xs text-muted-foreground">{t(lang, 'orderNote')}</p>
            </SheetFooter>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
