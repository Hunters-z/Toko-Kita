// ApiToko.gs — toko online publik + checkout online (versi ringan: tanpa
// keranjang terbengkalai & klik kampanye; kupon dikembalikan restore-b).
// Dipecah dari Code.gs 2026-11-30.


/* ------------------------------------------------------------------ */
/* Toko online publik + pesanan online (G1 §8, G4 §6).                 */
/* Checkout publik TANPA login (Web App "Anyone"); stok baru berkurang */
/* saat admin menandai Dibayar (atomik).                                */
/* ------------------------------------------------------------------ */
// Validasi kupon BERSAMA (F1/F5 toko-ringan-1): dipakai gasStoreCheckout,
// gasValidateCoupon, dan posCheckout_ (ApiPos.gs). Hanya memvalidasi +
// mengembalikan baris kupon; TIDAK menaikkan usedCount — itu urusan
// pemanggil (POS saat checkout, toko online saat dibayar — lihat F6).
// Kembalikan { ok:true, coupon } atau { ok:false, error }.
function validateCoupon_(ss, code, subtotal) {
  const c = readSheet_(ss, 'tk_coupons').filter(function (x) { return String(x.code).toUpperCase() === String(code).toUpperCase(); })[0];
  if (!c) return { ok: false, error: 'Kupon tidak ditemukan.' };
  if (!c.active || String(c.active).toLowerCase() === 'false') return { ok: false, error: 'Kupon tidak aktif.' };
  if (c.validFrom && todayStr_() < String(c.validFrom).slice(0, 10)) return { ok: false, error: 'Kupon belum berlaku.' };
  if (c.expiresAt && todayStr_() > String(c.expiresAt).slice(0, 10)) return { ok: false, error: 'Kupon sudah kedaluwarsa.' };
  if (num_(c.usageLimit) > 0 && num_(c.usedCount) >= num_(c.usageLimit)) return { ok: false, error: 'Kupon sudah mencapai batas pemakaian.' };
  if (num_(subtotal) < num_(c.minPurchase)) return { ok: false, error: 'Kupon butuh pembelian minimal Rp' + num_(c.minPurchase) + '.' };
  return { ok: true, coupon: c };
}


// N2 (toko-ringan-1): samarkan + throttle endpoint publik gasValidateCoupon.
// Satu pesan generik untuk SEMUA alasan gagal — penyerang tidak bisa lagi
// membedakan kode tidak ada / tidak aktif / belum berlaku / kedaluwarsa /
// kuota habis / di bawah minimal belanja. validateCoupon_ sendiri tetap
// spesifik (dipakai posCheckout_ yang butuh token; gasStoreCheckout
// menyamarkan di titik panggilnya) — yang disamarkan hanya jalur publik
// tanpa token.
// Throttle global: 10 gagal -> kunci 10 menit, di sheet tk_login_attempts
// (sensitif, tidak keluar lewat API) dengan kunci 'coupon-validate' — pola
// sama seperti throttle login (ApiAuth.gs:42-62), memakai helper
// getAttempt_/clearLoginAttempt_ yang sudah ada. Ambang 10 (bukan 5 seperti
// login): laju tebak berkelanjutan tetap ~1/menit, tapi pelanggan sah yang
// salah ketik beberapa kali tidak langsung terkunci. Trade-off: kunci ini
// GLOBAL (endpoint anonim, tanpa identitas pemanggil) — satu penyerang yang
// menembak 10x bisa mengunci validasi kupon untuk semua pelanggan selama
// 10 menit; itu harga yang dibayar supaya oracle tertutup.
var COUPON_GENERIC_ERROR_ = 'Kupon tidak valid atau tidak memenuhi syarat.';
var MAX_COUPON_ATTEMPTS_ = 10;
var COUPON_LOCK_MS_ = 10 * 60 * 1000;

