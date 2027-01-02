'use strict';
// Grid cards keep their small thumbnails. Only an explicit open or save fetches the large file.
const photos=(()=>{
 const formats={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/avif':'avif'};
 const pending=new Set();
 const css=document.createElement('style');
 css.textContent=`
 #zoomFile .originalLink,.download .originalLink{display:inline-flex;align-items:center;justify-content:center;gap:5px;padding:7px 10px;min-height:44px;box-sizing:border-box;border-radius:8px;border:1px solid #b7cabf;color:var(--forest);font-weight:600;font-size:14px;text-decoration:none;touch-action:manipulation}
 #zoomFile .originalLink:hover,.download .originalLink:hover{background:#edf3ef}
 #zoomFile .fileStatus,.download .fileStatus{display:block;flex:1 0 100%;max-width:100%;font-size:13px;line-height:1.4;overflow-wrap:anywhere;text-align:left;color:var(--forest)}
 .download .fileStatus:empty,#zoomFile .fileStatus:empty{display:none}
 #zoomFile .fileStatus.problem,.download .fileStatus.problem{color:var(--red)}
 #zoomFile{justify-content:flex-start;gap:6px 10px}
 #zoomFile>span{margin-left:auto}
 @media(max-width:540px){#zoomFile>span{font-size:12px;margin-left:0}#zoomFile button,#zoomFile .originalLink{font-size:14px;padding-inline:10px}}
 `;
 document.head.append(css);
 function original(box,x){
  if(box.querySelector('.originalLink'))return;
  const a=document.createElement('a');
  a.className='originalLink';a.href=x.asset.url;a.target='_blank';a.rel='noopener noreferrer';
  a.textContent='Tam boy aç ↗';
  a.setAttribute('aria-label',x.code+' · Tam boy aç · Yeni sekme');
  box.querySelector('button').after(a)
 }
 function feedback(box,text,problem=false){
  let out=box.querySelector('.fileStatus');
  if(!out){
   out=document.createElement('output');out.className='fileStatus';out.setAttribute('role','status');out.setAttribute('aria-live','polite');box.append(out)
  }
  out.classList.toggle('problem',problem);
  out.textContent=text
 }
 let active;
 function dimensions(a){return a.w+' × '+a.h+' px'}
 async function load(x,signal){
  const a=x.asset;
  const response=await fetch(a.url,{
   credentials:'omit',signal,headers:{Accept:'image/webp,image/jpeg,image/png'}
  });
  if(!response.ok)throw Error();
  const blob=await response.blob(),ext=formats[blob.type];
  if(!ext||!blob.size)throw Error();
  const url=URL.createObjectURL(blob);
  try{
   const probe=new Image();
   probe.src=url;
   await probe.decode();
   if(probe.naturalWidth!==a.w||probe.naturalHeight!==a.h)throw Error();
   return {url,ext,blob}
  }catch(error){URL.revokeObjectURL(url);throw error}
 }
 function control(box,x){
  box.replaceChildren();
  box.dataset.file=x.code;
  const a=x.asset;
  if(!a){
   box.textContent='Tam boy dosya bulunamadı';
   return
  }
  const size=document.createElement('span'),btn=document.createElement('button');
  size.textContent=dimensions(a);
  btn.type='button';btn.textContent='Tam boy indir';
  btn.setAttribute('aria-label',x.code+' · Tam boy indir · '+size.textContent);
  btn.onclick=()=>save(box,x);
  box.append(btn,size);
  if(box.id==='zoomFile'){original(box,x);feedback(box,'')}
  if(pending.has(x.code))state(box,'busy')
 }
 function state(box,status,x,name){
  const button=box.querySelector('button');
  if(!button)return;
  button.disabled=status==='busy';
  button.textContent=status==='busy'?'Hazırlanıyor…':status==='error'?'Tekrar indir':'Tam boy indir';
  if(status==='error'){
   if(x)original(box,x);
   feedback(box,'Tam boy indirilemedi. Tam boy aç bağlantısıyla dosyayı açıp kaydedebilirsin.',true)
  }else if(status==='saved'){
   feedback(box,'Kaydedildi · '+name)
  }else if(status==='cancelled'){
   feedback(box,'Dosya kaydedilmedi. Tekrar deneyebilir veya Tam boy aç ile dosyayı açabilirsin.')
  }else if(status==='sent'){
   feedback(box,'İndirme isteği gönderildi. '+name)
  }else if(box.querySelector('.fileStatus'))feedback(box,'')
 }
 async function save(box,x){
  if(pending.has(x.code))return;
  pending.add(x.code);
  state(box,'busy');
  let release,name,result='error';
  try{
   const shown=active?.x===x?active:null;
   const file=shown?.file||await load(x,AbortSignal.timeout(60000));
   name='SO-MASS-'+x.code+'-'+x.asset.w+'x'+x.asset.h+'.'+file.ext;
   if(shown?.file!==file)release=file.url;
   // Ask for a destination synchronously on the user's click when the original is ready.
   if(typeof window.showSaveFilePicker==='function'&&window.isSecureContext&&(shown?.file===file||navigator.userActivation?.isActive)){
    let handle;
    try{
     feedback(box,'Kaydetmek için bir konum seç.');
     handle=await window.showSaveFilePicker({
      startIn:'downloads',suggestedName:name,
      types:[{description:'SO-MASS fotoğrafı',accept:{[file.blob.type]:['.'+file.ext]}}]
     })
    }catch(error){
     if(error.name==='AbortError'){result='cancelled';return}
     // Browsers that expose an unavailable picker can still accept a normal download.
    }
    if(handle){
     if(box.dataset.file===x.code)feedback(box,'Dosya kaydediliyor…');
     const out=await handle.createWritable();
     try{await out.write(file.blob);await out.close()}
     catch(error){try{await out.abort()}catch{}throw error}
     name=handle.name;result='saved';return
    }
   }
   const url=new URL(x.asset.url,document.baseURI);
   const sameSite=url.origin===location.origin;
   // Keep a separate object URL for external originals if the viewer closes during a save.
   if(!release&&!sameSite)release=URL.createObjectURL(file.blob);
   const anchor=document.createElement('a');
   anchor.href=sameSite?url.href:release;
   anchor.download=name;anchor.hidden=true;
   const host=box.isConnected?box:document.querySelector('dialog[open]')||document.body;
   host.append(anchor);
   try{anchor.click();result='sent'}finally{anchor.remove()}
  }catch{result='error'}
  finally{
   if(release)setTimeout(()=>URL.revokeObjectURL(release),30000);
   pending.delete(x.code);
   if(box.dataset.file===x.code&&(box.id!=='zoomFile'||active?.x===x))state(box,result,x,name);
   const gridControl=document.querySelector('#grid [data-file="'+x.code+'"]');
   if(gridControl&&gridControl!==box)state(gridControl,'ready');
   if(active?.x===x&&box!==$('zoomFile'))state($('zoomFile'),result,x,name)
  }
 }
 function close(){
  if(!active)return;
  active.abort.abort();
  if(active.file)URL.revokeObjectURL(active.file.url);
  $('big').removeAttribute('src');
  $('big').removeAttribute('aria-busy');
  active=null
 }
 async function open(x){
  close();
  const img=$('big'),box=$('zoomFile');
  const item=active={x,abort:new AbortController()};
  control(box,x);
  if(!x.asset){img.src=x.full||x.src;return}
  const button=box.querySelector('button');
  button.disabled=true;button.textContent='Tam boy yükleniyor…';
  img.setAttribute('aria-busy','true');
  if(typeof viewer!=='undefined'&&viewer.enabled())img.src=x.src;
  else img.removeAttribute('src');
  const timeout=setTimeout(()=>item.abort.abort(),60000);
  try{
   const file=await load(x,item.abort.signal);
   if(active!==item){URL.revokeObjectURL(file.url);return}
   item.file=file;img.src=file.url
  }catch{
   if(active!==item)return;
   img.src=x.src;
   feedback(box,'Önizleme gösteriliyor. Orijinal için Tam boy aç bağlantısını kullanabilirsin.',true)
  }finally{
   clearTimeout(timeout);
   if(active===item){
    img.removeAttribute('aria-busy');
    if(!pending.has(x.code)){button.disabled=false;button.textContent='Tam boy indir'}
   }
  }
 }
 return {control,open,close}
})();
