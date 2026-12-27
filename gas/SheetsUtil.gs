// SheetsUtil.gs — ensureSheets/ensureSeedData, baca-tulis sheet, JSON kolom. Dipecah dari Code.gs 2026-11-30, tanpa perubahan logika.


/* ------------------------------------------------------------------ */
/* Akses Sheet                                                         */
/* ------------------------------------------------------------------ */
// Jalur cepat ensureSheets_: pemeriksaan penuh menyentuh 55 sheet
// (getSheetByName + getLastRow + baca header per sheet, ~175 panggilan
// SpreadsheetApp) dan dulu dijalankan di awal SETIAP fungsi gas — itu
// penyebab utama halaman terasa sangat lama. Sekarang hasil pemeriksaan
// ditandai di CacheService dengan kunci hash skema: selama skema SHEETS
// tidak berubah, panggilan berikutnya langsung lewat. Skema berubah ->
// kunci berubah -> pemeriksaan penuh jalan lagi sekali. TTL 6 jam
// (maksimum CacheService) supaya sheet yang terhapus manual tetap
// dibuat ulang paling lambat sesudah cache kedaluwarsa.
var ENSURED_THIS_RUN_ = false;

function sheetsSchemaKey_() {
  var s = JSON.stringify(SHEETS);
  var h = 5381;
  for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return 'tk_sheets_ready_' + (h >>> 0).toString(36);
}

function ensureSheets_(ss) {
  if (ENSURED_THIS_RUN_) return;
  var cache = null, key = null;
  try {
    cache = CacheService.getScriptCache();
    key = sheetsSchemaKey_();
    if (cache.get(key)) { ENSURED_THIS_RUN_ = true; return; }
  } catch (e) { cache = null; }
  for (const name of Object.keys(SHEETS)) {
    const cols = SHEETS[name];
    let sh = ss.getSheetByName(name);
    if (!sh) {
      sh = ss.insertSheet(name);
      sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
      continue;
    }
    // Sheet lama dari deployment sebelumnya: tambah kolom baru di AKHIR
    // header bila belum ada (jangan sisip di tengah — kontrak sinkron).
    const lastRow = sh.getLastRow();
    if (lastRow < 1) {
      sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
      continue;
    }
    const head = sh.getRange(1, 1, 1, Math.max(cols.length, 1)).getValues()[0]
      .map(function (v) { return String(v); });
    const missing = cols.filter(function (c) { return head.indexOf(c) === -1; });
    if (missing.length) {
      const startCol = head.filter(function (v) { return v !== ''; }).length + 1;
      sh.getRange(1, startCol, 1, missing.length).setValues([missing]).setFontWeight('bold');
    }
  }
  ensureSeedData_(ss);
  ENSURED_THIS_RUN_ = true;
  if (cache) { try { cache.put(key, '1', 21600); } catch (e) { /* abaikan */ } }
}


// Seed idempotent (hanya bila sheet masih kosong): CoA, pricelist, gudang
// utama, tarif gaji default, kurs, dan pengaturan toko dasar.
function ensureSeedData_(ss) {
  const sh = function (n) { return ss.getSheetByName(n); };
  if (sh('tk_coa').getLastRow() < 2) {
    const rows = COA_DEFAULT.map(function (r) { return [r[0], r[1], r[2], true]; });
    sh('tk_coa').getRange(2, 1, rows.length, 4).setValues(rows);
  } else {
    // Akun bawaan baru (mis. 5220 Beban Barang Rusak) masuk ke CoA lama.
    const have = readSheet_(ss, 'tk_coa').map(function (a) { return String(a.code); });
    COA_DEFAULT.forEach(function (r) {
      if (have.indexOf(String(r[0])) === -1) appendRow_(ss, 'tk_coa', { code: r[0], name: r[1], type: r[2], active: true });
    });
  }
  if (sh('tk_pricelists').getLastRow() < 2) {
    sh('tk_pricelists').getRange(2, 1, 3, 3).setValues([
      ['pl-retail', 'Harga Normal', 0],
      ['pl-member', 'Member', -5],
      ['pl-grosir', 'Grosir', -10]
    ]);
  }
  if (sh('tk_warehouses').getLastRow() < 2) {
    sh('tk_warehouses').getRange(2, 1, 1, 5).setValues(
      [['wh-utama', 'Gudang Utama', 'GUD-UTAMA', '', true]]);
  }
  if (sh('tk_salaries').getLastRow() < 2) {
    sh('tk_salaries').getRange(2, 1, 3, 3).setValues([
      ['rate-kasir', 'Kasir', 120000],
      ['rate-gudang', 'Gudang', 110000],
      ['rate-manager', 'Manager', 220000]
    ]);
  }
  if (sh('settings').getLastRow() < 2) {
    sh('settings').getRange(2, 1, 5, 2).setValues([
      ['shopName', 'Toko Kita'], ['ppnOn', 'true'], ['shiftStart', '08:00'],
      ['officeRadius', '100'], ['ppnRate', '0.11']
    ]);
  }
}


