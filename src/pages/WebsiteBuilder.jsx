import React, { useState, useEffect } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { getWebsiteSettings, saveWebsiteSettings, safeBannerUrl, MAX_PROMO_BANNERS } from '../lib/websiteSettings';
import { loadDB } from '../lib/store.js';
import { getAdminSession } from '../lib/session.js';
import { Globe, Settings, Save, Truck, Star, Search, Megaphone, Plus, Trash2, ArrowUp, ArrowDown, Images, Upload, Palette } from 'lucide-react';
import { processProductPhotoFile } from '../lib/productPhoto.js';

export default function WebsiteBuilder() {
  const [data, setData] = useState(null);
  const [products, setProducts] = useState([]);
  const [savedMsg, setSavedMsg] = useState('');
  const [courierName, setCourierName] = useState('');
  const [courierCost, setCourierCost] = useState('');

  useEffect(() => {
    setData(getWebsiteSettings());
    setProducts(loadDB().products || []);
  }, []);

  if (!data) return <div className="p-6 text-muted-foreground text-sm">Memuat pengaturan website…</div>;

  // Hanya admin yang boleh mengubah pengaturan website (termasuk banner
  // promo): matriks hak akses memberi manajer hak "lihat" modul outlet,
  // bukan "ubah" — tanpa gerbang ini sesi karyawan yang lolos rute bisa
  // ikut menyimpan (temuan audit toko-banner-1).
  if (!getAdminSession(loadDB())) {
    return (
      <div className="p-6 space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Website & Online Store</h1>
        <p className="text-sm text-muted-foreground">Pengaturan website hanya bisa diubah oleh admin. Masuk sebagai admin untuk mengatur hero, banner promo, dan konten toko online.</p>
      </div>
    );
  }

  const set = patch => setData({ ...data, ...patch });

  const handleSave = () => {
    saveWebsiteSettings(data);
    setSavedMsg('Perubahan website tersimpan dan langsung dipakai di toko online (/).');
    setTimeout(() => setSavedMsg(''), 4000);
  };

  const addCourier = () => {
    const name = courierName.trim();
    const cost = Math.max(0, Number(courierCost) || 0);
    if (!name) return;
    set({ couriers: [...(data.couriers || []), { id: `kurir-${Date.now()}`, name, cost }] });
    setCourierName('');
    setCourierCost('');
  };

  const removeCourier = id => set({ couriers: (data.couriers || []).filter(c => c.id !== id) });

  const toggleFeatured = id => {
    const list = data.featuredProductIds || [];
    set({ featuredProductIds: list.includes(id) ? list.filter(x => x !== id) : [...list, id] });
  };

  const uploadHero = async e => { const f=e.target.files?.[0]; e.target.value=''; if(!f) return; try{ set({heroImageData: await processProductPhotoFile(f)}); }catch(err){ alert(err.message); } };
  const uploadBanner = async (id,e) => { const f=e.target.files?.[0]; e.target.value=''; if(!f) return; try{ updateBanner(id,{imageUrl: await processProductPhotoFile(f)}); }catch(err){ alert(err.message); } };
  const featuredCount = (data.featuredProductIds || []).length;

  // Banner promo carousel (2026-12-13): daftar banner geser di atas katalog
  // toko online. Urutan daftar = urutan tampil (sortOrder ditulis ulang
  // mengikuti posisi tiap kali daftar berubah). Tersimpan bersama pengaturan
  // website lain lewat tombol Simpan di bawah — jalur simpan yang sama.
  const banners = data.promoBanners || [];
  const setBanners = list => set({ promoBanners: list.map((b, i) => ({ ...b, sortOrder: i })) });
  const addBanner = () => setBanners([...banners, {
    id: `banner-${Date.now()}`,
    imageUrl: '', title: '', subtitle: '', buttonText: '', linkUrl: '', active: true,
  }]);
  const updateBanner = (id, patch) => setBanners(banners.map(b => (b.id === id ? { ...b, ...patch } : b)));
  const removeBanner = id => setBanners(banners.filter(b => b.id !== id));
  const moveBanner = (id, dir) => {
    const i = banners.findIndex(b => b.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= banners.length) return;
    const next = [...banners];
    [next[i], next[j]] = [next[j], next[i]];
    setBanners(next);
  };

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Website & Online Store</h1>
        <p className="text-sm text-muted-foreground">Atur konten toko online. Semua perubahan tersimpan di pengaturan website dan langsung dipakai di halaman /. Semuanya lewat formulir di bawah ini.</p>
      </div>

      {savedMsg && <div className="card p-3 text-sm text-emerald-700 bg-emerald-50 border-emerald-200">{savedMsg}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Hero */}
        <Card className="card">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2"><Globe className="w-4 h-4" /> Hero (bagian atas toko)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1">
              <label className="form-label block">Judul hero</label>
              <Input value={data.heroTitle} onChange={e => set({ heroTitle: e.target.value })} placeholder="cth: Belanja kebutuhan harian, harga bersahabat" />
            </div>
            <div className="space-y-1">
              <label className="form-label block">Subjudul hero</label>
              <Input value={data.heroSubtitle} onChange={e => set({ heroSubtitle: e.target.value })} placeholder="cth: Belanja kebutuhan harian jadi lebih gampang" />
            </div>
            <div className="space-y-1">
              <label className="form-label block">Badge kecil di atas judul</label>
              <Input value={data.heroBadge||''} onChange={e=>set({heroBadge:e.target.value})} placeholder="cth: TOKO ONLINE · BUKA SETIAP HARI" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><label className="form-label block">Teks tombol hero</label><Input value={data.heroButtonText||''} onChange={e=>set({heroButtonText:e.target.value})} placeholder="Lihat Produk" /></div>
              <div className="space-y-1"><label className="form-label block">Link tombol</label><Input value={data.heroButtonLink||'#katalog'} onChange={e=>set({heroButtonLink:e.target.value})} placeholder="#katalog" /></div>
            </div>
            <div className="space-y-2">
              <label className="form-label block">Gambar hero</label>
              {(data.heroImageData||data.heroImageUrl) && <img src={data.heroImageData||data.heroImageUrl} alt="" className="h-36 w-full rounded-xl object-cover" />}
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed px-3 py-3 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-900">
                <Upload className="h-4 w-4" /> Unggah gambar dari perangkat
                <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={uploadHero} />
              </label>
              {data.heroImageData && <Button variant="outline" size="sm" onClick={()=>set({heroImageData:''})}>Hapus gambar unggahan</Button>}
              <Input value={data.heroImageUrl} onChange={e => set({ heroImageUrl: e.target.value })} placeholder="atau tempel URL gambar https://…" />
              <p className="text-xs text-muted-foreground">Unggahan otomatis dikecilkan. Bila kosong, gambar produk unggulan tampil normal di kanan.</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><label className="form-label block">Posisi gambar</label>
                <select className="h-10 w-full rounded-md border bg-transparent px-2 text-sm" value={data.heroImageMode||'right'} onChange={e=>set({heroImageMode:e.target.value})}>
                  <option value="right">Di kanan teks</option><option value="background">Latar belakang hero</option><option value="hidden">Sembunyikan gambar</option>
                </select></div>
              <div className="space-y-1"><label className="form-label block">Rata teks</label>
                <select className="h-10 w-full rounded-md border bg-transparent px-2 text-sm" value={data.heroAlign||'left'} onChange={e=>set({heroAlign:e.target.value})}>
                  <option value="left">Kiri</option><option value="center">Tengah</option>
                </select></div>
            </div>
            <div className="space-y-2">
              <label className="form-label flex items-center gap-2"><Palette className="h-4 w-4" /> Warna hero</label>
              {[['heroBgColor','Latar hero'],['heroAccentColor','Tombol & aksen'],['heroTextColor','Teks hero']].map(([k,label])=>(
                <div key={k} className="flex items-center gap-3">
                  <input type="color" value={data[k]||'#000000'} onChange={e=>set({[k]:e.target.value})} className="h-9 w-12 cursor-pointer rounded border bg-transparent" aria-label={label} />
                  <span className="flex-1 text-sm">{label}</span>
                  <Input value={data[k]||''} onChange={e=>set({[k]:e.target.value})} className="w-28 font-mono text-xs" />
                </div>
              ))}
              <div className="flex flex-wrap gap-2 pt-1">
                {[['Abu muda biru','#f4f6f8','#2563eb','#1e293b'],['Putih bersih','#ffffff','#2563eb','#1e293b'],['Abu biru muda','#eef2f7','#2563eb','#172554'],['Hijau muda','#ecfdf5','#16a34a','#14532d'],['Biru muda','#eff6ff','#2563eb','#172554']].map(([n,bg,ac,tx])=>(
                  <button key={n} type="button" onClick={()=>set({heroBgColor:bg,heroAccentColor:ac,heroTextColor:tx})} className="rounded-full border px-3 py-1.5 text-xs font-medium" style={{backgroundColor:bg,color:tx}}>{n}</button>
                ))}
              </div>
            </div>
            <label className="flex items-center justify-between py-1"><span className="text-sm">Tampilkan info pembayaran</span><input type="checkbox" checked={data.showPaymentInfo!==false} onChange={e=>set({showPaymentInfo:e.target.checked})} className="h-5 w-5" /></label>
            <label className="flex items-center justify-between py-1"><span className="text-sm">Tampilkan jumlah produk diskon</span><input type="checkbox" checked={data.showDiscountChip!==false} onChange={e=>set({showDiscountChip:e.target.checked})} className="h-5 w-5" /></label>
          </CardContent>
        </Card>

        {/* Banner promo */}
        <Card className="card">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2"><Megaphone className="w-4 h-4" /> Banner promo</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1">
              <label className="form-label block">Teks banner promo</label>
              <Input value={data.promoBanner} onChange={e => set({ promoBanner: e.target.value })} placeholder="cth: Diskon 10% untuk semua kopi minggu ini" />
            </div>
            <label className="flex items-center justify-between py-2 border-t">
              <span className="text-sm font-medium">Tampilkan banner promo di toko</span>
              <input type="checkbox" checked={!!data.promoBannerActive} onChange={e => set({ promoBannerActive: e.target.checked })} className="w-5 h-5" />
            </label>
            <p className="text-xs text-muted-foreground">Banner hanya tampil bila teks terisi dan toggle ini aktif. Ini badge promo kecil di hero; banner geser besar diatur di kartu “Banner promo geser” di bawah.</p>
          </CardContent>
        </Card>

        {/* Produk unggulan */}
        <Card className="card">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2"><Star className="w-4 h-4" /> Produk unggulan ({featuredCount} dipilih)</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground mb-3">Pilih produk dari katalog nyata. Produk yang dipilih tampil di bagian “Produk Unggulan” di toko online.</p>
            {products.length === 0 ? <p className="text-sm text-muted-foreground">Belum ada produk di katalog.</p> : (
              <div className="space-y-1 max-h-64 overflow-y-auto">
                {products.map(p => (
                  <label key={p.id} className="flex items-center gap-2 py-1.5 text-sm cursor-pointer">
                    <input type="checkbox" checked={(data.featuredProductIds || []).includes(p.id)} onChange={() => toggleFeatured(p.id)} className="w-4 h-4" />
                    <span className="flex-1">{p.name}</span>
                    <span className="text-muted-foreground text-xs">Rp{(p.price || 0).toLocaleString('id-ID')} · stok {p.stock}</span>
                  </label>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Pengaturan toko */}
        <Card className="card">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2"><Settings className="w-4 h-4" /> Pengaturan toko</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1">
              <label className="form-label block">Nama toko</label>
              <Input value={data.storeName} onChange={e => set({ storeName: e.target.value })} placeholder="cth: Toko Kita" />
            </div>
            <div className="space-y-1">
              <label className="form-label block">Nomor WhatsApp toko</label>
              <Input value={data.contactPhone} onChange={e => set({ contactPhone: e.target.value })} placeholder="08xx…" />
            </div>
            <div className="space-y-1">
              <label className="form-label block">Jam buka</label>
              <Input value={data.openingHours} onChange={e => set({ openingHours: e.target.value })} placeholder="cth: Senin–Sabtu 08.00–21.00" />
            </div>
            <div className="space-y-1">
              <label className="form-label block">Teks footer</label>
              <Input value={data.footerText||''} onChange={e=>set({footerText:e.target.value})} placeholder="cth: © 2026 Toko Kita — terima kasih sudah belanja" />
            </div>
            <div className="flex items-center justify-between py-2 border-t">
              <label className="text-sm font-medium">Toko Online Aktif</label>
              <input type="checkbox" checked={!!data.isOnlineStoreActive} onChange={e => set({ isOnlineStoreActive: e.target.checked })} className="w-5 h-5" />
            </div>
            {!data.isOnlineStoreActive && <p className="text-xs text-amber-700">Toko nonaktif: pengunjung / melihat pemberitahuan toko tutup dan tidak bisa checkout.</p>}
          </CardContent>
        </Card>

        {/* Kurir & ongkir */}
        <Card className="card">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2"><Truck className="w-4 h-4" /> Kurir & tarif ongkir</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground">Tarif diisi manual per kurir. Bukan tarif dari API kurir. Pembeli memilih kurir saat checkout dan ongkirnya ditambahkan ke total.</p>
            {(data.couriers || []).length === 0
              ? <p className="text-sm text-muted-foreground">Belum ada kurir. Tambahkan kurir di bawah ini, atau pembeli hanya bisa memilih “Ambil di toko (gratis)”.</p>
              : (data.couriers || []).map(c => (
                <div key={c.id} className="flex items-center justify-between p-2 bg-slate-50 rounded-lg border text-sm">
                  <span className="font-medium">{c.name}</span>
                  <span className="flex items-center gap-3">
                    <span>Rp{(c.cost || 0).toLocaleString('id-ID')}</span>
                    <Button variant="ghost" size="icon" onClick={() => removeCourier(c.id)} className="h-7 w-7 text-red-500" title="Hapus kurir"><Trash2 className="w-4 h-4" /></Button>
                  </span>
                </div>
              ))}
            <div className="flex gap-2 pt-1">
              <Input placeholder="Nama kurir (cth: JNE Reguler)" value={courierName} onChange={e => setCourierName(e.target.value)} />
              <Input type="number" min="0" placeholder="Tarif (Rp)" value={courierCost} onChange={e => setCourierCost(e.target.value)} className="w-32" />
              <Button variant="outline" onClick={addCourier}><Plus className="w-4 h-4 mr-1" /> Tambah</Button>
            </div>
          </CardContent>
        </Card>

        {/* SEO */}
        <Card className="card">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2"><Search className="w-4 h-4" /> SEO dasar</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1">
              <label className="form-label block">Judul halaman</label>
              <Input value={data.seoTitle} onChange={e => set({ seoTitle: e.target.value })} placeholder="cth: Toko Kita — Belanja Kebutuhan Harian" />
            </div>
            <div className="space-y-1">
              <label className="form-label block">Deskripsi halaman</label>
              <Input value={data.seoDescription} onChange={e => set({ seoDescription: e.target.value })} placeholder="cth: Toko kelontong online: sembako, kopi, dan kebutuhan harian." />
            </div>
            <p className="text-xs text-muted-foreground">Judul halaman dipakai sebagai judul tab browser toko online. Deskripsi disimpan untuk dipakai saat toko dibagikan / diindeks.</p>
          </CardContent>
        </Card>
      </div>

      {/* Banner promo geser (carousel) */}
      <Card className="card">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><Images className="w-4 h-4" /> Banner promo geser ({banners.filter(b => b.active !== false).length} aktif dari {banners.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-xs text-muted-foreground">
            Banner besar yang bergeser otomatis di atas katalog toko online. Isi judul dan/atau URL gambar, lalu klik
            “Simpan Perubahan Website” di bawah. Urutan daftar ini adalah urutan tampilnya — pakai tombol naik/turun
            untuk menggeser. Maksimal {MAX_PROMO_BANNERS} banner. Banner tanpa judul dan tanpa gambar tidak disimpan.
            URL gambar dan link harus diawali https:// atau http:// (gambar juga boleh alamat internal seperti
            /gambar/promo.jpg; link juga boleh alamat internal seperti #katalog). Tanpa banner aktif, toko tampil
            seperti biasa (hero di atas).
          </p>
          {banners.length === 0 && (
            <p className="text-sm text-muted-foreground">Belum ada banner geser. Tambahkan banner pertama di bawah ini.</p>
          )}
          {banners.map((b, i) => {
            const imageInvalid = !!b.imageUrl?.trim() && !b.imageUrl.startsWith('data:image/') && !safeBannerUrl(b.imageUrl);
            const linkInvalid = !!b.linkUrl?.trim() && !safeBannerUrl(b.linkUrl, { allowHash: true });
            return (
              <div key={b.id} className="space-y-3 rounded-xl border p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">Banner {i + 1}</span>
                  {b.title && <span className="text-sm text-muted-foreground">— {b.title}</span>}
                  <span className="ml-auto flex items-center gap-1">
                    <Button variant="ghost" size="icon" onClick={() => moveBanner(b.id, -1)} disabled={i === 0} className="h-8 w-8" title="Geser ke atas" aria-label={`Geser banner ${i + 1} ke atas`}><ArrowUp className="w-4 h-4" /></Button>
                    <Button variant="ghost" size="icon" onClick={() => moveBanner(b.id, 1)} disabled={i === banners.length - 1} className="h-8 w-8" title="Geser ke bawah" aria-label={`Geser banner ${i + 1} ke bawah`}><ArrowDown className="w-4 h-4" /></Button>
                    <Button variant="ghost" size="icon" onClick={() => removeBanner(b.id)} className="h-8 w-8 text-red-500" title="Hapus banner" aria-label={`Hapus banner ${i + 1}`}><Trash2 className="w-4 h-4" /></Button>
                  </span>
                </div>
                {b.imageUrl && !imageInvalid && (
                  <img src={b.imageUrl} alt="" className="h-28 w-full rounded-lg object-cover" onError={e => { e.currentTarget.style.display = 'none'; }} />
                )}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="form-label block">Judul banner</label>
                    <Input value={b.title || ''} onChange={e => updateBanner(b.id, { title: e.target.value })} placeholder="cth: Promo Mainan Anak" />
                  </div>
                  <div className="space-y-1">
                    <label className="form-label block">Subjudul</label>
                    <Input value={b.subtitle || ''} onChange={e => updateBanner(b.id, { subtitle: e.target.value })} placeholder="cth: Diskon pilihan minggu ini, stok terbatas" />
                  </div>
                  <div className="space-y-1">
                    <label className="form-label block">Gambar banner (URL / unggahan)</label>
                    <Input value={(b.imageUrl||'').startsWith('data:image/') ? '' : (b.imageUrl || '')} onChange={e => updateBanner(b.id, { imageUrl: e.target.value })} placeholder={(b.imageUrl||'').startsWith('data:image/') ? 'Gambar unggahan tersimpan' : 'https://…'} />
                    {imageInvalid && <p className="text-xs text-red-600">URL gambar tidak valid — harus diawali https://, http://, atau / (alamat internal). Gambar ini tidak akan ditampilkan.</p>}
                    <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-900"><Upload className="h-3.5 w-3.5" /> Unggah gambar banner<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={e=>uploadBanner(b.id,e)} /></label>
                  </div>
                  <div className="space-y-1">
                    <label className="form-label block">Link tujuan tombol</label>
                    <Input value={b.linkUrl || ''} onChange={e => updateBanner(b.id, { linkUrl: e.target.value })} placeholder="https://… atau #katalog" />
                    {linkInvalid && <p className="text-xs text-red-600">Link tidak valid — harus diawali https://, http://, / atau #. Tombol tidak akan ditampilkan.</p>}
                  </div>
                  <div className="space-y-1">
                    <label className="form-label block">Teks tombol</label>
                    <Input value={b.buttonText || ''} onChange={e => updateBanner(b.id, { buttonText: e.target.value })} placeholder="cth: Belanja Sekarang" />
                    <p className="text-xs text-muted-foreground">Tombol hanya tampil bila link tujuan terisi. Kosong = “Lihat Promo”.</p>
                  </div>
                  <label className="flex items-center justify-between gap-3 self-end py-2">
                    <span className="text-sm font-medium">Banner aktif (tampil di toko)</span>
                    <input type="checkbox" checked={b.active !== false} onChange={e => updateBanner(b.id, { active: e.target.checked })} className="w-5 h-5" />
                  </label>
                </div>
              </div>
            );
          })}
          <Button variant="outline" onClick={addBanner} disabled={banners.length >= MAX_PROMO_BANNERS}><Plus className="w-4 h-4 mr-1" /> Tambah Banner</Button>
          {banners.length >= MAX_PROMO_BANNERS && <p className="text-xs text-muted-foreground">Sudah {MAX_PROMO_BANNERS} banner (maksimal). Hapus banner lain dulu untuk menambah.</p>}
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={handleSave} className="btn-primary"><Save className="w-4 h-4 mr-2" /> Simpan Perubahan Website</Button>
        {savedMsg && <span className="text-sm text-emerald-700">{savedMsg}</span>}
      </div>

      {/* Preview */}
      <Card className="card border-dashed">
        <CardHeader><CardTitle className="text-base">Preview singkat</CardTitle></CardHeader>
        <CardContent className="p-8 text-center border rounded-xl" style={{backgroundColor:data.heroBgColor,color:data.heroTextColor}}>
          {(data.heroImageData||data.heroImageUrl) && <img src={data.heroImageData||data.heroImageUrl} alt="" className="max-h-40 mx-auto mb-4 rounded-lg object-cover" onError={e => { e.currentTarget.style.display = 'none'; }} />}
          <h1 className="text-3xl font-semibold">{data.heroTitle || data.storeName || 'Toko Kita'}</h1>
          <p className="text-muted-foreground mt-2">{data.heroSubtitle}</p>
          {data.promoBannerActive && data.promoBanner && <p className="mt-4 inline-block bg-amber-100 text-amber-800 text-sm font-semibold px-3 py-1 rounded-md">{data.promoBanner}</p>}
          {banners.filter(b => b.active !== false && (b.title || b.imageUrl)).length > 0 && (
            <div className="mx-auto mt-6 max-w-xl space-y-2 text-left">
              <p className="text-xs font-semibold text-muted-foreground">Banner geser di atas katalog (urutan tampil)</p>
              {banners.filter(b => b.active !== false && (b.title || b.imageUrl)).map((b, i) => (
                <div key={b.id} className="flex items-center gap-3 rounded-lg bg-blue-600 px-4 py-3 text-white">
                  <span className="text-xs font-semibold">{i + 1}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{b.title || '(tanpa judul — gambar saja)'}</span>
                    {b.subtitle && <span className="block truncate text-xs text-blue-100">{b.subtitle}</span>}
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className="mt-6 text-sm text-muted-foreground">
            {data.contactPhone ? `WhatsApp: ${data.contactPhone}` : 'Nomor WhatsApp belum diisi'}
            {data.openingHours ? ` · ${data.openingHours}` : ''}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
