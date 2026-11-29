# -*- coding: utf-8 -*-
"""Generator halaman GAS G2 — Inventori, Produksi & Pembelian (Toko-Kita).
Membaca Style.html verbatim, lalu menulis 14 file HTML self-contained ke
google-apps-script/. Jalankan: python3 gas-build/build-g2.py
Spek: gas-build/specs/g2-inventori-pembelian.md, SHARED-UI.md, API-SERVER.md.
"""
import os

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GAS = os.path.join(BASE, 'google-apps-script')
with open(os.path.join(GAS, 'Style.html'), encoding='utf-8') as f:
    STYLE = f.read()

# --- Navigasi (SHARED-UI §2, sama di semua halaman admin) ---
NAV_GROUPS = [
    ('Utama', [('Dasbor', 'dashboard'), ('Kasir', 'pos'), ('Toko Online', 'website')]),
    ('Penjualan', [('Leads', 'leads'), ('Quotation', 'quotation'), ('Sales Order', 'sales-order'),
                   ('Delivery', 'delivery'), ('Sales CRM', 'sales'), ('Portal Pelanggan', 'portal-pelanggan'),
                   ('Pesanan Online', 'pesanan-online'), ('Keranjang Terbengkalai', 'keranjang-terbengkalai')]),
    ('Operasional', [('Inventori', 'inventori'), ('Gudang', 'gudang'), ('Lot', 'lot'),
                     ('Jejak Stok', 'jejak-stok'), ('Stock Opname', 'stock-opname'),
                     ('Pembelian', 'pembelian'), ('RFQ', 'rfq'), ('Harga Pemasok', 'harga-pemasok'),
                     ('Tagihan Pemasok', 'tagihan-pemasok'), ('Pemasok', 'pemasok'),
                     ('Supply Chain', 'supply-chain'), ('Produksi', 'produksi'), ('Manufaktur', 'manufaktur')]),
    ('Keuangan', [('Invoice', 'invoice'), ('Akuntansi', 'akuntansi'), ('Laporan Keuangan', 'laporan-keuangan'),
                  ('Aging Piutang', 'aging-piutang'), ('Rekonsiliasi Bank', 'rekonsiliasi-bank'),
                  ('Pengeluaran', 'pengeluaran'), ('Keuangan', 'keuangan'), ('Laporan', 'laporan')]),
    ('HR', [('Pegawai', 'pegawai'), ('HR & Absensi', 'absen'), ('HR Modul', 'hr'), ('Kontrak', 'kontrak'),
            ('Rekrutmen', 'rekrutmen'), ('Jadwal/Shift', 'jadwal-shift'), ('Izin & Cuti', 'izin-cuti'),
            ('Slip Gaji', 'slip-gaji'), ('Klaim Pengeluaran', 'klaim-pengeluaran')]),
    ('Toko', [('Pelanggan', 'pelanggan'), ('Website', 'website'), ('Outlet', 'outlet')]),
    ('Sistem', [('Proyek', 'proyek'), ('Timesheet', 'timesheet'), ('Perawatan', 'perawatan'),
                ('Perbaikan', 'perbaikan'), ('Armada', 'armada'), ('Helpdesk', 'helpdesk'),
                ('Jejak Audit', 'jejak-audit'), ('Pengaturan', 'pengaturan')]),
]

def nav_html():
    parts = []
    for gname, links in NAV_GROUPS:
        parts.append('<span class="nav-group">' + gname + '</span>')
        for label, slug in links:
            parts.append('<a href="?page=' + slug + '" data-slug="' + slug + '">' + label + '</a>')
    return ''.join(parts)

EXTRA_CSS = r'''
.nav-group{color:var(--muted);font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;align-self:center;margin:0 2px 0 10px;}
.nav-links{line-height:1.9;}
.rowflex{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;}
.rowflex>div{flex:1 1 160px;min-width:140px;}
.rowflex .grow{flex:2 1 220px;}
.muted{color:var(--muted);font-size:12.5px;}
.small{font-size:12px;}
.warn{background:var(--amber-bg);border:1px solid var(--amber);border-radius:var(--radius);padding:14px 16px;margin-bottom:20px;color:#FBBF24;}
.warn b{color:#FBBF24;}
.dangerbox{background:var(--red-bg);border:1px solid var(--red);border-radius:var(--radius);padding:14px 16px;margin-bottom:20px;color:#F87171;}
.okbox{background:var(--green-bg);border:1px solid var(--green);border-radius:var(--radius);padding:14px 16px;margin-bottom:20px;color:#4ADE80;}
.tabs{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px;}
.tabs button{background:var(--card);border:1px solid var(--card-border);color:var(--foreground);border-radius:999px;padding:8px 16px;font-weight:600;font-size:13px;cursor:pointer;font-family:'Plus Jakarta Sans';}
.tabs button.active{border-color:var(--primary);color:var(--primary);}
.tabpane{display:none;}
.tabpane.active{display:block;}
.chip{display:inline-block;background:var(--card-border);border-radius:999px;padding:4px 12px;font-size:12px;font-weight:600;margin:2px;cursor:pointer;}
.chip.active{background:var(--primary);color:var(--primary-fg);}
.pill{display:inline-block;background:var(--card-border);border-radius:999px;padding:3px 10px;font-size:12px;margin:2px;}
input[type=checkbox]{width:auto;margin-bottom:0;}
select[multiple]{height:auto;}
'''

# --- Helper JS bersama (SHARED-UI §3, verbatim) + util umum G2 ---
HELPERS = r'''
// --- helper bersama (jangan diubah) ---
function rp(n){ return 'Rp ' + Math.round(Number(n)||0).toLocaleString('id-ID'); }
function esc(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function gas(fn){ // gas('gasGet','produk').then(res=>...); res = {ok:true/false, error?}
  var args = Array.prototype.slice.call(arguments,1);
  return new Promise(function(resolve,reject){
    var r = google.script.run.withSuccessHandler(resolve).withFailureHandler(reject);
    r[fn].apply(r,args);
  });
}
function toast(msg){ var t=document.getElementById('toast'); if(!t){ t=document.createElement('div'); t.id='toast'; t.style.cssText='position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#1A1D24;border:1px solid #F97316;color:#F4F6FA;padding:10px 18px;border-radius:12px;z-index:99'; document.body.appendChild(t);} t.textContent=msg; t.style.display='block'; setTimeout(function(){t.style.display='none';},3500); }
// --- auth token lewat URL (SHARED-UI §4) ---
var TOKEN = new URLSearchParams(location.search).get('token') || null;
function navWithToken(){
  if(!TOKEN) return;
  document.querySelectorAll('#main-nav a[data-slug]').forEach(function(a){
    a.href = '?page=' + a.getAttribute('data-slug') + '&token=' + TOKEN;
  });
  var ub = document.getElementById('user-box');
  if(ub) ub.innerHTML = '<button class="btn secondary" onclick="logout()">Keluar</button>';
}
function logout(){ gas('logout', TOKEN).catch(function(){}).then(function(){ location.href='?page=login'; }); }
function authProbe(){
  if(!TOKEN){ location.href='?page=login'; return Promise.reject(new Error('no token')); }
  return gas('gasGetSettings', TOKEN).then(function(res){
    if(!res || res.ok===false){ location.href='?page=login'; return Promise.reject(new Error('bad session')); }
    return res.settings||{};
  });
}
// --- util umum G2 ---
function num(v){ var n=Number(v); return isNaN(n)?0:n; }
function todayStr(){ var d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
function fmtDate(s){ if(!s) return '—'; var d=new Date(String(s).slice(0,10)+'T00:00:00'); return isNaN(d)?esc(String(s)):d.toLocaleDateString('id-ID'); }
function fmtDT(s){ if(!s) return '—'; var d=new Date(s); return isNaN(d)?esc(String(s)):d.toLocaleString('id-ID'); }
function badgeFor(st){
  var m={'Draft':'','Terkirim':'','Diterima Sebagian':'amber','Diterima Penuh':'green','Selesai':'green','Dibatalkan':'red','Dikonfirmasi':'','Berjalan':'amber','Menunggu':'','Lunas':'green','Jatuh Tempo':'red','Sebagian':'amber','Belum Dibayar':'red','Ditutup':'','Restock':'red','Aman':'green','Kedaluwarsa':'red','Aktif':'green','Nonaktif':''};
  var c=m[st]||''; return '<span class="badge '+c+'">'+esc(st)+'</span>';
}
function parseItems(v){ if(!v) return []; if(Array.isArray(v)) return v; try{ return JSON.parse(v)||[]; }catch(e){ return []; } }
function pname(products,id){ var p=(products||[]).find(function(x){return String(x.id)===String(id);}); return p?p.name:'Produk'; }
function sname(suppliers,id){ var s=(suppliers||[]).find(function(x){return String(x.id)===String(id);}); return s?s.name:'Umum'; }
// AVCO (G2 §0.3): rata-rata tertimbang riwayat pembelian (qty>0, cost>0); fallback buyPrice/cost.
function avcoMap(products, purchases){
  var hist={};
  (purchases||[]).forEach(function(po){ parseItems(po.items).forEach(function(it){
    if(num(it.qty)>0 && num(it.cost)>0){ var h=hist[it.productId]||{q:0,c:0}; h.q+=num(it.qty); h.c+=num(it.qty)*num(it.cost); hist[it.productId]=h; }
  }); });
  var out={};
  (products||[]).forEach(function(p){
    var h=hist[p.id];
    out[p.id]={ avco: h&&h.q>0 ? h.c/h.q : num(p.buyPrice!=null?p.buyPrice:p.cost), hasCost: !!(h&&h.q>0) || num(p.buyPrice!=null?p.buyPrice:p.cost)>0 };
  });
  return out;
}
// Status PO turunan (G2 §8) — JANGAN pakai status mentah 'Diterima'.
function derivePO(po){
  var items=parseItems(po.items);
  if(po.status==='Dibatalkan'||po.status==='Selesai') return po.status;
  if(po.status==='Diterima') return 'Diterima Penuh';
  var total=items.reduce(function(s,l){return s+num(l.qty);},0);
  var rec=items.reduce(function(s,l){return s+num(l.receivedQty);},0);
  if(total>0 && rec>=total) return 'Diterima Penuh';
  if(rec>0) return 'Diterima Sebagian';
  return po.status==='Terkirim'?'Terkirim':'Draft';
}
function normPO(po){ var items=parseItems(po.items).map(function(l){ return {productId:l.productId, qty:num(l.qty), cost:num(l.cost), receivedQty: l.receivedQty==null ? (po.status==='Diterima'?num(l.qty):0) : num(l.receivedQty)}; }); var c=Object.assign({},po,{items:items}); c.status = c.status==='Diterima'?'Diterima Penuh':c.status; return c; }
function deriveBill(bill){
  var total=num(bill.total), paid=parseItems(bill.payments).reduce(function(s,p){return s+num(p.amount);},0);
  if(total>0 && paid>=total) return 'Lunas';
  if(bill.dueDate && String(bill.dueDate).slice(0,10) < todayStr() && paid<total) return 'Jatuh Tempo';
  if(paid>0) return 'Sebagian';
  return 'Belum Dibayar';
}
function uid(p){ return p+Date.now().toString(36)+Math.floor(Math.random()*1296).toString(36); }
'''

SHELL = """<!DOCTYPE html>
<html lang="id">
<head>
<base target="_top">
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Toko Kita — __TITLE__</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Sora:wght@600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
__STYLE__
__EXTRA_CSS__
</style>
</head>
<body>
<header>
  <div class="brand"><div class="logo">T</div><span>Toko<b>Kita</b></span></div>
  <div id="user-box"></div>
</header>
<nav class="nav-links" id="main-nav">__NAV__</nav>
__BODY__
<script>
var PAGE_SLUG='__SLUG__';
__HELPERS__
__SCRIPT__
</script>
</body>
</html>
"""

def build_page(title, slug, body, script):
    html = SHELL.replace('__TITLE__', title).replace('__SLUG__', slug)
    html = html.replace('__STYLE__', STYLE).replace('__EXTRA_CSS__', EXTRA_CSS)
    html = html.replace('__NAV__', nav_html()).replace('__BODY__', body)
    html = html.replace('__HELPERS__', HELPERS).replace('__SCRIPT__', script)
    return html

PAGES = {}  # filename -> html

def add(filename, title, slug, body, script):
    PAGES[filename] = build_page(title, slug, body, script)

# ======================================================================
# 1. INVENTORI — parity Inventory.jsx (bangun ulang total)
# ======================================================================
add('Inventori.html', 'Inventori', 'inventori', r'''
<h1>Inventori</h1>
<p class="muted" style="margin-bottom:20px">Ringkasan stok, nilai persediaan (AVCO), peringatan restock, dan lot/kedaluwarsa per produk.</p>
<div class="grid">
  <div class="card"><div class="label">Total Nilai Persediaan (AVCO)</div><div class="val" id="kpi-value">…</div></div>
  <div class="card a"><div class="label">Perlu Reorder</div><div class="val" id="kpi-reorder">…</div></div>
  <div class="card r"><div class="label">Lot Mendekati Kedaluwarsa</div><div class="val" id="kpi-exp">…</div></div>
</div>
<div class="panel" id="warn-panel" style="display:none"><h2>Peringatan stok menipis (dari aturan reorder)</h2><div id="warn-list"></div></div>
<div class="panel">
  <h2>Daftar produk</h2>
  <div class="rowflex" style="margin-bottom:14px">
    <div><label>Filter gudang</label><select id="f-wh"><option value="">Semua gudang</option></select></div>
    <div><label>Kode / barcode (ketik manual, lalu Enter)</label><input id="scan-code" placeholder="Kode produk — hasil scan diisi ke nama produk baru"></div>
    <div style="flex:0 0 auto"><label>&nbsp;</label><button class="btn secondary" onclick="load()">Muat ulang</button></div>
  </div>
  <div style="overflow-x:auto"><table>
    <thead><tr><th>Produk</th><th>Harga</th><th>Stok</th><th>Gudang</th><th>Lot / Kedaluwarsa</th><th>Nilai Stok (AVCO)</th><th>Status</th></tr></thead>
    <tbody id="tbody"><tr><td colspan="7" class="empty">Memuat data…</td></tr></tbody>
  </table></div>
</div>
<div class="panel">
  <h2>Tambah produk</h2>
  <div class="rowflex">
    <div><label>Nama *</label><input id="f-name" required></div>
    <div><label>Harga (Rp) *</label><input id="f-price" type="number" min="0" required></div>
    <div><label>Stok *</label><input id="f-stock" type="number" min="0" required></div>
    <div><label>Min. stok</label><input id="f-min" type="number" min="0"></div>
    <div style="flex:0 0 auto"><label>&nbsp;</label><button class="btn" onclick="addProduct()">Tambah produk</button></div>
  </div>
</div>
<p class="muted">Kelola gudang, lokasi &amp; pindah stok di halaman Gudang. Lot &amp; kedaluwarsa di halaman Lot.</p>
<p class="muted">Tidak tersedia di versi GAS: scan barcode lewat kamera (akses kamera di iframe Apps Script sering diblokir) — ketik kode manual di atas; hasil ketikan diisikan sebagai nama produk baru, sama seperti hasil scan di React.</p>
''', r'''
var D={products:[],lots:[],warehouses:[],purchases:[]};
var AVCO={};
function load(){
  return gas('gasAll').then(function(all){
    D.products=all.produk||[]; D.lots=all.tk_lots||[]; D.warehouses=all.tk_warehouses||[];
    D.purchases=all.pembelian||[];
    AVCO=avcoMap(D.products,D.purchases);
    return gas('gasReorderSuggestions', TOKEN);
  }).then(function(res){
    render(res && res.ok ? (res.suggestions||[]) : []);
  }).catch(function(e){ toast('Gagal memuat: '+(e&&e.message?e.message:e)); });
}
function stockByWh(pid){
  var m={}; D.lots.forEach(function(l){ if(String(l.productId)===String(pid)) m[l.warehouseId]=(m[l.warehouseId]||0)+num(l.qty); }); return m;
}
function render(suggestions){
  var totalVal=D.products.reduce(function(s,p){ return s+(num(p.stock)*(AVCO[p.id]?AVCO[p.id].avco:0)); },0);
  document.getElementById('kpi-value').textContent=rp(totalVal);
  document.getElementById('kpi-reorder').textContent=suggestions.length+' produk';
  var now=new Date(); now.setHours(0,0,0,0);
  var exp=D.lots.filter(function(l){ if(!l.expiryDate||num(l.qty)<=0) return false; var dl=Math.ceil((new Date(l.expiryDate)-now)/86400000); return dl<=30; });
  document.getElementById('kpi-exp').textContent=exp.length+' lot';
  var wp=document.getElementById('warn-panel');
  if(suggestions.length){ wp.style.display='block';
    document.getElementById('warn-list').innerHTML=suggestions.map(function(s){
      return '<div style="padding:6px 0;border-bottom:1px solid var(--card-border)"><b>'+esc(s.productName)+'</b> — stok '+s.currentStock+' (min '+s.minQty+') <span class="muted">· Saran pesan: <b>'+s.suggestedQty+'</b>'+(s.supplierName?' · '+esc(s.supplierName):'')+'</span></div>';
    }).join('');
  } else wp.style.display='none';
  var whSel=document.getElementById('f-wh');
  var cur=whSel.value;
  whSel.innerHTML='<option value="">Semua gudang</option>'+D.warehouses.map(function(w){ return '<option value="'+esc(w.id)+'">'+esc(w.name)+'</option>'; }).join('');
  whSel.value=cur;
  var fwh=cur;
  var rows=D.products.filter(function(p){ return !fwh || (stockByWh(p.id)[fwh]||0)>0; });
  var tb=document.getElementById('tbody');
  if(!rows.length){ tb.innerHTML='<tr><td colspan="7" class="empty">Tidak ada produk di gudang ini.</td></tr>'; return; }
  tb.innerHTML=rows.map(function(p){
    var lots=D.lots.filter(function(l){return String(l.productId)===String(p.id);});
    var byWh=stockByWh(p.id);
    var whCell = lots.length===0 ? '<span class="muted small">Belum ada lot</span>' :
      Object.keys(byWh).map(function(wid){ var w=D.warehouses.find(function(x){return String(x.id)===String(wid);}); return '<div class="small">'+esc(w?w.name:wid)+': <b>'+byWh[wid]+'</b></div>'; }).join('');
    var lotCell = lots.length===0 ? '<span class="muted small">—</span>' :
      lots.slice(0,3).map(function(l){
        var s=esc(l.lotNumber)+(l.serialNumber?' / SN '+esc(l.serialNumber):'')+' · '+num(l.qty);
        if(l.expiryDate){ var dl=Math.ceil((new Date(l.expiryDate)-now)/86400000); var warn=dl<=30;
          s+=' · <span class="'+(warn?'':'muted')+'" style="'+(warn?'color:#F87171;font-weight:600':'')+'">exp '+fmtDate(l.expiryDate)+(warn?' ('+(dl<0?'kedaluwarsa':dl+' hari lagi')+')':'')+'</span>'; }
        return '<div class="small">'+s+'</div>';
      }).join('') + (lots.length>3?'<div class="small muted">+'+(lots.length-3)+' lot lagi</div>':'');
    var sug=suggestions.find(function(s){return String(s.productId)===String(p.id);});
    var minQty=sug?sug.minQty:num(p.minStock);
    var low=num(p.stock)<=minQty;
    var val=num(p.stock)*(AVCO[p.id]?AVCO[p.id].avco:0);
    return '<tr><td><b>'+esc(p.name)+'</b>'+(p.emoji?' '+esc(p.emoji):'')+'</td><td class="num">'+rp(p.price)+'</td><td class="num">'+num(p.stock)+'</td><td>'+whCell+'</td><td>'+lotCell+'</td><td class="num">'+rp(val)+'</td><td>'+(low?'<span class="badge red">Restock</span>':'<span class="badge green">Aman</span>')+'</td></tr>';
  }).join('');
}
function addProduct(){
  var n=document.getElementById('f-name').value.trim();
  var pr=document.getElementById('f-price').value, st=document.getElementById('f-stock').value;
  if(!n||pr===''||st===''){ toast('Nama, harga, dan stok wajib diisi.'); return; }
  gas('gasSave','produk',{name:n, price:num(pr), stock:num(st), minStock:num(document.getElementById('f-min').value)}).then(function(res){
    if(!res.ok){ toast(res.error||'Gagal menyimpan.'); return; }
    toast('Produk ditambahkan.'); document.getElementById('f-name').value=''; document.getElementById('f-price').value=''; document.getElementById('f-stock').value=''; document.getElementById('f-min').value=''; load();
  }).catch(function(e){ toast('Gagal: '+(e&&e.message?e.message:e)); });
}
document.getElementById('f-wh').addEventListener('change', function(){ render(window._sug||[]); });
document.getElementById('scan-code').addEventListener('keydown', function(e){ if(e.key==='Enter'){ document.getElementById('f-name').value=this.value.trim(); toast('Kode dimasukkan sebagai nama produk baru.'); } });
// simpan saran terakhir agar ganti filter tidak perlu panggil server lagi
var _origRender=render;
render=function(s){ window._sug=s; _origRender(s); };
navWithToken();
document.querySelectorAll('#main-nav a[data-slug="inventori"]').forEach(function(a){a.classList.add('active');});
authProbe().then(load);
''')