function getSetting_(ss, key, dflt) {
  const rows = readSheet_(ss, 'settings');
  for (const r of rows) if (String(r.key) === key) return r.value;
  return dflt;
}

function setSetting_(ss, key, value) {
  upsertRow_(ss, 'settings', { key: key, value: String(value) });
}


// Baca sheet jadi array objek. Kolom JSON diparse; Date -> ISO string;
// baris dengan kolom pertama kosong dibuang (perilaku lama dipertahankan).
function readSheet_(ss, name) {
  const sh = ss.getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return [];
  const vals = sh.getDataRange().getValues();
  const head = vals[0].map(function (h) { return String(h); });
  const jsonCols = JSON_COLUMNS[name] || [];
  return vals.slice(1).filter(function (r) { return r[0] !== '' && r[0] != null; }).map(function (r) {
    const o = {};
    head.forEach(function (h, i) {
      let v = r[i];
      if (v instanceof Date) v = v.toISOString();
      else if (jsonCols.indexOf(h) !== -1 && typeof v === 'string' && v !== '') {
        try { v = JSON.parse(v); } catch (e) { /* biarkan string apa adanya */ }
      }
      o[h] = v;
    });
    return o;
  });
}


function rowToValues_(name, row) {
  const cols = SHEETS[name];
  return cols.map(function (c) {
    const v = row[c];
    if (v === undefined || v === null) return '';
    return (typeof v === 'object') ? JSON.stringify(v) : v;
  });
}


function appendRow_(ss, name, row) {
  const sh = ss.getSheetByName(name);
  sh.appendRow(rowToValues_(name, row));
  return row;
}


// Upsert berdasar kolom pertama sheet (id / key / code / dst).
// Bila kunci kosong, dibuatkan uid_('').
function upsertRow_(ss, name, row) {
  const cols = SHEETS[name];
  const keyCol = cols[0];
  const sh = ss.getSheetByName(name);
  if (row[keyCol] === undefined || row[keyCol] === null || row[keyCol] === '') {
    row[keyCol] = uid_('');
  }
  const key = String(row[keyCol]);
  const lastRow = sh.getLastRow();
  if (lastRow >= 2) {
    const keys = sh.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < keys.length; i++) {
      if (String(keys[i][0]) === key) {
        sh.getRange(2 + i, 1, 1, cols.length).setValues([rowToValues_(name, row)]);
        return row;
      }
    }
  }
  sh.appendRow(rowToValues_(name, row));
  return row;
}


function findRow_(ss, name, keyValue) {
  const rows = readSheet_(ss, name);
  const keyCol = SHEETS[name][0];
  for (const r of rows) if (String(r[keyCol]) === String(keyValue)) return r;
  return null;
}


function deleteRowById_(ss, name, keyValue) {
  const cols = SHEETS[name];
  const sh = ss.getSheetByName(name);
  const lastRow = sh.getLastRow();
  if (lastRow < 2) return false;
  const keys = sh.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < keys.length; i++) {
    if (String(keys[i][0]) === String(keyValue)) {
      sh.deleteRow(2 + i);
      return true;
    }
  }
  return false;
}


// Ganti SELURUH isi sheet (di bawah header) dengan rows. Dipakai sinkron
// dua arah React (aksi 'replace' di doPost) dan gasReplace().
function replaceSheet_(ss, name, rows) {
  const cols = SHEETS[name];
  const sh = ss.getSheetByName(name);
  const lastRow = sh.getLastRow();
  if (lastRow > 1) sh.getRange(2, 1, lastRow - 1, cols.length).clearContent();
  if (!rows.length) return;
  const values = rows.map(function (row) { return rowToValues_(name, row); });
  const BATCH = 500;
  for (let i = 0; i < values.length; i += BATCH) {
    const chunk = values.slice(i, i + BATCH);
    sh.getRange(2 + i, 1, chunk.length, cols.length).setValues(chunk);
  }
}
