-- ============================================================================
-- Toko Kita — Skema Supabase: penyimpanan database toko (satu baris key-value)
-- ============================================================================
--
-- CARA MENJALANKAN FILE INI:
--   1. Buka dashboard Supabase project kamu → menu "SQL Editor".
--   2. Klik "New query", tempel SELURUH isi file ini, lalu klik "Run".
--   3. Periksa hasilnya: tabel toko_kita_kv terbentuk, RLS aktif, dan
--      TIDAK ADA kebijakan (policy) yang dibuat — itu disengaja, baca di bawah.
--   4. Pilih SATU blok kebijakan di bawah (A atau B), hapus tanda komentarnya,
--      dan jalankan sebagai query terpisah. Tanpa langkah ini, anon TIDAK
--      BISA membaca/menulis apa pun (RLS aktif tanpa policy = semua ditolak).
--
-- CARA KERJA:
--   Adapter (src/lib/adapters/supabase.js) menyimpan SELURUH database toko
--   — satu objek JSON yang sama dengan localStorage key 'toko_kita_db_v1' —
--   ke satu baris tabel ini:
--     key        : 'toko_kita_db_v1'  (selalu baris ini saja)
--     value      : kolom jsonb berisi objek DB utuh
--     updated_at : terakhir kali push dilakukan
--
-- ============================================================================

create table if not exists public.toko_kita_kv (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.toko_kita_kv enable row level security;

-- ============================================================================
-- PENTING: file ini TIDAK mengaktifkan kebijakan (policy) apa pun.
-- Dengan RLS aktif dan tanpa policy, peran anon (dan authenticated) TIDAK
-- BISA membaca atau menulis tabel ini sama sekali — semua query ditolak.
-- Itu default yang aman. Aktifkan HANYA SATU blok di bawah ini, sesuai
-- kebutuhanmu. Jangan aktifkan keduanya sekaligus.
-- ============================================================================

-- ============================================================================
-- (A) DEV TERBUKA — hanya untuk pengembangan / pemakaian lokal
-- ============================================================================
-- ⚠️  PERINGATAN BESAR — BACA DULU SEBELUM MENGAKTIFKAN BLOK INI:
--     Kebijakan ini mengizinkan SIAPA PUN yang memegang URL project + anon
--     key Supabase kamu untuk MEMBACA dan MENULIS SEMUA data toko di tabel
--     ini — produk, transaksi, pelanggan, pegawai (termasuk PIN), dan
--     pengaturan toko — tanpa login apa pun. Anon key memang dirancang untuk
--     dilihat publik (ada di kode frontend), jadi kebijakan inilah satu-satunya
--     yang menahan akses — dan kebijakan ini membukanya lebar-lebar.
--     Pakai HANYA untuk dev/lokal atau data toko yang tidak sensitif.
--     JANGAN aktifkan di project produksi dengan data toko sungguhan.
--
-- Cara mengaktifkan: hapus "/*" dan "*/" pembungkus blok di bawah ini,
-- lalu jalankan sebagai query terpisah di SQL Editor.
--
-- /*
-- create policy "dev: anon boleh baca semua"
--   on public.toko_kita_kv for select
--   to anon
--   using (true);
--
-- create policy "dev: anon boleh tulis semua"
--   on public.toko_kita_kv for all
--   to anon
--   using (true)
--   with check (true);
-- */

-- ============================================================================
-- (B) AUTH-WAJIB — REKOMENDASI PRODUKSI
-- ============================================================================
-- Hanya pengguna yang sudah login (punya sesi Supabase Auth, misalnya
-- lewat email/password atau magic link) yang boleh membaca dan menulis
-- tabel ini. Pengguna anonim (tanpa login) tetap ditolak.
-- Ini rekomendasi untuk toko sungguhan, TAPI perhatikan: aplikasi Toko Kita
-- saat ini BELUM punya alur login Supabase Auth — jadi kalau kamu memilih
-- blok ini, kamu juga harus menambahkan login (Supabase Auth) ke aplikasi
-- terlebih dahulu, kalau tidak adapter akan selalu gagal (RLS menolak anon).
--
-- Cara mengaktifkan: hapus "/*" dan "*/" pembungkus blok di bawah ini,
-- lalu jalankan sebagai query terpisah di SQL Editor.
--
-- /*
-- create policy "auth: pengguna login boleh baca"
--   on public.toko_kita_kv for select
--   to authenticated
--   using (auth.uid() is not null);
--
-- create policy "auth: pengguna login boleh tulis"
--   on public.toko_kita_kv for all
--   to authenticated
--   using (auth.uid() is not null)
--   with check (auth.uid() is not null);
-- */
