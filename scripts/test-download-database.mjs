// Tes download arsip DARI DATABASE SERVER (2027-01-02). Jalankan:
//   node scripts/test-download-database.mjs
// Tanpa jaringan: handler cloud api/_cloud-core.js dengan penyedia
// palsu yang tarik()-nya mengembalikan database server yang SENGAJA
// berbeda dari data lokal/kiriman klien. Kontrak yang diuji:
//   POST {action:'download-arsip'|'download-arsip-info'} (cloud)
//   POST /api/download-arsip(/-info) (MySQL, cermin statis minimal)
//   server membaca database, hasil CSV; Admin utama semua kategori;
//   non-admin TERMASUK Manajer hanya data sendiri + opname cabang
//   database-nya; absensi = rekaman terakhir database + rekap;
//   bulan kedaluwarsa retensi tidak keluar; formula injection
//   dinetralkan; tanpa PIN/foto/biometrik/kunci.
// Bentuk respons tidak dikunci: CSV mentah, JSON {csv}, atau
// {files:[{name,content}]} semuanya diterima, dan download boleh
// bundle semua kategori atau per-kategori ({key}) — tes mencoba
// tanpa key lalu semua key katalog dan menggabungkan teksnya.
// Yang dibuktikan adalah ISI + scope-nya, bukan nama field.
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buatHandlerCloud, hashPin } from '../api/_cloud-core.js'

const AKAR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

let lulus = 0, gagal = 0
const cek = (nama, kondisi, detail = '') => {
  if (kondisi) { lulus++; console.log('  ok  ', nama) }
  else { gagal++; console.log('  GAGAL', nama, detail ? `— ${detail}` : '') }
}
const klon = v => JSON.parse(JSON.stringify(v))

// ---- Bulan retensi relatif hari ini (Asia/Jakarta) ----
const bulanJakarta = (d = new Date()) => {
  const b = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit' }).formatToParts(d)
  return `${b.find(p => p.type === 'year').value}-${b.find(p => p.type === 'month').value}`
}
const tambahBulan = (bulan, n) => {
  const total = Number(bulan.slice(0, 4)) * 12 + (Number(bulan.slice(5, 7)) - 1) + n
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}
const BULAN_KINI = bulanJakarta()
const BULAN_TERTUA = tambahBulan(BULAN_KINI, -2)      // masih tersimpan
const BULAN_KEDALUWARSA = tambahBulan(BULAN_KINI, -3) // tertutup = terhapus
const TGL_KINI = `${BULAN_KINI}-02`
const TGL_KEDALUWARSA = `${BULAN_KEDALUWARSA}-15`

// ---- Database SERVER (sumber kebenaran) ----
const SALT = 'SALT_DB_RAHASIA'
const HASH_ADMIN = hashPin('123456', SALT)
const HASH_MANAJER = hashPin('222222', SALT)
const HASH_CREW = hashPin('333333', SALT)
const HASH_KASIR = hashPin('444444', SALT)
const HASH_PORTAL = hashPin('654321', SALT)

const RAHASIA = [
  SALT, HASH_ADMIN, HASH_MANAJER, HASH_CREW, HASH_KASIR, HASH_PORTAL,
  'KUNCI_API_DB_RAHASIA', 'CRED_SIDIK_DB_RAHASIA', 'KUNCIPUBLIK_SIDIK_DB_RAHASIA',
  'WAJAH_MANAJER_DB_RAHASIA', 'FOTO_MANAJER_DB_RAHASIA', 'FOTO_ABSEN_DB_RAHASIA',
  'FOTO_PELANGGAN_DB_RAHASIA', 'LAMPIRAN_KLAIM_DB_RAHASIA',
]
const KEDALUWARSA = [
  'TX_KEDALUWARSA_DB', 'BELANJA_KEDALUWARSA_DB', 'OPNAME_KEDALUWARSA_DB',
  'IZIN_KEDALUWARSA_DB', 'INVOICE_KEDALUWARSA_DB', 'JURNAL_KEDALUWARSA_DB',
  'ABSEN_KEDALUWARSA_DB',
]

