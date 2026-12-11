// ApiAkuntansi.gs — CoA, jurnal, neraca, laba-rugi, arus kas. Dipecah dari Code.gs 2026-11-30, tanpa perubahan logika.

function nextJournalId_() {
  return 'JU-' + yyyymm_() + '-' + pad_(nextNumber_('JU-' + yyyymm_()), 4);
}


/* ------------------------------------------------------------------ */
/* Jurnal — SATU jalur bervalidasi (postJournal_). Tidak ada jalur lain */
/* yang boleh menulis tk_journal. Append-only.                         */
/* ------------------------------------------------------------------ */
function ensureCoA_(ss) {
  ensureSheets_(ss);
  return readSheet_(ss, 'tk_coa');
}

function getCoA_(ss) { return ensureCoA_(ss); }

function findAccount_(ss, code) {
  const coa = getCoA_(ss);
  for (const a of coa) if (String(a.code) === String(code)) return a;
  return null;
}


// entry: { id?, date?, memo, ref?, source, lines:[{account, debit, credit}] }
// Validasi (G3 §0.4): min 2 baris; akun ada & aktif; nominal >= 0; satu baris
// hanya debit ATAU kredit (tidak keduanya, tidak keduanya 0);
// total debit = total kredit > 0. accountName diisi otomatis dari CoA.
function postJournal_(entry) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheets_(ss);
  if (!entry || !Array.isArray(entry.lines) || entry.lines.length < 2) {
    return { ok: false, error: 'Jurnal butuh minimal 2 baris.' };
  }
  let totD = 0, totC = 0;
  const lines = [];
  for (const raw of entry.lines) {
    const acc = findAccount_(ss, raw.account);
    if (!acc) return { ok: false, error: 'Akun tidak dikenal: ' + raw.account };
    if (acc.active === false || String(acc.active).toLowerCase() === 'false') {
      return { ok: false, error: 'Akun nonaktif: ' + raw.account };
    }
    const d = round_(raw.debit), c = round_(raw.credit);
    if (d < 0 || c < 0) return { ok: false, error: 'Nominal jurnal tidak boleh negatif.' };
    if (d > 0 && c > 0) return { ok: false, error: 'Satu baris jurnal hanya boleh debit ATAU kredit.' };
    if (d === 0 && c === 0) return { ok: false, error: 'Baris jurnal tidak boleh debit dan kredit 0.' };
    totD += d; totC += c;
    lines.push({ account: String(raw.account), accountName: acc.name, debit: d, credit: c });
  }
  if (totD !== totC) return { ok: false, error: 'Jurnal tidak seimbang: debit Rp' + totD + ' != kredit Rp' + totC + '.' };
  if (totD <= 0) return { ok: false, error: 'Total jurnal harus > Rp 0.' };
  const id = entry.id || nextJournalId_();
  if (findRow_(ss, 'tk_journal', id)) return { ok: false, error: 'Nomor jurnal sudah ada: ' + id };
  appendRow_(ss, 'tk_journal', {
    id: id, date: entry.date || todayStr_(), memo: entry.memo || '',
    ref: entry.ref || '', source: entry.source || 'manual',
    lines: lines, createdAt: nowIso_()
  });
  return { ok: true, id: id };
}

function journalLine_(account, debit, credit) {
  return { account: String(account), debit: round_(debit || 0), credit: round_(credit || 0) };
}

// Jurnal manual dari halaman Akuntansi (source='manual').
function gasPostManualJournal(token, entry) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  return withLock_(function () {
    const r = postJournal_({
      date: entry.date, memo: entry.memo, ref: entry.ref || '',
      source: 'manual', lines: entry.lines
    });
    if (r.ok) {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      logAudit_(ss, 'Admin', 'admin', 'jurnal-manual', 'tk_journal', r.id, entry.memo || '');
    }
    return r;
  });
}

// CoA: tambah akun baru (admin). Kode 4 digit unik, jenis dari 5 jenis.
function gasCoaAdd(token, account) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  if (!/^\d{4}$/.test(String(account.code || ''))) return { ok: false, error: 'Kode akun harus 4 digit angka.' };
  if (!account.name) return { ok: false, error: 'Nama akun wajib diisi.' };
  if (COA_TYPES.indexOf(account.type) === -1) return { ok: false, error: 'Jenis akun tidak dikenal.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (findAccount_(ss, account.code)) return { ok: false, error: 'Kode akun sudah ada.' };
  upsertRow_(ss, 'tk_coa', { code: String(account.code), name: account.name, type: account.type, active: true });
  return { ok: true };
}

function gasCoaSetActive(token, code, active) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const acc = findAccount_(ss, code);
  if (!acc) return { ok: false, error: 'Akun tidak ditemukan.' };
  // Putaran 2 — sama seperti React: akun yang sudah terpakai di jurnal BOLEH
  // dinonaktifkan (jurnal lama tetap bisa ditelusur; jurnal BARU tetap menolak
  // akun nonaktif di postJournal_). Yang tetap dilarang: MENGHAPUS akun terpakai.
  acc.active = !!active;
  upsertRow_(ss, 'tk_coa', acc);
  return { ok: true };
}