# ======================================================================
# 2. STOCK OPNAME — parity StockOpname.jsx (BARU)
# ======================================================================
add('StockOpname.html', 'Stock Opname', 'stock-opname', r'''
<h1>Stock Opname</h1>
<p class="muted" style="margin-bottom:20px">Hitung fisik stok &amp; koreksi selisihnya per zona. Simpan langsung mengoreksi stok produk, lot, dan menulis jejak (satu call server).</p>
<div class="panel">
  <h2>Tanggal &amp; Zona Opname</h2>
  <div class="rowflex">
    <div><label>Tanggal opname</label><input type="date" id="op-date"></div>
    <div><label>Gudang</label><select id="op-wh"><option value="">— Semua gudang —</option></select></div>
    <div><label>Lokasi</label><select id="op-loc"><option value="">— Semua lokasi —</option></select></div>
  </div>
  <div style="margin-top:10px">
    <span class="chip active" data-zone="" onclick="setZone('',this)">Semua Zona</span><span id="zone-chips"></span>
    <span style="display:inline-flex;gap:6px;margin-left:8px"><input id="new-zone" placeholder="Zona baru…" style="width:130px;margin:0"><button class="btn secondary" onclick="addZone()">+ Zona</button></span>
  </div>
  <div id="zone-banner" class="muted" style="margin-top:10px;display:none">Menampilkan zona: <b id="zone-name"></b> <a href="#" onclick="setZone('',null);return false;">Reset zona</a></div>
</div>
<div class="panel">
  <h2>Input Stok Fisik</h2>
  <div class="rowflex" style="margin-bottom:12px">
    <div><label>Cari produk (nama / barcode / kode)</label><input id="op-search" placeholder="Cari produk…"></div>
    <div><label>Kode barcode / SKU (ketik, lalu Enter)</label><input id="op-scan" placeholder="Kode produk…"></div>
    <div style="flex:0 0 auto"><label>&nbsp;</label><button class="btn secondary" onclick="load()">Muat ulang</button></div>
  </div>
  <div id="op-list" style="max-height:420px;overflow-y:auto"></div>
  <div style="margin-top:14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap">
    <button class="btn" id="btn-save" onclick="saveOpname()">Simpan &amp; Koreksi Stok (0 item)</button>
    <button class="btn secondary" onclick="clearEntries()">Hapus input</button>
  </div>
  <p class="muted" style="margin-top:10px">Hati-hati: input fisik kosong dianggap 0 — produk yang tidak sengaja terisi 0 akan mengoreksi stok jadi 0. Hanya produk yang diisi yang ikut disimpan.</p>
  <p class="muted">Tidak tersedia di versi GAS: scan barcode lewat kamera (akses kamera di iframe Apps Script sering diblokir) — ketik kode barcode / SKU / kode produk di atas, lalu Enter.</p>
</div>
<div class="panel">
  <h2>Riwayat Opname Terakhir</h2>
  <div id="op-history"><p class="empty">Memuat…</p></div>
</div>
''', r'''
var D={products:[],warehouses:[],locations:[],lots:[],opname:[]};
var entries={}; var zones=[]; var activeZone='';
function load(){
  return gas('gasAll').then(function(all){
    D.products=all.produk||[]; D.warehouses=all.tk_warehouses||[]; D.locations=all.tk_locations||[];
    D.lots=all.tk_lots||[]; D.opname=all.opname||[];
    renderLists(); renderHistory();
  }).catch(function(e){ toast('Gagal memuat: '+(e&&e.message?e.message:e)); });
}
function lotsOf(pid){ return D.lots.filter(function(l){return String(l.productId)===String(pid);}); }
function renderLists(){
  var whSel=document.getElementById('op-wh');
  whSel.innerHTML='<option value="">— Semua gudang —</option>'+D.warehouses.map(function(w){return '<option value="'+esc(w.id)+'">'+esc(w.name)+'</option>';}).join('');
  var q=(document.getElementById('op-search').value||'').toLowerCase();
  var list=D.products.filter(function(p){
    if(q && !(p.name||'').toLowerCase().includes(q) && !(p.barcode||'').includes(q) && !(p.code||'').includes(q)) return false;
    if(activeZone){ var e=entries[p.id]; if(e && e.zone && e.zone!==activeZone) return false; }
    return true;
  });
  var box=document.getElementById('op-list');
  if(!list.length){ box.innerHTML='<p class="empty">Produk tidak ditemukan.</p>'; }
  else box.innerHTML=list.map(function(p){
    var e=entries[p.id]||{};
    var phys=e.physicalStock!=null?e.physicalStock:'';
    var diff= e.physicalStock!=null && e.physicalStock!=='' ? (parseInt(e.physicalStock)||0)-num(p.stock) : null;
    var lotOpts=lotsOf(p.id);
    var lotSel = lotOpts.length ? '<select style="width:130px;margin:0" onchange="setLot(\''+esc(p.id)+'\',this.value)"><option value="">— Lot —</option>'+lotOpts.map(function(l){return '<option value="'+esc(l.id)+'"'+(String(e.lotId)===String(l.id)?' selected':'')+'>'+esc(l.lotNumber)+' ('+num(l.qty)+')</option>';}).join('')+'</select>' : '';
    var diffHtml = diff===null?'':'<span class="pill" style="background:'+(diff===0?'var(--green-bg)':diff>0?'rgba(59,130,246,.14)':'var(--red-bg)')+';color:'+(diff===0?'#4ADE80':diff>0?'#60A5FA':'#F87171')+';font-weight:700">'+(diff>0?'+':'')+diff+'</span>';
    return '<div style="display:flex;gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid var(--card-border);flex-wrap:wrap">'
      +'<div style="flex:1;min-width:160px"><b>'+esc(p.name)+'</b><div class="muted small">Sistem: '+num(p.stock)+(p.barcode?' · '+esc(p.barcode):'')+'</div></div>'
      +lotSel
      +'<input type="number" min="0" placeholder="Fisik" style="width:90px;margin:0;text-align:right" value="'+esc(phys)+'" onchange="setEntry(\''+esc(p.id)+'\',this.value)">'
      +diffHtml+'</div>';
  }).join('');
  var n=Object.keys(entries).length;
  document.getElementById('btn-save').textContent='Simpan & Koreksi Stok ('+n+' item)';
  var zb=document.getElementById('zone-banner');
  if(activeZone){ zb.style.display='block'; document.getElementById('zone-name').textContent=activeZone; } else zb.style.display='none';
  document.getElementById('zone-chips').innerHTML=zones.map(function(z){ return '<span class="chip'+(activeZone===z?' active':'')+'" onclick="setZone(\''+esc(z)+'\',this)">'+esc(z)+'</span>'; }).join('');
}
function setEntry(pid,val){ entries[pid]=Object.assign({},entries[pid],{physicalStock:val,zone:activeZone}); renderLists(); }
function setLot(pid,lotId){ entries[pid]=Object.assign({},entries[pid],{physicalStock:(entries[pid]||{}).physicalStock!=null?(entries[pid]||{}).physicalStock:'',zone:activeZone,lotId:lotId}); renderLists(); }
function setZone(z,el){ activeZone=z; document.querySelectorAll('#zone-chips .chip').forEach(function(c){c.classList.remove('active');}); renderLists(); }
function addZone(){ var z=document.getElementById('new-zone').value.trim(); if(z&&zones.indexOf(z)===-1){ zones.push(z); activeZone=z; document.getElementById('new-zone').value=''; } renderLists(); }
function clearEntries(){ entries={}; renderLists(); }
function saveOpname(){
  var list=Object.keys(entries).map(function(pid){
    var p=D.products.find(function(x){return String(x.id)===String(pid);}); if(!p) return null;
    var e=entries[pid]; if(e.physicalStock==null||e.physicalStock==='') return null;
    return {productId:pid, physicalStock:parseInt(e.physicalStock)||0, zone:e.zone||'Tanpa Zona', lotId:e.lotId||''};
  }).filter(Boolean);
  if(!list.length){ toast('Tidak ada item yang diinput.'); return; }
  var whId=document.getElementById('op-wh').value, locId=document.getElementById('op-loc').value;
  var wh=(D.warehouses.find(function(w){return String(w.id)===String(whId);})||{}).name||'';
  var loc=(D.locations.find(function(l){return String(l.id)===String(locId);})||{}).name||'';
  var btn=document.getElementById('btn-save'); btn.disabled=true; btn.textContent='Menyimpan…';
  gas('gasApplyOpname', TOKEN, list, document.getElementById('op-date').value||todayStr(), wh, loc).then(function(res){
    btn.disabled=false;
    if(!res.ok){ toast(res.error||'Gagal menyimpan.'); renderLists(); return; }
    toast('Stock opname disimpan. '+list.length+' item terkoreksi.'); entries={}; load();
  }).catch(function(e){ btn.disabled=false; toast('Gagal: '+(e&&e.message?e.message:e)); renderLists(); });
}
function renderHistory(){
  var box=document.getElementById('op-history');
  var rows=D.opname.slice().reverse().slice(0,10);
  if(!rows.length){ box.innerHTML='<p class="empty">Belum ada riwayat stock opname.</p>'; return; }
  box.innerHTML=rows.map(function(r){
    var d=num(r.diff);
    return '<div style="display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid var(--card-border)"><div><b>'+esc(r.productName)+'</b><div class="muted small">'+esc(r.zone||'')+(r.warehouse?' · '+esc(r.warehouse)+(r.location?' / '+esc(r.location):''):'')+' · Sistem: '+num(r.systemStock)+' → Fisik: '+num(r.physicalStock)+' · '+fmtDate(r.date)+'</div></div><b style="color:'+(d===0?'var(--muted)':d>0?'#60A5FA':'#F87171')+'">'+(d>0?'+':'')+d+'</b></div>';
  }).join('');
}
document.getElementById('op-date').value=todayStr();
document.getElementById('op-search').addEventListener('input', renderLists);
document.getElementById('op-wh').addEventListener('change', function(){
  var wid=this.value;
  var locSel=document.getElementById('op-loc');
  locSel.innerHTML='<option value="">— Semua lokasi —</option>'+D.locations.filter(function(l){return String(l.warehouseId)===String(wid);}).map(function(l){return '<option value="'+esc(l.id)+'">'+esc(l.name)+'</option>';}).join('');
});
document.getElementById('op-scan').addEventListener('keydown', function(e){
  if(e.key!=='Enter') return;
  var code=this.value.trim(); if(!code) return;
  var p=D.products.find(function(x){ return String(x.barcode)===code||String(x.code)===code||String(x.sku)===code; });
  if(p){ entries[p.id]=Object.assign({},entries[p.id],{physicalStock:'',zone:activeZone}); toast('Produk ditemukan: '+p.name+'. Masukkan stok fisik.'); this.value=''; renderLists(); }
  else toast('Produk tidak ditemukan untuk kode: '+code);
});
navWithToken();
document.querySelectorAll('#main-nav a[data-slug="stock-opname"]').forEach(function(a){a.classList.add('active');});
authProbe().then(load);
''')

# ======================================================================
# 3. GUDANG — parity Warehouses.jsx
# ======================================================================
add('Gudang.html', 'Gudang & Lokasi', 'gudang', r'''
<h1>Gudang &amp; Lokasi</h1>
<p class="muted" style="margin-bottom:20px">Kelola gudang, rak/bin, dan pindah stok antar gudang.</p>
<div class="warn" id="recon-box" style="display:none"><b>Selisih stok lot vs stok produk</b><div id="recon-list" style="margin-top:6px"></div><p class="small" style="margin-top:6px">Stok produk di database utama tetap sumber kebenaran. Selisih ini muncul bila lot belum dicatat lengkap. Tambahkan lot di halaman Lot.</p></div>
<div class="panel">
  <h2>Daftar gudang</h2>
  <div style="overflow-x:auto"><table>
    <thead><tr><th>Gudang</th><th>Kode</th><th>Alamat</th><th>Total Unit (lot)</th><th>Status</th><th></th></tr></thead>
    <tbody id="wh-body"><tr><td colspan="6" class="empty">Memuat…</td></tr></tbody>
  </table></div>
  <div class="rowflex" style="margin-top:14px">
    <div><label>Nama gudang *</label><input id="wh-name"></div>
    <div><label>Kode</label><input id="wh-code"></div>
    <div class="grow"><label>Alamat</label><input id="wh-addr"></div>
    <div style="flex:0 0 auto"><label>&nbsp;</label><button class="btn" onclick="addWarehouse()">Tambah gudang</button></div>
  </div>
</div>
<div class="panel">
  <h2>Lokasi (rak / bin)</h2>
  <div id="loc-list"></div>
  <div class="rowflex" style="margin-top:14px">
    <div><label>Gudang *</label><select id="loc-wh"><option value="">— Pilih gudang —</option></select></div>
    <div><label>Nama lokasi (cth: Rak A1) *</label><input id="loc-name"></div>
    <div><label>Kode</label><input id="loc-code"></div>
    <div style="flex:0 0 auto"><label>&nbsp;</label><button class="btn" onclick="addLocation()">Tambah lokasi</button></div>
  </div>
</div>
<div class="panel">
  <h2>Pindah stok antar gudang / lokasi</h2>
  <div class="rowflex">
    <div><label>Produk *</label><select id="tr-product"><option value="">— Pilih produk —</option></select></div>
    <div><label>Jumlah *</label><input id="tr-qty" type="number" min="1"></div>
    <div><label>Dari gudang *</label><select id="tr-from-wh"><option value="">— Asal —</option></select></div>
    <div><label>Dari lokasi</label><select id="tr-from-loc"><option value="">— Semua —</option></select></div>
    <div><label>Ke gudang *</label><select id="tr-to-wh"><option value="">— Tujuan —</option></select></div>
    <div><label>Ke lokasi</label><select id="tr-to-loc"><option value="">— Tanpa lokasi —</option></select></div>
    <div style="flex:0 0 auto"><label>&nbsp;</label><button class="btn" onclick="doTransfer()">Pindahkan</button></div>
  </div>
  <p class="muted" style="margin-top:10px">Lot diambil dari gudang asal dengan FEFO (yang paling dekat kedaluwarsa dulu). Pindah stok menulis 2 jejak pergerakan (keluar &amp; masuk) dan tidak mengubah total stok produk.</p>
  <div id="tr-lots" class="muted small"></div>
  <p class="muted" style="margin-top:8px"><button class="btn secondary" onclick="load()">Muat ulang</button></p>
</div>
''', r'''
var D={products:[],warehouses:[],locations:[],lots:[]};
function load(){
  return gas('gasAll').then(function(all){
    D.products=all.produk||[]; D.warehouses=all.tk_warehouses||[]; D.locations=all.tk_locations||[]; D.lots=all.tk_lots||[];
    render();
    return gas('gasReconcileStock', TOKEN);
  }).then(function(res){
    var box=document.getElementById('recon-box');
    if(res && res.ok){
      var mm=(res.rows||[]).filter(function(r){return r.hasLots && num(r.diff)!==0;});
      if(mm.length){ box.style.display='block';
        document.getElementById('recon-list').innerHTML=mm.map(function(m){ return '<div>'+esc(m.productName)+': stok produk '+num(m.systemStock)+', total lot '+num(m.lotStock)+' (selisih '+(num(m.diff)>0?'+':'')+num(m.diff)+')</div>'; }).join('');
      } else box.style.display='none';
    }
  }).catch(function(e){ toast('Gagal memuat: '+(e&&e.message?e.message:e)); });
}
function whName(id){ var w=D.warehouses.find(function(x){return String(x.id)===String(id);}); return w?w.name:'—'; }
function render(){
  document.getElementById('wh-body').innerHTML=D.warehouses.map(function(w){
    var units=D.lots.filter(function(l){return String(l.warehouseId)===String(w.id);}).reduce(function(s,l){return s+num(l.qty);},0);
    return '<tr><td><b>'+esc(w.name)+'</b></td><td>'+esc(w.code||'—')+'</td><td>'+esc(w.address||'—')+'</td><td class="num">'+units+'</td><td>'+(w.active?'<span class="badge green">Aktif</span>':'<span class="badge">Nonaktif</span>')+'</td>'
      +'<td style="text-align:right"><a href="#" onclick="toggleWh(\''+esc(w.id)+'\','+(!w.active)+');return false;">'+(w.active?'Nonaktifkan':'Aktifkan')+'</a> &nbsp; <a href="#" style="color:#F87171" onclick="delWarehouse(\''+esc(w.id)+'\');return false;">Hapus</a></td></tr>';
  }).join('') || '<tr><td colspan="6" class="empty">Belum ada gudang.</td></tr>';
  document.getElementById('loc-list').innerHTML = D.locations.length ? D.locations.map(function(l){
    return '<div style="display:flex;gap:8px;align-items:center;padding:8px 0;border-bottom:1px solid var(--card-border)"><b>'+esc(l.name)+'</b><span class="muted small">'+(l.code?'· '+esc(l.code)+' ':'')+'· '+esc(whName(l.warehouseId))+'</span><a href="#" style="color:#F87171;margin-left:auto" onclick="delLocation(\''+esc(l.id)+'\');return false;">Hapus</a></div>';
  }).join('') : '<p class="muted">Belum ada lokasi. Tambahkan rak/bin di bawah gudang yang dipilih.</p>';
  var opts=D.warehouses.map(function(w){return '<option value="'+esc(w.id)+'">'+esc(w.name)+'</option>';}).join('');
  ['loc-wh','tr-from-wh','tr-to-wh'].forEach(function(id){ var el=document.getElementById(id); var cur=el.value; el.innerHTML='<option value="">— Pilih gudang —</option>'+opts; el.value=cur; });
  var po=document.getElementById('tr-product');
  po.innerHTML='<option value="">— Pilih produk —</option>'+D.products.map(function(p){return '<option value="'+esc(p.id)+'">'+esc(p.name)+' (stok '+num(p.stock)+')</option>';}).join('');
}
function fillLoc(selId, whId){ var el=document.getElementById(selId); el.innerHTML='<option value="">— Semua —</option>'+D.locations.filter(function(l){return String(l.warehouseId)===String(whId);}).map(function(l){return '<option value="'+esc(l.id)+'">'+esc(l.name)+'</option>';}).join(''); }
document.getElementById('tr-from-wh').addEventListener('change', function(){ fillLoc('tr-from-loc', this.value); showFromLots(); });
document.getElementById('tr-to-wh').addEventListener('change', function(){ fillLoc('tr-to-loc', this.value); });
document.getElementById('tr-product').addEventListener('change', showFromLots);
function showFromLots(){
  var pid=document.getElementById('tr-product').value, wh=document.getElementById('tr-from-wh').value;
  var box=document.getElementById('tr-lots');
  if(!pid||!wh){ box.textContent=''; return; }
  var lots=D.lots.filter(function(l){return String(l.productId)===String(pid)&&String(l.warehouseId)===String(wh)&&num(l.qty)>0;});
  box.textContent='Lot tersedia di gudang asal untuk '+pname(D.products,pid)+': '+(lots.length?lots.map(function(l){return l.lotNumber+' ('+num(l.qty)+')';}).join(', '):'—');
}
function addWarehouse(){
  var name=document.getElementById('wh-name').value.trim();
  if(!name){ toast('Nama gudang wajib diisi.'); return; }
  gas('gasSave','tk_warehouses',{name:name, code:document.getElementById('wh-code').value.trim(), address:document.getElementById('wh-addr').value.trim(), active:true}).then(function(res){
    if(!res.ok){ toast(res.error||'Gagal.'); return; } toast('Gudang ditambahkan.'); load();
  }).catch(function(e){ toast('Gagal: '+(e&&e.message?e.message:e)); });
}
function toggleWh(id,active){
  var w=D.warehouses.find(function(x){return String(x.id)===String(id);}); if(!w) return;
  gas('gasSave','tk_warehouses',Object.assign({},w,{active:active})).then(function(res){ if(!res.ok){toast(res.error||'Gagal.');return;} load(); });
}
function delWarehouse(id){
  if(D.warehouses.length<=1){ toast('Tidak bisa menghapus gudang terakhir.'); return; }
  if(D.lots.some(function(l){return String(l.warehouseId)===String(id)&&num(l.qty)>0;})){ toast('Gudang masih berisi stok lot. Pindahkan dulu stoknya.'); return; }
  if(!confirm('Hapus gudang ini beserta lokasinya?')) return;
  gas('gasDelete','tk_warehouses',id).then(function(res){ if(!res.ok){toast(res.error||'Gagal.');return;} toast('Gudang dihapus.'); load(); });
}
function addLocation(){
  var wh=document.getElementById('loc-wh').value, name=document.getElementById('loc-name').value.trim();
  if(!wh||!name){ toast('Pilih gudang dan isi nama lokasi.'); return; }
  gas('gasSave','tk_locations',{warehouseId:wh, name:name, code:document.getElementById('loc-code').value.trim()}).then(function(res){
    if(!res.ok){ toast(res.error||'Gagal.'); return; } toast('Lokasi ditambahkan.'); load();
  }).catch(function(e){ toast('Gagal: '+(e&&e.message?e.message:e)); });
}
function delLocation(id){
  if(D.lots.some(function(l){return String(l.locationId)===String(id)&&num(l.qty)>0;})){ toast('Lokasi masih berisi stok lot. Pindahkan dulu stoknya.'); return; }
  gas('gasDelete','tk_locations',id).then(function(res){ if(!res.ok){toast(res.error||'Gagal.');return;} toast('Lokasi dihapus.'); load(); });
}
function doTransfer(){
  var pid=document.getElementById('tr-product').value, qty=num(document.getElementById('tr-qty').value);
  var fw=document.getElementById('tr-from-wh').value, fl=document.getElementById('tr-from-loc').value;
  var tw=document.getElementById('tr-to-wh').value, tl=document.getElementById('tr-to-loc').value;
  if(!pid||qty<=0||!fw||!tw){ toast('Isi produk, jumlah, gudang asal dan gudang tujuan.'); return; }
  gas('gasTransferStock', TOKEN, pid, qty, fw, fl||'', tw, tl||'').then(function(res){
    if(!res.ok){ toast(res.error||'Gagal pindah stok.'); return; }
    toast('Stok dipindahkan (FEFO). Total stok produk tidak berubah.'); load();
  }).catch(function(e){ toast('Gagal: '+(e&&e.message?e.message:e)); });
}
navWithToken();
document.querySelectorAll('#main-nav a[data-slug="gudang"]').forEach(function(a){a.classList.add('active');});
authProbe().then(load);
''')

