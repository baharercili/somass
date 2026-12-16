/* Column paint can follow a measured wall finish or the shop's paint band. */
(function(root,factory){
  'use strict';
  const api=factory(root||{});
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.SOMASS_COLUMN_PAINT=api;
})(typeof globalThis==='undefined'?this:globalThis,function(g){
  'use strict';
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k),finite=Number.isFinite;
  const copy=value=>JSON.parse(JSON.stringify(value));
  const bounded=(value,max=200)=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
  const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value)&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);
  const fail=message=>{throw Error(message);};
  function link(value){
    if(!plain(value)||!['paint','band'].includes(value.source)||typeof value.matchFinish!=='boolean')return fail('Kolonun duvar hizası seçimini kontrol et.');
    const allowed=value.source==='paint'?new Set(['source','paintId','matchFinish']):new Set(['source','matchFinish']);
    if(Object.keys(value).some(key=>!allowed.has(key)))return fail('Kolonun duvar hizası seçimini kontrol et.');
    if(value.source==='paint'&&!bounded(value.paintId))return fail('Referans duvar boyasını seç.');
    if(value.source==='band'&&value.matchFinish!==false)return fail('Siyah bant hizası için boya rengini ayrıca seç.');
    return value.source==='paint'?{source:'paint',paintId:value.paintId,matchFinish:value.matchFinish}:{source:'band',matchFinish:false};
  }
  function validateLink(object){
    if(!object||!own(object,'columnPaintAlignment')||object.columnPaintAlignment==null)return true;
    if(object.kind!=='wall-finish'||!plain(object.columnAnchor)||!bounded(object.columnAnchor.columnId)||object.wallAnchor)return fail('Duvar hizası yalnızca kolon boyasında kullanılabilir.');
    link(object.columnPaintAlignment);return true;
  }
  function normalize(object){
    validateLink(object);
    return object?.columnPaintAlignment==null?object:{...object,columnPaintAlignment:link(object.columnPaintAlignment)};
  }
  function ceiling(plan){
    const value=plan?.spaceSettings?.ceilingHeightCm??2000;
    if(!finite(value)||value<10||value>100000)return fail('Tavan yüksekliğini kontrol et.');return value;
  }
  function levels(bottomCm,heightCm,plan){
    if(!finite(bottomCm)||!finite(heightCm)||bottomCm<0||heightCm<10||bottomCm>=heightCm||heightCm>ceiling(plan))return fail('Referans duvarın alt ve üst boya kotlarını kontrol et.');
    return{bottomCm,heightCm};
  }
  function band(plan){
    const s=plan?.spaceSettings||{},glass=s.glazingHeightCm??262,upper=s.glazingTopBandCm??70;
    if(!finite(glass)||!finite(upper)||glass<0||upper<0)return fail('Duvar boya hizasını kontrol et.');
    return levels(0,glass+upper,plan);
  }
  function frame(plan,id,decor){
    if(typeof decor?.frame==='function')return decor.frame(plan,id);
    const wall=(plan?.walls||[]).find(w=>w.id===id);
    if(!wall||![wall.a?.x,wall.a?.y,wall.b?.x,wall.b?.y].every(finite))return null;
    const length=Math.hypot(wall.b.x-wall.a.x,wall.b.y-wall.a.y);if(length<.01)return null;
    return{wall,length,ux:(wall.b.x-wall.a.x)/length,uy:(wall.b.y-wall.a.y)/length};
  }
  function source(plan,id,decor){
    const raw=(plan?.objects||[]).find(o=>o.id===id&&o.kind==='wall-finish'&&!o.columnAnchor&&bounded(o.wallAnchor?.wallId)&&o.paintEdgesOnly!==true);
    if(!raw)return null;
    let f,resolved;
    try{
      f=frame(plan,raw.wallAnchor.wallId,decor);if(!f)return null;
      resolved=typeof decor?.resolve==='function'?decor.resolve(copy(raw),plan):raw;
    }catch(_){return null;}
    if(!resolved||resolved.columnAnchor||!resolved.wallAnchor)return null;
    return{raw,object:resolved,frame:f};
  }
  function finish(object){
    if(typeof object.color!=='string'||!/^#[\da-f]{6}$/i.test(object.color)||!['matte','limewash'].includes(object.paintEffect)||!finite(object.effectStrength)||object.effectStrength<0||object.effectStrength>1)return fail('Referans duvarın boya görünümünü kontrol et.');
    for(const key of ['paintCode','paintName'])if(object[key]!==undefined&&(typeof object[key]!=='string'||object[key].length>200))return fail('Referans duvarın boya kodunu kontrol et.');
    return{color:object.color,paintCode:object.paintCode||'',paintName:object.paintName||'',paintEffect:object.paintEffect,effectStrength:object.effectStrength};
  }
  function reference(found,plan,index){
    const o=found.object,f=found.frame,measurement=levels(o.bottomCm,o.heightCm,plan);
    const length=finite(o.w)&&o.w>0?o.w:f.length;
    const angle=finite(o.rotation)?o.rotation*Math.PI/180:Math.atan2(f.uy,f.ux),ux=Math.cos(angle),uy=Math.sin(angle);
    const along=finite(o.wallAnchor.offsetCm)?o.wallAnchor.offsetCm:f.length/2;
    const center=finite(o.x)&&finite(o.y)?{x:o.x,y:o.y}:{x:f.wall.a.x+f.ux*along,y:f.wall.a.y+f.uy*along};
    const start={x:center.x-ux*length/2,y:center.y-uy*length/2},end={x:center.x+ux*length/2,y:center.y+uy*length/2};
    const paintName=typeof o.paintName==='string'?o.paintName:'',paintCode=typeof o.paintCode==='string'?o.paintCode:'';
    const name=paintName||o.label||'Duvar boyası';
    return{id:o.id,label:[paintCode,name,f.wall.code||f.wall.label||'Duvar yüzü '+(index+1)].filter(Boolean).join(' · '),name,paintCode,paintName,color:o.color,bottomCm:measurement.bottomCm,heightCm:measurement.heightCm,paintEffect:o.paintEffect,effectStrength:o.effectStrength,wallId:o.wallAnchor.wallId,side:o.wallAnchor.side||0,start,end,center,widthCm:length};
  }
  function references(plan,decor=g.SOMASS_DECOR){
    const result=[];
    for(const object of plan?.objects||[]){
      const found=source(plan,object.id,decor);if(!found)continue;
      try{result.push(reference(found,plan,result.length));}catch(_){}
    }
    return result;
  }
  function resolve(object,plan,decor=g.SOMASS_DECOR){
    validateLink(object);if(object?.columnPaintAlignment==null)return object;
    const alignment=link(object.columnPaintAlignment);
    if(alignment.source==='band')return{...object,...band(plan),columnPaintAlignment:alignment};
    const found=source(plan,alignment.paintId,decor);if(!found)return object;
    return{...object,...levels(found.object.bottomCm,found.object.heightCm,plan),...(alignment.matchFinish?finish(found.object):{}),columnPaintAlignment:alignment};
  }
  function withReference(values,plan,paintId,matchFinish=false,decor=g.SOMASS_DECOR){
    if(!plain(values))return fail('Kolon boya ayarlarını kontrol et.');
    if(typeof matchFinish!=='boolean')return fail('Referans duvarın rengini eşleme seçimini kontrol et.');
    const alignment=paintId==='band'?link({source:'band',matchFinish}):link({source:'paint',paintId,matchFinish});
    let derived;
    if(alignment.source==='band')derived=band(plan);
    else{
      const found=source(plan,alignment.paintId,decor);if(!found)return fail('Referans boyalı duvar bulunamadı.');
      derived={...levels(found.object.bottomCm,found.object.heightCm,plan),...(alignment.matchFinish?finish(found.object):{})};
    }
    return{...values,...derived,columnPaintAlignment:alignment};
  }
  function closestReference(plan,columnFrame,decor=g.SOMASS_DECOR){
    if(!columnFrame)return null;
    let center=finite(columnFrame.x)&&finite(columnFrame.y)?{x:columnFrame.x,y:columnFrame.y}:null;
    if(!center&&Array.isArray(columnFrame.points)&&columnFrame.points.length&&columnFrame.points.every(p=>finite(p.x)&&finite(p.y))){const xs=columnFrame.points.map(p=>p.x),ys=columnFrame.points.map(p=>p.y);center={x:(Math.min(...xs)+Math.max(...xs))/2,y:(Math.min(...ys)+Math.max(...ys))/2};}
    if(!center)return null;
    let chosen=null,distance=Infinity;
    for(const ref of references(plan,decor)){
      const dx=ref.end.x-ref.start.x,dy=ref.end.y-ref.start.y,length2=dx*dx+dy*dy;
      const t=length2?Math.max(0,Math.min(1,((center.x-ref.start.x)*dx+(center.y-ref.start.y)*dy)/length2)):0;
      const d=Math.hypot(center.x-ref.start.x-dx*t,center.y-ref.start.y-dy*t);
      if(d<distance){chosen=ref;distance=d;}
    }
    return chosen;
  }
  function contains(points,point){
    if(!Array.isArray(points)||points.length<3||!points.every(p=>finite(p.x)&&finite(p.y)))return false;
    let inside=false;
    for(let i=0,j=points.length-1;i<points.length;j=i++){
      const a=points[j],b=points[i],dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
      if(length>0){const along=((point.x-a.x)*dx+(point.y-a.y)*dy)/length;
        if(along>=-1e-6&&along<=length+1e-6&&Math.abs((point.x-a.x)*dy-(point.y-a.y)*dx)/length<=1e-6)return true;
      }
      if((a.y>point.y)!==(b.y>point.y)&&point.x<(b.x-a.x)*(point.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
    }
    return inside;
  }
  function columnAt(plan,point,decor=g.SOMASS_DECOR){
    if(!point||!finite(point.x)||!finite(point.y)||Math.abs(point.x)>1e7||Math.abs(point.y)>1e7||typeof decor?.columns!=='function'||typeof decor?.columnFrame!=='function')return null;
    for(const column of decor.columns(plan)||[])if(contains(column.points,point))return decor.columnFrame(plan,column.id)||null;
    return null;
  }
  return{references,resolve,normalize,validateLink,withReference,closestReference,columnAt};
});
