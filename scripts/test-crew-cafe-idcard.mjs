// Tes Crew/Gudang/Admin Gudang + cafe tanpa stok + ID Card + Profil
// Saya + guard server (2027-01-02). Jalankan:
//   node scripts/test-crew-cafe-idcard.mjs
// Tanpa jaringan: fungsi murni lib + guard api/_cloud-core.js dan
// cerminan server/index.js.
import { normalizeRole, canAccess, roleCanAccessPath } from '../src/lib/permissions.js'
import { tanpaStok, modalPerPorsi } from '../src/lib/variants.js'
import { summarizeRange, salesByProduct, txOmzet, txHpp } from '../src/lib/report.js'
import { buildSaleJournal, buildReturnJournal } from '../src/lib/pos.js'
import { buatIdCardCode, idCardCodeSah, idCardData, semuaIdCardStaf, barcodeBars } from '../src/lib/idCard.js'
import {
  normalizeRoleServer, peranPegawaiServer, dbUntukPegawai, subsetPublik,
  rekonstruksiPushTerbatasServer, dorongPegawaiUmumSahServer, barisProfilSendiriServer,
  rekonstruksiPushUmumServer, gabungKlaimServer,
} from '../api/_cloud-core.js'
import {
  dbUntukPegawai as dbUntukPegawaiMysql,
  rekonstruksiPushTerbatasServer as rekonstruksiMysql,
  subsetPublik as subsetPublikMysql,
  rekonstruksiPushUmumServer as rekonstruksiUmumMysql,
} from '../server/index.js'

let lulus = 0, gagal = 0
const cek = (nama, kondisi) => {
  if (kondisi) { lulus++; console.log('  ok  ', nama) }
  else { gagal++; console.log('  GAGAL', nama) }
}
const klon = v => JSON.parse(JSON.stringify(v))

// ---- Role + matriks ----
cek('normalize Crew', normalizeRole('Crew') === 'crew')
cek('normalize Admin Gudang', normalizeRole('Admin Gudang') === 'admin-gudang')
cek('Gudang lama tetap Gudang biasa (tidak naik Admin Gudang)', normalizeRole('Gudang') === 'gudang')
cek('jabatan bebas mengandung admin tidak jadi admin', normalizeRole('Admin Toko') !== 'admin')
cek('Crew opname ya, inventory/POS tidak',
  canAccess('crew', 'opname', 'lihat') && !canAccess('crew', 'inventori', 'lihat') && !canAccess('crew', 'pos', 'lihat'))
cek('Gudang opname ya, inventory/POS tidak',
  canAccess('gudang', 'opname', 'lihat') && !canAccess('gudang', 'inventori', 'lihat') && !canAccess('gudang', 'pos', 'lihat'))
cek('Admin Gudang inventory+opname, tanpa POS',
  canAccess('admin-gudang', 'inventori', 'lihat') && canAccess('admin-gudang', 'opname', 'lihat') && !canAccess('admin-gudang', 'pos', 'lihat'))
cek('Manajer kehilangan Inventory+Opname',
  !canAccess('manajer', 'inventori', 'lihat') && !canAccess('manajer', 'opname', 'lihat'))
cek('Crew tidak bisa route /admin, inventori karyawan, POS karyawan',
  !roleCanAccessPath('crew', '/admin/inventori') && !roleCanAccessPath('crew', '/karyawan/inventori') && !roleCanAccessPath('crew', '/karyawan/pos'))
cek('Admin Gudang bisa /karyawan/inventori, tidak /admin',
  roleCanAccessPath('admin-gudang', '/karyawan/inventori') && !roleCanAccessPath('admin-gudang', '/admin/inventori'))
cek('server normalize sama', normalizeRoleServer('Admin Gudang') === 'admin-gudang' && normalizeRoleServer('Gudang') === 'gudang')