# ======================================================================
# 4. LOT — parity Lots.jsx
# ======================================================================
add('Lot.html', 'Lot, Serial & Kedaluwarsa', 'lot', r'''
<h1>Lot, Serial &amp; Kedaluwarsa</h1>
<p class="muted" style="margin-bottom:20px">FEFO: keluarkan lot yang paling dekat kedaluwarsa dulu.</p>
<div class="dangerbox" id="exp-box" style="display:none"><b id="exp-title"></b><div id="exp-list" style="margin-top:6px"></div></div>
<div class="panel">
  <h2>Tambah lot</h2>
  <div class="rowflex">
    <div><label>Produk *</label><select id="lot-product"><option value="">— Pilih produk —</option></select></div>
    <div><label>Nomor lot *</label><input id="lot-number"></div>
    <div><label>No. serial (opsional)</label><input id="lot-serial"></div>
    <div><label>Jumlah *</label><input id="lot-qty" type="number" min="0"></div>
    <div><label>Tgl kedaluwarsa</label><input id="lot-exp" type="date"></div>
    <div><label>Gudang</label><select id="lot-wh"><option value="">— Pilih gudang —</option></select></div>
    <div><label>Lokasi</label><select id="lot-loc"><option value="">— Tanpa lokasi —</option></select></div>
    <div style="flex:0 0 auto"><label>&nbsp;</label><button class="btn" onclick="addLot()">Tambah lot</button></div>
  </div>
  <p class="muted" style="margin-top:10px">Menambah lot TIDAK mengubah stok produk — lot hanya rincian; selisihnya muncul di rekonsiliasi halaman Gudang.</p>
</div>
<div class="panel">
  <h2>Daftar lot</h2>
  <div class="rowflex" style="margin-bottom:12px">
    <div><label>Filter produk</label><select id="f-product"><option value="">Semua produk</option></select></div>
    <div style="flex:0 0 auto"><label>&nbsp;</label><button class="btn secondary" onclick="load()">Muat ulang</button></div>
  </div>
  <div style="overflow-x:auto"><table>
    <thead><tr><th>Produk</th><th>Lot / Serial</th><th>Qty</th><th>Kedaluwarsa</th><th>Gudang / Lokasi</th><th>Status</th><th></th></tr></thead>
    <tbody id="lot-body"><tr><td colspan="7" class="empty">Memuat…</td></tr></tbody>
  </table></div>
  <p class="muted" style="margin-top:10px">Saat penjualan/pengiriman, lot yang dikeluarkan mengikuti FEFO (server). Lot kedaluwarsa sebaiknya tidak dijual. Keluarkan lewat opname atau penyesuaian.</p>
</div>
''', r'''
var D={products:[],warehouses:[],locations:[],lots:[]};
function load(){
  return gas('gasAll').then(function(all){
    D.products=all.produk||[]; D.warehouses=all.tk_warehouses||[]; D.locations=all.tk_locations||[]; D.lots=all.tk_lots||[];
    render();
  }).catch(function(e){ toast('Gagal memuat: '+(e&&e.message?e.message:e)); });
}
function daysLeft(l){ if(!l.expiryDate) return null; var now=new Date(); now.setHours(0,0,0,0); return Math.ceil((new Date(l.expiryDate)-now)/86400000); }
function render(){
  var now=new Date(); now.setHours(0,0,0,0);
  var exp=D.lots.filter(function(l){ var dl=daysLeft(l); return l.expiryDate&&num(l.qty)>0&&dl!==null&&dl<=30; }).map(function(l){ return Object.assign({},l,{daysLeft:daysLeft(l),expired:daysLeft(l)<0,nearExpiry:daysLeft(l)>=0}); }).sort(function(a,b){return a.daysLeft-b.daysLeft;});
  var box=document.getElementById('exp-box');
  if(exp.length){ box.style.display='block';
    document.getElementById('exp-title').textContent=exp.filter(function(l){return l.expired;}).length+' lot kedaluwarsa, '+exp.filter(function(l){return l.nearExpiry;}).length+' lot mendekati kedaluwarsa (≤ 30 hari)';
    document.getElementById('exp-list').innerHTML=exp.slice(0,5).map(function(l){ return '<div>'+esc(pname(D.products,l.productId))+' · '+esc(l.lotNumber)+' · '+num(l.qty)+' unit · '+(l.expired?'kedaluwarsa':l.daysLeft+' hari lagi')+' ('+esc(whName(l.warehouseId))+')</div>'; }).join('')+(exp.length>5?'<div>+'+(exp.length-5)+' lot lagi</div>':'');
  } else box.style.display='none';
  var expIds={}; exp.forEach(function(l){expIds[l.id]=1;});
  var po=document.getElementById('lot-product');
  po.innerHTML='<option value="">— Pilih produk —</option>'+D.products.map(function(p){return '<option value="'+esc(p.id)+'">'+esc(p.name)+' (stok '+num(p.stock)+')</option>';}).join('');
  var fp=document.getElementById('f-product');
  var cur=fp.value; fp.innerHTML='<option value="">Semua produk</option>'+D.products.map(function(p){return '<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>';}).join(''); fp.value=cur;
  var wh=document.getElementById('lot-wh');
  wh.innerHTML='<option value="">— Pilih gudang —</option>'+D.warehouses.map(function(w){return '<option value="'+esc(w.id)+'">'+esc(w.name)+'</option>';}).join('');
  var sorted=D.lots.filter(function(l){ return !cur || String(l.productId)===String(cur); }).slice().sort(function(a,b){
    var ea=a.expiryDate?new Date(a.expiryDate):new Date('9999-12-31'); var eb=b.expiryDate?new Date(b.expiryDate):new Date('9999-12-31'); return ea-eb; });
  var tb=document.getElementById('lot-body');
  if(!sorted.length){ tb.innerHTML='<tr><td colspan="7" class="empty">Belum ada lot. Lot dicatat saat barang masuk (pembelian) atau ditambahkan manual di atas.</td></tr>'; return; }
  tb.innerHTML=sorted.map(function(l){
    var dl=daysLeft(l), expired=dl!==null&&dl<0;
    var loc=(D.locations.find(function(x){return String(x.id)===String(l.locationId);})||{}).name||'';
    var status = expired?'<span class="badge red">Kedaluwarsa</span>' : (dl!==null&&dl<=30?'<span class="badge red">'+dl+' hari lagi</span>':'<span class="badge green">Aman</span>');
    return '<tr><td><b>'+esc(pname(D.products,l.productId))+'</b></td><td>'+esc(l.lotNumber)+(l.serialNumber?' <span class="muted small">· SN '+esc(l.serialNumber)+'</span>':'')+'</td><td class="num">'+num(l.qty)+'</td><td>'+(l.expiryDate?'<span style="'+(expIds[l.id]?'color:#F87171;font-weight:600':'')+'">'+fmtDate(l.expiryDate)+'</span>':'<span class="muted">—</span>')+'</td><td class="small">'+esc(whName(l.warehouseId))+(loc?' / '+esc(loc):'')+'</td><td>'+status+'</td><td style="text-align:right"><a href="#" style="color:#F87171" onclick="delLot(\''+esc(l.id)+'\');return false;">Hapus</a></td></tr>';
  }).join('');
}
function whName(id){ var w=D.warehouses.find(function(x){return String(x.id)===String(id);}); return w?w.name:'—'; }
document.getElementById('lot-wh').addEventListener('change', function(){
  var el=document.getElementById('lot-loc'); var wid=this.value;
  el.innerHTML='<option value="">— Tanpa lokasi —</option>'+D.locations.filter(function(l){return String(l.warehouseId)===String(wid);}).map(function(l){return '<option value="'+esc(l.id)+'">'+esc(l.name)+'</option>';}).join('');
});
document.getElementById('f-product').addEventListener('change', render);
function addLot(){
  var pid=document.getElementById('lot-product').value, ln=document.getElementById('lot-number').value.trim();
  if(!pid||!ln){ toast('Produk dan nomor lot wajib diisi.'); return; }
  gas('gasSave','tk_lots',{productId:pid, lotNumber:ln, serialNumber:document.getElementById('lot-serial').value.trim(), qty:Math.max(0,num(document.getElementById('lot-qty').value)), expiryDate:document.getElementById('lot-exp').value||'', warehouseId:document.getElementById('lot-wh').value||'', locationId:document.getElementById('lot-loc').value||''}).then(function(res){
    if(!res.ok){ toast(res.error||'Gagal.'); return; } toast('Lot '+ln+' ditambahkan.'); load();
  }).catch(function(e){ toast('Gagal: '+(e&&e.message?e.message:e)); });
}
function delLot(id){ gas('gasDelete','tk_lots',id).then(function(res){ if(!res.ok){toast(res.error||'Gagal.');return;} toast('Lot dihapus.'); load(); }); }
navWithToken();
document.querySelectorAll('#main-nav a[data-slug="lot"]').forEach(function(a){a.classList.add('active');});
authProbe().then(load);
''')

# ======================================================================
# 5. JEJAK STOK — parity StockMoves.jsx (baca-saja + CSV)
# ======================================================================
add('JejakStok.html', 'Jejak Pergerakan Stok', 'jejak-stok', r'''
<h1>Jejak Pergerakan Stok</h1>
<p class="muted" style="margin-bottom:20px">Setiap stok masuk &amp; keluar tercatat: sumber → tujuan, lot, dan pengguna.</p>
<div style="margin-bottom:16px;text-align:right"><button class="btn secondary" onclick="exportCsv()">Unduh CSV</button> <button class="btn secondary" onclick="load()">Muat ulang</button></div>
<div class="grid">
  <div class="card"><div class="label">Total Pergerakan</div><div class="val" id="kpi-total">…</div></div>
  <div class="card g"><div class="label">Stok Masuk</div><div class="val" id="kpi-in">…</div></div>
  <div class="card r"><div class="label">Stok Keluar</div><div class="val" id="kpi-out">…</div></div>
</div>
<div class="panel">
  <h2>Filter</h2>
  <div class="rowflex">
    <div><label>Dari tanggal</label><input type="date" id="f-from"></div>
    <div><label>Sampai tanggal</label><input type="date" id="f-to"></div>
    <div><label>Produk</label><select id="f-product"><option value="">Semua produk</option></select></div>
    <div><label>Tipe</label><select id="f-type"><option value="">Semua tipe</option><option value="sale">Penjualan</option><option value="purchase">Pembelian</option><option value="opname">Opname</option><option value="production">Produksi</option><option value="return">Retur</option><option value="delivery">Pengiriman / Pindah Gudang</option><option value="adjustment">Penyesuaian</option><option value="subcontract">Penitipan</option></select></div>
    <div><label>Gudang</label><select id="f-wh"><option value="">Semua gudang</option></select></div>
    <div style="flex:0 0 auto"><label>&nbsp;</label><button class="btn secondary" onclick="resetFilter()">Reset filter</button></div>
  </div>
</div>
<div class="panel">
  <h2 id="hist-title">Riwayat pergerakan</h2>
  <div style="overflow-x:auto"><table>
    <thead><tr><th>Tanggal</th><th>Produk</th><th>Qty</th><th>Tipe</th><th>Dari → Ke</th><th>Lot</th><th>Ref</th><th>Pengguna</th></tr></thead>
    <tbody id="mv-body"><tr><td colspan="8" class="empty">Memuat…</td></tr></tbody>
  </table></div>
  <p class="muted" style="margin-top:10px">Catatan: jejak mulai tercatat sejak fitur ini dipasang. Pergerakan sebelum itu tidak punya riwayat dan tidak bisa dipulihkan.</p>
</div>
''', r'''
var D={products:[],warehouses:[],moves:[]};
var TYPE_LABELS={sale:'Penjualan',purchase:'Pembelian',opname:'Opname',production:'Produksi',return:'Retur',delivery:'Pengiriman / Pindah Gudang',adjustment:'Penyesuaian',subcontract:'Penitipan'};
function load(){
  return gas('gasAll').then(function(all){
    D.products=all.produk||[]; D.warehouses=all.tk_warehouses||[]; D.moves=all.tk_stock_moves||[];
    var fp=document.getElementById('f-product');
    fp.innerHTML='<option value="">Semua produk</option>'+D.products.map(function(p){return '<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>';}).join('');
    var fw=document.getElementById('f-wh');
    fw.innerHTML='<option value="">Semua gudang</option>'+D.warehouses.map(function(w){return '<option value="'+esc(w.name)+'">'+esc(w.name)+'</option>';}).join('');
    render();
  }).catch(function(e){ toast('Gagal memuat: '+(e&&e.message?e.message:e)); });
}
function filtered(){
  var ff=document.getElementById('f-from').value, ft=document.getElementById('f-to').value;
  var fp=document.getElementById('f-product').value, ty=document.getElementById('f-type').value, wh=document.getElementById('f-wh').value;
  return D.moves.filter(function(m){
    var d=String(m.date||'').slice(0,10);
    if(ff&&d<ff) return false; if(ft&&d>ft) return false;
    if(fp&&String(m.productId)!==String(fp)) return false;
    if(ty&&m.type!==ty) return false;
    if(wh){ var hay=(m.from||'')+' '+(m.to||''); if(hay.indexOf(wh)===-1) return false; }
    return true;
  }).slice().reverse();
}
function render(){
  var rows=filtered();
  document.getElementById('kpi-total').textContent=rows.length;
  document.getElementById('kpi-in').textContent='+'+rows.filter(function(m){return num(m.qty)>0;}).reduce(function(s,m){return s+num(m.qty);},0);
  document.getElementById('kpi-out').textContent='−'+rows.filter(function(m){return num(m.qty)<0;}).reduce(function(s,m){return s+Math.abs(num(m.qty));},0);
  document.getElementById('hist-title').textContent='Riwayat pergerakan ('+rows.length+')';
  var tb=document.getElementById('mv-body');
  if(!rows.length){ tb.innerHTML='<tr><td colspan="8" class="empty">Belum ada pergerakan stok yang tercatat. Pergerakan baru (penjualan, pembelian, opname, produksi, retur, pengiriman) akan muncul di sini otomatis.</td></tr>'; return; }
  tb.innerHTML=rows.map(function(m){
    var q=num(m.qty);
    return '<tr><td class="small">'+fmtDT(m.date)+'</td><td><b>'+esc(m.productName||pname(D.products,m.productId))+'</b></td><td><b style="color:'+(q>0?'#4ADE80':'#F87171')+'">'+(q>0?'+':'')+q+'</b></td><td><span class="badge '+(q>0?'green':'')+'">'+esc(TYPE_LABELS[m.type]||m.type||'—')+'</span></td><td class="small">'+esc(m.from||'—')+(m.to?' → '+esc(m.to):'')+'</td><td>'+esc(m.lot||'—')+'</td><td class="small">'+esc(m.ref||'—')+'</td><td class="small">'+esc(m.user||'—')+'</td></tr>';
  }).join('');
}
function resetFilter(){ ['f-from','f-to','f-product','f-type','f-wh'].forEach(function(id){document.getElementById(id).value='';}); render(); }
['f-from','f-to','f-product','f-type','f-wh'].forEach(function(id){ document.getElementById(id).addEventListener('change', render); });
function exportCsv(){
  var rows=filtered();
  var safe=function(v){
    if(v==null) return '';
    if(typeof v==='number') return String(v);
    var s=String(v);
    if(/^-?\d+(\.\d+)?$/.test(s.trim())) return s;
    return /^[ \t]*[=+\-@|%]/.test(s) ? "'"+s : s;
  };
  var q=function(v){ return '"'+safe(v).replace(/"/g,'""')+'"'; };
  var header='Tanggal,Produk,Qty,Tipe,Ref,Dari,Ke,Lot,Pengguna\n';
  var body=rows.map(function(m){ return [m.date, q(m.productName||''), num(m.qty), TYPE_LABELS[m.type]||m.type, q(m.ref||''), q(m.from||''), q(m.to||''), m.lot||'', m.user||''].join(','); }).join('\n');
  var blob=new Blob([header+body],{type:'text/csv'});
  var a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='jejak-stok-'+todayStr()+'.csv'; a.click(); URL.revokeObjectURL(a.href);
}
navWithToken();
document.querySelectorAll('#main-nav a[data-slug="jejak-stok"]').forEach(function(a){a.classList.add('active');});
authProbe().then(load);
''')

