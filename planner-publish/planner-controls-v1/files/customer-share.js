/* Small read-only HTML for the current placement. Shared 3D assets load from the published project. */
(function(g){
 'use strict';
 const DEFAULT_BASE='https://baharercili.github.io/somass/', RELEASE='full-editor-planner-controls1';
 const text=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const safeJSON=value=>JSON.stringify(value).replace(/[<>&\u2028\u2029]/g,c=>({'<':'\\u003c','>':'\\u003e','&':'\\u0026','\u2028':'\\u2028','\u2029':'\\u2029'}[c]));
 const permitted=new Set(["../vendor/three.min.js","readonly-libraries.js","../room-wall-edit-core.js?v=room-openings1","../space-data.js?v=room-openings1","../room-geometry.js?v=room-openings1","../wall-height-core.js?v=planner-controls1","room-wall-body.js?v=room-openings1","room-wall-installations.js?v=room-openings1","../design-materials.js?v=planner-controls1","../wall-cladding-core.js?v=room-openings1","../decor-elements.js?v=planner-controls1","../somass-catalog/catalog-data.js","../native-file-codec.js","../native-file-transport.js","../vendor/GLTFLoader.js","../zara-rugs.js","../catalog-models.js","../catalog-rendering.js","../catalog-colors.js","current-plan.js","readonly-bridge.js","../space-3d.js?v=planner-controls1","readonly-start.js"]);
 function publicBase(value){const url=new URL(value||DEFAULT_BASE);if(!['https:','http:'].includes(url.protocol))throw Error('Sunum varlıklarının adresi geçersiz.');url.hash='';url.search='';if(!url.pathname.endsWith('/'))url.pathname+='/';return url;}
 function assetURL(src,base){const url=new URL(src,base);url.searchParams.set('v',RELEASE);return url.href;}
 function snapshotOf(value){const copy=JSON.parse(JSON.stringify(value));if(!copy||copy.version!==1||!Array.isArray(copy.walls)||!copy.walls.length||!Array.isArray(copy.objects)||!Array.isArray(copy.openings))throw Error('Paylaşılacak plan bulunamadı.');return copy;}
 function buildHtml(value,template,baseValue){
  const snapshot=snapshotOf(value),base=publicBase(baseValue),templateURL=new URL('view/index.html',base);let seeds=0,scripts=0;
  let html=String(template).replace(/<script\s+src="([^"]+)"\s*><\/script>/g,(_,src)=>{
   if(!permitted.has(src))throw Error('Müşteri şablonunda beklenmeyen bir bileşen var.');
   if(src==='current-plan.js'){seeds++;return '<script>globalThis.SOMASS_INITIAL_PLAN='+safeJSON(snapshot)+';<\/script>';}
   if(src==='../native-file-transport.js')return '';
   scripts++;return '<script src="'+text(assetURL(src,templateURL))+'"><\/script>';
  });
  if(seeds!==1||scripts!==21||!html.includes('id="canvasWrap"')||!html.includes('readonly-bridge.js'))throw Error('Müşteri sunum şablonu tamamlanamadı.');
  html=html.replace(/<link\s+rel="stylesheet"\s+href="([^"]+)"\s*>/g,(_,href)=>'<link rel="stylesheet" href="'+text(assetURL(href,templateURL))+'">');
  html=html.replace(/<title>[\s\S]*?<\/title>/,'<title>SO.MASS · '+text(snapshot.name||'3B mağaza sunumu')+'</title>');
  html=html.replace(/<h1>[\s\S]*?<\/h1>/,'<h1>'+text(snapshot.name||'Mağaza sunumu')+'</h1>');
  html=html.replace('3B tasarım sunumu <span>· Yalnızca görüntüleme</span>','3B tasarım sunumu <span>· Yalnızca görüntüleme · İnternet bağlantısı gerekir</span>');
  return '<!-- Current placement snapshot; view-only. Internet is required for the published 3D assets. -->\n'+html;
 }
 g.SOMASS_CUSTOMER_WEB_HTML={buildHtml,snapshotOf,publicBase};
 if(!g.document||typeof model==='undefined')return;
 const dialog=document.getElementById('exportDialog');if(!dialog)return;
 const heading=dialog.querySelector('h2');if(heading){heading.textContent='Plan ve 3B paylaşım';if(heading.nextElementSibling?.tagName==='P')heading.nextElementSibling.textContent='Plan çıktısını veya güncel yerleşiminin, yalnız görüntülenen 3B sunumunu indir.';}
 const button=document.createElement('button');button.id='customer3dExport';button.type='button';button.innerHTML='<span>↗</span><div><strong>Müşteri için 3B HTML indir</strong><small>İnternet bağlantısı gerekir · küçük dosya</small></div><span>↗</span>';dialog.querySelector('.export-options').prepend(button);
 const status=document.createElement('p');status.id='customer3dStatus';status.className='micro-note';status.setAttribute('role','status');status.textContent='HTML, şu an açık planını içerir. Müşteri yalnızca döndürür, yakınlaşır ve kaydırır. 3B varlıklar yayımlanan projeden yüklenir.';dialog.querySelector('.export-options').after(status);
 const ready=document.createElement('a');ready.id='customer3dDownloadReady';ready.hidden=true;ready.style.cssText='display:none;margin:12px 0;padding:12px;border:1px solid #a4b595;border-radius:8px;background:#f1f5e9;color:#35462b;font-size:14px;font-weight:600;overflow-wrap:anywhere';status.after(ready);
 const published=document.createElement('a');published.id='customer3dPublished';published.hidden=true;published.textContent='Yayımlanan 3B sunumu aç';published.target='_blank';published.rel='noopener noreferrer';published.style.cssText='display:none;margin:10px 0;font-size:13px;color:#536644';ready.after(published);
 let busy=false,url='',templateCache=null;
 const currentBase=()=>publicBase(g.SOMASS_STATIC_SITE?.publicBaseURL).href;
 function design(value){const copy=JSON.parse(JSON.stringify(value));delete copy.projectUpdatedAt;return JSON.stringify(copy);}
 function describe(){if(busy)return;button.querySelector('small').textContent=(model.objects?.length||0)+' yerleşim öğesi · İnternet bağlantısı gerekir';published.hidden=!g.SOMASS_INITIAL_PLAN||design(model)!==design(g.SOMASS_INITIAL_PLAN);published.style.display=published.hidden?'none':'block';published.href=new URL('view/',currentBase()).href;}
 async function template(base){if(templateCache?.base===base)return templateCache.text;const response=await fetch(new URL('view/index.html',base).href,{cache:'no-cache'});if(!response.ok)throw Error('3B sunum şablonu yüklenemedi. İnternet bağlantısını kontrol edip yeniden dene.');const value=await response.text();templateCache={base,text:value};return value;}
 async function makeFile(){
  if(busy)return false;busy=true;button.disabled=true;ready.hidden=true;published.hidden=true;ready.style.display=published.style.display='none';
  try{
   if(g.SOMASS_RESTORE_FAILED)throw Error('Kayıtlı taslak okunamadı. JSON yedeğini açarak devam et.');
   const snapshot=snapshotOf(model),base=currentBase();status.textContent='Güncel yerleşimden küçük 3B sunum hazırlanıyor…';
   const html=buildHtml(snapshot,await template(base),base),blob=new Blob([html],{type:'text/html;charset=utf-8'}),name='somass-musteri-3b-'+new Date().toISOString().replace(/[:.]/g,'-').slice(0,19)+'.html';
   if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(blob);ready.href=url;ready.download=name;ready.textContent='Hazır HTML’i indir ('+Math.max(1,Math.round(blob.size/1024))+' KB)';ready.hidden=false;ready.style.display='block';ready.click();
   status.textContent='İndirme başlatıldı. Açılan HTML internet bağlantısıyla çalışır ve bu yerleşimi gösterir. İndirme açılmadıysa aşağıdaki bağlantıya tıkla.';toast('Güncel 3B sunum hazır. İnternet bağlantısı gerekir.');return true;
  }catch(error){status.textContent='3B sunum hazırlanamadı: '+error.message;return false;}
  finally{busy=false;button.disabled=false;}
 }
 button.onclick=makeFile;document.getElementById('exportOpen')?.addEventListener('click',describe);
 window.addEventListener('pagehide',()=>{if(url)URL.revokeObjectURL(url);});
 g.SOMASS_CUSTOMER_SHARE={export:makeFile,isBusy:()=>busy,buildHtml};
})(globalThis);
