// ApiCrm.gs — portal pelanggan + riwayat pelanggan (versi ringan: tanpa leads
// & kampanye). Dipecah dari Code.gs 2026-11-30.


/* ------------------------------------------------------------------ */
/* CRM + portal pelanggan (G1 §11-12, G4, G6).                        */
/* ------------------------------------------------------------------ */

// Riwayat pelanggan: SO + transaksi POS + invoice + poin + total belanja
// (invoice TIDAK dijumlahkan ke total belanja — sesuai perilaku React).
function gasCustomerHistory(token, customerId) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const cust = findRow_(ss, 'pelanggan', customerId);
  if (!cust) return { ok: false, error: 'Pelanggan tidak ditemukan.' };
  const sos = readSheet_(ss, 'tk_sales_orders').filter(function (so) { return String(so.customerId) === String(customerId); });
  const txs = readSheet_(ss, 'transaksi').filter(function (t) {
    return String(t.customerId) === String(customerId) || String(t.customerName) === String(cust.name);
  });
  const invs = readSheet_(ss, 'invoice').filter(function (i) {
    return String(i.customerId) === String(customerId) || String(i.customer) === String(cust.name);
  }).map(function (i) { const d = invoiceDerived_(i); i.derivedStatus = d.status; i.remaining = d.remaining; return i; });
  const loyalty = findRow_(ss, 'tk_loyalty', customerId);
  const totalBelanja = sos.reduce(function (s, so) { return s + num_(so.total); }, 0) +
    txs.reduce(function (s, t) { return s + num_(t.total); }, 0);
  return { ok: true, customer: cust, salesOrders: sos, transactions: txs, invoices: invs,
    loyaltyPoints: loyalty ? num_(loyalty.points) : 0, totalBelanja: totalBelanja };
}


// Data portal pelanggan — SATU-SATUNYA jalur baca peran portal (putaran 2).
// Hanya data milik pelanggan pemilik token, difilter SERVER (bukan klien):
// profil, quotation, pesanan (SO), pengiriman, tagihan (invoice + status
// turunan + sisa), pembayaran (entri payments di invoice miliknya), poin.
// gasGet/gasAll menolak peran portal; gasGetSettings juga tetap menolaknya.
function gasPortalData(token) {
  const auth = requireAuth_(token, ['portal']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const cid = String(auth.session.employeeId);
  const cust = findRow_(ss, 'pelanggan', cid);
  if (!cust) return { ok: false, error: 'Pelanggan tidak ditemukan.' };
  const quos = readSheet_(ss, 'tk_quotations').filter(function (q) { return String(q.customerId) === cid; });
  const sos = readSheet_(ss, 'tk_sales_orders').filter(function (s) { return String(s.customerId) === cid; });
  const dos = readSheet_(ss, 'tk_deliveries').filter(function (d) { return String(d.customerId) === cid; });
  const invs = readSheet_(ss, 'invoice').filter(function (i) { return String(i.customerId) === cid; })
    .map(function (i) {
      const d = invoiceDerived_(i);
      i.derivedStatus = d.status; i.paid = d.paid; i.remaining = d.remaining;
      i.dueDate = d.dueDate; i.daysOverdue = d.daysOverdue;
      return i;
    });
  const payments = [];
  for (const inv of invs) {
    for (const p of (Array.isArray(inv.payments) ? inv.payments : [])) {
      payments.push({ invoiceId: inv.id, invoiceNumber: inv.number || inv.id,
        date: p.date || '', amount: num_(p.amount), method: p.method || '',
        journalId: p.journalId || '', isDP: !!p.isDP });
    }
  }
  payments.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
  const loyalty = findRow_(ss, 'tk_loyalty', cid);
  return { ok: true,
    customer: { id: cust.id, name: cust.name, phone: cust.phone || '', email: cust.email || '',
      pricelistId: cust.pricelistId || '', note: cust.note || '' },
    quotations: quos, salesOrders: sos, deliveries: dos, invoices: invs,
    payments: payments, loyaltyPoints: loyalty ? num_(loyalty.points) : 0,
    totalTagihanSisa: invs.reduce(function (s, i) { return s + num_(i.remaining); }, 0) };
}


