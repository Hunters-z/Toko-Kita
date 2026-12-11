// ApiPembelian.gs — terima PO, RFQ, harga pemasok, vendor bill. Dipecah dari Code.gs 2026-11-30, tanpa perubahan logika.


/* ------------------------------------------------------------------ */
/* Pembelian, RFQ, tagihan pemasok (G2 §8-§12).                       */
/* ------------------------------------------------------------------ */
// Terima barang PO: stok masuk HANYA di sini (bukan saat PO dibuat).
function gasReceivePO(token, poId, receiveLines, note) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const po = findRow_(ss, 'pembelian', poId);
      if (!po) return { ok: false, error: 'PO tidak ditemukan.' };
      if (po.status === 'Dibatalkan' || po.status === 'Selesai') {
        return { ok: false, error: 'PO ' + po.status + ' tidak bisa diterima.' };
      }
      const items = po.items || [];
      const received = [];
      for (const rl of (receiveLines || [])) {
        const item = items.filter(function (x) { return String(x.productId) === String(rl.productId); })[0];
        if (!item) continue;
        const remain = num_(item.qty) - num_(item.receivedQty);
        const qty = Math.min(Math.max(0, Math.floor(num_(rl.qty))), remain);
        if (qty > 0) {
          item.receivedQty = num_(item.receivedQty) + qty;
          received.push({ productId: item.productId, qty: qty, cost: num_(item.cost) });
        }
      }
      if (!received.length) return { ok: false, error: 'Tidak ada barang yang diterima.' };
      const isDropship = po.isDropship === true || String(po.isDropship).toLowerCase() === 'true';
      const receiptTotal = received.reduce(function (s, r) { return s + r.qty * r.cost; }, 0);
      const receipt = { id: 'rcpt-' + uid_(''), poId: po.id, supplierId: po.supplierId || '',
        date: todayStr_(), items: received, total: receiptTotal,
        isDropship: isDropship, salesOrderId: po.salesOrderId || '', note: note || '' };
      appendRow_(ss, 'tk_receipts', receipt);
      if (isDropship && po.salesOrderId) {
        const so = findRow_(ss, 'tk_sales_orders', po.salesOrderId);
        if (so) { so.dropshipDelivered = true; so.dropshipReceiptId = receipt.id; upsertRow_(ss, 'tk_sales_orders', so); }
      } else {
        const supplierName = (findRow_(ss, 'pemasok', po.supplierId) || {}).name || '';
        applyStockChanges_(ss, received.map(function (r) { return { productId: r.productId, qty: r.qty }; }),
          'purchase', po.id, supplierName, '', sessionUserName_(auth.session));
      }
      po.items = items;
      po.status = derivePOStatus_(po);
      upsertRow_(ss, 'pembelian', po);
      return { ok: true, po: po, receipt: receipt };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}


function gasSetPOStatus(token, poId, status) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const allowed = ['Draft', 'Terkirim', 'Diterima Sebagian', 'Diterima Penuh', 'Selesai', 'Dibatalkan'];
  if (allowed.indexOf(status) === -1) return { ok: false, error: 'Status PO tidak dikenal.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const po = findRow_(ss, 'pembelian', poId);
  if (!po) return { ok: false, error: 'PO tidak ditemukan.' };
  if (status === 'Selesai' && derivePOStatus_(po) !== 'Diterima Penuh') {
    return { ok: false, error: 'PO hanya bisa Selesai dari Diterima Penuh.' };
  }
  if (status === 'Dibatalkan' && ['Diterima Penuh', 'Selesai', 'Dibatalkan'].indexOf(po.status) !== -1) {
    return { ok: false, error: 'PO ' + po.status + ' tidak bisa dibatalkan.' };
  }
  po.status = status;
  upsertRow_(ss, 'pembelian', po);
  return { ok: true, po: po };
}


// RFQ -> PO dari penawaran termurah (RFQ ditutup otomatis).
function gasRFQToPO(token, rfqId, supplierId) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const rfq = findRow_(ss, 'tk_rfqs', rfqId);
      if (!rfq) return { ok: false, error: 'RFQ tidak ditemukan.' };
      const quote = (rfq.quotes || []).filter(function (q) { return String(q.supplierId) === String(supplierId); })[0];
      if (!quote) return { ok: false, error: 'Pemasok ini belum memberi penawaran.' };
      const items = (rfq.items || []).map(function (it) {
        const line = (quote.lines || []).filter(function (l) { return String(l.productId) === String(it.productId); })[0];
        return { productId: it.productId, qty: num_(it.qty), cost: line ? num_(line.price) : 0, receivedQty: 0 };
      });
      const total = items.reduce(function (s, it) { return s + it.qty * it.cost; }, 0);
      const po = { id: 'po-' + uid_(''), supplierId: supplierId, date: todayStr_(),
        items: items, total: total, status: 'Draft', isDropship: false,
        salesOrderId: '', rfqId: rfq.id, notes: 'Dari RFQ ' + rfq.id };
      appendRow_(ss, 'pembelian', po);
      rfq.status = 'Ditutup';
      upsertRow_(ss, 'tk_rfqs', rfq);
      return { ok: true, po: po };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}


