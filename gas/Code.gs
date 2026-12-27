// Code.gs — konfigurasi + entry doGet/doPost (dipecah dari Code.gs tunggal 2026-11-30).
// Semua deklarasi top-level (var) ada di sini; fungsi-fungsi lain di file .gs terpisah.
// Tanpa perubahan logika. Di Apps Script V8, var top-level bersifat global antar-file
// (const/let top-level hanya berlaku di file-nya sendiri) — karena itu const diubah jadi var.

/**
 * TOKO KITA — Backend Google Apps Script (Backend RINGAN: modul Marketing /
 * Produksi-Manufaktur / Armada / Proyek-Timesheet / Helpdesk / Supply Chain
 * dicopot; kampanye, leads & keranjang terbengkalai dicopot. Kupon, gift card
 * & poin loyalitas DIKEMBALIKAN sebagai bagian kasir (restore-b 2026-12-11).
 * Database = Supabase di React; foto di Google Drive.)
 * ==========================================================================
 * SATU file backend: Google Sheet = database, Google Drive = file (foto).
 * Dipakai dua jalur:
 *   1. Web App HTTP  -> doGet/doPost (dipakai sinkron React gas-adapter.js
 *      dan halaman HTML GAS via google.script.run).
 *   2. google.script.run dari halaman HTML GAS -> fungsi gas*() di bawah.
 *
 * KONTRAK YANG TIDAK BOLEH RUSAK (lihat src/lib/gas-adapter.js):
 *   - GET  ?action=ping            -> { ok:true, app, time }  (TERBUKA, uji koneksi)
 *   - GET  ?action=all&token=...   -> { produk:[...], transaksi:[...], ... }
 *        WAJIB token sesi ADMIN (N1, 2026-11-29): tanpa token / token
 *        pegawai / token kedaluwarsa -> { ok:false, code:'UNAUTHORIZED'/
 *        'FORBIDDEN', error } dan TIDAK ADA baris yang keluar.
 *   - GET  ?action=<nama-sheet>&token=... -> { <sheet>:[...] } (sama: wajib token admin)
 *   - POST { action:'login', pin } -> { ok, token, role:'admin', expiresAt }
 *        (login admin HTTP untuk aplikasi React; throttle 5x -> 5 menit
 *        dari loginAdmin berlaku; PIN 1234 -> { ok:false, mustChangePin:true }).
 *   - POST { table, row, token }   -> tambah 1 baris (WAJIB token admin)
 *   - POST { action:'replace', table, rows, token } -> GANTI seluruh isi
 *        sheet (WAJIB token admin)
 *   - Web App GAS SELALU menjawab HTTP 200 (keterbatasan ContentService):
 *     penolakan auth dibaca dari field `code` di badan JSON, BUKAN dari
 *     status HTTP. Adapter WAJIB memeriksa `data.code` / `data.ok`.
 *   - gasAll(TOKEN) / gasGet(table, TOKEN) -> objek semua sheet / satu
 *     sheet (bentuk sama spt all()). Token WAJIB sejak perbaikan F1
 *     toko-ringan-1 (2026-12-11): tanpa token / token palsu / kedaluwarsa /
 *     peran lain -> { ok:false, error }; toko publik memakai
 *     gasGetPublicStore() + gasValidateCoupon() yang memang tanpa token.
 *   - 10 sheet sinkron (produk, transaksi, pelanggan, invoice, pegawai,
 *     absen, pemasok, pengeluaran, pembelian, opname): NAMA + KOLOM AWAL
 *     TIDAK BOLEH BERUBAH. Kolom tambahan hanya di AKHIR daftar kolom.
 *     Kolom yang hanya ada di GAS (tidak ada di DB React) BISA terhapus
 *     saat sinkron 'replace' dari React — lihat SKEMA-SHEETS.md.
 *
 * KEAMANAN (temuan spek G1/G3/G5/G6):
 *   - PIN TIDAK PERNAH plaintext: hash SHA-256(salt + ":" + pin) via
 *     Utilities.computeDigest; salt di ScriptProperties (bukan di Sheet).
 *   - PIN default 1234 TIDAK membuat sesi — wajib ganti dulu. Bila pegawai
 *     wajib ganti PIN, login mengembalikan changeToken 10 menit sekali pakai
 *     (sheet tk_pin_change_tokens, hanya hash yang disimpan) khusus untuk
 *     changePegawaiPin pegawai itu — bukan sesi.
 *   - API generik gasSave/gasDelete/gasReplace WAJIB token (argumen pertama)
 *     + aturan peran per tabel (API-SERVER.md §2); hanya admin/pegawai yang
 *     boleh menulis lewat API generik (portal pelanggan dihapus 2026-12-12).
 *   - gasGet/gasAll menyaring per peran: hash PIN pegawai (pin/credId) hanya
 *     keluar untuk token admin; klaim/absen/cuti/gaji pegawai hanya baris
 *     miliknya; hanya token admin/pegawai yang diterima.
 *   - HTTP (N1, 2026-11-29): doGet ?action=all / ?action=<sheet> dan SEMUA
 *     mutasi doPost (replace + append) WAJIB token sesi ADMIN; ?action=ping
 *     tetap terbuka. Token diperoleh via doPost {action:'login', pin}.
 *     gasUploadDrive WAJIB token (argumen pertama) sejak perbaikan F4
 *     toko-ringan-1 (2026-12-11): admin/pegawai boleh mengunggah, tapi
 *     sharePublic=true hanya berlaku untuk admin; selfie absensi &
 *     kwitansi tetap PRIVAT (tidak di-sharing). Aksi doPost 'upload'
 *     (WAJIB token sesi ADMIN, seperti mutasi lain) khusus foto produk —
 *     aksi inilah yang memanggil gasUploadDrive(TOKEN, ..., sharePublic=true)
 *     dan mengembalikan URL gambar LANGSUNG (thumbnail Drive) untuk disimpan
 *     di kolom produk.photoUrl. Hanya file lewat aksi 'upload' yang
 *     di-sharing "siapa pun yang punya link bisa lihat", supaya <img> toko
 *     online/kasir bisa memuatnya tanpa login Google.
 *     Mime gambar (ALLOWED_IMAGE_MIME_) + maks 2 MB diperiksa di doPost
 *     'upload' DAN di dalam gasUploadDrive sendiri, jadi pemanggil
 *     google.script.run langsung ikut terjaga.
 *     Kolom produk.photoUrl ditambahkan di AKHIR SHEETS.produk (kolom awal
 *     beku tidak berubah; ensureSheets_ menambahkan kolom baru ke sheet
 *     lama). Data URL foto (p.photo) TIDAK PERNAH jadi kolom Sheets —
 *     satu sel Sheets maks 50.000 karakter; photoUrl (teks pendek) yang
 *     ikut sinkron. Lihat API-SERVER.md §1 "Sisa yang belum digembok".
 *     Kolom produk.racks (2026-11-30, JSON array [{name, qty}], stok per
 *     rak) juga di AKHIR, setelah photoUrl; sel kosong = tanpa rak;
 *     JSON rusak dibiarkan sebagai string oleh readSheet_ dan dibaca
 *     sebagai tanpa rak oleh adapter React.
 *   - Jurnal HANYA lewat postJournal_ (validasi debit=kredit, akun aktif di CoA).
 *   - Throttle server-side: 5 gagal -> kunci 5 menit (sheet tk_login_attempts).
 *   - Sesi 12 jam, token acak, yang disimpan hanya HASH token (sheet tk_sessions).
 *   - Halaman hanya boleh simpan token di variabel JS memori (bukan localStorage).
 *   - Jurnal HANYA lewat postJournal_ (validasi debit=kredit, akun aktif di CoA).
 *   - Nomor dokumen HANYA dari sheet counters + LockService (bukan jumlah baris+1).
 *   - Aksi multi-tulis (checkout POS, terima PO, MO, bayar klaim, ...) SATU call
 *     server + LockService (withLock_).
 *   - Absensi: SATU tabel saja, sheet `absen` (bentuk rekaman disatukan G5 §2).
 *     Verifikasi wajah (2026-11-29, cerminkan project utama): deskriptor 128
 *     angka di sheet `tk_wajah` (BUKAN foto mentah); absen menyimpan
 *     method:'wajah', faceDistance/faceMatch (+ ...Out); percobaan yang
 *     wajahnya tidak cocok DITOLAK dan dicatat status 'verifikasi' dengan
 *     needsReview:true untuk diperiksa manual admin (gasCatatVerifikasiGagal).
 *     Sheet tk_wajah SENSITIF: tidak keluar lewat ?action=all/gasAll/gasGet
 *     maupun API generik — hanya gasSimpanWajah/gasAmbilWajah/gasWajahTerdaftar/
 *     gasHapusWajah (token + peran). Face-api dimuat di browser dari CDN
 *     jsDelivr (library + model); pencocokan Euclidean < 0,6 di browser.
 *   - WebAuthn/fingerprint TIDAK ADA di GAS (lihat G5 §12) — dan sudah
 *     dihapus dari project utama; penggantinya verifikasi wajah di atas.
 *   - Jurnal append-only (tidak ada edit/hapus jurnal); akun CoA yang sudah
 *     terpakai di jurnal tidak bisa dihapus (hanya dinonaktifkan).
 *   - WebAuthn/fingerprint TIDAK ADA di GAS (lihat G5 §12).
 */

