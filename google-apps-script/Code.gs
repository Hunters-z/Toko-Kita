/**
 * TOKO KITA — Backend Google Apps Script (Backend lengkap, ~60 halaman)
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
 *   - gasAll()                     -> objek semua sheet (bentuk sama spt all())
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
 *     + aturan peran per tabel (API-SERVER.md §2); peran portal tidak boleh
 *     menulis lewat API generik dan hanya boleh memakai gasPortalData.
 *   - gasGet/gasAll menyaring per peran: hash PIN pegawai (pin/credId) hanya
 *     keluar untuk token admin; klaim/absen/cuti/gaji pegawai hanya baris
 *     miliknya; peran portal ditolak di gasGet/gasAll.
 *   - HTTP (N1, 2026-11-29): doGet ?action=all / ?action=<sheet> dan SEMUA
 *     mutasi doPost (replace + append) WAJIB token sesi ADMIN; ?action=ping
 *     tetap terbuka. Token diperoleh via doPost {action:'login', pin}.
 *     gasUploadDrive TIDAK diubah perilakunya untuk pemanggil lama: ia
 *     tetap dipanggil lewat google.script.run dari halaman Absen/
 *     KaryawanAbsen yang sudah login di Web App, dan file yang diunggah
 *     lewat jalur itu tetap PRIVAT (tidak di-sharing). Yang baru
 *     (2026-11-30): doPost punya aksi 'upload' (WAJIB token sesi ADMIN,
 *     seperti mutasi lain) khusus foto produk — aksi inilah yang memanggil
 *     gasUploadDrive(..., sharePublic=true) dan mengembalikan URL gambar
 *     LANGSUNG (thumbnail Drive) untuk disimpan di kolom produk.photoUrl.
 *     Hanya file lewat aksi 'upload' yang di-sharing "siapa pun yang punya
 *     link bisa lihat", supaya <img> toko online/kasir bisa memuatnya tanpa
 *     login Google; selfie absensi & kwitansi TIDAK ikut dibuka.
 *     Kolom produk.photoUrl ditambahkan di AKHIR SHEETS.produk (kolom awal
 *     beku tidak berubah; ensureSheets_ menambahkan kolom baru ke sheet
 *     lama). Data URL foto (p.photo) TIDAK PERNAH jadi kolom Sheets —
 *     satu sel Sheets maks 50.000 karakter; photoUrl (teks pendek) yang
 *     ikut sinkron. Lihat API-SERVER.md §1 "Sisa yang belum digembok".
 *     Kolom produk.racks (2026-11-30, JSON array [{name, qty}], stok per
 *     rak) juga di AKHIR, setelah photoUrl; sel kosong = tanpa rak;
 *     JSON rusak dibiarkan sebagai string oleh readSheet_ dan dibaca
 *     sebagai tanpa rak oleh adapter React.
 *     Kolom produk.variants (JSON array [{id,name,sku,price,buyPrice,
 *     stock}], varian ukuran/warna) paling AKHIR setelah racks; sel
 *     kosong = tanpa varian; JSON rusak dibaca sebagai tanpa varian oleh
 *     adapter React. Stok total produk tetap di kolom stock (= gabungan
 *     stok varian).
 *   - Jurnal HANYA lewat postJournal_ (validasi debit=kredit, akun aktif di CoA).
 *   - Throttle server-side: 5 gagal -> kunci 5 menit (sheet tk_login_attempts).
 *   - Sesi 12 jam, token acak, yang disimpan hanya HASH token (sheet tk_sessions).
 *   - Halaman hanya boleh simpan token di variabel JS memori (bukan localStorage).
 *   - Portal pelanggan JANGAN pakai 4 digit terakhir HP: portalPin diatur admin
 *     (sheet tk_portal_pins, hash); kosong = portal nonaktif.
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

const TZ_ = 'Asia/Jakarta';
const SESSION_MS_ = 12 * 60 * 60 * 1000;      // sesi 12 jam
const CHANGE_TOKEN_MS_ = 10 * 60 * 1000;   // token ganti PIN wajib: 10 menit, sekali pakai
const LOCK_MS_ = 5 * 60 * 1000;               // kunci login 5 menit
const MAX_LOGIN_ATTEMPTS_ = 5;
const PPN_RATE_ = 0.11;
const DRIVE_FOLDER_ = 'Toko Kita';
// Mime gambar yang boleh diunggah lewat aksi HTTP 'upload' (foto produk) —
// sama seperti batas di src/lib/productPhoto.js (PNG/JPG/WebP/SVG).
const ALLOWED_IMAGE_MIME_ = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];

/* ------------------------------------------------------------------ */
/* SHEETS — daftar lengkap sheet + kolom.                              */
/* Aturan: 10 sheet sinkron kolom AWAL-nya beku (kontrak gas-adapter);  */
/* kolom tambahan hanya BOLEH di akhir. Sheet baru bebas.               */
/* ------------------------------------------------------------------ */
const SHEETS = {
  // --- 10 sheet sinkron gas-adapter.js (kolom awal BEKU) ---
  produk:      ['id','name','emoji','price','stock','minStock','discount','barcode','code','sku','buyPrice','cost','photoUrl','racks','variants'],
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
  tk_portal_pins:    ['customerId','pinHash','updatedAt'],
  // --- Keuangan (G3) ---
  tk_coa:      ['code','name','type','active'],
  tk_journal:  ['id','date','memo','ref','source','lines','createdAt'],
  tk_ar_followups:   ['id','invoiceId','customer','date','method','note','nextDate'],
  tk_bank_statements:['id','date','desc','debit','credit','importedAt'],
  tk_bank_recon:     ['id','statementId','journalId','matchedAt','amountMatch','adjustment'],
  tk_expense_claims: ['id','employeeId','date','desc','amount','note','status','createdAt','decidedAt','paidAt'],
  // --- Penjualan & kasir (G1) ---
  tk_quotations:  ['id','number','customerId','customerName','pricelistId','date','validUntil','lines','subtotal','tax','total','status','salesOrderId','createdAt'],
  tk_sales_orders:['id','number','customerId','customerName','date','lines','subtotal','tax','total','status','dpAmount','source','quotationId','deliveryStatus','dropship','invoiceId','deliveredQty','dropshipDelivered','dropshipReceiptId'],
  tk_deliveries:  ['id','number','salesOrderId','salesOrderNumber','customerId','customerName','date','lines','status','note'],
  tk_crm_leads:   ['id','name','phone','source','budget','note','stage','campaignId','createdAt'],
  tk_crm_opportunities: ['id','leadId','name','customerName','value','stage','createdAt'],
  tk_crm_activities:    ['id','leadId','opportunityId','type','title','dueDate','done','createdAt'],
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
  tk_abandoned_carts: ['id','customerName','phone','items','subtotal','createdAt','followedUp','followedUpAt'],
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
  tk_boms:        ['id','productId','name','version','active','lines','createdAt','updatedAt'],
  tk_mos:         ['id','code','bomId','productId','productName','qtyPlanned','qtyProduced','dateStart','dateEnd','status','reserved','overhead','components','createdAt','updatedAt','unitCost','totalCost'],
  tk_work_orders: ['id','moId','name','sequence','workCenterId','assignee','status','hoursPlanned','hoursActual','hourlyRate','subcontract','supplierId','subcontractCost','startedAt','finishedAt','createdAt'],
  tk_work_centers:['id','name','capacity','hourlyRate','notes'],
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
  tk_recruitment_jobs:       ['id','title','department','salaryOffer','status','createdAt'],
  tk_recruitment_applicants: ['id','jobId','name','phone','notes','stage','employeeId','createdAt'],
  // --- Pelanggan & pemasaran (G4) ---
  tk_campaigns:   ['id','name','channel','budget','status'],
  tk_campaign_templates: ['id','name','channel','body','createdAt'],
  tk_campaign_queue:     ['id','campaignId','campaignName','channel','recipient','phone','email','message','status','sentAt','sentVia','createdAt'],
  tk_campaign_clicks:    ['code','at'],
  tk_outlets:     ['id','name','address','phone','currency','warehouse'],
  tk_currency_rates: ['currency','rate'],
  tk_product_images: ['productId','fileId','url','createdAt'],
  // --- Modul sistem (G6) ---
  tk_projects:    ['id','name','owner','deadline','status','description','tasks'],
  tk_timesheets:  ['id','projectId','projectName','employeeId','task','date','hours','note'],
  tk_maintenance: ['id','name','location','intervalDays','nextDate','history'],
  tk_repairs:     ['id','item','complaint','customer','cost','status','date'],
  tk_fleet:       ['id','plate','type','year','km','nextService','monthlyCost'],
  tk_helpdesk:    ['id','reporter','title','priority','description','status','date','replies'],
  tk_audit_log:   ['id','at','user','role','action','entity','entityId','detail']
};

// 10 sheet yang disinkron gas-adapter.js (src/lib/gas-adapter.js SHEET_TO_DB).
const SYNC_SHEETS = ['produk','transaksi','pelanggan','invoice','pegawai','absen','pemasok','pengeluaran','pembelian','opname'];

// Sheet sensitif: TIDAK PERNAH keluar lewat gasAll()/gasGet()/?action= dan
// TIDAK BISA ditulis lewat API generik (hanya fungsi server internal).
const SENSITIVE_SHEETS = ['counters','tk_sessions','tk_pin_change_tokens','tk_login_attempts','tk_portal_pins','tk_wajah'];

// Kolom yang di Sheet tersimpan sebagai string JSON (dibaca kembali jadi objek).
const JSON_COLUMNS = {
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
  tk_abandoned_carts: ['items'],
  tk_journal: ['lines'],
  tk_rfqs: ['supplierIds','items','quotes'],
  tk_receipts: ['items'],
  tk_vendor_bills: ['items','payments'],
  tk_boms: ['lines'],
  tk_mos: ['components'],
  tk_projects: ['tasks'],
  tk_maintenance: ['history'],
  tk_helpdesk: ['replies'],
  tk_shifts: ['days'],
  tk_bundles: ['items'],
  tk_wajah: ['descriptor']
};

// CoA bawaan — 14 akun (G3 §0.2). Akun baru boleh ditambah user.
const COA_DEFAULT = [
  ['1100','Kas','aset'], ['1110','Bank','aset'], ['1200','Piutang Usaha','aset'],
  ['1300','Persediaan','aset'], ['1400','Uang Muka Diterima','kewajiban'],
  ['2100','Hutang Usaha','kewajiban'], ['2200','PPN Keluaran','kewajiban'],
  ['2210','PPN Masukan','aset'], ['3100','Modal','modal'],
  ['4100','Pendapatan Penjualan','pendapatan'], ['4200','Pendapatan Jasa','pendapatan'],
  ['5100','HPP','beban'], ['5200','Beban Operasional','beban'], ['5300','Beban Gaji','beban']
];
const COA_TYPES = ['aset','kewajiban','modal','pendapatan','beban'];

// Peta slug ?page= -> file HTML. Pengecualian lama dipertahankan; sisanya
// mengikuti konvensi: kapital tiap bagian yang dipisah hyphen.
const PAGE_MAP = {
  index: 'Index', admin: 'Admin', pos: 'Pos', absen: 'Absen',
  inventori: 'Inventori', opname: 'Opname', cms: 'CMS', store: 'Storefront',
  belanja: 'Storefront', dashboard: 'Dashboard', login: 'Login',
  pegawai: 'Pegawai', hr: 'Hr', 'jadwal-shift': 'JadwalShift',
  rekrutmen: 'Rekrutmen', kontrak: 'Kontrak', 'izin-cuti': 'IzinCuti',
  izin: 'KaryawanIzin', 'slip-gaji': 'SlipGaji', gaji: 'SlipGaji',
  'karyawan-absen': 'KaryawanAbsen', 'karyawan-riwayat': 'KaryawanRiwayat',
  'karyawan-izin': 'KaryawanIzin', 'karyawan-gaji': 'KaryawanGaji',
  'karyawan-profil': 'KaryawanProfil', 'karyawan-pos': 'KaryawanPos',
  'karyawan-klaim': 'KaryawanKlaim',
  riwayat: 'KaryawanRiwayat', profil: 'KaryawanProfil',
  invoice: 'Invoice', quotation: 'Quotation', 'sales-order': 'SalesOrder',
  delivery: 'Delivery', sales: 'Sales', leads: 'Leads',
  'portal-pelanggan': 'PortalPelanggan', 'pesanan-online': 'PesananOnline',
  'keranjang-terbengkalai': 'KeranjangTerbengkalai',
  gudang: 'Gudang', lot: 'Lot', 'jejak-stok': 'JejakStok',
  'stock-opname': 'StockOpname', produksi: 'Produksi', manufaktur: 'Manufaktur',
  pembelian: 'Pembelian', pemasok: 'Pemasok', rfq: 'Rfq',
  'harga-pemasok': 'HargaPemasok', 'tagihan-pemasok': 'TagihanPemasok',
  'supply-chain': 'SupplyChain', keuangan: 'Keuangan', akuntansi: 'Akuntansi',
  'laporan-keuangan': 'LaporanKeuangan', 'aging-piutang': 'AgingPiutang',
  'rekonsiliasi-bank': 'RekonsiliasiBank', pengeluaran: 'Pengeluaran',
  'klaim-pengeluaran': 'KlaimPengeluaran', klaim: 'KlaimPengeluaran',
  laporan: 'Laporan', pelanggan: 'Pelanggan', kampanye: 'Kampanye',
  marketing: 'Marketing', website: 'Website', outlet: 'Outlet',
  'api-lokal': 'ApiLokal', proyek: 'Proyek', timesheet: 'Timesheet',
  perawatan: 'Perawatan', perbaikan: 'Perbaikan', armada: 'Armada',
  helpdesk: 'Helpdesk', 'jejak-audit': 'JejakAudit', pengaturan: 'Pengaturan'
};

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

/* ------------------------------------------------------------------ */
/* Lock — SATU lock per eksekusi; withLock_ boleh dipanggil bersarang  */
/* (flag LOCK_HELD_ mencegah deadlock saat helper ikut mengunci).       */
/* ------------------------------------------------------------------ */
var LOCK_HELD_ = false;
function withLock_(fn) {
  if (LOCK_HELD_) return fn();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk, coba lagi sebentar.');
  LOCK_HELD_ = true;
  try { return fn(); }
  finally { LOCK_HELD_ = false; lock.releaseLock(); }
}

/* ------------------------------------------------------------------ */
/* Akses Sheet                                                         */
/* ------------------------------------------------------------------ */
function ensureSheets_(ss) {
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
}

