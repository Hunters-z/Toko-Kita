// Tes retensi 3 bulan SEMUA data riwayat/transaksi + Pusat Download
// (2027-01-02, pilihan A paduka). Jalankan:
//   node scripts/test-retensi-semua-data.mjs
// Tanpa jaringan: fungsi murni src/lib/retensiData.js + cerminan
// prune api/_cloud-core.js (cloud) dan server/index.js (MySQL).
import {
  bulanJakartaRetensi, daftarBulanRetensiData, bulanTertuaRetensiData,
  jadwalHapusRetensi, bulanKedaluwarsaRetensi, pruneRetensiDb,
  barisDownloadRetensi, csvRetensi, namaFileRetensi, infoRetensiDb,
  KATALOG_DOWNLOAD_RETENSI,
} from '../src/lib/retensiData.js'
import { pruneRetensiDb as pruneCloud } from '../api/_cloud-core.js'
import { pruneRetensiDb as pruneMysql } from '../server/index.js'

let lulus = 0, gagal = 0
const cek = (nama, kondisi) => {
  if (kondisi) { lulus++; console.log('  ok  ', nama) }
  else { gagal++; console.log('  GAGAL', nama) }
}
const sama = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const ada = (arr, id) => (arr || []).some(r => String(r?.id) === String(id))

// ---- Batas bulan Asia/Jakarta + timezone ----
const mar31 = Date.parse('2027-03-31T23:59:59+07:00')
const apr1 = Date.parse('2027-04-01T00:00:00+07:00')
cek('31 Mar 23.59 WIB tersimpan Jan+Feb+Mar',
  sama(daftarBulanRetensiData(mar31), ['2027-01', '2027-02', '2027-03']))
cek('31 Mar Jan belum kedaluwarsa', !bulanKedaluwarsaRetensi('2027-01', mar31))
cek('1 Apr 00.00 WIB tersimpan Feb+Mar+Apr, Jan kedaluwarsa',
  sama(daftarBulanRetensiData(apr1), ['2027-02', '2027-03', '2027-04'])
  && bulanKedaluwarsaRetensi('2027-01', apr1) && !bulanKedaluwarsaRetensi('2027-02', apr1))
cek('UTC belum ganti bulan tapi Jakarta sudah (31 Mar 17.30Z = 1 Apr WIB)',
  bulanJakartaRetensi(Date.parse('2027-03-31T17:30:00Z')) === '2027-04')
cek('1 Mei Feb kedaluwarsa', bulanKedaluwarsaRetensi('2027-02', Date.parse('2027-05-01T00:00:00+07:00')))
cek('rollover Des->Jan: 1 Jan 2027 tersimpan Nov+Des+Jan, Okt kedaluwarsa',
  sama(daftarBulanRetensiData(Date.parse('2027-01-01T00:00:00+07:00')), ['2026-11', '2026-12', '2027-01'])
  && bulanKedaluwarsaRetensi('2026-10', Date.parse('2027-01-01T00:00:00+07:00')))
cek('jadwal hapus saat Mar: 1 Apr hapus Jan',
  sama(jadwalHapusRetensi(mar31), { tanggal: '2027-04-01', bulanTerhapus: '2027-01' }))
cek('bulan tertua Apr 2027 = Feb 2027', bulanTertuaRetensiData(apr1) === '2027-02')

