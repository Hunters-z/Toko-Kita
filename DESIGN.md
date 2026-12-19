# DESIGN.md — Toko-Kita

## Konsep etalase: Struk Kasir (2026-12-19, skill awwwards)
Satu ide dari dunia toko sendiri: hero poster papan tinta slate dengan
display type besar (Sora), grid biru tipis, dan kartu **struk kasir**
bergerigi berisi satu produk asli (unggulan → terlaris nyata → katalog)
dengan harga kasir nyata; klik membuka Quick View. Barcode adalah garis
CSS dekoratif, bukan kode yang bisa dipindai. Layout hero: teks di kiri,
kartu struk produk di kanan — desktop dan mobile (pilihan paduka A,
struk tetap miring -2°).

- Palette: ground putih/slate-950, ink slate-950, aksen biru `#2563EB`
  (blue-600), muted slate. Mode gelap biru/slate, tidak ungu.
- Typography: Sora display, Plus Jakarta Sans body, mono untuk cap struk.
- Aturan: angka produk hanya muncul sekali (chip filter), tidak diulang
  di hero/bar sortir/judul seksi. Data selalu asli, tanpa rating karangan.
- Motion: hero + struk masuk stagger halus, mati saat reduced-motion.
- Logika cloud/POS/checkout tidak diubah demi tampilan.
