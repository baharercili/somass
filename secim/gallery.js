'use strict';
// Store only ordered photo codes. Review state, room covers and the storefront stay independent.
const cardOrder=(()=>{
 const saved=new Map();
 const pref='somass:product-sort:1';
 let fetching,loaded=false,lastRead=0,sort,dialog;
 const el=(tag,cls,text)=>{
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text)node.textContent=text;
  if(tag==='button')node.type='button';
  return node
 };
 const valid=row=>typeof row?.product==='string'&&Number.isSafeInteger(row.version)&&row.version>0&&
  Array.isArray(row.codes)&&row.codes.every(c=>typeof c==='string')&&new Set(row.codes).size===row.codes.length;
 function accept(row){
  if((saved.get(row.product)?.version||0)>=row.version)return false;
  saved.set(row.product,row);return true
 }
 async function sync(){
  if(fetching)return fetching;
  fetching=(async()=>{
   try{
    const res=await fetch(api+'sira',{cache:'no-store',signal:AbortSignal.timeout(10000)});
    if(!res.ok)throw Error();
    const {rows}=await res.json();
    if(!Array.isArray(rows)||!rows.every(valid))throw Error();
    let changed=false;
    for(const row of rows)if(accept(row))changed=true;
    lastRead=Date.now();loaded=true;
    if(changed&&synced&&studio.products&&!dlg.open)draw();
    return true
   }catch{return false}
  })();
  try{return await fetching}finally{fetching=null}
 }
 function toggle(on){
  if(!sort){
   sort=el('select');sort.id='cardSort';
   sort.setAttribute('aria-label','Ürün kartlarını sırala');
   sort.append(new Option('En yeni kare','new'),new Option('Ürün adı · A–Z','name'),new Option('Ürün adı · Z–A','reverse'),new Option('En çok fotoğraf','count'));
   try{sort.value=localStorage.getItem(pref)||'new'}catch{}
   if(sort.selectedIndex<0)sort.value='new';
   sort.onchange=()=>{try{localStorage.setItem(pref,sort.value)}catch{}reset()};
   $('viewCount').before(sort);
   const refresh=()=>{
    if(studio.products&&!document.hidden&&!dialog&&!dlg.open&&Date.now()-lastRead>12000)sync()
   };
   document.addEventListener('visibilitychange',refresh);
   setInterval(refresh,20000)
  }
  sort.hidden=!on;
  if(on)sync()
 }
 const compare=new Intl.Collator('tr',{numeric:true,sensitivity:'base'});
 function sortCards(cards,name){
  if(sort?.value==='count')cards.sort((a,b)=>b.length-a.length);
  if(['name','reverse'].includes(sort?.value)){
   const sign=sort.value==='name'?1:-1;
   cards.sort((a,b)=>sign*compare.compare(name(a.product,a[0]),name(b.product,b[0])))
  }
  return cards
 }
 function apply(list,front=()=>false){
  const row=saved.get(list.product);
  if(!row||list.length<2)return list;
  const rank=new Map(row.codes.map((code,i)=>[code,i]));
  // Previously ordered galleries have never ranked the new front. Honour all explicit placements.
  const position=x=>rank.get(x.code)??(front(x)?-1:Infinity);
  list.sort((a,b)=>position(a)-position(b));
  return list
 }
 // Reordering a filtered subset must never erase or shuffle the hidden photos.
 function merge(product,codes){
  const visible=new Set(codes);
  const all=new Set(saved.get(product)?.codes);
  for(const x of data.filter(x=>studio.urls(x).includes(product)).sort(studio.byTime))all.add(x.code);
  for(const c of codes)all.add(c);
  let i=0;
  return [...all].map(c=>visible.has(c)?codes[i++]:c)
 }
 function button(body,card,list,name){
  const b=el('button','sortPhotos','Fotoğrafları sırala');
  b.setAttribute('aria-haspopup','dialog');
  b.setAttribute('aria-label',name+' · Fotoğrafları sırala');
  b.onclick=()=>open(card,list,name);
  body.append(b)
 }
 function open(card,list,name){
  if(dialog)return;
  const product=list.product;
  const box=dialog=el('dialog');box.id='photoOrder';box.setAttribute('aria-labelledby','orderTitle');
  const title=el('h2','','Fotoğrafları sırala');title.id='orderTitle';
  const header=el('div','orderHead');
  const hint=el('p','','Fotoğrafı sürükle veya taşıma düğmelerini kullan. İlk kare kartta önde görünür.');
  header.append(title,el('strong','orderName',name),hint);
  const rail=el('ol','orderRows');
  const status=el('p','orderStatus','Ortak sıra yükleniyor…');status.role='status';
  const buttons=el('div','orderActions');
  const cancel=el('button','cancelOrder','Vazgeç'),save=el('button','main saveOrder','Sırayı kaydet');
  save.disabled=true;
  buttons.append(cancel,save);
  const foot=el('div','orderFoot');foot.append(status,buttons);
  box.append(header,rail,foot);document.body.append(box);
  let items=[],original=[],version=0,busy=false,drag=null;
  box.oncancel=e=>{if(busy)e.preventDefault()};
  box.onclose=()=>{box.remove();dialog=null};
  cancel.onclick=()=>box.close();
  box.showModal();
  const action=(label,cls,fn)=>{
   const b=el('button',cls,label);
   b.onclick=fn;
   return b
  };
  function update(){
   const changed=items.some((x,i)=>x!==original[i]);
   save.disabled=busy||!changed;
   for(const [i,row] of [...rail.children].entries()){
    row.querySelector('.position').textContent=String(i+1);
    row.querySelector('.first').disabled=row.querySelector('.earlier').disabled=busy||i===0;
    row.querySelector('.later').disabled=busy||i===items.length-1;
    row.querySelector('.first').textContent=i?'Başa al':'İlk kare'
   }
  }
  function move(row,to,focus){
   const from=[...rail.children].indexOf(row);
   if(busy||from<0||to===from||to<0||to>=items.length)return;
   items.splice(to,0,...items.splice(from,1));
   rail.insertBefore(row,rail.children[to+(to>from?1:0)]||null);
   update();
   const target=row.querySelector('.'+focus);
   (target?.disabled?row:target||row).focus({preventScroll:true});
   row.scrollIntoView({block:'nearest'});
   status.textContent=items[to].code+' · '+(to+1)+'. sırada. Kaydedince herkes görecek.'
  }
  function paint(){
   const a=[...list];a.product=product;
   items=apply(a);original=[...items];version=saved.get(product)?.version||0;
   rail.replaceChildren();
   for(const x of items){
    const row=el('li','orderRow');row.tabIndex=-1;row.dataset.code=x.code;
    const handle=el('span','dragHandle');
    handle.title='Sürükleyerek taşı';
    const img=new Image();img.alt=x.code;img.src=x.src;img.loading='lazy';img.draggable=false;
    handle.append(el('span','position'),img);
    const index=()=>items.indexOf(x);
    const group=el('div','moveButtons');
    group.append(action('Başa al','first',()=>move(row,0,'first')),action('Öne','earlier',()=>move(row,index()-1,'earlier')),action('Geri','later',()=>move(row,index()+1,'later')));
    for(const b of group.children)b.setAttribute('aria-label',x.code+' · '+b.textContent);
    row.append(handle,el('span','orderCode',x.code),group);
    rail.append(row);
    handle.onpointerdown=e=>{
     if(busy||drag||!e.isPrimary||e.button!==0)return;
     drag={row,from:index(),to:index(),y:e.clientY};
     handle.setPointerCapture(e.pointerId);
     row.classList.add('moving')
    };
    handle.onpointermove=e=>{
     if(drag?.row!==row||!e.isPrimary)return;
     if(Math.abs(e.clientY-drag.y)<6)return;
     const bounds=rail.getBoundingClientRect();
     if(e.clientY<bounds.top+30)rail.scrollTop-=15;
     if(e.clientY>bounds.bottom-30)rail.scrollTop+=15;
     const hit=document.elementFromPoint(e.clientX,Math.min(bounds.bottom-1,Math.max(bounds.top+1,e.clientY)))?.closest('.orderRow');
     if(!hit||!rail.contains(hit))return;
     drag.to=[...rail.children].indexOf(hit);
     for(const r of rail.children)r.classList.remove('dropBefore','dropAfter');
     if(drag.to!==drag.from)hit.classList.add(drag.to<drag.from?'dropBefore':'dropAfter')
    };
    handle.onpointerup=handle.onlostpointercapture=handle.onpointercancel=e=>{
     if(drag?.row!==row)return;
     const to=drag.to;drag=null;
     for(const r of rail.children)r.classList.remove('moving','dropBefore','dropAfter');
     if(e.type==='pointerup')move(row,to,'dragHandle')
    }
   }
   update();
   status.textContent='Sıralama bu ürün için herkesle paylaşılır.'
  }
  async function read(){
   save.disabled=true;
   const ok=await sync();
   if(!box.open)return;
   if(!ok&&!loaded){
    status.textContent='Ortak sıralama alınamadı. Bağlantını kontrol et.';
    save.textContent='Yeniden dene';save.disabled=false;save.onclick=read;return
   }
   save.textContent='Sırayı kaydet';save.onclick=submit;
   paint()
  }
  async function submit(){
   if(busy||save.disabled)return;
   busy=true;cancel.disabled=true;update();
   const codes=merge(product,items.map(x=>x.code));
   status.textContent='Ortak sıra kaydediliyor…';
   try{
    const res=await fetch(api+'sira',{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},
      body:JSON.stringify({product,version,codes}),signal:AbortSignal.timeout(15000)});
    if(res.status===409){
     await sync();
     status.textContent='Bu kartın sırası başka bir yerde değişti. Yeni sırayı yükleyip tekrar düzenle.';
     save.textContent='Yeni sırayı yükle';save.onclick=read;return
    }
    if(!res.ok)throw Error();
    const row=await res.json();
    if(!valid(row)||row.product!==product||row.version!==version+1||row.codes.join()!==codes.join())throw Error();
    accept(row)
   }catch{
    status.textContent='Sıra doğrulanamadı. Düzenlemen açık kaldı, tekrar kaydedebilirsin.';return
   }finally{
    busy=false;cancel.disabled=false;update()
   }
   const find=()=>[...$('grid').children].find(c=>c.dataset.groupKey===product);
   const top=find()?.getBoundingClientRect().top;
   studio.remember(list,items[0]);
   box.close();draw();
   const next=find(),b=next?.querySelector('.sortPhotos');
   if(next&&top!==undefined)window.scrollBy(0,next.getBoundingClientRect().top-top);
   if(b){
    b.focus({preventScroll:true});b.textContent='Sıra kaydedildi';
    setTimeout(()=>{b.textContent='Fotoğrafları sırala'},2100)
   }
  }
  read()
 }
 return {button,apply,toggle,sortCards}
})();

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
  if(revisionPage)return studio.inView(x);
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
  return [...map.values()].map(row=>row.sort((a,b)=>a.recentSource||b.recentSource?studio.byTime(a,b):(a.roomIndex??0)-(b.roomIndex??0)))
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
  return list.find(x=>x.code===selected.get(groupId(x)))||(list[0].recentSource?list[0]:list.find(coverPicker.selected)||list[0])
 }
 function strip(x,list,modal){
  const div=node('div','room');
  if(list.length<2)return div;
  const title=list.product?'Ürün fotoğrafları · '+(list.indexOf(x)+1)+' / '+list.length:x.room?x.room+'  ·  '+(list.indexOf(x)+1)+' / '+list.length:'Aynı fotoğraf · '+list.length+' kayıt';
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
  const list=view.product?view:view.filter(y=>groupId(y)===groupId(x));
  $('prev').disabled=$('next').disabled=!!list.product&&list.length<2;
  const previous=$('angles').querySelector('.thumbs');
  const scroll=previous?.dataset.product===list.product?previous?.scrollLeft:0;
  $('angles').replaceChildren();
  
  if(list.includes(x)){
   if(list.product)studio.remember(list,x);
   else selected.set(groupId(x),x.code);
   if(list.length>1){
    $('angles').append(strip(x,list,true));
    const bar=$('angles').querySelector('.thumbs');
    requestAnimationFrame(()=>{
     if(!bar.isConnected||!dlg.open)return;
     const active=bar.querySelector('[aria-pressed=true]');
     if(list.product){
      bar.dataset.product=list.product;
      bar.scrollLeft=scroll||0;
      studio.reveal(bar)
     }else bar.scrollLeft=active.offsetLeft-(bar.clientWidth-active.offsetWidth)/2;
     const angles=$('angles');
     if(angles.scrollHeight>angles.clientHeight){
      const r=active.getBoundingClientRect(),box=angles.getBoundingClientRect();
      if(r.top<box.top)angles.scrollTop-=box.top-r.top;
      else if(r.bottom>box.bottom)angles.scrollTop+=r.bottom-box.bottom
     }
    })
   }
  }
  studio.updateModal(x);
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
  if(studio.approved(x))tags.push('✓ Onaylandı');
  if(x.setShot&&!studio.approved(x))tags.push('Yeni çekim');
  if(x.deviceOnly)tags.push('Bu cihaz');
  if(studio.has(x,'y'))tags.push('Yeniden üret');
  if(studio.has(x,'a'))tags.push('Ek açı');
  if(studio.review(x))tags.push(studio.review(x).label);
  else if(studio.has(x,'k'))tags.push('Kontrol et');
  else if(studio.marked(x)&&studio.task()!=='k')tags.push('Kontrol edildi');
  if(v.conflict)tags.push('Oylar farklı');
  else if(v.keep&&!studio.approved(x))tags.push('✓');
  else if(v.blocked)tags.push('×');
  if(r.requested)tags.push('Revize');
  else if(revisionPage)tags.push(studio.revisionOpen(x)?'Açık':'Tamamlandı');
  const notes=revisions.notes(x).length;
  if(notes)tags.push(notes+' not');
  if(tags.length){
   const badge=node('span','decisionBadge',tags.join(' · '));
   if(studio.review(x)){badge.classList.add('conflicting');badge.title=studio.review(x).note}
   else if(v.conflict)badge.classList.add('conflicting');
   else if(v.blocked)badge.classList.add('rejected');
   if(!studio.approved(x)&&!studio.review(x)&&!x.deviceOnly&&!v.conflict&&!notes&&!r.requested&&!studio.marked(x)&&!studio.has(x,'y')&&!studio.has(x,'a')&&vote.querySelector('[aria-pressed=true]'))badge.classList.add('repeatChoice');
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
  const restore=el.querySelector('.restore'),site=el.querySelector('.placement,.localReview');
  el.replaceChildren(frame);
  if(list.product)studio.productCard(el,x,list,site);
  studio.checkCaption(el,x);
  studio.versionCard(el,x);
  if(restore)el.append(restore);
 }

 const placeStamp=x=>[ready,busy.has(keyOf(x)),place(x).version].join('/');
 return {placeStamp,linkRooms,exhibit,combine,visible,accepted,group,bySite,filter,searchRoom,face,count,summary,decorate,footer,modal,sync}
})();

