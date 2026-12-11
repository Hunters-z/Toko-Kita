// ApiAbsensi.gs — absensi check-in/out, verifikasi wajah, GPS. Dipecah dari Code.gs 2026-11-30, tanpa perubahan logika.


/* ------------------------------------------------------------------ */
/* HR: absensi SATU tabel `absen` (G5 Temuan 1), izin/cuti, gaji,      */
/* klaim (G3 §7, G5).                                                  */
/* ------------------------------------------------------------------ */
// Jam mulai shift pegawai hari itu (penugasan shift, else settings.shiftStart).
function shiftStartFor_(ss, employeeId, dateStr) {
  const d = new Date(dateStr + 'T00:00:00+07:00');
  const dayIdx = (d.getDay() + 6) % 7; // 0=Senin .. 6=Minggu
  const monday = new Date(d);
  monday.setDate(d.getDate() - dayIdx);
  const weekStart = Utilities.formatDate(monday, TZ_, 'yyyy-MM-dd');
  const asg = readSheet_(ss, 'tk_shift_assignments').filter(function (a) {
    return String(a.employeeId) === String(employeeId) && String(a.weekStart) === weekStart;
  })[0];
  if (asg) {
    const shift = findRow_(ss, 'tk_shifts', asg.shiftId);
    if (shift && (shift.days || []).indexOf(dayIdx) !== -1) return String(shift.start);
  }
  return String(getSetting_(ss, 'shiftStart', '08:00'));
}

function minutesLate_(dateStr, timeHHMM, nowDate) {
  const [h, m] = String(timeHHMM).split(':').map(function (x) { return parseInt(x, 10) || 0; });
  const start = new Date(dateStr + 'T00:00:00+07:00').getTime() + (h * 60 + m) * 60000;
  return Math.max(0, Math.floor((nowDate.getTime() - start) / 60000));
}

// Check-in: selfie (fileId Drive) + GPS dalam radius. Satu rekaman/hari.
function gasCheckIn(token, payload) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const p = payload || {};
      const employeeId = (auth.session.role === 'admin' && p.employeeId) ? p.employeeId : auth.session.employeeId;
      if (!employeeId) return { ok: false, error: 'Pegawai tidak diketahui.' };
      const emp = findRow_(ss, 'pegawai', employeeId);
      if (!emp) return { ok: false, error: 'Pegawai tidak ditemukan.' };
      if (!p.photoFileId) return { ok: false, error: 'Selfie wajib (foto dulu sebelum absen).' };
      const date = todayStr_();
      // Rekaman 'verifikasi' (percobaan wajah ditolak) BUKAN absen sah:
      // tidak menghalangi check-in, dan dihapus bila check-in sah berhasil
      // (sama seperti project utama: percobaan gagal diganti percobaan lolos).
      const existing = readSheet_(ss, 'absen').filter(function (r) {
        return String(r.employeeId) === String(employeeId) && String(r.date || String(r.in || '').slice(0, 10)) === date
          && r.status !== 'verifikasi';
      })[0];
      const verifikasi = readSheet_(ss, 'absen').filter(function (r) {
        return String(r.employeeId) === String(employeeId) && String(r.date || String(r.in || '').slice(0, 10)) === date
          && r.status === 'verifikasi';
      })[0];
      if (existing && existing.checkIn) return { ok: false, error: 'Sudah check-in hari ini.' };
      // Cek radius kantor (bila lokasi toko sudah diatur).
      const officeLat = num_(getSetting_(ss, 'officeLat', ''), NaN);
      const officeLng = num_(getSetting_(ss, 'officeLng', ''), NaN);
      const radius = num_(getSetting_(ss, 'officeRadius', 100), 100);
      let dist = '';
      if (!isNaN(officeLat) && !isNaN(officeLng)) {
        if (p.lat == null || p.lng == null) return { ok: false, error: 'Lokasi GPS wajib diisi.' };
        dist = Math.round(distanceMeters_(officeLat, officeLng, num_(p.lat), num_(p.lng)));
        if (dist > radius) return { ok: false, error: 'Di luar radius kantor (' + dist + ' m dari toko, batas ' + radius + ' m).' };
      }
      const now = new Date();
      const startHHMM = shiftStartFor_(ss, employeeId, date);
      const late = minutesLate_(date, startHHMM, now);
      const row = { id: existing ? existing.id : uid_('att_'), employeeId: employeeId,
        name: emp.name, date: date, in: now.toISOString(), checkIn: now.toISOString(),
        out: '', checkOut: '', status: late > 0 ? 'terlambat' : 'hadir', note: '',
        lateMinutes: late, latIn: p.lat != null ? num_(p.lat) : '',
        lngIn: p.lng != null ? num_(p.lng) : '', distIn: dist,
        photoIn: p.photoFileId, photoOut: '', latOut: '', lngOut: '', distOut: '',
        method: p.method || '', faceDistance: p.faceDistance != null ? num_(p.faceDistance) : '',
        faceMatch: p.faceMatch === true, faceDistanceOut: '', faceMatchOut: '', needsReview: false };
      upsertRow_(ss, 'absen', row);
      if (verifikasi) deleteRowById_(ss, 'absen', verifikasi.id);
      return { ok: true, record: row, lateMinutes: late };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}

