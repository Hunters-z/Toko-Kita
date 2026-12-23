// ApiSales.gs — quotation, sales order, delivery, invoice. Dipecah dari Code.gs 2026-11-30, tanpa perubahan logika.


/* ------------------------------------------------------------------ */
/* Dokumen penjualan: quotation -> SO -> delivery -> invoice (G1 §0).  */
/* ------------------------------------------------------------------ */
// Hitung subtotal/tax/total dari lines (G1 Lampiran A #6).
function calcDocTotals_(lines, taxOn) {
  let subtotal = 0;
  for (const l of (lines || [])) subtotal += num_(l.price) * num_(l.qty) - num_(l.discount);
  subtotal = Math.max(0, Math.round(subtotal));
  const tax = taxOn ? Math.round(subtotal * PPN_RATE_) : 0;
  return { subtotal: subtotal, tax: tax, total: subtotal + tax };
}


// Buat quotation (nomor dari counter). Lines dinormalisasi (qty<=0 dibuang).
function gasCreateQuotation(token, q) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (!q || !q.customerId) return { ok: false, error: 'Pelanggan wajib dipilih.' };
  const lines = (q.lines || []).filter(function (l) { return num_(l.qty) > 0; });
  if (!lines.length) return { ok: false, error: 'Minimal 1 produk.' };
  return withLock_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const cust = findRow_(ss, 'pelanggan', q.customerId) || {};
    const t = calcDocTotals_(lines, q.taxOn !== false);
    const row = { id: 'q-' + uid_(''), number: 'QUO-' + pad_(nextNumber_('QUO'), 4),
      customerId: q.customerId, customerName: cust.name || q.customerName || '',
      pricelistId: q.pricelistId || '', date: todayStr_(),
      validUntil: q.validUntil || addDaysStr_(todayStr_(), 14),
      lines: lines, subtotal: t.subtotal, tax: t.tax, total: t.total,
      status: 'Draft', salesOrderId: '', createdAt: nowIso_() };
    appendRow_(ss, 'tk_quotations', row);
    return { ok: true, quotation: row };
  });
}


// Konversi quotation -> SO: atomik (cek salesOrderId + tulis SO + ubah status).
function gasConvertQuotationToSO(token, quotationId) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const q = findRow_(ss, 'tk_quotations', quotationId);
      if (!q) return { ok: false, error: 'Quotation tidak ditemukan.' };
      if (q.salesOrderId) return { ok: false, error: 'Quotation sudah pernah dikonversi.' };
      const so = { id: 'so-' + uid_(''), number: 'SO-' + pad_(nextNumber_('SO'), 4),
        customerId: q.customerId, customerName: q.customerName, date: todayStr_(),
        lines: q.lines, subtotal: q.subtotal, tax: q.tax, total: q.total,
        status: 'Quotation', dpAmount: 0, source: 'quotation', quotationId: q.id,
        deliveryStatus: 'Belum Dikirim', dropship: false, invoiceId: '',
        deliveredQty: {}, dropshipDelivered: false, dropshipReceiptId: '' };
      appendRow_(ss, 'tk_sales_orders', so);
      q.status = 'Converted'; q.salesOrderId = so.id;
      upsertRow_(ss, 'tk_quotations', q);
      return { ok: true, salesOrder: so };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}


// Buat SO manual (mis. dari halaman Sales Order / pesanan online selesai).
function gasCreateSalesOrder(token, so) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (!so || (!so.customerId && !so.customerName)) return { ok: false, error: 'Pelanggan wajib diisi.' };
  const lines = (so.lines || []).filter(function (l) { return num_(l.qty) > 0; });
  if (!lines.length) return { ok: false, error: 'Minimal 1 baris produk.' };
  return withLock_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const t = calcDocTotals_(lines, so.taxOn !== false);
    const row = { id: 'so-' + uid_(''), number: 'SO-' + pad_(nextNumber_('SO'), 4),
      customerId: so.customerId, customerName: so.customerName || '',
      date: so.date || todayStr_(), lines: lines,
      subtotal: t.subtotal, tax: t.tax, total: so.total != null ? round_(so.total) : t.total,
      status: so.status || 'Confirmed', dpAmount: 0, source: so.source || 'manual',
      quotationId: so.quotationId || '', deliveryStatus: 'Belum Dikirim',
      dropship: !!so.dropship, invoiceId: '', deliveredQty: {},
      dropshipDelivered: false, dropshipReceiptId: '' };
    appendRow_(ss, 'tk_sales_orders', row);
    return { ok: true, salesOrder: row };
  });
}


// Ubah status SO (dropdown bebas ke semua SO_STATUSES — sesuai perilaku
// React; tanpa guard transisi, kecuali Cancelled memblokir aksi lain).
function gasSetSOStatus(token, soId, status) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const allowed = ['Quotation', 'Confirmed', 'Delivered', 'Invoiced', 'Done', 'Cancelled'];
  if (allowed.indexOf(status) === -1) return { ok: false, error: 'Status SO tidak dikenal.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const so = findRow_(ss, 'tk_sales_orders', soId);
  if (!so) return { ok: false, error: 'Sales Order tidak ditemukan.' };
  so.status = status;
  upsertRow_(ss, 'tk_sales_orders', so);
  return { ok: true, salesOrder: so };
}


