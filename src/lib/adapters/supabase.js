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
//   - test(cfg) -> pesan sukses singkat bila koneksi + tabel bisa dibaca.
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
  const client = createClientFromCfg(cfg)
  const { error } = await client
    .from(TABLE)
    .select('key')
    .limit(1)
  if (error) throw describeError(error, 'Tes koneksi Supabase gagal')
  return 'Koneksi Supabase berhasil, tabel toko_kita_kv bisa dibaca.'
}

export const supabaseAdapter = {
  id: 'supabase',
  label: 'Supabase',
  pull,
  push,
  test,
}

export default supabaseAdapter