# ======================================================================
# 6. PRODUKSI (Paket/Bundle) — parity Bundles.jsx
# ======================================================================
add('Produksi.html', 'Produksi & Paket', 'produksi', r'''
<h1>Produksi &amp; Paket</h1>
<p class="muted" style="margin-bottom:20px">Buat paket/racikan dari komponen: komponen keluar stok, paket masuk stok dan muncul di Kasir.</p>
<div class="panel">
  <h2>Buat paket / produksi (komponen otomatis keluar dari stok)</h2>
  <div class="rowflex" style="margin-bottom:12px">
    <div><label>Nama paket *</label><input id="b-name"></div>
    <div><label>Harga jual</label><input id="b-price" type="number" min="0"></div>
    <div><label>Jumlah buat</label><input id="b-qty" type="number" min="1" value="10"></div>
    <div><label>Tambah komponen</label><select id="b-add"><option value="">+ Tambah komponen…</option></select></div>
  </div>
  <div id="b-items" style="margin-bottom:10px"></div>
  <p class="small" id="b-cost"></p>
  <p class="small" id="b-warn" style="color:#F87171"></p>
  <button class="btn" onclick="createBundle()">Produksi</button>
  <p class="muted" style="margin-top:10px">Tidak ada ubah/hapus paket di UI React — begitu juga di sini. Perbaikan dari React: pengurangan stok komponen di GAS menulis jejak pergerakan tipe Produksi (di React tanpa jejak).</p>
</div>
<div class="panel">
  <h2>Paket aktif (muncul di Kasir)</h2>
  <div id="bundle-grid" class="grid" style="grid-template-columns:repeat(auto-fill,minmax(240px,1fr))"></div>
</div>
''', r'''
var D={products:[],bundles:[],boms:[],purchases:[]};
var items=[]; var AVCO={};
function load(){
  return gas('gasAll').then(function(all){
    D.products=all.produk||[]; D.bundles=all.tk_bundles||[]; D.boms=all.tk_boms||[]; D.purchases=all.pembelian||[];
    AVCO=avcoMap(D.products,D.purchases);
    var sel=document.getElementById('b-add');
    sel.innerHTML='<option value="">+ Tambah komponen…</option>'+D.products.map(function(p){return '<option value="'+esc(p.id)+'">'+esc(p.name)+' (stok '+num(p.stock)+')</option>';}).join('');
    renderItems(); renderList();
  }).catch(function(e){ toast('Gagal memuat: '+(e&&e.message?e.message:e)); });
}
function compCost(list){
  var total=0, allKnown=true;
  list.forEach(function(it){ var c=AVCO[it.productId]; var u=c?c.avco:0; if(!c||!c.hasCost) allKnown=false; total+=num(it.qty)*u; });
  return {total:total, allKnown:allKnown};
}
function renderItems(){
  var box=document.getElementById('b-items');
  box.innerHTML=items.map(function(it,i){
    return '<span class="pill">'+esc(pname(D.products,it.productId))+' <input type="number" min="1" value="'+num(it.qty)+'" style="width:56px;margin:0;padding:4px 6px" onchange="setItemQty('+i+',this.value)"> <a href="#" style="color:#F87171" onclick="delItem('+i+');return false;">✕</a></span>';
  }).join('');
  var makeQty=Math.max(1,num(document.getElementById('b-qty').value)||10);
  var c=compCost(items);
  var price=num(document.getElementById('b-price').value);
  document.getElementById('b-cost').innerHTML = items.length ? 'Biaya komponen/paket: <b>'+rp(c.total)+(c.allKnown?'':' (sebagian komponen belum pernah dibeli, jadi harga beli belum diketahui)')+'</b>'+(document.getElementById('b-price').value!==''?' · margin: <b style="color:'+((price-c.total)>=0?'#4ADE80':'#F87171')+'">'+rp(price-c.total)+'</b>':'') : '';
  var insuff=items.filter(function(it){ var p=D.products.find(function(x){return String(x.id)===String(it.productId);}); return p&&num(p.stock)<num(it.qty)*makeQty; });
  document.getElementById('b-warn').textContent = insuff.length ? 'Stok kurang untuk: '+insuff.map(function(it){return pname(D.products,it.productId);}).join(', ')+'. Stok komponen akan menjadi minus bila tetap diproduksi.' : '';
}
function setItemQty(i,v){ items[i].qty=Math.max(1,num(v)||1); renderItems(); }
function delItem(i){ items.splice(i,1); renderItems(); }
document.getElementById('b-add').addEventListener('change', function(){ if(this.value){ items.push({productId:this.value, qty:1}); this.value=''; renderItems(); } });
['b-qty','b-price'].forEach(function(id){ document.getElementById(id).addEventListener('input', renderItems); });
function createBundle(){
  var name=document.getElementById('b-name').value.trim();
  if(!name||!items.length){ toast('Nama paket wajib diisi dan minimal 1 komponen.'); return; }
  gas('gasCreateBundle', TOKEN, {name:name, price:num(document.getElementById('b-price').value), makeQty:Math.max(1,num(document.getElementById('b-qty').value)||10), items:items}).then(function(res){
    if(!res.ok){ toast(res.error||'Gagal membuat paket.'); return; }
    if(res.warnings&&res.warnings.length) toast('Paket dibuat. Peringatan: '+res.warnings.join(' ')); else toast('Paket dibuat.');
    document.getElementById('b-name').value=''; document.getElementById('b-price').value=''; items=[]; load();
  }).catch(function(e){ toast('Gagal: '+(e&&e.message?e.message:e)); });
}
function renderList(){
  var grid=document.getElementById('bundle-grid');
  if(!D.bundles.length){ grid.innerHTML='<p class="empty">Belum ada paket.</p>'; return; }
  grid.innerHTML=D.bundles.map(function(b){
    var bl=parseItems(b.items);
    var c=compCost(bl);
    var bom=D.boms.find(function(x){return String(x.productId)==='bundle:'+String(b.id)&&x.active;});
    return '<div class="card"><b>'+esc(b.name)+'</b><div style="color:var(--primary);font-weight:700">'+rp(b.price)+'</div>'
      +'<div class="small muted" style="margin-top:6px">'+bl.map(function(i){return num(i.qty)+'× '+esc(pname(D.products,i.productId));}).join(' + ')+'</div>'
      +'<div class="small muted">stok '+num(b.stock)+'</div>'
      +'<div class="small" style="margin-top:6px">Biaya komponen: <b>'+rp(c.total)+(c.allKnown?'':' (sebagian harga beli belum diketahui)')+'</b> · margin <b style="color:'+((num(b.price)-c.total)>=0?'#4ADE80':'#F87171')+'">'+rp(num(b.price)-c.total)+'</b></div>'
      +'<div class="small muted">BoM: '+(bom?'v'+num(bom.version)+' (lihat di Manufaktur)':'—')+'</div></div>';
  }).join('');
}
navWithToken();
document.querySelectorAll('#main-nav a[data-slug="produksi"]').forEach(function(a){a.classList.add('active');});
authProbe().then(load);
''')

