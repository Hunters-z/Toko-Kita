// Verifikasi Node untuk N1 Toko-Kita (pengganti tes browser yang terblokir LNA).
// Membundel + menjalankan KODE ASLI: gas-adapter.js (sync/login) dan lib alur
// (crm/purchase/pos/accounting/store) melawan mock GAS di 127.0.0.1:8099.
// CARA JALANKAN (dari ~/workspace/toko-kita):
//   node gas-build/mock-gas.cjs &            # di satu terminal, biarkan jalan
//   ./node_modules/.bin/esbuild gas-build/verify-n1-node.mjs --bundle --platform=node --format=esm --outdir=/tmp/n1-out --log-level=warning
//   node /tmp/n1-out/verify-n1-node.js
//   (matikan mock setelah selesai; ekspektasi: 31/31 PASS)
const store = { data: new Map() };
globalThis.localStorage = {
  getItem: (k) => (store.data.has(k) ? store.data.get(k) : null),
  setItem: (k, v) => { store.data.set(k, String(v)); },
  removeItem: (k) => { store.data.delete(k); },
  clear: () => { store.data.clear(); },
};
const fs = await import('fs');
import { loadDB, saveDB } from '/home/hatch/workspace/toko-kita/src/lib/store.js';
import { testGasConnection, loginGas, syncGas, getGasToken, getGasSessionInfo, clearGasToken } from '/home/hatch/workspace/toko-kita/src/lib/gas-adapter.js';
import { createQuotation, convertQuotationToSO, updateSalesOrder, getSalesOrders, createDelivery, setDeliveryStatus, getDeliveries, createInvoiceFromSO } from '/home/hatch/workspace/toko-kita/src/lib/crm.js';
import { recordInvoicePayment } from '/home/hatch/workspace/toko-kita/src/lib/accounting.js';
import { createRFQ, submitQuote, quoteToPO, sendPO, receivePO, createBillFromPO, payBill, listBills, deriveBillStatus } from '/home/hatch/workspace/toko-kita/src/lib/purchase.js';
import { openSession, addSessionSale, closeSession, getOpenSession } from '/home/hatch/workspace/toko-kita/src/lib/pos.js';
import { decreaseStockForLines } from '/home/hatch/workspace/toko-kita/src/lib/crm.js';