// Kirim sebagian/penuh dari SO -> delivery; stok berkurang (kecuali dropship).
function gasCreateDelivery(token, soId, lines, note) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const so = findRow_(ss, 'tk_sales_orders', soId);
      if (!so) return { ok: false, error: 'Sales Order tidak ditemukan.' };
      if (so.status === 'Cancelled' || so.status === 'Quotation') {
        return { ok: false, error: 'SO berstatus ' + so.status + ' tidak bisa dikirim.' };
      }
      const delivered = so.deliveredQty || {};
      const valid = [];
      for (const l of (lines || [])) {
        const ordered = (so.lines || []).filter(function (x) {
          return String(x.productId) === String(l.productId)
            && String(x.variantId || '') === String(l.variantId || '');
        })[0];
        if (!ordered) continue;
        const remain = num_(ordered.qty) - num_(delivered[String(l.productId)] || 0);
        const qty = Math.min(Math.max(0, Math.floor(num_(l.qty))), remain);
        if (qty > 0) valid.push({ productId: ordered.productId, name: ordered.name, qty: qty,
          price: num_(ordered.price), discount: num_(ordered.discount),
          variantId: ordered.variantId || '', variantName: ordered.variantName || '' });
      }
      if (!valid.length) return { ok: false, error: 'Isi jumlah kirim dulu.' };
      if (!so.dropship && String(so.dropship).toLowerCase() !== 'true') {
        applyStockChanges_(ss, valid.map(function (v) {
            return { productId: v.productId, qty: -v.qty, variantId: v.variantId || '' };
          }),
          'delivery', so.number, '', '', sessionUserName_(auth.session));
        for (const v of valid) {
          const pick = pickFefoLots_(ss, v.productId, v.qty);
          consumeLots_(ss, pick.picked);
        }
      }
      const doRow = { id: 'do-' + uid_(''), number: 'DO-' + pad_(nextNumber_('DO'), 4),
        salesOrderId: so.id, salesOrderNumber: so.number, customerId: so.customerId,
        customerName: so.customerName, date: todayStr_(), lines: valid,
        status: 'Siap', note: note || '' };
      appendRow_(ss, 'tk_deliveries', doRow);
      for (const v of valid) delivered[String(v.productId)] = num_(delivered[String(v.productId)] || 0) + v.qty;
      so.deliveredQty = delivered;
      const totalOrdered = (so.lines || []).reduce(function (s, x) { return s + num_(x.qty); }, 0);
      const totalSent = Object.keys(delivered).reduce(function (s, k) { return s + num_(delivered[k]); }, 0);
      so.deliveryStatus = (so.dropship || String(so.dropship).toLowerCase() === 'true')
        ? 'Dropship' : (totalSent >= totalOrdered ? 'Terkirim Penuh' : 'Terkirim Sebagian');
      if (so.status === 'Confirmed') so.status = 'Delivered';
      upsertRow_(ss, 'tk_sales_orders', so);
      return { ok: true, delivery: doRow };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}


function gasSetDeliveryStatus(token, deliveryId, status) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (['Siap', 'Dikirim', 'Selesai'].indexOf(status) === -1) return { ok: false, error: 'Status tidak dikenal.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const d = findRow_(ss, 'tk_deliveries', deliveryId);
  if (!d) return { ok: false, error: 'Delivery tidak ditemukan.' };
  const order = { 'Siap': 0, 'Dikirim': 1, 'Selesai': 2 };
  if (order[status] !== order[d.status] + 1) return { ok: false, error: 'Transisi status harus maju satu langkah.' };
  d.status = status;
  upsertRow_(ss, 'tk_deliveries', d);
  return { ok: true, delivery: d };
}


// Buat invoice dari SO (satu SO hanya satu invoice; DP <= total).
function gasCreateInvoiceFromSO(token, soId, dpAmount) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const so = findRow_(ss, 'tk_sales_orders', soId);
      if (!so) return { ok: false, error: 'Sales Order tidak ditemukan.' };
      if (so.invoiceId) return { ok: false, error: 'SO ini sudah punya invoice.' };
      if (so.status === 'Cancelled' || so.status === 'Quotation') {
        return { ok: false, error: 'SO berstatus ' + so.status + ' tidak bisa dibuatkan invoice.' };
      }
      const dp = round_(dpAmount || 0);
      if (dp < 0 || dp > num_(so.total)) return { ok: false, error: 'DP harus 0 s.d. total SO.' };
      return createInvoice_(ss, {
        customerId: so.customerId, customer: so.customerName, total: num_(so.total),
        desc: 'Invoice SO ' + so.number, salesOrderId: so.id, source: 'sales-order',
        lines: so.lines, subtotal: num_(so.subtotal), tax: num_(so.tax), dpAmount: dp
      }, auth.session);
    });
  } catch (e) { return { ok: false, error: e.message }; }
}


