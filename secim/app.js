'use strict';
const api='https://somass-secim.createandgotr.chatgpt.site/api/';
const params=new URLSearchParams(location.search);
// Preserve saved links (including searches and product-card mode) without reloading.
const retiredSource=['Fotoğraf arşivi','Web styling','SOFF onaylı'].includes(params.get('koleksiyon'));
const retiredTab=['stil','gun'].includes(params.get('sekme'));
if(retiredSource||retiredTab){
 if(retiredSource)params.delete('koleksiyon');
 if(retiredTab)params.delete('sekme');
 history.replaceState(history.state,'',location.pathname+(params.size?'?'+params:'')+location.hash)
}
if(params.get('koleksiyon')==='Rötuş'){
 params.delete('koleksiyon');
 params.set('sekme','revize');
 params.set('durum','tumu');
 history.replaceState(history.state,'',location.pathname+'?'+params+location.hash)
}
const tab=params.get('sekme'), dropped=tab==='elenen'||tab==='gitsinler';
// library.js reads this optional section title when opening the gallery.
const section='';
const lucea=false,inspiration=false,auditPage=false,library=true;
let synced=false;
const approvedPage=tab==='onaylandi';
const wowPage=params.get('sekme')==='wow';
const revisionPage=params.get('sekme')==='revize';
const gallery=lucea&&['katalog','takimlar'].includes(params.get('galeri'))?params.get('galeri'):'renk';
const teams=gallery==='takimlar';
const $=id=>document.getElementById(id),dlg=$('zoom'),modes=['keep','all','notes','homes'];
let lib,hasText=false;
if(!wowPage)modes.unshift('pending');
if(library&&!wowPage&&!revisionPage)modes.push('reviewWow');
if(coverPicker.active())modes.push('covers','banners');

const fold=s=>s.toLocaleLowerCase('tr').replaceAll('ı','i').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
const key='somass-secim:1:', records=new Map(), shared=new Map(), historyStack=[];
const label=c=>c==='k'?'Kalsın':c==='g'?'Gitsin':c==='p'?'Bekleyen':'Karar yok';
const pageSize=()=>matchMedia('(max-width:760px)').matches?20:40;
let data=[],view=[],mode='all',shown=pageSize(),current,token,person,storage=true,loading=false,sending=false,offline=false,failed=false,cursor={updated:0,id:0};
const wowButtons={};
// Folder decisions belong to the photo. A real decision supersedes the import
// for everyone. Notes and WOW marks alone never change the folder decision.
function stats(x){
 const all=choices(x.code);
 const initial=x.initialChoice&&!all.some(r=>r.choice)?x.initialChoice:'';
 const lead=all.find(r=>r.person===studio.mainPerson&&['k','g'].includes(r.choice));
 const keep=lead?lead.choice==='k':initial==='k'||all.some(r=>r.choice==='k');
 const drop=lead?lead.choice==='g':initial==='g'||all.some(r=>r.choice==='g');
 return {initial,keep,blocked:drop&&!keep,conflict:drop&&keep,wows:all.filter(r=>r.wow).length}
}
function updateImportLinks(family){
 const active=lib.items.filter(x=>!studio.approved(x));
 const source=active.filter(x=>x.initialChoice);
 const visible=source.filter(x=>!stats(x).blocked).length;
 const count=$('rejectedCount');
 count.textContent=active.filter(x=>stats(x).blocked).length;
 count.hidden=false;
 $('importNav').hidden=!source.length||wowPage||revisionPage||approvedPage||!!family&&family!=='Yemek odası takımları';
 const links=[$('reviewedPhotos'),$('rejectedPhotos')];
 links.forEach((link,i)=>{
  link.querySelector('span').textContent=i?source.length-visible:visible;
  if(family==='Yemek odası takımları'&&dropped===!!i)link.setAttribute('aria-current','page');
  else link.removeAttribute('aria-current');
 })
}
function wowCaption(el,x){
 const active=!!mine(x.code).wow,{wows,blocked}=stats(x);
 const action=active?'WOW işaretimi kaldır':'WOW ver';
 const count=wows?wows+' tarayıcıdan WOW geldi':'Henüz WOW yok';
 const info=x.kind==='ref'?'Bu işaret İlham görselleri sekmesinde görünür.':blocked?'Gitsin oyu olduğu için WOW seçkisine girmez.':'Instagram, ana sayfa ve blog için öncelikli seçim.';
 el.setAttribute('aria-pressed',String(active));
 el.setAttribute('aria-label',x.code+' · '+action+' · '+count);
 el.title=action+' · '+count+'. '+info;
 el.classList.toggle('popular',wows>0);
 el.querySelector('span').textContent=active?'✓':'✦';
 el.querySelector('.wowCount').textContent=wows?String(wows):'';
 if(el===$('wowZoom'))$('wowInfo').textContent=(wows?count+'. ':'')+(blocked||!wows?info:'');
}
function toggleWow(x){
 const me=mine(x.code),idx=view.indexOf(x);
 save(x.code,me.choice,me.note,true,!me.wow);
 draw();
 if(!dlg.open){
  wowButtons[x.code]?.focus({preventScroll:true});
  return
 }
 // A WOW mark never submits or discards a draft error note.
 if(!view.includes(x)&&$('note').value.trim()===me.note&&!revisions.editing()){
  if(!view.length)dlg.close();
  else zoom(view[Math.min(Math.max(0,idx),view.length-1)]);
  return
 }
 wowCaption($('wowZoom'),x);
 $('pos').textContent=view.includes(x)?(view.indexOf(x)+1)+' / '+view.length:'—';
}
function persist(k,v){
 try{localStorage.setItem(key+k,JSON.stringify(v))}catch{storage=false}
}
function get(k){
 try{return JSON.parse(localStorage.getItem(key+k))}catch{storage=false;return null}
}
// Browser-only choices used to be private. Keep their originals and ask on
// each device before putting those notes into the public shared gallery.
const olderLocal=new Set();
function oldReview(c){
 const r=get('tarayici:'+c), b=get('bolge:'+c);
 const choice=r&&['k','g',''].includes(r.choice)&&typeof r.note==='string'&&Number.isSafeInteger(r.version)&&(r.choice||r.note||r.wow||r.tasks?.b)?r:null;
 const region=b?.code===c&&Array.isArray(b.marks)&&Number.isSafeInteger(b.version)&&(b.realHome||b.requested||b.marks.length)?b:null;
 const sig=(choice?.version||0)+'/'+(region?.version||0);
 return {choice,region,sig,needed:!!((choice||region)&&get('aktarildi:'+c)!==sig)}
}
function collectLocal(x){
 if(x.recentSource&&!x.deviceOnly&&oldReview(x.code).needed)olderLocal.add(x.code)
}
function transferPanel(){
 if(!olderLocal.size||$('shareOld'))return;
 const area=document.createElement('section');area.id='shareOld';area.setAttribute('aria-label','Eski yerel kayıtlar');
 area.style.cssText='margin:12px 0;padding:14px;background:#eef2ed;border-radius:12px;line-height:1.5';
 const t=document.createElement('p'),b=document.createElement('button');
 t.textContent=olderLocal.size+' fotoğrafın eski seçimi veya notu bu tarayıcıda. Aktarırsan bağlantıyı açan herkes bunları görebilir. Mevcut ortak kararlar korunur.';
 t.style.margin='0 0 10px';t.setAttribute('role','status');
 b.type='button';b.className='main';b.textContent='Ortak kayda aktar';area.append(t,b);$('deviceNotice').after(area);
 b.onclick=async()=>{
  if(!synced||offline||!revisions.ready||sending||!storage){retry();t.textContent='Bağlantı ve kayıtlar hazır olduğunda tekrar dene. Eski notların bu tarayıcıda korunuyor.';return}
  b.disabled=true;
  let kept=[],done=0;
  try{
   for(const code of [...olderLocal]){
    const {choice,region,sig,needed}=oldReview(code);
    if(!needed){olderLocal.delete(code);continue}
    const x=data.find(p=>p.code===code);
    if(!x||x.deviceOnly)continue;
    t.textContent=code+' kontrol ediliyor…';
    let conflict=false;
    if(choice){
     const r=mine(code);
     if(!r.version&&!r.dirty){
      const flags={...r.tasks};
      if(choice.tasks?.b)flags.b=choice.tasks.b;
      save(code,choice.choice,choice.note,false,!!choice.wow,flags);
      while(sending)await new Promise(ok=>setTimeout(ok,120));
     }
     const saved=mine(code);
     if(saved.dirty||failed||offline)throw Error();
     if((choice.tasks?.b&&!saved.tasks?.b)||saved.choice!==choice.choice||saved.note!==choice.note||!!saved.wow!==!!choice.wow)conflict=true
    }
    if(region)await revisions.importLocal(x,region);
    if(conflict){kept.push(code);continue}
    persist('aktarildi:'+code,sig);if(!storage)throw Error();
    olderLocal.delete(code);done++
   }
   t.textContent=(done?done+' fotoğrafın kaydı aktarıldı. ':'')+(kept.length?'Farklı kararlar bulundu. Bu kodların önceki seçimleri bu tarayıcıda korundu. '+kept.join(', '):'Ortak kayıt güncel.');
   b.hidden=!olderLocal.size||kept.length===olderLocal.size;
  }catch{t.textContent='Aktarım tamamlanamadı. Eski kayıtların korunuyor. Devam etmek için tekrar dene.'}
  finally{b.disabled=false;draw();syncStatus()}
 }
}

