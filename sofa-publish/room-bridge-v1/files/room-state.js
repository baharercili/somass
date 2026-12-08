/** Small, durable room hand-off. Geometry is rebuilt from public SOFA assets. */
export const SOFA_ROOM_PROTOCOL=1;
export const SOFA_ROOM_MAX_CONFIGURATION_BYTES=80000;
export const SOFA_ROOM_MAX_MODULES=24;
const forbidden=new Set(['__proto__','prototype','constructor']);
const layouts=new Set(['straight2','straight3','corner-left','corner-right','chaise-left','chaise-right','dual-chaise','single-left','single-right','single-both']);
const flatKeys=['body','backFabric','accent','base','finish','scene','layout','back','table','terminal','tableDesign','tableVariant','tableDirection','moduleFabricSet'];
const keys=new Set([...flatKeys,'extra','moduleRotation','tablePosition','tables','modules','cornerTables','moduleFabrics','moduleFabricError','moduleBuilderError']);
const tokenPattern=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,191}$/;
function fail(message='Koltuk seçimi okunamadı.'){const error=new Error(message);error.name='SofaRoomStateError';error.userMessage=message;throw error;}
function plain(value){return value!==null&&typeof value==='object'&&!Array.isArray(value)&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);}
function safeTree(value,depth=0,seen=new Set()){
 if(depth>8)fail();
 if(value===null||typeof value==='boolean')return;
 if(typeof value==='string'){if(value.length>2048)fail();return;}
 if(typeof value==='number'){if(!Number.isFinite(value))fail();return;}
 if(typeof value==='undefined')return;
 if(typeof value!=='object'||seen.has(value)||(!Array.isArray(value)&&!plain(value)))fail();
 seen.add(value);
 const entries=Object.entries(value);if(entries.length>128)fail();
 for(const [key,item]of entries){if(forbidden.has(key)||key.length>100)fail();safeTree(item,depth+1,seen);}
 seen.delete(value);
}
function token(value){if(typeof value!=='string'||!tokenPattern.test(value))fail();return value;}
function integer(value,max=SOFA_ROOM_MAX_MODULES){if(!Number.isSafeInteger(value)||value<0||value>max)fail();return value;}
function position(value){return ['return','left-end','right-end'].includes(value)?value:integer(value);}
function onlyKeys(value,allowed){if(!plain(value)||Object.keys(value).some(key=>!allowed.includes(key)))fail();}
function array(value,limit=SOFA_ROOM_MAX_MODULES){if(!Array.isArray(value)||value.length>limit)fail('Odaya en fazla 24 modüllü bir koltuk yerleştirilebilir.');return value;}

export function normalizeSofaConfiguration(input){
 safeTree(input);if(!plain(input)||Object.keys(input).some(key=>!keys.has(key)))fail();
 if(input.moduleFabricError||input.moduleBuilderError)fail('Koltuk seçimini düzeltip yeniden deneyin.');
 const result={};
 for(const key of flatKeys)if(input[key]!==undefined)result[key]=token(input[key]);
 if(!layouts.has(result.layout))fail('Koltuk yerleşimi geçersiz.');
 if(input.extra!==undefined)result.extra=integer(input.extra,22);
 if(input.moduleRotation!==undefined)result.moduleRotation=integer(input.moduleRotation,3);
 if(input.tablePosition!==undefined)result.tablePosition=position(input.tablePosition);
 if(input.modules!==undefined){
  const used=new Set();result.modules=array(input.modules).map(item=>{
   onlyKeys(item,['id','type','reversed']);const id=token(item.id);if(!/^module-[1-9]\d*$/.test(id)||used.has(id)||!['seat','chaise','corner-left','corner-right'].includes(item.type))fail();used.add(id);
   if(item.reversed!==undefined&&typeof item.reversed!=='boolean')fail();
   return{id,type:item.type,...(item.reversed===true?{reversed:true}:{})};
  });
 }
 if(input.tables!==undefined)result.tables=array(input.tables).map(item=>{
  onlyKeys(item,['id','type','position','direction','beforeId','afterId']);
  if(!['straight','angled','square','rectangle'].includes(item.type))fail();
  const output={id:token(item.id),type:item.type,position:position(item.position)};
  if(item.direction!==undefined){if(!['front','back'].includes(item.direction))fail();output.direction=item.direction;}
  for(const key of ['beforeId','afterId'])if(item[key]!==undefined&&item[key]!==null)output[key]=token(item[key]);
  return output;
 });
 if(input.cornerTables!==undefined)result.cornerTables=array(input.cornerTables).map(item=>{onlyKeys(item,['moduleId','type']);if(item.type!=='square')fail();return{moduleId:token(item.moduleId),type:'square'};});
 if(input.moduleFabrics!==undefined){
  const map=input.moduleFabrics;onlyKeys(map,['geometryKey','assignments']);
  result.moduleFabrics={geometryKey:token(map.geometryKey),assignments:array(map.assignments).map(item=>{
   onlyKeys(item,['partIndex','moduleKey','body','backFabric','accent']);
   const output={partIndex:integer(item.partIndex,127),moduleKey:token(item.moduleKey),body:token(item.body),backFabric:token(item.backFabric??item.body),accent:token(item.accent)};return output;
  })};
 }
 const serialized=JSON.stringify(result);if(new TextEncoder().encode(serialized).byteLength>SOFA_ROOM_MAX_CONFIGURATION_BYTES)fail('Koltuk seçimi aktarılamayacak kadar büyük.');
 return result;
}

export function configurationSearch(configuration){
 const clean=normalizeSofaConfiguration(configuration),params=new URLSearchParams();
 for(const[key,value]of Object.entries(clean))params.set(key,typeof value==='object'?JSON.stringify(value):String(value));
 return params.toString();
}

export function sofaRoomPayload(configuration){return{version:SOFA_ROOM_PROTOCOL,configuration:normalizeSofaConfiguration(configuration)};}
export function parseSofaRoomPayload(input){if(!plain(input)||input.version!==SOFA_ROOM_PROTOCOL)fail('Koltuk kaydının sürümü desteklenmiyor.');return normalizeSofaConfiguration(input.configuration);}
export function roomPlannerURL(configuration,origin=globalThis.location?.origin){
 const target=new URL('/somass-room-planner/',origin);target.hash='sofa='+encodeURIComponent(JSON.stringify(sofaRoomPayload(configuration)));return target;
}