var TZ_ = 'Asia/Jakarta';

var SESSION_MS_ = 12 * 60 * 60 * 1000;      // sesi 12 jam

var CHANGE_TOKEN_MS_ = 10 * 60 * 1000;   // token ganti PIN wajib: 10 menit, sekali pakai

var LOCK_MS_ = 5 * 60 * 1000;               // kunci login 5 menit

var MAX_LOGIN_ATTEMPTS_ = 5;

var PPN_RATE_ = 0.11;

var DRIVE_FOLDER_ = 'Toko Kita';

// Mime gambar yang boleh diunggah lewat aksi HTTP 'upload' (foto produk) —
// sama seperti batas di src/lib/productPhoto.js (PNG/JPG/WebP/SVG).
var ALLOWED_IMAGE_MIME_ = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];


/* ------------------------------------------------------------------ */
/* SHEETS — daftar lengkap sheet + kolom.                              */
/* Aturan: 10 sheet sinkron kolom AWAL-nya beku (kontrak gas-adapter);  */
/* kolom tambahan hanya BOLEH di akhir. Sheet baru bebas.               */
/* ------------------------------------------------------------------ */
var SHEETS = {
  // --- 10 sheet sinkron gas-adapter.js (kolom awal BEKU) ---
  produk:      ['id','name','emoji','price','stock','minStock','discount','barcode','code','sku','buyPrice','cost','photoUrl','racks','variants','damagedStock'],
  transaksi:   ['id','date','items','sub','disc','tax','total','method','customerId','customerName','cashier','sessionId','hpp','payLater','couponCode','couponDiscount','loyaltyDiscount','loyaltyPointsUsed','loyaltyEarned','giftCardCode','giftCardUsed','status','onlineOrderId','shippingCost'],
  pelanggan:   ['id','name','phone','note','email','pricelistId'],
  invoice:     ['id','customerId','date','due','total','status','number','customer','desc','at','dueDate','paidAmount','isDP','journalId','journalPosted','salesOrderId','source','payments','lines','subtotal','tax','dpAmount'],
  pegawai:     ['id','name','role','pin','username','department','hireDate','contractType','baseSalary','allowance','phone','address','active','mustChangePin'],
  absen:       ['id','employeeId','name','in','out','status','latIn','lngIn','distIn','photoIn','photoOut','date','checkIn','checkOut','note','lateMinutes','latOut','lngOut','distOut','method','faceDistance','faceMatch','faceDistanceOut','faceMatchOut','needsReview'],
  pemasok:     ['id','name','phone','item','contactPerson','email','address','paymentTerms','paymentTermDays','notes'],
  pengeluaran: ['id','date','category','note','amount','desc','cat','at','source','journalId','expenseAccount'],
  pembelian:   ['id','supplierId','date','items','total','status','isDropship','salesOrderId','rfqId','notes'],
  opname:      ['id','date','productId','productName','systemStock','physicalStock','diff','status','zone','warehouse','location','lotId'],
  // --- Sudah ada sebelumnya (bukan sinkron gas-adapter) ---
  izin:        ['id','employeeId','tanggal','jenis','status','type','startDate','endDate','days','reason','decidedAt','decidedBy'],
  gaji:        ['id','employeeId','bulan','jumlah','base','allowance','otHours','otPay','lateFine','bonus','potonganLain','total','hadir','telat','izinHari'],
  website:     ['id','title','subtitle','status','storeName','contactPhone','openingHours','heroTitle','heroSubtitle','heroImageUrl','promoBanner','promoBannerActive','featuredProductIds','couriers','isOnlineStoreActive','seoTitle','seoDescription'],
  // --- Sistem ---
  settings:    ['key','value'],
  counters:    ['prefix','value','updatedAt'],
  tk_sessions: ['tokenHash','role','employeeId','username','loginAt','expiresAt'],
  tk_pin_change_tokens: ['tokenHash','employeeId','expiresAt','createdAt'],
  tk_login_attempts: ['key','failCount','lockedUntil'],
  // --- Keuangan (G3) ---
  tk_coa:      ['code','name','type','active'],
  tk_journal:  ['id','date','memo','ref','source','lines','createdAt'],
  tk_ar_followups:   ['id','invoiceId','customer','date','method','note','nextDate'],
  tk_expense_claims: ['id','employeeId','date','desc','amount','note','status','createdAt','decidedAt','paidAt'],
  // --- Penjualan & kasir (G1) ---
  tk_quotations:  ['id','number','customerId','customerName','pricelistId','date','validUntil','lines','subtotal','tax','total','status','salesOrderId','createdAt'],
  tk_sales_orders:['id','number','customerId','customerName','date','lines','subtotal','tax','total','status','dpAmount','source','quotationId','deliveryStatus','dropship','invoiceId','deliveredQty','dropshipDelivered','dropshipReceiptId'],
  tk_deliveries:  ['id','number','salesOrderId','salesOrderNumber','customerId','customerName','date','lines','status','note'],
  tk_pricelists:  ['id','name','adjustment'],
  tk_pos_sessions:['id','cashier','openedAt','closedAt','openingCash','cashSales','nonCashSales','totalSales','txCount','cashReturns','status','closingCash','expectedCash','difference'],
  tk_pos_returns: ['id','txId','customerId','customerName','items','total','hpp','reason','cashier','method','date'],
  tk_coupons:     ['id','code','type','value','minPurchase','expiresAt','usageLimit','usedCount','active','createdAt','validFrom'],
  tk_gift_cards:  ['id','code','balance','createdAt'],
  tk_loyalty:     ['customerId','customerName','points','updatedAt'],
  tk_held_orders: ['id','items','customerId','customerName','note','createdAt'],
  tk_pos_receivables: ['id','txId','customerId','customerName','total','paid','status','cashier','createdAt','paidAt'],
  tk_payments:    ['id','txId','method','paid','tendered','change'],
  tk_online_orders: ['id','number','customerName','phone','address','items','subtotal','discount','couponCode','shippingCost','courierId','courierName','total','paymentMethod','status','resi','stockApplied','txId','paidAt','shippedAt','completedAt','cancelledAt','salesOrderCreated','createdAt'],
  tk_bundles:     ['id','name','price','items','stock'],
  // --- Inventori, produksi & pembelian (G2) ---
  tk_warehouses:  ['id','name','code','address','active'],
  tk_locations:   ['id','warehouseId','name','code'],
  tk_lots:        ['id','productId','lotNumber','serialNumber','qty','expiryDate','warehouseId','locationId'],
  tk_reorder_rules:       ['id','productId','minQty','reorderQty','supplierId'],
  tk_reorder_suggestions: ['id','productId','productName','currentStock','minQty','suggestedQty','supplierId','supplierName','date','status'],
  tk_stock_moves: ['id','date','productId','productName','qty','type','ref','from','to','lot','user'],
  tk_rfqs:        ['id','date','sentDate','status','supplierIds','items','quotes','notes'],
  tk_receipts:    ['id','poId','supplierId','date','items','total','isDropship','salesOrderId','note'],
  tk_vendor_bills:['id','poId','supplierId','date','dueDate','items','subtotal','ppn','total','payments','note'],
  tk_supplier_prices: ['id','supplierId','productId','price','minQty','validUntil','createdAt'],
  // --- HR & karyawan (G5) ---
  tk_contracts:   ['id','employeeId','type','startDate','endDate','baseSalary','allowance','status','createdAt'],
  tk_leaves:      ['id','employeeId','type','startDate','endDate','days','reason','status','createdAt','decidedAt','decidedBy'],
  tk_leave_balances: ['employeeId','year','totalDays','usedDays','remainingDays'],
  // Wajah pegawai (verifikasi absensi, cerminkan employees[].faceDescriptor
  // project utama): deskriptor 128 angka sebagai JSON; BUKAN foto mentah.
  // Sheet ini SENSITIF (lihat SENSITIVE_SHEETS) — jangan keluarkan lewat
  // jalur generik; hanya fungsi gas*Wajah* di bawah yang boleh membacanya.
  tk_wajah:      ['employeeId','descriptor','updatedAt'],
  tk_salaries:    ['id','role','rate'],
  tk_shifts:      ['id','name','start','end','days'],
  tk_shift_assignments: ['id','employeeId','shiftId','weekStart'],
  // --- Pelanggan & pemasaran (G4) ---
  tk_product_images: ['productId','fileId','url','createdAt'],
  // --- Modul sistem (G6) ---
  tk_audit_log:   ['id','at','user','role','action','entity','entityId','detail']
};


