# SKEMA-SHEETS.md — Toko-Kita (Backend GAS)

Dibuat dari `google-apps-script/Code.gs` (konstanta `SHEETS`).
Total **79 sheet**. Header dibuat otomatis oleh `ensureSheets_()` bila sheet belum ada;
bila sheet lama belum punya kolom baru, kolom ditambahkan di AKHIR header (tidak disisip di tengah).

## Aturan keras

1. **10 sheet sinkron** (`gas-adapter.js` `SHEET_TO_DB`) — nama + kolom AWAL tidak boleh berubah.
   Kolom tambahan hanya di akhir. Daftar kolom beku per sheet ada di tabel di bawah (kolom beku = yang TIDAK dicetak miring).
2. **Sheet sensitif** (`counters`, `tk_sessions`, `tk_pin_change_tokens`, `tk_login_attempts`, `tk_portal_pins`, `tk_wajah`) TIDAK PERNAH keluar lewat
   `gasAll()` / `gasGet()` / `?action=all` / `?action=<sheet>`, dan TIDAK BISA ditulis lewat API generik (`gasSave`/`gasDelete`/`gasReplace`/`doPost`).
   Sejak N1 (2026-11-29) jalur HTTP itu juga **wajib token sesi admin**: `?action=all` / `?action=<sheet>` tanpa token admin yang valid
   menjawab `{ ok:false, code:'UNAUTHORIZED'/'FORBIDDEN', error }` tanpa satu baris pun; `doPost` (append + `replace`) tanpa `body.token`
   admin ditolak dan sheet tetap utuh. `?action=ping` tetap terbuka (uji koneksi). Token diperoleh via `POST { action:'login', pin }`.
3. **Kolom JSON**: nilai array/objek disimpan sebagai string JSON dalam satu sel (sama seperti `items` di `pembelian` yang sudah ada).
   `readSheet_()` mem-parse-nya kembali jadi objek saat dibaca.
4. **Kolom GAS-only di sheet sinkron BISA terhapus oleh sinkron React**: sinkron `replace` dari `gas-adapter.js` menulis ulang
   seluruh isi sheet dari data lokal React. Kolom yang nilainya juga ada di objek React (mis. `barcode`, `username`, `email`) aman
   karena ikut terkirim; kolom yang HANYA diisi dari GAS (mis. `imageUrl` bila ditambahkan) akan jadi kosong setelah sinkron.
   Karena itu gambar produk disimpan di `tk_product_images` (terpisah), dan PIN portal di `tk_portal_pins` (terpisah).
5. **`products.stock` adalah satu-satunya sumber kebenaran stok.** Lot, gudang, dan cadangan MO hanya rincian.
6. **Jurnal append-only** (tidak ada edit/hapus). Akun CoA yang sudah terpakai di jurnal hanya bisa dinonaktifkan.
7. **`tk_sales` TIDAK dibuat** (G1 §0a) — SO kanonis hanya `tk_sales_orders`. **`tk_finance` TIDAK dibuat** (mati, G3 §0.6).
   **`tk_hr` TIDAK dibuat** (tidak dipakai modul mana pun, G5 §0.1).

## Daftar sheet

