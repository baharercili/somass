'use strict';
const bannerPicker=(()=>{
 const rows=new Map();
 let ready=false, loading=false, saving=false, session, error='';
 const key=x=>x.copy||x.code;
 const selected=x=>!!rows.get(key(x))?.draft;
 const rank=x=>Number(rows.get(key(x))?.draft?.position)||Infinity;
 const list=items=>items.filter(selected).sort((a,b)=>rank(a)-rank(b));
 const field=k=>$('bannerForm').elements.namedItem(k);
 const dispose=()=>{
  $('bannerDialog').close();
  session=null
 };
 function apply(row){
  if(!row.code||!Number.isSafeInteger(row.version))throw Error();
  if((rows.get(row.code)?.version||0)>=row.version)return false;
  rows.set(row.code,row);return true
 }
 function render(){
  const alert=$('bannerWarning');
  alert.replaceChildren();
  if(error){
   const retry=document.createElement('button');
   retry.textContent='Yeniden dene';retry.onclick=sync;
   alert.append(error+' ',retry)
  }
  if(!synced)return;
  draw();
  if(dlg.open&&current){
   const old=dlg.querySelector('.makeBanner');
   if(old)old.replaceWith(button(current));
   $('pos').textContent=view.includes(current)?(view.indexOf(current)+1)+' / '+view.length:'—'
  }
 }
 async function sync(){
  if(!coverPicker.active()||loading||document.hidden||!data.length)return;
  loading=true;
  let changed=!ready||!!error;
  try{
   const r=await fetch(api+'banner'+(auditPage?'?gallery=dekupe':''),{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(14000)});
   if(!r.ok)throw Error();
   for(const row of (await r.json()).rows)changed=apply(row)||changed;
   ready=true;error=''
  }catch{changed=!error;error='Banner seçimleri alınamadı.'}
  finally{loading=false;if(changed)render()}
 }
 const names=['eyebrow','title','body','button','href','alt','color','position'];
 const values=()=>Object.fromEntries(names.map(k=>[k,field(k).value.trim()]));
 function preview(){
  const d=values();
  $('sampleEyebrow').textContent=d.eyebrow;
  $('sampleTitle').textContent=d.title||(!d.eyebrow&&!d.body&&!d.button?session.title:'');
  $('sampleBody').textContent=d.body;
  $('bannerImage').alt=d.alt;
  const sample=$('sampleButton');
  sample.textContent=d.button;sample.style.backgroundColor=d.color;
  const [r,g,b]=d.color.slice(1).match(/../g).map(c=>parseInt(c,16)/255).map(n=>n<.04045?n/12.92:((n+.055)/1.055)**2.4);
  sample.style.color=.2126*r+.7152*g+.0722*b>.179?'#111':'#fff'
 }
 function open(x){
  const code=key(x),row=rows.get(code),pop=$('bannerDialog'),form=$('bannerForm');
  if(!ready||saving||pop.open)return;
  const d=row?.draft;
  for(const k of names)field(k).value=d?.[k]||(k==='color'?'#285544':'');
  field('href').setCustomValidity('');
  session={title:x.title,code,version:row?.version||0,start:JSON.stringify(values())};
  $('bannerName').textContent=x.title+' · '+x.code;
  $('bannerImage').src=x.src;
  $('bannerRemove').hidden=!d;
  $('bannerSave').textContent=d?'Güncelle':'Kaydet';
  $('bannerError').textContent='';
  const cancel=()=>{
   if(!saving&&(session.start===JSON.stringify(values())||confirm('Kaydetmediğin değişikliklerden vazgeçmek istiyor musun?')))dispose()
  };
  $('bannerCancel').onclick=$('bannerClose').onclick=cancel;
  pop.oncancel=e=>{e.preventDefault();cancel()};
  form.oninput=()=>{field('href').setCustomValidity('');preview()};
  form.onsubmit=e=>{
   e.preventDefault();
   const draft=values();
   if(draft.href&&!validLink(draft.href)){
    field('href').setCustomValidity('Bağlantıyı / ile başlat veya tam bir web adresi gir.');
    field('href').reportValidity();return
   }
   save(draft)
  };
  $('bannerRemove').onclick=()=>{
   if(confirm('Bu fotoğrafın banner seçimi ve metinleri ortak listeden kaldırılsın mı?'))save(null)
  };
  preview();pop.showModal();pop.scrollTop=0
 }
 function validLink(href){
  if(!/^(?:https?:\/\/[^/]|\/(?!\/))/i.test(href)||/[\s\\]/.test(href))return false;
  try{const u=new URL(href,'https://so-mass.com');return !u.username&&!u.password&&['https:','http:'].includes(u.protocol)}catch{return false}
 }
 async function save(draft){
  if(saving||!session)return;
  const {code,version}=session;
  const form=$('bannerForm'),fields=Array.from(form.elements);
  saving=true;
  for(const e of fields)e.disabled=true;
  $('bannerError').textContent='';
  try{
   const r=await fetch(api+'banner',{method:'POST',credentials:'omit',headers:{'Content-Type':'text/plain;charset=UTF-8'},
    body:JSON.stringify({code,draft,version}),signal:AbortSignal.timeout(15000)});
   if(r.status===409){
    $('bannerError').textContent='Bu banner başka bir yerde güncellendi. Metinlerini kopyalayıp formu yeniden aç.';
    await sync();return
   }
   if(!r.ok)throw Error();
   const row=await r.json();
   if(row.code!==code||row.version!==version+1)throw Error();
   apply(row);dispose();error='';render()
  }catch{$('bannerError').textContent='Kaydedilemedi. Bilgileri kaybetmeden tekrar deneyebilirsin.'}
  finally{for(const e of fields)e.disabled=false;saving=false}
 }
 function button(x){
  const b=document.createElement('button'),d=rows.get(key(x))?.draft;
  b.type='button';b.className='makeBanner';
  b.textContent=d?'✓ Banner':'Banner';
  b.disabled=!ready;
  b.setAttribute('aria-pressed',String(!!d));
  b.title=d?['Banner bilgilerini düzenle',d.title,d.position&&'Sıra '+d.position].filter(Boolean).join(' · '):'Banner olarak seç ve bilgileri gir';
  b.setAttribute('aria-label',x.code+' · '+b.textContent+' · '+b.title);
  b.onclick=()=>open(x);
  return b
 }
 function actions(x){
  const el=document.createElement('div');el.className='editorialActions';
  el.append(coverPicker.button(x),button(x));return el
 }
 return {ready:()=>ready,selected,list,button,sync,actions}
})();