/* --- Agregasi keuangan dari jurnal (dihitung server-side, G3) --- */
function journalLinesInRange_(ss, start, end) {
  const rows = readSheet_(ss, 'tk_journal');
  const out = [];
  for (const j of rows) {
    const d = String(j.date || '').slice(0, 10);
    if (start && d < start) continue;
    if (end && d > end) continue;
    for (const l of (j.lines || [])) out.push({ journal: j, line: l, date: d });
  }
  return out;
}

// Saldo akun: debit - kredit (akun aset/beban) atau kredit - debit (kewajiban/modal/pendapatan).
function accountBalance_(ss, code, end) {
  const acc = findAccount_(ss, code);
  let d = 0, c = 0;
  for (const x of journalLinesInRange_(ss, null, end)) {
    if (String(x.line.account) === String(code)) { d += num_(x.line.debit); c += num_(x.line.credit); }
  }
  if (!acc) return d - c;
  if (acc.type === 'aset' || acc.type === 'beban') return d - c;
  return c - d;
}

function gasTrialBalance(token) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const coa = getCoA_(ss);
  const rows = [];
  let totalDebit = 0, totalCredit = 0;
  for (const a of coa) {
    let d = 0, c = 0;
    for (const x of journalLinesInRange_(ss, null, null)) {
      if (String(x.line.account) === String(a.code)) { d += num_(x.line.debit); c += num_(x.line.credit); }
    }
    if (d === 0 && c === 0) continue;
    const bal = (a.type === 'aset' || a.type === 'beban') ? d - c : c - d;
    const debit = bal > 0 && (a.type === 'aset' || a.type === 'beban') ? bal : (bal < 0 && !(a.type === 'aset' || a.type === 'beban') ? -bal : 0);
    const credit = bal > 0 && !(a.type === 'aset' || a.type === 'beban') ? bal : (bal < 0 && (a.type === 'aset' || a.type === 'beban') ? -bal : 0);
    totalDebit += debit; totalCredit += credit;
    rows.push({ code: a.code, name: a.name, type: a.type, debit: debit, credit: credit });
  }
  return { ok: true, rows: rows, totalDebit: totalDebit, totalCredit: totalCredit, balanced: totalDebit === totalCredit };
}

function gasLedger(token, code, start, end) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const acc = findAccount_(ss, code);
  if (!acc) return { ok: false, error: 'Akun tidak ditemukan.' };
  const normalDebit = (acc.type === 'aset' || acc.type === 'beban');
  let opening = 0;
  for (const x of journalLinesInRange_(ss, null, start ? addDaysStr_(start, -1) : null)) {
    if (String(x.line.account) === String(code)) {
      opening += normalDebit ? (num_(x.line.debit) - num_(x.line.credit)) : (num_(x.line.credit) - num_(x.line.debit));
    }
  }
  const rows = [];
  let balance = opening;
  for (const x of journalLinesInRange_(ss, start, end)) {
    if (String(x.line.account) !== String(code)) continue;
    const d = num_(x.line.debit), c = num_(x.line.credit);
    balance += normalDebit ? (d - c) : (c - d);
    rows.push({ journalId: x.journal.id, date: x.date, memo: x.journal.memo, ref: x.journal.ref,
      source: x.journal.source, debit: d, credit: c, balance: balance });
  }
  rows.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
  return { ok: true, account: acc, opening: opening, rows: rows, closing: balance };
}

function gasProfitLoss(token, start, end) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const coa = getCoA_(ss);
  const sumBy = {};
  for (const x of journalLinesInRange_(ss, start, end)) {
    const k = String(x.line.account);
    sumBy[k] = (sumBy[k] || 0) + (num_(x.line.credit) - num_(x.line.debit));
  }
  const revenue = [], expense = [];
  let revTotal = 0, expTotal = 0;
  for (const a of coa) {
    const v = sumBy[String(a.code)] || 0;
    if (a.type === 'pendapatan' && v !== 0) { revenue.push({ code: a.code, name: a.name, amount: v }); revTotal += v; }
    if (a.type === 'beban' && v !== 0) { const e = -v; expense.push({ code: a.code, name: a.name, amount: e }); expTotal += e; }
  }
  return { ok: true, revenue: revenue, expense: expense,
    revenueTotal: revTotal, expenseTotal: expTotal, netProfit: revTotal - expTotal };
}