// Seed idempotent (hanya bila sheet masih kosong): CoA, pricelist, gudang
// utama, tarif gaji default, kurs, dan pengaturan toko dasar.
function ensureSeedData_(ss) {
  const sh = function (n) { return ss.getSheetByName(n); };
  if (sh('tk_coa').getLastRow() < 2) {
    const rows = COA_DEFAULT.map(function (r) { return [r[0], r[1], r[2], true]; });
    sh('tk_coa').getRange(2, 1, rows.length, 4).setValues(rows);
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
  if (sh('tk_currency_rates').getLastRow() < 2) {
    sh('tk_currency_rates').getRange(2, 1, 2, 2).setValues([['USD', 16000], ['SGD', 12000]]);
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

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/* ------------------------------------------------------------------ */
/* HTTP entry points + API generik (google.script.run)                 */
/* ------------------------------------------------------------------ */

// Guard HTTP (N1, 2026-11-29): jalur baca/tulis HTTP untuk sinkron hanya
// boleh dipakai pemegang token sesi ADMIN. Sinkron (tarik semua sheet +
// replace per tabel) adalah operasi admin — token pegawai/portal ditolak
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

    if (action === 'ping') return json_({ ok: true, app: 'Toko Kita', time: new Date().toISOString() });
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureSheets_(ss);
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
    const fileName = slugToFile_(page);
    let out;
    try {
      out = HtmlService.createHtmlOutputFromFile(fileName);
    } catch (err) {
      out = HtmlService.createHtmlOutputFromFile('Index');
    }
    return out.setTitle('Toko Kita — ' + page.toUpperCase())
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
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
  //     jalur anonim; token pegawai/portal ditolak FORBIDDEN.
  //   - Hanya mime gambar (ALLOWED_IMAGE_MIME_), maks 2 MB (perkiraan
  //     dari panjang base64; sama seperti src/lib/productPhoto.js).
  //   - File di-sharing "siapa pun yang punya link bisa lihat" HANYA di
  //     jalur ini (gasUploadDrive(..., true)) supaya <img> toko online /
  //     kasir bisa memuatnya tanpa login Google; selfie absensi &
  //     kwitansi yang lewat gasUploadDrive tanpa flag tetap privat.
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
    const up = gasUploadDrive(b64, body.namaFile, mime, true);
    if (!up.ok) return json_(up);
    return json_({ ok: true, fileId: up.fileId,
      url: 'https://drive.google.com/thumbnail?id=' + up.fileId + '&sz=w1000',
      viewUrl: up.url });
  }

  if (body.action === 'replace') {
    if (!body.table || !Array.isArray(body.rows)) return json_({ error: 'Missing table or rows field' });
    if (TABLES_FOR_POST.indexOf(body.table) === -1) return json_({ error: 'Unknown table: ' + body.table });
    replaceSheet_(ss, body.table, body.rows);
    return json_({ ok: true, table: body.table, count: body.rows.length });
  }

  const table = body.table, row = body.row;
  if (!table || !row) return json_({ error: 'Missing table or row field' });
  if (TABLES_FOR_POST.indexOf(table) === -1) return json_({ error: 'Unknown table: ' + table });

  appendRow_(ss, table, row);
  return json_({ ok: true, table: table, id: row.id });
}

// Tabel yang boleh dibaca/ditulis lewat jalur HTTP generik & API generik.
// = semua sheet KECUALI yang sensitif (counters/sesi/throttle/portal PIN).
const TABLES_FOR_POST = Object.keys(SHEETS).filter(function (k) {
  return SENSITIVE_SHEETS.indexOf(k) === -1;
});

// Tabel yang boleh ditulis lewat API generik oleh peran pegawai
// (putaran 2 — lihat API-SERVER.md §2). Admin: semua tabel non-sensitif.
// Portal: tidak boleh menulis lewat API generik sama sekali.
const GENERIC_WRITE_TABLES_PEGAWAI_ = ['tk_held_orders', 'tk_coupons', 'tk_gift_cards', 'tk_timesheets'];

// Penyaringan baris untuk gasGet/gasAll berdasar sesi pemanggil.
// session null = anonim (panggilan lama tanpa token): hash PIN tetap disaring,
// sisanya apa adanya seperti sebelum putaran 2.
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
// Untuk tk_timesheets, pegawai hanya boleh baris miliknya (employeeId diisi
// otomatis bila kosong).
function genericWriteAuth_(token, table, row) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (auth.session.role === 'pegawai') {
    if (GENERIC_WRITE_TABLES_PEGAWAI_.indexOf(table) === -1) {
      return { ok: false, error: 'Peran pegawai tidak boleh menulis tabel ' + table + '.' };
    }
    if (table === 'tk_timesheets') {
      if (row && row.employeeId && String(row.employeeId) !== String(auth.session.employeeId)) {
        return { ok: false, error: 'Pegawai hanya boleh mencatat timesheet milik sendiri.' };
      }
      if (row && !row.employeeId) row.employeeId = auth.session.employeeId;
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

// gasAll(token?) — dump semua sheet non-sensitif. Bentuk keluaran SAMA seperti
// all() lama (objek { sheet: [baris...] }); hanya sheet-nya bertambah.
// Token opsional: bila diisi harus valid; peran portal ditolak (pakai
// gasPortalData). Tanpa token = jalur lama, tapi hash PIN tetap disaring.
function gasAll(token) {
  let session = null;
  if (token) {
    session = validateSession_(token);
    if (!session) return { ok: false, error: 'Sesi tidak valid atau sudah kedaluwarsa. Silakan login ulang.' };
    if (session.role === 'portal') return { ok: false, error: 'Peran portal hanya boleh memakai gasPortalData.' };
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheets_(ss);
  const out = {};
  for (const key of Object.keys(SHEETS)) {
    if (SENSITIVE_SHEETS.indexOf(key) !== -1) continue;
    out[key] = filterRowsForSession_(key, readSheet_(ss, key), session);
  }
  return out;
}

// all() — nama lama yang dipakai halaman HTML GAS yang sudah ada.
function all() { return gasAll(); }

// Satu sheet saja (lebih ringan dari gasAll bila halaman hanya butuh 1-2 sheet).
// Token opsional (argumen ke-2): bila diisi, baris disaring per peran pemanggil;
// peran portal ditolak. Tanpa token = jalur lama, tapi hash PIN tetap disaring.
function gasGet(table, token) {
  if (!table || TABLES_FOR_POST.indexOf(table) === -1) {
    return { ok: false, error: 'Unknown table: ' + table };
  }
  let session = null;
  if (token) {
    session = validateSession_(token);
    if (!session) return { ok: false, error: 'Sesi tidak valid atau sudah kedaluwarsa. Silakan login ulang.' };
    if (session.role === 'portal') return { ok: false, error: 'Peran portal hanya boleh memakai gasPortalData.' };
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheets_(ss);
  return { ok: true, table: table, rows: filterRowsForSession_(table, readSheet_(ss, table), session) };
}

// Upsert per id (tambah bila id baru, ubah bila id ada). Kembalikan baris tersimpan.
// Putaran 2: WAJIB token sebagai argumen pertama — gasSave(TOKEN, table, row).
// Bentuk lama gasSave(table, row) ditolak dengan pesan migrasi (bukan diam-diam).
// Pengaman: jurnal HANYA lewat postJournal_ (admin saja); PIN pegawai plaintext
// ditolak; tabel sensitif ditolak; hash PIN dipertahankan bila update tak bawa pin.
function gasSave(token, table, row) {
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
  ensureSheets_(ss);
  if (table === 'pegawai') preservePegawaiPin_(ss, row);
  const saved = upsertRow_(ss, table, row);
  return { ok: true, row: saved };
}

// Hapus 1 baris per id. Jurnal tidak bisa dihapus (append-only); akun CoA
// yang sudah terpakai di jurnal tidak bisa dihapus.
// Putaran 2: WAJIB token — gasDelete(TOKEN, table, id). Bentuk lama ditolak.
function gasDelete(token, table, id) {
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
  ensureSheets_(ss);
  if (table === 'tk_coa') {
    const used = readSheet_(ss, 'tk_journal').some(function (j) {
      return (j.lines || []).some(function (l) { return String(l.account) === String(id); });
    });
    if (used) return { ok: false, error: 'Akun sudah dipakai di jurnal — hanya bisa dinonaktifkan.' };
  }
  if (table === 'tk_timesheets' && auth.session.role === 'pegawai') {
    const existing = findRow_(ss, 'tk_timesheets', id);
    if (existing && String(existing.employeeId) !== String(auth.session.employeeId)) {
      return { ok: false, error: 'Pegawai hanya boleh menghapus timesheet milik sendiri.' };
    }
  }
  const done = deleteRowById_(ss, table, id);
  return { ok: done, deleted: done };
}

// Ganti SELURUH isi sheet dengan rows (dipakai sinkron React).
// Putaran 2: WAJIB token admin — gasReplace(TOKEN, table, rows). Bentuk lama
// ditolak. doPost {action:'replace'} ikut wajib token admin sejak N1
// (2026-11-29) — lihat doPost di atas; token dikirim di body.token.
function gasReplace(token, table, rows) {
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
  ensureSheets_(ss);
  if (table === 'pegawai') {
    for (const r of rows) preservePegawaiPin_(ss, r);
  }
  replaceSheet_(ss, table, rows);
  return { ok: true, table: table, count: rows.length };
}

// Upload file (foto produk / selfie absensi / kwitansi) ke Drive.
// Sheet HANYA menyimpan fileId/url — JANGAN data URL/base64.
// dataBase64 boleh berupa base64 murni atau data URL lengkap.
// sharePublic=true HANYA dipakai aksi HTTP 'upload' (foto produk): file
// di-sharing "siapa pun yang punya link bisa lihat" supaya URL gambarnya
// bisa dimuat <img> tanpa login Google. Pemanggil lama (selfie absensi /
// kwitansi) tidak mengoper flag ini -> file tetap privat seperti semula.
function gasUploadDrive(dataBase64, namaFile, mimeType, sharePublic) {
  if (!dataBase64 || !namaFile) return { ok: false, error: 'Data file dan nama file wajib diisi.' };
  let b64 = String(dataBase64);
  const m = b64.match(/^data:([^;]+);base64,(.*)$/);
  if (m) { mimeType = mimeType || m[1]; b64 = m[2]; }
  const blob = Utilities.newBlob(Utilities.base64Decode(b64), mimeType || 'application/octet-stream', namaFile);
  const folder = getOrCreateDriveFolder_(DRIVE_FOLDER_);
  const file = folder.createFile(blob);
  const id = file.getId();
  if (sharePublic) file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return { ok: true, fileId: id, url: 'https://drive.google.com/file/d/' + id + '/view' };
}

function getOrCreateDriveFolder_(name) {
  const it = DriveApp.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return DriveApp.createFolder(name);
}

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

// Audit trail server-side (maks 500 entri; gagal diam-diam agar audit tidak
// mematikan aksi utama).
function logAudit_(ss, user, role, action, entity, entityId, detail) {
  try {
    upsertRow_(ss, 'tk_audit_log', {
      id: uid_('aud_'), at: nowIso_(), user: user || 'Sistem', role: role || '',
      action: action, entity: entity || '', entityId: entityId || '', detail: detail || ''
    });
    const rows = readSheet_(ss, 'tk_audit_log');
    if (rows.length > 500) {
      const sh = ss.getSheetByName('tk_audit_log');
      // Hapus entri terlama (baris 2..) agar tersisa 500 terbaru.
      sh.deleteRow(2);
      // (Bila masih >500 karena penghapusan per satu baris, ulangi secukupnya.)
      let left = rows.length - 1;
      while (left > 500) { sh.deleteRow(2); left--; }
    }
  } catch (e) { /* audit tidak boleh mematikan aksi */ }
}
function gasAuditLog(token, filters) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let rows = readSheet_(ss, 'tk_audit_log');
  const f = filters || {};
  if (f.from) rows = rows.filter(function (r) { return String(r.at || '') >= f.from; });
  if (f.to) rows = rows.filter(function (r) { return String(r.at || '') <= f.to + 'T23:59:59'; });
  if (f.user) rows = rows.filter(function (r) { return r.user === f.user; });
  if (f.action) rows = rows.filter(function (r) { return r.action === f.action; });
  if (f.entity) rows = rows.filter(function (r) { return r.entity === f.entity; });
  rows.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
  return { ok: true, rows: rows };
}
function gasClearAuditLog(token) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  replaceSheet_(ss, 'tk_audit_log', []);
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Penomoran dokumen — HANYA dari sheet counters + LockService.        */
/* JANGAN dari jumlah baris + 1 (rawan duplikat bila ada hapus/konkuren).*/
/* ------------------------------------------------------------------ */
function nextNumber_(prefix) {
  return withLock_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureSheets_(ss);
    const row = findRow_(ss, 'counters', prefix);
    const next = num_(row ? row.value : 0, 0) + 1;
    upsertRow_(ss, 'counters', { prefix: prefix, value: next, updatedAt: nowIso_() });
    return next;
  });
}
// Nomor dokumen siap pakai (dipakai fungsi aksi + halaman).
// kind: INV, SO, QUO, DO, JU, MO, ONL, SES, RTN, CPN, GC, AR, HLD, CAM, FU, STMT, REC
function gasNextDocNumber(kind, token) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  switch (kind) {
    case 'INV': return { ok: true, number: 'INV-' + pad_(nextNumber_('INV'), 4) };
    case 'SO':  return { ok: true, number: 'SO-' + pad_(nextNumber_('SO'), 4) };
    case 'QUO': return { ok: true, number: 'QUO-' + pad_(nextNumber_('QUO'), 4) };
    case 'DO':  return { ok: true, number: 'DO-' + pad_(nextNumber_('DO'), 4) };
    case 'JU':  return { ok: true, number: nextJournalId_() };
    case 'MO':  return { ok: true, number: 'MO-' + pad_(nextNumber_('MO'), 3) };
    case 'ONL': return { ok: true, number: 'ONL-' + yyyymmdd_() + '-' + pad_(nextNumber_('ONL-' + yyyymmdd_()), 3) };
    case 'SES': return { ok: true, number: 'SES-' + pad_(nextNumber_('SES'), 4) };
    case 'RTN': return { ok: true, number: 'RTN-' + pad_(nextNumber_('RTN'), 4) };
    case 'CPN': return { ok: true, number: 'CPN-' + pad_(nextNumber_('CPN'), 4) };
    case 'GC':  return { ok: true, number: 'GC-' + pad_(nextNumber_('GC'), 4) };
    case 'AR':  return { ok: true, number: 'AR-' + pad_(nextNumber_('AR'), 4) };
    case 'HLD': return { ok: true, number: 'HLD-' + pad_(nextNumber_('HLD'), 4) };
    case 'CAM': return { ok: true, number: 'CAM-' + pad_(nextNumber_('CAM'), 4) };
    case 'FU':  return { ok: true, number: 'FU-' + new Date().getTime().toString(36) };
    case 'STMT': return { ok: true, number: 'STMT-' + new Date().getTime().toString(36) };
    case 'REC': return { ok: true, number: 'REC-' + new Date().getTime().toString(36) };
    default: return { ok: false, error: 'Jenis nomor tidak dikenal: ' + kind };
  }
}
function nextJournalId_() {
  return 'JU-' + yyyymm_() + '-' + pad_(nextNumber_('JU-' + yyyymm_()), 4);
}

/* ------------------------------------------------------------------ */
/* Jurnal — SATU jalur bervalidasi (postJournal_). Tidak ada jalur lain */
/* yang boleh menulis tk_journal. Append-only.                         */
/* ------------------------------------------------------------------ */
function ensureCoA_(ss) {
  ensureSheets_(ss);
  return readSheet_(ss, 'tk_coa');
}
function getCoA_(ss) { return ensureCoA_(ss); }
function findAccount_(ss, code) {
  const coa = getCoA_(ss);
  for (const a of coa) if (String(a.code) === String(code)) return a;
  return null;
}

// entry: { id?, date?, memo, ref?, source, lines:[{account, debit, credit}] }
// Validasi (G3 §0.4): min 2 baris; akun ada & aktif; nominal >= 0; satu baris
// hanya debit ATAU kredit (tidak keduanya, tidak keduanya 0);
// total debit = total kredit > 0. accountName diisi otomatis dari CoA.
function postJournal_(entry) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheets_(ss);
  if (!entry || !Array.isArray(entry.lines) || entry.lines.length < 2) {
    return { ok: false, error: 'Jurnal butuh minimal 2 baris.' };
  }
  let totD = 0, totC = 0;
  const lines = [];
  for (const raw of entry.lines) {
    const acc = findAccount_(ss, raw.account);
    if (!acc) return { ok: false, error: 'Akun tidak dikenal: ' + raw.account };
    if (acc.active === false || String(acc.active).toLowerCase() === 'false') {
      return { ok: false, error: 'Akun nonaktif: ' + raw.account };
    }
    const d = round_(raw.debit), c = round_(raw.credit);
    if (d < 0 || c < 0) return { ok: false, error: 'Nominal jurnal tidak boleh negatif.' };
    if (d > 0 && c > 0) return { ok: false, error: 'Satu baris jurnal hanya boleh debit ATAU kredit.' };
    if (d === 0 && c === 0) return { ok: false, error: 'Baris jurnal tidak boleh debit dan kredit 0.' };
    totD += d; totC += c;
    lines.push({ account: String(raw.account), accountName: acc.name, debit: d, credit: c });
  }
  if (totD !== totC) return { ok: false, error: 'Jurnal tidak seimbang: debit Rp' + totD + ' != kredit Rp' + totC + '.' };
  if (totD <= 0) return { ok: false, error: 'Total jurnal harus > Rp 0.' };
  const id = entry.id || nextJournalId_();
  if (findRow_(ss, 'tk_journal', id)) return { ok: false, error: 'Nomor jurnal sudah ada: ' + id };
  appendRow_(ss, 'tk_journal', {
    id: id, date: entry.date || todayStr_(), memo: entry.memo || '',
    ref: entry.ref || '', source: entry.source || 'manual',
    lines: lines, createdAt: nowIso_()
  });
  return { ok: true, id: id };
}
function journalLine_(account, debit, credit) {
  return { account: String(account), debit: round_(debit || 0), credit: round_(credit || 0) };
}
// Jurnal manual dari halaman Akuntansi (source='manual').
function gasPostManualJournal(token, entry) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  return withLock_(function () {
    const r = postJournal_({
      date: entry.date, memo: entry.memo, ref: entry.ref || '',
      source: 'manual', lines: entry.lines
    });
    if (r.ok) {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      logAudit_(ss, 'Admin', 'admin', 'jurnal-manual', 'tk_journal', r.id, entry.memo || '');
    }
    return r;
  });
}
// CoA: tambah akun baru (admin). Kode 4 digit unik, jenis dari 5 jenis.
function gasCoaAdd(token, account) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  if (!/^\d{4}$/.test(String(account.code || ''))) return { ok: false, error: 'Kode akun harus 4 digit angka.' };
  if (!account.name) return { ok: false, error: 'Nama akun wajib diisi.' };
  if (COA_TYPES.indexOf(account.type) === -1) return { ok: false, error: 'Jenis akun tidak dikenal.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (findAccount_(ss, account.code)) return { ok: false, error: 'Kode akun sudah ada.' };
  upsertRow_(ss, 'tk_coa', { code: String(account.code), name: account.name, type: account.type, active: true });
  return { ok: true };
}
function gasCoaSetActive(token, code, active) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const acc = findAccount_(ss, code);
  if (!acc) return { ok: false, error: 'Akun tidak ditemukan.' };
  // Putaran 2 — sama seperti React: akun yang sudah terpakai di jurnal BOLEH
  // dinonaktifkan (jurnal lama tetap bisa ditelusur; jurnal BARU tetap menolak
  // akun nonaktif di postJournal_). Yang tetap dilarang: MENGHAPUS akun terpakai.
  acc.active = !!active;
  upsertRow_(ss, 'tk_coa', acc);
  return { ok: true };
}

/* --- Agregasi keuangan dari jurnal (dihitung server-side, G3) --- */
function journalLinesInRange_(ss, start, end) {
  const rows = readSheet_(ss, 'tk_journal');
  const out = [];
  for (const j of rows) {
    const d = String(j.date || '').slice(0, 10);
    if (start && d < start) continue;
    if (end && d > end) continue;
    for (const l of (j.lines || [])) out.push({ journal: j, line: l, date: d });
  }
  return out;
}
// Saldo akun: debit - kredit (akun aset/beban) atau kredit - debit (kewajiban/modal/pendapatan).
function accountBalance_(ss, code, end) {
  const acc = findAccount_(ss, code);
  let d = 0, c = 0;
  for (const x of journalLinesInRange_(ss, null, end)) {
    if (String(x.line.account) === String(code)) { d += num_(x.line.debit); c += num_(x.line.credit); }
  }
  if (!acc) return d - c;
  if (acc.type === 'aset' || acc.type === 'beban') return d - c;
  return c - d;
}
function gasTrialBalance(token) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const coa = getCoA_(ss);
  const rows = [];
  let totalDebit = 0, totalCredit = 0;
  for (const a of coa) {
    let d = 0, c = 0;
    for (const x of journalLinesInRange_(ss, null, null)) {
      if (String(x.line.account) === String(a.code)) { d += num_(x.line.debit); c += num_(x.line.credit); }
    }
    if (d === 0 && c === 0) continue;
    const bal = (a.type === 'aset' || a.type === 'beban') ? d - c : c - d;
    const debit = bal > 0 && (a.type === 'aset' || a.type === 'beban') ? bal : (bal < 0 && !(a.type === 'aset' || a.type === 'beban') ? -bal : 0);
    const credit = bal > 0 && !(a.type === 'aset' || a.type === 'beban') ? bal : (bal < 0 && (a.type === 'aset' || a.type === 'beban') ? -bal : 0);
    totalDebit += debit; totalCredit += credit;
    rows.push({ code: a.code, name: a.name, type: a.type, debit: debit, credit: credit });
  }
  return { ok: true, rows: rows, totalDebit: totalDebit, totalCredit: totalCredit, balanced: totalDebit === totalCredit };
}
function gasLedger(token, code, start, end) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const acc = findAccount_(ss, code);
  if (!acc) return { ok: false, error: 'Akun tidak ditemukan.' };
  const normalDebit = (acc.type === 'aset' || acc.type === 'beban');
  let opening = 0;
  for (const x of journalLinesInRange_(ss, null, start ? addDaysStr_(start, -1) : null)) {
    if (String(x.line.account) === String(code)) {
      opening += normalDebit ? (num_(x.line.debit) - num_(x.line.credit)) : (num_(x.line.credit) - num_(x.line.debit));
    }
  }
  const rows = [];
  let balance = opening;
  for (const x of journalLinesInRange_(ss, start, end)) {
    if (String(x.line.account) !== String(code)) continue;
    const d = num_(x.line.debit), c = num_(x.line.credit);
    balance += normalDebit ? (d - c) : (c - d);
    rows.push({ journalId: x.journal.id, date: x.date, memo: x.journal.memo, ref: x.journal.ref,
      source: x.journal.source, debit: d, credit: c, balance: balance });
  }
  rows.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
  return { ok: true, account: acc, opening: opening, rows: rows, closing: balance };
}
function gasProfitLoss(token, start, end) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const coa = getCoA_(ss);
  const sumBy = {};
  for (const x of journalLinesInRange_(ss, start, end)) {
    const k = String(x.line.account);
    sumBy[k] = (sumBy[k] || 0) + (num_(x.line.credit) - num_(x.line.debit));
  }
  const revenue = [], expense = [];
  let revTotal = 0, expTotal = 0;
  for (const a of coa) {
    const v = sumBy[String(a.code)] || 0;
    if (a.type === 'pendapatan' && v !== 0) { revenue.push({ code: a.code, name: a.name, amount: v }); revTotal += v; }
    if (a.type === 'beban' && v !== 0) { const e = -v; expense.push({ code: a.code, name: a.name, amount: e }); expTotal += e; }
  }
  return { ok: true, revenue: revenue, expense: expense,
    revenueTotal: revTotal, expenseTotal: expTotal, netProfit: revTotal - expTotal };
}
function gasBalanceSheet(token, end) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const coa = getCoA_(ss);
  const assets = [], liabilities = [], equity = [];
  let totA = 0, totL = 0, totE = 0;
  for (const a of coa) {
    const b = accountBalance_(ss, a.code, end);
    if (b === 0) continue;
    if (a.type === 'aset') { assets.push({ code: a.code, name: a.name, amount: b }); totA += b; }
    else if (a.type === 'kewajiban') { liabilities.push({ code: a.code, name: a.name, amount: b }); totL += b; }
    else if (a.type === 'modal') { equity.push({ code: a.code, name: a.name, amount: b }); totE += b; }
  }
  // Laba berjalan kumulatif = pendapatan - beban s.d. tanggal neraca.
  let rev = 0, exp = 0;
  for (const x of journalLinesInRange_(ss, null, end)) {
    const acc = findAccount_(ss, x.line.account);
    if (!acc) continue;
    if (acc.type === 'pendapatan') rev += num_(x.line.credit) - num_(x.line.debit);
    if (acc.type === 'beban') exp += num_(x.line.debit) - num_(x.line.credit);
  }
  const retainedProfit = rev - exp;
  const totalLiabEquity = totL + totE + retainedProfit;
  return { ok: true, assets: assets, liabilities: liabilities, equity: equity,
    retainedProfit: retainedProfit, totalAssets: totA, totalLiabEquity: totalLiabEquity,
    balanced: totA === totalLiabEquity, difference: totA - totalLiabEquity };
}
function gasCashSummary(token, start, end) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let masuk = 0, keluar = 0;
  for (const x of journalLinesInRange_(ss, start, end)) {
    const code = String(x.line.account);
    if (code === '1100' || code === '1110') {
      masuk += num_(x.line.debit); keluar += num_(x.line.credit);
    }
  }
  return { ok: true,
    kas: accountBalance_(ss, '1100'), bank: accountBalance_(ss, '1110'),
    totalKasBank: accountBalance_(ss, '1100') + accountBalance_(ss, '1110'),
    piutang: accountBalance_(ss, '1200'), hutang: accountBalance_(ss, '2100'),
    masuk: masuk, keluar: keluar, bersih: masuk - keluar };
}

