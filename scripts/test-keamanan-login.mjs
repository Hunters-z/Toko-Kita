// Tes regresi keamanan login server (TKS-C1-F1/F2/F3, 2026-12-24).
// Jalankan: node scripts/test-keamanan-login.mjs
// Tanpa jaringan keluar: api/_cloud-core.js dengan penyedia mock
// in-memory + server/index.js HTTP asli di 127.0.0.1 dengan stub pool
// MySQL. Membuktikan: karyawan tidak menerima hash PIN orang lain,
// token mati saat karyawan dihapus/PIN diganti + batas absolut sesi,
// rotasi x-forwarded-for tidak melewati kunci login, dan login
// admin/karyawan/pelanggan normal tetap jalan.
process.env.SESSION_SECRET = 'rahasia-tes-lokal-bukan-produksi'
import { createHmac } from 'node:crypto'
import { buatHandlerCloud, hashPin } from '../api/_cloud-core.js'

let lulus = 0, gagal = 0
const cek = (nama, kondisi) => {
  if (kondisi) { lulus++; console.log('  ok  ', nama) }
  else { gagal++; console.log('  GAGAL', nama) }
}
const SALT = 'salt-uji'
const dbAwal = () => ({
  settings: {
    shopName: 'Toko Uji', adminUsername: 'admin', pinSalt: SALT,
    adminPinHash: hashPin('135790', SALT), adminMustChangePin: false,
  },
  employees: [
    { id: 'e-rina', name: 'Rina', role: 'Kasir', branchId: 'b-1', username: 'rina', pin: hashPin('246810', SALT), mustChangePin: false },
    { id: 'e-doni', name: 'Doni', role: 'Kasir', branchId: 'b-1', username: 'doni', pin: hashPin('112233', SALT), mustChangePin: false },
    { id: 'e-sari', name: 'Sari', role: 'Kasir', branchId: 'b-1', username: 'sari', pin: hashPin('445566', SALT), mustChangePin: false },
  ],
  customers: [{ id: 'c-1', name: 'Budi', phone: '081234567890', portalPinHash: hashPin('998877', SALT) }],
  products: [{ id: 'p-1', name: 'Mainan', price: 10000, buyPrice: 6000 }],
  branches: [{ id: 'b-1', name: 'Pusat' }], txs: [], tables: [], deletedEmployees: [],
  tk_coupons: [
    { id: 'cpn-1', code: 'HEMAT10', type: 'percent', value: 10, minPurchase: 50000, expiresAt: null, usageLimit: 2, usedCount: 0, active: true },
    { id: 'cpn-2', code: 'MATI', type: 'fixed', value: 5000, minPurchase: 0, expiresAt: null, usageLimit: null, usedCount: 0, active: false },
    { id: 'cpn-3', code: 'HAPUS', type: 'fixed', value: 5000, minPurchase: 0, expiresAt: null, usageLimit: null, usedCount: 0, active: true },
  ],
  tk_deleted_coupons: [{ id: 'cpn-3', code: 'HAPUS' }],
  tk_gift_cards: [{ id: 'gc-1', code: 'GIFT50', balance: 50000, active: true }],
  tk_deleted_gift_cards: [],
  attendance: [
    { id: 'att-rina-lama', employeeId: 'e-rina', date: '2026-12-27', checkIn: '2026-12-27T01:00:00.000Z', checkOut: '2026-12-27T10:00:00.000Z', status: 'hadir', method: 'wajah', photoIn: 'data:image/jpeg;base64,RINALAMA', photoOut: 'data:image/jpeg;base64,RINAPULANG', updatedAt: '2026-12-27T10:00:00.000Z' },
    { id: 'att-doni-lama', employeeId: 'e-doni', date: '2026-12-27', checkIn: '2026-12-27T01:05:00.000Z', checkOut: '2026-12-27T10:05:00.000Z', status: 'hadir', method: 'wajah', photoIn: 'data:image/jpeg;base64,DONILAMA', updatedAt: '2026-12-27T10:05:00.000Z' },
    { id: 'att-rina', employeeId: 'e-rina', date: '2026-12-28', checkIn: '2026-12-28T01:00:00.000Z', checkOut: null, status: 'hadir', method: 'wajah', photoIn: 'data:image/jpeg;base64,RINA', updatedAt: '2026-12-28T01:00:00.000Z' },
    { id: 'att-doni', employeeId: 'e-doni', date: '2026-12-28', checkIn: '2026-12-28T01:05:00.000Z', checkOut: null, status: 'hadir', method: 'sidik-jari', updatedAt: '2026-12-28T01:05:00.000Z' },
  ],
  deletedAttendance: [],
  // Rekap bulanan angka saja + field kotor yang harus dipangkas server
  attendanceRekap: [
    { id: 'e-rina:2026-12', employeeId: 'e-rina', bulan: '2026-12', hadir: 24, telat: 3, izin: 1, lemburJam: 6.5, jumlah: 25, updatedAt: '2026-12-28T10:00:00.000Z', photoIn: 'data:image/jpeg;base64,REKAPFOTO', date: '2026-12-01', note: 'rahasia-harian' },
    { id: 'e-doni:2026-12', employeeId: 'e-doni', bulan: '2026-12', hadir: 20, telat: 1, izin: 0, lemburJam: 2, jumlah: 20, updatedAt: '2026-12-28T10:05:00.000Z' },
    { id: 'jahat', employeeId: 'e-sari', bulan: 'bukan-bulan', hadir: 99 },
  ],
})
const clone = o => JSON.parse(JSON.stringify(o))