// Terbitkan invoice manual + jurnal penerbitan (idempotent via journalId).
function gasCreateInvoice(token, inv) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (!inv || !inv.customer) return { ok: false, error: 'Nama pelanggan wajib diisi.' };
  if (round_(inv.total) <= 0) return { ok: false, error: 'Total harus > 0.' };
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      return createInvoice_(ss, inv, auth.session);
    });
  } catch (e) { return { ok: false, error: e.message }; }
}

function createInvoice_(ss, inv, session) {
  const number = 'INV-' + pad_(nextNumber_('INV'), 4);
  const at = inv.at || todayStr_();
  const dueDate = inv.dueDate || addDaysStr_(at, 14);
  const dp = round_(inv.dpAmount || 0);
  const row = { id: number, number: number, customerId: inv.customerId || '',
    customer: inv.customer, desc: inv.desc || '', date: at, at: at,
    due: dueDate, dueDate: dueDate, total: round_(inv.total),
    status: dp >= round_(inv.total) ? 'Dibayar' : (dp > 0 ? 'DP' : 'Menunggu'),
    payments: dp > 0 ? [{ date: at, amount: dp, method: 'DP', journalId: '' }] : [],
    paidAmount: dp, isDP: dp > 0 && dp < round_(inv.total),
    journalId: '', journalPosted: false, salesOrderId: inv.salesOrderId || '',
    source: inv.source || 'manual', lines: inv.lines || [],
    subtotal: num_(inv.subtotal, round_(inv.total)), tax: num_(inv.tax, 0), dpAmount: dp };
  const jr = postJournal_({ memo: 'Penerbitan invoice ' + number, ref: number, source: 'invoice',
    lines: [journalLine_('1200', row.total, 0), journalLine_('4100', 0, row.total)] });
  if (!jr.ok) return { ok: false, error: 'Jurnal penerbitan gagal: ' + jr.error, warning: 'Invoice tidak dibuat.' };
  row.journalId = jr.id; row.journalPosted = true;
  appendRow_(ss, 'invoice', row);
  if (row.salesOrderId) {
    const so = findRow_(ss, 'tk_sales_orders', row.salesOrderId);
    if (so) { so.invoiceId = row.id; so.status = 'Invoiced'; so.dpAmount = dp; upsertRow_(ss, 'tk_sales_orders', so); }
  }
  logAudit_(ss, sessionUserName_(session), session.role, 'buat-invoice', 'invoice', number, 'Total Rp' + row.total);
  return { ok: true, invoice: row, journalId: jr.id };
}


// Catat pembayaran invoice (nominal <= sisa). Jurnal bayar otomatis.
function gasRecordInvoicePayment(token, invoiceId, amount, method, isDP) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const inv = findRow_(ss, 'invoice', invoiceId);
      if (!inv) return { ok: false, error: 'Invoice tidak ditemukan.' };
      const amt = round_(amount);
      const remaining = Math.max(0, num_(inv.total) - invoicePaid_(inv));
      if (amt <= 0) return { ok: false, error: 'Nominal bayar harus > 0.' };
      if (amt > remaining) return { ok: false, error: 'Jumlah bayar melebihi sisa tagihan Rp' + remaining + '.' };
      const acc = (method === 'Transfer' || method === 'QRIS' || method === 'Debit' || method === 'Bank') ? '1110' : '1100';
      const jr = postJournal_({ memo: 'Pembayaran invoice ' + (inv.number || inv.id), ref: inv.number || inv.id,
        source: 'pembayaran-invoice',
        lines: [journalLine_(acc, amt, 0), journalLine_('1200', 0, amt)] });
      if (!jr.ok) return jr;
      const payments = Array.isArray(inv.payments) ? inv.payments : [];
      payments.push({ date: todayStr_(), amount: amt, method: method || 'Tunai', journalId: jr.id });
      inv.payments = payments;
      inv.paidAmount = invoicePaid_(inv);
      if (isDP) inv.isDP = true;
      inv.status = invoiceDerived_(inv).status;
      upsertRow_(ss, 'invoice', inv);
      return { ok: true, invoice: inv, journalId: jr.id, remaining: Math.max(0, num_(inv.total) - inv.paidAmount) };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}


// Buatkan jurnal penerbitan untuk invoice dari SO yang belum punya jurnal.
function gasSyncInvoiceJournals(token) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  return withLock_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let made = 0, failed = 0;
    for (const inv of readSheet_(ss, 'invoice')) {
      if (inv.journalPosted && inv.journalId) continue;
      if (round_(inv.total) <= 0) { failed++; continue; }
      const jr = postJournal_({ memo: 'Penerbitan invoice ' + (inv.number || inv.id),
        ref: inv.number || inv.id, source: 'invoice',
        lines: [journalLine_('1200', num_(inv.total), 0), journalLine_('4100', 0, num_(inv.total))] });
      if (!jr.ok) { failed++; continue; }
      inv.journalId = jr.id; inv.journalPosted = true;
      upsertRow_(ss, 'invoice', inv);
      made++;
    }
    return { ok: true, made: made, failed: failed };
  });
}