// Arus Kas — dihitung SERVER dari tk_journal (putaran 2; sebelumnya dihitung
// di browser di LaporanKeuangan.html). Sama persis dengan spek G3 §3:
// opening = saldo 1100+1110 sehari sebelum start (0 bila start kosong);
// tiap baris kas (1100/1110) diklasifikasikan dari akun LAWAN PERTAMA
// (baris non-kas pertama di jurnal yang sama):
//   operasi: lawan 1200/2100/2200/2210/1400, atau jenis pendapatan/beban;
//   pendanaan: lawan 3xxx, atau 2xxx lain; investasi: sisanya (aset non-kas).
function gasCashFlow(token, start, end) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const coa = getCoA_(ss);
  const typeByCode = {}, nameByCode = {};
  for (const a of coa) { typeByCode[String(a.code)] = a.type; nameByCode[String(a.code)] = a.name; }
  const isCash = function (c) { return c === '1100' || c === '1110'; };
  const classifyCounter = function (code, type) {
    if (code === '1200' || code === '2100' || code === '2200' || code === '2210' || code === '1400') return 'operasi';
    if (type === 'pendapatan' || type === 'beban') return 'operasi';
    if (code && code.charAt(0) === '3') return 'pendanaan';
    if (code && code.charAt(0) === '2') return 'pendanaan';
    return 'investasi';
  };
  let opening = 0;
  if (start) {
    for (const x of journalLinesInRange_(ss, null, addDaysStr_(start, -1))) {
      if (isCash(String(x.line.account))) opening += num_(x.line.debit) - num_(x.line.credit);
    }
  }
  const groups = { operasi: { masuk: 0, keluar: 0, rows: [] },
    investasi: { masuk: 0, keluar: 0, rows: [] },
    pendanaan: { masuk: 0, keluar: 0, rows: [] } };
  for (const j of readSheet_(ss, 'tk_journal')) {
    const d = String(j.date || '').slice(0, 10);
    if (start && d < start) continue;
    if (end && d > end) continue;
    const lines = j.lines || [];
    const counters = lines.filter(function (l) { return !isCash(String(l.account)); });
    const first = counters[0] || null;
    for (const l of lines) {
      if (!isCash(String(l.account))) continue;
      const masuk = num_(l.debit), keluar = num_(l.credit);
      if (!masuk && !keluar) continue;
      const g = first ? classifyCounter(String(first.account), typeByCode[String(first.account)]) : 'operasi';
      const lawan = first ? (first.accountName || nameByCode[String(first.account)] || String(first.account)) : '—';
      groups[g].masuk += masuk; groups[g].keluar += keluar;
      groups[g].rows.push({ journalId: j.id, date: j.date, memo: j.memo, ref: j.ref || '',
        source: j.source || '', account: String(l.account),
        accountName: l.accountName || nameByCode[String(l.account)] || String(l.account),
        masuk: masuk, keluar: keluar, lawan: lawan });
    }
  }
  let netChange = 0;
  ['operasi', 'investasi', 'pendanaan'].forEach(function (k) { netChange += groups[k].masuk - groups[k].keluar; });
  return { ok: true, start: start || '', end: end || '', opening: opening,
    groups: groups, netChange: netChange, closing: opening + netChange };
}

/* ------------------------------------------------------------------ */
/* Stok — products.stock adalah SATU-SATUNYA sumber kebenaran stok.    */
/* Semua perubahan lewat applyStockChanges_ (+ stock move).            */
/* ------------------------------------------------------------------ */
function getProductsMap_(ss) {
  const map = {};
  for (const p of readSheet_(ss, 'produk')) map[String(p.id)] = p;
  return map;
}
// AVCO: rata-rata tertimbang dari riwayat pembelian (qty>0, cost>0).
function getAverageCost_(ss, productId) {
  let totQty = 0, totCost = 0;
  for (const po of readSheet_(ss, 'pembelian')) {
    for (const it of (po.items || [])) {
      if (String(it.productId) === String(productId) && num_(it.qty) > 0 && num_(it.cost) > 0) {
        totQty += num_(it.qty); totCost += num_(it.qty) * num_(it.cost);
      }
    }
  }
  if (totQty > 0) return totCost / totQty;
  const p = findRow_(ss, 'produk', productId);
  if (p) return num_(p.buyPrice, num_(p.cost, 0));
  return 0;
}
// changes: [{productId, qty}] qty bertanda (+ masuk / - keluar).
// Tolak bila stok jadi minus. Tulis move per perubahan.
function applyStockChanges_(ss, changes, type, ref, from, to, user) {
  const products = getProductsMap_(ss);
  for (const ch of changes) {
    const p = products[String(ch.productId)];
    if (!p) throw new Error('Produk tidak ditemukan: ' + ch.productId);
    if (num_(p.stock) + num_(ch.qty) < 0) {
      throw new Error('Stok ' + p.name + ' tidak cukup (sisa ' + num_(p.stock) + ', butuh ' + (-num_(ch.qty)) + ').');
    }
  }
  for (const ch of changes) {
    const p = products[String(ch.productId)];
    p.stock = num_(p.stock) + num_(ch.qty);
    upsertRow_(ss, 'produk', p);
    appendRow_(ss, 'tk_stock_moves', {
      id: uid_('mv_'), date: nowIso_(), productId: p.id, productName: p.name,
      qty: num_(ch.qty), type: type, ref: ref || '', from: from || '', to: to || '',
      lot: ch.lot || '', user: user || ''
    });
  }
}
// FEFO: lot paling dekat kedaluwarsa keluar dulu (tanpa expiry = paling akhir).
function pickFefoLots_(ss, productId, qty, warehouseId) {
  let lots = readSheet_(ss, 'tk_lots').filter(function (l) {
    return String(l.productId) === String(productId) && num_(l.qty) > 0 &&
      (!warehouseId || String(l.warehouseId) === String(warehouseId));
  });
  lots.sort(function (a, b) {
    if (!a.expiryDate && !b.expiryDate) return 0;
    if (!a.expiryDate) return 1;
    if (!b.expiryDate) return -1;
    return String(a.expiryDate).localeCompare(String(b.expiryDate));
  });
  const picked = [];
  let need = num_(qty);
  for (const l of lots) {
    if (need <= 0) break;
    const take = Math.min(num_(l.qty), need);
    picked.push({ lot: l, qty: take });
    need -= take;
  }
  return { picked: picked, shortfall: need };
}
function consumeLots_(ss, picked) {
  for (const p of picked) {
    const lot = p.lot;
    lot.qty = Math.max(0, num_(lot.qty) - num_(p.qty));
    upsertRow_(ss, 'tk_lots', lot);
  }
}
// Harga efektif produk (diskon %): round(price * (1 - discount/100)).
function effPrice_(p) {
  return Math.max(0, Math.round(num_(p.price) * (1 - num_(p.discount) / 100)));
}
function priceForPricelist_(ss, product, pricelistId) {
  let adj = 0;
  if (pricelistId) {
    const pl = findRow_(ss, 'tk_pricelists', pricelistId);
    if (pl) adj = num_(pl.adjustment);
  }
  return Math.max(0, Math.round(effPrice_(product) * (1 + adj / 100)));
}
// Status turunan invoice (G1 §3 / G3 §4): Dibayar/DP/Sebagian/Jatuh Tempo/Menunggu.
function invoiceDerived_(inv) {
  const total = num_(inv.total), paid = invoicePaid_(inv);
  const due = inv.dueDate || inv.due || (inv.at ? addDaysStr_(String(inv.at).slice(0, 10), 14) : '');
  let status = 'Menunggu';
  if (paid >= total && total > 0) status = 'Dibayar';
  else if (paid > 0 && inv.isDP) status = 'DP';
  else if (paid > 0) status = 'Sebagian';
  else if (due && due < todayStr_()) status = 'Jatuh Tempo';
  return { status: status, paid: paid, remaining: Math.max(0, total - paid),
    dueDate: due, daysOverdue: (due && due < todayStr_() && paid < total) ? daysBetween_(due, todayStr_()) : 0 };
}
function invoicePaid_(inv) {
  if (Array.isArray(inv.payments) && inv.payments.length) {
    return inv.payments.reduce(function (s, p) { return s + num_(p.amount); }, 0);
  }
  return num_(inv.paidAmount);
}
// Status PO turunan dari receivedQty (G2 §8).
function derivePOStatus_(po) {
  const items = po.items || [];
  const totQty = items.reduce(function (s, it) { return s + num_(it.qty); }, 0);
  const totRecv = items.reduce(function (s, it) { return s + num_(it.receivedQty); }, 0);
  if (po.status === 'Dibatalkan' || po.status === 'Selesai') return po.status;
  if (totQty > 0 && totRecv >= totQty) return 'Diterima Penuh';
  if (totRecv > 0) return 'Diterima Sebagian';
  return po.status || 'Draft';
}
function deriveBillStatus_(bill) {
  const total = num_(bill.total);
  const paid = (bill.payments || []).reduce(function (s, p) { return s + num_(p.amount); }, 0);
  if (paid >= total && total > 0) return 'Lunas';
  if (bill.dueDate && String(bill.dueDate).slice(0, 10) < todayStr_() && paid < total) return 'Jatuh Tempo';
  if (paid > 0) return 'Sebagian';
  return 'Belum Dibayar';
}

/* ------------------------------------------------------------------ */
/* POS — checkout dkk. SATU call server + LockService (G1 §2, G2 §14). */
/* ------------------------------------------------------------------ */
function gasOpenPosSession(token, cashier, openingCash) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  return withLock_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const open = readSheet_(ss, 'tk_pos_sessions').filter(function (s) { return s.status === 'open'; });
    if (open.length) return { ok: false, error: 'Masih ada sesi kasir terbuka (' + open[0].id + '). Tutup dulu.' };
    const id = 'SES-' + pad_(nextNumber_('SES'), 4);
    const row = { id: id, cashier: cashier || sessionUserName_(auth.session),
      openedAt: nowIso_(), closedAt: '', openingCash: round_(openingCash),
      cashSales: 0, nonCashSales: 0, totalSales: 0, txCount: 0, cashReturns: 0,
      status: 'open', closingCash: '', expectedCash: '', difference: '' };
    appendRow_(ss, 'tk_pos_sessions', row);
    return { ok: true, session: row };
  });
}
function gasClosePosSession(token, sessionId, closingCash) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  return withLock_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const s = findRow_(ss, 'tk_pos_sessions', sessionId);
    if (!s || s.status !== 'open') return { ok: false, error: 'Sesi tidak ditemukan atau sudah ditutup.' };
    const expected = round_(s.openingCash) + round_(s.cashSales) - round_(s.cashReturns);
    s.closedAt = nowIso_();
    s.closingCash = round_(closingCash);
    s.expectedCash = expected;
    s.difference = round_(closingCash) - expected;
    s.status = 'closed';
    upsertRow_(ss, 'tk_pos_sessions', s);
    return { ok: true, session: s };
  });
}

// Checkout POS. payload: { items:[{productId,qty,isBundle?}], customerId,
// method, pays:[{method,paid,tendered}], couponCode, giftCardCode,
// loyaltyPointsUsed, sessionId, ppnOn, cashier }
function gasPosCheckout(token, payload) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () { return posCheckout_(auth.session, payload); });
  } catch (e) {
    return { ok: false, error: e.message };
  }
}
function posCheckout_(session, payload) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const p = payload || {};
  if (!Array.isArray(p.items) || !p.items.length) throw new Error('Keranjang kosong.');
  const sess = findRow_(ss, 'tk_pos_sessions', p.sessionId);
  if (!sess || sess.status !== 'open') throw new Error('Tidak ada sesi kasir terbuka. Buka sesi dulu.');
  const products = getProductsMap_(ss);
  const ppnOn = (p.ppnOn != null) ? !!p.ppnOn : String(getSetting_(ss, 'ppnOn', 'true')) === 'true';
  // Uraikan bundel jadi komponen (stok komponen yang berkurang).
  const lines = [];
  let sub = 0, disc = 0, hpp = 0;
  for (const it of p.items) {
    const qty = Math.max(1, Math.floor(num_(it.qty, 1)));
    if (it.isBundle) {
      const b = findRow_(ss, 'tk_bundles', it.productId);
      if (!b) throw new Error('Paket tidak ditemukan: ' + it.productId);
      for (const comp of (b.items || [])) {
        const prod = products[String(comp.productId)];
        if (!prod) continue;
        const cq = num_(comp.qty) * qty;
        lines.push({ productId: prod.id, name: prod.name, qty: cq, price: 0, cost: getAverageCost_(ss, prod.id), isBundle: true, bundleId: b.id });
        hpp += getAverageCost_(ss, prod.id) * cq;
      }
      sub += round_(b.price) * qty;
      lines.push({ productId: b.id, name: b.name, qty: qty, price: round_(b.price), cost: 0, isBundle: true });
    } else {
      const prod = products[String(it.productId)];
      if (!prod) throw new Error('Produk tidak ditemukan: ' + it.productId);
      const eff = effPrice_(prod);
      sub += eff * qty;
      disc += (num_(prod.price) - eff) * qty;
      const cost = getAverageCost_(ss, prod.id);
      hpp += cost * qty;
      lines.push({ productId: prod.id, name: prod.name, qty: qty, price: eff, cost: cost });
    }
  }
  const tax = ppnOn ? Math.round(sub * PPN_RATE_) : 0;
  // Kupon.
  let couponDiscount = 0, coupon = null;
  if (p.couponCode) {
    const code = String(p.couponCode).toUpperCase();
    coupon = readSheet_(ss, 'tk_coupons').filter(function (c) { return String(c.code).toUpperCase() === code; })[0];
    if (!coupon) throw new Error('Kupon tidak ditemukan.');
    if (!coupon.active || String(coupon.active).toLowerCase() === 'false') throw new Error('Kupon tidak aktif.');
    if (coupon.validFrom && todayStr_() < String(coupon.validFrom).slice(0, 10)) throw new Error('Kupon belum berlaku.');
    if (coupon.expiresAt && todayStr_() > String(coupon.expiresAt).slice(0, 10)) throw new Error('Kupon sudah kedaluwarsa.');
    if (num_(coupon.usageLimit) > 0 && num_(coupon.usedCount) >= num_(coupon.usageLimit)) throw new Error('Kupon sudah mencapai batas pemakaian.');
    if (sub < num_(coupon.minPurchase)) throw new Error('Kupon butuh pembelian minimal Rp' + num_(coupon.minPurchase) + '.');
    couponDiscount = coupon.type === 'percent'
      ? Math.min(Math.round(sub * num_(coupon.value) / 100), sub + tax)
      : Math.min(num_(coupon.value), sub + tax);
  }
  // Loyalitas: 1 poin = Rp100, dibatasi saldo & sisa tagihan.
  let loyaltyDiscount = 0, loyaltyPointsUsed = 0;
  const customerId = p.customerId || '';
  let loyaltyRow = null;
  if (customerId) loyaltyRow = findRow_(ss, 'tk_loyalty', customerId);
  if (p.loyaltyPointsUsed) {
    const want = Math.floor(num_(p.loyaltyPointsUsed));
    const have = loyaltyRow ? num_(loyaltyRow.points) : 0;
    if (want > have) throw new Error('Poin tidak cukup (saldo ' + have + ').');
    loyaltyDiscount = Math.min(want * 100, sub + tax - couponDiscount);
    loyaltyPointsUsed = Math.floor(loyaltyDiscount / 100);
  }
  const totalAfterDisc = Math.max(0, sub + tax - couponDiscount - loyaltyDiscount);
  // Gift card: dipakai sebagai pembayaran, bukan diskon.
  let giftCardUsed = 0, giftCard = null;
  if (p.giftCardCode) {
    const code = String(p.giftCardCode).toUpperCase();
    giftCard = readSheet_(ss, 'tk_gift_cards').filter(function (g) { return String(g.code).toUpperCase() === code; })[0];
    if (!giftCard) throw new Error('Gift card tidak ditemukan.');
    giftCardUsed = Math.min(num_(giftCard.balance), totalAfterDisc);
  }
  const total = Math.max(0, totalAfterDisc - giftCardUsed);
  const loyaltyEarned = Math.floor(totalAfterDisc / 10000);
  // Pembayaran.
  const method = p.method || 'cash';
  const pays = Array.isArray(p.pays) && p.pays.length ? p.pays : [{ method: method, paid: total, tendered: total }];
  let paidSum = 0, change = 0;
  if (method === 'later') {
    if (!customerId) throw new Error('Bayar nanti wajib pilih pelanggan.');
  } else {
    for (const pay of pays) {
      paidSum += num_(pay.paid);
      if (pay.method === 'cash') change += Math.max(0, num_(pay.tendered || pay.paid) - num_(pay.paid));
    }
    if (method === 'split') {
      if (pays.length !== 2) throw new Error('Split payment butuh tepat 2 metode.');
      if (pays[0].method === pays[1].method) throw new Error('Metode split tidak boleh sama.');
    }
    if (paidSum < total) throw new Error('Pembayaran kurang Rp' + (total - paidSum) + '.');
    if (method === 'cash' && num_(pays[0].tendered || 0) < total) throw new Error('Uang tunai kurang dari total.');
  }
  // 1) Stok (tidak boleh minus; bundel mengurangi komponennya).
  const stockChanges = lines.filter(function (l) { return !l.isBundle || l.price === 0; })
    .map(function (l) { return { productId: l.productId, qty: -num_(l.qty) }; });
  applyStockChanges_(ss, stockChanges, 'sale', '', '', '', sessionUserName_(session));
  // 2) Transaksi + pembayaran.
  const txId = 't-' + uid_('');
  const customerName = customerId
    ? (findRow_(ss, 'pelanggan', customerId) || {}).name || 'Umum' : 'Umum';
  const tx = { id: txId, date: nowIso_(), items: lines, sub: sub, disc: disc, tax: tax,
    total: total, method: method, customerId: customerId, customerName: customerName,
    cashier: p.cashier || sessionUserName_(session), sessionId: sess.id,
    hpp: Math.round(hpp), payLater: method === 'later',
    couponCode: p.couponCode || '', couponDiscount: couponDiscount,
    loyaltyDiscount: loyaltyDiscount, loyaltyPointsUsed: loyaltyPointsUsed,
    loyaltyEarned: loyaltyEarned, giftCardCode: p.giftCardCode || '', giftCardUsed: giftCardUsed,
    status: 'selesai' };
  appendRow_(ss, 'transaksi', tx);
  const payRows = [];
  if (method === 'later') {
    payRows.push({ id: uid_('pay_'), txId: txId, method: 'later', paid: 0, tendered: 0, change: 0 });
  } else {
    for (const pay of pays) {
      payRows.push({ id: uid_('pay_'), txId: txId, method: pay.method,
        paid: num_(pay.paid), tendered: num_(pay.tendered || pay.paid),
        change: pay.method === 'cash' ? Math.max(0, num_(pay.tendered || pay.paid) - num_(pay.paid)) : 0 });
    }
    if (giftCardUsed > 0) {
      payRows.push({ id: uid_('pay_'), txId: txId, method: 'giftcard', paid: giftCardUsed, tendered: giftCardUsed, change: 0 });
    }
  }
  for (const pr of payRows) appendRow_(ss, 'tk_payments', pr);
  // 3) Jurnal penjualan (buildSaleJournal, G1 §2).
  const journalLines = [];
  if (method === 'later') {
    journalLines.push(journalLine_('1200', total, 0));
  } else {
    for (const pay of pays) {
      if (num_(pay.paid) <= 0) continue;
      const acc = (pay.method === 'cash') ? '1100' : (pay.method === 'transfer' || pay.method === 'debit' || pay.method === 'qris') ? '1110' : '1100';
      journalLines.push(journalLine_(acc, pay.paid, 0));
    }
  }
  if (giftCardUsed > 0) journalLines.push(journalLine_('2100', giftCardUsed, 0));
  journalLines.push(journalLine_('4100', 0, Math.max(0, sub - couponDiscount - loyaltyDiscount)));
  if (tax > 0) journalLines.push(journalLine_('2200', 0, tax));
  if (hpp > 0) { journalLines.push(journalLine_('5100', Math.round(hpp), 0)); journalLines.push(journalLine_('1300', 0, Math.round(hpp))); }
  const jr = postJournal_({ memo: 'Penjualan POS ' + txId, ref: txId, source: 'pos', lines: journalLines });
  if (!jr.ok) throw new Error('Jurnal penjualan gagal: ' + jr.error);
  // 4) Kupon / gift card / loyalitas / hutang.
  if (coupon) { coupon.usedCount = num_(coupon.usedCount) + 1; upsertRow_(ss, 'tk_coupons', coupon); }
  if (giftCard) { giftCard.balance = num_(giftCard.balance) - giftCardUsed; upsertRow_(ss, 'tk_gift_cards', giftCard); }
  if (customerId) {
    const pts = (loyaltyRow ? num_(loyaltyRow.points) : 0) - loyaltyPointsUsed + loyaltyEarned;
    upsertRow_(ss, 'tk_loyalty', { customerId: customerId, customerName: customerName, points: pts, updatedAt: nowIso_() });
  }
  if (method === 'later') {
    appendRow_(ss, 'tk_pos_receivables', { id: 'AR-' + pad_(nextNumber_('AR'), 4),
      txId: txId, customerId: customerId, customerName: customerName, total: total, paid: 0,
      status: 'Belum lunas', cashier: tx.cashier, createdAt: nowIso_(), paidAt: '' });
  }
  // 5) Sales Order (status Done) + sesi kasir.
  const soNumber = 'SO-' + pad_(nextNumber_('SO'), 4);
  appendRow_(ss, 'tk_sales_orders', { id: 'so-' + uid_(''), number: soNumber,
    customerId: customerId, customerName: customerName, date: todayStr_(),
    lines: lines.map(function (l) { return { productId: l.productId, name: l.name, qty: l.qty, price: l.price, discount: 0 }; }),
    subtotal: sub, tax: tax, total: total, status: 'Done', dpAmount: 0, source: 'pos',
    quotationId: '', deliveryStatus: 'Terkirim Penuh', dropship: false, invoiceId: '',
    deliveredQty: {}, dropshipDelivered: false, dropshipReceiptId: '' });
  const cashPart = pays.filter(function (pay) { return pay.method === 'cash'; })
    .reduce(function (s, pay) { return s + num_(pay.paid); }, 0);
  // 'later' (bayar nanti) bukan uang masuk — jangan hitung sebagai nonCashSales.
  const nonCashPart = pays.filter(function (pay) { return pay.method !== 'cash' && pay.method !== 'later'; })
    .reduce(function (s, pay) { return s + num_(pay.paid); }, 0);
  sess.cashSales = round_(sess.cashSales) + cashPart;
  sess.nonCashSales = round_(sess.nonCashSales) + nonCashPart;
  sess.totalSales = round_(sess.totalSales) + total;
  sess.txCount = num_(sess.txCount) + 1;
  upsertRow_(ss, 'tk_pos_sessions', sess);
  logAudit_(ss, sessionUserName_(session), session.role, 'pos-checkout', 'transaksi', txId, 'Total Rp' + total);
  return { ok: true, txId: txId, total: total, change: change, journalId: jr.id, soNumber: soNumber,
    loyaltyEarned: loyaltyEarned, customerName: customerName };
}