// ---------- Jalur cloud (api/_cloud-core.js) ----------
console.log('== cloud-core ==')
let simpanan = dbAwal()
const handler = buatHandlerCloud({
  nama: 'Mock', configured: () => true, mode: () => 'mock',
  pesanBelumKonfigurasi: '-', kunciToken: () => 'rahasia-token-mock',
  tarik: async () => (simpanan ? clone(simpanan) : null),
  simpan: async db => { simpanan = clone(db) },
  ujiBaca: async () => 'ok',
})
async function panggil({ method = 'POST', body, token, headers = {}, url = '/' } = {}) {
  const req = { method, url, body, headers: { ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}) } }
  const res = { statusCode: 0, setHeader() {}, end(t) { this.teks = t } }
  await handler(req, res)
  return { status: res.statusCode, data: JSON.parse(res.teks || '{}') }
}
const login = (username, pin, headers) => panggil({ body: { action: 'login', username, pin }, headers })

// F1: redaksi hash untuk karyawan, admin tetap utuh
const adm = await login('admin', '135790')
cek('login admin 200 + db utuh berisi adminPinHash', adm.status === 200 && adm.data.db.settings.adminPinHash === hashPin('135790', SALT))
const rina = await login('rina', '246810')
const dbRina = rina.data.db
cek('login karyawan 200', rina.status === 200 && rina.data.peran === 'pegawai')
cek('F1 db karyawan tanpa adminPinHash/adminPin', !('adminPinHash' in dbRina.settings) && !('adminPin' in dbRina.settings))
cek('F1 db karyawan tanpa pin karyawan lain', dbRina.employees.find(e => e.id === 'e-doni').pin === undefined)
cek('F1 db karyawan tanpa portalPinHash pelanggan', dbRina.customers[0].portalPinHash === undefined)
cek('db karyawan tetap berisi pin sendiri + pinSalt (verifikasi lokal/ganti PIN)',
  dbRina.employees.find(e => e.id === 'e-rina').pin === hashPin('246810', SALT) && dbRina.settings.pinSalt === SALT)
cek('login PIN salah 401', (await login('rina', '000000')).status === 401)
const getRina = await panggil({ method: 'GET', token: rina.data.token })
cek('F1 GET token karyawan teredaksi', getRina.status === 200 && !('adminPinHash' in getRina.data.db.settings))
const getPublik = await panggil({ method: 'GET' })
cek('GET publik subset tanpa employees/hash', getPublik.status === 200 && !getPublik.data.db.employees
  && !JSON.stringify(getPublik.data.db).includes('sha256:'))

// Push karyawan: operasional jalan, kredensial tersimpan tidak terhapus/ditetapkan
const dorong = clone(dbRina); dorong.products[0].price = 12000
cek('push karyawan (db teredaksi) 200', (await panggil({ body: { action: 'push', db: dorong }, token: rina.data.token })).status === 200)
cek('F1 sesudah push karyawan, hash admin/karyawan lain/portal tetap di server',
  simpanan.settings.adminPinHash === hashPin('135790', SALT)
  && simpanan.employees.find(e => e.id === 'e-doni').pin === hashPin('112233', SALT)
  && simpanan.customers[0].portalPinHash === hashPin('998877', SALT))
const jahat = clone(dbRina)
jahat.settings.adminPinHash = hashPin('999999', SALT)
jahat.employees.find(e => e.id === 'e-doni').pin = hashPin('999999', SALT)
jahat.customers[0].portalPinHash = hashPin('999999', SALT)
await panggil({ body: { action: 'push', db: jahat }, token: rina.data.token })
cek('F1 karyawan tidak bisa menetapkan hash PIN admin/orang lain/portal lewat push',
  simpanan.settings.adminPinHash === hashPin('135790', SALT)
  && simpanan.employees.find(e => e.id === 'e-doni').pin === hashPin('112233', SALT)
  && simpanan.customers[0].portalPinHash === hashPin('998877', SALT))
const ubahSettings = clone(dbRina); ubahSettings.settings.shopName = 'Diganti Karyawan'
cek('push karyawan ubah settings tetap 403',
  (await panggil({ body: { action: 'push', db: ubahSettings }, token: rina.data.token })).status === 403)

// F2: ganti PIN sendiri -> token lama mati, token pengganti dari push jalan
const gantiSendiri = clone(dbRina)
gantiSendiri.employees.find(e => e.id === 'e-rina').pin = hashPin('654321', SALT)
const hasilGanti = await panggil({ body: { action: 'push', db: gantiSendiri }, token: rina.data.token })
cek('ganti PIN sendiri 200 + token pengganti', hasilGanti.status === 200 && Boolean(hasilGanti.data.token))
cek('F2 token lama sesudah ganti PIN: refresh 401',
  (await panggil({ body: { action: 'refresh' }, token: rina.data.token })).status === 401)
const getTokenLama = await panggil({ method: 'GET', token: rina.data.token })
cek('F2 token lama sesudah ganti PIN: GET turun subset publik', !getTokenLama.data.db.employees)
cek('token pengganti jalan (GET teredaksi)',
  (await panggil({ method: 'GET', token: hasilGanti.data.token })).data.db.settings.adminPinHash === undefined)
cek('login PIN baru karyawan 200, PIN lama 401',
  (await login('rina', '654321')).status === 200 && (await login('rina', '246810')).status === 401)
const tokenRina = hasilGanti.data.token

// F2: admin menghapus karyawan -> tokennya mati total
const dbAdmin = clone(simpanan)
dbAdmin.employees = dbAdmin.employees.filter(e => e.id !== 'e-rina')
dbAdmin.deletedEmployees = [{ id: 'e-rina' }]
cek('push admin hapus karyawan 200', (await panggil({ body: { action: 'push', db: dbAdmin }, token: adm.data.token })).status === 200)
cek('F2 token karyawan terhapus: refresh 401', (await panggil({ body: { action: 'refresh' }, token: tokenRina })).status === 401)
cek('F2 token karyawan terhapus: push 401',
  (await panggil({ body: { action: 'push', db: clone(dbRina) }, token: tokenRina })).status === 401)
