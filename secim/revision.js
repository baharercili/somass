'use strict';
const revisions=(()=>{
 const rows=new Map(),busy=new Set(),empty={requested:false,marks:[],version:0};
 const localKey=code=>'somass-secim:1:bolge:'+code;
 function readLocal(code){
  try{
   const row=JSON.parse(localStorage.getItem(localKey(code)));
   if(row?.code===code&&Array.isArray(row.marks)&&Number.isSafeInteger(row.version))return row
  }catch{}
  return empty
 }
 function get(x){
  if(x.deviceOnly&&!rows.has(x.code))rows.set(x.code,readLocal(x.code));
  return rows.get(x.code)||empty
 }
 function reload(code){
  if(!deviceCodes.has(code))return;
  rows.set(code,readLocal(code));draw();
  if(active?.code===code&&!drag)render()
 }
 function localRevision(photo,change,version){
  const code=photo.code,old=readLocal(code);
  if(old.version!==version){reload(code);throw Error('changed')}
  const row={...old,code,version:version+1,marks:old.marks.slice()};
  const {action,id,x,y,w,h,note}=change;
  if(row.requested||action==='add'||action==='edit'||action==='flag'&&change.requested)row.wasRequested=true;
  if(action==='home')row.realHome=!!change.realHome;
  else if(action==='flag')row.requested=!!change.requested;
  else if(action==='add'){
   if(row.marks.length>=40)throw Error('limit');
   row.marks.push({id:crypto.randomUUID(),x,y,w,h,note,person});
   row.requested=true
  }else{
   const i=row.marks.findIndex(m=>m.id===id);
   if(i<0)throw Error();
   if(action==='remove')row.marks.splice(i,1);
   else if(action==='edit')row.marks[i]={...row.marks[i],x,y,w,h,note};
   else throw Error()
  }
  localStorage.setItem(localKey(code),JSON.stringify(row));
  return row
 }
 const notes=x=>[...get(x).marks.map(m=>m.note),...choices(x.code).map(r=>r.note).filter(Boolean)];
 const units=10000,clamp=n=>Math.max(0,Math.min(units,n));
 let ready=false,fetching=false,loadError='',saveError='',active=null;
 let layer,field,tool,flag,draft,drag,drawing=false,selected='';
 const editing=()=>!!(drawing||draft||active&&busy.has(active.code));
 function canLeave(){
  if(active&&busy.has(active.code))return false;
  return !draft||window.confirm('Kaydetmediğin bölge notundan vazgeçmek istiyor musun?')
 }
 function apply(row){
  if(!row.code||!Array.isArray(row.marks)||!Number.isSafeInteger(row.version))throw Error();
  if(get(row).version>=row.version)return false;
  rows.set(row.code,row);
  return true
 }
 function errors(){
  $('revAlert').textContent=saveError||loadError;
  $('revError').textContent=saveError||loadError;
  if(revisionPage&&!ready&&loadError){
   $('grid').removeAttribute('aria-busy');
   $('summary').textContent='Revize listesi için bağlantı bekleniyor…'
  }
 }
 async function sync(){
  if(fetching||document.hidden&&ready||!data.length)return;
  fetching=true;
  let changed=!ready;
  try{
   let after='';
   do{
    const res=await fetch(api+'revize?'+(auditPage?'gallery=dekupe&':'')+'after='+after,{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(14000)});
    if(!res.ok)throw Error();
    const page=await res.json();
    for(const row of page.rows)if(apply(row))changed=true;
    if(page.next&&(!(auditPage?/^D[0-9A-F]{8}$/:/^[LG]\d{4}$/).test(page.next)||page.next<=after))throw Error();
    after=page.next
   }while(after);
   ready=true;loadError=''
  }catch{loadError='İşaretler ve notlar güncellenemedi. Bağlantı gelince yeniden denenecek.'}
  finally{
   fetching=false;errors();
   if(changed&&ready){draw();if(active&&!drag)render()}
  }
 }
 async function save(x,change){
  if((!ready&&!x.deviceOnly)||busy.has(x.code))return;
  const {code}=x,version=get(x).version;
  busy.add(code);saveError='';errors();
  if(active===x)render();
  const card=document.querySelector('article[data-code="'+code+'"]');
  card?.querySelectorAll('.revTools button').forEach(b=>b.disabled=true);
  try{
   let row;
   if(x.deviceOnly)row=localRevision(x,change,version);
   else{
   const res=await fetch(api+'revize',{method:'POST',credentials:'omit',headers:{'Content-Type':'text/plain;charset=UTF-8'},
    body:JSON.stringify({code,version,token,...change}),keepalive:true,signal:AbortSignal.timeout(15000)});
   if(res.status===409){
    await sync();
    saveError=code+' başka bir ekranda değişti. Güncel notları kontrol edip tekrar dene.';
    return
   }
   if(res.status===422){saveError='Bu karede en fazla 40 bölge işaretlenebilir.';return}
   if(!res.ok)throw Error();
   row=await res.json();
   }
   if(row.code!==code||row.version!==version+1)throw Error();
   apply(row);
   if(active===x){
    if(['add','edit','remove'].includes(change.action))resetEditor();
    selected=change.action==='edit'?change.id:change.action==='add'?row.marks.at(-1).id:''
   }
  }catch(err){
   saveError=err.message==='limit'?'Bir karede en fazla 40 bölge işaretlenebilir.':err.message==='changed'?'Not başka bir sekmede değişti. Kontrol edip tekrar dene.':x.deviceOnly?code+' bu tarayıcıya kaydedilemedi.':code+' kaydedilemedi. Bağlantını kontrol edip tekrar dene.'
  }
  finally{
   busy.delete(code);errors();draw();
   if(saveError&&typeof viewer!=='undefined')viewer.notice(saveError);
   if(active===x){
    render();
    if(library)album.modal(x);
    $('pos').textContent=view.includes(x)?(view.indexOf(x)+1)+' / '+view.length:'—';
   }
  }
 }
 function flagButton(b,x){
  const row=get(x),on=row.requested;
  const tag=b.parentElement.querySelector('.classification');
  const pressed=auditPage?row.checked:row.realHome;
  tag.disabled=b.disabled=(!ready&&!x.deviceOnly)||busy.has(x.code)||active===x&&editing();
  tag.setAttribute('aria-pressed',String(!!pressed));
  tag.textContent=(pressed?'✓ ':'')+(auditPage?'Sorunsuz':'Gerçek ev');
  tag.title=pressed?'İşareti kaldır':auditPage?'Denetimi tamamla ve notları koru':'Gerçek ev olarak işaretle';
  tag.onclick=()=>save(x,auditPage?{action:'check',status:pressed?'pending':'ok'}:{action:'home',realHome:!pressed});
  b.setAttribute('aria-pressed',String(on));
  if(auditPage){
   b.textContent=on?'✓ Hatalı':'Hatalı';
   b.title=on?'Bekleyenlere geri al':'Hatalı listesine al';
   b.onclick=()=>save(x,{action:'check',status:on?'pending':'error'});
   return
  }
  b.textContent=on?(revisionPage?'Revizeyi bitir':'✓ Revizede'):'Revize edilecek';
  b.title=on?'Notları koru ve Tamamlanan bölümüne taşı':'Revize listesine ekle';
  b.onclick=()=>save(x,{action:'flag',requested:!on})
 }
 function card(el,x){
  el.dataset.code=x.code;
  const b=el.querySelector('.markArea'),marks=get(x).marks;
  flagButton(el.querySelector('.revFlag'),x);
  b.textContent=marks.length?marks.length+' bölge':'Bölge işaretle';
  b.disabled=(!ready&&!x.deviceOnly)||busy.has(x.code);
  b.onclick=()=>zoom(x,marks.length?false:'mark');
  if((revisionPage||auditPage)&&notes(x).length){
   const preview=document.createElement('button');
   preview.className='revPreview';
   preview.textContent=notes(x).join(' · ');
   preview.onclick=()=>zoom(x);
   el.querySelector('.revTools').after(preview)
  }
 }
 // Match the rendered image, excluding the padding left by object-fit: contain.
 let hiddenMarks=false,toggle,caption,captionText,cycle;
 function installCaption(){
  const style=document.createElement('style');
  style.textContent=`
   #regions.noInk .region{visibility:hidden}
   #canvasBox .inkSwitch,#canvasBox .inkNote{position:absolute;z-index:3;background:rgba(22,39,34,.94);color:white;box-shadow:0 2px 12px #0002;border:1px solid #ffffff42;font:500 13px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
   #canvasBox .inkSwitch{right:10px;top:10px;border-radius:24px;min-height:36px;padding:6px 14px}
   #canvasBox .inkNote{bottom:10px;left:50%;transform:translateX(-50%);width:min(460px,calc(100% - 20px));border-radius:12px;display:flex;align-items:center;gap:10px;padding:10px 12px;box-sizing:border-box;text-align:left}
   #canvasBox .inkNote.above{top:52px;bottom:auto}
   #canvasBox .inkNote span{flex:1;overflow-wrap:anywhere;max-height:min(14vh,112px);overflow-y:auto;user-select:text;white-space:pre-line}
   #canvasBox .inkNote button{white-space:nowrap;min-width:44px;min-height:40px;padding:4px 9px;border-radius:8px;background:#ffffff1c;border:1px solid #ffffff40;color:white;font-size:13px;font-weight:600;line-height:1.25}
   #canvasBox .inkNote[hidden],#canvasBox .inkSwitch[hidden],#canvasBox .inkNote button[hidden]{display:none}
   #regions .region.selected span{background:#ffcf65;color:#2a2113}
   #regions .region span{min-width:25px;line-height:25px}
   #zoom #regions .region{box-shadow:0 0 0 1px #582704bb,0 1px 5px #32190160}
   @media(max-height:500px){#canvasBox .inkNote{font-size:12px;padding:5px 8px}#canvasBox .inkNote.above{top:4px;left:6px;transform:none;max-width:calc(100% - 164px)}}
  `;
  document.head.append(style);
  toggle=button('',()=>{hiddenMarks=!hiddenMarks;refreshCaption()});
  toggle.className='inkSwitch';toggle.setAttribute('aria-controls','regions');
  caption=document.createElement('div');caption.className='inkNote';
  captionText=document.createElement('span');captionText.setAttribute('aria-live','polite');
  cycle=button('',()=>{
   const marks=get(active).marks;
   if(marks.length)highlight(marks[(marks.findIndex(m=>m.id===selected)+1)%marks.length].id,true)
  });
  cycle.setAttribute('aria-label','Sonraki bölge');
  caption.append(captionText,cycle);caption.hidden=toggle.hidden=true;$('canvasBox').append(toggle,caption)
 }
 function refreshCaption(){
  if(!toggle)return;
  const marks=active?get(active).marks:[];
  const index=Math.max(0,marks.findIndex(m=>m.id===selected));
  const mark=marks[index];
  toggle.hidden=!mark||drawing||!!draft||layer.hidden;
  layer.classList.toggle('noInk',hiddenMarks&&!drawing&&!draft);
  toggle.textContent=hiddenMarks?'İşaretleri göster':'İşaretleri gizle';
  toggle.setAttribute('aria-pressed',String(!hiddenMarks));
  caption.hidden=toggle.hidden||hiddenMarks;
  if(caption.hidden)return;
  if(!selected||!marks.some(m=>m.id===selected))selected=mark.id;
  for(const el of document.querySelectorAll('#zoom [data-mark]'))el.classList.toggle('selected',el.dataset.mark===selected);
  caption.classList.toggle('above',mark.y+mark.h/2>5300);
  captionText.textContent=(index+1)+'. '+mark.note;
  captionText.scrollTop=0;
  cycle.hidden=marks.length<2;cycle.textContent=(index+1)+' / '+marks.length+'  ›'
 }
 function sizeLayer(){
  const img=$('big');
  layer.hidden=!active||!img.complete||!img.naturalWidth||!img.clientWidth;
  refreshCaption();
  if(layer.hidden)return;
  const scale=Math.min(img.clientWidth/img.naturalWidth,img.clientHeight/img.naturalHeight);
  layer.style.width=img.naturalWidth*scale+'px';
  layer.style.height=img.naturalHeight*scale+'px'
 }
 function position(el,m){
  for(const [css,k] of [['left','x'],['top','y'],['width','w'],['height','h']])el.style[css]=m[k]/100+'%'
 }
 function highlight(id,fromImage){
  if(!toggle&&typeof viewer!=='undefined'&&viewer.enabled())viewer.panel(fromImage);
  selected=id;hiddenMarks=false;refreshCaption();
  for(const el of document.querySelectorAll('#zoom [data-mark]'))el.classList.toggle('selected',el.dataset.mark===id);
  const selector=fromImage?'#markList .markRow':'#regions .region';
  const target=[...document.querySelectorAll(selector)].find(el=>el.dataset.mark===id);
  if(!toggle||!fromImage)target?.scrollIntoView({block:'nearest'})
 }
 function button(title,action){
  const b=document.createElement('button');b.textContent=title;b.onclick=action;
  b.disabled=editing();return b
 }
 function render(){
  if(!active)return;
  const marks=get(active).marks,busyHere=busy.has(active.code);
  flagButton(flag,active);
  tool.disabled=(!ready&&!active.deviceOnly)||busyHere;
  tool.textContent=drawing?'İşaretlemeyi bırak':draft?'Yeniden çiz':'Bölge işaretle';
  tool.setAttribute('aria-pressed',String(drawing));
  layer.classList.toggle('drawing',drawing);
  $('drawHint').hidden=!drawing;
  $('editor').hidden=!draft;
  $('saveMark').disabled=busyHere||!field.value.trim()||drawing;
  $('discardMark').disabled=field.disabled=busyHere;
  field.readOnly=drawing;
  const list=$('markList');
  layer.replaceChildren();list.replaceChildren();
  marks.forEach((m,i)=>{
   const number=i+1;
   if(m.id!==draft?.id){
    const rect=button('',()=>highlight(m.id,true));
    rect.className='region';rect.dataset.mark=m.id;position(rect,m);
    const tag=document.createElement('span');tag.textContent=number;
    rect.append(tag);rect.setAttribute('aria-label',number+'. bölge · '+m.note);
    rect.title=m.note;layer.append(rect)
   }
   const row=document.createElement('div');row.className='markRow';row.dataset.mark=m.id;
   const text=button('',()=>highlight(m.id,false));text.className='markText';
   const index=document.createElement('b');index.textContent=number;
   text.append(index,document.createTextNode(m.note));row.append(text);
   if(m.person===person){
    const edit=button('Düzenle',()=>{draft={...m,original:m};field.value=m.note;render();focusEditor()});
    const remove=button('Sil',()=>{
     if(window.confirm(number+'. bölge ve notu silinsin mi?'))save(active,{action:'remove',id:m.id})
    });
    remove.className='removeMark';row.append(edit,remove)
   }
   list.append(row)
  });
  if(draft){
   const box=document.createElement('div');box.className='region draft';position(box,draft);layer.append(box)
  }
  for(const el of document.querySelectorAll('#zoom [data-mark]'))el.classList.toggle('selected',el.dataset.mark===selected);
  sizeLayer();
  if(typeof viewer!=='undefined')viewer.refresh()
 }
 function resetEditor(){
  draft=drag=null;drawing=false;field.value='';selected='';
  layer.removeAttribute('tabindex')
 }
 function focusEditor(){
  if(typeof viewer!=='undefined')viewer.panel(true);
  field.focus({preventScroll:true});$('editor').scrollIntoView({block:'nearest'})
 }
 function begin(){
  if(typeof viewer!=='undefined')viewer.panel(false);
  hiddenMarks=false;drawing=true;selected='';render();
  layer.tabIndex=0;
  layer.focus({preventScroll:true});
  $(auditPage?'auditViewport':'canvasBox').scrollIntoView({block:'nearest'})
 }
 function point(e){
  const rect=layer.getBoundingClientRect();
  return {x:clamp(Math.round((e.clientX-rect.left)*units/rect.width)),y:clamp(Math.round((e.clientY-rect.top)*units/rect.height))}
 }
 function center(x,y){
  const w=Math.min(units,Math.round(34*units/layer.clientWidth)),h=Math.min(units,Math.round(34*units/layer.clientHeight));
  return {x:Math.min(units-w,clamp(x-Math.floor(w/2))),y:Math.min(units-h,clamp(y-Math.floor(h/2))),w,h}
 }
 function area(e){
  const end=point(e),w=Math.abs(end.x-drag.x),h=Math.abs(end.y-drag.y);
  if(w*layer.clientWidth<units*5&&h*layer.clientHeight<units*5)return center(drag.x,drag.y);
  const width=Math.min(units,Math.max(w,Math.round(12*units/layer.clientWidth)));
  const height=Math.min(units,Math.max(h,Math.round(12*units/layer.clientHeight)));
  return {x:Math.min(units-width,clamp(Math.round((drag.x+end.x-width)/2))),
   y:Math.min(units-height,clamp(Math.round((drag.y+end.y-height)/2))),w:width,h:height}
 }
 function finish(rect){
  draft={...draft,...rect};drag=null;drawing=false;
  layer.removeAttribute('tabindex');render();focusEditor()
 }
 function init(){
  layer=$('regions');field=$('regionNote');tool=$('revisionBox').querySelector('.markArea');flag=$('revisionBox').querySelector('.revFlag');
  if(!auditPage)installCaption();
  $('big').addEventListener('load',sizeLayer);
  new ResizeObserver(sizeLayer).observe($('big'));
  tool.onclick=()=>{if(!drawing)begin();else{drawing=false;drag=null;layer.removeAttribute('tabindex');render()}};
  field.oninput=()=>{$('saveMark').disabled=!field.value.trim()};
  $('discardMark').onclick=()=>{resetEditor();render()};
  $('saveMark').onclick=()=>{
   if(!draft||!field.value.trim())return;
   const {x,y,w,h,id,original}=draft;
   if(id&&JSON.stringify(get(active).marks.find(m=>m.id===id))!==JSON.stringify(original)){
    $('revError').textContent='Bu not başka bir ekranda değişti. Metnini kopyalayıp güncel notu tekrar aç.';return
   }
   save(active,{action:id?'edit':'add',id,x,y,w,h,note:field.value.trim()})
  };
  layer.onpointerdown=e=>{
   if(!drawing||!e.isPrimary||e.button!==0||drag)return;
   e.preventDefault();layer.setPointerCapture(e.pointerId);
   const box=document.createElement('div');box.className='region draft';
   drag={...point(e),pointer:e.pointerId,box};layer.append(box);position(box,area(e))
  };
  layer.onpointermove=e=>{if(e.pointerId===drag?.pointer)position(drag.box,area(e))};
  layer.onpointerup=e=>{if(e.pointerId===drag?.pointer)finish(area(e))};
  layer.onlostpointercapture=layer.onpointercancel=e=>{if(e.pointerId===drag?.pointer){drag=null;render()}};
  layer.onkeydown=e=>{
   if(!drawing||e.target!==layer||drag)return;
   const move={ArrowLeft:[-250,0],ArrowRight:[250,0],ArrowUp:[0,-250],ArrowDown:[0,250]}[e.key];
   if(!move&&!['Enter',' '].includes(e.key))return;
   e.preventDefault();
   const x=clamp((draft?draft.x+Math.floor(draft.w/2):5000)+(move?.[0]||0));
   const y=clamp((draft?draft.y+Math.floor(draft.h/2):5000)+(move?.[1]||0));
   if(!move)finish(center(x,y));
   else{draft={...draft,...center(x,y)};render()}
  };
  window.addEventListener('beforeunload',e=>{if(draft||busy.size){e.preventDefault();e.returnValue=''}})
 }
 function open(x,start){
  active=x;hiddenMarks=false;resetEditor();errors();
  if(start)begin();else render()
 }
 function close(){
  resetEditor();active=null;layer.hidden=true;refreshCaption()
 }
 async function importLocal(x,old){
  if(!ready||x.deviceOnly||busy.has(x.code))throw Error();
  async function write(change){
   const v=get(x).version;
   await save(x,change);
   if(saveError||get(x).version!==v+1)throw Error()
  }
  for(const m of old.marks){
   if(get(x).marks.some(v=>v.person===person&&['x','y','w','h','note'].every(k=>v[k]===m[k])))continue;
   const {x:left,y,w,h,note}=m;
   await write({action:'add',x:left,y,w,h,note})
  }
  if(old.realHome&&!get(x).realHome)await write({action:'home',realHome:true});
  if(old.requested&&!get(x).requested)await write({action:'flag',requested:true})
 }
 return {importLocal,promote:code=>rows.delete(code),init,sync,open,close,card,get,notes,editing,canLeave,reload,get ready(){return ready}}
})();
