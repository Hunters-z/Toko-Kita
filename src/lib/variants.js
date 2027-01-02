// Varian produk nyata (ukuran/warna/dll) — satu sumber kebenaran untuk
// Inventaris, Kasir (POS), toko online, retur, sewa, dan pesanan online.
//
// Bentuk varian di produk: p.variants = [{ id, name, sku, price, buyPrice?, stock }]
// - price = harga jual varian (sebelum diskon % produk, pola effPrice).
// - buyPrice opsional (fallback HPP varian); kosong = tidak disimpan.
// - stock = stok varian itu sendiri. Bila produk punya varian, stok total
//   produk (p.stock) SELALU gabungan stok varian — dijaga di sini +
//   stock.js applyStockChanges + migrate() di store.js.
// Produk lama tanpa variants (atau variants kosong/rusak) berjalan persis
// seperti sebelumnya: stok & harga dari field produk.

const num = v => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

// Produk Cafe/Restaurant buatan sendiri tanpa stok inventory
// (2027-01-02): penanda eksplisit trackStock:false (stockMode
// 'tanpa-stok' untuk keterbacaan data/GAS). Data lama tanpa penanda
// ini SELALU berstok seperti sebelumnya. Produk tanpa stok tetap
// punya harga jual + modal/HPP per porsi (modalPerPorsi, disinkronkan
// ke buyPrice) yang di-snapshot ke transaksi, tetapi stoknya tidak
// pernah dicek/dikurangi/dinegatifkan dan tidak masuk opname.
export const tanpaStok = p => p?.trackStock === false || p?.stockMode === 'tanpa-stok'
export const modalPerPorsi = (p, variant) => {
  const v = variant && typeof variant === 'object' ? variant : variantById(p, variant)
  const dariVarian = Math.max(0, num(v?.modalPerPorsi ?? v?.buyPrice))
  if (dariVarian > 0) return dariVarian
  return Math.max(0, num(p?.modalPerPorsi ?? p?.buyPrice ?? p?.cost))
}

// Bersihkan daftar varian mentah (form / restore JSON).
// Baris tanpa nama dibuang; id kosong/ganda diberi id turunan yang stabil
// per posisi supaya baris keranjang lama tidak tertukar diam-diam.
// fallbackPrice dipakai bila harga varian kosong (harga produk).
export function normalizeVariants(raw, fallbackPrice = 0) {
  if (!Array.isArray(raw)) return []
  const seen = new Set()
  const out = []
  raw.forEach((v, i) => {
    if (!v || typeof v !== 'object') return
    const name = String(v.name || '').trim()
    if (!name) return
    let id = String(v.id || '').trim() || `var-${i + 1}`
    if (seen.has(id)) id = `${id}-${i + 1}`
    seen.add(id)
    const price = v.price === '' || v.price == null ? Math.max(0, num(fallbackPrice)) : Math.max(0, num(v.price))
    const buyPrice = Math.max(0, num(v.buyPrice))
    out.push({
      id,
      name,
      ...(String(v.sku || '').trim() ? { sku: String(v.sku).trim() } : {}),
      price,
      ...(buyPrice > 0 ? { buyPrice } : {}),
      ...(num(v.modalPerPorsi) > 0 ? { modalPerPorsi: num(v.modalPerPorsi) } : {}),
      stock: Math.max(0, Math.floor(num(v.stock))),
      ...(Math.floor(num(v.damagedStock)) > 0 ? { damagedStock: Math.floor(num(v.damagedStock)) } : {}),
      ...(v.damagedBranchStock && typeof v.damagedBranchStock==='object' ? { damagedBranchStock: v.damagedBranchStock } : {}),
      ...(v.branchStock && typeof v.branchStock==='object' ? { branchStock: v.branchStock } : {}),
    })
  })
  return out
}

export const hasVariants = p => Array.isArray(p?.variants) && normalizeVariants(p.variants, p?.price).length > 0

export const variantsOf = p => (Array.isArray(p?.variants) ? normalizeVariants(p.variants, p?.price) : [])