// Harga pemasok: tambah = baris baru (append-only); termurah = harga valid
// terakhir per kombinasi pemasok x produk.
// F10 (toko-ringan-1): token admin WAJIB (argumen pertama) — harga pemasok
// adalah informasi biaya/margin, tidak boleh dibaca anonim. Tidak ada
// pemanggil di HTML/.gs saat ini; pemanggil baru wajib teruskan TOKEN.
function gasCheapestPrice(token, productId) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const today = todayStr_();
  let best = null;
  for (const r of readSheet_(ss, 'tk_supplier_prices')) {
    if (String(r.productId) !== String(productId)) continue;
    if (r.validUntil && String(r.validUntil).slice(0, 10) < today) continue;
    if (!best || num_(r.price) < num_(best.price)) best = r;
  }
  return { ok: true, cheapest: best };
}

function gasLatestSupplierPrice(token, supplierId, productId) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const rows = readSheet_(ss, 'tk_supplier_prices').filter(function (r) {
    return String(r.supplierId) === String(supplierId) && String(r.productId) === String(productId);
  });
  rows.sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
  return { ok: true, latest: rows[0] || null };
}


// Buat tagihan pemasok dari porsi PO yang sudah diterima & belum ditagih.
function gasCreateVendorBill(token, poId, dueDate, ppnOn) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const po = findRow_(ss, 'pembelian', poId);
      if (!po) return { ok: false, error: 'PO tidak ditemukan.' };
      const billed = {};
      for (const b of readSheet_(ss, 'tk_vendor_bills')) {
        if (String(b.poId) !== String(poId)) continue;
        for (const it of (b.items || [])) billed[String(it.productId)] = (billed[String(it.productId)] || 0) + num_(it.qty);
      }
      const items = [];
      for (const it of (po.items || [])) {
        const unbilled = num_(it.receivedQty) - (billed[String(it.productId)] || 0);
        if (unbilled > 0) items.push({ productId: it.productId, qty: unbilled, cost: num_(it.cost) });
      }
      if (!items.length) return { ok: false, error: 'Tidak ada barang diterima yang belum ditagih.' };
      const subtotal = items.reduce(function (s, it) { return s + it.qty * it.cost; }, 0);
      const ppnRate = ppnOn ? PPN_RATE_ : 0;
      const ppn = Math.round(subtotal * ppnRate);
      const total = subtotal + ppn;
      const lines = [journalLine_('1300', subtotal, 0)];
      if (ppn > 0) lines.push(journalLine_('2210', ppn, 0));
      lines.push(journalLine_('2100', 0, total));
      const jr = postJournal_({ memo: 'Tagihan pemasok PO ' + po.id, ref: po.id, source: 'purchase', lines: lines });
      if (!jr.ok) return jr;
      const bill = { id: 'bill-' + uid_(''), poId: po.id, supplierId: po.supplierId || '',
        date: todayStr_(), dueDate: dueDate || '', items: items, subtotal: subtotal,
        ppn: ppn, total: total, payments: [], note: '' };
      appendRow_(ss, 'tk_vendor_bills', bill);
      return { ok: true, bill: bill, journalId: jr.id };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}


// Bayar tagihan pemasok (sebagian/penuh). Jurnal: D Hutang 2100 / K Kas/Bank.
function gasPayVendorBill(token, billId, amount, method, note) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const bill = findRow_(ss, 'tk_vendor_bills', billId);
      if (!bill) return { ok: false, error: 'Tagihan tidak ditemukan.' };
      const paid = (bill.payments || []).reduce(function (s, p) { return s + num_(p.amount); }, 0);
      const remaining = Math.max(0, num_(bill.total) - paid);
      const amt = round_(amount);
      if (amt <= 0) return { ok: false, error: 'Jumlah bayar harus > 0.' };
      if (amt > remaining) return { ok: false, error: 'Jumlah bayar melebihi sisa tagihan Rp' + remaining + '.' };
      const acc = (method === 'Bank') ? '1110' : '1100';
      const jr = postJournal_({ memo: 'Bayar tagihan ' + bill.id, ref: bill.id, source: 'purchase',
        lines: [journalLine_('2100', amt, 0), journalLine_(acc, 0, amt)] });
      if (!jr.ok) return jr;
      const payments = bill.payments || [];
      payments.push({ id: uid_('pay_'), date: todayStr_(), amount: amt, method: method || 'Kas', note: note || '' });
      bill.payments = payments;
      upsertRow_(ss, 'tk_vendor_bills', bill);
      return { ok: true, bill: bill, status: deriveBillStatus_(bill), journalId: jr.id };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}
