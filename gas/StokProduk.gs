// StokProduk.gs — helper stok/lot/harga/invoice/PO turunan. Dipecah dari Code.gs 2026-11-30, tanpa perubahan logika.


/* ------------------------------------------------------------------ */
/* Stok — products.stock adalah SATU-SATUNYA sumber kebenaran stok.    */
/* Semua perubahan lewat applyStockChanges_ (+ stock move).            */
/* ------------------------------------------------------------------ */
function getProductsMap_(ss) {
  const map = {};
  for (const p of readSheet_(ss, 'produk')) map[String(p.id)] = p;
  return map;
}

/* ------------------------------------------------------------------ */
/* Varian produk (ukuran/warna/dll) — bentuk sama dengan React         */
/* (src/lib/variants.js): p.variants = [{id,name,sku,price,buyPrice,  */
/* stock}] di kolom JSON `variants` sheet produk. Bila produk punya   */
/* varian, p.stock SELALU gabungan stok varian. Produk lama tanpa     */
/* varian (kolom kosong/JSON rusak) berjalan persis seperti sebelum-  */
/* nya: stok & harga dari field produk.                               */
/* ------------------------------------------------------------------ */
// Bersihkan daftar varian mentah: baris tanpa nama dibuang, id kosong/
// ganda diberi id turunan stabil per posisi, harga kosong = harga
// produk, stok bilangan bulat >= 0. buyPrice hanya disimpan bila > 0.
function normalizeVariants_(raw, fallbackPrice) {
  let list = raw;
  if (typeof list === 'string') {
    try { list = JSON.parse(list); } catch (e) { return []; }
  }
  if (!Array.isArray(list)) return [];
  const seen = {};
  const out = [];
  list.forEach(function (v, i) {
    if (!v || typeof v !== 'object') return;
    const name = String(v.name || '').trim().slice(0, 80);
    if (!name) return;
    let id = String(v.id || '').trim() || ('var-' + (i + 1));
    if (seen[id]) id = id + '-' + (i + 1);
    seen[id] = true;
    const price = (v.price === '' || v.price == null)
      ? Math.max(0, num_(fallbackPrice)) : Math.max(0, num_(v.price));
    const row = { id: id, name: name, price: price,
      stock: Math.max(0, Math.floor(num_(v.stock))) };
    const sku = String(v.sku || '').trim();
    if (sku) row.sku = sku.slice(0, 64);
    if (num_(v.buyPrice) > 0) row.buyPrice = num_(v.buyPrice);
    if (Math.floor(num_(v.damagedStock)) > 0) row.damagedStock = Math.floor(num_(v.damagedStock));
    out.push(row);
  });
  return out;
}

function variantsOf_(p) {
  return p ? normalizeVariants_(p.variants, p.price) : [];
}

function variantById_(p, variantId) {
  if (!variantId) return null;
  const vs = variantsOf_(p);
  for (const v of vs) if (String(v.id) === String(variantId)) return v;
  return null;
}

// Stok total produk: gabungan varian bila ada, selain itu p.stock lama.
function productStock_(p) {
  const vs = variantsOf_(p);
  if (vs.length) return vs.reduce(function (s, v) { return s + v.stock; }, 0);
  return Math.max(0, num_(p && p.stock));
}

// Stok pilihan ini: varian terpilih, atau total bila tanpa varian.
// variantId terisi tapi tidak ketemu = 0 (jangan jual varian lain).
function variantStock_(p, variantId) {
  const vs = variantsOf_(p);
  if (!vs.length) return Math.max(0, num_(p && p.stock));
  const v = variantById_(p, variantId);
  return v ? v.stock : 0;
}

// Samakan baris produk sebelum disimpan: varian dibersihkan dan
// p.stock dihitung ulang dari gabungan varian. Tanpa varian, kolom
// variants dikosongkan supaya tidak ada sisa JSON basi.
function syncProductVariants_(p) {
  const vs = variantsOf_(p);
  if (vs.length) {
    p.variants = vs;
    p.stock = vs.reduce(function (s, v) { return s + v.stock; }, 0);
    p.damagedStock = vs.reduce(function (s, v) { return s + num_(v.damagedStock); }, 0);
  } else {
    p.variants = '';
  }
  return p;
}

// Varian untuk publik (etalase): hanya id/nama/harga/stok. SKU dan
// buyPrice (HPP) TIDAK keluar. price = harga efektif (diskon produk
// berlaku), compareAtPrice = harga varian sebelum diskon.
function publicVariants_(p) {
  return variantsOf_(p).map(function (v) {
    return { id: v.id, name: v.name, price: effPrice_(p, v),
      compareAtPrice: num_(v.price), stock: v.stock };
  });
}

