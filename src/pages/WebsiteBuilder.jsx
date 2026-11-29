import React, { useState, useEffect } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { getWebsiteSettings, saveWebsiteSettings } from '../lib/websiteSettings';
import { loadDB } from '../lib/store.js';
import { Globe, Settings, Save, Truck, Star, Search, Megaphone, Plus, Trash2 } from 'lucide-react';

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

  const set = patch => setData({ ...data, ...patch });

  const handleSave = () => {
    saveWebsiteSettings(data);
    setSavedMsg('Perubahan website tersimpan dan langsung dipakai di toko online (/belanja).');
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

  const featuredCount = (data.featuredProductIds || []).length;

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Website & Online Store</h1>
        <p className="text-sm text-muted-foreground">Atur konten toko online. Semua perubahan tersimpan di pengaturan website dan langsung dipakai di halaman /belanja. Semuanya lewat formulir di bawah ini.</p>
      </div>

      {savedMsg && <div className="card p-3 text-sm text-green-700 bg-green-50 border-green-200">{savedMsg}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Hero */}
        <Card className="card">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2"><Globe className="w-4 h-4" /> Hero (bagian atas toko)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase">Judul hero</label>
              <Input value={data.heroTitle} onChange={e => set({ heroTitle: e.target.value })} className="inp" placeholder="cth: Belanja kebutuhan harian, harga bersahabat" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase">Subjudul hero</label>
              <Input value={data.heroSubtitle} onChange={e => set({ heroSubtitle: e.target.value })} className="inp" placeholder="cth: Belanja kebutuhan harian jadi lebih gampang." />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase">Gambar hero (URL gambar)</label>
              <Input value={data.heroImageUrl} onChange={e => set({ heroImageUrl: e.target.value })} className="inp" placeholder="https://…" />
              <p className="text-xs text-muted-foreground">Tempel alamat (URL) gambar yang sudah diunggah di internet. Kosongkan bila tidak pakai gambar.</p>
            </div>
          </CardContent>
        </Card>

        {/* Banner promo */}
        <Card className="card">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2"><Megaphone className="w-4 h-4" /> Banner promo</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase">Teks banner promo</label>
              <Input value={data.promoBanner} onChange={e => set({ promoBanner: e.target.value })} className="inp" placeholder="cth: Diskon 10% untuk semua kopi minggu ini" />
            </div>
            <label className="flex items-center justify-between py-2 border-t">
              <span className="text-sm font-medium">Tampilkan banner promo di toko</span>
              <input type="checkbox" checked={!!data.promoBannerActive} onChange={e => set({ promoBannerActive: e.target.checked })} className="w-5 h-5" />
            </label>
            <p className="text-xs text-muted-foreground">Banner hanya tampil bila teks terisi dan toggle ini aktif.</p>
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
              <label className="text-xs font-semibold text-muted-foreground uppercase">Nama toko</label>
              <Input value={data.storeName} onChange={e => set({ storeName: e.target.value })} className="inp" placeholder="cth: Toko Kita" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase">Nomor WhatsApp toko</label>
              <Input value={data.contactPhone} onChange={e => set({ contactPhone: e.target.value })} className="inp" placeholder="08xx…" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase">Jam buka</label>
              <Input value={data.openingHours} onChange={e => set({ openingHours: e.target.value })} className="inp" placeholder="cth: Senin–Sabtu 08.00–21.00" />
            </div>
            <div className="flex items-center justify-between py-2 border-t">
              <label className="text-sm font-medium">Toko Online Aktif</label>
              <input type="checkbox" checked={!!data.isOnlineStoreActive} onChange={e => set({ isOnlineStoreActive: e.target.checked })} className="w-5 h-5" />
            </div>
            {!data.isOnlineStoreActive && <p className="text-xs text-amber-700">Toko nonaktif: pengunjung /belanja melihat pemberitahuan toko tutup dan tidak bisa checkout.</p>}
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
                <div key={c.id} className="flex items-center justify-between p-2 bg-gray-50 rounded-lg border text-sm">
                  <span className="font-medium">{c.name}</span>
                  <span className="flex items-center gap-3">
                    <span>Rp{(c.cost || 0).toLocaleString('id-ID')}</span>
                    <Button variant="ghost" size="icon" onClick={() => removeCourier(c.id)} className="h-7 w-7 text-red-500" title="Hapus kurir"><Trash2 className="w-4 h-4" /></Button>
                  </span>
                </div>
              ))}
            <div className="flex gap-2 pt-1">
              <Input placeholder="Nama kurir (cth: JNE Reguler)" value={courierName} onChange={e => setCourierName(e.target.value)} className="inp" />
              <Input type="number" min="0" placeholder="Tarif (Rp)" value={courierCost} onChange={e => setCourierCost(e.target.value)} className="inp w-32" />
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
              <label className="text-xs font-semibold text-muted-foreground uppercase">Judul halaman</label>
              <Input value={data.seoTitle} onChange={e => set({ seoTitle: e.target.value })} className="inp" placeholder="cth: Toko Kita — Belanja Kebutuhan Harian" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase">Deskripsi halaman</label>
              <Input value={data.seoDescription} onChange={e => set({ seoDescription: e.target.value })} className="inp" placeholder="cth: Toko kelontong online: sembako, kopi, dan kebutuhan harian." />
            </div>
            <p className="text-xs text-muted-foreground">Judul halaman dipakai sebagai judul tab browser toko online. Deskripsi disimpan untuk dipakai saat toko dibagikan / diindeks.</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={handleSave} className="btn-primary"><Save className="w-4 h-4 mr-2" /> Simpan Perubahan Website</Button>
        {savedMsg && <span className="text-sm text-green-700">{savedMsg}</span>}
      </div>

      {/* Preview */}
      <Card className="card border-dashed">
        <CardHeader><CardTitle className="text-base">Preview singkat</CardTitle></CardHeader>
        <CardContent className="p-8 text-center border rounded-xl bg-gray-50">
          {data.heroImageUrl && <img src={data.heroImageUrl} alt="" className="max-h-40 mx-auto mb-4 rounded-lg object-cover" onError={e => { e.currentTarget.style.display = 'none'; }} />}
          <h1 className="text-3xl font-bold text-primary">{data.heroTitle || data.storeName || 'Toko Kita'}</h1>
          <p className="text-muted-foreground mt-2">{data.heroSubtitle}</p>
          {data.promoBannerActive && data.promoBanner && <p className="mt-4 inline-block bg-amber-100 text-amber-800 text-sm font-semibold px-3 py-1 rounded-full">{data.promoBanner}</p>}
          <div className="mt-6 text-sm text-muted-foreground">
            {data.contactPhone ? `WhatsApp: ${data.contactPhone}` : 'Nomor WhatsApp belum diisi'}
            {data.openingHours ? ` · ${data.openingHours}` : ''}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