// ---- Cafe tanpa stok + laporan ----
const kopi = { id: 'p-kopi', name: 'Kopi Susu', price: 20000, trackStock: false, stockMode: 'tanpa-stok', modalPerPorsi: 8000, buyPrice: 8000, stock: 0 }
cek('tanpaStok + modal per porsi', tanpaStok(kopi) && modalPerPorsi(kopi) === 8000)
cek('data lama tanpa penanda = berstok', !tanpaStok({ id: 'x', stock: 0 }))
const txCafe = {
  id: 't1', date: '2027-01-02T10:00:00', sub: 40000, couponDiscount: 4000, loyaltyDiscount: 1000,
  tax: 3850, total: 38850, giftCardUsed: 10000,
  items: [{ productId: 'p-kopi', name: 'Kopi Susu', qty: 2, price: 20000, cost: 8000, trackStock: false, modalPerPorsi: 8000 }],
  hpp: 16000, hppTanpaStok: 16000,
}
cek('omset cafe = harga - kupon - loyalitas (PPN/gift bukan omset)', txOmzet(txCafe) === 35000)
cek('HPP cafe = snapshot modal', txHpp(txCafe) === 16000)
const txBatal = { ...txCafe, id: 't2', status: 'dibatalkan' }
const retur = [{
  id: 'r1', txId: 't1', date: '2027-01-02T11:00:00', total: 20000, hpp: 8000, hppGood: 8000, hppDamaged: 0,
  items: [{ productId: 'p-kopi', name: 'Kopi Susu', qty: 1, price: 20000, cost: 8000, trackStock: false, condition: 'good' }],
}]
const ringkas = summarizeRange([txCafe, txBatal], [{ at: '2027-01-02T12:00:00', amount: 3000 }], '2027-01-02', '2027-01-02', retur)
cek('laporan net retur+batal: omset 15000 HPP 8000 laba 7000',
  ringkas.omzet === 15000 && ringkas.hpp === 8000 && ringkas.labaKotor === 7000 && ringkas.labaBersih === 4000)
cek('laba kotor tepat omset-HPP', ringkas.labaKotor === ringkas.omzet - ringkas.hpp)
const perProduk = salesByProduct([txCafe], '2027-01-02', '2027-01-02', retur)
cek('rincian produk net retur + kupon teralokasi = omset ringkasan', perProduk[0].qty === 1 && perProduk[0].omzet === 15000 && perProduk[0].hpp === 8000 && perProduk[0].laba === 7000)
const jurnal = buildSaleJournal({ tx: txCafe, pays: [{ method: 'cash', paid: 28850 }, { method: 'giftcard', paid: 10000 }], hpp: 16000, hppTanpaStok: 16000 })
cek('jurnal cafe kredit Bahan Baku 1310, bukan Persediaan 1300',
  jurnal.lines.some(l => l.account === '1310' && l.credit === 16000) && !jurnal.lines.some(l => l.account === '1300'))
const jurnalRetur = buildReturnJournal({ ret: { id: 'r1', txId: 't1', total: 20000, method: 'cash', items: retur[0].items }, hpp: 8000, hppGood: 8000, hppDamaged: 0 })
cek('jurnal retur cafe debit Bahan Baku 1310',
  jurnalRetur.lines.some(l => l.account === '1310' && l.debit === 8000) && !jurnalRetur.lines.some(l => l.account === '1300'))

