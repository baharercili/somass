/* Native one-step undo controls for a selected wall's upper limit. */
(function(g){
 'use strict';if(!g.document)return;
 const doc=g.document,byId=id=>doc.getElementById(id),core=()=>g.SOMASS_WALL_HEIGHT;
 const fmt=n=>new Intl.NumberFormat('tr-TR',{maximumFractionDigits:1}).format(n);
 const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let dialog,select,input,lastKey='';
 function state(){return typeof model!=='undefined'?model:null;}
 function label(w,plan){const i=plan.walls.findIndex(v=>v.id===w.id);if(i>=0)return(w.label||'Duvar '+String(i+1).padStart(2,'0'))+' · '+fmt(Math.hypot(w.b.x-w.a.x,w.b.y-w.a.y))+' cm';const r=plan.rooms?.find(r=>r.id===w.roomId);return(r?.code||'Oda')+' · '+(w.roomEdgeIndex+1)+'. duvar · '+fmt(Math.hypot(w.b.x-w.a.x,w.b.y-w.a.y))+' cm';}
 function refresh(force=false){
  const plan=state();if(!dialog?.open||!plan||!core())return;
  const key=JSON.stringify([plan.walls,plan.rooms,plan.wallHeights,plan.spaceSettings?.ceilingHeightCm]);if(!force&&key===lastKey)return;lastKey=key;
  const wanted=select.value,items=core().walls(plan).filter(w=>core().editable(plan,w.id));
  select.innerHTML='<option value="">Bir duvar seç</option>'+items.map(w=>'<option value="'+escape(w.id)+'">'+escape(label(w,plan))+'</option>').join('');
  select.value=items.some(w=>w.id===wanted)?wanted:'';updateField();
 }
 function updateField(){const plan=state(),wall=core()?.walls(plan).find(w=>w.id===select.value);input.disabled=!wall;byId('wallHeightApply').disabled=!wall;byId('wallHeightClear').disabled=!wall;byId('wallHeight332').disabled=!wall;if(wall){input.value=String(core().get(plan,wall.id)).replace('.',',');byId('wallHeightSelected').textContent=label(wall,plan);}else{input.value='';byId('wallHeightSelected').textContent='Yüksekliğini değiştireceğin duvarı seç.';}}
 function apply(height){
  try{
   const plan=state();if(!select.value)return;
   const next=validateState(core().set(plan,select.value,height));
   if(JSON.stringify(next.wallHeights)===JSON.stringify(plan.wallHeights)){toast('Bu yükseklik zaten uygulanmış.');return;}
   commit();model=next;changed();syncFields();g.SOMASS_SPACE_3D?.refresh?.();
   toast(height===null?'Duvar tam yüksekliğine döndü.':'Duvar '+fmt(height)+' cm hizasında bitiyor.');refresh(true);
  }catch(e){toast(e.message||'Duvar yüksekliği kaydedilemedi.');}
 }
 function open(id){g.SOMASS_STUDIO_UI?.closeTools?.();if(!dialog.open)dialog.showModal();lastKey='';refresh(true);const wanted=id||(typeof selected!=='undefined'?selected:null);if(wanted&&core().editable(state(),wanted)){select.value=wanted;updateField();}select.focus();}
 function mount(){
  if(!core()||byId('wallHeightDialog'))return;
  const host=doc.querySelector('.studio-tool-group[data-group="structure"] > div')||doc.querySelector('.easy-actions');if(!host)return;
  const button=doc.createElement('button');button.type='button';button.id='wallHeightOpen';button.textContent='Duvar yüksekliği';button.onclick=()=>open();host.prepend(button);
  dialog=doc.createElement('dialog');dialog.id='wallHeightDialog';dialog.setAttribute('aria-labelledby','wallHeightTitle');dialog.innerHTML='<header><div><h2 id="wallHeightTitle">Duvar yüksekliği</h2><p>Duvarın bittiği yüksekliği belirle. Kolonlar kendi yüksekliğinde kalır.</p></div><button type="button" id="wallHeightClose" aria-label="Duvar yüksekliği penceresini kapat">×</button></header><div class="wall-height-body"><label for="wallHeightWall">Duvar</label><select id="wallHeightWall"></select><p id="wallHeightSelected"></p><label for="wallHeightValue">Duvar üst hizası (cm)</label><input id="wallHeightValue" inputmode="decimal" autocomplete="off"><button type="button" id="wallHeight332">332 cm boya / ahşap hizası</button><div class="wall-height-actions"><button type="button" id="wallHeightClear">Tam yüksekliğe dön</button><button type="button" id="wallHeightApply">Yüksekliği uygula</button></div><p class="wall-height-note">Üst hiza üzerindeki duvar açık kalır. Oda sınırları, kapı ve kaplama kayıtları korunur. İşlemi Geri al ile geri alabilirsin.</p></div>';doc.body.append(dialog);
  select=byId('wallHeightWall');input=byId('wallHeightValue');select.onchange=updateField;
  byId('wallHeightClose').onclick=()=>dialog.close();byId('wallHeight332').onclick=()=>{input.value='332';input.focus();};
  byId('wallHeightApply').onclick=()=>{const value=Number(input.value.trim().replace(',','.'));if(!input.value.trim()||!Number.isFinite(value)||value<1||value>core().ceiling(state()))return toast('Duvar yüksekliğini 1 ile '+fmt(core().ceiling(state()))+' cm arasında gir.');apply(value);};
  byId('wallHeightClear').onclick=()=>apply(null);
  const previous=renderPanels;renderPanels=function(){const result=previous.apply(this,arguments);refresh();return result;};
 }
 g.SOMASS_WALL_HEIGHT_UI={open,refresh};if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})(typeof globalThis!=='undefined'?globalThis:this);
