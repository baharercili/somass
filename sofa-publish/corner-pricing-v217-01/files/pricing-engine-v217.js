import {APPROVED_FABRICS,resolveFabricKey} from './approved-fabrics.js?v=210-01';
import {MODULE_DEFINITIONS,MODULE_FEET,FIXED_FABRIC_RATES_USD,createDefaultSettings} from './pricing-data-v217.js?v=217-01';
import {normalizeDailyUSDQuote} from './daily-fx-v210.js?v=210-01';
import {resolveModuleFabrics} from './module-fabrics-v212.js?v=212-01';
export {createDefaultSettings};

const defs=new Map(MODULE_DEFINITIONS.map(x=>[x.moduleKey,x])),bySku=new Map(MODULE_DEFINITIONS.map(x=>[x.moduleSku,x]));
const fabrics=new Map(APPROVED_FABRICS.map(x=>[x.id,x]));
const roles=['body','back','accent'];
const cornerChaise={corner_L:'chaise_L',corner_R:'chaise_R'};
const gcd=(a,b)=>{while(b){[a,b]=[b,a%b];}return a;};
const rat=(n,d=1n)=>{const g=gcd(n<0n?-n:n,d);return {n:n/g,d:d/g};},zero=()=>rat(0n);
const add=(a,b)=>rat(a.n*b.d+b.n*a.d,a.d*b.d),mul=(a,b)=>rat(a.n*b.n,a.d*b.d),div=(a,b)=>rat(a.n*b.d,a.d*b.n);
const rounded=(a,scale=100n)=>(a.n*scale*2n+a.d)/(a.d*2n);
const money=a=>a===null?null:Number(rounded(a))/100;
const meters=a=>a===null?null:Number(rounded(a,1000000n))/1000000;
const asMoney=a=>rat(rounded(a),100n),fromMoney=n=>rat(BigInt(Math.round(n*100)),100n);
const sum=values=>values.some(x=>x===null)?null:values.reduce(add,zero());

