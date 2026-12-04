import {groupFabricProcurement,fabricPublicLine,fabricSupplierLine,fabricMetresLine} from './fabric-procurement-v219.js?v=219-01';
import {selectedOrderImage,embedManufacturerImages} from './order-images-v219.js?v=219-01';
import {isRemovedCatalogueProduct,isRemovedCatalogueKey,isRemovedCatalogueVariantID,isRemovedCatalogueLayoutSKU} from './catalogue-removals-v193.js?v=193-01';
import {createDefaultSettings,calculateQuote,calculateOrder,parseDecimal,normalizePricingSettings} from './pricing-engine-v219.js?v=219-01';
import {loadDailyUSD,normalizeDailyUSDQuote} from './daily-fx-v210.js?v=210-01';
import {moduleTRYBreakdown} from './pricing-breakdown-v211.js?v=211-01';
import {renderOrderHTML,renderOrderCSV,renderOrderText} from './order-exports-v219.js?v=219-01';
import {APPROVED_FABRICS,FABRIC_BY_KEY} from './approved-fabrics.js?v=210-01';
import {loadApprovedStudioRefresh,approvedStudioProduct} from './catalogue-refresh-v178.js?v=216-13';
export const SKU_CATALOGUE_URL='./assets/pricing/catalogue-skus.json?v=196-01';
export const PRICE_STORAGE_KEY='studio-sofa-module-prices-v108';
const money=new Intl.NumberFormat('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2});
const normalise=value=>String(value??'').toLocaleLowerCase('tr-TR').replace(/ı/g,'i').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const label=value=>typeof value==='string'?value:typeof value?.label==='string'?value.label:'';
// Round decimal digits before multiplication, so a half-cent never depends on binary floats.
const decimalCents=text=>{const [whole,fraction='']=text.split('.');return Number(BigInt(whole)*100n+BigInt((fraction+'00').slice(0,2))+(fraction[2]>='5'?1n:0n));};
const cents=value=>decimalCents(String(value));
export function parseUnitPrice(value){
 if(value===null||value===undefined||String(value).trim()==='')return null;
 if(typeof value==='number'){if(!Number.isFinite(value)||value<0||value>1000000000)return NaN;return value<.005?0:cents(value)/100;}
 let text=String(value).trim().replace(/[\s\u00a0]/g,'');
 if(text.length>64||!/^\d[\d.,]*$/.test(text))return NaN;
 const comma=text.lastIndexOf(','),dot=text.lastIndexOf('.');
 if(comma>=0&&dot>=0){if(comma>dot){if(!/^\d{1,3}(?:\.\d{3})*,\d+$/.test(text))return NaN;text=text.replace(/\./g,'').replace(',','.');}else{if(!/^\d{1,3}(?:,\d{3})*\.\d+$/.test(text))return NaN;text=text.replace(/,/g,'');}}
 else if(comma>=0){if(!/^\d+,\d+$/.test(text))return NaN;text=text.replace(',','.');}
 else if(dot>=0){if(/^[1-9]\d{0,2}(?:\.\d{3})+$/.test(text))text=text.replace(/\./g,'');else if(!/^\d+\.\d+$/.test(text))return NaN;}
 const number=Number(text);return Number.isFinite(number)&&number>=0&&number<=1000000000?cents(number)/100:NaN;
}
export function filterPricingCatalogue(data){
 if(!Array.isArray(data?.placements))return data;
 const placements=data.placements.filter(p=>!isRemovedCatalogueProduct(p)).map(p=>({...p,variants:(p.variants??[]).filter(v=>!isRemovedCatalogueProduct(v))})).filter(p=>p.variants.length);
 const keep=(k,v)=>!isRemovedCatalogueKey(k)&&!isRemovedCatalogueVariantID(v)&&!isRemovedCatalogueLayoutSKU(v);
 return {...data,placements,cardToPlacementSku:Object.fromEntries(Object.entries(data.cardToPlacementSku??{}).filter(([k,v])=>keep(k,v))),cardToVariantSku:Object.fromEntries(Object.entries(data.cardToVariantSku??{}).filter(([k,v])=>keep(k,v)))};
}
export function validateCatalogue(data){data=filterPricingCatalogue(data);
 if(!Array.isArray(data?.modules)||!data.modules.length||!Array.isArray(data?.placements)||!data.placements.length)throw new Error('SKU listesi eksik.');
 const moduleSkus=new Set(),placementSkus=new Set(),variantSkus=new Set();
 for(const module of data.modules){if(!/^SOM-M\d{3,}$/.test(module.sku)||moduleSkus.has(module.sku))throw new Error('Modül SKU listesi geçersiz.');moduleSkus.add(module.sku);}
 for(const placement of data.placements){
  if(!/^SOM-Y\d{4,}$/.test(placement.sku)||placementSkus.has(placement.sku)||!Array.isArray(placement.bom)||!placement.bom.length||!Array.isArray(placement.variants)||!placement.variants.length)throw new Error('Yerleşim listesi geçersiz.');placementSkus.add(placement.sku);
  for(const line of placement.bom)if(!moduleSkus.has(line.moduleSku)||!Number.isSafeInteger(line.quantity)||line.quantity<1)throw new Error('Modül adetleri geçersiz.');
  for(const variant of placement.variants){if(!variant.sku?.startsWith(placement.sku+'-V')||variantSkus.has(variant.sku))throw new Error('Varyant SKU listesi geçersiz.');variantSkus.add(variant.sku);}
 }
 return data;
}
/** Current studio identities replace the older pricing map without changing module prices or existing BOMs. */
export function canonicalizePricingCatalogue(data,refresh){data=filterPricingCatalogue(data);
 if(!Array.isArray(data?.modules)||!Array.isArray(data?.placements)||!Array.isArray(refresh?.products))return data;
 const modules=new Map(data.modules.map(module=>[module.moduleKey,module])),original=new Map(data.placements.map(placement=>[placement.sku,placement])),groups=new Map(),keys=new Set(),variantSkus=new Set();
 for(const entry of refresh.products){
  const approved=approvedStudioProduct(entry?.key,refresh),product=approved?.product,sku=product?.layoutSKU,variantSku=product?.variantID??approved?.variantID,key=entry?.key;
  if(!approved)continue;
  if(!/^[a-z\d][a-z\d_-]{0,159}$/i.test(key??'')||product?.key!==key||!/^SOM-Y\d{4,}$/.test(sku??'')||!/^SOM-Y\d{4,}-V\d{3,}$/.test(variantSku??'')||!variantSku.startsWith(sku+'-V')||keys.has(key)||variantSkus.has(variantSku))throw new Error('Güncel SKU kimliği geçersiz.');
  keys.add(key);variantSkus.add(variantSku);
  let group=groups.get(sku);
  if(!group){
   const existing=original.get(sku);let bom=existing?.bom;
   if(!bom){
    if(!Array.isArray(product.moduleBreakdown)||!product.moduleBreakdown.length)throw new Error('Güncel modül listesi eksik.');
    const lines=new Map();
    for(const part of product.moduleBreakdown){
     const module=modules.get(part.key);
     if(!module||!Number.isSafeInteger(part.count)||part.count<1||part.kind!==module.kind||['widthCm','depthCm','heightCm'].some(dimension=>!Number.isFinite(part[dimension])||Math.abs(part[dimension]-module[dimension])>.01))throw new Error('Güncel modül listesi fiyat modülleriyle uyuşmuyor.');
     const line=lines.get(module.sku);
     if(line)line.quantity+=part.count;
     else lines.set(module.sku,{moduleSku:module.sku,moduleKey:module.moduleKey,label:part.label||module.label||module.name,kind:module.kind,quantity:part.count,widthCm:module.widthCm,depthCm:module.depthCm,heightCm:module.heightCm,approximate:part.approximate??module.approximate});
    }
    bom=[...lines.values()];
   }
   group={...existing,sku,productFamily:existing?.productFamily??data.productFamily,label:product.layoutLabel||product.title,dimensions:product.dimensions,footprintLabel:product.footprintLabel,bom,variants:[]};
   if(!existing){group.seatCount=bom.filter(line=>line.kind==='seat').reduce((sum,line)=>sum+line.quantity,0);group.tableCount=bom.filter(line=>line.kind==='table').reduce((sum,line)=>sum+line.quantity,0);group.moduleCount=group.seatCount+group.tableCount;}
   groups.set(sku,group);
  }
  const state=product.state??{},materials=product.materials??{};
  group.variants.push({sku:variantSku,key,cardKey:key,productFamily:group.productFamily,label:[product.title,label(materials.body),label(materials.accent),label(materials.wood)].filter(Boolean).join(' · '),body:state.body,accent:state.accent,base:state.base,finish:state.finish,state,materials,productHref:'./urun.html?model='+encodeURIComponent(key),editorHref:product.editorHref});
 }
 if(!groups.size)return data;
 const placements=data.placements.map(placement=>groups.get(placement.sku)??placement);
 for(const [sku,group]of groups)if(!original.has(sku))placements.push(group);
 for(const group of groups.values()){group.variants.sort((a,b)=>a.sku.localeCompare(b.sku));group.defaultVariantSku=group.variants[0].sku;}
 const cardToPlacementSku={},cardToVariantSku={};
 for(const placement of placements)for(const variant of placement.variants){const key=variant.cardKey??variant.key;if(key){cardToPlacementSku[key]=placement.sku;cardToVariantSku[key]=variant.sku;}}
 return {...data,placements,cardToPlacementSku,cardToVariantSku};
}
export function calculatePlacement(placement,prices={}){
 let totalCents=0,missing=0;
 const lines=placement.bom.map(line=>{
  const parsed=parseUnitPrice(prices[line.moduleSku]),unitPrice=Number.isFinite(parsed)?parsed:null;
  const lineCents=unitPrice===null?null:cents(unitPrice)*line.quantity;
  if(lineCents===null)missing++;else totalCents+=lineCents;
  return {...line,unitPrice,lineTotal:lineCents===null?null:lineCents/100};
 });
 return {lines,missing,total:missing?null:totalCents/100};
}
export function loadSavedPrices(storage,modules){
 const allowed=new Set(modules.map(module=>module.sku));let saved;
 try{saved=JSON.parse(storage?.getItem(PRICE_STORAGE_KEY)||'{}');}catch{return {};}
 if(saved?.version!==108||saved.currency!=='TRY'||!saved.prices||Array.isArray(saved.prices))return {};
 return Object.fromEntries(Object.entries(saved.prices).filter(([sku,value])=>allowed.has(sku)&&typeof value==='number'&&Number.isFinite(parseUnitPrice(value))));
}
export function searchPlacements(placements,query){const search=normalise(query).trim();return placements.filter(p=>!search||normalise(p.sku+' '+p.label+' '+p.variants.map(v=>v.sku).join(' ')).includes(search));}
const dimensions=value=>value?(value.approximate?'Yaklaşık ':'')+['widthCm','depthCm','heightCm'].map(key=>Number(value[key])).filter(Number.isFinite).map(n=>String(n).replace('.',',')).join(' × ')+' cm':'';
export function safeProductHref(value,base=globalThis.location?.href??'https://baharercili.github.io/somass/sofa/pricing.html'){
 try{const root=new URL(base),url=new URL(value,root),directory=root.pathname.slice(0,root.pathname.lastIndexOf('/')+1);return url.origin===root.origin&&url.pathname===directory+'urun.html'&&/^[a-z\d_-]+$/i.test(url.searchParams.get('model')??'')?url.href:'./kombinasyonlar.html';}catch{return './kombinasyonlar.html';}
}

const SETTINGS_STORAGE='studio-soff-component-pricing-v208';
const ORDER_STORAGE='studio-soff-order-v208';
const familyNames={'mora':'Durable Velvet','soft-touch':'Plush Vintage Chenille','veronza':'Micro Boucle','colormax':'Natural Melanj Boucle'};
const woodNames={'oak':'Naturel meşe','dark-oak':'Koyu meşe','black-oak':'Siyah ahşap'};
const roles={body:'Gövde',back:'Sırt minderi',accent:'Kırlent'};
const formatNumber=value=>Number.isFinite(value)?money.format(value):'—';
const formatMoney=(value,currency='TL')=>Number.isFinite(value)?money.format(value)+' '+currency:'Bekleniyor';
const fabricName=id=>{const f=FABRIC_BY_KEY[id];return f?`${f.label} · ${f.shortCode} / ${f.familyLabel}`:'Kumaş bilgisi bekleniyor';};
const numeric=value=>{const n=parseDecimal(value);return Number.isFinite(n)?n:null;};

/** Separate storage prevents old all-inclusive unit prices from becoming new ex-fabric prices. */
export function readSettings(storage){
 const defaults=createDefaultSettings();let saved;try{saved=JSON.parse(storage?.getItem(SETTINGS_STORAGE)||'null');}catch{}
 if(saved?.version!==208)return defaults;
 const s=structuredClone(defaults),take=(value,max)=>value===null?null:typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=max?value:undefined;
 for(const key of ['vatPercent']){const value=take(saved[key],key==='vatPercent'?100:100000);if(value!==undefined)s[key]=value;}
 s.purchaseMode='cut';s.usdTry=null;s.fxQuote=null;
 for(const [key]of Object.entries(s.moduleGrossTRY??{})){const value=take(saved.moduleGrossTRY?.[key],1e9);if(value!==undefined)s.moduleGrossTRY[key]=value;}
 for(const key of Object.keys(s.metersPerModule??{}))for(const role of Object.keys(roles)){const value=take(saved.metersPerModule?.[key]?.[role],10000);if(value!==undefined)s.metersPerModule[key][role]=value;}
 for(const key of Object.keys(s.woodNetUSD??{}))for(const finish of Object.keys(woodNames)){const value=take(saved.woodNetUSD?.[key]?.[finish],1e7);if(value!==undefined)s.woodNetUSD[key][finish]=value;}
 return normalizePricingSettings({...s,revision:saved.revision??208});
}

/** One approved measured plan of the exact default variant; no unmeasured or perspective fallback. */
export function placementTopThumbnail(placement,refresh,pageURL=globalThis.location?.href){
 const variant=placement?.variants?.find(v=>v.sku===placement.defaultVariantSku)??placement?.variants?.[0];
 const row=variant?.key?approvedStudioProduct(variant.key,refresh):null;
 if(!row||row.product?.layoutSKU!==placement.sku||(row.product?.variantID??row.variantID)!==variant.sku)return null;
 const photo=row.gallery?.find(photo=>photo.viewId==='dimensioned-top');
 if(!photo||!Number.isFinite(photo.width)||!Number.isFinite(photo.height)||photo.width<=0||photo.height<=0)return null;
 const safe=value=>{try{const base=new URL(pageURL),url=new URL(value,base),assets=new URL('./assets/product-studio-v178/photos/',base).pathname;if(url.origin!==base.origin||!['http:','https:'].includes(url.protocol)||!url.pathname.startsWith(assets)||!/^dimensioned-top(?:[-.][a-z\d-]+)*\.(?:avif|webp|png|jpe?g)$/i.test(url.pathname.split('/').pop()))return null;return url.href;}catch{return null;}};
 const src=safe(photo.thumbSrc)??safe(photo.src);if(!src)return null;
 return {src,viewId:'dimensioned-top',variantSku:variant.sku,productKey:variant.key,width:photo.width,height:photo.height};
}

/** Applying a global upholstery role deliberately exits a per-module colour arrangement. Wood does not. */
export function variantWithMaterialOverrides(variant,overrides){
 const original=variant.state??variant,supplied=overrides??{},change={body:supplied.body??original.body,backFabric:supplied.backFabric??original.backFabric??original.body,accent:supplied.accent??original.accent,base:supplied.base??original.base,applyAllFabrics:supplied.applyAllFabrics===true};
 const applyAll=change.applyAllFabrics===true||['body','accent'].some(k=>change[k]!==original[k])||change.backFabric!==(original.backFabric??original.body);
 const state={...original,body:change.body,backFabric:change.backFabric,accent:change.accent,base:change.base};
 if(applyAll){delete state.moduleFabrics;delete state.moduleFabricSet;}
 return {...variant,sourceVariantSku:variant.sourceVariantSku??variant.sku??null,isCustom:variant.isCustom===true||applyAll||change.base!==original.base,state};
}

export async function initPricing(document=globalThis.document,options={}){
 const $=id=>document.getElementById(id),fetcher=options.fetcher??globalThis.fetch,el=(tag,text,className)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(className)n.className=className;return n;};
 let params;try{params=new URL(options.pageURL??globalThis.location?.href??'https://local/pricing.html').searchParams;}catch{params=new URLSearchParams();}
 if(isRemovedCatalogueLayoutSKU(params.get('sku'))||isRemovedCatalogueVariantID(params.get('variant'))){$('pricing-status').textContent='Bu yerleşim artık katalogda bulunmuyor. Diğer yerleşimleri inceleyebilirsin.';return null;}
 let catalogue,studioRefresh;
 try{const [response,refresh]=await Promise.all([fetcher(SKU_CATALOGUE_URL,{credentials:'same-origin',cache:'no-store'}),loadApprovedStudioRefresh(fetcher)]);if(!response.ok)throw new Error();catalogue=validateCatalogue(canonicalizePricingCatalogue(await response.json(),refresh));studioRefresh=refresh;}
 catch{$('pricing-status').textContent='SKU listesi yüklenemedi. Sayfayı yenileyerek tekrar dene.';return null;}
 let storage=options.storage;try{storage??=globalThis.localStorage;}catch{}
 let settings=readSettings(storage),records=[],metadata={},unresolved=[];
 try{const saved=JSON.parse(storage?.getItem(ORDER_STORAGE)||'null');if(saved?.version===208){records=Array.isArray(saved.items)?saved.items.slice(0,500).filter(r=>r&&typeof r.id==='string'&&(r.kind==='module'?typeof r.moduleSku==='string':typeof r.sku==='string'&&typeof r.variantSku==='string')).map(r=>({id:r.id.slice(0,100),kind:r.kind==='module'?'module':'placement',moduleSku:r.kind==='module'?r.moduleSku:null,sku:r.sku,variantSku:r.variantSku,quantity:Number.isInteger(r.quantity)&&r.quantity>0&&r.quantity<=999?r.quantity:null,overrides:r.overrides&&typeof r.overrides==='object'?{body:r.overrides.body,backFabric:r.overrides.backFabric,accent:r.overrides.accent,base:r.overrides.base,applyAllFabrics:r.overrides.applyAllFabrics===true}:null})):[];metadata=saved.metadata??{};}}catch{}
 let entryMode=params.get('mode')==='module'?'module':'placement';
 let selected=catalogue.placements.find(p=>p.sku===params.get('sku'))??catalogue.placements[0];
 let selectedVariant=selected.variants.find(v=>v.sku===params.get('variant'))??selected.variants[0];
 const placementButtons=new Map(),moduleButtons=new Map(),cornerPriceInputs=new Map();let currentOrder=null,fxLoading=false,applyAllFabrics=false;
 function persist(kind='all'){
  try{if(!storage)throw new Error();if(kind!=='order')storage.setItem(SETTINGS_STORAGE,JSON.stringify({...settings,version:208}));if(kind!=='settings')storage.setItem(ORDER_STORAGE,JSON.stringify({version:208,items:records,metadata:getMetadata()}));$(kind==='settings'?'price-save-status':'order-save-status').textContent='Bu tarayıcıda kaydedildi.';}
  catch{$(kind==='settings'?'price-save-status':'order-save-status').textContent='Tarayıcı kaydı kullanılamıyor. İndirme düğmesiyle dosyanı saklayabilirsin.';}
 }
 function getMetadata(){return {orderNo:$('order-number').value,customer:$('order-customer').value,reference:$('order-reference').value,dueDate:$('order-due-date').value,notes:$('order-notes').value};}
 const today=new Date().toLocaleDateString('sv-SE');
 for(const [id,key,fallback,max]of [['order-number','orderNo','SOFF-'+today,80],['order-customer','customer','',160],['order-reference','reference','',120],['order-due-date','dueDate','',20],['order-notes','notes','',2000]]){$(id).value=String(metadata[key]??fallback).slice(0,max);$(id).addEventListener('input',()=>persist('order'));}
 function updateURL(){try{const url=new URL(options.pageURL??globalThis.location.href);if(entryMode==='module'){url.searchParams.set('mode','module');url.searchParams.set('module',selected.manualModuleSku);url.searchParams.delete('sku');url.searchParams.delete('variant');}else{url.searchParams.delete('mode');url.searchParams.delete('module');url.searchParams.set('sku',selected.sku);url.searchParams.set('variant',selectedVariant.sku);}globalThis.history?.replaceState(null,'',url.href);}catch{}}
 function modulePlacement(m){return {sku:null,manualModuleSku:m.sku,label:m.label,dimensions:{widthCm:m.widthCm,depthCm:m.depthCm,heightCm:m.heightCm,approximate:m.approximate},bom:[{moduleSku:m.sku,moduleKey:m.moduleKey,label:m.label,kind:m.kind,quantity:1}]};}
 function moduleVariant(state){return {sku:null,isCustom:true,sourceVariantSku:null,state:{body:state?.body??'mora-1006',backFabric:state?.backFabric??state?.body??'mora-1006',accent:state?.accent??'mora-1035',base:state?.base??'oak'}};}
 async function refreshDailyFX(){
  if(fxLoading)return;fxLoading=true;$('refresh-fx').disabled=true;$('fx-note').textContent='Günlük dolar kuru alınıyor; hesaplamada %2 pay eklenir.';
  try{const quote=await loadDailyUSD({fetcher:options.fxFetcher??globalThis.fetch,storage});settings.fxQuote=quote;settings.usdTry=quote.effectiveRate;$('usd-try').value=Number(quote.effectiveRate).toLocaleString('tr-TR',{minimumFractionDigits:4,maximumFractionDigits:6});$('fx-note').textContent=(quote.status==='stale'||quote.fromCache)?`Günlük kur yenilenemedi; ${String(quote.date).split('-').reverse().join('.')} tarihli son doğrulanan ${quote.source} kuru %2 pay ile kullanılıyor.`:`${quote.source} · ${String(quote.date).split('-').reverse().join('.')} · Günlük kur ${Number(quote.baseRate).toLocaleString('tr-TR',{minimumFractionDigits:4,maximumFractionDigits:6})} TL · %2 pay dahil`;}
  catch{const previous=normalizeDailyUSDQuote(settings.fxQuote);if(previous){settings.fxQuote={...previous,fromCache:true,status:'stale'};settings.usdTry=previous.effectiveRate;$('usd-try').value=Number(previous.effectiveRate).toLocaleString('tr-TR',{minimumFractionDigits:4,maximumFractionDigits:6});$('fx-note').textContent='Günlük kur yenilenemedi; '+previous.date+' tarihli son doğrulanan kur %2 pay ile kullanılıyor.';}else{settings.usdTry=null;settings.fxQuote=null;$('usd-try').value='Alınamadı';$('fx-note').textContent='Günlük kur şu anda alınamadı. Kuru güncelle düğmesiyle yeniden dene; USD tutarları hesaplanmaya devam eder.';}}
  finally{fxLoading=false;$('refresh-fx').disabled=false;persist('settings');renderDetail();renderOrder(false);}
 }
 function addCell(row,text){const td=el('td',text);row.append(td);return td;}
 function decimalInput(value,aria,change,max){const input=el('input');input.type='text';input.inputMode='decimal';input.autocomplete='off';input.value=value===null||value===undefined?'':money.format(value);input.placeholder='Bekleniyor';input.setAttribute('aria-label',aria);input.addEventListener('input',()=>{const parsed=numeric(input.value),blank=input.value.trim()==='',valid=blank||(parsed!==null&&parsed>=0&&parsed<=max);input.setAttribute('aria-invalid',String(!valid));change(valid?parsed:null);persist('settings');renderDetail();renderOrder(false);});return input;}
 function syncCornerPrices(){settings=normalizePricingSettings(settings);for(const [key,input]of cornerPriceInputs)input.value=settings.moduleGrossTRY[key]==null?'':money.format(settings.moduleGrossTRY[key]);}
 function renderSettings(){
  $('usd-try').value=settings.usdTry==null?'Bekleniyor':Number(settings.usdTry).toLocaleString('tr-TR',{minimumFractionDigits:4,maximumFractionDigits:6});$('vat-percent').value=settings.vatPercent==null?'':String(settings.vatPercent).replace('.',',');
  $('module-settings').replaceChildren();$('wood-settings').replaceChildren();cornerPriceInputs.clear();
  for(const m of catalogue.modules){
   const key=m.moduleKey;
   if(m.kind==='seat'){
    const row=el('tr'),cell=addCell(row,m.label);cell.append(el('span',m.sku,'module-code'));
    const price=decimalInput(settings.moduleGrossTRY?.[key],m.label+' kumaşsız fiyatı TL KDV dahil',v=>{settings.moduleGrossTRY[key]=v;syncCornerPrices();},1e9);
    if(['corner_L','corner_R'].includes(key)){price.readOnly=true;price.title='Aynı yöndeki dinlenme modülünün KDV dahil kumaşsız fiyatının %10 üzeri.';cornerPriceInputs.set(key,price);}
    addCell(row).append(price);
    for(const role of Object.keys(roles))addCell(row).append(decimalInput(settings.metersPerModule?.[key]?.[role],m.label+' '+roles[role]+' metrajı',v=>{settings.metersPerModule[key]??={};settings.metersPerModule[key][role]=v;},10000));
    $('module-settings').append(row);
   }
   const row=el('tr'),cell=addCell(row,m.label);cell.append(el('span',m.sku,'module-code'));
   for(const finish of Object.keys(woodNames))addCell(row).append(decimalInput(settings.woodNetUSD?.[key]?.[finish],m.label+' '+woodNames[finish]+' birim fiyatı USD KDV hariç',v=>{settings.woodNetUSD[key]??={};settings.woodNetUSD[key][finish]=v;},1e7));
   $('wood-settings').append(row);
  }

 }
 function makeOption(value,text){const o=el('option',text);o.value=value;return o;}
 for(const role of ['body','back','accent']){const select=$(role+'-fabric');if(role==='back')select.append(makeOption('__same__','Gövde ile aynı'));for(const f of APPROVED_FABRICS)select.append(makeOption(f.key,`${f.label} · ${f.shortCode} / ${f.familyLabel}`));}
 function populateSelection(preservedMaterials=null){
  applyAllFabrics=preservedMaterials?.applyAllFabrics===true;
  $('selected-sku').textContent=selected.manualModuleSku??selected.sku;$('selected-title').textContent=selected.label;$('selected-dimensions').textContent=dimensions(selected.dimensions);$('selected-product-link').hidden=entryMode==='module';$('selected-product-link').href=safeProductHref(selectedVariant.productHref,options.pageURL??globalThis.location?.href);
  const state=preservedMaterials??selectedVariant.state??selectedVariant;$('body-fabric').value=state.body??selectedVariant.body;$('accent-fabric').value=state.accent??selectedVariant.accent;$('back-fabric').value=!state.backFabric||state.backFabric===state.body?'__same__':state.backFabric;$('wood-finish').value=state.base??selectedVariant.base;
  for(const [sku,button]of placementButtons)button.setAttribute('aria-pressed',String(entryMode==='placement'&&sku===selected.sku));for(const [sku,button]of moduleButtons)button.setAttribute('aria-pressed',String(entryMode==='module'&&sku===selected.manualModuleSku));
  $('mode-placement').setAttribute('aria-pressed',String(entryMode==='placement'));$('mode-module').setAttribute('aria-pressed',String(entryMode==='module'));$('placements-title').textContent=entryMode==='module'?'Modül seç':'Yerleşim seç';$('quantity-label').textContent=entryMode==='module'?'Modül adedi':'Yerleşim adedi';$('sku-search-label').textContent=entryMode==='module'?'SKU veya modül adı':'SKU veya yerleşim adı';$('sku-search').placeholder=entryMode==='module'?'Örn. SOM-M001 veya kolsuz':'Örn. SOM-Y0005 veya dinlenmeli';$('sku-empty').textContent=entryMode==='module'?'Bu aramada modül bulunamadı.':'Bu aramada yerleşim bulunamadı.';renderDetail();filter();
 }
 function materialOverrides(){const body=$('body-fabric').value;return {body,backFabric:$('back-fabric').value==='__same__'?body:$('back-fabric').value,accent:$('accent-fabric').value,base:$('wood-finish').value,applyAllFabrics};}
 const variantWithOverrides=variantWithMaterialOverrides;
 function quantityValue(input){return /^\d+$/.test(input.value)&&Number(input.value)>=1&&Number(input.value)<=999?Number(input.value):null;}
 function renderIssues(id,issues){$(id).replaceChildren();for(const issue of issues??[])$(id).append(el('li',issue.message??String(issue)));}
 function renderCosts(id,quote){const t=quote.totals??{},breakdown=moduleTRYBreakdown(quote);$(id).replaceChildren();
  const rows=[['Kumaşsız modüller',formatMoney(t.moduleGrossTRY),'KDV dahil'],['Ahşap baza ve sehpalar',formatMoney(breakdown.totals.woodGrossTRY),'KDV dahil · Günlük kur ile'],['Kumaş',formatMoney(breakdown.totals.fabricGrossTRY),'KDV dahil · Günlük kur ile'],['Genel toplam',formatMoney(t.grossTRY),Number.isFinite(settings.usdTry)?`1 USD = ${formatNumber(settings.usdTry)} TL · KDV dahil`:'Günlük kur bekleniyor']];
  for(const [i,[title,value,note]]of rows.entries()){const row=el('div',undefined,'cost-row'+(i===rows.length-1?' total':'')),name=el('span',title);name.append(el('small',note));row.append(name,el('strong',value));$(id).append(row);}
 }
 function renderModulePrices(quote){const list=$('bom-rows'),breakdown=moduleTRYBreakdown(quote);list.replaceChildren();
  for(const module of breakdown.rows){const card=el('article',undefined,'module-price-card'),heading=el('div',undefined,'module-price-heading'),name=el('div');name.append(el('h3',module.label??module.moduleKey),el('span',module.moduleSku,'module-code'));heading.append(name,el('span',String(module.quantity??'—')+' adet','module-price-quantity'));card.append(heading);const sourceModule=quote.modules?.find(m=>Number.isInteger(module.partIndex)?m.partIndex===module.partIndex:m.moduleKey===module.moduleKey);if(sourceModule?.materials)card.append(el('p',Object.entries(roles).map(([role,label])=>label+': '+fabricName(sourceModule.materials[role]?.materialId)).join(' · '),'module-code'));
   const repeated=Number.isInteger(module.quantity)&&module.quantity>1,header=el('div',undefined,'module-cost-line module-cost-header'+(repeated?'':' single-unit'));header.append(el('span','KDV dahil'));if(repeated)header.append(el('span','Birim / 1 adet'));header.append(el('span',repeated?module.quantity+' adet toplam':'Tutar'));card.append(header);
   for(const [key,label]of [['moduleGrossTRY','Kumaşsız bedel'],['woodGrossTRY','Ahşap'],['fabricGrossTRY','Kumaş'],['grossTRY','Modül toplamı']]){const row=el('div',undefined,'module-cost-line'+(repeated?'':' single-unit')+(key==='grossTRY'?' module-total':''));row.append(el('span',label));if(repeated)row.append(el('span',(module.unitApproximateComponents[key]&&Number.isFinite(module.unit[key])?'≈ ':'')+formatMoney(module.unit[key]),'module-unit-cost'));row.append(el('strong',formatMoney(module[key])));card.append(row);}
   list.append(card);
  }
  if(breakdown.hasApproximateUnitAmounts)list.append(el('p','≈ Birim tutarları kuruşa yuvarlanır; adet toplamları genel hesapla tam eşleşir.','section-note'));
 }

 function renderDetail(){
  $('vat-summary').textContent=Number.isFinite(settings.vatPercent)?'%'+String(settings.vatPercent).replace('.',',')+' KDV':'KDV oranı bekleniyor';
  const variant=variantWithOverrides(selectedVariant,materialOverrides()),quantity=quantityValue($('order-quantity'));
  $('order-quantity').setAttribute('aria-invalid',String(quantity===null));
  const quote=calculateQuote({placement:selected,variant,quantity:quantity??1,settings});
  renderModulePrices(quote);
  const mapped=quote.moduleMaterialMode==='per-module';
  let moduleNote=$('module-fabric-note');if(!moduleNote){moduleNote=el('p',undefined,'save-status');moduleNote.id='module-fabric-note';$('body-fabric').closest('label').parentNode.append(moduleNote);}
  moduleNote.hidden=!mapped&&!applyAllFabrics;moduleNote.textContent=mapped?'Bu çift renkli düzenin kumaşları modül bazında korunuyor. Gövde, sırt veya kırlent seçimini değiştirirsen bu seçim tüm modüllere uygulanır.':'Seçilen gövde, sırt ve kırlent kumaşları tüm döşemeli modüllere uygulanır.';
  renderCosts('selected-totals',quote);renderIssues('selected-issues',quote.issues);
  $('add-to-order').disabled=quantity===null||quote.status==='blocked';$('selected-add-note').textContent=quote.status==='blocked'?'Yerleşim veya modül kumaşı doğrulanamadığı için siparişe eklenemiyor.':quantity===null?'1 ile 999 arasında tam adet gir.':quote.status==='pending'?'Eksik bilgi bulunan kalemler taslak olarak eklenir.':'Seçilen malzeme dağılımıyla siparişe eklenir.';
 }
 function hydrateRecords(){unresolved=[];const items=[];for(const r of records){let placement,source;if(r.kind==='module'){const m=catalogue.modules.find(m=>m.sku===r.moduleSku);if(m){placement=modulePlacement(m);source=moduleVariant(r.overrides);}}else{placement=catalogue.placements.find(p=>p.sku===r.sku);source=placement?.variants.find(v=>v.sku===r.variantSku);}if(!placement||!source){unresolved.push({code:'ORDER_SOURCE_MISSING',message:`${r.moduleSku??r.variantSku} katalogda bulunamadı; sipariş satırını kontrol et.`});continue;}items.push({id:r.id,placement,variant:variantWithOverrides(source,r.overrides),quantity:r.quantity});}return items;}
 function renderOrder(renderLines=true){const items=hydrateRecords();currentOrder=calculateOrder({items,settings});currentOrder={...currentOrder,lines:currentOrder.lines.map(line=>{const item=items.find(i=>i.id===line.id),variant=item?.variant;return{...line,image:variant&&item.placement.sku?selectedOrderImage(item.placement,variant,approvedStudioProduct(variant.key,studioRefresh),options.pageURL??globalThis.location?.href):null};})};if(unresolved.length){currentOrder={...currentOrder,status:'pending',issues:[...(currentOrder.issues??[]),...unresolved],totals:{...currentOrder.totals,grossTRY:null}};}
  $('order-count').textContent=records.length+' kalem';$('order-empty').hidden=records.length>0;$('order-calculation').hidden=records.length===0;
  if(renderLines){$('order-lines').replaceChildren();for(const r of records){const item=items.find(i=>i.id===r.id),row=el('article',undefined,'order-line'),description=el('div'),state=item?.variant.state??{};description.append(el('h3',item?.placement.label??'Yerleşim bulunamadı'),el('p',r.kind==='module'?`${r.moduleSku} · Modül siparişi`:`${r.sku} · ${r.variantSku}${item?.variant.isCustom?' · Özel malzeme':''}`),el('p',state.moduleFabrics?'Modül bazında iki renkli kumaş dağılımı · '+[...new Set(state.moduleFabrics.assignments.map(a=>fabricName(a.body)))].join(' / '):`Gövde: ${fabricName(state.body)} · Sırt: ${fabricName(state.backFabric??state.body)} · Kırlent: ${fabricName(state.accent)}`),el('p',woodNames[state.base]??'Ahşap bilgisi bekleniyor'));
    const qtyLabel=el('label','Adet'),qty=el('input');qty.type='number';qty.min='1';qty.max='999';qty.step='1';qty.value=r.quantity??'';qty.setAttribute('aria-label',(r.moduleSku??r.variantSku)+' sipariş adedi');qty.addEventListener('input',()=>{r.quantity=quantityValue(qty);qty.setAttribute('aria-invalid',String(r.quantity===null));persist('order');renderOrder(false);});qtyLabel.append(qty);
    const remove=el('button','Kaldır','text-button');remove.type='button';remove.setAttribute('aria-label',(r.moduleSku??r.variantSku)+' sipariş satırını kaldır');remove.addEventListener('click',()=>{records=records.filter(v=>v.id!==r.id);persist('order');renderOrder();});row.append(description,qtyLabel,remove);$('order-lines').append(row);
  }}
  renderCosts('order-totals',currentOrder);renderIssues('order-issues',currentOrder.issues);$('fabric-order-rows').replaceChildren();
  for(const f of groupFabricProcurement(currentOrder.fabricRequirements??[])){const card=el('article',undefined,'fabric-procurement-card');card.append(el('h4',fabricPublicLine(f)),el('p',fabricSupplierLine(f)),el('p',fabricMetresLine(f),'fabric-procurement-metres'));$('fabric-order-rows').append(card);}
 }
 function choiceButton(sku,name,footprint,onClick,thumbnail=null){const button=el('button',undefined,'placement-choice');button.type='button';button.setAttribute('aria-pressed','false');const title=el('div',undefined,'placement-choice-copy');title.append(el('strong',sku),el('span',name));if(thumbnail){const image=el('img');image.className='placement-top-thumb';image.src=thumbnail.src;image.alt='';image.width=thumbnail.width;image.height=thumbnail.height;image.loading='lazy';image.decoding='async';image.setAttribute('aria-hidden','true');image.addEventListener('error',()=>{image.remove();button.classList.remove('has-top-thumb');},{once:true});button.classList.add('has-top-thumb');button.append(image);}button.append(title,el('span',footprint,'placement-choice-size'));button.addEventListener('click',onClick);$('placement-list').append(button);return button;}
 for(const placement of catalogue.placements){const button=choiceButton(placement.sku,placement.label,placement.footprintLabel??'',()=>{const current=materialOverrides();selected=placement;selectedVariant=placement.variants[0];populateSelection(current);updateURL();},placementTopThumbnail(placement,studioRefresh,options.pageURL??globalThis.location?.href));placementButtons.set(placement.sku,button);}
 for(const m of catalogue.modules){const button=choiceButton(m.sku,m.label,dimensions(m),()=>{const current=materialOverrides();selected=modulePlacement(m);selectedVariant=moduleVariant(current);populateSelection(current);updateURL();});moduleButtons.set(m.sku,button);}
 function filter(){const query=normalise($('sku-search').value).trim();let visible=0;for(const [sku,button]of placementButtons){button.hidden=entryMode!=='placement'||!normalise(button.textContent).includes(query);if(!button.hidden)visible++;}for(const [sku,button]of moduleButtons){button.hidden=entryMode!=='module'||!normalise(button.textContent).includes(query);if(!button.hidden)visible++;}$('placement-count').textContent=visible+' / '+(entryMode==='module'?moduleButtons.size:catalogue.placements.length);$('sku-empty').hidden=visible!==0;}
 function setEntryMode(mode){const current=materialOverrides();entryMode=mode;$('sku-search').value='';if(mode==='module'){const m=catalogue.modules.find(m=>m.sku===params.get('module'))??catalogue.modules[0];selected=modulePlacement(m);selectedVariant=moduleVariant(current);}else{selected=catalogue.placements.find(p=>p.sku===params.get('sku'))??catalogue.placements[0];selectedVariant=selected.variants[0];}populateSelection(current);updateURL();}
 $('sku-search').addEventListener('input',filter);$('mode-placement').addEventListener('click',()=>setEntryMode('placement'));$('mode-module').addEventListener('click',()=>setEntryMode('module'));
 for(const id of ['body-fabric','back-fabric','accent-fabric'])$(id).addEventListener('input',()=>{applyAllFabrics=true;renderDetail();});
 for(const id of ['wood-finish','order-quantity'])$(id).addEventListener('input',renderDetail);
 $('vat-percent').addEventListener('input',()=>{const value=numeric($('vat-percent').value),valid=value!==null&&value>=0&&value<=100;$('vat-percent').setAttribute('aria-invalid',String(!valid));settings.vatPercent=valid?value:null;persist('settings');renderDetail();renderOrder(false);});
 $('refresh-fx').addEventListener('click',refreshDailyFX);
 $('toggle-settings').addEventListener('click',()=>{const open=$('price-settings').hidden;$('price-settings').hidden=!open;$('toggle-settings').setAttribute('aria-expanded',String(open));});
 $('reset-prices').addEventListener('click',()=>{const fx=settings.usdTry;const fxQuote=settings.fxQuote;settings=createDefaultSettings();settings.usdTry=fx;settings.fxQuote=fxQuote;renderSettings();persist('settings');renderDetail();renderOrder(false);});
 $('add-to-order').addEventListener('click',()=>{const quantity=quantityValue($('order-quantity')),variant=variantWithOverrides(selectedVariant,materialOverrides());if(quantity===null||calculateQuote({placement:selected,variant,quantity,settings}).status==='blocked')return;const record={id:globalThis.crypto?.randomUUID?.()??Date.now()+'-'+records.length,kind:entryMode,moduleSku:entryMode==='module'?selected.manualModuleSku:null,sku:entryMode==='placement'?selected.sku:null,variantSku:entryMode==='placement'?selectedVariant.sku:null,quantity,overrides:materialOverrides()};records.push(record);persist('order');renderOrder();$('export-status').textContent=`${selected.manualModuleSku??selected.sku}, ${quantity} adet siparişe eklendi.`;});
 function download(data,type,name){const blob=new Blob([data],{type}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);}
 function filename(kind,extension){return (getMetadata().orderNo.replace(/[^a-zA-Z0-9_-]/g,'-').slice(0,70)||'SOFF-siparis')+'-'+kind+'.'+extension;}
 for(const button of document.querySelectorAll('[data-export]'))button.addEventListener('click',async()=>{if(!records.length)return;const args={order:currentOrder,metadata:getMetadata(),kind:button.dataset.export,pageURL:options.pageURL??globalThis.location?.href};try{if(button.dataset.format==='html'){const htmlArgs=args.kind==='manufacturer'?{...args,order:await embedManufacturerImages(args.order,fetcher,args.pageURL)}:args;download(renderOrderHTML(htmlArgs),'text/html;charset=utf-8',filename(args.kind,'html'));}else if(button.dataset.format==='csv')download(renderOrderCSV(args),'text/csv;charset=utf-8',filename(args.kind,'csv'));else{await navigator.clipboard.writeText(renderOrderText(args));$('export-status').textContent='Sipariş metni kopyalandı.';return;}$('export-status').textContent=(currentOrder.status==='ready'?'Sipariş formu indirildi.':'Eksik bilgiler belirtilerek taslak form indirildi.');}catch(error){$('export-status').textContent=error?.code==='ORDER_IMAGE_UNAVAILABLE'?'Yerleşim görseli alınamadığı için üretici formu indirilmedi. Görseller yüklendiğinde yeniden dene.':'Dosya hazırlanamadı. Yeniden dene veya CSV biçimini kullan.';}});
 $('export-order-json').addEventListener('click',()=>download(JSON.stringify({version:208,metadata:getMetadata(),items:records,settings,calculation:currentOrder},null,2),'application/json;charset=utf-8',filename('kayit','json')));
 $('clear-order').addEventListener('click',()=>{records=[];persist('order');renderOrder();$('export-status').textContent='Sipariş satırları temizlendi.';});
 renderSettings();populateSelection();if(entryMode==='module')setEntryMode('module');filter();renderOrder();$('pricing-status').textContent='';$('pricing-content').hidden=false;refreshDailyFX();const refreshTimer=setInterval(refreshDailyFX,3600000);globalThis.addEventListener?.('pagehide',()=>clearInterval(refreshTimer),{once:true});
 return {catalogue,get settings(){return structuredClone(settings);},get order(){return currentOrder;},get selectedSku(){return selected.sku;},selectSKU(sku){placementButtons.get(sku)?.click();}};
}
if(typeof document!=='undefined'&&document.getElementById('pricing-status'))initPricing();

