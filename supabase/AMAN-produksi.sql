-- ============================================================================
-- Toko-Kita — SKEMA C (PRODUKSI AMAN, rekomendasi untuk data perusahaan)
-- ============================================================================
-- Urutan WAJIB (jangan dibalik, aplikasi berhenti sinkron di tengah):
--   1. Supabase Dashboard → Project Settings → API Keys → salin
--      service_role key (RAHASIA — jangan tempel di chat/kode/browser).
--   2. Vercel → project Toko-Kita → Settings → Environment Variables
--      (Production): tambah SUPABASE_SERVICE_ROLE_KEY = key itu,
--      TANPA awalan VITE_. SUPABASE_URL tetap. Lalu Redeploy.
--   3. Tes login portal + sinkron sekali (harus berhasil).
--   4. Baru jalankan SELURUH file ini di Supabase → SQL Editor → Run.
--   5. Tes lagi login + sinkron + etalase publik.
-- Sesudah ini anon key TIDAK bisa membaca/menulis tabel langsung sama
-- sekali (RLS aktif, nol policy, grant dicabut) — satu-satunya jalan
-- masuk adalah proxy server api/cloud.js dengan service_role.
-- Blok A (anon terbuka) dan B (auth allowlist) keduanya dimatikan.
-- ============================================================================

create table if not exists public.toko_kita_kv (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.toko_kita_kv enable row level security;
alter table public.toko_kita_kv force row level security;

-- Hapus semua policy lama (blok A/B) apa pun namanya.
do $$
declare p record;
begin
  for p in select policyname from pg_policies
           where schemaname = 'public' and tablename = 'toko_kita_kv'
  loop
    execute format('drop policy if exists %I on public.toko_kita_kv', p.policyname);
  end loop;
end $$;

-- Cabut hak tabel dari peran publik. service_role melewati RLS dan
-- tetap bisa akses dari server; anon/authenticated ditolak total.
revoke all on public.toko_kita_kv from anon;
revoke all on public.toko_kita_kv from authenticated;
revoke all on public.toko_kita_kv from public;

-- Allowlist blok B (bila pernah dibuat) juga dikunci.
do $$
begin
  if exists (select 1 from pg_tables where schemaname='public' and tablename='toko_kita_admins') then
    execute 'alter table public.toko_kita_admins enable row level security';
    execute 'revoke all on public.toko_kita_admins from anon';
    execute 'revoke all on public.toko_kita_admins from authenticated';
    execute 'revoke all on public.toko_kita_admins from public';
  end if;
end $$;