function decimalText(value){
 if(value===null||value===undefined||typeof value==='string'&&value.trim()==='')return null;
 if(typeof value==='number')return Number.isFinite(value)&&value>=0&&value<=1e12?String(value):false;
 if(typeof value!=='string')return false;
 let t=value.trim().replace(/[\s\u00a0]/g,'');
 if(t.length>64||!/^\d[\d.,]*$/.test(t))return false;
 const c=t.lastIndexOf(','),d=t.lastIndexOf('.');
 if(c>=0&&d>=0){
  if(c>d){if(!/^\d{1,3}(?:\.\d{3})*,\d+$/.test(t))return false;t=t.replace(/\./g,'').replace(',','.');}
  else{if(!/^\d{1,3}(?:,\d{3})*\.\d+$/.test(t))return false;t=t.replace(/,/g,'');}
 }else if(c>=0){if(!/^\d+,\d+$/.test(t))return false;t=t.replace(',','.');}
 else if(d>=0){if(/^[1-9]\d{0,2}(?:\.\d{3})+$/.test(t))t=t.replace(/\./g,'');else if(!/^\d+\.\d+$/.test(t))return false;}
 return Number.isFinite(Number(t))&&Number(t)<=1e12?t:false;
}
/** Turkish separators supported. Blank -> null; invalid/negative -> NaN; zero remains zero. */
export function parseDecimal(value){const text=decimalText(value);return text===null?null:text===false?NaN:Number(text);}
function decimal(value){
 const t=decimalText(value);if(t===null||t===false)return null;
 const match=t.match(/^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i);if(!match)return null;
 const digits=(match[2]??''),exponent=Number(match[3]??0)-digits.length;
 return exponent>=0?rat(BigInt(match[1]+digits)*10n**BigInt(exponent)):rat(BigInt(match[1]+digits),10n**BigInt(-exponent));
}
function settingsWithDefaults(input={}){
 input=input&&typeof input==='object'&&!Array.isArray(input)?input:{};
 const d=createDefaultSettings(),s={...d,...input};
 for(const key of ['moduleGrossTRY','metersPerModule','woodNetUSD','fabricRatesUSD'])s[key]={...d[key],...(input[key]??{})};
 for(const key of ['metersPerModule','woodNetUSD','fabricRatesUSD'])for(const name of Object.keys(s[key]))s[key][name]={...(d[key][name]??{}),...(input[key]?.[name]??{})};
 // The 10% is a corner/chaise price relationship on VAT-inclusive module TRY.
 // Migrate legacy blank corner metres; explicit valid custom values, including zero, remain.
 for(const [corner,chaise]of Object.entries(cornerChaise)){
  const gross=decimal(s.moduleGrossTRY[chaise]);s.moduleGrossTRY[corner]=gross===null?null:money(mul(asMoney(gross),rat(11n,10n)));
  for(const role of roles)if(Number(input.revision??0)<217&&parseDecimal(s.metersPerModule[corner]?.[role])===null)s.metersPerModule[corner][role]=d.metersPerModule[corner][role];
 }
 s.revision=217;
 s.purchaseMode='cut';
 s.fabricRatesUSD=Object.fromEntries(Object.entries(FIXED_FABRIC_RATES_USD).map(([family,rate])=>[family,{cut:rate}]));
 s.fxQuote=normalizeDailyUSDQuote(input.fxQuote);
 s.usdTry=s.fxQuote?.effectiveRate??null;
 return s;
}
/** Current defaults also resolve old saved null corner prices and fabric roles. */
export function normalizePricingSettings(input={}){return settingsWithDefaults(input);}
function issue(code,message,extra={},severity='pending'){return {code,message,severity,...extra};}
function status(issues){return issues.some(i=>i.severity==='blocked')?'blocked':issues.length?'pending':'ready';}
const roleNames={body:'Gövde',back:'Sırt minderi',accent:'Kırlent'},woodNames={oak:'açık meşe','dark-oak':'koyu meşe','black-oak':'siyah ahşap'};
function inputLabel(field){
 if(field==='vatPercent')return 'KDV oranı';if(field==='usdTry')return 'USD/TL kuru';
 const [group,key,selection]=field.split('.'),name=defs.get(key)?.label??key;
 if(group==='moduleGrossTRY')return name+' kumaş ve ahşap hariç birim fiyatı (KDV dahil TL)';
 if(group==='metersPerModule')return name+' '+(roleNames[selection]??selection).toLocaleLowerCase('tr-TR')+' metrajı (m)';
 if(group==='woodNetUSD')return name+' '+(woodNames[selection]??'seçili ahşap')+' bedeli (KDV hariç USD)';
 if(group==='fabricRatesUSD'){const family=APPROVED_FABRICS.find(f=>f.family===key)?.familyLabel??'Seçili kumaş';return family+' metre fiyatı (KDV hariç USD)';}
 return field;
}
function required(value,field,issues,extra={},positive=false){
 const parsed=parseDecimal(value),r=decimal(value),name=inputLabel(field);
 if(parsed===null){issues.push(issue('MISSING_INPUT',name+' bilgisi eksik.',{field,...extra}));return null;}
 if(!Number.isFinite(parsed)||r===null||positive&&r.n===0n){issues.push(issue('INVALID_INPUT',name+' için geçerli '+(positive?'sıfırdan büyük':'sıfır veya pozitif')+' değer gir.',{field,...extra}));return null;}
 return r;
}
function resolveMaterial(id,role,issues){
 const resolved=resolveFabricKey(id),f=resolved?fabrics.get(resolved):null;
 if(!f){issues.push(issue('UNAPPROVED_MATERIAL',(roleNames[role]??role)+' kumaşı güncel kartelada bulunamadı.',{role,materialId:id??null},'blocked'));return null;}
 return {materialId:f.id,artCode:f.artCode,name:f.label,family:f.family,familyName:f.familyLabel,code:f.shortCode};
}
function config(settings,issues,needsMaterials){
 let vat=required(settings.vatPercent,'vatPercent',issues),fx=null;
 if(vat&&Number(settings.vatPercent)>100){issues.push(issue('INVALID_INPUT','KDV oranı 0–100 aralığında olmalı.',{field:'vatPercent'}));vat=null;}
 const mode='cut';
 if(parseDecimal(settings.usdTry)!==null)fx=required(settings.usdTry,'usdTry',issues,{},true);
 return {vatRate:vat?div(vat,rat(100n)):null,fx,mode};
}
function priceWithVat(net,vat){if(net===null||vat===null)return {netUSD:money(net),vatUSD:null,grossUSD:null};const n=asMoney(net),v=asMoney(mul(n,vat));return {netUSD:money(n),vatUSD:money(v),grossUSD:money(add(n,v))};}
function makeFabricRows(requirements,settings,vat,issues){
 const grouped=new Map();
 for(const requirement of requirements){
  const key=requirement.materialId+'|'+requirement.artCode;
  if(!grouped.has(key))grouped.set(key,{...requirement,roles:[],_meters:zero(),sources:[]});
  const row=grouped.get(key);row._meters=row._meters===null||requirement._meters===null?null:add(row._meters,requirement._meters);
  for(const r of requirement.roles??[requirement.role])if(!row.roles.includes(r))row.roles.push(r);
  row.sources.push(...(requirement.sources??[]));
 }
 return [...grouped.values()].map(row=>{
  const local=[],rate=required(settings.fabricRatesUSD[row.family]?.[settings.purchaseMode],'fabricRatesUSD.'+row.family+'.'+settings.purchaseMode,local,{materialId:row.materialId});
  if(row._meters===null)local.push(issue('MISSING_METERS',row.name+' için eksik modül metrajı var.',{materialId:row.materialId}));
  const net=rate&&row._meters!==null?asMoney(mul(row._meters,rate)):null,priced=priceWithVat(net,vat);issues.push(...local);
  const {role,_meters,...publicRow}=row;
  return {...publicRow,roles:row.roles,meters:meters(_meters),metersExact:_meters===null?null:_meters.n+'/'+_meters.d,cutRates:row.sources.map(s=>({moduleSku:s.moduleSku,moduleKey:s.moduleKey,...(s.partIndex!==undefined?{partIndex:s.partIndex,instanceId:s.instanceId}:{}),role:s.role,metersPerModule:s.perModuleMeters,moduleQuantity:s.quantity,totalMeters:s.meters,...(s.lineId!==undefined?{lineId:s.lineId}:{})})),rateUSD:rate?Number(rate.n)/Number(rate.d):null,purchaseMode:settings.purchaseMode,currency:'USD',taxBasis:'net',...priced,status:status(local),issues:local};
 });
}
function totalRows(modules,fabricRequirements,vatRate,fx,issues){
 const invalidPhysical=issues.some(i=>i.code.startsWith('MODULE_FABRIC_'));
 const currencyRows=(rows,key)=>invalidPhysical?null:sum(rows.map(x=>x[key]===null?null:fromMoney(x[key]))),moduleGross=currencyRows(modules,'moduleGrossTRY'),moduleNet=currencyRows(modules,'moduleNetTRY'),moduleVat=currencyRows(modules,'moduleVatTRY');
 const woodNet=invalidPhysical?null:sum(modules.map(x=>x.wood.netUSD===null?null:fromMoney(x.wood.netUSD))),woodVat=invalidPhysical?null:sum(modules.map(x=>x.wood.vatUSD===null?null:fromMoney(x.wood.vatUSD))),woodGross=invalidPhysical?null:sum(modules.map(x=>x.wood.grossUSD===null?null:fromMoney(x.wood.grossUSD)));
 const incompleteFabric=issues.some(i=>i.code.startsWith('MODULE_FABRIC_')||['UNAPPROVED_MATERIAL','MISSING_METERS'].includes(i.code)||String(i.field??'').startsWith('metersPerModule.'));
 const fabricNet=incompleteFabric?null:currencyRows(fabricRequirements,'netUSD'),fabricVat=incompleteFabric?null:currencyRows(fabricRequirements,'vatUSD'),fabricGross=incompleteFabric?null:currencyRows(fabricRequirements,'grossUSD');
 const netUSD=woodNet===null||fabricNet===null?null:add(woodNet,fabricNet),vatUSD=woodVat===null||fabricVat===null?null:add(woodVat,fabricVat),grossUSD=woodGross===null||fabricGross===null?null:add(woodGross,fabricGross);
 const heldOrUnknown=issues.some(i=>i.code!=='MISSING_FX'&&!(i.code==='MISSING_INPUT'&&i.field==='usdTry'));
 if(fx===null&&!issues.some(i=>i.field==='usdTry'))issues.push(issue('MISSING_FX','Günlük USD/TL kuru bekleniyor.',{field:'usdTry'}));
 let grossTRY=null,netTRY=null,vatTRY=null,usdGrossTRY=null;
 const canConvert=grossUSD!==null&&fx!==null;
 if(!heldOrUnknown&&canConvert&&moduleGross!==null&&moduleNet!==null&&netUSD!==null&&vatRate!==null){
  const convertedGross=fx?asMoney(mul(grossUSD,fx)):zero(),convertedNet=fx?asMoney(mul(netUSD,fx)):zero();
  usdGrossTRY=money(convertedGross);grossTRY=money(add(moduleGross,convertedGross));netTRY=money(add(moduleNet,convertedNet));vatTRY=money(add(moduleVat,rat(rounded(convertedGross)-rounded(convertedNet),100n)));
 }
 return {moduleGrossTRY:money(moduleGross),moduleNetTRY:money(moduleNet),moduleVatTRY:money(moduleVat),woodNetUSD:money(woodNet),woodVatUSD:money(woodVat),woodGrossUSD:money(woodGross),fabricNetUSD:money(fabricNet),fabricVatUSD:money(fabricVat),fabricGrossUSD:money(fabricGross),netUSD:money(netUSD),vatUSD:money(vatUSD),grossUSD:money(grossUSD),usdGrossTRY,netTRY,vatTRY,grossTRY};
}


