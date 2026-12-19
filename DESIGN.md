# DESIGN.md — Toko-Kita

## Konsep etalase: Hero Editorial Lengkung (2026-12-19)
Hero judul display besar di kiri, gambar lengkung (arch) di kanan berisi
unggahan/URL gambar hero atau produk asli (unggulan → terlaris nyata →
katalog) dengan chip harga nyata; klik membuka Quick View. Warna latar
hero solid bersih — tanpa gradasi/cahaya blur (ditolak paduka sebagai
AI slop), tanpa grid, tanpa kartu struk.
Warna latar/aksen/teks, badge, tombol, posisi gambar, dan rata teks diatur
admin di Pengaturan Web. Desktop dan mobile teks kiri gambar kanan.

- Palette: ground putih/slate-950, ink slate-950, aksen biru `#2563EB`
  (blue-600) bawaan, bisa diganti admin. Mode gelap biru/slate, tidak ungu.
- Typography: Sora display, Plus Jakarta Sans body.
- Aturan: angka produk hanya muncul sekali (chip filter), tidak diulang
  di hero/bar sortir/judul seksi. Data selalu asli, tanpa rating karangan.
- Motion: hero masuk halus, gambar zoom pelan saat hover, mati saat
  reduced-motion.
- Logika cloud/POS/checkout tidak diubah demi tampilan.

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