export const variantById = (p, variantId) =>
  variantId ? variantsOf(p).find(v => v.id === variantId) || null : null

// Stok total produk: gabungan varian bila ada, selain itu p.stock lama.
export function productStock(p) {
  const vs = variantsOf(p)
  if (vs.length) return vs.reduce((s, v) => s + v.stock, 0)
  return Math.max(0, num(p?.stock))
}

// Stok rusak/cacat terpisah: tidak pernah masuk stok jual/etalase/POS.
export function damagedStockOf(p) {
  const vs = variantsOf(p)
  if (vs.length) return vs.reduce((s, v) => s + Math.max(0, Math.floor(num(v.damagedStock))), 0)
  return Math.max(0, Math.floor(num(p?.damagedStock)))
}

// Stok yang bisa dijual untuk satu pilihan: varian terpilih, atau total.
export function stockFor(p, variantId) {
  const vs = variantsOf(p)
  if (!vs.length) return Math.max(0, num(p?.stock))
  const v = vs.find(x => x.id === variantId)
  return v ? v.stock : 0
}

// Harga dasar (sebelum diskon produk) pilihan ini.
export function basePriceFor(p, variant) {
  const v = variant && typeof variant === 'object' ? variant : variantById(p, variant)
  if (v && v.price != null && v.price !== '') return Math.max(0, num(v.price))
  return Math.max(0, num(p?.price))
}

// Harga efektif pilihan ini: harga varian dikurangi diskon % produk
// (pola effPrice lama untuk produk tanpa varian tidak berubah).
export function effPriceFor(p, variant) {
  return Math.round(basePriceFor(p, variant) * (1 - (num(p?.discount) || 0) / 100))
}

// Rentang harga efektif varian { min, max } atau null bila tanpa varian.
export function variantPriceRange(p) {
  const vs = variantsOf(p)
  if (!vs.length) return null
  const prices = vs.map(v => effPriceFor(p, v))
  return { min: Math.min(...prices), max: Math.max(...prices) }
}

// Kunci baris keranjang: varian berbeda = baris berbeda.
export const cartLineKey = (productId, variantId) => `${productId}::${variantId || ''}`

// Terapkan delta stok ke varian produk. Mengembalikan { variants, stock,
// effective } — effective = delta yang benar-benar terjadi setelah clamp 0.
// - variantId terisi & ketemu: hanya varian itu yang berubah.
// - variantId terisi tapi tidak ketemu: tidak ada yang berubah (effective 0)
//   supaya penjualan varian yang sudah dihapus tidak mengurangi varian lain.
// - tanpa variantId (jalur lama: pembelian/opname/komponen paket): keluar
//   FIFO dari varian pertama yang berisi, masuk ke varian pertama — total
//   tetap sama dengan gabungan varian, tidak pernah desinkron.
export function applyVariantDelta(product, variantId, delta) {
  const vs = variantsOf(product)
  const d = Math.trunc(num(delta))
  if (!vs.length || !d) return { variants: vs, stock: productStock(product), effective: 0 }
  const next = vs.map(v => ({ ...v }))
  let effective = 0
  if (variantId) {
    const v = next.find(x => x.id === variantId)
    if (!v) return { variants: vs, stock: productStock(product), effective: 0 }
    const before = v.stock
    v.stock = Math.max(0, v.stock + d)
    effective = v.stock - before
  } else if (d > 0) {
    next[0].stock += d
    effective = d
  } else {
    let sisa = -d
    for (const v of next) {
      if (!sisa) break
      const ambil = Math.min(v.stock, sisa)
      v.stock -= ambil
      sisa -= ambil
      effective -= ambil
    }
  }
  return { variants: next, stock: next.reduce((s, v) => s + v.stock, 0), effective }
}

// Nama tampil satu baris: "Kaos Polos — Ukuran M" (tanpa varian = nama saja).
export const lineName = (name, variantName) => (variantName ? `${name} — ${variantName}` : name)