function couponLockError_(ss) {
  const a = getAttempt_(ss, 'coupon-validate');
  if (a.lockedUntil && new Date(a.lockedUntil).getTime() > Date.now()) {
    return { ok: false, error: 'Terlalu banyak percobaan kupon. Coba lagi nanti.' };
  }
  return null;
}

function recordCouponFail_(ss) {
  const a = getAttempt_(ss, 'coupon-validate');
  const fails = num_(a.failCount, 0) + 1;
  const lockedUntil = fails >= MAX_COUPON_ATTEMPTS_
    ? new Date(Date.now() + COUPON_LOCK_MS_).toISOString() : '';
  upsertRow_(ss, 'tk_login_attempts', { key: 'coupon-validate', failCount: fails, lockedUntil: lockedUntil });
  return fails;
}


// Pratinjau kupon publik (F1 toko-ringan-1): validasi server-side TANPA
// token, dipakai Storefront.applyCoupon() — ganti lookup array kupon lokal
// yang dulu memuat seluruh sheet tk_coupons ke setiap pengunjung.
// Rumus diskon SAMA seperti gasStoreCheckout (persen tanpa batas atas,
// fixed dibatasi subtotal).
function gasValidateCoupon(code, subtotal) {
  if (!code || String(code).trim() === '') return { ok: false, error: 'Kode kupon wajib diisi.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheets_(ss);
  // N2: cek throttle dulu — pemanggil yang terkunci tidak mendapat sinyal
  // apa pun dari endpoint ini.
  const locked = couponLockError_(ss);
  if (locked) return locked;
  const v = validateCoupon_(ss, code, subtotal);
  if (!v.ok) {
    recordCouponFail_(ss);
    return { ok: false, error: COUPON_GENERIC_ERROR_ };
  }
  clearLoginAttempt_(ss, 'coupon-validate');
  const c = v.coupon;
  const sub = num_(subtotal);
  const discount = c.type === 'percent' ? Math.round(sub * num_(c.value) / 100) : Math.min(num_(c.value), sub);
  return { ok: true, code: c.code, discount: discount };
}


function gasGetPublicStore() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheets_(ss);
  const web = readSheet_(ss, 'website')[0] || {};
  // F9: hanya kolom publik produk yang dipakai renderStore() Storefront.html
  // (id, name, emoji, price, stock, photoUrl, photo). buyPrice/cost (HPP),
  // minStock, barcode, code, sku TIDAK keluar ke publik.
  const products = readSheet_(ss, 'produk').filter(function (p) { return productStock_(p) > 0; })
    .map(function (p) { return { id: p.id, name: p.name, emoji: p.emoji,
      price: effPrice_(p), compareAtPrice: num_(p.price),
      discount: Math.max(0, Math.min(100, num_(p.discount))),
      stock: productStock_(p), photoUrl: p.photoUrl || '', photo: p.photo || '',
      variants: publicVariants_(p) }; });
  // F1: coBought dihitung server-side dari transaksi (ganti txs mentah yang
  // dulu dibaca Storefront via gasGet). coBought[productId] = daftar id produk
  // yang paling sering dibeli bersamaan (maks 4, urut frekuensi). Transaksi
  // yang dibatalkan tidak dihitung.
  const pairCount = {};
  for (const t of readSheet_(ss, 'transaksi')) {
    if (t.status === 'dibatalkan') continue;
    const ids = (t.items || []).map(function (it) { return String(it.productId || it.id || ''); }).filter(Boolean);
    const uniq = ids.filter(function (v, i, a) { return a.indexOf(v) === i; });
    for (const a of uniq) for (const b of uniq) {
      if (a === b) continue;
      pairCount[a + '|' + b] = (pairCount[a + '|' + b] || 0) + 1;
    }
  }
  const coBought = {};
  for (const k in pairCount) {
    const parts = k.split('|');
    (coBought[parts[0]] = coBought[parts[0]] || []).push({ id: parts[1], n: pairCount[k] });
  }
  for (const k in coBought) {
    coBought[k].sort(function (x, y) { return y.n - x.n; });
    coBought[k] = coBought[k].slice(0, 4).map(function (x) { return x.id; });
  }
  return { ok: true,
    storeName: web.storeName || web.title || 'Toko Kita',
    contactPhone: web.contactPhone || '', openingHours: web.openingHours || '',
    heroTitle: web.heroTitle || web.title || '', heroSubtitle: web.heroSubtitle || web.subtitle || '',
    heroImageUrl: web.heroImageUrl || '', promoBanner: web.promoBanner || '',
    promoBannerActive: web.promoBannerActive, featuredProductIds: web.featuredProductIds || [],
    couriers: web.couriers || [], isOnlineStoreActive: web.isOnlineStoreActive !== false && String(web.isOnlineStoreActive).toLowerCase() !== 'false',
    seoTitle: web.seoTitle || '', seoDescription: web.seoDescription || '',
    products: products, coBought: coBought };
}


