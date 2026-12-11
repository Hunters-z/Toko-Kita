// ApiKeuangan.gs — pengeluaran, buku kas, klaim, rekonsiliasi bank. Dipecah dari Code.gs 2026-11-30, tanpa perubahan logika.

// Catat pengeluaran: jurnal DULU, baru simpan baris expense (dengan journalId).
function gasRecordExpense(token, exp) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (!exp || !exp.desc) return { ok: false, error: 'Keterangan wajib diisi.' };
  if (round_(exp.amount) <= 0) return { ok: false, error: 'Jumlah harus > 0.' };
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const expenseAccount = exp.expenseAccount || EXPENSE_ACCOUNT_BY_CATEGORY[exp.cat || exp.category] || '5200';
      const source = (exp.source === '1110') ? '1110' : '1100';
      const jr = postJournal_({ memo: 'Pengeluaran: ' + exp.desc + ' (' + (exp.cat || exp.category || 'Lain-lain') + ')',
        ref: '', source: 'pengeluaran', date: (exp.at || '').slice(0, 10) || todayStr_(),
        lines: [journalLine_(expenseAccount, round_(exp.amount), 0), journalLine_(source, 0, round_(exp.amount))] });
      if (!jr.ok) return jr;
      const row = { id: 'x' + Date.now(), date: (exp.at || '').slice(0, 10) || todayStr_(),
        category: exp.cat || exp.category || 'Lain-lain', note: exp.desc, amount: round_(exp.amount),
        desc: exp.desc, cat: exp.cat || exp.category || 'Lain-lain', at: exp.at || nowIso_(),
        source: source, journalId: jr.id, expenseAccount: expenseAccount };
      appendRow_(ss, 'pengeluaran', row);
      return { ok: true, expense: row, journalId: jr.id };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}

// Sinkronisasi pengeluaran lama tanpa jurnal (idempotent via journalId;
// pakai source tersimpan bila ada, fallback Kas 1100).
function gasSyncLegacyExpenses(token) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  return withLock_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let made = 0, failed = 0;
    for (const ex of readSheet_(ss, 'pengeluaran')) {
      if (ex.journalId) continue;
      const expenseAccount = ex.expenseAccount || EXPENSE_ACCOUNT_BY_CATEGORY[ex.cat || ex.category] || '5200';
      const source = (ex.source === '1110') ? '1110' : '1100';
      const jr = postJournal_({ memo: 'Pengeluaran: ' + (ex.desc || ex.note || '') + ' (' + (ex.cat || ex.category || 'Lain-lain') + ')',
        ref: '', source: 'pengeluaran', date: String(ex.date || ex.at || '').slice(0, 10) || todayStr_(),
        lines: [journalLine_(expenseAccount, num_(ex.amount), 0), journalLine_(source, 0, num_(ex.amount))] });
      if (!jr.ok) { failed++; continue; }
      ex.journalId = jr.id; ex.expenseAccount = expenseAccount;
      upsertRow_(ss, 'pengeluaran', ex);
      made++;
    }
    return { ok: true, made: made, failed: failed };
  });
}

// Buku kas cepat (G3 §1): pemasukan/pengeluaran via jurnal 2 baris.
function gasRecordCashBook(token, entry) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (!entry || !entry.category) return { ok: false, error: 'Kategori wajib diisi.' };
  if (round_(entry.amount) <= 0) return { ok: false, error: 'Jumlah harus > 0.' };
  const cashAcc = (entry.cashAccount === '1110') ? '1110' : '1100';
  if (entry.counterAccount === cashAcc) return { ok: false, error: 'Akun lawan tidak boleh akun kas yang sama.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const acc = findAccount_(ss, entry.counterAccount);
  if (!acc) return { ok: false, error: 'Akun lawan tidak dikenal.' };
  const memo = entry.category + (entry.note ? ' — ' + entry.note : '');
  let lines;
  if (entry.type === 'masuk') {
    if (['pendapatan', 'kewajiban', 'aset'].indexOf(acc.type) === -1) {
      return { ok: false, error: 'Pemasukan: akun lawan harus pendapatan/kewajiban/aset.' };
    }
    lines = [journalLine_(cashAcc, entry.amount, 0), journalLine_(entry.counterAccount, 0, entry.amount)];
  } else if (entry.type === 'keluar') {
    if (['beban', 'aset', 'kewajiban'].indexOf(acc.type) === -1) {
      return { ok: false, error: 'Pengeluaran: akun lawan harus beban/aset/kewajiban.' };
    }
    lines = [journalLine_(entry.counterAccount, entry.amount, 0), journalLine_(cashAcc, 0, entry.amount)];
  } else return { ok: false, error: 'Jenis harus masuk/keluar.' };
  return withLock_(function () {
    return postJournal_({ memo: memo, ref: '', source: 'buku-kas', lines: lines });
  });
}

