import React, { useState, useEffect, useMemo } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { getStore, setStore, seedErpModules } from '../lib/erpModulesStore';
import { getLeads } from '../lib/crm.js';
import { Megaphone, BarChart3, Target, Plus } from 'lucide-react';
import { Badge } from '../components/ui/badge';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'

export default function Marketing() {
  const [campaigns, setCampaigns] = useState([]);
  const [leads, setLeads] = useState([]);
  const [name, setName] = useState('');
  const [channel, setChannel] = useState('WhatsApp');
  const [budget, setBudget] = useState('');

  useEffect(() => {
    seedErpModules();
    setCampaigns(getStore('tk_marketing'));
    setLeads(getLeads());
  }, []);

  // Lead dihitung dari data CRM nyata (tk_crm_leads), BUKAN diisi manual.
  // Lead yang membawa campaignId dihitung ke kampanyenya; sisanya masuk
  // hitungan total saja (lead tanpa kampanye = bukan hasil kampanye tertentu).
  const leadsByCampaign = useMemo(() => {
    const map = {};
    leads.forEach(l => {
      if (l.campaignId) map[l.campaignId] = (map[l.campaignId] || 0) + 1;
    });
    return map;
  }, [leads]);
  const totalBudget = campaigns.reduce((s, c) => s + (c.budget || 0), 0);

  const handleAdd = e => {
    e.preventDefault();
    if (!name.trim()) return;
    const newCamp = {
      id: `CAM-${Date.now().toString().slice(-4)}`,
      name: name.trim(),
      channel,
      budget: parseInt(budget, 10) || 0,
      status: 'Aktif',
    };
    const updated = [newCamp, ...campaigns];
    setCampaigns(updated);
    setStore('tk_marketing', updated);
    setName('');
    setBudget('');
  };

  const toggleStatus = c => {
    const updated = campaigns.map(x => (x.id === c.id ? { ...x, status: x.status === 'Aktif' ? 'Selesai' : 'Aktif' } : x));
    setCampaigns(updated);
    setStore('tk_marketing', updated);
  };

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Pemasaran & Kampanye</h1>
        <p className="text-sm text-muted-foreground">Lacak kampanye promo dan seberapa efektif salurannya.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card className="card p-4">
          <div className="flex items-center gap-2 text-muted-foreground text-[11.5px] font-semibold uppercase"><Target className="w-3.5 h-3.5" /> Total lead (CRM)</div>
          <div className="font-display font-extrabold text-2xl mt-1">{leads.length}</div>
          <p className="text-xs text-muted-foreground mt-1">Dihitung dari data lead CRM nyata (tk_crm_leads). Lead tidak lagi diisi manual per kampanye.</p>
        </Card>
        <Card className="card p-4">
          <div className="flex items-center gap-2 text-muted-foreground text-[11.5px] font-semibold uppercase"><Megaphone className="w-3.5 h-3.5" /> Kampanye aktif</div>
          <div className="font-display font-extrabold text-2xl mt-1">{campaigns.filter(c => c.status === 'Aktif').length} <span className="text-sm font-semibold text-muted-foreground">dari {campaigns.length}</span></div>
        </Card>
        <Card className="card p-4">
          <div className="flex items-center gap-2 text-muted-foreground text-[11.5px] font-semibold uppercase"><BarChart3 className="w-3.5 h-3.5" /> Total anggaran</div>
          <div className="font-display font-extrabold text-2xl mt-1">Rp {totalBudget.toLocaleString('id-ID')}</div>
        </Card>
      </div>

      {leads.length === 0 && (
        <div className="card p-4 text-sm text-muted-foreground">
          Belum ada lead di CRM, jadi angka lead menampilkan 0. Lead tercatat saat tim Sales &amp; CRM menambahkannya
          (misalnya dari pembeli toko online atau kontak masuk), dan lead yang membawa kode kampanye akan terhitung di kampanyenya.
        </div>
      )}

      <Card className="card">
        <CardHeader><CardTitle className="text-base">Luncurkan Kampanye Baru</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <Input placeholder="Nama Kampanye" value={name} onChange={e => setName(e.target.value)} className="inp text-sm" />
            <Select value={channel} onValueChange={v => setChannel(v)}>
              <SelectTrigger className="text-sm"><SelectValue placeholder="Pilih" /></SelectTrigger>
              <SelectContent>
              <SelectItem value="WhatsApp">WhatsApp</SelectItem><SelectItem value="SMS">SMS</SelectItem><SelectItem value="Sosial Media">Sosial Media</SelectItem><SelectItem value="Email">Email</SelectItem>
              </SelectContent>
            </Select>
            <Input type="number" placeholder="Anggaran (Rp)" value={budget} onChange={e => setBudget(e.target.value)} className="inp text-sm" />
            <Button type="submit" className="btn-primary w-full"><Plus className="w-4 h-4 mr-1" /> Mulai</Button>
          </form>
          <p className="text-xs text-muted-foreground mt-3">Pengiriman pesan kampanye (WhatsApp / email) dikelola di halaman Kampanye. Pengiriman massal lewat SMS/email butuh layanan pengiriman (API) yang belum terhubung.</p>
        </CardContent>
      </Card>

      <Card className="card">
        <CardHeader><CardTitle className="text-base">Daftar Kampanye & Metrik</CardTitle></CardHeader>
        <CardContent>
          {campaigns.length === 0 ? (
            <p className="text-sm text-muted-foreground">Belum ada kampanye. Buat kampanye pertama lewat formulir di atas.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ID / Nama Kampanye</TableHead>
                  <TableHead>Saluran</TableHead>
                  <TableHead>Anggaran</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Leads (dari CRM)</TableHead>
                  <TableHead className="text-center">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {campaigns.map(c => (
                  <TableRow key={c.id}>
                    <TableCell className="font-mono text-xs">{c.id} - <strong>{c.name}</strong></TableCell>
                    <TableCell>{c.channel}</TableCell>
                    <TableCell>Rp {(c.budget || 0).toLocaleString('id-ID')}</TableCell>
                    <TableCell><Badge>{c.status}</Badge></TableCell>
                    <TableCell className="font-bold text-primary">{leadsByCampaign[c.id] || 0} Leads</TableCell>
                    <TableCell className="text-center">
                      <Button size="sm" variant="outline" onClick={() => toggleStatus(c)}>
                        {c.status === 'Aktif' ? 'Tandai Selesai' : 'Aktifkan lagi'}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
