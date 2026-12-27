// ApiPos.gs — sesi kasir, checkout POS, retur, piutang kasir. Dipecah dari Code.gs 2026-11-30, tanpa perubahan logika.


/* ------------------------------------------------------------------ */
/* POS — checkout dkk. SATU call server + LockService (G1 §2, G2 §14). */
/* ------------------------------------------------------------------ */
function gasOpenPosSession(token, cashier, openingCash) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  return withLock_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const open = readSheet_(ss, 'tk_pos_sessions').filter(function (s) { return s.status === 'open'; });
    if (open.length) return { ok: false, error: 'Masih ada sesi kasir terbuka (' + open[0].id + '). Tutup dulu.' };
    const id = 'SES-' + pad_(nextNumber_('SES'), 4);
    const row = { id: id, cashier: cashier || sessionUserName_(auth.session),
      openedAt: nowIso_(), closedAt: '', openingCash: round_(openingCash),
      cashSales: 0, nonCashSales: 0, totalSales: 0, txCount: 0, cashReturns: 0,
      status: 'open', closingCash: '', expectedCash: '', difference: '' };
    appendRow_(ss, 'tk_pos_sessions', row);
    return { ok: true, session: row };
  });
}

function gasClosePosSession(token, sessionId, closingCash) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  return withLock_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const s = findRow_(ss, 'tk_pos_sessions', sessionId);
    if (!s || s.status !== 'open') return { ok: false, error: 'Sesi tidak ditemukan atau sudah ditutup.' };
    const expected = round_(s.openingCash) + round_(s.cashSales) - round_(s.cashReturns);
    s.closedAt = nowIso_();
    s.closingCash = round_(closingCash);
    s.expectedCash = expected;
    s.difference = round_(closingCash) - expected;
    s.status = 'closed';
    upsertRow_(ss, 'tk_pos_sessions', s);
    return { ok: true, session: s };
  });
}


// Checkout POS. payload: { items:[{productId,qty,isBundle?}], customerId,
// method, pays:[{method,paid,tendered}], couponCode, giftCardCode,
// loyaltyPointsUsed, sessionId, ppnOn, cashier }
function gasPosCheckout(token, payload) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () { return posCheckout_(auth.session, payload); });
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

