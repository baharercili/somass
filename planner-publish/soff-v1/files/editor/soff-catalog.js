/* SOFF's authored products in the existing measured planner catalogue. */
(function (g) {
  'use strict';
  const prefix = 'SOFF_', copy = x => JSON.parse(JSON.stringify(x));
  const registry = new Map(), buffers = new Map(), inflight = new Map(), instances = new WeakMap();
  const base = new URL('.', document.currentScript.src);
  let loading = null, loaded = false;
  const isSOFF = item => typeof item?.id === 'string' && item.id.startsWith(prefix);
  const canonical=value=>value&&typeof value==='object'?(Array.isArray(value)?value.map(canonical):Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]))):value;
  function stateId(value){
    const text=JSON.stringify(canonical(value));let a=2166136261,b=2246822507;
    for(let i=0;i<text.length;i++){a=Math.imul(a^text.charCodeAt(i),16777619);b=Math.imul(b^text.charCodeAt(i),3266489909);}
    return (a>>>0).toString(16).padStart(8,'0')+(b>>>0).toString(16).padStart(8,'0');
  }
  function checkedSnapshot(p) {
    if (!p || typeof p.key !== 'string' || !/^[\w.-]{1,160}$/.test(p.key) || !p.state || typeof p.state !== 'object' || Array.isArray(p.state)) throw Error('SOFF ürün kaydı okunamadı.');
    const d = p.dimensions;
    if (!d || !['widthCm', 'depthCm', 'heightCm'].every(k => Number.isFinite(d[k]) && d[k] > 0 && d[k] < 10000)) throw Error('SOFF ürün ölçüleri geçersiz.');
    if (JSON.stringify(p.state).length > 60000) throw Error('SOFF ürün kaydı çok büyük.');
    return copy({key:p.key, title:String(p.title || p.key).slice(0,200), description:String(p.description||'').slice(0,800), materials:p.materials||{}, layoutSKU:String(p.layoutSKU || '').slice(0,80), variantID:String(p.variantID || '').slice(0,80), dimensions:d, state:p.state, image:typeof p.image === 'string' && /^https?:/.test(p.image) ? p.image : '', productURL:typeof p.productURL === 'string' && /^https?:/.test(p.productURL) ? p.productURL : ''});
  }
  function record(product) {
    const p=checkedSnapshot(product), d=p.dimensions, id=prefix+p.key+'_'+stateId({state:p.state,dimensions:d});
    return {id,name:('SOFF · '+p.title+' · '+(p.materials.body || p.description || p.variantID || p.layoutSKU || p.key)).slice(0,400),brand:'SOFF',category:'soff',categoryLabel:['SOFF',p.materials.wood,p.variantID || p.layoutSKU].filter(Boolean).join(' · '),widthCm:d.widthCm,depthCm:d.depthCm,heightCm:d.heightCm,thumbnail:{src:p.image,alt:p.title},sourceUrl:p.productURL,geometry:{soff:p},modelSpec:{id,w:d.widthCm,d:d.depthCm,h:d.heightCm,soffProductKey:p.key}};
  }
  function savedRecord(id) {
    // Saved plans own their material/configuration snapshot; a catalogue refresh
    // must never change an already placed product.
    if (typeof model !== 'undefined') {
      const metadata=model.objects?.find(o=>o.catalogProduct?.id===id && o.catalogProduct.geometry?.soff)?.catalogProduct;
      if(metadata){try{return record(metadata.geometry.soff);}catch(_){}}
    }
    return registry.get(id)||null;
  }
  async function load() {
    if(loaded)return registry;
    if(loading)return loading;
    loading=(async()=>{
      const products=await g.SOMASS_SOFF_PRODUCTS.list();
      const items=products.map(record), catalog=await g.SOMASS_CATALOG_PLACEMENT.loadCatalog();
      if(!catalog)throw Error('Ürün kütüphanesi yüklenemedi.');
      items.forEach(item=>registry.set(item.id,item));
      const existing=new Set(catalog.products.map(p=>p.id));
      for(const item of items)if(!existing.has(item.id))catalog.products.push(item);
      if(!catalog.categories.some(c=>c.id==='soff'))catalog.categories.push({id:'soff',label:'SOFF koltuklar'});
      g.SOMASS_LOCAL_CATALOG=catalog;
      g.SOMASS_CATALOG_PLACEMENT.validateCatalogData(catalog);
      const select=document.getElementById('catalogCategory');
      if(!Array.from(select.options).some(o=>o.value==='soff')){
        const option=document.createElement('option');option.value='soff';option.textContent='SOFF koltuklar ('+items.length+')';select.append(option);
      }
      loaded=true;
      return registry;
    })().finally(()=>{loading=null;});
    return loading;
  }
  async function binary(item) {
    const p=checkedSnapshot(item.geometry?.soff), key=p.key+':'+JSON.stringify(p.state);
    if(buffers.has(key))return buffers.get(key);
    if(inflight.has(key))return inflight.get(key);
    const promise=g.SOMASS_SOFF_PRODUCTS.loadGLB(p.key,{state:p.state,savedProduct:p}).then(result=>{
      if(!(result.buffer instanceof ArrayBuffer)||result.buffer.byteLength<20)throw Error('SOFF modeli yüklenemedi.');
      buffers.set(key,result.buffer);
      while(buffers.size>2)buffers.delete(buffers.keys().next().value);
      return result.buffer;
    }).finally(()=>inflight.delete(key));
    inflight.set(key,promise);return promise;
  }
  function dispose(root){
    const geometries=new Set(),materials=new Set(),textures=new Set();
    root.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of [].concat(o.material||[])){materials.add(m);for(const v of Object.values(m))if(v?.isTexture)textures.add(v);}});
    textures.forEach(t=>t.dispose());materials.forEach(m=>m.dispose());geometries.forEach(x=>x.dispose());
  }
  async function create(T,item,variant={}) {
    const buffer=await binary(item);
    if(!T.GLTFLoader)throw Error('3B model yükleyicisi hazır değil.');
    const gltf=await new Promise((resolve,reject)=>new T.GLTFLoader().parse(buffer,base.href,resolve,reject));
    const source=gltf.scene,root=new T.Group();root.name=item.name;
    try{
      // Exporter's metres -> planner's centimetres. Never distort dimensions.
      source.scale.multiplyScalar(100);source.updateMatrixWorld(true);
      const bounds=new T.Box3().setFromObject(source),size=bounds.getSize(new T.Vector3());
      if(bounds.isEmpty()||![size.x,size.y,size.z].every(v=>Number.isFinite(v)&&v>0))throw Error('SOFF modeli boş.');
      source.position.x-=(bounds.min.x+bounds.max.x)/2;source.position.y-=bounds.min.y;source.position.z-=(bounds.min.z+bounds.max.z)/2;
      root.add(source);root.userData={productId:item.id,footprintCm:{w:item.widthCm,d:item.depthCm},catalogModel:{productId:item.id,provider:'SOFF',kind:'authored-modular-product',genericProxy:false,units:'cm',meshDimensionsCm:{width:size.x,depth:size.z,height:size.y}},disposeProduct:()=>dispose(source)};
      instances.set(root,{item,variant});root.updateMatrixWorld(true);return root;
    }catch(e){dispose(source);throw e;}
  }
  function init() {
    const placement=g.SOMASS_CATALOG_PLACEMENT,models=g.SOMASS_CATALOG_MODELS;
    if(!placement||!models||!g.SOMASS_SOFF_PRODUCTS)return;
    const originalGet=placement.getProduct.bind(placement),originalCreate=models.createProduct.bind(models),originalClone=models.cloneProduct.bind(models),originalAvailable=models.modelAvailability.bind(models);
    placement.getProduct=id=>String(id).startsWith(prefix)?savedRecord(String(id))||originalGet(id):originalGet(id);
    models.createProduct=(T,item,variant)=>isSOFF(item)?create(T,item,variant):originalCreate(T,item,variant);
    models.cloneProduct=(T,source,overrides={})=>{const entry=instances.get(source);return entry?create(T,entry.item,{...entry.variant,...overrides}):originalClone(T,source,overrides);};
    models.modelAvailability=item=>isSOFF(item)?{available:true,status:'available',productId:item.id,provider:'SOFF',kind:'authored-modular-product',genericProxy:false}:originalAvailable(item);
    const dialog=document.getElementById('catalogProductsDialog'),head=dialog?.querySelector('.catalog-dialog-head');
    if(!head)return;
    document.getElementById('catalogDialogTitle').textContent='Ürün kütüphanesi';
    const controls=document.createElement('div');controls.className='soff-catalog-tabs';
    const somass=document.createElement('button'),soff=document.createElement('button');
    for(const b of [somass,soff]){b.type='button';b.className='button secondary';}
    somass.textContent='Tüm ürünler';soff.textContent='SOFF koltuklar';soff.id='soffProductsOpen';
    const note=document.createElement('p');note.className='catalog-status';note.setAttribute('role','status');
    controls.append(somass,soff);head.after(controls,note);
    async function openSOFF(){
      soff.disabled=true;note.textContent='SOFF ürünleri yükleniyor…';
      try{await load();const category=document.getElementById('catalogCategory');category.value='soff';document.getElementById('catalogSearch').value='';category.dispatchEvent(new Event('change',{bubbles:true}));note.textContent='SOFF ürününü seç, ardından planda yerini işaretle.';}
      catch(e){note.textContent=(e.message||'SOFF ürünleri yüklenemedi.')+' Yeniden deneyebilirsin.';}
      finally{soff.disabled=false;}
    }
    soff.onclick=openSOFF;
    somass.onclick=()=>{const c=document.getElementById('catalogCategory');c.value='';c.dispatchEvent(new Event('change',{bubbles:true}));note.textContent='';};
    // A restored SOFF object can render without first opening the product picker.
    if(typeof model!=='undefined'&&model.objects?.some(o=>String(o.catalogProduct?.id||'').startsWith(prefix)))load().catch(()=>{});
    g.SOMASS_SOFF_CATALOG={load,record,resolve:savedRecord,createProduct:create,isSOFF};
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})(globalThis);
