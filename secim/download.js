'use strict';
// Grid cards keep their small thumbnails. Only an explicit open or save fetches the large file.
const photos=(()=>{
 const formats={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/avif':'avif'};
 const pending=new Set();
 const css=document.createElement('style');
 css.textContent=`
 #app.library #grid .roomZip,#zoom #roomDownload .roomZip{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:4px 7px;width:100%;box-sizing:border-box;padding:6px 4px;margin:4px 0 0;border:1px solid #cad8cf;background:#f4f7f4;color:#214d3e;border-radius:7px;font:600 13px/1.3 system-ui;min-height:42px;touch-action:manipulation;cursor:pointer}
 #app.library #grid .webMeta .roomZip,#zoom #roomDownload .roomZip{min-height:44px;margin:0;font-size:14px}
 #app.library #grid .roomZip:hover,#zoom #roomDownload .roomZip:hover{background:#e5efe8;text-decoration:none}
 #app .roomZip svg{width:16px;height:16px;flex:none}
 #app .roomZip span{color:#47695b;font-size:12px;font-variant-numeric:tabular-nums;white-space:nowrap;border-left:1px solid #becec4;padding-left:7px}
 #roomPack{box-sizing:border-box;width:min(390px,calc(100vw - 28px));padding:22px;margin:auto;overflow-wrap:anywhere;background:#fffefa;border-radius:16px;color:#203e32;text-align:left}
 #roomPack h2{font:650 21px/1.25 system-ui;margin:0}
 #roomPack p{margin:5px 0 16px;font-size:14px;color:#5d6e65}
 #roomPack progress{display:block;width:100%;accent-color:#255842;margin-bottom:8px}
 #roomPack [role=status]{font-size:14px;line-height:1.5}
 #roomPack footer{display:flex;justify-content:flex-end;align-items:center;gap:8px;flex-wrap:wrap;margin:18px 0 0;padding:0}
 #roomPack :is(button,a){display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;padding:9px 14px;min-height:44px;border-radius:8px;color:white;background:#23543f;border:1px solid #23543f;font:600 14px/1.3 system-ui;cursor:pointer;text-decoration:none}
 #roomPack button.cancel{background:none;color:#23543f;border-color:#c1cec5}
 @media(max-width:760px){#app.library #grid .roomZip{min-height:44px;font-size:12px;gap:4px}#app .roomZip span{padding-left:5px;font-size:11px}}


 #roomDownload:not(:empty){margin:0 0 12px}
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
   if(!probe.naturalWidth||!probe.naturalHeight||(!x.corrected&&(probe.naturalWidth!==a.w||probe.naturalHeight!==a.h)))throw Error();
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
 // Index the filtered photos before pagination or grouping by product.
 const rooms=new Map();
 function setRooms(items){
  rooms.clear();
  for(const x of items){
   if(!x.room)continue;
   if(!rooms.has(x.room))rooms.set(x.room,new Map());
   rooms.get(x.room).set(x.code,x)
  }
 }
 function roomSize(x){
  const room=rooms.get(x.room);
  return room?.has(x.code)?room.size:0
 }
 function roomButton(box,x){
  const old=box.querySelector('.roomZip');
  const n=roomSize(x);
  if(n<2){old?.remove();return}
  if(old?.dataset.code===x.code&&old.dataset.size===String(n))return;
  old?.remove();
  const b=document.createElement('button');
  b.type='button';b.className='roomZip';
  b.dataset.code=x.code;b.dataset.size=n;
  b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>';
  b.append(box.classList.contains('webMeta')||box.id==='roomDownload'?'Mekânı ZIP indir':'ZIP indir');
  const count=document.createElement('span');count.textContent=n+' kare';b.append(count);
  b.title=x.room+' · Bu görünümdeki '+n+' kareyi tam boy indir';
  b.setAttribute('aria-label',x.room+' · ZIP indir · '+n+' kare');
  b.onclick=()=>{
   if(roomSize(x)<2)return;
   downloadRoom(x.room,[...rooms.get(x.room).values()])
  };
  box.append(b)
 }

 // JPEG, PNG and WebP are compressed already. ZIP method 0 preserves the bytes.
 const table=Uint32Array.from({length:256},(_,i)=>{
  for(let bit=0;bit<8;bit++)i=i&1?0xedb88320^(i>>>1):i>>>1;
  return i
 });
 async function checksum(blob){
  let crc=-1;
  const data=new Uint8Array(await blob.arrayBuffer());
  for(let i=0;i<data.length;i++)crc=table[(crc^data[i])&255]^(crc>>>8);
  return (crc^-1)>>>0
 }
 function zip(files){
  const local=[],directory=[],now=new Date();
  const time=now.getHours()<<11|now.getMinutes()<<5|now.getSeconds()>>1;
  const date=(now.getFullYear()-1980)<<9|(now.getMonth()+1)<<5|now.getDate();
  let offset=0,length=0;
  for(const {name,blob,crc} of files){
   const filename=new TextEncoder().encode(name);
   const hdr=new Uint8Array(30+filename.length),h=new DataView(hdr.buffer);
   h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);
   h.setUint16(6,0x0800,true);h.setUint16(10,time,true);h.setUint16(12,date,true);
   h.setUint32(14,crc,true);h.setUint32(18,blob.size,true);h.setUint32(22,blob.size,true);
   h.setUint16(26,filename.length,true);hdr.set(filename,30);
   const desc=new Uint8Array(46+filename.length),d=new DataView(desc.buffer);
   d.setUint32(0,0x02014b50,true);d.setUint16(4,20,true);
   desc.set(hdr.subarray(4,30),6);d.setUint32(42,offset,true);desc.set(filename,46);
   local.push(hdr,blob);directory.push(desc);
   offset+=hdr.length+blob.size;length+=desc.length
  }
  if(offset+length+22>0xffffffff||files.length>=65535)throw Error('Bu paket çok büyük. Daha az kare seç.');
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);
  end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);
  end.setUint32(12,length,true);end.setUint32(16,offset,true);
  return new Blob([...local,...directory,end],{type:'application/zip'})
 }
 async function roomFile(x,signal){
  const other=studio.roomVersion(x);
  const file=await load(other?{asset:{url:other},corrected:true}:x,signal);
  URL.revokeObjectURL(file.url);
  const name='SO-MASS-'+x.code+(other?'-revize':'')+'.'+file.ext;
  return {name,blob:file.blob,crc:await checksum(file.blob)}
 }
 function downloadRoom(room,rows){
  if(document.getElementById('roomPack'))return;
  const panel=document.createElement('dialog');
  panel.id='roomPack';panel.setAttribute('aria-labelledby','packTitle');
  panel.innerHTML='<h2 id="packTitle"></h2><p></p><progress></progress><div role="status" aria-live="polite"></div><footer><button type="button" class="cancel"></button><button type="button" class="retry" hidden>Tekrar dene</button><a hidden>ZIP’i tekrar indir</a></footer>';
  const find=s=>panel.querySelector(s);
  const cancel=find('.cancel'),retry=find('.retry'),link=find('a'),bar=find('progress'),msg=find('[role=status]');
  find('h2').textContent=room;
  find('p').textContent=rows.length+' kare · Tam boy';
  bar.max=rows.length;bar.setAttribute('aria-label','Hazırlanan kareler');
  const slug=fold(room).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').toUpperCase();
  link.download='SO-MASS-'+slug+'-'+rows.length+'-kare.zip';
  let run,url;
  cancel.onclick=()=>panel.close();
  panel.onclose=()=>{
   run?.abort();panel.remove();
   if(url)setTimeout(()=>URL.revokeObjectURL(url),60000)
  };
  document.body.append(panel);panel.showModal();
  // Keep successful entries for retry; never offer a partial archive.
  const files=new Array(rows.length);
  async function start(){
   const controller=run=new AbortController();
   const signal=controller.signal;
   let next=0,done=files.filter(Boolean).length;
   function progress(){
    bar.value=done;msg.textContent='Hazırlanıyor… '+done+' / '+rows.length
   }
   cancel.textContent='Vazgeç';retry.hidden=true;bar.hidden=false;progress();
   async function worker(){
    while(!signal.aborted&&next<rows.length){
     const i=next++,x=rows[i];
     if(files[i])continue;
     const timer=setTimeout(()=>controller.abort(x.code),60000);
     try{
      const file=await roomFile(x,signal);
      if(signal.aborted||!panel.open)return;
      files[i]=file;done++;progress()
     }catch{
      if(!signal.aborted)controller.abort(x.code);
      return
     }finally{clearTimeout(timer)}
    }
   }
   try{
    await Promise.all([worker(),worker()]);
    if(!panel.open)return;
    if(signal.aborted)throw Error(signal.reason+' tam boy alınamadı. Eksik ZIP oluşturulmadı.');
    const packed=zip(files);
    url=URL.createObjectURL(packed);
    link.href=url;link.hidden=false;cancel.textContent='Kapat';bar.hidden=true;
    msg.textContent='ZIP hazır · '+(packed.size/1048576).toLocaleString('tr-TR',{maximumFractionDigits:1})+' MB. İndirme başlamazsa aşağıdaki bağlantıyı kullan.';
    link.click()
   }catch(error){
    if(!panel.open)return;
    msg.textContent=signal.aborted?error.message:'ZIP hazırlanamadı. Tekrar deneyebilirsin.';
    bar.hidden=true;cancel.textContent='Kapat';retry.hidden=false
   }
  }
  retry.onclick=start;start()
 }

 return {control,open,close,roomButton,setRooms,roomSize}
})();