function posCheckout_(session, payload) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const p = payload || {};
  if (!Array.isArray(p.items) || !p.items.length) throw new Error('Keranjang kosong.');
  const sess = findRow_(ss, 'tk_pos_sessions', p.sessionId);
  if (!sess || sess.status !== 'open') throw new Error('Tidak ada sesi kasir terbuka. Buka sesi dulu.');
  const products = getProductsMap_(ss);
  const ppnOn = (p.ppnOn != null) ? !!p.ppnOn : String(getSetting_(ss, 'ppnOn', 'true')) === 'true';
  // Uraikan bundel jadi komponen (stok komponen yang berkurang).
  const lines = [];
  let sub = 0, disc = 0, hpp = 0;
  for (const it of p.items) {
    const qty = Math.max(1, Math.floor(num_(it.qty, 1)));
    if (it.isBundle) {
      const b = findRow_(ss, 'tk_bundles', it.productId);
      if (!b) throw new Error('Paket tidak ditemukan: ' + it.productId);
      for (const comp of (b.items || [])) {
        const prod = products[String(comp.productId)];
        if (!prod) continue;
        const cq = num_(comp.qty) * qty;
        lines.push({ productId: prod.id, name: prod.name, qty: cq, price: 0, cost: getAverageCost_(ss, prod.id), isBundle: true, bundleId: b.id });
        hpp += getAverageCost_(ss, prod.id) * cq;
      }
      sub += round_(b.price) * qty;
      lines.push({ productId: b.id, name: b.name, qty: qty, price: round_(b.price), cost: 0, isBundle: true });
    } else {
      const prod = products[String(it.productId)];
      if (!prod) throw new Error('Produk tidak ditemukan: ' + it.productId);
      // Varian: produk bervarian wajib varian yang ada; harga/stok
      // varian terpilih yang dipakai (diskon % produk tetap berlaku).
      const vs = variantsOf_(prod);
      let variant = null;
      if (vs.length) {
        variant = variantById_(prod, it.variantId);
        if (!variant) throw new Error('Pilih varian untuk ' + prod.name + '.');
      }
      const base = variant ? num_(variant.price) : num_(prod.price);
      const eff = effPrice_(prod, variant);
      sub += eff * qty;
      disc += (base - eff) * qty;
      const cost = (variant && num_(variant.buyPrice) > 0)
        ? num_(variant.buyPrice) : getAverageCost_(ss, prod.id);
      hpp += cost * qty;
      lines.push(variant
        ? { productId: prod.id, name: prod.name + ' — ' + variant.name, qty: qty,
            price: eff, cost: cost, variantId: variant.id, variantName: variant.name }
        : { productId: prod.id, name: prod.name, qty: qty, price: eff, cost: cost });
    }
  }
  const tax = ppnOn ? Math.round(sub * PPN_RATE_) : 0;
  // Kupon — validasi bersama (F5 toko-ringan-1, lihat validateCoupon_ di
  // ApiToko.gs). Rumus diskon tetap khas POS: persen/fixed dibatasi sub+tax.
  let couponDiscount = 0, coupon = null;
  if (p.couponCode) {
    const v = validateCoupon_(ss, p.couponCode, sub);
    if (!v.ok) throw new Error(v.error);
    coupon = v.coupon;
    couponDiscount = coupon.type === 'percent'
      ? Math.min(Math.round(sub * num_(coupon.value) / 100), sub + tax)
      : Math.min(num_(coupon.value), sub + tax);
  }
  // Loyalitas: 1 poin = Rp100, dibatasi saldo & sisa tagihan.
  let loyaltyDiscount = 0, loyaltyPointsUsed = 0;
  const customerId = p.customerId || '';
  let loyaltyRow = null;
  if (customerId) loyaltyRow = findRow_(ss, 'tk_loyalty', customerId);
  if (p.loyaltyPointsUsed) {
    const want = Math.floor(num_(p.loyaltyPointsUsed));
    const have = loyaltyRow ? num_(loyaltyRow.points) : 0;
    if (want > have) throw new Error('Poin tidak cukup (saldo ' + have + ').');
    loyaltyDiscount = Math.min(want * 100, sub + tax - couponDiscount);
    loyaltyPointsUsed = Math.floor(loyaltyDiscount / 100);
  }
  const totalAfterDisc = Math.max(0, sub + tax - couponDiscount - loyaltyDiscount);
  // Gift card: dipakai sebagai pembayaran, bukan diskon.
  let giftCardUsed = 0, giftCard = null;
  if (p.giftCardCode) {
    const code = String(p.giftCardCode).toUpperCase();
    giftCard = readSheet_(ss, 'tk_gift_cards').filter(function (g) { return String(g.code).toUpperCase() === code; })[0];
    if (!giftCard) throw new Error('Gift card tidak ditemukan.');
    giftCardUsed = Math.min(num_(giftCard.balance), totalAfterDisc);
  }
  const total = Math.max(0, totalAfterDisc - giftCardUsed);
  const loyaltyEarned = Math.floor(totalAfterDisc / 10000);
  // Pembayaran.
  const method = p.method || 'cash';
  const pays = Array.isArray(p.pays) && p.pays.length ? p.pays : [{ method: method, paid: total, tendered: total }];
  let paidSum = 0, change = 0;
  if (method === 'later') {
    if (!customerId) throw new Error('Bayar nanti wajib pilih pelanggan.');
  } else {
    for (const pay of pays) {
      paidSum += num_(pay.paid);
      if (pay.method === 'cash') change += Math.max(0, num_(pay.tendered || pay.paid) - num_(pay.paid));
    }
    if (method === 'split') {
      if (pays.length !== 2) throw new Error('Split payment butuh tepat 2 metode.');
      if (pays[0].method === pays[1].method) throw new Error('Metode split tidak boleh sama.');
    }
    if (paidSum < total) throw new Error('Pembayaran kurang Rp' + (total - paidSum) + '.');
    // F7: tolak bayar LEBIH dari total — tanpa guard ini jurnal gagal tidak
    // seimbang (debit pays.paid, kredit hanya sebesar total) padahal
    // transaksi/stok sudah tertulis. Guard di sini berjalan SEBELUM tulis
    // apa pun, jadi checkout yang ditolak tidak meninggalkan jejak.
    if (paidSum > total) throw new Error('Pembayaran melebihi total Rp' + (paidSum - total) + '.');
    if (method === 'cash' && num_(pays[0].tendered || 0) < total) throw new Error('Uang tunai kurang dari total.');
  }
  // 1) Stok (tidak boleh minus; bundel mengurangi komponennya).
  const stockChanges = lines.filter(function (l) { return !l.isBundle || l.price === 0; })
    .map(function (l) { return { productId: l.productId, qty: -num_(l.qty), variantId: l.variantId || '' }; });
  applyStockChanges_(ss, stockChanges, 'sale', '', '', '', sessionUserName_(session));
  // 2) Transaksi + pembayaran.
  const txId = 't-' + uid_('');
  const customerName = customerId
    ? (findRow_(ss, 'pelanggan', customerId) || {}).name || 'Umum' : 'Umum';
  const tx = { id: txId, date: nowIso_(), items: lines, sub: sub, disc: disc, tax: tax,
    total: total, method: method, customerId: customerId, customerName: customerName,
    cashier: p.cashier || sessionUserName_(session), sessionId: sess.id,
    hpp: Math.round(hpp), payLater: method === 'later',
    couponCode: p.couponCode || '', couponDiscount: couponDiscount,
    loyaltyDiscount: loyaltyDiscount, loyaltyPointsUsed: loyaltyPointsUsed,
    loyaltyEarned: loyaltyEarned, giftCardCode: p.giftCardCode || '', giftCardUsed: giftCardUsed,
    status: 'selesai' };
  appendRow_(ss, 'transaksi', tx);
  const payRows = [];
  if (method === 'later') {
    payRows.push({ id: uid_('pay_'), txId: txId, method: 'later', paid: 0, tendered: 0, change: 0 });
  } else {
    for (const pay of pays) {
      payRows.push({ id: uid_('pay_'), txId: txId, method: pay.method,
        paid: num_(pay.paid), tendered: num_(pay.tendered || pay.paid),
        change: pay.method === 'cash' ? Math.max(0, num_(pay.tendered || pay.paid) - num_(pay.paid)) : 0 });
    }
    if (giftCardUsed > 0) {
      payRows.push({ id: uid_('pay_'), txId: txId, method: 'giftcard', paid: giftCardUsed, tendered: giftCardUsed, change: 0 });
    }
  }
  for (const pr of payRows) appendRow_(ss, 'tk_payments', pr);
  // 3) Jurnal penjualan (buildSaleJournal, G1 §2).
  const journalLines = [];
  if (method === 'later') {
    journalLines.push(journalLine_('1200', total, 0));
  } else {
    for (const pay of pays) {
      if (num_(pay.paid) <= 0) continue;
      const acc = (pay.method === 'cash') ? '1100' : (pay.method === 'transfer' || pay.method === 'debit' || pay.method === 'qris') ? '1110' : '1100';
      journalLines.push(journalLine_(acc, pay.paid, 0));
    }
  }
  if (giftCardUsed > 0) journalLines.push(journalLine_('2100', giftCardUsed, 0));
  journalLines.push(journalLine_('4100', 0, Math.max(0, sub - couponDiscount - loyaltyDiscount)));
  if (tax > 0) journalLines.push(journalLine_('2200', 0, tax));
  if (hpp > 0) { journalLines.push(journalLine_('5100', Math.round(hpp), 0)); journalLines.push(journalLine_('1300', 0, Math.round(hpp))); }
  const jr = postJournal_({ memo: 'Penjualan POS ' + txId, ref: txId, source: 'pos', lines: journalLines });
  if (!jr.ok) throw new Error('Jurnal penjualan gagal: ' + jr.error);
  // 4) Kupon / gift card / loyalitas / hutang.
  if (coupon) { coupon.usedCount = num_(coupon.usedCount) + 1; upsertRow_(ss, 'tk_coupons', coupon); }
  if (giftCard) { giftCard.balance = num_(giftCard.balance) - giftCardUsed; upsertRow_(ss, 'tk_gift_cards', giftCard); }
  if (customerId) {
    const pts = (loyaltyRow ? num_(loyaltyRow.points) : 0) - loyaltyPointsUsed + loyaltyEarned;
    upsertRow_(ss, 'tk_loyalty', { customerId: customerId, customerName: customerName, points: pts, updatedAt: nowIso_() });
  }
  if (method === 'later') {
    appendRow_(ss, 'tk_pos_receivables', { id: 'AR-' + pad_(nextNumber_('AR'), 4),
      txId: txId, customerId: customerId, customerName: customerName, total: total, paid: 0,
      status: 'Belum lunas', cashier: tx.cashier, createdAt: nowIso_(), paidAt: '' });
  }
  // 5) Sales Order (status Done) + sesi kasir.
  const soNumber = 'SO-' + pad_(nextNumber_('SO'), 4);
  appendRow_(ss, 'tk_sales_orders', { id: 'so-' + uid_(''), number: soNumber,
    customerId: customerId, customerName: customerName, date: todayStr_(),
    lines: lines.map(function (l) { return { productId: l.productId, name: l.name, qty: l.qty, price: l.price,
      variantId: l.variantId || '', variantName: l.variantName || '', discount: 0 }; }),
    subtotal: sub, tax: tax, total: total, status: 'Done', dpAmount: 0, source: 'pos',
    quotationId: '', deliveryStatus: 'Terkirim Penuh', dropship: false, invoiceId: '',
    deliveredQty: {}, dropshipDelivered: false, dropshipReceiptId: '' });
  const cashPart = pays.filter(function (pay) { return pay.method === 'cash'; })
    .reduce(function (s, pay) { return s + num_(pay.paid); }, 0);
  // 'later' (bayar nanti) bukan uang masuk — jangan hitung sebagai nonCashSales.
  const nonCashPart = pays.filter(function (pay) { return pay.method !== 'cash' && pay.method !== 'later'; })
    .reduce(function (s, pay) { return s + num_(pay.paid); }, 0);
  sess.cashSales = round_(sess.cashSales) + cashPart;
  sess.nonCashSales = round_(sess.nonCashSales) + nonCashPart;
  sess.totalSales = round_(sess.totalSales) + total;
  sess.txCount = num_(sess.txCount) + 1;
  upsertRow_(ss, 'tk_pos_sessions', sess);
  logAudit_(ss, sessionUserName_(session), session.role, 'pos-checkout', 'transaksi', txId, 'Total Rp' + total);
  return { ok: true, txId: txId, total: total, change: change, journalId: jr.id, soNumber: soNumber,
    loyaltyEarned: loyaltyEarned, customerName: customerName };
}


