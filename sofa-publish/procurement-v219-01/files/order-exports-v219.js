import {createFabricProcurementSnapshot,fabricPublicLine,fabricSupplierLine,fabricMetresLine} from './fabric-procurement-v219.js?v=219-01';
import {normalizeOrderImage} from './order-images-v219.js?v=219-01';
/** Pure, local order documents. Values are supplied by the pricing engine; no totals are recomputed here. */
const KINDS=new Set(['manufacturer','fabric']);
const NUMBER=new Intl.NumberFormat('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2});
const METRES=new Intl.NumberFormat('tr-TR',{minimumFractionDigits:0,maximumFractionDigits:3});
const FX_NUMBER=new Intl.NumberFormat('tr-TR',{minimumFractionDigits:4,maximumFractionDigits:6});
const TOTAL_KEYS=['moduleNetTRY','moduleVatTRY','moduleGrossTRY','woodNetUSD','woodVatUSD','woodGrossUSD','fabricNetUSD','fabricVatUSD','fabricGrossUSD','netUSD','vatUSD','grossUSD','usdGrossTRY','netTRY','vatTRY','grossTRY'];
const FAMILY_NAMES={'mora':'Durable Velvet','soft-touch':'Plush Vintage Chenille','veronza':'Micro Boucle','verona':'Micro Boucle','colormax':'Natural Melanj Boucle'};
const EMPTY='Belirtilmedi';
const vatText=vatRate=>vatRate===null?'KDV oranı eksik':`%${METRES.format(vatRate*100)}`;
const priceBasis=vatRate=>`Modül TL fiyatı KDV dahildir; kumaş ve ahşap hariçtir. Ahşap ayrı USD net, kumaş USD/metre net hesaplanır. ${vatRate===null?'KDV oranı eksiktir.':`USD kalemlerine ${vatText(vatRate)} KDV eklenir.`}`;
const text=value=>value==null?'':String(value);
const finite=value=>typeof value==='number'&&Number.isFinite(value)?value:null;
const safeNumber=value=>finite(value)===null?'Eksik':NUMBER.format(value);
const rateText=value=>finite(value)===null?'Eksik':FX_NUMBER.format(value);
const money=(value,currency)=>finite(value)===null?'Eksik':`${NUMBER.format(value)} ${currency==='TRY'?'TL':'USD'}`;
const metres=value=>finite(value)===null?'Eksik':`${METRES.format(value)} m`;
const esc=value=>text(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const display=value=>text(value).trim()||EMPTY;
const copy=value=>value==null?null:JSON.parse(JSON.stringify(value));
const publicFamily=value=>FAMILY_NAMES[text(value).toLocaleLowerCase('tr-TR')]||text(value);
const totals=value=>Object.fromEntries(TOTAL_KEYS.map(key=>[key,finite(value?.[key])]));
const issueList=value=>Array.isArray(value)?value.map(issue=>({code:text(issue?.code||'incomplete'),message:text(issue?.message||issue||'Hesaplama eksik.')})):[];
const dimensions=value=>{
 if(typeof value==='string')return value;
 if(!value||typeof value!=='object')return '';
 const values=['widthCm','depthCm','heightCm'].map(key=>finite(value[key]));
 return values.some(value=>value!==null)?`${value.approximate?'Yaklaşık ':''}${values.map(value=>value===null?'?':METRES.format(value)).join(' × ')} cm`:'';
};
function material(value){
 if(!value||typeof value!=='object')return {materialId:text(value),artCode:'',code:'',name:'',family:''};
 return {materialId:text(value.materialId??value.id??value.key),artCode:text(value.artCode),code:text(value.code??value.shortCode),name:text(value.name??value.label),family:publicFamily(value.familyName??value.familyLabel??value.series??value.family)};
}
const materialText=value=>[value.name,value.family,value.code&&`Renk ${value.code}`,value.artCode&&`Üretici kodu ${value.artCode}`].filter(Boolean).join(' · ')||EMPTY;
const roleLabel=value=>roleNames[value]||text(value);
function rolesText(roles){
 if(typeof roles==='string')return roleLabel(roles);
 if(Array.isArray(roles))return roles.map(role=>typeof role==='string'?roleLabel(role):[roleLabel(role?.role??role?.label),finite(role?.meters??role?.totalMeters)===null?'':metres(role.meters??role.totalMeters)].filter(Boolean).join(': ')).filter(Boolean).join(' / ');
 if(roles&&typeof roles==='object')return Object.entries(roles).map(([role,value])=>[roleLabel(role),typeof value==='number'?metres(value):Array.isArray(value)?rolesText(value):value&&typeof value==='object'?rolesText([{...value,role}]):''].filter(Boolean).join(': ')).join(' / ');
 return '';
}
function cutRatesText(rates){
 if(!Array.isArray(rates))return rolesText(rates);
 return rates.map(rate=>typeof rate==='object'&&rate?[rate.moduleSku,Number.isInteger(rate.partIndex)?'Parça '+(rate.partIndex+1):'',roleLabel(rate.role),finite(rate.metersPerModule)===null?'':`${METRES.format(rate.metersPerModule)} m/modül`,finite(rate.moduleQuantity)===null?'':`× ${METRES.format(rate.moduleQuantity)}`,finite(rate.totalMeters)===null?'':`= ${metres(rate.totalMeters)}`].filter(Boolean).join(' '):rolesText(rate)).join(' / ');
}
const woodText=wood=>typeof wood==='string'?wood:[wood?.name??wood?.label??({'oak':'Açık meşe · M01','dark-oak':'Koyu meşe · D01','black-oak':'Siyah ahşap · M08'}[wood?.base]),wood?.id??wood?.woodId,wood?.finish].filter(Boolean).join(' · ');
const feetText=feet=>typeof feet==='string'?feet:Array.isArray(feet)?feet.map(feetText).join(' / '):[feet?.label??feet?.name,feet?.finish,feet?.specification].filter(Boolean).join(' · ');
const feetDisplay=feet=>feetText(feet)||'Standart modül ayağı; ayrı teknik özellik belirtilmedi.';
const moduleFeetDisplay=module=>feetText(module.footSpec??module.feet??module.footFinish)||'Ayak teknik bilgisi belirtilmedi.';
const lineFeetDisplay=line=>feetText(line.feet)||(line.modules.some(module=>module.footSpec??module.feet??module.footFinish)?'Her modülün ayak bilgisi modül satırında gösterilir.':feetDisplay(null));
const roleNames={body:'Gövde / ana döşeme',back:'Büyük sırt minderleri',accent:'Küçük kırlentler'};
function fxQuoteSnapshot(value){
 if(!value||typeof value!=='object')return null;
 const source=typeof value.source==='object'?value.source?.name??value.source?.label??value.provider:value.source;
 return {source:text(source??value.sourceName??value.provider),sourceUrl:text(value.sourceUrl),provider:text(value.provider),rateType:text(value.rateType),date:text(value.date??value.rateDate??value.asOf),fetchedAt:text(value.fetchedAt),fromCache:value.fromCache===true,baseRate:finite(value.baseRate??value.referenceRate),bufferPercent:finite(value.bufferPercent??value.markupPercent),effectiveRate:finite(value.effectiveRate),status:text(value.status)};
}
function fxRows(snapshot){
 const quote=snapshot.fxQuote;
 return [['Kur kaynağı',quote?.source||'Belirtilmedi'],['Kur tarihi',quote?.date||'Belirtilmedi'],['Kur kaydı',!quote?'Bilgi yok':quote.status==='stale'?'Önceki geçerli kaynak kaydı (güncellenemedi)':quote.fromCache?'Kaydedilmiş geçerli kaynak kaydı':'Kaynak kaydı'],['Günlük referans USD / TL',rateText(quote?.baseRate)],['Kur payı',finite(quote?.bufferPercent)===null?'Eksik':`%${METRES.format(quote.bufferPercent)}`],['Paylı referans USD / TL',rateText(quote?.effectiveRate)],['Hesapta uygulanan USD / TL',rateText(snapshot.fxUSDTRY)]];
}
const manualHeading=line=>`Modül siparişi · ${line.manualModuleSku}`;
const lineHeading=line=>line.isManualModule?manualHeading(line):display(line.label);
const lineIdentity=line=>line.isManualModule?display(line.label):`${display(line.placementSku)} · ${line.isCustom?'Özel konfigürasyon':display(line.variantSku)}${line.isCustom&&line.sourceVariantSku?' · Kaynak '+line.sourceVariantSku:''}`;

/** JSON-safe, explicit document snapshot; the source order and metadata are never mutated. */
export function createOrderExportSnapshot({order,metadata={},kind='manufacturer',pageURL}={}){
 if(!KINDS.has(kind))throw new TypeError('Sipariş çıktı türü geçersiz.');
 if(kind==='fabric')return createFabricProcurementSnapshot({order,metadata});
 if(!order||typeof order!=='object'||!Array.isArray(order.lines))throw new TypeError('Hesaplanmış sipariş satırları gerekli.');
 const issues=issueList(order.issues),lines=order.lines.map((line,index)=>{
  const quote=line.quote??{},resolved=line.materials??line.resolvedMaterials??line.resolved?.materials??quote.resolvedMaterials??quote.materials??{};
  const state=line.state??line.runtimeState??line.variant?.state??{};
  const image=normalizeOrderImage(line.image,pageURL),placementSku=line.placementSku??line.placementSKU??line.placement?.sku,sourceVariantSku=line.sourceVariantSku??line.variant?.sourceVariantSku??line.variantSku??line.variantSKU??line.variant?.sku;
  const verifiedImage=image&&image.layoutSku===placementSku&&image.variantSku===sourceVariantSku?image:null;
  const rawManualSku=line.manualModuleSku??line.placement?.manualModuleSku,manualModuleSku=/^SOM-M\d{3,}$/.test(rawManualSku??'')?rawManualSku:null,isManualModule=manualModuleSku!==null;
  return {image:verifiedImage,lineId:text(line.id??line.lineId??index+1),quantity:finite(line.quantity),manualModuleSku,isManualModule,placementSku:isManualModule?null:text(line.placementSku??line.placementSKU??line.placement?.sku),variantSku:isManualModule?null:text(line.variantSku??line.variantSKU??line.variant?.sku),sourceVariantSku:isManualModule?null:text(line.sourceVariantSku??line.variant?.sourceVariantSku),isCustom:line.isCustom===true||line.variant?.isCustom===true,label:text(line.label??line.placement?.label),dimensions:dimensions(line.dimensions??line.placement?.dimensions),materials:{body:material(resolved.body??line.body),back:material(resolved.back??resolved.backFabric??line.backFabric),accent:material(resolved.accent??line.accent)},...(line.moduleMaterialMode==='per-module'||quote.moduleMaterialMode==='per-module'?{moduleMaterialMode:'per-module',moduleFabricBinding:copy(line.moduleFabricBinding??quote.moduleFabricBinding),moduleMaterials:copy(line.moduleMaterials??quote.moduleMaterials??[])}:{}),wood:copy(line.wood??line.resolved?.wood??quote.wood),feet:copy(line.feet??line.footFinish??line.resolved?.feet??quote.feet),specifications:copy(line.specifications??line.specs??quote.specifications),configuration:copy(state),modules:copy(line.modules??quote.modules??[]),totals:totals(line.totals??quote.totals),status:text(line.status??quote.status??'pending'),issues:issueList(line.issues??quote.issues)};
 });
 for(const line of lines)for(const issue of line.issues)if(!issues.some(old=>old.code===issue.code&&old.message===issue.message))issues.push({...issue,lineId:line.lineId});
 if(!lines.length)issues.push({code:'empty-order',message:'Siparişe henüz ürün eklenmedi.'});
 const isDraft=order.status!=='ready'||lines.some(line=>line.status!=='ready')||issues.length>0;
 const moduleIds=new Map(lines.flatMap(line=>line.modules).map(module=>[module.moduleKey,module.moduleSku]));
 const fabricRequirements=(order.fabricRequirements??[]).map(row=>{
  const rawCutRates=row.cutRates??row.cutRate??row.sources??null;
  const cutRates=Array.isArray(rawCutRates)?rawCutRates.map(rate=>typeof rate==='object'&&rate?{...copy(rate),moduleSku:rate.moduleSku??moduleIds.get(rate.moduleKey)??rate.moduleKey,metersPerModule:finite(rate.metersPerModule??rate.perModuleMeters),moduleQuantity:finite(rate.moduleQuantity??rate.quantity),totalMeters:finite(rate.totalMeters??rate.meters)}:rate):copy(rawCutRates);
  return {...material(row),meters:finite(row.meters),roles:copy(row.roles??[]),rateUSD:finite(row.rateUSD),netUSD:finite(row.netUSD),vatUSD:finite(row.vatUSD),grossUSD:finite(row.grossUSD),cutRates,lineIds:copy(row.lineIds??row.sources??[])};
 });
 const header=Object.fromEntries(['orderNo','customer','reference','dueDate','notes'].map(key=>[key,text(metadata[key])]));
 const documentTotals=totals(order.totals),vatPercent=finite(order.vatPercent??order.settings?.vatPercent),rawVat=finite(order.vatRate??order.settings?.vatRate);
 const vatRate=rawVat!==null&&rawVat>=0&&rawVat<=1?rawVat:vatPercent!==null&&vatPercent>=0&&vatPercent<=100?vatPercent/100:null;
 if(kind==='fabric')for(const key of Object.keys(documentTotals))if(!['fabricNetUSD','fabricVatUSD','fabricGrossUSD'].includes(key))delete documentTotals[key];
 return {schemaVersion:219,documentKind:kind,title:kind==='fabric'?'Kumaş tedarik siparişi':lines.length&&lines.every(line=>line.isManualModule)?'Modül siparişi':'Üretici sipariş formu',status:isDraft?'draft':'ready',statusLabel:isDraft?'TASLAK':'HESAPLANDI',priceBasis:kind==='manufacturer'?priceBasis(vatRate):`Kumaş fiyatları USD/metre net. ${vatRate===null?'KDV oranı eksiktir.':vatText(vatRate)+' KDV ayrıca eklenir.'}`,engineStatus:text(order.status||'pending'),metadata:header,vatRate,fxQuote:fxQuoteSnapshot(order.fxQuote??order.settings?.fxQuote),fxUSDTRY:finite(order.usdTry??order.fxUSDTRY??order.fxRate??order.settings?.usdTry??order.settings?.fxUSDTRY??order.settings?.fxRate),issues,lines:kind==='manufacturer'?lines:lines.map(({lineId,quantity,manualModuleSku,isManualModule,placementSku,variantSku,sourceVariantSku,isCustom,materials,moduleMaterialMode,moduleMaterials,status,issues})=>({lineId,quantity,manualModuleSku,isManualModule,placementSku,variantSku,sourceVariantSku,isCustom,materials,...(moduleMaterialMode?{moduleMaterialMode,moduleMaterials}:{}),status,issues})),fabricRequirements,totals:documentTotals};
}

function summaryRows(snapshot){
 const t=snapshot.totals;
 if(snapshot.documentKind==='fabric')return [['Kumaş net',money(t.fabricNetUSD,'USD')],['Kumaş KDV',money(t.fabricVatUSD,'USD')],['Kumaş KDV dahil',money(t.fabricGrossUSD,'USD')]];
 return [['Modüller net',money(t.moduleNetTRY,'TRY')],['Modül KDV',money(t.moduleVatTRY,'TRY')],['Modüller KDV dahil',money(t.moduleGrossTRY,'TRY')],['Ahşap net',money(t.woodNetUSD,'USD')],['Ahşap KDV',money(t.woodVatUSD,'USD')],['Ahşap KDV dahil',money(t.woodGrossUSD,'USD')],['Kumaş net',money(t.fabricNetUSD,'USD')],['Kumaş KDV',money(t.fabricVatUSD,'USD')],['Kumaş KDV dahil',money(t.fabricGrossUSD,'USD')],['USD kalemleri net',money(t.netUSD,'USD')],['USD kalemleri KDV',money(t.vatUSD,'USD')],['USD kalemleri KDV dahil',money(t.grossUSD,'USD')],['USD / TL kuru',snapshot.fxUSDTRY===null?'Girilmedi':rateText(snapshot.fxUSDTRY)],['Genel net',money(t.netTRY,'TRY')],['Genel KDV',money(t.vatTRY,'TRY')],['Genel toplam (KDV dahil)',money(t.grossTRY,'TRY')]];
}
const tableHTML=(headers,rows)=>`<div class="table-wrap"><table><thead><tr>${headers.map(header=>`<th>${esc(header)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(cell=>`<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const metadataRows=s=>[['Sipariş no',display(s.metadata.orderNo)],['Müşteri',display(s.metadata.customer)],['Referans',display(s.metadata.reference)],['Termin',display(s.metadata.dueDate)]];
const moduleRows=line=>line.modules.map(row=>[display(row.moduleSku??row.sku),(Number.isInteger(row.partIndex)?'Parça '+(row.partIndex+1)+' · ':'')+display(row.label??row.name??row.moduleKey),safeNumber(row.perPlacementQuantity),safeNumber(row.quantity),money(row.unitNetTRY??row.unitPriceNetTRY,'TRY'),money(row.moduleNetTRY??row.netTRY??row.lineNetTRY,'TRY'),money(row.moduleVatTRY??row.vatTRY??row.lineVatTRY,'TRY'),money(row.moduleGrossTRY??row.grossTRY??row.lineGrossTRY,'TRY'),money(row.wood?.netUSD,'USD')]);
const moduleMaterialRows=line=>line.modules.filter(row=>row.kind==='seat').map(row=>['Parça '+(row.partIndex+1),row.moduleSku,materialText(material(row.materials?.body)),materialText(material(row.materials?.back)),materialText(material(row.materials?.accent))]);
const materialSectionHTML=line=>line.moduleMaterialMode==='per-module'?'<p>Kumaşlar fiziksel modül sırasına göre uygulanır. Parça numaraları ahşap sehpaları da içeren yerleşim sırasına aittir.</p>'+tableHTML(['Parça','Modül SKU','Gövde kumaşı','Sırt minderi kumaşı','Kırlent kumaşı'],moduleMaterialRows(line)):tableHTML(['Malzeme rolü','Seçilen malzeme'],Object.entries(roleNames).map(([key,label])=>[label,materialText(line.materials[key])]));
const fabricRows=s=>s.fabricRequirements.map(row=>[materialText(row),metres(row.meters),rolesText(row.roles),money(row.rateUSD,'USD'),money(row.netUSD,'USD'),money(row.vatUSD,'USD'),money(row.grossUSD,'USD')]);
const fabricCutRows=s=>s.fabricRequirements.flatMap(row=>Array.isArray(row.cutRates)?row.cutRates.map(rate=>[[row.name,row.artCode&&`Üretici kodu ${row.artCode}`].filter(Boolean).join(' · '),display(rate.moduleSku??rate.moduleKey),Number.isInteger(rate.partIndex)?String(rate.partIndex+1):'—',roleLabel(rate.role),finite(rate.metersPerModule)===null?'Eksik':`${METRES.format(rate.metersPerModule)} m/modül`,finite(rate.moduleQuantity)===null?'Eksik':METRES.format(rate.moduleQuantity),metres(rate.totalMeters),text(rate.lineId)]):[]);

/** Escaped print HTML with identity-matched original layout images; no scripts or forms. */
export function renderOrderHTML(options){
 if(options?.kind==='fabric')return renderFabricHTML(options);
 const s=createOrderExportSnapshot(options),warnings=s.issues.map(issue=>`<li>${esc(issue.message)}</li>`).join('');
 const body=s.documentKind==='manufacturer'?s.lines.map((line,index)=>`<section class="order-line"><h2>${index+1}. ${esc(lineHeading(line))}</h2><p class="identity">${esc(lineIdentity(line))} · ${esc(safeNumber(line.quantity))} adet${line.dimensions?` · ${esc(line.dimensions)}`:''}</p>${line.image?`<figure class="layout-image"><img src="${esc(line.image.embeddedSrc??line.image.src)}" alt="${esc(line.image.alt)}"><figcaption>${esc(line.image.caption)}</figcaption></figure>`:line.isManualModule?'':`<p>Yerleşim görseli bulunamadı · ${esc(line.placementSku)}</p>`}${materialSectionHTML(line)}<p><strong>Ahşap:</strong> ${esc(display(woodText(line.wood)))}</p>${line.specifications?`<p><strong>Teknik not:</strong> ${esc(typeof line.specifications==='string'?line.specifications:JSON.stringify(line.specifications))}</p>`:''}${tableHTML(['Modül SKU','Modül','Birim üründe adet','Siparişte adet','Birim net TL','Net TL','KDV TL','KDV dahil TL','Ahşap net USD'],moduleRows(line))}</section>`).join(''):`<section><h2>Kumaş listesi</h2><p>Aynı malzeme kimliği, farklı döşeme rolleri ve sipariş satırlarında birleştirilir. Malzeme kimliği ve üretici kodu birlikte kontrol edilir.</p>${tableHTML(['Malzeme / üretici kodu','Toplam metraj','Roller','Net USD/m','Net USD','KDV USD','KDV dahil USD'],fabricRows(s))}${fabricCutRows(s).length?`<h2>Modül ve döşeme rolüne göre metraj</h2>${tableHTML(['Kumaş','Modül SKU','Parça','Döşeme rolü','Modül başına','Modül adedi','Toplam metraj','Sipariş satırı'],fabricCutRows(s))}`:'<p>Modül başına metraj dökümü belirtilmedi.</p>'}</section>`;
 return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(s.title)} · ${esc(display(s.metadata.orderNo))}</title><style>*{box-sizing:border-box}body{font:13px/1.55 system-ui,sans-serif;color:#273329;margin:0;background:#fff}.document{max-width:1120px;margin:32px auto;padding:0 28px}header{border-bottom:2px solid #5d6f4a;padding-bottom:20px}h1{font-size:27px;margin:0 0 12px}h2{font-size:18px;margin:24px 0 8px}.status{display:inline-block;font-weight:750;letter-spacing:.08em;border:1px solid #657453;padding:5px 10px}.draft{color:#7a4914;border-color:#b18c57;background:#fff8ed}.metadata{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 24px;margin:18px 0}.metadata div{overflow-wrap:anywhere}.note{white-space:pre-wrap;overflow-wrap:anywhere}.warning{padding:14px 18px;border:1px solid #d0b993;background:#fff8ed;margin:18px 0}.warning p{margin:0}.warning ul{margin-bottom:0}.order-line{margin:26px 0;break-inside:avoid}.identity{color:#53614d}.layout-image{margin:18px 0}.layout-image img{display:block;max-width:100%;width:560px;max-height:300px;object-fit:contain;object-position:left center}.layout-image figcaption{color:#53614d;font-size:11px;margin-top:5px}.table-wrap{overflow-x:auto}table{width:100%;border-collapse:collapse;margin:14px 0;font-size:12px}th,td{padding:9px 7px;border-bottom:1px solid #d7ddd1;text-align:left;vertical-align:top;overflow-wrap:anywhere}th{background:#f4f6ef;font-weight:650}.totals{max-width:530px;margin:26px 0 26px auto}.totals td:last-child{text-align:right;white-space:nowrap}.totals tr:last-child{font-weight:750}footer{border-top:1px solid #d7ddd1;margin-top:28px;padding-top:14px;color:#596354;font-size:12px}@media(max-width:600px){.document{margin:20px auto;padding:0 16px}.metadata{grid-template-columns:1fr}h1{font-size:23px}table{min-width:620px}.totals table{min-width:0}}@page{size:A4 landscape;margin:12mm}@media print{body{font-size:11px}.document{margin:0;padding:0;max-width:none}.table-wrap{overflow:visible}table{font-size:10px;min-width:0!important}thead{display:table-header-group}tr{break-inside:avoid}h2{break-after:avoid}.order-line{break-inside:auto}.warning{background:#fff}.metadata{grid-template-columns:repeat(2,minmax(0,1fr))}footer{font-size:10px}}</style></head><body><main class="document"><header><h1>${esc(s.title)}</h1><span class="status${s.status==='draft'?' draft':''}">${s.statusLabel}</span><div class="metadata">${metadataRows(s).map(([key,value])=>`<div><strong>${esc(key)}:</strong> ${esc(value)}</div>`).join('')}</div>${s.metadata.notes?`<p class="note"><strong>Not:</strong> ${esc(s.metadata.notes)}</p>`:''}</header><p>${esc(s.priceBasis)}</p><section class="fx-reference"><h2>Kur bilgisi</h2>${tableHTML(['Bilgi','Değer'],fxRows(s))}</section>${s.status==='draft'?`<aside class="warning"><p><strong>TASLAK — eksik veya bekleyen hesaplamalar var.</strong> Eksik alanlar sıfır kabul edilmez; bu belge tamamlanmış sipariş onayı değildir.</p>${warnings?`<ul>${warnings}</ul>`:'<p>Hesaplama tamamlanmadı.</p>'}</aside>`:''}${body}<section class="totals"><h2>${s.documentKind==='fabric'?'Kumaş toplamları':'Sipariş toplamları'}</h2>${tableHTML(['Kalem','Tutar'],summaryRows(s))}</section><footer>KDV: ${esc(vatText(s.vatRate))}. Bu belge tarayıcıda hazırlandı; üreticiye veya tedarikçiye gönderilmedi. Döşeme, sırt minderi ve kırlent atamaları ayrı rollerdir.</footer></main></body></html>`;
}

// Protect text cells beginning with spreadsheet operators, including after whitespace/control characters.
export function escapeOrderCSVCell(value){
 let cell=text(value);
 if(/^[\s\u0000-\u001f\u007f-\u009f\ufeff]*[=+\-@]/u.test(cell))cell="'"+cell;
 return '"'+cell.replace(/"/g,'""')+'"';
}
/** UTF-8 BOM + semicolon CSV; each document has a consistent rectangular table. */
export function renderOrderCSV(options){
 if(options?.kind==='fabric')return renderFabricCSV(options);
 const s=createOrderExportSnapshot(options),common=['Kayıt','Durum','Sipariş no','Müşteri','Referans','Termin','Notlar','Fiyat esası','KDV oranı','Kur kaynağı','Kur tarihi','Referans USD/TL','Kur payı (%)','Paylı referans USD/TL','Uygulanan USD/TL'],prefix=type=>[type,s.statusLabel,s.metadata.orderNo,s.metadata.customer,s.metadata.reference,s.metadata.dueDate,s.metadata.notes,s.priceBasis,vatText(s.vatRate),s.fxQuote?.source||'',s.fxQuote?.date||'',rateText(s.fxQuote?.baseRate),safeNumber(s.fxQuote?.bufferPercent),rateText(s.fxQuote?.effectiveRate),rateText(s.fxUSDTRY)];
 const detail=s.documentKind==='fabric'?['Malzeme ID','Renk adı','Seri','Renk kodu','Üretici kodu','Toplam metre','Roller','Modül başına metraj dökümü','Net USD/m','Net USD','KDV USD','KDV dahil USD']:['Sipariş satırı','Sipariş türü','Manuel modül SKU','Yerleşim SKU','Varyant SKU','Kaynak varyant SKU','Özel konfigürasyon','Ürün','Ürün adedi','Ölçüler','Modül SKU','Parça','Modül','Birim üründe adet','Siparişte adet','Birim net TL','Modül net TL','Modül KDV TL','Modül KDV dahil TL',...['Gövde','Sırt minderi','Kırlent'].flatMap(role=>[role+' ID',role+' adı',role+' seri',role+' üretici kodu']),'Ahşap','Yerleşim görseli'];
 const headers=[...common,...detail,'Toplam kalemi','Toplam tutarı','Uyarı'],rows=[];
 if(s.documentKind==='fabric')for(const row of s.fabricRequirements)rows.push([...prefix('Kumaş'),row.materialId,row.name,row.family,row.code,row.artCode,finite(row.meters)===null?'Eksik':METRES.format(row.meters),rolesText(row.roles),cutRatesText(row.cutRates),safeNumber(row.rateUSD),safeNumber(row.netUSD),safeNumber(row.vatUSD),safeNumber(row.grossUSD),'','','']);
 else for(const line of s.lines)for(const module of line.modules.length?line.modules:[{}])rows.push([...prefix('Modül'),line.lineId,line.isManualModule?'Modül siparişi':'Yerleşim siparişi',line.manualModuleSku,line.placementSku,line.variantSku,line.sourceVariantSku,line.isCustom?'Evet':'Hayır',line.label,safeNumber(line.quantity),line.dimensions,display(module.moduleSku??module.sku),Number.isInteger(module.partIndex)?String(module.partIndex+1):'',display(module.label??module.name??module.moduleKey),safeNumber(module.perPlacementQuantity),safeNumber(module.quantity),safeNumber(module.unitNetTRY??module.unitPriceNetTRY),safeNumber(module.moduleNetTRY??module.netTRY??module.lineNetTRY),safeNumber(module.moduleVatTRY??module.vatTRY??module.lineVatTRY),safeNumber(module.moduleGrossTRY??module.grossTRY??module.lineGrossTRY),...['body','back','accent'].flatMap(role=>{const m=Object.hasOwn(module,'materials')?material(module.materials?.[role]):line.materials[role];return [m.materialId,m.name,m.family,m.artCode];}),woodText(line.wood),line.image?.src??'','','','']);
 for(const [label,value]of summaryRows(s))rows.push([...prefix('Toplam'),...Array(detail.length).fill(''),label,value,'']);
 for(const issue of s.issues)rows.push([...prefix('Uyarı'),...Array(detail.length).fill(''),'','',issue.message]);
 if(!rows.length)rows.push([...prefix('Boş'),...Array(detail.length+3).fill('')]);
 return '\ufeff'+[headers,...rows].map(row=>row.map(escapeOrderCSVCell).join(';')).join('\r\n')+'\r\n';
}

export function renderOrderJSON(options){return JSON.stringify(createOrderExportSnapshot(options),null,2)+'\n';}

/** Plain text suitable for a local clipboard or .txt download; this function never accesses the clipboard. */
export function renderOrderText(options){
 if(options?.kind==='fabric')return renderFabricText(options);
 const s=createOrderExportSnapshot(options),out=[s.title.toLocaleUpperCase('tr-TR'),s.statusLabel,...metadataRows(s).map(([key,value])=>`${key}: ${value}`),s.priceBasis,...fxRows(s).map(([key,value])=>`${key}: ${value}`)];
 if(s.metadata.notes)out.push(`Not: ${s.metadata.notes}`);
 if(s.status==='draft')out.push('TASLAK — hesaplama tamamlanmadı. Eksik alanlar sıfır kabul edilmez.',...s.issues.map(issue=>`• ${issue.message}`));
 if(s.documentKind==='fabric')for(const row of s.fabricRequirements)out.push('',materialText(row),`Toplam: ${metres(row.meters)} · Roller: ${rolesText(row.roles)||EMPTY} · Modül başına metraj dökümü: ${cutRatesText(row.cutRates)||EMPTY}`,`Net birim: ${money(row.rateUSD,'USD')}/m · Net: ${money(row.netUSD,'USD')} · KDV: ${money(row.vatUSD,'USD')} · KDV dahil: ${money(row.grossUSD,'USD')}`);
 else for(const [index,line]of s.lines.entries())out.push('',`${index+1}. ${lineHeading(line)} · ${lineIdentity(line)} · ${safeNumber(line.quantity)} adet`,line.dimensions,...(line.moduleMaterialMode==='per-module'?['Kumaşlar modül bazında:',...moduleMaterialRows(line).map(row=>row[0]+' · '+row[1]+' · Gövde: '+row[2]+' · Sırt: '+row[3]+' · Kırlent: '+row[4])]:Object.entries(roleNames).map(([key,label])=>`${label}: ${materialText(line.materials[key])}`)),`Ahşap: ${display(woodText(line.wood))}`,...(line.image?[`Yerleşim görseli: ${line.image.src}`]:[]),...moduleRows(line).map(row=>`${row[0]} · ${row[1]} · Birim üründe ${row[2]}, siparişte ${row[3]} · Birim net ${row[4]} · Net ${row[5]} · KDV ${row[6]} · KDV dahil ${row[7]} · Ahşap net ${row[8]}`));
 out.push('',...summaryRows(s).map(([label,value])=>`${label}: ${value}`),`KDV: ${vatText(s.vatRate)}`,'Tarayıcıda hazırlandı; herhangi bir yere gönderilmedi.');
 return out.filter((value,index)=>value!==''||out[index-1]!=='').join('\n')+'\n';
}


function fabricHeader(s){return Object.entries({orderNo:'Sipariş no',customer:'Müşteri',reference:'Referans',dueDate:'Termin'}).filter(([key])=>s.metadata[key]).map(([key,label])=>[label,s.metadata[key]]);}
function renderFabricHTML(options){
 const s=createFabricProcurementSnapshot(options);
 const cards=s.fabricRequirements.map(row=>`<article class="fabric"><h2>${esc(fabricPublicLine(row))}</h2><p>${esc(fabricSupplierLine(row))}</p><p class="metres">${esc(fabricMetresLine(row))}</p></article>`).join('');
 return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(s.title)}</title><style>*{box-sizing:border-box}body{margin:0;background:#fff;color:#293429;font:15px/1.6 system-ui,sans-serif}main{max-width:900px;padding:36px 28px;margin:auto}header{border-bottom:1px solid #cdd5c5;padding-bottom:20px}h1{font-size:26px;line-height:1.2;margin:0 0 16px}h2{font-size:17px;line-height:1.4;margin:0 0 5px}.fabric{padding:20px 0;border-bottom:1px solid #dce1d5;break-inside:avoid}.fabric p{margin:3px 0}.metres{font-weight:650}.metadata p{margin:2px 0;color:#56614f}.notes{white-space:pre-wrap;overflow-wrap:anywhere}.warning{padding:12px;background:#fff5e9}footer{margin-top:24px;font-size:12px;color:#56614f}@page{size:A4 portrait;margin:16mm}@media print{main{padding:0;max-width:none}body{font-size:11pt}.fabric{padding:14px 0}}</style></head><body><main><header><h1>${esc(s.title)}</h1><div class="metadata">${fabricHeader(s).map(([k,v])=>`<p>${esc(k)}: ${esc(v)}</p>`).join('')}</div></header>${s.issues.length?`<div class="warning">TASLAK${s.issues.map(i=>`<p>${esc(i.message)}</p>`).join('')}</div>`:''}${cards}${s.metadata.notes?`<p class="notes">Not: ${esc(s.metadata.notes)}</p>`:''}<footer>Tarayıcıda hazırlandı; herhangi bir yere gönderilmedi.</footer></main></body></html>`;
}
function renderFabricCSV(options){
 const s=createFabricProcurementSnapshot(options),rows=[['Kumaş','Seri','Renk','Üretici','Üretici kodu','Metraj (m)','Durum','Sipariş no','Müşteri','Referans','Termin','Notlar'],...s.fabricRequirements.map(r=>[r.name,r.series,r.colorCode,r.supplier,r.artCode||'Tam kod bekleniyor',r.procurementMeters??'Eksik',s.statusLabel,s.metadata.orderNo,s.metadata.customer,s.metadata.reference,s.metadata.dueDate,s.metadata.notes])];
 return '\ufeff'+rows.map(row=>row.map(escapeOrderCSVCell).join(';')).join('\r\n')+'\r\n';
}
function renderFabricText(options){
 const s=createFabricProcurementSnapshot(options),out=[s.title.toLocaleUpperCase('tr-TR'),...fabricHeader(s).map(([k,v])=>k+': '+v)];
 if(s.issues.length)out.push('TASLAK',...s.issues.map(i=>i.message));
 for(const row of s.fabricRequirements)out.push('',fabricPublicLine(row),fabricSupplierLine(row),fabricMetresLine(row));
 if(s.metadata.notes)out.push('','Not: '+s.metadata.notes);
 return out.join('\n')+'\n';
}