// SO-MASS selection and requests. Use the existing shared review per photo and person.
const studio=(()=>{
 const mainPerson='7B1A15B', labels={y:'Yeniden üret',a:'Açı ekle',k:'Kontrol et'};
 const taskKeys=Object.keys(labels);
 // Write the approval before job markers so the existing queue can still read the trailing jobs.
 const markLabels={b:'Onaylandı',...labels},markKeys=Object.keys(markLabels);
 const hasTasks=row=>markKeys.some(t=>row.tasks?.[t]);
 const approved=x=>!!mine(x.code).tasks?.b;
 const belongs=x=>approved(x)===approvedPage;
 const sameSection=code=>!retiredPhotos.has(code)&&!!mine(code).tasks?.b===approvedPage;
 const approvalTitle='Bitti / Onaylandı';
 const complete={"L1913-k-1798760709152": {"sonuc": "Avila berjerin natürel meşe kolçağı, geriye açılan arka ayağı ve yeşil dokuması katalogla uyumlu. Ön ayağın ucu kadraj dışında kaldığı için zemine temasını bu açıdan doğrulayamıyorum."}, "L1875-k-1798760715860": {"sonuc": "Modesto başlığın sol üstünde meşe dikmenin yuvarlak köşesi, yatay parçanın birleşim çizgisi ve siyah dokumanın çerçeveye oturuşu ürün detaylarıyla uyumlu. Yastıklar alt birleşimi kısmen kapatıyor."}, "L1714-k-1798760720001": {"sonuc": "Capella’nın çemberi ve iki yandaki ip bağlantıları referansa yakın. Ürün 38 × 38 cm. Aynı duvar üzerinde ölçüsü bilinen bir nesne bulunmadığından aynanın odadaki ölçeği doğrulanamadı. Web seçimi öncesi ölçek kontrolü gerekli."}, "L1771-k-1798811738938": {"sonuc": "Noah’ın iki kapağı ve alt çekmecesi, Watkins’in yuvarlatılmış kasası ve dört çekmecesi doğru. 95 cm genişliğindeki gardırop, 92 cm şifonyerden daha dar görünüyor. Çapraz açı nedeniyle aralarındaki ölçeği kesin doğrulayamıyorum.", "kod": "L1771"}, "L1776-k-1798811745992": {"sonuc": "Noah’ın 95 × 185 cm ön yüz oranına yakın. Dikey damarlı iki kapak, yatay damarlı tek çekmece ve dört kulp doğru. Silindirik ayaklar katalogdaki 17 cm yüksekliğe göre biraz kısa görünüyor.", "kod": "L1776"}, "L2008-k-1798811758851": {"sonuc": "Noah’ın sol kapağındaki klipsli ayna, her kapakta üç menteşe, tek üst raf, ortadan desteklenen askı çubuğu ve iki kulplu alt çekmece açık ürün fotoğraflarıyla uyumlu.", "kod": "L2008"}, "L2015-k-1798812469261": {"sonuc": "Viking’in örgü yönleri, kısa orta birleşimi ve iki açık ön köşesi katalogla uyumlu. Sırt çubukları bu açıdan örgünün içinden çıkıyor gibi görünüyor. Katalogda arka kenarın gerisindeler. Kadraj 42,7 cm oturum yüksekliğini doğrulamaya yetmiyor.", "kod": "L2015"}, "L2007-k-1798814058194": {"sonuc": "Diamond’da orta parçanın iki birleşimi ince ve aynı seviyede. Damar yönü ve kenar profili katalogla uyumlu. Uçlar kadraj dışında olduğu için 45 cm ilaveyi ve toplam 237 cm uzunluğu bu fotoğraftan ölçerek doğrulayamıyorum.", "kod": "L2007"}, "L2017-k-1798814861977": {"sonuc": "Watkins’in dört kulpsuz çekmecesi, yuvarlatılmış kasa köşeleri ve içerlek kaidesi katalogla uyumlu. Üstten ikinci çekmecenin yanındaki bağlantı doğru görünüyor. Kaide yüksekliği ön yüzde yaklaşık %8, katalogda 110 cm içinde 9 cm.", "kod": "L2017"}, "L1941-k-1798816247301": {"kod": "L1941", "sonuc": "Viking’de ön köşedeki açıkta kalan koyu meşe ayak ucu ve örgünün kenardan aşağı dönüşü katalogla uyumlu. Yakın planda ön ayağın altı daha yuvarlak görünüyor. Yan kayıtla birleşimdeki iç kavisi ve 42,7 cm oturma yüksekliğini bu açıdan doğrulayamıyorum."}, "L1740-y-1798829969169": {"kod": "L2044", "sonuc": "Laodikya üçlü zigon yeniden çekildi. Tabla kademeleri, kenar birleşimleri ve ayak açıları kontrol edildi. Dikey 4:5."}, "L1751-y-1798829990984": {"kod": "L2045", "sonuc": "Koyu meşe geniş tablanın yumuşak köşesi, alt rafta gazete ve ince dışa açılan ayak profili korunuyor. Kare üst tablanın altındaki kavisli kayıtlar ve alçak raf küçük Shizen ile uyuşuyor. Aynı mekândan ek açı L2046. Her iki çekim de dikey 4:5."}, "L0904-y-1798828126862": {"kod": "L2047", "sonuc": "Koyu meşe başlıkta ekli ahşap desenleri ve yan dikmeler arasındaki alçak ayak ucu mevcut. İki ayrı komodin, açık göz ve alt çekmeceyle yatağın iki yanında. Kumaş iç kenarlarını kısmen örtüyor. Aynı mekândan ek açı L2048. Her iki çekim de dikey 4:5."}, "L1742-y-1798829975833": {"kod": "L2049", "sonuc": "Linea koyu meşe oval tabla, etek çizgisi ve dört ayrı incelen ayağıyla görülüyor. Watkins’in üç sıralı asimetrik açık rafları, oval köşeli çerçevesi ve çift kapağı görülüyor. Aynı mekândan ek açı L2050. Her iki çekim de dikey 4:5."}, "L1059-y-1798827926259": {"kod": "L2055", "sonuc": "Hiera karyolanın düz başlığı ve dar yan kayıtlarla biten ayakucu koyu meşe. Yatağın iki yanında aynı açık gözlü komodin var. Soldakinin önü yatakla kısmen örtüşüyor. Soldaki şifonyer iki sütun ve üç sıra çekmecesiyle nişe yerleşiyor. Aynı mekândan ek açı L2056. Her iki çekim de dikey 4:5."}, "L1030-y-1798827952291": {"kod": "L2051", "sonuc": "Breeze’in natürel meşe gövdesi, dört sütunlu iki sıra açık bölmesi, çıtalı yanları ve alçak kaidesiyle uyumlu. Aynı mekândan ek açı L2052. Her iki çekim de dikey 4:5."}, "L1309-y-1798827855398": {"kod": "L2053", "sonuc": "Silva’nın iki camlı kapak çerçevesi, küçük ahşap kulpları, iki cam rafı ve alttaki ince ayakları katalogla tutarlı. Aynı mekândan ek açı L2054. Her iki çekim de dikey 4:5."}, "L1752-y-1798830004700": {"kod": "L2057", "sonuc": "Diamond 120’nin yuvarlak radyal tablası ve ortadan dört yöne açılan ayakları görülüyor. Dört Luna aynı Bosco 1020 kadife ve natürel meşe sırt kaydıyla görünüyor. Fluted konsolun kadrajda kalan sol bölümünde düşey oluklar ve geniş ayak seçiliyor. Aynı mekândan ek açı L2058. Her iki çekim de dikey 4:5."}, "L0281-y-1798829147433": {"kod": "L2059", "sonuc": "Diamond sabit dikdörtgen tablanın iki katmanı ve merkeze doğru birleşen açılı ayaklar görülüyor. Moka 1219 döşemeli dört Luna, arkada ahşap kayıt ve kıvrımlı oturum. Cut Out konsolun yarım daire tutuşları, kapaklar ve yuvarlak ayak görülüyor. Sağ uç kadraj dışında. Aynı mekândan ek açı L2060. Her iki çekim de dikey 4:5."}, "L0849-y-1798827462678": {"kod": "L2061", "sonuc": "SOFF dörtlüde üç geniş oturum, çift yuvarlatılmış kol, ince meşe baza ve siyah ayaklar görünüyor. Avorio 1006 tonu açık ve kumaş dikişleri okunuyor. Öndeki Shizen orta sehpa koyu meşe, dört yana açılan ince ayak, yumuşatılmış tabla köşesi ve alt raf ile uyumlu. Aynı mekândan ek açı L2062. Her iki çekim de dikey 4:5."}, "L0280-y-1798829148825": {"kod": "L2063", "sonuc": "Koyu meşe Diamond 180’de iki katmanlı sabit tabla ve açılı taşıyıcılar tam boy görülüyor. Biscotto 1133 döşemeli dört Luna, ahşap sırt kayıtları ve kavisli birleşimler görünüyor. Fluted’ın kadraja giren kısmında dikey oluklar, yan bitiş ve geniş ayak okunuyor. Aynı mekândan ek açı L2064. Her iki çekim de dikey 4:5."}, "L0025-y-1798829294688": {"kod": "L2065", "sonuc": "Shizen’in dikdörtgen kapalı tablası, köşelerdeki ince eğim ve kayıtları seçiliyor. Altı Viking var. Dört ince çıta ile alt kayıt, kavisli sırt ve Sabbia 1200 oturum öndeki sandalyede net. Sağ uçtaki sandalye kısmen kadraj dışında. Avila 150 sol yanda dört kenarı belirgin içerlek dik damarlı panel, yumuşak köşe ve etekten ayağa dönüş korunuyor. Üç çekmece sırası net. Dikey 4:5."}, "L1054-y-1798827935332": {"kod": "L2067", "sonuc": "Noah 160 × 200 ahşap başlıkta iki dikme arasında yatay damar, düz ayakucu ve iki ön silindirik ayak görünüyor. Başlığın iki yanında birer natürel meşe Noah komodin seçiliyor. İkisinde de iki çekmece, iki ortalanmış koyu topuz ve silindirik ayaklar var. Dikey 4:5."}, "L0844-y-1798827466311": {"kod": "L2069", "sonuc": "SOFF iki eş derin oturum, iki kesintisiz kol, iki yeşil sırt ve iki açık kırlentli. Chenille Eucalipto 1355, ince meşe baza ve kısa siyah ayaklar katalogla eşleşiyor. Vasso’da üç yassı taşıyıcı, yükseltilmiş kenarlı yuvarlak tabla, küçük ahşap alt raf ve gömme birleşimler doğru. Halı üzerindeki konumu iki modüle de ortalı. Dikey 4:5."}, "L0774-y-1798827310448": {"kod": "L2071", "sonuc": "Sabit Moris 200 × 90 tablasında ilave dikişi yok. Uzun kenara oturan ayakların oval uçları ve ön yüzdeki gömme geçme seçiliyor. Her iki uzun kenarda üçer ip örgülü Viking var. Kavisli başlık, dört çıta, alt bağlantı, açık köşeler ve düz yayılı örgü görülüyor. Odada başka sandalye yok. Avila 150 sol yanda büyütülerek kontrol edildi. Çerçevenin arkasında dik damarlı panel, kısa eğimli ayak, üç çekmece, kapak araları ve kesintisiz yatay kavrama oluğu doğru. Dikey 4:5."}, "L1009-y-1798827968624": {"kod": "L2073", "sonuc": "Watkins 210 ve kitaplık önden, Vasso aynı odada. İki sürgülü yüz, yuvarlatılmış gövde ve dönüşümlü raflar katalogla karşılaştırıldı. Cephede TV ünitesinin kitaplığa göre eni yaklaşık 1,96 kat, katalogda 2,14 kat. İlk deneme L8061’de işaretli. Ek açı L2074. Dikey 4:5."}, "L1055-y-1798827937099": {"kod": "L2090", "sonuc": "Noah karyolanın masif başlığında yatay damarları iki dikme sınırlıyor. Düz ayakucu ve silindirik ön ayaklar seçiliyor. İki natürel meşe Noah komodin yerinde. Soldakinde iki çekmece ve koyu yuvarlak topuzlar net. Sağ komodinin altı yatağın arkasında kalıyor. Dikey 4:5."}, "L0821-y-1798827483278": {"kod": "L2092", "sonuc": "Sabit Moris tablası kesintisiz. Uzun kenar ayaklarının üst birleşimi ve gömme uçları seçiliyor. Her uzun kenarda üçer örgü oturumlu Viking var. Kavisli sırt, ince çıtalar ve köşe dikmeleri seçiliyor. Avila 150 sağ yanda dik damarlı paneli çevreleyen çerçeve, kısa ayaklar, üç çekmece ve yatay kavrama oluğu görünüyor. Dikey 4:5."}, "L1109-y-1798827862441": {"kod": "L2094", "sonuc": "İki ahşap çerçeveli cam kapak, küçük yuvarlak ahşap kulplar, iki ince cam raf, meşe arkalık ve ince yuvarlak ayaklar görünüyor. Dikey 4:5."}, "L0775-y-1798827313602": {"kod": "L2096", "sonuc": "Sabit Moris 200’ün tablası tek parça. Dış ayakla uzun kenar birleşimi ve gömme uç görünüyor. Üçer sandalyeli iki sıra var. Viking’in açık örgü oturumu, kavisli sırtı ve ince çubukları seçiliyor. Avila 150’nin üç çekmecesi, yatay tutma boşluğu, dik damarlı yan paneli ve çerçevesi yerinde. Dikey 4:5."}, "L1642-a-1798843558880": {"sonuc": "Avila 150’yi aynı odada sol çaprazdan çektim. Çerçeveli yan panel, açık sağ kapağın iki menteşesi ve iç rafı görünüyor.", "kod": "L2075"}, "L0850-k-1798827055614": {"sonuc": "İki oturumun birleşimi, yuvarlak kollar ve ince ahşap kaide SOFF 226’nın formuna yakın. Sağdaki cam sehpa kesiliyor. Üç ayağın bağlantısını değerlendirmek için bu kare yetersiz."}, "L0849-k-1798827064456": {"sonuc": "Üç oturum ve üç sırt grubu SOFF 321 yerleşimiyle uyumlu. Öndeki sehpanın sağ ucu dışarıda. Duvardaki turuncu tablo bu orijinalde duruyor, tablosuz sürüm Revize’de."}, "L0846-k-1798827082186": {"sonuc": "Sağ modülle ana gövde arasındaki ahşap parçanın köşe birleşimi ve taşıyıcısı görünmüyor. Üçgen ara sehpanın şeklini doğrulayamıyorum. Yeşil tablonun kaldırıldığı sürüm Revize’de."}, "L0844-k-1798827107060": {"sonuc": "İki eşit uzun minder ve dıştaki iki kol, çift dinlenmeli SOFF 226 × 167 yerleşimine uyuyor. Alt kaidenin ön çizgisi okunuyor. Pembe tablonun kaldırıldığı sürüm Revize’de."}, "L0840-k-1798827114331": {"sonuc": "Tek oturum, iki dış kol ve tek sırt minderi görünüyor. Sağdaki kitaplar alt köşeyi örtüyor. Yan sehpa var, orta sehpa yok. Takımın genel görünümü için eksik."}, "L0838-k-1798827119405": {"sonuc": "Sol uzanma bölümü ile sağ kısa oturum belirgin. Sağ uçta iki katlı açık ahşap uzantı var. Bu parça kolçaklı modelden farklı. Model kodu belirlenmeden kanepeye bağlanmamalı."}, "L0837-k-1798827124060": {"sonuc": "Soldaki uzun modül ile açılı sağ koltuk arasındaki tablanın sağ kenarı minder arkasında kalıyor. Ara sehpanın tam formu ve alt desteği doğrulanamıyor. Tablosuz sürüm Revize’de."}, "L0835-k-1798827144874": {"sonuc": "Sağ uzanma modülü ve iki dış kol okunuyor. Yuvarlak sehpa boşluğa oturuyor. Soldaki aynanın ölçüsünü doğrulayacak bir referans yok. Ayna ürün görseli olarak kullanılmamalı."}, "L0834-k-1798827151899": {"sonuc": "Sağdaki uzun modülle soldaki kısa oturum arasında düz, iki katlı bir sehpa görünüyor. Alt raf açık. Yan yüzler minderler arasında kaldığı için ara parçanın genişliği doğrulanamıyor."}, "L0821-k-1798827160460": {"sonuc": "Ön planda iki farklı yönden görülen örgülü sandalyeler var. Tabla arka sırayı ve konsolun sol kısmını örtüyor. Sandalye adedi ile konsolun yan çerçevesi bu karede doğrulanamıyor. Yatay arşiv karesi."}, "L0817-k-1798827172264": {"sonuc": "Altı örgülü sandalye seçiliyor. Sol baştaki sandalye dışarı dönük. Yuvarlatılmış sırt ve oturum örgüsü okunuyor. Masa ayağının tabla ile birleşimi örtülü. Masa modeli bu açıdan kesinleşmiyor."}, "L0382-k-1798827410348": {"sonuc": "Önden çapraz iki oturum görünüyor. Sağ kolun dış yüzü ve alt birleşimi örtünün altında. Sehpasız arşiv çekimi, orta sehpalı takım sunumu için eksik."}, "L0351-k-1798827423991": {"sonuc": "Ortadaki açılı döşemeli parça iki kanadı birleştiriyor. Ön kenarda ahşap kaide seçiliyor. Orta sehpa görünmüyor. Sehpalı köşe modeliyle eşleştirilmemeli."}, "L0346-k-1798827431695": {"sonuc": "Sol bölüm karşıdan görünüyor, sağ dönüşte kolun dış yüzü öne çıkıyor. Yuvarlak sehpa iç boşlukta. Uzak çekim nedeniyle köşe modülünün birleşim çizgisi seçilemiyor."}, "L0330-k-1798827444407": {"sonuc": "İki oturum arasında uzun, iki bölmeli bir sehpa var. Ortadaki dikme ve yan yana iki göz, tek dar SOFF ara sehpasından farklı. Ürün eşleştirmesi için bu ayrım önemli."}, "L0327-k-1798827449856": {"sonuc": "İki ayrı koltuk arasında yan yana iki açık göz ve orta dikme var. Sağ köşe örtü ve kadrajla kesiliyor. Tek gözlü ara sehpa için uygun ürün detayı vermiyor."}, "L2092-k-1798875207782": {"sonuc": "Moris’in köşe ayaklarındaki birleşim izi ve altı Viking’in sırtları görünüyor. Avila’nın sağ yan çerçevesi dar açıyla seçiliyor. Kapakların altı sandalyelerle örtülü. Konsol içi için kullanılamaz."}, "L2226-k-1798875882154": {"sonuc": "Koyu meşede kavisli sırt, geriye açılan ayak ve oturumun köşelere dönen ip örgüsü katalogla uyumlu. Uzak taraftaki sırt çubukları üst üste geliyor. Çubuk adedi profilden doğrulanamıyor."}, "L2247-k-1798875897946": {"sonuc": "Ceviz ön dikmenin bej kumaştaki oyuğa oturuşu ve iki ahşap kayıt arasındaki köşe net. Kumaşın ön kenarı katalog detayına göre daha bombeli görünüyor. Bu kare birleşim detayı için uygun."}, "L2237-k-1798875913554": {"sonuc": "Sırt belirsiz · Bu yan profilde sırt çıtalarının alt uçları örtüşüyor. Dört çıtanın ayrı alt kayda bağlantısı arka çapraz açıdan doğrulanmalı."}, "L2236-k-1798875915930": {"sonuc": "Sırt belirsiz · Bu yan profilde sırt çıtalarının alt uçları örtüşüyor. Dört çıtanın ayrı alt kayda bağlantısı arka çapraz açıdan doğrulanmalı."}, "L2235-k-1798875919105": {"sonuc": "Sırt belirsiz · Bu yan profilde sırt çıtalarının alt uçları örtüşüyor. Dört çıtanın ayrı alt kayda bağlantısı arka çapraz açıdan doğrulanmalı."}, "L2234-k-1798875922071": {"sonuc": "Sırt belirsiz · Bu yan profilde sırt çıtalarının alt uçları örtüşüyor. Dört çıtanın ayrı alt kayda bağlantısı arka çapraz açıdan doğrulanmalı."}, "L2233-k-1798875923704": {"sonuc": "Revize gerekli · Viking sırtı onaylanmadı. Dört ince çıtanın oturumun arkasından geçip alttaki ayrı yatay kayda bağlandığı bu profilde görülemiyor. Arka çaprazdan kontrol edilmeli."}, "L2097-k-1798876055568": {"sonuc": "Öndeki Viking’in köşeden merkeze yönelen örgüsü ve kavisli üst sırtı net. Moris ayağının tablaya oturduğu uç katalogdaki oval uçtan daha köşeli görünüyor. Masa birleşimi için bu kareyi kullanmamak daha güvenli."}, "L2071-k-1798876200425": {"sonuc": "Altı Viking ve Moris’in tabla kenarına çıkan ayak uçları seçiliyor. Avila’nın solundaki dik damarlı panel ve çevre çerçevesi okunuyor. Sağ alt kapaklar masa arkasında kalıyor."}, "L1667-a-1798843633248": {"sonuc": "Watkins 120’nin açık sol çekmecesi, ahşap iç yüzeyi ve kavisli yan birleşimi L1667 ile aynı antrede görünüyor.", "kod": "L2255"}, "L1028-y-1798827954053": {"kod": "L2256", "sonuc": "Breeze 182,5 cm gövdede dört sütun, farklı yüksekliklerde sekiz açık göz, dikey çıtalı yanlar ve raf araları, kesintisiz alçak baza görülüyor. On beş ürün açısıyla karşılaştırıldı. Dikey 4:5."}, "L0814-y-1798827194425": {"kod": "L2258", "sonuc": "P285 Modesto’nun yuvarlatılmış parmaklıklı başlığı, ayakucu dikmeleri ve meşe kayıtları okunuyor. P272 iki yanda. Solda iki çekmece ve köşe geçmeleri görülüyor. Sağdaki komodin kısmen yorgan arkasında. P269 sağda ayrı duvar önünde. Üst çekmece aralıkları ve yan panel görülüyor. Alt çekmeceler yatak hizasında kalıyor. Dikey 4:5."}, "L0811-y-1798827195598": {"kod": "L2260", "sonuc": "P285’in meşe çerçevesi ve parmaklık düzeni, dar ayakucu kaydı ve köşe dikmeleri uygun. P272 solda çift çekmece ve köşe geçmeleriyle, sağda yatağın hemen yanında ikinci eş olarak görülüyor. P269 pencere tarafında. İnce ayaklı yüksek gövdenin beş çekmece önü seçiliyor. Alt kısmı örtünün gerisinde. Dikey 4:5."}, "L0810-y-1798827196623": {"kod": "L2263", "sonuc": "P285’in parmaklıklı başlığı, meşe dikmeleri ve yastıkların üzerinde açık kalan kayıtları seçiliyor. P272 iki eş komodin, ikişer çekmece ve köşe geçmeleriyle karyolanın iki yanında. P255’in bej döşemesi, yan dikmelerin üst geçmeleri ve iki çekmece önü sekiz katalog açısıyla uyumlu. Dikey 4:5."}, "L0785-y-1798827294710": {"kod": "L2265", "sonuc": "Revize gerekli · Kaynağın mavi akşam ışığı kaybolmuş. Limon ve fotoğraf makinesi çıkarılmalı. Avila kitaplığın her çıta grubu kendi rafıyla karşılaştırılmalı."}, "L0786-y-1798827298660": {"kod": "L2267", "sonuc": "Revize gerekli · Kaynağın mavi akşam ışığı kaybolmuş. Limon ve fotoğraf makinesi çıkarılmalı. Avila kitaplığın her çıta grubu kendi rafıyla karşılaştırılmalı."}, "L0797-y-1798827228928": {"kod": "L2269", "sonuc": "Revize gerekli · Öndeki Viking’in sırt çıtaları örgüye giriyor gibi görünüyor. Oturumdan ayrı alt kayıt seçilmiyor."}, "L0795-y-1798827233685": {"kod": "L2271", "sonuc": "Revize gerekli · Öndeki Viking sırtlarında oturumla alt kayıt arasındaki boşluk kaybolmuş. Her sandalyede dört ince çıtanın alt bağlantısı ayrı ayrı kontrol edilmeli."}, "L0789-y-1798827283848": {"kod": "L2273", "sonuc": "Revize gerekli · Öndeki Viking sırtlarında oturumla alt kayıt arasındaki boşluk kaybolmuş. Her sandalyede dört ince çıtanın alt bağlantısı ayrı ayrı kontrol edilmeli."}, "L0790-y-1798827287294": {"kod": "L2275", "sonuc": "Revize gerekli · Öndeki Viking sırtlarında oturumla alt kayıt arasındaki boşluk kaybolmuş. Her sandalyede dört ince çıtanın alt bağlantısı ayrı ayrı kontrol edilmeli."}, "L0057-y-1798844134015": {"kod": "L2460", "sonuc": "Altı Luna, Shizen ve dört çekmeceli kapalı Avila. Pencere storu, pembe silme ve koyu döşeme korundu. L2461 yakın planı eklendi."}, "L0065-y-1798844138711": {"kod": "L2462", "sonuc": "Altı Luna, kapalı Shizen ve dört çekmeceli Avila. Mavi duvar ve mürdüm kapı korundu. L2463 yakın planı eklendi."}, "L0068-y-1798844143345": {"kod": "L2464", "sonuc": "Dört Luna, Diamond’ın dik merkezinden ayrılan dört ayak ve kapalı Avila. İlk denemedeki çapraz birleşim düzeltildi. L2465 yakın planı eklendi."}};
 const reviews={"L2233": {"label": "Revize gerekli", "note": "Viking sırtı onaylanmadı. Dört ince çıtanın oturumun arkasından geçip alttaki ayrı yatay kayda bağlandığı bu profilde görülemiyor. Arka çaprazdan kontrol edilmeli."}, "L2234": {"label": "Sırt belirsiz", "note": "Bu yan profilde sırt çıtalarının alt uçları örtüşüyor. Dört çıtanın ayrı alt kayda bağlantısı arka çapraz açıdan doğrulanmalı."}, "L2235": {"label": "Sırt belirsiz", "note": "Bu yan profilde sırt çıtalarının alt uçları örtüşüyor. Dört çıtanın ayrı alt kayda bağlantısı arka çapraz açıdan doğrulanmalı."}, "L2236": {"label": "Sırt belirsiz", "note": "Bu yan profilde sırt çıtalarının alt uçları örtüşüyor. Dört çıtanın ayrı alt kayda bağlantısı arka çapraz açıdan doğrulanmalı."}, "L2237": {"label": "Sırt belirsiz", "note": "Bu yan profilde sırt çıtalarının alt uçları örtüşüyor. Dört çıtanın ayrı alt kayda bağlantısı arka çapraz açıdan doğrulanmalı."}, "L2265": {"label": "Revize gerekli", "note": "Kaynağın mavi akşam ışığı kaybolmuş. Limon ve fotoğraf makinesi çıkarılmalı. Avila kitaplığın her çıta grubu kendi rafıyla karşılaştırılmalı."}, "L2267": {"label": "Revize gerekli", "note": "Kaynağın mavi akşam ışığı kaybolmuş. Limon ve fotoğraf makinesi çıkarılmalı. Avila kitaplığın her çıta grubu kendi rafıyla karşılaştırılmalı."}, "L2266": {"label": "Revize gerekli", "note": "Aksesuarlar raf birleşimini gölgeliyor. Limon ve fotoğraf makinesi olmadan çıtaların rafla birleştiği noktayı göster."}, "L2268": {"label": "Revize gerekli", "note": "Aksesuarlar raf birleşimini gölgeliyor. Limon ve fotoğraf makinesi olmadan çıtaların rafla birleştiği noktayı göster."}, "L2269": {"label": "Revize gerekli", "note": "Öndeki Viking’in sırt çıtaları örgüye giriyor gibi görünüyor. Oturumdan ayrı alt kayıt seçilmiyor."}, "L2271": {"label": "Revize gerekli", "note": "Öndeki Viking sırtlarında oturumla alt kayıt arasındaki boşluk kaybolmuş. Her sandalyede dört ince çıtanın alt bağlantısı ayrı ayrı kontrol edilmeli."}, "L2273": {"label": "Revize gerekli", "note": "Öndeki Viking sırtlarında oturumla alt kayıt arasındaki boşluk kaybolmuş. Her sandalyede dört ince çıtanın alt bağlantısı ayrı ayrı kontrol edilmeli."}, "L2275": {"label": "Revize gerekli", "note": "Öndeki Viking sırtlarında oturumla alt kayıt arasındaki boşluk kaybolmuş. Her sandalyede dört ince çıtanın alt bağlantısı ayrı ayrı kontrol edilmeli."}, "L2270": {"label": "Ayrı kontrol", "note": "Ana karedeki Viking sırtı onaylanmadı. Bu açı, sırt bağlantısı veya konsolun kapalı görünümü için yeterli kanıt vermiyor."}, "L2272": {"label": "Ayrı kontrol", "note": "Ana karedeki Viking sırtı onaylanmadı. Bu açı, sırt bağlantısı veya konsolun kapalı görünümü için yeterli kanıt vermiyor."}, "L2274": {"label": "Ayrı kontrol", "note": "Ana karedeki Viking sırtı onaylanmadı. Bu açı, sırt bağlantısı veya konsolun kapalı görünümü için yeterli kanıt vermiyor."}, "L2276": {"label": "Ayrı kontrol", "note": "Ana karedeki Viking sırtı onaylanmadı. Bu açı, sırt bağlantısı veya konsolun kapalı görünümü için yeterli kanıt vermiyor."}, "L2283": {"label": "Revize gerekli", "note": "Avila 198’in sağ ön ayağındaki iç kavis katalogdan farklı. Ana karedeki niş ve geçit de bu açıda doğrulanamadı."}, "L2284": {"label": "Revize gerekli", "note": "Avila 150’de çekmecelerin altındaki ilk dikey ek görünmüyor. İkinci ek tek başına yeterli değil."}, "L2285": {"label": "Revize gerekli", "note": "Avila 150’de çekmecelerin altındaki ilk dikey ek görünmüyor. Kaynak penceredeki yağmur izleri de zayıflamış."}, "L2286": {"label": "Revize gerekli", "note": "Avila 150’de çekmecelerin altındaki ilk dikey ek görünmüyor. L2275’teki sedir ve pencere altı duvarı kaybolmuş. Oda eşleşmesi geçersiz."}};
 const review=x=>reviews[x.code];
 // Result IDs are durable even if a reviewer clears their request later.
 const sources=new Map(),retakes=new Map();
 for(const [key,result] of Object.entries(complete)){
  if(!/^[LG]\d{4}-y-\d{13}$/.test(key)||!result.kod)continue;
  const src=key.slice(0,5);
  if(!retakes.has(src))retakes.set(src,new Set());
  retakes.get(src).add(result.kod);
  sources.set(result.kod,src)
 }
 function origin(x){
  const src=sources.get(x.code)||(!x.retouch&&!retiredPhotos.has(x.roomParent)&&sources.get(x.roomParent));
  return src&&!retiredPhotos.has(src)?src:undefined
 }
 const resultView=()=>tab==='yeniden'&&params.get('talep')==='sonuc';
 const shotNames={y:labels.y,a:labels.a,sonuc:'Yeni çekim'};
 const shotFilter=()=>resultView()?'sonuc':task();
 function editionSearch(x,q){
  if(q==='yeni cekim'||q==='yeni cekimler')return !!origin(x)||!!x.setShot;
  if(q==='orijinal'||q==='orijinaller')return retakes.has(x.code);
  if(resultView()&&origin(x)&&q===fold(origin(x)))return true;
  return null
 }
 function canCompare(x){
  if(!belongs(x))return false;
  if(retakes.has(x.code))return [...retakes.get(x.code)].some(sameSection);
  const src=origin(x);
  return !!src&&sameSection(src)&&(sources.has(x.code)||sameSection(x.roomParent))
 }
 function edition(container,x){
  container.querySelector(':scope > .edition')?.remove();
  const first=retakes.has(x.code),src=origin(x);
  if(!canCompare(x))return;
  const b=document.createElement('button');
  b.type='button';b.className='edition '+(first?'isSource':'isRetake');
  b.textContent=first?'Orijinal':'Yeni çekim';
  b.title=first?'Yeni çekimle karşılaştır':'Orijinalle karşılaştır';
  b.setAttribute('aria-label',x.code+' · '+b.textContent+' · '+b.title);
  b.setAttribute('aria-haspopup','dialog');
  b.onclick=e=>{e.stopPropagation();editions(x,first?x.code:src)};
  container.append(b)
 }
 function editions(x,src){
  if($('versionCompare'))return;
  const records=new Map([...lib.items,...data].filter(belongs).map(p=>[p.code,p]));
  const available=[...sources.keys()].filter(c=>records.has(c)&&records.has(sources.get(c))).sort().reverse();
  const parent=p=>sources.has(p.code)?p.code:p.roomParent;
  const paired=available.filter(c=>sources.get(c)===src);
  if(!paired.length)return;
  const photos=[...records.values()].filter(p=>!p.retouch&&sources.has(p.roomParent));
  const newer=c=>[records.get(c),...photos.filter(p=>p.roomParent===c).sort((a,b)=>Number(!!b.closedAngle)-Number(!!a.closedAngle)||a.code.localeCompare(b.code))];
  const box=document.createElement('dialog');
  box.id='versionCompare';box.className='editions';box.setAttribute('aria-labelledby','versionTitle');
  box.innerHTML='<header><strong id="versionTitle" aria-live="polite"></strong><button type="button" aria-label="Kapat">×</button></header><div class="compareBar"><button type="button" aria-label="Önceki çekim">‹</button><span></span><button type="button" aria-label="Sonraki çekim">›</button></div><div class="pairStage"></div><div class="versionActions"></div>';
  const title=box.querySelector('strong'),stage=box.querySelector('.pairStage'),bar=box.querySelector('.versionActions'),nav=box.querySelector('.compareBar');
  const label=p=>sources.has(p.code)?'Yeni çekim':(p.closedAngle||p.desc==='Aynı mekân · Kapalı konsol')?'Kapalı':sources.has(p.roomParent)?'Ek açı':'Orijinal';
  const picks=[], panes=[];
  let right=paired.includes(parent(x))?x:records.get(paired[0]),left=records.get(src),single=null;
  const position=()=>available.indexOf(parent(right));
  const short=p=>label(p)+' · '+p.code;
  function pick(side){
   const col=document.createElement('section');
   col.innerHTML='<select></select><button type="button" class="comparePhoto"><span role="status"></span></button>';
   const sel=col.querySelector('select'),frame=col.querySelector('button');
   sel.setAttribute('aria-label',side?'Sağdaki fotoğraf':'Soldaki fotoğraf');
   sel.onchange=()=>{
    const p=records.get(sel.value);
    if(!side)left=p;
    else{
     const coupled=left.code===origin(right);
     right=p;
     if(coupled)left=records.get(origin(p))
    }
    single=null;render()
   };
   frame.onclick=()=>{single=single?null:side?right:left;render()};
   picks.push(sel);panes.push(col);stage.append(col);
  }
  function menu(sel,side){
   const group=(caption,list)=>{
    const opt=document.createElement('optgroup');opt.label=caption;
    for(const p of list){
     const o=document.createElement('option');
     o.value=p.code;o.textContent=short(p)+' · '+p.title;opt.append(o)
    }
    if(opt.children.length)sel.append(opt)
   };
   const own=available.filter(c=>sources.get(c)===origin(right));
   const others=available.filter(c=>!own.includes(c));
   sel.replaceChildren();
   group('Aynı talep',[...(side?[]:[records.get(origin(right))]),...own.flatMap(newer)]);
   group('Diğer yeni çekimler',others.map(c=>records.get(c)));
   group('Diğer açılar',others.flatMap(c=>newer(c).slice(1)));
   if(!side)group('Diğer orijinaller',[...new Set(others.map(c=>sources.get(c)))].map(c=>records.get(c)));
   sel.value=side?right.code:left.code
  }
  function display(col,p){
   const frame=col.querySelector('button'),status=frame.querySelector('span');
   frame.setAttribute('aria-label',short(p)+(single?' · Yan yana göster':' · Büyüt'));
   if(frame.dataset.id===p.code)return;
   frame.dataset.id=p.code;
   frame.querySelector('img')?.remove();
   const img=document.createElement('img');
   img.alt=p.title+' · '+p.code;
   status.textContent='Yükleniyor…';status.hidden=false;
   img.onload=()=>{if(img.isConnected)status.hidden=true};
   img.onerror=()=>{
    if(!img.isConnected)return;
    if(p.src&&img.src!==new URL(p.src,location.href).href){img.src=p.src;return}
    status.textContent='Görsel açılamadı.'
   };
   frame.append(img);img.src=p.asset?.url||p.src
  }
  function render(){
   const code=origin(right),main=parent(right);
   title.textContent=single?short(single):'Karşılaştır';
   nav.querySelector('span').textContent=(position()+1)+' / '+available.length+' · '+records.get(main).title;
   box.classList.toggle('pairSingle',!!single);
   panes[1].hidden=!!single;
   if(single){
    panes[1].querySelector('img')?.remove();delete panes[1].querySelector('button').dataset.id;
    display(panes[0],single)
   }else{
    menu(picks[0],0);menu(picks[1],1);
    display(panes[0],left);display(panes[1],right)
   }
   bar.replaceChildren();
   const add=(caption,id,pressed,fn)=>{
    const b=document.createElement('button');b.type='button';b.textContent=caption;
    if(id)b.dataset.code=id;
    b.setAttribute('aria-pressed',String(pressed));b.onclick=fn;bar.append(b)
   };
   add('Yan yana',null,!single,()=>{single=null;render()});
   const set=available.filter(c=>sources.get(c)===code).flatMap(newer);
   for(const p of [records.get(code),...set]){
    add(short(p),p.code,single===p,()=>{if(p.code!==code)right=p;single=p;render()})
   }
   if(!single&&left.code!==code)add('Orijinale dön',null,false,()=>{left=records.get(code);render()});
   const warning=box.querySelector('.vikingReview');
   const ids=[...new Set((single?[single]:[left,right]).filter(review).map(p=>p.code))];
   if(ids.length){
    const msg=warning||document.createElement('p');msg.className='vikingReview';msg.textContent=ids.map(id=>id+' · '+reviews[id].label+' · '+reviews[id].note).join(' ');
    if(!warning)bar.before(msg)
   }else warning?.remove();
   const current=bar.querySelector('[aria-pressed=true]');
   if(current)current.scrollIntoView({block:'nearest',inline:'nearest'})
  }
  function move(step){
   const code=available[(position()+step+available.length)%available.length];
   right=records.get(code);left=records.get(origin(right));single=null;render()
  }
  pick(0);pick(1);
  const [prev,next]=nav.querySelectorAll('button');prev.onclick=()=>move(-1);next.onclick=()=>move(1);
  prev.disabled=next.disabled=available.length===1;
  box.querySelector('header button').onclick=()=>box.close();
  box.onclose=()=>box.remove();
  box.onkeydown=e=>{
   e.stopPropagation();
   if(e.target.tagName!=='SELECT'&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();move(e.key==='ArrowLeft'?-1:1)}
  };
  let touch,swiped=false;
  stage.addEventListener('click',e=>{if(swiped){e.stopPropagation();swiped=false}},true);
  stage.ontouchstart=e=>{touch=e.touches.length===1&&e.target.tagName!=='SELECT'?e.touches[0]:null;swiped=false};
  stage.ontouchend=e=>{
   if(!touch||e.touches.length)return;
   const end=e.changedTouches[0],dx=end.clientX-touch.clientX;
   if(Math.abs(dx)>Math.max(44,1.5*Math.abs(end.clientY-touch.clientY))){swiped=true;move(dx>0?-1:1)}
   touch=null
  };
  document.body.append(box);box.showModal();render()
 }
 const catalog={"https://so-mass.com/products/avila-shizen-yasam-alani-takimi-citali-kitaplik-150-cm-tv-unitesi-koyu-mese": "Avila & Shizen Yaşam Alanı Takımı - Çıtalı Kitaplık, 150 cm TV Ünitesi | Koyu Meşe", "https://so-mass.com/products/avila-shizen-yasam-alani-takimi-citali-kitaplik-150-cm-tv-unitesi-naturel-mese": "Avila & Shizen Yaşam Alanı Takımı - Çıtalı Kitaplık, 150 cm TV Ünitesi | Natürel Meşe", "https://so-mass.com/products/avila-shizen-yasam-alani-takimi-citali-kitaplik-180-cm-tv-unitesi-koyu-mese": "Avila & Shizen Yaşam Alanı Takımı - Çıtalı Kitaplık, 180 cm TV Ünitesi | Koyu Meşe", "https://so-mass.com/products/avila-shizen-yasam-alani-takimi-citali-kitaplik-180-cm-tv-unitesi-naturel-mese": "Avila & Shizen Yaşam Alanı Takımı - Çıtalı Kitaplık, 180 cm TV Ünitesi | Natürel Meşe", "https://so-mass.com/products/avila-shizen-yasam-alani-takimi-duz-kitaplik-150-cm-tv-unitesi-koyu-mese": "Avila & Shizen Yaşam Alanı Takımı - Düz Kitaplık, 150 cm TV Ünitesi | Koyu Meşe", "https://so-mass.com/products/avila-shizen-yasam-alani-takimi-duz-kitaplik-150-cm-tv-unitesi-naturel-mese": "Avila & Shizen Yaşam Alanı Takımı - Düz Kitaplık, 150 cm TV Ünitesi | Natürel Meşe", "https://so-mass.com/products/avila-shizen-yasam-alani-takimi-duz-kitaplik-180-cm-tv-unitesi-koyu-mese": "Avila & Shizen Yaşam Alanı Takımı - Düz Kitaplık, 180 cm TV Ünitesi | Koyu Meşe", "https://so-mass.com/products/avila-shizen-yasam-alani-takimi-duz-kitaplik-180-cm-tv-unitesi-naturel-mese": "Avila & Shizen Yaşam Alanı Takımı - Düz Kitaplık, 180 cm TV Ünitesi | Natürel Meşe", "https://so-mass.com/products/avila-berjer-koyu-mese": "Avila Berjer | Koyu Meşe", "https://so-mass.com/products/avila-berjer-naturel-mese": "Avila Berjer | Natürel Meşe", "https://so-mass.com/products/avila-citali-kitaplik-koyu-mese": "Avila Çıtalı Kitaplık | Koyu Meşe", "https://so-mass.com/products/avila-citali-kitaplik-naturel-mese": "Avila Çıtalı Kitaplık | Natürel Meşe", "https://so-mass.com/products/avila-duz-kitaplik-koyu-mese": "Avila Düz Kitaplık | Koyu Meşe", "https://so-mass.com/products/avila-duz-kitaplik-naturel-mese": "Avila Düz Kitaplık | Natürel Meşe", "https://so-mass.com/products/avila-genis-konsol-198-cm-koyu-mese": "Avila Geniş Konsol - 198 cm | Koyu Meşe", "https://so-mass.com/products/avila-genis-konsol-198-cm-naturel-mese": "Avila Geniş Konsol - 198 cm | Natürel Meşe", "https://so-mass.com/products/avila-konsol-150-cm-koyu-mese": "Avila Konsol - 150 cm | Koyu Meşe", "https://so-mass.com/products/avila-konsol-150-cm-naturel-mese": "Avila Konsol - 150 cm | Natürel Meşe", "https://so-mass.com/products/avila-tv-unitesi-150-cm-koyu-mese": "Avila TV Ünitesi - 150 cm | Koyu Meşe", "https://so-mass.com/products/avila-tv-unitesi-150-cm-naturel-mese": "Avila TV Ünitesi - 150 cm | Natürel Meşe", "https://so-mass.com/products/avila-tv-unitesi-150-cm-siyah-mese": "Avila TV Ünitesi - 150 cm | Siyah Meşe", "https://so-mass.com/products/avila-tv-unitesi-180-cm-koyu-mese": "Avila TV Ünitesi - 180 cm | Koyu Meşe", "https://so-mass.com/products/avila-tv-unitesi-180-cm-naturel-mese": "Avila TV Ünitesi - 180 cm | Natürel Meşe", "https://so-mass.com/products/avila-tv-unitesi-180-cm-siyah-mese": "Avila TV Ünitesi - 180 cm | Siyah Meşe", "https://so-mass.com/products/azora-berjer-koyu-mese": "Azora Berjer | Koyu Meşe", "https://so-mass.com/products/azora-berjer-naturel-mese": "Azora Berjer | Natürel Meşe", "https://so-mass.com/products/baylor-camli-kahve-masasi-90-koyu-mese": "Baylor Camlı Kahve Masası ⌀90 | Koyu Meşe", "https://so-mass.com/products/baylor-camli-kahve-masasi-90-naturel-mese": "Baylor Camlı Kahve Masası ⌀90 | Natürel Meşe", "https://so-mass.com/products/breeze-askilik-bordo-mor": "Breeze Askılık | Bordo/Mor", "https://so-mass.com/products/breeze-askilik-cimento-gri": "Breeze Askılık | Çimento Gri", "https://so-mass.com/products/breeze-askilik-koyu-mese": "Breeze Askılık | Koyu Meşe", "https://so-mass.com/products/breeze-askilik-naturel-mese": "Breeze Askılık | Natürel Meşe", "https://so-mass.com/products/breeze-askilik-orta-koyu-yesil": "Breeze Askılık | Orta Koyu Yeşil", "https://so-mass.com/products/breeze-askilik-orta-pembe-kirmizi": "Breeze Askılık | Orta Pembe/Kırmızı", "https://so-mass.com/products/breeze-askilik-soluk-yesil": "Breeze Askılık | Soluk Yeşil", "https://so-mass.com/products/breeze-askilik-turkuaz": "Breeze Askılık | Turkuaz", "https://so-mass.com/products/breeze-kitaplik-naturel-mese": "Breeze Kitaplık | Natürel Meşe", "https://so-mass.com/products/breeze-kitaplik-siyah": "Breeze Kitaplık | Siyah Meşe", "https://so-mass.com/products/breeze-rafli-unite-naturel-mese": "Breeze Raflı Ünite | Natürel Meşe", "https://so-mass.com/products/breeze-rafli-unite-siyah": "Breeze Raflı Ünite | Siyah Meşe", "https://so-mass.com/products/breeze-tv-konsol-unitesi-koyu-mese": "Breeze TV ve Konsol Ünitesi | Koyu Meşe", "https://so-mass.com/products/breeze-tv-konsol-unitesi-naturel-mese": "Breeze TV ve Konsol Ünitesi | Natürel Meşe", "https://so-mass.com/products/capella-ayna-naturel-mese": "Capella Ayna | Natürel Meşe", "https://so-mass.com/products/capella-ayna-siyah-mese": "Capella Ayna | Siyah Meşe", "https://so-mass.com/products/curve-raf-45-cm-cimento-gri": "Curve Raf - 45 cm | Çimento Gri", "https://so-mass.com/products/curve-raf-45-cm-koyu-mese": "Curve Raf - 45 cm | Koyu Meşe", "https://so-mass.com/products/curve-raf-45-cm-naturel-mese": "Curve Raf - 45 cm | Natürel Meşe", "https://so-mass.com/products/curve-raf-45-cm-turkuaz": "Curve Raf - 45 cm | Turkuaz", "https://so-mass.com/products/curve-raf-75-cm-cimento-gri": "Curve Raf - 75 cm | Çimento Gri", "https://so-mass.com/products/curve-raf-75-cm-koyu-mese": "Curve Raf - 75 cm | Koyu Meşe", "https://so-mass.com/products/curve-raf-75-cm-limon-sari": "Curve Raf - 75 cm | Limon Sarı", "https://so-mass.com/products/curve-raf-75-cm-naturel-mese": "Curve Raf - 75 cm | Natürel Meşe", "https://so-mass.com/products/curve-raf-75-cm-orta-koyu-yesil": "Curve Raf - 75 cm | Orta Koyu Yeşil", "https://so-mass.com/products/curve-raf-75-cm-soluk-yesil": "Curve Raf - 75 cm | Soluk Yeşil", "https://so-mass.com/products/cut-out-genis-konsol-koyu-mese": "Cut Out Geniş Konsol | Koyu Meşe", "https://so-mass.com/products/cut-out-genis-konsol-naturel-mese": "Cut Out Geniş Konsol | Natürel Meşe", "https://so-mass.com/products/cut-out-konsol-koyu-mese": "Cut Out Konsol | Koyu Meşe", "https://so-mass.com/products/cut-out-konsol-naturel-mese": "Cut Out Konsol | Natürel Meşe", "https://so-mass.com/products/diamond-ilaveli-180-cm-yemek-odasi-takimi-6-viking-dosemeli-sandalye-avila-genis-konsol-koyu-mese": "Diamond İlaveli 180 cm Yemek Odası Takımı - 6 Viking Döşemeli Sandalye, Avila Geniş Konsol | Koyu Meşe", "https://so-mass.com/products/diamond-ilaveli-180-cm-yemek-odasi-takimi-6-viking-dosemeli-sandalye-avila-genis-konsol-naturel-mese": "Diamond İlaveli 180 cm Yemek Odası Takımı - 6 Viking Döşemeli Sandalye, Avila Geniş Konsol | Natürel Meşe", "https://so-mass.com/products/diamond-ilaveli-180-cm-yemek-odasi-takimi-6-viking-dosemeli-sandalye-avila-konsol-koyu-mese": "Diamond İlaveli 180 cm Yemek Odası Takımı - 6 Viking Döşemeli Sandalye, Avila Konsol | Koyu Meşe", "https://so-mass.com/products/diamond-ilaveli-180-cm-yemek-odasi-takimi-6-viking-dosemeli-sandalye-avila-konsol-naturel-mese": "Diamond İlaveli 180 cm Yemek Odası Takımı - 6 Viking Döşemeli Sandalye, Avila Konsol | Natürel Meşe", "https://so-mass.com/products/diamond-ilaveli-192-cm-yemek-odasi-takimi-8-viking-dosemeli-sandalye-avila-genis-konsol-koyu-mese": "Diamond İlaveli 192 cm Yemek Odası Takımı - 8 Viking Döşemeli Sandalye, Avila Geniş Konsol | Koyu Meşe", "https://so-mass.com/products/diamond-ilaveli-192-cm-yemek-odasi-takimi-8-viking-dosemeli-sandalye-avila-genis-konsol-naturel-mese": "Diamond İlaveli 192 cm Yemek Odası Takımı - 8 Viking Döşemeli Sandalye, Avila Geniş Konsol | Natürel Meşe", "https://so-mass.com/products/diamond-ilaveli-192-cm-yemek-odasi-takimi-8-viking-dosemeli-sandalye-avila-konsol-koyu-mese": "Diamond İlaveli 192 cm Yemek Odası Takımı - 8 Viking Döşemeli Sandalye, Avila Konsol | Koyu Meşe", "https://so-mass.com/products/diamond-ilaveli-192-cm-yemek-odasi-takimi-8-viking-dosemeli-sandalye-avila-konsol-naturel-mese": "Diamond İlaveli 192 cm Yemek Odası Takımı - 8 Viking Döşemeli Sandalye, Avila Konsol | Natürel Meşe", "https://so-mass.com/products/diamond-ilaveli-yemek-masasi-180-cm-koyu-mese": "Diamond İlaveli Yemek Masası - 180 cm | Koyu Meşe", "https://so-mass.com/products/diamond-ilaveli-yemek-masasi-180-cm-naturel-mese": "Diamond İlaveli Yemek Masası - 180 cm | Natürel Meşe", "https://so-mass.com/products/diamond-ilaveli-yemek-masasi-192-cm-koyu-mese": "Diamond İlaveli Yemek Masası - 192 cm | Koyu Meşe", "https://so-mass.com/products/diamond-ilaveli-yemek-masasi-192-cm-naturel-mese": "Diamond İlaveli Yemek Masası - 192 cm | Natürel Meşe", "https://so-mass.com/products/diamond-sabit-yemek-masasi-180-cm-koyu-mese": "Diamond Sabit Yemek Masası - 180 cm | Koyu Meşe", "https://so-mass.com/products/diamond-sabit-yemek-masasi-180-cm-naturel-mese": "Diamond Sabit Yemek Masası - 180 cm | Natürel Meşe", "https://so-mass.com/products/diamond-yemek-masasi-takimi-192-cm-8-ruben-sandalye-koyu-mese": "Diamond Yemek Masası Takımı 192 cm - 8 Ruben Sandalye | Koyu Meşe", "https://so-mass.com/products/diamond-yemek-masasi-takimi-192-cm-8-ruben-sandalye-naturel-mese": "Diamond Yemek Masası Takımı 192 cm - 8 Ruben Sandalye | Natürel Meşe", "https://so-mass.com/products/diamond-yuvarlak-sabit-yemek-masasi-120-cm-koyu-mese": "Diamond Yuvarlak Sabit Yemek Masası - 120 cm | Koyu Meşe", "https://so-mass.com/products/diamond-yuvarlak-sabit-yemek-masasi-120-cm-naturel-mese": "Diamond Yuvarlak Sabit Yemek Masası - 120 cm | Natürel Meşe", "https://so-mass.com/products/diamond-yuvarlak-yemek-odasi-takimi-4-ruben-sandalye-avila-genis-konsol-koyu-mese": "Diamond Yuvarlak Yemek Odası Takımı - 4 Ruben Sandalye, Avila Geniş Konsol | Koyu Meşe", "https://so-mass.com/products/diamond-yuvarlak-yemek-odasi-takimi-4-ruben-sandalye-avila-genis-konsol-naturel-mese": "Diamond Yuvarlak Yemek Odası Takımı - 4 Ruben Sandalye, Avila Geniş Konsol | Natürel Meşe", "https://so-mass.com/products/diamond-yuvarlak-yemek-odasi-takimi-4-ruben-sandalye-avila-konsol-koyu-mese": "Diamond Yuvarlak Yemek Odası Takımı - 4 Ruben Sandalye, Avila Konsol | Koyu Meşe", "https://so-mass.com/products/diamond-yuvarlak-yemek-odasi-takimi-4-ruben-sandalye-avila-konsol-naturel-mese": "Diamond Yuvarlak Yemek Odası Takımı - 4 Ruben Sandalye, Avila Konsol | Natürel Meşe", "https://so-mass.com/products/fluted-konsol-160-cm-koyu-mese": "Fluted Konsol 160 cm | Koyu Meşe", "https://so-mass.com/products/fluted-konsol-160-cm-naturel-mese": "Fluted Konsol 160 cm | Natürel Meşe", "https://so-mass.com/products/folde-katlanir-masa-naturel-mese": "Folde Katlanır Masa | Natürel Meşe", "https://so-mass.com/products/henlow-160-cm-yemek-odasi-takimi-4-ligna-sandalye-avila-genis-konsol-koyu-mese": "Henlow 160 cm Yemek Odası Takımı - 4 Ligna Sandalye, Avila Geniş Konsol | Koyu Meşe", "https://so-mass.com/products/henlow-160-cm-yemek-odasi-takimi-4-ligna-sandalye-avila-genis-konsol-naturel-mese": "Henlow 160 cm Yemek Odası Takımı - 4 Ligna Sandalye, Avila Geniş Konsol | Natürel Meşe", "https://so-mass.com/products/henlow-160-cm-yemek-odasi-takimi-4-ligna-sandalye-avila-konsol-koyu-mese": "Henlow 160 cm Yemek Odası Takımı - 4 Ligna Sandalye, Avila Konsol | Koyu Meşe", "https://so-mass.com/products/henlow-160-cm-yemek-odasi-takimi-4-ligna-sandalye-avila-konsol-naturel-mese": "Henlow 160 cm Yemek Odası Takımı - 4 Ligna Sandalye, Avila Konsol | Natürel Meşe", "https://so-mass.com/products/henlow-ilaveli-yemek-masasi-145-185-cm-koyu-mese": "Henlow İlaveli Yemek Masası 145-185 cm | Koyu Meşe", "https://so-mass.com/products/henlow-ilaveli-yemek-masasi-145-185-cm-naturel-mese": "Henlow İlaveli Yemek Masası 145-185 cm | Natürel Meşe", "https://so-mass.com/products/henlow-ilaveli-yemek-masasi-180-235-cm-koyu-mese": "Henlow İlaveli Yemek Masası 180-235 cm | Koyu Meşe", "https://so-mass.com/products/henlow-ilaveli-yemek-masasi-180-235-cm-naturel-mese": "Henlow İlaveli Yemek Masası 180-235 cm | Natürel Meşe", "https://so-mass.com/products/henlow-ilaveli-yemek-odasi-takimi-6-ligna-sandalye-avila-genis-konsol-koyu-mese": "Henlow İlaveli Yemek Odası Takımı - 6 Ligna Sandalye, Avila Geniş Konsol | Koyu Meşe", "https://so-mass.com/products/henlow-ilaveli-yemek-odasi-takimi-6-ligna-sandalye-avila-genis-konsol-naturel-mese": "Henlow İlaveli Yemek Odası Takımı - 6 Ligna Sandalye, Avila Geniş Konsol | Natürel Meşe", "https://so-mass.com/products/henlow-ilaveli-yemek-odasi-takimi-6-ligna-sandalye-avila-konsol-koyu-mese": "Henlow İlaveli Yemek Odası Takımı - 6 Ligna Sandalye, Avila Konsol | Koyu Meşe", "https://so-mass.com/products/henlow-ilaveli-yemek-odasi-takimi-6-ligna-sandalye-avila-konsol-naturel-mese": "Henlow İlaveli Yemek Odası Takımı - 6 Ligna Sandalye, Avila Konsol | Natürel Meşe", "https://so-mass.com/products/henlow-oval-yemek-masasi-200-cm-koyu-mese": "Henlow Oval Yemek Masası 200 cm | Koyu Meşe", "https://so-mass.com/products/henlow-oval-yemek-masasi-200-cm-naturel-mese": "Henlow Oval Yemek Masası 200 cm | Natürel Meşe", "https://so-mass.com/products/henlow-sabit-dikdortgen-yemek-masasi-160-cm-koyu-mese": "Henlow Sabit Dikdörtgen Yemek Masası 160 cm | Koyu Meşe", "https://so-mass.com/products/henlow-sabit-dikdortgen-yemek-masasi-160-cm-naturel-mese": "Henlow Sabit Dikdörtgen Yemek Masası 160 cm | Natürel Meşe", "https://so-mass.com/products/henlow-sabit-kare-yemek-masasi-90-cm-koyu-mese": "Henlow Sabit Kare Yemek Masası 90 cm | Koyu Meşe", "https://so-mass.com/products/henlow-sabit-kare-yemek-masasi-90-cm-naturel-mese": "Henlow Sabit Kare Yemek Masası 90 cm | Natürel Meşe", "https://so-mass.com/products/hiera-5-cekmeceli-sifonyer-koyu-mese": "Hiera 5 Çekmeceli Şifonyer | Koyu Meşe", "https://so-mass.com/products/hiera-6-cekmeceli-sifonyer-koyu-mese": "Hiera 6 Çekmeceli Şifonyer | Koyu Meşe", "https://so-mass.com/products/hiera-ayna-koyu-mese": "Hiera Ayna | Koyu Meşe", "https://so-mass.com/products/hiera-karyola-komodin-takimi-160x200-cm-koyu-mese": "Hiera Karyola & Komodin Takımı - 160x200 cm | Koyu Meşe", "https://so-mass.com/products/hiera-karyola-koyu-mese": "Hiera Karyola | Koyu Meşe | 160x200 cm", "https://so-mass.com/products/hiera-komodin-koyu-mese": "Hiera Komodin | Koyu Meşe", "https://so-mass.com/products/hiera-yatak-odasi-takimi-160x200-cm-4-parca-koyu-mese": "Hiera Yatak Odası Takımı - 160x200 cm, 4 Parça | Koyu Meşe", "https://so-mass.com/products/hiera-yatak-odasi-takimi-160x200-cm-6-parca-koyu-mese": "Hiera Yatak Odası Takımı - 160x200 cm, 6 Parça | Koyu Meşe", "https://so-mass.com/products/laodikya-kanepe-sehpa-beyaz": "Laodikya Kanepe Sehpa | Beyaz", "https://so-mass.com/products/laodikya-kanepe-sehpa-koyu-mese": "Laodikya Kanepe Sehpa | Koyu Meşe", "https://so-mass.com/products/laodikya-kanepe-sehpa-naturel-mese": "Laodikya Kanepe Sehpa | Natürel Meşe", "https://so-mass.com/products/laodikya-zigon-sehpa-koyu-mese": "Laodikya Zigon Sehpa | Koyu Meşe", "https://so-mass.com/products/laodikya-zigon-sehpa-naturel-mese": "Laodikya Zigon Sehpa | Natürel Meşe", "https://so-mass.com/products/ligna-sandalye-koyu-mese": "Ligna Sandalye | Koyu Meşe", "https://so-mass.com/products/ligna-sandalye-naturel-mese": "Ligna Sandalye | Natürel Meşe", "https://so-mass.com/products/linea-orta-sehpa-koyu-mese": "Linea Orta Sehpa | Koyu Meşe", "https://so-mass.com/products/linea-orta-sehpa-naturel-mese": "Linea Orta Sehpa | Natürel Meşe", "https://so-mass.com/products/luma-yun-ve-jut-karisimli-el-dokuma-hali-gri-krem": "Luma - Yün ve Jüt Karışımlı El Dokuma Halı | Gri Krem", "https://so-mass.com/products/luma-yun-ve-jut-karisimli-el-dokuma-hali-naturel-krem": "Luma - Yün ve Jüt Karışımlı El Dokuma Halı | Natürel Krem", "https://so-mass.com/products/luna-sandalye-koyu-mese": "Luna Sandalye | Koyu Meşe", "https://so-mass.com/products/luna-sandalye-naturel-mese": "Luna Sandalye | Natürel Meşe", "https://so-mass.com/products/moby-calisma-masasi-naturel-mese": "Moby Çalışma Masası | Natürel Meşe", "https://so-mass.com/products/moby-calisma-masasi-naturel-mese-siyah-linolyum": "Moby Çalışma Masası | Natürel Meşe | Siyah Linolyum", "https://so-mass.com/products/moby-calisma-masasi-naturel-mese-yesil-linolyum": "Moby Çalışma Masası | Natürel Meşe | Yeşil Linolyum", "https://so-mass.com/products/modesto-2-cekmeceli-komodin-koyu-mese": "Modesto 2 Çekmeceli Komodin | Koyu Meşe", "https://so-mass.com/products/modesto-2-cekmeceli-komodin-naturel-mese": "Modesto 2 Çekmeceli Komodin | Natürel Meşe", "https://so-mass.com/products/modesto-4-cekmeceli-sifonyer-koyu-mese": "Modesto 4 Çekmeceli Şifonyer | Koyu Meşe", "https://so-mass.com/products/modesto-4-cekmeceli-sifonyer-naturel-mese": "Modesto 4 Çekmeceli Şifonyer | Natürel Meşe", "https://so-mass.com/products/modesto-5-cekmeceli-sifonyer-koyu-mese": "Modesto 5 Çekmeceli Şifonyer | Koyu Meşe", "https://so-mass.com/products/modesto-5-cekmeceli-sifonyer-naturel-mese": "Modesto 5 Çekmeceli Şifonyer | Natürel Meşe", "https://so-mass.com/products/modesto-boy-aynasi-koyu-mese": "Modesto Boy Aynası | Koyu Meşe", "https://so-mass.com/products/modesto-boy-aynasi-naturel-mese": "Modesto Boy Aynası | Natürel Meşe", "https://so-mass.com/products/modesto-dosemeli-bank-koyu-mese": "Modesto Döşemeli Bank | Koyu Meşe", "https://so-mass.com/products/modesto-dosemeli-bank-naturel-mese": "Modesto Döşemeli Bank | Natürel Meşe", "https://so-mass.com/products/modesto-dosemeli-karyola-naturel-mese": "Modesto Döşemeli Karyola | Natürel Meşe | 160x200 cm", "https://so-mass.com/products/modesto-makyaj-masasi-puf-koyu-mese": "Modesto Makyaj Masası & Puf | Koyu Meşe", "https://so-mass.com/products/modesto-makyaj-masasi-puf-naturel-mese": "Modesto Makyaj Masası & Puf | Natürel Meşe", "https://so-mass.com/products/modesto-parmaklikli-karyola-komodin-takimi-160x200-cm-koyu-mese": "Modesto Parmaklıklı Karyola & Komodin Takımı - 160x200 cm | Koyu Meşe", "https://so-mass.com/products/modesto-parmaklikli-karyola-komodin-takimi-160x200-cm-naturel-mese": "Modesto Parmaklıklı Karyola & Komodin Takımı - 160x200 cm | Natürel Meşe", "https://so-mass.com/products/modesto-parmaklikli-karyola-koyu-mese-120x200-cm": "Modesto Parmaklıklı Karyola | Koyu Meşe | 120x200 cm", "https://so-mass.com/products/modesto-parmaklikli-karyola-koyu-mese-140x200-cm": "Modesto Parmaklıklı Karyola | Koyu Meşe | 140x200 cm", "https://so-mass.com/products/modesto-parmaklikli-karyola-koyu-mese-160x200-cm": "Modesto Parmaklıklı Karyola | Koyu Meşe | 160x200 cm", "https://so-mass.com/products/modesto-parmaklikli-karyola-koyu-mese-180x200-cm": "Modesto Parmaklıklı Karyola | Koyu Meşe | 180x200 cm", "https://so-mass.com/products/modesto-parmaklikli-karyola-koyu-mese-200x200-cm": "Modesto Parmaklıklı Karyola | Koyu Meşe | 200x200 cm", "https://so-mass.com/products/modesto-parmaklikli-karyola-koyu-mese-90x190-cm": "Modesto Parmaklıklı Karyola | Koyu Meşe | 90x190 cm", "https://so-mass.com/products/modesto-parmaklikli-karyola-naturel-mese-120x200-cm": "Modesto Parmaklıklı Karyola | Natürel Meşe | 120x200 cm", "https://so-mass.com/products/modesto-parmaklikli-karyola-naturel-mese-140x200-cm": "Modesto Parmaklıklı Karyola | Natürel Meşe | 140x200 cm", "https://so-mass.com/products/modesto-parmaklikli-karyola-naturel-mese-160x200-cm": "Modesto Parmaklıklı Karyola | Natürel Meşe | 160x200 cm", "https://so-mass.com/products/modesto-parmaklikli-karyola-naturel-mese-180x200-cm": "Modesto Parmaklıklı Karyola | Natürel Meşe | 180x200 cm", "https://so-mass.com/products/modesto-parmaklikli-karyola-naturel-mese-200x200-cm": "Modesto Parmaklıklı Karyola | Natürel Meşe | 200x200 cm", "https://so-mass.com/products/modesto-parmaklikli-karyola-naturel-mese-90x190-cm": "Modesto Parmaklıklı Karyola | Natürel Meşe | 90x190 cm", "https://so-mass.com/products/modesto-parmaklikli-yatak-odasi-takimi-160x200-cm-4-parca-koyu-mese": "Modesto Parmaklıklı Yatak Odası Takımı - 160x200 cm, 4 Parça | Koyu Meşe", "https://so-mass.com/products/modesto-parmaklikli-yatak-odasi-takimi-160x200-cm-4-parca-naturel-mese": "Modesto Parmaklıklı Yatak Odası Takımı - 160x200 cm, 4 Parça | Natürel Meşe", "https://so-mass.com/products/modesto-parmaklikli-yatak-odasi-takimi-160x200-cm-5-parca-koyu-mese": "Modesto Parmaklıklı Yatak Odası Takımı - 160x200 cm, 5 Parça | Koyu Meşe", "https://so-mass.com/products/modesto-parmaklikli-yatak-odasi-takimi-160x200-cm-5-parca-naturel-mese": "Modesto Parmaklıklı Yatak Odası Takımı - 160x200 cm, 5 Parça | Natürel Meşe", "https://so-mass.com/products/modesto-parmaklikli-yatak-odasi-takimi-160x200-cm-6-parca-koyu-mese": "Modesto Parmaklıklı Yatak Odası Takımı - 160x200 cm, 6 Parça | Koyu Meşe", "https://so-mass.com/products/modesto-parmaklikli-yatak-odasi-takimi-160x200-cm-6-parca-naturel-mese": "Modesto Parmaklıklı Yatak Odası Takımı - 160x200 cm, 6 Parça | Natürel Meşe", "https://so-mass.com/products/modesto-parmaklikli-yatak-odasi-takimi-160x200-cm-8-parca-koyu-mese": "Modesto Parmaklıklı Yatak Odası Takımı - 160x200 cm, 8 Parça | Koyu Meşe", "https://so-mass.com/products/modesto-parmaklikli-yatak-odasi-takimi-160x200-cm-8-parca-naturel-mese": "Modesto Parmaklıklı Yatak Odası Takımı - 160x200 cm, 8 Parça | Natürel Meşe", "https://so-mass.com/products/modesto-tek-cekmeceli-komodin-koyu-mese": "Modesto Tek Çekmeceli Komodin | Koyu Meşe", "https://so-mass.com/products/modesto-tek-cekmeceli-komodin-naturel-mese": "Modesto Tek Çekmeceli Komodin | Natürel Meşe", "https://so-mass.com/products/moris-buyuk-bank-koyu-mese": "Moris Büyük Bank 40x150 cm | Koyu Meşe", "https://so-mass.com/products/moris-buyuk-bank-naturel-mese": "Moris Büyük Bank 40x150 cm | Natürel Meşe", "https://so-mass.com/products/moris-sabit-buyuk-yemek-masasi-koyu-mese": "Moris Büyük Sabit Yemek Masası 90x200 cm | Koyu Meşe", "https://so-mass.com/products/moris-sabit-buyuk-yemek-masasi-naturel-mese": "Moris Büyük Sabit Yemek Masası 90x200 cm | Natürel Meşe", "https://so-mass.com/products/moris-kucuk-bank-koyu-mese": "Moris Küçük Bank 40x110 cm | Koyu Meşe", "https://so-mass.com/products/moris-kucuk-bank-naturel-mese": "Moris Küçük Bank 40x110 cm | Natürel Meşe", "https://so-mass.com/products/moris-sabit-kucuk-yemek-masasi-koyu-mese": "Moris Küçük Sabit Yemek Masası 90x160 cm | Koyu Meşe", "https://so-mass.com/products/moris-sabit-kucuk-yemek-masasi-naturel-mese": "Moris Küçük Sabit Yemek Masası 90x160 cm | Natürel Meşe", "https://so-mass.com/products/moris-yemek-masasi-takimi-4-ligna-sandalye-bank-koyu-mese": "Moris Yemek Masası Takımı - 4 Ligna Sandalye + Bank | Koyu Meşe", "https://so-mass.com/products/moris-yemek-masasi-takimi-4-ligna-sandalye-bank-naturel-mese": "Moris Yemek Masası Takımı - 4 Ligna Sandalye + Bank | Natürel Meşe", "https://so-mass.com/products/moris-yemek-odasi-takimi-6-viking-ip-orgulu-sandalye-avila-genis-konsol-koyu-mese": "Moris Yemek Odası Takımı - 6 Viking İp Örgülü Sandalye, Avila Geniş Konsol | Koyu Meşe", "https://so-mass.com/products/moris-yemek-odasi-takimi-6-viking-ip-orgulu-sandalye-avila-genis-konsol-naturel-mese": "Moris Yemek Odası Takımı - 6 Viking İp Örgülü Sandalye, Avila Geniş Konsol | Natürel Meşe", "https://so-mass.com/products/moris-yemek-odasi-takimi-6-viking-ip-orgulu-sandalye-avila-konsol-koyu-mese": "Moris Yemek Odası Takımı - 6 Viking İp Örgülü Sandalye, Avila Konsol | Koyu Meşe", "https://so-mass.com/products/moris-yemek-odasi-takimi-6-viking-ip-orgulu-sandalye-avila-konsol-naturel-mese": "Moris Yemek Odası Takımı - 6 Viking İp Örgülü Sandalye, Avila Konsol | Natürel Meşe", "https://so-mass.com/products/noah-2-cekmeceli-komodin-koyu-mese": "Noah 2 Çekmeceli Komodin | Koyu Meşe", "https://so-mass.com/products/noah-2-cekmeceli-komodin-naturel-mese": "Noah 2 Çekmeceli Komodin | Natürel Meşe", "https://so-mass.com/products/noah-2-kapakli-gardirop-koyu-mese": "Noah 2 Kapaklı Gardırop | Koyu Meşe", "https://so-mass.com/products/noah-2-kapakli-gardirop-naturel-mese": "Noah 2 Kapaklı Gardırop | Natürel Meşe", "https://so-mass.com/products/noah-6-cekmeceli-sifonyer-koyu-mese": "Noah 6 Çekmeceli Şifonyer | Koyu Meşe", "https://so-mass.com/products/noah-6-cekmeceli-sifonyer-naturel-mese": "Noah 6 Çekmeceli Şifonyer | Natürel Meşe", "https://so-mass.com/products/noah-karyola-ahsap-baslik-koyu-mese": "Noah Ahşap Başlıklı Karyola | Koyu Meşe", "https://so-mass.com/products/noah-karyola-ahsap-baslikli-naturel-mese": "Noah Ahşap Başlıklı Karyola | Natürel Meşe", "https://so-mass.com/products/noah-karyola-dosemeli-koyu-mese": "Noah Döşemeli Karyola | Koyu Meşe | 160x200 cm", "https://so-mass.com/products/noah-karyola-dosemeli-naturel-mese": "Noah Döşemeli Karyola | Natürel Meşe | 160x200 cm", "https://so-mass.com/products/noah-karyola-komodin-takimi-koyu-mese": "Noah Karyola & Komodin Takımı | Koyu Meşe", "https://so-mass.com/products/noah-karyola-komodin-takimi-naturel-mese": "Noah Karyola & Komodin Takımı | Natürel Meşe", "https://so-mass.com/products/noah-yatak-odasi-takimi-koyu-mese": "Noah Yatak Odası Takımı | Koyu Meşe", "https://so-mass.com/products/noah-yatak-odasi-takimi-naturel-mese": "Noah Yatak Odası Takımı | Natürel Meşe", "https://so-mass.com/products/noir-genis-kitaplik-siyah": "Noir Geniş Kitaplık | Siyah", "https://so-mass.com/products/olyn-hali-desenli-bej": "Olyn Halı | Desenli Bej", "https://so-mass.com/products/olyn-hali-desenli-gri": "Olyn Halı | Desenli Gri", "https://so-mass.com/products/olyn-hali-sade-bej": "Olyn Halı | Sade Bej", "https://so-mass.com/products/olyn-hali-sade-gri": "Olyn Halı | Sade Gri", "https://so-mass.com/products/opus-tencel-hali-gokkusagi": "Opus - Tencel Halı | Gökkuşağı", "https://so-mass.com/products/opus-tencel-hali-gokyuzu": "Opus - Tencel Halı | Gökyüzü", "https://so-mass.com/products/orden-kiler-dolabi-koyu-mese": "Orden Kiler Dolabı | Koyu Meşe", "https://so-mass.com/products/orden-kiler-dolabi-naturel-mese": "Orden Kiler Dolabı | Natürel Meşe", "https://so-mass.com/products/ruben-sandalye-koyu-mese": "Ruben Sandalye | Koyu Meşe", "https://so-mass.com/products/ruben-sandalye-naturel-mese": "Ruben Sandalye | Natürel Meşe", "https://so-mass.com/products/shizen-bank-koyu-mese": "Shizen Bank | Koyu Meşe", "https://so-mass.com/products/shizen-bank-naturel-mese": "Shizen Bank | Natürel Meşe", "https://so-mass.com/products/shizen-buyuk-kahve-masasi-87x145-cm-koyu-mese": "Shizen Büyük Kahve Masası 87x145 cm | Koyu Meşe", "https://so-mass.com/products/shizen-buyuk-kahve-masasi-87x145-cm-naturel-mese": "Shizen Büyük Kahve Masası 87x145 cm | Natürel Meşe", "https://so-mass.com/products/shizen-ilaveli-yemek-masasi-koyu-mese": "Shizen İlaveli Yemek Masası | Koyu Meşe", "https://so-mass.com/products/shizen-ilaveli-yemek-masasi-naturel-mese": "Shizen İlaveli Yemek Masası | Natürel Meşe", "https://so-mass.com/products/shizen-kucuk-kahve-masasi-72x120-cm-koyu-mese": "Shizen Küçük Kahve Masası 72x120 cm | Koyu Meşe", "https://so-mass.com/products/shizen-kucuk-kahve-masasi-72x120-cm-naturel-mese": "Shizen Küçük Kahve Masası 72x120 cm | Natürel Meşe", "https://so-mass.com/products/shizen-ladin-sandalye-koyu-mese": "Shizen Ladin Sandalye | Koyu Meşe", "https://so-mass.com/products/shizen-yan-sehpa-koyu-mese": "Shizen Yan Sehpa | Koyu Meşe", "https://so-mass.com/products/shizen-yan-sehpa-naturel-mese": "Shizen Yan Sehpa | Natürel Meşe", "https://so-mass.com/products/shizen-yemek-masasi-takimi-4-viking-ip-orgulu-sandalye-bank-koyu-mese": "Shizen Yemek Masası Takımı - 4 Viking İp Örgülü Sandalye + Bank | Koyu Meşe", "https://so-mass.com/products/shizen-yemek-masasi-takimi-4-viking-ip-orgulu-sandalye-bank-naturel-mese": "Shizen Yemek Masası Takımı - 4 Viking İp Örgülü Sandalye + Bank | Natürel Meşe", "https://so-mass.com/products/shizen-yemek-masasi-takimi-6-ruben-sandalye-koyu-mese": "Shizen Yemek Masası Takımı - 6 Ruben Sandalye | Koyu Meşe", "https://so-mass.com/products/shizen-yemek-masasi-takimi-6-ruben-sandalye-naturel-mese": "Shizen Yemek Masası Takımı - 6 Ruben Sandalye | Natürel Meşe", "https://so-mass.com/products/shizen-yemek-masasi-takimi-6-viking-dosemeli-sandalye-koyu-mese": "Shizen Yemek Masası Takımı - 6 Viking Döşemeli Sandalye | Koyu Meşe", "https://so-mass.com/products/shizen-yemek-masasi-takimi-6-viking-dosemeli-sandalye-naturel-mese": "Shizen Yemek Masası Takımı - 6 Viking Döşemeli Sandalye | Natürel Meşe", "https://so-mass.com/products/shizen-yemek-odasi-takimi-4-ruben-sandalye-bank-avila-genis-konsol-koyu-mese": "Shizen Yemek Odası Takımı - 4 Ruben Sandalye + Bank, Avila Geniş Konsol | Koyu Meşe", "https://so-mass.com/products/shizen-yemek-odasi-takimi-4-ruben-sandalye-bank-avila-genis-konsol-naturel-mese": "Shizen Yemek Odası Takımı - 4 Ruben Sandalye + Bank, Avila Geniş Konsol | Natürel Meşe", "https://so-mass.com/products/shizen-yemek-odasi-takimi-4-ruben-sandalye-bank-avila-konsol-koyu-mese": "Shizen Yemek Odası Takımı - 4 Ruben Sandalye + Bank, Avila Konsol | Koyu Meşe", "https://so-mass.com/products/shizen-yemek-odasi-takimi-4-ruben-sandalye-bank-avila-konsol-naturel-mese": "Shizen Yemek Odası Takımı - 4 Ruben Sandalye + Bank, Avila Konsol | Natürel Meşe", "https://so-mass.com/products/shizen-yemek-odasi-takimi-4-viking-ip-orgulu-sandalye-bank-avila-genis-konsol-koyu-mese": "Shizen Yemek Odası Takımı - 4 Viking İp Örgülü Sandalye + Bank, Avila Geniş Konsol | Koyu Meşe", "https://so-mass.com/products/shizen-yemek-odasi-takimi-4-viking-ip-orgulu-sandalye-bank-avila-genis-konsol-naturel-mese": "Shizen Yemek Odası Takımı - 4 Viking İp Örgülü Sandalye + Bank, Avila Geniş Konsol | Natürel Meşe", "https://so-mass.com/products/shizen-yemek-odasi-takimi-4-viking-ip-orgulu-sandalye-bank-avila-konsol-koyu-mese": "Shizen Yemek Odası Takımı - 4 Viking İp Örgülü Sandalye + Bank, Avila Konsol | Koyu Meşe", "https://so-mass.com/products/shizen-yemek-odasi-takimi-4-viking-ip-orgulu-sandalye-bank-avila-konsol-naturel-mese": "Shizen Yemek Odası Takımı - 4 Viking İp Örgülü Sandalye + Bank, Avila Konsol | Natürel Meşe", "https://so-mass.com/products/shizen-yemek-odasi-takimi-6-viking-dosemeli-sandalye-avila-genis-konsol-koyu-mese": "Shizen Yemek Odası Takımı - 6 Viking Döşemeli Sandalye, Avila Geniş Konsol | Koyu Meşe", "https://so-mass.com/products/shizen-yemek-odasi-takimi-6-viking-dosemeli-sandalye-avila-genis-konsol-naturel-mese": "Shizen Yemek Odası Takımı - 6 Viking Döşemeli Sandalye, Avila Geniş Konsol | Natürel Meşe", "https://so-mass.com/products/shizen-yemek-odasi-takimi-6-viking-dosemeli-sandalye-avila-konsol-koyu-mese": "Shizen Yemek Odası Takımı - 6 Viking Döşemeli Sandalye, Avila Konsol | Koyu Meşe", "https://so-mass.com/products/shizen-yemek-odasi-takimi-6-viking-dosemeli-sandalye-avila-konsol-naturel-mese": "Shizen Yemek Odası Takımı - 6 Viking Döşemeli Sandalye, Avila Konsol | Natürel Meşe", "https://so-mass.com/products/silva-alcak-camli-vitrin-koyu-mese": "Silva Alçak Camlı Vitrin | Koyu Meşe", "https://so-mass.com/products/silva-alcak-camli-vitrin-naturel-mese": "Silva Alçak Camlı Vitrin | Natürel Meşe", "https://so-mass.com/products/soff-cift-dinlenmeli-kanepe-226x167": "SOFF Çift Dinlenmeli Kanepe - 226x167 cm", "https://so-mass.com/products/soff-cift-dinlenmeli-kanepe-iki-ucgen-sehpali-510x267": "SOFF Çift Dinlenmeli Kanepe, İki Üçgen Sehpalı - 510x267 cm", "https://so-mass.com/products/soff-cift-kollu-tekli-koltuk-131x107": "SOFF Çift Kollu Tekli Koltuk - 131x107 cm", "https://so-mass.com/products/soff-dikdortgen-ahsap-modul": "SOFF Dikdörtgen Ahşap Sehpa - 47,5x95 cm", "https://so-mass.com/products/soff-dortlu-koltuk-321x107": "SOFF Dörtlü Koltuk - 321x107 cm", "https://so-mass.com/products/soff-dortlu-koltuk-dikdortgen-sehpali-368x107": "SOFF Dörtlü Koltuk, Dikdörtgen Sehpalı - 368x107 cm", "https://so-mass.com/products/soff-dortlu-koltuk-iki-ucgen-sehpali-428x167": "SOFF Dörtlü Koltuk, İki Üçgen Sehpalı - 428x167 cm", "https://so-mass.com/products/soff-genis-cift-dinlenmeli-kanepe-416x167": "SOFF Geniş Çift Dinlenmeli Kanepe - 416x167 cm", "https://so-mass.com/products/soff-genis-duz-kanepe-416x107": "SOFF Geniş Düz Kanepe - 416x107 cm", "https://so-mass.com/products/soff-genis-sol-dinlenmeli-kanepe-416x167": "SOFF Geniş Sol Dinlenmeli Kanepe - 416x167 cm", "https://so-mass.com/products/soff-genis-sol-kose-koltuk-ucgen-sehpali-372x231": "SOFF Geniş Sol Köşe Koltuk, Üçgen Sehpalı - 372x231 cm", "https://so-mass.com/products/soff-kare-ahsap-modul": "SOFF Kare Ahşap Sehpa - 95x95 cm", "https://so-mass.com/products/soff-kare-sehpali-genis-kose-koltuk-410x315": "SOFF Kare Sehpalı Geniş Köşe Koltuk - 410x315 cm", "https://so-mass.com/products/soff-kare-sehpali-kose-koltuk-220x220": "SOFF Kare Sehpalı Köşe Koltuk - 220x220 cm", "https://so-mass.com/products/soff-sag-dinlenmeli-kanepe-321x167": "SOFF Sağ Dinlenmeli Kanepe - 321x167 cm", "https://so-mass.com/products/soff-sol-dinlenmeli-kanepe-226x167": "SOFF Sol Dinlenmeli Kanepe - 226x167 cm", "https://so-mass.com/products/soff-sol-dinlenmeli-kanepe-ucgen-sehpali-473x191": "SOFF Sol Dinlenmeli Kanepe, Üçgen Sehpalı - 473x191 cm", "https://so-mass.com/products/soff-sol-kose-koltuk-231x231": "SOFF Sol Köşe Koltuk - 231x231 cm", "https://so-mass.com/products/soff-sol-kose-koltuk-dikdortgen-sehpali-231x279": "SOFF Sol Köşe Koltuk, Dikdörtgen Sehpalı - 231x279 cm", "https://so-mass.com/products/soff-sol-kose-koltuk-ucgen-sehpali-345x294": "SOFF Sol Köşe Koltuk, Üçgen Sehpalı - 345x294 cm", "https://so-mass.com/products/soff-acili-ara-sehpa": "SOFF Üçgen Ahşap Sehpa - 66,5x94 cm", "https://so-mass.com/products/soff-uclu-koltuk-226x107": "SOFF Üçlü Koltuk - 226x107 cm", "https://so-mass.com/products/soff-uclu-koltuk-ucgen-sehpali-289x133": "SOFF Üçlü Koltuk, Üçgen Sehpalı - 289x133 cm", "https://so-mass.com/products/troya-kitaplik-lale-masif": "Troya Kitaplık | Lale Masif", "https://so-mass.com/products/troya-sabit-yemek-masasi-lale-masif": "Troya Sabit Yemek Masası | Lale Masif", "https://so-mass.com/products/vasso-ahsap-kahve-masasi-koyu-mese": "Vasso Ahşap Kahve Masası | Koyu Meşe", "https://so-mass.com/products/vasso-ahsap-kahve-masasi-naturel-mese": "Vasso Ahşap Kahve Masası | Natürel Meşe", "https://so-mass.com/products/vasso-camli-kahve-masasi-koyu-mese": "Vasso Camlı Kahve Masası | Koyu Meşe", "https://so-mass.com/products/vasso-camli-kahve-masasi-naturel-mese": "Vasso Camlı Kahve Masası | Natürel Meşe", "https://so-mass.com/products/vera-jut-gorunumlu-hali-altin": "Vera - Jüt Görünümlü Halı | Altın", "https://so-mass.com/products/vera-jut-gorunumlu-hali-bronz": "Vera - Jüt Görünümlü Halı | Bronz", "https://so-mass.com/products/vera-jut-gorunumlu-hali-gumus": "Vera - Jüt Görünümlü Halı | Gümüş", "https://so-mass.com/products/viking-dosemeli-sandalye-ceviz": "Viking Döşemeli Sandalye | Ceviz", "https://so-mass.com/products/viking-dosemeli-sandalye-koyu-mese": "Viking Döşemeli Sandalye | Koyu Meşe", "https://so-mass.com/products/viking-dosemeli-sandalye-naturel-mese": "Viking Döşemeli Sandalye | Natürel Meşe", "https://so-mass.com/products/viking-ip-orgulu-sandalye-ceviz": "Viking İp Örgülü Sandalye | Ceviz", "https://so-mass.com/products/viking-ip-orgulu-sandalye-koyu-mese": "Viking İp Örgülü Sandalye | Koyu Meşe", "https://so-mass.com/products/viking-ip-orgulu-sandalye-naturel-mese": "Viking İp Örgülü Sandalye | Natürel Meşe", "https://so-mass.com/products/watkins-vasso-yasam-alani-takimi-210-cm-tv-unitesi-koyu-mese": "Watkins & Vasso Yaşam Alanı Takımı - 210 cm TV Ünitesi | Koyu Meşe", "https://so-mass.com/products/watkins-vasso-yasam-alani-takimi-210-cm-tv-unitesi-naturel-mese": "Watkins & Vasso Yaşam Alanı Takımı - 210 cm TV Ünitesi | Natürel Meşe", "https://so-mass.com/products/watkins-4-cekmeceli-sifonyer-koyu-mese": "Watkins 4 Çekmeceli Şifonyer | Koyu Meşe", "https://so-mass.com/products/watkins-4-cekmeceli-sifonyer-naturel-mese": "Watkins 4 Çekmeceli Şifonyer | Natürel Meşe", "https://so-mass.com/products/watkins-ayna-koyu-mese": "Watkins Ayna | Koyu Meşe", "https://so-mass.com/products/watkins-ayna-naturel-mese": "Watkins Ayna | Natürel Meşe", "https://so-mass.com/products/watkins-dosemeli-karyola-160x200-cm-2-cekmeceli-koyu-mese": "Watkins Döşemeli Karyola - 160x200 cm, 2 Çekmeceli | Koyu Meşe", "https://so-mass.com/products/watkins-dosemeli-karyola-160x200-cm-2-cekmeceli-naturel-mese": "Watkins Döşemeli Karyola - 160x200 cm, 2 Çekmeceli | Natürel Meşe", "https://so-mass.com/products/watkins-dosemeli-karyola-160x200-cm-4-cekmeceli-koyu-mese": "Watkins Döşemeli Karyola - 160x200 cm, 4 Çekmeceli | Koyu Meşe", "https://so-mass.com/products/watkins-dosemeli-karyola-160x200-cm-4-cekmeceli-naturel-mese": "Watkins Döşemeli Karyola - 160x200 cm, 4 Çekmeceli | Natürel Meşe", "https://so-mass.com/products/watkins-dosemeli-karyola-180x200-cm-2-cekmeceli-koyu-mese": "Watkins Döşemeli Karyola - 180x200 cm, 2 Çekmeceli | Koyu Meşe", "https://so-mass.com/products/watkins-dosemeli-karyola-180x200-cm-2-cekmeceli-naturel-mese": "Watkins Döşemeli Karyola - 180x200 cm, 2 Çekmeceli | Natürel Meşe", "https://so-mass.com/products/watkins-dosemeli-karyola-180x200-cm-4-cekmeceli-koyu-mese": "Watkins Döşemeli Karyola - 180x200 cm, 4 Çekmeceli | Koyu Meşe", "https://so-mass.com/products/watkins-dosemeli-karyola-180x200-cm-4-cekmeceli-naturel-mese": "Watkins Döşemeli Karyola - 180x200 cm, 4 Çekmeceli | Natürel Meşe", "https://so-mass.com/products/watkins-dosemeli-karyola-koyu-mese-160x200-cm": "Watkins Döşemeli Karyola - Çekmecesiz | Koyu Meşe | 160x200 cm", "https://so-mass.com/products/watkins-dosemeli-karyola-koyu-mese-180x200-cm": "Watkins Döşemeli Karyola - Çekmecesiz | Koyu Meşe | 180x200 cm", "https://so-mass.com/products/watkins-dosemeli-karyola-naturel-mese-160x200-cm": "Watkins Döşemeli Karyola - Çekmecesiz | Natürel Meşe | 160x200 cm", "https://so-mass.com/products/watkins-dosemeli-karyola-naturel-mese-180x200-cm": "Watkins Döşemeli Karyola - Çekmecesiz | Natürel Meşe | 180x200 cm", "https://so-mass.com/products/watkins-dresuar-ayna-takimi-120-cm-koyu-mese": "Watkins Dresuar & Ayna Takımı - 120 cm | Koyu Meşe", "https://so-mass.com/products/watkins-dresuar-ayna-takimi-120-cm-naturel-mese": "Watkins Dresuar & Ayna Takımı - 120 cm | Natürel Meşe", "https://so-mass.com/products/watkins-dresuar-ayna-takimi-90-cm-koyu-mese": "Watkins Dresuar & Ayna Takımı - 90 cm | Koyu Meşe", "https://so-mass.com/products/watkins-dresuar-ayna-takimi-90-cm-naturel-mese": "Watkins Dresuar & Ayna Takımı - 90 cm | Natürel Meşe", "https://so-mass.com/products/watkins-dresuar-120-cm-koyu-mese": "Watkins Dresuar - 120 cm | Koyu Meşe", "https://so-mass.com/products/watkins-dresuar-120-cm-naturel-mese": "Watkins Dresuar - 120 cm | Natürel Meşe", "https://so-mass.com/products/watkins-dresuar-90-cm-koyu-mese": "Watkins Dresuar - 90 cm | Koyu Meşe", "https://so-mass.com/products/watkins-dresuar-90-cm-naturel-mese": "Watkins Dresuar - 90 cm | Natürel Meşe", "https://so-mass.com/products/watkins-karyola-komodin-takimi-160x200-cm-koyu-mese": "Watkins Karyola & Komodin Takımı - 160x200 cm | Koyu Meşe", "https://so-mass.com/products/watkins-karyola-komodin-takimi-160x200-cm-naturel-mese": "Watkins Karyola & Komodin Takımı - 160x200 cm | Natürel Meşe", "https://so-mass.com/products/watkins-karyola-komodin-takimi-180x200-cm-koyu-mese": "Watkins Karyola & Komodin Takımı - 180x200 cm | Koyu Meşe", "https://so-mass.com/products/watkins-karyola-komodin-takimi-180x200-cm-naturel-mese": "Watkins Karyola & Komodin Takımı - 180x200 cm | Natürel Meşe", "https://so-mass.com/products/watkins-kitaplik-koyu-mese": "Watkins Kitaplık | Koyu Meşe", "https://so-mass.com/products/watkins-kitaplik-naturel-mese": "Watkins Kitaplık | Natürel Meşe", "https://so-mass.com/products/watkins-komodin-koyu-mese": "Watkins Komodin | Koyu Meşe", "https://so-mass.com/products/watkins-komodin-naturel-mese": "Watkins Komodin | Natürel Meşe", "https://so-mass.com/products/watkins-tv-unitesi-180-cm-koyu-mese": "Watkins TV Ünitesi - 180 cm | Koyu Meşe", "https://so-mass.com/products/watkins-tv-unitesi-180-cm-naturel-mese": "Watkins TV Ünitesi - 180 cm | Natürel Meşe", "https://so-mass.com/products/watkins-tv-unitesi-210-cm-koyu-mese": "Watkins TV Ünitesi - 210 cm | Koyu Meşe", "https://so-mass.com/products/watkins-tv-unitesi-210-cm-naturel-mese": "Watkins TV Ünitesi - 210 cm | Natürel Meşe", "https://so-mass.com/products/watkins-yatak-odasi-takimi-160x200-cm-koyu-mese": "Watkins Yatak Odası Takımı - 160x200 cm | Koyu Meşe", "https://so-mass.com/products/watkins-yatak-odasi-takimi-160x200-cm-naturel-mese": "Watkins Yatak Odası Takımı - 160x200 cm | Natürel Meşe", "https://so-mass.com/products/watkins-yatak-odasi-takimi-180x200-cm-koyu-mese": "Watkins Yatak Odası Takımı - 180x200 cm | Koyu Meşe", "https://so-mass.com/products/watkins-yatak-odasi-takimi-180x200-cm-naturel-mese": "Watkins Yatak Odası Takımı - 180x200 cm | Natürel Meşe", "https://so-mass.com/products/x-tabure-lale-masif-beyaz": "X Tabure | Lale Masif Beyaz", "https://so-mass.com/products/x-tabure-lale-masif-bordo-mor": "X Tabure | Lale Masif Bordo/Mor", "https://so-mass.com/products/x-tabure-lale-masif-cimento-gri": "X Tabure | Lale Masif Çimento Gri", "https://so-mass.com/products/x-tabure-lale-masif-limon-sari": "X Tabure | Lale Masif Limon Sarı", "https://so-mass.com/products/x-tabure-lale-masif-orta-koyu-yesil": "X Tabure | Lale Masif Orta Koyu Yeşil", "https://so-mass.com/products/x-tabure-lale-masif-orta-pembe-kirmizi": "X Tabure | Lale Masif Orta Pembe/Kırmızı", "https://so-mass.com/products/x-tabure-lale-masif-soluk-yesil": "X Tabure | Lale Masif Soluk Yeşil", "https://so-mass.com/products/x-tabure-lale-masif-turkuaz": "X Tabure | Lale Masif Turkuaz", "https://so-mass.com/products/x-tabure-naturel-mese": "X Tabure | Natürel Meşe"};
 const collections='Avila Azora Baylor Breeze Capella Curve Diamond Fluted Folde Henlow Hiera Laodikya Ligna Linea Luma Luna Moby Modesto Moris Noah Noir Olyn Opus Orden Ruben Shizen Silva SOFF Troya Vasso Vera Viking Watkins X'.split(' ').concat('Cut Out').sort((a,b)=>a.localeCompare(b,'tr'));
 const names=new Map(collections.map(c=>[c.toLocaleLowerCase('tr'),c]));
 const families=new WeakMap();
 function collectionNames(x){
  if(families.has(x))return families.get(x);
  const set=new Set();
  for(const text of [...x.family,x.title,...(x.catalog||[]).map(url=>url.split('/products/').pop().replaceAll('-',' '))]){
   const words=(text||'').toLocaleLowerCase('tr').replace(/cut out/g,'cut').split(/[^a-zçğıöşü0-9]+/);
   for(const word of words){
    if(word==='x'&&!/^x tabure/i.test(text)&&text!=='X')continue;
    const match=word==='cut'?'Cut Out':names.get(word);
    if(match)set.add(match)
   }
  }
  families.set(x,set);return set
 }
 const source=()=>{const f=params.get('koleksiyon');return f&&!collections.includes(f)?f:''};
 const primary=()=>person===mainPerson;
 function options(){
  const was=$('family').value;
  const present=new Set(data.flatMap(x=>[...collectionNames(x)]));
  $('family').replaceChildren(new Option('Koleksiyon',''),...collections.filter(c=>present.has(c)).map(c=>new Option(c,c)));
  if(present.has(was))$('family').value=was
 }
 function decode(r){
  if(!r||typeof r.note!=='string')return r;
  let note=r.note,tasks={...r.tasks};
  const re=/(?:^|\n)\[SO-MASS (Onaylandı|Yeniden üret|Kontrol et|Açı ekle) (\d{13})\]$/;
  let m;
  while((m=note.match(re))){tasks[markKeys.find(key=>markLabels[key]===m[1])]=m[2];note=note.slice(0,m.index)}
  return {...r,note,tasks}
 }
 function encode(r){
  return [r.note,...markKeys.filter(t=>/^\d{13}$/.test(r.tasks?.[t])).map(t=>'[SO-MASS '+markLabels[t]+' '+r.tasks[t]+']')].filter(Boolean).join('\n')
 }
 const id=(c,t,v)=>c+'-'+t+'-'+v;
 const pending=(r,c,t)=>r.tasks?.[t]&&!complete[id(c,t,r.tasks[t])];
 const has=(x,t)=>choices(x.code).some(r=>pending(r,x.code,t));
 // The shared mark belongs to the photo. A result ends the work, not the mark.
 const marked=x=>choices(x.code).some(r=>r.tasks?.k);
 const results=(x,t)=>[...new Set(choices(x.code).map(r=>complete[id(x.code,t,r.tasks?.[t])]).filter(Boolean))];
 const sig=x=>approved(x)+'|'+canCompare(x)+'|'+String(readyView()&&hasVersion(x))+'|'+Object.keys(labels).map(t=>[!!pending(mine(x.code),x.code,t),has(x,t),mine(x.code).tasks?.[t],results(x,t).map(r=>r.sonuc)]).join('/');
 const task=()=>tab==='yeniden'?(params.get('talep')==='aci'?'a':'y'):tab==='kontrol'?'k':'';
 const newShot=x=>x.recentSource&&!x.retouch;
 function inView(x){
  // Partition before every section, including direct code searches, requests and retakes.
  if(!belongs(x))return false;
  if(approvedPage)return true;
  if(resultView())return !!origin(x);
  if(task()==='k')return marked(x);
  if(task())return has(x,task());
  if(dropped)return stats(x).blocked;
  if(revisionPage){
   const r=revisions.get(x);
   return !!(x.retouch||r.requested||r.wasRequested||r.marks.length||hasVersion(x))
  }
  return !x.retouch&&album.visible(x)
 }
 function visibleSource(x){
  const f=source();return !f||(f==='Yeni çekimler'?newShot(x):x.family.includes(f))
 }
 const revisionModes={acik:'Açık',hazir:'Hazır',biten:'Tamamlanan',tumu:'Tümü'};
 let statusFilter='acik';
 const versions={
  L0837:'Mavi beyaz tablo kaldırıldı.',
  L0844:'Pembe tablo kaldırıldı.',
  L0846:'Yeşil tablo kaldırıldı.',
  L0849:'Turuncu tablo kaldırıldı.',
  L1701:'Bank üzerindeki çanta ve askısı kaldırıldı.',
  L1949:'Sağ kapağa katalogdaki gibi üç küçük, düz pirinç menteşe yerleştirildi.',
  L1940:'Pencere önündeki eldivenler kaldırıldı.',
  L8058:'Çekmecenin sol yanındaki metal ray kaldırıldı.',
  L2029:'Konsoldaki meyve tabağı kaldırıldı. Yeni kare L2041.',
  L2030:'Konsoldaki meyve tabağı kaldırıldı. Yeni kare L2040.',
  L0570:"Natürel meşe Capella ve askısı konsola göre küçültüldü.",
  L0571:"Siyah meşe Capella ve askısı konsola göre küçültüldü.",
  L1714:"Antredeki Capella ve ip askısı küçültüldü.",
  L1875:"Modesto komodinin ön köşesi yuvarlatıldı. İki geçme izi ve üst kenar birleşimi düzeltildi.",
  L1913:"Avila berjerin kolçağı ve ön dikmesi inceltildi.",
  L1771:"Noah gardırobun ön yüzünü çevreleyen kalın kenarlar inceltildi. Üst tabla ve çekmece birleşimleri düzeltildi.",
  L1776:"Ön görünüşte kapaklar yan kenarlara kadar uzatıldı. Kalın dış çerçeve kaldırıldı.",
  L2017:"Noah gardırobun sağ kenarındaki kalın çerçeve inceltildi. Kadraj, köşe birleşimini göstermek için sola genişletildi.",
  L1592:"Pencere önündeki mavi kumaş kaldırıldı.",
  L1621:"Pencere önündeki şişe ve içindeki dal kaldırıldı.",
  L2093:"Sol pencerenin üstüne, aynı odanın genel açısıyla uyumlu ahşap jaluzi eklendi.",
  L2096:"Plak kutusu terastan alınıp masanın pencereye yakın ucuna taşındı.",
  L2015:"Viking’in dört sırt çıtası örgü oturağın arkasından alt kayda kadar uzatıldı. Birleşim arka çaprazdan gösterildi.",
  L2007:"Diamond ilaveli masada tek orta parçanın iki birleşim çizgisi ve ön kenarı karşıdan gösterildi.",
  L2008:"Noah gardırobun üst köşeleri ve kapak açısı katalogdaki ön görünüşe yaklaştırıldı. Sol kapaktaki ayna ve alt çekmece korunuyor.",
  L7801:"Moris bankın çakışan iki ayağı farklı açıdan ayrıldı. Dört ayağın zeminle teması görünüyor.",
  L7802:"Noah şifonyer duvara hizalandı. İki çerçeve, genel plandaki konumlarıyla kadraja alındı.",
  L8056:"Diamond sabit masa konsola paralel yerleştirildi. İç alanın meşe damarı kısa kenara çevrildi. Dış çerçeve ve ön kenardaki çift çizgi korundu.",
  L7803:"Moby çalışma masasının sağ çekmecesi, tabla köşesi ve ayağı kadraja alındı.",
  L7804:"Baylor’ın sol bağlantısı tamamlandı. Camın altındaki üç metal pul da görünüyor.",
  L7805:"Rulolar Breeze kitaplığın tek rafına yatay yerleştirildi. Rafın içinden geçen kısım düzeltildi.",
  L7806:"Sürgülü kapı sola alındı. Masanın sol köşesi ve iki sol ayağı artık görünüyor.",
  L7808:"Pencere yansıması hafifletildi. Baylor’ın üçüncü ahşap kolu ve camla birleştiği pul görünür hâle geldi.",
  L7809:"Luna’nın iki arka ayağı ve temas gölgeleri, genel açıdaki gibi mavi dokumanın içine alındı.",
  L7810:"Aplik kablosu masanın arkasına geri eklendi. Kalemliğin uzun yüzü genel açıyla aynı yöne çevrildi.",
  L7811:"Orden’in iki kapağı yedişer eşit dilime ayrıldı. Kulp hizası korundu ve sağ kenar görünür hâle geldi.",
  L7807:"Breeze kitaplığın tabanı ile Moby çalışma masasının sağ ayağı arasındaki boşluk genel açıya göre düzenlendi.",
  L7812:"Öndeki koltuk sola alındı. Avila TV ünitesinin sol kapağı, ayağı ve orta gözü görünür hâle geldi.",
  L7813:"Vasso’nun cam raf altındaki Y bağlantısı ve arka ayağa uzanan kolu görünür hâle getirildi.",
  L7814:"Moris yemek masasında eksik olan dördüncü Luna sandalye aynı döşemeyle eklendi.",
  L7818:"Orden’in alt çıtası gövdeyle aynı beyaza çevrildi. Üstteki meşe çıta korundu.",
  L7815:"Sarı X tabure küçültülüp beyaz dolabın yanına alındı. Ölçek tezgâh ve dolaba göre ayarlandı.",
  L7816:"Bakış açısı sağa kaydırıldı. Masa ve sandalyeler solda kaldı. Cut Out’un iki ön ayağı ve sağ yan yüzü görünüyor.",
  L7819:"Sarı X tabure dolabın yanında küçültüldü. Tezgâhla yükseklik oranı ve ayakların yere teması düzenlendi.",
  L7821:"Orden’in iki kapağı ve sağ dış dikmesi kadraja alındı. Her iki kapakta yedişer dilim görünüyor.",
  L7824:"Orden’in iki kapağı açıldı. Üst rafları, kapak içlerini, yedi çekmeceyi ve şişelikleri göstermek için kadraj genişletildi.",
  L7822:"Vasso’nun sağ ayağı ince kenarı görünecek açıdan çekildi. Cam rafın desteği ve ahşap geçme görünüyor.",
  L7823:"Cut Out’un sağ tutamağı karşıdan gösterildi. Yarım dairenin ortası kapak birleşimiyle hizalandı.",
  L7825:"İki üst rafın altına katalogdaki gibi dörder ahşap fincan askısı eklendi. Çekmeceler ve şişelikler aynı kaldı.",
  L1861:"Avila 150’nin sağ yanını göstermek için daha yakın bir çapraz açı kullandım. Dikey damarlı panel çerçevenin içine alındı. Sağ ayakla birleşimi görünüyor.",
  L7817:"Dolaba daha karşıdan bakacak şekilde açı değiştirildi. Sol ve sağ kapakta yedişer dilim var.",
  L7820:"Kapakların orta birleşimi ortalandı. Önden bakışta iki kapak aynı genişlikte ve her biri yedi eşit dilimden oluşuyor.",
  L2092:"Öndeki üç Viking’in dörder sırt çıtası örgünün arkasından aşağı uzatıldı. Her birinde oturağın altında ayrı ahşap bağlantı ve açıklık görünüyor."
 };
 const existingVersions={L2029:'L2041',L2030:'L2040'};
 const hasVersion=x=>Object.hasOwn(versions,x.code);
 const readyView=()=>revisionPage&&statusFilter==='hazir';
 const versionUrl=x=>existingVersions[x.code]?'tam/'+existingVersions[x.code]+'.jpg':'duzeltme/'+x.code+'-v1.png';
 function versionButton(x){
  const b=document.createElement('button');
  b.type='button';b.className='versionButton';b.textContent='Önce / Sonra';
  b.setAttribute('aria-label',x.code+' · Önce ve sonra');
  b.onclick=()=>compare(x);
  return b
 }
 function versionCard(el,x){
  edition(el.querySelector('.frame'),x);
  if(!revisionPage||!hasVersion(x))return;
  if(readyView()){
   const photo=el.querySelector('.photo');
   photo.querySelector('img').dataset.preview=versionUrl(x);
   photo.title=x.code+' · '+versions[x.code];
   photo.setAttribute('aria-label',x.code+' · Düzeltilmiş fotoğrafı aç');
   photo.onclick=()=>compare(x)
  }
  el.append(versionButton(x))
 }
 function compare(x){
  const box=document.createElement('dialog');box.id='versionCompare';
  box.setAttribute('aria-labelledby','versionTitle');
  box.innerHTML='<header><button type="button" aria-label="Önceki revize">‹</button><strong id="versionTitle"></strong><button type="button" aria-label="Sonraki revize">›</button><button type="button" aria-label="Kapat">×</button></header><div class="versionStage"><img alt=""><img alt=""><span role="status"></span></div><p></p><div class="versionActions"><button type="button">Önce</button><button type="button">Sonra</button><a download>İndir</a></div>';
  const [back,next,exit,before,after]=box.querySelectorAll('button');
  const [original,edited]=box.querySelectorAll('img'),link=box.querySelector('a');
  const msg=box.querySelector('[role=status]');
  const rows=dlg.open?[x]:Array.from(new Set(view.filter(hasVersion)));
  if(!rows.includes(x))rows.push(x);
  let n=rows.indexOf(x),active=edited;
  // Draw only the marked details from the two loaded photos. Download stays full size.
  const detail=document.createElement('button'),pair=document.createElement('canvas');
  detail.type='button';detail.textContent='Detay';detail.hidden=true;
  detail.setAttribute('aria-label','Menteşeleri yan yana karşılaştır');
  pair.width=669;pair.height=762;pair.hidden=true;
  pair.setAttribute('role','img');
  pair.setAttribute('aria-label','Üst, orta ve alt menteşeler. Solda önce, sağda sonra.');
  link.before(detail);msg.before(pair);
  function hingeView(){
   const images=[original,edited];
   if(rows[n].code!=='L1949'||!images.every(i=>i.complete&&i.naturalWidth===928&&i.naturalHeight===1152))return;
   const ctx=pair.getContext('2d');
   if(!ctx)return;
   ctx.fillStyle='#f8f7f3';ctx.fillRect(0,0,pair.width,pair.height);
   ctx.textAlign='center';ctx.fillStyle='#244c40';ctx.font='600 28px system-ui';
   images.forEach((img,col)=>{
    ctx.fillText(col?'Sonra':'Önce',166+col*336,36);
    [232,470,709].forEach((y,row)=>ctx.drawImage(img,625,y-39,111,78,col*336,54+237*row,333,234))
   });
   detail.disabled=false
  }
  detail.onclick=()=>show(pair);
  function status(){
   if(active===pair){msg.hidden=true;return}
   msg.textContent=!active.complete?'Yükleniyor…':active.naturalWidth?'':'Görsel açılamadı.';
   msg.hidden=!msg.textContent
  }
  function show(img){
   active=img;pair.hidden=img!==pair;
   detail.setAttribute('aria-pressed',String(img===pair));
   original.hidden=img!==original;edited.hidden=img!==edited;
   before.setAttribute('aria-pressed',String(img===original));
   after.setAttribute('aria-pressed',String(img===edited));
   status()
  }
  function move(step){
   n=(n+step+rows.length)%rows.length;
   const photo=rows[n];
   box.querySelector('strong').textContent=photo.code+(rows.length>1?' · '+(n+1)+' / '+rows.length:'');
   box.querySelector('p').textContent=versions[photo.code];
   original.alt=photo.code+' · Asıl fotoğraf';edited.alt=photo.code+' · Düzeltilmiş fotoğraf';
   detail.hidden=photo.code!=='L1949';detail.disabled=true;
   original.src=photo.asset.url;edited.src=versionUrl(photo);
   link.href=edited.src;link.download=versionUrl(photo).split('/').pop();
   link.setAttribute('aria-label','Düzeltilmiş fotoğrafı tam boy indir');
   show(edited)
  }
  for(const img of [original,edited])img.onload=img.onerror=()=>{status();if(!detail.hidden)hingeView()};
  back.disabled=next.disabled=rows.length<2;
  back.onclick=()=>move(-1);next.onclick=()=>move(1);
  before.onclick=()=>show(original);after.onclick=()=>show(edited);
  exit.onclick=()=>box.close();box.onclose=()=>box.remove();
  box.onkeydown=e=>{
   if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();move(e.key==='ArrowLeft'?-1:1)}
  };
  let touch;
  const stage=box.querySelector('.versionStage');
  stage.ontouchstart=e=>{touch=e.touches.length===1?e.touches[0]:null};
  stage.ontouchend=e=>{
   if(!touch||e.touches.length||rows.length<2)return;
   const end=e.changedTouches[0],dx=end.clientX-touch.clientX;
   if(Math.abs(dx)>Math.max(48,Math.abs(end.clientY-touch.clientY)*1.4))move(dx>0?-1:1);
   touch=null
  };
  document.body.append(box);move(0);box.showModal()
 }
 function revisionOpen(x){
  const r=revisions.get(x);
  // Imported originals can arrive just before their first shared mark.
  return !!(r.requested||(x.retouch&&!r.version))
 }
 // A browser can add its own WOW to a photo already chosen by others.
 const wowLabels={ben:'Benim WOW’larım',diger:'Diğer tarayıcılar'};
 let wowSide='ben';
 function wowControls(){
  if(wowPage&&params.get('kim')==='diger')wowSide='diger';
  const bar=document.createElement('div');
  bar.id='wowTabs';bar.hidden=true;
  bar.setAttribute('role','group');bar.setAttribute('aria-label','WOW seçimleri');
  for(const [key,label] of Object.entries(wowLabels)){
   const b=document.createElement('button');
   b.type='button';b.dataset.wow=key;b.setAttribute('aria-controls','grid');
   b.append(label+' ',document.createElement('span'));
   b.onclick=()=>{
    if(wowSide===key)return;
    wowSide=key;
    if(wowPage){
     const url=new URL(location.href);
     url.searchParams.set('kim',key);
     history.replaceState(history.state,'',url)
    }
    reset()
   };
   bar.append(b)
  }
  $('collectionInfo').before(bar)
 }
 function wowItems(lists){
  const bar=$('wowTabs');
  if(!bar)return lists[mode];
  bar.hidden=!wowPage&&mode!=='reviewWow';
  const candidates=lists[mode];
  const marked={
   ben:x=>!!mine(x.code).wow,
   diger:x=>others(x.code).some(r=>r.wow)
  };
  // Apply the multi-angle filter within each tab, never across two tabs.
  const subset=(items,side)=>{
   const rows=items.filter(marked[side]);
   return products?rows:album.filter(rows,lib.grouping)
  };
  // The quick counter follows this browser even when the other tab is open.
  if(lists.reviewWow)lists.reviewWow=subset(lists.reviewWow,'ben');
  if(bar.hidden)return candidates;
  const selected=subset(candidates,wowSide);
  for(const b of bar.children){
   const key=b.dataset.wow,active=key===wowSide;
   b.setAttribute('aria-pressed',String(active));
   b.firstElementChild.textContent=album.count(active?selected:subset(candidates,key))
  }
  if(wowPage){
   $('summary').textContent=wowSide==='ben'?'Bu tarayıcıda WOW verdiğin kareler':'Diğer tarayıcılardan WOW alan kareler';
   for(const k of modes)lists[k]=k===mode?selected:subset(lists[k],wowSide)
  }
  return selected
 }
 function wowEmpty(){
  if(!synced)return 'Ortak WOW seçimleri bekleniyor…';
  return wowSide==='ben'?'Bu görünümde henüz WOW verdiğin kare yok.':'Bu görünümde diğer tarayıcılardan WOW alan kare yok.'
 }
 function revisionControls(){
  const value=params.get('durum');
  if(Object.hasOwn(revisionModes,value))statusFilter=value;
  else if(params.has('kod'))statusFilter='tumu';
  const bar=document.createElement('div');
  bar.id='revisionTabs';bar.setAttribute('role','group');bar.setAttribute('aria-label','Revize durumu');
  for(const [v,label] of Object.entries(revisionModes)){
   const b=document.createElement('button');
   b.type='button';b.textContent=label;b.dataset.status=v;b.setAttribute('aria-controls','grid');
   b.onclick=()=>{
    statusFilter=v;
    const url=new URL(location.href);
    url.searchParams.set('durum',v);
    history.replaceState(history.state,'',url);
    reset()
   };
   bar.append(b)
  }
  $('collectionInfo').before(bar)
 }
 let resultSize=0;
 function revisionFilter(items){
  const acik=[],biten=[];
  for(const x of items)(revisionOpen(x)?acik:biten).push(x);
  const groups={acik,hazir:items.filter(hasVersion),biten,tumu:items};
  $('wowIntro').textContent=readyView()?'Fotoğrafa dokunarak önceki ve düzeltilmiş hâlini karşılaştırabilirsin. İndir, düzeltilmiş hâlini kaydeder.':'Rötuşlar ve revize talepleri burada. Fotoğrafı açınca bölge notlarını görebilirsin.';
  for(const b of $('revisionTabs').children){
   const key=b.dataset.status;
   b.textContent=revisionModes[key]+' '+groups[key].length;
   b.setAttribute('aria-pressed',String(statusFilter===key))
  }
  resultSize=items.length;
  return groups[statusFilter]
 }
 function revisionEmpty(){
  if(readyView()){$('empty').textContent='Bu seçimde hazır revize yok.';return}
  if(resultSize)$('empty').textContent=statusFilter==='acik'?'Açık revize kalmadı. Notları Tamamlanan bölümünde görebilirsin.':'Henüz tamamlanmış revize yok.'
 }
 const number=x=>Number((x.retouch?x.tags?.find(t=>/^L\d{4}[a-z]+$/.test(t))||'L0000':x.code).slice(1,5))||0;
 const byTime=(a,b)=>number(b)-number(a)||b.code.localeCompare(a.code);
 const actionBox=(x,compact=false)=>{
  const box=document.createElement('div');box.className='workButtons'+(compact?' smaller':'');
  for(const t of taskKeys){
   const b=document.createElement('button'),me=mine(x.code),on=!!pending(me,x.code,t);
   const checked=t==='k'&&!on&&!!complete[id(x.code,t,me.tasks?.[t])];
   b.type='button';b.dataset.job=t;b.textContent=checked?'Tekrar kontrol et':(on?'✓ ':'')+labels[t];
   b.setAttribute('aria-pressed',String(on));
   b.setAttribute('aria-label',x.code+' · '+(checked?'Tekrar kontrol et':labels[t]));
   b.title=on?'Talebimi geri al':t==='y'?'Aslı koru ve yeni bir çekim iste':t==='a'?'Aynı mekânı başka bir açıdan çekmemizi iste':'Katalogla karşılaştırılmasını iste';
   b.onclick=()=>{
    const row=mine(x.code),tasks={...row.tasks};
    if(pending(row,x.code,t))delete tasks[t];else tasks[t]=String(Date.now());
    const note=dlg.open&&current===x?$('note').value.trim():row.note;
    if(!save(x.code,row.choice,note,true,!!row.wow,tasks))return;
    if(dlg.open&&current===x){$('note').value=note;noteStatus();album.modal(x);showOthers()}
    draw();
    if(dlg.open&&current===x){
     $('pos').textContent=view.includes(x)?(view.indexOf(x)+1)+' / '+view.length:'—';
     viewer.notice(!tasks[t]?'Talep geri alındı':x.deviceOnly?'Bu cihazda bekliyor':labels[t]+' · Talep kaydediliyor')
    }
   };
   box.append(b)
  }
  return box
 };
 function updateModal(x){
  edition($('canvasBox'),x);
  let box=$('workArea');
  if(!box){box=document.createElement('section');box.id='workArea';$('revisionBox').before(box)}
  box.replaceChildren(actionBox(x));
  const issue=review(x);
  if(issue){
   const info=document.createElement('p');info.className='jobResult auditIssue';
   info.textContent=issue.label+' · '+issue.note;box.append(info)
  }
  const quick=$('quickAngle'),angle=box.querySelector('[data-job=a]');
  if(quick){
   quick.setAttribute('aria-pressed',angle.getAttribute('aria-pressed'));
   quick.setAttribute('aria-label',angle.getAttribute('aria-label'));
   quick.title=angle.title;
   quick.onclick=()=>angle.click()
  }
  if(hasVersion(x))box.prepend(versionButton(x));
  const p=document.createElement('div');p.className='workHint';p.role='status';
  const busy=mine(x.code).dirty;
  const text=Object.keys(labels).filter(t=>has(x,t)).map(t=>labels[t]);
  p.textContent=text.length?text.join(' · ')+' — '+(x.deviceOnly?'Bu cihazda, ortak kayıt bekleniyor':busy?(failed?'Bağlantı bekliyor':'Kaydediliyor…'):'Ortak sırada'):'Talepler ortak listeye eklenir. Asıl görsel korunur.';
  box.append(p);
  if(pending(mine(x.code),x.code,'a')){
   const link=document.createElement('button');
   link.type='button';link.className='angleNote';
   link.textContent='İstediğin açıyı nota ekle';
   link.onclick=()=>{$('note').focus();$('note').scrollIntoView({block:'center'})};
   box.append(link)
  }
  for(const t of taskKeys){
   for(const done of results(x,t)){
    if(t==='k'&&issue&&done.sonuc===issue.label+' · '+issue.note)continue;
    const info=document.createElement('p');info.className='jobResult';
    if(reviews[done.kod])info.classList.add('auditIssue');info.textContent=(t==='k'?'Kontrol sonucu':labels[t])+' · '+done.sonuc;
    if(done.kod&&done.kod!==x.code){const a=document.createElement('a');a.href='./?'+(mine(done.kod).tasks?.b?'sekme=onaylandi&':'')+'kod='+done.kod;a.textContent=' '+done.kod+' →';info.append(a)}
    box.append(info)
   }
  }
 }
 function checkCaption(el,x){
  if(task()!=='k')return;
  const box=document.createElement('div'),label=document.createElement('strong');
  const waiting=has(x,'k');
  box.className='checkCaption';
  label.textContent=x.code+' · '+(waiting?'Kontrol bekliyor':review(x)?.label||'Kontrol edildi');
  if(waiting||review(x))label.className='awaiting';
  box.append(label);
  for(const done of results(x,'k')){
   const note=document.createElement('p');note.textContent=done.sonuc;
   box.append(note)
  }
  (el.querySelector('.webMeta')||el).append(box)
 }
 const checkModes={all:'Tümü',pending:'Bekleyen',reviewed:'Kontrol edildi'};
 function checkTabs(){
  const bar=document.createElement('div');bar.id='checkTabs';
  bar.setAttribute('role','group');bar.setAttribute('aria-label','Kontrol durumu');
  for(const [key,label] of Object.entries(checkModes)){
   const b=document.createElement('button');b.type='button';b.dataset.check=key;
   b.setAttribute('aria-controls','grid');b.textContent=label;
   b.onclick=()=>{mode=key;reset()};
   bar.append(b)
  }
  $('pending').hidden=true;
  $('collectionInfo').before(bar)
 }
 function checkLists(lists){
  const waiting=lists.all.filter(x=>has(x,'k'));
  lists.pending=waiting;
  const open=new Set(waiting);
  lists.reviewed=lists.all.filter(x=>!open.has(x));
  for(const b of $('checkTabs').children){
   const key=b.dataset.check;
   b.textContent=checkModes[key]+' '+lists[key].length;
   b.setAttribute('aria-pressed',String(mode===key))
  }
 }
 let products=new URLSearchParams(location.search).get('grup')==='urun';
 const picked=new Map(),keys=new WeakMap();
 const teamKey=x=>'ref-'+(x.roomParent||x.code);
 const teamCard=(x,key)=>!!x.teamName&&teamKey(x)===key;
 function urls(x){
  if(!keys.has(x)){
   const arr=new Set((x.catalog||[]).filter(u=>/^https:\/\/so-mass\.com\/products\/[a-zA-Z0-9_-]+(?:\?[^#]*)?$/.test(u)));
   if(x.teamName)arr.add(teamKey(x));
   keys.set(x,arr.size?[...arr]:['ref-'+(x.cover||x.code)])
  }
  return keys.get(x)
 }
 function group(items){
  const groups=new Map();
  for(const x of items)for(const key of urls(x)){
   if(!groups.has(key)){const list=[];list.product=key;groups.set(key,list)}
   groups.get(key).push(x)
  }
  const cards=[...groups.values()];
  for(const list of cards){
   const front=x=>x.setShot==='front'||(x.setShot==='team'&&teamCard(x,list.product));
   if(list.some(front))list.sort((a,b)=>Number(front(b))-Number(front(a)));
   cardOrder.apply(list,front)
  }
  const team=cards.find(c=>teamCard(c[0],c.product));
  if(team&&cards.every(c=>c.some(x=>teamKey(x)===team.product)))
   cards.unshift(...cards.splice(cards.indexOf(team),1));
  return cardOrder.sortCards(cards,productName)
 }
 const productName=(key,x)=>teamCard(x,key)?x.teamName:
  key.split('?')[0]==='https://so-mass.com/products/silva-alcak-camli-vitrin-naturel-mese'?'Silva büfe · Alçak camlı vitrin | Natürel meşe':
  catalog[key.split('?')[0]]||(key.startsWith('ref-')?x.title:key.split('/products/')[1].split('?')[0].replaceAll('-',' ').replace(/^./,c=>c.toUpperCase()));
 function face(list){
  const query=fold($('q').value);
  const byCode=list.find(x=>x.code.toLowerCase()===query);
  const roomSearch=byCode?.teamName&&list.some(x=>x.setShot&&x.roomParent===byCode.code);
  return list.find(x=>x.code===picked.get(list.product))||(!roomSearch&&byCode)||list[0]
 }
 function remember(list,x){picked.set(list.product,x.code)}
 // Scroll only the thumbnail rail, never the surrounding page.
 function reveal(bar){
  const active=bar?.querySelector('[aria-pressed=true]');
  if(!active||!bar.isConnected)return;
  const r=active.getBoundingClientRect(),b=bar.getBoundingClientRect();
  if(r.left<b.left)bar.scrollLeft-=Math.ceil(b.left-r.left);
  else if(r.right>b.right)bar.scrollLeft+=Math.ceil(r.right-b.right)
 }
 function swipePhoto(photo,move){
  let start;
  const scaled=()=>window.visualViewport?.scale>1.01;
  photo.addEventListener('touchstart',e=>{
   start=e.touches.length===1&&!scaled()?e.touches[0]:null
  },{passive:true});
  photo.addEventListener('touchcancel',()=>{start=null},{passive:true});
  photo.addEventListener('touchend',e=>{
   const from=start,to=e.changedTouches[0];start=null;
   if(!from||!to||e.touches.length||from.identifier!==to.identifier||scaled())return;
   const dx=to.clientX-from.clientX,dy=to.clientY-from.clientY;
   if(Math.abs(dx)<36||Math.abs(dx)<Math.abs(dy)*1.35)return;
   if(e.cancelable)e.preventDefault();
   move(dx<0?1:-1)
  },{passive:false})
 }
 function productCard(el,x,list,actions){
  const key=list.product;
  el.classList.add('webCard');
  el.dataset.groupKey=key;
  el.querySelectorAll('.switchAngle,.roomCount').forEach(el=>el.remove());
  const body=document.createElement('div');body.className='webMeta';
  const heading=document.createElement('div');heading.className='productHeading';
  const a=document.createElement(key.startsWith('ref-')?'strong':'a');a.textContent=productName(key,x);a.className='productName';
  if(a.tagName==='A'){a.href=key;a.target='_blank';a.rel='noopener noreferrer';a.title='Ürünü SO-MASS’ta aç'}
  const i=list.indexOf(x);
  const tag=document.createElement('p');
  tag.textContent=x.code+' · '+(list.length>1?(i+1)+' / '+list.length:'1 kare')+
   (teamCard(x,key)?' · Takım':key.startsWith('ref-')?' · Ürün eşleşmesi bekliyor':urls(x).length>1?' · Takım':'')+
   (x.setShot?(x.setShot==='detail'?' · Detay':x.setShot==='angle'?' · Ek açı':' · Ön görünüm'):'');
  heading.append(a,tag);el.prepend(heading);
  const photo=el.querySelector('.photo');
  photo.onclick=el.querySelector('.openNotes').onclick=()=>zoom(x,false,false,list);
  if(list.length>1){
   const strip=document.createElement('div'),track=document.createElement('div');
   strip.className='productStrip';track.className='productTrack';
   strip.setAttribute('role','group');strip.setAttribute('aria-label',a.textContent+' · Ürün fotoğrafları');
   const active='.productTrack [aria-pressed=true]';
   function change(index,focus){
    const y=list[(index+list.length)%list.length];
    if(x===y)return;
    const left=track.scrollLeft,top=el.getBoundingClientRect().top;
    const next=pager.changeProduct(el,list,y);
    if(!next)return;
    const rail=next.querySelector('.productTrack');
    rail.scrollLeft=left;
    reveal(rail);
    if(focus)next.querySelector(focus)?.focus({preventScroll:true});
    const drift=next.getBoundingClientRect().top-top;
    if(Math.abs(drift)>1)window.scrollBy(0,drift)
   }
   function arrow(n){
    const b=document.createElement('button');b.type='button';b.className='miniNav '+(n<0?'back':'forward');
    b.textContent=n<0?'‹':'›';b.title=n<0?'Önceki kare':'Sonraki kare';b.setAttribute('aria-label',b.title);
    b.onclick=()=>change(i+n,n<0?'.miniNav.back':'.miniNav.forward');
    return b
   }
   list.forEach((y,j)=>{
    const b=document.createElement('button'),img=new Image();
    img.loading='lazy';img.src=y.src;img.alt=y.code;
    b.type='button';b.title=y.code+' · '+y.title;
    b.setAttribute('aria-label',b.title+' · '+(j+1)+' / '+list.length);
    b.setAttribute('aria-pressed',String(x===y));
    b.tabIndex=x===y?0:-1;
    b.onclick=()=>change(j,active);b.append(img);track.append(b)
   });
   strip.onkeydown=e=>{
    if(e.altKey||e.ctrlKey||e.metaKey)return;
    const idx={ArrowLeft:i-1,ArrowRight:i+1,Home:0,End:list.length-1}[e.key];
    if(typeof idx!=='number')return;
    e.preventDefault();change(idx,active)
   };
   swipePhoto(photo,n=>change(i+n));
   strip.append(arrow(-1),track,arrow(1));body.append(strip);
   if(!teamCard(x,key))cardOrder.button(body,el,list,a.textContent);
   if(i)requestAnimationFrame(()=>reveal(track))
  }
  const detail=document.createElement('div');detail.className='productDetail';detail.textContent=x.desc||x.title;body.append(detail);
  actions?.querySelectorAll('button:not(.var,.yok,.add)').forEach(e=>e.remove());
  if(!x.retouch&&!stats(x).blocked&&actions)body.append(actions);
  body.append(actionBox(x,true));el.append(body)
 }
 function toggleProducts(on){
  products=on;
  cardOrder.toggle(on);
  $('productView').setAttribute('aria-pressed',String(on));
  const url=new URL(location.href);
  if(on)url.searchParams.set('grup','urun');else if(url.searchParams.get('grup')==='urun')url.searchParams.delete('grup');
  history.replaceState(null,'',url);
  for(const b of $('groupFilter').children)b.setAttribute('aria-pressed',String(!on&&b.dataset.group===lib.grouping));
  for(const a of document.querySelectorAll('.lists a,#importNav a')){
   if(a.id==='onaylandiList')continue;
   const link=new URL(a.href);
   if(on)link.searchParams.set('grup','urun');else if(link.searchParams.get('grup')==='urun')link.searchParams.delete('grup');
   a.href=link.href
  }
  if(synced){shown=pageSize();draw()}
 }
 function addNav(key,label){
  const a=document.createElement('a');a.id=key+'List';a.href='./?sekme='+key;a.textContent=label;
  if(tab===key)a.setAttribute('aria-current','page');
  $('revisionList').after(a);return a
 }
 function shotTabs(){
  const bar=document.createElement('div');bar.id='shotTabs';
  bar.setAttribute('role','group');bar.setAttribute('aria-label','Çekim talebi');
  for(const kind of ['y','a','sonuc']){
   const btn=document.createElement('button');
   btn.type='button';btn.dataset.kind=kind;btn.setAttribute('aria-controls','grid');
   btn.onclick=()=>{
    const url=new URL(location.href);
    for(const query of [params,url.searchParams]){
     if(kind==='y')query.delete('talep');else query.set('talep',kind==='a'?'aci':'sonuc')
    }
    history.replaceState(history.state,'',url);
    document.title='SO-MASS · '+shotNames[kind];$('pageTitle').textContent=shotNames[kind];
    mode='all';reset()
   };
   bar.append(btn)
  }
  $('collectionInfo').before(bar)
 }
 function init(){
  const quick=document.createElement('button');
  quick.id='quickAngle';quick.type='button';
  quick.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 19H3L15 4M9 12a9 9 0 0 1 4 7M19 5v6m-3-3h6"/></svg><span>Açı ekle</span>';
  $('quickRev').after(quick);
  addNav('yeniden',labels.y);addNav('kontrol',labels.k);
  const finalList=addNav('onaylandi',approvalTitle);
  finalList.title='Son onayı verdiğin kareler';
  if(approvedPage){
   $('normalList').removeAttribute('aria-current');
   document.title='SO-MASS · '+approvalTitle;$('pageTitle').textContent=approvalTitle;
   $('pending').hidden=true
  }
  $('normalList').after(finalList,$('droppedList'),$('revisionList'),$('kontrolList'),$('yenidenList'));
  if(task()){
   $('normalList').removeAttribute('aria-current');
   const title=resultView()?shotNames.sonuc:labels[task()];
   document.title='SO-MASS · '+title;$('pageTitle').textContent=title
  }
  const b=document.createElement('button');b.id='productView';b.textContent='Ürün kartları';b.type='button';b.setAttribute('aria-controls','grid');b.onclick=()=>toggleProducts(true);
  $('groupFilter').before(b);
  for(const g of $('groupFilter').children)g.addEventListener('click',()=>{if(products)toggleProducts(false)});
  options();restoreFamily();
  toggleProducts(products);
  const tip=document.createElement('div');tip.id='collectionInfo';tip.setAttribute('role','status');$('grid').before(tip);
  if(task()==='k')checkTabs();
  if(tab==='yeniden')shotTabs();
  if(revisionPage)revisionControls();
  if(wowPage||modes.includes('reviewWow'))wowControls();
  const help=document.createElement('span');help.id='mainReviewer';help.textContent=primary()?'Ana tarayıcı':'Ortak galeri';
  help.title='Ana tarayıcının Kalsın ve Gitsin kararları öncelikli. Diğer oylar korunur.';$('status').before(help);
  const chosen=document.querySelector('.lists [aria-current=page]');
  if(chosen)requestAnimationFrame(()=>{const bar=chosen.parentNode;if(chosen.offsetLeft-bar.offsetLeft+chosen.offsetWidth>bar.clientWidth)bar.scrollLeft=Math.max(0,chosen.offsetLeft-bar.offsetLeft-15)});
 }
 let approvalSnapshot='';
 function counters(items){
  const finished=items.filter(approved),all=items.filter(x=>!approved(x));
  const snapshot=finished.map(x=>x.code).join(',');
  if(snapshot!==approvalSnapshot){
   approvalSnapshot=snapshot;
   $('versionCompare')?.close()
  }
  const finalList=$('onaylandiList');
  finalList.textContent=approvalTitle+' '+finished.length;
  finalList.href='./?sekme=onaylandi&grup=kareler';
  const active=all.filter(revisionOpen);
  $('revisionList').textContent='Revize'+(revisions.ready?' '+active.length:'');
  $('revisionList').title='Açık revizeler ve tamamlanan işler';
  $('kontrolList').textContent=labels.k+' '+all.filter(marked).length;
  const counts={y:all.filter(x=>has(x,'y')).length,a:all.filter(x=>has(x,'a')).length};
  const done=all.filter(x=>origin(x));
  counts.sonuc=done.filter(x=>sources.has(x.code)).length;
  $('yenidenList').textContent=labels.y+' '+counts.y+(counts.a?' · Ek açı '+counts.a:'');
  if(tab==='yeniden')for(const b of $('shotTabs').children){
   const kind=b.dataset.kind;
   b.textContent=shotNames[kind]+' '+counts[kind];
   b.setAttribute('aria-pressed',String(shotFilter()===kind))
  }
  const hint=$('collectionInfo'),f=source();
  let line='';
  if(f==='Yeni çekimler'){
   const shots=all.filter(newShot),count=shots.filter(x=>!stats(x).blocked).length;
   line=shots.length+' çekim · '+count+' seçimde · '+(shots.length-count)+' Gitsinler’de. Rötuşlar Revize bölümünde.'
  }
  if(task())line=task()==='a'?'Aynı ürün ve mekân korunur. Yeni açı aynı gruba eklenir.':task()==='y'?'Yeni çekim talepleri. Orijinal kareler korunur.':'Kontrol sonuçlarını fotoğrafların altında görebilirsin.';
  if(resultView())line=counts.sonuc+' ana çekim · '+(done.length-counts.sonuc)+' ek açı. İki görseli yan yana açmak için fotoğraftaki etikete dokun.';
  if(approvedPage)line='Bu tarayıcıda onayladığın kareler yalnızca burada görünür. Onayı geri aldığında kare önceki listelerine döner.';
  if(products)line+=(line?'  ·  ':'')+'Eklensin, seçili kareyi site için işaretler. Mağazada yayımlamaz.';
  hint.textContent=line;hint.hidden=!line
  const pairs=done.filter(t=>sources.has(t.code)&&canCompare(t));
  if(resultView()&&pairs.length){
   const button=document.createElement('button');
   button.id='compareRetakes';button.type='button';button.textContent='Karşılaştır';
   button.setAttribute('aria-haspopup','dialog');
   button.onclick=()=>{
    const p=view.find(t=>sources.has(t.code)&&canCompare(t))||view.find(t=>origin(t)&&canCompare(t))||pairs.sort((a,b)=>b.code.localeCompare(a.code))[0];
    if(p)editions(p,origin(p))
   };
   hint.prepend(button)
  }
  if(!tab&&!f&&!revisionPage&&!wowPage&&!products&&pairs.length){
   const link=document.createElement('a');
   link.id='retakeLink';link.href='?sekme=yeniden&talep=sonuc&grup=kareler';
   link.textContent=pairs.length+' yeni çekimi orijinalleriyle karşılaştır';
   hint.append(link);hint.hidden=false
  }
 }
 function editionFilter(x,q,room){
  return editionSearch(x,q)??((room&&room===x.room)||x.search.includes(q)||revisions.notes(x).some(n=>fold(n).includes(q)))
 }
 return {roomVersion:x=>readyView()&&hasVersion(x)?versionUrl(x):null,approved,belongs,review,editionFilter,resultView,versionCard,wowItems,wowEmpty,revisionFilter,revisionOpen,revisionEmpty,urls,primary,mainPerson,options,source,collectionNames,decode,encode,sig,hasTasks,has,task,newShot,inView,visibleSource,byTime,updateModal,group,face,remember,reveal,productCard,init,counters,checkLists,checkCaption,marked,get products(){return products}}
})();

{const css=document.createElement("style");css.textContent="#mainReviewer {font:600 12px system-ui;color:#335d4e;padding:4px 10px;border-radius:20px;background:#e8ede7;margin-left:auto;margin-right:9px;white-space:nowrap}\n#app.library .lists{flex-wrap:wrap;gap:1px 17px}\n#app.library .lists a {white-space:nowrap}\n#app.library .viewBar{justify-content:flex-start;gap:5px}\n#app.library #viewCount{margin-left:auto}\n#app.library #productView {display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:7px 13px;font-size:14px;font-weight:650;border:1px solid #82a295;min-height:38px;background:#edf4ef;border-radius:7px;color:#204b3d;white-space:nowrap}\n#app.library #productView::before{content:\"\";width:13px;height:14px;border:1.5px solid currentColor;border-radius:2px;background:linear-gradient(currentColor,currentColor) center 69%/9px 1.5px no-repeat,linear-gradient(currentColor,currentColor) 2px 90%/5px 1px no-repeat}\n#app.library #productView[aria-pressed=false]:hover{background:#dfede3}\n#app.library #productView[aria-pressed=true] {background:#25493d;color:white}\n#collectionInfo,.workHint{font:13px/1.5 -apple-system,BlinkMacSystemFont,\"Segoe UI\",sans-serif;color:#59665d}\n#collectionInfo{margin:0 0 14px}\n#retakeLink{display:inline-flex;align-items:center;min-height:36px;font-weight:600;color:#245542;text-underline-offset:3px}\n#retakeLink::after{content:' →';margin-left:7px}\n#workArea{margin:8px 0 13px}\n#workArea .workHint{margin-top:6px}\n#app .workButtons{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}\n#app .workButtons button,#app.library .webMeta .placement button{border:1px solid #bccac1;border-radius:7px;color:#214d3e;background:#fafbf8;min-height:38px;font:600 13px/1.2 system-ui;padding:7px 4px}\n#app .workButtons button:enabled:hover,#app.library .webMeta .placement button:enabled:hover{background:#edf3ed}\n#app .workButtons button[aria-pressed=true],#app.library .webMeta .placement button[aria-pressed=true]{background:#25493d;color:white;border-color:#25493d}\n#app.library #grid.productGrid {display:grid;grid-template-columns:repeat(auto-fill,minmax(264px,1fr));gap:22px 15px;align-items:stretch}\n#app.library #grid.productGrid:after{display:none}\n#app.library #grid article.webCard{border:1px solid #e1ded5;border-radius:10px;overflow:hidden;background:#fffefa;display:flex;flex-direction:column;min-width:0;max-width:none}\n#app.library #grid .webCard .photo{aspect-ratio:4/5;background:#efede7}\n#app.library #grid .webCard .webMeta{padding:12px;display:flex;flex-direction:column;gap:9px;flex:1}\n#app.library #grid .webCard{align-self:stretch}\n@supports (grid-template-rows:subgrid){\n #app.library #grid.productGrid article.webCard:not(:has(.restore)){\n  display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:subgrid;grid-row:span 3;row-gap:0\n }\n}\n#app .productHeading{display:flex;flex-direction:column;gap:6px;padding:12px;justify-content:space-between}\n#app .productHeading .productName{font:600 16px/1.3 system-ui;color:#243931;text-decoration:none;overflow-wrap:anywhere}\n#app .productHeading a.productName:hover{text-decoration:underline}\n#app .webMeta .productDetail{font:13px/1.4 system-ui;color:#6f6b61;margin-bottom:auto;overflow-wrap:anywhere}\n#app .productHeading p{font:600 12px/1.25 system-ui;color:#426555;margin:0}\n#app .webMeta .placement{display:grid;grid-template-columns:1fr .65fr 1fr;gap:4px;margin:0}\n#app.library #grid .webCard:has(.productTrack) .photo{touch-action:pan-y pinch-zoom}\n#app .webMeta .productStrip{display:flex;gap:4px;min-width:0;align-items:center}\n#app .webMeta .productTrack{display:flex;flex:1;min-width:0;gap:4px;container-type:inline-size;justify-content:safe center;scroll-snap-type:x mandatory;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:none}\n#app .webMeta .productTrack::-webkit-scrollbar{display:none}\n#app .webMeta .productStrip button{box-sizing:border-box;flex:0 0 44px;height:54px;min-width:0;padding:2px;border-radius:6px;background:transparent;border:2px solid transparent}\n#app .webMeta .productStrip button.miniNav{flex-basis:32px;font:500 24px/1 system-ui;background:#f3f3ee;color:#284a3c;height:46px}\n#app.library .webMeta .productTrack button{scroll-snap-align:start}\n#app .webMeta .productStrip button:focus-visible{outline:2px solid #397c66;outline-offset:-2px}\n#app .webMeta .productStrip button[aria-pressed=true]{border-color:#25493d}\n#app .webMeta .productStrip img{display:block;width:100%;height:100%;object-fit:contain;border-radius:2px}\n#app.library #grid .webCard .imageTools{opacity:1;visibility:visible}\n#app.library #grid .webCard .decisionBadge{bottom:52px}\n@media(max-width:1010px){\n #app.library .lists{flex-wrap:nowrap}\n #app.library .viewBar{gap:4px}\n #app.library #groupFilter{flex-wrap:wrap;max-width:100%;gap:2px}\n #app.library #groupFilter button,#app.library #productView{padding:7px 9px;font-size:13px}\n}\n@media(max-width:760px){\n #app.library .top{gap:4px;flex-wrap:wrap}\n #app.library #status{font-size:11px}\n #mainReviewer{margin-right:1px;font-size:11px;padding:3px 6px}\n #app.library #grid.productGrid{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 7px}\n #app.library #grid .webCard .webMeta{padding:8px;gap:6px}\n #app .productHeading{padding:9px;gap:4px}\n #app .productHeading .productName{font-size:14px}\n #app .webMeta .productDetail,#app .productHeading p{font-size:12px}\n #app.library #grid .webCard .decisionBadge{bottom:6px}\n #app.library #grid .webCard .frame{margin-bottom:48px}\n #app.library #grid .webCard .frame .imageTools{padding:0 3px}\n #app.library #grid .webCard .pick button{font-size:14px;padding:1px}\n #app.library #grid .webCard .mobileLabel{font-size:11px}\n #app.library .webMeta .placement{display:flex;flex-wrap:wrap}\n #app.library .webMeta .placement button{flex:1 auto;padding:4px;font-size:12px}\n #app.library .webMeta .workButtons{grid-template-columns:1fr;gap:4px}\n #app.library .webMeta .productStrip,#app.library .webMeta .productTrack{gap:2px}\n #app.library .webMeta .productStrip button{flex-basis:39px;height:47px;padding:1px}\n #app.library .webMeta .productStrip button.miniNav{flex-basis:29px}\n #app.library #viewCount{width:100%;margin:4px 0}\n}\n@media(max-width:365px){#app.library #grid.productGrid{grid-template-columns:minmax(0,1fr)}#mainReviewer{margin-left:0}}\n#app .workButtons button[aria-pressed=true]:enabled:hover,#app.library .webMeta .placement button[aria-pressed=true]:enabled:hover{color:white;background:#194132}\n#app.library .viewBar #groupFilter{order:0}\n#app.library .viewBar #productView{order:-1;margin-right:4px}\n#app.library .viewBar #viewCount{order:2}\n#app.library .lists{flex-wrap:nowrap;overflow:auto;scrollbar-width:thin}\n#app.library #grid .webCard .decisionBadge{max-width:calc(100% - 18px);overflow:hidden;white-space:nowrap;text-overflow:ellipsis}\n#app.library .webMeta .placement button:disabled{opacity:.62}\n@media(max-width:760px){\n #app.library .viewBar{gap:2px;margin-bottom:7px}\n #app.library .viewBar #productView{gap:4px;margin-right:1px}\n #app.library .viewBar #groupFilter{display:contents}\n #app.library .viewBar button:is(#productView,[data-group]){font-size:12px;min-height:36px;padding:7px 6px}\n #app.library .viewBar #viewCount{font-size:12px}\n #app.library #grid .webCard .decisionBadge{white-space:normal}\n}\n@media(max-width:355px){#app.library .viewBar button:is(#productView,[data-group]){font-size:11px;padding:6px 4px}}\n@media(max-width:355px){#app.library #productView::before{display:none}}\n\n/* Fit whole photos between the two arrows, including at two-column phone widths. */\n#app.library .webMeta .productStrip .productTrack{gap:3px}\n#app.library .webMeta .productStrip .productTrack button{flex-basis:calc((100% - 3px)/2)}\n@container(min-width:114px){#app.library .webMeta .productStrip .productTrack button{flex-basis:calc((100% - 6px)/3)}}\n@container(min-width:161px){#app.library .webMeta .productStrip .productTrack button{flex-basis:calc((100% - 9px)/4)}}\n@container(min-width:202px){#app.library .webMeta .productStrip .productTrack button{flex-basis:calc((100% - 12px)/5)}}\n@container(min-width:246px){#app.library .webMeta .productStrip .productTrack button{flex-basis:calc((100% - 15px)/6)}}\n#app #zoom :is(#prev,#next):disabled{opacity:.28;cursor:default}\n:is(#checkTabs,#revisionTabs,#wowTabs,#shotTabs){display:flex;gap:6px;flex-wrap:wrap;margin:14px 0 9px}\n:is(#checkTabs,#revisionTabs,#wowTabs,#shotTabs) button{background:transparent;border:1px solid #becdc4;border-radius:8px;padding:7px 13px;color:#244a3d;font-size:14px;min-height:40px;white-space:nowrap}\n:is(#checkTabs,#revisionTabs,#wowTabs,#shotTabs) button[aria-pressed=true]{background:#25493d;border-color:#25493d;color:#fff}\n#app.library #grid .checkCaption{display:block;margin:10px 0 18px;color:#423f37;font:14px/1.48 system-ui;overflow-wrap:anywhere;text-align:left}\n#app.library #grid .checkCaption strong{display:block;color:#235443;font:650 13px/1.4 system-ui}\n#app.library #grid .checkCaption strong.awaiting{color:#80501e}\n#app.library #grid .checkCaption p{margin:6px 0 0}\n#app.library #grid .webMeta .checkCaption{margin:5px 0 0;padding-top:9px;border-top:1px solid #deded5}\n#workArea .jobResult{color:#234939;background:#eaf0eb;padding:10px 12px;font-size:14px;line-height:1.5;border-radius:8px}\n@media(max-width:600px){\n :is(#checkTabs,#revisionTabs,#wowTabs,#shotTabs){gap:4px}\n :is(#checkTabs,#revisionTabs,#wowTabs,#shotTabs) button{font-size:12px;padding:5px 7px;flex:1 1 auto;min-height:42px}\n #app.library #grid .checkCaption{font-size:13px;margin:6px 3px 14px}\n #app.library #grid .checkCaption strong{font-size:12px}\n}\n\n#app.library #cardSort{width:auto;max-width:100%;min-height:38px;font-size:14px;color:#264c40;border-color:#b5c4ba;background-color:#fffefa}\n#app.library #grid .webMeta button.sortPhotos{display:block;align-self:stretch;min-height:40px;padding:7px 4px;border:1px solid #a3b7ac;background:#f5f8f4;color:#234b3d;font:600 14px/1.25 system-ui;border-radius:8px}\n#app.library #grid .webMeta button.sortPhotos:hover{background:#e4eee6}\n#photoOrder{width:min(605px,96vw);max-width:96vw;max-height:90vh;max-height:90dvh;box-sizing:border-box;overflow:hidden;padding:0;border-radius:17px;color:#263e33;background:#fffefa;box-shadow:0 20px 75px #1117}\n#photoOrder[open]{display:flex;flex-direction:column}\n#photoOrder .orderHead,#photoOrder .orderFoot{padding:18px 21px;flex:none}\n#photoOrder h2{font:640 22px/1.2 system-ui;letter-spacing:-.03em;margin:0 0 7px}\n#photoOrder .orderName{display:block;font:550 16px/1.4 system-ui;overflow-wrap:anywhere}\n#photoOrder p{font:400 14px/1.4 system-ui;color:#4e5e53;margin:6px 0 0}\n#photoOrder .orderRows{overflow:auto;overscroll-behavior:contain;min-height:0;margin:0;padding:0;list-style:none;border-block:1px solid #deded5}\n#photoOrder .orderRow{display:flex;align-items:center;gap:12px;padding:8px 18px;border-bottom:1px solid #e8e7df;position:relative}\n#photoOrder .orderRow:first-child{background:#eef4ee}\n#photoOrder .orderRow:last-child{border-bottom:0}\n#photoOrder .orderRow.moving{background:#d7e7d6}\n#photoOrder .dropBefore{box-shadow:inset 0 3px #235443}\n#photoOrder .dropAfter{box-shadow:inset 0 -3px #235443}\n#photoOrder .dragHandle{display:flex;align-items:center;gap:10px;touch-action:none;user-select:none;-webkit-touch-callout:none;cursor:grab}\n#photoOrder .moving .dragHandle{cursor:grabbing}\n#photoOrder .position{min-width:1.4em;text-align:center;font:600 15px system-ui;pointer-events:none}\n#photoOrder .dragHandle img{width:68px;height:85px;object-fit:contain;background:#edece7;border-radius:5px;pointer-events:none}\n#photoOrder .orderCode{font:600 14px system-ui}\n#photoOrder .moveButtons,#photoOrder .orderActions{display:flex;margin-left:auto;gap:6px}\n#photoOrder button{font:550 14px system-ui;padding:8px 11px;min-height:44px}\n#photoOrder .first:disabled{opacity:1;color:#27523f;border-color:transparent;background:transparent}\n#photoOrder .orderActions{gap:8px;justify-content:flex-end}\n#photoOrder .orderStatus{margin:0 0 10px}\n#photoOrder button.saveOrder{padding-inline:19px}\n@media(max-width:520px){\n #app.library #cardSort{font-size:14px;min-height:40px;padding:6px 9px}\n #app.library #grid .webMeta button.sortPhotos{font-size:14px;min-height:43px}\n #photoOrder .orderHead,#photoOrder .orderFoot{padding:13px}\n #photoOrder .orderRow{gap:5px;padding:6px 8px;display:grid;grid-template-columns:auto 1fr;grid-template-rows:auto auto}\n #photoOrder .dragHandle{grid-row:1/3;gap:5px}\n #photoOrder .orderCode{margin-left:6px}\n #photoOrder .moveButtons{margin:0;gap:4px}\n #photoOrder .moveButtons button{flex:1 0 auto;padding:7px 4px;min-width:38px}\n #photoOrder .dragHandle img{width:62px;height:78px}\n #photoOrder .orderActions button{flex:1 1 auto;padding:8px}\n}\n@media(max-height:490px){#photoOrder .orderHead p,#photoOrder .orderName{display:none}#photoOrder .orderHead,#photoOrder .orderFoot{padding:6px 14px}#photoOrder .orderStatus{margin-bottom:4px}}\n\n#wowTabs button{display:inline-flex;align-items:center;justify-content:center;gap:7px;font-weight:600}\n#wowTabs button[aria-pressed=true]{background:#fff0c9;color:#633900;border-color:#b97813}\n#wowTabs button span{font-size:.92em;font-variant-numeric:tabular-nums;padding:2px 7px;border-radius:12px;background:#e7ede9}\n#wowTabs button[aria-pressed=true] span{background:#ffda86}\n@media(max-width:480px){\n #wowTabs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}\n #wowTabs button{padding-inline:3px;gap:4px;white-space:normal;min-height:44px}\n #wowTabs button span{padding-inline:5px}\n}\n#app.library .versionButton{display:block;background:#e5efe9;border:1px solid #b3c9bd;border-radius:7px;color:#1a4e3d;width:100%;padding:8px 4px;margin:6px 0 8px;min-height:40px;font-weight:650;font-size:14px}\n#app.library .versionButton:hover{background:#d3e8dc}\n#versionCompare{background:#f8f7f3;border:0;border-radius:16px;padding:10px;width:min(920px,96vw);height:95dvh;max-height:95dvh;box-sizing:border-box;color:#232823;margin:auto;overscroll-behavior:contain}\n#versionCompare[open]{display:flex;flex-direction:column;gap:8px}\n#versionCompare::backdrop{background:rgba(14,17,15,.84)}\n#versionCompare header,#versionCompare .versionActions{display:flex;position:static;gap:7px;align-items:center;justify-content:center;padding:0;border:none;background:transparent}\n#versionCompare strong{flex:1;text-align:center;font-size:16px}\n#versionCompare button,#versionCompare a{display:inline-flex;justify-content:center;align-items:center;box-sizing:border-box;min-width:44px;min-height:44px;font-size:15px;border-radius:9px;border:1px solid #c3cec5;background:#fff;color:#234639;padding:5px;font-weight:600;text-decoration:none}\n#versionCompare header button{font-size:25px}\n#versionCompare .versionActions>*{flex:1}\n#versionCompare button[aria-pressed=true]{background:#245741;color:white;border-color:#245741}\n#versionCompare .versionStage{flex:1;min-height:0;position:relative;display:grid;place-items:center;touch-action:pan-y pinch-zoom}\n#versionCompare .versionStage canvas{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}\n#versionCompare .versionStage img{position:absolute;inset:0;width:100%;height:100%;max-height:none;object-fit:contain}\n#versionCompare .versionStage span{position:relative;padding:5px;background:#fff}\n#versionCompare p{text-align:center;font-size:14px;color:#34473c;line-height:1.4;margin:0}\nbody:has(#versionCompare[open]){overflow:hidden}\n@media(max-width:760px){\n #versionCompare{width:100vw;max-width:none;height:100dvh;max-height:100dvh;padding:max(6px,env(safe-area-inset-top)) 8px max(8px,env(safe-area-inset-bottom));border-radius:0}\n #revisionTabs{display:grid;grid-template-columns:1fr 1fr}\n}\n\n#app #zoom #mobileActions #quickAngle[aria-pressed=true]{background:#addbe5;color:#103640}\n#app #zoom .angleNote{font-size:13px;border:0;color:#245642;background:none;text-decoration:underline;text-underline-offset:3px;padding:9px 0}\n@media(max-width:360px){#app #zoom #mobileActions button{font-size:11px}}\n\n#app.library #grid .frame .edition,#app #zoom #canvasBox .edition{\n position:absolute;inset:51px auto auto 9px;display:inline-flex;align-items:center;\n z-index:4;min-height:29px;min-width:0;width:auto;height:auto;line-height:1.2;\n border:1px solid #ffffff50;border-radius:16px;padding:5px 10px;box-sizing:border-box;\n font:600 12px/1.2 system-ui;letter-spacing:.01em;color:white;cursor:pointer;\n background:rgba(27,59,52,.92);box-shadow:0 1px 5px #0002;white-space:nowrap\n}\n#app #zoom #canvasBox .edition{inset:10px auto auto 10px;min-height:36px;font-size:13px}\n#app.library #grid .frame .edition.isSource,#app #zoom #canvasBox .edition.isSource{background:rgba(71,49,35,.91)}\n#app #zoom #canvasBox:has(#regions.drawing) .edition{display:none}\n#versionCompare.editions .versionActions{overflow-x:auto;justify-content:flex-start;flex-shrink:0}\n#versionCompare.editions .versionActions button{flex:1 0 auto;font-size:14px;white-space:nowrap}\n@media(max-width:700px){\n #app.library #grid .frame .edition{inset:40px auto auto 5px;padding:4px 7px;font-size:11px;min-height:27px}\n}\n\n#versionCompare.editions{width:min(1560px,98vw);max-width:100vw;gap:9px;overflow:hidden}\n#versionCompare.editions header{padding-left:44px}\n#versionCompare.editions .compareBar{display:flex;align-items:center;gap:9px;min-width:0}\n#versionCompare.editions .compareBar span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:center;font-size:14px}\n#versionCompare.editions .compareBar button{font-size:21px}\n#versionCompare .pairStage{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:minmax(0,1fr);flex:1;min-height:0;gap:10px;touch-action:pan-y pinch-zoom}\n#versionCompare .pairStage section{padding:0;margin:0;min-height:0;min-width:0;display:flex;flex-direction:column;gap:6px}\n#versionCompare .pairStage section[hidden],#versionCompare.pairSingle select{display:none}\n#versionCompare .pairStage select{font-size:14px;box-sizing:border-box;border-radius:9px;max-width:100%;min-width:0;min-height:44px;color:#234639;border:1px solid #bdc9c1;background:#fff;padding:0 10px;text-overflow:ellipsis;font-weight:600;cursor:pointer}\n#versionCompare.pairSingle .pairStage{grid-template-columns:minmax(0,1fr)}\n#versionCompare .pairStage .comparePhoto{flex:1;display:grid;place-items:center;position:relative;min-height:0;border:none;padding:0;overflow:hidden;background:#edeae3;cursor:zoom-in}\n#versionCompare .comparePhoto img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;max-height:none}\n#versionCompare.pairSingle .pairStage .comparePhoto{cursor:zoom-out}\n#versionCompare .comparePhoto span{z-index:1}\n#versionCompare .comparePhoto span[hidden]{display:none}\n#compareRetakes{display:inline-flex;align-items:center;min-height:42px;padding:5px 14px;margin:4px 10px 4px 0;background:#244d3e;color:white;font-size:14px;font-weight:600;border:0;border-radius:9px}\n#versionCompare.editions .versionActions button{padding-inline:12px}\n@media(max-width:680px){\n #versionCompare.editions{width:100vw;gap:5px}\n #versionCompare .pairStage{gap:4px}\n #versionCompare .pairStage select{padding:0 2px;font-size:13px}\n #versionCompare.editions .versionActions button{font-size:12px;padding:4px 6px}\n #versionCompare.editions .compareBar span{font-size:12px}\n #versionCompare.editions:not(.pairSingle) .pairStage{flex:0 1 calc(67vw + 52px);min-height:0}\n #versionCompare.editions:not(.pairSingle){justify-content:center}\n}\n@media(max-height:520px){\n #versionCompare.editions{display:grid;grid-template-columns:1fr 1fr;grid-template-rows:44px minmax(0,1fr) 46px}\n #versionCompare.editions .pairStage,#versionCompare.editions .versionActions{grid-column:1/-1}\n #versionCompare.editions header{grid-area:1/2}\n #versionCompare.editions .compareBar{grid-area:1/1}\n}\n\n#app #zoom #canvasBox .edition::after{content:' · Karşılaştır'}\n#versionCompare.editions .vikingReview{color:#864522;font-size:13px}\n@media(max-width:680px) and (min-height:560px){\n #versionCompare.editions .versionActions{flex-wrap:wrap;gap:4px}\n #versionCompare.editions .versionActions button{flex:1 1 auto}\n}\n\n#app #zoom #workArea .jobResult.auditIssue{background:#fff0dd;color:#713515}\n#versionCompare.editions .vikingReview{line-height:1.35;max-height:12vh;overflow:auto;margin:0}\n\n#app.library .lists #onaylandiList{font-weight:650;color:var(--forest);font-variant-numeric:tabular-nums}\n#app.library #zoom #pick{grid-template-columns:1fr 1fr 1.24fr}\n#app.library #zoom #approveFrame{background:#ebf3ee;border:1px solid #88aa99;color:#1e4e3d;font-weight:650}\n#app.library #zoom #approveFrame[aria-pressed=true]{background:#194d3d;border-color:#194d3d;color:white}\n#app.library #zoom #approveFrame:disabled{opacity:.6}\n@media(max-width:760px),(max-height:540px) and (pointer:coarse){\n #app.library #zoom #mobileActions{flex-wrap:wrap}\n #app.library #zoom #mobileActions #approveFrame{order:-1;flex:0 0 100%;min-height:42px;font-size:14px;flex-direction:row}\n #app.library #zoom #mobileActions #approveFrame[aria-pressed=true]{background:#a5ebc2;color:#0a2e20}\n}\n\n@media(min-width:761px){\n #app.library #gridUndo.approvalMove:not([hidden]){\n  display:flex;position:fixed;z-index:80;bottom:24px;left:50%;transform:translateX(-50%);\n  align-items:center;gap:16px;padding:4px 5px 4px 18px;border-radius:30px;\n  color:#fff;background:#172720f5;font-size:14px;box-shadow:0 5px 18px #14251f26\n }\n #app.library #gridUndo.approvalMove button{background:#f6f5ef;color:#1a4336;font-weight:600;border-radius:24px;min-height:40px}\n}\n";document.head.append(css)}
