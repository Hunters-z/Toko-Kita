// ApiAudit.gs — audit log + penomoran dokumen/counter. Dipecah dari Code.gs 2026-11-30, tanpa perubahan logika.


// Audit trail server-side (maks 500 entri; gagal diam-diam agar audit tidak
// mematikan aksi utama).
function logAudit_(ss, user, role, action, entity, entityId, detail) {
  try {
    upsertRow_(ss, 'tk_audit_log', {
      id: uid_('aud_'), at: nowIso_(), user: user || 'Sistem', role: role || '',
      action: action, entity: entity || '', entityId: entityId || '', detail: detail || ''
    });
    const rows = readSheet_(ss, 'tk_audit_log');
    if (rows.length > 500) {
      const sh = ss.getSheetByName('tk_audit_log');
      // Hapus entri terlama (baris 2..) agar tersisa 500 terbaru.
      sh.deleteRow(2);
      // (Bila masih >500 karena penghapusan per satu baris, ulangi secukupnya.)
      let left = rows.length - 1;
      while (left > 500) { sh.deleteRow(2); left--; }
    }
  } catch (e) { /* audit tidak boleh mematikan aksi */ }
}

function gasAuditLog(token, filters) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let rows = readSheet_(ss, 'tk_audit_log');
  const f = filters || {};
  if (f.from) rows = rows.filter(function (r) { return String(r.at || '') >= f.from; });
  if (f.to) rows = rows.filter(function (r) { return String(r.at || '') <= f.to + 'T23:59:59'; });
  if (f.user) rows = rows.filter(function (r) { return r.user === f.user; });
  if (f.action) rows = rows.filter(function (r) { return r.action === f.action; });
  if (f.entity) rows = rows.filter(function (r) { return r.entity === f.entity; });
  rows.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
  return { ok: true, rows: rows };
}

function gasClearAuditLog(token) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  replaceSheet_(ss, 'tk_audit_log', []);
  return { ok: true };
}


/* ------------------------------------------------------------------ */
/* Penomoran dokumen — HANYA dari sheet counters + LockService.        */
/* JANGAN dari jumlah baris + 1 (rawan duplikat bila ada hapus/konkuren).*/
/* ------------------------------------------------------------------ */
function nextNumber_(prefix) {
  return withLock_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureSheets_(ss);
    const row = findRow_(ss, 'counters', prefix);
    const next = num_(row ? row.value : 0, 0) + 1;
    upsertRow_(ss, 'counters', { prefix: prefix, value: next, updatedAt: nowIso_() });
    return next;
  });
}

// Nomor dokumen siap pakai (dipakai fungsi aksi + halaman).
// kind: INV, SO, QUO, DO, JU, MO, ONL, SES, RTN, CPN, GC, AR, HLD, CAM, FU, STMT, REC
function gasNextDocNumber(kind, token) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  switch (kind) {
    case 'INV': return { ok: true, number: 'INV-' + pad_(nextNumber_('INV'), 4) };
    case 'SO':  return { ok: true, number: 'SO-' + pad_(nextNumber_('SO'), 4) };
    case 'QUO': return { ok: true, number: 'QUO-' + pad_(nextNumber_('QUO'), 4) };
    case 'DO':  return { ok: true, number: 'DO-' + pad_(nextNumber_('DO'), 4) };
    case 'JU':  return { ok: true, number: nextJournalId_() };
    case 'MO':  return { ok: true, number: 'MO-' + pad_(nextNumber_('MO'), 3) };
    case 'ONL': return { ok: true, number: 'ONL-' + yyyymmdd_() + '-' + pad_(nextNumber_('ONL-' + yyyymmdd_()), 3) };
    case 'SES': return { ok: true, number: 'SES-' + pad_(nextNumber_('SES'), 4) };
    case 'RTN': return { ok: true, number: 'RTN-' + pad_(nextNumber_('RTN'), 4) };
    case 'CPN': return { ok: true, number: 'CPN-' + pad_(nextNumber_('CPN'), 4) };
    case 'GC':  return { ok: true, number: 'GC-' + pad_(nextNumber_('GC'), 4) };
    case 'AR':  return { ok: true, number: 'AR-' + pad_(nextNumber_('AR'), 4) };
    case 'HLD': return { ok: true, number: 'HLD-' + pad_(nextNumber_('HLD'), 4) };
    case 'CAM': return { ok: true, number: 'CAM-' + pad_(nextNumber_('CAM'), 4) };
    case 'FU':  return { ok: true, number: 'FU-' + new Date().getTime().toString(36) };
    case 'STMT': return { ok: true, number: 'STMT-' + new Date().getTime().toString(36) };
    case 'REC': return { ok: true, number: 'REC-' + new Date().getTime().toString(36) };
    default: return { ok: false, error: 'Jenis nomor tidak dikenal: ' + kind };
  }
}
