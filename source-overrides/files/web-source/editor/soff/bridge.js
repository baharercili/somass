import {loadApprovedStudioRefresh,applyApprovedStudioRefresh} from '../../sofa/catalogue-refresh-v178.js?v=218-02';
import {exportProductGLB} from '../../sofa/product-glb-export.js?v=212-01';

const CHANNEL='somass-soff-v1', origin=location.origin;
const keyPattern=/^[a-z\d][a-z\d_-]{0,159}$/i, requestPattern=/^[a-z\d_-]{8,96}$/i;
const allowedState=new Set(['body','accent','backFabric','base','finish','scene','layout','extra','back','table','terminal','tableDesign','tableVariant','tablePosition','tableDirection','tables','modules','moduleRotation','cornerTables','moduleFabricSet','moduleFabrics','layoutVersion']);
let nonce=null,cataloguePromise=null;
const jobs=new Map();
let queue=Promise.resolve();

function safeJSON(value,depth=0){
  if(depth>12)throw Error('Ürün seçimi çok büyük.');
  if(value===null||typeof value==='boolean')return value;
  if(typeof value==='number'){if(!Number.isFinite(value)||Math.abs(value)>1e6)throw Error('Ürün seçimi geçersiz.');return value;}
  if(typeof value==='string'){if(value.length>512)throw Error('Ürün seçimi geçersiz.');return value;}
  if(Array.isArray(value)){if(value.length>256)throw Error('Ürün seçimi çok büyük.');return value.map(x=>safeJSON(x,depth+1));}
  if(value&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype){
    const keys=Object.keys(value);if(keys.length>256)throw Error('Ürün seçimi çok büyük.');
    const result={};for(const key of keys){if(['__proto__','constructor','prototype'].includes(key)||key.length>96)throw Error('Ürün seçimi geçersiz.');result[key]=safeJSON(value[key],depth+1);}return result;
  }
  throw Error('Ürün seçimi geçersiz.');
}

function stateSnapshot(value){
  if(!value||Array.isArray(value)||typeof value!=='object')throw Error('Ürün seçimi okunamadı.');
  if(JSON.stringify(value).length>65536||Object.keys(value).some(key=>!allowedState.has(key)))throw Error('Ürün seçimi geçersiz.');
  return safeJSON(value);
}

function safeURL(value){
  try{const url=new URL(value,document.baseURI);return url.origin===origin&&/^https?:$/.test(url.protocol)?url.href:null;}catch{return null;}
}

function metadata(product){
  const dimensions=product.dimensions;
  if(!dimensions||['widthCm','depthCm','heightCm'].some(key=>!Number.isFinite(dimensions[key])||dimensions[key]<=0||dimensions[key]>5000))throw Error('Ürün ölçüleri okunamadı.');
  const image=product.gallery?.find(item=>item.viewId==='hero')??product.gallery?.[0];
  return {key:product.key,title:String(product.title||product.layoutLabel||'Modüler koltuk').slice(0,200),description:String(product.description||'').slice(0,1500),layoutSKU:product.layoutSKU||null,variantID:product.variantID||null,layoutLabel:product.layoutLabel||null,dimensions:safeJSON(dimensions),materials:safeJSON(product.materials||{}),state:stateSnapshot(product.state),modulePlan:safeJSON(product.modulePlan||[]),image:safeURL(image?.thumbSrc||image?.src),editorURL:safeURL(product.editorHref),productURL:new URL('./urun.html?model='+encodeURIComponent(product.key),document.baseURI).href};
}

function savedProductSnapshot(value,key){
  if(!value||typeof value!=='object'||Array.isArray(value)||value.key!==key||JSON.stringify(value).length>100000)throw Error('Kaydedilmiş SOFF ürünü okunamadı.');
  const product={key,title:String(value.title||key).slice(0,200),state:stateSnapshot(value.state),dimensions:safeJSON(value.dimensions),layoutSKU:typeof value.layoutSKU==='string'?value.layoutSKU.slice(0,80):null,variantID:typeof value.variantID==='string'?value.variantID.slice(0,80):null,materials:{},modulePlan:[]};
  // Preserve the original identity, including catalogue-withdrawal checks in
  // exportProductGLB. This fallback only re-opens an ordinary saved selection;
  // it cannot re-enable an explicitly withdrawn catalogue product.
  metadata(product);return product;
}

