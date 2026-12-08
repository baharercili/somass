import {SOFA_ROOM_PROTOCOL,normalizeSofaConfiguration} from './room-state.js?v=room-bridge-1';
import {createGalleryChoices,readGalleryState} from './combinations-state.js?v=212-01';
import {buildConsumerSummary} from './consumer-summary.js?v=192-photos-3';
import {exportProductGLB} from './product-glb-export.js?v=room-bridge-1';

const origin=location.origin,requests=new Set(),MAX_GLB_BYTES=128*1024*1024;
let queue=Promise.resolve();
function trusted(event){return window.parent!==window&&event.source===window.parent&&event.origin===origin;}
function reply(type,requestId,body={},transfer=[]){window.parent.postMessage({type:'somass-sofa-room:'+type,protocol:SOFA_ROOM_PROTOCOL,requestId,...body},origin,transfer);}
function publicError(message){return Object.assign(new Error(message),{userMessage:message});}
function errorMessage(error){if(typeof error?.userMessage==='string')return error.userMessage.slice(0,300);console.warn('SOFA room export failed',error);return 'Koltuk modeli hazırlanamadı. Biraz sonra yeniden deneyin.';}
function validateMaterials(configuration,choices){
 for(const key of ['body','backFabric','accent','base','finish','scene']){const group=choices[key]??(key==='backFabric'?choices.body:null);if(configuration[key]!==undefined&&(!group||!Object.hasOwn(group,configuration[key])))throw publicError('Seçilen malzeme güncel kartelada bulunamadı.');}
}
function materialLabels(configuration,choices){
 const label=(group,id)=>String(group?.[id]?.label??group?.[id]?.name??id??'').slice(0,200);
 const fabric=(role,fallback)=>{
  const ids=configuration.moduleFabrics?.assignments?.map(item=>item[role]??(role==='backFabric'?item.body:fallback))??[fallback];
  return [...new Set(ids)].map(id=>label(choices.body,id)).join(' / ').slice(0,200);
 };
 return{body:fabric('body',configuration.body),backFabric:fabric('backFabric',configuration.backFabric??configuration.body),accent:fabric('accent',configuration.accent),wood:label(choices.base,configuration.base)};
}
window.addEventListener('message',event=>{
 if(!trusted(event)||event.data?.protocol!==SOFA_ROOM_PROTOCOL||event.data?.type!=='somass-sofa-room:request')return;
 const data=event.data,id=data.requestId;if(typeof id!=='string'||!/^[A-Za-z0-9._:-]{1,96}$/.test(id)||requests.has(id))return;
 if(requests.size>=2){reply('error',id,{message:'Diğer koltuk hazırlanıyor. Biraz sonra yeniden deneyin.'});return;}
 let configuration;try{configuration=normalizeSofaConfiguration(data.configuration);}catch(error){reply('error',id,{message:errorMessage(error)});return;}
 requests.add(id);
 const run=async()=>{
  try{
   const choices=createGalleryChoices();validateMaterials(configuration,choices);
   const state=readGalleryState('',configuration,choices);if(state.moduleFabricError)throw publicError(state.moduleFabricError);
   configuration=normalizeSofaConfiguration(state);const summary=buildConsumerSummary(configuration,choices);
   if(summary.conflicts?.length)throw publicError('Bu modül yerleşiminde çakışma var. Koltuğu düzenleyip yeniden deneyin.');
   const d=summary.dimensions,dimensionsCm={width:d.widthCm,depth:d.depthCm,height:d.heightCm};
   if(!Object.values(dimensionsCm).every(value=>Number.isFinite(value)&&value>0&&value<=3000))throw publicError('Koltuk ölçüleri okunamadı.');
   const buffer=await exportProductGLB({key:'room-custom-sofa',title:summary.layoutLabel,state:configuration});
   if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<20||buffer.byteLength>MAX_GLB_BYTES)throw publicError('Koltuk modeli aktarım sınırını aşıyor.');
   reply('result',id,{configuration,buffer,dimensionsCm,summary:summary.layoutLabel,labels:materialLabels(configuration,choices)},[buffer]);
  }catch(error){reply('error',id,{message:errorMessage(error)});}
  finally{requests.delete(id);}
 };
 queue=queue.catch(()=>{}).then(run);
});
if(window.parent!==window)reply('ready',null,{mode:'export'});
