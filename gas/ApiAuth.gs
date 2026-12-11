// ApiAuth.gs — PIN/sesi/login/logout/ganti PIN (admin, pegawai, portal). Dipecah dari Code.gs 2026-11-30, tanpa perubahan logika.


/* ------------------------------------------------------------------ */
/* Auth + sesi server-side                                             */
/* Salt + hash PIN admin disimpan di ScriptProperties (BUKAN Sheet).   */
/* PIN pegawai tersimpan sebagai hash di kolom pegawai.pin.            */
/* ------------------------------------------------------------------ */
function getPinSalt_() {
  const props = PropertiesService.getScriptProperties();
  let salt = props.getProperty('PIN_SALT');
  if (!salt) {
    salt = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    props.setProperty('PIN_SALT', salt);
  }
  return salt;
}


function sha256Hex_(text) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return bytes.map(function (b) {
    const v = b < 0 ? b + 256 : b;
    return ('0' + v.toString(16)).slice(-2);
  }).join('');
}


function hashPin_(pin) { return 'sha256:' + sha256Hex_(getPinSalt_() + ':' + String(pin)); }


// Verifikasi PIN terhadap nilai tersimpan. PIN lama plaintext masih diterima
// SEKALI (lalu pemanggil wajib migrasi ke hash — seperti migrateLegacyPins).
function verifyPin_(stored, pin) {
  if (stored == null || stored === '') return false;
  const s = String(stored);
  if (s.indexOf('sha256:') === 0) return s === hashPin_(pin);
  return s === String(pin);
}


// --- Throttle: 5 gagal -> kunci 5 menit (server-side, sheet tk_login_attempts).
function getAttempt_(ss, key) {
  const row = findRow_(ss, 'tk_login_attempts', key);
  return row || { key: key, failCount: 0, lockedUntil: '' };
}

function recordLoginFail_(ss, key) {
  const a = getAttempt_(ss, key);
  const fails = num_(a.failCount, 0) + 1;
  const lockedUntil = fails >= MAX_LOGIN_ATTEMPTS_
    ? new Date(Date.now() + LOCK_MS_).toISOString() : '';
  upsertRow_(ss, 'tk_login_attempts', { key: key, failCount: fails, lockedUntil: lockedUntil });
  return fails;
}

function clearLoginAttempt_(ss, key) { deleteRowById_(ss, 'tk_login_attempts', key); }

function lockError_(ss, key) {
  const a = getAttempt_(ss, key);
  if (a.lockedUntil && new Date(a.lockedUntil).getTime() > Date.now()) {
    return { ok: false, error: 'Terlalu banyak percobaan salah. Coba lagi setelah ' +
      Utilities.formatDate(new Date(a.lockedUntil), TZ_, 'HH:mm') + '.' };
  }
  return null;
}


// --- Sesi: token acak, yang disimpan hanya HASH-nya. 12 jam.
function createSession_(ss, role, employeeId, username) {
  const token = Utilities.getUuid() + '-' + Utilities.getUuid();
  const now = Date.now();
  upsertRow_(ss, 'tk_sessions', {
    tokenHash: sha256Hex_(token), role: role,
    employeeId: employeeId || '', username: username || '',
    loginAt: new Date(now).toISOString(),
    expiresAt: new Date(now + SESSION_MS_).toISOString()
  });
  return token;
}

function validateSession_(token) {
  if (!token) return null;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const row = findRow_(ss, 'tk_sessions', sha256Hex_(String(token)));
  if (!row) return null;
  if (!row.expiresAt || new Date(row.expiresAt).getTime() <= Date.now()) {
    deleteRowById_(ss, 'tk_sessions', sha256Hex_(String(token)));
    return null;
  }
  return { role: row.role, employeeId: row.employeeId, username: row.username,
    loginAt: row.loginAt, expiresAt: row.expiresAt };
}

// Guard untuk fungsi sensitif. Kembalikan { ok:true, session } atau
// { ok:false, error } — halaman menampilkan error, bukan crash.
function requireAuth_(token, roles) {
  const s = validateSession_(token);
  if (!s) return { ok: false, error: 'Sesi tidak valid atau sudah kedaluwarsa. Silakan login ulang.' };
  if (roles && roles.indexOf(s.role) === -1) {
    return { ok: false, error: 'Peran ' + s.role + ' tidak boleh memakai fitur ini.' };
  }
  return { ok: true, session: s };
}