// ---- Fixture: kini 15 Apr 2027 (tertua Feb 2027, Jan kedaluwarsa) ----
const APR = Date.parse('2027-04-15T10:00:00+07:00')
const dbAwal = () => ({
  products: [{ id: 'p1', name: 'Mainan', stock: 7, buyPrice: 1000 }],
  employees: [{ id: 'e1', name: 'Budi', username: 'budi', role: 'crew', branchId: 'b1', pinHash: 'RAHASIA', faceDescriptor: [1, 2] },
    { id: 'e2', name: 'Doni', username: 'doni', role: 'kasir', branchId: 'b2', pinHash: 'RAHASIA2' }],
  customers: [{ id: 'c1', name: 'Sari', portalPinHash: 'RAHASIA3' }],
  branches: [{ id: 'b1', name: 'Pusat' }, { id: 'b2', name: 'Cabang' }],
  settings: { storeName: 'Toko' },
  txs: [
    { id: 'tx-jan', date: '2027-01-10', total: 50000, items: [{ productId: 'p1', name: 'Mainan', qty: 1, price: 50000, cost: 1000 }] },
    { id: 'tx-feb', date: '2027-02-10', total: 60000, items: [] },
    { id: 'tx-piutang', date: '2027-01-05', total: 70000, items: [] },
    { id: 'tx-depan', date: '2027-05-01', total: 1, items: [] },
    { id: 'tx-rusak', date: 'bukan-tanggal', total: 1, items: [] },
  ],
  payments: [
    { id: 'pay-jan', txId: 'tx-jan', date: '2027-01-10', paid: 50000 },
    { id: 'pay-piutang', txId: 'tx-piutang', date: '2027-01-05', paid: 10000 },
  ],
  tk_pos_receivables: [{ id: 'rc1', txId: 'tx-piutang', total: 70000, paid: 10000, status: 'belum', createdAt: '2027-01-05' }],
  invoices: [
    { id: 'inv-lunas-jan', date: '2027-01-08', total: 100000, payments: [{ date: '2027-01-09', amount: 100000, method: 'tunai' }] },
    { id: 'inv-terbuka-jan', date: '2027-01-08', total: 100000, payments: [{ date: '2027-01-09', amount: 40000, method: 'tunai' }] },
  ],
  tk_coupons: [
    { id: 'cp-mati', code: 'LAMA', active: false, createdAt: '2027-01-01', expiresAt: '2027-01-31' },
    { id: 'cp-aktif', code: 'BARU', active: true, createdAt: '2027-01-01', expiresAt: '2027-12-31' },
  ],
  tk_gift_cards: [
    { id: 'gc-saldo', code: 'GC1', balance: 25000, active: true, createdAt: '2026-12-01' },
    { id: 'gc-habis', code: 'GC2', balance: 0, active: true, createdAt: '2027-01-01' },
  ],
  tk_journal: [
    { id: 'j-des', date: '2026-12-15', memo: 'Des', lines: [{ account: '1100', accountName: 'Kas', debit: 100000, credit: 0 }, { account: '4100', accountName: 'Penjualan', debit: 0, credit: 100000 }] },
    { id: 'j-jan', date: '2027-01-15', memo: 'Jan', lines: [{ account: '1100', accountName: 'Kas', debit: 50000, credit: 0 }, { account: '4100', accountName: 'Penjualan', debit: 0, credit: 50000 }] },
    { id: 'j-feb', date: '2027-02-15', memo: 'Feb', lines: [{ account: '1100', accountName: 'Kas', debit: 20000, credit: 0 }, { account: '4100', accountName: 'Penjualan', debit: 0, credit: 20000 }] },
  ],
  purchases: [
    { id: 'po-jan', date: '2027-01-12', status: 'selesai', items: [{ productId: 'p1', qty: 10, cost: 1000 }] },
    { id: 'po-terbuka', date: '2027-01-12', status: 'dipesan', items: [{ productId: 'p1', qty: 5, cost: 2000 }] },
  ],
  tk_leaves: [
    { id: 'lv-budi-jan', employeeId: 'e1', type: 'cuti', startDate: '2027-01-06', endDate: '2027-01-08', days: 3, status: 'disetujui' },
    { id: 'lv-doni-jan', employeeId: 'e2', type: 'cuti', startDate: '2027-01-06', endDate: '2027-01-07', days: 2, status: 'disetujui' },
    { id: 'lv-menunggu', employeeId: 'e1', type: 'izin', startDate: '2027-01-20', endDate: '2027-01-20', days: 1, status: 'menunggu' },
  ],
  tk_expense_claims: [
    { id: 'cl-budi', employeeId: 'e1', date: '2027-03-05', desc: 'Bensin', amount: 50000, status: 'dibayar', paidAt: '2027-03-06', attachments: ['data:foto-rahasia'] },
  ],
  opname: [
    { id: 'op-b1', date: '2027-03-10', productName: 'Mainan', branchId: 'b1', employeeId: 'e1' },
    { id: 'op-b2', date: '2027-03-10', productName: 'Mainan', branchId: 'b2', employeeId: 'e2' },
  ],
  tk_schedules: { shifts: [{ id: 'sh1', name: 'Pagi' }], assignments: [
    { id: 'as-jan', employeeId: 'e1', shiftId: 'sh1', weekStart: '2027-01-04' },
    { id: 'as-apr', employeeId: 'e1', shiftId: 'sh1', weekStart: '2027-04-05' },
  ] },
  tk_recruitment: {
    jobs: [
      { id: 'job-tutup', title: 'Kasir', status: 'tutup', createdAt: '2027-01-02' },
      { id: 'job-buka', title: 'Gudang', status: 'buka', createdAt: '2027-01-02' },
    ],
    applicants: [
      { id: 'apl-ditolak', jobId: 'job-buka', name: 'X', stage: 'ditolak', createdAt: '2027-01-03' },
      { id: 'apl-wawancara', jobId: 'job-buka', name: 'Y', stage: 'wawancara', createdAt: '2027-01-03' },
    ],
  },
  tk_leave_balances: { rules: { accrualPerMonth: 1 }, balances: [
    { id: 'bal-2026', employeeId: 'e1', year: 2026, totalDays: 12 },
    { employeeId: 'e2', year: 2026, totalDays: 12 },
    { id: 'bal-2027', employeeId: 'e1', year: 2027, totalDays: 12 },
  ] },
  tk_maintenance: [{ id: 'mt1', name: 'AC', history: [
    { id: 'hist-jan', date: '2027-01-10', note: 'Servis Jan' },
    { date: '2027-01-20', note: 'Tanpa id Jan' },
    { id: 'hist-mar', date: '2027-03-10', note: 'Servis Mar' },
  ] }],
})
const saldoAkun = db => {
  const m = {}
  for (const e of db.tk_journal || []) for (const l of e.lines || [])
    m[l.account] = (m[l.account] || 0) + (l.debit || 0) - (l.credit || 0)
  return m
}

