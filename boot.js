// Innlogging, lagring og Claude for nettutgaven. Appen (app.js) bruker samme grensesnitt som i Claude.
// Data ligger i Supabase bak innlogging. Telefonen har en kopi, så appen virker uten nett til du logger ut.
(()=>{
const SB="https://pdbeugkqbgxkfjgvnlsf.supabase.co",KEY="sb_publishable_m4cMZ17_N9alYs_7CaqdwQ_IhD2wKCD";
const openDb=()=>new Promise((y,n)=>{const r=indexedDB.open("vinkjeller",1);r.onupgradeneeded=()=>r.result.createObjectStore("kv");r.onsuccess=()=>y(r.result);r.onerror=()=>n(r.error)});
const dbp=openDb(),tx=async(m,f)=>{const d=await dbp;return new Promise((y,n)=>{const t=d.transaction("kv",m),q=f(t.objectStore("kv"));t.oncomplete=()=>y(q&&q.result);t.onerror=t.onabort=()=>n(t.error)})};
const get=k=>tx("readonly",s=>s.get(k)),put=(k,v)=>tx("readwrite",s=>s.put(v,k)),del=k=>tx("readwrite",s=>s.delete(k)),wipe=()=>tx("readwrite",s=>s.clear());
const $$=i=>document.getElementById(i),wait=ms=>new Promise(r=>setTimeout(r,ms));
const canonB=o=>JSON.stringify(o,(k,v)=>v&&typeof v==="object"&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort((a,b)=>a[0]<b[0]?-1:1)):v);
const sb=supabase.createClient(SB,KEY,{auth:{storageKey:"vinkjeller-innlogging",detectSessionInUrl:false}});
let uid=null,next=null,running=false,ver=0,Y={rev:0,brev:0,pend:false,pbase:false,up:[],del:[]};
const saveY=()=>put("sync",Y),pending=()=>Y.pend||Y.pbase||Y.up.length>0;
const snap=d=>({exists:!!d,data:()=>JSON.parse(JSON.stringify(d)),metadata:{fromCache:false,hasPendingWrites:false}});
const busyUi=()=>!!document.querySelector("dialog[open]")||!!document.activeElement?.matches?.("form input,form textarea,form select");

/* én ting om gangen, så lagring og henting ikke går i beina på hverandre */
let chain=Promise.resolve();const lock=f=>{const p=chain.then(f,f);chain=p.catch(()=>{});return p};
const T=()=>sb.from("vinkjeller"),must=({data,error})=>{if(error)throw error;return data};

function ask(title,text,a,b){return new Promise(y=>{const d=document.createElement("dialog");d.innerHTML=`<div class="sh"><h2></h2><p></p><button class="pri"></button><button></button></div>`;d.querySelector("h2").textContent=title;d.querySelector("p").textContent=text;const[x,z]=d.querySelectorAll("button");x.textContent=a;z.textContent=b;x.onclick=()=>{d.close();d.remove();y(true)};z.onclick=()=>{d.close();d.remove();y(false)};d.oncancel=e=>e.preventDefault();document.body.append(d);d.showModal()})}

async function adopt(row){ // ta i bruk det som ligger på nett
  const b=row.brev!==Y.brev||!await get("base");let full=null;
  if(b)full=must(await T().select("base,lib").eq("user_id",uid).single());
  if(running&&!b&&next&&next(snap(row.state))===false)return false;
  await put("state",row.state);if(full){await put("base",full.base);await put("lib",full.lib)}
  Y.rev=row.rev;Y.brev=row.brev;Y.pend=Y.pbase=false;await saveY();
  if(running&&b){location.reload();return new Promise(()=>{})}
  return true}
const fetchRow=async()=>{const r=must(await T().select("state,rev,base_rev").eq("user_id",uid).maybeSingle());return r&&{state:r.state,rev:r.rev,brev:r.base_rev}};
async function conflict(){const row=await fetchRow(),mine=await get("state");if(!row){Y.rev=0;return push()}
  if(row.brev===Y.brev&&canonB(row.state)===canonB(mine)){Y.rev=row.rev;Y.pend=false;return saveY()}
  const keep=await ask("Kjelleren er endret to steder","Den er endret på en annen enhet siden sist. Du kan beholde én av utgavene.","Bruk den fra den andre enheten","Behold den på denne enheten").then(x=>!x);
  if(keep){Y.rev=row.rev;Y.pend=Y.pbase=true;await saveY();return push()}
  Y.brev=-1;await adopt(row);if(running){location.reload();return new Promise(()=>{})}}
async function push(){const v=ver,row={state:await get("state")};if(!row.state)return;
  if(Y.pbase||!Y.rev){row.base=await get("base")||[];row.lib=await get("lib")||{}}
  let r;if(!Y.rev){const q=await T().insert(row).select("rev,base_rev");if(q.error?.code==="23505")return conflict();r=must(q)[0]}
  else{r=must(await T().update(row).eq("user_id",uid).eq("rev",Y.rev).select("rev,base_rev"))[0];if(!r)return conflict()}
  Y.rev=r.rev;Y.brev=r.base_rev;Y.pbase=false;if(v===ver)Y.pend=false;await saveY()}
async function files(){const B=sb.storage.from("vinkjeller");
  for(const id of[...Y.up]){const b=await get("blob:"+id);if(b){const{error:e}=await B.upload(`${uid}/${id}`,b,{contentType:b.type||"image/jpeg"});if(e&&!/exist|duplicate/i.test(e.message+e.error))throw e}Y.up=Y.up.filter(x=>x!==id);await saveY()}
  if(Y.del.length){const l=[...Y.del],{error:e}=await B.remove(l.map(i=>`${uid}/${i}`));if(e)throw e;Y.del=Y.del.filter(x=>!l.includes(x));await saveY()}
  const st=await get("state"),keys=new Set(await tx("readonly",s=>s.getAllKeys()));let n=0;
  for(const id of Object.values(st?.img||{}))if(/^[\w-]{8,64}$/.test(id)&&!keys.has("blob:"+id)){const{data}=await B.download(`${uid}/${id}`);if(data){await put("blob:"+id,data);if(++n%6===0)window.__draw?.()}}
  if(n)window.__draw?.()}
const syncState=()=>lock(async()=>{if(Y.pend||Y.pbase)return push();if(running&&busyUi())return;const row=await fetchRow();if(!row){if(await get("state")){Y.rev=0;Y.pend=Y.pbase=true;await saveY();return push()}return}if(row.rev!==Y.rev)await adopt(row)});
const syncFiles=()=>lock(files).catch(()=>{});
let last=0;const sync=async force=>{if(!uid||!navigator.onLine||!force&&Date.now()-last<8000)return;last=Date.now();const had=pending();await syncState();syncFiles().then(()=>{if(had&&!pending()&&$$("save").textContent==="Lagret på enheten")$$("save").textContent="Lagret"})};
addEventListener("online",()=>sync(true).catch(()=>{}));document.addEventListener("visibilitychange",()=>{if(!document.hidden&&running)sync().catch(()=>{})});
setInterval(()=>{if(running&&!document.hidden&&pending())sync(true).catch(()=>{})},30000);

/* grensesnittet appen bruker */
const doc={async set(v){await put("state",v);ver++;Y.pend=true;await saveY();if(!uid||!navigator.onLine)return"Lagret på enheten";
  try{await Promise.race([lock(()=>Y.pend||Y.pbase?push():0),wait(12000).then(()=>{throw 0})]);return"Lagret"}catch{return"Lagret på enheten"}},
  onSnapshot(f,err){get("state").then(d=>{f(snap(d));next=f},err);return()=>{next=null}}};
const post=async(b,signal)=>{const{data:{session:s}}=await sb.auth.getSession();if(!s)throw{code:"session_expired"};let r,j;try{r=await fetch(SB+"/functions/v1/vinkjeller-ai",{method:"POST",signal,headers:{Authorization:"Bearer "+s.access_token,apikey:KEY,"Content-Type":"application/json"},body:JSON.stringify(b)});j=await r.json()}catch(e){throw{code:signal?.aborted?"cancelled":navigator.onLine?"failed":"offline"}}
  if(!r.ok)throw{code:r.status===401?"session_expired":j?.code||"failed"};return j};
const b64=b=>new Promise((y,n)=>{const f=new FileReader;f.onload=()=>y(f.result.split(",")[1]);f.onerror=n;f.readAsDataURL(b)});
const parse=t=>{const m=t.match(/```(?:json)?\s*([\s\S]*?)```/),s=(m?m[1]:t).trim();try{return JSON.parse(s)}catch{const i=s.search(/[[{]/),e=Math.max(s.lastIndexOf("]"),s.lastIndexOf("}"));if(i<0||e<i)throw{code:"failed"};try{return JSON.parse(s.slice(i,e+1))}catch{throw{code:"failed"}}}};
const sample={limits:async()=>({images:{maxCount:8}}),async json(prompt,{images,signal}={}){const l=images?[].concat(images):[];return parse((await post({prompt,images:await Promise.all(l.map(async b=>({type:b.type||"image/jpeg",data:await b64(b)})))},signal)).text)}};
const caps={db:async()=>({collection:()=>({doc:()=>doc})}),user:async()=>({id:async()=>"meg"}),sample:async()=>{if(!uid)return null;for(let i=0;i<2;i++){try{return(await post({ping:true})).klar?sample:null}catch(e){if(e.code!=="failed")return null;await wait(1500)}}return null},
assets:async()=>({async upload(b){const id="b"+crypto.randomUUID().replace(/-/g,"");await put("blob:"+id,b);Y.up.push(id);await saveY();syncFiles();return{id,url:"_blob/"+id,sizeBytes:b.size,contentType:b.type}},async delete(id){await del("blob:"+id);if(Y.up.includes(id))Y.up=Y.up.filter(x=>x!==id);else Y.del.push(id);await saveY();syncFiles();return{deleted:true}}}),
downloads:async()=>({async save({filename,data}){const type=filename.endsWith(".json")?"application/json":"text/csv",f=new File([data],filename,{type});if(matchMedia("(pointer:coarse)").matches&&navigator.canShare?.({files:[f]}))return navigator.share({files:[f]}).catch(e=>{if(e.name!=="AbortError")throw e});const a=document.createElement("a");a.href=URL.createObjectURL(f);a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),6e4)}})};
window.claude={use:n=>caps[n]?caps[n]():Promise.resolve(null)};window.__blob="_blob/";
window.__setBase=async(b,s,l)=>{const old=Object.values((await get("state"))?.img||{});await put("base",b);await put("lib",l||{});await put("state",s);ver++;Y.pend=Y.pbase=true;Y.del.push(...old.filter(i=>!Object.values(s.img||{}).includes(i)&&!Y.up.includes(i)));await saveY();if(navigator.onLine)await Promise.race([lock(push).catch(()=>{}),wait(10000)])};

/* innlogging */
const LOGERR=e=>e?.code==="42501"?"Denne kontoen har ikke tilgang til vinkjelleren.":/invalid login|invalid_credentials/i.test((e?.message||"")+(e?.code||""))?"E-posten eller passordet er feil.":e?.status===429?"For mange forsøk. Vent litt og prøv igjen.":!navigator.onLine||/fetch|network/i.test(e?.name+e?.message)?"Får ikke kontakt. Sjekk nettet og prøv igjen.":"Innloggingen virket ikke. Prøv igjen.";
function login(msg){document.documentElement.dataset.vis="inn";$$("save").textContent="";const f=$$("lf"),er=$$("le"),b=$$("lb");er.textContent=msg||"";er.hidden=!msg;
  $$("lv").onclick=()=>{const p=$$("lp"),s=p.type==="password";p.type=s?"text":"password";$$("lv").textContent=s?"Skjul":"Vis";$$("lv").setAttribute("aria-pressed",s)};
  return new Promise(y=>{f.onsubmit=async e=>{e.preventDefault();const m=$$("lm").value.trim(),p=$$("lp").value;er.hidden=true;const bad=t=>{er.textContent=t;er.hidden=false};if(!m)return bad("Skriv e-posten din.");if(!p)return bad("Skriv passordet ditt.");b.disabled=true;b.textContent="Logger inn …";
    try{const{data,error}=await sb.auth.signInWithPassword({email:m,password:p});if(error)throw error;const a=await sb.rpc("vinkjeller_ai",{p_tell:false});if(a.error){await sb.auth.signOut({scope:"local"});throw a.error}$$("lp").value="";y(data.user)}catch(x){bad(LOGERR(x))}b.disabled=false;b.textContent="Logg inn"}})}
async function logout(b){if(pending()){b.disabled=true;await sync(true).catch(()=>{});await syncFiles();b.disabled=false}
  if(pending()&&!await ask("Noe er ikke lagret på nett","De siste endringene finnes bare på denne enheten. Logger du ut nå, forsvinner de.","Bli innlogget","Logg ut likevel").then(x=>!x))return;
  running=false;uid=null;try{await sb.auth.signOut({scope:"local"})}catch{}await wipe();location.reload()}

(async()=>{if("serviceWorker"in navigator)try{const had=!!navigator.serviceWorker.controller,reg=await navigator.serviceWorker.register("sw.js");/* ny versjon tas i bruk med en gang; tjenesten laster siden på nytt, dette er reserven */if(had)navigator.serviceWorker.addEventListener("controllerchange",()=>setTimeout(()=>location.reload(),2500),{once:true});document.addEventListener("visibilitychange",()=>{if(!document.hidden)reg.update().catch(()=>{})});await Promise.race([navigator.serviceWorker.ready.then(()=>navigator.serviceWorker.controller||new Promise(r=>navigator.serviceWorker.addEventListener("controllerchange",r,{once:true}))),wait(2500)])}catch{}
navigator.storage?.persist?.().catch(()=>{});
let owner=await get("owner");Y={...Y,...await get("sync")};
let user=null,off=false;const s=await Promise.race([sb.auth.getSession(),wait(3500).then(()=>({late:true}))]);
if(s.data?.session)user=s.data.session.user;else if(owner&&(s.late||!navigator.onLine||s.error?.name==="AuthRetryableFetchError"))off=true;
if(!user&&!off)user=await login(owner?"Logg inn på nytt for å åpne kjelleren.":"");
document.documentElement.dataset.vis="henter";$$("save").textContent="Henter …";
if(user){if(owner&&owner!==user.id){await wipe();Y={rev:0,brev:0,pend:false,pbase:false,up:[],del:[]};owner=null}
  uid=user.id;if(!owner){const st=await get("state");if(st){Y.pend=Y.pbase=true;Y.up=[...new Set([...Y.up,...Object.values(st.img||{})])];Y.rev=0}await put("owner",uid);await saveY()}
  let err=null;const p=syncState().catch(e=>{err=e});const first=!await get("state")&&!owner;let done=false;p.then(()=>done=true);await Promise.race([p,wait(first?25000:5000).then(async()=>{while(!done&&document.querySelector("dialog[open]"))await wait(300)})]);
  if(first&&(err||!done)){await del("owner");document.documentElement.dataset.vis="inn";$$("le").textContent="Fikk ikke hentet kjelleren. Last siden på nytt og prøv igjen.";$$("le").hidden=false;$$("lf").onsubmit=e=>{e.preventDefault();location.reload()};$$("lb").textContent="Prøv igjen";return}}
else uid=owner;
sb.auth.onAuthStateChange(e=>{if(e==="SIGNED_OUT"&&running)location.reload()});
window.__base=await get("base");window.__lib=await get("lib");
$$("konto").hidden=false;$$("hvem").textContent=user?.email?`Innlogget som ${user.email}`:"Innlogget. Du er uten nett nå.";$$("ut").onclick=e=>logout(e.target);
running=true;document.documentElement.dataset.vis="app";
const e=document.createElement("script");e.src="app.js";e.onload=()=>{last=Date.now();syncFiles()};document.body.append(e)})();
})();
