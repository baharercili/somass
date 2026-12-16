/* Select wall faces first, then apply one reviewed cladding operation. */
(function(g){
 'use strict';
 const C=g.SOMASS_WALL_CLADDING_CORE,A=g.SOMASS_DECOR,$=id=>document.getElementById(id),copy=x=>JSON.parse(JSON.stringify(x));
 if(!C||!A||typeof model==='undefined')return;
 let state=null,ctx=null,ghosts=[],ghostSignature='';const hiddenGroups=new Map();
 const pane=document.createElement('section');pane.id='wallCladdingPanel';pane.className='wall-cladding-panel';pane.hidden=true;pane.setAttribute('aria-label','Alanı ahşap kapla');
 pane.innerHTML='<header><div><small>TOPLU KAPLAMA</small><h3>Alanı ahşap kapla</h3></div><button type="button" id="claddingClose" aria-label="Alan kaplamayı kapat">×</button></header><p class="cladding-intro">Kaplanacak duvar yüzlerine tıkla. Seçilen yüzler birlikte kaplanır; tekrar tıklayarak seçimden çıkar.</p><button type="button" id="claddingPickMode" aria-pressed="true">Duvar seçimi açık</button><form id="claddingForm"><div class="cladding-fields"><label>Meşe tonu<select id="claddingWood"><option value="#bd996e">Natürel meşe</option><option value="#665642">Koyu meşe</option><option value="custom">Özel renk</option></select></label><label id="claddingColorRow" hidden>Renk<input id="claddingColor" type="color" value="#665642"></label><label class="cladding-wide">Kaplama yüksekliği<select id="claddingHeightMode"><option value="band">Duvar boya bitişine kadar</option><option value="ceiling">Tavana kadar</option><option value="custom">Özel kot</option></select></label><label>Üst kot · cm<input id="claddingTop" inputmode="decimal" required></label><label>Alt kot · cm<input id="claddingBottom" value="0" inputmode="decimal" required></label></div><details class="cladding-options"><summary>Panel ve boşluk ayarları</summary><div class="cladding-fields"><label>Kalınlık · cm<input id="claddingDepth" value="3" inputmode="decimal" required></label><label>Panel aralığı · cm<input id="claddingModule" value="80" inputmode="decimal" required></label></div><label class="cladding-check"><input id="claddingOpenJoints" type="checkbox">Aradaki çıtaları kaldır</label><label class="cladding-check"><input id="claddingCoverGlazing" type="checkbox" checked>Cam boşluklarını da kapla</label><p>Kapı açıklıkları açık kalır.</p></details><div class="cladding-selection"><div class="cladding-list-heading"><strong id="claddingCount" role="status" aria-live="polite">Henüz yüz seçilmedi</strong><button type="button" id="claddingClear">Temizle</button></div><ol id="claddingFaces"></ol><button type="button" id="claddingConnected">Kısa dönüşleri ve aynı hattı ekle</button></div><p class="cladding-note">Seçilen bölümdeki mevcut ahşap kaplamalar yenilenir. Tüm işlem tek adımda geri alınabilir.</p><p id="claddingError" role="alert"></p><button type="submit" id="claddingApply">Seçilen yüzleri kapla</button></form>';
 $('drawingPanel').append(pane);
 const version=()=>g.SOMASS_VERSIONS?.getState?.().activeId;
 const fingerprint=()=>JSON.stringify(model),is3d=()=>g.SOMASS_SPACE_3D?.isActive?.()===true;
 const num=id=>Number($(id).value.trim().replace(',','.'));
 const fmt=n=>typeof g.fmt==='function'?g.fmt(n):Number(n.toFixed(1)).toLocaleString('tr-TR');
 const stop=e=>{e.preventDefault();e.stopImmediatePropagation();};
 function dropGhosts(){for(const [group,wasVisible]of hiddenGroups)group.visible=wasVisible;hiddenGroups.clear();for(const group of ghosts){group.removeFromParent();group.userData?.disposeDecor?.();}ghosts=[];ghostSignature='';}
 function settings(){return{kind:'wall-panel',label:'Ahşap alan kaplama',color:$('claddingWood').value==='custom'?$('claddingColor').value:$('claddingWood').value,lengthCm:300,heightCm:num('claddingTop'),bottomCm:num('claddingBottom'),depthCm:num('claddingDepth'),moduleWidthCm:num('claddingModule'),rotation:0,curveCm:0,fitWall:true,coverGlazing:$('claddingCoverGlazing').checked,openPanelJoints:$('claddingOpenJoints').checked};}
 function cancel(redraw=true){if(!state)return;const prior=state;state=null;pane.hidden=true;g.SOMASS_DECOR_PICKING=false;dropGhosts();if(prior.ownPan)oldTool('select');$(prior.editMode?'space3dEditMode':'space3dCameraMode')?.click();if(redraw){render();ctx?.requestDraw();}}
 function fresh(){if(!state)return false;if(state.fingerprint!==fingerprint()||state.version!==version()){cancel(false);toast('Plan güncellendi. Kaplama yüzlerini yeniden seç.');return false;}return true;}
 function reviewPlan(){
  if(!fresh()||!state.faces.size)return{plan:model,panels:[],replaced:[]};
  const signature=JSON.stringify([[...state.faces.keys()],settings()]);if(state.review?.signature===signature)return state.review;
  let serial=0;const plan=C.apply(model,[...state.faces.values()],settings(),()=>serial++===0?'wall-cladding-preview':'wall-cladding-preview-'+serial,A),panels=plan.objects.filter(o=>o.wallCladding?.groupId==='wall-cladding-preview'),byId=new Map(plan.objects.map(o=>[o.id,o]));
  const replaced=model.objects.filter(o=>o.kind==='wall-panel'&&JSON.stringify(o)!==JSON.stringify(byId.get(o.id))).map(o=>o.id);
  return state.review={signature,plan,panels,replaced};
 }
 function preview(){return reviewPlan().panels;}
 function syncHeight(){const mode=$('claddingHeightMode').value,s=model.spaceSettings||{};if(mode!=='custom')$('claddingTop').value=mode==='ceiling'?s.ceilingHeightCm||472:(s.glazingHeightCm??262)+(s.glazingTopBandCm??70);$('claddingTop').disabled=mode!=='custom';}
 function sync(){
  if(!state)return;
  const faces=[...state.faces.values()];$('claddingCount').textContent=faces.length?faces.length+' yüz · '+fmt(faces.reduce((sum,f)=>sum+f.length,0))+' cm':'Henüz yüz seçilmedi';
  $('claddingFaces').replaceChildren();
  for(const f of faces){const li=document.createElement('li'),name=document.createElement('span'),flip=document.createElement('button'),remove=document.createElement('button');name.textContent=f.label+' · '+fmt(f.length)+' cm';flip.type=remove.type='button';flip.textContent='Yüzü çevir';flip.title='Bu duvarın karşı yüzünü seç';remove.textContent='×';remove.setAttribute('aria-label',f.label+' seçimini kaldır');flip.onclick=()=>{if(!fresh())return;const p={x:(f.start.x+f.end.x)/2,y:(f.start.y+f.end.y)/2};try{const other=C.pick(model,p,A,{wallId:f.wallId,side:-f.side});if(other){state.faces.delete(f.key);state.faces.set(other.key,other);refresh();}}catch(e){showError(e);}};remove.onclick=()=>{state.faces.delete(f.key);refresh();};li.append(name,flip,remove);$('claddingFaces').append(li);}
  $('claddingClear').disabled=$('claddingConnected').disabled=!faces.length;$('claddingApply').disabled=!faces.length;
  $('claddingPickMode').textContent=state.picking?'Duvar seçimi açık':'Görünümü ayarlıyorsun · seçime dön';$('claddingPickMode').setAttribute('aria-pressed',String(state.picking));
  pane.classList.toggle('cladding-paused',!state.picking);$('claddingError').textContent='';
  try{preview();}catch(error){$('claddingError').textContent=error.message;$('claddingApply').disabled=true;}
 }
 function showError(error){$('claddingError').textContent=error.message||'Kaplama ayarlarını kontrol et.';}
 function refresh(){if(!fresh())return;ghostSignature='';sync();render();ctx?.requestDraw();}
 function begin(values={}){
  cancel(false);const initial=model.objects.find(o=>o.id===selected&&o.kind==='wall-panel'),editMode=$('space3dEditMode')?.getAttribute('aria-pressed')!=='false';
  g.SOMASS_MULTI_SELECTION?.clear?.();g.SOMASS_DECOR_UI?.cancelPick?.();g.SOMASS_PARTITIONS?.cancelPick?.(false);g.SOMASS_CATALOG_PLACEMENT?.cancelPick?.(false);g.SOMASS_GUIDES?.cancelPick?.(false);g.SOMASS_FLOOR_JOINTS?.cancelPick?.(false);g.SOMASS_TILE_FLOOR?.cancelPick?.(false);g.SOMASS_INSTALLATIONS?.cancelPick?.(false);g.SOMASS_3D_EDIT?.cancelDrag?.();g.SOMASS_DESIGN_UI?.close?.();g.SOMASS_STUDIO_UI?.closeTools?.();g.SOMASS_STUDIO_UI?.hideInspector?.();
  const nativePanel=$('decorElementsPanel');if(nativePanel)nativePanel.hidden=true;setTool('select');selected=null;
  // In 3D, empty-space drags continue to orbit instead of moving furniture.
  $('space3dCameraMode')?.click();
  const s=model.spaceSettings||{},v={heightCm:(s.glazingHeightCm??262)+(s.glazingTopBandCm??70),bottomCm:0,depthCm:3,moduleWidthCm:80,color:'#665642',openPanelJoints:false,coverGlazing:true,...values};
  $('claddingWood').value=['#bd996e','#665642'].includes(v.color)?v.color:'custom';$('claddingColor').value=v.color;$('claddingColorRow').hidden=$('claddingWood').value!=='custom';
  $('claddingTop').value=v.heightCm;$('claddingBottom').value=v.bottomCm;$('claddingDepth').value=v.depthCm;$('claddingModule').value=v.moduleWidthCm;$('claddingOpenJoints').checked=v.openPanelJoints===true;$('claddingCoverGlazing').checked=v.coverGlazing!==false;
  const band=(s.glazingHeightCm??262)+(s.glazingTopBandCm??70);$('claddingHeightMode').value=Math.abs(v.heightCm-band)<.01?'band':Math.abs(v.heightCm-(s.ceilingHeightCm||472))<.01?'ceiling':'custom';syncHeight();
  state={faces:new Map(),fingerprint:fingerprint(),version:version(),picking:true,editMode,ownPan:false};pane.hidden=false;g.SOMASS_DECOR_PICKING=true;
  if(initial?.wallAnchor)try{const p=A.resolve(initial,model),face=C.pick(model,{x:p.x,y:p.y},A,{wallId:p.wallAnchor.wallId,side:p.wallAnchor.side});if(face)state.faces.set(face.key,face);}catch(_){}
  refresh();
 }
 function visible(node){for(let n=node;n;n=n.parent)if(!n.visible)return false;return true;}
 function pick3d(e){
  if(!ctx)return null;const T=g.THREE,r=ctx.canvas.getBoundingClientRect(),ray=new T.Raycaster();ray.setFromCamera(new T.Vector2((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1),ctx.camera);
  const frames=new Map(C.surfaces(model,A).map(f=>[f.wallId,f.frame])),targets=[];
  ctx.scene.traverse(mesh=>{if(!mesh.isMesh||!visible(mesh))return;for(let n=mesh;n;n=n.parent)if(n.userData?.wallCladdingGhost)return;let id=mesh.userData?.wallId||mesh.userData?.partitionObjectId;const o=model.objects.find(o=>o.id===id);if(o?.wallAnchor)id=o.wallAnchor.wallId;if(frames.has(id))targets.push(mesh);});
  for(const h of ray.intersectObjects(targets,false)){
   const id=h.object.userData?.wallId||h.object.userData?.partitionObjectId,o=model.objects.find(o=>o.id===id),wallId=o?.wallAnchor?.wallId||id,f=frames.get(wallId);if(!f)continue;
   let side=o?.wallAnchor?.side;
   if(!side){if(!h.face)continue;const n=h.face.normal.clone().transformDirection(h.object.matrixWorld),dot=-f.uy*n.x+f.ux*n.z;if(Math.abs(dot)<.35)continue;side=dot>0?1:-1;}
   return C.pick(model,{x:h.point.x,y:h.point.z},A,{wallId,side});
  }return null;
 }
 function pick2d(e){const p=rawPoint(e),id=e.target.closest('[data-id]')?.dataset.id,o=model.objects.find(o=>o.id===id),known=C.surfaces(model,A).some(f=>f.wallId===id);return C.pick(model,p,A,{wallId:o?.wallAnchor?.wallId||(known?id:undefined),side:o?.wallAnchor?.side});}
 document.addEventListener('pointerdown',e=>{
  if(!state||!fresh()||!state.picking||e.button!==0||e.isPrimary===false)return;
  const three=is3d(),surface=three?ctx?.canvas:$('canvas');if(!surface?.contains(e.target)||(!three&&g.SOMASS_CANVAS_PANNING))return;
  let face;try{face=three?pick3d(e):pick2d(e);}catch(error){stop(e);showError(error);return;}
  if(!face){if(!three)stop(e);return;}stop(e);if(state.faces.has(face.key))state.faces.delete(face.key);else state.faces.set(face.key,face);refresh();
 },true);
 document.addEventListener('dblclick',e=>{if(state&&((is3d()&&ctx?.canvas.contains(e.target))||(!is3d()&&$('canvas').contains(e.target))))stop(e);},true);
 document.addEventListener('click',e=>{if(state&&e.target.closest('#studioPaint,#studioProducts,#studioStructure,#studioDecor,#studioSettings,#studioSelection,#studioHelp,#projectVersionsOpen,#studioImport,#designAdd-wall-finish,#designAdd-indoor-plant,#showroomModelsButton,#catalogProductsButton,#partitionWallButton,#multiSelectToggle,#panPlan,#space3dEditMode,[data-tool],[data-segment-kind],#pickWallStart,#pickTileOrigin,#guidePick,#guideReselect,#guidePickA,#guidePickB,#addFloorJoint,#moveFloorJoint,#addSocketTool,#addTrackTool,#moveFixtureTrack'))cancel();},true);
 document.addEventListener('keydown',e=>{if(!state||e.target.closest?.('input,textarea,select,[contenteditable]'))return;if(e.key==='Escape'){stop(e);cancel();}},true);
 document.addEventListener('somass:versions-change',()=>{if(state&&!fresh()){render();ctx?.requestDraw();}});
 $('claddingClose').onclick=()=>cancel();$('claddingClear').onclick=()=>{if(state){state.faces.clear();refresh();}};
 $('claddingPickMode').onclick=()=>{if(state){state.picking=!state.picking;state.ownPan=!state.picking;g.SOMASS_DECOR_PICKING=state.picking;oldTool(state.picking?'select':'pan');refresh();}};
 $('claddingConnected').onclick=()=>{if(!fresh())return;try{for(const f of C.connected(model,[...state.faces.values()],A))state.faces.set(f.key,f);refresh();}catch(error){showError(error);}};
 $('claddingWood').onchange=()=>{$('claddingColorRow').hidden=$('claddingWood').value!=='custom';refresh();};$('claddingHeightMode').onchange=()=>{syncHeight();refresh();};
 for(const id of ['claddingTop','claddingBottom','claddingDepth','claddingModule','claddingColor','claddingOpenJoints','claddingCoverGlazing'])$(id).addEventListener('input',refresh);
 $('claddingForm').onsubmit=e=>{e.preventDefault();if(!fresh()||!state.faces.size)return;try{const next=C.apply(model,[...state.faces.values()],settings(),uid,A),valid=validateState(next);cancel(false);commit();model=valid;selected=null;changed();syncFields();g.SOMASS_3D_EDIT?.refresh?.();ctx?.requestDraw();toast('Seçilen duvar yüzleri birlikte kaplandı.');}catch(error){showError(error);}};
 const oldScene=renderScene;renderScene=function(k=1,printing=false){
  if(printing||!fresh())return oldScene(k,printing);let out;const saved=model;
  try{const reviewed=reviewPlan();try{model=reviewed.plan;out=oldScene(k,printing);}finally{model=saved;}for(const f of state.faces.values())out+='<path data-cladding-face="'+String(f.key).replace(/[&<>"']/g,'')+'" d="M'+f.start.x+' '+f.start.y+'L'+f.end.x+' '+f.end.y+'" fill="none" stroke="#52723f" stroke-width="'+(5*k)+'" pointer-events="none"/>';return out;}catch(_){model=saved;return oldScene(k,printing);}
 };
 function hideReplaced(reviewed){for(const id of reviewed.replaced){const group=ctx.getPartitionGroup?.(id);if(group){if(!hiddenGroups.has(group))hiddenGroups.set(group,group.visible);group.visible=false;}}}
 function draw3d(){
  if(!ctx||!fresh())return;const signature=JSON.stringify([[...state.faces.keys()],settings()]);if(signature===ghostSignature&&ghosts.every(group=>group.parent===ctx.scene)){try{hideReplaced(reviewPlan());}catch(error){showError(error);}return;}dropGhosts();ghostSignature=signature;
  try{const reviewed=reviewPlan(),proposed=reviewed.panels,draft=reviewed.plan;hideReplaced(reviewed);for(const o of proposed){const group=A.build(g.THREE,o,draft);group.userData.wallCladdingGhost=true;group.traverse(mesh=>{if(mesh.isMesh){mesh.castShadow=false;for(const m of [].concat(mesh.material)){m.color?.lerp?.(new g.THREE.Color('#87a566'),.10);}}});group.renderOrder=20;ctx.scene.add(group);ghosts.push(group);}}catch(error){showError(error);}
 }
 const edit=g.SOMASS_3D_EDIT;if(edit){const connect=edit.connect,before=edit.beforeDraw,disconnect=edit.disconnect;edit.connect=function(context){if(ctx?.scene!==context.scene)dropGhosts();ctx=context;return connect(context);};edit.beforeDraw=function(){before();draw3d();};edit.disconnect=function(){dropGhosts();ctx=null;return disconnect();};}
 const oldTool=setTool;setTool=function(next){if(state&&next!=='select')cancel(false);return oldTool(next);};
 function addEntry(){const entry=document.createElement('button');entry.id='wallCladdingOpen';entry.type='button';entry.className='button secondary';entry.textContent='Alanı ahşap kapla';entry.onclick=()=>begin();const group=document.querySelector('.studio-tool-group[data-group="decor"]>div')||document.querySelector('.easy-actions');group?.append(entry);}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',addEntry,{once:true});else addEntry();
 g.SOMASS_WALL_CLADDING_UI={begin,cancel,isPicking:()=>!!state?.picking,isOpen:()=>!!state};
})(globalThis);