const URL = 'http://127.0.0.1:8099/exec';
const LOGF = '/home/hatch/workspace/toko-kita/gas-build/mock-gas-log.jsonl';
const results = [];
function step(name, ok, detail) {
  results.push({ name, ok: !!ok, detail: detail || '' });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' | ' + detail : ''));
}
const readLog = () => {
  try { return fs.readFileSync(LOGF, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; }
};
const prodCount = () => (loadDB().products || []).length;

// ---------- A. Adapter vs mock GAS (kontrak N1) ----------
step('A1 ping terbuka tanpa token', (await testGasConnection(URL)) === true);
try { await loginGas(URL, '0000'); step('A2 login PIN salah ditolak', false); }
catch (e) { step('A2 login PIN salah ditolak', /PIN salah/.test(e.message), e.message); }
try { await loginGas(URL, '1234'); step('A3 login PIN 1234 -> mustChangePin', false); }
catch (e) { step('A3 login PIN 1234 -> mustChangePin', /wajib diganti/.test(e.message), e.message); }
const login = await loginGas(URL, '5678');
step('A4 login PIN benar -> token tersimpan', login.role === 'admin' && !!getGasToken(), 'role=' + login.role);
step('A5 token TIDAK tampil di getGasSessionInfo', getGasSessionInfo().loggedIn === true && !('token' in getGasSessionInfo()));
const before = prodCount();
const { status } = await syncGas(URL);
step('A6 sync valid selesai', status.error === null, JSON.stringify(status.pushed));
step('A7 pull: produk dari Sheets masuk DB lokal', (loadDB().products || []).some((p) => p.id === 'gas-prod-1'));
step('A8 pin pegawai lokal dipertahankan (bukan dari Sheets)', (loadDB().employees || []).find((e) => e.id === 'e1')?.pin === '1234');
const log1 = readLog();
step('A9 adapter kirim token saat pull', log1.some((l) => l.method === 'GET' && l.action === 'all' && l.tokenValid === true));
const pushes = log1.filter((l) => l.method === 'POST' && l.action === 'replace');
step('A10 adapter kirim token di 10 push replace', pushes.length === 10 && pushes.every((l) => l.tokenValid === true), 'pushes=' + pushes.length);
const afterSync = prodCount();
localStorage.setItem('tk_gas_token', JSON.stringify({ token: 'token-palsu', expiresAt: new Date(Date.now() + 3600000).toISOString() }));
try { await syncGas(URL); step('A11 token palsu -> ditolak', false); }
catch (e) { step('A11 token palsu -> pesan sesi jelas', /Sesi Google Sheets/.test(e.message), e.message); }
step('A12 data lokal TIDAK berubah setelah sync ditolak', prodCount() === afterSync, before + '->' + afterSync + '->' + prodCount());
step('A13 token ditolak langsung dihapus', getGasToken() === null);
step('A14 server mock mencatat pull token palsu ditolak', readLog().some((l) => l.method === 'GET' && l.action === 'all' && l.tokenValid === false));
clearGasToken();
try { await syncGas(URL); step('A15 tanpa token -> ditolak sebelum fetch', false); }
catch (e) { step('A15 tanpa token -> pesan hubungkan dulu', /Belum terhubung/.test(e.message), e.message); }
step('A16 tanpa token: mock TIDAK menerima pull baru', readLog().filter((l) => l.method === 'GET' && l.action === 'all').length === log1.filter((l) => l.method === 'GET' && l.action === 'all').length + 1);

// ---------- B. Alur 1: Quotation -> SO -> Delivery -> Invoice -> Bayar ----------
const db0 = loadDB();
const stokAwal = db0.products.find((p) => p.id === 'p1').stock;
const q = createQuotation({ customerId: 'c1', customerName: 'Budi Santoso', lines: [{ productId: 'p1', name: 'Kopi Arabika 250g', qty: 2, price: 85000, discount: 0 }], taxOn: false });
step('B1 quotation dibuat', !!q && q.total === 170000, q.number + ' total=' + q.total);
const so = convertQuotationToSO(q.id);
step('B2 quotation -> SO', !!so && getSalesOrders().find((x) => x.id === so.id)?.status === 'Quotation', so?.number);
updateSalesOrder(so.id, { status: 'Confirmed' });
step('B3 SO Confirmed', getSalesOrders().find((x) => x.id === so.id).status === 'Confirmed');
const del = createDelivery(so.id, [{ productId: 'p1', name: 'Kopi Arabika 250g', qty: 2, price: 85000 }]);
step('B4 delivery dibuat + stok berkurang 2', !!del && loadDB().products.find((p) => p.id === 'p1').stock === stokAwal - 2, 'stok ' + stokAwal + '->' + loadDB().products.find((p) => p.id === 'p1').stock);
setDeliveryStatus(del.id, 'Dikirim');
setDeliveryStatus(del.id, 'Selesai');
step('B5 delivery Selesai', getDeliveries().find((d) => d.id === del.id).status === 'Selesai');
const inv = createInvoiceFromSO(so.id, 0);
step('B6 invoice dari SO', !!inv && inv.total === 170000, inv?.number);
const paid = recordInvoicePayment(inv, { amount: inv.total, method: 'Tunai' });
const dbB = loadDB();
saveDB({ ...dbB, invoices: (dbB.invoices || []).map((i) => (i.id === inv.id ? paid.invoice : i)) });
const invAkhir = loadDB().invoices.find((i) => i.id === inv.id);
step('B7 invoice lunas (paid==total, status Dibayar)', invAkhir.paidAmount === invAkhir.total && invAkhir.status === 'Dibayar', JSON.stringify({ paid: invAkhir.paidAmount, total: invAkhir.total, status: invAkhir.status }));

// ---------- C. Alur 2: RFQ -> PO -> Terima -> Vendor Bill -> Bayar ----------
const dbC = loadDB();
saveDB({ ...dbC, suppliers: [...(dbC.suppliers || []), { id: 's1', name: 'Supplier A', phone: '0811', item: 'Kopi' }] });
const rfq = createRFQ({ supplierIds: ['s1'], items: [{ productId: 'p1', qty: 5 }] });
submitQuote(rfq.id, 's1', [{ productId: 'p1', price: 6000 }]);
const po = quoteToPO({ ...rfq, quotes: [{ supplierId: 's1', lines: [{ productId: 'p1', price: 6000 }] }] }, 's1');
let dbP = loadDB();
dbP = { ...dbP, purchases: [...(dbP.purchases || []), po] };
saveDB(dbP);
dbP = sendPO(loadDB(), po.id);
saveDB(dbP);
step('C1 PO dibuat + Terkirim', po.total === 30000 && loadDB().purchases.find((p) => p.id === po.id).status === 'Terkirim', 'total=' + po.total);
const stokPre = loadDB().products.find((p) => p.id === 'p1').stock;
const recv = receivePO(loadDB(), po.id, [{ productId: 'p1', qty: 5 }]);
saveDB(recv.db);
step('C2 terima PO 5/5 + stok naik 5', recv.po.status === 'Diterima Penuh' && loadDB().products.find((p) => p.id === 'p1').stock === stokPre + 5, recv.po.status);
const bill = createBillFromPO(loadDB().purchases.find((p) => p.id === po.id), { dueDate: '', ppnRate: 0 });
step('C3 vendor bill dibuat', !!bill && bill.total === 30000, 'total=' + bill.total);
const billPaid = payBill(bill.id, { amount: bill.total, method: 'Kas' });
step('C4 vendor bill lunas', deriveBillStatus(billPaid) === 'Lunas', deriveBillStatus(billPaid));

// ---------- D. Alur 3: Sesi Kasir -> Jual -> Tutup ----------
const sess = openSession({ cashier: 'Admin', openingCash: 100000 });
step('D1 sesi kasir dibuka', sess.ok === true, sess.session?.id);
const dbD = loadDB();
const stokKasir = dbD.products.find((p) => p.id === 'p1').stock;
const productsAfterSale = decreaseStockForLines([{ productId: 'p1', name: 'Kopi Arabika 250g', qty: 1, price: 85000 }], { ref: 'POS-TEST', auditAction: 'jual', auditEntity: 'tx', auditEntityId: 'tx-test' });
const tx = { id: 'tx-test', date: new Date().toISOString().slice(0, 10), items: [{ productId: 'p1', qty: 1, price: 85000 }], sub: 85000, disc: 0, tax: 0, total: 85000, method: 'cash', sessionId: sess.session.id };
saveDB({ ...loadDB(), products: productsAfterSale, txs: [...(loadDB().txs || []), tx] });
addSessionSale(sess.session.id, { cash: 85000, nonCash: 0, total: 85000 });
step('D2 jual 1 item + stok berkurang 1', loadDB().products.find((p) => p.id === 'p1').stock === stokKasir - 1 && loadDB().txs.some((t) => t.id === 'tx-test'));
const closed = closeSession(sess.session.id, 185000);
step('D3 tutup sesi, difference 0', closed.ok === true && closed.session.difference === 0, 'diff=' + closed.session?.difference);
step('D4 tidak ada sesi terbuka tersisa', getOpenSession() === null);

const fails = results.filter((r) => !r.ok);
console.log('\nRINGKASAN NODE: ' + (results.length - fails.length) + '/' + results.length + ' PASS');
if (fails.length) { console.log('GAGAL: ' + fails.map((f) => f.name).join(', ')); process.exitCode = 1; }