function gasStoreCheckout(order) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  if (!order || !order.customerName || !order.phone) return { ok: false, error: 'Nama dan nomor HP wajib diisi.' };
  if (!Array.isArray(order.items) || !order.items.length) return { ok: false, error: 'Keranjang kosong.' };
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const web = readSheet_(ss, 'website')[0] || {};
      if (web.isOnlineStoreActive === false || String(web.isOnlineStoreActive).toLowerCase() === 'false') {
        return { ok: false, error: 'Toko online sedang tidak aktif.' };
      }
      const products = getProductsMap_(ss);
      let subtotal = 0;
      const items = [];
      for (const it of order.items) {
        const p = products[String(it.id || it.productId)];
        if (!p) return { ok: false, error: 'Produk tidak ditemukan: ' + (it.id || it.productId) };
        const qty = Math.max(1, Math.floor(num_(it.qty, 1)));
        // Varian: produk bervarian WAJIB memilih varian yang ada;
        // stok + harga yang dicek/ditagih adalah varian terpilih.
        const vs = variantsOf_(p);
        let variant = null;
        if (vs.length) {
          variant = variantById_(p, it.variantId);
          if (!variant) return { ok: false, error: 'Pilih varian untuk ' + p.name + '.' };
          if (qty > variant.stock) return { ok: false, error: 'Stok ' + p.name + ' — ' + variant.name + ' tidak cukup.' };
        } else if (qty > num_(p.stock)) {
          return { ok: false, error: 'Stok ' + p.name + ' tidak cukup.' };
        }
        const unit = effPrice_(p, variant);
        subtotal += unit * qty;
        items.push(variant
          ? { id: p.id, name: p.name + ' — ' + variant.name, price: unit, qty: qty,
              variantId: variant.id, variantName: variant.name }
          : { id: p.id, name: p.name, price: unit, qty: qty });
      }
      let discount = 0, couponCode = '';
      if (order.couponCode) {
        // F5: validasi kupon bersama (termasuk minPurchase) — sama seperti POS.
        // N2: pesan gagal DISAMARKAN (jalur publik tanpa token) — validateCoupon_
        // yang spesifik hanya dipakai POS (butuh token); checkout publik tidak
        // boleh jadi oracle kedua setelah gasValidateCoupon.
        const v = validateCoupon_(ss, order.couponCode, subtotal);
        if (!v.ok) return { ok: false, error: COUPON_GENERIC_ERROR_ };
        const c = v.coupon;
        discount = c.type === 'percent' ? Math.round(subtotal * num_(c.value) / 100) : Math.min(num_(c.value), subtotal);
        couponCode = c.code;
      }
      let shippingCost = 0, courierName = '';
      if (order.courierId && order.courierId !== 'ambil') {
        const couriers = web.couriers || [];
        const cour = couriers.filter(function (x) { return String(x.id) === String(order.courierId); })[0];
        if (!cour) return { ok: false, error: 'Kurir tidak ditemukan.' };
        shippingCost = num_(cour.cost);
        courierName = cour.name;
        if (!order.address) return { ok: false, error: 'Alamat wajib diisi bila dikirim kurir.' };
      }
      const total = Math.max(0, subtotal - discount + shippingCost);
      const number = 'ONL-' + yyyymmdd_() + '-' + pad_(nextNumber_('ONL-' + yyyymmdd_()), 3);
      const row = { id: 'ONL-' + uid_(''), number: number, customerName: order.customerName,
        phone: order.phone, address: order.address || '', items: items, subtotal: subtotal,
        discount: discount, couponCode: couponCode, shippingCost: shippingCost,
        courierId: order.courierId || 'ambil', courierName: courierName, total: total,
        paymentMethod: order.paymentMethod || 'COD', status: 'Menunggu Bayar', resi: '',
        stockApplied: false, txId: '', paidAt: '', shippedAt: '', completedAt: '',
        cancelledAt: '', salesOrderCreated: false, createdAt: nowIso_() };
      appendRow_(ss, 'tk_online_orders', row);
      // F6/F8: usedCount TIDAK naik di sini — kupon baru terpakai saat pesanan
      // dibayar (gasOnlineOrderPay). Checkout fiktif berulang tidak lagi
      // menghabiskan kuota.
      return { ok: true, order: row };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}


