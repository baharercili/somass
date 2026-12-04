import {FABRIC_BY_KEY,resolveFabricKey} from './approved-fabrics.js?v=210-01';

const SERIES={mora:'Durable Velvet','soft-touch':'Plush Vintage Chenille',veronza:'Micro Boucle',verona:'Micro Boucle',colormax:'Natural Melanj Boucle'};
const SUPPLIER={mora:'MORA','soft-touch':'SOFT TOUCH',veronza:'VERONZA',verona:'VERONZA',colormax:'COLORMAX'};
const gcd=(a,b)=>b?gcd(b,a%b):a;
const fraction=(n,d)=>{if(n<0n||d<=0n)return null;const g=gcd(n,d);return {n:n/g,d:d/g};};
function exact(value){
  if(typeof value==='string'&&/^\d+\/[1-9]\d*$/.test(value)){const[n,d]=value.split('/');return fraction(BigInt(n),BigInt(d));}
  if(typeof value!=='number'||!Number.isFinite(value)||value<0)return null;
  const m=String(value).match(/^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i);if(!m)return null;
  const digits=m[2]||'',power=Number(m[3]||0)-digits.length;
  return power>=0?fraction(BigInt(m[1]+digits)*10n**BigInt(power),1n):fraction(BigInt(m[1]+digits),10n**BigInt(-power));
}
const sum=(a,b)=>a&&b?fraction(a.n*b.d+b.n*a.d,a.d*b.d):null;
export function procurementMetres(value,metersExact){
  const r=exact(metersExact)??exact(value);if(!r)return null;
  const n=(r.n+r.d-1n)/r.d;return n<=BigInt(Number.MAX_SAFE_INTEGER)?Number(n):null;
}

/** Group supplier fabrics first; round only the resulting procurement length. */
export function groupFabricProcurement(requirements=[]){
  const rows=new Map();
  for(const source of requirements){
    const key=resolveFabricKey(source.materialId??source.id??source.key),fabric=FABRIC_BY_KEY[key]||{};
    const family=fabric.family??source.supplierFamily??source.family??'',supplier=SUPPLIER[family]||source.supplier||'';
    const artCode=String(source.artCode??fabric.artCode??'').trim(),identity=artCode?supplier+'|'+artCode:'missing|'+String(key??source.materialId??source.id??rows.size);
    const amount=exact(source.metersExact)??exact(source.meters),previous=rows.get(identity);
    if(previous){previous.amount=sum(previous.amount,amount);continue;}
    rows.set(identity,{materialId:key??source.materialId??'',name:String(fabric.label??source.name??''),series:String(fabric.familyLabel??source.familyName??SERIES[family]??family),
      colorCode:String(fabric.shortCode??source.code??source.shortCode??''),supplier,artCode,amount});
  }
  return [...rows.values()].map(({amount,...row})=>({...row,metersExact:amount?amount.n+'/'+amount.d:null,
    exactMeters:amount?Number(amount.n)/Number(amount.d):null,
    procurementMeters:amount?Number((amount.n+amount.d-1n)/amount.d):null}));
}

/** A supplier-facing document deliberately contains no price, tax or FX data. */
export function createFabricProcurementSnapshot({order,metadata={}}={}){
  if(!order||!Array.isArray(order.lines))throw new TypeError('Hesaplanmış sipariş satırları gerekli.');
  const fabrics=groupFabricProcurement(order.fabricRequirements??[]).map(({metersExact,exactMeters,...row})=>row);
  const procurementCodes=new Set(['ORDER_SOURCE_MISSING','DUPLICATE_LINE_ID','EMPTY_ORDER','INVALID_BOM_MODULE','INVALID_BOM_QUANTITY','INVALID_QUANTITY','MISSING_BOM','MISSING_METERS','UNAPPROVED_MATERIAL']);
  const issues=(order.issues??[]).filter(issue=>procurementCodes.has(issue.code)||String(issue.code).startsWith('MODULE_FABRIC_')||String(issue.field??'').startsWith('metersPerModule.')).map(issue=>({code:String(issue.code),message:String(issue.message??'Sipariş kumaş bilgisi eksik.')}));
  if(!fabrics.length)issues.push({code:'empty-fabric-order',message:'Siparişe henüz kumaş eklenmedi.'});
  for(const f of fabrics){if(f.procurementMeters===null)issues.push({code:'missing-metres',message:f.name+' için metraj eksik.'});if(!f.supplier||!f.artCode)issues.push({code:'missing-supplier-code',message:f.name+' için üretici kodu eksik.'});}
  const header=Object.fromEntries(['orderNo','customer','reference','dueDate','notes'].map(key=>[key,String(metadata[key]??'')]));
  return{schemaVersion:219,documentKind:'fabric',title:'Kumaş tedarik siparişi',status:issues.length?'draft':'ready',statusLabel:issues.length?'TASLAK':'HAZIR',metadata:header,fabricRequirements:fabrics,issues};
}

export const fabricPublicLine=row=>[row.name,row.series,row.colorCode&&'Renk '+row.colorCode].filter(Boolean).join(' · ');
export const fabricSupplierLine=row=>['Üretici kodu',row.supplier,row.artCode||'Tam kod bekleniyor'].filter(Boolean).join(' ');
export const fabricMetresLine=row=>'Metraj: '+(row.procurementMeters===null?'Eksik':row.procurementMeters+' m');
