// Stok per rak: rincian stok global per rak, disimpan di produk itu sendiri.
// p.stock TETAP sumber kebenaran jumlah; p.racks = [{ name, qty }] hanya
// menunjukkan DI MANA stok itu berada. Invarian: sum(racks) == stock.
// Beda dengan lot/gudang (inventory.js): lot adalah jejak batch per gudang
// yang TIDAK ikut berubah saat jual/beli (consumeLots tidak dipanggil
// jalur mana pun); rak justru dijaga konsisten oleh applyStockChanges di
// stock.js — keluar FIFO dari rak pertama yang masih berisi, masuk ke rak
// pertama. Semua penyesuaian rak terpusat di sini + stock.js, bukan di
// tiap halaman.
export const DEFAULT_RACK_NAME = 'Rak Utama'

/** Bersihkan array rak: nama di-trim, qty bilangan bulat >= 0, nama ganda digabung. */
export function normalizeRacks(p) {
  const stock = Math.max(0, Number(p?.stock) || 0)
  const raw = Array.isArray(p?.racks) ? p.racks : []
  const byName = new Map()
  for (const r of raw) {
    const name = String(r?.name ?? '').trim()
    const qty = Math.max(0, Math.floor(Number(r?.qty) || 0))
    if (!name) continue
    byName.set(name, (byName.get(name) || 0) + qty)
  }
  if (byName.size === 0) return [{ name: DEFAULT_RACK_NAME, qty: stock }]
  return [...byName.entries()].map(([name, qty]) => ({ name, qty }))
}

/** Total unit di semua rak. */
export function rackTotal(racks) {
  return (racks || []).reduce((s, r) => s + (Number(r?.qty) || 0), 0)
}

/** Selisih rak vs stok global: 0 = konsisten; != 0 = data drift (ditampilkan, bukan disembunyikan). */
export function rackDrift(p) {
  return rackTotal(normalizeRacks(p)) - (Number(p?.stock) || 0)
}

/** Teks rincian rak: "Rak A: 10 · Rak B: 2". */
export function racksToText(racks) {
  return normalizeRacks({ racks, stock: 0 })
    .map(r => `${r.name}: ${r.qty}`)
    .join(' · ')
}

/**
 * Alokasi pengambilan stok dari rak (murni, tidak mutasi).
 * Ambil dari rak pilihan dulu, kekurangannya FIFO dari rak lain (dipakai
 * POS saat kasir memilih rak asal barang). qty = jumlah yang mau diambil
 * (> 0). Kembalikan [{ name, qty }] yang jumlahnya = min(qty, total isi
 * rak); rak kosong tidak pernah muncul di hasil.
 */
export function allocateRacks(racks, qty, preferredName) {
  const want = Math.max(0, Math.floor(Number(qty) || 0))
  if (want <= 0) return []
  const list = normalizeRacks({ racks, stock: 0 })
  const out = []
  let remain = want
  const takeFrom = (r) => {
    if (remain <= 0 || r.qty <= 0) return
    const take = Math.min(r.qty, remain)
    out.push({ name: r.name, qty: take })
    remain -= take
  }
  const pref = preferredName ? list.find(r => r.name === preferredName) : null
  if (pref) takeFrom(pref)
  for (const r of list) {
    if (remain <= 0) break
    if (pref && r.name === pref.name) continue
    takeFrom(r)
  }
  return out
}

/**
 * Terapkan alokasi bertanda ke rak (murni, tidak mutasi).
 * alloc: [{ name, qty }] — qty negatif = keluar, positif = masuk.
 * Per rak di-clamp di 0; nama rak yang tidak ada di daftar diabaikan
 * (selisihnya ditutup pemanggil lewat reconcileRacksToStock).
 */
export function applyRackAlloc(racks, alloc) {
  const list = normalizeRacks({ racks, stock: 0 }).map(r => ({ ...r }))
  for (const a of alloc || []) {
    const r = list.find(x => x.name === a?.name)
    if (!r) continue
    r.qty = Math.max(0, r.qty + (Number(a?.qty) || 0))
  }
  return list
}

/**
 * Alokasi pengembalian (retur) ke rak ASAL (murni, tidak mutasi).
 * originalAlloc: [{ name, qty }] yang diambil saat penjualan (urutan
 * pengambilan). Kembalikan qty dengan urutan yang sama — rak yang diambil
 * pertama dikembalikan pertama.
 * alreadyReturned: unit yang SUDAH dikembalikan sebelumnya dari transaksi
 * yang sama (TK1-C1-F1) — unit itu dilewati dulu dari depan alokasi asal,
 * supaya retur bertahap ke-2 dst. kembali ke rak yang benar, bukan
 * mengulang rak pertama.
 */
export function allocateReturn(originalAlloc, qty, alreadyReturned = 0) {
  const want = Math.max(0, Math.floor(Number(qty) || 0))
  let skip = Math.max(0, Math.floor(Number(alreadyReturned) || 0))
  const out = []
  let remain = want
  for (const a of originalAlloc || []) {
    if (remain <= 0) break
    let avail = Number(a?.qty) || 0
    if (skip > 0) {
      const skipped = Math.min(avail, skip)
      avail -= skipped
      skip -= skipped
    }
    if (avail <= 0) continue
    const take = Math.min(avail, remain)
    if (take > 0) out.push({ name: a.name, qty: take })
    remain -= take
  }
  return out
}

/**
 * Samakan jumlah rak dengan stok global TANPA menghilangkan pembagian rak.
 * Hanya selisihnya yang disesuaikan di rak pertama (masuk: tambah ke rak
 * pertama; keluar: kurangi FIFO dari rak pertama). Nama-nama rak dan
 * distribusi yang sudah diisi pengguna dipertahankan — tidak seperti
 * "taruh semua stok di satu rak" yang menghapus pembagian rak.
 */
export function reconcileRacksToStock(racks, stock) {
  const target = Math.max(0, Math.floor(Number(stock) || 0))
  const list = normalizeRacks({ racks, stock: target }).map(r => ({ ...r }))
  const diff = target - rackTotal(list)
  if (diff === 0) return list
  if (diff > 0) {
    list[0].qty += diff
    return list
  }
  let remain = -diff
  for (const r of list) {
    if (remain <= 0) break
    const take = Math.min(r.qty, remain)
    r.qty -= take
    remain -= take
  }
  return list
}

/**
 * Terapkan selisih stok (delta, bisa negatif) ke rak — murni, tidak mutasi.
 * Masuk (delta > 0): seluruhnya ke rak pertama. Keluar (delta < 0): FIFO,
 * kurangi dari rak pertama yang masih berisi. Bila rak kosong, dibuat
 * "Rak Utama". Bila yang harus dikurangi melebihi isi rak (tidak boleh
 * terjadi bila invarian terjaga — pemanggil memakai delta efektif setelah
 * clamp stok di 0), rak dikosongkan sampai 0.
 */
export function adjustRacksForDelta(racks, delta) {
  const d = Math.trunc(Number(delta) || 0)
  const list = normalizeRacks({ racks, stock: 0 }).map(r => ({ ...r }))
  if (d === 0) return list
  if (d > 0) {
    list[0].qty += d
    return list
  }
  let remain = -d
  for (const r of list) {
    if (remain <= 0) break
    const take = Math.min(r.qty, remain)
    r.qty -= take
    remain -= take
  }
  return list
}