// Retur POS: kembalikan stok, kurangi poin proporsional, jurnal retur.
function gasPosReturn(token, txId, items, reason, method) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const tx = findRow_(ss, 'transaksi', txId);
      if (!tx) return { ok: false, error: 'Transaksi tidak ditemukan.' };
      if (tx.status === 'dibatalkan') return { ok: false, error: 'Transaksi sudah dibatalkan.' };
      const prevReturns = readSheet_(ss, 'tk_pos_returns').filter(function (r) { return r.txId === txId; });
      const already = {};
      for (const r of prevReturns) for (const it of (r.items || [])) {
        const k = String(it.productId) + '::' + String(it.variantId || '');
        already[k] = (already[k] || 0) + num_(it.qty);
      }
      const retItems = [];
      let retTotal = 0, retHpp = 0, retHppGood = 0, retHppDamaged = 0;
      for (const it of (items || [])) {
        const bought = (tx.items || []).filter(function (x) {
          return String(x.productId) === String(it.productId)
            && String(x.variantId || '') === String(it.variantId || '');
        })[0];
        if (!bought) return { ok: false, error: 'Item tidak ada di transaksi ini.' };
        const maxQ = num_(bought.qty)
          - (already[String(it.productId) + '::' + String(it.variantId || '')] || 0);
        if (num_(it.qty) <= 0 || num_(it.qty) > maxQ) {
          return { ok: false, error: 'Qty retur ' + bought.name + ' maksimal ' + maxQ + '.' };
        }
        const condition = it.condition === 'damaged' ? 'damaged' : 'good';
        retItems.push({ productId: bought.productId, name: bought.name, qty: num_(it.qty),
          price: num_(bought.price), variantId: bought.variantId || '',
          variantName: bought.variantName || '', condition: condition });
        retTotal += num_(bought.price) * num_(it.qty);
        retHpp += num_(bought.cost) * num_(it.qty);
        if (condition === 'damaged') retHppDamaged += num_(bought.cost) * num_(it.qty);
        else retHppGood += num_(bought.cost) * num_(it.qty);
      }
      if (!retItems.length) return { ok: false, error: 'Tidak ada item yang diretur.' };
      applyStockChanges_(ss, retItems.map(function (it) {
          return { productId: it.productId, qty: it.qty, variantId: it.variantId || '', condition: it.condition };
        }),
        'return', txId, '', '', sessionUserName_(auth.session));
      const cashAcc = (method === 'transfer' || method === 'qris' || method === 'debit') ? '1110' : '1100';
      const lines = [journalLine_('4100', retTotal, 0), journalLine_(cashAcc, 0, retTotal)];
      if (retHppGood > 0) { lines.push(journalLine_('1300', Math.round(retHppGood), 0)); lines.push(journalLine_('5100', 0, Math.round(retHppGood))); }
      if (retHppDamaged > 0) { lines.push(journalLine_('5220', Math.round(retHppDamaged), 0)); lines.push(journalLine_('5100', 0, Math.round(retHppDamaged))); }
      const jr = postJournal_({ memo: 'Retur POS ' + txId, ref: txId, source: 'pos', lines: lines });
      if (!jr.ok) throw new Error('Jurnal retur gagal: ' + jr.error);
      // Kurangi poin proporsional.
      if (tx.customerId && num_(tx.loyaltyEarned) > 0 && num_(tx.total) > 0) {
        const cut = Math.floor(num_(tx.loyaltyEarned) * retTotal / num_(tx.total));
        const lr = findRow_(ss, 'tk_loyalty', tx.customerId);
        if (lr && cut > 0) { lr.points = Math.max(0, num_(lr.points) - cut); lr.updatedAt = nowIso_(); upsertRow_(ss, 'tk_loyalty', lr); }
      }
      const retId = 'RTN-' + pad_(nextNumber_('RTN'), 4);
      const retRecord = { id: retId, txId: txId, customerId: tx.customerId || '',
        customerName: tx.customerName || '', items: retItems, total: retTotal, hpp: Math.round(retHpp), hppGood: Math.round(retHppGood), hppDamaged: Math.round(retHppDamaged),
        reason: reason || '', cashier: sessionUserName_(auth.session), method: method || 'cash', date: nowIso_() };
      appendRow_(ss, 'tk_pos_returns', retRecord);
      if (method === 'cash' || !method) {
        const sess = readSheet_(ss, 'tk_pos_sessions').filter(function (s) { return s.status === 'open'; })[0];
        if (sess) { sess.cashReturns = round_(sess.cashReturns) + retTotal; upsertRow_(ss, 'tk_pos_sessions', sess); }
      }
      logAudit_(ss, sessionUserName_(auth.session), auth.session.role, 'pos-retur', 'transaksi', txId, 'Retur Rp' + retTotal);
      return { ok: true, returnId: retId, total: retTotal, journalId: jr.id, ret: retRecord };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}