# ======================================================================
# 7. MANUFAKTUR — parity Manufacturing.jsx (5 tab)
# ======================================================================
add('Manufaktur.html', 'Manufaktur', 'manufaktur', r'''
<h1>Manufaktur</h1>
<p class="muted" style="margin-bottom:20px">BoM berversi → MO → Work Order → Costing/HPP → Jurnal. Alur: Draft → Dikonfirmasi (komponen dicadangkan) → Berjalan (komponen keluar stok) → Selesai (produk jadi masuk stok).</p>
<div class="tabs" id="tabs">
  <button data-tab="bom" class="active" onclick="showTab('bom')">Bill of Materials</button>
  <button data-tab="mo" onclick="showTab('mo')">Manufacturing Order</button>
  <button data-tab="wo" onclick="showTab('wo')">Work Order</button>
  <button data-tab="wc" onclick="showTab('wc')">Work Center</button>
  <button data-tab="costing" onclick="showTab('costing')">Costing &amp; Jurnal</button>
</div>
<p id="mo-error" style="color:#F87171;margin-bottom:12px"></p>

<div class="tabpane active" id="tab-bom">
  <div class="panel">
    <h2 id="bom-form-title">Buat Bill of Materials</h2>
    <div class="rowflex" style="margin-bottom:10px">
      <div><label>Produk jadi *</label><select id="bom-product"><option value="">— Pilih produk —</option></select></div>
      <div><label>Tambah komponen</label><select id="bom-add"><option value="">+ Tambah komponen…</option></select></div>
      <div style="flex:0 0 auto"><label>&nbsp;</label><button class="btn" id="bom-save" onclick="saveBom()">Simpan BoM</button> <button class="btn secondary" id="bom-cancel" style="display:none" onclick="cancelEditBom()">Batal ubah</button></div>
    </div>
    <div id="bom-lines"></div>
    <p class="small" id="bom-cost"></p>
  </div>
  <div class="panel"><h2>Daftar BoM</h2><div id="bom-list"></div></div>
</div>

<div class="tabpane" id="tab-mo">
  <div class="panel">
    <h2>Buat Manufacturing Order dari BoM</h2>
    <div class="rowflex">
      <div><label>BoM (produk jadi) *</label><select id="mo-bom"><option value="">— Pilih BoM aktif —</option></select></div>
      <div><label>Jumlah rencana *</label><input id="mo-qty" type="number" min="1" value="10"></div>
      <div><label>Mulai</label><input id="mo-start" type="date"></div>
      <div><label>Selesai</label><input id="mo-end" type="date"></div>
      <div><label>Overhead (Rp)</label><input id="mo-overhead" type="number" min="0" value="0"></div>
      <div style="flex:0 0 auto"><label>&nbsp;</label><button class="btn" onclick="saveMo()">Buat MO</button></div>
    </div>
  </div>
  <div class="panel"><h2>Daftar Manufacturing Order</h2><div id="mo-list"></div></div>
</div>

<div class="tabpane" id="tab-wo">
  <div class="panel">
    <h2>Work Order — tahapan kerja per MO</h2>
    <div class="rowflex" style="margin-bottom:12px">
      <div><label>Manufacturing Order *</label><select id="wo-mo"><option value="">— Pilih MO —</option></select></div>
    </div>
    <div id="wo-form" style="display:none">
      <div class="rowflex" style="margin-bottom:10px">
        <div><label>Nama tahap (mis. potong) *</label><input id="wo-name"></div>
        <div><label>Work center</label><select id="wo-wc"><option value="">— Pilih —</option></select></div>
        <div><label>Penanggung jawab</label><select id="wo-assignee"><option value="">— Pilih pegawai —</option></select></div>
        <div><label>Jam rencana</label><input id="wo-hours" type="number" min="0" step="0.5"></div>
        <div><label>Tarif/jam (Rp)</label><input id="wo-rate" type="number" min="0"></div>
        <div style="flex:0 0 auto"><label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="wo-sub"> Subkontrak ke pemasok</label></div>
        <div id="wo-sub-fields" style="display:none;flex-basis:100%">
          <div class="rowflex">
            <div><label>Pemasok subkontrak</label><select id="wo-supplier"><option value="">— Pilih pemasok —</option></select></div>
            <div><label>Biaya subkontrak (Rp)</label><input id="wo-subcost" type="number" min="0"></div>
          </div>
        </div>
        <div style="flex:0 0 auto"><label>&nbsp;</label><button class="btn" onclick="saveWo()">Tambah tahap</button></div>
      </div>
      <div id="wo-list"></div>
      <p class="muted small">Subkontrak: barang yang dikirim ke pemasok dicatat sebagai penitipan (keluar lalu masuk kembali), bukan penjualan. Jejaknya ada di tab Costing &amp; Jurnal.</p>
    </div>
  </div>
</div>

<div class="tabpane" id="tab-wc">
  <div class="panel">
    <h2>Work Center</h2>
    <div class="rowflex">
      <div><label>Nama (mis. Meja Potong) *</label><input id="wc-name"></div>
      <div><label>Kapasitas (mesin/orang)</label><input id="wc-cap" type="number" min="1" value="1"></div>
      <div><label>Tarif/jam (Rp)</label><input id="wc-rate" type="number" min="0"></div>
      <div><label>Catatan</label><input id="wc-notes"></div>
      <div style="flex:0 0 auto"><label>&nbsp;</label><button class="btn" onclick="saveWc()">Tambah work center</button></div>
    </div>
  </div>
  <div class="panel"><h2>Daftar work center</h2><div id="wc-list" class="grid" style="grid-template-columns:repeat(auto-fill,minmax(240px,1fr))"></div></div>
</div>

<div class="tabpane" id="tab-costing">
  <div class="panel">
    <h2>Costing produksi per MO</h2>
    <div class="rowflex" style="margin-bottom:12px">
      <div><label>Manufacturing Order</label><select id="cost-mo"><option value="">— Pilih MO —</option></select></div>
    </div>
    <div id="cost-detail"></div>
  </div>
  <div class="panel"><h2>Jurnal produksi (akun 1300 Persediaan · 5100 HPP · 5200 Beban Operasional)</h2><div id="journal-list"></div></div>
  <div class="panel"><h2>Jejak pergerakan stok produksi</h2><div id="moves-list"></div></div>
</div>
<p class="muted">Catatan: nomor MO dari counter server (MO-001 dst), bukan jumlah baris. Biaya operasi dihitung dari work order berstatus Selesai — sama seperti HPP yang ditulis server saat MO selesai.</p>
''', r'''
var D={products:[],employees:[],suppliers:[],boms:[],mos:[],wcs:[],wos:[],journal:[],moves:[],purchases:[]};
var AVCO={};
var bomProduct='', bomLines=[], editBomId=null;
var finishQty={}, woHours={};
function load(){
  return gas('gasAll').then(function(all){
    D.products=all.produk||[]; D.employees=all.pegawai||[]; D.suppliers=all.pemasok||[];
    D.boms=all.tk_boms||[]; D.mos=all.tk_mos||[]; D.wcs=all.tk_work_centers||[];
    D.wos=all.tk_work_orders||[]; D.journal=all.tk_journal||[]; D.moves=all.tk_stock_moves||[];
    D.purchases=all.pembelian||[];
    AVCO=avcoMap(D.products,D.purchases);
    renderAll();
  }).catch(function(e){ toast('Gagal memuat: '+(e&&e.message?e.message:e)); });
}
function showTab(t){
  document.querySelectorAll('#tabs button').forEach(function(b){ b.classList.toggle('active', b.getAttribute('data-tab')===t); });
  document.querySelectorAll('.tabpane').forEach(function(p){ p.classList.toggle('active', p.id==='tab-'+t); });
}
function compUnitCost(pid, visited){
  visited=visited||{};
  var sub=D.boms.find(function(b){return String(b.productId)===String(pid)&&b.active;});
  if(sub && !visited[sub.id]){ visited[sub.id]=1; var t=0; parseItems(sub.lines).forEach(function(l){ t+=num(l.qty)*compUnitCost(l.productId, visited); }); return {cost:t, hasCost:true, sub:true}; }
  var c=AVCO[pid]; return {cost:c?c.avco:0, hasCost:!!(c&&c.hasCost), sub:false};
}
function bomCostPerUnit(bom){
  var t=0; parseItems(bom.lines).forEach(function(l){ t+=num(l.qty)*compUnitCost(l.productId,{}).cost; }); return t;
}
function activeBom(pid){ return D.boms.find(function(b){return String(b.productId)===String(pid)&&b.active;}); }
function reservedQty(pid, excludeMoId){
  var r=0;
  D.mos.forEach(function(mo){ if(String(mo.id)===String(excludeMoId)) return; if(mo.status!=='Dikonfirmasi'&&mo.status!=='Berjalan') return;
    parseItems(mo.components).forEach(function(c){ if(String(c.productId)===String(pid)) r+=Math.max(0,num(c.qtyNeeded)-num(c.qtyConsumed)); }); });
  return r;
}
function availStock(pid, excludeMoId){ var p=D.products.find(function(x){return String(x.id)===String(pid);}); return num(p?p.stock:0)-reservedQty(pid,excludeMoId); }
function woCost(w){ return w.subcontract ? num(w.subcontractCost) : num(w.hoursActual)*num(w.hourlyRate); }
function renderAll(){ renderBom(); renderMo(); renderWo(); renderWc(); renderCosting(); }
function renderBom(){
  var bp=document.getElementById('bom-product');
  bp.innerHTML='<option value="">— Pilih produk —</option>'+D.products.map(function(p){return '<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>';}).join('');
  bp.value=bomProduct;
  var add=document.getElementById('bom-add');
  add.innerHTML='<option value="">+ Tambah komponen…</option>'+D.products.filter(function(p){return String(p.id)!==String(bomProduct);}).map(function(p){ var a=AVCO[p.id]; return '<option value="'+esc(p.id)+'">'+esc(p.name)+' (stok '+num(p.stock)+(a&&a.hasCost?' · '+rp(a.avco):' · harga beli belum ada')+')</option>'; }).join('');
  document.getElementById('bom-lines').innerHTML=bomLines.map(function(l,i){
    var c=compUnitCost(l.productId,{});
    return '<span class="pill">'+esc(pname(D.products,l.productId))+(c.sub?' (sub-BoM)':'')+' <input type="number" min="1" value="'+num(l.qty)+'" style="width:56px;margin:0;padding:4px 6px" onchange="setBomQty('+i+',this.value)"> <span class="muted">× '+(c.hasCost?rp(c.cost):'—')+'</span> <a href="#" style="color:#F87171" onclick="delBomLine('+i+');return false;">✕</a></span>';
  }).join('');
  var est=bomLines.reduce(function(s,l){return s+num(l.qty)*compUnitCost(l.productId,{}).cost;},0);
  document.getElementById('bom-cost').textContent = bomLines.length ? 'Perkiraan biaya bahan per unit: '+rp(est)+' · harga komponen memakai AVCO dari riwayat pembelian (komponen yang punya BoM sendiri dihitung dari sub-BoM-nya).' : '';
  document.getElementById('bom-form-title').textContent = editBomId ? 'Buat versi baru BoM (versi lama tetap tersimpan)' : 'Buat Bill of Materials';
  document.getElementById('bom-save').textContent = editBomId ? 'Simpan sebagai versi baru' : 'Simpan BoM';
  document.getElementById('bom-cancel').style.display = editBomId ? '' : 'none';
  var list=document.getElementById('bom-list');
  if(!D.boms.length){ list.innerHTML='<p class="empty">Belum ada BoM. Buat BoM dulu, atau buat paket di halaman Produksi &amp; Paket (paket otomatis punya BoM).</p>'; return; }
  list.innerHTML=D.boms.slice().reverse().map(function(b){
    var isBundle=String(b.productId).indexOf('bundle:')===0;
    var lines=parseItems(b.lines).map(function(l){return num(l.qty)+'× '+esc(pname(D.products,l.productId))+' ('+rp(compUnitCost(l.productId,{}).cost)+')';}).join(' + ')||'Tanpa komponen';
    var price= isBundle?0:num((D.products.find(function(p){return String(p.id)===String(b.productId);})||{}).price);
    return '<div class="panel" style="margin-bottom:12px"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b>'+esc(b.name)+'</b>'+badgeFor(b.active?'Aktif':'Nonaktif')+'<span class="badge">v'+num(b.version)+(b.active?' · aktif':'')+'</span>'+(isBundle?'<span class="badge">BoM paket</span>':'')+'<span style="margin-left:auto">Biaya bahan/unit: <b style="color:var(--primary)">'+rp(bomCostPerUnit(b))+'</b></span>'+(!isBundle?'<button class="btn secondary" onclick="startEditBom(\''+esc(b.id)+'\')">Ubah (versi baru)</button>':'')+'</div><div class="small muted" style="margin-top:6px">'+lines+'</div><div class="small muted">Harga jual produk: '+rp(price)+' · dibuat '+fmtDate(b.createdAt)+'</div></div>';
  }).join('');
}
document.getElementById('bom-product').addEventListener('change', function(){ bomProduct=this.value; renderBom(); });
document.getElementById('bom-add').addEventListener('change', function(){ if(this.value){ bomLines.push({productId:this.value, qty:1}); this.value=''; renderBom(); } });
function setBomQty(i,v){ bomLines[i].qty=Math.max(1,num(v)||1); renderBom(); }
function delBomLine(i){ bomLines.splice(i,1); renderBom(); }
function saveBom(){
  if(!bomProduct||!bomLines.length){ toast('Pilih produk jadi dan minimal 1 komponen.'); return; }
  var p = editBomId ? gas('gasReviseBom', TOKEN, editBomId, bomLines) : gas('gasCreateBom', TOKEN, {productId:bomProduct, name:(D.products.find(function(x){return String(x.id)===String(bomProduct);})||{}).name||'', lines:bomLines});
  p.then(function(res){ if(!res.ok){ toast(res.error||'Gagal menyimpan BoM.'); return; } toast('BoM disimpan.'); bomProduct=''; bomLines=[]; editBomId=null; load(); })
   .catch(function(e){ toast('Gagal: '+(e&&e.message?e.message:e)); });
}
function startEditBom(id){ var b=D.boms.find(function(x){return String(x.id)===String(id);}); if(!b) return; editBomId=id; bomProduct=b.productId; bomLines=parseItems(b.lines).map(function(l){return {productId:l.productId, qty:l.qty};}); showTab('bom'); renderBom(); window.scrollTo({top:0}); }
function cancelEditBom(){ editBomId=null; bomProduct=''; bomLines=[]; renderBom(); }
function renderMo(){
  var sel=document.getElementById('mo-bom');
  var act=D.boms.filter(function(b){return b.active&&String(b.productId).indexOf('bundle:')!==0;});
  sel.innerHTML='<option value="">— Pilih BoM aktif —</option>'+act.map(function(b){return '<option value="'+esc(b.id)+'">'+esc(b.name)+' v'+num(b.version)+' · '+rp(bomCostPerUnit(b))+'/unit</option>';}).join('');
  document.getElementById('mo-start').value=document.getElementById('mo-start').value||todayStr();
  document.getElementById('mo-end').value=document.getElementById('mo-end').value||todayStr();
  var list=document.getElementById('mo-list');
  if(!D.mos.length){ list.innerHTML='<p class="empty">Belum ada MO.</p>'; return; }
  list.innerHTML=D.mos.slice().reverse().map(function(mo){
    var comps=parseItems(mo.components);
    var compCost=comps.reduce(function(s,c){return s+num(c.qtyNeeded)*num(c.unitCost);},0);
    var shorts=[];
    comps.forEach(function(c){ var avail=availStock(c.productId, mo.id); if(mo.status!=='Selesai'&&mo.status!=='Dibatalkan'&&avail<num(c.qtyNeeded)-num(c.qtyConsumed)) shorts.push({productId:c.productId, short:num(c.qtyNeeded)-num(c.qtyConsumed)-avail}); });
    var compHtml=comps.map(function(c){
      var avail=availStock(c.productId, mo.id);
      var short=mo.status!=='Selesai'&&mo.status!=='Dibatalkan'&&avail<num(c.qtyNeeded)-num(c.qtyConsumed);
      return '<span class="pill" style="'+(short?'background:var(--red-bg);color:#F87171':'')+'">'+esc(pname(D.products,c.productId))+': butuh '+num(c.qtyNeeded)+(num(c.qtyConsumed)?' · terpakai '+num(c.qtyConsumed):'')+' · tersedia '+avail+' · '+rp(c.unitCost)+'/unit</span>';
    }).join('');
    var btns='';
    if(mo.status==='Draft') btns+='<button class="btn" onclick="doMo(\'confirm\',\''+esc(mo.id)+'\')">Konfirmasi (cadangkan komponen)</button>';
    if(mo.status==='Dikonfirmasi') btns+='<button class="btn" onclick="doMo(\'start\',\''+esc(mo.id)+'\')">Mulai produksi (komponen keluar)</button>';
    if(mo.status==='Berjalan') btns+='<input type="number" min="1" style="width:120px;margin:0" placeholder="Hasil (unit)" value="'+(finishQty[mo.id]!=null?finishQty[mo.id]:num(mo.qtyPlanned))+'" onchange="finishQty[\''+esc(mo.id)+'\']=this.value"> <button class="btn" onclick="doMo(\'complete\',\''+esc(mo.id)+'\')">Selesaikan (produk jadi masuk stok)</button>';
    if(mo.status==='Draft'||mo.status==='Dikonfirmasi'||mo.status==='Berjalan') btns+='<button class="btn secondary" onclick="doMo(\'cancel\',\''+esc(mo.id)+'\')">Batalkan</button>';
    if(mo.status==='Selesai'&&mo.unitCost!=null) btns+='<span class="small muted">HPP/unit: <b>'+rp(mo.unitCost)+'</b> · total biaya '+rp(mo.totalCost||0)+'</span>';
    return '<div class="panel" style="margin-bottom:12px"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b>'+esc(mo.code)+' — '+esc(mo.productName)+'</b>'+badgeFor(mo.status)+'<span class="small muted">'+fmtDate(mo.dateStart)+' → '+fmtDate(mo.dateEnd)+' · rencana '+num(mo.qtyPlanned)+' unit'+(num(mo.qtyProduced)?' · hasil '+num(mo.qtyProduced)+' unit':'')+'</span><span style="margin-left:auto" class="small">Biaya komponen: <b>'+rp(compCost)+'</b></span></div><div style="margin-top:8px">'+compHtml+'</div>'+(shorts.length?'<p class="small" style="color:#F87171;margin-top:6px">Stok tidak cukup untuk: '+shorts.map(function(s){return esc(pname(D.products,s.productId))+' (kurang '+s.short+')';}).join(', ')+'</p>':'')+'<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;align-items:center">'+btns+'</div></div>';
  }).join('');
}
function saveMo(){
  var bom=document.getElementById('mo-bom').value, qty=num(document.getElementById('mo-qty').value);
  document.getElementById('mo-error').textContent='';
  if(!bom||qty<=0){ document.getElementById('mo-error').textContent='Pilih BoM dan isi jumlah rencana lebih dari 0.'; return; }
  gas('gasCreateMO', TOKEN, {bomId:bom, qtyPlanned:qty, dateStart:document.getElementById('mo-start').value, dateEnd:document.getElementById('mo-end').value, overhead:num(document.getElementById('mo-overhead').value)}).then(function(res){
    if(!res.ok){ document.getElementById('mo-error').textContent=res.error||'Gagal membuat MO.'; return; }
    toast('MO '+res.mo.code+' dibuat (Draft).'); load();
  }).catch(function(e){ document.getElementById('mo-error').textContent='Gagal: '+(e&&e.message?e.message:e); });
}
function doMo(action,id){
  var payload={};
  if(action==='complete') payload={qtyProduced: num(finishQty[id]!=null?finishQty[id]:0)||0};
  gas('gasMoTransition', TOKEN, id, action, payload).then(function(res){
    if(!res.ok){ document.getElementById('mo-error').textContent=res.error||'Gagal memproses MO.'; return; }
    document.getElementById('mo-error').textContent=''; toast('MO '+res.mo.code+' → '+res.mo.status+'.'); load();
  }).catch(function(e){ document.getElementById('mo-error').textContent='Gagal: '+(e&&e.message?e.message:e); });
}
function renderWo(){
  var sel=document.getElementById('wo-mo');
  sel.innerHTML='<option value="">— Pilih MO —</option>'+D.mos.filter(function(m){return m.status!=='Dibatalkan';}).map(function(m){return '<option value="'+esc(m.id)+'">'+esc(m.code)+' — '+esc(m.productName)+' ('+esc(m.status)+')</option>';}).join('');
  var moId=sel.value;
  document.getElementById('wo-form').style.display=moId?'':'none';
  if(!moId) return;
  var wc=document.getElementById('wo-wc');
  wc.innerHTML='<option value="">— Pilih —</option>'+D.wcs.map(function(w){return '<option value="'+esc(w.id)+'">'+esc(w.name)+' ('+rp(w.hourlyRate)+'/jam)</option>';}).join('');
  var asg=document.getElementById('wo-assignee');
  asg.innerHTML='<option value="">— Pilih pegawai —</option>'+D.employees.map(function(p){return '<option value="'+esc(p.name)+'">'+esc(p.name)+' ('+esc(p.role||'')+')</option>';}).join('');
  var sup=document.getElementById('wo-supplier');
  sup.innerHTML='<option value="">— Pilih pemasok —</option>'+D.suppliers.map(function(s){return '<option value="'+esc(s.id)+'">'+esc(s.name)+'</option>';}).join('');
  var list=D.wos.filter(function(w){return String(w.moId)===String(moId);});
  var box=document.getElementById('wo-list');
  if(!list.length){ box.innerHTML='<p class="muted">Belum ada tahapan untuk MO ini. Contoh urutan: potong → rakit → kemas.</p>'; return; }
  box.innerHTML='<table><thead><tr><th>Urutan</th><th>Tahap</th><th>Work Center</th><th>PJ</th><th>Jam</th><th>Biaya</th><th>Status</th><th></th></tr></thead><tbody>'
    +list.map(function(wo){
      var wcName=(D.wcs.find(function(w){return String(w.id)===String(wo.workCenterId);})||{}).name||'—';
      var supName=(D.suppliers.find(function(s){return String(s.id)===String(wo.supplierId);})||{}).name||'—';
      var acts='';
      if(wo.status==='Menunggu') acts+='<button class="btn secondary" onclick="setWoStatus(\''+esc(wo.id)+'\',\'Berjalan\')">Mulai</button>';
      if(wo.status==='Berjalan') acts+='<input type="number" min="0" step="0.5" style="width:80px;margin:0" placeholder="Jam aktual" value="'+(woHours[wo.id]!=null?woHours[wo.id]:num(wo.hoursPlanned))+'" onchange="woHours[\''+esc(wo.id)+'\']=this.value"> <button class="btn" onclick="setWoStatus(\''+esc(wo.id)+'\',\'Selesai\')">Selesai</button>';
      if(wo.status!=='Selesai'&&wo.status!=='Dibatalkan') acts+=' <button class="btn secondary" onclick="setWoStatus(\''+esc(wo.id)+'\',\'Dibatalkan\')">Batal</button>';
      acts+=' <a href="#" style="color:#F87171" onclick="delWo(\''+esc(wo.id)+'\');return false;">Hapus</a>';
      return '<tr><td>'+num(wo.sequence)+'</td><td><b>'+esc(wo.name)+'</b>'+(wo.subcontract?'<div class="small muted">Subkontrak: '+esc(supName)+'</div>':'')+'</td><td>'+esc(wcName)+'</td><td>'+esc(wo.assignee||'—')+'</td><td>rencana '+num(wo.hoursPlanned)+'j'+(num(wo.hoursActual)?' · aktual '+num(wo.hoursActual)+'j':'')+'</td><td>'+rp(woCost(wo))+(wo.subcontract?' (subkontrak)':' ('+rp(wo.hourlyRate)+'/jam)')+'</td><td>'+badgeFor(wo.status)+'</td><td>'+acts+'</td></tr>';
    }).join('')+'</tbody></table>';
}
document.getElementById('wo-mo').addEventListener('change', renderWo);
document.getElementById('wo-wc').addEventListener('change', function(){ var w=D.wcs.find(function(x){return String(x.id)===String(this.value);}); if(w) document.getElementById('wo-rate').value=w.hourlyRate; });
document.getElementById('wo-sub').addEventListener('change', function(){ document.getElementById('wo-sub-fields').style.display=this.checked?'':'none'; });
function saveWo(){
  var moId=document.getElementById('wo-mo').value, name=document.getElementById('wo-name').value.trim();
  if(!moId||!name){ toast('Pilih MO dan isi nama tahap.'); return; }
  var seq=D.wos.filter(function(w){return String(w.moId)===String(moId);}).length+1;
  var row={moId:moId, name:name, sequence:seq, workCenterId:document.getElementById('wo-wc').value||'', assignee:document.getElementById('wo-assignee').value||'', status:'Menunggu', hoursPlanned:num(document.getElementById('wo-hours').value), hoursActual:0, hourlyRate:num(document.getElementById('wo-rate').value), subcontract:document.getElementById('wo-sub').checked, supplierId:document.getElementById('wo-supplier').value||'', subcontractCost:num(document.getElementById('wo-subcost').value), startedAt:'', finishedAt:'', createdAt:new Date().toISOString()};
  gas('gasSave','tk_work_orders',row).then(function(res){ if(!res.ok){toast(res.error||'Gagal.');return;} toast('Tahap ditambahkan.'); document.getElementById('wo-name').value=''; load(); });
}
function setWoStatus(id,status){
  var wo=D.wos.find(function(w){return String(w.id)===String(id);}); if(!wo) return;
  var upd=Object.assign({},wo,{status:status});
  if(status==='Berjalan') upd.startedAt=new Date().toISOString();
  if(status==='Selesai'){ upd.hoursActual=num(woHours[id]!=null?woHours[id]:wo.hoursPlanned); upd.finishedAt=new Date().toISOString(); }
  gas('gasSave','tk_work_orders',upd).then(function(res){ if(!res.ok){toast(res.error||'Gagal.');return;} load(); });
}
function delWo(id){ gas('gasDelete','tk_work_orders',id).then(function(res){ if(!res.ok){toast(res.error||'Gagal.');return;} load(); }); }
function renderWc(){
  var list=document.getElementById('wc-list');
  if(!D.wcs.length){ list.innerHTML='<p class="empty">Belum ada work center.</p>'; return; }
  list.innerHTML=D.wcs.map(function(w){
    return '<div class="card"><b>'+esc(w.name)+'</b><div class="small muted" style="margin-top:6px">Kapasitas: '+num(w.capacity)+' · Tarif: '+rp(w.hourlyRate)+'/jam</div>'+(w.notes?'<div class="small muted">'+esc(w.notes)+'</div>':'')+'<div style="margin-top:8px"><a href="#" style="color:#F87171" onclick="delWc(\''+esc(w.id)+'\');return false;">Hapus</a></div></div>';
  }).join('');
}
function saveWc(){
  var name=document.getElementById('wc-name').value.trim();
  if(!name){ toast('Nama work center wajib diisi.'); return; }
  gas('gasSave','tk_work_centers',{name:name, capacity:Math.max(1,num(document.getElementById('wc-cap').value)||1), hourlyRate:num(document.getElementById('wc-rate').value), notes:document.getElementById('wc-notes').value.trim()}).then(function(res){ if(!res.ok){toast(res.error||'Gagal.');return;} toast('Work center ditambahkan.'); load(); });
}
function delWc(id){ gas('gasDelete','tk_work_centers',id).then(function(res){ if(!res.ok){toast(res.error||'Gagal.');return;} load(); }); }
function renderCosting(){
  var sel=document.getElementById('cost-mo');
  sel.innerHTML=D.mos.map(function(m){return '<option value="'+esc(m.id)+'">'+esc(m.code)+' — '+esc(m.productName)+' ('+esc(m.status)+')</option>';}).join('');
  var mo=D.mos.find(function(m){return String(m.id)===String(sel.value);}) || D.mos.find(function(m){return m.status==='Selesai';}) || D.mos[0];
  if(mo) sel.value=mo.id;
  var box=document.getElementById('cost-detail');
  if(!mo){ box.innerHTML='<p class="empty">Belum ada MO.</p>'; }
  else {
    var comps=parseItems(mo.components);
    var compCost=comps.reduce(function(s,c){return s+num(c.qtyConsumed||c.qtyNeeded)*num(c.unitCost);},0);
    var wos=D.wos.filter(function(w){return String(w.moId)===String(mo.id)&&w.status==='Selesai';});
    var opCost=wos.reduce(function(s,w){return s+woCost(w);},0);
    var total=compCost+opCost+num(mo.overhead);
    var units=num(mo.qtyProduced)||num(mo.qtyPlanned)||1;
    var unitCost=total/units;
    var prod=D.products.find(function(p){return String(p.id)===String(mo.productId);});
    var sell=num(prod?prod.price:0);
    var row=function(l,v,b){ return '<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--card-border)"><span>'+l+'</span><b>'+(b||v)+'</b></div>'; };
    box.innerHTML=row('Biaya komponen (AVCO'+(comps.some(function(c){return !c.hasCost;})?' — sebagian komponen belum pernah dibeli':''),rp(compCost))
      +row('Biaya operasi (work order Selesai: tarif/jam × jam aktual + subkontrak)',rp(opCost))
      +row('Overhead',rp(mo.overhead))
      +row('Total biaya produksi ('+units+' unit)',rp(total))
      +row('HPP per unit',rp(unitCost))
      +row('Harga jual per unit',rp(sell))
      +'<div style="display:flex;justify-content:space-between;padding:6px 0"><span>Selisih (harga jual − HPP) per unit</span><b style="color:'+((sell-unitCost)>=0?'#4ADE80':'#F87171')+'">'+rp(sell-unitCost)+'</b></div>'
      +(wos.length?'<div style="margin-top:10px"><b class="small">Rincian work order</b>'+wos.map(function(w){return '<div style="display:flex;justify-content:space-between" class="small muted"><span>'+esc(w.name)+' ('+esc(w.status)+(w.subcontract?' · subkontrak':'')+')</span><span>'+rp(woCost(w))+'</span></div>';}).join('')+'</div>':'');
  }
  var jl=document.getElementById('journal-list');
  var pj=D.journal.filter(function(j){return j.source==='produksi'||j.source==='production';});
  if(!pj.length){ jl.innerHTML='<p class="empty">Belum ada jurnal produksi. Jurnal dibuat otomatis saat MO dimulai, selesai, atau dibatalkan setelah berjalan.</p>'; }
  else jl.innerHTML=pj.slice().reverse().map(function(j){
    return '<div class="panel" style="margin-bottom:10px"><div style="display:flex;gap:8px;flex-wrap:wrap"><b>'+esc(j.memo||'')+'</b><span class="muted small" style="margin-left:auto">'+fmtDate(j.date)+' · ref '+esc(j.ref||'')+'</span></div><table><thead><tr><th>Akun</th><th>Debit</th><th>Kredit</th></tr></thead><tbody>'+parseItems(j.lines).map(function(l){return '<tr><td>'+esc(l.account)+' — '+esc(l.accountName||'')+'</td><td>'+(num(l.debit)?rp(l.debit):'—')+'</td><td>'+(num(l.credit)?rp(l.credit):'—')+'</td></tr>';}).join('')+'</tbody></table></div>';
  }).join('');
  var ml=document.getElementById('moves-list');
  var pm=D.moves.filter(function(m){return m.type==='production'||m.type==='subcontract';});
  if(!pm.length){ ml.innerHTML='<p class="empty">Belum ada pergerakan stok produksi.</p>'; }
  else ml.innerHTML=pm.slice().reverse().slice(0,30).map(function(m){
    return '<div style="display:flex;gap:10px;padding:8px 0;border-bottom:1px solid var(--card-border);flex-wrap:wrap"><span class="badge '+(m.type==='subcontract'?'':'green')+'">'+(m.type==='subcontract'?'Penitipan':'Produksi')+'</span><span><b>'+esc(m.productName||pname(D.products,m.productId))+'</b> · '+(num(m.qty)>0?'+':'')+num(m.qty)+'</span><span class="muted small" style="margin-left:auto">'+fmtDate(m.date)+' · '+esc(m.ref||'')+'</span></div>';
  }).join('');
}
document.getElementById('cost-mo').addEventListener('change', renderCosting);
navWithToken();
document.querySelectorAll('#main-nav a[data-slug="manufaktur"]').forEach(function(a){a.classList.add('active');});
authProbe().then(load);
''')