// 10 sheet yang disinkron gas-adapter.js (src/lib/gas-adapter.js SHEET_TO_DB).
var SYNC_SHEETS = ['produk','transaksi','pelanggan','invoice','pegawai','absen','pemasok','pengeluaran','pembelian','opname'];


// Sheet sensitif: TIDAK PERNAH keluar lewat gasAll()/gasGet()/?action= dan
// TIDAK BISA ditulis lewat API generik (hanya fungsi server internal).
var SENSITIVE_SHEETS = ['counters','tk_sessions','tk_pin_change_tokens','tk_login_attempts','tk_wajah'];


// Kolom yang di Sheet tersimpan sebagai string JSON (dibaca kembali jadi objek).
var JSON_COLUMNS = {
  produk: ['racks','variants'],
  transaksi: ['items'],
  pembelian: ['items'],
  invoice: ['payments','lines'],
  website: ['featuredProductIds','couriers'],
  tk_quotations: ['lines'],
  tk_sales_orders: ['lines','deliveredQty'],
  tk_deliveries: ['lines'],
  tk_pos_returns: ['items'],
  tk_held_orders: ['items'],
  tk_online_orders: ['items'],
  tk_journal: ['lines'],
  tk_rfqs: ['supplierIds','items','quotes'],
  tk_receipts: ['items'],
  tk_vendor_bills: ['items','payments'],
  tk_shifts: ['days'],
  tk_bundles: ['items'],
  tk_wajah: ['descriptor']
};


