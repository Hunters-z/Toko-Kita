// Mock Web App GAS (kontrak BARU pasca-N1) untuk tes browser Toko-Kita.
// - GET ?action=ping -> terbuka. GET ?action=all/<sheet> + POST replace/append
//   wajib token 'mock-token-valid', kalau tidak {ok:false, code:'UNAUTHORIZED'}.
// - POST {action:'login', pin:'5678'} -> token; PIN lain ditolak; '1234' -> mustChangePin.
// - Selalu HTTP 200 seperti GAS asli. Semua request dicatat ke mock-gas-log.jsonl.
const http = require('http');
const fs = require('fs');
const LOG = require('path').join(__dirname, 'mock-gas-log.jsonl');
fs.writeFileSync(LOG, '');
const VALID_TOKEN = 'mock-token-valid';
let uploadSeq = 0;
const sheets = {
  produk: [
    { id: 'p1', name: 'Kopi Arabika 250g', emoji: '☕', price: 85000, stock: 24, minStock: 5, discount: 0 },
    { id: 'gas-prod-1', name: 'Produk dari Sheets', emoji: '📦', price: 10000, stock: 7, minStock: 1, discount: 0 },
  ],
  transaksi: [], pelanggan: [{ id: 'c1', name: 'Budi Santoso', phone: '0812-1111-2222', note: 'Pelanggan langganan' }],
  invoice: [],
  pegawai: [{ id: 'e1', name: 'Rina Kasir', role: 'Kasir', pin: 'sha256:abc123', username: 'rina', active: true }],
  absen: [], pemasok: [], pengeluaran: [], pembelian: [], opname: [],
};
function log(entry) {
  fs.appendFileSync(LOG, JSON.stringify({ t: new Date().toISOString(), ...entry }) + '\n');
}
function send(res, obj) {
  res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(obj));
}
const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type' }); return res.end(); }
  const u = new URL(req.url, 'http://127.0.0.1:8099');
  if (req.method === 'GET') {
    const action = u.searchParams.get('action') || '';
    const token = u.searchParams.get('token') || '';
    if (action === 'ping') { log({ method: 'GET', action: 'ping' }); return send(res, { ok: true, app: 'Toko Kita', time: new Date().toISOString() }); }
    if (action === 'all' || action in sheets) {
      const ok = token === VALID_TOKEN;
      log({ method: 'GET', action, tokenPresent: !!token, tokenValid: ok });
      if (!ok) return send(res, { ok: false, code: 'UNAUTHORIZED', error: 'Sesi Google Sheets tidak valid atau sudah kedaluwarsa.' });
      if (action === 'all') { const out = {}; for (const k of Object.keys(sheets)) out[k] = sheets[k]; return send(res, out); }
      return send(res, { [action]: sheets[action] });
    }
    return send(res, { ok: false, error: 'Unknown action' });
  }
  if (req.method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      let b = {};
      try { b = JSON.parse(body); } catch { return send(res, { error: 'Invalid JSON' }); }
      if (b.action === 'login') {
        log({ method: 'POST', action: 'login', pinLen: String(b.pin || '').length });
        if (String(b.pin) === '1234') return send(res, { ok: false, mustChangePin: true, error: 'PIN masih default 1234.' });
        if (String(b.pin) !== '5678') return send(res, { ok: false, error: 'PIN salah.' });
        return send(res, { ok: true, token: VALID_TOKEN, role: 'admin', expiresAt: new Date(Date.now() + 12 * 3600 * 1000).toISOString() });
      }
      const ok = b.token === VALID_TOKEN;
      log({ method: 'POST', action: b.action || 'append', table: b.table, tokenPresent: !!b.token, tokenValid: ok, rows: Array.isArray(b.rows) ? b.rows.length : undefined });
      if (!ok) return send(res, { ok: false, code: b.token ? 'FORBIDDEN' : 'UNAUTHORIZED', error: 'Sesi Google Sheets tidak valid atau sudah kedaluwarsa.' });
      if (b.action === 'upload') {
        // Saklar gagal untuk tes fallback: bila file ini ada, upload
        // selalu gagal (dihapus lagi oleh skrip tes sesudahnya).
        if (fs.existsSync('/tmp/tk-fotosync-fail-upload')) {
          return send(res, { ok: false, error: 'Mock upload gagal (simulasi).' });
        }
        if (!b.dataBase64 || !b.namaFile) return send(res, { ok: false, error: 'Data file dan nama file wajib diisi.' });
        let b64 = String(b.dataBase64);
        let mime = b.mimeType || '';
        const dm = b64.match(/^data:([^;]+);base64,(.*)$/);
        if (dm) { mime = mime || dm[1]; b64 = dm[2]; }
        if (['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'].indexOf(mime) === -1) {
          return send(res, { ok: false, error: 'File harus gambar PNG, JPG, WebP, atau SVG.' });
        }
        const approx = Math.floor(b64.replace(/\s/g, '').length * 3 / 4);
        if (approx > 2 * 1024 * 1024) return send(res, { ok: false, error: 'File terlalu besar (maks 2 MB).' });
        const id = 'drive-file-' + (++uploadSeq);
        return send(res, { ok: true, fileId: id,
          url: 'https://drive.google.com/thumbnail?id=' + id + '&sz=w1000',
          viewUrl: 'https://drive.google.com/file/d/' + id + '/view' });
      }
      if (b.action === 'replace') {
        if (!b.table || !Array.isArray(b.rows)) return send(res, { error: 'Missing table or rows field' });
        if (!(b.table in sheets)) return send(res, { error: 'Unknown table: ' + b.table });
        sheets[b.table] = b.rows;
        return send(res, { ok: true, table: b.table, count: b.rows.length });
      }
      if (!b.table || !b.row) return send(res, { error: 'Missing table or row field' });
      if (!(b.table in sheets)) return send(res, { error: 'Unknown table: ' + b.table });
      sheets[b.table].push(b.row);
      return send(res, { ok: true, table: b.table, id: b.row.id });
    });
    return;
  }
  res.writeHead(405); res.end();
});
server.listen(8099, '127.0.0.1', () => console.log('mock GAS di 127.0.0.1:8099'));
