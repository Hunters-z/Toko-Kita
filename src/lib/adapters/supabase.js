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

// Normalisasi URL proyek yang ditempel pengguna. Yang sering terjadi:
// garis miring di akhir, URL REST API (…/rest/v1) yang disalin dari
// dokumentasi API, atau tanpa skema https://. createClient menambahkan
// sendiri /rest/v1, jadi sufiks itu harus dibuang di sini — kalau tidak,
// permintaannya menjadi …/rest/v1/rest/v1/… dan selalu gagal. URL
// dashboard (supabase.com/dashboard/…) BUKAN URL proyek: ditolak dengan
// pesan yang jelas, bukan dibiarkan gagal sebagai kesalahan jaringan.
// Path lain dibiarkan apa adanya (Supabase self-hosted di belakang
// reverse-proxy bisa punya awalan path).
export function normalizeSupabaseUrl(rawUrl) {
  let url = String(rawUrl ?? '').trim()
  if (!url) return ''
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) url = 'https://' + url
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    throw new Error('Periksa URL dan anon key — URL proyek tidak valid. Salin Project URL dari Supabase → Project Settings → API. Formatnya https://xxxx.supabase.co.')
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Periksa URL dan anon key — URL proyek harus diawali https://. Salin Project URL dari Supabase → Project Settings → API. Formatnya https://xxxx.supabase.co.')
  }
  if (parsed.hostname === 'supabase.com' || parsed.hostname === 'www.supabase.com') {
    throw new Error('Periksa URL dan anon key — itu URL dashboard Supabase, bukan URL proyek. Salin Project URL dari Supabase → Project Settings → API. Formatnya https://xxxx.supabase.co.')
  }
  // Buang sufiks endpoint API yang mungkin ikut tersalin (boleh berulang,
  // mis. …/rest/v1/rest/v1), lalu garis miring di akhir.
  let path = parsed.pathname.replace(/\/+$/, '')
  for (;;) {
    const dibersihkan = path.replace(/\/(rest|auth|storage|realtime)\/v1$/i, '')
    if (dibersihkan === path) break
    path = dibersihkan.replace(/\/+$/, '')
  }
  return parsed.origin + path
}

function getCredentials(cfg) {
  // Bentuk utama: cfg.supabase.{url, anonKey}. Terima juga bentuk datar
  // cfg.{url, anonKey} sebagai toleransi bila integrator memakai itu.
  const supabaseCfg = cfg?.supabase ?? {}
  const urlMentah = String(supabaseCfg.url ?? cfg?.url ?? '').trim()
  const anonKey = String(supabaseCfg.anonKey ?? cfg?.anonKey ?? '').trim()
  if (!urlMentah) {
    throw new Error('URL Supabase belum diisi. Isi di Pengaturan → Supabase (atau VITE_SUPABASE_URL).')
  }
  if (!anonKey) {
    throw new Error('Anon key Supabase belum diisi. Isi di Pengaturan → Supabase (atau VITE_SUPABASE_ANON_KEY).')
  }
  return { url: normalizeSupabaseUrl(urlMentah), anonKey }
}

function createClientFromCfg(cfg) {
  const { url, anonKey } = getCredentials(cfg)
  return createClient(url, anonKey)
}

async function pull(cfg) {
  const client = createClientFromCfg(cfg)
  const { data, error } = await client
    .from(TABLE)
    .select('value')
    .eq('key', ROW_KEY)
    .maybeSingle()
  if (error) throw klasifikasiErrorSupabase(error)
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
  if (error) throw klasifikasiErrorSupabase(error)
}

async function test(cfg) {
  let client
  try {
    client = createClientFromCfg(cfg)
  } catch (e) {
    throw klasifikasiErrorSupabase(e)
  }
  // 1) Baca: tabel tidak ada / RLS / kredensial / jaringan dibedakan di
  //    klasifikasiErrorSupabase. data [] berarti tabel kosong ATAU RLS menolak
  //    baca diam-diam — dibedakan oleh uji tulis-baca di bawah.
  let data
  try {
    const res = await client.from(TABLE).select('key').limit(1)
    if (res.error) throw res.error
    data = res.data
  } catch (e) {
    throw klasifikasiErrorSupabase(e)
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
    throw klasifikasiErrorSupabase(e)
  }
  if (!data || data.length === 0) return 'Terhubung — belum ada data tersinkron.'
  return 'Koneksi Supabase berhasil, tabel toko_kita_kv bisa dibaca.'
}