// CoA bawaan — 14 akun (G3 §0.2). Akun baru boleh ditambah user.
var COA_DEFAULT = [
  ['1100','Kas','aset'], ['1110','Bank','aset'], ['1200','Piutang Usaha','aset'],
  ['1300','Persediaan','aset'], ['1400','Uang Muka Diterima','kewajiban'],
  ['2100','Hutang Usaha','kewajiban'], ['2200','PPN Keluaran','kewajiban'],
  ['2210','PPN Masukan','aset'], ['3100','Modal','modal'],
  ['4100','Pendapatan Penjualan','pendapatan'], ['4200','Pendapatan Jasa','pendapatan'],
  ['5100','HPP','beban'], ['5200','Beban Operasional','beban'], ['5220','Beban Barang Rusak','beban'], ['5300','Beban Gaji','beban']
];

var COA_TYPES = ['aset','kewajiban','modal','pendapatan','beban'];


// Peta slug ?page= -> file HTML. Pengecualian lama dipertahankan; sisanya
// mengikuti konvensi: kapital tiap bagian yang dipisah hyphen.
// Slug halaman yang dihapus 2026-12-12: doGet MENOLAK, bukan menyajikan
// Index — slugToFile_ akan memetakan konvensi PascalCase bila tidak dicegat.
var REMOVED_PAGES = ['portal-pelanggan','outlet','rekrutmen','sales',
  'rekonsiliasi-bank','kontrak','jadwal-shift'];