const awal = dbAwal()
const { db: d, terprune } = pruneRetensiDb(awal, APR)

// ---- Prune tertutup kedaluwarsa; terbuka + master selamat ----
cek('tx Jan tertutup hilang, Feb/depan/tanggal rusak selamat',
  !ada(d.txs, 'tx-jan') && ada(d.txs, 'tx-feb') && ada(d.txs, 'tx-depan') && ada(d.txs, 'tx-rusak'))
cek('tx piutang terbuka Jan selamat + payments-nya', ada(d.txs, 'tx-piutang') && ada(d.payments, 'pay-piutang'))
cek('payments tx terprune ikut hilang', !ada(d.payments, 'pay-jan'))
cek('invoice lunas Jan hilang, invoice terbuka Jan selamat',
  !ada(d.invoices, 'inv-lunas-jan') && ada(d.invoices, 'inv-terbuka-jan'))
cek('kupon mati hilang, kupon aktif selamat; gift bersaldo selamat, habis hilang',
  !ada(d.tk_coupons, 'cp-mati') && ada(d.tk_coupons, 'cp-aktif')
  && ada(d.tk_gift_cards, 'gc-saldo') && !ada(d.tk_gift_cards, 'gc-habis'))
cek('master selamat: produk/karyawan/pelanggan/cabang/settings',
  ada(d.products, 'p1') && d.employees.length === 2 && ada(d.customers, 'c1')
  && d.branches.length === 2 && d.settings.storeName === 'Toko')
cek('PO selesai Jan hilang, PO terbuka selamat',
  !ada(d.purchases, 'po-jan') && ada(d.purchases, 'po-terbuka'))
cek('cuti disetujui Jan hilang, izin menunggu selamat',
  !ada(d.tk_leaves, 'lv-budi-jan') && ada(d.tk_leaves, 'lv-menunggu'))
cek('bersarang: assignment Jan hilang Apr selamat, shifts master utuh',
  !ada(d.tk_schedules.assignments, 'as-jan') && ada(d.tk_schedules.assignments, 'as-apr')
  && d.tk_schedules.shifts.length === 1)