// Retur POS: kembalikan stok, kurangi poin proporsional, jurnal retur.
function gasPosReturn(token, txId, items, reason, method) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const tx = findRow_(ss, 'transaksi', txId);
      if (!tx) return { ok: false, error: 'Transaksi tidak ditemukan.' };
      if (tx.status === 'dibatalkan') return { ok: false, error: 'Transaksi sudah dibatalkan.' };
      const prevReturns = readSheet_(ss, 'tk_pos_returns').filter(function (r) { return r.txId === txId; });
      const already = {};
      for (const r of prevReturns) for (const it of (r.items || [])) {
        already[String(it.productId)] = (already[String(it.productId)] || 0) + num_(it.qty);
      }
      const retItems = [];
      let retTotal = 0, retHpp = 0;
      for (const it of (items || [])) {
        const bought = (tx.items || []).filter(function (x) { return String(x.productId) === String(it.productId); })[0];
        if (!bought) return { ok: false, error: 'Item tidak ada di transaksi ini.' };
        const maxQ = num_(bought.qty) - (already[String(it.productId)] || 0);
        if (num_(it.qty) <= 0 || num_(it.qty) > maxQ) {
          return { ok: false, error: 'Qty retur ' + bought.name + ' maksimal ' + maxQ + '.' };
        }
        retItems.push({ productId: bought.productId, name: bought.name, qty: num_(it.qty), price: num_(bought.price) });
        retTotal += num_(bought.price) * num_(it.qty);
        retHpp += num_(bought.cost) * num_(it.qty);
      }
      if (!retItems.length) return { ok: false, error: 'Tidak ada item yang diretur.' };
      applyStockChanges_(ss, retItems.map(function (it) { return { productId: it.productId, qty: it.qty }; }),
        'return', txId, '', '', sessionUserName_(auth.session));
      const cashAcc = (method === 'transfer' || method === 'qris' || method === 'debit') ? '1110' : '1100';
      const lines = [journalLine_('4100', retTotal, 0), journalLine_(cashAcc, 0, retTotal)];
      if (retHpp > 0) { lines.push(journalLine_('1300', Math.round(retHpp), 0)); lines.push(journalLine_('5100', 0, Math.round(retHpp))); }
      const jr = postJournal_({ memo: 'Retur POS ' + txId, ref: txId, source: 'pos', lines: lines });
      if (!jr.ok) throw new Error('Jurnal retur gagal: ' + jr.error);
      // Kurangi poin proporsional.
      if (tx.customerId && num_(tx.loyaltyEarned) > 0 && num_(tx.total) > 0) {
        const cut = Math.floor(num_(tx.loyaltyEarned) * retTotal / num_(tx.total));
        const lr = findRow_(ss, 'tk_loyalty', tx.customerId);
        if (lr && cut > 0) { lr.points = Math.max(0, num_(lr.points) - cut); lr.updatedAt = nowIso_(); upsertRow_(ss, 'tk_loyalty', lr); }
      }
      const retId = 'RTN-' + pad_(nextNumber_('RTN'), 4);
      appendRow_(ss, 'tk_pos_returns', { id: retId, txId: txId, customerId: tx.customerId || '',
        customerName: tx.customerName || '', items: retItems, total: retTotal, hpp: Math.round(retHpp),
        reason: reason || '', cashier: sessionUserName_(auth.session), method: method || 'cash', date: nowIso_() });
      if (method === 'cash' || !method) {
        const sess = readSheet_(ss, 'tk_pos_sessions').filter(function (s) { return s.status === 'open'; })[0];
        if (sess) { sess.cashReturns = round_(sess.cashReturns) + retTotal; upsertRow_(ss, 'tk_pos_sessions', sess); }
      }
      logAudit_(ss, sessionUserName_(auth.session), auth.session.role, 'pos-retur', 'transaksi', txId, 'Retur Rp' + retTotal);
      return { ok: true, returnId: retId, total: retTotal, journalId: jr.id };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}

// Lunasi hutang pelanggan (bayar nanti) — pelunasan penuh.
function gasPayReceivable(token, arId, method) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const ar = findRow_(ss, 'tk_pos_receivables', arId);
      if (!ar) return { ok: false, error: 'Hutang tidak ditemukan.' };
      if (ar.status === 'Lunas') return { ok: false, error: 'Hutang sudah lunas.' };
      const acc = (method === 'transfer' || method === 'qris' || method === 'debit') ? '1110' : '1100';
      const jr = postJournal_({ memo: 'Pelunasan hutang ' + arId, ref: ar.txId, source: 'pos',
        lines: [journalLine_(acc, num_(ar.total), 0), journalLine_('1200', 0, num_(ar.total))] });
      if (!jr.ok) return jr;
      ar.paid = num_(ar.total); ar.status = 'Lunas'; ar.paidAt = nowIso_();
      upsertRow_(ss, 'tk_pos_receivables', ar);
      return { ok: true, journalId: jr.id };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}

/* ------------------------------------------------------------------ */
/* Dokumen penjualan: quotation -> SO -> delivery -> invoice (G1 §0).  */
/* ------------------------------------------------------------------ */
// Hitung subtotal/tax/total dari lines (G1 Lampiran A #6).
function calcDocTotals_(lines, taxOn) {
  let subtotal = 0;
  for (const l of (lines || [])) subtotal += num_(l.price) * num_(l.qty) - num_(l.discount);
  subtotal = Math.max(0, Math.round(subtotal));
  const tax = taxOn ? Math.round(subtotal * PPN_RATE_) : 0;
  return { subtotal: subtotal, tax: tax, total: subtotal + tax };
}

// Buat quotation (nomor dari counter). Lines dinormalisasi (qty<=0 dibuang).
function gasCreateQuotation(token, q) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (!q || !q.customerId) return { ok: false, error: 'Pelanggan wajib dipilih.' };
  const lines = (q.lines || []).filter(function (l) { return num_(l.qty) > 0; });
  if (!lines.length) return { ok: false, error: 'Minimal 1 produk.' };
  return withLock_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const cust = findRow_(ss, 'pelanggan', q.customerId) || {};
    const t = calcDocTotals_(lines, q.taxOn !== false);
    const row = { id: 'q-' + uid_(''), number: 'QUO-' + pad_(nextNumber_('QUO'), 4),
      customerId: q.customerId, customerName: cust.name || q.customerName || '',
      pricelistId: q.pricelistId || '', date: todayStr_(),
      validUntil: q.validUntil || addDaysStr_(todayStr_(), 14),
      lines: lines, subtotal: t.subtotal, tax: t.tax, total: t.total,
      status: 'Draft', salesOrderId: '', createdAt: nowIso_() };
    appendRow_(ss, 'tk_quotations', row);
    return { ok: true, quotation: row };
  });
}

// Konversi quotation -> SO: atomik (cek salesOrderId + tulis SO + ubah status).
function gasConvertQuotationToSO(token, quotationId) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const q = findRow_(ss, 'tk_quotations', quotationId);
      if (!q) return { ok: false, error: 'Quotation tidak ditemukan.' };
      if (q.salesOrderId) return { ok: false, error: 'Quotation sudah pernah dikonversi.' };
      const so = { id: 'so-' + uid_(''), number: 'SO-' + pad_(nextNumber_('SO'), 4),
        customerId: q.customerId, customerName: q.customerName, date: todayStr_(),
        lines: q.lines, subtotal: q.subtotal, tax: q.tax, total: q.total,
        status: 'Quotation', dpAmount: 0, source: 'quotation', quotationId: q.id,
        deliveryStatus: 'Belum Dikirim', dropship: false, invoiceId: '',
        deliveredQty: {}, dropshipDelivered: false, dropshipReceiptId: '' };
      appendRow_(ss, 'tk_sales_orders', so);
      q.status = 'Converted'; q.salesOrderId = so.id;
      upsertRow_(ss, 'tk_quotations', q);
      return { ok: true, salesOrder: so };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}

// Buat SO manual (mis. dari halaman Sales Order / pesanan online selesai).
function gasCreateSalesOrder(token, so) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (!so || (!so.customerId && !so.customerName)) return { ok: false, error: 'Pelanggan wajib diisi.' };
  const lines = (so.lines || []).filter(function (l) { return num_(l.qty) > 0; });
  if (!lines.length) return { ok: false, error: 'Minimal 1 baris produk.' };
  return withLock_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const t = calcDocTotals_(lines, so.taxOn !== false);
    const row = { id: 'so-' + uid_(''), number: 'SO-' + pad_(nextNumber_('SO'), 4),
      customerId: so.customerId, customerName: so.customerName || '',
      date: so.date || todayStr_(), lines: lines,
      subtotal: t.subtotal, tax: t.tax, total: so.total != null ? round_(so.total) : t.total,
      status: so.status || 'Confirmed', dpAmount: 0, source: so.source || 'manual',
      quotationId: so.quotationId || '', deliveryStatus: 'Belum Dikirim',
      dropship: !!so.dropship, invoiceId: '', deliveredQty: {},
      dropshipDelivered: false, dropshipReceiptId: '' };
    appendRow_(ss, 'tk_sales_orders', row);
    return { ok: true, salesOrder: row };
  });
}

// Ubah status SO (dropdown bebas ke semua SO_STATUSES — sesuai perilaku
// React; tanpa guard transisi, kecuali Cancelled memblokir aksi lain).
function gasSetSOStatus(token, soId, status) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const allowed = ['Quotation', 'Confirmed', 'Delivered', 'Invoiced', 'Done', 'Cancelled'];
  if (allowed.indexOf(status) === -1) return { ok: false, error: 'Status SO tidak dikenal.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const so = findRow_(ss, 'tk_sales_orders', soId);
  if (!so) return { ok: false, error: 'Sales Order tidak ditemukan.' };
  so.status = status;
  upsertRow_(ss, 'tk_sales_orders', so);
  return { ok: true, salesOrder: so };
}

// Kirim sebagian/penuh dari SO -> delivery; stok berkurang (kecuali dropship).
function gasCreateDelivery(token, soId, lines, note) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const so = findRow_(ss, 'tk_sales_orders', soId);
      if (!so) return { ok: false, error: 'Sales Order tidak ditemukan.' };
      if (so.status === 'Cancelled' || so.status === 'Quotation') {
        return { ok: false, error: 'SO berstatus ' + so.status + ' tidak bisa dikirim.' };
      }
      const delivered = so.deliveredQty || {};
      const valid = [];
      for (const l of (lines || [])) {
        const ordered = (so.lines || []).filter(function (x) { return String(x.productId) === String(l.productId); })[0];
        if (!ordered) continue;
        const remain = num_(ordered.qty) - num_(delivered[String(l.productId)] || 0);
        const qty = Math.min(Math.max(0, Math.floor(num_(l.qty))), remain);
        if (qty > 0) valid.push({ productId: ordered.productId, name: ordered.name, qty: qty, price: num_(ordered.price), discount: num_(ordered.discount) });
      }
      if (!valid.length) return { ok: false, error: 'Isi jumlah kirim dulu.' };
      if (!so.dropship && String(so.dropship).toLowerCase() !== 'true') {
        applyStockChanges_(ss, valid.map(function (v) { return { productId: v.productId, qty: -v.qty }; }),
          'delivery', so.number, '', '', sessionUserName_(auth.session));
        for (const v of valid) {
          const pick = pickFefoLots_(ss, v.productId, v.qty);
          consumeLots_(ss, pick.picked);
        }
      }
      const doRow = { id: 'do-' + uid_(''), number: 'DO-' + pad_(nextNumber_('DO'), 4),
        salesOrderId: so.id, salesOrderNumber: so.number, customerId: so.customerId,
        customerName: so.customerName, date: todayStr_(), lines: valid,
        status: 'Siap', note: note || '' };
      appendRow_(ss, 'tk_deliveries', doRow);
      for (const v of valid) delivered[String(v.productId)] = num_(delivered[String(v.productId)] || 0) + v.qty;
      so.deliveredQty = delivered;
      const totalOrdered = (so.lines || []).reduce(function (s, x) { return s + num_(x.qty); }, 0);
      const totalSent = Object.keys(delivered).reduce(function (s, k) { return s + num_(delivered[k]); }, 0);
      so.deliveryStatus = (so.dropship || String(so.dropship).toLowerCase() === 'true')
        ? 'Dropship' : (totalSent >= totalOrdered ? 'Terkirim Penuh' : 'Terkirim Sebagian');
      if (so.status === 'Confirmed') so.status = 'Delivered';
      upsertRow_(ss, 'tk_sales_orders', so);
      return { ok: true, delivery: doRow };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}

function gasSetDeliveryStatus(token, deliveryId, status) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (['Siap', 'Dikirim', 'Selesai'].indexOf(status) === -1) return { ok: false, error: 'Status tidak dikenal.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const d = findRow_(ss, 'tk_deliveries', deliveryId);
  if (!d) return { ok: false, error: 'Delivery tidak ditemukan.' };
  const order = { 'Siap': 0, 'Dikirim': 1, 'Selesai': 2 };
  if (order[status] !== order[d.status] + 1) return { ok: false, error: 'Transisi status harus maju satu langkah.' };
  d.status = status;
  upsertRow_(ss, 'tk_deliveries', d);
  return { ok: true, delivery: d };
}

// Buat invoice dari SO (satu SO hanya satu invoice; DP <= total).
function gasCreateInvoiceFromSO(token, soId, dpAmount) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const so = findRow_(ss, 'tk_sales_orders', soId);
      if (!so) return { ok: false, error: 'Sales Order tidak ditemukan.' };
      if (so.invoiceId) return { ok: false, error: 'SO ini sudah punya invoice.' };
      if (so.status === 'Cancelled' || so.status === 'Quotation') {
        return { ok: false, error: 'SO berstatus ' + so.status + ' tidak bisa dibuatkan invoice.' };
      }
      const dp = round_(dpAmount || 0);
      if (dp < 0 || dp > num_(so.total)) return { ok: false, error: 'DP harus 0 s.d. total SO.' };
      return createInvoice_(ss, {
        customerId: so.customerId, customer: so.customerName, total: num_(so.total),
        desc: 'Invoice SO ' + so.number, salesOrderId: so.id, source: 'sales-order',
        lines: so.lines, subtotal: num_(so.subtotal), tax: num_(so.tax), dpAmount: dp
      }, auth.session);
    });
  } catch (e) { return { ok: false, error: e.message }; }
}

// Terbitkan invoice manual + jurnal penerbitan (idempotent via journalId).
function gasCreateInvoice(token, inv) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (!inv || !inv.customer) return { ok: false, error: 'Nama pelanggan wajib diisi.' };
  if (round_(inv.total) <= 0) return { ok: false, error: 'Total harus > 0.' };
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      return createInvoice_(ss, inv, auth.session);
    });
  } catch (e) { return { ok: false, error: e.message }; }
}
function createInvoice_(ss, inv, session) {
  const number = 'INV-' + pad_(nextNumber_('INV'), 4);
  const at = inv.at || todayStr_();
  const dueDate = inv.dueDate || addDaysStr_(at, 14);
  const dp = round_(inv.dpAmount || 0);
  const row = { id: number, number: number, customerId: inv.customerId || '',
    customer: inv.customer, desc: inv.desc || '', date: at, at: at,
    due: dueDate, dueDate: dueDate, total: round_(inv.total),
    status: dp >= round_(inv.total) ? 'Dibayar' : (dp > 0 ? 'DP' : 'Menunggu'),
    payments: dp > 0 ? [{ date: at, amount: dp, method: 'DP', journalId: '' }] : [],
    paidAmount: dp, isDP: dp > 0 && dp < round_(inv.total),
    journalId: '', journalPosted: false, salesOrderId: inv.salesOrderId || '',
    source: inv.source || 'manual', lines: inv.lines || [],
    subtotal: num_(inv.subtotal, round_(inv.total)), tax: num_(inv.tax, 0), dpAmount: dp };
  const jr = postJournal_({ memo: 'Penerbitan invoice ' + number, ref: number, source: 'invoice',
    lines: [journalLine_('1200', row.total, 0), journalLine_('4100', 0, row.total)] });
  if (!jr.ok) return { ok: false, error: 'Jurnal penerbitan gagal: ' + jr.error, warning: 'Invoice tidak dibuat.' };
  row.journalId = jr.id; row.journalPosted = true;
  appendRow_(ss, 'invoice', row);
  if (row.salesOrderId) {
    const so = findRow_(ss, 'tk_sales_orders', row.salesOrderId);
    if (so) { so.invoiceId = row.id; so.status = 'Invoiced'; so.dpAmount = dp; upsertRow_(ss, 'tk_sales_orders', so); }
  }
  logAudit_(ss, sessionUserName_(session), session.role, 'buat-invoice', 'invoice', number, 'Total Rp' + row.total);
  return { ok: true, invoice: row, journalId: jr.id };
}

// Catat pembayaran invoice (nominal <= sisa). Jurnal bayar otomatis.
function gasRecordInvoicePayment(token, invoiceId, amount, method, isDP) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const inv = findRow_(ss, 'invoice', invoiceId);
      if (!inv) return { ok: false, error: 'Invoice tidak ditemukan.' };
      const amt = round_(amount);
      const remaining = Math.max(0, num_(inv.total) - invoicePaid_(inv));
      if (amt <= 0) return { ok: false, error: 'Nominal bayar harus > 0.' };
      if (amt > remaining) return { ok: false, error: 'Jumlah bayar melebihi sisa tagihan Rp' + remaining + '.' };
      const acc = (method === 'Transfer' || method === 'QRIS' || method === 'Debit' || method === 'Bank') ? '1110' : '1100';
      const jr = postJournal_({ memo: 'Pembayaran invoice ' + (inv.number || inv.id), ref: inv.number || inv.id,
        source: 'pembayaran-invoice',
        lines: [journalLine_(acc, amt, 0), journalLine_('1200', 0, amt)] });
      if (!jr.ok) return jr;
      const payments = Array.isArray(inv.payments) ? inv.payments : [];
      payments.push({ date: todayStr_(), amount: amt, method: method || 'Tunai', journalId: jr.id });
      inv.payments = payments;
      inv.paidAmount = invoicePaid_(inv);
      if (isDP) inv.isDP = true;
      inv.status = invoiceDerived_(inv).status;
      upsertRow_(ss, 'invoice', inv);
      return { ok: true, invoice: inv, journalId: jr.id, remaining: Math.max(0, num_(inv.total) - inv.paidAmount) };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}

// Buatkan jurnal penerbitan untuk invoice dari SO yang belum punya jurnal.
function gasSyncInvoiceJournals(token) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  return withLock_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let made = 0, failed = 0;
    for (const inv of readSheet_(ss, 'invoice')) {
      if (inv.journalPosted && inv.journalId) continue;
      if (round_(inv.total) <= 0) { failed++; continue; }
      const jr = postJournal_({ memo: 'Penerbitan invoice ' + (inv.number || inv.id),
        ref: inv.number || inv.id, source: 'invoice',
        lines: [journalLine_('1200', num_(inv.total), 0), journalLine_('4100', 0, num_(inv.total))] });
      if (!jr.ok) { failed++; continue; }
      inv.journalId = jr.id; inv.journalPosted = true;
      upsertRow_(ss, 'invoice', inv);
      made++;
    }
    return { ok: true, made: made, failed: failed };
  });
}

