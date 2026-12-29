'use strict';
async function openLibrary(){
 const [catalog,texts,groups,styling]=await Promise.all([
   readGallery('library'),readGallery('promptlar'),readGallery('groups'),inspiration?[]:readGallery('fotograflar')
 ]);
 const items=album.combine(styling,catalog.images,groups);
 const body=$('pBody'),hint=$('pHint'),actions=$('versions');
 let session,grouping='';
 const button=(name,action)=>{const b=document.createElement('button');b.type='button';b.textContent=name;b.onclick=action;return b};
 function init(){
  $('app').classList.add('library');
  const title=section||(dropped?'Gitsinler':'Styling seçimi');
  if(!wowPage&&!revisionPage){
   document.title='SO-MASS · '+title;
   $('pageTitle').textContent=title;
   $('wowIntro').textContent=inspiration?'Beğendiğin ilhamları ✦ WOW ile işaretleyebilirsin.':'İşaretle ile fotoğrafta bir bölge seçip notunu kaydet. Kare revize listesine eklenir.';
  }
  $('reviewWow').hidden=wowPage||revisionPage;
  $('q').placeholder=revisionPage?'Ürün, kod veya not':inspiration?'İlham ara':'Ürün veya kod';
  $('q').setAttribute('aria-label',$('q').placeholder);
  $('family').hidden=inspiration;
  $('family').options[0].textContent='Koleksiyon';
  $('withText').hidden=!items.some(x=>x.text);
  $('siteFilter').hidden=inspiration;
  $('siteFilter').onchange=reset;
  const toggle=$('toggleTools');
  if(dropped)$('app').classList.add('dropHelp');
  function filters(open){
   toggle.setAttribute('aria-expanded',String(open));
   toggle.querySelector('span').textContent=open?'Filtreleri gizle':'Ara ve filtrele';
  }
  filters(Boolean($('q').value||params.has('secim')));
  toggle.onclick=()=>filters(toggle.getAttribute('aria-expanded')!=='true');
  const scope=$('groupFilter'),styling=!inspiration&&!wowPage&&!revisionPage;
  if(dropped)$('wowIntro').textContent='Kontrol klasöründe bulunmayan ve sonradan elenen kareler burada. “Kalsın” kareyi seçime taşır. “Bekleyenlere geri al” kararı kaldırır.';const intro=$('wowIntro').textContent;
  scope.hidden=!items.some(x=>x.room||x.copy);
  $('copiesToggle').hidden=inspiration||!items.some(x=>x.copy);
  const views={room:'mekan',frames:'kareler',copies:'tekrarlar'};
  grouping=Object.keys(views).find(k=>views[k]===params.get('grup')&&!scope.querySelector('[data-group="'+k+'"]').hidden)||'';
  function showGroup(){
   for(const b of scope.children)b.setAttribute('aria-pressed',String(b.dataset.group===grouping));
   if(styling&&!dropped)$('wowIntro').textContent='Fotoğrafı açarak seçim yapabilir, bölge işaretleyebilir ve not bırakabilirsin. Her kare ayrı kaydedilir.';
   for(const link of document.querySelectorAll('.lists a, #importNav a')){
    const u=new URL(link.href);
    if(grouping)u.searchParams.set('grup',views[grouping]);else u.searchParams.delete('grup');
    link.href=u.href;
   }
  }
  showGroup();
  for(const btn of scope.children)btn.onclick=()=>{
   if(grouping===btn.dataset.group)return;
   grouping=btn.dataset.group;
   const url=new URL(location.href);
   if(grouping)url.searchParams.set('grup',views[grouping]);else url.searchParams.delete('grup');
   history.replaceState(null,'',url);
   showGroup();shown=48;draw();
   if(scope.getBoundingClientRect().top<0)scope.scrollIntoView({block:'center'})
  };
  $('withText').onclick=()=>{hasText=!hasText;$('withText').setAttribute('aria-pressed',String(hasText));reset()};
  $('removePrompt').onclick=()=>{if(window.confirm('Paylaştığın prompt sürümü kaldırılsın mı? Özgün metin ve diğer sürümler korunur.'))submit('')};
  $('savePrompt').onclick=()=>submit(body.value.trim());
  $('copyPrompt').onclick=async()=>{
    if(!body.value.trim())return;
    try{await navigator.clipboard.writeText(body.value);hint.textContent='Prompt kopyalandı.'}
    catch{body.focus();body.select();hint.textContent='Metin seçildi. Kopyala komutunu kullan.'}
  };
  $('resetPrompt').onclick=()=>setText(session.original,'original');
  body.oninput=()=>{renderActions();hint.textContent='Kaydedince bağlantıyı açan herkes metni görebilir.'};
  window.addEventListener('beforeunload',e=>{if(session&&(session.busy||dirty())){e.preventDefault();e.returnValue=''}});
  setInterval(()=>{if(session&&!session.busy&&!document.hidden)loadVersions(session,false)},20000);
  document.addEventListener('visibilitychange',()=>{if(session&&!session.busy&&!document.hidden)loadVersions(session,false)})
 }
 function card(el,x){
  const photo=el.querySelector('.photo');
  if(x.text){
   const open=button('Promptu aç',()=>{zoom(x);$('promptBox').scrollIntoView({block:'start'})});
   open.className='openPrompt';photo.parentElement.append(open)
  }
 }
 const dirty=()=>!!session&&body.value!==session.start;
 function allowLeave(){
  if(session?.busy){hint.textContent='Kayıt tamamlanıyor…';return false}
  return !dirty()||window.confirm('Kaydetmediğin prompt düzenlemesini bırakmak istiyor musun?')
 }
 function renderActions(){
  const v=body.value.trim();
  $('copyPrompt').disabled=!v;
  $('savePrompt').disabled=session.busy||!session.ready||!v||v===session.original||session.edits.some(e=>e.body===v);
  $('savePrompt').textContent=session.busy?'Kaydediliyor…':session.version?'Sürümümü güncelle':'Ortak kayda ekle';
  $('resetPrompt').hidden=!session.original||body.value===session.original;
  $('removePrompt').hidden=!session.version;
  $('removePrompt').disabled=session.busy||!session.ready;
  body.readOnly=session.busy;
  for(const b of actions.children)b.setAttribute('aria-pressed',String(!dirty()&&session.selected===b.dataset.id))
 }
 function setText(value,id){
  if(session.busy||dirty()&&!window.confirm('Kaydetmediğin değişikliği bırakıp bu sürümü açmak istiyor musun?'))return;
  session.version=session.edits.find(e=>e.person===person)?.version||0;
  session.selected=id;session.start=body.value=value;body.scrollTop=0;
  hint.textContent='Özgün metin korunur. Kendi sürümünü herkes görebilir.';renderActions()
 }
 function versions(s,rows,initial){
  const own=rows.find(e=>e.person===person);
  const selected=rows.find(e=>e.person===s.selected);
  s.ready=true;s.edits=rows;
  actions.replaceChildren();
  function choice(name,value,id){
   const b=button(name,()=>setText(value,id));
   b.dataset.id=id;actions.append(b)
  }
  if(s.original)choice('Özgün metin',s.original,'original');
  for(const e of rows)choice(e.person===person?'Benim sürümüm':'Katılımcı '+e.person,e.body,e.person);
  actions.hidden=!rows.length;
  if(!dirty()){
   const next=initial?own:(!selected&&s.selected!=='original'?own:selected);
   const active=next||(!s.original?rows[0]:null);
   s.version=own?.version||0;
   if(initial||s.selected!==(active?.person||'original')||s.start!==(active?.body||s.original))
    setText(active?.body||s.original,active?.person||'original');
  }else if(initial)s.version=own?.version||0;
  renderActions()
 }
 async function loadVersions(s,initial){
  const seq=++s.seq;
  try{
   const res=await fetch(api+'prompt?code='+s.code,{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(14000)});
   if(!res.ok)throw Error();
   const out=await res.json();
   if(session!==s||s.seq!==seq)return;
   if(out.code!==s.code||!Array.isArray(out.edits))throw Error();
   versions(s,out.edits,initial);
   if(s.failed){hint.textContent='Ortak kayıt güncellendi.';s.failed=false}
  }catch{
   if(session!==s||s.seq!==seq)return;
   s.ready=false;s.failed=true;renderActions();
   hint.textContent='Sürümler yüklenemedi. ';hint.append(button('Yeniden dene',()=>loadVersions(s,true)))
  }
 }
 async function submit(value){
  const s=session;
  if(!s||s.busy||!s.ready)return;
  s.busy=true;s.seq++;renderActions();hint.textContent='Kaydediliyor…';
  try{
   const res=await fetch(api+'prompt',{method:'POST',credentials:'omit',headers:{'Content-Type':'text/plain;charset=UTF-8'},
    body:JSON.stringify({code:s.code,token,version:s.version,body:value}),signal:AbortSignal.timeout(16000)});
   if(res.status===409){
    s.busy=false;await loadVersions(s,false);
    hint.textContent='Sürüm başka bir sekmede değişti. Metnini kopyalayıp güncel sürümü aç.';return
   }
   if(!res.ok)throw Error();
   const out=await res.json();
   if(!out.saved||out.code!==s.code)throw Error();
   s.busy=false;s.start=body.value=value||s.original;s.version=out.version;
   const rows=s.edits.filter(e=>e.person!==person);
   if(value)rows.unshift({person,version:out.version,body:value});
   versions(s,rows,true);
   hint.textContent=value?'Sürümün ortak kayda eklendi.':'Sürümün kaldırıldı.'
  }catch{hint.textContent='Kayıt doğrulanamadı. Metnin burada duruyor. Yeniden dene.'}
  finally{s.busy=false;renderActions()}
 }
 function open(x){
  session=null;
  if(!x.fromPrompt){$('promptBox').hidden=true;return}
  $('promptBox').hidden=false;
  const original=texts[x.text]||'';
  session={original,code:x.code,version:0,edits:[],start:original,selected:'original',seq:0};
  body.value=original;body.scrollTop=0;actions.replaceChildren();actions.hidden=true;
  hint.textContent='Ortak sürümler yükleniyor…';renderActions();loadVersions(session,true)
 }
 function close(){session=null;body.value='';actions.replaceChildren()}
 return {items,texts,init,card,allowLeave,open,close,get grouping(){return grouping}}
}