cek('rekrutmen: job tutup + pelamar ditolak hilang, terbuka selamat',
  !ada(d.tk_recruitment.jobs, 'job-tutup') && ada(d.tk_recruitment.jobs, 'job-buka')
  && !ada(d.tk_recruitment.applicants, 'apl-ditolak') && ada(d.tk_recruitment.applicants, 'apl-wawancara'))
cek('saldo cuti 2026 hilang (ber-id + gabungan), 2027 + rules selamat',
  !d.tk_leave_balances.balances.some(b => b.year === 2026)
  && ada(d.tk_leave_balances.balances, 'bal-2027') && !!d.tk_leave_balances.rules)
cek('perawatan master selamat, history Jan hilang Mar selamat',
  ada(d.tk_maintenance, 'mt1') && d.tk_maintenance[0].history.length === 1
  && d.tk_maintenance[0].history[0].id === 'hist-mar')
cek('terprune tercatat', (terprune.txs || 0) >= 1 && (terprune.tk_journal || 0) === 2)

// ---- Saldo lipatan persis ----
cek('jurnal Des+Jan dilipat satu saldo awal, Feb utuh',
  d.tk_journal.filter(e => String(e.id).startsWith('RETENSI-SALDO-')).length === 1
  && ada(d.tk_journal, 'j-feb') && !ada(d.tk_journal, 'j-des') && !ada(d.tk_journal, 'j-jan'))
cek('saldo semua akun jurnal sebelum = sesudah prune',
  sama(saldoAkun(awal), saldoAkun(d)))
cek('lipatan biaya produk dari PO Jan: 10 x 1000',
  sama(d.tk_retensi_saldo.produkBiaya.p1, { qty: 10, totalBiaya: 10000 }))
cek('lipatan cuti terpakai 2027 persis per karyawan',
  d.tk_retensi_saldo.cutiTerpakai['e1:2027'] === 3 && d.tk_retensi_saldo.cutiTerpakai['e2:2027'] === 2)
cek('penanda hanya id koleksi, tanpa kode/nominal/nama',
  d.tk_retensi_penanda.length > 0
  && d.tk_retensi_penanda.every(e => Object.keys(e).every(k => ['collection', 'id', 'bulan', 'at', 'alasan'].includes(k))))
cek('idempoten: prune kedua tidak mengubah apa pun',
  !pruneRetensiDb(d, APR).berubah)

// ---- Anti-bangkit klien: id sama tanggal/status diubah ----
const bangkit = JSON.parse(JSON.stringify(d))
bangkit.txs.push({ id: 'tx-jan', date: '2027-04-10', total: 50000, items: [] })
bangkit.invoices.push({ id: 'inv-lunas-jan', date: '2027-04-10', total: 100000, payments: [] })
bangkit.tk_schedules.assignments.push({ id: 'as-jan', employeeId: 'e1', shiftId: 'sh1', weekStart: '2027-04-05' })
bangkit.tk_recruitment.applicants.push({ id: 'apl-ditolak', jobId: 'job-buka', name: 'X', stage: 'wawancara', createdAt: '2027-04-03' })
bangkit.tk_recruitment.jobs.push({ id: 'job-tutup', title: 'Kasir', status: 'buka', createdAt: '2027-04-02' })
bangkit.tk_leave_balances.balances.push({ id: 'bal-2026', employeeId: 'e1', year: 2027, totalDays: 99 })
bangkit.tk_leave_balances.balances.push({ employeeId: 'e2', year: 2026, totalDays: 99 })
bangkit.tk_maintenance[0].history.push({ id: 'hist-jan', date: '2027-04-10', note: 'Bangkit' })
bangkit.tk_maintenance[0].history.push({ date: '2027-01-20', note: 'Bangkit tanpa id' })
bangkit.tk_journal.push({ id: 'j-jan', date: '2027-04-15', memo: 'Bangkit', lines: [{ account: '1100', debit: 50000, credit: 0 }] })
const hasilBangkit = pruneRetensiDb(bangkit, APR).db
cek('penanda menolak tx/invoice id sama tanggal diubah',
  !ada(hasilBangkit.txs, 'tx-jan') && !ada(hasilBangkit.invoices, 'inv-lunas-jan'))