/* ------------------------------------------------------------------ */
/* Toko online publik + pesanan online (G1 §8, G4 §6).                 */
/* Checkout publik TANPA login (Web App "Anyone"); stok baru berkurang */
/* saat admin menandai Dibayar (atomik).                                */
/* ------------------------------------------------------------------ */
function gasGetPublicStore() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheets_(ss);
  const web = readSheet_(ss, 'website')[0] || {};
  const products = readSheet_(ss, 'produk').filter(function (p) { return num_(p.stock) > 0; });
  return { ok: true,
    storeName: web.storeName || web.title || 'Toko Kita',
    contactPhone: web.contactPhone || '', openingHours: web.openingHours || '',
    heroTitle: web.heroTitle || web.title || '', heroSubtitle: web.heroSubtitle || web.subtitle || '',
    heroImageUrl: web.heroImageUrl || '', promoBanner: web.promoBanner || '',
    promoBannerActive: web.promoBannerActive, featuredProductIds: web.featuredProductIds || [],
    couriers: web.couriers || [], isOnlineStoreActive: web.isOnlineStoreActive !== false && String(web.isOnlineStoreActive).toLowerCase() !== 'false',
    seoTitle: web.seoTitle || '', seoDescription: web.seoDescription || '',
    products: products };
}

function gasStoreCheckout(order) {
  if (!order || !order.customerName || !order.phone) return { ok: false, error: 'Nama dan nomor HP wajib diisi.' };
  if (!Array.isArray(order.items) || !order.items.length) return { ok: false, error: 'Keranjang kosong.' };
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const web = readSheet_(ss, 'website')[0] || {};
      if (web.isOnlineStoreActive === false || String(web.isOnlineStoreActive).toLowerCase() === 'false') {
        return { ok: false, error: 'Toko online sedang tidak aktif.' };
      }
      const products = getProductsMap_(ss);
      let subtotal = 0;
      const items = [];
      for (const it of order.items) {
        const p = products[String(it.id || it.productId)];
        if (!p) return { ok: false, error: 'Produk tidak ditemukan: ' + (it.id || it.productId) };
        const qty = Math.max(1, Math.floor(num_(it.qty, 1)));
        if (qty > num_(p.stock)) return { ok: false, error: 'Stok ' + p.name + ' tidak cukup.' };
        subtotal += num_(p.price) * qty;
        items.push({ id: p.id, name: p.name, price: num_(p.price), qty: qty });
      }
      let discount = 0, couponCode = '';
      if (order.couponCode) {
        const c = readSheet_(ss, 'tk_coupons').filter(function (x) { return String(x.code).toUpperCase() === String(order.couponCode).toUpperCase(); })[0];
        if (!c) return { ok: false, error: 'Kupon tidak ditemukan.' };
        if (!c.active || String(c.active).toLowerCase() === 'false') return { ok: false, error: 'Kupon tidak aktif.' };
        if (c.validFrom && todayStr_() < String(c.validFrom).slice(0, 10)) return { ok: false, error: 'Kupon belum berlaku.' };
        if (c.expiresAt && todayStr_() > String(c.expiresAt).slice(0, 10)) return { ok: false, error: 'Kupon sudah kedaluwarsa.' };
        if (num_(c.usageLimit) > 0 && num_(c.usedCount) >= num_(c.usageLimit)) return { ok: false, error: 'Kupon sudah mencapai batas pemakaian.' };
        discount = c.type === 'percent' ? Math.round(subtotal * num_(c.value) / 100) : Math.min(num_(c.value), subtotal);
        couponCode = c.code;
      }
      let shippingCost = 0, courierName = '';
      if (order.courierId && order.courierId !== 'ambil') {
        const couriers = web.couriers || [];
        const cour = couriers.filter(function (x) { return String(x.id) === String(order.courierId); })[0];
        if (!cour) return { ok: false, error: 'Kurir tidak ditemukan.' };
        shippingCost = num_(cour.cost);
        courierName = cour.name;
        if (!order.address) return { ok: false, error: 'Alamat wajib diisi bila dikirim kurir.' };
      }
      const total = Math.max(0, subtotal - discount + shippingCost);
      const number = 'ONL-' + yyyymmdd_() + '-' + pad_(nextNumber_('ONL-' + yyyymmdd_()), 3);
      const row = { id: 'ONL-' + uid_(''), number: number, customerName: order.customerName,
        phone: order.phone, address: order.address || '', items: items, subtotal: subtotal,
        discount: discount, couponCode: couponCode, shippingCost: shippingCost,
        courierId: order.courierId || 'ambil', courierName: courierName, total: total,
        paymentMethod: order.paymentMethod || 'COD', status: 'Menunggu Bayar', resi: '',
        stockApplied: false, txId: '', paidAt: '', shippedAt: '', completedAt: '',
        cancelledAt: '', salesOrderCreated: false, createdAt: nowIso_() };
      appendRow_(ss, 'tk_online_orders', row);
      if (order.draftId) deleteRowById_(ss, 'tk_abandoned_carts', order.draftId);
      if (couponCode) {
        const c = readSheet_(ss, 'tk_coupons').filter(function (x) { return String(x.code) === couponCode; })[0];
        if (c) { c.usedCount = num_(c.usedCount) + 1; upsertRow_(ss, 'tk_coupons', c); }
      }
      return { ok: true, order: row };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}

// Tandai Bayar: cek stok + kurangi stok + tulis tx — SATU transaksi atomik.
function gasOnlineOrderPay(token, orderId) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const o = findRow_(ss, 'tk_online_orders', orderId);
      if (!o) return { ok: false, error: 'Pesanan tidak ditemukan.' };
      if (o.status !== 'Menunggu Bayar') return { ok: false, error: 'Pesanan berstatus ' + o.status + '.' };
      if (o.stockApplied) return { ok: false, error: 'Stok sudah diterapkan untuk pesanan ini.' };
      const products = getProductsMap_(ss);
      const lacking = [];
      for (const it of (o.items || [])) {
        const p = products[String(it.id)];
        if (!p || num_(p.stock) < num_(it.qty)) lacking.push((p ? p.name : it.id) + ' (sisa ' + (p ? num_(p.stock) : 0) + ')');
      }
      if (lacking.length) return { ok: false, error: 'Stok tidak cukup: ' + lacking.join(', ') };
      applyStockChanges_(ss, o.items.map(function (it) { return { productId: it.id, qty: -num_(it.qty) }; }),
        'sale', o.number, '', '', sessionUserName_(auth.session));
      const txId = 'TX-' + uid_('');
      const tx = { id: txId, date: nowIso_(),
        items: o.items.map(function (it) { return { productId: it.id, name: it.name, qty: it.qty, price: it.price, cost: getAverageCost_(ss, it.id) }; }),
        sub: num_(o.subtotal), disc: num_(o.discount), tax: 0, total: num_(o.total),
        method: 'Online Store - ' + (o.paymentMethod || 'COD'),
        customerName: o.customerName + ' - ' + o.phone, status: 'selesai',
        onlineOrderId: o.id, shippingCost: num_(o.shippingCost) };
      appendRow_(ss, 'transaksi', tx);
      o.stockApplied = true; o.status = 'Dibayar'; o.paidAt = nowIso_(); o.txId = txId;
      upsertRow_(ss, 'tk_online_orders', o);
      return { ok: true, order: o, txId: txId };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}
function gasOnlineOrderShip(token, orderId, resi) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (!resi) return { ok: false, error: 'Nomor resi wajib diisi.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const o = findRow_(ss, 'tk_online_orders', orderId);
  if (!o) return { ok: false, error: 'Pesanan tidak ditemukan.' };
  if (o.status !== 'Dibayar') return { ok: false, error: 'Pesanan harus Dibayar dulu.' };
  o.status = 'Dikirim'; o.resi = resi; o.shippedAt = nowIso_();
  upsertRow_(ss, 'tk_online_orders', o);
  return { ok: true, order: o };
}
function gasOnlineOrderComplete(token, orderId) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const o = findRow_(ss, 'tk_online_orders', orderId);
      if (!o) return { ok: false, error: 'Pesanan tidak ditemukan.' };
      if (o.status !== 'Dikirim') return { ok: false, error: 'Pesanan harus Dikirim dulu.' };
      o.status = 'Selesai'; o.completedAt = nowIso_();
      try {
        const so = gasCreateSalesOrder(token, { customerId: '', customerName: o.customerName,
          lines: o.items.map(function (it) { return { productId: it.id, name: it.name, qty: it.qty, price: it.price, discount: 0 }; }),
          taxOn: false, source: 'online', status: 'Quotation' });
        if (so.ok) { o.salesOrderCreated = true; }
      } catch (e) { o.salesOrderCreated = false; }
      upsertRow_(ss, 'tk_online_orders', o);
      return { ok: true, order: o };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}
function gasOnlineOrderCancel(token, orderId) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const o = findRow_(ss, 'tk_online_orders', orderId);
      if (!o) return { ok: false, error: 'Pesanan tidak ditemukan.' };
      if (o.status === 'Selesai' || o.status === 'Dibatalkan') {
        return { ok: false, error: 'Pesanan ' + o.status + ' tidak bisa dibatalkan.' };
      }
      if (o.status === 'Dibayar' && o.stockApplied) {
        applyStockChanges_(ss, o.items.map(function (it) { return { productId: it.id, qty: num_(it.qty) }; }),
          'return', o.number, '', '', sessionUserName_(auth.session));
        if (o.txId) {
          const tx = findRow_(ss, 'transaksi', o.txId);
          if (tx) { tx.status = 'dibatalkan'; upsertRow_(ss, 'transaksi', tx); }
        }
        o.stockApplied = false;
      }
      o.status = 'Dibatalkan'; o.cancelledAt = nowIso_();
      upsertRow_(ss, 'tk_online_orders', o);
      return { ok: true, order: o };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}

// Keranjang terbengkalai: satu draf per sesi (id draf dari klien).
function gasSaveAbandonedCart(cart) {
  if (!cart || !cart.id) return { ok: false, error: 'id draf wajib diisi.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheets_(ss);
  const row = { id: cart.id, customerName: cart.customerName || '', phone: cart.phone || '',
    items: cart.items || [], subtotal: round_(cart.subtotal), createdAt: cart.createdAt || nowIso_(),
    followedUp: !!cart.followedUp, followedUpAt: cart.followedUpAt || '' };
  upsertRow_(ss, 'tk_abandoned_carts', row);
  return { ok: true, cart: row };
}
function gasRecordClick(code) {
  if (!code) return { ok: false, error: 'code wajib diisi.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheets_(ss);
  appendRow_(ss, 'tk_campaign_clicks', { code: String(code), at: nowIso_() });
  const rows = readSheet_(ss, 'tk_campaign_clicks');
  if (rows.length > 500) {
    const sh = ss.getSheetByName('tk_campaign_clicks');
    let left = rows.length;
    while (left > 500) { sh.deleteRow(2); left--; }
  }
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Pembelian, RFQ, tagihan pemasok (G2 §8-§12).                       */
/* ------------------------------------------------------------------ */
// Terima barang PO: stok masuk HANYA di sini (bukan saat PO dibuat).
function gasReceivePO(token, poId, receiveLines, note) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const po = findRow_(ss, 'pembelian', poId);
      if (!po) return { ok: false, error: 'PO tidak ditemukan.' };
      if (po.status === 'Dibatalkan' || po.status === 'Selesai') {
        return { ok: false, error: 'PO ' + po.status + ' tidak bisa diterima.' };
      }
      const items = po.items || [];
      const received = [];
      for (const rl of (receiveLines || [])) {
        const item = items.filter(function (x) { return String(x.productId) === String(rl.productId); })[0];
        if (!item) continue;
        const remain = num_(item.qty) - num_(item.receivedQty);
        const qty = Math.min(Math.max(0, Math.floor(num_(rl.qty))), remain);
        if (qty > 0) {
          item.receivedQty = num_(item.receivedQty) + qty;
          received.push({ productId: item.productId, qty: qty, cost: num_(item.cost) });
        }
      }
      if (!received.length) return { ok: false, error: 'Tidak ada barang yang diterima.' };
      const isDropship = po.isDropship === true || String(po.isDropship).toLowerCase() === 'true';
      const receiptTotal = received.reduce(function (s, r) { return s + r.qty * r.cost; }, 0);
      const receipt = { id: 'rcpt-' + uid_(''), poId: po.id, supplierId: po.supplierId || '',
        date: todayStr_(), items: received, total: receiptTotal,
        isDropship: isDropship, salesOrderId: po.salesOrderId || '', note: note || '' };
      appendRow_(ss, 'tk_receipts', receipt);
      if (isDropship && po.salesOrderId) {
        const so = findRow_(ss, 'tk_sales_orders', po.salesOrderId);
        if (so) { so.dropshipDelivered = true; so.dropshipReceiptId = receipt.id; upsertRow_(ss, 'tk_sales_orders', so); }
      } else {
        const supplierName = (findRow_(ss, 'pemasok', po.supplierId) || {}).name || '';
        applyStockChanges_(ss, received.map(function (r) { return { productId: r.productId, qty: r.qty }; }),
          'purchase', po.id, supplierName, '', sessionUserName_(auth.session));
      }
      po.items = items;
      po.status = derivePOStatus_(po);
      upsertRow_(ss, 'pembelian', po);
      return { ok: true, po: po, receipt: receipt };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}

function gasSetPOStatus(token, poId, status) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const allowed = ['Draft', 'Terkirim', 'Diterima Sebagian', 'Diterima Penuh', 'Selesai', 'Dibatalkan'];
  if (allowed.indexOf(status) === -1) return { ok: false, error: 'Status PO tidak dikenal.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const po = findRow_(ss, 'pembelian', poId);
  if (!po) return { ok: false, error: 'PO tidak ditemukan.' };
  if (status === 'Selesai' && derivePOStatus_(po) !== 'Diterima Penuh') {
    return { ok: false, error: 'PO hanya bisa Selesai dari Diterima Penuh.' };
  }
  if (status === 'Dibatalkan' && ['Diterima Penuh', 'Selesai', 'Dibatalkan'].indexOf(po.status) !== -1) {
    return { ok: false, error: 'PO ' + po.status + ' tidak bisa dibatalkan.' };
  }
  po.status = status;
  upsertRow_(ss, 'pembelian', po);
  return { ok: true, po: po };
}

// RFQ -> PO dari penawaran termurah (RFQ ditutup otomatis).
function gasRFQToPO(token, rfqId, supplierId) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const rfq = findRow_(ss, 'tk_rfqs', rfqId);
      if (!rfq) return { ok: false, error: 'RFQ tidak ditemukan.' };
      const quote = (rfq.quotes || []).filter(function (q) { return String(q.supplierId) === String(supplierId); })[0];
      if (!quote) return { ok: false, error: 'Pemasok ini belum memberi penawaran.' };
      const items = (rfq.items || []).map(function (it) {
        const line = (quote.lines || []).filter(function (l) { return String(l.productId) === String(it.productId); })[0];
        return { productId: it.productId, qty: num_(it.qty), cost: line ? num_(line.price) : 0, receivedQty: 0 };
      });
      const total = items.reduce(function (s, it) { return s + it.qty * it.cost; }, 0);
      const po = { id: 'po-' + uid_(''), supplierId: supplierId, date: todayStr_(),
        items: items, total: total, status: 'Draft', isDropship: false,
        salesOrderId: '', rfqId: rfq.id, notes: 'Dari RFQ ' + rfq.id };
      appendRow_(ss, 'pembelian', po);
      rfq.status = 'Ditutup';
      upsertRow_(ss, 'tk_rfqs', rfq);
      return { ok: true, po: po };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}

// Harga pemasok: tambah = baris baru (append-only); termurah = harga valid
// terakhir per kombinasi pemasok x produk.
function gasCheapestPrice(productId) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheets_(ss);
  const today = todayStr_();
  let best = null;
  for (const r of readSheet_(ss, 'tk_supplier_prices')) {
    if (String(r.productId) !== String(productId)) continue;
    if (r.validUntil && String(r.validUntil).slice(0, 10) < today) continue;
    if (!best || num_(r.price) < num_(best.price)) best = r;
  }
  return { ok: true, cheapest: best };
}
function gasLatestSupplierPrice(supplierId, productId) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheets_(ss);
  const rows = readSheet_(ss, 'tk_supplier_prices').filter(function (r) {
    return String(r.supplierId) === String(supplierId) && String(r.productId) === String(productId);
  });
  rows.sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
  return { ok: true, latest: rows[0] || null };
}

// Buat tagihan pemasok dari porsi PO yang sudah diterima & belum ditagih.
function gasCreateVendorBill(token, poId, dueDate, ppnOn) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const po = findRow_(ss, 'pembelian', poId);
      if (!po) return { ok: false, error: 'PO tidak ditemukan.' };
      const billed = {};
      for (const b of readSheet_(ss, 'tk_vendor_bills')) {
        if (String(b.poId) !== String(poId)) continue;
        for (const it of (b.items || [])) billed[String(it.productId)] = (billed[String(it.productId)] || 0) + num_(it.qty);
      }
      const items = [];
      for (const it of (po.items || [])) {
        const unbilled = num_(it.receivedQty) - (billed[String(it.productId)] || 0);
        if (unbilled > 0) items.push({ productId: it.productId, qty: unbilled, cost: num_(it.cost) });
      }
      if (!items.length) return { ok: false, error: 'Tidak ada barang diterima yang belum ditagih.' };
      const subtotal = items.reduce(function (s, it) { return s + it.qty * it.cost; }, 0);
      const ppnRate = ppnOn ? PPN_RATE_ : 0;
      const ppn = Math.round(subtotal * ppnRate);
      const total = subtotal + ppn;
      const lines = [journalLine_('1300', subtotal, 0)];
      if (ppn > 0) lines.push(journalLine_('2210', ppn, 0));
      lines.push(journalLine_('2100', 0, total));
      const jr = postJournal_({ memo: 'Tagihan pemasok PO ' + po.id, ref: po.id, source: 'purchase', lines: lines });
      if (!jr.ok) return jr;
      const bill = { id: 'bill-' + uid_(''), poId: po.id, supplierId: po.supplierId || '',
        date: todayStr_(), dueDate: dueDate || '', items: items, subtotal: subtotal,
        ppn: ppn, total: total, payments: [], note: '' };
      appendRow_(ss, 'tk_vendor_bills', bill);
      return { ok: true, bill: bill, journalId: jr.id };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}

// Bayar tagihan pemasok (sebagian/penuh). Jurnal: D Hutang 2100 / K Kas/Bank.
function gasPayVendorBill(token, billId, amount, method, note) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const bill = findRow_(ss, 'tk_vendor_bills', billId);
      if (!bill) return { ok: false, error: 'Tagihan tidak ditemukan.' };
      const paid = (bill.payments || []).reduce(function (s, p) { return s + num_(p.amount); }, 0);
      const remaining = Math.max(0, num_(bill.total) - paid);
      const amt = round_(amount);
      if (amt <= 0) return { ok: false, error: 'Jumlah bayar harus > 0.' };
      if (amt > remaining) return { ok: false, error: 'Jumlah bayar melebihi sisa tagihan Rp' + remaining + '.' };
      const acc = (method === 'Bank') ? '1110' : '1100';
      const jr = postJournal_({ memo: 'Bayar tagihan ' + bill.id, ref: bill.id, source: 'purchase',
        lines: [journalLine_('2100', amt, 0), journalLine_(acc, 0, amt)] });
      if (!jr.ok) return jr;
      const payments = bill.payments || [];
      payments.push({ id: uid_('pay_'), date: todayStr_(), amount: amt, method: method || 'Kas', note: note || '' });
      bill.payments = payments;
      upsertRow_(ss, 'tk_vendor_bills', bill);
      return { ok: true, bill: bill, status: deriveBillStatus_(bill), journalId: jr.id };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}