// Bayar klaim (G3 §7): SATU jalur jurnal + isi journalId & expenseAccount
// pada baris expense (perbaikan celah duplikasi beban).
function gasPayClaim(token, claimId) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const claim = findRow_(ss, 'tk_expense_claims', claimId);
      if (!claim) return { ok: false, error: 'Klaim tidak ditemukan.' };
      if (claim.status !== 'Disetujui') return { ok: false, error: 'Hanya klaim Disetujui yang bisa dibayar.' };
      const emp = findRow_(ss, 'pegawai', claim.employeeId) || {};
      const jr = postJournal_({ memo: 'Bayar klaim ' + (emp.name || claim.employeeId) + ': ' + claim.desc,
        ref: claim.id, source: 'klaim-pengeluaran',
        lines: [journalLine_('5200', num_(claim.amount), 0), journalLine_('1100', 0, num_(claim.amount))] });
      if (!jr.ok) return jr;
      appendRow_(ss, 'pengeluaran', { id: 'x' + Date.now(), date: todayStr_(),
        category: 'Lain-lain', note: 'Klaim ' + (emp.name || '') + ': ' + claim.desc,
        amount: round_(claim.amount), desc: 'Klaim ' + (emp.name || '') + ': ' + claim.desc,
        cat: 'Lain-lain', at: nowIso_(), source: '1100',
        journalId: jr.id, expenseAccount: '5200' });
      claim.status = 'Dibayar'; claim.paidAt = nowIso_();
      upsertRow_(ss, 'tk_expense_claims', claim);
      return { ok: true, claim: claim, journalId: jr.id };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}

function gasDecideClaim(token, claimId, approve) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const claim = findRow_(ss, 'tk_expense_claims', claimId);
  if (!claim) return { ok: false, error: 'Klaim tidak ditemukan.' };
  if (claim.status !== 'Diajukan') return { ok: false, error: 'Klaim sudah diputuskan.' };
  claim.status = approve ? 'Disetujui' : 'Ditolak';
  claim.decidedAt = nowIso_();
  upsertRow_(ss, 'tk_expense_claims', claim);
  return { ok: true, claim: claim };
}

function gasSubmitClaim(token, claim) {
  const auth = requireAuth_(token, ['pegawai']);
  if (!auth.ok) return auth;
  if (!claim || !claim.desc) return { ok: false, error: 'Keterangan wajib diisi.' };
  if (round_(claim.amount) <= 0) return { ok: false, error: 'Nominal harus > 0.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const row = { id: uid_('clm_'), employeeId: auth.session.employeeId,
    date: claim.date || todayStr_(), desc: claim.desc, amount: round_(claim.amount),
    note: claim.note || '', status: 'Diajukan', createdAt: nowIso_(), decidedAt: '', paidAt: '' };
  appendRow_(ss, 'tk_expense_claims', row);
  return { ok: true, claim: row };
}