function sessionUserName_(session) {
  if (session.role === 'admin') return 'Admin';
  if (session.role === 'portal') return 'Portal:' + session.employeeId;
  return session.username || session.employeeId || 'Pegawai';
}


// --- Token ganti PIN wajib (putaran 2): 10 menit, sekali pakai, hanya hash
// yang disimpan (sheet tk_pin_change_tokens, sensitif). Token ini BUKAN sesi:
// tidak bisa dipakai untuk fungsi lain selain changePegawaiPin pegawai itu.
function createChangeToken_(ss, employeeId) {
  // Hapus token lama pegawai ini (cari per employeeId, bukan per hash token).
  const rows = readSheet_(ss, 'tk_pin_change_tokens');
  for (const r of rows) {
    if (String(r.employeeId) === String(employeeId)) deleteRowById_(ss, 'tk_pin_change_tokens', r.tokenHash);
  }
  const token = Utilities.getUuid() + '-' + Utilities.getUuid();
  const now = Date.now();
  upsertRow_(ss, 'tk_pin_change_tokens', {
    tokenHash: sha256Hex_(token), employeeId: String(employeeId),
    expiresAt: new Date(now + CHANGE_TOKEN_MS_).toISOString(),
    createdAt: new Date(now).toISOString()
  });
  return token;
}

function validateChangeToken_(ss, token, employeeId) {
  if (!token) return null;
  const row = findRow_(ss, 'tk_pin_change_tokens', sha256Hex_(String(token)));
  if (!row) return null;
  if (String(row.employeeId) !== String(employeeId)) return null;
  if (!row.expiresAt || new Date(row.expiresAt).getTime() <= Date.now()) {
    deleteRowById_(ss, 'tk_pin_change_tokens', row.tokenHash);
    return null;
  }
  return row;
}

function consumeChangeToken_(ss, token) {
  if (!token) return;
  deleteRowById_(ss, 'tk_pin_change_tokens', sha256Hex_(String(token)));
}


// "Siapa saya" — identitas pemilik token sesi (putaran 2). Dipakai halaman
// karyawan/portal sebagai pengganti param URL &emp= / username yang diketik.
function gasMe(token) {
  const s = validateSession_(token);
  if (!s) return { ok: false, error: 'Sesi tidak valid atau sudah kedaluwarsa. Silakan login ulang.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (s.role === 'admin') return { ok: true, role: 'admin', name: 'Admin' };
  if (s.role === 'portal') {
    const cust = findRow_(ss, 'pelanggan', s.employeeId);
    return { ok: true, role: 'portal', customerId: s.employeeId, name: cust ? cust.name : (s.username || '') };
  }
  const emp = findRow_(ss, 'pegawai', s.employeeId);
  return { ok: true, role: 'pegawai', employeeId: s.employeeId, username: s.username || '',
    name: emp ? emp.name : (s.username || ''), employeeRole: emp ? emp.role : '' };
}


// Login admin: hanya PIN. PIN 1234 TIDAK membuat sesi (wajib ganti dulu).
function loginAdmin(pin) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheets_(ss);
  const locked = lockError_(ss, 'admin');
  if (locked) return locked;
  const props = PropertiesService.getScriptProperties();
  const stored = props.getProperty('ADMIN_PIN_HASH');
  if (!stored) {
    if (String(pin) === '1234') {
      return { ok: false, mustChangePin: true,
        error: 'PIN masih default 1234. Ganti PIN dulu sebelum bisa masuk.' };
    }
    recordLoginFail_(ss, 'admin');
    return { ok: false, error: 'PIN salah.' };
  }
  if (!verifyPin_(stored, pin)) {
    recordLoginFail_(ss, 'admin');
    return { ok: false, error: 'PIN salah.' };
  }
  if (String(pin) === '1234') {
    return { ok: false, mustChangePin: true,
      error: 'PIN masih default 1234. Ganti PIN dulu sebelum bisa masuk.' };
  }
  clearLoginAttempt_(ss, 'admin');
  const token = createSession_(ss, 'admin', '', 'admin');
  return { ok: true, token: token, role: 'admin', expiresAt: new Date(Date.now() + SESSION_MS_).toISOString() };
}


