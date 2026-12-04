// User-supplied prices. Module TRY is fabric/wood excluded and VAT included.
// Wood and fabric USD rates are VAT excluded. Null is unknown, never free.
export const MODULE_DEFINITIONS=Object.freeze([
 ['SOM-M001','end_L','Sol kollu oturum modülü','seat'],
 ['SOM-M002','end_R','Sağ kollu oturum modülü','seat'],
 ['SOM-M003','middle','Kolsuz ara modül','seat'],
 ['SOM-M004','single_both','Çift kollu tekli oturum modülü','seat'],
 ['SOM-M005','chaise_L','Sol kollu dinlenme modülü','seat'],
 ['SOM-M006','chaise_R','Sağ kollu dinlenme modülü','seat'],
 ['SOM-M007','corner_L','Sol dönüşlü köşe modülü','seat'],
 ['SOM-M008','corner_R','Sağ dönüşlü köşe modülü','seat'],
 ['SOM-M009','table_rectangle','Dikdörtgen ahşap modül','table'],
 ['SOM-M010','table_square','Kare ahşap modül','table'],
 ['SOM-M011','table_angled','Açılı ara sehpa','table']
].map(([moduleSku,moduleKey,label,kind])=>Object.freeze({moduleSku,moduleKey,label,kind})));

export const MODULE_FEET=Object.freeze({
 end_L:Object.freeze({label:'Standart ayak',includedInModulePrice:true}),
 end_R:Object.freeze({label:'Standart ayak',includedInModulePrice:true}),
 middle:Object.freeze({label:'Gizli ayak',includedInModulePrice:true}),
 chaise_L:Object.freeze({label:'Standart ayak',includedInModulePrice:true}),
 chaise_R:Object.freeze({label:'Standart ayak',includedInModulePrice:true}),
 corner_L:Object.freeze({label:'Standart metal ayak',includedInModulePrice:true}),
 corner_R:Object.freeze({label:'Standart metal ayak',includedInModulePrice:true})
});

export function createDefaultSettings(){
 return {
  version:208,revision:217,vatPercent:10,usdTry:null,fxQuote:null,purchaseMode:'cut',
  moduleGrossTRY:{end_L:16681,end_R:16681,middle:12395,single_both:null,chaise_L:21618,chaise_R:21618,corner_L:23779.80,corner_R:23779.80},
  metersPerModule:{
   end_L:{body:4.10,back:.80,accent:.55},end_R:{body:4.10,back:.80,accent:.55},
   middle:{body:2.95,back:.80,accent:.55},single_both:{body:null,back:null,accent:null},
   chaise_L:{body:4.75,back:.80,accent:.55},chaise_R:{body:4.75,back:.80,accent:.55},
   corner_L:{body:8.5,back:1.6,accent:1.1},corner_R:{body:8.5,back:1.6,accent:1.1}
  },
  woodNetUSD:{
   end_L:{oak:97.50,'dark-oak':90,'black-oak':null},end_R:{oak:97.50,'dark-oak':90,'black-oak':null},
   middle:{oak:87,'dark-oak':81,'black-oak':null},single_both:{oak:null,'dark-oak':null,'black-oak':null},
   chaise_L:{oak:124.50,'dark-oak':105,'black-oak':null},chaise_R:{oak:124.50,'dark-oak':105,'black-oak':null},
   corner_L:{oak:91,'dark-oak':91,'black-oak':null},corner_R:{oak:91,'dark-oak':91,'black-oak':null},
   table_angled:{oak:213,'dark-oak':212,'black-oak':null},
   table_rectangle:{oak:210.50,'dark-oak':208.50,'black-oak':null},
   table_square:{oak:285.50,'dark-oak':282.50,'black-oak':null}
  },
  fabricRatesUSD:{mora:{cut:5.70},veronza:{cut:9.30},'soft-touch':{cut:8.60},colormax:{cut:11.50}}
 };
}

// Confirmed fixed net USD per metre. Saved draft/custom values cannot override these.
export const FIXED_FABRIC_RATES_USD=Object.freeze({mora:5.70,veronza:9.30,'soft-touch':8.60,colormax:11.50});