function buatDbServer() {
  return {
    settings: {
      shopName: 'TokoDatabaseServer', pinSalt: SALT,
      adminUsername: 'adminuji', adminPinHash: HASH_ADMIN,
      adminSidikJariCreds: [{ id: 'CRED_SIDIK_DB_RAHASIA', publicKey: 'KUNCIPUBLIK_SIDIK_DB_RAHASIA' }],
      cloudApiKey: 'KUNCI_API_DB_RAHASIA',
    },
    branches: [
      { id: 'b1', name: 'PusatDatabase', address: 'AlamatPusatDatabase', active: true },
      { id: 'b2', name: 'CabangLainDatabase', address: 'AlamatCabangLainDatabase', active: true },
    ],
    employees: [
      { id: 'e-manajer', name: 'ManajerDatabaseSendiri', role: 'Manajer', branchId: 'b1', username: 'manajeruji', pin: HASH_MANAJER, active: true, baseSalary: 7777000, photo: 'data:image/png;base64,FOTO_MANAJER_DB_RAHASIA', faceDescriptor: 'WAJAH_MANAJER_DB_RAHASIA', credId: 'CRED_SIDIK_DB_RAHASIA', sidikJariCreds: [{ id: 'CRED_SIDIK_DB_RAHASIA', publicKey: 'KUNCIPUBLIK_SIDIK_DB_RAHASIA' }] },
      { id: 'e-crew', name: 'CrewDatabaseSendiri', role: 'Crew', branchId: 'b1', username: 'crewuji', pin: HASH_CREW, active: true },
      { id: 'e-kasir', name: '@FORMULA_KARYAWAN_DB', role: 'Kasir', branchId: 'b2', username: 'kasiruji', pin: HASH_KASIR, active: true, baseSalary: 6666000 },
      { id: 'e-lain', name: 'KaryawanLainDatabase', role: 'Staff', branchId: 'b2', username: 'lainuji', pin: HASH_KASIR, active: true },
    ],
    customers: [
      { id: 'c1', name: '+FORMULA_PELANGGAN_DB', phone: '081234567890', email: 'pelanggan@database.example', address: 'AlamatPelangganDatabase', note: 'CATATAN_PELANGGAN_DB', portalPinHash: HASH_PORTAL, photo: 'data:image/png;base64,FOTO_PELANGGAN_DB_RAHASIA' },
    ],
    products: [
      { id: 'p-formula', sku: 'SKU-FORMULA-DB', name: '=FORMULA_PRODUK_DB', category: 'Mainan', price: 10000, buyPrice: 6000, stock: 9, branchStock: { b1: 4, b2: 5 }, active: true },
      { id: 'p-db', sku: 'SKU-DB', name: 'ProdukDatabaseVersi1', category: 'Mainan', price: 20000, buyPrice: 12000, stock: 7, branchStock: { b1: 3, b2: 4 }, active: true },
    ],
    txs: [
      { id: 'tx-db-kini', date: `${TGL_KINI}T10:00:00`, cashier: 'KasirDatabase', branchId: 'b2', branchName: 'CabangLainDatabase', customerId: 'c1', customerName: 'PelangganTxDatabase', method: 'Tunai', sub: 20000, total: 20000, hpp: 12000, status: 'selesai', items: [{ productId: 'p-db', name: 'ProdukDatabaseVersi1', qty: 1, price: 20000, cost: 12000 }] },
      { id: 'tx-db-lama', date: `${TGL_KEDALUWARSA}T10:00:00`, cashier: 'KasirDatabase', branchId: 'b2', customerName: 'TX_KEDALUWARSA_DB', method: 'Tunai', sub: 1, total: 1, status: 'selesai', items: [] },
    ],
    expenses: [
      { id: 'exp-db-kini', at: `${TGL_KINI}T11:00:00`, desc: '-FORMULA_BELANJA_DB', category: 'Operasional', amount: 5000 },
      { id: 'exp-db-lama', at: `${TGL_KEDALUWARSA}T11:00:00`, desc: 'BELANJA_KEDALUWARSA_DB', category: 'Operasional', amount: 6000 },
    ],
    invoices: [
      { id: 'inv-db-kini', number: 'INV-DB-KINI', date: TGL_KINI, customer: 'INVOICE_DB_KINI', desc: 'Tagihan database', total: 30000, payments: [{ date: TGL_KINI, amount: 30000, method: 'Tunai' }] },
      { id: 'inv-db-lama', number: 'INV-DB-LAMA', date: TGL_KEDALUWARSA, customer: 'INVOICE_KEDALUWARSA_DB', desc: 'Tagihan lama lunas', total: 30000, payments: [{ date: TGL_KEDALUWARSA, amount: 30000, method: 'Tunai' }] },
    ],
    tk_journal: [
      { id: 'j-db-kini', date: TGL_KINI, memo: 'JURNAL_DB_KINI', ref: '', source: 'manual', lines: [{ account: '1100', accountName: 'Kas', debit: 1000, credit: 0 }, { account: '4100', accountName: 'Penjualan', debit: 0, credit: 1000 }] },
      { id: 'j-db-lama', date: TGL_KEDALUWARSA, memo: 'JURNAL_KEDALUWARSA_DB', ref: '', source: 'manual', lines: [{ account: '1100', accountName: 'Kas', debit: 2000, credit: 0 }, { account: '4100', accountName: 'Penjualan', debit: 0, credit: 2000 }] },
    ],
    tk_coupons: [{ id: 'cp-db', code: 'KUPON_DB_KODEADMIN', type: 'fixed', value: 1000, active: true, createdAt: TGL_KINI }],
    tk_gift_cards: [{ id: 'gc-db', code: 'GIFTCARD_DB_KODEADMIN', balance: 25000, initialBalance: 25000, active: true, createdAt: TGL_KINI }],
    opname: [
      { id: 'op-b1-db', date: TGL_KINI, productId: 'p-db', productName: 'ProdukOpnameB1Database', branchId: 'b1', branchName: 'PusatDatabase', systemStock: 10, physicalStock: 77, difference: 67, employeeId: 'e-manajer', employeeName: 'ManajerDatabaseSendiri', employeeRole: 'manajer' },
      { id: 'op-b2-db', date: TGL_KINI, productId: 'p-db', productName: 'ProdukOpnameB2Database', branchId: 'b2', branchName: 'CabangLainDatabase', systemStock: 10, physicalStock: 88, difference: 78, employeeId: 'e-kasir', employeeName: 'KasirDatabase', employeeRole: 'kasir' },
      { id: 'op-lama-db', date: TGL_KEDALUWARSA, productId: 'p-db', productName: 'OPNAME_KEDALUWARSA_DB', branchId: 'b1', branchName: 'PusatDatabase', systemStock: 1, physicalStock: 1, difference: 0, employeeId: 'e-manajer' },
    ],
    // Absensi database: riwayat lama + terakhir per karyawan + foto.
    // Yang boleh keluar hanya TERAKHIR, tanpa foto.
    attendance: [
      { id: 'abs-manajer-lama', employeeId: 'e-manajer', date: `${BULAN_KINI}-01`, checkIn: `${BULAN_KINI}-01T08:00:00+07:00`, checkOut: `${BULAN_KINI}-01T17:00:00+07:00`, status: 'Hadir', note: 'ABSEN_MANAJER_LAMA_DB', branchId: 'b1', branchName: 'PusatDatabase', updatedAt: `${BULAN_KINI}-01T17:00:00+07:00` },
      { id: 'abs-manajer-terakhir', employeeId: 'e-manajer', date: TGL_KINI, checkIn: `${TGL_KINI}T08:00:00+07:00`, checkOut: `${TGL_KINI}T17:00:00+07:00`, status: 'Hadir', note: 'ABSEN_MANAJER_TERAKHIR_DB', branchId: 'b1', branchName: 'PusatDatabase', photoIn: 'data:image/png;base64,FOTO_ABSEN_DB_RAHASIA', updatedAt: `${TGL_KINI}T17:00:00+07:00` },
      { id: 'abs-crew-terakhir', employeeId: 'e-crew', date: TGL_KINI, checkIn: `${TGL_KINI}T08:05:00+07:00`, status: 'Hadir', note: 'ABSEN_CREW_TERAKHIR_DB', branchId: 'b1', branchName: 'PusatDatabase', updatedAt: `${TGL_KINI}T08:05:00+07:00` },
      { id: 'abs-kasir-terakhir', employeeId: 'e-kasir', date: TGL_KINI, checkIn: `${TGL_KINI}T08:10:00+07:00`, status: 'Hadir', note: 'ABSEN_KASIR_TERAKHIR_DB', branchId: 'b2', branchName: 'CabangLainDatabase', updatedAt: `${TGL_KINI}T08:10:00+07:00` },
      { id: 'abs-lain-kedaluwarsa', employeeId: 'e-lain', date: TGL_KEDALUWARSA, checkIn: `${TGL_KEDALUWARSA}T08:00:00+07:00`, status: 'Hadir', note: 'ABSEN_KEDALUWARSA_DB', branchId: 'b2', updatedAt: `${TGL_KEDALUWARSA}T08:00:00+07:00` },
    ],
    deletedAttendance: [],
    attendanceRekap: [
      { id: `e-manajer:${BULAN_KINI}`, employeeId: 'e-manajer', bulan: BULAN_KINI, hadir: 20, telat: 1, izin: 0, lemburJam: 12.5, jumlah: 21, updatedAt: `${TGL_KINI}T17:00:00+07:00` },
      { id: `e-crew:${BULAN_KINI}`, employeeId: 'e-crew', bulan: BULAN_KINI, hadir: 18, telat: 0, izin: 1, lemburJam: 5.5, jumlah: 19, updatedAt: `${TGL_KINI}T17:00:00+07:00` },
      { id: `e-kasir:${BULAN_KINI}`, employeeId: 'e-kasir', bulan: BULAN_KINI, hadir: 19, telat: 2, izin: 0, lemburJam: 34.5, jumlah: 21, updatedAt: `${TGL_KINI}T17:00:00+07:00` },
      { id: `e-manajer:${BULAN_KEDALUWARSA}`, employeeId: 'e-manajer', bulan: BULAN_KEDALUWARSA, hadir: 31, telat: 0, izin: 0, lemburJam: 71.5, jumlah: 31, updatedAt: `${TGL_KEDALUWARSA}T17:00:00+07:00` },
    ],
    tk_leaves: [
      { id: 'izin-manajer-db', employeeId: 'e-manajer', type: 'izin', startDate: TGL_KINI, endDate: TGL_KINI, days: 1, reason: 'IZIN_MANAJER_DB', status: 'Disetujui', createdAt: TGL_KINI },
      { id: 'izin-crew-db', employeeId: 'e-crew', type: 'izin', startDate: TGL_KINI, endDate: TGL_KINI, days: 1, reason: 'IZIN_CREW_DB', status: 'Disetujui', createdAt: TGL_KINI },
      { id: 'izin-kasir-db', employeeId: 'e-kasir', type: 'izin', startDate: TGL_KINI, endDate: TGL_KINI, days: 1, reason: 'IZIN_KASIR_DB', status: 'Disetujui', createdAt: TGL_KINI },
      { id: 'izin-manajer-lama', employeeId: 'e-manajer', type: 'izin', startDate: TGL_KEDALUWARSA, endDate: TGL_KEDALUWARSA, days: 1, reason: 'IZIN_KEDALUWARSA_DB', status: 'Ditolak', createdAt: TGL_KEDALUWARSA },
    ],
    tk_expense_claims: [
      { id: 'klaim-manajer-db', employeeId: 'e-manajer', date: TGL_KINI, desc: 'KLAIM_MANAJER_DB', category: 'Transport', amount: 50000, note: '=FORMULA_KLAIM_DB', status: 'Diajukan', createdAt: TGL_KINI, attachments: [{ name: 'LAMPIRAN_KLAIM_DB_RAHASIA', data: 'data:image/png;base64,LAMPIRAN_KLAIM_DB_RAHASIA' }] },
      { id: 'klaim-kasir-db', employeeId: 'e-kasir', date: TGL_KINI, desc: 'KLAIM_KASIR_DB', category: 'Transport', amount: 60000, note: 'klaim kasir', status: 'Diajukan', createdAt: TGL_KINI },
    ],
    tk_timesheets: [
      { id: 'ts-manajer-db', employeeId: 'e-manajer', projectName: 'ProyekDatabase', task: 'Tugas manajer', date: TGL_KINI, hours: 8, note: 'TIMESHEET_MANAJER_DB' },
      { id: 'ts-kasir-db', employeeId: 'e-kasir', projectName: 'ProyekDatabase', task: 'Tugas kasir', date: TGL_KINI, hours: 8, note: 'TIMESHEET_KASIR_DB' },
    ],
    tk_contracts: [
      { id: 'kontrak-manajer-db', employeeId: 'e-manajer', type: 'Tetap', startDate: `${BULAN_TERTUA}-01`, endDate: `${Number(BULAN_KINI.slice(0, 4)) + 1}-12-31`, baseSalary: 7777000, allowance: 500000, status: 'Aktif', createdAt: `${BULAN_TERTUA}-01` },
      { id: 'kontrak-kasir-db', employeeId: 'e-kasir', type: 'Tetap', startDate: `${BULAN_TERTUA}-01`, endDate: `${Number(BULAN_KINI.slice(0, 4)) + 1}-12-31`, baseSalary: 6666000, allowance: 400000, status: 'Aktif', createdAt: `${BULAN_TERTUA}-01` },
    ],
    suppliers: [{ id: 'sup-db', name: 'PemasokDatabase', contact: 'KontakDatabase', phone: '082200000000' }],
    deletedEmployees: [],
  }
}