// Lunasi hutang pelanggan (bayar nanti) — pelunasan penuh.
function gasPayReceivable(token, arId, method) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const ar = findRow_(ss, 'tk_pos_receivables', arId);
      if (!ar) return { ok: false, error: 'Hutang tidak ditemukan.' };
      if (ar.status === 'Lunas') return { ok: false, error: 'Hutang sudah lunas.' };
      const acc = (method === 'transfer' || method === 'qris' || method === 'debit') ? '1110' : '1100';
      const jr = postJournal_({ memo: 'Pelunasan hutang ' + arId, ref: ar.txId, source: 'pos',
        lines: [journalLine_(acc, num_(ar.total), 0), journalLine_('1200', 0, num_(ar.total))] });
      if (!jr.ok) return jr;
      ar.paid = num_(ar.total); ar.status = 'Lunas'; ar.paidAt = nowIso_();
      upsertRow_(ss, 'tk_pos_receivables', ar);
      return { ok: true, journalId: jr.id };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}


/* ------------------------------------------------------------------ */
/* Paket (bundel) — DIPINDAH dari ApiProduksi.gs (versi ringan): paket adalah */
/* barang jualan kasir (dipakai posCheckout_ + Pos.html).                  */
/* penulisan BoM paket otomatis DIHAPUS karena sheet BoM ikut dicopot       */
/* bersama modul Produksi; pembuatan paket tetap jalan tanpa BoM.            */
/* ------------------------------------------------------------------ */
// Buat paket: komponen keluar stok (boleh minus — hanya peringatan), paket masuk stok.
function gasCreateBundle(token, bundle) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (!bundle || !bundle.name) return { ok: false, error: 'Nama paket wajib diisi.' };
  const items = (bundle.items || []).filter(function (i) { return num_(i.qty) > 0; });
  if (!items.length) return { ok: false, error: 'Minimal 1 komponen.' };
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const makeQty = Math.max(1, Math.floor(num_(bundle.makeQty, 10)));
      const warnings = [];
      const changes = [];
      for (const it of items) {
        const p = findRow_(ss, 'produk', it.productId);
        if (!p) return { ok: false, error: 'Produk komponen tidak ditemukan: ' + it.productId };
        const need = num_(it.qty) * makeQty;
        if (num_(p.stock) - need < 0) warnings.push('Stok ' + p.name + ' akan menjadi minus (' + (num_(p.stock) - need) + ').');
        changes.push({ productId: p.id, qty: -need });
      }
      // Pengurangan stok komponen ditulis DENGAN stock move (perbaikan dari
      // perilaku React yang tanpa jejak — ditandai di SKEMA-SHEETS.md).
      const products = getProductsMap_(ss);
      for (const ch of changes) {
        const p = products[String(ch.productId)];
        // Boleh minus (sesuai perilaku React): tulis apa adanya.
        p.stock = num_(p.stock) + ch.qty;
        upsertRow_(ss, 'produk', p);
        appendRow_(ss, 'tk_stock_moves', { id: uid_('mv_'), date: nowIso_(),
          productId: p.id, productName: p.name, qty: ch.qty, type: 'production',
          ref: 'Paket ' + bundle.name, from: '', to: '', lot: '', user: sessionUserName_(auth.session) });
      }
      const row = { id: uid_('bnd_'), name: bundle.name, price: round_(bundle.price),
        items: items, stock: makeQty };
      appendRow_(ss, 'tk_bundles', row);
      return { ok: true, bundle: row, warnings: warnings };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}
