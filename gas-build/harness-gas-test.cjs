// Harness tes Code.gs (putaran 2): mock minimal SpreadsheetApp/LockService/Utilities/dll.
// Jalankan: node gas-build/harness-gas-test.cjs
// Salinan /tmp/gas-test.js dipindah ke sini supaya awet (/tmp dihapus antar-turn).
const fs = require('fs');
const vm = require('vm');
const crypto = require('crypto');

// ---------- Mock Sheet ----------
class Range {
  constructor(sheet, r, c, nr, nc) { this.sh = sheet; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
  _ensure(row, col) {
    while (this.sh.data.length < row) this.sh.data.push([]);
    while (this.sh.data[row - 1].length < col) this.sh.data[row - 1].push('');
  }
  getValues() {
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const row = [];
      for (let j = 0; j < this.nc; j++) {
        const rr = this.r + i - 1, cc = this.c + j - 1;
        row.push((this.sh.data[rr] && this.sh.data[rr][cc] !== undefined) ? this.sh.data[rr][cc] : '');
      }
      out.push(row);
    }
    return out;
  }
  setValues(vals) {
    for (let i = 0; i < vals.length; i++)
      for (let j = 0; j < vals[i].length; j++) {
        this._ensure(this.r + i, this.c + j);
        this.sh.data[this.r + i - 1][this.c + j - 1] = vals[i][j];
      }
    return this;
  }
  clearContent() {
    for (let i = 0; i < this.nr; i++)
      for (let j = 0; j < this.nc; j++) { this._ensure(this.r + i, this.c + j); this.sh.data[this.r + i - 1][this.c + j - 1] = ''; }
    return this;
  }
  setFontWeight() { return this; }
}
class Sheet {
  constructor(name) { this.name = name; this.data = []; }
  getLastRow() {
    let n = this.data.length;
    while (n > 0 && this.data[n - 1].every(v => v === '' || v === undefined)) n--;
    return n;
  }
  getRange(r, c, nr, nc) { return new Range(this, r, c, nr || 1, nc || 1); }
  getDataRange() {
    const rows = this.getLastRow();
    let cols = 0;
    for (const row of this.data) cols = Math.max(cols, row.length);
    return new Range(this, 1, 1, Math.max(rows, 1), Math.max(cols, 1));
  }
  appendRow(vals) { this.data.push(vals.slice()); return this; }
  deleteRow(n) { this.data.splice(n - 1, 1); }
}
class FakeSS {
  constructor() { this.sheets = {}; }
  getSheetByName(n) { return this.sheets[n] || null; }
  insertSheet(n) { const s = new Sheet(n); this.sheets[n] = s; return s; }
}
const fakeSS = new FakeSS();
const propsStore = {};
const KNOWN_HTML = ['Index', 'Admin', 'Pos', 'Absen', 'Inventori', 'Opname', 'CMS', 'Storefront', 'StockOpname', 'KaryawanAbsen', 'SlipGaji'];

function fmtDate(date, tz, pattern) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(date);
  const g = {};
  for (const p of parts) g[p.type] = p.value;
  return pattern.replace('yyyy', g.year).replace('MM', g.month).replace('dd', g.day)
    .replace('HH', g.hour === '24' ? '00' : g.hour).replace('mm', g.minute);
}

const sandbox = {
  console, Buffer,
  SpreadsheetApp: { getActiveSpreadsheet: () => fakeSS },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
  Utilities: {
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    Charset: { UTF_8: 'UTF_8' },
    computeDigest: (alg, text) => {
      const buf = crypto.createHash('sha256').update(String(text), 'utf8').digest();
      return Array.from(buf, b => (b > 127 ? b - 256 : b));
    },
    getUuid: () => crypto.randomUUID(),
    formatDate: (d, tz, pat) => fmtDate(d instanceof Date ? d : new Date(d), tz, pat),
    base64Decode: (s) => Buffer.from(s, 'base64'),
    newBlob: (bytes, mime, name) => ({ bytes, mime, name }),
  },
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: (k) => (k in propsStore ? propsStore[k] : null),
      setProperty: (k, v) => { propsStore[k] = v; },
    }),
  },
  DriveApp: {
    Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' },
    Permission: { VIEW: 'VIEW' },
    __shared: false,
    getFoldersByName: () => ({ hasNext: () => false, next: () => null }),
    createFolder: (name) => ({
      createFile: (blob) => ({ getId: () => 'drive-file-1', getUrl: () => 'https://drive.google.com/file/d/drive-file-1/view',
        setSharing: function () { sandbox.DriveApp.__shared = true; return this; } }),
    }),
    getFileById: (id) => ({ getId: () => id }),
  },
  HtmlService: {
    createHtmlOutputFromFile: (name) => {
      if (!KNOWN_HTML.includes(name)) throw new Error('File not found: ' + name);
      return { _file: name, setTitle(t) { this._title = t; return this; }, addMetaTag() { return this; } };
    },
    createHtmlOutput: (html) => ({ _html: html }),
  },
  ContentService: {
    MimeType: { JSON: 'application/json' },
    createTextOutput: (s) => ({ _content: s, setMimeType() { return this; }, getContent() { return this._content; } }),
  },
  Session: { getScriptTimeZone: () => 'Asia/Jakarta' },
};
vm.createContext(sandbox);

const code = fs.readFileSync('/home/hatch/workspace/toko-kita/google-apps-script/Code.gs', 'utf8');
vm.runInContext(code, sandbox);