// Rekonsiliasi bank: impor mutasi (baris sudah diparse klien dari CSV),
// tandai cocok, jurnal penyesuaian, batalkan cocok.
function gasBankImport(token, rows) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  if (!Array.isArray(rows) || rows.length < 1) return { ok: false, error: 'Tidak ada baris mutasi.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const existing = readSheet_(ss, 'tk_bank_statements');
  const seen = {};
  for (const r of existing) seen[[r.date, r.desc, r.debit, r.credit].join('|')] = true;
  let added = 0, skipped = 0;
  for (const r of rows) {
    if (!r.date || (num_(r.debit) === 0 && num_(r.credit) === 0)) { skipped++; continue; }
    const key = [r.date, r.desc || '', num_(r.debit), num_(r.credit)].join('|');
    if (seen[key]) { skipped++; continue; } // dedup impor ulang file yang sama
    seen[key] = true;
    appendRow_(ss, 'tk_bank_statements', { id: 'STMT-' + new Date().getTime().toString(36) + '-' + added,
      date: String(r.date).slice(0, 10), desc: r.desc || '', debit: num_(r.debit),
      credit: num_(r.credit), importedAt: nowIso_() });
    added++;
  }
  if (added === 0) return { ok: false, error: 'Tidak ada baris valid / semua duplikat.', added: 0, skipped: skipped };
  return { ok: true, added: added, skipped: skipped };
}

function gasBankMatch(token, statementId, journalId) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const stmt = findRow_(ss, 'tk_bank_statements', statementId);
  if (!stmt) return { ok: false, error: 'Mutasi tidak ditemukan.' };
  const journal = findRow_(ss, 'tk_journal', journalId);
  if (!journal) return { ok: false, error: 'Jurnal tidak ditemukan.' };
  const already = readSheet_(ss, 'tk_bank_recon').some(function (r) { return String(r.journalId) === String(journalId); });
  if (already) return { ok: false, error: 'Baris jurnal ini sudah dicocokkan.' };
  const jLines = journal.lines || [];
  const jNet = jLines.filter(function (l) { return String(l.account) === '1110'; })
    .reduce(function (s, l) { return s + num_(l.debit) - num_(l.credit); }, 0);
  const sNet = num_(stmt.debit) - num_(stmt.credit);
  const rec = { id: 'REC-' + new Date().getTime().toString(36), statementId: statementId,
    journalId: journalId, matchedAt: nowIso_(), amountMatch: jNet === sNet, adjustment: false };
  appendRow_(ss, 'tk_bank_recon', rec);
  return { ok: true, recon: rec, amountMatch: rec.amountMatch };
}

function gasBankAdjustment(token, statementId, kind, counterAccount) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const stmt = findRow_(ss, 'tk_bank_statements', statementId);
      if (!stmt) return { ok: false, error: 'Mutasi tidak ditemukan.' };
      const nominal = num_(stmt.debit) > 0 ? num_(stmt.debit) : num_(stmt.credit);
      if (nominal <= 0) return { ok: false, error: 'Nominal mutasi 0.' };
      let jr;
      if (kind === 'biaya') {
        jr = postJournal_({ memo: 'Penyesuaian rekonsiliasi bank: ' + (stmt.desc || ''),
          ref: stmt.id, source: 'penyesuaian',
          lines: [journalLine_(counterAccount || '5200', nominal, 0), journalLine_('1110', 0, nominal)] });
      } else if (kind === 'masuk') {
        jr = postJournal_({ memo: 'Penyesuaian rekonsiliasi bank: ' + (stmt.desc || ''),
          ref: stmt.id, source: 'penyesuaian',
          lines: [journalLine_('1110', nominal, 0), journalLine_(counterAccount || '5200', 0, nominal)] });
      } else return { ok: false, error: 'Jenis penyesuaian harus biaya/masuk.' };
      if (!jr.ok) return jr;
      const rec = { id: 'REC-' + new Date().getTime().toString(36), statementId: statementId,
        journalId: jr.id, matchedAt: nowIso_(), amountMatch: true, adjustment: true };
      appendRow_(ss, 'tk_bank_recon', rec);
      return { ok: true, recon: rec, journalId: jr.id };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}