let dbServer = buatDbServer()
let tarikDipanggil = 0
let simpanDipanggil = 0
const handler = buatHandlerCloud({
  configured: () => true,
  mode: () => 'uji',
  // Server membaca DATABASE ini; kiriman klien tidak pernah jadi sumber.
  tarik: async () => { tarikDipanggil++; return klon(dbServer) },
  simpan: async () => { simpanDipanggil++ },
  ujiBaca: async () => 'ok',
  kunciToken: () => 'kunci-token-uji-tester',
  pesanBelumKonfigurasi: 'belum konfigurasi',
  nama: 'Uji',
})

function teksDariRespons(raw) {
  const potongan = [String(raw || '')]
  try {
    const kumpul = v => {
      if (typeof v === 'string') {
        potongan.push(v)
        // CSV yang dikirim base64 tetap harus terbaca isinya.
        if (v.length > 80 && v.length % 4 === 0 && /^[A-Za-z0-9+/=]+$/.test(v)) {
          const hasil = Buffer.from(v, 'base64').toString('utf8')
          if (/[;,\n]/.test(hasil)) potongan.push(hasil)
        }
      } else if (Array.isArray(v)) v.forEach(kumpul)
      else if (v && typeof v === 'object') Object.values(v).forEach(kumpul)
    }
    kumpul(JSON.parse(raw))
  } catch { /* CSV mentah: raw saja */ }
  return potongan.join('\n')
}