// ---- ID Card ----
const kode = buatIdCardCode()
cek('kode ID acak format sah + unik', idCardCodeSah(kode) && buatIdCardCode() !== kode)
cek('barcode Code39 menghasilkan batang', barcodeBars(kode).bars.length > 20)
const dbKartu = {
  settings: { shopName: 'Toko Contoh', logo: '', adminIdCardCode: buatIdCardCode(), adminUsername: 'rahasia-admin' },
  branches: [{ id: 'b1', name: 'Pusat' }],
  employees: [
    { id: 'e1', name: 'Crew Contoh', role: 'Crew', branchId: 'b1', username: 'crew1', pin: 'hash', baseSalary: 3000000, phone: '0812', idCardCode: buatIdCardCode(), active: true },
    { id: 'e2', name: 'Gudang Contoh', role: 'Gudang', branchId: 'b1', idCardCode: buatIdCardCode(), active: true },
    { id: 'e3', name: 'Nonaktif', role: 'Kasir', branchId: 'b1', idCardCode: buatIdCardCode(), active: false },
  ],
  customers: [{ id: 'c1', name: 'Pelanggan' }],
}
const semua = semuaIdCardStaf(dbKartu, 'Admin Contoh')
cek('ID Card admin + staf aktif saja (pelanggan/nonaktif tidak ikut)', semua.length === 3)
const kartuCrew = idCardData(dbKartu, dbKartu.employees[0])
cek('kartu tanpa username/PIN/gaji/HP', !JSON.stringify(kartuCrew).includes('crew1')
  && !JSON.stringify(kartuCrew).includes('3000000') && !JSON.stringify(kartuCrew).includes('0812'))
cek('kartu admin tanpa username admin', !JSON.stringify(semua[0]).includes('rahasia-admin'))

// ---- Server: redaksi + rekonstruksi push ----
const dbServer = () => ({
  settings: { shopName: 'Toko Uji', logo: '', pinSalt: 's', adminUsername: 'adminrahasia', adminPinHash: 'h', adminIdCardCode: 'TK-AAAA-BBBB-CCCC', roles: ['Kasir', 'Crew', 'Gudang', 'Admin Gudang'] },
  branches: [{ id: 'b1', name: 'Pusat', lat: 0, lng: 0, radius: 100 }, { id: 'b2', name: 'Cabang Dua', lat: 1, lng: 1, radius: 100 }],
  employees: [
    { id: 'e-crew', name: 'Crew Uji', role: 'Crew', branchId: 'b1', username: 'crew', pin: 'hashcrew', baseSalary: 2000000, phone: '0811', idCardCode: 'TK-CREW-1111-2222', active: true },
    { id: 'e-gudang', name: 'Gudang Uji', role: 'Gudang', branchId: 'b1', username: 'gudang', pin: 'hashgudang', active: true },
    { id: 'e-ag', name: 'Admin Gudang Uji', role: 'Admin Gudang', branchId: 'b1', username: 'ag', pin: 'hashag', active: true },
    { id: 'e-kasir', name: 'Kasir Uji', role: 'Kasir', branchId: 'b1', username: 'kasir', pin: 'hashkasir', baseSalary: 2500000, phone: '0822', address: 'Jl. Uji', active: true },
  ],
  products: [
    { id: 'p1', name: 'Barang', price: 10000, buyPrice: 6000, stock: 15, branchStock: { b1: 10, b2: 5 }, racks: [{ name: 'Rak Utama', qty: 15 }] },
    { id: 'p-kopi', name: 'Kopi', price: 20000, trackStock: false, stockMode: 'tanpa-stok', modalPerPorsi: 8000, buyPrice: 8000, stock: 0, branchStock: {} },
  ],
  customers: [{ id: 'c1', name: 'Pelanggan', phone: '0833', portalPinHash: 'hashportal' }],
  txs: [{ id: 't1', total: 99999, items: [] }],
  expenses: [{ id: 'x1', amount: 5000 }],
  tk_coupons: [{ id: 'cp1', code: 'RAHASIA', type: 'fixed', value: 1000, active: true }],
  tk_journal: [{ id: 'j1', lines: [] }],
  opname: [{ id: 'op-lama', productId: 'p1', branchId: 'b1', physicalStock: 10 }],
  attendance: [], deletedEmployees: [],
})
const db = dbServer()
cek('peran server dari db tersimpan', peranPegawaiServer(db, 'e-crew') === 'crew' && peranPegawaiServer(db, 'e-ag') === 'admin-gudang')
const untukCrew = dbUntukPegawai(db, 'e-crew')
cek('Crew tidak menerima tx/pelanggan/keuangan/kupon/karyawan lain/modal',
  !untukCrew.txs && !untukCrew.customers && !untukCrew.expenses && !untukCrew.tk_coupons
  && untukCrew.employees.length === 1 && untukCrew.products.every(p => p.buyPrice === undefined && p.modalPerPorsi === undefined))
