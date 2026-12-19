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
import { normalizeVariants } from './variants.js'
import { migrateBranches } from './branches.js'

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
const productDescriptionsEn = {
  p1: 'Selected arabica coffee beans from the highlands, medium roast. Fruity taste with a fragrant aroma; great brewed tubruk-style or with a V60.',
  p2: 'Fragrant jasmine green tea from selected tea gardens. Brew with water around 80°C for a smooth, gentle taste.',
  p3: 'Sweet, savoury chocolate bar made from selected cocoa. Great eaten as is or melted for cakes and drinks.',
  p4: 'Crunchy roasted peanuts with a pinch of salt. A light snack for chats, sealed tight to stay crisp.',
  p5: 'Premium white rice, whole grains that cook soft and fluffy. Perfect for everyday family meals.',
  p6: 'Clear palm cooking oil that stays clean through repeated frying. Practical 1-litre pack.',
  p7: 'Soft 30 cm teddy bear, child-safe and washable. A favourite bedtime friend for little ones.',
  p8: '1:32 scale diecast toy car with opening doors and smooth-rolling wheels. For ages 3+.',
  p9: '100 colourful wooden building blocks that train motor skills and creativity. Smooth wood, non-toxic paint.',
  p10: 'Wooden animal puzzle with 12 large toddler-friendly pieces. Teaches animal recognition and patience.',
  p11: 'Soft 25 cm bunny plush with a ribbon. Hypoallergenic material, safe for babies and kids.',
  p12: 'Dancing toy robot with lights, runs on AA batteries. Entertains kids while training movement and rhythm.',
}
// Foto produk asli (2026-12-09, temuan uji HP #12/#21: dulu hanya emoji).
// File ada di public/products/; ProductCard memakai productPhotoSrc
// (photoUrl Drive > photo). Emoji tetap sebagai fallback bila foto hilang.
const productPhotos = {
  p1: '/products/kopi-arabika.jpg',
  p2: '/products/teh-melati.jpg',
  p3: '/products/cokelat-timur.jpg',
  p4: '/products/kacang-garing.jpg',
  p5: '/products/beras-premium.jpg',
  p6: '/products/minyak-goreng.jpg',
  p7: '/products/boneka-beruang.jpg',
  p8: '/products/mobil-diecast.jpg',
  p9: '/products/balok-kayu.jpg',
  p10: '/products/puzzle-kayu.jpg',
  p11: '/products/boneka-kelinci.jpg',
  p12: '/products/robot-mainan.jpg',
}
const seed = {
  products: [
    { id:'p1', name:'Kopi Arabika 250g', emoji:'☕', price:85000, stock:24, minStock:5, discount:0, category:'Sembako', photo: productPhotos.p1, description: productDescriptions.p1, descriptionEn: productDescriptionsEn.p1 },
    { id:'p2', name:'Teh Melati 100g', emoji:'🍵', price:45000, stock:18, minStock:5, discount:0, category:'Sembako', photo: productPhotos.p2, description: productDescriptions.p2, descriptionEn: productDescriptionsEn.p2 },
    { id:'p3', name:'Cokelat Timur', emoji:'🍫', price:32000, stock:3, minStock:5, discount:10, category:'Sembako', photo: productPhotos.p3, description: productDescriptions.p3, descriptionEn: productDescriptionsEn.p3 },
    { id:'p4', name:'Kacang Garing', emoji:'🥜', price:18000, stock:40, minStock:10, discount:0, category:'Sembako', photo: productPhotos.p4, description: productDescriptions.p4, descriptionEn: productDescriptionsEn.p4 },
    { id:'p5', name:'Beras Premium 5kg', emoji:'🍚', price:68000, stock:12, minStock:4, discount:0, category:'Sembako', photo: productPhotos.p5, description: productDescriptions.p5, descriptionEn: productDescriptionsEn.p5 },
    { id:'p6', name:'Minyak Goreng 1L', emoji:'🛢️', price:24000, stock:30, minStock:8, discount:0, category:'Sembako', photo: productPhotos.p6, description: productDescriptions.p6, descriptionEn: productDescriptionsEn.p6 },
    // Mainan (2026-12-09, temuan uji HP #6/#11/#17: katalog dulu tanpa
    // mainan sama sekali padahal ini toko mainan — 6 produk ditambahkan).
    { id:'p7', name:'Boneka Beruang Teddy 30cm', emoji:'🧸', price:59000, stock:15, minStock:5, discount:0, category:'Mainan', photo: productPhotos.p7, description: 'Boneka beruang lembut 30 cm, aman untuk anak dan bisa dicuci. Teman tidur favorit si kecil.', descriptionEn: productDescriptionsEn.p7 },
    { id:'p8', name:'Mobil-Mobilan Diecast 1:32', emoji:'🚗', price:45000, stock:20, minStock:5, discount:0, category:'Mainan', photo: productPhotos.p8, description: 'Mobil-mobilan diecast skala 1:32, pintu bisa dibuka, roda lancar. Cocok untuk koleksi dan mainan anak usia 3 tahun ke atas.', descriptionEn: productDescriptionsEn.p8 },
    { id:'p9', name:'Balok Susun Kayu 100 pcs', emoji:'🧱', price:89000, stock:10, minStock:5, discount:0, category:'Mainan', photo: productPhotos.p9, description: 'Balok kayu 100 pcs warna-warni, melatih motorik dan kreativitas anak. Kayu halus, cat aman non-toksik.', descriptionEn: productDescriptionsEn.p9 },
    { id:'p10', name:'Puzzle Kayu Hewan', emoji:'🧩', price:35000, stock:25, minStock:5, discount:0, category:'Mainan', photo: productPhotos.p10, description: 'Puzzle kayu bentuk hewan, 12 keping besar yang mudah dipegang balita. Melatih pengenalan hewan dan kesabaran.', descriptionEn: productDescriptionsEn.p10 },
    { id:'p11', name:'Boneka Kelinci 25cm', emoji:'🐰', price:49000, stock:12, minStock:5, discount:0, category:'Mainan', photo: productPhotos.p11, description: 'Boneka kelinci lembut 25 cm dengan pita. Bahan hypoallergenic, aman untuk bayi dan anak.', descriptionEn: productDescriptionsEn.p11 },
    { id:'p12', name:'Robot Mainan Dancing', emoji:'🤖', price:79000, stock:8, minStock:5, discount:0, category:'Mainan', photo: productPhotos.p12, description: 'Robot mainan bisa menari dan menyala, pakai baterai AA. Menghibur anak sambil melatih gerak dan ritme.', descriptionEn: productDescriptionsEn.p12 },
  ],
  customers: [
    { id:'c1', name:'Budi Santoso', phone:'0812-1111-2222', note:'Pelanggan langganan' },
    { id:'c2', name:'PT Maju Jaya', phone:'021-555-0101', note:'Korporat' },
    { id:'c3', name:'Toko Sinar', phone:'0813-3333-4444', note:'' },
  ],
  invoices: [], txs: [], employees: [
    // TK2-A1-F1 (2026-12-03): karyawan seed TANPA PIN. PIN awal mereka dulu
    // tertulis di repo ini (publik), jadi siapa pun bisa login lalu memutar
    // PIN — celah first-come takeover. Kini Rina/Doni tidak bisa login
    // sampai admin mengatur PIN lewat menu Karyawan (Employees.jsx
    // simpanLogin: karyawan tanpa PIN diberi PIN awal yang langsung di-hash).
    { id:'e1', name:'Rina Kasir', role:'Kasir', pin:'', faceDescriptor: null },
    { id:'e2', name:'Doni Gudang', role:'Gudang', pin:'', faceDescriptor: null },
  ],
  attendance: [], suppliers: [], expenses: [],
  purchases: [], bundles: [], payments: [],
  opname: [], rentals: [],
  // Reservasi Marketplace (2026-12-09): order dari marketplace — stok
  // berkurang saat reservasi dibuat, omset masuk saat dikonfirmasi diterima.
  // Fee default 0: paduka yang mengisi sesuai ketentuan tiap marketplace
  // (tidak ada angka fee yang ditebak di sini).
  reservations: [],
  marketplaces: [
    { id: 'mp-shopee', name: 'Shopee', feePercent: 0, feeFixed: 0, active: true },
    { id: 'mp-tokopedia', name: 'Tokopedia', feePercent: 0, feeFixed: 0, active: true },
    { id: 'mp-tiktok', name: 'TikTok Shop', feePercent: 0, feeFixed: 0, active: true },
    { id: 'mp-lazada', name: 'Lazada', feePercent: 0, feeFixed: 0, active: true },
  ],
  settings: { ppn: 0, ppnOn: false, ppnRate: 11, shopName: 'Toko Kita', logo: '', adminPhoto: '', officeLat: null, officeLng: null, officeRadius: 100, shiftStart: '08:00',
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

// Backfill customerId untuk record lawas tanpa id (TK7-C7-F1). Dipakai
// migrate(); diekspor supaya bisa dites langsung tanpa lewat localStorage.
export function backfillCustomerIds(db) {
  if (!db || !Array.isArray(db.customers)) return db
  const byName = new Map()
  for (const c of db.customers) {
    if (!c || !c.id || !(c.name || '').trim()) continue
    const key = c.name.trim().toLowerCase()
    if (!byName.has(key)) byName.set(key, [])
    byName.get(key).push(c.id)
  }
  // [koleksi, kunci nama]: quotations/SO/deliveries/tx pakai customerName,
  // invoice manual pakai customer.
  const targets = [
    [db.tk_quotations, 'customerName'],
    [db.tk_sales_orders, 'customerName'],
    [db.tk_deliveries, 'customerName'],
    [db.invoices, 'customer'],
    [db.txs, 'customerName'],
  ]
  for (const [list, nameKey] of targets) {
    if (!Array.isArray(list)) continue
    for (const rec of list) {
      if (!rec || rec.customerId) continue
      const name = (rec[nameKey] || '').trim()
      if (!name || name.toLowerCase() === 'umum') continue
      const matches = byName.get(name.toLowerCase()) || []
      if (matches.length === 1) rec.customerId = matches[0]
    }
  }
  return db
}

function migrate(db) {
  // Pastikan semua field wajib hadir
  for (const k of ['products','purchases','bundles','payments','suppliers','expenses','invoices','txs','attendance','opname','rentals','reservations','employees','customers']) {
    if (!Array.isArray(db[k])) db[k] = []
  }
  // BACKFILL customerId (2026-12-10, audit toko-7 TK7-C7-F1): record lawas
  // yang hanya menyimpan nama pelanggan di-stamp id-nya BILA namanya cocok
  // PERSIS SATU pelanggan (pola issue() di Invoices.jsx). Bila 0 atau >1
  // yang cocok, record dibiarkan tanpa id — portal fail-closed: record itu
  // tidak terlihat di portal siapa pun (tetap terlihat di /admin).
  // Idempotent + murah: hanya menyentuh record yang belum ber-id, tidak
  // mengubah total/status/jurnal. Berjalan di memori tiap loadDB() (semua
  // permukaan baca lewat sini, termasuk koleksi CRM tk_* yang hidup sebagai
  // field DB utama); cap-an bertahan permanen saat saveDB berikutnya.
  // Nama generik 'Umum' (label default transaksi kasir tanpa pelanggan)
  // TIDAK PERNAH di-stamp — itu bukan pelanggan, walau ada pelanggan yang
  // kebetulan bernama sama.
  backfillCustomerIds(db)
  // Karyawan/pelanggan tanpa nama (mis. baris hasil sinkron/restore yang
  // kehilangan field name) membuat halaman Karyawan/Gaji/Pelanggan blank
  // total karena avatar memanggil .slice pada undefined (ditemukan
  // 2026-12-10). Beri nama pengganti supaya halaman tetap jalan dan
  // admin bisa memperbaikinya lewat Ubah.
  db.employees.forEach(e => { if (e && !e.name) e.name = 'Tanpa nama' })
  db.customers.forEach(c => { if (c && !c.name) c.name = 'Tanpa nama' })
  // Marketplace (2026-12-09): DB lama tanpa daftar ini mendapat 4 preset
  // (Shopee, Tokopedia, TikTok Shop, Lazada). Daftar yang sudah ada (mis.
  // sudah diubah paduka) tidak pernah ditimpa di sini.
  if (!Array.isArray(db.marketplaces)) db.marketplaces = structuredClone(seed.marketplaces)
  if (!db.settings) db.settings = structuredClone(seed.settings)
  else {
    for (const k of ['ppn','ppnOn','ppnRate','shopName','logo','adminPhoto','officeLat','officeLng','officeRadius','shiftStart','roles','businessMode','wholesaleMinQty','printMinArea','printMinSide','printRoundStep']) {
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
    // Foto + deskripsi Inggris (2026-12-09, temuan uji HP #12/#21, #15):
    // isi untuk produk lama yang tersimpan sebelum foto/deskripsi Inggris ada.
    if (!p.photo && productPhotos[p.id]) p.photo = productPhotos[p.id]
    if (!p.descriptionEn && productDescriptionsEn[p.id]) p.descriptionEn = productDescriptionsEn[p.id]
    // Varian produk: bersihkan strukturnya; bila ada varian, stok total
    // produk = gabungan stok varian (sumber kebenaran varian). Produk
    // lama tanpa varian tidak disentuh sama sekali.
    if (Array.isArray(p.variants)) {
      p.variants = normalizeVariants(p.variants, p.price)
      if (p.variants.length) p.stock = p.variants.reduce((sum, v) => sum + v.stock, 0)
      else delete p.variants
    }
    // Stok per rak (2026-11-30): produk lama tanpa racks -> satu rak
    // "Rak Utama" berisi seluruh stok. Rak yang sudah ada hanya dibersihkan
    // strukturnya (nama ganda digabung); jumlahnya TIDAK diubah di sini —
    // bila jumlah rak != stok, itu drift dan ditampilkan di Inventori.
    p.racks = normalizeRacks(p)
  })
  // Mainan (2026-12-09, temuan uji HP #6/#11/#17): toko yang tersimpan
  // sebelum mainan ditambahkan belum punya produk p7-p12 — tambahkan yang
  // belum ada (berdasarkan id), tanpa mengubah produk yang sudah ada.
  if (Array.isArray(db.products)) {
    const have = new Set(db.products.map(p => p.id))
    for (const sp of seed.products) {
      if (!have.has(sp.id)) db.products.push(structuredClone(sp))
    }
  }
  migrateBranches(db)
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
// Harga efektif; argumen kedua opsional = varian terpilih (objek varian)
// — harga varian yang dipakai, diskon % produk tetap berlaku.
export const effPrice = (p, variant) => Math.round(((variant && variant.price != null && variant.price !== '') ? Number(variant.price) || 0 : p.price) * (1 - (p.discount||0)/100))
export const uid = pre => pre + Date.now().toString(36) + Math.random().toString(36).slice(2,6)