// AVCO: rata-rata tertimbang dari riwayat pembelian (qty>0, cost>0).
function getAverageCost_(ss, productId) {
  let totQty = 0, totCost = 0;
  for (const po of readSheet_(ss, 'pembelian')) {
    for (const it of (po.items || [])) {
      if (String(it.productId) === String(productId) && num_(it.qty) > 0 && num_(it.cost) > 0) {
        totQty += num_(it.qty); totCost += num_(it.qty) * num_(it.cost);
      }
    }
  }
  if (totQty > 0) return totCost / totQty;
  const p = findRow_(ss, 'produk', productId);
  if (p) return num_(p.buyPrice, num_(p.cost, 0));
  return 0;
}

// changes: [{productId, qty, variantId?}] qty bertanda (+ masuk /
// - keluar). Tolak bila stok jadi minus. Tulis move per perubahan.
// Produk bervarian: variantId terisi mengubah varian itu saja
// (variantId tidak ketemu = error, jangan kurangi varian lain);
// tanpa variantId (jalur lama: pembelian/opname/komponen paket)
// keluar FIFO dari varian pertama yang berisi, masuk ke varian
// pertama — total tetap gabungan varian, tidak pernah desinkron.
// Validasi digabung per produk+varian dulu (dua baris produk sama
// tidak bisa sama-sama lolos cek stok yang sama), baru ditulis.
function applyStockChanges_(ss, changes, type, ref, from, to, user) {
  const products = getProductsMap_(ss);
  // Simulasi di salinan varian supaya validasi gabungan akurat dan
  // tidak ada tulisan separuh jalan bila satu baris gagal.
  const sim = {};
  for (const ch of changes) {
    const p = products[String(ch.productId)];
    if (!p) throw new Error('Produk tidak ditemukan: ' + ch.productId);
    const key = String(p.id);
    if (!sim[key]) {
      sim[key] = { p: p, variants: variantsOf_(p), stock: num_(p.stock), damagedStock: num_(p.damagedStock) };
    }
    const s = sim[key];
    const qty = num_(ch.qty);
    // Retur rusak/cacat: stok rusak terpisah, stok jual tidak berubah.
    if (ch.condition === 'damaged') {
      if (qty <= 0) throw new Error('Qty retur rusak harus lebih dari 0.');
      if (s.variants.length) {
        const v = ch.variantId ? s.variants.filter(function (x) { return String(x.id) === String(ch.variantId); })[0] : s.variants[0];
        if (!v) throw new Error('Varian tidak ditemukan: ' + p.name + ' (' + ch.variantId + ').');
        v.damagedStock = num_(v.damagedStock) + qty;
        s.damagedStock = s.variants.reduce(function (a, x) { return a + num_(x.damagedStock); }, 0);
      } else {
        if (ch.variantId) throw new Error('Varian tidak ditemukan: ' + p.name + ' (' + ch.variantId + ').');
        s.damagedStock += qty;
      }
      continue;
    }
    if (s.variants.length) {
      if (ch.variantId) {
        const v = s.variants.filter(function (x) {
          return String(x.id) === String(ch.variantId);
        })[0];
        if (!v) throw new Error('Varian tidak ditemukan: ' + p.name + ' (' + ch.variantId + ').');
        if (v.stock + qty < 0) {
          throw new Error('Stok ' + p.name + ' — ' + v.name + ' tidak cukup (sisa ' + v.stock + ', butuh ' + (-qty) + ').');
        }
        v.stock += qty;
      } else if (qty > 0) {
        s.variants[0].stock += qty;
      } else {
        let sisa = -qty;
        const total = s.variants.reduce(function (a, v) { return a + v.stock; }, 0);
        if (total < sisa) {
          throw new Error('Stok ' + p.name + ' tidak cukup (sisa ' + total + ', butuh ' + sisa + ').');
        }
        for (const v of s.variants) {
          if (!sisa) break;
          const ambil = Math.min(v.stock, sisa);
          v.stock -= ambil;
          sisa -= ambil;
        }
      }
      s.stock = s.variants.reduce(function (a, v) { return a + v.stock; }, 0);
    } else {
      if (ch.variantId) {
        throw new Error('Varian tidak ditemukan: ' + p.name + ' (' + ch.variantId + ').');
      }
      if (s.stock + qty < 0) {
        throw new Error('Stok ' + p.name + ' tidak cukup (sisa ' + s.stock + ', butuh ' + (-qty) + ').');
      }
      s.stock += qty;
    }
  }
  const written = {};
  for (const ch of changes) {
    const p = products[String(ch.productId)];
    const s = sim[String(p.id)];
    if (!written[String(p.id)]) {
      written[String(p.id)] = true;
      if (s.variants.length) p.variants = s.variants;
      p.stock = s.stock;
      p.damagedStock = s.damagedStock;
      upsertRow_(ss, 'produk', p);
    }
    const v = ch.variantId ? variantById_(p, ch.variantId) : null;
    appendRow_(ss, 'tk_stock_moves', {
      id: uid_('mv_'), date: nowIso_(), productId: p.id,
      productName: v ? (p.name + ' — ' + v.name) : p.name,
      qty: num_(ch.qty), type: ch.condition === 'damaged' ? 'return-damaged' : type, ref: ref || '', from: from || '', to: to || '',
      lot: ch.lot || '', user: user || ''
    });
  }
}