cek('penanda bersarang menolak assignments/applicants/jobs id sama tanggal diubah',
  !ada(hasilBangkit.tk_schedules.assignments, 'as-jan')
  && !ada(hasilBangkit.tk_recruitment.applicants, 'apl-ditolak')
  && !ada(hasilBangkit.tk_recruitment.jobs, 'job-tutup'))
cek('penanda bersarang menolak balances (ber-id tahun diubah + gabungan) bangkit',
  !ada(hasilBangkit.tk_leave_balances.balances, 'bal-2026')
  && !hasilBangkit.tk_leave_balances.balances.some(b => b.year === 2026))
cek('penanda bersarang menolak history perawatan bangkit (ber-id + gabungan)',
  hasilBangkit.tk_maintenance[0].history.length === 1
  && hasilBangkit.tk_maintenance[0].history[0].id === 'hist-mar')
cek('jurnal bangkit ditolak, saldo tidak dobel',
  !ada(hasilBangkit.tk_journal, 'j-jan') && sama(saldoAkun(hasilBangkit), saldoAkun(d)))
cek('lipatan tidak dobel oleh baris bangkit',
  sama(hasilBangkit.tk_retensi_saldo.produkBiaya.p1, { qty: 10, totalBiaya: 10000 }))

// ---- Download scope per peran ----
const unduh = (key, opts = {}) => barisDownloadRetensi(d, key, { sekarang: APR, ...opts })
cek('admin bisa semua kategori katalog',
  KATALOG_DOWNLOAD_RETENSI.every(k => unduh(k.key, { peran: 'admin' }) !== null))
cek('manajer ditolak scope admin (kupon/gift/jurnal/karyawan), boleh txs',
  unduh('tk_coupons', { peran: 'manajer' }) === null
  && unduh('tk_gift_cards', { peran: 'manajer' }) === null
  && unduh('tk_journal', { peran: 'manajer' }) === null
  && unduh('employees', { peran: 'manajer' }) === null
  && unduh('txs', { peran: 'manajer' }) !== null)
cek('karyawan ditolak txs/kupon/jurnal',
  unduh('txs', { peran: 'karyawan', employeeId: 'e1' }) === null
  && unduh('tk_coupons', { peran: 'karyawan', employeeId: 'e1' }) === null
  && unduh('tk_journal', { peran: 'karyawan', employeeId: 'e1' }) === null)
cek('karyawan tanpa employeeId ditolak', unduh('tk_leaves', { peran: 'karyawan' }) === null)
cek('karyawan klaim hanya miliknya, Doni tidak bocor',
  unduh('tk_expense_claims', { peran: 'karyawan', employeeId: 'e1' }).baris.length === 1
  && unduh('tk_expense_claims', { peran: 'karyawan', employeeId: 'e2' }).baris.length === 0)
cek('opname karyawan hanya cabang sendiri',
  sama(unduh('opname', { peran: 'karyawan', employeeId: 'e1', branchId: 'b1' }).baris.map(r => r.id), ['op-b1']))
cek('rentang Feb-Feb: tx Feb masuk, tx tertutup Jan/depan tidak; terbuka+tanpa tanggal tetap',
  sama(unduh('txs', { peran: 'admin', bulanDari: '2027-02', bulanSampai: '2027-02' }).baris.map(r => r.id).sort(),
    ['tx-feb', 'tx-piutang', 'tx-rusak']))
cek('bulan terhapus tidak ditawarkan (rentang Jan saja kosong untuk tx tertutup)',
  !unduh('txs', { peran: 'admin', bulanDari: '2027-01', bulanSampai: '2027-01' }).baris.some(r => r.id === 'tx-jan'))
cek('dokumen terbuka tua tetap bisa diunduh admin',
  unduh('invoices', { peran: 'admin' }).baris.some(r => r.id === 'inv-terbuka-jan'))
const detailTx = barisDownloadRetensi(
  { ...d, txs: [{ id: 'tx-x', date: '2027-03-01', total: 5, items: [{ productId: 'p1', name: 'Mainan', qty: 2, price: 5, cost: 1, rahasia: 'x' }] }] },
  'txs', { sekarang: APR, peran: 'admin', detail: true })
cek('detail item terhubung id induk', detailTx.baris.length === 1 && detailTx.baris[0].id === 'tx-x' && detailTx.baris[0].qty === 2)