/* ------------------------------------------------------------------ */
/* Gudang, lot, transfer, opname, reorder (G2 §1-§5).                 */
/* ------------------------------------------------------------------ */
function gasTransferStock(token, productId, qty, fromWarehouseId, fromLocationId, toWarehouseId, toLocationId) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      qty = Math.floor(num_(qty));
      if (qty <= 0) return { ok: false, error: 'Qty harus > 0.' };
      if (String(fromWarehouseId) === String(toWarehouseId) && String(fromLocationId || '') === String(toLocationId || '')) {
        return { ok: false, error: 'Gudang/lokasi asal dan tujuan sama.' };
      }
      const pick = pickFefoLots_(ss, productId, qty, fromWarehouseId);
      if (pick.shortfall > 0) return { ok: false, error: 'Stok lot di gudang asal kurang ' + pick.shortfall + ' unit.' };
      const product = findRow_(ss, 'produk', productId);
      const whName = function (id) { const w = findRow_(ss, 'tk_warehouses', id); return w ? w.name : String(id); };
      // Kurangi lot asal (FEFO), gabung/tambah lot tujuan.
      consumeLots_(ss, pick.picked);
      for (const p of pick.picked) {
        const lot = p.lot;
        const existing = readSheet_(ss, 'tk_lots').filter(function (l) {
          return String(l.lotNumber) === String(lot.lotNumber) &&
            String(l.warehouseId) === String(toWarehouseId) &&
            String(l.locationId || '') === String(toLocationId || '');
        })[0];
        if (existing) {
          existing.qty = num_(existing.qty) + num_(p.qty);
          upsertRow_(ss, 'tk_lots', existing);
        } else {
          appendRow_(ss, 'tk_lots', { id: uid_('lot_'), productId: productId,
            lotNumber: lot.lotNumber, serialNumber: lot.serialNumber, qty: p.qty,
            expiryDate: lot.expiryDate || '', warehouseId: toWarehouseId, locationId: toLocationId || '' });
        }
      }
      // Total stok produk TIDAK berubah — hanya lokasi yang pindah.
      // Dua stock move tipe 'delivery' (keluar + masuk).
      const now = nowIso_();
      appendRow_(ss, 'tk_stock_moves', { id: uid_('mv_'), date: now, productId: productId,
        productName: product ? product.name : '', qty: -qty, type: 'delivery',
        ref: 'Transfer', from: whName(fromWarehouseId), to: whName(toWarehouseId), lot: '', user: sessionUserName_(auth.session) });
      appendRow_(ss, 'tk_stock_moves', { id: uid_('mv_'), date: now, productId: productId,
        productName: product ? product.name : '', qty: qty, type: 'delivery',
        ref: 'Transfer', from: whName(fromWarehouseId), to: whName(toWarehouseId), lot: '', user: sessionUserName_(auth.session) });
      return { ok: true };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}

// Simpan & koreksi opname: produk + opname + moves + lot — SATU call.
// entries: [{productId, physicalStock, zone, lotId}]
function gasApplyOpname(token, entries, opnameDate, warehouse, location) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (!Array.isArray(entries) || !entries.length) return { ok: false, error: 'Tidak ada item yang diinput.' };
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const date = opnameDate || todayStr_();
      const products = getProductsMap_(ss);
      const saved = [];
      for (const e of entries) {
        const p = products[String(e.productId)];
        if (!p) continue;
        const physical = Math.max(0, Math.floor(num_(e.physicalStock)));
        const system = num_(p.stock);
        const diff = physical - system;
        p.stock = physical;
        upsertRow_(ss, 'produk', p);
        appendRow_(ss, 'opname', { id: uid_('op'), date: date, productId: p.id,
          productName: p.name, systemStock: system, physicalStock: physical,
          diff: diff, status: 'applied', zone: e.zone || '', warehouse: warehouse || '',
          location: location || '', lotId: e.lotId || '' });
        if (diff !== 0) {
          appendRow_(ss, 'tk_stock_moves', { id: uid_('mv_'), date: nowIso_(),
            productId: p.id, productName: p.name, qty: diff, type: 'opname',
            ref: 'Opname ' + date, from: diff > 0 ? '' : (warehouse || ''),
            to: diff > 0 ? (warehouse || '') : '', lot: e.lotId || '',
            user: sessionUserName_(auth.session) });
          if (e.lotId) {
            const lot = findRow_(ss, 'tk_lots', e.lotId);
            if (lot) { lot.qty = Math.max(0, num_(lot.qty) + diff); upsertRow_(ss, 'tk_lots', lot); }
          }
        }
        saved.push({ productId: p.id, systemStock: system, physicalStock: physical, diff: diff });
      }
      return { ok: true, saved: saved };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}

// Saran reorder: stok <= minQty (aturan, else minStock). Dihitung ulang tiap
// panggil; sheet tk_reorder_suggestions ikut diperbarui.
function gasReorderSuggestions(token) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const rules = {};
  for (const r of readSheet_(ss, 'tk_reorder_rules')) rules[String(r.productId)] = r;
  const suppliers = {};
  for (const s of readSheet_(ss, 'pemasok')) suppliers[String(s.id)] = s;
  const out = [];
  for (const p of readSheet_(ss, 'produk')) {
    const rule = rules[String(p.id)];
    const minQty = rule ? num_(rule.minQty) : num_(p.minStock);
    if (num_(p.stock) > minQty) continue;
    const suggestedQty = rule ? num_(rule.reorderQty) : Math.max(1, minQty - num_(p.stock) + 1);
    const sup = rule ? suppliers[String(rule.supplierId)] : null;
    out.push({ id: uid_('sg_'), productId: p.id, productName: p.name,
      currentStock: num_(p.stock), minQty: minQty, suggestedQty: suggestedQty,
      supplierId: rule ? rule.supplierId : '', supplierName: sup ? sup.name : '',
      date: todayStr_(), status: 'baru' });
  }
  replaceSheet_(ss, 'tk_reorder_suggestions', out);
  return { ok: true, suggestions: out };
}

// Rekonsiliasi stok: products.stock (sumber kebenaran) vs jumlah lot.
function gasReconcileStock(token) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const lotSum = {};
  const lotWh = {};
  for (const l of readSheet_(ss, 'tk_lots')) {
    lotSum[String(l.productId)] = (lotSum[String(l.productId)] || 0) + num_(l.qty);
    lotWh[String(l.productId) + '|' + String(l.warehouseId)] = (lotWh[String(l.productId) + '|' + String(l.warehouseId)] || 0) + num_(l.qty);
  }
  const rows = [];
  for (const p of readSheet_(ss, 'produk')) {
    const ls = lotSum[String(p.id)] || 0;
    const hasLots = readSheet_(ss, 'tk_lots').some(function (l) { return String(l.productId) === String(p.id); });
    rows.push({ productId: p.id, productName: p.name, systemStock: num_(p.stock),
      lotStock: ls, diff: num_(p.stock) - ls, hasLots: hasLots });
  }
  return { ok: true, rows: rows };
}

/* ------------------------------------------------------------------ */
/* Produksi: BoM, MO, Work Order, paket (G2 §6-§7).                    */
/* ------------------------------------------------------------------ */
// Buat paket: komponen keluar stok (boleh minus — hanya peringatan), paket masuk stok.
function gasCreateBundle(token, bundle) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (!bundle || !bundle.name) return { ok: false, error: 'Nama paket wajib diisi.' };
  const items = (bundle.items || []).filter(function (i) { return num_(i.qty) > 0; });
  if (!items.length) return { ok: false, error: 'Minimal 1 komponen.' };
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const makeQty = Math.max(1, Math.floor(num_(bundle.makeQty, 10)));
      const warnings = [];
      const changes = [];
      for (const it of items) {
        const p = findRow_(ss, 'produk', it.productId);
        if (!p) return { ok: false, error: 'Produk komponen tidak ditemukan: ' + it.productId };
        const need = num_(it.qty) * makeQty;
        if (num_(p.stock) - need < 0) warnings.push('Stok ' + p.name + ' akan menjadi minus (' + (num_(p.stock) - need) + ').');
        changes.push({ productId: p.id, qty: -need });
      }
      // Pengurangan stok komponen ditulis DENGAN stock move (perbaikan dari
      // perilaku React yang tanpa jejak — ditandai di SKEMA-SHEETS.md).
      const products = getProductsMap_(ss);
      for (const ch of changes) {
        const p = products[String(ch.productId)];
        // Boleh minus (sesuai perilaku React): tulis apa adanya.
        p.stock = num_(p.stock) + ch.qty;
        upsertRow_(ss, 'produk', p);
        appendRow_(ss, 'tk_stock_moves', { id: uid_('mv_'), date: nowIso_(),
          productId: p.id, productName: p.name, qty: ch.qty, type: 'production',
          ref: 'Paket ' + bundle.name, from: '', to: '', lot: '', user: sessionUserName_(auth.session) });
      }
      const row = { id: uid_('bnd_'), name: bundle.name, price: round_(bundle.price),
        items: items, stock: makeQty };
      appendRow_(ss, 'tk_bundles', row);
      // BoM paket otomatis (productId 'bundle:<id>').
      appendRow_(ss, 'tk_boms', { id: uid_('bom_'), productId: 'bundle:' + row.id,
        name: 'BoM ' + bundle.name, version: 1, active: true, lines: items,
        createdAt: nowIso_(), updatedAt: nowIso_() });
      return { ok: true, bundle: row, warnings: warnings };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}

function gasCreateBom(token, bom) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (!bom || !bom.productId) return { ok: false, error: 'Produk jadi wajib dipilih.' };
  const lines = (bom.lines || []).filter(function (l) { return num_(l.qty) > 0; });
  if (!lines.length) return { ok: false, error: 'Minimal 1 komponen.' };
  if (lines.some(function (l) { return String(l.productId) === String(bom.productId); })) {
    return { ok: false, error: 'Komponen tidak boleh produk jadinya sendiri.' };
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const product = findRow_(ss, 'produk', bom.productId) || {};
  const row = { id: uid_('bom_'), productId: bom.productId, name: bom.name || product.name || '',
    version: 1, active: true, lines: lines, createdAt: nowIso_(), updatedAt: nowIso_() };
  appendRow_(ss, 'tk_boms', row);
  return { ok: true, bom: row };
}
function gasReviseBom(token, bomId, lines) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const old = findRow_(ss, 'tk_boms', bomId);
  if (!old) return { ok: false, error: 'BoM tidak ditemukan.' };
  if (String(old.productId).indexOf('bundle:') === 0) {
    return { ok: false, error: 'BoM paket tidak bisa diubah dari sini.' };
  }
  const clean = (lines || []).filter(function (l) { return num_(l.qty) > 0; });
  if (!clean.length) return { ok: false, error: 'Minimal 1 komponen.' };
  old.active = false; old.updatedAt = nowIso_();
  upsertRow_(ss, 'tk_boms', old);
  const row = { id: uid_('bom_'), productId: old.productId, name: old.name,
    version: num_(old.version) + 1, active: true, lines: clean,
    createdAt: nowIso_(), updatedAt: nowIso_() };
  appendRow_(ss, 'tk_boms', row);
  return { ok: true, bom: row };
}
// Biaya bahan/unit BoM (rekursif sub-BoM, pelindung siklus).
function bomCostPerUnit_(ss, bom, visited) {
  visited = visited || {};
  if (visited[String(bom.id)]) return 0;
  visited[String(bom.id)] = true;
  let total = 0;
  for (const l of (bom.lines || [])) {
    const sub = readSheet_(ss, 'tk_boms').filter(function (b) {
      return String(b.productId) === String(l.productId) && b.active;
    })[0];
    if (sub) total += num_(l.qty) * bomCostPerUnit_(ss, sub, visited);
    else total += num_(l.qty) * getAverageCost_(ss, l.productId);
  }
  return total;
}
function gasCreateMO(token, mo) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (!mo || !mo.bomId) return { ok: false, error: 'BoM wajib dipilih.' };
  if (num_(mo.qtyPlanned) <= 0) return { ok: false, error: 'Qty rencana harus > 0.' };
  return withLock_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const bom = findRow_(ss, 'tk_boms', mo.bomId);
    if (!bom) return { ok: false, error: 'BoM tidak ditemukan.' };
    const unitCost = bomCostPerUnit_(ss, bom, {});
    const components = (bom.lines || []).map(function (l) {
      return { productId: l.productId, qtyNeeded: num_(l.qty) * num_(mo.qtyPlanned),
        qtyConsumed: 0, unitCost: getAverageCost_(ss, l.productId), hasCost: getAverageCost_(ss, l.productId) > 0 };
    });
    const row = { id: uid_('mo_'), code: 'MO-' + pad_(nextNumber_('MO'), 3),
      bomId: bom.id, productId: bom.productId, productName: bom.name,
      qtyPlanned: num_(mo.qtyPlanned), qtyProduced: 0,
      dateStart: mo.dateStart || todayStr_(), dateEnd: mo.dateEnd || '',
      status: 'Draft', reserved: false, overhead: round_(mo.overhead),
      components: components, createdAt: nowIso_(), updatedAt: nowIso_(),
      unitCost: unitCost, totalCost: '' };
    appendRow_(ss, 'tk_mos', row);
    return { ok: true, mo: row };
  });
}
// Cadangan MO lain yang masih Dikonfirmasi/Berjalan (untuk availableStock).
function reservedQty_(ss, productId, excludeMoId) {
  let reserved = 0;
  for (const mo of readSheet_(ss, 'tk_mos')) {
    if (String(mo.id) === String(excludeMoId)) continue;
    if (mo.status !== 'Dikonfirmasi' && mo.status !== 'Berjalan') continue;
    for (const c of (mo.components || [])) {
      if (String(c.productId) === String(productId)) {
        reserved += Math.max(0, num_(c.qtyNeeded) - num_(c.qtyConsumed));
      }
    }
  }
  return reserved;
}
function moShortages_(ss, mo) {
  const products = getProductsMap_(ss);
  const out = [];
  for (const c of (mo.components || [])) {
    const p = products[String(c.productId)];
    const avail = (p ? num_(p.stock) : 0) - reservedQty_(ss, c.productId, mo.id);
    if (avail < num_(c.qtyNeeded)) {
      out.push({ productId: c.productId, productName: p ? p.name : c.productId,
        needed: num_(c.qtyNeeded), available: avail });
    }
  }
  return out;
}
// Transisi MO: confirm | start | complete | cancel.
function gasMoTransition(token, moId, action, payload) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const mo = findRow_(ss, 'tk_mos', moId);
      if (!mo) return { ok: false, error: 'MO tidak ditemukan.' };
      const user = sessionUserName_(auth.session);
      if (action === 'confirm') {
        if (mo.status !== 'Draft') return { ok: false, error: 'Hanya MO Draft yang bisa dikonfirmasi.' };
        const short = moShortages_(ss, mo);
        if (short.length) return { ok: false, error: 'Stok tidak cukup: ' + short.map(function (s) { return s.productName + ' (butuh ' + s.needed + ', tersedia ' + s.available + ')'; }).join(', ') };
        mo.status = 'Dikonfirmasi'; mo.reserved = true;
      } else if (action === 'start') {
        if (mo.status !== 'Dikonfirmasi') return { ok: false, error: 'Hanya MO Dikonfirmasi yang bisa dimulai.' };
        const compCost = (mo.components || []).reduce(function (s, c) { return s + num_(c.qtyNeeded) * num_(c.unitCost); }, 0);
        applyStockChanges_(ss, (mo.components || []).map(function (c) { return { productId: c.productId, qty: -num_(c.qtyNeeded) }; }),
          'production', mo.code, '', '', user);
        for (const c of (mo.components || [])) c.qtyConsumed = num_(c.qtyNeeded);
        const jr = postJournal_({ memo: 'Mulai produksi ' + mo.code, ref: mo.code, source: 'produksi',
          lines: [journalLine_('5100', compCost, 0), journalLine_('1300', 0, compCost)] });
        if (!jr.ok) throw new Error('Jurnal mulai produksi gagal: ' + jr.error);
        mo.status = 'Berjalan';
      } else if (action === 'complete') {
        if (mo.status !== 'Berjalan') return { ok: false, error: 'Hanya MO Berjalan yang bisa diselesaikan.' };
        const produced = Math.max(1, Math.floor(num_((payload || {}).qtyProduced, mo.qtyPlanned)));
        const compCost = (mo.components || []).reduce(function (s, c) { return s + num_(c.qtyConsumed) * num_(c.unitCost); }, 0);
        const woCost = readSheet_(ss, 'tk_work_orders').filter(function (w) { return String(w.moId) === String(mo.id) && w.status === 'Selesai'; })
          .reduce(function (s, w) { return s + (w.subcontract ? num_(w.subcontractCost) : num_(w.hoursActual) * num_(w.hourlyRate)); }, 0);
        const totalCost = compCost + woCost + num_(mo.overhead);
        const unitCost = totalCost / produced;
        let product = findRow_(ss, 'produk', mo.productId);
        if (!product) {
          product = { id: mo.productId, name: mo.productName, emoji: '', price: 0, stock: 0, minStock: 0, discount: 0 };
          appendRow_(ss, 'produk', product);
        }
        product.stock = num_(product.stock) + produced;
        product.cost = Math.round(unitCost);
        upsertRow_(ss, 'produk', product);
        appendRow_(ss, 'tk_stock_moves', { id: uid_('mv_'), date: nowIso_(), productId: product.id,
          productName: product.name, qty: produced, type: 'production', ref: mo.code, from: '', to: '', lot: '', user: user });
        const jr = postJournal_({ memo: 'Selesai produksi ' + mo.code, ref: mo.code, source: 'produksi',
          lines: [journalLine_('1300', totalCost, 0), journalLine_('5100', 0, compCost), journalLine_('5200', 0, woCost + num_(mo.overhead))] });
        if (!jr.ok) throw new Error('Jurnal selesai produksi gagal: ' + jr.error);
        mo.status = 'Selesai'; mo.qtyProduced = produced;
        mo.unitCost = Math.round(unitCost); mo.totalCost = Math.round(totalCost);
      } else if (action === 'cancel') {
        if (mo.status === 'Selesai' || mo.status === 'Dibatalkan') {
          return { ok: false, error: 'MO ' + mo.status + ' tidak bisa dibatalkan.' };
        }
        if (mo.status === 'Berjalan') {
          const compCost = (mo.components || []).reduce(function (s, c) { return s + num_(c.qtyConsumed) * num_(c.unitCost); }, 0);
          applyStockChanges_(ss, (mo.components || []).map(function (c) { return { productId: c.productId, qty: num_(c.qtyConsumed) }; }),
            'production', mo.code, '', '', user);
          const jr = postJournal_({ memo: 'Batal produksi ' + mo.code + ' (kembalikan komponen)', ref: mo.code, source: 'produksi',
            lines: [journalLine_('1300', compCost, 0), journalLine_('5100', 0, compCost)] });
          if (!jr.ok) throw new Error('Jurnal batal produksi gagal: ' + jr.error);
        }
        mo.status = 'Dibatalkan'; mo.reserved = false;
      } else {
        return { ok: false, error: 'Aksi MO tidak dikenal: ' + action };
      }
      mo.updatedAt = nowIso_();
      upsertRow_(ss, 'tk_mos', mo);
      logAudit_(ss, user, auth.session.role, 'mo-' + action, 'tk_mos', mo.code, 'MO ' + mo.code + ' -> ' + mo.status);
      return { ok: true, mo: mo };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}

/* ------------------------------------------------------------------ */
/* HR: absensi SATU tabel `absen` (G5 Temuan 1), izin/cuti, gaji,      */
/* kontrak, rekrutmen, klaim (G3 §7, G5).                              */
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
// Admin mencatat izin (rekaman status 'izin', tanpa check-in/out).
function gasRecordIzinAdmin(token, employeeId, date, note) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const emp = findRow_(ss, 'pegawai', employeeId);
  if (!emp) return { ok: false, error: 'Pegawai tidak ditemukan.' };
  const d = date || todayStr_();
  const row = { id: uid_('att_'), employeeId: employeeId, name: emp.name, date: d,
    in: '', checkIn: '', out: '', checkOut: '', status: 'izin', note: note || '',
    lateMinutes: 0, latIn: '', lngIn: '', distIn: '', photoIn: '', photoOut: '',
    latOut: '', lngOut: '', distOut: '' };
  appendRow_(ss, 'absen', row);
  return { ok: true, record: row };
}

