// Download arsip DARI DATABASE (2027-01-02, koreksi paduka).
//
// Mode cloud/MySQL: klien hanya mengirim kategori + rentang bulan +
// detail ke server (action download-arsip / download-arsip-info);
// server membaca database segar, menurunkan identitas/role/cabang
// dari token, dan menyusun CSV. Sebelum download, sinkronisasi
// dijalankan dulu supaya perubahan perangkat ini masuk database;
// sinkron/token/jaringan gagal = download BATAL dengan pesan jelas
// + coba lagi, TANPA fallback ke cache lokal.
//
// Mode lokal murni: tidak ada database server, sumbernya
// "database lokal perangkat ini" dan dilabeli persis begitu; CSV
// dibangun dari loadDB() segar di sini (builder lokal hanya untuk
// mode ini, scope tetap sendiri/cabang untuk non-admin).
//
// Riwayat absensi harian perangkat asal adalah jalur terpisah
// berlabel "riwayat perangkat ini (bukan database)".
import { getBackendConfig, syncNow, pesanGagalHasilSinkron } from './db.js'
import { loadDB } from './store.js'
import {
  KATALOG_DOWNLOAD_RETENSI, barisDownloadRetensi, csvRetensi,
  namaFileRetensi, infoRetensiDb, daftarBulanRetensiData,
} from './retensiData.js'
import { buatBarisDownloadAbsen, csvDownloadAbsen, namaFileDownloadAbsen } from './absensiData.js'

const PROXY = {
  cloud: ['/api/cloud', 'tk_cloud_token'],
  turso: ['/api/turso', 'tk_turso_token'],
  firebase: ['/api/firebase', 'tk_firebase_token'],
}

export function modeDownloadArsip() {
  const cfg = getBackendConfig()
  if (cfg.adapter === 'local')
    return { jenis: 'lokal', adapter: 'local', labelSumber: 'database lokal perangkat ini' }
  return { jenis: 'database', adapter: cfg.adapter, labelSumber: 'database server' }
}

function bacaToken(key) {
  try {
    const rec = JSON.parse(localStorage.getItem(key) || 'null')
    if (rec?.token && (!rec.exp || rec.exp > Date.now())) return rec
  } catch {}
  return null
}

// Token hanya dikirim ke endpoint adapter yang menerbitkannya;
// token MySQL terikat apiUrl tersimpan (apiUrl berubah = login ulang).
function tujuanServer(action) {
  const cfg = getBackendConfig()
  if (PROXY[cfg.adapter]) {
    const [endpoint, tokenKey] = PROXY[cfg.adapter]
    const rec = bacaToken(tokenKey)
    if (!rec) throw new Error('Sesi database tidak ditemukan/kedaluwarsa. Login ulang lewat portal, lalu coba lagi. Download tidak memakai cache lokal.')
    return { url: endpoint, token: rec.token, body: { action } }
  }
  if (cfg.adapter === 'mysql') {
    const apiUrl = String(cfg.mysql?.apiUrl || '').trim().replace(/\/+$/, '')
    if (!apiUrl) throw new Error('URL server MySQL belum diisi di Pengaturan → Backend Data. Download dibatalkan.')
    const rec = bacaToken('tk_mysql_token')
    if (!rec || (rec.apiUrl && rec.apiUrl !== apiUrl))
      throw new Error('Sesi MySQL tidak cocok dengan URL server saat ini. Login ulang lewat portal, lalu coba lagi. Download tidak memakai cache lokal.')
    return { url: `${apiUrl}/api/${action}`, token: rec.token, body: {} }
  }
  throw new Error('Backend database tidak dikenal. Download dibatalkan.')
}

