// Multi-cabang: cabang data utama di DB utama (ikut sinkron cloud).
// Stok per cabang: product.branchStock {branchId:qty}; varian sama.
// p.stock / v.stock selalu total gabungan semua cabang.
const num=v=>{const n=Number(v);return Number.isFinite(n)?Math.max(0,Math.floor(n)):0}
export const MAIN_BRANCH_ID='cabang-utama'
export function normalizeBranches(raw,settings={}){
 let list=Array.isArray(raw)?raw.filter(b=>b&&b.id&&String(b.name||'').trim()).map(b=>({id:String(b.id),name:String(b.name).trim(),address:b.address||'',phone:b.phone||'',lat:b.lat==null||b.lat===''?(settings.officeLat??null):Number(b.lat),lng:b.lng==null||b.lng===''?(settings.officeLng??null):Number(b.lng),radius:Math.max(10,Number(b.radius)||settings.officeRadius||100),active:b.active!==false,currency:b.currency||'IDR',warehouse:b.warehouse||''})):[]
 if(!list.length)list=[{id:MAIN_BRANCH_ID,name:'Cabang Utama',address:'',phone:'',lat:settings.officeLat??null,lng:settings.officeLng??null,radius:settings.officeRadius||100,active:true,currency:'IDR',warehouse:''}]
 return list
}
export const branchById=(db,id)=>db?.branches?.find(b=>b.id===id)||db?.branches?.[0]||null
export function activeBranch(db){return branchById(db,db?.settings?.activeBranchId||db?.settings?.activeOutletId)}
// Cabang karyawan: HANYA cabang yang ditetapkan Admin. Belum
// ditetapkan / tidak dikenal = null (fail-closed) — jangan jatuh ke
// cabang pertama, supaya Crew/Gudang/Admin Gudang tanpa cabang tidak
// bisa opname/inventory/absen di cabang yang bukan miliknya.
export function employeeBranch(db,emp){return db?.branches?.find(b=>b.id===emp?.branchId)||null}
export function normalizeBranchStock(map,total,branches){
 const ids=new Set((branches||[]).map(b=>b.id));const out={}
 if(map&&typeof map==='object')for(const[k,v]of Object.entries(map))if(ids.has(k)&&num(v)>0)out[k]=num(v)
 const sum=Object.values(out).reduce((a,b)=>a+b,0),t=num(total)
 if(sum!==t){ // data lama / drift: selisih ke cabang utama, total tidak berubah
   const main=(branches||[])[0]?.id||MAIN_BRANCH_ID
   if(sum<t)out[main]=(out[main]||0)+(t-sum)
   else{let excess=sum-t;for(const k of Object.keys(out).reverse()){const take=Math.min(out[k],excess);out[k]-=take;excess-=take;if(!out[k])delete out[k];if(!excess)break}}
 }
 return out
}
export const branchStockOf=(item,branchId)=>num(item?.branchStock?.[branchId])
export function productBranchStock(p,branchId){
 const vs=Array.isArray(p?.variants)?p.variants:[]
 if(vs.length)return vs.reduce((s,v)=>s+branchStockOf(v,branchId),0)
 return branchStockOf(p,branchId)
}
export function stockForBranch(p,variantId,branchId){
 const vs=Array.isArray(p?.variants)?p.variants:[]
 if(vs.length){const v=vs.find(x=>x.id===variantId);return v?branchStockOf(v,branchId):0}
 return branchStockOf(p,branchId)
}
// Terapkan delta ke satu cabang, clamp stok cabang. Return item baru+effective.
export function applyBranchDelta(item,branchId,delta){
 const d=Math.trunc(Number(delta)||0),cur=branchStockOf(item,branchId)
 const nextQty=Math.max(0,cur+d),effective=nextQty-cur
 const branchStock={...(item.branchStock||{})}
 if(nextQty>0)branchStock[branchId]=nextQty;else delete branchStock[branchId]
 return{item:{...item,branchStock,stock:Object.values(branchStock).reduce((a,b)=>a+b,0)},effective}
}
export function migrateBranches(db){
 db.branches=normalizeBranches(db.branches,db.settings||{})
 if(!db.settings)db.settings={}
 if(!db.branches.some(b=>b.id===db.settings.activeBranchId))db.settings.activeBranchId=db.branches[0].id
 db.settings.activeOutletId=db.settings.activeBranchId
 const main=db.branches[0].id
 // Karyawan tanpa cabang sah dibiarkan belum ditetapkan (fail-closed).
 ;(db.products||[]).forEach(p=>{
   if(Array.isArray(p.variants)&&p.variants.length){
     p.variants=p.variants.map(v=>{const bs=normalizeBranchStock(v.branchStock,v.stock,db.branches);return{...v,branchStock:bs,stock:Object.values(bs).reduce((a,b)=>a+b,0)}})
     p.stock=p.variants.reduce((s,v)=>s+v.stock,0);delete p.branchStock
   }else{const bs=normalizeBranchStock(p.branchStock,p.stock,db.branches);p.branchStock=bs;p.stock=Object.values(bs).reduce((a,b)=>a+b,0)}
 })
 return db
}