async function panggil(token, body) {
  const req = {
    method: 'POST', url: '/api/cloud',
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: klon(body),
  }
  const res = {
    statusCode: 0, headers: {}, raw: '',
    setHeader(k, v) { this.headers[String(k).toLowerCase()] = String(v) },
    end(b) { this.raw = String(b ?? '') },
  }
  await handler(req, res)
  let json = null
  try { json = JSON.parse(res.raw) } catch { /* bukan JSON */ }
  return { status: res.statusCode, headers: res.headers, raw: res.raw, json, text: teksDariRespons(res.raw) }
}

const KEYS = ['txs', 'payments', 'expenses', 'invoices', 'tk_journal', 'tk_coupons',
  'tk_gift_cards', 'products', 'employees', 'customers', 'suppliers', 'branches',
  'opname', 'attendance', 'attendanceRekap', 'absensi', 'rekap_absensi', 'slip_gaji',
  'tk_leaves', 'tk_contracts', 'tk_expense_claims', 'tk_timesheets']

// Unduh adaptif: tanpa key (bundle) + tiap key katalog (per-kategori).
async function unduh(token, extra = {}, keys = KEYS) {
  const bodies = [
    { action: 'download-arsip', bulanDari: BULAN_TERTUA, bulanSampai: BULAN_KINI, detail: false, ...extra },
    ...keys.map(key => ({
      action: 'download-arsip', bulanDari: BULAN_TERTUA, bulanSampai: BULAN_KINI,
      detail: false, ...extra, key, kategori: key, collection: key,
    })),
  ]
  const hasil = []
  for (const body of bodies) hasil.push(await panggil(token, body))
  return {
    statuses: hasil.map(r => r.status),
    text: hasil.map(r => r.text).join('\n'),
    headers: hasil.map(r => JSON.stringify(r.headers)).join('\n'),
  }
}

