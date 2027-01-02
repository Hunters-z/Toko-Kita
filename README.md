# Toko-Kita 🏪

> English version: [README.en.md](README.en.md)

ERP + kasir lengkap untuk UMKM Indonesia — **ringan, tanpa server, gratis**. Alternatif simpel Odoo, dibuat dengan React + Vite + Tailwind + **shadcn/ui**.

![license](https://img.shields.io/badge/license-MIT-black)

> 🎨 **Desain**: tema biru-terang (`toko-kita-blue`) — netral slate, satu biru primer `#2563EB`, font Sora + Plus Jakarta Sans (bobot 400–600), angka tabular, ikon Lucide satu ukuran utama; mode gelap tersedia sebagai varian biru/slate (tanpa aksen ungu). Status tampil sebagai cap mono kecil berbingkai tipis. Emoji hanya fallback produk tanpa foto atau yang fotonya gagal dimuat.

## ✨ Fitur

**Penjualan**
- 🛒 **Kasir (POS)** — katalog + pencarian cepat (kolom cari cocok ke nama, kode, barcode, dan SKU — tidak peka huruf besar/kecil, bukan cuma nama), keranjang, **diskon per produk otomatis**, **PPN bisa diatur persennya** (tarif default 11%, boleh desimal, di Pengaturan) + toggle on/off — catatan: PPN nonaktif secara default sampai toggle dinyalakan, **split payment fleksibel** multi-metode (maks 4 baris, sisa live, kembalian dari uang diserahkan), **4 metode bayar** (Tunai / QRIS / Transfer / Debit), hitung **kembalian**, struk ringkas setelah bayar — bisa dicetak rapi lebar 80mm (saat print, hanya struk yang keluar, bukan seluruh halaman) — plus **Struk Penutup Sesi** saat tutup sesi (kas awal, tunai, non-tunai, total, retur, kas seharusnya, kas akhir, selisih, jumlah transaksi + tombol Cetak), **toast peringatan stok menipis/habis real-time**, **sesi kasir** (buka/tutup, selisih kas; nama kasir di buka sesi terisi otomatis dari akun login — karyawan → nama karyawan, admin → 'Admin' — tetap bisa diubah manual), **scan barcode kamera** di pencarian — scan cocok ke barcode / kode / SKU produk dan SKU varian, **pilih varian produk** (produk bervarian membuka pemilih varian berisi harga + stok tiap varian, varian habis tidak bisa dipilih (kecuali produk tanpa stok di bawah, variannya tetap bisa dipilih); varian berbeda jadi baris keranjang berbeda dengan harga variannya, stok yang berkurang stok varian terjual — berlaku juga untuk sewa dan retur per varian), **cari pelanggan di keranjang** (ketik nama/nomor HP/email — 0812… dan +62812… sama — hasil terdekat di atas, maks 8 tampil, ↑↓+Enter memilih, × kembali ke Umum), kupon / poin loyalitas / gift card lewat **kolom kode manual di keranjang** (tombol Pakai kupon; chip/panel Kupon & Gift Card dan daftar kode aktif tidak tampil di kasir, admin maupun karyawan — kode dimasukkan manual dari pelanggan; buat/aktifkan/nonaktifkan/hapus kupon+gift card ada di menu admin **Kupon & Gift Card** `/admin/kupon`, admin saja), **bayar nanti**, **tahan order**, retur per item dengan pilihan kondisi **Layak jual** (kembali ke rak asal + stok jual) atau **Rusak/cacat** (masuk **stok rusak terpisah** per produk/varian/cabang, tampil di Inventaris, tidak tampil di etalase/kasir dan tidak bisa terjual lagi; jurnal HPP layak jual kembali ke Persediaan 1300, rusak ke Beban Barang Rusak 5220) + **Struk Retur Barang** sebagai bukti fisik (toko, tanggal, no. retur, transaksi asal, barang+varian, qty, total refund, metode pengembalian, kasir, pelanggan, tanda tangan kasir+pelanggan; tombol Cetak sesudah retur dan Cetak ulang dari Riwayat Retur — berlaku juga di kasir GAS Ringan), **pilih rak asal barang di keranjang** (produk dengan > 1 rak; default Otomatis/FIFO, kekurangan diambil dari rak lain dan pembagiannya tampil di struk; rak kosong tidak bisa dipilih; produk satu rak tanpa pemilih). Batas: printer thermal fisik belum dites (PDF hasil print adalah proksi); cetak thermal langsung (ESC/POS) belum ada
- 🧾 **Penjualan lengkap** — Quotation → Sales Order → Delivery → Invoice → Bayar, piutang terlacak, **CRM** pipeline pelanggan
- 📦 **Inventori** — stok real-time, **panel stok menipis di Dashboard**, atur diskon produk, produk punya **foto, barcode, SKU, kategori, deskripsi, dan satuan** (bawaan `pcs`; foto PNG/JPG/WebP/SVG maks 2 MB, dikecilkan otomatis < ~200 KB; pencarian juga cocok ke barcode/SKU/kategori/deskripsi/nama+SKU varian), **varian produk nyata** (tambah/edit/hapus varian ukuran/warna di form Inventaris — tiap varian punya nama, SKU, harga jual, harga beli untuk HPP, dan stok sendiri; stok total produk = gabungan stok varian, daftar produk menampilkan jumlah varian + rincian stoknya dan rentang harga; diskon % produk tetap berlaku ke harga varian; produk lama tanpa varian berjalan persis seperti sebelumnya), **stok per rak** (tiap produk bisa dibagi ke beberapa rak, mis. Rak A: 10 · Rak B: 2 — totalnya tetap stok global; penjualan mengurangi rak pertama yang masih berisi (FIFO), barang masuk ke rak pertama, retur kembali ke rak asal barang yang tercatat saat penjualan; opname menyesuaikan rak; jumlah rak harus sama dengan stok saat menyimpan, ada tombol "Samakan dengan stok"; bila jumlah rak ≠ stok tampil peringatan selisih di baris produk), **Log Barang** (masuk/keluar/jual/retur/opname/transfer, pelaku + stok lama → baru, filter + unduh CSV; filter diterapkan lewat tombol **Terapkan**, ketikan/pilihan di form tidak langsung menyaring), **stok opname** (hasil hitungan bisa masuk **stok global** tanpa zonasi atau ke **rak tertentu** — hitungan rak itu menjadi isi rak tersebut dan stok global dihitung ulang dari jumlah rak; bisa tambah **rak baru** langsung dari opname; produk tanpa rak otomatis masuk stok global; Log Barang mencatat targetnya, mis. "Opname Rak B: 4"). Produk lama tetap jalan: tanpa foto memakai emoji, tanpa SKU memakai id sebagai SKU, tanpa rak memakai satu rak "Rak Utama" berisi seluruh stok. Sinkron Supabase/MySQL membawa rak dan varian otomatis karena seluruh DB dikirim sebagai satu JSON. **Produk Cafe/Restaurant tanpa stok** (2027-01-02): di form produk ada pilihan **Berstok (inventory)** atau **Tanpa stok — dibuat sendiri (Cafe/Restaurant)** dengan **Modal/HPP per porsi** (per varian juga bisa); produk tanpa stok bisa dijual di Kasir/etalase/pesanan online/self-order meja walau stok 0, tidak mengurangi stok, tidak negatif, tidak masuk opname/stok menipis, dan tidak bisa disewakan. Transaksi menyimpan snapshot harga + modal + qty; laporan menghitung **omset** dari harga (sesudah diskon produk, dikurangi kupon/loyalitas/retur; PPN dan ongkir bukan omset, gift card alat bayar), **HPP** dari snapshot modal, **laba kotor = omset − HPP**, retur mengurangi keduanya dan transaksi dibatalkan tidak dihitung; jurnal HPP cafe mengkredit **Persediaan Bahan Baku 1310**, bukan Persediaan barang jadi 1300. Data lama tanpa penanda tetap berstok. **Inventory hanya Admin utama + Admin Gudang** cabang ditetapkan (Manajer/Gudang biasa/Crew tidak punya menu Inventory; Manajer juga kehilangan Stock Opname).
- 🎁 **Produksi & Paket** — gabungkan produk jadi 1 paket (mis. Hampers Kopi+Teh); komponen **otomatis keluar dari stok**; paket langsung muncul di Kasir

**Pembelian & Relasi**
- 📥 **Pembelian** — RFQ → **PO bernomor** → terima barang → vendor bill → bayar, **stok masuk otomatis**, riwayat pembelian
- 🏢 **Pemasok** — daftar pemasok + kontak + barang utama
- 👥 **Pelanggan** — CRM ringkas
- 🚪 **Portal Pelanggan** — pelanggan masuk dengan nomor HP + PIN untuk melihat quotation, pesanan, pengiriman, dan tagihan (tiap baris bisa diklik untuk rincian lengkap); **poin loyalitas** dari `tk_loyalty` (1 poin / Rp10.000, 1 poin = Rp100) + riwayat poin dari transaksi kasir; **konfirmasi bayar** di tagihan yang belum lunas (jumlah, metode Tunai/Transfer/Bank, tanggal, catatan/referensi) — hanya klaim yang menunggu verifikasi admin di halaman Invoice (Terima = catat pembayaran + jurnal, Tolak = status ditolak + catatan), tagihan tidak berubah sebelum diverifikasi; **ubah profil + alamat** (nama, nomor HP, alamat, catatan — bila nomor HP berubah, PIN login ikut berubah mengikuti 4 digit terakhir nomor baru); **unduh/cetak invoice** lewat tampilan siap-cetak + tombol Cetak/Simpan PDF (`window.print()`, tanpa library baru); **tetapkan pemilik record lawas**: tagihan/quotation lawas tanpa pemilik yang namanya cocok 2+ pelanggan tidak bisa di-backfill otomatis dan tidak terlihat di portal siapa pun sampai admin menetapkan pemiliknya di halaman Invoice/Quotation (lencana 'Belum ada pemilik' + filter 'Hanya yang belum ada pemilik'); setelah ditetapkan, record itu hanya terlihat di portal pemilik yang benar, dan penetapan tercatat di Jejak Audit. Batas: hanya invoice + quotation yang bisa ditetapkan pemiliknya — pesanan (SO), pengiriman (DO), dan transaksi kasir (TX) belum bisa. PIN portal diatur admin per pelanggan di menu Pelanggan (4–6 digit, tersimpan hash). Pelanggan masuk dari etalase lewat tombol **Akun Saya** (header/footer/nav bawah mobile) ke `/pelanggan`, dan menu bahasa ID/EN ada di bagian bawah portal itu, lengkap dengan seksi Pengaturan Profil (nama, nomor HP, alamat, catatan); login diverifikasi server dan hanya data pelanggan itu yang dikembalikan. Menu Pelanggan juga berisi alamat.

**Keuangan & SDM**
- 💸 **Pengeluaran** — kategori + total
- 📊 **Laporan** — **Omset, HPP, Laba kotor (omset − HPP), Pengeluaran, Laba bersih** net retur dan tanpa transaksi dibatalkan, rincian produk omset/HPP/laba, piutang, produk terlaris (grafik), kehadiran harian; **ringkasan harian/mingguan (omzet, laba kotor, jumlah transaksi) di Dashboard**, kartu ringkasan atasnya dilengkapi sparkline garis melengkung tren 7 hari dari transaksi nyata
- 🧮 **Akuntansi double-entry** — jurnal otomatis untuk penjualan, pembelian, dan pengembalian; **Jejak Audit** rinci (siapa mengubah apa, sebelum → sesudah)
- 🧑‍💼 **Karyawan** — akun karyawan dengan **username + PIN** untuk login lewat **portal satu pintu `/portal`** (username admin **wajib diisi** + PIN admin membuka menu admin `/admin`; username admin bisa diganti di menu Karyawan supaya tidak mudah ditebak, username kosong tidak pernah dianggap admin, dan mengganti username mematikan sesi lama; username karyawan membuka menu karyawan). Sesudah login PIN, admin (di Pengaturan) dan karyawan (di Pengaturan Saya) bisa mendaftarkan **sidik jari perangkat untuk login portal** (WebAuthn: kunci privat tetap di perangkat, hanya kunci publik yang disimpan, dan **server memeriksa tanda tangan** sebelum menerbitkan token sesi; mode lokal tanpa cloud memeriksa di perangkat itu). Admin bisa me-reset sidik jari login karyawan/admin di menu Karyawan. **Role staf** (2027-01-02): Admin menetapkan jabatan + cabang di menu Karyawan — **Crew** dan **Gudang** biasa hanya fitur karyawan miliknya (absen wajah+GPS, riwayat, izin/cuti, slip, klaim, Profil Saya, ID Card Saya, Pengaturan Saya+sidik jari login) + **Stock Opname cabang ditetapkan**, tanpa Inventory/POS/admin/keuangan/laporan/kupon/pelanggan/pengaturan toko/data orang lain; **Admin Gudang** hanya **Inventory + Stock Opname cabang ditetapkan** + fitur pribadinya, tanpa POS/keuangan/pengaturan/data karyawan lain/kupon/gift card, tidak bisa menghapus produk global atau mengubah stok cabang lain, dan **harga/modal/diskon produk yang sudah ada hanya Admin utama** (Admin Gudang mengelola stok cabang sendiri; produk baru cabang sendiri boleh dibuat). Gudang lama tetap Gudang biasa, tidak otomatis naik Admin Gudang; cabang belum ditetapkan = opname/inventory ditolak (tidak jatuh ke cabang pertama). **ID Card semua role staf** (Admin/Manajer/Kasir/Crew/Gudang/Admin Gudang): staf mencetak miliknya dari **ID Card Saya**/Profil Saya, Admin utama mencetak satu atau massal beberapa/semua dari menu Karyawan; kartu CR80 85,6 × 54 mm, lembar A4 bergaris potong, cetak/simpan PDF lewat dialog browser, logo toko asli bila terkonfigurasi, foto profil atau fallback inisial, nama/peran/cabang/nama toko, barcode Code39 hanya **kode ID acak** (karyawan hanya menetapkan pertama kali bila belum ada; **mengganti/mencabut hanya Admin utama**) — bukan PIN/token/username dan tidak bisa dipakai login/absen; kartu tidak memuat PIN, username admin, gaji, NIK, alamat, HP, atau biometrik. Pelanggan bukan staf dan tidak dibuatkan ID Card staf. **Profil Saya bisa diisi** semua role staf (foto profil bukan biometrik, nama, HP, alamat, kontak darurat; ID Card memakai foto/nama terbaru), tetapi **username buatan Admin hanya-baca** — hanya Admin yang bisa mengubahnya, begitu juga role/cabang/jabatan/gaji/status.
- 📅 **Absensi wajah + GPS** — login per karyawan, absen masuk/pulang **hanya dengan verifikasi wajah** (sidik jari hanya untuk login portal, bukan absensi) (face-api.js, ambang 0,45, kamera langsung tanpa unggah foto; hanya deskriptor 128 angka yang disimpan saat pendaftaran wajah, bukan foto mentah — selfie absensi tetap disimpan sebagai foto untuk riwayat/verifikasi) + **lokasi GPS**: dicatat dalam/luar radius kantor (koordinat + radius diatur admin; bila lokasi toko belum diatur, pengecekan lokasi dilewati — absensi tetap jalan), riwayat dengan thumbnail + link OpenStreetMap; **absensi di database (cloud/MySQL) hanya rekaman terakhir tiap karyawan + rekap bulanan angka, tanpa foto** (riwayat harian lengkap + foto selfie thumbnail hanya tersimpan lokal di perangkat tempat karyawan absen, terpisah dan berlabel **bukan database**; **retensi absensi 3 bulan kalender termasuk bulan berjalan (Asia/Jakarta)** — mis. Januari+Februari+Maret tersimpan, masuk 1 April data Januari terhapus otomatis, 1 Mei data Februari; yang terhapus riwayat lokal+foto, rekaman terakhir cloud, dan rekap bulanan angka bulan tertua, di-prune saat aplikasi dibuka/sinkron dan ditegakkan server cloud/MySQL pada push/pull supaya klien lama tidak menghidupkannya lagi. **Tidak ada hapus manual**; sejak pilihan A paduka semua data riwayat/transaksi lain ikut sistem yang sama (lihat butir Retensi & Download Data di bawah; rekaman absensi berstatus izin ikut retensi seperti rekaman lain, dan slip tidak tersimpan sebagai data — slip bulan yang sudah kedaluwarsa tidak bisa dihitung ulang, jadi unduh data/slip sebelum jadwal hapus). Sebelum terhapus data bisa diunduh lewat tombol **Download data absen** di halaman Absensi/Riwayat: **sumbernya database server (cloud/MySQL) pada saat download, bukan cache lokal perangkat** — klien hanya mengirim kategori + rentang bulan dalam retensi (bulan yang sudah terhapus tidak bisa diunduh), server yang membaca database dan menyusun CSV sesuai peran: Admin utama semua/per karyawan, non-admin termasuk Manajer/karyawan/Crew/Gudang/Admin Gudang hanya miliknya sendiri; offline/server tidak terjangkau membuat download **gagal dan bisa dicoba lagi, tanpa fallback** ke cache lokal; pada mode lokal murni sumbernya **"database lokal perangkat ini"** dan berlabel begitu. Hasilnya **file CSV saja (bukan XLSX)** rapi untuk Excel Indonesia (pemisah titik koma) berisi yang memang ada di database — rekaman terakhir tiap karyawan (tanggal, karyawan, role, cabang, jam masuk/pulang, status/terlambat, lembur, jarak lokasi, keterangan) + rekap bulanan angka — **tanpa riwayat harian dan tanpa foto selfie**; riwayat harian perangkat asal tetap terpisah berlabel bukan database dan tidak ikut download database — foto selfie dibuang otomatis sesudah 30 hari sedangkan rekamannya tetap 3 bulan — dan download tidak menghapus data; foto selfie lama tetap dibuang sesudah 30 hari seperti sebelumnya, dan slip gaji bulan yang sudah kedaluwarsa tidak bisa dihitung ulang karena dihitung dari absensi. Batas jujur: riwayat harian lengkap hanya ada di perangkat asal dan tidak ada di database, jadi download absen dari perangkat mana pun isinya sama — rekaman terakhir + rekap bulanan angka dari database server saat download; perangkat yang tidak pernah dibuka/disingkronkan tetap menyimpan riwayat lokalnya sampai dibuka lagi; perangkat lain yang membuka aplikasi hanya melihat absensi terakhir tiap karyawan dan tidak menerima foto — server memangkas riwayat/foto lama yang terlanjur tersimpan dan menolak mengembalikannya dari klien lama; karyawan hanya menerima rekaman terakhirnya sendiri dari server; yang ikut cloud selain itu hanya **rekap bulanan absensi angka saja** per karyawan (hadir/terlambat/izin/jam lembur sebulan, tanpa foto dan tanpa tanggal harian, dihitung otomatis dari riwayat lokal perangkat asal dan dipangkas server ke field angka itu saja; karyawan hanya menerima/mendorong rekapnya sendiri) supaya **slip gaji benar dibuka dari perangkat mana pun** — laporan harian di perangkat lain tetap hanya absensi terakhir); antrean **"Perlu verifikasi"** dengan Setujui/Tolak oleh admin; check-out gagal tidak merusak rekaman masuk yang sah. Batas: verifikasi wajah berjalan di sisi klien, kamera HP asli belum dites, semua karyawan harus daftar ulang wajah; GPS di produksi Vercel diizinkan Permissions-Policy `geolocation=(self)` di `vercel.json` — karyawan tetap harus mengizinkan akses lokasi saat browser memintanya, dan GPS asli di HP belum dites
- 🗄️ **Retensi & Download Data (semua riwayat/transaksi)** — hanya **3 bulan kalender termasuk bulan berjalan (Asia/Jakarta)** yang disimpan untuk semua kategori riwayat/transaksi — Penjualan (POS, pembayaran, retur, sesi kasir, piutang POS, pesanan online, tahan order, keranjang terbengkalai, penyewaan, reservasi marketplace, kupon/gift card tertutup), CRM & Dokumen (lead/peluang/aktivitas, quotation, sales order, pengiriman, invoice, follow-up piutang), Pembelian (PO, RFQ, penerimaan, tagihan pemasok, riwayat harga pemasok), Keuangan & Stok (jurnal, pengeluaran, mutasi/rekonsiliasi bank, log barang, opname, lot habis), Produksi (BoM nonaktif, manufacturing/work order), HR & Operasional (absensi, izin/cuti, kontrak berakhir, klaim, jadwal shift, rekrutmen, proyek, timesheet, helpdesk, riwayat perawatan, perbaikan), serta Marketing & Audit (kampanye, antrean/klik kampanye, audit log) (Jan+Feb+Mar ada; 1 Apr yang tertutup di Jan terhapus otomatis, 1 Mei Feb). Yang terhapus hanya dokumen **tertutup** (lunas/selesai/dibatalkan/ditolak/kedaluwarsa); **dokumen terbuka tidak pernah terhapus walau tua** (piutang/utang belum lunas, pesanan/invoice belum selesai, kupon/gift card aktif bersaldo, sewa berjalan, sesi kasir terbuka, izin menunggu, klaim disetujui belum dibayar, dll) dan **master tidak terhapus** (produk, stok sekarang, karyawan/akun, pelanggan, cabang, pengaturan, kupon/gift aktif, saldo poin). Prune jalan saat aplikasi dibuka/sinkron dan ditegakkan server cloud/MySQL pada push/pull semua peran dengan tombstone anti-bangkit, jadi klien lama/backup lama tidak menghidupkan data terhapus. Saldo tidak rusak: jurnal kedaluwarsa dilipat menjadi satu entri **saldo awal** (neraca persis), riwayat pembelian terprune dilipat per produk (AVCO persis; FIFO menjadi pendekatan satu lapisan harga rata-rata), cuti terpakai dilipat — lipatan itu **bukan salinan rincian**: rincian bulan terhapus benar-benar hilang, tidak ada salinan tersembunyi, dan laporan/retur/slip bulan terhapus tidak bisa dibuat lagi. **Pusat Download/Arsip Data** di Pengaturan (Admin utama: semua kategori toko + snapshot master; non-admin termasuk Manajer di Izin/Cuti → **Download Arsip Saya**: hanya izin/kontrak/klaim/rekap slip/jadwal/timesheet miliknya sendiri + opname cabang sendiri, absen tetap di halaman Absensi; kupon/gift card/saldo poin/jurnal/mutasi+rekonsiliasi bank/antrean kampanye/audit log/master karyawan hanya Admin utama) mengunduh **CSV titik-koma Excel Indonesia (BOM, desimal koma, anti-formula; bukan XLSX)** per kategori dan bulan/rentang yang masih tersedia. **Sumber download adalah database server (cloud/MySQL) pada saat download, bukan cache lokal perangkat** — klien hanya mengirim kategori + rentang bulan, server yang membaca database dan menyusun CSV sesuai peran (Admin utama semua kategori; non-admin termasuk Manajer hanya miliknya sendiri + opname cabang sendiri); offline/server tidak terjangkau membuat download **gagal dan bisa dicoba lagi, tanpa fallback** ke data cache lokal; pada mode lokal murni sumbernya **"database lokal perangkat ini"** dan berlabel begitu. Kategori absensi di database hanya berisi rekaman terakhir tiap karyawan + rekap bulanan angka tanpa foto — riwayat harian perangkat asal terpisah berlabel bukan database dan tidak ikut download database. Isi CSV: ringkasan + detail item untuk dokumen berbaris, lengkap keterangan bulan tertua, jadwal hapus berikutnya, dan pengecualian dokumen terbuka. Download tidak menghapus dan bulan yang sudah terhapus tidak ditawarkan (download data absen tercatat di audit log tanpa isi data). Kode kupon/gift yang sudah terprune boleh dibuat lagi (penanda hapus manual tetap melarang kode yang dihapus manual). Audit log yang diunduh adalah yang tersimpan di database server saat download (kategori Admin utama), sama seperti kategori lain — bukan cache perangkat. Versi GAS/Sheets terpisah tidak ikut retensi ini. Batas jujur pajak/pembukuan: bukti rinci transaksi/invoice/jurnal bulan kedaluwarsa hilang dari aplikasi (saldo dilipat, rincian tidak) — arsip CSV yang diunduh sebelum jadwal hapus adalah satu-satunya arsip.
- 📅 **Izin/Cuti** — pengajuan izin/cuti dengan kuota; **Slip gaji** format A Biru Klasik (pita biru nama toko + periode, ringkasan Hadir/Terlambat/Lembur/Izin berwarna dengan keterangan denda/upah lembur, rincian bergaris, bar total) dalam PDF rapi, cetak langsung dari browser, dan gambar PNG untuk dibagikan ke WhatsApp karyawan — di HP lewat menu bagikan, di desktop gambar diunduh lalu chat WhatsApp karyawan dibuka untuk dilampirkan) dan **klaim** karyawan

