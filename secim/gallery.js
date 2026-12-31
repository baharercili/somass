'use strict';
const album=(()=>{
 const selected=new Map(),places=new Map(),busy=new Set();
 let fetching=false,ready=false,syncError='',saveError='';
 const keyOf=x=>x.copy||x.code;
 const groupId=x=>x.room||keyOf(x);
 const blank={state:'',requested:false,version:0};
 const place=x=>places.get(keyOf(x))||blank;
 const node=(tag,cls,text)=>{
  const el=document.createElement(tag);el.className=cls;
  if(text)el.textContent=text;
  return el
 };
 const shoots=new Map();
 function overviewLink(shoot){
  const a=node('a','proofLink',shoot.name+' · Genel görünüm');
  a.href=shoot.overview;
  a.target='_blank';
  a.rel='noopener';
  return a
 }
 // A verified new angle may arrive in the feed before the next static publication.
 function linkRooms(items){
  const pool=new Map(items.map(x=>[x.code,x]));
  for(const x of items){
   const main=pool.get(x.roomParent);
   if(!main||x===main||x.room)continue;
   main.room=main.room||'Mekân '+main.code;
   main.roomIndex??=0;
   x.room=main.room;
   x.roomIndex=Number(x.code.slice(1))+100;
  }
 }
 function combine(styling,images,groups){
  const pool=new Map();
  for(const x of styling)pool.set(x.code,{...x,fromStyle:true,kind:'photo'});
  for(const x of images){
   if(x.kind==='cutout')continue;
   if(!revisionPage&&x.kind!==(inspiration?'ref':'photo'))continue;
   const first=pool.get(x.code),info=groups.details[x.code];
   pool.set(x.code,{...x,...first,fromPrompt:true,info,
    family:[...new Set([...x.family,...(first?.family||[])])]})
  }
  for(const [room,codes] of Object.entries(groups.rooms)){
   for(const code of codes)if(pool.has(code)){const x=pool.get(code);x.room=room;x.roomIndex=codes.indexOf(code)}
  }
  for(const codes of groups.copies){
   for(const code of codes)if(pool.has(code))pool.get(code).copy=codes[0]
  }
  shoots.clear();
  for(const shoot of groups.shoots||[]){
   shoots.set(shoot.name,shoot);
   for(const code of shoot.codes){
    const x=pool.get(code);
    if(!x)continue;
    x.shoot=shoot;
    x.family=[...new Set([...x.family,shoot.name])]
   }
  }
  linkRooms([...pool.values()]);
  return [...pool.values()]
 }
 const accepted=x=>stats(x).keep;
 function visible(x){
  if(revisionPage)return revisions.get(x).requested;
  if(dropped)return stats(x).blocked;
  if(stats(x).blocked)return false;
  return inspiration||x.fromStyle||!x.fromPrompt||accepted(x)
 }
 function group(items){
  const map=new Map();
  for(const x of items){
   const id=groupId(x);
   if(!map.has(id))map.set(id,[]);
   map.get(id).push(x)
  }
  return [...map.values()].map(row=>row.sort((a,b)=>(a.roomIndex??0)-(b.roomIndex??0)))
 }
 const count=items=>new Set(items.map(keyOf)).size;
 let lastCode;
 function searchRoom(items,q){
  const target=/^[lg][0-9]{4}$/.test(q)?items.find(x=>x.code===q.toUpperCase()):null;
  if(target?.room&&lastCode!==target.code)selected.set(target.room,target.code);
  lastCode=target?.code;
  return target?.room
 }
 function bySite(items){
  const rule=$('siteFilter').value;
  if(!rule)return items;
  return items.filter(x=>{
   const p=place(x);
   return rule==='add'?p.requested:rule==='none'?!p.state:p.state===rule
  })
 }
 function filter(items,kind){
  if(!kind||kind==='frames')return items;
  const property=kind==='room'?'room':'copy';
  const multiple=new Set(group(items).filter(a=>a.length>1).map(a=>a[0][property]));
  return items.filter(x=>x[property]&&multiple.has(x[property]))
 }
 function summary(items){
  const n=count(items),rooms=group(items).filter(a=>a.length>1&&a[0].room).length;
  const parts=[n+(inspiration?' ilham görseli':' fotoğraf')];
  if(rooms)parts.push(rooms+' mekân grubu');
  if(items.length>n)parts.push((items.length-n)+' kopya birleştirildi');
  $('summary').textContent=parts.join(' · ');
  const shoot=shoots.get($('family').value);
  if(shoot)$('summary').append('  ·  ',overviewLink(shoot));
 }
 function face(list){
  return list.find(x=>x.code===selected.get(groupId(x)))||list.find(coverPicker.selected)||list[0]
 }
 function strip(x,list,modal){
  const div=node('div','room');
  if(list.length<2)return div;
  const title=x.room?x.room+'  ·  '+(list.indexOf(x)+1)+' / '+list.length:'Aynı fotoğraf · '+list.length+' kayıt';
  const bar=node('div','thumbs');
  bar.setAttribute('role','group');bar.setAttribute('aria-label',title);
  for(const y of list){
   const btn=node('button','thumb'),img=node('img','');
   img.src=y.src;img.alt='';img.loading='lazy';
   btn.title=y.code+' · '+y.title;
   btn.setAttribute('aria-label',btn.title);
   btn.setAttribute('aria-pressed',String(y===x));
   btn.append(img);
   btn.onclick=()=>{
    if(y===x)return;
    if(modal){
     if($('note').value.trim()!==mine(x.code).note&&!window.confirm('Kaydetmediğin notu bırakıp diğer kareye geçmek istiyor musun?'))return;
     zoom(y)
    }else{
     selected.set(groupId(y),y.code);draw();
     const active=$('grid').querySelector('[data-code="'+y.code+'"] .thumb[aria-pressed=true]');
     if(active){active.focus({preventScroll:true});active.parentNode.scrollLeft=active.offsetLeft-active.parentNode.clientWidth/2+active.offsetWidth/2}
    }
   };
   bar.append(btn)
  }
  div.append(node('span','roomTitle',title),bar);
  return div
 }
 function siteActions(x){
  if(x.deviceOnly)return node('p','localReview','Bu karedeki karar ve notlar yalnızca bu tarayıcıda saklanır.');
  const p=place(x),code=keyOf(x),el=node('div','placement');
  el.setAttribute('role','group');el.setAttribute('aria-label',x.code+' · Site durumu');
  for(const [key,label] of [['var','Sitede var'],['yok','Yok'],['add','Eklensin']]){
   const b=node('button',key,label);
   const active=key==='add'?p.requested:p.state===key;
   b.setAttribute('aria-pressed',String(active));
   b.title=key==='add'?(active?'Ekleme listesinden çıkar':'Sitede yok olarak işaretle ve ekleme listesine al'):active?'İşareti kaldır':key==='var'?label:'Sitede yok';
   b.disabled=!ready||busy.has(code);
   b.onclick=()=>savePlace(x,key);
   el.append(b)
  }
  if(coverPicker.eligible(x))el.append(coverPicker.button(x),bannerPicker.button(x));
  return el
 }
 function decorate(el,x,list){
  el.dataset.code=x.code;

  if(x.kind!=='ref')el.querySelector('.pick').after(siteActions(x))
 }
 const icons={
  classification:'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
  revFlag:'M5 22V4m0 10c5-4 9 4 15 0V4C14 8 10 0 5 4',
  markArea:'M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3M9 12h6m-3-3v6',
  write:'M6 4h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H9l-5 3v-4a3 3 0 0 1-1-2V7a3 3 0 0 1 3-3ZM8 9h8m-8 4h5'
 };
 function tool(button,kind,label,count){
  const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
  icon.setAttribute('viewBox','0 0 24 24');
  icon.setAttribute('aria-hidden','true');
  const path=document.createElementNS(icon.namespaceURI,'path');
  path.setAttribute('d',icons[kind]);
  icon.append(path);
  if(!button.title)button.title=button.textContent;
  if(!button.hasAttribute('aria-label'))button.setAttribute('aria-label',label+' · '+button.title);
  button.replaceChildren(icon,document.createTextNode(label));
  if(count)button.append(node('span','toolCount',String(count)))
 }
 function footer(card,x,{k,g,notes,action}){
  const part=selector=>card.querySelector(selector);
  card.classList.add('compactCard');
  const info=node('div','cardInfo');
  part('.name').before(info);
  info.append(part('.name'),part('.caption'),part('.download'));
  if(x.desc?.length>18)info.classList.add('longCaption');
  for(const [cls,count] of [['k',k],['g',g]]){
   if(count)part('.'+cls).append(node('span','voteCount',String(count)))
  }
  if(k&&g)part('.pick').before(node('span','voteConflict','Oylar farklı'));
  const rev=revisions.get(x),write=part('.write');
  part('.revTools').append(write);
  write.title=action;
  tool(part('.classification'),'classification','Gerçek ev');
  tool(part('.revFlag'),'revFlag',rev.requested?(revisionPage?'Bitir':'Revizede'):'Revize');
  tool(part('.markArea'),'markArea',rev.marks.length?'Bölgeler':'İşaretle',rev.marks.length);
  tool(write,'write',mine(x.code).note?'Notum':notes?'Notlar':'Not ekle',notes)
 }
 function modal(x){
  const list=view.filter(y=>groupId(y)===groupId(x)).sort((a,b)=>(a.roomIndex??0)-(b.roomIndex??0));
  $('angles').replaceChildren();
  
  if(list.includes(x)){
   selected.set(groupId(x),x.code);
   if(list.length>1){
    $('angles').append(strip(x,list,true));
    const bar=$('angles').querySelector('.thumbs');
    bar.scrollLeft=bar.querySelector('[aria-pressed=true]').offsetLeft-bar.clientWidth/2
   }
  }
  $('modalStatus').replaceChildren();
  if(x.shoot)$('modalStatus').append(overviewLink(x.shoot));
  if(x.kind!=='ref'){
   const msg=node('p','warning',saveError||syncError);
   msg.setAttribute('role','status');
   $('modalStatus').append(siteActions(x),msg)
  }
 }
 function repaint(){
  const el=$('syncPlace'),message=saveError||syncError;
  el.hidden=!message;el.replaceChildren();
  if(message){
   const b=node('button','','Durumu yenile');
   b.onclick=()=>{saveError='';repaint();sync()};
   el.append(document.createTextNode(message+' '),b)
  }
  if(!synced)return;
  draw();
  if(dlg.open&&current){
   modal(current);
   $('pos').textContent=view.includes(current)?(view.indexOf(current)+1)+' / '+view.length:'—'
  }
 }
 function apply(row){
  if(!row.code||!Number.isSafeInteger(row.version))throw Error();
  if((places.get(row.code)?.version||0)>=row.version)return false;
  places.set(row.code,row);return true
 }
 async function sync(){
  if(inspiration||fetching||document.hidden||!data.length)return;
  fetching=true;
  let changed=!ready||!!syncError;
  try{
   const res=await fetch(api+'yayin',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(12000)});
   if(!res.ok)throw Error();
   const out=await res.json();
   for(const p of out.rows)if(apply(p))changed=true;
   ready=true;syncError=''
  }catch{syncError='Site durumları güncellenemedi.';changed=true}
  finally{fetching=false;if(changed)repaint()}
 }
 async function savePlace(x,key){
  const code=keyOf(x),old=place(x);
  if(!ready||busy.has(code))return;
  const state=key==='add'?'yok':old.state===key?'':key;
  const requested=key==='add'&&!old.requested;
  busy.add(code);saveError='';repaint();
  try{
   const res=await fetch(api+'yayin',{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},credentials:'omit',
    body:JSON.stringify({code,state,requested,version:old.version}),keepalive:true,signal:AbortSignal.timeout(12000)});
   if(res.status===409){
    saveError=x.code+' başka bir ekranda değişti. Güncel durumu kontrol et.';
    await sync();return
   }
   if(!res.ok)throw Error();
   const saved=await res.json();
   if(saved.code!==code||saved.version!==old.version+1||saved.state!==state||saved.requested!==requested)throw Error();
   apply(saved)
  }catch{saveError=x.code+' için kayıt doğrulanamadı. Durumu yenileyip tekrar dene.'}
  finally{busy.delete(code);repaint()}
 }
 // Present a single contact sheet image. All decisions still target the active photograph.
 function exhibit(el,x,list){
  const frame=el.querySelector('.frame'),photo=frame.querySelector('.photo');
  el.className='exposure';
  const thumb=photo.querySelector('img');
  const aspect=x.asset?.w>0&&x.asset?.h>0?x.asset.w/x.asset.h:.8;
  el.style.setProperty('--ratio',aspect);
  photo.querySelector('.expand')?.remove();
  photo.title=x.code+' · '+x.title;
  thumb.alt=x.title+' · '+x.code;
  const w=frame.querySelector('.wow');
  for(const t of [...w.childNodes])if(t.nodeType===3)t.remove();
  const vote=el.querySelector('.pick');
  for(const b of vote.children){
   const keep=b.classList.contains('k'),action=keep?'Kalsın':'Gitsin';
   b.title=action;b.setAttribute('aria-label',x.code+' · '+action);b.textContent=keep?'✓':'×';
   b.append(node('span','mobileLabel',action));
  }
  const info=node('div','imageTools');
  const open=node('button','openNotes',x.code);
  open.title='Seçim, revize, indirme ve ürün bilgileri';
  open.setAttribute('aria-label',x.code+' · '+open.title);open.onclick=()=>zoom(x);
  info.append(open,vote);
  const tags=[],r=revisions.get(x),v=stats(x);
  if(x.deviceOnly)tags.push('Bu cihaz');
  if(v.conflict)tags.push('Oylar farklı');
  else if(v.keep)tags.push('✓');
  else if(v.blocked)tags.push('×');
  if(r.requested)tags.push('Revize');else if(x.retouch)tags.push('Rötuş');
  const notes=revisions.notes(x).length;
  if(notes)tags.push(notes+' not');
  if(tags.length){
   const badge=node('span','decisionBadge',tags.join(' · '));
   if(v.conflict)badge.classList.add('conflicting');
   else if(v.blocked)badge.classList.add('rejected');
   if(!x.deviceOnly&&!v.conflict&&!notes&&!r.requested&&vote.querySelector('[aria-pressed=true]'))badge.classList.add('repeatChoice');
   frame.append(badge)
  }
  if(list.length>1){
   const i=list.indexOf(x);
   const counter=node('button','roomCount',(i+1)+' / '+list.length);
   counter.title=x.room+' · Tüm açıları aç';
   counter.setAttribute('aria-label',x.room+' · '+list.length+' kareyi aç');
   counter.onclick=()=>zoom(x);frame.append(counter);
   for(const step of [-1,1]){
    const btn=node('button','switchAngle '+(step<0?'prevAngle':'nextAngle'),step<0?'‹':'›');
    btn.title=step<0?'Aynı mekânda önceki kare':'Aynı mekânda sonraki kare';
    btn.setAttribute('aria-label',btn.title);
    btn.onclick=()=>{
     const y=list[(i+step+list.length)%list.length],top=frame.getBoundingClientRect().top;
     selected.set(groupId(x),y.code);draw();
     const next=$('grid').querySelector('article[data-code="'+y.code+'"]');
     if(!next)return;
     const drift=next.getBoundingClientRect().top-top;
     if(Math.abs(drift)>1)window.scrollBy(0,drift);
     next.querySelector(step<0?'.prevAngle':'.nextAngle').focus({preventScroll:true})
    };
    frame.append(btn)
   }
  }
  frame.append(info);
  const restore=el.querySelector('.restore');
  el.replaceChildren(frame);
  if(restore)el.append(restore);
 }

 return {linkRooms,exhibit,combine,visible,accepted,group,bySite,filter,searchRoom,face,count,summary,decorate,footer,modal,sync}
})();
