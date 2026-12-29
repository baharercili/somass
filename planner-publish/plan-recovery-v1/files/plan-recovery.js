/* Read-only access to the planner's own saved draft and version records. */
(function(g){
 'use strict';
 const copy=v=>JSON.parse(JSON.stringify(v));
 function checkedBase(key){
  if(typeof key!=='string'||!/^somass-(?:full-editor|static-editor)-[A-Za-z0-9:_-]{1,120}$/.test(key))throw Error('Plan kayıt alanı tanınmadı.');
  return key;
 }
 function permitted(key,base){
  const prefix=base+'::design-versions:v1:';
  return key===base||key===prefix+'last-opened'||(key.startsWith(prefix+'entry:')&&/^[A-Za-z0-9_-]{1,120}$/.test(key.slice((prefix+'entry:').length)));
 }
 function summarize(plan,validate){
  if(!plan||typeof plan!=='object'||!Array.isArray(plan.walls)||!Array.isArray(plan.objects))return {valid:false,error:'Planın kayıt yapısı okunamadı.'};
  const summary={name:plan.name||'İsimsiz plan',walls:plan.walls.length,objects:plan.objects.length,openings:plan.openings?.length||0,rooms:plan.rooms?.length||0,updatedAt:plan.projectUpdatedAt||null};
  try{validate(copy(plan));summary.valid=true;summary.error='';}catch(error){summary.valid=false;summary.error=String(error.message||error);}
  return summary;
 }
 function inspect(storage,base,validate){
  checkedBase(base);
  const keys=new Set([base]);
  for(let i=0;i<storage.length;i++){const key=storage.key(i);if(typeof key==='string'&&permitted(key,base))keys.add(key);}
  const records=[];
  for(const key of [...keys].sort()){
   const raw=storage.getItem(key);if(raw===null)continue;
   const native=key===base,version=key.startsWith(base+'::design-versions:v1:entry:');
   const record={key,kind:native?'draft':version?'version':'pointer',raw};
   if(native||version){
    try{const parsed=JSON.parse(raw);record.summary=summarize(native?parsed:parsed.plan,validate);if(version){record.summary.versionName=parsed.name||'';record.summary.versionUpdatedAt=parsed.updatedAt||null;}}
    catch(error){record.summary={valid:false,error:'Kayıt JSON olarak okunamadı: '+String(error.message||error)};}
   }
   records.push(record);
  }
  return {format:'somass-readonly-recovery-v1',storageKey:base,records};
 }
 const api={checkedBase,permitted,summarize,inspect};
 g.SOMASS_PLAN_RECOVERY=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
 if(!g.document||g.SOMASS_RESTORE_FAILED!==true)return;
 const doc=g.document;let bundle=null;
 const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function download(text,name){const url=URL.createObjectURL(new Blob([text],{type:'application/json;charset=utf-8'}));const a=doc.createElement('a');a.href=url;a.download=name;doc.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);}
 function displayTime(value){if(!value)return 'Tarih kayıtta yok';const d=new Date(value);return Number.isNaN(d.getTime())?value:d.toLocaleString('tr-TR');}
 function show(){
  const box=doc.getElementById('planRecoveryDialog'),output=doc.getElementById('planRecoveryRecords');
  try{
   const base=checkedBase(g.SOMASS_STATIC_SITE?.storageKey||(typeof STORAGE!=='undefined'?STORAGE:''));
   bundle=inspect(g.localStorage,base,plan=>validateState(plan));
   const rows=bundle.records.filter(r=>r.summary);
   output.innerHTML=rows.length?rows.map(r=>{
    const s=r.summary,title=r.kind==='draft'?'Bu tarayıcıdaki son çalışma':s.versionName||'Kayıtlı sürüm';
    return `<article class="plan-recovery-record"><h3>${escape(title)}</h3><p>${escape(s.name||'Okunamayan plan')}</p><p>${s.objects??'—'} öğe · ${s.walls??'—'} duvar · ${s.openings??'—'} açıklık · ${s.rooms??'—'} oda</p><p>Son kayıt: ${escape(displayTime(s.versionUpdatedAt||s.updatedAt))}</p><p class="plan-recovery-status ${s.valid?'is-valid':'is-invalid'}">${s.valid?'Kayıt açılabilir.':'Açılamama nedeni: '+escape(s.error)}</p><button type="button" data-plan-recovery-download="${escape(r.key)}">Bu kaydın yedeğini indir</button></article>`;
   }).join(''):'<p>Bu tarayıcıda plan kaydı bulunamadı.</p>';
   doc.getElementById('planRecoverySummary').textContent=rows.length+' plan kaydı bulundu. Kayıtlara dokunulmadı.';
   doc.getElementById('planRecoveryDownload').disabled=!bundle.records.length;
  }catch(error){bundle=null;output.textContent='Kayıt okunamadı: '+String(error.message||error);doc.getElementById('planRecoveryDownload').disabled=true;}
  if(!box.open)box.showModal();
 }
 function mount(){
  if(doc.getElementById('planRecoveryOpen')||typeof validateState!=='function')return;
  const host=doc.querySelector('.app-header')||doc.querySelector('header')||doc.body;
  const button=doc.createElement('button');button.id='planRecoveryOpen';button.type='button';button.className='button secondary';button.textContent='Önceki planı bul';button.addEventListener('click',show);host.append(button);
  const dialog=doc.createElement('dialog');dialog.id='planRecoveryDialog';dialog.setAttribute('aria-labelledby','planRecoveryTitle');
  dialog.innerHTML='<header><div><h2 id="planRecoveryTitle">Önceki plan kayıtları</h2><p>Tarayıcıdaki kayıtları koruyarak incele.</p></div><button type="button" id="planRecoveryClose" aria-label="Kurtarma penceresini kapat">×</button></header><div class="plan-recovery-body"><p id="planRecoverySummary" role="status"></p><button type="button" id="planRecoveryDownload">Tüm plan kayıtlarını yedekle</button><p>Bu işlem yalnızca bu uygulamanın plan ve sürüm kayıtlarını indirir. Kayıtları değiştirmez.</p><div id="planRecoveryRecords"></div></div>';
  doc.body.append(dialog);doc.getElementById('planRecoveryClose').onclick=()=>dialog.close();
  doc.getElementById('planRecoveryDownload').onclick=()=>{if(bundle)download(JSON.stringify({...bundle,exportedAt:new Date().toISOString()},null,2),'somass-kayit-kurtarma.json');};
  dialog.addEventListener('click',e=>{const target=e.target.closest('[data-plan-recovery-download]');if(!target||!bundle)return;const r=bundle.records.find(r=>r.key===target.dataset.planRecoveryDownload);if(!r)return;download(r.raw,r.kind==='draft'?'somass-son-calisma-ham.json':'somass-surum-ham.json');});
  if(g.SOMASS_RESTORE_FAILED){const note=doc.createElement('div');note.id='planRecoveryNotice';note.setAttribute('role','status');note.textContent='Önceki çalışma bu tarayıcıda korunuyor. “Önceki planı bul” ile kayıtları inceleyebilirsin.';host.after(note);}
 }
 if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})(typeof globalThis!=='undefined'?globalThis:this);