**Lainnya**
- ⚙️ **Pengaturan** — nama toko, **logo usaha bisa diganti** (kartu Toko: PNG/JPG/WebP/SVG maks 2 MB, dikecilkan otomatis maks 512px + WebP, target < 200 KB; tampil di header toko online, sidebar admin, drawer mobile, dan favicon; hapus → kembali tile "tk" di toko online — fallback sidebar admin adalah ikon Store; belum dipakai di struk, tersimpan per perangkat), PPN, jam mulai shift, **lokasi & radius absensi**, **backup & pulihkan data (JSON)**, reset
- 📱 **Responsif penuh** — desktop, tablet, HP (bottom-nav mengambang ala aplikasi native)
- 🌙 **Mode gelap** — varian gelap biru/slate tersedia (latar gelap `#0C1221`, tanpa aksen ungu); sidebar mengikuti tema (ikut gelap di dark mode). Mengganti terang/gelap dari tombol toggle (etalase, topbar/sidebar admin & karyawan, Pengaturan Saya karyawan) memakai animasi **circular reveal**: tema baru menyebar sebagai lingkaran dari tombol yang ditekan (View Transitions API, dua arah; desktop 0,7 detik, mobile 0,5 detik dengan transisi warna elemen dan blur latar bar dimatikan sesaat selama lingkaran membesar supaya mulus di GPU HP). Bila pengguna memilih gerak dikurangi (`prefers-reduced-motion`) atau browser tidak mendukung View Transitions, tema langsung berganti tanpa animasi; pilihan tetap tersimpan di perangkat (`tk_theme`) dan mengikuti preferensi sistem bila belum ada pilihan. Portal login `/portal` mengikuti tema yang sama (terang: halaman + kolom putih; gelap: halaman + kolom gelap, label tetap terbaca). Batas: sebagian permukaan dengan warna arbitrer dan grafik canvas tetap terang.
- ⌨️ **Command palette** — tekan Ctrl+K untuk mencari menu, produk, dan karyawan; kolom pencarian dengan lebar tetap; tombol **Scan Barcode** di samping kolom cari — scan cocok persis ke barcode / kode / SKU, lalu buka Inventaris bila peran boleh melihatnya, atau tambah produk ke keranjang Kasir bila tidak (produk tidak ketemu → toast, palette tetap terbuka supaya bisa coba lagi). Batas: kamera live di HP sungguhan belum dites (baru decode gambar di headless)
- 🛍️ **Toko online** — katalog untuk pembeli, keranjang, checkout (lihat bagian Toko Online di bawah)
- ⌨️ **Detail form** — kolom fokus bercahaya biru (ring komponen Input/Textarea bersama, termasuk keadaan merah `aria-invalid`); galat per kolom (merah, `aria-invalid` + `aria-describedby`, tampil sesudah blur/submit, hilang live saat diperbaiki) di checkout toko online (nama/WhatsApp, alamat bila bukan ambil sendiri), uang diterima kasir (kurang dari total/split), dan form produk Inventaris (nama/harga jual). Nomor WhatsApp checkout tampil berkelompok `0812-3456-7890` tetapi disimpan sebagai digit kanonis `08…` yang sama dengan server portal pelanggan (`+628…` dan `08…` nomor yang sama, tidak diubah diam-diam ke bentuk lain). Harga/nominal tampil berkelompok ribuan (`1.000.000`, keyboard numerik) dengan state mentah digit di kasir (uang diterima, nominal split, kas awal/akhir) dan Inventaris (harga jual/beli/grosir, harga varian, tarif/deposit sewa), jadi nilai yang disimpan angka utuhnya. Tombol Buat Pesanan (checkout), Bayar (kasir), dan simpan produk tidak bisa diklik dobel (guard ref + disabled + `aria-busy` + spinner) dan centang hijau hanya sesudah pesanan/transaksi/produk benar-benar tercatat — itu pencatatan lokal/cloud toko, bukan verifikasi payment gateway. PIN portal/karyawan sengaja **tanpa** tombol mata. Form admin lain belum semuanya memakai validasi per-kolom ini.
- 🧭 **Tour per peran** — pengenalan singkat sekali tampil untuk **Admin**, **Karyawan**, dan **Pelanggan** (lihat bagian Tour Per Peran di bawah)
- 💾 **Tanpa server** — data tersimpan lokal di perangkat (localStorage)

