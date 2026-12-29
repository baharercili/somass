/* Transient multi-selection; completed group moves and rotations use one validated native undo. */
(function(g){
  'use strict';
  const core=g.SOMASS_MULTI_CORE,byId=id=>document.getElementById(id),copy=x=>JSON.parse(JSON.stringify(x));
  if(!core||typeof model==='undefined'||!byId('canvas')){console.error('Çoklu seçim başlatılamadı.',{core:!!core,plan:typeof model,canvas:!!byId('canvas')});return;}
  const canvas=byId('canvas'),panel=byId('drawingPanel'),ids=new Set(),frames=new Map();
  let enabled=false,gesture=null,ctx=null,rotationState=null,membershipKey='',activeVersion=g.SOMASS_VERSIONS?.getState?.().activeId;
  const decor=()=>g.SOMASS_DECOR,free=o=>core.movable(o,decor()),is3d=()=>g.SOMASS_SPACE_3D?.isActive()===true;
  const toggle=document.createElement('button');toggle.id='multiSelectToggle';toggle.type='button';toggle.className='button secondary';toggle.textContent='Çoklu seç';toggle.setAttribute('aria-pressed','false');toggle.title='Birden çok öğe seç; birlikte taşı ve döndür. Shift + tık ile de seçebilirsin.';
  function placeToggle(){const history=document.querySelector('.drawing-top .history');if(history)history.insertBefore(toggle,byId('undo')||history.firstChild);else byId('panPlan')?.after(toggle);}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',placeToggle,{once:true});else placeToggle();
  const bar=document.createElement('section');bar.id='multiSelectionBar';bar.className='multi-selection-bar';bar.hidden=true;bar.setAttribute('aria-label','Çoklu seçim, taşıma ve döndürme');
  bar.innerHTML='<div class="multi-selection-copy"><strong id="multiSelectionCount" role="status" aria-live="polite"></strong><span id="multiSelectionHint"></span></div><div class="multi-selection-actions"><label>Adım <select id="multiMoveStep" aria-label="Birlikte taşıma adımı"><option value="1">1 cm</option><option value="10" selected>10 cm</option><option value="50">50 cm</option></select></label><div class="multi-selection-arrows"><button type="button" data-multi-move="left" aria-label="Seçilenleri sola taşı">←</button><button type="button" data-multi-move="up" aria-label="Seçilenleri yukarı taşı">↑</button><button type="button" data-multi-move="down" aria-label="Seçilenleri aşağı taşı">↓</button><button type="button" data-multi-move="right" aria-label="Seçilenleri sağa taşı">→</button></div><div class="multi-selection-rotate" role="group" aria-label="Birlikte döndür"><label>Dönüş <select id="multiRotateStep" aria-label="Birlikte döndürme açısı"><option value="15">15°</option><option value="45">45°</option><option value="90" selected>90°</option></select></label><button type="button" data-multi-rotate="left" aria-label="Seçilenleri ortak merkezden sola döndür" title="Sola döndür · Shift + R">↶</button><button type="button" data-multi-rotate="right" aria-label="Seçilenleri ortak merkezden sağa döndür" title="Sağa döndür · R">↷</button></div><button type="button" id="multiClear">Seçimi temizle</button><button type="button" id="multiDone">Bitir</button></div>';
  panel.append(bar);
  const stop=e=>{e.preventDefault();e.stopImmediatePropagation();};
  function prune(){for(const id of ids)if(!model.objects.some(o=>o.id===id&&free(o)))ids.delete(id);}
  function sync(){
    prune();const nextMembership=JSON.stringify([...ids].sort());if(nextMembership!==membershipKey){membershipKey=nextMembership;rotationState=null;}toggle.setAttribute('aria-pressed',String(enabled));toggle.classList.toggle('active',enabled);
    bar.hidden=!enabled&&!ids.size;document.body.classList.toggle('multi-select-active',!bar.hidden);
    byId('multiSelectionCount').textContent=ids.size?ids.size+' öğe seçildi':'Çoklu seçim';
    byId('multiSelectionHint').textContent=ids.size?'Seçili bir öğeyi sürükle veya ortak merkezden döndür. R / Shift + R ile de döndürebilirsin.':'Öğelere tıkla veya 2D planda çerçeve içine al. Shift + tık da kullanabilirsin.';
    bar.querySelectorAll('[data-multi-move],[data-multi-rotate],#multiClear').forEach(b=>b.disabled=!ids.size);
  }
  function poseKey(){return JSON.stringify(model.objects.filter(o=>ids.has(o.id)).slice().sort((a,b)=>a.id.localeCompare(b.id)));}
  function selectionPivot(){
    if(!ids.size){rotationState=null;return null;}
    const key=poseKey();if(!rotationState||rotationState.key!==key){const box=core.bounds(model,[...ids],decor());rotationState={key,pivot:{...box.center}};}
    return rotationState.pivot;
  }
  function unselectNative(){selected=null;g.SOMASS_PRECISION?.noteSelection?.(null,null);}
  function redraw(){sync();render();renderPanels();ctx?.requestDraw();}
  function requestPreview(){render();ctx?.requestDraw();}
  function release(current){try{if(current?.canvas.hasPointerCapture(current.pointerId))current.canvas.releasePointerCapture(current.pointerId);}catch(_){}g.SOMASS_SPACE_3D?.interaction?.(false);}
  function resetPoses(){if(!ctx)return;for(const stored of model.objects){const group=instance(stored.id);if(!group)continue;const o=decor()?.isElement(stored)?decor().resolve(stored,model):stored;group.position.set(o.x,g.SOMASS_SUPPORT?.elevation(o,model)||0,o.y);group.rotation.y=-o.rotation*Math.PI/180;group.updateMatrixWorld(true);}ctx.requestDraw();}
  function cancel(){if(!gesture)return;const old=gesture;gesture=null;if(old.marquee){ids.clear();old.prior.forEach(id=>ids.add(id));sync();}release(old);resetPoses();requestPreview();}
  function clear(turnOff=false){cancel();rotationState=null;ids.clear();if(turnOff)enabled=false;unselectNative();redraw();}
  function enable(value){cancel();enabled=value;if(value){
    g.SOMASS_CATALOG_PLACEMENT?.cancelPick?.(false);g.SOMASS_DECOR_UI?.cancelPick?.();g.SOMASS_PARTITIONS?.cancelPick?.();
    g.SOMASS_GUIDES?.cancelPick?.(false);g.SOMASS_FLOOR_JOINTS?.cancelPick?.(false);g.SOMASS_TILE_FLOOR?.cancelPick?.(false);g.SOMASS_INSTALLATIONS?.cancelPick?.(false);
    g.SOMASS_3D_EDIT?.cancelDrag?.();const first=model.objects.find(o=>o.id===selected&&free(o));if(first)ids.add(first.id);setTool('select');unselectNative();
  }else ids.clear();redraw();}
  toggle.onclick=()=>enable(!enabled);byId('multiClear').onclick=()=>clear();byId('multiDone').onclick=()=>clear(true);
  function apply(next,pivot=null){const valid=validateState(next);if(JSON.stringify(valid)===JSON.stringify(model))return false;commit();model=valid;rotationState=pivot?{key:poseKey(),pivot:{...pivot}}:null;unselectNative();changed();syncFields();sync();ctx?.requestDraw();return true;}
  function nudge(direction,event={}){if(!ids.size)return;cancel();const amount=Number(byId('multiMoveStep').value)*(event.shiftKey ? .1 : 1),d={left:[-amount,0],right:[amount,0],up:[0,-amount],down:[0,amount]}[direction];if(!d)return;try{apply(core.translate(model,[...ids],...d,decor()));}catch(e){toast(e.message||'Öğeler taşınamadı.');}}
  bar.querySelectorAll('[data-multi-move]').forEach(b=>b.onclick=e=>nudge(b.dataset.multiMove,e));
  function rotate(degrees){if(!ids.size)return false;cancel();try{const pivot={...selectionPivot()};return apply(core.rotate(model,[...ids],degrees,decor(),pivot),pivot);}catch(error){toast(error.message||'Öğeler döndürülemedi.');return false;}}
  function turn(sign){return rotate(Number(byId('multiRotateStep').value)*sign);}
  bar.querySelectorAll('[data-multi-rotate]').forEach(b=>b.onclick=()=>turn(b.dataset.multiRotate==='left'?-1:1));
  function blocked(){return tool!=='select'||g.SOMASS_CANVAS_PANNING||g.SOMASS_CATALOG_PLACEMENT?.isPicking?.()||g.SOMASS_DECOR_UI?.isPicking?.()||g.SOMASS_PARTITIONS?.isPicking?.()||g.SOMASS_SPACE_3D?.isFocusing?.()||(is3d()&&g.SOMASS_SPACE_3D?.isPanning?.());}
  function surface(e){if(canvas.contains(e.target)&&!is3d())return canvas;if(ctx?.canvas.contains(e.target)&&is3d())return ctx.canvas;return null;}
  function instance(id){return g.SOMASS_CATALOG_RENDERING?.instances?.get(id)?.group||ctx?.getPartitionGroup?.(id);}
  function ray(e){const T=g.THREE,r=ctx.canvas.getBoundingClientRect(),caster=new T.Raycaster();caster.setFromCamera(new T.Vector2((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1),ctx.camera);return caster;}
  function ground(e){if(!is3d())return rawPoint(e);const caster=ray(e),T=g.THREE;if(Math.abs(caster.ray.direction.y)<.0001)return null;const p=new T.Vector3();return caster.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),0),p)?{x:p.x,y:p.z}:null;}
  function hit(e){
    if(!is3d())return e.target.closest('[data-id]')?.dataset.id||null;
    const caster=ray(e),objects=model.objects.filter(free),groups=objects.map(o=>instance(o.id)).filter(o=>o?.parent),hits=caster.intersectObjects(groups,true);
    const visible=node=>{for(let p=node;p;p=p.parent)if(!p.visible)return false;return true;};
    const first=hits.find(h=>visible(h.object));if(!first)return null;
    const blockers=[];ctx.scene.traverse(mesh=>{if(!mesh.isMesh||!visible(mesh))return;let node=mesh,member=false;while(node){if(groups.includes(node))member=true;node=node.parent;}if(!member&&[].concat(mesh.material||[]).some(m=>m&&m.visible!==false&&(!m.transparent||m.opacity>=.8)))blockers.push(mesh);});
    const obstacle=caster.intersectObjects(blockers,false)[0];if(obstacle&&obstacle.distance<first.distance-.5)return null;
    for(const h of hits){if(!visible(h.object))continue;for(const o of objects){let p=h.object;while(p){if(p===instance(o.id))return o.id;p=p.parent;}}}return null;
  }
  document.addEventListener('pointerdown',e=>{
    if(gesture){if(e.pointerId!==gesture.pointerId){stop(e);cancel();}return;}
    const target=surface(e);if(!target||e.button!==0||e.isPrimary===false||blocked())return;
    const id=hit(e),object=model.objects.find(o=>o.id===id),additive=e.shiftKey||e.ctrlKey||e.metaKey,multi=enabled||additive;
    if(!multi&&!ids.has(id)){if(ids.size){ids.clear();sync();ctx?.requestDraw();}return;}
    if(id&&!free(object)){
      if(multi){stop(e);toast('Duvara bağlı öğeler ve yapı elemanları birlikte taşınamaz.');}return;
    }
    if(!id&&is3d()){if(multi){stop(e);ids.clear();unselectNative();redraw();}return;}
    const origin=ground(e);if(!origin)return;stop(e);g.SOMASS_3D_EDIT?.cancelDrag?.();
    if(additive&&!ids.size){const old=model.objects.find(o=>o.id===selected&&free(o));if(old)ids.add(old.id);}
    const prior=[...ids],already=ids.has(id);
    if(id)ids.add(id);else if(!additive)ids.clear();
    unselectNative();
    const movingIds=new Set(ids);for(const o of model.objects)if(ids.has(o.wallAnchor?.wallId))movingIds.add(o.id);
    gesture={canvas:target,pointerId:e.pointerId,origin,client:{x:e.clientX,y:e.clientY},before:model,fingerprint:JSON.stringify(model),ids:[...ids],movingIds,prior,anchor:id,three:is3d(),marquee:!id,additive,toggleOnClick:!!id&&already&&multi,moved:false,motion:g.SOMASS_PRECISION?.createDragMotion?.(),point:origin,draft:null};
    try{target.setPointerCapture(e.pointerId);target.focus({preventScroll:true});}catch(_){}redraw();
  },true);
  document.addEventListener('pointermove',e=>{
    const current=gesture;if(!current||e.pointerId!==current.pointerId)return;stop(e);
    if(JSON.stringify(model)!==current.fingerprint){cancel();toast('Plan güncellendi; taşıma iptal edildi.');return;}
    const p=ground(e);if(!p)return;if(!current.moved&&Math.hypot(e.clientX-current.client.x,e.clientY-current.client.y)<3)return;
    current.moved=true;current.point=p;
    if(current.marquee){const rect={minX:Math.min(p.x,current.origin.x),maxX:Math.max(p.x,current.origin.x),minY:Math.min(p.y,current.origin.y),maxY:Math.max(p.y,current.origin.y)};ids.clear();if(current.additive)current.prior.forEach(id=>ids.add(id));model.objects.filter(free).filter(o=>core.inRect(o,rect,model,decor())).forEach(o=>ids.add(o.id));}
    else{
      const raw={x:p.x-current.origin.x,y:p.y-current.origin.y},delta=g.SOMASS_PRECISION?.dragDelta?.(raw,e,current.motion)||raw,anchor=current.before.objects.find(o=>o.id===current.anchor);
      let point={x:anchor.x+delta.x,y:anchor.y+delta.y};if(!g.SOMASS_PRECISION||g.SOMASS_PRECISION.shouldSnap(e))point=snapped(point);
      try{current.draft=core.translate(current.before,current.ids,point.x-anchor.x,point.y-anchor.y,decor());}catch(error){toast(error.message);cancel();return;}
      g.SOMASS_SPACE_3D?.interaction?.(true);
    }
    sync();requestPreview();
  },true);
  function finish(e){const old=gesture;if(!old||e.pointerId!==old.pointerId)return;stop(e);gesture=null;release(old);
    if(old.moved&&old.draft){
      if(JSON.stringify(model)!==old.fingerprint){resetPoses();toast('Plan güncellendi; taşıma iptal edildi.');}
      else try{if(JSON.stringify(old.draft)!==old.fingerprint)apply(old.draft);}catch(error){resetPoses();toast(error.message||'Öğeler taşınamadı.');}
    }else if(old.toggleOnClick)ids.delete(old.anchor);
    redraw();
  }
  document.addEventListener('pointerup',finish,true);
  for(const name of ['pointercancel','lostpointercapture'])document.addEventListener(name,e=>{if(gesture?.pointerId===e.pointerId){stop(e);cancel();}},true);
  g.addEventListener('blur',cancel);
  document.addEventListener('wheel',()=>{if(gesture)cancel();},true);
  g.addEventListener('keydown',e=>{
    if(e.target.closest?.('input,textarea,select,[contenteditable]')||document.querySelector('dialog[open]'))return;
    if(e.key==='Escape'&&(gesture||enabled||ids.size)){stop(e);if(gesture)cancel();else clear(true);return;}
    const key=e.key.toLowerCase();
    if((enabled||ids.size)&&(e.ctrlKey||e.metaKey)&&key==='a'){stop(e);cancel();model.objects.filter(free).forEach(o=>ids.add(o.id));unselectNative();redraw();return;}
    if(!ids.size)return;
    if((e.ctrlKey||e.metaKey)&&key==='z'){if(gesture){stop(e);cancel();}return;}
    const direction={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down'}[e.key];
    if(direction&&!e.ctrlKey&&!e.metaKey){stop(e);nudge(direction,e);return;}
    if(key==='r'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){stop(e);turn(e.shiftKey?-1:1);return;}
    if(['delete','backspace','r'].includes(key)||((e.ctrlKey||e.metaKey)&&key==='d')){stop(e);if(key==='delete'||key==='backspace')toast('Toplu seçim taşıma içindir. Silmek için tek bir öğe seç.');}
  },true);
  const previousScene=renderScene;
  renderScene=function(k=1,printing=false){
    if(printing)return previousScene(k,printing);
    const saved=model,plan=gesture?.draft||saved;let out;
    try{model=plan;out=previousScene(k,printing);}finally{model=saved;}
    for(const o of plan.objects.filter(o=>ids.has(o.id))){const points=core.footprint(o,plan,decor());out+=`<polygon data-multi-id="${esc(o.id)}" points="${points.map(p=>p.x+','+p.y).join(' ')}" fill="#637c4118" stroke="#52723f" stroke-width="${2*k}" pointer-events="none"/>`;}
    if(ids.size>1&&!gesture){const pivot=selectionPivot();if(pivot)out+=`<g data-multi-pivot="true" transform="translate(${pivot.x} ${pivot.y})" pointer-events="none"><circle r="${5*k}" fill="#fffef8" stroke="#52723f" stroke-width="${1.2*k}"/><path d="M${-9*k} 0H${9*k}M0 ${-9*k}V${9*k}" stroke="#52723f" stroke-width="${k}"/></g>`;}
    if(gesture?.marquee&&gesture.moved){const a=gesture.origin,b=gesture.point;out+=`<rect x="${Math.min(a.x,b.x)}" y="${Math.min(a.y,b.y)}" width="${Math.abs(a.x-b.x)}" height="${Math.abs(a.y-b.y)}" fill="#637c4122" stroke="#52723f" stroke-width="${k}" stroke-dasharray="${5*k} ${3*k}" pointer-events="none"/>`;}
    return out;
  };
  function dropFrames(){for(const line of frames.values()){line.removeFromParent();line.geometry.dispose();line.material.dispose();}frames.clear();}
  function draw3d(){
    if(!ctx)return;prune();const plan=gesture?.draft||model,T=g.THREE;
    for(const[id,line]of frames)if(!ids.has(id)){line.removeFromParent();line.geometry.dispose();line.material.dispose();frames.delete(id);}
    const moving=gesture?.draft?gesture.movingIds:new Set();
    for(const o of plan.objects){
      if(moving.has(o.id)){const group=instance(o.id);if(group){group.position.set(o.x,g.SOMASS_SUPPORT?.elevation(o,plan)||0,o.y);group.rotation.y=-o.rotation*Math.PI/180;group.updateMatrixWorld(true);}}
      if(!ids.has(o.id))continue;
      let line=frames.get(o.id);if(!line){line=new T.LineLoop(new T.BufferGeometry(),new T.LineBasicMaterial({color:'#52723f',depthTest:false,transparent:true,opacity:.95}));line.renderOrder=1001;line.frustumCulled=false;frames.set(o.id,line);ctx.scene.add(line);}
      const points=core.footprint(o,plan,decor()),height=(g.SOMASS_SUPPORT?.elevation(o,plan)||0)+1.5,values=new Float32Array(points.flatMap(p=>[p.x,height,p.y]));
      let attribute=line.geometry.getAttribute('position');if(!attribute||attribute.array.length!==values.length){attribute=new T.Float32BufferAttribute(values,3);line.geometry.setAttribute('position',attribute);}else{attribute.array.set(values);attribute.needsUpdate=true;}line.geometry.computeBoundingSphere();line.visible=true;
    }
  }
  const edit=g.SOMASS_3D_EDIT;
  if(edit){const connect=edit.connect,beforeDraw=edit.beforeDraw,disconnect=edit.disconnect;
    edit.connect=function(context){if(ctx?.scene!==context.scene)dropFrames();ctx=context;return connect(context);};
    edit.beforeDraw=function(){beforeDraw();draw3d();};
    edit.disconnect=function(){cancel();dropFrames();ctx=null;return disconnect();};
  }
  const oldTool=setTool;setTool=function(next){if(next!=='select'&&(enabled||ids.size))clear(true);return oldTool(next);};
  document.addEventListener('click',e=>{if(e.target.closest('#space2dButton,#space3dButton,#space3dCameraMode,#space3dPickFocus,#space3dPanMode,#panPlan,#catalogProductsButton,#studioProducts,#studioDecor,#studioStructure'))cancel();},true);
  document.addEventListener('somass:versions-change',e=>{const next=e.detail?.activeId;if(next!==undefined&&next!==activeVersion){activeVersion=next;clear(true);}});
  g.SOMASS_MULTI_SELECTION={ids:()=>[...ids],isEnabled:()=>enabled,enable,clear:()=>clear(true),cancel,nudge,rotate,pivot:()=>{const p=selectionPivot();return p?{...p}:null;}};
  sync();
})(globalThis);