// Login pegawai: username + PIN. Pegawai tanpa PIN tidak bisa login sampai
// admin mengatur PIN (setPegawaiPin). PIN plaintext lama dimigrasi ke hash.
function loginPegawai(username, pin) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheets_(ss);
  const uname = String(username || '').trim();
  const key = 'pegawai:' + uname.toLowerCase();
  const locked = lockError_(ss, key);
  if (locked) return locked;
  const emps = readSheet_(ss, 'pegawai');
  let emp = null;
  for (const e of emps) {
    if (String(e.username || '').toLowerCase() === uname.toLowerCase()) { emp = e; break; }
  }
  if (!emp || emp.active === false || String(emp.active).toLowerCase() === 'false') {
    recordLoginFail_(ss, key);
    return { ok: false, error: 'Username atau PIN salah.' };
  }
  if (!emp.pin) {
    return { ok: false, error: 'Akun ini belum punya PIN. Minta admin mengatur PIN dulu.' };
  }
  if (!verifyPin_(emp.pin, pin)) {
    recordLoginFail_(ss, key);
    return { ok: false, error: 'Username atau PIN salah.' };
  }
  // Migrasi PIN plaintext lama -> hash (sekali jalan).
  if (String(emp.pin).indexOf('sha256:') !== 0) {
    emp.pin = hashPin_(pin);
    upsertRow_(ss, 'pegawai', emp);
  }
  // PIN wajib diganti: PIN default 1234 ATAU flag mustChangePin (mis. pegawai
  // baru dari Rekrutmen yang PIN awalnya acak). TIDAK membuat sesi — sebagai
  // gantinya kembalikan changeToken 10 menit sekali pakai untuk changePegawaiPin.
  if (String(pin) === '1234' || emp.mustChangePin === true || String(emp.mustChangePin).toLowerCase() === 'true') {
    return { ok: false, mustChangePin: true, employeeId: emp.id,
      changeToken: createChangeToken_(ss, emp.id),
      error: 'PIN masih default / wajib diganti. Ganti PIN dulu sebelum bisa masuk.' };
  }
  clearLoginAttempt_(ss, key);
  const token = createSession_(ss, 'pegawai', emp.id, emp.username);
  logAudit_(ss, emp.username, 'pegawai', 'login', 'pegawai', emp.id, 'Login pegawai berhasil');
  return { ok: true, token: token, role: 'pegawai', employeeId: emp.id,
    name: emp.name, employeeRole: emp.role,
    expiresAt: new Date(Date.now() + SESSION_MS_).toISOString() };
}


// Login portal pelanggan: PIN diatur admin (tk_portal_pins). Tanpa PIN
// (default kosong) portal NONAKTIF. JANGAN pakai 4 digit terakhir HP.
function loginPortal(phoneOrId, pin) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheets_(ss);
  const q = String(phoneOrId || '').trim();
  const custs = readSheet_(ss, 'pelanggan');
  let cust = null;
  for (const c of custs) {
    if (String(c.id) === q || phoneDigits_(c.phone) === phoneDigits_(q)) { cust = c; break; }
  }
  if (!cust) return { ok: false, error: 'Pelanggan tidak ditemukan.' };
  const key = 'portal:' + cust.id;
  const locked = lockError_(ss, key);
  if (locked) return locked;
  const pinRow = findRow_(ss, 'tk_portal_pins', cust.id);
  if (!pinRow || !pinRow.pinHash) {
    return { ok: false, error: 'Portal pelanggan belum diaktifkan untuk akun ini. Hubungi toko.' };
  }
  if (!verifyPin_(pinRow.pinHash, pin)) {
    recordLoginFail_(ss, key);
    return { ok: false, error: 'PIN portal salah.' };
  }
  clearLoginAttempt_(ss, key);
  const token = createSession_(ss, 'portal', cust.id, cust.name);
  return { ok: true, token: token, role: 'portal', customerId: cust.id, name: cust.name,
    expiresAt: new Date(Date.now() + SESSION_MS_).toISOString() };
}