const adaSemua = (label, text, markers) => {
  for (const m of markers) cek(`${label} memuat ${m}`, text.includes(m))
}
const tidakAdaSemua = (label, text, markers) => {
  for (const m of markers) cek(`${label} TIDAK memuat ${m}`, !text.includes(m))
}
// Formula injection: penanda tidak boleh berada di awal sel sesudah
// pemisah/awal baris (kutip pembuka pun dihitung). Awalan apostrof/
// tab/spasi penetral atau tanda formula yang dibuang = lulus.
const formulaAman = (text, marker) =>
  text.includes(marker)
  && !new RegExp(`(^|[\\n\\r;,])"?[=+\\-@]${marker}`).test(text)

// ---- Login sungguhan lewat handler (token terikat database) ----
const loginAdmin = await panggil(null, { action: 'login', username: 'adminuji', pin: '123456' })
const loginManajer = await panggil(null, { action: 'login', username: 'manajeruji', pin: '222222' })
const loginCrew = await panggil(null, { action: 'login', username: 'crewuji', pin: '333333' })
const loginPelanggan = await panggil(null, { action: 'portal-login', phone: '081234567890', pin: '654321' })
cek('login admin/manajer/crew/pelanggan untuk token uji',
  [loginAdmin, loginManajer, loginCrew, loginPelanggan].every(r => r.status === 200 && r.json?.token),
  `status ${[loginAdmin, loginManajer, loginCrew, loginPelanggan].map(r => r.status).join('/')}`)
const tokenAdmin = loginAdmin.json?.token
const tokenManajer = loginManajer.json?.token
const tokenCrew = loginCrew.json?.token
const tokenPelanggan = loginPelanggan.json?.token