/** Resolve against the shared runtime registry and the actual composition; never trust a caller's map alone. */
function physicalMaterialBinding(state,placement,variant,bom,issues){
 if(!state.moduleFabrics&&!state.moduleFabricSet)return null;
 try{
  const binding=resolveModuleFabrics(state);
  if(!binding)throw new Error('İki renkli modül kumaşları doğrulanamadı.');
  const expectedLayout=binding.layoutSKU??binding.variant?.layoutSKU;
  const identity=variant?.isCustom?variant.sourceVariantSku??variant.sku??variant.variantID:variant?.sku??variant?.variantID;
  if(identity&&identity!==binding.variant?.variantID)throw new Error('İki renkli kumaş ataması bu varyant kimliğine ait değil.');
  if(!expectedLayout||placement?.sku!==expectedLayout)throw new Error('İki renkli kumaş ataması bu yerleşim SKU’suna ait değil.');
  const expected=new Map();
  for(const part of binding.canonicalParts){
   const definition=defs.get(part.moduleKey);
   if(!definition||definition.kind!==part.kind)throw new Error('İki renkli modül listesinde bilinmeyen parça var.');
   expected.set(part.moduleKey,(expected.get(part.moduleKey)??0)+1);
  }
  if(expected.size!==bom.size||[...expected].some(([key,count])=>bom.get(key)?.perPlacementQuantity!==count))throw new Error('İki renkli kumaş ataması ile fiziksel modül adetleri eşleşmiyor.');
  const map=new Map(binding.assignments.map(a=>[a.partIndex,a]));
  return {...binding,byPart:map};
 }catch(error){
  issues.push(issue(error.code??'MODULE_FABRIC_BINDING_INVALID',error.message||'İki renkli modül kumaşları doğrulanamadı.',{},'blocked'));
  return false;
 }
}