// --- Izin/cuti (tk_leaves). Hanya 'cuti' yang memotong saldo.
function leaveDays_(startDate, endDate) {
  return daysBetween_(startDate, endDate) + 1;
}
function leaveBalances_(ss, year) {
  const accrual = num_(getSetting_(ss, 'leave.accrualPerMonth', 1), 1);
  const annualTotal = num_(getSetting_(ss, 'leave.annualTotal', 12), 12);
  const out = {};
  for (const emp of readSheet_(ss, 'pegawai')) {
    if (emp.active === false || String(emp.active).toLowerCase() === 'false') continue;
    let months = 12;
    if (emp.hireDate) {
      const hire = new Date(String(emp.hireDate).slice(0, 10) + 'T00:00:00+07:00');
      const start = new Date(year + '-01-01T00:00:00+07:00');
      if (hire > start) {
        months = Math.max(0, (new Date(year + '-12-31T00:00:00+07:00').getTime() - hire.getTime()) / (86400000 * 30));
        months = Math.floor(months) + 1;
        months = Math.min(12, months);
      }
    }
    const totalDays = Math.min(annualTotal, months * accrual);
    let used = 0;
    for (const lv of readSheet_(ss, 'tk_leaves')) {
      if (String(lv.employeeId) !== String(emp.id) || lv.type !== 'cuti' || lv.status !== 'disetujui') continue;
      if (String(lv.startDate).slice(0, 4) !== String(year)) continue;
      used += num_(lv.days);
    }
    out[String(emp.id)] = { employeeId: emp.id, year: year, totalDays: totalDays,
      usedDays: used, remainingDays: Math.max(0, totalDays - used) };
  }
  return out;
}
function gasLeaveBalances(token, year) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const y = year || todayStr_().slice(0, 4);
  const balances = leaveBalances_(ss, y);
  let rows = Object.keys(balances).map(function (k) { return balances[k]; });
  replaceSheet_(ss, 'tk_leave_balances', rows);
  // Putaran 2: pegawai hanya melihat saldo miliknya (sheet cache tetap berisi semua).
  if (auth.session.role === 'pegawai') {
    rows = rows.filter(function (b) { return String(b.employeeId) === String(auth.session.employeeId); });
  }
  return { ok: true, year: y, balances: rows };
}
function gasLeaveApply(token, leave) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const employeeId = (auth.session.role === 'admin' && leave.employeeId) ? leave.employeeId : auth.session.employeeId;
  if (!leave || !leave.reason) return { ok: false, error: 'Alasan wajib diisi.' };
  if (!leave.startDate || !leave.endDate) return { ok: false, error: 'Tanggal mulai & selesai wajib diisi.' };
  if (leave.endDate < leave.startDate) return { ok: false, error: 'Tanggal selesai tidak boleh sebelum tanggal mulai.' };
  const days = leaveDays_(leave.startDate, leave.endDate);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  // Double-apply ditolak: ada ajuan 'menunggu' lain di rentang tumpang tindih.
  for (const lv of readSheet_(ss, 'tk_leaves')) {
    if (String(lv.employeeId) !== String(employeeId) || lv.status !== 'menunggu') continue;
    if (leave.startDate <= lv.endDate && leave.endDate >= lv.startDate) {
      return { ok: false, error: 'Sudah ada ajuan menunggu di tanggal yang tumpang tindih.' };
    }
  }
  if (leave.type === 'cuti') {
    const bal = leaveBalances_(ss, String(leave.startDate).slice(0, 4))[String(employeeId)];
    if (bal && days > bal.remainingDays) {
      return { ok: false, error: 'Cuti melebihi sisa saldo (' + bal.remainingDays + ' hari).' };
    }
  }
  const row = { id: uid_('lv_'), employeeId: employeeId, type: leave.type || 'izin',
    startDate: leave.startDate, endDate: leave.endDate, days: days,
    reason: leave.reason, status: 'menunggu', createdAt: nowIso_(), decidedAt: '', decidedBy: '' };
  appendRow_(ss, 'tk_leaves', row);
  return { ok: true, leave: row };
}
function gasLeaveDecide(token, leaveId, approve) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const lv = findRow_(ss, 'tk_leaves', leaveId);
  if (!lv) return { ok: false, error: 'Ajuan tidak ditemukan.' };
  if (lv.status !== 'menunggu') return { ok: false, error: 'Ajuan sudah diputuskan.' };
  if (approve && lv.type === 'cuti') {
    // Saldo dicek ulang saat menyetujui (bisa menipis oleh cuti lain).
    const bal = leaveBalances_(ss, String(lv.startDate).slice(0, 4))[String(lv.employeeId)];
    if (bal && num_(lv.days) > bal.remainingDays) {
      return { ok: false, error: 'Saldo cuti sudah menipis (' + bal.remainingDays + ' hari). Ajuan tetap menunggu.' };
    }
  }
  lv.status = approve ? 'disetujui' : 'ditolak';
  lv.decidedAt = nowIso_(); lv.decidedBy = 'Admin';
  upsertRow_(ss, 'tk_leaves', lv);
  return { ok: true, leave: lv };
}

// --- Kontrak: satu pegawai hanya satu kontrak aktif.
function gasCreateContract(token, contract) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  if (!contract || !contract.employeeId) return { ok: false, error: 'Pegawai wajib dipilih.' };
  if (!contract.startDate) return { ok: false, error: 'Tanggal mulai wajib diisi.' };
  if (contract.endDate && contract.endDate < contract.startDate) {
    return { ok: false, error: 'Tanggal berakhir tidak boleh sebelum tanggal mulai.' };
  }
  if (num_(contract.baseSalary) < 0 || num_(contract.allowance) < 0) {
    return { ok: false, error: 'Gaji/tunjangan tidak boleh negatif.' };
  }
  return withLock_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    for (const c of readSheet_(ss, 'tk_contracts')) {
      if (String(c.employeeId) === String(contract.employeeId) && c.status === 'aktif') {
        c.status = 'berakhir'; upsertRow_(ss, 'tk_contracts', c);
      }
    }
    const row = { id: uid_('ct_'), employeeId: contract.employeeId,
      type: contract.type || 'Kontrak', startDate: contract.startDate,
      endDate: contract.endDate || '', baseSalary: round_(contract.baseSalary),
      allowance: round_(contract.allowance), status: 'aktif', createdAt: nowIso_() };
    appendRow_(ss, 'tk_contracts', row);
    return { ok: true, contract: row };
  });
}
function activeContract_(ss, employeeId) {
  const today = todayStr_();
  for (const c of readSheet_(ss, 'tk_contracts')) {
    if (String(c.employeeId) !== String(employeeId) || c.status !== 'aktif') continue;
    if (c.endDate && String(c.endDate).slice(0, 10) < today) continue;
    return c;
  }
  return null;
}
function effectivePay_(ss, emp) {
  const c = activeContract_(ss, emp.id);
  if (c) return { base: num_(c.baseSalary), allowance: num_(c.allowance), source: 'kontrak' };
  return { base: num_(emp.baseSalary), allowance: num_(emp.allowance), source: 'pegawai' };
}

// --- Slip gaji (G5 §8). Bonus/potongan DISIMPAN di sheet gaji (temuan G5 #4).
function gasPayrollCompute(token, month) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const m = month || todayStr_().slice(0, 7);
  const normalHours = num_(getSetting_(ss, 'overtime.normalHoursPerDay', 8), 8);
  const multiplier = num_(getSetting_(ss, 'overtime.multiplier', 1.5), 1.5);
  const ratePerHour = getSetting_(ss, 'overtime.ratePerHour', '');
  const lateFine = num_(getSetting_(ss, 'overtime.lateFine', 10000), 10000);
  const HOURS_PER_MONTH = 173;
  const rates = {};
  for (const r of readSheet_(ss, 'tk_salaries')) rates[String(r.role)] = num_(r.rate);
  const DEFAULT_RATE = { 'Kasir': 120000, 'Gudang': 110000, 'Manager': 220000 };
  const slips = [];
  for (const emp of readSheet_(ss, 'pegawai')) {
    if (emp.active === false || String(emp.active).toLowerCase() === 'false') continue;
    if (auth.session.role === 'pegawai' && auth.session.employeeId !== String(emp.id)) continue;
    const recs = readSheet_(ss, 'absen').filter(function (r) {
      return String(r.employeeId) === String(emp.id) &&
        String(r.date || String(r.in || '').slice(0, 10)).slice(0, 7) === m;
    });
    let hadir = 0, telat = 0, izinHari = 0, otHours = 0;
    for (const r of recs) {
      if (r.status === 'izin') { izinHari++; continue; }
      if (r.status === 'terlambat') telat++;
      if (r.status === 'hadir' || r.status === 'terlambat') hadir++;
      if (r.checkIn && r.checkOut && r.status !== 'izin') {
        const durH = (new Date(r.checkOut).getTime() - new Date(r.checkIn).getTime()) / 3600000;
        const normal = normalHours;
        otHours += Math.max(0, Math.floor((durH - normal) * 2) / 2);
      }
    }
    const pay = effectivePay_(ss, emp);
    const dailyRate = rates[String(emp.role)] != null ? rates[String(emp.role)]
      : (DEFAULT_RATE[emp.role] != null ? DEFAULT_RATE[emp.role] : 100000);
    const base = pay.source === 'kontrak' ? pay.base : hadir * dailyRate;
    const allowance = pay.source === 'kontrak' ? pay.allowance : 0;
    const otRate = ratePerHour !== '' ? num_(ratePerHour) : (pay.base / HOURS_PER_MONTH) * multiplier;
    const otPay = Math.round(otHours * otRate);
    const dendaTelat = telat * lateFine;
    const prev = findRow_(ss, 'gaji', String(emp.id) + '-' + m);
    const bonus = prev ? num_(prev.bonus) : 0;
    const potonganLain = prev ? num_(prev.potonganLain) : 0;
    const total = Math.round(base + allowance + otPay + bonus - (potonganLain + dendaTelat));
    const row = { id: String(emp.id) + '-' + m, employeeId: emp.id, bulan: m,
      jumlah: total, base: Math.round(base), allowance: Math.round(allowance),
      otHours: otHours, otPay: otPay, lateFine: dendaTelat, bonus: bonus,
      potonganLain: potonganLain, total: total, hadir: hadir, telat: telat, izinHari: izinHari };
    upsertRow_(ss, 'gaji', row);
    slips.push({ employeeId: emp.id, name: emp.name, role: emp.role, month: m,
      base: row.base, allowance: row.allowance, otHours: otHours, otPay: otPay,
      lateFine: dendaTelat, bonus: bonus, potonganLain: potonganLain,
      hadir: hadir, telat: telat, izinHari: izinHari, total: total,
      paySource: pay.source });
  }
  return { ok: true, month: m, slips: slips };
}
function gasPayrollSetAdjustments(token, employeeId, month, bonus, potonganLain) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const row = findRow_(ss, 'gaji', String(employeeId) + '-' + month);
  if (!row) return { ok: false, error: 'Slip belum dihitung untuk bulan ini. Hitung dulu.' };
  row.bonus = round_(bonus); row.potonganLain = round_(potonganLain);
  row.total = Math.round(num_(row.base) + num_(row.allowance) + num_(row.otPay) + row.bonus - (row.potonganLain + num_(row.lateFine)));
  row.jumlah = row.total;
  upsertRow_(ss, 'gaji', row);
  return { ok: true, slip: row };
}

// --- Rekrutmen: angkat pelamar jadi pegawai (PIN awal acak, bukan 1234).
function gasRecruitHire(token, applicantId) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  return withLock_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const apl = findRow_(ss, 'tk_recruitment_applicants', applicantId);
    if (!apl) return { ok: false, error: 'Pelamar tidak ditemukan.' };
    if (apl.stage !== 'Diterima') return { ok: false, error: 'Pelamar belum di tahap Diterima.' };
    if (apl.employeeId) return { ok: false, error: 'Pelamar sudah jadi pegawai.' };
    const job = findRow_(ss, 'tk_recruitment_jobs', apl.jobId);
    if (!job) return { ok: false, error: 'Lowongan sudah tidak ada.' };
    let username = String(apl.name).toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '') || 'pegawai';
    const taken = {};
    for (const e of readSheet_(ss, 'pegawai')) taken[String(e.username || '').toLowerCase()] = true;
    let n = 1, uname = username;
    while (taken[uname]) { n++; uname = username + n; }
    let pin = '';
    do { pin = String(Math.floor(1000 + Math.random() * 9000)); } while (pin === '1234');
    const emp = { id: 'e' + Date.now(), name: apl.name, role: job.title,
      department: job.department || '', hireDate: todayStr_(), contractType: 'Kontrak',
      baseSalary: num_(job.salaryOffer), allowance: 0, phone: apl.phone || '', address: '',
      username: uname, pin: hashPin_(pin), active: true, mustChangePin: true };
    appendRow_(ss, 'pegawai', emp);
    apl.employeeId = emp.id; apl.stage = 'Diterima';
    upsertRow_(ss, 'tk_recruitment_applicants', apl);
    return { ok: true, employee: emp, pinAwal: pin,
      note: 'Sampaikan PIN awal ini ke pegawai dan minta segera mengganti PIN.' };
  });
}

/* ------------------------------------------------------------------ */
/* Keuangan: pengeluaran, buku kas, klaim, rekonsiliasi bank (G3).     */
/* ------------------------------------------------------------------ */
const EXPENSE_ACCOUNT_BY_CATEGORY = {
  'Gaji': '5300', 'Sewa': '5200', 'Listrik & Air': '5200', 'Transport': '5200',
  'Bahan baku': '5100', 'Lain-lain': '5200'
};
// Catat pengeluaran: jurnal DULU, baru simpan baris expense (dengan journalId).
function gasRecordExpense(token, exp) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (!exp || !exp.desc) return { ok: false, error: 'Keterangan wajib diisi.' };
  if (round_(exp.amount) <= 0) return { ok: false, error: 'Jumlah harus > 0.' };
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const expenseAccount = exp.expenseAccount || EXPENSE_ACCOUNT_BY_CATEGORY[exp.cat || exp.category] || '5200';
      const source = (exp.source === '1110') ? '1110' : '1100';
      const jr = postJournal_({ memo: 'Pengeluaran: ' + exp.desc + ' (' + (exp.cat || exp.category || 'Lain-lain') + ')',
        ref: '', source: 'pengeluaran', date: (exp.at || '').slice(0, 10) || todayStr_(),
        lines: [journalLine_(expenseAccount, round_(exp.amount), 0), journalLine_(source, 0, round_(exp.amount))] });
      if (!jr.ok) return jr;
      const row = { id: 'x' + Date.now(), date: (exp.at || '').slice(0, 10) || todayStr_(),
        category: exp.cat || exp.category || 'Lain-lain', note: exp.desc, amount: round_(exp.amount),
        desc: exp.desc, cat: exp.cat || exp.category || 'Lain-lain', at: exp.at || nowIso_(),
        source: source, journalId: jr.id, expenseAccount: expenseAccount };
      appendRow_(ss, 'pengeluaran', row);
      return { ok: true, expense: row, journalId: jr.id };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}
// Sinkronisasi pengeluaran lama tanpa jurnal (idempotent via journalId;
// pakai source tersimpan bila ada, fallback Kas 1100).
function gasSyncLegacyExpenses(token) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  return withLock_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let made = 0, failed = 0;
    for (const ex of readSheet_(ss, 'pengeluaran')) {
      if (ex.journalId) continue;
      const expenseAccount = ex.expenseAccount || EXPENSE_ACCOUNT_BY_CATEGORY[ex.cat || ex.category] || '5200';
      const source = (ex.source === '1110') ? '1110' : '1100';
      const jr = postJournal_({ memo: 'Pengeluaran: ' + (ex.desc || ex.note || '') + ' (' + (ex.cat || ex.category || 'Lain-lain') + ')',
        ref: '', source: 'pengeluaran', date: String(ex.date || ex.at || '').slice(0, 10) || todayStr_(),
        lines: [journalLine_(expenseAccount, num_(ex.amount), 0), journalLine_(source, 0, num_(ex.amount))] });
      if (!jr.ok) { failed++; continue; }
      ex.journalId = jr.id; ex.expenseAccount = expenseAccount;
      upsertRow_(ss, 'pengeluaran', ex);
      made++;
    }
    return { ok: true, made: made, failed: failed };
  });
}
// Buku kas cepat (G3 §1): pemasukan/pengeluaran via jurnal 2 baris.
function gasRecordCashBook(token, entry) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (!entry || !entry.category) return { ok: false, error: 'Kategori wajib diisi.' };
  if (round_(entry.amount) <= 0) return { ok: false, error: 'Jumlah harus > 0.' };
  const cashAcc = (entry.cashAccount === '1110') ? '1110' : '1100';
  if (entry.counterAccount === cashAcc) return { ok: false, error: 'Akun lawan tidak boleh akun kas yang sama.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const acc = findAccount_(ss, entry.counterAccount);
  if (!acc) return { ok: false, error: 'Akun lawan tidak dikenal.' };
  const memo = entry.category + (entry.note ? ' — ' + entry.note : '');
  let lines;
  if (entry.type === 'masuk') {
    if (['pendapatan', 'kewajiban', 'aset'].indexOf(acc.type) === -1) {
      return { ok: false, error: 'Pemasukan: akun lawan harus pendapatan/kewajiban/aset.' };
    }
    lines = [journalLine_(cashAcc, entry.amount, 0), journalLine_(entry.counterAccount, 0, entry.amount)];
  } else if (entry.type === 'keluar') {
    if (['beban', 'aset', 'kewajiban'].indexOf(acc.type) === -1) {
      return { ok: false, error: 'Pengeluaran: akun lawan harus beban/aset/kewajiban.' };
    }
    lines = [journalLine_(entry.counterAccount, entry.amount, 0), journalLine_(cashAcc, 0, entry.amount)];
  } else return { ok: false, error: 'Jenis harus masuk/keluar.' };
  return withLock_(function () {
    return postJournal_({ memo: memo, ref: '', source: 'buku-kas', lines: lines });
  });
}
// Bayar klaim (G3 §7): SATU jalur jurnal + isi journalId & expenseAccount
// pada baris expense (perbaikan celah duplikasi beban).
function gasPayClaim(token, claimId) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const claim = findRow_(ss, 'tk_expense_claims', claimId);
      if (!claim) return { ok: false, error: 'Klaim tidak ditemukan.' };
      if (claim.status !== 'Disetujui') return { ok: false, error: 'Hanya klaim Disetujui yang bisa dibayar.' };
      const emp = findRow_(ss, 'pegawai', claim.employeeId) || {};
      const jr = postJournal_({ memo: 'Bayar klaim ' + (emp.name || claim.employeeId) + ': ' + claim.desc,
        ref: claim.id, source: 'klaim-pengeluaran',
        lines: [journalLine_('5200', num_(claim.amount), 0), journalLine_('1100', 0, num_(claim.amount))] });
      if (!jr.ok) return jr;
      appendRow_(ss, 'pengeluaran', { id: 'x' + Date.now(), date: todayStr_(),
        category: 'Lain-lain', note: 'Klaim ' + (emp.name || '') + ': ' + claim.desc,
        amount: round_(claim.amount), desc: 'Klaim ' + (emp.name || '') + ': ' + claim.desc,
        cat: 'Lain-lain', at: nowIso_(), source: '1100',
        journalId: jr.id, expenseAccount: '5200' });
      claim.status = 'Dibayar'; claim.paidAt = nowIso_();
      upsertRow_(ss, 'tk_expense_claims', claim);
      return { ok: true, claim: claim, journalId: jr.id };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}