const verifiedCodes=new Set(["L1819","L1820","L1822","L1824","L1825","L1827","L1828","L1829","L1830","L1831","L1832","L1833","L1834","L1835","L1836","L1837","L1839","L1840","L1841","L1842","L1844","L1845","L1846","L1847","L1849","L1850","L1851","L1852","L1854","L1855","L1856","L1857","L1858","L1859","L1860","L1861","L1862","L1863","L1864","L1865","L1866","L1867","L1868","L1869","L1871","L1872","L1873","L1875","L1877","L1878","L1884","L1886","L1887","L1888","L1889","L1892","L1893","L1894","L1895","L1896","L1897","L1898","L1901","L1902","L1903","L1904","L1905","L1906","L1908","L1910","L1911","L1912","L1913","L1914","L1915","L1916","L1917","L1918","L1919","L1920","L1921","L1922","L1923","L1924","L1925","L1926","L1929"]);
async function reviewStatus(items){
 if (items.every(p=>verifiedCodes.has(p.code)))return;
 try{
  const r=await fetch(api+'ortak?kapsam=yeni',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(7300)});
  if(!r.ok)return;
  const s=await r.json();
  if(s.choices===true&&s.revisions===true&&Array.isArray(s.codes))for(const c of s.codes)if(/^L[0-9]{4}$/.test(c))verifiedCodes.add(c)
 }catch{}
}
const deviceCodes=new Set();
const recordKey=code=>deviceCodes.has(code)?'tarayici:'+code:code;
function loadRecord(code){
 const r=studio.decode(get(recordKey(code)));
 if(r&&deviceCodes.has(code))r.dirty=false;
 if(r&&['','k','g','p'].includes(r.choice)&&typeof r.note==='string'&&Number.isSafeInteger(r.version))records.set(code,r)
}
const mine=code=>records.get(code)||{choice:'',note:'',version:0};
const others=code=>[...(shared.get(code)?.values()||[])].filter(r=>r.person!==person);
function choices(code){
 const me=mine(code),rows=others(code);
 if(me.choice||me.note||me.wow||studio.hasTasks(me))rows.unshift({...me,person});
 return rows
}
function storageMessage(){
 const el=$('deviceNotice');
 const isRecent=studio.source()==='Yeni çekimler';
 el.hidden=!(unavailable||(!storage&&deviceCodes.size)||view.some(x=>x.deviceOnly));
 el.textContent=unavailable?'Yeni çekimler yüklenemedi. Sayfayı yenileyerek tekrar dene.':
   !storage?'Tarayıcıya kaydedilemiyor. Yeni çekimlerdeki kararlar bu sekme kapanınca kaybolabilir.':
   (isRecent&&view.every(x=>x.deviceOnly)?'Bu çekimlerde':'“Bu cihaz” etiketli çekimlerde')+' seçim ve notlar yalnızca bu tarayıcıya kaydedilir.'
}
function syncStatus(){
 storageMessage();
 const n=[...records.values()].filter(x=>x.dirty).length;
 $('status').textContent=n?(sending?'Kaydediliyor…':'Bekleyen kayıt · '+n):offline?'Bağlantı bekleniyor':(storage?'Ortak kayıt · ':'Geçici oturum · ')+person;
 $('alert').hidden=!offline&&!failed;
 $('failure').textContent=failed?'Bazı seçimler ortak kayda ulaşmadı. Sayfayı kapatmadan tekrar dene.':'Ortak kayıt güncellenemedi. Bağlantını kontrol et.';
}
function storeRow(row){
 row=studio.decode(row);
 if(deviceCodes.has(row.code))return;
 const local=mine(row.code);
 if(row.person===person&&!local.dirty&&row.version>local.version){
  const {choice,note,version,wow}=row;
  const entry={choice,note,version,wow,tasks:row.tasks,dirty:false};
  records.set(row.code,entry);persist(row.code,entry)
 }
 if(!shared.has(row.code))shared.set(row.code,new Map());
 const m=shared.get(row.code);
 if(row.choice||row.note||row.wow||studio.hasTasks(row))m.set(row.person,row);else m.delete(row.person)
}
async function refresh(){
 if(loading||document.hidden&&synced||!data.length)return;
 loading=true;
 try{
  let more=true,changed=false;
  while(more){
   const res=await fetch(api+'ortak?since='+cursor.updated+'&id='+cursor.id,{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(14000)});
   if(!res.ok)throw Error();
   const page=await res.json();
   if(!Array.isArray(page.rows))throw Error();
   for(const row of page.rows){storeRow(row);cursor=row;changed=true}
   more=page.more&&page.rows.length>0
  }
  offline=false;
  if(changed||!synced){
   synced=true;
   draw();
   if(dlg.open&&current){
    if(library)album.modal(current);
    pick($('pick'),current);showOthers();wowCaption($('wowZoom'),current);
    $('pos').textContent=view.includes(current)?(view.indexOf(current)+1)+' / '+view.length:'—'
   }
  }
 }catch{offline=true;if(!synced&&deviceCodes.size)draw()}
 finally{loading=false;syncStatus()}
}
async function send(){
 if(sending)return;
 sending=true;syncStatus();
 try{
  for(;;){
   const batch=[...records].filter(([c,r])=>r.dirty&&!deviceCodes.has(c)).slice(0,4);
   if(!batch.length)break;
   const results=await Promise.allSettled(batch.map(async([code,row])=>{
    const {choice,note,version}=row;
    const res=await fetch(api+'secim',{method:'POST',credentials:'omit',headers:{'Content-Type':'text/plain;charset=UTF-8'},
     body:JSON.stringify({token,code,choice,note:studio.encode(row),version,wow:row.wow}),keepalive:true,signal:AbortSignal.timeout(16000)});
    if(!res.ok)throw Error();
    const out=await res.json();
    if(!out.saved||out.version!==version||out.code!==code||(row.wow!==undefined&&out.wow!==row.wow))throw Error();
    if(mine(code).version===version){
     row.dirty=false;
     const latest=get(code);
     if(!latest||latest.version<=version)persist(code,row)
    }
   }));
   if(results.some(r=>r.status==='rejected'))throw Error()
  }
  failed=false
 }catch{failed=true;viewer.notice('Ortak kayıt bekliyor. Bağlantını kontrol et.')}
 finally{sending=false;syncStatus();if(dlg.open&&current){studio.updateModal(current);if($('note').value.trim()===mine(current.code).note)noteStatus()}}
}
function noteStatus(){
 const r=mine(current.code);
 if(current.deviceOnly){
  $('hint').textContent=!storage?'Not bu sekme kapanınca kaybolabilir.':r.note?'Bu tarayıcıya kaydedildi.':'Notun yalnızca bu tarayıcıda saklanır.';
  $('hint').classList.toggle('error',!storage);return
 }
 $('hint').textContent=r.dirty?(failed?'Gönderilemedi. Yeniden dene.':'Kaydediliyor…'):r.note?'Ortak kayıtta görünüyor.':'Notunu herkes görebilir. Kişisel bilgi yazma.';
 $('hint').classList.toggle('error',r.dirty&&failed)
}
function save(code,choice,note,remember=true,wow=!!mine(code).wow,tasks=mine(code).tasks||{}){
 const before=mine(code);
 if(before.choice===choice&&before.note===note&&!!before.wow===wow&&JSON.stringify(before.tasks||{})===JSON.stringify(tasks))return false;
 if(studio.encode({note,tasks}).length>600){window.alert('İşaretler ve not birlikte 600 karakteri geçiyor. Kaydın korunuyor. Notu biraz kısaltıp tekrar dene.');return false}
 gridFeedback.hide();
 if(remember)historyStack.push({code,choice:before.choice,note:before.note,wow:!!before.wow,tasks:before.tasks||{}});
 const row={choice,note,wow,tasks,version:Math.max(Date.now(),before.version+1),dirty:!deviceCodes.has(code)};
 persist(recordKey(code),row);
 records.set(code,row);syncStatus();
 if(row.dirty)send();
 else if(!storage)viewer.notice('Kalıcı kayıt yapılamadı. Bu sekmeyi açık tut.')
 return true
}
function choose(x,choice){
 if(dlg.open&&!revisions.canLeave())return;
 if(dlg.open&&library&&!lib.allowLeave())return;
 if(dlg.open)revisions.close();
 const i=view.indexOf(x),me=mine(x.code);
 const note=dlg.open?$('note').value.trim():me.note;
 const flags={...me.tasks};
 if(choice==='g')delete flags.b;
 if(!save(x.code,choice,note,true,!!me.wow,flags))return;
 draw();
 if(!dlg.open&&!view.includes(x))gridFeedback.show(x,choice);
 if(dlg.open){
  if(!view.length)dlg.close();
  else if(viewer.enabled()&&view.includes(x)){
   pick($('pick'),x);$('note').value=mine(x.code).note;
   noteStatus();showOthers();wowCaption($('wowZoom'),x);
   album.modal(x);revisions.open(x,false);
   $('pos').textContent=(view.indexOf(x)+1)+' / '+view.length
  }else{
   zoom(view.includes(x)?x:view[Math.min(Math.max(i,0),view.length-1)],false,true);
   if(x!==current)viewer.notice(x.code+' · '+label(choice))
  }
 }
}
// Approvals are per frame and reviewer. Neither a vote nor a production request.
function toggleApproval(x){
 if(!dlg.open||current!==x)return;
 const row=mine(x.code),flags={...row.tasks},removing=!!flags.b;
 if(!removing&&(row.choice==='g'||stats(x).blocked))return;
 if(!studio.belongs(x)||!revisions.canLeave()||!lib.allowLeave())return;
 if(removing)delete flags.b;else flags.b=String(Date.now());
 const note=$('note').value.trim();
 if(!save(x.code,row.choice,note,true,!!row.wow,flags))return;
 dlg.close();
 draw();
 gridFeedback.show(x,removing?'unapprove':'approve')
}
function pick(el,x){
 el.replaceChildren();
 for(const v of ['k','g']){
  const b=document.createElement('button');b.className=v;const icon=document.createElement('span');icon.className='pickIcon';icon.setAttribute('aria-hidden','true');
  icon.textContent=v==='k'?'✓':'✕';b.append(icon,' '+label(v));
  const fallback=stats(x).initial;
  const active=(mine(x.code).choice||fallback)===v;
  if(active&&fallback)b.title=fallback==='g'?'Kontrol edilen klasörde yok':'Kontrol edilen klasörde var';
  b.setAttribute('aria-pressed',String(active));b.disabled=active;
  b.onclick=()=>choose(x,v);el.append(b)
 }
 if(el===$('pick')&&library){
  const b=document.createElement('button'),on=studio.approved(x);
  b.type='button';b.id='approveFrame';b.setAttribute('aria-pressed',String(on));
  b.textContent=on?'✓ Onaylandı · Geri al':'Onayla';
  b.disabled=!on&&(mine(x.code).choice==='g'||stats(x).blocked);
  b.title=b.disabled?'Önce Gitsin kararını kaldır':on?'Bu kareyi önceki listelerine geri getir':'Bu kareyi Bitti / Onaylandı sekmesine taşı';
  b.setAttribute('aria-label',x.code+' · '+b.textContent);
  b.onclick=()=>toggleApproval(x);el.append(b)
 }
}
function cardFooter(card,x){
 const el=card.querySelector('.write'),code=x.code;
 const action=mine(code).note?'Notumu düzenle':'Hata notu ekle';
 const rows=choices(code),k=rows.filter(x=>x.choice==='k').length,g=rows.filter(x=>x.choice==='g').length,notes=rows.filter(x=>x.note).length;
 el.setAttribute('aria-label',code+' · '+(stats(x).initial?'Klasör seçimi '+label(stats(x).initial):k+' Kalsın · '+g+' Gitsin')+' · '+notes+' not · '+action);
 if(library&&x.kind!=='ref')return album.footer(card,x,{k,g,notes,action});
 for(const [cls,title] of [['yes',k?'✓ '+k:''],['no',g?'✕ '+g:''],['count',notes?notes+' not':'']]){
  if(!title)continue;const s=document.createElement('span');s.className=cls;s.textContent=title;el.append(s)
 }
 if(k&&g){const badge=document.createElement('span');badge.className='conflict';badge.textContent='Oylar farklı';el.append(badge)}
 const t=document.createElement('span');t.textContent=action;el.append(t)
}
function restoreFamily(){
 const requested=params.get('aile')||params.get('koleksiyon');
 if(requested&&[...$('family').options].some(x=>x.value===requested))$('family').value=requested;
}
// Keep the complete order for filtering and the viewer. Only mount successive
// batches in the gallery. Reuse unchanged frames across votes and sync events.
const pager=(()=>{
 const grid=$('grid'),more=$('more');
 let groups=[],mounted=0,queued=0;
 const canObserve=typeof IntersectionObserver==='function';
 function load(img){
  const src=img.dataset.preview;
  if(!src||!img.isConnected)return;
  thumbnails?.unobserve(img);
  img.src=src;
  delete img.dataset.preview
 }
 const thumbnails=canObserve?new IntersectionObserver(entries=>{
  for(const entry of entries)if(entry.isIntersecting)load(entry.target)
 },{rootMargin:'420px 0px 640px 0px'}):null;
 const end=canObserve?new IntersectionObserver(entries=>{
  if(!entries.some(e=>e.isIntersecting)||queued)return;
  queued=requestAnimationFrame(()=>{
   queued=0;
   if(!more.hidden&&!dlg.open&&more.getBoundingClientRect().top<=innerHeight+920)next()
  })
 },{rootMargin:'0px 0px 900px 0px'}):null;
 const snapshots=new WeakMap();
 function signature(x){
  const v=stats(x),me=mine(x.code);
  return [v.initial,v.keep,v.blocked,v.conflict,v.wows,me.choice,!!me.wow,
   revisions.get(x).requested,revisions.notes(x).length,studio.sig(x),x.room,photos.roomSize(x),studio.products,lib.grouping,studio.products?album.placeStamp(x):0].join('|')
 }
 function mount(append){
  const limit=Math.min(groups.length,shown);
  const cards=[],fresh=[];
  const existing=new Map();
  if(!append){
   for(const card of grid.children)existing.set(card.dataset.groupKey||card.dataset.code,card);
   for(const code in wowButtons)delete wowButtons[code]
  }
  for(let i=append?mounted:0;i<limit;i++){
   const list=groups[i],x=list.product?studio.face(list):library?album.face(list):list[0];
   const old=existing.get(list.product||x.code),snapshot=snapshots.get(old);
   const state=library?signature(x):'';
   // One product can show different photos with identical review states.
   if(library&&snapshot&&old.dataset.code===x.code&&snapshot.state===state&&snapshot.list.length===list.length&&
    list.every((item,index)=>item===snapshot.list[index])){
    existing.delete(list.product||x.code);
    cards.push(old);
    wowButtons[x.code]=old.querySelector('.wow');
    continue
   }
   const card=makeFrame(list,x);
   snapshots.set(card,{list,state});
   cards.push(card);
   fresh.push(card.querySelector('.photo img'))
  }
  if(append||!grid.childElementCount){
   const frag=document.createDocumentFragment();
   for(const card of cards)frag.append(card);
   grid.append(frag)
  }else{
   for(const card of existing.values()){
    thumbnails?.unobserve(card.querySelector('.photo img'));
    card.remove()
   }
   let cursor=grid.firstElementChild;
   for(const card of cards){
    if(card===cursor)cursor=cursor.nextElementSibling;
    else grid.insertBefore(card,cursor)
   }
  }
  mounted=limit;
  for(const img of fresh){
   if(thumbnails)thumbnails.observe(img);
   else load(img)
  }
  end?.unobserve(more);
  more.hidden=mounted>=groups.length;
  if(!more.hidden&&!dlg.open)end?.observe(more)
 }
 function next(){
  if(mounted>=groups.length||dlg.open)return;
  shown+=pageSize();
  mount(true)
 }
 function render(lists){
  groups=lists;
  mount(false)
 }
 // A product's cover is a view choice only. Keep the filters and other cards intact.
 function changeProduct(card,list,x){
  if(!card.isConnected||card.dataset.code===x.code)return;
  studio.remember(list,x);
  const old=card.querySelector('.photo img'),next=makeFrame(list,x);
  snapshots.set(next,{list,state:signature(x)});
  thumbnails?.unobserve(old);
  card.replaceWith(next);
  load(next.querySelector('.photo img'));
  return next
 }
 return {render,next,changeProduct}
})();

