// Toko Kita — Adapter Supabase (data layer, local-first).
//
// Adapter ini menyimpan SELURUH database toko (satu objek JSON yang sama
// dengan loadDB()/saveDB() di src/lib/store.js, key localStorage
// 'toko_kita_db_v1') ke SATU baris tabel key-value di Supabase:
//
//   tabel  : toko_kita_kv  (lihat supabase/schema.sql)
//   key    : 'toko_kita_db_v1'
//   value  : kolom jsonb berisi objek DB utuh
//   updated_at : timestamptz, diisi saat push
//
// Kontrak dengan src/lib/db.js (pekerja inti):
//   - pull(cfg) -> objek DB, atau null bila belum ada baris di Supabase
//     (artinya: belum pernah push; db.js memakai data lokal / seed).
//   - push(cfg, db) -> upsert seluruh DB; last-write-wins, tanpa merge.
//   - test(cfg) -> pesan sukses bila koneksi + tabel bisa dibaca DAN
//     ditulis (uji tulis-baca baris penanda, lihat test()). Membedakan:
//     tabel belum ada / RLS menolak / URL-key salah / tidak ada jaringan /
//     terhubung tapi tabel kosong — semuanya bahasa Indonesia + langkah.
//
// cfg yang diterima berasal dari Pengaturan (atau default env yang diisi
// pekerja inti), bentuknya:
//   { supabase: { url: string, anonKey: string } }
// Adapter TIDAK membaca import.meta.env langsung — env hanya nilai default.
//
// KEAMANAN — baca sebelum memakai:
//   - anonKey yang dimasukkan di browser terlihat oleh siapa pun yang bisa
//     membuka DevTools di browser itu. Perlindungan sebenarnya adalah
//     Row Level Security (RLS) di Supabase, bukan kerahasiaan kunci.
//   - Tanpa kebijakan RLS yang mengizinkan, anon TIDAK bisa apa-apa
//     (schema.sql sengaja tidak mengaktifkan kebijakan apa pun).
//   - Jangan pernah log url/anonKey (adapter ini tidak pernah melakukannya).
import { createClient } from '@supabase/supabase-js'

const TABLE = 'toko_kita_kv'
const ROW_KEY = 'toko_kita_db_v1'

function getCredentials(cfg) {
  // Bentuk utama: cfg.supabase.{url, anonKey}. Terima juga bentuk datar
  // cfg.{url, anonKey} sebagai toleransi bila integrator memakai itu.
  const supabaseCfg = cfg?.supabase ?? {}
  const url = String(supabaseCfg.url ?? cfg?.url ?? '').trim()
  const anonKey = String(supabaseCfg.anonKey ?? cfg?.anonKey ?? '').trim()
  if (!url) {
    throw new Error('URL Supabase belum diisi. Isi di Pengaturan → Supabase (atau VITE_SUPABASE_URL).')
  }
  if (!anonKey) {
    throw new Error('Anon key Supabase belum diisi. Isi di Pengaturan → Supabase (atau VITE_SUPABASE_ANON_KEY).')
  }
  return { url, anonKey }
}

function createClientFromCfg(cfg) {
  const { url, anonKey } = getCredentials(cfg)
  return createClient(url, anonKey)
}

function describeError(error, konteks) {
  // Pesan Supabase kadang berupa objek; ambil pesannya saja, tanpa
  // kredensial (error Supabase tidak berisi kredensial, tapi tetap
  // jangan sertakan url/key di sini).
  const detail = error?.message || error?.error_description || String(error || 'kesalahan tidak diketahui')
  return new Error(`${konteks}: ${detail}`)
}

async function pull(cfg) {
  const client = createClientFromCfg(cfg)
  const { data, error } = await client
    .from(TABLE)
    .select('value')
    .eq('key', ROW_KEY)
    .maybeSingle()
  if (error) throw describeError(error, 'Gagal menarik data dari Supabase')
  if (!data) return null
  if (data.value === null || typeof data.value !== 'object') {
    throw new Error('Data di Supabase rusak: isi baris toko_kita_db_v1 bukan objek database yang valid.')
  }
  return data.value
}

async function push(cfg, db) {
  if (!db || typeof db !== 'object') {
    throw new Error('Tidak ada data toko yang bisa dikirim ke Supabase.')
  }
  const client = createClientFromCfg(cfg)
  const { error } = await client
    .from(TABLE)
    .upsert(
      { key: ROW_KEY, value: db, updated_at: new Date().toISOString() },
      { onConflict: 'key' },
    )
  if (error) throw describeError(error, 'Gagal mengirim data ke Supabase')
}