export function calculateQuote({placement,variant,quantity=1,settings:inputSettings={}}={}){
 const settings=settingsWithDefaults(inputSettings),issues=[],rawState=variant?.state??variant??{},state={...rawState},hasSeat=Array.isArray(placement?.bom)&&placement.bom.some(r=>r.kind==='seat'||defs.get(r.moduleKey)?.kind==='seat'),cfg=config(settings,issues,hasSeat);
 const parsedQuantity=parseDecimal(quantity),qty=Number.isSafeInteger(parsedQuantity)&&parsedQuantity>0&&parsedQuantity<=1000000?parsedQuantity:null;
 if(qty===null)issues.push(issue('INVALID_QUANTITY','Ürün adedi pozitif tam sayı olmalı.',{field:'quantity'},'blocked'));
 const resolvedMaterials=hasSeat?{body:resolveMaterial(state.body,'body',issues),back:resolveMaterial(state.backFabric??state.body,'back',issues),accent:resolveMaterial(state.accent,'accent',issues)}:{body:null,back:null,accent:null};
 const base=state.base??variant?.base??null;
 if(!['oak','dark-oak','black-oak'].includes(base))issues.push(issue('UNKNOWN_WOOD','Ahşap rengini seç.',{field:'base',base},'blocked'));
 const bom=new Map();
 if(!Array.isArray(placement?.bom)||!placement.bom.length)issues.push(issue('MISSING_BOM','Modül listesi bulunamadı.',{},'blocked'));
 for(const line of placement?.bom??[]){
  const definition=defs.get(line.moduleKey)??bySku.get(line.moduleSku);
  if(!definition||line.moduleSku&&line.moduleSku!==definition.moduleSku||line.kind&&line.kind!==definition.kind){issues.push(issue('INVALID_BOM_MODULE','Modül kimliği listede eşleşmiyor.',{moduleKey:line.moduleKey,moduleSku:line.moduleSku},'blocked'));continue;}
  if(!Number.isSafeInteger(line.quantity)||line.quantity<1){issues.push(issue('INVALID_BOM_QUANTITY','Modül adedi pozitif tam sayı olmalı.',{moduleKey:definition.moduleKey},'blocked'));continue;}
  const old=bom.get(definition.moduleKey);if(old)old.perPlacementQuantity+=line.quantity;else bom.set(definition.moduleKey,{...definition,label:line.label??definition.label,perPlacementQuantity:line.quantity});
 }
 const materialBinding=physicalMaterialBinding(state,placement,variant,bom,issues);
 const physicalParts=materialBinding?materialBinding.canonicalParts.map(p=>({...bom.get(p.moduleKey),perPlacementQuantity:1,partIndex:p.partIndex,instanceId:materialBinding.geometryKey+':'+p.partIndex})):materialBinding===false?[]:[...bom.values()];
 const rawRequirements=[],modules=[];
 for(const part of physicalParts){
  const local=[],key=part.moduleKey,totalQuantity=qty===null?null:part.perPlacementQuantity*qty,count=totalQuantity===null?null:rat(BigInt(totalQuantity));
  const excluded=false,gross=part.kind==='table'?zero():required(settings.moduleGrossTRY[key],'moduleGrossTRY.'+key,local,{moduleKey:key});
  const unitGross=gross===null?null:asMoney(gross),unitNet=unitGross&&cfg.vatRate!==null?asMoney(div(unitGross,add(rat(1n),cfg.vatRate))):null;
  const moduleGross=unitGross&&count?mul(unitGross,count):null,moduleNet=unitNet&&count?mul(unitNet,count):null,moduleVat=moduleGross&&moduleNet?rat(moduleGross.n*moduleNet.d-moduleNet.n*moduleGross.d,moduleGross.d*moduleNet.d):null;
  const woodRate=required(settings.woodNetUSD[key]?.[base],'woodNetUSD.'+key+'.'+base,local,{moduleKey:key,base}),woodNet=woodRate&&count?asMoney(mul(woodRate,count)):null,wood=priceWithVat(woodNet,cfg.vatRate);
  const assignment=materialBinding?.byPart.get(part.partIndex),partMaterials=assignment?{body:resolveMaterial(assignment.body,'body',local),back:resolveMaterial(assignment.backFabric,'back',local),accent:resolveMaterial(assignment.accent,'accent',local)}:resolvedMaterials;
  const roleMeters={},fabricRoles=[];
  for(const role of roles){
   const perModule=part.kind==='table'?zero():required(settings.metersPerModule[key]?.[role],'metersPerModule.'+key+'.'+role,local,{moduleKey:key,role});
   const total=perModule&&count?mul(perModule,count):null;roleMeters[role]=meters(total);
   if(part.kind==='seat'&&partMaterials[role]){
    const material=partMaterials[role],requirement={...material,role,roles:[role],_meters:total,sources:[{moduleSku:part.moduleSku,moduleKey:key,...(assignment?{partIndex:part.partIndex,instanceId:part.instanceId}:{}),role,quantity:totalQuantity,perModuleMeters:meters(perModule),meters:meters(total)}]};
    fabricRoles.push({...material,role,perModuleMeters:meters(perModule),meters:meters(total)});if(total===null||total.n!==0n)rawRequirements.push(requirement);
   }
  }
  const row={...part,...(materialBinding?{materials:part.kind==='seat'?partMaterials:null}:{}),quantity:totalQuantity,totalQuantity,feet:MODULE_FEET[key]?{...MODULE_FEET[key]}:null,unitGrossTRY:money(unitGross),unitNetTRY:money(unitNet),moduleGrossTRY:money(moduleGross),moduleNetTRY:money(moduleNet),moduleVatTRY:money(moduleVat),grossTRY:money(moduleGross),netTRY:money(moduleNet),vatTRY:money(moduleVat),wood:{base,unitNetUSD:woodRate?Number(woodRate.n)/Number(woodRate.d):null,...wood,currency:'USD',taxBasis:'net'},meters:roleMeters,fabricRoles,excluded,status:status(local),issues:local};
  modules.push(row);issues.push(...local);
 }
 const fabricRequirements=makeFabricRows(rawRequirements,settings,cfg.vatRate,issues),totals=totalRows(modules,fabricRequirements,cfg.vatRate,cfg.fx,issues);
 return {version:217,status:status(issues),issues,currency:'TRY',quantity:qty,vatPercent:parseDecimal(settings.vatPercent),vatRate:cfg.vatRate?Number(cfg.vatRate.n)/Number(cfg.vatRate.d):null,usdTry:cfg.fx?Number(cfg.fx.n)/Number(cfg.fx.d):null,fxUSDTRY:cfg.fx?Number(cfg.fx.n)/Number(cfg.fx.d):null,fxQuote:settings.fxQuote?{...settings.fxQuote}:null,purchaseMode:cfg.mode,state,resolvedMaterials,...(materialBinding?{moduleMaterialMode:'per-module',moduleFabricBinding:{moduleFabricSet:materialBinding.moduleFabricSet,geometryKey:materialBinding.geometryKey,sourceGeometrySignature:materialBinding.sourceGeometrySignature,canonicalAssignmentDigest:materialBinding.canonicalAssignmentDigest,isCanonical:materialBinding.isCanonical,moduleFabrics:materialBinding.moduleFabrics,canonicalParts:materialBinding.canonicalParts,woodPartition:materialBinding.woodPartition},moduleMaterials:modules.filter(m=>m.kind==='seat').map(m=>({partIndex:m.partIndex,instanceId:m.instanceId,moduleSku:m.moduleSku,moduleKey:m.moduleKey,materials:m.materials}))}:{}),wood:{base},feet:null,modules,fabricRequirements,totals,roundingPolicy:'Module gross TRY is rounded to cents per unit; VAT is extracted per unit and multiplied by count. Net fabric USD is rounded per exact material aggregated in this quote/order; VAT is rounded per priced USD row. FX converts currency subtotals; TRY VAT is the reconciled gross-minus-net difference.',modulePriceBasis:'Fabric and wood excluded; VAT included. Standard own feet remain included.',woodPriceBasis:'Net USD; separately added.',fabricPriceBasis:'Net USD per metre; separately added.',wastePercent:0,surchargePercent:0};
}

