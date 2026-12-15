(function(global){
  'use strict';
  if(global.SOMASS_SOFF_PRODUCTS)return;
  var CHANNEL='somass-soff-v1',origin=location.origin,pending=new Map(),frame=null,ready=null,cache=null,serial=0,exportQueue=Promise.resolve();
  var nonce=Array.from(crypto.getRandomValues(new Uint8Array(32)),function(byte){return byte.toString(16).padStart(2,'0');}).join('');
  var bridgeURL=new URL('../soff-bridge.html?v=1',document.currentScript.src).href;
  function aborted(){return new DOMException('İşlem iptal edildi.','AbortError');}
  function send(message){frame.contentWindow.postMessage(Object.assign({channel:CHANNEL,nonce:nonce},message),origin);}
  function request(action,values,options){
    options=options||{};if(options.signal&&options.signal.aborted)return Promise.reject(aborted());
    return new Promise(function(resolve,reject){
      var id='soff_'+Date.now().toString(36)+'_'+(++serial).toString(36),timer;
      function clean(){clearTimeout(timer);options.signal&&options.signal.removeEventListener('abort',cancel);pending.delete(id);}
      function cancel(){send({id:'cancel_'+id,action:'cancel',target:id});clean();reject(aborted());}
      timer=setTimeout(function(){send({id:'cancel_'+id,action:'cancel',target:id});clean();reject(Error('SOFF ürününe ulaşılamadı. İnternet bağlantını kontrol edip yeniden dene.'));},options.timeout||(action==='glb'?300000:60000));
      pending.set(id,{resolve:function(value){clean();resolve(value);},reject:function(error){clean();reject(error);},onProgress:options.onProgress});
      if(options.signal)options.signal.addEventListener('abort',cancel,{once:true});
      send(Object.assign({id:id,action:action},values||{}));
    });
  }
  addEventListener('message',function(event){
    var message=event.data;
    if(!frame||event.origin!==origin||event.source!==frame.contentWindow||!message||message.channel!==CHANNEL||message.nonce!==nonce)return;
    var entry=pending.get(message.id);if(!entry)return;
    if(message.type==='progress'){if(entry.onProgress){try{entry.onProgress(message.value);}catch(error){console.error(error);}}return;}
    if(message.type==='result')entry.resolve(message.value);
    else if(message.type==='error'){var error=Error(message.error||'SOFF ürünü yüklenemedi.');if(message.code==='ABORTED')error.name='AbortError';entry.reject(error);}
  });
  function ensure(){
    if(!ready)ready=new Promise(function(resolve,reject){
      var watchdog=setTimeout(function(){reject(Error('SOFF ürün bağlantısı açılamadı.'));},30000);
      frame=document.createElement('iframe');frame.title='SOFF ürün bağlantısı';frame.hidden=true;frame.setAttribute('aria-hidden','true');frame.setAttribute('tabindex','-1');
      frame.onload=function(){clearTimeout(watchdog);request('hello',null,{timeout:30000}).then(resolve,reject);};
      frame.onerror=function(){clearTimeout(watchdog);reject(Error('SOFF ürün bağlantısı açılamadı.'));};
      frame.src=bridgeURL;document.body.appendChild(frame);
    }).catch(function(error){if(frame)frame.remove();frame=null;ready=null;throw error;});
    return ready;
  }
  global.SOMASS_SOFF_PRODUCTS={
    version:1,
    list:async function(options){
      options=options||{};if(options.signal&&options.signal.aborted)throw aborted();await ensure();
      if(!cache)cache=request('list',null,options).catch(function(error){cache=null;throw error;});
      var products=await cache;if(options.signal&&options.signal.aborted)throw aborted();return products;
    },
    loadGLB:async function(key,options){
      options=options||{};if(!/^[a-z\d][a-z\d_-]{0,159}$/i.test(key||''))throw Error('SOFF ürünü seçilmedi.');
      if(options.signal&&options.signal.aborted)throw aborted();await ensure();
      return new Promise(function(resolve,reject){
        var cancelled=false;
        function cancel(){cancelled=true;reject(aborted());}
        if(options.signal)options.signal.addEventListener('abort',cancel,{once:true});
        var task=exportQueue.catch(function(){}).then(function(){
          if(cancelled||(options.signal&&options.signal.aborted))throw aborted();
          return request('glb',{key:key,state:options.state||null,savedProduct:options.savedProduct||null},options);
        });
        exportQueue=task.catch(function(){});
        task.then(resolve,reject).finally(function(){if(options.signal)options.signal.removeEventListener('abort',cancel);});
      });
    }
  };
})(window);
