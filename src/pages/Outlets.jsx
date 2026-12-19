import { useState } from 'react'
import { loadDB, saveDB, uid } from '../lib/store.js'
import { Card } from './Dashboard.jsx'
import { Button } from '../components/ui/button.jsx'
import { Badge } from '../components/ui/badge.jsx'
import { Input } from './Inventory.jsx'
import { productBranchStock } from '../lib/branches.js'
import { ambilLokasi } from '../lib/absen.js'

export default function Outlets(){
 const [db,setDb]=useState(loadDB())
 const [form,setForm]=useState({name:'',address:'',phone:'',lat:'',lng:'',radius:100})
 const [editId,setEditId]=useState(null)
 const branches=db.branches||[]
 const activeId=db.settings?.activeBranchId
 const persist=next=>{saveDB(next);setDb(next)}
 const tambah=e=>{e.preventDefault();if(!form.name.trim())return
  const fresh=loadDB();const rec={id:editId||uid('cabang-'),name:form.name.trim(),address:form.address,phone:form.phone,lat:form.lat===''?null:Number(form.lat),lng:form.lng===''?null:Number(form.lng),radius:Math.max(10,Number(form.radius)||100),active:true}
  const list=editId?fresh.branches.map(b=>b.id===editId?{...b,...rec}:b):[...fresh.branches,rec]
  persist({...fresh,branches:list});setForm({name:'',address:'',phone:'',lat:'',lng:'',radius:100});setEditId(null)}
 const pilihAktif=id=>{const f=loadDB();persist({...f,settings:{...f.settings,activeBranchId:id,activeOutletId:id}})}
 const hapus=id=>{
  const emp=db.employees.filter(e=>e.branchId===id).length
  const stok=db.products.reduce((s,p)=>s+productBranchStock(p,id),0)
  if(branches.length<=1||emp||stok){alert(`Cabang tidak bisa dihapus: ${emp} karyawan, stok ${stok}. Pindahkan dulu.`);return}
  if(!window.confirm('Hapus cabang ini?'))return
  const f=loadDB();persist({...f,branches:f.branches.filter(b=>b.id!==id)})}
 const lokasiSaya=async()=>{try{const l=await ambilLokasi();setForm(f=>({...f,lat:l.lat.toFixed(6),lng:l.lng.toFixed(6)}))}catch{alert('GPS tidak terdeteksi')}}
 return <div className="p-4 sm:p-6 max-w-6xl mx-auto">
  <h1 className="font-disp text-lg md:text-xl font-semibold">Cabang</h1>
  <p className="text-muted-foreground text-[13px] mt-1 mb-6">Tiap cabang punya lokasi GPS absensi, karyawan, stok, kasir, dan opname sendiri. Data cabang ikut sinkron cloud. Admin melihat gabungan semua cabang di Dashboard/Inventori.</p>
  <Card title={editId?'Ubah cabang':'Tambah cabang'}>
   <form onSubmit={tambah} className="form-grid">
    <Input label="Nama cabang" value={form.name} onChange={e=>setForm({...form,name:e.target.value})} required/>
    <Input label="Alamat" value={form.address} onChange={e=>setForm({...form,address:e.target.value})}/>
    <Input label="Telepon" value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})}/>
    <Input label="Latitude GPS absen" type="number" step="any" value={form.lat} onChange={e=>setForm({...form,lat:e.target.value})}/>
    <Input label="Longitude GPS absen" type="number" step="any" value={form.lng} onChange={e=>setForm({...form,lng:e.target.value})}/>
    <Input label="Radius absen (meter)" type="number" min="10" value={form.radius} onChange={e=>setForm({...form,radius:e.target.value})}/>
    <div className="flex gap-2 flex-wrap"><Button size="sm" type="button" variant="outline" onClick={lokasiSaya}>Ambil GPS saya</Button>
    <Button size="sm" type="submit">{editId?'Simpan perubahan':'Simpan cabang'}</Button>
    {editId&&<Button size="sm" variant="outline" type="button" onClick={()=>setEditId(null)}>Batal</Button>}</div>
   </form></Card>
  <div className="grid md:grid-cols-2 gap-3.5 mt-4">
   {branches.map(b=>{const emp=db.employees.filter(e=>e.branchId===b.id).length;const stok=db.products.reduce((s,p)=>s+productBranchStock(p,b.id),0)
    return <div key={b.id} className="bg-white dark:bg-slate-900 border border-line rounded-2xl p-5">
     <div className="flex justify-between gap-2"><b className="text-[14px]">{b.name}</b>{b.id===activeId&&<Badge>Aktif admin</Badge>}</div>
     <div className="text-muted-foreground text-[12px] mt-1">{b.address||'—'} · {b.phone||'—'}</div>
     <div className="text-[12px] mt-1">GPS: {b.lat!=null?`${b.lat}, ${b.lng}`:'belum diatur'} · radius {b.radius} m</div>
     <div className="text-[12px] mt-1">{emp} karyawan · stok cabang {stok} pcs</div>
     <div className="flex gap-2 mt-3 flex-wrap">
      {b.id!==activeId&&<Button size="sm" variant="outline" onClick={()=>pilihAktif(b.id)}>Jadikan aktif</Button>}
      <Button size="sm" variant="outline" onClick={()=>{setEditId(b.id);setForm({name:b.name,address:b.address||'',phone:b.phone||'',lat:b.lat??'',lng:b.lng??'',radius:b.radius||100})}}>Ubah</Button>
      <Button size="sm" variant="destructive" onClick={()=>hapus(b.id)}>Hapus</Button>
     </div></div>})}
  </div></div>
}
