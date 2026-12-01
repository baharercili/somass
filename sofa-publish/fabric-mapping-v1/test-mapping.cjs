'use strict';
(async()=>{
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'files/fabric-mapping.html'),'utf8');
const markup=html.match(/<body>([\s\S]*?)<script id="so-mass-data"/)[1];
const data=JSON.parse(html.match(/<script id="so-mass-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
const script=[...html.matchAll(/<script(?![^>]*application\/json)[^>]*>([\s\S]*?)<\/script>/g)][0][1];
new vm.Script(script);
const end1=script.indexOf('})(globalThis);')+'})(globalThis);'.length;
const end2=script.indexOf('})(globalThis);',end1)+'})(globalThis);'.length;
const math={URL,URLSearchParams};vm.createContext(math);vm.runInContext(script.slice(0,end2),math);
const K=math.SoMassCore,M=math.SoMassInspiration,allowed=data.materials.map(m=>m.id);
const rows=data.materials.map(m=>K.enrich(m,data.families)),lib=K.makeLibrary(rows),combos=[...lib.editorial,...lib.variations];
assert.equal(rows.length,37);assert.equal(data.families.length,4);assert.equal(combos.length,100);
assert.equal(new Set(combos.flatMap(c=>c.members.map(r=>r.id))).size,37);
assert.equal(new Set(combos.map(c=>c.members.map(r=>r.id).sort().join('|'))).size,100);
assert.equal(data.materials.reduce((n,m)=>n+m.views.length,0),1147);
assert(Math.abs(K.rgbToLab([255,255,255])[0]-100)<.001);
for(const mood of ['soft','earth','deep','texture'])assert(combos.some(c=>M.moods(c).includes(mood)));
const sample=['mora-1036','mora-1018','veronza-263267001041'];
assert.equal(M.select(sample,'mora-1024',null,allowed).reason,'full');
assert.equal(M.select(sample,'invalid',null,allowed).reason,'invalid');
assert.equal(M.select(sample,'mora-1018',null,allowed).ids.length,2);
const replaced=M.select(sample,'mora-1024',1,allowed);assert.equal(replaced.ids[1],'mora-1024');assert.equal(replaced.ids.length,3);
const swapped=M.select(sample,sample[2],0,allowed);assert.equal(swapped.ids[0],sample[2]);assert.equal(new Set(swapped.ids).size,3);
assert.equal(M.move(sample,2,0)[0],sample[2]);
const url=M.shareURL('https://baharercili.github.io/somass/sofa/fabric-mapping.html?v=old#kur',sample,'Yeşil & gün ışığı');
const parsed=M.parseShare(new URL(url).search,allowed);assert.equal(parsed.ids.join(','),sample.join(','));assert.equal(parsed.name,'Yeşil & gün ışığı');assert.equal(new URL(url).hash,'#palet');assert(!new URL(url).searchParams.has('v'));
assert.equal(M.parseShare('?palette=bad,unknown',allowed),null);
let records=M.save([],sample,'İlk palet',allowed);records=M.save(records,sample,'Yeni isim',allowed);assert.equal(records.length,1);assert.equal(records[0].name,'Yeni isim');
assert.equal(M.cleanSaved([{ids:['bad'],name:'bad'},...records,...records],allowed).length,1);
let many=[];for(const c of combos.slice(0,30))many=M.save(many,c.members.map(r=>r.id),c.name,allowed);assert.equal(many.length,30);
const staticIds=[...markup.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(staticIds).size,staticIds.length);
assert(!/Normod|<nav[^>]*role="tablist"|id="sales-file"/.test(markup));
const elements=new Map(),storage=new Map(),scrolls=[],downloads=[],draws=[],clipboard=[];
let lastCanvas=null;
class Element{
 constructor(tag='div',id=''){this.tagName=tag.toUpperCase();this.id=id;this.dataset={};this.value='';this.hidden=false;this.style={setProperty(){}};this.attrs={};this.handlers={};this.classes=new Set();this.offsetParent={};this.textContent='';this._html='';this.classList={add:n=>this.classes.add(n),remove:n=>this.classes.delete(n),contains:n=>this.classes.has(n),toggle:(n,f)=>{if(f===undefined)f=!this.classes.has(n);f?this.classes.add(n):this.classes.delete(n);return f;}};}
 set innerHTML(v){this._html=v;register(v);if(this.tagName==='SELECT'){const list=[...v.matchAll(/<option value="([^"]*)"([^>]*)>/g)],chosen=list.find(m=>/\bselected\b/.test(m[2]))||list[0];this.value=chosen?chosen[1]:'';}}
 get innerHTML(){return this._html;}
 addEventListener(n,fn){(this.handlers[n]??=[]).push(fn);}
 async trigger(n,e={target:this}){for(const fn of this.handlers[n]||[])await fn(e);}
 click(){if(this.tagName==='A'&&this.download)downloads.push({name:this.download,href:this.href});for(const fn of this.handlers.click||[])fn({target:this});}
 setAttribute(k,v){this.attrs[k]=String(v);}
 removeAttribute(k){delete this.attrs[k];if(k==='href')this.href='';}
 closest(){return this;}
 focus(){document.activeElement=this;}
 select(){}
 appendChild(){}
 remove(){}
 scrollIntoView(){scrolls.push(this.id);}
 querySelectorAll(){return [];}
 getContext(){lastCanvas=this;return {fillStyle:'',font:'',strokeStyle:'',fillRect(){},fillText(){},measureText:s=>({width:s.length*25}),drawImage:(...a)=>draws.push(a),beginPath(){},moveTo(){},lineTo(){},stroke(){}};}
 toBlob(fn,type){this.exportType=type;fn({type});}
}
function register(fragment){for(const match of fragment.matchAll(/<([a-z][a-z0-9-]*)\b([^>]*\bid="([^"]+)"[^>]*)>/gi)){const e=new Element(match[1],match[3]),attrs=match[2];for(const a of attrs.matchAll(/([a-zA-Z-]+)="([^"]*)"/g)){e.attrs[a[1]]=a[2];if(['src','alt','href','value'].includes(a[1]))e[a[1]]=a[2];if(a[1]==='class')a[2].split(/\s+/).forEach(c=>e.classes.add(c));}e.hidden=/\bhidden(?:\s|$)/.test(attrs);elements.set(e.id,e);}}
register(markup);
for(const m of markup.matchAll(/<select\b[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g))elements.get(m[1]).innerHTML=m[2];
const dataElement=new Element('script','so-mass-data');dataElement.textContent=JSON.stringify(data);elements.set('so-mass-data',dataElement);
const document={activeElement:null,body:new Element('body'),handlers:{},getElementById:id=>{assert(elements.has(id),'Missing DOM element '+id);return elements.get(id);},addEventListener(n,fn){(this.handlers[n]??=[]).push(fn);},querySelectorAll:()=>[],contains:el=>[...elements.values()].includes(el),createElement:tag=>new Element(tag),execCommand:()=>true};
class TestURL extends URL{static createObjectURL(){return 'blob:test-palette';}static revokeObjectURL(){}}
class TestImage{constructor(){this.naturalWidth=1122;this.naturalHeight=1402;}set src(v){this._src=v;assert.equal(new URL(v).origin,'https://baharercili.github.io');Promise.resolve().then(()=>this.onload());}get src(){return this._src;}}
const location={href:'https://baharercili.github.io/somass/sofa/fabric-mapping.html',hash:'',search:''};
const context={document,window:{addEventListener(){}},location,history:{replaceState(){}},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},navigator:{clipboard:{writeText:async s=>clipboard.push(s)}},URL:TestURL,URLSearchParams,Image:TestImage,matchMedia:()=>({matches:false}),setTimeout:()=>0,clearTimeout(){}};
vm.createContext(context);vm.runInContext(script,context);
const count=(id,re)=>(elements.get(id).innerHTML.match(re)||[]).length;
const click=dataset=>{const target=new Element('button');target.dataset=dataset;for(const fn of document.handlers.click||[])fn({target});};
const draft=()=>JSON.parse(storage.get('somass-inspiration-draft-v1')||'{}');
const saved=()=>JSON.parse(storage.get('somass-inspiration-saved-v1')||'[]');
assert.equal(count('hero-stage',/<figure/g),3);assert.equal(count('palette-grid',/class="palette-card"/g),12);assert.equal(count('texture-grid',/class="texture-card"/g),4);assert.equal(count('fabric-grid',/class="fabric-card"/g),12);
assert.equal(elements.get('board-pinterest').hidden,true);assert.equal(elements.get('save-board').disabled,true);
elements.get('fabric-search').value='263246001018';await elements.get('fabric-search').trigger('input');assert.equal(count('fabric-grid',/class="fabric-card"/g),1);
await elements.get('reset-fabric-filters').trigger('click');
click({family:'colormax'});assert.equal(count('fabric-grid',/class="fabric-card"/g),2);await elements.get('reset-fabric-filters').trigger('click');
for(const id of sample)click({add:id});assert.equal(draft().ids.length,3);assert.equal(elements.get('board-pinterest').hidden,false);
const pinterest=new URL(elements.get('board-pinterest').href);assert.equal(pinterest.hostname,'tr.pinterest.com');for(const term of ['cream','sage green','chestnut brown'])assert(pinterest.searchParams.get('q').includes(term));
click({add:'mora-1024'});assert.equal(draft().ids.join(','),sample.join(','));
click({replace:'1'});click({add:'mora-1017'});assert.equal(draft().ids[1],'mora-1017');assert(!draft().ids.includes('mora-1018'));
click({moveFrom:'2',moveTo:'0'});assert.equal(draft().ids[0],sample[2]);
elements.get('palette-name').value='Evde sakin günler';await elements.get('palette-name').trigger('input');await elements.get('save-board').trigger('click');assert.equal(saved().length,1);assert.equal(saved()[0].name,'Evde sakin günler');await elements.get('save-board').trigger('click');assert.equal(saved().length,1);
click({savePalette:'editor-0'});assert.equal(saved().length,2);click({savePalette:'editor-0'});assert.equal(saved().length,1);
await elements.get('saved-trigger').trigger('click');assert.equal(elements.get('modal-backdrop').hidden,false);assert(elements.get('dialog-content').innerHTML.includes('Evde sakin günler'));await elements.get('dialog-close').trigger('click');assert.equal(elements.get('modal-backdrop').hidden,true);
click({openMaterial:'mora-1036'});assert.equal(count('dialog-content',/data-view-index=/g),31);click({viewStep:'1'});assert(elements.get('dialog-material-image').src.includes('studio-04.webp'));click({viewIndex:'0'});assert(elements.get('dialog-material-image').src.includes('studio-01.webp'));await elements.get('dialog-close').trigger('click');
click({usePalette:'editor-0'});assert.equal(draft().ids.join(','),sample.join(','));assert.equal(elements.get('palette-name').value,'Sakin Peyzaj');
await elements.get('share-board').trigger('click');assert.equal(clipboard.length,1);assert.equal(new URL(clipboard[0]).hash,'#palet');assert.equal(new URL(clipboard[0]).searchParams.get('palette'),sample.join(','));
await elements.get('download-board').trigger('click');assert.equal(downloads.length,1);assert(downloads[0].name.endsWith('.png'));assert.equal(lastCanvas.width,1080);assert.equal(lastCanvas.height,1350);assert.equal(lastCanvas.exportType,'image/png');assert.equal(draws.length,3);
await elements.get('clear-board').trigger('click');assert.equal(draft().ids.length,0);assert.equal(elements.get('board-pinterest').hidden,true);assert.equal(elements.get('palette-dock').hidden,true);
console.log(JSON.stringify({pass:true,colours:37,families:4,palettes:100,views:1147,consumerDiscovery:true,selectionAndReplacement:true,reorder:true,favourites:true,shareLinks:true,pinterest:true,pngExportLogic:true,materialViews:true,browserVisualTest:false}));
})().catch(error=>{console.error(error);process.exitCode=1;});

