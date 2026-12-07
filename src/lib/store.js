// Data layer Toko Kita: localStorage (ringan, tanpa setup), adapter GAS/Supabase opsional.
//
// DATA LAYER BARU (2026-11-28, src/lib/db.js): localStorage tetap sumber
// kebenaran lokal & satu-satunya yang dipakai loadDB/saveDB secara sinkron.

// db.js menambahkan lapisan sinkronisasi ke backend jarak jauh (Supabase /
// MySQL via API tipis) di atas penyimpanan ini: konfigurasi backend di
// localStorage 'tk_db_backend', status sinkron di 'tk_db_sync_status'.
// saveDB() di bawah memicu schedulePush() (debounce 3 detik, impor statis —
// db.js sudah ada di chunk utama lewat main.jsx & Settings.jsx, jadi dynamic
// import tidak memecah chunk. Siklus store.js <-> db.js aman: keduanya hanya
// memakai satu sama lain di dalam badan fungsi, bukan saat evaluasi modul.)
// perubahan lokal akhirnya terdorong ke remote tanpa pernah memblokir UI.
// Sinkron penuh (pull+merge+push) dijalankan initSync() dari main.jsx.
// Adapter GAS lama (gas-adapter.js, data per sheet) TIDAK diganti oleh
// lapisan ini.
import { schedulePush } from './db.js'
import { normalizeRacks } from './racks.js'

const KEY = 'toko_kita_db_v1'
// Deskripsi produk (2026-12-07): ditampilkan di kartu katalog & sheet
// detail ("Deskripsi"). Sebelumnya produk tidak punya deskripsi sama
// sekali, jadi sheet detail hanya menampilkan catatan kasir generik yang
// sama di semua produk — temuan uji HP (16 persona).
const productDescriptions = {
  p1: 'Biji kopi arabika pilihan dari dataran tinggi, sangrai medium. Rasa fruity dengan aroma harum; cocok diseduh tubruk atau V60.',
  p2: 'Teh hijau melati wangi dari kebun teh pilihan. Seduh dengan air panas sekitar 80°C agar rasanya lembut dan tidak pahit.',
  p3: 'Cokelat batang manis gurih dari kakao pilihan. Enak dimakan langsung atau dilelehkan untuk campuran kue dan minuman.',
  p4: 'Kacang tanah sangrai renyah dengan sedikit garam. Camilan ringan teman ngobrol, dikemas rapat agar tetap garing.',
  p5: 'Beras putih premium, butir utuh dan pulen saat dimasak. Cocok untuk nasi sehari-hari keluarga.',
  p6: 'Minyak goreng sawit jernih, tidak cepat hitam saat dipakai menggoreng berulang. Kemasan 1 liter yang praktis.',
}
const seed = {
  products: [
    { id:'p1', name:'Kopi Arabika 250g', emoji:'☕', price:85000, stock:24, minStock:5, discount:0, description: productDescriptions.p1 },
    { id:'p2', name:'Teh Melati 100g', emoji:'🍵', price:45000, stock:18, minStock:5, discount:0, description: productDescriptions.p2 },
    { id:'p3', name:'Cokelat Timur', emoji:'🍫', price:32000, stock:3, minStock:5, discount:10, description: productDescriptions.p3 },
    { id:'p4', name:'Kacang Garing', emoji:'🥜', price:18000, stock:40, minStock:10, discount:0, description: productDescriptions.p4 },
    { id:'p5', name:'Beras Premium 5kg', emoji:'🍚', price:68000, stock:12, minStock:4, discount:0, description: productDescriptions.p5 },
    { id:'p6', name:'Minyak Goreng 1L', emoji:'🛢️', price:24000, stock:30, minStock:8, discount:0, description: productDescriptions.p6 },
  ],
  customers: [
    { id:'c1', name:'Budi Santoso', phone:'0812-1111-2222', note:'Pelanggan langganan' },
    { id:'c2', name:'PT Maju Jaya', phone:'021-555-0101', note:'Korporat' },
    { id:'c3', name:'Toko Sinar', phone:'0813-3333-4444', note:'' },
  ],
  invoices: [], txs: [], employees: [
    // TK2-A1-F1 (2026-12-03): pegawai seed TANPA PIN. PIN awal mereka dulu
    // tertulis di repo ini (publik), jadi siapa pun bisa login lalu memutar
    // PIN — celah first-come takeover. Kini Rina/Doni tidak bisa login
    // sampai admin mengatur PIN lewat menu Pegawai (Employees.jsx
    // simpanLogin: pegawai tanpa PIN diberi PIN awal yang langsung di-hash).
    { id:'e1', name:'Rina Kasir', role:'Kasir', pin:'', faceDescriptor: null },
    { id:'e2', name:'Doni Gudang', role:'Gudang', pin:'', faceDescriptor: null },
  ],
  attendance: [], suppliers: [], expenses: [],
  purchases: [], bundles: [], payments: [],
  opname: [], rentals: [],
  settings: { ppn: 0, ppnOn: false, ppnRate: 11, shopName: 'Toko Kita', logo: '', officeLat: null, officeLng: null, officeRadius: 100, shiftStart: '08:00',
    businessMode: 'retail', wholesaleMinQty: 10, printMinArea: 1, printMinSide: 0.5, printRoundStep: 0.5 },
  tables: Array.from({ length: 10 }, (_, i) => ({ id: `meja-${i + 1}`, name: `Meja ${i + 1}`, seats: 4, active: true })),
}

