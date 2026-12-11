// Util.gs — helper murni (angka, tanggal, telepon, jarak, PIN, lock). Dipecah dari Code.gs 2026-11-30, tanpa perubahan logika.


/* ------------------------------------------------------------------ */
/* Util kecil (murni — bisa dites tanpa SpreadsheetApp)                */
/* ------------------------------------------------------------------ */
function round_(n) { return Math.round(Number(n) || 0); }

function num_(v, dflt) { const n = Number(v); return isNaN(n) ? (dflt || 0) : n; }

function pad_(n, len) { let s = String(n); while (s.length < (len || 4)) s = '0' + s; return s; }

function uid_(prefix) {
  return (prefix || '') + new Date().getTime().toString(36) +
    Math.floor(Math.random() * 1296).toString(36);
}

function todayStr_() {
  return Utilities.formatDate(new Date(), TZ_, 'yyyy-MM-dd');
}

function yyyymm_(d) { return Utilities.formatDate(d || new Date(), TZ_, 'yyyyMM'); }

function yyyymmdd_(d) { return Utilities.formatDate(d || new Date(), TZ_, 'yyyyMMdd'); }

function nowIso_() { return new Date().toISOString(); }

function addDaysStr_(dateStr, days) {
  const d = new Date(dateStr + 'T00:00:00+07:00');
  d.setDate(d.getDate() + days);
  return Utilities.formatDate(d, TZ_, 'yyyy-MM-dd');
}

function daysBetween_(a, b) {
  const da = new Date(a + 'T00:00:00+07:00').getTime();
  const db = new Date(b + 'T00:00:00+07:00').getTime();
  return Math.round((db - da) / 86400000);
}

function escHtml_(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Normalisasi nomor HP Indonesia ke format 62... (untuk link wa.me).
function normalizePhoneId_(phone) {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.indexOf('08') === 0) d = '62' + d.slice(1);
  else if (d.indexOf('8') === 0) d = '62' + d;
  return d;
}

function phoneDigits_(phone) { return String(phone || '').replace(/\D/g, ''); }

// Jarak haversine (meter) antara dua titik lat/lng.
function distanceMeters_(lat1, lng1, lat2, lng2) {
  const R = 6371000, toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad, dLng = (lng2 - lng1) * toRad;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.sqrt(a));
}

// slug ?page= -> nama file PascalCase (konvensi; dipakai bila tak ada di PAGE_MAP).
function slugToFile_(slug) {
  const s = String(slug || 'index').toLowerCase();
  if (PAGE_MAP[s]) return PAGE_MAP[s];
  return s.split('-').map(function (p) {
    return p ? p.charAt(0).toUpperCase() + p.slice(1) : '';
  }).join('');
}

// Validasi PIN: 4-6 angka, bukan 1234. Kembalikan null bila OK, pesan error bila tidak.
function validatePin_(pin, oldPin) {
  const p = String(pin == null ? '' : pin);
  if (!/^\d{4,6}$/.test(p)) return 'PIN harus 4-6 angka.';
  if (p === '1234') return 'PIN tidak boleh 1234 (PIN default).';
  if (oldPin != null && p === String(oldPin)) return 'PIN baru tidak boleh sama dengan PIN lama.';
  return null;
}

function withLock_(fn) {
  if (LOCK_HELD_) return fn();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk, coba lagi sebentar.');
  LOCK_HELD_ = true;
  try { return fn(); }
  finally { LOCK_HELD_ = false; lock.releaseLock(); }
}