var PAGE_MAP = {
  index: 'Index', admin: 'Admin', pos: 'Pos', absen: 'Absen',
  inventori: 'Inventori', opname: 'Opname', dashboard: 'Dashboard', login: 'Login',
  kupon: 'Kupon',
  // Toko online disembunyikan: rute lama jatuh ke Beranda. Wajib eksplisit —
  // tanpa ini slugToFile_ memetakan PascalCase (website->Website,
  // pesanan-online->PesananOnline) dan halamannya tetap terbuka di live.
  // File + data + API toko online tetap ada.
  website: 'Index', store: 'Index', belanja: 'Index',
  'pesanan-online': 'Index', storefront: 'Index',
  pegawai: 'Pegawai', hr: 'Hr',
  'izin-cuti': 'IzinCuti',
  izin: 'KaryawanIzin', 'slip-gaji': 'SlipGaji', gaji: 'SlipGaji',
  'karyawan-absen': 'KaryawanAbsen', 'karyawan-riwayat': 'KaryawanRiwayat',
  'karyawan-izin': 'KaryawanIzin', 'karyawan-gaji': 'KaryawanGaji',
  'karyawan-profil': 'KaryawanProfil', 'karyawan-pos': 'KaryawanPos',
  'karyawan-klaim': 'KaryawanKlaim',
  riwayat: 'KaryawanRiwayat', profil: 'KaryawanProfil',
  invoice: 'Invoice', quotation: 'Quotation', 'sales-order': 'SalesOrder',
  delivery: 'Delivery',
  gudang: 'Gudang', lot: 'Lot', 'jejak-stok': 'JejakStok',
  'stock-opname': 'StockOpname', pembelian: 'Pembelian', pemasok: 'Pemasok', keuangan: 'Keuangan', akuntansi: 'Akuntansi',
  'laporan-keuangan': 'LaporanKeuangan', 'aging-piutang': 'AgingPiutang',
  pengeluaran: 'Pengeluaran',
  'klaim-pengeluaran': 'KlaimPengeluaran', klaim: 'KlaimPengeluaran',
  laporan: 'Laporan', pelanggan: 'Pelanggan',
  'api-lokal': 'ApiLokal', 'jejak-audit': 'JejakAudit', pengaturan: 'Pengaturan'
};


