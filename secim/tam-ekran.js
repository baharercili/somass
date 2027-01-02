// SO-MASS · Full-size viewer. Only the active image is loaded.
(()=>{
 'use strict';
 if(!window.HTMLDialogElement||!HTMLDialogElement.prototype.showModal||document.getElementById('smFull'))return;
 const byId=id=>document.getElementById(id);
 const icon=d=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+d+'"/></svg>';
 const expand=icon('M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5');
 const dlg=document.createElement('dialog');
 dlg.id='smFull';dlg.setAttribute('aria-label','Tam ekran fotoğraf');
 dlg.innerHTML='<div class="smStage" tabindex="-1">'+
 '<div class="smScroll"><img alt="" draggable="false"></div><div hidden class="smWait" role="status"></div>'+
 '<div class="smTools"><span class="smCount"></span><div class="smActions">'+
 '<button type="button" class="smSize" aria-label="Yakınlaştır"></button>'+
 '<button type="button" class="smClose" autofocus aria-label="Tam ekrandan çık" title="Kapat (Esc)">'+icon('M6 6l12 12M6 18L18 6')+'</button></div>'+
 '<button type="button" class="smPrev" aria-label="Önceki fotoğraf">'+icon('M15 5l-7 7 7 7')+'</button>'+
 '<button type="button" class="smNext" aria-label="Sonraki fotoğraf">'+icon('M9 5l7 7-7 7')+'</button>'+
 '<div class="smName" aria-live="polite"></div></div></div>';
 document.body.append(dlg);
 const ui=q=>dlg.querySelector('.sm'+q),stage=ui('Stage'),pane=ui('Scroll'),tools=ui('Tools'),size=ui('Size'),wait=ui('Wait');
 let photo=pane.querySelector('img'),read,advance,release,native=false,sequence=0,large=false,swipe,drag,delay,ignore=false;
 function scale(on){
  large=on;pane.classList.toggle('smLarge',on);
  size.setAttribute('aria-pressed',String(on));
  size.setAttribute('aria-label',size.title=on?'Ekrana sığdır':'Yakınlaştır');
  size.innerHTML=on?icon('M9 4v5H4m11-5v5h5m0 6h-5v5M4 15h5v5'):icon('M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0zm-2 5 6 6M7 10h6m-3-3v6');
  if(on&&photo.naturalWidth){
   const ratio=2.25*Math.min(pane.clientWidth/photo.naturalWidth,pane.clientHeight/photo.naturalHeight);
   photo.style.width=Math.round(photo.naturalWidth*ratio)+'px';photo.style.height=Math.round(photo.naturalHeight*ratio)+'px';
   pane.scrollLeft=(pane.scrollWidth-pane.clientWidth)/2;pane.scrollTop=(pane.scrollHeight-pane.clientHeight)/2
  }else{photo.style.width=photo.style.height='';pane.scrollTop=pane.scrollLeft=0}
 }
 function paint(){
  const data=read();if(!data||!data.src){exit();return}
  const {src,alt,number,total,preview}=data;
  swipe=drag=null;tools.hidden=false;
  ui('Count').textContent=number+' / '+total;ui('Name').textContent=alt;
  ui('Prev').hidden=ui('Next').hidden=total<2;
  const img=new Image();img.alt=alt;img.draggable=false;img.decoding='async';
  photo.replaceWith(img);photo=img;scale(false);
  clearTimeout(delay);wait.hidden=true;
  delay=setTimeout(()=>{wait.hidden=false;wait.textContent='Yükleniyor…'},350);
  img.onload=()=>{if(photo!==img)return;clearTimeout(delay);wait.hidden=true;if(large)scale(true)};
  img.onerror=()=>{
   if(photo!==img)return;
   if(preview&&preview!==src&&img.getAttribute('src')===src){img.src=preview;return}
   clearTimeout(delay);wait.textContent='Fotoğraf yüklenemedi.';wait.hidden=false
  };
  img.src=src
 }
 function change(delta){
  if(!dlg.open||ui('Next').hidden)return;
  if(advance(delta)!==false)paint()
 }
 function exit(){
  if(!dlg.open)return;
  sequence++;clearTimeout(delay);swipe=drag=null;
  const done=release;read=advance=release=null;
  if(document.fullscreenElement===stage)document.exitFullscreen().catch(()=>{});
  native=false;dlg.close();photo.onload=photo.onerror=null;photo.removeAttribute('src');done?.()
 }
 function open(get,move,done){
  if(dlg.open)return;
  read=get;advance=move;release=done;tools.hidden=false;ignore=false;
  dlg.showModal();paint();
  if(!dlg.open)return;
  const ticket=++sequence;
  // The inner stage can enter native fullscreen. The modal fills the viewport on iPhone and embedded browsers.
  if(document.fullscreenEnabled&&!document.fullscreenElement&&stage.requestFullscreen){
   try{stage.requestFullscreen().then(()=>{
    if(ticket!==sequence){if(!dlg.open&&document.fullscreenElement===stage)document.exitFullscreen().catch(()=>{});return}
    native=document.fullscreenElement===stage
   }).catch(()=>{})}catch{}
  }
 }
 document.addEventListener('fullscreenchange',()=>{
  if(document.fullscreenElement===stage)native=true;
  else if(native&&dlg.open)exit()
 });
 window.addEventListener('resize',()=>{if(dlg.open&&large)scale(true)});
 dlg.addEventListener('cancel',e=>{e.preventDefault();exit()});
 ui('Close').onclick=exit;ui('Next').onclick=()=>change(1);ui('Prev').onclick=()=>change(-1);
 size.onclick=()=>scale(!large);
 dlg.addEventListener('keydown',e=>{
  e.stopPropagation();if(e.altKey||e.ctrlKey||e.metaKey)return;
  if(e.key==='Escape'||e.key.toLowerCase()==='f'){e.preventDefault();exit()}
  else if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();change(e.key==='ArrowRight'?1:-1)}
  else if(['+','=','-','0'].includes(e.key)){e.preventDefault();scale(['+','='].includes(e.key))}
  else if(e.key==='Tab'&&tools.hidden)tools.hidden=false
 });
 pane.addEventListener('click',()=>{
  if(ignore){ignore=false;return}
  if(!tools.hidden)stage.focus({preventScroll:true});tools.hidden=!tools.hidden
 });
 pane.addEventListener('pointerdown',e=>{
  ignore=false;
  if(e.pointerType!=='mouse'||!large||e.button!==0)return;
  pane.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,pane.scrollLeft,pane.scrollTop]
 });
 pane.addEventListener('pointermove',e=>{
  if(!drag)return;
  const x=e.clientX-drag[0],y=e.clientY-drag[1];
  if(Math.abs(x)+Math.abs(y)>4)ignore=true;
  pane.scrollLeft=drag[2]-x;pane.scrollTop=drag[3]-y
 });
 pane.addEventListener('lostpointercapture',()=>drag=null);
 const pinched=()=>large||(window.visualViewport?.scale||1)>1.01;
 pane.addEventListener('touchstart',e=>{
  swipe=e.touches.length===1&&!pinched()?e.touches[0]:null
 },{passive:true});
 pane.addEventListener('touchcancel',()=>swipe=null,{passive:true});
 pane.addEventListener('touchend',e=>{
  const from=swipe;swipe=null;
  if(!from||e.touches.length||pinched())return;
  const p=e.changedTouches[0],dx=p.clientX-from.clientX,dy=p.clientY-from.clientY;
  if(Math.abs(dx)>42&&Math.abs(dx)>1.4*Math.abs(dy)){
   if(e.cancelable)e.preventDefault();ignore=true;change(dx<0?1:-1)
  }
 },{passive:false});
 function trigger(container,img,start,caption){
  const btn=document.createElement('button');btn.className='smOpen';btn.type='button';
  btn.innerHTML=expand+(caption?'Tam ekran':'');btn.title='Tam ekran (F)';
  btn.setAttribute('aria-label','Tam ekran');btn.setAttribute('aria-keyshortcuts','F');
  btn.setAttribute('aria-haspopup','dialog');
  if(caption)container.append(btn);else container.insertBefore(btn,container.lastElementChild);
  btn.onclick=start;img.addEventListener('click',start);
  container.closest('dialog').addEventListener('keydown',e=>{
   if(!e.repeat&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&e.key.toLowerCase()==='f'&&!e.target.closest('textarea,input,select,[contenteditable]')){
    e.preventDefault();start()
   }
  });
  container.closest('dialog').addEventListener('close',exit)
 }
 if(byId('canvasBox')&&byId('big')){
  const big=byId('big');
  trigger(byId('canvasBox'),big,()=>{
   if(!current||revisions.editing()||byId('zoom').classList.contains('showInfo'))return;
   open(()=>current&&({
    src:big.src.startsWith('blob:')?big.src:current.asset?.url||current.full||big.getAttribute('src')||current.src,
    preview:current.src,alt:current.code+' · '+big.alt,
    number:Math.max(1,view.indexOf(current)+1),total:Math.max(1,view.length)
   }),d=>{const old=current;step(d);return old!==current})
  },true)
 }
 if(byId('viewer')&&byId('view')&&byId('wall')){
  trigger(byId('viewer').querySelector('.top'),byId('view'),()=>{
   open(()=>({src:picture.src,alt:figures[index].dataset.code+' · '+picture.alt,number:index+1,total:figures.length}),d=>show(index+d,comparing))
  },false)
 }
 function browse(items,first){
  if(first<0)return;
  let at=first;
  open(()=>({...items[at],number:at+1,total:items.length}),d=>{at=(at+d+items.length)%items.length})
 }
 function plain(e){return !e.defaultPrevented&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey&&e.button===0}
 // Take the active filter before pagination. Browsing never opens a review or changes a vote.
 const allPhotos=byId('smGalleryFull');
 if(allPhotos){
  const grid=byId('grid');
  function startGallery(first){
   const seen=new Set(),items=[];
   function include(x){
    if(!x||seen.has(x.code))return;
    seen.add(x.code);
    const edited=library&&studio.roomVersion(x);
    items.push({src:edited||x.asset?.url||x.full||x.src,preview:edited||x.src,alt:x.code+' · '+x.title,code:x.code})
   }
   for(const x of view)include(x);
   if(first)include(first);
   if(!items.length)return;
   const initial=first?.code||grid.querySelector('article .smCardFull')?.dataset.start;
   browse(items,Math.max(0,items.findIndex(p=>p.code===initial)))
  }
  allPhotos.innerHTML=expand+'Tam ekran';
  allPhotos.onclick=()=>startGallery();
  // Cards may be replaced when a user switches angles or scrolls to the next page.
  window.smGalleryCard=(frame,x)=>{
   frame.querySelector('.expand')?.remove();
   const b=document.createElement('button');
   b.type='button';b.className='smCardFull';b.innerHTML=expand;
   b.dataset.start=x.code;b.title='Tam ekran';b.setAttribute('aria-haspopup','dialog');
   b.setAttribute('aria-label',x.code+' · Tam ekran');
   b.onclick=e=>{e.stopPropagation();startGallery(x)};
   frame.append(b)
  };
  document.addEventListener('keydown',e=>{
   if(e.defaultPrevented||e.repeat||e.altKey||e.ctrlKey||e.metaKey||e.key.toLowerCase()!=='f'||
    document.querySelector('dialog[open]')||e.target.closest('textarea,input,select,[contenteditable]')||allPhotos.hidden)return;
   e.preventDefault();
   const active=e.target.closest('article')?.querySelector('.smCardFull');
   (active||allPhotos).click()
  })
 }
 if(byId('pair')&&byId('samples')){
  byId('pair').addEventListener('click',e=>{
   const link=e.target.closest('figure > a');if(!link||!plain(e))return;
   const list=[];
   for(const b of document.querySelectorAll('#samples .swatch')){
    const fabric=b.dataset.id;
    for(let a=0;a<labels[mode].length;a++)for(const wood of ['naturel','koyu']){
     const key=wood+'-'+fabric,v=db[key],code=mode==='room'?groups[key][a]:'';
     const src=code?(local?local[code]:'../tam/'+code+'.jpg'):v.photos[a];
     list.push({src,alt:(code?code+' · ':'')+v.name+' '+v.code+' · '+v.wood+' · '+labels[mode][a]})
    }
   }
   const at=list.findIndex(p=>p.src===link.getAttribute('href'));if(at<0)return;
   e.preventDefault();browse(list,at)
  })
 }else if(document.body.hasAttribute('data-luna-sheet')){
  document.addEventListener('click',e=>{
   const link=e.target.closest('figure a');if(!link||!plain(e))return;
   const links=[...document.querySelectorAll('figure a')];
   e.preventDefault();browse(links.map(a=>({src:a.href,alt:a.querySelector('img').alt+' · '+a.closest('div').querySelector('h3').textContent})),links.indexOf(link))
  })
 }
})();