async function test(cfg) {
  let client
  try {
    client = createClientFromCfg(cfg)
  } catch (e) {
    throw klasifikasiGagalTes(e)
  }
  // 1) Baca: tabel tidak ada / RLS / kredensial / jaringan dibedakan di
  //    klasifikasiGagalTes. data [] berarti tabel kosong ATAU RLS menolak
  //    baca diam-diam — dibedakan oleh uji tulis-baca di bawah.
  let data
  try {
    const res = await client.from(TABLE).select('key').limit(1)
    if (res.error) throw res.error
    data = res.data
  } catch (e) {
    throw klasifikasiGagalTes(e)
  }
  // 2) Uji tulis-baca aman (probe): RLS yang menolak SELECT mengembalikan
  //    [] TANPA error, jadi baca saja bisa salah melaporkan sukses. Tulis
  //    satu baris penanda, baca balik, lalu hapus. Baris penanda tidak
  //    pernah dipakai pull()/push() (key berbeda) dan langsung dihapus;
  //    bila penghapusan gagal (mis. proses mati di tengah), barisnya
  //    tidak mengganggu data toko (pull hanya membaca key toko_kita_db_v1).
  const probeKey = '__toko_kita_test__'
  try {
    const { error: upErr } = await client.from(TABLE).upsert(
      { key: probeKey, value: { test: true, note: 'Uji koneksi Toko Kita — baris sementara, aman dihapus' }, updated_at: new Date().toISOString() },
      { onConflict: 'key' },
    )
    if (upErr) throw upErr
    const { data: back, error: readErr } = await client.from(TABLE).select('key').eq('key', probeKey).maybeSingle()
    if (readErr) throw readErr
    // Hapus penanda (best-effort; gagal hapus tidak menggagalkan tes —
    // sinkron tidak pernah menghapus, hanya upsert).
    await client.from(TABLE).delete().eq('key', probeKey)
    if (!back) {
      throw new Error('RLS menolak membaca — tabel bisa ditulis tapi baris penanda tidak bisa dibaca balik. Jalankan blok kebijakan A di schema.sql, lalu tekan Uji Koneksi lagi.')
    }
  } catch (e) {
    // Pesan RLS baca di atas sudah jelas — teruskan apa adanya.
    if (String(e?.message || '').startsWith('RLS menolak membaca')) throw e
    throw klasifikasiGagalTes(e)
  }
  if (!data || data.length === 0) return 'Terhubung — belum ada data tersinkron.'
  return 'Koneksi Supabase berhasil, tabel toko_kita_kv bisa dibaca.'
}

// Klasifikasi kegagalan tes koneksi menjadi pesan Indonesia + langkah
// perbaikan. Kode/pesan PostgREST yang dicocokkan (bukan tebakan):
// PGRST205 "Could not find the table ..." (tabel belum dibuat),
// 42501 "permission denied / row-level security" (policy/GRANT belum
// dijalankan), 401 "Invalid API key" (anon key salah), "Failed to fetch"
// (jaringan). Pesan getCredentials (URL/key belum diisi) sudah Indonesia
// dan diteruskan apa adanya.
export function klasifikasiGagalTes(error) {
  const code = String(error?.code || '')
  const msg = String(error?.message || error?.error_description || error || '')
  const s = msg.toLowerCase()
  if (s.includes('url supabase belum diisi') || s.includes('anon key supabase belum diisi')) return new Error(msg)
  if (code === 'PGRST205' || s.includes('could not find the table') || s.includes('42p01') || s.includes('does not exist')) {
    return new Error('Tabel belum ada — jalankan schema.sql di SQL Editor Supabase, lalu tekan Uji Koneksi lagi.')
  }
  if (code === '42501' || s.includes('permission denied') || s.includes('row-level security') || s.includes('row level security') || s.includes('violates row')) {
    return new Error('RLS menolak akses — jalankan blok kebijakan di schema.sql (blok A untuk aplikasi ini), lalu tekan Uji Koneksi lagi.')
  }
  if (s.includes('invalid api key') || s.includes('invalid jwt') || s.includes('401')) {
    return new Error('Periksa URL dan anon key — anon key salah atau kedaluwarsa. Salin ulang dari Supabase → Project Settings → API.')
  }
  if (s.includes('invalid url')) {
    return new Error('Periksa URL dan anon key — URL proyek tidak valid. Formatnya https://xxxx.supabase.co.')
  }
  if (s.includes('failed to fetch') || s.includes('networkerror') || s.includes('network request failed') || s.includes('econnrefused') || s.includes('enotfound') || s.includes('fetch failed')) {
    return new Error('Periksa koneksi internet — tidak bisa terhubung ke Supabase. Pastikan perangkat online dan URL proyek benar.')
  }
  return new Error('Tes koneksi Supabase gagal: ' + msg)
}

export const supabaseAdapter = {
  id: 'supabase',
  label: 'Supabase',
  pull,
  push,
  test,
}

export default supabaseAdapter
