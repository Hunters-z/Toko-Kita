// ApiCrud.gs — API generik gasAll/gasGet/gasSave/gasDelete/gasReplace + filter per peran. Dipecah dari Code.gs 2026-11-30, tanpa perubahan logika.


// Penyaringan baris untuk gasGet/gasAll berdasar sesi pemanggil.
// session SELALU ada (token wajib sejak perbaikan F1 toko-ringan-1);
// tanpa sesi fungsi pemanggil sudah menolak sebelum sampai di sini.
function filterRowsForSession_(table, rows, session) {
  if (table === 'pegawai') {
    if (session && session.role === 'admin') return rows;
    return rows.map(function (r) {
      const c = {};
      for (const k in r) { if (k !== 'pin' && k !== 'credId') c[k] = r[k]; }
      return c;
    });
  }
  if (table === 'tk_expense_claims') {
    if (session && session.role === 'pegawai') {
      return rows.filter(function (r) { return String(r.employeeId) === String(session.employeeId); });
    }
    return rows;
  }
  if (table === 'absen' || table === 'tk_leaves' || table === 'gaji') {
    if (session && session.role === 'pegawai') {
      return rows.filter(function (r) { return String(r.employeeId) === String(session.employeeId); });
    }
    return rows;
  }
  return rows;
}


// Guard tulis generik: token valid + peran boleh menulis tabel ini.
// Mengembalikan { ok:true, session } atau { ok:false, error }.
function genericWriteAuth_(token, table, row) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (auth.session.role === 'pegawai') {
    if (GENERIC_WRITE_TABLES_PEGAWAI_.indexOf(table) === -1) {
      return { ok: false, error: 'Peran pegawai tidak boleh menulis tabel ' + table + '.' };
    }
  }
  return { ok: true, session: auth.session };
}


// Bila update pegawai tidak membawa pin (mis. baris hasil gasGet yang hash-nya
// sudah disaring), pertahankan hash PIN tersimpan — jangan menimpa dengan ''.
function preservePegawaiPin_(ss, row) {
  if (!row || row.pin != null && row.pin !== '') return;
  const existing = row.id ? findRow_(ss, 'pegawai', row.id) : null;
  if (existing && existing.pin) row.pin = existing.pin;
}


// gasAll(token) — dump semua sheet non-sensitif. Bentuk keluaran SAMA seperti
// all() lama (objek { sheet: [baris...] }); hanya sheet-nya bertambah.
// F1 (toko-ringan-1): token WAJIB — requireAuth_ admin/pegawai.
// Tanpa token / token palsu / kedaluwarsa
// -> { ok:false, error }. Jalur anonim lama DIHAPUS.
function gasAll(token) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const session = auth.session;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const out = {};
  for (const key of Object.keys(SHEETS)) {
    if (SENSITIVE_SHEETS.indexOf(key) !== -1) continue;
    out[key] = filterRowsForSession_(key, readSheet_(ss, key), session);
  }
  return out;
}


// all(token) — nama lama yang dipakai halaman HTML GAS yang sudah ada.
function all(token) { return gasAll(token); }


// Satu sheet saja (lebih ringan dari gasAll bila halaman hanya butuh 1-2 sheet).
// F1 (toko-ringan-1): token WAJIB sebagai argumen ke-2; cek auth DULU baru
// cek nama tabel — tanpa token kini error auth, bukan 'Unknown table'.
function gasGet(table, token) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (!table || TABLES_FOR_POST.indexOf(table) === -1) {
    return { ok: false, error: 'Unknown table: ' + table };
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return { ok: true, table: table, rows: filterRowsForSession_(table, readSheet_(ss, table), auth.session) };
}