// Klasifikasi kegagalan Supabase menjadi pesan Indonesia + langkah
// perbaikan di dashboard. Dipakai pull(), push(), DAN test() — sebelumnya
// hanya test() yang terklasifikasi, sedangkan pull/push menampilkan pesan
// mentah PostgREST berbahasa Inggris (mis. "Could not find the table …")
// ke status sinkron. Kode/pesan PostgREST yang dicocokkan (bukan tebakan):
// PGRST205 "Could not find the table ..." (tabel belum dibuat),
// 42501 "permission denied / row-level security" (policy/GRANT belum
// dijalankan), 401 "Invalid API key" (anon key salah), "Failed to fetch"
// (jaringan). Pesan yang sudah Indonesia (getCredentials, data rusak,
// hasil klasifikasi ini sendiri) diteruskan apa adanya supaya tidak
// terklasifikasi dua kali. Konteks ("Gagal menarik/mendorong …")
// ditambahkan pemanggil (db.js), bukan di sini, supaya tidak dobel.
export function klasifikasiErrorSupabase(error) {
  const code = String(error?.code || '')
  const status = Number(error?.status || 0)
  const msg = String(error?.message || error?.error_description || error || 'kesalahan tidak diketahui')
  const s = msg.toLowerCase()
  if (
    s.includes('url supabase belum diisi') ||
    s.includes('anon key supabase belum diisi') ||
    s.startsWith('periksa url dan anon key') ||
    s.startsWith('tabel belum ada') ||
    s.startsWith('rls menolak') ||
    s.startsWith('periksa koneksi internet') ||
    s.startsWith('data di supabase rusak') ||
    s.startsWith('tidak ada data toko')
  ) return new Error(msg)
  if (code === 'PGRST205' || code === '42P01' || s.includes('could not find the table') || s.includes('42p01') || s.includes('does not exist') || s.includes('schema cache')) {
    return new Error('Tabel belum ada (toko_kita_kv) — jalankan schema.sql di SQL Editor Supabase (New query → tempel → Run), lalu jalankan blok kebijakan A dari file yang sama sebagai query terpisah, lalu coba lagi.')
  }
  if (code === '42501' || s.includes('42501') || s.includes('permission denied') || s.includes('row-level security') || s.includes('row level security') || s.includes('violates row')) {
    return new Error('RLS menolak akses — tabel ada tapi kebijakan/GRANT belum dijalankan. Jalankan blok kebijakan A (DEV TERBUKA) di schema.sql sebagai query terpisah di SQL Editor Supabase (hapus pembungkus /* … */-nya lalu Run), lalu coba lagi. Blok B belum bisa dipakai aplikasi ini karena belum ada login Supabase Auth.')
  }
  if (status === 401 || s.includes('invalid api key') || s.includes('invalid jwt') || s.includes('jwt expired') || s.includes('no api key') || s.includes('401')) {
    return new Error('Periksa URL dan anon key — anon key salah atau kedaluwarsa. Salin ulang anon public key (bukan service_role) dari Supabase → Project Settings → API, lalu tempel di Pengaturan → Backend Data.')
  }
  if (s.includes('invalid url') || s.includes('supabaseurl is required')) {
    return new Error('Periksa URL dan anon key — URL proyek tidak valid. Salin Project URL dari Supabase → Project Settings → API. Formatnya https://xxxx.supabase.co.')
  }
  if (s.includes('failed to fetch') || s.includes('networkerror') || s.includes('network request failed') || s.includes('econnrefused') || s.includes('enotfound') || s.includes('fetch failed') || s.includes('load failed') || s.includes('aborterror') || s.includes('timed out') || s.includes('timeout')) {
    return new Error('Periksa koneksi internet — tidak bisa terhubung ke Supabase. Pastikan perangkat online dan URL proyek benar (https://xxxx.supabase.co). Di perangkat lain, URL + anon key yang sama harus diisi dan backend Supabase dipilih, karena pengaturan backend tersimpan per perangkat.')
  }
  if (status >= 500 || s.includes('service unavailable') || s.includes('bad gateway') || s.includes('gateway timeout')) {
    return new Error('Periksa koneksi internet — server Supabase sedang tidak bisa dijangkau' + (status ? ' (HTTP ' + status + ')' : '') + '. Periksa status project di dashboard Supabase (project gratis bisa berstatus paused), lalu coba lagi.')
  }
  const kode = code && !msg.includes(code) ? ' (kode ' + code + ')' : ''
  return new Error('Kesalahan Supabase belum dikenali: ' + msg + kode)
}

// Nama lama (dipakai tes lama / pemanggil luar) — alias klasifikasi umum.
export const klasifikasiGagalTes = klasifikasiErrorSupabase

export const supabaseAdapter = {
  id: 'supabase',
  label: 'Supabase',
  pull,
  push,
  test,
}

export default supabaseAdapter