// Tandai Bayar: cek stok + kurangi stok + tulis tx — SATU transaksi atomik.
function gasOnlineOrderPay(token, orderId) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const o = findRow_(ss, 'tk_online_orders', orderId);
      if (!o) return { ok: false, error: 'Pesanan tidak ditemukan.' };
      if (o.status !== 'Menunggu Bayar') return { ok: false, error: 'Pesanan berstatus ' + o.status + '.' };
      if (o.stockApplied) return { ok: false, error: 'Stok sudah diterapkan untuk pesanan ini.' };
      const products = getProductsMap_(ss);
      const lacking = [];
      for (const it of (o.items || [])) {
        const p = products[String(it.id)];
        const sisa = p ? variantStock_(p, it.variantId) : 0;
        if (!p || sisa < num_(it.qty)) lacking.push((it.name || (p ? p.name : it.id)) + ' (sisa ' + sisa + ')');
      }
      if (lacking.length) return { ok: false, error: 'Stok tidak cukup: ' + lacking.join(', ') };
      applyStockChanges_(ss, o.items.map(function (it) {
          return { productId: it.id, qty: -num_(it.qty), variantId: it.variantId || '' };
        }), 'sale', o.number, '', '', sessionUserName_(auth.session));
      const txId = 'TX-' + uid_('');
      const tx = { id: txId, date: nowIso_(),
        items: o.items.map(function (it) { return { productId: it.id, name: it.name, qty: it.qty, price: it.price,
          variantId: it.variantId || '', variantName: it.variantName || '', cost: getAverageCost_(ss, it.id) }; }),
        sub: num_(o.subtotal), disc: num_(o.discount), tax: 0, total: num_(o.total),
        method: 'Online Store - ' + (o.paymentMethod || 'COD'),
        customerName: o.customerName + ' - ' + o.phone, status: 'selesai',
        onlineOrderId: o.id, shippingCost: num_(o.shippingCost) };
      appendRow_(ss, 'transaksi', tx);
      o.stockApplied = true; o.status = 'Dibayar'; o.paidAt = nowIso_(); o.txId = txId;
      upsertRow_(ss, 'tk_online_orders', o);
      // F6: kupon baru terpakai di sini (saat dibayar). Idempoten: fungsi ini
      // menolak pesanan yang statusnya bukan 'Menunggu Bayar', jadi bayar 2x
      // tidak menaikkan usedCount 2x.
      if (o.couponCode) {
        const c = readSheet_(ss, 'tk_coupons').filter(function (x) { return String(x.code) === o.couponCode; })[0];
        if (c) { c.usedCount = num_(c.usedCount) + 1; upsertRow_(ss, 'tk_coupons', c); }
      }
      return { ok: true, order: o, txId: txId };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}