// Data lokal/kiriman klien yang SENGAJA berbeda dari database.
const kirimanKlien = {
  db: {
    settings: { shopName: 'LOKAL_KLIEN_DB' },
    products: [{ id: 'p-db', name: 'LOKAL_KLIEN_DB' }],
    employees: [{ id: 'e-kasir', name: 'LOKAL_KLIEN_DB' }],
    txs: [{ id: 'tx-db-kini', customerName: 'LOKAL_KLIEN_DB' }],
    opname: [{ id: 'op-b2-db', productName: 'LOKAL_KLIEN_DB', branchId: 'b2' }],
  },
  employeeId: 'e-kasir', branchId: 'b2',
  peran: 'admin', role: 'Admin', isAdmin: true, scope: 'admin',
}

// ---- Info arsip ----
const infoAdmin = await panggil(tokenAdmin, { action: 'download-arsip-info' })
cek('info admin 200 + menyebut bulan/kategori arsip',
  infoAdmin.status === 200
  && (infoAdmin.text.includes(BULAN_KINI) || infoAdmin.text.includes(BULAN_TERTUA) || /txs|opname|kategori/i.test(infoAdmin.text)),
  `status ${infoAdmin.status}`)
const infoManajerPaksa = await panggil(tokenManajer, { action: 'download-arsip-info', ...kirimanKlien })
cek('info manajer (paksa employeeId/branchId/db orang lain) 200 teredaksi atau ditolak tanpa bocor',
  (infoManajerPaksa.status === 200 || [401, 403].includes(infoManajerPaksa.status))
  && !infoManajerPaksa.text.includes('LOKAL_KLIEN_DB')
  && !infoManajerPaksa.text.includes('ProdukOpnameB2Database')
  && !infoManajerPaksa.text.includes('KUPON_DB_KODEADMIN'),
  `status ${infoManajerPaksa.status}`)
const infoTanpaToken = await panggil(null, { action: 'download-arsip-info' })
const infoPelanggan = await panggil(tokenPelanggan, { action: 'download-arsip-info' })
cek('info tanpa token ditolak', [401, 403].includes(infoTanpaToken.status), `status ${infoTanpaToken.status}`)
cek('info pelanggan ditolak', [401, 403].includes(infoPelanggan.status), `status ${infoPelanggan.status}`)

// ---- Admin: semua dari database, bukan kiriman klien ----
tarikDipanggil = 0
const admin = await unduh(tokenAdmin)
cek('download admin ada yang 200', admin.statuses.includes(200), `status ${admin.statuses.join('/')}`)
cek('download admin membaca database server (tarik terpanggil)', tarikDipanggil >= 1)
cek('hasil admin berbentuk CSV (baris berpemisah + penanda csv)',
  admin.text.split(/\r?\n/).filter(l => l.includes(';') || l.includes(',')).length >= 5
  && /csv/i.test(admin.headers + admin.text))
adaSemua('admin', admin.text, [
  'ProdukDatabaseVersi1', 'PusatDatabase', 'CabangLainDatabase',
  'ManajerDatabaseSendiri', 'CrewDatabaseSendiri', 'KaryawanLainDatabase',
  'CATATAN_PELANGGAN_DB', 'PemasokDatabase', 'PelangganTxDatabase',
  'INVOICE_DB_KINI', 'JURNAL_DB_KINI', 'KUPON_DB_KODEADMIN', 'GIFTCARD_DB_KODEADMIN',
  'ProdukOpnameB1Database', 'ProdukOpnameB2Database',
  'ABSEN_MANAJER_TERAKHIR_DB', 'ABSEN_CREW_TERAKHIR_DB', 'ABSEN_KASIR_TERAKHIR_DB',
  'IZIN_MANAJER_DB', 'IZIN_KASIR_DB', 'KLAIM_MANAJER_DB', 'KLAIM_KASIR_DB',
  'TIMESHEET_MANAJER_DB',
])
cek('admin rekap absensi database ikut (lembur manajer 12,5 + kasir 34,5)',
  /12[.,]5/.test(admin.text) && /34[.,]5/.test(admin.text))
tidakAdaSemua('admin (riwayat absensi lama bukan terakhir)', admin.text, ['ABSEN_MANAJER_LAMA_DB'])

const adminPaksa = await unduh(tokenAdmin, kirimanKlien)
cek('admin kirim db lokal palsu: CSV tetap versi database, lokal tidak keluar',
  adminPaksa.text.includes('ProdukDatabaseVersi1') && !adminPaksa.text.includes('LOKAL_KLIEN_DB'))

// Database berubah di server -> download berikutnya mengikuti database.
dbServer.products = dbServer.products.map(p => p.id === 'p-db' ? { ...p, name: 'ProdukDatabaseVersi2' } : p)
dbServer.txs = dbServer.txs.map(t => t.id === 'tx-db-kini'
  ? { ...t, items: t.items.map(i => ({ ...i, name: 'ProdukDatabaseVersi2' })) } : t)