function logout(token) {
  if (!token) return { ok: true };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  deleteRowById_(ss, 'tk_sessions', sha256Hex_(String(token)));
  return { ok: true };
}


// Ganti PIN admin (butuh sesi admin; atau setup pertama: PIN lama 1234 dan
// belum ada hash tersimpan).
function changeAdminPin(pinLama, pinBaru, token) {
  const props = PropertiesService.getScriptProperties();
  const stored = props.getProperty('ADMIN_PIN_HASH');
  if (stored) {
    const auth = requireAuth_(token, ['admin']);
    if (!auth.ok) return auth;
    if (!verifyPin_(stored, pinLama)) return { ok: false, error: 'PIN lama salah.' };
  } else if (String(pinLama) !== '1234') {
    return { ok: false, error: 'PIN lama salah.' };
  }
  const err = validatePin_(pinBaru, pinLama);
  if (err) return { ok: false, error: err };
  props.setProperty('ADMIN_PIN_HASH', hashPin_(pinBaru));
  return { ok: true };
}


// Ganti PIN pegawai sendiri (verifikasi hash PIN lama; simpan hash baru).
// Token harus milik pegawai itu sendiri atau admin — ATAU changeToken 10 menit
// sekali pakai dari loginPegawai mustChangePin (pegawai itu saja, tanpa sesi).
// changeToken dipakai sekali lalu dihapus; PIN lama tetap diverifikasi.
function changePegawaiPin(employeeId, pinLama, pinBaru, token) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let viaChangeToken = false;
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (auth.ok) {
    if (auth.session.role === 'pegawai' && auth.session.employeeId !== String(employeeId)) {
      return { ok: false, error: 'Hanya bisa mengganti PIN sendiri.' };
    }
  } else {
    const ct = validateChangeToken_(ss, token, employeeId);
    if (!ct) return auth;
    viaChangeToken = true;
  }
  const emp = findRow_(ss, 'pegawai', employeeId);
  if (!emp) return { ok: false, error: 'Pegawai tidak ditemukan.' };
  if (!emp.pin || !verifyPin_(emp.pin, pinLama)) return { ok: false, error: 'PIN lama salah.' };
  const err = validatePin_(pinBaru, pinLama);
  if (err) return { ok: false, error: err };
  emp.pin = hashPin_(pinBaru);
  emp.mustChangePin = false;
  upsertRow_(ss, 'pegawai', emp);
  if (viaChangeToken) consumeChangeToken_(ss, token);
  logAudit_(ss, viaChangeToken ? (emp.username || employeeId) : sessionUserName_(auth.session),
    viaChangeToken ? 'pegawai' : auth.session.role, 'ganti-pin', 'pegawai', employeeId, 'PIN pegawai diganti');
  return { ok: true };
}


// Admin mengatur PIN awal pegawai (untuk pegawai baru tanpa PIN).
function setPegawaiPin(employeeId, pinBaru, token) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const err = validatePin_(pinBaru, null);
  if (err) return { ok: false, error: err };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const emp = findRow_(ss, 'pegawai', employeeId);
  if (!emp) return { ok: false, error: 'Pegawai tidak ditemukan.' };
  emp.pin = hashPin_(pinBaru);
  emp.mustChangePin = false;
  upsertRow_(ss, 'pegawai', emp);
  logAudit_(ss, 'Admin', 'admin', 'atur-pin', 'pegawai', employeeId, 'PIN pegawai diatur admin');
  return { ok: true };
}


// Admin mengatur PIN portal pelanggan (kosongkan pin untuk menonaktifkan portal).
function setPortalPin(customerId, pin, token) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!findRow_(ss, 'pelanggan', customerId)) return { ok: false, error: 'Pelanggan tidak ditemukan.' };
  if (pin == null || String(pin) === '') {
    deleteRowById_(ss, 'tk_portal_pins', customerId);
    return { ok: true, active: false };
  }
  const err = validatePin_(pin, null);
  if (err) return { ok: false, error: err };
  upsertRow_(ss, 'tk_portal_pins', { customerId: customerId, pinHash: hashPin_(pin), updatedAt: nowIso_() });
  return { ok: true, active: true };
}