function gasOnlineOrderShip(token, orderId, resi) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (!resi) return { ok: false, error: 'Nomor resi wajib diisi.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const o = findRow_(ss, 'tk_online_orders', orderId);
  if (!o) return { ok: false, error: 'Pesanan tidak ditemukan.' };
  if (o.status !== 'Dibayar') return { ok: false, error: 'Pesanan harus Dibayar dulu.' };
  o.status = 'Dikirim'; o.resi = resi; o.shippedAt = nowIso_();
  upsertRow_(ss, 'tk_online_orders', o);
  return { ok: true, order: o };
}

function gasOnlineOrderComplete(token, orderId) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const o = findRow_(ss, 'tk_online_orders', orderId);
      if (!o) return { ok: false, error: 'Pesanan tidak ditemukan.' };
      if (o.status !== 'Dikirim') return { ok: false, error: 'Pesanan harus Dikirim dulu.' };
      o.status = 'Selesai'; o.completedAt = nowIso_();
      try {
        const so = gasCreateSalesOrder(token, { customerId: '', customerName: o.customerName,
          lines: o.items.map(function (it) { return { productId: it.id, name: it.name, qty: it.qty, price: it.price,
            variantId: it.variantId || '', variantName: it.variantName || '', discount: 0 }; }),
          taxOn: false, source: 'online', status: 'Quotation' });
        if (so.ok) { o.salesOrderCreated = true; }
      } catch (e) { o.salesOrderCreated = false; }
      upsertRow_(ss, 'tk_online_orders', o);
      return { ok: true, order: o };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}

function gasOnlineOrderCancel(token, orderId) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const o = findRow_(ss, 'tk_online_orders', orderId);
      if (!o) return { ok: false, error: 'Pesanan tidak ditemukan.' };
      if (o.status === 'Selesai' || o.status === 'Dibatalkan') {
        return { ok: false, error: 'Pesanan ' + o.status + ' tidak bisa dibatalkan.' };
      }
      const wasPaid = !!o.paidAt;
      // N1 (toko-ringan-1): pulihkan stok/transaksi juga bila 'Dikirim' —
      // stok dikurangi saat bayar (stockApplied) dan belum ada SO yang perlu
      // diurai (SO baru dibuat saat 'Selesai'); kondisi disamakan dengan
      // 'Dibayar' — aksi yang sebelumnya diizinkan tidak diblokir.
      if ((o.status === 'Dibayar' || o.status === 'Dikirim') && o.stockApplied) {
        applyStockChanges_(ss, o.items.map(function (it) {
            return { productId: it.id, qty: num_(it.qty), variantId: it.variantId || '' };
          }), 'return', o.number, '', '', sessionUserName_(auth.session));
        if (o.txId) {
          const tx = findRow_(ss, 'transaksi', o.txId);
          if (tx) { tx.status = 'dibatalkan'; upsertRow_(ss, 'transaksi', tx); }
        }
        o.stockApplied = false;
      }
      // F6: pesanan yang SUDAH dibayar lalu dibatalkan mengembalikan kuota
      // kupon (-1, floor 0). Pesanan yang belum dibayar tidak pernah
      // menaikkan usedCount (lihat F6 di gasStoreCheckout), jadi tidak ada
      // yang dikembalikan.
      if (wasPaid && o.couponCode) {
        const c = readSheet_(ss, 'tk_coupons').filter(function (x) { return String(x.code) === o.couponCode; })[0];
        if (c) { c.usedCount = Math.max(0, num_(c.usedCount) - 1); upsertRow_(ss, 'tk_coupons', c); }
      }
      o.status = 'Dibatalkan'; o.cancelledAt = nowIso_();
      upsertRow_(ss, 'tk_online_orders', o);
      return { ok: true, order: o };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}


