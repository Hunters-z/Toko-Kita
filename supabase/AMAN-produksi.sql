-- ============================================================================
-- Toko-Kita — SKEMA C (satu-satunya skema Supabase, produksi aman)
-- ============================================================================
-- Urutan WAJIB (jangan dibalik, aplikasi berhenti sinkron di tengah):
--   1. Supabase Dashboard → Project Settings → API Keys → salin
--      secret key (pengganti service_role di dashboard baru; RAHASIA —
--      jangan tempel di chat/kode/browser). Publishable key tidak dipakai.
--   2. Vercel → project Toko-Kita → Settings → Environment Variables
--      (Production): tambah SUPABASE_SERVICE_ROLE_KEY = secret key itu,
--      TANPA awalan VITE_. SUPABASE_URL tetap. Lalu Redeploy.
--      Publishable key lama di Vercel boleh dihapus SESUDAH langkah 3 lulus.
--   3. Tes login portal + sinkron sekali (harus berhasil).
--   4. Baru jalankan SELURUH file ini di Supabase → SQL Editor → Run.
--      (Tombol "Salin SQL skema C" di Pengaturan admin menyalin file ini.)
--   5. Tes lagi login + sinkron + etalase publik.
-- Sesudah ini publishable/anon key TIDAK bisa membaca/menulis tabel
-- langsung sama sekali (RLS aktif, nol policy, grant dicabut) —
-- satu-satunya jalan masuk adalah proxy server api/cloud.js dengan
-- secret key di env server. Tidak ada skema lain.
-- ============================================================================

create table if not exists public.toko_kita_kv (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.toko_kita_kv enable row level security;
alter table public.toko_kita_kv force row level security;

-- Hapus semua policy lama apa pun namanya (deny-all: nol policy).
do $$
declare p record;
begin
  for p in select policyname from pg_policies
           where schemaname = 'public' and tablename = 'toko_kita_kv'
  loop
    execute format('drop policy if exists %I on public.toko_kita_kv', p.policyname);
  end loop;
end $$;

-- Cabut hak tabel dari peran publik. Secret key server melewati RLS dan
-- tetap bisa akses dari server; anon/authenticated ditolak total.
revoke all on public.toko_kita_kv from anon;
revoke all on public.toko_kita_kv from authenticated;
revoke all on public.toko_kita_kv from public;

-- Tabel allowlist lama (bila pernah dibuat) juga dikunci.
do $$
begin
  if exists (select 1 from pg_tables where schemaname='public' and tablename='toko_kita_admins') then
    execute 'alter table public.toko_kita_admins enable row level security';
    execute 'revoke all on public.toko_kita_admins from anon';
    execute 'revoke all on public.toko_kita_admins from authenticated';
    execute 'revoke all on public.toko_kita_admins from public';
  end if;
end $$;
