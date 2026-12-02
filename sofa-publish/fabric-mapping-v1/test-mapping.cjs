'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'files/fabric-mapping.html'),'utf8');
const data=JSON.parse(html.match(/<script id="so-mass-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
const script=[...html.matchAll(/<script(?![^>]*application\/json)[^>]*>([\s\S]*?)<\/script>/g)][0][1];
new vm.Script(script);
const coreEnd=script.indexOf('})(globalThis);')+'})(globalThis);'.length;
const mathContext={};vm.createContext(mathContext);vm.runInContext(script.slice(0,coreEnd),mathContext);
const K=mathContext.SoMassCore,rows=data.materials.map(m=>K.enrich(m,data.families));
const library=K.makeLibrary(rows),combos=[...library.editorial,...library.variations];
assert.equal(rows.length,37);assert.equal(data.families.length,4);
assert.equal(combos.length,100);assert.equal(new Set(combos.flatMap(c=>c.members.map(r=>r.id))).size,37);
assert.equal(new Set(combos.map(c=>c.members.map(r=>r.id).sort().join('|'))).size,100);
assert.equal(new Set(combos.map(c=>c.arc)).size,8);
for(const c of combos){assert.equal(c.members.length,3);assert.equal(new Set(c.members.map(r=>r.id)).size,3);assert(c.score>=0&&c.score<=100);assert.equal(K.layout(c.members).reduce((s,x)=>s+x.percent,0),100);}
assert(Math.abs(K.rgbToLab([255,255,255])[0]-100)<.001);
assert.equal(K.rgbToLab([0,0,0])[0],0);
assert(Math.abs(K.rgbToLab([255,0,0])[0]-53.2408)<.001);
assert.equal(K.parseNumber('1.234,50'),1234.5);
assert.equal(K.parseCSV('a;b\n"one;two";3\n')[1][0],'one;two');
assert.throws(()=>K.parseCSV('a;b\n"one;2'));
const parsed=K.readSales('material;quantity;revenue;order_id\nCalce;2;100;A\nSalvia;1;50;A\nCalce;1;50;B\nunknown;1;20;C\n',rows);
assert.equal(parsed.entries.length,3);assert.equal(parsed.errors.length,1);
const association=K.association(parsed.entries);assert.equal(association.orders,2);assert.equal(association.pairs.length,1);assert.equal(association.pairs[0].support,.5);assert.equal(association.pairs[0].lift,1);
assert.equal(K.association(parsed.entries.map(e=>({...e,orderId:''}))).pairs.length,0);
assert.throws(()=>K.readSales('foo;bar\nCalce;2',rows));
assert(!/Normod|Ruby|Sedef|Vanilya/.test(html));
assert.equal(data.materials.reduce((n,m)=>n+m.views.length,0),1147);
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);

// Exercise application state and event handlers without a browser or network.
const elements=new Map();
class Element {
 constructor(tag='div',id=''){this.tagName=tag.toUpperCase();this.id=id;this.value='';this.dataset={};this.handlers={};this.style={};this.hidden=false;this.attrs={};this.classes=new Set();this.offsetParent={};this._html='';this.textContent='';this.classList={toggle:(n,force)=>{if(force===undefined)force=!this.classes.has(n);force?this.classes.add(n):this.classes.delete(n);return force;},add:n=>this.classes.add(n),remove:n=>this.classes.delete(n),contains:n=>this.classes.has(n)};}
 set innerHTML(value){this._html=value;register(value);if(this.tagName==='SELECT'){const list=[...value.matchAll(/<option value="([^"]*)"([^>]*)>/g)];const chosen=list.find(m=>/\bselected\b/.test(m[2]))||list[0];this.value=chosen?chosen[1]:'';}}
 get innerHTML(){return this._html;}
 addEventListener(name,fn){(this.handlers[name]??=[]).push(fn);}
 setAttribute(k,v){this.attrs[k]=String(v);}
 removeAttribute(k){delete this.attrs[k];}
 closest(){return this;}
 focus(){document.activeElement=this;}
 select(){}
 appendChild(){}
 remove(){}
 click(){for(const fn of this.handlers.click||[])fn({target:this});}
 querySelector(selector){if(selector==='.close')return closeButton;throw Error('Unexpected element query '+selector);}
 querySelectorAll(){return [];}
}
function register(markup){for(const m of markup.matchAll(/<([a-z][a-z0-9-]*)\b[^>]*\bid="([^"]+)"[^>]*>/gi)){elements.set(m[2],new Element(m[1],m[2]));}}
register(html);elements.get('so-mass-data').textContent=JSON.stringify(data);
const panelNames=['map','mat','cmb','alg','kur','sat','skb','ren','ogren','tek','std'];
const panels=panelNames.map(id=>{const e=elements.get(id);e.classes.add('panel');return e;});
const navButtons=panelNames.map(id=>{const e=new Element('button');e.dataset.p=id;return e;});
const closeButton=new Element('button');
const document={activeElement:null,body:new Element('body'),handlers:{},
 getElementById:id=>{assert(elements.has(id),'Missing DOM id '+id);return elements.get(id);},
 querySelectorAll:s=>s==='.panel'?panels:s==='nav [data-p]'?navButtons:[],
 addEventListener(name,fn){(this.handlers[name]??=[]).push(fn);},
 createElement:tag=>new Element(tag),execCommand:()=>true};
const storage=new Map();
const context={document,location:{hash:''},history:{replaceState(){}},window:{addEventListener(){}},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},navigator:{clipboard:{writeText:async()=>{}}},setTimeout:()=>0,URL:{createObjectURL:()=>'',revokeObjectURL(){}},Blob:class{}};
vm.createContext(context);vm.runInContext(script,context);
const count=(id,pattern)=>(elements.get(id).innerHTML.match(pattern)||[]).length;
const builderPinterest=()=>{const m=elements.get('builder-preview').innerHTML.match(/id="builder-pinterest" href="([^"]+)"/);return m?new URL(m[1].replace(/&amp;/g,'&')):null;};
assert.equal(builderPinterest(),null);

assert.equal(count('grid',/class="card"/g),37);
assert.equal(count('editorial',/data-combo-card=/g),10);
assert.equal(count('library-grid',/data-combo-card=/g),18);
elements.get('q').value='263246001018';elements.get('q').handlers.input[0]();
assert.equal(count('grid',/class="card"/g),1);
elements.get('q').value='';elements.get('q').handlers.input[0]();
const click=dataset=>{const b=new Element('button');b.dataset=dataset;document.handlers.click[0]({target:b});};
click({filter:'familyName',value:'Natural Melanj Boucle'});assert.equal(count('grid',/class="card"/g),2);
elements.get('clear-filters').click();assert.equal(count('grid',/class="card"/g),37);
click({builder:'mora-1036'});click({builder:'mora-1018'});click({builder:'veronza-263267001041'});
assert(elements.get('builder-preview').innerHTML.includes('class="laybar"'));
const selectedPinterest=builderPinterest();
assert.equal(selectedPinterest.hostname,'tr.pinterest.com');
for(const colour of ['cream','sage green','chestnut brown'])assert(selectedPinterest.searchParams.get('q').includes(colour));
assert(elements.get('builder-preview').innerHTML.includes('target="_blank" rel="noopener noreferrer"'));

elements.get('rename-builder').click();assert(elements.get('builder-preview').innerHTML.includes('Sakin Katman'));
click({builder:'mora-1018'});assert(!elements.get('builder-preview').innerHTML.includes('class="laybar"'));
assert(!builderPinterest().searchParams.get('q').includes('sage green'));
assert(builderPinterest().searchParams.get('q').includes('chestnut brown'));

click({altCombo:'editor-0',altSlot:'0',altId:'mora-1006'});assert(elements.get('editorial').innerHTML.includes('Ana kurguya dön'));
click({resetCombo:'editor-0'});assert(!elements.get('editorial').innerHTML.includes('Ana kurguya dön'));
navButtons.find(b=>b.dataset.p==='ren').click();assert.equal(count('render-grid',/class="rcard"/g),24);
elements.get('render-kind').value='studio';elements.get('render-kind').handlers.change[0]();assert.equal(count('render-grid',/class="rcard"/g),8);
assert(elements.get('sales-summary').innerHTML.includes('Henüz SO-MASS satış verisi yüklenmedi'));
console.log(JSON.stringify({pass:true,colours:37,families:4,combinations:100,allColoursCovered:true,archetypes:8,views:1147,filters:true,builder:true,alternatives:true,salesMath:true,renderSelection:true,pinterestSelectionUpdates:true,browserVisualTest:false}));