/* ------------------------------------------------------------------ */
/* Lock — SATU lock per eksekusi; withLock_ boleh dipanggil bersarang  */
/* (flag LOCK_HELD_ mencegah deadlock saat helper ikut mengunci).       */
/* ------------------------------------------------------------------ */
var LOCK_HELD_ = false;


// Tabel yang boleh dibaca/ditulis lewat jalur HTTP generik & API generik.
// = semua sheet KECUALI yang sensitif (counters/sesi/throttle).
var TABLES_FOR_POST = Object.keys(SHEETS).filter(function (k) {
  return SENSITIVE_SHEETS.indexOf(k) === -1;
});


// Tabel yang boleh ditulis lewat API generik oleh peran pegawai
// (putaran 2 — lihat API-SERVER.md §2). Admin: semua tabel non-sensitif.
// Kupon & gift card HANYA admin (karyawan murni, 2026-12-11): pegawai tidak
// boleh menulis tk_coupons/tk_gift_cards; pemakaian kupon saat checkout
// tetap jalan lewat gasPosCheckout/gasStoreCheckout (server-side).
var GENERIC_WRITE_TABLES_PEGAWAI_ = ['tk_held_orders'];


/* ------------------------------------------------------------------ */
/* Keuangan: pengeluaran, buku kas, klaim, rekonsiliasi bank (G3).     */
/* ------------------------------------------------------------------ */
var EXPENSE_ACCOUNT_BY_CATEGORY = {
  'Gaji': '5300', 'Sewa': '5200', 'Listrik & Air': '5200', 'Transport': '5200',
  'Bahan baku': '5100', 'Lain-lain': '5200'
};


function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}


// String JSON aman disuntikkan ke <script> halaman lewat <?!= ... ?>:
// JSON.stringify + escape '<' agar tidak bisa menutup tag script.
function jsonStr_(v) {
  return JSON.stringify(String(v || '')).replace(/</g, '\\u003c');
}


/* ------------------------------------------------------------------ */
/* HTTP entry points + API generik (google.script.run)                 */
/* ------------------------------------------------------------------ */

// Guard HTTP (N1, 2026-11-29): jalur baca/tulis HTTP untuk sinkron hanya
// boleh dipakai pemegang token sesi ADMIN. Sinkron (tarik semua sheet +
// replace per tabel) adalah operasi admin — token pegawai ditolak
// dengan FORBIDDEN, token hilang/kedaluwarsa dengan UNAUTHORIZED.
// Kembalikan { ok:false, code, error } — Web App GAS selalu HTTP 200, jadi
// pemanggil WAJIB membaca field `code`, bukan status HTTP.
function requireHttpAdmin_(token) {
  const s = validateSession_(token);
  if (!s) return { ok: false, code: 'UNAUTHORIZED',
    error: 'Sesi Google Sheets tidak valid atau sudah kedaluwarsa. Login ulang dengan PIN admin di Pengaturan aplikasi.' };
  if (s.role !== 'admin') return { ok: false, code: 'FORBIDDEN',
    error: 'Sinkron Google Sheets hanya boleh dipakai admin (peran ' + s.role + ' ditolak).' };
  return { ok: true, session: s };
}