cek('Crew hanya cabang sendiri + stok cabang sendiri',
  untukCrew.branches.length === 1 && untukCrew.products[0].stock === 10 && !('b2' in (untukCrew.products[0].branchStock || {})))
cek('Crew tidak menerima username/kode ID admin',
  !JSON.stringify(untukCrew).includes('adminrahasia') && !JSON.stringify(untukCrew).includes('TK-AAAA'))
const untukAg = dbUntukPegawai(db, 'e-ag')
cek('Admin Gudang menerima modal inventory cabang sendiri',
  untukAg.products[0].buyPrice === 6000 && untukAg.products[0].stock === 10 && !untukAg.txs)
const untukKasir = dbUntukPegawai(db, 'e-kasir')
cek('Kasir tidak menerima gaji/HP/alamat/username rekan',
  untukKasir.employees.filter(e => e.id !== 'e-kasir').every(e => e.baseSalary === undefined && e.phone === undefined && e.username === undefined))
cek('subset publik tanpa modalPerPorsi',
  subsetPublik(db).products.every(p => p.modalPerPorsi === undefined && p.buyPrice === undefined)
  && subsetPublikMysql(db).products.every(p => p.modalPerPorsi === undefined))
cek('redaksi MySQL sama untuk Crew', dbUntukPegawaiMysql(db, 'e-crew').employees.length === 1)

// Push tamper Crew: ubah harga, stok cabang lain, transaksi, role, username, gaji.
const pushCrew = klon(untukCrew)
pushCrew.products[0].price = 1
pushCrew.products[0].branchStock = { b1: 7, b2: 999 }
pushCrew.products[0].stock = 1006
pushCrew.txs = [{ id: 't-palsu', total: 1 }]
pushCrew.settings.shopName = 'Diganti Crew'
pushCrew.employees[0] = { ...pushCrew.employees[0], role: 'Admin Gudang', username: 'hacked', branchId: 'b2', baseSalary: 99999999, active: false, name: 'Crew Baru', phone: '0812-3456-7890', photo: 'data:image/svg+xml;base64,PHNjcmlwdD4=' }
pushCrew.opname = [...(pushCrew.opname || []),
  { id: 'op-baru', productId: 'p1', branchId: 'b1', physicalStock: 7, employeeId: 'e-kasir' },
  { id: 'op-cabang-lain', productId: 'p1', branchId: 'b2', physicalStock: 0 }]
const hasilCrew = rekonstruksiPushTerbatasServer(pushCrew, db, 'e-crew')
cek('push Crew: harga/settings/transaksi tamper tidak berpengaruh',
  hasilCrew.products[0].price === 10000 && hasilCrew.settings.shopName === 'Toko Uji' && hasilCrew.txs.length === 1)
cek('push Crew: opname cabang sendiri berlaku, cabang lain utuh',
  hasilCrew.products[0].branchStock.b1 === 7 && hasilCrew.products[0].branchStock.b2 === 5
  && hasilCrew.opname.some(r => r.id === 'op-baru' && r.employeeId === 'e-crew')
  && !hasilCrew.opname.some(r => r.id === 'op-cabang-lain'))
cek('push Crew: role/username/cabang/gaji/status terkunci, profil aman berlaku, foto SVG ditolak',
  hasilCrew.employees[0].role === 'Crew' && hasilCrew.employees[0].username === 'crew'
  && hasilCrew.employees[0].branchId === 'b1' && hasilCrew.employees[0].baseSalary === 2000000
  && hasilCrew.employees[0].active === true && hasilCrew.employees[0].name === 'Crew Baru'
  && hasilCrew.employees[0].phone === '0812-3456-7890' && !String(hasilCrew.employees[0].photo || '').includes('svg'))