// FEFO: lot paling dekat kedaluwarsa keluar dulu (tanpa expiry = paling akhir).
function pickFefoLots_(ss, productId, qty, warehouseId) {
  let lots = readSheet_(ss, 'tk_lots').filter(function (l) {
    return String(l.productId) === String(productId) && num_(l.qty) > 0 &&
      (!warehouseId || String(l.warehouseId) === String(warehouseId));
  });
  lots.sort(function (a, b) {
    if (!a.expiryDate && !b.expiryDate) return 0;
    if (!a.expiryDate) return 1;
    if (!b.expiryDate) return -1;
    return String(a.expiryDate).localeCompare(String(b.expiryDate));
  });
  const picked = [];
  let need = num_(qty);
  for (const l of lots) {
    if (need <= 0) break;
    const take = Math.min(num_(l.qty), need);
    picked.push({ lot: l, qty: take });
    need -= take;
  }
  return { picked: picked, shortfall: need };
}

function consumeLots_(ss, picked) {
  for (const p of picked) {
    const lot = p.lot;
    lot.qty = Math.max(0, num_(lot.qty) - num_(p.qty));
    upsertRow_(ss, 'tk_lots', lot);
  }
}

// Harga efektif produk (diskon %): round(price * (1 - discount/100)).
// variant (objek varian atau variantId) opsional: harga dasarnya
// harga varian, diskon % produk tetap berlaku — pola React effPriceFor.
function effPrice_(p, variant) {
  let base = num_(p && p.price);
  if (variant) {
    const v = (typeof variant === 'object') ? variant : variantById_(p, variant);
    if (v && v.price != null && v.price !== '') base = num_(v.price);
  }
  return Math.max(0, Math.round(base * (1 - num_(p && p.discount) / 100)));
}

function priceForPricelist_(ss, product, pricelistId, variant) {
  let adj = 0;
  if (pricelistId) {
    const pl = findRow_(ss, 'tk_pricelists', pricelistId);
    if (pl) adj = num_(pl.adjustment);
  }
  return Math.max(0, Math.round(effPrice_(product, variant) * (1 + adj / 100)));
}

// Status turunan invoice (G1 §3 / G3 §4): Dibayar/DP/Sebagian/Jatuh Tempo/Menunggu.
function invoiceDerived_(inv) {
  const total = num_(inv.total), paid = invoicePaid_(inv);
  const due = inv.dueDate || inv.due || (inv.at ? addDaysStr_(String(inv.at).slice(0, 10), 14) : '');
  let status = 'Menunggu';
  if (paid >= total && total > 0) status = 'Dibayar';
  else if (paid > 0 && inv.isDP) status = 'DP';
  else if (paid > 0) status = 'Sebagian';
  else if (due && due < todayStr_()) status = 'Jatuh Tempo';
  return { status: status, paid: paid, remaining: Math.max(0, total - paid),
    dueDate: due, daysOverdue: (due && due < todayStr_() && paid < total) ? daysBetween_(due, todayStr_()) : 0 };
}

function invoicePaid_(inv) {
  if (Array.isArray(inv.payments) && inv.payments.length) {
    return inv.payments.reduce(function (s, p) { return s + num_(p.amount); }, 0);
  }
  return num_(inv.paidAmount);
}

// Status PO turunan dari receivedQty (G2 §8).
function derivePOStatus_(po) {
  const items = po.items || [];
  const totQty = items.reduce(function (s, it) { return s + num_(it.qty); }, 0);
  const totRecv = items.reduce(function (s, it) { return s + num_(it.receivedQty); }, 0);
  if (po.status === 'Dibatalkan' || po.status === 'Selesai') return po.status;
  if (totQty > 0 && totRecv >= totQty) return 'Diterima Penuh';
  if (totRecv > 0) return 'Diterima Sebagian';
  return po.status || 'Draft';
}

function deriveBillStatus_(bill) {
  const total = num_(bill.total);
  const paid = (bill.payments || []).reduce(function (s, p) { return s + num_(p.amount); }, 0);
  if (paid >= total && total > 0) return 'Lunas';
  if (bill.dueDate && String(bill.dueDate).slice(0, 10) < todayStr_() && paid < total) return 'Jatuh Tempo';
  if (paid > 0) return 'Sebagian';
  return 'Belum Dibayar';
}