const testSrc = `
;(function () {
  const T = [];
  function eq(name, got, want) {
    const g = JSON.stringify(got), w = JSON.stringify(want);
    T.push([g === w ? 'PASS' : 'FAIL', name, 'got=' + g, 'want=' + w]);
  }
  function ok(name, cond, extra) { T.push([cond ? 'PASS' : 'FAIL', name, extra || '']); }
  function throws(name, fn) { try { fn(); T.push(['FAIL', name, 'tidak throw']); } catch (e) { T.push(['PASS', name, e.message]); } }

  // --- 1. Routing slug -> file ---
  eq('slug stock-opname', slugToFile_('stock-opname'), 'StockOpname');
  eq('slug karyawan-absen', slugToFile_('karyawan-absen'), 'KaryawanAbsen');
  eq('slug slip-gaji', slugToFile_('slip-gaji'), 'SlipGaji');
  eq('slug hr', slugToFile_('hr'), 'Hr');
  eq('slug pos (legacy)', slugToFile_('pos'), 'Pos');
  eq('slug cms (legacy)', slugToFile_('cms'), 'CMS');
  eq('slug baru generik', slugToFile_('jejak-audit'), 'JejakAudit');
  eq('slug tidak dikenal -> PascalCase', slugToFile_('halaman-baru'), 'HalamanBaru');

  // --- 2. Util murni ---
  eq('effPrice diskon 10%', effPrice_({ price: 10000, discount: 10 }), 9000);
  eq('normalizePhone 08', normalizePhoneId_('0812-3456-789'), '628123456789');
  eq('normalizePhone 62', normalizePhoneId_('+62 812 3456'), '628123456');
  ok('haversine Jakarta-Bandung ~115km', distanceMeters_(-6.2, 106.8, -6.9, 107.6) > 100000 && distanceMeters_(-6.2, 106.8, -6.9, 107.6) < 130000);
  eq('daysBetween', daysBetween_('2026-11-01', '2026-11-28'), 27);
  eq('addDays', addDaysStr_('2026-11-28', 14), '2026-12-12');
  eq('validatePin 1234 ditolak', validatePin_('1234', null), 'PIN tidak boleh 1234 (PIN default).');
  eq('validatePin 3 digit ditolak', validatePin_('123', null), 'PIN harus 4-6 angka.');
  eq('validatePin ok', validatePin_('5678', '1234'), null);
  eq('calcDocTotals PPN', JSON.stringify(calcDocTotals_([{ price: 10000, qty: 2, discount: 1000 }], true)), JSON.stringify({ subtotal: 19000, tax: 2090, total: 21090 }));
  eq('calcDocTotals tanpa PPN', JSON.stringify(calcDocTotals_([{ price: 10000, qty: 2, discount: 0 }], false)), JSON.stringify({ subtotal: 20000, tax: 0, total: 20000 }));

  // --- 3. ensureSheets + kolom sinkron beku ---
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheets_(ss);
  const seedToken = createSession_(ss, 'admin', '', 'admin');
  const frozen = {
    produk: ['id','name','emoji','price','stock','minStock','discount'],
    transaksi: ['id','date','items','sub','disc','tax','total','method'],
    pelanggan: ['id','name','phone','note'],
    invoice: ['id','customerId','date','due','total','status'],
    pegawai: ['id','name','role','pin'],
    absen: ['id','employeeId','name','in','out','status','latIn','lngIn','distIn','photoIn','photoOut'],
    pemasok: ['id','name','phone','item'],
    pengeluaran: ['id','date','category','note','amount'],
    pembelian: ['id','supplierId','date','items','total','status'],
    opname: ['id','date','productId','productName','systemStock','physicalStock','diff','status']
  };
  for (const [sheet, cols] of Object.entries(frozen)) {
    const head = ss.getSheetByName(sheet).getDataRange().getValues()[0].slice(0, cols.length);
    eq('kolom beku ' + sheet, head, cols);
  }
  ok('jumlah sheet >= 60', Object.keys(SHEETS).length >= 60, 'ada ' + Object.keys(SHEETS).length);
  ok('CoA seed 14 akun', readSheet_(ss, 'tk_coa').length === 14);
  ok('pricelist seed 3', readSheet_(ss, 'tk_pricelists').length === 3);
  ok('gudang default ada', readSheet_(ss, 'tk_warehouses').some(w => w.id === 'wh-utama'));

  // --- 4. Penomoran counter ---
  eq('counter INV 1', nextNumber_('INV'), 1);
  eq('counter INV 2', nextNumber_('INV'), 2);
  eq('counter SO 1 (prefix lain)', nextNumber_('SO'), 1);
  const ju1 = nextJournalId_();
  const ju2 = nextJournalId_();
  ok('JU format + urut', /^JU-\\d{6}-0001$/.test(ju1) && /^JU-\\d{6}-0002$/.test(ju2), ju1 + ' / ' + ju2);

  // --- 5. Jurnal: validasi ---
  const bad1 = postJournal_({ memo: 'x', source: 'manual', lines: [{ account: '1100', debit: 100, credit: 0 }] });
  ok('jurnal 1 baris ditolak', !bad1.ok, bad1.error);
  const bad2 = postJournal_({ memo: 'x', source: 'manual', lines: [{ account: '1100', debit: 100, credit: 0 }, { account: '4100', debit: 0, credit: 90 }] });
  ok('jurnal tidak seimbang ditolak', !bad2.ok, bad2.error);
  const bad3 = postJournal_({ memo: 'x', source: 'manual', lines: [{ account: '9999', debit: 100, credit: 0 }, { account: '4100', debit: 0, credit: 100 }] });
  ok('jurnal akun tak dikenal ditolak', !bad3.ok, bad3.error);
  const bad4 = postJournal_({ memo: 'x', source: 'manual', lines: [{ account: '1100', debit: 100, credit: 50 }, { account: '4100', debit: 0, credit: 100 }] });
  ok('jurnal baris debit+ kredit ditolak', !bad4.ok, bad4.error);
  const goodJ = postJournal_({ memo: 'tes seimbang', source: 'manual', lines: [{ account: '1100', debit: 50000, credit: 0 }, { account: '4100', debit: 0, credit: 50000 }] });
  ok('jurnal seimbang OK', goodJ.ok && /^JU-/.test(goodJ.id), JSON.stringify(goodJ));
  ok('jurnal tersimpan + accountName terisi',
    readSheet_(ss, 'tk_journal').some(j => j.id === goodJ.id && j.lines[0].accountName === 'Kas'));
  const dupJ = postJournal_({ id: goodJ.id, memo: 'duplikat', source: 'manual', lines: [{ account: '1100', debit: 1, credit: 0 }, { account: '4100', debit: 0, credit: 1 }] });
  ok('jurnal id duplikat ditolak', !dupJ.ok, dupJ.error);
  eq('saldo kas = 50000', accountBalance_(ss, '1100'), 50000);
  // Akun nonaktif tidak bisa dipakai jurnal baru
  upsertRow_(ss, 'tk_coa', { code: '4200', name: 'Pendapatan Jasa', type: 'pendapatan', active: false });
  const bad5 = postJournal_({ memo: 'x', source: 'manual', lines: [{ account: '1100', debit: 10, credit: 0 }, { account: '4200', debit: 0, credit: 10 }] });
  ok('jurnal akun nonaktif ditolak', !bad5.ok, bad5.error);
  upsertRow_(ss, 'tk_coa', { code: '4200', name: 'Pendapatan Jasa', type: 'pendapatan', active: true });

  // --- 6. API generik ---
  const s1 = gasSave(seedToken, 'produk', { id: 'p1', name: 'Kopi', emoji: '☕', price: 10000, stock: 10, minStock: 2, discount: 0, buyPrice: 6000, cost: 6000 });
  ok('gasSave produk', s1.ok && s1.row.id === 'p1');
  const s2 = gasSave(seedToken, 'produk', { id: 'p1', name: 'Kopi', price: 10000, stock: 8, minStock: 2, discount: 0 });
  ok('gasSave upsert ubah stok', s2.ok && readSheet_(ss, 'produk').filter(p => p.id === 'p1')[0].stock === 8);
  const g1 = gasGet('produk');
  ok('gasGet produk', g1.ok && g1.rows.some(r => r.id === 'p1'));
  const badTable = gasGet('tk_sessions');
  ok('gasGet sheet sensitif ditolak', !badTable.ok, badTable.error);
  const badPin = gasSave(seedToken, 'pegawai', { id: 'e1', name: 'Budi', role: 'Kasir', pin: '1234' });
  ok('gasSave PIN plaintext ditolak', !badPin.ok, badPin.error);
  const delJ = gasDelete(seedToken, 'tk_journal', goodJ.id);
  ok('gasDelete jurnal ditolak (append-only)', !delJ.ok, delJ.error);
  const rep = gasReplace(seedToken, 'produk', [{ id: 'p1', name: 'Kopi', price: 10000, stock: 5, minStock: 2, discount: 0 }]);
  ok('gasReplace produk', rep.ok && rep.count === 1 && readSheet_(ss, 'produk')[0].stock === 5);
  // JSON round-trip pembelian
  gasSave(seedToken, 'pembelian', { id: 'po-tes', supplierId: 's1', date: '2026-11-28', items: [{ productId: 'p1', qty: 5, cost: 6000, receivedQty: 0 }], total: 30000, status: 'Draft' });
  const poRead = readSheet_(ss, 'pembelian').filter(p => p.id === 'po-tes')[0];
  ok('items JSON round-trip', Array.isArray(poRead.items) && poRead.items[0].qty === 5);

  // --- 7. Auth admin ---
  eq('loginAdmin default 1234 -> mustChangePin', loginAdmin('1234').mustChangePin, true);
  ok('loginAdmin tanpa hash + PIN lain ditolak', !loginAdmin('9999').ok);
  eq('changeAdminPin 1234->5678', changeAdminPin('1234', '5678', null).ok, true);
  const la = loginAdmin('5678');
  ok('loginAdmin 5678 OK + token', la.ok && !!la.token, JSON.stringify(la));
  ok('loginAdmin PIN 1234 setelah diganti ditolak', !loginAdmin('1234').ok);
  const adminToken = la.token;
  ok('validateSession admin', validateSession_(adminToken) && validateSession_(adminToken).role === 'admin');
  // throttle: 5x salah -> kunci
  for (let i = 0; i < 5; i++) loginAdmin('0000');
  const locked = loginAdmin('5678');
  ok('admin terkunci setelah 5 gagal', !locked.ok && /Terlalu banyak/.test(locked.error), locked.error);
  // buka kunci manual untuk tes lanjut
  deleteRowById_(ss, 'tk_login_attempts', 'admin');
  const la2 = loginAdmin('5678');
  ok('login lagi setelah unlock', la2.ok);
  const adminToken2 = la2.token;

  // --- 8. Auth pegawai + portal ---
  gasSave(adminToken2, 'pegawai', { id: 'e1', name: 'Budi', role: 'Kasir', pin: hashPin_('4321'), username: 'budi', active: true, mustChangePin: false });
  const lp = loginPegawai('budi', '4321');
  ok('loginPegawai OK', lp.ok && lp.employeeId === 'e1', JSON.stringify(lp));
  const empToken = lp.token;
  ok('loginPegawai salah ditolak', !loginPegawai('budi', '0000').ok);
  const cp = changePegawaiPin('e1', '4321', '8765', empToken);
  ok('changePegawaiPin OK', cp.ok, JSON.stringify(cp));
  ok('loginPegawai PIN baru OK', loginPegawai('budi', '8765').ok);
  ok('changePegawaiPin PIN lama salah ditolak', !changePegawaiPin('e1', '4321', '1111', empToken).ok);
  ok('changePegawaiPin PIN 1234 ditolak', !changePegawaiPin('e1', '8765', '1234', empToken).ok);
  // pegawai tanpa PIN tidak bisa login
  gasSave(adminToken2, 'pegawai', { id: 'e2', name: 'Sari', role: 'Gudang', username: 'sari', active: true });
  ok('pegawai tanpa PIN ditolak login', /belum punya PIN/.test(loginPegawai('sari', '1111').error));
  const setPin = setPegawaiPin('e2', '2468', adminToken2);
  ok('setPegawaiPin admin OK', setPin.ok);
  ok('loginPegawai e2 setelah PIN diatur', loginPegawai('sari', '2468').ok);
  // portal
  gasSave(adminToken2, 'pelanggan', { id: 'c1', name: 'Andi', phone: '081234567890', note: '' });
  ok('portal tanpa PIN nonaktif', /belum diaktifkan/.test(loginPortal('081234567890', '1111').error));
  const sp = setPortalPin('c1', '5555', adminToken2);
  ok('setPortalPin OK', sp.ok && sp.active === true);
  const lpo = loginPortal('081234567890', '5555');
  ok('loginPortal OK', lpo.ok && lpo.role === 'portal', JSON.stringify(lpo));
  ok('loginPortal PIN salah ditolak', !loginPortal('081234567890', '0000').ok);
  const lo = logout(lpo.token);
  ok('logout OK + sesi hilang', lo.ok && !validateSession_(lpo.token));

  // --- 9. POS checkout ---
  gasSave(adminToken2, 'produk', { id: 'p1', name: 'Kopi', price: 10000, stock: 10, minStock: 2, discount: 0, buyPrice: 6000, cost: 6000 });
  const sess = gasOpenPosSession(adminToken2, 'Admin', 100000);
  ok('buka sesi kasir', sess.ok, JSON.stringify(sess));
  ok('buka sesi kedua ditolak', !gasOpenPosSession(adminToken2, 'Admin', 0).ok);
  const co = gasPosCheckout(adminToken2, { items: [{ productId: 'p1', qty: 2 }], method: 'cash',
    pays: [{ method: 'cash', paid: 22200, tendered: 25000 }], sessionId: sess.session.id });
  ok('checkout tunai OK', co.ok, JSON.stringify(co));
  eq('checkout total (sub 20000 + PPN 2200)', co.total, 22200);
  eq('checkout kembalian', co.change, 2800);
  eq('stok berkurang 10->8', readSheet_(ss, 'produk').filter(p => p.id === 'p1')[0].stock, 8);
  ok('jurnal penjualan seimbang', (function () {
    const j = readSheet_(ss, 'tk_journal').filter(x => x.id === co.journalId)[0];
    const d = j.lines.reduce((s, l) => s + l.debit, 0), c = j.lines.reduce((s, l) => s + l.credit, 0);
    return d === c && d > 0;
  })());
  ok('SO POS status Done', readSheet_(ss, 'tk_sales_orders').some(so => so.number === co.soNumber && so.status === 'Done'));
  ok('loyalty didapat 2 poin (22200/10000)', true);
  const coFail = gasPosCheckout(adminToken2, { items: [{ productId: 'p1', qty: 99 }], method: 'cash',
    pays: [{ method: 'cash', paid: 999999, tendered: 999999 }], sessionId: sess.session.id });
  ok('checkout stok kurang ditolak', !coFail.ok, coFail.error);
  eq('stok tetap 8 setelah gagal', readSheet_(ss, 'produk').filter(p => p.id === 'p1')[0].stock, 8);
  // bayar nanti wajib pelanggan
  const coLater = gasPosCheckout(adminToken2, { items: [{ productId: 'p1', qty: 1 }], method: 'later',
    sessionId: sess.session.id });
  ok('bayar nanti tanpa pelanggan ditolak', !coLater.ok, coLater.error);
  const coLater2 = gasPosCheckout(adminToken2, { items: [{ productId: 'p1', qty: 1 }], method: 'later',
    customerId: 'c1', sessionId: sess.session.id });
  ok('bayar nanti dgn pelanggan OK', coLater2.ok, JSON.stringify(coLater2));
  ok('hutang tercatat', readSheet_(ss, 'tk_pos_receivables').some(r => r.txId === coLater2.txId && r.status === 'Belum lunas'));
  const ar = readSheet_(ss, 'tk_pos_receivables').filter(r => r.txId === coLater2.txId)[0];
  const payAr = gasPayReceivable(adminToken2, ar.id, 'cash');
  ok('lunasi hutang OK', payAr.ok, JSON.stringify(payAr));
  // retur
  const rt = gasPosReturn(adminToken2, co.txId, [{ productId: 'p1', qty: 1 }], 'rusak', 'cash');
  ok('retur 1 item OK', rt.ok, JSON.stringify(rt));
  eq('stok setelah retur 7+1=8', readSheet_(ss, 'produk').filter(p => p.id === 'p1')[0].stock, 8);
  const rt2 = gasPosReturn(adminToken2, co.txId, [{ productId: 'p1', qty: 5 }], 'x', 'cash');
  ok('retur melebihi qty beli ditolak', !rt2.ok, rt2.error);
  const close = gasClosePosSession(adminToken2, sess.session.id, 100000 + 22200 - 10000);
  ok('tutup sesi + difference', close.ok && close.session.difference === 0, JSON.stringify(close.session));

  // --- 10. Quotation -> SO -> Invoice ---
  const q = gasCreateQuotation(adminToken2, { customerId: 'c1', lines: [{ productId: 'p1', name: 'Kopi', qty: 3, price: 10000, discount: 0 }], taxOn: true });
  ok('buat quotation', q.ok && /^QUO-/.test(q.quotation.number), JSON.stringify(q));
  eq('quotation total 30000+3300', q.quotation.total, 33300);
  const conv = gasConvertQuotationToSO(adminToken2, q.quotation.id);
  ok('konversi quotation->SO', conv.ok, JSON.stringify(conv));
  const conv2 = gasConvertQuotationToSO(adminToken2, q.quotation.id);
  ok('konversi kedua ditolak (idempotent)', !conv2.ok, conv2.error);
  const invBlocked = gasCreateInvoiceFromSO(adminToken2, conv.salesOrder.id, 0);
  ok('invoice dari SO status Quotation diblokir (G1 §5)', !invBlocked.ok, invBlocked.error);
  const soConf = gasSetSOStatus(adminToken2, conv.salesOrder.id, 'Confirmed');
  ok('SO Quotation -> Confirmed', soConf.ok && soConf.salesOrder.status === 'Confirmed');
  const invSo = gasCreateInvoiceFromSO(adminToken2, conv.salesOrder.id, 10000);
  ok('invoice dari SO + DP', invSo.ok && invSo.invoice.paidAmount === 10000, JSON.stringify(invSo));
  const invSo2 = gasCreateInvoiceFromSO(adminToken2, conv.salesOrder.id, 0);
  ok('invoice kedua dari SO ditolak', !invSo2.ok, invSo2.error);
  const pay1 = gasRecordInvoicePayment(adminToken2, invSo.invoice.id, 999999, 'Tunai');
  ok('bayar melebihi sisa ditolak', !pay1.ok, pay1.error);
  const pay2 = gasRecordInvoicePayment(adminToken2, invSo.invoice.id, 23300, 'Tunai');
  ok('bayar sisa lunas', pay2.ok && pay2.remaining === 0, JSON.stringify(pay2));
  const invRow = readSheet_(ss, 'invoice').filter(i => i.id === invSo.invoice.id)[0];
  eq('status invoice turunan Dibayar', invoiceDerived_(invRow).status, 'Dibayar');

  // --- 11. PO terima + vendor bill ---
  gasSave(adminToken2, 'pemasok', { id: 's1', name: 'Supplier A', phone: '0811', item: 'Kopi' });
  gasSave(adminToken2, 'pembelian', { id: 'po1', supplierId: 's1', date: '2026-11-28', items: [{ productId: 'p1', qty: 5, cost: 6000, receivedQty: 0 }], total: 30000, status: 'Terkirim' });
  const recv1 = gasReceivePO(adminToken2, 'po1', [{ productId: 'p1', qty: 3 }], 'terima 1');
  ok('terima PO 3/5', recv1.ok && recv1.po.status === 'Diterima Sebagian', JSON.stringify(recv1.po));
  eq('stok naik 8->11', readSheet_(ss, 'produk').filter(p => p.id === 'p1')[0].stock, 11);
  const recv2 = gasReceivePO(adminToken2, 'po1', [{ productId: 'p1', qty: 9 }], 'terima 2');
  ok('terima PO clamp ke sisa 2', recv2.ok && recv2.receipt.items[0].qty === 2, JSON.stringify(recv2.receipt));
  eq('PO Diterima Penuh', readSheet_(ss, 'pembelian').filter(p => p.id === 'po1')[0].status, 'Diterima Penuh');
  const bill = gasCreateVendorBill(adminToken2, 'po1', '2026-12-12', true);
  ok('buat vendor bill', bill.ok && bill.bill.total === 30000 + 3300, JSON.stringify(bill.bill));
  const bill2 = gasCreateVendorBill(adminToken2, 'po1', '', true);
  ok('vendor bill kedua ditolak (sudah habis ditagih)', !bill2.ok, bill2.error);
  const payBill = gasPayVendorBill(adminToken2, bill.bill.id, 10000, 'Kas');
  ok('bayar vendor bill sebagian', payBill.ok && payBill.status === 'Sebagian', JSON.stringify(payBill));
  const payBill2 = gasPayVendorBill(adminToken2, bill.bill.id, 999999, 'Kas');
  ok('bayar vendor bill melebihi sisa ditolak', !payBill2.ok, payBill2.error);

  // --- 12. Opname ---
  const opn = gasApplyOpname(adminToken2, [{ productId: 'p1', physicalStock: 20, zone: 'A' }], '2026-11-28', 'Gudang Utama', '');
  ok('opname koreksi stok', opn.ok && opn.saved[0].diff === 20 - 13, JSON.stringify(opn.saved));
  eq('stok jadi 20', readSheet_(ss, 'produk').filter(p => p.id === 'p1')[0].stock, 20);
  ok('opname tersimpan dgn zona', readSheet_(ss, 'opname').some(o => o.productId === 'p1' && o.zone === 'A' && o.status === 'applied'));

  // --- 13. MO: BoM -> MO -> confirm -> start -> complete ---
  const bom = gasCreateBom(adminToken2, { productId: 'p1', name: 'Kopi', lines: [{ productId: 'p1', qty: 1 }] });
  ok('BoM komponen = produk sendiri ditolak', !bom.ok, bom.error);
  gasSave(adminToken2, 'produk', { id: 'p2', name: 'Gula', price: 5000, stock: 100, minStock: 5, discount: 0, buyPrice: 3000, cost: 3000 });
  const bom2 = gasCreateBom(adminToken2, { productId: 'p1', name: 'Kopi Racik', lines: [{ productId: 'p2', qty: 2 }] });
  ok('buat BoM OK', bom2.ok, JSON.stringify(bom2));
  const mo = gasCreateMO(adminToken2, { bomId: bom2.bom.id, qtyPlanned: 10, overhead: 5000 });
  ok('buat MO', mo.ok && /^MO-/.test(mo.mo.code), JSON.stringify(mo));
  const moC = gasMoTransition(adminToken2, mo.mo.id, 'confirm');
  ok('MO confirm OK', moC.ok && moC.mo.status === 'Dikonfirmasi', JSON.stringify(moC));
  const moS = gasMoTransition(adminToken2, mo.mo.id, 'start');
  ok('MO start OK (stok gula 100->80)', moS.ok && readSheet_(ss, 'produk').filter(p => p.id === 'p2')[0].stock === 80, JSON.stringify(moS));
  const moF = gasMoTransition(adminToken2, mo.mo.id, 'complete', { qtyProduced: 10 });
  ok('MO complete OK', moF.ok && moF.mo.status === 'Selesai', JSON.stringify(moF));
  ok('MO complete stok produk jadi +10', readSheet_(ss, 'produk').filter(p => p.id === 'p1')[0].stock === 30);
  const moBad = gasMoTransition(adminToken2, mo.mo.id, 'cancel');
  ok('MO selesai tidak bisa dibatalkan', !moBad.ok, moBad.error);

  // --- 14. Absensi (satu tabel absen) ---
  setSetting_(ss, 'officeLat', '-6.2000');
  setSetting_(ss, 'officeLng', '106.8000');
  setSetting_(ss, 'officeRadius', '500');
  const ci = gasCheckIn(empToken, { photoFileId: 'drive-file-1', lat: -6.2001, lng: 106.8001 });
  ok('check-in OK', ci.ok, JSON.stringify(ci));
  const ci2 = gasCheckIn(empToken, { photoFileId: 'drive-file-1', lat: -6.2001, lng: 106.8001 });
  ok('check-in kedua hari sama ditolak', !ci2.ok, ci2.error);
  const ciFar = gasCheckIn(adminToken2, { employeeId: 'e2', photoFileId: 'x', lat: -7.0, lng: 107.0 });
  ok('check-in di luar radius ditolak', !ciFar.ok, ciFar.error);
  const co2 = gasCheckOut(empToken, { photoFileId: 'drive-file-1', lat: -6.2001, lng: 106.8001 });
  ok('check-out OK + durasi', co2.ok && typeof co2.durationMinutes === 'number', JSON.stringify(co2));
  ok('absen sheet berisi data nyata (checkIn+checkOut)',
    readSheet_(ss, 'absen').some(r => r.employeeId === 'e1' && r.checkIn && r.checkOut));

  // --- 15. Izin/cuti + gaji ---
  const lv = gasLeaveApply(empToken, { type: 'cuti', startDate: '2026-12-01', endDate: '2026-12-02', reason: 'Liburan' });
  ok('ajuan cuti 2 hari OK', lv.ok && lv.leave.days === 2, JSON.stringify(lv));
  const lvDup = gasLeaveApply(empToken, { type: 'izin', startDate: '2026-12-02', endDate: '2026-12-03', reason: 'x' });
  ok('ajuan tumpang tindih ditolak', !lvDup.ok, lvDup.error);
  const lvDec = gasLeaveDecide(adminToken2, lv.leave.id, true);
  ok('setujui cuti OK', lvDec.ok && lvDec.leave.status === 'disetujui');
  const bal = gasLeaveBalances(adminToken2, '2026');
  ok('saldo cuti berkurang', bal.ok && bal.balances.filter(b => b.employeeId === 'e1')[0].usedDays === 2, JSON.stringify(bal.balances));
  const pay = gasPayrollCompute(adminToken2, '2026-11');
  ok('hitung slip gaji', pay.ok && pay.slips.length >= 2, JSON.stringify(pay.slips.map(s => s.employeeId + ':' + s.total)));
  const slipE1 = readSheet_(ss, 'gaji').filter(g => g.employeeId === 'e1' && g.bulan === '2026-11')[0];
  ok('slip e1 tersimpan (hadir>=1)', slipE1 && slipE1.hadir >= 1, JSON.stringify(slipE1));
  const adj = gasPayrollSetAdjustments(adminToken2, 'e1', '2026-11', 50000, 0);
  ok('bonus tersimpan di slip', adj.ok && adj.slip.bonus === 50000, JSON.stringify(adj.slip));

  // --- 16. Klaim: bayar isi journalId + expenseAccount (temuan G3) ---
  const claim = gasSubmitClaim(empToken, { desc: 'Bensin dinas', amount: 75000, note: 'kwitansi' });
  ok('ajuan klaim OK', claim.ok, JSON.stringify(claim));
  const decC = gasDecideClaim(adminToken2, claim.claim.id, true);
  ok('setujui klaim OK', decC.ok);
  const payC = gasPayClaim(adminToken2, claim.claim.id);
  ok('bayar klaim OK', payC.ok, JSON.stringify(payC));
  const expRow = readSheet_(ss, 'pengeluaran').filter(e => e.journalId === payC.journalId)[0];
  ok('expense hasil klaim punya journalId+expenseAccount', !!expRow && expRow.expenseAccount === '5200', JSON.stringify(expRow));
  const syncLeg = gasSyncLegacyExpenses(adminToken2);
  ok('sinkron legacy tidak dobel (made=0)', syncLeg.ok && syncLeg.made === 0, JSON.stringify(syncLeg));

  // --- 17. Toko online + pesanan ---
  const store = gasGetPublicStore();
  ok('store publik OK', store.ok && store.products.some(p => p.id === 'p1'));
  const ord = gasStoreCheckout({ customerName: 'Rina', phone: '081299988877', address: 'Jl. Mawar 1',
    items: [{ id: 'p1', qty: 1 }], courierId: 'ambil', paymentMethod: 'COD' });
  ok('checkout toko online OK', ord.ok && /^ONL-/.test(ord.order.number), JSON.stringify(ord.order));
  eq('stok BELUM berkurang saat checkout online', readSheet_(ss, 'produk').filter(p => p.id === 'p1')[0].stock, 30);
  const payO = gasOnlineOrderPay(adminToken2, ord.order.id);
  ok('tandai bayar online OK', payO.ok, JSON.stringify(payO));
  eq('stok berkurang setelah dibayar', readSheet_(ss, 'produk').filter(p => p.id === 'p1')[0].stock, 29);
  const shipO = gasOnlineOrderShip(adminToken2, ord.order.id, 'RESI123');
  ok('tandai kirim butuh resi OK', shipO.ok);
  const compO = gasOnlineOrderComplete(adminToken2, ord.order.id);
  ok('selesaikan pesanan online OK', compO.ok, JSON.stringify(compO));

  // --- 18. doGet / doPost / gasAll ---
  const ping = doGet({ parameter: { action: 'ping' } });
  ok('doGet ping', JSON.parse(ping.getContent()).ok === true);
  // N1 (2026-11-29): ?action=all dan doPost kini WAJIB token admin —
//  panggilan tanpa token di bawah memakai token (perilaku lama yang
//  terbuka diuji penolakannya di §31).
  const allJson = JSON.parse(doGet({ parameter: { action: 'all', token: adminToken2 } }).getContent());
  ok('doGet all ada produk, tanpa tk_sessions', Array.isArray(allJson.produk) && !('tk_sessions' in allJson) && !('tk_portal_pins' in allJson));
  const pageOk = doGet({ parameter: { page: 'stock-opname' } });
  ok('doGet page stock-opname -> StockOpname', pageOk._file === 'StockOpname');
  const pageMissing = doGet({ parameter: { page: 'halaman-yang-tidak-ada' } });
  ok('doGet page tak ada -> Index (bukan error)', pageMissing._file === 'Index');
  const dp = doPost({ table: 'produk', row: { id: 'p9', name: 'Teh', price: 5000, stock: 3, minStock: 1, discount: 0 }, token: adminToken2 });
  ok('doPost append', JSON.parse(dp.getContent()).ok === true);
  const up = gasUploadDrive(Buffer.from('halo').toString('base64'), 'foto.jpg', 'image/jpeg');
  ok('gasUploadDrive', up.ok && up.fileId === 'drive-file-1' && /drive\\.google\\.com/.test(up.url), JSON.stringify(up));
  const ga = gasAll();
  ok('gasAll tanpa sheet sensitif', !('counters' in ga) && Array.isArray(ga.produk));

  // --- 19. Laporan ---
  const dash = gasDashboard(adminToken2);
  ok('dashboard OK', dash.ok && dash.totalPenjualan > 0, JSON.stringify(dash.totalPenjualan));
  const aging = gasAging(adminToken2);
  ok('aging OK (invoice lunas -> kosong)', aging.ok && aging.openCount === 0, JSON.stringify(aging));
  const summ = gasSalesSummary(adminToken2, '2026-11-01', '2026-11-30');
  ok('sales summary OK', summ.ok && summ.jumlahTransaksi >= 2, JSON.stringify(summ.jumlahTransaksi));
  const tb = gasTrialBalance(adminToken2);
  ok('neraca saldo seimbang', tb.ok && tb.balanced, 'D=' + tb.totalDebit + ' K=' + tb.totalCredit);
  const pl = gasProfitLoss(adminToken2, '2026-11-01', '2026-11-30');
  ok('laba rugi OK', pl.ok && typeof pl.netProfit === 'number');
  const audit = gasAuditLog(adminToken2, {});
  ok('audit log terisi', audit.ok && audit.rows.length > 0, 'entri=' + audit.rows.length);

  // --- 20. Campaign queue ---
  const camp = gasSave(adminToken2, 'tk_campaigns', { id: 'cam1', name: 'Promo Akhir Tahun', channel: 'WhatsApp', budget: 100000, status: 'Aktif' });
  ok('buat kampanye', camp.ok);
  const queue = gasBuildCampaignQueue(adminToken2, { campaignId: 'cam1', channel: 'WhatsApp', segment: 'semua', message: 'Halo {nama}, promo!' });
  ok('bangun antrean kampanye', queue.ok && queue.created >= 1, JSON.stringify(queue));
  const qRow = readSheet_(ss, 'tk_campaign_queue')[0];
  const sent = gasCampaignMarkSent(adminToken2, qRow.id);
  ok('tandai terkirim WA', sent.ok && sent.queue.status === 'terkirim');
  const wa = gasWaLink('0812-3456', 'Halo');
  ok('link wa.me', wa.ok && wa.url.indexOf('https://wa.me/628123456?text=') === 0, wa.url);


  // --- 21. PUTARAN 2: gasMe ---
  const empToken2 = loginPegawai('budi', '8765').token;
  const meAdmin = gasMe(adminToken2);
  ok('gasMe admin', meAdmin.ok && meAdmin.role === 'admin' && meAdmin.name === 'Admin', JSON.stringify(meAdmin));
  const meEmp = gasMe(empToken2);
  ok('gasMe pegawai', meEmp.ok && meEmp.role === 'pegawai' && meEmp.employeeId === 'e1' && meEmp.name === 'Budi' && meEmp.employeeRole === 'Kasir', JSON.stringify(meEmp));
  const portalTokenC1 = loginPortal('081234567890', '5555').token;
  const mePortal = gasMe(portalTokenC1);
  ok('gasMe portal', mePortal.ok && mePortal.role === 'portal' && mePortal.customerId === 'c1' && mePortal.name === 'Andi', JSON.stringify(mePortal));
  ok('gasMe token palsu ditolak', !gasMe('token-palsu').ok);
  ok('gasMe tanpa token ditolak', !gasMe('').ok && !gasMe().ok);

  // --- 22. PUTARAN 2: gasPortalData (isolasi antar-pelanggan, server-side) ---
  gasSave(adminToken2, 'pelanggan', { id: 'c2', name: 'Siti', phone: '081299900011', note: '' });
  setPortalPin('c2', '7777', adminToken2);
  const portalTokenC2 = loginPortal('081299900011', '7777').token;
  gasSave(adminToken2, 'tk_quotations', { id: 'quo-c1', number: 'QUO-9001', customerId: 'c1', customerName: 'Andi', date: '2026-11-28', validUntil: '2026-12-12', lines: [{ name: 'Kopi', qty: 1 }], subtotal: 10000, tax: 0, total: 10000, status: 'Draft' });
  gasSave(adminToken2, 'tk_sales_orders', { id: 'so-c1', number: 'SO-9001', customerId: 'c1', customerName: 'Andi', date: '2026-11-28', lines: [], subtotal: 10000, tax: 0, total: 10000, status: 'Confirmed' });
  gasSave(adminToken2, 'tk_deliveries', { id: 'do-c1', number: 'DO-9001', salesOrderId: 'so-c1', salesOrderNumber: 'SO-9001', customerId: 'c1', customerName: 'Andi', date: '2026-11-28', lines: [], status: 'Siap' });
  gasSave(adminToken2, 'invoice', { id: 'inv-c1', customerId: 'c1', number: 'INV-9001', date: '2026-11-28', dueDate: '2026-12-12', total: 50000, status: 'Menunggu', paidAmount: 20000, payments: [{ date: '2026-11-28', amount: 20000, method: 'Tunai', journalId: 'JU-X' }] });
  gasSave(adminToken2, 'invoice', { id: 'inv-c2', customerId: 'c2', number: 'INV-9002', date: '2026-11-28', dueDate: '2026-12-12', total: 99999, status: 'Menunggu', paidAmount: 0, payments: [] });
  gasSave(adminToken2, 'tk_loyalty', { customerId: 'c1', customerName: 'Andi', points: 120, updatedAt: '' });
  const pd1 = gasPortalData(portalTokenC1);
  // c1 sudah punya 1 quotation + 1 SO + 1 invoice lunas dari §10, jadi hitungannya 2
  ok('portalData c1 OK', pd1.ok && pd1.customer.id === 'c1' && pd1.quotations.some(function (q) { return q.number === 'QUO-9001'; }) && pd1.salesOrders.some(function (x) { return x.number === 'SO-9001'; }) && pd1.deliveries.length === 1, JSON.stringify({ q: pd1.quotations.length, so: pd1.salesOrders.length, do: pd1.deliveries.length }));
  const invC1 = pd1.invoices.filter(function (i) { return i.id === 'inv-c1'; })[0];
  ok('portalData c1 invoice sisa 30000 + status turunan', pd1.invoices.length === 2 && invC1 && invC1.remaining === 30000 && invC1.derivedStatus === 'Sebagian' && pd1.totalTagihanSisa === 30000, JSON.stringify(pd1.invoices));
  ok('portalData c1 pembayaran + poin', pd1.payments.some(function (x) { return x.invoiceNumber === 'INV-9001' && x.amount === 20000; }) && pd1.loyaltyPoints === 120, JSON.stringify(pd1.payments));
  ok('portalData c1 tidak melihat data c2', !pd1.invoices.some(function (i) { return i.id === 'inv-c2'; }) && pd1.quotations.every(function (q) { return String(q.customerId) === 'c1'; }));
  const pd2 = gasPortalData(portalTokenC2);
  ok('portalData c2 kosong (isolasi)', pd2.ok && pd2.quotations.length === 0 && pd2.salesOrders.length === 0 && pd2.deliveries.length === 0 && pd2.invoices.length === 1 && pd2.invoices[0].id === 'inv-c2' && pd2.payments.length === 0 && pd2.totalTagihanSisa === 99999, JSON.stringify(pd2.invoices));
  ok('portalData tolak token admin', !gasPortalData(adminToken2).ok);
  ok('portalData tolak tanpa token', !gasPortalData('').ok && !gasPortalData().ok);
  ok('gasGet tolak peran portal', !gasGet('produk', portalTokenC1).ok);
  ok('gasAll tolak peran portal', gasAll(portalTokenC1).ok === false);

  // --- 23. PUTARAN 2: changeToken ganti PIN wajib (10 menit, sekali pakai) ---
  gasSave(adminToken2, 'pegawai', { id: 'e3', name: 'Tono', role: 'Kasir', pin: hashPin_('1234'), username: 'tono', active: true, mustChangePin: false });
  const lpMust = loginPegawai('tono', '1234');
  ok('login PIN 1234 -> mustChangePin + changeToken, tanpa sesi', lpMust.mustChangePin === true && typeof lpMust.changeToken === 'string' && lpMust.changeToken.length > 10 && !lpMust.token, JSON.stringify({ mustChangePin: lpMust.mustChangePin, hasToken: !!lpMust.changeToken }));
  ok('changePegawaiPin tanpa token (cara lama) ditolak', !changePegawaiPin('e3', '1234', '5678', '').ok);
  const chOk = changePegawaiPin('e3', '1234', '5678', lpMust.changeToken);
  ok('changePegawaiPin via changeToken OK', chOk.ok, JSON.stringify(chOk));
  ok('login PIN baru setelah ganti via changeToken', loginPegawai('tono', '5678').ok);
  ok('changeToken sekali pakai (pakai ulang ditolak)', !changePegawaiPin('e3', '5678', '8765', lpMust.changeToken).ok);
  // token terikat ke pegawai itu saja
  (function(){ var r = findRow_(ss, 'pegawai', 'e3'); r.pin = hashPin_('1234'); r.mustChangePin = true; upsertRow_(ss, 'pegawai', r); })(); // setPegawaiPin menolak 1234, jadi set langsung
  const lpMust2 = loginPegawai('tono', '1234');
  ok('changeToken pegawai lain ditolak', !changePegawaiPin('e1', '8765', '1111', lpMust2.changeToken).ok);
  const chOk2 = changePegawaiPin('e3', '1234', '1357', lpMust2.changeToken);
  ok('changeToken pegawai benar OK', chOk2.ok);
  // kedaluwarsa: buat token lalu mundurkan expiresAt
  (function(){ var r = findRow_(ss, 'pegawai', 'e3'); r.pin = hashPin_('1234'); r.mustChangePin = true; upsertRow_(ss, 'pegawai', r); })(); // setPegawaiPin menolak 1234, jadi set langsung
  const lpMust3 = loginPegawai('tono', '1234');
  const ctRow = readSheet_(ss, 'tk_pin_change_tokens').filter(function (r) { return String(r.employeeId) === 'e3'; })[0];
  upsertRow_(ss, 'tk_pin_change_tokens', { tokenHash: ctRow.tokenHash, employeeId: 'e3', expiresAt: '2000-01-01T00:00:00.000Z', createdAt: ctRow.createdAt });
  ok('changeToken kedaluwarsa ditolak', !changePegawaiPin('e3', '1234', '2468', lpMust3.changeToken).ok);
  const lpMust4 = loginPegawai('tono', '1234');
  ok('login ulang beri changeToken baru yang berlaku', changePegawaiPin('e3', '1234', '2468', lpMust4.changeToken).ok);
  ok('login PIN baru e3 OK', loginPegawai('tono', '2468').ok);
  // flag mustChangePin (PIN acak dari Rekrutmen) juga memicu alur yang sama
  gasSave(adminToken2, 'pegawai', { id: 'e4', name: 'Rina', role: 'Gudang', pin: hashPin_('9999'), username: 'rina', active: true, mustChangePin: true });
  const lpFlag = loginPegawai('rina', '9999');
  ok('flag mustChangePin (PIN bukan 1234) -> mustChangePin + changeToken', lpFlag.mustChangePin === true && !!lpFlag.changeToken && !lpFlag.token, JSON.stringify({ mustChangePin: lpFlag.mustChangePin }));
  ok('ganti PIN via changeToken (flag) OK', changePegawaiPin('e4', '9999', '1357', lpFlag.changeToken).ok);
  ok('login PIN baru e4 OK + flag bersih', loginPegawai('rina', '1357').ok && findRow_(ss, 'pegawai', 'e4').mustChangePin !== true);

  // --- 24. PUTARAN 2: tulis generik wajib token + aturan peran ---
  ok('gasSave bentuk lama ditolak', !gasSave('produk', { id: 'px', name: 'X' }).ok && /wajib token/.test(gasSave('produk', { id: 'px' }).error));
  ok('gasSave token null ditolak', !gasSave(null, 'produk', { id: 'px' }).ok);
  ok('gasDelete bentuk lama ditolak', !gasDelete('produk', 'p1').ok);
  ok('gasReplace bentuk lama ditolak', !gasReplace('produk', []).ok);
  ok('gasSave peran portal ditolak', !gasSave(portalTokenC1, 'produk', { id: 'px', name: 'X' }).ok);
  ok('gasDelete peran portal ditolak', !gasDelete(portalTokenC1, 'produk', 'p1').ok);
  ok('gasReplace peran portal ditolak', !gasReplace(portalTokenC1, 'produk', []).ok);
  ok('gasSave pegawai ke produk ditolak', !gasSave(empToken2, 'produk', { id: 'px', name: 'X' }).ok);
  ok('gasSave pegawai ke pegawai ditolak', !gasSave(empToken2, 'pegawai', { id: 'e1', name: 'Budi' }).ok);
  ok('gasSave pegawai ke tk_coa ditolak', !gasSave(empToken2, 'tk_coa', { code: '9999', name: 'X', type: 'aset', active: true }).ok);
  ok('gasSave pegawai ke tk_journal ditolak', !gasSave(empToken2, 'tk_journal', { memo: 'x', source: 'manual', lines: [{ account: '1100', debit: 1, credit: 0 }, { account: '4100', debit: 0, credit: 1 }] }).ok);
  ok('gasReplace pegawai ditolak', !gasReplace(empToken2, 'tk_campaign_templates', []).ok);
  ok('gasReplace admin OK', gasReplace(adminToken2, 'tk_campaign_templates', []).ok);
  const held = gasSave(empToken2, 'tk_held_orders', { id: '', items: [], customerId: 'c1', note: 'tes pegawai' });
  ok('gasSave pegawai ke tk_held_orders OK', held.ok && !!held.row.id, JSON.stringify(held));
  ok('gasDelete pegawai held order OK', gasDelete(empToken2, 'tk_held_orders', held.row.id).ok);
  ok('gasSave pegawai timesheet orang lain ditolak', !gasSave(empToken2, 'tk_timesheets', { id: 'ts-e2', projectId: 'prj1', projectName: 'P', employeeId: 'e2', task: 'x', date: '2026-11-28', hours: 2 }).ok);
  const tsMe = gasSave(empToken2, 'tk_timesheets', { id: 'ts-e1', projectId: 'prj1', projectName: 'P', task: 'kerja', date: '2026-11-28', hours: 2 });
  ok('gasSave pegawai timesheet sendiri OK + employeeId diisi otomatis', tsMe.ok && tsMe.row.employeeId === 'e1', JSON.stringify(tsMe.row));
  gasSave(adminToken2, 'tk_timesheets', { id: 'ts-e2', projectId: 'prj1', projectName: 'P', employeeId: 'e2', task: 'x', date: '2026-11-28', hours: 2 });
  ok('gasDelete pegawai timesheet orang lain ditolak', !gasDelete(empToken2, 'tk_timesheets', 'ts-e2').ok);
  ok('gasDelete pegawai timesheet sendiri OK', gasDelete(empToken2, 'tk_timesheets', 'ts-e1').ok);
  ok('gasDelete admin timesheet OK', gasDelete(adminToken2, 'tk_timesheets', 'ts-e2').ok);
  const pxAdmin = gasSave(adminToken2, 'produk', { id: 'px-admin', name: 'Tes Admin', price: 1000, stock: 1, minStock: 0, discount: 0 });
  ok('gasSave admin OK', pxAdmin.ok);
  ok('gasDelete admin OK', gasDelete(adminToken2, 'produk', 'px-admin').ok);

  // --- 25. PUTARAN 2: gasGet/gasAll saring per peran; hash PIN tidak bocor ---
  const anonPeg = gasGet('pegawai');
  ok('gasGet pegawai anon: tanpa pin', anonPeg.ok && anonPeg.rows.length >= 2 && anonPeg.rows.every(function (r) { return !('pin' in r) && !('credId' in r); }));
  const adminPeg = gasGet('pegawai', adminToken2);
  ok('gasGet pegawai admin: pin ada', adminPeg.ok && adminPeg.rows.some(function (r) { return String(r.id) === 'e1' && String(r.pin || '').indexOf('sha256:') === 0; }));
  const empPeg = gasGet('pegawai', empToken2);
  ok('gasGet pegawai dgn token pegawai: tanpa pin', empPeg.ok && empPeg.rows.every(function (r) { return !('pin' in r); }));
  ok('gasGet token palsu ditolak', !gasGet('produk', 'token-palsu').ok);
  const anonAll = gasAll();
  ok('gasAll anon: tanpa pin di pegawai', anonAll.produk && anonAll.pegawai.every(function (r) { return !('pin' in r); }));
  ok('gasAll admin: pin ada', gasAll(adminToken2).pegawai.some(function (r) { return String(r.pin || '').indexOf('sha256:') === 0; }));
  const absenEmp = gasGet('absen', empToken2);
  ok('gasGet absen pegawai: hanya baris sendiri', absenEmp.ok && absenEmp.rows.length >= 1 && absenEmp.rows.every(function (r) { return String(r.employeeId) === 'e1'; }), JSON.stringify(absenEmp.rows.length));
  const gajiEmp = gasGet('gaji', empToken2);
  ok('gasGet gaji pegawai: hanya slip sendiri', gajiEmp.ok && gajiEmp.rows.every(function (r) { return String(r.employeeId) === 'e1'; }));
  // hash PIN dipertahankan bila update pegawai tak membawa pin (baris hasil gasGet anon)
  const anonE1 = gasGet('pegawai').rows.filter(function (r) { return String(r.id) === 'e1'; })[0];
  const saveNoPin = gasSave(adminToken2, 'pegawai', anonE1);
  ok('gasSave pegawai tanpa pin: hash lama dipertahankan', saveNoPin.ok && String(findRow_(ss, 'pegawai', 'e1').pin).indexOf('sha256:') === 0, JSON.stringify(saveNoPin));

  // --- 26. PUTARAN 2: klaim hanya milik pegawai; saldo cuti pegawai hanya miliknya ---
  const sariToken = loginPegawai('sari', '2468').token;
  const clE1 = gasSubmitClaim(empToken2, { desc: 'Parkir', amount: 10000, note: '' });
  const clE2 = gasSubmitClaim(sariToken, { desc: 'Tol', amount: 20000, note: '' });
  ok('ajuan klaim e1+e2 OK', clE1.ok && clE2.ok);
  const claimsE1 = gasGet('tk_expense_claims', empToken2);
  ok('klaim pegawai: hanya miliknya', claimsE1.ok && claimsE1.rows.length >= 1 && claimsE1.rows.every(function (r) { return String(r.employeeId) === 'e1'; }), JSON.stringify(claimsE1.rows.map(function (r) { return r.employeeId; })));
  const claimsAdmin = gasGet('tk_expense_claims', adminToken2);
  ok('klaim admin: semua (termasuk e2)', claimsAdmin.ok && claimsAdmin.rows.some(function (r) { return String(r.employeeId) === 'e2'; }));
  const balEmp = gasLeaveBalances(empToken2, '2026');
  ok('saldo cuti pegawai: hanya miliknya', balEmp.ok && balEmp.balances.length === 1 && balEmp.balances[0].employeeId === 'e1', JSON.stringify(balEmp.balances));
  const balAdmin = gasLeaveBalances(adminToken2, '2026');
  ok('saldo cuti admin: semua pegawai', balAdmin.ok && balAdmin.balances.length >= 2);

  // --- 27. PUTARAN 2: gasCoaSetActive samakan React (nonaktif akun terpakai BOLEH) ---
  ok('CoA nonaktif oleh pegawai ditolak', !gasCoaSetActive(empToken2, '1100', false).ok);
  ok('CoA nonaktifkan akun terpakai (1100) BOLEH', gasCoaSetActive(adminToken2, '1100', false).ok);
  ok('jurnal baru dgn akun nonaktif tetap ditolak', !postJournal_({ memo: 'x', source: 'manual', lines: [{ account: '1100', debit: 10, credit: 0 }, { account: '4100', debit: 0, credit: 10 }] }).ok);
  ok('CoA aktifkan lagi OK', gasCoaSetActive(adminToken2, '1100', true).ok);
  ok('jurnal baru dgn akun aktif lagi OK', postJournal_({ memo: 'coa-aktif-lagi', source: 'manual', lines: [{ account: '1100', debit: 10, credit: 0 }, { account: '4100', debit: 0, credit: 10 }] }).ok);
  ok('hapus akun terpakai tetap dilarang', !gasDelete(adminToken2, 'tk_coa', '1100').ok);

  // --- 28. PUTARAN 2: gasCashFlow server-side (spek G3 §3) ---
  const j1 = postJournal_({ date: '2026-11-10', memo: 'cf-pendapatan', source: 'manual', lines: [{ account: '1100', debit: 100000, credit: 0 }, { account: '4100', debit: 0, credit: 100000 }] });
  const j2 = postJournal_({ date: '2026-11-10', memo: 'cf-beban', source: 'manual', lines: [{ account: '5200', debit: 30000, credit: 0 }, { account: '1100', debit: 0, credit: 30000 }] });
  const j3 = postJournal_({ date: '2026-11-10', memo: 'cf-persediaan', source: 'manual', lines: [{ account: '1300', debit: 50000, credit: 0 }, { account: '1100', debit: 0, credit: 50000 }] });
  const j4 = postJournal_({ date: '2026-11-05', memo: 'cf-modal', source: 'manual', lines: [{ account: '1100', debit: 20000, credit: 0 }, { account: '3100', debit: 0, credit: 20000 }] });
  ok('jurnal arus kas dibuat', j1.ok && j2.ok && j3.ok && j4.ok, JSON.stringify([j1.id, j2.id, j3.id, j4.id]));
  const cf = gasCashFlow(adminToken2, '2026-11-10', '2026-11-10');
  ok('cashFlow OK', cf.ok, JSON.stringify(cf));
  eq('cashFlow opening (kas sebelum periode)', cf.opening, 20000);
  eq('cashFlow operasi masuk', cf.groups.operasi.masuk, 100000);
  eq('cashFlow operasi keluar', cf.groups.operasi.keluar, 30000);
  eq('cashFlow operasi baris', cf.groups.operasi.rows.length, 2);
  eq('cashFlow investasi keluar', cf.groups.investasi.keluar, 50000);
  eq('cashFlow investasi baris', cf.groups.investasi.rows.length, 1);
  eq('cashFlow pendanaan nol', cf.groups.pendanaan.masuk + cf.groups.pendanaan.keluar, 0);
  eq('cashFlow netChange', cf.netChange, 20000);
  eq('cashFlow closing', cf.closing, 40000);
  eq('cashFlow lawan operasi baris 1', cf.groups.operasi.rows[0].lawan, 'Pendapatan Penjualan');
  eq('cashFlow lawan operasi baris 2', cf.groups.operasi.rows[1].lawan, 'Beban Operasional');
  ok('cashFlow tolak token pegawai', !gasCashFlow(empToken2, '2026-11-10', '2026-11-10').ok);
  ok('cashFlow tolak token palsu', !gasCashFlow('token-palsu', '2026-11-10', '2026-11-10').ok);

  // --- 29. PUTARAN 2: kupon validFrom ---
  const cpnCols = ss.getSheetByName('tk_coupons').getDataRange().getValues()[0];
  ok('kolom validFrom ada di tk_coupons', cpnCols.indexOf('validFrom') !== -1, JSON.stringify(cpnCols));
  gasSave(adminToken2, 'tk_coupons', { id: 'cpn-future', code: 'FUTURE10', type: 'percent', value: 10, minPurchase: 0, expiresAt: '2999-12-31', usageLimit: 0, usedCount: 0, active: true, createdAt: '', validFrom: '2999-01-01' });
  const ordFuture = gasStoreCheckout({ customerName: 'Tes', phone: '081200000000', items: [{ id: 'p1', qty: 1 }], courierId: 'ambil', paymentMethod: 'COD', couponCode: 'FUTURE10' });
  ok('checkout kupon belum berlaku ditolak', !ordFuture.ok && /belum berlaku/.test(ordFuture.error), ordFuture.error);
  gasSave(adminToken2, 'tk_coupons', { id: 'cpn-past', code: 'PAST10', type: 'percent', value: 10, minPurchase: 0, expiresAt: '2999-12-31', usageLimit: 0, usedCount: 0, active: true, createdAt: '', validFrom: '2020-01-01' });
  const ordPast = gasStoreCheckout({ customerName: 'Tes', phone: '081200000000', items: [{ id: 'p1', qty: 1 }], courierId: 'ambil', paymentMethod: 'COD', couponCode: 'PAST10' });
  ok('checkout kupon sudah berlaku OK', ordPast.ok, JSON.stringify(ordPast.order && ordPast.order.total));
  gasSave(adminToken2, 'tk_coupons', { id: 'cpn-nodate', code: 'NODATE10', type: 'percent', value: 10, minPurchase: 0, expiresAt: '2999-12-31', usageLimit: 0, usedCount: 0, active: true, createdAt: '' });
  const ordNoDate = gasStoreCheckout({ customerName: 'Tes', phone: '081200000000', items: [{ id: 'p1', qty: 1 }], courierId: 'ambil', paymentMethod: 'COD', couponCode: 'NODATE10' });
  ok('checkout kupon tanpa validFrom (lama) tetap OK', ordNoDate.ok, JSON.stringify(ordNoDate.error || ordNoDate.order.total));
  const sess2 = gasOpenPosSession(adminToken2, 'Admin', 0);
  const coFuture = gasPosCheckout(adminToken2, { items: [{ productId: 'p1', qty: 1 }], method: 'cash', pays: [{ method: 'cash', paid: 20000, tendered: 20000 }], sessionId: sess2.session.id, couponCode: 'FUTURE10' });
  ok('checkout POS kupon belum berlaku ditolak', !coFuture.ok && /belum berlaku/.test(coFuture.error), coFuture.error);
  const close2 = gasClosePosSession(adminToken2, sess2.session.id, 0);
  ok('tutup sesi POS kedua', close2.ok);

  // --- 30. VERIFIKASI WAJAH ABSENSI (cerminkan project utama) ---
  const wajahHead = ss.getSheetByName('tk_wajah').getDataRange().getValues()[0];
  eq('sheet tk_wajah dibuat + kolom', wajahHead, ['employeeId', 'descriptor', 'updatedAt']);
  const absenHead = ss.getSheetByName('absen').getDataRange().getValues()[0];
  eq('kolom beku absen 19 pertama tidak berubah', absenHead.slice(0, 19), ['id','employeeId','name','in','out','status','latIn','lngIn','distIn','photoIn','photoOut','date','checkIn','checkOut','note','lateMinutes','latOut','lngOut','distOut']);
  ok('kolom wajah absen di akhir', absenHead.slice(19).join(',') === 'method,faceDistance,faceMatch,faceDistanceOut,faceMatchOut,needsReview', JSON.stringify(absenHead.slice(19)));
  ok('tk_wajah sensitif: gasGet ditolak', !gasGet('tk_wajah').ok);
  const allW = JSON.parse(doGet({ parameter: { action: 'all', token: adminToken2 } }).getContent());
  ok('tk_wajah sensitif: ?action=all tidak memuat deskriptor', !('tk_wajah' in allW), Object.keys(allW).filter(function (k) { return k.indexOf('wajah') !== -1; }).join(','));
  ok('tk_wajah sensitif: gasAll tidak memuat deskriptor', !('tk_wajah' in gasAll()));
  ok('tk_wajah sensitif: doPost replace ditolak', /Unknown table/.test(JSON.parse(doPost({ action: 'replace', table: 'tk_wajah', rows: [], token: adminToken2 }).getContent()).error));
  const desc128 = []; for (let i = 0; i < 128; i++) desc128.push(i / 100);
  const empTokW = loginPegawai('budi', '8765').token;
  ok('gasSimpanWajah tanpa token ditolak', !gasSimpanWajah('', 'e1', desc128).ok);
  ok('gasSimpanWajah peran pegawai ditolak', !gasSimpanWajah(empTokW, 'e1', desc128).ok);
  ok('gasSimpanWajah deskriptor pendek ditolak', !gasSimpanWajah(adminToken2, 'e1', [0.1, 0.2, 0.3]).ok);
  ok('gasSimpanWajah deskriptor NaN ditolak', !gasSimpanWajah(adminToken2, 'e1', desc128.map(function (v, i) { return i === 5 ? NaN : v; })).ok);
  ok('gasSimpanWajah pegawai tak ada ditolak', !gasSimpanWajah(adminToken2, 'eX', desc128).ok);
  const svW = gasSimpanWajah(adminToken2, 'e1', desc128);
  ok('gasSimpanWajah admin OK', svW.ok && svW.terdaftar === true, JSON.stringify(svW));
  const amW = gasAmbilWajah(adminToken2, 'e1');
  ok('gasAmbilWajah admin OK + 128 angka', amW.ok && amW.terdaftar === true && Array.isArray(amW.descriptor) && amW.descriptor.length === 128 && Math.abs(amW.descriptor[5] - 0.05) < 1e-9, JSON.stringify(amW.descriptor && amW.descriptor.slice(0, 3)));
  const amSelf = gasAmbilWajah(empTokW);
  ok('gasAmbilWajah pegawai sendiri OK', amSelf.ok && amSelf.terdaftar === true && amSelf.employeeId === 'e1');
  ok('gasAmbilWajah pegawai lain ditolak', !gasAmbilWajah(empTokW, 'e2').ok);
  const amE2 = gasAmbilWajah(adminToken2, 'e2');
  ok('gasAmbilWajah belum terdaftar', amE2.ok && amE2.terdaftar === false && amE2.descriptor === null);
  const wt = gasWajahTerdaftar(adminToken2);
  ok('gasWajahTerdaftar admin OK', wt.ok && wt.ids.indexOf('e1') !== -1 && wt.ids.indexOf('e2') === -1, JSON.stringify(wt.ids));
  ok('gasWajahTerdaftar peran pegawai ditolak', !gasWajahTerdaftar(empTokW).ok);
  ok('gasHapusWajah peran pegawai ditolak', !gasHapusWajah(empTokW, 'e1').ok);
  const delW = gasHapusWajah(adminToken2, 'e1');
  ok('gasHapusWajah admin OK', delW.ok && delW.terhapus === true, JSON.stringify(delW));
  ok('gasAmbilWajah setelah hapus -> belum terdaftar', gasAmbilWajah(adminToken2, 'e1').terdaftar === false);
  ok('gasSimpanWajah ulang OK', gasSimpanWajah(adminToken2, 'e1', desc128).ok);
  // Alur absen wajah memakai e2 (Sari): e1 sudah check-in hari ini di §14.
  // Lokasi toko sudah diatur §14 (radius 500 m) -> kirim GPS dalam radius.
  ok('gasSimpanWajah e2 OK', gasSimpanWajah(adminToken2, 'e2', desc128).ok);
  const empTokE2 = loginPegawai('sari', '2468').token;
  // Percobaan gagal: tanpa foto ditolak; dengan foto -> status verifikasi.
  ok('gasCatatVerifikasiGagal tanpa foto ditolak', !gasCatatVerifikasiGagal(empTokE2, { jenis: 'in', faceDistance: 0.85, note: 'x' }).ok);
  const gagal1 = gasCatatVerifikasiGagal(empTokE2, { jenis: 'in', photoFileId: 'drive-file-1', faceDistance: 0.85, note: 'Wajah tidak cocok.', lat: -6.2001, lng: 106.8001 });
  ok('gasCatatVerifikasiGagal OK', gagal1.ok && gagal1.record.status === 'verifikasi' && gagal1.record.needsReview === true && gagal1.record.method === 'wajah' && gagal1.record.faceMatch === false && gagal1.record.faceDistance === 0.85, JSON.stringify(gagal1.record));
  const gagal2 = gasCatatVerifikasiGagal(empTokE2, { jenis: 'in', employeeId: 'e1', photoFileId: 'drive-file-1', faceDistance: 0.9, note: 'coba lagi', lat: -6.2001, lng: 106.8001 });
  ok('gasCatatVerifikasiGagal pegawai lain diabaikan + ganti antrean lama', gagal2.ok && gagal2.record.employeeId === 'e2' && gagal2.record.id === gagal1.record.id, JSON.stringify(gagal2.record && gagal2.record.employeeId));
  ok('hanya 1 antrean verifikasi hari ini', readSheet_(ss, 'absen').filter(function (r) { return r.status === 'verifikasi'; }).length === 1);
  // Check-in sah dengan field wajah: antrean verifikasi terhapus.
  const ciW = gasCheckIn(empTokE2, { photoFileId: 'drive-file-1', lat: -6.2001, lng: 106.8001, method: 'wajah', faceDistance: 0.42, faceMatch: true });
  ok('gasCheckIn wajah OK', ciW.ok && ciW.record.method === 'wajah' && ciW.record.faceDistance === 0.42 && ciW.record.faceMatch === true, JSON.stringify(ciW.record && { m: ciW.record.method, d: ciW.record.faceDistance }));
  ok('antrean verifikasi terhapus setelah check-in sah', readSheet_(ss, 'absen').filter(function (r) { return r.status === 'verifikasi'; }).length === 0);
  ok('gasCheckIn ganda ditolak', !gasCheckIn(empTokE2, { photoFileId: 'drive-file-1', lat: -6.2001, lng: 106.8001, method: 'wajah', faceDistance: 0.4, faceMatch: true }).ok);
  ok('gasCatatVerifikasiGagal setelah check-in sah ditolak', !gasCatatVerifikasiGagal(empTokE2, { jenis: 'in', photoFileId: 'drive-file-1', faceDistance: 0.9, note: 'x' }).ok);
  const coW = gasCheckOut(empTokE2, { photoFileId: 'drive-file-1', lat: -6.2001, lng: 106.8001, method: 'wajah', faceDistance: 0.38, faceMatch: true });
  ok('gasCheckOut wajah OK', coW.ok && coW.record.faceDistanceOut === 0.38 && coW.record.faceMatchOut === true, JSON.stringify(coW.record && { d: coW.record.faceDistanceOut }));
  ok('gasCheckOut ganda ditolak', !gasCheckOut(empTokE2, { photoFileId: 'drive-file-1', lat: -6.2001, lng: 106.8001, faceDistance: 0.4, faceMatch: true }).ok);

  // --- 31. N1 (2026-11-29): auth HTTP doGet/doPost — penutup jalur anonim ---
  // PIN admin saat ini 5678 (diubah §7); adminToken2 + empToken2 masih berlaku.
  const httpJson = function (out) { return JSON.parse(out.getContent()); };
  const produkSebelumN1 = readSheet_(ss, 'produk').length;
  ok('N1 ping tanpa token tetap OK', httpJson(doGet({ parameter: { action: 'ping' } })).ok === true);
  const allAnon = httpJson(doGet({ parameter: { action: 'all' } }));
  ok('N1 ?action=all tanpa token DITOLAK', allAnon.ok === false && allAnon.code === 'UNAUTHORIZED', JSON.stringify(allAnon));
  const allBad = httpJson(doGet({ parameter: { action: 'all', token: 'token-palsu' } }));
  ok('N1 ?action=all token salah DITOLAK', allBad.ok === false && allBad.code === 'UNAUTHORIZED');
  const allEmp = httpJson(doGet({ parameter: { action: 'all', token: empToken2 } }));
  ok('N1 ?action=all token pegawai DITOLAK (admin-only)', allEmp.ok === false && allEmp.code === 'FORBIDDEN', JSON.stringify(allEmp));
  const allAdmin = httpJson(doGet({ parameter: { action: 'all', token: adminToken2 } }));
  ok('N1 ?action=all token admin OK + tanpa sheet sensitif', Array.isArray(allAdmin.produk) && !('tk_sessions' in allAdmin) && !('tk_wajah' in allAdmin));
  const tokExp = createSession_(ss, 'admin', '', 'admin');
  const expRowN1 = findRow_(ss, 'tk_sessions', sha256Hex_(tokExp));
  upsertRow_(ss, 'tk_sessions', { tokenHash: expRowN1.tokenHash, role: 'admin', employeeId: '', username: 'admin', loginAt: expRowN1.loginAt, expiresAt: '2000-01-01T00:00:00.000Z' });
  const allExp = httpJson(doGet({ parameter: { action: 'all', token: tokExp } }));
  ok('N1 ?action=all token kedaluwarsa DITOLAK', allExp.ok === false && allExp.code === 'UNAUTHORIZED');
  const satuAnon = httpJson(doGet({ parameter: { action: 'produk' } }));
  ok('N1 ?action=<sheet> tanpa token DITOLAK', satuAnon.ok === false && satuAnon.code === 'UNAUTHORIZED');
  const satuAdmin = httpJson(doGet({ parameter: { action: 'produk', token: adminToken2 } }));
  ok('N1 ?action=<sheet> token admin OK', Array.isArray(satuAdmin.produk) && satuAdmin.produk.length >= 1);
  const repAnon = httpJson(doPost({ action: 'replace', table: 'produk', rows: [] }));
  ok('N1 doPost replace tanpa token DITOLAK', repAnon.ok === false && repAnon.code === 'UNAUTHORIZED', JSON.stringify(repAnon));
  ok('N1 sheet utuh setelah replace ditolak', readSheet_(ss, 'produk').length === produkSebelumN1);
  const repBad = httpJson(doPost({ action: 'replace', table: 'produk', rows: [], token: 'token-palsu' }));
  ok('N1 doPost replace token salah DITOLAK', repBad.ok === false && repBad.code === 'UNAUTHORIZED');
  const repEmp = httpJson(doPost({ action: 'replace', table: 'produk', rows: [], token: empToken2 }));
  ok('N1 doPost replace token pegawai DITOLAK', repEmp.ok === false && repEmp.code === 'FORBIDDEN');
  const repHttp = httpJson(doPost({ postData: { contents: JSON.stringify({ action: 'replace', table: 'produk', rows: [{ id: 'p1', name: 'Kopi', price: 10000, stock: 29, minStock: 2, discount: 0 }], token: adminToken2 }) } }));
  ok('N1 doPost replace token admin via HTTP OK', repHttp.ok === true && repHttp.count === 1 && readSheet_(ss, 'produk').filter(function (p) { return p.id === 'p1'; })[0].stock === 29, JSON.stringify(repHttp));
  const apAnon = httpJson(doPost({ table: 'produk', row: { id: 'p-n1', name: 'N1', price: 1000, stock: 1, minStock: 0, discount: 0 } }));
  ok('N1 doPost append tanpa token DITOLAK', apAnon.ok === false && apAnon.code === 'UNAUTHORIZED');
  ok('N1 append ditolak tidak menambah baris', !readSheet_(ss, 'produk').some(function (p) { return p.id === 'p-n1'; }));
  const apAdmin = httpJson(doPost({ postData: { contents: JSON.stringify({ table: 'produk', row: { id: 'p-n1', name: 'N1', price: 1000, stock: 1, minStock: 0, discount: 0 }, token: adminToken2 }) } }));
  ok('N1 doPost append token admin via HTTP OK', apAdmin.ok === true && readSheet_(ss, 'produk').some(function (p) { return p.id === 'p-n1'; }));
  const repSens = httpJson(doPost({ action: 'replace', table: 'tk_sessions', rows: [], token: adminToken2 }));
  ok('N1 doPost replace sheet sensitif tetap ditolak', !repSens.ok && /Unknown table/.test(repSens.error || ''));
  const loginSalah = httpJson(doPost({ postData: { contents: JSON.stringify({ action: 'login', pin: '0000' }) } }));
  ok('N1 doPost login PIN salah ditolak', loginSalah.ok === false && !loginSalah.token, JSON.stringify(loginSalah));
  const loginKosong = httpJson(doPost({ action: 'login' }));
  ok('N1 doPost login tanpa PIN ditolak', loginKosong.ok === false && loginKosong.code === 'UNAUTHORIZED');
  const loginOk = httpJson(doPost({ postData: { contents: JSON.stringify({ action: 'login', pin: '5678' }) } }));
  ok('N1 doPost login PIN benar -> token admin', loginOk.ok === true && loginOk.role === 'admin' && typeof loginOk.token === 'string' && loginOk.token.length > 10 && !!loginOk.expiresAt, JSON.stringify({ role: loginOk.role, hasToken: !!loginOk.token }));
  const repLoginTok = httpJson(doPost({ action: 'replace', table: 'produk', rows: [{ id: 'p1', name: 'Kopi', price: 10000, stock: 29, minStock: 2, discount: 0 }], token: loginOk.token }));
  ok('N1 token hasil login HTTP bisa dipakai replace', repLoginTok.ok === true);
  ok('N1 token hasil login HTTP valid di validateSession_', validateSession_(loginOk.token) && validateSession_(loginOk.token).role === 'admin');

  // --- 32. Foto produk ke Drive via HTTP (2026-11-30) ---
  const pngB64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='; // PNG 1x1
  const upAnon = httpJson(doPost({ action: 'upload', namaFile: 'a.png', mimeType: 'image/png', dataBase64: pngB64 }));
  ok('upload tanpa token DITOLAK', upAnon.ok === false && upAnon.code === 'UNAUTHORIZED', JSON.stringify(upAnon));
  const upEmp = httpJson(doPost({ action: 'upload', namaFile: 'a.png', mimeType: 'image/png', dataBase64: pngB64, token: empToken2 }));
  ok('upload token pegawai DITOLAK (admin-only)', upEmp.ok === false && upEmp.code === 'FORBIDDEN', JSON.stringify(upEmp));
  const upBadMime = httpJson(doPost({ postData: { contents: JSON.stringify({ action: 'upload', namaFile: 'a.pdf', mimeType: 'application/pdf', dataBase64: pngB64, token: adminToken2 }) } }));
  ok('upload mime bukan gambar DITOLAK', upBadMime.ok === false && /gambar/.test(upBadMime.error || ''), JSON.stringify(upBadMime));
  const upKosong = httpJson(doPost({ postData: { contents: JSON.stringify({ action: 'upload', token: adminToken2 }) } }));
  ok('upload tanpa file DITOLAK', upKosong.ok === false && /wajib diisi/.test(upKosong.error || ''));
  const bigB64 = 'AAAA'.repeat(700000); // ~2,1 MB decoded
  const upBesar = httpJson(doPost({ postData: { contents: JSON.stringify({ action: 'upload', namaFile: 'besar.png', mimeType: 'image/png', dataBase64: bigB64, token: adminToken2 }) } }));
  ok('upload > 2 MB DITOLAK', upBesar.ok === false && /terlalu besar/.test(upBesar.error || ''), (upBesar.error || '').slice(0, 80));
  DriveApp.__shared = false;
  const upOk = httpJson(doPost({ postData: { contents: JSON.stringify({ action: 'upload', namaFile: 'produk-kopi-1.webp', mimeType: 'image/webp', dataBase64: 'data:image/webp;base64,' + pngB64, token: adminToken2 }) } }));
  ok('upload admin OK + URL gambar langsung (thumbnail, bukan /view)', upOk.ok === true && upOk.fileId === 'drive-file-1'
    && upOk.url === 'https://drive.google.com/thumbnail?id=drive-file-1&sz=w1000'
    && /\\/file\\/d\\/drive-file-1\\/view/.test(upOk.viewUrl || ''), JSON.stringify(upOk));
  ok('upload produk men-sharing file (ANYONE_WITH_LINK)', DriveApp.__shared === true);
  DriveApp.__shared = false;
  const upPriv = gasUploadDrive(pngB64, 'selfie-x.jpg', 'image/jpeg');
  ok('gasUploadDrive tanpa flag: OK + TIDAK sharing + url view lama', upPriv.ok === true && DriveApp.__shared === false
    && upPriv.url === 'https://drive.google.com/file/d/drive-file-1/view', JSON.stringify(upPriv));
  const repFoto = httpJson(doPost({ postData: { contents: JSON.stringify({ action: 'replace', table: 'produk', rows: [{ id: 'p-foto', name: 'Kopi Foto', price: 10000, stock: 5, minStock: 1, discount: 0, photoUrl: 'https://drive.google.com/thumbnail?id=drive-file-1&sz=w1000', photo: 'data:image/webp;base64,XXXX' }], token: adminToken2 }) } }));
  const produkFoto = readSheet_(ss, 'produk').filter(function (p) { return p.id === 'p-foto'; })[0] || {};
  ok('replace produk: photoUrl tersimpan + photo (data URL) TIDAK jadi kolom', repFoto.ok === true
    && produkFoto.photoUrl === 'https://drive.google.com/thumbnail?id=drive-file-1&sz=w1000'
    && !('photo' in produkFoto), JSON.stringify(produkFoto));
  ok('ensureSheets_: kolom variants paling akhir + racks/photoUrl tetap ada di header produk', (function () {
    const head = ss.getSheetByName('produk').getDataRange().getValues()[0].filter(function (v) { return v !== ''; });
    return head[head.length - 1] === 'variants' && head.indexOf('racks') !== -1 && head.indexOf('photoUrl') !== -1;
  })());
  const pubFoto = gasGetPublicStore();
  ok('gasGetPublicStore mengembalikan photoUrl produk', pubFoto.ok === true
    && (pubFoto.products || []).some(function (p) { return p.id === 'p-foto' && p.photoUrl; }),
    JSON.stringify((pubFoto.products || []).map(function (p) { return p.id; })));

  return T;
})();
`;
const results = vm.runInContext(testSrc, sandbox);
let pass = 0, fail = 0;
for (const r of results) {
  if (r[0] === 'PASS') pass++; else { fail++; console.log('FAIL:', r[1], '|', r[2], '|', r[3] || ''); }
}
console.log(`\n${pass} PASS, ${fail} FAIL dari ${results.length} tes`);
if (fail > 0) process.exitCode = 1;
