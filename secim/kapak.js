'use strict';
// Shared product cover choices. Never publish a selection to the shop here.
const coverPicker=(()=>{
 const rows=new Map(), options=new Map(), chosen=new Map();
 const byCode=new Map(), defaults=new Map();
 const failures=new Map(), frames=new WeakMap();
 const conflict='Başka bir seçim kaydedildi. Güncel kapağı kontrol edip tekrar dene.';
 let products=[],loading=false,saving=false,error='';
 const active=()=>!inspiration&&params.get('sekme')!=='eksik';
 const key=x=>x.copy||x.code;
 const multiple=x=>/^\d+ (üründe|seçenekte)/.test(x.desc||'');
 const picked=x=>chosen.get(key(x));
 const selected=x=>!!picked(x);
 const eligible=x=>active()&&x.kind!=='ref'&&(auditPage?/^D[0-9A-F]{8}$/:/^[LG]\d{4}$/).test(x.code);
 const label=id=>{const t=options.get(id);return t?t.name+' · '+t.label:''};
 function index(catalog){
  // Mirror the styling gallery's finish names. Variant IDs stay as listed by the shop.
  products=catalog.map(p=>({...p,options:Object.fromEntries(
   Object.entries(p.options).map(([id,name])=>[id,name.replaceAll('Ceviz','Koyu meşe')])
  )}));
  for(const p of products){
   for(const [id,name] of Object.entries(p.options))options.set(id,{...p,label:name})
  }
  for(const x of data){
   byCode.set(x.code,x);
   if(auditPage){
    const ids=new Set(x.sources.map(s=>new URL(s.href,'https://so-mass.com').searchParams.get('variant')).filter(id=>options.has(id)));
    if(ids.size===1)defaults.set(key(x),[...ids][0])
   }else if(options.has(x.cover)&&!multiple(x))defaults.set(key(x),x.cover)
  }
 }
 function apply(list){
  let changed=false;
  for(const row of list){
   if(!row.variant||typeof row.code!=='string'||!Number.isSafeInteger(row.version))throw Error();
   if((rows.get(row.variant)?.version||0)>=row.version)continue;
   rows.set(row.variant,row);changed=true
  }
  if(changed){
   chosen.clear();
   for(const row of rows.values()){
    if(!row.code)continue;
    const x=byCode.get(row.code);
    chosen.set(x?key(x):row.code,row)
   }
  }
  return changed
 }
 function warning(msg){
  msg.replaceChildren();
  for(const [variant,{change,photo}] of failures){
   const retry=document.createElement('button'),cancel=document.createElement('button');
   retry.type=cancel.type='button';
   retry.textContent='Yeniden dene';cancel.textContent='Vazgeç';
   retry.disabled=cancel.disabled=saving;
   retry.onclick=()=>save(change);
   cancel.onclick=()=>{failures.delete(variant);repaint()};
   msg.append(photo+(change.code?' kapak olarak kaydedilemedi. ':' kapağı kaldırılamadı. '),retry,' ',cancel,document.createElement('br'))
  }
  if(error){
   const retry=document.createElement('button');retry.type='button';retry.textContent='Listeyi yenile';
   retry.onclick=sync;msg.append(error+' ',retry)
  }
 }
 function repaint(){
  // A reply may have been lost after a successful write. Never replay over a newer choice.
  for(const [variant,{change}] of failures){
   const row=rows.get(variant);
   if(!row||row.version<=change.version)continue;
   failures.delete(variant);
   if(row.code!==change.code)error=conflict
  }
  warning($('coverModalError'));
  warning($('coverWarning'));
  if(!synced)return;
  draw();
  // The gallery reuses existing cards across syncs, including their buttons.
  for(const b of document.querySelectorAll('#grid .makeCover')){
   const x=frames.get(b);
   if(x)button(x,b)
  }
  if(dlg.open&&current){
   if(auditPage)cutouts.refreshCover(current);
   else if(library)album.modal(current);
   else modal(current);
   $('pos').textContent=view.includes(current)?(view.indexOf(current)+1)+' / '+view.length:'—'
  }
 }
 async function sync(){
  if(!active()||loading||document.hidden||!data.length)return;
  loading=true;
  let changed=!products.length||!!error;
  try{
   const res=await fetch(api+'kapak-secimi'+(!products.length?'?katalog=1':''),{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(14000)});
   if(!res.ok)throw Error();
   const out=await res.json();
   if(!products.length)index(out.products);
   changed=apply(out.rows)||changed;
   error=''
  }catch{error='Kapak seçimleri güncellenemedi.';changed=true}
  finally{loading=false;if(changed)repaint()}
 }
 // Ask only when replacing a shared cover already selected for this option.
 function replace(x,old){
  const pop=$('coverDialog');
  $('coverTitle').textContent='Kapak değiştirilsin mi?';
  $('coverPhoto').src=x.src;$('coverPhoto').alt=x.title;
  $('coverName').textContent=label(old.variant)||x.title;
  $('coverError').textContent='';
  $('coverReplace').textContent=x.code+' fotoğrafı '+old.code+' yerine kapak olacak.';
  $('coverSave').onclick=()=>save({variant:old.variant,version:old.version,code:x.code});
  $('coverCancel').onclick=()=>pop.close();
  pop.oncancel=e=>{if(saving)e.preventDefault()};
  pop.showModal()
 }
 async function save(change){
  if(saving||!change.variant)return;
  saving=true;
  const photo=change.code||rows.get(change.variant)?.code;
  failures.delete(change.variant);
  warning($('coverModalError'));warning($('coverWarning'));
  const pop=$('coverDialog'),inDialog=pop.open;
  const controls=Array.from(pop.querySelectorAll('button,select')).filter(el=>!el.disabled);
  for(const el of controls)el.disabled=true;
  const fail='Kapak seçimi kaydedilemedi. Tekrar dene.';
  $('coverError').textContent='';
  let issue='';
  try{
   const res=await fetch(api+'kapak-secimi',{method:'POST',credentials:'omit',
    headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify(change),
    keepalive:true,signal:AbortSignal.timeout(15000)});
   if(res.status===409){
    await sync();
    const latest=rows.get(change.variant);
    if(!latest||latest.version<=change.version||latest.code!==change.code)issue=conflict
   }else{
    if(!res.ok)throw Error();
    const row=await res.json();
    if(row.code!==change.code||row.variant!==change.variant||row.version!==change.version+1)throw Error();
    apply([row]);
    error=''
   }
  }catch{issue=fail}
  finally{
   saving=false;
   for(const el of controls)el.disabled=false;
   if(issue===fail&&inDialog)$('coverError').textContent=issue;
   else{
    if(inDialog)pop.close();
    if(issue===fail)failures.set(change.variant,{change,photo});
    else if(issue)error=issue
   }
   repaint()
  }
 }
 function button(x,b=document.createElement('button')){
  frames.set(b,x);
  const row=picked(x);
  const variant=row?.variant||(!multiple(x)&&defaults.get(key(x)))||'photo:'+x.code;
  const name=label(variant);
  b.className='makeCover';b.type='button';
  b.textContent=row?'✓ Kapak':'Kapak yap';
  b.title=(row?'Kapak seçimini kaldır':'Ürün kapağı olarak seç')+(name?' · '+name:'')+'. Mağazayı değiştirmez.';
  b.setAttribute('aria-pressed',String(!!row));
  b.setAttribute('aria-label',x.code+' · '+b.textContent+' · '+b.title);
  b.disabled=!products.length||saving;
  b.onclick=()=>{
   if(saving)return;
   const old=rows.get(variant);
   if(!row&&old?.code)return replace(x,old);
   b.disabled=true;
   b.textContent='Kaydediliyor…';
   save({variant,code:row?'':x.code,version:old?.version||0})
  };
  return b
 }
 function modal(x){
  $('modalStatus').replaceChildren();
  if(eligible(x))$('modalStatus').append(bannerPicker.actions(x))
 }
 return {sync,button,selected,eligible,active,modal,ready:()=>products.length>0}
})();