cek('rekonstruksi MySQL sama', rekonstruksiMysql(klon(pushCrew), dbServer(), 'e-crew').products[0].branchStock.b2 === 5)

// Push Admin Gudang: edit produk cabang sendiri, cabang lain + hapus global ditahan.
const pushAg = klon(untukAg)
pushAg.products[0].price = 12000
pushAg.products[0].branchStock = { b1: 20, b2: 0 }
pushAg.products = pushAg.products.filter(p => p.id !== 'p-kopi')
pushAg.txs = []
const hasilAg = rekonstruksiPushTerbatasServer(pushAg, db, 'e-ag')
cek('push Admin Gudang: stok cabang sendiri berlaku, harga terkunci Admin utama, cabang lain utuh, produk tidak terhapus global',
  hasilAg.products[0].price === 10000 && hasilAg.products[0].branchStock.b1 === 20
  && hasilAg.products[0].branchStock.b2 === 5 && hasilAg.products.some(p => p.id === 'p-kopi')
  && hasilAg.txs.length === 1)

// Profil kasir umum: username/role/gaji tamper disanitasi server.
const barisKasir = barisProfilSendiriServer(db.employees[3],
  { ...db.employees[3], username: 'hacked', role: 'Crew', baseSalary: 1, name: 'Kasir Baru', phone: 'bukan-nomor' }, db)
cek('profil kasir: username/role/gaji terkunci, nama berlaku, HP invalid ditolak',
  barisKasir.username === 'kasir' && barisKasir.role === 'Kasir' && barisKasir.baseSalary === 2500000
  && barisKasir.name === 'Kasir Baru' && barisKasir.phone === '0822')
const pushKasir = klon(db)
pushKasir.employees = pushKasir.employees.map(e => e.id === 'e-kasir' ? barisKasir : e)
cek('push umum sah sesudah sanitasi profil', dorongPegawaiUmumSahServer(pushKasir, db, 'e-kasir'))
const pushKasirJahat = klon(db)
pushKasirJahat.employees[0] = { ...pushKasirJahat.employees[0], baseSalary: 1 }
cek('push umum mengubah karyawan lain ditolak', !dorongPegawaiUmumSahServer(pushKasirJahat, db, 'e-kasir'))

// F1: payload Manajer/Kasir/karyawan biasa tidak bisa mengubah
// products/branches/deletedProducts/txs lama/jurnal lama bebas.
const dbF1 = dbServer()
dbF1.employees.push(
  { id: 'e-manajer', name: 'Manajer Uji', role: 'Manajer', branchId: 'b1', username: 'manajer', pin: 'hashm', active: true },
  { id: 'e-biasa', name: 'Biasa Uji', role: 'Staff', branchId: 'b1', username: 'biasa', pin: 'hashb', active: true })