cek('F2 token karyawan terhapus: GET subset publik', !(await panggil({ method: 'GET', token: tokenRina })).data.db.employees)

// F2: admin mengganti PIN karyawan -> token karyawan mati
const doni = await login('doni', '112233')
const dbAdmin2 = clone(simpanan)
dbAdmin2.employees.find(e => e.id === 'e-doni').pin = hashPin('778899', SALT)
await panggil({ body: { action: 'push', db: dbAdmin2 }, token: adm.data.token })
cek('F2 PIN diganti admin: refresh token karyawan 401',
  (await panggil({ body: { action: 'refresh' }, token: doni.data.token })).status === 401)
cek('login karyawan dengan PIN baru dari admin 200', (await login('doni', '778899')).status === 200)

// F2: admin ganti PIN sendiri -> token admin lama mati, pengganti jalan
const dbAdmin3 = clone(simpanan); dbAdmin3.settings.adminPinHash = hashPin('102938', SALT)
const hasilAdmin = await panggil({ body: { action: 'push', db: dbAdmin3 }, token: adm.data.token })
cek('ganti PIN admin 200 + token pengganti', hasilAdmin.status === 200 && Boolean(hasilAdmin.data.token))
cek('F2 token admin lama: refresh 401', (await panggil({ body: { action: 'refresh' }, token: adm.data.token })).status === 401)
cek('login admin PIN baru 200', (await login('admin', '102938')).status === 200)
const tokenAdmin = hasilAdmin.data.token

// Portal pelanggan: normal jalan, PIN portal diganti admin -> token mati
const portal = await panggil({ body: { action: 'portal-login', phone: '081234567890', pin: '998877' } })
cek('portal-login pelanggan 200', portal.status === 200 && Boolean(portal.data.token))
cek('portal-data token pelanggan 200',
  (await panggil({ body: { action: 'portal-data' }, token: portal.data.token })).status === 200)
const dbAdmin4 = clone(simpanan); dbAdmin4.customers[0].portalPinHash = hashPin('111222', SALT)
await panggil({ body: { action: 'push', db: dbAdmin4 }, token: tokenAdmin })
cek('F2 PIN portal diganti: portal-data 401 + refresh 401',
  (await panggil({ body: { action: 'portal-data' }, token: portal.data.token })).status === 401
  && (await panggil({ body: { action: 'refresh' }, token: portal.data.token })).status === 401)

// F2: token format lama + batas absolut 7 hari
const buatManual = payload => {
  const p = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `${p}.${createHmac('sha256', 'rahasia-token-mock').update(p).digest('base64url')}`
}
const tokenLama = buatManual({ peran: 'admin', id: 'admin', exp: Date.now() + 3600e3 })
cek('F2 token format lama (tanpa iat/cv): refresh 401',
  (await panggil({ body: { action: 'refresh' }, token: tokenLama })).status === 401)
const isiAdmin = JSON.parse(Buffer.from(tokenAdmin.split('.')[0], 'base64url').toString())
const tokenTua = buatManual({ ...isiAdmin, iat: Date.now() - 8 * 24 * 3600e3, exp: Date.now() + 3600e3 })
cek('F2 sesi >7 hari: refresh 401 walau exp belum lewat',
  (await panggil({ body: { action: 'refresh' }, token: tokenTua })).status === 401)
const tokenHampirTua = buatManual({ ...isiAdmin, iat: Date.now() - 6.9 * 24 * 3600e3, exp: Date.now() + 3600e3 })
const refreshTua = await panggil({ body: { action: 'refresh' }, token: tokenHampirTua })
const isiBaru = refreshTua.data.token
  ? JSON.parse(Buffer.from(refreshTua.data.token.split('.')[0], 'base64url').toString()) : {}
cek('refresh sesi 6,9 hari: iat dipertahankan, exp tidak melewati iat+7 hari',
  refreshTua.status === 200 && Math.abs(isiBaru.iat - (Date.now() - 6.9 * 24 * 3600e3)) < 5000
  && isiBaru.exp <= isiBaru.iat + 7 * 24 * 3600e3)

// F3: rotasi header tidak melewati kunci
// (a) x-real-ip tetap (ditulis platform), entri pertama XFF berganti-ganti
for (let i = 0; i < 5; i++)
  await login('sari', '000000', { 'x-real-ip': '203.0.113.7', 'x-forwarded-for': `10.0.0.${i}, 203.0.113.7` })
cek('F3 5 gagal IP sama (XFF pertama berganti) -> PIN benar pun 429',
  (await login('sari', '445566', { 'x-real-ip': '203.0.113.7', 'x-forwarded-for': '10.9.9.9, 203.0.113.7' })).status === 429)
// (b) IP berganti total: kunci global per username menahan sesudah 10 gagal
simpanan.employees.push({ id: 'e-tono', name: 'Tono', username: 'tono', pin: hashPin('135246', SALT), mustChangePin: false })
for (let i = 0; i < 10; i++)
  await login('tono', '000000', { 'x-forwarded-for': `198.51.100.${i}` })
cek('F3 10 gagal IP berganti-ganti -> username terkunci global, PIN benar 429',
  (await login('tono', '135246', { 'x-forwarded-for': '198.51.100.250' })).status === 429)

// Token karyawan tidak men-seed cloud kosong
const sariToken = buatManual({ peran: 'pegawai', id: 'e-sari', exp: Date.now() + 3600e3, iat: Date.now(), cv: 'x' })
const simpananAsli = simpanan; simpanan = null
cek('push token karyawan saat cloud kosong 401',
  (await panggil({ body: { action: 'push', db: dbAwal() }, token: sariToken })).status === 401)
simpanan = simpananAsli