const adminVersi2 = await unduh(tokenAdmin, {}, ['products', 'txs'])
cek('database server diganti Versi2: CSV ikut Versi2, Versi1 hilang',
  adminVersi2.text.includes('ProdukDatabaseVersi2') && !adminVersi2.text.includes('ProdukDatabaseVersi1'))

// ---- Non-admin: hanya sendiri + opname cabang database ----
const manajer = await unduh(tokenManajer)
cek('download manajer ada yang 200', manajer.statuses.includes(200), `status ${manajer.statuses.join('/')}`)
adaSemua('manajer (sendiri + opname cabang b1 database)', manajer.text, [
  'ManajerDatabaseSendiri', 'ProdukOpnameB1Database', 'PusatDatabase',
  'ABSEN_MANAJER_TERAKHIR_DB', 'IZIN_MANAJER_DB', 'KLAIM_MANAJER_DB', 'TIMESHEET_MANAJER_DB',
])
cek('manajer rekap sendiri ikut (lembur 12,5)', /12[.,]5/.test(manajer.text))
tidakAdaSemua('manajer (bukan semua/manajer-scope lama)', manajer.text, [
  'CrewDatabaseSendiri', 'KaryawanLainDatabase', 'FORMULA_KARYAWAN_DB', 'kasiruji', 'adminuji',
  'FORMULA_PELANGGAN_DB', 'CATATAN_PELANGGAN_DB', 'FORMULA_PRODUK_DB', 'ProdukDatabaseVersi2',
  'PelangganTxDatabase', 'FORMULA_BELANJA_DB', 'INVOICE_DB_KINI', 'JURNAL_DB_KINI',
  'KUPON_DB_KODEADMIN', 'GIFTCARD_DB_KODEADMIN', 'PemasokDatabase',
  'ProdukOpnameB2Database', 'CabangLainDatabase',
  'ABSEN_CREW_TERAKHIR_DB', 'ABSEN_KASIR_TERAKHIR_DB', 'ABSEN_MANAJER_LAMA_DB',
  'IZIN_CREW_DB', 'IZIN_KASIR_DB', 'KLAIM_KASIR_DB', 'TIMESHEET_KASIR_DB',
])
cek('manajer rekap orang lain tidak ikut (lembur kasir 34,5 absen)', !/34[.,]5/.test(manajer.text))

const crew = await unduh(tokenCrew)
cek('download crew ada yang 200', crew.statuses.includes(200), `status ${crew.statuses.join('/')}`)
adaSemua('crew (sendiri + opname cabang b1 database)', crew.text, [
  'CrewDatabaseSendiri', 'ProdukOpnameB1Database', 'ABSEN_CREW_TERAKHIR_DB', 'IZIN_CREW_DB',
])
tidakAdaSemua('crew (orang lain/cabang lain/modul admin)', crew.text, [
  'ManajerDatabaseSendiri', 'KaryawanLainDatabase', 'ProdukOpnameB2Database',
  'CabangLainDatabase', 'ABSEN_MANAJER_TERAKHIR_DB', 'ABSEN_KASIR_TERAKHIR_DB',
  'IZIN_MANAJER_DB', 'IZIN_KASIR_DB', 'KLAIM_MANAJER_DB', 'PelangganTxDatabase',
  'KUPON_DB_KODEADMIN',
])

// Paksa employeeId/branchId/db orang lain: ditolak ATAU teredaksi
// ke scope sendiri — tidak pernah membuka data korban/cabang lain.
const manajerPaksa = await unduh(tokenManajer, kirimanKlien)
tidakAdaSemua('manajer paksa employeeId/branchId/db orang lain', manajerPaksa.text, [
  'LOKAL_KLIEN_DB', 'ProdukOpnameB2Database', 'CabangLainDatabase',
  'ABSEN_KASIR_TERAKHIR_DB', 'IZIN_KASIR_DB', 'KLAIM_KASIR_DB',
  'PelangganTxDatabase', 'KUPON_DB_KODEADMIN', 'KaryawanLainDatabase',
])
const crewPaksa = await unduh(tokenCrew, { ...kirimanKlien, employeeId: 'e-manajer', branchId: 'b2' })
tidakAdaSemua('crew paksa employeeId manajer/branchId b2', crewPaksa.text, [
  'LOKAL_KLIEN_DB', 'ProdukOpnameB2Database', 'ABSEN_MANAJER_TERAKHIR_DB', 'IZIN_MANAJER_DB',
])

