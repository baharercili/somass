const DEFAULT_PAGE='https://baharercili.github.io/somass/sofa/pricing.html';
export function safeOrderImageURL(value,pageURL=globalThis.location?.href??DEFAULT_PAGE){
  if(typeof value!=='string')return null;
  try{const base=new URL(pageURL),url=new URL(value,base);
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password||!['.avif','.webp','.png','.jpg','.jpeg'].some(ext=>url.pathname.toLowerCase().endsWith(ext)))return null;
    if(url.origin!==base.origin&&!(url.protocol==='https:'&&url.hostname==='baharercili.github.io'&&url.pathname.startsWith('/somass-media/')))return null;
    return url.href;
  }catch{return null;}
}
export function selectedOrderImage(placement,variant,approved,pageURL){
  const variantSku=variant?.sourceVariantSku??variant?.sku;
  if(!approved||approved.product?.layoutSKU!==placement?.sku||(approved.product?.variantID??approved.variantID)!==variantSku)return null;
  const photo=['hero','high-front','front'].map(id=>approved.gallery?.find(p=>p.viewId===id)).find(Boolean);
  const src=safeOrderImageURL(photo?.src,pageURL);if(!src)return null;
  return{src,layoutSku:placement.sku,variantSku,productKey:variant.key,width:photo.width,height:photo.height,sha256:photo.sha256,
    alt:placement.label||placement.sku,referenceOnly:variant.isCustom===true,
    caption:variant.isCustom?'Yerleşim referansı · '+variantSku+'. Kumaşlar sipariş seçimlerine göre uygulanır.':variantSku};
}
export function normalizeOrderImage(value,pageURL){
  if(!value||!/^SOM-Y\d{4,}$/.test(value.layoutSku??'')||!String(value.variantSku??'').startsWith(value.layoutSku+'-V'))return null;
  const src=safeOrderImageURL(value.src,pageURL);if(!src)return null;
  const embedded=typeof value.embeddedSrc==='string'&&/^data:image\/(?:png|jpeg|webp|avif);base64,[A-Za-z0-9+/=]+$/.test(value.embeddedSrc)?value.embeddedSrc:null;
  return{src,...(embedded?{embeddedSrc:embedded}:{}),layoutSku:value.layoutSku,variantSku:value.variantSku,productKey:String(value.productKey??''),
    width:Number.isFinite(value.width)&&value.width>0?value.width:null,height:Number.isFinite(value.height)&&value.height>0?value.height:null,
    sha256:/^[a-f\d]{64}$/.test(value.sha256??'')?value.sha256:null,alt:String(value.alt??value.layoutSku),caption:String(value.caption??value.variantSku),referenceOnly:value.referenceOnly===true};
}

/** Embed the original approved image bytes in downloaded HTML; no image edit. */
export async function embedManufacturerImages(order,fetcher=globalThis.fetch,pageURL){
  const lines=await Promise.all((order.lines??[]).map(async line=>{
    const image=normalizeOrderImage(line.image,pageURL);
    if(!image){if(line.manualModuleSku||line.placement?.manualModuleSku)return line;const error=new Error('Yerleşim görseli bulunamadı: '+(line.placementSku??line.placement?.sku??''));error.code='ORDER_IMAGE_UNAVAILABLE';throw error;}
    try{
      const r=await fetcher(image.src,{credentials:'same-origin'});if(!r.ok)throw Error('Image unavailable');
      const bytes=new Uint8Array(await r.arrayBuffer());if(!bytes.length||bytes.length>8*1024*1024)throw Error('Image size invalid');
      let mime=String(r.headers?.get?.('content-type')||'').split(';')[0];
      if(!/^image\/(png|jpeg|webp|avif)$/.test(mime))mime='image/'+({jpg:'jpeg',jpeg:'jpeg',png:'png',webp:'webp',avif:'avif'}[new URL(image.src).pathname.split('.').pop().toLowerCase()]||'');
      if(!/^image\/(png|jpeg|webp|avif)$/.test(mime))throw Error('Image format invalid');
      let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
      const encoded=globalThis.btoa(binary);return{...line,image:{...image,embeddedSrc:'data:'+mime+';base64,'+encoded}};
    }catch{const error=new Error('Yerleşim görseli alınamadı: '+image.layoutSku);error.code='ORDER_IMAGE_UNAVAILABLE';throw error;}
  }));
  return{...order,lines};
}
