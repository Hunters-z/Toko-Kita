// ApiLaporan.gs — pengaturan, dashboard, ringkasan penjualan, aging, API lokal. Dipecah dari Code.gs 2026-11-30, tanpa perubahan logika.

// Link WhatsApp untuk satu penerima (pesan sudah di-render per penerima).
function gasWaLink(phone, text) {
  const n = normalizePhoneId_(phone);
  if (!n) return { ok: false, error: 'Nomor HP tidak valid.' };
  return { ok: true, url: 'https://wa.me/' + n + '?text=' + encodeURIComponent(text || '') };
}


// --- Pengaturan toko & website (satu baris 'site' di sheet website). ---
function gasGetSettings(token) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const out = {};
  for (const r of readSheet_(ss, 'settings')) out[String(r.key)] = r.value;
  return { ok: true, settings: out };
}

function gasSetSetting(token, key, value) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  if (!key) return { ok: false, error: 'Key wajib diisi.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  setSetting_(ss, key, value);
  return { ok: true };
}

// F10 (toko-ringan-1): fungsi ini SENGAJA tetap publik tanpa token —
// diperiksa 2026-12-11, baris 'website' hanya berisi field tampilan toko
// publik (storeName, contactPhone, openingHours, hero*, promo*, couriers,
// isOnlineStoreActive, seo*, featuredProductIds) yang memang juga keluar
// lewat gasGetPublicStore; tidak ada field sensitif/biaya di sini.
// Dipakai halaman Website.html (admin, tapi tanpa token pun aman).
function gasGetWebsiteSettings() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheets_(ss);
  return { ok: true, website: readSheet_(ss, 'website')[0] || {} };
}

function gasSaveWebsiteSettings(token, obj) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const prev = readSheet_(ss, 'website')[0] || { id: 'site' };
  const row = {};
  for (const c of SHEETS.website) row[c] = (obj && obj[c] !== undefined) ? obj[c] : (prev[c] || '');
  row.id = 'site';
  upsertRow_(ss, 'website', row);
  return { ok: true, website: row };
}


// --- Laporan operasional (G1 §1/§11, G3 §4/§8). ---
function gasDashboard(token) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const txs = readSheet_(ss, 'transaksi');
  const invs = readSheet_(ss, 'invoice');
  const products = readSheet_(ss, 'produk');
  const expenses = readSheet_(ss, 'pengeluaran');
  const today = todayStr_();
  const todayTxs = txs.filter(function (t) { return String(t.date || '').slice(0, 10) === today; });
  const totalPenjualan = txs.reduce(function (s, t) { return s + num_(t.total); }, 0);
  const belumDibayar = invs.reduce(function (s, i) {
    const d = invoiceDerived_(i);
    return s + (d.status === 'Dibayar' ? 0 : d.remaining);
  }, 0);
  let labaKotor = 0;
  for (const t of txs) for (const it of (t.items || [])) labaKotor += (num_(it.price) - num_(it.cost)) * num_(it.qty);
  const totalPengeluaran = expenses.reduce(function (s, e) { return s + num_(e.amount); }, 0);
  const lowStock = products.filter(function (p) { return num_(p.stock) > 0 && num_(p.stock) <= num_(p.minStock); });
  const outOfStock = products.filter(function (p) { return num_(p.stock) === 0; });
  return { ok: true,
    penjualanHariIni: todayTxs.reduce(function (s, t) { return s + num_(t.total); }, 0),
    jumlahTransaksiHariIni: todayTxs.length,
    totalPenjualan: totalPenjualan, belumDibayar: belumDibayar,
    labaBersih: labaKotor - totalPengeluaran,
    jumlahPelanggan: readSheet_(ss, 'pelanggan').length,
    lowStock: lowStock, outOfStock: outOfStock };
}