function gasDecideClaim(token, claimId, approve) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const claim = findRow_(ss, 'tk_expense_claims', claimId);
  if (!claim) return { ok: false, error: 'Klaim tidak ditemukan.' };
  if (claim.status !== 'Diajukan') return { ok: false, error: 'Klaim sudah diputuskan.' };
  claim.status = approve ? 'Disetujui' : 'Ditolak';
  claim.decidedAt = nowIso_();
  upsertRow_(ss, 'tk_expense_claims', claim);
  return { ok: true, claim: claim };
}
function gasSubmitClaim(token, claim) {
  const auth = requireAuth_(token, ['pegawai']);
  if (!auth.ok) return auth;
  if (!claim || !claim.desc) return { ok: false, error: 'Keterangan wajib diisi.' };
  if (round_(claim.amount) <= 0) return { ok: false, error: 'Nominal harus > 0.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const row = { id: uid_('clm_'), employeeId: auth.session.employeeId,
    date: claim.date || todayStr_(), desc: claim.desc, amount: round_(claim.amount),
    note: claim.note || '', status: 'Diajukan', createdAt: nowIso_(), decidedAt: '', paidAt: '' };
  appendRow_(ss, 'tk_expense_claims', row);
  return { ok: true, claim: row };
}
// Rekonsiliasi bank: impor mutasi (baris sudah diparse klien dari CSV),
// tandai cocok, jurnal penyesuaian, batalkan cocok.
function gasBankImport(token, rows) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  if (!Array.isArray(rows) || rows.length < 1) return { ok: false, error: 'Tidak ada baris mutasi.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const existing = readSheet_(ss, 'tk_bank_statements');
  const seen = {};
  for (const r of existing) seen[[r.date, r.desc, r.debit, r.credit].join('|')] = true;
  let added = 0, skipped = 0;
  for (const r of rows) {
    if (!r.date || (num_(r.debit) === 0 && num_(r.credit) === 0)) { skipped++; continue; }
    const key = [r.date, r.desc || '', num_(r.debit), num_(r.credit)].join('|');
    if (seen[key]) { skipped++; continue; } // dedup impor ulang file yang sama
    seen[key] = true;
    appendRow_(ss, 'tk_bank_statements', { id: 'STMT-' + new Date().getTime().toString(36) + '-' + added,
      date: String(r.date).slice(0, 10), desc: r.desc || '', debit: num_(r.debit),
      credit: num_(r.credit), importedAt: nowIso_() });
    added++;
  }
  if (added === 0) return { ok: false, error: 'Tidak ada baris valid / semua duplikat.', added: 0, skipped: skipped };
  return { ok: true, added: added, skipped: skipped };
}
function gasBankMatch(token, statementId, journalId) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const stmt = findRow_(ss, 'tk_bank_statements', statementId);
  if (!stmt) return { ok: false, error: 'Mutasi tidak ditemukan.' };
  const journal = findRow_(ss, 'tk_journal', journalId);
  if (!journal) return { ok: false, error: 'Jurnal tidak ditemukan.' };
  const already = readSheet_(ss, 'tk_bank_recon').some(function (r) { return String(r.journalId) === String(journalId); });
  if (already) return { ok: false, error: 'Baris jurnal ini sudah dicocokkan.' };
  const jLines = journal.lines || [];
  const jNet = jLines.filter(function (l) { return String(l.account) === '1110'; })
    .reduce(function (s, l) { return s + num_(l.debit) - num_(l.credit); }, 0);
  const sNet = num_(stmt.debit) - num_(stmt.credit);
  const rec = { id: 'REC-' + new Date().getTime().toString(36), statementId: statementId,
    journalId: journalId, matchedAt: nowIso_(), amountMatch: jNet === sNet, adjustment: false };
  appendRow_(ss, 'tk_bank_recon', rec);
  return { ok: true, recon: rec, amountMatch: rec.amountMatch };
}
function gasBankAdjustment(token, statementId, kind, counterAccount) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const stmt = findRow_(ss, 'tk_bank_statements', statementId);
      if (!stmt) return { ok: false, error: 'Mutasi tidak ditemukan.' };
      const nominal = num_(stmt.debit) > 0 ? num_(stmt.debit) : num_(stmt.credit);
      if (nominal <= 0) return { ok: false, error: 'Nominal mutasi 0.' };
      let jr;
      if (kind === 'biaya') {
        jr = postJournal_({ memo: 'Penyesuaian rekonsiliasi bank: ' + (stmt.desc || ''),
          ref: stmt.id, source: 'penyesuaian',
          lines: [journalLine_(counterAccount || '5200', nominal, 0), journalLine_('1110', 0, nominal)] });
      } else if (kind === 'masuk') {
        jr = postJournal_({ memo: 'Penyesuaian rekonsiliasi bank: ' + (stmt.desc || ''),
          ref: stmt.id, source: 'penyesuaian',
          lines: [journalLine_('1110', nominal, 0), journalLine_(counterAccount || '5200', 0, nominal)] });
      } else return { ok: false, error: 'Jenis penyesuaian harus biaya/masuk.' };
      if (!jr.ok) return jr;
      const rec = { id: 'REC-' + new Date().getTime().toString(36), statementId: statementId,
        journalId: jr.id, matchedAt: nowIso_(), amountMatch: true, adjustment: true };
      appendRow_(ss, 'tk_bank_recon', rec);
      return { ok: true, recon: rec, journalId: jr.id };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}

/* ------------------------------------------------------------------ */
/* CRM, pemasaran, pengaturan, laporan (G1 §11-12, G4, G6).            */
/* ------------------------------------------------------------------ */
// Skor lead (G1 Lampiran A #12): maks 100.
function leadScore_(ss, lead) {
  let s = 0;
  const b = num_(lead.budget);
  if (b >= 1000000) s += 30; else if (b >= 200000) s += 20; else if (b > 0) s += 10;
  s += (lead.source === 'Toko Online') ? 15 : 10;
  if (lead.stage === 'Negosiasi') s += 25;
  else if (lead.stage === 'Dihubungi') s += 15;
  else if (lead.stage === 'Menang') s += 40;
  const doneActs = readSheet_(ss, 'tk_crm_activities').filter(function (a) {
    return String(a.leadId) === String(lead.id) && (a.done === true || String(a.done).toLowerCase() === 'true');
  }).length;
  s += Math.min(15, doneActs * 5);
  return Math.min(100, s);
}
function gasLeadScore(token, leadId) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const lead = findRow_(ss, 'tk_crm_leads', leadId);
  if (!lead) return { ok: false, error: 'Lead tidak ditemukan.' };
  return { ok: true, score: leadScore_(ss, lead) };
}
// Konversi lead -> pelanggan (cari by phone persis; lead -> Menang).
function gasConvertLeadToCustomer(token, leadId) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const lead = findRow_(ss, 'tk_crm_leads', leadId);
  if (!lead) return { ok: false, error: 'Lead tidak ditemukan.' };
  let cust = readSheet_(ss, 'pelanggan').filter(function (c) { return String(c.phone) === String(lead.phone) && lead.phone; })[0];
  if (!cust) {
    cust = { id: 'c' + Date.now(), name: lead.name, phone: lead.phone || '', note: lead.note || '' };
    appendRow_(ss, 'pelanggan', cust);
  }
  lead.stage = 'Menang';
  upsertRow_(ss, 'tk_crm_leads', lead);
  return { ok: true, customer: cust };
}
// Riwayat pelanggan: SO + transaksi POS + invoice + poin + total belanja
// (invoice TIDAK dijumlahkan ke total belanja — sesuai perilaku React).
function gasCustomerHistory(token, customerId) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const cust = findRow_(ss, 'pelanggan', customerId);
  if (!cust) return { ok: false, error: 'Pelanggan tidak ditemukan.' };
  const sos = readSheet_(ss, 'tk_sales_orders').filter(function (so) { return String(so.customerId) === String(customerId); });
  const txs = readSheet_(ss, 'transaksi').filter(function (t) {
    return String(t.customerId) === String(customerId) || String(t.customerName) === String(cust.name);
  });
  const invs = readSheet_(ss, 'invoice').filter(function (i) {
    return String(i.customerId) === String(customerId) || String(i.customer) === String(cust.name);
  }).map(function (i) { const d = invoiceDerived_(i); i.derivedStatus = d.status; i.remaining = d.remaining; return i; });
  const loyalty = findRow_(ss, 'tk_loyalty', customerId);
  const totalBelanja = sos.reduce(function (s, so) { return s + num_(so.total); }, 0) +
    txs.reduce(function (s, t) { return s + num_(t.total); }, 0);
  return { ok: true, customer: cust, salesOrders: sos, transactions: txs, invoices: invs,
    loyaltyPoints: loyalty ? num_(loyalty.points) : 0, totalBelanja: totalBelanja };
}

// Data portal pelanggan — SATU-SATUNYA jalur baca peran portal (putaran 2).
// Hanya data milik pelanggan pemilik token, difilter SERVER (bukan klien):
// profil, quotation, pesanan (SO), pengiriman, tagihan (invoice + status
// turunan + sisa), pembayaran (entri payments di invoice miliknya), poin.
// gasGet/gasAll menolak peran portal; gasGetSettings juga tetap menolaknya.
function gasPortalData(token) {
  const auth = requireAuth_(token, ['portal']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const cid = String(auth.session.employeeId);
  const cust = findRow_(ss, 'pelanggan', cid);
  if (!cust) return { ok: false, error: 'Pelanggan tidak ditemukan.' };
  const quos = readSheet_(ss, 'tk_quotations').filter(function (q) { return String(q.customerId) === cid; });
  const sos = readSheet_(ss, 'tk_sales_orders').filter(function (s) { return String(s.customerId) === cid; });
  const dos = readSheet_(ss, 'tk_deliveries').filter(function (d) { return String(d.customerId) === cid; });
  const invs = readSheet_(ss, 'invoice').filter(function (i) { return String(i.customerId) === cid; })
    .map(function (i) {
      const d = invoiceDerived_(i);
      i.derivedStatus = d.status; i.paid = d.paid; i.remaining = d.remaining;
      i.dueDate = d.dueDate; i.daysOverdue = d.daysOverdue;
      return i;
    });
  const payments = [];
  for (const inv of invs) {
    for (const p of (Array.isArray(inv.payments) ? inv.payments : [])) {
      payments.push({ invoiceId: inv.id, invoiceNumber: inv.number || inv.id,
        date: p.date || '', amount: num_(p.amount), method: p.method || '',
        journalId: p.journalId || '', isDP: !!p.isDP });
    }
  }
  payments.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
  const loyalty = findRow_(ss, 'tk_loyalty', cid);
  return { ok: true,
    customer: { id: cust.id, name: cust.name, phone: cust.phone || '', email: cust.email || '',
      pricelistId: cust.pricelistId || '', note: cust.note || '' },
    quotations: quos, salesOrders: sos, deliveries: dos, invoices: invs,
    payments: payments, loyaltyPoints: loyalty ? num_(loyalty.points) : 0,
    totalTagihanSisa: invs.reduce(function (s, i) { return s + num_(i.remaining); }, 0) };
}

// Kampanye: bangun antrean kirim ke segmen pelanggan nyata.
// status 'terkirim' = link wa.me/mailto SUDAH DIBUKA (bukan konfirmasi sampai).
// SMS tidak pernah bisa ditandai terkirim (tidak ada layanan pengiriman).
function gasBuildCampaignQueue(token, payload) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (!payload || !payload.message) return { ok: false, error: 'Pesan tidak boleh kosong.' };
  const channel = payload.channel || 'WhatsApp';
  if (['WhatsApp', 'Email', 'SMS'].indexOf(channel) === -1) return { ok: false, error: 'Channel tidak dikenal.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const customers = readSheet_(ss, 'pelanggan');
  const txs = readSheet_(ss, 'transaksi');
  const everBought = {};
  for (const t of txs) {
    if (t.customerId) everBought['id:' + t.customerId] = true;
    if (t.customerName) everBought['name:' + String(t.customerName).toLowerCase()] = true;
    const m = String(t.customerName || '').match(/^(.*?)\s*-\s*(\d+)/);
    if (m) everBought['phone:' + phoneDigits_(m[2])] = true;
  }
  let audience = customers;
  if (payload.segment === 'pernah_beli') {
    audience = customers.filter(function (c) {
      return everBought['id:' + c.id] || everBought['name:' + String(c.name).toLowerCase()] ||
        everBought['phone:' + phoneDigits_(c.phone)];
    });
  } else if (payload.segment === 'belum_beli') {
    audience = customers.filter(function (c) {
      return !(everBought['id:' + c.id] || everBought['name:' + String(c.name).toLowerCase()] ||
        everBought['phone:' + phoneDigits_(c.phone)]);
    });
  }
  const campaign = payload.campaignId ? findRow_(ss, 'tk_campaigns', payload.campaignId) : null;
  let created = 0, skipped = 0;
  for (const c of audience) {
    const reachable = (channel === 'Email') ? !!c.email : !!c.phone;
    if (!reachable) { skipped++; continue; }
    appendRow_(ss, 'tk_campaign_queue', { id: uid_('Q-'), campaignId: campaign ? campaign.id : '',
      campaignName: campaign ? campaign.name : '', channel: channel,
      recipient: c.name, phone: c.phone || '', email: c.email || '',
      message: payload.message, status: 'antrean', sentAt: '', sentVia: '', createdAt: nowIso_() });
    created++;
  }
  if (created === 0) return { ok: false, error: 'Tidak ada penerima yang bisa dikirimi lewat ' + channel + '.', skipped: skipped };
  return { ok: true, created: created, skipped: skipped };
}
function gasCampaignMarkSent(token, queueId, sentVia) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const q = findRow_(ss, 'tk_campaign_queue', queueId);
  if (!q) return { ok: false, error: 'Antrean tidak ditemukan.' };
  if (q.channel === 'SMS') return { ok: false, error: 'SMS butuh layanan pengiriman (API). Belum terhubung.' };
  if (q.status !== 'antrean') return { ok: false, error: 'Entri sudah ' + q.status + '.' };
  q.status = 'terkirim'; q.sentAt = nowIso_(); q.sentVia = sentVia || (q.channel === 'WhatsApp' ? 'wa.me (WhatsApp dibuka)' : 'mailto: (aplikasi email dibuka)');
  upsertRow_(ss, 'tk_campaign_queue', q);
  return { ok: true, queue: q };
}
function gasCampaignMarkFailed(token, queueId) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const q = findRow_(ss, 'tk_campaign_queue', queueId);
  if (!q) return { ok: false, error: 'Antrean tidak ditemukan.' };
  if (q.status !== 'antrean') return { ok: false, error: 'Entri sudah ' + q.status + '.' };
  q.status = 'gagal';
  upsertRow_(ss, 'tk_campaign_queue', q);
  return { ok: true, queue: q };
}
// Link WhatsApp untuk satu penerima (pesan sudah di-render per penerima).
function gasWaLink(phone, text) {
  const n = normalizePhoneId_(phone);
  if (!n) return { ok: false, error: 'Nomor HP tidak valid.' };
  return { ok: true, url: 'https://wa.me/' + n + '?text=' + encodeURIComponent(text || '') };
}

// --- Pengaturan toko & website (satu baris 'site' di sheet website). ---
function gasGetSettings(token) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheets_(ss);
  const out = {};
  for (const r of readSheet_(ss, 'settings')) out[String(r.key)] = r.value;
  return { ok: true, settings: out };
}
function gasSetSetting(token, key, value) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  if (!key) return { ok: false, error: 'Key wajib diisi.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  setSetting_(ss, key, value);
  return { ok: true };
}
function gasGetWebsiteSettings() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheets_(ss);
  return { ok: true, website: readSheet_(ss, 'website')[0] || {} };
}
function gasSaveWebsiteSettings(token, obj) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const prev = readSheet_(ss, 'website')[0] || { id: 'site' };
  const row = {};
  for (const c of SHEETS.website) row[c] = (obj && obj[c] !== undefined) ? obj[c] : (prev[c] || '');
  row.id = 'site';
  upsertRow_(ss, 'website', row);
  return { ok: true, website: row };
}

// --- Laporan operasional (G1 §1/§11, G3 §4/§8). ---
function gasDashboard(token) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const txs = readSheet_(ss, 'transaksi');
  const invs = readSheet_(ss, 'invoice');
  const products = readSheet_(ss, 'produk');
  const expenses = readSheet_(ss, 'pengeluaran');
  const today = todayStr_();
  const todayTxs = txs.filter(function (t) { return String(t.date || '').slice(0, 10) === today; });
  const totalPenjualan = txs.reduce(function (s, t) { return s + num_(t.total); }, 0);
  const belumDibayar = invs.reduce(function (s, i) {
    const d = invoiceDerived_(i);
    return s + (d.status === 'Dibayar' ? 0 : d.remaining);
  }, 0);
  let labaKotor = 0;
  for (const t of txs) for (const it of (t.items || [])) labaKotor += (num_(it.price) - num_(it.cost)) * num_(it.qty);
  const totalPengeluaran = expenses.reduce(function (s, e) { return s + num_(e.amount); }, 0);
  const lowStock = products.filter(function (p) { return num_(p.stock) > 0 && num_(p.stock) <= num_(p.minStock); });
  const outOfStock = products.filter(function (p) { return num_(p.stock) === 0; });
  return { ok: true,
    penjualanHariIni: todayTxs.reduce(function (s, t) { return s + num_(t.total); }, 0),
    jumlahTransaksiHariIni: todayTxs.length,
    totalPenjualan: totalPenjualan, belumDibayar: belumDibayar,
    labaBersih: labaKotor - totalPengeluaran,
    jumlahPelanggan: readSheet_(ss, 'pelanggan').length,
    lowStock: lowStock, outOfStock: outOfStock };
}
function gasSalesSummary(token, start, end) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const inRange = function (d) {
    const s = String(d || '').slice(0, 10);
    if (!s) return !start && !end;
    if (start && s < start) return false;
    if (end && s > end) return false;
    return true;
  };
  const txs = readSheet_(ss, 'transaksi').filter(function (t) { return inRange(t.date); });
  const expenses = readSheet_(ss, 'pengeluaran').filter(function (e) { return inRange(e.date || e.at); });
  let omzet = 0, labaKotor = 0, itemTerjual = 0;
  const byProduct = {};
  for (const t of txs) {
    omzet += num_(t.total);
    for (const it of (t.items || [])) {
      labaKotor += (num_(it.price) - num_(it.cost)) * num_(it.qty);
      itemTerjual += num_(it.qty);
      const k = it.name || it.productId;
      byProduct[k] = byProduct[k] || { name: k, qty: 0, omzet: 0 };
      byProduct[k].qty += num_(it.qty); byProduct[k].omzet += num_(it.price) * num_(it.qty);
    }
  }
  const pengeluaran = expenses.reduce(function (s, e) { return s + num_(e.amount); }, 0);
  const top = Object.keys(byProduct).map(function (k) { return byProduct[k]; })
    .sort(function (a, b) { return b.qty - a.qty; }).slice(0, 6);
  return { ok: true, omzet: omzet, labaKotor: labaKotor, pengeluaran: pengeluaran,
    labaBersih: labaKotor - pengeluaran, labaKas: omzet - pengeluaran,
    jumlahTransaksi: txs.length, itemTerjual: itemTerjual, produkTerlaris: top };
}
// Aging piutang (G3 §4): hanya invoice remaining > 0, urut paling telat dulu.
function gasAging(token) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const today = todayStr_();
  const buckets = { '0-30': 0, '31-60': 0, '61-90': 0, '>90': 0 };
  let totalPiutang = 0;
  const list = [];
  for (const inv of readSheet_(ss, 'invoice')) {
    const d = invoiceDerived_(inv);
    if (d.remaining <= 0) continue;
    const overdue = Math.max(0, daysBetween_(d.dueDate, today));
    const bucket = overdue <= 30 ? '0-30' : overdue <= 60 ? '31-60' : overdue <= 90 ? '61-90' : '>90';
    buckets[bucket] += d.remaining;
    totalPiutang += d.remaining;
    list.push({ id: inv.id, number: inv.number || inv.id, customer: inv.customer,
      total: num_(inv.total), paid: d.paid, remaining: d.remaining,
      dueDate: d.dueDate, daysOverdue: overdue, bucket: bucket, status: d.status });
  }
  list.sort(function (a, b) { return b.daysOverdue - a.daysOverdue; });
  return { ok: true, totalPiutang: totalPiutang, openCount: list.length, buckets: buckets, list: list };
}
function gasArFollowupAdd(token, fu) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (!fu || !fu.invoiceId || !fu.note) return { ok: false, error: 'Invoice dan catatan wajib diisi.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const inv = findRow_(ss, 'invoice', fu.invoiceId);
  if (!inv) return { ok: false, error: 'Invoice tidak ditemukan.' };
  const row = { id: 'FU-' + new Date().getTime().toString(36), invoiceId: fu.invoiceId,
    customer: inv.customer || '', date: todayStr_(), method: fu.method || 'Telepon',
    note: fu.note, nextDate: fu.nextDate || '' };
  appendRow_(ss, 'tk_ar_followups', row);
  return { ok: true, followup: row };
}

// --- API lokal (padanan server dari window.TokoKitaAPI, G4 §8). ---
// Beda dari versi React: butuh sesi (di React siapa pun bisa memanggil dari
// DevTools — di GAS itu celah, jadi diwajibkan login kasir/admin).
function gasApiGetProducts(token) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return { ok: true, products: readSheet_(ss, 'produk').map(function (p) {
    return { id: p.id, name: p.name, emoji: p.emoji, price: num_(p.price),
      discount: num_(p.discount), effPrice: effPrice_(p), stock: num_(p.stock), minStock: num_(p.minStock) };
  }) };
}
function gasApiCreateSale(token, sale) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (!sale || !Array.isArray(sale.items) || !sale.items.length) {
    return { ok: false, error: 'items kosong.' };
  }
  // Sesi kasir: pakai sesi terbuka yang ada, atau buat sesi darurat.
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sess = readSheet_(ss, 'tk_pos_sessions').filter(function (s) { return s.status === 'open'; })[0];
  if (!sess) {
    const opened = gasOpenPosSession(token, sessionUserName_(auth.session), 0);
    if (!opened.ok) return opened;
    sess = opened.session;
  }
  return gasPosCheckout(token, { items: sale.items, method: sale.method || 'cash',
    sessionId: sess.id, cashier: sessionUserName_(auth.session) });
}
function gasApiGetReports(token, period) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const today = todayStr_();
  let start = today;
  if (period === 'week') {
    const d = new Date(today + 'T00:00:00+07:00');
    const dayIdx = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - dayIdx);
    start = Utilities.formatDate(d, TZ_, 'yyyy-MM-dd');
  }
  return gasSalesSummary(token, start, today);
}