function makeFrame(list,x){
  const el=$('card').content.firstElementChild.cloneNode(true),getPart=s=>el.querySelector(s),img=getPart('img');
  img.dataset.preview=x.src;img.alt=lucea?x.title+' · '+x.desc:x.title;
  const photo=getPart('.photo');photo.onclick=()=>zoom(x);photo.setAttribute('aria-label',img.alt+' · '+x.code+' · Büyüt');
  getPart('.name').textContent=x.title;getPart('.caption span').textContent=x.desc;getPart('.caption span:last-child').textContent=x.code;
  if(library){lib.card(el,x);album.decorate(el,x,list)}
  if(lucea){
   getPart('.name').textContent=x.model;
   if(coverPicker.eligible(x))getPart('.pick').after(bannerPicker.actions(x));
   if(teams){
    const series=document.createElement('div');series.className='series';
    series.textContent=[x.series+' seri',x.palette,x.ref].filter(Boolean).join(' · ');
    getPart('.name').append(series)
   }
   if(x.cover){
    const tag=document.createElement('span');tag.className='original';tag.textContent='Orijinal renk';photo.append(tag)
   }
  }
  const wow=wowButtons[x.code]=getPart('.wow');wowCaption(wow,x);wow.onclick=()=>toggleWow(x);
  if(x.sourceKind){
   const stamp=document.createElement('small');stamp.className='sourceTag';stamp.textContent=x.sourceKind;
   getPart('.name').prepend(stamp)
  }
  photos.control(getPart('.download'),x);
  pick(getPart('.pick'),x);
  if(x.proof){const ref=document.createElement('a');ref.href=x.proof;ref.className='proofLink';ref.rel='noopener';ref.target='_blank';ref.textContent='Ürün kıyası';getPart('.download').append(ref)}
  if(dropped&&(mine(x.code).choice==='g'||stats(x).initial==='g')){
   const back=document.createElement('button');back.textContent='Bekleyenlere geri al';back.className='restore';
   back.onclick=()=>{const r=mine(x.code);save(x.code,x.initialChoice?'p':'',r.note);draw()};
   getPart('.pick').after(back)
  }
  revisions.card(el,x);
  cardFooter(el,x);getPart('.write').onclick=()=>zoom(x,true);
  if(library){
   album.exhibit(el,x,list);
   if(list.product||lib.grouping!=='frames')photos.roomButton(el.querySelector('.webMeta')||el,x)
  }
  window.smGalleryCard?.(getPart('.frame'),x);
  return el
}
function draw(){

 if(auditPage)return cutouts.draw();
 if((!synced||revisionPage&&!revisions.ready)&&!deviceCodes.size)return;
 $('grid').removeAttribute('aria-busy');
 const q=fold($('q').value),f=$('family').value,model=$('model').value;
 if(library){
  updateImportLinks(studio.source()||f);studio.counters(lib.items);
  // A second open tab can move a frame. Never discard an unfinished edit.
  if(dlg.open&&current&&!studio.belongs(current)&&!revisions.editing()&&
     $('note').value.trim()===mine(current.code).note&&$('editor').hidden)dlg.close()
 }
 if(!tab&&!revisionPage&&!wowPage){
  const active=[...document.querySelectorAll('nav.lists a')].find(a=>new URL(a.href).searchParams.get('koleksiyon')===studio.source())||$('normalList');
  for(const a of document.querySelectorAll('nav.lists a')){
   if(a===active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')
  }
  $('pageTitle').textContent=studio.source()||f||'Styling seçimi';
  document.title='SO-MASS · '+$('pageTitle').textContent
 }
 const matches=x=>(!hasText||x.text)&&studio.visibleSource(x)&&(!f||studio.collectionNames(x).has(f));
 const available=synced&&(!revisionPage||revisions.ready)?data:data.filter(x=>x.deviceOnly);
 const base=available.filter(studio.inView);
 if(lucea)$('summary').textContent=base.length+' fotoğraf · Aynı fotoğrafın tüm galerilerde tek kaydı var.';
 const room=library&&!studio.products&&lib.grouping!=='frames'&&album.searchRoom(base,q);
 let all=base.filter(x=>matches(x)&&(!model||x.model===model)&&(!q||studio.editionFilter(x,q,room)));
 // Only add eligible angles to product cards, after the personal WOW filter has counted votes.
 const anglePool=studio.products&&wowPage&&mode==='all'?album.bySite(all.filter(x=>x.setShot&&!x.review&&!stats(x).blocked)):[];
 if(wowPage){
  all=all.map(x=>({x,...stats(x)})).filter(r=>r.wows&&!r.blocked&&!r.x.review)
   .sort((a,b)=>b.wows-a.wows||a.x.code.localeCompare(b.x.code)).map(r=>r.x);
 }
 if(library)all=album.bySite(all);
 if(approvedPage)all.sort((a,b)=>Number(mine(b.code).tasks.b)-Number(mine(a.code).tasks.b)||studio.byTime(a,b));
 else if(!wowPage)all.sort(studio.byTime);
 if(revisionPage)all=studio.revisionFilter(all);
 const lists={all,homes:all.filter(x=>revisions.get(x).realHome),pending:all.filter(x=>library?!stats(x).blocked&&!album.accepted(x):!mine(x.code).choice),keep:all.filter(x=>library?album.accepted(x):mine(x.code).choice==='k'),notes:all.filter(x=>revisions.notes(x).length)};
 if(coverPicker.active()){lists.covers=all.filter(coverPicker.selected);lists.banners=bannerPicker.list(all)}
 if(modes.includes('reviewWow'))lists.reviewWow=all.filter(x=>stats(x).wows);
 if(library&&lib.grouping&&!studio.products){
  for(const k of modes)if(k!=='covers'&&k!=='banners')lists[k]=album.filter(lists[k],lib.grouping);
  if(lists.banners)lists.banners=bannerPicker.list(lists.all);
  if(lists.covers)lists.covers=lists.all.filter(coverPicker.selected)
 }
 if(studio.task()==='k')studio.checkLists(lists);
 const items=studio.wowItems(lists);
 if($('lunaCompare'))$('lunaCompare').hidden=approvedPage||revisionPage||!items.some(x=>x.tags?.includes('Luna Pencere'))||!(/luna/i.test($('q').value)||items.length<=48);
 if(approvedPage)$('summary').textContent=items.length+' onaylı kare';
 else if(!wowPage&&!revisionPage)album.summary(items);
 if(revisionPage)$('summary').textContent=items.length+' fotoğraf · '+items.reduce((n,x)=>n+revisions.get(x).marks.length,0)+' işaretli bölge';
 const roomsWithVotes=new Set(items.map(x=>x.roomParent||x.code));
 const extras=anglePool.filter(x=>roomsWithVotes.has(x.roomParent)&&!items.includes(x));
 const cardsWithAngles=extras.length?items.concat(extras):items;
 photos.setRooms(cardsWithAngles);
 if(dlg.open&&current)photos.roomButton($('roomDownload'),current);
 const grouped=studio.products?studio.group(cardsWithAngles):lib.grouping!=='frames'?album.group(items):items.map(x=>[x]);
 $('grid').classList.toggle('productGrid',studio.products);
 const rooms=grouped.filter(a=>a.length>1).length;
 $('viewCount').textContent=items.length+(extras.length?' WOW · '+extras.length+' ek açı':' kare')+(studio.products?' · '+grouped.length+' kart':rooms?' · '+rooms+' çok açılı mekân':'');
 // A set photo can belong to several products. Keep the exact card that opened it.
 view=studio.products?items:grouped.flat();
 if(studio.products&&dlg.open&&activeProduct){
  view=grouped.find(list=>list.product===activeProduct)||[]
 }
 for(const k of modes){
  $(k).setAttribute('aria-pressed',String(k===mode));
  const modeName=({covers:'Kapaklar',banners:'Bannerlar',homes:'Gerçek ev',pending:'Bekleyen',keep:'Kalsın',all:'Tümü',notes:'Notlar',reviewWow:'✦ WOW'})[k];
  const count=library&&!revisionPage&&!approvedPage?album.count(lists[k]):lists[k].length;
  if($(k).parentElement===$('modes')&&coverPicker.active()){
   const number=document.createElement('span');number.className='modeCount';number.textContent=count;
   $(k).replaceChildren(modeName+' ',number)
  }else $(k).textContent=modeName+' '+count
 }
 $('homes').disabled=!revisions.ready;
 $('covers').hidden=!coverPicker.active();$('covers').disabled=!coverPicker.ready();
 $('banners').hidden=!coverPicker.active();$('banners').disabled=!bannerPicker.ready();
 $('undo').disabled=!historyStack.length;
 syncStatus();pager.render(grouped);
 if($('smGalleryFull'))$('smGalleryFull').hidden=!window.smGalleryCard||!view.length;
 if(library)$('empty').textContent='Bu filtrelere uygun kayıt bulunamadı.';
 if(approvedPage&&!base.length)$('empty').textContent='Henüz onay verdiğin bir kare yok. Styling seçiminde bir fotoğraf açıp “Onayla”ya dokun.';
 if(dropped&&!base.length)$('empty').textContent='Henüz elenen kare yok.';
 if(studio.task()&&!base.length)$('empty').textContent=studio.resultView()?'Henüz tamamlanmış çekim yok.':'Bekleyen talep yok.';
 if(studio.task()==='k'){
  if(!base.length)$('empty').textContent='Henüz kontrol için işaretlenen fotoğraf yok.';
  else if(all.length&&mode==='pending')$('empty').textContent='Bekleyen kontrol yok. Sonuçları “Kontrol edildi” bölümünde görebilirsin.';
  else if(all.length&&mode==='reviewed')$('empty').textContent='Henüz sonuçlanan kontrol yok.';
 }
 if(revisionPage&&!base.length)$('empty').textContent='Henüz revize edilecek fotoğraf yok. Fotoğrafı açıp “Revize edilecek” düğmesine dokun veya bir bölgeye not ekle.';
 if(revisionPage&&base.length&&!all.length)studio.revisionEmpty();
 if(wowPage||mode==='reviewWow')$('empty').textContent=studio.wowEmpty();
 if(mode==='banners'&&!view.length)$('empty').textContent=bannerPicker.ready()?'Bu görünümde banner yok. Fotoğrafı açıp “Banner” düğmesiyle ekleyebilirsin.':'Bannerlar yükleniyor…';
 else if(mode==='covers'&&!view.length)$('empty').textContent=coverPicker.ready()?'Bu görünümde seçilmiş kapak yok. Fotoğrafı açıp “Kapak yap” düğmesini kullanabilirsin.':'Kapaklar yükleniyor…';
 else if(lucea)$('empty').textContent='Bu filtrelere uygun kayıt bulunamadı.';
 $('empty').hidden=view.length>0
}
function showOthers(){
 viewer.refresh();
 const box=$('others');box.replaceChildren();
 const rows=others(current.code);
 if(current.initialChoice){
  const origin=document.createElement('p');
  origin.textContent=current.initialChoice==='k'?'Klasör karşılaştırmasında eşleşti. İlk seçim Kalsın.':'Kontrol edilen klasörde eşleşmedi. İlk seçim Gitsin.';
  box.append(origin)
 }
 for(const r of rows){
  const p=document.createElement('p'),s=document.createElement('b');
  s.textContent='Katılımcı '+r.person+' · '+label(r.choice)+(r.wow?' · ✦ WOW':'');p.append(s,document.createTextNode(r.note));
  box.append(p)
 }
}
let activeProduct='';
function zoom(x,focus=false,checked=false,productList){
 if(!checked&&current&&(!revisions.canLeave()||library&&!lib.allowLeave()))return;
 gridFeedback.hide();
 if(productList?.product&&studio.products){
  activeProduct=productList.product;
  view=productList
 }
 current=x;$('pos').textContent=(view.indexOf(x)+1)+' / '+view.length;
 if(library){lib.open(x);album.modal(x)}else if(lucea)coverPicker.modal(x);
 photos.open(x);photos.roomButton($('roomDownload'),x);$('big').alt=lucea?x.title+' · '+x.desc:x.title;$('label').textContent=x.title;
 $('details').textContent=[x.desc,x.info?.description,x.scene,x.palette,x.ref,x.code].filter(Boolean).join(' · ');$('note').value=mine(x.code).note;
 if(auditPage)cutouts.detail(x);
 else{pick($('pick'),x);noteStatus();showOthers();wowCaption($('wowZoom'),x)}
 $('proofFull').href=x.proof||'';$('proofFull').hidden=!x.proof;
 const checks=$('productCheck');checks.replaceChildren();
 checks.hidden=!(x.sourceKind||x.checks||x.catalog?.length);
 if(!checks.hidden){
  const heading=document.createElement('b');heading.textContent=x.sourceKind?'Kaynak görsel · '+x.sourceKind:x.checks?'Ürün kontrolü':'Katalog';checks.append(heading);
  for(const line of x.checks||[]){const p=document.createElement('p');p.textContent=line;checks.append(p)}
  for(const url of (x.catalog||[]).slice(0,6)){
   if(!url.startsWith('https://so-mass.com/products/'))continue;
   const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener noreferrer';
   a.textContent=url.split('/products/')[1].split('?')[0].split('-').join(' ');
   checks.append(a)
  }
 }
 if(!dlg.open)dlg.showModal();
 revisions.open(x,focus==='mark');
 viewer.show(x,focus);
 dlg.scrollTop=0;
 if(focus===true){$('note').focus();$('note').scrollIntoView({block:'center'})}
}
function saveNote(){
 const {code}=current;if(!save(code,mine(code).choice,$('note').value.trim())&&mine(code).note!==$('note').value.trim())return;
 $('note').value=mine(code).note;noteStatus();draw();showOthers();
 if(view.includes(current))$('pos').textContent=(view.indexOf(current)+1)+' / '+view.length;
 else if(!revisions.editing()&&(!library||lib.allowLeave()))dlg.close()
}
function step(n){
 if(!view.length||(view.length===1&&view[0]===current))return;
 const idx=view.indexOf(current);
 if($('note').value.trim()!==mine(current.code).note&&!window.confirm('Kaydetmediğin notu silip diğer görsele geçmek istiyor musun?'))return;
 if(view.length)zoom(view[(idx+n+view.length)%view.length])
}
$('note').oninput=()=>{$('hint').textContent=current?.deviceOnly?'Notun yalnızca bu tarayıcıda saklanır.':'Kaydettiğinde veya karar verdiğinde notun herkese görünür.'};
$('saveNote').onclick=saveNote;
$('wowZoom').onclick=()=>toggleWow(current);
$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);
function closeCheck(){if(!revisions.canLeave()||library&&!lib.allowLeave())return false;return !current||$('note').value.trim()===mine(current.code).note||window.confirm('Kaydetmediğin notu silip kapatmak istiyor musun?')}
$('close').onclick=()=>{if(closeCheck())dlg.close()};
dlg.oncancel=e=>{
 if(dlg.classList.contains('showInfo')){e.preventDefault();viewer.dismiss();return}
 if(viewer.enabled()&&$('regions').classList.contains('drawing')){e.preventDefault();$('stopDrawing').click();return}
 if(!closeCheck())e.preventDefault()
};
dlg.onclose=()=>{
 viewer.reset();
 revisions.close();
 photos.close();
 if(library)lib.close();
 const key=activeProduct;
 activeProduct='';
 current=null;draw();
 if(key){
  const card=[...$('grid').children].find(el=>el.dataset.groupKey===key);
  if(card&&!card.contains(document.activeElement))card.querySelector('.photo')?.focus({preventScroll:true})
 }
};
dlg.onkeydown=e=>{
 if(dlg.classList.contains('showInfo')||e.target.matches('textarea,input')||revisions.editing()||e.altKey||e.metaKey||e.ctrlKey)return;
 if(e.key==='ArrowLeft')step(-1);if(e.key==='ArrowRight')step(1);
 if(auditPage)return;
 if(!e.repeat&&['g','k'].includes(e.key))choose(current,e.key)
 if(!e.repeat&&e.key.toLowerCase()==='w')toggleWow(current)
};
// Keep the same pick and WOW controls (and their record IDs) in both layouts.
const viewer=(()=>{
 const phone=matchMedia('(max-width: 760px), (max-height: 540px) and (pointer: coarse)');
 const info=$('photoInfo'), bar=$('mobileActions'), open=$('openInfo'), canvas=$('canvasBox');
 const flag=$('revisionBox').querySelector('.revFlag'), mark=$('revisionBox').querySelector('.markArea');
 const quick=$('quickRev'), feedback=$('quickStatus');
 let touch=null, lastPreview=[], timer;
 const enabled=()=>phone.matches&&dlg.open;
 function panel(show){
  show=!!(show&&enabled());
  dlg.classList.toggle('showInfo',show);
  open.setAttribute('aria-expanded',String(show));
  if(show)info.scrollTop=0;
  for(const el of [canvas,$('angles'),bar,dlg.querySelector('.nav')])el.inert=show;
 }
 function dismiss(){
  panel(false);
  open.focus({preventScroll:true})
 }
 function layout(){
  if(phone.matches){
   bar.prepend($('pick'),$('wowZoom'));
   if(dlg.open&&(!$('editor').hidden||info.contains(document.activeElement)))panel(true)
  }else{
   panel(false);
   $('close').before($('wowZoom'));
   $('angles').after($('pick'))
  }
 }
 function refresh(){
  if(!current)return;
  const count=revisions.notes(current).length, badge=$('noteTotal');
  badge.hidden=!count;badge.textContent=count||'';
  open.setAttribute('aria-label','Notlar ve ayrıntılar'+(count?' · '+count+' not':''));
  quick.disabled=flag.disabled;
  quick.setAttribute('aria-pressed',flag.getAttribute('aria-pressed')||'false');
  quick.setAttribute('aria-label',flag.textContent);
  quick.querySelector('span').textContent=revisionPage&&flag.getAttribute('aria-pressed')==='true'?'Bitir':'Revize';
 }
 function notice(message){
  if(!enabled())return;
  clearTimeout(timer);
  feedback.textContent=message;
  feedback.hidden=!message;
  if(message)timer=setTimeout(()=>{feedback.hidden=true},message.length>24?3200:1500)
 }
 function show(x,focus){
  $('frameCode').textContent=x.code+(x.deviceOnly?' · Bu cihaz':'');
  notice('');
  panel(focus===true);
  refresh();
  if(!enabled())return;
  const i=view.indexOf(x);
  lastPreview=[view[i+1],view[i-1]].filter(Boolean).map(y=>{
   const img=new Image();img.fetchPriority='low';img.src=y.src;return img
  })
 }
 function reset(){touch=null;panel(false);lastPreview=[];clearTimeout(timer);feedback.hidden=true}
 function blocked(){
  return !current||revisions.editing()||dlg.classList.contains('showInfo')||
   (window.visualViewport?.scale||1)>1.01||auditPage&&$('auditViewport').classList.contains('magnified')
 }
 canvas.addEventListener('touchstart',e=>{
  const t=e.touches[0];
  touch=e.touches.length===1&&!blocked()?{x:t.clientX,y:t.clientY,id:t.identifier,photo:current}:null
 },{passive:true});
 canvas.addEventListener('touchcancel',()=>{touch=null},{passive:true});
 canvas.addEventListener('touchend',e=>{
  const start=touch,t=e.changedTouches[0];touch=null;
  if(!start||start.photo!==current||e.touches.length||t.identifier!==start.id||blocked()||view.length<2)return;
  const dx=t.clientX-start.x,dy=t.clientY-start.y;
  if(Math.abs(dx)<Math.min(55,canvas.clientWidth*.115)||Math.abs(dx)<Math.abs(dy)*1.35)return;
  if(e.cancelable)e.preventDefault();
  const old=current;
  step(dx<0?1:-1);
  if(enabled()&&old!==current&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
   canvas.animate([{transform:'translateX('+(dx<0?16:-16)+'px)',opacity:.68},{transform:'none',opacity:1}],{duration:155,easing:'ease-out'})
 },{passive:false});
 open.onclick=()=>{panel(true);$('collapseInfo').focus({preventScroll:true})};
 $('sheetShade').onclick=$('collapseInfo').onclick=dismiss;
 $('stopDrawing').onclick=()=>mark.click();
 quick.onclick=()=>flag.click();
 phone.addEventListener('change',layout);
 layout();
 return {enabled,show,reset,panel,refresh,notice,dismiss}
})();
// Undo applies only to the latest local choice, even if another person votes.
const gridFeedback=(()=>{
 const box=$('gridUndo'), message=box.querySelector('span'), button=box.querySelector('button');
 const compact=matchMedia('(max-width:760px),(hover:none) and (pointer:coarse)');
 let timeout,previous;
 const hide=()=>{clearTimeout(timeout);box.hidden=true;previous=null};
 function show(x,choice){
  const moved=choice==='approve'||choice==='unapprove';
  if((!compact.matches&&!moved)||!historyStack.length)return;
  box.classList.toggle('approvalMove',moved);
  const prior=historyStack[historyStack.length-1];
  if(prior.code!==x.code)return;
  previous={prior,saved:mine(x.code)};
  box.hidden=false;
  message.textContent=x.code+' · '+(choice==='approve'?'Onaylandı':choice==='unapprove'?'Onay geri alındı':label(choice));
  timeout=setTimeout(hide,5200)
 }
 button.onclick=()=>{
  const entry=previous;
  hide();
  if(entry&&historyStack[historyStack.length-1]===entry.prior&&mine(entry.prior.code)===entry.saved)$('undo').click()
 };
 return {hide,show}
})();
$('undo').onclick=()=>{const prev=historyStack.pop();if(!prev)return;save(prev.code,prev.choice,prev.note,false,prev.wow,prev.tasks);draw()};
const reset=()=>{shown=lucea?data.length:pageSize();draw();window.scrollTo(0,0)};
for(const k of modes)$(k).onclick=()=>{mode=k;reset()};
$('family').onchange=()=>{
 const url=new URL(location.href);
 if(!studio.source()){
  if($('family').value){url.searchParams.set('koleksiyon',$('family').value);params.set('koleksiyon',$('family').value)}
  else{url.searchParams.delete('koleksiyon');params.delete('koleksiyon')}
 }else if($('family').value)url.searchParams.set('aile',$('family').value);else url.searchParams.delete('aile');
 history.replaceState(null,'',url);reset()
};$('model').onchange=reset;$('q').oninput=()=>{
 if(params.has('ara')){
  const url=new URL(location.href);
  url.searchParams.delete('ara');
  params.delete('ara');
  history.replaceState(null,'',url)
 }
 reset()
};
$('more').onclick=pager.next;
function retry(){bannerPicker.sync();if(auditPage){coverPicker.sync();return revisions.sync()}if(params.get('sekme')==='eksik')return;refresh();send();revisions.sync();if(library)album.sync();coverPicker.sync()}
$('retry').onclick=()=>{if(!data.length)location.reload();else retry()};
window.addEventListener('online',retry);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)retry()});
window.addEventListener('storage',e=>{
 if(!e.key?.startsWith(key))return;
 const subkey=e.key.slice(key.length);
 if(subkey.startsWith('bolge:')){revisions.reload(subkey.slice(6));return}
 const code=subkey.replace(/^tarayici:/,'');
 if(recordKey(code)!==subkey)return;
 if(!/^[LPG]\d+$/.test(code)||!data.some(x=>x.code===code))return;
 const wasApproved=!!mine(code).tasks?.b;
 loadRecord(code);draw();
 if(dlg.open&&current&&wasApproved!==!!mine(code).tasks?.b)album.modal(current);
 if(dlg.open&&current?.code===code){
  wowCaption($('wowZoom'),current);pick($('pick'),current);
 }
});
// Newly checked photographs are available as soon as their assets are uploaded.
// The local catalogue is always authoritative once a photograph ships with Pages.
// Retired photo IDs also apply to legacy manifests and incoming stream replays.
const retiredPhotos=new Set();
for(const range of '40-41 45 49 51-54 56 58-61 66-67 75-76 78-79 82-83 92-93 97 111 113 116 124-138 140 143 145-148 151 156-159 161-164 168-174 176-177 179-180 182-183 186 188 190 192-194 197-199 204 206-211 214-215 218 220 223-229 231 233 235-237 239-247 250 252-253 255 257-262 265-268 283 285 301 303 305-314 316 318-319 322-326 328-329 331-345 347-350 352-381 383-589 591-757 759-773 776-784 787-788 791-794 796 798 801-805 807-809 812-813 815 818-820 822-833 836 839 841-843 845 847-848 851-860 862-866 899 901-903 907-926 935-941 943 945 948-951 953-954 957-961 964-966 968 973-974 976-977 979-985 992-997 999-1000 1002-1008 1011-1012 1015-1017 1020-1023 1025-1027 1029 1031-1034 1037-1041 1043-1053 1056-1058 1060-1064 1067-1068 1071-1086 1088-1108 1110-1308 1310-1528 1530-1567 1580 1593 1607 1610 1623 1658-1659 1665-1666 1672 1674 1678 1681 1685-1686 1688 1690 1694 1698-1701 1706-1708 1711-1712 1716 1719 1727 1735-1736 1790 1801 1868 1921 1924-1926 1989 2001 2020 2029 2045 2061-2062 2064 2069-2070 2092-2093 2096-2097 2207 2269 2271 2273-2276 2283-2286 2347 2349 2365 2370 2374 2430 2432 2436-2438 2440-2441 2444-2445 7840-7842 7895 7897-7898 7900 8038 8067'.split(' ')){
 const [start,end=start]=range.split('-').map(Number);
 for(let n=start;n<=end;n++)retiredPhotos.add('L'+String(n).padStart(4,'0'))
}
const inGallery=x=>!retiredPhotos.has(x.code);
const streamRoot='https://raw.githubusercontent.com/baharercili/somass/secim-orijinaller/secim/';
let streamPromise;
function sharedFlow(refresh=false){
 if(refresh||!streamPromise)streamPromise=fetch(streamRoot+'akis.json?t='+Math.floor(Date.now()/60000),{credentials:'omit',cache:'no-cache',signal:AbortSignal.timeout(refresh?15000:5000)})
  .then(res=>res.ok?res.json():[]).then(rows=>rows.filter(({photo:p,size:s})=>inGallery(p)&&
    /^L[0-9]{4}$/.test(p.code)&&Number(p.code.slice(1))>=270&&p.src==='kucuk/'+p.code+'.jpg'&&p.proof==='kiyas/'+p.code+'.jpg'&&s.url==='tam/'+p.code+'.jpg'&&Number.isSafeInteger(s.w)&&Number.isSafeInteger(s.h)&&Array.isArray(p.family)&&Array.isArray(p.tags)))
  .catch(()=>[]);
 return streamPromise
}
// Public images may be ready before the shared review service recognises their codes.
let galleryPromise,unavailable=false;
async function recentShots(){
 try{
  const res=await fetch('./yeni/mekanlar.json?v=0861b2f2cb7b',{cache:'no-cache',credentials:'omit',signal:AbortSignal.timeout(9000)});
  if(!res.ok)throw Error();
  const items=(await res.json()).filter(inGallery);
  await reviewStatus(items);
  const rows=items.map(({w,h,...p})=>{
   if(!/^L\d{4}$/.test(p.code)||!Number.isSafeInteger(w)||w<=0||!Number.isSafeInteger(h)||h<=0||
    !Array.isArray(p.family)||!Array.isArray(p.tags)||typeof p.title!=='string')throw Error();
   const file=p.code+'.jpg'+(/^[a-f0-9]{12}$/.test(p.imageVersion)?'?v='+p.imageVersion:'');
   if(p.legacyRoomParent && !p.roomParent && /^L[0-9]{4}$/.test(p.legacyRoomParent) && Number(p.legacyRoomParent.slice(1))<=1817){
    p.roomParent=p.legacyRoomParent;
    delete p.legacyRoomParent;
   }
   return {photo:{...p,recentSource:true,deviceOnly:!verifiedCodes.has(p.code),src:'kucuk/'+file,proof:'kiyas/'+file,
    family:[...new Set(p.retouch?p.family:['Yeni çekimler',...p.family])]},size:{w,h,url:'tam/'+file}}
  });
  unavailable=false;
  return rows
 }catch{unavailable=true;return []}
}
function flowItems(refresh=false){
 if(refresh||!galleryPromise)galleryPromise=Promise.all([recentShots(),sharedFlow(refresh)]).then(([recent,shared])=>{
  const known=new Set(shared.map(row=>row.photo.code));
  return recent.filter(({photo})=>{
   if(known.has(photo.code))return false;
   known.add(photo.code);return true
  }).concat(shared)
 });
 return galleryPromise
}
const assetRoot=p=>p.recentSource?'':streamRoot;
function indexPhoto(x){
 if(['L1733','L1743','L2103','L2104','L2105','L2106','L2107','L2466','L2467'].includes(x.code)&&!x.tags?.includes('Luna Pencere'))x.tags=[...(x.tags||[]),'Luna Pencere'];
 if(x.deviceOnly)deviceCodes.add(x.code);
 else collectLocal(x);
 x.search=fold([x.title,x.desc,x.code,...x.family,x.ref,x.series,x.palette,x.scene,x.summary,x.layout,x.vibe,x.tags?.join(' '),x.room,x.info?.name,x.info?.description,x.info?.styles?.join(' '),x.text&&lib?.texts[x.text]].join(' '));
 if(!records.has(x.code))loadRecord(x.code)
}
function watchFlow(){
 if(!library||inspiration||auditPage||!lib)return;
 let busy=false,checked=0;
 const editing=()=>document.hidden||document.querySelector('dialog[open]')||document.activeElement?.matches('input,textarea,select,[contenteditable="true"]');
 const update=async()=>{
  if(busy||editing()||Date.now()-checked<55000)return;
  busy=true;
  try{
   const rows=await flowItems(true);
   if(editing())return;
   checked=Date.now();
   const known=new Set(lib.items.map(x=>x.code)),added=[];
   let promoted=false;
   for(const {photo:p} of rows){
    if(!p.recentSource||p.deviceOnly||!deviceCodes.has(p.code))continue;
    const x=lib.items.find(x=>x.code===p.code);
    if(!x)continue;
    x.deviceOnly=false;deviceCodes.delete(x.code);records.delete(x.code);loadRecord(x.code);
    revisions.promote(x.code);collectLocal(x);promoted=true
   }
   if(promoted){
    cursor={updated:0,id:0};transferPanel();retry();draw()
   }
   for(const {photo:p,size:s} of rows){
    if(known.has(p.code))continue;
    known.add(p.code);
    const x={...p,fromStyle:true,kind:'photo',src:assetRoot(p)+p.src,proof:assetRoot(p)+p.proof,asset:{...s,url:assetRoot(p)+s.url}};
    indexPhoto(x);added.push(x)
   }
   if(!added.length){storageMessage();return}
   lib.items.unshift(...added);
   album.linkRooms(lib.items);
   if(added.some(x=>x.room))$('groupFilter').hidden=false;
   data.unshift(...added);
   studio.options();
   const code=params.get('kod')?.toUpperCase();
   if(code&&!$('q').value&&added.some(x=>x.code===code))$('q').value=code;
   const anchor=scrollY>250?[...$('grid').querySelectorAll('.photo')].find(el=>el.getBoundingClientRect().bottom>0):null;
   const y=anchor?.getBoundingClientRect().top;
   draw();
   if(anchor){
    const next=[...$('grid').querySelectorAll('.photo')].find(el=>el.getAttribute('aria-label')===anchor.getAttribute('aria-label'));
    if(next)window.scrollBy(0,next.getBoundingClientRect().top-y)
   }
  }finally{busy=false}
 };
 setInterval(update,20000);
 document.addEventListener('visibilitychange',update);
 dlg.addEventListener('close',update)
}
async function readGallery(file){
 const res=await fetch('./'+file+'.json?v=0b7c69f2c43c',{cache:'no-cache'});
 if(!res.ok)throw Error();
 const rows=await res.json();
 const base=file==='fotograflar'?rows.filter(inGallery):rows;
 if(file==='fotograflar'||file==='boyutlar'){
  const recent=await flowItems();
  if(file==='fotograflar'){
   const known=new Set(base.map(x=>x.code));
   return recent.filter(({photo:p})=>!known.has(p.code)).map(({photo:p})=>({...p,src:assetRoot(p)+p.src,proof:assetRoot(p)+p.proof})).concat(base)
  }
  for(const {photo:p,size:s} of recent)if(!base[p.code])base[p.code]={...s,url:assetRoot(p)+s.url}
 }
 return base
}
async function start(){

 const hex=bytes=>Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('');
 token=get('visitor');
 if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token)){token=hex(crypto.getRandomValues(new Uint8Array(32)));persist('visitor',token)}
 person=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)))).slice(0,7).toUpperCase();
 if(auditPage){
  data=await cutouts.load();restoreFamily();
  revisions.init();synced=true;draw();retry();
  setInterval(()=>{if(!document.hidden)retry()},20000);
  return
 }
 const files=readGallery('boyutlar').catch(()=>({}));
 $(!tab&&params.get('koleksiyon')==='Tekil ürünler'?'soloList':dropped?'droppedList':wowPage?'wowList':revisionPage?'revisionList':'normalList').setAttribute('aria-current','page');
 if(lucea){
  $('pageTitle').textContent='Lucea';
  document.title='Lucea · '+({renk:'Renkler',katalog:'Renk ve model kataloğu',takimlar:'Sehpa takımları'})[gallery];
  mode='all'
 }
 const file=lucea?(gallery==='renk'?'lucea':'lucea-'+gallery):'fotograflar';
 if(library){
  lib=await openLibrary();
  data=lib.items.slice();mode='all'
 }else data=await readGallery(file);
 if(wowPage||revisionPage){

  $('app').classList.add(revisionPage?'revisionPage':'wowPage');
  $('pageTitle').textContent=revisionPage?'Revize':'WOW seçkisi';
  document.title='SO-MASS · '+$('pageTitle').textContent;
  if(revisionPage)$('wowIntro').textContent='Rötuşlar ve revize talepleri burada. Fotoğrafı açınca bölge notlarını görebilirsin.';
  mode='all'
 }
 const sizes=await files;
 for(const x of data)x.asset=sizes[x.code];
 for(const x of data)indexPhoto(x);
 transferPanel();
 if(lucea){
  shown=data.length;
  $('app').classList.add('lucea');
  $('luceaGalleries').hidden=false;
  $(gallery).setAttribute('aria-current','page');
  $('family').setAttribute('aria-label',teams?'Seri veya palet':'Lucea rengi');
  $('family').replaceChildren(new Option(teams?'Seri ve palet':'Tüm renkler',''));
  if(teams){
   for(const f of new Set(data.map(x=>x.series)))$('family').add(new Option(f+' seri',f));
   for(const f of new Set(data.map(x=>x.palette).filter(Boolean)))$('family').add(new Option(f+' paleti',f));
  }else for(const f of new Set(data.map(x=>x.desc)))$('family').add(new Option(f,f));
  for(const m of new Set(data.map(x=>x.model)))$('model').add(new Option(m,m));
  $('model').hidden=false;
 }else for(const f of [...new Set(data.flatMap(x=>x.family))].sort((a,b)=>a.localeCompare(b,'tr')))$('family').add(new Option(f,f));
 if(library&&!inspiration)restoreFamily();
 if(coverPicker.active()&&params.get('secim')==='kapak')mode='covers';
 if(coverPicker.active()&&params.get('secim')==='banner')mode='banners';
 const query=(params.get('ara')||params.get('q'))?.trim();
 if(query&&library&&!inspiration&&!wowPage)$('q').value=query;
 const code=(params.get('kod')||'').toUpperCase();
 if(/^[LPG][0-9]{4}$/.test(code)&&data.some(x=>x.code===code)){$('q').value=code;mode='all'}
 $('summary').textContent='Ortak seçimler yükleniyor…';

 if(wowPage){
  $('pending').hidden=true;
  $('wowIntro').textContent='Ortak beğeniler iki sekmede de görünür.';
 }
 // A completed result belongs to one photo, even if several share a room.
 if((tab==='kontrol'||revisionPage||approvedPage)&&!params.has('grup'))params.set('grup','kareler');
 if(library){lib.init();studio.init()}
 if(dropped){$('pending').hidden=true;$('keep').hidden=true}
 for(const id of ['tools','modes','undo'])$(id).hidden=false;
 $('grid').setAttribute('aria-busy','true');
 revisions.init();
 retry();watchFlow();setInterval(()=>{if(!document.hidden)retry()},20000)
}
start().catch(()=>{$('status').textContent='Liste yüklenemedi';$('alert').hidden=false;$('failure').textContent='Fotoğraflar açılamadı.'});
