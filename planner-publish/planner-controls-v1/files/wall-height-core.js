/* Persistent wall-top limits; surveyed geometry, openings and column heights remain logical data. */
(function(g){
 'use strict';
 const copy=v=>JSON.parse(JSON.stringify(v));
 const walls=plan=>[...(plan.walls||[]),...(g.SOMASS_ROOMS?.roomWalls?.(plan)||[])];
 const protectedIds=plan=>new Set((plan.structuralColumns||[]).flatMap(c=>[...(c.wallIds||[]),...(c.anchors||[]).map(a=>a.wallId)]));
 function ceiling(plan){return g.SOMASS_SPACE_DATA?.getSettings?.(plan)?.ceilingHeightCm||plan.spaceSettings?.ceilingHeightCm||472;}
 function editable(plan,id){const w=walls(plan).find(w=>w.id===id);return!!w&&w.kind!=='passage'&&!protectedIds(plan).has(id);}
 function validate(plan){
  if(plan.wallHeights===undefined)return plan;
  if(!Array.isArray(plan.wallHeights)||plan.wallHeights.length>2000)throw Error('Duvar yükseklik kayıtlarını kontrol et.');
  const ids=new Set();
  for(const v of plan.wallHeights){
   if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!['wallId','heightCm'].includes(k))||typeof v.wallId!=='string'||ids.has(v.wallId)||!walls(plan).some(w=>w.id===v.wallId)||!Number.isFinite(v.heightCm)||v.heightCm<1||v.heightCm>2000)throw Error('Duvar yüksekliği 1–2.000 cm arasında olmalı ve geçerli bir duvara bağlı olmalı.');
   ids.add(v.wallId);
  }
  return plan;
 }
 function get(plan,id,fallback=ceiling(plan)){
  const base=Number.isFinite(fallback)?fallback:ceiling(plan);
  if(!editable(plan,id))return base;
  const value=(plan.wallHeights||[]).find(v=>v.wallId===id)?.heightCm;
  return Number.isFinite(value)?Math.min(base,value):base;
 }
 function set(plan,id,height){
  if(!editable(plan,id))throw Error('Yüksekliğini değiştirmek için bir oda duvarı seç. Kolonlar kendi yüksekliğinde kalır.');
  const next=copy(plan),entries=(next.wallHeights||[]).filter(v=>v.wallId!==id);
  if(height!==null)entries.push({wallId:id,heightCm:height});
  if(entries.length)next.wallHeights=entries.sort((a,b)=>a.wallId.localeCompare(b.wallId));else delete next.wallHeights;
  return validate(next);
 }
 const api={walls,ceiling,editable,validate,get,set};g.SOMASS_WALL_HEIGHT=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