function doGet(e) {
  try {
    const params = e && e.parameter ? e.parameter : {};
    const page = (params.page || 'index').toLowerCase();
    const action = params.action || '';

    if (REMOVED_PAGES.indexOf(page) !== -1) {
      return HtmlService.createHtmlOutput('<h3>Halaman tidak tersedia.</h3>'
        + '<p>Modul ini dihapus dari Toko-Kita Ringan.</p>');
    }

    if (action === 'ping') return json_({ ok: true, app: 'Toko Kita', time: new Date().toISOString() });
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    // toko-ringan-4: halaman HTML biasa tidak lagi menjalankan ensureSheets_
    // (biaya sekitar 340 panggilan per load di state segar). Jalur ?action=all
    // dan baca 1 sheet tetap memastikan, karena jalur itu membaca sheet
    // langsung di doGet dan wajib jalan walau sheet belum ada.
    if (action === 'all' || TABLES_FOR_POST.indexOf(action) !== -1) ensureSheets_(ss);
    if (action === 'all') {
      // N1: dump semua sheet HANYA untuk token admin — sebelumnya siapa pun
      // yang punya URL bisa membaca semua baris termasuk hash PIN pegawai.
      const auth = requireHttpAdmin_(params.token);
      if (!auth.ok) return json_({ ok: false, code: auth.code, error: auth.error });
      const out = {};
      for (const key of Object.keys(SHEETS)) {
        if (SENSITIVE_SHEETS.indexOf(key) !== -1) continue;
        out[key] = filterRowsForSession_(key, readSheet_(ss, key), auth.session);
      }
      return json_(out);
    }
    if (TABLES_FOR_POST.indexOf(action) !== -1) {
      // N1: baca 1 sheet ikut digembok (alasan sama: baris pegawai memuat
      // hash PIN; tidak ada pemanggil React yang memakai jalur ini tanpa
      // token — syncGas hanya memakai ?action=all).
      const auth = requireHttpAdmin_(params.token);
      if (!auth.ok) return json_({ ok: false, code: auth.code, error: auth.error });
      return json_({ [action]: filterRowsForSession_(action, readSheet_(ss, action), auth.session) });
    }

    // Routing halaman: peta eksplisit -> konvensi PascalCase -> Index
    // bila file tidak ada (jangan error mentah).
    // Halaman disajikan sebagai TEMPLATE agar URL Web App (/exec) bisa
    // disuntikkan ke halaman: di dalam iframe Apps Script, URL relatif
    // '?page=...' ter-resolve ke domain googleusercontent
    // (userCodeAppPanel), BUKAN ke /exec — klik menu membuka alamat itu
    // di tab utama dan google.script.run tidak bisa dipanggil di sana.
    // <base href> + BASE_URL memperbaikinya. Token & slug halaman ikut
    // disuntikkan karena location.search di dalam iframe tidak memuat
    // parameter URL /exec.
    const fileName = slugToFile_(page);
    const baseUrl = ScriptApp.getService().getUrl() || '';
    // Mode bungkus Blogger (2026-12-22): halaman admin GAS ditampilkan
    // di dalam iframe halaman Blogger (?embed=blogger). Login + sesi
    // tetap sepenuhnya di GAS ini — Blogger hanya bungkus tampilan,
    // token tidak pernah lewat tema/halaman Blogger. XFrame ALLOWALL
    // HANYA untuk permintaan embed ini; tanpa embed, perilaku lama
    // (default Apps Script) tidak berubah. Konsekuensi jujur: siapa
    // pun bisa membingkai halaman login ini di situs lain (clickjacking
    // tampilan login) — yang melindungi data tetap PIN + sesi server,
    // sama seperti membuka URL /exec langsung.
    const embed = String(params.embed || '') === 'blogger';
    const servePage_ = function (name) {
      const tpl = HtmlService.createTemplateFromFile(name);
      tpl.baseUrl = baseUrl;
      tpl.baseUrlJson = jsonStr_(baseUrl);
      tpl.urlTokenJson = jsonStr_(params.token || '');
      tpl.urlPageJson = jsonStr_(page);
      tpl.urlEmbedJson = jsonStr_(embed ? 'blogger' : '');
      tpl.embedTarget = embed ? '_parent' : '_top';
      return tpl.evaluate();
    };
    let out;
    try {
      out = servePage_(fileName);
    } catch (err) {
      out = servePage_('Index');
    }
    out.setTitle('Toko Kita — ' + page.toUpperCase())
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
    if (embed) out.setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
    return out;
  } catch (err) {
    return HtmlService.createHtmlOutput('<h3>Error:</h3><pre>' + escHtml_(err.message) + '</pre>');
  }
}