export function calculateOrder({items=[],settings:inputSettings={}}={}){
 const settings=settingsWithDefaults(inputSettings),issues=[],seen=new Set(),lines=[];
 if(!Array.isArray(items)||!items.length)issues.push(issue('EMPTY_ORDER','Siparişe en az bir ürün ekle.',{},'blocked'));
 for(let i=0;i<(Array.isArray(items)?items.length:0);i++){
  const item=items[i],id=item?.id??String(i+1);if(seen.has(id)){issues.push(issue('DUPLICATE_LINE_ID','Sipariş satırı kimliği tekrar ediyor.',{id},'blocked'));continue;}seen.add(id);
  const quote=calculateQuote({...item,settings}),variant=item.variant??{},placement=item.placement??{},isCustom=variant.isCustom===true;
  lines.push({id,placement,variant,manualModuleSku:placement.manualModuleSku??null,quantity:quote.quantity,quote,placementSku:placement.sku??placement.layoutSKU??null,variantSku:isCustom?null:variant.sku??variant.variantID??null,sourceVariantSku:variant.sourceVariantSku??(isCustom?variant.sku??variant.variantID??null:null),isCustom,label:placement.label??placement.title??'',dimensions:placement.dimensions??null,state:quote.state,materials:quote.resolvedMaterials,...(quote.moduleMaterialMode?{moduleMaterialMode:quote.moduleMaterialMode,moduleFabricBinding:quote.moduleFabricBinding,moduleMaterials:quote.moduleMaterials}:{}),wood:quote.wood,feet:null,modules:quote.modules,totals:quote.totals,status:quote.status,issues:quote.issues});
  issues.push(...quote.issues.filter(x=>x.code!=='MISSING_FX').map(x=>({...x,lineId:id})));
 }
 const raw=[];
 for(const line of lines)for(const row of line.quote.fabricRequirements){const exact=row.metersExact?.split('/');raw.push({...row,_meters:exact?rat(BigInt(exact[0]),BigInt(exact[1])):null,sources:row.sources.map(x=>({...x,lineId:line.id}))});}
 // Order fabric is priced once per exact material/artCode, so repeated lines never duplicate setup or add waste.
 const pricingIssues=[],cfg=config(settings,pricingIssues,raw.length>0),fabricRequirements=makeFabricRows(raw,settings,cfg.vatRate,pricingIssues);
 const nonFabricIssues=issues.filter(x=>!String(x.field??'').startsWith('fabricRatesUSD.'));issues.length=0;issues.push(...nonFabricIssues,...pricingIssues);
 const totals=totalRows(lines.flatMap(l=>l.modules),fabricRequirements,cfg.vatRate,cfg.fx,issues);
 return {version:217,status:status(issues),issues,currency:'TRY',vatPercent:parseDecimal(settings.vatPercent),vatRate:cfg.vatRate?Number(cfg.vatRate.n)/Number(cfg.vatRate.d):null,usdTry:cfg.fx?Number(cfg.fx.n)/Number(cfg.fx.d):null,fxUSDTRY:cfg.fx?Number(cfg.fx.n)/Number(cfg.fx.d):null,fxQuote:settings.fxQuote?{...settings.fxQuote}:null,purchaseMode:cfg.mode,lines,fabricRequirements,totals,quantity:lines.reduce((n,l)=>n+(l.quantity??0),0),wastePercent:0,surchargePercent:0};
}