async function panggilServer(action, payload = {}) {
  const t = tujuanServer(action)
  let r
  try {
    r = await fetch(t.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t.token}` },
      body: JSON.stringify({ ...t.body, ...payload }),
      signal: AbortSignal.timeout ? AbortSignal.timeout(30000) : undefined,
    })
  } catch {
    throw new Error('Server database tidak terjangkau (offline/jaringan). Download gagal — periksa koneksi lalu coba lagi. Tidak ada file dari cache lokal.')
  }
  const data = await r.json().catch(() => null)
  if (!r.ok || !data?.ok) {
    const pesan = data?.error || `Server menjawab ${r.status}.`
    const petunjuk = r.status === 401 ? ' Login ulang lewat portal, lalu coba lagi.'
      : r.status === 429 ? ' Tunggu sebentar, lalu coba lagi.' : ' Coba lagi.'
    throw new Error(`${pesan}${petunjuk} Tidak ada file dari cache lokal.`)
  }
  return data
}

// Sinkron dulu supaya perubahan perangkat ini masuk database sebelum
// server membaca. Gagal sinkron = batal, bukan diam-diam cache.
async function sinkronDulu() {
  let hasil
  try {
    hasil = await syncNow()
  } catch (e) {
    throw new Error(`Sinkronisasi ke database gagal (${e?.message || 'jaringan'}). Download dibatalkan — periksa koneksi lalu coba lagi. Tidak ada file dari cache lokal.`)
  }
  const gagal = pesanGagalHasilSinkron(hasil)
  if (gagal)
    throw new Error(`Sinkronisasi ke database gagal (${gagal}). Download dibatalkan — periksa koneksi lalu coba lagi. Tidak ada file dari cache lokal.`)
}

const bolehLokal = (k, peran) =>
  peran === 'admin' || k.scope === 'sendiri' || k.scope === 'cabang'

// Info katalog + hitungan. Database: dari server. Lokal: dari
// database lokal perangkat ini (label sumber membedakannya).
export async function infoDownloadArsip({ peran = 'karyawan', employeeId = null, branchId = null } = {}) {
  const mode = modeDownloadArsip()
  if (mode.jenis === 'database') {
    const data = await panggilServer('download-arsip-info')
    return { ...data, labelSumber: mode.labelSumber }
  }
  const db = loadDB()
  const bulanTersedia = daftarBulanRetensiData()
  const infoAdmin = peran === 'admin'
    ? new Map(infoRetensiDb(db).map(i => [i.key, i])) : new Map()
  const katalog = KATALOG_DOWNLOAD_RETENSI
    .filter(k => bolehLokal(k, peran))
    .map(k => {
      const hasil = barisDownloadRetensi(db, k.key, {
        bulanDari: bulanTersedia[0], bulanSampai: bulanTersedia[bulanTersedia.length - 1],
        peran, employeeId, branchId,
      })
      const i = infoAdmin.get(k.key)
      return {
        key: k.key, label: k.label, kategori: k.kategori, scope: k.scope,
        detail: Boolean(k.detail), baris: hasil?.baris.length ?? 0,
        ...(peran === 'admin'
          ? { terbukaTua: i?.terbukaTua ?? 0, tanpaTanggal: i?.tanpaTanggal ?? 0 } : {}),
      }
    })
  return {
    ok: true, sumber: 'lokal', labelSumber: mode.labelSumber,
    diambilPada: new Date().toISOString(), bulanTersedia, katalog,
  }
}

// Satu kategori. filterEmployeeId hanya untuk Admin utama pada
// absensi/rekap/slip (server mengabaikannya untuk non-admin).
export async function unduhArsip({
  key, bulanDari, bulanSampai, detail = false,
  peran = 'karyawan', employeeId = null, branchId = null,
  filterEmployeeId = null, lewatiSinkron = false,
} = {}) {
  const mode = modeDownloadArsip()
  if (mode.jenis === 'database') {
    if (!lewatiSinkron) await sinkronDulu()
    const data = await panggilServer('download-arsip', {
      key, bulanDari, bulanSampai, detail,
      ...(filterEmployeeId != null ? { employeeId: filterEmployeeId } : {}),
    })
    if (typeof data.csv !== 'string' || !/^[a-z0-9][a-z0-9.-]*\.csv$/i.test(String(data.namaFile || '')))
      throw new Error('Respons server tidak berbentuk file CSV yang sah. Download dibatalkan, coba lagi.')
    return { ...data, labelSumber: mode.labelSumber }
  }
  const db = loadDB()
  // Filter per karyawan Admin utama (absensi/rekap/slip) di mode lokal
  // memakai scope sendiri builder untuk karyawan terpilih itu.
  const saringAdmin = peran === 'admin' && filterEmployeeId != null
    && ['attendance', 'attendanceRekap', 'slip_gaji'].includes(key)
  const hasil = barisDownloadRetensi(db, key, {
    bulanDari, bulanSampai,
    peran: saringAdmin ? 'karyawan' : peran,
    employeeId: saringAdmin ? filterEmployeeId : employeeId,
    branchId, detail,
  })
  if (!hasil) throw new Error('Kategori ini bukan untuk peran Anda.')
  const katalog = KATALOG_DOWNLOAD_RETENSI.find(k => k.key === key)
  return {
    ok: true, sumber: 'lokal', labelSumber: mode.labelSumber,
    diambilPada: new Date().toISOString(), key, label: katalog?.label || key,
    bulanDari, bulanSampai, detail, jumlahBaris: hasil.baris.length,
    namaFile: namaFileRetensi(key, bulanDari, bulanSampai, detail),
    csv: csvRetensi(hasil.baris, hasil.kolom),
  }
}

// Download absen database: rekaman terakhir + rekap bulanan angka
// (dua file CSV), tanpa foto, tanpa riwayat harian, tanpa lat/lng
// presisi. Kedua file diambil dulu, baru disimpan.
export async function unduhAbsenDatabase({
  bulanDari, bulanSampai, peran = 'karyawan', employeeId = null,
  branchId = null, filterEmployeeId = null,
} = {}) {
  const mode = modeDownloadArsip()
  if (mode.jenis === 'database') await sinkronDulu()
  const bersama = {
    bulanDari, bulanSampai, peran, employeeId, branchId, filterEmployeeId,
    lewatiSinkron: true,
  }
  const terakhir = await unduhArsip({ ...bersama, key: 'attendance' })
  const rekap = await unduhArsip({ ...bersama, key: 'attendanceRekap' })
  return [terakhir, rekap]
}

// Riwayat harian perangkat asal — terpisah, BUKAN database.
export function unduhRiwayatAbsenPerangkat({
  records, employees = [], branches = [], bulanDari, bulanSampai,
  employeeId = null, schedules = null, rules = null,
} = {}) {
  const baris = buatBarisDownloadAbsen(records, {
    employees, branches, bulanDari, bulanSampai, employeeId, schedules, rules,
  })
  if (!baris.length) return { jumlahBaris: 0 }
  const namaFile = namaFileDownloadAbsen(bulanDari, bulanSampai, employeeId != null)
    .replace(/\.csv$/, '-riwayat-perangkat-ini-bukan-database.csv')
  simpanCsvArsip(namaFile, csvDownloadAbsen(baris))
  return { jumlahBaris: baris.length, namaFile }
}

export function simpanCsvArsip(namaFile, csv) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = namaFile
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