// Kupon/gift card server (2026-12-27): karyawan tidak menerima daftar
// kode, validasi + tebus di server, push karyawan tidak mengubahnya.
console.log('== kupon server (cloud) ==')
const doniKupon = await login('doni', '778899')
cek('db karyawan tanpa tk_coupons/tk_gift_cards/penanda',
  !('tk_coupons' in doniKupon.data.db) && !('tk_gift_cards' in doniKupon.data.db)
  && !('tk_deleted_coupons' in doniKupon.data.db) && !JSON.stringify(doniKupon.data.db).includes('HEMAT10')
  && !JSON.stringify(doniKupon.data.db).includes('GIFT50'))
cek('db admin tetap berisi daftar kupon', Array.isArray((await login('admin', '102938')).data.db.tk_coupons))
const cekOk = await panggil({ body: { action: 'coupon-check', code: 'hemat10', subtotal: 100000 }, token: doniKupon.data.token })
cek('coupon-check karyawan: diskon benar, tanpa daftar kode lain',
  cekOk.status === 200 && cekOk.data.ok && cekOk.data.discount === 10000 && !JSON.stringify(cekOk.data).includes('GIFT50'))
cek('coupon-check di bawah minimal belanja ditolak',
  (await panggil({ body: { action: 'coupon-check', code: 'HEMAT10', subtotal: 10000 }, token: doniKupon.data.token })).data.ok === false)
cek('coupon-check kupon nonaktif + terhapus ditolak',
  (await panggil({ body: { action: 'coupon-check', code: 'MATI', subtotal: 100000 }, token: doniKupon.data.token })).data.ok === false
  && (await panggil({ body: { action: 'coupon-check', code: 'HAPUS', subtotal: 100000 }, token: doniKupon.data.token })).data.ok === false)
cek('gift-check karyawan: saldo kode yang diketik saja',
  (await panggil({ body: { action: 'gift-check', code: 'GIFT50' }, token: doniKupon.data.token })).data.balance === 50000)
cek('coupon-check tanpa token 401 + token pelanggan 403/401',
  (await panggil({ body: { action: 'coupon-check', code: 'HEMAT10', subtotal: 100000 } })).status === 401)
const portalKupon = await panggil({ body: { action: 'portal-login', phone: '081234567890', pin: '111222' } })
cek('coupon-check token pelanggan ditolak',
  [401, 403].includes((await panggil({ body: { action: 'coupon-check', code: 'HEMAT10', subtotal: 100000 }, token: portalKupon.data.token })).status))
const tebus = await panggil({ body: { action: 'coupon-redeem', couponCode: 'HEMAT10', giftCode: 'GIFT50', giftAmount: 30000, subtotal: 100000 }, token: doniKupon.data.token })
cek('coupon-redeem karyawan: usedCount + saldo tercatat di server',
  tebus.data.ok && tebus.data.giftUsed === 30000
  && simpanan.tk_coupons.find(c => c.id === 'cpn-1').usedCount === 1
  && simpanan.tk_gift_cards.find(g => g.id === 'gc-1').balance === 20000)
const jahatKupon = clone(doniKupon.data.db)
jahatKupon.tk_coupons = [{ id: 'cpn-x', code: 'GRATIS', type: 'percent', value: 100, active: true }]
jahatKupon.tk_gift_cards = [{ id: 'gc-x', code: 'KAYA', balance: 999999999, active: true }]
await panggil({ body: { action: 'push', db: jahatKupon }, token: doniKupon.data.token })
cek('push karyawan tidak bisa membuat/mengubah kupon/gift card',
  !simpanan.tk_coupons.some(c => c.code === 'GRATIS') && !simpanan.tk_gift_cards.some(g => g.code === 'KAYA')
  && simpanan.tk_gift_cards.find(g => g.id === 'gc-1').balance === 20000)
let batasKupon = 0
for (let i = 0; i < 35; i++) {
  const r = await panggil({ body: { action: 'coupon-check', code: 'TEBAK' + i, subtotal: 100000 }, token: doniKupon.data.token })
  if (r.status === 429) batasKupon++
}
cek('tebak kode kupon dibatasi 30/menit per akun (429)', batasKupon > 0)


// Absensi ikut cloud + sidik jari sendiri (2026-12-28)
console.log('== absensi cloud + sidik jari ==')
const doniAbsen = await login('doni', '778899')
cek('db karyawan hanya absensi terakhirnya sendiri, tanpa foto/riwayat',
  doniAbsen.data.db.attendance.length === 1
  && doniAbsen.data.db.attendance[0].id === 'att-doni'
  && !JSON.stringify(doniAbsen.data.db).includes('RINA')
  && !JSON.stringify(doniAbsen.data.db).includes('DONILAMA')
  && !('photoIn' in doniAbsen.data.db.attendance[0]))
const getAdmAbsen = await panggil({ method: 'GET', token: tokenAdmin })
cek('perangkat admin lain: hanya absensi terakhir per karyawan, tanpa foto/riwayat lama',
  getAdmAbsen.data.db.attendance.length === 2
  && getAdmAbsen.data.db.attendance.every(a => !('photoIn' in a) && !('photoOut' in a))
  && !JSON.stringify(getAdmAbsen.data.db).includes('RINA')
  && !JSON.stringify(getAdmAbsen.data.db).includes('att-rina-lama')
  && !JSON.stringify(getAdmAbsen.data.db).includes('att-doni-lama'))
const daftarSidik = clone(doniAbsen.data.db)
daftarSidik.employees.find(e => e.id === 'e-doni').sidikJariCreds =
  [{ id: 'cred-doni-1', publicKey: 'kunci-publik-doni', alg: -7, label: 'HP Doni', createdAt: '2026-12-28T02:00:00.000Z' }]
