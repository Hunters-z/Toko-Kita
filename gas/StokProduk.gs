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

// changes: [{productId, qty}] qty bertanda (+ masuk / - keluar).
// Tolak bila stok jadi minus. Tulis move per perubahan.
function applyStockChanges_(ss, changes, type, ref, from, to, user) {
  const products = getProductsMap_(ss);
  for (const ch of changes) {
    const p = products[String(ch.productId)];
    if (!p) throw new Error('Produk tidak ditemukan: ' + ch.productId);
    if (num_(p.stock) + num_(ch.qty) < 0) {
      throw new Error('Stok ' + p.name + ' tidak cukup (sisa ' + num_(p.stock) + ', butuh ' + (-num_(ch.qty)) + ').');
    }
  }
  for (const ch of changes) {
    const p = products[String(ch.productId)];
    p.stock = num_(p.stock) + num_(ch.qty);
    upsertRow_(ss, 'produk', p);
    appendRow_(ss, 'tk_stock_moves', {
      id: uid_('mv_'), date: nowIso_(), productId: p.id, productName: p.name,
      qty: num_(ch.qty), type: type, ref: ref || '', from: from || '', to: to || '',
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
function effPrice_(p) {
  return Math.max(0, Math.round(num_(p.price) * (1 - num_(p.discount) / 100)));
}

function priceForPricelist_(ss, product, pricelistId) {
  let adj = 0;
  if (pricelistId) {
    const pl = findRow_(ss, 'tk_pricelists', pricelistId);
    if (pl) adj = num_(pl.adjustment);
  }
  return Math.max(0, Math.round(effPrice_(product) * (1 + adj / 100)));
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