dbF1.tk_expense_claims = [
  { id: 'kl-1', employeeId: 'e-kasir', amount: 100000, note: 'Transport', status: 'Disetujui', decidedBy: 'Admin' },
  { id: 'kl-2', employeeId: 'e-crew', amount: 50000, note: 'Parkir', status: 'Diajukan' },
]
for (const [id, label] of [['e-manajer', 'Manajer'], ['e-kasir', 'Kasir'], ['e-biasa', 'Karyawan biasa']]) {
  const jahat = klon(dbF1)
  jahat.products[0].price = 1; jahat.products[0].buyPrice = 1
  jahat.products[0].branchStock = { b1: 999, b2: 999 }; jahat.products[0].stock = 1998
  jahat.products = jahat.products.filter(x => x.id !== 'p-kopi')
  jahat.branches = [{ id: 'b1', name: 'Diganti' }]
  jahat.deletedProducts = [{ id: 'p1' }]
  jahat.txs = [{ id: 't1', total: 1, items: [] }]
  jahat.tk_journal = []
  jahat.settings = { ...jahat.settings, shopName: 'Diganti' }
  const hasil = rekonstruksiPushUmumServer(jahat, dbF1, id)
  cek(`F1 payload ${label}: products/branches/deletedProducts/txs/jurnal/settings tidak berubah`,
    hasil.products.length === 2 && hasil.products[0].price === 10000 && hasil.products[0].buyPrice === 6000
    && hasil.products[0].branchStock.b1 === 10 && hasil.branches.length === 2
    && !hasil.deletedProducts && hasil.txs[0].total === 99999
    && hasil.tk_journal.length === 1 && hasil.settings.shopName === 'Toko Uji')
  const hasilMysql = rekonstruksiUmumMysql(klon(jahat), dbF1, id)
  cek(`F1 cermin MySQL ${label} sama`, hasilMysql.products[0].price === 10000 && hasilMysql.txs[0].total === 99999)
}
// Kasir sah: transaksi baru mengurangi stok tervalidasi, bukan nilai bebas.
const pushJual = klon(dbF1)
pushJual.txs = [...dbF1.txs, { id: 't2', branchId: 'b1', total: 20000, items: [{ productId: 'p1', qty: 2, price: 10000 }] }]
pushJual.products[0].branchStock = { b1: 0, b2: 0 }
const hasilJual = rekonstruksiPushUmumServer(pushJual, dbF1, 'e-kasir')
cek('F1 kasir jual sah: stok berkurang sesuai tx baru (10->8), cabang lain utuh',
  hasilJual.products[0].branchStock.b1 === 8 && hasilJual.products[0].branchStock.b2 === 5
  && hasilJual.txs.length === 2)
// F2: klaim Disetujui nominal terkunci; manajer memutuskan tanpa ubah nominal.
const pushKlaim = klon(dbF1)
pushKlaim.tk_expense_claims = [
  { id: 'kl-1', employeeId: 'e-kasir', amount: 900000, note: 'Diubah', status: 'Disetujui' },
  { id: 'kl-3', employeeId: 'e-kasir', amount: 20000, note: 'Baru', status: 'Disetujui' },
]
const hasilKlaim = rekonstruksiPushUmumServer(pushKlaim, dbF1, 'e-kasir')
cek('F2 klaim Disetujui nominal utuh + klaim baru dipaksa Diajukan',
  hasilKlaim.tk_expense_claims.find(k => k.id === 'kl-1').amount === 100000
  && hasilKlaim.tk_expense_claims.find(k => k.id === 'kl-3').status === 'Diajukan'
  && hasilKlaim.tk_expense_claims.some(k => k.id === 'kl-2'))
const putusManajer = gabungKlaimServer(dbF1,
  { tk_expense_claims: [{ id: 'kl-2', employeeId: 'e-crew', amount: 999999, status: 'Disetujui', decidedBy: 'Manajer' }] },
  'e-manajer', true)
cek('F2 manajer memutuskan klaim: status berubah, nominal terkunci',
  putusManajer.find(k => k.id === 'kl-2').status === 'Disetujui'
  && putusManajer.find(k => k.id === 'kl-2').amount === 50000)
// F5: label peran ternormalisasi + cabang fail-closed di kartu.
const kartuPalsu = idCardData(dbF1, { name: 'Palsu', role: 'Admin', branchId: 'tidak-ada', idCardCode: 'TK-XXXX-YYYY-ZZZZ' })
cek('F5 kartu jabatan bebas Admin tercetak Karyawan + cabang Belum ditetapkan',
  kartuPalsu.peran === 'Karyawan' && kartuPalsu.cabang === 'Belum ditetapkan')

console.log(`\n${lulus} lulus, ${gagal} gagal`)
process.exit(gagal ? 1 : 0)
