import React, { useState, useMemo } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { Badge } from '../components/ui/badge';
import { getStore } from '../lib/erpModulesStore';
import { getWebsiteSettings } from '../lib/websiteSettings';
import {
  getTemplates, saveTemplate, deleteTemplate, renderTemplate,
  buildAudience, getQueue, queueCampaign, updateQueueEntry,
  waLink, mailtoLink, clicksByCampaign,
} from '../lib/marketing';
import { Send, MessageCircle, Mail, AlertTriangle, Plus, Trash2, BarChart3 } from 'lucide-react';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select.jsx'
import { Textarea } from '@/components/ui/textarea.jsx'

const SEGMENTS = [
  ['semua', 'Semua pelanggan'],
  ['pernah_beli', 'Pernah beli'],
  ['belum_beli', 'Belum pernah beli'],
];

export default function Campaigns() {
  const [templates, setTemplates] = useState(() => getTemplates());
  const [queue, setQueue] = useState(() => getQueue());
  const [campaigns] = useState(() => getStore('tk_marketing', []));
  const [storeName] = useState(() => getWebsiteSettings().storeName || 'Toko Kita');

  const [tplName, setTplName] = useState('');
  const [tplChannel, setTplChannel] = useState('WhatsApp');
  const [tplBody, setTplBody] = useState('');

  const [campaignId, setCampaignId] = useState('');
  const [channel, setChannel] = useState('WhatsApp');
  const [templateId, setTemplateId] = useState('');
  const [customMsg, setCustomMsg] = useState('');
  const [segment, setSegment] = useState('semua');
  const [notice, setNotice] = useState('');

  const clicks = useMemo(() => clicksByCampaign(), [queue]);
  const audience = useMemo(() => buildAudience(segment), [segment]);
  const selectedTemplate = templates.find(t => t.id === templateId);
  const messageBody = selectedTemplate ? selectedTemplate.body : customMsg;
  const preview = renderTemplate(messageBody, audience[0] || {}, storeName);

  // Penerima yang benar-benar bisa dikirimi lewat saluran terpilih.
  const sendable = useMemo(() => {
    if (channel === 'Email') return audience.filter(r => r.email);
    return audience.filter(r => r.phone);
  }, [audience, channel]);

  const refreshQueue = () => setQueue(getQueue());

  const addTemplate = () => {
    if (!tplName.trim() || !tplBody.trim()) { setNotice('Nama dan isi template wajib diisi.'); return; }
    const tpl = {
      id: `TPL-${Date.now().toString(36)}`,
      name: tplName.trim(), channel: tplChannel, body: tplBody,
      createdAt: new Date().toISOString(),
    };
    saveTemplate(tpl);
    setTemplates(getTemplates());
    setTplName(''); setTplBody('');
    setNotice(`Template “${tpl.name}” tersimpan.`);
  };

  const createQueue = () => {
    if (!messageBody.trim()) { setNotice('Pilih template atau tulis pesan dulu.'); return; }
    if (sendable.length === 0) {
      setNotice(channel === 'Email'
        ? 'Tidak ada penerima dengan alamat email di segmen ini. Antrean tidak dibuat.'
        : 'Tidak ada penerima dengan nomor HP di segmen ini. Antrean tidak dibuat.');
      return;
    }
    const campaign = campaigns.find(c => c.id === campaignId);
    queueCampaign({
      campaignId: campaign?.id || '',
      campaignName: campaign?.name || '(tanpa kampanye)',
      channel,
      recipients: sendable,
      message: messageBody,
    });
    refreshQueue();
    setNotice(`${sendable.length} penerima masuk antrean (${channel}). ${audience.length - sendable.length > 0 ? `${audience.length - sendable.length} penerima dilewati karena tidak punya ${channel === 'Email' ? 'alamat email' : 'nomor HP'}.` : ''}`);
  };

  const sendViaApp = entry => {
    // wa.me / mailto: membuka aplikasi — pengiriman diselesaikan di sana.
    // Status dicatat 'terkirim' dengan keterangan salurannya; ini BUKAN
    // konfirmasi terkirim dari operator / penyedia email.
    updateQueueEntry(entry.id, { status: 'terkirim', sentAt: new Date().toISOString(), sentVia: entry.channel === 'Email' ? 'mailto: (aplikasi email dibuka)' : 'wa.me (WhatsApp dibuka)' });
    refreshQueue();
  };

  const markFailed = entry => {
    updateQueueEntry(entry.id, { status: 'gagal', sentAt: new Date().toISOString() });
    refreshQueue();
  };

  const queueCounts = {
    antrean: queue.filter(q => q.status === 'antrean').length,
    terkirim: queue.filter(q => q.status === 'terkirim').length,
    gagal: queue.filter(q => q.status === 'gagal').length,
  };

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Kampanye & Pengiriman Pesan</h1>
        <p className="text-sm text-muted-foreground">Kirim pesan kampanye ke pelanggan nyata.</p>
      </div>

      <div className="card p-4 text-sm border-amber-300 bg-amber-50">
        <p className="font-semibold flex items-center gap-2"><AlertTriangle className="w-4 h-4 text-amber-600" /> Batas kemampuan pengiriman (mohon dibaca)</p>
        <ul className="list-disc ml-5 mt-2 space-y-1 text-muted-foreground">
          <li><strong className="text-foreground">WhatsApp:</strong> tombol kirim membuka tautan wa.me di aplikasi WhatsApp (nyata, per penerima). Pesan dikirim dari WhatsApp Anda, bukan dari aplikasi ini.</li>
          <li><strong className="text-foreground">Email:</strong> tombol kirim membuka tautan mailto: di aplikasi email (nyata, per penerima).</li>
          <li><strong className="text-foreground">SMS dan email massal:</strong> hanya tercatat sebagai antrean/template. Butuh layanan pengiriman (API) yang belum terhubung. Entri SMS tidak pernah ditandai terkirim di sini.</li>
          <li>Status “terkirim” berarti tautan wa.me / mailto: sudah dibuka. Itu bukan konfirmasi pesan sampai ke penerima.</li>
        </ul>
      </div>

      {notice && <div className="card p-3 text-sm text-green-700 bg-green-50 border-green-200">{notice}</div>}

      <div className="grid grid-cols-3 gap-3">
        <div className="card p-4"><div className="text-muted-foreground text-[11.5px] font-semibold uppercase">Antrean</div><div className="font-display font-extrabold text-lg mt-1">{queueCounts.antrean}</div></div>
        <div className="card p-4"><div className="text-muted-foreground text-[11.5px] font-semibold uppercase">Terkirim (tautan dibuka)</div><div className="font-display font-extrabold text-lg mt-1">{queueCounts.terkirim}</div></div>
        <div className="card p-4"><div className="text-muted-foreground text-[11.5px] font-semibold uppercase">Gagal</div><div className="font-display font-extrabold text-lg mt-1">{queueCounts.gagal}</div></div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Template */}
        <Card className="card">
          <CardHeader><CardTitle className="text-base">Template pesan</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground">Gunakan {'{nama}'} untuk nama penerima dan {'{toko}'} untuk nama toko.</p>
            <Input placeholder="Nama template (cth: Promo Akhir Pekan)" value={tplName} onChange={e => setTplName(e.target.value)} className="inp" />
            <Select value={tplChannel} onValueChange={v => setTplChannel(v)}>
              <SelectTrigger><SelectValue placeholder="Pilih" /></SelectTrigger>
              <SelectContent>
              <SelectItem value="WhatsApp">WhatsApp</SelectItem><SelectItem value="Email">Email</SelectItem><SelectItem value="SMS">SMS</SelectItem>
              </SelectContent>
            </Select>
            <Textarea placeholder="Isi pesan… cth: Halo {nama}, ada promo spesial minggu ini di {toko}!" value={tplBody} onChange={e => setTplBody(e.target.value)} className="min-h-24" />
            <Button className="btn-primary" onClick={addTemplate}><Plus className="w-4 h-4 mr-1" /> Simpan template</Button>
            <div className="space-y-2 pt-2">
              {templates.length === 0 && <p className="text-sm text-muted-foreground">Belum ada template. Buat template pertama di atas.</p>}
              {templates.map(t => (
                <div key={t.id} className="flex items-start justify-between p-2 bg-gray-50 rounded-lg border text-sm">
                  <div>
                    <span className="font-semibold">{t.name}</span> <Badge variant="outline">{t.channel}</Badge>
                    <p className="text-muted-foreground text-xs mt-1 line-clamp-2">{t.body}</p>
                  </div>
                  <Button variant="ghost" size="icon" onClick={() => { deleteTemplate(t.id); setTemplates(getTemplates()); }} className="h-7 w-7 text-red-500 ml-2" title="Hapus template"><Trash2 className="w-4 h-4" /></Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Buat pengiriman */}
        <Card className="card">
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><Send className="w-4 h-4" /> Buat antrean kirim</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase">Kampanye</label>
              <Select value={(campaignId) || '__all__'} onValueChange={v => setCampaignId((v === '__all__' ? '' : v))}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="(tanpa kampanye)" /></SelectTrigger>
                <SelectContent>
                <SelectItem value="__all__">(tanpa kampanye)</SelectItem>
                  {campaigns.map(c => <SelectItem key={c.id} value={c.id}>{c.name} — {c.channel}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase">Saluran</label>
                <Select value={channel} onValueChange={v => setChannel(v)}>
                  <SelectTrigger className="mt-1"><SelectValue placeholder="Pilih" /></SelectTrigger>
                  <SelectContent>
                  <SelectItem value="WhatsApp">WhatsApp</SelectItem><SelectItem value="Email">Email</SelectItem><SelectItem value="SMS">SMS</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase">Segmen penerima</label>
                <Select value={segment} onValueChange={v => setSegment(v)}>
                  <SelectTrigger className="mt-1"><SelectValue placeholder="Pilih" /></SelectTrigger>
                  <SelectContent>
                  {SEGMENTS.map(([v, label]) => <SelectItem key={v} value={v}>{label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase">Template (opsional)</label>
              <Select value={(templateId) || '__all__'} onValueChange={v => { setTemplateId((v === '__all__' ? '' : v)); setCustomMsg(''); }}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="— tulis pesan sendiri —" /></SelectTrigger>
                <SelectContent>
                <SelectItem value="__all__">— tulis pesan sendiri —</SelectItem>
                  {templates.map(t => <SelectItem key={t.id} value={t.id}>{t.name} ({t.channel})</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {!selectedTemplate && (
              <Textarea placeholder="Tulis pesan…" value={customMsg} onChange={e => setCustomMsg(e.target.value)} className="min-h-24" />
            )}
            <div className="text-sm bg-gray-50 border rounded-lg p-3">
              <p className="font-semibold text-xs uppercase text-muted-foreground mb-1">Pratinjau (penerima pertama)</p>
              <p className="whitespace-pre-wrap">{preview || '(pesan masih kosong)'}</p>
              <p className="text-xs text-muted-foreground mt-2">
                Segmen “{SEGMENTS.find(s => s[0] === segment)?.[1]}”: {audience.length} pelanggan, {sendable.length} bisa dikirimi via {channel}
                {channel !== 'Email' && audience.length - sendable.length > 0 ? ` (${audience.length - sendable.length} tanpa nomor HP dilewati)` : ''}
                {channel === 'Email' && audience.length - sendable.length > 0 ? ` (${audience.length - sendable.length} tanpa alamat email dilewati)` : ''}.
              </p>
            </div>
            {channel === 'SMS' && <p className="text-xs text-amber-700">Saluran SMS: antrean hanya tercatat. Butuh layanan pengiriman (API), belum terhubung. Tidak ada tombol kirim SMS.</p>}
            <Button className="btn-primary w-full" onClick={createQueue}><Send className="w-4 h-4 mr-1" /> Buat antrean kirim ({sendable.length} penerima)</Button>
          </CardContent>
        </Card>
      </div>

      {/* Antrean */}
      <Card className="card">
        <CardHeader><CardTitle className="text-base">Antrean kirim</CardTitle></CardHeader>
        <CardContent>
          {queue.length === 0 ? (
            <p className="text-sm text-muted-foreground">Belum ada antrean. Buat antrean kirim dari formulir di atas.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Kampanye</TableHead>
                  <TableHead>Saluran</TableHead>
                  <TableHead>Penerima</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-center">Kirim</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {queue.map(q => (
                  <TableRow key={q.id}>
                    <TableCell className="font-medium">{q.campaignName || '-'}</TableCell>
                    <TableCell>{q.channel}</TableCell>
                    <TableCell>{q.recipient}<br /><span className="text-xs text-muted-foreground">{q.channel === 'Email' ? q.email : q.phone}</span></TableCell>
                    <TableCell>
                      <Badge variant={q.status === 'terkirim' ? 'success' : q.status === 'gagal' ? 'destructive' : 'warning'}>{q.status}</Badge>
                      {q.sentVia && <div className="text-xs text-muted-foreground mt-1">{q.sentVia}</div>}
                      {q.sentAt && <div className="text-xs text-muted-foreground">{new Date(q.sentAt).toLocaleString('id-ID')}</div>}
                    </TableCell>
                    <TableCell className="text-center space-x-2 whitespace-nowrap">
                      {q.status === 'antrean' && q.channel === 'WhatsApp' && q.phone && (
                        <a href={waLink(q.phone, renderTemplate(q.message, { name: q.recipient }, storeName))} target="_blank" rel="noreferrer" onClick={() => sendViaApp(q)}
                          className="inline-flex items-center gap-1 rounded-md bg-green-600 text-white text-xs font-semibold px-3 py-1.5 hover:bg-green-700">
                          <MessageCircle className="w-3.5 h-3.5" /> Buka WhatsApp
                        </a>
                      )}
                      {q.status === 'antrean' && q.channel === 'Email' && q.email && (
                        <a href={mailtoLink(q.email, q.campaignName || 'Promo toko', renderTemplate(q.message, { name: q.recipient }, storeName))} onClick={() => sendViaApp(q)}
                          className="inline-flex items-center gap-1 rounded-md bg-blue-600 text-white text-xs font-semibold px-3 py-1.5 hover:bg-blue-700">
                          <Mail className="w-3.5 h-3.5" /> Buka Email
                        </a>
                      )}
                      {q.status === 'antrean' && q.channel === 'SMS' && (
                        <span className="text-xs text-muted-foreground">Butuh layanan pengiriman (API). Belum terhubung</span>
                      )}
                      {q.status === 'antrean' && (
                        <Button size="sm" variant="outline" onClick={() => markFailed(q)}>Tandai gagal</Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Tracking klik */}
      <Card className="card">
        <CardHeader><CardTitle className="text-base flex items-center gap-2"><BarChart3 className="w-4 h-4" /> Tracking klik tautan kampanye</CardTitle></CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground mb-3">
            Sertakan kode kampanye di tautan toko (<span className="font-mono text-xs">/belanja?ref=</span>kode). Setiap kunjungan lewat tautan itu tercatat di sini.
            Gunakan ID kampanye sebagai kode.
          </p>
          {campaigns.length === 0 ? (
            <p className="text-sm text-muted-foreground">Belum ada kampanye untuk dilacak.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Kampanye</TableHead>
                  <TableHead>Kode (ref)</TableHead>
                  <TableHead className="text-right">Klik tercatat</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {campaigns.map(c => (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium">{c.name}</TableCell>
                    <TableCell className="font-mono text-xs">{c.id}</TableCell>
                    <TableCell className="text-right font-bold">{clicks[c.id] || 0}</TableCell>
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
