-- Toko Kita — skema MySQL untuk server API tipis (server/index.js)
--
-- Satu tabel key-value: SELURUH objek DB toko disimpan sebagai SATU baris
-- JSON dengan key = 'toko_kita_db_v1' (sama dengan key localStorage di
-- src/lib/store.js). Tidak ada tabel per entitas — sinkronisasi dilakukan
-- dengan mengganti isi baris ini secara utuh.
--
-- Cara menjalankan (dari folder server/ ini):
--   mysql -u <user> -p <nama_database> < schema.sql
--
-- Contoh:
--   mysql -u toko_kita -p toko_kita < schema.sql
--
-- Atau langsung dari dalam mysql:
--   USE toko_kita;
--   SOURCE schema.sql;

CREATE TABLE IF NOT EXISTS kv_store (
  `key` VARCHAR(191) PRIMARY KEY,
  data JSON NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