| Sheet | Sinkron adapter? | Kolom |
|---|---|---|
| `produk` | YA | **id**, **name**, **emoji**, **price**, **stock**, **minStock**, **discount**, *barcode*, *code*, *sku*, *buyPrice*, *cost*, *photoUrl*, *racks*, *variants* |
| `transaksi` | YA | **id**, **date**, **items**, **sub**, **disc**, **tax**, **total**, **method**, *customerId*, *customerName*, *cashier*, *sessionId*, *hpp*, *payLater*, *couponCode*, *couponDiscount*, *loyaltyDiscount*, *loyaltyPointsUsed*, *loyaltyEarned*, *giftCardCode*, *giftCardUsed*, *status*, *onlineOrderId*, *shippingCost* |
| `pelanggan` | YA | **id**, **name**, **phone**, **note**, *email*, *pricelistId* |
| `invoice` | YA | **id**, **customerId**, **date**, **due**, **total**, **status**, *number*, *customer*, *desc*, *at*, *dueDate*, *paidAmount*, *isDP*, *journalId*, *journalPosted*, *salesOrderId*, *source*, *payments*, *lines*, *subtotal*, *tax*, *dpAmount* |
| `pegawai` | YA | **id**, **name**, **role**, **pin**, *username*, *department*, *hireDate*, *contractType*, *baseSalary*, *allowance*, *phone*, *address*, *active*, *mustChangePin* |
| `absen` | YA | **id**, **employeeId**, **name**, **in**, **out**, **status**, **latIn**, **lngIn**, **distIn**, **photoIn**, **photoOut**, *date*, *checkIn*, *checkOut*, *note*, *lateMinutes*, *latOut*, *lngOut*, *distOut*, *method*, *faceDistance*, *faceMatch*, *faceDistanceOut*, *faceMatchOut*, *needsReview* |
| `pemasok` | YA | **id**, **name**, **phone**, **item**, *contactPerson*, *email*, *address*, *paymentTerms*, *paymentTermDays*, *notes* |
| `pengeluaran` | YA | **id**, **date**, **category**, **note**, **amount**, *desc*, *cat*, *at*, *source*, *journalId*, *expenseAccount* |
| `pembelian` | YA | **id**, **supplierId**, **date**, **items**, **total**, **status**, *isDropship*, *salesOrderId*, *rfqId*, *notes* |
| `opname` | YA | **id**, **date**, **productId**, **productName**, **systemStock**, **physicalStock**, **diff**, **status**, *zone*, *warehouse*, *location*, *lotId* |
| `izin` | tidak | *id*, *employeeId*, *tanggal*, *jenis*, *status*, *type*, *startDate*, *endDate*, *days*, *reason*, *decidedAt*, *decidedBy* |
| `gaji` | tidak | *id*, *employeeId*, *bulan*, *jumlah*, *base*, *allowance*, *otHours*, *otPay*, *lateFine*, *bonus*, *potonganLain*, *total*, *hadir*, *telat*, *izinHari* |
| `website` | tidak | *id*, *title*, *subtitle*, *status*, *storeName*, *contactPhone*, *openingHours*, *heroTitle*, *heroSubtitle*, *heroImageUrl*, *promoBanner*, *promoBannerActive*, *featuredProductIds*, *couriers*, *isOnlineStoreActive*, *seoTitle*, *seoDescription* |
| `settings` | tidak | *key*, *value* |
| `counters` | TIDAK (sensitif) | *prefix*, *value*, *updatedAt* |
| `tk_sessions` | TIDAK (sensitif) | *tokenHash*, *role*, *employeeId*, *username*, *loginAt*, *expiresAt* |
| `tk_pin_change_tokens` | TIDAK (sensitif) | *tokenHash*, *employeeId*, *expiresAt*, *createdAt* |
| `tk_login_attempts` | TIDAK (sensitif) | *key*, *failCount*, *lockedUntil* |
| `tk_portal_pins` | TIDAK (sensitif) | *customerId*, *pinHash*, *updatedAt* |
| `tk_wajah` | TIDAK (sensitif) | *employeeId*, *descriptor*, *updatedAt* |
| `tk_coa` | tidak | *code*, *name*, *type*, *active* |
| `tk_journal` | tidak | *id*, *date*, *memo*, *ref*, *source*, *lines*, *createdAt* |
| `tk_ar_followups` | tidak | *id*, *invoiceId*, *customer*, *date*, *method*, *note*, *nextDate* |
| `tk_bank_statements` | tidak | *id*, *date*, *desc*, *debit*, *credit*, *importedAt* |
| `tk_bank_recon` | tidak | *id*, *statementId*, *journalId*, *matchedAt*, *amountMatch*, *adjustment* |
| `tk_expense_claims` | tidak | *id*, *employeeId*, *date*, *desc*, *amount*, *note*, *status*, *createdAt*, *decidedAt*, *paidAt* |
| `tk_quotations` | tidak | *id*, *number*, *customerId*, *customerName*, *pricelistId*, *date*, *validUntil*, *lines*, *subtotal*, *tax*, *total*, *status*, *salesOrderId*, *createdAt* |
| `tk_sales_orders` | tidak | *id*, *number*, *customerId*, *customerName*, *date*, *lines*, *subtotal*, *tax*, *total*, *status*, *dpAmount*, *source*, *quotationId*, *deliveryStatus*, *dropship*, *invoiceId*, *deliveredQty*, *dropshipDelivered*, *dropshipReceiptId* |
| `tk_deliveries` | tidak | *id*, *number*, *salesOrderId*, *salesOrderNumber*, *customerId*, *customerName*, *date*, *lines*, *status*, *note* |
| `tk_crm_leads` | tidak | *id*, *name*, *phone*, *source*, *budget*, *note*, *stage*, *campaignId*, *createdAt* |
| `tk_crm_opportunities` | tidak | *id*, *leadId*, *name*, *customerName*, *value*, *stage*, *createdAt* |
| `tk_crm_activities` | tidak | *id*, *leadId*, *opportunityId*, *type*, *title*, *dueDate*, *done*, *createdAt* |
| `tk_pricelists` | tidak | *id*, *name*, *adjustment* |
| `tk_pos_sessions` | tidak | *id*, *cashier*, *openedAt*, *closedAt*, *openingCash*, *cashSales*, *nonCashSales*, *totalSales*, *txCount*, *cashReturns*, *status*, *closingCash*, *expectedCash*, *difference* |
| `tk_pos_returns` | tidak | *id*, *txId*, *customerId*, *customerName*, *items*, *total*, *hpp*, *reason*, *cashier*, *method*, *date* |
| `tk_coupons` | tidak | *id*, *code*, *type*, *value*, *minPurchase*, *expiresAt*, *usageLimit*, *usedCount*, *active*, *createdAt*, *validFrom* |
| `tk_gift_cards` | tidak | *id*, *code*, *balance*, *createdAt* |
| `tk_loyalty` | tidak | *customerId*, *customerName*, *points*, *updatedAt* |
| `tk_held_orders` | tidak | *id*, *items*, *customerId*, *customerName*, *note*, *createdAt* |
| `tk_pos_receivables` | tidak | *id*, *txId*, *customerId*, *customerName*, *total*, *paid*, *status*, *cashier*, *createdAt*, *paidAt* |
| `tk_payments` | tidak | *id*, *txId*, *method*, *paid*, *tendered*, *change* |
| `tk_online_orders` | tidak | *id*, *number*, *customerName*, *phone*, *address*, *items*, *subtotal*, *discount*, *couponCode*, *shippingCost*, *courierId*, *courierName*, *total*, *paymentMethod*, *status*, *resi*, *stockApplied*, *txId*, *paidAt*, *shippedAt*, *completedAt*, *cancelledAt*, *salesOrderCreated*, *createdAt* |
| `tk_abandoned_carts` | tidak | *id*, *customerName*, *phone*, *items*, *subtotal*, *createdAt*, *followedUp*, *followedUpAt* |
| `tk_bundles` | tidak | *id*, *name*, *price*, *items*, *stock* |
| `tk_warehouses` | tidak | *id*, *name*, *code*, *address*, *active* |
| `tk_locations` | tidak | *id*, *warehouseId*, *name*, *code* |
| `tk_lots` | tidak | *id*, *productId*, *lotNumber*, *serialNumber*, *qty*, *expiryDate*, *warehouseId*, *locationId* |
| `tk_reorder_rules` | tidak | *id*, *productId*, *minQty*, *reorderQty*, *supplierId* |
| `tk_reorder_suggestions` | tidak | *id*, *productId*, *productName*, *currentStock*, *minQty*, *suggestedQty*, *supplierId*, *supplierName*, *date*, *status* |
| `tk_stock_moves` | tidak | *id*, *date*, *productId*, *productName*, *qty*, *type*, *ref*, *from*, *to*, *lot*, *user* |
| `tk_rfqs` | tidak | *id*, *date*, *sentDate*, *status*, *supplierIds*, *items*, *quotes*, *notes* |
| `tk_receipts` | tidak | *id*, *poId*, *supplierId*, *date*, *items*, *total*, *isDropship*, *salesOrderId*, *note* |
| `tk_vendor_bills` | tidak | *id*, *poId*, *supplierId*, *date*, *dueDate*, *items*, *subtotal*, *ppn*, *total*, *payments*, *note* |
| `tk_supplier_prices` | tidak | *id*, *supplierId*, *productId*, *price*, *minQty*, *validUntil*, *createdAt* |
| `tk_boms` | tidak | *id*, *productId*, *name*, *version*, *active*, *lines*, *createdAt*, *updatedAt* |
| `tk_mos` | tidak | *id*, *code*, *bomId*, *productId*, *productName*, *qtyPlanned*, *qtyProduced*, *dateStart*, *dateEnd*, *status*, *reserved*, *overhead*, *components*, *createdAt*, *updatedAt*, *unitCost*, *totalCost* |
| `tk_work_orders` | tidak | *id*, *moId*, *name*, *sequence*, *workCenterId*, *assignee*, *status*, *hoursPlanned*, *hoursActual*, *hourlyRate*, *subcontract*, *supplierId*, *subcontractCost*, *startedAt*, *finishedAt*, *createdAt* |
| `tk_work_centers` | tidak | *id*, *name*, *capacity*, *hourlyRate*, *notes* |
| `tk_contracts` | tidak | *id*, *employeeId*, *type*, *startDate*, *endDate*, *baseSalary*, *allowance*, *status*, *createdAt* |
| `tk_leaves` | tidak | *id*, *employeeId*, *type*, *startDate*, *endDate*, *days*, *reason*, *status*, *createdAt*, *decidedAt*, *decidedBy* |
| `tk_leave_balances` | tidak | *employeeId*, *year*, *totalDays*, *usedDays*, *remainingDays* |
| `tk_salaries` | tidak | *id*, *role*, *rate* |
| `tk_shifts` | tidak | *id*, *name*, *start*, *end*, *days* |
| `tk_shift_assignments` | tidak | *id*, *employeeId*, *shiftId*, *weekStart* |
| `tk_recruitment_jobs` | tidak | *id*, *title*, *department*, *salaryOffer*, *status*, *createdAt* |
| `tk_recruitment_applicants` | tidak | *id*, *jobId*, *name*, *phone*, *notes*, *stage*, *employeeId*, *createdAt* |
| `tk_campaigns` | tidak | *id*, *name*, *channel*, *budget*, *status* |
| `tk_campaign_templates` | tidak | *id*, *name*, *channel*, *body*, *createdAt* |
| `tk_campaign_queue` | tidak | *id*, *campaignId*, *campaignName*, *channel*, *recipient*, *phone*, *email*, *message*, *status*, *sentAt*, *sentVia*, *createdAt* |
| `tk_campaign_clicks` | tidak | *code*, *at* |
| `tk_outlets` | tidak | *id*, *name*, *address*, *phone*, *currency*, *warehouse* |
| `tk_currency_rates` | tidak | *currency*, *rate* |
| `tk_product_images` | tidak | *productId*, *fileId*, *url*, *createdAt* |
| `tk_projects` | tidak | *id*, *name*, *owner*, *deadline*, *status*, *description*, *tasks* |
| `tk_timesheets` | tidak | *id*, *projectId*, *projectName*, *employeeId*, *task*, *date*, *hours*, *note* |
| `tk_maintenance` | tidak | *id*, *name*, *location*, *intervalDays*, *nextDate*, *history* |
| `tk_repairs` | tidak | *id*, *item*, *complaint*, *customer*, *cost*, *status*, *date* |
| `tk_fleet` | tidak | *id*, *plate*, *type*, *year*, *km*, *nextService*, *monthlyCost* |
| `tk_helpdesk` | tidak | *id*, *reporter*, *title*, *priority*, *description*, *status*, *date*, *replies* |
| `tk_audit_log` | tidak | *id*, *at*, *user*, *role*, *action*, *entity*, *entityId*, *detail* |