function gasSalesSummary(token, start, end) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const inRange = function (d) {
    const s = String(d || '').slice(0, 10);
    if (!s) return !start && !end;
    if (start && s < start) return false;
    if (end && s > end) return false;
    return true;
  };
  const txs = readSheet_(ss, 'transaksi').filter(function (t) { return inRange(t.date); });
  const expenses = readSheet_(ss, 'pengeluaran').filter(function (e) { return inRange(e.date || e.at); });
  let omzet = 0, labaKotor = 0, itemTerjual = 0;
  const byProduct = {};
  for (const t of txs) {
    omzet += num_(t.total);
    for (const it of (t.items || [])) {
      labaKotor += (num_(it.price) - num_(it.cost)) * num_(it.qty);
      itemTerjual += num_(it.qty);
      const k = it.name || it.productId;
      byProduct[k] = byProduct[k] || { name: k, qty: 0, omzet: 0 };
      byProduct[k].qty += num_(it.qty); byProduct[k].omzet += num_(it.price) * num_(it.qty);
    }
  }
  const pengeluaran = expenses.reduce(function (s, e) { return s + num_(e.amount); }, 0);
  const top = Object.keys(byProduct).map(function (k) { return byProduct[k]; })
    .sort(function (a, b) { return b.qty - a.qty; }).slice(0, 6);
  return { ok: true, omzet: omzet, labaKotor: labaKotor, pengeluaran: pengeluaran,
    labaBersih: labaKotor - pengeluaran, labaKas: omzet - pengeluaran,
    jumlahTransaksi: txs.length, itemTerjual: itemTerjual, produkTerlaris: top };
}

// Aging piutang (G3 §4): hanya invoice remaining > 0, urut paling telat dulu.
function gasAging(token) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const today = todayStr_();
  const buckets = { '0-30': 0, '31-60': 0, '61-90': 0, '>90': 0 };
  let totalPiutang = 0;
  const list = [];
  for (const inv of readSheet_(ss, 'invoice')) {
    const d = invoiceDerived_(inv);
    if (d.remaining <= 0) continue;
    const overdue = Math.max(0, daysBetween_(d.dueDate, today));
    const bucket = overdue <= 30 ? '0-30' : overdue <= 60 ? '31-60' : overdue <= 90 ? '61-90' : '>90';
    buckets[bucket] += d.remaining;
    totalPiutang += d.remaining;
    list.push({ id: inv.id, number: inv.number || inv.id, customer: inv.customer,
      total: num_(inv.total), paid: d.paid, remaining: d.remaining,
      dueDate: d.dueDate, daysOverdue: overdue, bucket: bucket, status: d.status });
  }
  list.sort(function (a, b) { return b.daysOverdue - a.daysOverdue; });
  return { ok: true, totalPiutang: totalPiutang, openCount: list.length, buckets: buckets, list: list };
}

function gasArFollowupAdd(token, fu) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (!fu || !fu.invoiceId || !fu.note) return { ok: false, error: 'Invoice dan catatan wajib diisi.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const inv = findRow_(ss, 'invoice', fu.invoiceId);
  if (!inv) return { ok: false, error: 'Invoice tidak ditemukan.' };
  const row = { id: 'FU-' + new Date().getTime().toString(36), invoiceId: fu.invoiceId,
    customer: inv.customer || '', date: todayStr_(), method: fu.method || 'Telepon',
    note: fu.note, nextDate: fu.nextDate || '' };
  appendRow_(ss, 'tk_ar_followups', row);
  return { ok: true, followup: row };
}


// --- API lokal (padanan server dari window.TokoKitaAPI, G4 §8). ---
// Beda dari versi React: butuh sesi (di React siapa pun bisa memanggil dari
// DevTools — di GAS itu celah, jadi diwajibkan login kasir/admin).
function gasApiGetProducts(token) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return { ok: true, products: readSheet_(ss, 'produk').map(function (p) {
    return { id: p.id, name: p.name, emoji: p.emoji, price: num_(p.price),
      discount: num_(p.discount), effPrice: effPrice_(p), stock: num_(p.stock), minStock: num_(p.minStock) };
  }) };
}

function gasApiCreateSale(token, sale) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (!sale || !Array.isArray(sale.items) || !sale.items.length) {
    return { ok: false, error: 'items kosong.' };
  }
  // Sesi kasir: pakai sesi terbuka yang ada, atau buat sesi darurat.
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sess = readSheet_(ss, 'tk_pos_sessions').filter(function (s) { return s.status === 'open'; })[0];
  if (!sess) {
    const opened = gasOpenPosSession(token, sessionUserName_(auth.session), 0);
    if (!opened.ok) return opened;
    sess = opened.session;
  }
  return gasPosCheckout(token, { items: sale.items, method: sale.method || 'cash',
    sessionId: sess.id, cashier: sessionUserName_(auth.session) });
}

function gasApiGetReports(token, period) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const today = todayStr_();
  let start = today;
  if (period === 'week') {
    const d = new Date(today + 'T00:00:00+07:00');
    const dayIdx = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - dayIdx);
    start = Utilities.formatDate(d, TZ_, 'yyyy-MM-dd');
  }
  return gasSalesSummary(token, start, today);
}
