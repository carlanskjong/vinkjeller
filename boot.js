// Lagring på enheten: samme grensesnitt som appen bruker i Claude, men i nettleserens egen database.
const openDb=()=>new Promise((y,n)=>{const r=indexedDB.open("vinkjeller",1);r.onupgradeneeded=()=>r.result.createObjectStore("kv");r.onsuccess=()=>y(r.result);r.onerror=()=>n(r.error)});
const dbp=openDb(),tx=async(m,f)=>{const d=await dbp;return new Promise((y,n)=>{const t=d.transaction("kv",m),q=f(t.objectStore("kv"));t.oncomplete=()=>y(q&&q.result);t.onerror=t.onabort=()=>n(t.error)})};
const get=k=>tx("readonly",s=>s.get(k)),put=(k,v)=>tx("readwrite",s=>s.put(v,k)),del=k=>tx("readwrite",s=>s.delete(k));
const snap=d=>({exists:!!d,data:()=>d,metadata:{fromCache:false,hasPendingWrites:false}});
const doc={set:v=>put("state",v),onSnapshot(next,err){get("state").then(d=>next(snap(d)),err);return()=>{}}};
const caps={db:{collection:()=>({doc:()=>doc})},user:{id:async()=>"meg"},
assets:{async upload(b){const id="b"+crypto.randomUUID().replace(/-/g,"");await put("blob:"+id,b);return{id,url:"_blob/"+id,sizeBytes:b.size,contentType:b.type}},async delete(id){await del("blob:"+id);return{deleted:true}}},
downloads:{async save({filename,data}){const type=filename.endsWith(".json")?"application/json":"text/csv",f=new File([data],filename,{type});if(matchMedia("(pointer:coarse)").matches&&navigator.canShare?.({files:[f]}))return navigator.share({files:[f]});const a=document.createElement("a");a.href=URL.createObjectURL(f);a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),6e4)}}};
window.claude={use:async n=>caps[n]||null};window.__blob="_blob/";
window.__setBase=async(b,s,l)=>{await put("base",b);await put("lib",l||{});await put("state",s)};
(async()=>{if("serviceWorker"in navigator)try{await navigator.serviceWorker.register("sw.js");await Promise.race([navigator.serviceWorker.ready.then(()=>navigator.serviceWorker.controller||new Promise(r=>navigator.serviceWorker.addEventListener("controllerchange",r,{once:true}))),new Promise(r=>setTimeout(r,2500))])}catch{}
navigator.storage?.persist?.().catch(()=>{});
try{window.__base=await get("base");window.__lib=await get("lib")}catch{}
const s=document.createElement("script");s.src="app.js";document.body.append(s)})();