// ---- Proyeksi daftar putih sejak awal (objek baris bersih) ----
const barisKaryawan = unduh('employees', { peran: 'admin' })
cek('baris employees hanya kolom daftar putih (tanpa PIN hash/biometrik)',
  barisKaryawan.baris.every(r => Object.keys(r).every(k => barisKaryawan.kolom.some(([kk]) => kk === k)))
  && !JSON.stringify(barisKaryawan.baris).includes('RAHASIA'))
const barisKlaim = unduh('tk_expense_claims', { peran: 'admin' })
cek('baris klaim tanpa lampiran, hanya jumlahnya',
  !JSON.stringify(barisKlaim.baris).includes('foto-rahasia')
  && barisKlaim.baris[0].jumlahLampiran === 1
  && !('attachments' in barisKlaim.baris[0]))
cek('baris detail tanpa field sisipan item', !('rahasia' in detailTx.baris[0]))
cek('baris pelanggan tanpa PIN portal',
  !JSON.stringify(unduh('customers', { peran: 'admin' }).baris).includes('RAHASIA3'))

// ---- CSV Excel Indonesia ----
const csv = csvRetensi([{ id: '=SUM(A1)', total: 1500.5 }], [['id', 'ID'], ['total', 'Total']])
cek('CSV BOM + titik-koma + desimal koma + anti formula-injection',
  csv.startsWith('\uFEFF') && csv.includes(';') && csv.includes('1500,5') && csv.includes("'=SUM(A1)"))
cek('nama file arsip rentang + detail',
  namaFileRetensi('txs', '2027-02', '2027-04', true) === 'arsip-txs-2027-02-sd-2027-04-detail.csv')
const info = infoRetensiDb(d, APR)
cek('infoRetensiDb: invoice terbuka tua terhitung, master tersimpan',
  info.find(i => i.key === 'invoices').terbukaTua === 1
  && info.find(i => i.key === 'products').tersimpan === 1)

// ---- Server cloud + MySQL anti-bangkit (cerminan prune) ----
for (const [nama, prune] of [['cloud', pruneCloud], ['MySQL', pruneMysql]]) {
  const hasil = prune(dbAwal(), APR).db
  cek(`server ${nama}: tertutup kedaluwarsa hilang, terbuka + master selamat`,
    !ada(hasil.txs, 'tx-jan') && ada(hasil.txs, 'tx-piutang')
    && ada(hasil.invoices, 'inv-terbuka-jan') && ada(hasil.products, 'p1'))
  cek(`server ${nama}: saldo jurnal lipatan persis`, sama(saldoAkun(hasil), saldoAkun(awal)))
  const suntik = JSON.parse(JSON.stringify(hasil))
  suntik.txs.push({ id: 'tx-jan', date: '2027-04-10', total: 50000, items: [] })
  suntik.tk_schedules.assignments.push({ id: 'as-jan', employeeId: 'e1', shiftId: 'sh1', weekStart: '2027-04-05' })
  suntik.tk_recruitment.applicants.push({ id: 'apl-ditolak', jobId: 'job-buka', stage: 'wawancara', createdAt: '2027-04-03' })
  suntik.tk_recruitment.jobs.push({ id: 'job-tutup', status: 'buka', createdAt: '2027-04-02' })
  suntik.tk_leave_balances.balances.push({ id: 'bal-2026', employeeId: 'e1', year: 2027 })
  suntik.tk_maintenance[0].history.push({ id: 'hist-jan', date: '2027-04-10', note: 'Bangkit' })
  const bersih = prune(suntik, APR).db
  cek(`server ${nama}: penanda menolak bangkit datar + bersarang tanggal diubah`,
    !ada(bersih.txs, 'tx-jan')
    && !ada(bersih.tk_schedules.assignments, 'as-jan')
    && !ada(bersih.tk_recruitment.applicants, 'apl-ditolak')
    && !ada(bersih.tk_recruitment.jobs, 'job-tutup')
    && !ada(bersih.tk_leave_balances.balances, 'bal-2026')
    && bersih.tk_maintenance[0].history.length === 1)
}

console.log(`\n${lulus} lulus, ${gagal} gagal`)
process.exit(gagal ? 1 : 0)
