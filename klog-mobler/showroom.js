(() => {
  'use strict';

  // Neighbouring silhouettes alternate shelves, tables and seating.
  const order = ['02','13','05','08','15','07','14','04','09','01','12','06','11','03','10'];
  // Foot height and approximate ground contact width in each square render (%).
  const feet = [[93,39],[93,24],[94,17],[94,28],[94,25],[94,35],[94,46],[82,78],[91,77],[69,78],[94,46],[94,62],[94,62],[80,78],[94,43]];
  const instances = new WeakMap();

  function make(tag, className) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    return node;
  }
  function button(className, label) {
    const node = make('button',className);
    node.type = 'button';
    node.setAttribute('aria-label',label);
    return node;
  }
  function icon(path) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns,'svg');
    for (const [key,value] of Object.entries({viewBox:'0 0 24 24','aria-hidden':'true',fill:'none',stroke:'currentColor','stroke-linecap':'round','stroke-linejoin':'round','stroke-width':'1.6'})) svg.setAttribute(key,value);
    const line = document.createElementNS(ns,'path');
    line.setAttribute('d',path);
    svg.append(line);
    return svg;
  }
  function poster(product) {
    const image = make('img');
    image.alt = '';
    image.draggable = false;
    image.decoding = 'async';
    image.src = product.poster;
    return image;
  }

  function mount(host,products,onSelect) {
    if (!host || !products.length) return;
    instances.get(host)?.destroy();
    const rank = new Map(order.map((id,i) => [id,i]));
    const lineup = [...products].sort((a,b) => (rank.get(a.id) ?? 99) - (rank.get(b.id) ?? 99));
    const total = lineup.length;
    let selected = Math.max(0,lineup.findIndex(product => product.id === '07'));
    let liveViewer = null;
    let gesture = null;
    let swallowClickUntil = 0;
    let ready = false;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const scene = make('div','ksr');
    scene.setAttribute('role','region');
    scene.setAttribute('aria-label','Ürün vitrini');
    const stage = make('div','ksr-stage');
    stage.tabIndex = 0;
    stage.setAttribute('aria-label','Ürün sahnesi. Ürünü değiştirmek için sağ ve sol ok tuşlarını kullanın.');
    const display = make('div','ksr-display');
    const live = make('div','ksr-live');
    const mode = button('ksr-mode','Seçili ürünü 3D döndür');
    const modeText = make('span');
    mode.append(icon('m12 2.5 8.5 4.8v9.4L12 21.5l-8.5-4.8V7.3L12 2.5Zm-8.2 5 8.2 4.6 8.2-4.6M12 12.1v9'),modeText);
    const dock = make('div','ksr-dock');
    const prev = button('ksr-step','Önceki ürün');
    const next = button('ksr-step','Sonraki ürün');
    prev.append(icon('m14.5 5.5-6.5 6.5 6.5 6.5'));
    next.append(icon('m9.5 5.5 6.5 6.5-6.5 6.5'));
    const rail = make('div','ksr-rail');
    rail.setAttribute('role','group');
    rail.setAttribute('aria-label','Vitrindeki ürünler');

    const objects = [];
    const thumbs = [];
    for (const [index,product] of lineup.entries()) {
      const object = button('ksr-object',product.name);
      const [foot,width] = feet[Number(product.id)-1] || [94,48];
      object.style.setProperty('--ksr-feet',foot+'%');
      object.style.setProperty('--ksr-footprint',width+'%');
      const image = poster(product);
      if (index === selected) image.fetchPriority = 'high';
      object.append(image);
      object.onclick = () => {
        if (performance.now() < swallowClickUntil) return;
        if (index === selected) setLive(true);
        else choose(index);
      };
      objects.push(object);
      display.append(object);
      const thumb = button('ksr-thumb',product.name+' — '+product.type);
      thumb.title = product.name;
      thumb.append(poster(product));
      thumb.onclick = () => choose(index);
      thumbs.push(thumb);
      rail.append(thumb);
    }
    stage.append(display,live,mode);
    dock.append(prev,rail,next);
    scene.append(stage,dock);
    host.replaceChildren(scene);

    function centerRail(smooth) {
      const item = thumbs[selected];
      if (!rail.clientWidth) return;
      const offset = item.offsetLeft + item.offsetWidth/2 - rail.clientWidth/2;
      rail.scrollTo({left:offset,behavior:smooth && !reduced.matches ? 'smooth' : 'instant'});
    }
    function setLive(on) {
      if (!on && liveViewer) {
        live.replaceChildren();
        liveViewer = null;
      }
      if (on && !liveViewer) {
        const product = lineup[selected];
        liveViewer = make('klog-viewer');
        liveViewer.setAttribute('alt',product.name+' — 3D '+product.type.toLocaleLowerCase('tr')+' modeli');
        liveViewer.setAttribute('poster',product.poster);
        liveViewer.setAttribute('src',product.model);
        live.hidden = false;
        live.append(liveViewer);
        if (display.contains(document.activeElement)) mode.focus({preventScroll:true});
      }
      live.hidden = !on;
      display.inert = on;
      display.setAttribute('aria-hidden',String(on));
      scene.classList.toggle('ksr-is-live',on);
      mode.setAttribute('aria-pressed',String(on));
      mode.setAttribute('aria-label',on ? 'Vitrin görünümüne dön' : 'Seçili ürünü 3D döndür');
      modeText.textContent = on ? 'Vitrine dön' : '3D döndür';
    }

    function position() {
      for (let i=0; i<total; i++) {
        let distance = i-selected;
        if (distance > total/2) distance -= total;
        if (distance < -total/2) distance += total;
        const object = objects[i];
        const show = Math.abs(distance) <= 1;
        object.dataset.slot = String(Math.max(-2,Math.min(2,distance)));
        object.inert = !show;
        object.tabIndex = show ? 0 : -1;
        object.setAttribute('aria-hidden',String(!show));
        object.setAttribute('aria-label',lineup[i].name+(i===selected ? ' ürününü 3D döndür' : ' ürününü seç'));
        thumbs[i].tabIndex = i===selected ? 0 : -1;
        thumbs[i].setAttribute('aria-pressed',String(i===selected));
      }
      centerRail(ready);
      onSelect?.(lineup[selected]);
    }
    function choose(index) {
      if (index<0 || index>=total || index===selected) return;
      setLive(false);
      selected = index;
      position();
    }
    function move(step) { choose((selected+step+total)%total); }
    mode.onclick = () => setLive(!liveViewer);
    prev.onclick = () => move(-1);
    next.onclick = () => move(1);
    prev.disabled = next.disabled = total===1;
    scene.addEventListener('keydown',event => {
      if (event.altKey || event.ctrlKey || event.metaKey || liveViewer?.contains(event.target)) return;
      const inRail = rail.contains(event.target);
      if (event.key === 'ArrowLeft') move(-1);
      else if (event.key === 'ArrowRight') move(1);
      else if (inRail && event.key === 'Home') choose(0);
      else if (inRail && event.key === 'End') choose(total-1);
      else return;
      event.preventDefault();
      if (inRail) thumbs[selected].focus({preventScroll:true});
      else if (display.contains(document.activeElement)) objects[selected].focus({preventScroll:true});
    });
    stage.addEventListener('pointerdown',event => {
      if (liveViewer || !event.isPrimary || event.button!==0 || mode.contains(event.target)) return;
      gesture = {id:event.pointerId,x:event.clientX,y:event.clientY};
    });
    stage.addEventListener('pointerup',event => {
      if (!gesture || gesture.id!==event.pointerId) return;
      const dx = event.clientX-gesture.x, dy = event.clientY-gesture.y;
      gesture = null;
      if (Math.abs(dx)<36 || Math.abs(dx)<Math.abs(dy)*1.4) return;
      swallowClickUntil = performance.now()+380;
      move(dx<0 ? 1 : -1);
    });
    stage.addEventListener('pointercancel',() => { gesture=null; });
    stage.addEventListener('dragstart',event => event.preventDefault());
    setLive(false);
    position();
    requestAnimationFrame(() => {
      if (!scene.isConnected) return;
      centerRail(false);
      scene.classList.add('ksr-ready');
      ready = true;
    });
    const resize = new ResizeObserver(() => centerRail(false));
    resize.observe(rail);
    const controller = {
      select(id) { choose(lineup.findIndex(product => product.id===id)); },
      pause() { setLive(false); },
      destroy() {
        resize.disconnect();
        setLive(false);
        scene.remove();
        instances.delete(host);
      }
    };
    instances.set(host,controller);
    return controller;
  }
  window.KlogShowroom = {mount};
})();