daftarSidik.attendance = daftarSidik.attendance.map(a => ({ ...a, checkOut: '2026-12-28T10:00:00.000Z', updatedAt: '2026-12-28T10:00:00.000Z' }))
// percobaan memalsukan absensi orang lain + menghapus absensinya
daftarSidik.attendance.push({ id: 'att-palsu', employeeId: 'e-rina', date: '2026-12-28', checkIn: '2026-12-28T01:00:00.000Z', status: 'hadir', updatedAt: '2026-12-28T11:00:00.000Z' })
const hasilDaftarSidik = await panggil({ body: { action: 'push', db: daftarSidik }, token: doniAbsen.data.token })
cek('daftar sidik jari sendiri + check-out push karyawan 200 (tidak 403) + token pengganti',
  hasilDaftarSidik.status === 200 && Boolean(hasilDaftarSidik.data.token))
const tokenDoniSidik = hasilDaftarSidik.data.token
cek('sidik jari sendiri tersimpan di server',
  simpanan.employees.find(e => e.id === 'e-doni').sidikJariCreds?.[0]?.id === 'cred-doni-1')
cek('push klien lama: tersimpan hanya terakhir per karyawan tanpa foto',
  simpanan.attendance.length === 2
  && simpanan.attendance.every(a => !('photoIn' in a) && !('photoOut' in a))
  && !JSON.stringify(simpanan.attendance).includes('LAMA'))
cek('check-out karyawan tercatat, absensi terakhir orang lain utuh, palsu ditolak',
  simpanan.attendance.find(a => a.id === 'att-doni').checkOut === '2026-12-28T10:00:00.000Z'
  && simpanan.attendance.some(a => a.id === 'att-rina')
  && !simpanan.attendance.some(a => a.id === 'att-palsu'))
const jahatSidik = clone(doniAbsen.data.db)
jahatSidik.employees.find(e => e.id === 'e-sari').sidikJariCreds =
  [{ id: 'cred-jahat', publicKey: 'x', alg: -7, label: 'jahat', createdAt: '2026-12-28T02:00:00.000Z' }]
await panggil({ body: { action: 'push', db: jahatSidik }, token: tokenDoniSidik })
cek('ubah sidik jari karyawan lain tidak tertanam (server memulihkan nilai tersimpan)',
  !(simpanan.employees.find(e => e.id === 'e-sari').sidikJariCreds || []).some(c => c.id === 'cred-jahat'))
const sidikRaksasa = clone(doniAbsen.data.db)
sidikRaksasa.employees.find(e => e.id === 'e-doni').sidikJariCreds =
  [{ id: 'cred-x', publicKey: 'x'.repeat(5000), alg: -7, label: 'x', createdAt: '2026-12-28T02:00:00.000Z' }]
cek('sidikJariCreds raksasa/bentuk salah 403',
  (await panggil({ body: { action: 'push', db: sidikRaksasa }, token: tokenDoniSidik })).status === 403)
// Admin menolak rekaman (penanda) -> push karyawan basi tidak menghidupkan
const dbAdminAbsen = clone(simpanan)
dbAdminAbsen.attendance = dbAdminAbsen.attendance.filter(a => a.id !== 'att-doni')
dbAdminAbsen.deletedAttendance = [{ id: 'att-doni', employeeId: 'e-doni', at: '2026-12-28T12:00:00.000Z' }]
await panggil({ body: { action: 'push', db: dbAdminAbsen }, token: tokenAdmin })
await panggil({ body: { action: 'push', db: daftarSidik }, token: tokenDoniSidik })
cek('rekaman ditolak admin tidak hidup lagi dari push karyawan basi',
  !simpanan.attendance.some(a => a.id === 'att-doni'))
// Rekap bulanan angka saja (2026-12-28)
cek('db karyawan hanya rekap bulanannya sendiri, angka saja tanpa foto/tanggal harian',
  doniAbsen.data.db.attendanceRekap.length === 1
  && doniAbsen.data.db.attendanceRekap[0].hadir === 20
  && !JSON.stringify(doniAbsen.data.db.attendanceRekap).includes('REKAPFOTO'))
cek('perangkat admin lain: rekap semua karyawan angka saja, baris bulan tidak sah dibuang',
  getAdmAbsen.data.db.attendanceRekap.length === 2
  && getAdmAbsen.data.db.attendanceRekap.find(r => r.employeeId === 'e-rina').hadir === 24
  && !JSON.stringify(getAdmAbsen.data.db.attendanceRekap).includes('REKAPFOTO')
  && !JSON.stringify(getAdmAbsen.data.db.attendanceRekap).includes('rahasia-harian'))
const pushRekap = clone(doniAbsen.data.db)
pushRekap.attendanceRekap = [
  { employeeId: 'e-doni', bulan: '2026-12', hadir: 21, telat: 1, izin: 0, lemburJam: 3, jumlah: 21, updatedAt: '2026-12-29T10:00:00.000Z', photoIn: 'data:x' },
  { employeeId: 'e-rina', bulan: '2026-12', hadir: 0, telat: 0, izin: 0, lemburJam: 0, jumlah: 0, updatedAt: '2026-12-29T10:00:00.000Z' },
]
await panggil({ body: { action: 'push', db: pushRekap }, token: tokenDoniSidik })
cek('push rekap karyawan: miliknya naik, rekap orang lain tidak bisa diubah/diturunkan',
  simpanan.attendanceRekap.find(r => r.employeeId === 'e-doni').hadir === 21
  && simpanan.attendanceRekap.find(r => r.employeeId === 'e-rina').hadir === 24
  && !JSON.stringify(simpanan.attendanceRekap).includes('photoIn'))

