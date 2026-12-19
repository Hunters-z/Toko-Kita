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

## Skala sudut (radius) — 2026-12-19
Satu skala untuk semua kotak, supaya sudut tidak campur aduk:
- **8px (`rounded-lg`)** — kontrol: tombol, input, select, textarea, badge, chip aksi/filter.
- **12px (`rounded-xl`)** — wadah: kartu, dialog, alert, popover, panel.
- **6px (`rounded-md`)** — item di dalam wadah berpadding (item dropdown/select, thumbnail kecil).
- **10px** — segmented/tabs (luar 10px, tombol aktif 6px, konsentris dengan padding 4px).
- **`rounded-full`** hanya untuk avatar, titik status, switch, dock navigasi melayang, dan tombol ikon lingkaran.
Jangan pakai `rounded-2xl/3xl/[20px]` untuk kartu dan jangan `rounded-full`
untuk tombol teks — itu yang membuat sudut terlihat tidak cocok.

## Kartu pas isi — 2026-12-19
Grid berisi kartu yang isinya tidak sama panjang memakai `items-start`,
supaya kartu setinggi isinya dan tidak menyisakan ruang kosong besar di
bawah (Dashboard grafik/stok pantauan, Kampanye, statistik Marketing).
Pengaturan Website online memakai kolom mengalir (`columns-2` +
`break-inside-avoid`) supaya kartu pendek langsung diikuti kartu
berikutnya tanpa menunggu kartu panjang di baris yang sama. Kartu statistik sebaris yang memang satu keluarga
(Mini/Stat dashboard) tetap sama tinggi.
