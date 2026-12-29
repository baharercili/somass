(function(){
 'use strict';
 const copy=value=>JSON.parse(JSON.stringify(value)),EPS=.01;
 const DEFAULTS={ceilingHeightCm:472,ceilingHeightConfirmed:false,wallThicknessCm:12,doorHeightCm:210,glazingHeightCm:262,glazingTopBandCm:70,upperBlackHeightCm:140,upperBlackHeightConfirmed:false,upperBlackBandScope:'glazing',ceilingEnabled:false,ceilingVisible:true,ceilingColor:'#191919',ceilingScope:'all',ceilingColorConfirmed:false};
 const SKIRTING={enabled:true,heightCm:10,depthCm:1.5,color:'#f0eee8',wallIds:[],roomInteriors:false};
 const finite=value=>typeof value==='number'&&Number.isFinite(value);
 const point=p=>p&&finite(p.x)&&finite(p.y)&&Math.abs(p.x)<=1e7&&Math.abs(p.y)<=1e7;
 function getSettings(plan){return {...DEFAULTS,...(plan.spaceSettings||{})};}
 function getInstallations(plan){const s=plan.installations||{};return {sockets:copy(s.sockets||[]),tracks:copy(s.tracks||[]),skirting:{...SKIRTING,...copy(s.skirting||{}),wallIds:copy(s.skirting?.wallIds||[])}};}
 function getWallFrame(plan,wallId){
  const wall=plan.walls.find(w=>w.id===wallId)||(globalThis.SOMASS_ROOMS?.roomWalls(plan)||[]).find(w=>w.id===wallId);if(!wall)return null;
  const length=Math.hypot(wall.b.x-wall.a.x,wall.b.y-wall.a.y);
  return {wall,length,ux:(wall.b.x-wall.a.x)/length,uy:(wall.b.y-wall.a.y)/length};
 }
 function solidIntervals(plan,wallId,excludeWindows=true){
  const frame=getWallFrame(plan,wallId);if(!frame||frame.wall.kind==='passage')return [];
  const holes=[...plan.openings.filter(o=>o.wallId===wallId&&(excludeWindows||o.type==='door')).map(o=>({start:Math.max(0,o.offset),end:Math.min(frame.length,o.offset+o.width)})),...(globalThis.SOMASS_ROOM_WALL_EDIT?.getCuts?.(plan,wallId,frame.wall)||[]).map(([start,end])=>({start:Math.max(0,start),end:Math.min(frame.length,end)}))].sort((a,b)=>a.start-b.start);
  const spans=[];let cursor=0;
  for(const h of holes){if(h.start>cursor+EPS)spans.push({start:cursor,end:h.start});cursor=Math.max(cursor,h.end);}
  if(frame.length>cursor+EPS)spans.push({start:cursor,end:frame.length});
  return spans;
 }
 function validateSpaceData(plan){
  if(plan.spaceSettings!==undefined&&(!plan.spaceSettings||typeof plan.spaceSettings!=='object'||Array.isArray(plan.spaceSettings)))throw Error('3B görünüm ayarları geçersiz.');
  const s=getSettings(plan);
  if(!finite(s.ceilingHeightCm)||s.ceilingHeightCm<50||s.ceilingHeightCm>2000||typeof s.ceilingHeightConfirmed!=='boolean'||!finite(s.wallThicknessCm)||s.wallThicknessCm<1||s.wallThicknessCm>100||!finite(s.doorHeightCm)||s.doorHeightCm<1||s.doorHeightCm>s.ceilingHeightCm)throw Error('Tavan, duvar kalınlığı veya kapı yüksekliği ayarlarını kontrol et.');
  if(!finite(s.glazingHeightCm)||s.glazingHeightCm<=0||!finite(s.glazingTopBandCm)||s.glazingTopBandCm<0||(s.upperBlackHeightCm!==null&&(!finite(s.upperBlackHeightCm)||s.upperBlackHeightCm<0)))throw Error('Cam, beyaz bant veya siyah üst alan ölçüsünü kontrol et.');
  if(typeof s.ceilingVisible!=='boolean'||typeof s.ceilingEnabled!=='boolean'||!/^#[0-9a-fA-F]{6}$/.test(s.ceilingColor)||!['shop','all'].includes(s.ceilingScope)||typeof s.ceilingColorConfirmed!=='boolean')throw Error('Tavan gösterim ayarlarını kontrol et.');
  if(!['glazing','shop-interior'].includes(s.upperBlackBandScope))throw Error('Siyah boya bandının kapsamını kontrol et.');
  if(s.upperBlackBandRooms!==undefined&&typeof s.upperBlackBandRooms!=='boolean')throw Error('Odaların siyah boya bandı ayarını kontrol et.');
  if(typeof s.upperBlackHeightConfirmed!=='boolean')throw Error('Siyah üst alanın teyit bilgisi geçersiz.');
  if(s.glazingHeightCm+s.glazingTopBandCm+(s.upperBlackHeightConfirmed?(s.upperBlackHeightCm||0):0)>s.ceilingHeightCm+.01)throw Error('Tavan yüksekliği, cam ve teyitli üst bantların toplamından küçük olamaz.');
  if(plan.installations!==undefined&&(!plan.installations||typeof plan.installations!=='object'||Array.isArray(plan.installations)))throw Error('Priz ve aydınlatma kaydı geçersiz.');
  const d=plan.installations||{};
  if(d.skirting!==undefined&&(!d.skirting||typeof d.skirting!=='object'||Array.isArray(d.skirting)))throw Error('Süpürgelik kaydı geçersiz.');
  for(const [key,max] of [['sockets',500],['tracks',200]])if(d[key]!==undefined&&(!Array.isArray(d[key])||d[key].length>max))throw Error('Priz veya spot rayı sayısı sınırı aşıyor.');
  const ids=new Set([...plan.walls,...plan.openings,...plan.objects].map(o=>o.id));
  const takeId=item=>{if(!item||typeof item.id!=='string'||ids.has(item.id)||typeof item.label!=='string'||item.label.length>80)throw Error('Priz veya spot rayı bilgileri geçersiz.');ids.add(item.id);};
  for(const outlet of d.sockets||[]){
   takeId(outlet);const w=getWallFrame(plan,outlet.wallId);
   if(!w||!finite(outlet.offset)||outlet.offset<0||outlet.offset>w.length+EPS||!finite(outlet.heightCm)||outlet.heightCm<0||outlet.heightCm>s.ceilingHeightCm)throw Error('Prizin duvardaki yeri veya yerden yüksekliği geçersiz.');
   if(plan.openings.some(o=>o.wallId===outlet.wallId&&outlet.offset>o.offset+EPS&&outlet.offset<o.offset+o.width-EPS))throw Error('Prizi cam veya kapı açıklığının dışındaki duvara yerleştir.');
  }
  for(const track of d.tracks||[]){
   takeId(track);
   if(!point(track.a)||!point(track.b)||Math.hypot(track.b.x-track.a.x,track.b.y-track.a.y)<1||!Number.isInteger(track.spotCount)||track.spotCount<0||track.spotCount>100||(track.heightCm!==null&&(!finite(track.heightCm)||track.heightCm<0||track.heightCm>s.ceilingHeightCm)))throw Error('Spot rayının konumu, yüksekliği veya spot sayısı geçersiz.');
  }
  const sk=getInstallations(plan).skirting;
  if(typeof sk.enabled!=='boolean'||!finite(sk.heightCm)||sk.heightCm<=0||sk.heightCm>s.ceilingHeightCm||!finite(sk.depthCm)||sk.depthCm<=0||sk.depthCm>20||!/^#[0-9a-fA-F]{6}$/.test(sk.color)||typeof sk.roomInteriors!=='boolean'||!Array.isArray(sk.wallIds)||sk.wallIds.some(id=>typeof id!=='string'||!getWallFrame(plan,id)))throw Error('Süpürgelik ayarlarını kontrol et.');
  return plan;
 }
 function setSettings(plan,patch){const next=copy(plan);next.spaceSettings={...getSettings(plan),...patch};if(patch.ceilingHeightCm!==undefined&&!next.spaceSettings.upperBlackHeightConfirmed&&patch.upperBlackHeightCm===undefined)next.spaceSettings.upperBlackHeightCm=Math.max(0,Math.round((next.spaceSettings.ceilingHeightCm-next.spaceSettings.glazingHeightCm-next.spaceSettings.glazingTopBandCm)*1000)/1000);validateSpaceData(next);return next;}
 const api={getSettings,getInstallations,getWallFrame,solidIntervals,validateSpaceData,setSettings};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 if(globalThis.document)globalThis.SOMASS_SPACE_DATA=api;
})();