// ---------- Jalur server MySQL (server/index.js) ----------
console.log('== server MySQL ==')
const { buatServer } = await import('../server/index.js')
let baris = clone(dbAwal())
const poolStub = {
  async query(sql, params = []) {
    if (sql.startsWith('SELECT data')) return [baris ? [{ data: clone(baris) }] : []]
    if (sql.startsWith('SELECT 1')) return [[{ 1: 1 }]]
    if (sql.startsWith('INSERT IGNORE')) {
      if (baris) return [{ affectedRows: 0 }]
      baris = JSON.parse(params[1]); return [{ affectedRows: 1 }]
    }
    if (sql.startsWith('UPDATE kv_store')) {
      if (baris && Object.keys(baris).length) return [{ affectedRows: 0 }]
      baris = JSON.parse(params[0]); return [{ affectedRows: 1 }]
    }
    if (sql.startsWith('INSERT INTO kv_store')) { baris = JSON.parse(params[1]); return [{ affectedRows: 1 }] }
    throw new Error('query tak dikenal: ' + sql)
  },
  async end() {},
}
const server = buatServer(poolStub)
await new Promise(r => server.listen(0, '127.0.0.1', r))
const basis = `http://127.0.0.1:${server.address().port}`
async function http(path, { method = 'POST', body, token, headers = {} } = {}) {
  const r = await fetch(basis + path, {
    method, headers: { 'Content-Type': 'application/json', ...headers, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  return { status: r.status, data: await r.json().catch(() => ({})) }
}
const loginSrv = (username, pin, headers) => http('/api/login', { body: { username, pin }, headers })

const admSrv = await loginSrv('admin', '135790')
cek('MySQL login admin 200 db utuh', admSrv.status === 200 && admSrv.data.db.settings.adminPinHash)
const rinaSrv = await loginSrv('rina', '246810')
cek('F1 MySQL login karyawan tanpa hash admin/orang lain/portal',
  rinaSrv.status === 200 && !('adminPinHash' in rinaSrv.data.db.settings)
  && rinaSrv.data.db.employees.find(e => e.id === 'e-doni').pin === undefined
  && rinaSrv.data.db.customers[0].portalPinHash === undefined)
const dorongSrv = clone(rinaSrv.data.db); dorongSrv.products[0].price = 13000
cek('MySQL push karyawan teredaksi 200 + hash server utuh',
  (await http('/api/db', { body: { db: dorongSrv }, token: rinaSrv.data.token })).status === 200
  && baris.settings.adminPinHash === hashPin('135790', SALT)
  && baris.customers[0].portalPinHash === hashPin('998877', SALT))
// ganti PIN sendiri -> token pengganti, token lama mati
const gantiSrv = clone(rinaSrv.data.db)
gantiSrv.employees.find(e => e.id === 'e-rina').pin = hashPin('654321', SALT)
const hasilSrv = await http('/api/db', { body: { db: gantiSrv }, token: rinaSrv.data.token })
cek('MySQL ganti PIN sendiri 200 + token pengganti', hasilSrv.status === 200 && Boolean(hasilSrv.data.token))
cek('F2 MySQL token lama refresh 401',
  (await http('/api/refresh', { body: {}, token: rinaSrv.data.token })).status === 401)
cek('MySQL token pengganti refresh 200',
  (await http('/api/refresh', { body: {}, token: hasilSrv.data.token })).status === 200)
// admin hapus karyawan -> token mati
const dbAdmSrv = clone(baris)
dbAdmSrv.employees = dbAdmSrv.employees.filter(e => e.id !== 'e-rina')
dbAdmSrv.deletedEmployees = [{ id: 'e-rina' }]
await http('/api/db', { body: { db: dbAdmSrv }, token: admSrv.data.token })
cek('F2 MySQL token karyawan terhapus: refresh 401 + GET subset',
  (await http('/api/refresh', { body: {}, token: hasilSrv.data.token })).status === 401
  && !(await http('/api/db', { method: 'GET', token: hasilSrv.data.token })).data.db.employees)
// F3: tanpa TRUST_PROXY, x-forwarded-for berganti tidak melewati kunci (IP socket sama)
for (let i = 0; i < 5; i++) await loginSrv('sari', '000000', { 'x-forwarded-for': `203.0.113.${i}` })
cek('F3 MySQL 5 gagal XFF berganti-ganti -> PIN benar 429 (XFF tidak dipercaya)',
  (await loginSrv('sari', '445566', { 'x-forwarded-for': '203.0.113.250' })).status === 429)
cek('MySQL login admin normal tetap 200', (await loginSrv('admin', '135790')).status === 200)

// Kupon server jalur MySQL
const doniSrv = await loginSrv('doni', '112233')
cek('MySQL db karyawan tanpa daftar kupon/gift card',
  doniSrv.status === 200 && !('tk_coupons' in doniSrv.data.db) && !JSON.stringify(doniSrv.data.db).includes('HEMAT10'))
cek('MySQL coupon-check + gift-check karyawan',
  (await http('/api/kupon', { body: { action: 'coupon-check', code: 'HEMAT10', subtotal: 100000 }, token: doniSrv.data.token })).data.discount === 10000
  && (await http('/api/kupon', { body: { action: 'gift-check', code: 'GIFT50' }, token: doniSrv.data.token })).data.balance === 50000)
const tebusSrv = await http('/api/kupon', { body: { action: 'coupon-redeem', couponCode: 'HEMAT10', giftCode: 'GIFT50', giftAmount: 50000, subtotal: 100000 }, token: doniSrv.data.token })
cek('MySQL coupon-redeem tercatat di server',
  tebusSrv.data.ok && baris.tk_coupons.find(c => c.id === 'cpn-1').usedCount === 1
  && baris.tk_gift_cards.find(g => g.id === 'gc-1').balance === 0)
cek('MySQL /api/kupon tanpa token 401',
  (await http('/api/kupon', { body: { action: 'coupon-check', code: 'HEMAT10', subtotal: 100000 } })).status === 401)

// Absensi + sidik jari jalur MySQL
const doniAbsenSrv = await loginSrv('doni', '112233')
cek('MySQL db karyawan hanya absensi terakhirnya sendiri tanpa foto/riwayat',
  doniAbsenSrv.data.db.attendance.length === 1 && doniAbsenSrv.data.db.attendance[0].id === 'att-doni'
  && !JSON.stringify(doniAbsenSrv.data.db).includes('DONILAMA'))
cek('MySQL db karyawan hanya rekap bulanannya sendiri angka saja',
  doniAbsenSrv.data.db.attendanceRekap.length === 1
  && doniAbsenSrv.data.db.attendanceRekap[0].employeeId === 'e-doni'
  && !JSON.stringify(doniAbsenSrv.data.db.attendanceRekap).includes('REKAPFOTO'))
const daftarSidikSrv = clone(doniAbsenSrv.data.db)
daftarSidikSrv.employees.find(e => e.id === 'e-doni').sidikJariCreds =
  [{ id: 'cred-doni-srv', publicKey: 'kunci-publik', alg: -7, label: 'HP', createdAt: '2026-12-28T02:00:00.000Z' }]
daftarSidikSrv.attendanceRekap.push({ employeeId: 'e-rina', bulan: '2026-12', hadir: 0, telat: 0, izin: 0, lemburJam: 0, jumlah: 0 })
daftarSidikSrv.attendance.push({ id: 'att-doni-2', employeeId: 'e-doni', date: '2026-12-29', checkIn: '2026-12-29T01:00:00.000Z', checkOut: null, status: 'hadir', method: 'sidik-jari', updatedAt: '2026-12-29T01:00:00.000Z' })
cek('MySQL daftar sidik jari sendiri + absen push 200, absensi lain utuh',
  (await http('/api/db', { body: { db: daftarSidikSrv }, token: doniAbsenSrv.data.token })).status === 200
  && baris.employees.find(e => e.id === 'e-doni').sidikJariCreds?.[0]?.id === 'cred-doni-srv'
  && baris.attendance.some(a => a.id === 'att-doni-2') && baris.attendance.some(a => a.id === 'att-rina')
  && baris.attendance.length === 2
  && baris.attendance.every(a => !('photoIn' in a) && !('photoOut' in a)))
cek('MySQL push karyawan tidak mengubah rekap orang lain',
  baris.attendanceRekap.find(r => r.employeeId === 'e-rina').hadir === 24
  && !JSON.stringify(baris.attendanceRekap).includes('REKAPFOTO'))

// Login sidik jari + username kosong jalur MySQL
{
  const { generateKeyPairSync, createHash, sign } = await import('node:crypto')
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  baris.settings.adminSidikJariCreds = [{ id: 'cred-admin-srv', publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64url'), alg: -7, label: 'HP uji', createdAt: '2027-01-01T00:00:00.000Z' }]
  cek('MySQL username kosong bukan admin', (await loginSrv('', '135790')).status === 401)
  const t = await http('/api/login', { body: { action: 'sidik-tantangan' } })
  const clientDataJSON = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: t.data.challenge, origin: 'https://toko-kita.example', crossOrigin: false }))
  const authData = Buffer.concat([createHash('sha256').update('toko-kita.example').digest(), Buffer.from([0x05, 0, 0, 0, 1])])
  const dataTanda = Buffer.concat([authData, createHash('sha256').update(clientDataJSON).digest()])
  const hasilSidikSrv = await http('/api/login', { body: {
    action: 'sidik-login', tiket: t.data.tiket, credId: 'cred-admin-srv',
    authenticatorData: authData.toString('base64url'),
    clientDataJSON: clientDataJSON.toString('base64url'),
    signature: sign('sha256', dataTanda, privateKey).toString('base64url'),
  } })
  cek('MySQL login sidik jari admin 200 + token', hasilSidikSrv.status === 200 && hasilSidikSrv.data.peran === 'admin' && Boolean(hasilSidikSrv.data.token))
}
server.close()


// Login sidik jari + username admin wajib (2027-01-01): absensi hanya
// wajah, sidik jari untuk login portal diperiksa server, username
// kosong bukan admin, ganti username admin mematikan username+token lama.
console.log('== login sidik jari + username admin ==')
{
  const { generateKeyPairSync, createHash, sign } = await import('node:crypto')
  const buatKred = id => {
    const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
    return {
      cred: { id, publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64url'), alg: -7, label: 'HP uji', createdAt: '2027-01-01T00:00:00.000Z' },
      privateKey,
    }
  }
  const kredAdmin = buatKred('cred-admin-uji')
  const kredDoni = buatKred('cred-doni-uji')
  const kredSari = buatKred('cred-sari-uji')
  let simpan2 = dbAwal()
  simpan2.settings.adminSidikJariCreds = [kredAdmin.cred]
  simpan2.employees.find(e => e.id === 'e-doni').sidikJariCreds = [kredDoni.cred]
  const sariRow = simpan2.employees.find(e => e.id === 'e-sari')
  sariRow.sidikJariCreds = [kredSari.cred]; sariRow.mustChangePin = true
  const handler2 = buatHandlerCloud({
    nama: 'Mock2', configured: () => true, mode: () => 'mock',
    pesanBelumKonfigurasi: '-', kunciToken: () => 'rahasia-token-mock-2',
    tarik: async () => clone(simpan2),
    simpan: async db => { simpan2 = clone(db) },
    ujiBaca: async () => 'ok',
  })
  const panggil2 = async ({ method = 'POST', body, token } = {}) => {
    const req = { method, url: '/', body, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}) } }
    const res = { statusCode: 0, setHeader() {}, end(t) { this.teks = t } }
    await handler2(req, res)
    return { status: res.statusCode, data: JSON.parse(res.teks || '{}') }
  }
  const assertion = (kred, challenge, { uv = true, origin = 'https://toko-kita.example' } = {}) => {
    const clientDataJSON = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge, origin, crossOrigin: false }))
    const rpHash = createHash('sha256').update(new URL(origin).hostname).digest()
    const authData = Buffer.concat([rpHash, Buffer.from([uv ? 0x05 : 0x01]), Buffer.from([0, 0, 0, 1])])
    const data = Buffer.concat([authData, createHash('sha256').update(clientDataJSON).digest()])
    return {
      credId: kred.cred.id,
      authenticatorData: authData.toString('base64url'),
      clientDataJSON: clientDataJSON.toString('base64url'),
      signature: sign('sha256', data, kred.privateKey).toString('base64url'),
    }
  }
  const loginSidik = async (kred, opts) => {
    const t = await panggil2({ body: { action: 'sidik-tantangan' } })
    return panggil2({ body: { action: 'sidik-login', tiket: t.data.tiket, ...assertion(kred, t.data.challenge, opts) } })
  }
  cek('username kosong bukan admin (PIN admin benar tetap 401)',
    (await panggil2({ body: { action: 'login', username: '', pin: '135790' } })).status === 401)
  const sidikAdmin = await loginSidik(kredAdmin)
  cek('login sidik jari admin 200 + peran admin + token', sidikAdmin.status === 200 && sidikAdmin.data.peran === 'admin' && Boolean(sidikAdmin.data.token))
  const sidikDoni = await loginSidik(kredDoni)
  cek('login sidik jari karyawan 200 + employeeId', sidikDoni.status === 200 && sidikDoni.data.peran === 'pegawai' && sidikDoni.data.employeeId === 'e-doni')
  cek('db karyawan hasil login sidik tanpa username/sidik admin + tanpa sidik karyawan lain',
    !('adminUsername' in sidikDoni.data.db.settings) && !('adminSidikJariCreds' in sidikDoni.data.db.settings)
    && sidikDoni.data.db.employees.find(e => e.id === 'e-sari').sidikJariCreds === undefined
    && sidikDoni.data.db.employees.find(e => e.id === 'e-doni').sidikJariCreds?.[0]?.id === 'cred-doni-uji')
  cek('login sidik jari tanpa user-verified 401', (await loginSidik(kredDoni, { uv: false })).status === 401)
  cek('login sidik jari wajib ganti PIN tidak bisa melewati (401)', (await loginSidik(kredSari)).status === 401)
  {
    const t = await panggil2({ body: { action: 'sidik-tantangan' } })
    const payload = { action: 'sidik-login', tiket: t.data.tiket, ...assertion(kredDoni, t.data.challenge) }
    const pertama = await panggil2({ body: payload })
    const replay = await panggil2({ body: payload })
    cek('tantangan sidik sekali pakai (replay 401)', pertama.status === 200 && replay.status === 401)
    const palsu = { ...payload, credId: 'cred-tidak-ada' }
    const t2 = await panggil2({ body: { action: 'sidik-tantangan' } })
    cek('kredensial sidik tak dikenal 401',
      (await panggil2({ body: { ...palsu, tiket: t2.data.tiket, ...assertion(kredDoni, t2.data.challenge), credId: 'cred-tidak-ada' } })).status === 401)
  }
  // Push karyawan tidak bisa mengubah username/sidik admin
  const jahat2 = clone(sidikDoni.data.db)
  jahat2.settings.adminUsername = 'dibajak'
  jahat2.settings.adminSidikJariCreds = []
  await panggil2({ body: { action: 'push', db: jahat2 }, token: sidikDoni.data.token })
  cek('push karyawan tidak mengubah username/sidik admin di server',
    simpan2.settings.adminUsername === 'admin' && simpan2.settings.adminSidikJariCreds?.[0]?.id === 'cred-admin-uji')
  // Ganti username admin: lama ditolak, baru diterima, token lama mati
  const tokenSebelumGanti = sidikAdmin.data.token
  const dbGanti = clone(simpan2); dbGanti.settings.adminUsername = 'paduka-toko'
  const hasilGantiUser = await panggil2({ body: { action: 'push', db: dbGanti }, token: tokenSebelumGanti })
  cek('ganti username admin 200 + token pengganti', hasilGantiUser.status === 200 && Boolean(hasilGantiUser.data.token))
  cek('username admin lama ditolak, baru diterima',
    (await panggil2({ body: { action: 'login', username: 'admin', pin: '135790' } })).status === 401
    && (await panggil2({ body: { action: 'login', username: 'paduka-toko', pin: '135790' } })).status === 200)
  cek('token admin lama mati sesudah ganti username (refresh 401)',
    (await panggil2({ body: { action: 'refresh' }, token: tokenSebelumGanti })).status === 401)
  cek('login sidik jari admin tetap jalan sesudah ganti username', (await loginSidik(kredAdmin)).status === 200)
}