---

## 🏪 Mode Usaha

Satu aplikasi, empat cara jualan. Pilih di **Pengaturan → Mode Usaha** — klik mode hanya memilih (badge "belum disimpan"); tekan **Simpan pilihan** baru mode berlaku dan menu berubah. Selama belum disimpan, menu dan fitur tetap mengikuti mode lama; **Batalkan** membuang pilihan. Parameter per-mode (mis. min. grosir Retail, batas luas Percetakan) ikut staged sampai disimpan. Menu **Meja**/**Dapur** (hanya Cafe) dan **Penyewaan** (hanya Sewa) hanya muncul pada modenya — untuk admin maupun karyawan, di sidebar maupun Ctrl+K.

| Mode | Yang berubah |
|---|---|
| **Retail** (bawaan) | Toko biasa. Grosir otomatis: beli ≥ 10 harga grosir per baris. |
| **Cafe/Restoran** | Menu **Meja** + **Dapur** muncul di sidebar. Kelola daftar meja (default Meja 1–10) + link self-order per meja (aplikasi menyediakan URL + kode meja; gambar QR dibuat di luar aplikasi). Antrean pesanan di Dapur ("Siap disajikan" → "Selesai"). Di Kasir: pilih meja, tab "Pesanan Masuk", struk mencantumkan nama meja. Di toko online: pelanggan buka link `?meja=...` → banner "Pesanan untuk Meja X", kurir terkunci "ambil di toko". |
| **Percetakan** | Produk bisa diisi Panjang × Lebar (meter) di Inventaris; harga produk dibaca per m²; di Kasir luas dihitung otomatis (mis. 3 × 1,5 m = 4,5 m²) dan struk berisi rincian dimensinya. |
| **Sewa/Rental** | Produk bisa diisi tarif sewa per hari + deposit di Inventaris (hanya mode Sewa). Di Kasir: sewa, bukan jual — pilih durasi (hari), tanggal kembali terhitung otomatis, total = biaya sewa + PPN + deposit; struk berisi rincian sewa. Halaman **Penyewaan**: daftar sewa aktif, tombol Kembalikan (deposit kembali; kalau telat kena denda = tarif harian × hari telat, dipotong dari deposit). Deposit dicatat ke akun Uang Muka Diterima 1400 (bukan pendapatan). Stok berkurang saat disewa, kembali saat dikembalikan. |

Catatan: sewa via toko online belum ada — toko online tetap jual biasa.

---

## 🛒 Reservasi Marketplace

Halaman **Reservasi Marketplace** (menu Penjualan, semua mode usaha) — terpisah dari Kasir, tapi satu database stok yang sama. Untuk order dari marketplace yang uangnya masuk belakangan (setelah customer menerima barang):

| Langkah | Yang terjadi |
|---|---|
| Buat reservasi | Pilih marketplace, no. order, pelanggan, barang + qty + harga. Barang dipilih lewat kolom **Cari produk…** (ketik nama/SKU — daftar mengecil ke yang cocok, lengkap dengan harga dan stok; produk stok 0 tidak bisa dipilih). **Stok langsung berkurang** saat reservasi dibuat (move `reservation` di Jejak Stok). Qty yang diminta tidak boleh melebihi stok. |
| Dikirim (opsional) | Tandai barang sedang dalam perjalanan. |
| Diterima | Konfirmasi barang sudah diterima customer — **omset masuk saat itu**: bruto ke Pendapatan Penjualan 4100, fee ke Biaya Admin Marketplace 5210, uang diterima ke Saldo Marketplace 1120. HPP diposting ke 5100/1300 bila ada data harga beli (seperti penjualan POS). |
| Dibatalkan | Stok kembali ke gudang (move `return`). Reservasi yang sudah Diterima tidak bisa dibatalkan. |

- **Marketplace apa saja**: preset Shopee, Tokopedia, TikTok Shop, Lazada — tambah/ubah/hapus sendiri lewat Kelola marketplace (nama + fee). Marketplace yang masih dipakai reservasi tidak bisa dihapus (nonaktifkan saja).
- **Fee per marketplace**: persen dan/atau nominal, bisa diubah. Dipakai sebagai default saat konfirmasi Diterima, dan masih bisa diubah di sana.
- **Uang diterima bisa diinput sendiri**: dialog konfirmasi menampilkan bruto, fee terhitung, dan kolom Uang diterima yang terisi otomatis (bruto − fee) tapi bisa diubah sesuai yang benar-benar masuk. Selisih dicatat ke Beban Operasional 5200 (diterima kurang — potongan lain marketplace) atau Pendapatan Jasa 4200 (diterima lebih), supaya jurnal selalu seimbang. Jurnal memakai angka yang diinput.
- **Saldo per marketplace**: kartu di atas halaman menampilkan saldo (total uang diterima yang masih dipegang marketplace) dan omset per marketplace.

---

## 🛍️ Toko Online

Toko untuk pembeli di `/` — katalog, keranjang, checkout, "Sering dibeli bersama", kupon, dan self-order meja (mode Cafe/Restoran). Alamat lama `/belanja` dialihkan ke `/`.

Kartu produk gaya marketplace: foto dominan (tanpa foto atau foto gagal dimuat memakai latar netral datar + emoji besar), badge diskon % (hanya bila diskon > 0), harga efektif besar + harga dasar dicoret, indikator stok ("Stok menipis" bila ≤ min. stok, "Sisa N <satuan>"), chip kategori, "Terjual N" (hanya bila ada penjualan nyata), dan tombol Keranjang yang jelas; klik kartu membuka Quick View (dialog lebar, bar atas "Preview Produk • Kategori", satu foto dengan zoom saat hover di desktop / ketuk di HP, kotak harga, bagian Deskripsi, stepper jumlah + Subtotal, tombol "+ Keranjang" dan "Beli Sekarang" yang langsung membuka keranjang; produk bervarian menampilkan rentang harga + jumlah varian di kartu, tombolnya menjadi "Pilih varian" dan Quick View berisi pemilih varian (harga + stok tiap varian, varian habis nonaktif) — harga, stok, keranjang, dan checkout mencatat varian yang dipilih, dan stok varian berkurang saat pesanan online ditandai Dibayar; tanpa galeri foto, rating, atau ulasan — datanya memang tidak ada). Bagian Deskripsi menampilkan deskripsi asli per produk, baris aksi (stepper + Subtotal + kedua tombol) menempel di bawah dialog sehingga selalu terlihat tanpa menggulir di HP, foto produk di HP memakai rasio 16/10 (desktop tetap persegi) supaya kotak harga terlihat penuh saat sheet dibuka, dan keranjang pembeli tersimpan di localStorage (`tk_cart_v1`) lalu dipulihkan saat halaman dimuat ulang — keranjang yang dipulihkan menyesuaikan harga/stok produk terbaru dan membuang item yang produknya sudah tidak ada. Seksi **Terlaris** dihitung dari transaksi nyata (total qty terjual per produk) — tidak tampil sama sekali bila belum ada transaksi. Yang **tidak ada** (jujur, karena datanya memang tidak ada): rating/bintang, ulasan, lokasi toko, dan flash sale. Instalasi baru mulai kosong tanpa data dummy (produk/pelanggan/karyawan diisi admin sendiri). Produk bisa dihapus dari Inventaris dengan konfirmasi; penanda penghapusan ikut sinkron supaya tidak hidup lagi dari perangkat/cloud lama, riwayat transaksi tetap tersimpan. Mode gelap mengikuti preferensi sistem bila belum ada pilihan tersimpan (pilihan manual tetap menang, diterapkan sebelum React dimuat supaya tidak kedip). Pengalih bahasa ID/EN tetap tampil di dalam **Akun Saya** (portal pelanggan `/pelanggan`, ikon globe + tombol ID/EN di bagian bawah portal — bukan header — halaman login maupun dashboard; header etalase tetap tombol Akun Saya). Dashboard portal juga berisi seksi **Pengaturan Profil** untuk mengubah nama, nomor HP, alamat, dan catatan. Pilihan tersimpan (`tk_lang`) dan berlaku juga untuk etalase (deskripsi produk berbahasa Inggris bila EN; tanpa bahasa Arab). Menu Urutkan menutup saat halaman di-scroll, kontrol Urutkan berupa ikon saja di sebelah kanan chip filter dalam satu baris, form login portal pelanggan tampil paling atas pada HP, chip filter memakai label pendek di HP, kartu produk di HP memakai rasio 4:3, dan hero etalase editorial (judul display besar, gambar full di kanan menempel tepi hero dengan tepi kiri memudar/blur menyatu ke latar hero, berisi unggahan/URL gambar hero atau produk asli unggulan/terlaris/katalog tanpa tag harga yang membuka Quick View saat diklik; warna latar hero abu muda hampir putih (bukan krem) dengan aksen biru, di HP gambar besar memenuhi tinggi hero di kanan dengan tepi kiri dan atas/bawah memudar lebar menyatu ke latar dan teks di kiri, tanpa grid dan tanpa kartu struk, ukuran hero ringkas seperti poster etalase; jumlah produk hanya tampil di chip filter). Pengaturan Web lengkap di admin Website & Online Store: judul, subjudul, badge, teks+link tombol, unggah gambar hero dari perangkat (otomatis dikecilkan) atau URL, posisi gambar (kanan/latar/sembunyi), rata teks, warna latar/aksen/teks hero + preset warna, tampil/sembunyi info pembayaran dan jumlah diskon, teks footer, dan unggah gambar banner promo geser. Urutan kartu Pengaturan Web: Hero, Banner promo, Kurir & tarif ongkir, SEO dasar, Produk unggulan, Pengaturan toko. Daftar Produk unggulan hanya menampilkan produk terpilih dan 6 paling sering laku (qty terjual nyata dari transaksi, berlabel “terjual N”); produk lain ditambah lewat pencarian nama/SKU/barcode (hasil maks 8). Skala sudut konsisten di seluruh aplikasi: kontrol 8px, kartu/dialog 12px, item dalam wadah 6px, tabs segmented 10px/6px konsentris, pill hanya avatar/titik status/switch/dock.

**Banner promo geser (carousel):** banner besar paling atas (sesudah header, sebelum hero teks, seperti etalase Blogger) yang bergeser otomatis tiap 5 detik, dengan indikator titik, geser sentuh (swipe) di HP, tombol panah di desktop, berhenti saat disentuh/hover/fokus, dan menghormati `prefers-reduced-motion`. Diatur tanpa edit kode di admin **Website & Online Store → Banner promo geser**: tambah/hapus banner (maksimal 12), geser urutan naik/turun, aktif/nonaktif per banner; tiap banner berisi gambar unggahan dari perangkat atau URL gambar (https/http atau path internal `/…`), judul, subjudul, teks tombol, dan link tujuan (https/http, atau link internal seperti `#katalog`; link eksternal dibuka di tab baru dengan `rel="noopener"`). Banner tersimpan bersama pengaturan website lain di DB utama (`tk_website_settings`), jadi mengikuti backend data yang aktif (Lokal/Supabase/MySQL) lewat jalur simpan yang sama. Tanpa banner aktif, toko tampil seperti sebelumnya (hero + badge promo teks lama tetap bekerja); data pengaturan lama tanpa field banner tetap aman.

Dibangun ulang dengan komponen **shadcn/ui**: kartu produk (Card), badge diskon/stok (Badge), semua tombol (Button), keranjang sebagai **Sheet** slide-over dari kanan, dan form checkout shadcn (Input, Label, Textarea, Select). Logika tidak berubah: harga efektif + harga dasar dicoret, cross-sell, kupon, dan parameter meja tetap sama. Catatan mode gelap: kartu produk masih memakai warna hardcoded (`bg-white` + `dark:`) — terbaca di kedua mode, tapi bukan token tema shadcn.

---

## 🧭 Tour Per Peran

Tiga tour pengenalan terpisah sesuai peran, masing-masing hanya menampilkan menu yang memang tampil untuk peran itu:

- **Admin** (9 langkah) — pembuka, **Toko Online** (termasuk menu cafe tanpa stok), **Kasir**, **Inventori** (hanya Admin utama + Admin Gudang, pilihan berstok/tanpa stok + modal per porsi), **Stock Opname** cabang terkunci, **Karyawan** (penetapan Crew/Gudang/Admin Gudang + ID Card satu/massal + username hanya Admin), **Semua data disimpan 3 bulan, bisa diunduh** (retensi semua riwayat/transaksi + Pusat Download/Arsip Data CSV di Pengaturan bersumber database server saat download bukan cache lokal, offline gagal+coba lagi tanpa fallback, mode lokal murni berlabel "database lokal perangkat ini"; dokumen terbuka + master selamat, download absen tetap di halaman Absensi berisi rekaman terakhir + rekap bulanan angka tanpa foto), **Pengaturan** (termasuk Retensi & Download Data) + sidik jari login, penutup. Ulangi dari **Pengaturan** → **Lihat tour lagi**.
- **Karyawan** (per sub-peran) — tanpa langkah layar login. Kasir/Manajer melihat **Kasir / POS**; **Crew/Gudang** tegas tanpa Inventory/POS, hanya **Stock Opname** cabang sendiri + menu pribadi; **Admin Gudang** melihat **Inventori + Stock Opname** cabang sendiri tanpa POS. Semua sub-peran: **Absen wajah+GPS + Download data absen milik sendiri** (retensi 3 bulan kalender, CSV dari database server berisi rekaman terakhir + rekap bulanan angka tanpa foto, riwayat harian perangkat asal terpisah berlabel bukan database; offline gagal+coba lagi tanpa fallback cache, mode lokal murni berlabel "database lokal perangkat ini"), **Slip Gaji**/**Izin / Cuti** (termasuk **Download Arsip Saya** dari database server: hanya milik sendiri + opname cabang sendiri, termasuk Manajer; offline gagal tanpa fallback, mode lokal murni berlabel "database lokal perangkat ini")/**Klaim** milik sendiri, **Profil Saya bisa diisi, username hanya-baca**, **ID Card Saya**, **Pengaturan Saya + sidik jari login**. Tour karyawan tidak pernah menunjuk menu/rute admin. Ulangi dari **Profil Saya** → **Lihat tour lagi**.
- **Pelanggan** (6 langkah) — pembuka, etalase (menu "Dibuat saat dipesan" tetap bisa dipesan), **Keranjang**, kupon saat checkout hanya bila kode sah, **Akun Saya** sesudah login pelanggan, penutup. Ulangi dari **Akun Saya** → **Lihat tour lagi**.

Perilaku bersama: sorotan (spotlight) di atas label menu/tombol asli dengan latar digelapkan+diburamkan supaya data asli di belakangnya tidak terbaca; langkah yang menyinggung data (kartu produk, kolom kupon, keterangan cabang opname) memakai permukaan **contoh berlabel** — bukan produk, kode kupon, atau cabang asli, dan tidak tersimpan. Setiap langkah ada **Lewati** (sekali tekan, tour langsung selesai semua), **Kembali**/**Lanjut**, dan penanda kemajuan; keyboard **Esc** (lewati) serta panah kiri/kanan (kembali/lanjut) didukung, klik tidak tembus ke UI di belakang tour, dan animasi mati bila pengguna memilih gerak dikurangi (`prefers-reduced-motion`). Di layar pendek, isi kartu tour bisa digulir di dalam kartunya dan baris tombol **Lewati**/**Kembali**/**Lanjut** tetap terlihat (menempel di bawah kartu), jadi tombol tidak pernah tertutup atau harus dicari dengan menggulir halaman. Tour baca-saja: tidak mengubah data, tidak meminta PIN, tidak menyalakan kamera/lokasi/sidik jari, tanpa telemetri. Tour muncul otomatis **sekali saja per perangkat + per peran** (karyawan per sub-peran); penandanya disimpan lokal di perangkat ini saja (kunci `tk_tour_v4_*`, hanya status + versi, tanpa identitas, tidak ikut sinkron cloud), jadi ganti HP/browser atau hapus data aplikasi bisa membuat tour muncul lagi — itu normal, dan tombol **Lihat tour lagi** selalu tersedia di tempat masing-masing peran.