# ======================================================================
# 8. PEMBELIAN — parity Purchases.jsx
# ======================================================================
add('Pembelian.html', 'Pembelian', 'pembelian', r'''
<h1>Pembelian</h1>
<p class="muted" style="margin-bottom:20px">Alur: Draft → Terkirim → Diterima Sebagian/Penuh → Selesai. Stok baru masuk saat barang diterima, bukan saat PO dibuat.</p>
<div class="panel">
  <h2>Buat Purchase Order (PO)</h2>
  <div class="rowflex" style="margin-bottom:12px">
    <div><label>Pemasok</label><select id="po-supplier"><option value="">— Pilih pemasok —</option></select></div>
    <div style="flex:0 0 auto"><label>&nbsp;</label><button class="btn secondary" onclick="addLine()">+ Barang</button></div>
    <div style="flex:0 0 auto"><label style="display:flex;gap:6px;align-items:center;font-weight:600"><input type="checkbox" id="po-dropship"> Dropship</label></div>
    <div id="po-so-wrap" style="display:none"><label>Sales Order pelanggan</label><select id="po-so"><option value="">— Pilih sales order —</option></select></div>
    <div style="flex:0 0 auto"><label>&nbsp;</label><button class="btn" id="po-save" onclick="saveDraft()" disabled>Simpan sebagai Draft (Rp 0)</button></div>
  </div>
  <p class="small muted" id="po-dropship-note" style="display:none">PO dropship: saat diterima, barang langsung tercatat terkirim ke pelanggan dan tidak masuk stok.</p>
  <div id="po-lines"></div>
</div>
<div class="panel">
  <h2>Riwayat pembelian</h2>
  <div id="po-error" style="color:#F87171;margin-bottom:10px"></div>
  <div id="po-list"></div>
</div>
<p class="muted">Tidak tersedia di versi GAS: pengiriman PO/RFQ lewat email/surat ke pemasok — tombol "Kirim PO" hanya mengubah status, sama seperti di React.</p>
''', r'''
var D={products:[],suppliers:[],pos:[],prices:[],sos:[]};
var lines=[]; var receiveFor=null, receiveQty={}, receiveNote='';
function load(){
  return gas('gasAll').then(function(all){
    D.products=all.produk||[]; D.suppliers=all.pemasok||[]; D.pos=(all.pembelian||[]).map(normPO);
    D.prices=all.tk_supplier_prices||[]; D.sos=all.tk_sales_orders||[];
    var sup=document.getElementById('po-supplier');
    sup.innerHTML='<option value="">— Pilih pemasok —</option>'+D.suppliers.map(function(s){return '<option value="'+esc(s.id)+'">'+esc(s.name)+'</option>';}).join('');
    var so=document.getElementById('po-so');
    so.innerHTML='<option value="">— Pilih sales order —</option>'+D.sos.map(function(o){return '<option value="'+esc(o.id)+'">'+esc(o.id)+' — '+esc(o.customerName||o.customer||o.name||'')+'</option>';}).join('');
    renderLines(); renderList();
  }).catch(function(e){ toast('Gagal memuat: '+(e&&e.message?e.message:e)); });
}
function cheapestHint(pid){
  var today=todayStr(), best=null;
  D.prices.forEach(function(r){ if(String(r.productId)!==String(pid)) return; if(r.validUntil&&String(r.validUntil).slice(0,10)<today) return; if(!best||num(r.price)<num(best.price)) best=r; });
  if(!best) return '';
  var s=D.suppliers.find(function(x){return String(x.id)===String(best.supplierId);});
  return 'Termurah: '+rp(best.price)+(s?' dari '+esc(s.name):'')+(num(best.minQty)>1?' (min. '+num(best.minQty)+')':'');
}
function addLine(){ lines.push({productId:D.products[0]?D.products[0].id:'', qty:1, cost:0}); renderLines(); }
function setLine(i,k,v){ lines[i][k]=v; renderLines(); }
function delLine(i){ lines.splice(i,1); renderLines(); }
function poTotal(){ return lines.reduce(function(s,l){return s+num(l.qty)*num(l.cost);},0); }
function renderLines(){
  var box=document.getElementById('po-lines');
  box.innerHTML=lines.map(function(l,i){
    return '<div class="rowflex" style="margin-bottom:8px"><div><label>Produk</label><select onchange="setLine('+i+',\'productId\',this.value)">'+D.products.map(function(p){return '<option value="'+esc(p.id)+'"'+(String(p.id)===String(l.productId)?' selected':'')+'>'+esc(p.name)+'</option>';}).join('')+'</select></div>'
      +'<div><label>Qty</label><input type="number" min="1" value="'+num(l.qty)+'" onchange="setLine('+i+',\'qty\',this.value)"></div>'
      +'<div><label>Harga beli</label><input type="number" min="0" value="'+num(l.cost)+'" onchange="setLine('+i+',\'cost\',this.value)"></div>'
      +'<div style="flex:0 0 auto"><label>&nbsp;</label><a href="#" style="color:#F87171" onclick="delLine('+i+');return false;">Hapus</a></div>'
      +'<div class="grow small muted">'+cheapestHint(l.productId)+'</div></div>';
  }).join('');
  var btn=document.getElementById('po-save');
  btn.disabled=!lines.length;
  btn.textContent='Simpan sebagai Draft ('+rp(poTotal())+')';
}
document.getElementById('po-dropship').addEventListener('change', function(){
  document.getElementById('po-so-wrap').style.display=this.checked?'':'none';
  document.getElementById('po-dropship-note').style.display=this.checked?'':'none';
});
function saveDraft(){
  if(!lines.length) return;
  var isDrop=document.getElementById('po-dropship').checked;
  var po={supplierId:document.getElementById('po-supplier').value||'', date:todayStr(),
    items:lines.map(function(l){return {productId:l.productId, qty:num(l.qty), cost:num(l.cost), receivedQty:0};}),
    total:poTotal(), status:'Draft', isDropship:isDrop, salesOrderId:isDrop?document.getElementById('po-so').value:'', notes:''};
  gas('gasSave','pembelian',po).then(function(res){
    if(!res.ok){ toast(res.error||'Gagal menyimpan PO.'); return; }
    toast('PO Draft disimpan.'); lines=[]; document.getElementById('po-dropship').checked=false;
    document.getElementById('po-so-wrap').style.display='none'; document.getElementById('po-dropship-note').style.display='none'; load();
  }).catch(function(e){ toast('Gagal: '+(e&&e.message?e.message:e)); });
}
function soLabel(id){ var o=D.sos.find(function(x){return String(x.id)===String(id);}); return o?o.id+' — '+(o.customerName||o.customer||o.name||''):id; }
function renderList(){
  var box=document.getElementById('po-list');
  if(!D.pos.length){ box.innerHTML='<p class="empty">Belum ada pembelian.</p>'; return; }
  box.innerHTML=D.pos.slice().reverse().map(function(po){
    var status=derivePO(po);
    var receiving=receiveFor===po.id;
    var canReceive=status==='Terkirim'||status==='Diterima Sebagian';
    var itemsHtml=po.items.map(function(l){
      var pct=num(l.qty)?Math.min(100,(num(l.receivedQty)/num(l.qty))*100):0;
      return '<div style="display:flex;gap:10px;align-items:center;padding:3px 0" class="small"><span style="flex:1">'+esc(pname(D.products,l.productId))+'</span><span class="muted">Dipesan '+num(l.qty)+' · Diterima '+num(l.receivedQty)+'</span><span style="width:90px;height:6px;border-radius:99px;background:var(--card-border);overflow:hidden;display:inline-block"><span style="display:block;height:100%;background:#4ADE80;width:'+pct+'%"></span></span><span class="muted" style="width:90px;text-align:right">'+rp(l.cost)+' / pcs</span></div>';
    }).join('');
    var btns='';
    if(status==='Draft') btns+='<button class="btn secondary" onclick="setPoStatus(\''+esc(po.id)+'\',\'Terkirim\')">Kirim PO</button>';
    if(canReceive&&!receiving) btns+='<button class="btn" onclick="openReceive(\''+esc(po.id)+'\')">Terima Barang</button>';
    if(status==='Diterima Penuh') btns+='<button class="btn secondary" onclick="setPoStatus(\''+esc(po.id)+'\',\'Selesai\')">Tandai Selesai</button>';
    if(status==='Draft'||status==='Terkirim') btns+='<button class="btn secondary" onclick="setPoStatus(\''+esc(po.id)+'\',\'Dibatalkan\')">Batalkan</button>';
    if(status==='Diterima Sebagian'||status==='Diterima Penuh'||status==='Selesai') btns+='<a class="btn secondary" href="?page=tagihan-pemasok'+(TOKEN?'&token='+TOKEN:'')+'">Buat Tagihan</a>';
    var recv='';
    if(receiving){
      recv='<div class="panel" style="margin-top:10px"><b>Terima barang '+(po.isDropship?'(dropship: langsung ke pelanggan, tanpa masuk stok)':'(stok masuk)')+'</b>'
        +po.items.map(function(l){ var rem=Math.max(0,num(l.qty)-num(l.receivedQty));
          return '<div style="display:flex;gap:10px;align-items:center;margin-top:8px" class="small"><span style="flex:1;min-width:120px">'+esc(pname(D.products,l.productId))+'</span><span class="muted">Sisa '+rem+'</span><input type="number" min="0" max="'+rem+'" style="width:90px;margin:0" value="'+(receiveQty[l.productId]!=null?receiveQty[l.productId]:rem)+'" onchange="setRecvQty(\''+esc(l.productId)+'\',this.value,'+rem+')"></div>';
        }).join('')
        +'<input placeholder="Catatan penerimaan (opsional)" style="margin-top:10px" value="'+esc(receiveNote)+'" onchange="receiveNote=this.value">'
        +'<div style="display:flex;gap:8px;margin-top:10px"><button class="btn" onclick="doReceive(\''+esc(po.id)+'\')">Simpan Penerimaan</button><button class="btn secondary" onclick="receiveFor=null;renderList()">Batal</button></div></div>';
    }
    return '<div style="padding:14px 0;border-bottom:1px solid var(--card-border)"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><b>'+esc(sname(D.suppliers,po.supplierId))+'</b>'
      +(po.isDropship?'<span class="pill">Dropship'+(po.salesOrderId?' → '+esc(soLabel(po.salesOrderId)):'')+'</span>':'')
      +'<span class="muted small">'+fmtDate(po.date)+' · '+po.items.length+' item'+(po.rfqId?' · dari RFQ '+esc(String(po.rfqId).slice(0,10)):'')+'</span>'
      +'<b style="margin-left:auto">'+rp(po.total)+'</b>'+badgeFor(status)+'</div><div style="margin:8px 0 8px 0">'+itemsHtml+'</div><div style="display:flex;gap:8px;flex-wrap:wrap">'+btns+'</div>'+recv+'</div>';
  }).join('');
}
function setPoStatus(id,status){
  gas('gasSetPOStatus', TOKEN, id, status).then(function(res){
    if(!res.ok){ document.getElementById('po-error').textContent=res.error||'Gagal mengubah status.'; return; }
    document.getElementById('po-error').textContent=''; toast('PO → '+status+'.'); load();
  }).catch(function(e){ document.getElementById('po-error').textContent='Gagal: '+(e&&e.message?e.message:e); });
}
function openReceive(id){ var po=D.pos.find(function(p){return String(p.id)===String(id);}); if(!po) return; receiveQty={}; po.items.forEach(function(l){ receiveQty[l.productId]=Math.max(0,num(l.qty)-num(l.receivedQty)); }); receiveNote=''; receiveFor=id; document.getElementById('po-error').textContent=''; renderList(); }
function setRecvQty(pid,v,rem){ receiveQty[pid]=Math.min(rem,Math.max(0,num(v)||0)); }
function doReceive(id){
  var po=D.pos.find(function(p){return String(p.id)===String(id);}); if(!po) return;
  var rlines=po.items.map(function(l){return {productId:l.productId, qty:num(receiveQty[l.productId])||0};});
  gas('gasReceivePO', TOKEN, id, rlines, receiveNote).then(function(res){
    if(!res.ok){ document.getElementById('po-error').textContent=res.error||'Gagal menerima barang.'; return; }
    receiveFor=null; document.getElementById('po-error').textContent=''; toast('Barang diterima, stok masuk.'); load();
  }).catch(function(e){ document.getElementById('po-error').textContent='Gagal: '+(e&&e.message?e.message:e); });
}
navWithToken();
document.querySelectorAll('#main-nav a[data-slug="pembelian"]').forEach(function(a){a.classList.add('active');});
authProbe().then(load);
''')

# ======================================================================
# 9. PEMASOK — parity Suppliers.jsx
# ======================================================================
add('Pemasok.html', 'Pemasok', 'pemasok', r'''
<h1>Pemasok</h1>
<p class="muted" style="margin-bottom:20px">Master pemasok + termin pembayaran + ringkasan pricelist-nya.</p>
<div class="panel">
  <h2 id="sup-form-title">Tambah pemasok</h2>
  <div class="rowflex">
    <div><label>Nama *</label><input id="s-name"></div>
    <div><label>Telepon</label><input id="s-phone"></div>
    <div><label>Barang utama</label><input id="s-item"></div>
    <div><label>Kontak person</label><input id="s-contact"></div>
    <div><label>Email</label><input id="s-email"></div>
    <div><label>Alamat</label><input id="s-address"></div>
    <div><label>Termin pembayaran</label><select id="s-terms"><option>Tunai</option><option>COD</option><option>NET</option><option>Transfer</option></select></div>
    <div id="s-days-wrap" style="display:none"><label>Tempo (hari)</label><input id="s-days" type="number" min="0" value="0"></div>
    <div><label>Catatan</label><input id="s-notes"></div>
    <div style="flex:0 0 auto"><label>&nbsp;</label><button class="btn" onclick="saveSupplier()">Simpan</button> <button class="btn secondary" id="s-cancel" style="display:none" onclick="cancelEdit()">Batal</button></div>
  </div>
</div>
<div class="grid" id="sup-grid" style="grid-template-columns:repeat(auto-fill,minmax(320px,1fr))"></div>
<p class="muted">Tidak tersedia di versi GAS: hapus pemasok — tidak ada di UI React (pemasok dipakai PO/RFQ/tagihan; hapus butuh cek pemakaian).</p>
''', r'''
var D={suppliers:[],products:[],prices:[]};
var editingId=null;
function load(){
  return gas('gasAll').then(function(all){
    D.suppliers=all.pemasok||[]; D.products=all.produk||[]; D.prices=all.tk_supplier_prices||[];
    render();
  }).catch(function(e){ toast('Gagal memuat: '+(e&&e.message?e.message:e)); });
}
document.getElementById('s-terms').addEventListener('change', function(){ document.getElementById('s-days-wrap').style.display=this.value==='NET'?'':'none'; });
function termLabel(s){ return s.paymentTerms==='NET' ? 'NET '+num(s.paymentTermDays||0)+' hari' : (s.paymentTerms||'Tunai'); }
function priceSummary(sid){
  var seen={};
  D.prices.forEach(function(r){ if(String(r.supplierId)!==String(sid)) return; if(!seen[r.productId]||String(r.createdAt||'')>String(seen[r.productId].createdAt||'')) seen[r.productId]=r; });
  return Object.keys(seen).map(function(k){return seen[k];});
}
function render(){
  var grid=document.getElementById('sup-grid');
  if(!D.suppliers.length){ grid.innerHTML='<p class="empty">Belum ada pemasok.</p>'; return; }
  grid.innerHTML=D.suppliers.map(function(s){
    var plist=priceSummary(s.id);
    return '<div class="card"><div style="display:flex;gap:8px;align-items:flex-start"><div style="flex:1"><b>'+esc(s.name)+'</b><div class="muted small" style="margin-top:4px">Telp: '+esc(s.phone||'—')+'</div></div><button class="btn secondary" onclick="editSupplier(\''+esc(s.id)+'\')">Ubah</button></div>'
      +(s.contactPerson?'<div class="muted small">Kontak: '+esc(s.contactPerson)+'</div>':'')
      +(s.email?'<div class="muted small">Email: '+esc(s.email)+'</div>':'')
      +(s.address?'<div class="muted small">Alamat: '+esc(s.address)+'</div>':'')
      +(s.item?'<div style="margin-top:8px"><span class="pill">'+esc(s.item)+'</span></div>':'')
      +'<div style="margin-top:8px"><span class="badge">Termin: '+esc(termLabel(s))+'</span></div>'
      +(s.notes?'<p class="muted small" style="margin-top:8px">'+esc(s.notes)+'</p>':'')
      +'<div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--card-border)"><b class="small">Pricelist pemasok ini</b>'
      +(plist.length?plist.map(function(r){return '<div style="display:flex;justify-content:space-between" class="small"><span>'+esc(pname(D.products,r.productId))+(num(r.minQty)>1?' (min. '+num(r.minQty)+')':'')+'</span><b>'+rp(r.price)+'</b></div>';}).join(''):'<p class="muted small">Belum ada harga. Isi di halaman Harga Pemasok.</p>')
      +'</div></div>';
  }).join('');
}
function saveSupplier(){
  var name=document.getElementById('s-name').value.trim();
  if(!name){ toast('Nama pemasok wajib diisi.'); return; }
  var row={name:name, phone:document.getElementById('s-phone').value.trim(), item:document.getElementById('s-item').value.trim(), contactPerson:document.getElementById('s-contact').value.trim(), email:document.getElementById('s-email').value.trim(), address:document.getElementById('s-address').value.trim(), paymentTerms:document.getElementById('s-terms').value, paymentTermDays:num(document.getElementById('s-days').value), notes:document.getElementById('s-notes').value.trim()};
  if(editingId) row.id=editingId;
  gas('gasSave','pemasok',row).then(function(res){
    if(!res.ok){ toast(res.error||'Gagal menyimpan.'); return; }
    toast(editingId?'Pemasok diubah.':'Pemasok ditambahkan.'); cancelEdit(); load();
  }).catch(function(e){ toast('Gagal: '+(e&&e.message?e.message:e)); });
}
function editSupplier(id){
  var s=D.suppliers.find(function(x){return String(x.id)===String(id);}); if(!s) return;
  editingId=id;
  document.getElementById('s-name').value=s.name||''; document.getElementById('s-phone').value=s.phone||'';
  document.getElementById('s-item').value=s.item||''; document.getElementById('s-contact').value=s.contactPerson||'';
  document.getElementById('s-email').value=s.email||''; document.getElementById('s-address').value=s.address||'';
  document.getElementById('s-terms').value=s.paymentTerms||'Tunai'; document.getElementById('s-days').value=num(s.paymentTermDays);
  document.getElementById('s-days-wrap').style.display=(s.paymentTerms==='NET')?'':'none';
  document.getElementById('s-notes').value=s.notes||'';
  document.getElementById('sup-form-title').textContent='Ubah pemasok';
  document.getElementById('s-cancel').style.display='';
  window.scrollTo({top:0});
}
function cancelEdit(){
  editingId=null;
  ['s-name','s-phone','s-item','s-contact','s-email','s-address','s-notes'].forEach(function(id){document.getElementById(id).value='';});
  document.getElementById('s-terms').value='Tunai'; document.getElementById('s-days').value='0';
  document.getElementById('s-days-wrap').style.display='none';
  document.getElementById('sup-form-title').textContent='Tambah pemasok';
  document.getElementById('s-cancel').style.display='none';
}
navWithToken();
document.querySelectorAll('#main-nav a[data-slug="pemasok"]').forEach(function(a){a.classList.add('active');});
authProbe().then(load);
''')