// CSP kamera (vercel.json): scan barcode + absensi wajah harus tetap
// bisa jalan di bawah CSP ketat — kamera diizinkan same-origin,
// wasm model, worker/blob pratinjau, model dari origin sendiri.
console.log('== CSP kamera ==')
import { readFileSync } from 'node:fs'
const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'))
const headerSemua = vercel.headers.find(h => h.source === '/(.*)').headers
const csp = headerSemua.find(h => h.key === 'Content-Security-Policy').value
const izin = headerSemua.find(h => h.key === 'Permissions-Policy').value
cek('CSP default-src self + object-src none + frame-ancestors none',
  csp.includes("default-src 'self'") && csp.includes("object-src 'none'") && csp.includes("frame-ancestors 'none'"))
cek('CSP kamera: wasm-unsafe-eval + worker blob + media blob (barcode/wajah)',
  csp.includes("'wasm-unsafe-eval'") && csp.includes('worker-src') && csp.includes('blob:')
  && csp.includes('media-src'))
cek('Permissions-Policy camera=(self), mikrofon mati',
  izin.includes('camera=(self)') && izin.includes('microphone=()'))
cek('CSP tanpa unsafe-eval penuh / script inline',
  !csp.includes("'unsafe-eval'") && !/script-src[^;]*'unsafe-inline'/.test(csp))

console.log(`\n${lulus} lulus, ${gagal} gagal`)
process.exit(gagal ? 1 : 0)