function gasBalanceSheet(token, end) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const coa = getCoA_(ss);
  const assets = [], liabilities = [], equity = [];
  let totA = 0, totL = 0, totE = 0;
  for (const a of coa) {
    const b = accountBalance_(ss, a.code, end);
    if (b === 0) continue;
    if (a.type === 'aset') { assets.push({ code: a.code, name: a.name, amount: b }); totA += b; }
    else if (a.type === 'kewajiban') { liabilities.push({ code: a.code, name: a.name, amount: b }); totL += b; }
    else if (a.type === 'modal') { equity.push({ code: a.code, name: a.name, amount: b }); totE += b; }
  }
  // Laba berjalan kumulatif = pendapatan - beban s.d. tanggal neraca.
  let rev = 0, exp = 0;
  for (const x of journalLinesInRange_(ss, null, end)) {
    const acc = findAccount_(ss, x.line.account);
    if (!acc) continue;
    if (acc.type === 'pendapatan') rev += num_(x.line.credit) - num_(x.line.debit);
    if (acc.type === 'beban') exp += num_(x.line.debit) - num_(x.line.credit);
  }
  const retainedProfit = rev - exp;
  const totalLiabEquity = totL + totE + retainedProfit;
  return { ok: true, assets: assets, liabilities: liabilities, equity: equity,
    retainedProfit: retainedProfit, totalAssets: totA, totalLiabEquity: totalLiabEquity,
    balanced: totA === totalLiabEquity, difference: totA - totalLiabEquity };
}

function gasCashSummary(token, start, end) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let masuk = 0, keluar = 0;
  for (const x of journalLinesInRange_(ss, start, end)) {
    const code = String(x.line.account);
    if (code === '1100' || code === '1110') {
      masuk += num_(x.line.debit); keluar += num_(x.line.credit);
    }
  }
  return { ok: true,
    kas: accountBalance_(ss, '1100'), bank: accountBalance_(ss, '1110'),
    totalKasBank: accountBalance_(ss, '1100') + accountBalance_(ss, '1110'),
    piutang: accountBalance_(ss, '1200'), hutang: accountBalance_(ss, '2100'),
    masuk: masuk, keluar: keluar, bersih: masuk - keluar };
}


// Arus Kas — dihitung SERVER dari tk_journal (putaran 2; sebelumnya dihitung
// di browser di LaporanKeuangan.html). Sama persis dengan spek G3 §3:
// opening = saldo 1100+1110 sehari sebelum start (0 bila start kosong);
// tiap baris kas (1100/1110) diklasifikasikan dari akun LAWAN PERTAMA
// (baris non-kas pertama di jurnal yang sama):
//   operasi: lawan 1200/2100/2200/2210/1400, atau jenis pendapatan/beban;
//   pendanaan: lawan 3xxx, atau 2xxx lain; investasi: sisanya (aset non-kas).
function gasCashFlow(token, start, end) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const coa = getCoA_(ss);
  const typeByCode = {}, nameByCode = {};
  for (const a of coa) { typeByCode[String(a.code)] = a.type; nameByCode[String(a.code)] = a.name; }
  const isCash = function (c) { return c === '1100' || c === '1110'; };
  const classifyCounter = function (code, type) {
    if (code === '1200' || code === '2100' || code === '2200' || code === '2210' || code === '1400') return 'operasi';
    if (type === 'pendapatan' || type === 'beban') return 'operasi';
    if (code && code.charAt(0) === '3') return 'pendanaan';
    if (code && code.charAt(0) === '2') return 'pendanaan';
    return 'investasi';
  };
  let opening = 0;
  if (start) {
    for (const x of journalLinesInRange_(ss, null, addDaysStr_(start, -1))) {
      if (isCash(String(x.line.account))) opening += num_(x.line.debit) - num_(x.line.credit);
    }
  }
  const groups = { operasi: { masuk: 0, keluar: 0, rows: [] },
    investasi: { masuk: 0, keluar: 0, rows: [] },
    pendanaan: { masuk: 0, keluar: 0, rows: [] } };
  for (const j of readSheet_(ss, 'tk_journal')) {
    const d = String(j.date || '').slice(0, 10);
    if (start && d < start) continue;
    if (end && d > end) continue;
    const lines = j.lines || [];
    const counters = lines.filter(function (l) { return !isCash(String(l.account)); });
    const first = counters[0] || null;
    for (const l of lines) {
      if (!isCash(String(l.account))) continue;
      const masuk = num_(l.debit), keluar = num_(l.credit);
      if (!masuk && !keluar) continue;
      const g = first ? classifyCounter(String(first.account), typeByCode[String(first.account)]) : 'operasi';
      const lawan = first ? (first.accountName || nameByCode[String(first.account)] || String(first.account)) : '—';
      groups[g].masuk += masuk; groups[g].keluar += keluar;
      groups[g].rows.push({ journalId: j.id, date: j.date, memo: j.memo, ref: j.ref || '',
        source: j.source || '', account: String(l.account),
        accountName: l.accountName || nameByCode[String(l.account)] || String(l.account),
        masuk: masuk, keluar: keluar, lawan: lawan });
    }
  }
  let netChange = 0;
  ['operasi', 'investasi', 'pendanaan'].forEach(function (k) { netChange += groups[k].masuk - groups[k].keluar; });
  return { ok: true, start: start || '', end: end || '', opening: opening,
    groups: groups, netChange: netChange, closing: opening + netChange };
}