# ======================================================================
# 10. RFQ — parity RFQ.jsx
# ======================================================================
add('Rfq.html', 'Request for Quotation (RFQ)', 'rfq', r'''
<h1>Request for Quotation (RFQ)</h1>
<p class="muted" style="margin-bottom:20px">Minta penawaran harga ke beberapa pemasok sekaligus, bandingkan, lalu jadikan PO.</p>
<div class="okbox" id="rfq-notice" style="display:none"></div>
<div class="panel" id="sug-panel" style="display:none">
  <h2>Saran reorder (stok menipis)</h2>
  <p class="muted small" style="margin-bottom:10px">Produk berikut disarankan untuk dipesan ulang. Klik untuk memasukkan ke RFQ.</p>
  <div id="sug-list" style="display:flex;flex-wrap:wrap;gap:8px"></div>
</div>
<div class="panel">
  <h2>Buat RFQ baru</h2>
  <div style="margin-bottom:12px"><label>Pemasok yang dimintai penawaran</label><div id="rfq-suppliers" style="display:flex;flex-wrap:wrap;gap:8px"></div></div>
  <div class="rowflex" style="margin-bottom:10px">
    <div style="flex:0 0 auto"><label>&nbsp;</label><button class="btn secondary" onclick="addLine()">+ Barang</button></div>
    <div class="grow"><label>Catatan RFQ (opsional)</label><input id="rfq-notes" placeholder="Catatan RFQ (opsional)"></div>
    <div style="flex:0 0 auto"><label>&nbsp;</label><button class="btn" onclick="saveRfq()">Simpan RFQ</button></div>
  </div>
  <div id="rfq-lines"></div>
  <p id="rfq-error" style="color:#F87171;margin-top:8px"></p>
</div>
<div class="panel">
  <h2>Daftar RFQ</h2>
  <div id="rfq-list"></div>
</div>
<p class="muted">Tidak tersedia di versi GAS: pengiriman RFQ lewat email ke pemasok — tombol "Kirim RFQ" hanya mengubah status dan mengisi tanggal kirim, sama seperti di React.</p>
''', r'''
var D={products:[],suppliers:[],rfqs:[],prices:[],suggestions:[]};
var supplierIds=[], lines=[], notes='';
var quoteFor=null, quotePrices={};
function load(){
  return gas('gasAll').then(function(all){
    D.products=all.produk||[]; D.suppliers=all.pemasok||[]; D.rfqs=all.tk_rfqs||[]; D.prices=all.tk_supplier_prices||[];
    renderSuppliers(); renderLines(); renderList();
    return gas('gasReorderSuggestions', TOKEN);
  }).then(function(res){
    if(res&&res.ok){
      D.suggestions=res.suggestions||[];
      var panel=document.getElementById('sug-panel');
      if(D.suggestions.length){ panel.style.display='block';
        document.getElementById('sug-list').innerHTML=D.suggestions.map(function(s){
          return '<button class="btn secondary" onclick="useSuggestion(\''+esc(s.productId)+'\','+num(s.suggestedQty)+')">'+esc(s.productName)+' — '+num(s.suggestedQty)+' pcs</button>';
        }).join('');
      } else panel.style.display='none';
    }
  }).catch(function(e){ toast('Gagal memuat: '+(e&&e.message?e.message:e)); });
}
function cheapest(pid){
  var today=todayStr(), best=null;
  D.prices.forEach(function(r){ if(String(r.productId)!==String(pid)) return; if(r.validUntil&&String(r.validUntil).slice(0,10)<today) return; if(!best||num(r.price)<num(best.price)) best=r; });
  return best;
}
function renderSuppliers(){
  var box=document.getElementById('rfq-suppliers');
  if(!D.suppliers.length){ box.innerHTML='<p class="muted">Belum ada pemasok. Tambahkan dulu di halaman Pemasok.</p>'; return; }
  box.innerHTML=D.suppliers.map(function(s){
    var on=supplierIds.indexOf(s.id)!==-1;
    return '<label class="chip'+(on?' active':'')+'" style="cursor:pointer"><input type="checkbox" '+(on?'checked':'')+' onchange="toggleSupplier(\''+esc(s.id)+'\')"> '+esc(s.name)+'</label>';
  }).join('');
}
function toggleSupplier(id){ var i=supplierIds.indexOf(id); if(i===-1) supplierIds.push(id); else supplierIds.splice(i,1); renderSuppliers(); }
function addLine(pid,qty){ lines.push({productId:pid||(D.products[0]?D.products[0].id:''), qty:qty||1}); renderLines(); }
function setLine(i,k,v){ lines[i][k]=v; renderLines(); }
function delLine(i){ lines.splice(i,1); renderLines(); }
function useSuggestion(pid,qty){ if(!lines.some(function(l){return String(l.productId)===String(pid);})) addLine(pid, Math.max(1,qty||1)); }
function renderLines(){
  var box=document.getElementById('rfq-lines');
  box.innerHTML=lines.map(function(l,i){
    var c=cheapest(l.productId);
    return '<div class="rowflex" style="margin-bottom:8px"><div><label>Produk</label><select onchange="setLine('+i+',\'productId\',this.value)">'+D.products.map(function(p){return '<option value="'+esc(p.id)+'"'+(String(p.id)===String(l.productId)?' selected':'')+'>'+esc(p.name)+'</option>';}).join('')+'</select></div>'
      +'<div><label>Qty</label><input type="number" min="1" value="'+num(l.qty)+'" onchange="setLine('+i+',\'qty\',this.value)"></div>'
      +'<div style="flex:0 0 auto"><label>&nbsp;</label><a href="#" style="color:#F87171" onclick="delLine('+i+');return false;">Hapus</a></div>'
      +'<div class="grow small muted">'+(c?'Harga termurah tercatat: '+rp(c.price)+' dari '+esc(sname(D.suppliers,c.supplierId)):'')+'</div></div>';
  }).join('');
}
function saveRfq(){
  document.getElementById('rfq-error').textContent='';
  if(!supplierIds.length){ document.getElementById('rfq-error').textContent='Pilih minimal satu pemasok.'; return; }
  if(!lines.length){ document.getElementById('rfq-error').textContent='Tambahkan minimal satu barang.'; return; }
  var row={id:uid('rfq_'), date:todayStr(), sentDate:'', status:'Draft', supplierIds:supplierIds.slice(), items:lines.map(function(l){return {productId:l.productId, qty:num(l.qty)};}), quotes:[], notes:document.getElementById('rfq-notes').value.trim()};
  gas('gasSave','tk_rfqs',row).then(function(res){
    if(!res.ok){ document.getElementById('rfq-error').textContent=res.error||'Gagal menyimpan RFQ.'; return; }
    supplierIds=[]; lines=[]; document.getElementById('rfq-notes').value=''; toast('RFQ disimpan (Draft).'); load();
  }).catch(function(e){ document.getElementById('rfq-error').textContent='Gagal: '+(e&&e.message?e.message:e); });
}
function quoteTotal(rfq,sid){
  var q=(parseItems(rfq.quotes)||[]).find(function(x){return String(x.supplierId)===String(sid);});
  if(!q) return null;
  var map={}; parseItems(q.lines).forEach(function(l){ map[l.productId]=num(l.price); });
  return parseItems(rfq.items).reduce(function(s,it){return s+num(it.qty)*(map[it.productId]||0);},0);
}
function bestQuote(rfq){
  var best=null;
  (rfq.supplierIds||[]).forEach(function(sid){ var t=quoteTotal(rfq,sid); if(t!=null&&(!best||t<best.total)) best={supplierId:sid,total:t}; });
  return best;
}
function saveRfqRow(rfq){ return gas('gasSave','tk_rfqs',rfq); }
function doSend(id){ var r=D.rfqs.find(function(x){return String(x.id)===String(id);}); if(!r) return; r.status='Terkirim'; r.sentDate=todayStr(); saveRfqRow(r).then(load); }
function doClose(id){ var r=D.rfqs.find(function(x){return String(x.id)===String(id);}); if(!r) return; r.status='Ditutup'; saveRfqRow(r).then(load); }
function openQuote(rfqId,sid){
  var rfq=D.rfqs.find(function(x){return String(x.id)===String(rfqId);}); if(!rfq) return;
  var ex=(parseItems(rfq.quotes)||[]).find(function(q){return String(q.supplierId)===String(sid);});
  quotePrices={};
  parseItems(rfq.items).forEach(function(it){
    var line=ex?parseItems(ex.lines).find(function(l){return String(l.productId)===String(it.productId);}):null;
    quotePrices[it.productId]= line?num(line.price):(function(){var c=cheapest(it.productId); return c?num(c.price):0;})();
  });
  quoteFor={rfqId:rfqId, supplierId:sid};
  renderList();
}
function saveQuote(rfqId){
  var rfq=D.rfqs.find(function(x){return String(x.id)===String(rfqId);}); if(!rfq) return;
  var linesQ=parseItems(rfq.items).map(function(it){return {productId:it.productId, price:num(quotePrices[it.productId])||0};});
  var quotes=parseItems(rfq.quotes)||[];
  var i=quotes.findIndex(function(q){return String(q.supplierId)===String(quoteFor.supplierId);});
  var q={supplierId:quoteFor.supplierId, date:todayStr(), lines:linesQ};
  if(i===-1) quotes.push(q); else quotes[i]=q;
  rfq.quotes=quotes; quoteFor=null;
  saveRfqRow(rfq).then(function(res){ if(!res.ok){toast(res.error||'Gagal.');return;} toast('Penawaran disimpan.'); load(); });
}
function convertToPO(rfqId){
  var rfq=D.rfqs.find(function(x){return String(x.id)===String(rfqId);}); if(!rfq) return;
  var best=bestQuote(rfq); if(!best) return;
  gas('gasRFQToPO', TOKEN, rfqId, best.supplierId).then(function(res){
    if(!res.ok){ toast(res.error||'Gagal membuat PO.'); return; }
    var nb=document.getElementById('rfq-notice');
    nb.style.display='block';
    nb.innerHTML='Penawaran terbaik ('+esc(sname(D.suppliers,best.supplierId))+' — '+rp(best.total)+') dijadikan PO Draft. Lanjutkan di halaman <a href="?page=pembelian'+(TOKEN?'&token='+TOKEN:'')+'">Pembelian</a>.';
    load();
  }).catch(function(e){ toast('Gagal: '+(e&&e.message?e.message:e)); });
}
function renderList(){
  var box=document.getElementById('rfq-list');
  if(!D.rfqs.length){ box.innerHTML='<p class="empty">Belum ada RFQ.</p>'; return; }
  box.innerHTML=D.rfqs.slice().reverse().map(function(rfq){
    var best=bestQuote(rfq);
    var itemsHtml=parseItems(rfq.items).map(function(it){return '<div class="small">'+esc(pname(D.products,it.productId))+' — '+num(it.qty)+' pcs</div>';}).join('');
    var quotesHtml=(rfq.supplierIds||[]).map(function(sid){
      var total=quoteTotal(rfq,sid);
      var isBest=best&&String(best.supplierId)===String(sid);
      var editing=quoteFor&&String(quoteFor.rfqId)===String(rfq.id)&&String(quoteFor.supplierId)===String(sid);
      var editHtml='';
      if(editing){
        editHtml='<span style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">'+parseItems(rfq.items).map(function(it){
          return '<label class="small">'+esc(pname(D.products,it.productId))+' <input type="number" min="0" style="width:90px;margin:0" value="'+(quotePrices[it.productId]!=null?quotePrices[it.productId]:0)+'" onchange="quotePrices[\''+esc(it.productId)+'\']=this.value"></label>';
        }).join('')+'<button class="btn" onclick="saveQuote(\''+esc(rfq.id)+'\')">Simpan</button><button class="btn secondary" onclick="quoteFor=null;renderList()">Batal</button></span>';
      }
      return '<div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:6px 8px;border-radius:10px;'+(isBest?'background:var(--green-bg)':'')+'"><span style="font-weight:600">'+(isBest?'🏆 ':'')+esc(sname(D.suppliers,sid))+'</span><span>'+(total==null?'Belum ada penawaran':rp(total))+'</span>'+(rfq.status!=='Ditutup'&&!editing?'<button class="btn secondary" onclick="openQuote(\''+esc(rfq.id)+'\',\''+esc(sid)+'\')">'+(total==null?'Isi penawaran':'Ubah penawaran')+'</button>':'')+editHtml+'</div>';
    }).join('');
    return '<div style="padding:14px 0;border-bottom:1px solid var(--card-border)"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><b>RFQ '+esc(String(rfq.id).slice(0,10))+'</b><span class="muted small">'+fmtDate(rfq.date)+(rfq.sentDate?' · dikirim '+fmtDate(rfq.sentDate):'')+' · '+parseItems(rfq.items).length+' item</span><span style="margin-left:auto">'+badgeFor(rfq.status)+'</span>'
      +(rfq.status==='Draft'?'<button class="btn secondary" onclick="doSend(\''+esc(rfq.id)+'\')">Kirim RFQ</button>':'')
      +(rfq.status!=='Ditutup'?'<button class="btn secondary" onclick="doClose(\''+esc(rfq.id)+'\')">Tutup</button>':'')
      +'</div>'+(rfq.notes?'<p class="small muted" style="margin-top:6px">'+esc(rfq.notes)+'</p>':'')
      +'<div style="margin-top:8px">'+itemsHtml+'</div><div style="margin-top:10px"><b class="small">Penawaran pemasok</b>'+quotesHtml+'</div>'
      +(best&&rfq.status!=='Ditutup'?'<button class="btn" style="margin-top:10px" onclick="convertToPO(\''+esc(rfq.id)+'\')">Jadikan PO — '+esc(sname(D.suppliers,best.supplierId))+' ('+rp(best.total)+')</button>':'')
      +'</div>';
  }).join('');
}
navWithToken();
document.querySelectorAll('#main-nav a[data-slug="rfq"]').forEach(function(a){a.classList.add('active');});
authProbe().then(load);
''')