// Upsert per id (tambah bila id baru, ubah bila id ada). Kembalikan baris tersimpan.
// Putaran 2: WAJIB token sebagai argumen pertama — gasSave(TOKEN, table, row).
// Bentuk lama gasSave(table, row) ditolak dengan pesan migrasi (bukan diam-diam).
// Pengaman: jurnal HANYA lewat postJournal_ (admin saja); PIN pegawai plaintext
// ditolak; tabel sensitif ditolak; hash PIN dipertahankan bila update tak bawa pin.
function gasSave(token, table, row) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  if (row === undefined) {
    return { ok: false, error: 'gasSave kini wajib token: gasSave(TOKEN, table, row). Lihat API-SERVER.md §2.' };
  }
  if (!table || TABLES_FOR_POST.indexOf(table) === -1) {
    return { ok: false, error: 'Unknown table: ' + table };
  }
  if (!row || typeof row !== 'object') return { ok: false, error: 'Row harus objek.' };
  const auth = genericWriteAuth_(token, table, row);
  if (!auth.ok) return auth;
  if (table === 'tk_journal') {
    if (auth.session.role !== 'admin') return { ok: false, error: 'Hanya admin yang boleh menulis jurnal.' };
    const r = postJournal_(row);
    return r.ok ? { ok: true, row: findRow_(SpreadsheetApp.getActiveSpreadsheet(), 'tk_journal', r.id) } : r;
  }
  if (table === 'pegawai' && row.pin != null && row.pin !== '') {
    if (!/^sha256:[0-9a-f]{64}$/.test(String(row.pin))) {
      return { ok: false, error: 'PIN pegawai tidak boleh plaintext. Pakai setPegawaiPin() / changePegawaiPin().' };
    }
  }
  if (table === 'tk_coa' && row.code != null) {
    if (!/^\d{4}$/.test(String(row.code))) return { ok: false, error: 'Kode akun harus 4 digit angka.' };
    if (COA_TYPES.indexOf(row.type) === -1) return { ok: false, error: 'Jenis akun tidak dikenal.' };
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (table === 'pegawai') preservePegawaiPin_(ss, row);
  if (table === 'produk') {
    // Varian: update yang tidak membawa variants mempertahankan varian
    // tersimpan (form lama tidak boleh menghapusnya diam-diam); stok
    // total selalu dihitung ulang dari gabungan varian.
    if (row.variants === undefined && row.id) {
      const existing = findRow_(ss, 'produk', row.id);
      if (existing && existing.variants) row.variants = existing.variants;
    }
    syncProductVariants_(row);
  }
  const saved = upsertRow_(ss, table, row);
  return { ok: true, row: saved };
}


// Hapus 1 baris per id. Jurnal tidak bisa dihapus (append-only); akun CoA
// yang sudah terpakai di jurnal tidak bisa dihapus.
// Putaran 2: WAJIB token — gasDelete(TOKEN, table, id). Bentuk lama ditolak.
function gasDelete(token, table, id) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  if (id === undefined) {
    return { ok: false, error: 'gasDelete kini wajib token: gasDelete(TOKEN, table, id). Lihat API-SERVER.md §2.' };
  }
  if (!table || TABLES_FOR_POST.indexOf(table) === -1) {
    return { ok: false, error: 'Unknown table: ' + table };
  }
  if (table === 'tk_journal') return { ok: false, error: 'Jurnal bersifat append-only, tidak bisa dihapus.' };
  const auth = genericWriteAuth_(token, table, null);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (table === 'tk_coa') {
    const used = readSheet_(ss, 'tk_journal').some(function (j) {
      return (j.lines || []).some(function (l) { return String(l.account) === String(id); });
    });
    if (used) return { ok: false, error: 'Akun sudah dipakai di jurnal — hanya bisa dinonaktifkan.' };
  }
  const done = deleteRowById_(ss, table, id);
  return { ok: done, deleted: done };
}


// Ganti SELURUH isi sheet dengan rows (dipakai sinkron React).
// Putaran 2: WAJIB token admin — gasReplace(TOKEN, table, rows). Bentuk lama
// ditolak. doPost {action:'replace'} ikut wajib token admin sejak N1
// (2026-11-29) — lihat doPost di atas; token dikirim di body.token.
function gasReplace(token, table, rows) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  if (rows === undefined) {
    return { ok: false, error: 'gasReplace kini wajib token admin: gasReplace(TOKEN, table, rows). Lihat API-SERVER.md §2.' };
  }
  if (!table || TABLES_FOR_POST.indexOf(table) === -1) {
    return { ok: false, error: 'Unknown table: ' + table };
  }
  if (!Array.isArray(rows)) return { ok: false, error: 'rows harus array.' };
  if (table === 'tk_journal') return { ok: false, error: 'Jurnal tidak bisa diganti massal.' };
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (table === 'pegawai') {
    for (const r of rows) preservePegawaiPin_(ss, r);
  }
  if (table === 'produk') {
    for (const r of rows) syncProductVariants_(r);
  }
  replaceSheet_(ss, table, rows);
  return { ok: true, table: table, count: rows.length };
}