Keterangan kolom: **tebal** = kolom beku (kontrak `gas-adapter.js`, hanya untuk 10 sheet sinkron); *miring* = kolom tambahan di akhir.

## Catatan per sheet

### `produk`

Kolom tambahan (barcode/code/sku/buyPrice/cost) ada di data produk React, jadi ikut sinkron bolak-balik. Kolom `racks` (2026-11-30, JSON `[{name, qty}]`) ikut sinkron bolak-balik; sel kosong = tanpa rak (tampil sebagai satu rak "Rak Utama"); JSON rusak dibaca sebagai tanpa rak. Kolom `variants` (JSON `[{id,name,sku,price,buyPrice,stock}]`, paling akhir) ikut sinkron bolak-balik; sel kosong = tanpa varian; JSON rusak dibaca sebagai tanpa varian dan stok total tetap dari kolom `stock`. Foto produk (URL Drive) ikut sinkron lewat kolom `photoUrl`; data URL foto TIDAK di sini. Gambar produk TIDAK di sini — lihat tk_product_images.

### `transaksi`

Kolom tambahan (customerId s.d. shippingCost) ada di objek tx React, jadi ikut sinkron. `items` = JSON.

### `pelanggan`

Kolom tambahan email/pricelistId. PIN portal TIDAK di sini — lihat tk_portal_pins.