// ---- Tanpa token + pelanggan: ditolak, tanpa data ----
for (const [label, token] of [['tanpa token', null], ['pelanggan', tokenPelanggan]]) {
  const hasil = await unduh(token)
  cek(`download ${label} tidak ada 200 + ada penolakan 401/403`,
    !hasil.statuses.includes(200) && hasil.statuses.some(s => [401, 403].includes(s)),
    `status ${hasil.statuses.join('/')}`)
  tidakAdaSemua(`download ${label}`, hasil.text, [
    'ProdukDatabaseVersi2', 'ManajerDatabaseSendiri', 'ProdukOpnameB1Database', 'KUPON_DB_KODEADMIN',
  ])
}

// ---- Retensi: bulan kedaluwarsa tidak keluar, walau diminta ----
const adminKedaluwarsa = await unduh(tokenAdmin, { bulanDari: BULAN_KEDALUWARSA, bulanSampai: BULAN_KEDALUWARSA })
const manajerKedaluwarsa = await unduh(tokenManajer, { bulanDari: BULAN_KEDALUWARSA, bulanSampai: BULAN_KINI })
tidakAdaSemua('admin rentang bulan kedaluwarsa', adminKedaluwarsa.text, KEDALUWARSA)
tidakAdaSemua('manajer rentang mulai bulan kedaluwarsa', manajerKedaluwarsa.text, KEDALUWARSA)
cek('rekap bulan kedaluwarsa tidak keluar (lembur 71,5 absen di admin+manajer)',
  !/71[.,]5/.test(admin.text + manajer.text + adminKedaluwarsa.text + manajerKedaluwarsa.text))

// ---- Formula injection dinetralkan, data tidak dibuang ----
for (const [label, text, marker] of [
  ['admin produk =', admin.text, 'FORMULA_PRODUK_DB'],
  ['admin pelanggan +', admin.text, 'FORMULA_PELANGGAN_DB'],
  ['admin belanja -', admin.text, 'FORMULA_BELANJA_DB'],
  ['admin karyawan @', admin.text, 'FORMULA_KARYAWAN_DB'],
  ['manajer klaim =', manajer.text, 'FORMULA_KLAIM_DB'],
]) cek(`formula injection ${label} dinetralkan`, formulaAman(text, marker))

// ---- Tanpa PIN/foto/biometrik/kunci di semua keluaran ----
const semuaKeluaran = [infoAdmin.text, infoManajerPaksa.text, admin.text, adminPaksa.text,
  manajer.text, crew.text, manajerPaksa.text, crewPaksa.text].join('\n')
tidakAdaSemua('semua keluaran (rahasia)', semuaKeluaran, RAHASIA)
tidakAdaSemua('semua keluaran (kedaluwarsa)', semuaKeluaran, KEDALUWARSA)
cek('download read-only: simpan database tidak terpanggil', simpanDipanggil === 0,
  `simpan terpanggil ${simpanDipanggil}x`)

// ---- Cermin MySQL minimal: fungsi + endpoint terdaftar ----
let serverText = ''
try { serverText = readFileSync(path.join(AKAR, 'server', 'index.js'), 'utf8') } catch { /* gagal di cek bawah */ }
cek('MySQL endpoint POST /api/download-arsip terdaftar', serverText.includes('/api/download-arsip'))
cek('MySQL endpoint POST /api/download-arsip-info terdaftar',
  serverText.includes('/api/download-arsip-info') || serverText.includes('download-arsip-info'))
cek('MySQL fungsi arsip cerminan terdaftar',
  /(?:export\s+)?(?:async\s+)?function\s+\w*[Aa]rsip|const\s+\w*[Aa]rsip\s*=/.test(serverText))

// ---- Klien: ke server, tanpa fallback CSV lokal/offline ----
const bacaPohon = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => {
  const p = path.join(dir, e.name)
  return e.isDirectory() ? bacaPohon(p) : [p]
})
let srcText = ''
try {
  srcText = bacaPohon(path.join(AKAR, 'src'))
    .filter(p => /\.(js|jsx)$/.test(p))
    .map(p => readFileSync(p, 'utf8')).join('\n')
} catch { /* gagal di cek bawah */ }
cek('klien memanggil action download-arsip ke server', srcText.includes('download-arsip'))
cek('klien memanggil action download-arsip-info ke server', srcText.includes('download-arsip-info'))
let komponenText = ''
try { komponenText = readFileSync(path.join(AKAR, 'src', 'components', 'PusatDownloadRetensi.jsx'), 'utf8') } catch { /* gagal di cek bawah */ }
cek('Pusat Download tidak membangun CSV/info dari db lokal (tanpa fallback offline)',
  komponenText.length > 0
  && !/barisDownloadRetensi|csvRetensi|infoRetensiDb/.test(komponenText))

console.log(`\n${lulus} lulus, ${gagal} gagal`)
process.exit(gagal ? 1 : 0)
