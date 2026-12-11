// ApiCrm.gs — riwayat pelanggan (versi ringan: tanpa leads & kampanye).
// Dipecah dari Code.gs 2026-11-30.


/* ------------------------------------------------------------------ */
/* CRM (G1 §11-12, G4, G6).                                          */
/* ------------------------------------------------------------------ */

// Riwayat pelanggan: SO + transaksi POS + invoice + poin + total belanja
// (invoice TIDAK dijumlahkan ke total belanja — sesuai perilaku React).
function gasCustomerHistory(token, customerId) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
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