### `invoice`

Kolom tambahan (number s.d. dpAmount) ada di objek invoice React. `payments`/`lines` = JSON.

### `pegawai`

Kolom tambahan (username s.d. mustChangePin) ada di data pegawai React. `pin` = hash `sha256:<hex>` (BUKAN plaintext). Kolom `credId` (fingerprint) SENGAJA tidak dibuat — WebAuthn tidak bisa di GAS.

### `absen`

SATU tabel absensi (temuan G5 #1). Kolom lama (`in`/`out`/…) dipertahankan untuk adapter; kolom baru di akhir (`date`/`checkIn`/`checkOut`/…) adalah bentuk rekaman kanonis G5 §2. Fungsi absensi menulis KEDUA bentuk sekaligus. Kolom wajah di akhir (2026-11-29, cerminkan project utama): `method` ('wajah'), `faceDistance`/`faceMatch` (check-in), `faceDistanceOut`/`faceMatchOut` (check-out), `needsReview` (true bila status 'verifikasi' — percobaan wajah ditolak). Status 'verifikasi' BUKAN absen sah.

### `tk_wajah`

Sheet SENSITIF (tidak keluar lewat `?action=all`/`gasAll`/`gasGet`/API generik). Deskriptor wajah pegawai untuk verifikasi absensi: `employeeId`, `descriptor` (JSON array 128 angka — BUKAN foto mentah), `updatedAt`. Hanya `gasSimpanWajah` (admin), `gasAmbilWajah` (admin/semua, pegawai hanya milik sendiri), `gasWajahTerdaftar` (admin, hanya id), `gasHapusWajah` (admin). TIDAK ikut sinkron adapter (bukan 1 dari 10 sheet sinkron).

### `pemasok`

Kolom tambahan (contactPerson s.d. notes) dari spek G2 §9.

### `pengeluaran`

Kolom tambahan (desc/cat/at/source/journalId/expenseAccount) dari spek G3 §6. `date`/`category`/`note` dipertahankan sebagai alias lama.

### `pembelian`

Kolom tambahan (isDropship/salesOrderId/rfqId/notes) dari spek G2 §8. `receivedQty` per baris tinggal DI DALAM `items` (JSON), bukan kolom sendiri.

### `opname`

Kolom tambahan (zone/warehouse/location/lotId) dari spek G2 §5.

### `izin`

Sheet lama (bukan sinkron). Kolom tambahan (type/startDate/endDate/days/reason/decidedAt/decidedBy) dari spek G5 §7. Ajuan cuti BARU ditulis ke tk_leaves; sheet ini dipertahankan untuk halaman Absen lama.

### `gaji`

Sheet lama (slip per pegawai per bulan, id = `<employeeId>-<YYYY-MM>`). Kolom tambahan (base s.d. izinHari) dari spek G5 §8; bonus/potonganLain DISIMPAN di sini (temuan G5 #4).

### `website`

Satu baris id `site` = pengaturan toko online (G4 §5). Kolom tambahan dari websiteSettings React; `featuredProductIds`/`couriers` = JSON.

### `settings`

Key/value umum toko. Kunci yang dipakai: shopName, ppnOn, ppnRate, shiftStart, officeLat, officeLng, officeRadius, leave.accrualPerMonth, leave.annualTotal, overtime.normalHoursPerDay, overtime.multiplier, overtime.ratePerHour, overtime.lateFine, activeOutletId. PIN/salt TIDAK di sini (ScriptProperties).

### `counters`

SENSITIF — counter penomoran dokumen (prefix → nilai terakhir). Hanya fungsi server yang boleh menyentuhnya.

### `tk_sessions`

SENSITIF — sesi login (hanya HASH token yang disimpan).

### `tk_pin_change_tokens`

SENSITIF (putaran 2) — token ganti PIN wajib pegawai: hanya HASH token yang
disimpan, terikat 1 pegawai, kedaluwarsa 10 menit, sekali pakai (dihapus setelah
dipakai). BUKAN sesi — tidak bisa dipakai untuk fungsi lain selain
`changePegawaiPin` pegawai itu.

### `tk_login_attempts`

SENSITIF — throttle login (key → failCount/lockedUntil).

### `tk_portal_pins`

SENSITIF — PIN portal pelanggan (hash). Kosong = portal nonaktif.

### `tk_coa`

Chart of Accounts 14 akun bawaan (G3 §0.2). Akun yang sudah terpakai di jurnal tidak bisa dihapus, hanya dinonaktifkan.

### `tk_journal`

Jurnal double-entry, APPEND-ONLY. `lines` = JSON [{account, accountName, debit, credit}]. HANYA ditulis lewat postJournal_().

### `tk_ar_followups`

Follow-up penagihan piutang (G3 §4).

### `tk_bank_statements`

Mutasi bank hasil impor CSV (G3 §5).

### `tk_bank_recon`

Pencocokan mutasi ↔ jurnal Bank 1110 (G3 §5).

### `tk_expense_claims`

Klaim pengeluaran pegawai (G3 §7).

### `tk_quotations`

Quotation (G1 §4). `lines` = JSON.

### `tk_sales_orders`

SO kanonis — SATU-SATUNYA sheet SO (tk_sales TIDAK dibuat, G1 §0a). `lines`/`deliveredQty` = JSON.

### `tk_deliveries`

Delivery Order (G1 §6). `lines` = JSON.

### `tk_crm_leads`

Lead CRM (G1 §12). `campaignId` opsional (untuk hitung lead per kampanye).

### `tk_crm_opportunities`

Opportunity (G1 §12).

### `tk_crm_activities`

Aktivitas lead/opportunity (G1 §12).

### `tk_pricelists`

Pricelist (default: Normal 0%, Member −5%, Grosir −10%).

### `tk_pos_sessions`

Sesi kasir — hanya boleh 1 yang `open` (G1 §2).

### `tk_pos_returns`

Retur POS. `items` = JSON.

### `tk_coupons`

Kupon (G1 §2). `code` huruf besar, unik. `validFrom` (putaran 2, kolom baru di
AKHIR): tanggal `YYYY-MM-DD` kupon mulai berlaku — checkout sebelum tanggal itu
ditolak server (`gasStoreCheckout` + POS). Kosong = langsung berlaku.

### `tk_gift_cards`

Gift card (G1 §2). `code` huruf besar, unik.

### `tk_loyalty`

Poin loyalitas per pelanggan (kunci = customerId).

### `tk_held_orders`

Order tertahan POS. `items` = JSON.

### `tk_pos_receivables`

Hutang pelanggan / bayar nanti (G1 §2).

### `tk_payments`

Rincian pembayaran per transaksi (method/paid/tendered/change).

### `tk_online_orders`

Pesanan toko online (G1 §8). `items` = JSON.

### `tk_abandoned_carts`

Keranjang terbengkalai (G1 §9). `items` = JSON.

### `tk_bundles`

Paket/bundel (G2 §6). `items` = JSON.

### `tk_warehouses`

Gudang. Baris default `wh-utama` (Gudang Utama) dibuat otomatis.

### `tk_locations`

Lokasi/rak per gudang (G2 §2).

### `tk_lots`

Lot/serial/kedaluwarsa (G2 §3). Menambah lot TIDAK mengubah products.stock.

### `tk_reorder_rules`

Aturan reorder per produk (G2 §1).

### `tk_reorder_suggestions`

Dihitung ulang tiap panggil gasReorderSuggestions() (G2 §1).

### `tk_stock_moves`

Jejak pergerakan stok, append-only (G2 §4). `qty` bertanda (+ masuk / − keluar).

### `tk_rfqs`

RFQ (G2 §10). `supplierIds`/`items`/`quotes` = JSON.

### `tk_receipts`

Penerimaan barang PO (G2 §8). `items` = JSON.

### `tk_vendor_bills`

Tagihan pemasok (G2 §12). `items`/`payments` = JSON.

### `tk_supplier_prices`

Harga pemasok, append-only (G2 §11).

### `tk_boms`

Bill of Materials berversi (G2 §7.1). `lines` = JSON. BoM paket punya productId `bundle:<id>`.

### `tk_mos`

Manufacturing Order (G2 §7.2). `components` = JSON.

### `tk_work_orders`

Work Order per MO (G2 §7.3).

### `tk_work_centers`

Work Center (G2 §7.4).

### `tk_contracts`

Kontrak pegawai (G4 §2 / G5 §6). Satu pegawai hanya satu kontrak aktif.

### `tk_leaves`

Ajuan izin/cuti KANONIS (G5 §7). Hanya `cuti` yang memotong saldo.

### `tk_leave_balances`

Saldo cuti — DIHITUNG ULANG tiap panggil gasLeaveBalances() (bukan angka tersimpan permanen).

### `tk_salaries`

Tarif gaji harian per jabatan (G5 §8). Default: Kasir 120000, Gudang 110000, Manager 220000.

### `tk_shifts`

Definisi shift (G5 §4). `days` = JSON [0=Senin..6=Minggu].

### `tk_shift_assignments`

Penugasan shift per pegawai per minggu (G5 §4). Satu pegawai satu shift per minggu.

### `tk_recruitment_jobs`

Lowongan (G5 §5).

### `tk_recruitment_applicants`

Pelamar (G5 §5).

### `tk_campaigns`

Kampanye promo (G4 §3). Padanan key React: tk_marketing. SATU sheet untuk halaman Marketing + Kampanye.

### `tk_campaign_templates`

Template pesan kampanye (G4 §4). Placeholder {nama}, {toko}.

### `tk_campaign_queue`

Antrean kirim per penerima (G4 §4).

### `tk_campaign_clicks`

Klik tautan kampanye ?ref= (dibatasi 500 terakhir).

### `tk_outlets`

Outlet/cabang (G4 §7). Outlet aktif disimpan di settings.activeOutletId (global — lihat batas di bawah).

### `tk_currency_rates`

Kurs tampil manual USD/SGD (bukan kurs pasar).

### `tk_product_images`

Gambar produk di Drive (productId → fileId/url). Dipisah dari sheet produk agar tidak terhapus sinkron adapter.

### `tk_projects`

Proyek + tugas (G6 §A.4). `tasks` = JSON.

### `tk_timesheets`

Timesheet per proyek (G6 §A.5). Kolom employeeId DITAMBAH (di React siapa pencatat tidak terekam — celah yang diperbaiki).

### `tk_maintenance`

Peralatan + riwayat perawatan (G6 §A.6). `history` = JSON.

### `tk_repairs`

Perbaikan (G6 §A.7).

### `tk_fleet`

Armada (G6 §A.8).

### `tk_helpdesk`

Tiket helpdesk + balasan (G6 §A.9). `replies` = JSON.

### `tk_audit_log`

Jejak audit server-side, maks 500 entri (G6 §A.3).

## Perilaku yang SENGAJA berbeda dari React (perbaikan, bukan kelalaian)

- **Pengurangan stok bundle menulis stock move** (`production`) — di React langsung ubah `products.stock` tanpa jejak (G2 §6).
- **Bayar klaim mengisi `journalId` + `expenseAccount`** pada baris expense — di React kosong sehingga sinkronisasi lama membuat jurnal kedua (G3 §6/§9).
- **Sinkronisasi pengeluaran lama memakai `source` tersimpan** (fallback Kas 1100) — di React selalu dipaksa Kas 1100 (G3 §6).
- **Hitungan "PO Pending" memakai status turunan** (Draft/Terkirim/Diterima Sebagian) — di React memakai status usang `Diterima` (G2 §13).
- **Timesheet punya kolom `employeeId`** — di React siapa pencatat tidak terekam (G6 §A.5).
- **Outlet aktif bersifat global** (`settings.activeOutletId`) — di React "hanya berlaku di perangkat ini" dan tidak bisa dibawa ke GAS apa adanya (G4 §7).
- **API lokal butuh sesi login** (`gasApi*`) — di React siapa pun bisa memanggil dari DevTools (G4 §8).
- **Klaim dibayar selalu 5200/1100** (sesuai React) — tanpa pilihan akun/sumber dana; itu perilaku bawaan, bukan tambahan.
- **PIN portal BUKAN 4 digit terakhir HP** — PIN diatur admin per pelanggan (G1 §7).
- **Tidak ada hapus pemasok / ubah-hapus paket / ubah-hapus PO / ubah-hapus tagihan / kirim email RFQ-PO / persetujuan opname / kunci periode** — semua itu tidak ada di UI React (G2 §14); kalau mau ada, itu keputusan baru.