# ======================================================================
# 11. HARGA PEMASOK — parity SupplierPrices.jsx (append-only)
# ======================================================================
add('HargaPemasok.html', 'Harga Pemasok', 'harga-pemasok', r'''
<h1>Harga Pemasok</h1>
<p class="muted" style="margin-bottom:20px">Pricelist pemasok per produk. Harga termurah dipakai sebagai saran saat buat PO dan RFQ.</p>
<div class="panel">
  <h2>Tambah / perbarui harga pemasok</h2>
  <div class="rowflex">
    <div><label>Pemasok *</label><select id="hp-supplier"><option value="">— Pilih pemasok —</option></select></div>
    <div><label>Produk *</label><select id="hp-product"><option value="">— Pilih produk —</option></select></div>
    <div><label>Harga beli (Rp) *</label><input id="hp-price" type="number" min="0"></div>
    <div><label>Min. qty</label><input id="hp-minqty" type="number" min="1" value="1"></div>
    <div><label>Berlaku sampai</label><input id="hp-valid" type="date"></div>
    <div style="flex:0 0 auto"><label>&nbsp;</label><button class="btn" onclick="savePrice()">Simpan Harga</button></div>
  </div>
  <p id="hp-error" style="color:#F87171;margin-top:8px"></p>
  <p class="muted small">Harga bersifat append-only: tambah/perbarui = baris baru, riwayat lama tetap tersimpan. Tidak ada ubah/hapus harga — harga kedaluwarsa cukup ditandai, bukan dihapus.</p>
</div>
<div class="panel">
  <h2>Perbandingan harga antar pemasok</h2>
  <div id="hp-list"></div>
</div>
''', r'''
var D={products:[],suppliers:[],prices:[]};
var historyFor=null;
function load(){
  return gas('gasAll').then(function(all){
    D.products=all.produk||[]; D.suppliers=all.pemasok||[]; D.prices=all.tk_supplier_prices||[];
    var sup=document.getElementById('hp-supplier');
    sup.innerHTML='<option value="">— Pilih pemasok —</option>'+D.suppliers.map(function(s){return '<option value="'+esc(s.id)+'">'+esc(s.name)+'</option>';}).join('');
    var pr=document.getElementById('hp-product');
    pr.innerHTML='<option value="">— Pilih produk —</option>'+D.products.map(function(p){return '<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>';}).join('');
    render();
  }).catch(function(e){ toast('Gagal memuat: '+(e&&e.message?e.message:e)); });
}
function isValid(r){ return !r.validUntil || String(r.validUntil).slice(0,10) >= todayStr(); }
function latestRows(){
  var latest={};
  D.prices.forEach(function(r){ var k=r.supplierId+'|'+r.productId; if(!latest[k]||String(r.createdAt||'')>String(latest[k].createdAt||'')) latest[k]=r; });
  return Object.keys(latest).map(function(k){return latest[k];}).sort(function(a,b){ return pname(D.products,a.productId).localeCompare(pname(D.products,b.productId)); });
}
function cheapestFor(pid){
  var today=todayStr(), best=null;
  latestRows().forEach(function(r){ if(String(r.productId)!==String(pid)) return; if(!isValid(r)) return; if(!best||num(r.price)<num(best.price)) best=r; });
  return best;
}
function savePrice(){
  document.getElementById('hp-error').textContent='';
  var sid=document.getElementById('hp-supplier').value, pid=document.getElementById('hp-product').value, price=document.getElementById('hp-price').value;
  if(!sid||!pid||price===''){ document.getElementById('hp-error').textContent='Pilih pemasok, produk, dan isi harga.'; return; }
  gas('gasSave','tk_supplier_prices',{supplierId:sid, productId:pid, price:num(price), minQty:Math.max(1,num(document.getElementById('hp-minqty').value)||1), validUntil:document.getElementById('hp-valid').value||'', createdAt:new Date().toISOString()}).then(function(res){
    if(!res.ok){ document.getElementById('hp-error').textContent=res.error||'Gagal menyimpan.'; return; }
    toast('Harga disimpan (baris baru, riwayat lama tetap ada).'); load();
  }).catch(function(e){ document.getElementById('hp-error').textContent='Gagal: '+(e&&e.message?e.message:e); });
}
function render(){
  var rows=latestRows();
  var box=document.getElementById('hp-list');
  if(!rows.length){ box.innerHTML='<p class="empty">Belum ada harga pemasok. Isi pricelist di atas.</p>'; return; }
  var pids=[]; rows.forEach(function(r){ if(pids.indexOf(r.productId)===-1) pids.push(r.productId); });
  box.innerHTML=pids.map(function(pid){
    var cheapest=cheapestFor(pid);
    var rowsFor=rows.filter(function(r){return String(r.productId)===String(pid);}).sort(function(a,b){return num(a.price)-num(b.price);});
    var hist='';
    if(historyFor===pid){
      var h=D.prices.filter(function(r){return String(r.productId)===String(pid);}).slice().sort(function(a,b){return String(b.createdAt||'').localeCompare(String(a.createdAt||''));});
      hist='<div class="panel" style="margin-top:8px"><b class="small">Riwayat harga '+esc(pname(D.products,pid))+'</b>'+h.map(function(x){return '<div style="display:flex;gap:10px;padding:3px 0" class="small muted"><span>'+String(x.createdAt||'').slice(0,10)+'</span><span style="flex:1">'+esc(sname(D.suppliers,x.supplierId))+'</span><span>'+rp(x.price)+'</span><span>'+(x.validUntil?'s.d. '+fmtDate(x.validUntil):'')+'</span></div>';}).join('')+'</div>';
    }
    return '<div style="padding:12px 0;border-bottom:1px solid var(--card-border)"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><b>'+esc(pname(D.products,pid))+'</b><button class="btn secondary" style="margin-left:auto" onclick="historyFor=(historyFor===\''+esc(pid)+'\')?null:\''+esc(pid)+'\';render()">Riwayat harga</button></div>'
      +rowsFor.map(function(r){
        return '<div style="display:flex;gap:10px;align-items:center;padding:6px 8px;border-radius:10px;'+(cheapest&&String(cheapest.id)===String(r.id)?'background:var(--green-bg)':'')+'" class="small"><span>'+(cheapest&&String(cheapest.id)===String(r.id)?'🏆 ':'')+'</span><span style="flex:1">'+esc(sname(D.suppliers,r.supplierId))+'</span><span class="muted">min. '+num(r.minQty)+' pcs</span><span class="muted">'+(r.validUntil?'s.d. '+fmtDate(r.validUntil):'tanpa batas')+'</span>'+(!isValid(r)?'<span class="badge red">Kedaluarsa</span>':'')+'<b>'+rp(r.price)+'</b></div>';
      }).join('')+hist+'</div>';
  }).join('');
}
navWithToken();
document.querySelectorAll('#main-nav a[data-slug="harga-pemasok"]').forEach(function(a){a.classList.add('active');});
authProbe().then(load);
''')

# ======================================================================
# 12. TAGIHAN PEMASOK — parity VendorBills.jsx
# ======================================================================
add('TagihanPemasok.html', 'Tagihan Pemasok', 'tagihan-pemasok', r'''
<h1>Tagihan Pemasok</h1>
<p class="muted" style="margin-bottom:20px">Tagihan dibuat dari PO yang barangnya sudah diterima. Pembayaran menulis jurnal hutang otomatis.</p>
<div class="panel">
  <h2>Buat tagihan dari PO yang diterima</h2>
  <div class="rowflex">
    <div><label>PO yang diterima *</label><select id="vb-po"><option value="">— Pilih PO —</option></select></div>
    <div><label>Jatuh tempo</label><input id="vb-due" type="date"></div>
    <div style="flex:0 0 auto"><label style="display:flex;gap:6px;align-items:center;font-weight:600"><input type="checkbox" id="vb-ppn"> <span id="vb-ppn-label">Tambah PPN Masukan</span></label></div>
    <div style="flex:0 0 auto"><label>&nbsp;</label><button class="btn" id="vb-create" onclick="createBill()" disabled>Buat Tagihan</button></div>
  </div>
  <p class="muted small" id="vb-empty" style="display:none">Belum ada PO yang diterima dan belum ditagih.</p>
  <p id="vb-error" style="color:#F87171;margin-top:8px"></p>
</div>
<div class="panel">
  <h2>Daftar tagihan</h2>
  <div id="vb-list"></div>
</div>
<div class="panel">
  <h2>Jurnal hutang pembelian</h2>
  <p class="muted small" style="margin-bottom:10px">Entri jurnal dari tagihan &amp; pembayaran pemasok (akun 2100 Hutang Usaha, 1300 Persediaan, 2210 PPN Masukan, 1100 Kas, 1110 Bank).</p>
  <div id="vb-journal"></div>
</div>
<p class="muted">Tidak tersedia di versi GAS: ubah/hapus tagihan — tidak ada di UI React. Satu PO bisa punya beberapa tagihan (parsial bertahap).</p>
''', r'''
var D={products:[],suppliers:[],pos:[],bills:[],journal:[],settings:{}};
var payFor=null, payAmount='', payMethod='Kas';
function load(){
  return gas('gasAll').then(function(all){
    D.products=all.produk||[]; D.suppliers=all.pemasok||[];
    D.pos=(all.pembelian||[]).map(normPO); D.bills=all.tk_vendor_bills||[]; D.journal=all.tk_journal||[];
    (all.settings||[]).forEach(function(r){ D.settings[r.key]=r.value; });
    var ppnOn = String(D.settings.ppnOn)==='true'||String(D.settings.ppnOn)==='1';
    var rate = ppnOn ? 11 : 0;
    document.getElementById('vb-ppn-label').textContent='Tambah PPN Masukan '+(ppnOn?'(11%)':'(PPN tidak aktif di Pengaturan)');
    render(); renderJournal();
  }).catch(function(e){ toast('Gagal memuat: '+(e&&e.message?e.message:e)); });
}
function billablePOs(){
  return D.pos.filter(function(po){
    var st=derivePO(po);
    if(['Diterima Sebagian','Diterima Penuh','Selesai'].indexOf(st)===-1) return false;
    var billed={};
    D.bills.filter(function(b){return String(b.poId)===String(po.id);}).forEach(function(b){
      parseItems(b.items).forEach(function(l){ billed[l.productId]=(billed[l.productId]||0)+num(l.qty); });
    });
    return po.items.some(function(l){ return num(l.receivedQty)>(billed[l.productId]||0); });
  });
}
function render(){
  var list=billablePOs();
  var sel=document.getElementById('vb-po');
  sel.innerHTML='<option value="">— Pilih PO —</option>'+list.map(function(po){ return '<option value="'+esc(po.id)+'">'+esc(String(po.id).slice(0,10))+' — '+esc(sname(D.suppliers,po.supplierId))+' ('+esc(derivePO(po))+')</option>'; }).join('');
  document.getElementById('vb-empty').style.display=list.length?'none':'';
  document.getElementById('vb-create').disabled=!sel.value;
  var box=document.getElementById('vb-list');
  if(!D.bills.length){ box.innerHTML='<p class="empty">Belum ada tagihan pemasok.</p>'; return; }
  box.innerHTML=D.bills.slice().reverse().map(function(bill){
    var status=deriveBill(bill);
    var paid=parseItems(bill.payments).reduce(function(s,p){return s+num(p.amount);},0);
    var remaining=num(bill.total)-paid;
    var paying=payFor===bill.id;
    var itemsHtml=parseItems(bill.items).map(function(l){ return '<div class="small">'+esc(pname(D.products,l.productId))+' — '+num(l.qty)+' pcs × '+rp(l.cost)+' = '+rp(num(l.qty)*num(l.cost))+'</div>'; }).join('');
    var payHist=parseItems(bill.payments).length?'<div class="small muted" style="margin-top:6px">'+parseItems(bill.payments).map(function(p){return '<div>'+fmtDate(p.date)+' — '+rp(p.amount)+' via '+esc(p.method||'')+(p.note?' ('+esc(p.note)+')':'')+'</div>';}).join('')+'</div>':'';
    var payForm='';
    if(paying){
      payForm='<div class="rowflex" style="margin-top:10px"><div><label>Jumlah bayar</label><input type="number" min="1" max="'+remaining+'" value="'+esc(payAmount)+'" onchange="payAmount=this.value"></div>'
        +'<div><label>Metode</label><select onchange="payMethod=this.value"><option'+(payMethod==='Kas'?' selected':'')+'>Kas</option><option'+(payMethod==='Bank'?' selected':'')+'>Bank</option></select></div>'
        +'<div style="flex:0 0 auto"><label>&nbsp;</label><button class="btn" onclick="doPay(\''+esc(bill.id)+'\')">Simpan Pembayaran</button> <button class="btn secondary" onclick="payFor=null;render()">Batal</button></div></div>';
    }
    return '<div style="padding:14px 0;border-bottom:1px solid var(--card-border)"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><b>Tagihan '+esc(String(bill.id).slice(0,10))+'</b><span class="muted small">'+fmtDate(bill.date)+' · '+esc(sname(D.suppliers,bill.supplierId))+' · PO '+esc(String(bill.poId).slice(0,10))+(bill.dueDate?' · jatuh tempo '+fmtDate(bill.dueDate):'')+'</span><span style="margin-left:auto">'+badgeFor(status)+'</span></div>'
      +'<div style="margin:8px 0 0 4px">'+itemsHtml+'<div class="small muted">Subtotal '+rp(bill.subtotal)+(num(bill.ppn)>0?' · PPN Masukan '+rp(bill.ppn):'')+'</div></div>'
      +'<div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-top:8px"><b>Total '+rp(bill.total)+'</b><span class="muted small">Dibayar '+rp(paid)+' · Sisa '+rp(remaining)+'</span>'
      +(status!=='Lunas'&&!paying?'<button class="btn secondary" onclick="payFor=\''+esc(bill.id)+'\';payAmount='+remaining+';render()">Bayar</button>':'')
      +'</div>'+payHist+payForm+'</div>';
  }).join('');
}
document.getElementById('vb-po').addEventListener('change', function(){ document.getElementById('vb-create').disabled=!this.value; });
function createBill(){
  document.getElementById('vb-error').textContent='';
  var poId=document.getElementById('vb-po').value;
  if(!poId){ document.getElementById('vb-error').textContent='Pilih PO yang sudah diterima.'; return; }
  gas('gasCreateVendorBill', TOKEN, poId, document.getElementById('vb-due').value||'', document.getElementById('vb-ppn').checked).then(function(res){
    if(!res.ok){ document.getElementById('vb-error').textContent=res.error||'Gagal membuat tagihan.'; return; }
    toast('Tagihan dibuat. Jurnal hutang tercatat.'); load();
  }).catch(function(e){ document.getElementById('vb-error').textContent='Gagal: '+(e&&e.message?e.message:e); });
}
function doPay(billId){
  document.getElementById('vb-error').textContent='';
  gas('gasPayVendorBill', TOKEN, billId, num(payAmount), payMethod, '').then(function(res){
    if(!res.ok){ document.getElementById('vb-error').textContent=res.error||'Gagal membayar.'; return; }
    payFor=null; toast('Pembayaran disimpan. Status: '+res.status+'.'); load();
  }).catch(function(e){ document.getElementById('vb-error').textContent='Gagal: '+(e&&e.message?e.message:e); });
}
function renderJournal(){
  var box=document.getElementById('vb-journal');
  var rows=D.journal.filter(function(j){return j.source==='purchase';});
  if(!rows.length){ box.innerHTML='<p class="empty">Belum ada entri jurnal pembelian.</p>'; return; }
  box.innerHTML=rows.slice().reverse().map(function(j){
    return '<div style="padding:10px 0;border-bottom:1px solid var(--card-border)" class="small"><div style="display:flex;gap:8px;flex-wrap:wrap"><b>'+fmtDate(j.date)+'</b><span>'+esc(j.memo||'')+'</span></div>'
      +parseItems(j.lines).map(function(l){ return '<div style="display:flex;gap:8px" class="muted"><span style="width:48px">'+esc(l.account)+'</span><span style="flex:1">'+esc(l.accountName||'')+'</span><span style="width:100px;text-align:right">'+(num(l.debit)?'D '+rp(l.debit):'')+'</span><span style="width:100px;text-align:right">'+(num(l.credit)?'K '+rp(l.credit):'')+'</span></div>'; }).join('')+'</div>';
  }).join('');
}
navWithToken();
document.querySelectorAll('#main-nav a[data-slug="tagihan-pemasok"]').forEach(function(a){a.classList.add('active');});
authProbe().then(load);
''')

# ======================================================================
# 13. SUPPLY CHAIN — parity SupplyChain.jsx (baca-saja; PO Pending DIPERBAIKI)
# ======================================================================
add('SupplyChain.html', 'Supply Chain Management', 'supply-chain', r'''
<h1>Supply Chain Management</h1>
<p class="muted" style="margin-bottom:20px">Monitoring pembelian (PO) dan status pengiriman barang dari pemasok. Halaman baca-saja — semua aksi milik halaman Pembelian.</p>
<div class="grid">
  <div class="card"><div class="label">PO Pending (Belum Diterima)</div><div class="val" id="kpi-pending">…</div><div class="label" id="kpi-pending-sub"></div></div>
  <div class="card r"><div class="label">Low Stock Alert</div><div class="val" id="kpi-low">…</div><div class="label" id="kpi-low-sub"></div></div>
  <div class="card"><div class="label">Total Nilai Pembelian</div><div class="val" id="kpi-total">…</div><div class="label">akumulasi semua pembelian</div></div>
</div>
<div class="panel">
  <h2>Status Pengadaan Barang</h2>
  <div style="overflow-x:auto"><table>
    <thead><tr><th>PO ID</th><th>Pemasok</th><th>Barang</th><th>Jumlah</th><th style="text-align:right">Nilai</th><th>Status</th><th>Tanggal</th></tr></thead>
    <tbody id="sc-body"><tr><td colspan="7" class="empty">Memuat…</td></tr></tbody>
  </table></div>
  <p class="muted" style="margin-top:10px">Perbaikan dari React: "PO Pending" dihitung dari status turunan (Draft / Terkirim / Diterima Sebagian) — bukan dari status usang "Diterima" yang menghitung hampir semua PO sebagai pending.</p>
</div>
''', r'''
var D={products:[],suppliers:[],pos:[]};
function load(){
  return gas('gasAll').then(function(all){
    D.products=all.produk||[]; D.suppliers=all.pemasok||[]; D.pos=(all.pembelian||[]).map(normPO);
    render();
  }).catch(function(e){ toast('Gagal memuat: '+(e&&e.message?e.message:e)); });
}
function render(){
  var pos=D.pos.slice().reverse();
  // PO Pending DIPERBAIKI (G2 §13/§14): pending = Draft/Terkirim/Diterima Sebagian.
  var pending=pos.filter(function(p){ var s=derivePO(p); return s==='Draft'||s==='Terkirim'||s==='Diterima Sebagian'; }).length;
  document.getElementById('kpi-pending').textContent=pending;
  document.getElementById('kpi-pending-sub').textContent='dari '+pos.length+' pembelian tercatat';
  var low=D.products.filter(function(p){ return num(p.stock)===0 || (num(p.stock)>0 && num(p.stock)<=num(p.minStock)); });
  document.getElementById('kpi-low').textContent=low.length;
  document.getElementById('kpi-low-sub').textContent= low.length===0 ? 'Semua stok aman.' : low.filter(function(p){return num(p.stock)===0;}).length+' habis · '+low.filter(function(p){return num(p.stock)>0;}).length+' menipis';
  document.getElementById('kpi-total').textContent=rp(pos.reduce(function(s,p){return s+num(p.total);},0));
  var tb=document.getElementById('sc-body');
  if(!pos.length){ tb.innerHTML='<tr><td colspan="7" class="empty">Belum ada pembelian. Buat pembelian di menu Pembelian. Pembelian otomatis tercatat di sini.</td></tr>'; return; }
  tb.innerHTML=pos.map(function(p){
    var items=parseItems(p.items);
    var ringkas = !items.length ? '—' : esc(pname(D.products,items[0].productId))+' ×'+num(items[0].qty)+(items.length>1?' +'+(items.length-1)+' barang':'');
    var totalQty=items.reduce(function(s,i){return s+num(i.qty);},0);
    return '<tr><td class="small">'+esc(p.id)+'</td><td>'+esc(sname(D.suppliers,p.supplierId))+'</td><td>'+ringkas+'</td><td class="num">'+totalQty+'</td><td class="num" style="text-align:right">'+rp(p.total)+'</td><td>'+badgeFor(derivePO(p))+'</td><td class="muted small">'+fmtDate(p.date)+'</td></tr>';
  }).join('');
}
navWithToken();
document.querySelectorAll('#main-nav a[data-slug="supply-chain"]').forEach(function(a){a.classList.add('active');});
authProbe().then(load);
''')

# ======================================================================
# 14. OPname lama -> redirect stub ke ?page=stock-opname
# ======================================================================
OPNAME_STUB = """<!DOCTYPE html>
<html lang="id">
<head>
<base target="_top">
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="0; url=?page=stock-opname">
<title>Toko Kita — Stock Opname</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Sora:wght@600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
__STYLE__
</style>
<script>
var TOKEN = new URLSearchParams(location.search).get('token') || null;
var dest = '?page=stock-opname' + (TOKEN ? '&token=' + TOKEN : '');
location.replace(dest);
</script>
</head>
<body>
<header>
  <div class="brand"><div class="logo">T</div><span>Toko<b>Kita</b></span></div>
</header>
<div class="panel">
  <h2>Stock Opname</h2>
  <p class="muted">Membuka… halaman Stock Opname sudah pindah ke <a href="?page=stock-opname">?page=stock-opname</a>. Bila tidak berpindah otomatis, klik tautan tersebut.</p>
</div>
</body>
</html>
""".replace('__STYLE__', STYLE)

def main():
    for fn, html in PAGES.items():
        with open(os.path.join(GAS, fn), 'w', encoding='utf-8') as f:
            f.write(html)
        print('wrote', fn, len(html), 'bytes')
    with open(os.path.join(GAS, 'Opname.html'), 'w', encoding='utf-8') as f:
        f.write(OPNAME_STUB)
    print('wrote Opname.html', len(OPNAME_STUB), 'bytes')

if __name__ == '__main__':
    main()