function gasCheckOut(token, payload) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const p = payload || {};
      const employeeId = (auth.session.role === 'admin' && p.employeeId) ? p.employeeId : auth.session.employeeId;
      if (!employeeId) return { ok: false, error: 'Pegawai tidak diketahui.' };
      if (!p.photoFileId) return { ok: false, error: 'Selfie pulang wajib.' };
      const date = todayStr_();
      const rec = readSheet_(ss, 'absen').filter(function (r) {
        return String(r.employeeId) === String(employeeId) && String(r.date || String(r.in || '').slice(0, 10)) === date
          && r.status !== 'verifikasi';
      })[0];
      if (!rec || !rec.checkIn) return { ok: false, error: 'Belum check-in hari ini.' };
      if (rec.checkOut) return { ok: false, error: 'Sudah check-out hari ini.' };
      const officeLat = num_(getSetting_(ss, 'officeLat', ''), NaN);
      const officeLng = num_(getSetting_(ss, 'officeLng', ''), NaN);
      const radius = num_(getSetting_(ss, 'officeRadius', 100), 100);
      let dist = '';
      if (!isNaN(officeLat) && !isNaN(officeLng)) {
        if (p.lat == null || p.lng == null) return { ok: false, error: 'Lokasi GPS wajib diisi.' };
        dist = Math.round(distanceMeters_(officeLat, officeLng, num_(p.lat), num_(p.lng)));
        if (dist > radius) return { ok: false, error: 'Di luar radius kantor (' + dist + ' m dari toko).' };
      }
      const now = new Date();
      rec.out = now.toISOString(); rec.checkOut = now.toISOString();
      rec.photoOut = p.photoFileId; rec.latOut = p.lat != null ? num_(p.lat) : '';
      rec.lngOut = p.lng != null ? num_(p.lng) : ''; rec.distOut = dist;
      rec.faceDistanceOut = p.faceDistance != null ? num_(p.faceDistance) : '';
      rec.faceMatchOut = p.faceMatch === true;
      upsertRow_(ss, 'absen', rec);
      const durMin = Math.round((now.getTime() - new Date(rec.checkIn).getTime()) / 60000);
      return { ok: true, record: rec, durationMinutes: durMin };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}

// --- Verifikasi wajah absensi (cerminkan project utama src/lib/face.js) ---
// Pencocokan (Euclidean < 0,6) dilakukan DI BROWSER via face-api.js dari CDN;
// server hanya menyimpan deskriptor 128 angka di sheet tk_wajah (SENSITIF).
// Foto mentah tidak pernah disimpan di Sheet — selfie tetap di Drive seperti biasa.
// Validasi deskriptor: array 128 angka berhingga.
function validDescriptor_(d) {
  if (!Array.isArray(d) || d.length !== 128) return false;
  for (let i = 0; i < d.length; i++) {
    if (typeof d[i] !== 'number' || !isFinite(d[i])) return false;
  }
  return true;
}

function wajahRow_(row) {
  let desc = row.descriptor;
  if (typeof desc === 'string' && desc !== '') {
    try { desc = JSON.parse(desc); } catch (e) { desc = null; }
  }
  return Array.isArray(desc) ? desc : null;
}

// Admin mendaftarkan / mengubah wajah pegawai (tulis di bawah LockService).
function gasSimpanWajah(token, employeeId, descriptor) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  if (!employeeId) return { ok: false, error: 'Pegawai tidak diketahui.' };
  if (!validDescriptor_(descriptor)) {
    return { ok: false, error: 'Deskriptor wajah tidak valid (harus 128 angka). Ambil ulang foto wajah pegawai.' };
  }
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const emp = findRow_(ss, 'pegawai', employeeId);
      if (!emp) return { ok: false, error: 'Pegawai tidak ditemukan.' };
      upsertRow_(ss, 'tk_wajah', { employeeId: employeeId,
        descriptor: Array.prototype.slice.call(descriptor), updatedAt: nowIso_() });
      return { ok: true, employeeId: employeeId, terdaftar: true };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}

// Ambil deskriptor terdaftar. Tanpa employeeId = wajah sendiri (pegawai);
// admin boleh mengambil wajah pegawai mana pun; pegawai TIDAK boleh mengambil
// wajah pegawai lain.
function gasAmbilWajah(token, employeeId) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const id = employeeId || auth.session.employeeId;
  if (!id) return { ok: false, error: 'Pegawai tidak diketahui.' };
  if (auth.session.role === 'pegawai' && String(id) !== String(auth.session.employeeId)) {
    return { ok: false, error: 'Pegawai hanya boleh mengambil wajah sendiri.' };
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const row = findRow_(ss, 'tk_wajah', id);
  if (!row) return { ok: true, employeeId: id, terdaftar: false, descriptor: null };
  const desc = wajahRow_(row);
  return { ok: true, employeeId: id, terdaftar: !!desc, descriptor: desc };
}