export function loadDB() {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return migrate(structuredClone(seed))
    const db = JSON.parse(raw)
    return migrate(db)
  } catch { return migrate(structuredClone(seed)) }
}

function migrate(db) {
  // Pastikan semua field wajib hadir
  for (const k of ['purchases','bundles','payments','suppliers','expenses','invoices','txs','attendance','opname','rentals']) {
    if (!Array.isArray(db[k])) db[k] = []
  }
  if (!db.settings) db.settings = structuredClone(seed.settings)
  else {
    for (const k of ['ppn','ppnOn','ppnRate','shopName','logo','officeLat','officeLng','officeRadius','shiftStart','roles','businessMode','wholesaleMinQty','printMinArea','printMinSide','printRoundStep']) {
      if (db.settings[k] === undefined) db.settings[k] = seed.settings[k]
    }
  }
  if (!Array.isArray(db.tables)) db.tables = structuredClone(seed.tables)
  if (!Array.isArray(db.settings.roles)) db.settings.roles = ['Kasir','Gudang','Manager']
  db.products?.forEach(p => {
    if (p.discount == null) p.discount = 0
    if (p.minStock == null) p.minStock = 5
    if (p.unit == null) p.unit = 'pcs'
    // Deskripsi (2026-12-07): isi untuk produk lama yang tersimpan di
    // localStorage sebelum deskripsi ada — supaya pengunjung lama juga
    // melihat deskripsi, bukan hanya catatan kasir generik.
    if (!p.description && productDescriptions[p.id]) p.description = productDescriptions[p.id]
    // Stok per rak (2026-11-30): produk lama tanpa racks -> satu rak
    // "Rak Utama" berisi seluruh stok. Rak yang sudah ada hanya dibersihkan
    // strukturnya (nama ganda digabung); jumlahnya TIDAK diubah di sini —
    // bila jumlah rak != stok, itu drift dan ditampilkan di Inventori.
    p.racks = normalizeRacks(p)
  })
  return db
}

export function saveDB(db) {
  localStorage.setItem(KEY, JSON.stringify(db))
  // TIDAK ada lagi logAudit generik di sini (2026-11-29): setiap saveDB
  // menulis satu entri identik "Perubahan data disimpan" tanpa aktor —
  // log dibanjiri entri tak berguna. Aksi utama kini mencatat sendiri
  // lewat logAction() (audit.js) dengan aktor + sebelum/sesudah.
  // Hook sinkron remote (db.js): dorong perubahan ke backend aktif setelah
  // jeda (debounce 3 detik, no-op bila adapter lokal). schedulePush diimpor
  // statis — dibungkus aman, saveDB tidak boleh gagal gara-gara sinkron.
  try { schedulePush() } catch { /* abaikan: sinkron gagal diam-diam, data lokal sudah tersimpan */ }
}
export function resetDB() { localStorage.removeItem(KEY) }
export const rp = n => 'Rp ' + Math.round(n ?? 0).toLocaleString('id-ID')
// Tarif PPN penjualan (%, bukan pecahan; default 11). `settings.ppn` yang
// lama TIDAK dipakai di sini — itu tarif PPN vendor bill (purchase.js).
export const ppnRateOf = settings => {
  const v = Number(settings?.ppnRate)
  if (!Number.isFinite(v)) return 11
  return Math.min(100, Math.max(0, v))
}
// Tampilan tarif: 11 -> "11", 10.5 -> "10,5".
export const formatPpnRate = rate => {
  const v = ppnRateOf({ ppnRate: rate })
  return String(v).replace('.', ',')
}
export const effPrice = p => Math.round(p.price * (1 - (p.discount||0)/100))
export const uid = pre => pre + Date.now().toString(36) + Math.random().toString(36).slice(2,6)