function doPost(e) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheets_(ss);

  // Body bisa datang dari dua jalur:
  //  - HTTP POST ke /exec  -> e.postData.contents berisi JSON.
  //  - google.script.run.doPost({...}) dari halaman HTML GAS -> e sendiri
  //    sudah berupa objek body {table, row} / {action, table, rows}.
  let body = {};
  try {
    body = e && e.postData ? JSON.parse(e.postData.contents) : (e || {});
  } catch (err) {
    return json_({ error: 'Invalid JSON' });
  }

  // N1 (2026-11-29): login admin lewat HTTP — satu-satunya aksi doPost yang
  // TIDAK butuh token (karena justru menghasilkan token). Dipakai aplikasi
  // React (gas-adapter.js loginGas) karena google.script.run tidak tersedia
  // di luar halaman Web App. Throttle + aturan PIN 1234 dari loginAdmin
  // berlaku penuh; PIN tidak pernah disimpan/dikembalikan.
  if (body.action === 'login') {
    if (body.pin === undefined || body.pin === null || String(body.pin) === '') {
      return json_({ ok: false, code: 'UNAUTHORIZED', error: 'PIN admin wajib diisi.' });
    }
    return json_(loginAdmin(body.pin));
  }

  // N1: SEMUA mutasi HTTP wajib token sesi admin (body.token). Sebelumnya
  // siapa pun yang punya URL bisa mengosongkan/menimpa sheet via 'replace'
  // maupun menambah baris via append. Tidak ada halaman HTML GAS yang
  // memanggil doPost (mereka memakai gasSave/gasReplace), jadi tidak ada
  // pemanggil lama yang rusak.
  const httpAuth = requireHttpAdmin_(body.token);
  if (!httpAuth.ok) return json_({ ok: false, code: httpAuth.code, error: httpAuth.error });

  // Aksi tulis massal untuk sinkron dua arah dari aplikasi React
  // (lihat src/lib/gas-adapter.js): ganti SELURUH isi sheet dengan rows.
  // Foto produk ke Drive (2026-11-30): unggah base64/data URL -> Drive,
  // kembalikan URL gambar LANGSUNG untuk disimpan di produk.photoUrl.
  //   - WAJIB token admin (cek requireHttpAdmin_ di atas) — tidak ada
  //     jalur anonim; token pegawai ditolak FORBIDDEN.
  //   - Hanya mime gambar (ALLOWED_IMAGE_MIME_), maks 2 MB (perkiraan
  //     dari panjang base64; sama seperti src/lib/productPhoto.js).
  //   - File di-sharing "siapa pun yang punya link bisa lihat" HANYA di
  //     jalur ini (gasUploadDrive(body.token, ..., true), token admin)
  //     supaya <img> toko online / kasir bisa memuatnya tanpa login
  //     Google; selfie absensi & kwitansi yang lewat gasUploadDrive
  //     tanpa flag tetap privat (sharePublic juga hanya berlaku admin).
  //   - url yang dikembalikan BUKAN /file/d/<id>/view (itu halaman HTML,
  //     <img> tidak akan tampil), melainkan thumbnail Drive yang
  //     mengembalikan bytes gambar langsung.
  if (body.action === 'upload') {
    if (!body.dataBase64 || !body.namaFile) return json_({ ok: false, error: 'Data file dan nama file wajib diisi.' });
    let b64 = String(body.dataBase64);
    let mime = body.mimeType || '';
    const dm = b64.match(/^data:([^;]+);base64,(.*)$/);
    if (dm) { mime = mime || dm[1]; b64 = dm[2]; }
    if (ALLOWED_IMAGE_MIME_.indexOf(mime) === -1) return json_({ ok: false, error: 'File harus gambar PNG, JPG, WebP, atau SVG.' });
    const approxBytes = Math.floor(b64.replace(/\s/g, '').length * 3 / 4);
    if (approxBytes > 2 * 1024 * 1024) return json_({ ok: false, error: 'File terlalu besar (maks 2 MB).' });
    const up = gasUploadDrive(body.token, b64, body.namaFile, mime, true);
    if (!up.ok) return json_(up);
    return json_({ ok: true, fileId: up.fileId,
      url: 'https://drive.google.com/thumbnail?id=' + up.fileId + '&sz=w1000',
      viewUrl: up.url });
  }

  if (body.action === 'replace') {
    if (!body.table || !Array.isArray(body.rows)) return json_({ error: 'Missing table or rows field' });
    if (TABLES_FOR_POST.indexOf(body.table) === -1) return json_({ error: 'Unknown table: ' + body.table });
    // F2 (toko-ringan-1): samakan guard gasReplace — jurnal tidak bisa
    // diganti massal (append-only, hanya lewat postJournal_).
    if (body.table === 'tk_journal') return json_({ error: 'Jurnal tidak bisa diganti massal.' });
    // F3 (toko-ringan-1): samakan guard gasReplace — baris pegawai tanpa
    // PIN mempertahankan hash PIN tersimpan (jangan menimpa dengan '').
    if (body.table === 'pegawai') {
      for (const r of body.rows) preservePegawaiPin_(ss, r);
    }
    if (body.table === 'produk') {
      for (const r of body.rows) syncProductVariants_(r);
    }
    replaceSheet_(ss, body.table, body.rows);
    return json_({ ok: true, table: body.table, count: body.rows.length });
  }

  const table = body.table, row = body.row;
  if (!table || !row) return json_({ error: 'Missing table or row field' });
  if (TABLES_FOR_POST.indexOf(table) === -1) return json_({ error: 'Unknown table: ' + table });
  // N3 (toko-ringan-1): samakan guard F2 — jurnal tidak bisa ditulis mentah
  // lewat append generik; hanya lewat postJournal_ (gasSave).
  if (table === 'tk_journal') return json_({ error: 'Jurnal hanya bisa ditulis lewat postJournal_.' });

  if (table === 'produk') syncProductVariants_(row);
  appendRow_(ss, table, row);
  return json_({ ok: true, table: table, id: row.id });
}