async function catalogue(){
  if(!cataloguePromise)cataloguePromise=(async()=>{
    const [response,refresh]=await Promise.all([fetch('./assets/product-galleries/catalogue-v77.json?v=205-15',{credentials:'same-origin',cache:'no-store'}),loadApprovedStudioRefresh()]);
    if(!response.ok)throw Error('SOFF ürünleri yüklenemedi.');
    // An incomplete refresh must never silently substitute the earlier catalogue.
    if(!refresh)throw Error('Güncel SOFF kataloğuna ulaşılamadı. Yeniden dene.');
    const result=applyApprovedStudioRefresh(await response.json(),refresh);
    if(!Array.isArray(result.products)||result.products.length>2500)throw Error('SOFF kataloğu doğrulanamadı.');
    const products=new Map(),publicProducts=[];
    for(const product of result.products){
      if(!keyPattern.test(product?.key??'')||products.has(product.key))throw Error('SOFF ürün kimliği doğrulanamadı.');
      const details=metadata(product);products.set(product.key,product);publicProducts.push(details);
    }
    if(JSON.stringify(publicProducts).length>12e6)throw Error('SOFF kataloğu çok büyük.');
    return {products,publicProducts};
  })().catch(error=>{cataloguePromise=null;throw error;});
  return cataloguePromise;
}

function send(id,type,payload={},transfer=[]){parent.postMessage({channel:CHANNEL,nonce,id,type,...payload},origin,transfer);}
function aborted(){return new DOMException('İşlem iptal edildi.','AbortError');}

addEventListener('message',event=>{
  if(event.source!==parent||event.origin!==origin||parent===window)return;
  const message=event.data;
  if(!message||message.channel!==CHANNEL||!requestPattern.test(message.id??'')||!/^[a-f\d]{64}$/.test(message.nonce??''))return;
  if(message.action==='hello'){
    if(nonce!==null&&nonce!==message.nonce)return;
    nonce=message.nonce;send(message.id,'result',{value:{ready:true,version:1}});return;
  }
  if(nonce===null||message.nonce!==nonce)return;
  if(message.action==='cancel'){const job=jobs.get(message.target);job?.abort();return;}
  if(!['list','glb'].includes(message.action)||jobs.has(message.id))return;
  if(jobs.size>=6){send(message.id,'error',{error:'SOFF ürünleri hazırlanıyor. Biraz sonra yeniden dene.'});return;}
  const controller=new AbortController();jobs.set(message.id,controller);
  const run=async()=>{
    if(controller.signal.aborted)throw aborted();
    const {products,publicProducts}=await catalogue();
    if(controller.signal.aborted)throw aborted();
    if(message.action==='list'){send(message.id,'result',{value:publicProducts});return;}
    if(!keyPattern.test(message.key??''))throw Error('SOFF ürünü katalogda bulunamadı.');
    const stored=products.get(message.key)??(message.savedProduct?savedProductSnapshot(message.savedProduct,message.key):null);
    if(!stored)throw Error('SOFF ürünü katalogda bulunamadı.');
    const product=message.state?{...stored,state:stateSnapshot(message.state)}:stored;
    const buffer=await exportProductGLB(product,{signal:controller.signal,onProgress:update=>{
      if(!controller.signal.aborted)send(message.id,'progress',{value:{stage:String(update.stage||''),progress:Number.isFinite(update.progress)?update.progress:null,message:String(update.message||'SOFF modeli hazırlanıyor…').slice(0,200)}});
    }});
    if(controller.signal.aborted)throw aborted();
    if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<20||buffer.byteLength>180e6)throw Error('SOFF modeli doğrulanamadı.');
    // Model metadata comes from the actual export, including any saved state.
    const bytes=new Uint8Array(buffer),view=new DataView(buffer);
    if(view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2||view.getUint32(8,true)!==buffer.byteLength)throw Error('SOFF modeli okunamadı.');
    let details=metadata(product);
    // The exporter writes the measured summary into root extras. Prefer it when
    // re-opening a saved selection whose dimensions differ from the catalogue.
    try{const count=view.getUint32(12,true);if(view.getUint32(16,true)===0x4e4f534a&&count<5e6){const json=JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+count))),root=(json.scenes?.[json.scene??0]?.nodes??[]).map(id=>json.nodes?.[id]).find(node=>node?.extras?.dimensionsCm);if(root?.extras?.dimensionsCm)details={...details,dimensions:safeJSON(root.extras.dimensionsCm)};}}catch{}
    send(message.id,'result',{value:{buffer,product:details,units:'metres'}},[buffer]);
  };
  const task=message.action==='glb'?(queue=queue.catch(()=>{}).then(run)):run();
  task.catch(error=>{send(message.id,'error',{error:error?.name==='AbortError'?'İşlem iptal edildi.':String(error?.message||'SOFF ürünü hazırlanamadı.').slice(0,300),code:error?.name==='AbortError'?'ABORTED':'SOFF_LOAD_FAILED'});}).finally(()=>jobs.delete(message.id));
});
