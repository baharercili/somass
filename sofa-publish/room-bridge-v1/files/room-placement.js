import {SOFA_ROOM_PROTOCOL,normalizeSofaConfiguration,roomPlannerURL} from './room-state.js?v=room-bridge-1';
import {createGalleryChoices,readGalleryState} from './combinations-state.js?v=212-01';
import {buildConsumerSummary} from './consumer-summary.js?v=192-photos-3';

const buttons=[...document.querySelectorAll('[data-room-placement]')],status=document.getElementById('room-placement-status');
let sentState=null,pending=false,pendingTimer=null,pendingId=null;
function embeddedRoom(){
 if(window.parent===window)return false;
 try{return window.parent.location.origin===location.origin&&/^\/somass-room-planner(?:\/|$)/.test(window.parent.location.pathname);}catch{return false;}
}
function announce(message){
 if(status){status.hidden=!message;status.textContent=message;}
 const review=document.getElementById('review-status');
 if(review&&document.getElementById('selection-dialog')?.open){review.textContent=message;review.classList.toggle('visible',Boolean(message));}
}
function available(){return Boolean(window.studioConfigurator?.ready)&&document.documentElement.dataset.layoutBusy!=='true';}
function sync(){for(const button of buttons)button.disabled=pending||!available();}
function place(){
 if(!available()||pending)return;
 try{
  const choices=createGalleryChoices(),state=readGalleryState('',normalizeSofaConfiguration(window.studioConfigurator.state),choices);
  const configuration=normalizeSofaConfiguration(state),summary=buildConsumerSummary(configuration,choices);
  if(summary.conflicts?.length)throw Object.assign(new Error('Bu modül yerleşiminde çakışma var. Önce koltuğu düzenleyin.'),{userMessage:'Bu modül yerleşiminde çakışma var. Önce koltuğu düzenleyin.'});
  if(embeddedRoom()){
   pendingId='place-'+(crypto.randomUUID?.()??Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'));
   pending=true;sync();announce('Koltuk odana hazırlanıyor…');
   window.parent.postMessage({type:'somass-sofa-room:place',protocol:SOFA_ROOM_PROTOCOL,requestId:pendingId,configuration,summary:summary.layoutLabel},location.origin);
   sentState=JSON.stringify(configuration);
   pendingTimer=setTimeout(()=>{pending=false;pendingId=null;sync();announce('Aktarım onayı alınamadı. Yeniden denemeden önce odanı kontrol et.');},130000);
  }else{
   const destination=roomPlannerURL(configuration,location.origin);const link=document.createElement('a');link.href=destination.href;link.target='_blank';link.rel='noopener';document.body.append(link);link.click();link.remove();announce('Oda planlayıcı yeni sekmede açılıyor.');
  }
 }catch(error){pending=false;pendingId=null;sync();if(!error.userMessage)console.warn('SOFA room placement failed',error);announce(error.userMessage||'Koltuk seçimi aktarılamadı. Biraz sonra yeniden deneyin.');}
}
for(const button of buttons)button.addEventListener('click',place);
document.addEventListener('studio:selection-change',event=>{
 if(sentState){try{if(JSON.stringify(normalizeSofaConfiguration(event.detail.state))!==sentState){sentState=null;announce('');}}catch{sentState=null;}}
 queueMicrotask(sync);
});
window.addEventListener('message',event=>{
 if(!pending||!embeddedRoom()||event.source!==window.parent||event.origin!==location.origin||event.data?.protocol!==SOFA_ROOM_PROTOCOL||event.data.requestId!==pendingId)return;
 if(!['somass-sofa-room:placed','somass-sofa-room:placement-error'].includes(event.data.type))return;
 clearTimeout(pendingTimer);pending=false;pendingId=null;sync();
 announce(event.data.type==='somass-sofa-room:placed'?'Koltuk odana eklendi.':String(event.data.message||'Koltuk odana eklenemedi.').slice(0,300));
});
sync();