// Daftar pegawai yang wajahnya sudah terdaftar (hanya id — admin saja).
// Dipakai halaman Pegawai untuk badge "Wajah terdaftar" tanpa mengunduh deskriptor.
function gasWajahTerdaftar(token) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const ids = readSheet_(ss, 'tk_wajah').filter(function (r) {
    return !!wajahRow_(r);
  }).map(function (r) { return String(r.employeeId); });
  return { ok: true, ids: ids };
}

// Admin menghapus wajah terdaftar pegawai (pegawai itu tidak bisa absen
// wajah sampai didaftarkan ulang).
function gasHapusWajah(token, employeeId) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  if (!employeeId) return { ok: false, error: 'Pegawai tidak diketahui.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const done = deleteRowById_(ss, 'tk_wajah', employeeId);
  return { ok: done, terhapus: done, employeeId: employeeId };
}

// Percobaan absen yang wajahnya TIDAK cocok / tidak terdeteksi: absen DITOLAK
// (tidak ada check-in sah), tapi selfie + jarak wajah disimpan sebagai rekaman
// status 'verifikasi' supaya admin memeriksanya manual (cerminkan project
// utama AbsensiPanel.simpanGagalAbsen). Satu antrean per pegawai per hari:
// percobaan gagal berikutnya mengganti yang lama; check-in sah menghapusnya.
// Radius TIDAK menolak di sini — jarak hanya dicatat (server tetap menolak
// radius di gasCheckIn/gasCheckOut untuk absen sah).
function gasCatatVerifikasiGagal(token, payload) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const p = payload || {};
      const employeeId = (auth.session.role === 'admin' && p.employeeId) ? p.employeeId : auth.session.employeeId;
      if (!employeeId) return { ok: false, error: 'Pegawai tidak diketahui.' };
      const emp = findRow_(ss, 'pegawai', employeeId);
      if (!emp) return { ok: false, error: 'Pegawai tidak ditemukan.' };
      if (!p.photoFileId) return { ok: false, error: 'Selfie wajib (foto dulu sebelum absen).' };
      const date = todayStr_();
      const now = new Date();
      // Sudah ada absen sah hari ini -> percobaan gagal check-in tidak perlu
      // dicatat. Untuk check-out yang gagal, absen sah tetap dipertahankan
      // dan percobaan gagal dicatat sebagai baris 'verifikasi' kedua.
      const sah = readSheet_(ss, 'absen').filter(function (r) {
        return String(r.employeeId) === String(employeeId) && String(r.date || String(r.in || '').slice(0, 10)) === date
          && r.status !== 'verifikasi';
      })[0];
      if (p.jenis !== 'out' && sah && sah.checkIn) return { ok: false, error: 'Sudah check-in hari ini.' };
      if (p.jenis === 'out' && (!sah || !sah.checkIn)) return { ok: false, error: 'Belum check-in hari ini.' };
      const lama = readSheet_(ss, 'absen').filter(function (r) {
        return String(r.employeeId) === String(employeeId) && String(r.date || String(r.in || '').slice(0, 10)) === date
          && r.status === 'verifikasi';
      })[0];
      let dist = '';
      const officeLat = num_(getSetting_(ss, 'officeLat', ''), NaN);
      const officeLng = num_(getSetting_(ss, 'officeLng', ''), NaN);
      if (!isNaN(officeLat) && !isNaN(officeLng) && p.lat != null && p.lng != null) {
        dist = Math.round(distanceMeters_(officeLat, officeLng, num_(p.lat), num_(p.lng)));
      }
      const row = { id: lama ? lama.id : uid_('att_'), employeeId: employeeId,
        name: emp.name, date: date, in: now.toISOString(), checkIn: now.toISOString(),
        out: '', checkOut: '', status: 'verifikasi',
        note: (p.jenis === 'out' ? 'Check-out ditolak: ' : '') + (p.note || 'Wajah tidak cocok.'),
        lateMinutes: 0, latIn: p.lat != null ? num_(p.lat) : '',
        lngIn: p.lng != null ? num_(p.lng) : '', distIn: dist,
        photoIn: p.photoFileId, photoOut: '', latOut: '', lngOut: '', distOut: '',
        method: 'wajah', faceDistance: p.faceDistance != null ? num_(p.faceDistance) : '',
        faceMatch: false, faceDistanceOut: '', faceMatchOut: '', needsReview: true };
      upsertRow_(ss, 'absen', row);
      return { ok: true, record: row };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}
