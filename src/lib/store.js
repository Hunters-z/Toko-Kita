// Data layer Toko Kita: localStorage (ringan, tanpa setup), backend Supabase/MySQL opsional.
// Google Sheets hanya untuk versi GAS Apps Script — aplikasi React tidak
// terhubung ke Sheets (koneksi dihapus 2026-12-20).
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
import { schedulePush } from './db.js'
import { normalkanRekamanAbsensi, buangFotoAbsensiLama, gabungAbsensi, gabungPenandaAbsensi, absensiTerakhirCloud, bacaRiwayatAbsensiLokal, tulisRiwayatAbsensiLokal, hitungRekapBulanan, gabungRekapAbsensi, bersihkanRekapAbsensi, penandaRetensiAbsensi, bulanKedaluwarsaAbsensi } from './absensiData.js'
import { normalizeRacks } from './racks.js'
import { normalizeVariants, tanpaStok } from './variants.js'
import { migrateBranches } from './branches.js'
import { pruneRetensiDb } from './retensiData.js'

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
  // TANPA data dummy (perintah paduka 2026-12-20): instalasi baru mulai
  // kosong — produk/pelanggan/karyawan diisi admin sendiri. Yang di-seed
  // hanya konfigurasi (marketplace preset, pengaturan, meja cafe).
  products: [],
  customers: [],
  invoices: [], txs: [], employees: [],
  attendance: [], attendanceRekap: [], suppliers: [], expenses: [],
  purchases: [], bundles: [], payments: [],
  opname: [], rentals: [],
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
  // Sisa koneksi Google Sheets lama (dihapus 2026-12-20): token/status
  // sinkron GAS di perangkat dibuang supaya tidak ada kredensial menganggur.
  try { localStorage.removeItem('tk_gas_token'); localStorage.removeItem('tk_gas_sync_status') } catch {}
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return migrate(structuredClone(seed))
    const parsed = JSON.parse(raw)
    const attMentah = Array.isArray(parsed?.attendance) ? structuredClone(parsed.attendance) : []
    const db = migrate(parsed)
    // Absensi: riwayat lengkap + foto hanya lokal ('tk_attendance');
    // db.attendance yang ikut cloud hanya rekaman terakhir tiap
    // karyawan tanpa foto (koreksi paduka 2026-12-28). Riwayat/foto
    // yang terlanjur ada di db.attendance versi sebelumnya dipindah
    // ke riwayat lokal perangkat ini, lalu db.attendance dipangkas —
    // push berikutnya membersihkan riwayat + foto dari cloud.
    try {
      const riwayatLokal = bacaRiwayatAbsensiLokal()
      // Hanya data bentuk lama (berfoto / lebih dari satu rekaman per
      // karyawan di DB utama) yang dipindah ke riwayat lokal. Bentuk
      // cloud yang sudah benar (terakhir per karyawan, tanpa foto)
      // TIDAK diserap ke riwayat lokal — kalau diserap, perangkat lain
      // lama-lama menumpuk riwayat padahal harusnya hanya terakhir.
      const perKaryawan = {}
      for (const a of attMentah) perKaryawan[String(a?.employeeId ?? a?.empId)] = (perKaryawan[String(a?.employeeId ?? a?.empId)] || 0) + 1
      const bentukLama = attMentah.some(a => a?.photoIn || a?.photoOut) || Object.values(perKaryawan).some(n => n > 1)
      // Retensi 3 bulan kalender (2027-01-02): gabungAbsensi membuang
      // rekaman bulan kedaluwarsa dari riwayat lokal (+foto) dan bentuk
      // lama DB utama; penanda retensi dicatat supaya salinan perangkat
      // lain ikut terhapus dan tidak bangkit lagi saat sinkron. Rekap
      // bulan kedaluwarsa dibuang gabungRekapAbsensi di bawah, rekaman
      // terakhir cloud kedaluwarsa dibuang absensiTerakhirCloud.
      const penandaRetensi = penandaRetensiAbsensi([...riwayatLokal, ...attMentah])
      if (penandaRetensi.length) {
        db.deletedAttendance = gabungPenandaAbsensi(db.deletedAttendance, penandaRetensi)
        db._absensiDimigrasi = true
      }
      // Rekap/terakhir-cloud bulan kedaluwarsa sudah dibuang migrate();
      // tandai supaya hasil prune tersimpan + terdorong ke cloud walau
      // tidak ada perubahan lain (cloud ikut bersih, bukan cuma tampilan).
      if ((Array.isArray(parsed?.attendanceRekap) && parsed.attendanceRekap.some(r => bulanKedaluwarsaAbsensi(r?.bulan)))
        || attMentah.some(a => penandaRetensi.some(t => String(t.id) === String(a?.id))))
        db._absensiDimigrasi = true
      const riwayat = gabungAbsensi(riwayatLokal, bentukLama ? attMentah : [], db.deletedAttendance)
      buangFotoAbsensiLama(riwayat)
      if (JSON.stringify(riwayat) !== JSON.stringify(riwayatLokal)) tulisRiwayatAbsensiLokal(riwayat)
      const cloud = absensiTerakhirCloud(gabungAbsensi(riwayat, db.attendance, db.deletedAttendance), db.deletedAttendance)
      if (JSON.stringify(cloud) !== JSON.stringify(db.attendance || [])) {
        db.attendance = cloud
        db._absensiDimigrasi = true
      }
      // Rekap bulanan angka saja (2026-12-28): dihitung dari riwayat
      // lokal perangkat ini (perangkat asal) dan digabung dengan rekap
      // cloud yang sudah ada (angka terbesar menang), supaya slip gaji
      // benar dibuka dari perangkat mana pun. Tanpa foto/tanggal harian.
      const rekap = gabungRekapAbsensi(db.attendanceRekap, hitungRekapBulanan(riwayat, {
        schedules: db.tk_schedules || null,
        rules: db.tk_overtime_rules || null,
        penandaTerhapus: db.deletedAttendance,
      }))
      if (JSON.stringify(rekap) !== JSON.stringify(db.attendanceRekap || [])) {
        db.attendanceRekap = rekap
        db._absensiDimigrasi = true
      }
    } catch {}
    // Kunci lokal lama lain yang isinya data toko (pengajuan izin/cuti,
    // tarif gaji per jabatan) sekali jalan masuk DB utama supaya ikut
    // sinkron cloud juga ("semua ikut cloud", 2026-12-28).
    try {
      for (const key of ['tk_leaves', 'tk_salaries']) {
        const rawLama = localStorage.getItem(key)
        if (rawLama == null) continue
        let lama = null
        try { lama = JSON.parse(rawLama) } catch { /* korup: buang */ }
        if (Array.isArray(lama)) {
          const byId = new Map((Array.isArray(db[key]) ? db[key] : []).filter(r => r?.id != null).map(r => [String(r.id), r]))
          for (const r of lama) if (r?.id != null && !byId.has(String(r.id))) byId.set(String(r.id), r)
          db[key] = [...byId.values()]
        } else if (lama && typeof lama === 'object') {
          db[key] = { ...lama, ...(db[key] && typeof db[key] === 'object' ? db[key] : {}) }
        }
        localStorage.removeItem(key)
        db._absensiDimigrasi = true
      }
    } catch {}
    // Retensi 3 bulan semua data riwayat/transaksi (2027-01-02,
    // pilihan A): prune saat buka — dokumen tertutup kedaluwarsa
    // dihapus + dilipat saldonya, dokumen terbuka/master selamat.
    // Hasil prune disimpan + terdorong sekali supaya cloud ikut
    // bersih (server menegakkan aturan yang sama pada push/pull).
    let dbAkhir = db
    try {
      const hasil = pruneRetensiDb(db)
      if (hasil.berubah) { dbAkhir = hasil.db; dbAkhir._absensiDimigrasi = true }
    } catch {}
    // Dummy lama yang dibersihkan migrate disimpan permanen + terdorong
    // ke cloud lewat saveDB, supaya tidak muncul lagi di perangkat lain.
    if (dbAkhir._dummyDibersihkan || dbAkhir._absensiDimigrasi) {
      delete dbAkhir._dummyDibersihkan; delete dbAkhir._absensiDimigrasi
      try { saveDB(dbAkhir) } catch {}
    }
    return dbAkhir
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
  // Absensi bentuk kanonis (employeeId/checkIn/checkOut) + penanda
  // terhapus selalu array; rekaman terhapus tidak ditampilkan lagi.
  if (!Array.isArray(db.deletedAttendance)) db.deletedAttendance = []
  db.deletedAttendance = gabungPenandaAbsensi(db.deletedAttendance)
  // db.attendance = bentuk cloud saja: terakhir per karyawan, tanpa foto.
  db.attendance = absensiTerakhirCloud(db.attendance, db.deletedAttendance)
  db.attendance.forEach(normalkanRekamanAbsensi)
  // Rekap bulanan: hanya baris angka sah yang dipertahankan.
  db.attendanceRekap = bersihkanRekapAbsensi(db.attendanceRekap)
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
  // Bersihkan dummy lama (perintah paduka 2026-12-20): HANYA baris yang
  // persis seed lama — produk id p1–p12 dengan nama/foto/deskripsi seed,
  // pelanggan c1–c3 dengan nama seed. Produk/pelanggan asli (id uid dari
  // form, atau seed yang sudah diubah namanya admin) tidak disentuh.
  // Penanda deletedProducts membuat dummy tidak hidup lagi dari cloud.
  const DUMMY_NAMA = { p1: 'Kopi Arabika 250g', p2: 'Teh Melati', p3: 'Cokelat Timur', p4: 'Kacang Garing', p5: 'Beras Premium 5kg', p6: 'Minyak Goreng 1L' }
  // Nama persis seed, ATAU foto+deskripsi seed sekaligus (p7–p12). Foto
  // saja tidak cukup: migrate lama mem-backfill foto seed ke produk yang
  // mungkin sudah diubah admin jadi produk asli.
  const dummyProduk = pr => pr && /^p([1-9]|1[0-2])$/.test(String(pr.id)) &&
    (DUMMY_NAMA[pr.id] === pr.name ||
     (/^p(7|8|9|1[0-2])$/.test(String(pr.id)) && productPhotos[pr.id] === pr.photo &&
      (productDescriptions[pr.id] === pr.description || productDescriptionsEn[pr.id] === pr.descriptionEn)))
  const dummyDitemukan = db.products.filter(dummyProduk)
  if (dummyDitemukan.length) {
    const penanda = new Map((Array.isArray(db.deletedProducts) ? db.deletedProducts : []).filter(e => e?.id != null).map(e => [String(e.id), e]))
    dummyDitemukan.forEach(pr => penanda.set(String(pr.id), { id: pr.id, name: pr.name, at: new Date().toISOString() }))
    db.deletedProducts = [...penanda.values()]
    db.products = db.products.filter(pr => !dummyProduk(pr))
    db._dummyDibersihkan = true
  }
  const DUMMY_PELANGGAN = { c1: 'Budi Santoso', c2: 'PT Maju Jaya', c3: 'Toko Sinar' }
  const pelangganSebelum = db.customers.length
  db.customers = db.customers.filter(c => !(c && DUMMY_PELANGGAN[c.id] === c.name))
  if (db.customers.length !== pelangganSebelum) db._dummyDibersihkan = true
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
  // URL Web App GAS lama tidak dipakai lagi di React (Sheets hanya GAS).
  if (db.settings) delete db.settings.gasUrl
  // photoUrl Drive lama dibuang: foto React hanya data URL di DB toko.
  db.products?.forEach(pr => { if (pr) delete pr.photoUrl })
  if (!Array.isArray(db.tables)) db.tables = structuredClone(seed.tables)
  if (!Array.isArray(db.settings.roles)) db.settings.roles = ['Kasir','Crew','Gudang','Admin Gudang','Manager']
  // Role Crew + Admin Gudang (2027-01-02) selalu tersedia untuk
  // ditetapkan admin, walau daftar peran lama belum memuatnya.
  // Gudang lama TIDAK diubah jadi Admin Gudang di sini.
  for (const r of ['Crew', 'Admin Gudang']) {
    if (!db.settings.roles.some(x => String(x).trim().toLowerCase() === r.toLowerCase()))
      db.settings.roles = [...db.settings.roles, r]
  }
  db.products?.forEach(p => {
    if (p.discount == null) p.discount = 0
    if (p.minStock == null) p.minStock = 5
    // Cafe/Restaurant tanpa stok: stok/min/rak/cabang selalu 0/kosong,
    // modal per porsi dipertahankan (buyPrice disamakan untuk jalur
    // lama). Produk lama tanpa penanda tidak disentuh (berstok).
    if (tanpaStok(p)) {
      p.trackStock = false; p.stockMode = 'tanpa-stok'
      const modal = Math.max(0, Number(p.modalPerPorsi ?? p.buyPrice ?? p.cost) || 0)
      if (modal > 0) { p.modalPerPorsi = modal; p.buyPrice = modal }
      p.stock = 0; p.minStock = 0; p.branchStock = {}
      delete p.damagedStock; delete p.damagedBranchStock
    }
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
      if (tanpaStok(p)) p.variants = p.variants.map(v => {
        const modalV = Math.max(0, Number(v.modalPerPorsi ?? v.buyPrice) || 0)
        const { damagedStock: _d, damagedBranchStock: _db, ...sisa } = v
        return { ...sisa, stock: 0, branchStock: {}, ...(modalV > 0 ? { modalPerPorsi: modalV, buyPrice: modalV } : {}) }
      })
      if (p.variants.length) p.stock = tanpaStok(p) ? 0 : p.variants.reduce((sum, v) => sum + v.stock, 0)
      else delete p.variants
    }
    // Stok per rak (2026-11-30): produk lama tanpa racks -> satu rak
    // "Rak Utama" berisi seluruh stok. Rak yang sudah ada hanya dibersihkan
    // strukturnya (nama ganda digabung); jumlahnya TIDAK diubah di sini —
    // bila jumlah rak != stok, itu drift dan ditampilkan di Inventori.
    p.racks = normalizeRacks(p)
  })
  // Produk terhapus tidak hidup lagi dari data lama/cloud (penanda
  // deletedProducts, pola sama dengan deletedEmployees).
  if (Array.isArray(db.deletedProducts) && db.deletedProducts.length) {
    const terhapus = new Set(db.deletedProducts.filter(e => e?.id != null).map(e => String(e.id)))
    db.products = db.products.filter(pr => !terhapus.has(String(pr?.id)))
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