---

## 🚀 Instalasi A — Vercel (dianjurkan)

1. Import repo ini di [vercel.com/new](https://vercel.com/new)
2. Framework terdeteksi otomatis: **Vite** · tidak perlu env var apa pun kalau pakai backend Lokal (bawaan). Kalau pakai Supabase/MySQL, isi env var di dashboard — lihat bagian [Deploy](#-deploy-ke-vercel).
3. **Deploy** → URL langsung hidup

Header keamanan diatur di `vercel.json`: CSP ketat (`default-src 'self'`, script hanya dari situs sendiri tanpa inline, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`; gambar https/data/blob dan koneksi https tetap diizinkan karena banner/hero bisa memakai URL gambar luar dan backend MySQL milik pengguna bisa berada di server https lain), X-Frame-Options, X-Content-Type-Options, Referrer-Policy, dan Permissions-Policy (`camera=(self)` karena scan barcode & absensi wajah memakai kamera, `geolocation=(self)` karena absensi memakai GPS, `publickey-credentials-get/create=(self)` karena login portal sidik jari WebAuthn; mikrofon, pembayaran, USB, dan sensor gerak tetap dimatikan).

**Jalankan lokal:**
```bash
git clone https://github.com/Hunters-z/Toko-Kita
cd Toko-Kita
npm install
npm run dev          # http://localhost:5173
npm run build        # produksi ke dist/
npm run lint         # ESLint (konfigurasi .eslintrc.cjs)
```

**Deployment live:** https://toko-kita-sooty.vercel.app

**Model face-api (absensi wajah):** model pengenal wajah (~7 MB, 7 file di `public/models/`) sengaja tidak ada di repo — file shard binernya diabaikan git. Clone baru otomatis mendapatkannya lewat `npm install` (postinstall menjalankan `scripts/copy-face-models.mjs`, menyalin model dari paket npm `@vladmandic/face-api`). Kalau model belum ada, jalankan manual: `node scripts/copy-face-models.mjs`. Tanpa model ini, pendaftaran dan verifikasi wajah tidak jalan.

---

## 📊 Instalasi B — Google Apps Script Ringan (alternatif, 1 project Google)

Cocok kalau kamu **tidak mau deploy apa pun** dan ingin datanya di Google Sheets milikmu sendiri.
Satu project Google = database + backend + API. Versi GAS di repo ini adalah **Toko-Kita Ringan**
di folder `gas/` (19 file `.gs` + 45 file `.html` + `appsscript.json`).

> 📘 **Panduan lengkap GAS Ringan + etalase Blogger:** [docs/PANDUAN-GAS-BLOGGER.md](docs/PANDUAN-GAS-BLOGGER.md) — langkah clasp rinci, deploy Web App, dan memasang etalase toko di Blogger. Ringkasan di bawah ini bukan pengganti panduan itu.

### Ringkasan instalasi

1. **Siapkan project** — buat spreadsheet database (mis. lewat [sheets.new](https://sheets.new)), lalu menu **Ekstensi → Apps Script** dan catat Script ID-nya.
2. **Upload folder `gas/`** — dari dalam folder `gas/`, push seluruh isinya memakai clasp (`clasp push` mengganti seluruh isi project Apps Script; di PowerShell pakai `clasp.cmd`). Buat `.clasp.json` berisi Script ID saja. Detailnya (install clasp, login, menyalakan Apps Script API) ada di panduan.
3. **Deploy sebagai Web App** — **Deploy → Deployment baru → Aplikasi web**, **Jalankan sebagai: Saya (Me)**, **Siapa yang punya akses: Siapa saja (Anyone)**, lalu salin URL `/exec` yang muncul (tanpa `/u/1/` di tengahnya).
4. **Tes** — buka `<URL>?action=ping`, harus menjawab JSON berisi `ok: true`. Login pertama dengan PIN admin wajib ganti PIN. Sheet database dibuat otomatis saat pertama kali dipakai — tidak perlu membuat sheet manual.
5. **Setiap kode `gas/` berubah** — ulangi `clasp push`, lalu deploy **versi baru** lewat **Deploy → Kelola deployment → ✏️ → Versi baru** supaya perubahan benar-benar live dan URL deployment tetap sama.

### API — token admin wajib, kecuali ping

| Perintah | Fungsi | Token sesi admin |
|---|---|---|
| `<URL>?action=ping` | Cek backend hidup | Tidak |
| `<URL>?action=all&token=<token sesi admin>` | Ambil **semua** data (JSON) | **Wajib** |
| `<URL>?action=produk&token=<token sesi admin>` | Ambil satu tabel (produk/transaksi/pelanggan/invoice/pegawai/absen/pemasok/pengeluaran/pembelian) | **Wajib** |
| `POST <URL>` body `{"table":"transaksi","row":{...},"token":"<token sesi admin>"}` | Tambah satu baris | **Wajib** |

Token didapat lewat login PIN admin di halaman Login Web App dan berlaku 12 jam;
tanpa token atau bila token kedaluwarsa, server menolak permintaan data (`UNAUTHORIZED`).
Yang terbuka tanpa token bukan hanya `ping`: halaman HTML Web App (termasuk halaman login/storefront),
`doPost` aksi `login` (dengan throttle), dan — bila snippet Blogger dipasang — tiga aksi publik etalase
(`store`, `validate-coupon`, `store-checkout`). Data sheet lewat `action=all`/nama tabel dan penulisan
data tetap wajib token admin.

Kamu bisa **menambah/mengedit baris langsung di Google Sheets** — API akan membaca data terbaru.

### Google Sheets hanya untuk GAS

Aplikasi React (mode Vercel) **tidak terhubung ke Google Sheets** — koneksi
Sheets di React dihapus (2026-12-20). Sheets hanya database versi GAS
Ringan ini, yang berdiri sendiri dengan halaman Web App-nya sendiri.
Data aplikasi React tersimpan lokal atau tersinkron ke Supabase/MySQL.
Foto produk unggahan di Inventaris React tersimpan sebagai data URL di
database toko dan ikut sinkron Supabase; Google Drive hanya dipakai versi
GAS Apps Script.

Untuk saat ini kamu juga bisa memakai Sheet sebagai sumber data untuk:
- **Looker Studio** (dashboard gratis dari Google) → Data source: URL `?action=all` — **tidak bisa tanpa
  token** (butuh `?action=all&token=<token sesi admin>`, token kedaluwarsa 12 jam; untuk
  dashboard permanen, pakai konektor Sheets langsung, bukan URL ini)
- **Add-on / script lain** yang memanggil API yang sama (wajib kirim token admin seperti tabel API di atas)

### Gap parity (jujur)

Versi Google Apps Script belum setara dengan aplikasi React. Yang **belum** dibangun di GAS:
- **PPN bisa diatur %** — GAS masih PPN 11% hardcoded.
- **Split payment fleksibel** — GAS masih split 2-metode (metode ke-2 selalu sisa).
- **Mode Sewa/Rental** — belum ada di GAS sama sekali.
- **Reservasi Marketplace** — belum ada di GAS sama sekali (butuh sheet baru: reservasi + marketplace).
- **Role Crew/Gudang/Admin Gudang, produk cafe tanpa stok + modal per porsi, ID Card staf, dan Profil Saya bisa diisi** (2027-01-02) — baru di aplikasi React + proxy cloud/MySQL, belum di GAS. Folder `gas/` kanonis juga **tidak ada di clone ini** (yang ada `google-apps-script/` dan `gas-build/`), jadi paritas GAS untuk fitur ini tidak diklaim.
- **Varian produk di GAS Ringan/Blogger** — Inventori/Kasir/Storefront GAS Ringan dan etalase Blogger sudah punya pemilih varian (stok+harga per varian, retur/batal per varian); halaman admin Blogger adalah bungkus iframe admin GAS Ringan dengan login+sesi tetap di GAS. Jalur GAS satu-satunya adalah GAS Ringan di folder `gas/`.

Bila mau parity, perlu dibangun terpisah lalu deploy ulang Web App.

### Tips & catatan
- **Update kode**: setelah mengubah kode `gas/`, push ulang dengan clasp lalu deploy ulang lewat **Deploy → Kelola deployment → ✏️ → Versi baru** (URL deployment tetap sama — perilaku platform Apps Script).
- **Jangan bagikan URL publik** kalau data sensitif — akses "Anyone" berarti siapa pun yang punya URL bisa
  membuka halaman Web App (termasuk login/storefront) dan memanggil `?action=ping`, aksi `login`, serta tiga
  aksi publik Blogger bila snippet-nya dipasang. URL saja **tidak cukup** untuk membaca/menulis data sheet:
  `?action=all`, `?action=<sheet>`, dan `doPost` data butuh token sesi admin (didapat lewat login PIN di
  halaman Login Web App). Untuk internal, ganti akses ke **Saya** lalu pakai dengan login Google.
- Butuh mode **sepenuhnya spreadsheet tanpa React**? Cukup pakai sheet `produk` + `transaksi` dan buat form input lewat **Data → Buat formulir**.

---

## 💾 Backend data

**Semua kunci database hanya di server (2026-12-20).** Tidak ada kolom
kunci di Pengaturan, tidak ada kunci di bundle/localStorage, dan browser
tidak pernah mengirim kunci — pemindai situs tidak menemukan kunci apa
pun. Browser hanya memegang token sesi 12 jam sesudah login PIN yang
diverifikasi server. Konfigurasi lama yang masih menyimpan kunci di
browser dibersihkan otomatis saat aplikasi dibuka (adapter manual lama
dialihkan ke Supabase otomatis). **Kunci lama yang pernah masuk browser
(anon key manual / API key MySQL lama) anggap sudah terekspos: rotasi**
— buat kunci/token baru di dashboard penyedia, isi di env server,
cabut yang lama.

Aplikasi **cloud-first bila variabel server diisi**: database cloud
sumber utama, perangkat hanya cache offline. Perangkat baru langsung
otomatis sinkron tanpa isi URL/kunci dan tanpa tarik manual; PIN portal
diverifikasi server. Mode **Lokal sendiri** tetap ada untuk orang yang
memakai project ini sendiri. Hanya **satu** backend yang jalan.

| Backend | Cocok untuk | Cara pasang (sekali, di server) |
|---|---|---|
| **Lokal sendiri** | Satu perangkat, pemakaian sendiri | Pengaturan admin → Backend Data |
| **Supabase otomatis (utama)** | Multi-perangkat/domain | Vercel Environment Variables: `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` (tanpa `VITE_`), Redeploy; jalankan `supabase/schema.sql` (SQL skema deny-all; tombol "Salin SQL skema" di Pengaturan admin menyalinnya) di SQL Editor. Urutan: isi env → Redeploy → tes login/sinkron → SQL skema → tes lagi. |
| **Turso otomatis (alternatif)** | Multi-perangkat, SQLite cloud, tanpa SQL manual | Buat database di turso.tech / `turso db create toko-kita`; Vercel Environment Variables: `TURSO_DATABASE_URL` (`turso db show toko-kita --url`) + `TURSO_AUTH_TOKEN` (`turso db tokens create toko-kita`), tanpa `VITE_`, Redeploy. Tabel kv dibuat otomatis server. |
| **Firebase otomatis (alternatif)** | Multi-perangkat, Firestore | Buat project Firebase + Firestore Database; Firestore Rules `allow read, write: if false;` (deny-all — server memakai service account); Project settings → Service accounts → Generate new private key; Vercel Environment Variables: `FIREBASE_PROJECT_ID` + `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY` (tanpa `VITE_`, private key tempel apa adanya), Redeploy. Koleksi dibuat otomatis server; JSON besar dipecah otomatis melewati batas dokumen Firestore 1 MiB. Browser tidak pernah bicara ke Firebase. |
| **MySQL/MariaDB server sendiri** | Data di server sendiri | Jalankan server tipis `server/` (env `SESSION_SECRET` + kredensial MySQL hanya di server), lalu di Pengaturan isi **URL API saja**. Login username + PIN seperti portal. |

Supabase, Turso, dan Firebase setara penuh (proxy `api/cloud.js` /
`api/turso.js` / `api/firebase.js`,
logika bersama `api/_cloud-core.js`): login PIN, portal pelanggan,
subset etalase publik tanpa login (produk tanpa harga beli, pengaturan
publik, meja, cabang tanpa GPS, agregat qty terjual), token karyawan
tidak boleh mengubah pengaturan/daftar karyawan (kecuali PIN sendiri),
login PIN dibatasi 5 gagal per IP+username (kunci 15 menit). MySQL
memakai pola yang sama di `server/index.js`. Pindah backend cloud:
sinkron terakhir di backend lama → ganti pilihan di Pengaturan →
Sinkron Sekarang mendorong data lokal lengkap ke backend baru →
keluar-masuk portal sekali untuk token sesi baru.

**Supabase SQL skema:** RLS deny-all + grant dicabut, anon/authenticated
tidak bisa menyentuh tabel langsung walau anon key bocor; satu-satunya
jalan proxy server dengan secret key (`SUPABASE_SERVICE_ROLE_KEY` di
env server). Publishable/anon key tidak dipakai dan boleh dihapus dari
Vercel sesudah tes sinkron lulus. Batas jujur: model satu JSON utuh berarti
perangkat login tetap menerima DB utuh; PIN tetap harus kuat.

Detail arsitektur/env/skema: [`docs/data-layer.md`](docs/data-layer.md).

**Aturan eksklusif: hanya satu backend data yang jalan** (Lokal,
Supabase, Turso, Firebase, atau MySQL). Google Sheets dan Google Drive hanya
untuk versi GAS Apps Script — aplikasi React tidak terhubung ke Sheets
dan tidak mengunggah foto ke Drive. Foto produk tersimpan sebagai data
URL di database toko dan ikut sinkron backend terpilih.

---

## 🌐 Deploy ke Vercel

1. Import repo ini di [vercel.com/new](https://vercel.com/new).
2. **Framework Preset**: **Vite** (biasanya terdeteksi otomatis).
3. **Build Command**: biarkan default (`npm run build`) — build menjalankan `prebuild` (`scripts/copy-face-models.mjs`, menyalin model wajah) lalu Vite.
4. **Output Directory**: `dist` (default Vite).
5. **Environment Variables** — di dashboard Vercel (Settings →
   Environment Variables), isi hanya yang kamu pakai:

   | Variabel | Kapan diisi |
   |---|---|
   | `VITE_DB_ADAPTER` | Kalau backend awal bukan Lokal (`cloud` / `turso` / `firebase` / `mysql`) |
   | `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` | Supabase otomatis SQL skema — server-side, tanpa `VITE_` |
   | `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` | Turso otomatis — server-side, tanpa `VITE_` |
   | `FIREBASE_PROJECT_ID` + `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY` | Firebase otomatis — server-side, tanpa `VITE_` |
   | `VITE_MYSQL_API_URL` | Kalau backend awal MySQL (URL server tipis `server/`; URL bukan rahasia) |

   Backend Lokal tidak butuh env var apa pun. Kunci database **tidak
   pernah** diisi di Pengaturan/browser — hanya env server di atas, dan
   env baru berlaku setelah **deploy ulang**.
6. **Deploy** → URL langsung hidup. Routing SPA sudah ditangani
   `vercel.json` (semua path diarahkan ke `/index.html`).

---

## 🖥️ Self-host

### Hosting statis (aplikasi saja)

```bash
npm run build        # hasil build ke dist/
npx serve dist       # sajikan di http://localhost:3000
```

Dengan nginx, arahkan root ke `dist/` dan jatuhkan semua path yang bukan
file ke `index.html` (React Router):

```nginx
server {
  listen 80;
  server_name toko.contoh.id;
  root /var/www/toko-kita/dist;
  index index.html;
  location / {
    try_files $uri $uri/ /index.html;
  }
}
```

### Server MySQL tipis (hanya kalau pakai backend MySQL)

Server tipis di `server/` (Node stdlib `http` + `mysql2`) hanya menyimpan
dan mengembalikan seluruh isi DB sebagai satu dokumen JSON — tanpa logika
bisnis. Cara menjalankan:

```bash
cd server
npm install
# isi env (koneksi MySQL + SESSION_SECRET, hanya di server) — lihat server/README.md
node index.js
```

Jalankan sebagai layanan yang tetap hidup (mis. `systemd` atau `pm2`) dan
di belakang HTTPS. Untuk MySQL-nya sendiri: buat database + user khusus,
lalu buat tabel `kv_store` sesuai skema di `server/schema.sql`. Detail
lengkap (env server, endpoint, skema) ada di `server/README.md` dan
[`docs/data-layer.md`](docs/data-layer.md).

Panduan install lengkap di hosting sendiri (VPS Nginx + MariaDB/MySQL,
atau shared hosting cPanel dengan Node.js):
[`docs/PANDUAN-HOSTING-SENDIRI.md`](docs/PANDUAN-HOSTING-SENDIRI.md).
Browser login username + PIN ke server tipis dan memegang token sesi;
password MySQL + `SESSION_SECRET` tidak pernah keluar dari server.
`/api/health` publik hanya menjawab `{ok:true}`.

---

## 🔒 Privasi
- **Mode Vercel**: data toko tetap lokal di perangkat (localStorage) selama backend Lokal dipakai. Font Sora + Plus Jakarta Sans self-hosted (@fontsource, ikut bundle). Browser tetap memuat gambar eksternal bila banner/foto memakai URL luar, dan data memang dikirim bila backend Supabase/MySQL dihubungkan. Aplikasi React tidak punya koneksi Google sama sekali (Sheets/Drive hanya GAS, font self-hosted, tautan peta absensi ke OpenStreetMap).
- **Mode Apps Script**: data tinggal di Google Sheets milikmu sendiri, di akun Google-mu.
- **Mode cloud/MySQL**: data tersinkron ke backend pilihanmu sendiri (Supabase/Turso/Firebase/server MySQL milikmu). Kunci database hanya di env server — tidak terlihat di browser/pemindai situs; browser hanya token sesi PIN 12 jam. Detailnya di [`docs/data-layer.md`](docs/data-layer.md#6-keamanan--baca-sebelum-memakai-backend-jarak-jauh).

---

## 🔐 Keamanan saat ini

- **Auth GAS server-side** — login PIN admin menghasilkan token sesi (SHA-256+salt, berlaku 12 jam) dengan throttle 5 gagal / 5 menit. Data sheet lewat `action=all`/nama tabel dan penulisan data wajib token admin; yang terbuka tanpa token adalah `?action=ping`, halaman HTML Web App (termasuk login/storefront), `doPost` aksi `login` (dengan throttle), dan — bila snippet Blogger dipasang — tiga aksi publik etalase (`store`, `validate-coupon`, `store-checkout`). Hash PIN admin tersimpan sebagai ScriptProperty, tetapi baris karyawan dikembalikan utuh ke sesi admin yang meminta data, jadi **hash PIN karyawan ikut terkirim ke sesi admin** (bukan ke publik).
- **Portal pelanggan** — PIN portal adalah 4 digit terakhir nomor HP, dengan throttle login 5 gagal / 5 menit dan log login gagal. Tidak ada UI admin untuk menampilkan PIN portal saat ini, dan tidak ada PIN acak per pelanggan atau mekanisme rotasi.
- **Server MySQL tipis + proxy cloud (Supabase/Turso/Firebase)** — login PIN terverifikasi server + token sesi HMAC 12 jam (rahasia hanya di env server). Perangkat karyawan menerima data operasional **tanpa hash PIN admin, hash PIN karyawan lain, dan hash PIN portal pelanggan** (hanya hash PIN sendiri + salt); saat karyawan mendorong data, server memulihkan kredensial teredaksi dari database tersimpan, jadi push karyawan tidak bisa menghapus/menetapkan hash PIN siapa pun. Token terikat versi kredensial pemiliknya: karyawan dihapus atau PIN diganti = token lama mati termasuk untuk refresh, dan sesi berakhir mutlak 7 hari sejak login awal (sesudah itu login PIN ulang). Tanpa token hanya subset etalase publik (+ health `{ok:true}` di MySQL); seed pertama tanpa token hanya saat database kosong dan token karyawan tidak bisa men-seed. Kunci login 5 gagal/15 menit per IP+username **dan** 10 gagal = kunci 30 menit per username dari IP mana pun; `x-forwarded-for` dari klien tidak dipercaya (proxy cloud memakai IP dari platform, server MySQL memakai IP socket kecuali `TRUST_PROXY=1` di belakang reverse proxy tepercaya). Rate-limit MySQL 120 permintaan/menit/IP; CORS hanya origin persis `ALLOWED_ORIGIN`; error generik, pesan mentah MySQL tidak dikirim ke klien. Hash PIN masih SHA-256+salt satu putaran, jadi perangkat admin/database yang bocor tetap bisa menebak PIN pendek offline — pakai PIN 6 angka. **Kupon & gift card divalidasi di server**: perangkat karyawan tidak lagi menerima daftar kode aktif/saldo (tidak bisa dibaca dari DevTools/localStorage kasir; salinan lama dibuang saat karyawan login/sinkron), kasir mengetik kode dari pelanggan lalu server menjawab hasil kode itu saja (`coupon-check`/`gift-check`, maks 30 cek/menit/akun) dan mencatat pemakaian saat checkout (`coupon-redeem`); push karyawan tidak bisa membuat/mengubah/menghapus kode atau saldo. Mode lokal tanpa backend tetap validasi lokal seperti sebelumnya, dan kupon etalase online tetap dibaca dari data lokal perangkat itu. **Guard per-role server** (2027-01-02, cloud + MySQL sama): role diturunkan dari data karyawan tersimpan di server; Crew/Gudang/Admin Gudang hanya menerima data pribadi sendiri + produk/opname cabang ditetapkan (tanpa transaksi/pelanggan/keuangan/kupon/karyawan lain; modal hanya untuk Admin Gudang), dan push mereka **direkonstruksi server** dari data tersimpan + irisan yang diizinkan sehingga payload yang diubah paksa (harga, stok cabang lain, transaksi, jurnal, role, username, cabang, gaji, status) tidak berpengaruh; kupon/gift card hanya role POS (Admin/Kasir/Manajer) di server; **kasir/manajer/karyawan biasa juga direkonstruksi allowlist per role** — `products`/`branches`/`deletedProducts`/transaksi lama/jurnal lama tidak bisa diubah bebas lewat payload (stok hanya bergerak sesuai transaksi/retur baru yang tervalidasi, harga/modal hanya Admin utama, Admin Gudang hanya stok cabang sendiri); **klaim pengeluaran yang sudah disetujui nominalnya terkunci** (pemutus hanya mengubah status); profil sendiri hanya field aman (foto raster kecil, SVG ditolak; HP divalidasi); token mati bila role/cabang/PIN/username pemilik berubah. Batas jujur: mode lokal penuh di satu perangkat tetap memegang seluruh DB di localStorage perangkat itu — guard server hanya berlaku pada backend cloud/MySQL.
- **Header keamanan Vercel** — CSP ketat di `vercel.json` (`default-src 'self'`; `script-src 'self' 'wasm-unsafe-eval'` tanpa script inline — inisialisasi tema/bahasa ada di `public/theme-init.js`, `wasm-unsafe-eval` untuk model wajah/barcode; `style-src 'self' 'unsafe-inline'` karena React/animasi menulis style inline; `img-src 'self' data: blob: https:` untuk foto produk data URL, pratinjau kamera, dan URL gambar banner/hero luar; `connect-src 'self' https:` karena proxy cloud same-origin tetapi URL server MySQL milik pengguna bisa https di host lain; `worker-src 'self' blob:`, `frame-src 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`), X-Frame-Options, X-Content-Type-Options, Referrer-Policy, dan Permissions-Policy (`camera=(self)` karena scan barcode & absensi wajah memakai kamera; `geolocation=(self)` karena absensi memakai GPS — karyawan tetap harus mengizinkan lokasi di browser; `microphone=()`, `payment=()`, `usb=()`, dan sensor gerak tetap dimatikan karena tidak ada fitur yang memakainya).
- **Toolchain** — vite 6, react-router 7.18.7 (sesuai `package-lock.json`).

### Batas yang masih berlaku (jujur)

- **Supabase**: Uji Koneksi berhasil dan sinkron data lokal → Supabase sudah dilakukan, cek di perangkat lain masih menunggu konfirmasi. Skema SQL terverifikasi terhadap Postgres 16.2 lokal (`supabase/schema.sql` — 1 tabel `toko_kita_kv`, SQL skema deny-all). **MySQL/GAS live masih belum divalidasi end-to-end** (tanpa kredensial layanan asli).
- **Absensi wajah** masih memerlukan validasi live (kamera asli belum dites, karyawan harus daftar ulang wajah).
- **Nilai PIN seed lama masih tertulis** di `src/lib/session.js` — nilai ini tidak lagi berlaku untuk login, hanya tersimpan sebagai nilai yang dihapus (`REVOKED_SEED_PINS`) agar jelas sudah tidak bisa dipakai. Nilainya tidak dicantumkan di README ini.
- **Mode localStorage bisa diubah dari DevTools** (tidak ada cara untuk memblokirnya).
- **Push dari perangkat admin masih mengirim seluruh DB termasuk hash PIN** ke backend milikmu sendiri (admin memang memegangnya untuk verifikasi lokal); perangkat karyawan tidak lagi menerima hash PIN orang lain dari server, jadi push karyawan tidak membawanya dan server memulihkan kredensial teredaksi dari database tersimpan. Hash PIN tidak pernah ditampilkan di UI.
- **PIN portal pelanggan masih diturunkan dari nomor HP** (4 digit terakhir) + throttle 5/5 menit.
- **Sinkron PIN server GAS** memerlukan penanganan khusus dan belum dibahas; logika PIN server GAS saat ini apa adanya.

---

## 📱 PWA — install & offline

Toko-Kita bisa di-install ke layar utama HP/desktop sebagai aplikasi (PWA):

- **Tombol Install** ada di header etalase (di samping tombol tema/Akun Saya)
  dan di topbar admin/karyawan (di samping tombol tema/Buka Kasir). Tombol
  hanya muncul bila browser menawarkan install dan aplikasi belum
  terinstall; di iPhone/iPad tombol membuka petunjuk
  **Bagikan → Tambah ke Layar Utama**.
- **Offline dari cache hasil build**: saat build, service worker
  (`scripts/pwa.mjs`) digenerate dengan daftar precache tampilan aplikasi
  (index, JS/CSS/font ber-hash, manifest, ikon 192/512/maskable dari logo
  yang ada). Sesudah kunjungan pertama, aplikasi bisa dibuka tanpa
  internet. Chunk besar yang jarang dipakai (wajah/grafik) dan model wajah
  ter-cache saat pertama dibuka online.
- **Data tidak ikut cache**: permintaan `/api/` dan data cloud selalu lewat
  jaringan, tidak pernah disimpan service worker. Data lokal tetap di
  penyimpanan perangkat seperti sebelumnya.
- **Update tidak memaksa**: versi baru menunggu; muncul pemberitahuan
  "Versi baru Toko-Kita tersedia" dan aplikasi baru dimuat ulang saat
  pengguna menekan **Muat ulang**, jadi tab kasir yang sedang terbuka tidak
  terganggu di tengah transaksi.

## 🗺️ Roadmap

- [x] **Toko online** — katalog + keranjang + checkout, "Sering dibeli bersama", kupon, self-order meja (mode Cafe/Restoran), deskripsi asli per produk, baris aksi Quick View menempel, keranjang tersimpan (`tk_cart_v1`), instalasi baru mulai kosong tanpa data dummy dan dummy seed lama dibersihkan otomatis (persis id+nama seed, data asli aman), bahasa ID/EN, banner promo geser yang diatur dari admin
- [x] **Mode Usaha** — Retail, Cafe/Restoran, Percetakan, Sewa/Rental
- [x] **Reservasi Marketplace** — stok berkurang saat reservasi dibuat, omset masuk saat Diterima, fee per marketplace (persen/nominal, bisa diubah), **uang diterima bisa diinput sendiri per transaksi**, marketplace custom (tambah/ubah/hapus), saldo per marketplace, jurnal seimbang otomatis (4100/1120/5210/5200/4200 + HPP bila ada harga beli), pencarian produk di dialog reservasi (nama/SKU, stok 0 tidak bisa dipilih)
- [x] **Harga lengkap per produk + Daftar Harga + foto profil admin** — form Inventaris punya Harga Jual, Harga Beli (fallback HPP/AVCO bila belum ada riwayat pembelian), Diskon %, dan Harga Grosir per produk (mengalahkan pricelist Grosir global saat qty mencapai batas grosir); kartu **Daftar Harga** di Pengaturan untuk mengubah % Harga Normal/Member/Grosir dan tambah daftar baru (tersimpan per perangkat, belum ikut sinkron); foto profil admin di Pengaturan → Keamanan — PIN Admin, tampil di sidebar sebagai ganti huruf awal
- [x] **Portal pelanggan** — masuk dengan nomor HP + PIN, rincian quotation/pesanan/pengiriman/tagihan, poin loyalitas, konfirmasi bayar menunggu verifikasi admin, ubah profil + alamat, unduh/cetak invoice, tetapkan pemilik record lawas
- [x] **Karyawan murni** — `/admin` hanya admin, menu karyawan hanya menu pribadi + Kasir bila peran boleh, Pengaturan Saya (ganti PIN + mode gelap/terang), kasir tanpa chip/panel Kupon & Gift Card (kolom kode manual saja, admin maupun karyawan), kelola kupon+gift card di menu admin `/admin/kupon`
- [x] **POS + PPN bisa diatur persennya** (tarif default 11%; PPN nonaktif secara default) + struk 80mm
- [x] **Sesi kasir + kembalian + split payment multi-metode** (maks 4 baris) + struk penutup sesi
- [x] **Pembelian + RFQ + PO** dengan stok masuk otomatis + vendor bill
- [x] **Akuntansi double-entry** + jejak audit rinci (siapa mengubah apa)
- [x] **Absensi wajah + GPS** (verifikasi wajah saja + lokasi; sidik jari WebAuthn untuk login portal, antrean "Perlu verifikasi"; **retensi 3 bulan kalender termasuk bulan berjalan** Asia/Jakarta — prune otomatis lokal/cloud/MySQL tanpa hapus manual + **Download data absen CSV** (bukan XLSX, tanpa foto; sumber database server saat download bukan cache lokal — klien hanya kirim kategori/rentang, offline gagal+coba lagi tanpa fallback, mode lokal murni berlabel "database lokal perangkat ini"; Admin utama semua/per karyawan, non-admin termasuk Manajer hanya miliknya sendiri, bulan terhapus tidak bisa diunduh; isi database hanya rekaman terakhir + rekap bulanan angka, riwayat harian perangkat asal terpisah berlabel bukan database); GPS diizinkan `geolocation=(self)` di produksi Vercel, karyawan mengizinkan lokasi di browser — lihat bagian Keamanan saat ini)
- [x] **Retensi 3 bulan semua data + Pusat Download/Arsip Data** (pilihan A: semua riwayat/transaksi tertutup bulan kedaluwarsa terhapus otomatis Asia/Jakarta; dokumen terbuka + master selamat walau tua; saldo lipatan jurnal/AVCO/cuti; laporan bulan terhapus tidak bisa dibuat lagi — download CSV dulu, bukan XLSX; sumber database server saat download bukan cache lokal — klien hanya kirim kategori/rentang, offline gagal+coba lagi tanpa fallback, mode lokal murni berlabel "database lokal perangkat ini"; Admin utama semua kategori di Pengaturan, non-admin termasuk Manajer hanya miliknya sendiri + opname cabang sendiri di Izin/Cuti)
- [x] **Izin/Cuti + slip gaji + klaim** karyawan
- [x] **UI shadcn/ui + ikon Lucide** (tema biru-terang; mode gelap sebagai varian)
- [x] **Google Apps Script** — versi Ringan di folder `gas/` (19 file `.gs` + 45 file `.html`; fitur inti + HRD/absensi, database Sheets, foto di Drive; panduan di [docs/PANDUAN-GAS-BLOGGER.md](docs/PANDUAN-GAS-BLOGGER.md))
- [x] **Etalase Blogger** — tema Blogger di folder `blogger/` (`tema-blogger.xml` + snippet endpoint publik GAS `tambahan-gas-publik.gs.txt`) yang tersambung ke endpoint publik GAS (katalog, keranjang, kupon, checkout; panduan pasang di [docs/PANDUAN-GAS-BLOGGER.md](docs/PANDUAN-GAS-BLOGGER.md) dan [blogger/PANDUAN-PASANG.md](blogger/PANDUAN-PASANG.md))
- [x] **Foto produk** — upload foto produk di Inventaris, tersimpan di database toko/Supabase
- [x] **Keamanan** — auth PIN server-side GAS (data sheet wajib token admin; hash PIN karyawan ikut terkirim ke sesi admin), header keamanan Vercel, `/api/health` wajib auth, CORS ketat, rate-limit server MySQL (lihat bagian Keamanan saat ini)
- [x] **Supabase/MySQL adapter** — Supabase: Uji Koneksi berhasil dan sinkron lokal → Supabase sudah dilakukan (cek perangkat lain menunggu konfirmasi); MySQL masih dites melawan mock lokal, belum dengan layanan asli
- [ ] **Dashboard GAS `?page=ui`** — slug `ui` belum terpetakan (saat ini jatuh ke Beranda publik)
- [x] **Multi-cabang** — menu Cabang: tiap cabang punya GPS + radius absensi sendiri, karyawan ditetapkan ke cabang, stok produk/varian terpisah per cabang (total gabungan tetap tampil), Kasir mengurangi stok cabang kasir, opname hanya mengoreksi cabang terpilih; karyawan berizin inventori membuka Stock Opname dari menu karyawan dan terkunci ke cabang yang ditetapkan (tidak bisa memilih cabang lain, riwayat hanya cabangnya), admin bebas memilih semua cabang dan melihat gabungan. Data lama otomatis masuk Cabang Utama (GPS lama ikut) dan cabang ikut sinkron cloud
- [ ] **Cetak struk thermal (ESC/POS)** — saat ini hanya PDF hasil print
- [ ] **Approval Izin/Cuti & slip gaji PDF otomatis** — roadmap Q4 (slip gaji diunduh sebagai PDF rapi)

---

## 🛠️ Teknologi

- **React 18** + **Vite 6** + **Tailwind CSS 3**
- **shadcn/ui** + **Radix UI** (komponen)
- **Lucide** (ikon)
- **Recharts** (grafik)
- **face-api.js** (pengenal wajah — model diunduh saat install)
- **html5-qrcode** (scan barcode kamera)
- **Motion** (halaman admin/karyawan masuk bergeser dari kanan sambil memudar 280ms ease-out tiap pindah rute; transform dibersihkan sesudahnya agar modal `position:fixed` tetap relatif ke layar)
- **GSAP + ScrollTrigger** (angka statistik dashboard menghitung naik ke nilai nyata; seksi etalase publik bertanda `data-reveal` — hero, katalog, footer — muncul memudar + naik 280ms ease-out dengan stagger 50ms sekali saat masuk layar)
- **Lenis** (gulir halus hanya di rute publik, bukan `/admin` dan `/karyawan`; area gulir modal/laci keranjang ditandai `data-lenis-prevent` agar menggulir sendiri)
- **Dropdown menarik di semua halaman**: semua Select shadcn (108 pemakaian di 41 file halaman/komponen) memakai trigger membulat dengan chevron dalam pill biru muda yang jadi biru penuh dan berputar saat panel terbuka, panel membulat dengan item terpilih bercentang; select bawaan browser (Pengaturan Website, Kupon) memakai chevron biru yang sama; placeholder bersih tanpa tanda strip (mis. "Pilih pemasok")
- **Motion premium** (token di `src/lib/motion.js` + CSS di `src/index.css`): elemen yang membuka memakai ease-out (bukan linear) 200–300ms — dialog/alert/sheet/dropdown/select/toast/panel seragam 260ms, keluar 200ms; daftar masuk berurutan dengan stagger 50ms (grid produk etalase, hasil command palette, item dropdown/select, seksi `data-reveal`); tombol menyusut ke scale 0,96 saat ditekan lalu kembali dengan spring 200ms (tombol shadcn, `.btn-primary`, tab, tombol tutup, dan tombol biasa lain; select sebagai field dikecualikan, chevron-nya berputar ease-out); elemen membuka dari tombol yang menekannya — dropdown/select dari transform-origin trigger Radix, dialog/alert/command palette/modal scan diarahkan ke tombol terakhir yang ditekan (klik/sentuh/keyboard), laci menu mobile masuk dari tepi kiri, ganti tema circular reveal dari tombol toggle. Pengecualian durasi yang disengaja: circular reveal tema (desktop 0,7 detik, mobile 0,5 detik) dan angka CountUp 0,9 detik (menghitung nilai, bukan elemen membuka)
- Semua animasi di atas mati total bila `prefers-reduced-motion: reduce` (elemen tetap terlihat, tanpa scale/stagger/geser)

---

## 🙏 Kredit Skill

| Skill | Pembuat | Repo |
|---|---|---|
| anti-slop | miqdadbadjuber | [github.com/miqdadbadjuber/anti-slop](https://github.com/miqdadbadjuber/anti-slop) |
| superpowers | obra | [github.com/obra/superpowers](https://github.com/obra/superpowers) |
| hallmark | Nutlope | [github.com/Nutlope/hallmark](https://github.com/Nutlope/hallmark) |
| frontend-design | Anthropic | [github.com/anthropics/claude-code](https://github.com/anthropics/claude-code) |
| security-audit | Cloudflare | [github.com/cloudflare/security-audit](https://github.com/cloudflare/security-audit) |
| humanizer | blader | [github.com/blader/humanizer](https://github.com/blader/humanizer) |

Atribusi 4 skill (hallmark, frontend-design, security-audit, humanizer) menurut catatan instalasi; tidak terverifikasi dari isi file skill.

---

## 📄 Lisensi

MIT — (tidak ada file LICENSE di repo ini).
